// ─────────────────────────────────────────────────────────────
// STUDIO — composição de imagens da plataforma.
// Modelos profissionais renderizam dados reais da simulação com
// a identidade visual do terminal e marca obrigatória de
// SIMULAÇÃO. Exportação PNG nas resoluções padrão.
// ─────────────────────────────────────────────────────────────
import { useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { Download, Loader2 } from 'lucide-react';
import { toPng } from 'html-to-image';
import { useTickers } from '../hooks/market';
import { useEquitySeries } from '../hooks/useEquity';
import { useStore } from '../lib/store';
import { DEFAULT_ASSETS } from '../lib/market/provider';
import { STRATEGIES } from '../lib/atlas/strategies';
import { WALLET_LABEL } from '../lib/types';
import {
  fmtDateTimeUTC,
  fmtPct,
  fmtPrice,
  fmtQty,
  fmtSignedUsd,
  fmtUsd,
} from '../lib/format';
import { drawdownSeries } from '../lib/market/indicators';
import {
  Badge,
  Button,
  Panel,
  Skeleton,
  usePageTitle,
  useToast,
} from '../components/ui';

type TemplateId =
  | 'portfolio'
  | 'performance'
  | 'history'
  | 'market'
  | 'atlas'
  | 'evolution';

type SizeId = 'story' | 'landscape' | 'square';

const TEMPLATES: { id: TemplateId; name: string; desc: string }[] = [
  { id: 'portfolio', name: 'Portfolio Overview', desc: 'Patrimônio consolidado e alocação' },
  { id: 'performance', name: 'Crypto Performance', desc: 'Desempenho 24h dos ativos' },
  { id: 'history', name: 'Trading History', desc: 'Últimas operações registradas' },
  { id: 'market', name: 'Market Analysis', desc: 'Panorama da central de mercado' },
  { id: 'atlas', name: 'ATLAS Report', desc: 'Relatório do sistema autônomo' },
  { id: 'evolution', name: 'Wealth Evolution', desc: 'Evolução do patrimônio no período' },
];

const SIZES: { id: SizeId; name: string; w: number; h: number }[] = [
  { id: 'story', name: 'Story · 1080×1920', w: 1080, h: 1920 },
  { id: 'landscape', name: 'Wide · 1920×1080', w: 1920, h: 1080 },
  { id: 'square', name: 'Square · 1080×1080', w: 1080, h: 1080 },
];

// Paleta do terminal (valores fixos para composição exportada)
const T = {
  bg: '#0A0D11',
  panel: '#0F1319',
  raised: '#141A21',
  line: '#1C232D',
  lineStrong: '#28313D',
  hi: '#E7EAEE',
  mid: '#9AA4B2',
  low: '#616D7C',
  faint: '#3D4653',
  pos: '#3EC587',
  neg: '#E06060',
  steel: '#8CA3C0',
  warn: '#D9A62E',
};

const ALLOC = ['#5E7189', '#3EC587', '#8CA3C0', '#2FA36C', '#616D7C', '#D9A62E', '#4A5A70'];

function Brand({ scale }: { scale: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 * scale }}>
      <svg width={26 * scale} height={26 * scale} viewBox="0 0 32 32">
        <rect width="32" height="32" rx="5" fill="#12171D" stroke="#28313D" />
        <rect x="7" y="12" width="4" height="10" fill="#3EC587" />
        <rect x="8.3" y="8" width="1.4" height="18" fill="#3EC587" />
        <rect x="14" y="16" width="4" height="8" fill="#E06060" />
        <rect x="15.3" y="12" width="1.4" height="16" fill="#E06060" />
        <rect x="21" y="10" width="4" height="8" fill="#8CA3C0" />
        <rect x="22.3" y="7" width="1.4" height="14" fill="#8CA3C0" />
      </svg>
      <div style={{ fontFamily: 'Inter Variable, Inter, sans-serif' }}>
        <div style={{ fontSize: 15 * scale, fontWeight: 700, letterSpacing: 2.4 * scale, color: T.hi }}>
          WEALTH<span style={{ color: T.low, fontWeight: 400 }}>TERMINAL</span>
        </div>
      </div>
    </div>
  );
}

