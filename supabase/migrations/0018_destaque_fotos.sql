-- Eternos Leitores · migração 0018 · destaque do Início com até 4 fotos em sequência (revisão 39)
-- Só aditiva: uma coluna nova em destaque_inicio. Pode rodar a qualquer hora depois da 0013.
-- Pedido do Cleison em 30/12/2026: as artes 2025, 2026 e 2027 trocando uma pela outra e parando na última.
-- O site usa `fotos` quando ela tem pelo menos uma foto; vazia, continua usando `foto_path` (como antes).

alter table public.destaque_inicio
  add column fotos text[] not null default '{}'
  check (cardinality(fotos) <= 4
         and array_position(fotos, null) is null
         and array_to_string(fotos, '|') ~ '^(destaque/[A-Za-z0-9._-]+(\|destaque/[A-Za-z0-9._-]+)*)?$');
grant update (fotos) on public.destaque_inicio to authenticated;
