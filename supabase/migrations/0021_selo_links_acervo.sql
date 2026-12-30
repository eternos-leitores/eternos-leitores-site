-- Eternos Leitores · migração 0021 · selo Eterno Leitor desde janeiro, links do encontro por selo, Acervo e termo v4
-- Revisão 48. Rode no SQL Editor do Supabase inteira, uma vez, logo antes de publicar a versão que usa o selo.
-- Só acrescenta e redefine funções; não apaga dado nenhum. O período grátis deixa de valer (decisão do Cleison,
-- 30/12/2026): extras e Acervo só para quem tem selo válido, e a administração vê tudo.

-- 1. Selo ---------------------------------------------------------------------------------------------------------
create table if not exists public.selos (
  membro_id     uuid primary key references public.membros(id) on delete cascade,
  valido_ate    date not null,
  fundador      boolean not null default false,
  liberado_por  uuid references public.membros(id) on delete set null,
  liberado_em   timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.selos enable row level security;
drop policy if exists selos_ler on public.selos;
create policy selos_ler on public.selos
  for select to authenticated using (membro_id = auth.uid() or public.e_admin());
revoke all on public.selos from anon;
revoke insert, update, delete on public.selos from authenticated;
grant select on public.selos to authenticated;

insert into public.config (chave, valor) values ('limite_fundadores', '30')
  on conflict (chave) do nothing;

-- Acesso aos extras: selo válido (data de Brasília) ou administração. Todas as políticas que já chamam esta
-- função passam a seguir o selo sem mudar nada nelas. fim_periodo_gratis fica no config, sem uso.
create or replace function public.tem_acesso_extras() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    public.e_admin()
    or exists (select 1 from public.selos s
               where s.membro_id = auth.uid()
                 and s.valido_ate >= (now() at time zone 'America/Sao_Paulo')::date));
$$;

-- Liberar ou renovar. Na primeira liberação o membro entra no lote de fundadores enquanto houver vaga; quem já
-- é fundador continua sendo ao renovar, mesmo depois de ficar sem selo.
create or replace function public.liberar_selo(p_membro_id uuid, p_valido_ate date default null)
returns date
language plpgsql security definer set search_path = public as $$
declare
  v_hoje   date := (now() at time zone 'America/Sao_Paulo')::date;
  v_ate    date := coalesce(p_valido_ate, v_hoje + 35);
  v_limite int  := coalesce((select valor::int from public.config where chave = 'limite_fundadores'), 30);
begin
  if not public.e_admin() then raise exception 'Só a administração libera o selo.'; end if;
  if not exists (select 1 from public.membros where id = p_membro_id) then raise exception 'Membro não encontrado.'; end if;
  if v_ate < v_hoje then raise exception 'A validade não pode ser anterior a hoje.'; end if;
  perform pg_advisory_xact_lock(hashtext('selos_fundadores'));
  insert into public.selos (membro_id, valido_ate, fundador, liberado_por)
  values (p_membro_id, v_ate,
          (select count(*) from public.selos where fundador) < v_limite,
          auth.uid())
  on conflict (membro_id) do update
    set valido_ate = excluded.valido_ate, liberado_por = excluded.liberado_por, atualizado_em = now();
  return v_ate;
end;
$$;

