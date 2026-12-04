import React, { useEffect, useState } from 'react';
import { Calculator, Save, ShieldCheck } from 'lucide-react';
import type { MarketQuote, PortfolioSnapshot, RiskConfig } from '../../types/trading';
import { formatPrice, formatUsd } from '../../lib/formatters';

interface Props {
  portfolio: PortfolioSnapshot | null;
  activeQuote: MarketQuote | null;
  onPortfolioUpdated: (portfolio: PortfolioSnapshot) => void;
}

export const RiskManagementView: React.FC<Props> = ({ portfolio, activeQuote, onPortfolioUpdated }) => {
  const [config, setConfig] = useState<RiskConfig>({
    riskPerTradePercent: portfolio?.riskConfig.riskPerTradePercent ?? 1.5,
    maxDailyLossPercent: portfolio?.riskConfig.maxDailyLossPercent ?? 4.0,
    maxDrawdownPercent: portfolio?.riskConfig.maxDrawdownPercent ?? 12.0,
    defaultRiskReward: portfolio?.riskConfig.defaultRiskReward ?? 2.0,
    maxOpenPositions: portfolio?.riskConfig.maxOpenPositions ?? 5,
    enforceStopLoss: portfolio?.riskConfig.enforceStopLoss ?? true,
    preventDuplicatePositions: portfolio?.riskConfig.preventDuplicatePositions ?? true,
    blockOnStaleData: portfolio?.riskConfig.blockOnStaleData ?? true,
  });
  const [savedMsg, setSavedMsg] = useState('');

  // Standalone Position Size & R:R Calculator State
  const spot = activeQuote?.price ?? 100;
  const dec = activeQuote?.decimals ?? 2;
  const [calcSide, setCalcSide] = useState<'BUY' | 'SELL'>('BUY');
  const [calcEntry, setCalcEntry] = useState(spot.toFixed(dec));
  const [calcSL, setCalcSL] = useState((spot * 0.985).toFixed(dec));
  const [calcTP, setCalcTP] = useState((spot * 1.03).toFixed(dec));
  const [calcRiskPct, setCalcRiskPct] = useState(String(config.riskPerTradePercent));

  useEffect(() => {
    if (portfolio?.riskConfig) {
      setConfig(portfolio.riskConfig);
    }
  }, [portfolio?.riskConfig]);

  useEffect(() => {
    if (!activeQuote) return;
    setCalcEntry(activeQuote.price.toFixed(activeQuote.decimals));
    setCalcSL((activeQuote.price * (calcSide === 'BUY' ? 0.985 : 1.015)).toFixed(activeQuote.decimals));
    setCalcTP((activeQuote.price * (calcSide === 'BUY' ? 1.03 : 0.97)).toFixed(activeQuote.decimals));
  }, [activeQuote?.symbol, calcSide]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/risk/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
    const json = await res.json();
    if (json.portfolio) onPortfolioUpdated(json.portfolio);
    setSavedMsg('Risk limits saved and enforced on all subsequent paper orders.');
    setTimeout(() => setSavedMsg(''), 4000);
  };

  const equity = portfolio?.totalEquity ?? 10000;
  const dailyLossPct =
    portfolio && portfolio.dailyRealizedPnl < 0
      ? (Math.abs(portfolio.dailyRealizedPnl) / portfolio.startingBalance) * 100
      : 0;
  const currentDD = portfolio?.currentDrawdownPercent ?? 0;

  // Calculator math
  const entryN = Number(calcEntry) || 0;
  const slN = Number(calcSL) || 0;
  const tpN = Number(calcTP) || 0;
  const riskPctN = Number(calcRiskPct) || 0;
  const riskUsd = equity * (riskPctN / 100);
  const stopDist = Math.abs(entryN - slN);
  const rewardDist = Math.abs(tpN - entryN);
  const rrRatio = stopDist > 0 ? rewardDist / stopDist : 0;
  const recUnits = stopDist > 0 ? riskUsd / stopDist : 0;
  const recNotional = recUnits * entryN;
  const potentialProfit = recUnits * rewardDist;

  return (
    <div className="space-y-6">
      {/* Live Account Guardrail Gauges */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Daily Loss Utilization</span>
            <span className="font-mono tabular-nums text-slate-200">
              {dailyLossPct.toFixed(2)}% / {config.maxDailyLossPercent}%
            </span>
          </div>
          <div className="mt-3 h-2 bg-[#090D14] rounded overflow-hidden">
            <div
              className={`h-full transition-all ${
                dailyLossPct >= config.maxDailyLossPercent * 0.8 ? 'bg-red-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.min(100, (dailyLossPct / Math.max(config.maxDailyLossPercent, 1)) * 100)}%` }}
            />
          </div>
          <div className="mt-2 text-xs text-slate-500 font-mono tabular-nums">
            Daily Realized: {formatUsd(portfolio?.dailyRealizedPnl ?? 0, true)}
          </div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Current Drawdown vs Limit</span>
            <span className="font-mono tabular-nums text-slate-200">
              {currentDD.toFixed(2)}% / {config.maxDrawdownPercent}%
            </span>
          </div>
          <div className="mt-3 h-2 bg-[#090D14] rounded overflow-hidden">
            <div
              className={`h-full transition-all ${
                currentDD >= config.maxDrawdownPercent * 0.75 ? 'bg-red-500' : 'bg-blue-500'
              }`}
              style={{ width: `${Math.min(100, (currentDD / Math.max(config.maxDrawdownPercent, 1)) * 100)}%` }}
            />
          </div>
          <div className="mt-2 text-xs text-slate-500 font-mono tabular-nums">
            Peak Equity: {formatUsd(portfolio?.peakEquity ?? 10000)}
          </div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Open Positions Capacity</span>
            <span className="font-mono tabular-nums text-slate-200">
              {portfolio?.positions.length ?? 0} / {config.maxOpenPositions}
            </span>
          </div>
          <div className="mt-3 h-2 bg-[#090D14] rounded overflow-hidden">
            <div
              className="h-full bg-blue-500 transition-all"
              style={{
                width: `${Math.min(100, ((portfolio?.positions.length ?? 0) / Math.max(config.maxOpenPositions, 1)) * 100)}%`,
              }}
            />
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Stop Loss Requirement: {config.enforceStopLoss ? 'Mandatory' : 'Optional'}
          </div>
        </div>
      </div>

      {/* Main Split: Risk Limits Config + Interactive Position Size & R:R Calculator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleSave} className="lg:col-span-6 bg-[#0F1622] border border-slate-800 rounded-lg p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Risk Guardrail Configuration</h2>
              <p className="text-xs text-slate-400 mt-0.5">Enforced automatically before any simulated order executes</p>
            </div>
            <ShieldCheck className="w-5 h-5 text-blue-400" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Risk Per Trade (%)</label>
              <input
                type="number"
                step="0.25"
                min="0.25"
                max="10"
                value={config.riskPerTradePercent}
                onChange={(e) => setConfig({ ...config, riskPerTradePercent: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#090D14] border border-slate-800 rounded-md text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Max Daily Loss (%)</label>
              <input
                type="number"
                step="0.5"
                min="1"
                max="25"
                value={config.maxDailyLossPercent}
                onChange={(e) => setConfig({ ...config, maxDailyLossPercent: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#090D14] border border-slate-800 rounded-md text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Max Account Drawdown (%)</label>
              <input
                type="number"
                step="1"
                min="2"
                max="50"
                value={config.maxDrawdownPercent}
                onChange={(e) => setConfig({ ...config, maxDrawdownPercent: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#090D14] border border-slate-800 rounded-md text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Default Risk/Reward Target</label>
              <input
                type="number"
                step="0.25"
                min="1"
                max="10"
                value={config.defaultRiskReward}
                onChange={(e) => setConfig({ ...config, defaultRiskReward: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#090D14] border border-slate-800 rounded-md text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Max Concurrent Open Positions</label>
              <input
                type="number"
                min="1"
                max="20"
                value={config.maxOpenPositions}
                onChange={(e) => setConfig({ ...config, maxOpenPositions: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#090D14] border border-slate-800 rounded-md text-slate-100"
              />
            </div>

            <div className="sm:col-span-2 pt-2 space-y-2.5 border-t border-slate-800/70">
              <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.enforceStopLoss}
                  onChange={(e) => setConfig({ ...config, enforceStopLoss: e.target.checked })}
                  className="rounded border-slate-700 bg-[#090D14] accent-blue-600 w-4 h-4"
                />
                <span>Require Stop Loss on every simulated order</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.preventDuplicatePositions}
                  onChange={(e) => setConfig({ ...config, preventDuplicatePositions: e.target.checked })}
                  className="rounded border-slate-700 bg-[#090D14] accent-blue-600 w-4 h-4"
                />
                <span>Prevent duplicate open positions on the same symbol</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.blockOnStaleData}
                  onChange={(e) => setConfig({ ...config, blockOnStaleData: e.target.checked })}
                  className="rounded border-slate-700 bg-[#090D14] accent-blue-600 w-4 h-4"
                />
                <span>Pause simulated orders automatically when market data is stale or invalid</span>
              </label>
            </div>
          </div>

          {savedMsg && <p className="text-xs text-emerald-400">{savedMsg}</p>}

          <button
            type="submit"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Risk Limits</span>
          </button>
        </form>

        {/* Interactive Position Size & Risk/Reward Calculator */}
        <div className="lg:col-span-6 bg-[#0F1622] border border-slate-800 rounded-lg p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Position Size &amp; Risk/Reward Calculator
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Anchored to {activeQuote?.symbol ?? 'Active Symbol'} · Account Equity {formatUsd(equity)}
              </p>
            </div>
            <Calculator className="w-5 h-5 text-slate-400" />
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(['BUY', 'SELL'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setCalcSide(s)}
                className={`py-1.5 text-xs font-medium rounded border transition-colors ${
                  calcSide === s
                    ? s === 'BUY'
                      ? 'bg-emerald-600/20 border-emerald-500 text-emerald-400'
                      : 'bg-red-600/20 border-red-500 text-red-400'
                    : 'bg-[#090D14] border-slate-800 text-slate-400'
                }`}
              >
                {s} Scenario
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Entry Price</label>
              <input
                type="number"
                step="any"
                value={calcEntry}
                onChange={(e) => setCalcEntry(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#090D14] border border-slate-800 rounded-md text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Risk % of Equity</label>
              <input
                type="number"
                step="0.25"
                value={calcRiskPct}
                onChange={(e) => setCalcRiskPct(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#090D14] border border-slate-800 rounded-md text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Stop Loss Price</label>
              <input
                type="number"
                step="any"
                value={calcSL}
                onChange={(e) => setCalcSL(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#090D14] border border-slate-800 rounded-md text-red-300"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Take Profit Price</label>
              <input
                type="number"
                step="any"
                value={calcTP}
                onChange={(e) => setCalcTP(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#090D14] border border-slate-800 rounded-md text-emerald-300"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-4 font-mono tabular-nums">
            <div>
              <div className="text-[11px] text-slate-400 font-sans">Optimal Size</div>
              <div className="text-base font-bold text-slate-100 mt-0.5">{recUnits.toFixed(dec > 3 ? 2 : 4)}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 font-sans">Notional Value</div>
              <div className="text-base font-semibold text-slate-200 mt-0.5">{formatUsd(recNotional)}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 font-sans">Risk / Profit</div>
              <div className="text-xs mt-1">
                <span className="text-red-400">-{formatUsd(riskUsd)}</span>
                <span className="text-slate-500"> / </span>
                <span className="text-emerald-400">+{formatUsd(potentialProfit)}</span>
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 font-sans">R:R Ratio</div>
              <div className={`text-base font-bold mt-0.5 ${rrRatio >= 2 ? 'text-emerald-400' : rrRatio >= 1.2 ? 'text-blue-400' : 'text-amber-400'}`}>
                1 : {rrRatio.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="text-xs text-slate-500">
            Stop distance: {formatPrice(stopDist, dec)} ({entryN > 0 ? ((stopDist / entryN) * 100).toFixed(2) : '0.00'}%)
          </div>
        </div>
      </div>
    </div>
  );
};
