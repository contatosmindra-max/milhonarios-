// ─────────────────────────────────────────────────────────────
// ANALYTICS — inteligência financeira da simulação.
// Todos os indicadores derivam do ledger e do histórico real
// de preços. Nenhuma métrica decorativa.
// ─────────────────────────────────────────────────────────────
import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { usePortfolioPrices } from '../hooks/market';
import { useEquitySeries } from '../hooks/useEquity';
import { useStore } from '../lib/store';
import { WALLETS, WALLET_LABEL } from '../lib/types';
import { drawdownSeries } from '../lib/market/indicators';
import { tradeStats } from '../lib/engine/analytics';
import {
  fmtCompactNum,
  fmtPct,
  fmtSignedUsd,
  fmtUsd,
  posNegCls,
} from '../lib/format';
import { AllocationBar, DrawdownChart, EquityChart, ReturnsBars, allocColor } from '../components/charts';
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
  Tr,
  UnavailableState,
  usePageTitle,
} from '../components/ui';

type Range = '1M' | '3M' | '6M' | 'ALL';
const RANGE_DAYS: Record<Range, number> = { '1M': 30, '3M': 91, '6M': 182, ALL: 3650 };

export default function Analytics() {
  usePageTitle('Analytics');
  const { tickers } = usePortfolioPrices(20_000);
  const prices = useMemo(() => {
    const m: Record<string, number> = {};
    for (const t of Object.values(tickers)) m[t.asset] = t.last;
    return m;
  }, [tickers]);
  const { points, stats, loading } = useEquitySeries(prices);

  const txs = useStore((s) => s.txs);
  const positions = useStore((s) => s.positions);
  const wallets = useStore((s) => s.wallets);
  const decisions = useStore((s) => s.decisions);
  const atlas = useStore((s) => s.atlas);

  const [range, setRange] = useState<Range>('3M');

  const rangePoints = useMemo(() => {
    const cutoff = Date.now() - RANGE_DAYS[range] * 86_400_000;
    return points.filter((p) => p.ts >= cutoff);
  }, [points, range]);

  const ddPoints = useMemo(
    () => drawdownSeries(rangePoints.map((p) => p.equity)).map((dd, i) => ({ ts: rangePoints[i].ts, dd })),
    [rangePoints],
  );

  const dailyReturns = useMemo(() => {
    const out: { ts: number; pct: number }[] = [];
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1].equity;
      if (prev > 0) out.push({ ts: points[i].ts, pct: ((points[i].equity - prev) / prev) * 100 });
    }
    return out.slice(-90);
  }, [points]);

  const held = positions.filter((p) => p.qty > 0);

  const perAsset = useMemo(() => {
    const map = new Map<string, { realized: number; unrealized: number; value: number }>();
    for (const p of positions) {
      const cur = map.get(p.asset) ?? { realized: 0, unrealized: 0, value: 0 };
      cur.realized += p.realizedPnl;
      const last = prices[p.asset];
      if (p.qty > 0) {
        const l = last ?? p.avgCost;
        cur.unrealized += (l - p.avgCost) * p.qty;
        cur.value += p.qty * l;
      }
      map.set(p.asset, cur);
    }
    return [...map.entries()]
      .map(([asset, v]) => ({ asset, ...v, total: v.realized + v.unrealized }))
      .sort((a, b) => b.total - a.total);
  }, [positions, prices]);

  const maxAbs = Math.max(1, ...perAsset.map((r) => Math.abs(r.total)));

  const ts = useMemo(() => tradeStats(positions, txs), [positions, txs]);

  const walletAlloc = useMemo(() => {
    let total = 0;
    const vals = WALLETS.map((w) => {
      const cash = wallets[w.id];
      const posValue = positions
        .filter((p) => p.wallet === w.id && p.qty > 0)
        .reduce((s, p) => s + p.qty * (prices[p.asset] ?? p.avgCost), 0);
      total += cash + posValue;
      return { w, value: cash + posValue };
    });
    return vals
      .filter((v) => v.value > 0)
      .map((v) => ({ ...v, pct: total > 0 ? (v.value / total) * 100 : 0 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallets, positions, prices]);

  const atlasDecisions = useMemo(() => {
    const executed = decisions.filter((d) => d.status === 'EXECUTED');
    const buys = executed.filter((d) => d.action === 'BUY').length;
    const sells = executed.filter((d) => d.action === 'SELL').length;
    return { total: decisions.length, executed: executed.length, buys, sells };
  }, [decisions]);

  const totalPnl = perAsset.reduce((s, r) => s + r.total, 0);

  if (loading) {
    return (
      <div className="p-3 space-y-3 max-w-[1500px] mx-auto">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  return (
    <div className="p-3 space-y-3 max-w-[1720px] mx-auto animate-fadein">
      {/* KPIs */}
      <section className="panel overflow-hidden">
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 divide-x divide-y md:divide-y-0 divide-line-faint">
          <div className="px-3 py-2.5">
            <Stat label="ROI total" value={<span className={posNegCls(stats.totalReturnPct ?? 0)}>{stats.totalReturnPct == null ? '—' : fmtPct(stats.totalReturnPct)}</span>} sub="desde o início" />
          </div>
          <div className="px-3 py-2.5">
            <Stat label="PnL realizado" value={<span className={posNegCls(perAsset.reduce((s, r) => s + r.realized, 0))}>{fmtSignedUsd(perAsset.reduce((s, r) => s + r.realized, 0))}</span>} />
          </div>
          <div className="px-3 py-2.5">
            <Stat label="PnL não realizado" value={<span className={posNegCls(perAsset.reduce((s, r) => s + r.unrealized, 0))}>{fmtSignedUsd(perAsset.reduce((s, r) => s + r.unrealized, 0))}</span>} />
          </div>
          <div className="px-3 py-2.5">
            <Stat label="Max drawdown" value={<span className="text-neg-bright">{stats.maxDrawdownPct.toFixed(2)}%</span>} sub="sobre o pico" />
          </div>
          <div className="px-3 py-2.5">
            <Stat label="Volatilidade 30d" value={stats.volatility30dAnn != null ? `${stats.volatility30dAnn.toFixed(1)}%` : '—'} sub="anualizada" />
          </div>
          <div className="px-3 py-2.5">
            <Stat label="Taxa de acerto" value={ts.winRate != null ? `${ts.winRate.toFixed(0)}%` : '—'} sub={`${ts.closedPositions} posição(ões) fechada(s)`} />
          </div>
          <div className="px-3 py-2.5">
            <Stat
              label="Profit factor"
              value={ts.profitFactor == null ? '—' : ts.profitFactor === Infinity ? '∞' : ts.profitFactor.toFixed(2)}
              sub="lucro/precedente"
            />
          </div>
          <div className="px-3 py-2.5">
            <Stat label="Taxas pagas" value={fmtUsd(ts.totalFees)} sub={`${txs.length} operações`} />
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        <div className="xl:col-span-8 space-y-3 min-w-0">
          <Panel
            title="Patrimônio & drawdown"
            actions={
              <Segmented size="sm" options={(Object.keys(RANGE_DAYS) as Range[]).map((r) => ({ value: r, label: r }))} value={range} onChange={setRange} />
            }
            bodyClassName="p-1"
          >
            {rangePoints.length === 0 ? (
              <UnavailableState
                compact
                title="Série indisponível"
                body="Sem histórico de preços acessível para valorar o patrimônio dia a dia. A série é reconstruída quando a exchange responde."
              />
            ) : (
              <>
                <EquityChart points={rangePoints} height={240} />
                <div className="px-3 pt-1 pb-1 border-t border-line-faint">
                  <span className="label">Drawdown (% sobre o pico)</span>
                </div>
                <DrawdownChart points={ddPoints} height={110} />
              </>
            )}
            <p className="px-3 pb-2 text-2xs text-ink-low leading-relaxed">
              Leitura: o drawdown máximo de {stats.maxDrawdownPct.toFixed(2)}% mede a maior queda
              acumulada desde um pico de patrimônio — a profundidade da pior perda não realizada do
              período, já considerando os preços reais do período.
            </p>
          </Panel>

          <Panel title="Retornos diários" subtitle="últimas 90 sessões · barras reais">
            {dailyReturns.length === 0 ? (
              <UnavailableState compact title="Sem retornos suficientes" />
            ) : (
              <>
                <ReturnsBars points={dailyReturns} height={130} />
                <p className="mt-1.5 text-2xs text-ink-low leading-relaxed">
                  Cada barra é a variação do patrimônio em um dia (preços de fechamento reais).
                  Volatilidade anualizada de 30 dias:{' '}
                  <span className="num text-ink-mid">
                    {stats.volatility30dAnn != null ? `${stats.volatility30dAnn.toFixed(1)}%` : '—'}
                  </span>
                  .
                </p>
              </>
            )}
          </Panel>

          <Panel title="PnL por ativo" subtitle="realizado + não realizado" bodyClassName="p-0">
            {perAsset.length === 0 ? (
              <EmptyState title="Sem dados de PnL" className="py-8" />
            ) : (
              <div className="p-3 space-y-1.5">
                {perAsset.map((r) => (
                  <div key={r.asset} className="flex items-center gap-3">
                    <span className="w-12 text-xs font-semibold text-ink-hi shrink-0">{r.asset}</span>
                    <div className="flex-1 flex items-center gap-1.5 min-w-0">
                      <div className="flex-1 flex h-[10px]">
                        <div className="w-1/2 flex justify-end">
                          {r.total < 0 && (
                            <span
                              className="h-full bg-neg/60 rounded-l-[1px]"
                              style={{ width: `${(Math.abs(r.total) / maxAbs) * 100}%` }}
                            />
                          )}
                        </div>
                        <div className="w-1/2">
                          {r.total > 0 && (
                            <span
                              className="h-full block bg-pos/60 rounded-r-[1px]"
                              style={{ width: `${(Math.abs(r.total) / maxAbs) * 100}%` }}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                    <span className={clsx('w-28 text-right text-xs num shrink-0', posNegCls(r.total))}>
                      {fmtSignedUsd(r.total)}
                    </span>
                    <span className="hidden sm:block w-40 text-right text-2xs num text-ink-low shrink-0">
                      real. {fmtSignedUsd(r.realized)} · abst. {fmtSignedUsd(r.unrealized)}
                    </span>
                  </div>
                ))}
                <p className="pt-2 text-2xs text-ink-low leading-relaxed border-t border-line-faint">
                  Resultado combinado do período: <span className={clsx('num', posNegCls(totalPnl))}>{fmtSignedUsd(totalPnl)}</span>. Barras
                  comparativas na mesma escala; realized inclui posições já encerradas.
                </p>
              </div>
            )}
          </Panel>
        </div>

        <div className="xl:col-span-4 space-y-3 min-w-0">
          <Panel title="Exposição por carteira">
            {walletAlloc.length === 0 ? (
              <EmptyState title="Sem exposição" className="py-6" />
            ) : (
              <>
                <AllocationBar
                  height={10}
                  segments={walletAlloc.map((v, i) => ({ label: v.w.label, pct: v.pct, color: allocColor(i) }))}
                />
                <div className="mt-3 space-y-1.5">
                  {walletAlloc.map((v, i) => (
                    <div key={v.w.id} className="flex items-center gap-2 text-2xs num">
                      <span className="h-2 w-2 rounded-[1px] shrink-0" style={{ background: allocColor(i) }} />
                      <span className="text-ink-mid flex-1 truncate">{v.w.label}</span>
                      <span className="text-ink-hi">{fmtUsd(v.value, 0)}</span>
                      <span className="text-ink-faint w-12 text-right">{v.pct.toFixed(1)}%</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Panel>

          <Panel title="Exposição por ativo" bodyClassName="p-0">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <Th>Ativo</Th>
                  <Th align="right">Valor</Th>
                  <Th align="right">Peso</Th>
                  <Th align="right">24h</Th>
                </tr>
              </thead>
              <tbody>
                {perAsset.slice(0, 8).map((r) => {
                  const totalValue = held.reduce((s, p) => s + p.qty * (prices[p.asset] ?? p.avgCost), 0) || 1;
                  return (
                    <Tr key={r.asset}>
                      <Td className="text-xs font-semibold">{r.asset}</Td>
                      <Td mono align="right" className="text-xs">{fmtUsd(r.value, 0)}</Td>
                      <Td mono align="right" className="text-xs text-ink-mid">
                        {((r.value / totalValue) * 100).toFixed(1)}%
                      </Td>
                      <Td align="right">
                        {prices[r.asset] != null && tickers[r.asset] ? (
                          <Delta value={tickers[r.asset].changePct24h} className="text-xs" />
                        ) : (
                          <span className="text-ink-faint text-2xs">—</span>
                        )}
                      </Td>
                    </Tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>

          <Panel title="Desempenho do ATLAS">
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
              <Stat
                label="Resultado acumulado"
                value={<span className={posNegCls(atlas.realizedPnl)}>{fmtSignedUsd(atlas.realizedPnl)}</span>}
              />
              <Stat label="Ciclos executados" value={atlas.cyclesRun} />
              <Stat label="Decisões registradas" value={atlasDecisions.total} sub={`${atlasDecisions.executed} executada(s)`} />
              <Stat label="Compras / vendas" value={`${atlasDecisions.buys} / ${atlasDecisions.sells}`} />
            </div>
            <p className="mt-3 pt-2.5 border-t border-line-faint text-2xs text-ink-low leading-relaxed">
              O ATLAS opera com capital virtual próprio, limites de risco e decisões registradas.
              Resultados podem ser positivos ou negativos — nenhuma estratégia garante lucro.
              Estratégia atual: <Badge tone="steel">{atlas.strategy.replace('_', ' ')}</Badge>
            </p>
          </Panel>

          <Panel title="Notas metodológicas">
            <ul className="text-2xs text-ink-low leading-relaxed space-y-1.5 list-disc pl-4">
              <li>ROI e retornos usam a série reconstruída do ledger com fechamentos diários reais.</li>
              <li>Drawdown considera o pico de patrimônio, não o capital inicial.</li>
              <li>Volatilidade: desvio-padrão dos retornos diários (30d) anualizado por √365.</li>
              <li>Taxa de acerto: posições com PnL realizado positivo sobre as fechadas.</li>
              <li>Dias sem dados de preço são omitidos — nunca interpolados.</li>
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}