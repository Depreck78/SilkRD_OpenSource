import {
  BarChart3,
  Brain,
  CheckCircle2,
  Cloud,
  FileText,
  HardDrive,
  KeyRound,
  LineChart,
  Newspaper,
  PlugZap,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldAlert,
  Upload,
  WalletCards
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries
} from "lightweight-charts";
import { assets, defaultHoldings, defaultTrades, evidence, getAsset } from "./data/sampleData";
import { loadAlpacaBars, loadAlpacaNews } from "./lib/alpacaData";
import { portfolioNarrative, researchSummary } from "./lib/ai";
import {
  initialUniverseProviderState,
  loadAlpacaCryptoAssets,
  loadAlpacaSnapshots,
  loadAlpacaStockAssets,
  mergeAssetUniverses,
  type UniverseProviderState
} from "./lib/marketUniverse";
import {
  calculatePortfolio,
  currency,
  parseHoldingsCsv,
  pct,
  preciseCurrency
} from "./lib/portfolio";
import type {
  AIUsage,
  Asset,
  ChartRange,
  EvidenceItem,
  Holding,
  OHLCVBar,
  SettingsState,
  View
} from "./types";

const defaultSettings: SettingsState = {
  aiProvider: "freeCloud",
  localModelUrl: "http://localhost:11434/api",
  byoKeyLabel: "",
  alphaVantageKey: "",
  snapTradeMode: "notConnected",
  storageMode: "hybrid"
};

const defaultUsage: AIUsage = {
  freeCloudUsedToday: 7,
  freeCloudDailyLimit: 50,
  lastRunAt: "Not run this session"
};

const chartRanges: ChartRange[] = ["1M", "3M", "6M", "1Y", "2Y", "ALL"];

function useLocalStorage<T>(key: string, initialValue: T) {
  const [value, setValue] = useState<T>(() => {
    const saved = window.localStorage.getItem(key);
    if (!saved) return initialValue;

    try {
      return JSON.parse(saved) as T;
    } catch {
      return initialValue;
    }
  });

  useEffect(() => {
    window.localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);

  return [value, setValue] as const;
}

function StockChart({ bars }: { bars: OHLCVBar[] }) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!containerRef.current) return undefined;

    const chart = createChart(containerRef.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "#13181d" },
        textColor: "#b9c0c7",
        fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif"
      },
      grid: {
        vertLines: { color: "rgba(244,240,230,0.06)" },
        horzLines: { color: "rgba(244,240,230,0.06)" }
      },
      rightPriceScale: {
        borderColor: "rgba(244,240,230,0.12)"
      },
      timeScale: {
        borderColor: "rgba(244,240,230,0.12)",
        timeVisible: true,
        secondsVisible: false
      },
      crosshair: {
        vertLine: { color: "rgba(214,180,93,0.48)" },
        horzLine: { color: "rgba(214,180,93,0.48)" }
      }
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#42b883",
      downColor: "#d96262",
      wickUpColor: "#42b883",
      wickDownColor: "#d96262",
      borderVisible: false
    });

    candleSeries.setData(
      bars.map(({ time, open, high, low, close }) => ({ time, open, high, low, close }))
    );

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "",
      color: "rgba(82,139,184,0.28)"
    });

    volumeSeries.setData(
      bars.map((bar) => ({
        time: bar.time,
        value: bar.volume,
        color: bar.close >= bar.open ? "rgba(66,184,131,0.22)" : "rgba(217,98,98,0.22)"
      }))
    );
    volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } });
    chart.timeScale().fitContent();

    return () => chart.remove();
  }, [bars]);

  return <div ref={containerRef} className="chart-canvas" />;
}

