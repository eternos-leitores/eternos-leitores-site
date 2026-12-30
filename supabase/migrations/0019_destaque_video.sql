-- Eternos Leitores · migração 0019 · vídeo curto opcional no destaque do Início (revisão 40)
-- Só aditiva: uma coluna nova e a pasta pública `site` passa a aceitar MP4 de até 1 MB. Pode rodar a qualquer hora
-- depois da 0013. Não depende da 0018 (fotos em sequência), que foi trocada por esta: se a 0018 já rodou, a coluna
-- `fotos` fica sem uso e não atrapalha; se não rodou, não rode.
-- Decisão do Cleison em 30/12/2026: uma foto (obrigatória, mostrada parada) e um vídeo curto opcional, sem som,
-- que toca uma vez e para no último quadro.

alter table public.destaque_inicio
  add column video_path text check (video_path is null or video_path ~ '^destaque/[A-Za-z0-9._-]+\.mp4$');
grant update (video_path) on public.destaque_inicio to authenticated;

-- 1 MB por arquivo (o painel recusa antes, com a frase aprovada); imagens continuam aceitas.
update storage.buckets
   set file_size_limit = 1048576,
       allowed_mime_types = array['image/jpeg', 'image/webp', 'image/png', 'video/mp4']
 where id = 'site';
