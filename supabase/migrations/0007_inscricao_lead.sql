-- Eternos Leitores · migração 0007 · inscrição com lead curto e link do grupo de WhatsApp (revisão 4)
-- Só aditiva. Depende de 0001 a 0006. Não pede telefone.

-- 1. Como a pessoa ficou sabendo do clube -----------------------------------------------------------------------
alter table public.membros
  add column origem         text check (origem in ('instagram', 'tiktok', 'youtube', 'indicacao', 'whatsapp', 'outro')),
  add column origem_detalhe text check (length(origem_detalhe) <= 80);   -- quem indicou, ou o "outro"

-- Boas-vindas só se completa com nome e origem. Contas antigas (sem boas_vindas_em) não são afetadas.
alter table public.membros add constraint membros_boas_vindas_completa
  check (boas_vindas_em is null or (length(btrim(coalesce(nome, ''))) >= 2 and origem is not null));

grant update (origem, origem_detalhe) on public.membros to authenticated;

-- Resumo para o painel. security_invoker: o admin vê todos (política membros_ler); o membro só a si mesmo.
create view public.inscritos_por_origem with (security_invoker = true) as
  select coalesce(origem, 'sem_resposta') as origem,
         count(*) as total,
         count(*) filter (where criado_em >= now() - interval '7 days')  as ultimos_7_dias,
         count(*) filter (where criado_em >= now() - interval '30 days') as ultimos_30_dias
  from public.membros
  group by 1;
revoke all on public.inscritos_por_origem from anon;
grant select on public.inscritos_por_origem to authenticated;

-- 2. Links que só quem completou a inscrição vê (o grupo de WhatsApp) -----------------------------------------
-- Fora de config de propósito: config é legível por quem não entrou.
create table public.links_membros (
  chave  text primary key check (chave in ('whatsapp_grupo')),
  valor  text not null default '',
  constraint links_membros_formato check (
    valor = '' or (chave = 'whatsapp_grupo' and valor ~ '^https://chat\.whatsapp\.com/[A-Za-z0-9]{10,40}$'))
);
insert into public.links_membros (chave, valor) values ('whatsapp_grupo', '');

alter table public.links_membros enable row level security;
revoke all on public.links_membros from anon, authenticated;
grant select on public.links_membros to authenticated;
grant update (valor) on public.links_membros to authenticated;

create policy links_membros_ler on public.links_membros for select to authenticated using (
  exists (select 1 from public.membros m where m.id = auth.uid() and m.boas_vindas_em is not null)
  or public.e_admin());
create policy links_membros_admin_editar on public.links_membros for update to authenticated
  using (public.e_admin()) with check (public.e_admin());
