import type { ProviderHealth, SystemLogEntry } from '../../src/types/trading.ts';

const MAX_LOGS = 200;
const startedAt = Date.now();

class DiagnosticsService {
  private logs: SystemLogEntry[] = [];
  private activeStreamClients = 0;
  private validationStats = {
    quotesValidated: 0,
    quotesRejected: 0,
    candlesValidated: 0,
    candlesRejected: 0,
  };
  private providers = new Map<string, ProviderHealth>();

  constructor() {
    this.initDefaultProviders();
    this.log('INFO', 'System', 'Trading Jarvis AI backend server initialized (Paper Trading Only mode).');
  }

  private initDefaultProviders() {
    const defaults: ProviderHealth[] = [
      {
        id: 'binance',
        name: 'Binance Spot Public Feed',
        category: 'CRYPTO',
        status: 'DEMO_FALLBACK',
        mode: 'DEMO',
        lastSuccessAt: null,
        lastError: null,
        latencyMs: null,
        configuredViaEnv: Boolean(process.env.BINANCE_API_KEY),
        envVarName: 'BINANCE_API_KEY (optional for public tickers)',
      },
      {
        id: 'delta',
        name: 'Delta Exchange Public Feed',
        category: 'CRYPTO',
        status: 'NOT_CONFIGURED',
        mode: 'DEMO',
        lastSuccessAt: null,
        lastError: 'Standby — select Delta Exchange or click Test API Connection to verify live feed.',
        latencyMs: null,
        configuredViaEnv: Boolean(process.env.DELTA_API_KEY),
        envVarName: 'DELTA_API_KEY (optional for public tickers)',
      },
      {
        id: 'coindcx',
        name: 'CoinDCX Public Ticker Feed',
        category: 'CRYPTO',
        status: 'NOT_CONFIGURED',
        mode: 'DEMO',
        lastSuccessAt: null,
        lastError: 'Standby — select CoinDCX or click Test API Connection to verify live feed.',
        latencyMs: null,
        configuredViaEnv: Boolean(process.env.COINDCX_API_KEY),
        envVarName: 'COINDCX_API_KEY (optional for public tickers)',
      },
      {
        id: 'twelvedata',
        name: 'Twelve Data Multi-Asset API',
        category: 'FOREX',
        status: Boolean(process.env.TWELVE_DATA_API_KEY) ? 'DEGRADED' : 'NOT_CONFIGURED',
        mode: 'DEMO',
        lastSuccessAt: null,
        lastError: Boolean(process.env.TWELVE_DATA_API_KEY)
          ? 'Configured via env; awaiting verification probe.'
          : 'TWELVE_DATA_API_KEY is not set in backend secrets.',
        latencyMs: null,
        configuredViaEnv: Boolean(process.env.TWELVE_DATA_API_KEY),
        envVarName: 'TWELVE_DATA_API_KEY',
      },
      {
        id: 'forex',
        name: 'Frankfurter / Open ER Forex Feed',
        category: 'FOREX',
        status: 'DEMO_FALLBACK',
        mode: 'DEMO',
        lastSuccessAt: null,
        lastError: null,
        latencyMs: null,
        configuredViaEnv: Boolean(process.env.TWELVE_DATA_API_KEY),
        envVarName: 'Public ECB / Open ER (no key required)',
      },
      {
        id: 'gold',
        name: 'Gold & Metals (COMEX Yahoo / Twelve Data)',
        category: 'GOLD',
        status: 'DEMO_FALLBACK',
        mode: 'DEMO',
        lastSuccessAt: null,
        lastError: null,
        latencyMs: null,
        configuredViaEnv: Boolean(process.env.TWELVE_DATA_API_KEY),
        envVarName: 'Public COMEX Futures / TWELVE_DATA_API_KEY',
      },
      {
        id: 'stocks',
        name: 'US Equities (Yahoo Finance / Twelve Data)',
        category: 'STOCKS',
        status: 'DEMO_FALLBACK',
        mode: 'DEMO',
        lastSuccessAt: null,
        lastError: null,
        latencyMs: null,
        configuredViaEnv: Boolean(process.env.POLYGON_API_KEY || process.env.FINNHUB_API_KEY),
        envVarName: 'POLYGON_API_KEY / TWELVE_DATA_API_KEY (optional)',
      },
      {
        id: 'options',
        name: 'Options & GEX Dealer Chain',
        category: 'OPTIONS',
        status: Boolean(process.env.POLYGON_API_KEY) ? 'DEGRADED' : 'NOT_CONFIGURED',
        mode: 'MODELLED',
        lastSuccessAt: null,
        lastError: Boolean(process.env.POLYGON_API_KEY)
          ? 'POLYGON_API_KEY detected; OPRA options entitlement required for live GEX.'
          : 'Live OPRA options key not configured; GEX treated strictly as low-confidence supporting info.',
        latencyMs: null,
        configuredViaEnv: Boolean(process.env.POLYGON_API_KEY),
        envVarName: 'POLYGON_API_KEY',
      },
      {
        id: 'gemini',
        name: 'Gemini Master AI Orchestrator',
        category: 'AI',
        status: Boolean(process.env.GEMINI_API_KEY) ? 'DEGRADED' : 'NOT_CONFIGURED',
        mode: 'SERVER_API',
        lastSuccessAt: null,
        lastError: Boolean(process.env.GEMINI_API_KEY)
          ? 'Key detected in server environment; awaiting live verification test.'
          : 'GEMINI_API_KEY not detected in server environment.',
        latencyMs: null,
        configuredViaEnv: Boolean(process.env.GEMINI_API_KEY),
        envVarName: 'GEMINI_API_KEY',
      },
    ];

    for (const p of defaults) {
      this.providers.set(p.id, p);
    }
  }

