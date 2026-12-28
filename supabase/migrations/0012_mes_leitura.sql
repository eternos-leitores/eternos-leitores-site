-- Eternos Leitores · migração 0012 · mês da leitura e apagar livro com segurança (revisão 26)
-- Só aditiva. Depende de 0001 a 0011.
-- Pedido do Cleison em 28/12/2026: escolher o mês em que cada livro será lido (no lugar de "livro do mês" manual)
-- e conseguir apagar livro. O livro do mês passa a ser calculado pelo mês atual (horário de Brasília).

alter table public.livros
  add column mes_leitura date check (mes_leitura is null or extract(day from mes_leitura) = 1);
comment on column public.livros.mes_leitura is 'Primeiro dia do mês em que o clube lê o livro. Vazio = sem mês definido.';

-- Um livro por mês.
create unique index livros_um_por_mes on public.livros (mes_leitura) where mes_leitura is not null;

-- Situação calculada pelo mês: o site lê daqui o livro do mês, os lidos e os próximos.
-- security_invoker: quem lê continua sujeito à RLS de livros (visitante só vê publicados).
create view public.livros_mes with (security_invoker = true) as
  select l.id,
         l.mes_leitura,
         case
           when l.mes_leitura is null then 'sem_mes'
           when l.mes_leitura = date_trunc('month', now() at time zone 'America/Sao_Paulo')::date then 'atual'
           when l.mes_leitura <  date_trunc('month', now() at time zone 'America/Sao_Paulo')::date then 'lido'
           else 'proximo'
         end as situacao_mes
  from public.livros l;
grant select on public.livros_mes to anon, authenticated;

-- O que prende um livro: leituras, histórico de registros e encontros. Calendário de leitura sai junto (cascade)
-- e incorporações ficam sem livro (set null). Só o admin consulta.
create or replace function public.livro_em_uso(p_livro bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.e_admin() then
    raise exception 'livro: sem permissao' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'leituras',  (select count(*) from public.leituras          where livro_id = p_livro),
    'registros', (select count(*) from public.registros_leitura where livro_id = p_livro),
    'encontros', (select count(*) from public.encontros         where livro_id = p_livro));
end $$;

-- Apaga de vez só livro sem nada preso. Com algo preso, recusa; o painel oferece despublicar
-- (update livros set publicado = false), que a política livros_admin_editar já permite.
create or replace function public.apagar_livro(p_livro bigint) returns void
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.e_admin() then
    raise exception 'livro: sem permissao' using errcode = '42501';
  end if;
  if not exists (select 1 from public.livros where id = p_livro) then
    raise exception 'livro: nao encontrado' using errcode = 'P0002';
  end if;
  v := public.livro_em_uso(p_livro);
  if (v->>'leituras')::int + (v->>'registros')::int + (v->>'encontros')::int > 0 then
    raise exception 'livro: em uso' using errcode = 'P0001', detail = v::text;
  end if;
  delete from public.livros where id = p_livro;
end $$;

revoke execute on function public.livro_em_uso(bigint) from public, anon;
revoke execute on function public.apagar_livro(bigint) from public, anon;
grant  execute on function public.livro_em_uso(bigint) to authenticated;
grant  execute on function public.apagar_livro(bigint) to authenticated;
