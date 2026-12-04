import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info, RefreshCw } from 'lucide-react';
import type { GexProfile } from '../../types/trading';
import { formatPrice, formatTimeShort } from '../../lib/formatters';

interface Props {
  gex: GexProfile | null;
  decimals: number;
  isLoading: boolean;
  onRefresh: () => void;
}

export const GexHeatmapView: React.FC<Props> = ({ gex, decimals, isLoading, onRefresh }) => {
  if (!gex) {
    return (
      <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-10 text-center text-sm text-slate-400">
        Loading Gamma Exposure &amp; Options Positioning surface...
      </div>
    );
  }

  const regimeColor =
    gex.regime === 'POSITIVE_GAMMA'
      ? 'text-emerald-400'
      : gex.regime === 'NEGATIVE_GAMMA'
        ? 'text-red-400'
        : 'text-amber-400';

  return (
    <div className="space-y-6">
      {/* Honest Provenance Notice */}
      <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs text-slate-300">
          <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-amber-400">
              {gex.dataMode === 'LIVE_OPTIONS' ? 'Live OPRA Options Chain' : 'Modelled Dealer GEX Surface'}
            </span>
            <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
            <span>{gex.sourceNote}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-md whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Recalculate GEX</span>
        </button>
      </div>

      {/* Key Dealer Positioning KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 font-mono tabular-nums">
        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400 font-sans">Net Gamma Exposure</div>
          <div className={`text-xl font-bold mt-1.5 ${gex.netTotalGex >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
            {gex.netTotalGex >= 0 ? '+' : ''}${gex.netTotalGex.toFixed(1)}M
          </div>
          <div className={`text-[11px] font-sans mt-1 ${regimeColor}`}>{gex.regime.replace('_', ' ')}</div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400 font-sans">Gamma Flip Level</div>
          <div className="text-xl font-bold text-blue-400 mt-1.5">{formatPrice(gex.gammaFlipLevel, decimals)}</div>
          <div className="text-[11px] text-slate-500 font-sans mt-1">
            Spot {formatPrice(gex.spotPrice, decimals)}
          </div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400 font-sans">Call Wall (Resistance)</div>
          <div className="text-xl font-bold text-emerald-400 mt-1.5">{formatPrice(gex.callWall, decimals)}</div>
          <div className="text-[11px] text-slate-500 font-sans mt-1">Peak positive gamma strike</div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400 font-sans">Put Wall (Support)</div>
          <div className="text-xl font-bold text-red-400 mt-1.5">{formatPrice(gex.putWall, decimals)}</div>
          <div className="text-[11px] text-slate-500 font-sans mt-1">Peak negative gamma strike</div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4 col-span-2 lg:col-span-1">
          <div className="text-xs text-slate-400 font-sans">Net Delta Exposure</div>
          <div className={`text-xl font-bold mt-1.5 ${gex.netDeltaExposure >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
            {gex.netDeltaExposure >= 0 ? '+' : ''}${gex.netDeltaExposure.toFixed(1)}M
          </div>
          <div className="text-[11px] text-slate-500 font-sans mt-1">Updated {formatTimeShort(gex.lastUpdated)}</div>
        </div>
      </div>

      {/* Strike-by-Strike Net GEX Bar Chart */}
      <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-5">
        <div className="mb-4">
          <h3 className="text-base font-semibold text-slate-100">Net Gamma Exposure by Strike ({gex.symbol})</h3>
          <p className="text-xs text-slate-400 mt-0.5">{gex.regimeSummary}</p>
        </div>
        <div className="h-[270px]">
          <ResponsiveContainer width="100%" height={270}>
            <BarChart data={gex.strikes} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="strike"
                stroke="#64748B"
                fontSize={11}
                tickLine={false}
                tickFormatter={(v) => formatPrice(Number(v), decimals > 2 ? 3 : 0)}
              />
              <YAxis
                stroke="#64748B"
                fontSize={11}
                tickLine={false}
                tickFormatter={(v) => `$${v}M`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0B1019',
                  borderColor: '#1E293B',
                  fontSize: '12px',
                  fontFamily: 'JetBrains Mono, monospace',
                }}
                formatter={(val) => [`$${Number(val ?? 0).toFixed(2)}M`, 'Net GEX']}
                labelFormatter={(label) => `Strike ${formatPrice(Number(label), decimals)}`}
              />
              <ReferenceLine y={0} stroke="#475569" />
              <Bar dataKey="netGex" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                {gex.strikes.map((entry, idx) => (
                  <Cell key={idx} fill={entry.netGex >= 0 ? '#10B981' : '#EF4444'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Multi-Expiry Options Gamma Heatmap Matrix */}
      <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-5 overflow-hidden">
        <div className="mb-4 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-100">Options Gamma Exposure Heatmap</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Net dealer gamma ($M) across expirations and strikes · Green = Positive Gamma, Red = Negative Gamma
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono tabular-nums border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 px-3 text-left font-sans font-medium">Strike</th>
                {gex.expiries.map((exp) => (
                  <th key={exp} className="py-2.5 px-3 text-right font-sans font-medium whitespace-nowrap">
                    {exp}
                  </th>
                ))}
                <th className="py-2.5 px-3 text-right font-sans font-medium">Call OI</th>
                <th className="py-2.5 px-3 text-right font-sans font-medium">Put OI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {[...gex.strikes].reverse().map((row) => {
                const isCallWall = row.strike === gex.callWall;
                const isPutWall = row.strike === gex.putWall;
                const nearSpot = Math.abs(row.strike - gex.spotPrice) / Math.max(gex.spotPrice, 1) < 0.012;
                return (
                  <tr key={row.strike} className={nearSpot ? 'bg-blue-500/10' : ''}>
                    <td className="py-2 px-3 text-slate-200 whitespace-nowrap">
                      <span>{formatPrice(row.strike, decimals)}</span>
                      {isCallWall && <span className="ml-2 text-[10px] font-sans text-emerald-400">Call Wall</span>}
                      {isPutWall && <span className="ml-2 text-[10px] font-sans text-red-400">Put Wall</span>}
                      {nearSpot && <span className="ml-2 text-[10px] font-sans text-blue-400">Spot</span>}
                    </td>
                    {gex.expiries.map((exp) => {
                      const cell = gex.heatmap.find((c) => c.expiry === exp && c.strike === row.strike);
                      const val = cell?.netGex ?? 0;
                      const alpha = Math.min(0.62, Math.abs(cell?.intensity ?? 0) * 0.6 + 0.06);
                      const bg =
                        val >= 0
                          ? `rgba(16, 185, 129, ${alpha.toFixed(2)})`
                          : `rgba(239, 68, 68, ${alpha.toFixed(2)})`;
                      return (
                        <td
                          key={exp}
                          className="py-2 px-3 text-right text-slate-100"
                          style={{ backgroundColor: bg }}
                        >
                          {val >= 0 ? '+' : ''}
                          {val.toFixed(1)}M
                        </td>
                      );
                    })}
                    <td className="py-2 px-3 text-right text-slate-400">{row.callOI.toLocaleString()}</td>
                    <td className="py-2 px-3 text-right text-slate-400">{row.putOI.toLocaleString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
