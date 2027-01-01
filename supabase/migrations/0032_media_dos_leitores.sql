-- Eternos Leitores · migração 0032 · média dos leitores na biblioteca pessoal e termo versão 8 (revisão 75)
-- Aprovado pelo Cleison (31/12/2026). Ao cadastrar um livro na biblioteca pessoal (e no cartão dele), quem tem selo vê
-- "Nota dos leitores: 4,3 · 12 avaliações": a média das estrelas das avaliações dos livros do clube e das notas dadas
-- aos livros pessoais concluídos, do mesmo título, sem nome e sem comentário, só com pelo menos 3 pessoas.
-- O mesmo livro: ISBN igual quando os dois têm; senão título e autor iguais (minúsculas, sem espaços repetidos).
-- Cada pessoa conta uma vez (vale a nota do livro do clube, se ela tiver as duas). A biblioteca passa a guardar o ISBN.
-- Foto da capa (revisão 75, aprovado pelo Cleison): quem assina envia uma foto da capa de um livro pessoal. O navegador
-- reduz a foto para uns 40 KB (WebP); ela fica no bucket privado "capas-pessoais", na pasta da própria pessoa, e só
-- ela vê (URL assinada). Termo versão 8 (média dos leitores e fotos de capa): todos aceitam de novo. Rode logo antes
-- do push da versão da revisão 75, depois da 0031. Pode rodar de novo.

alter table public.livros_pessoais add column if not exists isbn text;
alter table public.livros_pessoais drop constraint if exists livros_pessoais_isbn;
alter table public.livros_pessoais add constraint livros_pessoais_isbn check (isbn is null or isbn ~ '^97[89][0-9]{10}$');
create index if not exists livros_pessoais_isbn_idx on public.livros_pessoais (isbn) where isbn is not null;

-- Foto da capa ------------------------------------------------------------------------------------------------------
alter table public.livros_pessoais add column if not exists capa_arquivo text;
alter table public.livros_pessoais drop constraint if exists livros_pessoais_capa_arquivo;
alter table public.livros_pessoais add constraint livros_pessoais_capa_arquivo check (capa_arquivo is null or (
  split_part(capa_arquivo, '/', 1) = membro_id::text
  and capa_arquivo ~ '^[0-9a-f-]{36}/[0-9]{1,12}-[0-9]{10,13}\.(webp|jpg)$'));
