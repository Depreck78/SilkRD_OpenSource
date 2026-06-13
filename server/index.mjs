import http from "node:http";
import https from "node:https";
import { execFile } from "node:child_process";
import { URL } from "node:url";

// ── Configuration ──────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3001;
const ALPACA_API_KEY_ID = process.env.ALPACA_API_KEY_ID || "";
const ALPACA_API_SECRET_KEY = process.env.ALPACA_API_SECRET_KEY || "";
const ALPACA_DATA_BASE_URL =
  process.env.ALPACA_DATA_BASE_URL || "https://data.alpaca.markets";
const ALPACA_TRADING_BASE_URL =
  process.env.ALPACA_TRADING_BASE_URL || "https://paper-api.alpaca.markets";
const ALPACA_STOCK_FEED = process.env.ALPACA_STOCK_FEED || "iex";
const ALPACA_CRYPTO_LOCATION = process.env.ALPACA_CRYPTO_LOCATION || "us";
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434/api";
const TRADINGVIEW_CDP_PORT = Number(process.env.TRADINGVIEW_CDP_PORT || 9222);
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || "";

// ── Rate Limiting ──────────────────────────────────────────────────────────────

const RATE_LIMIT_WINDOW_MS = 60_000; // 1 minute
const RATE_LIMIT_MAX = 120; // requests per window per IP
const rateLimitMap = new Map();

function isRateLimited(ip) {
  const now = Date.now();
  let entry = rateLimitMap.get(ip);

  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    entry = { windowStart: now, count: 0 };
    rateLimitMap.set(ip, entry);
  }

  entry.count++;
  return entry.count > RATE_LIMIT_MAX;
}

// Cleanup stale entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of rateLimitMap.entries()) {
    if (now - entry.windowStart > RATE_LIMIT_WINDOW_MS * 2) {
      rateLimitMap.delete(ip);
    }
  }
}, 300_000);

// ── Helpers ────────────────────────────────────────────────────────────────────

function resolveUpstream(pathname, search) {
  if (pathname.startsWith("/api/alpaca/data/")) {
    const upstreamPath = pathname.replace("/api/alpaca/data", "");
    return `${ALPACA_DATA_BASE_URL}${upstreamPath}${search}`;
  }
  if (pathname.startsWith("/api/alpaca/trading/")) {
    const upstreamPath = pathname.replace("/api/alpaca/trading", "");
    return `${ALPACA_TRADING_BASE_URL}${upstreamPath}${search}`;
  }
  return null;
}

function proxyToAlpaca(upstreamUrl) {
  return new Promise((resolve, reject) => {
    const url = new URL(upstreamUrl);
    const options = {
      hostname: url.hostname,
      port: url.port || 443,
      path: url.pathname + url.search,
      method: "GET",
      headers: {
        Accept: "application/json",
        "APCA-API-KEY-ID": ALPACA_API_KEY_ID,
        "APCA-API-SECRET-KEY": ALPACA_API_SECRET_KEY,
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
    req.setTimeout(15_000, () => {
      req.destroy(new Error("Upstream request timed out"));
    });
    req.end();
  });
}

function writeJson(res, body, status = 200) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

function setCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization"
  );
}

