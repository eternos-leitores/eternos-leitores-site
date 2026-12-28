#!/usr/bin/env python3
"""Carrega livros, encontros e calendario_leitura no Supabase a partir de CSVs (separador ';', UTF-8).

Uso:
  python scripts/carregar_conteudo.py --simular
  python scripts/carregar_conteudo.py

Variaveis de ambiente para gravacao real:
  SUPABASE_URL
  SUPABASE_SERVICE_ROLE_KEY
"""

from __future__ import annotations

import argparse
import csv
import os
import pathlib
import re
import sys
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

import requests

FUSO_BRASILIA = ZoneInfo('America/Sao_Paulo')
TIPOS_ENCONTRO = {'mensal_aberto', 'extra_pagantes'}
SITUACOES_LIVRO = {'planejado', 'atual', 'lido'}
FONTES_CAPA = {'google_books', 'open_library', 'upload', 'outra'}
REGEX_ISBN = re.compile(r'^(?:[0-9]{9}[0-9X]|[0-9]{13})$')
TABELA_ACENTOS = str.maketrans(
    'áàâãäåéèêëíìîïóòôõöøúùûüçñýÿÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖØÚÙÛÜÇÑÝ',
    'aaaaaaeeeeiiiioooooouuuucnyyAAAAAAEEEEIIIIOOOOOOUUUUCNY',
)


def gerar_slug(texto: str, existentes: set[str], prefixo_vazio: str = 'livro') -> str:
    base = (texto or '').strip().translate(TABELA_ACENTOS).lower()
    base = re.sub(r'[^a-z0-9]+', '-', base).strip('-')
    if not base:
        base = prefixo_vazio
    candidato = base
    contador = 2
    while candidato in existentes:
        candidato = f'{base}-{contador}'
        contador += 1
    return candidato


def ler_bool(valor: str, campo: str, contexto: str, erros: list[str]) -> bool:
    v = (valor or '').strip().lower()
    if v in {'true', '1', 'sim', 's'}:
        return True
    if v in {'false', '0', 'nao', 'não', 'n', ''}:
        return False
    erros.append(f'{contexto}: valor booleano invalido em "{campo}": {valor!r}')
    return False


def ler_int_positivo(valor: str, campo: str, contexto: str, erros: list[str], obrigatorio: bool = False) -> int | None:
    v = (valor or '').strip()
    if not v:
        if obrigatorio:
            erros.append(f'{contexto}: campo "{campo}" e obrigatorio')
        return None
    if not v.isdigit() or int(v) <= 0:
        erros.append(f'{contexto}: campo "{campo}" deve ser inteiro positivo, recebido {valor!r}')
        return None
    return int(v)


def validar_https(valor: str, campo: str, contexto: str, erros: list[str]) -> str | None:
    v = (valor or '').strip()
    if not v:
        return None
    if not v.startswith('https://'):
        erros.append(f'{contexto}: "{campo}" deve comecar com https://, recebido {valor!r}')
        return None
    return v


def ler_csv(caminho: pathlib.Path, colunas_esperadas: list[str], erros: list[str]) -> list[dict[str, str]]:
    if not caminho.exists():
        erros.append(f'Arquivo nao encontrado: {caminho}')
        return []
    with caminho.open('r', encoding='utf-8-sig', newline='') as f:
        leitor = csv.DictReader(f, delimiter=';')
        if leitor.fieldnames != colunas_esperadas:
            erros.append(
                f'{caminho.name}: cabecalho invalido. Esperado {colunas_esperadas}, obtido {leitor.fieldnames}'
            )
            return []
        return [dict(linha) for linha in leitor]


