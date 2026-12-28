-- Eternos Leitores · teste da migração 0008 (administradores master) · Postgres LOCAL descartável, nunca o real.
-- Rode depois de teste_inscricao_local.sql, mock_auth_confirmacao.sql e 0008. Usa e-mails de exemplo, não a semente real.
-- Resultado esperado: cada linha "(esperado …)" com o valor indicado e exatamente 6 ERROR, todos de propósito:
--   anon lendo admins_master, membro comum chamando definir_papel, master mudando o próprio papel,
--   master tirando admin de outro master, papel inválido, admin inserindo em admins_master pela API.

\set ON_ERROR_STOP 0
insert into public.admins_master (email) values ('m1@exemplo.com'), ('m2@exemplo.com');

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'm1@exemplo.com');
select 'm1 sem confirmar (esperado membro)' t, papel from public.membros where email = 'm1@exemplo.com';
update auth.users set email_confirmed_at = now() where email = 'm1@exemplo.com';
select 'm1 confirmado (esperado admin)' t, papel from public.membros where email = 'm1@exemplo.com';
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000e2', 'M2@Exemplo.com', now());
select 'm2 com maiúsculas, confirmado (esperado admin)' t, papel from public.membros where email = 'm2@exemplo.com';
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000e3', 'e@exemplo.com', now());
select 'e comum confirmado (esperado membro)' t, papel from public.membros where email = 'e@exemplo.com';

\echo '--- ANON'
set role anon; select set_config('request.jwt.claim.sub','',false);
select count(*) from public.admins_master;
reset role;

\echo '--- E (membro comum)'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e3',false);
select 'e lê admins_master (esperado 0)' t, count(*) from public.admins_master;
select public.definir_papel('00000000-0000-0000-0000-0000000000e3', 'admin');
reset role;

\echo '--- M1 (master)'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
select 'm1 lê admins_master (esperado 2)' t, count(*) from public.admins_master;
select public.definir_papel('00000000-0000-0000-0000-0000000000e3', 'admin');
select 'e virou admin (esperado admin)' t, papel from public.membros where email = 'e@exemplo.com';
select public.definir_papel('00000000-0000-0000-0000-0000000000e1', 'membro');
select public.definir_papel('00000000-0000-0000-0000-0000000000e2', 'membro');
select public.definir_papel('00000000-0000-0000-0000-0000000000e3', 'dono');
select public.definir_papel('00000000-0000-0000-0000-0000000000e3', 'membro');
select 'e voltou a membro (esperado membro)' t, papel from public.membros where email = 'e@exemplo.com';
insert into public.admins_master (email) values ('intruso@exemplo.com');
reset role;
select 'masters continuam admin (esperado 2)' t, count(*) from public.membros
  where papel = 'admin' and email in (select email from public.admins_master);
