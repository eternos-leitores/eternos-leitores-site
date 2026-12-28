-- Eternos Leitores · migração 0005 · painel da Karoline, blog, redes e avisos (revisão 3 das instruções)
-- Só aditiva. Depende de 0001 a 0004. Nada aqui dá a um membro comum poder de escrita em conteúdo:
-- toda escrita nova passa por e_admin(), e papel 'admin' só se dá pelo SQL Editor.

-- 1. Painel: o admin grava livros, encontros, links das reuniões e calendário de leitura ---------------------

alter table public.livros
  add column isbn       text,
  add column capa_fonte text check (capa_fonte in ('google_books', 'open_library', 'upload', 'outra')),
  add constraint livros_capa_https check (capa_url is null or capa_url ~ '^https://'),
  add constraint livros_amazon_https check (link_amazon is null or link_amazon ~ '^https://'),
  add constraint livros_isbn_formato check (isbn is null or isbn ~ '^[0-9]{9}[0-9X]$|^[0-9]{13}$');

-- Só um livro do mês por vez. Para trocar, use definir_livro_do_mes(), que faz as duas mudanças juntas.
create unique index livros_um_atual on public.livros ((true)) where situacao = 'atual';

alter table public.encontros_link
  add constraint encontros_link_https check (link_reuniao ~ '^https://');

create or replace function public.tocar_atualizado_em() returns trigger
language plpgsql set search_path = public as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;
create trigger livros_atualizado_em before update on public.livros
  for each row execute function public.tocar_atualizado_em();

create policy livros_admin_inserir on public.livros for insert to authenticated with check (public.e_admin());
create policy livros_admin_editar  on public.livros for update to authenticated using (public.e_admin()) with check (public.e_admin());
create policy livros_admin_apagar  on public.livros for delete to authenticated using (public.e_admin());

create policy encontros_admin_inserir on public.encontros for insert to authenticated with check (public.e_admin());
create policy encontros_admin_editar  on public.encontros for update to authenticated using (public.e_admin()) with check (public.e_admin());
create policy encontros_admin_apagar  on public.encontros for delete to authenticated using (public.e_admin());

create policy links_admin_inserir on public.encontros_link for insert to authenticated with check (public.e_admin());
create policy links_admin_editar  on public.encontros_link for update to authenticated using (public.e_admin()) with check (public.e_admin());
create policy links_admin_apagar  on public.encontros_link for delete to authenticated using (public.e_admin());

create policy calendario_admin_inserir on public.calendario_leitura for insert to authenticated with check (public.e_admin());
create policy calendario_admin_editar  on public.calendario_leitura for update to authenticated using (public.e_admin()) with check (public.e_admin());
create policy calendario_admin_apagar  on public.calendario_leitura for delete to authenticated using (public.e_admin());

grant insert, update, delete on public.livros, public.encontros, public.encontros_link, public.calendario_leitura
  to authenticated;

