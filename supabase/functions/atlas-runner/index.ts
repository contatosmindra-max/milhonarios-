// ═════════════════════════════════════════════════════════════
// Edge Function: atlas-runner
// Executa ciclos do ATLAS para TODOS os usuários habilitados,
// mesmo com o navegador fechado (disparada por pg_cron).
//
// Dados de mercado: API pública da Binance (fallback CoinGecko
// para cotação). Nenhum preço é inventado — sem dados, o ciclo
// registra SKIPPED e não executa.
//
// Deploy:  supabase functions deploy atlas-runner --no-verify-jwt
// Secret:  nenhuma obrigatória além das padrão (SUPABASE_URL e
//          SUPABASE_SERVICE_ROLE_KEY são injetadas automaticamente).
// ═════════════════════════════════════════════════════════════
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const BINANCE = 'https://api.binance.com';
const FEE_RATE = 0.001;
const DAY = 86_400_000;

type Row = Record<string, unknown>;

const supabase = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  { auth: { persistSession: false } },
);

async function binanceJSON<T>(path: string): Promise<T> {
  const res = await fetch(`${BINANCE}${path}`);
  if (!res.ok) throw new Error(`binance HTTP ${res.status}`);
  return (await res.json()) as T;
}

interface Ticker { asset: string; last: number }
interface Kline { time: number; open: number; high: number; low: number; close: number }

async function fetchTickers(assets: string[]): Promise<Record<string, Ticker>> {
  const symbols = assets.map((a) => `${a}USDT`);
  const q = encodeURIComponent(JSON.stringify(symbols));
  const rows = await binanceJSON<{ symbol: string; lastPrice: string }[]>(`/api/v3/ticker/24hr?symbols=${q}`);
  const out: Record<string, Ticker> = {};
  for (const r of rows) out[r.symbol.replace(/USDT$/, '')] = { asset: r.symbol.replace(/USDT$/, ''), last: parseFloat(r.lastPrice) };
  return out;
}

async function fetchDailyKlines(asset: string): Promise<Kline[]> {
  const rows = await binanceJSON<unknown[][]>(`/api/v3/klines?symbol=${asset}USDT&interval=1d&limit=250`);
  return rows.map((r) => ({
    time: r[0] as number,
    open: parseFloat(r[1] as string),
    high: parseFloat(r[2] as string),
    low: parseFloat(r[3] as string),
    close: parseFloat(r[4] as string),
  }));
}

// ── Indicadores (mesma lógica do cliente) ─────────────────────
function ema(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const k = 2 / (period + 1);
  let e = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < values.length; i++) e = values[i] * k + e * (1 - k);
  return e;
}
function rsi(closes: number[], period = 14): number | null {
  if (closes.length < period + 1) return null;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d; else loss -= d;
  }
  let ag = gain / period, al = loss / period;
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    ag = (ag * (period - 1) + Math.max(d, 0)) / period;
    al = (al * (period - 1) + Math.max(-d, 0)) / period;
  }
  if (al === 0) return 100;
  return 100 - 100 / (1 + ag / al);
}
function roc(closes: number[], period: number): number | null {
  if (closes.length <= period) return null;
  const prev = closes[closes.length - 1 - period];
  return prev === 0 ? null : ((closes[closes.length - 1] - prev) / prev) * 100;
}
function donchian(ks: Kline[], period = 20) {
  if (ks.length < period + 1) return null;
  const w = ks.slice(-(period + 1), -1);
  return { high: Math.max(...w.map((k) => k.high)), low: Math.min(...w.map((k) => k.low)) };
}
function atrPct(ks: Kline[]): number {
  const w = ks.slice(-15);
  let sum = 0;
  for (let i = 1; i < w.length; i++) {
    const k = w[i], pc = w[i - 1].close;
    sum += Math.max(k.high - k.low, Math.abs(k.high - pc), Math.abs(k.low - pc));
  }
  const last = ks[ks.length - 1].close;
  return ((sum / Math.max(1, w.length - 1)) / last) * 100;
}
const f2 = (n: number | null) => (n == null ? '—' : n.toFixed(2));

