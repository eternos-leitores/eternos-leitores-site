-- Eternos Leitores · complemento da imitação do Supabase para testar a 0008 num Postgres local.
-- No Supabase real, auth.users já tem esta coluna. Não use no projeto real.
alter table auth.users add column if not exists email_confirmed_at timestamptz;
