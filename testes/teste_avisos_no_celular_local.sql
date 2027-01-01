-- Eternos Leitores · teste da migração 0033 (avisos no celular e lembrete da véspera) · Postgres LOCAL descartável.
-- Rode depois da cadeia até a 0032 (com a 0029) e da 0033. Esperado: as linhas "(esperado …)" e exatamente 4 ERROR
-- (membro comum criando aviso; segredo errado; endereço que não é https; anon ativando avisos).
\set ON_ERROR_STOP 0
\set B '00000000-0000-0000-0000-00000000000b'
\set C '00000000-0000-0000-0000-00000000000c'
\set M '00000000-0000-0000-0000-0000000000e1'
insert into public.segredos_worker (chave, valor) values ('push', repeat('p', 40)) on conflict (chave) do nothing;

-- B ativa dois aparelhos, C ativa um; o mesmo aparelho ativado de novo não duplica
set role authenticated; select set_config('request.jwt.claim.sub', :'B', false);
select public.ativar_avisos('https://push.exemplo/b1', repeat('A', 87), repeat('a', 22));
select public.ativar_avisos('https://push.exemplo/b2', repeat('A', 87), repeat('a', 22));
select public.ativar_avisos('https://push.exemplo/b1', repeat('B', 87), repeat('b', 22));
select public.ativar_avisos('http://push.exemplo/x', repeat('A', 87), repeat('a', 22));                    -- ERROR 3
select 'B não lê a tabela (esperado f)' t, has_table_privilege('public.assinaturas_push', 'select');
select public.registrar_aviso('Teste', 'Texto');                                                          -- ERROR 1
reset role;
set role authenticated; select set_config('request.jwt.claim.sub', :'C', false);
select public.ativar_avisos('https://push.exemplo/c1', repeat('A', 87), repeat('a', 22));
reset role;
set role anon; select set_config('request.jwt.claim.sub', '', false);
select public.ativar_avisos('https://push.exemplo/anon', repeat('A', 87), repeat('a', 22));               -- ERROR 4
reset role;
select 'aparelhos guardados (esperado 3)' t, count(*) from public.assinaturas_push;

-- Admin cria o aviso; o Worker manda em lotes de 2
set role authenticated; select set_config('request.jwt.claim.sub', :'M', false);
select 'aparelhos no painel (esperado 3)' t, public.contar_aparelhos();
select set_config('t.aviso', (select aviso_id::text from public.registrar_aviso('Encontro de janeiro', 'O Capote em 24/01.', '/calendario.html')), false);
reset role;
set role anon;
select * from public.lote_de_aparelhos('errado', current_setting('t.aviso')::bigint);                     -- ERROR 2
select 'primeiro lote (esperado 2)' t, count(*) from public.lote_de_aparelhos(repeat('p', 40), current_setting('t.aviso')::bigint, 2);
select public.lote_enviado(repeat('p', 40), current_setting('t.aviso')::bigint,
  (select max(id) from (select id from public.lote_de_aparelhos(repeat('p', 40), current_setting('t.aviso')::bigint, 2)) x),
  array['https://push.exemplo/b2']);
select 'segundo lote (esperado 1)' t, count(*) from public.lote_de_aparelhos(repeat('p', 40), current_setting('t.aviso')::bigint, 2);
select public.lote_enviado(repeat('p', 40), current_setting('t.aviso')::bigint, 999999, '{}', true);
select 'aviso concluído não volta (esperado 0)' t, count(*) from public.aviso_para_envio(repeat('p', 40), current_setting('t.aviso')::bigint);
reset role;
select 'aparelho que sumiu foi apagado (esperado 2)' t, count(*) from public.assinaturas_push;

-- Lembrete da véspera: encontro mensal publicado amanhã às 20h de Brasília
insert into public.encontros (inicio, titulo, tipo, publicado)
values ((((now() at time zone 'America/Sao_Paulo')::date + 1) + time '20:00') at time zone 'America/Sao_Paulo',
        'Encontro 0033', 'mensal_aberto', true);
set role anon;
select 'texto do lembrete (esperado Amanhã tem encontro do clube às 20h. Até lá!)' t, texto
  from public.lembretes_pendentes(repeat('p', 40)) where texto like '%20h.%';
select public.lembretes_pendentes(repeat('p', 40));
reset role;
select 'chamar de novo não duplica (esperado 1)' t, count(*) from public.avisos_push a join public.encontros e on e.id = a.encontro_id where e.titulo = 'Encontro 0033';
select 'encontro extra não tem lembrete (esperado 0)' t, count(*) from public.avisos_push a join public.encontros e on e.id = a.encontro_id where e.tipo = 'extra_pagantes';

-- Excluir a conta apaga os aparelhos (on delete cascade)
select 'C tem 1 aparelho (esperado 1)' t, count(*) from public.assinaturas_push where membro_id = :'C';
delete from public.avisos_push;
delete from public.encontros where titulo = 'Encontro 0033';
delete from public.assinaturas_push;
delete from public.segredos_worker where chave = 'push';
