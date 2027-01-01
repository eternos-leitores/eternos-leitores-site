-- Eternos Leitores · migração 0034 · conta de teste, Acervo ligado à pessoa e avisos só de serviços conhecidos (revisão 76)
-- Aprovado pelo Cleison (01/01/2027), depois do teste de ponta a ponta com os clientes ocultos.
-- (1) Conta de teste: marca que só a administração muda. A conta marcada nunca vira fundadora, não conta nas vagas,
--     no contador do painel nem nos inscritos por origem, e fica fora do ranking. Substitui o SQL dos clientes ocultos.
-- (2) Acervo: cada material aberto fica registrado (quem, o quê, quando), com limite de 20 por pessoa por dia, e a
--     administração vê os acessos dos últimos 30 dias.
-- (3) Avisos no celular: só endereços dos serviços de aviso do Google, da Mozilla, da Apple e da Microsoft.
-- Rode depois da 0033. Não muda o termo. Pode rodar de novo.

-- 1. Conta de teste -----------------------------------------------------------------------------------------------------
alter table public.membros add column if not exists conta_teste boolean not null default false;
-- A coluna não entra na lista de colunas que a própria pessoa pode mudar: só a função abaixo muda.
revoke update (conta_teste) on public.membros from authenticated, anon;

create or replace function public.definir_conta_teste(p_membro_id uuid, p_teste boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só a administração pode fazer isso.' using errcode = '42501'; end if;
  update public.membros set conta_teste = coalesce(p_teste, false),
                            aparece_ranking = case when coalesce(p_teste, false) then false else aparece_ranking end
   where id = p_membro_id;
  if not found then raise exception 'Membro não encontrado.' using errcode = 'P0002'; end if;
  if coalesce(p_teste, false) then
    update public.selos set fundador = false where membro_id = p_membro_id;
  end if;
end $$;

create or replace function public.liberar_selo(p_membro_id uuid, p_valido_ate date default null)
returns date
language plpgsql security definer set search_path = public as $$
declare
  v_hoje   date := (now() at time zone 'America/Sao_Paulo')::date;
  v_ate    date := coalesce(p_valido_ate, v_hoje + 35);
  v_limite int  := coalesce((select valor::int from public.config where chave = 'limite_fundadores'), 30);
  v_fora   boolean;
begin
  if not public.e_admin() then raise exception 'Só a administração libera o selo.'; end if;
  select papel = 'admin' or conta_teste into v_fora from public.membros where id = p_membro_id;
  if v_fora is null then raise exception 'Membro não encontrado.'; end if;
  if v_ate < v_hoje then raise exception 'A validade não pode ser anterior a hoje.'; end if;
  perform pg_advisory_xact_lock(hashtext('selos_fundadores'));
  insert into public.selos (membro_id, valido_ate, fundador, liberado_por)
  values (p_membro_id, v_ate,
          not v_fora and (select count(*) from public.selos s join public.membros m on m.id = s.membro_id
                          where s.fundador and m.papel <> 'admin' and not m.conta_teste) < v_limite,
          auth.uid())
  on conflict (membro_id) do update
    set valido_ate = excluded.valido_ate, liberado_por = excluded.liberado_por, atualizado_em = now();
  return v_ate;
end $$;

create or replace function public.fundadores_resumo()
returns table (fundadores int, limite int, com_selo_ativo int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só a administração vê o contador.'; end if;
  return query
    select (select count(*)::int from public.selos s join public.membros m on m.id = s.membro_id
             where s.fundador and m.papel <> 'admin' and not m.conta_teste),
           coalesce((select valor::int from public.config where chave = 'limite_fundadores'), 30),
           (select count(*)::int from public.selos s join public.membros m on m.id = s.membro_id
             where m.papel <> 'admin' and not m.conta_teste
               and s.valido_ate >= (now() at time zone 'America/Sao_Paulo')::date);
end $$;

create or replace function public.vagas_publicas()
returns table (ocupadas int, limite int, limite_lote1 int, lote int, link text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_ocup   int := (select count(*)::int from public.selos s join public.membros m on m.id = s.membro_id
                   where s.fundador and m.papel <> 'admin' and not m.conta_teste);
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

create or replace view public.inscritos_por_origem with (security_invoker = true) as
  select coalesce(origem, 'sem_resposta') as origem,
         count(*) as total,
         count(*) filter (where criado_em >= now() - interval '7 days') as ultimos_7_dias,
         count(*) filter (where criado_em >= now() - interval '30 days') as ultimos_30_dias
    from public.membros
   where not conta_teste
   group by coalesce(origem, 'sem_resposta');
revoke all on public.inscritos_por_origem from anon;
grant select on public.inscritos_por_origem to authenticated;

-- Tirar o selo de uma conta que já foi fundadora antes de ser marcada como teste: a vaga volta.
update public.selos s set fundador = false from public.membros m where m.id = s.membro_id and m.conta_teste;

-- 2. Acervo: registro e limite ----------------------------------------------------------------------------------------
create table if not exists public.acessos_acervo (
  id         bigint generated always as identity primary key,
  membro_id  uuid not null references public.membros(id) on delete cascade,
  item_id    bigint not null references public.acervo_itens(id) on delete cascade,
  criado_em  timestamptz not null default now()
);
create index if not exists acessos_acervo_membro_dia on public.acessos_acervo (membro_id, criado_em desc);
alter table public.acessos_acervo enable row level security;
revoke all on public.acessos_acervo from anon, authenticated;

-- O Worker chama com o token da pessoa antes de assinar o link. Confere o acesso ao item pela mesma regra do banco
-- (publicado e com selo, ou admin), registra e devolve o id da pessoa, que entra na assinatura do link.
create or replace function public.registrar_acesso_acervo(p_item bigint) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_hoje timestamptz := date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
  if v_uid is null then raise exception 'Entre na sua conta.' using errcode = '28000'; end if;
  if not exists (select 1 from public.acervo_itens i
                  where i.id = p_item and ((i.publicado and public.tem_acesso_extras()) or public.e_admin())) then
    raise exception 'Sem acesso a este material.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('acessos_acervo:' || v_uid::text));
  if not public.e_admin()
     and (select count(*) from public.acessos_acervo where membro_id = v_uid and criado_em >= v_hoje) >= 20 then
    raise exception 'limite_acervo' using errcode = '54000';
  end if;
  insert into public.acessos_acervo (membro_id, item_id) values (v_uid, p_item);
  delete from public.acessos_acervo where criado_em < now() - interval '90 days';
  return v_uid;
end $$;

create or replace function public.acessos_acervo_admin() returns table (nome text, apelido text, material text, aberto_em timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só a administração pode fazer isso.' using errcode = '42501'; end if;
  return query
    select m.nome, m.apelido, i.titulo, a.criado_em
      from public.acessos_acervo a
      join public.membros m on m.id = a.membro_id
      join public.acervo_itens i on i.id = a.item_id
     where a.criado_em >= now() - interval '30 days'
     order by a.criado_em desc
     limit 500;
end $$;

revoke execute on function public.definir_conta_teste(uuid, boolean), public.registrar_acesso_acervo(bigint),
                           public.acessos_acervo_admin() from public, anon;
grant execute on function public.definir_conta_teste(uuid, boolean), public.registrar_acesso_acervo(bigint),
                          public.acessos_acervo_admin() to authenticated;

-- 3. Avisos só de serviços conhecidos ---------------------------------------------------------------------------------
delete from public.assinaturas_push
 where endpoint !~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/';
alter table public.assinaturas_push drop constraint if exists assinaturas_push_servico;
alter table public.assinaturas_push add constraint assinaturas_push_servico check (
  endpoint ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/');
