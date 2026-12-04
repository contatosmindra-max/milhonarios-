// ─────────────────────────────────────────────────────────────
// DETALHE DO ATIVO — página individual por criptomoeda.
// Candlesticks reais, volume, indicadores técnicos calculados
// sobre o histórico da exchange e posição do usuário.
// ─────────────────────────────────────────────────────────────
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowLeft } from 'lucide-react';
import { useKlines, useTickers } from '../hooks/market';
import { useStore } from '../lib/store';
import type { KlineInterval } from '../lib/types';
import {
  annualizedVol,
  atr,
  ema,
  rsi,
  sma,
} from '../lib/market/indicators';
import {
  fmtCompact,
  fmtDateUTC,
  fmtDateTimeUTC,
  fmtPct,
  fmtPrice,
  fmtQty,
  fmtSignedUsd,
  fmtUsd,
  posNegCls,
} from '../lib/format';
import { CandleChart } from '../components/charts';
import {
  Badge,
  Delta,
  KV,
  Panel,
  Segmented,
  Skeleton,
  SourceBadge,
  Stat,
  Td,
  Th,
  Tr,
  UnavailableState,
  usePageTitle,
} from '../components/ui';

const TIMEFRAMES: { value: KlineInterval; label: string }[] = [
  { value: '15m', label: '15m' },
  { value: '1h', label: '1H' },
  { value: '4h', label: '4H' },
  { value: '1d', label: '1D' },
  { value: '1w', label: '1S' },
];

function interpretation(kind: 'rsi' | 'trend', value: number): string {
  if (kind === 'rsi') {
    if (value >= 70) return 'zona de sobrecompra';
    if (value <= 30) return 'zona de sobrevenda';
    return 'faixa neutra';
  }
  if (value >= 2) return 'tendência de alta consistente';
  if (value > -2) return 'lateralizado';
  return 'tendência de baixa';
}

