-- Eternos Leitores · migração 0008 · administradores master e troca de papel só por admin (revisão 5)
-- Só aditiva. Depende de 0001 a 0007.
-- Esta migração NÃO tem e-mail de ninguém. Os e-mails dos masters entram pelo arquivo semente_admins.sql, que fica
-- fora do repositório e é rodado uma vez no SQL Editor (Parte 2.1 das instruções).

-- 1. Lista de e-mails master. Ninguém grava pela API: só o SQL Editor (postgres) escreve aqui.
create table public.admins_master (
  email text primary key check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);
alter table public.admins_master enable row level security;
revoke all on public.admins_master from anon, authenticated;
grant select on public.admins_master to authenticated;
create policy admins_master_ler on public.admins_master for select to authenticated using (public.e_admin());

-- 2. Quando uma conta master confirma o e-mail (código ou Google), vira admin.
-- O papel só é dado com email_confirmed_at preenchido: com o código por e-mail, o Supabase cria o usuário antes
-- de a pessoa digitar o código, e quem só digitou o e-mail de outra pessoa não pode virar admin.
-- O nome do gatilho começa com "ao_u" para rodar depois de ao_criar_usuario (gatilhos rodam em ordem alfabética).
create or replace function public.promover_master() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email_confirmed_at is not null
     and exists (select 1 from public.admins_master where email = lower(new.email)) then
    update public.membros set papel = 'admin' where id = new.id and papel <> 'admin';
  end if;
  return new;
end;
$$;
revoke execute on function public.promover_master() from public, anon, authenticated;

create trigger ao_usuario_confirmado
  after insert or update of email_confirmed_at on auth.users
  for each row execute function public.promover_master();

-- 3. Só admin dá ou tira admin de outra conta, sempre por esta função.
-- Regras: ninguém muda o próprio papel; conta master não perde admin pelo site; o site nunca fica sem admin.
create or replace function public.definir_papel(p_membro_id uuid, p_papel text) returns void
language plpgsql security definer set search_path = public as $$
declare v_email text;
begin
  if not public.e_admin() then
    raise exception 'Só a administração do clube muda quem é admin.' using errcode = '42501';
  end if;
  if p_papel not in ('membro', 'admin') then
    raise exception 'Papel inválido.' using errcode = '22023';
  end if;
  if p_membro_id = auth.uid() then
    raise exception 'Você não pode mudar o seu próprio papel.' using errcode = '42501';
  end if;
  select email into v_email from public.membros where id = p_membro_id;
  if v_email is null then
    raise exception 'Membro não encontrado.' using errcode = 'P0002';
  end if;
  if p_papel = 'membro' and exists (select 1 from public.admins_master where email = v_email) then
    raise exception 'Conta master só muda pelo SQL Editor do Supabase.' using errcode = '42501';
  end if;
  update public.membros set papel = p_papel where id = p_membro_id;
end;
$$;
revoke execute on function public.definir_papel(uuid, text) from public, anon;
grant execute on function public.definir_papel(uuid, text) to authenticated;
