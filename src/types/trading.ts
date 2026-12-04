export type MarketCategory = 'CRYPTO' | 'FOREX' | 'GOLD' | 'STOCKS';

export type Timeframe = '1m' | '5m' | '15m' | '1h' | '4h' | '1D';

export type DataMode = 'LIVE' | 'DEMO';

export type DataFreshness = 'FRESH' | 'AGING' | 'STALE';

export type AgentStance = 'BULLISH' | 'BEARISH' | 'NEUTRAL' | 'WAIT';

export type AgentOperationalStatus = 'CONNECTED' | 'WORKING' | 'FAILED' | 'NOT_CONFIGURED';

export type TradeDecision = 'BUY' | 'SELL' | 'NO TRADE';

export interface AssetDefinition {
  symbol: string;
  name: string;
  category: MarketCategory;
  exchange: string;
  decimals: number;
  baseCurrency: string;
  quoteCurrency: string;
  demoAnchorPrice: number;
  demoVolatility: number;
  binanceSymbol?: string;
  deltaSymbol?: string;
  coindcxMarket?: string;
  twelveDataSymbol?: string;
  yahooSymbol?: string;
  coingeckoId?: string;
  forexBase?: string;
  forexQuote?: string;
  hasOptionsMarket: boolean;
}

export interface MarketQuote {
  symbol: string;
  name: string;
  category: MarketCategory;
  exchange: string;
  price: number;
  bid: number;
  ask: number;
  change: number;
  changePercent: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  decimals: number;
  dataMode: DataMode;
  provider: string;
  lastUpdated: string;
  freshness: DataFreshness;
  validated: boolean;
}

export interface OHLCVCandle {
  time: number; // Unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SupportResistanceZone {
  type: 'SUPPORT' | 'RESISTANCE' | 'DEMAND' | 'SUPPLY';
  priceLow: number;
  priceHigh: number;
  midPrice: number;
  strength: number; // 1-100
  touches: number;
}

export interface SmartMoneyEvent {
  type: 'BOS' | 'CHoCH' | 'FVG' | 'ORDER_BLOCK' | 'LIQUIDITY_SWEEP';
  direction: 'BULLISH' | 'BEARISH';
  price: number;
  priceTop?: number;
  priceBottom?: number;
  time: number;
  label: string;
}

export interface OrderFlowLevel {
  price: number;
  bidVolume: number;
  askVolume: number;
  imbalance: number; // -1 to 1
  intensity: number; // 0 to 1
}

export interface IndicatorSeries {
  ema20: (number | null)[];
  ema50: (number | null)[];
  sma200: (number | null)[];
  vwap: (number | null)[];
  rsi14: (number | null)[];
  macdLine: (number | null)[];
  macdSignal: (number | null)[];
  macdHistogram: (number | null)[];
  atr14: (number | null)[];
  bbUpper: (number | null)[];
  bbLower: (number | null)[];
}

export interface ChartPayload {
  symbol: string;
  timeframe: Timeframe;
  quote: MarketQuote;
  candles: OHLCVCandle[];
  indicators: IndicatorSeries;
  zones: SupportResistanceZone[];
  smartMoney: SmartMoneyEvent[];
  orderFlow: OrderFlowLevel[];
  dataMode: DataMode;
  provider: string;
  lastUpdated: string;
}

export interface GexStrikeRow {
  strike: number;
  callGamma: number;
  putGamma: number;
  netGex: number; // in $M notional
  deltaExposure: number; // in $M notional
  callOI: number;
  putOI: number;
}

export interface GexHeatmapCell {
  expiry: string;
  strike: number;
  netGex: number;
  intensity: number; // -1 to 1
}

export interface GexProfile {
  symbol: string;
  spotPrice: number;
  dataMode: 'LIVE_OPTIONS' | 'MODELLED';
  sourceNote: string;
  netTotalGex: number;
  netDeltaExposure: number;
  gammaFlipLevel: number;
  callWall: number;
  putWall: number;
  regime: 'POSITIVE_GAMMA' | 'NEGATIVE_GAMMA' | 'TRANSITION';
  regimeSummary: string;
  strikes: GexStrikeRow[];
  expiries: string[];
  heatmap: GexHeatmapCell[];
  lastUpdated: string;
}

