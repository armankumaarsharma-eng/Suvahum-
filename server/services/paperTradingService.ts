import type {
  ClosedTrade,
  EquityPoint,
  MarketQuote,
  OpenPosition,
  PaperOrderRequest,
  PendingLimitOrder,
  PortfolioSnapshot,
  RiskConfig,
  RiskValidationResult,
} from '../../src/types/trading.ts';
import { diagnosticsService } from './diagnosticsService.ts';
import { marketDataService } from './marketDataService.ts';

const STARTING_BALANCE = 10000;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

class PaperTradingService {
  private cashBalance = STARTING_BALANCE;
  private realizedPnl = 0;
  private dailyRealizedPnl = 0;
  private dailyDateKey = new Date().toISOString().slice(0, 10);
  private peakEquity = STARTING_BALANCE;
  private maxDrawdownPercent = 0;
  private positions: OpenPosition[] = [];
  private pendingOrders: PendingLimitOrder[] = [];
  private closedTrades: ClosedTrade[] = [];
  private equityCurve: EquityPoint[] = [
    {
      timestamp: new Date().toISOString(),
      equity: STARTING_BALANCE,
      balance: STARTING_BALANCE,
    },
  ];
  private riskConfig: RiskConfig = {
    riskPerTradePercent: 1.5,
    maxDailyLossPercent: 4.0,
    maxDrawdownPercent: 12.0,
    defaultRiskReward: 2.0,
    maxOpenPositions: 5,
    enforceStopLoss: true,
    preventDuplicatePositions: true,
    blockOnStaleData: true,
  };

