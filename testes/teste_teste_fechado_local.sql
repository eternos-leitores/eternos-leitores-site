-- Eternos Leitores · teste da migração 0039 (teste fechado em produção e devolução pendente) · LOCAL.
-- Rode depois da cadeia até a 0038 e da 0039. Esperado: as linhas "(esperado …)" e exatamente 4 ERROR (reserva de
-- produção para conta não liberada; membro lendo assinatura_liberada; devolução pendente sem desistência iniciada;
-- remover quem tem devolução pendente).
\set ON_ERROR_STOP 0
\set M '00000000-0000-0000-0000-0000000000e1'
\set A '00000000-0000-0000-0000-0000000039a1'
\set B '00000000-0000-0000-0000-0000000039a2'
insert into public.segredos_worker (chave, valor) values ('mp', repeat('m', 40)) on conflict (chave) do nothing;
insert into auth.users (id, email) values (:'A', 'a0039@exemplo.com'), (:'B', 'b0039@exemplo.com') on conflict (id) do nothing;
update public.membros set nome = 'Teste 0039', origem = 'indicacao', boas_vindas_em = now(), conta_teste = false
 where id in (:'A', :'B');
update public.config set valor = 'nao' where chave = 'assinaturas_abertas';
delete from public.assinatura_liberada where membro_id in (:'A', :'B');

-- Teste fechado
set role authenticated; select set_config('request.jwt.claim.sub', :'A', false);
select 'A não liberada (esperado f)' t, public.minha_assinatura_aberta();
reset role;
insert into public.assinaturas_mp (membro_id, ambiente, lote, valor) values (:'A', 'producao', 1, 9.90);   -- ERROR 1
insert into public.assinatura_liberada (membro_id) values (:'B');
set role authenticated; select set_config('request.jwt.claim.sub', :'B', false);
select 'B liberada (esperado t)' t, public.minha_assinatura_aberta();
select count(*) from public.assinatura_liberada;                                                           -- ERROR 2
reset role;
insert into public.assinaturas_mp (membro_id, ambiente, lote, valor, status, preapproval_id, pago_ate)
values (:'B', 'producao', 1, 9.90, 'ativa', 'preB0039', current_date + 30);
select 'B reservou em produção (esperado 1)' t, count(*) from public.assinaturas_mp where membro_id = :'B';
update public.config set valor = 'sim' where chave = 'assinaturas_abertas';
set role authenticated; select set_config('request.jwt.claim.sub', :'A', false);
select 'aberto ao público: A pode (esperado t)' t, public.minha_assinatura_aberta();
reset role;
update public.config set valor = 'nao' where chave = 'assinaturas_abertas';

-- Devolução pendente (B)
insert into public.pagamentos_mp (payment_id, assinatura_id, status, valor, pago_em)
select '39001', id, 'approved', 9.90, now() from public.assinaturas_mp where preapproval_id = 'preB0039';
insert into public.selos (membro_id, valido_ate, fundador) values (:'B', current_date + 33, true)
on conflict (membro_id) do update set valido_ate = excluded.valido_ate, fundador = true;
select set_config('t.b', (select id::text from public.assinaturas_mp where preapproval_id = 'preB0039'), false);
set role anon;
select public.desistencia_pendente(repeat('m', 40), current_setting('t.b')::bigint);                       -- ERROR 3
reset role;
set role authenticated; select set_config('request.jwt.claim.sub', :'B', false);
select 'B inicia (esperado 39001)' t, payment_id from public.iniciar_desistencia();
reset role;
set role anon;
select public.desistencia_pendente(repeat('m', 40), current_setting('t.b')::bigint);
reset role;
select 'B pendente, sem selo, sem fundador (esperado devolucao_pendente:f:f)' t,
  (select status from public.assinaturas_mp where preapproval_id = 'preB0039') || ':' || public.selo_valido(:'B') || ':' ||
  (select fundador from public.selos where membro_id = :'B');
select 'aviso de devolução pendente (esperado 1)' t, count(*) from public.avisos_admin where membro_id = :'B' and evento = 'devolucao_pendente';
set role authenticated; select set_config('request.jwt.claim.sub', :'B', false);
select 'B não desiste de novo (esperado f)' t, disponivel from public.minha_desistencia();
select set_config('request.jwt.claim.sub', :'M', false);
select public.remover_inscrito(:'B', 'sem_uso', false);                                                    -- ERROR 4
reset role;
set role anon;
select 'Cron acha a pendente (esperado 39001)' t, payment_id from public.devolucoes_pendentes(repeat('m', 40));
select public.atualizar_assinatura_mp(repeat('m', 40), 'preB0039', 'authorized', null, null);
select public.registrar_pagamento_mp(repeat('m', 40), 'preB0039', '39001', 'approved', 9.90, now(), current_date + 30);
reset role;
select 'aviso e conferência não mudam a pendente (esperado devolucao_pendente:f)' t,
  (select status from public.assinaturas_mp where preapproval_id = 'preB0039') || ':' || public.selo_valido(:'B');
set role anon;
select public.registrar_pagamento_mp(repeat('m', 40), 'preB0039', '39001', 'refunded', 9.90, now(), null);
reset role;
select 'devolução feita conclui (esperado devolvida)' t, status from public.assinaturas_mp where preapproval_id = 'preB0039';
select 'aviso de desistência (esperado 1)' t, count(*) from public.avisos_admin where membro_id = :'B' and evento = 'desistencia';

-- Limpeza
delete from auth.users where id in (:'A', :'B');
