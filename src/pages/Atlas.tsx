// ─────────────────────────────────────────────────────────────
// ATLAS — central de controle do sistema autônomo de negociação.
// Status operacional, estratégia, limites de risco, agendamento
// e histórico completo de decisões com justificativa.
// ─────────────────────────────────────────────────────────────
import React, { useMemo, useState } from 'react';
import clsx from 'clsx';
import { ChevronDown, Play, Radar, ShieldCheck } from 'lucide-react';
import { useStore } from '../lib/store';
import { STRATEGIES } from '../lib/atlas/strategies';
import { DEFAULT_ASSETS } from '../lib/market/provider';
import { WALLETS, WALLET_LABEL, type StrategyId } from '../lib/types';
import {
  fmtDateTimeUTC,
  fmtPrice,
  fmtQty,
  fmtSignedUsd,
  fmtUsd,
  posNegCls,
  timeAgo,
} from '../lib/format';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  KV,
  Panel,
  Select,
  Stat,
  StatusDot,
  Td,
  Th,
  Tooltip,
  Tr,
  usePageTitle,
  useToast,
} from '../components/ui';

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={clsx(
        'relative h-[18px] w-8 rounded-full border transition-colors duration-150 shrink-0',
        on ? 'bg-pos-dim/50 border-pos' : 'bg-panel-deep border-line-strong',
      )}
    >
      <span
        className={clsx(
          'absolute top-[2px] h-[12px] w-[12px] rounded-full transition-all duration-150',
          on ? 'left-[16px] bg-pos-bright' : 'left-[2px] bg-ink-faint',
        )}
      />
    </button>
  );
}

const ACTION_TONE = { BUY: 'pos', SELL: 'neg', HOLD: 'muted' } as const;
const STATUS_TONE = {
  EXECUTED: 'pos',
  SKIPPED: 'warn',
  FAILED: 'neg',
  RISK_BLOCK: 'warn',
  HOLD: 'muted',
} as const;

