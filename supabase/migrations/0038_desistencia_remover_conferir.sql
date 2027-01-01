-- Eternos Leitores · migração 0038 · desistência em 7 dias, remover inscrito e conferência automática (revisão 82)
-- Aprovado pelo Cleison (01/01/2027):
-- (1) Desistência com devolução integral até 7 dias do primeiro pagamento aprovado, uma vez só por pessoa. O Worker
--     cancela e pede a devolução ao Mercado Pago; o banco tira o selo na hora, tira a marca de fundador (a vaga volta)
--     e marca a assinatura como 'devolvida'.
-- (2) Remover inscrito pelo painel (só admin; nunca admin, master, a própria conta nem quem tem assinatura em
--     andamento), apagando a conta como "Excluir minha conta", com registro de quem removeu e bloqueio opcional do
--     e-mail (guarda só o hash). Cadastro com e-mail bloqueado é recusado.
-- (3) Conferência automática das assinaturas pendentes recentes: logo depois do formulário do cartão, a cada aviso
--     do Mercado Pago (mesmo sem assinatura válida) e pelo Cron a cada 5 minutos, até a confirmação.
-- Termo versão 10 (frase sobre remoção de contas). Rode depois da 0037. Pode rodar de novo.

-- 1. Desistência ---------------------------------------------------------------------------------------------------
alter table public.assinaturas_mp add column if not exists desistiu_em timestamptz;
alter table public.assinaturas_mp add column if not exists conferido_em timestamptz;
alter table public.assinaturas_mp drop constraint if exists assinaturas_mp_status_check;
alter table public.assinaturas_mp add constraint assinaturas_mp_status_check
  check (status in ('reservada', 'pendente', 'ativa', 'pausada', 'cancelada', 'recusada', 'expirada', 'devolvida'));
alter table public.avisos_admin drop constraint if exists avisos_admin_evento_check;
alter table public.avisos_admin add constraint avisos_admin_evento_check
  check (evento in ('inscricao', 'pagamento', 'cancelamento', 'recusa', 'desistencia'));

-- Pode desistir? Assinatura da própria pessoa, ativa ou já cancelada (quem cancelou antes de pedir a devolução), com o
-- primeiro pagamento aprovado há até 7 dias, sem devolução registrada, e a pessoa nunca desistiu antes.
create or replace function public.desistencia_disponivel(p_uid uuid)
returns table (assinatura_id bigint, preapproval_id text, ambiente text, payment_id text, valor numeric)
language sql stable security definer set search_path = public as $$
  select a.id, a.preapproval_id, a.ambiente, p.payment_id, p.valor
    from public.assinaturas_mp a
    join lateral (select pp.payment_id, pp.valor, pp.pago_em from public.pagamentos_mp pp
                   where pp.assinatura_id = a.id and pp.status = 'approved' order by pp.pago_em limit 1) p on true
   where a.membro_id = p_uid and a.status in ('ativa', 'cancelada') and a.preapproval_id is not null
     and p.pago_em > now() - interval '7 days'
     and not exists (select 1 from public.pagamentos_mp r where r.assinatura_id = a.id
                      and r.status in ('refunded', 'charged_back'))
     and not exists (select 1 from public.assinaturas_mp d where d.membro_id = p_uid and d.desistiu_em is not null)
   order by a.criado_em desc limit 1;
$$;
revoke execute on function public.desistencia_disponivel(uuid) from public, anon, authenticated;

-- Perfil: mostra o botão e o valor da confirmação.
create or replace function public.minha_desistencia()
returns table (disponivel boolean, valor numeric)
language sql stable security definer set search_path = public as $$
  select true, d.valor from public.desistencia_disponivel(auth.uid()) d
  union all select false, null where not exists (select 1 from public.desistencia_disponivel(auth.uid()))
  limit 1;
$$;

-- O Worker, com o token da pessoa, pega o que vai no cancelamento e na devolução (e trava por 2 minutos).
create or replace function public.iniciar_desistencia()
returns table (assinatura_id bigint, preapproval_id text, ambiente text, payment_id text, valor numeric)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare v record;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode = '28000'; end if;
  select * into v from public.desistencia_disponivel(auth.uid());
  if v.assinatura_id is null then raise exception 'fora_do_prazo' using errcode = '42501'; end if;
  update public.assinaturas_mp a set tentando_ate = now() + interval '2 minutes'
   where a.id = v.assinatura_id and (a.tentando_ate is null or a.tentando_ate < now());
  if not found then raise exception 'em_andamento' using errcode = '55P03'; end if;
  return query select v.assinatura_id, v.preapproval_id, v.ambiente, v.payment_id, v.valor;
