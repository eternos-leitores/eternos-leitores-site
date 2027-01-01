-- Eternos Leitores · teste da migração 0034 (conta de teste, acessos ao Acervo, avisos de serviços conhecidos)
-- Postgres LOCAL descartável. Rode depois da cadeia até a 0033 e da 0034. Esperado: as linhas "(esperado …)" e
-- exatamente 5 ERROR (membro marcando conta de teste; membro mudando a própria marca; Acervo sem selo; 21º material
-- do dia; aviso de endereço desconhecido).
\set ON_ERROR_STOP 0
\set B '00000000-0000-0000-0000-00000000000b'
\set C '00000000-0000-0000-0000-00000000000c'
\set D '00000000-0000-0000-0000-00000000000d'
\set M '00000000-0000-0000-0000-0000000000e1'
select set_config('t.vagas', (select ocupadas::text from public.vagas_publicas()), false);
select set_config('t.inscritos', (select coalesce(sum(total), 0)::text from public.inscritos_por_origem), false);

-- Admin marca C como teste e libera o selo de C e de D
set role authenticated; select set_config('request.jwt.claim.sub', :'M', false);
select public.definir_conta_teste(:'C', true);
select public.liberar_selo(:'C'); select public.liberar_selo(:'D');
select 'contador ignora a conta de teste (esperado 1 a mais, só D)' t,
  (select fundadores from public.fundadores_resumo()) - current_setting('t.vagas')::int;
reset role;
select 'C não é fundadora e saiu do ranking (esperado f:f)' t, s.fundador || ':' || m.aparece_ranking
  from public.selos s join public.membros m on m.id = s.membro_id where m.id = :'C';
select 'vagas públicas só contam D (esperado 1)' t, (select ocupadas from public.vagas_publicas()) - current_setting('t.vagas')::int;
select 'inscritos por origem sem a conta de teste (esperado -1)' t,
  (select sum(total) from public.inscritos_por_origem) - current_setting('t.inscritos')::int;

-- Membro comum não marca nem se desmarca
set role authenticated; select set_config('request.jwt.claim.sub', :'C', false);
select public.definir_conta_teste(:'C', false);                                                  -- ERROR 1
update public.membros set conta_teste = false where id = :'C';                                   -- ERROR 2
reset role;

-- Acervo: registro e limite de 20 por dia
insert into public.acervo_itens (tipo, titulo, drive_file_id, mime, publicado, conferido_autorizacao)
values ('gravacao', 'Encontro de teste 0034', 'ABCDEFGHIJ0034', 'video/mp4', true, true);
select set_config('t.item', (select max(id)::text from public.acervo_itens where titulo = 'Encontro de teste 0034'), false);
set role authenticated; select set_config('request.jwt.claim.sub', :'B', false);
select public.registrar_acesso_acervo(current_setting('t.item')::bigint);                        -- ERROR 3 (sem selo)
reset role;
set role authenticated; select set_config('request.jwt.claim.sub', :'D', false);
select 'D abre 20 vezes (esperado 20)' t, count(public.registrar_acesso_acervo(current_setting('t.item')::bigint))
  from generate_series(1, 20);
select public.registrar_acesso_acervo(current_setting('t.item')::bigint);                        -- ERROR 4 (limite_acervo)
select 'D não lê os acessos (esperado f)' t, has_table_privilege('public.acessos_acervo', 'select');
reset role;
set role authenticated; select set_config('request.jwt.claim.sub', :'M', false);
select 'admin vê os acessos (esperado 20)' t, count(*) from public.acessos_acervo_admin() where material = 'Encontro de teste 0034';
select 'admin não tem limite (esperado 1)' t, count(public.registrar_acesso_acervo(current_setting('t.item')::bigint));
reset role;

-- Avisos: só serviços conhecidos
set role authenticated; select set_config('request.jwt.claim.sub', :'D', false);
select public.ativar_avisos('https://fcm.googleapis.com/fcm/send/teste0034', repeat('A', 87), repeat('a', 22));
select public.ativar_avisos('https://site-qualquer.exemplo/recebe', repeat('A', 87), repeat('a', 22));  -- ERROR 5
reset role;
select 'aparelho do Google aceito (esperado 1)' t, count(*) from public.assinaturas_push where endpoint like 'https://fcm.googleapis.com/%';

-- Limpeza
delete from public.assinaturas_push where membro_id = :'D';
delete from public.acervo_itens where titulo = 'Encontro de teste 0034';
delete from public.selos where membro_id in (:'C', :'D');
update public.membros set conta_teste = false, aparece_ranking = true where id = :'C';
