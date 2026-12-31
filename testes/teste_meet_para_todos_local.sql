-- Eternos Leitores · teste da migração 0027 (Meet para todos, termo v6) · Postgres LOCAL descartável.
-- Rode depois da cadeia até a 0024 (sem a 0025), da 0026 e da 0027. Esperado: as linhas "(esperado …)" e 1 ERROR
-- (visitante sem login chamando links_dos_encontros).
\set ON_ERROR_STOP 0
insert into public.encontros (inicio, titulo, tipo, publicado) values
  (now() + interval '3 days', 'Aberto 0027', 'mensal_aberto', true),
  (now() + interval '4 days', 'Extra 0027',  'extra_pagantes', true),
  (now() + interval '5 days', 'Só live 0027', 'mensal_aberto', true);
insert into public.encontros_link (encontro_id, link_reuniao, link_youtube) values
  ((select id from public.encontros where titulo = 'Aberto 0027'),  'https://meet.google.com/aaa-bbbb-ccc', 'https://www.youtube.com/live/abc'),
  ((select id from public.encontros where titulo = 'Extra 0027'),   'https://meet.google.com/ext-raaa-xyz', null),
  ((select id from public.encontros where titulo = 'Só live 0027'), null, 'https://www.youtube.com/live/def');

select 'termo na versão 6 (esperado 6,6)' t, string_agg(valor, ',' order by chave) from public.config
  where chave in ('versao_termos', 'versao_consentimento');

set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false);
select 'D sem selo (esperado f)' t, public.tem_acesso_extras();
select 'D sem selo recebe o Meet (esperado meet:https://meet.google.com/aaa-bbbb-ccc)' t, l.tipo || ':' || l.link
  from public.links_dos_encontros() l join public.encontros e on e.id = l.encontro_id where e.titulo = 'Aberto 0027';
select 'D recebe a live quando não há Meet (esperado youtube)' t, l.tipo
  from public.links_dos_encontros() l join public.encontros e on e.id = l.encontro_id where e.titulo = 'Só live 0027';
select 'D continua sem o link do extra (esperado 0)' t, count(*)
  from public.links_dos_encontros() l join public.encontros e on e.id = l.encontro_id where e.titulo = 'Extra 0027';
select 'D continua sem ler a tabela de links (esperado 0)' t, count(*) from public.encontros_link;
reset role;

set role anon;
select count(*) from public.links_dos_encontros();   -- ERROR 1
reset role;

delete from public.encontros_link where encontro_id in (select id from public.encontros where titulo like '% 0027');
delete from public.encontros where titulo like '% 0027';
