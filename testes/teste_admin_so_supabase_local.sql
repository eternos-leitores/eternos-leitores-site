-- Eternos Leitores · teste da migração 0036 (admin só pelo SQL Editor) · Postgres LOCAL.
-- Rode depois da cadeia até a 0035 e da 0036. Esperado: as linhas "(esperado …)" e exatamente 3 ERROR (admin tentando
-- tornar alguém admin pelo site; admin tentando tirar admin de alguém pelo site; membro comum usando o botão de
-- conferir assinatura).
\set ON_ERROR_STOP 0
\set B '00000000-0000-0000-0000-00000000000b'
\set M '00000000-0000-0000-0000-0000000000e1'
set role authenticated; select set_config('request.jwt.claim.sub', :'M', false);
select public.definir_papel(:'B', 'admin');                                                                 -- ERROR 1
select public.definir_papel(:'M', 'membro');                                                                -- ERROR 2
reset role;
select 'B continua membro (esperado membro)' t, papel from public.membros where id = :'B';
select 'M continua admin (esperado admin)' t, papel from public.membros where id = :'M';
-- O SQL Editor (postgres) continua podendo mudar
update public.membros set papel = 'admin' where id = :'B';
select 'SQL Editor torna admin (esperado admin)' t, papel from public.membros where id = :'B';
update public.membros set papel = 'membro' where id = :'B';
select 'SQL Editor tira admin (esperado membro)' t, papel from public.membros where id = :'B';

-- Botão "Conferir no Mercado Pago": admin acha a assinatura do inscrito; membro comum não
insert into public.assinaturas_mp (membro_id, ambiente, lote, valor, status, preapproval_id)
values (:'B', 'teste', 1, 9.90, 'pendente', 'preT0036');
set role authenticated; select set_config('request.jwt.claim.sub', :'M', false);
select 'admin acha a assinatura (esperado preT0036:teste)' t, preapproval_id || ':' || ambiente from public.preapproval_do_membro(:'B');
select set_config('request.jwt.claim.sub', :'B', false);
select * from public.preapproval_do_membro(:'B');                                                           -- ERROR 3
reset role;
delete from public.assinaturas_mp where preapproval_id = 'preT0036';
