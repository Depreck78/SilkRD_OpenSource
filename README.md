# Silk Road AI Research

Silk Road AI Research is an AI-native market research cockpit for reviewing US
stocks, ETFs, crypto assets, portfolio concentration, and supporting evidence.
It is a Vite, React, and TypeScript app with optional Alpaca-backed market data.

## Features

- Searchable stock, ETF, and crypto research workspace
- Candlestick and volume charts powered by lightweight-charts
- Portfolio holdings import and concentration review
- Evidence rail for filings, news, and market data context
- AI-style research summaries with local, bring-your-own-key, and free-cloud UI modes
- Optional Alpaca proxy for live asset catalogs, bars, snapshots, and news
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
cp .env.example .env.local
npm run dev
```

The development server starts on `http://localhost:5173`.

## Environment Variables

Alpaca credentials are optional. Without them, the app keeps working with sample
data and fallback provider states.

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

Never commit `.env.local` or real credentials. The repository keeps `.env.*`
ignored except for `.env.example`.

## Scripts

- `npm run dev` starts the Vite development server.
- `npm run build` type-checks and builds the app.
- `npm run preview` serves the production build locally.
- `npm run license:check` checks package-lock license metadata.
- `npm run check` runs the license check and production build.

## Project Structure

- `src/App.tsx` contains the main React application.
- `src/data/sampleData.ts` provides the offline sample universe.
- `src/lib/alpacaData.ts` loads bars and news through the local Vite proxy.
- `src/lib/marketUniverse.ts` loads and merges Alpaca asset catalogs and snapshots.
- `vite.config.ts` configures the Alpaca development proxy.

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
