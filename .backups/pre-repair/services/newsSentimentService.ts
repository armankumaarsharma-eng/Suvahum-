import { GoogleGenAI, Type } from '@google/genai';
import type { MarketCategory, NewsArticle } from '../../src/types/trading.ts';
import { diagnosticsService } from './diagnosticsService.ts';
import { marketDataService } from './marketDataService.ts';

const BULLISH_TERMS = [
  'rally', 'surge', 'breakout', 'inflow', 'inflows', 'bullish', 'record', 'beat', 'beats',
  'upgrade', 'growth', 'adoption', 'approval', 'gain', 'gains', 'soar', 'rebound', 'strong',
];

const BEARISH_TERMS = [
  'drop', 'crash', 'selloff', 'outflow', 'outflows', 'bearish', 'miss', 'downgrade', 'hack',
  'lawsuit', 'ban', 'plunge', 'slump', 'recession', 'warning', 'inflation', 'tumble', 'weak',
];

function scoreHeadlineSentiment(text: string): { sentiment: NewsArticle['sentiment']; score: number } {
  const lower = text.toLowerCase();
  let score = 0;
  for (const w of BULLISH_TERMS) if (lower.includes(w)) score += 0.25;
  for (const w of BEARISH_TERMS) if (lower.includes(w)) score -= 0.25;
  score = Math.max(-1, Math.min(1, Math.round(score * 100) / 100));
  const sentiment: NewsArticle['sentiment'] = score > 0.15 ? 'BULLISH' : score < -0.15 ? 'BEARISH' : 'NEUTRAL';
  return { sentiment, score };
}

function classifyCategory(text: string): MarketCategory | 'MACRO' {
  const lower = text.toLowerCase();
  if (/bitcoin|btc|eth|ethereum|crypto|solana|binance|defi|token|blockchain/.test(lower)) return 'CRYPTO';
  if (/eur|usd|gbp|jpy|forex|fx|ecb|boj|currency|dollar|yen/.test(lower)) return 'FOREX';
  if (/nasdaq|nyse|s&p|nvda|nvidia|apple|aapl|msft|tesla|tsla|earnings|stock|equities/.test(lower)) return 'STOCKS';
  return 'MACRO';
}

function safeHttpUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
    return '#';
  } catch {
    return '#';
  }
}

export async function fetchMarketNews(): Promise<{
  articles: NewsArticle[];
  isLiveFeed: boolean;
  sourceLabel: string;
  fetchedAt: string;
  error?: string;
}> {
  const fetchedAt = new Date().toISOString();

  // Attempt live public news from CryptoCompare News API (no key required)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch('https://min-api.cryptocompare.com/data/v2/news/?lang=EN', {
      signal: controller.signal,
      headers: { 'User-Agent': 'TradingJarvisAI/1.0' },
    });
    clearTimeout(timer);

    if (res.ok) {
      const json = (await res.json()) as {
        Data?: Array<{
          id?: string;
          title?: string;
          body?: string;
          source?: string;
          url?: string;
          published_on?: number;
        }>;
      };
      const items = json.Data?.slice(0, 16) ?? [];
      if (items.length > 0) {
        const articles: NewsArticle[] = items.map((item, idx) => {
          const title = item.title || 'Market Update';
          const summary = (item.body || '').slice(0, 220) + ((item.body || '').length > 220 ? '...' : '');
          const { sentiment, score } = scoreHeadlineSentiment(`${title} ${summary}`);
          return {
            id: String(item.id || `live-${idx}`),
            title,
            summary,
            source: item.source || 'CryptoCompare News',
            url: safeHttpUrl(item.url || ''),
            publishedAt: item.published_on ? new Date(item.published_on * 1000).toISOString() : fetchedAt,
            category: classifyCategory(`${title} ${summary}`),
            sentiment,
            sentimentScore: score,
            isLiveFeed: true,
          };
        });
        return {
          articles,
          isLiveFeed: true,
          sourceLabel: 'CryptoCompare Public Financial Wire',
          fetchedAt,
        };
      }
    }
  } catch (err) {
    diagnosticsService.log(
      'WARN',
      'NewsService',
      `External news wire unavailable: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  // Honest fallback: generate structured market-state digests strictly from actual active market quotes (never fabricated headlines!)
  const quotes = marketDataService.getQuotes();
  const topMovers = [...quotes].sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent)).slice(0, 8);
  const articles: NewsArticle[] = topMovers.map((q) => {
    const dir = q.changePercent >= 0 ? 'advances' : 'retreats';
    const sentiment: NewsArticle['sentiment'] =
      q.changePercent > 0.4 ? 'BULLISH' : q.changePercent < -0.4 ? 'BEARISH' : 'NEUTRAL';
    return {
      id: `digest-${q.symbol}`,
      title: `${q.symbol} (${q.name}) ${dir} ${Math.abs(q.changePercent).toFixed(2)}% to ${q.price.toFixed(q.decimals)}`,
      summary: `Automated telemetry brief (${q.dataMode} feed via ${q.provider}). 24h range: ${q.low24h.toFixed(q.decimals)} – ${q.high24h.toFixed(q.decimals)}. External news RSS wire is currently unreachable from this host.`,
      source: `Trading Jarvis Telemetry (${q.dataMode})`,
      url: '#',
      publishedAt: q.lastUpdated,
      category: q.category,
      sentiment,
      sentimentScore: Math.max(-1, Math.min(1, Number((q.changePercent / 5).toFixed(2)))),
      isLiveFeed: false,
    };
  });

  return {
    articles,
    isLiveFeed: false,
    sourceLabel: 'Market Telemetry Digest (External News Wire Offline)',
    fetchedAt,
    error: 'External financial news wire unreachable; displaying quantitative price-mover digests from active quotes.',
  };
}

export async function generateGeminiSentimentBrief(articles: NewsArticle[]) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const headlines = articles.slice(0, 12).map((a) => `[${a.category}] (${a.sentiment}) ${a.title}`);
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Synthesize the cross-market sentiment across Crypto, Forex, and US Equities based strictly on these current headlines:\n${headlines.join('\n')}`,
    config: {
      systemInstruction:
        'You are an institutional macro & cross-asset strategist. Summarize sentiment concisely without fabricating statistics or events not in the input.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          overallBias: { type: Type.STRING, description: 'RISK-ON, RISK-OFF, or MIXED' },
          sentimentScore: { type: Type.INTEGER, description: '-100 to 100' },
          executiveBrief: { type: Type.STRING },
          keyThemes: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          riskWatch: { type: Type.STRING },
        },
        required: ['overallBias', 'sentimentScore', 'executiveBrief', 'keyThemes', 'riskWatch'],
      },
    },
  });

  return JSON.parse((response.text ?? '{}').trim());
}
