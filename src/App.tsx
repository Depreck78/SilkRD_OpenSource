import {
  BarChart3,
  Bell,
  Bot,
  Boxes,
  Brain,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Command,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Gauge,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  Library,
  LineChart,
  Mic,
  Newspaper,
  PanelLeftClose,
  PieChart,
  PlugZap,
  Plus,
  RadioTower,
  RefreshCw,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Star,
  Upload,
  X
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
import {
  buildResearchPaperArtifact,
  hasResearchDirectoryPermission,
  loadResearchDirectoryHandle,
  mergePaperMetadata,
  pickResearchDirectory,
  readResearchPaperHtml,
  readResearchPaperIndex,
  saveResearchDirectoryHandle,
  saveResearchPaper,
  strategyLabel,
  supportsResearchFolders,
  type ResearchDirectoryHandle,
  type ResearchPaperArtifact,
  type ResearchPaperHorizon,
  type ResearchPaperMetadata,
  type ResearchPaperStrategy
} from "./lib/researchPapers";
import type {
  AIProvider,
  AIUsage,
  Asset,
  ChartRange,
  EvidenceItem,
  Holding,
  OHLCVBar,
  SettingsState,
  Trade,
  View
} from "./types";

const defaultSettings: SettingsState = {
  aiProvider: "freeCloud",
  localModelUrl: "http://localhost:11434/api",
  byoKeyLabel: "",
  alphaVantageKey: "",
  snapTradeMode: "notConnected",
  storageMode: "hybrid",
  selectedModel: "Gemini 3.5 Flash (High)"
};

const defaultUsage: AIUsage = {
  freeCloudUsedToday: 7,
  freeCloudDailyLimit: 50,
  lastRunAt: "Not run this session"
};

function savedAssetKey(asset: Pick<Asset, "symbol" | "type">): string {
  return `${asset.type}:${asset.symbol}`;
}

const defaultSavedAssetKeys = Array.from(
  new Set(
    defaultHoldings.map((holding) => {
      const asset = assets.find((candidate) => candidate.symbol === holding.symbol);
      return asset ? savedAssetKey(asset) : `Stock:${holding.symbol}`;
    })
  )
);

const chartRanges: ChartRange[] = ["1M", "3M", "6M", "1Y", "2Y", "ALL"];
type AssetListMode = "trending" | "saved";
type ResearchFolderStatus = "checking" | "idle" | "ready" | "permission-needed" | "unsupported" | "error";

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
        background: { type: ColorType.Solid, color: "#15151d" },
        textColor: "#abaab5",
        fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif"
      },
      grid: {
        vertLines: { color: "rgba(255,255,255,0.075)" },
        horzLines: { color: "rgba(255,255,255,0.075)" }
      },
      rightPriceScale: {
        borderColor: "rgba(255,255,255,0.12)"
      },
      timeScale: {
        borderColor: "rgba(255,255,255,0.12)",
        timeVisible: true,
        secondsVisible: false
      },
      crosshair: {
        vertLine: { color: "rgba(45,117,255,0.55)" },
        horzLine: { color: "rgba(45,117,255,0.55)" }
      }
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#58d88b",
      downColor: "#ff5965",
      wickUpColor: "#58d88b",
      wickDownColor: "#ff5965",
      borderVisible: false
    });

    candleSeries.setData(
      bars.map(({ time, open, high, low, close }) => ({ time, open, high, low, close }))
    );

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "",
      color: "rgba(31,111,255,0.28)"
    });

    volumeSeries.setData(
      bars.map((bar) => ({
        time: bar.time,
        value: bar.volume,
        color: bar.close >= bar.open ? "rgba(88,216,139,0.24)" : "rgba(255,89,101,0.24)"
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
  const [activeSettingsTab, setActiveSettingsTab] = useState<"ai" | "brokers" | "data" | "privacy">("ai");
  const [portfolioTab, setPortfolioTab] = useState<"ai" | "activity">("ai");
  const [showAddHoldingForm, setShowAddHoldingForm] = useState(false);
  const [connectedBroker, setConnectedBroker] = useLocalStorage<string | null>("silk-road-connected-broker", null);
  const [showBrokerModal, setShowBrokerModal] = useState<string | null>(null);
  const [brokerUsername, setBrokerUsername] = useState("");
  const [brokerPassword, setBrokerPassword] = useState("");
  const [brokerBalance, setBrokerBalance] = useLocalStorage<number>("silk-road-broker-balance", 100000);
  const [trades, setTrades] = useLocalStorage<Trade[]>("silk-road-trades", defaultTrades);
  const [selectedSymbol, setSelectedSymbol] = useState("NVDA");
  const [query, setQuery] = useState("");
  const [holdings, setHoldings] = useLocalStorage<Holding[]>("silk-road-holdings", defaultHoldings);
  const [savedAssetKeys, setSavedAssetKeys] = useLocalStorage<string[]>(
    "silk-road-saved-assets",
    defaultSavedAssetKeys
  );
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
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [assetListMode, setAssetListMode] = useState<AssetListMode>("trending");
  const [researchPapers, setResearchPapers] = useLocalStorage<ResearchPaperMetadata[]>(
    "silk-road-research-papers",
    []
  );
  const [researchDirectory, setResearchDirectory] = useState<ResearchDirectoryHandle | null>(null);
  const [researchFolderStatus, setResearchFolderStatus] = useState<ResearchFolderStatus>("checking");
  const [paperIdea, setPaperIdea] = useState("");
  const paperHorizon: ResearchPaperHorizon = "6-12 months";
  const [paperStrategy, setPaperStrategy] = useState<ResearchPaperStrategy>("full-diligence");
  const [attachedResearchAssetKeys, setAttachedResearchAssetKeys] = useState<string[]>([]);
  const [currentPaper, setCurrentPaper] = useState<ResearchPaperArtifact | null>(null);
  const [activePaperHtml, setActivePaperHtml] = useState("");
  const [activePaperId, setActivePaperId] = useState<string | null>(null);
  const [isSavingPaper, setIsSavingPaper] = useState(false);
  const [paperMessage, setPaperMessage] = useState("");
  const [paperError, setPaperError] = useState("");
  const searchRef = useRef<HTMLDivElement | null>(null);
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);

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
  const selectedEvidence = useMemo(() => {
    if (alpacaEvidence?.length) {
      return alpacaEvidence;
    }

    const directEvidence = evidence.filter((item) => item.symbol === selectedSymbol);
    return directEvidence.length ? directEvidence : createFallbackEvidence(selectedAsset);
  }, [alpacaEvidence, selectedAsset, selectedSymbol]);
  const allEvidence = useMemo(() => {
    const map = new Map<string, EvidenceItem>();
    evidence.forEach((item) => map.set(item.id, item));
    if (alpacaEvidence) {
      alpacaEvidence.forEach((item) => map.set(item.id, item));
    }
    return Array.from(map.values());
  }, [alpacaEvidence]);
  const evidencePreview = selectedEvidence.slice(0, 5);
  const research = researchSummary(selectedSymbol, universeAssets);
  const metrics = useMemo(() => calculatePortfolio(holdings, universeAssets), [holdings, universeAssets]);
  const portfolioAI = useMemo(() => portfolioNarrative(holdings, universeAssets), [holdings, universeAssets]);
  const rankedAssets = useMemo(
    () => rankAssetsForPortfolio(universeAssets, holdings).slice(0, 15),
    [holdings, universeAssets]
  );
  const savedAssetKeySet = useMemo(() => new Set(savedAssetKeys), [savedAssetKeys]);
  const savedAssets = useMemo(() => {
    const assetByKey = new Map(universeAssets.map((asset) => [savedAssetKey(asset), asset]));

    return savedAssetKeys
      .map((key) => assetByKey.get(key))
      .filter((asset): asset is Asset => Boolean(asset));
  }, [savedAssetKeys, universeAssets]);
  const attachedResearchAssets = useMemo(() => {
    const assetByKey = new Map(universeAssets.map((asset) => [savedAssetKey(asset), asset]));

    return attachedResearchAssetKeys
      .map((key) => assetByKey.get(key))
      .filter((asset): asset is Asset => Boolean(asset));
  }, [attachedResearchAssetKeys, universeAssets]);
  const searchResults = rankSearchResults(universeAssets, query).slice(0, 30);
  const visibleAssets = query.trim()
    ? searchResults
    : assetListMode === "saved"
      ? savedAssets
      : rankedAssets;
  const globalSearchResults = query.trim() ? searchResults.slice(0, 8) : [];
  const searchResultTargetView: View =
    activeView === "aiResearch" || activeView === "news" ? activeView : "research";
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
    function closeSearchIfOutside(event: PointerEvent | FocusEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (searchRef.current?.contains(target)) return;

      setIsSearchOpen(false);
    }

    document.addEventListener("pointerdown", closeSearchIfOutside);
    document.addEventListener("focusin", closeSearchIfOutside);

    return () => {
      document.removeEventListener("pointerdown", closeSearchIfOutside);
      document.removeEventListener("focusin", closeSearchIfOutside);
    };
  }, []);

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

  useEffect(() => {
    let cancelled = false;

    if (!supportsResearchFolders()) {
      setResearchFolderStatus("unsupported");
      setPaperMessage("Local folder saving is unavailable in this browser.");
      return undefined;
    }

    loadResearchDirectoryHandle()
      .then(async (directory) => {
        if (cancelled) return;

        if (!directory) {
          setResearchFolderStatus("idle");
          setPaperMessage("Choose a local archive folder before saving papers.");
          return;
        }

        setResearchDirectory(directory);
        const hasPermission = await hasResearchDirectoryPermission(directory);
        if (cancelled) return;

        if (!hasPermission) {
          setResearchFolderStatus("permission-needed");
          setPaperMessage(`Restore access to ${directory.name} to read saved papers.`);
          return;
        }

        setResearchFolderStatus("ready");
        setPaperMessage(`${directory.name} is connected.`);
        await syncResearchLibrary(directory);
      })
      .catch(() => {
        if (!cancelled) {
          setResearchFolderStatus("error");
          setPaperError("Could not restore the research folder.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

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

  function toggleSavedAsset(asset: Asset) {
    const key = savedAssetKey(asset);
    setSavedAssetKeys((current) =>
      current.includes(key)
        ? current.filter((savedKey) => savedKey !== key)
        : [key, ...current]
    );
  }

  function attachResearchAsset(asset: Asset) {
    const key = savedAssetKey(asset);
    setAttachedResearchAssetKeys((current) => (current.includes(key) ? current : [...current, key]));
    setSelectedSymbol(asset.symbol);
  }

  function removeResearchAsset(asset: Asset) {
    const key = savedAssetKey(asset);
    setAttachedResearchAssetKeys((current) => current.filter((savedKey) => savedKey !== key));
  }

  function updatePaperIdea(value: string) {
    setPaperIdea(value);

    const mentionedAssets = findMentionedAssets(value, universeAssets);
    if (!mentionedAssets.length) return;

    setAttachedResearchAssetKeys((current) => {
      const next = [...current];
      mentionedAssets.forEach((asset) => {
        const key = savedAssetKey(asset);
        if (!next.includes(key)) next.push(key);
      });
      return next;
    });
  }

  async function syncResearchLibrary(directory = researchDirectory) {
    if (!directory) return;

    try {
      const hasPermission = await hasResearchDirectoryPermission(directory, true);
      if (!hasPermission) {
        setResearchFolderStatus("permission-needed");
        setPaperMessage(`Restore access to ${directory.name} to read saved papers.`);
        return;
      }

      const papers = await readResearchPaperIndex(directory);
      setResearchPapers(papers);
      setResearchFolderStatus("ready");
      setPaperMessage(
        papers.length
          ? `${papers.length} saved paper${papers.length === 1 ? "" : "s"} found in ${directory.name}.`
          : ""
      );
    } catch {
      setResearchFolderStatus("error");
      setPaperError("Could not read the local paper index.");
    }
  }

  async function connectResearchFolder() {
    setPaperError("");

    if (!supportsResearchFolders()) {
      setResearchFolderStatus("unsupported");
      setPaperMessage("Local folder saving is unavailable in this browser.");
      return;
    }

    try {
      const directory = await pickResearchDirectory();
      if (!directory) return;

      const hasPermission = await hasResearchDirectoryPermission(directory, true);
      if (!hasPermission) {
        setResearchDirectory(directory);
        setResearchFolderStatus("permission-needed");
        setPaperMessage(`Permission is needed before writing to ${directory.name}.`);
        return;
      }

      await saveResearchDirectoryHandle(directory);
      setResearchDirectory(directory);
      setResearchFolderStatus("ready");
      setPaperMessage(`${directory.name} is connected.`);
      await syncResearchLibrary(directory);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;

      setResearchFolderStatus("error");
      setPaperError("Could not connect the selected folder.");
    }
  }

  function createResearchPaperDraft(): ResearchPaperArtifact {
    const mentionedAssets = findMentionedAssets(paperIdea, universeAssets);
    const researchAssets = uniqueAssets(
      attachedResearchAssets.length || mentionedAssets.length
        ? [...attachedResearchAssets, ...mentionedAssets]
        : [selectedAsset]
    );
    const primaryAsset = researchAssets[0];
    const primaryEvidence =
      primaryAsset.symbol === selectedAsset.symbol
        ? selectedEvidence
        : evidence.filter((item) => item.symbol === primaryAsset.symbol);
    const evidenceItems = primaryEvidence.length ? primaryEvidence : createFallbackEvidence(primaryAsset);
    const attachedSummary = researchAssets
      .map((researchAsset) => `${researchAsset.symbol} (${researchAsset.name})`)
      .join(", ");
    const guidedIdea = [
      paperIdea.trim(),
      `Attached assets for this research: ${attachedSummary}.`
    ]
      .filter(Boolean)
      .join("\n\n");
    const artifact = buildResearchPaperArtifact({
      asset: primaryAsset,
      bars: primaryAsset.symbol === selectedAsset.symbol ? bars : [],
      evidenceItems,
      idea: guidedIdea,
      horizon: paperHorizon,
      strategy: paperStrategy,
      research: researchSummary(primaryAsset.symbol, universeAssets)
    });

    setCurrentPaper(artifact);
    setActivePaperHtml(artifact.html);
    setActivePaperId(artifact.metadata.id);
    setPaperMessage("Draft paper generated.");
    setPaperError("");
    recordAiRun();
    return artifact;
  }

  async function generateAndSaveResearchPaper() {
    updatePaperIdea(paperIdea);
    const artifact = createResearchPaperDraft();
    await saveResearchPaperArtifact(artifact);
  }

  async function saveResearchPaperArtifact(artifact = currentPaper) {
    if (!artifact) {
      setPaperError("Generate a paper before saving.");
      return;
    }

    if (!researchDirectory) {
      setPaperError("Choose a local archive folder before saving.");
      return;
    }

    setIsSavingPaper(true);
    setPaperError("");

    try {
      const hasPermission = await hasResearchDirectoryPermission(researchDirectory, true);
      if (!hasPermission) {
        setResearchFolderStatus("permission-needed");
        setPaperMessage(`Restore access to ${researchDirectory.name} to save papers.`);
        return;
      }

      const savedPaper = await saveResearchPaper(researchDirectory, artifact);
      setResearchPapers((current) => mergePaperMetadata([savedPaper], current));
      setActivePaperId(savedPaper.id);
      setResearchFolderStatus("ready");
      setPaperMessage(`Saved ${savedPaper.fileName} to ${researchDirectory.name}.`);
    } catch {
      setPaperError("Could not save the paper to the selected folder.");
    } finally {
      setIsSavingPaper(false);
    }
  }

  async function openSavedResearchPaper(paper: ResearchPaperMetadata) {
    setActivePaperId(paper.id);
    setPaperError("");

    if (currentPaper?.metadata.id === paper.id) {
      setActivePaperHtml(currentPaper.html);
      return;
    }

    if (!researchDirectory) {
      setPaperError("Reconnect the archive folder to open this paper.");
      return;
    }

    try {
      const hasPermission = await hasResearchDirectoryPermission(researchDirectory, true);
      if (!hasPermission) {
        setResearchFolderStatus("permission-needed");
        setPaperMessage(`Restore access to ${researchDirectory.name} to open saved papers.`);
        return;
      }

      const html = await readResearchPaperHtml(researchDirectory, paper.fileName);
      setActivePaperHtml(html);
      setResearchFolderStatus("ready");
      setPaperMessage(`Opened ${paper.fileName}.`);
    } catch {
      setPaperError("Could not open that saved paper from the archive folder.");
    }
  }

  return (
    <div className="app-shell">
      <aside className="side-rail">
        <div className="brand-block">
          <div className="brand-mark" aria-label="Silk Road Research">
            <span>SR</span>
          </div>
          <div className="brand-copy">
            <strong>Silk Road</strong>
            <small>AI market terminal</small>
          </div>
          <button className="sidebar-collapse" title="Collapse navigation">
            <PanelLeftClose size={15} />
          </button>
        </div>

        <nav className="terminal-nav" aria-label="Main navigation">
          <div className="nav-section">
            <p>Analysis</p>
            <SidebarButton
              active={activeView === "research"}
              icon={<LayoutDashboard size={18} />}
              label="Dashboard"
              onClick={() => setActiveView("research")}
            />
            <SidebarButton
              active={activeView === "news"}
              icon={<RadioTower size={18} />}
              label="News"
              onClick={() => setActiveView("news")}
            />
            <SidebarButton
              active={activeView === "aiResearch"}
              icon={<Bot size={18} />}
              label="AI Research"
              onClick={() => setActiveView("aiResearch")}
            />
          </div>

          <div className="nav-section">
            <p>Trading</p>
            <SidebarButton
              active={activeView === "portfolio"}
              icon={<PieChart size={18} />}
              label="My Portfolio"
              onClick={() => setActiveView("portfolio")}
            />
            <SidebarButton
              active={activeView === "trading"}
              icon={<LineChart size={18} />}
              label="Trading Desk"
              onClick={() => setActiveView("trading")}
            />
          </div>

          <div className="nav-section">
            <p>System</p>
            <SidebarButton
              active={activeView === "settings"}
              icon={<Settings2 size={18} />}
              label="Settings"
              onClick={() => setActiveView("settings")}
            />
          </div>
        </nav>

        <div className="rail-status">
          <ShieldAlert size={18} />
          <span>
            <strong>Research only</strong>
            <small>{providerSummary(providerState)}</small>
          </span>
        </div>
      </aside>

      <main className="workspace">
        {activeView === "research" && (
          <header className="terminal-topbar">
            <div className="topbar-title">
              <p className="eyebrow">Market universe</p>
              <strong>Search US stocks, ETFs, and crypto</strong>
            </div>

            <div className="global-search-wrap" ref={searchRef}>
              <label className="global-search">
                <Search size={19} />
                <input
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setIsSearchOpen(true);
                  }}
                  onFocus={() => {
                    setActiveView(searchResultTargetView);
                    setIsSearchOpen(true);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && searchResults[0]) {
                      setSelectedSymbol(searchResults[0].symbol);
                      setActiveView(searchResultTargetView);
                      setIsSearchOpen(false);
                    }

                    if (event.key === "Escape") {
                      setIsSearchOpen(false);
                      event.currentTarget.blur();
                    }
                  }}
                  placeholder="Search ticker/code or asset name"
                />
                <kbd>
                  <Command size={12} />
                  F
                </kbd>
              </label>

              {isSearchOpen && query.trim() && (
                <div className="search-popover">
                  {globalSearchResults.map((asset) => (
                    <button
                      key={`${asset.type}-${asset.symbol}-global`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setSelectedSymbol(asset.symbol);
                        setActiveView(searchResultTargetView);
                        setIsSearchOpen(false);
                      }}
                    >
                      <span className={`asset-token ${asset.type.toLowerCase()}`}>
                        {asset.symbol.slice(0, 2)}
                      </span>
                      <span>
                        <strong>{asset.symbol}</strong>
                        <small>{asset.name}</small>
                      </span>
                      <em>{asset.type}</em>
                    </button>
                  ))}
                  {!globalSearchResults.length && (
                    <div className="search-empty">No matches found</div>
                  )}
                </div>
              )}
            </div>

            <button className="square-action quota-action" title="Free cloud AI quota">
              <Brain size={17} />
              <span>{usage.freeCloudUsedToday}/{usage.freeCloudDailyLimit}</span>
            </button>
            <button className="square-action" title="Notifications">
              <Bell size={18} />
            </button>
            <button className="primary-action" onClick={recordAiRun}>
              <span>AI Scan</span>
              <Sparkles size={17} />
            </button>
          </header>
        )}

        {activeView === "aiResearch" && (
          <header className="terminal-topbar simplified">
            <div className="topbar-right" style={{ display: "flex", gap: "10px", marginLeft: "auto" }}>
              <button className="square-action" title="Notifications">
                <Bell size={18} />
              </button>
              <button className="primary-action" onClick={() => setIsLibraryOpen(true)}>
                <Library size={17} />
                <span>Library ({researchPapers.length})</span>
              </button>
            </div>
          </header>
        )}

        <div className="view-banner">
          <div>
            <p className="eyebrow">Silk Road Research</p>
            <h1>{viewTitle(activeView)}</h1>
          </div>
          <div className="quota-meter" title="Free cloud AI quota">
            <Brain size={17} />
            <div>
              <span>{usage.freeCloudUsedToday}/{usage.freeCloudDailyLimit}</span>
              <div className="quota-track">
                <span style={{ width: `${quotaPct}%` }} />
              </div>
            </div>
          </div>
        </div>

        {activeView === "research" && (
          <section className="research-grid">
            <section className="watchlist-panel panel">
              <div className="panel-heading compact-heading">
                <div>
                  <p className="eyebrow">
                    {query.trim()
                      ? "Search universe"
                      : assetListMode === "saved"
                        ? "Saved watchlist"
                        : "Active markets"}
                  </p>
                  <h2>
                    {query.trim()
                      ? "Search results"
                      : assetListMode === "saved"
                        ? "Saved assets"
                        : "Top trending"}
                  </h2>
                </div>
                <button className="icon-button" title="Refresh quotes" onClick={recordAiRun}>
                  <RefreshCw size={16} />
                </button>
              </div>
              <SegmentedControl
                value={assetListMode}
                onChange={setAssetListMode}
                options={[
                  { value: "trending", label: "Trending", icon: <RadioTower size={15} /> },
                  { value: "saved", label: "Saved", icon: <Star size={15} /> }
                ]}
              />
              <div className="list-meta">
                <span>
                  {query.trim()
                    ? `${visibleAssets.length} matches`
                    : assetListMode === "saved"
                      ? `${savedAssets.length} saved`
                      : `${visibleAssets.length} top trending`}
                </span>
                <small>{providerSummary(providerState)}</small>
              </div>
              <div className="watchlist">
                <div className="market-table-head">
                  <span>Asset</span>
                  <span>Type</span>
                  <span>Last</span>
                  <span>Move</span>
                  <span>Save</span>
                </div>
                {visibleAssets.map((asset) => {
                  const isSaved = savedAssetKeySet.has(savedAssetKey(asset));

                  return (
                    <div
                      key={`${asset.type}-${asset.symbol}`}
                      role="button"
                      tabIndex={0}
                      className={asset.symbol === selectedSymbol ? "asset-row active" : "asset-row"}
                      onClick={() => setSelectedSymbol(asset.symbol)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setSelectedSymbol(asset.symbol);
                        }
                      }}
                    >
                      <span className="asset-identity">
                        <span className={`asset-token ${asset.type.toLowerCase()}`}>
                          {asset.symbol.slice(0, 2)}
                        </span>
                        <span>
                          <strong>{asset.symbol}</strong>
                          <small>{asset.name}</small>
                        </span>
                      </span>
                      <span className="asset-type-cell">
                        <strong>{asset.type}</strong>
                        <small>{asset.exchange ?? asset.sector}</small>
                      </span>
                      <span className="asset-price-cell">
                        <strong>{assetPriceLabel(asset)}</strong>
                        <small>{asset.volume}</small>
                      </span>
                      <span className={asset.changePct >= 0 ? "positive" : "negative"}>
                        {assetChangeLabel(asset)}
                      </span>
                      <span className="asset-save-cell">
                        <span className={`source-dot ${asset.dataStatus === "live" ? "live" : ""}`} />
                        <button
                          type="button"
                          aria-pressed={isSaved}
                          aria-label={isSaved ? `Remove ${asset.symbol} from saved assets` : `Save ${asset.symbol}`}
                          title={isSaved ? "Remove from saved" : "Save asset"}
                          className={isSaved ? "save-asset-button saved" : "save-asset-button"}
                          onClick={(event) => {
                            event.stopPropagation();
                            toggleSavedAsset(asset);
                          }}
                        >
                          <Star size={15} />
                        </button>
                      </span>
                    </div>
                  );
                })}
                {!visibleAssets.length && (
                  <div className="empty-state">
                    {assetListMode === "saved" && !query.trim()
                      ? "No saved assets yet. Use the star on any asset to build this list."
                      : "No matching assets loaded yet. Try a ticker, company name, or crypto symbol."}
                  </div>
                )}
              </div>
            </section>

            <section className="chart-panel panel">
              <div className="chart-toolbar">
                <div className="chart-tool-group">
                  <button className="toolbar-chip active">1h</button>
                  <button className="toolbar-icon" title="Chart settings">
                    <SlidersHorizontal size={17} />
                  </button>
                  <button className="toolbar-chip">
                    <span>f(x)</span>
                    Indicators
                  </button>
                  <button className="toolbar-chip">Alpaca</button>
                  <button className="toolbar-chip strong">{selectedAsset.symbol} / USD</button>
                </div>
                <div className="toolbar-spacer" />
                <button className="toolbar-icon" title="Chart search">
                  <Search size={17} />
                </button>
                <button className="toolbar-icon" title="Chart controls">
                  <Settings2 size={17} />
                </button>
              </div>

              <div className="panel-heading chart-title-row">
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
            </section>

            <section className="ai-panel panel">
              <div className="signal-cards">
                <div>
                  <small>Market cap</small>
                  <strong>{selectedAsset.marketCap}</strong>
                </div>
                <div>
                  <small>Volume</small>
                  <strong>{selectedAsset.volume}</strong>
                </div>
              </div>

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
                  <p className="eyebrow">News rail</p>
                  <h2>Latest news</h2>
                </div>
                <Newspaper size={20} />
              </div>
              <div className="evidence-list">
                {evidencePreview.map((item) => (
                  <EvidenceCard item={item} key={item.id} />
                ))}
              </div>
              <button type="button" className="see-all-news" onClick={() => setActiveView("news")}>
                <Newspaper size={16} />
                See all news
              </button>
            </section>
          </section>
        )}

        {activeView === "news" && (
          <NewsPage
            asset={selectedAsset}
            evidenceItems={selectedEvidence}
            allEvidenceItems={allEvidence}
            universeAssets={universeAssets}
            providerSummaryText={providerSummary(providerState)}
            onBackToResearch={() => setActiveView("research")}
          />
        )}

        {activeView === "aiResearch" && (
          <AiResearchPage
            activePaperHtml={activePaperHtml}
            activePaperId={activePaperId}
            attachedAssets={attachedResearchAssets}
            assetUniverse={universeAssets}
            currentPaper={currentPaper}
            folderName={researchDirectory?.name ?? ""}
            folderStatus={researchFolderStatus}
            isSavingPaper={isSavingPaper}
            message={paperMessage}
            onAttachAsset={attachResearchAsset}
            onConnectFolder={connectResearchFolder}
            onGenerateAndSave={generateAndSaveResearchPaper}
            onIdeaChange={updatePaperIdea}
            onOpenPaper={openSavedResearchPaper}
            onRefreshLibrary={() => syncResearchLibrary()}
            onRemoveAsset={removeResearchAsset}
            onStrategyChange={setPaperStrategy}
            paperError={paperError}
            paperIdea={paperIdea}
            paperStrategy={paperStrategy}
            papers={researchPapers}
            settings={settings}
            onSettingsChange={setSettings}
            onOpenLibrary={() => setIsLibraryOpen(true)}
          />
        )}

        {activeView === "portfolio" && (
          <div className="portfolio-page-container">
            {/* Overview Cards Row */}
            <div className="portfolio-overview-cards">
              {/* Card 1: Value Summary */}
              <div className="portfolio-card panel">
                <div className="metric-main">
                  <span>Total portfolio</span>
                  <strong>{currency(metrics.totalValue)}</strong>
                  <small className={metrics.totalGainLoss >= 0 ? "positive" : "negative"}>
                    {currency(metrics.totalGainLoss)} · {pct(metrics.totalGainLossPct)}
                  </small>
                </div>
                <div className="portfolio-card-substats">
                  <div>
                    <span>Cost basis</span>
                    <strong>{currency(metrics.totalCost)}</strong>
                  </div>
                  <div>
                    <span>Net return</span>
                    <strong className={metrics.totalGainLoss >= 0 ? "positive" : "negative"}>
                      {metrics.totalGainLoss >= 0 ? "▲" : "▼"} {pct(metrics.totalGainLossPct)}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Card 2: Sector Weights */}
              <div className="portfolio-card panel">
                <div className="card-header-emblem">
                  <PieChart size={16} />
                  <span>Asset Allocation</span>
                </div>
                <div className="allocation-bars">
                  {metrics.sectorAllocation.slice(0, 4).map((sector) => (
                    <div key={sector.sector} className="allocation-bar-row">
                      <div className="allocation-bar-label">
                        <span>{sector.sector}</span>
                        <span>{sector.weight.toFixed(1)}%</span>
                      </div>
                      <div className="allocation-bar-track">
                        <b style={{ width: `${sector.weight}%` }} />
                      </div>
                    </div>
                  ))}
                  {metrics.sectorAllocation.length === 0 && (
                    <p className="muted-center">No assets allocated yet</p>
                  )}
                </div>
              </div>

              {/* Card 3: Top Asset Concentration */}
              <div className="portfolio-card panel">
                <div className="card-header-emblem">
                  <Star size={16} />
                  <span>Top Holdings</span>
                </div>
                <div className="concentration-list">
                  {metrics.concentration.slice(0, 3).map((item, idx) => {
                    const asset = getAsset(item.symbol, universeAssets);
                    return (
                      <div key={item.symbol} className="concentration-row">
                        <div className="concentration-left">
                          <span className="concentration-rank">#{idx + 1}</span>
                          <div className="concentration-info">
                            <strong>{item.symbol}</strong>
                            <small>{asset.name}</small>
                          </div>
                        </div>
                        <div className="concentration-right">
                          <strong>{currency(item.value)}</strong>
                          <span className="concentration-badge">{item.weight.toFixed(1)}%</span>
                        </div>
                      </div>
                    );
                  })}
                  {metrics.concentration.length === 0 && (
                    <p className="muted-center">Add holdings to see top assets</p>
                  )}
                </div>
              </div>
            </div>

            {/* Split row (Holdings left, AI/Activity right) */}
            <div className="portfolio-main-grid">
              {/* Holdings Panel */}
              <section className="holdings-panel panel">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">Profile</p>
                    <h2>Holdings ({holdings.length})</h2>
                  </div>
                  <div className="holdings-actions">
                    <label className="file-button ghost-button flex-button">
                      <Upload size={14} />
                      <span>Import CSV</span>
                      <input
                        type="file"
                        accept=".csv,text/csv"
                        onChange={(event) => importCsv(event.target.files?.[0])}
                      />
                    </label>
                    <button
                      type="button"
                      className={`ghost-button flex-button ${showAddHoldingForm ? "active" : ""}`}
                      onClick={() => setShowAddHoldingForm(!showAddHoldingForm)}
                    >
                      <Plus size={14} />
                      <span>Add Asset</span>
                    </button>
                  </div>
                </div>

                {/* Collapsible Form */}
                {showAddHoldingForm && (
                  <div className="manual-row-new">
                    <div className="form-group">
                      <label>Asset Ticker</label>
                      <select value={manualSymbol} onChange={(event) => setManualSymbol(event.target.value)}>
                        {manualAssetOptions.map((asset) => (
                          <option key={`${asset.type}-${asset.symbol}`} value={asset.symbol}>
                            {asset.symbol} · {asset.type}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-group">
                      <label>Shares</label>
                      <input
                        value={manualShares}
                        onChange={(event) => setManualShares(event.target.value)}
                        inputMode="decimal"
                        placeholder="e.g. 10"
                      />
                    </div>
                    <div className="form-group">
                      <label>Avg Cost</label>
                      <input
                        value={manualCost}
                        onChange={(event) => setManualCost(event.target.value)}
                        inputMode="decimal"
                        placeholder="e.g. 150"
                      />
                    </div>
                    <button type="button" className="btn-add-holding" onClick={addHolding}>
                      <Plus size={16} />
                      <span>Add</span>
                    </button>
                  </div>
                )}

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
                        <span className={gain >= 0 ? "positive" : "negative"}>
                          {currency(gain)}
                        </span>
                        <button className="text-button" onClick={() => removeHolding(holding.id)}>
                          Remove
                        </button>
                      </div>
                    );
                  })}
                  {holdings.length === 0 && (
                    <div className="empty-state-holdings">
                      No holdings loaded. Upload a CSV or use "+ Add Asset" above.
                    </div>
                  )}
                </div>
              </section>

              {/* Side Panel (AI analysis and Activity) */}
              <section className="portfolio-side-panel panel">
                <div className="panel-tabs">
                  <button
                    type="button"
                    className={`panel-tab ${portfolioTab === "ai" ? "active" : ""}`}
                    onClick={() => setPortfolioTab("ai")}
                  >
                    <Brain size={15} />
                    <span>AI Copilot Review</span>
                  </button>
                  <button
                    type="button"
                    className={`panel-tab ${portfolioTab === "activity" ? "active" : ""}`}
                    onClick={() => setPortfolioTab("activity")}
                  >
                    <BarChart3 size={15} />
                    <span>Recent Trades</span>
                  </button>
                </div>

                <div className="panel-tab-content">
                  {portfolioTab === "ai" ? (
                    <div className="portfolio-ai-content">
                      <div className="panel-heading-inline">
                        <div>
                          <p className="eyebrow">AI Copilot Analysis</p>
                          <h2>Strengths, weaknesses, danger zones</h2>
                        </div>
                        <button
                          className="icon-button compact-btn"
                          title="Refresh analysis"
                          onClick={recordAiRun}
                        >
                          <RefreshCw size={14} />
                        </button>
                      </div>
                      <div className="analysis-lanes-vertical">
                        <AnalysisLane title="Strengths" items={portfolioAI.strengths} tone="positive" />
                        <AnalysisLane title="Weaknesses" items={portfolioAI.weaknesses} tone="warning" />
                        <AnalysisLane title="Watchouts" items={portfolioAI.watchouts} tone="negative" />
                      </div>
                    </div>
                  ) : (
                    <div className="portfolio-activity-content">
                      <div className="panel-heading-inline">
                        <div>
                          <p className="eyebrow">Activity Log</p>
                          <h2>Recent Transactions</h2>
                        </div>
                      </div>
                      <div className="trades-list">
                        {trades.map((trade) => (
                          <div className="trade-row-new" key={trade.id}>
                            <div className="trade-identity">
                              <strong>{trade.symbol}</strong>
                              <small>{trade.date} · {trade.broker}</small>
                            </div>
                            <span className={`trade-side-badge ${trade.side === "Buy" ? "buy" : "sell"}`}>
                              {trade.side}
                            </span>
                            <div className="trade-details">
                              <strong>{trade.shares} shares</strong>
                              <small>@ {preciseCurrency(trade.price)}</small>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </div>
          </div>
        )}

        {activeView === "settings" && (
          <div className="settings-layout-container">
            {/* Settings Top Horizontal Navigation */}
            <div className="settings-top-nav">
              <button
                type="button"
                className={`settings-nav-item-horiz ${activeSettingsTab === "ai" ? "active" : ""}`}
                onClick={() => setActiveSettingsTab("ai")}
              >
                <Brain size={16} />
                <span>AI & Inference</span>
              </button>
              <button
                type="button"
                className={`settings-nav-item-horiz ${activeSettingsTab === "brokers" ? "active" : ""}`}
                onClick={() => setActiveSettingsTab("brokers")}
              >
                <PlugZap size={16} />
                <span>Broker Integration</span>
              </button>
              <button
                type="button"
                className={`settings-nav-item-horiz ${activeSettingsTab === "data" ? "active" : ""}`}
                onClick={() => setActiveSettingsTab("data")}
              >
                <KeyRound size={16} />
                <span>Market Data</span>
              </button>
              <button
                type="button"
                className={`settings-nav-item-horiz ${activeSettingsTab === "privacy" ? "active" : ""}`}
                onClick={() => setActiveSettingsTab("privacy")}
              >
                <ShieldAlert size={16} />
                <span>Storage & Privacy</span>
              </button>
            </div>

            {/* Settings Content Area */}
            <div className="settings-tab-content">
              {activeSettingsTab === "ai" && (
                <section className="panel settings-panel">
                  <div className="panel-heading">
                    <div>
                      <p className="eyebrow">AI provider</p>
                      <h2>Inference routing</h2>
                    </div>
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
                  <div className="settings-form-group">
                    <label>Ollama endpoint</label>
                    <input
                      type="text"
                      className="settings-input"
                      value={settings.localModelUrl}
                      onChange={(event) => setSettings({ ...settings, localModelUrl: event.target.value })}
                    />
                  </div>
                  <div className="settings-form-group">
                    <label>BYO key label</label>
                    <input
                      type="text"
                      className="settings-input"
                      value={settings.byoKeyLabel}
                      onChange={(event) => setSettings({ ...settings, byoKeyLabel: event.target.value })}
                      placeholder="OpenAI-compatible key stored later"
                    />
                  </div>
                  <div className="quota-large">
                    <span style={{ width: `${quotaPct}%` }} />
                  </div>
                  <p className="muted">Last AI run: {usage.lastRunAt}</p>
                </section>
              )}

              {activeSettingsTab === "brokers" && (
                <section className="panel settings-panel">
                  <div className="panel-heading">
                    <div>
                      <p className="eyebrow">Broker connection</p>
                      <h2>SnapTrade first</h2>
                    </div>
                  </div>
                  <button
                    type="button"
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
              )}

              {activeSettingsTab === "data" && (
                <section className="panel settings-panel">
                  <div className="panel-heading">
                    <div>
                      <p className="eyebrow">Data providers</p>
                      <h2>Keys and freshness</h2>
                    </div>
                  </div>
                  <div className="settings-form-group">
                    <label>Alpaca auth</label>
                    <input className="settings-input" value="Server-side .env.local" readOnly />
                  </div>
                  <div className="provider-list">
                    <ProviderRow name="Alpaca US equities" value={providerLabel(providerState.stocks, providerState.stockCount)} />
                    <ProviderRow name="Alpaca crypto" value={providerLabel(providerState.crypto, providerState.cryptoCount)} />
                    <ProviderRow name="Alpaca bars" value={barStatus === "live" ? "Live for selected asset" : "No sample fallback"} />
                    <ProviderRow name="Alpaca news" value={alpacaEvidence?.length ? `${alpacaEvidence.length} loaded` : "Fallback active"} />
                  </div>
                </section>
              )}

              {activeSettingsTab === "privacy" && (
                <section className="panel settings-panel">
                  <div className="panel-heading">
                    <div>
                      <p className="eyebrow">Privacy</p>
                      <h2>Storage mode</h2>
                    </div>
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
              )}
            </div>
          </div>
        )}

        {activeView === "trading" && (
          <TradingPage
            connectedBroker={connectedBroker}
            onConnectBroker={(b) => setConnectedBroker(b)}
            onDisconnectBroker={() => setConnectedBroker(null)}
            universeAssets={universeAssets}
            selectedAsset={selectedAsset}
            holdings={holdings}
            trades={trades}
            brokerBalance={brokerBalance}
            setBrokerBalance={setBrokerBalance}
            setHoldings={setHoldings}
            setTrades={setTrades}
            onOpenModal={(b) => setShowBrokerModal(b)}
          />
        )}

        {isLibraryOpen && (
          <div className="library-backdrop" onClick={() => setIsLibraryOpen(false)}>
            <section className="library-drawer panel" onClick={(event) => event.stopPropagation()}>
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">Local library</p>
                  <h2>Saved papers</h2>
                </div>
                <button className="icon-button" title="Sync library" onClick={() => syncResearchLibrary()}>
                  <RefreshCw size={16} />
                </button>
              </div>
              <div className="library-drawer-body">
                <div className="paper-library-list">
                  {researchPapers.map((paper) => (
                    <button
                      key={paper.id}
                      className={activePaperId === paper.id ? "paper-library-item active" : "paper-library-item"}
                      onClick={() => openSavedResearchPaper(paper)}
                    >
                      <span>
                        <strong>{paper.symbol}</strong>
                        <small>{paper.assetName}</small>
                      </span>
                      <span>
                        <em>{strategyLabel(paper.strategy)}</em>
                        <small>{formatPaperDate(paper.createdAt)} · {paper.sourceCount} sources · {paper.barCount} bars</small>
                      </span>
                    </button>
                  ))}
                  {!researchPapers.length && (
                    <div className="empty-state">
                      Saved research papers will appear here after the first local save.
                    </div>
                  )}
                </div>
                {activePaperHtml && (
                  <iframe title="Saved research paper" srcDoc={activePaperHtml} sandbox="" />
                )}
              </div>
            </section>
          </div>
        )}
        {showBrokerModal && (
          <div className="modal-backdrop" onClick={() => setShowBrokerModal(null)}>
            <section className="broker-modal panel" onClick={(event) => event.stopPropagation()}>
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">Link account</p>
                  <h2>Connect to {showBrokerModal}</h2>
                </div>
                <button className="icon-button" onClick={() => setShowBrokerModal(null)}>
                  <X size={16} />
                </button>
              </div>
              <div className="broker-modal-body">
                <p className="modal-disclaimer">
                  Link your account securely. Silk Road does not store your direct login details; credentials are traded for encrypted OAuth or API access tokens.
                </p>
                <div className="form-group-modal">
                  <label>
                    {["Alpaca", "Tradier"].includes(showBrokerModal) ? "API Key ID" : "Username or Email"}
                  </label>
                  <input
                    type="text"
                    value={brokerUsername}
                    onChange={(e) => setBrokerUsername(e.target.value)}
                    placeholder={["Alpaca", "Tradier"].includes(showBrokerModal) ? "Enter API Key ID" : "Enter username/email"}
                  />
                </div>
                <div className="form-group-modal">
                  <label>
                    {["Alpaca", "Tradier"].includes(showBrokerModal) ? "Secret Key" : "Account Password"}
                  </label>
                  <input
                    type="password"
                    value={brokerPassword}
                    onChange={(e) => setBrokerPassword(e.target.value)}
                    placeholder={["Alpaca", "Tradier"].includes(showBrokerModal) ? "Enter Secret Key" : "Enter password"}
                  />
                </div>
                <div className="modal-actions-row">
                  <button type="button" className="btn-cancel" onClick={() => setShowBrokerModal(null)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn-submit-connect"
                    onClick={() => {
                      setConnectedBroker(showBrokerModal);
                      setShowBrokerModal(null);
                      setBrokerUsername("");
                      setBrokerPassword("");
                    }}
                  >
                    Link Broker
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

const IMAGES_BY_CATEGORY: Record<string, string[]> = {
  AAPL: [
    "https://images.unsplash.com/photo-1510557880182-3d4d3cba35a5?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1563206767-5b18f218e8de?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1531297484001-80022131f5a1?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1491933382434-500287f9b54b?q=80&w=600&auto=format&fit=crop"
  ],
  TSLA: [
    "https://images.unsplash.com/photo-1617788138017-80ad40651399?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1563720223185-11003d516935?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1538592116845-119a3974c958?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1579576409951-8dfb5a2bf2a0?q=80&w=600&auto=format&fit=crop"
  ],
  NVDA: [
    "https://images.unsplash.com/photo-1591453089816-0fbb971b454c?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1518770660439-4636190af475?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1601134467661-3d775b999c8b?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1558494949-ef010cbdcc31?q=80&w=600&auto=format&fit=crop"
  ],
  TECH: [
    "https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1550751827-4bd374c3f58b?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1451187580459-43490279c0fa?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1518770660439-4636190af475?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1531297484001-80022131f5a1?q=80&w=600&auto=format&fit=crop"
  ],
  FINANCE: [
    "https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1590283603385-17ffb3a7f29f?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1642543492481-44e81e3914a7?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1559526324-4b87b5e36e44?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?q=80&w=600&auto=format&fit=crop"
  ],
  RETAIL: [
    "https://images.unsplash.com/photo-1542838132-92c53300491e?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1578916171728-46686eac8d58?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1555529669-e69e7aa0ba9a?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?q=80&w=600&auto=format&fit=crop"
  ],
  HEALTHCARE: [
    "https://images.unsplash.com/photo-1530026405186-ed1ea0ac7a63?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1576091160550-2173dba999ef?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1584017911766-d451b3d0e843?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1579684385127-1ef15d508118?q=80&w=600&auto=format&fit=crop"
  ],
  CRYPTO_BTC: [
    "https://images.unsplash.com/photo-1516245834210-c4c142787335?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1621416894569-0f39ed31d247?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1622790698141-94e30457ef12?q=80&w=600&auto=format&fit=crop"
  ],
  CRYPTO_ETH: [
    "https://images.unsplash.com/photo-1621761191319-c6fb62004040?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1622630998477-20aa696ecb05?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1639762681485-074b7f938ba0?q=80&w=600&auto=format&fit=crop"
  ],
  CRYPTO_GEN: [
    "https://images.unsplash.com/photo-1621504450181-5d38a4990580?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1640340434855-6084b1f4901c?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1634973357973-f2ed255753e1?q=80&w=600&auto=format&fit=crop"
  ],
  ENERGY: [
    "https://images.unsplash.com/photo-1521618755572-156ae0cdd74d?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1466611653911-95081537e5b7?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?q=80&w=600&auto=format&fit=crop"
  ],
  GOLD: [
    "https://images.unsplash.com/photo-1610375461246-83df859d849d?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1589758438368-0ad531db3366?q=80&w=600&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1618042164219-62c820f10723?q=80&w=600&auto=format&fit=crop"
  ]
};

function getArticleImage(symbol: string, id: string): string {
  let category = "FINANCE";
  const sym = symbol.toUpperCase();
  
  if (sym === "AAPL") {
    category = "AAPL";
  } else if (sym === "TSLA") {
    category = "TSLA";
  } else if (sym === "NVDA") {
    category = "NVDA";
  } else if (sym === "BTC") {
    category = "CRYPTO_BTC";
  } else if (sym === "ETH") {
    category = "CRYPTO_ETH";
  } else if (["SOL", "XRP", "BNB", "DOGE", "ADA", "LINK", "AVAX", "DOT"].includes(sym)) {
    category = "CRYPTO_GEN";
  } else if (["MSFT", "GOOGL", "AMZN", "META", "AVGO"].includes(sym)) {
    category = "TECH";
  } else if (["LLY", "UNH", "JNJ"].includes(sym)) {
    category = "HEALTHCARE";
  } else if (["COST", "WMT", "HD", "KO", "PEP", "PG"].includes(sym)) {
    category = "RETAIL";
  } else if (["XOM"].includes(sym)) {
    category = "ENERGY";
  } else if (["GLD"].includes(sym)) {
    category = "GOLD";
  }
  
  const list = IMAGES_BY_CATEGORY[category] || IMAGES_BY_CATEGORY["FINANCE"];
  
  let hash = 0;
  const str = id || "";
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const index = Math.abs(hash) % list.length;
  return list[index];
}

function NewsCard({ item }: { item: EvidenceItem }) {
  const arrowStyle = { transform: "rotate(-45deg)", display: "inline-block", marginLeft: "4px" };
  const imageUrl = getArticleImage(item.symbol, item.id);
  
  return (
    <a href={item.url} target="_blank" rel="noreferrer" className="news-doc-card">
      <div className="news-doc-image">
        <img src={imageUrl} alt={item.title} loading="lazy" />
        <span className="news-doc-badge-source">{item.source}</span>
      </div>
      <div className="news-doc-content">
        <div className="news-doc-meta">
          <span className="news-doc-date">{item.date}</span>
          <span className="news-doc-symbol">{item.symbol}</span>
          <span className={`news-doc-sentiment ${item.sentiment}`}>
            {item.sentiment}
          </span>
        </div>
        <h3 className="news-doc-title">{item.title}</h3>
        <p className="news-doc-desc">{item.summary}</p>
        <span className="news-doc-action">
          <span>Read document</span>
          <span style={arrowStyle}>→</span>
        </span>
      </div>
    </a>
  );
}

function NewsPage({
  asset,
  evidenceItems,
  allEvidenceItems,
  universeAssets,
  providerSummaryText,
  onBackToResearch
}: {
  asset: Asset;
  evidenceItems: EvidenceItem[];
  allEvidenceItems: EvidenceItem[];
  universeAssets: Asset[];
  providerSummaryText: string;
  onBackToResearch: () => void;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSymbolFilter, setSelectedSymbolFilter] = useState<string>(asset.symbol);
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>("all");

  const availableSymbols = useMemo(() => {
    const symbols = new Set<string>();
    symbols.add(asset.symbol);
    allEvidenceItems.forEach(item => {
      if (item.symbol) {
        symbols.add(item.symbol);
      }
    });
    return Array.from(symbols).sort();
  }, [allEvidenceItems, asset.symbol]);

  const filteredItems = useMemo(() => {
    const newsOnly = allEvidenceItems.filter((item) => item.kind === "news");
    const baseList = newsOnly.length ? newsOnly : allEvidenceItems;
    
    return baseList.filter((item) => {
      // 1. Asset Type Filter
      if (selectedTypeFilter !== "all") {
        const itemAsset = universeAssets.find(a => a.symbol === item.symbol);
        const itemType = itemAsset ? itemAsset.type : "Stock";
        if (itemType.toLowerCase() !== selectedTypeFilter.toLowerCase()) {
          return false;
        }
      }
      
      // 2. Asset Symbol Filter
      if (selectedSymbolFilter !== "all") {
        if (item.symbol !== selectedSymbolFilter) {
          return false;
        }
      }
      
      // 3. Search Query Filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesTitle = item.title?.toLowerCase().includes(query);
        const matchesSummary = item.summary?.toLowerCase().includes(query);
        const matchesSource = item.source?.toLowerCase().includes(query);
        const matchesSymbol = item.symbol?.toLowerCase().includes(query);
        if (!matchesTitle && !matchesSummary && !matchesSource && !matchesSymbol) {
          return false;
        }
      }
      
      return true;
    });
  }, [allEvidenceItems, selectedSymbolFilter, selectedTypeFilter, searchQuery, universeAssets]);

  return (
    <section className="news-page">
      <section className="news-hero panel">
        <div>
          <p className="eyebrow">All news</p>
          <h2>
            {selectedSymbolFilter === "all" 
              ? "Market Universe" 
              : `${selectedSymbolFilter} · ${universeAssets.find(a => a.symbol === selectedSymbolFilter)?.name ?? "Asset Context"}`}
          </h2>
          <small>{providerSummaryText}</small>
        </div>
        <div className="news-hero-actions">
          <div className="news-count">
            <Newspaper size={17} />
            <span>{filteredItems.length} item{filteredItems.length === 1 ? "" : "s"}</span>
          </div>
          <button type="button" className="ghost-button" onClick={onBackToResearch}>
            <LineChart size={16} />
            Back to chart
          </button>
        </div>
      </section>

      <section className="news-filters-panel panel">
        <div className="news-filter-bar">
          {/* Search Input */}
          <div className="news-search-wrapper">
            <Search size={16} className="search-icon" />
            <input
              type="text"
              placeholder="Search headlines, summaries or symbols..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="news-search-input"
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => setSearchQuery("")}
              >
                Clear
              </button>
            )}
          </div>

          {/* Asset Symbol Select */}
          <div className="news-filter-select-wrapper">
            <label htmlFor="symbol-filter">Asset</label>
            <div className="select-container">
              <select
                id="symbol-filter"
                value={selectedSymbolFilter}
                onChange={(e) => setSelectedSymbolFilter(e.target.value)}
              >
                <option value="all">All Assets</option>
                {availableSymbols.map((sym) => {
                  const symAsset = universeAssets.find(a => a.symbol === sym);
                  const displayName = symAsset ? `${sym} - ${symAsset.name}` : sym;
                  return (
                    <option key={sym} value={sym}>
                      {displayName}
                    </option>
                  );
                })}
              </select>
              <ChevronDown size={14} className="select-chevron" />
            </div>
          </div>

          {/* Asset Type Filter Pills */}
          <div className="news-filter-type-wrapper">
            <span className="filter-label">Asset Type</span>
            <div className="filter-pills">
              <button
                type="button"
                className={`filter-pill ${selectedTypeFilter === "all" ? "active" : ""}`}
                onClick={() => setSelectedTypeFilter("all")}
              >
                All Types
              </button>
              <button
                type="button"
                className={`filter-pill ${selectedTypeFilter === "stock" ? "active" : ""}`}
                onClick={() => setSelectedTypeFilter("stock")}
              >
                Stocks
              </button>
              <button
                type="button"
                className={`filter-pill ${selectedTypeFilter === "etf" ? "active" : ""}`}
                onClick={() => setSelectedTypeFilter("etf")}
              >
                ETFs
              </button>
              <button
                type="button"
                className={`filter-pill ${selectedTypeFilter === "crypto" ? "active" : ""}`}
                onClick={() => setSelectedTypeFilter("crypto")}
              >
                Cryptos
              </button>
            </div>
          </div>
          
          {/* Clear All Button */}
          {(searchQuery || selectedSymbolFilter !== "all" || selectedTypeFilter !== "all") && (
            <button
              type="button"
              className="filter-clear-all-btn"
              onClick={() => {
                setSearchQuery("");
                setSelectedSymbolFilter("all");
                setSelectedTypeFilter("all");
              }}
            >
              Reset
            </button>
          )}
        </div>
      </section>

      <section className="news-list-panel panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">Source feed</p>
            <h2>Latest headlines and research context</h2>
          </div>
          <Newspaper size={21} />
        </div>
        <div className="news-doc-grid">
          {filteredItems.map((item) => (
            <NewsCard item={item} key={item.id} />
          ))}
          {!filteredItems.length && (
            <div className="empty-state">
              No news matches your search or filters. Try clearing them or adjusting your criteria.
            </div>
          )}
        </div>
      </section>
    </section>
  );
}

function EvidenceCard({ item, wide }: { item: EvidenceItem; wide?: boolean }) {
  return (
    <a href={item.url} target="_blank" rel="noreferrer" className={wide ? "evidence-item wide" : "evidence-item"}>
      <span className={`source-icon ${item.kind}`}>
        {item.kind === "news" ? <Newspaper size={16} /> : <FileText size={16} />}
      </span>
      <span>
        <strong>{item.title}</strong>
        <small>{item.date} · {item.source} · {item.sentiment}</small>
        <em>{item.summary}</em>
      </span>
    </a>
  );
}

function AiResearchPage({
  activePaperHtml,
  activePaperId,
  attachedAssets,
  assetUniverse,
  currentPaper,
  folderName,
  folderStatus,
  isSavingPaper,
  message,
  onAttachAsset,
  onConnectFolder,
  onGenerateAndSave,
  onIdeaChange,
  onOpenPaper,
  onRefreshLibrary,
  onRemoveAsset,
  onStrategyChange,
  paperError,
  paperIdea,
  paperStrategy,
  papers,
  settings,
  onSettingsChange,
  onOpenLibrary
}: {
  activePaperHtml: string;
  activePaperId: string | null;
  attachedAssets: Asset[];
  assetUniverse: Asset[];
  currentPaper: ResearchPaperArtifact | null;
  folderName: string;
  folderStatus: ResearchFolderStatus;
  isSavingPaper: boolean;
  message: string;
  onAttachAsset: (asset: Asset) => void;
  onConnectFolder: () => void;
  onGenerateAndSave: () => void;
  onIdeaChange: (value: string) => void;
  onOpenPaper: (paper: ResearchPaperMetadata) => void;
  onRefreshLibrary: () => void;
  onRemoveAsset: (asset: Asset) => void;
  onStrategyChange: (value: ResearchPaperStrategy) => void;
  paperError: string;
  paperIdea: string;
  paperStrategy: ResearchPaperStrategy;
  papers: ResearchPaperMetadata[];
  settings: SettingsState;
  onSettingsChange: (settings: SettingsState) => void;
  onOpenLibrary: () => void;
}) {
  const [assetQuery, setAssetQuery] = useState("");
  const [activeDropdown, setActiveDropdown] = useState<"folder" | "plus" | "model" | "strategy" | "storage" | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [listeningStatus, setListeningStatus] = useState("");

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      const target = event.target as HTMLElement;
      if (!target.closest(".dropdown-container")) {
        setActiveDropdown(null);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!isSavingPaper && paperIdea.trim()) {
        onGenerateAndSave();
      }
    }
  };

  const handleMicClick = () => {
    if (isListening) {
      setIsListening(false);
      setListeningStatus("");
    } else {
      setIsListening(true);
      setListeningStatus("Listening...");
      setTimeout(() => {
        setIsListening(false);
        setListeningStatus("");
        const phrases = [
          "What is the bear case for this stock?",
          "Analyze the main margin drivers and regulatory risks.",
          "Compare this asset to its sector peers.",
          "Evaluate the long term valuation and cash flow metrics."
        ];
        const randomPhrase = phrases[Math.floor(Math.random() * phrases.length)];
        onIdeaChange(paperIdea ? `${paperIdea.trim()} ${randomPhrase}` : randomPhrase);
      }, 2000);
    }
  };

  const folderCopy = researchFolderCopy(folderStatus, folderName);
  const folderReady = folderStatus === "ready";
  const attachedKeySet = useMemo(
    () => new Set(attachedAssets.map((asset) => savedAssetKey(asset))),
    [attachedAssets]
  );
  const attachCandidates = useMemo(() => {
    const candidates = assetQuery.trim()
      ? rankSearchResults(assetUniverse, assetQuery)
      : assetUniverse.filter((asset) => asset.dataStatus !== "catalog" && asset.price > 0);

    return candidates
      .filter((asset) => !attachedKeySet.has(savedAssetKey(asset)))
      .slice(0, assetQuery.trim() ? 7 : 5);
  }, [assetQuery, assetUniverse, attachedKeySet]);
  const strategyOptions: Array<{ value: ResearchPaperStrategy; label: string; icon: React.ReactNode }> = [
    { value: "full-diligence", label: "Diligence", icon: <Brain size={15} /> },
    { value: "long-thesis", label: "Long thesis", icon: <BookOpen size={15} /> },
    { value: "risk-review", label: "Risk", icon: <ShieldAlert size={15} /> },
    { value: "pair-hedge", label: "Hedge", icon: <LineChart size={15} /> }
  ];

  if (!folderReady) {
    return (
      <section className="research-setup-page">
        <div className={`research-folder-gate panel ${folderStatus}`}>
          <FolderOpen size={30} />
          <span>
            <p className="eyebrow">AI research archive</p>
            <h1>{folderCopy.title}</h1>
            <small>{folderCopy.detail}</small>
          </span>
          <button
            className="primary-action"
            disabled={folderStatus === "unsupported" || folderStatus === "checking"}
            onClick={onConnectFolder}
          >
            <FolderPlus size={17} />
            <span>{folderStatus === "permission-needed" ? "Restore folder access" : "Select or create folder"}</span>
          </button>
          {(message || paperError) && (
            <div className={paperError ? "paper-status error" : "paper-status"}>
              {paperError || message}
            </div>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="ai-chat-page">
      <section className="research-chat panel">
        <div className="chat-thread" aria-live="polite">
          <div className="chat-message assistant intro">
            <div>
              <strong>Ready to research.</strong>
              <p>
                Write the theory, question, or asset idea you want investigated. Use @ plus a symbol in the message, or attach assets using the + menu below.
              </p>
              <small>{folderName ? `${folderName} · local paper archive` : "Silk Road Research Papers · local paper archive"}</small>
            </div>
          </div>

          {currentPaper && (
            <div className="chat-message assistant result">
              <span className="chat-avatar">
                <FileText size={17} />
              </span>
              <div>
                <strong>{currentPaper.metadata.title}</strong>
                <p>{currentPaper.metadata.summary}</p>
                <button className="text-button" onClick={onOpenLibrary}>
                  Open library
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Directory Selector above the Composer */}
        <div className="dropdown-container folder-dropdown-wrap">
          <button
            className="folder-dropdown-trigger"
            onClick={(e) => {
              e.stopPropagation();
              setActiveDropdown(activeDropdown === "folder" ? null : "folder");
            }}
          >
            <FolderOpen size={16} />
            <span>{folderName || "Select Folder"}</span>
            <ChevronDown size={14} className={activeDropdown === "folder" ? "rotate" : ""} />
          </button>
          {activeDropdown === "folder" && (
            <div className="dropdown-menu folder-menu">
              {folderName && (
                <div className="menu-item active">
                  <Folder size={14} />
                  <span>{folderName}</span>
                </div>
              )}
              <button
                className="menu-item"
                onClick={() => {
                  onConnectFolder();
                  setActiveDropdown(null);
                }}
              >
                <FolderPlus size={14} />
                <span>{folderName ? "Change folder..." : "Connect folder..."}</span>
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  onRefreshLibrary();
                  setActiveDropdown(null);
                }}
              >
                <RefreshCw size={14} />
                <span>Refresh library</span>
              </button>
            </div>
          )}
        </div>

        {/* New custom rounded composer */}
        <div className="custom-chat-composer">
          <textarea
            className="custom-chat-input"
            value={paperIdea}
            onChange={(event) => onIdeaChange(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask anything, @ to mention, / for actions"
          />

          <div className="composer-actions-row">
            <div className="actions-left-group">
              {/* Plus button + menu */}
              <div className="dropdown-container">
                <button
                  className="plus-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveDropdown(activeDropdown === "plus" ? null : "plus");
                  }}
                  title="Attach assets"
                >
                  <Plus size={18} />
                </button>
                {activeDropdown === "plus" && (
                  <div className="dropdown-menu plus-menu">
                    <div className="plus-menu-search">
                      <Search size={14} />
                      <input
                        type="text"
                        placeholder="Search ticker to attach..."
                        value={assetQuery}
                        onChange={(e) => setAssetQuery(e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                      />
                    </div>
                    {assetQuery.trim() && (
                      <div className="plus-menu-search-results">
                        {attachCandidates.map((asset) => (
                          <button
                            key={savedAssetKey(asset)}
                            className="search-result-row"
                            onClick={() => {
                              onAttachAsset(asset);
                              setAssetQuery("");
                              setActiveDropdown(null);
                            }}
                          >
                            <span><strong>{asset.symbol}</strong> <small>{asset.name}</small></span>
                            <Plus size={12} />
                          </button>
                        ))}
                        {!attachCandidates.length && <div className="no-assets" style={{ padding: "4px 8px" }}>No results found</div>}
                      </div>
                    )}
                    
                    <div className="attached-section-title">Attached Assets</div>
                    <div className="attached-assets-list">
                      {attachedAssets.map((asset) => (
                        <div key={savedAssetKey(asset)} className="attached-asset-item">
                          <span><strong>{asset.symbol}</strong> ({asset.type})</span>
                          <button
                            onClick={() => onRemoveAsset(asset)}
                            title={`Remove ${asset.symbol}`}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                      {!attachedAssets.length && <div className="no-assets" style={{ padding: "4px 8px" }}>No assets attached</div>}
                    </div>
                  </div>
                )}
              </div>

              {/* Model Dropdown */}
              <div className="dropdown-container">
                <button
                  className="custom-dropdown-trigger"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveDropdown(activeDropdown === "model" ? null : "model");
                  }}
                >
                  <span>{settings.selectedModel || "Gemini 3.5 Flash (High)"}</span>
                  <ChevronDown size={14} className={activeDropdown === "model" ? "rotate" : ""} />
                </button>
                {activeDropdown === "model" && (
                  <div className="dropdown-menu">
                    {[
                      "Gemini 3.5 Flash (High)",
                      "Gemini 3.5 Flash",
                      "Gemini 3.5 Pro",
                      "Ollama (Local)",
                      "GPT-4o"
                    ].map((model) => (
                      <button
                        key={model}
                        className={(settings.selectedModel || "Gemini 3.5 Flash (High)") === model ? "menu-item active" : "menu-item"}
                        onClick={() => {
                          let provider: AIProvider = "freeCloud";
                          if (model === "Ollama (Local)") {
                            provider = "ollama";
                          } else if (model === "GPT-4o") {
                            provider = "byoKey";
                          }
                          onSettingsChange({
                            ...settings,
                            selectedModel: model,
                            aiProvider: provider
                          });
                          setActiveDropdown(null);
                        }}
                      >
                        {model}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Strategy Dropdown */}
              <div className="dropdown-container">
                <button
                  className="custom-dropdown-trigger"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveDropdown(activeDropdown === "strategy" ? null : "strategy");
                  }}
                >
                  {paperStrategy === "full-diligence" && <Brain size={14} />}
                  {paperStrategy === "long-thesis" && <BookOpen size={14} />}
                  {paperStrategy === "risk-review" && <ShieldAlert size={14} />}
                  {paperStrategy === "pair-hedge" && <LineChart size={14} />}
                  <span>{strategyLabel(paperStrategy)}</span>
                  <ChevronDown size={14} className={activeDropdown === "strategy" ? "rotate" : ""} />
                </button>
                {activeDropdown === "strategy" && (
                  <div className="dropdown-menu">
                    {strategyOptions.map((option) => (
                      <button
                        key={option.value}
                        className={paperStrategy === option.value ? "menu-item active" : "menu-item"}
                        onClick={() => {
                          onStrategyChange(option.value);
                          setActiveDropdown(null);
                        }}
                      >
                        {option.icon}
                        <span>{option.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Dynamic Inline Status Message */}
            {(isSavingPaper || paperError) && (
              <span className={`composer-status ${paperError ? "error" : ""} ${isSavingPaper ? "saving" : ""}`} style={{ fontSize: "12px", marginLeft: "auto", marginRight: "12px" }}>
                {isSavingPaper ? "Writing paper..." : paperError}
              </span>
            )}

            <div className="actions-right-group">
              {isListening && <span className="listening-indicator" style={{ fontSize: "12px", color: "var(--text-3)" }}>{listeningStatus}</span>}
              <button
                className={`mic-btn ${isListening ? "listening" : ""}`}
                onClick={handleMicClick}
                title="Voice input"
              >
                <Mic size={17} />
              </button>
              <button
                className="send-btn"
                disabled={isSavingPaper || !paperIdea.trim()}
                onClick={onGenerateAndSave}
                title="Generate paper"
              >
                <Sparkles size={16} />
              </button>
            </div>
          </div>
        </div>
      </section>
    </section>
  );
}

function SidebarButton({
  active,
  icon,
  label,
  onClick
}: {
  active?: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button className={active ? "nav-link active" : "nav-link"} onClick={onClick}>
      {icon}
      <span>{label}</span>
    </button>
  );
}

function viewTitle(view: View) {
  if (view === "aiResearch") return "AI research papers";
  if (view === "news") return "News";
  if (view === "portfolio") return "Portfolio profile";
  if (view === "settings") return "Provider settings";
  return "Research workspace";
}

function researchFolderCopy(status: ResearchFolderStatus, folderName: string) {
  if (status === "ready") {
    return {
      title: folderName || "Archive connected",
      detail: "Local read/write access is ready"
    };
  }

  if (status === "permission-needed") {
    return {
      title: "Folder permission needed",
      detail: folderName ? `${folderName} needs access restored` : "Reconnect the archive folder"
    };
  }

  if (status === "unsupported") {
    return {
      title: "Folder access unavailable",
      detail: "Use download fallback in this browser"
    };
  }

  if (status === "checking") {
    return {
      title: "Checking local archive",
      detail: "Looking for a saved folder handle"
    };
  }

  if (status === "error") {
    return {
      title: "Archive needs attention",
      detail: "Select the folder again"
    };
  }

  return {
    title: "No folder selected",
    detail: "Create or select a local research archive"
  };
}

function formatPaperDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(value));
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
  const normalizedNeedle = normalizeSearchToken(needle);
  if (!needle || !normalizedNeedle) return [];

  return assetUniverse
    .map((asset) => {
      const symbol = asset.symbol.toLowerCase();
      const name = asset.name.toLowerCase();
      const sector = asset.sector.toLowerCase();
      const type = asset.type.toLowerCase();
      const exchange = asset.exchange?.toLowerCase() ?? "";
      const normalizedSymbol = normalizeSearchToken(symbol);
      const normalizedName = normalizeSearchToken(name);
      const normalizedSector = normalizeSearchToken(sector);
      const normalizedType = normalizeSearchToken(type);
      const normalizedExchange = normalizeSearchToken(exchange);
      const exactSymbol = normalizedSymbol === normalizedNeedle ? 3000 : 0;
      const startsSymbol = normalizedSymbol.startsWith(normalizedNeedle) ? 2400 : 0;
      const containsSymbol = normalizedSymbol.includes(normalizedNeedle) ? 1900 : 0;
      const fuzzySymbol = isNearSymbolMatch(normalizedSymbol, normalizedNeedle) ? 1700 : 0;
      const exactName = normalizedName === normalizedNeedle ? 1000 : 0;
      const startsName =
        name.startsWith(needle) || normalizedName.startsWith(normalizedNeedle) ? 820 : 0;
      const containsName = normalizedName.includes(normalizedNeedle) ? 520 : 0;
      const typeMatch = normalizedType === normalizedNeedle ? 140 : 0;
      const contextMatch =
        normalizedSector.includes(normalizedNeedle) || normalizedExchange.includes(normalizedNeedle)
          ? 80
          : 0;
      const matched =
        exactSymbol ||
        startsSymbol ||
        containsSymbol ||
        fuzzySymbol ||
        exactName ||
        startsName ||
        containsName ||
        typeMatch ||
        contextMatch;

      if (!matched) {
        return null;
      }

      const priced = asset.dataStatus !== "catalog" && asset.price > 0 ? 160 : 0;
      const live = asset.dataStatus === "live" ? 80 : 0;

      return {
        asset,
        score:
          exactSymbol +
          startsSymbol +
          containsSymbol +
          fuzzySymbol +
          exactName +
          startsName +
          containsName +
          typeMatch +
          contextMatch +
          priced +
          live
      };
    })
    .filter((result): result is { asset: Asset; score: number } => Boolean(result))
    .sort((a, b) => {
      if (a.score !== b.score) return b.score - a.score;
      return a.asset.symbol.localeCompare(b.asset.symbol);
    })
    .map(({ asset }) => asset);
}

function findMentionedAssets(text: string, assetUniverse: Asset[]): Asset[] {
  const symbolMap = new Map(
    assetUniverse.map((asset) => [normalizeSearchToken(asset.symbol), asset])
  );
  const mentions = Array.from(text.matchAll(/@([a-zA-Z0-9][a-zA-Z0-9.-]{0,14})/g));

  return uniqueAssets(
    mentions
      .map((match) => symbolMap.get(normalizeSearchToken(match[1])))
      .filter((asset): asset is Asset => Boolean(asset))
  );
}

function uniqueAssets(assetList: Asset[]): Asset[] {
  const seen = new Set<string>();
  const unique: Asset[] = [];

  assetList.forEach((asset) => {
    const key = savedAssetKey(asset);
    if (seen.has(key)) return;
    seen.add(key);
    unique.push(asset);
  });

  return unique;
}

function normalizeSearchToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function isNearSymbolMatch(symbol: string, query: string): boolean {
  if (query.length < 3 || query.length > 4 || symbol.length > 8) return false;
  if (Math.abs(symbol.length - query.length) > 1) return false;

  return editDistanceAtMostOne(symbol, query);
}

function editDistanceAtMostOne(left: string, right: string): boolean {
  if (left === right) return false;

  let edits = 0;
  let leftIndex = 0;
  let rightIndex = 0;

  while (leftIndex < left.length && rightIndex < right.length) {
    if (left[leftIndex] === right[rightIndex]) {
      leftIndex += 1;
      rightIndex += 1;
      continue;
    }

    edits += 1;
    if (edits > 1) return false;

    if (left.length > right.length) {
      leftIndex += 1;
    } else if (right.length > left.length) {
      rightIndex += 1;
    } else {
      leftIndex += 1;
      rightIndex += 1;
    }
  }

  return edits + left.length - leftIndex + right.length - rightIndex <= 1;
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

function TradingPage({
  connectedBroker,
  onConnectBroker,
  onDisconnectBroker,
  universeAssets,
  selectedAsset,
  holdings,
  trades,
  brokerBalance,
  setBrokerBalance,
  setHoldings,
  setTrades,
  onOpenModal
}: {
  connectedBroker: string | null;
  onConnectBroker: (brokerName: string) => void;
  onDisconnectBroker: () => void;
  universeAssets: Asset[];
  selectedAsset: Asset;
  holdings: Holding[];
  trades: Trade[];
  brokerBalance: number;
  setBrokerBalance: (bal: number) => void;
  setHoldings: React.Dispatch<React.SetStateAction<Holding[]>>;
  setTrades: React.Dispatch<React.SetStateAction<Trade[]>>;
  onOpenModal: (brokerName: string) => void;
}) {
  const [selectedSymbol, setSelectedSymbol] = useState(selectedAsset.symbol);
  const [orderSide, setOrderSide] = useState<"Buy" | "Sell">("Buy");
  const [orderType, setOrderType] = useState<"Market" | "Limit">("Market");
  const [orderQty, setOrderQty] = useState("10");
  const [limitPrice, setLimitPrice] = useState(selectedAsset.price.toFixed(2));
  const [tradeMessage, setTradeMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Update limit price when symbol changes
  useEffect(() => {
    const asset = universeAssets.find((a) => a.symbol === selectedSymbol);
    if (asset) {
      setLimitPrice(asset.price.toFixed(2));
    }
  }, [selectedSymbol, universeAssets]);

  const activeAsset = useMemo(() => {
    return universeAssets.find((a) => a.symbol === selectedSymbol) ?? selectedAsset;
  }, [selectedSymbol, universeAssets, selectedAsset]);

  const handlePlaceOrder = () => {
    const qty = parseFloat(orderQty);
    if (isNaN(qty) || qty <= 0) {
      setTradeMessage({ text: "Please enter a valid quantity", type: "error" });
      return;
    }

    const price = orderType === "Limit" ? parseFloat(limitPrice) : activeAsset.price;
    if (isNaN(price) || price <= 0) {
      setTradeMessage({ text: "Please enter a valid price", type: "error" });
      return;
    }

    const cost = qty * price;

    if (orderSide === "Buy") {
      // Check buying power if Paper Trading
      if (connectedBroker === "Paper Trading" && cost > brokerBalance) {
        setTradeMessage({
          text: `Insufficient buying power! Cost: ${currency(cost)}, Balance: ${currency(brokerBalance)}`,
          type: "error"
        });
        return;
      }

      // Deduct balance if Paper Trading
      if (connectedBroker === "Paper Trading") {
        setBrokerBalance(brokerBalance - cost);
      }

      // Add or update holding
      setHoldings((prev) => {
        const existing = prev.find((h) => h.symbol === selectedSymbol);
        if (existing) {
          const newShares = existing.shares + qty;
          const newCost = (existing.shares * existing.averageCost + cost) / newShares;
          return prev.map((h) =>
            h.symbol === selectedSymbol ? { ...h, shares: newShares, averageCost: parseFloat(newCost.toFixed(2)) } : h
          );
        } else {
          return [
            ...prev,
            {
              id: `h-${Date.now()}`,
              symbol: selectedSymbol,
              shares: qty,
              averageCost: parseFloat(price.toFixed(2)),
              broker: connectedBroker ?? "Paper Trading"
            }
          ];
        }
      });
    } else {
      // Sell order: check if we have enough shares
      const holding = holdings.find((h) => h.symbol === selectedSymbol);
      if (!holding || holding.shares < qty) {
        setTradeMessage({
          text: `Insufficient shares! You own ${holding?.shares ?? 0} shares of ${selectedSymbol}.`,
          type: "error"
        });
        return;
      }

      // Add to balance if Paper Trading
      if (connectedBroker === "Paper Trading") {
        setBrokerBalance(brokerBalance + cost);
      }

      // Update or remove holding
      setHoldings((prev) => {
        return prev
          .map((h) => {
            if (h.symbol === selectedSymbol) {
              return { ...h, shares: h.shares - qty };
            }
            return h;
          })
          .filter((h) => h.shares > 0);
      });
    }

    // Add transaction to trade log
    const newTrade: Trade = {
      id: `t-${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      symbol: selectedSymbol,
      side: orderSide,
      shares: qty,
      price: price,
      broker: connectedBroker ?? "Paper Trading"
    };

    setTrades((prev) => [newTrade, ...prev]);

    setTradeMessage({
      text: `Successfully executed ${orderSide} order for ${qty} shares of ${selectedSymbol} at ${preciseCurrency(price)}!`,
      type: "success"
    });

    // Reset quantity
    setOrderQty("10");
  };

  const BROKERS = [
    {
      name: "Paper Trading",
      description: "Built-in account simulator with $100k buying power",
      color: "#1f6fff",
      icon: (
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <path d="M6 15l4-4 4 3 5-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    },
    {
      name: "Alpaca",
      description: "Commission-free algorithmic and manual trading",
      color: "#f6c94c",
      icon: (
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
          <path d="M12 4.5l-4.5 4.5h9L12 4.5zM6 11l-3 4.5h18L18 11H6zm1.5 6H16.5l-2.25 4.5h-4.5L7.5 17z" />
        </svg>
      )
    },
    {
      name: "Interactive Brokers",
      description: "Global access to equities, options, and futures",
      color: "#ff5965",
      icon: (
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
          <circle cx="12" cy="12" r="11" fill="#ff5965" />
          <text x="12" y="16.5" fontSize="12" fontWeight="900" fontFamily="system-ui, sans-serif" fill="#fff" textAnchor="middle">iB</text>
        </svg>
      )
    },
    {
      name: "Robinhood",
      description: "Commission-free stock, option, and crypto trading",
      color: "#58d88b",
      icon: (
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
          <path d="M18.8 4.2c-1.3-.2-3.1.2-4.9 1.1C11 6.7 8.3 9.7 6.4 12.8c-1 1.7-1.8 3.5-2.2 5.1-.2.8.2 1.4.9 1.4h.8c1.3 0 2.6-.5 3.7-1.3 2.7-1.9 4.9-4.8 6.5-7.8 1.4-2.7 2.4-5.3 2.7-6z" />
        </svg>
      )
    },
    {
      name: "Webull",
      description: "Advanced charting and zero-commission orders",
      color: "#00b4d8",
      icon: (
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
          <path d="M12 3C7 3 3 7 3 12c0 3 1.5 5.7 3.8 7.3l1.8-1.8C6.9 16.3 6 14.3 6 12c0-3.3 2.7-6 6-6s6 2.7 6 6c0 2.3-.9 4.3-2.4 5.5l1.8 1.8C19.5 17.7 21 15 21 12c0-5-4-9-9-9z" />
          <path d="M12 9c-1.7 0-3 1.3-3 3 0 .8.3 1.5.8 2l-1.4 1.4C7.5 14.4 7 13.3 7 12c0-2.8 2.2-5 5-5s5 2.2 5 5c0 1.3-.5 2.4-1.4 3.4l-1.4-1.4c.5-.5.8-1.2.8-2 0-1.7-1.3-3-3-3z" />
        </svg>
      )
    },
    {
      name: "TradeStation",
      description: "High-performance platform for active traders",
      color: "#9d4edd",
      icon: (
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
          <circle cx="12" cy="12" r="11" fill="#9d4edd" />
          <path d="M6 7l6-4 6 4v10l-6 4-6-4V7z" fill="none" stroke="#fff" strokeWidth="1.5" />
          <path d="M9 10l3-2 3 2v4l-3 2-3-2v-4z" fill="#fff" />
        </svg>
      )
    },
    {
      name: "OANDA",
      description: "Institutional-grade forex and CFD trading execution",
      color: "#f77f00",
      icon: (
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
          <circle cx="12" cy="12" r="11" fill="#f77f00" />
          <path d="M12 4a8 8 0 0 0-8 8c0 2.2.9 4.2 2.3 5.7L17.7 6.3A7.9 7.9 0 0 0 12 4z" fill="#fff" opacity="0.3" />
          <path d="M12 20a8 8 0 0 0 8-8c0-2.2-.9-4.2-2.3-5.7L6.3 17.7A7.9 7.9 0 0 0 12 20z" fill="#fff" />
        </svg>
      )
    },
    {
      name: "Tradier",
      description: "Customized brokerage API for options & equities",
      color: "#4cc9f0",
      icon: (
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
          <path d="M12 10.5c-.3-2.5-2.5-4.5-5-4.5-2.2 0-4 1.8-4 4 0 3 3 5 5 7.5l4-7z" />
          <path d="M12 10.5c.3-2.5 2.5-4.5 5-4.5 2.2 0 4 1.8 4 4 0 3-3 5-5 7.5l-4-7z" opacity="0.85" />
          <rect x="11.5" y="6" width="1" height="11" rx="0.5" fill="#333" opacity="0.5" />
        </svg>
      )
    }
  ];

  return (
    <div className="trading-page-container">
      {/* Trading Header */}
      <section className="news-hero panel">
        <div>
          <p className="eyebrow">Trading Desk</p>
          <h2>Broker Connections & Execution</h2>
          <small>
            {connectedBroker
              ? `Status: Connected to ${connectedBroker} · Buying Power: ${currency(brokerBalance)}`
              : "Status: Disconnected (Connect a broker below to start trading)"}
          </small>
        </div>
        <div className="news-hero-actions">
          {connectedBroker && (
            <div className="connection-status-pill connected">
              <span className="pulse-dot" />
              <span>{connectedBroker} Active</span>
            </div>
          )}
        </div>
      </section>

      {/* Main Grid: Split view if connected, otherwise just show broker options */}
      <div className="trading-main-layout">
        {connectedBroker ? (
          <div className="trading-connected-grid">
            {/* Order Ticket Card */}
            <section className="order-ticket-panel panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">Execution Ticket</p>
                  <h2>Create Order ({connectedBroker})</h2>
                </div>
                <LineChart size={20} />
              </div>

              {tradeMessage && (
                <div className={`trade-message-banner ${tradeMessage.type}`}>
                  <span>{tradeMessage.text}</span>
                  <button type="button" className="close-msg" onClick={() => setTradeMessage(null)}>
                    <X size={14} />
                  </button>
                </div>
              )}

              <div className="order-ticket-body">
                {/* Buy/Sell Side Toggle */}
                <div className="order-side-selector">
                  <button
                    type="button"
                    className={`side-btn buy ${orderSide === "Buy" ? "active" : ""}`}
                    onClick={() => setOrderSide("Buy")}
                  >
                    Buy
                  </button>
                  <button
                    type="button"
                    className={`side-btn sell ${orderSide === "Sell" ? "active" : ""}`}
                    onClick={() => setOrderSide("Sell")}
                  >
                    Sell
                  </button>
                </div>

                {/* Ticker Symbol Select */}
                <div className="form-group-ticket">
                  <label>Ticker Symbol</label>
                  <select value={selectedSymbol} onChange={(e) => setSelectedSymbol(e.target.value)}>
                    {universeAssets.map((asset) => (
                      <option key={asset.symbol} value={asset.symbol}>
                        {asset.symbol} · {asset.name} (${asset.price.toFixed(2)})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Order Type Toggle */}
                <div className="form-group-ticket">
                  <label>Order Type</label>
                  <div className="ticket-type-control">
                    <button
                      type="button"
                      className={orderType === "Market" ? "active" : ""}
                      onClick={() => setOrderType("Market")}
                    >
                      Market
                    </button>
                    <button
                      type="button"
                      className={orderType === "Limit" ? "active" : ""}
                      onClick={() => setOrderType("Limit")}
                    >
                      Limit
                    </button>
                  </div>
                </div>

                {/* Grid for Quantity and Price */}
                <div className="ticket-inputs-row">
                  <div className="form-group-ticket">
                    <label>Quantity</label>
                    <input
                      type="number"
                      value={orderQty}
                      onChange={(e) => setOrderQty(e.target.value)}
                      min="1"
                    />
                  </div>
                  {orderType === "Limit" && (
                    <div className="form-group-ticket">
                      <label>Limit Price</label>
                      <input
                        type="number"
                        step="0.01"
                        value={limitPrice}
                        onChange={(e) => setLimitPrice(e.target.value)}
                      />
                    </div>
                  )}
                </div>

                {/* Cost Estimate */}
                <div className="order-cost-estimate">
                  <div className="estimate-line">
                    <span>Current Price:</span>
                    <strong>{preciseCurrency(activeAsset.price)}</strong>
                  </div>
                  <div className="estimate-line total">
                    <span>Estimated Total:</span>
                    <strong>
                      {preciseCurrency(parseFloat(orderQty || "0") * (orderType === "Limit" ? parseFloat(limitPrice || "0") : activeAsset.price))}
                    </strong>
                  </div>
                </div>

                {/* Submit button */}
                <button
                  type="button"
                  className={`btn-place-order ${orderSide.toLowerCase()}`}
                  onClick={handlePlaceOrder}
                >
                  Place {orderSide} Order
                </button>
              </div>
            </section>

            {/* Connected Portfolio Info */}
            <section className="account-details-panel panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">Linked Account</p>
                  <h2>Balance & Position Overview</h2>
                </div>
                <Gauge size={20} />
              </div>
              <div className="account-details-body">
                <div className="account-metrics-grid">
                  <div className="account-metric-item">
                    <span>Buying Power</span>
                    <strong>{currency(brokerBalance)}</strong>
                  </div>
                  <div className="account-metric-item">
                    <span>Connected Broker</span>
                    <strong style={{ fontSize: "18px" }}>{connectedBroker}</strong>
                  </div>
                </div>

                <h3 className="sub-title">Broker Positions</h3>
                <div className="position-list-simple">
                  {holdings
                    .filter((h) => h.broker === connectedBroker)
                    .map((h) => {
                      const asset = universeAssets.find((a) => a.symbol === h.symbol);
                      const currentVal = h.shares * (asset?.price ?? h.averageCost);
                      return (
                        <div key={h.symbol} className="position-row-simple">
                          <div>
                            <strong>{h.symbol}</strong>
                            <small>{h.shares} shares</small>
                          </div>
                          <div>
                            <strong>{currency(currentVal)}</strong>
                          </div>
                        </div>
                      );
                    })}
                  {holdings.filter((h) => h.broker === connectedBroker).length === 0 && (
                    <p className="muted-center" style={{ padding: "20px 0" }}>No active positions under this broker.</p>
                  )}
                </div>

                <button type="button" className="btn-disconnect-broker" onClick={onDisconnectBroker}>
                  Disconnect {connectedBroker}
                </button>
              </div>
            </section>
          </div>
        ) : null}

        {/* Broker Connection grid - always show, but highlight active or allow connecting others */}
        <section className="broker-menu-panel panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">All trading integrations</p>
              <h2>Select a broker to link account</h2>
            </div>
            <PlugZap size={22} />
          </div>
          <div className="broker-cards-grid">
            {BROKERS.map((broker) => {
              const isActive = connectedBroker === broker.name;
              return (
                <div key={broker.name} className={`broker-grid-card ${isActive ? "active" : ""}`}>
                  <div className="broker-card-emblem" style={{ background: `${broker.color}12`, color: broker.color }}>
                    {broker.icon}
                  </div>
                  <h3>{broker.name}</h3>
                  <p>{broker.description}</p>
                  {isActive ? (
                    <button type="button" className="btn-broker-action active" onClick={onDisconnectBroker}>
                      Disconnect
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-broker-action"
                      onClick={() => {
                        if (broker.name === "Paper Trading") {
                          onConnectBroker("Paper Trading");
                        } else {
                          onOpenModal(broker.name);
                        }
                      }}
                    >
                      Connect
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

export default App;
