import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";

type AlpacaTokenCache = {
  token: string;
  expiresAt: number;
};

type AlpacaAuth = {
  headers: Record<string, string>;
  mode: "oauth" | "key";
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  return {
    base: "./",
    plugins: [react(), alpacaProxyPlugin(env)],
    server: {
      port: 5173
    }
  };
});

function alpacaProxyPlugin(env: Record<string, string>): Plugin {
  const dataBaseUrl = env.ALPACA_DATA_BASE_URL || "https://data.alpaca.markets";
  const tradingBaseUrl = env.ALPACA_TRADING_BASE_URL || "https://paper-api.alpaca.markets";
  const authBaseUrl = env.ALPACA_AUTH_BASE_URL || "https://authx.alpaca.markets";
  const remoteServerUrl = stripTrailingSlash(env.SILK_ROAD_REMOTE_API_URL || "");
  let tokenCache: AlpacaTokenCache | null = null;

  return {
    name: "silk-road-alpaca-proxy",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith("/api/alpaca")) {
          next();
          return;
        }

        try {
          const requestUrl = new URL(req.url, "http://localhost");

          if (requestUrl.pathname === "/api/alpaca/status") {
            const hasLocal = hasAlpacaCredentials(env);
            writeJson(res, {
              configured: hasLocal || Boolean(remoteServerUrl),
              stockFeed: env.ALPACA_STOCK_FEED || "iex",
              cryptoLocation: env.ALPACA_CRYPTO_LOCATION || "us",
              authMode: remoteServerUrl
                ? "remote"
                : hasLocal
                  ? (env.ALPACA_CLIENT_ID ? "oauth-or-key" : "key")
                  : "not-configured"
            });
            return;
          }

          const hasLocal = hasAlpacaCredentials(env);
          if (!hasLocal && remoteServerUrl) {
            const remoteUrl = `${remoteServerUrl}${requestUrl.pathname}${requestUrl.search}`;
            const upstreamResponse = await fetch(remoteUrl, {
              method: req.method,
              headers: {
                Accept: "application/json"
              }
            });

            res.statusCode = upstreamResponse.status;
            res.setHeader(
              "content-type",
              upstreamResponse.headers.get("content-type") || "application/json"
            );
            res.end(await upstreamResponse.text());
            return;
          }

          if (!hasLocal) {
            writeJson(
              res,
              {
                error:
                  "Alpaca credentials are not configured. Set local Alpaca credentials or SILK_ROAD_REMOTE_API_URL for your own proxy."
              },
              503
            );
            return;
          }

          const upstream = resolveAlpacaUpstream(requestUrl, dataBaseUrl, tradingBaseUrl);
          if (!upstream) {
            writeJson(res, { error: "Unsupported Alpaca proxy path" }, 404);
            return;
          }

          const auth = await getAlpacaAuthHeaders(env, authBaseUrl, () => tokenCache, (cache) => {
            tokenCache = cache;
          });

          let upstreamResponse = await fetchAlpaca(upstream, auth.headers);

          if (upstreamResponse.status === 401 && auth.mode === "oauth" && hasKeyCredentials(env)) {
            upstreamResponse = await fetchAlpaca(upstream, keyAuthHeaders(env));
          }

          res.statusCode = upstreamResponse.status;
          res.setHeader(
            "content-type",
            upstreamResponse.headers.get("content-type") || "application/json"
          );
          res.end(await upstreamResponse.text());
        } catch (error) {
          writeJson(
            res,
            { error: error instanceof Error ? error.message : "Alpaca proxy failed" },
            500
          );
        }
      });
    }
  };
}

function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

function resolveAlpacaUpstream(
  requestUrl: URL,
  dataBaseUrl: string,
  tradingBaseUrl: string
): string | null {
  if (requestUrl.pathname.startsWith("/api/alpaca/data/")) {
    const path = requestUrl.pathname.replace("/api/alpaca/data", "");
    return `${dataBaseUrl}${path}${requestUrl.search}`;
  }

  if (requestUrl.pathname.startsWith("/api/alpaca/trading/")) {
    const path = requestUrl.pathname.replace("/api/alpaca/trading", "");
    return `${tradingBaseUrl}${path}${requestUrl.search}`;
  }

  return null;
}

async function getAlpacaAuthHeaders(
  env: Record<string, string>,
  authBaseUrl: string,
  getCache: () => AlpacaTokenCache | null,
  setCache: (cache: AlpacaTokenCache) => void
): Promise<AlpacaAuth> {
  const clientId = env.ALPACA_CLIENT_ID;
  const clientSecret = env.ALPACA_CLIENT_SECRET;

  if (clientId && clientSecret) {
    try {
      const token = await getClientCredentialsToken(
        authBaseUrl,
        clientId,
        clientSecret,
        getCache,
        setCache
      );

      return { headers: { Authorization: `Bearer ${token}` }, mode: "oauth" };
    } catch {
      // Some Alpaca market data credentials are key/secret pairs rather than OAuth clients.
    }
  }

  if (env.ALPACA_API_KEY_ID && env.ALPACA_API_SECRET_KEY) {
    return { headers: keyAuthHeaders(env), mode: "key" };
  }

  throw new Error("Alpaca credentials are not configured");
}

function fetchAlpaca(upstream: string, headers: Record<string, string>) {
  return fetch(upstream, {
    headers: {
      ...headers,
      Accept: "application/json"
    }
  });
}

function hasKeyCredentials(env: Record<string, string>): boolean {
  return Boolean(env.ALPACA_API_KEY_ID && env.ALPACA_API_SECRET_KEY);
}

function keyAuthHeaders(env: Record<string, string>): Record<string, string> {
  return {
    "APCA-API-KEY-ID": env.ALPACA_API_KEY_ID,
    "APCA-API-SECRET-KEY": env.ALPACA_API_SECRET_KEY
  };
}

async function getClientCredentialsToken(
  authBaseUrl: string,
  clientId: string,
  clientSecret: string,
  getCache: () => AlpacaTokenCache | null,
  setCache: (cache: AlpacaTokenCache) => void
): Promise<string> {
  const cached = getCache();
  if (cached && cached.expiresAt > Date.now() + 30_000) {
    return cached.token;
  }

  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: clientId,
    client_secret: clientSecret
  });

  const response = await fetch(`${authBaseUrl}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      Accept: "application/json"
    },
    body
  });

  if (!response.ok) {
    throw new Error(`Alpaca OAuth token request failed with ${response.status}`);
  }

  const payload = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!payload.access_token) {
    throw new Error("Alpaca OAuth token response did not include an access token");
  }

  setCache({
    token: payload.access_token,
    expiresAt: Date.now() + (payload.expires_in ?? 900) * 1000
  });

  return payload.access_token;
}

function hasAlpacaCredentials(env: Record<string, string>): boolean {
  return Boolean(
    (env.ALPACA_CLIENT_ID && env.ALPACA_CLIENT_SECRET) ||
      hasKeyCredentials(env)
  );
}

function writeJson(res: { statusCode: number; setHeader: (name: string, value: string) => void; end: (body: string) => void }, body: unknown, status = 200) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
}
