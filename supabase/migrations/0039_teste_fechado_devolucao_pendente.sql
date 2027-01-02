-- Eternos Leitores · migração 0039 · teste fechado em produção e devolução pendente (revisão 85)
-- Aprovado pelo Cleison (02/01/2027):
-- (1) Teste fechado: com as credenciais de produção no Worker, assinar em produção só vale para contas liberadas
--     (tabela assinatura_liberada, só pelo SQL Editor) enquanto config.assinaturas_abertas não for 'sim'. Abrir ao
--     público é o Cleison trocar esse valor no SQL Editor. Contas de teste (ambiente 'teste') não mudam.
-- (2) Devolução pendente: quando o Mercado Pago recusa a devolução da desistência, o Worker chama
--     desistencia_pendente: o selo e a marca de fundador saem na hora, a assinatura fica 'devolucao_pendente' (conta
--     como a desistência da pessoa) e a administração recebe um aviso. Quando o pagamento aparece como devolvido
--     (aviso, conferência do Cron ou painel), a assinatura vira 'devolvida'.
-- Rode depois da 0038. Pode rodar de novo.

-- 1. Teste fechado ----------------------------------------------------------------------------------------------
insert into public.config (chave, valor) values ('assinaturas_abertas', 'nao') on conflict (chave) do nothing;

create table if not exists public.assinatura_liberada (
  membro_id  uuid primary key references public.membros(id) on delete cascade,
  criado_em  timestamptz not null default now()
);
alter table public.assinatura_liberada enable row level security;
revoke all on public.assinatura_liberada from public, anon, authenticated;

create or replace function public.pode_assinar_producao(p_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select valor from public.config where chave = 'assinaturas_abertas'), 'nao') = 'sim'
      or exists (select 1 from public.assinatura_liberada l where l.membro_id = p_uid);
$$;
revoke execute on function public.pode_assinar_producao(uuid) from public, anon, authenticated;

-- /api/mp/disponivel: o Worker pergunta, com o token da pessoa, se ela pode assinar agora no ambiente dela.
create or replace function public.minha_assinatura_aberta() returns boolean
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then false
              when (select conta_teste from public.membros where id = auth.uid()) then true
              else public.pode_assinar_producao(auth.uid()) end;
$$;
revoke execute on function public.minha_assinatura_aberta() from public, anon;
grant execute on function public.minha_assinatura_aberta() to authenticated;

-- A trava vale no banco, mesmo que o site erre: nenhuma reserva de produção nasce para conta não liberada.
create or replace function public.trava_assinatura_producao() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.ambiente = 'producao' and not public.pode_assinar_producao(new.membro_id) then
    raise exception 'assinaturas_fechadas' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.trava_assinatura_producao() from public, anon, authenticated;
drop trigger if exists antes_reservar_producao on public.assinaturas_mp;
create trigger antes_reservar_producao before insert on public.assinaturas_mp
  for each row execute function public.trava_assinatura_producao();

-- 2. Devolução pendente ----------------------------------------------------------------------------------------
alter table public.assinaturas_mp drop constraint if exists assinaturas_mp_status_check;
alter table public.assinaturas_mp add constraint assinaturas_mp_status_check
  check (status in ('reservada', 'pendente', 'ativa', 'pausada', 'cancelada', 'recusada', 'expirada', 'devolvida',
                    'devolucao_pendente'));
alter table public.avisos_admin drop constraint if exists avisos_admin_evento_check;
alter table public.avisos_admin add constraint avisos_admin_evento_check
  check (evento in ('inscricao', 'pagamento', 'cancelamento', 'recusa', 'desistencia', 'devolucao_pendente'));

