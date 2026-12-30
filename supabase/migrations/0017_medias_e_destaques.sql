-- Eternos Leitores · migração 0017 · médias em todos os cartões de livro e comentários rodando (revisão 38)
-- Só aditiva: duas funções novas. Depende de 0013 e 0016. Pode rodar a qualquer hora depois da 0016.

-- Média de todos os livros publicados de uma vez, para os cartões do Início e da biblioteca (sem uma chamada por livro).
-- Mesma regra de media_do_livro (0016): desde a primeira avaliação; livro sem avaliação não aparece.
create or replace function public.medias_dos_livros() returns table (livro_id bigint, media numeric, total int)
language sql stable security definer set search_path = public as $$
  select a.livro_id, round(avg(a.estrelas)::numeric, 1), count(*)::int
  from public.avaliacoes a join public.livros l on l.id = a.livro_id
  where l.publicado
  group by a.livro_id;
$$;

-- Comentários aprovados das avaliações, de todos os livros publicados, em ordem aleatória, para os comentários rodando.
-- Só para quem entrou e concluiu as boas-vindas, como os comentários da página do livro (o termo diz que só quem
-- entrou no clube vê os comentários). Sem e-mail.
create or replace function public.comentarios_em_destaque(p_limite int default 20)
returns table (nome text, foto_path text, estrelas int, comentario text, livro_titulo text, livro_slug text)
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(m.apelido), ''), split_part(btrim(coalesce(m.nome, '')), ' ', 1)),
         m.foto_path, a.estrelas, a.comentario, l.titulo, l.slug
  from public.avaliacoes a
  join public.membros m on m.id = a.membro_id
  join public.livros l on l.id = a.livro_id
  where l.publicado and a.status_comentario = 'aprovado' and a.comentario is not null
    and exists (select 1 from public.membros eu where eu.id = auth.uid() and eu.boas_vindas_em is not null)
  order by random()
  limit least(greatest(coalesce(p_limite, 20), 1), 50);
$$;

revoke execute on function public.medias_dos_livros()            from public;
revoke execute on function public.comentarios_em_destaque(int)   from public, anon;
grant  execute on function public.medias_dos_livros()            to anon, authenticated;
grant  execute on function public.comentarios_em_destaque(int)   to authenticated;
