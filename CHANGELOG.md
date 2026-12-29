# Histórico de alterações — Eternos Leitores

## [1.0.0] - 2026-12-29

### Adicionado
- Inscrição e entrada pelo e-mail, com código de 6 dígitos, ou pela conta Google.
- Boas-vindas com nome, apelido, origem e aceite dos termos e escolhas separadas de gravação e transcrição,
  com histórico de consentimento e revogação no perfil.
- Biblioteca com os livros do semestre, sinopses e links da Amazon.
- Página do livro com registro da página atual, porcentagem lida (quando há número de páginas) e calendário de leitura.
- Calendário de encontros e de leitura, link da reunião para quem entrou, arquivo `.ics` e confirmação de presença (`0011_presencas.sql`).
- Minhas leituras: livros, histórico de registros e página de perfil com edição, saída e exclusão de conta.
- Página "O que vem em 2027", política de privacidade e termos de uso.
- Painel da administração: livros com busca de capa por edição, mês da leitura (`0012_mes_leitura.sql`), encontros com lista de presenças, calendário, blog, redes e inscritos.
- Blog do clube com posts públicos, para membros ou para quem tem os extras, agendamento e aviso de post novo.
- Links dos perfis do clube, playlist e últimos vídeos do YouTube, e vídeos/posts que só carregam depois do clique.
- App instalável (PWA) no celular e tablet com manifesto, ícones, botão "Instalar app" e página sem internet.
- Site hospedado em Cloudflare Worker com rotas `/api/capas`, `/api/videos`, `/api/feed`, `/api/diagnostico` e Cron de keepalive do Supabase.
- Aviso de post novo por e-mail e feed automático das redes prontos e desligados.
- Banco com políticas de acesso por linha em todas as tabelas e período grátis até 28/02/2027.