def validar_e_preparar(pasta: pathlib.Path) -> tuple[list[dict], list[dict], list[dict], list[str]]:
    erros: list[str] = []

    raw_livros = ler_csv(
        pasta / 'livros.csv',
        [
            'slug', 'titulo', 'autor', 'editora', 'paginas', 'isbn', 'capa_url', 'capa_fonte',
            'sinopse', 'sinopse_fonte', 'link_amazon', 'link_afiliado',
            'semestre', 'ordem', 'situacao', 'publicado',
        ],
        erros,
    )
    raw_encontros = ler_csv(
        pasta / 'encontros.csv',
        ['livro_slug', 'inicio', 'duracao_min', 'tipo', 'titulo', 'trecho', 'link_reuniao', 'publicado'],
        erros,
    )
    raw_calendario = ler_csv(
        pasta / 'calendario.csv',
        ['livro_slug', 'data_limite', 'ate', 'ate_pagina'],
        erros,
    )

    livros: list[dict] = []
    slugs_vistos: set[str] = set()
    qtd_atual = 0

    for idx, row in enumerate(raw_livros, start=2):
        ctx = f'livros.csv linha {idx}'
        slug = (row.get('slug') or '').strip()
        titulo = (row.get('titulo') or '').strip()
        autor = (row.get('autor') or '').strip()
        if not titulo:
            erros.append(f'{ctx}: titulo vazio')
        if not autor:
            erros.append(f'{ctx}: autor vazio')

        if not slug:
            slug = gerar_slug(titulo, slugs_vistos, 'livro')
        if slug in slugs_vistos:
            erros.append(f'{ctx}: slug duplicado {slug!r}')
        else:
            slugs_vistos.add(slug)

        paginas = ler_int_positivo(row.get('paginas', ''), 'paginas', ctx, erros, obrigatorio=False)
        isbn = re.sub(r'[^0-9Xx]', '', (row.get('isbn') or '').strip()).upper()
        if isbn and not REGEX_ISBN.match(isbn):
            erros.append(f'{ctx}: isbn invalido {row.get("isbn")!r} (esperado 10 ou 13 digitos sem tracos)')

        capa_url = validar_https(row.get('capa_url', ''), 'capa_url', ctx, erros)
        capa_fonte = (row.get('capa_fonte') or '').strip()
        if capa_fonte and capa_fonte not in FONTES_CAPA:
            erros.append(f'{ctx}: capa_fonte invalida {capa_fonte!r}')
        if capa_url and not capa_fonte:
            capa_fonte = 'outra'

        link_amazon = validar_https(row.get('link_amazon', ''), 'link_amazon', ctx, erros)

        ordem_str = (row.get('ordem') or '').strip()
        if ordem_str:
            try:
                ordem = int(ordem_str)
            except ValueError:
                erros.append(f'{ctx}: ordem nao numerica {ordem_str!r}')
                ordem = 0
        else:
            ordem = 0

        situacao = (row.get('situacao') or 'planejado').strip()
        if situacao not in SITUACOES_LIVRO:
            erros.append(f'{ctx}: situacao invalida {situacao!r}')
        if situacao == 'atual':
            qtd_atual += 1

        sinopse_fonte = (row.get('sinopse_fonte') or '').strip()
        if 'cedida' in sinopse_fonte.lower():
            erros.append(f'{ctx}: sinopse_fonte nao pode conter "cedida"')

        publicado = ler_bool(row.get('publicado', ''), 'publicado', ctx, erros)
        if publicado and not capa_url:
            erros.append(f'{ctx}: livro publicado exige capa_url')

        livros.append({
            'slug': slug,
            'titulo': titulo,
            'autor': autor,
            'editora': (row.get('editora') or '').strip() or None,
            'paginas': paginas,
            'isbn': isbn or None,
            'capa_url': capa_url,
            'capa_fonte': capa_fonte or None,
            'sinopse': (row.get('sinopse') or '').strip() or None,
            'sinopse_fonte': sinopse_fonte or None,
            'link_amazon': link_amazon,
            'link_afiliado': ler_bool(row.get('link_afiliado', ''), 'link_afiliado', ctx, erros),
            'semestre': (row.get('semestre') or '2027-1').strip() or '2027-1',
            'ordem': ordem,
            'situacao': situacao,
            'publicado': publicado,
        })

    if qtd_atual > 1:
        erros.append('livros.csv: apenas um livro pode ter situacao = "atual"')

    encontros: list[dict] = []
    encontros_vistos: set[tuple[str, str]] = set()
    for idx, row in enumerate(raw_encontros, start=2):
        ctx = f'encontros.csv linha {idx}'
        livro_slug = (row.get('livro_slug') or '').strip()
        if not livro_slug or livro_slug not in slugs_vistos:
            erros.append(f'{ctx}: livro_slug inexistente {livro_slug!r}')

        inicio_str = (row.get('inicio') or '').strip()
        inicio_utc_iso = ''
        try:
            dt_br = datetime.strptime(inicio_str, '%d/%m/%Y %H:%M').replace(tzinfo=FUSO_BRASILIA)
            inicio_utc_iso = dt_br.astimezone(timezone.utc).isoformat()
        except ValueError:
            erros.append(f'{ctx}: inicio invalido {inicio_str!r} (esperado DD/MM/AAAA HH:MM)')

        if livro_slug and inicio_utc_iso:
            chave_enc = (livro_slug, inicio_utc_iso)
            if chave_enc in encontros_vistos:
                erros.append(f'{ctx}: encontro duplicado para {livro_slug} em {inicio_str}')
            encontros_vistos.add(chave_enc)

        duracao = ler_int_positivo(row.get('duracao_min', '') or '90', 'duracao_min', ctx, erros, obrigatorio=True) or 90
        tipo = (row.get('tipo') or 'mensal_aberto').strip()
        if tipo not in TIPOS_ENCONTRO:
            erros.append(f'{ctx}: tipo invalido {tipo!r}')

        link_reuniao = validar_https(row.get('link_reuniao', ''), 'link_reuniao', ctx, erros)

        encontros.append({
            'livro_slug': livro_slug,
            'inicio': inicio_utc_iso,
            'duracao_min': duracao,
            'tipo': tipo,
            'titulo': (row.get('titulo') or '').strip() or None,
            'trecho': (row.get('trecho') or '').strip() or None,
            'link_reuniao': link_reuniao,
            'publicado': ler_bool(row.get('publicado', ''), 'publicado', ctx, erros),
        })

    calendario: list[dict] = []
    cal_vistos: set[tuple[str, str]] = set()
    for idx, row in enumerate(raw_calendario, start=2):
        ctx = f'calendario.csv linha {idx}'
        livro_slug = (row.get('livro_slug') or '').strip()
        if not livro_slug or livro_slug not in slugs_vistos:
            erros.append(f'{ctx}: livro_slug inexistente {livro_slug!r}')

        data_str = (row.get('data_limite') or '').strip()
        data_iso = ''
        try:
            data_iso = datetime.strptime(data_str, '%d/%m/%Y').date().isoformat()
        except ValueError:
            erros.append(f'{ctx}: data_limite invalida {data_str!r} (esperado DD/MM/AAAA)')

        if livro_slug and data_iso:
            chave_cal = (livro_slug, data_iso)
            if chave_cal in cal_vistos:
                erros.append(f'{ctx}: data_limite duplicada para {livro_slug} em {data_str}')
            cal_vistos.add(chave_cal)

        ate = (row.get('ate') or '').strip()
        if not ate:
            erros.append(f'{ctx}: campo "ate" vazio')

        ate_pagina = ler_int_positivo(row.get('ate_pagina', ''), 'ate_pagina', ctx, erros, obrigatorio=False)
        calendario.append({
            'livro_slug': livro_slug,
            'data_limite': data_iso,
            'ate': ate,
            'ate_pagina': ate_pagina,
        })

    return livros, encontros, calendario, erros


