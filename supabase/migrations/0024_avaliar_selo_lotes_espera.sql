-- Eternos Leitores · migração 0024 · avaliar só com selo, lotes de assinatura e lista de espera
-- Rode depois da 0023. Pode rodar mais de uma vez.
-- Os links do Mercado Pago NÃO ficam aqui: vão em SQL/semente/semente_config.sql (fora do repositório),
-- nas chaves link_assinatura_lote1 (R$ 19,90) e link_assinatura_lote2 (R$ 29,90).

-- 1. Avaliar e comentar livros: só quem tem o selo válido (ou admin). Ver avaliações e média continua para todos.
--    Avaliações já feitas por quem não assina continuam; apagar a própria avaliação continua liberado.
create or replace function public.avaliar_livro(p_livro bigint, p_estrelas int, p_comentario text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_coment text := nullif(btrim(coalesce(p_comentario, '')), '');
begin
  if auth.uid() is null then raise exception 'avaliacao: sem sessao' using errcode = '42501'; end if;
  if not (public.selo_valido(auth.uid()) or public.e_admin()) then
    raise exception 'avaliacao: so com selo' using errcode = '42501';
  end if;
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
revoke execute on function public.avaliar_livro(bigint, int, text) from public, anon;
grant  execute on function public.avaliar_livro(bigint, int, text) to authenticated;

-- 2. Lotes: até a 10ª vaga de fundador vale o lote 1, da 11ª à 30ª o lote 2, depois lista de espera.
insert into public.config (chave, valor) values ('limite_lote1', '10')
on conflict (chave) do nothing;

-- Pública (também para quem não entrou): só números e o link do lote atual, nenhum dado de membro.
-- Vaga de fundador que sai não volta: conta quem já recebeu fundador = true, com selo válido ou não.
create or replace function public.vagas_publicas()
returns table (ocupadas int, limite int, limite_lote1 int, lote int, link text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_ocup   int := (select count(*)::int from public.selos s join public.membros m on m.id = s.membro_id
                   where s.fundador and m.papel <> 'admin');
  v_lim    int := coalesce((select valor::int from public.config where chave = 'limite_fundadores'), 30);
  v_lim1   int := coalesce((select valor::int from public.config where chave = 'limite_lote1'), 10);
  v_lote   int;
begin
  v_lote := case when v_ocup < v_lim1 then 1 when v_ocup < v_lim then 2 else 0 end;
  return query select v_ocup, v_lim, v_lim1, v_lote,
    case v_lote
      when 1 then nullif((select valor from public.config where chave = 'link_assinatura_lote1'), '')
      when 2 then nullif((select valor from public.config where chave = 'link_assinatura_lote2'), '')
      else null end;
end $$;
revoke execute on function public.vagas_publicas() from public;
grant  execute on function public.vagas_publicas() to anon, authenticated;

-- Os links dos lotes ficam só por vagas_publicas(), não pela leitura aberta de config: assim ninguém usa o link do
-- lote 1 depois que ele fechar. A chave antiga link_assinatura (revisão 48) deixa de ser usada pelo site.
drop policy if exists config_ler on public.config;
create policy config_ler on public.config for select to anon, authenticated
  using (chave not in ('link_assinatura_lote1', 'link_assinatura_lote2', 'link_assinatura') or public.e_admin());

-- 3. Lista de espera: quem entrou no clube marca interesse; a administração vê no painel.
create table if not exists public.lista_espera (
  membro_id  uuid primary key references public.membros(id) on delete cascade,
  criado_em  timestamptz not null default now()
);
alter table public.lista_espera enable row level security;
revoke all on public.lista_espera from anon, authenticated;
grant select on public.lista_espera to authenticated;
drop policy if exists lista_espera_ler on public.lista_espera;
create policy lista_espera_ler on public.lista_espera for select to authenticated
  using (membro_id = auth.uid() or public.e_admin());

create or replace function public.entrar_lista_espera() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'lista: sem sessao' using errcode = '42501'; end if;
  insert into public.lista_espera (membro_id) values (auth.uid()) on conflict (membro_id) do nothing;
end $$;

create or replace function public.sair_lista_espera() returns void
language sql security definer set search_path = public as $$
  delete from public.lista_espera where membro_id = auth.uid();
$$;

create or replace function public.lista_espera_admin()
returns table (nome text, apelido text, email text, criado_em timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só a administração vê a lista de espera.'; end if;
  return query select m.nome, m.apelido, m.email, l.criado_em
                 from public.lista_espera l join public.membros m on m.id = l.membro_id
                order by l.criado_em;
end $$;

revoke execute on function public.entrar_lista_espera(), public.sair_lista_espera(), public.lista_espera_admin()
  from public, anon;
grant execute on function public.entrar_lista_espera(), public.sair_lista_espera(), public.lista_espera_admin()
  to authenticated;
