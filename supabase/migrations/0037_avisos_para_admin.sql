-- Eternos Leitores · migração 0037 · avisos para a administração: e-mail ao clube e aviso no celular dos admins (revisão 81)
-- Pedido do Cleison (01/01/2027): quando alguém se inscrever e/ou pagar, o próprio site avisa o e-mail do clube; e
-- também no celular dos admins. Quatro momentos: nova inscrição, primeiro pagamento aprovado, assinatura cancelada e
-- cobrança recusada. A tabela guarda só o momento e de quem; os dados (nome, apelido, origem, lote, valor, datas) são
-- lidos na hora do envio. Nada de e-mail do inscrito nem de cartão. Cada aviso sai uma vez só. Só o Worker lê e marca,
-- com o segredo 'push' de segredos_worker (0033). Rode depois da 0036. Pode rodar de novo.

create table if not exists public.avisos_admin (
  id             bigint generated always as identity primary key,
  chave          text not null unique,
  evento         text not null check (evento in ('inscricao', 'pagamento', 'cancelamento', 'recusa')),
  membro_id      uuid not null references public.membros(id) on delete cascade,
  assinatura_id  bigint references public.assinaturas_mp(id) on delete cascade,
  criado_em      timestamptz not null default now(),
  email_em       timestamptz,
  push_em        timestamptz,
  tentativas     int not null default 0
);
alter table public.avisos_admin enable row level security;
revoke all on public.avisos_admin from anon, authenticated;

-- Nova inscrição: quando as boas-vindas se completam pela primeira vez.
create or replace function public.aviso_admin_inscricao() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.boas_vindas_em is null and new.boas_vindas_em is not null then
    insert into public.avisos_admin (chave, evento, membro_id) values ('inscricao:' || new.id, 'inscricao', new.id)
    on conflict (chave) do nothing;
  end if;
  return new;
end $$;
revoke execute on function public.aviso_admin_inscricao() from public, anon, authenticated;
drop trigger if exists ao_concluir_boas_vindas on public.membros;
create trigger ao_concluir_boas_vindas after update of boas_vindas_em on public.membros
  for each row execute function public.aviso_admin_inscricao();

-- Assinatura: primeiro pagamento aprovado, cancelamento e recusa (uma vez por assinatura; recusa uma vez por dia).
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
  end if;
  return new;
end $$;
revoke execute on function public.aviso_admin_assinatura() from public, anon, authenticated;
drop trigger if exists ao_mudar_assinatura on public.assinaturas_mp;
create trigger ao_mudar_assinatura after update of status on public.assinaturas_mp
  for each row execute function public.aviso_admin_assinatura();

-- O Worker lê os avisos que faltam mandar (até 20, dos últimos 2 dias, no máximo 5 tentativas), já com os dados.
create or replace function public.avisos_admin_pendentes(p_segredo text)
returns table (id bigint, evento text, nome text, apelido text, origem text, lote int, valor numeric,
               quando timestamptz, selo_ate date, pago_ate date, teste boolean, falta_email boolean, falta_push boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.segredo_push_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  return query
    select v.id, v.evento, m.nome, m.apelido, m.origem, a.lote, a.valor, v.criado_em,
           (select s.valido_ate from public.selos s where s.membro_id = v.membro_id), a.pago_ate, m.conta_teste,
           v.email_em is null, v.push_em is null
      from public.avisos_admin v
      join public.membros m on m.id = v.membro_id
      left join public.assinaturas_mp a on a.id = v.assinatura_id
     where (v.email_em is null or v.push_em is null) and v.criado_em > now() - interval '2 days' and v.tentativas < 5
     order by v.id limit 20;
end $$;

-- Aparelhos das contas admin (só os que ativaram os avisos no Perfil).
create or replace function public.aparelhos_dos_admins(p_segredo text)
returns table (id bigint, endpoint text, p256dh text, auth text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.segredo_push_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  return query select s.id, s.endpoint, s.p256dh, s.auth from public.assinaturas_push s
                 join public.membros m on m.id = s.membro_id
                where m.papel = 'admin' order by s.id limit 45;
end $$;

-- O Worker marca o que mandou (e-mail, celular ou os dois) e apaga os aparelhos que não existem mais (404/410).
create or replace function public.aviso_admin_enviado(p_segredo text, p_aviso bigint, p_email boolean, p_push boolean,
                                                      p_apagar text[] default '{}')
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.segredo_push_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  delete from public.assinaturas_push where endpoint = any(coalesce(p_apagar, '{}'));
  update public.avisos_admin
     set email_em = case when p_email then coalesce(email_em, now()) else email_em end,
         push_em  = case when p_push  then coalesce(push_em, now())  else push_em  end,
         tentativas = tentativas + 1
   where id = p_aviso;
end $$;

revoke execute on function public.avisos_admin_pendentes(text), public.aparelhos_dos_admins(text),
                           public.aviso_admin_enviado(text, bigint, boolean, boolean, text[]) from public;
grant execute on function public.avisos_admin_pendentes(text), public.aparelhos_dos_admins(text),
                          public.aviso_admin_enviado(text, bigint, boolean, boolean, text[]) to anon, authenticated;

-- Selo à mão (revisão 81, aprovado pelo Cleison): quem tem assinatura em andamento no Mercado Pago (pendente, ativa,
-- pausada ou recusada) tem o selo decidido pelo Mercado Pago; liberar, renovar ou tirar à mão é recusado.
create or replace function public.assinatura_em_andamento(p_membro_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.assinaturas_mp a
                  where a.membro_id = p_membro_id and a.status in ('pendente', 'ativa', 'pausada', 'recusada'));
$$;
revoke execute on function public.assinatura_em_andamento(uuid) from public, anon, authenticated;

create or replace function public.liberar_selo(p_membro_id uuid, p_valido_ate date default null) returns date
language plpgsql security definer set search_path = public as $$
declare
  v_hoje   date := (now() at time zone 'America/Sao_Paulo')::date;
  v_ate    date := coalesce(p_valido_ate, v_hoje + 35);
  v_limite int  := coalesce((select valor::int from public.config where chave = 'limite_fundadores'), 30);
  v_fora   boolean;
begin
  if not public.e_admin() then raise exception 'Só a administração libera o selo.'; end if;
  if public.assinatura_em_andamento(p_membro_id) then
    raise exception 'O selo desta pessoa segue a assinatura do Mercado Pago.' using errcode = '42501';
  end if;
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

create or replace function public.tirar_selo(p_membro_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só a administração tira o selo.'; end if;
  if public.assinatura_em_andamento(p_membro_id) then
    raise exception 'O selo desta pessoa segue a assinatura do Mercado Pago.' using errcode = '42501';
  end if;
  update public.selos
     set valido_ate = (now() at time zone 'America/Sao_Paulo')::date - 1,
         liberado_por = auth.uid(), atualizado_em = now()
   where membro_id = p_membro_id;
end;
$$;
revoke execute on function public.liberar_selo(uuid, date), public.tirar_selo(uuid) from public, anon;
grant execute on function public.liberar_selo(uuid, date), public.tirar_selo(uuid) to authenticated;