def postgrest_upsert(base_url: str, headers: dict, tabela: str, payload: list[dict], on_conflict: str) -> list[dict]:
    if not payload:
        return []
    url = f'{base_url.rstrip("/")}/rest/v1/{tabela}?on_conflict={on_conflict}'
    req_headers = dict(headers)
    req_headers['Prefer'] = 'resolution=merge-duplicates,return=representation'
    resp = requests.post(url, headers=req_headers, json=payload, timeout=30)
    if not resp.ok:
        raise RuntimeError(f'Erro ao gravar {tabela} ({resp.status_code}): {resp.text}')
    return resp.json()


def main() -> int:
    parser = argparse.ArgumentParser(description='Carrega livros, encontros e calendario no Supabase.')
    parser.add_argument('--simular', action='store_true', help='Valida tudo e mostra o que seria gravado, sem alterar o banco.')
    parser.add_argument('--pasta', default=None, help='Pasta com livros.csv, encontros.csv e calendario.csv (padrao: conteudo/).')
    args = parser.parse_args()

    raiz = pathlib.Path(__file__).resolve().parent.parent
    pasta = pathlib.Path(args.pasta).resolve() if args.pasta else (raiz / 'conteudo')

    livros, encontros, calendario, erros = validar_e_preparar(pasta)
    if erros:
        print('Erros de validacao encontrados:', file=sys.stderr)
        for e in erros:
            print(f' - {e}', file=sys.stderr)
        return 1

    print(f'Validacao OK: {len(livros)} livro(s), {len(encontros)} encontro(s), {len(calendario)} marco(s) de leitura.')

    if args.simular:
        for l in livros:
            print(f'  [SIMULACAO] livro: {l["slug"]} | {l["titulo"]} | isbn={l["isbn"]} | publicado={l["publicado"]}')
        for e in encontros:
            print(f'  [SIMULACAO] encontro: {e["livro_slug"]} | inicio_utc={e["inicio"]} | tipo={e["tipo"]}')
        for c in calendario:
            print(f'  [SIMULACAO] calendario: {c["livro_slug"]} | {c["data_limite"]} | {c["ate"]}')
        return 0

    supabase_url = os.environ.get('SUPABASE_URL', '').strip()
    service_key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY', '').strip()
    if not supabase_url or not service_key:
        print('Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY nas variaveis de ambiente para gravar.', file=sys.stderr)
        return 2

    headers = {
        'apikey': service_key,
        'Authorization': f'Bearer {service_key}',
        'Content-Type': 'application/json',
    }

    livros_gravados = postgrest_upsert(supabase_url, headers, 'livros', livros, 'slug')
    mapa_livros = {item['slug']: item['id'] for item in livros_gravados}

    if len(mapa_livros) < len(livros):
        resp = requests.get(f'{supabase_url.rstrip("/")}/rest/v1/livros?select=id,slug', headers=headers, timeout=30)
        resp.raise_for_status()
        for item in resp.json():
            mapa_livros[item['slug']] = item['id']

    encontros_payload = []
    links_por_chave = {}
    for e in encontros:
        livro_id = mapa_livros[e['livro_slug']]
        encontros_payload.append({
            'livro_id': livro_id,
            'inicio': e['inicio'],
            'duracao_min': e['duracao_min'],
            'tipo': e['tipo'],
            'titulo': e['titulo'],
            'trecho': e['trecho'],
            'publicado': e['publicado'],
        })
        if e['link_reuniao']:
            links_por_chave[(livro_id, e['inicio'])] = e['link_reuniao']

    encontros_gravados = postgrest_upsert(supabase_url, headers, 'encontros', encontros_payload, 'livro_id,inicio')

    links_payload = []
    for item in encontros_gravados:
        dt_item = datetime.fromisoformat(item['inicio'].replace('Z', '+00:00')).astimezone(timezone.utc).isoformat()
        link = links_por_chave.get((item['livro_id'], dt_item))
        if link:
            links_payload.append({'encontro_id': item['id'], 'link_reuniao': link})
    postgrest_upsert(supabase_url, headers, 'encontros_link', links_payload, 'encontro_id')

    calendario_payload = [
        {
            'livro_id': mapa_livros[c['livro_slug']],
            'data_limite': c['data_limite'],
            'ate': c['ate'],
            'ate_pagina': c['ate_pagina'],
        }
        for c in calendario
    ]
    postgrest_upsert(supabase_url, headers, 'calendario_leitura', calendario_payload, 'livro_id,data_limite')

    print('Conteudo gravado com sucesso.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
