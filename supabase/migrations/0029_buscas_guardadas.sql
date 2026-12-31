-- Eternos Leitores · migração 0029 · buscas de livro guardadas, 50 por pessoa e teto do site no Google (revisão 69)
-- Aprovado pelo Cleison (31/12/2026). Vale para a busca de capa e para o leitor de código de barras (ISBN).
-- (1) O resultado de cada ISBN e de cada título com autor já buscados fica guardado por 90 dias; repetir a busca não
--     consulta ninguém e não conta no limite. Não guarda quem buscou.
-- (2) Cada pessoa com selo faz até 50 buscas novas por dia (antes 15). Admin não conta.
-- (3) O site faz até 800 chamadas por dia ao Google Books (cota padrão de 1.000). Passado o teto, o Worker segue só na
--     BrasilAPI e na Open Library.
-- Só o Worker grava o resultado e gasta o teto: ele manda um segredo que fica na tabela segredos_worker, que ninguém lê
-- pela API. O Cleison grava o segredo no SQL Editor (Parte 5, item 7) e o mesmo valor vai no Worker como BUSCAS_SEGREDO.
-- Rode depois da 0028, só na versão da revisão 69 (depois de a 68 estar publicada). Pode rodar de novo.

create table if not exists public.segredos_worker (
  chave text primary key,
  valor text not null check (char_length(valor) >= 32)
);
alter table public.segredos_worker enable row level security;
revoke all on public.segredos_worker from anon, authenticated;

create or replace function public.segredo_worker_ok(p_segredo text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_segredo is not null
     and exists (select 1 from public.segredos_worker where chave = 'buscas' and valor = p_segredo);
$$;
revoke execute on function public.segredo_worker_ok(text) from public, anon, authenticated;

create table if not exists public.buscas_guardadas (
  chave     text primary key,
  resposta  jsonb not null check (jsonb_typeof(resposta) = 'array' and pg_column_size(resposta) <= 65536),
  criado_em timestamptz not null default now()
);
alter table public.buscas_guardadas drop constraint if exists buscas_guardadas_chave;
alter table public.buscas_guardadas add constraint buscas_guardadas_chave check (
  chave ~ '^isbn:97[89][0-9]{10}$' or (chave like 'capa:%|%' and char_length(chave) between 8 and 400));
alter table public.buscas_guardadas enable row level security;
revoke all on public.buscas_guardadas from anon, authenticated;

create table if not exists public.cota_google (
  dia   date primary key,
  total int not null default 0
);
alter table public.cota_google enable row level security;
revoke all on public.cota_google from anon, authenticated;

-- Chave da busca, montada igual pelo Worker e pelo banco: isbn:<13 números> ou capa:<título>|<autor> em minúsculas,
-- sem espaços nas pontas e com espaços repetidos reduzidos a um.
create or replace function public.chave_busca(p_tipo text, p_a text, p_b text default null) returns text
language sql immutable set search_path = public as $$
  select case p_tipo
    when 'isbn' then 'isbn:' || regexp_replace(coalesce(p_a, ''), '[^0-9]', '', 'g')
    else 'capa:' || lower(regexp_replace(btrim(coalesce(p_a, '')), '\s+', ' ', 'g')) || '|'
                 || lower(regexp_replace(btrim(coalesce(p_b, '')), '\s+', ' ', 'g'))
  end;
$$;

-- Ler uma busca guardada: quem tem selo ou é admin (os outros nem chegam a buscar). Nulo se não houver ou se tiver
-- mais de 90 dias.
create or replace function public.pegar_busca_guardada(p_chave text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.tem_acesso_extras() then
    raise exception 'Busca de livro só para quem tem o selo Eterno Leitor.' using errcode = '42501';
  end if;
  return (select resposta from public.buscas_guardadas
           where chave = p_chave and criado_em > now() - interval '90 days');
end $$;

create or replace function public.guardar_busca(p_segredo text, p_chave text, p_resposta jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.segredo_worker_ok(p_segredo) then
    raise exception 'Só o Worker grava buscas.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_resposta) <> 'array' or jsonb_array_length(p_resposta) = 0 or jsonb_array_length(p_resposta) > 20 then
    raise exception 'Resposta inválida.' using errcode = '22023';
  end if;
  insert into public.buscas_guardadas as b (chave, resposta) values (p_chave, p_resposta)
  on conflict (chave) do update set resposta = excluded.resposta, criado_em = now();
  delete from public.buscas_guardadas where criado_em < now() - interval '90 days';
end $$;

-- Antes de cada chamada ao Google Books. true até 800 no dia (horário de Brasília).
create or replace function public.usar_cota_google(p_segredo text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_dia date := (now() at time zone 'America/Sao_Paulo')::date; v_total int;
begin
  if not public.segredo_worker_ok(p_segredo) then
    raise exception 'Só o Worker usa a cota.' using errcode = '42501';
  end if;
  insert into public.cota_google as c (dia, total) values (v_dia, 1)
  on conflict (dia) do update set total = c.total + 1
  returning total into v_total;
  delete from public.cota_google where dia < v_dia - 30;
  return v_total <= 800;
end $$;

-- Limite por pessoa sobe de 15 para 50 (só busca nova; a guardada não chama esta função).
create or replace function public.usar_busca_capa() returns boolean
language plpgsql security definer set search_path = public as $$
declare v_dia date := (now() at time zone 'America/Sao_Paulo')::date; v_total int;
begin
  if auth.uid() is null then return false; end if;
  if public.e_admin() then return true; end if;
  if not public.tem_acesso_extras() then return false; end if;
  insert into public.buscas_capa as b (membro_id, dia, total) values (auth.uid(), v_dia, 1)
  on conflict (membro_id, dia) do update set total = b.total + 1
  returning total into v_total;
  delete from public.buscas_capa where dia < v_dia - 7;
  return v_total <= 50;
end $$;

revoke execute on function public.pegar_busca_guardada(text), public.guardar_busca(text, text, jsonb),
                           public.usar_cota_google(text), public.usar_busca_capa() from public, anon;
grant execute on function public.pegar_busca_guardada(text), public.guardar_busca(text, text, jsonb),
                          public.usar_cota_google(text), public.usar_busca_capa() to authenticated;
grant execute on function public.chave_busca(text, text, text) to authenticated;
