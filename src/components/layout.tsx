// ─────────────────────────────────────────────────────────────
// Shell da aplicação — navegação lateral compacta + barra
// superior de controle. Identidade institucional do terminal.
// ─────────────────────────────────────────────────────────────
import React, { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import {
  ArrowLeftRight,
  BarChart3,
  CandlestickChart,
  Download,
  FileInput,
  Gauge,
  Image,
  Menu,
  Radar,
  RefreshCcw,
  ScrollText,
  ShieldAlert,
  Wallet,
  X,
} from 'lucide-react';
import { useSourceStatus } from '../hooks/market';
import { useStore } from '../lib/store';
import { fmtDateTimeUTC, timeAgo } from '../lib/format';
import { Badge, Button, Modal, StatusDot, useToast, useUtcClock } from './ui';

const NAV = [
  {
    section: 'Monitor',
    items: [
      { to: '/', label: 'Overview', icon: Gauge, end: true },
      { to: '/markets', label: 'Markets', icon: CandlestickChart },
      { to: '/portfolio', label: 'Portfolio', icon: Wallet },
      { to: '/trading', label: 'Trading', icon: ArrowLeftRight },
    ],
  },
  {
    section: 'Registros',
    items: [
      { to: '/transactions', label: 'Transactions', icon: ScrollText },
      { to: '/analytics', label: 'Analytics', icon: BarChart3 },
    ],
  },
  {
    section: 'Sistemas',
    items: [
      { to: '/atlas', label: 'ATLAS', icon: Radar },
      { to: '/import', label: 'Import', icon: FileInput },
      { to: '/studio', label: 'Studio', icon: Image },
    ],
  },
];

const TITLES: Record<string, { title: string; sub: string }> = {
  '/': { title: 'Overview', sub: 'Consolidado patrimonial' },
  '/markets': { title: 'Markets', sub: 'Central de mercado · dados de exchange' },
  '/portfolio': { title: 'Portfolio', sub: 'Gestão de patrimônio · carteiras múltiplas' },
  '/trading': { title: 'Trading', sub: 'Terminal de negociação simulada' },
  '/transactions': { title: 'Transactions', sub: 'Histórico financeiro completo' },
  '/analytics': { title: 'Analytics', sub: 'Inteligência financeira' },
  '/atlas': { title: 'ATLAS', sub: 'Autonomous Trading System · simulação' },
  '/import': { title: 'Import Center', sub: 'Padrão WEALTH_IMPORT_V1' },
  '/studio': { title: 'Studio', sub: 'Composições da plataforma' },
};

function BrandMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="4" fill="#12171D" stroke="#28313D" strokeWidth="1" />
      <rect x="7" y="12" width="4" height="10" fill="#3EC587" />
      <rect x="8.3" y="8" width="1.4" height="18" fill="#3EC587" />
      <rect x="14" y="16" width="4" height="8" fill="#E06060" />
      <rect x="15.3" y="12" width="1.4" height="16" fill="#E06060" />
      <rect x="21" y="10" width="4" height="8" fill="#8CA3C0" />
      <rect x="22.3" y="7" width="1.4" height="14" fill="#8CA3C0" />
    </svg>
  );
}

function SourceChip() {
  const status = useSourceStatus();
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 10_000);
    return () => clearInterval(t);
  }, []);
  const tone =
    status.provider === 'BINANCE' ? 'pos' : status.provider === 'COINGECKO' ? 'warn' : 'neg';
  const label =
    status.provider === 'OFFLINE'
      ? 'OFFLINE'
      : status.provider === 'BINANCE'
        ? 'BINANCE'
        : 'COINGECKO';
  return (
    <div
      className="hidden sm:flex items-center gap-1.5 h-6 px-2 bg-panel-deep border border-line rounded-sm"
      title={
        status.lastError
          ? `Último erro: ${status.lastError}`
          : `Fonte de dados de mercado · ${status.requests} requisições`
      }
    >
      <StatusDot tone={tone as 'pos' | 'warn' | 'neg'} pulse={status.provider !== 'OFFLINE'} />
      <span className="text-2xs font-mono text-ink-mid">{label}</span>
      {status.lastSuccessAt && (
        <span className="text-2xs font-mono text-ink-faint">{timeAgo(status.lastSuccessAt)}</span>
      )}
    </div>
  );
}

function Clock() {
  const now = useUtcClock();
  return (
    <div className="hidden md:flex items-center gap-1.5 h-6 px-2 bg-panel-deep border border-line rounded-sm">
      <span className="text-2xs text-ink-faint font-mono">UTC</span>
      <span className="text-2xs font-mono text-ink-mid tabular">{fmtDateTimeUTC(now.getTime()).slice(11)}</span>
      <span className="text-2xs font-mono text-ink-faint tabular">{fmtDateTimeUTC(now.getTime()).slice(2, 10)}</span>
    </div>
  );
}