interface StudioData {
  account: string;
  equity: number;
  cash: number;
  invested: number;
  unrealized: number;
  dayPct: number | null;
  tickers: Record<string, { asset: string; last: number; changePct24h: number; volumeQuote: number }>;
  positions: { asset: string; qty: number; value: number; weight: number; unrealized: number }[];
  txs: { ts: number; asset: string; side: string; qty: number; price: number; total: number }[];
  atlas: {
    enabled: boolean;
    strategy: string;
    capitalUsdt: number;
    realizedPnl: number;
    cyclesRun: number;
    wallet: string;
  };
  decisions: { ts: number; asset: string; action: string; status: string; reason: string }[];
  series: { ts: number; equity: number }[];
  mdd: number;
  generatedAt: number;
}

function useStudioData(): { data: StudioData | null; loading: boolean } {
  const { tickers, loading: tLoading } = useTickers(DEFAULT_ASSETS, 60_000);
  const { points, stats, loading: eLoading } = useEquitySeries(
    useMemo(() => {
      const m: Record<string, number> = {};
      for (const t of Object.values(tickers)) m[t.asset] = t.last;
      return m;
    }, [tickers]),
  );
  const account = useStore((s) => s.account);
  const wallets = useStore((s) => s.wallets);
  const positions = useStore((s) => s.positions);
  const txs = useStore((s) => s.txs);
  const atlas = useStore((s) => s.atlas);
  const decisions = useStore((s) => s.decisions);

  const loading = tLoading || eLoading;

  const data = useMemo<StudioData | null>(() => {
    if (loading) return null;
    const held = positions.filter((p) => p.qty > 0);
    const cash = Object.values(wallets).reduce((a, b) => a + b, 0);
    let investedValue = 0;
    let unrealized = 0;
    const byAsset = new Map<string, { qty: number; value: number; unrealized: number }>();
    for (const p of held) {
      const last = tickers[p.asset]?.last ?? p.avgCost;
      const value = p.qty * last;
      investedValue += value;
      unrealized += value - p.avgCost * p.qty;
      const cur = byAsset.get(p.asset) ?? { qty: 0, value: 0, unrealized: 0 };
      cur.qty += p.qty;
      cur.value += value;
      cur.unrealized += value - p.avgCost * p.qty;
      byAsset.set(p.asset, cur);
    }
    const total = investedValue + cash || 1;
    const series = points.map((p) => ({ ts: p.ts, equity: p.equity }));
    const dd = drawdownSeries(series.map((p) => p.equity));
    void dd;
    return {
      account: account?.id ?? '—',
      equity: cash + investedValue,
      cash,
      invested: investedValue,
      unrealized,
      dayPct: stats.dailyReturnPct,
      tickers: Object.fromEntries(
        Object.values(tickers).map((t) => [
          t.asset,
          { asset: t.asset, last: t.last, changePct24h: t.changePct24h, volumeQuote: t.volumeQuote },
        ]),
      ),
      positions: [...byAsset.entries()]
        .map(([asset, v]) => ({ asset, qty: v.qty, value: v.value, weight: (v.value / total) * 100, unrealized: v.unrealized }))
        .sort((a, b) => b.value - a.value),
      txs: [...txs].sort((a, b) => b.ts - a.ts).slice(0, 8).map((t) => ({ ts: t.ts, asset: t.asset, side: t.side, qty: t.qty, price: t.price, total: t.total })),
      atlas: {
        enabled: atlas.enabled,
        strategy: STRATEGIES.find((s) => s.id === atlas.strategy)?.name ?? atlas.strategy,
        capitalUsdt: atlas.capitalUsdt,
        realizedPnl: atlas.realizedPnl,
        cyclesRun: atlas.cyclesRun,
        wallet: WALLET_LABEL[atlas.wallet],
      },
      decisions: decisions.slice(0, 4).map((d) => ({ ts: d.ts, asset: d.asset, action: d.action, status: d.status, reason: d.reason })),
      series,
      mdd: stats.maxDrawdownPct,
      generatedAt: Date.now(),
    };
  }, [loading, tickers, positions, wallets, txs, atlas, decisions, account, points, stats]);

  return { data, loading };
}

