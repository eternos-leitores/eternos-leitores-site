-- Eternos Leitores · teste da migração 0018 · Postgres LOCAL descartável. Rode depois de teste_destaques_local.sql e de 0018.
-- Resultado esperado: cada linha "(esperado …)" com o valor indicado e exatamente 3 ERROR, de propósito:
--   cinco fotos; caminho fora da pasta destaque; foto vazia na lista.
\set ON_ERROR_STOP 0
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
with u as (update public.destaque_inicio set fotos = array['destaque/a.webp','destaque/b.webp','destaque/c.webp'] returning 1)
  select 'master grava três fotos (esperado 1)' t, count(*) from u;
update public.destaque_inicio set fotos = array['destaque/1.webp','destaque/2.webp','destaque/3.webp','destaque/4.webp','destaque/5.webp'];
update public.destaque_inicio set fotos = array['fotos-perfil/x.webp'];
update public.destaque_inicio set fotos = array['destaque/a.webp', null];
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
with u as (update public.destaque_inicio set fotos = '{}' returning 1) select 'membro muda as fotos (esperado 0)' t, count(*) from u;
reset role;
set role anon; select set_config('request.jwt.claim.sub','',false);
select 'visitante lê as três fotos em ordem (esperado destaque/c.webp)' t, fotos[cardinality(fotos)] from public.destaque_inicio;
reset role;
