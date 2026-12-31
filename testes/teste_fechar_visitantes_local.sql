-- Eternos Leitores · teste da migração 0026 (conteúdo só para quem entrou) · Postgres LOCAL descartável.
-- Rode depois da cadeia até a 0024 (sem a 0025) e da 0026. Esperado: as linhas "(esperado …)" e 7 ERROR.
\set ON_ERROR_STOP 0
set role anon;
select count(*) from public.livros;                 -- ERROR 1
select count(*) from public.encontros;              -- ERROR 2
select count(*) from public.calendario_leitura;     -- ERROR 3
select count(*) from public.posts;                  -- ERROR 4
select count(*) from public.incorporacoes;          -- ERROR 5
select count(*) from public.destaque_inicio;        -- ERROR 6
select * from public.medias_dos_livros();           -- ERROR 7
select 'anon vê no máximo 3 próximos livros (esperado t)' t, count(*) <= 3 from public.proximas_leituras_publicas();
select 'vagas continua pública (esperado t)' t, (select count(*) from public.vagas_publicas()) = 1;
select 'config continua legível (esperado t)' t, (select count(*) from public.config) > 0;
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select 'membro lê livros (esperado t)' t, (select count(*) from public.livros) >= 0;
select 'membro lê posts (esperado t)' t, (select count(*) from public.posts) >= 0;
select 'membro chama médias (esperado t)' t, (select count(*) from public.medias_dos_livros()) >= 0;
reset role;
select 'próximas leituras só publicadas e do mês atual em diante (esperado 0)' t, count(*)
  from public.proximas_leituras_publicas() p
 where p.mes_leitura < date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
