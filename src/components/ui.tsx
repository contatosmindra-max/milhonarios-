// ─────────────────────────────────────────────────────────────
// Design system — primitivos de interface do WEALTH TERMINAL.
// Estética institucional: bordas 1px, raios 2–3px, densidade alta.
// ─────────────────────────────────────────────────────────────
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import clsx from 'clsx';
import { AlertTriangle, Check, Info, X, XCircle } from 'lucide-react';
import { fmtPct } from '../lib/format';

// ── Button ───────────────────────────────────────────────────
type BtnVariant = 'default' | 'primary' | 'buy' | 'sell' | 'ghost' | 'danger';

export function Button({
  variant = 'default',
  size = 'md',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: BtnVariant;
  size?: 'sm' | 'md';
}) {
  const base: Record<BtnVariant, string> = {
    default: 'bg-panel-raised border-line-strong text-ink-hi hover:bg-[#1a212a] hover:border-[#333e4c]',
    primary: 'bg-[#232c37] border-[#3a4757] text-ink-hi hover:bg-[#2a3542]',
    buy: 'bg-pos-dim/25 border-pos-dim text-pos-bright hover:bg-pos-dim/40',
    sell: 'bg-neg-dim/25 border-neg-dim text-neg-bright hover:bg-neg-dim/40',
    ghost: 'bg-transparent border-transparent text-ink-mid hover:text-ink-hi hover:bg-panel-raised',
    danger: 'bg-transparent border-neg-dim text-neg-bright hover:bg-neg-dim/20',
  };
  return (
    <button
      className={clsx(
        base[variant],
        size === 'sm' ? 'h-6 px-2 text-2xs' : 'h-7 px-2.5 text-xs',
        'font-medium rounded-sm border transition-colors duration-100 inline-flex items-center justify-center gap-1.5 select-none disabled:opacity-40 disabled:cursor-not-allowed focus-ring',
        className,
      )}
      {...props}
    />
  );
}

// ── Panel ────────────────────────────────────────────────────
export function Panel({
  title,
  subtitle,
  actions,
  children,
  className,
  bodyClassName,
  dense,
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  dense?: boolean;
}) {
  return (
    <section className={clsx('panel flex flex-col min-w-0', className)}>
      {(title || actions) && (
        <header className="panel-title">
          <div className="flex items-baseline gap-2 min-w-0">
            <h2 className="text-2xs font-semibold uppercase tracking-[0.09em] text-ink-mid truncate">
              {title}
            </h2>
            {subtitle && <span className="text-2xs text-ink-low truncate">{subtitle}</span>}
          </div>
          {actions && <div className="flex items-center gap-1.5 shrink-0">{actions}</div>}
        </header>
      )}
      <div className={clsx('min-h-0 flex-1', dense ? '' : 'p-3', bodyClassName)}>{children}</div>
    </section>
  );
}

