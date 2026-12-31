-- Eternos Leitores · migração 0028 · biblioteca pessoal de quem assina e termo versão 7 (revisão 68)
-- Pedido da Karoline, aprovado pelo Cleison (31/12/2026): quem tem selo válido cadastra os próprios livros e acompanha
-- a leitura deles como na curadoria (página atual, histórico, Concluí, Abandonei, nota). Só a própria pessoa vê, nem a
-- administração lê os livros (vê só a contagem). A nota não entra em média nenhuma; livro pessoal não conta pontos.
-- Selo vencido: os livros continuam visíveis para a pessoa, mas ela não adiciona, não edita, não registra e não dá
-- nota (pode tirar). Até 200 livros por pessoa. Busca de capa para assinante: até 15 por dia (cota do Google Books).
-- Rode depois da 0027 (a 0025 não roda), logo antes do push da versão com a biblioteca. Pode rodar de novo.

-- 1. Livros ---------------------------------------------------------------------------------------------------------
create table if not exists public.livros_pessoais (
  id            bigint generated always as identity primary key,
  membro_id     uuid not null references public.membros(id) on delete cascade,
  titulo        text not null check (char_length(btrim(titulo)) between 1 and 200),
  autor         text not null check (char_length(btrim(autor)) between 1 and 160),
  paginas       int check (paginas is null or paginas between 1 and 20000),
  capa_url      text check (capa_url is null or (capa_url ~ '^https://[^\s"<>]+$' and char_length(capa_url) <= 600)),
  capa_fonte    text check (capa_fonte is null or capa_fonte in ('google_books', 'open_library')),
  situacao      text not null default 'lendo' check (situacao in ('lendo', 'concluido', 'abandonado')),
  pagina_atual  int not null default 0 check (pagina_atual >= 0),
  nota          smallint check (nota is null or nota between 1 and 5),
  concluido_em  timestamptz,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint livros_pessoais_pagina check (paginas is null or pagina_atual <= paginas),
  constraint livros_pessoais_nota check (nota is null or situacao = 'concluido')
);
create index if not exists livros_pessoais_membro on public.livros_pessoais (membro_id, atualizado_em desc);

create table if not exists public.registros_pessoais (
  id               bigint generated always as identity primary key,
  livro_pessoal_id bigint not null references public.livros_pessoais(id) on delete cascade,
  membro_id        uuid not null references public.membros(id) on delete cascade,
  pagina           int not null check (pagina >= 0),
  registrado_em    timestamptz not null default now()
);
create index if not exists registros_pessoais_livro on public.registros_pessoais (livro_pessoal_id, registrado_em desc);

alter table public.livros_pessoais    enable row level security;
alter table public.registros_pessoais enable row level security;
drop policy if exists livros_pessoais_ler on public.livros_pessoais;
drop policy if exists registros_pessoais_ler on public.registros_pessoais;
create policy livros_pessoais_ler on public.livros_pessoais
  for select to authenticated using (membro_id = auth.uid());
create policy registros_pessoais_ler on public.registros_pessoais
  for select to authenticated using (membro_id = auth.uid());
revoke all on public.livros_pessoais, public.registros_pessoais from anon, authenticated;
grant select on public.livros_pessoais, public.registros_pessoais to authenticated;

-- 2. Escrita só pelas funções ---------------------------------------------------------------------------------------
create or replace function public.exigir_selo_biblioteca() returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta.' using errcode = '28000';
  end if;
  if not public.tem_acesso_extras() then
    raise exception 'A biblioteca pessoal é de quem tem o selo Eterno Leitor.' using errcode = '42501';
  end if;
  return auth.uid();
end $$;
revoke execute on function public.exigir_selo_biblioteca() from public, anon, authenticated;

create or replace function public.adicionar_livro_pessoal(p_titulo text, p_autor text, p_paginas int default null,
                                                          p_capa_url text default null, p_capa_fonte text default null)
returns public.livros_pessoais
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.exigir_selo_biblioteca(); v_linha public.livros_pessoais;
begin
  perform pg_advisory_xact_lock(hashtext('livros_pessoais:' || v_uid::text));
  if (select count(*) from public.livros_pessoais where membro_id = v_uid) >= 200 then
    raise exception 'limite_200' using errcode = '54000';
  end if;
  insert into public.livros_pessoais (membro_id, titulo, autor, paginas, capa_url, capa_fonte)
  values (v_uid, btrim(p_titulo), btrim(p_autor), p_paginas, nullif(btrim(p_capa_url), ''), p_capa_fonte)
  returning * into v_linha;
  return v_linha;
end $$;

create or replace function public.editar_livro_pessoal(p_id bigint, p_titulo text, p_autor text, p_paginas int default null,
                                                       p_capa_url text default null, p_capa_fonte text default null)
returns public.livros_pessoais
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.exigir_selo_biblioteca(); v_linha public.livros_pessoais;
begin
  update public.livros_pessoais
     set titulo = btrim(p_titulo), autor = btrim(p_autor), paginas = p_paginas,
         capa_url = nullif(btrim(p_capa_url), ''), capa_fonte = p_capa_fonte, atualizado_em = now()
   where id = p_id and membro_id = v_uid
  returning * into v_linha;
  if not found then raise exception 'Livro não encontrado.' using errcode = 'P0002'; end if;
  return v_linha;
