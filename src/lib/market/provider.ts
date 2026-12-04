// ─────────────────────────────────────────────────────────────
// Provedor unificado de mercado.
// Cadeia: Binance → CoinGecko (fallback) → OFFLINE (estado
// explícito de indisponibilidade, nunca dados inventados).
// Cache em memória + persistência de klines para resiliência.
// ─────────────────────────────────────────────────────────────
import type {
  Kline,
  KlineInterval,
  MarketDepth,
  MarketProvider,
  MarketTicker,
  MarketTrade,
  SourceStatus,
} from '../types';
import { binance, intervalMs } from './binance';
import { coingecko, supports } from './coingecko';

// ── Estado de conexão (observável) ───────────────────────────
let sourceStatus: SourceStatus = {
  provider: 'OFFLINE',
  lastSuccessAt: null,
  lastError: null,
  requests: 0,
  failures: 0,
};
const statusListeners = new Set<(s: SourceStatus) => void>();

function setSource(patch: Partial<SourceStatus>) {
  sourceStatus = { ...sourceStatus, ...patch };
  statusListeners.forEach((fn) => fn(sourceStatus));
}

export function getSourceStatus(): SourceStatus {
  return sourceStatus;
}

export function onSourceStatus(fn: (s: SourceStatus) => void): () => void {
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}

function markSuccess(provider: MarketProvider) {
  setSource({
    provider,
    lastSuccessAt: Date.now(),
    lastError: null,
    requests: sourceStatus.requests + 1,
  });
}

function markFailure(err: unknown) {
  setSource({
    lastError: err instanceof Error ? err.message : String(err),
    requests: sourceStatus.requests + 1,
    failures: sourceStatus.failures + 1,
    provider: sourceStatus.lastSuccessAt && Date.now() - sourceStatus.lastSuccessAt < 120_000
      ? sourceStatus.provider
      : 'OFFLINE',
  });
}

// ── Cache em memória ─────────────────────────────────────────
interface CacheEntry<T> {
  value: T;
  expires: number;
}
const mem = new Map<string, CacheEntry<unknown>>();

function cacheGet<T>(key: string): T | undefined {
  const e = mem.get(key);
  if (!e) return undefined;
  if (Date.now() > e.expires) {
    mem.delete(key);
    return undefined;
  }
  return e.value as T;
}

function cacheSet<T>(key: string, value: T, ttlMs: number) {
  mem.set(key, { value, expires: Date.now() + ttlMs });
}

// ── Persistência de klines (cache offline rotulado) ─────────
const KL_CACHE_PREFIX = 'wt:cache:klines:';
const KL_TTL = 10 * 60_000;

interface PersistedKlines {
  data: Kline[];
  at: number;
  source: 'BINANCE' | 'COINGECKO';
}

function persistGet(asset: string, iv: KlineInterval): PersistedKlines | null {
  try {
    const raw = localStorage.getItem(KL_CACHE_PREFIX + `${asset}:${iv}`);
    if (!raw) return null;
    const p = JSON.parse(raw) as PersistedKlines;
    if (Date.now() - p.at > KL_TTL) return null;
    return p;
  } catch {
    return null;
  }
}

function persistSet(asset: string, iv: KlineInterval, data: Kline[], source: 'BINANCE' | 'COINGECKO') {
  try {
    localStorage.setItem(
      KL_CACHE_PREFIX + `${asset}:${iv}`,
      JSON.stringify({ data, at: Date.now(), source } satisfies PersistedKlines),
    );
  } catch {
    /* quota — ignora */
  }
}

export interface KlinesResult {
  klines: Kline[];
  source: 'BINANCE' | 'COINGECKO' | 'CACHE';
  at: number;
  stale: boolean; // true quando veio de cache persistente (offline)
}

// ── API pública do provedor ──────────────────────────────────

export async function fetchTickers(assets: string[]): Promise<MarketTicker[]> {
  const key = `tickers:${[...assets].sort().join(',')}`;
  const cached = cacheGet<MarketTicker[]>(key);
  if (cached) return cached;

  try {
    const rows = await binance.tickers(assets);
    markSuccess('BINANCE');
    cacheSet(key, rows, 15_000);
    return rows;
  } catch (err) {
    markFailure(err);
  }

  // Fallback: CoinGecko para ativos conhecidos
  const known = assets.filter(supports);
  if (known.length > 0) {
    try {
      const rows = await coingecko.markets(known);
      if (rows.length > 0) {
        markSuccess('COINGECKO');
        cacheSet(key, rows, 30_000);
        return rows;
      }
    } catch (err) {
      markFailure(err);
    }
  }
  return [];
}

export async function fetchAllSymbols(): Promise<MarketTicker[]> {
  const cached = cacheGet<MarketTicker[]>('all-symbols');
  if (cached) return cached;
  try {
    const rows = await binance.searchSymbols();
    markSuccess('BINANCE');
    cacheSet('all-symbols', rows, 5 * 60_000);
    return rows;
  } catch (err) {
    markFailure(err);
    return [];
  }
}

export async function fetchKlines(
  asset: string,
  iv: KlineInterval,
  limit = 200,
  opts: { allowStaleCache?: boolean } = {},
): Promise<KlinesResult> {
  const key = `klines:${asset}:${iv}:${limit}`;
  const cached = cacheGet<Kline[]>(key);
  if (cached) return { klines: cached, source: 'BINANCE', at: Date.now(), stale: false };

  try {
    const rows = await binance.klines(asset, iv, limit);
    markSuccess('BINANCE');
    cacheSet(key, rows, Math.min(intervalMs(iv) / 4, 60_000));
    persistSet(asset, iv, rows, 'BINANCE');
    return { klines: rows, source: 'BINANCE', at: Date.now(), stale: false };
  } catch (err) {
    markFailure(err);
  }

  // Fallback CoinGecko (apenas diário e até 90 dias)
  if (supports(asset) && (iv === '1d' || iv === '1w')) {
    try {
      const days = iv === '1w' ? 90 : Math.min(limit * (iv === '1d' ? 1 : 7), 90);
      const rows = await coingecko.dailyCloses(asset, Math.max(days, 30));
      if (rows.length > 0) {
        markSuccess('COINGECKO');
        const out = rows.slice(-limit);
        cacheSet(key, out, 60_000);
        persistSet(asset, iv, out, 'COINGECKO');
        return { klines: out, source: 'COINGECKO', at: Date.now(), stale: false };
      }
    } catch (err) {
      markFailure(err);
    }
  }

  // Cache persistente (rotulado como CACHE/offline na UI)
  if (opts.allowStaleCache !== false) {
    const p = persistGet(asset, iv);
    if (p && p.data.length > 0) {
      return { klines: p.data.slice(-limit), source: 'CACHE', at: p.at, stale: true };
    }
  }
  return { klines: [], source: 'BINANCE', at: Date.now(), stale: false };
}

export async function fetchDepth(asset: string): Promise<MarketDepth | null> {
  const key = `depth:${asset}`;
  const cached = cacheGet<MarketDepth>(key);
  if (cached) return cached;
  try {
    const d = await binance.depth(asset, 25);
    markSuccess('BINANCE');
    cacheSet(key, d, 8_000);
    return d;
  } catch (err) {
    markFailure(err);
    return null;
  }
}

export async function fetchTrades(asset: string): Promise<MarketTrade[] | null> {
  try {
    const t = await binance.trades(asset, 40);
    markSuccess('BINANCE');
    return t;
  } catch (err) {
    markFailure(err);
    return null;
  }
}

export const DEFAULT_ASSETS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'ADA', 'DOGE', 'AVAX', 'LINK', 'LTC'];