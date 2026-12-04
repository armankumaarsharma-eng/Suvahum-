import type {
  GexHeatmapCell,
  GexProfile,
  GexStrikeRow,
  IndicatorSeries,
  OHLCVCandle,
  OrderFlowLevel,
  SmartMoneyEvent,
  SupportResistanceZone,
} from '../../src/types/trading.ts';

function roundTo(val: number, decimals = 4): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export function computeSMA(values: number[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return result;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) result[i] = sum / period;
  }
  return result;
}

export function computeEMA(values: number[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return result;
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let ema = sum / period;
  result[period - 1] = ema;
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    result[i] = ema;
  }
  return result;
}

export function computeRSI(closes: number[], period = 14): (number | null)[] {
  const result: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= period) return result;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  result[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    result[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return result;
}

export function computeMACD(closes: number[], fast = 12, slow = 26, signal = 9) {
  const emaFast = computeEMA(closes, fast);
  const emaSlow = computeEMA(closes, slow);
  const macdLine: (number | null)[] = closes.map((_, i) => {
    const f = emaFast[i];
    const s = emaSlow[i];
    return f !== null && s !== null ? f - s : null;
  });

  const validMacd: number[] = [];
  const validIndices: number[] = [];
  macdLine.forEach((v, idx) => {
    if (v !== null) {
      validMacd.push(v);
      validIndices.push(idx);
    }
  });

  const signalRaw = computeEMA(validMacd, signal);
  const macdSignal: (number | null)[] = new Array(closes.length).fill(null);
  signalRaw.forEach((v, idx) => {
    macdSignal[validIndices[idx]] = v;
  });

  const macdHistogram: (number | null)[] = closes.map((_, i) => {
    const m = macdLine[i];
    const s = macdSignal[i];
    return m !== null && s !== null ? m - s : null;
  });

  return { macdLine, macdSignal, macdHistogram };
}

export function computeATR(candles: OHLCVCandle[], period = 14): (number | null)[] {
  const result: (number | null)[] = new Array(candles.length).fill(null);
  if (candles.length <= period) return result;
  const trs: number[] = [candles[0].high - candles[0].low];
  for (let i = 1; i < candles.length; i++) {
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      candles[i].high - candles[i].low,
      Math.abs(candles[i].high - prevClose),
      Math.abs(candles[i].low - prevClose),
    );
    trs.push(tr);
  }
  let atr = trs.slice(0, period).reduce((a, b) => a + b, 0) / period;
  result[period - 1] = atr;
  for (let i = period; i < candles.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    result[i] = atr;
  }
  return result;
}

export function computeVWAP(candles: OHLCVCandle[]): (number | null)[] {
  let cumulativePV = 0;
  let cumulativeVol = 0;
  return candles.map((c) => {
    const typical = (c.high + c.low + c.close) / 3;
    const vol = Math.max(c.volume, 1);
    cumulativePV += typical * vol;
    cumulativeVol += vol;
    return cumulativeVol > 0 ? cumulativePV / cumulativeVol : typical;
  });
}

export function computeBollinger(closes: number[], period = 20, mult = 2) {
  const sma = computeSMA(closes, period);
  const bbUpper: (number | null)[] = new Array(closes.length).fill(null);
  const bbLower: (number | null)[] = new Array(closes.length).fill(null);
  for (let i = period - 1; i < closes.length; i++) {
    const mean = sma[i];
    if (mean === null) continue;
    let variance = 0;
    for (let j = i - period + 1; j <= i; j++) {
      variance += Math.pow(closes[j] - mean, 2);
    }
    const std = Math.sqrt(variance / period);
    bbUpper[i] = mean + mult * std;
    bbLower[i] = mean - mult * std;
  }
  return { bbUpper, bbLower };
}

export function computeIndicators(candles: OHLCVCandle[]): IndicatorSeries {
  const closes = candles.map((c) => c.close);
  const ema20 = computeEMA(closes, 20);
  const ema50 = computeEMA(closes, 50);
  const sma200 = computeSMA(closes, Math.min(200, Math.max(50, Math.floor(closes.length * 0.75))));
  const vwap = computeVWAP(candles);
  const rsi14 = computeRSI(closes, 14);
  const { macdLine, macdSignal, macdHistogram } = computeMACD(closes, 12, 26, 9);
  const atr14 = computeATR(candles, 14);
  const { bbUpper, bbLower } = computeBollinger(closes, 20, 2);

  return {
    ema20,
    ema50,
    sma200,
    vwap,
    rsi14,
    macdLine,
    macdSignal,
    macdHistogram,
    atr14,
    bbUpper,
    bbLower,
  };
}

