-- Eternos Leitores · teste da migração 0012 (mês da leitura e apagar livro) · Postgres LOCAL descartável.
-- Rode depois de teste_presencas_local.sql e de 0012.
-- Resultado esperado: cada linha "(esperado …)" com o valor indicado e exatamente 5 ERROR, de propósito:
--   mês que não é dia 1; dois livros no mesmo mês; membro comum apagando; apagar livro com leitura;
--   membro comum consultando o uso.

\set ON_ERROR_STOP 0
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);  -- master
insert into public.livros (titulo, autor) values ('Livro de Agora', 'Autora A'), ('Livro Passado', 'Autora B'),
  ('Livro Futuro', 'Autora C'), ('Livro Solto', 'Autora D'), ('Livro Lido Por Alguém', 'Autora E');
update public.livros set mes_leitura = date_trunc('month', now() at time zone 'America/Sao_Paulo')::date where slug = 'livro-de-agora';
update public.livros set mes_leitura = (date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '1 month')::date where slug = 'livro-passado';
update public.livros set mes_leitura = (date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '2 months')::date where slug = 'livro-futuro';
update public.livros set mes_leitura = '2027-05-15' where slug = 'livro-solto';
update public.livros set mes_leitura = (select mes_leitura from public.livros where slug = 'livro-futuro') where slug = 'livro-solto';
select 'situações (esperado atual,lido,proximo,sem_mes)' t,
  string_agg(m.situacao_mes, ',' order by array_position(array['livro-de-agora','livro-passado','livro-futuro','livro-solto'], l.slug))
  from public.livros_mes m join public.livros l on l.id = m.id
  where l.slug in ('livro-de-agora','livro-passado','livro-futuro','livro-solto');
with u as (update public.livros set titulo = 'Livro de Agora (editado)', paginas = 210 where slug = 'livro-de-agora' returning 1)
  select 'admin edita livro salvo (esperado 1)' t, count(*) from u;
update public.livros set publicado = true, capa_url = 'https://covers.openlibrary.org/b/id/9-L.jpg' where slug = 'livro-lido-por-alguem';
reset role;

\echo '--- um membro lê o livro publicado'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false);
select (public.registrar_leitura((select id from public.livros where slug = 'livro-lido-por-alguem'), 10)).situacao;
select public.apagar_livro((select id from public.livros where slug = 'livro-solto'));
select public.livro_em_uso((select id from public.livros where slug = 'livro-solto'));
select 'visitante logado não vê livro sem publicar no livros_mes (esperado 0)' t, count(*)
  from public.livros_mes m join public.livros l on l.id = m.id where l.slug = 'livro-solto';
reset role;

\echo '--- master apaga'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
insert into public.calendario_leitura (livro_id, data_limite, ate) values ((select id from public.livros where slug = 'livro-solto'), '2027-05-10', 'capítulo 3');
select 'uso do solto (esperado 0,0,0)' t, (u->>'leituras')||','||(u->>'registros')||','||(u->>'encontros')
  from (select public.livro_em_uso((select id from public.livros where slug = 'livro-solto')) u) x;
select public.apagar_livro((select id from public.livros where slug = 'livro-solto'));
select 'solto apagado, com o calendário junto (esperado 0,0)' t,
  (select count(*) from public.livros where slug = 'livro-solto') || ',' ||
  (select count(*) from public.calendario_leitura where ate = 'capítulo 3');
select public.apagar_livro((select id from public.livros where slug = 'livro-lido-por-alguem'));
with u as (update public.livros set publicado = false where slug = 'livro-lido-por-alguem' returning 1)
  select 'em uso: despublica em vez de apagar (esperado 1)' t, count(*) from u;
select 'a leitura do membro continua (esperado 1)' t, count(*) from public.leituras
  where livro_id = (select id from public.livros where slug = 'livro-lido-por-alguem');
reset role;
