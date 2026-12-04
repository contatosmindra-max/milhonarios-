// ─────────────────────────────────────────────────────────────
// ATLAS — estratégias de decisão.
// Cada estratégia opera EXCLUSIVAMENTE sobre candles reais da
// exchange. Nenhuma garantia de lucro — saídas podem ser negativas.
// ─────────────────────────────────────────────────────────────
import type { DecisionAction, Kline, Signal, StrategyId } from '../types';
import { atr, donchian, ema, roc, rsi, sma } from '../market/indicators';

export interface StrategyMeta {
  id: StrategyId;
  name: string;
  desc: string;
  params: string;
}

export const STRATEGIES: StrategyMeta[] = [
  {
    id: 'MOMENTUM',
    name: 'Momentum',
    desc: 'Compra acelerações de preço: EMA10 acima da EMA30 com ROC10 positivo abre entrada; inversão fecha posição.',
    params: 'EMA10/EMA30 · ROC10 · limiar ±4%',
  },
  {
    id: 'TREND_FOLLOWING',
    name: 'Trend Following',
    desc: 'Segue a tendência primária: EMA20 acima da EMA50 mantém exposição; cruzamento contrário liquida.',
    params: 'EMA20/EMA50 · diário',
  },
  {
    id: 'MEAN_REVERSION',
    name: 'Mean Reversion',
    desc: 'Compra extremos de queda (RSI < 30) e realiza força (RSI > 70), assumindo retorno à média.',
    params: 'RSI14 · 30/70',
  },
  {
    id: 'DCA',
    name: 'DCA',
    desc: 'Entradas fracionadas programadas a cada 7 dias por ativo, independentemente do preço.',
    params: 'Intervalo 7d · tamanho fixo',
  },
  {
    id: 'BREAKOUT',
    name: 'Breakout',
    desc: 'Rompeu a máxima de 20 dias? Entra a favor. Perdeu a mínima de 20 dias? Sai.',
    params: 'Donchian 20 · diário',
  },
];

export function strategyMeta(id: StrategyId): StrategyMeta {
  return STRATEGIES.find((s) => s.id === id) ?? STRATEGIES[0];
}

export interface StrategyEval {
  action: DecisionAction;
  signal: Signal;
  reason: string;
  metrics: Record<string, string | number>;
}

function riskFromAtr(klines: Kline[]): { level: 'LOW' | 'MEDIUM' | 'HIGH'; atrPct: number | null } {
  const a = atr(klines, 14);
  const last = klines[klines.length - 1]?.close ?? null;
  if (a == null || last == null) return { level: 'MEDIUM', atrPct: null };
  const atrPct = (a / last) * 100;
  if (atrPct < 2.5) return { level: 'LOW', atrPct };
  if (atrPct < 6) return { level: 'MEDIUM', atrPct };
  return { level: 'HIGH', atrPct };
}

const f2 = (n: number | null | undefined) => (n == null ? '—' : n.toFixed(2));

/**
 * Avalia o ativo sob a estratégia. `hasPosition` indica posição ATLAS
 * aberta no ativo (apenas compras são possíveis — simulado spot sem alavancagem).
 */
