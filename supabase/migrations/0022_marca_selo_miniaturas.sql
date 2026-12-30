-- Eternos Leitores · migração 0022 · marca do selo para os outros membros, miniatura das incorporações e termo v5
-- Revisão 52. Rode no SQL Editor inteira, uma vez, logo antes do push da versão que usa eterno_leitor e miniatura.
-- Só acrescenta: as quatro funções ganham a coluna eterno_leitor no fim (o código atual continua funcionando,
-- porque só lê as colunas que já conhecia). Quem recebe a marca: selo válido hoje, data de Brasília. Data de
-- validade e "fundador" nunca saem para outros membros.

-- 1. Ajudante interno (ninguém chama direto pelo site) -------------------------------------------------------------
create or replace function public.selo_valido(p_membro uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.selos s
                 where s.membro_id = p_membro
                   and s.valido_ate >= (now() at time zone 'America/Sao_Paulo')::date);
$$;
revoke execute on function public.selo_valido(uuid) from public, anon, authenticated;

-- 2. As quatro funções que mostram outros membros, agora com eterno_leitor ------------------------------------------
drop function if exists public.avaliacoes_do_livro(bigint);
create function public.avaliacoes_do_livro(p_livro bigint)
returns table (nome text, foto_path text, estrelas integer, comentario text, status_comentario text, minha boolean,
               atualizado_em timestamptz, eterno_leitor boolean)
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(m.apelido), ''), split_part(btrim(coalesce(m.nome, '')), ' ', 1)),
         m.foto_path, a.estrelas, a.comentario, a.status_comentario, a.membro_id = auth.uid(), a.atualizado_em,
         public.selo_valido(a.membro_id)
  from public.avaliacoes a join public.membros m on m.id = a.membro_id
  where a.livro_id = p_livro
    and exists (select 1 from public.membros eu where eu.id = auth.uid() and eu.boas_vindas_em is not null)
    and a.comentario is not null
    and (a.status_comentario = 'aprovado' or a.membro_id = auth.uid())
  order by a.atualizado_em desc;
$$;

drop function if exists public.comentarios_do_post(bigint);
create function public.comentarios_do_post(p_post bigint)
returns table (id bigint, nome text, foto_path text, texto text, status text, meu boolean, criado_em timestamptz,
               eterno_leitor boolean)
language sql stable security definer set search_path = public as $$
  select c.id, coalesce(nullif(btrim(m.apelido), ''), split_part(btrim(coalesce(m.nome, '')), ' ', 1)),
         m.foto_path, c.texto, c.status, c.membro_id = auth.uid(), c.criado_em,
         public.selo_valido(c.membro_id)
  from public.comentarios_posts c join public.membros m on m.id = c.membro_id
  where c.post_id = p_post
    and exists (select 1 from public.membros eu where eu.id = auth.uid() and eu.boas_vindas_em is not null)
    and (c.status = 'aprovado' or c.membro_id = auth.uid())
  order by c.criado_em;
$$;

drop function if exists public.comentarios_em_destaque(integer);
create function public.comentarios_em_destaque(p_limite integer default 20)
returns table (nome text, foto_path text, estrelas integer, comentario text, livro_titulo text, livro_slug text,
               eterno_leitor boolean)
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(m.apelido), ''), split_part(btrim(coalesce(m.nome, '')), ' ', 1)),
         m.foto_path, a.estrelas, a.comentario, l.titulo, l.slug, public.selo_valido(a.membro_id)
  from public.avaliacoes a
  join public.membros m on m.id = a.membro_id
  join public.livros l on l.id = a.livro_id
  where l.publicado and a.status_comentario = 'aprovado' and a.comentario is not null
    and exists (select 1 from public.membros eu where eu.id = auth.uid() and eu.boas_vindas_em is not null)
  order by random()
  limit least(greatest(coalesce(p_limite, 20), 1), 50);
$$;

drop function if exists public.quem_vai(bigint);
create function public.quem_vai(p_encontro bigint)
returns table (nome text, eterno_leitor boolean)
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(m.apelido), ''), split_part(btrim(coalesce(m.nome, '')), ' ', 1)),
         public.selo_valido(m.id)
  from public.presencas p
  join public.membros m on m.id = p.membro_id
  where p.encontro_id = p_encontro
    and (exists (select 1 from public.presencas eu
                 where eu.encontro_id = p_encontro and eu.membro_id = auth.uid())
         or public.e_admin())
  order by p.confirmado_em, p.membro_id;
$$;

revoke execute on function public.avaliacoes_do_livro(bigint), public.comentarios_do_post(bigint),
  public.comentarios_em_destaque(integer), public.quem_vai(bigint) from public, anon;
grant execute on function public.avaliacoes_do_livro(bigint), public.comentarios_do_post(bigint),
  public.comentarios_em_destaque(integer), public.quem_vai(bigint) to authenticated;

-- 3. Miniatura das incorporações (cópia guardada no bucket site, nunca endereço de terceiros) ------------------------
alter table public.incorporacoes add column if not exists miniatura_path text;
alter table public.incorporacoes drop constraint if exists incorporacoes_miniatura_path;
alter table public.incorporacoes add constraint incorporacoes_miniatura_path
  check (miniatura_path is null or miniatura_path ~ '^incorporacoes/[a-z0-9-]{8,64}\.(webp|jpg)$');

-- 4. Termo versão 5 (frase nova sobre o selo em "Quem vê o quê"): todos aceitam de novo -----------------------------
update public.config set valor = '5' where chave in ('versao_termos', 'versao_consentimento');