export default function AssetDetail() {
  const { symbol = 'BTC' } = useParams();
  const asset = symbol.toUpperCase().replace(/USDT$/, '');
  usePageTitle(`${asset}/USDT`);

  const { tickers, loading: tickerLoading, empty } = useTickers([asset], 15_000);
  const ticker = tickers[asset];

  const [tf, setTf] = useState<KlineInterval>('1d');
  const { result, loading: kLoading, refresh } = useKlines(asset, tf, 300);
  const daily = useKlines(asset, '1d', 300);

  const positions = useStore((s) => s.positions);
  const myPositions = positions.filter((p) => p.asset === asset && p.qty > 0);

  const indicators = useMemo(() => {
    const klines = daily.result?.klines ?? [];
    if (klines.length < 60) return null;
    const closes = klines.map((k) => k.close);
    return {
      rsi14: rsi(closes, 14),
      ema20: ema(closes, 20),
      ema50: ema(closes, 50),
      sma200: sma(closes, 200),
      atr14: atr(klines, 14),
      volAnn: annualizedVol(closes, 30),
      last: closes[closes.length - 1],
    };
  }, [daily.result]);

  const dailyHistory = useMemo(() => {
    const klines = daily.result?.klines ?? [];
    const rows = [];
    for (let i = klines.length - 1; i >= Math.max(0, klines.length - 15); i--) {
      const k = klines[i];
      const prev = klines[i - 1];
      rows.push({ k, changePct: prev ? ((k.close - prev.close) / prev.close) * 100 : null });
    }
    return rows;
  }, [daily.result]);

  const positionSummary = useMemo(() => {
    if (myPositions.length === 0 || !ticker) return null;
    const qty = myPositions.reduce((s, p) => s + p.qty, 0);
    const cost = myPositions.reduce((s, p) => s + p.avgCost * p.qty, 0);
    const value = qty * ticker.last;
    return { qty, avg: cost / qty, value, pnl: value - cost, pnlPct: ((value - cost) / cost) * 100 };
  }, [myPositions, ticker]);

  if (tickerLoading && !ticker) {
    return (
      <div className="p-3 max-w-[1500px] mx-auto space-y-3">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-[380px] w-full" />
      </div>
    );
  }

  if (empty && !ticker) {
    return (
      <div className="p-3 max-w-[1500px] mx-auto animate-fadein">
        <Link to="/markets" className="inline-flex items-center gap-1.5 text-2xs text-ink-low hover:text-ink-mid mb-3 transition-colors">
          <ArrowLeft size={11} /> Markets
        </Link>
        <Panel>
          <UnavailableState
            title={`Sem dados para ${asset}/USDT`}
            body="A cotação não pôde ser obtida nas fontes públicas configuradas. Nenhum preço é simulado. Verifique a conexão ou tente mais tarde."
            onRetry={refresh}
          />
        </Panel>
      </div>
    );
  }

  return (
    <div className="p-3 space-y-3 max-w-[1500px] mx-auto animate-fadein">
      <Link to="/markets" className="inline-flex items-center gap-1.5 text-2xs text-ink-low hover:text-ink-mid transition-colors">
        <ArrowLeft size={11} /> Central de mercado
      </Link>

      {/* Cabeçalho do ativo */}
      <section className="panel px-3 py-3">
        <div className="flex flex-wrap items-start gap-x-8 gap-y-3">
          <div className="min-w-[220px]">
            <div className="flex items-center gap-2">
              <span className="h-7 w-7 rounded-sm bg-panel-raised border border-line flex items-center justify-center text-[10px] font-bold num text-ink-mid">
                {asset.slice(0, 3)}
              </span>
              <div>
                <h2 className="text-md font-semibold text-ink-hi leading-tight">
                  {asset}
                  <span className="text-ink-faint font-normal">/USDT</span>
                </h2>
                <span className="text-2xs text-ink-low">{ticker?.name ?? asset}</span>
              </div>
              {ticker && <SourceBadge source={ticker.source} />}
            </div>
            <div className="num text-2xl font-medium mt-2 tracking-tight">
              {ticker ? fmtPrice(ticker.last) : <Skeleton className="h-7 w-36 inline-block" />}
            </div>
            {ticker && (
              <div className="flex items-center gap-2 mt-0.5">
                <Delta value={ticker.changePct24h} arrow className="text-xs" />
                <span className="text-2xs text-ink-low">24h</span>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-8 gap-y-2 flex-1">
            <Stat label="Máx 24h" value={ticker ? fmtPrice(ticker.high24h) : '—'} />
            <Stat label="Mín 24h" value={ticker ? fmtPrice(ticker.low24h) : '—'} />
            <Stat label="Volume 24h" value={ticker ? fmtCompact(ticker.volumeQuote) : '—'} sub={ticker?.source === 'BINANCE' ? 'USDT negociados' : 'via CoinGecko'} />
            <Stat label="Market Cap" value={ticker?.marketCap ? fmtCompact(ticker.marketCap) : '—'} sub={ticker?.marketCap ? undefined : 'fonte CoinGecko'} />
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        {/* Gráfico */}
        <div className="xl:col-span-9 min-w-0">
          <Panel
            title={`${asset}/USDT · candles`}
            subtitle={result ? `${result.klines.length} barras · ${result.source === 'CACHE' ? 'cache local' : result.source}` : undefined}
            actions={
              <Segmented
                size="sm"
                options={TIMEFRAMES.map((t) => ({ value: t.value, label: t.label }))}
                value={tf}
                onChange={(v) => setTf(v as KlineInterval)}
              />
            }
            bodyClassName="p-1"
          >
            {kLoading ? (
              <Skeleton className="h-[380px] w-full m-2" />
            ) : !result || result.klines.length === 0 ? (
              <UnavailableState
                title="Histórico indisponível"
                body="Não foi possível carregar os candles para este par e período. O gráfico só é desenhado com dados reais da exchange."
                onRetry={refresh}
              />
            ) : (
              <>
                <CandleChart klines={result.klines} height={380} />
                {result.stale && (
                  <div className="px-3 pb-2 text-2xs text-warn num">
                    ▲ Exibindo cache local de {fmtDateTimeUTC(result.at)} UTC — exchange indisponível no momento.
                  </div>
                )}
              </>
            )}
          </Panel>
        </div>

        {/* Painel lateral */}
        <div className="xl:col-span-3 space-y-3 min-w-0">
          {positionSummary && ticker && (
            <Panel title="Sua posição" subtitle={myPositions.map((p) => p.wallet.replace('_', ' ')).join(' · ')}>
              <KV k="Quantidade" v={fmtQty(positionSummary.qty)} />
              <KV k="Preço médio" v={fmtPrice(positionSummary.avg)} />
              <KV k="Último preço" v={fmtPrice(ticker.last)} />
              <KV k="Valor de mercado" v={fmtUsd(positionSummary.value)} />
              <KV
                k="PnL não realizado"
                v={
                  <span className={posNegCls(positionSummary.pnl)}>
                    {fmtSignedUsd(positionSummary.pnl)} ({fmtPct(positionSummary.pnlPct)})
                  </span>
                }
              />
            </Panel>
          )}

          <Panel title="Indicadores técnicos" subtitle="calculados sobre candles diários reais">
            {!indicators ? (
              <div className="text-2xs text-ink-low leading-relaxed">
                Histórico insuficiente (mínimo de 60 barras diárias) para calcular indicadores com
                responsabilidade.
              </div>
            ) : (
              <div className="space-y-0.5">
                <KV
                  k="RSI (14)"
                  v={
                    <span className={clsx(indicators.rsi14 != null && indicators.rsi14 >= 70 ? 'text-neg-bright' : indicators.rsi14 != null && indicators.rsi14 <= 30 ? 'text-pos-bright' : 'text-ink-hi')}>
                      {indicators.rsi14?.toFixed(1) ?? '—'}
                    </span>
                  }
                />
                {indicators.rsi14 != null && (
                  <div className="text-2xs text-ink-low pb-1.5 border-b border-line-faint">
                    {interpretation('rsi', indicators.rsi14)}
                  </div>
                )}
                <KV k="EMA 20" v={indicators.ema20 ? fmtPrice(indicators.ema20) : '—'} />
                <KV k="EMA 50" v={indicators.ema50 ? fmtPrice(indicators.ema50) : '—'} />
                <KV k="SMA 200" v={indicators.sma200 ? fmtPrice(indicators.sma200) : '—'} />
                {indicators.ema20 && indicators.ema50 && (
                  <div className="text-2xs text-ink-low pb-1.5 border-b border-line-faint">
                    {interpretation(
                      'trend',
                      ((indicators.ema20 - indicators.ema50) / indicators.ema50) * 100,
                    )}
                  </div>
                )}
                <KV
                  k="ATR (14)"
                  v={indicators.atr14 ? `${fmtPrice(indicators.atr14)} (${((indicators.atr14 / indicators.last) * 100).toFixed(2)}%)` : '—'}
                />
                <KV k="Volatilidade 30d (a.a.)" v={indicators.volAnn != null ? `${indicators.volAnn.toFixed(1)}%` : '—'} />
              </div>
            )}
          </Panel>

          <Panel title="Origem dos dados">
            <div className="text-2xs text-ink-low leading-relaxed space-y-1">
              <p>
                Cotações e candles: API pública da Binance (par {asset}USDT). Fallback: CoinGecko.
              </p>
              <p>
                Indicadores: calculados localmente sobre os fechamentos diários retornados pela
                exchange — nenhum valor é estimado.
              </p>
              {ticker && (
                <p className="num text-ink-mid">Coleta: {fmtDateTimeUTC(ticker.at)} UTC</p>
              )}
            </div>
          </Panel>
        </div>
      </div>

      {/* Histórico diário */}
      <Panel title="Histórico diário" subtitle="últimas 14 sessões · fonte exchange" bodyClassName="p-0">
        {dailyHistory.length === 0 ? (
          <div className="p-3">
            <UnavailableState compact title="Histórico indisponível" onRetry={refresh} />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[720px]">
              <thead>
                <tr>
                  <Th>Data (UTC)</Th>
                  <Th align="right">Abertura</Th>
                  <Th align="right">Máxima</Th>
                  <Th align="right">Mínima</Th>
                  <Th align="right">Fechamento</Th>
                  <Th align="right">Volume</Th>
                  <Th align="right">Variação</Th>
                </tr>
              </thead>
              <tbody>
                {dailyHistory.map(({ k, changePct }) => (
                  <Tr key={k.time}>
                    <Td mono className="text-xs text-ink-mid">{fmtDateUTC(k.time)}</Td>
                    <Td mono align="right" className="text-xs">{fmtPrice(k.open)}</Td>
                    <Td mono align="right" className="text-xs text-ink-mid">{fmtPrice(k.high)}</Td>
                    <Td mono align="right" className="text-xs text-ink-mid">{fmtPrice(k.low)}</Td>
                    <Td mono align="right" className={clsx('text-xs', k.close >= k.open ? 'text-pos-bright' : 'text-neg-bright')}>
                      {fmtPrice(k.close)}
                    </Td>
                    <Td mono align="right" className="text-xs text-ink-mid">{fmtCompact(k.volume)}</Td>
                    <Td align="right">
                      {changePct == null ? <span className="text-2xs text-ink-faint">—</span> : <Delta value={changePct} className="text-xs" />}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-3 py-2 border-t border-line-faint text-2xs text-ink-low num">
          {daily.result ? `Fonte: ${daily.result.source === 'CACHE' ? 'cache local' : daily.result.source} · coletado em ${fmtDateTimeUTC(daily.result.at)} UTC` : '—'}
          {daily.result?.source === 'COINGECKO' && (
            <Badge tone="steel" className="ml-2">FALLBACK</Badge>
          )}
        </div>
      </Panel>
    </div>
  );
}