# Roteiro de Testes — Eternos Leitores v1.5.0 (Revisão 39, branch `proxima-versao`)

## Verificações executadas localmente (28/12/2026)

- [x] **Hashes SHA-256 (LF):** conferidos em todos os 20 arquivos SQL (`0001` a `0010`, `mock_supabase.sql`, `mock_storage.sql`, `mock_auth_confirmacao.sql`, `teste_rls_local.sql`, `teste_excluir_conta_local.sql`, `teste_painel_local.sql`, `teste_inscricao_local.sql`, `teste_admins_local.sql`, `teste_livro_local.sql`, `teste_paginas_local.sql`).
- [x] **Build Tailwind CSS 3.4:** `public/css/estilo.css` compilado com `--minify` sem avisos; zero uso de CDN.
- [x] **Auditoria de conteúdo, links, contraste, noindex e `@alpinejs/csp` (itens 10, 11, 12, 23):** zero ocorrências de termos fictícios proibidos ou endereços pessoais dos masters, zero caminhos do Stitch (`../` ou `.html"` com inicial maiúscula), zero `<script>` ou `style` inline, zero texto branco sobre `#FDCE66`, `<meta name="robots" content="noindex">` em todas as 7 páginas de `public/admin/`, todos os assets locais e símbolos SVG conferidos, e todas as 21 páginas HTML estritamente compatíveis com a gramática dot-path de `@alpinejs/csp`.
- [x] **Script `carregar_conteudo.py --simular`:** validado sobre `conteudo/` vazio e sobre massa sintética válida (geração automática de slug único com `-2`, conversão Brasília → UTC, `capa_url` obrigatório ao publicar e `paginas` opcional).

## Checklist no projeto Supabase real, Cloudflare Pages e dispositivos (antes de 09/01/2027)

