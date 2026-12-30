-- Eternos Leitores · migração 0015 · fila de aprovação de comentários (versão 1.1.0, revisão 35)
-- Só aditiva: duas funções novas, nada muda em tabela, política ou função existente. Pode rodar a qualquer hora
-- depois da 0013, com a 1.0.0 ou a 1.1.0 no ar. Não depende da 0014.
-- Motivo: em 30/12/2026 um comentário de avaliação ficou gravado como pendente e não apareceu no painel. A fila
-- passa a vir pronta do banco, numa lista só, para o painel não montar consultas separadas em duas tabelas
-- (avaliacoes não tem coluna id nem coluna status: a chave é livro_id + membro_id e o campo é status_comentario).

-- Lista para o painel: comentários do blog e das avaliações com a situação pedida, numa lista só.
-- p_status 'pendente' (padrão) dá a fila, do mais antigo para o mais novo; 'aprovado' dá os publicados, para "Ocultar".
create or replace function public.comentarios_moderacao(p_status text default 'pendente')
returns table (tipo text, comentario_id bigint, livro_id bigint, membro_id uuid,
               nome text, email text, onde text, texto text, enviado_em timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'moderacao: sem permissao' using errcode = '42501'; end if;
  if p_status not in ('pendente', 'aprovado', 'recusado', 'oculto') then
    raise exception 'moderacao: situacao invalida' using errcode = '22023';
  end if;
  return query
    select * from (
      select 'blog'::text, c.id, null::bigint, c.membro_id, m.nome, m.email, p.titulo, c.texto, c.criado_em
      from public.comentarios_posts c
      join public.membros m on m.id = c.membro_id
      join public.posts p on p.id = c.post_id
      where c.status = p_status
      union all
      select 'avaliacao'::text, null::bigint, a.livro_id, a.membro_id, m.nome, m.email, l.titulo, a.comentario, a.atualizado_em
      from public.avaliacoes a
      join public.membros m on m.id = a.membro_id
      join public.livros l on l.id = a.livro_id
      where a.status_comentario = p_status and a.comentario is not null
    ) f
    order by 9;
end $$;

-- Aprovar, recusar ou ocultar um comentário da lista acima. Blog: p_comentario_id. Avaliação: p_livro_id e p_membro_id.
create or replace function public.moderar_comentario(p_tipo text, p_status text, p_comentario_id bigint default null,
                                                     p_livro_id bigint default null, p_membro_id uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.e_admin() then raise exception 'moderacao: sem permissao' using errcode = '42501'; end if;
  if p_status not in ('aprovado', 'recusado', 'oculto') then
    raise exception 'moderacao: situacao invalida' using errcode = '22023';
  end if;
  if p_tipo = 'blog' then
    update public.comentarios_posts set status = p_status where id = p_comentario_id;
  elsif p_tipo = 'avaliacao' then
    update public.avaliacoes set status_comentario = p_status
      where livro_id = p_livro_id and membro_id = p_membro_id and comentario is not null;
  else
    raise exception 'moderacao: tipo invalido' using errcode = '22023';
  end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'moderacao: comentario nao encontrado' using errcode = 'P0002'; end if;
end $$;

revoke execute on function public.comentarios_moderacao(text)                          from public, anon;
revoke execute on function public.moderar_comentario(text, text, bigint, bigint, uuid) from public, anon;
grant  execute on function public.comentarios_moderacao(text)                          to authenticated;
grant  execute on function public.moderar_comentario(text, text, bigint, bigint, uuid) to authenticated;
