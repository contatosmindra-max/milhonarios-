// ─────────────────────────────────────────────────────────────
// Indicadores técnicos — funções puras sobre dados reais de mercado.
// Usados na página do ativo, nas estratégias do ATLAS e na análise.
// ─────────────────────────────────────────────────────────────
import type { Kline } from '../types';

export function sma(values: number[], period: number): number | null {
  if (values.length < period || period <= 0) return null;
  let s = 0;
  for (let i = values.length - period; i < values.length; i++) s += values[i];
  return s / period;
}

export function smaSeries(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  let s = 0;
  for (let i = 0; i < values.length; i++) {
    s += values[i];
    if (i >= period) s -= values[i - period];
    if (i >= period - 1) out[i] = s / period;
  }
  return out;
}

export function ema(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const k = 2 / (period + 1);
  let e = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < values.length; i++) e = values[i] * k + e * (1 - k);
  return e;
}

export function emaSeries(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let e = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = e;
  for (let i = period; i < values.length; i++) {
    e = values[i] * k + e * (1 - k);
    out[i] = e;
  }
  return out;
}

/** RSI de Wilder (14 padrão). */
export function rsi(closes: number[], period = 14): number | null {
  if (closes.length < period + 1) return null;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period;
  }
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

/** Rate of Change em %. */
export function roc(closes: number[], period: number): number | null {
  if (closes.length <= period) return null;
  const prev = closes[closes.length - 1 - period];
  if (prev === 0) return null;
  return ((closes[closes.length - 1] - prev) / prev) * 100;
}

/** ATR (Average True Range) de Wilder. */
export function atr(klines: Kline[], period = 14): number | null {
  if (klines.length < period + 1) return null;
  const trs: number[] = [];
  for (let i = 1; i < klines.length; i++) {
    const k = klines[i];
    const prevClose = klines[i - 1].close;
    trs.push(Math.max(k.high - k.low, Math.abs(k.high - prevClose), Math.abs(k.low - prevClose)));
  }
  let a = trs.slice(0, period).reduce((x, y) => x + y, 0) / period;
  for (let i = period; i < trs.length; i++) a = (a * (period - 1) + trs[i]) / period;
  return a;
}

export function stdev(values: number[]): number | null {
  if (values.length < 2) return null;
  const m = values.reduce((a, b) => a + b, 0) / values.length;
  const v = values.reduce((a, b) => a + (b - m) ** 2, 0) / (values.length - 1);
  return Math.sqrt(v);
}

/** Volatilidade anualizada a partir de retornos diários (log). */
export function annualizedVol(closes: number[], lookback = 30): number | null {
  const cs = closes.slice(-(lookback + 1));
  if (cs.length < 8) return null;
  const rets: number[] = [];
  for (let i = 1; i < cs.length; i++) {
    if (cs[i - 1] > 0) rets.push(Math.log(cs[i] / cs[i - 1]));
  }
  const s = stdev(rets);
  if (s == null) return null;
  return s * Math.sqrt(365) * 100; // % a.a.
}

/** Canal de Donchian: máximo/mínimo das últimas N barras (exclui a atual). */
export function donchian(klines: Kline[], period = 20): { high: number; low: number } | null {
  if (klines.length < period + 1) return null;
  const window = klines.slice(-(period + 1), -1);
  return {
    high: Math.max(...window.map((k) => k.high)),
    low: Math.min(...window.map((k) => k.low)),
  };
}

/** Máximo drawdown de uma série de valores (% — retorna número negativo ou 0). */
export function maxDrawdown(values: number[]): number {
  let peak = -Infinity;
  let mdd = 0;
  for (const v of values) {
    if (v > peak) peak = v;
    if (peak > 0) {
      const dd = (v - peak) / peak;
      if (dd < mdd) mdd = dd;
    }
  }
  return mdd * 100;
}

/** Série de drawdown (% sobre o pico) para o gráfico subaquático. */
export function drawdownSeries(values: number[]): number[] {
  let peak = -Infinity;
  return values.map((v) => {
    if (v > peak) peak = v;
    return peak > 0 ? ((v - peak) / peak) * 100 : 0;
  });
}

export function pctChange(from: number, to: number): number | null {
  if (!isFinite(from) || from === 0) return null;
  return ((to - from) / from) * 100;
}