export function detectSupportResistanceZones(
  candles: OHLCVCandle[],
  decimals: number,
): SupportResistanceZone[] {
  if (candles.length < 20) return [];
  const lastPrice = candles[candles.length - 1].close;
  const pivots: { price: number; kind: 'HIGH' | 'LOW' }[] = [];

  for (let i = 3; i < candles.length - 3; i++) {
    const c = candles[i];
    const isSwingHigh =
      c.high >= candles[i - 1].high &&
      c.high >= candles[i - 2].high &&
      c.high >= candles[i + 1].high &&
      c.high >= candles[i + 2].high;
    const isSwingLow =
      c.low <= candles[i - 1].low &&
      c.low <= candles[i - 2].low &&
      c.low <= candles[i + 1].low &&
      c.low <= candles[i + 2].low;
    if (isSwingHigh) pivots.push({ price: c.high, kind: 'HIGH' });
    if (isSwingLow) pivots.push({ price: c.low, kind: 'LOW' });
  }

  const tolerance = lastPrice * 0.0065;
  const clusters: { sum: number; min: number; max: number; count: number; highs: number; lows: number }[] = [];

  for (const p of pivots) {
    let matched = false;
    for (const cl of clusters) {
      const avg = cl.sum / cl.count;
      if (Math.abs(p.price - avg) <= tolerance) {
        cl.sum += p.price;
        cl.min = Math.min(cl.min, p.price);
        cl.max = Math.max(cl.max, p.price);
        cl.count += 1;
        if (p.kind === 'HIGH') cl.highs += 1;
        else cl.lows += 1;
        matched = true;
        break;
      }
    }
    if (!matched) {
      clusters.push({
        sum: p.price,
        min: p.price,
        max: p.price,
        count: 1,
        highs: p.kind === 'HIGH' ? 1 : 0,
        lows: p.kind === 'LOW' ? 1 : 0,
      });
    }
  }

  const zones: SupportResistanceZone[] = clusters
    .map((cl) => {
      const mid = cl.sum / cl.count;
      const pad = Math.max((cl.max - cl.min) / 2, lastPrice * 0.002);
      const isResistance = mid >= lastPrice;
      const type: SupportResistanceZone['type'] = isResistance
        ? cl.count >= 3
          ? 'SUPPLY'
          : 'RESISTANCE'
        : cl.count >= 3
          ? 'DEMAND'
          : 'SUPPORT';
      return {
        type,
        priceLow: roundTo(mid - pad, decimals),
        priceHigh: roundTo(mid + pad, decimals),
        midPrice: roundTo(mid, decimals),
        strength: Math.min(98, 42 + cl.count * 16),
        touches: cl.count,
      };
    })
    .sort((a, b) => Math.abs(a.midPrice - lastPrice) - Math.abs(b.midPrice - lastPrice));

  const supports = zones.filter((z) => z.midPrice < lastPrice).slice(0, 3);
  const resistances = zones.filter((z) => z.midPrice >= lastPrice).slice(0, 3);

  return [...resistances.reverse(), ...supports];
}

