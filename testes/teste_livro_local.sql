-- Eternos Leitores · teste da migração 0009 (o que um livro precisa para ser publicado)
-- Postgres LOCAL descartável, nunca o projeto real. Rode depois de teste_admins_local.sql e de 0009.
-- Resultado esperado: cada linha "(esperado N)" com a contagem N e exatamente 4 ERROR, todos de propósito:
--   publicar sem capa, publicar sem páginas, tornar livro do mês um rascunho sem capa, ano impossível.

\set ON_ERROR_STOP 0
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);  -- master do teste anterior

with i as (insert into public.livros (titulo, autor) values ('Só Título', 'Autora') returning slug)
  select 'rascunho só com título e autor, slug gerado (esperado so-titulo)' t, slug from i;
with i as (insert into public.livros (titulo, autor) values ('Só Título!', 'Outra autora') returning slug)
  select 'mesmo título, slug único (esperado so-titulo-2)' t, slug from i;
with i as (insert into public.livros (titulo, autor) values ('Memórias Póstumas de Brás Cubas', 'Machado de Assis') returning slug)
  select 'acentos (esperado memorias-postumas-de-bras-cubas)' t, slug from i;
with i as (insert into public.livros (slug, titulo, autor) values ('meu-slug', 'Qualquer', 'X') returning slug)
  select 'slug escolhido é mantido (esperado meu-slug)' t, slug from i;
with i as (insert into public.posts (titulo) values ('Encontro de Janeiro') returning slug)
  select 'post com slug gerado (esperado encontro-de-janeiro)' t, slug from i;
update public.livros set publicado = true where slug = 'so-titulo';
update public.livros set publicado = true, capa_url = 'https://covers.openlibrary.org/b/id/1-L.jpg' where slug = 'so-titulo';
select public.definir_livro_do_mes((select id from public.livros where slug = 'so-titulo'));
update public.livros set ano_edicao = 3000 where slug = 'so-titulo';
with u as (update public.livros set publicado = true, paginas = 250, ano_edicao = 2019,
                                    capa_url = 'https://covers.openlibrary.org/b/id/1-L.jpg', capa_fonte = 'open_library'
           where slug = 'so-titulo' returning 1)
  select 'publica com capa e páginas (esperado 1)' t, count(*) from u;
select 'livro antigo sem capa continua publicado (esperado 1)' t, count(*) from public.livros where slug = 'livro-1' and publicado;
reset role;
