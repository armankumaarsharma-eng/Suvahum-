import { GoogleGenAI, Type } from '@google/genai';
import type {
  AgentReport,
  AgentStance,
  ChartPayload,
  DecisionEngineConfig,
  FullAnalysisResponse,
  GexProfile,
  MasterAIAnalysis,
  MasterDecisionBreakdown,
  PortfolioSnapshot,
  Timeframe,
  TradeDecision,
} from '../../src/types/trading.ts';
import { diagnosticsService } from './diagnosticsService.ts';
import { marketDataService } from './marketDataService.ts';
import { paperTradingService } from './paperTradingService.ts';
import { computeGexProfile } from './technicalAnalysis.ts';

const GEMINI_MODEL = 'gemini-4-hydrogen';
const GEMINI_FALLBACK_MODEL = 'gemini-3.1-flash-lite';

function isQuotaOrRateLimitError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED') || raw.toLowerCase().includes('quota');
}

function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED') || raw.toLowerCase().includes('quota')) {
    return 'Gemini API quota or rate limit reached (429 RESOURCE_EXHAUSTED). Please wait for quota reset or check billing in Google AI Studio.';
  }
  if (raw.includes('401') || raw.includes('403') || raw.toLowerCase().includes('api key')) {
    return 'Gemini API key authentication failed (401/403). Verify GEMINI_API_KEY in Settings > Secrets.';
  }
  if (raw.toLowerCase().includes('timed out')) {
    return raw;
  }
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; status?: string; code?: number } };
    if (parsed?.error?.message) {
      return `Gemini API error (${parsed.error.code ?? parsed.error.status ?? 'ERR'}): ${parsed.error.message.split('\n')[0]}`;
    }
  } catch {
    // Non-JSON message
  }
  return raw.length > 220 ? `${raw.slice(0, 220)}...` : raw;
}

let decisionConfig: DecisionEngineConfig = {
  minConfidenceThreshold: 62,
  minConfirmationsRequired: 3,
  blockOnCriticalConflict: true,
  requireVolumeConfirmation: false,
};

export function getDecisionEngineConfig(): DecisionEngineConfig {
  return { ...decisionConfig };
}

export function updateDecisionEngineConfig(patch: Partial<DecisionEngineConfig>): DecisionEngineConfig {
  if (typeof patch.minConfidenceThreshold === 'number' && Number.isFinite(patch.minConfidenceThreshold)) {
    decisionConfig.minConfidenceThreshold = Math.min(95, Math.max(40, Math.round(patch.minConfidenceThreshold)));
  }
  if (typeof patch.minConfirmationsRequired === 'number' && Number.isFinite(patch.minConfirmationsRequired)) {
    decisionConfig.minConfirmationsRequired = Math.min(5, Math.max(2, Math.round(patch.minConfirmationsRequired)));
  }
  if (typeof patch.blockOnCriticalConflict === 'boolean') {
    decisionConfig.blockOnCriticalConflict = patch.blockOnCriticalConflict;
  }
  if (typeof patch.requireVolumeConfirmation === 'boolean') {
    decisionConfig.requireVolumeConfirmation = patch.requireVolumeConfirmation;
  }
  diagnosticsService.log(
    'INFO',
    'DecisionEngine',
    `Updated thresholds: minConf=${decisionConfig.minConfidenceThreshold}%, minConfirmations=${decisionConfig.minConfirmationsRequired}, blockConflict=${decisionConfig.blockOnCriticalConflict}, requireVol=${decisionConfig.requireVolumeConfirmation}.`,
  );
  return getDecisionEngineConfig();
}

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

export async function verifyGeminiConnection(): Promise<{
  verified: boolean;
  status: 'CONNECTED' | 'FAILED' | 'NOT_CONFIGURED';
  model: string;
  latencyMs: number;
  error?: string;
}> {
  const start = Date.now();
  const ai = getGeminiClient();
  if (!ai) {
    const err = 'GEMINI_API_KEY is not configured in backend environment secrets.';
    diagnosticsService.updateProvider('gemini', {
      status: 'NOT_CONFIGURED',
      configuredViaEnv: false,
      lastError: err,
      latencyMs: Date.now() - start,
    });
    diagnosticsService.log('WARN', 'GeminiVerify', err);
    return { verified: false, status: 'NOT_CONFIGURED', model: GEMINI_MODEL, latencyMs: Date.now() - start, error: err };
  }

  const tryModels = [GEMINI_MODEL, GEMINI_FALLBACK_MODEL];
  let lastErr: unknown = null;

  for (const modelName of tryModels) {
    try {
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Gemini verification timed out after 8000ms')), 8000),
      );
      const res = await Promise.race([
        ai.models.generateContent({
          model: modelName,
          contents: 'Respond with exactly the single word OK.',
        }),
        timeoutPromise,
      ]);
      const text = (res.text ?? '').trim();
      if (!text) throw new Error('Gemini returned empty verification text.');

      const latencyMs = Date.now() - start;
      diagnosticsService.updateProvider('gemini', {
        status: 'CONNECTED',
        configuredViaEnv: true,
        lastSuccessAt: new Date().toISOString(),
        lastError: null,
        latencyMs,
      });
      diagnosticsService.log('INFO', 'GeminiVerify', `Verified Gemini (${modelName}) connectivity in ${latencyMs}ms.`);
      return { verified: true, status: 'CONNECTED', model: modelName, latencyMs };
    } catch (err) {
      lastErr = err;
      if (modelName === GEMINI_MODEL && isQuotaOrRateLimitError(err)) {
        diagnosticsService.log(
          'WARN',
          'GeminiVerify',
          `${GEMINI_MODEL} hit quota limit; retrying live verification with ${GEMINI_FALLBACK_MODEL}.`,
        );
        continue;
      }
      break;
    }
  }

  const msg = formatGeminiError(lastErr);
  const latencyMs = Date.now() - start;
  diagnosticsService.updateProvider('gemini', {
    status: 'FAILED',
    configuredViaEnv: true,
    lastError: msg,
    latencyMs,
  });
  diagnosticsService.log('ERROR', 'GeminiVerify', `Gemini verification failed: ${msg}`);
  return { verified: false, status: 'FAILED', model: GEMINI_MODEL, latencyMs, error: msg };
}

