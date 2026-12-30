-- Eternos Leitores · teste da migração 0016 · Postgres LOCAL descartável. Rode depois de teste_fila_local.sql e de 0016.
-- Resultado esperado: cada linha "(esperado …)" com o valor indicado e 0 ERROR.
\set ON_ERROR_STOP 0
insert into public.livros (titulo, autor, publicado, capa_url) values ('Livro Uma Nota', 'Autora G', true, 'https://covers.openlibrary.org/b/id/8-L.jpg');
insert into public.leituras (membro_id, livro_id, situacao, concluido_em)
  values ('00000000-0000-0000-0000-0000000000a1', (select id from public.livros where slug = 'livro-uma-nota'), 'concluido', now());
select 'versão do termo (esperado 3)' t, valor from public.config where chave = 'versao_termos';
set role anon; select set_config('request.jwt.claim.sub','',false);
select 'sem avaliação, sem média (esperado 0)' t, count(*) from public.media_do_livro((select id from public.livros where slug = 'livro-uma-nota'));
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select public.avaliar_livro((select id from public.livros where slug = 'livro-uma-nota'), 5);
reset role;
set role anon; select set_config('request.jwt.claim.sub','',false);
select 'uma avaliação, visitante vê a média (esperado 5.0 e 1)' t, media, total from public.media_do_livro((select id from public.livros where slug = 'livro-uma-nota'));
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a3',false);
select 'J recusou gravação e segue sem autorizar no termo 3 (esperado t,f)' t, x from (select public.aceitar_termo_unico()) a,
  lateral (select string_agg(aceito::text, ',' order by tipo desc) x from public.consentimento_atual
           where membro_id = auth.uid() and tipo in ('termos','gravacao')) b;
reset role;
