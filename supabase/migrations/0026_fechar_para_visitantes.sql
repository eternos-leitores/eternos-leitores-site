-- Eternos Leitores · migração 0026 · conteúdo do clube só para quem entrou (revisão 66)
-- Decisão do Cleison (31/12/2026): quem não se inscreveu vê só a página de apresentação. O banco deixa de responder
-- livros, encontros, calendário, posts, redes, destaque e médias para a chave pública sem login. A /conheca recebe
-- uma função própria, só com os três próximos livros. Rode depois da 0024 (a 0025 não roda). Pode rodar de novo.

revoke select on public.livros, public.encontros, public.calendario_leitura, public.posts,
                 public.incorporacoes, public.livros_mes, public.destaque_inicio from anon;
revoke execute on function public.media_do_livro(bigint), public.medias_dos_livros() from anon;

-- Três próximos livros publicados, a partir do mês atual (fuso de Brasília), só o que a /conheca mostra.
create or replace function public.proximas_leituras_publicas()
returns table (titulo text, autor text, capa_url text, mes_leitura date)
language sql stable security definer set search_path = public as $$
  select l.titulo, l.autor, l.capa_url, l.mes_leitura
    from public.livros l
   where l.publicado
     and l.mes_leitura >= date_trunc('month', now() at time zone 'America/Sao_Paulo')::date
   order by l.mes_leitura, l.ordem, l.id
   limit 3;
$$;
revoke execute on function public.proximas_leituras_publicas() from public;
grant  execute on function public.proximas_leituras_publicas() to anon, authenticated;