export function evaluateStrategy(
  strategy: StrategyId,
  klines: Kline[],
  hasPosition: boolean,
  lastDcaBuyTs: number | null,
): StrategyEval | null {
  if (klines.length < 60) return null; // dados insuficientes — não decide no escuro
  const closes = klines.map((k) => k.close);
  const last = closes[closes.length - 1];
  const risk = riskFromAtr(klines);

  switch (strategy) {
    case 'MOMENTUM': {
      const e10 = ema(closes, 10);
      const e30 = ema(closes, 30);
      const r10 = roc(closes, 10);
      if (e10 == null || e30 == null || r10 == null) return null;
      const score = ((e10 - e30) / e30) * 100 + r10;
      const metrics = { EMA10: f2(e10), EMA30: f2(e30), ROC10: f2(r10) + '%', score: f2(score), ATRpct: risk.atrPct == null ? '—' : f2(risk.atrPct) + '%' };
      if (score > 4 && !hasPosition)
        return {
          action: 'BUY',
          signal: 'POSITIVE',
          reason: `Momentum positivo: EMA10 ${f2(e10)} acima da EMA30 ${f2(e30)} e variação de 10 períodos em +${f2(r10)}% (score ${f2(score)} > 4).`,
          metrics: { ...metrics, score },
        };
      if (score < -4 && hasPosition)
        return {
          action: 'SELL',
          signal: 'NEGATIVE',
          reason: `Momentum negativo: score ${f2(score)} abaixo de −4 (EMA10 ${f2(e10)} vs EMA30 ${f2(e30)}, ROC10 ${f2(r10)}%). Encerrando posição para conter perdas.`,
          metrics,
        };
      return { action: 'HOLD', signal: 'NEUTRAL', reason: `Momentum neutro (score ${f2(score)} dentro de ±4).`, metrics };
    }

    case 'TREND_FOLLOWING': {
      const e20 = ema(closes, 20);
      const e50 = ema(closes, 50);
      if (e20 == null || e50 == null) return null;
      const up = e20 > e50;
      const metrics = { EMA20: f2(e20), EMA50: f2(e50), spread: f2(((e20 - e50) / e50) * 100) + '%' };
      if (up && !hasPosition)
        return {
          action: 'BUY',
          signal: 'POSITIVE',
          reason: `Tendência de alta: EMA20 ${f2(e20)} acima da EMA50 ${f2(e50)} (spread +${f2(((e20 - e50) / e50) * 100)}%).`,
          metrics,
        };
      if (!up && hasPosition)
        return {
          action: 'SELL',
          signal: 'NEGATIVE',
          reason: `Tendência revertida: EMA20 ${f2(e20)} abaixo da EMA50 ${f2(e50)}. Encerrando exposição.`,
          metrics,
        };
      return { action: 'HOLD', signal: up ? 'POSITIVE' : 'NEGATIVE', reason: `Estrutura de tendência mantida (${up ? 'alta' : 'baixa'}).`, metrics };
    }

    case 'MEAN_REVERSION': {
      const r = rsi(closes, 14);
      if (r == null) return null;
      const metrics = { RSI14: f2(r) };
      if (r < 30 && !hasPosition)
        return {
          action: 'BUY',
          signal: 'POSITIVE',
          reason: `RSI14 em ${f2(r)} — zona de sobrevenda (<30). Expectativa de reversão à média.`,
          metrics,
        };
      if (r > 70 && hasPosition)
        return {
          action: 'SELL',
          signal: 'NEGATIVE',
          reason: `RSI14 em ${f2(r)} — zona de sobrecompra (>70). Realizando lucro.`,
          metrics,
        };
      return { action: 'HOLD', signal: 'NEUTRAL', reason: `RSI14 neutro em ${f2(r)} (faixa 30–70).`, metrics };
    }

    case 'DCA': {
      const daysSince = lastDcaBuyTs ? (Date.now() - lastDcaBuyTs) / 86_400_000 : Infinity;
      const metrics = { diasDesdeCompra: lastDcaBuyTs ? f2(daysSince) : '—', SMA50: f2(sma(closes, 50)) };
      if (daysSince >= 7 && !hasPosition)
        return {
          action: 'BUY',
          signal: 'NEUTRAL',
          reason: `DCA programado: intervalo de 7 dias decorrido (última compra há ${lastDcaBuyTs ? f2(daysSince) : '—'} dias). Entrada fracionada independente do preço (${f2(last)}).`,
          metrics,
        };
      if (daysSince >= 7 && hasPosition)
        return {
          action: 'HOLD',
          signal: 'NEUTRAL',
          reason: 'DCA: posição já ativa no ativo; próxima janela respeitará o intervalo.',
          metrics,
        };
      return { action: 'HOLD', signal: 'NEUTRAL', reason: `DCA: aguardando janela (próxima em ${f2(Math.max(0, 7 - daysSince))} dias).`, metrics };
    }

    case 'BREAKOUT': {
      const ch = donchian(klines, 20);
      if (!ch) return null;
      const metrics = { Donchian20_high: f2(ch.high), Donchian20_low: f2(ch.low), close: f2(last) };
      if (last > ch.high && !hasPosition)
        return {
          action: 'BUY',
          signal: 'POSITIVE',
          reason: `Rompeu a máxima de 20 dias (${f2(ch.high)}): fechamento em ${f2(last)}. Entrada a favor do rompimento.`,
          metrics,
        };
      if (last < ch.low && hasPosition)
        return {
          action: 'SELL',
          signal: 'NEGATIVE',
          reason: `Perdeu a mínima de 20 dias (${f2(ch.low)}): fechamento em ${f2(last)}. Stop estrutural acionado.`,
          metrics,
        };
      return { action: 'HOLD', signal: 'NEUTRAL', reason: `Preço dentro do canal de Donchian 20 (${f2(ch.low)} – ${f2(ch.high)}).`, metrics };
    }

    default:
      return null;
  }
}