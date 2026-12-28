-- Eternos Leitores · teste da migração 0011 (confirmação de presença) · Postgres LOCAL descartável, nunca o real.
-- Rode depois de teste_paginas_local.sql e de 0011.
-- Resultado esperado: cada linha "(esperado …)" com o valor indicado e exatamente 7 ERROR, de propósito:
--   anon confirmando; F (sem boas-vindas) confirmando; D confirmando cedo demais (10 dias antes);
--   D confirmando encontro que já começou; D gravando direto na tabela; D confirmando o extra sem acesso;
--   D desfazendo fora da janela.

\set ON_ERROR_STOP 0
insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000f1', 'f@exemplo.com', '{"full_name":"Leitora F"}', now()),
  ('00000000-0000-0000-0000-0000000000f2', 'g@exemplo.com', '{"full_name":"Gabriel Souza Lima"}', now());
update public.membros set nome = 'Gabriel Souza Lima', apelido = null, origem = 'outro', boas_vindas_em = now()
  where id = '00000000-0000-0000-0000-0000000000f2';
update public.membros set apelido = 'Dedê' where id = '00000000-0000-0000-0000-00000000000d';
insert into public.encontros (inicio, titulo, tipo, publicado) values
  (now() + interval '3 days',  'Aberto em 3 dias',    'mensal_aberto',  true),
  (now() + interval '10 days', 'Aberto em 10 dias',   'mensal_aberto',  true),
  (now() - interval '1 hour',  'Já começou',          'mensal_aberto',  true),
  (now() + interval '2 days',  'Extra em 2 dias',     'extra_pagantes', true),
  (now() + interval '3 days',  'Rascunho em 3 dias',  'mensal_aberto',  false);

\echo '--- ANON'
set role anon; select set_config('request.jwt.claim.sub','',false);
select public.confirmar_presenca((select id from public.encontros where titulo = 'Aberto em 3 dias'));
reset role;

\echo '--- F, sem boas-vindas'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f1',false);
select public.confirmar_presenca((select id from public.encontros where titulo = 'Aberto em 3 dias'));
reset role;

\echo '--- D'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false);
select 'janela aberta em 3 dias (esperado t)' t, public.presenca_aberta((select id from public.encontros where titulo = 'Aberto em 3 dias'));
select 'janela do rascunho (esperado f)' t, public.presenca_aberta((select id from public.encontros where titulo = 'Rascunho em 3 dias'));
select 'D vê a lista antes de confirmar (esperado 0)' t, count(*) from public.quem_vai((select id from public.encontros where titulo = 'Aberto em 3 dias'));
select public.confirmar_presenca((select id from public.encontros where titulo = 'Aberto em 10 dias'));
select public.confirmar_presenca((select id from public.encontros where titulo = 'Já começou'));
insert into public.presencas (encontro_id, membro_id) values ((select id from public.encontros where titulo = 'Aberto em 10 dias'), auth.uid());
select public.confirmar_presenca((select id from public.encontros where titulo = 'Aberto em 3 dias'));
select public.confirmar_presenca((select id from public.encontros where titulo = 'Aberto em 3 dias'));   -- repetir não duplica
select 'D confirmou uma vez (esperado 1)' t, count(*) from public.presencas where membro_id = auth.uid();
reset role;

\echo '--- G confirma e vê a lista com apelidos e primeiros nomes'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f2',false);
select public.confirmar_presenca((select id from public.encontros where titulo = 'Aberto em 3 dias'));
select 'G vê a lista (esperado Dedê,Gabriel)' t, string_agg(nome, ',') from public.quem_vai((select id from public.encontros where titulo = 'Aberto em 3 dias'));
select 'G lê só a própria presença na tabela (esperado 1)' t, count(*) from public.presencas;
select 'G não lê e-mail dos outros (esperado 1)' t, count(*) from public.membros;
reset role;

\echo '--- extra_pagantes depois do período grátis'
update public.config set valor = '2000-01-01' where chave = 'fim_periodo_gratis';
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false);
select public.confirmar_presenca((select id from public.encontros where titulo = 'Extra em 2 dias'));
reset role;
update public.config set valor = '2027-02-28' where chave = 'fim_periodo_gratis';
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false);
select public.confirmar_presenca((select id from public.encontros where titulo = 'Extra em 2 dias'));
select 'extra com acesso (esperado 2)' t, count(*) from public.presencas where membro_id = auth.uid();
\echo '--- D desfaz'
select public.desfazer_presenca((select id from public.encontros where titulo = 'Já começou'));
select public.desfazer_presenca((select id from public.encontros where titulo = 'Aberto em 3 dias'));
select 'D desfez o de 3 dias (esperado 1)' t, count(*) from public.presencas where membro_id = auth.uid();
select 'D sem presença não vê a lista (esperado 0)' t, count(*) from public.quem_vai((select id from public.encontros where titulo = 'Aberto em 3 dias'));
reset role;

\echo '--- master vê a lista completa'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
select 'master lê as presenças (esperado 2)' t, count(*) from public.presencas;
select 'master vê Quem vai sem ter confirmado (esperado 1)' t, count(*) from public.quem_vai((select id from public.encontros where titulo = 'Aberto em 3 dias'));
reset role;

\echo '--- módulo desligado fecha a janela'
update public.modulos set ligado = false where chave = 'presenca';
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false);
select 'janela com módulo desligado (esperado f)' t, public.presenca_aberta((select id from public.encontros where titulo = 'Aberto em 3 dias'));
reset role;
update public.modulos set ligado = true where chave = 'presenca';

\echo '--- excluir conta leva as presenças junto'
delete from auth.users where id = '00000000-0000-0000-0000-0000000000f2';
select 'presenças de G depois de excluir (esperado 0)' t, count(*) from public.presencas where membro_id = '00000000-0000-0000-0000-0000000000f2';
