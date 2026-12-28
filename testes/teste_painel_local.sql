-- Eternos Leitores · teste da migração 0005 (painel, blog, redes, avisos) e da 0006 (capas no Storage)
-- Rode num Postgres LOCAL descartável, nunca no projeto real. Ordem completa:
--   mock_supabase.sql, 0001, 0002, 0003, teste_rls_local.sql, 0004, teste_excluir_conta_local.sql,
--   mock_storage.sql, 0005, 0006, este arquivo.
-- Resultado esperado: cada linha "(esperado N)" com a contagem N e exatamente 14 ERROR, todos de propósito:
--   anon inserindo post, anon mudando config,
--   C inserindo livro, C trocando livro do mês, C inserindo post, C inserindo incorporação, C enviando capa,
--   admin com link de reunião sem https, admin com dois livros do mês direto, admin com URL de rede de outro site,
--   admin com incorporação de site não permitido, admin com capa sem https, admin apagando livro com encontros,
--   C inserindo consentimento de tipo inexistente.

\set ON_ERROR_STOP 0
-- dados (como postgres). O teste de RLS deixa o período grátis no passado; aqui ele volta para 28/02/2027.
update public.config set valor = '2027-02-28' where chave = 'fim_periodo_gratis';
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000c','c@exemplo.com');
insert into public.posts (slug, titulo, corpo, visibilidade, publicado, publicado_em) values
  ('boas-vindas',  'Boas-vindas',      'Olá', 'publico', true,  now() - interval '1 day'),
  ('so-membros',   'Para membros',     'Oi',  'membros', true,  now() - interval '1 hour'),
  ('so-extras',    'Para quem tem extras', 'Oi', 'extras', true, now() - interval '1 hour'),
  ('agendado',     'Agendado',         'Oi',  'publico', true,  now() + interval '2 days'),
  ('rascunho',     'Rascunho',         'Oi',  'publico', false, null);
insert into public.incorporacoes (plataforma, url, publicado) values
  ('youtube',   'https://www.youtube.com/watch?v=dQw4w9WgXcQ', true),
  ('instagram', 'https://www.instagram.com/p/ABC123xyz/',      true),
  ('tiktok',    'https://www.tiktok.com/@clube/video/7300000000000000000', false);
select 'livros antes (esperado 2)' t, count(*) from public.livros;

\echo '--- ANON'
set role anon; select set_config('request.jwt.claim.sub','',false);
select 'anon posts (esperado 1)' t, count(*) from public.posts;
select 'anon incorporacoes (esperado 2)' t, count(*) from public.incorporacoes;
select 'anon modulos novos ligados (esperado 5)' t, count(*) from public.modulos
  where chave in ('painel','blog','redes','incorporacoes','videos_recentes','feed_redes','aviso_email') and ligado;
select 'anon objetos de capa (esperado 0)' t, count(*) from storage.objects;
insert into public.posts (slug, titulo) values ('x', 'x');
update public.config set valor = 'https://www.instagram.com/x/' where chave = 'rede_instagram';
reset role;

\echo '--- C (membro comum)'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
select 'C posts no período grátis (esperado 3)' t, count(*) from public.posts;
insert into public.livros (slug, titulo, autor) values ('c', 'c', 'c');
with u as (update public.livros set titulo = 'mudado' returning 1) select 'C update livros (esperado 0)' t, count(*) from u;
with d as (delete from public.encontros returning 1) select 'C delete encontros (esperado 0)' t, count(*) from d;
with u as (update public.config set valor = 'https://www.instagram.com/x/' where chave = 'rede_instagram' returning 1)
  select 'C update config (esperado 0)' t, count(*) from u;
select public.definir_livro_do_mes(1);
insert into public.posts (slug, titulo) values ('c', 'c');
insert into public.incorporacoes (plataforma, url) values ('youtube', 'https://youtu.be/dQw4w9WgXcQ');
insert into storage.objects (bucket_id, name) values ('capas', 'c.jpg');
with u as (update public.membros set posts_vistos_em = now() where id = auth.uid() returning 1)
  select 'C marca posts vistos (esperado 1)' t, count(*) from u;
insert into public.consentimentos (membro_id, tipo, aceito, versao_texto) values (auth.uid(), 'avisos_email', true, '1');
select 'C consentimento avisos_email (esperado 1)' t, count(*) from public.consentimento_atual where tipo = 'avisos_email' and aceito;
insert into public.consentimentos (membro_id, tipo, aceito, versao_texto) values (auth.uid(), 'outro', true, '1');
select 'C avisos_envios (esperado 0)' t, count(*) from public.avisos_envios;
reset role;