end $$;

create or replace function public.registrar_leitura_pessoal(p_id bigint, p_pagina int, p_situacao text default null)
returns public.livros_pessoais
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.exigir_selo_biblioteca(); v_paginas int; v_sit text; v_ultima int;
        v_linha public.livros_pessoais;
begin
  select paginas into v_paginas from public.livros_pessoais where id = p_id and membro_id = v_uid for update;
  if not found then raise exception 'Livro não encontrado.' using errcode = 'P0002'; end if;
  if p_pagina is null or p_pagina < 0 or (v_paginas is not null and p_pagina > v_paginas) then
    raise exception 'Página fora do livro (0 a %).', coalesce(v_paginas::text, '?') using errcode = '22023';
  end if;
  if p_situacao is not null and p_situacao not in ('lendo', 'concluido', 'abandonado') then
    raise exception 'Situação inválida.' using errcode = '22023';
  end if;
  v_sit := coalesce(p_situacao, case when v_paginas is not null and p_pagina = v_paginas then 'concluido' else 'lendo' end);
  update public.livros_pessoais
     set situacao = v_sit, pagina_atual = p_pagina,
         concluido_em = case when v_sit = 'concluido' then coalesce(concluido_em, now()) end,
         nota = case when v_sit = 'concluido' then nota end,
         atualizado_em = now()
   where id = p_id
  returning * into v_linha;
  select pagina into v_ultima from public.registros_pessoais
   where livro_pessoal_id = p_id order by registrado_em desc, id desc limit 1;
  if v_ultima is distinct from p_pagina then
    insert into public.registros_pessoais (livro_pessoal_id, membro_id, pagina) values (p_id, v_uid, p_pagina);
  end if;
  return v_linha;
end $$;

create or replace function public.avaliar_livro_pessoal(p_id bigint, p_nota int)
returns public.livros_pessoais
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.exigir_selo_biblioteca(); v_linha public.livros_pessoais;
begin
  if p_nota is not null and p_nota not between 1 and 5 then
    raise exception 'Nota de 1 a 5.' using errcode = '22023';
  end if;
  update public.livros_pessoais set nota = p_nota, atualizado_em = now()
   where id = p_id and membro_id = v_uid and situacao = 'concluido'
  returning * into v_linha;
  if not found then raise exception 'Marque Concluí para dar nota.' using errcode = 'P0002'; end if;
  return v_linha;
end $$;

-- Tirar vale mesmo com o selo vencido: os dados são da pessoa.
create or replace function public.tirar_livro_pessoal(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode = '28000'; end if;
  delete from public.livros_pessoais where id = p_id and membro_id = auth.uid();
  if not found then raise exception 'Livro não encontrado.' using errcode = 'P0002'; end if;
end $$;

-- Painel: só a contagem por membro, nunca os livros.
create or replace function public.contagem_bibliotecas() returns table (membro_id uuid, livros bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só a administração.' using errcode = '42501'; end if;
  return query select l.membro_id, count(*) from public.livros_pessoais l group by l.membro_id;
end $$;

-- 3. Busca de capa para quem assina -----------------------------------------------------------------------------------
create table if not exists public.buscas_capa (
  membro_id uuid not null references public.membros(id) on delete cascade,
  dia       date not null,
  total     int not null default 0,
  primary key (membro_id, dia)
);
alter table public.buscas_capa enable row level security;
revoke all on public.buscas_capa from anon, authenticated;

-- O Worker chama com o token da pessoa antes de buscar. Admin: sempre true, sem contar. Assinante: conta e libera até 15
-- por dia (horário de Brasília). Sem selo: false.
create or replace function public.usar_busca_capa() returns boolean
language plpgsql security definer set search_path = public as $$
declare v_dia date := (now() at time zone 'America/Sao_Paulo')::date; v_total int;
begin
  if auth.uid() is null then return false; end if;
  if public.e_admin() then return true; end if;
  if not public.tem_acesso_extras() then return false; end if;
  insert into public.buscas_capa as b (membro_id, dia, total) values (auth.uid(), v_dia, 1)
  on conflict (membro_id, dia) do update set total = b.total + 1
  returning total into v_total;
  delete from public.buscas_capa where dia < v_dia - 7;
  return v_total <= 15;
end $$;

revoke execute on function public.adicionar_livro_pessoal(text, text, int, text, text),
                           public.editar_livro_pessoal(bigint, text, text, int, text, text),
                           public.registrar_leitura_pessoal(bigint, int, text),
                           public.avaliar_livro_pessoal(bigint, int),
                           public.tirar_livro_pessoal(bigint),
                           public.contagem_bibliotecas(),
                           public.usar_busca_capa() from public, anon;
grant execute on function public.adicionar_livro_pessoal(text, text, int, text, text),
                          public.editar_livro_pessoal(bigint, text, text, int, text, text),
                          public.registrar_leitura_pessoal(bigint, int, text),
                          public.avaliar_livro_pessoal(bigint, int),
                          public.tirar_livro_pessoal(bigint),
                          public.contagem_bibliotecas(),
                          public.usar_busca_capa() to authenticated;

-- 4. Termo versão 7 (biblioteca pessoal em "O que o site guarda" e "Quem vê o quê"): todos aceitam de novo -----------
update public.config set valor = '7' where chave in ('versao_termos', 'versao_consentimento');
