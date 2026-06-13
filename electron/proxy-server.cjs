const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");

/**
 * Combined static-file + Alpaca-proxy server for Electron production builds.
 *
 * Serves the built web app from dist/ AND proxies /api/alpaca/* requests
 * so that relative fetch() paths work exactly like the Vite dev server.
 *
 * Reads credentials from:
 *  1. Environment variables (ALPACA_API_KEY_ID, ALPACA_API_SECRET_KEY, etc.)
 *  2. A JSON config file at <userData>/alpaca-config.json
 */

const DATA_BASE_URL = "https://data.alpaca.markets";
const TRADING_BASE_URL = "https://paper-api.alpaca.markets";

// MIME types for static file serving
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".eot": "application/vnd.ms-fontobject",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".map": "application/json",
};

function loadCredentials() {
  // Try environment variables first
  const env = process.env;
  if (env.ALPACA_API_KEY_ID && env.ALPACA_API_SECRET_KEY) {
    return {
      apiKeyId: env.ALPACA_API_KEY_ID,
      apiSecretKey: env.ALPACA_API_SECRET_KEY,
      stockFeed: env.ALPACA_STOCK_FEED || "iex",
      cryptoLocation: env.ALPACA_CRYPTO_LOCATION || "us",
    };
  }

  // Try reading from user data config file
  try {
    const { app } = require("electron");
    const configPath = path.join(app.getPath("userData"), "alpaca-config.json");
    if (fs.existsSync(configPath)) {
      const config = JSON.parse(fs.readFileSync(configPath, "utf-8"));
      return {
        apiKeyId: config.apiKeyId || "",
        apiSecretKey: config.apiSecretKey || "",
        stockFeed: config.stockFeed || "iex",
        cryptoLocation: config.cryptoLocation || "us",
      };
    }
  } catch {
    // Ignore — credentials not available
  }

  return null;
}

function resolveUpstream(pathname, search) {
  if (pathname.startsWith("/api/alpaca/data/")) {
    const upstreamPath = pathname.replace("/api/alpaca/data", "");
    return `${DATA_BASE_URL}${upstreamPath}${search}`;
  }
  if (pathname.startsWith("/api/alpaca/trading/")) {
    const upstreamPath = pathname.replace("/api/alpaca/trading", "");
    return `${TRADING_BASE_URL}${upstreamPath}${search}`;
  }
  return null;
}

function proxyRequest(upstreamUrl, credentials) {
  return new Promise((resolve, reject) => {
    const url = new URL(upstreamUrl);
    const options = {
      hostname: url.hostname,
      port: url.port || 443,
      path: url.pathname + url.search,
      method: "GET",
      headers: {
        Accept: "application/json",
        "APCA-API-KEY-ID": credentials.apiKeyId,
        "APCA-API-SECRET-KEY": credentials.apiSecretKey,
      },
    };

    const req = https.request(options, (proxyRes) => {
      let body = "";
      proxyRes.on("data", (chunk) => (body += chunk));
      proxyRes.on("end", () => {
        resolve({
          statusCode: proxyRes.statusCode,
          contentType:
            proxyRes.headers["content-type"] || "application/json",
          body,
        });
      });
    });

    req.on("error", reject);
    req.setTimeout(15000, () => {
      req.destroy(new Error("Upstream request timed out"));
    });
    req.end();
  });
}

/**
 * Try to serve a static file from the dist directory.
 * Returns true if the file was served, false otherwise.
 */
function tryServeStaticFile(distDir, pathname, res) {
  // Sanitize the path to prevent directory traversal
  let filePath = path.join(distDir, pathname);
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(path.resolve(distDir))) {
    return false;
  }

  // If it's a directory or doesn't exist, fall back to index.html (SPA routing)
  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    filePath = path.join(distDir, "index.html");
    if (!fs.existsSync(filePath)) {
      return false;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";

  try {
    const content = fs.readFileSync(filePath);
    res.writeHead(200, { "Content-Type": contentType });
    res.end(content);
    return true;
  } catch {
    return false;
  }
}

/**
 * Starts the combined static + proxy server.
 *
 * @param {Object} options
 * @param {string} options.distDir - Absolute path to the dist/ directory
 * @param {string} [options.remoteServerUrl] - Remote proxy server URL (if set, proxies to remote instead of Alpaca directly)
 * @returns {Promise<number>} The port the server is listening on
 */
