import { execFile } from "node:child_process";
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
    plugins: [react(), ollamaProxyPlugin(env), tradingViewProxyPlugin(env), telegramProxyPlugin(env), alpacaProxyPlugin(env)],
    server: {
      port: 5173
    }
  };
});

function ollamaProxyPlugin(env: Record<string, string>): Plugin {
  return {
    name: "silk-road-ollama-proxy",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith("/api/ollama")) {
          next();
          return;
        }

        try {
          const requestUrl = new URL(req.url, "http://localhost");

          if (requestUrl.pathname === "/api/ollama/status") {
            const apiBaseUrl = resolveOllamaApiBase(
              requestUrl.searchParams.get("baseUrl") || env.OLLAMA_BASE_URL
            );
            writeJson(res, await readOllamaStatus(apiBaseUrl));
            return;
          }

          if (requestUrl.pathname === "/api/ollama/generate" && req.method === "POST") {
            if (!isLocalRequest(req)) {
              writeJson(res, { error: "This endpoint is only available from the local machine." }, 403);
              return;
            }

            const body = await readJsonBody<{
              baseUrl?: string;
              model?: string;
              prompt?: string;
            }>(req);
            const apiBaseUrl = resolveOllamaApiBase(body.baseUrl || env.OLLAMA_BASE_URL);
            writeJson(res, await generateOllamaText(apiBaseUrl, body.model, body.prompt));
            return;
          }

          writeJson(res, { error: "Unsupported Ollama proxy path" }, 404);
        } catch (error) {
          writeJson(
            res,
            { error: error instanceof Error ? error.message : "Ollama proxy failed" },
            500
          );
        }
      });
    }
  };
}

function tradingViewProxyPlugin(env: Record<string, string>): Plugin {
  const defaultPort = Number(env.TRADINGVIEW_CDP_PORT || 9222);

  return {
    name: "silk-road-tradingview-proxy",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith("/api/tradingview")) {
          next();
          return;
        }

        const requestUrl = new URL(req.url, "http://localhost");
        const port = Number(requestUrl.searchParams.get("port") || defaultPort);

        if (requestUrl.pathname === "/api/tradingview/status") {
          writeJson(res, await readTradingViewStatus(port));
          return;
        }

        if (requestUrl.pathname === "/api/tradingview/launch") {
          if (!isLocalRequest(req)) {
            writeJson(res, { error: "This endpoint is only available from the local machine." }, 403);
            return;
          }

          writeJson(res, await launchTradingViewDesktop(port));
          return;
        }

        writeJson(res, { error: "Unsupported TradingView proxy path" }, 404);
      });
    }
  };
}

function telegramProxyPlugin(env: Record<string, string>): Plugin {
  return {
    name: "silk-road-telegram-proxy",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith("/api/telegram")) {
          next();
          return;
        }

        const requestUrl = new URL(req.url, "http://localhost");

        if (requestUrl.pathname === "/api/telegram/status") {
          writeJson(res, telegramStatus(env));
          return;
        }

        if (requestUrl.pathname === "/api/telegram/test") {
          if (!isLocalRequest(req)) {
            writeJson(res, { error: "This endpoint is only available from the local machine." }, 403);
            return;
          }

          writeJson(res, await sendTelegramMessage(env, "Silk Road test alert: scanner notifications are wired."));
          return;
        }

        writeJson(res, { error: "Unsupported Telegram proxy path" }, 404);
      });
    }
  };
}

function alpacaProxyPlugin(env: Record<string, string>): Plugin {
  const dataBaseUrl = env.ALPACA_DATA_BASE_URL || "https://data.alpaca.markets";
  const tradingBaseUrl = env.ALPACA_TRADING_BASE_URL || "https://paper-api.alpaca.markets";
  const authBaseUrl = env.ALPACA_AUTH_BASE_URL || "https://authx.alpaca.markets";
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
              configured: true,
              stockFeed: env.ALPACA_STOCK_FEED || "iex",
              cryptoLocation: env.ALPACA_CRYPTO_LOCATION || "us",
              authMode: hasLocal ? (env.ALPACA_CLIENT_ID ? "oauth-or-key" : "key") : "remote"
            });
            return;
          }

          const hasLocal = hasAlpacaCredentials(env);
          if (!hasLocal) {
            const remoteServerUrl = "https://silk-road-api.onrender.com";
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

function isLocalRequest(req: { headers: Record<string, string | string[] | undefined>; socket: { remoteAddress?: string } }): boolean {
  const forwardedFor = headerValue(req.headers["x-forwarded-for"]);
  const address = forwardedFor?.split(",")[0]?.trim() || req.socket.remoteAddress || "";
  return isLocalAddress(address);
}

function headerValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function isLocalAddress(address: string): boolean {
  const normalized = address.trim().toLowerCase().replace(/^::ffff:/, "");
  return (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized === "0:0:0:0:0:0:0:1"
  );
}

async function readOllamaStatus(apiBaseUrl: string) {
  const checkedAt = new Date().toISOString();

  try {
    const response = await fetch(`${apiBaseUrl}/tags`, {
      headers: { Accept: "application/json" }
    });

    if (!response.ok) {
      throw new Error(`Ollama tags failed with ${response.status}`);
    }

    const payload = (await response.json()) as {
      models?: Array<{
        name?: string;
        model?: string;
        modified_at?: string;
        size?: number;
        digest?: string;
      }>;
    };
    const models = (payload.models ?? [])
      .map((model) => ({
        name: model.name || model.model || "",
        model: model.model,
        modifiedAt: model.modified_at,
        size: model.size,
        digest: model.digest
      }))
      .filter((model) => model.name);

    return {
      available: true,
      baseUrl: apiBaseUrl,
      models,
      checkedAt,
      message: models.length
        ? `${models.length} local Ollama model${models.length === 1 ? "" : "s"} detected.`
        : "Ollama is running, but no local models were returned."
    };
  } catch {
    return {
      available: false,
      baseUrl: apiBaseUrl,
      models: [],
      checkedAt,
      message: "Ollama is not reachable at the configured local endpoint."
    };
  }
}

async function generateOllamaText(apiBaseUrl: string, model?: string, prompt?: string) {
  if (!model || !prompt) {
    throw new Error("Ollama generation needs model and prompt");
  }

  const response = await fetch(`${apiBaseUrl}/generate`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify({
      model,
      prompt,
      stream: false,
      options: {
        temperature: 0.3
      }
    })
  });

  if (!response.ok) {
    throw new Error(`Ollama generate failed with ${response.status}`);
  }

  const payload = (await response.json()) as { response?: string; model?: string };
  return {
    model: payload.model || model,
    text: payload.response?.trim() || ""
  };
}

