import type { Asset, ChartRange, EvidenceItem, OHLCVBar } from "../types";

type AlpacaBar = {
  t: string;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
};

type AlpacaBarsPayload = {
  bars?: Record<string, AlpacaBar[]>;
};

type AlpacaNewsPayload = {
  news?: Array<{
    id: number;
    headline: string;
    summary?: string;
    source?: string;
    url?: string;
    created_at?: string;
    symbols?: string[];
  }>;
};

const rangeDays: Record<ChartRange, number> = {
  "1M": 36,
  "3M": 110,
  "6M": 210,
  "1Y": 390,
  "2Y": 760,
  ALL: 1825
};

export async function loadAlpacaBars(
  asset: Asset,
  range: ChartRange
): Promise<OHLCVBar[]> {
  const end = new Date();
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - rangeDays[range]);

  const query = new URLSearchParams({
    symbols: alpacaMarketSymbol(asset),
    timeframe: "1Day",
    start: start.toISOString(),
    end: end.toISOString(),
    limit: "10000"
  });

  const path =
    asset.type === "Crypto"
      ? `/api/alpaca/data/v1beta3/crypto/us/bars?${query}`
      : `/api/alpaca/data/v2/stocks/bars?${withStockFeed(query)}`;
  const response = await fetch(path);

  if (!response.ok) {
    throw new Error(`Alpaca bars failed with ${response.status}`);
  }

  const payload = (await response.json()) as AlpacaBarsPayload;
  const bars = payload.bars?.[alpacaMarketSymbol(asset)] ?? [];

  return bars.map((bar) => ({
    time: bar.t.slice(0, 10),
    open: bar.o,
    high: bar.h,
    low: bar.l,
    close: bar.c,
    volume: bar.v
  }));
}

export async function loadAlpacaNews(asset: Asset): Promise<EvidenceItem[]> {
  if (asset.type === "Crypto") {
    return [];
  }

  const query = new URLSearchParams({
    symbols: asset.symbol,
    limit: "50",
    sort: "desc"
  });
  const response = await fetch(`/api/alpaca/data/v1beta1/news?${query}`);

  if (!response.ok) {
    throw new Error(`Alpaca news failed with ${response.status}`);
  }

  const payload = (await response.json()) as AlpacaNewsPayload;

  return (payload.news ?? []).map((item) => ({
    id: `alpaca-news-${item.id}`,
    symbol: asset.symbol,
    kind: "news",
    title: item.headline,
    source: item.source || "Alpaca News",
    url: item.url || "https://alpaca.markets/",
    date: item.created_at?.slice(0, 10) || "Latest",
    sentiment: "neutral",
    summary:
      item.summary ||
      "Alpaca news result. Open the source to review the full article before making any investment decision."
  }));
}

function withStockFeed(query: URLSearchParams): string {
  query.set("feed", "iex");
  return query.toString();
}

function alpacaMarketSymbol(asset: Asset): string {
  if (asset.type === "Crypto" && asset.providerId?.includes("/")) {
    return asset.providerId;
  }

  if (asset.type === "Crypto") {
    return `${asset.symbol}/USD`;
  }

  return asset.symbol;
}