function startProxyServer(options = {}) {
  const { distDir, remoteServerUrl } = options;

  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      // CORS headers
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");

      if (req.method === "OPTIONS") {
        res.writeHead(204);
        res.end();
        return;
      }

      const url = new URL(req.url, `http://127.0.0.1`);

      // ── API routes: /api/ollama/* ─────────────────────────────────────

      if (url.pathname === "/api/ollama/status") {
        const apiBaseUrl = resolveOllamaApiBase(
          url.searchParams.get("baseUrl") || process.env.OLLAMA_BASE_URL
        );
        writeJson(res, await readOllamaStatus(apiBaseUrl));
        return;
      }

      if (url.pathname === "/api/ollama/generate" && req.method === "POST") {
        if (!isLocalRequest(req)) {
          writeJson(res, { error: "This endpoint is only available from the local machine." }, 403);
          return;
        }

        const body = await readJsonBody(req);
        const apiBaseUrl = resolveOllamaApiBase(body.baseUrl || process.env.OLLAMA_BASE_URL);
        writeJson(res, await generateOllamaText(apiBaseUrl, body.model, body.prompt));
        return;
      }

      // ── API routes: /api/tradingview/* ────────────────────────────────

      if (url.pathname === "/api/tradingview/status") {
        const port = Number(url.searchParams.get("port") || process.env.TRADINGVIEW_CDP_PORT || 9222);
        writeJson(res, await readTradingViewStatus(port));
        return;
      }

      if (url.pathname === "/api/tradingview/launch") {
        if (!isLocalRequest(req)) {
          writeJson(res, { error: "This endpoint is only available from the local machine." }, 403);
          return;
        }

        const port = Number(url.searchParams.get("port") || process.env.TRADINGVIEW_CDP_PORT || 9222);
        writeJson(res, await launchTradingViewDesktop(port));
        return;
      }

      // ── API routes: /api/telegram/* ───────────────────────────────────

      if (url.pathname === "/api/telegram/status") {
        writeJson(res, telegramStatus());
        return;
      }

      if (url.pathname === "/api/telegram/test") {
        if (!isLocalRequest(req)) {
          writeJson(res, { error: "This endpoint is only available from the local machine." }, 403);
          return;
        }

        writeJson(res, await sendTelegramMessage("Silk Road test alert: scanner notifications are wired."));
        return;
      }

      // ── API routes: /api/alpaca/* ──────────────────────────────────────

      if (url.pathname.startsWith("/api/alpaca/")) {
        // Status endpoint
        if (url.pathname === "/api/alpaca/status") {
          const creds = loadCredentials();
          const body = JSON.stringify({
            configured: Boolean(
              remoteServerUrl || (creds && creds.apiKeyId)
            ),
            stockFeed: creds?.stockFeed || "iex",
            cryptoLocation: creds?.cryptoLocation || "us",
            authMode: remoteServerUrl ? "remote" : "key",
          });
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(body);
          return;
        }

        // If a remote server is configured, proxy to it
        if (remoteServerUrl) {
          try {
            const remoteUrl = `${remoteServerUrl}${url.pathname}${url.search}`;
            const transport = remoteUrl.startsWith("https") ? https : http;
            const remoteReq = transport.request(
              remoteUrl,
              { method: "GET", headers: { Accept: "application/json" } },
              (proxyRes) => {
                let body = "";
                proxyRes.on("data", (chunk) => (body += chunk));
                proxyRes.on("end", () => {
                  res.writeHead(proxyRes.statusCode, {
                    "Content-Type":
                      proxyRes.headers["content-type"] ||
                      "application/json",
                  });
                  res.end(body);
                });
              }
            );
            remoteReq.on("error", (err) => {
              res.writeHead(502, { "Content-Type": "application/json" });
              res.end(
                JSON.stringify({ error: `Remote proxy error: ${err.message}` })
              );
            });
            remoteReq.setTimeout(15000, () => {
              remoteReq.destroy(new Error("Remote request timed out"));
            });
            remoteReq.end();
          } catch (err) {
            res.writeHead(502, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({ error: `Remote proxy error: ${err.message}` })
            );
          }
          return;
        }

        // Local proxy to Alpaca
        const upstream = resolveUpstream(url.pathname, url.search);
        if (!upstream) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Unsupported Alpaca proxy path" }));
          return;
        }

        const creds = loadCredentials();
        if (!creds || !creds.apiKeyId) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({ error: "Alpaca credentials not configured" })
          );
          return;
        }

        try {
          const result = await proxyRequest(upstream, creds);
          res.writeHead(result.statusCode, {
            "Content-Type": result.contentType,
          });
          res.end(result.body);
        } catch (err) {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: err.message }));
        }
        return;
      }

      // ── Static file serving from dist/ ────────────────────────────────

      if (distDir) {
        const served = tryServeStaticFile(distDir, url.pathname, res);
        if (served) return;
      }

      // Fallback 404
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found");
    });

    // Listen on a random available port
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      resolve(port);
    });

    server.on("error", reject);
  });
}

