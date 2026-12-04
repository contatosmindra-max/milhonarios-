// ─────────────────────────────────────────────────────────────
// Motor de execução de ordens simuladas.
// Ordens abertas são avaliadas contra o PREÇO REAL de mercado
// (último negócio). Nada é executado sem correspondência real.
// ─────────────────────────────────────────────────────────────
import type { Order } from '../types';

export interface OrderFillDecision {
  shouldFill: boolean;
  fillPrice: number;
  trigger: string;
}

/**
 * Avalia se uma ordem OPEN deve executar dado o último preço.
 * - LIMIT BUY:  executa quando last <= limitPrice  (executa no limite)
 * - LIMIT SELL: executa quando last >= limitPrice  (executa no limite)
 * - STOP_LOSS (venda): executa quando last <= stopPrice
 * - TAKE_PROFIT (venda): executa quando last >= stopPrice
 */
export function evaluateOrder(order: Order, last: number): OrderFillDecision | null {
  if (order.status !== 'OPEN') return null;
  switch (order.type) {
    case 'LIMIT': {
      const px = order.limitPrice ?? 0;
      if (order.side === 'BUY' && last <= px)
        return { shouldFill: true, fillPrice: px, trigger: 'LIMIT' };
      if (order.side === 'SELL' && last >= px)
        return { shouldFill: true, fillPrice: px, trigger: 'LIMIT' };
      return null;
    }
    case 'STOP_LOSS': {
      const px = order.stopPrice ?? 0;
      if (order.side === 'SELL' && last <= px)
        return { shouldFill: true, fillPrice: px, trigger: 'STOP' };
      return null;
    }
    case 'TAKE_PROFIT': {
      const px = order.stopPrice ?? 0;
      if (order.side === 'SELL' && last >= px)
        return { shouldFill: true, fillPrice: px, trigger: 'TP' };
      return null;
    }
    default:
      return null; // MARKET executa imediatamente ao ser criada
  }
}

/** Preço de referência conservador para execução imediata (market). */
export function marketFillPrice(last: number, side: 'BUY' | 'SELL'): number {
  // sem spread simulado: usa último preço real; a taxa cobre o custo de execução
  return last;
}

/** Valida se a ordem é plausível antes do aceite. */
export function validateOrder(
  draft: { side: 'BUY' | 'SELL'; type: string; qty: number; limitPrice?: number; stopPrice?: number },
): string | null {
  if (!(draft.qty > 0)) return 'Quantidade deve ser maior que zero.';
  if (draft.type === 'LIMIT' && !(draft.limitPrice && draft.limitPrice > 0))
    return 'Preço limite inválido.';
  if ((draft.type === 'STOP_LOSS' || draft.type === 'TAKE_PROFIT') && !(draft.stopPrice && draft.stopPrice > 0))
    return 'Preço de disparo inválido.';
  return null;
}

/** Preço estimado de reserva/execução para exibição no painel. */
export function orderEstimate(
  type: string,
  qty: number,
  limitPrice?: number,
  stopPrice?: number,
  last?: number,
): { refPrice: number; total: number } | null {
  let refPrice: number | null = null;
  if (type === 'MARKET') refPrice = last ?? null;
  if (type === 'LIMIT') refPrice = limitPrice ?? null;
  if (type === 'STOP_LOSS' || type === 'TAKE_PROFIT') refPrice = stopPrice ?? null;
  if (refPrice == null || refPrice <= 0) return null;
  return { refPrice, total: refPrice * qty };
}