-- Eternos Leitores · teste da migração 0017 · Postgres LOCAL descartável. Rode depois de teste_media_local.sql e de 0017.
-- Resultado esperado: cada linha "(esperado …)" com o valor indicado e exatamente 1 ERROR, de propósito:
--   visitante pedindo os comentários rodando.
\set ON_ERROR_STOP 0
set role anon; select set_config('request.jwt.claim.sub','',false);
select 'visitante vê a média dos dois livros avaliados (esperado 2)' t, count(*) from public.medias_dos_livros();
select 'média do livro de uma nota (esperado 5.0 e 1)' t, media, total from public.medias_dos_livros()
  where livro_id = (select id from public.livros where slug = 'livro-uma-nota');
select public.comentarios_em_destaque();
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select 'só aprovados nos comentários rodando (esperado 0 pendentes)' t, count(*) from public.comentarios_em_destaque()
  c join public.avaliacoes a on a.comentario = c.comentario where a.status_comentario <> 'aprovado';
select 'aprovado de J aparece até ser ocultado (esperado 0, ele foi ocultado na 0015)' t, count(*) from public.comentarios_em_destaque()
  where comentario = 'Não foi o que eu esperava.';
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
select public.moderar_comentario('avaliacao', 'aprovado', null, (select id from public.livros where slug = 'livro-avaliado'),
                                 '00000000-0000-0000-0000-0000000000a3');
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select 'aprovado de novo, aparece (esperado 1)' t, count(*) from public.comentarios_em_destaque()
  where comentario = 'Não foi o que eu esperava.';
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a4',false);
select 'conta sem boas-vindas não vê (esperado 0)' t, count(*) from public.comentarios_em_destaque();
reset role;
