import React, { useState } from 'react';
import { BookOpen, Download, Save } from 'lucide-react';
import type { ClosedTrade, PortfolioSnapshot } from '../../types/trading';
import { formatDateTime, formatPrice, formatUsd } from '../../lib/formatters';

interface Props {
  portfolio: PortfolioSnapshot | null;
  onPortfolioUpdated: (portfolio: PortfolioSnapshot) => void;
}

export const TradeHistoryView: React.FC<Props> = ({ portfolio, onPortfolioUpdated }) => {
  const trades = portfolio?.closedTrades ?? [];
  const [selectedTradeId, setSelectedTradeId] = useState<string | null>(null);
  const [journalText, setJournalText] = useState('');
  const [strategyTag, setStrategyTag] = useState('Master AI Confluence');
  const [savedNotice, setSavedNotice] = useState('');

  const selectedTrade: ClosedTrade | undefined = trades.find((t) => t.id === selectedTradeId) ?? trades[0];

  const handleSelectTrade = (t: ClosedTrade) => {
    setSelectedTradeId(t.id);
    setJournalText(t.journalNotes || '');
    setStrategyTag(t.strategyTag || 'Master AI Confluence');
    setSavedNotice('');
  };

  const handleSaveJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTrade) return;
    const res = await fetch(`/api/paper/trades/${selectedTrade.id}/journal`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ journalNotes: journalText, strategyTag }),
    });
    const json = await res.json();
    if (json.portfolio) onPortfolioUpdated(json.portfolio);
    setSavedNotice('Journal entry saved.');
    setTimeout(() => setSavedNotice(''), 3000);
  };

  const handleExportCsv = () => {
    const headers = ['ClosedAt', 'Symbol', 'Side', 'Qty', 'Entry', 'Exit', 'RealizedPnL', 'ExitReason', 'StrategyTag', 'Notes'];
    const rows = trades.map((t) => [
      t.closedAt,
      t.symbol,
      t.side,
      t.quantity,
      t.entryPrice,
      t.exitPrice,
      t.realizedPnl,
      t.exitReason,
      `"${(t.strategyTag || '').replace(/"/g, '""')}"`,
      `"${(t.journalNotes || '').replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `trading-jarvis-history-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Performance Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 font-mono tabular-nums">
        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400 font-sans">Closed Trades</div>
          <div className="text-xl font-bold text-slate-100 mt-1">{portfolio?.totalClosedTrades ?? 0}</div>
          <div className="text-[11px] text-slate-500 font-sans mt-1">
            {portfolio?.winningTrades ?? 0}W / {portfolio?.losingTrades ?? 0}L
          </div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400 font-sans">Win Rate</div>
          <div className="text-xl font-bold text-slate-100 mt-1">
            {portfolio && portfolio.totalClosedTrades > 0 ? `${portfolio.winRate.toFixed(1)}%` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 font-sans mt-1">Paper ledger accuracy</div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400 font-sans">Profit Factor</div>
          <div className="text-xl font-bold text-blue-400 mt-1">
            {portfolio && portfolio.totalClosedTrades > 0 ? portfolio.profitFactor.toFixed(2) : '—'}
          </div>
          <div className="text-[11px] text-slate-500 font-sans mt-1">Gross win / Gross loss</div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400 font-sans">Avg Win / Avg Loss</div>
          <div className="text-sm font-semibold mt-2">
            <span className="text-emerald-400">+{formatUsd(portfolio?.avgWinUsd ?? 0)}</span>
            <span className="text-slate-500"> / </span>
            <span className="text-red-400">-{formatUsd(portfolio?.avgLossUsd ?? 0)}</span>
          </div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4 col-span-2 lg:col-span-1">
          <div className="text-xs text-slate-400 font-sans">Net Realized P&amp;L</div>
          <div
            className={`text-xl font-bold mt-1 ${
              (portfolio?.realizedPnl ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {formatUsd(portfolio?.realizedPnl ?? 0, true)}
          </div>
        </div>
      </div>

      {/* Main Split: History Table + Trade Journal Editor */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 bg-[#0F1622] border border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Closed Paper Trade Ledger</h2>
              <p className="text-xs text-slate-400 mt-0.5">Select any trade row to edit strategy tags and post-trade journal notes</p>
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={trades.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 rounded-md whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download CSV</span>
            </button>
          </div>

          {trades.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2.5 px-4 font-medium">Closed</th>
                    <th className="py-2.5 px-3 font-medium">Instrument</th>
                    <th className="py-2.5 px-3 font-medium">Side</th>
                    <th className="py-2.5 px-3 font-medium text-right">Qty</th>
                    <th className="py-2.5 px-3 font-medium text-right">Entry → Exit</th>
                    <th className="py-2.5 px-3 font-medium text-right">Realized P&amp;L</th>
                    <th className="py-2.5 px-4 font-medium">Exit / Strategy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                  {trades.map((t) => (
                    <tr
                      key={t.id}
                      onClick={() => handleSelectTrade(t)}
                      className={`cursor-pointer transition-colors hover:bg-slate-800/40 ${
                        selectedTrade?.id === t.id ? 'bg-blue-500/10' : ''
                      }`}
                    >
                      <td className="py-3 px-4 text-slate-400 whitespace-nowrap">{formatDateTime(t.closedAt)}</td>
                      <td className="py-3 px-3 font-sans font-semibold text-slate-100">{t.symbol}</td>
                      <td className={`py-3 px-3 font-semibold ${t.side === 'BUY' ? 'text-emerald-400' : 'text-red-400'}`}>
                        {t.side}
                      </td>
                      <td className="py-3 px-3 text-right text-slate-300">{t.quantity}</td>
                      <td className="py-3 px-3 text-right text-slate-300 whitespace-nowrap">
                        {formatPrice(t.entryPrice)} → {formatPrice(t.exitPrice)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-semibold ${
                          t.realizedPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        <div>{formatUsd(t.realizedPnl, true)}</div>
                        <div className="text-[11px] opacity-80">
                          {t.realizedPnlPercent >= 0 ? '+' : ''}
                          {t.realizedPnlPercent.toFixed(2)}%
                        </div>
                      </td>
                      <td className="py-3 px-4 font-sans text-slate-400">
                        <div>{t.exitReason.replace('_', ' ')}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[140px]">{t.strategyTag}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-slate-400">
              No closed trades recorded yet. Open and close a simulated position on the Paper Trading desk to start building performance analytics.
            </div>
          )}
        </div>

        {/* Trade Journal Editor */}
        <div className="xl:col-span-4 bg-[#0F1622] border border-slate-800 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-100">Trade Journal</h3>
            <BookOpen className="w-4 h-4 text-slate-400" />
          </div>

          {selectedTrade ? (
            <form onSubmit={handleSaveJournal} className="space-y-4">
              <div className="text-xs pb-3 border-b border-slate-800 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-100">
                    {selectedTrade.side} {selectedTrade.symbol}
                  </span>
                  <span
                    className={`font-mono font-semibold ${
                      selectedTrade.realizedPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {formatUsd(selectedTrade.realizedPnl, true)}
                  </span>
                </div>
                <div className="text-slate-400 font-mono">
                  Closed {formatDateTime(selectedTrade.closedAt)} · {selectedTrade.exitReason}
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Strategy Setup Tag</label>
                <select
                  value={strategyTag}
                  onChange={(e) => setStrategyTag(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[#090D14] border border-slate-800 rounded-md text-slate-100"
                >
                  <option value="Master AI Confluence">Master AI Confluence</option>
                  <option value="Smart Money OB / FVG">Smart Money OB / FVG</option>
                  <option value="Support / Resistance Bounce">Support / Resistance Bounce</option>
                  <option value="Trend EMA Pullback">Trend EMA Pullback</option>
                  <option value="GEX Gamma Flip Breakout">GEX Gamma Flip Breakout</option>
                  <option value="Discretionary">Discretionary</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Post-Trade Review &amp; Execution Notes</label>
                <textarea
                  rows={5}
                  value={journalText}
                  onChange={(e) => setJournalText(e.target.value)}
                  placeholder="Document entry execution, rule adherence, and lessons learned..."
                  className="w-full px-3 py-2 text-xs bg-[#090D14] border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              {savedNotice && <p className="text-xs text-emerald-400">{savedNotice}</p>}

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Journal Entry</span>
              </button>
            </form>
          ) : (
            <p className="text-xs text-slate-400">
              Your post-trade review form activates automatically once you have at least one closed paper trade.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
