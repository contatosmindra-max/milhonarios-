// ─────────────────────────────────────────────────────────────
// Store central — estado persistido da simulação.
// Ledger append-only: posições e saldos derivam das transações.
// Persistência local (localStorage) por padrão; sincronização
// write-through com Supabase quando configurado.
// ─────────────────────────────────────────────────────────────
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  AccountInfo,
  AtlasDecision,
  AtlasState,
  ImportBatch,
  ImportRow,
  Kline,
  Order,
  OrderType,
  Position,
  Side,
  Snapshot,
  Tx,
  WalletId,
} from './types';
import { WALLETS } from './types';
import { orderRef, round, txRef, uuid } from './format';
import { computeFill } from './engine/portfolio';
import { evaluateOrder, marketFillPrice, validateOrder } from './engine/orders';
import { DEFAULT_ASSETS, fetchKlines, fetchTickers } from './market/provider';
import { planAtlasCycle, type AtlasFillPlan } from './atlas/engine';
import { sync as supabaseSync } from './db/supabase';

const DAY = 86_400_000;

export const FEE_RATE = Number(import.meta.env.VITE_SIM_FEE_RATE ?? '0.001') || 0.001;

export const SEED_CASH: Record<WalletId, number> = {
  LONG_TERM: 40_000,
  TRADING: 30_000,
  CRYPTO_RESERVE: 15_000,
  EXPERIMENTAL: 7_500,
  PASSIVE_INCOME: 7_500,
};

export const SEED_TOTAL_USDT = Object.values(SEED_CASH).reduce((a, b) => a + b, 0);

interface SeedPlanItem {
  asset: string;
  wallet: WalletId;
  usdt: number;
  lookbackDays: number;
}

const SEED_PLAN: SeedPlanItem[] = [
  { asset: 'BTC', wallet: 'LONG_TERM', usdt: 22_000, lookbackDays: 90 },
  { asset: 'ETH', wallet: 'LONG_TERM', usdt: 10_000, lookbackDays: 75 },
  { asset: 'BTC', wallet: 'TRADING', usdt: 6_000, lookbackDays: 45 },
  { asset: 'ETH', wallet: 'TRADING', usdt: 5_000, lookbackDays: 60 },
  { asset: 'SOL', wallet: 'TRADING', usdt: 6_000, lookbackDays: 30 },
  { asset: 'LINK', wallet: 'CRYPTO_RESERVE', usdt: 3_000, lookbackDays: 50 },
  { asset: 'XRP', wallet: 'CRYPTO_RESERVE', usdt: 2_500, lookbackDays: 40 },
  { asset: 'DOGE', wallet: 'EXPERIMENTAL', usdt: 1_500, lookbackDays: 25 },
  { asset: 'ADA', wallet: 'PASSIVE_INCOME', usdt: 2_000, lookbackDays: 35 },
];

export interface PlaceOrderInput {
  wallet: WalletId;
  asset: string;
  side: Side;
  type: OrderType;
  qty: number;
  limitPrice?: number;
  stopPrice?: number;
  lastPrice?: number; // necessário para MARKET
  source?: Tx['source'];
  reason?: string;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  order?: Order;
  tx?: Tx;
}

export interface FillEvent {
  tx: Tx;
  order?: Order;
}

interface StoreState {
  account: AccountInfo | null;
  seeded: boolean;
  seedDegraded: boolean;
  booting: boolean;
  wallets: Record<WalletId, number>;
  positions: Position[];
  txs: Tx[];
  orders: Order[];
  atlas: AtlasState;
  decisions: AtlasDecision[];
  snapshots: Snapshot[];
  imports: ImportBatch[];
  atlasRunning: boolean;

  createLocalAccount: () => AccountInfo;
  attachSupabaseAccount: (userId: string, email: string) => AccountInfo;
  bootstrap: () => Promise<void>;
  resetSimulation: () => void;

  placeOrder: (input: PlaceOrderInput) => ActionResult;
  cancelOrder: (id: string) => void;
  tickOrders: (prices: Record<string, number>) => FillEvent[];

