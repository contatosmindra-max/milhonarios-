// ─────────────────────────────────────────────────────────────
// ATLAS — ciclo de decisão.
// Planeja compras/vendas simuladas respeitando limites de risco.
// Puro o suficiente para rodar no navegador (modo local) e no
// Supabase Edge Function (modo produção) com a mesma lógica.
// ─────────────────────────────────────────────────────────────
import type {
  AtlasDecision,
  AtlasState,
  Kline,
  MarketTicker,
  Position,
  Tx,
  WalletId,
} from '../types';
import { evaluateStrategy } from './strategies';
import { round, uuid } from '../format';

export interface AtlasFillPlan {
  wallet: WalletId;
  asset: string;
  side: 'BUY' | 'SELL';
  qty: number;
  price: number;
  feeRate?: number; // usa a taxa global da simulação quando ausente
}

export interface AtlasCyclePlan {
  decisions: AtlasDecision[];
  fills: AtlasFillPlan[];
  summary: string;
  nextCycleAt: number;
  now: number;
}

const DAY = 86_400_000;

/** Última compra DCA do ATLAS em um ativo (para intervalo de 7 dias). */
function lastAtlasBuy(txs: Tx[], asset: string, wallet: WalletId): number | null {
  let ts: number | null = null;
  for (const t of txs) {
    if (t.source === 'ATLAS' && t.side === 'BUY' && t.asset === asset && t.wallet === wallet) {
      if (ts == null || t.ts > ts) ts = t.ts;
    }
  }
  return ts;
}

/** Posições ATLAS currently abertas (qty > 0) no ativo. */
function atlasOpenPositions(txs: Tx[], positions: Position[], asset: string, wallet: WalletId): number {
  return positions.filter((p) => p.wallet === wallet && p.asset === asset && p.qty > 0).length;
}

/** Perda realizada pelo ATLAS no dia corrente (UTC). */
function atlasRealizedToday(txs: Tx[], positions: Position[], wallet: WalletId, now: number): number {
  const dayStart = Math.floor(now / DAY) * DAY;
  // aproximação honesta: vendas ATLAS do dia, realizadas = preço − custo médio
  let pnl = 0;
  const costByAsset = new Map<string, number>();
  for (const p of positions) if (p.wallet === wallet) costByAsset.set(p.asset, p.avgCost);
  for (const t of txs) {
    if (t.source !== 'ATLAS' || t.side !== 'SELL' || t.wallet !== wallet || t.ts < dayStart) continue;
    const cost = costByAsset.get(t.asset) ?? t.price;
    pnl += (t.price - cost) * t.qty - t.fee;
  }
  return pnl;
}

