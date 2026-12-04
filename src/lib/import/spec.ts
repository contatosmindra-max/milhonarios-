// ─────────────────────────────────────────────────────────────
// Import Center — parser e validador do padrão WEALTH_IMPORT_V1.
// Arquivos são tratados como DADOS: nenhum código é executado.
// ─────────────────────────────────────────────────────────────
import type { ImportRow, Side, Tx, WalletId } from '../types';
import { WALLETS } from '../types';

export const IMPORT_FORMAT = 'WEALTH_IMPORT_V1';

const ASSET_RE = /^[A-Z0-9]{2,10}$/;
const WALLET_IDS = WALLETS.map((w) => w.id);

export interface ParseResult {
  rows: ImportRow[];
  formatDetected: 'TXT' | 'JSON' | 'UNKNOWN';
  headerError: string | null;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQ = false;
      } else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function normalizeDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  // ISO ou "yyyy-MM-dd HH:mm[:ss]" — interpretado como UTC quando sem fuso
  let iso = s.includes('T') ? s : s.replace(' ', 'T');
  if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(iso)) iso += 'Z';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}

function blankRow(): ImportRow {
  return { date: '', side: 'BUY', asset: '', qty: 0, price: 0, fee: 0, wallet: 'TRADING', status: 'OK', errors: [] };
}

function validateRow(row: ImportRow, now = Date.now()): ImportRow {
  const errors: string[] = [];
  const iso = normalizeDate(row.date);
  if (!iso) errors.push('Data inválida (use ISO 8601 ou yyyy-MM-dd HH:mm).');
  else {
    const t = new Date(iso).getTime();
    if (t > now + 5 * 60_000) errors.push('Data no futuro.');
    row.date = iso;
  }
  if (row.side !== 'BUY' && row.side !== 'SELL') errors.push('Lado deve ser BUY ou SELL.');
  if (!ASSET_RE.test(row.asset)) errors.push('Símbolo do ativo inválido (2–10 caracteres A-Z0-9).');
  if (!(row.qty > 0)) errors.push('Quantidade deve ser > 0.');
  if (!(row.price > 0)) errors.push('Preço deve ser > 0.');
  if (row.fee < 0) errors.push('Taxa não pode ser negativa.');
  if (row.fee > row.qty * row.price * 0.05) errors.push('Taxa acima de 5% do valor — verifique.');
  if (!WALLET_IDS.includes(row.wallet)) errors.push(`Carteira inválida (${row.wallet}).`);
  row.errors = errors;
  row.status = errors.length > 0 ? 'ERROR' : 'OK';
  return row;
}

function parseTxt(text: string): ParseResult {
  const lines = text.split(/\r?\n/);
  const rows: ImportRow[] = [];
  let headerError: string | null = null;
  let formatDetected: ParseResult['formatDetected'] = 'UNKNOWN';

  const headerIdx = lines.findIndex((l) => l.trim().toUpperCase().includes(IMPORT_FORMAT));
  if (headerIdx === -1) {
    headerError = `Cabeçalho "${IMPORT_FORMAT}" não encontrado na primeira linha.`;
    return { rows, formatDetected, headerError };
  }
  formatDetected = 'TXT';

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const cols = splitCsvLine(line);
    if (cols.length < 5) {
      rows.push({
        ...blankRow(),
        date: line,
        status: 'ERROR',
        errors: [`Linha com ${cols.length} coluna(s); esperadas ≥ 5: date,side,asset,qty,price[,fee,wallet,externalId,note]`],
        lineNo: i + 1,
      });
      continue;
    }
    const row = blankRow();
    row.lineNo = i + 1;
    row.date = cols[0];
    row.side = (cols[1].toUpperCase() || 'BUY') as Side;
    row.asset = cols[2].toUpperCase();
    row.qty = parseFloat(cols[3]);
    row.price = parseFloat(cols[4]);
    row.fee = cols[5] ? parseFloat(cols[5]) : 0;
    if (cols[6]) {
      const w = cols[6].toUpperCase().replace(/[\s-]+/g, '_');
      row.wallet = (WALLET_IDS.includes(w as WalletId) ? w : cols[6]) as WalletId;
    }
    row.externalId = cols[7] || undefined;
    row.note = cols.slice(8).join(',') || undefined;
    rows.push(validateRow(row));
  }
  return { rows, formatDetected, headerError };
}

