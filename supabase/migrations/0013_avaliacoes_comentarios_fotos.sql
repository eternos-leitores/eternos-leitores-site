-- Eternos Leitores · migração 0013 · versão 1.1.0 (revisão 30): destaque do Início, avaliações, comentários no blog
-- e foto de perfil. Só aditiva. Depende de 0001 a 0012. Pedidos da Karoline, decisões aprovadas pelo Cleison em 29/12/2026:
--   * destaque do Início: só admin edita; foto pública;
--   * avaliação: só quem marcou Concluí; 1 a 5 estrelas; comentário opcional até 280; as estrelas contam na hora;
--   * comentário (da avaliação e do blog) só aparece depois de aprovado pela administração; só quem entrou lê;
--   * média só aparece com 3 avaliações ou mais;
--   * foto de perfil opcional, só quem entrou vê; pasta própria de cada membro no Storage.
-- Mensagens de erro técnicas: o site nunca as mostra ao leitor (Parte 0, regra 12).

-- 1. Destaque da página inicial ----------------------------------------------------------------------------------
create table public.destaque_inicio (
  id            int primary key default 1 check (id = 1),
  titulo        text not null default '' check (length(titulo) <= 80),
  texto         text not null default '' check (length(texto) <= 400),
  foto_path     text check (foto_path is null or foto_path ~ '^destaque/[A-Za-z0-9._-]+$'),
  foto_alt      text check (length(foto_alt) <= 160),
  atualizado_em timestamptz not null default now()
);
insert into public.destaque_inicio (id) values (1);
create trigger destaque_atualizado_em before update on public.destaque_inicio
  for each row execute function public.tocar_atualizado_em();
alter table public.destaque_inicio enable row level security;
revoke all on public.destaque_inicio from anon, authenticated;
grant select on public.destaque_inicio to anon, authenticated;
grant update (titulo, texto, foto_path, foto_alt) on public.destaque_inicio to authenticated;
create policy destaque_ler on public.destaque_inicio for select to anon, authenticated using (true);
create policy destaque_admin_editar on public.destaque_inicio for update to authenticated
  using (public.e_admin()) with check (public.e_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site', 'site', true, 512000, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;
create policy site_admin_listar on storage.objects for select to authenticated
  using (bucket_id = 'site' and public.e_admin());
create policy site_admin_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'site' and public.e_admin());
create policy site_admin_trocar on storage.objects for update to authenticated
  using (bucket_id = 'site' and public.e_admin()) with check (bucket_id = 'site' and public.e_admin());
create policy site_admin_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'site' and public.e_admin());

-- 2. Foto de perfil -----------------------------------------------------------------------------------------------
alter table public.membros
  add column foto_path text check (foto_path is null or foto_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]+$');
grant update (foto_path) on public.membros to authenticated;
-- A foto tem de estar na pasta do próprio membro.
alter table public.membros add constraint membros_foto_na_propria_pasta
  check (foto_path is null or split_part(foto_path, '/', 1) = id::text);

-- Bucket privado: só quem entrou lê (o site usa URL assinada). Cada membro grava só em <seu id>/.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-perfil', 'fotos-perfil', false, 307200, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;
create policy fotos_ler on storage.objects for select to authenticated
  using (bucket_id = 'fotos-perfil'
         and exists (select 1 from public.membros m where m.id = auth.uid() and m.boas_vindas_em is not null));
create policy fotos_enviar_propria on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-perfil' and split_part(name, '/', 1) = auth.uid()::text);
create policy fotos_trocar_propria on storage.objects for update to authenticated
  using (bucket_id = 'fotos-perfil' and split_part(name, '/', 1) = auth.uid()::text)
  with check (bucket_id = 'fotos-perfil' and split_part(name, '/', 1) = auth.uid()::text);
create policy fotos_apagar_propria on storage.objects for delete to authenticated
  using (bucket_id = 'fotos-perfil' and (split_part(name, '/', 1) = auth.uid()::text or public.e_admin()));

