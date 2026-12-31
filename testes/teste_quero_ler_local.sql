-- Eternos Leitores · teste da migração 0031 ("Quero ler" na biblioteca pessoal) · Postgres LOCAL descartável.
-- Rode depois da cadeia até a 0030 (sem a 0025) e da 0031. Esperado: as linhas "(esperado …)" e exatamente 2 ERROR
-- (situação inventada; conta comum conferindo o segredo do Worker).
\set ON_ERROR_STOP 0
\set D '00000000-0000-0000-0000-00000000000d'
insert into public.selos (membro_id, valido_ate) values (:'D', current_date + 30)
  on conflict (membro_id) do update set valido_ate = excluded.valido_ate;
set role authenticated; select set_config('request.jwt.claim.sub', :'D', false);
select 'livro novo começa em quero_ler (esperado quero_ler)' t,
  (public.adicionar_livro_pessoal('Teste 0031', 'Autor', 100, 'https://exemplo.com/c.jpg', 'brasilapi')).situacao;
select 'página 0 mantém quero_ler (esperado quero_ler)' t,
  (public.registrar_leitura_pessoal((select id from public.livros_pessoais where titulo = 'Teste 0031'), 0)).situacao;
select 'página 0 não cria histórico (esperado 0)' t, count(*) from public.registros_pessoais;
select 'página 10 vira lendo (esperado lendo)' t,
  (public.registrar_leitura_pessoal((select id from public.livros_pessoais where titulo = 'Teste 0031'), 10)).situacao;
select 'voltar à página 0 continua lendo (esperado lendo)' t,
  (public.registrar_leitura_pessoal((select id from public.livros_pessoais where titulo = 'Teste 0031'), 0)).situacao;
select 'última página conclui (esperado concluido)' t,
  (public.registrar_leitura_pessoal((select id from public.livros_pessoais where titulo = 'Teste 0031'), 100)).situacao;
select public.registrar_leitura_pessoal((select id from public.livros_pessoais where titulo = 'Teste 0031'), 50, 'pausado'); -- ERROR 1
select public.segredo_worker_confere('qualquer');                                          -- ERROR 2
reset role;
insert into public.segredos_worker (chave, valor) values ('buscas', 'segredo-de-teste-com-mais-de-32-caracteres-0031')
  on conflict (chave) do update set valor = excluded.valor;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);
select 'admin: segredo certo confere (esperado t)' t, public.segredo_worker_confere('segredo-de-teste-com-mais-de-32-caracteres-0031');
select 'admin: segredo errado não confere (esperado f)' t, public.segredo_worker_confere('outro');
reset role;
delete from public.segredos_worker;
delete from public.livros_pessoais where membro_id = :'D';
delete from public.selos where membro_id = :'D';
