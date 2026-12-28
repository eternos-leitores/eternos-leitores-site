-- Eternos Leitores · teste das políticas (RLS) · rode num Postgres LOCAL descartável, nunca no projeto real.
-- Ordem: mock_supabase.sql, 0001, 0002, 0003, este arquivo.
-- Resultado esperado: cada linha "(esperado N)" com a contagem N e exatamente 12 ERROR, todos de propósito:
--  anon lendo membros, anon lendo links, anon inserindo livro, anon chamando registrar_leitura,
--  A mudando papel, A mudando e-mail, A inserindo consentimento de B, A apagando consentimento,
--  página 201 de 200, livro não publicado, página -1, A inserindo direto em leituras.

\set ON_ERROR_STOP 0
-- dados (como postgres)
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a','A@exemplo.com','{"full_name":"Leitora A"}'),
 ('00000000-0000-0000-0000-00000000000b','b@exemplo.com','{}'),
 ('00000000-0000-0000-0000-0000000000ad','adm@exemplo.com','{}');
update public.membros set papel='admin' where email='adm@exemplo.com';
insert into public.livros (slug,titulo,autor,paginas,publicado) values ('livro-1','Livro Um','Autor',200,true),('livro-2','Livro Rascunho','Autor',100,false);
insert into public.encontros (livro_id,inicio,tipo,publicado) values (1,'2027-01-30 23:00+00','mensal_aberto',true),(1,'2027-01-16 23:00+00','extra_pagantes',true),(1,'2027-02-27 23:00+00','mensal_aberto',false);
insert into public.encontros_link values (1,'https://meet.exemplo/aberto'),(2,'https://meet.exemplo/extra'),(3,'https://meet.exemplo/oculto');
insert into public.calendario_leitura (livro_id,data_limite,ate) values (1,'2027-01-16','capítulo 5'),(2,'2027-01-16','x');
select 'membros criados pelo gatilho' t, count(*) , string_agg(email||':'||coalesce(nome,'-'),', ') from public.membros;

\echo '--- ANON'
set role anon; select set_config('request.jwt.claim.sub','',false);
select 'anon livros (esperado 1)' t, count(*) from public.livros;
select 'anon calendario (esperado 1)' t, count(*) from public.calendario_leitura;
select 'anon encontros (esperado 2)' t, count(*) from public.encontros;
select 'anon membros (esperado erro)' t, count(*) from public.membros;
select 'anon links (esperado erro)' t, count(*) from public.encontros_link;
insert into public.livros (slug,titulo,autor) values ('x','x','x');
select public.registrar_leitura(1, 10);
reset role;

\echo '--- MEMBRO A'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
select 'A membros visíveis (esperado 1)' t, count(*) from public.membros;
update public.membros set nome='A nova' where id=auth.uid();
select 'A nome' t, nome from public.membros;
update public.membros set papel='admin' where id=auth.uid();
update public.membros set email='x@x' where id=auth.uid();
update public.membros set nome='hack' where email='b@exemplo.com';
insert into public.consentimentos (membro_id,tipo,aceito,versao_texto) values (auth.uid(),'termos',true,'1');
insert into public.consentimentos (membro_id,tipo,aceito,versao_texto) values (auth.uid(),'gravacao',true,'1');
insert into public.consentimentos (membro_id,tipo,aceito,versao_texto) values (auth.uid(),'gravacao',false,'1');
insert into public.consentimentos (membro_id,tipo,aceito,versao_texto) values ('00000000-0000-0000-0000-00000000000b','termos',true,'1');
select 'A consentimento atual' t, tipo, aceito from public.consentimento_atual order by tipo;
delete from public.consentimentos;
select 'A livros (esperado 1)' t, count(*) from public.livros;
select 'A links (esperado 2: aberto+extra no período grátis)' t, count(*) from public.encontros_link;
select (public.registrar_leitura(1, 50)).pagina_atual as pag50;
select (public.registrar_leitura(1, 50)).pagina_atual as pag50_repetida;
select (public.registrar_leitura(1, 200)).situacao as sit200;
select public.registrar_leitura(1, 201);
select public.registrar_leitura(2, 10);
select public.registrar_leitura(1, -1);
select 'A registros (esperado 2)' t, count(*) from public.registros_leitura;
insert into public.leituras (membro_id,livro_id) values (auth.uid(),1);
select 'tem_acesso_extras' t, public.tem_acesso_extras();
reset role;

\echo '--- MEMBRO B'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select 'B vê leituras de A (esperado 0)' t, count(*) from public.leituras;
select 'B vê consentimentos de A (esperado 0)' t, count(*) from public.consentimentos;
select 'B nome intacto' t, nome from public.membros;
reset role;

\echo '--- FIM DO PERÍODO GRÁTIS'
update public.config set valor='2026-12-01' where chave='fim_periodo_gratis';
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
select 'A links após período (esperado 1)' t, count(*) from public.encontros_link;
reset role;

\echo '--- ADMIN'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000ad',false);
select 'admin membros (esperado 3)' t, count(*) from public.membros;
select 'admin livros (esperado 2)' t, count(*) from public.livros;
reset role;

\echo '--- tabelas sem RLS (esperado nenhuma)'
select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity;