export interface AgentReport {
  id: number;
  key: string;
  name: string;
  role: string;
  status: AgentOperationalStatus;
  stance: AgentStance;
  score: number; // -100 to +100
  weight: number; // 0 to 1 (0 when supporting-only)
  supportingOnly?: boolean;
  confidence: number; // 0 to 100
  summary: string;
  metrics: { label: string; value: string }[];
  signals: string[];
  dataSourceNote: string;
  error?: string;
}

export interface DecisionEngineConfig {
  minConfidenceThreshold: number; // e.g., 60
  minConfirmationsRequired: number; // e.g., 3 out of core directional agents
  blockOnCriticalConflict: boolean;
  requireVolumeConfirmation: boolean;
}

export interface MasterDecisionBreakdown {
  weightedScore: number;
  bullishConfirmations: number;
  bearishConfirmations: number;
  minConfirmationsRequired: number;
  minConfidenceThreshold: number;
  criticalConflictDetected: boolean;
  conflictReasons: string[];
  emaTrendState: 'BULLISH_CONFIRMED' | 'BEARISH_CONFIRMED' | 'MIXED_CROSSOVER';
  volumeState: 'SPIKE_BULLISH' | 'SPIKE_BEARISH' | 'CONFIRMED' | 'WEAK_VOLUME';
  srActionState: 'BREAKOUT_UP' | 'BREAKDOWN_DOWN' | 'SUPPORT_REJECTION' | 'RESISTANCE_REJECTION' | 'MID_RANGE';
  gexModeNote: string;
  deterministicVerdict: TradeDecision;
  verdictRationale: string;
}

export interface MasterAIAnalysis {
  symbol: string;
  timeframe: Timeframe;
  decision: TradeDecision;
  entryPrice: number;
  entryZone: { low: number; high: number };
  stopLoss: number;
  targets: [number, number, number];
  riskRewardRatio: number;
  positionSize: number;
  positionNotional: number;
  riskPercent: number;
  riskAmountUsd: number;
  supportLevels: number[];
  resistanceLevels: number[];
  confidenceScore: number; // 0 to 100
  confidenceExplanation: string;
  supportingReasons: string[];
  opposingReasons: string[];
  executiveSummary: string;
  agentConsensus: {
    bullish: number;
    bearish: number;
    neutral: number;
    wait: number;
  };
  decisionBreakdown: MasterDecisionBreakdown;
  aiEngine: {
    provider: 'GEMINI' | 'UNAVAILABLE';
    model: string;
    verified: boolean;
    error?: string;
  };
  dataMode: DataMode;
  generatedAt: string;
}

export interface FullAnalysisResponse {
  symbol: string;
  timeframe: Timeframe;
  quote: MarketQuote;
  agents: AgentReport[];
  master: MasterAIAnalysis;
}

export interface RiskConfig {
  riskPerTradePercent: number;
  maxDailyLossPercent: number;
  maxDrawdownPercent: number;
  defaultRiskReward: number;
  maxOpenPositions: number;
  enforceStopLoss: boolean;
  preventDuplicatePositions: boolean;
  blockOnStaleData: boolean;
}

export interface RiskValidationResult {
  allowed: boolean;
  reasons: string[];
  warnings: string[];
  estimatedRiskUsd: number;
  estimatedRiskPercent: number;
  estimatedRewardUsd: number;
  riskRewardRatio: number;
  recommendedQuantity: number;
}

export interface PaperOrderRequest {
  symbol: string;
  side: 'BUY' | 'SELL';
  orderType: 'MARKET' | 'LIMIT';
  quantity: number;
  limitPrice?: number;
  stopLoss?: number;
  takeProfit?: number;
  notes?: string;
}

