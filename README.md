# BAIRRO FC

Plataforma de futebol de base construída com React, TypeScript, Vite e Supabase. A etapa inicial oferece contas, autenticação por e-mail e perfil privado de atleta. O painel usa apenas dados realmente cadastrados; os módulos de avaliação, cartas, escolinha, scouting e peneiras têm páginas informativas, **ainda não são funcionalidades operacionais**.

## Configuração obrigatória do Supabase

Requisitos: Node.js 22.12+ ou 24+ e um projeto Supabase. Não é possível ativar o envio de e-mails apenas pelo código do frontend.

1. Crie um projeto Supabase. No SQL Editor, execute `supabase/schema.sql` **uma vez**, seguido de `supabase/002_confirmed_access.sql`. Para um projeto existente que já executou `schema.sql`, execute **somente** a migração `002_confirmed_access.sql`. Ela acrescenta políticas restritivas de confirmação sem apagar dados. Faça backup e teste antes de aplicar em produção.
2. Em **Authentication > Sign In / Providers > Email**, habilite o provedor Email e **Confirm email**. Essa configuração é obrigatória: sem ela o Supabase considera automaticamente o endereço confirmado e o banco não tem como distinguir essa confirmação automática de uma confirmação por link. O cadastro detecta a sessão imediata e alerta, mas isso não substitui a configuração no servidor. Não libere o serviço ao público com essa opção desativada; usuários criados durante a configuração incorreta podem permanecer marcados como confirmados e precisam ser revisados pelo administrador.
3. Em **Authentication > URL Configuration**, configure o **Site URL** para a origem da aplicação (por exemplo `http://localhost:5173` localmente, ou `https://seu-dominio.vercel.app` em produção). Adicione às **Redirect URLs** os dois endereços de cada ambiente:
   - `http://localhost:5173/auth/callback?flow=signup`
   - `http://localhost:5173/auth/callback?flow=recovery`
   - `https://seu-dominio.vercel.app/auth/callback?flow=signup`
   - `https://seu-dominio.vercel.app/auth/callback?flow=recovery`
   Substitua o domínio e a porta pelos reais. Adicione também as URLs da prévia que precisar testar. Não use curingas amplos em produção.
4. Em **Authentication > Email Templates**, mantenha o link oficial `{{ .ConfirmationURL }}` nos modelos de confirmação e recuperação, para que o Supabase inclua o destino configurado. O cliente usa o fluxo oficial implícito do Supabase: os tokens de retorno são processados pelo SDK no fragmento da URL, que é limpo após o processamento. Os links são de uso único e expiram conforme a configuração do Supabase.
5. Para produção, configure um provedor SMTP em **Authentication > SMTP Settings**. O serviço padrão do Supabase é limitado e pode enviar apenas para endereços autorizados da equipe do projeto; ele não é adequado para cadastro público. Verifique limites, domínio e entregabilidade do provedor escolhido. Não existe garantia de que um provedor gratuito continue gratuito.
6. Em Project Settings > API, copie a URL e a chave pública `anon` (ou publicável compatível). **Nunca** use `service_role` ou senha do banco no frontend. Copie `.env.example` para `.env.local` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
7. Execute `npm install` e `npm run dev`. Sem as variáveis, a tela de acesso informa a configuração necessária; não há autenticação ou persistência simuladas.

## Fluxos e implantação

O cadastro solicita nome, e-mail, senha e modalidade. O gatilho no banco cria o perfil; `admin` não é uma opção de cadastro e não é aceito dos metadados. Após o cadastro, o Supabase envia o link de confirmação. A tela de confirmação permite reenvio. A recuperação envia outro link do Supabase; a senha também pode ser alterada na conta autenticada. Não há mensagens privadas nem acesso de olheiros aos atletas nesta etapa.

No deploy Vercel, use o preset Vite, build `npm run build` e saída `dist`, com as variáveis públicas acima. `vercel.json` faz o rewrite necessário para abrir diretamente rotas de autenticação e aplicação. Em outra hospedagem, configure um fallback de rotas para `index.html` sem reescrever arquivos estáticos. Cadastre a origem e os redirects correspondentes no Supabase. Use HTTPS em produção.

## Segurança e limites

- Além das políticas de proprietário já existentes, `002_confirmed_access.sql` exige `email_confirmed_at` nos acessos autenticados aos perfis, atletas e fotos. As fotos ficam em bucket privado e URLs assinadas temporárias. A confirmação obrigatória depende da configuração do Auth descrita acima; as políticas não corrigem uma conta confirmada automaticamente com o provedor mal configurado.
- As modalidades são persistidas no banco e não podem ser elevadas pelo navegador. A atribuição administrativa é uma operação privilegiada do banco; a área administrativa ainda não foi implementada.
- Para menores, há apenas uma declaração de autorização. **Isso não comprova consentimento verificável de responsável.** Antes de tratar dados reais de crianças/adolescentes, implemente verificação do responsável, registro/revogação de consentimento, retenção, exclusão, canal de atendimento, auditoria e revisão jurídica/LGPD. Não opere com menores antes dessas medidas.
- Correções podem ser feitas no perfil. Exclusão automatizada, trilha de auditoria e gestão de solicitações LGPD ainda precisam ser implementadas. Não há promessa de conformidade integral.

## Testes

`npm run build` verifica tipos e gera o bundle. `npm test` executa testes de validação e fluxos de interface com Supabase **simulado**; eles não verificam a entrega de mensagens, as configurações do serviço ou as políticas RLS reais.

Antes de publicar, com um projeto Supabase configurado e duas contas de teste: (1) cadastre-se e confirme que não é possível entrar antes de clicar no e-mail; (2) teste reenvio, link expirado, confirmação, login e logout; (3) teste recuperação e alteração de senha; (4) salve um perfil/foto e recarregue; (5) verifique que outra conta não consegue ler nem alterar esses dados e que um olheiro não tem acesso; (6) teste as URLs no domínio publicado e em celular. Verifique também as políticas diretamente no banco e no Storage. O envio real de e-mail e essas verificações dependem da configuração externa do projeto.
