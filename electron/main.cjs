const { app, BrowserWindow } = require("electron");
const path = require("path");
const fs = require("fs");
const { startProxyServer } = require("./proxy-server.cjs");

let mainWindow = null;
let appPort = null;

/**
 * Load environment variables from .env.local (simple key=value parser).
 * This gives the embedded proxy server access to Alpaca API keys
 * when running the Electron app locally in development.
 * In packaged builds, credentials come from alpaca-config.json in userData
 * or from a remote server configured in server-config.json.
 */
function loadDotEnv() {
  const candidates = [
    path.join(__dirname, "..", ".env.local"),
    path.join(__dirname, "..", ".env"),
  ];
  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, "utf-8");
      for (const line of content.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eqIndex = trimmed.indexOf("=");
        if (eqIndex < 0) continue;
        const key = trimmed.slice(0, eqIndex).trim();
        let value = trimmed.slice(eqIndex + 1).trim();
        // Strip surrounding quotes
        if (
          (value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))
        ) {
          value = value.slice(1, -1);
        }
        if (!process.env[key]) {
          process.env[key] = value;
        }
      }
      console.log(`Loaded env from ${envPath}`);
      return;
    }
  }
}

/**
 * Default remote server URL. This is used when no local server-config.json
 * is found and no local Alpaca credentials are available.
 * Recipients of the DMG will automatically connect to this server.
 */
const DEFAULT_SERVER_URL = "https://silk-road-api.onrender.com";

/**
 * Load the remote server URL from the user's config file.
 * File location: ~/Library/Application Support/Silk Road Research/server-config.json
 * Format: { "serverUrl": "https://your-server.com" }
 *
 * Falls back to DEFAULT_SERVER_URL if no config file exists.
 */
function loadServerConfig() {
  try {
    const configPath = path.join(
      app.getPath("userData"),
      "server-config.json"
    );
    if (fs.existsSync(configPath)) {
      const config = JSON.parse(fs.readFileSync(configPath, "utf-8"));
      if (config.serverUrl) {
        const url = config.serverUrl.replace(/\/+$/, "");
        console.log(`Remote server configured (user): ${url}`);
        return url;
      }
    }
  } catch (err) {
    console.error("Failed to read server config:", err.message);
  }

  // Fall back to default server
  console.log(`Using default server: ${DEFAULT_SERVER_URL}`);
  return DEFAULT_SERVER_URL;
}

async function createWindow() {
  // Load .env.local for local development
  loadDotEnv();

  const remoteServerUrl = loadServerConfig();

  // Resolve the dist directory (works both in dev and packaged builds)
  const distDir = path.join(__dirname, "..", "dist");

  // Start the combined static + proxy server
  try {
    appPort = await startProxyServer({
      distDir,
      remoteServerUrl: remoteServerUrl || undefined,
    });
    console.log(`App server running on http://127.0.0.1:${appPort}`);
  } catch (err) {
    console.error("Failed to start app server:", err.message);
    app.quit();
    return;
  }

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: "Silk Road Research",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 16, y: 18 },
    backgroundColor: "#101418",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
    icon: path.join(__dirname, "..", "build", "icon.icns"),
  });

  // Load the app from the local HTTP server instead of file://
  // This makes all relative fetch() calls (e.g. /api/alpaca/...) work naturally
  mainWindow.loadURL(`http://127.0.0.1:${appPort}`);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// Set the app name for macOS menu bar
app.setName("Silk Road Research");
