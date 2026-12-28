-- Eternos Leitores · teste da migração 0004 · rode depois de teste_rls_local.sql, no mesmo banco local.
-- Esperado: 3 ERROR (anon, confirmação errada, admin) e as contagens "(esperado N)".
\set ON_ERROR_STOP 0
set role anon; select set_config('request.jwt.claim.sub','',false);
select public.excluir_minha_conta('EXCLUIR');
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
select public.excluir_minha_conta('excluir');
select public.excluir_minha_conta('EXCLUIR');
reset role;
select 'A em auth.users (esperado 0)' t, count(*) from auth.users where id='00000000-0000-0000-0000-00000000000a';
select 'A em membros (esperado 0)' t, count(*) from public.membros where id='00000000-0000-0000-0000-00000000000a';
select 'consentimentos de A (esperado 0)' t, count(*) from public.consentimentos where membro_id='00000000-0000-0000-0000-00000000000a';
select 'leituras e registros de A (esperado 0)' t, (select count(*) from public.leituras where membro_id='00000000-0000-0000-0000-00000000000a') + (select count(*) from public.registros_leitura where membro_id='00000000-0000-0000-0000-00000000000a');
select 'B continua (esperado 1)' t, count(*) from public.membros where email='b@exemplo.com';
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000ad',false);
select public.excluir_minha_conta('EXCLUIR');
reset role;
select 'admin continua (esperado 1)' t, count(*) from public.membros where papel='admin';
