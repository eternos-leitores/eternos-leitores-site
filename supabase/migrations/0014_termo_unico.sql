-- Eternos Leitores · migração 0014 · termo único na inscrição (versão 1.1.0, revisão 33)
-- Só aditiva. Depende de 0001 a 0013. Pedido da Karoline, aprovado pelo Cleison em 29/12/2026:
--   * na inscrição, uma caixa só, ligada a um termo único (uso do site, privacidade, gravações e transcrições);
--   * no perfil, a pessoa retira (ou dá de novo) o consentimento das gravações e transcrições, sem sair do clube.
-- O histórico continua na tabela consentimentos (só inserção), com data e versão do termo.
-- Rodar só quando a 1.1.0 for ao ar: ao subir a versão, quem já entrou aceita o termo novo uma vez (Parte 3.18).

update public.config set valor = '2' where chave in ('versao_termos', 'versao_consentimento');

-- Aceite do termo único: grava termos, gravação e transcrição juntos, com a versão atual. Pode ser chamado de novo
-- (por exemplo, quando o termo mudar de versão); cada chamada é um registro novo no histórico.
-- Quem já tinha recusado ou retirado gravação ou transcrição continua sem autorizar: o aceite do termo novo
-- nunca transforma um "não" registrado em "sim". Para autorizar de novo, só pelo perfil (autorizar_gravacoes).
create or replace function public.aceitar_termo_unico() returns void
language plpgsql security definer set search_path = public as $$
declare v_versao text := (select valor from public.config where chave = 'versao_termos');
begin
  if auth.uid() is null then raise exception 'termo: sem sessao' using errcode = '42501'; end if;
  insert into public.consentimentos (membro_id, tipo, aceito, versao_texto)
  select auth.uid(), x.tipo,
         x.tipo = 'termos' or coalesce((select c.aceito from public.consentimento_atual c
                                         where c.membro_id = auth.uid() and c.tipo = x.tipo), true),
         v_versao
  from (values ('termos'), ('gravacao'), ('transcricao')) as x(tipo);
end $$;

-- Perfil: retirar (false) ou autorizar de novo (true) gravações e transcrições, sempre as duas juntas.
create or replace function public.autorizar_gravacoes(p_autoriza boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_versao text := (select valor from public.config where chave = 'versao_consentimento');
begin
  if auth.uid() is null then raise exception 'termo: sem sessao' using errcode = '42501'; end if;
  if p_autoriza is null then raise exception 'termo: escolha obrigatoria' using errcode = '22023'; end if;
  insert into public.consentimentos (membro_id, tipo, aceito, versao_texto) values
    (auth.uid(), 'gravacao',    p_autoriza, v_versao),
    (auth.uid(), 'transcricao', p_autoriza, v_versao);
end $$;

-- Para a Karoline saber, antes de um encontro, quem não autoriza gravação (painel, lista de inscritos).
-- Autoriza só quem tem gravação e transcrição aceitas; qualquer outro caso (recusa, retirada, sem registro) é "não".
-- Sem e-mail, como a lista de inscritos (Parte 3.10).
create or replace function public.situacao_gravacoes()
returns table (membro_id uuid, nome text, autoriza boolean, desde timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'termo: sem permissao' using errcode = '42501'; end if;
  return query
    select m.id, m.nome, coalesce(g.aceito, false) and coalesce(t.aceito, false),
           greatest(g.registrado_em, t.registrado_em)
    from public.membros m
    left join public.consentimento_atual g on g.membro_id = m.id and g.tipo = 'gravacao'
    left join public.consentimento_atual t on t.membro_id = m.id and t.tipo = 'transcricao'
    where m.boas_vindas_em is not null
    order by 3, m.nome;
end $$;

revoke execute on function public.aceitar_termo_unico()          from public, anon;
revoke execute on function public.autorizar_gravacoes(boolean)    from public, anon;
revoke execute on function public.situacao_gravacoes()            from public, anon;
grant  execute on function public.aceitar_termo_unico()          to authenticated;
grant  execute on function public.autorizar_gravacoes(boolean)    to authenticated;
grant  execute on function public.situacao_gravacoes()            to authenticated;
