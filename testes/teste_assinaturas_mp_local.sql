-- Eternos Leitores · teste da migração 0035 (assinatura pelo site com o Mercado Pago, selo automático) · Postgres LOCAL.
-- Rode depois da cadeia até a 0034 e da 0035. Esperado: as linhas "(esperado …)" e exatamente 7 ERROR (segredo
-- errado; dois envios do cartão ao mesmo tempo; outra pessoa enviando cartão na reserva de B; referência que não
-- confere; valor menor que o da assinatura; pessoa lendo a tabela de assinaturas; assinar de novo com assinatura ativa).
\set ON_ERROR_STOP 0
\set B '00000000-0000-0000-0000-00000000000b'
\set C '00000000-0000-0000-0000-00000000000c'
\set D '00000000-0000-0000-0000-00000000000d'
\set M '00000000-0000-0000-0000-0000000000e1'
insert into public.segredos_worker (chave, valor) values ('mp', repeat('m', 40)) on conflict (chave) do nothing;
update public.membros set nome = coalesce(nome, 'Leitor teste'), origem = coalesce(origem, 'indicacao'),
       boas_vindas_em = coalesce(boas_vindas_em, now()) where id in (:'B', :'C');
select 'termo na versão 9 (esperado 9,9)' t, string_agg(valor, ',' order by chave) from public.config
  where chave in ('versao_termos', 'versao_consentimento');
select set_config('t.vagas', (select ocupadas::text from public.vagas_publicas()), false);
select 'links antigos apagados (esperado 0:t)' t, (select count(*) from public.config where chave like 'link_assinatura%' and valor <> '')
  || ':' || ((select link from public.vagas_publicas()) is null);

-- B reserva: lote 1, R$ 9,90, produção; a reserva já conta nas vagas públicas
set role authenticated; select set_config('request.jwt.claim.sub', :'B', false);
select 'reserva de B (esperado 1:9.90:producao)' t, lote || ':' || valor || ':' || ambiente from public.reservar_assinatura();
reset role;
select 'reserva conta nas vagas (esperado 1)' t, (select ocupadas from public.vagas_publicas()) - current_setting('t.vagas')::int;
select set_config('t.b', (select max(id)::text from public.assinaturas_mp where membro_id = :'B'), false);

-- Abrir a /assinar de novo devolve a mesma reserva; o cartão não vai duas vezes ao mesmo tempo
set role authenticated; select set_config('request.jwt.claim.sub', :'B', false);
select 'mesma reserva ao reabrir (esperado t)' t, assinatura_id = current_setting('t.b')::bigint from public.reservar_assinatura();
select 'primeiro envio do cartão (esperado 9.90:producao:1)' t, valor || ':' || ambiente || ':' || tentativa
  from public.iniciar_pagamento(current_setting('t.b')::bigint);
select * from public.iniciar_pagamento(current_setting('t.b')::bigint);                                    -- ERROR 2
reset role;
set role anon; select public.pagamento_recusado(repeat('m', 40), current_setting('t.b')::bigint); reset role;
set role authenticated; select set_config('request.jwt.claim.sub', :'B', false);
select 'cartão recusado, nova tentativa (esperado 2)' t, tentativa from public.iniciar_pagamento(current_setting('t.b')::bigint);
reset role;
set role authenticated; select set_config('request.jwt.claim.sub', :'C', false);
select * from public.iniciar_pagamento(current_setting('t.b')::bigint);                                    -- ERROR 3
reset role;

-- O Worker vincula, o MP aprova o primeiro pagamento: selo e fundador sozinhos
set role anon;
select public.vincular_preapproval(repeat('m', 40), current_setting('t.b')::bigint, 'preB0001');
select public.vincular_preapproval('errado', current_setting('t.b')::bigint, 'preB0002');                  -- ERROR 1
select public.atualizar_assinatura_mp(repeat('m', 40), 'preB0001', 'authorized', current_date + 30, 'el-999999');   -- ERROR 4
select public.registrar_pagamento_mp(repeat('m', 40), 'preB0001', '555001', 'approved', 1.00, now(), current_date + 30); -- ERROR 5
select public.registrar_pagamento_mp(repeat('m', 40), 'preB0001', '555001', 'approved', 9.90, now(), current_date + 30);
reset role;
select 'B com selo até a próxima cobrança + 3 e fundador (esperado t:t)' t,
  (valido_ate = current_date + 33) || ':' || fundador from public.selos where membro_id = :'B';
select 'vaga continua contada uma vez só (esperado 1)' t, (select ocupadas from public.vagas_publicas()) - current_setting('t.vagas')::int;

-- B não lê a tabela e não assina duas vezes
set role authenticated; select set_config('request.jwt.claim.sub', :'B', false);
select count(*) from public.assinaturas_mp;                                                                 -- ERROR 6
select 'B vê a própria assinatura (esperado ativa:t)' t, status || ':' || selo_ativo from public.minha_assinatura();
select 'Perfil acha a assinatura de B para trocar cartão (esperado preB0001:producao)' t, preapproval_id || ':' || ambiente
  from public.minha_preapproval();
select * from public.reservar_assinatura();                                                                 -- ERROR 7
reset role;

-- Cancelou sem devolução: selo até o fim do período pago (sem os 3 dias)
set role anon;
select public.atualizar_assinatura_mp(repeat('m', 40), 'preB0001', 'cancelled', null, 'el-' || current_setting('t.b'));
reset role;
select 'cancelada: selo até o fim do pago (esperado t)' t, valido_ate = current_date + 30 from public.selos where membro_id = :'B';
-- Devolução: tira na hora
set role anon;
select public.registrar_pagamento_mp(repeat('m', 40), 'preB0001', '555001', 'refunded', 9.90, now(), null);
select 'pagamento leva à assinatura (esperado preB0001)' t, public.preapproval_do_pagamento(repeat('m', 40), '555001');
reset role;
select 'devolvida: selo vencido (esperado f)' t, public.selo_valido(:'B');

-- Conta de teste: ambiente de teste e nunca fundadora
update public.membros set conta_teste = true where id = :'C';
set role authenticated; select set_config('request.jwt.claim.sub', :'C', false);
select 'reserva de C (esperado teste)' t, ambiente from public.reservar_assinatura();
reset role;
select set_config('t.c', (select max(id)::text from public.assinaturas_mp where membro_id = :'C'), false);
set role anon;
select public.vincular_preapproval(repeat('m', 40), current_setting('t.c')::bigint, 'preC0001');
select public.registrar_pagamento_mp(repeat('m', 40), 'preC0001', '555002', 'approved', 9.90, now(), current_date + 30);
reset role;
set role authenticated; select set_config('request.jwt.claim.sub', :'C', false);
select 'C não acha a assinatura de B (esperado preC0001)' t, preapproval_id from public.minha_preapproval();
reset role;
select 'C tem selo e não é fundadora (esperado t:f)' t, public.selo_valido(:'C') || ':' || fundador from public.selos where membro_id = :'C';

-- Admin vê a coluna do painel
set role authenticated; select set_config('request.jwt.claim.sub', :'M', false);
select 'painel vê as assinaturas (esperado 2)' t, count(*) from public.assinaturas_admin() where membro_id in (:'B', :'C');
reset role;

-- Limpeza
delete from public.assinaturas_mp where membro_id in (:'B', :'C');
delete from public.selos where membro_id in (:'B', :'C');
update public.membros set conta_teste = false, boas_vindas_em = null, nome = null, origem = null where id in (:'B', :'C');
delete from public.segredos_worker where chave = 'mp';
