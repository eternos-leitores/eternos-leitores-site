-- Eternos Leitores · teste da migração 0023 (fundadores sem admin) · Postgres LOCAL descartável, nunca o real.
-- Rode depois da cadeia inteira até a 0022 (com teste_marca_selo_local.sql) e da 0023.
-- Resultado esperado: cada linha "(esperado …)" com o valor indicado e 0 ERROR.

\set ON_ERROR_STOP 0
delete from public.selos;
update public.config set valor = '2' where chave = 'limite_fundadores';
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
select public.liberar_selo('00000000-0000-0000-0000-0000000000e1');   -- o próprio master, para testar
select public.liberar_selo('00000000-0000-0000-0000-0000000000e2');   -- a outra master
select 'admins não ocupam vaga (esperado 0|2|0)' t, fundadores || '|' || limite || '|' || com_selo_ativo from public.fundadores_resumo();
select public.liberar_selo('00000000-0000-0000-0000-00000000000d');
select public.liberar_selo('00000000-0000-0000-0000-0000000000a1');
select public.liberar_selo('00000000-0000-0000-0000-0000000000a3');
select 'dois fundadores e um fora do lote (esperado 2|2|3)' t, fundadores || '|' || limite || '|' || com_selo_ativo from public.fundadores_resumo();
select 'admin sem etiqueta, terceiro membro fora (esperado e2:f,e1:f,a3:f)' t,
       string_agg(right(membro_id::text, 2) || ':' || case when fundador then 't' else 'f' end, ',' order by membro_id desc)
  from public.selos where membro_id in ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000e2','00000000-0000-0000-0000-0000000000a3');
select 'admin com selo tem acesso (esperado t)' t, public.tem_acesso_extras();
reset role;
delete from public.selos;
update public.config set valor = '30' where chave = 'limite_fundadores';
