-- Eternos Leitores · teste da migração 0030 (50 vagas, sem lista de espera) · Postgres LOCAL descartável.
-- Rode depois da cadeia até a 0028 (sem a 0025) e da 0030. Esperado: as linhas "(esperado …)" e exatamente 1 ERROR
-- (conta comum tentando entrar na lista de espera).
\set ON_ERROR_STOP 0
select 'limite de fundadores (esperado 50)' t, valor from public.config where chave = 'limite_fundadores';
select 'limite do lote 1 (esperado 10)' t, valor from public.config where chave = 'limite_lote1';
set role anon;
select 'vagas públicas: limite 50, lote 1 (esperado 50:1)' t, limite || ':' || lote from public.vagas_publicas();
reset role;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', false);
select public.entrar_lista_espera();                                                     -- ERROR 1
reset role;