type Action = 'BUY' | 'SELL' | 'HOLD';
interface Eval { action: Action; signal: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL'; reason: string; metrics: Row }

function evaluate(strategy: string, ks: Kline[], hasPos: boolean, lastDca: number | null, now: number): Eval | null {
  if (ks.length < 60) return null;
  const closes = ks.map((k) => k.close);
  const last = closes[closes.length - 1];
  switch (strategy) {
    case 'MOMENTUM': {
      const e10 = ema(closes, 10), e30 = ema(closes, 30), r10 = roc(closes, 10);
      if (e10 == null || e30 == null || r10 == null) return null;
      const score = ((e10 - e30) / e30) * 100 + r10;
      const metrics = { EMA10: f2(e10), EMA30: f2(e30), ROC10: f2(r10) + '%', score: f2(score) };
      if (score > 4 && !hasPos)
        return { action: 'BUY', signal: 'POSITIVE', reason: `Momentum positivo: EMA10 ${f2(e10)} > EMA30 ${f2(e30)}, ROC10 +${f2(r10)}% (score ${f2(score)}).`, metrics };
      if (score < -4 && hasPos)
        return { action: 'SELL', signal: 'NEGATIVE', reason: `Momentum negativo: score ${f2(score)} < −4. Encerrando posição.`, metrics };
      return { action: 'HOLD', signal: 'NEUTRAL', reason: `Momentum neutro (${f2(score)}).`, metrics };
    }
    case 'TREND_FOLLOWING': {
      const e20 = ema(closes, 20), e50 = ema(closes, 50);
      if (e20 == null || e50 == null) return null;
      const up = e20 > e50;
      const metrics = { EMA20: f2(e20), EMA50: f2(e50) };
      if (up && !hasPos) return { action: 'BUY', signal: 'POSITIVE', reason: `EMA20 ${f2(e20)} acima da EMA50 ${f2(e50)} — tendência de alta.`, metrics };
      if (!up && hasPos) return { action: 'SELL', signal: 'NEGATIVE', reason: `EMA20 ${f2(e20)} abaixo da EMA50 ${f2(e50)} — tendência revertida.`, metrics };
      return { action: 'HOLD', signal: up ? 'POSITIVE' : 'NEGATIVE', reason: 'Tendência mantida.', metrics };
    }
    case 'MEAN_REVERSION': {
      const r = rsi(closes, 14);
      if (r == null) return null;
      const metrics = { RSI14: f2(r) };
      if (r < 30 && !hasPos) return { action: 'BUY', signal: 'POSITIVE', reason: `RSI14 ${f2(r)} em sobrevenda (<30).`, metrics };
      if (r > 70 && hasPos) return { action: 'SELL', signal: 'NEGATIVE', reason: `RSI14 ${f2(r)} em sobrecompra (>70).`, metrics };
      return { action: 'HOLD', signal: 'NEUTRAL', reason: `RSI14 neutro (${f2(r)}).`, metrics };
    }
    case 'DCA': {
      const days = lastDca ? (now - lastDca) / DAY : Infinity;
      if (days >= 7 && !hasPos)
        return { action: 'BUY', signal: 'NEUTRAL', reason: `DCA programado (última compra há ${lastDca ? f2(days) : '—'} dias).`, metrics: {} };
      return { action: 'HOLD', signal: 'NEUTRAL', reason: 'DCA aguardando janela.', metrics: {} };
    }
    case 'BREAKOUT': {
      const ch = donchian(ks, 20);
      if (!ch) return null;
      if (last > ch.high && !hasPos)
        return { action: 'BUY', signal: 'POSITIVE', reason: `Rompimento da máxima de 20 dias (${f2(ch.high)}); fechamento ${f2(last)}.`, metrics: {} };
      if (last < ch.low && hasPos)
        return { action: 'SELL', signal: 'NEGATIVE', reason: `Perda da mínima de 20 dias (${f2(ch.low)}); fechamento ${f2(last)}.`, metrics: {} };
      return { action: 'HOLD', signal: 'NEUTRAL', reason: 'Dentro do canal de Donchian.', metrics: {} };
    }
    default:
      return null;
  }
}

Deno.serve(async (req) => {
  try {
    const now = Date.now();
    const { data: states, error } = await supabase
      .from('atlas_state')
      .select('*')
      .eq('enabled', true);
    if (error) throw error;
    if (!states || states.length === 0) {
      return Response.json({ ok: true, users: 0, message: 'nenhum ATLAS habilitado' });
    }

    let processed = 0;
    const results: unknown[] = [];

    for (const st of states as Row[]) {
      const userId = st.user_id as string;
      const strategy = st.strategy as string;
      const monitored = (st.monitored as string[]) ?? [];
      const wallet = (st.wallet as string) ?? 'TRADING';
      const risk = (st.risk ?? {}) as Row;
      const capital = Number(st.capital_usdt ?? 10000);
      const cycleMinutes = Number(st.cycle_minutes ?? 15);
      const lastCycle = st.last_cycle_at ? new Date(st.last_cycle_at as string).getTime() : 0;

      // respeita o intervalo configurado (proteção contra disparo duplo do cron)
      if (now - lastCycle < Math.min(cycleMinutes, 15) * 60_000 * 0.9) {
        results.push({ userId, skipped: 'intervalo não atingido' });
        continue;
      }

      // dados de mercado REAIS
      let quotes: Record<string, Ticker> = {};
      try {
        quotes = await fetchTickers(monitored);
      } catch {
        // Binance indisponível: tenta CoinGecko apenas para cotação
        try {
          const ids: Record<string, string> = { BTC: 'bitcoin', ETH: 'ethereum', SOL: 'solana', BNB: 'binancecoin', XRP: 'ripple', ADA: 'cardano', DOGE: 'dogecoin', AVAX: 'avalanche-2', LINK: 'chainlink', LTC: 'litecoin' };
          const known = monitored.filter((a) => ids[a]);
          if (known.length) {
            const url = `https://api.coingecko.com/api/v3/simple/price?ids=${known.map((a) => ids[a]).join(',')}&vs_currencies=usd`;
            const cg = (await (await fetch(url)).json()) as Record<string, { usd: number }>;
            for (const a of known) {
              const id = ids[a];
              if (cg[id]?.usd) quotes[a] = { asset: a, last: cg[id].usd };
            }
          }
        } catch { /* sem dados — decisões SKIPPED */ }
      }

      const klinesByAsset: Record<string, Kline[]> = {};
      await Promise.all(
        monitored.map(async (a) => {
          try {
            klinesByAsset[a] = await fetchDailyKlines(a);
          } catch { /* ativo sem histórico */ }
        }),
      );

      // estado local da conta
      const { data: txRows } = await supabase
        .from('transactions')
        .select('asset, side, qty, price, fee, total, ts, source, wallet_id')
        .eq('user_id', userId)
        .eq('wallet_id', wallet);
      const txs = (txRows ?? []) as Row[];

      const { data: posRows } = await supabase
        .from('positions')
        .select('asset, qty, avg_cost, realized_pnl')
        .eq('user_id', userId)
        .eq('wallet_id', wallet);
      const positions = (posRows ?? []) as Row[];

      const { data: walletRow } = await supabase
        .from('wallets')
        .select('cash')
        .eq('user_id', userId)
        .eq('wallet_id', wallet)
        .maybeSingle();
      let cash = Number((walletRow as Row | null)?.cash ?? 0);

      // circuit breaker diário
      const dayStart = Math.floor(now / DAY) * DAY;
      let realizedToday = 0;
      for (const t of txs) {
        if (t.source !== 'ATLAS' || t.side !== 'SELL') continue;
        if (new Date(t.ts as string).getTime() < dayStart) continue;
        const pos = positions.find((p) => p.asset === t.asset);
        const cost = Number(pos?.avg_cost ?? t.price);
        realizedToday += (Number(t.price) - cost) * Number(t.qty) - Number(t.fee);
      }
      const lossLimit = -(capital * Number(risk.dailyLossLimitPct ?? 2)) / 100;
      const riskBlocked = realizedToday <= lossLimit;

      const openCount = positions.filter((p) => Number(p.qty) > 0 && txs.some((t) => t.source === 'ATLAS' && t.asset === p.asset)).length;
      let buys = 0;
      const decisions: Row[] = [];
      let realizedDelta = 0;

      for (const asset of monitored) {
        const q = quotes[asset];
        const ks = klinesByAsset[asset];
        if (!q || !ks || ks.length < 60) {
          decisions.push({
            id: crypto.randomUUID(), user_id: userId, ts: new Date(now).toISOString(),
            asset, action: 'HOLD', strategy, signal: 'NEUTRAL', risk_level: 'MEDIUM', status: 'SKIPPED',
            reason: 'Dados de mercado insuficientes ou indisponíveis neste ciclo. Nenhum preço é inventado.',
            price_at_decision: q?.last ?? 0, metrics: { motivo: 'sem dados' },
            idempotency_key: `${now}:${asset}:SKIPPED`,
          });
          continue;
        }
        const hasPos = Number(positions.find((p) => p.asset === asset)?.qty ?? 0) > 0;
        const lastDcaRow = txs
          .filter((t) => t.source === 'ATLAS' && t.side === 'BUY' && t.asset === asset)
          .sort((a, b) => new Date(b.ts as string).getTime() - new Date(a.ts as string).getTime())[0];
        const lastDca = lastDcaRow ? new Date(lastDcaRow.ts as string).getTime() : null;
        const ev = evaluate(strategy, ks, hasPos, lastDca, now);
        if (!ev || ev.action === 'HOLD') continue;

        const rp = atrPct(ks);
        const riskLevel = rp < 2.5 ? 'LOW' : rp < 6 ? 'MEDIUM' : 'HIGH';

        if (riskBlocked) {
          decisions.push({
            id: crypto.randomUUID(), user_id: userId, ts: new Date(now).toISOString(),
            asset, action: ev.action, strategy, signal: ev.signal, risk_level: 'HIGH', status: 'RISK_BLOCK',
            reason: `Circuit breaker diário: perda do dia ${realizedToday.toFixed(2)} USDT atingiu o limite de −${risk.dailyLossLimitPct ?? 2}%.`,
            price_at_decision: q.last, metrics: ev.metrics,
            idempotency_key: `${now}:${asset}:RISK`,
          });
          continue;
        }

        if (ev.action === 'BUY') {
          if (hasPos || openCount + buys >= Number(risk.maxOpenPositions ?? 3)) {
            if (!hasPos)
              decisions.push({
                id: crypto.randomUUID(), user_id: userId, ts: new Date(now).toISOString(),
                asset, action: 'BUY', strategy, signal: ev.signal, risk_level: 'HIGH', status: 'SKIPPED',
                reason: `Limite de ${risk.maxOpenPositions ?? 3} posições simultâneas atingido.`,
                price_at_decision: q.last, metrics: ev.metrics,
                idempotency_key: `${now}:${asset}:SKIPPED`,
              });
            continue;
          }
          const notional = Math.min((capital * Number(risk.positionPct ?? 10)) / 100, Number(risk.maxOrderUsdt ?? 2500));
          const qty = Math.round((notional / q.last) * 1e8) / 1e8;
          const total = qty * q.last;
          const fee = total * FEE_RATE;
          if (cash < total + fee) continue; // saldo insuficiente — não executa
          cash -= total + fee;
          buys++;
          // aplica na posição (avg cost)
          const pos = positions.find((p) => p.asset === asset);
          if (pos) {
            const newQty = Number(pos.qty) + qty;
            pos.avg_cost = (Number(pos.avg_cost) * Number(pos.qty) + total + fee) / newQty;
            pos.qty = newQty;
          } else {
            positions.push({ asset, qty, avg_cost: (total + fee) / qty, realized_pnl: 0 });
          }
          const txId = crypto.randomUUID();
          await supabase.from('transactions').insert({
            id: txId, user_id: userId, ref: `WT-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
            ts: new Date(now).toISOString(), wallet_id: wallet, asset, side: 'BUY', type: 'MARKET',
            qty, price: q.last, fee, total, source: 'ATLAS', note: `ATLAS · ${strategy} (server-side)`,
          });
          decisions.push({
            id: crypto.randomUUID(), user_id: userId, ts: new Date(now).toISOString(),
            asset, action: 'BUY', strategy, signal: ev.signal, risk_level: riskLevel, status: 'EXECUTED',
            reason: ev.reason + ' EXECUTION: SIMULATED (server-side).',
            price_at_decision: q.last, qty, notional_usdt: notional, metrics: ev.metrics,
            idempotency_key: `${now}:${asset}:BUY:${strategy}`,
          });
          continue;
        }

        if (ev.action === 'SELL') {
          const pos = positions.find((p) => p.asset === asset);
          if (!pos || Number(pos.qty) <= 0) continue;
          const qty = Number(pos.qty);
          const total = qty * q.last;
          const fee = total * FEE_RATE;
          const realized = (q.last - Number(pos.avg_cost)) * qty - fee;
          realizedDelta += realized;
          cash += total - fee;
          pos.qty = 0;
          pos.realized_pnl = Number(pos.realized_pnl) + realized;
          await supabase.from('transactions').insert({
            id: crypto.randomUUID(), user_id: userId, ref: `WT-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
            ts: new Date(now).toISOString(), wallet_id: wallet, asset, side: 'SELL', type: 'MARKET',
            qty, price: q.last, fee, total, source: 'ATLAS', note: `ATLAS · ${strategy} (server-side)`,
          });
          decisions.push({
            id: crypto.randomUUID(), user_id: userId, ts: new Date(now).toISOString(),
            asset, action: 'SELL', strategy, signal: ev.signal, risk_level: riskLevel, status: 'EXECUTED',
            reason: ev.reason + ' EXECUTION: SIMULATED (server-side).',
            price_at_decision: q.last, qty, notional_usdt: total, metrics: ev.metrics,
            idempotency_key: `${now}:${asset}:SELL:${strategy}`,
          });
        }
      }

      // persistência
      await supabase.from('atlas_decisions').upsert(decisions, { onConflict: 'idempotency_key', ignoreDuplicates: true });
      await supabase.from('wallets').upsert({ user_id: userId, wallet_id: wallet, cash, updated_at: new Date().toISOString() }, { onConflict: 'user_id,wallet_id' });
      await supabase.from('positions').upsert(
        positions.map((p) => ({
          user_id: userId, wallet_id: wallet, asset: p.asset, qty: p.qty,
          avg_cost: p.avg_cost, realized_pnl: p.realized_pnl, updated_at: new Date().toISOString(),
        })),
        { onConflict: 'user_id,wallet_id,asset' },
      );
      const executed = decisions.filter((d) => d.status === 'EXECUTED').length;
      await supabase
        .from('atlas_state')
        .update({
          last_cycle_at: new Date(now).toISOString(),
          next_cycle_at: new Date(now + cycleMinutes * 60_000).toISOString(),
          cycles_run: Number(st.cycles_run ?? 0) + 1,
          realized_pnl: Number(st.realized_pnl ?? 0) + realizedDelta,
          last_summary: `${monitored.length} ativos avaliados · ${executed} execução(ões) · ${riskBlocked ? 'circuit breaker ativo · ' : ''}server-side`,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', userId);

      processed++;
      results.push({ userId, decisions: decisions.length, executed, realizedDelta });
    }

    return Response.json({ ok: true, users: processed, results });
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
});