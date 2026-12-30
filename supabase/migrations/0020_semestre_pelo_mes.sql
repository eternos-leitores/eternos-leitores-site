-- Eternos Leitores · migração 0020 · semestre calculado pelo mês da leitura (revisão 45)
-- Só aditiva: um gatilho e o acerto dos livros que já têm mês. Pode rodar a qualquer hora depois da 0012.
-- Motivo: em 30/12/2026, "O Fantasma da Ópera" estava com mes_leitura 2027-10-01 e semestre 2027-1 (o padrão da
-- coluna), e a biblioteca, que agrupa por semestre, não mostrou o mês dele. Agora o semestre segue o mês:
-- janeiro a junho = <ano>-1, julho a dezembro = <ano>-2. Livro sem mês continua com o semestre que tiver.

create or replace function public.semestre_pelo_mes() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.mes_leitura is not null then
    new.semestre := extract(year from new.mes_leitura)::int || '-' ||
                    case when extract(month from new.mes_leitura) <= 6 then '1' else '2' end;
  end if;
  return new;
end $$;

drop trigger if exists livros_semestre_pelo_mes on public.livros;
create trigger livros_semestre_pelo_mes before insert or update of mes_leitura, semestre on public.livros
  for each row execute function public.semestre_pelo_mes();

-- Acerta os livros que já têm mês (o gatilho calcula o semestre).
update public.livros set mes_leitura = mes_leitura where mes_leitura is not null;
