import type { Asset, EvidenceItem, Holding, Trade } from "../types";

export const assets: Asset[] = [
  {
    symbol: "AAPL",
    name: "Apple Inc.",
    type: "Stock",
    sector: "Consumer Technology",
    price: 212.44,
    changePct: 0.86,
    marketCap: "$3.2T",
    volume: "54.8M",
    description:
      "A global device, services, and silicon business with recurring services revenue and high consumer brand durability."
  },
  {
    symbol: "MSFT",
    name: "Microsoft Corp.",
    type: "Stock",
    sector: "Enterprise Software",
    price: 489.16,
    changePct: 1.22,
    marketCap: "$3.6T",
    volume: "28.1M",
    description:
      "A diversified software and cloud platform company with exposure to productivity, Azure infrastructure, security, gaming, and AI workloads."
  },
  {
    symbol: "NVDA",
    name: "NVIDIA Corp.",
    type: "Stock",
    sector: "Semiconductors",
    price: 182.72,
    changePct: 2.41,
    marketCap: "$4.5T",
    volume: "219.3M",
    description:
      "A compute platform company centered on accelerated GPUs, AI data center systems, networking, and developer software."
  },
  {
    symbol: "VOO",
    name: "Vanguard S&P 500 ETF",
    type: "ETF",
    sector: "Broad Market ETF",
    price: 548.93,
    changePct: 0.34,
    marketCap: "$1.3T AUM",
    volume: "6.9M",
    expenseRatio: "0.03%",
    description:
      "A low-cost ETF tracking the S&P 500, giving broad exposure to large-cap US equities."
  },
  {
    symbol: "TSLA",
    name: "Tesla Inc.",
    type: "Stock",
    sector: "Automotive & Energy",
    price: 336.58,
    changePct: -1.18,
    marketCap: "$1.1T",
    volume: "82.4M",
    description:
      "An electric vehicle, battery, software, autonomy, and energy storage business with high cyclicality and narrative sensitivity."
  },
  {
    symbol: "JPM",
    name: "JPMorgan Chase & Co.",
    type: "Stock",
    sector: "Financials",
    price: 294.21,
    changePct: 0.18,
    marketCap: "$812B",
    volume: "9.6M",
    description:
      "A diversified US bank with consumer banking, investment banking, payments, asset management, and trading exposure."
  },
  {
    symbol: "GOOGL",
    name: "Alphabet Inc.",
    type: "Stock",
    sector: "Digital Advertising & AI",
    price: 187.36,
    changePct: 0.64,
    marketCap: "$2.3T",
    volume: "31.2M",
    description:
      "A search, ads, cloud, YouTube, Android, and AI infrastructure company with durable cash generation."
  },
  {
    symbol: "AMZN",
    name: "Amazon.com Inc.",
    type: "Stock",
    sector: "E-Commerce & Cloud",
    price: 223.18,
    changePct: 1.08,
    marketCap: "$2.4T",
    volume: "42.5M",
    description:
      "A global commerce, logistics, advertising, and AWS cloud platform with scale-driven margin optionality."
  },
  {
    symbol: "META",
    name: "Meta Platforms Inc.",
    type: "Stock",
    sector: "Social Platforms & AI",
    price: 642.9,
    changePct: 1.74,
    marketCap: "$1.6T",
    volume: "18.4M",
    description:
      "A family of social platforms with advertising economics, AI recommendation systems, and metaverse spending exposure."
  },
  {
    symbol: "BRK.B",
    name: "Berkshire Hathaway Inc.",
    type: "Stock",
    sector: "Diversified Holdings",
    price: 501.22,
    changePct: 0.22,
    marketCap: "$1.1T",
    volume: "4.8M",
    description:
      "A diversified holding company with insurance float, operating businesses, and a large public equity portfolio."
  },
  {
    symbol: "LLY",
    name: "Eli Lilly and Co.",
    type: "Stock",
    sector: "Pharmaceuticals",
    price: 928.4,
    changePct: 0.91,
    marketCap: "$882B",
    volume: "3.9M",
    description:
      "A pharmaceutical company with major diabetes, obesity, oncology, and immunology growth drivers."
  },
  {
    symbol: "UNH",
    name: "UnitedHealth Group Inc.",
    type: "Stock",
    sector: "Managed Care",
    price: 312.7,
    changePct: -0.54,
    marketCap: "$286B",
    volume: "7.1M",
    description:
      "A health insurance and services company with exposure to medical cost trends, regulation, and Optum growth."
  },
  {
    symbol: "AVGO",
    name: "Broadcom Inc.",
    type: "Stock",
    sector: "Semiconductors",
    price: 289.15,
    changePct: 1.36,
    marketCap: "$1.35T",
    volume: "24.7M",
    description:
      "A semiconductor and infrastructure software company with networking, custom silicon, VMware, and AI infrastructure exposure."
  },
  {
    symbol: "COST",
    name: "Costco Wholesale Corp.",
    type: "Stock",
    sector: "Retail",
    price: 1012.6,
    changePct: 0.38,
    marketCap: "$449B",
    volume: "2.2M",
    description:
      "A membership warehouse retailer with high traffic loyalty, recurring fee income, and defensive consumer staples exposure."
  },
  {
    symbol: "XOM",
    name: "Exxon Mobil Corp.",
    type: "Stock",
    sector: "Energy",
    price: 116.82,
    changePct: -0.16,
    marketCap: "$513B",
    volume: "15.1M",
    description:
      "An integrated energy company tied to oil, gas, refining margins, chemicals, and capital return discipline."
  },
  {
    symbol: "WMT",
    name: "Walmart Inc.",
    type: "Stock",
    sector: "Retail",
    price: 102.44,
    changePct: 0.49,
    marketCap: "$823B",
    volume: "19.8M",
    description:
      "A large-scale retailer with grocery traffic, marketplace growth, advertising, and international exposure."
  },
  {
    symbol: "V",
    name: "Visa Inc.",
    type: "Stock",
    sector: "Payments",
    price: 356.77,
    changePct: 0.31,
    marketCap: "$693B",
    volume: "6.3M",
    description:
      "A global payments network tied to consumer spending, cross-border travel, and digital transaction growth."
  },
  {
    symbol: "MA",
    name: "Mastercard Inc.",
    type: "Stock",
    sector: "Payments",
    price: 579.04,
    changePct: 0.27,
    marketCap: "$529B",
    volume: "3.1M",
    description:
      "A global payments network with cross-border, services, tokenization, and secular cash-to-card conversion drivers."
  },
  {
    symbol: "HD",
    name: "Home Depot Inc.",
    type: "Stock",
    sector: "Home Improvement",
    price: 374.19,
    changePct: -0.28,
    marketCap: "$371B",
    volume: "4.4M",
    description:
      "A home improvement retailer exposed to housing turnover, renovation demand, professional contractors, and consumer spending."
  },
  {
    symbol: "PG",
    name: "Procter & Gamble Co.",
    type: "Stock",
    sector: "Consumer Staples",
    price: 168.8,
    changePct: 0.12,
    marketCap: "$397B",
    volume: "6.6M",
    description:
      "A branded consumer staples company with pricing power, household product demand, and defensive cash flows."
  },
  {
    symbol: "JNJ",
    name: "Johnson & Johnson",
    type: "Stock",
    sector: "Healthcare",
    price: 156.28,
    changePct: -0.09,
    marketCap: "$376B",
    volume: "8.5M",
    description:
      "A diversified healthcare company focused on pharmaceuticals and medtech after consumer health separation."
  },
  {
    symbol: "KO",
    name: "Coca-Cola Co.",
    type: "Stock",
    sector: "Consumer Staples",
    price: 71.16,
    changePct: 0.2,
    marketCap: "$306B",
    volume: "13.7M",
    description:
      "A global beverage company with strong brands, bottling economics, and defensive international cash flows."
  },
  {
    symbol: "PEP",
    name: "PepsiCo Inc.",
    type: "Stock",
    sector: "Consumer Staples",
    price: 176.34,
    changePct: 0.18,
    marketCap: "$242B",
    volume: "5.9M",
    description:
      "A snack and beverage company with brand durability, pricing power, and emerging market growth exposure."
  },
  {
    symbol: "SPY",
    name: "SPDR S&P 500 ETF Trust",
    type: "ETF",
    sector: "Broad Market ETF",
    price: 602.11,
    changePct: 0.33,
    marketCap: "$600B AUM",
    volume: "62.1M",
    expenseRatio: "0.09%",
    description:
      "A highly liquid ETF tracking the S&P 500, often used for broad US equity exposure and tactical allocation."
  },
  {
    symbol: "QQQ",
    name: "Invesco QQQ Trust",
    type: "ETF",
    sector: "Growth ETF",
    price: 528.74,
    changePct: 0.78,
    marketCap: "$335B AUM",
    volume: "37.8M",
    expenseRatio: "0.20%",
    description:
      "A Nasdaq-100 ETF with heavy exposure to mega-cap technology, communication services, and growth companies."
  },
  {
    symbol: "VTI",
    name: "Vanguard Total Stock Market ETF",
    type: "ETF",
    sector: "Broad Market ETF",
    price: 301.25,
    changePct: 0.29,
    marketCap: "$470B AUM",
    volume: "4.5M",
    expenseRatio: "0.03%",
    description:
      "A low-cost ETF tracking nearly the full US equity market across large, mid, small, and micro-cap stocks."
  },
  {
    symbol: "SCHD",
    name: "Schwab US Dividend Equity ETF",
    type: "ETF",
    sector: "Dividend ETF",
    price: 81.92,
    changePct: 0.14,
    marketCap: "$62B AUM",
    volume: "3.8M",
    expenseRatio: "0.06%",
    description:
      "A dividend-focused ETF emphasizing quality, profitability, and dividend sustainability."
  },
  {
    symbol: "IWM",
    name: "iShares Russell 2000 ETF",
    type: "ETF",
    sector: "Small Cap ETF",
    price: 227.81,
    changePct: -0.22,
    marketCap: "$72B AUM",
    volume: "29.4M",
    expenseRatio: "0.19%",
    description:
      "A small-cap equity ETF tracking Russell 2000 companies, often sensitive to rates, credit, and domestic growth."
  },
  {
    symbol: "TLT",
    name: "iShares 20+ Year Treasury Bond ETF",
    type: "ETF",
    sector: "Treasury ETF",
    price: 91.38,
    changePct: -0.33,
    marketCap: "$55B AUM",
    volume: "41.2M",
    expenseRatio: "0.15%",
    description:
      "A long-duration US Treasury ETF sensitive to interest rates, inflation expectations, and recession risk."
  },
  {
    symbol: "GLD",
    name: "SPDR Gold Shares",
    type: "ETF",
    sector: "Commodity ETF",
    price: 228.47,
    changePct: 0.45,
    marketCap: "$64B AUM",
    volume: "9.8M",
    expenseRatio: "0.40%",
    description:
      "A gold ETF used for commodity exposure, currency debasement hedging, and macro risk diversification."
  },
  {
    symbol: "BTC",
    name: "Bitcoin",
    type: "Crypto",
    sector: "Crypto · Store of Value",
    price: 62084,
    changePct: 1.24,
    marketCap: "$1.24T",
    volume: "$27.9B",
    providerId: "bitcoin",
    source: "sample",
    dataStatus: "sample",
    description:
      "The largest cryptoasset by market capitalization, often treated as digital scarcity and macro liquidity exposure."
  },
  {
    symbol: "ETH",
    name: "Ethereum",
    type: "Crypto",
    sector: "Crypto · Smart Contracts",
    price: 1639.87,
    changePct: 0.92,
    marketCap: "$198B",
    volume: "$12.8B",
    providerId: "ethereum",
    source: "sample",
    dataStatus: "sample",
    description:
      "A smart-contract network with staking, stablecoin, DeFi, tokenization, and layer-2 ecosystem exposure."
  },
  {
    symbol: "SOL",
    name: "Solana",
    type: "Crypto",
    sector: "Crypto · Smart Contracts",
    price: 131.8,
    changePct: 2.66,
    marketCap: "$73B",
    volume: "$3.7B",
    providerId: "solana",
    source: "sample",
    dataStatus: "sample",
    description:
      "A high-throughput smart-contract network with consumer crypto, DeFi, payments, and validator ecosystem exposure."
  },
  {
    symbol: "XRP",
    name: "XRP",
    type: "Crypto",
    sector: "Crypto · Payments",
    price: 2.18,
    changePct: -0.35,
    marketCap: "$129B",
    volume: "$2.4B",
    providerId: "ripple",
    source: "sample",
    dataStatus: "sample",
    description:
      "A payments-oriented cryptoasset whose market narrative is tied to liquidity, adoption, and regulatory developments."
  },
  {
    symbol: "BNB",
    name: "BNB",
    type: "Crypto",
    sector: "Crypto · Exchange Ecosystem",
    price: 588.44,
    changePct: 0.48,
    marketCap: "$86B",
    volume: "$1.5B",
    providerId: "binancecoin",
    source: "sample",
    dataStatus: "sample",
    description:
      "An exchange-ecosystem cryptoasset tied to chain usage, trading activity, and Binance ecosystem demand."
  },
  {
    symbol: "DOGE",
    name: "Dogecoin",
    type: "Crypto",
    sector: "Crypto · Meme",
    price: 0.145,
    changePct: 3.82,
    marketCap: "$21B",
    volume: "$1.2B",
    providerId: "dogecoin",
    source: "sample",
    dataStatus: "sample",
    description:
      "A meme-origin cryptoasset whose price action is highly sentiment, liquidity, and community driven."
  },
  {
    symbol: "ADA",
    name: "Cardano",
    type: "Crypto",
    sector: "Crypto · Smart Contracts",
    price: 0.41,
    changePct: 1.09,
    marketCap: "$15B",
    volume: "$520M",
    providerId: "cardano",
    source: "sample",
    dataStatus: "sample",
    description:
      "A proof-of-stake smart-contract network with research-led development and ecosystem adoption risk."
  },
  {
    symbol: "LINK",
    name: "Chainlink",
    type: "Crypto",
    sector: "Crypto · Oracles",
    price: 13.2,
    changePct: 1.88,
    marketCap: "$8.9B",
    volume: "$614M",
    providerId: "chainlink",
    source: "sample",
    dataStatus: "sample",
    description:
      "A decentralized oracle network tied to blockchain data feeds, cross-chain messaging, and institutional tokenization use cases."
  },
  {
    symbol: "AVAX",
    name: "Avalanche",
    type: "Crypto",
    sector: "Crypto · Smart Contracts",
    price: 18.72,
    changePct: -1.06,
    marketCap: "$7.9B",
    volume: "$483M",
    providerId: "avalanche-2",
    source: "sample",
    dataStatus: "sample",
    description:
      "A smart-contract platform focused on high-throughput networks, subnets, DeFi, and tokenization experiments."
  },
  {
    symbol: "DOT",
    name: "Polkadot",
    type: "Crypto",
    sector: "Crypto · Interoperability",
    price: 3.68,
    changePct: -0.84,
    marketCap: "$5.8B",
    volume: "$252M",
    providerId: "polkadot",
    source: "sample",
    dataStatus: "sample",
    description:
      "An interoperability-focused crypto network with parachain architecture and ecosystem execution risk."
  }
];

