import React from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, Brain, CandlestickChart, PlayCircle, ShieldCheck } from 'lucide-react';
import type { MarketQuote, MasterAIAnalysis, PortfolioSnapshot } from '../../types/trading';
import { formatPrice, formatTimeShort, formatUsd } from '../../lib/formatters';

interface Props {
  quotes: MarketQuote[];
  portfolio: PortfolioSnapshot | null;
  masterAnalysis: MasterAIAnalysis | null;
  activeSymbol: string;
  onSelectSymbol: (symbol: string) => void;
  onNavigate: (tab: string) => void;
  onRunMasterAI: () => void;
  isAnalyzing: boolean;
}

export const OverviewView: React.FC<Props> = ({
  quotes,
  portfolio,
  masterAnalysis,
  activeSymbol,
  onSelectSymbol,
  onNavigate,
  onRunMasterAI,
  isAnalyzing,
}) => {
  const equity = portfolio?.totalEquity ?? 10000;
  const cash = portfolio?.cashBalance ?? 10000;
  const totalPnl = equity - (portfolio?.startingBalance ?? 10000);
  const totalPnlPct = (totalPnl / (portfolio?.startingBalance ?? 10000)) * 100;
  const liveFeedCount = quotes.filter((q) => q.dataMode === 'LIVE').length;
  const featuredQuotes = quotes.slice(0, 8);

  const equityData = (portfolio?.equityCurve ?? []).map((pt) => ({
    time: formatTimeShort(pt.timestamp),
    equity: pt.equity,
  }));

  return (
    <div className="space-y-6">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-5">
          <div className="text-xs text-slate-400">Virtual Account Equity</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {formatUsd(equity)}
          </div>
          <div className="mt-1.5 text-xs font-mono tabular-nums text-slate-400 flex items-center gap-2">
            <span className={totalPnl >= 0 ? 'text-emerald-400' : 'text-red-400'}>
              {formatUsd(totalPnl, true)} ({totalPnlPct >= 0 ? '+' : ''}{totalPnlPct.toFixed(2)}%)
            </span>
            <span aria-hidden="true">·</span>
            <span>Paper Balance</span>
          </div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-5">
          <div className="text-xs text-slate-400">Available Cash &amp; Open Exposure</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {formatUsd(cash)}
          </div>
          <div className="mt-1.5 text-xs font-mono tabular-nums text-slate-400 flex items-center gap-2">
            <span className={(portfolio?.unrealizedPnl ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'}>
              Unrealized {formatUsd(portfolio?.unrealizedPnl ?? 0, true)}
            </span>
            <span aria-hidden="true">·</span>
            <span>{portfolio?.positions.length ?? 0} Open</span>
          </div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-5">
          <div className="text-xs text-slate-400">Strategy Performance</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {portfolio && portfolio.totalClosedTrades > 0 ? `${portfolio.winRate.toFixed(1)}%` : '—'}
          </div>
          <div className="mt-1.5 text-xs font-mono tabular-nums text-slate-400 flex items-center gap-2">
            <span>{portfolio?.totalClosedTrades ?? 0} Closed Trades</span>
            <span aria-hidden="true">·</span>
            <span>PF {portfolio && portfolio.totalClosedTrades > 0 ? portfolio.profitFactor.toFixed(2) : '—'}</span>
          </div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-5">
          <div className="text-xs text-slate-400">Market Data Feed Provenance</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {liveFeedCount}/{quotes.length} Live
          </div>
          <div className="mt-1.5 text-xs text-slate-400 flex items-center gap-2">
            <span className={liveFeedCount > 0 ? 'text-emerald-400' : 'text-amber-400'}>
              {liveFeedCount > 0 ? 'Real-Time + Demo Fallback' : 'Demo Mode Active'}
            </span>
            <span aria-hidden="true">·</span>
            <span>DD {(portfolio?.currentDrawdownPercent ?? 0).toFixed(2)}%</span>
          </div>
        </div>
      </div>

      {/* Main Split: Equity Curve + Master AI Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-[#0F1622] border border-slate-800 rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Virtual Equity Curve</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Starting balance $10,000.00 · Simulated paper trading only
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('paper')}
              className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Open Paper Desk
            </button>
          </div>
          <div className="flex-1 min-h-[240px]">
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={equityData}>
                <defs>
                  <linearGradient id="equityGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="time" stroke="#64748B" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#64748B"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  domain={['auto', 'auto']}
                  tickFormatter={(v) => `$${Number(v).toLocaleString()}`}
                  width={68}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B1019',
                    borderColor: '#1E293B',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono, monospace',
                  }}
                  formatter={(v) => [formatUsd(Number(v ?? 0)), 'Equity']}
                />
                <Area
                  type="monotone"
                  dataKey="equity"
                  stroke="#3B82F6"
                  strokeWidth={2}
                  fill="url(#equityGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Master AI Latest Signal */}
        <div className="lg:col-span-5 bg-[#0F1622] border border-slate-800 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-100">Master AI Synthesis</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Active focus: {activeSymbol} · 8 sub-agents orchestrated
                </p>
              </div>
              <Brain className="w-5 h-5 text-blue-400 shrink-0" />
            </div>

            {masterAnalysis ? (
              <div className="mt-4 space-y-4">
                <div className="flex items-baseline justify-between border-b border-slate-800 pb-3">
                  <div>
                    <div className="text-xs text-slate-400">
                      {masterAnalysis.symbol} · {masterAnalysis.timeframe} · {masterAnalysis.dataMode}
                    </div>
                    <div
                      className={`text-2xl font-bold font-mono mt-1 ${
                        masterAnalysis.decision === 'BUY'
                          ? 'text-emerald-400'
                          : masterAnalysis.decision === 'SELL'
                            ? 'text-red-400'
                            : 'text-amber-400'
                      }`}
                    >
                      {masterAnalysis.decision}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-xs text-slate-400">Confidence</div>
                    <div className="text-lg font-semibold text-slate-100">{masterAnalysis.confidenceScore}%</div>
                  </div>
                </div>

                <p className="text-sm text-slate-300 leading-relaxed">{masterAnalysis.executiveSummary}</p>

                <div className="grid grid-cols-3 gap-3 text-xs font-mono tabular-nums pt-1">
                  <div>
                    <div className="text-slate-400 font-sans">Entry</div>
                    <div className="text-slate-100 font-medium mt-0.5">{formatPrice(masterAnalysis.entryPrice)}</div>
                  </div>
                  <div>
                    <div className="text-slate-400 font-sans">Stop Loss</div>
                    <div className="text-red-400 font-medium mt-0.5">{formatPrice(masterAnalysis.stopLoss)}</div>
                  </div>
                  <div>
                    <div className="text-slate-400 font-sans">Target 2</div>
                    <div className="text-emerald-400 font-medium mt-0.5">{formatPrice(masterAnalysis.targets[1])}</div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-6 py-6 text-sm text-slate-400 border-t border-b border-slate-800/80">
                No Master AI synthesis run yet for {activeSymbol}. Run the 8-agent council to inspect entry zones,
                stop loss, risk/reward, and conflict filtering.
              </div>
            )}
          </div>

          <div className="mt-5 flex items-center gap-3">
            <button
              type="button"
              onClick={onRunMasterAI}
              disabled={isAnalyzing}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
            >
              <PlayCircle className="w-4 h-4" />
              <span>{isAnalyzing ? 'Analyzing 8 Agents...' : `Analyze ${activeSymbol}`}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('master-ai')}
              className="px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Full Report
            </button>
          </div>
        </div>
      </div>

      {/* Watchlist & Open Positions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#0F1622] border border-slate-800 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Multi-Market Watchlist</h2>
              <p className="text-xs text-slate-400 mt-0.5">Crypto, Forex, and US Equities · Click row to inspect</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('markets')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap"
            >
              <span>All Markets</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 px-5 font-medium">Instrument</th>
                  <th className="py-2.5 px-3 font-medium">Market</th>
                  <th className="py-2.5 px-3 font-medium text-right">Last Price</th>
                  <th className="py-2.5 px-3 font-medium text-right">24h Chg</th>
                  <th className="py-2.5 px-5 font-medium text-right">Feed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                {featuredQuotes.map((q) => (
                  <tr
                    key={q.symbol}
                    onClick={() => {
                      onSelectSymbol(q.symbol);
                      onNavigate('charts');
                    }}
                    className={`cursor-pointer transition-colors hover:bg-slate-800/40 ${
                      q.symbol === activeSymbol ? 'bg-blue-500/10' : ''
                    }`}
                  >
                    <td className="py-2.5 px-5 font-sans">
                      <div className="font-medium text-slate-100">{q.symbol}</div>
                      <div className="text-[11px] text-slate-400">{q.name}</div>
                    </td>
                    <td className="py-2.5 px-3 font-sans text-slate-400">{q.category}</td>
                    <td className="py-2.5 px-3 text-right text-slate-100">{formatPrice(q.price, q.decimals)}</td>
                    <td
                      className={`py-2.5 px-3 text-right font-medium ${
                        q.changePercent >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {q.changePercent >= 0 ? '+' : ''}
                      {q.changePercent.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-5 text-right font-sans">
                      <span className={q.dataMode === 'LIVE' ? 'text-emerald-400' : 'text-amber-400'}>
                        {q.dataMode}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Active Paper Positions + Quick Links */}
        <div className="lg:col-span-5 bg-[#0F1622] border border-slate-800 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-100">Active Paper Positions</h2>
              <button
                type="button"
                onClick={() => onNavigate('paper')}
                className="text-xs font-medium text-blue-400 hover:text-blue-300"
              >
                Manage
              </button>
            </div>

            {portfolio && portfolio.positions.length > 0 ? (
              <div className="divide-y divide-slate-800/70">
                {portfolio.positions.slice(0, 5).map((pos) => (
                  <div key={pos.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-medium text-slate-100 flex items-center gap-2">
                        <span className={pos.side === 'BUY' ? 'text-emerald-400' : 'text-red-400'}>{pos.side}</span>
                        <span>{pos.symbol}</span>
                        <span className="text-slate-400 font-mono">× {pos.quantity}</span>
                      </div>
                      <div className="text-slate-400 font-mono tabular-nums mt-0.5">
                        Entry {formatPrice(pos.entryPrice)} · Mark {formatPrice(pos.currentPrice)}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className={pos.unrealizedPnl >= 0 ? 'text-emerald-400 font-medium' : 'text-red-400 font-medium'}>
                        {formatUsd(pos.unrealizedPnl, true)}
                      </div>
                      <div className="text-slate-400">
                        {pos.unrealizedPnlPercent >= 0 ? '+' : ''}
                        {pos.unrealizedPnlPercent.toFixed(2)}%
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-8 text-center border-t border-slate-800/70">
                <p className="text-sm text-slate-400">No open virtual positions.</p>
                <p className="text-xs text-slate-500 mt-1">
                  Analyze a market with the 8 AI Agents or place a simulated trade on the Paper Desk.
                </p>
                <div className="mt-4 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('charts')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-md"
                  >
                    <CandlestickChart className="w-3.5 h-3.5" />
                    <span>Open Charts</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('risk')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-md"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Risk Rules</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 pt-4 border-t border-slate-800 text-xs text-slate-400 flex items-center justify-between">
            <span>Risk per trade cap: {portfolio?.riskConfig.riskPerTradePercent ?? 1.5}%</span>
            <span>Max daily loss: {portfolio?.riskConfig.maxDailyLossPercent ?? 4}%</span>
          </div>
        </div>
      </div>
    </div>
  );
};
