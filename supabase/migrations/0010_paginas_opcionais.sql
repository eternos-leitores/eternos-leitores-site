-- Eternos Leitores · migração 0010 · páginas deixam de ser obrigatórias para publicar (revisão 7)
-- Só aditiva. Depende de 0001 a 0009. Decisão do Cleison em 28/12/2026: "Sem exigir páginas".
-- Publicar passa a exigir só título, autor (desde a 0002) e capa. Sem páginas, registrar_leitura (0003) já aceita
-- qualquer página a partir de 0, não calcula porcentagem e não marca "concluído" sozinho; o leitor marca "Concluí"
-- à mão, que a função já aceita (p_situacao = 'concluido').

alter table public.livros drop constraint livros_publicado_completo;
alter table public.livros add constraint livros_publicado_com_capa
  check (not publicado or capa_url is not null) not valid;
