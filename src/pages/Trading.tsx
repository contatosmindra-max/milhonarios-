// ─────────────────────────────────────────────────────────────
// TRADING — terminal de negociação simulada.
// Executa contra o PREÇO REAL de mercado. Livro de ofertas e
// negociações provêm da profundidade real da exchange; ordens
// limitadas/stop executam quando o mercado cruza o nível.
// ─────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { Search, XCircle } from 'lucide-react';
import { useKlines, useTickers } from '../hooks/market';
import { FEE_RATE, useStore } from '../lib/store';
import { DEFAULT_ASSETS, fetchDepth, fetchTrades } from '../lib/market/provider';
import type { MarketDepth, MarketTrade, MarketTicker, OrderType, Side, WalletId } from '../lib/types';
import { WALLETS, WALLET_LABEL } from '../lib/types';
import { orderEstimate, validateOrder } from '../lib/engine/orders';
import { reservations } from '../lib/engine/portfolio';
import {
  fmtCompact,
  fmtDateTimeUTC,
  fmtPrice,
  fmtQty,
  fmtSignedUsd,
  fmtTimeUTC,
  fmtUsd,
  posNegCls,
} from '../lib/format';
import { CandleChart } from '../components/charts';
import {
  Badge,
  Button,
  Delta,
  EmptyState,
  Input,
  KV,
  Modal,
  Panel,
  Segmented,
  Select,
  Skeleton,
  SourceBadge,
  Td,
  Th,
  Tooltip,
  Tr,
  UnavailableState,
  usePageTitle,
  useToast,
} from '../components/ui';

const TYPES: { value: OrderType; label: string }[] = [
  { value: 'MARKET', label: 'Market' },
  { value: 'LIMIT', label: 'Limit' },
  { value: 'STOP_LOSS', label: 'Stop Loss' },
  { value: 'TAKE_PROFIT', label: 'Take Profit' },
];