function isProtectedSideEffectRequest(pathname, method) {
  return (
    (pathname === "/api/ollama/generate" && method === "POST") ||
    pathname === "/api/tradingview/launch" ||
    pathname === "/api/telegram/test"
  );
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

// ── Server ─────────────────────────────────────────────────────────────────────

const server = http.createServer(async (req, res) => {
  setCorsHeaders(res);

  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const isOllamaGenerate = url.pathname === "/api/ollama/generate" && req.method === "POST";

  // Only allow GET, except local Ollama generation.
  if (req.method !== "GET" && !isOllamaGenerate) {
    writeJson(res, { error: "Method not allowed" }, 405);
    return;
  }

  const clientIp =
    req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
    req.socket.remoteAddress ||
    "unknown";

  if (isProtectedSideEffectRequest(url.pathname, req.method) && !isLocalRequest(req)) {
    writeJson(res, { error: "This endpoint is only available from the local machine." }, 403);
    return;
  }

  // Rate limiting
  if (isRateLimited(clientIp)) {
    writeJson(res, { error: "Too many requests. Please try again later." }, 429);
    return;
  }

  const timestamp = new Date().toISOString();

  // ── Health check ──
  if (url.pathname === "/" || url.pathname === "/health") {
    writeJson(res, { status: "ok", timestamp });
    return;
  }

  // ── Alpaca status ──
  if (url.pathname === "/api/alpaca/status") {
    writeJson(res, {
      configured: Boolean(ALPACA_API_KEY_ID && ALPACA_API_SECRET_KEY),
      stockFeed: ALPACA_STOCK_FEED,
      cryptoLocation: ALPACA_CRYPTO_LOCATION,
      authMode: "key",
    });
    return;
  }

  // ── Ollama local model discovery/generation ──
  if (url.pathname === "/api/ollama/status") {
    const apiBaseUrl = resolveOllamaApiBase(url.searchParams.get("baseUrl") || OLLAMA_BASE_URL);
    writeJson(res, await readOllamaStatus(apiBaseUrl));
    return;
  }

  if (isOllamaGenerate) {
    const body = await readJsonBody(req);
    const apiBaseUrl = resolveOllamaApiBase(body.baseUrl || OLLAMA_BASE_URL);
    writeJson(res, await generateOllamaText(apiBaseUrl, body.model, body.prompt));
    return;
  }

  // ── TradingView Desktop bridge status ──
  if (url.pathname === "/api/tradingview/status") {
    const port = Number(url.searchParams.get("port") || TRADINGVIEW_CDP_PORT);
    writeJson(res, await readTradingViewStatus(port));
    return;
  }

  if (url.pathname === "/api/tradingview/launch") {
    const port = Number(url.searchParams.get("port") || TRADINGVIEW_CDP_PORT);
    writeJson(res, await launchTradingViewDesktop(port));
    return;
  }

  // ── Telegram alert status/test ──
  if (url.pathname === "/api/telegram/status") {
    writeJson(res, telegramStatus());
    return;
  }

  if (url.pathname === "/api/telegram/test") {
    writeJson(res, await sendTelegramMessage("Silk Road test alert: scanner notifications are wired."));
    return;
  }

  // ── Alpaca proxy ──
  if (url.pathname.startsWith("/api/alpaca/")) {
    if (!ALPACA_API_KEY_ID || !ALPACA_API_SECRET_KEY) {
      writeJson(
        res,
        { error: "Server API keys not configured" },
        503
      );
      return;
    }

    const upstream = resolveUpstream(url.pathname, url.search);
    if (!upstream) {
      writeJson(res, { error: "Unsupported Alpaca proxy path" }, 404);
      return;
    }

    console.log(
      `[${timestamp}] ${clientIp} → ${url.pathname}${url.search}`
    );

    try {
      const result = await proxyToAlpaca(upstream);
      res.writeHead(result.statusCode, {
        "Content-Type": result.contentType,
      });
      res.end(result.body);
    } catch (err) {
      console.error(`[${timestamp}] Proxy error:`, err.message);
      writeJson(res, { error: "Upstream request failed" }, 502);
    }
    return;
  }

  // ── Fallback ──
  writeJson(res, { error: "Not found" }, 404);
});

server.listen(PORT, () => {
  console.log("");
  console.log("╔══════════════════════════════════════════════════════╗");
  console.log("║       Silk Road Research — API Proxy Server         ║");
  console.log("╠══════════════════════════════════════════════════════╣");
  console.log(`║  Running on:  http://localhost:${PORT}                  ║`);
  console.log(
    `║  Alpaca keys: ${ALPACA_API_KEY_ID ? "✅ Configured" : "❌ Missing"}                       ║`
  );
  console.log(
    `║  Stock feed:  ${ALPACA_STOCK_FEED.padEnd(38)}║`
  );
  console.log("╚══════════════════════════════════════════════════════╝");
  console.log("");
});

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
  const configured = Boolean(TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID);

  return {
    configured,
    checkedAt: new Date().toISOString(),
    message:
      message ||
      (configured
        ? "Telegram bot token and chat ID are configured server-side."
        : "Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID to the server environment to enable alerts."),
  };
}

async function sendTelegramMessage(text) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
    return telegramStatus();
  }

  const body = new URLSearchParams({
    chat_id: TELEGRAM_CHAT_ID,
    text,
    parse_mode: "Markdown",
  });
  const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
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