  public log(level: 'INFO' | 'WARN' | 'ERROR', module: string, message: string) {
    const entry: SystemLogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      level,
      module,
      message,
    };
    this.logs.unshift(entry);
    if (this.logs.length > MAX_LOGS) {
      this.logs.length = MAX_LOGS;
    }
  }

  public clearLogs() {
    this.logs = [];
    this.log('INFO', 'Diagnostics', 'System logs cleared by operator.');
  }

  public getLogs(): SystemLogEntry[] {
    return this.logs;
  }

  public updateProvider(id: string, patch: Partial<ProviderHealth>) {
    const existing = this.providers.get(id);
    if (!existing) return;
    this.providers.set(id, { ...existing, ...patch });
  }

  public getProvider(id: string): ProviderHealth | undefined {
    return this.providers.get(id);
  }

  public getProviders(): ProviderHealth[] {
    // Keep env presence accurate without ever claiming CONNECTED until actually verified
    const gemini = this.providers.get('gemini');
    if (gemini) {
      gemini.configuredViaEnv = Boolean(process.env.GEMINI_API_KEY);
      if (!gemini.configuredViaEnv) {
        gemini.status = 'NOT_CONFIGURED';
        gemini.lastError = 'GEMINI_API_KEY not detected in server environment.';
      }
    }
    const td = this.providers.get('twelvedata');
    if (td) {
      td.configuredViaEnv = Boolean(process.env.TWELVE_DATA_API_KEY);
      if (!td.configuredViaEnv) {
        td.status = 'NOT_CONFIGURED';
      }
    }
    return Array.from(this.providers.values());
  }

  public recordQuoteValidation(passed: boolean) {
    if (passed) this.validationStats.quotesValidated += 1;
    else this.validationStats.quotesRejected += 1;
  }

  public recordCandleValidation(passedCount: number, rejectedCount: number) {
    this.validationStats.candlesValidated += passedCount;
    this.validationStats.candlesRejected += rejectedCount;
  }

  public getValidationStats() {
    return { ...this.validationStats };
  }

  public setActiveStreamClients(count: number) {
    this.activeStreamClients = count;
  }

  public getActiveStreamClients() {
    return this.activeStreamClients;
  }

  public getUptimeSec() {
    return Math.floor((Date.now() - startedAt) / 1000);
  }
}

export const diagnosticsService = new DiagnosticsService();
