// ─────────────────────────────────────────────────────────────
// Camada de dados de mercado — fonte PRIMÁRIA: Binance API pública.
// Regra de integridade: cotações nunca são inventadas. Se a API
// falhar, o estado de indisponibilidade é propagado para a UI.
// ─────────────────────────────────────────────────────────────
import type { Kline, KlineInterval, MarketDepth, MarketTrade, MarketTicker } from '../types';
import { ASSET_NAMES } from '../format';

const BASE = 'https://api.binance.com';

async function getJSON<T>(url: string, timeoutMs = 12000): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

const INTERVAL_MS: Record<KlineInterval, number> = {
  '15m': 15 * 60_000,
  '1h': 60 * 60_000,
  '4h': 4 * 60 * 60_000,
  '1d': 24 * 60 * 60_000,
  '1w': 7 * 24 * 60 * 60_000,
};

export function intervalMs(iv: KlineInterval): number {
  return INTERVAL_MS[iv];
}

type RawKline = [number, string, string, string, string, string, number, ...unknown[]];

export const binance = {
  async ticker24h(asset: string): Promise<MarketTicker> {
    const symbol = `${asset}USDT`;
    const r = await getJSON<Record<string, string>>(
      `${BASE}/api/v3/ticker/24hr?symbol=${symbol}`,
    );
    return {
      asset,
      symbol,
      name: ASSET_NAMES[asset] ?? asset,
      last: parseFloat(r.lastPrice),
      changePct24h: parseFloat(r.priceChangePercent),
      high24h: parseFloat(r.highPrice),
      low24h: parseFloat(r.lowPrice),
      volumeBase: parseFloat(r.volume),
      volumeQuote: parseFloat(r.quoteVolume),
      source: 'BINANCE',
      at: Date.now(),
    };
  },

  async tickers(assets: string[]): Promise<MarketTicker[]> {
    const symbols = assets.map((a) => `${a}USDT`);
    const q = encodeURIComponent(JSON.stringify(symbols));
    const rows = await getJSON<Record<string, string>[]>(
      `${BASE}/api/v3/ticker/24hr?symbols=${q}`,
    );
    return rows.map((r) => {
      const symbol = r.symbol as string;
      const asset = symbol.replace(/USDT$/, '');
      return {
        asset,
        symbol,
        name: ASSET_NAMES[asset] ?? asset,
        last: parseFloat(r.lastPrice),
        changePct24h: parseFloat(r.priceChangePercent),
        high24h: parseFloat(r.highPrice),
        low24h: parseFloat(r.lowPrice),
        volumeBase: parseFloat(r.volume),
        volumeQuote: parseFloat(r.quoteVolume),
        source: 'BINANCE' as const,
        at: Date.now(),
      };
    });
  },

  /** Todos os pares USDT com liquidez — usado na pesquisa da central de mercado. */
  async searchSymbols(): Promise<MarketTicker[]> {
    const rows = await getJSON<Record<string, string>[]>(
      `${BASE}/api/v3/ticker/24hr`,
      25000,
    );
    return rows
      .filter((r) => r.symbol.endsWith('USDT') && parseFloat(r.quoteVolume) > 0)
      .map((r) => {
        const symbol = r.symbol as string;
        const asset = symbol.replace(/USDT$/, '');
        return {
          asset,
          symbol,
          name: ASSET_NAMES[asset] ?? asset,
          last: parseFloat(r.lastPrice),
          changePct24h: parseFloat(r.priceChangePercent),
          high24h: parseFloat(r.highPrice),
          low24h: parseFloat(r.lowPrice),
          volumeBase: parseFloat(r.volume),
          volumeQuote: parseFloat(r.quoteVolume),
          source: 'BINANCE' as const,
          at: Date.now(),
        };
      })
      .sort((a, b) => b.volumeQuote - a.volumeQuote);
  },

  async klines(asset: string, interval: KlineInterval, limit = 200): Promise<Kline[]> {
    const symbol = `${asset}USDT`;
    const rows = await getJSON<RawKline[]>(
      `${BASE}/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`,
    );
    return rows.map((r) => ({
      time: r[0],
      open: parseFloat(r[1]),
      high: parseFloat(r[2]),
      low: parseFloat(r[3]),
      close: parseFloat(r[4]),
      volume: parseFloat(r[5]),
    }));
  },

  async depth(asset: string, limit = 25): Promise<MarketDepth> {
    const symbol = `${asset}USDT`;
    const r = await getJSON<{ bids: [string, string][]; asks: [string, string][] }>(
      `${BASE}/api/v3/depth?symbol=${symbol}&limit=${limit}`,
    );
    return {
      asset,
      bids: r.bids.map(([p, q]) => ({ price: parseFloat(p), qty: parseFloat(q) })),
      asks: r.asks.map(([p, q]) => ({ price: parseFloat(p), qty: parseFloat(q) })),
      at: Date.now(),
      source: 'BINANCE',
    };
  },

  async trades(asset: string, limit = 40): Promise<MarketTrade[]> {
    const symbol = `${asset}USDT`;
    const rows = await getJSON<
      { a: number; p: string; q: string; T: number; m: boolean }[]
    >(`${BASE}/api/v3/aggTrades?symbol=${symbol}&limit=${limit}`);
    return rows.map((r) => ({
      id: r.a,
      ts: r.T,
      price: parseFloat(r.p),
      qty: parseFloat(r.q),
      isBuyerMaker: r.m,
    }));
  },
};