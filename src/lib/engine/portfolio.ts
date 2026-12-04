// ─────────────────────────────────────────────────────────────
// Motor de carteira — cálculos financeiros verdadeiros.
// A fonte única da verdade é o ledger de transações (txs);
// posições e saldos são derivados e validados contra ele.
// ─────────────────────────────────────────────────────────────
import type { Position, Tx, WalletId } from '../types';
import { round } from '../format';

export function posKey(wallet: WalletId, asset: string): string {
  return `${wallet}:${asset}`;
}

/** Deriva posições a partir do ledger completo (usado no bootstrap e na auditoria). */
export function derivePositions(txs: Tx[]): Position[] {
  const map = new Map<string, Position>();
  const sorted = [...txs].sort((a, b) => a.ts - b.ts);
  for (const tx of sorted) {
    const key = posKey(tx.wallet, tx.asset);
    let p = map.get(key);
    if (!p) {
      p = {
        wallet: tx.wallet,
        asset: tx.asset,
        qty: 0,
        avgCost: 0,
        realizedPnl: 0,
        openedAt: tx.ts,
        updatedAt: tx.ts,
      };
      map.set(key, p);
    }
    if (tx.side === 'BUY') {
      const newQty = p.qty + tx.qty;
      // custo inclui a taxa de compra (conservador)
      p.avgCost = newQty > 0 ? round((p.avgCost * p.qty + tx.total + tx.fee) / newQty) : 0;
      p.qty = round(newQty);
    } else {
      const realized = (tx.price - p.avgCost) * tx.qty - tx.fee;
      p.realizedPnl = round(p.realizedPnl + realized);
      p.qty = round(p.qty - tx.qty);
    }
    p.updatedAt = tx.ts;
    if (p.qty <= 0) p.qty = 0;
  }
  return [...map.values()].filter((p) => p.qty > 0 || p.realizedPnl !== 0);
}

export interface FillInput {
  wallet: WalletId;
  asset: string;
  side: 'BUY' | 'SELL';
  qty: number;
  price: number;
  feeRate: number;
}

export interface FillResult {
  tx: Omit<Tx, 'id' | 'ref'>;
  fee: number;
  total: number;
  cashDelta: number; // efeito no saldo da carteira
  positionDelta: { qty: number; avgCost: number; realizedPnl: number };
}

/** Calcula os efeitos contábeis de uma execução (não muta nada). */
export function computeFill(input: FillInput): FillResult {
  const { wallet, asset, side, qty, price, feeRate } = input;
  const total = round(qty * price);
  const fee = round(total * feeRate);
  if (side === 'BUY') {
    return {
      tx: {
        ts: Date.now(),
        wallet,
        asset,
        side,
        type: 'MARKET',
        qty,
        price,
        fee,
        total,
        source: 'MANUAL',
      },
      fee,
      total,
      cashDelta: -(total + fee),
      positionDelta: { qty, avgCost: price, realizedPnl: 0 },
    };
  }
  return {
    tx: {
      ts: Date.now(),
      wallet,
      asset,
      side,
      type: 'MARKET',
      qty,
      price,
      fee,
      total,
      source: 'MANUAL',
    },
    fee,
    total,
    cashDelta: total - fee,
    positionDelta: { qty: -qty, avgCost: price, realizedPnl: 0 },
  };
}

/** Valor de mercado de uma posição dado o último preço. */
export function positionValue(p: Position, last: number): number {
  return round(p.qty * last);
}

/** PnL não realizado de uma posição. */
export function positionUnrealized(p: Position, last: number): number {
  return round((last - p.avgCost) * p.qty);
}

export function positionUnrealizedPct(p: Position, last: number): number | null {
  if (p.avgCost === 0) return null;
  return ((last - p.avgCost) / p.avgCost) * 100;
}

/** Saldos reservados por ordens abertas (cash p/ compras, qty p/ vendas). */
export function reservations(
  orders: { wallet: WalletId; asset: string; side: 'BUY' | 'SELL'; type: string; qty: number; limitPrice?: number; status: string }[],
  wallet: WalletId,
  asset?: string,
): { reservedCash: number; reservedQty: Record<string, number> } {
  let reservedCash = 0;
  const reservedQty: Record<string, number> = {};
  for (const o of orders) {
    if (o.status !== 'OPEN') continue;
    if (o.wallet !== wallet) continue;
    if (asset && o.asset !== asset) continue;
    if (o.type === 'LIMIT' && o.side === 'BUY') {
      reservedCash += o.qty * (o.limitPrice ?? 0) * 1.002;
    } else if (o.side === 'SELL') {
      reservedQty[o.asset] = (reservedQty[o.asset] ?? 0) + o.qty;
    }
  }
  return { reservedCash, reservedQty };
}

/** Valor total investido (a custo) das posições. */
export function investedAtCost(positions: Position[], wallet?: WalletId): number {
  return round(
    positions
      .filter((p) => p.qty > 0 && (!wallet || p.wallet === wallet))
      .reduce((s, p) => s + p.avgCost * p.qty, 0),
  );
}

