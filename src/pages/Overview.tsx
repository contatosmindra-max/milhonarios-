// ─────────────────────────────────────────────────────────────
// OVERVIEW — primeira tela do terminal.
// Hierarquia: consolidado → evolução patrimonial → composição →
// mercado → operações → ATLAS. Dados reais/simulados, sem enfeite.
// ─────────────────────────────────────────────────────────────
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowRight, Radar } from 'lucide-react';
import { usePortfolioPrices, useSourceStatus } from '../hooks/market';
import { useEquitySeries } from '../hooks/useEquity';
import { useTickers } from '../hooks/market';
import { DEFAULT_ASSETS } from '../lib/market/provider';
import { useStore } from '../lib/store';
import { WALLET_LABEL } from '../lib/types';
import {
  fmtCompact,
  fmtDateTimeUTC,
  fmtPct,
  fmtPrice,
  fmtQty,
  fmtSignedUsd,
  fmtUsd,
  posNegCls,
  timeAgo,
} from '../lib/format';
import { EquityChart, Sparkline, allocColor } from '../components/charts';
import {
  Badge,
  Button,
  Delta,
  EmptyState,
  Panel,
  Segmented,
  Skeleton,
  Stat,
  StatusDot,
  Td,
  Th,
  Tooltip,
  Tr,
  UnavailableState,
  usePageTitle,
} from '../components/ui';

type Range = '1M' | '3M' | '6M' | '1Y' | 'ALL';

const RANGE_DAYS: Record<Range, number> = { '1M': 30, '3M': 91, '6M': 182, '1Y': 365, ALL: 3650 };

function sideBadge(side: 'BUY' | 'SELL') {
  return side === 'BUY' ? (
    <Badge tone="pos">C</Badge>
  ) : (
    <Badge tone="neg">V</Badge>
  );
}