// ── Badge / Chip ─────────────────────────────────────────────
export function Badge({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: 'neutral' | 'pos' | 'neg' | 'warn' | 'steel' | 'muted';
  children: React.ReactNode;
  className?: string;
}) {
  const tones = {
    neutral: 'bg-panel-raised text-ink-mid border border-line',
    pos: 'bg-pos-tint text-pos-bright border border-pos-dim/50',
    neg: 'bg-neg-tint text-neg-bright border border-neg-dim/50',
    warn: 'bg-warn-tint text-warn border border-warn-dim/50',
    steel: 'bg-steel/15 text-steel-bright border border-steel/40',
    muted: 'bg-transparent text-ink-low border border-line',
  };
  return (
    <span
      className={clsx(
        'chip uppercase tracking-[0.06em]',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function SourceBadge({ source }: { source: 'BINANCE' | 'COINGECKO' | 'CACHE' | 'SIM' }) {
  const tone = source === 'BINANCE' ? 'pos' : source === 'COINGECKO' ? 'steel' : 'warn';
  return (
    <Badge tone={tone as 'pos' | 'steel' | 'warn'} className="normal-case tracking-normal font-mono text-[9px]">
      {source === 'CACHE' ? 'CACHE LOCAL' : source}
    </Badge>
  );
}

// ── Delta (variação percentual) ──────────────────────────────
export function Delta({
  value,
  className,
  digits = 2,
  arrow = false,
}: {
  value: number | null;
  className?: string;
  digits?: number;
  arrow?: boolean;
}) {
  if (value == null || !isFinite(value))
    return <span className={clsx('num text-ink-low', className)}>—</span>;
  const pos = value > 0;
  const flat = value === 0;
  return (
    <span
      className={clsx(
        'num',
        flat ? 'text-ink-mid' : pos ? 'text-pos-bright' : 'text-neg-bright',
        className,
      )}
    >
      {arrow && !flat ? (pos ? '▲ ' : '▼ ') : ''}
      {fmtPct(value, { digits })}
    </span>
  );
}

// ── Input / Select / Segmented ───────────────────────────────
export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }
>(function Input({ className, invalid, ...props }, ref) {
  return (
    <input
      ref={ref}
      className={clsx(
        'h-7 w-full bg-panel-input border border-line rounded-sm px-2 text-sm text-ink-hi',
        'placeholder:text-ink-faint focus-ring transition-colors',
        invalid && 'border-neg-dim',
        className,
      )}
      {...props}
    />
  );
});

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={clsx(
        'h-7 bg-panel-input border border-line rounded-sm pl-2 pr-6 text-sm text-ink-hi',
        'focus-ring appearance-none cursor-pointer transition-colors',
        'bg-no-repeat bg-[right_6px_center] bg-[length:10px]',
        className,
      )}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%23616D7C' fill='none' stroke-width='1.5'/%3E%3C/svg%3E\")",
      }}
      {...props}
    >
      {children}
    </select>
  );
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={clsx('block', className)}>
      <span className="label mb-1 block">{label}</span>
      {children}
      {hint && <span className="block mt-1 text-2xs text-ink-low">{hint}</span>}
    </label>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  className,
}: {
  options: { value: T; label: React.ReactNode; title?: string }[];
  value: T;
  onChange: (v: T) => void;
  size?: 'sm' | 'md';
  className?: string;
}) {
  return (
    <div
      className={clsx(
        'inline-flex items-stretch bg-panel-deep border border-line rounded-sm p-[2px] gap-[2px]',
        className,
      )}
      role="tablist"
    >
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={clsx(
            'rounded-[2px] font-medium transition-colors duration-100 whitespace-nowrap',
            size === 'sm' ? 'px-1.5 h-[20px] text-2xs' : 'px-2 h-[22px] text-xs',
            value === o.value
              ? 'bg-panel-raised text-ink-hi border border-line-strong'
              : 'text-ink-low hover:text-ink-mid border border-transparent',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ── Stat (bloco métrico com divisor) ─────────────────────────
export function Stat({
  label,
  value,
  sub,
  tone,
  className,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: 'pos' | 'neg' | 'warn';
  className?: string;
}) {
  return (
    <div className={clsx('min-w-0', className)}>
      <div className="label truncate">{label}</div>
      <div
        className={clsx(
          'num text-md mt-0.5 truncate',
          tone === 'pos' && 'text-pos-bright',
          tone === 'neg' && 'text-neg-bright',
          tone === 'warn' && 'text-warn',
          !tone && 'text-ink-hi',
        )}
      >
        {value}
      </div>
      {sub != null && <div className="text-2xs text-ink-low mt-0.5 truncate num">{sub}</div>}
    </div>
  );
}

// ── Modal ────────────────────────────────────────────────────
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  width = 'max-w-md',
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fadein">
      <div className="absolute inset-0 bg-black/65" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        className={clsx('relative w-full panel shadow-pop animate-rise', width)}
      >
        <header className="flex items-center justify-between px-3 h-9 border-b border-line-faint">
          <h3 className="text-2xs font-semibold uppercase tracking-[0.09em] text-ink-mid">{title}</h3>
          <button
            onClick={onClose}
            className="text-ink-low hover:text-ink-hi transition-colors p-1"
            aria-label="Fechar"
          >
            <X size={13} />
          </button>
        </header>
        <div className="p-3 max-h-[70vh] overflow-y-auto">{children}</div>
        {footer && (
          <footer className="flex items-center justify-end gap-2 px-3 h-11 border-t border-line-faint">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}

// ── Toasts ───────────────────────────────────────────────────
export interface ToastMsg {
  id: number;
  kind: 'success' | 'error' | 'info' | 'warn';
  title: string;
  body?: string;
}

const ToastCtx = createContext<{ push: (t: Omit<ToastMsg, 'id'>) => void }>({ push: () => {} });

export function useToast() {
  return useContext(ToastCtx);
}

let toastSeq = 1;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const push = useCallback((t: Omit<ToastMsg, 'id'>) => {
    const id = toastSeq++;
    setToasts((prev) => [...prev.slice(-3), { ...t, id }]);
    setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), 4200);
  }, []);
  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="fixed bottom-3 right-3 z-[60] flex flex-col gap-1.5 w-[320px] pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto panel shadow-drop px-3 py-2 flex items-start gap-2 animate-rise"
          >
            <span className="mt-[1px] shrink-0">
              {t.kind === 'success' && <Check size={13} className="text-pos-bright" />}
              {t.kind === 'error' && <XCircle size={13} className="text-neg-bright" />}
              {t.kind === 'warn' && <AlertTriangle size={13} className="text-warn" />}
              {t.kind === 'info' && <Info size={13} className="text-steel-bright" />}
            </span>
            <div className="min-w-0">
              <div className="text-xs font-medium text-ink-hi">{t.title}</div>
              {t.body && <div className="text-2xs text-ink-mid mt-0.5 break-words">{t.body}</div>}
            </div>
            <button
              className="ml-auto text-ink-faint hover:text-ink-mid"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              aria-label="Dispensar"
            >
              <X size={11} />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ── Skeleton / Empty / Error ─────────────────────────────────
export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('bg-panel-raised/70 rounded-sm animate-pulse', className)} />;
}

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
  className,
}: {
  icon?: React.ComponentType<{ size?: number | string; className?: string; strokeWidth?: number | string }>;
  title: string;
  body?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx('flex flex-col items-center justify-center text-center py-8 px-4', className)}>
      {Icon && <Icon size={20} className="text-ink-faint mb-2" strokeWidth={1.5} />}
      <div className="text-xs font-medium text-ink-mid">{title}</div>
      {body && <div className="text-2xs text-ink-low mt-1 max-w-[360px] leading-relaxed">{body}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function UnavailableState({
  title = 'Fonte de dados indisponível',
  body = 'Não foi possível obter dados da exchange. Nenhum valor é simulado ou inventado — as informações serão exibidas quando a conexão restabelecer.',
  onRetry,
  compact,
}: {
  title?: string;
  body?: string;
  onRetry?: () => void;
  compact?: boolean;
}) {
  return (
    <div
      className={clsx(
        'flex flex-col items-center justify-center text-center border border-dashed border-line-strong rounded-sm bg-panel-deep/50',
        compact ? 'py-5 px-3' : 'py-10 px-4',
      )}
    >
      <AlertTriangle size={compact ? 16 : 20} className="text-warn mb-2" strokeWidth={1.5} />
      <div className="text-xs font-medium text-ink-mid">{title}</div>
      {!compact && <div className="text-2xs text-ink-low mt-1 max-w-[420px] leading-relaxed">{body}</div>}
      {onRetry && (
        <Button size="sm" className="mt-3" onClick={onRetry}>
          Tentar novamente
        </Button>
      )}
    </div>
  );
}

// ── Tooltip (CSS puro, sem dependências) ─────────────────────
export function Tooltip({
  label,
  children,
  side = 'top',
}: {
  label: string;
  children: React.ReactNode;
  side?: 'top' | 'bottom';
}) {
  return (
    <span className="relative inline-flex group/tt">
      {children}
      <span
        className={clsx(
          'pointer-events-none absolute left-1/2 -translate-x-1/2 z-40 whitespace-nowrap',
          'px-1.5 py-1 text-2xs bg-[#1a212a] border border-line-strong rounded-sm text-ink-mid',
          'opacity-0 group-hover/tt:opacity-100 transition-opacity duration-100 shadow-drop',
          side === 'top' ? 'bottom-[calc(100%+4px)]' : 'top-[calc(100%+4px)]',
        )}
      >
        {label}
      </span>
    </span>
  );
}

// ── Tabela helpers ───────────────────────────────────────────
export function TableWrap({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={clsx('overflow-x-auto', className)}>
      <table className="w-full border-collapse">{children}</table>
    </div>
  );
}

export function Th({
  children,
  align = 'left',
  className,
  onClick,
  active,
}: {
  children?: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  className?: string;
  onClick?: () => void;
  active?: boolean;
}) {
  return (
    <th
      className={clsx(
        'th border-b border-line',
        align === 'right' && 'text-right',
        align === 'center' && 'text-center',
        onClick && 'cursor-pointer hover:text-ink-mid',
        active && 'text-ink-hi',
        className,
      )}
      onClick={onClick}
    >
      {children}
    </th>
  );
}

export function Td({
  children,
  align = 'left',
  className,
  mono,
  colSpan,
}: {
  children?: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  className?: string;
  mono?: boolean;
  colSpan?: number;
}) {
  return (
    <td
      className={clsx(
        'td border-b border-line-faint',
        align === 'right' && 'text-right',
        align === 'center' && 'text-center',
        mono && 'num',
        className,
      )}
      colSpan={colSpan}
    >
      {children}
    </td>
  );
}

export function Tr({
  children,
  className,
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <tr
      className={clsx('border-b border-line-faint last:border-0', onClick && 'cursor-pointer row-hover', className)}
      onClick={onClick}
    >
      {children}
    </tr>
  );
}

// ── Barra de proporção (distribuição) ───────────────────────
export function WeightBar({ pct, tone = 'steel' }: { pct: number; tone?: 'steel' | 'pos' | 'neg' | 'warn' }) {
  const colors = {
    steel: 'bg-steel/70',
    pos: 'bg-pos/70',
    neg: 'bg-neg/70',
    warn: 'bg-warn/70',
  };
  return (
    <span className="inline-block align-middle w-14 h-[5px] bg-panel-deep border border-line-faint rounded-[1px] overflow-hidden">
      <span
        className={clsx('block h-full', colors[tone])}
        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
      />
    </span>
  );
}

// ── StatusDot ────────────────────────────────────────────────
export function StatusDot({ tone, pulse }: { tone: 'pos' | 'warn' | 'neg' | 'muted'; pulse?: boolean }) {
  const map = {
    pos: 'bg-pos-bright',
    warn: 'bg-warn',
    neg: 'bg-neg-bright',
    muted: 'bg-ink-faint',
  };
  return (
    <span className="relative inline-flex h-[7px] w-[7px] shrink-0">
      {pulse && <span className={clsx('absolute inline-flex h-full w-full rounded-full opacity-60 animate-blink', map[tone])} />}
      <span className={clsx('relative inline-flex h-[7px] w-[7px] rounded-full', map[tone])} />
    </span>
  );
}

// ── Key/Value linha ──────────────────────────────────────────
export function KV({ k, v, mono = true }: { k: React.ReactNode; v: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-[5px] border-b border-line-faint last:border-0">
      <span className="text-2xs text-ink-low shrink-0">{k}</span>
      <span className={clsx('text-xs text-ink-hi text-right truncate', mono && 'num')}>{v}</span>
    </div>
  );
}

// ── Hook: relógio UTC ────────────────────────────────────────
export function useUtcClock(intervalMs = 1000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

// ── Hook: título de página ───────────────────────────────────
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · WEALTH TERMINAL`;
  }, [title]);
}

export function useIsNarrow(breakpoint = 1024): boolean {
  const [narrow, setNarrow] = useState(() => window.innerWidth < breakpoint);
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < breakpoint);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [breakpoint]);
  return narrow;
}

export function useUid(prefix: string): string {
  const id = useId();
  return `${prefix}${id.replace(/[:]/g, '')}`;
}