-- Troca o livro do mês numa só operação: o anterior vira 'lido', o escolhido vira 'atual' e fica publicado.
create or replace function public.definir_livro_do_mes(p_livro_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin() then
    raise exception 'Só a administração do clube troca o livro do mês.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.livros where id = p_livro_id) then
    raise exception 'Livro não encontrado.' using errcode = 'P0002';
  end if;
  update public.livros set situacao = 'lido' where situacao = 'atual' and id <> p_livro_id;
  update public.livros set situacao = 'atual', publicado = true where id = p_livro_id;
end;
$$;
revoke execute on function public.definir_livro_do_mes(bigint) from public, anon;
grant execute on function public.definir_livro_do_mes(bigint) to authenticated;

-- 2. Blog (a "newsletter" interna do clube) ------------------------------------------------------------------

create table public.posts (
  id             bigint generated always as identity primary key,
  slug           text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  titulo         text not null check (length(titulo) between 1 and 160),
  resumo         text check (length(resumo) <= 300),
  corpo          text not null default '',   -- Markdown; o site converte e limpa (DOMPurify) antes de mostrar
  capa_url       text check (capa_url is null or capa_url ~ '^https://'),
  midia_url      text,                       -- vídeo ou post de rede para incorporar; mesma regra de incorporacoes
  visibilidade   text not null default 'publico' check (visibilidade in ('publico', 'membros', 'extras')),
  publicado      boolean not null default false,
  publicado_em   timestamptz,                -- no futuro = agendado
  autor_id       uuid references public.membros(id) on delete set null,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  constraint posts_publicado_tem_data check (not publicado or publicado_em is not null),
  constraint posts_midia_permitida check (
    midia_url is null or midia_url ~ '^https://(www\.|m\.)?(youtube\.com|youtu\.be|instagram\.com|tiktok\.com)/')
);
create index posts_publicados on public.posts (publicado_em desc) where publicado;
create trigger posts_atualizado_em before update on public.posts
  for each row execute function public.tocar_atualizado_em();

alter table public.posts enable row level security;
revoke all on public.posts from anon, authenticated;
grant select on public.posts to anon, authenticated;
grant insert, update, delete on public.posts to authenticated;

create policy posts_ler on public.posts for select to anon, authenticated using (
  (publicado and publicado_em <= now() and (
     visibilidade = 'publico'
     or (visibilidade = 'membros' and auth.uid() is not null)
     or (visibilidade = 'extras'  and auth.uid() is not null and public.tem_acesso_extras())))
  or public.e_admin());
create policy posts_admin_inserir on public.posts for insert to authenticated with check (public.e_admin());
create policy posts_admin_editar  on public.posts for update to authenticated using (public.e_admin()) with check (public.e_admin());
create policy posts_admin_apagar  on public.posts for delete to authenticated using (public.e_admin());

-- Aviso de "post novo" no site: o membro grava quando viu os posts pela última vez.
alter table public.membros add column posts_vistos_em timestamptz;
grant update (posts_vistos_em) on public.membros to authenticated;

-- 3. Redes: vídeos e posts do YouTube, Instagram e TikTok incorporados por link ----------------------------------

create table public.incorporacoes (
  id         bigint generated always as identity primary key,
  plataforma text not null check (plataforma in ('youtube', 'instagram', 'tiktok')),
  url        text not null,
  titulo     text check (length(titulo) <= 160),
  livro_id   bigint references public.livros(id) on delete set null,   -- opcional: aparece na página do livro
  ordem      int not null default 0,
  publicado  boolean not null default false,
  criado_em  timestamptz not null default now(),
  constraint incorporacoes_url_plataforma check (
       (plataforma = 'youtube'   and url ~ '^https://(www\.|m\.)?(youtube\.com/(watch\?v=|shorts/|live/)|youtu\.be/)[A-Za-z0-9_-]{11}')
    or (plataforma = 'instagram' and url ~ '^https://(www\.)?instagram\.com/(p|reel)/[A-Za-z0-9_-]+/?')
    or (plataforma = 'tiktok'    and url ~ '^https://(www\.)?tiktok\.com/@[A-Za-z0-9_.]+/video/[0-9]+'))
);
alter table public.incorporacoes enable row level security;
revoke all on public.incorporacoes from anon, authenticated;
grant select on public.incorporacoes to anon, authenticated;
grant insert, update, delete on public.incorporacoes to authenticated;
create policy incorporacoes_ler on public.incorporacoes for select to anon, authenticated using (publicado or public.e_admin());
create policy incorporacoes_admin_inserir on public.incorporacoes for insert to authenticated with check (public.e_admin());
create policy incorporacoes_admin_editar  on public.incorporacoes for update to authenticated using (public.e_admin()) with check (public.e_admin());
create policy incorporacoes_admin_apagar  on public.incorporacoes for delete to authenticated using (public.e_admin());

-- Endereços dos perfis e a playlist da página inicial. O admin edita só estas chaves; o resto de config
-- (período grátis e versões dos textos) continua só pelo SQL Editor.
insert into public.config (chave, valor) values
  ('rede_instagram',       ''),   -- ex.: https://www.instagram.com/<perfil>/
  ('rede_tiktok',          ''),   -- ex.: https://www.tiktok.com/@<perfil>
  ('rede_youtube',         ''),   -- ex.: https://www.youtube.com/@<canal>
  ('youtube_playlist_inicio', ''),-- só o ID da playlist (PL…), nunca a URL inteira
  ('youtube_canal_id',     '')    -- UC…, para "últimos vídeos"
on conflict (chave) do nothing;

grant update (valor) on public.config to authenticated;
create policy config_admin_editar_redes on public.config for update to authenticated
  using (public.e_admin() and (chave like 'rede\_%' or chave like 'youtube\_%'))
  with check (public.e_admin() and (chave like 'rede\_%' or chave like 'youtube\_%')
              and (valor = ''
                   or (chave = 'rede_instagram' and valor ~ '^https://(www\.)?instagram\.com/[A-Za-z0-9_.]+/?$')
                   or (chave = 'rede_tiktok'    and valor ~ '^https://(www\.)?tiktok\.com/@[A-Za-z0-9_.]+/?$')
                   or (chave = 'rede_youtube'   and valor ~ '^https://(www\.)?youtube\.com/(@[A-Za-z0-9_.-]+|channel/UC[A-Za-z0-9_-]{22})/?$')
                   or (chave = 'youtube_playlist_inicio' and valor ~ '^[A-Za-z0-9_-]{10,64}$')
                   or (chave = 'youtube_canal_id' and valor ~ '^UC[A-Za-z0-9_-]{22}$')));

-- 4. Aviso de post novo por e-mail (módulo pronto e DESLIGADO até haver domínio e serviço de envio) --------------

alter table public.consentimentos drop constraint consentimentos_tipo_check;
alter table public.consentimentos add constraint consentimentos_tipo_check
  check (tipo in ('termos', 'gravacao', 'transcricao', 'avisos_email'));

-- Registro dos envios; quem envia é a Edge Function com a chave secreta, nunca o navegador.
create table public.avisos_envios (
  id            bigint generated always as identity primary key,
  post_id       bigint not null references public.posts(id) on delete cascade,
  solicitado_por uuid references public.membros(id) on delete set null,
  solicitado_em timestamptz not null default now(),
  enviados      int,
  falhas        int,
  concluido_em  timestamptz,
  constraint avisos_um_por_post unique (post_id)
);
alter table public.avisos_envios enable row level security;
revoke all on public.avisos_envios from anon, authenticated;
grant select on public.avisos_envios to authenticated;
create policy avisos_admin_ler on public.avisos_envios for select to authenticated using (public.e_admin());

-- 5. Módulos novos ----------------------------------------------------------------------------------------------

insert into public.modulos (chave, nome, ligado, exige_selo) values
  ('painel',          'Painel da administração',            true,  false),
  ('blog',            'Blog do clube',                      true,  false),
  ('redes',           'Links das redes e playlist',         true,  false),
  ('incorporacoes',   'Vídeos e posts incorporados',        true,  false),
  ('videos_recentes', 'Últimos vídeos do YouTube',          true,  false),
  ('feed_redes',      'Feed automático Instagram e TikTok', false, false),  -- depende de app e aprovação da Meta e do TikTok
  ('aviso_email',     'Aviso de post novo por e-mail',      false, false)   -- depende de domínio e serviço de envio
on conflict (chave) do nothing;
