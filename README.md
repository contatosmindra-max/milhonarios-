# WEALTH TERMINAL

> Ambiente profissional de **simulação** e administração de investimentos em criptomoedas.
> Terminal financeiro com dados de mercado reais, ledger persistido, carteiras múltiplas,
> trading simulado, sistema autônomo (ATLAS), análises, importação e geração de composições.

**⚠️ Plataforma de simulação. Nenhum valor real é movimentado, nenhuma ordem é enviada a
corretoras. Por integridade de dados, cotações nunca são inventadas: quando as fontes
públicas estão indisponíveis, a interface exibe o estado de indisponibilidade.**

---

## Sumário

1. [Funcionalidades](#funcionalidades)
2. [Arquitetura](#arquitetura)
3. [Tecnologias](#tecnologias)
4. [Como executar localmente](#como-executar-localmente)
5. [Variáveis de ambiente](#variáveis-de-ambiente)
6. [Backend Supabase (auth, RLS, persistência)](#backend-supabase)
7. [Automação em segundo plano (ATLAS server-side)](#automação-em-segundo-plano)
8. [Hospedagem na Vercel](#hospedagem-na-vercel)
9. [Padrão de importação WEALTH_IMPORT_V1](#padrão-de-importação-wealth_import_v1)
10. [Direção visual e design system](#direção-visual-e-design-system)
11. [Estrutura do projeto](#estrutura-do-projeto)
12. [Política de integridade de dados](#política-de-integridade-de-dados)

---

## Funcionalidades

| Módulo | Descrição |
| --- | --- |
| **Overview** | Patrimônio consolidado, variação 24h/7d/30d, evolução patrimonial (série reconstruída do ledger + fechamentos reais), composição da carteira, mercado, últimas operações e atividade do ATLAS |
| **Markets** | Central de criptomoedas com 10 ativos iniciais (BTC, ETH, SOL, BNB, XRP, ADA, DOGE, AVAX, LINK, LTC), pesquisa em todos os pares USDT com liquidez, filtros, ordenação, sparklines e market cap |
| **Ativo individual** | Página por criptomoeda: candlesticks reais (15m/1H/4H/1D/1S), volume, indicadores (RSI, EMA, SMA, ATR, volatilidade), histórico diário e sua posição |
| **Portfolio** | 5 carteiras (Long Term, Trading, Crypto Reserve, Experimental, Passive Income) com dados independentes: posições, preço médio, distribuição, PnL realizado/não realizado, reservas de ordens |
| **Trading** | Terminal com gráfico, livro de ofertas real, negociações reais, ordens Market/Limit/Stop Loss/Take Profit, confirmação, taxas simuladas e execução contra o preço real de mercado |
| **Transactions** | Ledger completo com Transaction ID, filtros por ativo/período/lado/carteira/fonte, detalhe da operação e exportação CSV |
| **Analytics** | ROI, PnL, drawdown máximo e subaquático, volatilidade anualizada, taxa de acerto, profit factor, PnL por ativo, exposição por carteira/ativo e desempenho do ATLAS — com notas metodológicas |
| **ATLAS** | Central de controle do sistema autônomo: 5 estratégias (Momentum, Trend Following, Mean Reversion, DCA, Breakout), limites de risco com circuit breaker diário, agendamento, execução manual e histórico de decisões com justificativa e métricas |
| **Import Center** | Importação TXT/JSON no padrão `WEALTH_IMPORT_V1`: validação, detecção de duplicatas, prévia, confirmação, registro de lotes e gerador de prompt para ChatGPT |
| **Studio** | Composições profissionais (1080×1920, 1920×1080, 1080×1080) com 6 modelos, identidade visual do terminal e marca obrigatória de SIMULAÇÃO — exportação PNG |

## Arquitetura

```
┌─────────────────────────────────────────────────────────────┐
│  Cliente (React SPA)                                        │
│  ┌───────────┐ ┌──────────────┐ ┌────────────────────────┐  │
│  │ Páginas   │ │ Design System│ │ Camada de domínio      │  │
│  │ (11 rotas)│ │ (ui/charts)  │ │ engine · atlas · market│  │
│  └───────────┘ └──────────────┘ └────────────────────────┘  │
│         │                 │                    │            │
│  ┌──────▼──────┐   ┌──────▼──────┐   ┌─────────▼────────┐  │
│  │ Store Zustand│  │ Provedor de │   │ Persistência      │  │
│  │ (ledger)     │  │ mercado     │   │ localStorage ou   │  │
│  │              │  │ Binance→CG  │   │ Supabase (write-  │  │
│  │              │  │ + cache     │   │ through, RLS)     │  │
│  └─────────────┘   └─────────────┘   └───────────────────┘  │
└─────────────────────────────────────────────────────────────┘
                        │ (opcional)
┌───────────────────────▼─────────────────────────────────────┐
│  Supabase                                                   │
│  PostgreSQL + RLS · Edge Function atlas-runner · pg_cron    │
│  (automação roda em servidor, mesmo com navegador fechado)  │
└─────────────────────────────────────────────────────────────┘
```

**Fluxo de dados de mercado:** `provider.ts` tenta Binance (primária) → CoinGecko
(fallback, incluindo market cap) → cache local rotulado como `CACHE` → estado de
indisponibilidade. Todo dado exibido carrega fonte e horário de coleta.

**Ledger:** a fonte da verdade é a tabela de transações (append-only). Posições,
saldos e PnL são derivados e validados contra o ledger (`derivePositions`). A série
de patrimônio é reconstruída dia a dia: caixa decorre do ledger; o investido é
valorado pelos fechamentos diários **reais** da exchange. Dias sem dados são omitidos —
nunca interpolados.

## Tecnologias

- **Frontend:** React 18 · Vite 6 · TypeScript · Tailwind CSS · Lucide · TradingView Lightweight Charts v4 · Zustand
- **Fontes:** Inter Variable (UI) · JetBrains Mono (números, IDs, horários) — auto-hospedadas via Fontsource
- **Backend:** Supabase (PostgreSQL, Auth, RLS, Edge Functions, pg_cron) — opcional
- **Hospedagem:** Vercel (build estático + SPA rewrites) · GitHub

## Como executar localmente

Pré-requisito: Node.js ≥ 20.

```bash
npm install
npm run dev          # http://localhost:5173
```

Sem variáveis de ambiente configuradas, a plataforma roda em **modo local**:
a conta virtual e todo o estado são persistidos no navegador (localStorage).

Na primeira execução, o capital inicial (100.000 USDT distribuídos entre as 5
carteiras) é semeado com **preços históricos reais** obtidos da exchange
(candles diários, lookbacks escalonados de 25 a 90 dias). Sem conexão, a carteira
inicia apenas em USDT e a interface informa o estado degradado — nenhum preço é
inventado.

```bash
npm run build        # verificação de tipos + bundle de produção (dist/)
npm run preview      # serve o build
npm run typecheck    # apenas tsc
```

## Variáveis de ambiente

Copie `.env.example` para `.env.local`:

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | para backend | URL do projeto Supabase |
| `VITE_SUPABASE_ANON_KEY` | para backend | Chave anon (pública, protegida por RLS) |
| `VITE_SIM_FEE_RATE` | não | Taxa de corretagem simulada (padrão `0.001` = 0,10%) |
| `VITE_ATLAS_CYCLE_MINUTES` | não | Intervalo padrão do ciclo do ATLAS em minutos (padrão `15`) |

## Backend Supabase

1. Crie um projeto em [supabase.com](https://supabase.com).
2. Aplique a migração `supabase/migrations/0001_init.sql`
   (painel → SQL Editor, ou `supabase db push` com a CLI). Ela cria:
   - `wallets`, `positions`, `transactions`, `orders`
   - `atlas_state`, `atlas_decisions` (com `idempotency_key` única)
   - `equity_snapshots`, `imports`
   - **RLS habilitado em todas** — cada usuário só lê/escreve os próprios dados
   - Agendamento pg_cron (comentário no fim do arquivo — veja abaixo)
3. Em **Authentication → Providers**, ative E-mail (e desative a confirmação
   opcional para facilitar testes, se desejar).
4. Preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no `.env.local`
   (e nos Environment Variables da Vercel).

Com o Supabase configurado, a tela de login passa a usar e-mail/senha e o
cliente sincroniza o ledger (transações, ordens, decisões, snapshots, estado do
ATLAS) via write-through com a chave anon — sempre dentro das políticas RLS.

## Automação em segundo plano

O ATLAS possui dois planos de execução:

- **Com a plataforma aberta (todos os modos):** o loop central do cliente
  (`useMarketLoop`) verifica a cada 60s se o ciclo está vencido e o executa,
  registrando decisões, fills e snapshots.
- **Com a plataforma fechada (produção Supabase):** a Edge Function
  `supabase/functions/atlas-runner` processa **todos os usuários habilitados**,
  buscandos dados reais da Binance (fallback CoinGecko), aplicando as mesmas
  estratégias e limites de risco do cliente. A idempotência é garantida pela
  chave `${ts}:${asset}:${ação}:${estratégia}` em `atlas_decisions`.

Deploy e agendamento:

```bash
# 1. Deploy da função (CLI do Supabase logada)
supabase functions deploy atlas-runner --no-verify-jwt

# 2. Agendamento via pg_cron (descomente e preencha os placeholders
#    no fim de supabase/migrations/0001_init.sql):
#    - <PROJECT_REF>  → referência do projeto
#    - <SERVICE_KEY>  → service_role key (NUNCA exponha no cliente)
select cron.schedule('atlas-runner-hourly', '*/15 * * * *', $$ ... $$);
```

O runner respeita o intervalo configurado por usuário e pula execuções se o
ciclo mínimo ainda não venceu — disparos duplicados do cron não geram decisões
duplicadas.

## Hospedagem na Vercel

1. Suba o repositório para o GitHub e importe na Vercel.
2. Framework preset: **Vite** (build `npm run build`, output `dist/`).
   O `vercel.json` já inclui o rewrite de SPA.
3. Configure as variáveis `VITE_*` em Project → Settings → Environment Variables.
4. Deploy. Para automação 24/7, mantenha o pg_cron + `atlas-runner` no Supabase.

## Padrão de importação WEALTH_IMPORT_V1

**TXT** — primeira linha obrigatória `WEALTH_IMPORT_V1`; depois, CSV por linha
(comentários com `#`):

```
WEALTH_IMPORT_V1
# date,side,asset,qty,price,fee,wallet,externalId,note
2026-01-05 09:30,BUY,BTC,0.01,95000.00,9.50,LONG_TERM,imp-0001,Compra de exemplo
```

**JSON**:

```json
{
  "format": "WEALTH_IMPORT_V1",
  "version": 1,
  "transactions": [
    { "date": "2026-01-05T09:30:00Z", "side": "BUY", "asset": "BTC",
      "quantity": 0.01, "price": 95000.00, "fee": 9.5,
      "wallet": "LONG_TERM", "externalId": "imp-0001" }
  ]
}
```

Regras: `side` ∈ BUY/SELL · `asset` 2–10 caracteres A-Z0-9 · `qty`/`price` > 0 ·
`fee` ≥ 0 (≤ 5% do valor) · `wallet` ∈ LONG_TERM, TRADING, CRYPTO_RESERVE,
EXPERIMENTAL, PASSIVE_INCOME · datas em UTC. O pipeline valida, detecta
duplicatas (por `externalId` ou tupla idêntica, dentro do arquivo e contra o
ledger), mostra prévia e só registra após confirmação. **Arquivos são tratados
exclusivamente como dados — nenhum código é executado.** O Import Center inclui
modelos para download e um prompt pronto para o ChatGPT gerar arquivos
compatíveis.

## Direção visual e design system

Identidade institucional de terminal financeiro — densa, técnica, discreta:

- **Paleta:** preto carvão `#0A0D11`, painéis grafite `#0F1319`/`#141A21`, linhas
  `#1C232D`, branco suave `#E7EAEE`, cinza frio `#9AA4B2`/`#616D7C`, verde
  financeiro `#2FA36C`/`#3EC587`, vermelho controlado `#C74E4E`/`#E06060`,
  amarelo apenas para alertas `#D9A62E`, aço `#8CA3C0` como acento funcional.
- **Tipografia:** Inter Variable para interface; JetBrains Mono com
  `tabular-nums` para todos os números financeiros, IDs e horários (alinhamento
  decimal garantido).
- **Escala:** base 13px; labels 10px uppercase com tracking; números de destaque
  18–22px mono.
- **Componentes:** bordas 1px, raios 2–4px, alturas compactas (controles 28px,
  linhas de tabela ~30px), divisores em vez de sombras, tooltips discretos,
  modais com header de 36px.
- **Gráficos:** apenas dados financeiros reais/simulados — candlesticks, área de
  patrimônio, barras de retorno, drawdown subaquático, sparklines e barras de
  distribuição. Nenhuma curva decorativa, gradiente promocional, neon ou
  glassmorphism.
- **Responsividade:** desktop refinado (grid de 12 colunas, ultrawide até 1720px),
  tablet (rail de ícones), mobile (drawer + tabelas com scroll horizontal +
  seletores compensatórios, como o seletor de símbolo no trading).

## Estrutura do projeto

```
├── index.html
├── vite.config.ts / tailwind.config.js / tsconfig*.json
├── vercel.json
├── .env.example
├── supabase/
│   ├── migrations/0001_init.sql        # esquema + RLS + pg_cron
│   └── functions/atlas-runner/index.ts # automação server-side
└── src/
    ├── main.tsx / App.tsx / index.css
    ├── components/
    │   ├── ui.tsx                      # design system (Button, Panel, Table, Modal, Toast…)
    │   ├── charts.tsx                  # wrappers lightweight-charts + sparkline + alocação
    │   └── layout.tsx                  # shell: sidebar, topbar, conta & sistema
    ├── hooks/
    │   ├── market.ts                   # polling, status da fonte, loop central
    │   └── useEquity.ts                # série patrimonial reconstruída
    ├── lib/
    │   ├── types.ts / format.ts        # domínio e formatação (UTC, mono, tabular)
    │   ├── store.ts                    # Zustand + persist (ledger, ordens, ATLAS)
    │   ├── market/                     # binance.ts · coingecko.ts · provider.ts · indicators.ts
    │   ├── engine/                     # portfolio.ts · orders.ts · analytics.ts
    │   ├── atlas/                      # strategies.ts · engine.ts
    │   ├── import/spec.ts              # WEALTH_IMPORT_V1 (parser, validador, modelos)
    │   └── db/supabase.ts              # sync write-through opcional
    └── pages/                          # Login, Overview, Markets, AssetDetail, Portfolio,
                                        # Trading, Transactions, Analytics, Atlas,
                                        # ImportCenter, Studio
```

## Política de integridade de dados

1. **Nunca inventar cotações.** Preços e candles vêm de Binance (primária) ou
   CoinGecko (fallback), sempre com fonte e horário identificados na UI.
2. **Indisponibilidade é um estado de produto.** Fontes fora do ar exibem estados
   explícitos; gráficos e métricas são omitidos em vez de interpolados.
3. **Ledger como fonte da verdade.** Toda posição, saldo e PnL deriva de
   transações registradas (SEED, MANUAL, ATLAS, IMPORT) — auditável em
   Transactions.
4. **Simulação rotulada.** Capital inicial, ordens, execuções e composições do
   Studio carregam identificação de simulação. Nenhuma garantia de lucro — o ATLAS
   pode ter resultados negativos e possui circuit breaker diário.
5. **Arquivos externos são dados.** A importação nunca executa código recebido.