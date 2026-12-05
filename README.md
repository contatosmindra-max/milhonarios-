# BAIRRO FC

Aplicação de futebol de base. Esta entrega implementa **a etapa 1**: estrutura React/TypeScript/Vite, navegação responsiva, cadastro e login com Supabase Auth, modalidade de conta e perfil privado do jogador com foto, posições e persistência no PostgreSQL. Não contém dados fictícios.

## Executar localmente

Requisitos: Node.js 22.12 ou superior (ou 24+) e um projeto Supabase (o plano gratuito pode ser suficiente para começar).

1. Crie um projeto em [Supabase](https://supabase.com/). No SQL Editor, execute **uma vez** o arquivo `supabase/schema.sql` completo em um projeto novo. Ele cria tabelas, gatilhos, políticas RLS e o bucket privado de fotos. Não reexecute o arquivo sem antes adaptar as políticas existentes; use migrações para alterações futuras.
2. Em Project Settings > API, copie a URL do projeto e a chave pública `anon` (ou a chave publicável compatível). **Nunca** coloque a `service_role`, senha do banco ou outras chaves secretas no frontend.
3. Copie `.env.example` para `.env.local` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
4. Execute `npm install` e `npm run dev`. Acesse o endereço indicado pelo Vite.
5. Em Authentication > URL Configuration, configure o Site URL e as Redirect URLs para o domínio real. Se a confirmação de e-mail estiver habilitada, confirme o e-mail antes de entrar; para testes locais ajuste as URLs para o ambiente local. A entrega de e-mails do serviço gratuito possui limitações.
6. Crie uma conta de jogador, confirme o e-mail se necessário, entre, salve o perfil e recarregue a página para conferir a persistência. Teste também com uma segunda conta: ela não deve conseguir consultar o perfil ou a foto da primeira.

Sem as variáveis de ambiente, a interface abre em modo de apresentação e informa que é necessário configurar o Supabase; cadastro e gravação não são simulados.

## Publicação na Vercel

Importe o repositório, selecione Vite e configure as mesmas variáveis públicas no projeto Vercel. O comando de build é `npm run build` e o diretório de saída é `dist`. Atualize as URLs permitidas no Supabase para o domínio de produção. O banco e a autenticação são externos à Vercel.

## Segurança e escopo

- RLS restringe perfis e atletas ao próprio usuário autenticado. Fotos ficam em bucket privado, em pasta por usuário, com URL assinada temporária. As regras de Storage também exigem a pasta do usuário. A interface não disponibiliza pesquisa pública.
- A modalidade é definida no cadastro e não pode ser alterada pelo usuário; `admin` não é aceito dos metadados de cadastro. A concessão de administração é uma operação privilegiada do servidor/banco, não uma opção no navegador. A área administrativa ainda não existe.
- Contas de escolinha e olheiro podem ser criadas, mas seus módulos, verificação de olheiros e acesso a atletas ainda não foram implementados. Nenhum olheiro tem acesso aos perfis nesta etapa.
- Para menores, o formulário exige uma declaração de autorização. **Isso não comprova identidade nem consentimento verificável do responsável**. Antes de tratar dados reais de crianças/adolescentes, implemente um fluxo verificável de responsável, registro e revogação de consentimento, políticas de retenção e exclusão, canal de atendimento, auditoria e revisão jurídica/LGPD. Não use esta versão para operação com menores até concluir essas medidas.
- Correções são feitas no perfil. A exclusão automatizada, trilha de auditoria, gestão de solicitações LGPD e definição de um canal de contato ainda precisam ser implementadas pelo operador antes do lançamento. Nenhuma promessa de conformidade integral é feita nesta etapa.
- Avaliações, protocolos, overall, cartas, gráficos, partidas, instituições, scouting, oportunidades e PWA são etapas futuras. Não há notas ou resultados inventados.

## Verificações

`npm run build` verifica tipos e gera o bundle; `npm test` executa testes unitários da validação do perfil. Os fluxos de autenticação, armazenamento e isolamento entre usuários exigem um projeto Supabase configurado e devem ser testados nele antes da publicação. `supabase/schema.sql` destina-se a um banco novo; revise e teste as políticas RLS também usando dois usuários e o Storage antes de usar dados reais.