function parseJson(text: string): ParseResult {
  const rows: ImportRow[] = [];
  let headerError: string | null = null;
  let formatDetected: ParseResult['formatDetected'] = 'UNKNOWN';
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { rows, formatDetected, headerError: `JSON inválido: ${e instanceof Error ? e.message : String(e)}` };
  }
  const obj = data as Record<string, unknown>;
  if (obj.format !== IMPORT_FORMAT) {
    headerError = `Campo "format" ausente ou diferente de "${IMPORT_FORMAT}".`;
    return { rows, formatDetected, headerError };
  }
  formatDetected = 'JSON';
  const txs = obj.transactions;
  if (!Array.isArray(txs)) {
    return { rows, formatDetected, headerError: 'Campo "transactions" ausente ou não é uma lista.' };
  }
  txs.forEach((raw, idx) => {
    const t = raw as Record<string, unknown>;
    const row = blankRow();
    row.lineNo = idx + 1;
    row.date = String(t.date ?? '');
    row.side = String(t.side ?? t.type ?? 'BUY').toUpperCase() as Side;
    row.asset = String(t.asset ?? t.symbol ?? '').toUpperCase();
    row.qty = Number(t.quantity ?? t.qty ?? 0);
    row.price = Number(t.price ?? 0);
    row.fee = Number(t.fee ?? 0);
    if (t.wallet) {
      const w = String(t.wallet).toUpperCase().replace(/[\s-]+/g, '_');
      row.wallet = (WALLET_IDS.includes(w as WalletId) ? w : String(t.wallet)) as WalletId;
    }
    row.externalId = t.externalId ? String(t.externalId) : t.external_id ? String(t.external_id) : undefined;
    row.note = t.note ? String(t.note) : undefined;
    rows.push(validateRow(row));
  });
  return { rows, formatDetected, headerError };
}

export function parseImportFile(text: string, filename: string): ParseResult {
  const trimmed = text.trimStart();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return parseJson(text);
  return parseTxt(text);
}

/** Marca duplicatas: within-file (externalId ou tupla identica) e contra o ledger. */
export function detectDuplicates(rows: ImportRow[], existingTxs: Tx[]): ImportRow[] {
  const seenExternal = new Set<string>();
  const seenTuple = new Set<string>();
  const ledgerExternal = new Set(
    existingTxs.filter((t) => t.externalId).map((t) => t.externalId as string),
  );
  const ledgerTuple = new Set(
    existingTxs.map(
      (t) => `${t.ts}|${t.side}|${t.asset}|${t.qty}|${t.price}`,
    ),
  );
  for (const row of rows) {
    if (row.status !== 'OK') continue;
    const ext = row.externalId?.trim();
    const tuple = `${new Date(row.date).getTime()}|${row.side}|${row.asset}|${row.qty}|${row.price}`;
    if ((ext && (seenExternal.has(ext) || ledgerExternal.has(ext))) ||
        (seenTuple.has(tuple) || ledgerTuple.has(tuple))) {
      row.status = 'DUPLICATE';
      row.errors.push('Duplicata detectada (mesmo externalId ou mesma operação já registrada).');
      continue;
    }
    if (ext) seenExternal.add(ext);
    seenTuple.add(tuple);
  }
  return rows;
}

export const TXT_TEMPLATE = `# WEALTH_IMPORT_V1 — modelo de importação
# Formato CSV: date,side,asset,qty,price,fee,wallet,externalId,note
# fee opcional (padrão 0) · wallet padrão TRADING · externalId evita duplicatas
# Linhas iniciadas por # são ignoradas. Nenhuma instrução é executada.
${IMPORT_FORMAT}
2026-01-05 09:30,BUY,BTC,0.01000000,95000.00,9.50,LONG_TERM,imp-0001,Compra de exemplo
2026-02-11 14:05,SELL,ETH,1.50000000,3200.00,4.80,TRADING,imp-0002,Venda de exemplo
`;

export const JSON_TEMPLATE = `{
  "format": "WEALTH_IMPORT_V1",
  "version": 1,
  "transactions": [
    {
      "date": "2026-01-05T09:30:00Z",
      "side": "BUY",
      "asset": "BTC",
      "quantity": 0.01,
      "price": 95000.00,
      "fee": 9.50,
      "wallet": "LONG_TERM",
      "externalId": "imp-0001",
      "note": "Compra de exemplo"
    }
  ]
}
`;

export const GENERATOR_PROMPT = `Gere um arquivo de importação compatível com o padrão WEALTH_IMPORT_V1 do WEALTH TERMINAL.

REGRAS OBRIGATÓRIAS:
1. Formato TXT: a primeira linha deve ser exatamente "WEALTH_IMPORT_V1".
2. Cada operação em uma linha CSV com as colunas:
   date,side,asset,qty,price,fee,wallet,externalId,note
   - date: ISO 8601 ou "yyyy-MM-dd HH:mm" (UTC)
   - side: BUY ou SELL
   - asset: símbolo (ex.: BTC, ETH, SOL)
   - qty e price: números decimais com ponto (nada de separador de milhar)
   - fee: taxa opcional (padrão 0)
   - wallet: LONG_TERM | TRADING | CRYPTO_RESERVE | EXPERIMENTAL | PASSIVE_INCOME (padrão TRADING)
   - externalId: identificador único que evita duplicatas
   - note: observação opcional (última coluna; pode conter texto livre)
3. Linhas começando com # são comentários e serão ignoradas.
4. Não inclua cabeçalhos extras, não use aspas desnecessárias e não invente campos.
5. Todas as operações são SIMULADAS — o arquivo apenas registra dados históricos.

Dados a importar:
[COLE AQUI SUAS OPERAÇÕES OU DESCREVA O HISTÓRICO]`;