-- 3. Avaliações de livros -----------------------------------------------------------------------------------------
create table public.avaliacoes (
  livro_id       bigint      not null references public.livros(id),
  membro_id      uuid        not null references public.membros(id) on delete cascade,
  estrelas       int         not null check (estrelas between 1 and 5),
  comentario     text        check (comentario is null or length(btrim(comentario)) between 1 and 280),
  status_comentario text     check (status_comentario in ('pendente', 'aprovado', 'recusado', 'oculto')),
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  primary key (livro_id, membro_id),
  constraint avaliacoes_status_com_comentario check ((comentario is null) = (status_comentario is null))
);
create index avaliacoes_pendentes on public.avaliacoes (atualizado_em) where status_comentario = 'pendente';
alter table public.avaliacoes enable row level security;
revoke all on public.avaliacoes from anon, authenticated;
grant select on public.avaliacoes to authenticated;
grant update (status_comentario) on public.avaliacoes to authenticated;
create policy avaliacoes_ler on public.avaliacoes for select to authenticated
  using (membro_id = auth.uid() or public.e_admin());
create policy avaliacoes_admin_moderar on public.avaliacoes for update to authenticated
  using (public.e_admin()) with check (public.e_admin());

-- Avaliar ou mudar a própria avaliação. Comentário novo ou mudado volta para a fila.
create or replace function public.avaliar_livro(p_livro bigint, p_estrelas int, p_comentario text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_coment text := nullif(btrim(coalesce(p_comentario, '')), '');
begin
  if auth.uid() is null then raise exception 'avaliacao: sem sessao' using errcode = '42501'; end if;
  if not exists (select 1 from public.leituras where membro_id = auth.uid() and livro_id = p_livro and situacao = 'concluido') then
    raise exception 'avaliacao: livro nao concluido' using errcode = '42501';
  end if;
  insert into public.avaliacoes as a (livro_id, membro_id, estrelas, comentario, status_comentario)
  values (p_livro, auth.uid(), p_estrelas, v_coment, case when v_coment is null then null else 'pendente' end)
  on conflict (livro_id, membro_id) do update set
    estrelas = excluded.estrelas,
    comentario = excluded.comentario,
    status_comentario = case
      when excluded.comentario is null then null
      when excluded.comentario is not distinct from a.comentario then a.status_comentario
      else 'pendente' end,
    atualizado_em = now();
end $$;

create or replace function public.apagar_minha_avaliacao(p_livro bigint) returns void
language sql security definer set search_path = public as $$
  delete from public.avaliacoes where livro_id = p_livro and membro_id = auth.uid();
$$;

-- Média pública só com 3 avaliações ou mais.
create or replace function public.media_do_livro(p_livro bigint) returns table (media numeric, total int)
language sql stable security definer set search_path = public as $$
  select round(avg(estrelas)::numeric, 1), count(*)::int
  from public.avaliacoes a join public.livros l on l.id = a.livro_id
  where a.livro_id = p_livro and l.publicado
  having count(*) >= 3;
$$;

-- Comentários aprovados das avaliações, para quem entrou, mais o próprio em qualquer situação.
create or replace function public.avaliacoes_do_livro(p_livro bigint)
returns table (nome text, foto_path text, estrelas int, comentario text, status_comentario text, minha boolean, atualizado_em timestamptz)
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(m.apelido), ''), split_part(btrim(coalesce(m.nome, '')), ' ', 1)),
         m.foto_path, a.estrelas, a.comentario, a.status_comentario, a.membro_id = auth.uid(), a.atualizado_em
  from public.avaliacoes a join public.membros m on m.id = a.membro_id
  where a.livro_id = p_livro
    and exists (select 1 from public.membros eu where eu.id = auth.uid() and eu.boas_vindas_em is not null)
    and a.comentario is not null
    and (a.status_comentario = 'aprovado' or a.membro_id = auth.uid())
  order by a.atualizado_em desc;
$$;

