-- Eternos Leitores · teste da migração 0015 (fila de aprovação) · Postgres LOCAL descartável.
-- Rode depois de teste_termo_local.sql e de 0015.
-- Resultado esperado: cada linha "(esperado …)" com o valor indicado e exatamente 4 ERROR, de propósito:
--   membro comum pedindo a fila; membro comum moderando; situação inválida; comentário que não existe.

\set ON_ERROR_STOP 0
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a3',false);
select public.avaliar_livro((select id from public.livros where slug = 'livro-avaliado'), 2, 'Não foi o que eu esperava.');
select public.comentarios_moderacao();
select public.moderar_comentario('avaliacao', 'aprovado', null, (select id from public.livros where slug = 'livro-avaliado'), auth.uid());
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
select 'avaliação nova de J está na fila (esperado 1)' t, count(*) from public.comentarios_moderacao()
  where tipo = 'avaliacao' and membro_id = '00000000-0000-0000-0000-0000000000a3' and texto = 'Não foi o que eu esperava.';
select 'fila do banco bate com o resumo (esperado t)' t,
  (select count(*) from public.comentarios_moderacao())::int = public.comentarios_para_aprovar();
select public.comentarios_moderacao('qualquer');
select public.moderar_comentario('avaliacao', 'aprovado', null, (select id from public.livros where slug = 'livro-avaliado'),
                                 '00000000-0000-0000-0000-0000000000a3');
select 'saiu da fila e está nos aprovados (esperado 0,1)' t,
  (select count(*) from public.comentarios_moderacao() where membro_id = '00000000-0000-0000-0000-0000000000a3' and tipo = 'avaliacao')
  || ',' ||
  (select count(*) from public.comentarios_moderacao('aprovado') where membro_id = '00000000-0000-0000-0000-0000000000a3' and tipo = 'avaliacao');
select public.moderar_comentario('blog', 'aprovado', -1);
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select 'outro membro vê o comentário aprovado de J (esperado 1)' t, count(*)
  from public.avaliacoes_do_livro((select id from public.livros where slug = 'livro-avaliado'))
  where comentario = 'Não foi o que eu esperava.';
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
select public.moderar_comentario('avaliacao', 'oculto', null, (select id from public.livros where slug = 'livro-avaliado'),
                                 '00000000-0000-0000-0000-0000000000a3');
select 'ocultado sai dos aprovados (esperado 0)' t, count(*) from public.comentarios_moderacao('aprovado')
  where membro_id = '00000000-0000-0000-0000-0000000000a3' and tipo = 'avaliacao';
reset role;