end $$;

-- O Worker, depois de o Mercado Pago aceitar a devolução, conclui: selo sai, fundador sai, assinatura 'devolvida'.
create or replace function public.concluir_desistencia(p_segredo text, p_assinatura bigint)
returns void
language plpgsql security definer set search_path = public as $$
declare v_a public.assinaturas_mp; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.segredo_mp_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  select * into v_a from public.assinaturas_mp where id = p_assinatura for update;
  if not found then raise exception 'Assinatura desconhecida.' using errcode = 'P0002'; end if;
  if v_a.status = 'devolvida' then return; end if;
  perform pg_advisory_xact_lock(hashtext('selos_fundadores'));
  update public.selos set valido_ate = v_hoje - 1, fundador = false, atualizado_em = now() where membro_id = v_a.membro_id;
  update public.assinaturas_mp set status = 'devolvida', desistiu_em = now(), pago_ate = v_hoje - 1,
         tentando_ate = null, atualizado_em = now() where id = v_a.id;
end $$;

-- Se o Mercado Pago recusar a devolução, destrava.
create or replace function public.desistencia_falhou(p_segredo text, p_assinatura bigint)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.segredo_mp_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  update public.assinaturas_mp set tentando_ate = null, atualizado_em = now() where id = p_assinatura and status in ('ativa', 'cancelada');
end $$;

