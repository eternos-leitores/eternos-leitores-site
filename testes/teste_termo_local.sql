-- Eternos Leitores · teste da migração 0014 (termo único) · Postgres LOCAL descartável.
-- Rode depois de teste_social_local.sql e de 0014.
-- Resultado esperado: cada linha "(esperado …)" com o valor indicado e exatamente 3 ERROR, de propósito:
--   visitante aceitando o termo; membro comum pedindo a situação das gravações; escolha vazia no perfil.
-- Também confere que quem recusou gravação na versão 1 continua sem autorizar depois de aceitar o termo novo.

\set ON_ERROR_STOP 0
select 'versão do termo (esperado 2)' t, valor from public.config where chave = 'versao_termos';
set role anon; select set_config('request.jwt.claim.sub','',false);
select public.aceitar_termo_unico();
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select public.aceitar_termo_unico();
select 'três aceites na versão 2 (esperado 3)' t, count(*) from public.consentimento_atual
  where membro_id = auth.uid() and aceito and versao_texto = '2';
select public.autorizar_gravacoes(false);
select 'termos aceito, gravação e transcrição retiradas (esperado t,f,f)' t,
  string_agg(aceito::text, ',' order by array_position(array['termos','gravacao','transcricao'], tipo))
  from public.consentimento_atual where membro_id = auth.uid();
select public.situacao_gravacoes();
select public.autorizar_gravacoes(null);
select 'histórico guarda tudo (esperado 5 linhas na versão 2)' t, count(*) from public.consentimentos
  where membro_id = auth.uid() and versao_texto = '2';
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
select 'master vê H como não autoriza (esperado f)' t, autoriza from public.situacao_gravacoes()
  where membro_id = '00000000-0000-0000-0000-0000000000a1';
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select public.autorizar_gravacoes(true);
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
select 'H autorizou de novo (esperado t)' t, autoriza from public.situacao_gravacoes()
  where membro_id = '00000000-0000-0000-0000-0000000000a1';
select 'J, sem nenhum aceite, aparece como não autoriza (esperado f)' t, autoriza from public.situacao_gravacoes()
  where membro_id = '00000000-0000-0000-0000-0000000000a3';
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a3',false);
insert into public.consentimentos (membro_id, tipo, aceito, versao_texto) values
  (auth.uid(), 'termos', true, '1'), (auth.uid(), 'gravacao', false, '1'), (auth.uid(), 'transcricao', true, '1');
select public.aceitar_termo_unico();
select 'J recusou gravação na versão 1 e aceitou o termo novo (esperado t,f,t)' t,
  string_agg(aceito::text, ',' order by array_position(array['termos','gravacao','transcricao'], tipo))
  from public.consentimento_atual where membro_id = auth.uid();
reset role;
