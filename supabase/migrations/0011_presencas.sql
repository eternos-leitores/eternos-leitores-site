-- Eternos Leitores · migração 0011 · confirmação de presença nos encontros (revisão 15)
-- Só aditiva. Depende de 0001 a 0010.
-- Regras (pedido do Cleison em 28/12/2026):
--   * abre 7 dias antes do início do encontro e fecha quando ele começa;
--   * só quem entrou e concluiu as boas-vindas; encontro extra_pagantes só para quem tem acesso aos extras;
--   * a lista "Quem vai" mostra apelido, ou o primeiro nome, e só para quem confirmou (e para a administração);
--   * nunca mostra e-mail a outro membro; a administração vê a lista completa no painel.

create table public.presencas (
  encontro_id    bigint      not null references public.encontros(id) on delete cascade,
  membro_id      uuid        not null references public.membros(id)   on delete cascade,
  confirmado_em  timestamptz not null default now(),
  primary key (encontro_id, membro_id)
);
create index presencas_membro on public.presencas (membro_id);

alter table public.presencas enable row level security;
-- Ninguém grava direto na tabela: só pelas funções abaixo, que conferem a janela e o acesso.
revoke all on public.presencas from anon, authenticated;
grant select on public.presencas to authenticated;
create policy presencas_ler on public.presencas for select to authenticated
  using (membro_id = auth.uid() or public.e_admin());

insert into public.modulos (chave, nome, ligado, exige_selo)
  values ('presenca', 'Confirmação de presença', true, false);

-- A confirmação está aberta para este encontro agora?
create or replace function public.presenca_aberta(p_encontro bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select ligado from public.modulos where chave = 'presenca'), false)
     and exists (
       select 1 from public.encontros e
       where e.id = p_encontro
         and e.publicado
         and now() >= e.inicio - interval '7 days'
         and now() <  e.inicio
         and (e.tipo = 'mensal_aberto' or public.tem_acesso_extras()));
$$;

-- As mensagens abaixo são técnicas, para o log e para o agente; o site não as mostra ao leitor (Parte 3.5b).
create or replace function public.confirmar_presenca(p_encontro bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'presenca: sem sessao' using errcode = '42501';
  end if;
  if not exists (select 1 from public.membros where id = auth.uid() and boas_vindas_em is not null) then
    raise exception 'presenca: boas-vindas nao concluidas' using errcode = '42501';
  end if;
  if not public.presenca_aberta(p_encontro) then
    raise exception 'presenca: fora da janela ou sem acesso' using errcode = '42501';
  end if;
  insert into public.presencas (encontro_id, membro_id) values (p_encontro, auth.uid())
    on conflict do nothing;
end $$;

create or replace function public.desfazer_presenca(p_encontro bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'presenca: sem sessao' using errcode = '42501';
  end if;
  if not public.presenca_aberta(p_encontro) then
    raise exception 'presenca: fora da janela ou sem acesso' using errcode = '42501';
  end if;
  delete from public.presencas where encontro_id = p_encontro and membro_id = auth.uid();
end $$;

-- Lista "Quem vai": só nomes de exibição, na ordem de confirmação. Vazia para quem não confirmou.
create or replace function public.quem_vai(p_encontro bigint) returns table (nome text)
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(m.apelido), ''), split_part(btrim(coalesce(m.nome, '')), ' ', 1))
  from public.presencas p
  join public.membros m on m.id = p.membro_id
  where p.encontro_id = p_encontro
    and (exists (select 1 from public.presencas eu
                 where eu.encontro_id = p_encontro and eu.membro_id = auth.uid())
         or public.e_admin())
  order by p.confirmado_em, p.membro_id;
$$;

revoke execute on function public.presenca_aberta(bigint)    from public, anon;
revoke execute on function public.confirmar_presenca(bigint) from public, anon;
revoke execute on function public.desfazer_presenca(bigint)  from public, anon;
revoke execute on function public.quem_vai(bigint)           from public, anon;
grant  execute on function public.presenca_aberta(bigint)    to authenticated;
grant  execute on function public.confirmar_presenca(bigint) to authenticated;
grant  execute on function public.desfazer_presenca(bigint)  to authenticated;
grant  execute on function public.quem_vai(bigint)           to authenticated;
