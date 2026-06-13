const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");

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

module.exports = { startProxyServer };
