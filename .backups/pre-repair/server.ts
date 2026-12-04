import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  MarketCategory,
  PaperOrderRequest,
  PlatformSettings,
  RiskConfig,
  SelfTestResult,
  Timeframe,
} from './src/types/trading.ts';
import { runEightAgentsOnly, runFullMultiAgentAnalysis } from './server/services/aiAgentsService.ts';
import { diagnosticsService } from './server/services/diagnosticsService.ts';
import { marketDataService, validateCandles, validateQuoteData } from './server/services/marketDataService.ts';
import { fetchMarketNews, generateGeminiSentimentBrief } from './server/services/newsSentimentService.ts';
import { paperTradingService } from './server/services/paperTradingService.ts';
import { computeGexProfile, computeIndicators } from './server/services/technicalAnalysis.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1D'];
const VALID_CATEGORIES: MarketCategory[] = ['CRYPTO', 'FOREX', 'STOCKS'];

function parseTimeframe(raw: unknown): Timeframe {
  const s = String(raw || '1h') as Timeframe;
  return VALID_TIMEFRAMES.includes(s) ? s : '1h';
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // SSE stream subscribers for live market + portfolio ticks
  const sseClients = new Set<express.Response>();

  // Background refresh loop respecting configured refresh interval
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

  // Initial warm refresh on startup
  marketDataService.refreshAllQuotes(true).catch(() => {});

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

  // 5. Eight Independent AI Agents (Fast Quantitative Scan)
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

  // 6. Central Master AI Agent (8 Agents + Server-Side Gemini Synthesis)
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

  // 7. Paper Trading Portfolio & Orders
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

  // 8. Risk Management Configuration
  app.put('/api/risk/config', (req, res) => {
    const updated = paperTradingService.updateRiskConfig(req.body as Partial<RiskConfig>);
    res.json({ riskConfig: updated, portfolio: paperTradingService.getPortfolioSnapshot() });
  });

  // 9. News & Market Sentiment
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

  // 10. Settings, API Health & Diagnostics
  app.get('/api/diagnostics', (_req, res) => {
    res.json({
      uptimeSec: diagnosticsService.getUptimeSec(),
      serverTime: new Date().toISOString(),
      activeStreamClients: diagnosticsService.getActiveStreamClients(),
      validationStats: diagnosticsService.getValidationStats(),
      providers: diagnosticsService.getProviders(),
      settings: marketDataService.getSettings(),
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
        { time: 1700000000, open: 100, high: 95, low: 105, close: 100, volume: 10 }, // invalid high < low
        { time: 1700000060, open: 100, high: 105, low: 98, close: 103, volume: 150 }, // valid
      ]);
      if (badQuote !== false || badCandles.length !== 1) {
        throw new Error('Validator failed to filter malformed quote/candle.');
      }
      return 'Rejected negative quote & inverted OHLC candle; accepted valid bar.';
    });

    await runCheck('Multi-Market Adapter Coverage', 'MarketData', () => {
      const all = marketDataService.getQuotes();
      const cats = new Set(all.map((q) => q.category));
      if (!cats.has('CRYPTO') || !cats.has('FOREX') || !cats.has('STOCKS')) {
        throw new Error('Missing market category coverage.');
      }
      const liveCount = all.filter((q) => q.dataMode === 'LIVE').length;
      return `Loaded ${all.length} symbols across Crypto, Forex & US Stocks (${liveCount} LIVE, ${all.length - liveCount} DEMO).`;
    });

    await runCheck('Technical Indicators & Smart Money Engine', 'TechnicalAnalysis', async () => {
      const chart = await marketDataService.getChartPayload('BTC/USD', '1h');
      const inds = computeIndicators(chart.candles);
      const lastRsi = inds.rsi14.filter((v): v is number => v !== null).slice(-1)[0];
      if (lastRsi === undefined || lastRsi < 0 || lastRsi > 100) {
        throw new Error('RSI out of bounds.');
      }
      return `Computed ${chart.candles.length} candles, RSI=${lastRsi.toFixed(1)}, ${chart.zones.length} S/R zones, ${chart.smartMoney.length} SMC events.`;
    });

    await runCheck('Eight Independent AI Agent Modules', 'AIAgents', async () => {
      const scan = await runEightAgentsOnly('NVDA', '1h');
      if (scan.agents.length !== 8) {
        throw new Error(`Expected 8 agents, got ${scan.agents.length}`);
      }
      return `All 8 agent modules executed cleanly for NVDA (Gate: ${scan.agents[6].metrics[0]?.value}).`;
    });

    await runCheck('Risk Guardrail Rejection Check', 'RiskEngine', () => {
      const resCheck = paperTradingService.validateOrderRisk({
        symbol: 'BTC/USD',
        side: 'BUY',
        orderType: 'MARKET',
        quantity: 9999,
        stopLoss: 1,
      });
      if (resCheck.allowed) {
        throw new Error('Risk engine failed to block oversized order.');
      }
      return `Correctly blocked oversized trade: "${resCheck.reasons[0]}"`;
    });

    await runCheck('Gemini Server Environment Check', 'MasterAI', () => {
      if (!process.env.GEMINI_API_KEY) {
        throw new Error('GEMINI_API_KEY not found in server environment.');
      }
      return 'GEMINI_API_KEY detected securely on backend (never sent to client).';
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
      `Diagnostics suite finished: ${result.passed}/${checks.length} passed.`,
    );
    res.json(result);
  });

  // 11. Backup & Restore
  app.get('/api/backup', (_req, res) => {
    res.json({
      app: 'Trading Jarvis AI',
      exportedAt: new Date().toISOString(),
      settings: marketDataService.getSettings(),
      paperPortfolio: paperTradingService.exportState(),
    });
  });

  app.post('/api/restore', (req, res) => {
    try {
      const data = req.body as {
        settings?: Partial<PlatformSettings>;
        paperPortfolio?: Record<string, unknown>;
      };
      if (!data || typeof data !== 'object') {
        res.status(400).json({ error: 'Invalid backup JSON payload.' });
        return;
      }
      const settings = data.settings ? marketDataService.updateSettings(data.settings) : marketDataService.getSettings();
      const portfolio = data.paperPortfolio
        ? paperTradingService.restoreState(data.paperPortfolio)
        : paperTradingService.getPortfolioSnapshot();
      res.json({ restored: true, settings, portfolio });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to restore backup.' });
    }
  });

  // Vite dev middleware vs production static assets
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
