// ─────────────────────────────────────────────────────────────
// Gráficos financeiros — TradingView Lightweight Charts.
// Todo gráfico representa dados reais/simulados da carteira ou
// da exchange. Nenhuma curva decorativa.
// ─────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ColorType,
  CrosshairMode,
  createChart,
  type IChartApi,
  type IPriceScaleApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import clsx from 'clsx';
import type { Kline } from '../lib/types';
import type { EquityPoint } from '../lib/engine/analytics';
import { fmtDateUTC, fmtDateTimeUTC, fmtPrice, fmtUsd } from '../lib/format';

// Tokens do terminal
const C = {
  text: '#616D7C',
  grid: '#141A21',
  border: '#1C232D',
  up: '#2FA36C',
  upBright: '#3EC587',
  down: '#C74E4E',
  downBright: '#E06060',
  steel: '#8CA3C0',
  crosshair: '#3D4653',
};

const FONT_MONO = "'JetBrains Mono', ui-monospace, monospace";

function baseOptions(height: number | string) {
  return {
    height,
    autoSize: typeof height === 'string',
    layout: {
      background: { type: ColorType.Solid, color: 'transparent' },
      textColor: C.text,
      fontFamily: FONT_MONO,
      fontSize: 10,
    },
    grid: {
      vertLines: { color: C.grid },
      horzLines: { color: C.grid },
    },
    rightPriceScale: {
      borderColor: C.border,
      scaleMargins: { top: 0.08, bottom: 0.08 },
    },
    timeScale: {
      borderColor: C.border,
      timeVisible: true,
      secondsVisible: false,
      rightOffset: 4,
    },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: { color: C.crosshair, width: 1 as const, style: 2, labelBackgroundColor: '#232C37' },
      horzLine: { color: C.crosshair, width: 1 as const, style: 2, labelBackgroundColor: '#232C37' },
    },
    handleScroll: { mouseWheel: true, pressedMouseMove: true },
    handleScale: { mouseWheel: true, pinch: true },
  };
}

// ── CandleChart ──────────────────────────────────────────────
interface LegendRow {
  o: number; h: number; l: number; c: number; v: number; time: number;
}

export function CandleChart({
  klines,
  height = 340,
  showVolume = true,
  className,
}: {
  klines: Kline[];
  height?: number | string;
  showVolume?: boolean;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ReturnType<IChartApi['addCandlestickSeries']> | null>(null);
  const volRef = useRef<ReturnType<IChartApi['addHistogramSeries']> | null>(null);
  const volScaleRef = useRef<IPriceScaleApi | null>(null);
  const [legend, setLegend] = useState<LegendRow | null>(null);

  useEffect(() => {
    if (!wrapRef.current) return;
    const chart = createChart(wrapRef.current, {
      ...baseOptions(height),
      width: wrapRef.current.clientWidth,
    } as never);
    chartRef.current = chart;
    const ro = new ResizeObserver(() => {
      const rect = wrapRef.current?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0)
        chart.applyOptions({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
    });
    ro.observe(wrapRef.current);

    const series = chart.addCandlestickSeries({
      upColor: C.up,
      downColor: C.down,
      borderUpColor: C.upBright,
      borderDownColor: C.downBright,
      wickUpColor: C.up,
      wickDownColor: C.down,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      priceLineColor: C.steel,
    });
    seriesRef.current = series;

    if (showVolume) {
      const vol = chart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceScaleId: 'vol',
        color: 'rgba(94,113,137,0.4)',
      });
      vol.priceScale().applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      });
      volRef.current = vol;
      volScaleRef.current = vol.priceScale();
    }

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData) {
        setLegend(null);
        return;
      }
      const candle = param.seriesData.get(series) as
        | { open: number; high: number; low: number; close: number }
        | undefined;
      const v = volRef.current
        ? (param.seriesData.get(volRef.current) as { value: number } | undefined)
        : undefined;
      if (!candle) {
        setLegend(null);
        return;
      }
      setLegend({
        o: candle.open,
        h: candle.high,
        l: candle.low,
        c: candle.close,
        v: v?.value ?? 0,
        time: param.time as number,
      });
    });

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      volRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const series = seriesRef.current;
    const vol = volRef.current;
    if (!series || klines.length === 0) return;
    const isDailyish = klines.length > 1 && klines[1].time - klines[0].time >= 86_400_000;
    series.setData(
      klines.map((k) => ({
        time: (Math.floor(k.time / 1000) as UTCTimestamp),
        open: k.open,
        high: k.high,
        low: k.low,
        close: k.close,
      })),
    );
    if (vol) {
      vol.setData(
        klines.map((k) => ({
          time: (Math.floor(k.time / 1000) as UTCTimestamp),
          value: k.volume,
          color: k.close >= k.open ? 'rgba(47,163,108,0.35)' : 'rgba(199,78,78,0.35)',
        })),
      );
    }
    chartRef.current?.timeScale().fitContent();
    void isDailyish;
  }, [klines]);

  const last = klines[klines.length - 1];
  const show = legend ?? (last ? { o: last.open, h: last.high, l: last.low, c: last.close, v: last.volume, time: last.time } : null);

  return (
    <div className={clsx('relative w-full', className)} style={{ height: typeof height === 'number' ? height : undefined }}>
      <div ref={wrapRef} className="w-full h-full" />
      {show && (
        <div className="absolute top-1.5 left-2 z-10 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] num pointer-events-none">
          <span className="text-ink-low">{legend ? fmtDateTimeUTC(show.time) : 'ÚLT'}</span>
          <span className="text-ink-low">
            A <span className={show.c >= show.o ? 'text-pos-bright' : 'text-neg-bright'}>{fmtPrice(show.o)}</span>
          </span>
          <span className="text-ink-low">
            M <span className="text-ink-mid">{fmtPrice(show.h)}</span>
          </span>
          <span className="text-ink-low">
            m <span className="text-ink-mid">{fmtPrice(show.l)}</span>
          </span>
          <span className="text-ink-low">
            F <span className={show.c >= show.o ? 'text-pos-bright' : 'text-neg-bright'}>{fmtPrice(show.c)}</span>
          </span>
          <span className="text-ink-low">
            V <span className="text-ink-mid">{(show.v / 1e6).toFixed(2)}M</span>
          </span>
        </div>
      )}
    </div>
  );
}

