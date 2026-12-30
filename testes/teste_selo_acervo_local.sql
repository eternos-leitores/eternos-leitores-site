-- Eternos Leitores · teste da migração 0021 (selo, links do encontro, Acervo, termo v4) · Postgres LOCAL descartável,
-- nunca o real. Rode depois da cadeia inteira até a 0020 e da 0021.
-- Resultado esperado: cada linha "(esperado …)" com o valor indicado e exatamente 7 ERROR, de propósito:
--   D liberando selo; validade no passado; D gravando direto em selos; D criando item no Acervo;
--   gravação publicada sem a caixa conferida; transcrição sem texto; encontro_link sem nenhum link.

\set ON_ERROR_STOP 0
insert into public.encontros (inicio, titulo, tipo, publicado) values
  (now() + interval '3 days', 'Aberto 0021', 'mensal_aberto', true),
  (now() + interval '4 days', 'Extra 0021',  'extra_pagantes', true),
  (now() + interval '5 days', 'Só live 0021', 'mensal_aberto', true);
insert into public.encontros_link (encontro_id, link_reuniao, link_youtube) values
  ((select id from public.encontros where titulo = 'Aberto 0021'),  'https://meet.google.com/aaa-bbbb-ccc', 'https://www.youtube.com/live/abc'),
  ((select id from public.encontros where titulo = 'Extra 0021'),   'https://meet.google.com/ext-raaa-xyz', null),
  ((select id from public.encontros where titulo = 'Só live 0021'), null, 'https://www.youtube.com/live/def');
insert into public.encontros_link (encontro_id, link_reuniao, link_youtube) values
  ((select id from public.encontros where titulo = 'Aberto 0021' limit 1), null, null);   -- ERROR (chave e sem link)

select 'termo na versão 4 (esperado 4,4)' t, string_agg(valor, ',' order by chave) from public.config
  where chave in ('versao_termos', 'versao_consentimento');

\echo '--- D sem selo'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false);
select 'D sem selo não tem extras (esperado f)' t, public.tem_acesso_extras();
select 'D vê só a live do aberto (esperado youtube:https://www.youtube.com/live/abc)' t, l.tipo || ':' || l.link
  from public.links_dos_encontros() l join public.encontros e on e.id = l.encontro_id where e.titulo = 'Aberto 0021';
select 'D não vê link do extra (esperado 0)' t, count(*)
  from public.links_dos_encontros() l join public.encontros e on e.id = l.encontro_id where e.titulo = 'Extra 0021';
select 'D não lê a tabela de links (esperado 0)' t, count(*) from public.encontros_link;
select public.liberar_selo('00000000-0000-0000-0000-00000000000d');
insert into public.selos (membro_id, valido_ate) values (auth.uid(), '2099-01-01');
insert into public.acervo_itens (tipo, titulo, texto) values ('transcricao', 'Invasão', 'texto');
reset role;

\echo '--- master libera selo de D e de mais 2, com limite de fundadores = 2'
update public.config set valor = '2' where chave = 'limite_fundadores';
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
select 'master tem extras sem selo (esperado t)' t, public.tem_acesso_extras();
select 'master vê o Meet (esperado meet)' t, l.tipo
  from public.links_dos_encontros() l join public.encontros e on e.id = l.encontro_id where e.titulo = 'Aberto 0021';
select public.liberar_selo('00000000-0000-0000-0000-00000000000d', (now() at time zone 'America/Sao_Paulo')::date - 1);
select 'validade padrão de 35 dias (esperado t)' t,
       public.liberar_selo('00000000-0000-0000-0000-00000000000d') = (now() at time zone 'America/Sao_Paulo')::date + 35;
select public.liberar_selo('00000000-0000-0000-0000-0000000000a1');
select public.liberar_selo('00000000-0000-0000-0000-0000000000a3');
select 'contador (esperado 2|2|3)' t, fundadores || '|' || limite || '|' || com_selo_ativo from public.fundadores_resumo();
select 'terceiro não é fundador (esperado f)' t, fundador from public.selos where membro_id = '00000000-0000-0000-0000-0000000000a3';
select public.liberar_selo('00000000-0000-0000-0000-00000000000d', '2099-12-31');
select 'renovar mantém fundador (esperado t|2099-12-31)' t, fundador || '|' || valido_ate from public.selos
  where membro_id = '00000000-0000-0000-0000-00000000000d';

