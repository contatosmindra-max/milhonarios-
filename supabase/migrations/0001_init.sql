-- ═════════════════════════════════════════════════════════════
-- WEALTH TERMINAL — migração inicial
-- Esquema do ledger de simulação, RLS por usuário e agendamento
-- do ATLAS (pg_cron + pg_net → Edge Function atlas-runner).
-- Aplicar via `supabase db push` ou colar no SQL Editor.
-- ═════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ── Carteiras (saldo em USDT virtual por carteira) ───────────
create table if not exists public.wallets (
  user_id    uuid not null references auth.users (id) on delete cascade,
  wallet_id  text not null check (wallet_id in ('LONG_TERM','TRADING','CRYPTO_RESERVE','EXPERIMENTAL','PASSIVE_INCOME')),
  cash       numeric(28,8) not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, wallet_id)
);

-- ── Posições derivadas do ledger (snapshot para leitura rápida) ─
create table if not exists public.positions (
  user_id       uuid not null references auth.users (id) on delete cascade,
  wallet_id     text not null,
  asset         text not null,
  qty           numeric(28,10) not null default 0,
  avg_cost      numeric(28,10) not null default 0,
  realized_pnl  numeric(28,8) not null default 0,
  opened_at     timestamptz,
  updated_at    timestamptz not null default now(),
  primary key (user_id, wallet_id, asset)
);

-- ── Ledger de transações (append-only, fonte da verdade) ──────
create table if not exists public.transactions (
  id          uuid primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  ref         text not null,
  ts          timestamptz not null,
  wallet_id   text not null,
  asset       text not null,
  side        text not null check (side in ('BUY','SELL')),
  type        text not null check (type in ('MARKET','LIMIT','STOP_LOSS','TAKE_PROFIT')),
  qty         numeric(28,10) not null check (qty > 0),
  price       numeric(28,10) not null check (price > 0),
  fee         numeric(28,8) not null default 0 check (fee >= 0),
  total       numeric(28,10) not null,
  source      text not null check (source in ('SEED','MANUAL','ATLAS','IMPORT')),
  order_id    uuid,
  external_id text,
  note        text
);

create index if not exists ix_tx_user_ts on public.transactions (user_id, ts desc);
create index if not exists ix_tx_user_asset on public.transactions (user_id, asset);
create unique index if not exists ux_tx_user_external
  on public.transactions (user_id, external_id)
  where external_id is not null;

-- ── Ordens (abertas e executadas) ─────────────────────────────
create table if not exists public.orders (
  id          uuid primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  ref         text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  wallet_id   text not null,
  asset       text not null,
  side        text not null check (side in ('BUY','SELL')),
  type        text not null check (type in ('MARKET','LIMIT','STOP_LOSS','TAKE_PROFIT')),
  qty         numeric(28,10) not null check (qty > 0),
  limit_price numeric(28,10),
  stop_price  numeric(28,10),
  status      text not null check (status in ('OPEN','FILLED','CANCELED','REJECTED','EXPIRED')),
  filled_qty  numeric(28,10) not null default 0,
  filled_avg  numeric(28,10),
  source      text not null default 'MANUAL',
  reason      text
);

create index if not exists ix_orders_user_status on public.orders (user_id, status);

-- ── Estado do ATLAS por usuário ───────────────────────────────
create table if not exists public.atlas_state (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  enabled       boolean not null default false,
  wallet        text not null default 'TRADING',
  capital_usdt  numeric(28,8) not null default 10000,
  strategy      text not null default 'MOMENTUM'
                check (strategy in ('MOMENTUM','TREND_FOLLOWING','MEAN_REVERSION','DCA','BREAKOUT')),
  monitored     text[] not null default '{BTC,ETH,SOL,BNB,XRP,ADA,DOGE,AVAX,LINK,LTC}',
  cycle_minutes integer not null default 15,
  risk          jsonb not null default '{"maxOrderUsdt":2500,"maxOpenPositions":3,"dailyLossLimitPct":2,"positionPct":10}'::jsonb,
  last_cycle_at timestamptz,
  next_cycle_at timestamptz,
  cycles_run    integer not null default 0,
  realized_pnl  numeric(28,8) not null default 0,
  last_summary  text,
  updated_at    timestamptz not null default now()
);

