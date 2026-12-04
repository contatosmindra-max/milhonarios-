// ─────────────────────────────────────────────────────────────
// Hooks de mercado — polling com cache compartilhado do provedor.
// ─────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KlineInterval, MarketTicker, SourceStatus } from '../lib/types';
import {
  fetchKlines,
  fetchTickers,
  getSourceStatus,
  onSourceStatus,
  type KlinesResult,
} from '../lib/market/provider';
import { useStore } from '../lib/store';

/** Estado da fonte de dados (Binance / CoinGecko / OFFLINE). */
export function useSourceStatus(): SourceStatus {
  const [status, setStatus] = useState<SourceStatus>(getSourceStatus);
  useEffect(() => onSourceStatus(setStatus), []);
  return status;
}

/** Tickers com polling para uma lista de ativos. */
export function useTickers(
  assets: string[],
  pollMs = 15_000,
): {
  tickers: Record<string, MarketTicker>;
  loading: boolean;
  empty: boolean;
  refresh: () => void;
  lastAt: number | null;
} {
  const key = assets.join(',');
  const [tickers, setTickers] = useState<Record<string, MarketTicker>>({});
  const [loading, setLoading] = useState(true);
  const [lastAt, setLastAt] = useState<number | null>(null);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    const list = key ? key.split(',') : [];
    if (list.length === 0) {
      setTickers({});
      setLoading(false);
      return;
    }
    try {
      const rows = await fetchTickers(list);
      if (!mounted.current) return;
      const map: Record<string, MarketTicker> = {};
      for (const r of rows) map[r.asset] = r;
      setTickers(map);
      setLastAt(rows[0]?.at ?? null);
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [key]);

  useEffect(() => {
    mounted.current = true;
    setLoading(true);
    void load();
    const t = setInterval(load, pollMs);
    return () => {
      mounted.current = false;
      clearInterval(t);
    };
  }, [load, pollMs]);

  return { tickers, loading, empty: !loading && Object.keys(tickers).length === 0, refresh: load, lastAt };
}

/** Ativos mantidos em carteira (qty > 0). */
export function useHeldAssets(): string[] {
  const positions = useStore((s) => s.positions);
  return useMemo(
    () => [...new Set(positions.filter((p) => p.qty > 0).map((p) => p.asset))].sort(),
    [positions],
  );
}

/** Preços ao vivo dos ativos mantidos + monitorados pelo ATLAS. */
export function usePortfolioPrices(pollMs = 15_000) {
  const held = useHeldAssets();
  const monitored = useStore((s) => s.atlas.monitored);
  const assets = useMemo(
    () => [...new Set([...held, ...monitored, 'BTC', 'ETH'])].sort(),
    [held.join(','), monitored.join(',')],
  );
  return useTickers(assets, pollMs);
}

/** Klines com estado de carregamento e fallback cacheado. */
export function useKlines(
  asset: string | null,
  interval: KlineInterval,
  limit = 200,
): {
  result: KlinesResult | null;
  loading: boolean;
  refresh: () => void;
} {
  const [result, setResult] = useState<KlinesResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!asset) {
      setResult(null);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    fetchKlines(asset, interval, limit)
      .then((r) => alive && setResult(r))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [asset, interval, limit, tick]);

  return { result, loading, refresh: () => setTick((t) => t + 1) };
}

/**
 * Loop central de mercado (montado no Shell):
 * - atualiza preços e executa ordens abertas contra o preço real
 * - grava snapshot de patrimônio periodicamente
 * - dispara o ciclo do ATLAS quando agendado e habilitado
 * Funciona apenas com a janela aberta; em produção o ciclo
 * server-side roda via Supabase Edge Function + pg_cron.
 */
export function useMarketLoop() {
  const ticked = useRef(0);

  useEffect(() => {
    let alive = true;

    const cycle = async () => {
      if (!alive) return;
      const s = useStore.getState();
      if (!s.account) return;
      const held = [...new Set(s.positions.filter((p) => p.qty > 0).map((p) => p.asset))];
      const targets = [...new Set([...held, ...s.atlas.monitored])];
      if (targets.length === 0) return;
      try {
        const rows = await fetchTickers(targets);
        if (!alive) return;
        const prices: Record<string, number> = {};
        for (const r of rows) prices[r.asset] = r.last;
        if (Object.keys(prices).length > 0) {
          const fills = s.tickOrders(prices);
          for (const f of fills) {
            window.dispatchEvent(
              new CustomEvent('wt:fill', { detail: { tx: f.tx, order: f.order } }),
            );
          }
          s.recordSnapshotEquityNow(prices);
        }
      } catch {
        /* loop resiliente — estado de indisponibilidade tratado na UI */
      }
    };

    const atlasCheck = async () => {
      const s = useStore.getState();
      if (!s.account || !s.atlas.enabled || s.atlasRunning) return;
      const due = s.atlas.nextCycleAt == null || Date.now() >= s.atlas.nextCycleAt;
      if (due) {
        const res = await s.runAtlasCycle().catch(() => null);
        if (res) {
          window.dispatchEvent(new CustomEvent('wt:atlas-cycle', { detail: res }));
        }
      }
    };

    void cycle();
    void atlasCheck();
    const pricesT = setInterval(cycle, 20_000);
    const atlasT = setInterval(atlasCheck, 60_000);
    return () => {
      alive = false;
      clearInterval(pricesT);
      clearInterval(atlasT);
    };
  }, []);
}