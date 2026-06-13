export type View =
  | "research"
  | "aiResearch"
  | "news"
  | "portfolio"
  | "settings"
  | "trading"
  | "scanners"
  | "tradingView";

export type AIProvider = "freeCloud" | "ollama" | "byoKey";

export type ByoKeyProvider = "openai" | "anthropic" | "gemini" | "opencode";

export type OllamaModel = {
  name: string;
  model?: string;
  modifiedAt?: string;
  size?: number;
  digest?: string;
};

export type OllamaStatus = {
  available: boolean;
  baseUrl: string;
  models: OllamaModel[];
  checkedAt: string;
  message: string;
};

export type OllamaGenerateResult = {
  model: string;
  text: string;
};

export type ChartRange = "1M" | "3M" | "6M" | "1Y" | "2Y" | "ALL";

export type TradingViewTimeframe = "1" | "5" | "15" | "60" | "D" | "W";

export type TradingViewStatus = {
  configuredPort: number;
  cdpConnected: boolean;
  apiAvailable: boolean;
  activeChart: boolean;
  tabCount: number;
  activeTitle?: string;
  websocketUrl?: string;
  checkedAt: string;
  launchCommand: string;
  message: string;
};

export type TradingViewLaunchResult = {
  ok: boolean;
  command: string;
  message: string;
};

export type TelegramStatus = {
  configured: boolean;
  checkedAt: string;
  message: string;
};

export type PremarketGapper = {
  rank: number;
  symbol: string;
  name: string;
  price: number;
  gapPct: number;
  premarketVolume: number;
  catalyst: string | null;
  headlines: string[];
};

export type PremarketScan = {
  scannedAt: string;
  gappers: PremarketGapper[];
};

export type TrendJoinResultCode = "PASS" | "fail_daily" | "fail_intraday";

export type TrendJoinResult = {
  symbol: string;
  name: string;
  result: TrendJoinResultCode;
  currPrice: number;
  prevDailyHigh: number;
  prevDailyClose: number;
  sma200: number;
  pmh: number;
  todayHod: number;
  reason: string;
};

export type TrendJoinScan = {
  scannedAt: string;
  candidatesChecked: number;
  hits: TrendJoinResult[];
  allResults: TrendJoinResult[];
};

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
  byoProvider?: ByoKeyProvider;
  byoModel?: string;
  byoConnectedProviders?: Partial<Record<ByoKeyProvider, { label: string; connectedAt: string }>>;
  cloudModel?: string;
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
