// ─────────────────────────────────────────────────────────────
// MARKETS — central de acompanhamento de criptomoedas.
// Cotações reais (Binance, fallback CoinGecko). Pesquisa amplia
// para todos os pares USDT com liquidez. Indisponibilidade é
// exibida como estado — nunca dados fictícios.
// ─────────────────────────────────────────────────────────────
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowRight, Search } from 'lucide-react';
import { useTickers } from '../hooks/market';
import { DEFAULT_ASSETS, fetchAllSymbols } from '../lib/market/provider';
import type { MarketTicker } from '../lib/types';
import { fmtCompact, fmtDateTimeUTC, fmtPrice, timeAgo } from '../lib/format';
import { Sparkline } from '../components/charts';
import { useKlines } from '../hooks/market';
import {
  Badge,
  Delta,
  EmptyState,
  Input,
  Panel,
  Segmented,
  Select,
  Skeleton,
  Td,
  Th,
  Tr,
  UnavailableState,
  usePageTitle,
} from '../components/ui';

type SortKey = 'volume' | 'change' | 'price' | 'symbol';
type FilterKey = 'all' | 'gainers' | 'losers' | 'large';

function AssetSpark({ asset }: { asset: string }) {
  const { result, loading } = useKlines(asset, '1d', 8);
  if (loading) return <Skeleton className="h-[22px] w-[72px] inline-block" />;
  if (!result || result.klines.length < 2) return <span className="text-2xs text-ink-faint">—</span>;
  return <Sparkline closes={result.klines.map((k) => k.close)} width={72} height={22} />;
}