  private rollDailyCounterIfNeeded() {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== this.dailyDateKey) {
      this.dailyDateKey = today;
      this.dailyRealizedPnl = 0;
    }
  }

  public getRiskConfig(): RiskConfig {
    return { ...this.riskConfig };
  }

  public updateRiskConfig(patch: Partial<RiskConfig>): RiskConfig {
    const clamp = (val: number, min: number, max: number) => Math.min(max, Math.max(min, val));
    if (typeof patch.riskPerTradePercent === 'number' && Number.isFinite(patch.riskPerTradePercent)) {
      this.riskConfig.riskPerTradePercent = round2(clamp(patch.riskPerTradePercent, 0.25, 10));
    }
    if (typeof patch.maxDailyLossPercent === 'number' && Number.isFinite(patch.maxDailyLossPercent)) {
      this.riskConfig.maxDailyLossPercent = round2(clamp(patch.maxDailyLossPercent, 1, 25));
    }
    if (typeof patch.maxDrawdownPercent === 'number' && Number.isFinite(patch.maxDrawdownPercent)) {
      this.riskConfig.maxDrawdownPercent = round2(clamp(patch.maxDrawdownPercent, 2, 50));
    }
    if (typeof patch.defaultRiskReward === 'number' && Number.isFinite(patch.defaultRiskReward)) {
      this.riskConfig.defaultRiskReward = round2(clamp(patch.defaultRiskReward, 1, 10));
    }
    if (typeof patch.maxOpenPositions === 'number' && Number.isFinite(patch.maxOpenPositions)) {
      this.riskConfig.maxOpenPositions = Math.round(clamp(patch.maxOpenPositions, 1, 20));
    }
    if (typeof patch.enforceStopLoss === 'boolean') {
      this.riskConfig.enforceStopLoss = patch.enforceStopLoss;
    }
    if (typeof patch.preventDuplicatePositions === 'boolean') {
      this.riskConfig.preventDuplicatePositions = patch.preventDuplicatePositions;
    }
    if (typeof patch.blockOnStaleData === 'boolean') {
      this.riskConfig.blockOnStaleData = patch.blockOnStaleData;
    }
    diagnosticsService.log(
      'INFO',
      'RiskEngine',
      `Risk limits updated: risk/trade=${this.riskConfig.riskPerTradePercent}%, maxDailyLoss=${this.riskConfig.maxDailyLossPercent}%, duplicateGuard=${this.riskConfig.preventDuplicatePositions}, staleGuard=${this.riskConfig.blockOnStaleData}.`,
    );
    return this.getRiskConfig();
  }

  public syncMarkToMarket(quotes?: MarketQuote[]) {
    this.rollDailyCounterIfNeeded();
    const quoteList = quotes ?? marketDataService.getQuotes();
    const quoteMap = new Map(quoteList.map((q) => [q.symbol, q]));

    // 1. Check pending limit orders for fill
    const remainingPending: PendingLimitOrder[] = [];
    for (const order of this.pendingOrders) {
      const q = quoteMap.get(order.symbol);
      if (!q || !q.validated || (this.riskConfig.blockOnStaleData && q.freshness === 'STALE')) {
        remainingPending.push(order);
        continue;
      }
      const triggered =
        (order.side === 'BUY' && q.price <= order.limitPrice) ||
        (order.side === 'SELL' && q.price >= order.limitPrice);

      if (triggered) {
        const notional = order.quantity * order.limitPrice;
        if (this.cashBalance >= notional * 0.2) {
          this.positions.unshift({
            id: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            symbol: order.symbol,
            category: order.category,
            side: order.side,
            quantity: order.quantity,
            entryPrice: order.limitPrice,
            currentPrice: q.price,
            stopLoss: order.stopLoss,
            takeProfit: order.takeProfit,
            unrealizedPnl: 0,
            unrealizedPnlPercent: 0,
            notionalValue: round2(notional),
            openedAt: new Date().toISOString(),
            notes: order.notes || 'Filled from pending limit order',
          });
          diagnosticsService.log(
            'INFO',
            'PaperEngine',
            `Limit order filled: ${order.side} ${order.quantity} ${order.symbol} @ ${order.limitPrice}`,
          );
        } else {
          remainingPending.push(order);
        }
      } else {
        remainingPending.push(order);
      }
    }
    this.pendingOrders = remainingPending;

    // 2. Mark open positions & trigger SL/TP automatically
    const survivingPositions: OpenPosition[] = [];
    for (const pos of this.positions) {
      const q = quoteMap.get(pos.symbol);
      const currentPrice = q && q.validated ? q.price : pos.currentPrice;
      const direction = pos.side === 'BUY' ? 1 : -1;
      const pnl = (currentPrice - pos.entryPrice) * pos.quantity * direction;
      const pnlPct = pos.notionalValue > 0 ? (pnl / pos.notionalValue) * 100 : 0;

      const hitSL =
        pos.stopLoss !== undefined &&
        ((pos.side === 'BUY' && currentPrice <= pos.stopLoss) ||
          (pos.side === 'SELL' && currentPrice >= pos.stopLoss));
      const hitTP =
        pos.takeProfit !== undefined &&
        ((pos.side === 'BUY' && currentPrice >= pos.takeProfit) ||
          (pos.side === 'SELL' && currentPrice <= pos.takeProfit));

      if (hitSL || hitTP) {
        const exitPrice = hitSL ? pos.stopLoss! : pos.takeProfit!;
        this.finalizeClosePosition(pos, exitPrice, hitSL ? 'STOP_LOSS' : 'TAKE_PROFIT');
      } else {
        survivingPositions.push({
          ...pos,
          currentPrice,
          unrealizedPnl: round2(pnl),
          unrealizedPnlPercent: round2(pnlPct),
        });
      }
    }
    this.positions = survivingPositions;

    // 3. Track peak equity & drawdown
    const unrealized = this.positions.reduce((acc, p) => acc + p.unrealizedPnl, 0);
    const totalEquity = round2(this.cashBalance + unrealized);
    if (totalEquity > this.peakEquity) {
      this.peakEquity = totalEquity;
    }
    const currentDd = this.peakEquity > 0 ? ((this.peakEquity - totalEquity) / this.peakEquity) * 100 : 0;
    if (currentDd > this.maxDrawdownPercent) {
      this.maxDrawdownPercent = round2(currentDd);
    }

    const lastPt = this.equityCurve[this.equityCurve.length - 1];
    const shouldRecord =
      !lastPt ||
      Math.abs(lastPt.equity - totalEquity) >= 1 ||
      Date.now() - new Date(lastPt.timestamp).getTime() > 60000;
    if (shouldRecord) {
      this.equityCurve.push({
        timestamp: new Date().toISOString(),
        equity: totalEquity,
        balance: round2(this.cashBalance),
      });
      if (this.equityCurve.length > 90) {
        this.equityCurve.shift();
      }
    }
  }

  private finalizeClosePosition(
    pos: OpenPosition,
    exitPrice: number,
    exitReason: ClosedTrade['exitReason'],
  ): ClosedTrade {
    const direction = pos.side === 'BUY' ? 1 : -1;
    const realized = round2((exitPrice - pos.entryPrice) * pos.quantity * direction);
    const realizedPct = pos.notionalValue > 0 ? round2((realized / pos.notionalValue) * 100) : 0;

    this.cashBalance = round2(this.cashBalance + realized);
    this.realizedPnl = round2(this.realizedPnl + realized);
    this.dailyRealizedPnl = round2(this.dailyRealizedPnl + realized);

    const closed: ClosedTrade = {
      id: `trd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol: pos.symbol,
      category: pos.category,
      side: pos.side,
      quantity: pos.quantity,
      entryPrice: pos.entryPrice,
      exitPrice,
      realizedPnl: realized,
      realizedPnlPercent: realizedPct,
      openedAt: pos.openedAt,
      closedAt: new Date().toISOString(),
      exitReason,
      journalNotes: pos.notes || '',
      strategyTag: 'Discretionary / AI Assisted',
    };
    this.closedTrades.unshift(closed);
    diagnosticsService.log(
      'INFO',
      'PaperEngine',
      `Closed ${pos.side} ${pos.symbol} (${exitReason}) @ ${exitPrice} | Realized P&L: ${realized >= 0 ? '+' : ''}$${realized.toFixed(2)}`,
    );
    return closed;
  }

  public validateOrderRisk(req: PaperOrderRequest, quoteOverride?: MarketQuote | null): RiskValidationResult {
    this.syncMarkToMarket();
    const reasons: string[] = [];
    const warnings: string[] = [];
    const asset = marketDataService.getAsset(req.symbol);
    const quote = quoteOverride !== undefined ? quoteOverride : marketDataService.getQuote(req.symbol);

    if (!asset || !quote) {
      return {
        allowed: false,
        reasons: [`Missing or unsupported market data for ${req.symbol} — simulated trading paused.`],
        warnings: [],
        estimatedRiskUsd: 0,
        estimatedRiskPercent: 0,
        estimatedRewardUsd: 0,
        riskRewardRatio: 0,
        recommendedQuantity: 0,
      };
    }

    if (!quote.validated || (this.riskConfig.blockOnStaleData && quote.freshness === 'STALE')) {
      reasons.push(
        `Market data for ${quote.symbol} is ${!quote.validated ? 'invalid' : 'stale'} — paper order blocked for safety.`,
      );
    }

    if (this.riskConfig.preventDuplicatePositions && this.positions.some((p) => p.symbol === quote.symbol)) {
      reasons.push(
        `Duplicate position guard: you already have an open paper position on ${quote.symbol}. Close it before opening a new one.`,
      );
    }

    const entryPrice = req.orderType === 'LIMIT' && req.limitPrice && req.limitPrice > 0 ? req.limitPrice : quote.price;
    const quantity = Number(req.quantity);

    if (!Number.isFinite(quantity) || quantity <= 0) {
      reasons.push('Order quantity must be a positive number.');
    }
    if (req.orderType === 'LIMIT' && (!req.limitPrice || !Number.isFinite(req.limitPrice) || req.limitPrice <= 0)) {
      reasons.push('Limit orders require a valid positive limit price.');
    }

    const totalEquity = this.getPortfolioSnapshot().totalEquity;
    const currentDd = this.peakEquity > 0 ? ((this.peakEquity - totalEquity) / this.peakEquity) * 100 : 0;
    const dailyLossPct = this.dailyRealizedPnl < 0 ? (Math.abs(this.dailyRealizedPnl) / STARTING_BALANCE) * 100 : 0;

    if (dailyLossPct >= this.riskConfig.maxDailyLossPercent) {
      reasons.push(
        `Daily loss guardrail reached (${dailyLossPct.toFixed(2)}% >= ${this.riskConfig.maxDailyLossPercent}% limit).`,
      );
    }

    if (currentDd >= this.riskConfig.maxDrawdownPercent) {
      reasons.push(
        `Maximum drawdown guardrail breached (${currentDd.toFixed(2)}% >= ${this.riskConfig.maxDrawdownPercent}% limit).`,
      );
    }

    if (this.positions.length >= this.riskConfig.maxOpenPositions) {
      reasons.push(`Max concurrent open positions reached (${this.riskConfig.maxOpenPositions}).`);
    }

    const notional = entryPrice * Math.max(quantity, 0);
    const maxBuyingPower = totalEquity * 4;
    if (notional > maxBuyingPower) {
      reasons.push(
        `Order notional ($${notional.toFixed(2)}) exceeds simulated buying power ($${maxBuyingPower.toFixed(2)}).`,
      );
    }

    if (this.riskConfig.enforceStopLoss && (!req.stopLoss || req.stopLoss <= 0)) {
      reasons.push('Stop Loss is required by your active Risk Management rules.');
    }

    let stopDistance = entryPrice * 0.02;
    if (req.stopLoss && req.stopLoss > 0) {
      if (req.side === 'BUY' && req.stopLoss >= entryPrice) {
        reasons.push('For a BUY order, Stop Loss must be strictly below the entry price.');
      } else if (req.side === 'SELL' && req.stopLoss <= entryPrice) {
        reasons.push('For a SELL order, Stop Loss must be strictly above the entry price.');
      } else {
        stopDistance = Math.abs(entryPrice - req.stopLoss);
      }
    }

    if (req.takeProfit && req.takeProfit > 0) {
      if (req.side === 'BUY' && req.takeProfit <= entryPrice) {
        reasons.push('For a BUY order, Take Profit must be strictly above the entry price.');
      } else if (req.side === 'SELL' && req.takeProfit >= entryPrice) {
        reasons.push('For a SELL order, Take Profit must be strictly below the entry price.');
      }
    }

    const estimatedRiskUsd = round2(stopDistance * Math.max(quantity, 0));
    const estimatedRiskPercent = totalEquity > 0 ? round2((estimatedRiskUsd / totalEquity) * 100) : 0;
    const rewardDistance =
      req.takeProfit && req.takeProfit > 0
        ? Math.abs(req.takeProfit - entryPrice)
        : stopDistance * this.riskConfig.defaultRiskReward;
    const estimatedRewardUsd = round2(rewardDistance * Math.max(quantity, 0));
    const riskRewardRatio = stopDistance > 0 ? round2(rewardDistance / stopDistance) : 0;

    const maxAllowedRiskUsd = totalEquity * (this.riskConfig.riskPerTradePercent / 100);
    const recommendedQuantity = stopDistance > 0 ? Number((maxAllowedRiskUsd / stopDistance).toFixed(4)) : 0;

    if (estimatedRiskPercent > this.riskConfig.riskPerTradePercent + 0.05) {
      reasons.push(
        `Trade risk (${estimatedRiskPercent.toFixed(2)}% / $${estimatedRiskUsd.toFixed(2)}) exceeds your ${this.riskConfig.riskPerTradePercent}% per-trade limit. Recommended quantity: ${recommendedQuantity}.`,
      );
    }

    if (riskRewardRatio > 0 && riskRewardRatio < 1.2) {
      warnings.push(`Low Risk/Reward ratio (${riskRewardRatio}:1).`);
    }
    if (quote.dataMode === 'DEMO') {
      warnings.push('Executing against labelled Demo Mode feed (virtual paper trading only).');
    }

    return {
      allowed: reasons.length === 0,
      reasons,
      warnings,
      estimatedRiskUsd,
      estimatedRiskPercent,
      estimatedRewardUsd,
      riskRewardRatio,
      recommendedQuantity,
    };
  }

  public placeOrder(req: PaperOrderRequest): {
    success: boolean;
    validation: RiskValidationResult;
    position?: OpenPosition;
    pendingOrder?: PendingLimitOrder;
    portfolio: PortfolioSnapshot;
  } {
    const validation = this.validateOrderRisk(req);
    if (!validation.allowed) {
      diagnosticsService.log(
        'WARN',
        'RiskGuardrail',
        `Blocked paper order ${req.side} ${req.quantity} ${req.symbol}: ${validation.reasons[0]}`,
      );
      return { success: false, validation, portfolio: this.getPortfolioSnapshot() };
    }

    const asset = marketDataService.getAsset(req.symbol)!;
    const quote = marketDataService.getQuote(req.symbol)!;
    const notes = (req.notes || '').trim().slice(0, 240);

    if (req.orderType === 'LIMIT' && req.limitPrice) {
      const pending: PendingLimitOrder = {
        id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        symbol: asset.symbol,
        category: asset.category,
        side: req.side,
        quantity: Number(req.quantity),
        limitPrice: Number(req.limitPrice),
        stopLoss: req.stopLoss ? Number(req.stopLoss) : undefined,
        takeProfit: req.takeProfit ? Number(req.takeProfit) : undefined,
        createdAt: new Date().toISOString(),
        notes,
      };
      this.pendingOrders.unshift(pending);
      this.syncMarkToMarket();
      diagnosticsService.log(
        'INFO',
        'PaperEngine',
        `Placed paper LIMIT ${pending.side} ${pending.quantity} ${pending.symbol} @ ${pending.limitPrice}`,
      );
      return {
        success: true,
        validation,
        pendingOrder: pending,
        portfolio: this.getPortfolioSnapshot(),
      };
    }

    const fillPrice = req.side === 'BUY' ? quote.ask || quote.price : quote.bid || quote.price;
    const pos: OpenPosition = {
      id: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol: asset.symbol,
      category: asset.category,
      side: req.side,
      quantity: Number(req.quantity),
      entryPrice: fillPrice,
      currentPrice: quote.price,
      stopLoss: req.stopLoss ? Number(req.stopLoss) : undefined,
      takeProfit: req.takeProfit ? Number(req.takeProfit) : undefined,
      unrealizedPnl: 0,
      unrealizedPnlPercent: 0,
      notionalValue: round2(fillPrice * Number(req.quantity)),
      openedAt: new Date().toISOString(),
      notes,
    };
    this.positions.unshift(pos);
    this.syncMarkToMarket();
    diagnosticsService.log(
      'INFO',
      'PaperEngine',
      `Executed paper MARKET ${pos.side} ${pos.quantity} ${pos.symbol} @ ${fillPrice}`,
    );

    return {
      success: true,
      validation,
      position: pos,
      portfolio: this.getPortfolioSnapshot(),
    };
  }

  public cancelPendingOrder(id: string): PortfolioSnapshot {
    const before = this.pendingOrders.length;
    this.pendingOrders = this.pendingOrders.filter((o) => o.id !== id);
    if (this.pendingOrders.length < before) {
      diagnosticsService.log('INFO', 'PaperEngine', `Cancelled pending limit order ${id}.`);
    }
    return this.getPortfolioSnapshot();
  }

  public closePosition(id: string): { closed: ClosedTrade | null; portfolio: PortfolioSnapshot } {
    this.syncMarkToMarket();
    const idx = this.positions.findIndex((p) => p.id === id);
    if (idx === -1) {
      return { closed: null, portfolio: this.getPortfolioSnapshot() };
    }
    const pos = this.positions[idx];
    const quote = marketDataService.getQuote(pos.symbol);
    const exitPrice = quote
      ? pos.side === 'BUY'
        ? quote.bid || quote.price
        : quote.ask || quote.price
      : pos.currentPrice;

    this.positions.splice(idx, 1);
    const closed = this.finalizeClosePosition(pos, exitPrice, 'MANUAL');
    this.syncMarkToMarket();
    return { closed, portfolio: this.getPortfolioSnapshot() };
  }

  public updateTradeJournal(id: string, journalNotes: string, strategyTag: string): ClosedTrade | null {
    const trade = this.closedTrades.find((t) => t.id === id);
    if (!trade) return null;
    trade.journalNotes = String(journalNotes || '').slice(0, 1000);
    trade.strategyTag = String(strategyTag || 'Discretionary').slice(0, 60);
    return trade;
  }

  public resetAccount(): PortfolioSnapshot {
    this.cashBalance = STARTING_BALANCE;
    this.realizedPnl = 0;
    this.dailyRealizedPnl = 0;
    this.peakEquity = STARTING_BALANCE;
    this.maxDrawdownPercent = 0;
    this.positions = [];
    this.pendingOrders = [];
    this.closedTrades = [];
    this.equityCurve = [
      {
        timestamp: new Date().toISOString(),
        equity: STARTING_BALANCE,
        balance: STARTING_BALANCE,
      },
    ];
    diagnosticsService.log('INFO', 'PaperEngine', 'Virtual paper trading account reset to $10,000.00.');
    return this.getPortfolioSnapshot();
  }

  public getPortfolioSnapshot(): PortfolioSnapshot {
    const unrealizedPnl = round2(this.positions.reduce((acc, p) => acc + p.unrealizedPnl, 0));
    const totalEquity = round2(this.cashBalance + unrealizedPnl);
    const currentDrawdownPercent =
      this.peakEquity > 0 ? round2(Math.max(0, ((this.peakEquity - totalEquity) / this.peakEquity) * 100)) : 0;

    const wins = this.closedTrades.filter((t) => t.realizedPnl > 0);
    const losses = this.closedTrades.filter((t) => t.realizedPnl <= 0);
    const grossWin = wins.reduce((acc, t) => acc + t.realizedPnl, 0);
    const grossLoss = Math.abs(losses.reduce((acc, t) => acc + t.realizedPnl, 0));
    const winRate = this.closedTrades.length > 0 ? round2((wins.length / this.closedTrades.length) * 100) : 0;
    const profitFactor = grossLoss > 0 ? round2(grossWin / grossLoss) : grossWin > 0 ? 9.99 : 0;
    const avgWinUsd = wins.length > 0 ? round2(grossWin / wins.length) : 0;
    const avgLossUsd = losses.length > 0 ? round2(grossLoss / losses.length) : 0;

    return {
      startingBalance: STARTING_BALANCE,
      cashBalance: round2(this.cashBalance),
      totalEquity,
      unrealizedPnl,
      realizedPnl: round2(this.realizedPnl),
      dailyRealizedPnl: round2(this.dailyRealizedPnl),
      peakEquity: round2(this.peakEquity),
      currentDrawdownPercent,
      maxDrawdownPercent: round2(this.maxDrawdownPercent),
      winRate,
      profitFactor,
      totalClosedTrades: this.closedTrades.length,
      winningTrades: wins.length,
      losingTrades: losses.length,
      avgWinUsd,
      avgLossUsd,
      positions: [...this.positions],
      pendingOrders: [...this.pendingOrders],
      closedTrades: [...this.closedTrades],
      equityCurve: [...this.equityCurve],
      riskConfig: this.getRiskConfig(),
    };
  }

  public runIsolatedPaperSelfTest(): string {
    const sandbox = new PaperTradingService();
    const quote = marketDataService.getQuote('AAPL');
    if (!quote) throw new Error('No quote available for AAPL self-test.');

    // 1. Stale data must be blocked
    const staleBlocked = sandbox.validateOrderRisk(
      { symbol: 'AAPL', side: 'BUY', orderType: 'MARKET', quantity: 1, stopLoss: quote.price * 0.98, takeProfit: quote.price * 1.04 },
      { ...quote, freshness: 'STALE' },
    );
    if (staleBlocked.allowed) throw new Error('Stale market data check failed to block order.');

    // 2. Simulated BUY open -> duplicate check -> close -> check realized P&L & history
    const sl = round2(quote.price * 0.985);
    const tp = round2(quote.price * 1.03);
    const buyRes = sandbox.placeOrder({
      symbol: 'AAPL',
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 2,
      stopLoss: sl,
      takeProfit: tp,
      notes: 'Self-test BUY',
    });
    if (!buyRes.success || !buyRes.position) throw new Error(`BUY simulation failed: ${buyRes.validation.reasons[0]}`);

    const dupRes = sandbox.placeOrder({
      symbol: 'AAPL',
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 1,
      stopLoss: sl,
      takeProfit: tp,
    });
    if (dupRes.success) throw new Error('Duplicate position guard failed to block second AAPL trade.');

    const closeRes = sandbox.closePosition(buyRes.position.id);
    if (!closeRes.closed || closeRes.portfolio.totalClosedTrades !== 1) {
      throw new Error('Close position or trade history update failed.');
    }

    // 3. Simulated SELL open -> close
    const sellRes = sandbox.placeOrder({
      symbol: 'AAPL',
      side: 'SELL',
      orderType: 'MARKET',
      quantity: 2,
      stopLoss: round2(quote.price * 1.015),
      takeProfit: round2(quote.price * 0.97),
      notes: 'Self-test SELL',
    });
    if (!sellRes.success || !sellRes.position) throw new Error(`SELL simulation failed: ${sellRes.validation.reasons[0]}`);
    const closeSell = sandbox.closePosition(sellRes.position.id);
    if (!closeSell.closed || closeSell.portfolio.totalClosedTrades !== 2) {
      throw new Error('SELL close failed to record trade history.');
    }

    return `Verified BUY & SELL round-trips on $10,000 sandbox (2 closed trades logged, stale-data & duplicate guards enforced, live balance untouched).`;
  }

  public exportState() {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      cashBalance: this.cashBalance,
      realizedPnl: this.realizedPnl,
      peakEquity: this.peakEquity,
      maxDrawdownPercent: this.maxDrawdownPercent,
      positions: this.positions,
      pendingOrders: this.pendingOrders,
      closedTrades: this.closedTrades,
      equityCurve: this.equityCurve,
      riskConfig: this.riskConfig,
    };
  }

  public restoreState(payload: Record<string, unknown>) {
    if (typeof payload.cashBalance === 'number' && Number.isFinite(payload.cashBalance) && payload.cashBalance >= 0) {
      this.cashBalance = round2(payload.cashBalance);
    }
    if (typeof payload.realizedPnl === 'number' && Number.isFinite(payload.realizedPnl)) {
      this.realizedPnl = round2(payload.realizedPnl);
    }
    if (typeof payload.peakEquity === 'number' && Number.isFinite(payload.peakEquity) && payload.peakEquity > 0) {
      this.peakEquity = round2(payload.peakEquity);
    }
    if (typeof payload.maxDrawdownPercent === 'number' && Number.isFinite(payload.maxDrawdownPercent)) {
      this.maxDrawdownPercent = round2(Math.max(0, payload.maxDrawdownPercent));
    }
    if (Array.isArray(payload.positions)) {
      this.positions = payload.positions.slice(0, 50) as OpenPosition[];
    }
    if (Array.isArray(payload.pendingOrders)) {
      this.pendingOrders = payload.pendingOrders.slice(0, 50) as PendingLimitOrder[];
    }
    if (Array.isArray(payload.closedTrades)) {
      this.closedTrades = payload.closedTrades.slice(0, 200) as ClosedTrade[];
    }
    if (Array.isArray(payload.equityCurve) && payload.equityCurve.length > 0) {
      this.equityCurve = payload.equityCurve.slice(-90) as EquityPoint[];
    }
    if (payload.riskConfig && typeof payload.riskConfig === 'object') {
      this.updateRiskConfig(payload.riskConfig as Partial<RiskConfig>);
    }
    this.syncMarkToMarket();
    diagnosticsService.log('INFO', 'PaperEngine', 'Restored portfolio & risk settings from backup file.');
    return this.getPortfolioSnapshot();
  }
}

export const paperTradingService = new PaperTradingService();
