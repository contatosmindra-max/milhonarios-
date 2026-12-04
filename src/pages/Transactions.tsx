// ─────────────────────────────────────────────────────────────
// TRANSACTIONS — histórico financeiro completo.
// Cada linha corresponde a uma execução real registrada na
// simulação (ledger persistido). Filtros, ordenação e detalhe.
// ─────────────────────────────────────────────────────────────
import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { Download, Filter, ScrollText, Search, X } from 'lucide-react';
import { useStore } from '../lib/store';
import { WALLETS, WALLET_LABEL, type Tx } from '../lib/types';
import {
  fmtDateTimeUTC,
  fmtPrice,
  fmtQty,
  fmtUsd,
} from '../lib/format';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  KV,
  Modal,
  Panel,
  Select,
  Td,
  Th,
  Tr,
  usePageTitle,
  useToast,
} from '../components/ui';

const PAGE = 50;

export default function Transactions() {
  usePageTitle('Transactions');
  const txs = useStore((s) => s.txs);
  const orders = useStore((s) => s.orders);

  const [q, setQ] = useState('');
  const [side, setSide] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [wallet, setWallet] = useState<'ALL' | string>('ALL');
  const [source, setSource] = useState<'ALL' | string>('ALL');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [detail, setDetail] = useState<Tx | null>(null);
  const toast = useToast();

  const filtered = useMemo(() => {
    const qq = q.trim().toUpperCase();
    const fromTs = from ? new Date(from + 'T00:00:00Z').getTime() : -Infinity;
    const toTs = to ? new Date(to + 'T23:59:59Z').getTime() : Infinity;
    return txs
      .filter((t) => {
        if (side !== 'ALL' && t.side !== side) return false;
        if (wallet !== 'ALL' && t.wallet !== wallet) return false;
        if (source !== 'ALL' && t.source !== source) return false;
        if (t.ts < fromTs || t.ts > toTs) return false;
        if (qq && !(`${t.ref} ${t.asset} ${t.note ?? ''} ${t.externalId ?? ''}`.toUpperCase().includes(qq)))
          return false;
        return true;
      })
      .sort((a, b) => b.ts - a.ts);
  }, [txs, q, side, wallet, source, from, to]);

  const visible = filtered.slice(0, limit);

  const exportCsv = () => {
    const head = 'ref,ts_utc,asset,side,type,wallet,qty,price,fee,total,source,external_id,note';
    const lines = filtered.map((t) =>
      [
        t.ref,
        new Date(t.ts).toISOString(),
        t.asset,
        t.side,
        t.type,
        t.wallet,
        t.qty,
        t.price,
        t.fee,
        t.total,
        t.source,
        t.externalId ?? '',
        `"${(t.note ?? '').replace(/"/g, '""')}"`,
      ].join(','),
    );
    const blob = new Blob([[head, ...lines].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wealth-transactions-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.push({ kind: 'success', title: 'CSV exportado', body: `${filtered.length} registro(s)` });
  };

  const hasFilters = q || side !== 'ALL' || wallet !== 'ALL' || source !== 'ALL' || from || to;
  const relatedOrder = detail?.orderId ? orders.find((o) => o.id === detail.orderId) : undefined;

  return (
    <div className="p-3 space-y-3 max-w-[1720px] mx-auto animate-fadein">
      <Panel bodyClassName="p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-[300px]">
            <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-ink-faint" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ref, ativo, observação…" className="pl-7" />
          </div>
          <Select value={side} onChange={(e) => setSide(e.target.value as typeof side)} className="w-[110px]">
            <option value="ALL">Lado: todos</option>
            <option value="BUY">Compra</option>
            <option value="SELL">Venda</option>
          </Select>
          <Select value={wallet} onChange={(e) => setWallet(e.target.value)} className="w-[160px]">
            <option value="ALL">Carteira: todas</option>
            {WALLETS.map((w) => (
              <option key={w.id} value={w.id}>{w.label}</option>
            ))}
          </Select>
          <Select value={source} onChange={(e) => setSource(e.target.value)} className="w-[140px]">
            <option value="ALL">Fonte: todas</option>
            <option value="SEED">SEED</option>
            <option value="MANUAL">MANUAL</option>
            <option value="ATLAS">ATLAS</option>
            <option value="IMPORT">IMPORT</option>
          </Select>
          <div className="flex items-center gap-1.5">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-[140px] num text-xs" aria-label="De" />
            <span className="text-ink-faint text-xs">–</span>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-[140px] num text-xs" aria-label="Até" />
          </div>
          {hasFilters && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setQ(''); setSide('ALL'); setWallet('ALL'); setSource('ALL'); setFrom(''); setTo('');
              }}
            >
              <X size={11} /> Limpar
            </Button>
          )}
          <div className="ml-auto flex items-center gap-2">
            <span className="text-2xs text-ink-low num">
              <Filter size={10} className="inline mr-1" />
              {filtered.length} de {txs.length} registro(s)
            </span>
            <Button size="sm" onClick={exportCsv} disabled={filtered.length === 0}>
              <Download size={11} /> CSV
            </Button>
          </div>
        </div>
      </Panel>

      <Panel title="Histórico de operações" bodyClassName="p-0">
        {filtered.length === 0 ? (
          <EmptyState
            icon={ScrollText}
            title={txs.length === 0 ? 'Nenhuma operação registrada' : 'Nenhum registro para os filtros'}
            body={
              txs.length === 0
                ? 'Compras, vendas, execuções do ATLAS e importações aparecem aqui com identificador único.'
                : 'Ajuste a busca ou os filtros de período, lado, carteira e fonte.'
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[1000px]">
                <thead>
                  <tr>
                    <Th>Transaction ID</Th>
                    <Th>Data (UTC)</Th>
                    <Th>Ativo</Th>
                    <Th>Tipo</Th>
                    <Th>Lado</Th>
                    <Th>Carteira</Th>
                    <Th align="right">Quantidade</Th>
                    <Th align="right">Preço exec.</Th>
                    <Th align="right">Taxa</Th>
                    <Th align="right">Total</Th>
                    <Th>Status</Th>
                    <Th>Fonte</Th>
                    <Th align="right" />
                  </tr>
                </thead>
                <tbody>
                  {visible.map((t) => (
                    <Tr key={t.id} onClick={() => setDetail(t)}>
                      <Td mono className="text-xs text-steel-bright">{t.ref}</Td>
                      <Td mono className="text-xs text-ink-mid">{fmtDateTimeUTC(t.ts)}</Td>
                      <Td className="text-xs font-semibold">{t.asset}</Td>
                      <Td className="text-2xs text-ink-mid">{t.type.replace('_', ' ')}</Td>
                      <Td>
                        <Badge tone={t.side === 'BUY' ? 'pos' : 'neg'}>
                          {t.side === 'BUY' ? 'COMPRA' : 'VENDA'}
                        </Badge>
                      </Td>
                      <Td className="text-2xs text-ink-mid">{WALLET_LABEL[t.wallet]}</Td>
                      <Td mono align="right" className="text-xs">{fmtQty(t.qty)}</Td>
                      <Td mono align="right" className="text-xs">{fmtPrice(t.price)}</Td>
                      <Td mono align="right" className="text-xs text-ink-low">{fmtUsd(t.fee)}</Td>
                      <Td mono align="right" className="text-xs">{fmtUsd(t.total)}</Td>
                      <Td>
                        <Badge tone="muted">FILLED</Badge>
                      </Td>
                      <Td>
                        <Badge tone={t.source === 'ATLAS' ? 'steel' : t.source === 'SEED' ? 'muted' : t.source === 'IMPORT' ? 'warn' : 'neutral'}>
                          {t.source}
                        </Badge>
                      </Td>
                      <Td align="right">
                        <span className="text-2xs text-ink-faint">detalhes</span>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </table>
            </div>
            {visible.length < filtered.length && (
              <div className="p-2.5 border-t border-line-faint text-center">
                <Button size="sm" variant="ghost" onClick={() => setLimit((l) => l + PAGE)}>
                  Carregar mais ({filtered.length - visible.length} restantes)
                </Button>
              </div>
            )}
          </>
        )}
      </Panel>

      <Modal
        open={detail != null}
        onClose={() => setDetail(null)}
        title={detail ? `Operação ${detail.ref}` : ''}
        width="max-w-md"
        footer={<Button variant="ghost" onClick={() => setDetail(null)}>Fechar</Button>}
      >
        {detail && (
          <div className="space-y-0.5">
            <KV k="Transaction ID" v={detail.id} />
            <KV k="Referência" v={detail.ref} />
            <KV k="Data/Hora (UTC)" v={fmtDateTimeUTC(detail.ts)} />
            <KV k="Ativo / Par" v={`${detail.asset}/USDT`} />
            <KV k="Lado" v={detail.side === 'BUY' ? 'COMPRA' : 'VENDA'} />
            <KV k="Tipo de ordem" v={detail.type.replace('_', ' ')} />
            <KV k="Carteira" v={WALLET_LABEL[detail.wallet]} />
            <KV k="Quantidade" v={fmtQty(detail.qty)} />
            <KV k="Preço de execução" v={fmtPrice(detail.price)} />
            <KV k="Valor bruto" v={fmtUsd(detail.total)} />
            <KV k="Taxa simulada" v={fmtUsd(detail.fee)} />
            <KV k="Status" v="FILLED" />
            <KV k="Fonte" v={detail.source} />
            {detail.externalId && <KV k="External ID" v={detail.externalId} />}
            {detail.note && <KV k="Observação" v={detail.note} mono={false} />}
            {relatedOrder && (
              <div className="mt-3 border-t border-line-faint pt-2">
                <div className="label mb-1.5">Ordem de origem</div>
                <KV k="Ref" v={relatedOrder.ref} />
                <KV k="Criada em" v={fmtDateTimeUTC(relatedOrder.createdAt)} />
                <KV k="Status" v={relatedOrder.status} />
                {relatedOrder.limitPrice != null && <KV k="Preço limite" v={fmtPrice(relatedOrder.limitPrice)} />}
                {relatedOrder.stopPrice != null && <KV k="Preço de disparo" v={fmtPrice(relatedOrder.stopPrice)} />}
              </div>
            )}
            <p className={clsx('mt-3 text-2xs text-ink-faint leading-relaxed')}>
              Registro gerado pela simulação. Nenhum valor real foi movimentado.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}