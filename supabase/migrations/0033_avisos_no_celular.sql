-- Eternos Leitores · migração 0033 · avisos no celular (notificações do app) e lembrete da véspera (revisão 75)
-- Aprovado pelo Cleison (31/12/2026). Quem entrou ativa os avisos no Perfil; o aparelho fica guardado aqui (endereço de
-- avisos e as duas chaves públicas que o navegador gera). A Karol manda avisos pelo painel e o Worker manda sozinho um
-- lembrete na véspera de cada encontro mensal. Todos os inscritos que ativaram recebem, com ou sem selo.
-- Só o Worker lê os aparelhos: ele manda o segredo 'push' de segredos_worker (Parte 5, item 9), igual ao BUSCAS_SEGREDO.
-- O termo continua na versão 8 (a 0032 já sobe a versão e o texto já tem a frase dos avisos): rode esta logo depois da
-- 0032, na mesma janela, antes do push. Precisa da 0029 (tabela segredos_worker). Pode rodar de novo.

-- 1. Aparelhos -------------------------------------------------------------------------------------------------------
create table if not exists public.assinaturas_push (
  id            bigint generated always as identity primary key,
  membro_id     uuid not null references public.membros(id) on delete cascade,
  endpoint      text not null unique check (endpoint ~ '^https://[^\s"<>]+$' and char_length(endpoint) <= 1000),
  p256dh        text not null check (p256dh ~ '^[A-Za-z0-9_-]{40,120}$'),
  auth          text not null check (auth ~ '^[A-Za-z0-9_-]{16,40}$'),
  criado_em     timestamptz not null default now()
);
create index if not exists assinaturas_push_membro on public.assinaturas_push (membro_id);
alter table public.assinaturas_push enable row level security;
revoke all on public.assinaturas_push from anon, authenticated;

