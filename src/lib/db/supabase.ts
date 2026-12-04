// ─────────────────────────────────────────────────────────────
// Camada Supabase — opcional.
// Sem VITE_SUPABASE_URL/ANON_KEY a plataforma roda 100% local.
// Com as credenciais: autenticação e sincronização write-through
// (ledger append-only) para as tabelas com RLS.
// ─────────────────────────────────────────────────────────────
import type { AtlasDecision, AtlasState, Order, Snapshot, Tx } from '../types';

const URL = import.meta.env.VITE_SUPABASE_URL;
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(URL && ANON);

type SBClient = import('@supabase/supabase-js').SupabaseClient;

let client: SBClient | null = null;
let clientPromise: Promise<SBClient | null> | null = null;

async function getClient(): Promise<SBClient | null> {
  if (!isSupabaseConfigured) return null;
  if (client) return client;
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js').then(({ createClient }) => {
      client = createClient(URL as string, ANON as string);
      return client;
    });
  }
  return clientPromise;
}

/** Sincronização fire-and-forget: nunca quebra a operação local. */
export const sync = {
  localMode() {
    /* modo local: no-op explícito */
  },

  async pushTransaction(tx: Tx) {
    const sb = await getClient().catch(() => null);
    if (!sb) return;
    const { data } = await sb.auth.getUser();
    if (!data.user) return;
    await sb
      .from('transactions')
      .upsert(
        {
          id: tx.id,
          user_id: data.user.id,
          ref: tx.ref,
          ts: new Date(tx.ts).toISOString(),
          wallet_id: tx.wallet,
          asset: tx.asset,
          side: tx.side,
          type: tx.type,
          qty: tx.qty,
          price: tx.price,
          fee: tx.fee,
          total: tx.total,
          source: tx.source,
          order_id: tx.orderId ?? null,
          external_id: tx.externalId ?? null,
          note: tx.note ?? null,
        },
        { onConflict: 'id' },
      )
      .then(() => undefined, () => undefined);
  },

  async pushOrder(order: Order) {
    const sb = await getClient().catch(() => null);
    if (!sb) return;
    const { data } = await sb.auth.getUser();
    if (!data.user) return;
    await sb
      .from('orders')
      .upsert(
        {
          id: order.id,
          user_id: data.user.id,
          ref: order.ref,
          created_at: new Date(order.createdAt).toISOString(),
          updated_at: new Date(order.updatedAt).toISOString(),
          wallet_id: order.wallet,
          asset: order.asset,
          side: order.side,
          type: order.type,
          qty: order.qty,
          limit_price: order.limitPrice ?? null,
          stop_price: order.stopPrice ?? null,
          status: order.status,
          filled_qty: order.filledQty,
          filled_avg: order.filledAvg ?? null,
          source: order.source,
          reason: order.reason ?? null,
        },
        { onConflict: 'id' },
      )
      .then(() => undefined, () => undefined);
  },

  async pushDecisions(decisions: AtlasDecision[]) {
    const sb = await getClient().catch(() => null);
    if (!sb || decisions.length === 0) return;
    const { data } = await sb.auth.getUser();
    if (!data.user) return;
    await sb
      .from('atlas_decisions')
      .upsert(
        decisions.map((d) => ({
          id: d.id,
          user_id: data.user!.id,
          ts: new Date(d.ts).toISOString(),
          asset: d.asset,
          action: d.action,
          strategy: d.strategy,
          signal: d.signal,
          risk_level: d.riskLevel,
          status: d.status,
          reason: d.reason,
          price_at_decision: d.priceAtDecision,
          qty: d.qty ?? null,
          notional_usdt: d.notionalUsdt ?? null,
          order_ref: d.orderRef ?? null,
          metrics: d.metrics,
          idempotency_key: `${d.ts}:${d.asset}:${d.strategy}:${d.action}`,
        })),
        { onConflict: 'idempotency_key', ignoreDuplicates: true },
      )
      .then(() => undefined, () => undefined);
  },

  async pushSnapshot(snap: Snapshot) {
    const sb = await getClient().catch(() => null);
    if (!sb) return;
    const { data } = await sb.auth.getUser();
    if (!data.user) return;
    await sb
      .from('equity_snapshots')
      .upsert(
        {
          user_id: data.user.id,
          ts: new Date(snap.ts).toISOString(),
          equity: snap.equity,
          cash: snap.cash,
          invested: snap.invested,
        },
        { onConflict: 'user_id,ts' },
      )
      .then(() => undefined, () => undefined);
  },

  async pushAtlasState(atlas: AtlasState) {
    const sb = await getClient().catch(() => null);
    if (!sb) return;
    const { data } = await sb.auth.getUser();
    if (!data.user) return;
    await sb
      .from('atlas_state')
      .upsert(
        {
          user_id: data.user.id,
          enabled: atlas.enabled,
          wallet: atlas.wallet,
          capital_usdt: atlas.capitalUsdt,
          strategy: atlas.strategy,
          monitored: atlas.monitored,
          cycle_minutes: atlas.cycleMinutes,
          risk: atlas.risk,
          last_cycle_at: atlas.lastCycleAt ? new Date(atlas.lastCycleAt).toISOString() : null,
          next_cycle_at: atlas.nextCycleAt ? new Date(atlas.nextCycleAt).toISOString() : null,
          cycles_run: atlas.cyclesRun,
          realized_pnl: atlas.realizedPnl,
          last_summary: atlas.lastSummary,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' },
      )
      .then(() => undefined, () => undefined);
  },
};

export { getClient };