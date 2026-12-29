-- Eternos Leitores · teste da migração 0013 (destaque, avaliações, comentários, foto) · Postgres LOCAL descartável.
-- Rode depois de teste_mes_leitura_local.sql e de 0013.
-- Resultado esperado: cada linha "(esperado …)" com o valor indicado e exatamente 9 ERROR, de propósito:
--   avaliar sem ter concluído; 6 estrelas; comentário de avaliação com 281 caracteres; comentário do blog mandando
--   status 'aprovado'; comentário do blog com 501 caracteres; comentário de quem não concluiu as boas-vindas;
--   visitante lendo a tabela de comentários; foto na pasta de outro membro; foto_path apontando para outro membro.
-- Tentativas de editar ou moderar sem permissão (destaque, avaliação, apagar comentário ou foto de outro) não dão
-- erro: afetam zero linhas, e a linha "(esperado 0)" confere isso.

\set ON_ERROR_STOP 0
insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'h@exemplo.com', '{"full_name":"Helena Prado"}', now()),
  ('00000000-0000-0000-0000-0000000000a2', 'i@exemplo.com', '{"full_name":"Iara Lima"}', now()),
  ('00000000-0000-0000-0000-0000000000a3', 'j@exemplo.com', '{"full_name":"João Reis"}', now()),
  ('00000000-0000-0000-0000-0000000000a4', 'k@exemplo.com', '{"full_name":"Sem Boas Vindas"}', now());
update public.membros set nome = split_part(email, '@', 1) || ' Leitor', origem = 'outro', boas_vindas_em = now()
  where id in ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000a3');
update public.membros set apelido = 'Lena' where id = '00000000-0000-0000-0000-0000000000a1';
insert into public.livros (titulo, autor, publicado, capa_url) values ('Livro Avaliado', 'Autora F', true, 'https://covers.openlibrary.org/b/id/7-L.jpg');
insert into public.leituras (membro_id, livro_id, situacao, concluido_em)
  select m, (select id from public.livros where slug = 'livro-avaliado'), 'concluido', now()
  from unnest(array['00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000a3']::uuid[]) m;
insert into public.posts (slug, titulo, corpo, visibilidade, publicado, publicado_em) values ('post-teste', 'Post teste', 'Oi', 'publico', true, now() - interval '1 hour');

\echo '--- destaque'
set role anon; select set_config('request.jwt.claim.sub','',false);
select 'anon lê o destaque (esperado 1)' t, count(*) from public.destaque_inicio;
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
with u as (update public.destaque_inicio set titulo = 'invadido' returning 1) select 'membro edita destaque (esperado 0)' t, count(*) from u;
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
with u as (update public.destaque_inicio set titulo = 'Um lugar acolhedor', texto = 'Olá', foto_path = 'destaque/karoline.webp' returning 1)
  select 'master edita destaque (esperado 1)' t, count(*) from u;
reset role;

\echo '--- avaliações'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false);   -- D não concluiu
select public.avaliar_livro((select id from public.livros where slug = 'livro-avaliado'), 4);
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select public.avaliar_livro((select id from public.livros where slug = 'livro-avaliado'), 6);
select public.avaliar_livro((select id from public.livros where slug = 'livro-avaliado'), 5, repeat('x', 281));
select public.avaliar_livro((select id from public.livros where slug = 'livro-avaliado'), 5, 'Amei o final.');
select 'média com 1 avaliação não aparece (esperado 0)' t, count(*) from public.media_do_livro((select id from public.livros where slug = 'livro-avaliado'));
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2',false);
select public.avaliar_livro((select id from public.livros where slug = 'livro-avaliado'), 4);
select 'I não vê o comentário pendente de H (esperado 0)' t, count(*) from public.avaliacoes_do_livro((select id from public.livros where slug = 'livro-avaliado'));
with u as (update public.avaliacoes set status_comentario = 'aprovado' returning 1) select 'I modera (esperado 0)' t, count(*) from u;
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a3',false);
select public.avaliar_livro((select id from public.livros where slug = 'livro-avaliado'), 3, '   ');
reset role;
set role anon; select set_config('request.jwt.claim.sub','',false);
select 'média com 3 avaliações, visitante (esperado 4.0 e 3)' t, media, total from public.media_do_livro((select id from public.livros where slug = 'livro-avaliado'));
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select 'H vê o próprio pendente (esperado Lena pendente t)' t, nome, status_comentario, minha from public.avaliacoes_do_livro((select id from public.livros where slug = 'livro-avaliado'));
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
select 'fila com 1 comentário de avaliação (esperado 1)' t, public.comentarios_para_aprovar();
update public.avaliacoes set status_comentario = 'aprovado' where membro_id = '00000000-0000-0000-0000-0000000000a1';
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2',false);
select 'I vê o aprovado de H (esperado 1)' t, count(*) from public.avaliacoes_do_livro((select id from public.livros where slug = 'livro-avaliado'));
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select public.avaliar_livro((select id from public.livros where slug = 'livro-avaliado'), 4, 'Amei o final.');
select 'mudar só a nota mantém aprovado (esperado aprovado)' t, status_comentario from public.avaliacoes where membro_id = auth.uid();
select public.avaliar_livro((select id from public.livros where slug = 'livro-avaliado'), 4, 'Amei o final, mas o meio é lento.');
select 'mudar o comentário volta para a fila (esperado pendente)' t, status_comentario from public.avaliacoes where membro_id = auth.uid();
reset role;

