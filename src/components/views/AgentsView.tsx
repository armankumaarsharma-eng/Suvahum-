import React from 'react';
import { Brain, RefreshCw } from 'lucide-react';
import type { AgentReport, MarketQuote, Timeframe } from '../../types/trading';
import { formatPrice } from '../../lib/formatters';

interface Props {
  symbol: string;
  timeframe: Timeframe;
  quote: MarketQuote | null;
  agents: AgentReport[];
  isLoading: boolean;
  onRefreshAgents: () => void;
  onRunMasterAI: () => void;
  isAnalyzingMaster: boolean;
}

export const AgentsView: React.FC<Props> = ({
  symbol,
  timeframe,
  quote,
  agents,
  isLoading,
  onRefreshAgents,
  onRunMasterAI,
  isAnalyzingMaster,
}) => {
  const bullish = agents.filter((a) => a.stance === 'BULLISH').length;
  const bearish = agents.filter((a) => a.stance === 'BEARISH').length;
  const neutral = agents.filter((a) => a.stance === 'NEUTRAL' || a.stance === 'WAIT').length;

  return (
    <div className="space-y-5">
      {/* Summary Header Bar */}
      <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Eight Independent AI Analysis Modules</h2>
          <div className="mt-1 text-xs text-slate-400 flex flex-wrap items-center gap-2 font-mono tabular-nums">
            <span className="text-slate-200 font-semibold">{symbol}</span>
            <span aria-hidden="true">·</span>
            <span>Timeframe {timeframe}</span>
            {quote && (
              <>
                <span aria-hidden="true">·</span>
                <span>Spot {formatPrice(quote.price, quote.decimals)}</span>
                <span aria-hidden="true">·</span>
                <span className={quote.dataMode === 'LIVE' ? 'text-emerald-400' : 'text-amber-400'}>
                  {quote.dataMode} Feed
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="text-xs font-mono tabular-nums flex items-center gap-3 px-3 py-1.5 bg-[#090D14] border border-slate-800 rounded-md">
            <span className="text-emerald-400">{bullish} Bullish</span>
            <span className="text-slate-600" aria-hidden="true">/</span>
            <span className="text-red-400">{bearish} Bearish</span>
            <span className="text-slate-600" aria-hidden="true">/</span>
            <span className="text-amber-400">{neutral} Neutral or Wait</span>
          </div>

          <button
            type="button"
            onClick={onRefreshAgents}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 rounded-md transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Re-Scan Agents</span>
          </button>

          <button
            type="button"
            onClick={onRunMasterAI}
            disabled={isAnalyzingMaster}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-md transition-colors whitespace-nowrap"
          >
            <Brain className="w-3.5 h-3.5" />
            <span>{isAnalyzingMaster ? 'Synthesizing...' : 'Send to Master AI'}</span>
          </button>
        </div>
      </div>

      {/* 8 Agent Cards Grid */}
      {isLoading && agents.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-56 bg-[#0F1622] border border-slate-800 rounded-lg p-5 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {agents.map((agent) => {
            const stanceColor =
              agent.stance === 'BULLISH'
                ? 'text-emerald-400'
                : agent.stance === 'BEARISH'
                  ? 'text-red-400'
                  : 'text-amber-400';

            const statusColor =
              agent.status === 'WORKING' || agent.status === 'CONNECTED'
                ? 'text-emerald-400'
                : agent.status === 'FAILED'
                  ? 'text-red-400'
                  : 'text-amber-400';

            const statusLabel =
              agent.status === 'NOT_CONFIGURED'
                ? 'Not Configured'
                : agent.status === 'WORKING'
                  ? 'Working'
                  : agent.status === 'CONNECTED'
                    ? 'Connected'
                    : 'Failed';

            return (
              <div key={agent.key} className="bg-[#0F1622] border border-slate-800 rounded-lg p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-400 flex flex-wrap items-center gap-1.5">
                        <span>0{agent.id}. {agent.role}</span>
                      </div>
                      <h3 className="text-base font-semibold text-slate-100 mt-0.5">{agent.name}</h3>
                      <div className="mt-1 text-[11px] font-mono flex flex-wrap items-center gap-1.5 text-slate-400">
                        <span className={`font-semibold ${statusColor}`}>Status: {statusLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {agent.supportingOnly
                            ? 'Supporting Info Only (0% Vote)'
                            : agent.weight > 0
                              ? `Weight ${Math.round(agent.weight * 100)}%`
                              : 'Gatekeeper'}
                        </span>
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className={`text-sm font-bold ${stanceColor}`}>{agent.stance}</div>
                      <div className="text-[11px] text-slate-400">
                        Score {agent.score > 0 ? `+${agent.score}` : agent.score} · Conf {agent.confidence}%
                      </div>
                    </div>
                  </div>

                  {agent.error && (
                    <div className="mt-3 p-2.5 rounded bg-red-950/30 border border-red-800/60 text-xs text-red-300">
                      {agent.error}
                    </div>
                  )}

                  <p className="mt-3 text-sm text-slate-300 leading-relaxed">{agent.summary}</p>

                  {/* Key Quantitative Metrics */}
                  <div className="mt-4 pt-3 border-t border-slate-800/80 grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {agent.metrics.map((m) => (
                      <div key={m.label}>
                        <div className="text-[11px] text-slate-400">{m.label}</div>
                        <div className="text-xs font-mono tabular-nums text-slate-100 mt-0.5 truncate" title={m.value}>
                          {m.value}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Bullet Signals */}
                  <ul className="mt-4 pt-3 border-t border-slate-800/80 space-y-1.5 text-xs text-slate-300">
                    {agent.signals.map((sig, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-slate-500 mt-0.5">—</span>
                        <span>{sig}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-800/60 text-[11px] text-slate-500">
                  Source: {agent.dataSourceNote}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
