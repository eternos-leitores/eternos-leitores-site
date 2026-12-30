-- Eternos Leitores · teste da migração 0019 · Postgres LOCAL descartável. Rode depois de teste_destaque_fotos_local.sql e de 0019.
-- Resultado esperado: cada linha "(esperado …)" com o valor indicado e exatamente 2 ERROR, de propósito:
--   vídeo fora da pasta destaque; vídeo que não é .mp4.
\set ON_ERROR_STOP 0
select 'pasta site aceita MP4 de até 1 MB (esperado 1048576 e t)' t, file_size_limit, 'video/mp4' = any(allowed_mime_types)
  from storage.buckets where id = 'site';
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
with u as (update public.destaque_inicio set video_path = 'destaque/abertura.mp4' returning 1)
  select 'master grava o vídeo (esperado 1)' t, count(*) from u;
update public.destaque_inicio set video_path = 'fotos-perfil/x.mp4';
update public.destaque_inicio set video_path = 'destaque/x.webm';
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
with u as (update public.destaque_inicio set video_path = null returning 1) select 'membro tira o vídeo (esperado 0)' t, count(*) from u;
reset role;
set role anon; select set_config('request.jwt.claim.sub','',false);
select 'visitante lê o vídeo (esperado destaque/abertura.mp4)' t, video_path from public.destaque_inicio;
reset role;
