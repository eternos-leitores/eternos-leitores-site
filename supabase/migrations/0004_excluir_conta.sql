-- Eternos Leitores · migração 0004 · excluir a própria conta (perfil)
-- Apaga o usuário em auth.users; membros, consentimentos, leituras e registros saem em cascata.

create or replace function public.excluir_minha_conta(p_confirmacao text)
returns void
language plpgsql security definer set search_path = public, auth as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Entre na sua conta para excluí-la.' using errcode = '28000';
  end if;
  if p_confirmacao is distinct from 'EXCLUIR' then
    raise exception 'Digite EXCLUIR para confirmar.' using errcode = '22023';
  end if;
  if exists (select 1 from public.membros where id = v_uid and papel = 'admin') then
    raise exception 'Conta de administração não se exclui pelo site.' using errcode = '42501';
  end if;
  delete from auth.users where id = v_uid;
end;
$$;

revoke execute on function public.excluir_minha_conta(text) from public, anon;
grant execute on function public.excluir_minha_conta(text) to authenticated;
