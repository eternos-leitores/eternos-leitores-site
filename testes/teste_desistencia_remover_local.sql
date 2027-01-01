-- Eternos Leitores · teste da migração 0038 (desistência em 7 dias, remover inscrito, conferência automática) · LOCAL.
-- Rode depois da cadeia até a 0037 e da 0038. Esperado: as linhas "(esperado …)" e exatamente 7 ERROR (dois pedidos de
-- desistência ao mesmo tempo; desistir de novo numa segunda assinatura; cadastro com e-mail bloqueado; admin removendo a
-- própria conta; remover quem tem assinatura em andamento; membro comum removendo alguém; membro lendo as remoções).
\set ON_ERROR_STOP 0
\set M '00000000-0000-0000-0000-0000000000e1'
\set X '00000000-0000-0000-0000-0000000038a1'
\set Y '00000000-0000-0000-0000-0000000038a2'
\set Z '00000000-0000-0000-0000-0000000038a3'
\set W '00000000-0000-0000-0000-0000000038a5'
insert into public.segredos_worker (chave, valor) values ('mp', repeat('m', 40)) on conflict (chave) do nothing;
delete from public.emails_bloqueados where email_hash = public.hash_email('z0038@exemplo.com');
insert into auth.users (id, email) values (:'X', 'x0038@exemplo.com'), (:'Y', 'y0038@exemplo.com'), (:'Z', 'z0038@exemplo.com'),
  (:'W', 'w0038@exemplo.com')
on conflict (id) do nothing;
update public.membros set nome = 'Teste 0038', origem = 'indicacao', boas_vindas_em = now() where id in (:'X', :'Y', :'Z', :'W');
select 'termo na versão 10 (esperado 10,10)' t, string_agg(valor, ',' order by chave) from public.config
  where chave in ('versao_termos', 'versao_consentimento');

-- Desistência: X pagou hoje; Y pagou há 8 dias
insert into public.assinaturas_mp (membro_id, ambiente, lote, valor, status, preapproval_id, pago_ate)
values (:'X', 'producao', 1, 9.90, 'ativa', 'preX0038', current_date + 30),
       (:'Y', 'producao', 1, 9.90, 'ativa', 'preY0038', current_date + 22);
insert into public.pagamentos_mp (payment_id, assinatura_id, status, valor, pago_em)
select '38001', id, 'approved', 9.90, now() from public.assinaturas_mp where preapproval_id = 'preX0038';
insert into public.pagamentos_mp (payment_id, assinatura_id, status, valor, pago_em)
select '38002', id, 'approved', 9.90, now() - interval '8 days' from public.assinaturas_mp where preapproval_id = 'preY0038';
insert into public.selos (membro_id, valido_ate, fundador) values (:'X', current_date + 33, true)
on conflict (membro_id) do update set valido_ate = excluded.valido_ate, fundador = true;
set role authenticated; select set_config('request.jwt.claim.sub', :'Y', false);
select 'Y fora do prazo (esperado f)' t, disponivel from public.minha_desistencia();
select set_config('request.jwt.claim.sub', :'X', false);
select 'X pode desistir (esperado t:9.90)' t, disponivel || ':' || valor from public.minha_desistencia();
select 'X inicia (esperado 38001)' t, payment_id from public.iniciar_desistencia();
select * from public.iniciar_desistencia();                                                                 -- ERROR 1
reset role;
select set_config('t.x', (select id::text from public.assinaturas_mp where preapproval_id = 'preX0038'), false);
set role anon;
select public.concluir_desistencia(repeat('m', 40), current_setting('t.x')::bigint);
-- avisos e conferências depois da devolução não mudam nada
select public.registrar_pagamento_mp(repeat('m', 40), 'preX0038', '38001', 'approved', 9.90, now(), current_date + 30);
select public.atualizar_assinatura_mp(repeat('m', 40), 'preX0038', 'cancelled', null, null);
reset role;
select 'X devolvida, sem selo, sem fundador (esperado devolvida:f:f)' t,
  (select status from public.assinaturas_mp where preapproval_id = 'preX0038') || ':' || public.selo_valido(:'X') || ':' ||
  (select fundador from public.selos where membro_id = :'X');