-- O Worker, quando o Mercado Pago recusa a devolução (resposta 4xx), registra a devolução pendente.
create or replace function public.desistencia_pendente(p_segredo text, p_assinatura bigint)
returns void
language plpgsql security definer set search_path = public as $$
declare v_a public.assinaturas_mp; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.segredo_mp_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  select * into v_a from public.assinaturas_mp where id = p_assinatura for update;
  if not found then raise exception 'Assinatura desconhecida.' using errcode = 'P0002'; end if;
  if v_a.status in ('devolvida', 'devolucao_pendente') then return; end if;
  if v_a.status not in ('ativa', 'cancelada') or v_a.tentando_ate is null then
    raise exception 'Desistência não iniciada.' using errcode = '55000';
  end if;
  perform pg_advisory_xact_lock(hashtext('selos_fundadores'));
  update public.selos set valido_ate = v_hoje - 1, fundador = false, atualizado_em = now() where membro_id = v_a.membro_id;
  update public.assinaturas_mp set status = 'devolucao_pendente', desistiu_em = now(), pago_ate = v_hoje - 1,
         tentando_ate = null, atualizado_em = now() where id = v_a.id;
end $$;

-- Cron de 5 minutos: devoluções pendentes a conferir (o Worker consulta o pagamento; devolvido → concluir_desistencia).
create or replace function public.devolucoes_pendentes(p_segredo text)
returns table (assinatura_id bigint, ambiente text, payment_id text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.segredo_mp_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  return query
    with alvo as (
      select a.id from public.assinaturas_mp a
       where a.status = 'devolucao_pendente'
         and (a.conferido_em is null or a.conferido_em < now() - interval '4 minutes')
       order by a.conferido_em nulls first limit 6)
    update public.assinaturas_mp a set conferido_em = now() from alvo where a.id = alvo.id
    returning a.id, a.ambiente,
              (select p.payment_id from public.pagamentos_mp p where p.assinatura_id = a.id and p.status in ('approved', 'refunded')
                order by p.pago_em limit 1);
end $$;

-- Devolução pendente não volta a ativa nem perde a marca com avisos e conferências; pagamento devolvido conclui.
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
  if v_a.status in ('devolvida', 'devolucao_pendente') then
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
  if v_a.status = 'devolucao_pendente' then            -- pendente: só a devolução muda alguma coisa
    if p_status = 'refunded' then
      update public.assinaturas_mp set status = 'devolvida', conferido_em = now(), atualizado_em = now() where id = v_a.id;
    end if;
    return;
  end if;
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

-- concluir_desistencia também fecha a devolução pendente (o Worker chama quando vê o pagamento devolvido).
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
  update public.assinaturas_mp set status = 'devolvida', desistiu_em = coalesce(desistiu_em, now()), pago_ate = v_hoje - 1,
         tentando_ate = null, conferido_em = now(), atualizado_em = now() where id = v_a.id;
end $$;

-- Quem tem devolução pendente não pode ser removido nem ganhar selo à mão até a devolução acontecer.
create or replace function public.assinatura_em_andamento(p_membro_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.assinaturas_mp a
                  where a.membro_id = p_membro_id
                    and a.status in ('pendente', 'ativa', 'pausada', 'recusada', 'devolucao_pendente'));
$$;
revoke execute on function public.assinatura_em_andamento(uuid) from public, anon, authenticated;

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
  elsif new.status = 'devolucao_pendente' then
    insert into public.avisos_admin (chave, evento, membro_id, assinatura_id)
    values ('devolucao_pendente:' || new.id, 'devolucao_pendente', new.membro_id, new.id) on conflict (chave) do nothing;
  end if;
  return new;
end $$;

revoke execute on function public.desistencia_pendente(text, bigint), public.devolucoes_pendentes(text) from public;
grant execute on function public.desistencia_pendente(text, bigint), public.devolucoes_pendentes(text) to anon, authenticated;

-- Liberar uma conta para o teste fechado (rode no SQL Editor, trocando o e-mail):
--   insert into public.assinatura_liberada (membro_id)
--   select id from auth.users where lower(email) = lower('seu-email@exemplo.com') on conflict do nothing;
-- Abrir ao público (só depois do roteiro 27ss inteiro):
--   update public.config set valor = 'sim' where chave = 'assinaturas_abertas';