  updateAtlas: (patch: Partial<AtlasState>) => void;
  runAtlasCycle: () => Promise<{ decisions: number; fills: number; summary: string } | null>;

  recordSnapshot: (equity: number, cash: number, invested: number) => void;
  recordSnapshotEquityNow: (prices?: Record<string, number>) => void;

  importRows: (rows: ImportRow[], filename: string) => { ok: number; batch: ImportBatch };

  exportBackup: () => string;
  restoreBackup: (json: string) => boolean;
}

function emptyWallets(): Record<WalletId, number> {
  return Object.fromEntries(WALLETS.map((w) => [w.id, 0])) as Record<WalletId, number>;
}

export function defaultAtlas(): AtlasState {
  return {
    enabled: false,
    wallet: 'TRADING',
    capitalUsdt: 10_000,
    strategy: 'MOMENTUM',
    monitored: [...DEFAULT_ASSETS],
    cycleMinutes: Number(import.meta.env.VITE_ATLAS_CYCLE_MINUTES ?? '15') || 15,
    risk: { maxOrderUsdt: 2_500, maxOpenPositions: 3, dailyLossLimitPct: 2, positionPct: 10 },
    lastCycleAt: null,
    nextCycleAt: null,
    cyclesRun: 0,
    realizedPnl: 0,
    lastSummary: null,
  };
}

interface ApplyPlan extends AtlasFillPlan {
  type: OrderType;
  source: Tx['source'];
  orderId?: string;
  note?: string;
  ts?: number;
  externalId?: string;
}

/** Aplica um fill ao estado (mutação interna das coleções). */
function applyFill(
  state: { wallets: Record<WalletId, number>; positions: Position[]; txs: Tx[] },
  plan: ApplyPlan,
): { tx: Tx } | { error: string } {
  const total = round(plan.qty * plan.price);
  const fee = round(total * FEE_RATE);
  const ts = plan.ts ?? Date.now();

  if (plan.side === 'BUY') {
    const cost = total + fee;
    if (state.wallets[plan.wallet] < cost - 1e-9) {
      return { error: 'Saldo disponível insuficiente.' };
    }
    state.wallets[plan.wallet] = round(state.wallets[plan.wallet] - cost);
  } else {
    state.wallets[plan.wallet] = round(state.wallets[plan.wallet] + total - fee);
  }

  let pos = state.positions.find((p) => p.wallet === plan.wallet && p.asset === plan.asset);
  if (!pos) {
    pos = {
      wallet: plan.wallet,
      asset: plan.asset,
      qty: 0,
      avgCost: 0,
      realizedPnl: 0,
      openedAt: ts,
      updatedAt: ts,
    };
    state.positions.push(pos);
  }
  if (plan.side === 'BUY') {
    const newQty = pos.qty + plan.qty;
    pos.avgCost = newQty > 0 ? round((pos.avgCost * pos.qty + total + fee) / newQty) : 0;
    pos.qty = round(newQty);
  } else {
    if (pos.qty < plan.qty - 1e-12) return { error: 'Quantidade em posição insuficiente.' };
    pos.realizedPnl = round(pos.realizedPnl + (plan.price - pos.avgCost) * plan.qty - fee);
    pos.qty = round(pos.qty - plan.qty);
    if (pos.qty <= 0) pos.qty = 0;
  }
  pos.updatedAt = ts;

  const tx: Tx = {
    id: uuid(),
    ref: txRef(),
    ts,
    wallet: plan.wallet,
    asset: plan.asset,
    side: plan.side,
    type: plan.type,
    qty: round(plan.qty),
    price: plan.price,
    fee,
    total,
    source: plan.source,
    orderId: plan.orderId,
    externalId: plan.externalId,
    note: plan.note,
  };
  state.txs.push(tx);
  return { tx };
}

