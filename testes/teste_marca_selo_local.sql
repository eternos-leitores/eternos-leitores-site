-- Eternos Leitores · teste da migração 0022 (marca do selo, miniatura, termo v5) · Postgres LOCAL descartável,
-- nunca o real. Rode depois da cadeia inteira até a 0021 (com teste_selo_acervo_local.sql) e da 0022.
-- Resultado esperado: cada linha "(esperado …)" com o valor indicado e exatamente 3 ERROR, de propósito:
--   membro chamando selo_valido direto; miniatura com endereço de fora; miniatura com nome fora do padrão.

\set ON_ERROR_STOP 0
select 'termo na versão 5 (esperado 5,5)' t, string_agg(valor, ',' order by chave) from public.config
  where chave in ('versao_termos', 'versao_consentimento');

-- D (selo tirado no teste anterior) volta a ter selo; H não tem.
delete from public.selos where membro_id <> '00000000-0000-0000-0000-00000000000d';
insert into public.selos (membro_id, valido_ate, fundador) values
  ('00000000-0000-0000-0000-00000000000d', '2099-12-31', true)
  on conflict (membro_id) do update set valido_ate = excluded.valido_ate;
insert into public.encontros (inicio, titulo, tipo, publicado) values (now() + interval '2 days', 'Encontro 0022', 'mensal_aberto', true);
insert into public.presencas (encontro_id, membro_id) values
  ((select id from public.encontros where titulo = 'Encontro 0022'), '00000000-0000-0000-0000-00000000000d'),
  ((select id from public.encontros where titulo = 'Encontro 0022'), '00000000-0000-0000-0000-0000000000a1');
insert into public.posts (titulo, resumo, corpo, visibilidade, publicado, publicado_em, autor_id)
  values ('Post 0022', 'resumo', 'corpo', 'publico', true, now(), '00000000-0000-0000-0000-0000000000e1');
insert into public.comentarios_posts (post_id, membro_id, texto, status) values
  ((select id from public.posts where titulo = 'Post 0022'), '00000000-0000-0000-0000-00000000000d', 'Com selo', 'aprovado'),
  ((select id from public.posts where titulo = 'Post 0022'), '00000000-0000-0000-0000-0000000000a1', 'Sem selo', 'aprovado');

\echo '--- H (sem selo) vê a marca dos outros'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select 'quem vai com a marca (esperado Dedê:t,Lena:f)' t,
       string_agg(nome || ':' || case when eterno_leitor then 't' else 'f' end, ',')
  from public.quem_vai((select id from public.encontros where titulo = 'Encontro 0022'));
select 'comentários com a marca (esperado Com selo:t,Sem selo:f)' t,
       string_agg(texto || ':' || case when eterno_leitor then 't' else 'f' end, ',' order by texto)
  from public.comentarios_do_post((select id from public.posts where titulo = 'Post 0022'));
select 'a função de avaliações tem a coluna (esperado t)' t,
       exists (select 1 from information_schema.routines r join information_schema.parameters p
               on p.specific_name = r.specific_name
               where r.routine_name = 'avaliacoes_do_livro' and p.parameter_name = 'eterno_leitor');
select 'H não lê a validade de ninguém (esperado 0)' t, count(*) from public.selos;
select public.selo_valido('00000000-0000-0000-0000-00000000000d');
reset role;

\echo '--- selo vencido some da marca'
update public.selos set valido_ate = (now() at time zone 'America/Sao_Paulo')::date - 1
  where membro_id = '00000000-0000-0000-0000-00000000000d';
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select 'D vencido sem marca (esperado f)' t, eterno_leitor
  from public.quem_vai((select id from public.encontros where titulo = 'Encontro 0022')) where nome = 'Dedê';
reset role;

\echo '--- miniatura'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
insert into public.incorporacoes (plataforma, url, titulo, publicado, miniatura_path)
  values ('instagram', 'https://www.instagram.com/p/ABC123xyz/', 'Com miniatura', true, 'incorporacoes/ab12cd34ef.webp');
insert into public.incorporacoes (plataforma, url, titulo, publicado, miniatura_path)
  values ('instagram', 'https://www.instagram.com/p/ABC123xyz/', 'Endereço de fora', true, 'https://scontent.cdninstagram.com/x.jpg');
insert into public.incorporacoes (plataforma, url, titulo, publicado, miniatura_path)
  values ('youtube', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'Nome ruim', true, 'incorporacoes/../capas/x.webp');
select 'miniatura gravada (esperado 1)' t, count(*) from public.incorporacoes where miniatura_path is not null;
reset role;
delete from public.selos where membro_id = '00000000-0000-0000-0000-00000000000d';