-- Ativar neste aparelho. O mesmo endereço passa para a conta de quem ativou por último. Até 5 aparelhos por pessoa.
create or replace function public.ativar_avisos(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Entre na sua conta.' using errcode = '28000'; end if;
  perform pg_advisory_xact_lock(hashtext('assinaturas_push:' || v_uid::text));
  insert into public.assinaturas_push (membro_id, endpoint, p256dh, auth)
  values (v_uid, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set membro_id = excluded.membro_id, p256dh = excluded.p256dh,
                                       auth = excluded.auth, criado_em = now();
  delete from public.assinaturas_push
   where membro_id = v_uid
     and id not in (select id from public.assinaturas_push where membro_id = v_uid order by criado_em desc limit 5);
end $$;

create or replace function public.desativar_avisos(p_endpoint text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode = '28000'; end if;
  delete from public.assinaturas_push where endpoint = p_endpoint and membro_id = auth.uid();
end $$;

-- 2. Avisos enviados ---------------------------------------------------------------------------------------------------
create table if not exists public.avisos_push (
  id            bigint generated always as identity primary key,
  tipo          text not null check (tipo in ('painel', 'lembrete')),
  titulo        text not null check (char_length(btrim(titulo)) between 1 and 60),
  texto         text not null check (char_length(btrim(texto)) between 1 and 160),
  url           text not null default '/' check (url ~ '^/[A-Za-z0-9/._?=&%-]*$' and char_length(url) <= 300),
  encontro_id   bigint unique references public.encontros(id) on delete set null,
  enviado_por   uuid references public.membros(id) on delete set null,
  cursor_id     bigint not null default 0,
  concluido_em  timestamptz,
  criado_em     timestamptz not null default now()
);
alter table public.avisos_push enable row level security;
revoke all on public.avisos_push from anon, authenticated;

create or replace function public.segredo_push_ok(p_segredo text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_segredo is not null
     and exists (select 1 from public.segredos_worker where chave = 'push' and valor = p_segredo);
$$;
revoke execute on function public.segredo_push_ok(text) from public, anon, authenticated;

-- Painel: só admin cria o aviso; devolve o id e quantos aparelhos vão receber.
create or replace function public.registrar_aviso(p_titulo text, p_texto text, p_url text default '/')
returns table (aviso_id bigint, aparelhos int)
language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  if not public.e_admin() then raise exception 'Só a administração pode fazer isso.' using errcode = '42501'; end if;
  insert into public.avisos_push (tipo, titulo, texto, url, enviado_por)
  values ('painel', btrim(p_titulo), btrim(p_texto), coalesce(nullif(btrim(p_url), ''), '/'), auth.uid())
  returning id into v_id;
  return query select v_id, (select count(*)::int from public.assinaturas_push);
end $$;

-- Quantos aparelhos receberiam agora (para a pergunta "Enviar para N aparelhos?").
create or replace function public.contar_aparelhos() returns int
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só a administração pode fazer isso.' using errcode = '42501'; end if;
  return (select count(*)::int from public.assinaturas_push);
end $$;

-- Lembrete da véspera: o Cron do Worker chama. Cria (uma vez só por encontro) o aviso do encontro mensal publicado que
-- acontece amanhã no horário de Brasília e devolve os avisos de lembrete ainda não concluídos.
create or replace function public.lembretes_pendentes(p_segredo text)
returns table (aviso_id bigint, titulo text, texto text, url text)
language plpgsql security definer set search_path = public as $$
begin
  if not public.segredo_push_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  insert into public.avisos_push (tipo, titulo, texto, url, encontro_id)
  select 'lembrete', 'Eternos Leitores',
         'Amanhã tem encontro do clube às '
           || case when extract(minute from e.inicio at time zone 'America/Sao_Paulo') = 0
                   then to_char(e.inicio at time zone 'America/Sao_Paulo', 'FMHH24') || 'h'
                   else to_char(e.inicio at time zone 'America/Sao_Paulo', 'FMHH24"h"MI') end
           || '. Até lá!',
         '/calendario.html', e.id
    from public.encontros e
   where e.publicado and e.tipo = 'mensal_aberto'
     and (e.inicio at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date + 1
  on conflict (encontro_id) do nothing;
  return query
  select a.id, a.titulo, a.texto, a.url from public.avisos_push a
   where a.tipo = 'lembrete' and a.concluido_em is null and a.criado_em > now() - interval '1 day';
end $$;

-- O Worker pega o aviso (só dos últimos 2 dias) e um lote de aparelhos depois do último id enviado.
create or replace function public.lote_de_aparelhos(p_segredo text, p_aviso bigint, p_limite int default 40)
returns table (id bigint, endpoint text, p256dh text, auth text)
language plpgsql security definer set search_path = public as $$
declare v_cursor bigint;
begin
  if not public.segredo_push_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  select a.cursor_id into v_cursor from public.avisos_push a
   where a.id = p_aviso and a.concluido_em is null and a.criado_em > now() - interval '2 days';
  if not found then return; end if;
  return query select s.id, s.endpoint, s.p256dh, s.auth from public.assinaturas_push s
                where s.id > v_cursor order by s.id limit least(greatest(p_limite, 1), 45);
end $$;

-- Depois de cada lote: avança o cursor, apaga os aparelhos que não existem mais (404/410) e conclui quando acabar.
create or replace function public.lote_enviado(p_segredo text, p_aviso bigint, p_ultimo_id bigint,
                                               p_apagar text[] default '{}', p_concluiu boolean default false)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.segredo_push_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  delete from public.assinaturas_push where endpoint = any(coalesce(p_apagar, '{}'));
  update public.avisos_push
     set cursor_id = greatest(cursor_id, coalesce(p_ultimo_id, 0)),
         concluido_em = case when p_concluiu then now() else concluido_em end
   where id = p_aviso;
end $$;

-- O aviso a enviar (o Worker monta a notificação com isto).
create or replace function public.aviso_para_envio(p_segredo text, p_aviso bigint)
returns table (titulo text, texto text, url text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.segredo_push_ok(p_segredo) then raise exception 'Segredo inválido.' using errcode = '42501'; end if;
  return query select a.titulo, a.texto, a.url from public.avisos_push a
                where a.id = p_aviso and a.concluido_em is null and a.criado_em > now() - interval '2 days';
end $$;

revoke execute on function public.ativar_avisos(text, text, text), public.desativar_avisos(text),
                           public.registrar_aviso(text, text, text), public.contar_aparelhos()
  from public, anon;
grant execute on function public.ativar_avisos(text, text, text), public.desativar_avisos(text),
                          public.registrar_aviso(text, text, text), public.contar_aparelhos()
  to authenticated;
-- As do Worker ficam para anon (a chave pública do site), protegidas pelo segredo.
revoke execute on function public.lembretes_pendentes(text), public.lote_de_aparelhos(text, bigint, int),
                           public.lote_enviado(text, bigint, bigint, text[], boolean),
                           public.aviso_para_envio(text, bigint) from public;
grant execute on function public.lembretes_pendentes(text), public.lote_de_aparelhos(text, bigint, int),
                          public.lote_enviado(text, bigint, bigint, text[], boolean),
                          public.aviso_para_envio(text, bigint) to anon, authenticated;
