import { assets, evidence, getAsset } from "../data/sampleData";
import { calculatePortfolio } from "./portfolio";
import type { Asset, Holding, ResearchRating } from "../types";

export function getResearchRating(
  symbol: string,
  assetUniverse: Asset[] = assets
): ResearchRating {
  const asset = getAsset(symbol, assetUniverse);
  const items = evidence.filter((item) => item.symbol === symbol);
  const sentimentScore = items.reduce((score, item) => {
    if (item.sentiment === "positive") return score + 1;
    if (item.sentiment === "negative") return score - 1;
    return score;
  }, 0);

  if (asset.changePct > 1.5 && sentimentScore >= 0) return "constructive";
  if (asset.changePct < -0.8 || sentimentScore < 0) return "cautious";
  return "balanced";
}

export function researchSummary(
  symbol: string,
  assetUniverse: Asset[] = assets
): {
  rating: ResearchRating;
  thesis: string;
  strengths: string[];
  risks: string[];
} {
  const asset = getAsset(symbol, assetUniverse);
  const rating = getResearchRating(symbol, assetUniverse);

  const commonStrengths = [
    `${asset.name} has identifiable thesis drivers in ${asset.sector.toLowerCase()}.`,
    "Recent evidence can be tied back to public filings, market data, or news sources.",
    "Position sizing can be evaluated directly against portfolio concentration."
  ];

  const commonRisks = [
    "This view is research-only and should be checked against your time horizon and risk tolerance.",
    "Free-tier data may be delayed or incomplete until a paid or user-owned provider is configured.",
    "AI summaries can miss material context; cited sources should be reviewed before acting."
  ];

  const thesisByRating: Record<ResearchRating, string> = {
    constructive:
      "The evidence currently leans constructive, but the useful question is position size and downside tolerance, not blind optimism.",
    balanced:
      "The evidence is mixed enough to keep this on the research list, with valuation, trend, and portfolio role all needing context.",
    cautious:
      "The current evidence highlights enough risk that exposure should be reviewed carefully before increasing commitment."
  };

  return {
    rating,
    thesis: thesisByRating[rating],
    strengths: commonStrengths,
    risks: commonRisks
  };
}

export function portfolioNarrative(
  holdings: Holding[],
  assetUniverse: Asset[] = assets
): {
  strengths: string[];
  weaknesses: string[];
  watchouts: string[];
} {
  const metrics = calculatePortfolio(holdings, assetUniverse);
  const largest = metrics.concentration[0];
  const largestSector = metrics.sectorAllocation[0];
  const hasBroadMarket = holdings.some((holding) => holding.symbol === "VOO");

  return {
    strengths: [
      hasBroadMarket
        ? "Broad-market ETF exposure gives the portfolio a stabilizing core."
        : "Holdings are simple enough for a user to understand every major driver.",
      metrics.totalGainLossPct >= 0
        ? "The portfolio is above cost basis, which gives room to rebalance deliberately."
        : "The portfolio can be reviewed position by position without complex derivatives exposure.",
      "Single-name risks are visible and can be tied to the evidence rail."
    ],
    weaknesses: [
      largest && largest.weight > 30
        ? `${largest.symbol} is above 30% of the portfolio, creating single-name concentration risk.`
        : "The portfolio still needs explicit target weights for each holding.",
      largestSector && largestSector.weight > 45
        ? `${largestSector.sector} exposure is high relative to the rest of the account.`
        : "Sector exposure is readable, but not yet compared against a benchmark.",
      "Manual/free-tier data can lag until a broker or paid data provider is connected."
    ],
    watchouts: [
      "Review positions after major earnings, guidance changes, or unexpected SEC filings.",
      "Treat AI ratings as research labels, not personalized buy or sell instructions.",
      "Set a maximum position weight before adding to high-momentum names."
    ]
  };
}
