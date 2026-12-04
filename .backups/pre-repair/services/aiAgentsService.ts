import { GoogleGenAI, Type } from '@google/genai';
import type {
  AgentReport,
  AgentStance,
  ChartPayload,
  FullAnalysisResponse,
  GexProfile,
  MasterAIAnalysis,
  PortfolioSnapshot,
  Timeframe,
  TradeDecision,
} from '../../src/types/trading.ts';
import { diagnosticsService } from './diagnosticsService.ts';
import { marketDataService } from './marketDataService.ts';
import { paperTradingService } from './paperTradingService.ts';
import { computeGexProfile } from './technicalAnalysis.ts';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function lastValid(arr: (number | null)[]): number | null {
  for (let i = arr.length - 1; i >= 0; i--) {
    if (arr[i] !== null && Number.isFinite(arr[i]!)) return arr[i]!;
  }
  return null;
}

function roundTo(val: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(val * f) / f;
}

function stanceFromScore(score: number): AgentStance {
  if (score >= 22) return 'BULLISH';
  if (score <= -22) return 'BEARISH';
  if (Math.abs(score) < 10) return 'WAIT';
  return 'NEUTRAL';
}

export function runEightQuantitativeAgents(
  chart: ChartPayload,
  gex: GexProfile,
  portfolio: PortfolioSnapshot,
): {
  agents: AgentReport[];
  quantLevels: {
    entryPrice: number;
    entryLow: number;
    entryHigh: number;
    stopLoss: number;
    targets: [number, number, number];
    riskRewardRatio: number;
    positionSize: number;
    positionNotional: number;
    riskPercent: number;
    riskAmountUsd: number;
    supportLevels: number[];
    resistanceLevels: number[];
    suggestedDirection: TradeDecision;
  };
} {
  const { candles, indicators, zones, smartMoney, quote } = chart;
  const dec = quote.decimals;
  const spot = quote.price;
  const n = candles.length;

  const ema20 = lastValid(indicators.ema20) ?? spot;
  const ema50 = lastValid(indicators.ema50) ?? spot;
  const sma200 = lastValid(indicators.sma200) ?? spot;
  const vwap = lastValid(indicators.vwap) ?? spot;
  const rsi = lastValid(indicators.rsi14) ?? 50;
  const macd = lastValid(indicators.macdLine) ?? 0;
  const macdSig = lastValid(indicators.macdSignal) ?? 0;
  const macdHist = lastValid(indicators.macdHistogram) ?? 0;
  const atr = lastValid(indicators.atr14) ?? spot * 0.012;
  const atrPct = (atr / spot) * 100;

  const recent20 = candles.slice(-20);
  const price20Ago = recent20[0]?.close ?? spot;
  const trend20Pct = ((spot - price20Ago) / price20Ago) * 100;
  const avgVol = recent20.reduce((a, c) => a + c.volume, 0) / Math.max(recent20.length, 1);
  const lastVol = candles[n - 1]?.volume ?? avgVol;
  const volRatio = avgVol > 0 ? lastVol / avgVol : 1;

  // 1. Market Analysis Agent
  let mktScore = 0;
  if (spot > ema20) mktScore += 25;
  else mktScore -= 25;
  if (ema20 > ema50) mktScore += 25;
  else mktScore -= 25;
  if (trend20Pct > 1.2) mktScore += 20;
  else if (trend20Pct < -1.2) mktScore -= 20;
  const volRegime = atrPct > 2.5 ? 'Elevated Volatility' : atrPct < 0.6 ? 'Compressed Volatility' : 'Normal Volatility';
  const agent1: AgentReport = {
    id: 1,
    key: 'market_analysis',
    name: 'Market Analysis Agent',
    role: 'Market Trends, Price Action & Volatility',
    stance: stanceFromScore(mktScore),
    score: mktScore,
    confidence: Math.min(92, 58 + Math.round(Math.abs(mktScore) * 0.4)),
    summary:
      mktScore >= 20
        ? `Price structure trends higher (+${trend20Pct.toFixed(2)}% over 20 bars) above EMA20 (${ema20.toFixed(dec)}) under ${volRegime.toLowerCase()}.`
        : mktScore <= -20
          ? `Price action leans bearish (${trend20Pct.toFixed(2)}% over 20 bars) below EMA20 (${ema20.toFixed(dec)}) under ${volRegime.toLowerCase()}.`
          : `Range-bound price action (${trend20Pct.toFixed(2)}% over 20 bars) with mixed short-term momentum.`,
    metrics: [
      { label: '20-Bar Change', value: `${trend20Pct >= 0 ? '+' : ''}${trend20Pct.toFixed(2)}%` },
      { label: 'ATR (14)', value: `${atr.toFixed(dec)} (${atrPct.toFixed(2)}%)` },
      { label: 'Regime', value: volRegime },
    ],
    signals: [
      spot > sma200 ? `Trading above long-term SMA (${sma200.toFixed(dec)})` : `Trading below long-term SMA (${sma200.toFixed(dec)})`,
      ema20 > ema50 ? 'EMA20/50 bullish alignment' : 'EMA20/50 bearish alignment',
    ],
    dataSourceNote: `${chart.dataMode} · ${chart.provider}`,
  };

  // 2. Technical Analysis Agent
  let techScore = 0;
  if (rsi > 52 && rsi < 70) techScore += 25;
  else if (rsi >= 70) techScore -= 15;
  else if (rsi < 48 && rsi > 30) techScore -= 25;
  else if (rsi <= 30) techScore += 15;
  if (macdHist > 0) techScore += 25;
  else techScore -= 25;
  if (spot > vwap) techScore += 18;
  else techScore -= 18;
  if (volRatio > 1.25) techScore += spot >= candles[n - 1].open ? 12 : -12;

  const agent2: AgentReport = {
    id: 2,
    key: 'technical_analysis',
    name: 'Technical Analysis Agent',
    role: 'RSI, MACD, EMA, VWAP & Volume Confirmation',
    stance: stanceFromScore(techScore),
    score: techScore,
    confidence: Math.min(90, 55 + Math.round(Math.abs(techScore) * 0.42)),
    summary: `RSI(14) prints ${rsi.toFixed(1)}, MACD histogram is ${macdHist >= 0 ? 'positive' : 'negative'} (${macdHist.toFixed(Math.min(dec, 4))}), and spot is ${spot >= vwap ? 'above' : 'below'} session VWAP.`,
    metrics: [
      { label: 'RSI (14)', value: rsi.toFixed(1) },
      { label: 'MACD / Sig', value: `${macd.toFixed(Math.min(dec, 3))} / ${macdSig.toFixed(Math.min(dec, 3))}` },
      { label: 'VWAP', value: vwap.toFixed(dec) },
      { label: 'Volume Ratio', value: `${volRatio.toFixed(2)}x` },
    ],
    signals: [
      rsi >= 70 ? 'RSI overbought caution (>=70)' : rsi <= 30 ? 'RSI oversold bounce watch (<=30)' : 'RSI in tradable momentum zone',
      macd > macdSig ? 'MACD line above signal line' : 'MACD line below signal line',
      spot >= vwap ? 'Buyers control above VWAP' : 'Sellers pressure below VWAP',
    ],
    dataSourceNote: `Computed on ${candles.length} validated candles`,
  };

  // 3. Support & Resistance Agent
  const supports = zones
    .filter((z) => z.midPrice < spot)
    .sort((a, b) => b.midPrice - a.midPrice);
  const resistances = zones
    .filter((z) => z.midPrice >= spot)
    .sort((a, b) => a.midPrice - b.midPrice);
  const nearestSup = supports[0]?.midPrice ?? roundTo(spot - atr * 1.8, dec);
  const nearestRes = resistances[0]?.midPrice ?? roundTo(spot + atr * 1.8, dec);
  const distToSup = ((spot - nearestSup) / spot) * 100;
  const distToRes = ((nearestRes - spot) / spot) * 100;

  let srScore = 0;
  if (distToSup < distToRes * 0.65) srScore = 34;
  else if (distToRes < distToSup * 0.65) srScore = -34;
  else srScore = 0;

  const agent3: AgentReport = {
    id: 3,
    key: 'support_resistance',
    name: 'Support & Resistance Agent',
    role: 'Key Structural S/R, Supply & Demand Zones',
    stance: stanceFromScore(srScore),
    score: srScore,
    confidence: Math.min(88, 60 + zones.length * 4),
    summary: `Nearest support sits at ${nearestSup.toFixed(dec)} (-${distToSup.toFixed(2)}%) while overhead resistance caps near ${nearestRes.toFixed(dec)} (+${distToRes.toFixed(2)}%).`,
    metrics: [
      { label: 'Nearest Support', value: nearestSup.toFixed(dec) },
      { label: 'Nearest Resistance', value: nearestRes.toFixed(dec) },
      { label: 'Zones Detected', value: `${zones.length}` },
    ],
    signals: [
      distToSup < 1.0 ? 'Price testing nearby demand / support zone' : `Support cushion ${distToSup.toFixed(2)}% below spot`,
      distToRes < 1.0 ? 'Price pressing directly into overhead supply / resistance' : `Room to resistance: +${distToRes.toFixed(2)}%`,
    ],
    dataSourceNote: 'Multi-pivot swing clustering',
  };

  // 4. GEX & Options Agent
  let gexScore = 0;
  if (gex.regime === 'POSITIVE_GAMMA' && spot > gex.gammaFlipLevel) gexScore = 24;
  else if (gex.regime === 'NEGATIVE_GAMMA' && spot < gex.gammaFlipLevel) gexScore = -28;
  else gexScore = Math.round(gex.netDeltaExposure > 0 ? 10 : -10);

  const agent4: AgentReport = {
    id: 4,
    key: 'gex_options',
    name: 'GEX & Options Agent',
    role: 'Gamma Exposure, Flip Level, Call/Put Walls & Delta',
    stance: stanceFromScore(gexScore),
    score: gexScore,
    confidence: gex.dataMode === 'LIVE_OPTIONS' ? 84 : 46, // Honestly lower confidence when modelled!
    summary: `${gex.regime.replace('_', ' ')} profile: Call Wall at ${gex.callWall.toFixed(dec)}, Put Wall at ${gex.putWall.toFixed(dec)}, Gamma Flip near ${gex.gammaFlipLevel.toFixed(dec)}.`,
    metrics: [
      { label: 'Net GEX', value: `${gex.netTotalGex >= 0 ? '+' : ''}$${gex.netTotalGex.toFixed(1)}M` },
      { label: 'Gamma Flip', value: gex.gammaFlipLevel.toFixed(dec) },
      { label: 'Call / Put Wall', value: `${gex.callWall.toFixed(dec)} / ${gex.putWall.toFixed(dec)}` },
      { label: 'Feed Status', value: gex.dataMode === 'LIVE_OPTIONS' ? 'Live OPRA' : 'Modelled Surface' },
    ],
    signals: [
      gex.regimeSummary,
      gex.dataMode === 'MODELLED'
        ? 'Options chain is volatility-modelled; weighted conservatively until live OPRA feed is connected.'
        : 'Live options open interest confirmed.',
    ],
    dataSourceNote: gex.dataMode === 'LIVE_OPTIONS' ? 'Live Options Chain' : 'Modelled Dealer GEX (No Live OPRA Key)',
  };

  // 5. Smart Money Agent
  const recentSmc = smartMoney.slice(-6);
  const bullSmc = recentSmc.filter((e) => e.direction === 'BULLISH').length;
  const bearSmc = recentSmc.filter((e) => e.direction === 'BEARISH').length;
  const smcScore = Math.max(-75, Math.min(75, (bullSmc - bearSmc) * 18));
  const latestSmc = recentSmc[recentSmc.length - 1];

  const agent5: AgentReport = {
    id: 5,
    key: 'smart_money',
    name: 'Smart Money Agent',
    role: 'BOS, CHoCH, Fair Value Gaps, Order Blocks & Sweeps',
    stance: stanceFromScore(smcScore),
    score: smcScore,
    confidence: Math.min(86, 52 + recentSmc.length * 5),
    summary: latestSmc
      ? `Latest institutional footprint: ${latestSmc.label} near ${latestSmc.price.toFixed(dec)} (${bullSmc} bullish vs ${bearSmc} bearish recent events).`
      : 'No clean BOS, CHoCH, FVG, or Order Block displacement detected in the recent window.',
    metrics: [
      { label: 'Bullish Footprints', value: `${bullSmc}` },
      { label: 'Bearish Footprints', value: `${bearSmc}` },
      { label: 'Latest Event', value: latestSmc ? latestSmc.label : 'None' },
    ],
    signals:
      recentSmc.length > 0
        ? recentSmc.slice(-3).map((e) => `${e.label} @ ${e.price.toFixed(dec)}`)
        : ['Await displacement candle or liquidity sweep before committing capital.'],
    dataSourceNote: 'Price-action institutional footprint scan',
  };

  // Preliminary directional consensus from agents 1-5 to size risk & targets
  const directionalScore = Math.round(mktScore * 0.28 + techScore * 0.28 + srScore * 0.16 + gexScore * 0.1 + smcScore * 0.18);
  const preliminaryDir: TradeDecision =
    directionalScore >= 18 ? 'BUY' : directionalScore <= -18 ? 'SELL' : 'NO TRADE';

  // 6. Risk Management Agent
  const riskCfg = portfolio.riskConfig;
  const equity = portfolio.totalEquity;
  const riskAmountUsd = roundTo(equity * (riskCfg.riskPerTradePercent / 100), 2);
  const stopDist = Math.max(atr * 1.45, spot * 0.005);
  const isLong = preliminaryDir !== 'SELL';

  const stopLoss = roundTo(isLong ? spot - stopDist : spot + stopDist, dec);
  const target1 = roundTo(isLong ? spot + stopDist * 1.5 : spot - stopDist * 1.5, dec);
  const target2 = roundTo(isLong ? spot + stopDist * riskCfg.defaultRiskReward : spot - stopDist * riskCfg.defaultRiskReward, dec);
  const target3 = roundTo(isLong ? spot + stopDist * 3.0 : spot - stopDist * 3.0, dec);
  const positionSize = Number((riskAmountUsd / Math.max(stopDist, 0.00001)).toFixed(dec > 3 ? 2 : 4));
  const positionNotional = roundTo(positionSize * spot, 2);

  const dailyLossPct = portfolio.dailyRealizedPnl < 0 ? (Math.abs(portfolio.dailyRealizedPnl) / portfolio.startingBalance) * 100 : 0;
  const riskHealthy =
    dailyLossPct < riskCfg.maxDailyLossPercent &&
    portfolio.currentDrawdownPercent < riskCfg.maxDrawdownPercent &&
    portfolio.positions.length < riskCfg.maxOpenPositions;

  const agent6: AgentReport = {
    id: 6,
    key: 'risk_management',
    name: 'Risk Management Agent',
    role: 'Position Sizing, Stop Loss, Take Profit & Guardrails',
    stance: riskHealthy ? (preliminaryDir === 'BUY' ? 'BULLISH' : preliminaryDir === 'SELL' ? 'BEARISH' : 'NEUTRAL') : 'WAIT',
    score: riskHealthy ? (preliminaryDir === 'BUY' ? 15 : preliminaryDir === 'SELL' ? -15 : 0) : 0,
    confidence: 95,
    summary: riskHealthy
      ? `Risk guardrails nominal. Max risk $${riskAmountUsd.toFixed(2)} (${riskCfg.riskPerTradePercent}%) sizes ${positionSize} units with 1:${riskCfg.defaultRiskReward.toFixed(1)} primary R:R.`
      : 'Portfolio risk limits are near or at threshold — capital preservation takes precedence over new exposure.',
    metrics: [
      { label: 'Risk Budget', value: `$${riskAmountUsd.toFixed(2)} (${riskCfg.riskPerTradePercent}%)` },
      { label: 'Suggested Size', value: `${positionSize} units` },
      { label: 'Daily Loss Used', value: `${dailyLossPct.toFixed(2)}% / ${riskCfg.maxDailyLossPercent}%` },
      { label: 'Drawdown', value: `${portfolio.currentDrawdownPercent.toFixed(2)}% / ${riskCfg.maxDrawdownPercent}%` },
    ],
    signals: [
      `ATR-anchored Stop Loss: ${stopLoss.toFixed(dec)}`,
      `Targets: T1 ${target1.toFixed(dec)} · T2 ${target2.toFixed(dec)} · T3 ${target3.toFixed(dec)}`,
      riskHealthy ? 'All account risk limits clear.' : 'WARNING: Risk limit restriction active.',
    ],
    dataSourceNote: `Virtual Equity $${equity.toFixed(2)}`,
  };

  // 7. Entry Confirmation Agent
  const bullishCount = [agent1, agent2, agent3, agent4, agent5].filter((a) => a.stance === 'BULLISH').length;
  const bearishCount = [agent1, agent2, agent3, agent4, agent5].filter((a) => a.stance === 'BEARISH').length;
  const signalsConflict = bullishCount >= 2 && bearishCount >= 2;

  let confirmedDecision: TradeDecision = 'NO TRADE';
  if (riskHealthy && !signalsConflict) {
    if (bullishCount >= 3 && directionalScore >= 20) confirmedDecision = 'BUY';
    else if (bearishCount >= 3 && directionalScore <= -20) confirmedDecision = 'SELL';
  }

  const agent7: AgentReport = {
    id: 7,
    key: 'entry_confirmation',
    name: 'Entry Confirmation Agent',
    role: 'Confluence Gatekeeper (BUY / SELL / NO TRADE)',
    stance:
      confirmedDecision === 'BUY' ? 'BULLISH' : confirmedDecision === 'SELL' ? 'BEARISH' : 'WAIT',
    score: confirmedDecision === 'BUY' ? 50 : confirmedDecision === 'SELL' ? -50 : 0,
    confidence: confirmedDecision === 'NO TRADE' ? 78 : Math.min(90, 58 + Math.abs(directionalScore)),
    summary:
      confirmedDecision === 'NO TRADE'
        ? signalsConflict
          ? `NO TRADE — Conflicting signals across sub-agents (${bullishCount} bullish vs ${bearishCount} bearish). Standing aside.`
          : `NO TRADE — Insufficient directional confluence (composite score ${directionalScore}). Waiting for cleaner confirmation.`
        : `${confirmedDecision} setup confirmed with ${confirmedDecision === 'BUY' ? bullishCount : bearishCount}/5 analytical modules aligned and risk guardrails clear.`,
    metrics: [
      { label: 'Gate Decision', value: confirmedDecision },
      { label: 'Alignment', value: `${bullishCount} Bull / ${bearishCount} Bear` },
      { label: 'Composite Score', value: `${directionalScore}` },
    ],
    signals: [
      signalsConflict ? 'Conflict filter triggered: will not force trade.' : 'Conflict filter passed.',
      `Entry Zone: ${roundTo(spot - atr * 0.25, dec).toFixed(dec)} – ${roundTo(spot + atr * 0.25, dec).toFixed(dec)}`,
    ],
    dataSourceNote: 'Multi-agent confluence filter',
  };

  // 8. Strategy & Performance Agent
  const hasHistory = portfolio.totalClosedTrades > 0;
  const perfScore = !hasHistory ? 0 : portfolio.winRate >= 55 && portfolio.profitFactor >= 1.3 ? 25 : portfolio.winRate < 40 ? -25 : 0;
  const agent8: AgentReport = {
    id: 8,
    key: 'strategy_performance',
    name: 'Strategy & Performance Agent',
    role: 'Trade History, Win Rate, Profit Factor & Expectancy',
    stance: !hasHistory ? 'NEUTRAL' : stanceFromScore(perfScore),
    score: perfScore,
    confidence: hasHistory ? Math.min(90, 50 + portfolio.totalClosedTrades * 4) : 40,
    summary: hasHistory
      ? `Closed ${portfolio.totalClosedTrades} paper trades with ${portfolio.winRate.toFixed(1)}% win rate, ${portfolio.profitFactor.toFixed(2)} profit factor, and ${portfolio.realizedPnl >= 0 ? '+' : ''}$${portfolio.realizedPnl.toFixed(2)} realized P&L.`
      : 'No closed paper trades logged yet. Baseline 1:2 R:R playbook active; execute and journal simulated setups to build statistical edge.',
    metrics: [
      { label: 'Closed Trades', value: `${portfolio.totalClosedTrades}` },
      { label: 'Win Rate', value: hasHistory ? `${portfolio.winRate.toFixed(1)}%` : 'N/A' },
      { label: 'Profit Factor', value: hasHistory ? portfolio.profitFactor.toFixed(2) : 'N/A' },
      { label: 'Realized P&L', value: `${portfolio.realizedPnl >= 0 ? '+' : ''}$${portfolio.realizedPnl.toFixed(2)}` },
    ],
    signals: [
      hasHistory
        ? `Avg Win $${portfolio.avgWinUsd.toFixed(2)} vs Avg Loss $${portfolio.avgLossUsd.toFixed(2)}`
        : 'Starting balance: $10,000.00 virtual capital',
      `Open positions: ${portfolio.positions.length} / ${riskCfg.maxOpenPositions} max`,
    ],
    dataSourceNote: 'Paper Trading Ledger',
  };

  const agents = [agent1, agent2, agent3, agent4, agent5, agent6, agent7, agent8];

  return {
    agents,
    quantLevels: {
      entryPrice: roundTo(spot, dec),
      entryLow: roundTo(spot - atr * 0.25, dec),
      entryHigh: roundTo(spot + atr * 0.25, dec),
      stopLoss,
      targets: [target1, target2, target3],
      riskRewardRatio: riskCfg.defaultRiskReward,
      positionSize,
      positionNotional,
      riskPercent: riskCfg.riskPerTradePercent,
      riskAmountUsd,
      supportLevels: supports.slice(0, 3).map((s) => s.midPrice),
      resistanceLevels: resistances.slice(0, 3).map((r) => r.midPrice),
      suggestedDirection: confirmedDecision,
    },
  };
}