function App() {
  const [activeView, setActiveView] = useState<View>("research");
  const [selectedSymbol, setSelectedSymbol] = useState("NVDA");
  const [query, setQuery] = useState("");
  const [holdings, setHoldings] = useLocalStorage<Holding[]>("silk-road-holdings", defaultHoldings);
  const [settings, setSettings] = useLocalStorage<SettingsState>("silk-road-settings", defaultSettings);
  const [usage, setUsage] = useLocalStorage<AIUsage>("silk-road-ai-usage", defaultUsage);
  const [manualSymbol, setManualSymbol] = useState("VOO");
  const [manualShares, setManualShares] = useState("1");
  const [manualCost, setManualCost] = useState("500");
  const [chartRange, setChartRange] = useState<ChartRange>("1Y");
  const [universeAssets, setUniverseAssets] = useState<Asset[]>(assets);
  const [providerState, setProviderState] = useState(initialUniverseProviderState);
  const [alpacaBars, setAlpacaBars] = useState<OHLCVBar[] | null>(null);
  const [barStatus, setBarStatus] = useState<"loading" | "live" | "unavailable">("loading");
  const [alpacaEvidence, setAlpacaEvidence] = useState<EvidenceItem[] | null>(null);

  useEffect(() => {
    let cancelled = false;

    setProviderState((state) => ({
      ...state,
      stocks: "loading",
      crypto: "loading",
      message: "Loading Alpaca stock and crypto assets"
    }));

    Promise.allSettled([loadAlpacaStockAssets(), loadAlpacaCryptoAssets()]).then(
      ([stockResult, cryptoResult]) => {
        if (cancelled) return;

        const stockAssets = stockResult.status === "fulfilled" ? stockResult.value : [];
        const cryptoAssets = cryptoResult.status === "fulfilled" ? cryptoResult.value : [];

        setUniverseAssets((current) => {
          const merged = mergeAssetUniverses(mergeAssetUniverses(current, stockAssets), cryptoAssets);
          loadAlpacaSnapshots(rankAssetsForPortfolio(merged, holdings).slice(0, 30))
            .then((quotedAssets) => {
              if (!cancelled) {
                setUniverseAssets((latest) => mergeAssetUniverses(latest, quotedAssets));
              }
            })
            .catch(() => undefined);
          return merged;
        });
        setProviderState((state) => ({
          ...state,
          stocks: stockResult.status === "fulfilled" ? "live" : "fallback",
          crypto: cryptoResult.status === "fulfilled" ? "live" : "fallback",
          stockCount:
            stockResult.status === "fulfilled"
              ? stockAssets.length
              : assets.filter((asset) => asset.type !== "Crypto").length,
          cryptoCount:
            cryptoResult.status === "fulfilled"
              ? cryptoAssets.length
              : assets.filter((asset) => asset.type === "Crypto").length,
          message:
            stockResult.status === "fulfilled" || cryptoResult.status === "fulfilled"
              ? "Alpaca asset catalog loaded"
              : "Alpaca unavailable; using sample universe"
        }));
      }
    );

    return () => {
      cancelled = true;
    };
  }, []);

  const selectedAsset = getAsset(selectedSymbol, universeAssets);
  const bars = alpacaBars ?? [];
  const latestBarDate = bars[bars.length - 1]?.time;
  const selectedEvidence = useMemo(() => {
    if (alpacaEvidence?.length) {
      return alpacaEvidence;
    }

    const directEvidence = evidence.filter((item) => item.symbol === selectedSymbol);
    return directEvidence.length ? directEvidence : createFallbackEvidence(selectedAsset);
  }, [alpacaEvidence, selectedAsset, selectedSymbol]);
  const research = researchSummary(selectedSymbol, universeAssets);
  const metrics = useMemo(() => calculatePortfolio(holdings, universeAssets), [holdings, universeAssets]);
  const portfolioAI = useMemo(() => portfolioNarrative(holdings, universeAssets), [holdings, universeAssets]);
  const rankedAssets = useMemo(
    () => rankAssetsForPortfolio(universeAssets, holdings).slice(0, 10),
    [holdings, universeAssets]
  );
  const searchResults = rankSearchResults(universeAssets, query).slice(0, 30);
  const visibleAssets = query.trim() ? searchResults : rankedAssets;
  const snapshotTargets = useMemo(
    () => rankAssetsForPortfolio(universeAssets, holdings).slice(0, 30),
    [holdings, universeAssets]
  );
  const snapshotTargetKey = snapshotTargets
    .map((asset) => `${asset.type}:${asset.symbol}:${asset.providerId ?? ""}:${asset.dataStatus ?? ""}`)
    .join("|");
  const manualAssetOptions = universeAssets
    .filter((asset) => asset.dataStatus !== "catalog" && asset.price > 0)
    .slice(0, 120);

  useEffect(() => {
    if (!snapshotTargets.length) return undefined;
    let cancelled = false;

    loadAlpacaSnapshots(snapshotTargets)
      .then((quotedAssets) => {
        if (cancelled) return;
        setUniverseAssets((current) => mergeAssetUniverses(current, quotedAssets));
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [snapshotTargetKey]);

  useEffect(() => {
    let cancelled = false;
    setAlpacaBars(null);
    setBarStatus("loading");

    loadAlpacaBars(selectedAsset, chartRange)
      .then((loadedBars) => {
        if (cancelled) return;
        if (!loadedBars.length) {
          setBarStatus("unavailable");
          return;
        }

        setAlpacaBars(loadedBars);
        setBarStatus("live");
        setUniverseAssets((current) => mergeAssetUniverses(current, [assetFromBars(selectedAsset, loadedBars)]));
      })
      .catch(() => {
        if (!cancelled) setBarStatus("unavailable");
      });

    return () => {
      cancelled = true;
    };
  }, [chartRange, selectedAsset.symbol, selectedAsset.type]);

  useEffect(() => {
    let cancelled = false;
    setAlpacaEvidence(null);

    loadAlpacaNews(selectedAsset)
      .then((items) => {
        if (!cancelled) setAlpacaEvidence(items);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [selectedAsset.symbol, selectedAsset.type]);

  const quotaPct = Math.min(
    100,
    (usage.freeCloudUsedToday / usage.freeCloudDailyLimit) * 100
  );

  function recordAiRun() {
    setUsage({
      ...usage,
      freeCloudUsedToday:
        settings.aiProvider === "freeCloud"
          ? Math.min(usage.freeCloudDailyLimit, usage.freeCloudUsedToday + 1)
          : usage.freeCloudUsedToday,
      lastRunAt: new Date().toLocaleString()
    });
  }

  function addHolding() {
    const shares = Number(manualShares);
    const averageCost = Number(manualCost);
    if (!manualSymbol || Number.isNaN(shares) || Number.isNaN(averageCost)) return;

    setHoldings([
      ...holdings,
      {
        id: `manual-${Date.now()}`,
        symbol: manualSymbol.toUpperCase(),
        shares,
        averageCost,
        broker: "Manual"
      }
    ]);
    setManualShares("1");
  }

  function importCsv(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const imported = parseHoldingsCsv(String(reader.result ?? ""), universeAssets);
      if (imported.length) {
        setHoldings([...holdings, ...imported]);
      }
    };
    reader.readAsText(file);
  }

  function removeHolding(id: string) {
    setHoldings(holdings.filter((holding) => holding.id !== id));
  }

  return (
    <div className="app-shell">
      <aside className="side-rail">
        <div className="brand-mark" aria-label="Silk Road Research">
          <span>SR</span>
        </div>
        <nav className="icon-nav" aria-label="Main navigation">
          <button
            className={activeView === "research" ? "active" : ""}
            title="Research"
            onClick={() => setActiveView("research")}
          >
            <LineChart size={20} />
          </button>
          <button
            className={activeView === "portfolio" ? "active" : ""}
            title="Portfolio"
            onClick={() => setActiveView("portfolio")}
          >
            <WalletCards size={20} />
          </button>
          <button
            className={activeView === "settings" ? "active" : ""}
            title="Settings"
            onClick={() => setActiveView("settings")}
          >
            <Settings2 size={20} />
          </button>
        </nav>
        <div className="rail-status" title="Research only">
          <ShieldAlert size={18} />
        </div>
      </aside>

      <main className="workspace">
        <header className="top-bar">
          <div>
            <p className="eyebrow">Silk Road Research</p>
            <h1>{viewTitle(activeView)}</h1>
          </div>
          <div className="top-actions">
            <div className="quota-meter" title="Free cloud AI quota">
              <Brain size={17} />
              <div>
                <span>{usage.freeCloudUsedToday}/{usage.freeCloudDailyLimit}</span>
                <div className="quota-track">
                  <span style={{ width: `${quotaPct}%` }} />
                </div>
              </div>
            </div>
            <button className="ghost-button" onClick={recordAiRun}>
              <RefreshCw size={16} />
              Run AI Scan
            </button>
          </div>
        </header>

        {activeView === "research" && (
          <section className="research-grid">
            <section className="watchlist-panel panel">
              <div className="search-box">
                <Search size={17} />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search all stocks, ETFs, crypto"
                />
              </div>
              <div className="list-meta">
                <span>{query.trim() ? "Search results" : "Top 10 signals"}</span>
                <small>{providerSummary(providerState)}</small>
              </div>
              <div className="watchlist">
                {visibleAssets.map((asset) => (
                  <button
                    key={`${asset.type}-${asset.symbol}`}
                    className={asset.symbol === selectedSymbol ? "asset-row active" : "asset-row"}
                    onClick={() => setSelectedSymbol(asset.symbol)}
                  >
                    <span>
                      <strong>{asset.symbol}</strong>
                      <small>{asset.name}</small>
                      <small>{asset.type} · {asset.exchange ?? asset.sector}</small>
                    </span>
                    <span>
                      <strong>{assetPriceLabel(asset)}</strong>
                      <small className={asset.changePct >= 0 ? "positive" : "negative"}>
                        {assetChangeLabel(asset)}
                      </small>
                      <small>{asset.dataStatus ?? "sample"}</small>
                    </span>
                  </button>
                ))}
                {!visibleAssets.length && (
                  <div className="empty-state">
                    No matching assets loaded yet. Try a ticker, company name, or crypto symbol.
                  </div>
                )}
              </div>
            </section>

            <section className="chart-panel panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">{selectedAsset.type} · {selectedAsset.sector}</p>
                  <h2>{selectedAsset.symbol} · {selectedAsset.name}</h2>
                </div>
                <div className="price-stack">
                  <strong>{chartPriceLabel(selectedAsset, barStatus)}</strong>
                  <span className={selectedAsset.changePct >= 0 ? "positive" : "negative"}>
                    {barStatus === "live" ? assetChangeLabel(selectedAsset) : "Alpaca only"}
                  </span>
                  <small>{barStatus === "live" ? "live Alpaca quote" : "waiting for Alpaca bars"}</small>
                </div>
              </div>
              <div className="range-tabs" aria-label="Chart range">
                {chartRanges.map((range) => (
                  <button
                    key={range}
                    className={chartRange === range ? "active" : ""}
                    onClick={() => setChartRange(range)}
                  >
                    {range}
                  </button>
                ))}
              </div>
              {barStatus === "live" && bars.length ? (
                <StockChart bars={bars} />
              ) : (
                <ChartEmptyState status={barStatus} symbol={selectedAsset.symbol} />
              )}
              <div className="asset-strip">
                <span>{selectedAsset.type}</span>
                {selectedAsset.exchange && <span>{selectedAsset.exchange}</span>}
                {barStatus === "live" && <span>{selectedAsset.volume} volume</span>}
                {barStatus === "live" && latestBarDate && <span>{latestBarDate} latest bar</span>}
                <span>{barStatus === "live" ? "Alpaca source" : "Alpaca only"}</span>
                <span>{barStatus === "live" ? "Alpaca chart" : "no sample chart"}</span>
                {selectedAsset.expenseRatio && <span>{selectedAsset.expenseRatio} expense</span>}
              </div>
            </section>

            <section className="ai-panel panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">AI research rating</p>
                  <h2 className={`rating ${research.rating}`}>{research.rating}</h2>
                </div>
                <Brain size={22} />
              </div>
              <p className="thesis">{research.thesis}</p>
              <div className="two-column-list">
                <div>
                  <h3>Strengths</h3>
                  {research.strengths.map((item) => (
                    <p key={item}>{item}</p>
                  ))}
                </div>
                <div>
                  <h3>Risks</h3>
                  {research.risks.map((item) => (
                    <p key={item}>{item}</p>
                  ))}
                </div>
              </div>
              <div className="boundary-note">
                <ShieldAlert size={16} />
                Research labels only. No personalized buy or sell instruction.
              </div>
            </section>

            <section className="evidence-panel panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">Evidence rail</p>
                  <h2>Sources and catalysts</h2>
                </div>
                <FileText size={20} />
              </div>
              <div className="evidence-list">
                {selectedEvidence.map((item) => (
                  <a href={item.url} target="_blank" rel="noreferrer" key={item.id} className="evidence-item">
                    <span className={`source-icon ${item.kind}`}>
                      {item.kind === "news" ? <Newspaper size={16} /> : <FileText size={16} />}
                    </span>
                    <span>
                      <strong>{item.title}</strong>
                      <small>{item.date} · {item.source} · {item.sentiment}</small>
                      <em>{item.summary}</em>
                    </span>
                  </a>
                ))}
              </div>
            </section>
          </section>
        )}

        {activeView === "portfolio" && (
          <section className="portfolio-grid">
            <section className="portfolio-summary panel">
              <div className="metric-main">
                <span>Total portfolio</span>
                <strong>{currency(metrics.totalValue)}</strong>
                <small className={metrics.totalGainLoss >= 0 ? "positive" : "negative"}>
                  {currency(metrics.totalGainLoss)} · {pct(metrics.totalGainLossPct)}
                </small>
              </div>
              <div className="allocation-bars">
                {metrics.sectorAllocation.map((sector) => (
                  <div key={sector.sector}>
                    <span>
                      <small>{sector.sector}</small>
                      <small>{sector.weight.toFixed(1)}%</small>
                    </span>
                    <div>
                      <b style={{ width: `${sector.weight}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="holdings-panel panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">Profile</p>
                  <h2>Holdings</h2>
                </div>
                <label className="file-button">
                  <Upload size={16} />
                  CSV
                  <input type="file" accept=".csv,text/csv" onChange={(event) => importCsv(event.target.files?.[0])} />
                </label>
              </div>
              <div className="manual-row">
                <select value={manualSymbol} onChange={(event) => setManualSymbol(event.target.value)}>
                  {manualAssetOptions.map((asset) => (
                    <option key={`${asset.type}-${asset.symbol}`} value={asset.symbol}>
                      {asset.symbol} · {asset.type}
                    </option>
                  ))}
                </select>
                <input value={manualShares} onChange={(event) => setManualShares(event.target.value)} inputMode="decimal" aria-label="Shares" />
                <input value={manualCost} onChange={(event) => setManualCost(event.target.value)} inputMode="decimal" aria-label="Average cost" />
                <button onClick={addHolding} title="Add holding">
                  <Plus size={16} />
                </button>
              </div>
              <div className="holdings-table">
                <div className="table-row table-head">
                  <span>Asset</span>
                  <span>Shares</span>
                  <span>Value</span>
                  <span>P/L</span>
                  <span />
                </div>
                {holdings.map((holding) => {
                  const asset = getAsset(holding.symbol, universeAssets);
                  const value = holding.shares * asset.price;
                  const gain = value - holding.shares * holding.averageCost;
                  return (
                    <div className="table-row" key={holding.id}>
                      <span>
                        <strong>{holding.symbol}</strong>
                        <small>{asset.name}</small>
                      </span>
                      <span>{holding.shares}</span>
                      <span>{currency(value)}</span>
                      <span className={gain >= 0 ? "positive" : "negative"}>{currency(gain)}</span>
                      <button className="text-button" onClick={() => removeHolding(holding.id)}>Remove</button>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="portfolio-ai panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">AI portfolio analysis</p>
                  <h2>Strengths, weaknesses, danger zones</h2>
                </div>
                <button className="icon-button" title="Refresh analysis" onClick={recordAiRun}>
                  <RefreshCw size={16} />
                </button>
              </div>
              <div className="analysis-lanes">
                <AnalysisLane title="Strengths" items={portfolioAI.strengths} tone="positive" />
                <AnalysisLane title="Weaknesses" items={portfolioAI.weaknesses} tone="warning" />
                <AnalysisLane title="Watchouts" items={portfolioAI.watchouts} tone="negative" />
              </div>
            </section>

            <section className="trades-panel panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">Activity</p>
                  <h2>Recent trades</h2>
                </div>
                <BarChart3 size={20} />
              </div>
              {defaultTrades.map((trade) => (
                <div className="trade-row" key={trade.id}>
                  <span>
                    <strong>{trade.symbol}</strong>
                    <small>{trade.date} · {trade.broker}</small>
                  </span>
                  <span className={trade.side === "Buy" ? "positive" : "negative"}>{trade.side}</span>
                  <span>{trade.shares} @ {preciseCurrency(trade.price)}</span>
                </div>
              ))}
            </section>
          </section>
        )}

        {activeView === "settings" && (
          <section className="settings-grid">
            <section className="panel settings-panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">AI provider</p>
                  <h2>Inference routing</h2>
                </div>
                <Brain size={21} />
              </div>
              <SegmentedControl
                value={settings.aiProvider}
                onChange={(value) => setSettings({ ...settings, aiProvider: value })}
                options={[
                  { value: "freeCloud", label: "Free cloud", icon: <Cloud size={16} /> },
                  { value: "ollama", label: "Ollama", icon: <HardDrive size={16} /> },
                  { value: "byoKey", label: "BYO key", icon: <KeyRound size={16} /> }
                ]}
              />
              <label>
                Ollama endpoint
                <input
                  value={settings.localModelUrl}
                  onChange={(event) => setSettings({ ...settings, localModelUrl: event.target.value })}
                />
              </label>
              <label>
                BYO key label
                <input
                  value={settings.byoKeyLabel}
                  onChange={(event) => setSettings({ ...settings, byoKeyLabel: event.target.value })}
                  placeholder="OpenAI-compatible key stored later"
                />
              </label>
              <div className="quota-large">
                <span style={{ width: `${quotaPct}%` }} />
              </div>
              <p className="muted">Last AI run: {usage.lastRunAt}</p>
            </section>

            <section className="panel settings-panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">Broker connection</p>
                  <h2>SnapTrade first</h2>
                </div>
                <PlugZap size={21} />
              </div>
              <button
                className="connect-button"
                onClick={() =>
                  setSettings({
                    ...settings,
                    snapTradeMode:
                      settings.snapTradeMode === "demoConnected" ? "notConnected" : "demoConnected"
                  })
                }
              >
                {settings.snapTradeMode === "demoConnected" ? <CheckCircle2 size={17} /> : <PlugZap size={17} />}
                {settings.snapTradeMode === "demoConnected" ? "Demo connected" : "Connect SnapTrade demo"}
              </button>
              <p className="muted">
                Manual import remains the zero-cost path. Production broker sync needs SnapTrade credentials and billing controls.
              </p>
            </section>

            <section className="panel settings-panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">Data providers</p>
                  <h2>Keys and freshness</h2>
                </div>
                <KeyRound size={21} />
              </div>
              <label>
                Alpaca auth
                <input value="Server-side .env.local" readOnly />
              </label>
              <div className="provider-list">
                <ProviderRow name="Alpaca US equities" value={providerLabel(providerState.stocks, providerState.stockCount)} />
                <ProviderRow name="Alpaca crypto" value={providerLabel(providerState.crypto, providerState.cryptoCount)} />
                <ProviderRow name="Alpaca bars" value={barStatus === "live" ? "Live for selected asset" : "No sample fallback"} />
                <ProviderRow name="Alpaca news" value={alpacaEvidence?.length ? `${alpacaEvidence.length} loaded` : "Fallback active"} />
              </div>
            </section>

            <section className="panel settings-panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">Privacy</p>
                  <h2>Storage mode</h2>
                </div>
                <ShieldAlert size={21} />
              </div>
              <SegmentedControl
                value={settings.storageMode}
                onChange={(value) => setSettings({ ...settings, storageMode: value })}
                options={[
                  { value: "hybrid", label: "Hybrid", icon: <Cloud size={16} /> },
                  { value: "local", label: "Local", icon: <HardDrive size={16} /> }
                ]}
              />
              <p className="muted">
                This MVP stores data in the browser now. Cloud sync and encrypted broker tokens are planned for production.
              </p>
            </section>
          </section>
        )}
      </main>
    </div>
  );
}

function viewTitle(view: View) {
  if (view === "portfolio") return "Portfolio profile";
  if (view === "settings") return "Provider settings";
  return "Research workspace";
}

function ChartEmptyState({
  status,
  symbol
}: {
  status: "loading" | "live" | "unavailable";
  symbol: string;
}) {
  return (
    <div className="chart-empty">
      <LineChart size={28} />
      <strong>{status === "loading" ? "Loading Alpaca chart" : "Alpaca chart unavailable"}</strong>
      <span>
        {status === "loading"
          ? `Requesting ${symbol} price history from Alpaca.`
          : `No sample candles are shown. Check Alpaca access for ${symbol}.`}
      </span>
    </div>
  );
}

function rankAssetsForPortfolio(assetUniverse: Asset[], holdings: Holding[]): Asset[] {
  const heldSymbols = new Set(holdings.map((holding) => holding.symbol));
  const heldSectors = new Set(
    holdings.map((holding) => getAsset(holding.symbol, assetUniverse).sector)
  );

  return assetUniverse
    .filter((asset) => asset.dataStatus !== "catalog" && asset.price > 0)
    .map((asset) => {
      const held = heldSymbols.has(asset.symbol);
      const sectorMatch = heldSectors.has(asset.sector);
      const cryptoMovement = asset.type === "Crypto" ? Math.abs(asset.changePct) * 7 : 0;
      const movement = Math.abs(asset.changePct) * 8;
      const ballast = asset.type === "ETF" ? 6 : 0;

      return {
        asset,
        held,
        sectorMatch,
        trend: movement + cryptoMovement + ballast
      };
    })
    .sort((a, b) => {
      if (a.held !== b.held) return Number(b.held) - Number(a.held);
      if (a.sectorMatch !== b.sectorMatch) {
        return Number(b.sectorMatch) - Number(a.sectorMatch);
      }
      return b.trend - a.trend;
    })
    .map(({ asset }) => asset);
}

function assetFromBars(asset: Asset, bars: OHLCVBar[]): Asset {
  const latest = bars[bars.length - 1];
  const previous = bars[bars.length - 2];
  const changePct = previous ? ((latest.close - previous.close) / previous.close) * 100 : asset.changePct;

  return {
    ...asset,
    price: latest.close,
    changePct,
    volume: latest.volume ? compactNumber(latest.volume) : asset.volume,
    source: "alpaca",
    dataStatus: "live",
    lastUpdated: latest.time
  };
}

function rankSearchResults(assetUniverse: Asset[], query: string): Asset[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];

  return assetUniverse
    .map((asset) => {
      const symbol = asset.symbol.toLowerCase();
      const name = asset.name.toLowerCase();
      const sector = asset.sector.toLowerCase();
      const type = asset.type.toLowerCase();
      const exchange = asset.exchange?.toLowerCase() ?? "";
      const matched =
        symbol.includes(needle) ||
        name.includes(needle) ||
        sector.includes(needle) ||
        type.includes(needle) ||
        exchange.includes(needle);

      if (!matched) {
        return null;
      }

      const exactSymbol = symbol === needle ? 1000 : 0;
      const startsSymbol = symbol.startsWith(needle) ? 400 : 0;
      const startsName = name.startsWith(needle) ? 220 : 0;
      const priced = asset.dataStatus !== "catalog" && asset.price > 0 ? 160 : 0;
      const live = asset.dataStatus === "live" ? 80 : 0;
      const typeMatch = type === needle ? 60 : 0;

      return {
        asset,
        score: exactSymbol + startsSymbol + startsName + priced + live + typeMatch
      };
    })
    .filter((result): result is { asset: Asset; score: number } => Boolean(result))
    .sort((a, b) => {
      if (a.score !== b.score) return b.score - a.score;
      return a.asset.symbol.localeCompare(b.asset.symbol);
    })
    .map(({ asset }) => asset);
}

function compactNumber(value: number): string {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1
  }).format(value);
}

function assetPriceLabel(asset: Asset): string {
  if (asset.dataStatus === "catalog" || asset.price <= 0) {
    return "Quote needed";
  }

  const digits = asset.type === "Crypto" && asset.price < 10 ? 4 : 2;
  return preciseCurrency(asset.price, digits);
}

function chartPriceLabel(asset: Asset, barStatus: "loading" | "live" | "unavailable"): string {
  if (barStatus === "loading") return "Loading";
  if (barStatus === "unavailable") return "Unavailable";
  return assetPriceLabel(asset);
}

function assetChangeLabel(asset: Asset): string {
  if (asset.dataStatus === "catalog") {
    return asset.exchange ?? "Catalog";
  }

  return pct(asset.changePct);
}

function providerSummary(providerState: UniverseProviderState): string {
  const stockText =
    providerState.stocks === "live"
      ? `${providerState.stockCount.toLocaleString()} Alpaca equities`
      : providerState.stocks === "loading"
        ? "loading Alpaca equities"
        : "sample equities";
  const cryptoText =
    providerState.crypto === "live"
      ? `${providerState.cryptoCount.toLocaleString()} Alpaca crypto`
      : providerState.crypto === "loading"
        ? "loading Alpaca crypto"
        : "sample crypto";

  return `${stockText} · ${cryptoText}`;
}

function providerLabel(status: UniverseProviderState["stocks"], count: number): string {
  if (status === "live") return `${count.toLocaleString()} loaded`;
  if (status === "loading") return "Loading";
  if (status === "fallback") return `Fallback ${count.toLocaleString()}`;
  if (status === "error") return "Error";
  return "Idle";
}

function createFallbackEvidence(asset: ReturnType<typeof getAsset>): EvidenceItem[] {
  return [
    {
      id: `fallback-${asset.symbol}-filing`,
      symbol: asset.symbol,
      kind: "filing",
      title: `${asset.symbol} filings should be checked before changing exposure`,
      source: "SEC EDGAR",
      url: "https://www.sec.gov/edgar/search/",
      date: "Latest available",
      sentiment: "neutral",
      summary:
        "This MVP has not pulled live filings yet, so the production adapter should retrieve the latest 10-K, 10-Q, 8-K, and company facts."
    },
    {
      id: `fallback-${asset.symbol}-news`,
      symbol: asset.symbol,
      kind: "news",
      title: `${asset.sector} news context is required for a current read`,
      source: "GDELT",
      url: "https://www.gdeltproject.org/",
      date: "Latest available",
      sentiment: asset.changePct >= 0 ? "positive" : "negative",
      summary:
        "The AI rating is a demo label until live news ingestion is connected; use this as a placeholder for source-backed research."
    }
  ];
}

function AnalysisLane({
  title,
  items,
  tone
}: {
  title: string;
  items: string[];
  tone: "positive" | "warning" | "negative";
}) {
  return (
    <div className={`analysis-lane ${tone}`}>
      <h3>{title}</h3>
      {items.map((item) => (
        <p key={item}>{item}</p>
      ))}
    </div>
  );
}

function SegmentedControl<T extends string>({
  value,
  options,
  onChange
}: {
  value: T;
  options: Array<{ value: T; label: string; icon: React.ReactNode }>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented-control">
      {options.map((option) => (
        <button
          key={option.value}
          className={value === option.value ? "active" : ""}
          onClick={() => onChange(option.value)}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  );
}

function ProviderRow({ name, value }: { name: string; value: string }) {
  return (
    <div className="provider-row">
      <span>{name}</span>
      <strong>{value}</strong>
    </div>
  );
}

export default App;
