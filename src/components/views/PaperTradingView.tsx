import React, { useEffect, useState } from 'react';
import { AlertCircle, Calculator, CheckCircle2, RotateCcw, X } from 'lucide-react';
import type {
  MarketQuote,
  MasterAIAnalysis,
  PaperOrderRequest,
  PortfolioSnapshot,
  RiskValidationResult,
} from '../../types/trading';
import { formatDateTime, formatPrice, formatUsd } from '../../lib/formatters';

interface Props {
  quotes: MarketQuote[];
  activeSymbol: string;
  onSelectSymbol: (symbol: string) => void;
  portfolio: PortfolioSnapshot | null;
  stagedAnalysis: MasterAIAnalysis | null;
  onClearStaged: () => void;
  onPortfolioUpdated: (portfolio: PortfolioSnapshot) => void;
}

export const PaperTradingView: React.FC<Props> = ({
  quotes,
  activeSymbol,
  onSelectSymbol,
  portfolio,
  stagedAnalysis,
  onClearStaged,
  onPortfolioUpdated,
}) => {
  const quote = quotes.find((q) => q.symbol === activeSymbol) ?? quotes[0];
  const dec = quote?.decimals ?? 2;

  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT'>('MARKET');
  const [quantity, setQuantity] = useState('0.05');
  const [limitPrice, setLimitPrice] = useState('');
  const [stopLoss, setStopLoss] = useState('');
  const [takeProfit, setTakeProfit] = useState('');
  const [notes, setNotes] = useState('');
  const [validation, setValidation] = useState<RiskValidationResult | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  // Sync default SL/TP whenever symbol changes (unless staged from Master AI)
  useEffect(() => {
    if (!quote) return;
    if (stagedAnalysis && stagedAnalysis.symbol === quote.symbol && stagedAnalysis.decision !== 'NO TRADE') {
      setSide(stagedAnalysis.decision);
      setOrderType('MARKET');
      setQuantity(String(stagedAnalysis.positionSize));
      setStopLoss(String(stagedAnalysis.stopLoss));
      setTakeProfit(String(stagedAnalysis.targets[1]));
      setNotes(`Master AI ${stagedAnalysis.decision} (${stagedAnalysis.confidenceScore}% conf)`);
      onClearStaged();
      return;
    }
    const sl = side === 'BUY' ? quote.price * 0.985 : quote.price * 1.015;
    const tp = side === 'BUY' ? quote.price * 1.03 : quote.price * 0.97;
    setLimitPrice(quote.price.toFixed(dec));
    setStopLoss(sl.toFixed(dec));
    setTakeProfit(tp.toFixed(dec));
  }, [quote?.symbol, stagedAnalysis]);

  // Recalculate side defaults when toggling BUY/SELL
  const handleSideChange = (nextSide: 'BUY' | 'SELL') => {
    setSide(nextSide);
    if (!quote) return;
    const sl = nextSide === 'BUY' ? quote.price * 0.985 : quote.price * 1.015;
    const tp = nextSide === 'BUY' ? quote.price * 1.03 : quote.price * 0.97;
    setStopLoss(sl.toFixed(dec));
    setTakeProfit(tp.toFixed(dec));
  };

  // Pre-trade risk validation check
  useEffect(() => {
    if (!quote) return;
    const timer = setTimeout(async () => {
      try {
        const req: PaperOrderRequest = {
          symbol: quote.symbol,
          side,
          orderType,
          quantity: Number(quantity) || 0,
          limitPrice: orderType === 'LIMIT' ? Number(limitPrice) || undefined : undefined,
          stopLoss: Number(stopLoss) || undefined,
          takeProfit: Number(takeProfit) || undefined,
        };
        const res = await fetch('/api/paper/validate-risk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(req),
        });
        if (res.ok) {
          setValidation((await res.json()) as RiskValidationResult);
        }
      } catch {
        // Ignore transient validation debounce error
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [quote?.symbol, quote?.price, side, orderType, quantity, limitPrice, stopLoss, takeProfit]);

  const applyRecommendedSize = () => {
    if (validation && validation.recommendedQuantity > 0) {
      setQuantity(String(validation.recommendedQuantity));
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quote) return;
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const payload: PaperOrderRequest = {
        symbol: quote.symbol,
        side,
        orderType,
        quantity: Number(quantity),
        limitPrice: orderType === 'LIMIT' ? Number(limitPrice) : undefined,
        stopLoss: Number(stopLoss) || undefined,
        takeProfit: Number(takeProfit) || undefined,
        notes,
      };
      const res = await fetch('/api/paper/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.portfolio) onPortfolioUpdated(json.portfolio);
      if (json.validation) setValidation(json.validation);
      if (!res.ok || !json.success) {
        setFeedback({
          type: 'error',
          text: json.validation?.reasons?.[0] || json.error || 'Order blocked by risk guardrails.',
        });
      } else {
        setFeedback({
          type: 'success',
          text:
            orderType === 'LIMIT'
              ? `Placed virtual LIMIT ${side} ${quantity} ${quote.symbol} @ ${limitPrice}.`
              : `Executed virtual MARKET ${side} ${quantity} ${quote.symbol}.`,
        });
        setNotes('');
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Order request failed.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClosePosition = async (id: string) => {
    const res = await fetch(`/api/paper/positions/${id}/close`, { method: 'POST' });
    const json = await res.json();
    if (json.portfolio) onPortfolioUpdated(json.portfolio);
    if (json.closed) {
      setFeedback({
        type: 'success',
        text: `Closed ${json.closed.symbol} position. Realized P&L: ${formatUsd(json.closed.realizedPnl, true)}`,
      });
    }
  };

  const handleCancelOrder = async (id: string) => {
    const res = await fetch(`/api/paper/orders/${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.portfolio) onPortfolioUpdated(json.portfolio);
  };

  const handleResetAccount = async () => {
    const res = await fetch('/api/paper/reset', { method: 'POST' });
    const json = await res.json();
    if (json.portfolio) onPortfolioUpdated(json.portfolio);
    setConfirmReset(false);
    setFeedback({ type: 'success', text: 'Virtual paper trading balance reset to $10,000.00.' });
  };

  return (
    <div className="space-y-6">
      {/* Account Summary Strip */}
      <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6 font-mono tabular-nums text-xs">
          <div>
            <div className="text-slate-400 font-sans">Virtual Equity</div>
            <div className="text-lg font-bold text-slate-100 mt-0.5">{formatUsd(portfolio?.totalEquity ?? 10000)}</div>
          </div>
          <div>
            <div className="text-slate-400 font-sans">Cash Balance</div>
            <div className="text-lg font-semibold text-slate-200 mt-0.5">{formatUsd(portfolio?.cashBalance ?? 10000)}</div>
          </div>
          <div>
            <div className="text-slate-400 font-sans">Unrealized P&amp;L</div>
            <div
              className={`text-lg font-semibold mt-0.5 ${
                (portfolio?.unrealizedPnl ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {formatUsd(portfolio?.unrealizedPnl ?? 0, true)}
            </div>
          </div>
          <div>
            <div className="text-slate-400 font-sans">Realized P&amp;L</div>
            <div
              className={`text-lg font-semibold mt-0.5 ${
                (portfolio?.realizedPnl ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {formatUsd(portfolio?.realizedPnl ?? 0, true)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-amber-400">Simulated Paper Account · No Real Money</span>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Balance</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetAccount}
                className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-500 rounded-md whitespace-nowrap"
              >
                Confirm Reset to $10,000
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2.5 py-1.5 text-xs text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-md"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Split: Order Ticket + Open Positions / Pending Limit Orders */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Order Ticket */}
        <form
          onSubmit={handleSubmitOrder}
          className="xl:col-span-4 bg-[#0F1622] border border-slate-800 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-100">Paper Order Ticket</h2>
            {quote && (
              <span className="text-xs font-mono tabular-nums text-slate-300">
                {formatPrice(quote.price, dec)} ({quote.dataMode})
              </span>
            )}
          </div>

          {/* Instrument selector */}
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Instrument</label>
            <select
              value={activeSymbol}
              onChange={(e) => onSelectSymbol(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#090D14] border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-blue-500"
            >
              {quotes.map((q) => (
                <option key={q.symbol} value={q.symbol}>
                  {q.symbol} — {q.name} ({formatPrice(q.price, q.decimals)})
                </option>
              ))}
            </select>
          </div>

          {/* Buy / Sell Segmented Control */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleSideChange('BUY')}
              className={`py-2 text-xs font-semibold rounded-md border transition-colors ${
                side === 'BUY'
                  ? 'bg-emerald-600/20 border-emerald-500 text-emerald-400'
                  : 'bg-[#090D14] border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              BUY / LONG
            </button>
            <button
              type="button"
              onClick={() => handleSideChange('SELL')}
              className={`py-2 text-xs font-semibold rounded-md border transition-colors ${
                side === 'SELL'
                  ? 'bg-red-600/20 border-red-500 text-red-400'
                  : 'bg-[#090D14] border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              SELL / SHORT
            </button>
          </div>

          {/* Order Type */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#090D14] border border-slate-800 rounded-md">
            {(['MARKET', 'LIMIT'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setOrderType(t)}
                className={`py-1.5 text-xs font-medium rounded transition-colors ${
                  orderType === t ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t} Order
              </button>
            ))}
          </div>

          {/* Quantity + Auto-Size */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs text-slate-400">Quantity (Units)</label>
              <button
                type="button"
                onClick={applyRecommendedSize}
                className="inline-flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300"
              >
                <Calculator className="w-3 h-3" />
                <span>Auto-Size ({validation?.recommendedQuantity ?? '—'})</span>
              </button>
            </div>
            <input
              type="number"
              step="any"
              min="0"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#090D14] border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>

          {orderType === 'LIMIT' && (
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Limit Entry Price</label>
              <input
                type="number"
                step="any"
                value={limitPrice}
                onChange={(e) => setLimitPrice(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#090D14] border border-slate-800 rounded-md text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
          )}

          {/* SL & TP */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Stop Loss</label>
              <input
                type="number"
                step="any"
                value={stopLoss}
                onChange={(e) => setStopLoss(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#090D14] border border-slate-800 rounded-md text-red-300 focus:outline-none focus:border-red-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Take Profit</label>
              <input
                type="number"
                step="any"
                value={takeProfit}
                onChange={(e) => setTakeProfit(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#090D14] border border-slate-800 rounded-md text-emerald-300 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Trade Thesis Note (Optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Bullish OB retest + RSI momentum"
              className="w-full px-3 py-2 text-xs bg-[#090D14] border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          {/* Live Pre-Trade Risk Validation */}
          {validation && (
            <div className="pt-3 border-t border-slate-800 text-xs space-y-2">
              <div className="flex items-center justify-between font-mono tabular-nums">
                <span className="text-slate-400 font-sans">Est. Risk / Reward</span>
                <span className="text-slate-200">
                  {formatUsd(validation.estimatedRiskUsd)} ({validation.estimatedRiskPercent}%) · 1:{validation.riskRewardRatio}
                </span>
              </div>
              {validation.allowed ? (
                <div className="flex items-center gap-1.5 text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Pre-trade risk guardrails passed</span>
                </div>
              ) : (
                <div className="space-y-1 text-red-400">
                  {validation.reasons.map((r, i) => (
                    <div key={i} className="flex items-start gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{r}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {feedback && (
            <div
              className={`p-3 rounded-md text-xs border ${
                feedback.type === 'success'
                  ? 'bg-emerald-950/30 border-emerald-800/70 text-emerald-300'
                  : 'bg-red-950/30 border-red-800/70 text-red-300'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || (validation !== null && !validation.allowed)}
            className={`w-full py-2.5 text-xs font-semibold text-white rounded-md transition-colors disabled:opacity-45 ${
              side === 'BUY' ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-red-600 hover:bg-red-500'
            }`}
          >
            {isSubmitting ? 'Validating & Executing...' : `Place Simulated ${side} ${orderType} Order`}
          </button>
        </form>

        {/* Open Positions & Pending Limit Orders */}
        <div className="xl:col-span-8 space-y-6">
          {/* Open Positions */}
          <div className="bg-[#0F1622] border border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  Open Virtual Positions ({portfolio?.positions.length ?? 0})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Marked-to-market live · Stop Loss &amp; Take Profit execute automatically on price touch
                </p>
              </div>
            </div>

            {portfolio && portfolio.positions.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2.5 px-4 font-medium">Instrument</th>
                      <th className="py-2.5 px-3 font-medium">Side</th>
                      <th className="py-2.5 px-3 font-medium text-right">Qty</th>
                      <th className="py-2.5 px-3 font-medium text-right">Entry</th>
                      <th className="py-2.5 px-3 font-medium text-right">Mark</th>
                      <th className="py-2.5 px-3 font-medium text-right">SL / TP</th>
                      <th className="py-2.5 px-3 font-medium text-right">Unrealized P&amp;L</th>
                      <th className="py-2.5 px-4 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                    {portfolio.positions.map((pos) => (
                      <tr key={pos.id} className="hover:bg-slate-800/30">
                        <td className="py-3 px-4 font-sans">
                          <div className="font-semibold text-slate-100">{pos.symbol}</div>
                          <div className="text-[11px] text-slate-500">{formatDateTime(pos.openedAt)}</div>
                        </td>
                        <td className={`py-3 px-3 font-semibold ${pos.side === 'BUY' ? 'text-emerald-400' : 'text-red-400'}`}>
                          {pos.side}
                        </td>
                        <td className="py-3 px-3 text-right text-slate-200">{pos.quantity}</td>
                        <td className="py-3 px-3 text-right text-slate-300">{formatPrice(pos.entryPrice)}</td>
                        <td className="py-3 px-3 text-right text-slate-100">{formatPrice(pos.currentPrice)}</td>
                        <td className="py-3 px-3 text-right text-slate-400">
                          <span className="text-red-400">{pos.stopLoss ? formatPrice(pos.stopLoss) : '—'}</span>
                          {' / '}
                          <span className="text-emerald-400">{pos.takeProfit ? formatPrice(pos.takeProfit) : '—'}</span>
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-semibold ${
                            pos.unrealizedPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          <div>{formatUsd(pos.unrealizedPnl, true)}</div>
                          <div className="text-[11px] opacity-80">
                            {pos.unrealizedPnlPercent >= 0 ? '+' : ''}
                            {pos.unrealizedPnlPercent.toFixed(2)}%
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-sans">
                          <button
                            type="button"
                            onClick={() => handleClosePosition(pos.id)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-red-600 rounded transition-colors whitespace-nowrap"
                          >
                            Close
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-slate-400">
                No open positions. Configure quantity, Stop Loss, and Take Profit on the ticket to open a simulated trade.
              </div>
            )}
          </div>

          {/* Pending Limit Orders */}
          <div className="bg-[#0F1622] border border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800">
              <h3 className="text-base font-semibold text-slate-100">
                Pending Limit Orders ({portfolio?.pendingOrders.length ?? 0})
              </h3>
            </div>
            {portfolio && portfolio.pendingOrders.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2.5 px-4 font-medium">Instrument</th>
                      <th className="py-2.5 px-3 font-medium">Side</th>
                      <th className="py-2.5 px-3 font-medium text-right">Qty</th>
                      <th className="py-2.5 px-3 font-medium text-right">Limit Price</th>
                      <th className="py-2.5 px-3 font-medium text-right">SL / TP</th>
                      <th className="py-2.5 px-4 font-medium text-right">Cancel</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                    {portfolio.pendingOrders.map((ord) => (
                      <tr key={ord.id}>
                        <td className="py-2.5 px-4 font-sans font-medium text-slate-100">{ord.symbol}</td>
                        <td className={`py-2.5 px-3 font-semibold ${ord.side === 'BUY' ? 'text-emerald-400' : 'text-red-400'}`}>
                          {ord.side}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-200">{ord.quantity}</td>
                        <td className="py-2.5 px-3 text-right text-blue-400">{formatPrice(ord.limitPrice)}</td>
                        <td className="py-2.5 px-3 text-right text-slate-400">
                          {ord.stopLoss ? formatPrice(ord.stopLoss) : '—'} / {ord.takeProfit ? formatPrice(ord.takeProfit) : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => handleCancelOrder(ord.id)}
                            className="p-1 text-slate-400 hover:text-red-400 rounded"
                            title="Cancel order"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-6 text-center text-xs text-slate-500">No pending limit orders working.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
