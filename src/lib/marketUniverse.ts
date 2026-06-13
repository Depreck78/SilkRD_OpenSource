import type { Asset } from "../types";

type ProviderStatus = "idle" | "loading" | "live" | "fallback" | "error";

export type UniverseProviderState = {
  stocks: ProviderStatus;
  crypto: ProviderStatus;
  stockCount: number;
  cryptoCount: number;
  message: string;
};

type AlpacaAsset = {
  id?: string;
  class?: string;
  exchange?: string;
  symbol: string;
  name: string;
  status?: string;
  tradable?: boolean;
};

type AlpacaSnapshot = {
  latestTrade?: { p?: number; t?: string; s?: number };
  latestQuote?: { bp?: number; ap?: number; t?: string };
  dailyBar?: { c?: number; v?: number };
  prevDailyBar?: { c?: number };
};

type AlpacaSnapshotPayload = {
  snapshots?: Record<string, AlpacaSnapshot>;
};

export const initialUniverseProviderState: UniverseProviderState = {
  stocks: "idle",
  crypto: "idle",
  stockCount: 0,
  cryptoCount: 0,
  message: "Sample universe loaded"
};

export async function loadAlpacaStockAssets(): Promise<Asset[]> {
  const response = await fetch(
    "/api/alpaca/trading/v2/assets?asset_class=us_equity&status=active"
  );

  if (!response.ok) {
    throw new Error(`Alpaca stock assets request failed with ${response.status}`);
  }

  const alpacaAssets = (await response.json()) as AlpacaAsset[];

  return alpacaAssets
    .filter((asset) => asset.symbol && asset.name && asset.status !== "inactive")
    .map((asset) => {
      const isEtf =
        /\bETF\b/i.test(asset.name) ||
        /\bFUND\b/i.test(asset.name) ||
        /\bTRUST\b/i.test(asset.name) ||
        /\bSHARES\b/i.test(asset.name);

      return {
        symbol: asset.symbol,
        name: asset.name,
        type: isEtf ? "ETF" : "Stock",
        sector: asset.exchange || "US Listed",
        price: 0,
        changePct: 0,
        marketCap: "Alpaca quote needed",
        volume: "Alpaca asset catalog",
        exchange: asset.exchange,
        providerId: asset.id,
        source: "alpaca",
        dataStatus: "catalog",
        description:
          "Alpaca US equity asset. Load a quote or chart to replace catalog data with market data."
      } satisfies Asset;
    });
}

export async function loadAlpacaCryptoAssets(): Promise<Asset[]> {
  const response = await fetch(
    "/api/alpaca/trading/v2/assets?asset_class=crypto&status=active"
  );

  if (!response.ok) {
    throw new Error(`Alpaca crypto assets request failed with ${response.status}`);
  }

  const alpacaAssets = (await response.json()) as AlpacaAsset[];

  return alpacaAssets
    .filter((asset) => asset.symbol && asset.name && asset.status !== "inactive")
    .map((asset) => {
      const displaySymbol = asset.symbol.endsWith("/USD")
        ? asset.symbol.replace("/USD", "")
        : asset.symbol;

      return {
        symbol: displaySymbol,
        name: asset.name,
        type: "Crypto",
        sector: "Crypto",
        price: 0,
        changePct: 0,
        marketCap: "Alpaca quote needed",
        volume: "Alpaca crypto catalog",
        exchange: asset.exchange,
        providerId: asset.symbol,
        source: "alpaca",
        dataStatus: "catalog",
        description:
          "Alpaca crypto asset. Load a quote or chart to replace catalog data with market data."
      } satisfies Asset;
    });
}