export interface OpenPosition {
  id: string;
  symbol: string;
  category: MarketCategory;
  side: 'BUY' | 'SELL';
  quantity: number;
  entryPrice: number;
  currentPrice: number;
  stopLoss?: number;
  takeProfit?: number;
  unrealizedPnl: number;
  unrealizedPnlPercent: number;
  notionalValue: number;
  openedAt: string;
  notes: string;
}

export interface PendingLimitOrder {
  id: string;
  symbol: string;
  category: MarketCategory;
  side: 'BUY' | 'SELL';
  quantity: number;
  limitPrice: number;
  stopLoss?: number;
  takeProfit?: number;
  createdAt: string;
  notes: string;
}

export interface ClosedTrade {
  id: string;
  symbol: string;
  category: MarketCategory;
  side: 'BUY' | 'SELL';
  quantity: number;
  entryPrice: number;
  exitPrice: number;
  realizedPnl: number;
  realizedPnlPercent: number;
  openedAt: string;
  closedAt: string;
  exitReason: 'MANUAL' | 'STOP_LOSS' | 'TAKE_PROFIT';
  journalNotes: string;
  strategyTag: string;
}

export interface EquityPoint {
  timestamp: string;
  equity: number;
  balance: number;
}

export interface PortfolioSnapshot {
  startingBalance: number;
  cashBalance: number;
  totalEquity: number;
  unrealizedPnl: number;
  realizedPnl: number;
  dailyRealizedPnl: number;
  peakEquity: number;
  currentDrawdownPercent: number;
  maxDrawdownPercent: number;
  winRate: number;
  profitFactor: number;
  totalClosedTrades: number;
  winningTrades: number;
  losingTrades: number;
  avgWinUsd: number;
  avgLossUsd: number;
  positions: OpenPosition[];
  pendingOrders: PendingLimitOrder[];
  closedTrades: ClosedTrade[];
  equityCurve: EquityPoint[];
  riskConfig: RiskConfig;
}

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  publishedAt: string;
  category: MarketCategory | 'MACRO';
  sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  sentimentScore: number; // -1 to 1
  isLiveFeed: boolean;
}

export interface ProviderHealth {
  id: string;
  name: string;
  category: MarketCategory | 'OPTIONS' | 'AI';
  status: 'CONNECTED' | 'DEGRADED' | 'DEMO_FALLBACK' | 'NOT_CONFIGURED' | 'FAILED';
  mode: DataMode | 'MODELLED' | 'SERVER_API';
  lastSuccessAt: string | null;
  lastError: string | null;
  latencyMs: number | null;
  configuredViaEnv: boolean;
  envVarName: string;
}

export interface SystemLogEntry {
  id: string;
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  module: string;
  message: string;
}

export interface PlatformSettings {
  dataModePreference: 'AUTO' | 'DEMO_ONLY';
  refreshIntervalSec: number;
  autoReconnect: boolean;
  preferredCryptoProvider: 'BINANCE_PUBLIC' | 'DELTA_EXCHANGE' | 'COINDCX_PUBLIC' | 'COINGECKO_PUBLIC';
  preferredStocksProvider: 'YAHOO_PUBLIC' | 'TWELVE_DATA_ENV';
  preferredForexProvider: 'FRANKFURTER_PUBLIC' | 'OPEN_ER_PUBLIC' | 'TWELVE_DATA_ENV';
}

export interface DiagnosticsSnapshot {
  uptimeSec: number;
  serverTime: string;
  activeStreamClients: number;
  validationStats: {
    quotesValidated: number;
    quotesRejected: number;
    candlesValidated: number;
    candlesRejected: number;
  };
  providers: ProviderHealth[];
  settings: PlatformSettings;
  decisionConfig: DecisionEngineConfig;
  logs: SystemLogEntry[];
}

export interface SelfTestResult {
  ranAt: string;
  passed: number;
  failed: number;
  checks: {
    name: string;
    module: string;
    status: 'PASS' | 'FAIL' | 'WARN';
    durationMs: number;
    details: string;
  }[];
}
