-- Eternos Leitores · teste da migração 0010 (páginas opcionais) · Postgres LOCAL descartável, nunca o real.
-- Rode depois de teste_livro_local.sql e de 0010.
-- Resultado esperado: cada linha "(esperado …)" com o valor indicado e exatamente 2 ERROR, de propósito:
--   publicar sem capa, página negativa num livro sem páginas.

\set ON_ERROR_STOP 0
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);  -- master
insert into public.livros (titulo, autor) values ('Sem Páginas', 'Autora');
update public.livros set publicado = true where slug = 'sem-paginas';
with u as (update public.livros set publicado = true, capa_url = 'https://covers.openlibrary.org/b/id/2-L.jpg'
           where slug = 'sem-paginas' returning paginas is null as sem_paginas)
  select 'publica com capa e sem páginas (esperado t)' t, sem_paginas from u;
reset role;

set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);  -- membro comum
select 'página 500 num livro sem páginas segue lendo (esperado lendo)' t,
       (public.registrar_leitura((select id from public.livros where slug = 'sem-paginas'), 500)).situacao;
select public.registrar_leitura((select id from public.livros where slug = 'sem-paginas'), -1);
select 'concluí à mão (esperado concluido)' t,
       (public.registrar_leitura((select id from public.livros where slug = 'sem-paginas'), 520, 'concluido')).situacao;
reset role;
