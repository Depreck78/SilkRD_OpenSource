import type { Asset, EvidenceItem, OHLCVBar, ResearchRating } from "../types";
import { pct, preciseCurrency } from "./portfolio";

export type ResearchPaperHorizon = "30 days" | "6-12 months" | "3-5 years";

export type ResearchPaperStrategy =
  | "full-diligence"
  | "long-thesis"
  | "risk-review"
  | "pair-hedge";

export type ResearchPaperMetadata = {
  id: string;
  title: string;
  symbol: string;
  assetName: string;
  createdAt: string;
  fileName: string;
  horizon: ResearchPaperHorizon;
  strategy: ResearchPaperStrategy;
  rating: ResearchRating;
  sourceCount: number;
  barCount: number;
  summary: string;
};

export type ResearchPaperArtifact = {
  metadata: ResearchPaperMetadata;
  html: string;
};

export type ResearchInput = {
  asset: Asset;
  bars: OHLCVBar[];
  evidenceItems: EvidenceItem[];
  idea: string;
  horizon: ResearchPaperHorizon;
  strategy: ResearchPaperStrategy;
  research: {
    rating: ResearchRating;
    thesis: string;
    strengths: string[];
    risks: string[];
  };
};

export type ResearchDirectoryHandle = {
  kind: "directory";
  name: string;
  queryPermission?: (descriptor: { mode: "read" | "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (descriptor: { mode: "read" | "readwrite" }) => Promise<PermissionState>;
  getDirectoryHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<ResearchDirectoryHandle>;
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<ResearchFileHandle>;
  values?: () => AsyncIterable<ResearchDirectoryHandle | ResearchFileHandle>;
};

type ResearchFileHandle = {
  kind: "file";
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<{
    write: (data: BlobPart | Blob) => Promise<void>;
    close: () => Promise<void>;
  }>;
};

const archiveFolderName = "Silk Road Research Papers";
const indexFileName = "_silk-road-paper-index.json";
const directoryDbName = "silk-road-research-archive";
const directoryStoreName = "handles";
const directoryStoreKey = "research-directory";

export function supportsResearchFolders(): boolean {
  return "showDirectoryPicker" in window && "indexedDB" in window;
}

export async function pickResearchDirectory(): Promise<ResearchDirectoryHandle | null> {
  const picker = (window as Window & {
    showDirectoryPicker?: (options?: {
      id?: string;
      mode?: "read" | "readwrite";
      startIn?: "desktop" | "documents" | "downloads";
    }) => Promise<ResearchDirectoryHandle>;
  }).showDirectoryPicker;

  if (!picker) return null;

  const root = await picker({
    id: "silk-road-research-papers",
    mode: "readwrite",
    startIn: "documents"
  });

  if (root.name === archiveFolderName) {
    return root;
  }

  return root.getDirectoryHandle(archiveFolderName, { create: true });
}

export async function hasResearchDirectoryPermission(
  directory: ResearchDirectoryHandle,
  request = false
): Promise<boolean> {
  const descriptor = { mode: "readwrite" as const };

  if (directory.queryPermission) {
    const current = await directory.queryPermission(descriptor);
    if (current === "granted") return true;
  }

  if (!request || !directory.requestPermission) {
    return false;
  }

  return (await directory.requestPermission(descriptor)) === "granted";
}

export async function saveResearchDirectoryHandle(
  directory: ResearchDirectoryHandle
): Promise<void> {
  const db = await openDirectoryDb();
  await writeIndexedDbValue(db, directoryStoreKey, directory);
  db.close();
}

export async function loadResearchDirectoryHandle(): Promise<ResearchDirectoryHandle | null> {
  if (!supportsResearchFolders()) return null;

  const db = await openDirectoryDb();
  const handle = await readIndexedDbValue<ResearchDirectoryHandle>(db, directoryStoreKey);
  db.close();
  return handle;
}

export async function saveResearchPaper(
  directory: ResearchDirectoryHandle,
  artifact: ResearchPaperArtifact
): Promise<ResearchPaperMetadata> {
  const fileHandle = await directory.getFileHandle(artifact.metadata.fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(new Blob([artifact.html], { type: "text/html;charset=utf-8" }));
  await writable.close();

  const index = await readResearchPaperIndex(directory);
  const nextIndex = mergePaperMetadata([artifact.metadata], index);
  await writeResearchPaperIndex(directory, nextIndex);

  return artifact.metadata;
}

export async function readResearchPaperHtml(
  directory: ResearchDirectoryHandle,
  fileName: string
): Promise<string> {
  const fileHandle = await directory.getFileHandle(fileName);
  const file = await fileHandle.getFile();
  return file.text();
}

export async function readResearchPaperIndex(
  directory: ResearchDirectoryHandle
): Promise<ResearchPaperMetadata[]> {
  try {
    const indexHandle = await directory.getFileHandle(indexFileName);
    const file = await indexHandle.getFile();
    const payload = JSON.parse(await file.text()) as { papers?: ResearchPaperMetadata[] };
    return Array.isArray(payload.papers) ? payload.papers : [];
  } catch {
    return scanResearchPaperFiles(directory);
  }
}

export async function writeResearchPaperIndex(
  directory: ResearchDirectoryHandle,
  papers: ResearchPaperMetadata[]
): Promise<void> {
  const indexHandle = await directory.getFileHandle(indexFileName, { create: true });
  const writable = await indexHandle.createWritable();
  await writable.write(
    new Blob([JSON.stringify({ papers }, null, 2)], {
      type: "application/json;charset=utf-8"
    })
  );
  await writable.close();
}

export function mergePaperMetadata(
  incoming: ResearchPaperMetadata[],
  current: ResearchPaperMetadata[]
): ResearchPaperMetadata[] {
  const byId = new Map<string, ResearchPaperMetadata>();
  [...incoming, ...current].forEach((paper) => {
    byId.set(paper.id, paper);
  });

  return Array.from(byId.values()).sort(
    (left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt)
  );
}

export function downloadResearchPaper(artifact: ResearchPaperArtifact): void {
  const url = URL.createObjectURL(new Blob([artifact.html], { type: "text/html;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = artifact.metadata.fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function buildResearchPaperArtifact(input: ResearchInput): ResearchPaperArtifact {
  const createdAt = new Date().toISOString();
  const idea = input.idea.trim();
  const id = `${input.asset.symbol.toLowerCase()}-${Date.now()}`;
  const title = `${input.asset.symbol} research paper: ${strategyLabel(input.strategy)}`;
  const summary = buildPaperSummary(input.asset, input.research.rating, idea);
  const fileName = `${sanitizeFilePart(input.asset.symbol)}-${createdAt.slice(0, 10)}-${id.slice(-6)}.html`;
  const metadata: ResearchPaperMetadata = {
    id,
    title,
    symbol: input.asset.symbol,
    assetName: input.asset.name,
    createdAt,
    fileName,
    horizon: input.horizon,
    strategy: input.strategy,
    rating: input.research.rating,
    sourceCount: input.evidenceItems.length,
    barCount: input.bars.length,
    summary
  };

  return {
    metadata,
    html: buildResearchPaperHtml(input, metadata, summary)
  };
}

export function strategyLabel(strategy: ResearchPaperStrategy): string {
  if (strategy === "long-thesis") return "Long Thesis";
  if (strategy === "risk-review") return "Risk Review";
  if (strategy === "pair-hedge") return "Pair/Hedge";
  return "Full Diligence";
}

async function scanResearchPaperFiles(
  directory: ResearchDirectoryHandle
): Promise<ResearchPaperMetadata[]> {
  if (!directory.values) return [];

  const papers: ResearchPaperMetadata[] = [];
  for await (const entry of directory.values()) {
    if (entry.kind !== "file" || !entry.name.endsWith(".html")) continue;
    const file = await entry.getFile();
    const html = await file.text();
    const meta = extractEmbeddedMetadata(html);
    if (meta) {
      papers.push(meta);
    }
  }

  return papers.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
}

function extractEmbeddedMetadata(html: string): ResearchPaperMetadata | null {
  const match = html.match(/<script type="application\/json" id="silk-road-paper-meta">([\s\S]*?)<\/script>/);
  if (!match) return null;

  try {
    return JSON.parse(match[1]) as ResearchPaperMetadata;
  } catch {
    return null;
  }
}

function buildResearchPaperHtml(
  input: ResearchInput,
  metadata: ResearchPaperMetadata,
  summary: string
): string {
  const { asset, bars, evidenceItems, horizon, idea, research, strategy } = input;
  const latest = bars[bars.length - 1];
  const first = bars[0];
  const periodReturn = first && latest ? ((latest.close - first.open) / first.open) * 100 : asset.changePct;
  const priceChart = buildPriceSvg(bars, asset);
  const volumeSummary = latest
    ? `Latest daily volume in the loaded bar set was ${compactNumber(latest.volume)}.`
    : "No daily volume bars were available in the current data window.";
  const catalystRows = evidenceItems.length
    ? evidenceItems.map((item) => `
        <tr>
          <td>${escapeHtml(item.date)}</td>
          <td>${escapeHtml(item.source)}</td>
          <td>${escapeHtml(item.sentiment)}</td>
          <td>${escapeHtml(item.title)}</td>
          <td>${escapeHtml(item.summary)}</td>
        </tr>
      `).join("")
    : `<tr><td colspan="5">No live evidence loaded. The paper should be refreshed when news, filings, or data adapters return sources.</td></tr>`;
  const userIdea = idea || `Research ${asset.symbol} as a standalone asset and decide what evidence would strengthen or weaken the thesis.`;
  const trendTone = periodReturn >= 0 ? "constructive" : "cautious";
  const scenarioRows = buildScenarioRows(asset, strategy, horizon);
  const riskRows = buildRiskRows(asset, research.risks);
  const strengthItems = research.strengths.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  const riskItems = research.risks.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  const sourceLinks = evidenceItems.map((item) => `
    <li><a href="${escapeAttribute(item.url)}">${escapeHtml(item.title)}</a> - ${escapeHtml(item.source)}</li>
  `).join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(metadata.title)}</title>
  <style>
    :root {
      color-scheme: dark;
      --canvas: #0b0b12;
      --paper: #14141d;
      --paper-2: #1b1b25;
      --ink: #f7f5fb;
      --muted: #aba8b6;
      --faint: #74717e;
      --line: rgba(255, 255, 255, 0.14);
      --blue: #5b91ff;
      --green: #58d88b;
      --red: #ff6974;
      --yellow: #f6c94c;
    }

    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--canvas);
      color: var(--ink);
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      line-height: 1.55;
    }

    .paper {
      max-width: 1080px;
      margin: 0 auto;
      padding: 48px 32px 64px;
    }

    header {
      border-bottom: 1px solid var(--line);
      padding-bottom: 26px;
      margin-bottom: 28px;
    }

    .eyebrow {
      color: var(--yellow);
      font-size: 12px;
      font-weight: 800;
      text-transform: uppercase;
      margin: 0 0 8px;
    }

    h1 {
      margin: 0 0 12px;
      font-size: clamp(32px, 5vw, 58px);
      line-height: 1;
      letter-spacing: 0;
    }

    h2 {
      margin: 34px 0 14px;
      font-size: 24px;
      line-height: 1.15;
    }

    h3 {
      margin: 22px 0 10px;
      color: var(--muted);
      font-size: 13px;
      letter-spacing: 0;
      text-transform: uppercase;
    }

    p, li {
      color: #d7d4de;
      font-size: 15px;
    }

    .deck {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
      margin: 22px 0;
    }

    .tile, .section, .callout {
      border: 1px solid var(--line);
      border-radius: 10px;
      background: linear-gradient(180deg, rgba(255,255,255,0.055), rgba(255,255,255,0.015)), var(--paper);
    }

    .tile {
      min-height: 96px;
      padding: 14px;
    }

    .tile small {
      color: var(--faint);
      display: block;
      margin-bottom: 8px;
    }

    .tile strong {
      font-size: 22px;
      line-height: 1.1;
    }

    .section {
      padding: 20px;
      margin: 18px 0;
    }

    .callout {
      border-color: rgba(246, 201, 76, 0.28);
      background: rgba(246, 201, 76, 0.08);
      padding: 16px;
      color: var(--yellow);
    }

    table {
      width: 100%;
      border-collapse: collapse;
      margin: 14px 0 24px;
      overflow: hidden;
      border: 1px solid var(--line);
      border-radius: 10px;
    }

    th, td {
      border-bottom: 1px solid rgba(255,255,255,0.09);
      padding: 11px 12px;
      text-align: left;
      vertical-align: top;
      font-size: 13px;
    }

    th {
      color: var(--muted);
      background: #111119;
      text-transform: uppercase;
      font-size: 11px;
    }

    tr:last-child td {
      border-bottom: 0;
    }

    a { color: var(--blue); }
    .positive { color: var(--green); }
    .negative { color: var(--red); }
    .balanced { color: var(--yellow); }
    .chart-frame {
      border: 1px solid var(--line);
      border-radius: 10px;
      background: var(--paper-2);
      padding: 14px;
      overflow: hidden;
    }

    .chart-note {
      color: var(--faint);
      font-size: 12px;
      margin-top: 8px;
    }

    footer {
      margin-top: 42px;
      padding-top: 18px;
      border-top: 1px solid var(--line);
      color: var(--faint);
      font-size: 12px;
    }

    @media (max-width: 760px) {
      .paper { padding: 28px 16px 42px; }
      .deck { grid-template-columns: 1fr 1fr; }
      table { display: block; overflow-x: auto; }
    }
  </style>
</head>
<body>
  <article class="paper">
    <header>
      <p class="eyebrow">Silk Road AI Research Paper</p>
      <h1>${escapeHtml(asset.symbol)}: ${escapeHtml(asset.name)}</h1>
      <p>${escapeHtml(summary)}</p>
      <p><strong>Research request:</strong> ${escapeHtml(userIdea)}</p>
    </header>

    <section class="deck" aria-label="Key metrics">
      <div class="tile"><small>Rating</small><strong class="${research.rating}">${escapeHtml(research.rating)}</strong></div>
      <div class="tile"><small>Last Price</small><strong>${escapeHtml(assetPrice(asset))}</strong></div>
      <div class="tile"><small>Session Move</small><strong class="${asset.changePct >= 0 ? "positive" : "negative"}">${escapeHtml(pct(asset.changePct))}</strong></div>
      <div class="tile"><small>Loaded Period</small><strong class="${trendTone === "constructive" ? "positive" : "negative"}">${escapeHtml(pct(periodReturn))}</strong></div>
    </section>

    <section class="section">
      <h2>1. Executive Abstract</h2>
      <p>${escapeHtml(research.thesis)}</p>
      <p>${escapeHtml(asset.description)}</p>
      <p>The strongest use of this paper is not to produce a trade command. It is to make the thesis explicit, bind it to observable evidence, and define what would make the idea stronger, weaker, or no longer worth monitoring.</p>
    </section>

    <section class="section">
      <h2>2. Asset And Market Profile</h2>
      <table>
        <tbody>
          <tr><th>Field</th><th>Current Read</th></tr>
          <tr><td>Asset</td><td>${escapeHtml(asset.symbol)} - ${escapeHtml(asset.name)}</td></tr>
          <tr><td>Type</td><td>${escapeHtml(asset.type)}</td></tr>
          <tr><td>Sector / Theme</td><td>${escapeHtml(asset.sector)}</td></tr>
          <tr><td>Market Cap / AUM</td><td>${escapeHtml(asset.marketCap)}</td></tr>
          <tr><td>Volume</td><td>${escapeHtml(asset.volume)}</td></tr>
          <tr><td>Data Status</td><td>${escapeHtml(asset.dataStatus ?? "sample")}</td></tr>
          <tr><td>Exchange</td><td>${escapeHtml(asset.exchange ?? "Not supplied")}</td></tr>
        </tbody>
      </table>
    </section>

    <section class="section">
      <h2>3. Price And Volume Evidence</h2>
      <div class="chart-frame">${priceChart}</div>
      <p class="chart-note">Chart is generated from the loaded bar set in the Silk Road workspace. ${escapeHtml(volumeSummary)}</p>
      <p>The loaded price path shows a ${escapeHtml(trendTone)} tape over the selected window. The research implication is to separate trend confirmation from thesis confirmation: price can validate timing, but business quality, liquidity, catalysts, and risk controls still need independent support.</p>
    </section>

    <section class="section">
      <h2>4. News, Filing, And Data Evidence</h2>
      <table>
        <thead>
          <tr><th>Date</th><th>Source</th><th>Tone</th><th>Item</th><th>Research Use</th></tr>
        </thead>
        <tbody>${catalystRows}</tbody>
      </table>
    </section>

    <section class="section">
      <h2>5. Thesis Drivers</h2>
      <ul>${strengthItems}</ul>
      <p>The thesis should be refreshed after earnings, guidance changes, regulatory events, major macro shocks, and material changes in the evidence table above.</p>
    </section>

    <section class="section">
      <h2>6. Strategy Map</h2>
      <table>
        <thead>
          <tr><th>Scenario</th><th>What Must Be True</th><th>Evidence To Monitor</th><th>Possible Response</th></tr>
        </thead>
        <tbody>${scenarioRows}</tbody>
      </table>
    </section>

    <section class="section">
      <h2>7. Risk Register</h2>
      <table>
        <thead>
          <tr><th>Risk</th><th>Why It Matters</th><th>Monitor</th></tr>
        </thead>
        <tbody>${riskRows}</tbody>
      </table>
      <ul>${riskItems}</ul>
    </section>

    <section class="section">
      <h2>8. Research Conclusion</h2>
      <p>For a ${escapeHtml(horizon)} horizon, the current label is <strong class="${research.rating}">${escapeHtml(research.rating)}</strong>. A stronger conclusion requires fresh source verification, a valuation or network-value framework appropriate to the asset, and a defined position-sizing rule before any capital decision.</p>
      <div class="callout">Research only. This paper is not personalized financial advice and does not instruct buying, selling, or holding any security or crypto asset.</div>
    </section>

    <section class="section">
      <h2>9. Source Appendix</h2>
      <ul>${sourceLinks || "<li>No source links were available from the current workspace data.</li>"}</ul>
    </section>

    <footer>
      Generated locally by Silk Road on ${escapeHtml(new Date(metadata.createdAt).toLocaleString())}.
      File: ${escapeHtml(metadata.fileName)}
    </footer>
  </article>
  <script type="application/json" id="silk-road-paper-meta">${JSON.stringify(metadata)}</script>
</body>
</html>`;
}

function buildPriceSvg(bars: OHLCVBar[], asset: Asset): string {
  const sample = bars.slice(-120);
  if (sample.length < 2) {
    return `<p>No chartable bar history is loaded for ${escapeHtml(asset.symbol)} yet.</p>`;
  }

  const width = 920;
  const height = 280;
  const pad = 34;
  const closes = sample.map((bar) => bar.close);
  const volumes = sample.map((bar) => bar.volume);
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const maxVolume = Math.max(...volumes);
  const range = max - min || 1;
  const usableWidth = width - pad * 2;
  const usableHeight = height - pad * 2;
  const line = sample
    .map((bar, index) => {
      const x = pad + (index / (sample.length - 1)) * usableWidth;
      const y = pad + ((max - bar.close) / range) * (usableHeight - 52);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const volumeBars = sample
    .map((bar, index) => {
      const x = pad + (index / sample.length) * usableWidth;
      const barWidth = Math.max(2, usableWidth / sample.length - 1);
      const barHeight = maxVolume ? (bar.volume / maxVolume) * 46 : 0;
      const y = height - pad - barHeight;
      const fill = bar.close >= bar.open ? "rgba(88,216,139,0.35)" : "rgba(255,105,116,0.35)";
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${barHeight.toFixed(1)}" fill="${fill}" />`;
    })
    .join("");
  const color = sample[sample.length - 1].close >= sample[0].open ? "#58d88b" : "#ff6974";

  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeAttribute(asset.symbol)} price chart">
    <rect width="${width}" height="${height}" fill="#111119" rx="10" />
    <line x1="${pad}" y1="${pad}" x2="${pad}" y2="${height - pad}" stroke="rgba(255,255,255,0.12)" />
    <line x1="${pad}" y1="${height - pad}" x2="${width - pad}" y2="${height - pad}" stroke="rgba(255,255,255,0.12)" />
    <text x="${pad}" y="22" fill="#aba8b6" font-size="12">${escapeHtml(preciseCurrency(max))}</text>
    <text x="${pad}" y="${height - 10}" fill="#aba8b6" font-size="12">${escapeHtml(preciseCurrency(min))}</text>
    ${volumeBars}
    <polyline fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="${line}" />
  </svg>`;
}

function buildScenarioRows(
  asset: Asset,
  strategy: ResearchPaperStrategy,
  horizon: ResearchPaperHorizon
): string {
  const lens = strategyLabel(strategy);
  const sector = asset.sector.toLowerCase();
  const rows = [
    [
      "Base case",
      `${asset.name} continues to track its main ${sector} drivers without a major thesis break.`,
      "Earnings, guidance, volume trend, news tone, and sector-relative strength.",
      `Maintain a research watchlist entry and refresh the paper over the ${horizon} horizon.`
    ],
    [
      "Bull case",
      "Demand, margins, liquidity, or adoption improve faster than the market expects.",
      "Positive revisions, stronger volume on advances, constructive filings, and confirming catalysts.",
      `Consider whether the ${lens.toLowerCase()} lens still has favorable risk/reward after valuation checks.`
    ],
    [
      "Bear case",
      "The narrative weakens, costs rise, regulation shifts, liquidity deteriorates, or leadership execution slips.",
      "Negative surprise events, failed breakouts, higher volatility, adverse filings, and deteriorating news tone.",
      "Reduce thesis confidence and require fresh evidence before adding exposure."
    ]
  ];

  if (strategy === "pair-hedge") {
    rows.push([
      "Hedge case",
      "The asset has desirable exposure but the broader factor or sector risk is excessive.",
      "Correlation to benchmark, drawdown behavior, beta, and concentration in related holdings.",
      "Compare against an ETF, cash, or offsetting asset before treating the idea as standalone."
    ]);
  }

  return rows
    .map(
      ([scenario, mustBeTrue, monitor, response]) => `
        <tr>
          <td>${escapeHtml(scenario)}</td>
          <td>${escapeHtml(mustBeTrue)}</td>
          <td>${escapeHtml(monitor)}</td>
          <td>${escapeHtml(response)}</td>
        </tr>
      `
    )
    .join("");
}

function buildRiskRows(asset: Asset, risks: string[]): string {
  const defaultRows = [
    [
      "Data freshness",
      "Delayed or incomplete feeds can make the paper stale.",
      "Refresh provider state, live bars, and news before relying on the conclusion."
    ],
    [
      "Concentration",
      `${asset.symbol} may already be overrepresented in the user's portfolio or sector exposure.`,
      "Check weight, sector allocation, and correlation to existing holdings."
    ],
    [
      "Narrative risk",
      "High-attention assets can move faster than fundamentals.",
      "Watch volume, volatility, and source-backed catalyst quality."
    ]
  ];
  const customRows = risks.slice(0, 2).map((risk) => [
    "Model risk",
    risk,
    "Validate the AI summary against primary sources and current market data."
  ]);

  return [...defaultRows, ...customRows]
    .map(
      ([risk, matters, monitor]) => `
        <tr>
          <td>${escapeHtml(risk)}</td>
          <td>${escapeHtml(matters)}</td>
          <td>${escapeHtml(monitor)}</td>
        </tr>
      `
    )
    .join("");
}

