-- Eternos Leitores · teste da migração 0032 (média dos leitores, termo v8) · Postgres LOCAL descartável.
-- Rode depois da cadeia até a 0031 (sem a 0025, com o mock_storage.sql) e da 0032. Esperado: as linhas "(esperado …)"
-- e exatamente 5 ERROR (conta sem selo pedindo a média; ISBN em formato errado; foto ligada a arquivo de outra pessoa;
-- envio na pasta de outra pessoa; envio sem selo).
\set ON_ERROR_STOP 0
\set D '00000000-0000-0000-0000-00000000000d'
\set F '00000000-0000-0000-0000-0000000000f1'
\set M '00000000-0000-0000-0000-0000000000e1'
select 'termo na versão 8 (esperado 8,8)' t, string_agg(valor, ',' order by chave) from public.config
  where chave in ('versao_termos', 'versao_consentimento');
insert into public.selos (membro_id, valido_ate) values (:'D', current_date + 30), (:'F', current_date + 30)
  on conflict (membro_id) do update set valido_ate = excluded.valido_ate;

-- D e F concluem e avaliam o mesmo livro pessoal (um pelo ISBN, outro por título com espaços e maiúsculas diferentes)
set role authenticated; select set_config('request.jwt.claim.sub', :'D', false);
select public.avaliar_livro_pessoal((public.registrar_leitura_pessoal(
  (public.adicionar_livro_pessoal('O Capote', 'Nikolai Gógol', 80, null, null, '978-85-0000000-1')).id, 80)).id, 5);
reset role;
set role authenticated; select set_config('request.jwt.claim.sub', :'F', false);
select public.avaliar_livro_pessoal((public.registrar_leitura_pessoal(
  (public.adicionar_livro_pessoal('  o capote ', 'NIKOLAI  GÓGOL', 80)).id, 80)).id, 3);
select 'só 2 pessoas: sem média (esperado 0)' t, count(*) from public.media_dos_leitores('O Capote', 'Nikolai Gógol');
reset role;
-- o admin também avalia
set role authenticated; select set_config('request.jwt.claim.sub', :'M', false);
select public.avaliar_livro_pessoal((public.registrar_leitura_pessoal(
  (public.adicionar_livro_pessoal('Outro título', 'Outro', 80, null, null, '9788500000001')).id, 80)).id, 4);
select 'três pessoas (ISBN casa o do admin): média 4.0 de 3 (esperado 4.0:3)' t, media || ':' || total
  from public.media_dos_leitores('O Capote', 'Nikolai Gógol', '9788500000001');
select 'sem ISBN, só título e autor: 2 pessoas, sem média (esperado 0)' t, count(*) from public.media_dos_leitores('O Capote', 'Nikolai Gógol');
select public.adicionar_livro_pessoal('X', 'Y', null, null, null, '123');                          -- ERROR 2 (ISBN errado)
reset role;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
select * from public.media_dos_leitores('O Capote', 'Nikolai Gógol');                            -- ERROR 1 (sem selo)
reset role;
set role authenticated; select set_config('request.jwt.claim.sub', :'F', false);
select 'F continua sem ver os livros de D (esperado 1)' t, count(*) from public.livros_pessoais;
select 'editar sem ISBN mantém o ISBN (esperado t)' t,
  (public.editar_livro_pessoal((select id from public.livros_pessoais limit 1), 'O Capote', 'Nikolai Gógol', 80, null, null)).isbn is null;
reset role;

-- Foto da capa (revisão 75)
set role authenticated; select set_config('request.jwt.claim.sub', :'D', false);
select set_config('t.livro', (select id::text from public.livros_pessoais limit 1), false);
insert into storage.objects (bucket_id, name) values ('capas-pessoais', :'D' || '/' || current_setting('t.livro') || '-1735700000.webp');
select 'foto ligada ao livro (esperado foto:true)' t, capa_fonte || ':' || (capa_url is null)
  from public.definir_foto_capa(current_setting('t.livro')::bigint, :'D' || '/' || current_setting('t.livro') || '-1735700000.webp');
select public.definir_foto_capa(current_setting('t.livro')::bigint, :'F' || '/' || current_setting('t.livro') || '-1735700000.webp'); -- ERROR 3
insert into storage.objects (bucket_id, name) values ('capas-pessoais', :'F' || '/1-1735700000.webp');                       -- ERROR 4
select 'D vê a própria foto (esperado 1)' t, count(*) from storage.objects where bucket_id = 'capas-pessoais';
select 'trocar por capa da internet tira a foto (esperado t)' t,
  (public.editar_livro_pessoal(current_setting('t.livro')::bigint, 'O Capote', 'Nikolai Gógol', 80,
     'https://covers.openlibrary.org/b/isbn/9788500000001-L.jpg', 'open_library')).capa_arquivo is null;
reset role;
set role authenticated; select set_config('request.jwt.claim.sub', :'F', false);
select 'F não vê a foto de D (esperado 0)' t, count(*) from storage.objects where bucket_id = 'capas-pessoais';
reset role;
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
insert into storage.objects (bucket_id, name) values ('capas-pessoais', '00000000-0000-0000-0000-0000000000a1/1-1735700000.webp'); -- ERROR 5
reset role;
select 'bucket privado de 100 KB (esperado 1)' t, count(*) from storage.buckets
  where id = 'capas-pessoais' and not public and file_size_limit = 102400;
delete from storage.objects where bucket_id = 'capas-pessoais';
delete from public.livros_pessoais where membro_id in (:'D', :'F', :'M');
delete from public.selos where membro_id in (:'D', :'F');