export const defaultHoldings: Holding[] = [
  { id: "h-1", symbol: "VOO", shares: 18, averageCost: 492.1, broker: "Manual" },
  { id: "h-2", symbol: "MSFT", shares: 11, averageCost: 407.2, broker: "Manual" },
  { id: "h-3", symbol: "NVDA", shares: 34, averageCost: 128.4, broker: "Manual" },
  { id: "h-4", symbol: "AAPL", shares: 20, averageCost: 186.5, broker: "Manual" },
  { id: "h-5", symbol: "JPM", shares: 14, averageCost: 224.8, broker: "Manual" }
];

export const defaultTrades: Trade[] = [
  {
    id: "t-1",
    date: "2026-05-29",
    symbol: "NVDA",
    side: "Buy",
    shares: 8,
    price: 171.4,
    broker: "Manual"
  },
  {
    id: "t-2",
    date: "2026-05-16",
    symbol: "VOO",
    side: "Buy",
    shares: 3,
    price: 539.2,
    broker: "Manual"
  },
  {
    id: "t-3",
    date: "2026-04-30",
    symbol: "TSLA",
    side: "Sell",
    shares: 5,
    price: 302.7,
    broker: "Manual"
  }
];

export const evidence: EvidenceItem[] = [
  {
    id: "e-aapl-1",
    symbol: "AAPL",
    kind: "filing",
    title: "Latest 10-Q shows services mix and buyback cadence",
    source: "SEC EDGAR",
    url: "https://www.sec.gov/edgar/search/",
    date: "2026-05-02",
    sentiment: "positive",
    summary:
      "Services revenue and shareholder returns remain core to the thesis, while hardware cycles still drive near-term volatility."
  },
  {
    id: "e-aapl-2",
    symbol: "AAPL",
    kind: "news",
    title: "Supply-chain checks point to steady premium demand",
    source: "GDELT",
    url: "https://www.gdeltproject.org/",
    date: "2026-06-08",
    sentiment: "neutral",
    summary:
      "Coverage is mixed: premium device demand appears stable, but replacement cycles remain longer than historical norms."
  },
  {
    id: "e-msft-1",
    symbol: "MSFT",
    kind: "filing",
    title: "Cloud backlog and capex remain the key tension",
    source: "SEC EDGAR",
    url: "https://www.sec.gov/edgar/search/",
    date: "2026-04-24",
    sentiment: "positive",
    summary:
      "Revenue durability is strong, but AI infrastructure spending needs continued gross-margin discipline."
  },
  {
    id: "e-msft-2",
    symbol: "MSFT",
    kind: "news",
    title: "Enterprise AI contracts keep Azure demand in focus",
    source: "GDELT",
    url: "https://www.gdeltproject.org/",
    date: "2026-06-07",
    sentiment: "positive",
    summary:
      "Recent coverage emphasizes AI platform demand, with scrutiny on whether enterprise pilots convert into durable usage."
  },
  {
    id: "e-nvda-1",
    symbol: "NVDA",
    kind: "data",
    title: "Momentum remains strong but position risk is elevated",
    source: "Silk Road Metrics",
    url: "https://www.nvidia.com/en-us/investor-relations/",
    date: "2026-06-10",
    sentiment: "positive",
    summary:
      "Price trend and estimate revisions remain supportive, but valuation and concentration risk deserve explicit limits."
  },
  {
    id: "e-nvda-2",
    symbol: "NVDA",
    kind: "filing",
    title: "Data center concentration is the largest swing factor",
    source: "SEC EDGAR",
    url: "https://www.sec.gov/edgar/search/",
    date: "2026-05-28",
    sentiment: "neutral",
    summary:
      "The business is executing well, but demand timing, export rules, and customer concentration are watch items."
  },
  {
    id: "e-voo-1",
    symbol: "VOO",
    kind: "data",
    title: "Broad market ballast reduces single-name thesis risk",
    source: "Issuer Data",
    url: "https://investor.vanguard.com/investment-products/etfs/profile/voo",
    date: "2026-06-10",
    sentiment: "positive",
    summary:
      "Low expense broad-market exposure offsets volatility from concentrated technology positions."
  },
  {
    id: "e-tsla-1",
    symbol: "TSLA",
    kind: "news",
    title: "Coverage remains divided across autonomy, margin, and demand",
    source: "GDELT",
    url: "https://www.gdeltproject.org/",
    date: "2026-06-09",
    sentiment: "negative",
    summary:
      "Narrative strength is high, but pricing, delivery cadence, and margin pressure keep risk elevated."
  },
  {
    id: "e-jpm-1",
    symbol: "JPM",
    kind: "filing",
    title: "Credit quality and net interest income are steady watchpoints",
    source: "SEC EDGAR",
    url: "https://www.sec.gov/edgar/search/",
    date: "2026-05-06",
    sentiment: "neutral",
    summary:
      "The bank remains highly profitable, but credit normalization and rate sensitivity should be monitored."
  }
];

export function getAsset(symbol: string, universe: Asset[] = assets): Asset {
  return universe.find((asset) => asset.symbol === symbol) ?? universe[0] ?? assets[0];
}