function lastValid(arr: (number | null)[]): number | null {
  for (let i = arr.length - 1; i >= 0; i--) {
    if (arr[i] !== null && Number.isFinite(arr[i]!)) return arr[i]!;
  }
  return null;
}

function validAtOffset(arr: (number | null)[], offsetFromEnd: number): number | null {
  const idx = arr.length - 1 - offsetFromEnd;
  if (idx < 0 || idx >= arr.length) return null;
  const v = arr[idx];
  return v !== null && Number.isFinite(v) ? v : null;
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

function runGuardedAgent(
  id: number,
  key: string,
  name: string,
  role: string,
  weight: number,
  fn: () => Omit<AgentReport, 'id' | 'key' | 'name' | 'role' | 'weight'>,
): AgentReport {
  try {
    const out = fn();
    return { id, key, name, role, weight, ...out };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    diagnosticsService.log('ERROR', `Agent-${id}`, `${name} failed: ${msg}`);
    return {
      id,
      key,
      name,
      role,
      status: 'FAILED',
      stance: 'WAIT',
      score: 0,
      weight: 0,
      confidence: 0,
      summary: `Agent execution error: ${msg}`,
      metrics: [{ label: 'Error', value: 'Execution Failed' }],
      signals: [`Diagnostic error: ${msg}`],
      dataSourceNote: 'Agent execution failed',
      error: msg,
    };
  }
}

export function runEightQuantitativeAgents(
  chart: ChartPayload,
  gex: GexProfile,
  portfolio: PortfolioSnapshot,
): {
  agents: AgentReport[];
  decisionBreakdown: MasterDecisionBreakdown;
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
  const lastCandle = candles[n - 1];
  const prevCandle = candles[Math.max(0, n - 2)];

  const ema20 = lastValid(indicators.ema20) ?? spot;
  const ema20Prev5 = validAtOffset(indicators.ema20, 5) ?? ema20;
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

  // Volume confirmation & Volume Spike Detection (ratio + z-score)
  const volSamples = recent20.map((c) => c.volume);
  const avgVol = volSamples.reduce((a, b) => a + b, 0) / Math.max(volSamples.length, 1);
  const volVar = volSamples.reduce((a, v) => a + Math.pow(v - avgVol, 2), 0) / Math.max(volSamples.length, 1);
  const volStd = Math.sqrt(volVar);
  const lastVol = lastCandle?.volume ?? avgVol;
  const volRatio = avgVol > 0 ? lastVol / avgVol : 1;
  const volZScore = volStd > 0 ? (lastVol - avgVol) / volStd : 0;
  const isVolumeSpike = volRatio >= 1.8 || volZScore >= 2.0;
  const lastBarBullish = lastCandle ? lastCandle.close >= lastCandle.open : true;

  const volumeState: MasterDecisionBreakdown['volumeState'] = isVolumeSpike
    ? lastBarBullish
      ? 'SPIKE_BULLISH'
      : 'SPIKE_BEARISH'
    : volRatio >= 1.05
      ? 'CONFIRMED'
      : 'WEAK_VOLUME';

  // EMA20/EMA50 Trend Confirmation (alignment + slope + spot position)
  const ema20SlopePct = ema20Prev5 > 0 ? ((ema20 - ema20Prev5) / ema20Prev5) * 100 : 0;
  const emaTrendState: MasterDecisionBreakdown['emaTrendState'] =
    ema20 > ema50 && spot > ema20 && ema20SlopePct >= 0
      ? 'BULLISH_CONFIRMED'
      : ema20 < ema50 && spot < ema20 && ema20SlopePct <= 0
        ? 'BEARISH_CONFIRMED'
        : 'MIXED_CROSSOVER';

  // 1. Market Analysis Agent (Weight 0.24)
  const agent1 = runGuardedAgent(
    1,
    'market_analysis',
    'Market Analysis Agent',
    'EMA20/EMA50 Trend Confirmation, Price Action & Volatility',
    0.24,
    () => {
      let mktScore = 0;
      if (emaTrendState === 'BULLISH_CONFIRMED') mktScore += 48;
      else if (emaTrendState === 'BEARISH_CONFIRMED') mktScore -= 48;
      else {
        mktScore += spot > ema20 ? 12 : -12;
        mktScore += ema20 > ema50 ? 10 : -10;
      }
      if (trend20Pct > 1.0) mktScore += 22;
      else if (trend20Pct < -1.0) mktScore -= 22;
      if (spot > sma200) mktScore += 10;
      else mktScore -= 10;

      const volRegime = atrPct > 2.5 ? 'Elevated Volatility' : atrPct < 0.6 ? 'Compressed Volatility' : 'Normal Volatility';
      return {
        status: 'WORKING',
        stance: stanceFromScore(mktScore),
        score: mktScore,
        confidence: Math.min(92, 58 + Math.round(Math.abs(mktScore) * 0.38)),
        summary:
          emaTrendState === 'BULLISH_CONFIRMED'
            ? `Confirmed uptrend: Spot (${spot.toFixed(dec)}) holds above rising EMA20 (${ema20.toFixed(dec)}) > EMA50 (${ema50.toFixed(dec)}) (+${trend20Pct.toFixed(2)}% over 20 bars).`
            : emaTrendState === 'BEARISH_CONFIRMED'
              ? `Confirmed downtrend: Spot (${spot.toFixed(dec)}) trades below falling EMA20 (${ema20.toFixed(dec)}) < EMA50 (${ema50.toFixed(dec)}) (${trend20Pct.toFixed(2)}% over 20 bars).`
              : `Mixed EMA20/EMA50 structure: Spot ${spot >= ema20 ? 'above' : 'below'} EMA20 (${ema20.toFixed(dec)}), while EMA20 is ${ema20 >= ema50 ? 'above' : 'below'} EMA50 (${ema50.toFixed(dec)}).`,
        metrics: [
          { label: 'EMA20/50 State', value: emaTrendState.replace('_', ' ') },
          { label: 'EMA20 Slope (5b)', value: `${ema20SlopePct >= 0 ? '+' : ''}${ema20SlopePct.toFixed(2)}%` },
          { label: 'ATR (14)', value: `${atr.toFixed(dec)} (${atrPct.toFixed(2)}%)` },
          { label: '20-Bar Move', value: `${trend20Pct >= 0 ? '+' : ''}${trend20Pct.toFixed(2)}%` },
        ],
        signals: [
          spot > sma200 ? `Above long-term SMA (${sma200.toFixed(dec)})` : `Below long-term SMA (${sma200.toFixed(dec)})`,
          `Volatility Regime: ${volRegime}`,
        ],
        dataSourceNote: `${chart.dataMode} · ${chart.provider}`,
      };
    },
  );

  // 2. Technical Analysis Agent (Weight 0.24) — with Volume Spike Detection
  const agent2 = runGuardedAgent(
    2,
    'technical_analysis',
    'Technical Analysis Agent',
    'RSI, MACD, VWAP, Volume Confirmation & Spike Detection',
    0.24,
    () => {
      let techScore = 0;
      if (rsi > 52 && rsi < 70) techScore += 24;
      else if (rsi >= 70) techScore -= 16;
      else if (rsi < 48 && rsi > 30) techScore -= 24;
      else if (rsi <= 30) techScore += 16;

      if (macdHist > 0 && macd > macdSig) techScore += 24;
      else if (macdHist < 0 && macd < macdSig) techScore -= 24;

      if (spot > vwap) techScore += 16;
      else techScore -= 16;

      if (volumeState === 'SPIKE_BULLISH') techScore += 24;
      else if (volumeState === 'SPIKE_BEARISH') techScore -= 24;
      else if (volumeState === 'CONFIRMED') techScore += lastBarBullish ? 8 : -8;

      return {
        status: 'WORKING',
        stance: stanceFromScore(techScore),
        score: techScore,
        confidence: Math.min(92, 56 + Math.round(Math.abs(techScore) * 0.36)),
        summary: `RSI(14) at ${rsi.toFixed(1)}, MACD histogram ${macdHist >= 0 ? 'positive' : 'negative'}, spot ${spot >= vwap ? 'above' : 'below'} VWAP, volume ${volRatio.toFixed(2)}x avg (${volumeState.replace('_', ' ')}).`,
        metrics: [
          { label: 'RSI (14)', value: rsi.toFixed(1) },
          { label: 'MACD Hist', value: macdHist.toFixed(Math.min(dec, 4)) },
          { label: 'Volume Ratio', value: `${volRatio.toFixed(2)}x (z=${volZScore.toFixed(1)})` },
          { label: 'Volume Signal', value: volumeState.replace('_', ' ') },
        ],
        signals: [
          isVolumeSpike
            ? `Volume spike detected (${volRatio.toFixed(2)}x 20-bar mean) on a ${lastBarBullish ? 'bullish' : 'bearish'} bar.`
            : volRatio < 0.85
              ? `Low volume warning (${volRatio.toFixed(2)}x mean) — breakout follow-through risk.`
              : `Normal volume participation (${volRatio.toFixed(2)}x mean).`,
          macd > macdSig ? 'MACD line above signal line' : 'MACD line below signal line',
          spot >= vwap ? `Holding above VWAP (${vwap.toFixed(dec)})` : `Pressured below VWAP (${vwap.toFixed(dec)})`,
        ],
        dataSourceNote: `Computed on ${candles.length} validated candles`,
      };
    },
  );

  // 3. Support & Resistance Agent (Weight 0.18) — Breakout & Rejection Detection
  const supports = zones
    .filter((z) => z.midPrice < spot)
    .sort((a, b) => b.midPrice - a.midPrice);
  const resistances = zones
    .filter((z) => z.midPrice >= spot)
    .sort((a, b) => a.midPrice - b.midPrice);
  const nearestSup = supports[0]?.midPrice ?? roundTo(spot - atr * 1.8, dec);
  const nearestRes = resistances[0]?.midPrice ?? roundTo(spot + atr * 1.8, dec);

  let srActionState: MasterDecisionBreakdown['srActionState'] = 'MID_RANGE';
  if (lastCandle && prevCandle) {
    const brokeUp = prevCandle.close <= nearestRes && lastCandle.close > nearestRes;
    const brokeDown = prevCandle.close >= nearestSup && lastCandle.close < nearestSup;
    const rejectedSup =
      lastCandle.low <= nearestSup * 1.003 &&
      lastCandle.close > nearestSup &&
      (lastCandle.close - lastCandle.low) > Math.abs(lastCandle.close - lastCandle.open) * 1.1;
    const rejectedRes =
      lastCandle.high >= nearestRes * 0.997 &&
      lastCandle.close < nearestRes &&
      (lastCandle.high - lastCandle.close) > Math.abs(lastCandle.close - lastCandle.open) * 1.1;

    if (brokeUp) srActionState = 'BREAKOUT_UP';
    else if (brokeDown) srActionState = 'BREAKDOWN_DOWN';
    else if (rejectedSup) srActionState = 'SUPPORT_REJECTION';
    else if (rejectedRes) srActionState = 'RESISTANCE_REJECTION';
  }

  const agent3 = runGuardedAgent(
    3,
    'support_resistance',
    'Support & Resistance Agent',
    'S/R Breakout, Rejection & Supply/Demand Zone Detection',
    0.18,
    () => {
      const distToSup = ((spot - nearestSup) / spot) * 100;
      const distToRes = ((nearestRes - spot) / spot) * 100;
      let srScore = 0;

      if (srActionState === 'BREAKOUT_UP') srScore = isVolumeSpike ? 62 : 40;
      else if (srActionState === 'BREAKDOWN_DOWN') srScore = isVolumeSpike ? -62 : -40;
      else if (srActionState === 'SUPPORT_REJECTION') srScore = 44;
      else if (srActionState === 'RESISTANCE_REJECTION') srScore = -44;
      else if (distToSup < distToRes * 0.6) srScore = 24;
      else if (distToRes < distToSup * 0.6) srScore = -24;

      return {
        status: 'WORKING',
        stance: stanceFromScore(srScore),
        score: srScore,
        confidence: Math.min(90, 62 + zones.length * 4),
        summary: `Structural state: ${srActionState.replace('_', ' ')}. Nearest support ${nearestSup.toFixed(dec)} (-${distToSup.toFixed(2)}%) vs resistance ${nearestRes.toFixed(dec)} (+${distToRes.toFixed(2)}%).`,
        metrics: [
          { label: 'Structure Event', value: srActionState.replace('_', ' ') },
          { label: 'Nearest Support', value: nearestSup.toFixed(dec) },
          { label: 'Nearest Resistance', value: nearestRes.toFixed(dec) },
          { label: 'Zones Active', value: `${zones.length}` },
        ],
        signals: [
          srActionState === 'BREAKOUT_UP'
            ? `Bullish resistance breakout above ${nearestRes.toFixed(dec)}`
            : srActionState === 'BREAKDOWN_DOWN'
              ? `Bearish support breakdown below ${nearestSup.toFixed(dec)}`
              : srActionState === 'SUPPORT_REJECTION'
                ? `Lower-wick buying rejection off support (${nearestSup.toFixed(dec)})`
                : srActionState === 'RESISTANCE_REJECTION'
                  ? `Upper-wick selling rejection off resistance (${nearestRes.toFixed(dec)})`
                  : `Trading mid-range between ${nearestSup.toFixed(dec)} and ${nearestRes.toFixed(dec)}`,
        ],
        dataSourceNote: 'Multi-pivot swing clustering & candle wick analysis',
      };
    },
  );

  // 4. GEX & Options Agent — Low-confidence / Modelled GEX strictly SUPPORTING ONLY (weight = 0)
  const gexIsLive = gex.dataMode === 'LIVE_OPTIONS';
  const agent4 = runGuardedAgent(
    4,
    'gex_options',
    'GEX & Options Agent',
    'Gamma Exposure, Flip Level, Call/Put Walls & Delta',
    gexIsLive ? 0.1 : 0,
    () => {
      let gexScore = 0;
      if (gex.regime === 'POSITIVE_GAMMA' && spot > gex.gammaFlipLevel) gexScore = 24;
      else if (gex.regime === 'NEGATIVE_GAMMA' && spot < gex.gammaFlipLevel) gexScore = -28;
      else gexScore = Math.round(gex.netDeltaExposure > 0 ? 10 : -10);

      return {
        status: gexIsLive ? 'WORKING' : 'NOT_CONFIGURED',
        supportingOnly: !gexIsLive,
        stance: gexIsLive ? stanceFromScore(gexScore) : 'NEUTRAL',
        score: gexIsLive ? gexScore : 0,
        confidence: gexIsLive ? 84 : 42,
        summary: gexIsLive
          ? `Live options GEX (${gex.regime.replace('_', ' ')}): Call Wall ${gex.callWall.toFixed(dec)}, Put Wall ${gex.putWall.toFixed(dec)}.`
          : `Supporting info only (live OPRA options feed not configured). Volatility-modelled Gamma Flip near ${gex.gammaFlipLevel.toFixed(dec)}; excluded from directional vote weight.`,
        metrics: [
          { label: 'Net GEX', value: `${gex.netTotalGex >= 0 ? '+' : ''}$${gex.netTotalGex.toFixed(1)}M` },
          { label: 'Gamma Flip', value: gex.gammaFlipLevel.toFixed(dec) },
          { label: 'Call / Put Wall', value: `${gex.callWall.toFixed(dec)} / ${gex.putWall.toFixed(dec)}` },
          { label: 'Engine Weight', value: gexIsLive ? '10% Active' : '0% (Supporting Only)' },
        ],
        signals: [
          gex.regimeSummary,
          !gexIsLive
            ? 'Low-confidence modelled GEX is strictly informational and will not trigger or block directional trades.'
            : 'Live exchange options chain active.',
        ],
        dataSourceNote: gexIsLive ? 'Live OPRA Options Chain' : 'Modelled Surface — Supporting Info Only',
      };
    },
  );

  // 5. Smart Money Agent (Weight 0.18)
  const agent5 = runGuardedAgent(
    5,
    'smart_money',
    'Smart Money Agent',
    'BOS, CHoCH, Fair Value Gaps, Order Blocks & Sweeps',
    0.18,
    () => {
      const recentSmc = smartMoney.slice(-6);
      const bullSmc = recentSmc.filter((e) => e.direction === 'BULLISH').length;
      const bearSmc = recentSmc.filter((e) => e.direction === 'BEARISH').length;
      const smcScore = Math.max(-75, Math.min(75, (bullSmc - bearSmc) * 18));
      const latestSmc = recentSmc[recentSmc.length - 1];

      return {
        status: 'WORKING',
        stance: stanceFromScore(smcScore),
        score: smcScore,
        confidence: Math.min(88, 54 + recentSmc.length * 5),
        summary: latestSmc
          ? `Latest structure footprint: ${latestSmc.label} near ${latestSmc.price.toFixed(dec)} (${bullSmc} bullish vs ${bearSmc} bearish footprints).`
          : 'No decisive BOS, CHoCH, FVG, or Order Block displacement in the recent window.',
        metrics: [
          { label: 'Bullish Events', value: `${bullSmc}` },
          { label: 'Bearish Events', value: `${bearSmc}` },
          { label: 'Latest Event', value: latestSmc ? latestSmc.label : 'None' },
        ],
        signals:
          recentSmc.length > 0
            ? recentSmc.slice(-3).map((e) => `${e.label} @ ${e.price.toFixed(dec)}`)
            : ['Await clean structural displacement or liquidity sweep.'],
        dataSourceNote: 'Institutional price-action footprint scanner',
      };
    },
  );

  // Weighted Composite Score across core directional modules (Agents 1, 2, 3, 5 + Live GEX if live)
  const coreAgents = [agent1, agent2, agent3, agent5, ...(gexIsLive ? [agent4] : [])];
  const totalWeight = coreAgents.reduce((acc, a) => acc + a.weight, 0) || 1;
  const weightedScore = Math.round(
    coreAgents.reduce((acc, a) => acc + a.score * a.weight, 0) / totalWeight,
  );
  const bullishConfirmations = coreAgents.filter((a) => a.stance === 'BULLISH').length;
  const bearishConfirmations = coreAgents.filter((a) => a.stance === 'BEARISH').length;

  // Detect Critical Conflicts
  const conflictReasons: string[] = [];
  if (quote.freshness === 'STALE' || !quote.validated) {
    conflictReasons.push('Market data is stale or failed validation — trading safely paused.');
  }
  if (emaTrendState === 'BEARISH_CONFIRMED' && agent2.stance === 'BULLISH') {
    conflictReasons.push('Critical conflict: EMA20/EMA50 trend is confirmed bearish while RSI/MACD technicals are bullish.');
  }
  if (emaTrendState === 'BULLISH_CONFIRMED' && agent2.stance === 'BEARISH') {
    conflictReasons.push('Critical conflict: EMA20/EMA50 trend is confirmed bullish while RSI/MACD technicals are bearish.');
  }
  if (bullishConfirmations >= 2 && bearishConfirmations >= 2) {
    conflictReasons.push(`Critical split across core agents (${bullishConfirmations} Bullish vs ${bearishConfirmations} Bearish).`);
  }
  if (weightedScore > 0 && srActionState === 'RESISTANCE_REJECTION') {
    conflictReasons.push(`Bullish bias conflicts with active rejection at overhead resistance (${nearestRes.toFixed(dec)}).`);
  }
  if (weightedScore < 0 && srActionState === 'SUPPORT_REJECTION') {
    conflictReasons.push(`Bearish bias conflicts with active buying rejection at support (${nearestSup.toFixed(dec)}).`);
  }
  if (decisionConfig.requireVolumeConfirmation && volumeState === 'WEAK_VOLUME') {
    conflictReasons.push(`Volume confirmation required but current volume is weak (${volRatio.toFixed(2)}x average).`);
  }

  const criticalConflictDetected = conflictReasons.length > 0;
  const avgCoreConfidence = Math.round(
    coreAgents.reduce((acc, a) => acc + a.confidence, 0) / Math.max(coreAgents.length, 1),
  );

  // 6. Risk Management Agent (Weight 0.08)
  const riskCfg = portfolio.riskConfig;
  const equity = portfolio.totalEquity;
  const riskAmountUsd = roundTo(equity * (riskCfg.riskPerTradePercent / 100), 2);
  const stopDist = Math.max(atr * 1.45, spot * 0.005);
  const isLongBias = weightedScore >= 0;
  const stopLoss = roundTo(isLongBias ? spot - stopDist : spot + stopDist, dec);
  const target1 = roundTo(isLongBias ? spot + stopDist * 1.5 : spot - stopDist * 1.5, dec);
  const target2 = roundTo(
    isLongBias ? spot + stopDist * riskCfg.defaultRiskReward : spot - stopDist * riskCfg.defaultRiskReward,
    dec,
  );
  const target3 = roundTo(isLongBias ? spot + stopDist * 3.0 : spot - stopDist * 3.0, dec);
  const positionSize = Number((riskAmountUsd / Math.max(stopDist, 0.00001)).toFixed(dec > 3 ? 2 : 4));
  const positionNotional = roundTo(positionSize * spot, 2);

  const dailyLossPct =
    portfolio.dailyRealizedPnl < 0 ? (Math.abs(portfolio.dailyRealizedPnl) / portfolio.startingBalance) * 100 : 0;
  const hasDuplicate = riskCfg.preventDuplicatePositions && portfolio.positions.some((p) => p.symbol === quote.symbol);
  const riskHealthy =
    dailyLossPct < riskCfg.maxDailyLossPercent &&
    portfolio.currentDrawdownPercent < riskCfg.maxDrawdownPercent &&
    portfolio.positions.length < riskCfg.maxOpenPositions &&
    !hasDuplicate;

  if (!riskHealthy) {
    conflictReasons.push(
      hasDuplicate
        ? `An open paper position already exists for ${quote.symbol} (duplicate prevention active).`
        : 'Account risk guardrails (daily loss, drawdown, or max open positions) prevent new exposure.',
    );
  }

  const agent6 = runGuardedAgent(
    6,
    'risk_management',
    'Risk Management Agent',
    'Position Sizing, Stop Loss, Take Profit & Portfolio Guardrails',
    0.08,
    () => ({
      status: 'WORKING',
      stance: riskHealthy ? (weightedScore >= 18 ? 'BULLISH' : weightedScore <= -18 ? 'BEARISH' : 'NEUTRAL') : 'WAIT',
      score: riskHealthy ? (weightedScore >= 18 ? 15 : weightedScore <= -18 ? -15 : 0) : 0,
      confidence: 95,
      summary: riskHealthy
        ? `Risk guardrails clear. Max risk $${riskAmountUsd.toFixed(2)} (${riskCfg.riskPerTradePercent}%) sizes ${positionSize} units at 1:${riskCfg.defaultRiskReward.toFixed(1)} primary R:R.`
        : hasDuplicate
          ? `Duplicate position guard active for ${quote.symbol}. Manage existing open trade before adding.`
          : 'Portfolio risk limits are at threshold — standing aside to protect virtual capital.',
      metrics: [
        { label: 'Risk Budget', value: `$${riskAmountUsd.toFixed(2)} (${riskCfg.riskPerTradePercent}%)` },
        { label: 'Auto Size', value: `${positionSize} units` },
        { label: 'Daily Loss', value: `${dailyLossPct.toFixed(2)}% / ${riskCfg.maxDailyLossPercent}%` },
        { label: 'Drawdown', value: `${portfolio.currentDrawdownPercent.toFixed(2)}% / ${riskCfg.maxDrawdownPercent}%` },
      ],
      signals: [
        `ATR Stop Loss: ${stopLoss.toFixed(dec)}`,
        `Targets: T1 ${target1.toFixed(dec)} · T2 ${target2.toFixed(dec)} · T3 ${target3.toFixed(dec)}`,
        riskHealthy ? 'All paper risk rules satisfied.' : 'Risk gate blocking new entries.',
      ],
      dataSourceNote: `Paper Equity $${equity.toFixed(2)} (Virtual Only)`,
    }),
  );

  // Master Deterministic Verdict (Conflict Resolution + Configurable Thresholds)
  let deterministicVerdict: TradeDecision = 'NO TRADE';
  let verdictRationale = '';

  if (decisionConfig.blockOnCriticalConflict && criticalConflictDetected) {
    deterministicVerdict = 'NO TRADE';
    verdictRationale = `NO TRADE enforced by Master Decision Engine: ${conflictReasons[0]}`;
  } else if (!riskHealthy) {
    deterministicVerdict = 'NO TRADE';
    verdictRationale = 'NO TRADE enforced: Account risk guardrails or duplicate position rule active.';
  } else if (avgCoreConfidence < decisionConfig.minConfidenceThreshold) {
    deterministicVerdict = 'NO TRADE';
    verdictRationale = `NO TRADE: Average core confidence (${avgCoreConfidence}%) is below your configured minimum threshold (${decisionConfig.minConfidenceThreshold}%).`;
  } else if (bullishConfirmations >= decisionConfig.minConfirmationsRequired && weightedScore >= 20) {
    deterministicVerdict = 'BUY';
    verdictRationale = `BUY confirmed: ${bullishConfirmations}/${coreAgents.length} core modules bullish (min ${decisionConfig.minConfirmationsRequired}), weighted score +${weightedScore}, zero critical indicator conflicts.`;
  } else if (bearishConfirmations >= decisionConfig.minConfirmationsRequired && weightedScore <= -20) {
    deterministicVerdict = 'SELL';
    verdictRationale = `SELL confirmed: ${bearishConfirmations}/${coreAgents.length} core modules bearish (min ${decisionConfig.minConfirmationsRequired}), weighted score ${weightedScore}, zero critical indicator conflicts.`;
  } else {
    deterministicVerdict = 'NO TRADE';
    verdictRationale = `NO TRADE: Insufficient directional consensus (${bullishConfirmations} Bullish / ${bearishConfirmations} Bearish; ${decisionConfig.minConfirmationsRequired} required, weighted score ${weightedScore}).`;
  }

  // 7. Entry Confirmation Agent (Gatekeeper)
  const agent7 = runGuardedAgent(
    7,
    'entry_confirmation',
    'Entry Confirmation Agent',
    'Weighted Confluence & Conflict Resolution Gatekeeper',
    0,
    () => ({
      status: 'WORKING',
      stance: deterministicVerdict === 'BUY' ? 'BULLISH' : deterministicVerdict === 'SELL' ? 'BEARISH' : 'WAIT',
      score: deterministicVerdict === 'BUY' ? 55 : deterministicVerdict === 'SELL' ? -55 : 0,
      confidence: avgCoreConfidence,
      summary: verdictRationale,
      metrics: [
        { label: 'Engine Gate', value: deterministicVerdict },
        { label: 'Weighted Score', value: `${weightedScore > 0 ? '+' : ''}${weightedScore}` },
        { label: 'Confirmations', value: `${Math.max(bullishConfirmations, bearishConfirmations)}/${decisionConfig.minConfirmationsRequired} req` },
        { label: 'Conflicts', value: criticalConflictDetected ? `${conflictReasons.length} Active` : 'None' },
      ],
      signals:
        conflictReasons.length > 0
          ? conflictReasons
          : [
              `All ${decisionConfig.minConfirmationsRequired}+ confirmation requirements checked cleanly.`,
              `Entry Zone: ${roundTo(spot - atr * 0.25, dec).toFixed(dec)} – ${roundTo(spot + atr * 0.25, dec).toFixed(dec)}`,
            ],
      dataSourceNote: 'Master Decision Engine Gate',
    }),
  );

  // 8. Strategy & Performance Agent (Weight 0.08)
  const agent8 = runGuardedAgent(
    8,
    'strategy_performance',
    'Strategy & Performance Agent',
    'Paper Ledger Win Rate, Realized/Unrealized P&L & Expectancy',
    0.08,
    () => {
      const hasHistory = portfolio.totalClosedTrades > 0;
      const perfScore = !hasHistory
        ? 0
        : portfolio.winRate >= 55 && portfolio.profitFactor >= 1.3
          ? 22
          : portfolio.winRate < 40
            ? -22
            : 0;

      return {
        status: 'WORKING',
        stance: !hasHistory ? 'NEUTRAL' : stanceFromScore(perfScore),
        score: perfScore,
        confidence: hasHistory ? Math.min(92, 52 + portfolio.totalClosedTrades * 4) : 45,
        summary: hasHistory
          ? `Tracked ${portfolio.totalClosedTrades} closed paper trades: ${portfolio.winRate.toFixed(1)}% win rate, ${portfolio.profitFactor.toFixed(2)} profit factor, realized ${portfolio.realizedPnl >= 0 ? '+' : ''}$${portfolio.realizedPnl.toFixed(2)}, unrealized ${portfolio.unrealizedPnl >= 0 ? '+' : ''}$${portfolio.unrealizedPnl.toFixed(2)}.`
          : `Paper ledger active ($10,000 starting virtual balance, ${portfolio.positions.length} open positions, unrealized ${portfolio.unrealizedPnl >= 0 ? '+' : ''}$${portfolio.unrealizedPnl.toFixed(2)}). Execute & close simulated trades to build empirical win-rate metrics.`,
        metrics: [
          { label: 'Closed Trades', value: `${portfolio.totalClosedTrades}` },
          { label: 'Win Rate', value: hasHistory ? `${portfolio.winRate.toFixed(1)}%` : 'No Closed' },
          { label: 'Realized P&L', value: `${portfolio.realizedPnl >= 0 ? '+' : ''}$${portfolio.realizedPnl.toFixed(2)}` },
          { label: 'Unrealized P&L', value: `${portfolio.unrealizedPnl >= 0 ? '+' : ''}$${portfolio.unrealizedPnl.toFixed(2)}` },
        ],
        signals: [
          hasHistory
            ? `Avg Win $${portfolio.avgWinUsd.toFixed(2)} vs Avg Loss $${portfolio.avgLossUsd.toFixed(2)} (PF ${portfolio.profitFactor.toFixed(2)})`
            : 'Never fabricates historical performance when closed trade count is 0.',
          `Open Positions: ${portfolio.positions.length} / ${riskCfg.maxOpenPositions} max`,
        ],
        dataSourceNote: 'Live Paper Trading Ledger',
      };
    },
  );

  const agents = [agent1, agent2, agent3, agent4, agent5, agent6, agent7, agent8];

  const decisionBreakdown: MasterDecisionBreakdown = {
    weightedScore,
    bullishConfirmations,
    bearishConfirmations,
    minConfirmationsRequired: decisionConfig.minConfirmationsRequired,
    minConfidenceThreshold: decisionConfig.minConfidenceThreshold,
    criticalConflictDetected,
    conflictReasons,
    emaTrendState,
    volumeState,
    srActionState,
    gexModeNote: gexIsLive
      ? 'Live OPRA options GEX active (10% weight)'
      : 'Modelled GEX treated strictly as 0%-weight supporting context',
    deterministicVerdict,
    verdictRationale,
  };

  return {
    agents,
    decisionBreakdown,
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
      suggestedDirection: deterministicVerdict,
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

  const { agents, decisionBreakdown, quantLevels } = runEightQuantitativeAgents(chart, gex, portfolio);

  const agentConsensus = {
    bullish: agents.filter((a) => a.stance === 'BULLISH').length,
    bearish: agents.filter((a) => a.stance === 'BEARISH').length,
    neutral: agents.filter((a) => a.stance === 'NEUTRAL').length,
    wait: agents.filter((a) => a.stance === 'WAIT').length,
  };

  const ai = getGeminiClient();

  if (!ai) {
    const errMsg =
      'GEMINI_API_KEY is not configured in the server environment. Configure it in Settings > Secrets to enable Gemini Master AI review.';
    diagnosticsService.updateProvider('gemini', {
      status: 'NOT_CONFIGURED',
      configuredViaEnv: false,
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
        opposingReasons: [errMsg, ...decisionBreakdown.conflictReasons],
        executiveSummary: decisionBreakdown.verdictRationale,
        agentConsensus,
        decisionBreakdown,
        aiEngine: {
          provider: 'UNAVAILABLE',
          model: GEMINI_MODEL,
          verified: false,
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
      freshness: chart.quote.freshness,
      spotPrice: chart.quote.price,
      change24hPercent: chart.quote.changePercent,
      accountEquityUsd: portfolio.totalEquity,
      riskConfig: portfolio.riskConfig,
      masterDecisionEngine: decisionBreakdown,
      quantitativeBaselineLevels: quantLevels,
      eightAgentReports: agents.map((a) => ({
        id: a.id,
        name: a.name,
        status: a.status,
        weight: a.weight,
        supportingOnly: Boolean(a.supportingOnly),
        stance: a.stance,
        score: a.score,
        confidence: a.confidence,
        summary: a.summary,
        metrics: a.metrics,
        signals: a.signals,
      })),
    };

    const invokeGemini = async (modelName: string) => {
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Gemini Master AI request timed out after 18000ms')), 18000),
      );
      return Promise.race([
        ai.models.generateContent({
          model: modelName,
          contents: `Review these eight independent agent reports and the Master Decision Engine conflict breakdown for ${chart.symbol} (${timeframe}) and output ONE final JSON trade verdict.\n\nDATA:\n${JSON.stringify(promptPayload, null, 2)}`,
          config: {
            systemInstruction:
              'You are the Master AI Chief Risk & Trading Officer inside TRADING JARVIS AI (strictly PAPER TRADING ONLY). ' +
              'Coordinate all eight agents objectively. HARD RULES: ' +
              '1) If masterDecisionEngine.criticalConflictDetected is true or masterDecisionEngine.deterministicVerdict is "NO TRADE", you MUST output "NO TRADE" and clearly explain the exact indicator/agent conflict or missing confirmation. ' +
              '2) Treat supportingOnly (modelled GEX) strictly as background context, never as a primary directional trigger. ' +
              '3) Never promise profits or fabricate performance metrics. ' +
              '4) Ensure SL and Targets 1, 2, 3 are mathematically consistent with BUY (SL < Entry < T1 < T2 < T3) or SELL (T3 < T2 < T1 < Entry < SL).',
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
                supportingReasons: { type: Type.ARRAY, items: { type: Type.STRING } },
                opposingReasons: { type: Type.ARRAY, items: { type: Type.STRING } },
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
        }),
        timeoutPromise,
      ]);
    };

    let activeModel = GEMINI_MODEL;
    let response;
    try {
      response = await invokeGemini(GEMINI_MODEL);
    } catch (primaryErr) {
      if (isQuotaOrRateLimitError(primaryErr)) {
        diagnosticsService.log(
          'WARN',
          'MasterAI',
          `${GEMINI_MODEL} hit quota limit for ${chart.symbol}; switching to ${GEMINI_FALLBACK_MODEL}.`,
        );
        activeModel = GEMINI_FALLBACK_MODEL;
        response = await invokeGemini(GEMINI_FALLBACK_MODEL);
      } else {
        throw primaryErr;
      }
    }

    const rawText = (response.text ?? '').trim();
    if (!rawText) throw new Error('Empty response received from Gemini Master AI model.');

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

    // Enforce deterministic safety guardrail so conflicting signals NEVER sneak through as BUY/SELL
    let finalDecision: TradeDecision =
      parsed.decision === 'BUY' || parsed.decision === 'SELL' ? parsed.decision : 'NO TRADE';
    if (
      (decisionConfig.blockOnCriticalConflict && decisionBreakdown.criticalConflictDetected) ||
      decisionBreakdown.deterministicVerdict === 'NO TRADE' ||
      parsed.confidenceScore < decisionConfig.minConfidenceThreshold
    ) {
      finalDecision = 'NO TRADE';
    }

    const dec = chart.quote.decimals;
    const entryPrice =
      Number.isFinite(parsed.entryPrice) && parsed.entryPrice > 0 ? roundTo(parsed.entryPrice, dec) : quantLevels.entryPrice;
    const stopLoss =
      Number.isFinite(parsed.stopLoss) && parsed.stopLoss > 0 ? roundTo(parsed.stopLoss, dec) : quantLevels.stopLoss;
    const stopDist = Math.max(Math.abs(entryPrice - stopLoss), entryPrice * 0.002);
    const positionSize = Number((quantLevels.riskAmountUsd / stopDist).toFixed(dec > 3 ? 2 : 4));

    diagnosticsService.updateProvider('gemini', {
      status: 'CONNECTED',
      configuredViaEnv: true,
      lastSuccessAt: new Date().toISOString(),
      lastError: null,
      latencyMs: Date.now() - start,
    });
    diagnosticsService.log(
      'INFO',
      'MasterAI',
      `Gemini synthesis verified for ${chart.symbol} (${timeframe}): ${finalDecision} (Conf ${parsed.confidenceScore}%, Score ${decisionBreakdown.weightedScore}) in ${Date.now() - start}ms.`,
    );

    return {
      symbol: chart.symbol,
      timeframe,
      quote: chart.quote,
      agents,
      master: {
        symbol: chart.symbol,
        timeframe,
        decision: finalDecision,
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
        decisionBreakdown,
        aiEngine: {
          provider: 'GEMINI',
          model: activeModel,
          verified: true,
        },
        dataMode: chart.dataMode,
        generatedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    const msg = formatGeminiError(err);
    diagnosticsService.updateProvider('gemini', {
      status: 'FAILED',
      configuredViaEnv: true,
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
        confidenceExplanation: `Gemini Master AI request failed: ${msg}`,
        supportingReasons: [],
        opposingReasons: [`Upstream Gemini API error: ${msg}`, ...decisionBreakdown.conflictReasons],
        executiveSummary:
          'All eight quantitative sub-agents executed, but Gemini Master AI review encountered an upstream error. Decision defaults safely to NO TRADE.',
        agentConsensus,
        decisionBreakdown,
        aiEngine: {
          provider: 'UNAVAILABLE',
          model: GEMINI_MODEL,
          verified: false,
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
  const { agents, decisionBreakdown, quantLevels } = runEightQuantitativeAgents(chart, gex, portfolio);
  return {
    symbol: chart.symbol,
    timeframe,
    quote: chart.quote,
    agents,
    decisionBreakdown,
    quantLevels,
  };
}