export async function loadAlpacaSnapshots(assets: Asset[]): Promise<Asset[]> {
  const stockSymbols = assets
    .filter((asset) => asset.type !== "Crypto")
    .map((asset) => alpacaMarketSymbol(asset))
    .slice(0, 100);
  const cryptoSymbols = assets
    .filter((asset) => asset.type === "Crypto")
    .map((asset) => alpacaMarketSymbol(asset))
    .slice(0, 100);

  const [stockResult, cryptoResult] = await Promise.allSettled([
    stockSymbols.length
      ? loadSnapshotPayload("stock", stockSymbols)
      : Promise.resolve({} as Record<string, AlpacaSnapshot>),
    cryptoSymbols.length
      ? loadSnapshotPayload("crypto", cryptoSymbols)
      : Promise.resolve({} as Record<string, AlpacaSnapshot>)
  ]);
  const stockSnapshots = stockResult.status === "fulfilled" ? stockResult.value : {};
  const cryptoSnapshots = cryptoResult.status === "fulfilled" ? cryptoResult.value : {};

  return assets.map((asset) => {
    const snapshot =
      asset.type === "Crypto"
        ? cryptoSnapshots[alpacaMarketSymbol(asset)]
        : stockSnapshots[asset.symbol];

    if (!snapshot) {
      return asset;
    }

    const price = snapshot.latestTrade?.p ?? midpoint(snapshot.latestQuote) ?? snapshot.dailyBar?.c;
    const previousClose = snapshot.prevDailyBar?.c;
    const changePct =
      price && previousClose ? ((price - previousClose) / previousClose) * 100 : asset.changePct;

    return {
      ...asset,
      price: price ?? asset.price,
      changePct,
      volume: snapshot.dailyBar?.v
        ? compactNumber(snapshot.dailyBar.v)
        : asset.volume,
      source: "alpaca",
      dataStatus: price ? "live" : asset.dataStatus,
      lastUpdated: snapshot.latestTrade?.t ?? snapshot.latestQuote?.t ?? asset.lastUpdated
    };
  });
}

export function mergeAssetUniverses(existing: Asset[], incoming: Asset[]): Asset[] {
  const merged = new Map(existing.map((asset) => [assetKey(asset), asset]));

  for (const asset of incoming) {
    const key = assetKey(asset);
    const current = merged.get(key);

    if (!current || asset.source === "alpaca" || asset.dataStatus === "live") {
      merged.set(key, {
        ...current,
        ...asset,
        price:
          asset.dataStatus === "catalog" && current?.price
            ? current.price
            : asset.price,
        changePct:
          asset.dataStatus === "catalog" && current?.changePct
            ? current.changePct
            : asset.changePct,
        volume:
          asset.dataStatus === "catalog" && current?.volume
            ? current.volume
            : asset.volume,
        marketCap:
          asset.dataStatus === "catalog" && current?.marketCap
            ? current.marketCap
            : asset.marketCap,
        dataStatus:
          asset.dataStatus === "catalog" && current?.dataStatus && current.dataStatus !== "catalog"
            ? current?.dataStatus
            : asset.dataStatus,
        description:
          current?.source === "sample" && asset.dataStatus === "live"
            ? current.description
            : asset.description
      });
    }
  }

  return Array.from(merged.values()).sort((a, b) => {
    if (a.type !== b.type) {
      return typeWeight(a.type) - typeWeight(b.type);
    }

    return a.symbol.localeCompare(b.symbol);
  });
}

export function assetKey(asset: Asset): string {
  return `${asset.type}:${asset.symbol}`;
}

async function loadSnapshotPayload(
  kind: "stock" | "crypto",
  symbols: string[]
): Promise<Record<string, AlpacaSnapshot>> {
  const query = new URLSearchParams({ symbols: symbols.join(",") });

  if (kind === "stock") {
    query.set("feed", "iex");
  }

  const path =
    kind === "stock"
      ? `/api/alpaca/data/v2/stocks/snapshots?${query}`
      : `/api/alpaca/data/v1beta3/crypto/us/snapshots?${query}`;
  const response = await fetch(path);

  if (!response.ok) {
    throw new Error(`Alpaca ${kind} snapshots failed with ${response.status}`);
  }

  const payload = (await response.json()) as AlpacaSnapshotPayload;
  return payload.snapshots ?? {};
}

function midpoint(quote: AlpacaSnapshot["latestQuote"]): number | undefined {
  if (!quote?.bp || !quote.ap) return undefined;
  return (quote.bp + quote.ap) / 2;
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

function typeWeight(type: Asset["type"]): number {
  if (type === "Stock") return 0;
  if (type === "ETF") return 1;
  return 2;
}

function compactNumber(value: number): string {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1
  }).format(value);
}