-- Tirar: o acesso acaba na hora (validade = ontem). A linha fica, para guardar se a pessoa é fundadora.
create or replace function public.tirar_selo(p_membro_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só a administração tira o selo.'; end if;
  update public.selos
     set valido_ate = (now() at time zone 'America/Sao_Paulo')::date - 1,
         liberado_por = auth.uid(), atualizado_em = now()
   where membro_id = p_membro_id;
end;
$$;

-- Contador do painel: "Fundadores: 12 de 30".
create or replace function public.fundadores_resumo()
returns table (fundadores int, limite int, com_selo_ativo int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só a administração vê o contador.'; end if;
  return query
    select (select count(*)::int from public.selos where fundador),
           coalesce((select valor::int from public.config where chave = 'limite_fundadores'), 30),
           (select count(*)::int from public.selos
             where valido_ate >= (now() at time zone 'America/Sao_Paulo')::date);
end;
$$;

revoke execute on function public.liberar_selo(uuid, date), public.tirar_selo(uuid), public.fundadores_resumo()
  from public, anon;
grant execute on function public.liberar_selo(uuid, date), public.tirar_selo(uuid), public.fundadores_resumo()
  to authenticated;

-- 2. Links do encontro: Meet para quem tem selo, live do YouTube para os demais inscritos ---------------------------
alter table public.encontros_link alter column link_reuniao drop not null;
alter table public.encontros_link add column if not exists link_youtube text;
alter table public.encontros_link drop constraint if exists encontros_link_https;
alter table public.encontros_link drop constraint if exists encontros_link_um_link;
alter table public.encontros_link drop constraint if exists encontros_link_youtube_https;
alter table public.encontros_link
  add constraint encontros_link_https check (link_reuniao is null or link_reuniao ~ '^https://'),
  add constraint encontros_link_youtube_https check (link_youtube is null or link_youtube ~ '^https://'),
  add constraint encontros_link_um_link check (link_reuniao is not null or link_youtube is not null);

-- A tabela passa a ser lida só pela administração (formulário do painel). O site usa links_dos_encontros().
drop policy if exists encontros_link_ler on public.encontros_link;
create policy encontros_link_ler on public.encontros_link
  for select to authenticated using (public.e_admin());

-- Um link por encontro publicado, já escolhido para quem pergunta:
--   selo válido ou admin → Meet (tipo 'meet'); se não houver Meet, a live;
--   inscrito sem selo, encontro aberto → só a live (tipo 'youtube'); encontro extra_pagantes → nada.
create or replace function public.links_dos_encontros()
returns table (encontro_id bigint, tipo text, link text)
language sql stable security definer set search_path = public as $$
  select e.id,
         case when public.tem_acesso_extras() and l.link_reuniao is not null then 'meet' else 'youtube' end,
         case when public.tem_acesso_extras() then coalesce(l.link_reuniao, l.link_youtube) else l.link_youtube end
  from public.encontros e
  join public.encontros_link l on l.encontro_id = e.id
  where auth.uid() is not null
    and e.publicado
    and (e.tipo = 'mensal_aberto' or public.tem_acesso_extras())
    and (case when public.tem_acesso_extras() then coalesce(l.link_reuniao, l.link_youtube) else l.link_youtube end)
        is not null;
$$;
revoke execute on function public.links_dos_encontros() from public, anon;
grant execute on function public.links_dos_encontros() to authenticated;

-- 3. Acervo -------------------------------------------------------------------------------------------------------
create table if not exists public.acervo_itens (
  id                     bigint generated always as identity primary key,
  tipo                   text not null check (tipo in ('gravacao', 'transcricao', 'material')),
  titulo                 text not null check (char_length(btrim(titulo)) between 1 and 120),
  encontro_id            bigint references public.encontros(id) on delete set null,
  livro_id               bigint references public.livros(id) on delete set null,
  drive_file_id          text check (drive_file_id ~ '^[A-Za-z0-9_-]{10,100}$'),
  mime                   text check (mime is null or mime ~ '^[a-z]+/[a-z0-9.+-]+$'),
  texto                  text check (texto is null or char_length(texto) <= 500000),
  conferido_autorizacao  boolean not null default false,
  publicado              boolean not null default false,
  criado_por             uuid references public.membros(id) on delete set null,
  criado_em              timestamptz not null default now(),
  atualizado_em          timestamptz not null default now(),
  busca                  tsvector generated always as
                           (to_tsvector('portuguese', coalesce(titulo, '') || ' ' || coalesce(texto, ''))) stored,
  constraint acervo_arquivo check (tipo = 'transcricao' or drive_file_id is not null),
  constraint acervo_texto   check (tipo <> 'transcricao' or (texto is not null and char_length(btrim(texto)) > 0)),
  constraint acervo_conferido check (not publicado or tipo = 'material' or conferido_autorizacao)
);
create index if not exists acervo_busca on public.acervo_itens using gin (busca);
create index if not exists acervo_encontro on public.acervo_itens (encontro_id);
drop trigger if exists acervo_atualizado on public.acervo_itens;
create trigger acervo_atualizado before update on public.acervo_itens
  for each row execute function public.tocar_atualizado_em();

alter table public.acervo_itens enable row level security;
drop policy if exists acervo_ler on public.acervo_itens;
drop policy if exists acervo_admin_inserir on public.acervo_itens;
drop policy if exists acervo_admin_editar on public.acervo_itens;
drop policy if exists acervo_admin_apagar on public.acervo_itens;
create policy acervo_ler on public.acervo_itens
  for select to authenticated using ((publicado and public.tem_acesso_extras()) or public.e_admin());
create policy acervo_admin_inserir on public.acervo_itens
  for insert to authenticated with check (public.e_admin());
create policy acervo_admin_editar on public.acervo_itens
  for update to authenticated using (public.e_admin()) with check (public.e_admin());
create policy acervo_admin_apagar on public.acervo_itens
  for delete to authenticated using (public.e_admin());
revoke all on public.acervo_itens from anon;
grant select, insert, update, delete on public.acervo_itens to authenticated;

-- Busca nas transcrições. security invoker: a política acima decide o que cada um vê.
create or replace function public.buscar_acervo(p_termo text)
returns table (id bigint, tipo text, titulo text, encontro_id bigint, livro_id bigint, trecho text)
language sql stable security invoker set search_path = public as $$
  select a.id, a.tipo, a.titulo, a.encontro_id, a.livro_id,
         ts_headline('portuguese', coalesce(a.texto, a.titulo), websearch_to_tsquery('portuguese', p_termo),
                     'MaxWords=30, MinWords=10, StartSel=«, StopSel=»')
  from public.acervo_itens a
  where char_length(btrim(coalesce(p_termo, ''))) >= 2
    and a.busca @@ websearch_to_tsquery('portuguese', p_termo)
  order by ts_rank(a.busca, websearch_to_tsquery('portuguese', p_termo)) desc
  limit 30;
$$;
revoke execute on function public.buscar_acervo(text) from public, anon;
grant execute on function public.buscar_acervo(text) to authenticated;

update public.modulos set ligado = true, exige_selo = true where chave = 'acervo';
update public.modulos set ligado = true where chave = 'selo';

-- 4. Termo versão 4 (parte 1 e parte 3 novas): todos aceitam de novo com o aviso já aprovado -----------------------
update public.config set valor = '4' where chave in ('versao_termos', 'versao_consentimento');
