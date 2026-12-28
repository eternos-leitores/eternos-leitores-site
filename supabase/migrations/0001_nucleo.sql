-- Eternos Leitores · migração 0001 · núcleo (membros, consentimentos, config, módulos)
-- Só aditiva. Nunca edite depois de aplicada em produção: crie a próxima.

create table public.membros (
  id               uuid primary key references auth.users(id) on delete cascade,
  email            text not null unique,
  nome             text,
  apelido          text,
  aparece_ranking  boolean not null default true,
  papel            text not null default 'membro' check (papel in ('membro', 'admin')),
  boas_vindas_em   timestamptz,
  criado_em        timestamptz not null default now()
);

create table public.config (
  chave  text primary key,
  valor  text not null
);

insert into public.config (chave, valor) values
  ('fim_periodo_gratis',   '2027-02-28'),  -- último dia com tudo liberado (horário de Brasília)
  ('versao_termos',        '1'),
  ('versao_consentimento', '1');

create table public.modulos (
  chave       text primary key,
  nome        text not null,
  ligado      boolean not null default false,
  exige_selo  boolean not null default false
);

insert into public.modulos (chave, nome, ligado, exige_selo) values
  ('biblioteca', 'Biblioteca',           true,  false),
  ('leitura',    'Registro de leitura',  true,  false),
  ('calendario', 'Calendários',          true,  false),
  ('ranking',    'Ranking',              false, false),  -- fevereiro
  ('acervo',     'Acervo',               false, true),   -- fevereiro
  ('selo',       'Selo Eterno Leitor',   false, false),  -- março
  ('votacao',    'Votação de livros',    false, true);   -- maio

-- Histórico de consentimento: só insere. Revogar = nova linha com aceito = false.
create table public.consentimentos (
  id             bigint generated always as identity primary key,
  membro_id      uuid not null references public.membros(id) on delete cascade,
  tipo           text not null check (tipo in ('termos', 'gravacao', 'transcricao')),
  aceito         boolean not null,
  versao_texto   text not null,
  registrado_em  timestamptz not null default now()
);
create index consentimentos_membro_tipo on public.consentimentos (membro_id, tipo, registrado_em desc);

-- Estado atual de cada consentimento (a linha mais recente por membro e tipo).
create view public.consentimento_atual with (security_invoker = true) as
  select distinct on (membro_id, tipo) membro_id, tipo, aceito, versao_texto, registrado_em
  from public.consentimentos
  order by membro_id, tipo, registrado_em desc, id desc;

-- Funções de acesso. security definer para poderem ler membros/config sem depender das políticas.
create or replace function public.e_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membros where id = auth.uid() and papel = 'admin');
$$;

-- v1: extras liberados até o fim do período grátis. A migração do selo (março) redefine esta função
-- para "período grátis OU selo válido". As políticas só chamam a função, então nada mais muda.
create or replace function public.tem_acesso_extras() returns boolean
language sql stable security definer set search_path = public as $$
  select (now() at time zone 'America/Sao_Paulo')::date
         <= (select valor::date from public.config where chave = 'fim_periodo_gratis');
$$;

-- Cria o membro quando a conta nasce (Google ou código por e-mail).
create or replace function public.criar_membro() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.membros (id, email, nome)
  values (new.id,
          lower(new.email),
          coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger ao_criar_usuario
  after insert on auth.users
  for each row execute function public.criar_membro();

-- RLS
alter table public.membros        enable row level security;
alter table public.config         enable row level security;
alter table public.modulos        enable row level security;
alter table public.consentimentos enable row level security;

create policy membros_ler on public.membros
  for select to authenticated using (id = auth.uid() or public.e_admin());
create policy membros_editar_proprio on public.membros
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- O membro só altera estas colunas (papel e e-mail ficam fora do alcance dele).
revoke all on public.membros from anon;
revoke insert, update, delete on public.membros from authenticated;
grant select on public.membros to authenticated;
grant update (nome, apelido, aparece_ranking, boas_vindas_em) on public.membros to authenticated;

create policy config_ler  on public.config  for select to anon, authenticated using (true);
create policy modulos_ler on public.modulos for select to anon, authenticated using (true);
revoke insert, update, delete on public.config, public.modulos from anon, authenticated;
grant select on public.config, public.modulos to anon, authenticated;

create policy consent_ler on public.consentimentos
  for select to authenticated using (membro_id = auth.uid() or public.e_admin());
create policy consent_inserir on public.consentimentos
  for insert to authenticated with check (membro_id = auth.uid());
revoke update, delete on public.consentimentos from anon, authenticated;
revoke all on public.consentimentos from anon;
grant select, insert on public.consentimentos to authenticated;
grant select on public.consentimento_atual to authenticated;
revoke all on public.consentimento_atual from anon;

revoke execute on function public.criar_membro() from public, anon, authenticated;
