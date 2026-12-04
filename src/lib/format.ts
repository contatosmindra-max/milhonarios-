// ─────────────────────────────────────────────────────────────
// Formatação numérica padrão do terminal.
// Números financeiros usam JetBrains Mono + tabular-nums.
// ─────────────────────────────────────────────────────────────
const NF = 'en-US';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Formatação UTC manual — sem dependências, padrão do terminal.
const pad = (n: number) => String(n).padStart(2, '0');
function utcParts(ts: number | number | Date) {
  const d = ts instanceof Date ? ts : new Date(ts);
  return {
    y: d.getUTCFullYear(),
    mo: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    h: d.getUTCHours(),
    mi: d.getUTCMinutes(),
    s: d.getUTCSeconds(),
  };
}

export function fmtPrice(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return '—';
  const a = Math.abs(n);
  if (a >= 1000)
    return n.toLocaleString(NF, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (a >= 1)
    return n.toLocaleString(NF, { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  if (a >= 0.01) return n.toLocaleString(NF, { maximumFractionDigits: 6 });
  if (a === 0) return '0.00';
  return n.toLocaleString(NF, { maximumFractionDigits: 8 });
}

export function fmtUsd(n: number | null | undefined, digits = 2): string {
  if (n == null || !isFinite(n)) return '—';
  const sign = n < 0 ? '-' : '';
  return (
    sign +
    '$' +
    Math.abs(n).toLocaleString(NF, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
  );
}

/** Valor com sinal explícito para PnL. */
export function fmtSignedUsd(n: number | null | undefined, digits = 2): string {
  if (n == null || !isFinite(n)) return '—';
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return (
    sign +
    '$' +
    Math.abs(n).toLocaleString(NF, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
  );
}

export function fmtCompact(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return '—';
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (a >= 1e12) return `${sign}$${(a / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(1)}K`;
  return `${sign}$${a.toFixed(2)}`;
}

export function fmtCompactNum(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return '—';
  const a = Math.abs(n);
  if (a >= 1e12) return `${(a / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${(a / 1e3).toFixed(1)}K`;
  return a.toFixed(2);
}

export function fmtPct(
  n: number | null | undefined,
  opts: { sign?: boolean; digits?: number } = {},
): string {
  if (n == null || !isFinite(n)) return '—';
  const { sign = true, digits = 2 } = opts;
  const s = sign && n > 0 ? '+' : '';
  return `${s}${n.toFixed(digits)}%`;
}

export function fmtQty(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return '—';
  if (Number.isInteger(n)) return n.toLocaleString(NF);
  const s = n.toLocaleString(NF, { maximumFractionDigits: 8 });
  return s;
}

export function fmtInt(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return '—';
  return Math.round(n).toLocaleString(NF);
}

// ── Datas (UTC — padrão do terminal) ─────────────────────────

export function fmtDateUTC(ts: number | number | Date): string {
  const p = utcParts(ts);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}`;
}

export function fmtDateTimeUTC(ts: number | number | Date): string {
  const p = utcParts(ts);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)} ${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}`;
}

export function fmtTimeUTC(ts: number | number | Date): string {
  const p = utcParts(ts);
  return `${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}`;
}

export function fmtDayMonthUTC(ts: number): string {
  const p = utcParts(ts);
  return `${pad(p.d)} ${MONTHS[p.mo - 1]}`;
}

export function fmtShortDateTimeUTC(ts: number): string {
  const p = utcParts(ts);
  return `${pad(p.mo)}-${pad(p.d)} ${pad(p.h)}:${pad(p.mi)}`;
}

export function timeAgo(ts: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 5) return 'agora';
  if (s < 60) return `${s}s atrás`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}min atrás`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h atrás`;
  const d = Math.floor(h / 24);
  return `${d}d atrás`;
}

// ── Diversos ─────────────────────────────────────────────────

export function clsSigned(n: number): 'pos' | 'neg' | 'flat' {
  if (n > 0) return 'pos';
  if (n < 0) return 'neg';
  return 'flat';
}

export function posNegCls(n: number, negCls = 'text-neg-bright', posCls = 'text-pos-bright'): string {
  if (n > 0) return posCls;
  if (n < 0) return negCls;
  return 'text-ink-mid';
}

export function shortId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function txRef(): string {
  return `WT-${shortId()}`;
}

export function orderRef(): string {
  return `OR-${shortId()}`;
}

export function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function round(n: number, digits = 8): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

export const ASSET_NAMES: Record<string, string> = {
  BTC: 'Bitcoin',
  ETH: 'Ethereum',
  SOL: 'Solana',
  BNB: 'BNB',
  XRP: 'XRP',
  ADA: 'Cardano',
  DOGE: 'Dogecoin',
  AVAX: 'Avalanche',
  LINK: 'Chainlink',
  LTC: 'Litecoin',
};

export function assetName(asset: string): string {
  return ASSET_NAMES[asset] ?? asset;
}