function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const account = useStore((s) => s.account);
  const resetSimulation = useStore((s) => s.resetSimulation);
  const exportBackup = useStore((s) => s.exportBackup);
  const restoreBackup = useStore((s) => s.restoreBackup);
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirmText, setConfirmText] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const toast = useToast();

  const download = (name: string, content: string, type = 'application/json') => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <Modal open={open} onClose={onClose} title="Conta & Sistema" width="max-w-lg">
        <div className="space-y-4">
          <div className="border border-line rounded-sm bg-panel-deep/60 p-3">
            <div className="label mb-2">Identificação da conta virtual</div>
            <div className="flex items-center justify-between gap-3">
              <span className="num text-md text-ink-hi">{account?.id ?? '—'}</span>
              <div className="flex items-center gap-1.5">
                <Badge tone={account?.mode === 'SUPABASE' ? 'steel' : 'muted'}>
                  {account?.mode === 'SUPABASE' ? 'SUPABASE' : 'MODO LOCAL'}
                </Badge>
                <Button
                  size="sm"
                  onClick={() => {
                    void navigator.clipboard?.writeText(account?.id ?? '');
                    toast.push({ kind: 'info', title: 'ID copiado' });
                  }}
                >
                  Copiar
                </Button>
              </div>
            </div>
            {account && (
              <div className="mt-2 text-2xs text-ink-low num">
                Criada em {fmtDateTimeUTC(account.createdAt)} UTC
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button onClick={() => download(`wealth-terminal-backup-${Date.now()}.json`, exportBackup())}>
              <Download size={12} /> Exportar backup
            </Button>
            <Button onClick={() => fileRef.current?.click()}>
              <RefreshCcw size={12} /> Restaurar backup
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const text = await f.text();
                const ok = restoreBackup(text);
                toast.push(
                  ok
                    ? { kind: 'success', title: 'Backup restaurado', body: f.name }
                    : { kind: 'error', title: 'Falha ao restaurar', body: 'Arquivo inválido ou de outra versão.' },
                );
                e.target.value = '';
              }}
            />
            <Button variant="danger" onClick={() => setConfirmOpen(true)}>
              <ShieldAlert size={12} /> Resetar simulação
            </Button>
          </div>

          <p className="text-2xs text-ink-low leading-relaxed border-t border-line-faint pt-3">
            Ambiente de <span className="text-ink-mid">simulação</span>. Nenhum valor real é
            movimentado e nenhuma ordem é enviada a corretoras. Cotações de mercado provêm de
            fontes públicas identificadas; indisponibilidades são exibidas como tal.
          </p>
        </div>
      </Modal>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Resetar simulação"
        width="max-w-sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              disabled={confirmText !== 'RESETAR'}
              onClick={() => {
                resetSimulation();
                setConfirmOpen(false);
                setConfirmText('');
                toast.push({ kind: 'warn', title: 'Simulação reiniciada', body: 'Capital inicial re-semeado.' });
              }}
            >
              Confirmar reset
            </Button>
          </>
        }
      >
        <p className="text-xs text-ink-mid leading-relaxed">
          Isso apaga posições, ordens, histórico, decisões do ATLAS e snapshots desta simulação e
          reinicia o capital inicial. A ação é irreversível (exporte um backup antes, se desejar).
        </p>
        <div className="mt-3">
          <div className="label mb-1">Digite RESETAR para confirmar</div>
          <input
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            className="h-7 w-full bg-panel-input border border-line rounded-sm px-2 text-sm num focus-ring"
            placeholder="RESETAR"
          />
        </div>
      </Modal>
    </>
  );
}

