import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  Brain,
  CandlestickChart,
  Grid2x2,
  History,
  LayoutDashboard,
  Menu,
  Newspaper,
  Settings,
  ShieldCheck,
  Terminal,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AgentReport,
  ChartPayload,
  DiagnosticsSnapshot,
  FullAnalysisResponse,
  GexProfile,
  MarketQuote,
  MasterAIAnalysis,
  PortfolioSnapshot,
  Timeframe,
} from './types/trading';
import { formatPrice } from './lib/formatters';
import { OverviewView } from './components/views/OverviewView';
import { LiveMarketsView } from './components/views/LiveMarketsView';
import { AdvancedChartsView } from './components/views/AdvancedChartsView';
import { AgentsView } from './components/views/AgentsView';
import { MasterAIView } from './components/views/MasterAIView';
import { GexHeatmapView } from './components/views/GexHeatmapView';
import { PaperTradingView } from './components/views/PaperTradingView';
import { RiskManagementView } from './components/views/RiskManagementView';
import { TradeHistoryView } from './components/views/TradeHistoryView';
import { NewsSentimentView } from './components/views/NewsSentimentView';
import { SettingsHealthView } from './components/views/SettingsHealthView';
import { DiagnosticsView } from './components/views/DiagnosticsView';

type NavTab =
  | 'overview'
  | 'markets'
  | 'charts'
  | 'agents'
  | 'master-ai'
  | 'gex'
  | 'paper'
  | 'risk'
  | 'history'
  | 'news'
  | 'settings'
  | 'diagnostics';

const NAV_GROUPS: {
  group: string;
  items: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[];
}[] = [
  {
    group: 'Markets & Charting',
    items: [
      { id: 'overview', label: 'Overview Dashboard', icon: LayoutDashboard },
      { id: 'markets', label: 'Live Markets', icon: BarChart3 },
      { id: 'charts', label: 'Advanced Charts', icon: CandlestickChart },
    ],
  },
  {
    group: 'AI Intelligence',
    items: [
      { id: 'agents', label: 'AI Eight Agents', icon: Bot },
      { id: 'master-ai', label: 'Master AI Analysis', icon: Brain },
      { id: 'gex', label: 'GEX Heatmap', icon: Grid2x2 },
      { id: 'news', label: 'News & Sentiment', icon: Newspaper },
    ],
  },
  {
    group: 'Simulated Execution',
    items: [
      { id: 'paper', label: 'Paper Trading', icon: Wallet },
      { id: 'risk', label: 'Risk Management', icon: ShieldCheck },
      { id: 'history', label: 'Trade History', icon: History },
    ],
  },
  {
    group: 'Infrastructure',
    items: [
      { id: 'settings', label: 'Settings & API Health', icon: Settings },
      { id: 'diagnostics', label: 'System Diagnostics', icon: Terminal },
    ],
  },
];

