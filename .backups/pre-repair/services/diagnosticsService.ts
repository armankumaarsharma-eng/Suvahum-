import type { ProviderHealth, SystemLogEntry } from '../../src/types/trading.ts';

const MAX_LOGS = 120;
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
    this.log('INFO', 'System', 'Trading Jarvis AI backend services initialized.');
  }

  private initDefaultProviders() {
    const defaults: ProviderHealth[] = [
      {
        id: 'crypto',
        name: 'Binance / CoinGecko Public Feed',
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
        id: 'forex',
        name: 'Frankfurter / Open ER FX Feed',
        category: 'FOREX',
        status: 'DEMO_FALLBACK',
        mode: 'DEMO',
        lastSuccessAt: null,
        lastError: null,
        latencyMs: null,
        configuredViaEnv: Boolean(process.env.TWELVE_DATA_API_KEY),
        envVarName: 'TWELVE_DATA_API_KEY (optional)',
      },
      {
        id: 'stocks',
        name: 'Yahoo Finance / Polygon US Equities',
        category: 'STOCKS',
        status: 'DEMO_FALLBACK',
        mode: 'DEMO',
        lastSuccessAt: null,
        lastError: null,
        latencyMs: null,
        configuredViaEnv: Boolean(process.env.POLYGON_API_KEY || process.env.FINNHUB_API_KEY),
        envVarName: 'POLYGON_API_KEY or FINNHUB_API_KEY (optional)',
      },
      {
        id: 'options',
        name: 'Options & GEX Dealer Chain',
        category: 'OPTIONS',
        status: Boolean(process.env.POLYGON_API_KEY) ? 'DEGRADED' : 'UNCONFIGURED',
        mode: 'MODELLED',
        lastSuccessAt: null,
        lastError: Boolean(process.env.POLYGON_API_KEY)
          ? null
          : 'Live OPRA/Polygon options chain key not configured; running clearly labelled modelled GEX analytics.',
        latencyMs: null,
        configuredViaEnv: Boolean(process.env.POLYGON_API_KEY),
        envVarName: 'POLYGON_API_KEY',
      },
      {
        id: 'gemini',
        name: 'Gemini Master AI Orchestrator',
        category: 'AI',
        status: Boolean(process.env.GEMINI_API_KEY) ? 'CONNECTED' : 'UNCONFIGURED',
        mode: 'SERVER_API',
        lastSuccessAt: null,
        lastError: Boolean(process.env.GEMINI_API_KEY) ? null : 'GEMINI_API_KEY not detected in server environment.',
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

  public getProviders(): ProviderHealth[] {
    // Re-check GEMINI_API_KEY dynamically in case env was injected
    const gemini = this.providers.get('gemini');
    if (gemini) {
      const hasKey = Boolean(process.env.GEMINI_API_KEY);
      if (hasKey && gemini.status === 'UNCONFIGURED') {
        gemini.status = 'CONNECTED';
        gemini.configuredViaEnv = true;
        gemini.lastError = null;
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
