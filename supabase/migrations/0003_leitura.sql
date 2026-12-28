-- Eternos Leitores · migração 0003 · registro de leitura

create table public.leituras (
  membro_id     uuid not null references public.membros(id) on delete cascade,
  livro_id      bigint not null references public.livros(id),
  situacao      text not null default 'lendo' check (situacao in ('lendo', 'concluido', 'abandonado')),
  pagina_atual  int not null default 0 check (pagina_atual >= 0),
  iniciado_em   timestamptz not null default now(),
  concluido_em  timestamptz,
  atualizado_em timestamptz not null default now(),
  primary key (membro_id, livro_id)
);

-- Histórico: base do ranking de fevereiro. Só insere.
create table public.registros_leitura (
  id             bigint generated always as identity primary key,
  membro_id      uuid not null references public.membros(id) on delete cascade,
  livro_id       bigint not null references public.livros(id),
  pagina         int not null check (pagina >= 0),
  registrado_em  timestamptz not null default now()
);
create index registros_membro_livro on public.registros_leitura (membro_id, livro_id, registrado_em desc);
create index registros_livro_data   on public.registros_leitura (livro_id, registrado_em);

alter table public.leituras          enable row level security;
alter table public.registros_leitura enable row level security;

create policy leituras_ler     on public.leituras for select to authenticated using (membro_id = auth.uid() or public.e_admin());
create policy registros_ler    on public.registros_leitura for select to authenticated using (membro_id = auth.uid() or public.e_admin());

-- Escrita só pela função abaixo (valida página e grava as duas tabelas juntas).
revoke all on public.leituras, public.registros_leitura from anon;
revoke insert, update, delete on public.leituras, public.registros_leitura from authenticated;
grant select on public.leituras, public.registros_leitura to authenticated;

create or replace function public.registrar_leitura(p_livro_id bigint, p_pagina int, p_situacao text default null)
returns public.leituras
language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_paginas int;
  v_sit     text;
  v_ultima  int;
  v_linha   public.leituras;
begin
  if v_uid is null then
    raise exception 'Entre na sua conta para registrar a leitura.' using errcode = '28000';
  end if;
  select paginas into v_paginas from public.livros where id = p_livro_id and publicado;
  if not found then
    raise exception 'Livro não encontrado.' using errcode = 'P0002';
  end if;
  if p_pagina is null or p_pagina < 0 or (v_paginas is not null and p_pagina > v_paginas) then
    raise exception 'Página fora do livro (0 a %).', coalesce(v_paginas::text, '?') using errcode = '22023';
  end if;
  if p_situacao is not null and p_situacao not in ('lendo', 'concluido', 'abandonado') then
    raise exception 'Situação inválida.' using errcode = '22023';
  end if;
  v_sit := coalesce(p_situacao, case when v_paginas is not null and p_pagina = v_paginas then 'concluido' else 'lendo' end);

  insert into public.leituras as l (membro_id, livro_id, situacao, pagina_atual, concluido_em, atualizado_em)
  values (v_uid, p_livro_id, v_sit, p_pagina, case when v_sit = 'concluido' then now() end, now())
  on conflict (membro_id, livro_id) do update
    set situacao      = excluded.situacao,
        pagina_atual  = excluded.pagina_atual,
        concluido_em  = case when excluded.situacao = 'concluido' then coalesce(l.concluido_em, now()) else null end,
        atualizado_em = now()
  returning * into v_linha;

  -- Não grava histórico repetido (mesma página que o último registro).
  select pagina into v_ultima from public.registros_leitura
   where membro_id = v_uid and livro_id = p_livro_id
   order by registrado_em desc, id desc limit 1;
  if v_ultima is distinct from p_pagina then
    insert into public.registros_leitura (membro_id, livro_id, pagina) values (v_uid, p_livro_id, p_pagina);
  end if;

  return v_linha;
end;
$$;

revoke execute on function public.registrar_leitura(bigint, int, text) from public, anon;
grant execute on function public.registrar_leitura(bigint, int, text) to authenticated;