export default function Overview() {
  usePageTitle('Overview');
  const { tickers, loading: tickersLoading, empty: tickersEmpty, lastAt } = useTickers(DEFAULT_ASSETS.slice(0, 8), 20_000);
  const prices = useMemo(() => {
    const m: Record<string, number> = {};
    for (const t of Object.values(tickers)) m[t.asset] = t.last;
    return m;
  }, [tickers]);
  const { points, stats, loading: eqLoading } = useEquitySeries(prices);
  const sourceStatus = useSourceStatus();

  const wallets = useStore((s) => s.wallets);
  const positions = useStore((s) => s.positions);
  const txs = useStore((s) => s.txs);
  const orders = useStore((s) => s.orders);
  const atlas = useStore((s) => s.atlas);
  const decisions = useStore((s) => s.decisions);
  const seedDegraded = useStore((s) => s.seedDegraded);
  const account = useStore((s) => s.account);

  const [range, setRange] = useState<Range>('3M');

  const held = positions.filter((p) => p.qty > 0);

  const totals = useMemo(() => {
    let invested = 0;
    let value = 0;
    let unrealized = 0;
    const costByAsset = new Map<string, number>();
    for (const p of held) {
      const last = prices[p.asset] ?? p.avgCost;
      const val = p.qty * last;
      value += val;
      invested += p.avgCost * p.qty;
      unrealized += val - p.avgCost * p.qty;
    }
    const cash = Object.values(wallets).reduce((a, b) => a + b, 0);
    const equity = cash + value;
    const realized = held.reduce((s, p) => s + p.realizedPnl, 0) +
      positions.filter((p) => p.qty === 0).reduce((s, p) => s + p.realizedPnl, 0);
    return { cash, value, invested, unrealized, equity, realized };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions, prices, wallets]);

  const rangePoints = useMemo(() => {
    if (points.length === 0) return [];
    const cutoff = Date.now() - RANGE_DAYS[range] * 86_400_000;
    return points.filter((p) => p.ts >= cutoff);
  }, [points, range]);

  const composition = useMemo(() => {
    const byAsset = new Map<string, { value: number; qty: number; unrealized: number; cost: number }>();
    for (const p of held) {
      const last = prices[p.asset] ?? p.avgCost;
      const cur = byAsset.get(p.asset) ?? { value: 0, qty: 0, unrealized: 0, cost: 0 };
      cur.value += p.qty * last;
      cur.qty += p.qty;
      cur.cost += p.avgCost * p.qty;
      cur.unrealized += p.qty * last - p.avgCost * p.qty;
      byAsset.set(p.asset, cur);
    }
    const total = [...byAsset.values()].reduce((s, v) => s + v.value, 0) || 1;
    return [...byAsset.entries()]
      .map(([asset, v]) => ({ asset, ...v, pct: (v.value / total) * 100 }))
      .sort((a, b) => b.value - a.value);
  }, [held, prices]);

  const recentTxs = useMemo(() => [...txs].sort((a, b) => b.ts - a.ts).slice(0, 8), [txs]);
  const openOrders = orders.filter((o) => o.status === 'OPEN');
  const lastDecision = decisions[0] ?? null;
  const lastCycle = atlas.lastCycleAt;

  const equityTone =
    stats.dailyReturnPct != null ? posNegCls(stats.dailyReturnPct) : 'text-ink-mid';

  return (
    <div className="p-3 space-y-3 max-w-[1720px] mx-auto animate-fadein">
      {seedDegraded && (
        <div className="flex items-start gap-2 border border-warn-dim/50 bg-warn-tint rounded-sm px-3 py-2 text-xs text-warn">
          <span className="mt-[2px]">▲</span>
          <span>
            Capital inicial semeado apenas em USDT: a exchange estava indisponível no momento da
            abertura e nenhum preço histórico pôde ser verificado. Nenhuma cotação foi inventada.
          </span>
        </div>
      )}

      {/* ── Faixa consolidada ─────────────────────────────── */}
      <section className="panel overflow-hidden">
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 divide-x divide-y md:divide-y-0 divide-line-faint">
          <div className="xl:col-span-2 px-3 py-2.5 bg-panel-deep/40">
            <div className="flex items-center gap-2">
              <span className="label">Patrimônio consolidado</span>
              <Tooltip label={`Conta virtual ${account?.id ?? ''} · valores simulados`}>
                <span className="text-2xs text-ink-faint">ⓘ</span>
              </Tooltip>
            </div>
            <div className="num text-2xl font-medium text-ink-hi mt-1 tracking-tight">
              {eqLoading || tickersLoading ? (
                <Skeleton className="h-7 w-44 inline-block" />
              ) : (
                fmtUsd(totals.equity)
              )}
            </div>
            <div className="flex items-center gap-3 mt-1">
              <span className="text-2xs text-ink-low">Variação</span>
              <span className={clsx('text-2xs num', equityTone)}>
                24h {stats.dailyReturnPct == null ? '—' : fmtPct(stats.dailyReturnPct)}
              </span>
              <span className="text-2xs text-ink-low">7d</span>
              <span className={clsx('text-2xs num', posNegCls(stats.weeklyReturnPct ?? 0))}>
                {stats.weeklyReturnPct == null ? '—' : fmtPct(stats.weeklyReturnPct)}
              </span>
              <span className="text-2xs text-ink-low">30d</span>
              <span className={clsx('text-2xs num', posNegCls(stats.monthlyReturnPct ?? 0))}>
                {stats.monthlyReturnPct == null ? '—' : fmtPct(stats.monthlyReturnPct)}
              </span>
            </div>
          </div>
          <div className="px-3 py-2.5">
            <Stat label="Saldo disponível" value={fmtUsd(totals.cash)} sub="USDT virtual" />
          </div>
          <div className="px-3 py-2.5">
            <Stat label="Capital investido" value={fmtUsd(totals.invested)} sub={`${held.length} posição(ões)`} />
          </div>
          <div className="px-3 py-2.5">
            <Stat
              label="PnL não realizado"
              value={<span className={posNegCls(totals.unrealized)}>{fmtSignedUsd(totals.unrealized)}</span>}
              sub={totals.invested > 0 ? fmtPct((totals.unrealized / totals.invested) * 100) : '—'}
            />
          </div>
          <div className="px-3 py-2.5">
            <Stat
              label="PnL realizado"
              value={<span className={posNegCls(totals.realized)}>{fmtSignedUsd(totals.realized)}</span>}
              sub={`${txs.filter((t) => t.side === 'SELL').length} venda(s)`}
            />
          </div>
          <div className="px-3 py-2.5">
            <Stat label="Ativos ativos" value={held.length} sub={openOrders.length > 0 ? `${openOrders.length} ordem(ns) aberta(s)` : 'sem ordens abertas'} />
          </div>
          <div className="px-3 py-2.5 hidden xl:block">
            <Stat
              label="Retorno total"
              value={
                <span className={posNegCls(stats.totalReturnPct ?? 0)}>
                  {stats.totalReturnPct == null ? '—' : fmtPct(stats.totalReturnPct)}
                </span>
              }
              sub={stats.firstTs ? `desde ${fmtDateTimeUTC(stats.firstTs).slice(0, 10)}` : '—'}
            />
          </div>
        </div>
      </section>

      {/* ── Grid principal ────────────────────────────────── */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        {/* Coluna esquerda */}
        <div className="xl:col-span-8 space-y-3 min-w-0">
          <Panel
            title="Evolução patrimonial"
            subtitle={rangePoints.length > 0 ? `${rangePoints.length} pontos diários` : undefined}
            actions={
              <Segmented
                size="sm"
                options={(Object.keys(RANGE_DAYS) as Range[]).map((r) => ({ value: r, label: r }))}
                value={range}
                onChange={setRange}
              />
            }
            bodyClassName="px-1 pb-1"
          >
            {eqLoading ? (
              <div className="h-[280px] flex items-center justify-center">
                <Skeleton className="h-full w-full m-3" />
              </div>
            ) : rangePoints.length === 0 ? (
              <UnavailableState
                compact
                title="Histórico insuficiente"
                body="A série é construída com transações reais do ledger e fechamentos diários da exchange. Sem dados de preço acessíveis, nenhum gráfico é desenhado."
              />
            ) : (
              <EquityChart points={rangePoints} height={280} />
            )}
            <div className="flex items-center justify-between px-3 py-1.5 border-t border-line-faint text-2xs text-ink-low">
              <span>
                Fonte: ledger da simulação + fechamentos diários{' '}
                {sourceStatus.provider === 'OFFLINE' ? '(indisponível agora)' : 'da exchange'}
                {stats.lastTs ? ` · até ${fmtDateTimeUTC(stats.lastTs).slice(0, 10)}` : ''}
              </span>
              <span className="num">{fmtUsd(totals.equity)} atual</span>
            </div>
          </Panel>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <Panel
              title="Composição da carteira"
              actions={
                <Link to="/portfolio" className="text-2xs text-steel-bright hover:text-ink-hi transition-colors inline-flex items-center gap-1">
                  Gerenciar <ArrowRight size={10} />
                </Link>
              }
              bodyClassName="p-0"
            >
              {composition.length === 0 ? (
                <EmptyState title="Carteira vazia" body="As posições aparecem aqui após a primeira operação." className="py-10" />
              ) : (
                <div>
                  <div className="px-3 pt-3">
                    <div className="flex w-full h-2 overflow-hidden rounded-[1px] border border-line">
                      {composition.map((c, i) => (
                        <span
                          key={c.asset}
                          title={`${c.asset} · ${c.pct.toFixed(1)}% · ${fmtUsd(c.value)}`}
                          className="h-full block cursor-default"
                          style={{ width: `${c.pct}%`, background: allocColor(i) }}
                        />
                      ))}
                    </div>
                  </div>
                  <table className="w-full mt-2 border-collapse">
                    <tbody>
                      {composition.slice(0, 6).map((c, i) => (
                        <Tr key={c.asset}>
                          <Td className="w-8">
                            <span className="inline-block h-2 w-2 rounded-[1px]" style={{ background: allocColor(i) }} />
                          </Td>
                          <Td className="font-medium text-xs">{c.asset}</Td>
                          <Td mono align="right" className="text-ink-mid text-xs">
                            {fmtQty(c.qty)}
                          </Td>
                          <Td mono align="right" className="text-xs">
                            {fmtUsd(c.value)}
                          </Td>
                          <Td align="right" className="w-16">
                            <span className="num text-2xs text-ink-mid">{c.pct.toFixed(1)}%</span>
                          </Td>
                          <Td mono align="right" className={clsx('text-xs', posNegCls(c.unrealized))}>
                            {fmtSignedUsd(c.unrealized)}
                          </Td>
                        </Tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            <Panel
              title="Últimas operações"
              actions={
                <Link to="/transactions" className="text-2xs text-steel-bright hover:text-ink-hi transition-colors inline-flex items-center gap-1">
                  Histórico <ArrowRight size={10} />
                </Link>
              }
              bodyClassName="p-0"
            >
              {recentTxs.length === 0 ? (
                <EmptyState title="Sem operações" body="Compras, vendas e execuções do ATLAS aparecem aqui." className="py-10" />
              ) : (
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      <Th>Data (UTC)</Th>
                      <Th>Ativo</Th>
                      <Th>Lado</Th>
                      <Th align="right">Qtd</Th>
                      <Th align="right">Preço</Th>
                      <Th align="right">Total</Th>
                      <Th>Fonte</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentTxs.map((t) => (
                      <Tr key={t.id}>
                        <Td mono className="text-2xs text-ink-low">
                          {fmtDateTimeUTC(t.ts).slice(5, 16)}
                        </Td>
                        <Td className="font-medium text-xs">{t.asset}</Td>
                        <Td>{sideBadge(t.side)}</Td>
                        <Td mono align="right" className="text-xs">{fmtQty(t.qty)}</Td>
                        <Td mono align="right" className="text-xs">{fmtPrice(t.price)}</Td>
                        <Td mono align="right" className="text-xs">{fmtUsd(t.total)}</Td>
                        <Td>
                          <Badge tone={t.source === 'ATLAS' ? 'steel' : t.source === 'SEED' ? 'muted' : 'neutral'}>
                            {t.source}
                          </Badge>
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Panel>
          </div>
        </div>

        {/* Coluna direita */}
        <div className="xl:col-span-4 space-y-3 min-w-0">
          <Panel
            title="Mercado"
            subtitle={lastAt ? `atualizado ${timeAgo(lastAt)}` : undefined}
            actions={
              <Link to="/markets" className="text-2xs text-steel-bright hover:text-ink-hi transition-colors inline-flex items-center gap-1">
                Central <ArrowRight size={10} />
              </Link>
            }
            bodyClassName="p-0"
          >
            {tickersLoading ? (
              <div className="p-3 space-y-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-6 w-full" />
                ))}
              </div>
            ) : tickersEmpty ? (
              <div className="p-3">
                <UnavailableState
                  compact
                  title="Cotações indisponíveis"
                  body="Nenhuma fonte de mercado respondeu. Nada é exibido até haver dado real."
                />
              </div>
            ) : (
              <table className="w-full border-collapse">
                <tbody>
                  {Object.values(tickers)
                    .sort((a, b) => b.volumeQuote - a.volumeQuote)
                    .slice(0, 8)
                    .map((t) => (
                      <Tr key={t.asset}>
                        <Td className="w-6">
                          <Link to={`/asset/${t.asset}`} className="text-xs font-semibold text-ink-hi hover:text-pos-bright transition-colors">
                            {t.asset}
                          </Link>
                        </Td>
                        <Td mono align="right" className="text-xs">
                          {fmtPrice(t.last)}
                        </Td>
                        <Td align="right" className="w-16">
                          <Delta value={t.changePct24h} className="text-xs" />
                        </Td>
                        <Td align="right" className="w-20">
                          <span className="num text-2xs text-ink-low">{fmtCompact(t.volumeQuote)}</span>
                        </Td>
                      </Tr>
                    ))}
                </tbody>
              </table>
            )}
          </Panel>

          <Panel
            title="ATLAS · Autonomous Trading"
            actions={
              <Link to="/atlas" className="text-2xs text-steel-bright hover:text-ink-hi transition-colors inline-flex items-center gap-1">
                Central <ArrowRight size={10} />
              </Link>
            }
          >
            <div className="flex items-center gap-2 mb-3">
              <StatusDot tone={atlas.enabled ? 'pos' : 'muted'} pulse={atlas.enabled} />
              <span className="text-xs font-medium text-ink-hi">
                {atlas.enabled ? 'OPERACIONAL' : 'PAUSADO'}
              </span>
              <Badge tone="steel">{atlas.strategy.replace('_', ' ')}</Badge>
              <span className="ml-auto text-2xs text-ink-low num">{WALLET_LABEL[atlas.wallet]}</span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
              <Stat label="Capital virtual" value={fmtUsd(atlas.capitalUsdt, 0)} />
              <Stat
                label="Resultado acumulado"
                value={
                  <span className={posNegCls(atlas.realizedPnl)}>{fmtSignedUsd(atlas.realizedPnl)}</span>
                }
              />
              <Stat label="Ciclos executados" value={atlas.cyclesRun} />
              <Stat
                label="Última análise"
                value={lastCycle ? timeAgo(lastCycle) : '—'}
                sub={atlas.enabled && atlas.nextCycleAt ? `próx. ${new Date(atlas.nextCycleAt).toISOString().slice(11, 16)}Z` : undefined}
              />
            </div>
            {lastDecision ? (
              <div className="mt-3 border-t border-line-faint pt-2.5">
                <div className="flex items-center gap-2">
                  <Radar size={12} className="text-steel-bright shrink-0" />
                  <span className="text-2xs text-ink-low">
                    Última decisão · {fmtDateTimeUTC(lastDecision.ts).slice(5, 16)} UTC
                  </span>
                </div>
                <div className="mt-1.5 text-2xs text-ink-mid leading-relaxed line-clamp-2">
                  <span className="num text-ink-hi">{lastDecision.asset}</span> ·{' '}
                  <span className={lastDecision.action === 'BUY' ? 'text-pos-bright' : lastDecision.action === 'SELL' ? 'text-neg-bright' : 'text-ink-mid'}>
                    {lastDecision.action}
                  </span>{' '}
                  · {lastDecision.status} — {lastDecision.reason}
                </div>
              </div>
            ) : (
              <div className="mt-3 border-t border-line-faint pt-2.5 text-2xs text-ink-low">
                Nenhuma decisão registrada. O ATLAS só opera com dados reais de mercado e limites
                de risco definidos.
              </div>
            )}
          </Panel>

          <Panel title="Sistema de dados">
            <div className="space-y-2 text-2xs">
              <div className="flex items-center justify-between">
                <span className="text-ink-low">Fonte primária</span>
                <span className="flex items-center gap-1.5 num text-ink-mid">
                  <StatusDot tone={sourceStatus.provider === 'BINANCE' ? 'pos' : sourceStatus.provider === 'COINGECKO' ? 'warn' : 'neg'} />
                  {sourceStatus.provider}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-low">Último sucesso</span>
                <span className="num text-ink-mid">
                  {sourceStatus.lastSuccessAt ? timeAgo(sourceStatus.lastSuccessAt) : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-low">Requisições / falhas</span>
                <span className="num text-ink-mid">
                  {sourceStatus.requests} / {sourceStatus.failures}
                </span>
              </div>
              {sourceStatus.lastError && (
                <div className="text-neg-bright/80 break-words">último erro: {sourceStatus.lastError}</div>
              )}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}