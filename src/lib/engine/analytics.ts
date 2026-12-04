// ─────────────────────────────────────────────────────────────
// Inteligência financeira — séries de patrimônio, drawdown,
// volatilidade, ROI e estatísticas a partir do ledger real
// e do histórico REAL de preços (closes diários da exchange).
// ─────────────────────────────────────────────────────────────
import type { Position, Snapshot, Tx } from '../types';
import { maxDrawdown, pctChange } from '../market/indicators';
import { round } from '../format';

export interface EquityPoint {
  ts: number; // início do dia (UTC)
  equity: number;
  cash: number;
  invested: number;
}

const DAY = 24 * 60 * 60_000;

export function startOfDayUTC(ts: number): number {
  return Math.floor(ts / DAY) * DAY;
}

/**
 * Reconstrói a série diária de patrimônio:
 * caixa decorre do ledger; o investido é valorado pelos closes
 * diários REAIS dos ativos no histórico da exchange.
 */
export function buildEquitySeries(
  txs: Tx[],
  seedCashTotal: number,
  closesByAsset: Map<string, { times: number[]; closes: number[] }>,
  now = Date.now(),
  positionsNow?: Position[],
  lastPrices?: Record<string, number>,
): EquityPoint[] {
  if (txs.length === 0) return [];
  const sorted = [...txs].sort((a, b) => a.ts - b.ts);
  const firstDay = startOfDayUTC(sorted[0].ts);
  const lastDay = startOfDayUTC(now);

  // quantidades e caixa acumulados por dia
  const qtyByDay = new Map<number, Map<string, number>>();
  const cashByDay = new Map<number, number>();
  let cash = seedCashTotal;
  let si = 0;
  for (let d = firstDay; d <= lastDay; d += DAY) {
    while (si < sorted.length && startOfDayUTC(sorted[si].ts) <= d) {
      const t = sorted[si];
      if (t.side === 'BUY') cash -= t.total + t.fee;
      else cash += t.total - t.fee;
      si++;
    }
    const q = new Map<string, number>();
    for (const t of sorted) {
      if (startOfDayUTC(t.ts) > d) break;
      q.set(t.asset, (q.get(t.asset) ?? 0) + (t.side === 'BUY' ? t.qty : -t.qty));
    }
    qtyByDay.set(d, q);
    cashByDay.set(d, cash);
  }

  const points: EquityPoint[] = [];
  for (let d = firstDay; d <= lastDay; d += DAY) {
    const q = qtyByDay.get(d)!;
    let invested = 0;
    let missing = false;
    for (const [asset, qty] of q) {
      if (qty <= 0) continue;
      const hist = closesByAsset.get(asset);
      let close: number | null = null;
      if (hist) {
        // último close disponível <= fim do dia
        for (let i = hist.times.length - 1; i >= 0; i--) {
          if (hist.times[i] < d + DAY) {
            close = hist.closes[i];
            break;
          }
        }
      }
      if (close == null) {
        // hoje: usa último preço ao vivo se disponível
        const live = lastPrices?.[asset];
        if (live != null && d === lastDay) close = live;
        else {
          missing = true;
          break;
        }
      }
      invested += qty * close;
    }
    if (missing) continue; // dia sem dados suficientes — não inventa valor
    points.push({
      ts: d,
      equity: round(cashByDay.get(d)! + invested),
      cash: round(cashByDay.get(d)!),
      invested: round(invested),
    });
  }

  void positionsNow;
  return points;
}

/** Mescla a série reconstruída com snapshots persistidos (mantém o mais recente). */
export function mergeSnapshots(series: EquityPoint[], snapshots: Snapshot[]): EquityPoint[] {
  const map = new Map<number, EquityPoint>();
  for (const p of series) map.set(startOfDayUTC(p.ts), p);
  for (const s of snapshots) {
    const d = startOfDayUTC(s.ts);
    const cur = map.get(d);
    if (!cur || s.ts >= cur.ts) {
      map.set(d, { ts: d, equity: s.equity, cash: s.cash, invested: s.invested });
    }
  }
  return [...map.values()].sort((a, b) => a.ts - b.ts);
}