export function planAtlasCycle(input: {
  atlas: AtlasState;
  positions: Position[];
  txs: Tx[];
  quotes: Record<string, MarketTicker>;
  klinesByAsset: Record<string, Kline[]>;
  feeRate: number;
  now?: number;
}): AtlasCyclePlan {
  const now = input.now ?? Date.now();
  const { atlas } = input;
  const decisions: AtlasDecision[] = [];
  const fills: AtlasFillPlan[] = [];

  const openAtlasCount = input.positions.filter(
    (p) => p.wallet === atlas.wallet && p.qty > 0 && wasBoughtByAtlas(input.txs, p.asset, atlas.wallet),
  ).length;

  const dailyLoss = atlasRealizedToday(input.txs, input.positions, atlas.wallet, now);
  const lossLimit = -(atlas.capitalUsdt * atlas.risk.dailyLossLimitPct) / 100;
  const riskBlocked = dailyLoss <= lossLimit;

  let evaluated = 0;
  let buys = 0;
  let sells = 0;

  for (const asset of atlas.monitored) {
    const ticker = input.quotes[asset];
    const klines = input.klinesByAsset[asset];
    if (!ticker || !klines || klines.length < 60) {
      decisions.push(mkDecision({
        ts: now, asset, action: 'HOLD', strategy: atlas.strategy, signal: 'NEUTRAL',
        riskLevel: 'MEDIUM', status: 'SKIPPED',
        reason: 'Dados de mercado insuficientes ou indisponíveis neste ciclo. Decisão suspensa — nenhum preço é inventado.',
        priceAtDecision: ticker?.last ?? 0,
        metrics: { motivo: 'sem dados' },
      }));
      continue;
    }
    evaluated++;
    const hasPos = atlasOpenPositions(input.txs, input.positions, asset, atlas.wallet) > 0;
    const lastDca = atlas.strategy === 'DCA' ? lastAtlasBuy(input.txs, asset, atlas.wallet) : null;
    const ev = evaluateStrategy(atlas.strategy, klines, hasPos, lastDca);
    if (!ev) continue;

    if (ev.action === 'HOLD') continue; // HOLD não polui o log; resumo cobre o ciclo

    if (riskBlocked) {
      decisions.push(mkDecision({
        ts: now, asset, action: ev.action, strategy: atlas.strategy, signal: ev.signal,
        riskLevel: 'HIGH', status: 'RISK_BLOCK',
        reason: `Circuit breaker diário acionado: perda realizada no dia (${round(dailyLoss)} USDT) atingiu o limite de −${atlas.risk.dailyLossLimitPct}% do capital. Operação bloqueada.`,
        priceAtDecision: ticker.last,
        metrics: ev.metrics,
      }));
      continue;
    }

    if (ev.action === 'BUY') {
      if (hasPos) continue;
      if (openAtlasCount + buys >= atlas.risk.maxOpenPositions) {
        decisions.push(mkDecision({
          ts: now, asset, action: 'BUY', strategy: atlas.strategy, signal: ev.signal,
          riskLevel: 'HIGH', status: 'SKIPPED',
          reason: `Limite de ${atlas.risk.maxOpenPositions} posições ATLAS simultâneas atingido. Entrada não executada.`,
          priceAtDecision: ticker.last,
          metrics: ev.metrics,
        }));
        continue;
      }
      const notional = Math.min(
        (atlas.capitalUsdt * atlas.risk.positionPct) / 100,
        atlas.risk.maxOrderUsdt,
      );
      const qty = round(notional / ticker.last, 8);
      buys++;
      fills.push({
        wallet: atlas.wallet, asset, side: 'BUY', qty, price: ticker.last, feeRate: input.feeRate,
      });
      decisions.push(mkDecision({
        ts: now, asset, action: 'BUY', strategy: atlas.strategy, signal: ev.signal,
        riskLevel: riskLevelFromAtr(klines), status: 'EXECUTED',
        reason: ev.reason,
        priceAtDecision: ticker.last,
        qty, notionalUsdt: round(qty * ticker.last),
        metrics: { ...ev.metrics, tamanhoOrdem: round(notional) + ' USDT' },
      }));
      continue;
    }

    if (ev.action === 'SELL') {
      const pos = input.positions.find(
        (p) => p.wallet === atlas.wallet && p.asset === asset && p.qty > 0,
      );
      if (!pos) continue;
      sells++;
      fills.push({
        wallet: atlas.wallet, asset, side: 'SELL', qty: pos.qty, price: ticker.last, feeRate: input.feeRate,
      });
      decisions.push(mkDecision({
        ts: now, asset, action: 'SELL', strategy: atlas.strategy, signal: ev.signal,
        riskLevel: riskLevelFromAtr(klines), status: 'EXECUTED',
        reason: ev.reason,
        priceAtDecision: ticker.last,
        qty: pos.qty, notionalUsdt: round(pos.qty * ticker.last),
        metrics: ev.metrics,
      }));
    }
  }

  const summary =
    evaluated === 0
      ? 'Ciclo concluído sem dados de mercado disponíveis.'
      : `${evaluated} ativos avaliados · ${buys} compra(s) · ${sells} venda(s) executada(s).`;

  return {
    decisions,
    fills,
    summary,
    nextCycleAt: now + atlas.cycleMinutes * 60_000,
    now,
  };
}

function wasBoughtByAtlas(txs: Tx[], asset: string, wallet: WalletId): boolean {
  return txs.some((t) => t.source === 'ATLAS' && t.asset === asset && t.wallet === wallet);
}

function riskLevelFromAtr(klines: Kline[]): 'LOW' | 'MEDIUM' | 'HIGH' {
  const closes = klines.map((k) => k.close);
  const last = closes[closes.length - 1];
  // ATR simplificado pela variação média diária recente
  const window = klines.slice(-15);
  let sum = 0;
  for (let i = 1; i < window.length; i++) {
    const k = window[i];
    const pc = window[i - 1].close;
    sum += Math.max(k.high - k.low, Math.abs(k.high - pc), Math.abs(k.low - pc));
  }
  const atrAvg = sum / Math.max(1, window.length - 1);
  const pct = (atrAvg / last) * 100;
  if (pct < 2.5) return 'LOW';
  if (pct < 6) return 'MEDIUM';
  return 'HIGH';
}

function mkDecision(d: Omit<AtlasDecision, 'id'>): AtlasDecision {
  return { ...d, id: uuid() };
}