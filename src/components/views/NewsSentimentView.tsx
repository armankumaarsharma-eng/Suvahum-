import React, { useEffect, useState } from 'react';
import { Brain, ExternalLink, RefreshCw } from 'lucide-react';
import type { MarketCategory, NewsArticle } from '../../types/trading';
import { formatDateTime } from '../../lib/formatters';

interface SentimentBrief {
  overallBias: string;
  sentimentScore: number;
  executiveBrief: string;
  keyThemes: string[];
  riskWatch: string;
}

export const NewsSentimentView: React.FC = () => {
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [sourceLabel, setSourceLabel] = useState('');
  const [isLiveFeed, setIsLiveFeed] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | MarketCategory | 'MACRO'>('ALL');

  const [brief, setBrief] = useState<SentimentBrief | null>(null);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [isGeneratingBrief, setIsGeneratingBrief] = useState(false);

  const loadNews = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/news');
      const json = await res.json();
      setArticles(json.articles ?? []);
      setSourceLabel(json.sourceLabel ?? '');
      setIsLiveFeed(Boolean(json.isLiveFeed));
      setFeedError(json.error ?? null);
    } catch (err) {
      setFeedError(err instanceof Error ? err.message : 'Failed to fetch market news.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadNews();
  }, []);

  const handleGenerateBrief = async () => {
    setIsGeneratingBrief(true);
    setBriefError(null);
    try {
      const res = await fetch('/api/news/sentiment-brief', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Sentiment synthesis failed.');
      setBrief(json.brief);
    } catch (err) {
      setBriefError(err instanceof Error ? err.message : 'Unable to generate AI sentiment brief.');
    } finally {
      setIsGeneratingBrief(false);
    }
  };

  const filtered = articles.filter((a) => (categoryFilter === 'ALL' ? true : a.category === categoryFilter));
  const bullCount = filtered.filter((a) => a.sentiment === 'BULLISH').length;
  const bearCount = filtered.filter((a) => a.sentiment === 'BEARISH').length;
  const neutralCount = filtered.length - bullCount - bearCount;

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">News &amp; Cross-Market Sentiment</h2>
          <div className="mt-1 text-xs text-slate-400 flex flex-wrap items-center gap-2">
            <span className={isLiveFeed ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
              {isLiveFeed ? 'Live Financial Wire' : 'Telemetry Fallback Digest'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{sourceLabel || 'Loading...'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {bullCount} Bullish / {bearCount} Bearish / {neutralCount} Neutral
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#090D14] border border-slate-800 rounded-md">
            {(['ALL', 'CRYPTO', 'STOCKS', 'FOREX', 'MACRO'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap ${
                  categoryFilter === cat ? 'bg-slate-800 text-slate-100 font-medium' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {cat === 'ALL' ? 'All' : cat}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={loadNews}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-md whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleGenerateBrief}
            disabled={isGeneratingBrief || articles.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-md whitespace-nowrap"
          >
            <Brain className="w-3.5 h-3.5" />
            <span>{isGeneratingBrief ? 'Synthesizing...' : 'AI Sentiment Brief'}</span>
          </button>
        </div>
      </div>

      {feedError && (
        <div className="bg-amber-950/20 border border-amber-800/60 rounded-lg p-3.5 text-xs text-amber-300">
          {feedError}
        </div>
      )}

      {briefError && (
        <div className="bg-red-950/30 border border-red-800/70 rounded-lg p-3.5 text-xs text-red-300">
          {briefError}
        </div>
      )}

      {/* Optional Gemini AI Sentiment Synthesis Card */}
      {brief && (
        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-3">
            <div>
              <div className="text-xs text-slate-400">Gemini Cross-Asset Sentiment Synthesis</div>
              <div className="text-lg font-bold text-slate-100 mt-0.5">{brief.overallBias}</div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-xs text-slate-400">Sentiment Index</div>
              <div
                className={`text-xl font-bold ${
                  brief.sentimentScore > 15
                    ? 'text-emerald-400'
                    : brief.sentimentScore < -15
                      ? 'text-red-400'
                      : 'text-amber-400'
                }`}
              >
                {brief.sentimentScore > 0 ? `+${brief.sentimentScore}` : brief.sentimentScore}
              </div>
            </div>
          </div>
          <p className="text-sm text-slate-200 leading-relaxed">{brief.executiveBrief}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 text-xs">
            <div>
              <div className="text-slate-400 mb-1.5 font-medium">Key Market Themes</div>
              <ul className="space-y-1 text-slate-300">
                {brief.keyThemes.map((t, i) => (
                  <li key={i}>— {t}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="text-slate-400 mb-1.5 font-medium">Primary Risk Watch</div>
              <p className="text-slate-300 leading-relaxed">{brief.riskWatch}</p>
            </div>
          </div>
        </div>
      )}

      {/* Articles Feed */}
      <div className="bg-[#0F1622] border border-slate-800 rounded-lg divide-y divide-slate-800/80">
        {filtered.map((item) => {
          const sentimentColor =
            item.sentiment === 'BULLISH'
              ? 'text-emerald-400'
              : item.sentiment === 'BEARISH'
                ? 'text-red-400'
                : 'text-slate-400';
          return (
            <div key={item.id} className="p-5 hover:bg-slate-800/25 transition-colors">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-slate-300">{item.source}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{formatDateTime(item.publishedAt)}</span>
                </div>
                <div className={`font-mono font-semibold ${sentimentColor}`}>
                  {item.sentiment} ({item.sentimentScore > 0 ? `+${item.sentimentScore}` : item.sentimentScore})
                </div>
              </div>

              <h3 className="mt-2 text-sm font-semibold text-slate-100 leading-snug">{item.title}</h3>
              <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">{item.summary}</p>

              {item.url && item.url !== '#' && (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2.5 inline-flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300"
                >
                  <span>Read source article</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          );
        })}

        {filtered.length === 0 && !isLoading && (
          <div className="p-10 text-center text-xs text-slate-400">No headlines match the selected category filter.</div>
        )}
      </div>
    </div>
  );
};