export const useStore = create<StoreState>()(
  persist(
    (set, get) => ({
      account: null,
      seeded: false,
      seedDegraded: false,
      booting: false,
      wallets: emptyWallets(),
      positions: [],
      txs: [],
      orders: [],
      atlas: defaultAtlas(),
      decisions: [],
      snapshots: [],
      imports: [],
      atlasRunning: false,

      createLocalAccount: () => {
        const acc: AccountInfo = {
          id: `WT-${uuid().slice(0, 6).toUpperCase()}`,
          createdAt: Date.now(),
          mode: 'LOCAL',
        };
        set({ account: acc });
        return acc;
      },

      attachSupabaseAccount: (userId, email) => {
        const acc: AccountInfo = {
          id: `WT-${email.replace(/[^A-Z0-9]/gi, '').slice(0, 3).toUpperCase()}${uuid().slice(0, 4).toUpperCase()}`,
          createdAt: Date.now(),
          mode: 'SUPABASE',
          supabaseUserId: userId,
        };
        set({ account: acc });
        return acc;
      },

      bootstrap: async () => {
        const s = get();
        if (!s.account || s.booting) return;
        if (s.seeded) {
          get().recordSnapshotEquityNow();
          return;
        }
        set({ booting: true });
        try {
          // Capital inicial semeado com PREÇOS HISTÓRICOS REAIS da exchange.
          // Sem conexão: inicia apenas em USDT (estado degradado explícito).
          const wallets = emptyWallets();
          for (const w of WALLETS) wallets[w.id] = SEED_CASH[w.id];

          const assets = [...new Set(SEED_PLAN.map((p) => p.asset))];
          const results = await Promise.allSettled(assets.map((a) => fetchKlines(a, '1d', 250)));
          const priceAt = new Map<string, { price: number; ts: number }>();
          results.forEach((r, i) => {
            if (r.status === 'fulfilled' && r.value.klines.length > 10) {
              const item = SEED_PLAN.find((p) => p.asset === assets[i])!;
              const kl = r.value.klines;
              const target = Math.max(0, kl.length - 1 - item.lookbackDays);
              const candle = kl[Math.min(target, kl.length - 2)] ?? kl[0];
              priceAt.set(assets[i], { price: candle.close, ts: candle.time });
            }
          });

          let degraded = false;
          const txs: Tx[] = [];
          const positions: Position[] = [];
          const plan = [...SEED_PLAN].sort((a, b) => {
            const pa = priceAt.get(a.asset)?.ts ?? 0;
            const pb = priceAt.get(b.asset)?.ts ?? 0;
            return pa - pb;
          });
          for (const item of plan) {
            const seed = priceAt.get(item.asset);
            if (!seed) {
              degraded = true;
              continue;
            }
            const qty = round(item.usdt / seed.price, 8);
            const applied = applyFill(
              { wallets, positions, txs },
              {
                wallet: item.wallet,
                asset: item.asset,
                side: 'BUY',
                qty,
                price: seed.price,
                type: 'MARKET',
                source: 'SEED',
                ts: seed.ts + 12 * 60 * 60_000,
                note: 'Capital inicial da simulação (preço histórico real)',
              },
            );
            if ('error' in applied) degraded = true;
          }

          set({
            wallets,
            positions,
            txs: txs.sort((a, b) => a.ts - b.ts),
            seeded: true,
            seedDegraded: degraded,
            booting: false,
          });

          // snapshot inicial com últimos closes reais conhecidos
          const lastPrices: Record<string, number> = {};
          for (const [asset, v] of priceAt) lastPrices[asset] = v.price;
          get().recordSnapshotEquityNow(lastPrices);
        } catch {
          set({ booting: false, seedDegraded: true });
        }
      },

      resetSimulation: () => {
        set({
          wallets: emptyWallets(),
          positions: [],
          txs: [],
          orders: [],
          atlas: defaultAtlas(),
          decisions: [],
          snapshots: [],
          imports: [],
          seeded: false,
          seedDegraded: false,
        });
        void get().bootstrap();
      },

      placeOrder: (input) => {
        const s = get();
        const err = validateOrder({
          side: input.side,
          type: input.type,
          qty: input.qty,
          limitPrice: input.limitPrice,
          stopPrice: input.stopPrice,
        });
        if (err) return { ok: false, error: err };

        const draft: Order = {
          id: uuid(),
          ref: orderRef(),
          createdAt: Date.now(),
          updatedAt: Date.now(),
          wallet: input.wallet,
          asset: input.asset,
          side: input.side,
          type: input.type,
          qty: round(input.qty),
          limitPrice: input.limitPrice,
          stopPrice: input.stopPrice,
          status: 'OPEN',
          filledQty: 0,
          source: input.source ?? 'MANUAL',
          reason: input.reason,
        };

        if (input.type === 'MARKET') {
          if (input.lastPrice == null || input.lastPrice <= 0)
            return { ok: false, error: 'Preço de mercado indisponível — ordem não executada.' };
          const price = marketFillPrice(input.lastPrice, input.side);
          const wallets = { ...s.wallets };
          const positions = s.positions.map((p) => ({ ...p }));
          const txs = [...s.txs];
          const applied = applyFill(
            { wallets, positions, txs },
            {
              wallet: input.wallet,
              asset: input.asset,
              side: input.side,
              qty: input.qty,
              price,
              type: 'MARKET',
              source: input.source ?? 'MANUAL',
            },
          );
          if ('error' in applied) return { ok: false, error: applied.error };
          draft.status = 'FILLED';
          draft.filledQty = draft.qty;
          draft.filledAvg = price;
          draft.updatedAt = Date.now();
          set({ wallets, positions, txs, orders: [draft, ...s.orders] });
          supabaseSync.pushTransaction(applied.tx);
          supabaseSync.pushOrder(draft);
          return { ok: true, order: draft, tx: applied.tx };
        }

        set({ orders: [draft, ...s.orders] });
        supabaseSync.pushOrder(draft);
        return { ok: true, order: draft };
      },

      cancelOrder: (id) => {
        const s = get();
        const orders = s.orders.map((o) =>
          o.id === id && o.status === 'OPEN'
            ? { ...o, status: 'CANCELED' as const, updatedAt: Date.now() }
            : o,
        );
        set({ orders });
        const changed = orders.find((o) => o.id === id);
        if (changed) supabaseSync.pushOrder(changed);
      },

      tickOrders: (prices) => {
        const s = get();
        const open = s.orders.filter((o) => o.status === 'OPEN');
        if (open.length === 0) return [];
        const events: FillEvent[] = [];
        let wallets = s.wallets;
        let positions = s.positions;
        let txs = s.txs;
        let mutated = false;
        const orders = s.orders.map((o) => ({ ...o }));

        for (const order of orders) {
          if (order.status !== 'OPEN') continue;
          const last = prices[order.asset];
          if (last == null || last <= 0) continue;
          const decision = evaluateOrder(order, last);
          if (!decision || !decision.shouldFill) continue;
          if (!mutated) {
            wallets = { ...wallets };
            positions = positions.map((p) => ({ ...p }));
            txs = [...txs];
            mutated = true;
          }
          const applied = applyFill(
            { wallets, positions, txs },
            {
              wallet: order.wallet,
              asset: order.asset,
              side: order.side,
              qty: order.qty,
              price: decision.fillPrice,
              type: order.type,
              source: order.source,
              orderId: order.id,
              note: `Execução ${decision.trigger}`,
            },
          );
          if ('error' in applied) {
            order.status = 'REJECTED';
            order.reason = applied.error;
            order.updatedAt = Date.now();
            supabaseSync.pushOrder(order);
            continue;
          }
          order.status = 'FILLED';
          order.filledQty = order.qty;
          order.filledAvg = decision.fillPrice;
          order.updatedAt = Date.now();
          events.push({ tx: applied.tx, order: { ...order } });
          supabaseSync.pushTransaction(applied.tx);
          supabaseSync.pushOrder(order);
        }
        if (mutated) set({ wallets, positions, txs, orders });
        return events;
      },

      updateAtlas: (patch) => {
        const s = get();
        const next = { ...s.atlas, ...patch };
        set({ atlas: next });
        supabaseSync.pushAtlasState(next);
      },

      runAtlasCycle: async () => {
        const s = get();
        if (s.atlasRunning) return null;
        set({ atlasRunning: true });
        try {
          const now = Date.now();
          const quotesList = await fetchTickers(s.atlas.monitored);
          const quotes: Record<string, (typeof quotesList)[number]> = {};
          for (const q of quotesList) quotes[q.asset] = q;
          const klineResults = await Promise.allSettled(
            s.atlas.monitored.map((a) => fetchKlines(a, '1d', 250)),
          );
          const klinesByAsset: Record<string, Kline[]> = {};
          klineResults.forEach((r, i) => {
            if (r.status === 'fulfilled' && r.value.klines.length > 0)
              klinesByAsset[s.atlas.monitored[i]] = r.value.klines;
          });

          const plan = planAtlasCycle({
            atlas: s.atlas,
            positions: s.positions,
            txs: s.txs,
            quotes,
            klinesByAsset,
            feeRate: FEE_RATE,
            now,
          });

          const wallets = { ...s.wallets };
          const positions = s.positions.map((p) => ({ ...p }));
          const txs = [...s.txs];
          let executed = 0;
          let realizedDelta = 0;

          for (const fill of plan.fills) {
            const before = positions.find((p) => p.wallet === fill.wallet && p.asset === fill.asset);
            const realizedBefore = before?.realizedPnl ?? 0;
            const applied = applyFill(
              { wallets, positions, txs },
              { ...fill, type: 'MARKET', source: 'ATLAS', ts: now, note: `ATLAS · ${s.atlas.strategy}` },
            );
            if ('error' in applied) continue;
            executed++;
            if (fill.side === 'SELL') {
              const after = positions.find((p) => p.wallet === fill.wallet && p.asset === fill.asset);
              realizedDelta += (after?.realizedPnl ?? realizedBefore) - realizedBefore;
            }
            supabaseSync.pushTransaction(applied.tx);
          }

          const decisions = [...plan.decisions].reverse();
          const atlas: AtlasState = {
            ...s.atlas,
            lastCycleAt: now,
            nextCycleAt: plan.nextCycleAt,
            cyclesRun: s.atlas.cyclesRun + 1,
            realizedPnl: round(s.atlas.realizedPnl + realizedDelta),
            lastSummary: plan.summary,
          };
          set({
            wallets,
            positions,
            txs,
            atlas,
            decisions: [...decisions, ...s.decisions].slice(0, 500),
          });
          supabaseSync.pushDecisions(plan.decisions);
          supabaseSync.pushAtlasState(atlas);
          return { decisions: plan.decisions.length, fills: executed, summary: plan.summary };
        } finally {
          set({ atlasRunning: false });
        }
      },

      recordSnapshot: (equity, cash, invested) => {
        const s = get();
        const today = Math.floor(Date.now() / DAY) * DAY;
        const snapshots = s.snapshots.filter((sn) => Math.floor(sn.ts / DAY) * DAY !== today);
        snapshots.push({ ts: Date.now(), equity: round(equity), cash: round(cash), invested: round(invested) });
        snapshots.sort((a, b) => a.ts - b.ts);
        const snap: Snapshot = { ts: Date.now(), equity: round(equity), cash: round(cash), invested: round(invested) };
        set({ snapshots: snapshots.slice(-400) });
        supabaseSync.pushSnapshot(snap);
      },

      recordSnapshotEquityNow: (prices) => {
        const s = get();
        let invested = 0;
        for (const p of s.positions) {
          const last = prices?.[p.asset];
          invested += p.qty > 0 && last != null ? p.qty * last : p.avgCost * p.qty;
        }
        const cash = Object.values(s.wallets).reduce((a, b) => a + b, 0);
        get().recordSnapshot(cash + invested, cash, invested);
      },

      importRows: (rows, filename) => {
        const s = get();
        const wallets = { ...s.wallets };
        const positions = s.positions.map((p) => ({ ...p }));
        const txs = [...s.txs];
        const imported: Tx[] = [];
        let ok = 0;
        for (const row of rows) {
          if (row.status !== 'OK') continue;
          const ts = new Date(row.date).getTime();
          const applied = applyFill(
            { wallets, positions, txs },
            {
              wallet: row.wallet,
              asset: row.asset,
              side: row.side,
              qty: row.qty,
              price: row.price,
              type: 'MARKET',
              source: 'IMPORT',
              ts,
              externalId: row.externalId,
              note: row.note ?? `Importado · ${filename}`,
            },
          );
          if ('error' in applied) {
            row.status = 'ERROR';
            row.errors.push(applied.error);
            continue;
          }
          imported.push(applied.tx);
          ok++;
        }
        txs.sort((a, b) => a.ts - b.ts);
        const batch: ImportBatch = {
          id: uuid(),
          ts: Date.now(),
          filename,
          format: 'WEALTH_IMPORT_V1',
          rowsOk: ok,
          rowsRejected: rows.filter((r) => r.status !== 'OK').length,
          rowsDuplicate: rows.filter((r) => r.status === 'DUPLICATE').length,
          status: ok > 0 ? 'IMPORTED' : 'REJECTED',
        };
        set({ wallets, positions, txs, imports: [batch, ...s.imports] });
        for (const tx of imported) supabaseSync.pushTransaction(tx);
        return { ok, batch };
      },

      exportBackup: () => {
        const s = get();
        return JSON.stringify(
          {
            app: 'WEALTH_TERMINAL',
            version: 1,
            exportedAt: new Date().toISOString(),
            account: s.account,
            wallets: s.wallets,
            positions: s.positions,
            txs: s.txs,
            orders: s.orders,
            atlas: s.atlas,
            decisions: s.decisions,
            snapshots: s.snapshots,
            imports: s.imports,
          },
          null,
          2,
        );
      },

      restoreBackup: (json) => {
        try {
          const data = JSON.parse(json);
          if (data.app !== 'WEALTH_TERMINAL') return false;
          set({
            account: data.account ?? get().account,
            wallets: data.wallets ?? emptyWallets(),
            positions: data.positions ?? [],
            txs: data.txs ?? [],
            orders: data.orders ?? [],
            atlas: data.atlas ?? defaultAtlas(),
            decisions: data.decisions ?? [],
            snapshots: data.snapshots ?? [],
            imports: data.imports ?? [],
            seeded: true,
          });
          return true;
        } catch {
          return false;
        }
      },
    }),
    {
      name: 'wt:state:v1',
      version: 1,
      // Migração conservadora: mantém o estado persistido como está.
      // Quando o esquema mudar, incrementar `version` e migrar aqui.
      migrate: (persisted) => persisted as StoreState,
      partialize: (s) => ({
        account: s.account,
        seeded: s.seeded,
        seedDegraded: s.seedDegraded,
        wallets: s.wallets,
        positions: s.positions,
        txs: s.txs,
        orders: s.orders,
        atlas: s.atlas,
        decisions: s.decisions,
        snapshots: s.snapshots,
        imports: s.imports,
      }),
    },
  ),
);

/** Equity atual dado preços ao vivo (helper para hooks/páginas). */
export function currentEquity(prices: Record<string, number>): {
  cash: number;
  invested: number;
  equity: number;
} {
  const s = useStore.getState();
  let invested = 0;
  for (const p of s.positions) {
    const last = prices[p.asset];
    invested += p.qty > 0 && last != null ? p.qty * last : p.avgCost * p.qty;
  }
  const cash = Object.values(s.wallets).reduce((a, b) => a + b, 0);
  return { cash: round(cash), invested: round(invested), equity: round(cash + invested) };
}

/** Preços conhecidos mais recentes no ledger (fallback honesto, rotulado na UI). */
export function knownPrices(): Record<string, number> {
  const s = useStore.getState();
  const prices: Record<string, number> = {};
  const sorted = [...s.txs].sort((a, b) => b.ts - a.ts);
  for (const t of sorted) if (!(t.asset in prices)) prices[t.asset] = t.price;
  return prices;
}