// ── EquityChart (área de patrimônio) ─────────────────────────
export function EquityChart({
  points,
  height = 260,
  className,
}: {
  points: EquityPoint[];
  height?: number | string;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ReturnType<IChartApi['addAreaSeries']> | null>(null);
  const [legend, setLegend] = useState<{ time: number; equity: number; cash: number; invested: number } | null>(null);

  useEffect(() => {
    if (!wrapRef.current) return;
    const chart = createChart(wrapRef.current, {
      ...baseOptions(height),
      width: wrapRef.current.clientWidth,
      rightPriceScale: { borderColor: C.border, scaleMargins: { top: 0.12, bottom: 0.06 } },
    } as never);
    chartRef.current = chart;
    const ro = new ResizeObserver(() => {
      const rect = wrapRef.current?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0)
        chart.applyOptions({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
    });
    ro.observe(wrapRef.current);
    const series = chart.addAreaSeries({
      lineColor: C.steel,
      topColor: 'rgba(140,163,192,0.22)',
      bottomColor: 'rgba(140,163,192,0.01)',
      lineWidth: 2 as never,
      priceLineVisible: false,
      lastValueVisible: true,
      priceFormat: { type: 'custom', formatter: (v: number) => fmtUsd(v, 0), minMove: 0.01 },
    });
    seriesRef.current = series;
    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData) {
        setLegend(null);
        return;
      }
      const v = param.seriesData.get(series) as { value: number } | undefined;
      if (!v) return;
      const t = param.time as number;
      setLegend({ time: t, equity: v.value, cash: NaN, invested: NaN });
    });
    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    if (points.length === 0) {
      series.setData([]);
      return;
    }
    series.setData(
      points.map((p) => ({ time: (Math.floor(p.ts / 1000) as UTCTimestamp), value: p.equity })),
    );
    chartRef.current?.timeScale().fitContent();
  }, [points]);

  const lastPt = points[points.length - 1];
  const show = legend ?? (lastPt ? { time: lastPt.ts, equity: lastPt.equity } : null);

  return (
    <div className={clsx('relative w-full', className)} style={{ height: typeof height === 'number' ? height : undefined }}>
      <div ref={wrapRef} className="w-full h-full" />
      {show && (
        <div className="absolute top-1.5 left-2 z-10 flex items-center gap-3 text-[10px] num pointer-events-none">
          <span className="text-ink-low">{legend ? fmtDateUTC(show.time) : fmtDateUTC(show.time) + ' · ATUAL'}</span>
          <span className="text-ink-hi font-medium">{fmtUsd(show.equity)}</span>
        </div>
      )}
    </div>
  );
}