select 'aviso de desistência (esperado 1)' t, count(*) from public.avisos_admin where membro_id = :'X' and evento = 'desistencia';
-- Segunda assinatura de X: não pode desistir de novo
insert into public.assinaturas_mp (membro_id, ambiente, lote, valor, status, preapproval_id, pago_ate)
values (:'X', 'producao', 2, 19.90, 'ativa', 'preX0039', current_date + 30);
insert into public.pagamentos_mp (payment_id, assinatura_id, status, valor, pago_em)
select '38003', id, 'approved', 19.90, now() from public.assinaturas_mp where preapproval_id = 'preX0039';
set role authenticated; select set_config('request.jwt.claim.sub', :'X', false);
select 'X não desiste duas vezes (esperado f)' t, disponivel from public.minha_desistencia();
select * from public.iniciar_desistencia();                                                                 -- ERROR 2
reset role;

-- Quem cancelou antes de pedir a devolução ainda pode desistir nos 7 dias; com devolução registrada, não
insert into public.assinaturas_mp (membro_id, ambiente, lote, valor, status, preapproval_id, pago_ate)
values (:'W', 'producao', 1, 9.90, 'cancelada', 'preW0038', current_date + 30);
insert into public.pagamentos_mp (payment_id, assinatura_id, status, valor, pago_em)
select '38005', id, 'approved', 9.90, now() - interval '1 day' from public.assinaturas_mp where preapproval_id = 'preW0038';
set role authenticated; select set_config('request.jwt.claim.sub', :'W', false);
select 'W cancelou e pode desistir (esperado true)' t, disponivel from public.minha_desistencia();
reset role;
update public.pagamentos_mp set status = 'refunded' where payment_id = '38005';
set role authenticated; select set_config('request.jwt.claim.sub', :'W', false);
select 'W já devolvido (esperado false)' t, disponivel from public.minha_desistencia();
reset role;

-- Remover inscrito
set role authenticated; select set_config('request.jwt.claim.sub', :'M', false);
select public.remover_inscrito(:'Z', 'comportamento', true);
reset role;
select 'Z removido e registrado (esperado 0:t)' t, (select count(*) from public.membros where id = :'Z') || ':' ||
  exists (select 1 from public.emails_bloqueados where email_hash = public.hash_email('z0038@exemplo.com'));
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000038a4', 'Z0038@Exemplo.com');     -- ERROR 3
set role authenticated; select set_config('request.jwt.claim.sub', :'M', false);
select public.remover_inscrito(:'M', 'outro', false);                                                      -- ERROR 4
select public.remover_inscrito(:'X', 'sem_uso', false);                                                    -- ERROR 5
select set_config('request.jwt.claim.sub', :'Y', false);
select public.remover_inscrito(:'X', 'sem_uso', false);                                                    -- ERROR 6
select count(*) from public.remocoes_membros;                                                               -- ERROR 7
reset role;

-- Conferência automática: pendente recente entra uma vez; o Perfil confere a própria
insert into public.assinaturas_mp (membro_id, ambiente, lote, valor, status, preapproval_id)
values (:'Y', 'teste', 1, 9.90, 'pendente', 'preY0039');
update public.assinaturas_mp set status = 'cancelada' where preapproval_id = 'preY0038';
set role anon;
select 'Cron pega a pendente (esperado 1)' t, count(*) from public.pendentes_para_conferir(repeat('m', 40)) where preapproval_id = 'preY0039';
select 'não repete em seguida (esperado 0)' t, count(*) from public.pendentes_para_conferir(repeat('m', 40)) where preapproval_id = 'preY0039';
reset role;
-- Aviso sem assinatura válida: dispara a mesma conferência, 1 vez por minuto no site inteiro
update public.conferencia_por_aviso set ultima = 'epoch';
update public.assinaturas_mp set conferido_em = now() - interval '2 minutes' where preapproval_id = 'preY0039';
set role anon;
select 'aviso dispara conferência (esperado 1)' t, count(*) from public.pendentes_para_conferir(repeat('m', 40), 'aviso') where preapproval_id = 'preY0039';
reset role;
update public.assinaturas_mp set conferido_em = null where preapproval_id = 'preY0039';
set role anon;
select 'segundo aviso no mesmo minuto não dispara (esperado 0)' t, count(*) from public.pendentes_para_conferir(repeat('m', 40), 'aviso');
reset role;
update public.assinaturas_mp set conferido_em = null where preapproval_id = 'preY0039';
set role authenticated; select set_config('request.jwt.claim.sub', :'Y', false);
select 'Perfil confere a própria (esperado preY0039)' t, preapproval_id from public.conferir_minha_assinatura();
select 'não repete no mesmo minuto (esperado 0)' t, count(*) from public.conferir_minha_assinatura();
reset role;

-- Limpeza
delete from auth.users where id in (:'X', :'Y', :'Z', :'W');
delete from public.emails_bloqueados where email_hash = public.hash_email('z0038@exemplo.com');
delete from public.remocoes_membros;