\echo '--- ADMIN'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000ad',false);
insert into public.livros (slug, titulo, autor, paginas, isbn, capa_url, capa_fonte)
  values ('livro-3', 'Livro Três', 'Autora', 300, '9788535914849',
          'https://covers.openlibrary.org/b/id/12345-L.jpg', 'open_library');
select 'admin livros (esperado 3)' t, count(*) from public.livros;
select public.definir_livro_do_mes(1);
select public.definir_livro_do_mes((select id from public.livros where slug = 'livro-3'));
select 'livro do mês é o 3 e só ele (esperado 1)' t, count(*) from public.livros where situacao = 'atual' and slug = 'livro-3';
select 'livro 1 virou lido (esperado 1)' t, count(*) from public.livros where id = 1 and situacao = 'lido';
update public.livros set situacao = 'atual' where slug = 'livro-2';
with u as (update public.livros set titulo = 'Livro Três (2ª ed.)' where slug = 'livro-3' returning atualizado_em > now() - interval '1 minute' as ok)
  select 'admin edita livro e atualizado_em muda (esperado 1)' t, count(*) from u where ok;
insert into public.encontros (livro_id, inicio, publicado) values ((select id from public.livros where slug = 'livro-3'), '2027-03-27 23:00+00', true);
insert into public.encontros_link values ((select id from public.encontros where livro_id = (select id from public.livros where slug = 'livro-3')), 'https://meet.exemplo/marco');
insert into public.encontros_link values ((select id from public.encontros where livro_id = 1 and not publicado), 'http://inseguro');
insert into public.calendario_leitura (livro_id, data_limite, ate, ate_pagina) values ((select id from public.livros where slug = 'livro-3'), '2027-03-13', 'página 150', 150);
select 'admin calendário do livro 3 (esperado 1)' t, count(*) from public.calendario_leitura where livro_id = (select id from public.livros where slug = 'livro-3');
with u as (update public.config set valor = 'https://www.instagram.com/eternosleitores/' where chave = 'rede_instagram' returning 1)
  select 'admin grava rede_instagram (esperado 1)' t, count(*) from u;
with u as (update public.config set valor = 'PLabcdefghij1234567890' where chave = 'youtube_playlist_inicio' returning 1)
  select 'admin grava playlist (esperado 1)' t, count(*) from u;
update public.config set valor = 'https://exemplo.com/instagram' where chave = 'rede_instagram';
with u as (update public.config set valor = '2099-12-31' where chave = 'fim_periodo_gratis' returning 1)
  select 'admin não mexe no período grátis (esperado 0)' t, count(*) from u;
insert into public.incorporacoes (plataforma, url) values ('youtube', 'https://exemplo.com/watch?v=dQw4w9WgXcQ');
insert into public.incorporacoes (plataforma, url, livro_id, publicado) values ('tiktok', 'https://www.tiktok.com/@clube/video/7300000000000000001', (select id from public.livros where slug = 'livro-3'), true);
insert into public.posts (slug, titulo, corpo, publicado, publicado_em, autor_id)
  values ('primeiro-post', 'Primeiro post', '**Olá**', true, now(), auth.uid());
select 'admin vê todos os posts (esperado 6)' t, count(*) from public.posts;
update public.livros set capa_url = 'http://inseguro/capa.jpg' where slug = 'livro-3';
delete from public.livros where slug = 'livro-1';
insert into storage.objects (bucket_id, name) values ('capas', 'livro-3.webp');
select 'admin lista capas (esperado 1)' t, count(*) from storage.objects where bucket_id = 'capas';
select 'admin lê avisos_envios (esperado 0)' t, count(*) from public.avisos_envios;
reset role;

\echo '--- fim do período grátis'
update public.config set valor = (now() at time zone 'America/Sao_Paulo')::date - 1 || '' where chave = 'fim_periodo_gratis';
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
select 'C posts depois do período grátis (esperado 3: público, membros e o do admin)' t, count(*) from public.posts;
reset role;
update public.config set valor = '2027-02-28' where chave = 'fim_periodo_gratis';
select 'bucket capas público com limite (esperado 1)' t, count(*) from storage.buckets where id = 'capas' and public and file_size_limit = 204800;