-- ── Histórico de decisões do ATLAS (com idempotência) ─────────
create table if not exists public.atlas_decisions (
  id                 uuid primary key,
  user_id            uuid not null references auth.users (id) on delete cascade,
  ts                 timestamptz not null,
  asset              text not null,
  action             text not null check (action in ('BUY','SELL','HOLD')),
  strategy           text not null,
  signal             text not null check (signal in ('POSITIVE','NEGATIVE','NEUTRAL')),
  risk_level         text not null check (risk_level in ('LOW','MEDIUM','HIGH')),
  status             text not null check (status in ('EXECUTED','SKIPPED','FAILED','HOLD','RISK_BLOCK')),
  reason             text not null,
  price_at_decision  numeric(28,10) not null,
  qty                numeric(28,10),
  notional_usdt      numeric(28,8),
  order_ref          text,
  metrics            jsonb not null default '{}'::jsonb,
  idempotency_key    text not null unique
);

create index if not exists ix_decisions_user_ts on public.atlas_decisions (user_id, ts desc);

-- ── Snapshots de patrimônio ───────────────────────────────────
create table if not exists public.equity_snapshots (
  id       bigint generated always as identity primary key,
  user_id  uuid not null references auth.users (id) on delete cascade,
  ts       timestamptz not null,
  equity   numeric(28,8) not null,
  cash     numeric(28,8) not null,
  invested numeric(28,8) not null,
  unique (user_id, ts)
);

create index if not exists ix_snap_user_ts on public.equity_snapshots (user_id, ts);

-- ── Lotes de importação ───────────────────────────────────────
create table if not exists public.imports (
  id             uuid primary key,
  user_id        uuid not null references auth.users (id) on delete cascade,
  ts             timestamptz not null default now(),
  filename       text not null,
  format         text not null default 'WEALTH_IMPORT_V1',
  rows_ok        integer not null default 0,
  rows_rejected  integer not null default 0,
  rows_duplicate integer not null default 0,
  status         text not null check (status in ('IMPORTED','REJECTED')),
  note           text
);

-- ═════════════════════════════════════════════════════════════
-- ROW LEVEL SECURITY — cada usuário enxerga apenas os próprios
-- dados. A Edge Function atlas-runner usa a service key
-- (bypass de RLS) e nunca é exposta ao cliente.
-- ═════════════════════════════════════════════════════════════
alter table public.wallets          enable row level security;
alter table public.positions        enable row level security;
alter table public.transactions     enable row level security;
alter table public.orders           enable row level security;
alter table public.atlas_state      enable row level security;
alter table public.atlas_decisions  enable row level security;
alter table public.equity_snapshots enable row level security;
alter table public.imports          enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['wallets','positions','transactions','orders','atlas_state','atlas_decisions','equity_snapshots','imports']
  loop
    execute format('drop policy if exists own_rows_select on public.%I;', t);
    execute format('drop policy if exists own_rows_write on public.%I;', t);
    execute format(
      'create policy own_rows_select on public.%I for select using (auth.uid() = user_id);', t);
    execute format(
      'create policy own_rows_write on public.%I for insert with check (auth.uid() = user_id);', t);
    execute format(
      'create policy own_rows_update on public.%I for update using (auth.uid() = user_id) with check (auth.uid() = user_id);', t);
    execute format(
      'create policy own_rows_delete on public.%I for delete using (auth.uid() = user_id);', t);
  end loop;
end $$;

-- ═════════════════════════════════════════════════════════════
-- AGENDAMENTO — ATLAS roda em segundo plano mesmo com o
-- navegador fechado: pg_cron dispara a Edge Function
-- atlas-runner, que processa TODOS os usuários habilitados.
--
-- Pré-requisitos:
--   1. Ativar pg_cron e pg_net (Database → Extensions no painel).
--   2. Substituir os placeholders abaixo:
--      <PROJECT_REF>  → referência do projeto Supabase
--      <SERVICE_KEY>  → service_role key (NUNCA expor no cliente)
-- ═════════════════════════════════════════════════════════════
-- create extension if not exists pg_cron;
-- create extension if not exists pg_net;
--
-- select cron.schedule(
--   'atlas-runner-hourly',
--   '*/15 * * * *',  -- a cada 15 minutos; ajuste conforme o ciclo médio
--   $$
--     select net.http_post(
--       url := 'https://<PROJECT_REF>.supabase.co/functions/v1/atlas-runner',
--       headers := jsonb_build_object(
--         'Content-Type', 'application/json',
--         'Authorization', 'Bearer <SERVICE_KEY>'
--       ),
--       body := '{"trigger":"pg_cron"}'::jsonb
--     );
--   $$
-- );
--
-- Remover o agendamento:
--   select cron.unschedule('atlas-runner-hourly');