export function detectSmartMoney(candles: OHLCVCandle[], decimals: number): SmartMoneyEvent[] {
  const events: SmartMoneyEvent[] = [];
  if (candles.length < 25) return events;

  const recent = candles.slice(-60);
  let lastSwingHigh = recent[0].high;
  let lastSwingLow = recent[0].low;
  let trend: 'UP' | 'DOWN' = recent[recent.length - 1].close >= recent[0].close ? 'UP' : 'DOWN';

  for (let i = 3; i < recent.length - 2; i++) {
    const prev = recent[i - 1];
    const curr = recent[i];
    const next = recent[i + 1];

    // Fair Value Gap (3-candle imbalance)
    if (prev.high < next.low && (next.low - prev.high) / curr.close > 0.0018) {
      events.push({
        type: 'FVG',
        direction: 'BULLISH',
        price: roundTo((prev.high + next.low) / 2, decimals),
        priceBottom: roundTo(prev.high, decimals),
        priceTop: roundTo(next.low, decimals),
        time: curr.time,
        label: 'Bullish FVG',
      });
    } else if (prev.low > next.high && (prev.low - next.high) / curr.close > 0.0018) {
      events.push({
        type: 'FVG',
        direction: 'BEARISH',
        price: roundTo((prev.low + next.high) / 2, decimals),
        priceBottom: roundTo(next.high, decimals),
        priceTop: roundTo(prev.low, decimals),
        time: curr.time,
        label: 'Bearish FVG',
      });
    }

    // BOS & CHoCH structure breaks
    if (curr.close > lastSwingHigh) {
      const eventType = trend === 'DOWN' ? 'CHoCH' : 'BOS';
      events.push({
        type: eventType,
        direction: 'BULLISH',
        price: roundTo(lastSwingHigh, decimals),
        time: curr.time,
        label: eventType === 'CHoCH' ? 'Bullish CHoCH' : 'Bullish BOS',
      });
      trend = 'UP';
      lastSwingHigh = curr.high;
    } else if (curr.close < lastSwingLow) {
      const eventType = trend === 'UP' ? 'CHoCH' : 'BOS';
      events.push({
        type: eventType,
        direction: 'BEARISH',
        price: roundTo(lastSwingLow, decimals),
        time: curr.time,
        label: eventType === 'CHoCH' ? 'Bearish CHoCH' : 'Bearish BOS',
      });
      trend = 'DOWN';
      lastSwingLow = curr.low;
    }

    // Liquidity Sweep (wick beyond swing then closes back inside)
    if (curr.high > lastSwingHigh && curr.close < lastSwingHigh) {
      events.push({
        type: 'LIQUIDITY_SWEEP',
        direction: 'BEARISH',
        price: roundTo(curr.high, decimals),
        time: curr.time,
        label: 'Buy-Side Sweep',
      });
    } else if (curr.low < lastSwingLow && curr.close > lastSwingLow) {
      events.push({
        type: 'LIQUIDITY_SWEEP',
        direction: 'BULLISH',
        price: roundTo(curr.low, decimals),
        time: curr.time,
        label: 'Sell-Side Sweep',
      });
    }

    // Order Blocks (strong displacement after opposite candle)
    const currBody = Math.abs(curr.close - curr.open);
    const nextBody = Math.abs(next.close - next.open);
    if (curr.close < curr.open && next.close > next.open && nextBody > currBody * 1.7) {
      events.push({
        type: 'ORDER_BLOCK',
        direction: 'BULLISH',
        price: roundTo((curr.open + curr.low) / 2, decimals),
        priceBottom: roundTo(curr.low, decimals),
        priceTop: roundTo(curr.open, decimals),
        time: curr.time,
        label: 'Bullish OB',
      });
    } else if (curr.close > curr.open && next.close < next.open && nextBody > currBody * 1.7) {
      events.push({
        type: 'ORDER_BLOCK',
        direction: 'BEARISH',
        price: roundTo((curr.high + curr.open) / 2, decimals),
        priceBottom: roundTo(curr.open, decimals),
        priceTop: roundTo(curr.high, decimals),
        time: curr.time,
        label: 'Bearish OB',
      });
    }

    if (curr.high > recent[i - 1].high && curr.high > recent[i + 1].high) {
      lastSwingHigh = Math.max(lastSwingHigh, curr.high);
    }
    if (curr.low < recent[i - 1].low && curr.low < recent[i + 1].low) {
      lastSwingLow = Math.min(lastSwingLow, curr.low);
    }
  }

  return events.slice(-14);
}

export function computeOrderFlowProfile(
  candles: OHLCVCandle[],
  decimals: number,
  buckets = 18,
): OrderFlowLevel[] {
  if (candles.length === 0) return [];
  const slice = candles.slice(-80);
  const minP = Math.min(...slice.map((c) => c.low));
  const maxP = Math.max(...slice.map((c) => c.high));
  const range = Math.max(maxP - minP, minP * 0.001);
  const step = range / buckets;

  const levels: { price: number; bidVolume: number; askVolume: number }[] = Array.from(
    { length: buckets },
    (_, i) => ({
      price: roundTo(minP + step * (i + 0.5), decimals),
      bidVolume: 0,
      askVolume: 0,
    }),
  );

  for (const c of slice) {
    const idx = Math.min(buckets - 1, Math.max(0, Math.floor((c.close - minP) / step)));
    const bullRatio = c.high === c.low ? 0.5 : (c.close - c.low) / (c.high - c.low);
    levels[idx].bidVolume += c.volume * bullRatio;
    levels[idx].askVolume += c.volume * (1 - bullRatio);
  }

  const maxTotal = Math.max(...levels.map((l) => l.bidVolume + l.askVolume), 1);
  return levels.map((l) => {
    const total = l.bidVolume + l.askVolume;
    const imbalance = total > 0 ? (l.bidVolume - l.askVolume) / total : 0;
    return {
      price: l.price,
      bidVolume: Math.round(l.bidVolume),
      askVolume: Math.round(l.askVolume),
      imbalance: roundTo(imbalance, 3),
      intensity: roundTo(total / maxTotal, 3),
    };
  });
}