\echo '--- comentários do blog'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2',false);
insert into public.comentarios_posts (post_id, texto, status) values ((select id from public.posts where slug = 'post-teste'), 'Já aprovado?', 'aprovado');
insert into public.comentarios_posts (post_id, texto) values ((select id from public.posts where slug = 'post-teste'), repeat('y', 501));
insert into public.comentarios_posts (post_id, texto) values ((select id from public.posts where slug = 'post-teste'), 'Que post bonito!');
select 'I vê o próprio pendente (esperado 1 pendente)' t, count(*), max(status) from public.comentarios_do_post((select id from public.posts where slug = 'post-teste'));
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a4',false);
insert into public.comentarios_posts (post_id, texto) values ((select id from public.posts where slug = 'post-teste'), 'Sem boas-vindas');
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a3',false);
select 'J não vê pendente de I (esperado 0)' t, count(*) from public.comentarios_do_post((select id from public.posts where slug = 'post-teste'));
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
select 'fila com avaliação e blog (esperado 2)' t, public.comentarios_para_aprovar();
update public.comentarios_posts set status = 'aprovado';
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a3',false);
select 'J vê o aprovado (esperado 1)' t, count(*) from public.comentarios_do_post((select id from public.posts where slug = 'post-teste'));
with u as (delete from public.comentarios_posts returning 1) select 'J apaga comentário de I (esperado 0)' t, count(*) from u;
reset role;
set role anon; select set_config('request.jwt.claim.sub','',false);
select 'visitante não lê comentários (esperado 0)' t, count(*) from public.comentarios_posts;
reset role;

\echo '--- foto de perfil'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
insert into storage.objects (bucket_id, name) values ('fotos-perfil', '00000000-0000-0000-0000-0000000000a1/foto.webp');
insert into storage.objects (bucket_id, name) values ('fotos-perfil', '00000000-0000-0000-0000-0000000000a2/foto.webp');
update public.membros set foto_path = '00000000-0000-0000-0000-0000000000a2/foto.webp' where id = auth.uid();
with u as (update public.membros set foto_path = '00000000-0000-0000-0000-0000000000a1/foto.webp' where id = auth.uid() returning 1)
  select 'H grava a própria foto (esperado 1)' t, count(*) from u;
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a4',false);
select 'sem boas-vindas não lê fotos (esperado 0)' t, count(*) from storage.objects where bucket_id = 'fotos-perfil';
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a3',false);
select 'J lê a foto de H (esperado 1)' t, count(*) from storage.objects where bucket_id = 'fotos-perfil';
with u as (delete from storage.objects where bucket_id = 'fotos-perfil' returning 1) select 'J apaga foto de H (esperado 0)' t, count(*) from u;
reset role;

\echo '--- excluir conta leva avaliação e comentários'
delete from auth.users where id = '00000000-0000-0000-0000-0000000000a2';
select 'avaliações e comentários de I (esperado 0,0)' t,
  (select count(*) from public.avaliacoes where membro_id = '00000000-0000-0000-0000-0000000000a2') || ',' ||
  (select count(*) from public.comentarios_posts where membro_id = '00000000-0000-0000-0000-0000000000a2');
