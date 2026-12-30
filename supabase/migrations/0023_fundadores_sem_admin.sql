-- Eternos Leitores · migração 0023 · contador de fundadores ignora as contas de administração
-- Revisão 54 (decisão do Cleison, 30/12/2026). Admin pode ter selo para testar sem ocupar vaga do lote dos 30 e
-- nunca recebe a etiqueta "Fundador". Pode rodar a qualquer momento depois da 0021: só redefine duas funções e
-- corrige as linhas de admin que já existem.

update public.selos s set fundador = false
  from public.membros m
 where m.id = s.membro_id and m.papel = 'admin' and s.fundador;

create or replace function public.liberar_selo(p_membro_id uuid, p_valido_ate date default null)
returns date
language plpgsql security definer set search_path = public as $$
declare
  v_hoje   date := (now() at time zone 'America/Sao_Paulo')::date;
  v_ate    date := coalesce(p_valido_ate, v_hoje + 35);
  v_limite int  := coalesce((select valor::int from public.config where chave = 'limite_fundadores'), 30);
  v_admin  boolean;
begin
  if not public.e_admin() then raise exception 'Só a administração libera o selo.'; end if;
  select papel = 'admin' into v_admin from public.membros where id = p_membro_id;
  if v_admin is null then raise exception 'Membro não encontrado.'; end if;
  if v_ate < v_hoje then raise exception 'A validade não pode ser anterior a hoje.'; end if;
  perform pg_advisory_xact_lock(hashtext('selos_fundadores'));
  insert into public.selos (membro_id, valido_ate, fundador, liberado_por)
  values (p_membro_id, v_ate,
          not v_admin and (select count(*) from public.selos s join public.membros m on m.id = s.membro_id
                           where s.fundador and m.papel <> 'admin') < v_limite,
          auth.uid())
  on conflict (membro_id) do update
    set valido_ate = excluded.valido_ate, liberado_por = excluded.liberado_por, atualizado_em = now();
  return v_ate;
end;
$$;

create or replace function public.fundadores_resumo()
returns table (fundadores int, limite int, com_selo_ativo int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só a administração vê o contador.'; end if;
  return query
    select (select count(*)::int from public.selos s join public.membros m on m.id = s.membro_id
             where s.fundador and m.papel <> 'admin'),
           coalesce((select valor::int from public.config where chave = 'limite_fundadores'), 30),
           (select count(*)::int from public.selos s join public.membros m on m.id = s.membro_id
             where m.papel <> 'admin'
               and s.valido_ate >= (now() at time zone 'America/Sao_Paulo')::date);
end;
$$;

revoke execute on function public.liberar_selo(uuid, date), public.fundadores_resumo() from public, anon;
grant execute on function public.liberar_selo(uuid, date), public.fundadores_resumo() to authenticated;