export default function Shell() {
  const account = useStore((s) => s.account);
  const [drawer, setDrawer] = useState(false);
  const [settings, setSettings] = useState(false);
  const location = useLocation();
  const toast = useToast();

  const meta = TITLES[location.pathname] ?? TITLES[`/${location.pathname.split('/')[1]}`] ?? {
    title: location.pathname.split('/')[1] ?? '',
    sub: '',
  };

  // Notificações discretas de execuções (ordens que cruzaram o mercado)
  useEffect(() => {
    const onFill = ((e: CustomEvent) => {
      const tx = e.detail?.tx;
      if (!tx) return;
      toast.push({
        kind: tx.side === 'BUY' ? 'success' : 'warn',
        title: `Ordem executada · ${tx.side === 'BUY' ? 'COMPRA' : 'VENDA'} ${tx.asset}`,
        body: `${tx.qty} @ ${tx.price.toLocaleString('en-US')} · taxa $${tx.fee.toFixed(2)} · ${tx.ref}`,
      });
    }) as unknown as EventListener;
    const onCycle = ((e: CustomEvent) => {
      toast.push({
        kind: 'info',
        title: 'ATLAS · ciclo concluído',
        body: e.detail?.summary ?? '',
      });
    }) as unknown as EventListener;
    window.addEventListener('wt:fill', onFill);
    window.addEventListener('wt:atlas-cycle', onCycle);
    return () => {
      window.removeEventListener('wt:fill', onFill);
      window.removeEventListener('wt:atlas-cycle', onCycle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => setDrawer(false), [location.pathname]);

  const navClass = ({ isActive }: { isActive: boolean }) =>
    clsx(
      'flex items-center gap-2.5 h-8 px-2.5 rounded-sm text-xs transition-colors duration-100 border',
      isActive
        ? 'bg-panel-raised text-ink-hi border-line-strong'
        : 'text-ink-low border-transparent hover:text-ink-mid hover:bg-panel-raised/60',
    );

  return (
    <div className="h-full flex bg-base">
      {/* Sidebar — desktop */}
      <aside className="hidden md:flex flex-col w-12 xl:w-52 border-r border-line bg-panel-deep shrink-0">
        <div className="h-11 flex items-center gap-2 px-3 border-b border-line shrink-0">
          <BrandMark size={20} />
          <span className="hidden xl:block text-xs font-semibold tracking-[0.14em] text-ink-hi whitespace-nowrap">
            WEALTH<span className="text-ink-low font-normal">TERMINAL</span>
          </span>
        </div>
        <nav className="flex-1 py-2 px-1.5 xl:px-2 space-y-3 overflow-y-auto">
          {NAV.map((group) => (
            <div key={group.section}>
              <div className="hidden xl:block label px-2.5 pb-1.5 pt-1">{group.section}</div>
              <div className="space-y-0.5">
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={(item as { end?: boolean }).end}
                    className={navClass}
                    title={item.label}
                  >
                    <item.icon size={15} strokeWidth={1.6} className="shrink-0" />
                    <span className="hidden xl:block truncate">{item.label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="p-2 border-t border-line hidden xl:block">
          <div className="text-2xs text-ink-faint num leading-relaxed">
            v1.0.0 · build local
            <br />
            <span className="text-ink-low">{account?.id}</span>
          </div>
        </div>
      </aside>

      {/* Drawer — mobile */}
      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} />
          <aside className="absolute left-0 top-0 bottom-0 w-56 bg-panel-deep border-r border-line flex flex-col animate-fadein">
            <div className="h-11 flex items-center justify-between px-3 border-b border-line">
              <div className="flex items-center gap-2">
                <BrandMark size={18} />
                <span className="text-xs font-semibold tracking-[0.14em]">WEALTH TERMINAL</span>
              </div>
              <button onClick={() => setDrawer(false)} className="text-ink-low hover:text-ink-hi">
                <X size={15} />
              </button>
            </div>
            <nav className="flex-1 py-2 px-2 space-y-3 overflow-y-auto">
              {NAV.map((group) => (
                <div key={group.section}>
                  <div className="label px-2.5 pb-1.5 pt-1">{group.section}</div>
                  <div className="space-y-0.5">
                    {group.items.map((item) => (
                      <NavLink key={item.to} to={item.to} end={(item as { end?: boolean }).end} className={navClass}>
                        <item.icon size={15} strokeWidth={1.6} />
                        <span>{item.label}</span>
                      </NavLink>
                    ))}
                  </div>
                </div>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Coluna principal */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-11 shrink-0 flex items-center gap-3 px-3 border-b border-line bg-panel-deep">
          <button
            className="md:hidden text-ink-low hover:text-ink-hi p-1"
            onClick={() => setDrawer(true)}
            aria-label="Menu"
          >
            <Menu size={16} />
          </button>
          <div className="min-w-0">
            <h1 className="text-xs font-semibold tracking-[0.06em] uppercase text-ink-hi truncate">
              {meta.title}
            </h1>
            <p className="text-2xs text-ink-low truncate hidden sm:block -mt-[1px]">{meta.sub}</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Badge tone="muted" className="hidden lg:inline-flex normal-case tracking-normal">
              MERCADO 24/7 · ABERTO
            </Badge>
            <SourceChip />
            <Clock />
            <button
              onClick={() => setSettings(true)}
              className="flex items-center gap-1.5 h-6 px-2 bg-panel-deep border border-line rounded-sm hover:border-line-strong transition-colors"
              title="Conta & sistema"
            >
              <StatusDot tone="pos" />
              <span className="text-2xs font-mono text-ink-mid">{account?.id ?? '—'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 min-h-0 overflow-y-auto">
          <Outlet />
        </main>
      </div>

      <SettingsModal open={settings} onClose={() => setSettings(false)} />
    </div>
  );
}