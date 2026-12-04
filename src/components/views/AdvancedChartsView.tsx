import React, { useState } from 'react';
import {
  Activity,
  GitCommitHorizontal,
  Layers,
  Minus,
  MousePointer2,
  RefreshCw,
  Square,
  TrendingUp,
} from 'lucide-react';
import type {
  ChartPayload,
  MasterAIAnalysis,
  OpenPosition,
  Timeframe,
} from '../../types/trading';
import {
  AdvancedChartCanvas,
  type ChartOverlayToggles,
  type DrawingTool,
} from '../AdvancedChartCanvas';
import { formatPrice, formatTimeShort } from '../../lib/formatters';

interface Props {
  chart: ChartPayload | null;
  timeframe: Timeframe;
  onChangeTimeframe: (tf: Timeframe) => void;
  onReloadChart: () => void;
  isLoading: boolean;
  masterAnalysis: MasterAIAnalysis | null;
  openPositions: OpenPosition[];
}

const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1D'];

export const AdvancedChartsView: React.FC<Props> = ({
  chart,
  timeframe,
  onChangeTimeframe,
  onReloadChart,
  isLoading,
  masterAnalysis,
  openPositions,
}) => {
  const [tool, setTool] = useState<DrawingTool>('CURSOR');
  const [overlays, setOverlays] = useState<ChartOverlayToggles>({
    ema20: true,
    ema50: true,
    sma200: false,
    vwap: true,
    volume: true,
    rsi: true,
    macd: true,
    srZones: true,
    smartMoney: true,
    tradeMarkers: true,
    orderFlow: true,
  });

  const toggleOverlay = (key: keyof ChartOverlayToggles) => {
    setOverlays((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const dec = chart?.quote.decimals ?? 2;

  return (
    <div className="space-y-4">
      {/* Chart Controls Bar */}
      <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Timeframes */}
          <div className="flex items-center gap-1 p-1 bg-[#090D14] border border-slate-800 rounded-md">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => onChangeTimeframe(tf)}
                className={`px-2.5 py-1 text-xs font-mono rounded transition-colors whitespace-nowrap ${
                  timeframe === tf
                    ? 'bg-blue-600 text-white font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          {/* Drawing Tools */}
          <div className="flex items-center gap-1 p-1 bg-[#090D14] border border-slate-800 rounded-md">
            {(
              [
                { id: 'CURSOR', label: 'Pan', icon: MousePointer2 },
                { id: 'HLINE', label: 'H-Line', icon: Minus },
                { id: 'TRENDLINE', label: 'Trend', icon: TrendingUp },
                { id: 'ZONE', label: 'Zone', icon: Square },
                { id: 'FIB', label: 'Fib', icon: GitCommitHorizontal },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTool(item.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap ${
                    tool === item.id
                      ? 'bg-slate-800 text-blue-400 font-medium'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Data Provenance & Reload */}
          <div className="flex items-center gap-3 text-xs text-slate-400">
            {chart && (
              <div className="flex items-center gap-1.5">
                <span className={chart.dataMode === 'LIVE' ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
                  {chart.dataMode}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[180px]">{chart.provider}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{formatTimeShort(chart.lastUpdated)}</span>
              </div>
            )}
            <button
              type="button"
              onClick={onReloadChart}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-md transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </button>
          </div>
        </div>

        {/* Indicator & Overlay Toggles */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/80">
          {(
            [
              { key: 'ema20', label: 'EMA 20' },
              { key: 'ema50', label: 'EMA 50' },
              { key: 'sma200', label: 'SMA 200' },
              { key: 'vwap', label: 'VWAP' },
              { key: 'volume', label: 'Volume' },
              { key: 'rsi', label: 'RSI (14)' },
              { key: 'macd', label: 'MACD' },
              { key: 'srZones', label: 'S/R Zones' },
              { key: 'smartMoney', label: 'Smart Money' },
              { key: 'tradeMarkers', label: 'Entry / SL / TP' },
              { key: 'orderFlow', label: 'Order Flow Depth' },
            ] as const
          ).map((item) => {
            const active = overlays[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleOverlay(item.key)}
                className={`px-2.5 py-1 text-xs rounded border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-800/90 border-blue-500/50 text-slate-100'
                    : 'bg-[#090D14] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Chart + Structural Telemetry Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-9 bg-[#0F1622] border border-slate-800 rounded-lg overflow-hidden">
          <AdvancedChartCanvas
            chart={chart}
            overlays={overlays}
            tool={tool}
            masterAnalysis={masterAnalysis}
            openPositions={openPositions}
            height={580}
          />
        </div>

        {/* Right Telemetry Rail: S/R Zones + Smart Money Footprints + Order Flow */}
        <div className="xl:col-span-3 space-y-4">
          <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-100">Support &amp; Resistance</h3>
              <Layers className="w-4 h-4 text-slate-400" />
            </div>
            {chart && chart.zones.length > 0 ? (
              <div className="divide-y divide-slate-800/70 text-xs font-mono tabular-nums">
                {chart.zones.map((z, i) => {
                  const isRes = z.type === 'RESISTANCE' || z.type === 'SUPPLY';
                  return (
                    <div key={`${z.type}-${i}`} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className={isRes ? 'text-red-400 font-medium font-sans' : 'text-emerald-400 font-medium font-sans'}>
                          {z.type}
                        </span>
                        <div className="text-[11px] text-slate-500 font-sans">
                          {z.touches} touches · Str {z.strength}
                        </div>
                      </div>
                      <div className="text-right text-slate-200">
                        <div>{formatPrice(z.midPrice, dec)}</div>
                        <div className="text-[10px] text-slate-500">
                          {formatPrice(z.priceLow, dec)} – {formatPrice(z.priceHigh, dec)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-400">No clustered zones detected on current timeframe.</p>
            )}
          </div>

          <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-100">Smart Money Footprints</h3>
              <Activity className="w-4 h-4 text-slate-400" />
            </div>
            {chart && chart.smartMoney.length > 0 ? (
              <div className="divide-y divide-slate-800/70 text-xs">
                {chart.smartMoney.slice(-6).reverse().map((ev, i) => (
                  <div key={`${ev.type}-${ev.time}-${i}`} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <div className={ev.direction === 'BULLISH' ? 'text-emerald-400 font-medium' : 'text-red-400 font-medium'}>
                        {ev.label}
                      </div>
                      <div className="text-[11px] text-slate-500">{ev.type.replace('_', ' ')}</div>
                    </div>
                    <div className="font-mono tabular-nums text-slate-200">{formatPrice(ev.price, dec)}</div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">No recent BOS, CHoCH, FVG, or Order Blocks detected.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