export default function Atlas() {
  usePageTitle('ATLAS');
  const atlas = useStore((s) => s.atlas);
  const decisions = useStore((s) => s.decisions);
  const positions = useStore((s) => s.positions);
  const atlasRunning = useStore((s) => s.atlasRunning);
  const updateAtlas = useStore((s) => s.updateAtlas);
  const runAtlasCycle = useStore((s) => s.runAtlasCycle);
  const toast = useToast();

  const [actionFilter, setActionFilter] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | string>('ALL');
  const [expanded, setExpanded] = useState<string | null>(null);

  const openAtlasPos = useMemo(
    () => positions.filter((p) => p.wallet === atlas.wallet && p.qty > 0),
    [positions, atlas.wallet],
  );

  const filtered = decisions.filter(
    (d) =>
      (actionFilter === 'ALL' || d.action === actionFilter) &&
      (statusFilter === 'ALL' || d.status === statusFilter),
  );

  const toggleMonitored = (asset: string) => {
    const set = new Set(atlas.monitored);
    if (set.has(asset)) set.delete(asset);
    else set.add(asset);
    if (set.size === 0) {
      toast.push({ kind: 'error', title: 'Mínimo de 1 ativo monitorado' });
      return;
    }
    updateAtlas({ monitored: [...set] });
  };

  const runNow = async () => {
    const res = await runAtlasCycle();
    if (res) {
      toast.push({
        kind: 'info',
        title: 'Ciclo manual concluído',
        body: res.summary,
      });
    } else {
      toast.push({ kind: 'warn', title: 'Ciclo já em execução' });
    }
  };

  return (
    <div className="p-3 space-y-3 max-w-[1720px] mx-auto animate-fadein">
      {/* Status operacional */}
      <section className="panel overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 divide-y md:divide-y-0 md:divide-x divide-line-faint">
          <div className="px-3 py-2.5 flex items-center gap-3">
            <Radar size={18} className={atlas.enabled ? 'text-pos-bright' : 'text-ink-faint'} strokeWidth={1.5} />
            <div>
              <div className="label">Status operacional</div>
              <div className="flex items-center gap-2 mt-0.5">
                <StatusDot tone={atlas.enabled ? 'pos' : 'muted'} pulse={atlas.enabled} />
                <span className={clsx('text-sm font-semibold', atlas.enabled ? 'text-pos-bright' : 'text-ink-mid')}>
                  {atlas.enabled ? 'OPERACIONAL' : 'PAUSADO'}
                </span>
                <Switch
                  on={atlas.enabled}
                  label="Ativar/desativar ATLAS"
                  onChange={(v) => {
                    updateAtlas({
                      enabled: v,
                      nextCycleAt: v ? Date.now() : null,
                    });
                    toast.push({
                      kind: v ? 'success' : 'warn',
                      title: v ? 'ATLAS ativado' : 'ATLAS pausado',
                      body: v ? 'Ciclos agendados com dados reais e limites de risco.' : 'Nenhum ciclo será executado.',
                    });
                  }}
                />
              </div>
            </div>
          </div>
          <div className="px-3 py-2.5">
            <Stat label="Estratégia ativa" value={<span className="text-sm">{atlas.strategy.replace('_', ' ')}</span>} sub={`${atlas.monitored.length} ativos monitorados`} />
          </div>
          <div className="px-3 py-2.5">
            <Stat label="Capital virtual" value={fmtUsd(atlas.capitalUsdt, 0)} sub={WALLET_LABEL[atlas.wallet]} />
          </div>
          <div className="px-3 py-2.5">
            <Stat
              label="Resultado acumulado"
              value={<span className={posNegCls(atlas.realizedPnl)}>{fmtSignedUsd(atlas.realizedPnl)}</span>}
              sub={openAtlasPos.length > 0 ? `${openAtlasPos.length} posição(ões) aberta(s)` : 'sem posições abertas'}
            />
          </div>
          <div className="px-3 py-2.5">
            <Stat label="Última análise" value={atlas.lastCycleAt ? timeAgo(atlas.lastCycleAt) : '—'} sub={atlas.lastCycleAt ? fmtDateTimeUTC(atlas.lastCycleAt).slice(5, 16) + ' UTC' : 'nenhum ciclo'} />
          </div>
          <div className="px-3 py-2.5">
            <Stat
              label="Próxima execução"
              value={
                atlas.enabled && atlas.nextCycleAt
                  ? new Date(atlas.nextCycleAt).toISOString().slice(11, 16) + 'Z'
                  : '—'
              }
              sub={`a cada ${atlas.cycleMinutes} min · ${atlas.cyclesRun} ciclo(s)`}
            />
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        {/* Configuração */}
        <div className="xl:col-span-4 space-y-3 min-w-0">
          <Panel title="Configuração da estratégia">
            <div className="space-y-3">
              <div className="space-y-1">
                {STRATEGIES.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => updateAtlas({ strategy: s.id as StrategyId })}
                    className={clsx(
                      'w-full text-left border rounded-sm px-2.5 py-2 transition-colors',
                      atlas.strategy === s.id
                        ? 'border-steel/60 bg-steel/10'
                        : 'border-line bg-panel-deep/40 hover:border-line-strong',
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className={clsx('text-xs font-semibold', atlas.strategy === s.id ? 'text-steel-bright' : 'text-ink-hi')}>
                        {s.name}
                      </span>
                      {atlas.strategy === s.id && <Badge tone="steel">ATIVA</Badge>}
                    </div>
                    <p className="text-2xs text-ink-low leading-relaxed mt-0.5">{s.desc}</p>
                    <p className="text-[9px] text-ink-faint num mt-0.5">{s.params}</p>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="label mb-1 block">Capital virtual (USDT)</span>
                  <Input
                    type="number"
                    className="num"
                    value={atlas.capitalUsdt}
                    min={100}
                    onChange={(e) => updateAtlas({ capitalUsdt: Math.max(0, Number(e.target.value) || 0) })}
                  />
                </label>
                <label className="block">
                  <span className="label mb-1 block">Carteira de operação</span>
                  <Select value={atlas.wallet} onChange={(e) => updateAtlas({ wallet: e.target.value as typeof atlas.wallet })} className="w-full">
                    {WALLETS.map((w) => (
                      <option key={w.id} value={w.id}>{w.label}</option>
                    ))}
                  </Select>
                </label>
                <label className="block">
                  <span className="label mb-1 block">Intervalo do ciclo</span>
                  <Select
                    value={String(atlas.cycleMinutes)}
                    onChange={(e) => updateAtlas({ cycleMinutes: Number(e.target.value) })}
                    className="w-full"
                  >
                    <option value="5">5 minutos</option>
                    <option value="15">15 minutos</option>
                    <option value="60">1 hora</option>
                    <option value="360">6 horas</option>
                    <option value="1440">24 horas</option>
                  </Select>
                </label>
                <div className="flex items-end">
                  <Button className="w-full h-7" onClick={runNow} disabled={atlasRunning || !atlas.enabled}>
                    <Play size={11} />
                    {atlasRunning ? 'Executando…' : 'Executar ciclo agora'}
                  </Button>
                </div>
              </div>

              <div>
                <span className="label mb-1.5 block">Ativos monitorados</span>
                <div className="flex flex-wrap gap-1">
                  {DEFAULT_ASSETS.map((a) => {
                    const on = atlas.monitored.includes(a);
                    return (
                      <button
                        key={a}
                        onClick={() => toggleMonitored(a)}
                        className={clsx(
                          'h-6 px-2 rounded-sm border text-2xs num font-medium transition-colors',
                          on
                            ? 'border-steel/60 bg-steel/15 text-steel-bright'
                            : 'border-line bg-panel-deep text-ink-faint hover:text-ink-mid',
                        )}
                      >
                        {a}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </Panel>

          <Panel title="Limites de risco" subtitle="aplicados a cada ciclo">
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="label mb-1 block">Teto por ordem (USDT)</span>
                <Input
                  type="number"
                  className="num"
                  value={atlas.risk.maxOrderUsdt}
                  onChange={(e) =>
                    updateAtlas({ risk: { ...atlas.risk, maxOrderUsdt: Math.max(0, Number(e.target.value) || 0) } })
                  }
                />
              </label>
              <label className="block">
                <span className="label mb-1 block">Posições simultâneas</span>
                <Input
                  type="number"
                  className="num"
                  value={atlas.risk.maxOpenPositions}
                  min={1}
                  onChange={(e) =>
                    updateAtlas({ risk: { ...atlas.risk, maxOpenPositions: Math.max(1, Number(e.target.value) || 1) } })
                  }
                />
              </label>
              <label className="block">
                <span className="label mb-1 block">Perda diária máx. (%)</span>
                <Input
                  type="number"
                  className="num"
                  value={atlas.risk.dailyLossLimitPct}
                  step={0.5}
                  onChange={(e) =>
                    updateAtlas({ risk: { ...atlas.risk, dailyLossLimitPct: Math.max(0, Number(e.target.value) || 0) } })
                  }
                />
              </label>
              <label className="block">
                <span className="label mb-1 block">Exposição por entrada (%)</span>
                <Input
                  type="number"
                  className="num"
                  value={atlas.risk.positionPct}
                  onChange={(e) =>
                    updateAtlas({ risk: { ...atlas.risk, positionPct: Math.max(1, Number(e.target.value) || 1) } })
                  }
                />
              </label>
            </div>
            <div className="mt-3 flex items-start gap-2 border border-line rounded-sm bg-panel-deep/50 px-2.5 py-2">
              <ShieldCheck size={13} className="text-steel-bright shrink-0 mt-[1px]" />
              <p className="text-2xs text-ink-low leading-relaxed">
                Circuit breaker: se a perda realizada no dia atingir {atlas.risk.dailyLossLimitPct}% do
                capital, novos ciclos são bloqueados e registrados como <span className="text-warn">RISK_BLOCK</span>. O ATLAS
                nunca garante lucro — resultados podem ser negativos.
              </p>
            </div>
          </Panel>

          <Panel title="Agendamento">
            <div className="text-2xs text-ink-low leading-relaxed space-y-1.5">
              <p>
                <span className="text-ink-mid">Com a plataforma aberta:</span> ciclos rodam em
                segundo plano a cada 60s de verificação, respeitando o intervalo configurado.
              </p>
              <p>
                <span className="text-ink-mid">Com a plataforma fechada:</span> em produção, o ciclo
                server-side executa via Supabase Edge Function <span className="font-mono">atlas-runner</span> agendada por{' '}
                <span className="font-mono">pg_cron</span> (ver <span className="font-mono">supabase/</span> e README). Idempotência
                por chave de ciclo evita decisões duplicadas.
              </p>
              {atlas.lastSummary && (
                <p className="num text-ink-mid border-t border-line-faint pt-1.5">
                  Último resumo: {atlas.lastSummary}
                </p>
              )}
            </div>
          </Panel>
        </div>

        {/* Decisões */}
        <div className="xl:col-span-8 min-w-0">
          <Panel
            title="Histórico de decisões"
            subtitle={`${filtered.length} registro(s)`}
            actions={
              <div className="flex items-center gap-1.5">
                <Select value={actionFilter} onChange={(e) => setActionFilter(e.target.value as typeof actionFilter)} className="w-[100px] h-6 text-xs">
                  <option value="ALL">Ações</option>
                  <option value="BUY">BUY</option>
                  <option value="SELL">SELL</option>
                </Select>
                <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-[130px] h-6 text-xs">
                  <option value="ALL">Status</option>
                  <option value="EXECUTED">EXECUTED</option>
                  <option value="SKIPPED">SKIPPED</option>
                  <option value="RISK_BLOCK">RISK_BLOCK</option>
                  <option value="FAILED">FAILED</option>
                </Select>
              </div>
            }
            bodyClassName="p-0"
          >
            {filtered.length === 0 ? (
              <EmptyState
                icon={Radar}
                title={decisions.length === 0 ? 'Nenhuma decisão registrada' : 'Nada para os filtros'}
                body={
                  decisions.length === 0
                    ? 'Ative o ATLAS ou execute um ciclo manual. Cada decisão registra ativo, ação, estratégia, sinal, nível de risco, justificativa e status — tudo com dados reais de mercado.'
                    : 'Ajuste os filtros de ação e status.'
                }
                className="py-14"
              />
            ) : (
              <div className="overflow-x-auto max-h-[calc(100vh-260px)]">
                <table className="w-full border-collapse min-w-[860px]">
                  <thead className="sticky top-0 bg-panel z-10">
                    <tr>
                      <Th>Data (UTC)</Th>
                      <Th>Ativo</Th>
                      <Th>Ação</Th>
                      <Th>Estratégia</Th>
                      <Th>Sinal</Th>
                      <Th>Risco</Th>
                      <Th align="right">Preço</Th>
                      <Th align="right">Qtde</Th>
                      <Th>Status</Th>
                      <Th className="w-6" />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.slice(0, 120).map((d) => (
                      <React.Fragment key={d.id}>
                        <Tr onClick={() => setExpanded(expanded === d.id ? null : d.id)}>
                          <Td mono className="text-2xs text-ink-low">
                            {fmtDateTimeUTC(d.ts).slice(5, 16)}
                          </Td>
                          <Td className="text-xs font-semibold">{d.asset}</Td>
                          <Td>
                            <Badge tone={ACTION_TONE[d.action]}>{d.action}</Badge>
                          </Td>
                          <Td className="text-2xs text-ink-mid">{d.strategy.replace('_', ' ')}</Td>
                          <Td className="text-2xs text-ink-mid num">{d.signal}</Td>
                          <Td>
                            <Badge tone={d.riskLevel === 'LOW' ? 'pos' : d.riskLevel === 'MEDIUM' ? 'warn' : 'neg'}>
                              {d.riskLevel}
                            </Badge>
                          </Td>
                          <Td mono align="right" className="text-xs">{fmtPrice(d.priceAtDecision)}</Td>
                          <Td mono align="right" className="text-xs text-ink-mid">
                            {d.qty != null ? fmtQty(d.qty) : '—'}
                          </Td>
                          <Td>
                            <Badge tone={STATUS_TONE[d.status]}>{d.status}</Badge>
                          </Td>
                          <Td align="center">
                            <ChevronDown
                              size={12}
                              className={clsx('text-ink-faint transition-transform', expanded === d.id && 'rotate-180')}
                            />
                          </Td>
                        </Tr>
                        {expanded === d.id && (
                          <tr className="border-b border-line-faint">
                            <td colSpan={10} className="px-3 py-2.5 bg-panel-deep/60">
                              <div className="text-2xs text-ink-mid leading-relaxed max-w-[720px]">
                                <span className="label block mb-1">Justificativa da decisão</span>
                                {d.reason}
                              </div>
                              <div className="flex flex-wrap gap-x-5 gap-y-1 mt-2.5">
                                {Object.entries(d.metrics).map(([k, v]) => (
                                  <span key={k} className="text-2xs num text-ink-low">
                                    {k}: <span className="text-ink-mid">{String(v)}</span>
                                  </span>
                                ))}
                                {d.notionalUsdt != null && (
                                  <span className="text-2xs num text-ink-low">
                                    nocional: <span className="text-ink-mid">{fmtUsd(d.notionalUsdt)}</span>
                                  </span>
                                )}
                              </div>
                              <div className="mt-2 text-[9px] text-ink-faint num">
                                decisão {d.id.slice(0, 8)} · EXECUTION: SIMULATED · fonte: dados reais da exchange
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="px-3 py-2 border-t border-line-faint text-2xs text-ink-low flex items-center gap-2">
              <Tooltip label="Decisões HOLD não são registradas para evitar ruído — o resumo do ciclo cobre os ativos avaliados.">
                <span className="text-ink-faint">ⓘ</span>
              </Tooltip>
              Log limitado aos 120 registros mais recentes nesta visualização.
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