// ── Composições ──────────────────────────────────────────────

function Frame({
  w,
  h,
  scale,
  title,
  subtitle,
  children,
}: {
  w: number;
  h: number;
  scale: number;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const mono = "'JetBrains Mono', monospace";
  const sans = "'Inter Variable', Inter, sans-serif";
  return (
    <div
      style={{
        width: w,
        height: h,
        background: T.bg,
        color: T.hi,
        fontFamily: sans,
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* moldura técnica */}
      <div style={{ position: 'absolute', inset: 14 * scale, border: `1px solid ${T.line}`, borderRadius: 4, pointerEvents: 'none' }} />
      <div style={{ padding: 34 * scale, display: 'flex', flexDirection: 'column', height: '100%', gap: 18 * scale }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <Brand scale={scale} />
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 12 * scale, letterSpacing: 1.6 * scale, color: T.mid, textTransform: 'uppercase', fontWeight: 600 }}>
              {title}
            </div>
            {subtitle && (
              <div style={{ fontFamily: mono, fontSize: 10.5 * scale, color: T.low, marginTop: 3 * scale }}>
                {subtitle}
              </div>
            )}
          </div>
        </header>
        <main style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 14 * scale }}>{children}</main>
        <footer
          style={{
            borderTop: `1px solid ${T.line}`,
            paddingTop: 12 * scale,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontFamily: mono,
            fontSize: 9.5 * scale,
            color: T.faint,
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 * scale }}>
            <span
              style={{
                border: `1px solid ${T.warn}`,
                color: T.warn,
                padding: `${2 * scale}px ${7 * scale}px`,
                borderRadius: 2,
                fontSize: 9 * scale,
                letterSpacing: 1.2 * scale,
                fontWeight: 700,
              }}
            >
              SIMULAÇÃO
            </span>
            valores virtuais · nenhum valor real envolvido
          </span>
          <span>WEALTH TERMINAL · dados: Binance / CoinGecko</span>
        </footer>
      </div>
    </div>
  );
}

