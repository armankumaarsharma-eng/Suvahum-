import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { ChartPayload, MasterAIAnalysis, OpenPosition } from '../types/trading';
import { formatPrice } from '../lib/formatters';

export type DrawingTool = 'CURSOR' | 'HLINE' | 'TRENDLINE' | 'ZONE' | 'FIB';

interface DrawingObject {
  id: string;
  type: Exclude<DrawingTool, 'CURSOR'>;
  p1: { index: number; price: number };
  p2?: { index: number; price: number };
}

export interface ChartOverlayToggles {
  ema20: boolean;
  ema50: boolean;
  sma200: boolean;
  vwap: boolean;
  volume: boolean;
  rsi: boolean;
  macd: boolean;
  srZones: boolean;
  smartMoney: boolean;
  tradeMarkers: boolean;
  orderFlow: boolean;
}

interface Props {
  chart: ChartPayload | null;
  overlays: ChartOverlayToggles;
  tool: DrawingTool;
  masterAnalysis?: MasterAIAnalysis | null;
  openPositions?: OpenPosition[];
  height?: number;
}

export const AdvancedChartCanvas: React.FC<Props> = ({
  chart,
  overlays,
  tool,
  masterAnalysis,
  openPositions = [],
  height = 560,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [canvasWidth, setCanvasWidth] = useState(960);
  const [visibleCount, setVisibleCount] = useState(85);
  const [rightOffset, setRightOffset] = useState(0);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; startOffset: number }>({ x: 0, startOffset: 0 });

  const [drawingsBySymbol, setDrawingsBySymbol] = useState<Record<string, DrawingObject[]>>({});
  const [pendingPoint, setPendingPoint] = useState<{ index: number; price: number } | null>(null);

  const symbolKey = chart?.symbol ?? 'DEFAULT';
  const drawings = drawingsBySymbol[symbolKey] ?? [];

  // Reset pan when symbol/timeframe changes
  useEffect(() => {
    setRightOffset(0);
    setPendingPoint(null);
  }, [chart?.symbol, chart?.timeframe]);

  // Responsive container observer
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 120) {
          setCanvasWidth(Math.floor(entry.contentRect.width));
        }
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const layoutMetrics = useMemo(() => {
    const padLeft = 10;
    const padRight = overlays.orderFlow ? 104 : 74;
    const padTop = 18;
    const padBottom = 26;
    const plotWidth = Math.max(200, canvasWidth - padLeft - padRight);
    const usableHeight = height - padTop - padBottom;

    const rsiH = overlays.rsi ? 86 : 0;
    const macdH = overlays.macd ? 86 : 0;
    const gaps = (overlays.rsi ? 10 : 0) + (overlays.macd ? 10 : 0);
    const mainH = Math.max(220, usableHeight - rsiH - macdH - gaps);

    const rsiTop = padTop + mainH + (overlays.rsi ? 10 : 0);
    const macdTop = rsiTop + rsiH + (overlays.macd ? 10 : 0);

    return { padLeft, padRight, padTop, padBottom, plotWidth, mainH, rsiTop, rsiH, macdTop, macdH };
  }, [canvasWidth, height, overlays.rsi, overlays.macd, overlays.orderFlow]);

  const viewportBounds = useMemo(() => {
    if (!chart || chart.candles.length === 0) {
      return { startIdx: 0, endIdx: 0, minPrice: 0, maxPrice: 1 };
    }
    const total = chart.candles.length;
    const clampedCount = Math.max(20, Math.min(total, visibleCount));
    const endIdx = Math.max(clampedCount, total - rightOffset);
    const startIdx = Math.max(0, endIdx - clampedCount);

    let minP = Infinity;
    let maxP = -Infinity;
    for (let i = startIdx; i < endIdx; i++) {
      const c = chart.candles[i];
      if (!c) continue;
      if (c.low < minP) minP = c.low;
      if (c.high > maxP) maxP = c.high;
    }

    // Include trade markers if close to range
    if (overlays.tradeMarkers && masterAnalysis && masterAnalysis.symbol === chart.symbol) {
      const candidates = [masterAnalysis.entryPrice, masterAnalysis.stopLoss, masterAnalysis.targets[0], masterAnalysis.targets[1]];
      for (const p of candidates) {
        if (Number.isFinite(p) && p > 0 && Math.abs(p - chart.quote.price) / chart.quote.price < 0.12) {
          minP = Math.min(minP, p);
          maxP = Math.max(maxP, p);
        }
      }
    }

    const pad = (maxP - minP) * 0.1 || chart.quote.price * 0.01;
    return { startIdx, endIdx, minPrice: minP - pad, maxPrice: maxP + pad };
  }, [chart, visibleCount, rightOffset, overlays.tradeMarkers, masterAnalysis]);

  const coordHelpers = useMemo(() => {
    const { padLeft, padTop, plotWidth, mainH } = layoutMetrics;
    const { startIdx, endIdx, minPrice, maxPrice } = viewportBounds;
    const count = Math.max(1, endIdx - startIdx);
    const stepX = plotWidth / count;

    const indexToX = (idx: number) => padLeft + (idx - startIdx + 0.5) * stepX;
    const xToIndex = (x: number) => Math.round((x - padLeft) / stepX - 0.5 + startIdx);
    const priceToY = (price: number) => {
      const ratio = (price - minPrice) / Math.max(maxPrice - minPrice, 1e-9);
      return padTop + mainH * (1 - ratio);
    };
    const yToPrice = (y: number) => {
      const ratio = 1 - (y - padTop) / Math.max(mainH, 1);
      return minPrice + ratio * (maxPrice - minPrice);
    };

    return { indexToX, xToIndex, priceToY, yToPrice, stepX };
  }, [layoutMetrics, viewportBounds]);

  // Hover readout bar
  const hoveredIndex = useMemo(() => {
    if (!hoverPos || !chart) return chart ? chart.candles.length - 1 : -1;
    const idx = coordHelpers.xToIndex(hoverPos.x);
    return Math.max(0, Math.min(chart.candles.length - 1, idx));
  }, [hoverPos, chart, coordHelpers]);

  // Draw Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !chart || chart.candles.length === 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(canvasWidth * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = '#0B1019';
    ctx.fillRect(0, 0, canvasWidth, height);

    const { padLeft, padTop, plotWidth, mainH, rsiTop, rsiH, macdTop, macdH } = layoutMetrics;
    const { startIdx, endIdx, minPrice, maxPrice } = viewportBounds;
    const { indexToX, priceToY, stepX } = coordHelpers;
    const dec = chart.quote.decimals;

    // Main horizontal gridlines
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.55)';
    ctx.lineWidth = 1;
    const gridRows = 6;
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'left';

    for (let i = 0; i <= gridRows; i++) {
      const y = padTop + (mainH / gridRows) * i;
      const p = maxPrice - ((maxPrice - minPrice) / gridRows) * i;
      ctx.beginPath();
      ctx.moveTo(padLeft, Math.round(y) + 0.5);
      ctx.lineTo(padLeft + plotWidth, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.fillText(formatPrice(p, dec), padLeft + plotWidth + (overlays.orderFlow ? 34 : 8), y + 4);
    }

    // Order Flow / Liquidity Depth Heatmap Strip on right side of plot
    if (overlays.orderFlow && chart.orderFlow.length > 0) {
      const stripX = padLeft + plotWidth + 2;
      const stripW = 28;
      for (const lvl of chart.orderFlow) {
        const y = priceToY(lvl.price);
        if (y < padTop || y > padTop + mainH) continue;
        const barW = Math.max(3, lvl.intensity * stripW);
        ctx.fillStyle =
          lvl.imbalance >= 0
            ? `rgba(16, 185, 129, ${0.18 + lvl.intensity * 0.55})`
            : `rgba(239, 68, 68, ${0.18 + lvl.intensity * 0.55})`;
        ctx.fillRect(stripX, y - 4, barW, 8);
      }
    }

    // Support & Resistance / Supply & Demand Zones
    if (overlays.srZones) {
      for (const z of chart.zones) {
        const yHigh = priceToY(z.priceHigh);
        const yLow = priceToY(z.priceLow);
        if (yLow < padTop || yHigh > padTop + mainH) continue;
        const isRes = z.type === 'RESISTANCE' || z.type === 'SUPPLY';
        ctx.fillStyle = isRes ? 'rgba(239, 68, 68, 0.08)' : 'rgba(16, 185, 129, 0.08)';
        ctx.fillRect(padLeft, Math.max(padTop, yHigh), plotWidth, Math.max(4, yLow - yHigh));

        ctx.strokeStyle = isRes ? 'rgba(239, 68, 68, 0.35)' : 'rgba(16, 185, 129, 0.35)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        const midY = priceToY(z.midPrice);
        ctx.moveTo(padLeft, midY);
        ctx.lineTo(padLeft + plotWidth, midY);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = isRes ? '#F87171' : '#34D399';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillText(`${z.type} ${formatPrice(z.midPrice, dec)}`, padLeft + 6, Math.max(padTop + 10, midY - 4));
      }
    }

    // Smart Money Overlays (FVG, OB, BOS, CHoCH, Sweeps)
    if (overlays.smartMoney) {
      for (const ev of chart.smartMoney) {
        const idx = chart.candles.findIndex((c) => c.time === ev.time);
        if (idx < startIdx || idx >= endIdx) continue;
        const x = indexToX(idx);
        const y = priceToY(ev.price);
        const isBull = ev.direction === 'BULLISH';

        if ((ev.type === 'FVG' || ev.type === 'ORDER_BLOCK') && ev.priceTop && ev.priceBottom) {
          const yTop = priceToY(ev.priceTop);
          const yBot = priceToY(ev.priceBottom);
          ctx.fillStyle = isBull ? 'rgba(59, 130, 246, 0.14)' : 'rgba(245, 158, 11, 0.14)';
          ctx.fillRect(x, yTop, Math.min(plotWidth - (x - padLeft), stepX * 14), Math.max(4, yBot - yTop));
        }

        ctx.fillStyle = isBull ? '#60A5FA' : '#FBBF24';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillText(ev.label, Math.min(x + 4, padLeft + plotWidth - 85), Math.max(padTop + 12, Math.min(padTop + mainH - 6, y - 5)));
      }
    }

    // Volume histogram at bottom 20% of main pane
    if (overlays.volume) {
      let maxVol = 1;
      for (let i = startIdx; i < endIdx; i++) {
        if (chart.candles[i]?.volume > maxVol) maxVol = chart.candles[i].volume;
      }
      const volMaxH = mainH * 0.2;
      for (let i = startIdx; i < endIdx; i++) {
        const c = chart.candles[i];
        const x = indexToX(i);
        const h = (c.volume / maxVol) * volMaxH;
        const barW = Math.max(2, stepX * 0.65);
        ctx.fillStyle = c.close >= c.open ? 'rgba(16, 185, 129, 0.24)' : 'rgba(239, 68, 68, 0.24)';
        ctx.fillRect(x - barW / 2, padTop + mainH - h, barW, h);
      }
    }

    // Candlesticks
    const candleW = Math.max(2, Math.min(14, stepX * 0.68));
    for (let i = startIdx; i < endIdx; i++) {
      const c = chart.candles[i];
      const x = indexToX(i);
      const yOpen = priceToY(c.open);
      const yClose = priceToY(c.close);
      const yHigh = priceToY(c.high);
      const yLow = priceToY(c.low);
      const isUp = c.close >= c.open;
      const color = isUp ? '#10B981' : '#EF4444';

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, yHigh);
      ctx.lineTo(Math.round(x) + 0.5, yLow);
      ctx.stroke();

      const bodyTop = Math.min(yOpen, yClose);
      const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
      ctx.fillStyle = color;
      ctx.fillRect(x - candleW / 2, bodyTop, candleW, bodyH);
    }

    // Moving averages & VWAP lines
    const drawLineSeries = (series: (number | null)[], color: string, dashed = false) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      let started = false;
      for (let i = startIdx; i < endIdx; i++) {
        const val = series[i];
        if (val === null || val === undefined) continue;
        const x = indexToX(i);
        const y = priceToY(val);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    if (overlays.ema20) drawLineSeries(chart.indicators.ema20, '#38BDF8');
    if (overlays.ema50) drawLineSeries(chart.indicators.ema50, '#F59E0B');
    if (overlays.sma200) drawLineSeries(chart.indicators.sma200, '#A78BFA');
    if (overlays.vwap) drawLineSeries(chart.indicators.vwap, '#E2E8F0', true);

    // Entry / SL / TP markers from Master AI or Open Paper Positions
    if (overlays.tradeMarkers) {
      const drawPriceMarker = (price: number, label: string, color: string) => {
        const y = priceToY(price);
        if (y < padTop || y > padTop + mainH) return;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotWidth, y);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = color;
        ctx.fillRect(padLeft + plotWidth - 110, y - 15, 108, 15);
        ctx.fillStyle = '#090D14';
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        ctx.fillText(`${label} ${formatPrice(price, dec)}`, padLeft + plotWidth - 106, y - 4);
        ctx.restore();
      };

      if (masterAnalysis && masterAnalysis.symbol === chart.symbol && masterAnalysis.decision !== 'NO TRADE') {
        drawPriceMarker(masterAnalysis.entryPrice, 'AI ENTRY', '#3B82F6');
        drawPriceMarker(masterAnalysis.stopLoss, 'AI SL', '#EF4444');
        drawPriceMarker(masterAnalysis.targets[0], 'TP1', '#10B981');
        drawPriceMarker(masterAnalysis.targets[1], 'TP2', '#34D399');
      }

      const matchingPositions = openPositions.filter((p) => p.symbol === chart.symbol);
      for (const pos of matchingPositions) {
        drawPriceMarker(pos.entryPrice, `${pos.side} POS`, '#60A5FA');
        if (pos.stopLoss) drawPriceMarker(pos.stopLoss, 'POS SL', '#F87171');
        if (pos.takeProfit) drawPriceMarker(pos.takeProfit, 'POS TP', '#34D399');
      }
    }

    // User Drawing Tools
    for (const d of drawings) {
      ctx.save();
      ctx.strokeStyle = '#60A5FA';
      ctx.lineWidth = 1.5;
      if (d.type === 'HLINE') {
        const y = priceToY(d.p1.price);
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotWidth, y);
        ctx.stroke();
        ctx.fillStyle = '#60A5FA';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillText(`H-Line ${formatPrice(d.p1.price, dec)}`, padLeft + 8, y - 4);
      } else if (d.type === 'TRENDLINE' && d.p2) {
        ctx.beginPath();
        ctx.moveTo(indexToX(d.p1.index), priceToY(d.p1.price));
        ctx.lineTo(indexToX(d.p2.index), priceToY(d.p2.price));
        ctx.stroke();
      } else if (d.type === 'ZONE' && d.p2) {
        const x1 = indexToX(d.p1.index);
        const x2 = indexToX(d.p2.index);
        const y1 = priceToY(d.p1.price);
        const y2 = priceToY(d.p2.price);
        ctx.fillStyle = 'rgba(59, 130, 246, 0.14)';
        ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
        ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      } else if (d.type === 'FIB' && d.p2) {
        const fibs = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
        const xStart = Math.min(indexToX(d.p1.index), indexToX(d.p2.index));
        const xEnd = Math.max(indexToX(d.p1.index), indexToX(d.p2.index));
        const diff = d.p2.price - d.p1.price;
        ctx.font = '10px "JetBrains Mono", monospace';
        for (const f of fibs) {
          const p = d.p2.price - diff * f;
          const y = priceToY(p);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
          ctx.beginPath();
          ctx.moveTo(xStart, y);
          ctx.lineTo(Math.max(xEnd, xStart + 100), y);
          ctx.stroke();
          ctx.fillStyle = '#CBD5E1';
          ctx.fillText(`${(f * 100).toFixed(1)}% (${formatPrice(p, dec)})`, xStart + 4, y - 3);
        }
      }
      ctx.restore();
    }

    // Pending two-point drawing preview
    if (pendingPoint && hoverPos && tool !== 'CURSOR' && tool !== 'HLINE') {
      ctx.save();
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.8)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(indexToX(pendingPoint.index), priceToY(pendingPoint.price));
      ctx.lineTo(hoverPos.x, hoverPos.y);
      ctx.stroke();
      ctx.restore();
    }

    // Sub-pane: RSI (14)
    if (overlays.rsi && rsiH > 0) {
      ctx.strokeStyle = '#1E293B';
      ctx.strokeRect(padLeft, rsiTop, plotWidth, rsiH);

      const rsiToY = (val: number) => rsiTop + rsiH * (1 - val / 100);
      // 70 / 30 guide lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.setLineDash([3, 3]);
      for (const lvl of [70, 50, 30]) {
        const y = rsiToY(lvl);
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotWidth, y);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let started = false;
      for (let i = startIdx; i < endIdx; i++) {
        const v = chart.indicators.rsi14[i];
        if (v === null) continue;
        const x = indexToX(i);
        const y = rsiToY(v);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.fillStyle = '#94A3B8';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText('RSI (14)', padLeft + 6, rsiTop + 12);
      ctx.fillText('70', padLeft + plotWidth + 8, rsiToY(70) + 3);
      ctx.fillText('30', padLeft + plotWidth + 8, rsiToY(30) + 3);
    }

    // Sub-pane: MACD (12, 26, 9)
    if (overlays.macd && macdH > 0) {
      ctx.strokeStyle = '#1E293B';
      ctx.strokeRect(padLeft, macdTop, plotWidth, macdH);

      let maxAbs = 0.0001;
      for (let i = startIdx; i < endIdx; i++) {
        const m = chart.indicators.macdLine[i];
        const s = chart.indicators.macdSignal[i];
        const h = chart.indicators.macdHistogram[i];
        if (m !== null) maxAbs = Math.max(maxAbs, Math.abs(m));
        if (s !== null) maxAbs = Math.max(maxAbs, Math.abs(s));
        if (h !== null) maxAbs = Math.max(maxAbs, Math.abs(h));
      }
      const zeroY = macdTop + macdH / 2;
      const valToY = (v: number) => zeroY - (v / maxAbs) * (macdH * 0.42);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.beginPath();
      ctx.moveTo(padLeft, zeroY);
      ctx.lineTo(padLeft + plotWidth, zeroY);
      ctx.stroke();

      // Histogram
      const barW = Math.max(2, stepX * 0.55);
      for (let i = startIdx; i < endIdx; i++) {
        const h = chart.indicators.macdHistogram[i];
        if (h === null) continue;
        const x = indexToX(i);
        const y = valToY(h);
        ctx.fillStyle = h >= 0 ? 'rgba(16, 185, 129, 0.55)' : 'rgba(239, 68, 68, 0.55)';
        ctx.fillRect(x - barW / 2, Math.min(zeroY, y), barW, Math.max(1, Math.abs(y - zeroY)));
      }

      // MACD & Signal lines
      const drawSubLine = (arr: (number | null)[], color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        let started = false;
        for (let i = startIdx; i < endIdx; i++) {
          const v = arr[i];
          if (v === null) continue;
          const x = indexToX(i);
          const y = valToY(v);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      drawSubLine(chart.indicators.macdLine, '#3B82F6');
      drawSubLine(chart.indicators.macdSignal, '#F59E0B');

      ctx.fillStyle = '#94A3B8';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText('MACD (12, 26, 9)', padLeft + 6, macdTop + 12);
    }

    // Time Axis Labels
    ctx.fillStyle = '#64748B';
    ctx.font = '10px "JetBrains Mono", monospace';
    const labelCount = 6;
    const stepBars = Math.max(1, Math.floor((endIdx - startIdx) / labelCount));
    for (let i = startIdx; i < endIdx; i += stepBars) {
      const c = chart.candles[i];
      if (!c) continue;
      const d = new Date(c.time * 1000);
      const txt =
        chart.timeframe === '1D'
          ? d.toLocaleDateString('en-US', { month: 'short', day: '2-digit' })
          : d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
      ctx.fillText(txt, indexToX(i) - 16, height - 8);
    }

    // Crosshair
    if (hoverPos && hoverPos.x >= padLeft && hoverPos.x <= padLeft + plotWidth) {
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(hoverPos.x, padTop);
      ctx.lineTo(hoverPos.x, height - 22);
      ctx.stroke();
      if (hoverPos.y >= padTop && hoverPos.y <= padTop + mainH) {
        ctx.beginPath();
        ctx.moveTo(padLeft, hoverPos.y);
        ctx.lineTo(padLeft + plotWidth, hoverPos.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
  }, [chart, canvasWidth, height, layoutMetrics, viewportBounds, coordHelpers, overlays, drawings, pendingPoint, hoverPos, masterAnalysis, openPositions]);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (tool === 'CURSOR') {
      setIsPanning(true);
      panStartRef.current = { x, startOffset: rightOffset };
      return;
    }

    const idx = coordHelpers.xToIndex(x);
    const price = coordHelpers.yToPrice(y);

    if (tool === 'HLINE') {
      const obj: DrawingObject = { id: `drw-${Date.now()}`, type: 'HLINE', p1: { index: idx, price } };
      setDrawingsBySymbol((prev) => ({ ...prev, [symbolKey]: [...(prev[symbolKey] ?? []), obj] }));
      return;
    }

    if (!pendingPoint) {
      setPendingPoint({ index: idx, price });
    } else {
      const obj: DrawingObject = {
        id: `drw-${Date.now()}`,
        type: tool,
        p1: pendingPoint,
        p2: { index: idx, price },
      };
      setDrawingsBySymbol((prev) => ({ ...prev, [symbolKey]: [...(prev[symbolKey] ?? []), obj] }));
      setPendingPoint(null);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setHoverPos({ x, y });

    if (isPanning && chart) {
      const deltaPx = x - panStartRef.current.x;
      const deltaBars = Math.round(deltaPx / Math.max(coordHelpers.stepX, 3));
      const maxOffset = Math.max(0, chart.candles.length - 25);
      setRightOffset(Math.max(0, Math.min(maxOffset, panStartRef.current.startOffset + deltaBars)));
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 10 : -10;
    setVisibleCount((prev) => Math.max(24, Math.min(150, prev + delta)));
  };

  const activeCandle = chart && hoveredIndex >= 0 ? chart.candles[hoveredIndex] : null;
  const dec = chart?.quote.decimals ?? 2;

  return (
    <div ref={containerRef} className="w-full relative select-none">
      {/* Live OHLCV Crosshair Readout Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 border-b border-slate-800/80 bg-[#0D131F] text-xs font-mono tabular-nums">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-400">
          {activeCandle ? (
            <>
              <span>
                O <strong className="text-slate-200">{formatPrice(activeCandle.open, dec)}</strong>
              </span>
              <span>
                H <strong className="text-emerald-400">{formatPrice(activeCandle.high, dec)}</strong>
              </span>
              <span>
                L <strong className="text-red-400">{formatPrice(activeCandle.low, dec)}</strong>
              </span>
              <span>
                C{' '}
                <strong className={activeCandle.close >= activeCandle.open ? 'text-emerald-400' : 'text-red-400'}>
                  {formatPrice(activeCandle.close, dec)}
                </strong>
              </span>
              <span>
                Vol <strong className="text-slate-300">{activeCandle.volume.toLocaleString()}</strong>
              </span>
              {overlays.ema20 && chart?.indicators.ema20[hoveredIndex] != null && (
                <span className="text-sky-400">EMA20 {formatPrice(chart.indicators.ema20[hoveredIndex], dec)}</span>
              )}
              {overlays.ema50 && chart?.indicators.ema50[hoveredIndex] != null && (
                <span className="text-amber-400">EMA50 {formatPrice(chart.indicators.ema50[hoveredIndex], dec)}</span>
              )}
              {overlays.vwap && chart?.indicators.vwap[hoveredIndex] != null && (
                <span className="text-slate-200">VWAP {formatPrice(chart.indicators.vwap[hoveredIndex], dec)}</span>
              )}
              {overlays.rsi && chart?.indicators.rsi14[hoveredIndex] != null && (
                <span className="text-sky-300">RSI {chart.indicators.rsi14[hoveredIndex]!.toFixed(1)}</span>
              )}
            </>
          ) : (
            <span>Loading validated candle telemetry...</span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {pendingPoint && (
            <span className="text-blue-400 mr-2 font-sans">Click second point to finish drawing</span>
          )}
          <button
            type="button"
            onClick={() => setVisibleCount((c) => Math.max(24, c - 15))}
            className="p-1.5 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition-colors"
            title="Zoom in"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setVisibleCount((c) => Math.min(150, c + 15))}
            className="p-1.5 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition-colors"
            title="Zoom out"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setVisibleCount(85);
              setRightOffset(0);
            }}
            className="p-1.5 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition-colors"
            title="Reset zoom"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          {drawings.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setDrawingsBySymbol((prev) => ({ ...prev, [symbolKey]: [] }));
                setPendingPoint(null);
              }}
              className="flex items-center gap-1 px-2 py-1 rounded bg-slate-800/80 hover:bg-red-500/20 text-slate-300 hover:text-red-300 transition-colors font-sans"
              title="Clear drawings"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear ({drawings.length})</span>
            </button>
          )}
        </div>
      </div>

      <canvas
        ref={canvasRef}
        style={{ width: canvasWidth, height }}
        className={`block ${tool === 'CURSOR' ? (isPanning ? 'cursor-grabbing' : 'cursor-crosshair') : 'cursor-cell'}`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={() => setIsPanning(false)}
        onMouseLeave={() => {
          setIsPanning(false);
          setHoverPos(null);
        }}
        onWheel={handleWheel}
      />
    </div>
  );
};
