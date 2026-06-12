export type View = "research" | "aiResearch" | "news" | "portfolio" | "settings" | "trading";

export type AIProvider = "freeCloud" | "ollama" | "byoKey";

export type ChartRange = "1M" | "3M" | "6M" | "1Y" | "2Y" | "ALL";

export type StorageMode = "local" | "hybrid";

export type Sentiment = "positive" | "neutral" | "negative";

export type ResearchRating = "constructive" | "balanced" | "cautious";

export type Asset = {
  symbol: string;
  name: string;
  type: "Stock" | "ETF" | "Crypto";
  sector: string;
  price: number;
  changePct: number;
  marketCap: string;
  volume: string;
  expenseRatio?: string;
  exchange?: string;
  providerId?: string;
  source?: "sample" | "sec" | "coingecko" | "alpaca";
  dataStatus?: "sample" | "live" | "catalog";
  lastUpdated?: string;
  description: string;
};

export type OHLCVBar = {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type EvidenceItem = {
  id: string;
  symbol: string;
  kind: "news" | "filing" | "data";
  title: string;
  source: string;
  url: string;
  date: string;
  sentiment: Sentiment;
  summary: string;
};

export type Holding = {
  id: string;
  symbol: string;
  shares: number;
  averageCost: number;
  broker: string;
};

export type Trade = {
  id: string;
  date: string;
  symbol: string;
  side: "Buy" | "Sell";
  shares: number;
  price: number;
  broker: string;
};

export type SettingsState = {
  aiProvider: AIProvider;
  localModelUrl: string;
  byoKeyLabel: string;
  alphaVantageKey: string;
  snapTradeMode: "notConnected" | "demoConnected";
  storageMode: StorageMode;
  selectedModel?: string;
};

export type AIUsage = {
  freeCloudUsedToday: number;
  freeCloudDailyLimit: number;
  lastRunAt: string;
};

export type PortfolioMetrics = {
  totalValue: number;
  totalCost: number;
  totalGainLoss: number;
  totalGainLossPct: number;
  concentration: Array<{ symbol: string; weight: number; value: number }>;
  sectorAllocation: Array<{ sector: string; weight: number; value: number }>;
};
