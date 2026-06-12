import http from "node:http";
import https from "node:https";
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

// ── Server ─────────────────────────────────────────────────────────────────────

const server = http.createServer(async (req, res) => {
  setCorsHeaders(res);

  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  // Only allow GET
  if (req.method !== "GET") {
    writeJson(res, { error: "Method not allowed" }, 405);
    return;
  }

  const clientIp =
    req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
    req.socket.remoteAddress ||
    "unknown";

  // Rate limiting
  if (isRateLimited(clientIp)) {
    writeJson(res, { error: "Too many requests. Please try again later." }, 429);
    return;
  }

  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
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