export interface PerformanceStats {
  totalReturnPct: number | null;
  dailyReturnPct: number | null;
  weeklyReturnPct: number | null;
  monthlyReturnPct: number | null;
  maxDrawdownPct: number;
  volatility30dAnn: number | null; // % a.a.
  points: number;
  firstTs: number | null;
  lastTs: number | null;
}

export function performanceStats(series: EquityPoint[], now = Date.now()): PerformanceStats {
  if (series.length === 0)
    return {
      totalReturnPct: null,
      dailyReturnPct: null,
      weeklyReturnPct: null,
      monthlyReturnPct: null,
      maxDrawdownPct: 0,
      volatility30dAnn: null,
      points: 0,
      firstTs: null,
      lastTs: null,
    };
  const equities = series.map((p) => p.equity);
  const last = equities[equities.length - 1];
  const at = (daysAgo: number): number | null => {
    const target = now - daysAgo * DAY;
    let best: number | null = null;
    for (const p of series) {
      if (p.ts <= target) best = p.equity;
    }
    return best;
  };
  const dayAgo = at(1);
  const weekAgo = at(7);
  const monthAgo = at(30);

  // volatilidade anualizada dos retornos diários
  const rets: number[] = [];
  for (let i = 1; i < equities.length; i++) {
    if (equities[i - 1] > 0) rets.push(equities[i] / equities[i - 1] - 1);
  }
  const tail = rets.slice(-30);
  let vol: number | null = null;
  if (tail.length >= 8) {
    const m = tail.reduce((a, b) => a + b, 0) / tail.length;
    const v = tail.reduce((a, b) => a + (b - m) ** 2, 0) / (tail.length - 1);
    vol = Math.sqrt(v) * Math.sqrt(365) * 100;
  }

  return {
    totalReturnPct: pctChange(equities[0], last),
    dailyReturnPct: dayAgo != null ? pctChange(dayAgo, last) : null,
    weeklyReturnPct: weekAgo != null ? pctChange(weekAgo, last) : null,
    monthlyReturnPct: monthAgo != null ? pctChange(monthAgo, last) : null,
    maxDrawdownPct: maxDrawdown(equities),
    volatility30dAnn: vol,
    points: series.length,
    firstTs: series[0].ts,
    lastTs: series[series.length - 1].ts,
  };
}

export interface AssetPnl {
  asset: string;
  realized: number;
  unrealized: number;
  invested: number;
  value: number;
  weight: number;
  trades: number;
}

/** PnL realizado por ativo a partir das vendas do ledger. */
export function realizedByAsset(txs: Tx[], positions: Position[]): Map<string, number> {
  // realizado fica acumulado nas posições; vendas com qty 0 mantêm o registro
  const map = new Map<string, number>();
  for (const p of positions) {
    map.set(p.asset, (map.get(p.asset) ?? 0) + p.realizedPnl);
  }
  return map;
}

/** Taxa de acerto e profit factor sobre vendas (realizado por posição). */
export function tradeStats(positions: Position[], txs: Tx[]) {
  const sells = txs.filter((t) => t.side === 'SELL');
  const closed = positions.filter((p) => p.realizedPnl !== 0);
  const wins = closed.filter((p) => p.realizedPnl > 0).length;
  const losses = closed.filter((p) => p.realizedPnl < 0).length;
  const grossWin = closed.filter((p) => p.realizedPnl > 0).reduce((s, p) => s + p.realizedPnl, 0);
  const grossLoss = closed.filter((p) => p.realizedPnl < 0).reduce((s, p) => s + -p.realizedPnl, 0);
  return {
    sellCount: sells.length,
    closedPositions: closed.length,
    winRate: wins + losses > 0 ? (wins / (wins + losses)) * 100 : null,
    profitFactor: grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : null,
    totalFees: txs.reduce((s, t) => s + t.fee, 0),
  };
}