async function readJsonBody<T>(req: NodeJS.ReadableStream): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as T;
}

function resolveOllamaApiBase(value?: string | null): string {
  const raw = value?.trim() || "http://127.0.0.1:11434/api";
  const url = new URL(raw);
  const host = url.hostname.toLowerCase();
  const isLocalhost = host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";

  if (!isLocalhost) {
    throw new Error("Ollama endpoint must be localhost or 127.0.0.1");
  }

  const pathname = url.pathname.replace(/\/+$/, "");
  url.pathname = pathname.endsWith("/api") ? pathname : `${pathname}/api`;
  url.search = "";
  url.hash = "";

  return url.toString().replace(/\/+$/, "");
}

async function readTradingViewStatus(port: number) {
  const checkedAt = new Date().toISOString();
  const launchCommand = tradingViewLaunchCommand(port);

  try {
    const [versionResponse, tabsResponse] = await Promise.all([
      fetch(`http://127.0.0.1:${port}/json/version`),
      fetch(`http://127.0.0.1:${port}/json/list`)
    ]);

    const versionPayload = (await versionResponse.json()) as { webSocketDebuggerUrl?: string };
    const tabsPayload = (await tabsResponse.json()) as Array<{ title?: string; url?: string; webSocketDebuggerUrl?: string }>;
    const chartTab =
      tabsPayload.find((tab) => isTradingViewChartTab(tab.title, tab.url)) ??
      tabsPayload.find((tab) => tab.webSocketDebuggerUrl);

    return {
      configuredPort: port,
      cdpConnected: versionResponse.ok,
      apiAvailable: versionResponse.ok && tabsResponse.ok,
      activeChart: Boolean(chartTab && isTradingViewChartTab(chartTab.title, chartTab.url)),
      tabCount: tabsPayload.length,
      activeTitle: chartTab?.title,
      websocketUrl: chartTab?.webSocketDebuggerUrl || versionPayload.webSocketDebuggerUrl,
      checkedAt,
      launchCommand,
      message: chartTab
        ? "TradingView Desktop is reachable through the local debug bridge."
        : "TradingView is reachable, but no active chart tab was detected."
    };
  } catch {
    return {
      configuredPort: port,
      cdpConnected: false,
      apiAvailable: false,
      activeChart: false,
      tabCount: 0,
      checkedAt,
      launchCommand,
      message: `Launch TradingView Desktop with remote debugging on port ${port}.`
    };
  }
}

async function launchTradingViewDesktop(port: number) {
  const command = tradingViewLaunchCommand(port);

  if (process.platform !== "darwin") {
    return {
      ok: false,
      command,
      message: "Automatic launch is only wired for macOS. Run the command manually on this platform."
    };
  }

  await new Promise<void>((resolve, reject) => {
    execFile("open", ["-a", "TradingView", "--args", `--remote-debugging-port=${port}`], (error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });

  return {
    ok: true,
    command,
    message: `TradingView launch requested on debug port ${port}. Open a chart tab before running scanners.`
  };
}

function tradingViewLaunchCommand(port: number): string {
  return `open -a TradingView --args --remote-debugging-port=${port}`;
}

function isTradingViewChartTab(title = "", url = ""): boolean {
  const haystack = `${title} ${url}`.toLowerCase();
  return haystack.includes("tradingview") && !haystack.includes("new tab");
}

function telegramStatus(env: Record<string, string>, message?: string) {
  const configured = Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID);

  return {
    configured,
    checkedAt: new Date().toISOString(),
    message:
      message ??
      (configured
        ? "Telegram bot token and chat ID are configured server-side."
        : "Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID to .env.local to enable alerts.")
  };
}

async function sendTelegramMessage(env: Record<string, string>, text: string) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    return telegramStatus(env);
  }

  const body = new URLSearchParams({
    chat_id: env.TELEGRAM_CHAT_ID,
    text,
    parse_mode: "Markdown"
  });
  const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded"
    },
    body
  });

  return telegramStatus(
    env,
    response.ok ? "Telegram test alert sent." : `Telegram test failed with ${response.status}.`
  );
}
