-- Eternos Leitores · migração 0009 · o que um livro precisa para ser publicado (revisão 6)
-- Só aditiva. Depende de 0001 a 0008.
-- Rascunho: só título e autor (já exigidos desde a 0002). Publicado: também capa e número de páginas.
-- Páginas entram porque o registro de leitura usa o total para a porcentagem, para marcar "Concluído" na última
-- página e, em fevereiro, para o ranking. A busca de capas preenche as páginas quando o repositório tem o dado.
-- NOT VALID: não confere livros que já existam; vale para todo livro novo ou editado daqui em diante.

alter table public.livros add constraint livros_publicado_completo
  check (not publicado or (capa_url is not null and paginas is not null)) not valid;

-- Ano da edição escolhida, que a busca traz junto com a capa (só para a Karoline conferir a edição).
alter table public.livros add column ano_edicao int check (ano_edicao between 1450 and 2100);

-- Slug (o endereço do livro no site, livro.html?l=<slug>) gerado pelo banco a partir do título, sem a Karoline
-- digitar. Único: se já existir, ganha -2, -3... O painel pode mostrar e deixar editar, mas não precisa mandar.
-- O mesmo vale para os posts do blog.
create or replace function public.gerar_slug(p_texto text) returns text
language sql immutable set search_path = public as $$
  select coalesce(nullif(
    trim(both '-' from regexp_replace(
      translate(lower(coalesce(p_texto, '')),
                'áàâãäåéèêëíìîïóòôõöúùûüçñý', 'aaaaaaeeeeiiiiooooouuuucny'),
      '[^a-z0-9]+', '-', 'g')), ''), 'livro');
$$;

create or replace function public.preencher_slug() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_base text; v_slug text; n int := 1;
begin
  if new.slug is not null and btrim(new.slug) <> '' then
    return new;                                   -- veio um slug escolhido: a regra de unicidade da tabela decide
  end if;
  v_base := left(public.gerar_slug(new.titulo), 80);
  v_slug := v_base;
  loop
    exit when (tg_table_name = 'livros' and not exists (select 1 from public.livros where slug = v_slug))
           or (tg_table_name = 'posts'  and not exists (select 1 from public.posts  where slug = v_slug));
    n := n + 1;
    v_slug := v_base || '-' || n;
  end loop;
  new.slug := v_slug;
  return new;
end;
$$;
revoke execute on function public.preencher_slug() from public, anon, authenticated;

create trigger livros_slug before insert on public.livros
  for each row execute function public.preencher_slug();
create trigger posts_slug before insert on public.posts
  for each row execute function public.preencher_slug();
