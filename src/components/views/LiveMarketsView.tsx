import React, { useMemo, useState } from 'react';
import { Brain, CandlestickChart, RefreshCw, Search, ShoppingCart } from 'lucide-react';
import type { MarketCategory, MarketQuote } from '../../types/trading';
import { formatCompactVolume, formatPrice, formatTimeShort } from '../../lib/formatters';

interface Props {
  quotes: MarketQuote[];
  activeSymbol: string;
  onSelectSymbol: (symbol: string) => void;
  onNavigate: (tab: string) => void;
  onForceRefresh: () => void;
  isRefreshing: boolean;
}

export const LiveMarketsView: React.FC<Props> = ({
  quotes,
  activeSymbol,
  onSelectSymbol,
  onNavigate,
  onForceRefresh,
  isRefreshing,
}) => {
  const [category, setCategory] = useState<'ALL' | MarketCategory>('ALL');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'symbol' | 'price' | 'changePercent' | 'volume24h'>('symbol');
  const [sortAsc, setSortAsc] = useState(true);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotes
      .filter((item) => (category === 'ALL' ? true : item.category === category))
      .filter(
        (item) =>
          !q ||
          item.symbol.toLowerCase().includes(q) ||
          item.name.toLowerCase().includes(q) ||
          item.exchange.toLowerCase().includes(q),
      )
      .sort((a, b) => {
        const dir = sortAsc ? 1 : -1;
        if (sortBy === 'symbol') return a.symbol.localeCompare(b.symbol) * dir;
        return (a[sortBy] - b[sortBy]) * dir;
      });
  }, [quotes, category, search, sortBy, sortAsc]);

  const toggleSort = (col: typeof sortBy) => {
    if (sortBy === col) setSortAsc(!sortAsc);
    else {
      setSortBy(col);
      setSortAsc(col === 'symbol');
    }
  };

  const liveCount = quotes.filter((q) => q.dataMode === 'LIVE').length;
  const demoCount = quotes.length - liveCount;

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#0F1622] border border-slate-800 rounded-lg p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#090D14] border border-slate-800 rounded-lg">
            {(['ALL', 'CRYPTO', 'FOREX', 'GOLD', 'STOCKS'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  category === cat
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {cat === 'ALL'
                  ? 'All Markets'
                  : cat === 'STOCKS'
                    ? 'US Stocks'
                    : cat === 'CRYPTO'
                      ? 'Crypto'
                      : cat === 'GOLD'
                        ? 'Gold & Metals'
                        : 'Forex'}
              </button>
            ))}
          </div>
          <div className="text-xs text-slate-400 px-2">
            <span className="text-emerald-400 font-mono">{liveCount} Live</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className="text-amber-400 font-mono">{demoCount} Demo</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex-1 md:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter ticker, name, exchange..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#090D14] border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>
          <button
            type="button"
            onClick={onForceRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Refresh Feed</span>
          </button>
        </div>
      </div>

      {/* Market Table */}
      <div className="bg-[#0F1622] border border-slate-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-3 px-4 font-medium">
                  <button type="button" onClick={() => toggleSort('symbol')} className="hover:text-slate-200">
                    Instrument {sortBy === 'symbol' ? (sortAsc ? '↑' : '↓') : ''}
                  </button>
                </th>
                <th className="py-3 px-3 font-medium">Class / Venue</th>
                <th className="py-3 px-3 font-medium text-right">
                  <button type="button" onClick={() => toggleSort('price')} className="hover:text-slate-200">
                    Last Price {sortBy === 'price' ? (sortAsc ? '↑' : '↓') : ''}
                  </button>
                </th>
                <th className="py-3 px-3 font-medium text-right">Bid / Ask</th>
                <th className="py-3 px-3 font-medium text-right">
                  <button type="button" onClick={() => toggleSort('changePercent')} className="hover:text-slate-200">
                    24h Change {sortBy === 'changePercent' ? (sortAsc ? '↑' : '↓') : ''}
                  </button>
                </th>
                <th className="py-3 px-3 font-medium text-right">24h Range</th>
                <th className="py-3 px-3 font-medium text-right">
                  <button type="button" onClick={() => toggleSort('volume24h')} className="hover:text-slate-200">
                    Volume {sortBy === 'volume24h' ? (sortAsc ? '↑' : '↓') : ''}
                  </button>
                </th>
                <th className="py-3 px-3 font-medium">Data Source &amp; Updated</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
              {filtered.map((q) => (
                <tr
                  key={q.symbol}
                  className={`transition-colors hover:bg-slate-800/40 ${
                    q.symbol === activeSymbol ? 'bg-blue-500/10' : ''
                  }`}
                >
                  <td className="py-3 px-4 font-sans">
                    <div className="font-semibold text-slate-100">{q.symbol}</div>
                    <div className="text-[11px] text-slate-400">{q.name}</div>
                  </td>
                  <td className="py-3 px-3 font-sans text-slate-400">
                    <div className="text-slate-300">{q.category}</div>
                    <div className="text-[11px] text-slate-500">{q.exchange}</div>
                  </td>
                  <td className="py-3 px-3 text-right font-semibold text-slate-100">
                    {formatPrice(q.price, q.decimals)}
                  </td>
                  <td className="py-3 px-3 text-right text-slate-400">
                    {formatPrice(q.bid, q.decimals)} / {formatPrice(q.ask, q.decimals)}
                  </td>
                  <td
                    className={`py-3 px-3 text-right font-medium ${
                      q.changePercent >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    <div>
                      {q.changePercent >= 0 ? '+' : ''}
                      {q.changePercent.toFixed(2)}%
                    </div>
                    <div className="text-[11px] opacity-80">
                      {q.change >= 0 ? '+' : ''}
                      {formatPrice(q.change, q.decimals)}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right text-slate-400">
                    {formatPrice(q.low24h, q.decimals)} – {formatPrice(q.high24h, q.decimals)}
                  </td>
                  <td className="py-3 px-3 text-right text-slate-300">{formatCompactVolume(q.volume24h)}</td>
                  <td className="py-3 px-3 font-sans">
                    <div className="flex items-center gap-1.5">
                      <span className={q.dataMode === 'LIVE' ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
                        {q.dataMode}
                      </span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="text-slate-400 truncate max-w-[140px]" title={q.provider}>
                        {q.provider}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {formatTimeShort(q.lastUpdated)} · {q.freshness}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5 font-sans">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSymbol(q.symbol);
                          onNavigate('charts');
                        }}
                        className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                        title="Open Chart"
                      >
                        <CandlestickChart className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSymbol(q.symbol);
                          onNavigate('master-ai');
                        }}
                        className="p-1.5 rounded bg-slate-800 hover:bg-blue-600 text-slate-200 transition-colors"
                        title="Analyze with AI"
                      >
                        <Brain className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSymbol(q.symbol);
                          onNavigate('paper');
                        }}
                        className="p-1.5 rounded bg-slate-800 hover:bg-emerald-600 text-slate-200 transition-colors"
                        title="Paper Trade"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400 font-sans">
                    No instruments match your filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