function buildPaperSummary(asset: Asset, rating: ResearchRating, idea: string): string {
  const ideaText = idea
    ? `The user's research idea centers on: ${idea}`
    : `The paper evaluates ${asset.symbol} as a standalone research candidate.`;

  return `${ideaText} Current workspace evidence gives ${asset.symbol} a ${rating} label, with ${asset.sector.toLowerCase()} as the primary context.`;
}

function assetPrice(asset: Asset): string {
  if (asset.dataStatus === "catalog" || asset.price <= 0) return "Quote needed";

  const digits = asset.type === "Crypto" && asset.price < 10 ? 4 : 2;
  return preciseCurrency(asset.price, digits);
}

function compactNumber(value: number): string {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1
  }).format(value);
}

function sanitizeFilePart(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "paper";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeAttribute(value: string): string {
  return escapeHtml(value).replace(/`/g, "&#96;");
}

function openDirectoryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(directoryDbName, 1);

    request.onupgradeneeded = () => {
      request.result.createObjectStore(directoryStoreName);
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readIndexedDbValue<T>(db: IDBDatabase, key: string): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(directoryStoreName, "readonly");
    const store = transaction.objectStore(directoryStoreName);
    const request = store.get(key);

    request.onsuccess = () => resolve((request.result as T | undefined) ?? null);
    request.onerror = () => reject(request.error);
  });
}

function writeIndexedDbValue(db: IDBDatabase, key: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(directoryStoreName, "readwrite");
    const store = transaction.objectStore(directoryStoreName);
    const request = store.put(value, key);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