// ── ReturnsBars (barras de desempenho diário) ────────────────
export function ReturnsBars({
  points,
  height = 140,
  className,
}: {
  points: { ts: number; pct: number }[];
  height?: number;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    if (!wrapRef.current) return;
    const chart = createChart(wrapRef.current, {
      ...baseOptions(height),
      width: wrapRef.current.clientWidth,
      rightPriceScale: { borderColor: C.border, scaleMargins: { top: 0.15, bottom: 0.05 } },
      timeScale: { borderColor: C.border, timeVisible: false },
    } as never);
    chartRef.current = chart;
    const ro = new ResizeObserver(() => {
      const rect = wrapRef.current?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0)
        chart.applyOptions({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
    });
    ro.observe(wrapRef.current);
    const vol = chart.addHistogramSeries({ priceFormat: { type: 'percent' } });
    vol.setData(
      points.map((p) => ({
        time: (Math.floor(p.ts / 1000) as UTCTimestamp),
        value: p.pct,
        color: p.pct >= 0 ? 'rgba(47,163,108,0.55)' : 'rgba(199,78,78,0.55)',
      })),
    );
    chart.timeScale().fitContent();
    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points]);

  return <div ref={wrapRef} className={clsx('w-full', className)} style={{ height }} />;
}

// ── DrawdownChart (área subaquática) ─────────────────────────
export function DrawdownChart({
  points,
  height = 120,
  className,
}: {
  points: { ts: number; dd: number }[];
  height?: number;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    if (!wrapRef.current) return;
    const chart = createChart(wrapRef.current, {
      ...baseOptions(height),
      width: wrapRef.current.clientWidth,
      rightPriceScale: { borderColor: C.border, scaleMargins: { top: 0.1, bottom: 0.05 } },
      timeScale: { borderColor: C.border, timeVisible: false },
    } as never);
    chartRef.current = chart;
    const ro = new ResizeObserver(() => {
      const rect = wrapRef.current?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0)
        chart.applyOptions({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
    });
    ro.observe(wrapRef.current);
    const area = chart.addAreaSeries({
      lineColor: C.down,
      topColor: 'rgba(199,78,78,0.02)',
      bottomColor: 'rgba(199,78,78,0.25)',
      lineWidth: 1 as never,
      invertFilledArea: true,
      priceFormat: { type: 'custom', formatter: (v: number) => `${v.toFixed(1)}%`, minMove: 0.01 },
    });
    area.setData(points.map((p) => ({ time: (Math.floor(p.ts / 1000) as UTCTimestamp), value: p.dd })));
    chart.timeScale().fitContent();
    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points]);

  return <div ref={wrapRef} className={clsx('w-full', className)} style={{ height }} />;
}

// ── Sparkline (SVG, série real) ──────────────────────────────
export function Sparkline({
  closes,
  width = 72,
  height = 22,
  className,
}: {
  closes: number[];
  width?: number;
  height?: number;
  className?: string;
}) {
  const path = useMemo(() => {
    if (closes.length < 2) return null;
    const min = Math.min(...closes);
    const max = Math.max(...closes);
    const span = max - min || 1;
    const step = width / (closes.length - 1);
    return closes
      .map((c, i) => {
        const x = i * step;
        const y = height - 2 - ((c - min) / span) * (height - 4);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [closes, width, height]);

  if (!path) return <div style={{ width, height }} className="inline-block" />;
  const up = closes[closes.length - 1] >= closes[0];
  return (
    <svg width={width} height={height} className={clsx('inline-block shrink-0', className)} aria-hidden>
      <path d={path} fill="none" stroke={up ? C.upBright : C.downBright} strokeWidth="1.2" />
    </svg>
  );
}

// ── AllocationBar (distribuição da carteira) ─────────────────
export function AllocationBar({
  segments,
  height = 8,
  className,
}: {
  segments: { label: string; pct: number; color: string }[];
  height?: number;
  className?: string;
}) {
  const total = segments.reduce((s, x) => s + x.pct, 0) || 1;
  return (
    <div className={clsx('w-full flex overflow-hidden rounded-[1px] border border-line bg-panel-deep', className)} style={{ height }}>
      {segments.map((s, i) => (
        <div
          key={i}
          title={`${s.label} · ${s.pct.toFixed(1)}%`}
          style={{ width: `${(s.pct / total) * 100}%`, background: s.color }}
          className="h-full"
        />
      ))}
    </div>
  );
}

/** Paleta estável para segmentos de alocação (tons metálicos, sem neon). */
export const ALLOC_COLORS = [
  '#5E7189', '#3EC587', '#8CA3C0', '#2FA36C', '#616D7C',
  '#D9A62E', '#4A5A70', '#7C9A83', '#9AA4B2', '#C74E4E',
];

export function allocColor(i: number): string {
  return ALLOC_COLORS[i % ALLOC_COLORS.length];
}