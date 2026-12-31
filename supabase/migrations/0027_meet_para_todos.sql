-- Eternos Leitores · migração 0027 · Meet para todos os inscritos e termo versão 6 (revisão 67)
-- Decisão do Cleison (31/12/2026): por enquanto todos os inscritos participam do encontro mensal pelo Meet, e ainda
-- não há encontro extra. links_dos_encontros() passa a dar o Meet a quem entrou (a live só quando o encontro não tem
-- Meet). A regra do encontro extra_pagantes continua no banco (só com selo), mas o painel deixa de oferecer esse tipo.
-- O termo muda a frase do encontro, então sobe para a versão 6 e todos aceitam de novo na próxima entrada.
-- Rode depois da 0026 (a 0025 não roda), logo antes do push da versão que tira a diferença. Pode rodar de novo.

create or replace function public.links_dos_encontros()
returns table (encontro_id bigint, tipo text, link text)
language sql stable security definer set search_path = public as $$
  select e.id,
         case when l.link_reuniao is not null then 'meet' else 'youtube' end,
         coalesce(l.link_reuniao, l.link_youtube)
  from public.encontros e
  join public.encontros_link l on l.encontro_id = e.id
  where auth.uid() is not null
    and e.publicado
    and (e.tipo = 'mensal_aberto' or public.tem_acesso_extras())
    and coalesce(l.link_reuniao, l.link_youtube) is not null;
$$;
revoke execute on function public.links_dos_encontros() from public, anon;
grant execute on function public.links_dos_encontros() to authenticated;

update public.config set valor = '6' where chave in ('versao_termos', 'versao_consentimento');
