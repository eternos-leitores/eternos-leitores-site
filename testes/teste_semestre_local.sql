-- Eternos Leitores · teste da migração 0020 · Postgres LOCAL descartável. Rode depois de teste_destaque_video_local.sql e de 0020.
-- Resultado esperado: cada linha "(esperado …)" com o valor indicado e 0 ERROR.
\set ON_ERROR_STOP 0
insert into public.livros (titulo, autor, publicado, capa_url, mes_leitura, semestre)
  values ('Livro de Outubro', 'Autora O', true, 'https://covers.openlibrary.org/b/id/9-L.jpg', '2027-10-01', '2027-1');
select 'outubro vira 2º semestre (esperado 2027-2)' t, semestre from public.livros where slug = 'livro-de-outubro';
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
update public.livros set mes_leitura = '2027-03-01' where slug = 'livro-de-outubro';
select 'mudar para março acerta o semestre (esperado 2027-1)' t, semestre from public.livros where slug = 'livro-de-outubro';
update public.livros set semestre = '2027-2' where slug = 'livro-de-outubro';
select 'semestre à mão não briga com o mês (esperado 2027-1)' t, semestre from public.livros where slug = 'livro-de-outubro';
update public.livros set mes_leitura = null, semestre = '2028-1' where slug = 'livro-de-outubro';
select 'sem mês, fica o semestre escolhido (esperado 2028-1)' t, semestre from public.livros where slug = 'livro-de-outubro';
reset role;
select 'nenhum livro com mês fora do semestre (esperado 0)' t, count(*) from public.livros
  where mes_leitura is not null and semestre <> extract(year from mes_leitura)::int || '-' ||
        case when extract(month from mes_leitura) <= 6 then '1' else '2' end;