function Kpi({ label, value, tone, scale, mono = true }: { label: string; value: string; tone?: 'pos' | 'neg' | 'hi' | 'mid'; scale: number; mono?: boolean }) {
  const color = tone === 'pos' ? T.pos : tone === 'neg' ? T.neg : tone === 'mid' ? T.mid : T.hi;
  return (
    <div style={{ background: T.panel, border: `1px solid ${T.line}`, borderRadius: 3, padding: `${12 * scale}px ${14 * scale}px`, flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 9.5 * scale, letterSpacing: 1.4 * scale, color: T.low, textTransform: 'uppercase', fontWeight: 600 }}>
        {label}
      </div>
      <div
        style={{
          fontFamily: mono ? "'JetBrains Mono', monospace" : undefined,
          fontSize: 19 * scale,
          fontWeight: 600,
          color,
          marginTop: 5 * scale,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {value}
      </div>
    </div>
  );
}

function TableBlock({
  head,
  rows,
  scale,
  mono = true,
}: {
  head: string[];
  rows: { cells: string[]; colors?: (string | undefined)[] }[];
  scale: number;
  mono?: boolean;
}) {
  const grid = `grid-template-columns: ${head.map((_, i) => (i === 0 ? '1.4fr' : '1fr')).join(' ')}`;
  return (
    <div style={{ background: T.panel, border: `1px solid ${T.line}`, borderRadius: 3, overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'grid', gridTemplateColumns: grid, padding: `${9 * scale}px ${14 * scale}px`, borderBottom: `1px solid ${T.line}`, fontSize: 9 * scale, letterSpacing: 1.2 * scale, color: T.low, textTransform: 'uppercase', fontWeight: 600 }}>
        {head.map((h, i) => (
          <span key={i} style={{ textAlign: i === 0 ? 'left' : 'right' }}>{h}</span>
        ))}
      </div>
      <div style={{ overflow: 'hidden', flex: 1 }}>
        {rows.map((r, i) => (
          <div
            key={i}
            style={{
              display: 'grid',
              gridTemplateColumns: grid,
              padding: `${8 * scale}px ${14 * scale}px`,
              borderBottom: i < rows.length - 1 ? `1px solid ${T.line}` : 'none',
              fontSize: 11.5 * scale,
              fontFamily: mono ? "'JetBrains Mono', monospace" : undefined,
            }}
          >
            {r.cells.map((c, j) => (
              <span
                key={j}
                style={{
                  textAlign: j === 0 ? 'left' : 'right',
                  color: r.colors?.[j] ?? (j === 0 ? T.hi : T.mid),
                  fontWeight: j === 0 ? 600 : 400,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {c}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function EvolutionSvg({ series, w, h, scale }: { series: { ts: number; equity: number }[]; w: number; h: number; scale: number }) {
  if (series.length < 2) {
    return (
      <div style={{ height: h, display: 'flex', alignItems: 'center', justifyContent: 'center', color: T.low, fontSize: 12 * scale, border: `1px dashed ${T.lineStrong}`, borderRadius: 3 }}>
        Histórico insuficiente para desenhar a evolução — dados reais pendentes.
      </div>
    );
  }
  const eqs = series.map((p) => p.equity);
  const min = Math.min(...eqs);
  const max = Math.max(...eqs);
  const span = max - min || 1;
  const pts = series.map((p, i) => {
    const x = (i / (series.length - 1)) * (w - 20);
    const y = h - 10 - ((p.equity - min) / span) * (h - 30);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const up = eqs[eqs.length - 1] >= eqs[0];
  const color = up ? T.pos : T.neg;
  return (
    <svg width={w} height={h} style={{ display: 'block' }}>
      <defs>
        <linearGradient id="eqfill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.22" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1="0" x2={w} y1={h * f} y2={h * f} stroke={T.line} strokeWidth="1" />
      ))}
      <polygon points={`0,${h} ${pts.join(' ')} ${w},${h}`} fill="url(#eqfill)" />
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={2 * scale} strokeLinejoin="round" />
      <text x="4" y={14 * scale} fill={T.low} fontSize={10 * scale} fontFamily="'JetBrains Mono', monospace">
        {fmtUsd(max, 0)}
      </text>
      <text x="4" y={h - 4} fill={T.low} fontSize={10 * scale} fontFamily="'JetBrains Mono', monospace">
        {fmtUsd(min, 0)}
      </text>
    </svg>
  );
}

function Composition({ template, size, data }: { template: TemplateId; size: (typeof SIZES)[number]; data: StudioData }) {
  const { w, h } = size;
  const scale = w >= 1920 ? 1.35 : w >= 1080 ? 1 : 1;
  const mono = "'JetBrains Mono', monospace";
  const dateStr = fmtDateTimeUTC(data.generatedAt);
  const sub = `conta ${data.account} · ${dateStr} UTC`;

  if (template === 'portfolio') {
    return (
      <Frame w={w} h={h} scale={scale} title="Portfolio Overview" subtitle={sub}>
        <div style={{ display: 'flex', gap: 12 * scale }}>
          <Kpi label="Patrimônio" value={fmtUsd(data.equity)} scale={scale} />
          <Kpi label="Saldo disponível" value={fmtUsd(data.cash, 0)} tone="mid" scale={scale} />
          <Kpi label="Investido" value={fmtUsd(data.invested, 0)} tone="mid" scale={scale} />
          <Kpi label="PnL não realizado" value={fmtSignedUsd(data.unrealized)} tone={data.unrealized >= 0 ? 'pos' : 'neg'} scale={scale} />
        </div>
        {data.positions.length > 0 && (
          <>
            <div style={{ display: 'flex', height: 10 * scale, borderRadius: 2, overflow: 'hidden', border: `1px solid ${T.line}` }}>
              {data.positions.slice(0, 8).map((p, i) => (
                <div key={p.asset} style={{ width: `${p.weight}%`, background: ALLOC[i % ALLOC.length] }} title={p.asset} />
              ))}
            </div>
            <TableBlock
              head={['ATIVO', 'QTDE', 'VALOR', 'PESO', 'PNL']}
              rows={data.positions.slice(0, h > 1400 ? 7 : 5).map((p) => ({
                cells: [p.asset, fmtQty(p.qty), fmtUsd(p.value, 0), `${p.weight.toFixed(1)}%`, fmtSignedUsd(p.unrealized)],
                colors: [undefined, undefined, undefined, T.low, p.unrealized >= 0 ? T.pos : T.neg],
              }))}
              scale={scale}
            />
          </>
        )}
      </Frame>
    );
  }

  if (template === 'performance') {
    const list = Object.values(data.tickers).sort((a, b) => b.changePct24h - a.changePct24h);
    return (
      <Frame w={w} h={h} scale={scale} title="Crypto Performance" subtitle={sub}>
        <TableBlock
          head={['ATIVO', 'ÚLTIMO', '24H', 'VOLUME']}
          rows={list.slice(0, h > 1400 ? 9 : 7).map((t) => ({
            cells: [t.asset, fmtPrice(t.last), fmtPct(t.changePct24h), `$${(t.volumeQuote / 1e9).toFixed(2)}B`],
            colors: [undefined, undefined, t.changePct24h >= 0 ? T.pos : T.neg, T.low],
          }))}
          scale={scale}
        />
        <div style={{ display: 'flex', gap: 12 * scale }}>
          <Kpi label="Melhor 24h" value={list[0] ? `${list[0].asset} ${fmtPct(list[0].changePct24h)}` : '—'} tone="pos" scale={scale} />
          <Kpi label="Pior 24h" value={list[list.length - 1] ? `${list[list.length - 1].asset} ${fmtPct(list[list.length - 1].changePct24h)}` : '—'} tone="neg" scale={scale} />
        </div>
      </Frame>
    );
  }

  if (template === 'history') {
    return (
      <Frame w={w} h={h} scale={scale} title="Trading History" subtitle={sub}>
        <TableBlock
          head={['DATA', 'ATIVO', 'LADO', 'QTDE', 'PREÇO', 'TOTAL']}
          rows={data.txs.map((t) => ({
            cells: [
              fmtDateTimeUTC(t.ts).slice(5, 16),
              t.asset,
              t.side === 'BUY' ? 'COMPRA' : 'VENDA',
              fmtQty(t.qty),
              fmtPrice(t.price),
              fmtUsd(t.total, 0),
            ],
            colors: [T.low, undefined, t.side === 'BUY' ? T.pos : T.neg, undefined, undefined, undefined],
          }))}
          scale={scale}
        />
      </Frame>
    );
  }

  if (template === 'market') {
    const list = Object.values(data.tickers).sort((a, b) => b.volumeQuote - a.volumeQuote);
    return (
      <Frame w={w} h={h} scale={scale} title="Market Analysis" subtitle={sub}>
        <TableBlock
          head={['PAR', 'ÚLTIMO', '24H', 'VOLUME 24H']}
          rows={list.slice(0, h > 1400 ? 9 : 7).map((t) => ({
            cells: [`${t.asset}/USDT`, fmtPrice(t.last), fmtPct(t.changePct24h), `$${(t.volumeQuote / 1e6).toFixed(0)}M`],
            colors: [undefined, undefined, t.changePct24h >= 0 ? T.pos : T.neg, T.low],
          }))}
          scale={scale}
        />
        <div style={{ background: T.panel, border: `1px solid ${T.line}`, borderRadius: 3, padding: `${10 * scale}px ${14 * scale}px`, fontSize: 10.5 * scale, color: T.low, lineHeight: 1.6, fontFamily: mono }}>
          Fonte: API pública Binance (pares USDT) · coleta em {dateStr} UTC · cotações reais no momento da geração.
        </div>
      </Frame>
    );
  }

  if (template === 'atlas') {
    return (
      <Frame w={w} h={h} scale={scale} title="ATLAS Report" subtitle={sub}>
        <div style={{ display: 'flex', gap: 12 * scale }}>
          <Kpi label="Status" value={data.atlas.enabled ? 'OPERACIONAL' : 'PAUSADO'} tone={data.atlas.enabled ? 'pos' : 'mid'} scale={scale} />
          <Kpi label="Estratégia" value={data.atlas.strategy.toUpperCase()} tone="mid" scale={scale} />
          <Kpi label="Resultado acum." value={fmtSignedUsd(data.atlas.realizedPnl)} tone={data.atlas.realizedPnl >= 0 ? 'pos' : 'neg'} scale={scale} />
          <Kpi label="Ciclos" value={String(data.atlas.cyclesRun)} tone="mid" scale={scale} />
        </div>
        {data.decisions.length > 0 ? (
          <TableBlock
            head={['DATA', 'ATIVO', 'AÇÃO', 'STATUS']}
            rows={data.decisions.map((d) => ({
              cells: [fmtDateTimeUTC(d.ts).slice(5, 16), d.asset, d.action, d.status],
              colors: [T.low, undefined, d.action === 'BUY' ? T.pos : d.action === 'SELL' ? T.neg : T.mid, T.low],
            }))}
            scale={scale}
          />
        ) : (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px dashed ${T.lineStrong}`, borderRadius: 3, color: T.low, fontSize: 11 * scale }}>
            Nenhuma decisão registrada até o momento.
          </div>
        )}
        <div style={{ background: T.panel, border: `1px solid ${T.line}`, borderRadius: 3, padding: `${10 * scale}px ${14 * scale}px`, fontSize: 10.5 * scale, color: T.low, lineHeight: 1.6, fontFamily: mono }}>
          Capital virtual {fmtUsd(data.atlas.capitalUsdt, 0)} · carteira {data.atlas.wallet} · decisões com justificativa e limites de risco · EXECUTION: SIMULATED. O ATLAS não garante lucro.
        </div>
      </Frame>
    );
  }

  // evolution
  const first = data.series[0]?.equity ?? data.equity;
  const totalPct = first > 0 ? ((data.equity - first) / first) * 100 : 0;
  return (
    <Frame w={w} h={h} scale={scale} title="Wealth Evolution" subtitle={sub}>
      <div style={{ display: 'flex', gap: 12 * scale }}>
        <Kpi label="Patrimônio atual" value={fmtUsd(data.equity)} scale={scale} />
        <Kpi label="Retorno do período" value={fmtPct(totalPct)} tone={totalPct >= 0 ? 'pos' : 'neg'} scale={scale} />
        <Kpi label="Max drawdown" value={`${data.mdd.toFixed(2)}%`} tone="neg" scale={scale} />
      </div>
      <div style={{ background: T.panel, border: `1px solid ${T.line}`, borderRadius: 3, flex: 1, minHeight: 0, padding: 10 * scale, display: 'flex' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <EvolutionSvg series={data.series} w={w - 100} h={Math.max(160, h - (h > 1400 ? 560 : 430))} scale={scale} />
        </div>
      </div>
      <div style={{ fontSize: 10 * scale, color: T.low, fontFamily: mono, lineHeight: 1.6 }}>
        Série reconstruída com transações do ledger e fechamentos diários reais · {data.series.length} pontos · {dateStr} UTC
      </div>
    </Frame>
  );
}

export default function Studio() {
  usePageTitle('Studio');
  const toast = useToast();
  const [template, setTemplate] = useState<TemplateId>('portfolio');
  const [size, setSize] = useState<(typeof SIZES)[number]>(SIZES[0]);
  const [exporting, setExporting] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const { data, loading } = useStudioData();

  const previewScale = useMemo(() => {
    // escala para caber na área de prévia (~560px de largura disponível)
    return Math.min(520 / size.w, 560 / size.h, 0.6);
  }, [size]);

  const doExport = async () => {
    if (!data || !exportRef.current) return;
    setExporting(true);
    try {
      const dataUrl = await toPng(exportRef.current, {
        width: size.w,
        height: size.h,
        pixelRatio: 1,
        backgroundColor: T.bg,
        cacheBust: true,
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `wealth-terminal-${template}-${size.w}x${size.h}.png`;
      a.click();
      toast.push({ kind: 'success', title: 'PNG exportado', body: `${size.w}×${size.h} · marca de simulação incluída` });
    } catch (e) {
      toast.push({
        kind: 'error',
        title: 'Falha ao exportar',
        body: e instanceof Error ? e.message : 'Tente novamente.',
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="p-3 grid grid-cols-1 xl:grid-cols-12 gap-3 max-w-[1720px] mx-auto animate-fadein">
      <div className="xl:col-span-3 space-y-3 min-w-0">
        <Panel title="Modelo de composição">
          <div className="space-y-1">
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                onClick={() => setTemplate(t.id)}
                className={clsx(
                  'w-full text-left border rounded-sm px-2.5 py-1.5 transition-colors',
                  template === t.id ? 'border-steel/60 bg-steel/10' : 'border-line hover:border-line-strong bg-panel-deep/40',
                )}
              >
                <span className={clsx('block text-xs font-semibold', template === t.id ? 'text-steel-bright' : 'text-ink-hi')}>
                  {t.name}
                </span>
                <span className="block text-2xs text-ink-low">{t.desc}</span>
              </button>
            ))}
          </div>
        </Panel>

        <Panel title="Resolução">
          <div className="space-y-1">
            {SIZES.map((s) => (
              <button
                key={s.id}
                onClick={() => setSize(s)}
                className={clsx(
                  'w-full flex items-center justify-between border rounded-sm px-2.5 py-1.5 text-xs transition-colors num',
                  size.id === s.id ? 'border-steel/60 bg-steel/10 text-steel-bright' : 'border-line hover:border-line-strong text-ink-mid bg-panel-deep/40',
                )}
              >
                {s.name}
              </button>
            ))}
          </div>
          <Button variant="primary" className="w-full h-8 mt-3" onClick={doExport} disabled={loading || !data || exporting}>
            {exporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
            Exportar PNG
          </Button>
          <p className="mt-2 text-2xs text-ink-low leading-relaxed">
            Todas as composições carregam identificação de <span className="text-warn">SIMULAÇÃO</span>,
            conta, data/hora UTC e fontes de dados — uso interno e educacional.
          </p>
        </Panel>
      </div>

      <div className="xl:col-span-9 min-w-0">
        <Panel
          title="Prévia"
          subtitle={data ? `${TEMPLATES.find((t) => t.id === template)?.name} · ${size.w}×${size.h}` : undefined}
          bodyClassName="p-3"
        >
          {loading || !data ? (
            <div className="flex items-center justify-center" style={{ height: 520 }}>
              <Skeleton className="h-[480px] w-[280px]" />
            </div>
          ) : (
            <div ref={previewRef} className="flex justify-center overflow-hidden bg-panel-deep/50 border border-line-faint rounded-sm" style={{ minHeight: 560 }}>
              <div style={{ transform: `scale(${previewScale})`, transformOrigin: 'top center', width: size.w * previewScale, height: size.h * previewScale }}>
                <div style={{ transform: `scale(${previewScale})`, transformOrigin: 'top left' }}>
                  <Composition template={template} size={size} data={data} />
                </div>
              </div>
            </div>
          )}
        </Panel>
      </div>

      {/* Nó de exportação em tamanho real, fora da viewport */}
      {data && (
        <div
          ref={exportRef}
          aria-hidden
          style={{ position: 'fixed', left: -30000, top: 0, width: size.w, height: size.h, pointerEvents: 'none', opacity: 1 }}
        >
          <Composition template={template} size={size} data={data} />
        </div>
      )}
    </div>
  );
}