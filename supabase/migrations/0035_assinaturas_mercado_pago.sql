-- Eternos Leitores · migração 0035 · assinatura pelo site com a API do Mercado Pago e selo automático (revisão 77)
-- Aprovado pelo Cleison (01/01/2027). A pessoa digita o cartão no próprio site (formulário do Mercado Pago, o site só
-- recebe o código do cartão) e não precisa de conta no Mercado Pago. O site cria a assinatura já autorizada com a
-- referência da conta do clube, reserva a vaga do lote por 30 minutos e recebe os avisos do Mercado Pago; cancelar e
-- trocar o cartão são feitos pelo Perfil. O selo é liberado, renovado e tirado
-- sozinho. Quem cancela sem devolução fica com o selo até o fim do período pago; devolução ou contestação tira na hora.
-- Conta marcada como teste (0034) paga no ambiente de teste e nunca vira fundadora. O botão "Liberar selo" do painel
-- continua para exceções. Só o Worker chama as funções de escrita, com o segredo 'mp' de segredos_worker.
-- Termo versão 9. Rode depois da 0034, logo antes do push da versão da revisão 77. Pode rodar de novo.

create table if not exists public.assinaturas_mp (
  id                bigint generated always as identity primary key,
  membro_id         uuid not null references public.membros(id) on delete cascade,
  ambiente          text not null check (ambiente in ('teste', 'producao')),
  lote              int not null check (lote in (1, 2)),
  valor             numeric(8,2) not null check (valor > 0),
  status            text not null default 'reservada'
                    check (status in ('reservada', 'pendente', 'ativa', 'pausada', 'cancelada', 'recusada', 'expirada')),
  preapproval_id    text unique check (preapproval_id is null or preapproval_id ~ '^[A-Za-z0-9_-]{6,64}$'),
  reserva_ate       timestamptz not null default now() + interval '30 minutes',
  pago_ate          date,
  proxima_cobranca  date,
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now()
);
create index if not exists assinaturas_mp_membro on public.assinaturas_mp (membro_id, criado_em desc);
-- Tentativas de pagamento com cartão: impede dois envios ao mesmo tempo para a mesma reserva.
alter table public.assinaturas_mp add column if not exists tentativas int not null default 0;
alter table public.assinaturas_mp add column if not exists tentando_ate timestamptz;
alter table public.assinaturas_mp enable row level security;
revoke all on public.assinaturas_mp from anon, authenticated;

create table if not exists public.pagamentos_mp (
  payment_id      text primary key check (payment_id ~ '^[0-9]{1,30}$'),
  assinatura_id   bigint not null references public.assinaturas_mp(id) on delete cascade,
  status          text not null,
  valor           numeric(8,2),
  pago_em         timestamptz,
  atualizado_em   timestamptz not null default now()
);
alter table public.pagamentos_mp enable row level security;
revoke all on public.pagamentos_mp from anon, authenticated;

