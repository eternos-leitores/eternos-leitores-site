-- Eternos Leitores · migração 0006 · bucket "capas" no Supabase Storage (plano B da busca de capas)
-- Leitura pública (as capas aparecem para quem não entrou); só o admin envia, troca ou apaga.
-- Limite de 200 KB por arquivo: o painel reduz a foto no navegador para cerca de 60 KB antes de enviar.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('capas', 'capas', true, 204800, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;

-- O admin lista as capas no painel (e o upsert do Storage precisa de select).
create policy capas_admin_listar on storage.objects for select to authenticated
  using (bucket_id = 'capas' and public.e_admin());
create policy capas_admin_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'capas' and public.e_admin());
create policy capas_admin_trocar on storage.objects for update to authenticated
  using (bucket_id = 'capas' and public.e_admin()) with check (bucket_id = 'capas' and public.e_admin());
create policy capas_admin_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'capas' and public.e_admin());
-- Bucket público já entrega os arquivos pela URL pública sem política de select.
-- Não crie política de select para anon: ela permitiria listar todos os arquivos do bucket.