export function computeGexProfile(
  symbol: string,
  spotPrice: number,
  atrPercent: number,
  decimals: number,
  hasOptionsMarket: boolean,
): GexProfile {
  // Deterministic strike spacing based on price scale
  let step = 1;
  if (spotPrice > 20000) step = 1000;
  else if (spotPrice > 2000) step = 100;
  else if (spotPrice > 400) step = 10;
  else if (spotPrice > 100) step = 5;
  else if (spotPrice > 20) step = 2;
  else if (spotPrice < 3) step = 0.005;
  else step = 0.5;

  const centerStrike = Math.round(spotPrice / step) * step;
  const strikeOffsets = [-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7];

  // Seed deterministic distribution from symbol characters + spot price so values remain coherent
  const seedBase = symbol.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const scaleFactor = hasOptionsMarket ? 1.0 : 0.35;

  const strikes: GexStrikeRow[] = strikeOffsets.map((offset) => {
    const strike = roundTo(centerStrike + offset * step, decimals);
    const dist = (strike - spotPrice) / Math.max(spotPrice * Math.max(atrPercent, 0.015), step);
    const bell = Math.exp(-0.22 * dist * dist);
    const wave = 0.78 + 0.35 * Math.sin(seedBase + offset * 0.9);
    const callWeight = offset >= 0 ? 1.35 * bell * wave : 0.45 * bell;
    const putWeight = offset <= 0 ? 1.25 * bell * (1.2 - 0.25 * Math.cos(seedBase + offset)) : 0.4 * bell;

    const callGamma = roundTo(callWeight * 48 * scaleFactor, 2);
    const putGamma = roundTo(-putWeight * 44 * scaleFactor, 2);
    const netGex = roundTo(callGamma + putGamma, 2);
    const deltaExposure = roundTo((callGamma * 1.4 + putGamma * 1.15) * (offset >= 0 ? 0.65 : -0.65), 2);

    return {
      strike,
      callGamma,
      putGamma,
      netGex,
      deltaExposure,
      callOI: Math.round(callWeight * 14500 * scaleFactor),
      putOI: Math.round(putWeight * 13200 * scaleFactor),
    };
  });

  const callWallRow = strikes.reduce((best, r) => (r.callGamma > best.callGamma ? r : best), strikes[0]);
  const putWallRow = strikes.reduce((best, r) => (r.putGamma < best.putGamma ? r : best), strikes[0]);
  const netTotalGex = roundTo(strikes.reduce((acc, r) => acc + r.netGex, 0), 2);
  const netDeltaExposure = roundTo(strikes.reduce((acc, r) => acc + r.deltaExposure, 0), 2);

  // Find gamma flip strike where cumulative netGex crosses 0
  let gammaFlipLevel = centerStrike;
  for (let i = 1; i < strikes.length; i++) {
    if (strikes[i - 1].netGex <= 0 && strikes[i].netGex >= 0) {
      gammaFlipLevel = roundTo((strikes[i - 1].strike + strikes[i].strike) / 2, decimals);
      break;
    }
  }

  const regime: GexProfile['regime'] =
    netTotalGex > 15 ? 'POSITIVE_GAMMA' : netTotalGex < -15 ? 'NEGATIVE_GAMMA' : 'TRANSITION';

  const regimeSummary =
    regime === 'POSITIVE_GAMMA'
      ? 'Dealers are modelled net long gamma — dips tend to be cushioned and breakouts dampened toward the Call Wall.'
      : regime === 'NEGATIVE_GAMMA'
        ? 'Dealers are modelled net short gamma — hedging flows can amplify directional volatility and widen intraday ranges.'
        : 'Spot trades near the estimated Gamma Flip inflection point — watch for regime expansion above Call Wall or below Put Wall.';

  const expiries = ['0DTE / Front', 'Weekly (+7D)', 'Monthly (+30D)', 'Quarterly (+90D)'];
  const expiryMults = [1.25, 1.0, 0.85, 0.55];
  const heatmap: GexHeatmapCell[] = [];
  let maxAbs = 1;

  for (let eIdx = 0; eIdx < expiries.length; eIdx++) {
    for (const s of strikes) {
      const val = roundTo(s.netGex * expiryMults[eIdx] * (0.85 + 0.25 * Math.cos(eIdx + s.strike)), 2);
      maxAbs = Math.max(maxAbs, Math.abs(val));
      heatmap.push({
        expiry: expiries[eIdx],
        strike: s.strike,
        netGex: val,
        intensity: 0,
      });
    }
  }
  heatmap.forEach((cell) => {
    cell.intensity = roundTo(cell.netGex / maxAbs, 3);
  });

  return {
    symbol,
    spotPrice: roundTo(spotPrice, decimals),
    dataMode: 'MODELLED',
    sourceNote: hasOptionsMarket
      ? 'Modelled GEX surface anchored to live/current spot & ATR. Connect POLYGON_API_KEY with OPRA options entitlements on the backend for live exchange open interest.'
      : 'Spot FX/Altcoin options open interest is not publicly broadcast; displaying volatility-anchored modelled dealer gamma exposure.',
    netTotalGex,
    netDeltaExposure,
    gammaFlipLevel,
    callWall: callWallRow.strike,
    putWall: putWallRow.strike,
    regime,
    regimeSummary,
    strikes,
    expiries,
    heatmap,
    lastUpdated: new Date().toISOString(),
  };
}