\echo '--- Acervo: rascunho de teste, gravação publicada sem conferir, transcrição sem texto'
insert into public.acervo_itens (tipo, titulo, drive_file_id, mime, publicado)
  values ('gravacao', 'Encontro dez 2026 (teste)', '1AbCdEfGhIjKlMnOpQrStUv', 'video/mp4', true);   -- ERROR
insert into public.acervo_itens (tipo, titulo) values ('transcricao', 'Sem texto');                -- ERROR
insert into public.acervo_itens (tipo, titulo, drive_file_id, mime)
  values ('gravacao', 'Encontro dez 2026 (teste)', '1AbCdEfGhIjKlMnOpQrStUv', 'video/mp4');
insert into public.acervo_itens (tipo, titulo, texto, conferido_autorizacao, publicado)
  values ('transcricao', 'Transcrição publicada', 'A Karoline falou sobre o capítulo da ópera e o fantasma.', true, true);
insert into public.acervo_itens (tipo, titulo, drive_file_id, mime, publicado)
  values ('material', 'Slides publicados', '1ZzYyXxWwVvUuTtSsRrQqPp', 'application/pdf', true);
select 'master vê os 3 itens (esperado 3)' t, count(*) from public.acervo_itens;
reset role;

\echo '--- D com selo'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false);
select 'D com selo tem extras (esperado t)' t, public.tem_acesso_extras();
select 'D vê o Meet do aberto (esperado meet:https://meet.google.com/aaa-bbbb-ccc)' t, l.tipo || ':' || l.link
  from public.links_dos_encontros() l join public.encontros e on e.id = l.encontro_id where e.titulo = 'Aberto 0021';
select 'D vê o Meet do extra (esperado meet)' t, l.tipo
  from public.links_dos_encontros() l join public.encontros e on e.id = l.encontro_id where e.titulo = 'Extra 0021';
select 'D sem Meet recebe a live (esperado youtube)' t, l.tipo
  from public.links_dos_encontros() l join public.encontros e on e.id = l.encontro_id where e.titulo = 'Só live 0021';
select 'D vê 2 publicados, não o rascunho (esperado 2)' t, count(*) from public.acervo_itens;
select 'D busca "fantasma" (esperado Transcrição publicada)' t, titulo from public.buscar_acervo('fantasma');
select 'D lê o próprio selo (esperado 1)' t, count(*) from public.selos;
reset role;

\echo '--- B sem selo não vê'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select 'B sem selo não vê o Acervo (esperado 0)' t, count(*) from public.acervo_itens;
select 'B sem selo não acha na busca (esperado 0)' t, count(*) from public.buscar_acervo('fantasma');
select 'B não lê selos de ninguém (esperado 0)' t, count(*) from public.selos;
reset role;
set role anon; select set_config('request.jwt.claim.sub','',false);
select 'anon sem extras (esperado f)' t, public.tem_acesso_extras();
reset role;

\echo '--- master tira o selo de D: o acesso acaba na hora'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
select public.tirar_selo('00000000-0000-0000-0000-00000000000d');
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false);
select 'D sem selo de novo (esperado f|0)' t, public.tem_acesso_extras() || '|' || (select count(*) from public.acervo_itens);
select 'D volta a ver só a live (esperado youtube)' t, l.tipo
  from public.links_dos_encontros() l join public.encontros e on e.id = l.encontro_id where e.titulo = 'Aberto 0021';
reset role;
select 'D continua fundador (esperado t)' t, fundador from public.selos where membro_id = '00000000-0000-0000-0000-00000000000d';

\echo '--- apagar o teste de dezembro (o mesmo comando que vai para o painel)'
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false);
delete from public.acervo_itens where titulo = 'Encontro dez 2026 (teste)';
select 'rascunho apagado (esperado 0)' t, count(*) from public.acervo_itens where titulo = 'Encontro dez 2026 (teste)';
reset role;
update public.config set valor = '30' where chave = 'limite_fundadores';
