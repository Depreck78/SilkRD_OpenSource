# Silk Road AI Research

Silk Road AI Research is an AI-native market research cockpit for reviewing US
stocks, ETFs, crypto assets, portfolio concentration, and supporting evidence.
It is a Vite, React, and TypeScript app with optional Alpaca-backed market data.

## Features

- Searchable stock, ETF, and crypto research workspace
- Candlestick and volume charts powered by lightweight-charts
- Portfolio holdings import and concentration review
- News rail for filings, headlines, and market data context
- AI-style research summaries with local, bring-your-own-key, and free-cloud UI modes
- Optional Alpaca integration for live asset catalogs, bars, snapshots, and news
- Offline-friendly sample data fallback

## Open Source Status

This project is licensed under the GNU Affero General Public License v3.0 only
(AGPL-3.0-only). See LICENSE.

Third-party dependency license information is tracked in THIRD_PARTY_NOTICES.md.
Run `npm run license:check` after dependency changes.

## Requirements

- Node.js `^20.19.0 || >=22.12.0`
- npm `>=10`

## Getting Started

```bash
npm install
npm run dev
```

The development server starts on `http://localhost:5173`.

## Market Data Configuration

This open-source repository does **not** include the private hosted API proxy
used by Silk Road's packaged builds. It also does not include any secrets,
server code, deployment blueprint, or environment files.

Without local credentials or your own proxy, the app keeps working with sample
data and fallback provider states. To enable live Alpaca data in development,
create a local `.env.local` file. This file is gitignored.

```bash
ALPACA_CLIENT_ID=
ALPACA_CLIENT_SECRET=
ALPACA_API_KEY_ID=
ALPACA_API_SECRET_KEY=
ALPACA_DATA_BASE_URL=https://data.alpaca.markets
ALPACA_TRADING_BASE_URL=https://paper-api.alpaca.markets
ALPACA_AUTH_BASE_URL=https://authx.alpaca.markets
ALPACA_STOCK_FEED=iex
ALPACA_CRYPTO_LOCATION=us
```

You can also point local development at your own compatible proxy:

```bash
SILK_ROAD_REMOTE_API_URL=https://your-own-proxy.example.com
```

Never commit `.env.local`, real credentials, or private proxy URLs.

For the Electron app, users can configure their own remote API server at:

```text
~/Library/Application Support/Silk Road Research/server-config.json
```

Example:

```json
{
  "serverUrl": "https://your-own-proxy.example.com"
}
```

If no server is configured, Electron uses local credentials if the user provides
them; otherwise live Alpaca requests are unavailable.

## Scripts

- `npm run dev` starts the Vite development server.
- `npm run build` type-checks and builds the app.
- `npm run preview` serves the production build locally.
- `npm run license:check` checks package-lock license metadata.
- `npm run check` runs the license check and production build.

## Project Structure

- `src/App.tsx` contains the main React application.
- `src/data/sampleData.ts` provides the offline sample universe.
- `src/lib/alpacaData.ts` loads bars and news through the local Vite middleware.
- `src/lib/marketUniverse.ts` loads and merges Alpaca asset catalogs and snapshots.
- `vite.config.ts` configures local Alpaca development middleware.

## Not Included

The private API proxy server and deployment files are intentionally not part of
this repository. If you operate a hosted proxy, keep it in a separate private
repository and set secrets only in your hosting provider's environment settings.

## Financial Disclaimer

This software is for research and education. It is not financial advice and
does not recommend buying, selling, or holding any asset. Verify all data and
consult a qualified professional before making financial decisions.

## Contributing

Contributions are welcome. Please read CONTRIBUTING.md and CODE_OF_CONDUCT.md
before opening issues or pull requests.

## Security

Please do not report suspected vulnerabilities in public issues. See
SECURITY.md for the reporting process.