| Item | O que testar | Data / Aparelho | Resultado |
|---|---|---|---|
| 1 | `mock_supabase.sql`, `0001..0003`, `teste_rls_local.sql`, `0004`, `teste_excluir_conta_local.sql`, `mock_storage.sql`, `0005`, `0006`, `teste_painel_local.sql`, `0007`, `teste_inscricao_local.sql`, `mock_auth_confirmacao.sql`, `0008`, `teste_admins_local.sql`, `0009`, `teste_livro_local.sql`, `0010`, `teste_paginas_local.sql` (12, 3, 14, 6, 6, 4 e 2 ERROR esperados) | | |
| 2 | RLS no projeto real com 2 contas de teste (conta B não lê A; `encontros_link` fechado para anon; `update papel` falha) | | |
| 3 | E-mail com código de 6 dígitos para 3–5 contas externas (Gmail, Outlook/Hotmail, provedor BR) | | |
| 4 | Android Chrome, iPhone Safari e computador (360 px e tela larga): entrar, consentir, marcar página, baixar `.ics` | | |
| 5 | Consentimento: recusar opcionais entra; alterar no perfil cria linha nova; subir `versao_termos` pede de novo | | |
| 6 | Google e código com mesmo e-mail: confirmar membro único ou mensagem de conflito | | |
| 7 | Período grátis: testar `fim_periodo_gratis` passado e confirmar ocultação do link de encontro `extra_pagantes` | | |
| 8 | Ensaio com a Karoline (07–08/01/2027) | | |
| 9 | Exclusão de conta: local (`0004` + `teste_excluir_conta_local.sql`) e no projeto real | | |
| 10 | Navegação completa em todas as páginas (deslogado, membro e admin) | | |
| 11 | Conferência visual 390 px e 1280 px + aba Network sem requisições externas | | |
| 12 | Conferência de conteúdo limpo (sem termos de teste ou fictícios) | | |
| 13 | Painel no projeto real: conta comum bloqueada; admin cria/edita/ordena/oculta livro, troca livro do mês, cria encontro com link e usa "Repetir a cada 7 dias" | | |
| 14 | Fuso: encontro criado às 20:00 de Brasília aparece às 20:00 no site, no `.ics` e no iPhone | | |
| 15 | Storage (`0006`): admin envia capa WebP e abre sem login; membro comum falha; anon não lista bucket | | |
| 16 | Capas (`/api/capas`): busca por título e autor (Google Books + Open Library, português primeiro), preenchimento de editora/páginas, publicação só com título/autor/capa (sem páginas exibe aviso discreto e site mostra `pág. N` sem porcentagem), 403 para não-admin e redução WebP <= 200 KB | | |
| 17 | Blog: agendado oculto antes da hora; "Membros" oculto para anon; "Extras" oculto após período grátis; Markdown `<script>`/`onerror=` sanitizado; ponto dourado some ao abrir `/blog.html` | | |
| 18 | Redes: zero chamadas a YouTube/Instagram/TikTok antes do clique; incorporações funcionam após clique (ou fallback link); `/api/videos` lista últimos 6 vídeos | | |
| 19 | Limpeza pré-lançamento: nenhum livro/post/incorporação de teste publicado em 10/01 | | |
| 20 | Módulos desligados (`aviso_email`, `feed_redes`): ocultos na v1; testar em dobro antes de ligar no futuro | | |
| 21 | Inscrição (Google e código): formulário obrigatório de nome e origem, botão do WhatsApp no fim e no perfil, origem no resumo e em `admin/inscritos.html`, `links_membros` fechado para anon/incompleto, cabe em 360 px | | |
| 22 | Masters (`admins_master`): Cleison e Karoline entram e veem "Painel" sem passo manual; comum bloqueado; master promove/remove admin; master não remove outro master; OTP sem confirmar não promove | | |
| 23 | Repositório: `git log -p` e busca pelos e-mails reais dos masters não retornam nada | | |
| 24 | App instalado (PWA), computador: Manifest sem erros com 3 ícones; `sw.js` ativo; Lighthouse installable | | |
| 25 | App instalado, aparelhos: Android Chrome (instala, tela cheia, botão some), iPhone Safari (modal 3 passos, login no app), `offline.html` sem internet, versão nova no rodapé | | |
| 26 | Textos públicos sem decisões em aberto: `vota\|kit\|brinde` ausentes em textos visíveis de `public/` | | |
| 27 | Worker e rotas `/api/`: `/api/capas?titulo=x&autor=y` sem login responde 403 JSON; `/api/nada` responde 404 JSON; `/api/feed` devolve lista vazia; `/entrar` mantém CSP do `_headers`; busca de capas no painel funciona (anotar `X-EL-Cache: HIT/MISS`); Cron aparece em Settings → Triggers | | |
| 26d | Diagnóstico (r25): logado como master, `/api/diagnostico` mostra `google_books_key: true` e `GOOGLE_BOOKS_KEY` em `nomes_no_env` (sem vazar valor) | | |
| 27c | Livros no painel, projeto real (r26): editar livro salvo funciona e mantém alterações após recarregar; `Mês da leitura` impede duplicar mês (`livros_um_por_mes`); `Apagar livro` apaga livro sem uso ou oferece `Tirar do site` quando em uso; `Mostrar no site` republica | | |
| 27d | Início logado e menu (r27): caixa de boas-vindas sem botões; instalar app logo abaixo (ou `Minhas leituras` quando não instalável); caixa do livro do mês com `Ver página do livro` e `Ver livros do semestre`; menu inferior diz `Leituras` | | |
| 26b | Falhas independentes das fontes (r22/r23): Google Books e Open Library isolados com `Promise.allSettled` e `AbortSignal.timeout(8000)`; chave ausente ou erro exibe linha técnica `google <status> · openlibrary <status>` sem derrubar a outra fonte e sem vazar a chave | | |
| 27b | Capas da Open Library (sem chave Google Books): buscar "A Mulher de Trinta Anos" e "Honoré de Balzac" retorna ao menos uma capa; no Console (F12), zero violação de CSP em `img-src` (`archive.org` permitido) | | |
| 27d | Versão 1.1.0 (r30–r32, branch `proxima-versao`): destaque editável no painel (`site/destaque/...`); avaliação só após `Concluí`, média só com >= 3 avaliações, `Dar 1 estrela` / `Dar X estrelas` / `Nota X de 5`; comentários do blog pendentes até aprovação; fila de moderação no painel (`Aprovar`, `Recusar`, `Ocultar`, `1 comentário para aprovar`); foto de perfil em bucket privado `fotos-perfil` removida ao excluir conta | | |
| 27e | Termo único, projeto real (r33–r34, `0014_termo_unico.sql`): inscrição nova com 1 caixa só grava `termos`/`gravacao`/`transcricao` na versão 2; conta com versão 1 vê *"O termo do clube mudou"* uma vez e depois *"Continuar"*; quem recusou gravação antes continua *"Não autoriza"*; retirar e autorizar de novo atualizam perfil e painel (`admin/inscritos.html`); `/privacidade.html` e `/termos.html` redirecionam (301) para `/termo.html` | | |
| 27f | Fila de aprovação, projeto real (r36–r37): com avaliação pendente no banco, Resumo mostra *"1 comentário para aprovar"* acima de Inscritos, menu do painel mostra o círculo com `1`, e `admin/comentarios.html` lista o comentário com *"Aprovar"* e *"Recusar"*; botão *"Ocultar"* aparece para admin nos comentários publicados do livro e do blog | | |
| 27g | Nota nos cartões e comentários rodando (r38, `0017_medias_e_destaques.sql`): cartões do Início e da Biblioteca mostram a mesma nota da página do livro (sem avaliação não mostram nada); seção *"O que os leitores estão dizendo"* traz só aprovados em ordem aleatória, troca a cada 6 s, pausa ao tocar/hover/foco, respeita `prefers-reduced-motion`; sem login mostra só convite para entrar | | |
| 27h | Destaque com fotos em sequência, projeto real (r39, `0018_destaque_fotos.sql`): colocar 3 fotos em ordem no painel; Início exibe 1→2→3 por 4 s com esmaecido de 1 s e para na última; com `prefers-reduced-motion` ou economia de dados, mostra só a última; reordenar e salvar reflete no Início; remover foto apaga do bucket `site` | | |
| 28 | Presença, projeto real: encontro em 3 dias mostra `Vou participar!`, encontro em 10 dias não; confirmar mostra frase/desfazer/`Quem vai:`; conta que não confirmou recebe vazio em `rpc('quem_vai')`; painel mostra lista completa; apagar encontros de teste antes de 10/01 | | |
| 29 | Textos: cada texto da Parte 1B aparece exatamente igual no site; `textos-pendentes.md` contém apenas itens fora da publicação | | |
| 30 | Registro final de data e aparelho nesta tabela | | |
