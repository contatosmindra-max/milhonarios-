// ─────────────────────────────────────────────────────────────
// IMPORT CENTER — importação TXT/JSON no padrão WEALTH_IMPORT_V1.
// Pipeline: leitura → validação → detecção de duplicatas →
// prévia → confirmação → registro. Arquivos são dados: nenhum
// código é executado.
// ─────────────────────────────────────────────────────────────
import { useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { Check, Copy, FileInput, FileText, Upload, X } from 'lucide-react';
import { useStore } from '../lib/store';
import { WALLET_LABEL, type ImportRow } from '../lib/types';
import {
  GENERATOR_PROMPT,
  IMPORT_FORMAT,
  JSON_TEMPLATE,
  TXT_TEMPLATE,
  detectDuplicates,
  parseImportFile,
  type ParseResult,
} from '../lib/import/spec';
import { fmtDateTimeUTC } from '../lib/format';
import {
  Badge,
  Button,
  EmptyState,
  Panel,
  Td,
  Th,
  Tr,
  usePageTitle,
  useToast,
} from '../components/ui';

export default function ImportCenter() {
  usePageTitle('Import Center');
  const txs = useStore((s) => s.txs);
  const imports = useStore((s) => s.imports);
  const importRows = useStore((s) => s.importRows);
  const toast = useToast();

  const fileRef = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParseResult | null>(null);
  const [filename, setFilename] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleText = (text: string, name: string) => {
    const result = parseImportFile(text, name);
    if (!result.headerError) detectDuplicates(result.rows, txs);
    setParsed(result);
    setFilename(name);
  };

  const onFile = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      toast.push({ kind: 'error', title: 'Arquivo muito grande', body: 'Limite de 2 MB.' });
      return;
    }
    const text = await file.text();
    handleText(text, file.name);
  };

  const rows: ImportRow[] = parsed?.rows ?? [];
  const okCount = rows.filter((r) => r.status === 'OK').length;
  const errCount = rows.filter((r) => r.status === 'ERROR').length;
  const dupCount = rows.filter((r) => r.status === 'DUPLICATE').length;

  const confirm = () => {
    if (okCount === 0) return;
    const { ok, batch } = importRows(rows, filename);
    setParsed(null);
    setFilename('');
    toast.push({
      kind: ok > 0 ? 'success' : 'error',
      title: ok > 0 ? `Importação concluída · ${ok} operação(ões)` : 'Nenhuma operação importada',
      body:
        ok > 0
          ? `Lote ${batch.id.slice(0, 8)} registrado no histórico de importações.`
          : 'Revise os erros indicados na prévia.',
    });
  };

  const download = (name: string, content: string, type = 'text/plain') => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const spec = useMemo(
    () => [
      ['date', 'Data/hora UTC — ISO 8601 ou "yyyy-MM-dd HH:mm"'],
      ['side', 'BUY ou SELL'],
      ['asset', 'Símbolo do ativo (2–10 caracteres, A–Z 0–9)'],
      ['qty', 'Quantidade negociada (> 0, decimal com ponto)'],
      ['price', 'Preço de execução em USDT (> 0)'],
      ['fee', 'Taxa opcional (padrão 0; máx. 5% do valor)'],
      ['wallet', 'LONG_TERM · TRADING · CRYPTO_RESERVE · EXPERIMENTAL · PASSIVE_INCOME'],
      ['externalId', 'Identificador único anti-duplicidade (opcional, recomendado)'],
      ['note', 'Observação (última coluna, texto livre)'],
    ],
    [],
  );

  return (
    <div className="p-3 grid grid-cols-1 xl:grid-cols-12 gap-3 max-w-[1720px] mx-auto animate-fadein">
      {/* Coluna principal — arquivo e prévia */}
      <div className="xl:col-span-8 space-y-3 min-w-0">
        <Panel title="Arquivo de importação" subtitle={`padrão ${IMPORT_FORMAT}`}>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void onFile(f);
            }}
            className={clsx(
              'border border-dashed rounded-sm px-4 py-8 text-center transition-colors',
              dragOver ? 'border-steel-bright bg-steel/10' : 'border-line-strong bg-panel-deep/40',
            )}
          >
            <Upload size={20} className="mx-auto text-ink-faint mb-2" strokeWidth={1.5} />
            <div className="text-xs text-ink-mid">
              Arraste um arquivo <span className="num">.txt</span> ou <span className="num">.json</span> aqui
            </div>
            <div className="text-2xs text-ink-low mt-1">
              Ou <button className="text-steel-bright hover:text-ink-hi underline underline-offset-2" onClick={() => fileRef.current?.click()}>selecione do dispositivo</button> — o conteúdo é tratado apenas como dados.
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.json,text/plain,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onFile(f);
                e.target.value = '';
              }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 mt-3">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => handleText(TXT_TEMPLATE, 'exemplo-wealth-import.txt')}
            >
              <FileText size={11} /> Carregar exemplo (TXT)
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => handleText(JSON_TEMPLATE, 'exemplo-wealth-import.json')}
            >
              <FileText size={11} /> Carregar exemplo (JSON)
            </Button>
            {parsed && (
              <Button size="sm" variant="ghost" onClick={() => setParsed(null)}>
                <X size={11} /> Descartar prévia
              </Button>
            )}
          </div>
        </Panel>

        {parsed?.headerError && (
          <div className="border border-neg-dim/50 bg-neg-tint rounded-sm px-3 py-2.5 text-xs text-neg-bright">
            {parsed.headerError}
          </div>
        )}

        {parsed && !parsed.headerError && (
          <Panel
            title="Prévia da importação"
            subtitle={filename}
            actions={
              <div className="flex items-center gap-1.5">
                <Badge tone="pos">{okCount} OK</Badge>
                {errCount > 0 && <Badge tone="neg">{errCount} erro(s)</Badge>}
                {dupCount > 0 && <Badge tone="warn">{dupCount} duplicata(s)</Badge>}
              </div>
            }
            bodyClassName="p-0"
          >
            {rows.length === 0 ? (
              <EmptyState title="Nenhuma operação encontrada no arquivo" className="py-8" />
            ) : (
              <>
                <div className="overflow-x-auto max-h-[420px]">
                  <table className="w-full border-collapse min-w-[820px]">
                    <thead className="sticky top-0 bg-panel z-10">
                      <tr>
                        <Th className="w-8">#</Th>
                        <Th>Status</Th>
                        <Th>Data (UTC)</Th>
                        <Th>Lado</Th>
                        <Th>Ativo</Th>
                        <Th align="right">Qtd</Th>
                        <Th align="right">Preço</Th>
                        <Th align="right">Taxa</Th>
                        <Th>Carteira</Th>
                        <Th>External ID</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, i) => (
                        <Tr key={i} className={r.status === 'ERROR' ? 'bg-neg-tint/40' : r.status === 'DUPLICATE' ? 'bg-warn-tint/30' : undefined}>
                          <Td mono className="text-2xs text-ink-faint">{r.lineNo ?? i + 1}</Td>
                          <Td>
                            <Badge tone={r.status === 'OK' ? 'pos' : r.status === 'ERROR' ? 'neg' : 'warn'}>
                              {r.status === 'OK' ? 'OK' : r.status === 'ERROR' ? 'ERRO' : 'DUP'}
                            </Badge>
                          </Td>
                          <Td mono className="text-xs text-ink-mid">
                            {r.status === 'ERROR' && !r.date ? '—' : fmtDateTimeUTC(new Date(r.date).getTime())}
                          </Td>
                          <Td className="text-xs">{r.side}</Td>
                          <Td className="text-xs font-semibold">{r.asset || '—'}</Td>
                          <Td mono align="right" className="text-xs">{r.qty || '—'}</Td>
                          <Td mono align="right" className="text-xs">{r.price || '—'}</Td>
                          <Td mono align="right" className="text-xs text-ink-mid">{r.fee ? r.fee.toFixed(2) : '0.00'}</Td>
                          <Td className="text-2xs text-ink-mid">{WALLET_LABEL[r.wallet] ?? r.wallet}</Td>
                          <Td mono className="text-2xs text-ink-low">{r.externalId ?? '—'}</Td>
                        </Tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {rows.some((r) => r.errors.length > 0) && (
                  <div className="px-3 py-2 border-t border-line-faint space-y-1">
                    {rows.flatMap((r, i) =>
                      r.errors.map((e, j) => (
                        <div key={`${i}-${j}`} className="text-2xs text-neg-bright/90 num">
                          linha {r.lineNo ?? i + 1}: {e}
                        </div>
                      )),
                    )}
                  </div>
                )}
                <div className="flex items-center justify-between px-3 py-2.5 border-t border-line">
                  <span className="text-2xs text-ink-low">
                    Apenas linhas <span className="text-pos-bright num">OK</span> serão registradas no ledger da simulação.
                  </span>
                  <Button variant="primary" onClick={confirm} disabled={okCount === 0}>
                    <Check size={12} /> Confirmar importação ({okCount})
                  </Button>
                </div>
              </>
            )}
          </Panel>
        )}

        <Panel title="Histórico de importações" bodyClassName="p-0">
          {imports.length === 0 ? (
            <EmptyState title="Nenhuma importação registrada" className="py-8" />
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <Th>Lote</Th>
                  <Th>Data (UTC)</Th>
                  <Th>Arquivo</Th>
                  <Th align="right">OK</Th>
                  <Th align="right">Rejeitadas</Th>
                  <Th align="right">Duplicatas</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {imports.map((b) => (
                  <Tr key={b.id}>
                    <Td mono className="text-xs text-steel-bright">{b.id.slice(0, 8)}</Td>
                    <Td mono className="text-xs text-ink-mid">{fmtDateTimeUTC(b.ts)}</Td>
                    <Td className="text-xs">{b.filename}</Td>
                    <Td mono align="right" className="text-xs text-pos-bright">{b.rowsOk}</Td>
                    <Td mono align="right" className="text-xs text-ink-mid">{b.rowsRejected}</Td>
                    <Td mono align="right" className="text-xs text-warn">{b.rowsDuplicate}</Td>
                    <Td>
                      <Badge tone={b.status === 'IMPORTED' ? 'pos' : 'neg'}>{b.status}</Badge>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>

      {/* Coluna lateral — especificação e gerador */}
      <div className="xl:col-span-4 space-y-3 min-w-0">
        <Panel title="Especificação" subtitle={IMPORT_FORMAT}>
          <div className="space-y-0.5">
            {spec.map(([k, v]) => (
              <div key={k} className="flex gap-2 py-1 border-b border-line-faint last:border-0">
                <span className="font-mono text-2xs text-steel-bright w-[76px] shrink-0 pt-[1px]">{k}</span>
                <span className="text-2xs text-ink-low leading-relaxed">{v}</span>
              </div>
            ))}
          </div>
          <p className="mt-2.5 text-2xs text-ink-faint leading-relaxed">
            TXT: primeira linha <span className="font-mono text-ink-mid">{IMPORT_FORMAT}</span>, depois CSV por linha (comentários com #).
            JSON: <span className="font-mono text-ink-mid">{'{ format, transactions[] }'}</span>. Valores sempre simulados.
          </p>
          <div className="grid grid-cols-2 gap-2 mt-3">
            <Button size="sm" onClick={() => download('wealth-import-modelo.txt', TXT_TEMPLATE)}>
              <FileInput size={11} /> Modelo TXT
            </Button>
            <Button size="sm" onClick={() => download('wealth-import-modelo.json', JSON_TEMPLATE, 'application/json')}>
              <FileInput size={11} /> Modelo JSON
            </Button>
          </div>
        </Panel>

        <Panel
          title="Gerador de arquivo (ChatGPT)"
          subtitle="prompt pronto"
          actions={
            <Button
              size="sm"
              onClick={async () => {
                await navigator.clipboard?.writeText(GENERATOR_PROMPT);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
                toast.push({ kind: 'info', title: 'Prompt copiado', body: 'Cole no ChatGPT e descreva suas operações.' });
              }}
            >
              {copied ? <Check size={11} /> : <Copy size={11} />}
              {copied ? 'Copiado' : 'Copiar'}
            </Button>
          }
        >
          <pre className="text-2xs text-ink-low leading-relaxed whitespace-pre-wrap font-mono bg-panel-deep/60 border border-line-faint rounded-sm p-2.5 max-h-[320px] overflow-y-auto">
            {GENERATOR_PROMPT}
          </pre>
          <p className="mt-2 text-2xs text-ink-faint leading-relaxed">
            O prompt instrui a geração de arquivos compatíveis com o padrão. O resultado é colado em
            um .txt e importado acima — passando pela mesma validação e prévia.
          </p>
        </Panel>
      </div>
    </div>
  );
}