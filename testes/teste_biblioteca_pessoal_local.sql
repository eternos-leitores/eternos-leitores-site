-- Eternos Leitores · teste da migração 0028 (biblioteca pessoal, termo v7) · Postgres LOCAL descartável.
-- Rode depois da cadeia até a 0024 (sem a 0025), da 0026, da 0027 e da 0028.
-- Esperado: as linhas "(esperado …)" e exatamente 9 ERROR, de propósito: D sem selo adicionando; D gravando direto
-- na tabela; página além do livro; nota antes de Concluí; D pedindo a contagem do painel; 201º livro; D com selo
-- vencido adicionando; D com selo vencido registrando; visitante sem login lendo a tabela.
\set ON_ERROR_STOP 0
\set D '00000000-0000-0000-0000-00000000000d'
\set F '00000000-0000-0000-0000-0000000000f1'
\set M '00000000-0000-0000-0000-0000000000e1'
select 'termo na versão 7 (esperado 7,7)' t, string_agg(valor, ',' order by chave) from public.config
  where chave in ('versao_termos', 'versao_consentimento');

set role authenticated; select set_config('request.jwt.claim.sub', :'D', false);
select public.adicionar_livro_pessoal('Dom Casmurro', 'Machado de Assis', 256);          -- ERROR 1 (sem selo)
select 'D sem selo não busca capa (esperado f)' t, public.usar_busca_capa();
reset role;

insert into public.selos (membro_id, valido_ate) values (:'D', current_date + 30)
  on conflict (membro_id) do update set valido_ate = excluded.valido_ate;

set role authenticated; select set_config('request.jwt.claim.sub', :'D', false);
select 'D adiciona (esperado Dom Casmurro)' t, (public.adicionar_livro_pessoal(' Dom Casmurro ', 'Machado de Assis', 256)).titulo;
insert into public.livros_pessoais (membro_id, titulo, autor) values (auth.uid(), 'Invasão', 'X');   -- ERROR 2
select public.registrar_leitura_pessoal((select id from public.livros_pessoais where titulo = 'Dom Casmurro'), 300); -- ERROR 3
select public.avaliar_livro_pessoal((select id from public.livros_pessoais where titulo = 'Dom Casmurro'), 5);     -- ERROR 4
select 'D registra 120 (esperado lendo:120)' t, r.situacao || ':' || r.pagina_atual
  from public.registrar_leitura_pessoal((select id from public.livros_pessoais where titulo = 'Dom Casmurro'), 120) r;
select 'D chega à última página (esperado concluido)' t,
  (public.registrar_leitura_pessoal((select id from public.livros_pessoais where titulo = 'Dom Casmurro'), 256)).situacao;
select 'D dá nota 5 (esperado 5)' t, (public.avaliar_livro_pessoal((select id from public.livros_pessoais where titulo = 'Dom Casmurro'), 5)).nota;
select 'histórico com 2 registros (esperado 2)' t, count(*) from public.registros_pessoais;
select 'voltar a lendo apaga a nota (esperado t)' t,
  (public.registrar_leitura_pessoal((select id from public.livros_pessoais where titulo = 'Dom Casmurro'), 200)).nota is null;
select * from public.contagem_bibliotecas();                                              -- ERROR 5
select count(*) from (select public.adicionar_livro_pessoal('Livro ' || g, 'Autor') from generate_series(2, 200) g) x;
select 'D tem 200 livros (esperado 200)' t, count(*) from public.livros_pessoais;
select public.adicionar_livro_pessoal('Livro 201', 'Autor');                              -- ERROR 6 (limite_200)
select 'busca 1 a 15 liberada (esperado 15)' t, count(*) filter (where ok) from (select public.usar_busca_capa() ok from generate_series(1, 15)) x;
select 'busca 16 barrada (esperado f)' t, public.usar_busca_capa();
reset role;

set role authenticated; select set_config('request.jwt.claim.sub', :'F', false);
select 'F não vê os livros de D (esperado 0)' t, count(*) from public.livros_pessoais;
select 'F não vê o histórico de D (esperado 0)' t, count(*) from public.registros_pessoais;
reset role;

set role authenticated; select set_config('request.jwt.claim.sub', :'M', false);
select 'admin não lê os livros de ninguém (esperado 0)' t, count(*) from public.livros_pessoais;
select 'admin vê só a contagem (esperado 200)' t, livros from public.contagem_bibliotecas() where membro_id = :'D';
select 'admin busca capa sem limite (esperado t)' t, public.usar_busca_capa();
reset role;

update public.selos set valido_ate = current_date - 1 where membro_id = :'D';
set role authenticated; select set_config('request.jwt.claim.sub', :'D', false);
select 'selo vencido: livros continuam visíveis (esperado 200)' t, count(*) from public.livros_pessoais;
select public.tirar_livro_pessoal((select id from public.livros_pessoais where titulo = 'Livro 200'));
select public.adicionar_livro_pessoal('Livro novo', 'Autor');                             -- ERROR 7
select public.registrar_leitura_pessoal((select id from public.livros_pessoais where titulo = 'Dom Casmurro'), 210); -- ERROR 8
select 'selo vencido: pode tirar (esperado 199)' t, count(*) from public.livros_pessoais;
reset role;

set role anon;
select count(*) from public.livros_pessoais;                                              -- ERROR 9
reset role;

delete from public.livros_pessoais where membro_id = :'D';
delete from public.buscas_capa;
delete from public.selos where membro_id = :'D';
