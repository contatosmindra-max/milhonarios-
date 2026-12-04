// ─────────────────────────────────────────────────────────────
// Fallback de mercado — CoinGecko API pública (gratuita).
// Usada apenas quando a Binance está indisponível. Também fornece
// capitalização de mercado, que a Binance não expõe.
// ─────────────────────────────────────────────────────────────
import type { Kline, MarketTicker } from '../types';
import { ASSET_NAMES } from '../format';

const BASE = 'https://api.coingecko.com/api/v3';

export const COINGECKO_IDS: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  BNB: 'binancecoin',
  XRP: 'ripple',
  ADA: 'cardano',
  DOGE: 'dogecoin',
  AVAX: 'avalanche-2',
  LINK: 'chainlink',
  LTC: 'litecoin',
};

export function supports(asset: string): boolean {
  return asset.toUpperCase() in COINGECKO_IDS;
}

async function getJSON<T>(url: string, timeoutMs = 12000): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

type RawMarket = {
  id: string;
  symbol: string;
  name: string;
  current_price: number;
  price_change_percentage_24h: number | null;
  high_24h: number | null;
  low_24h: number | null;
  total_volume: number;
  market_cap: number | null;
};

export const coingecko = {
  async markets(assets: string[]): Promise<MarketTicker[]> {
    const entries = assets
      .map((a) => [a.toUpperCase(), COINGECKO_IDS[a.toUpperCase()]] as const)
      .filter(([, id]) => Boolean(id));
    if (entries.length === 0) return [];
    const ids = entries.map(([, id]) => id).join(',');
    const rows = await getJSON<RawMarket[]>(
      `${BASE}/coins/markets?vs_currency=usd&ids=${ids}&order=market_cap_desc`,
    );
    const byId = new Map(rows.map((r) => [r.id, r]));
    const out: MarketTicker[] = [];
    for (const [asset, id] of entries) {
      const r = byId.get(id);
      if (!r) continue;
      out.push({
        asset,
        symbol: `${asset}USDT`,
        name: r.name ?? ASSET_NAMES[asset] ?? asset,
        last: r.current_price,
        changePct24h: r.price_change_percentage_24h ?? 0,
        high24h: r.high_24h ?? r.current_price,
        low24h: r.low_24h ?? r.current_price,
        volumeBase: 0,
        volumeQuote: r.total_volume ?? 0,
        marketCap: r.market_cap,
        source: 'COINGECKO',
        at: Date.now(),
      });
    }
    return out;
  },

  /** Série diária simplificada (fecha candles a partir de preços horários/diários). */
  async dailyCloses(asset: string, days = 90): Promise<Kline[]> {
    const id = COINGECKO_IDS[asset.toUpperCase()];
    if (!id) return [];
    const d = Math.min(Math.max(days, 2), 90);
    const r = await getJSON<{ prices: [number, number][] }>(
      `${BASE}/coins/${id}/market_chart?vs_currency=usd&days=${d}`,
      15000,
    );
    // tuple: [open, high, low, close, volume]
    const byDay = new Map<number, [number, number, number, number, number]>();
    const dayMs = 24 * 60 * 60_000;
    for (const [ts, price] of r.prices) {
      const day = Math.floor(ts / dayMs) * dayMs;
      const cur = byDay.get(day);
      if (!cur) byDay.set(day, [price, price, price, price, 0]);
      else {
        cur[1] = Math.max(cur[1], price);
        cur[2] = Math.min(cur[2], price);
        cur[3] = price;
      }
    }
    return [...byDay.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([time, v]) => ({ time, open: v[0], high: v[1], low: v[2], close: v[3], volume: v[4] }));
  },
};