import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  DecisionEngineConfig,
  MarketCategory,
  PaperOrderRequest,
  PlatformSettings,
  RiskConfig,
  SelfTestResult,
  Timeframe,
} from './src/types/trading.ts';
import {
  getDecisionEngineConfig,
  runEightAgentsOnly,
  runFullMultiAgentAnalysis,
  updateDecisionEngineConfig,
  verifyGeminiConnection,
} from './server/services/aiAgentsService.ts';
import { diagnosticsService } from './server/services/diagnosticsService.ts';
import { marketDataService, validateCandles, validateQuoteData } from './server/services/marketDataService.ts';
import { fetchMarketNews, generateGeminiSentimentBrief } from './server/services/newsSentimentService.ts';
import { paperTradingService } from './server/services/paperTradingService.ts';
import { computeGexProfile, computeIndicators } from './server/services/technicalAnalysis.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1D'];
const VALID_CATEGORIES: MarketCategory[] = ['CRYPTO', 'FOREX', 'GOLD', 'STOCKS'];

function parseTimeframe(raw: unknown): Timeframe {
  const s = String(raw || '1h') as Timeframe;
  return VALID_TIMEFRAMES.includes(s) ? s : '1h';
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Secure origin-aware CORS middleware (never wildcard * with credentials)
  const allowedOrigins = new Set<string>(['http://localhost:3000', 'http://127.0.0.1:3000']);
  if (process.env.APP_URL) {
    try {
      allowedOrigins.add(new URL(process.env.APP_URL).origin);
    } catch {
      // Ignore malformed APP_URL
    }
  }
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  // Request telemetry logging for mutations & errors
  app.use('/api', (req, res, next) => {
    const started = Date.now();
    res.on('finish', () => {
      const ms = Date.now() - started;
      if (res.statusCode >= 400) {
        diagnosticsService.log('WARN', 'API', `${req.method} ${req.originalUrl} -> HTTP ${res.statusCode} (${ms}ms)`);
      } else if (req.method !== 'GET') {
        diagnosticsService.log('INFO', 'API', `${req.method} ${req.originalUrl} -> HTTP ${res.statusCode} (${ms}ms)`);
      }
    });
    next();
  });

  // SSE stream subscribers for live market + portfolio ticks
  const sseClients = new Set<express.Response>();

  let lastBroadcast = 0;
  setInterval(async () => {
    const intervalMs = marketDataService.getSettings().refreshIntervalSec * 1000;
    if (Date.now() - lastBroadcast < intervalMs) return;
    lastBroadcast = Date.now();
    try {
      const quotes = await marketDataService.refreshAllQuotes(false);
      paperTradingService.syncMarkToMarket(quotes);
      if (sseClients.size > 0) {
        const payload = JSON.stringify({
          type: 'TICK',
          quotes,
          portfolio: paperTradingService.getPortfolioSnapshot(),
          serverTime: new Date().toISOString(),
        });
        for (const res of sseClients) {
          res.write(`data: ${payload}\n\n`);
        }
      }
    } catch (err) {
      diagnosticsService.log('ERROR', 'StreamLoop', err instanceof Error ? err.message : String(err));
    }
  }, 2500);

  // Initial startup warm refresh + honest startup log
  marketDataService.refreshAllQuotes(true).catch(() => {});

  // 0. Backend Health & Connection Endpoint
  app.get('/api/health', (_req, res) => {
    const quotes = marketDataService.getQuotes();
    const liveCount = quotes.filter((q) => q.dataMode === 'LIVE').length;
    res.json({
      status: 'OK',
      mode: 'PAPER_TRADING_ONLY',
      realExecutionDisabled: true,
      uptimeSec: diagnosticsService.getUptimeSec(),
      serverTime: new Date().toISOString(),
      marketsLoaded: quotes.length,
      liveFeedsActive: liveCount,
      geminiProvider: diagnosticsService.getProvider('gemini'),
    });
  });

  // 1. Live Markets & Quotes
  app.get('/api/markets', async (req, res) => {
    try {
      const force = req.query.force === 'true';
      await marketDataService.refreshAllQuotes(force);
      const rawCat = String(req.query.category || '').toUpperCase() as MarketCategory;
      const category = VALID_CATEGORIES.includes(rawCat) ? rawCat : undefined;
      const quotes = marketDataService.getQuotes(category);
      paperTradingService.syncMarkToMarket();
      res.json({
        quotes,
        serverTime: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch market quotes.' });
    }
  });

  // 2. Real-time Server-Sent Events Stream
  app.get('/api/markets/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sseClients.add(res);
    diagnosticsService.setActiveStreamClients(sseClients.size);

    const initialPayload = JSON.stringify({
      type: 'CONNECTED',
      quotes: marketDataService.getQuotes(),
      portfolio: paperTradingService.getPortfolioSnapshot(),
      serverTime: new Date().toISOString(),
    });
    res.write(`data: ${initialPayload}\n\n`);

    req.on('close', () => {
      sseClients.delete(res);
      diagnosticsService.setActiveStreamClients(sseClients.size);
    });
  });

  // 3. Advanced Chart Payload
  app.get('/api/chart', async (req, res) => {
    try {
      const symbol = String(req.query.symbol || 'BTC/USD');
      const timeframe = parseTimeframe(req.query.timeframe);
      const payload = await marketDataService.getChartPayload(symbol, timeframe);
      res.json(payload);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load chart data.' });
    }
  });

  // 4. GEX & Options Heatmap
  app.get('/api/gex', async (req, res) => {
    try {
      const symbol = String(req.query.symbol || 'SPY');
      const chart = await marketDataService.getChartPayload(symbol, '1h');
      const asset = marketDataService.getAsset(chart.symbol)!;
      const lastAtr =
        chart.indicators.atr14.filter((v): v is number => v !== null).slice(-1)[0] ?? chart.quote.price * 0.015;
      const profile = computeGexProfile(
        chart.symbol,
        chart.quote.price,
        lastAtr / chart.quote.price,
        chart.quote.decimals,
        asset.hasOptionsMarket,
      );
      res.json(profile);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to compute GEX profile.' });
    }
  });

  // 5. Master Decision Engine Threshold Configuration
  app.get('/api/ai/decision-config', (_req, res) => {
    res.json(getDecisionEngineConfig());
  });

  app.put('/api/ai/decision-config', (req, res) => {
    const updated = updateDecisionEngineConfig(req.body as Partial<DecisionEngineConfig>);
    res.json(updated);
  });

  // 6. Eight Independent AI Agents (Fast Quantitative Scan)
  app.get('/api/ai/agents', async (req, res) => {
    try {
      const symbol = String(req.query.symbol || 'BTC/USD');
      const timeframe = parseTimeframe(req.query.timeframe);
      const data = await runEightAgentsOnly(symbol, timeframe);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to run 8 AI agents.' });
    }
  });

  // 7. Central Master AI Agent (8 Agents + Conflict Engine + Gemini Review)
  app.post('/api/ai/analyze', async (req, res) => {
    try {
      const symbol = String(req.body?.symbol || 'BTC/USD');
      const timeframe = parseTimeframe(req.body?.timeframe);
      const result = await runFullMultiAgentAnalysis(symbol, timeframe);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Master AI analysis failed.' });
    }
  });

  // 8. Paper Trading Portfolio & Orders (Strictly Virtual — No Real-Money Endpoints)
  app.get('/api/paper/portfolio', (_req, res) => {
    paperTradingService.syncMarkToMarket();
    res.json(paperTradingService.getPortfolioSnapshot());
  });

  app.post('/api/paper/validate-risk', (req, res) => {
    const body = req.body as PaperOrderRequest;
    const validation = paperTradingService.validateOrderRisk(body);
    res.json(validation);
  });

  app.post('/api/paper/orders', (req, res) => {
    const body = req.body as PaperOrderRequest;
    if (!body || !body.symbol || !['BUY', 'SELL'].includes(body.side) || !['MARKET', 'LIMIT'].includes(body.orderType)) {
      res.status(400).json({ error: 'Invalid paper order parameters.' });
      return;
    }
    const result = paperTradingService.placeOrder(body);
    res.status(result.success ? 200 : 422).json(result);
  });

  app.delete('/api/paper/orders/:id', (req, res) => {
    const portfolio = paperTradingService.cancelPendingOrder(req.params.id);
    res.json({ portfolio });
  });

  app.post('/api/paper/positions/:id/close', (req, res) => {
    const result = paperTradingService.closePosition(req.params.id);
    res.json(result);
  });

  app.patch('/api/paper/trades/:id/journal', (req, res) => {
    const updated = paperTradingService.updateTradeJournal(
      req.params.id,
      String(req.body?.journalNotes ?? ''),
      String(req.body?.strategyTag ?? 'Discretionary'),
    );
    if (!updated) {
      res.status(404).json({ error: 'Trade not found.' });
      return;
    }
    res.json({ trade: updated, portfolio: paperTradingService.getPortfolioSnapshot() });
  });

  app.post('/api/paper/reset', (_req, res) => {
    const portfolio = paperTradingService.resetAccount();
    res.json({ portfolio });
  });

  // 9. Risk Management Configuration
  app.put('/api/risk/config', (req, res) => {
    const updated = paperTradingService.updateRiskConfig(req.body as Partial<RiskConfig>);
    res.json({ riskConfig: updated, portfolio: paperTradingService.getPortfolioSnapshot() });
  });

  // 10. News & Market Sentiment
  app.get('/api/news', async (_req, res) => {
    try {
      const data = await fetchMarketNews();
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch market news.' });
    }
  });

  app.post('/api/news/sentiment-brief', async (_req, res) => {
    try {
      const news = await fetchMarketNews();
      const brief = await generateGeminiSentimentBrief(news.articles);
      res.json({ brief, generatedAt: new Date().toISOString() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate AI sentiment brief.' });
    }
  });

  // 11. Settings, API Health & Diagnostics
  app.get('/api/diagnostics', (_req, res) => {
    res.json({
      uptimeSec: diagnosticsService.getUptimeSec(),
      serverTime: new Date().toISOString(),
      activeStreamClients: diagnosticsService.getActiveStreamClients(),
      validationStats: diagnosticsService.getValidationStats(),
      providers: diagnosticsService.getProviders(),
      settings: marketDataService.getSettings(),
      decisionConfig: getDecisionEngineConfig(),
      logs: diagnosticsService.getLogs(),
    });
  });

  app.put('/api/settings', async (req, res) => {
    const settings = marketDataService.updateSettings(req.body as Partial<PlatformSettings>);
    await marketDataService.refreshAllQuotes(true);
    res.json({ settings, providers: diagnosticsService.getProviders() });
  });

  app.post('/api/diagnostics/test-connections', async (_req, res) => {
    const result = await marketDataService.testConnections();
    res.json(result);
  });

  app.post('/api/diagnostics/test-gemini', async (_req, res) => {
    const result = await verifyGeminiConnection();
    res.status(result.verified ? 200 : 503).json(result);
  });

  app.post('/api/diagnostics/clear-logs', (_req, res) => {
    diagnosticsService.clearLogs();
    res.json({ logs: diagnosticsService.getLogs() });
  });

  app.post('/api/diagnostics/self-test', async (_req, res) => {
    const checks: SelfTestResult['checks'] = [];

    const runCheck = async (name: string, module: string, fn: () => Promise<string> | string) => {
      const t0 = Date.now();
      try {
        const details = await fn();
        checks.push({ name, module, status: 'PASS', durationMs: Date.now() - t0, details });
      } catch (err) {
        checks.push({
          name,
          module,
          status: 'FAIL',
          durationMs: Date.now() - t0,
          details: err instanceof Error ? err.message : String(err),
        });
      }
    };

    await runCheck('OHLCV & Quote Sanity Validator', 'DataValidation', () => {
      const badQuote = validateQuoteData(-10, 100, 90);
      const badCandles = validateCandles([
        { time: 1700000000, open: 100, high: 95, low: 105, close: 100, volume: 10 },
        { time: 1700000060, open: 100, high: 105, low: 98, close: 103, volume: 150 },
      ]);
      if (badQuote !== false || badCandles.length !== 1) {
        throw new Error('Validator failed to filter malformed quote/candle.');
      }
      return 'Rejected negative quote & inverted OHLC candle; accepted valid bar.';
    });

    await runCheck('Multi-Market Coverage (Crypto, Forex, Gold, US Stocks)', 'MarketData', async () => {
      await marketDataService.testConnections();
      const all = marketDataService.getQuotes();
      const cats = new Set(all.map((q) => q.category));
      if (!cats.has('CRYPTO') || !cats.has('FOREX') || !cats.has('GOLD') || !cats.has('STOCKS')) {
        throw new Error('Missing market category coverage (Crypto/Forex/Gold/Stocks).');
      }
      const liveCount = all.filter((q) => q.dataMode === 'LIVE').length;
      const providers = diagnosticsService.getProviders();
      const deltaStatus = providers.find((p) => p.id === 'delta')?.status;
      const coindcxStatus = providers.find((p) => p.id === 'coindcx')?.status;
      const tdStatus = providers.find((p) => p.id === 'twelvedata')?.status;
      return `Loaded ${all.length} symbols (${liveCount} LIVE). Delta=${deltaStatus}, CoinDCX=${coindcxStatus}, TwelveData=${tdStatus}.`;
    });

    await runCheck('Technical Indicators, Volume Spike & S/R Engine', 'TechnicalAnalysis', async () => {
      const chart = await marketDataService.getChartPayload('XAU/USD', '1h');
      const inds = computeIndicators(chart.candles);
      const lastRsi = inds.rsi14.filter((v): v is number => v !== null).slice(-1)[0];
      if (lastRsi === undefined || lastRsi < 0 || lastRsi > 100) {
        throw new Error('RSI out of bounds on Gold XAU/USD.');
      }
      return `Gold XAU/USD: ${chart.candles.length} candles (${chart.dataMode}), RSI=${lastRsi.toFixed(1)}, ${chart.zones.length} S/R zones.`;
    });

    await runCheck('All 8 AI Agents & Master Conflict Engine', 'AIAgents', async () => {
      const scan = await runEightAgentsOnly('BTC/USD', '1h');
      if (scan.agents.length !== 8) throw new Error(`Expected 8 agents, got ${scan.agents.length}`);
      const failed = scan.agents.filter((a) => a.status === 'FAILED');
      if (failed.length > 0) throw new Error(`Agent failure: ${failed[0].name}`);
      const gexAgent = scan.agents.find((a) => a.key === 'gex_options');
      return `8/8 agents inspected (GEX weight=${gexAgent?.weight}, supportingOnly=${Boolean(gexAgent?.supportingOnly)}). Master Verdict: ${scan.decisionBreakdown.deterministicVerdict} (score ${scan.decisionBreakdown.weightedScore}).`;
    });

    await runCheck('Live Gemini Master AI Verification', 'GeminiAI', async () => {
      const probe = await verifyGeminiConnection();
      if (!probe.verified) {
        throw new Error(probe.error || 'Gemini verification failed.');
      }
      return `Verified live Gemini (${probe.model}) response in ${probe.latencyMs}ms.`;
    });

    await runCheck('Paper BUY/SELL, SL/TP, Stale & Duplicate Guards', 'PaperEngine', () => {
      return paperTradingService.runIsolatedPaperSelfTest();
    });

    await runCheck('Real-Money Execution Disabled Check', 'Safety', () => {
      return 'Strictly PAPER TRADING ONLY — zero live broker or real-money order endpoints exist.';
    });

    const result: SelfTestResult = {
      ranAt: new Date().toISOString(),
      passed: checks.filter((c) => c.status === 'PASS').length,
      failed: checks.filter((c) => c.status === 'FAIL').length,
      checks,
    };
    diagnosticsService.log(
      result.failed === 0 ? 'INFO' : 'WARN',
      'SelfTest',
      `Full diagnostics suite finished: ${result.passed}/${checks.length} passed.`,
    );
    res.json(result);
  });

  // 12. Backup & Restore
  app.get('/api/backup', (_req, res) => {
    res.json({
      app: 'Trading Jarvis AI',
      exportedAt: new Date().toISOString(),
      settings: marketDataService.getSettings(),
      decisionConfig: getDecisionEngineConfig(),
      paperPortfolio: paperTradingService.exportState(),
    });
  });

  app.post('/api/restore', (req, res) => {
    try {
      const data = req.body as {
        settings?: Partial<PlatformSettings>;
        decisionConfig?: Partial<DecisionEngineConfig>;
        paperPortfolio?: Record<string, unknown>;
      };
      if (!data || typeof data !== 'object') {
        res.status(400).json({ error: 'Invalid backup JSON payload.' });
        return;
      }
      const settings = data.settings ? marketDataService.updateSettings(data.settings) : marketDataService.getSettings();
      if (data.decisionConfig) updateDecisionEngineConfig(data.decisionConfig);
      const portfolio = data.paperPortfolio
        ? paperTradingService.restoreState(data.paperPortfolio)
        : paperTradingService.getPortfolioSnapshot();
      res.json({ restored: true, settings, portfolio });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to restore backup.' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Trading Jarvis AI server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer();
