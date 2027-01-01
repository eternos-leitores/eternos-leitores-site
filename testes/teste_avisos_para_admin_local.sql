-- Eternos Leitores · teste da migração 0037 (avisos para a administração) · Postgres LOCAL.
-- Rode depois da cadeia até a 0036 e da 0037. Esperado: as linhas "(esperado …)" e exatamente 5 ERROR (segredo errado;
-- pessoa lendo a tabela de avisos; pessoa lendo os aparelhos dos admins; admin liberando e tirando à mão o selo de quem
-- assina pelo Mercado Pago).
\set ON_ERROR_STOP 0
\set B '00000000-0000-0000-0000-00000000000b'
\set M '00000000-0000-0000-0000-0000000000e1'
insert into public.segredos_worker (chave, valor) values ('push', repeat('p', 40)) on conflict (chave) do nothing;
delete from public.avisos_admin where membro_id = :'B';
-- Inscrição: só a primeira conclusão das boas-vindas gera aviso
update public.membros set boas_vindas_em = null where id = :'B';
update public.membros set nome = 'Leitora 0037', apelido = 'Lê', origem = 'indicacao', boas_vindas_em = now() where id = :'B';
update public.membros set boas_vindas_em = now() where id = :'B';
select 'um aviso de inscrição (esperado 1)' t, count(*) from public.avisos_admin where membro_id = :'B' and evento = 'inscricao';
-- Assinatura: pagamento, recusa e cancelamento
insert into public.assinaturas_mp (membro_id, ambiente, lote, valor, status, preapproval_id)
values (:'B', 'teste', 1, 9.90, 'pendente', 'preA0037');
update public.assinaturas_mp set status = 'ativa', pago_ate = current_date + 30 where preapproval_id = 'preA0037';
update public.assinaturas_mp set status = 'recusada' where preapproval_id = 'preA0037';
update public.assinaturas_mp set status = 'ativa' where preapproval_id = 'preA0037';
update public.assinaturas_mp set status = 'cancelada' where preapproval_id = 'preA0037';
select 'eventos (esperado cancelamento,inscricao,pagamento,recusa)' t, string_agg(evento, ',' order by evento)
  from public.avisos_admin where membro_id = :'B';
-- O Worker lê com os dados e marca
set role anon;
select 'pendentes com dados (esperado 4:Leitora 0037:t)' t, count(*) || ':' || max(nome) || ':' || bool_and(teste is not null)
  from public.avisos_admin_pendentes(repeat('p', 40)) where nome = 'Leitora 0037';
select * from public.avisos_admin_pendentes('errado');                                                     -- ERROR 1
select public.aviso_admin_enviado(repeat('p', 40), id, true, true) from public.avisos_admin_pendentes(repeat('p', 40))
 where nome = 'Leitora 0037';
select 'nada mais pendente dela (esperado 0)' t, count(*) from public.avisos_admin_pendentes(repeat('p', 40)) where nome = 'Leitora 0037';
reset role;
-- Pessoas comuns não leem nada disso
set role authenticated; select set_config('request.jwt.claim.sub', :'B', false);
select count(*) from public.avisos_admin;                                                                   -- ERROR 2
select * from public.aparelhos_dos_admins('errado');                                                        -- ERROR 3
reset role;
-- Selo à mão: recusado para quem assina; permitido sem assinatura em andamento
update public.assinaturas_mp set status = 'ativa' where preapproval_id = 'preA0037';
set role authenticated; select set_config('request.jwt.claim.sub', :'M', false);
select public.liberar_selo(:'B', current_date + 10);                                                        -- ERROR 4
select public.tirar_selo(:'B');                                                                             -- ERROR 5
reset role;
update public.assinaturas_mp set status = 'cancelada' where preapproval_id = 'preA0037';
set role authenticated; select set_config('request.jwt.claim.sub', :'M', false);
select 'sem assinatura em andamento, libera à mão (esperado t)' t, public.liberar_selo(:'B', current_date + 10) = current_date + 10;
reset role;
delete from public.selos where membro_id = :'B';
-- Limpeza
delete from public.avisos_admin where membro_id = :'B';
delete from public.assinaturas_mp where preapproval_id = 'preA0037';
update public.membros set boas_vindas_em = null, nome = null, apelido = null, origem = null where id = :'B';
