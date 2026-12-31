-- Eternos Leitores · teste da migração 0029 (buscas guardadas, 50 por pessoa, teto do Google) · Postgres LOCAL.
-- Rode depois da cadeia até a 0028 (sem a 0025) e da 0029. Esperado: as linhas "(esperado …)" e exatamente 6 ERROR:
-- D sem selo lendo busca guardada; D gravando busca sem o segredo; D gastando o teto sem o segredo; D lendo a tabela
-- de segredos; resposta vazia; visitante sem login lendo busca guardada.
\set ON_ERROR_STOP 0
\set D '00000000-0000-0000-0000-00000000000d'
\set S 'segredo-de-teste-com-mais-de-32-caracteres-0029'
insert into public.segredos_worker (chave, valor) values ('buscas', :'S') on conflict (chave) do update set valor = excluded.valor;
select 'chave do ISBN (esperado isbn:9788535914849)' t, public.chave_busca('isbn', '978-85-359-1484-9');
select 'chave da capa (esperado capa:dom casmurro|machado de assis)' t, public.chave_busca('capa', '  Dom   Casmurro ', 'Machado de ASSIS');

set role authenticated; select set_config('request.jwt.claim.sub', :'D', false);
select public.pegar_busca_guardada('isbn:9788535914849');                                -- ERROR 1 (sem selo)
reset role;
insert into public.selos (membro_id, valido_ate) values (:'D', current_date + 30)
  on conflict (membro_id) do update set valido_ate = excluded.valido_ate;

set role authenticated; select set_config('request.jwt.claim.sub', :'D', false);
select 'nada guardado ainda (esperado t)' t, public.pegar_busca_guardada('isbn:9788535914849') is null;
select public.guardar_busca('errado', 'isbn:9788535914849', '[{"titulo":"X"}]');          -- ERROR 2
select public.usar_cota_google('errado');                                                -- ERROR 3
select * from public.segredos_worker;                                                    -- ERROR 4
select public.guardar_busca(:'S', 'isbn:9788535914849', '[]');                            -- ERROR 5
select public.guardar_busca(:'S', 'isbn:9788535914849', '[{"titulo":"Dom Casmurro","paginas":256}]');
select 'busca guardada volta (esperado Dom Casmurro)' t, public.pegar_busca_guardada('isbn:9788535914849')->0->>'titulo';
select 'pessoa: 50 liberadas (esperado 50)' t, count(*) filter (where ok) from (select public.usar_busca_capa() ok from generate_series(1, 50)) x;
select 'pessoa: 51ª barrada (esperado f)' t, public.usar_busca_capa();
select 'teto: 800 liberadas (esperado 800)' t, count(*) filter (where ok) from (select public.usar_cota_google(:'S') ok from generate_series(1, 800)) x;
select 'teto: 801ª barrada (esperado f)' t, public.usar_cota_google(:'S');
reset role;

update public.buscas_guardadas set criado_em = now() - interval '91 days';
set role authenticated; select set_config('request.jwt.claim.sub', :'D', false);
select 'busca velha não volta (esperado t)' t, public.pegar_busca_guardada('isbn:9788535914849') is null;
reset role;

set role anon;
select public.pegar_busca_guardada('isbn:9788535914849');                                -- ERROR 6
reset role;

delete from public.buscas_guardadas; delete from public.cota_google; delete from public.buscas_capa;
delete from public.segredos_worker; delete from public.selos where membro_id = :'D';