export default function Trading() {
  usePageTitle('Trading');
  const [params] = useSearchParams();
  const toast = useToast();

  const store = useStore();
  const { wallets, positions, orders, placeOrder, cancelOrder, tickOrders } = store;

  const [symbol, setSymbol] = useState<string>(
    (params.get('asset') ?? 'BTC').toUpperCase().replace(/USDT$/, ''),
  );
  const [wallet, setWallet] = useState<WalletId>(
    (params.get('wallet') as WalletId) ?? 'TRADING',
  );
  const [tf, setTf] = useState<'15m' | '1h' | '4h' | '1d'>('1h');
  const [side, setSide] = useState<Side>('BUY');
  const [orderType, setOrderType] = useState<OrderType>('MARKET');
  const [qty, setQty] = useState('');
  const [limitPrice, setLimitPrice] = useState('');
  const [stopPrice, setStopPrice] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [watchQuery, setWatchQuery] = useState('');
  const [watchAll, setWatchAll] = useState<MarketTicker[] | null>(null);

  const { tickers, loading: tickerLoading, empty: tickerEmpty } = useTickers([symbol], 10_000);
  const ticker = tickers[symbol];
  const last = ticker?.last ?? null;
  const { result: kResult, loading: kLoading } = useKlines(symbol, tf, 220);

  const [depth, setDepth] = useState<MarketDepth | null>(null);
  const [trades, setTrades] = useState<MarketTrade[] | null>(null);
  const [depthError, setDepthError] = useState(false);

  // watchlist
  const { tickers: watchTickers } = useTickers(DEFAULT_ASSETS, 15_000);

  useEffect(() => {
    if (watchQuery.trim().length < 2 || watchAll) return;
    import('../lib/market/provider').then(({ fetchAllSymbols }) => {
      fetchAllSymbols().then((rows) => setWatchAll(rows.length ? rows : []));
    });
  }, [watchQuery, watchAll]);

  // depth + trades polling
  const poll = useCallback(async () => {
    const [d, t] = await Promise.all([fetchDepth(symbol), fetchTrades(symbol)]);
    setDepth(d);
    setDepthError(d == null);
    if (t) setTrades(t);
  }, [symbol]);

  useEffect(() => {
    setDepth(null);
    setTrades(null);
    void poll();
    const t = setInterval(poll, 10_000);
    return () => clearInterval(t);
  }, [poll]);

  // executa ordens abertas contra o preço real a cada atualização
  useEffect(() => {
    if (last != null) tickOrders({ [symbol]: last });
  }, [last, symbol, tickOrders]);

  // ao trocar de símbolo, limpa o rascunho da ordem
  useEffect(() => {
    setQty('');
    setLimitPrice('');
    setStopPrice('');
  }, [symbol]);

  // pré-preenche preço limite/stop com o último preço
  useEffect(() => {
    if (last != null) {
      setLimitPrice((v) => (v === '' ? String(last) : v));
      setStopPrice((v) => (v === '' ? String(last) : v));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last]);

  const myPos = positions.filter((p) => p.asset === symbol && p.qty > 0);
  const posQty = myPos.filter((p) => p.wallet === wallet).reduce((s, p) => s + p.qty, 0);
  const allPosQty = myPos.reduce((s, p) => s + p.qty, 0);
  const res = reservations(orders, wallet);
  const reservedSell = res.reservedQty[symbol] ?? 0;
  const sellable = Math.max(0, posQty - reservedSell);
  const cashAvailable = Math.max(0, wallets[wallet] - res.reservedCash);

  const qtyN = parseFloat(qty) || 0;
  const priceForEstimate =
    orderType === 'MARKET' ? last : orderType === 'LIMIT' ? parseFloat(limitPrice) : parseFloat(stopPrice);
  const estimate = orderEstimate(orderType, qtyN, parseFloat(limitPrice), parseFloat(stopPrice), last ?? undefined);
  const feeEstimate = estimate ? estimate.total * FEE_RATE : 0;

  const refPrice = priceForEstimate;

  const submit = () => {
    const err = validateOrder({
      side,
      type: orderType,
      qty: qtyN,
      limitPrice: parseFloat(limitPrice),
      stopPrice: parseFloat(stopPrice),
    });
    if (err) {
      toast.push({ kind: 'error', title: 'Ordem rejeitada', body: err });
      return;
    }
    if (side === 'BUY' && orderType !== 'MARKET' && !limitPrice && !stopPrice) return;
    if (side === 'SELL' && qtyN > sellable + 1e-12) {
      toast.push({
        kind: 'error',
        title: 'Quantidade indisponível',
        body: `Saldo vendável: ${fmtQty(sellable)} ${symbol} (reservas de ordens abertas descontadas).`,
      });
      return;
    }
    if (side === 'BUY' && estimate && estimate.total + feeEstimate > cashAvailable + 1e-9 && orderType === 'MARKET') {
      toast.push({
        kind: 'error',
        title: 'Saldo insuficiente',
        body: `Necessário ~${fmtUsd((estimate?.total ?? 0) + feeEstimate)} · disponível ${fmtUsd(cashAvailable)}.`,
      });
      return;
    }
    setConfirmOpen(true);
  };

  const execute = () => {
    const result = placeOrder({
      wallet,
      asset: symbol,
      side,
      type: orderType,
      qty: qtyN,
      limitPrice: parseFloat(limitPrice) || undefined,
      stopPrice: parseFloat(stopPrice) || undefined,
      lastPrice: last ?? undefined,
    });
    setConfirmOpen(false);
    if (result.ok && result.tx) {
      toast.push({
        kind: 'success',
        title: `Executada · ${side === 'BUY' ? 'COMPRA' : 'VENDA'} ${fmtQty(result.tx.qty)} ${symbol}`,
        body: `Preço ${fmtPrice(result.tx.price)} · total ${fmtUsd(result.tx.total)} · taxa ${fmtUsd(result.tx.fee)} · ${result.tx.ref}`,
      });
      setQty('');
    } else if (result.ok) {
      toast.push({
        kind: 'info',
        title: `Ordem ${orderType === 'MARKET' ? '' : ''}registrada · ${result.order?.ref}`,
        body: 'Acompanhe a execução no painel de ordens abertas — o cruzamento com o preço real dispara o fill.',
      });
      setQty('');
    } else {
      toast.push({ kind: 'error', title: 'Ordem rejeitada', body: result.error });
    }
  };

  const openOrders = orders.filter((o) => o.status === 'OPEN');
  const closedOrders = orders.filter((o) => o.status !== 'OPEN').slice(0, 8);

  const watchRows = useMemo(() => {
    const q = watchQuery.trim().toUpperCase();
    let rows = Object.values(watchTickers);
    if (q.length >= 2 && watchAll) {
      rows = watchAll.filter((t) => t.asset.includes(q) || t.name.toUpperCase().includes(q));
    }
    return rows.slice(0, q.length >= 2 ? 40 : 10);
  }, [watchTickers, watchAll, watchQuery]);

  const depthAgg = useMemo(() => {
    if (!depth) return null;
    const asks = [...depth.asks].slice(0, 14).sort((a, b) => a.price - b.price);
    const bids = [...depth.bids].slice(0, 14).sort((a, b) => b.price - a.price);
    let cumA = 0;
    let cumB = 0;
    const askRows = asks.map((l) => ({ ...l, cum: (cumA += l.qty) }));
    const bidRows = bids.map((l) => ({ ...l, cum: (cumB += l.qty) }));
    const maxCum = Math.max(cumA, cumB) || 1;
    const bestAsk = asks[0]?.price ?? null;
    const bestBid = bids[0]?.price ?? null;
    return { askRows, bidRows, maxCum, bestAsk, bestBid };
  }, [depth]);

  return (
    <div className="p-3 animate-fadein">
      <div className="grid grid-cols-1 xl:grid-cols-[210px_minmax(0,1fr)_320px] gap-3 max-w-[1900px] mx-auto">
        {/* Watchlist */}
        <div className="hidden xl:block min-w-0">
          <Panel title="Watchlist" bodyClassName="p-0" className="h-full">
            <div className="p-2 border-b border-line-faint">
              <div className="relative">
                <Search size={11} className="absolute left-2 top-1/2 -translate-y-1/2 text-ink-faint" />
                <Input
                  value={watchQuery}
                  onChange={(e) => setWatchQuery(e.target.value)}
                  placeholder="Filtrar pares…"
                  className="pl-6 h-6 text-xs"
                />
              </div>
            </div>
            <div className="overflow-y-auto max-h-[calc(100vh-160px)]">
              {watchRows.map((t) => (
                <button
                  key={t.asset}
                  onClick={() => setSymbol(t.asset)}
                  className={clsx(
                    'w-full flex items-center justify-between px-2.5 py-1.5 text-left border-b border-line-faint transition-colors',
                    t.asset === symbol ? 'bg-panel-raised border-l-2 border-l-steel-bright' : 'hover:bg-panel-raised/60 border-l-2 border-l-transparent',
                  )}
                >
                  <span className="text-xs font-medium text-ink-hi">{t.asset}</span>
                  <span className="text-right">
                    <span className="block text-2xs num text-ink-mid">{last != null && t.asset === symbol ? fmtPrice(t.last) : fmtPrice(t.last)}</span>
                    <span className={clsx('block text-2xs num', t.changePct24h >= 0 ? 'text-pos-bright' : 'text-neg-bright')}>
                      {t.changePct24h >= 0 ? '+' : ''}{t.changePct24h.toFixed(2)}%
                    </span>
                  </span>
                </button>
              ))}
              {watchRows.length === 0 && (
                <div className="p-3 text-2xs text-ink-low">Nenhum par encontrado.</div>
              )}
            </div>
          </Panel>
        </div>

        {/* Centro: gráfico + book + trades */}
        <div className="space-y-3 min-w-0">
          <Panel
            title={
              <span className="flex items-center gap-2">
                {symbol}
                <span className="text-ink-faint">/USDT</span>
                {ticker && <SourceBadge source={ticker.source} />}
              </span>
            }
            subtitle={ticker ? fmtDateTimeUTC(ticker.at) + ' UTC' : undefined}
            actions={
              <Segmented
                size="sm"
                options={[
                  { value: '15m', label: '15m' },
                  { value: '1h', label: '1H' },
                  { value: '4h', label: '4H' },
                  { value: '1d', label: '1D' },
                ]}
                value={tf}
                onChange={(v) => setTf(v as typeof tf)}
              />
            }
            bodyClassName="p-1"
          >
            {/* Seletor de símbolo — visível apenas onde a watchlist está oculta */}
            <div className="xl:hidden px-2 pt-1.5 pb-1 flex items-center gap-2">
              <Select
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                className="w-[140px] h-7 text-xs num"
                aria-label="Símbolo"
              >
                {[...new Set([...DEFAULT_ASSETS, symbol])].map((a) => (
                  <option key={a} value={a}>
                    {a}/USDT
                  </option>
                ))}
              </Select>
              <span className="text-2xs text-ink-low num">
                {ticker ? `${fmtPrice(ticker.last)} · ${ticker.changePct24h >= 0 ? '+' : ''}${ticker.changePct24h.toFixed(2)}%` : '—'}
              </span>
            </div>
            {tickerLoading && !ticker ? (
              <Skeleton className="h-[330px] w-full m-2" />
            ) : tickerEmpty ? (
              <UnavailableState
                title="Cotação indisponível"
                body={`Sem dados reais para ${symbol}/USDT. O gráfico e a execução exigem preço da exchange — nada é simulado.`}
              />
            ) : kLoading ? (
              <Skeleton className="h-[330px] w-full m-2" />
            ) : !kResult || kResult.klines.length === 0 ? (
              <UnavailableState compact title="Histórico de candles indisponível" />
            ) : (
              <CandleChart klines={kResult.klines} height={330} />
            )}
            {ticker && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-3 py-2 border-t border-line-faint text-2xs num">
                <span className="num text-md text-ink-hi font-medium">{fmtPrice(ticker.last)}</span>
                <Delta value={ticker.changePct24h} arrow className="text-xs" />
                <span className="text-ink-low">
                  Máx <span className="text-ink-mid">{fmtPrice(ticker.high24h)}</span>
                </span>
                <span className="text-ink-low">
                  Mín <span className="text-ink-mid">{fmtPrice(ticker.low24h)}</span>
                </span>
                <span className="text-ink-low">
                  Vol 24h <span className="text-ink-mid">{fmtCompact(ticker.volumeQuote)}</span>
                </span>
              </div>
            )}
          </Panel>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {/* Livro de ofertas */}
            <Panel title="Livro de ofertas" subtitle="profundidade real" bodyClassName="p-0">
              {!depthAgg ? (
                <div className="p-3">
                  {depthError ? (
                    <UnavailableState compact title="Book indisponível" body="A profundidade não pôde ser obtida agora." />
                  ) : (
                    <div className="space-y-1">
                      {Array.from({ length: 10 }).map((_, i) => (
                        <Skeleton key={i} className="h-4 w-full" />
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-2xs num">
                  <div className="grid grid-cols-3 px-2.5 py-1 text-ink-faint uppercase tracking-wide text-[9px]">
                    <span>Preço</span>
                    <span className="text-right">Qtd</span>
                    <span className="text-right">Acum.</span>
                  </div>
                  {[...depthAgg.askRows].reverse().map((l, i) => (
                    <div key={`a${i}`} className="relative grid grid-cols-3 px-2.5 py-[3px] hover:bg-panel-raised/50">
                      <span className="absolute inset-y-0 right-0 bg-neg/10" style={{ width: `${(l.cum / depthAgg.maxCum) * 100}%` }} />
                      <span className="relative text-neg-bright">{fmtPrice(l.price)}</span>
                      <span className="relative text-right text-ink-mid">{fmtQty(l.qty)}</span>
                      <span className="relative text-right text-ink-faint">{fmtQty(l.cum)}</span>
                    </div>
                  ))}
                  <div className="grid grid-cols-3 px-2.5 py-1 border-y border-line bg-panel-deep/60">
                    <span className="text-ink-mid font-medium">{last != null ? fmtPrice(last) : '—'}</span>
                    <span className="text-right text-ink-faint">
                      spread {depthAgg.bestAsk && depthAgg.bestBid ? fmtPrice(depthAgg.bestAsk - depthAgg.bestBid) : '—'}
                    </span>
                    <span />
                  </div>
                  {depthAgg.bidRows.map((l, i) => (
                    <div key={`b${i}`} className="relative grid grid-cols-3 px-2.5 py-[3px] hover:bg-panel-raised/50">
                      <span className="absolute inset-y-0 right-0 bg-pos/10" style={{ width: `${(l.cum / depthAgg.maxCum) * 100}%` }} />
                      <span className="relative text-pos-bright">{fmtPrice(l.price)}</span>
                      <span className="relative text-right text-ink-mid">{fmtQty(l.qty)}</span>
                      <span className="relative text-right text-ink-faint">{fmtQty(l.cum)}</span>
                    </div>
                  ))}
                  <div className="px-2.5 py-1.5 text-[9px] text-ink-faint border-t border-line-faint">
                    Fonte: order book real {symbol}USDT · coleta {depth ? fmtTimeUTC(depth.at) : ''} UTC
                  </div>
                </div>
              )}
            </Panel>

            {/* Negociações recentes */}
            <Panel title="Negociações" subtitle="últimos negócios" bodyClassName="p-0">
              {!trades ? (
                <div className="p-3 space-y-1">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <Skeleton key={i} className="h-4 w-full" />
                  ))}
                </div>
              ) : trades.length === 0 ? (
                <UnavailableState compact title="Sem negociações recentes" />
              ) : (
                <div className="text-2xs num max-h-[340px] overflow-y-auto">
                  <div className="grid grid-cols-3 px-2.5 py-1 text-ink-faint uppercase tracking-wide text-[9px] sticky top-0 bg-panel">
                    <span>Hora</span>
                    <span className="text-right">Preço</span>
                    <span className="text-right">Qtd</span>
                  </div>
                  {trades.map((t) => (
                    <div key={t.id} className="grid grid-cols-3 px-2.5 py-[3px] hover:bg-panel-raised/50">
                      <span className="text-ink-faint">{fmtTimeUTC(t.ts)}</span>
                      <span className={clsx('text-right', t.isBuyerMaker ? 'text-neg-bright' : 'text-pos-bright')}>
                        {fmtPrice(t.price)}
                      </span>
                      <span className="text-right text-ink-mid">{fmtQty(t.qty)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            {/* Posição do símbolo */}
            <Panel title={`Posição · ${symbol}`} bodyClassName="p-0">
              {myPos.length === 0 ? (
                <EmptyState title="Sem posição aberta" body={`Nenhuma posição de ${symbol} nas suas carteiras.`} className="py-8" />
              ) : (
                <div className="p-2.5 space-y-0.5">
                  {myPos.map((p) => {
                    const unreal = last != null ? (last - p.avgCost) * p.qty : 0;
                    return (
                      <div key={p.wallet} className="border border-line-faint rounded-sm px-2.5 py-2 mb-1.5 bg-panel-deep/40">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-2xs text-ink-mid">{WALLET_LABEL[p.wallet]}</span>
                          <span className={clsx('text-2xs num', posNegCls(unreal))}>{fmtSignedUsd(unreal)}</span>
                        </div>
                        <KV k="Quantidade" v={fmtQty(p.qty)} />
                        <KV k="Preço médio" v={fmtPrice(p.avgCost)} />
                        {last != null && <KV k="Valor" v={fmtUsd(p.qty * last)} />}
                        {p.realizedPnl !== 0 && (
                          <KV k="Realizado" v={<span className={posNegCls(p.realizedPnl)}>{fmtSignedUsd(p.realizedPnl)}</span>} />
                        )}
                      </div>
                    );
                  })}
                  <div className="text-2xs text-ink-faint num">
                    Total em todas as carteiras: {fmtQty(allPosQty)} {symbol}
                  </div>
                </div>
              )}
            </Panel>
          </div>
        </div>

        {/* Direita: ordem + ordens abertas */}
        <div className="space-y-3 min-w-0">
          <Panel title="Nova ordem" subtitle={`taxa simulada ${(FEE_RATE * 100).toFixed(2)}%`} bodyClassName="p-2.5">
            {/* Lado */}
            <div className="grid grid-cols-2 gap-1.5 mb-2.5">
              <button
                onClick={() => setSide('BUY')}
                className={clsx(
                  'h-8 rounded-sm border text-xs font-semibold transition-colors',
                  side === 'BUY'
                    ? 'bg-pos-dim/30 border-pos text-pos-bright'
                    : 'bg-panel-deep border-line text-ink-low hover:text-ink-mid',
                )}
              >
                COMPRAR
              </button>
              <button
                onClick={() => setSide('SELL')}
                className={clsx(
                  'h-8 rounded-sm border text-xs font-semibold transition-colors',
                  side === 'SELL'
                    ? 'bg-neg-dim/30 border-neg text-neg-bright'
                    : 'bg-panel-deep border-line text-ink-low hover:text-ink-mid',
                )}
              >
                VENDER
              </button>
            </div>

            <Segmented
              size="sm"
              className="w-full mb-2.5"
              options={TYPES.map((t) => ({ value: t.value, label: t.label }))}
              value={orderType}
              onChange={(v) => setOrderType(v as OrderType)}
            />

            <div className="space-y-2">
              <div>
                <span className="label mb-1 block">Carteira</span>
                <Select value={wallet} onChange={(e) => setWallet(e.target.value as WalletId)} className="w-full">
                  {WALLETS.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.label} — {fmtUsd(wallets[w.id], 0)}
                    </option>
                  ))}
                </Select>
              </div>

              {(orderType === 'LIMIT' || orderType === 'STOP_LOSS' || orderType === 'TAKE_PROFIT') && (
                <div>
                  <span className="label mb-1 block">
                    {orderType === 'LIMIT' ? 'Preço limite' : 'Preço de disparo'} (USDT)
                  </span>
                  <Input
                    type="number"
                    inputMode="decimal"
                    value={orderType === 'LIMIT' ? limitPrice : stopPrice}
                    onChange={(e) => (orderType === 'LIMIT' ? setLimitPrice(e.target.value) : setStopPrice(e.target.value))}
                    className="num"
                    placeholder={last != null ? fmtPrice(last) : '0.00'}
                  />
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="label">Quantidade ({symbol})</span>
                  <span className="text-2xs text-ink-low num">
                    disp:{' '}
                    {side === 'BUY'
                      ? refPrice
                        ? fmtQty(Math.floor((cashAvailable / (refPrice * (1 + FEE_RATE))) * 10000) / 10000)
                        : '—'
                      : fmtQty(sellable)}
                  </span>
                </div>
                <Input
                  type="number"
                  inputMode="decimal"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="num"
                  placeholder="0.00"
                />
                <div className="grid grid-cols-4 gap-1 mt-1">
                  {[25, 50, 75, 100].map((pct) => (
                    <button
                      key={pct}
                      onClick={() => {
                        if (side === 'BUY') {
                          const p = orderType === 'MARKET' ? last : parseFloat(orderType === 'LIMIT' ? limitPrice : stopPrice);
                          // poder de compra descontando a taxa simulada
                          if (p && p > 0)
                            setQty(String(Math.floor(((cashAvailable * pct) / 100 / (p * (1 + FEE_RATE))) * 10000) / 10000));
                        } else {
                          setQty(String(Math.round(((sellable * pct) / 100) * 10000) / 10000));
                        }
                      }}
                      className="h-5 text-[9px] num text-ink-low bg-panel-deep border border-line rounded-sm hover:text-ink-hi hover:border-line-strong transition-colors"
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="border border-line-faint rounded-sm bg-panel-deep/50 px-2.5 py-2 space-y-1 text-2xs">
                <div className="flex justify-between">
                  <span className="text-ink-low">Preço de referência</span>
                  <span className="num text-ink-hi">
                    {refPrice != null && isFinite(refPrice) ? fmtPrice(refPrice) : last != null && orderType === 'MARKET' ? fmtPrice(last) : '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-low">Valor total</span>
                  <span className="num text-ink-hi">{estimate ? fmtUsd(estimate.total) : '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-low">Taxa estimada</span>
                  <span className="num text-ink-mid">{estimate ? fmtUsd(feeEstimate) : '—'}</span>
                </div>
                <div className="flex justify-between border-t border-line-faint pt-1">
                  <span className="text-ink-low">
                    {side === 'BUY' ? 'Disponível (carteira)' : 'Em posição (carteira)'}
                  </span>
                  <span className="num text-ink-mid">
                    {side === 'BUY' ? fmtUsd(cashAvailable) : `${fmtQty(posQty)} ${symbol}`}
                  </span>
                </div>
              </div>

              <Button
                variant={side === 'BUY' ? 'buy' : 'sell'}
                className="w-full h-8 text-xs font-semibold"
                onClick={submit}
                disabled={!ticker || tickerEmpty}
              >
                {side === 'BUY' ? 'Comprar' : 'Vender'} {symbol}
                {orderType !== 'MARKET' && ' · ' + orderType.replace('_', ' ')}
              </Button>
              <p className="text-[9px] text-ink-faint leading-relaxed">
                Execução simulada contra o último preço real. Ordens Limit/Stop/TP ficam abertas
                até o mercado cruzar o nível — sem envio a corretoras.
              </p>
            </div>
          </Panel>

          <Panel title="Ordens abertas" subtitle={`${openOrders.length} ativa(s)`} bodyClassName="p-0">
            {openOrders.length === 0 ? (
              <div className="px-3 py-4 text-2xs text-ink-low text-center">
                Nenhuma ordem aberta. Ordens Limit, Stop Loss e Take Profit aguardam o mercado.
              </div>
            ) : (
              <div className="max-h-[220px] overflow-y-auto">
                {openOrders.map((o) => (
                  <div key={o.id} className="flex items-center gap-2 px-2.5 py-1.5 border-b border-line-faint text-2xs num">
                    <Badge tone={o.side === 'BUY' ? 'pos' : 'neg'}>{o.side === 'BUY' ? 'C' : 'V'}</Badge>
                    <span className="text-ink-hi font-medium w-10">{o.asset}</span>
                    <span className="text-ink-mid flex-1 truncate">
                      {fmtQty(o.qty)} @ {fmtPrice(o.limitPrice ?? o.stopPrice ?? 0)}
                    </span>
                    <span className="text-ink-faint">{o.type === 'LIMIT' ? 'LMT' : o.type === 'STOP_LOSS' ? 'SL' : 'TP'}</span>
                    <button
                      onClick={() => {
                        cancelOrder(o.id);
                        toast.push({ kind: 'info', title: 'Ordem cancelada', body: o.ref });
                      }}
                      className="text-ink-faint hover:text-neg-bright transition-colors"
                      aria-label="Cancelar ordem"
                      title={`Cancelar ${o.ref}`}
                    >
                      <XCircle size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          {closedOrders.length > 0 && (
            <Panel title="Histórico de ordens" bodyClassName="p-0">
              <div className="max-h-[200px] overflow-y-auto">
                {closedOrders.map((o) => (
                  <div key={o.id} className="flex items-center gap-2 px-2.5 py-1.5 border-b border-line-faint text-2xs num">
                    <Badge
                      tone={o.status === 'FILLED' ? 'pos' : o.status === 'CANCELED' ? 'muted' : 'neg'}
                    >
                      {o.status}
                    </Badge>
                    <span className="text-ink-mid w-10">{o.asset}</span>
                    <span className="text-ink-faint flex-1 truncate">
                      {fmtQty(o.qty)} {o.filledAvg != null ? `@ ${fmtPrice(o.filledAvg)}` : ''}
                    </span>
                    <Tooltip label={fmtDateTimeUTC(o.updatedAt) + ' UTC'}>
                      <span className="text-ink-faint">{fmtDateTimeUTC(o.updatedAt).slice(5, 16)}</span>
                    </Tooltip>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </div>
      </div>

      {/* Confirmação */}
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirmar ordem (simulada)"
        width="max-w-sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
              Revisar
            </Button>
            <Button variant={side === 'BUY' ? 'buy' : 'sell'} onClick={execute} className="h-7">
              Confirmar {side === 'BUY' ? 'compra' : 'venda'}
            </Button>
          </>
        }
      >
        <div className="space-y-0.5 text-xs">
          <KV k="Par" v={`${symbol}/USDT`} />
          <KV k="Operação" v={side === 'BUY' ? 'COMPRA' : 'VENDA'} />
          <KV k="Tipo" v={orderType.replace('_', ' ')} />
          <KV k="Quantidade" v={`${fmtQty(qtyN)} ${symbol}`} />
          <KV k="Preço ref." v={refPrice != null && isFinite(refPrice) ? fmtPrice(refPrice) : 'mercado'} />
          <KV k="Valor total" v={estimate ? fmtUsd(estimate.total) : '—'} />
          <KV k="Taxa simulada" v={estimate ? fmtUsd(feeEstimate) : '—'} />
          <KV k="Carteira" v={WALLET_LABEL[wallet]} />
          {orderType === 'MARKET' ? (
            <p className="pt-2 text-2xs text-ink-low leading-relaxed">
              Execução imediata ao último preço real ({last != null ? fmtPrice(last) : '—'}). A
              posição e os saldos são atualizados imediatamente.
            </p>
          ) : (
            <p className="pt-2 text-2xs text-ink-low leading-relaxed">
              A ordem será registrada e avaliada a cada atualização de preço até o cruzamento do
              nível ou o cancelamento manual.
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
}