alter table public.livros_pessoais drop constraint if exists livros_pessoais_capa_fonte;
alter table public.livros_pessoais add constraint livros_pessoais_capa_fonte
  check (capa_fonte is null or capa_fonte in ('google_books', 'open_library', 'brasilapi', 'foto'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('capas-pessoais', 'capas-pessoais', false, 102400, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 102400, allowed_mime_types = array['image/webp', 'image/jpeg'];

-- Cada pessoa só mexe na própria pasta. Enviar exige selo; ver e apagar não (os dados são dela).
drop policy if exists capas_pessoais_ver on storage.objects;
drop policy if exists capas_pessoais_enviar on storage.objects;
drop policy if exists capas_pessoais_trocar on storage.objects;
drop policy if exists capas_pessoais_apagar on storage.objects;
create policy capas_pessoais_ver on storage.objects for select to authenticated
  using (bucket_id = 'capas-pessoais' and split_part(name, '/', 1) = auth.uid()::text);
create policy capas_pessoais_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'capas-pessoais' and split_part(name, '/', 1) = auth.uid()::text and public.tem_acesso_extras());
create policy capas_pessoais_trocar on storage.objects for update to authenticated
  using (bucket_id = 'capas-pessoais' and split_part(name, '/', 1) = auth.uid()::text)
  with check (bucket_id = 'capas-pessoais' and split_part(name, '/', 1) = auth.uid()::text and public.tem_acesso_extras());
create policy capas_pessoais_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'capas-pessoais' and split_part(name, '/', 1) = auth.uid()::text);

-- Liga a foto já enviada ao livro: tira a capa da internet e marca a origem 'foto'.
create or replace function public.definir_foto_capa(p_id bigint, p_arquivo text) returns public.livros_pessoais
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.exigir_selo_biblioteca(); v_linha public.livros_pessoais;
begin
  if p_arquivo is null or split_part(p_arquivo, '/', 1) <> v_uid::text
     or split_part(split_part(p_arquivo, '/', 2), '-', 1) <> p_id::text then
    raise exception 'Arquivo da foto inválido.' using errcode = '22023';
  end if;
  update public.livros_pessoais
     set capa_arquivo = p_arquivo, capa_url = null, capa_fonte = 'foto', atualizado_em = now()
   where id = p_id and membro_id = v_uid
  returning * into v_linha;
  if not found then raise exception 'Livro não encontrado.' using errcode = 'P0002'; end if;
  return v_linha;
end $$;
revoke execute on function public.definir_foto_capa(bigint, text) from public, anon;
grant execute on function public.definir_foto_capa(bigint, text) to authenticated;

create or replace function public.normalizar_titulo(p text) returns text
language sql immutable set search_path = public as $$
  -- translate antes de lower: funciona com acentos mesmo em banco com collation C.
  select lower(translate(regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g'),
               'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'áàâãäéèêëíìîïóòôõöúùûüçñ'));
$$;

-- Adicionar e editar ganham p_isbn (opcional). As versões antigas saem para não haver duas funções com o mesmo nome.
drop function if exists public.adicionar_livro_pessoal(text, text, int, text, text);
drop function if exists public.editar_livro_pessoal(bigint, text, text, int, text, text);

create or replace function public.adicionar_livro_pessoal(p_titulo text, p_autor text, p_paginas int default null,
                                                          p_capa_url text default null, p_capa_fonte text default null,
                                                          p_isbn text default null)
returns public.livros_pessoais
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.exigir_selo_biblioteca(); v_linha public.livros_pessoais;
begin
  perform pg_advisory_xact_lock(hashtext('livros_pessoais:' || v_uid::text));
  if (select count(*) from public.livros_pessoais where membro_id = v_uid) >= 200 then
    raise exception 'limite_200' using errcode = '54000';
  end if;
  insert into public.livros_pessoais (membro_id, titulo, autor, paginas, capa_url, capa_fonte, isbn)
  values (v_uid, btrim(p_titulo), btrim(p_autor), p_paginas, nullif(btrim(p_capa_url), ''), p_capa_fonte,
          nullif(regexp_replace(coalesce(p_isbn, ''), '[^0-9]', '', 'g'), ''))
  returning * into v_linha;
  return v_linha;
end $$;

create or replace function public.editar_livro_pessoal(p_id bigint, p_titulo text, p_autor text, p_paginas int default null,
                                                       p_capa_url text default null, p_capa_fonte text default null,
                                                       p_isbn text default null)
returns public.livros_pessoais
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.exigir_selo_biblioteca(); v_linha public.livros_pessoais;
begin
  update public.livros_pessoais
     set titulo = btrim(p_titulo), autor = btrim(p_autor), paginas = p_paginas,
         capa_url = nullif(btrim(p_capa_url), ''), capa_fonte = p_capa_fonte,
         capa_arquivo = case when p_capa_fonte = 'foto' then capa_arquivo end,
         isbn = coalesce(nullif(regexp_replace(coalesce(p_isbn, ''), '[^0-9]', '', 'g'), ''), isbn),
         atualizado_em = now()
   where id = p_id and membro_id = v_uid
  returning * into v_linha;
  if not found then raise exception 'Livro não encontrado.' using errcode = 'P0002'; end if;
  return v_linha;
end $$;

-- Média dos leitores para um título. Só quem tem selo (ou admin) chama. Nulo com menos de 3 pessoas.
create or replace function public.media_dos_leitores(p_titulo text, p_autor text, p_isbn text default null)
returns table (media numeric, total int)
language plpgsql stable security definer set search_path = public as $$
declare v_isbn text := nullif(regexp_replace(coalesce(p_isbn, ''), '[^0-9]', '', 'g'), '');
        v_t text := public.normalizar_titulo(p_titulo); v_a text := public.normalizar_titulo(p_autor);
begin
  if not public.tem_acesso_extras() then
    raise exception 'Só para quem tem o selo Eterno Leitor.' using errcode = '42501';
  end if;
  return query
  with notas as (
    select a.membro_id, a.estrelas::numeric as nota, 1 as prioridade
      from public.avaliacoes a join public.livros l on l.id = a.livro_id
     where l.publicado
       and ((v_isbn is not null and l.isbn = v_isbn)
            or (public.normalizar_titulo(l.titulo) = v_t and public.normalizar_titulo(l.autor) = v_a))
    union all
    select p.membro_id, p.nota::numeric, 2
      from public.livros_pessoais p
     where p.nota is not null
       and ((v_isbn is not null and p.isbn = v_isbn)
            or (public.normalizar_titulo(p.titulo) = v_t and public.normalizar_titulo(p.autor) = v_a))
  ), uma_por_pessoa as (
    select distinct on (membro_id) membro_id, nota from notas order by membro_id, prioridade
  )
  select round(avg(nota), 1), count(*)::int from uma_por_pessoa having count(*) >= 3;
end $$;

revoke execute on function public.adicionar_livro_pessoal(text, text, int, text, text, text),
                           public.editar_livro_pessoal(bigint, text, text, int, text, text, text),
                           public.media_dos_leitores(text, text, text) from public, anon;
grant execute on function public.adicionar_livro_pessoal(text, text, int, text, text, text),
                          public.editar_livro_pessoal(bigint, text, text, int, text, text, text),
                          public.media_dos_leitores(text, text, text) to authenticated;

update public.config set valor = '8' where chave in ('versao_termos', 'versao_consentimento');
