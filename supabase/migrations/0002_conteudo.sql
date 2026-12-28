-- Eternos Leitores · migração 0002 · conteúdo (livros, encontros, calendário de leitura)

create table public.livros (
  id             bigint generated always as identity primary key,
  slug           text not null unique,
  titulo         text not null,
  autor          text not null,
  editora        text,
  paginas        int check (paginas > 0),
  capa_url       text,
  sinopse        text,          -- texto próprio, reescrito; nunca a sinopse da editora copiada
  sinopse_fonte  text,          -- ex.: "Baseada na sinopse da editora X"
  link_amazon    text,
  link_afiliado  boolean not null default false,
  semestre       text not null default '2027-1',
  ordem          int not null default 0,
  situacao       text not null default 'planejado' check (situacao in ('planejado', 'atual', 'lido')),
  publicado      boolean not null default false,
  atualizado_em  timestamptz not null default now()
);

create table public.encontros (
  id           bigint generated always as identity primary key,
  livro_id     bigint references public.livros(id),
  inicio       timestamptz not null,
  duracao_min  int not null default 90 check (duracao_min > 0),
  tipo         text not null default 'mensal_aberto' check (tipo in ('mensal_aberto', 'extra_pagantes')),
  titulo       text,
  trecho       text,           -- até onde ler para este encontro, em texto livre
  publicado    boolean not null default false,
  constraint encontros_livro_inicio unique (livro_id, inicio)
);
create index encontros_inicio on public.encontros (inicio);

-- Link da reunião separado, para a página pública mostrar o encontro sem o link.
create table public.encontros_link (
  encontro_id   bigint primary key references public.encontros(id) on delete cascade,
  link_reuniao  text not null
);

create table public.calendario_leitura (
  id           bigint generated always as identity primary key,
  livro_id     bigint not null references public.livros(id) on delete cascade,
  data_limite  date not null,
  ate          text not null,   -- ex.: "capítulo 10" ou "página 120"
  ate_pagina   int check (ate_pagina > 0),
  encontro_id  bigint references public.encontros(id),
  constraint calendario_livro_limite unique (livro_id, data_limite)
);
create index calendario_livro_data on public.calendario_leitura (livro_id, data_limite);

alter table public.livros             enable row level security;
alter table public.encontros          enable row level security;
alter table public.encontros_link     enable row level security;
alter table public.calendario_leitura enable row level security;

create policy livros_ler on public.livros
  for select to anon, authenticated using (publicado or public.e_admin());
create policy encontros_ler on public.encontros
  for select to anon, authenticated using (publicado or public.e_admin());
create policy calendario_ler on public.calendario_leitura
  for select to anon, authenticated
  using (exists (select 1 from public.livros l where l.id = livro_id and l.publicado) or public.e_admin());
create policy encontros_link_ler on public.encontros_link
  for select to authenticated
  using (exists (select 1 from public.encontros e
                 where e.id = encontro_id and e.publicado
                   and (e.tipo = 'mensal_aberto' or public.tem_acesso_extras()))
         or public.e_admin());

revoke insert, update, delete on public.livros, public.encontros, public.encontros_link, public.calendario_leitura
  from anon, authenticated;
grant select on public.livros, public.encontros, public.calendario_leitura to anon, authenticated;
grant select on public.encontros_link to authenticated;
revoke all on public.encontros_link from anon;
