# Silk Road Research — API Proxy Server

A lightweight Node.js server that securely holds your Alpaca API keys and proxies market data requests from the Silk Road Electron app.

## Why?

When you distribute the Electron app to other people, they don't need (and shouldn't have) your API keys. This server acts as a secure middleman:

```
Electron App  →  Your Server  →  Alpaca APIs
(no keys)        (has keys)       (market data)
```

## Quick Start

### 1. Set up environment variables

```bash
cd server
cp .env.example .env
# Edit .env and add your Alpaca API keys
```

### 2. Run the server

```bash
node index.mjs
```

The server starts on `http://localhost:3001` by default.

### 3. Verify it works

```bash
curl http://localhost:3001/health
# → {"status":"ok","timestamp":"..."}

curl http://localhost:3001/api/alpaca/status
# → {"configured":true,"stockFeed":"iex",...}
```

## Deployment Options

### Option A: Run on your Mac (simplest)

Just run `node index.mjs` on your Mac. Share your local IP with your network. For external access, use a tunnel like [ngrok](https://ngrok.com) or [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/).

### Option B: Deploy to a VPS

```bash
# On your VPS (DigitalOcean, Linode, AWS, etc.)
git clone <your-repo>
cd Silk_Road/server
cp .env.example .env
# Edit .env with your keys
node index.mjs
```

### Option C: Deploy with Docker

```bash
cd server
docker build -t silk-road-server .
docker run -d \
  -p 3001:3001 \
  -e ALPACA_API_KEY_ID=your_key \
  -e ALPACA_API_SECRET_KEY=your_secret \
  silk-road-server
```

### Option D: Deploy to Railway / Fly.io / Render

These platforms support Node.js apps directly:

1. Push the `server/` directory to a new repo (or use a monorepo).
2. Set the environment variables in the platform dashboard.
3. Deploy — the platform will run `node index.mjs` automatically.

## Connecting the Electron App

The Electron app reads the server URL from a config file at:

```
~/Library/Application Support/Silk Road Research/server-config.json
```

Create this file on each machine running the app:

```json
{
  "serverUrl": "https://your-server-domain.com"
}
```

Or for local testing:

```json
{
  "serverUrl": "http://localhost:3001"
}
```

If no config file exists, the app falls back to its embedded local proxy (requires local API keys).

## Security Notes

- **API keys never leave the server** — they are only used server-side to authenticate with Alpaca.
- **Rate limiting** is built in (120 requests/minute per IP).
- For production, consider adding authentication (e.g. a shared secret header) to restrict who can use the server.
- Always use HTTPS in production (use a reverse proxy like Caddy or nginx, or deploy to a platform that provides TLS).

## API Endpoints

| Endpoint | Description |
|----------|-------------|
| `GET /health` | Health check |
| `GET /api/alpaca/status` | Check if API keys are configured |
| `GET /api/alpaca/data/*` | Proxy to Alpaca market data API |
| `GET /api/alpaca/trading/*` | Proxy to Alpaca trading API |