-- 4. Comentários nos posts do blog ---------------------------------------------------------------------------------
create table public.comentarios_posts (
  id         bigint generated always as identity primary key,
  post_id    bigint not null references public.posts(id) on delete cascade,
  membro_id  uuid   not null references public.membros(id) on delete cascade default auth.uid(),
  texto      text   not null check (length(btrim(texto)) between 1 and 500),
  status     text   not null default 'pendente' check (status in ('pendente', 'aprovado', 'recusado', 'oculto')),
  criado_em  timestamptz not null default now()
);
create index comentarios_post on public.comentarios_posts (post_id, criado_em);
create index comentarios_pendentes on public.comentarios_posts (criado_em) where status = 'pendente';
alter table public.comentarios_posts enable row level security;
revoke all on public.comentarios_posts from anon, authenticated;
grant select, delete on public.comentarios_posts to authenticated;
grant insert (post_id, texto) on public.comentarios_posts to authenticated;
grant update (status) on public.comentarios_posts to authenticated;
create policy comentarios_ler on public.comentarios_posts for select to authenticated
  using (membro_id = auth.uid() or public.e_admin());
-- Entra sempre como pendente (o membro não manda status) e só em post que a pessoa consegue ver.
create policy comentarios_inserir on public.comentarios_posts for insert to authenticated
  with check (membro_id = auth.uid() and status = 'pendente'
              and exists (select 1 from public.membros m where m.id = auth.uid() and m.boas_vindas_em is not null)
              and exists (select 1 from public.posts p where p.id = post_id));
create policy comentarios_apagar_proprio on public.comentarios_posts for delete to authenticated
  using (membro_id = auth.uid() or public.e_admin());
create policy comentarios_admin_moderar on public.comentarios_posts for update to authenticated
  using (public.e_admin()) with check (public.e_admin());

create or replace function public.comentarios_do_post(p_post bigint)
returns table (id bigint, nome text, foto_path text, texto text, status text, meu boolean, criado_em timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, coalesce(nullif(btrim(m.apelido), ''), split_part(btrim(coalesce(m.nome, '')), ' ', 1)),
         m.foto_path, c.texto, c.status, c.membro_id = auth.uid(), c.criado_em
  from public.comentarios_posts c join public.membros m on m.id = c.membro_id
  where c.post_id = p_post
    and exists (select 1 from public.membros eu where eu.id = auth.uid() and eu.boas_vindas_em is not null)
    and (c.status = 'aprovado' or c.membro_id = auth.uid())
  order by c.criado_em;
$$;

-- Fila do painel: quantos comentários esperam aprovação.
create or replace function public.comentarios_para_aprovar() returns int
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'moderacao: sem permissao' using errcode = '42501'; end if;
  return (select count(*) from public.comentarios_posts where status = 'pendente')
       + (select count(*) from public.avaliacoes where status_comentario = 'pendente');
end $$;

revoke execute on function public.avaliar_livro(bigint, int, text) from public, anon;
revoke execute on function public.apagar_minha_avaliacao(bigint)    from public, anon;
revoke execute on function public.avaliacoes_do_livro(bigint)       from public, anon;
revoke execute on function public.comentarios_do_post(bigint)       from public, anon;
revoke execute on function public.comentarios_para_aprovar()        from public, anon;
grant  execute on function public.avaliar_livro(bigint, int, text) to authenticated;
grant  execute on function public.apagar_minha_avaliacao(bigint)    to authenticated;
grant  execute on function public.avaliacoes_do_livro(bigint)       to authenticated;
grant  execute on function public.comentarios_do_post(bigint)       to authenticated;
grant  execute on function public.comentarios_para_aprovar()        to authenticated;
grant  execute on function public.media_do_livro(bigint)            to anon, authenticated;

-- 5. Livro em uso (0012): avaliações também prendem o livro.
create or replace function public.livro_em_uso(p_livro bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.e_admin() then
    raise exception 'livro: sem permissao' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'leituras',   (select count(*) from public.leituras          where livro_id = p_livro),
    'registros',  (select count(*) from public.registros_leitura where livro_id = p_livro),
    'encontros',  (select count(*) from public.encontros         where livro_id = p_livro),
    'avaliacoes', (select count(*) from public.avaliacoes        where livro_id = p_livro));
end $$;
