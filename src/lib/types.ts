// ─────────────────────────────────────────────────────────────
// WEALTH TERMINAL — tipos centrais do domínio
// Todas as operações são SIMULADAS. Nenhum valor real envolvido.
// ─────────────────────────────────────────────────────────────

export type Side = 'BUY' | 'SELL';

export type OrderType = 'MARKET' | 'LIMIT' | 'STOP_LOSS' | 'TAKE_PROFIT';

export type OrderStatus =
  | 'OPEN'
  | 'FILLED'
  | 'CANCELED'
  | 'REJECTED'
  | 'EXPIRED';

export type TxSource = 'SEED' | 'MANUAL' | 'ATLAS' | 'IMPORT';

export type WalletId =
  | 'LONG_TERM'
  | 'TRADING'
  | 'CRYPTO_RESERVE'
  | 'EXPERIMENTAL'
  | 'PASSIVE_INCOME';

export const WALLETS: { id: WalletId; label: string; desc: string }[] = [
  { id: 'LONG_TERM', label: 'Long Term', desc: 'Posições de longo prazo' },
  { id: 'TRADING', label: 'Trading', desc: 'Operações táticas e ATLAS' },
  { id: 'CRYPTO_RESERVE', label: 'Crypto Reserve', desc: 'Reserva de valor' },
  { id: 'EXPERIMENTAL', label: 'Experimental', desc: 'Alto risco / pesquisa' },
  { id: 'PASSIVE_INCOME', label: 'Passive Income', desc: 'Renda simulada' },
];

export const WALLET_LABEL: Record<WalletId, string> = Object.fromEntries(
  WALLETS.map((w) => [w.id, w.label]),
) as Record<WalletId, string>;

export interface Position {
  wallet: WalletId;
  asset: string; // ex.: BTC
  qty: number;
  avgCost: number; // preço médio em USDT (inclui taxas de compra)
  realizedPnl: number; // lucro realizado acumulado nesta posição (USDT)
  openedAt: number; // timestamp da primeira abertura
  updatedAt: number;
}

export interface Tx {
  id: string; // uuid interno
  ref: string; // referência legível, ex.: WT-4F2A9C
  ts: number; // epoch ms (UTC)
  wallet: WalletId;
  asset: string;
  side: Side;
  type: OrderType; // tipo de ordem que originou a execução
  qty: number;
  price: number; // preço de execução (USDT)
  fee: number; // taxa cobrada (USDT)
  total: number; // qty * price (bruto, USDT)
  source: TxSource;
  orderId?: string;
  externalId?: string; // id externo (importações) para detecção de duplicatas
  note?: string;
}

export interface Order {
  id: string;
  ref: string;
  createdAt: number;
  updatedAt: number;
  wallet: WalletId;
  asset: string;
  side: Side;
  type: OrderType;
  qty: number;
  limitPrice?: number; // LIMIT
  stopPrice?: number; // STOP_LOSS / TAKE_PROFIT
  status: OrderStatus;
  filledQty: number;
  filledAvg?: number;
  source: TxSource;
  reason?: string; // justificativa (ATLAS / risco)
}

export type StrategyId =
  | 'MOMENTUM'
  | 'TREND_FOLLOWING'
  | 'MEAN_REVERSION'
  | 'DCA'
  | 'BREAKOUT';

export type Signal = 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface AtlasRiskConfig {
  maxOrderUsdt: number; // teto por ordem
  maxOpenPositions: number; // posições ATLAS simultâneas
  dailyLossLimitPct: number; // perda diária máxima (% do capital)
  positionPct: number; // % do capital por entrada
}

export interface AtlasState {
  enabled: boolean;
  wallet: WalletId;
  capitalUsdt: number;
  strategy: StrategyId;
  monitored: string[]; // ativos monitorados
  cycleMinutes: number;
  risk: AtlasRiskConfig;
  lastCycleAt: number | null;
  nextCycleAt: number | null;
  cyclesRun: number;
  realizedPnl: number; // resultado acumulado realizado
  lastSummary: string | null;
}

export type DecisionAction = 'BUY' | 'SELL' | 'HOLD';
export type DecisionStatus =
  | 'EXECUTED'
  | 'SKIPPED'
  | 'FAILED'
  | 'HOLD'
  | 'RISK_BLOCK';

export interface AtlasDecision {
  id: string;
  ts: number;
  asset: string;
  action: DecisionAction;
  strategy: StrategyId;
  signal: Signal;
  riskLevel: RiskLevel;
  status: DecisionStatus;
  reason: string;
  priceAtDecision: number;
  qty?: number;
  notionalUsdt?: number;
  orderRef?: string;
  metrics: Record<string, string | number>;
}

export interface Snapshot {
  ts: number; // epoch ms
  equity: number; // patrimônio total (USDT)
  cash: number;
  invested: number;
}

export interface ImportBatch {
  id: string;
  ts: number;
  filename: string;
  format: 'WEALTH_IMPORT_V1';
  rowsOk: number;
  rowsRejected: number;
  rowsDuplicate: number;
  status: 'IMPORTED' | 'REJECTED';
  note?: string;
}

export interface AccountInfo {
  id: string; // ex.: WT-8F3K2A
  createdAt: number;
  mode: 'LOCAL' | 'SUPABASE';
  supabaseUserId?: string;
}

// ── Mercado ──────────────────────────────────────────────────

export interface MarketTicker {
  asset: string; // BTC
  symbol: string; // BTCUSDT
  name: string;
  last: number;
  changePct24h: number;
  high24h: number;
  low24h: number;
  volumeBase: number; // volume no ativo base
  volumeQuote: number; // volume em USDT
  marketCap?: number | null;
  source: 'BINANCE' | 'COINGECKO';
  at: number; // epoch ms da coleta
}

export interface Kline {
  time: number; // epoch ms (abertura do candle)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface DepthLevel {
  price: number;
  qty: number;
}

export interface MarketDepth {
  asset: string;
  bids: DepthLevel[];
  asks: DepthLevel[];
  at: number;
  source: 'BINANCE';
}

export interface MarketTrade {
  id: number;
  ts: number;
  price: number;
  qty: number;
  isBuyerMaker: boolean; // true = agressor vendeu
}

export type KlineInterval =
  | '15m'
  | '1h'
  | '4h'
  | '1d'
  | '1w';

export type MarketProvider = 'BINANCE' | 'COINGECKO' | 'OFFLINE';

export interface SourceStatus {
  provider: MarketProvider;
  lastSuccessAt: number | null;
  lastError: string | null;
  requests: number;
  failures: number;
}

// ── Importação ───────────────────────────────────────────────

export interface ImportRow {
  lineNo?: number;
  date: string;
  side: Side;
  asset: string;
  qty: number;
  price: number;
  fee: number;
  wallet: WalletId;
  externalId?: string;
  note?: string;
  status: 'OK' | 'ERROR' | 'DUPLICATE';
  errors: string[];
}