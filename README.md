# Clube do Livro Eternos Leitores — Site v1.0.0

Site do clube de leitura **Eternos Leitores** (HTML + Alpine.js 3 CSP + Tailwind CSS 3.4 compilado + Supabase + Cloudflare Pages + Pages Functions).

## Estrutura

- `public/` — raiz estática publicada no Cloudflare Pages (`_headers`, CSS compilado, fontes `.woff2`, logo, ícones SVG, `vendor/`, `js/` e `admin/`).
- `functions/api/` — Funções do Cloudflare Pages (`capas.js`, `videos.js`, `feed.js`).
- `src/entrada.css` e `tailwind.config.js` — entrada e tokens visuais para compilar `public/css/estilo.css`.
- `supabase/migrations/` — migrações `0001` a `0010` (somente aditivas).
- `supabase/semente/` — pasta ignorada pelo Git para a semente local de `admins_master` (nunca versionar e-mails no repositório).
- `supabase/functions/` — Edge Functions `enviar-aviso` e `descadastrar` (desligadas na v1.0.0).
- `supabase/templates/codigo.html` — modelo do e-mail com código de 6 dígitos.
- `conteudo/` — planilhas CSV (`;`, UTF-8) de reserva para carga em lote.
- `scripts/` — `carregar_conteudo.py`, `exportar_inscritos.py`, `servir_local.py` e `demo_local.js`.
- `testes/` — `mock_supabase.sql`, `mock_storage.sql`, `mock_auth_confirmacao.sql`, `teste_rls_local.sql`, `teste_excluir_conta_local.sql`, `teste_painel_local.sql`, `teste_inscricao_local.sql`, `teste_admins_local.sql`, `teste_livro_local.sql`, `teste_paginas_local.sql` e `roteiro-manual.md`.
- `keepalive/` — Worker Cloudflare com cron `0 12 */3 * *` para evitar pausa automática do plano gratuito do Supabase.

## 1. Compilar o CSS

```powershell
.\tools\tailwindcss.exe -c tailwind.config.js -i src/entrada.css -o public/css/estilo.css --minify
```

## 2. Configurar o Supabase

1. Crie o projeto `eternos-leitores` na região South America (São Paulo).
2. Aplique em ordem: `0001_nucleo.sql`, `0002_conteudo.sql`, `0003_leitura.sql`, `0004_excluir_conta.sql`, `0005_painel_blog_redes.sql`, `0006_storage_capas.sql`, `0007_inscricao_lead.sql`, `0008_admins_master.sql`, `0009_livro_publicavel.sql`, `0010_paginas_opcionais.sql` (veja o passo a passo em `Instruções_Agente/GUIA-SUPABASE-v3.md`). (**Não** aplique `mock_supabase.sql`, `mock_storage.sql` nem `mock_auth_confirmacao.sql`.)
3. Confirme que todas as tabelas do schema `public` estão com RLS ligado (deve retornar vazio):
   ```sql
   select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
   ```
4. Em **Authentication → Emails → SMTP Settings**, configure o Gmail do clube com senha de app (`smtp.gmail.com`, porta 465 ou 587, remetente `Eternos Leitores`) e ajuste **Rate Limits** (ex.: 30/hora).
5. Nos templates **Magic Link** e **Confirm signup**, cole `supabase/templates/codigo.html` (assunto: `Seu código do Eternos Leitores`).
6. Em **Authentication → Providers**, ative **Google** com o Client ID/Secret do Google Cloud e redirecionamento autorizado `https://<ref>.supabase.co/auth/v1/callback`.
7. Em **Authentication → URL Configuration**, defina `Site URL` igual a `SITE_URL` e adicione `SITE_URL/**` e `http://localhost:8788/**` em `Redirect URLs`.
8. Para configurar os administradores master, cole `semente_admins.sql` diretamente no **SQL Editor** do Supabase (nunca versionar o arquivo com e-mails reais; a pasta `supabase/semente/` está no `.gitignore`). Na primeira entrada confirmada (Google ou código de 6 dígitos), a conta master é promovida automaticamente a `admin`. Outros administradores podem ser promovidos pelo painel em `/admin/inscritos.html`.

## 3. Configurar o site, Cloudflare Pages e publicar

1. Preencha `SUPABASE_URL`, `SUPABASE_CHAVE_PUBLICA`, `SITE_URL` e `CONTATO_PRIVACIDADE` em `public/js/config.js`.
2. No Cloudflare Pages (**Settings → Environment variables**, tipo secreto), configure: `SUPABASE_URL`, `SUPABASE_CHAVE_PUBLICA`, `GOOGLE_BOOKS_KEY` (opcional — sem ela a busca usa só a Open Library), `YOUTUBE_API_KEY` (opcional) e, quando ligar o feed no futuro, `INSTAGRAM_TOKEN` e `TIKTOK_TOKEN`.
3. Revise os textos de `public/privacidade.html`, `public/termos.html`, `public/boas-vindas.html` e apresentação em `public/index.html` com a Karoline.
4. Publique no Cloudflare Pages:
   ```powershell
   npx wrangler pages project create eternos-leitores --production-branch main
   npx wrangler pages deploy public --project-name eternos-leitores
   ```
5. Preencha `keepalive/wrangler.toml` e publique o Worker de keepalive (`npx wrangler deploy` dentro de `keepalive/`).

## 4. Carga em lote (reserva) e exportação

Defina `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` apenas nas variáveis de ambiente da máquina local (nunca no repositório):

```powershell
python scripts/carregar_conteudo.py --simular
python scripts/carregar_conteudo.py
python scripts/exportar_inscritos.py
```
