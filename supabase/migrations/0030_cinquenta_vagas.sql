-- Eternos Leitores · migração 0030 · 50 vagas de fundador e sem lista de espera (revisão 70)
-- Decisão do Cleison (31/12/2026): a turma de fundadores passa de 30 para 50 vagas. Os 10 primeiros continuam no
-- lote 1 (agora R$ 9,90, com brinde); do 11º ao 50º, lote 2 (agora R$ 19,90). Quando as 50 acabarem, o site mostra
-- "As vagas de Eterno Leitor estão esgotadas." e não há mais lista de espera: ninguém entra nela nem pelo console.
-- A tabela lista_espera e o que já estiver nela ficam como estão (nada é apagado); o painel deixa de mostrar.
-- Vai na versão do lançamento: rode logo antes do push, depois da 0028 (a 0025 não roda; a 0029 vem depois, na
-- versão seguinte). Pode rodar de novo.

update public.config set valor = '50' where chave = 'limite_fundadores';
insert into public.config (chave, valor) values ('limite_fundadores', '50') on conflict (chave) do nothing;
update public.config set valor = '10' where chave = 'limite_lote1';

revoke execute on function public.entrar_lista_espera(), public.sair_lista_espera() from public, anon, authenticated;