-- Assinatura devolvida não volta: avisos e conferências depois da devolução não mudam a situação nem o selo.
create or replace function public.atualizar_assinatura_mp(p_segredo text, p_preapproval text, p_status text,
                                                          p_proxima date default null, p_referencia text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare v_a public.assinaturas_mp;
begin
  if not public.segredo_mp_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  select * into v_a from public.assinaturas_mp where preapproval_id = p_preapproval;
  if not found then raise exception 'Assinatura desconhecida.' using errcode = 'P0002'; end if;
  if p_referencia is not null and p_referencia <> 'el-' || v_a.id then
    raise exception 'Referência não confere.' using errcode = '22023';
  end if;
  if v_a.status = 'devolvida' then
    update public.assinaturas_mp set conferido_em = now() where id = v_a.id;
    return;
  end if;
  update public.assinaturas_mp
     set status = case p_status when 'authorized' then case when pago_ate is null then status else 'ativa' end
                                when 'paused' then 'pausada' when 'cancelled' then 'cancelada' else status end,
         proxima_cobranca = coalesce(p_proxima, proxima_cobranca),
         conferido_em = now(), atualizado_em = now()
   where id = v_a.id;
  if p_status = 'cancelled' and v_a.pago_ate is not null then
    update public.selos set valido_ate = least(valido_ate, v_a.pago_ate), atualizado_em = now()
     where membro_id = v_a.membro_id;
  end if;
end $$;

create or replace function public.registrar_pagamento_mp(p_segredo text, p_preapproval text, p_payment text,
                                                         p_status text, p_valor numeric, p_pago_em timestamptz,
                                                         p_proxima date)
returns void
language plpgsql security definer set search_path = public as $$
declare v_a public.assinaturas_mp; v_m public.membros; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
        v_ate date; v_fund boolean;
begin
  if not public.segredo_mp_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  select * into v_a from public.assinaturas_mp where preapproval_id = p_preapproval;
  if not found then raise exception 'Assinatura desconhecida.' using errcode = 'P0002'; end if;
  select * into v_m from public.membros where id = v_a.membro_id;
  insert into public.pagamentos_mp (payment_id, assinatura_id, status, valor, pago_em)
  values (p_payment, v_a.id, p_status, p_valor, p_pago_em)
  on conflict (payment_id) do update set status = excluded.status, valor = excluded.valor,
                                         pago_em = excluded.pago_em, atualizado_em = now();
  if v_a.status = 'devolvida' then return; end if;   -- devolvida: só registra o pagamento
  perform pg_advisory_xact_lock(hashtext('selos_fundadores'));
  if p_status = 'approved' then
    if p_valor is not null and p_valor < v_a.valor then
      raise exception 'Valor menor que o da assinatura.' using errcode = '22023';
    end if;
    v_ate := greatest(coalesce(p_proxima, v_hoje + 31), v_hoje) + 3;
    v_fund := v_m.papel <> 'admin' and not v_m.conta_teste
              and (select count(*) from public.selos s join public.membros mm on mm.id = s.membro_id
                    where s.fundador and mm.papel <> 'admin' and not mm.conta_teste and s.membro_id <> v_m.id)
                  < coalesce((select valor::int from public.config where chave = 'limite_fundadores'), 50);
    insert into public.selos (membro_id, valido_ate, fundador, liberado_por)
    values (v_m.id, v_ate, v_fund, null)
    on conflict (membro_id) do update
      set valido_ate = greatest(public.selos.valido_ate, excluded.valido_ate), atualizado_em = now();
    update public.assinaturas_mp set status = case when status in ('reservada', 'pendente', 'recusada') then 'ativa' else status end,
           pago_ate = greatest(coalesce(pago_ate, v_hoje), v_ate - 3), proxima_cobranca = coalesce(p_proxima, proxima_cobranca),
           conferido_em = now(), atualizado_em = now()
     where id = v_a.id;
  elsif p_status in ('refunded', 'charged_back') then
    update public.selos set valido_ate = v_hoje - 1, atualizado_em = now() where membro_id = v_m.id;
    update public.assinaturas_mp set pago_ate = v_hoje - 1, atualizado_em = now() where id = v_a.id;
  elsif p_status in ('rejected', 'cancelled') then
    update public.assinaturas_mp set status = case when status = 'ativa' then 'recusada' else status end,
           atualizado_em = now() where id = v_a.id;
  end if;
end $$;

-- Aviso ao clube também na desistência.
create or replace function public.aviso_admin_assinatura() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = old.status then return new; end if;
  if new.status = 'ativa' and old.status in ('reservada', 'pendente') then
    insert into public.avisos_admin (chave, evento, membro_id, assinatura_id)
    values ('pagamento:' || new.id, 'pagamento', new.membro_id, new.id) on conflict (chave) do nothing;
  elsif new.status = 'cancelada' then
    insert into public.avisos_admin (chave, evento, membro_id, assinatura_id)
    values ('cancelamento:' || new.id, 'cancelamento', new.membro_id, new.id) on conflict (chave) do nothing;
  elsif new.status = 'recusada' then
    insert into public.avisos_admin (chave, evento, membro_id, assinatura_id)
    values ('recusa:' || new.id || ':' || to_char(now() at time zone 'America/Sao_Paulo', 'YYYYMMDD'), 'recusa',
            new.membro_id, new.id) on conflict (chave) do nothing;
  elsif new.status = 'devolvida' then
    insert into public.avisos_admin (chave, evento, membro_id, assinatura_id)
    values ('desistencia:' || new.id, 'desistencia', new.membro_id, new.id) on conflict (chave) do nothing;
  end if;
  return new;
end $$;

-- 2. Remover inscrito ----------------------------------------------------------------------------------------------
create table if not exists public.remocoes_membros (
  id            bigint generated always as identity primary key,
  removido_por  uuid references public.membros(id) on delete set null,
  motivo        text not null check (motivo in ('sem_uso', 'comportamento', 'outro')),
  bloqueado     boolean not null default false,
  quando        timestamptz not null default now()
);
alter table public.remocoes_membros enable row level security;
revoke all on public.remocoes_membros from anon, authenticated;

create table if not exists public.emails_bloqueados (
  email_hash  text primary key check (email_hash ~ '^[0-9a-f]{64}$'),
  criado_em   timestamptz not null default now()
);
alter table public.emails_bloqueados enable row level security;
revoke all on public.emails_bloqueados from anon, authenticated;

create or replace function public.hash_email(p_email text) returns text
language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(lower(btrim(coalesce(p_email, ''))), 'UTF8')), 'hex');
$$;

create or replace function public.remover_inscrito(p_membro_id uuid, p_motivo text, p_bloquear boolean default false)
returns void
language plpgsql security definer set search_path = public, auth as $$
declare v_m public.membros;
begin
  if not public.e_admin() then raise exception 'Só a administração pode fazer isso.' using errcode = '42501'; end if;
  if p_membro_id = auth.uid() then raise exception 'Você não pode remover a sua própria conta por aqui.' using errcode = '42501'; end if;
  if p_motivo not in ('sem_uso', 'comportamento', 'outro') then raise exception 'Motivo inválido.' using errcode = '22023'; end if;
  select * into v_m from public.membros where id = p_membro_id;
  if not found then raise exception 'Membro não encontrado.' using errcode = 'P0002'; end if;
  if v_m.papel = 'admin' or exists (select 1 from public.admins_master a where a.email = lower(v_m.email)) then
    raise exception 'Conta de administração não se remove pelo site.' using errcode = '42501';
  end if;
  if public.assinatura_em_andamento(p_membro_id) then
    raise exception 'Cancele a assinatura no Mercado Pago antes de remover.' using errcode = '42501';
  end if;
  insert into public.remocoes_membros (removido_por, motivo, bloqueado) values (auth.uid(), p_motivo, coalesce(p_bloquear, false));
  if coalesce(p_bloquear, false) then
    insert into public.emails_bloqueados (email_hash) values (public.hash_email(v_m.email)) on conflict do nothing;
  end if;
  delete from auth.users where id = p_membro_id;
