import type {
  AssetDefinition,
  ChartPayload,
  DataFreshness,
  DataMode,
  MarketCategory,
  MarketQuote,
  OHLCVCandle,
  PlatformSettings,
  Timeframe,
} from '../../src/types/trading.ts';
import { diagnosticsService } from './diagnosticsService.ts';
import {
  computeIndicators,
  computeOrderFlowProfile,
  detectSmartMoney,
  detectSupportResistanceZones,
} from './technicalAnalysis.ts';

export const ASSET_CATALOG: AssetDefinition[] = [
  // Cryptocurrency
  {
    symbol: 'BTC/USD',
    name: 'Bitcoin',
    category: 'CRYPTO',
    exchange: 'Binance / Delta / CoinDCX',
    decimals: 2,
    baseCurrency: 'BTC',
    quoteCurrency: 'USD',
    demoAnchorPrice: 60500.0,
    demoVolatility: 0.018,
    binanceSymbol: 'BTCUSDT',
    deltaSymbol: 'BTCUSDT',
    coindcxMarket: 'BTCUSDT',
    twelveDataSymbol: 'BTC/USD',
    coingeckoId: 'bitcoin',
    hasOptionsMarket: true,
  },
  {
    symbol: 'ETH/USD',
    name: 'Ethereum',
    category: 'CRYPTO',
    exchange: 'Binance / Delta / CoinDCX',
    decimals: 2,
    baseCurrency: 'ETH',
    quoteCurrency: 'USD',
    demoAnchorPrice: 2850.0,
    demoVolatility: 0.022,
    binanceSymbol: 'ETHUSDT',
    deltaSymbol: 'ETHUSDT',
    coindcxMarket: 'ETHUSDT',
    twelveDataSymbol: 'ETH/USD',
    coingeckoId: 'ethereum',
    hasOptionsMarket: true,
  },
  {
    symbol: 'SOL/USD',
    name: 'Solana',
    category: 'CRYPTO',
    exchange: 'Binance / Delta / CoinDCX',
    decimals: 2,
    baseCurrency: 'SOL',
    quoteCurrency: 'USD',
    demoAnchorPrice: 175.0,
    demoVolatility: 0.031,
    binanceSymbol: 'SOLUSDT',
    deltaSymbol: 'SOLUSDT',
    coindcxMarket: 'SOLUSDT',
    twelveDataSymbol: 'SOL/USD',
    coingeckoId: 'solana',
    hasOptionsMarket: true,
  },
  {
    symbol: 'BNB/USD',
    name: 'BNB',
    category: 'CRYPTO',
    exchange: 'Binance / CoinDCX',
    decimals: 2,
    baseCurrency: 'BNB',
    quoteCurrency: 'USD',
    demoAnchorPrice: 590.0,
    demoVolatility: 0.019,
    binanceSymbol: 'BNBUSDT',
    deltaSymbol: 'BNBUSDT',
    coindcxMarket: 'BNBUSDT',
    twelveDataSymbol: 'BNB/USD',
    coingeckoId: 'binancecoin',
    hasOptionsMarket: false,
  },
  {
    symbol: 'XRP/USD',
    name: 'XRP',
    category: 'CRYPTO',
    exchange: 'Binance / Delta / CoinDCX',
    decimals: 4,
    baseCurrency: 'XRP',
    quoteCurrency: 'USD',
    demoAnchorPrice: 1.38,
    demoVolatility: 0.028,
    binanceSymbol: 'XRPUSDT',
    deltaSymbol: 'XRPUSDT',
    coindcxMarket: 'XRPUSDT',
    twelveDataSymbol: 'XRP/USD',
    coingeckoId: 'ripple',
    hasOptionsMarket: false,
  },
  {
    symbol: 'AVAX/USD',
    name: 'Avalanche',
    category: 'CRYPTO',
    exchange: 'Binance / CoinDCX',
    decimals: 2,
    baseCurrency: 'AVAX',
    quoteCurrency: 'USD',
    demoAnchorPrice: 34.5,
    demoVolatility: 0.032,
    binanceSymbol: 'AVAXUSDT',
    deltaSymbol: 'AVAXUSDT',
    coindcxMarket: 'AVAXUSDT',
    twelveDataSymbol: 'AVAX/USD',
    coingeckoId: 'avalanche-2',
    hasOptionsMarket: false,
  },
  // Gold & Metals
  {
    symbol: 'XAU/USD',
    name: 'Gold Spot / COMEX Futures',
    category: 'GOLD',
    exchange: 'COMEX / Precious Metals',
    decimals: 2,
    baseCurrency: 'XAU',
    quoteCurrency: 'USD',
    demoAnchorPrice: 2650.0,
    demoVolatility: 0.0085,
    yahooSymbol: 'GC=F',
    twelveDataSymbol: 'XAU/USD',
    hasOptionsMarket: true,
  },
  {
    symbol: 'XAG/USD',
    name: 'Silver Spot / COMEX Futures',
    category: 'GOLD',
    exchange: 'COMEX / Precious Metals',
    decimals: 3,
    baseCurrency: 'XAG',
    quoteCurrency: 'USD',
    demoAnchorPrice: 31.25,
    demoVolatility: 0.015,
    yahooSymbol: 'SI=F',
    twelveDataSymbol: 'XAG/USD',
    hasOptionsMarket: false,
  },
  // Forex
  {
    symbol: 'EUR/USD',
    name: 'Euro / US Dollar',
    category: 'FOREX',
    exchange: 'Interbank FX',
    decimals: 5,
    baseCurrency: 'EUR',
    quoteCurrency: 'USD',
    demoAnchorPrice: 1.0584,
    demoVolatility: 0.0038,
    forexBase: 'EUR',
    forexQuote: 'USD',
    twelveDataSymbol: 'EUR/USD',
    hasOptionsMarket: false,
  },
  {
    symbol: 'GBP/USD',
    name: 'British Pound / US Dollar',
    category: 'FOREX',
    exchange: 'Interbank FX',
    decimals: 5,
    baseCurrency: 'GBP',
    quoteCurrency: 'USD',
    demoAnchorPrice: 1.2672,
    demoVolatility: 0.0044,
    forexBase: 'GBP',
    forexQuote: 'USD',
    twelveDataSymbol: 'GBP/USD',
    hasOptionsMarket: false,
  },
  {
    symbol: 'USD/JPY',
    name: 'US Dollar / Japanese Yen',
    category: 'FOREX',
    exchange: 'Interbank FX',
    decimals: 3,
    baseCurrency: 'USD',
    quoteCurrency: 'JPY',
    demoAnchorPrice: 152.84,
    demoVolatility: 0.0052,
    forexBase: 'USD',
    forexQuote: 'JPY',
    twelveDataSymbol: 'USD/JPY',
    hasOptionsMarket: false,
  },
  {
    symbol: 'AUD/USD',
    name: 'Australian Dollar / US Dollar',
    category: 'FOREX',
    exchange: 'Interbank FX',
    decimals: 5,
    baseCurrency: 'AUD',
    quoteCurrency: 'USD',
    demoAnchorPrice: 0.6518,
    demoVolatility: 0.0049,
    forexBase: 'AUD',
    forexQuote: 'USD',
    twelveDataSymbol: 'AUD/USD',
    hasOptionsMarket: false,
  },
  {
    symbol: 'USD/CHF',
    name: 'US Dollar / Swiss Franc',
    category: 'FOREX',
    exchange: 'Interbank FX',
    decimals: 5,
    baseCurrency: 'USD',
    quoteCurrency: 'CHF',
    demoAnchorPrice: 0.8842,
    demoVolatility: 0.0041,
    forexBase: 'USD',
    forexQuote: 'CHF',
    twelveDataSymbol: 'USD/CHF',
    hasOptionsMarket: false,
  },
  // US Stocks
  {
    symbol: 'NVDA',
    name: 'NVIDIA Corp.',
    category: 'STOCKS',
    exchange: 'NASDAQ',
    decimals: 2,
    baseCurrency: 'NVDA',
    quoteCurrency: 'USD',
    demoAnchorPrice: 138.45,
    demoVolatility: 0.025,
    yahooSymbol: 'NVDA',
    twelveDataSymbol: 'NVDA',
    hasOptionsMarket: true,
  },
  {
    symbol: 'AAPL',
    name: 'Apple Inc.',
    category: 'STOCKS',
    exchange: 'NASDAQ',
    decimals: 2,
    baseCurrency: 'AAPL',
    quoteCurrency: 'USD',
    demoAnchorPrice: 232.9,
    demoVolatility: 0.013,
    yahooSymbol: 'AAPL',
    twelveDataSymbol: 'AAPL',
    hasOptionsMarket: true,
  },
  {
    symbol: 'MSFT',
    name: 'Microsoft Corp.',
    category: 'STOCKS',
    exchange: 'NASDAQ',
    decimals: 2,
    baseCurrency: 'MSFT',
    quoteCurrency: 'USD',
    demoAnchorPrice: 424.1,
    demoVolatility: 0.014,
    yahooSymbol: 'MSFT',
    twelveDataSymbol: 'MSFT',
    hasOptionsMarket: true,
  },
  {
    symbol: 'SPY',
    name: 'SPDR S&P 500 ETF',
    category: 'STOCKS',
    exchange: 'NYSE ARCA',
    decimals: 2,
    baseCurrency: 'SPY',
    quoteCurrency: 'USD',
    demoAnchorPrice: 598.4,
    demoVolatility: 0.009,
    yahooSymbol: 'SPY',
    twelveDataSymbol: 'SPY',
    hasOptionsMarket: true,
  },
  {
    symbol: 'TSLA',
    name: 'Tesla Inc.',
    category: 'STOCKS',
    exchange: 'NASDAQ',
    decimals: 2,
    baseCurrency: 'TSLA',
    quoteCurrency: 'USD',
    demoAnchorPrice: 342.6,
    demoVolatility: 0.036,
    yahooSymbol: 'TSLA',
    twelveDataSymbol: 'TSLA',
    hasOptionsMarket: true,
  },
  {
    symbol: 'META',
    name: 'Meta Platforms Inc.',
    category: 'STOCKS',
    exchange: 'NASDAQ',
    decimals: 2,
    baseCurrency: 'META',
    quoteCurrency: 'USD',
    demoAnchorPrice: 576.25,
    demoVolatility: 0.019,
    yahooSymbol: 'META',
    twelveDataSymbol: 'META',
    hasOptionsMarket: true,
  },
];

