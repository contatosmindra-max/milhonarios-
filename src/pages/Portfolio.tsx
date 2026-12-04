// ─────────────────────────────────────────────────────────────
// PORTFOLIO — gestão de patrimônio com múltiplas carteiras.
// Posições, preço médio, distribuição e histórico por carteira.
// ─────────────────────────────────────────────────────────────
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowRight, Wallet } from 'lucide-react';
import { useTickers } from '../hooks/market';
import { useStore } from '../lib/store';
import { WALLETS, WALLET_LABEL, type WalletId } from '../lib/types';
import { reservations } from '../lib/engine/portfolio';
import {
  fmtPct,
  fmtPrice,
  fmtQty,
  fmtSignedUsd,
  fmtUsd,
  posNegCls,
} from '../lib/format';
import { AllocationBar, allocColor } from '../components/charts';
import {
  Badge,
  Delta,
  EmptyState,
  Panel,
  Segmented,
  Skeleton,
  Stat,
  Td,
  Th,
  Tooltip,
  Tr,
  usePageTitle,
} from '../components/ui';

type SortKey = 'value' | 'asset' | 'pnl' | 'qty' | 'weight';

export default function Portfolio() {
  usePageTitle('Portfolio');
  const positions = useStore((s) => s.positions);
  const wallets = useStore((s) => s.wallets);
  const txs = useStore((s) => s.txs);
  const orders = useStore((s) => s.orders);

  const [walletFilter, setWalletFilter] = useState<WalletId | 'ALL'>('ALL');
  const [sort, setSort] = useState<SortKey>('value');
  const [sortDir, setSortDir] = useState<1 | -1>(-1);

  const held = positions.filter((p) => p.qty > 0);
  const heldAssets = useMemo(() => [...new Set(held.map((p) => p.asset))].sort(), [positions]);
  const { tickers, loading } = useTickers(heldAssets.length ? heldAssets : ['BTC'], 15_000);
  const lastOf = (asset: string): number | null => tickers[asset]?.last ?? null;

  const scoped = walletFilter === 'ALL' ? held : held.filter((p) => p.wallet === walletFilter);

  const rows = useMemo(() => {
    const withValue = scoped.map((p) => {
      const last = lastOf(p.asset);
      const value = last != null ? p.qty * last : p.avgCost * p.qty;
      const unrealized = last != null ? (last - p.avgCost) * p.qty : 0;
      return { p, last, value, unrealized };
    });
    const total = withValue.reduce((s, r) => s + r.value, 0) || 1;
    const enriched = withValue.map((r) => ({ ...r, weight: (r.value / total) * 100 }));
    enriched.sort((a, b) => {
      const dir = sortDir;
      switch (sort) {
        case 'asset':
          return a.p.asset.localeCompare(b.p.asset) * dir;
        case 'qty':
          return (a.p.qty - b.p.qty) * dir;
        case 'pnl':
          return (a.unrealized - b.unrealized) * dir;
        case 'weight':
          return (a.weight - b.weight) * dir;
        default:
          return (a.value - b.value) * dir;
      }
    });
    return enriched;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoped, tickers, sort, sortDir]);

  const totals = useMemo(() => {
    let value = 0;
    let cost = 0;
    let unrealized = 0;
    for (const r of rows) {
      value += r.value;
      cost += r.p.avgCost * r.p.qty;
      unrealized += r.unrealized;
    }
    const cash =
      walletFilter === 'ALL'
        ? Object.values(wallets).reduce((a, b) => a + b, 0)
        : wallets[walletFilter];
    const realized = scoped.reduce((s, p) => s + p.realizedPnl, 0);
    return { value, cost, unrealized, cash, equity: value + cash, realized, count: rows.length };
  }, [rows, wallets, walletFilter, scoped]);

  const walletStats = useMemo(() => {
    return WALLETS.map((w) => {
      const wPos = held.filter((p) => p.wallet === w.id);
      let value = 0;
      for (const p of wPos) {
        const last = lastOf(p.asset);
        value += (last ?? p.avgCost) * p.qty;
      }
      return { ...w, value, cash: wallets[w.id], positions: wPos.length };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held, wallets, tickers]);

  const history = useMemo(
    () =>
      txs
        .filter((t) => walletFilter === 'ALL' || t.wallet === walletFilter)
        .sort((a, b) => b.ts - a.ts)
        .slice(0, 12),
    [txs, walletFilter],
  );

  const headerClick = (key: SortKey) => {
    if (sort === key) setSortDir((d) => (d === 1 ? -1 : 1));
    else {
      setSort(key);
      setSortDir(-1);
    }
  };

  return (
    <div className="p-3 space-y-3 max-w-[1720px] mx-auto animate-fadein">
      {/* Carteiras */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
        <button
          onClick={() => setWalletFilter('ALL')}
          className={clsx(
            'panel px-3 py-2 text-left transition-colors',
            walletFilter === 'ALL' ? 'border-line-strong bg-panel-raised' : 'hover:border-line-strong',
          )}
        >
          <div className="label">Todas as carteiras</div>
          <div className="num text-md mt-0.5">
            {fmtUsd(walletStats.reduce((s, w) => s + w.value + w.cash, 0), 0)}
          </div>
          <div className="text-2xs text-ink-low num">{held.length} posição(ões)</div>
        </button>
        {walletStats.map((w) => (
          <button
            key={w.id}
            onClick={() => setWalletFilter(w.id)}
            className={clsx(
              'panel px-3 py-2 text-left transition-colors',
              walletFilter === w.id ? 'border-line-strong bg-panel-raised' : 'hover:border-line-strong',
            )}
            title={w.desc}
          >
            <div className="label truncate">{w.label}</div>
            <div className="num text-md mt-0.5">{fmtUsd(w.value + w.cash, 0)}</div>
            <div className="text-2xs text-ink-low num">
              {w.positions} pos · {fmtUsd(w.cash, 0)} livre
            </div>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        <div className="xl:col-span-8 space-y-3 min-w-0">
          {/* Faixa de resumo */}
          <section className="panel overflow-hidden">
            <div className="grid grid-cols-2 md:grid-cols-5 divide-x divide-line-faint">
              <div className="px-3 py-2.5">
                <Stat
                  label={walletFilter === 'ALL' ? 'Patrimônio total' : `Patrimônio · ${WALLET_LABEL[walletFilter]}`}
                  value={fmtUsd(totals.equity)}
                  sub={`${totals.count} ativo(s)`}
                />
              </div>
              <div className="px-3 py-2.5">
                <Stat label="Saldo disponível" value={fmtUsd(totals.cash)} sub="USDT" />
              </div>
              <div className="px-3 py-2.5">
                <Stat label="Capital investido" value={fmtUsd(totals.cost)} sub="a custo" />
              </div>
              <div className="px-3 py-2.5">
                <Stat
                  label="PnL não realizado"
                  value={<span className={posNegCls(totals.unrealized)}>{fmtSignedUsd(totals.unrealized)}</span>}
                  sub={totals.cost > 0 ? fmtPct((totals.unrealized / totals.cost) * 100) : '—'}
                />
              </div>
              <div className="px-3 py-2.5">
                <Stat
                  label="PnL realizado"
                  value={<span className={posNegCls(totals.realized)}>{fmtSignedUsd(totals.realized)}</span>}
                  sub="posições encerradas inclusas"
                />
              </div>
            </div>
          </section>

          {/* Distribuição */}
          {rows.length > 0 && (
            <Panel title="Distribuição" subtitle="peso por ativo sobre o valor investido">
              <AllocationBar
                height={10}
                segments={rows.slice(0, 10).map((r, i) => ({
                  label: r.p.asset,
                  pct: r.weight,
                  color: allocColor(i),
                }))}
              />
              <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2.5">
                {rows.slice(0, 10).map((r, i) => (
                  <span key={`${r.p.wallet}:${r.p.asset}`} className="flex items-center gap-1.5 text-2xs text-ink-mid num">
                    <span className="h-2 w-2 rounded-[1px]" style={{ background: allocColor(i) }} />
                    {r.p.asset} · {WALLET_LABEL[r.p.wallet]} {r.weight.toFixed(1)}%
                  </span>
                ))}
              </div>
            </Panel>
          )}

          {/* Posições */}
          <Panel title="Posições" subtitle={walletFilter === 'ALL' ? 'todas as carteiras' : WALLET_LABEL[walletFilter]} bodyClassName="p-0">
            {loading && rows.length === 0 ? (
              <div className="p-3 space-y-1.5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-8 w-full" />
                ))}
              </div>
            ) : rows.length === 0 ? (
              <EmptyState
                icon={Wallet}
                title="Nenhuma posição nesta carteira"
                body="Execute uma operação no terminal de negociação para abrir posições. Compras e vendas atualizam saldos e preço médio imediatamente."
                action={
                  <Link to="/trading" className="btn btn-primary">
                    Abrir terminal <ArrowRight size={11} />
                  </Link>
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse min-w-[900px]">
                  <thead>
                    <tr>
                      <Th onClick={() => headerClick('asset')} active={sort === 'asset'}>Ativo</Th>
                      {walletFilter === 'ALL' && <Th>Carteira</Th>}
                      <Th align="right" onClick={() => headerClick('qty')} active={sort === 'qty'}>Qtd</Th>
                      <Th align="right">Preço médio</Th>
                      <Th align="right">Último</Th>
                      <Th align="right" onClick={() => headerClick('value')} active={sort === 'value'}>Valor</Th>
                      <Th align="right" onClick={() => headerClick('weight')} active={sort === 'weight'}>Peso</Th>
                      <Th align="right" onClick={() => headerClick('pnl')} active={sort === 'pnl'}>PnL não real.</Th>
                      <Th align="right">PnL real.</Th>
                      <Th align="right">Ação</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => {
                      const res = reservations(orders, r.p.wallet, r.p.asset);
                      const reservedSell = res.reservedQty[r.p.asset] ?? 0;
                      const pnlPct = r.last != null ? ((r.last - r.p.avgCost) / r.p.avgCost) * 100 : null;
                      return (
                        <Tr key={`${r.p.wallet}:${r.p.asset}`}>
                          <Td>
                            <Link to={`/asset/${r.p.asset}`} className="flex items-center gap-2 group">
                              <span className="h-2 w-2 rounded-[1px]" style={{ background: allocColor(i) }} />
                              <span className="text-xs font-semibold group-hover:text-pos-bright transition-colors">
                                {r.p.asset}
                              </span>
                            </Link>
                          </Td>
                          {walletFilter === 'ALL' && (
                            <Td className="text-2xs text-ink-mid">{WALLET_LABEL[r.p.wallet]}</Td>
                          )}
                          <Td mono align="right" className="text-xs">
                            {fmtQty(r.p.qty)}
                            {reservedSell > 0 && (
                              <Tooltip label={`${reservedSell} reservado(s) em ordem de venda aberta`}>
                                <span className="ml-1 text-warn text-2xs">◧</span>
                              </Tooltip>
                            )}
                          </Td>
                          <Td mono align="right" className="text-xs text-ink-mid">{fmtPrice(r.p.avgCost)}</Td>
                          <Td mono align="right" className="text-xs">
                            {r.last != null ? fmtPrice(r.last) : <span className="text-ink-faint" title="sem cotação ao vivo">—</span>}
                          </Td>
                          <Td mono align="right" className="text-xs">{fmtUsd(r.value)}</Td>
                          <Td align="right" className="text-xs num text-ink-mid">
                            {r.weight.toFixed(1)}%
                          </Td>
                          <Td mono align="right" className={clsx('text-xs', posNegCls(r.unrealized))}>
                            {fmtSignedUsd(r.unrealized)}
                            {pnlPct != null && <span className="ml-1 text-2xs opacity-80">{fmtPct(pnlPct)}</span>}
                          </Td>
                          <Td mono align="right" className={clsx('text-xs', r.p.realizedPnl === 0 ? 'text-ink-faint' : posNegCls(r.p.realizedPnl))}>
                            {r.p.realizedPnl === 0 ? '—' : fmtSignedUsd(r.p.realizedPnl)}
                          </Td>
                          <Td align="right">
                            <Link
                              to={`/trading?asset=${r.p.asset}&wallet=${r.p.wallet}`}
                              className="text-2xs text-steel-bright hover:text-ink-hi transition-colors"
                            >
                              Negociar
                            </Link>
                          </Td>
                        </Tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>

        {/* Coluna direita */}
        <div className="xl:col-span-4 space-y-3 min-w-0">
          <Panel title="Carteiras" subtitle="resumo por carteira" bodyClassName="p-0">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <Th>Carteira</Th>
                  <Th align="right">Valor</Th>
                  <Th align="right">Posições</Th>
                </tr>
              </thead>
              <tbody>
                {walletStats.map((w) => (
                  <Tr key={w.id} onClick={() => setWalletFilter(w.id)} className={walletFilter === w.id ? 'bg-panel-raised/60' : undefined}>
                    <Td className="text-xs">
                      {w.label}
                      <span className="block text-2xs text-ink-low font-normal">{w.desc}</span>
                    </Td>
                    <Td mono align="right" className="text-xs">{fmtUsd(w.value + w.cash, 0)}</Td>
                    <Td mono align="right" className="text-xs text-ink-mid">{w.positions}</Td>
                  </Tr>
                ))}
              </tbody>
            </table>
          </Panel>

          <Panel title="Movimentações recentes" subtitle="ledger da seleção" bodyClassName="p-0">
            {history.length === 0 ? (
              <EmptyState title="Sem movimentações" className="py-8" />
            ) : (
              <table className="w-full border-collapse">
                <tbody>
                  {history.map((t) => (
                    <Tr key={t.id}>
                      <Td className="w-6">
                        <Badge tone={t.side === 'BUY' ? 'pos' : 'neg'}>{t.side === 'BUY' ? 'C' : 'V'}</Badge>
                      </Td>
                      <Td className="text-xs font-medium">{t.asset}</Td>
                      <Td mono className="text-2xs text-ink-low num">
                        {new Date(t.ts).toISOString().slice(5, 16)}
                      </Td>
                      <Td mono align="right" className="text-xs text-ink-mid">{fmtQty(t.qty)}</Td>
                      <Td mono align="right" className="text-xs">{fmtUsd(t.total)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>

          <Panel title="Notas operacionais">
            <ul className="text-2xs text-ink-low leading-relaxed space-y-1.5 list-disc pl-4">
              <li>Preço médio inclui a taxa de compra (método conservador).</li>
              <li>Ordens de venda abertas reservam quantidade — indisponível para novas vendas.</li>
              <li>PnL realizado permanece registrado após encerrar a posição.</li>
              <li>Valores avaliados com cotações ao vivo quando a fonte está disponível.</li>
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function heldFilterPositionsRemoved() {}
