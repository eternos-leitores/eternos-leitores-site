-- Eternos Leitores · migração 0031 · livro pessoal começa como "Quero ler" (revisão 71)
-- Pedido do Cleison (31/12/2026): livro recém-cadastrado na biblioteca pessoal não entra como "Lendo". Ele fica
-- "Quero ler" (situacao = 'quero_ler') até o primeiro registro de página acima de 0. Os livros que já existem com
-- "Lendo" na página 0 passam a "Quero ler". Também aceita 'brasilapi' como origem da capa (leitor de ISBN, revisão 69).
-- Rode logo antes do push da versão da revisão 71, depois da 0030 (a 0025 não roda). Pode rodar de novo.

alter table public.livros_pessoais drop constraint if exists livros_pessoais_situacao_check;
alter table public.livros_pessoais drop constraint if exists livros_pessoais_situacao;
alter table public.livros_pessoais add constraint livros_pessoais_situacao
  check (situacao in ('quero_ler', 'lendo', 'concluido', 'abandonado'));
alter table public.livros_pessoais alter column situacao set default 'quero_ler';

alter table public.livros_pessoais drop constraint if exists livros_pessoais_capa_fonte_check;
alter table public.livros_pessoais drop constraint if exists livros_pessoais_capa_fonte;
alter table public.livros_pessoais add constraint livros_pessoais_capa_fonte
  check (capa_fonte is null or capa_fonte in ('google_books', 'open_library', 'brasilapi'));

update public.livros_pessoais set situacao = 'quero_ler'
 where situacao = 'lendo' and pagina_atual = 0;

-- Página 0 sem situação escolhida mantém "Quero ler"; qualquer página acima de 0 passa a "Lendo"; a última, "Concluído".
create or replace function public.registrar_leitura_pessoal(p_id bigint, p_pagina int, p_situacao text default null)
returns public.livros_pessoais
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.exigir_selo_biblioteca(); v_paginas int; v_atual text; v_sit text; v_ultima int;
        v_linha public.livros_pessoais;
begin
  select paginas, situacao into v_paginas, v_atual
    from public.livros_pessoais where id = p_id and membro_id = v_uid for update;
  if not found then raise exception 'Livro não encontrado.' using errcode = 'P0002'; end if;
  if p_pagina is null or p_pagina < 0 or (v_paginas is not null and p_pagina > v_paginas) then
    raise exception 'Página fora do livro (0 a %).', coalesce(v_paginas::text, '?') using errcode = '22023';
  end if;
  if p_situacao is not null and p_situacao not in ('quero_ler', 'lendo', 'concluido', 'abandonado') then
    raise exception 'Situação inválida.' using errcode = '22023';
  end if;
  v_sit := coalesce(p_situacao, case
             when v_paginas is not null and p_pagina = v_paginas then 'concluido'
             when p_pagina = 0 and v_atual = 'quero_ler' then 'quero_ler'
             else 'lendo' end);
  update public.livros_pessoais
     set situacao = v_sit, pagina_atual = p_pagina,
         concluido_em = case when v_sit = 'concluido' then coalesce(concluido_em, now()) end,
         nota = case when v_sit = 'concluido' then nota end,
         atualizado_em = now()
   where id = p_id
  returning * into v_linha;
  select pagina into v_ultima from public.registros_pessoais
   where livro_pessoal_id = p_id order by registrado_em desc, id desc limit 1;
  if v_ultima is distinct from p_pagina and not (p_pagina = 0 and v_ultima is null) then
    insert into public.registros_pessoais (livro_pessoal_id, membro_id, pagina) values (p_id, v_uid, p_pagina);
  end if;
  return v_linha;
end $$;
revoke execute on function public.registrar_leitura_pessoal(bigint, int, text) from public, anon;
grant execute on function public.registrar_leitura_pessoal(bigint, int, text) to authenticated;

-- Diagnóstico da busca de capa (revisão 71): só a administração confere se o BUSCAS_SEGREDO do Worker é igual ao do
-- banco. Responde só verdadeiro ou falso, nunca o valor.
create or replace function public.segredo_worker_confere(p_segredo text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só a administração.' using errcode = '42501'; end if;
  return public.segredo_worker_ok(p_segredo);
end $$;
revoke execute on function public.segredo_worker_confere(text) from public, anon;
grant execute on function public.segredo_worker_confere(text) to authenticated;
