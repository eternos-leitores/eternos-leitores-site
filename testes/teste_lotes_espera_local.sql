-- Eternos Leitores · teste da migração 0024 (avaliar só com selo, lotes, lista de espera) · Postgres LOCAL descartável.
-- Rode depois da cadeia até a 0023 e da 0024. Esperado: as linhas "(esperado …)" e 3 ERROR.
\set ON_ERROR_STOP 0
delete from public.selos; delete from public.lista_espera;
insert into public.config (chave, valor) values ('link_assinatura_lote1','https://exemplo.test/lote1'),
  ('link_assinatura_lote2','https://exemplo.test/lote2'), ('link_assinatura','https://exemplo.test/antigo') on conflict (chave) do update set valor = excluded.valor;
update public.config set valor = '2' where chave = 'limite_lote1';
update public.config set valor = '3' where chave = 'limite_fundadores';
-- avaliar
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a3',false);
select public.avaliar_livro(15, 4);                                          -- ERROR 1: sem selo
select 'sem selo ainda vê avaliações (esperado >=0)' t, count(*) from public.avaliacoes_do_livro(15);
select 'sem selo vê a config comum e não os links (esperado 0)' t, count(*) from public.config where chave like 'link_assinatura%';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
select public.liberar_selo('00000000-0000-0000-0000-0000000000a3');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a3',false);
select public.avaliar_livro(15, 4);
select 'com selo avalia (esperado 4)' t, estrelas from public.avaliacoes where livro_id = 15 and membro_id = '00000000-0000-0000-0000-0000000000a3';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000d0',false);
reset role;
-- lotes (anon)
set role anon;
select 'lote 1 com 1 vaga ocupada (esperado 1|3|2|1|lote1)' t, ocupadas||'|'||limite||'|'||limite_lote1||'|'||lote||'|'||right(link,5) from public.vagas_publicas();
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
select public.liberar_selo('00000000-0000-0000-0000-0000000000a1');
select public.liberar_selo('00000000-0000-0000-0000-0000000000e2');          -- admin não ocupa
select 'lote 2 (esperado 2|2|lote2)' t, ocupadas||'|'||lote||'|'||right(link,5) from public.vagas_publicas();
select public.liberar_selo('00000000-0000-0000-0000-00000000000c');
select public.tirar_selo('00000000-0000-0000-0000-00000000000c');            -- vaga não volta
select 'esgotado sem link (esperado 3|0|t)' t, ocupadas||'|'||lote||'|'||(link is null) from public.vagas_publicas();
select 'admin vê os links (esperado 3)' t, count(*) from public.config where chave like 'link_assinatura%';
-- lista de espera
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b0',false);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select public.entrar_lista_espera(); select public.entrar_lista_espera();
select public.lista_espera_admin();                                          -- ERROR 2: só admin
select 'membro vê só a própria entrada (esperado 1)' t, count(*) from public.lista_espera;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
select 'admin vê a lista (esperado 1)' t, count(*) from public.lista_espera_admin();
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select public.sair_lista_espera();
select 'saiu (esperado 0)' t, count(*) from public.lista_espera;
reset role;
set role anon; select public.entrar_lista_espera();                          -- ERROR 3: anon não executa
reset role;
delete from public.selos; delete from public.lista_espera; delete from public.avaliacoes where livro_id = 15 and membro_id = '00000000-0000-0000-0000-0000000000a3';
delete from public.config where chave in ('link_assinatura_lote1','link_assinatura_lote2','link_assinatura');
update public.config set valor = '10' where chave = 'limite_lote1';
update public.config set valor = '30' where chave = 'limite_fundadores';