const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '4h': 14400,
  '1D': 86400,
};

const BINANCE_INTERVALS: Record<Timeframe, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '1h': '1h',
  '4h': '4h',
  '1D': '1d',
};

const YAHOO_CONFIG: Record<Timeframe, { interval: string; range: string }> = {
  '1m': { interval: '1m', range: '1d' },
  '5m': { interval: '5m', range: '5d' },
  '15m': { interval: '15m', range: '5d' },
  '1h': { interval: '60m', range: '1mo' },
  '4h': { interval: '60m', range: '3mo' },
  '1D': { interval: '1d', range: '1y' },
};

function roundTo(val: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(val * f) / f;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function validateQuoteData(price: number, high: number, low: number): boolean {
  const valid =
    Number.isFinite(price) &&
    price > 0 &&
    Number.isFinite(high) &&
    Number.isFinite(low) &&
    high >= low &&
    high > 0 &&
    low > 0;
  diagnosticsService.recordQuoteValidation(valid);
  return valid;
}

export function validateCandles(raw: OHLCVCandle[]): OHLCVCandle[] {
  const valid: OHLCVCandle[] = [];
  let rejected = 0;
  for (const c of raw) {
    const ok =
      Number.isFinite(c.time) &&
      c.time > 0 &&
      Number.isFinite(c.open) &&
      Number.isFinite(c.high) &&
      Number.isFinite(c.low) &&
      Number.isFinite(c.close) &&
      Number.isFinite(c.volume) &&
      c.open > 0 &&
      c.high > 0 &&
      c.low > 0 &&
      c.close > 0 &&
      c.volume >= 0 &&
      c.high >= Math.max(c.open, c.close) &&
      c.low <= Math.min(c.open, c.close);
    if (ok) valid.push(c);
    else rejected += 1;
  }
  diagnosticsService.recordCandleValidation(valid.length, rejected);
  return valid.sort((a, b) => a.time - b.time);
}

async function fetchWithTimeout(url: string, timeoutMs = 4500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'TradingJarvisAI/1.0',
        Accept: 'application/json',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

class MarketDataService {
  private quotes = new Map<string, MarketQuote>();
  private demoPrices = new Map<string, number>();
  private settings: PlatformSettings = {
    dataModePreference: 'AUTO',
    refreshIntervalSec: 10,
    autoReconnect: true,
    preferredCryptoProvider: 'BINANCE_PUBLIC',
    preferredStocksProvider: 'YAHOO_PUBLIC',
    preferredForexProvider: 'FRANKFURTER_PUBLIC',
  };
  private lastFetchAt = 0;
  private isRefreshing = false;

  constructor() {
    for (const asset of ASSET_CATALOG) {
      this.demoPrices.set(asset.symbol, asset.demoAnchorPrice);
      this.quotes.set(asset.symbol, this.buildDemoQuote(asset, 'Demo Feed (Initializing)'));
    }
  }

  public getSettings(): PlatformSettings {
    return { ...this.settings };
  }

  public updateSettings(patch: Partial<PlatformSettings>): PlatformSettings {
    const allowedIntervals = [5, 10, 15, 30, 60];
    if (patch.refreshIntervalSec !== undefined) {
      patch.refreshIntervalSec = allowedIntervals.includes(patch.refreshIntervalSec)
        ? patch.refreshIntervalSec
        : 10;
    }
    this.settings = { ...this.settings, ...patch };
    diagnosticsService.log(
      'INFO',
      'Settings',
      `Updated feed settings: mode=${this.settings.dataModePreference}, crypto=${this.settings.preferredCryptoProvider}, refresh=${this.settings.refreshIntervalSec}s.`,
    );
    return this.getSettings();
  }

  public getAsset(symbol: string): AssetDefinition | undefined {
    return ASSET_CATALOG.find((a) => a.symbol.toUpperCase() === symbol.toUpperCase());
  }

  private computeFreshness(isoTimestamp: string): DataFreshness {
    const ageMs = Date.now() - new Date(isoTimestamp).getTime();
    if (ageMs < 35000) return 'FRESH';
    if (ageMs < 120000) return 'AGING';
    return 'STALE';
  }

  private buildDemoQuote(asset: AssetDefinition, providerLabel = 'Demo Simulator (No Live Feed)'): MarketQuote {
    const prev = this.demoPrices.get(asset.symbol) ?? asset.demoAnchorPrice;
    const drift = (asset.demoAnchorPrice - prev) * 0.03;
    const shock = (Math.random() - 0.5) * asset.demoVolatility * 0.14 * prev;
    const nextPrice = Math.max(asset.demoAnchorPrice * 0.5, prev + drift + shock);
    this.demoPrices.set(asset.symbol, nextPrice);

    const change = nextPrice - asset.demoAnchorPrice;
    const changePercent = (change / asset.demoAnchorPrice) * 100;
    const spread = nextPrice * (asset.category === 'FOREX' ? 0.00012 : 0.00035);
    const high24h = Math.max(nextPrice, asset.demoAnchorPrice * (1 + asset.demoVolatility * 0.8));
    const low24h = Math.min(nextPrice, asset.demoAnchorPrice * (1 - asset.demoVolatility * 0.75));
    const validated = validateQuoteData(nextPrice, high24h, low24h);
    const nowIso = new Date().toISOString();

    return {
      symbol: asset.symbol,
      name: asset.name,
      category: asset.category,
      exchange: asset.exchange,
      price: roundTo(nextPrice, asset.decimals),
      bid: roundTo(nextPrice - spread / 2, asset.decimals),
      ask: roundTo(nextPrice + spread / 2, asset.decimals),
      change: roundTo(change, asset.decimals),
      changePercent: roundTo(changePercent, 2),
      high24h: roundTo(high24h, asset.decimals),
      low24h: roundTo(low24h, asset.decimals),
      volume24h: Math.round(
        (asset.category === 'CRYPTO' ? 420000000 : asset.category === 'STOCKS' ? 28000000 : 120000000) *
          (0.75 + (hashSeed(asset.symbol) % 50) / 100),
      ),
      decimals: asset.decimals,
      dataMode: 'DEMO',
      provider: providerLabel,
      lastUpdated: nowIso,
      freshness: 'FRESH',
      validated,
    };
  }

  private async fetchFromBinance(cryptoAssets: AssetDefinition[]): Promise<boolean> {
    const start = Date.now();
    try {
      const symbolsParam = encodeURIComponent(
        JSON.stringify(cryptoAssets.map((a) => a.binanceSymbol).filter(Boolean)),
      );
      const res = await fetchWithTimeout(
        `https://api.binance.com/api/v3/ticker/24hr?symbols=${symbolsParam}`,
        4000,
      );
      if (res.status === 429) throw new Error('Binance rate limit reached (HTTP 429).');
      if (!res.ok) throw new Error(`Binance HTTP ${res.status}`);
      const data = (await res.json()) as Array<{
        symbol: string;
        lastPrice: string;
        bidPrice: string;
        askPrice: string;
        priceChange: string;
        priceChangePercent: string;
        highPrice: string;
        lowPrice: string;
        quoteVolume: string;
      }>;

      const nowIso = new Date().toISOString();
      let updatedCount = 0;
      for (const item of data) {
        const asset = cryptoAssets.find((a) => a.binanceSymbol === item.symbol);
        if (!asset) continue;
        const price = Number(item.lastPrice);
        const high = Number(item.highPrice);
        const low = Number(item.lowPrice);
        if (!validateQuoteData(price, high, low)) continue;

        this.quotes.set(asset.symbol, {
          symbol: asset.symbol,
          name: asset.name,
          category: 'CRYPTO',
          exchange: 'Binance Spot',
          price: roundTo(price, asset.decimals),
          bid: roundTo(Number(item.bidPrice) || price * 0.9999, asset.decimals),
          ask: roundTo(Number(item.askPrice) || price * 1.0001, asset.decimals),
          change: roundTo(Number(item.priceChange) || 0, asset.decimals),
          changePercent: roundTo(Number(item.priceChangePercent) || 0, 2),
          high24h: roundTo(high, asset.decimals),
          low24h: roundTo(low, asset.decimals),
          volume24h: Math.round(Number(item.quoteVolume) || 0),
          decimals: asset.decimals,
          dataMode: 'LIVE',
          provider: 'Binance Public REST',
          lastUpdated: nowIso,
          freshness: 'FRESH',
          validated: true,
        });
        updatedCount += 1;
      }
      if (updatedCount > 0) {
        diagnosticsService.updateProvider('binance', {
          status: 'CONNECTED',
          mode: 'LIVE',
          lastSuccessAt: nowIso,
          lastError: null,
          latencyMs: Date.now() - start,
        });
        return true;
      }
      throw new Error('No valid symbols parsed from Binance response.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      diagnosticsService.updateProvider('binance', {
        status: 'FAILED',
        mode: 'DEMO',
        lastError: msg,
        latencyMs: Date.now() - start,
      });
      diagnosticsService.log('WARN', 'BinanceAdapter', `Binance fetch failed: ${msg}`);
      return false;
    }
  }

  private async fetchFromDeltaExchange(cryptoAssets: AssetDefinition[], applyToQuotes = true): Promise<boolean> {
    const start = Date.now();
    try {
      const nowIso = new Date().toISOString();
      let updatedCount = 0;
      await Promise.all(
        cryptoAssets.map(async (asset) => {
          if (!asset.deltaSymbol) return;
          const res = await fetchWithTimeout(
            `https://api.delta.exchange/v2/tickers/${encodeURIComponent(asset.deltaSymbol)}`,
            4000,
          );
          if (!res.ok) return;
          const json = (await res.json()) as {
            success?: boolean;
            result?: {
              mark_price?: string | number;
              close?: number;
              high?: number;
              low?: number;
              open?: number;
              turnover_usd?: number;
              quotes?: { best_bid?: string; best_ask?: string };
            } | null;
          };
          const r = json.result;
          if (!r) return;
          const price = Number(r.mark_price ?? r.close);
          const open = Number(r.open ?? price);
          const high = Math.max(price, Number(r.high ?? price));
          const low = Math.min(price, Number(r.low ?? price));
          if (!validateQuoteData(price, high, low)) return;

          updatedCount += 1;
          if (applyToQuotes) {
            const change = price - open;
            const changePct = open > 0 ? (change / open) * 100 : 0;
            this.quotes.set(asset.symbol, {
              symbol: asset.symbol,
              name: asset.name,
              category: 'CRYPTO',
              exchange: 'Delta Exchange',
              price: roundTo(price, asset.decimals),
              bid: roundTo(Number(r.quotes?.best_bid) || price * 0.9999, asset.decimals),
              ask: roundTo(Number(r.quotes?.best_ask) || price * 1.0001, asset.decimals),
              change: roundTo(change, asset.decimals),
              changePercent: roundTo(changePct, 2),
              high24h: roundTo(high, asset.decimals),
              low24h: roundTo(low, asset.decimals),
              volume24h: Math.round(Number(r.turnover_usd ?? 0)),
              decimals: asset.decimals,
              dataMode: 'LIVE',
              provider: 'Delta Exchange Public REST',
              lastUpdated: nowIso,
              freshness: 'FRESH',
              validated: true,
            });
          }
        }),
      );
      if (updatedCount > 0) {
        diagnosticsService.updateProvider('delta', {
          status: 'CONNECTED',
          mode: 'LIVE',
          lastSuccessAt: nowIso,
          lastError: null,
          latencyMs: Date.now() - start,
        });
        return true;
      }
      throw new Error('Delta Exchange returned zero matching perpetual tickers.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      diagnosticsService.updateProvider('delta', {
        status: 'FAILED',
        mode: 'DEMO',
        lastError: msg,
        latencyMs: Date.now() - start,
      });
      diagnosticsService.log('WARN', 'DeltaAdapter', `Delta Exchange fetch failed: ${msg}`);
      return false;
    }
  }

  private async fetchFromCoinDCX(cryptoAssets: AssetDefinition[], applyToQuotes = true): Promise<boolean> {
    const start = Date.now();
    try {
      const res = await fetchWithTimeout('https://api.coindcx.com/exchange/ticker', 4500);
      if (!res.ok) throw new Error(`CoinDCX HTTP ${res.status}`);
      const list = (await res.json()) as Array<{
        market: string;
        last_price: string;
        bid: string;
        ask: string;
        high: string;
        low: string;
        volume: string;
        change_24_hour: string;
      }>;
      const byMarket = new Map(list.map((t) => [t.market, t]));
      const nowIso = new Date().toISOString();
      let updatedCount = 0;

      for (const asset of cryptoAssets) {
        if (!asset.coindcxMarket) continue;
        const item = byMarket.get(asset.coindcxMarket);
        if (!item) continue;
        const price = Number(item.last_price);
        const high = Math.max(price, Number(item.high));
        const low = Math.min(price, Number(item.low));
        if (!validateQuoteData(price, high, low)) continue;

        updatedCount += 1;
        if (applyToQuotes) {
          const pct = Number(item.change_24_hour) || 0;
          const change = price - price / (1 + pct / 100);
          this.quotes.set(asset.symbol, {
            symbol: asset.symbol,
            name: asset.name,
            category: 'CRYPTO',
            exchange: 'CoinDCX Spot',
            price: roundTo(price, asset.decimals),
            bid: roundTo(Number(item.bid) || price * 0.9999, asset.decimals),
            ask: roundTo(Number(item.ask) || price * 1.0001, asset.decimals),
            change: roundTo(change, asset.decimals),
            changePercent: roundTo(pct, 2),
            high24h: roundTo(high, asset.decimals),
            low24h: roundTo(low, asset.decimals),
            volume24h: Math.round(Number(item.volume) * price || 0),
            decimals: asset.decimals,
            dataMode: 'LIVE',
            provider: 'CoinDCX Public REST',
            lastUpdated: nowIso,
            freshness: 'FRESH',
            validated: true,
          });
        }
      }

      if (updatedCount > 0) {
        diagnosticsService.updateProvider('coindcx', {
          status: 'CONNECTED',
          mode: 'LIVE',
          lastSuccessAt: nowIso,
          lastError: null,
          latencyMs: Date.now() - start,
        });
        return true;
      }
      throw new Error('CoinDCX returned zero matching USDT pairs.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      diagnosticsService.updateProvider('coindcx', {
        status: 'FAILED',
        mode: 'DEMO',
        lastError: msg,
        latencyMs: Date.now() - start,
      });
      diagnosticsService.log('WARN', 'CoinDCXAdapter', `CoinDCX fetch failed: ${msg}`);
      return false;
    }
  }

  private async fetchFromTwelveData(assets: AssetDefinition[]): Promise<boolean> {
    const apiKey = process.env.TWELVE_DATA_API_KEY;
    if (!apiKey) {
      diagnosticsService.updateProvider('twelvedata', {
        status: 'NOT_CONFIGURED',
        mode: 'DEMO',
        configuredViaEnv: false,
        lastError: 'TWELVE_DATA_API_KEY is not configured in backend secrets.',
      });
      return false;
    }

    const start = Date.now();
    try {
      const symbols = assets.map((a) => a.twelveDataSymbol).filter(Boolean).slice(0, 6).join(',');
      const res = await fetchWithTimeout(
        `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(symbols)}&apikey=${encodeURIComponent(apiKey)}`,
        4500,
      );
      if (!res.ok) throw new Error(`Twelve Data HTTP ${res.status}`);
      const json = (await res.json()) as Record<string, unknown>;
      if (json.status === 'error') {
        throw new Error(String(json.message || 'Twelve Data API error'));
      }
      const nowIso = new Date().toISOString();
      let updated = 0;
      for (const asset of assets) {
        if (!asset.twelveDataSymbol) continue;
        const entry = (json[asset.twelveDataSymbol] || (json.symbol === asset.twelveDataSymbol ? json : undefined)) as
          | { close?: string; high?: string; low?: string; open?: string; volume?: string; percent_change?: string }
          | undefined;
        if (!entry?.close) continue;
        const price = Number(entry.close);
        const high = Math.max(price, Number(entry.high || price));
        const low = Math.min(price, Number(entry.low || price));
        if (!validateQuoteData(price, high, low)) continue;

        const pct = Number(entry.percent_change || 0);
        const spread = price * 0.0002;
        this.quotes.set(asset.symbol, {
          symbol: asset.symbol,
          name: asset.name,
          category: asset.category,
          exchange: asset.exchange,
          price: roundTo(price, asset.decimals),
          bid: roundTo(price - spread / 2, asset.decimals),
          ask: roundTo(price + spread / 2, asset.decimals),
          change: roundTo(price - Number(entry.open || price), asset.decimals),
          changePercent: roundTo(pct, 2),
          high24h: roundTo(high, asset.decimals),
          low24h: roundTo(low, asset.decimals),
          volume24h: Math.round(Number(entry.volume || 0)),
          decimals: asset.decimals,
          dataMode: 'LIVE',
          provider: 'Twelve Data REST',
          lastUpdated: nowIso,
          freshness: 'FRESH',
          validated: true,
        });
        updated += 1;
      }

      if (updated > 0) {
        diagnosticsService.updateProvider('twelvedata', {
          status: 'CONNECTED',
          mode: 'LIVE',
          configuredViaEnv: true,
          lastSuccessAt: nowIso,
          lastError: null,
          latencyMs: Date.now() - start,
        });
        return true;
      }
      throw new Error('Twelve Data returned no valid quotes.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      diagnosticsService.updateProvider('twelvedata', {
        status: 'FAILED',
        mode: 'DEMO',
        configuredViaEnv: true,
        lastError: msg,
        latencyMs: Date.now() - start,
      });
      diagnosticsService.log('ERROR', 'TwelveDataAdapter', `Twelve Data failed: ${msg}`);
      return false;
    }
  }

  private async fetchCryptoLive(): Promise<boolean> {
    const cryptoAssets = ASSET_CATALOG.filter((a) => a.category === 'CRYPTO');
    const pref = this.settings.preferredCryptoProvider;

    if (pref === 'DELTA_EXCHANGE') {
      if (await this.fetchFromDeltaExchange(cryptoAssets, true)) return true;
      if (await this.fetchFromBinance(cryptoAssets)) return true;
    } else if (pref === 'COINDCX_PUBLIC') {
      if (await this.fetchFromCoinDCX(cryptoAssets, true)) return true;
      if (await this.fetchFromBinance(cryptoAssets)) return true;
    } else if (pref === 'BINANCE_PUBLIC') {
      if (await this.fetchFromBinance(cryptoAssets)) return true;
      if (await this.fetchFromCoinDCX(cryptoAssets, true)) return true;
    }

    // CoinGecko fallback
    try {
      const ids = cryptoAssets.map((a) => a.coingeckoId).filter(Boolean).join(',');
      const res = await fetchWithTimeout(
        `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true`,
        4500,
      );
      if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status}`);
      const json = (await res.json()) as Record<string, { usd?: number; usd_24h_change?: number; usd_24h_vol?: number }>;
      const nowIso = new Date().toISOString();
      let updatedCount = 0;

      for (const asset of cryptoAssets) {
        if (!asset.coingeckoId || !json[asset.coingeckoId]?.usd) continue;
        const price = Number(json[asset.coingeckoId].usd);
        const pct = Number(json[asset.coingeckoId].usd_24h_change ?? 0);
        const high = price * (1 + Math.max(Math.abs(pct) / 100, 0.012));
        const low = price * (1 - Math.max(Math.abs(pct) / 100, 0.012));
        if (!validateQuoteData(price, high, low)) continue;

        this.quotes.set(asset.symbol, {
          symbol: asset.symbol,
          name: asset.name,
          category: 'CRYPTO',
          exchange: 'CoinGecko Aggregated',
          price: roundTo(price, asset.decimals),
          bid: roundTo(price * 0.9998, asset.decimals),
          ask: roundTo(price * 1.0002, asset.decimals),
          change: roundTo(price - price / (1 + pct / 100), asset.decimals),
          changePercent: roundTo(pct, 2),
          high24h: roundTo(high, asset.decimals),
          low24h: roundTo(low, asset.decimals),
          volume24h: Math.round(Number(json[asset.coingeckoId].usd_24h_vol ?? 0)),
          decimals: asset.decimals,
          dataMode: 'LIVE',
          provider: 'CoinGecko Public REST',
          lastUpdated: nowIso,
          freshness: 'FRESH',
          validated: true,
        });
        updatedCount += 1;
      }

      if (updatedCount > 0) return true;
    } catch (err) {
      diagnosticsService.log(
        'ERROR',
        'CryptoAdapter',
        `All live crypto feeds failed (${err instanceof Error ? err.message : String(err)}). Falling back to labelled Demo Mode.`,
      );
    }

    for (const asset of cryptoAssets) {
      this.quotes.set(asset.symbol, this.buildDemoQuote(asset, 'Demo Fallback (Crypto API Offline)'));
    }
    return false;
  }

  private async fetchForexLive(): Promise<boolean> {
    const start = Date.now();
    const fxAssets = ASSET_CATALOG.filter((a) => a.category === 'FOREX');

    if (this.settings.preferredForexProvider === 'TWELVE_DATA_ENV') {
      if (await this.fetchFromTwelveData(fxAssets)) {
        diagnosticsService.updateProvider('forex', {
          status: 'CONNECTED',
          mode: 'LIVE',
          lastSuccessAt: new Date().toISOString(),
          lastError: null,
          latencyMs: Date.now() - start,
        });
        return true;
      }
    }

    const url =
      this.settings.preferredForexProvider === 'OPEN_ER_PUBLIC'
        ? 'https://open.er-api.com/v6/latest/USD'
        : 'https://api.frankfurter.app/latest?from=USD&to=EUR,GBP,JPY,AUD,CHF';

    try {
      const res = await fetchWithTimeout(url, 4000);
      if (!res.ok) throw new Error(`FX API HTTP ${res.status}`);
      const json = (await res.json()) as { rates?: Record<string, number> };
      const rates = json.rates;
      if (!rates) throw new Error('Missing FX rates payload');

      const nowIso = new Date().toISOString();
      let updatedCount = 0;

      for (const asset of fxAssets) {
        let price = 0;
        if (asset.forexBase === 'USD' && asset.forexQuote && rates[asset.forexQuote]) {
          price = Number(rates[asset.forexQuote]);
        } else if (asset.forexQuote === 'USD' && asset.forexBase && rates[asset.forexBase]) {
          price = 1 / Number(rates[asset.forexBase]);
        }
        if (!Number.isFinite(price) || price <= 0) continue;

        const prevQuote = this.quotes.get(asset.symbol);
        const refPrice = prevQuote?.dataMode === 'LIVE' ? prevQuote.price : asset.demoAnchorPrice;
        const change = price - refPrice;
        const changePct = refPrice > 0 ? (change / refPrice) * 100 : 0;
        const spread = price * 0.0001;
        const high = Math.max(price, refPrice) * 1.0025;
        const low = Math.min(price, refPrice) * 0.9975;
        if (!validateQuoteData(price, high, low)) continue;

        this.quotes.set(asset.symbol, {
          symbol: asset.symbol,
          name: asset.name,
          category: 'FOREX',
          exchange: 'ECB / Interbank FX',
          price: roundTo(price, asset.decimals),
          bid: roundTo(price - spread / 2, asset.decimals),
          ask: roundTo(price + spread / 2, asset.decimals),
          change: roundTo(change, asset.decimals),
          changePercent: roundTo(changePct, 2),
          high24h: roundTo(high, asset.decimals),
          low24h: roundTo(low, asset.decimals),
          volume24h: 185000000,
          decimals: asset.decimals,
          dataMode: 'LIVE',
          provider:
            this.settings.preferredForexProvider === 'OPEN_ER_PUBLIC'
              ? 'Open Exchange Rates REST'
              : 'Frankfurter ECB REST',
          lastUpdated: nowIso,
          freshness: 'FRESH',
          validated: true,
        });
        updatedCount += 1;
      }

      if (updatedCount > 0) {
        diagnosticsService.updateProvider('forex', {
          status: 'CONNECTED',
          mode: 'LIVE',
          lastSuccessAt: nowIso,
          lastError: null,
          latencyMs: Date.now() - start,
        });
        return true;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      diagnosticsService.updateProvider('forex', {
        status: 'DEMO_FALLBACK',
        mode: 'DEMO',
        lastError: msg,
        latencyMs: Date.now() - start,
      });
      diagnosticsService.log('WARN', 'ForexAdapter', `Forex feed unavailable (${msg}). Using Demo Mode.`);
    }

    for (const asset of fxAssets) {
      this.quotes.set(asset.symbol, this.buildDemoQuote(asset, 'Demo Fallback (FX API Offline)'));
    }
    return false;
  }

  private async fetchYahooGroup(
    assets: AssetDefinition[],
    providerId: 'stocks' | 'gold',
    providerName: string,
  ): Promise<boolean> {
    const start = Date.now();
    let updatedCount = 0;
    let lastErr = '';
    const nowIso = new Date().toISOString();

    await Promise.all(
      assets.map(async (asset) => {
        try {
          const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(asset.yahooSymbol || asset.symbol)}?interval=1d&range=5d`;
          const res = await fetchWithTimeout(url, 4000);
          if (!res.ok) throw new Error(`Yahoo HTTP ${res.status}`);
          const json = (await res.json()) as {
            chart?: {
              result?: Array<{
                meta?: {
                  regularMarketPrice?: number;
                  chartPreviousClose?: number;
                  regularMarketDayHigh?: number;
                  regularMarketDayLow?: number;
                  regularMarketVolume?: number;
                };
              }>;
            };
          };
          const meta = json.chart?.result?.[0]?.meta;
          const price = Number(meta?.regularMarketPrice);
          const prevClose = Number(meta?.chartPreviousClose || price);
          const high = Number(meta?.regularMarketDayHigh || price * 1.01);
          const low = Number(meta?.regularMarketDayLow || price * 0.99);
          if (!validateQuoteData(price, Math.max(high, price), Math.min(low, price))) return;

          const change = price - prevClose;
          const changePct = prevClose > 0 ? (change / prevClose) * 100 : 0;
          const spread = price * 0.0002;

          this.quotes.set(asset.symbol, {
            symbol: asset.symbol,
            name: asset.name,
            category: asset.category,
            exchange: asset.exchange,
            price: roundTo(price, asset.decimals),
            bid: roundTo(price - spread / 2, asset.decimals),
            ask: roundTo(price + spread / 2, asset.decimals),
            change: roundTo(change, asset.decimals),
            changePercent: roundTo(changePct, 2),
            high24h: roundTo(Math.max(high, price), asset.decimals),
            low24h: roundTo(Math.min(low, price), asset.decimals),
            volume24h: Math.round(Number(meta?.regularMarketVolume || 0)),
            decimals: asset.decimals,
            dataMode: 'LIVE',
            provider: providerName,
            lastUpdated: nowIso,
            freshness: 'FRESH',
            validated: true,
          });
          updatedCount += 1;
        } catch (err) {
          lastErr = err instanceof Error ? err.message : String(err);
          this.quotes.set(asset.symbol, this.buildDemoQuote(asset, `Demo Fallback (${providerId.toUpperCase()} API Offline)`));
        }
      }),
    );

    if (updatedCount > 0) {
      diagnosticsService.updateProvider(providerId, {
        status: updatedCount === assets.length ? 'CONNECTED' : 'DEGRADED',
        mode: 'LIVE',
        lastSuccessAt: nowIso,
        lastError: updatedCount === assets.length ? null : lastErr,
        latencyMs: Date.now() - start,
      });
      return true;
    }

    diagnosticsService.updateProvider(providerId, {
      status: 'DEMO_FALLBACK',
      mode: 'DEMO',
      lastError: lastErr || 'Upstream unreachable',
      latencyMs: Date.now() - start,
    });
    diagnosticsService.log('WARN', `${providerId}Adapter`, `${providerName} unavailable (${lastErr}). Using Demo Mode.`);
    return false;
  }

  public async refreshAllQuotes(force = false): Promise<MarketQuote[]> {
    const now = Date.now();
    const minCacheMs = Math.max(4000, this.settings.refreshIntervalSec * 1000 - 1000);
    if (!force && this.isRefreshing) {
      return this.getQuotes();
    }
    if (!force && now - this.lastFetchAt < minCacheMs) {
      if (this.settings.dataModePreference === 'DEMO_ONLY') {
        for (const asset of ASSET_CATALOG) {
          this.quotes.set(asset.symbol, this.buildDemoQuote(asset, 'Demo Mode (User Selected)'));
        }
      }
      return this.getQuotes();
    }

    this.isRefreshing = true;
    try {
      if (this.settings.dataModePreference === 'DEMO_ONLY') {
        for (const asset of ASSET_CATALOG) {
          this.quotes.set(asset.symbol, this.buildDemoQuote(asset, 'Demo Mode (User Selected)'));
        }
        for (const id of ['binance', 'forex', 'gold', 'stocks']) {
          diagnosticsService.updateProvider(id, { status: 'DEMO_FALLBACK', mode: 'DEMO', lastError: null });
        }
      } else {
        const goldAssets = ASSET_CATALOG.filter((a) => a.category === 'GOLD');
        const stockAssets = ASSET_CATALOG.filter((a) => a.category === 'STOCKS');
        await Promise.all([
          this.fetchCryptoLive(),
          this.fetchForexLive(),
          this.fetchYahooGroup(goldAssets, 'gold', 'Yahoo Finance COMEX Metals'),
          this.settings.preferredStocksProvider === 'TWELVE_DATA_ENV' && process.env.TWELVE_DATA_API_KEY
            ? this.fetchFromTwelveData(stockAssets)
            : this.fetchYahooGroup(stockAssets, 'stocks', 'Yahoo Finance Public Chart API'),
        ]);
      }
      this.lastFetchAt = Date.now();
    } finally {
      this.isRefreshing = false;
    }

    return this.getQuotes();
  }

  public getQuotes(category?: MarketCategory): MarketQuote[] {
    const all = ASSET_CATALOG.map((a) => {
      const q = this.quotes.get(a.symbol) ?? this.buildDemoQuote(a);
      return {
        ...q,
        freshness: this.computeFreshness(q.lastUpdated),
      };
    });
    return category ? all.filter((q) => q.category === category) : all;
  }

  public getQuote(symbol: string): MarketQuote | undefined {
    const asset = this.getAsset(symbol);
    if (!asset) return undefined;
    const q = this.quotes.get(asset.symbol);
    if (!q) return this.buildDemoQuote(asset);
    return {
      ...q,
      freshness: this.computeFreshness(q.lastUpdated),
    };
  }

  private generateDemoCandles(asset: AssetDefinition, timeframe: Timeframe, anchorPrice: number, count = 140): OHLCVCandle[] {
    const stepSec = TIMEFRAME_SECONDS[timeframe];
    const nowSec = Math.floor(Date.now() / 1000 / stepSec) * stepSec;
    const rand = seededRandom(hashSeed(`${asset.symbol}-${timeframe}-${Math.floor(nowSec / (stepSec * 20))}`));

    const tfVolScale = Math.sqrt(stepSec / 86400);
    const barVol = asset.demoVolatility * Math.max(tfVolScale, 0.14);

    const rawCloses: number[] = new Array(count);
    rawCloses[count - 1] = anchorPrice;
    let driftBias = (rand() - 0.48) * 0.16;

    for (let i = count - 2; i >= 0; i--) {
      if (i % 22 === 0) driftBias = (rand() - 0.5) * 0.22;
      const move = ((rand() - 0.5) * 2 + driftBias) * barVol;
      rawCloses[i] = Math.max(anchorPrice * 0.3, rawCloses[i + 1] / (1 + move));
    }

    const candles: OHLCVCandle[] = [];
    for (let i = 0; i < count; i++) {
      const close = rawCloses[i];
      const open = i === 0 ? close * (1 + (rand() - 0.5) * barVol * 0.5) : rawCloses[i - 1];
      const bodyMax = Math.max(open, close);
      const bodyMin = Math.min(open, close);
      const wickUp = Math.abs(rand() * barVol * 0.75 * close);
      const wickDown = Math.abs(rand() * barVol * 0.75 * close);
      const baseVol = asset.category === 'CRYPTO' ? 420 : asset.category === 'STOCKS' ? 240000 : 18000;

      candles.push({
        time: nowSec - (count - 1 - i) * stepSec,
        open: roundTo(open, asset.decimals),
        high: roundTo(bodyMax + wickUp, asset.decimals),
        low: roundTo(Math.max(bodyMin - wickDown, bodyMin * 0.92), asset.decimals),
        close: roundTo(close, asset.decimals),
        volume: Math.round(baseVol * (0.4 + rand() * 1.9)),
      });
    }

    return validateCandles(candles);
  }

  public async getChartPayload(symbol: string, timeframe: Timeframe = '1h'): Promise<ChartPayload> {
    const asset = this.getAsset(symbol) ?? ASSET_CATALOG[0];
    await this.refreshAllQuotes(false);
    const quote = this.getQuote(asset.symbol) ?? this.buildDemoQuote(asset);

    let candles: OHLCVCandle[] = [];
    let dataMode: DataMode = 'DEMO';
    let provider = 'Demo OHLCV Simulator';

    if (this.settings.dataModePreference !== 'DEMO_ONLY') {
      if (asset.category === 'CRYPTO' && asset.binanceSymbol) {
        try {
          const interval = BINANCE_INTERVALS[timeframe];
          const res = await fetchWithTimeout(
            `https://api.binance.com/api/v3/klines?symbol=${asset.binanceSymbol}&interval=${interval}&limit=150`,
            4500,
          );
          if (res.ok) {
            const raw = (await res.json()) as Array<[number, string, string, string, string, string]>;
            const mapped: OHLCVCandle[] = raw.map((k) => ({
              time: Math.floor(Number(k[0]) / 1000),
              open: Number(k[1]),
              high: Number(k[2]),
              low: Number(k[3]),
              close: Number(k[4]),
              volume: Number(k[5]),
            }));
            const valid = validateCandles(mapped);
            if (valid.length >= 30) {
              candles = valid;
              dataMode = 'LIVE';
              provider = 'Binance Public Klines';
            }
          }
        } catch (err) {
          diagnosticsService.log(
            'WARN',
            'ChartAdapter',
            `Binance klines unavailable for ${asset.symbol}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      if ((asset.category === 'STOCKS' || asset.category === 'GOLD') && asset.yahooSymbol) {
        try {
          const cfg = YAHOO_CONFIG[timeframe];
          const res = await fetchWithTimeout(
            `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(asset.yahooSymbol)}?interval=${cfg.interval}&range=${cfg.range}`,
            4500,
          );
          if (res.ok) {
            const json = (await res.json()) as {
              chart?: {
                result?: Array<{
                  timestamp?: number[];
                  indicators?: {
                    quote?: Array<{
                      open?: (number | null)[];
                      high?: (number | null)[];
                      low?: (number | null)[];
                      close?: (number | null)[];
                      volume?: (number | null)[];
                    }>;
                  };
                }>;
              };
            };
            const r = json.chart?.result?.[0];
            const ts = r?.timestamp ?? [];
            const q = r?.indicators?.quote?.[0];
            if (q && ts.length >= 25) {
              const mapped: OHLCVCandle[] = [];
              for (let i = 0; i < ts.length; i++) {
                const o = q.open?.[i];
                const h = q.high?.[i];
                const l = q.low?.[i];
                const c = q.close?.[i];
                const v = q.volume?.[i] ?? 0;
                if (o != null && h != null && l != null && c != null) {
                  mapped.push({
                    time: ts[i],
                    open: roundTo(o, asset.decimals),
                    high: roundTo(Math.max(h, o, c), asset.decimals),
                    low: roundTo(Math.min(l, o, c), asset.decimals),
                    close: roundTo(c, asset.decimals),
                    volume: Math.max(0, Math.round(v)),
                  });
                }
              }
              const valid = validateCandles(mapped).slice(-150);
              if (valid.length >= 25) {
                candles = valid;
                dataMode = 'LIVE';
                provider = asset.category === 'GOLD' ? 'Yahoo COMEX Metals OHLCV' : 'Yahoo Finance Public OHLCV';
              }
            }
          }
        } catch (err) {
          diagnosticsService.log(
            'WARN',
            'ChartAdapter',
            `Yahoo candles unavailable for ${asset.symbol}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }

    if (candles.length < 25) {
      candles = this.generateDemoCandles(asset, timeframe, quote.price, 150);
      dataMode = 'DEMO';
      provider =
        quote.dataMode === 'LIVE'
          ? 'Demo Intraday Candles (Anchored to Live Spot)'
          : 'Demo OHLCV Simulator';
    }

    const indicators = computeIndicators(candles);
    const zones = detectSupportResistanceZones(candles, asset.decimals);
    const smartMoney = detectSmartMoney(candles, asset.decimals);
    const orderFlow = computeOrderFlowProfile(candles, asset.decimals, 18);

    return {
      symbol: asset.symbol,
      timeframe,
      quote,
      candles,
      indicators,
      zones,
      smartMoney,
      orderFlow,
      dataMode,
      provider,
      lastUpdated: new Date().toISOString(),
    };
  }

  public async testConnections() {
    const start = Date.now();
    const cryptoAssets = ASSET_CATALOG.filter((a) => a.category === 'CRYPTO');
    const goldAssets = ASSET_CATALOG.filter((a) => a.category === 'GOLD');
    await Promise.all([
      this.refreshAllQuotes(true),
      this.fetchFromDeltaExchange(cryptoAssets, false),
      this.fetchFromCoinDCX(cryptoAssets, false),
      this.fetchFromTwelveData(goldAssets),
    ]);
    return {
      testedAt: new Date().toISOString(),
      totalDurationMs: Date.now() - start,
      providers: diagnosticsService.getProviders(),
    };
  }
}

export const marketDataService = new MarketDataService();