function writeJson(res, body, status = 200) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

function isLocalRequest(req) {
  const forwardedFor = headerValue(req.headers["x-forwarded-for"]);
  const address = forwardedFor?.split(",")[0]?.trim() || req.socket.remoteAddress || "";
  return isLocalAddress(address);
}

function headerValue(value) {
  if (Array.isArray(value)) return value[0];
  return value;
}

function isLocalAddress(address) {
  const normalized = address.trim().toLowerCase().replace(/^::ffff:/, "");
  return (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized === "0:0:0:0:0:0:0:1"
  );
}

async function readOllamaStatus(apiBaseUrl) {
  const checkedAt = new Date().toISOString();

  try {
    const response = await fetch(`${apiBaseUrl}/tags`, {
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      throw new Error(`Ollama tags failed with ${response.status}`);
    }

    const payload = await response.json();
    const models = (payload.models || [])
      .map((model) => ({
        name: model.name || model.model || "",
        model: model.model,
        modifiedAt: model.modified_at,
        size: model.size,
        digest: model.digest,
      }))
      .filter((model) => model.name);

    return {
      available: true,
      baseUrl: apiBaseUrl,
      models,
      checkedAt,
      message: models.length
        ? `${models.length} local Ollama model${models.length === 1 ? "" : "s"} detected.`
        : "Ollama is running, but no local models were returned.",
    };
  } catch {
    return {
      available: false,
      baseUrl: apiBaseUrl,
      models: [],
      checkedAt,
      message: "Ollama is not reachable at the configured local endpoint.",
    };
  }
}

async function generateOllamaText(apiBaseUrl, model, prompt) {
  if (!model || !prompt) {
    throw new Error("Ollama generation needs model and prompt");
  }

  const response = await fetch(`${apiBaseUrl}/generate`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      model,
      prompt,
      stream: false,
      options: {
        temperature: 0.3,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Ollama generate failed with ${response.status}`);
  }

  const payload = await response.json();
  return {
    model: payload.model || model,
    text: (payload.response || "").trim(),
  };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function resolveOllamaApiBase(value) {
  const raw = (value || "http://127.0.0.1:11434/api").trim();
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

async function readTradingViewStatus(port) {
  const checkedAt = new Date().toISOString();
  const launchCommand = tradingViewLaunchCommand(port);

  try {
    const [versionResponse, tabsResponse] = await Promise.all([
      fetch(`http://127.0.0.1:${port}/json/version`),
      fetch(`http://127.0.0.1:${port}/json/list`),
    ]);
    const versionPayload = await versionResponse.json();
    const tabsPayload = await tabsResponse.json();
    const chartTab =
      tabsPayload.find((tab) => isTradingViewChartTab(tab.title, tab.url)) ||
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
        : "TradingView is reachable, but no active chart tab was detected.",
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
      message: `Launch TradingView Desktop with remote debugging on port ${port}.`,
    };
  }
}

async function launchTradingViewDesktop(port) {
  const command = tradingViewLaunchCommand(port);

  if (process.platform !== "darwin") {
    return {
      ok: false,
      command,
      message: "Automatic launch is only wired for macOS. Run the command manually on this platform.",
    };
  }

  await new Promise((resolve, reject) => {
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
    message: `TradingView launch requested on debug port ${port}. Open a chart tab before running scanners.`,
  };
}

function tradingViewLaunchCommand(port) {
  return `open -a TradingView --args --remote-debugging-port=${port}`;
}

function isTradingViewChartTab(title = "", url = "") {
  const haystack = `${title} ${url}`.toLowerCase();
  return haystack.includes("tradingview") && !haystack.includes("new tab");
}

function telegramStatus(message) {
  const configured = Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);

  return {
    configured,
    checkedAt: new Date().toISOString(),
    message:
      message ||
      (configured
        ? "Telegram bot token and chat ID are configured server-side."
        : "Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID to .env.local to enable alerts."),
  };
}

async function sendTelegramMessage(text) {
  if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID) {
    return telegramStatus();
  }

  const body = new URLSearchParams({
    chat_id: process.env.TELEGRAM_CHAT_ID,
    text,
    parse_mode: "Markdown",
  });
  const response = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
    },
    body,
  });

  return telegramStatus(
    response.ok ? "Telegram test alert sent." : `Telegram test failed with ${response.status}.`
  );
}

module.exports = { startProxyServer };
