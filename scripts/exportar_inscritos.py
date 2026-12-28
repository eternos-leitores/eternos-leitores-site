#!/usr/bin/env python3
"""Exporta inscritos e consentimentos atuais para uso interno (Cleison e Karoline).

Nunca salva por padrao no Google Drive compartilhado nem dentro do repositorio.
"""

from __future__ import annotations

import argparse
import csv
import os
import pathlib
import sys
from datetime import date

import requests


def main() -> int:
    parser = argparse.ArgumentParser(description='Exporta membros e consentimentos para CSV.')
    parser.add_argument('--saida', default=None, help='Caminho do CSV de saida (fora do Drive/repositorio).')
    args = parser.parse_args()

    supabase_url = os.environ.get('SUPABASE_URL', '').strip()
    service_key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY', '').strip()
    if not supabase_url or not service_key:
        print('Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY nas variaveis de ambiente.', file=sys.stderr)
        return 2

    destino = pathlib.Path(args.saida).resolve() if args.saida else (
        pathlib.Path.home() / 'Downloads' / f'inscritos_eternos_leitores_{date.today().isoformat()}.csv'
    )

    raiz_repo = pathlib.Path(__file__).resolve().parent.parent
    destino_str = str(destino).lower()
    if raiz_repo in destino.parents or 'meu drive' in destino_str or 'google drive' in destino_str:
        print('Bloqueado por seguranca: nao salve dados de membros no repositorio nem no Drive compartilhado.', file=sys.stderr)
        return 3

    headers = {
        'apikey': service_key,
        'Authorization': f'Bearer {service_key}',
    }

    r_membros = requests.get(
        f'{supabase_url.rstrip("/")}/rest/v1/membros?select=id,nome,apelido,email,origem,origem_detalhe,papel,boas_vindas_em,criado_em&order=criado_em.asc',
        headers=headers,
        timeout=30,
    )
    r_membros.raise_for_status()
    membros = r_membros.json()

    r_consent = requests.get(
        f'{supabase_url.rstrip("/")}/rest/v1/consentimento_atual?select=membro_id,tipo,aceito,versao_texto,registrado_em',
        headers=headers,
        timeout=30,
    )
    r_consent.raise_for_status()
    por_membro: dict[str, dict[str, dict]] = {}
    for c in r_consent.json():
        por_membro.setdefault(c['membro_id'], {})[c['tipo']] = c

    destino.parent.mkdir(parents=True, exist_ok=True)
    with destino.open('w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f, delimiter=';')
        w.writerow([
            'nome', 'apelido', 'email', 'origem', 'origem_detalhe', 'papel', 'entrada_em', 'boas_vindas_em',
            'termos_aceito', 'gravacao_autorizada', 'transcricao_autorizada',
        ])
        for m in membros:
            cs = por_membro.get(m['id'], {})
            w.writerow([
                m.get('nome') or '',
                m.get('apelido') or '',
                m.get('email') or '',
                m.get('origem') or '',
                m.get('origem_detalhe') or '',
                m.get('papel') or 'membro',
                m.get('criado_em') or '',
                m.get('boas_vindas_em') or '',
                'sim' if cs.get('termos', {}).get('aceito') else 'nao',
                'sim' if cs.get('gravacao', {}).get('aceito') else 'nao',
                'sim' if cs.get('transcricao', {}).get('aceito') else 'nao',
            ])

    print(f'Exportacao concluida ({len(membros)} registros): {destino}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
