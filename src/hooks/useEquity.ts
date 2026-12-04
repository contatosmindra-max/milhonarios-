// ─────────────────────────────────────────────────────────────
// Série de patrimônio reconstruída a partir do ledger real +
// fechamentos diários REAIS da exchange, mesclada com snapshots.
// ─────────────────────────────────────────────────────────────
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { fetchKlines } from '../lib/market/provider';
import {
  buildEquitySeries,
  mergeSnapshots,
  performanceStats,
  type EquityPoint,
  type PerformanceStats,
} from '../lib/engine/analytics';
import type { Kline } from '../lib/types';

interface EquityData {
  points: EquityPoint[];
  stats: PerformanceStats;
  loading: boolean;
  /** true quando parte do histórico não pôde ser valorada (sem dados) */
  partial: boolean;
  sources: Set<'BINANCE' | 'COINGECKO'>;
}

export function useEquitySeries(livePrices?: Record<string, number>): EquityData {
  const txs = useStore((s) => s.txs);
  const snapshots = useStore((s) => s.snapshots);
  const [closes, setCloses] = useState<Map<string, { times: number[]; closes: number[] }> | null>(null);
  const [sources, setSources] = useState<Set<'BINANCE' | 'COINGECKO'>>(new Set());

  const assetsKey = useMemo(
    () => [...new Set(txs.map((t) => t.asset))].sort().join(','),
    [txs],
  );

  useEffect(() => {
    const assets = assetsKey ? assetsKey.split(',') : [];
    if (assets.length === 0) {
      setCloses(new Map());
      return;
    }
    let alive = true;
    (async () => {
      const map = new Map<string, { times: number[]; closes: number[] }>();
      const srcs = new Set<'BINANCE' | 'COINGECKO'>();
      await Promise.all(
        assets.map(async (asset) => {
          try {
            const r = await fetchKlines(asset, '1d', 300);
            if (r.klines.length > 0) {
              map.set(asset, {
                times: r.klines.map((k: Kline) => k.time),
                closes: r.klines.map((k: Kline) => k.close),
              });
              if (r.source !== 'CACHE') srcs.add(r.source);
            }
          } catch {
            /* ativo sem histórico acessível — dia será omitido (nunca inventado) */
          }
        }),
      );
      if (alive) {
        setCloses(map);
        setSources(srcs);
      }
    })();
    return () => {
      alive = false;
    };
  }, [assetsKey]);

  const points = useMemo<EquityPoint[]>(() => {
    if (!closes) return [];
    // caixa inicial reconstruído: caixa atual + compras − vendas líquidas
    let seedCash = 0;
    for (const t of txs) {
      if (t.side === 'BUY') seedCash += t.total + t.fee;
      else seedCash -= t.total - t.fee;
    }
    const wallets = useStore.getState().wallets;
    seedCash += Object.values(wallets).reduce((a, b) => a + b, 0);
    const reconstructed = buildEquitySeries(txs, seedCash, closes, Date.now(), undefined, livePrices);
    return mergeSnapshots(reconstructed, snapshots);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closes, txs, snapshots, JSON.stringify(livePrices ?? {})]);

  const stats = useMemo(() => performanceStats(points), [points]);

  return {
    points,
    stats,
    loading: closes === null,
    partial: closes !== null && closes.size < (assetsKey ? assetsKey.split(',').length : 0),
    sources,
  };
}