export async function runFullMultiAgentAnalysis(
  symbol: string,
  timeframe: Timeframe = '1h',
): Promise<FullAnalysisResponse> {
  const chart = await marketDataService.getChartPayload(symbol, timeframe);
  const asset = marketDataService.getAsset(chart.symbol)!;
  const atr = lastValid(chart.indicators.atr14) ?? chart.quote.price * 0.015;
  const gex = computeGexProfile(
    chart.symbol,
    chart.quote.price,
    atr / chart.quote.price,
    chart.quote.decimals,
    asset.hasOptionsMarket,
  );
  paperTradingService.syncMarkToMarket();
  const portfolio = paperTradingService.getPortfolioSnapshot();

  const { agents, quantLevels } = runEightQuantitativeAgents(chart, gex, portfolio);

  const agentConsensus = {
    bullish: agents.filter((a) => a.stance === 'BULLISH').length,
    bearish: agents.filter((a) => a.stance === 'BEARISH').length,
    neutral: agents.filter((a) => a.stance === 'NEUTRAL').length,
    wait: agents.filter((a) => a.stance === 'WAIT').length,
  };

  const modelName = 'gemini-4-hydrogen';
  const ai = getGeminiClient();

  if (!ai) {
    const errMsg =
      'GEMINI_API_KEY is not configured in the server environment. Set it in Settings > Secrets to enable Master AI synthesis.';
    diagnosticsService.updateProvider('gemini', {
      status: 'UNCONFIGURED',
      lastError: errMsg,
    });
    diagnosticsService.log('ERROR', 'MasterAI', errMsg);
    return {
      symbol: chart.symbol,
      timeframe,
      quote: chart.quote,
      agents,
      master: {
        symbol: chart.symbol,
        timeframe,
        decision: 'NO TRADE',
        entryPrice: quantLevels.entryPrice,
        entryZone: { low: quantLevels.entryLow, high: quantLevels.entryHigh },
        stopLoss: quantLevels.stopLoss,
        targets: quantLevels.targets,
        riskRewardRatio: quantLevels.riskRewardRatio,
        positionSize: quantLevels.positionSize,
        positionNotional: quantLevels.positionNotional,
        riskPercent: quantLevels.riskPercent,
        riskAmountUsd: quantLevels.riskAmountUsd,
        supportLevels: quantLevels.supportLevels,
        resistanceLevels: quantLevels.resistanceLevels,
        confidenceScore: 0,
        confidenceExplanation: errMsg,
        supportingReasons: [],
        opposingReasons: [errMsg],
        executiveSummary:
          'Quantitative sub-agent diagnostics completed, but Gemini Master AI synthesis could not execute because GEMINI_API_KEY is unavailable on the server.',
        agentConsensus,
        aiEngine: {
          provider: 'UNAVAILABLE',
          model: modelName,
          error: errMsg,
        },
        dataMode: chart.dataMode,
        generatedAt: new Date().toISOString(),
      },
    };
  }

  const start = Date.now();
  try {
    const promptPayload = {
      symbol: chart.symbol,
      timeframe,
      dataMode: chart.dataMode,
      provider: chart.provider,
      spotPrice: chart.quote.price,
      change24hPercent: chart.quote.changePercent,
      accountEquityUsd: portfolio.totalEquity,
      riskConfig: portfolio.riskConfig,
      quantitativeBaselineLevels: quantLevels,
      eightAgentReports: agents.map((a) => ({
        id: a.id,
        name: a.name,
        stance: a.stance,
        score: a.score,
        confidence: a.confidence,
        summary: a.summary,
        metrics: a.metrics,
        signals: a.signals,
      })),
    };

    const response = await ai.models.generateContent({
      model: modelName,
      contents: `Analyze these eight independent quantitative agent reports for ${chart.symbol} (${timeframe}) and produce ONE authoritative institutional Master AI trade decision in JSON.\n\nDATA:\n${JSON.stringify(promptPayload, null, 2)}`,
      config: {
        systemInstruction:
          'You are the Master AI Chief Risk & Trading Officer inside TRADING JARVIS AI (a paper trading platform). ' +
          'Synthesize all eight agent reports objectively. CRITICAL RULE: Never force a BUY or SELL when sub-agent signals conflict, ' +
          'momentum contradicts structure, risk limits are breached, or confidence is below 62%. Output "NO TRADE" whenever edge is unclear. ' +
          'Ensure Stop Loss and Targets 1, 2, 3 are mathematically consistent with the decision direction (for BUY: SL < Entry < T1 < T2 < T3; for SELL: T3 < T2 < T1 < Entry < SL). ' +
          'Keep explanations crisp, institutional, grounded strictly in the provided metrics, and never claim Demo or Modelled data is live exchange flow.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            decision: { type: Type.STRING, description: 'Exactly BUY, SELL, or NO TRADE' },
            entryPrice: { type: Type.NUMBER },
            entryZoneLow: { type: Type.NUMBER },
            entryZoneHigh: { type: Type.NUMBER },
            stopLoss: { type: Type.NUMBER },
            target1: { type: Type.NUMBER },
            target2: { type: Type.NUMBER },
            target3: { type: Type.NUMBER },
            riskRewardRatio: { type: Type.NUMBER },
            confidenceScore: { type: Type.INTEGER, description: '0 to 100' },
            confidenceExplanation: { type: Type.STRING },
            executiveSummary: { type: Type.STRING },
            supportingReasons: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            opposingReasons: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: [
            'decision',
            'entryPrice',
            'entryZoneLow',
            'entryZoneHigh',
            'stopLoss',
            'target1',
            'target2',
            'target3',
            'riskRewardRatio',
            'confidenceScore',
            'confidenceExplanation',
            'executiveSummary',
            'supportingReasons',
            'opposingReasons',
          ],
        },
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      throw new Error('Empty response received from Gemini Master AI model.');
    }

    const parsed = JSON.parse(rawText) as {
      decision: string;
      entryPrice: number;
      entryZoneLow: number;
      entryZoneHigh: number;
      stopLoss: number;
      target1: number;
      target2: number;
      target3: number;
      riskRewardRatio: number;
      confidenceScore: number;
      confidenceExplanation: string;
      executiveSummary: string;
      supportingReasons: string[];
      opposingReasons: string[];
    };

    const normalizedDecision: TradeDecision =
      parsed.decision === 'BUY' || parsed.decision === 'SELL' ? parsed.decision : 'NO TRADE';
    const dec = chart.quote.decimals;
    const entryPrice = Number.isFinite(parsed.entryPrice) && parsed.entryPrice > 0 ? roundTo(parsed.entryPrice, dec) : quantLevels.entryPrice;
    const stopLoss = Number.isFinite(parsed.stopLoss) && parsed.stopLoss > 0 ? roundTo(parsed.stopLoss, dec) : quantLevels.stopLoss;
    const stopDist = Math.max(Math.abs(entryPrice - stopLoss), entryPrice * 0.002);
    const positionSize = Number((quantLevels.riskAmountUsd / stopDist).toFixed(dec > 3 ? 2 : 4));

    diagnosticsService.updateProvider('gemini', {
      status: 'CONNECTED',
      lastSuccessAt: new Date().toISOString(),
      lastError: null,
      latencyMs: Date.now() - start,
    });
    diagnosticsService.log(
      'INFO',
      'MasterAI',
      `Gemini synthesis completed for ${chart.symbol} (${timeframe}): ${normalizedDecision} (Confidence ${parsed.confidenceScore}%) in ${Date.now() - start}ms.`,
    );

    return {
      symbol: chart.symbol,
      timeframe,
      quote: chart.quote,
      agents,
      master: {
        symbol: chart.symbol,
        timeframe,
        decision: normalizedDecision,
        entryPrice,
        entryZone: {
          low: Number.isFinite(parsed.entryZoneLow) ? roundTo(parsed.entryZoneLow, dec) : quantLevels.entryLow,
          high: Number.isFinite(parsed.entryZoneHigh) ? roundTo(parsed.entryZoneHigh, dec) : quantLevels.entryHigh,
        },
        stopLoss,
        targets: [
          Number.isFinite(parsed.target1) ? roundTo(parsed.target1, dec) : quantLevels.targets[0],
          Number.isFinite(parsed.target2) ? roundTo(parsed.target2, dec) : quantLevels.targets[1],
          Number.isFinite(parsed.target3) ? roundTo(parsed.target3, dec) : quantLevels.targets[2],
        ],
        riskRewardRatio:
          Number.isFinite(parsed.riskRewardRatio) && parsed.riskRewardRatio > 0
            ? roundTo(parsed.riskRewardRatio, 2)
            : quantLevels.riskRewardRatio,
        positionSize,
        positionNotional: roundTo(positionSize * entryPrice, 2),
        riskPercent: quantLevels.riskPercent,
        riskAmountUsd: quantLevels.riskAmountUsd,
        supportLevels: quantLevels.supportLevels,
        resistanceLevels: quantLevels.resistanceLevels,
        confidenceScore: Math.min(100, Math.max(0, Math.round(parsed.confidenceScore))),
        confidenceExplanation: parsed.confidenceExplanation,
        supportingReasons: Array.isArray(parsed.supportingReasons) ? parsed.supportingReasons.slice(0, 6) : [],
        opposingReasons: Array.isArray(parsed.opposingReasons) ? parsed.opposingReasons.slice(0, 6) : [],
        executiveSummary: parsed.executiveSummary,
        agentConsensus,
        aiEngine: {
          provider: 'GEMINI',
          model: modelName,
        },
        dataMode: chart.dataMode,
        generatedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    diagnosticsService.updateProvider('gemini', {
      status: 'DEGRADED',
      lastError: msg,
      latencyMs: Date.now() - start,
    });
    diagnosticsService.log('ERROR', 'MasterAI', `Gemini API call failed: ${msg}`);

    return {
      symbol: chart.symbol,
      timeframe,
      quote: chart.quote,
      agents,
      master: {
        symbol: chart.symbol,
        timeframe,
        decision: 'NO TRADE',
        entryPrice: quantLevels.entryPrice,
        entryZone: { low: quantLevels.entryLow, high: quantLevels.entryHigh },
        stopLoss: quantLevels.stopLoss,
        targets: quantLevels.targets,
        riskRewardRatio: quantLevels.riskRewardRatio,
        positionSize: quantLevels.positionSize,
        positionNotional: quantLevels.positionNotional,
        riskPercent: quantLevels.riskPercent,
        riskAmountUsd: quantLevels.riskAmountUsd,
        supportLevels: quantLevels.supportLevels,
        resistanceLevels: quantLevels.resistanceLevels,
        confidenceScore: 0,
        confidenceExplanation: `Gemini Master AI request returned an error: ${msg}`,
        supportingReasons: [],
        opposingReasons: [`Upstream Gemini API error: ${msg}`],
        executiveSummary:
          'All eight quantitative agents computed successfully, but Master AI synthesis encountered an upstream Gemini API error. Check API quota or key status in Settings > Secrets.',
        agentConsensus,
        aiEngine: {
          provider: 'UNAVAILABLE',
          model: modelName,
          error: msg,
        },
        dataMode: chart.dataMode,
        generatedAt: new Date().toISOString(),
      },
    };
  }
}

export async function runEightAgentsOnly(symbol: string, timeframe: Timeframe = '1h') {
  const chart = await marketDataService.getChartPayload(symbol, timeframe);
  const asset = marketDataService.getAsset(chart.symbol)!;
  const atr = lastValid(chart.indicators.atr14) ?? chart.quote.price * 0.015;
  const gex = computeGexProfile(
    chart.symbol,
    chart.quote.price,
    atr / chart.quote.price,
    chart.quote.decimals,
    asset.hasOptionsMarket,
  );
  paperTradingService.syncMarkToMarket();
  const portfolio = paperTradingService.getPortfolioSnapshot();
  const { agents, quantLevels } = runEightQuantitativeAgents(chart, gex, portfolio);
  return {
    symbol: chart.symbol,
    timeframe,
    quote: chart.quote,
    agents,
    quantLevels,
  };
}
