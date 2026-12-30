-- Eternos Leitores · migração 0016 · média de estrelas desde a primeira avaliação e termo versão 3 (revisão 37)
-- Decisão do Cleison em 30/12/2026. Depende de 0013 e 0014. Rodar junto da publicação do site que mostra
-- "· 1 avaliação" e o termo versão 3 (Parte 5B), porque a versão 3 faz todo mundo aceitar o termo de novo.

-- Média pública desde a primeira avaliação (antes: só com 3 ou mais). Sem avaliação, não devolve linha.
create or replace function public.media_do_livro(p_livro bigint) returns table (media numeric, total int)
language sql stable security definer set search_path = public as $$
  select round(avg(estrelas)::numeric, 1), count(*)::int
  from public.avaliacoes a join public.livros l on l.id = a.livro_id
  where a.livro_id = p_livro and l.publicado
  having count(*) >= 1;
$$;

-- O termo mudou (frase da média): versão 3. Quem recusou gravação continua sem autorizar (aceitar_termo_unico, 0014).
update public.config set valor = '3' where chave in ('versao_termos', 'versao_consentimento');