create or replace function public.segredo_mp_ok(p_segredo text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_segredo is not null
     and exists (select 1 from public.segredos_worker where chave = 'mp' and valor = p_segredo);
$$;
revoke execute on function public.segredo_mp_ok(text) from public, anon, authenticated;

-- Vagas: fundadores já confirmados + reservas vivas de contas comuns.
create or replace function public.vagas_ocupadas_com_reservas() returns int
language sql stable security definer set search_path = public as $$
  select (select count(*)::int from public.selos s join public.membros m on m.id = s.membro_id
           where s.fundador and m.papel <> 'admin' and not m.conta_teste)
       + (select count(*)::int from public.assinaturas_mp a join public.membros m on m.id = a.membro_id
           where a.status in ('reservada', 'pendente') and a.reserva_ate > now()
             and m.papel <> 'admin' and not m.conta_teste
             and not exists (select 1 from public.selos s where s.membro_id = a.membro_id and s.fundador));
$$;
revoke execute on function public.vagas_ocupadas_com_reservas() from public, anon, authenticated;

-- 1. A pessoa pede para assinar (o Worker chama com o token dela). Reserva a vaga e devolve o que o Worker manda ao MP.
create or replace function public.reservar_assinatura()
returns table (assinatura_id bigint, lote int, valor numeric, ambiente text, email text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare v_uid uuid := auth.uid(); v_m public.membros; v_ocup int; v_lim int; v_lim1 int; v_lote int; v_id bigint;
        v_valor numeric; v_amb text;
begin
  if v_uid is null then raise exception 'Entre na sua conta.' using errcode = '28000'; end if;
  select * into v_m from public.membros where id = v_uid;
  if v_m.boas_vindas_em is null then raise exception 'Conclua a inscrição antes de assinar.' using errcode = '42501'; end if;
  if exists (select 1 from public.assinaturas_mp a where a.membro_id = v_uid and a.status in ('ativa', 'pausada')) then
    raise exception 'ja_assina' using errcode = '23505';
  end if;
  perform pg_advisory_xact_lock(hashtext('selos_fundadores'));
  -- Uma reserva viva por pessoa: abrir a /assinar de novo dentro dos 30 minutos devolve a mesma reserva.
  select a.id, a.lote, a.valor, a.ambiente into v_id, v_lote, v_valor, v_amb from public.assinaturas_mp a
   where a.membro_id = v_uid and a.status = 'reservada' and a.preapproval_id is null and a.reserva_ate > now()
   order by a.criado_em desc limit 1;
  if v_id is not null then
    return query select v_id, v_lote, v_valor, v_amb, v_m.email;
    return;
  end if;
  update public.assinaturas_mp set status = 'expirada', atualizado_em = now()
   where membro_id = v_uid and status in ('reservada', 'pendente') and preapproval_id is null;
  v_lim  := coalesce((select valor::int from public.config where chave = 'limite_fundadores'), 50);
  v_lim1 := coalesce((select valor::int from public.config where chave = 'limite_lote1'), 10);
  v_ocup := public.vagas_ocupadas_com_reservas();
  v_amb  := case when v_m.conta_teste then 'teste' else 'producao' end;
  if exists (select 1 from public.selos s where s.membro_id = v_uid and s.fundador) then
    -- Quem já foi fundador (assinou antes e voltou) mantém o preço do lote em que entrou: o da última assinatura.
    v_lote := coalesce((select a.lote from public.assinaturas_mp a where a.membro_id = v_uid and a.status in ('cancelada','ativa','pausada')
                         order by a.criado_em desc limit 1), 2);
  elsif v_m.conta_teste or v_m.papel = 'admin' then
    v_lote := case when v_ocup < v_lim1 then 1 else 2 end;
  else
    v_lote := case when v_ocup < v_lim1 then 1 when v_ocup < v_lim then 2 else 0 end;
  end if;
  if v_lote = 0 then raise exception 'esgotado' using errcode = '54000'; end if;
  v_valor := case v_lote when 1 then coalesce((select valor::numeric from public.config where chave = 'valor_lote1'), 9.90)
                         else coalesce((select valor::numeric from public.config where chave = 'valor_lote2'), 19.90) end;
  insert into public.assinaturas_mp (membro_id, ambiente, lote, valor) values (v_uid, v_amb, v_lote, v_valor)
  returning id into v_id;
  return query select v_id, v_lote, v_valor, v_amb, v_m.email;
end $$;

-- 1b. A pessoa envia o cartão (o Worker chama com o token dela, antes de falar com o Mercado Pago). Confere que a
--     reserva é dela e está viva, impede dois envios ao mesmo tempo e devolve o que vai no POST /preapproval.
create or replace function public.iniciar_pagamento(p_assinatura bigint)
returns table (valor numeric, ambiente text, email text, tentativa int)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare v_a public.assinaturas_mp;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode = '28000'; end if;
  select * into v_a from public.assinaturas_mp a where a.id = p_assinatura and a.membro_id = auth.uid() for update;
  if not found or v_a.status <> 'reservada' or v_a.preapproval_id is not null or v_a.reserva_ate <= now() then
    raise exception 'reserva_vencida' using errcode = 'P0002';
  end if;
  if v_a.tentando_ate is not null and v_a.tentando_ate > now() then
    raise exception 'em_andamento' using errcode = '55P03';
  end if;
  update public.assinaturas_mp a set tentativas = a.tentativas + 1, tentando_ate = now() + interval '2 minutes',
         reserva_ate = greatest(a.reserva_ate, now() + interval '5 minutes'), atualizado_em = now()
   where a.id = v_a.id;
  return query select v_a.valor, v_a.ambiente, (select m.email from public.membros m where m.id = v_a.membro_id),
                      v_a.tentativas + 1;
end $$;

-- 1c. O Mercado Pago recusou o cartão: libera nova tentativa na mesma reserva.
create or replace function public.pagamento_recusado(p_segredo text, p_assinatura bigint)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.segredo_mp_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  update public.assinaturas_mp set tentando_ate = null, atualizado_em = now()
   where id = p_assinatura and status = 'reservada' and preapproval_id is null;
end $$;

-- 2. O Worker grava o id da assinatura que o Mercado Pago devolveu.
create or replace function public.vincular_preapproval(p_segredo text, p_assinatura bigint, p_preapproval text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.segredo_mp_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  update public.assinaturas_mp set preapproval_id = p_preapproval, status = 'pendente', tentando_ate = null,
         atualizado_em = now()
   where id = p_assinatura and status = 'reservada' and preapproval_id is null;
  if not found then raise exception 'Reserva não encontrada.' using errcode = 'P0002'; end if;
end $$;

-- Ambiente de uma assinatura (o Worker escolhe o token certo antes de consultar o MP).
create or replace function public.ambiente_da_assinatura(p_segredo text, p_preapproval text) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.segredo_mp_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  return (select ambiente from public.assinaturas_mp where preapproval_id = p_preapproval);
end $$;

-- 3. O Worker, depois de consultar o MP com o token, grava a situação da assinatura.
--    p_status: authorized | paused | cancelled | pending (valores da API). p_proxima: next_payment_date do MP.
create or replace function public.atualizar_assinatura_mp(p_segredo text, p_preapproval text, p_status text,
                                                          p_proxima date default null, p_referencia text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare v_a public.assinaturas_mp;
begin
  if not public.segredo_mp_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  select * into v_a from public.assinaturas_mp where preapproval_id = p_preapproval;
  if not found then raise exception 'Assinatura desconhecida.' using errcode = 'P0002'; end if;
  -- A referência que o MP devolve tem de ser a mesma que o site mandou: 'el-<id da assinatura>'.
  if p_referencia is not null and p_referencia <> 'el-' || v_a.id then
    raise exception 'Referência não confere.' using errcode = '22023';
  end if;
  update public.assinaturas_mp
     set status = case p_status when 'authorized' then case when pago_ate is null then status else 'ativa' end
                                when 'paused' then 'pausada' when 'cancelled' then 'cancelada' else status end,
         proxima_cobranca = coalesce(p_proxima, proxima_cobranca),
         atualizado_em = now()
   where id = v_a.id;
  -- Cancelou sem devolução: o selo vale até o fim do período pago, sem os 3 dias de folga.
  if p_status = 'cancelled' and v_a.pago_ate is not null then
    update public.selos set valido_ate = least(valido_ate, v_a.pago_ate), atualizado_em = now()
     where membro_id = v_a.membro_id;
  end if;
end $$;

-- 4. O Worker grava cada pagamento da assinatura (depois de consultar o MP). Aprovado: libera ou renova o selo até a
--    próxima cobrança + 3 dias e, na primeira vez, marca fundador conforme o lote reservado. Devolvido ou contestado:
--    tira o selo na hora.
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
           atualizado_em = now()
     where id = v_a.id;
  elsif p_status in ('refunded', 'charged_back') then
    update public.selos set valido_ate = v_hoje - 1, atualizado_em = now() where membro_id = v_m.id;
    update public.assinaturas_mp set pago_ate = v_hoje - 1, atualizado_em = now() where id = v_a.id;
  elsif p_status in ('rejected', 'cancelled') then
    update public.assinaturas_mp set status = case when status = 'ativa' then 'recusada' else status end,
           atualizado_em = now() where id = v_a.id;
  end if;
end $$;

-- 5. Para o aviso de "payment": acha a assinatura de um pagamento já visto.
create or replace function public.preapproval_do_pagamento(p_segredo text, p_payment text) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.segredo_mp_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  return (select a.preapproval_id from public.pagamentos_mp p join public.assinaturas_mp a on a.id = p.assinatura_id
           where p.payment_id = p_payment);
end $$;

-- 6. Conferência diária: assinaturas que o Worker deve consultar de novo no MP.
create or replace function public.assinaturas_para_conferir(p_segredo text)
returns table (preapproval_id text, ambiente text)
language plpgsql security definer set search_path = public as $$
begin
  if not public.segredo_mp_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  update public.assinaturas_mp set status = 'expirada', atualizado_em = now()
   where status = 'reservada' and reserva_ate < now() - interval '1 day';
  return query select a.preapproval_id, a.ambiente from public.assinaturas_mp a
                where a.preapproval_id is not null and a.status in ('pendente', 'ativa', 'pausada', 'recusada')
                order by a.atualizado_em limit 40;
end $$;

-- 7. A pessoa vê a própria assinatura (Perfil e página de obrigado).
create or replace function public.minha_assinatura()
returns table (status text, pago_ate date, proxima_cobranca date, valor numeric, selo_ativo boolean)
language sql stable security definer set search_path = public as $$
  select a.status, a.pago_ate, a.proxima_cobranca, a.valor, public.selo_valido(auth.uid())
    from public.assinaturas_mp a
   where a.membro_id = auth.uid() and a.status <> 'expirada'
   order by a.criado_em desc limit 1;
$$;

-- 7b. Perfil, "Trocar cartão" e "Cancelar assinatura": o Worker chama com o token da pessoa para saber qual assinatura
--     dela mexer no Mercado Pago. Só devolve a assinatura da própria pessoa.
create or replace function public.minha_preapproval()
returns table (preapproval_id text, ambiente text, valor numeric)
language sql stable security definer set search_path = public as $$
  select a.preapproval_id, a.ambiente, a.valor
    from public.assinaturas_mp a
   where a.membro_id = auth.uid() and a.preapproval_id is not null
     and a.status in ('pendente', 'ativa', 'pausada', 'recusada')
   order by a.criado_em desc limit 1;
$$;

-- 8. Painel: situação da assinatura de cada inscrito.
create or replace function public.assinaturas_admin()
returns table (membro_id uuid, status text, ambiente text, valor numeric, pago_ate date, proxima_cobranca date)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.e_admin() then raise exception 'Só a administração pode fazer isso.' using errcode = '42501'; end if;
  return query select distinct on (a.membro_id) a.membro_id, a.status, a.ambiente, a.valor, a.pago_ate, a.proxima_cobranca
                 from public.assinaturas_mp a where a.status <> 'expirada'
                order by a.membro_id, a.criado_em desc;
end $$;

-- /conheca: as vagas públicas passam a contar as reservas vivas. Revisão 78 (pedido do Cleison): os links fixos dos
-- planos saem já; a coluna link fica para não quebrar o site publicado e sempre vem vazia.
create or replace function public.vagas_publicas()
returns table (ocupadas int, limite int, limite_lote1 int, lote int, link text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_ocup int := public.vagas_ocupadas_com_reservas();
  v_lim  int := coalesce((select c.valor::int from public.config c where c.chave = 'limite_fundadores'), 50);
  v_lim1 int := coalesce((select c.valor::int from public.config c where c.chave = 'limite_lote1'), 10);
  v_lote int := case when v_ocup < v_lim1 then 1 when v_ocup < v_lim then 2 else 0 end;
begin
  return query select v_ocup, v_lim, v_lim1, v_lote, null::text;
end $$;

-- Links antigos dos planos do Mercado Pago: apagados do banco (os planos em si só se desativam na conta da Karoline).
update public.config set valor = ''
 where chave in ('link_assinatura_lote1', 'link_assinatura_lote2', 'link_assinatura') and valor <> '';

insert into public.config (chave, valor) values ('valor_lote1', '9.90'), ('valor_lote2', '19.90')
on conflict (chave) do nothing;

revoke execute on function public.reservar_assinatura(), public.iniciar_pagamento(bigint), public.minha_assinatura(),
                           public.minha_preapproval(), public.assinaturas_admin()
  from public, anon;
grant execute on function public.reservar_assinatura(), public.iniciar_pagamento(bigint), public.minha_assinatura(),
                          public.minha_preapproval(), public.assinaturas_admin()
  to authenticated;
revoke execute on function public.vincular_preapproval(text, bigint, text), public.pagamento_recusado(text, bigint),
                           public.ambiente_da_assinatura(text, text),
                           public.atualizar_assinatura_mp(text, text, text, date, text),
                           public.registrar_pagamento_mp(text, text, text, text, numeric, timestamptz, date),
                           public.preapproval_do_pagamento(text, text), public.assinaturas_para_conferir(text)
  from public;
grant execute on function public.vincular_preapproval(text, bigint, text), public.pagamento_recusado(text, bigint),
                          public.ambiente_da_assinatura(text, text),
                          public.atualizar_assinatura_mp(text, text, text, date, text),
                          public.registrar_pagamento_mp(text, text, text, text, numeric, timestamptz, date),
                          public.preapproval_do_pagamento(text, text), public.assinaturas_para_conferir(text)
  to anon, authenticated;
grant execute on function public.vagas_publicas() to anon, authenticated;

update public.config set valor = '9' where chave in ('versao_termos', 'versao_consentimento');
