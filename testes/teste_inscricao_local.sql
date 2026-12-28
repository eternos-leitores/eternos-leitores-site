-- Eternos Leitores · teste da migração 0007 (lead curto e link do WhatsApp)
-- Rode num Postgres LOCAL descartável, nunca no projeto real, depois de teste_painel_local.sql e de 0007.
-- Resultado esperado: cada linha "(esperado N)" com a contagem N e exatamente 6 ERROR, todos de propósito:
--   anon lendo o link, anon lendo o resumo, D concluindo boas-vindas sem origem, D concluindo com nome de 1 letra,
--   D com origem fora da lista, admin gravando link que não é do WhatsApp.

\set ON_ERROR_STOP 0
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000d', 'd@exemplo.com', '{"full_name":"Leitora D"}');
update public.links_membros set valor = 'https://chat.whatsapp.com/AbCdEfGhIjKlMnOp12' where chave = 'whatsapp_grupo';

\echo '--- ANON'
set role anon; select set_config('request.jwt.claim.sub','',false);
select 'anon link' t, count(*) from public.links_membros;
select 'anon resumo' t, count(*) from public.inscritos_por_origem;
reset role;

\echo '--- D, ainda sem boas-vindas'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false);
select 'D vê o link antes das boas-vindas (esperado 0)' t, count(*) from public.links_membros;
update public.membros set boas_vindas_em = now() where id = auth.uid();
update public.membros set nome = 'L', origem = 'instagram', boas_vindas_em = now() where id = auth.uid();
update public.membros set origem = 'jornal' where id = auth.uid();
with u as (update public.membros set nome = 'Leitora D', origem = 'indicacao', origem_detalhe = 'Karoline',
                                    boas_vindas_em = now() where id = auth.uid() returning 1)
  select 'D conclui boas-vindas (esperado 1)' t, count(*) from u;
select 'D vê o link depois (esperado 1)' t, count(*) from public.links_membros where valor <> '';
with u as (update public.links_membros set valor = '' returning 1) select 'D update link (esperado 0)' t, count(*) from u;
select 'D vê só a si no resumo (esperado 1)' t, sum(total) from public.inscritos_por_origem;
reset role;

\echo '--- ADMIN'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000ad',false);
select 'admin resumo: indicação (esperado 1)' t, total from public.inscritos_por_origem where origem = 'indicacao';
select 'admin resumo: total igual a membros' t, (select sum(total) from public.inscritos_por_origem) = (select count(*) from public.membros) as igual;
update public.links_membros set valor = 'https://exemplo.com/grupo' where chave = 'whatsapp_grupo';
with u as (update public.links_membros set valor = 'https://chat.whatsapp.com/ZzYyXxWwVvUu98' where chave = 'whatsapp_grupo' returning 1)
  select 'admin troca o link (esperado 1)' t, count(*) from u;
reset role;