end $$;
revoke execute on function public.remover_inscrito(uuid, text, boolean) from public, anon;
grant execute on function public.remover_inscrito(uuid, text, boolean) to authenticated;

-- Cadastro com e-mail bloqueado: recusado antes de criar o usuário (código ou Google).
create or replace function public.recusar_email_bloqueado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.emails_bloqueados b where b.email_hash = public.hash_email(new.email)) then
    raise exception 'email_bloqueado' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.recusar_email_bloqueado() from public, anon, authenticated;
drop trigger if exists antes_criar_usuario_bloqueio on auth.users;
create trigger antes_criar_usuario_bloqueio before insert on auth.users
  for each row execute function public.recusar_email_bloqueado();

-- 3. Conferência automática ----------------------------------------------------------------------------------------
-- Cron a cada 5 minutos (p_origem 'cron'): só as pendentes das últimas 48 horas que não foram conferidas nos últimos
-- 4 minutos; para sozinho quando a assinatura é confirmada (deixa de ser 'pendente'). Aviso do Mercado Pago cuja
-- assinatura não confere (p_origem 'aviso'): o aviso não escolhe nada, só dispara esta mesma conferência, no máximo
-- 1 vez por minuto no site inteiro, olhando as não conferidas no último minuto.
create table if not exists public.conferencia_por_aviso (
  id int primary key default 1 check (id = 1),
  ultima timestamptz not null default 'epoch'
);
insert into public.conferencia_por_aviso (id) values (1) on conflict (id) do nothing;
alter table public.conferencia_por_aviso enable row level security;
revoke all on public.conferencia_por_aviso from public, anon, authenticated;

drop function if exists public.pendentes_para_conferir(text);
create or replace function public.pendentes_para_conferir(p_segredo text, p_origem text default 'cron')
returns table (preapproval_id text, ambiente text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare v_janela interval := case p_origem when 'aviso' then interval '1 minute' else interval '4 minutes' end;
begin
  if not public.segredo_mp_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  if p_origem not in ('cron', 'aviso') then raise exception 'Origem inválida.' using errcode = '22023'; end if;
  if p_origem = 'aviso' then
    update public.conferencia_por_aviso set ultima = now() where id = 1 and ultima < now() - interval '1 minute';
    if not found then return; end if;
  end if;
  return query
    with alvo as (
      select a.id from public.assinaturas_mp a
       where a.status = 'pendente' and a.preapproval_id is not null and a.criado_em > now() - interval '48 hours'
         and (a.conferido_em is null or a.conferido_em < now() - v_janela)
       order by a.conferido_em nulls first limit 6)
    update public.assinaturas_mp a set conferido_em = now() from alvo where a.id = alvo.id
    returning a.preapproval_id, a.ambiente;
end $$;

-- /assinatura-obrigado e Perfil: a pessoa com assinatura pendente pede a conferência da própria assinatura (logo ao
-- abrir e depois no máximo 1 vez por minuto).
create or replace function public.conferir_minha_assinatura()
returns table (preapproval_id text, ambiente text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode = '28000'; end if;
  return query
    update public.assinaturas_mp a set conferido_em = now()
     where a.id = (select b.id from public.assinaturas_mp b
                    where b.membro_id = auth.uid() and b.status = 'pendente' and b.preapproval_id is not null
                      and (b.conferido_em is null or b.conferido_em < now() - interval '1 minute')
                    order by b.criado_em desc limit 1)
    returning a.preapproval_id, a.ambiente;
end $$;

revoke execute on function public.minha_desistencia(), public.iniciar_desistencia(), public.conferir_minha_assinatura()
  from public, anon;
grant execute on function public.minha_desistencia(), public.iniciar_desistencia(), public.conferir_minha_assinatura()
  to authenticated;
revoke execute on function public.concluir_desistencia(text, bigint), public.desistencia_falhou(text, bigint),
                           public.pendentes_para_conferir(text, text) from public;
grant execute on function public.concluir_desistencia(text, bigint), public.desistencia_falhou(text, bigint),
                          public.pendentes_para_conferir(text, text) to anon, authenticated;

-- Termo versão 10: entra a frase sobre remoção de contas.
update public.config set valor = '10' where chave in ('versao_termos', 'versao_consentimento');
