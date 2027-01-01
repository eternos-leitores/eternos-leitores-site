-- Eternos Leitores · migração 0036 · admin só pelo SQL Editor do Supabase (revisão 80)
-- Pedido do Cleison (01/01/2027): "Essa opção de tornar alguém admin não pode estar disponível no site, apenas via
-- supabase". O painel perde os botões "Tornar admin" e "Tirar admin", e a função definir_papel fica fechada para a API
-- e, mesmo chamada, recusa. Quem é admin passa a mudar só pelo SQL Editor (semente_admins.sql para master, ou
-- update public.membros set papel = ... where email = ...). Também: botão "Conferir no Mercado Pago" do painel (a
-- função preapproval_do_membro, só para admin). Rode depois da 0035. Pode rodar de novo.

create or replace function public.definir_papel(p_membro_id uuid, p_papel text) returns void
language plpgsql security definer set search_path = public as $$
begin
  raise exception 'Quem é admin só muda pelo SQL Editor do Supabase.' using errcode = '42501';
end;
$$;
revoke execute on function public.definir_papel(uuid, text) from public, anon, authenticated;

-- Conferência: admins que não estão na lista de masters (dados antes pelo painel). Se aparecer alguém que não deveria,
-- tire pelo SQL Editor: update public.membros set papel = 'membro' where email = '...';
select m.email, m.papel from public.membros m
 where m.papel = 'admin' and not exists (select 1 from public.admins_master a where a.email = m.email);

-- Botão "Conferir no Mercado Pago" (revisão 80): o Worker, com o token do admin que tocou, pergunta qual assinatura
-- daquele inscrito conferir. Só admin chama; devolve só o id da assinatura no Mercado Pago e o ambiente.
create or replace function public.preapproval_do_membro(p_membro_id uuid)
returns table (preapproval_id text, ambiente text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.e_admin() then raise exception 'Só a administração pode fazer isso.' using errcode = '42501'; end if;
  return query select a.preapproval_id, a.ambiente from public.assinaturas_mp a
                where a.membro_id = p_membro_id and a.preapproval_id is not null and a.status <> 'expirada'
                order by a.criado_em desc limit 1;
end $$;
revoke execute on function public.preapproval_do_membro(uuid) from public, anon;
grant execute on function public.preapproval_do_membro(uuid) to authenticated;