export default function Markets() {
  usePageTitle('Markets');
  const { tickers, loading, empty, lastAt, refresh } = useTickers(DEFAULT_ASSETS, 15_000);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('volume');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [allSymbols, setAllSymbols] = useState<MarketTicker[] | null>(null);
  const [loadingAll, setLoadingAll] = useState(false);
  const [allError, setAllError] = useState(false);

  // Carrega o universo completo apenas quando o usuário pesquisa
  useEffect(() => {
    if (query.trim().length < 2 || allSymbols || loadingAll) return;
    setLoadingAll(true);
    setAllError(false);
    fetchAllSymbols()
      .then((rows) => {
        if (rows.length === 0) setAllError(true);
        setAllSymbols(rows);
      })
      .finally(() => setLoadingAll(false));
  }, [query, allSymbols, loadingAll]);

  const universe = useMemo(() => {
    const q = query.trim().toUpperCase();
    const base = Object.values(tickers);
    if (q.length < 2 || !allSymbols) return base;
    const merged = new Map<string, MarketTicker>();
    for (const t of allSymbols) merged.set(t.asset, t);
    for (const t of base) merged.set(t.asset, t);
    return [...merged.values()].filter(
      (t) => t.asset.includes(q) || t.name.toUpperCase().includes(q),
    );
  }, [tickers, query, allSymbols]);

  const rows = useMemo(() => {
    let list = universe;
    if (filter === 'gainers') list = list.filter((t) => t.changePct24h > 0);
    if (filter === 'losers') list = list.filter((t) => t.changePct24h < 0);
    if (filter === 'large') list = list.filter((t) => t.volumeQuote >= 100e6);
    const sorted = [...list];
    switch (sort) {
      case 'change':
        sorted.sort((a, b) => b.changePct24h - a.changePct24h);
        break;
      case 'price':
        sorted.sort((a, b) => b.last - a.last);
        break;
      case 'symbol':
        sorted.sort((a, b) => a.asset.localeCompare(b.asset));
        break;
      default:
        sorted.sort((a, b) => b.volumeQuote - a.volumeQuote);
    }
    return sorted;
  }, [universe, filter, sort]);

  const sourceLabel: string = universe[0]?.source ?? '—';

  return (
    <div className="p-3 space-y-3 max-w-[1720px] mx-auto animate-fadein">
      <Panel bodyClassName="p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px] max-w-[360px]">
            <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-ink-faint" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Pesquisar ativo (ex.: BTC, sol, chain…) — todos os pares USDT"
              className="pl-7"
            />
          </div>
          <Segmented
            size="sm"
            options={[
              { value: 'all', label: 'Todos' },
              { value: 'gainers', label: 'Altas' },
              { value: 'losers', label: 'Quedas' },
              { value: 'large', label: 'Vol ≥ $100M' },
            ]}
            value={filter}
            onChange={(v) => setFilter(v as FilterKey)}
          />
          <div className="flex items-center gap-1.5 ml-auto">
            <span className="label hidden sm:block">Ordenar</span>
            <Select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="w-[150px]">
              <option value="volume">Volume 24h</option>
              <option value="change">Variação 24h</option>
              <option value="price">Preço</option>
              <option value="symbol">Símbolo</option>
            </Select>
          </div>
        </div>
        {loadingAll && (
          <div className="mt-2 text-2xs text-ink-low num">carregando universo de pares USDT…</div>
        )}
        {allError && query.trim().length >= 2 && (
          <div className="mt-2 text-2xs text-warn num">
            Pesquisa ampliadora indisponível — exibindo apenas os ativos padrão.
          </div>
        )}
      </Panel>

      <Panel
        title="Ativos monitorados"
        subtitle={`${rows.length} resultado(s)`}
        actions={
          lastAt ? (
            <span className="text-2xs text-ink-low num">
              fonte {sourceLabel} · {timeAgo(lastAt)}
            </span>
          ) : undefined
        }
        bodyClassName="p-0"
      >
        {loading ? (
          <div className="p-3 space-y-1.5">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        ) : empty && !allSymbols ? (
          <div className="p-3">
            <UnavailableState
              title="Central de mercado indisponível"
              body="As fontes públicas de cotações (Binance, CoinGecko) não responderam. Por integridade de dados, nenhum preço é exibido ou inventado. Tente novamente em instantes."
              onRetry={refresh}
            />
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Search}
            title="Nenhum ativo encontrado"
            body={`Nada corresponde a "${query}" com os filtros atuais.`}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[860px]">
              <thead>
                <tr>
                  <Th className="w-10" align="right">#</Th>
                  <Th>Ativo</Th>
                  <Th align="right">Último (USDT)</Th>
                  <Th align="right">24h %</Th>
                  <Th align="right">Máx 24h</Th>
                  <Th align="right">Mín 24h</Th>
                  <Th align="right">Volume 24h</Th>
                  <Th align="right">Market Cap</Th>
                  <Th align="center">7 dias</Th>
                  <Th className="w-8" />
                </tr>
              </thead>
              <tbody>
                {rows.map((t, i) => (
                  <Tr key={t.asset} onClick={undefined}>
                    <Td mono align="right" className="text-ink-faint text-2xs">
                      {i + 1}
                    </Td>
                    <Td>
                      <Link to={`/asset/${t.asset}`} className="flex items-center gap-2.5 group">
                        <span className="h-6 w-6 rounded-sm bg-panel-raised border border-line flex items-center justify-center text-[9px] font-bold num text-ink-mid group-hover:text-pos-bright transition-colors">
                          {t.asset.slice(0, 3)}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs font-semibold text-ink-hi group-hover:text-pos-bright transition-colors">
                            {t.asset}
                            <span className="text-ink-faint font-normal">/USDT</span>
                          </span>
                          <span className="block text-2xs text-ink-low truncate max-w-[140px]">{t.name}</span>
                        </span>
                      </Link>
                    </Td>
                    <Td mono align="right" className="text-xs">
                      {fmtPrice(t.last)}
                    </Td>
                    <Td align="right">
                      <Delta value={t.changePct24h} className="text-xs" arrow />
                    </Td>
                    <Td mono align="right" className="text-xs text-ink-mid">
                      {fmtPrice(t.high24h)}
                    </Td>
                    <Td mono align="right" className="text-xs text-ink-mid">
                      {fmtPrice(t.low24h)}
                    </Td>
                    <Td mono align="right" className="text-xs">
                      {fmtCompact(t.volumeQuote)}
                    </Td>
                    <Td mono align="right" className="text-xs text-ink-mid">
                      {t.marketCap ? fmtCompact(t.marketCap) : <span className="text-ink-faint" title="Disponível via CoinGecko">—</span>}
                    </Td>
                    <Td align="center">
                      <AssetSpark asset={t.asset} />
                    </Td>
                    <Td align="center">
                      <Link
                        to={`/asset/${t.asset}`}
                        className="text-ink-faint hover:text-ink-hi transition-colors inline-flex"
                        aria-label={`Abrir ${t.asset}`}
                      >
                        <ArrowRight size={12} />
                      </Link>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex items-center justify-between px-3 py-2 border-t border-line-faint text-2xs text-ink-low">
          <span className="num">
            Última coleta: {lastAt ? fmtDateTimeUTC(lastAt) + ' UTC' : '—'}
          </span>
          <span className="flex items-center gap-2">
            {sourceLabel !== '—' && <Badge tone={sourceLabel === 'BINANCE' ? 'pos' : 'steel'}>{sourceLabel}</Badge>}
            Market cap via CoinGecko quando disponível
          </span>
        </div>
      </Panel>
    </div>
  );
}