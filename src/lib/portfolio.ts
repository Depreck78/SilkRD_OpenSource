import { assets, getAsset } from "../data/sampleData";
import type { Asset, Holding, PortfolioMetrics } from "../types";

export function currency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0
  }).format(value);
}

export function preciseCurrency(value: number, maximumFractionDigits = 2): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits
  }).format(value);
}

export function pct(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

export function calculatePortfolio(
  holdings: Holding[],
  assetUniverse: Asset[] = assets
): PortfolioMetrics {
  const totalValue = holdings.reduce((sum, holding) => {
    const asset = getAsset(holding.symbol, assetUniverse);
    return sum + holding.shares * asset.price;
  }, 0);

  const totalCost = holdings.reduce(
    (sum, holding) => sum + holding.shares * holding.averageCost,
    0
  );

  const sectorValues = new Map<string, number>();
  const concentration = holdings
    .map((holding) => {
      const asset = getAsset(holding.symbol, assetUniverse);
      const value = holding.shares * asset.price;
      sectorValues.set(asset.sector, (sectorValues.get(asset.sector) ?? 0) + value);

      return {
        symbol: holding.symbol,
        value,
        weight: totalValue ? (value / totalValue) * 100 : 0
      };
    })
    .sort((a, b) => b.value - a.value);

  const sectorAllocation = Array.from(sectorValues.entries())
    .map(([sector, value]) => ({
      sector,
      value,
      weight: totalValue ? (value / totalValue) * 100 : 0
    }))
    .sort((a, b) => b.value - a.value);

  const totalGainLoss = totalValue - totalCost;
  const totalGainLossPct = totalCost ? (totalGainLoss / totalCost) * 100 : 0;

  return {
    totalValue,
    totalCost,
    totalGainLoss,
    totalGainLossPct,
    concentration,
    sectorAllocation
  };
}

export function parseHoldingsCsv(text: string, assetUniverse: Asset[] = assets): Holding[] {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (!lines.length) {
    return [];
  }

  const headers = lines[0].split(",").map((item) => item.trim().toLowerCase());
  const hasHeader = headers.includes("symbol") || headers.includes("ticker");
  const rows = hasHeader ? lines.slice(1) : lines;
  const symbolIndex = hasHeader
    ? Math.max(headers.indexOf("symbol"), headers.indexOf("ticker"))
    : 0;
  const sharesIndex = hasHeader ? headers.indexOf("shares") : 1;
  const costIndex = hasHeader
    ? Math.max(headers.indexOf("averagecost"), headers.indexOf("avgcost"), headers.indexOf("cost"))
    : 2;
  const brokerIndex = hasHeader ? headers.indexOf("broker") : 3;

  return rows
    .map((row, index) => {
      const columns = row.split(",").map((item) => item.trim());
      const symbol = (columns[symbolIndex] ?? "").toUpperCase();
      const shares = Number(columns[sharesIndex]);
      const averageCost = Number(columns[costIndex]);
      const broker = columns[brokerIndex] || "CSV";

      if (!symbol || Number.isNaN(shares) || Number.isNaN(averageCost)) {
        return null;
      }

      const knownAsset = assetUniverse.some((asset) => asset.symbol === symbol);
      if (!knownAsset) {
        return null;
      }

      return {
        id: `csv-${Date.now()}-${index}`,
        symbol,
        shares,
        averageCost,
        broker
      };
    })
    .filter((holding): holding is Holding => Boolean(holding));
}