const TAB_TITLES: Record<NavTab, string> = {
  overview: 'Overview Dashboard',
  markets: 'Live Markets',
  charts: 'Advanced Charts',
  agents: 'AI Eight Agents',
  'master-ai': 'Master AI Analysis',
  gex: 'GEX Heatmap',
  paper: 'Paper Trading',
  risk: 'Risk Management',
  history: 'Trade History',
  news: 'News & Market Sentiment',
  settings: 'Settings & API Health',
  diagnostics: 'System Diagnostics',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [activeSymbol, setActiveSymbol] = useState('BTC/USD');
  const [timeframe, setTimeframe] = useState<Timeframe>('1h');

  const [quotes, setQuotes] = useState<MarketQuote[]>([]);
  const [portfolio, setPortfolio] = useState<PortfolioSnapshot | null>(null);
  const [chart, setChart] = useState<ChartPayload | null>(null);
  const [agents, setAgents] = useState<AgentReport[]>([]);
  const [masterAnalysis, setMasterAnalysis] = useState<MasterAIAnalysis | null>(null);
  const [stagedAnalysis, setStagedAnalysis] = useState<MasterAIAnalysis | null>(null);
  const [gex, setGex] = useState<GexProfile | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsSnapshot | null>(null);

  const [isRefreshingMarkets, setIsRefreshingMarkets] = useState(false);
  const [isLoadingChart, setIsLoadingChart] = useState(false);
  const [isLoadingAgents, setIsLoadingAgents] = useState(false);
  const [isAnalyzingMaster, setIsAnalyzingMaster] = useState(false);
  const [isLoadingGex, setIsLoadingGex] = useState(false);

  const [streamStatus, setStreamStatus] = useState<'CONNECTED' | 'RECONNECTING' | 'DISCONNECTED'>('RECONNECTING');
  const [lastTickAt, setLastTickAt] = useState<string | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const activeQuote = useMemo(
    () => quotes.find((q) => q.symbol === activeSymbol) ?? quotes[0] ?? null,
    [quotes, activeSymbol],
  );

  // Initial HTTP Hydration
  const fetchInitialState = useCallback(async () => {
    try {
      const [mktRes, portRes, diagRes] = await Promise.all([
        fetch('/api/markets'),
        fetch('/api/paper/portfolio'),
        fetch('/api/diagnostics'),
      ]);
      if (mktRes.ok) {
        const m = await mktRes.json();
        setQuotes(m.quotes ?? []);
        setLastTickAt(m.serverTime ?? new Date().toISOString());
      }
      if (portRes.ok) setPortfolio(await portRes.json());
      if (diagRes.ok) setDiagnostics(await diagRes.json());
    } catch {
      // SSE reconnect handles retries
    }
  }, []);

  useEffect(() => {
    fetchInitialState();
  }, [fetchInitialState]);

  // Live SSE stream with auto-reconnect
  useEffect(() => {
    let es: EventSource | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      es = new EventSource('/api/markets/stream');
      es.onopen = () => {
        if (!disposed) setStreamStatus('CONNECTED');
      };
      es.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (Array.isArray(data.quotes)) setQuotes(data.quotes);
          if (data.portfolio) setPortfolio(data.portfolio);
          if (data.serverTime) setLastTickAt(data.serverTime);
          setStreamStatus('CONNECTED');
        } catch {
          // Ignore malformed chunk
        }
      };
      es.onerror = () => {
        es?.close();
        if (disposed) return;
        setStreamStatus('RECONNECTING');
        reconnectTimerRef.current = window.setTimeout(connect, 4000);
      };
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      es?.close();
    };
  }, []);

  // Load Chart Data
  const loadChart = useCallback(async (sym = activeSymbol, tf = timeframe) => {
    setIsLoadingChart(true);
    try {
      const res = await fetch(`/api/chart?symbol=${encodeURIComponent(sym)}&timeframe=${encodeURIComponent(tf)}`);
      if (res.ok) setChart(await res.json());
    } finally {
      setIsLoadingChart(false);
    }
  }, [activeSymbol, timeframe]);

  // Load 8 Agents Quantitative Scan
  const loadAgents = useCallback(async (sym = activeSymbol, tf = timeframe) => {
    setIsLoadingAgents(true);
    try {
      const res = await fetch(`/api/ai/agents?symbol=${encodeURIComponent(sym)}&timeframe=${encodeURIComponent(tf)}`);
      if (res.ok) {
        const json = await res.json();
        setAgents(json.agents ?? []);
      }
    } finally {
      setIsLoadingAgents(false);
    }
  }, [activeSymbol, timeframe]);

  // Load GEX Surface
  const loadGex = useCallback(async (sym = activeSymbol) => {
    setIsLoadingGex(true);
    try {
      const res = await fetch(`/api/gex?symbol=${encodeURIComponent(sym)}`);
      if (res.ok) setGex(await res.json());
    } finally {
      setIsLoadingGex(false);
    }
  }, [activeSymbol]);

  const refreshDiagnostics = useCallback(async () => {
    const res = await fetch('/api/diagnostics');
    if (res.ok) setDiagnostics(await res.json());
  }, []);

  // Sync contextual views when tab / symbol / timeframe changes
  useEffect(() => {
    if (activeTab === 'charts') loadChart();
    if (activeTab === 'agents') loadAgents();
    if (activeTab === 'gex') loadGex();
    if (activeTab === 'settings' || activeTab === 'diagnostics') refreshDiagnostics();
  }, [activeTab, activeSymbol, timeframe, loadChart, loadAgents, loadGex, refreshDiagnostics]);

  // Run Central Master AI (8 Agents + Server-Side Gemini Synthesis)
  const handleRunMasterAI = async () => {
    setIsAnalyzingMaster(true);
    setActiveTab('master-ai');
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: activeSymbol, timeframe }),
      });
      if (res.ok) {
        const data = (await res.json()) as FullAnalysisResponse;
        setAgents(data.agents ?? []);
        setMasterAnalysis(data.master);
      }
    } finally {
      setIsAnalyzingMaster(false);
      refreshDiagnostics();
    }
  };

  const handleForceRefreshMarkets = async () => {
    setIsRefreshingMarkets(true);
    try {
      const res = await fetch('/api/markets?force=true');
      if (res.ok) {
        const m = await res.json();
        setQuotes(m.quotes ?? []);
        setLastTickAt(m.serverTime ?? new Date().toISOString());
      }
    } finally {
      setIsRefreshingMarkets(false);
    }
  };

  const handleStageOrderFromMaster = (analysis: MasterAIAnalysis) => {
    setActiveSymbol(analysis.symbol);
    setStagedAnalysis(analysis);
    setActiveTab('paper');
  };

  const navigateTo = (tab: string) => {
    setActiveTab(tab as NavTab);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B1019] border-r border-slate-800/90">
      {/* Brand Lockup */}
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-800/90 shrink-0">
        <div className="flex items-center gap-2.5">
          <Activity className="w-5 h-5 text-blue-500 shrink-0" />
          <span className="font-display font-bold text-sm tracking-tight text-slate-100 whitespace-nowrap">
            TRADING JARVIS AI
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-slate-100"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((section) => (
          <div key={section.group}>
            <div className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-500">{section.group}</div>
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-slate-800/90 text-slate-100'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-400' : 'text-slate-500'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Quiet Account Footnote */}
      <div className="px-4 py-3 border-t border-slate-800/90 text-[11px] text-slate-500 shrink-0">
        <div className="flex items-center justify-between font-mono tabular-nums text-slate-300">
          <span>Paper Equity</span>
          <span>${(portfolio?.totalEquity ?? 10000).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
        </div>
        <div className="mt-1 text-slate-500">Simulated paper trading only</div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#090D14] text-slate-100 flex">
      {/* Desktop Permanent Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 fixed inset-y-0 left-0 z-30">{sidebarContent}</aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-64 max-w-[82vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        {/* Clean 3-Zone Institutional Top Bar */}
        <header className="sticky top-0 z-20 h-14 bg-[#0B1019]/95 backdrop-blur border-b border-slate-800/90 px-4 lg:px-6 flex items-center justify-between gap-4">
          {/* Zone 1: Menu + Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-1 text-slate-400 hover:text-slate-100 rounded-md"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-display font-semibold text-slate-100 truncate">
                {TAB_TITLES[activeTab]}
              </span>
              {activeQuote && (
                <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                  <span aria-hidden="true">/</span>
                  <span className="text-slate-200">{activeQuote.symbol}</span>
                  <span>{formatPrice(activeQuote.price, activeQuote.decimals)}</span>
                  <span className={activeQuote.changePercent >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                    {activeQuote.changePercent >= 0 ? '+' : ''}
                    {activeQuote.changePercent.toFixed(2)}%
                  </span>
                </span>
              )}
            </div>
          </div>

          {/* Zone 2: Active Symbol Selector */}
          <div className="hidden md:flex items-center gap-2">
            <select
              aria-label="Select active market symbol"
              value={activeSymbol}
              onChange={(e) => setActiveSymbol(e.target.value)}
              className="px-3 py-1.5 text-xs font-mono bg-[#090D14] border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-blue-500"
            >
              {quotes.map((q) => (
                <option key={q.symbol} value={q.symbol}>
                  {q.symbol} · {q.category} ({q.dataMode})
                </option>
              ))}
            </select>
          </div>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleRunMasterAI}
              disabled={isAnalyzingMaster}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Brain className="w-3.5 h-3.5" />
              <span>{isAnalyzingMaster ? 'Analyzing...' : 'Run Master AI'}</span>
            </button>
          </div>
        </header>

        {/* Active Viewport Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              quotes={quotes}
              portfolio={portfolio}
              masterAnalysis={masterAnalysis}
              activeSymbol={activeSymbol}
              onSelectSymbol={setActiveSymbol}
              onNavigate={navigateTo}
              onRunMasterAI={handleRunMasterAI}
              isAnalyzing={isAnalyzingMaster}
            />
          )}

          {activeTab === 'markets' && (
            <LiveMarketsView
              quotes={quotes}
              activeSymbol={activeSymbol}
              onSelectSymbol={setActiveSymbol}
              onNavigate={navigateTo}
              onForceRefresh={handleForceRefreshMarkets}
              isRefreshing={isRefreshingMarkets}
            />
          )}

          {activeTab === 'charts' && (
            <AdvancedChartsView
              chart={chart}
              timeframe={timeframe}
              onChangeTimeframe={setTimeframe}
              onReloadChart={() => loadChart()}
              isLoading={isLoadingChart}
              masterAnalysis={masterAnalysis}
              openPositions={portfolio?.positions ?? []}
            />
          )}

          {activeTab === 'agents' && (
            <AgentsView
              symbol={activeSymbol}
              timeframe={timeframe}
              quote={activeQuote}
              agents={agents}
              isLoading={isLoadingAgents}
              onRefreshAgents={() => loadAgents()}
              onRunMasterAI={handleRunMasterAI}
              isAnalyzingMaster={isAnalyzingMaster}
            />
          )}

          {activeTab === 'master-ai' && (
            <MasterAIView
              symbol={activeSymbol}
              timeframe={timeframe}
              decimals={activeQuote?.decimals ?? 2}
              analysis={masterAnalysis}
              isAnalyzing={isAnalyzingMaster}
              onRunAnalysis={handleRunMasterAI}
              onStageOrder={handleStageOrderFromMaster}
            />
          )}

          {activeTab === 'gex' && (
            <GexHeatmapView
              gex={gex}
              decimals={activeQuote?.decimals ?? 2}
              isLoading={isLoadingGex}
              onRefresh={() => loadGex()}
            />
          )}

          {activeTab === 'paper' && (
            <PaperTradingView
              quotes={quotes}
              activeSymbol={activeSymbol}
              onSelectSymbol={setActiveSymbol}
              portfolio={portfolio}
              stagedAnalysis={stagedAnalysis}
              onClearStaged={() => setStagedAnalysis(null)}
              onPortfolioUpdated={setPortfolio}
            />
          )}

          {activeTab === 'risk' && (
            <RiskManagementView
              portfolio={portfolio}
              activeQuote={activeQuote}
              onPortfolioUpdated={setPortfolio}
            />
          )}

          {activeTab === 'history' && (
            <TradeHistoryView portfolio={portfolio} onPortfolioUpdated={setPortfolio} />
          )}

          {activeTab === 'news' && <NewsSentimentView />}

          {activeTab === 'settings' && (
            <SettingsHealthView
              diagnostics={diagnostics}
              streamStatus={streamStatus}
              lastTickAt={lastTickAt}
              onRefreshDiagnostics={refreshDiagnostics}
              onPortfolioRestored={setPortfolio}
            />
          )}

          {activeTab === 'diagnostics' && (
            <DiagnosticsView diagnostics={diagnostics} onRefresh={refreshDiagnostics} />
          )}
        </main>
      </div>
    </div>
  );
}
