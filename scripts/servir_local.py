#!/usr/bin/env python3
"""Servidor HTTP local para visualizar o site em http://localhost:8788 com os cabecalhos de public/_headers.

Por padrao roda exatamente como em producao (sem simulacao).
Use --demo para ativar o modo demo local (sessao e banco em memoria no navegador).
"""

from __future__ import annotations

import argparse
import http.server
import json
import pathlib
import socketserver
import urllib.parse

import requests

RAIZ = pathlib.Path(__file__).resolve().parent.parent
PUBLIC_DIR = RAIZ / 'public'
DEMO_JS = RAIZ / 'scripts' / 'demo_local.js'
PORTA = 8788
MODO_DEMO = False
CAPAS_DEMO_MEM: dict[str, bytes] = {}

CSP = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self'; "
    "font-src 'self'; "
    "connect-src 'self' https://*.supabase.co; "
    "img-src 'self' data: blob: https://*.supabase.co https://covers.openlibrary.org https://books.google.com https://*.googleusercontent.com; "
    "frame-src https://www.youtube-nocookie.com https://www.instagram.com https://www.tiktok.com; "
    "object-src 'none'; "
    "base-uri 'self'; "
    "form-action 'self'; "
    "frame-ancestors 'none'"
)


class HandlerLocal(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.html': 'text/html; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8',
        '.svg': 'image/svg+xml',
        '.woff2': 'font/woff2',
        '.png': 'image/png',
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC_DIR), **kwargs)

    def enviar_json(self, status: int, dados: dict) -> None:
        corpo = json.dumps(dados).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if MODO_DEMO and parsed.path == '/__demo_upload':
            qs = urllib.parse.parse_qs(parsed.query)
            nome = (qs.get('nome') or ['capa.webp'])[0].lstrip('/')
            tam = int(self.headers.get('Content-Length', '0') or '0')
            if tam <= 0 or tam > 204800:
                self.enviar_json(400, {'erro': 'Arquivo acima de 200 KB ou vazio.'})
                return
            CAPAS_DEMO_MEM[nome] = self.rfile.read(tam)
            self.enviar_json(200, {'path': nome})
            return
        self.enviar_json(404, {'erro': 'Rota não encontrada.'})

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        caminho = parsed.path

        if MODO_DEMO and caminho == '/__demo_local.js':
            data = DEMO_JS.read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', 'application/javascript; charset=utf-8')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        if MODO_DEMO and caminho.startswith('/__demo_capas/'):
            nome = caminho[len('/__demo_capas/'):]
            data = CAPAS_DEMO_MEM.get(nome)
            if not data:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header('Content-Type', 'image/webp')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        if caminho in ('/api/videos', '/api/feed'):
            self.enviar_json(200, {'itens': []})
            return

        if caminho == '/api/capas':
            auth = self.headers.get('Authorization', '')
            if not MODO_DEMO or auth != 'Bearer demo-admin-token':
                self.enviar_json(403, {'erro': 'Acesso restrito à administração do clube.'})
                return
            qs = urllib.parse.parse_qs(parsed.query)
            titulo = (qs.get('titulo') or [''])[0].strip()
            autor = (qs.get('autor') or [''])[0].strip()
            isbn = (qs.get('isbn') or [''])[0].strip()
            q = (qs.get('q') or [''])[0].strip()
            itens = []
            aviso = 'Google Books desligado (chave GOOGLE_BOOKS_KEY ausente); exibindo Open Library (modo demo).'
            try:
                if titulo:
                    param = f'title={urllib.parse.quote(titulo)}'
                    if autor:
                        param += f'&author={urllib.parse.quote(autor)}'
                elif isbn:
                    param = f'isbn={urllib.parse.quote(isbn)}'
                else:
                    param = f'q={urllib.parse.quote(q)}'
                r = requests.get(
                    f'https://openlibrary.org/search.json?{param}&fields=key,title,author_name,cover_i,isbn,publisher,first_publish_year,number_of_pages_median&limit=16',
                    headers={'User-Agent': 'EternosLeitores/1.0 (+http://localhost:8788)'},
                    timeout=8,
                )
                if r.ok:
                    for d in (r.json().get('docs') or []):
                        if not d.get('cover_i'):
                            continue
                        itens.append({
                            'fonte': 'open_library',
                            'url': f"https://covers.openlibrary.org/b/id/{d['cover_i']}-L.jpg",
                            'titulo': d.get('title') or '',
                            'autor': (d.get('author_name') or [''])[0],
                            'editora': (d.get('publisher') or [''])[0],
                            'paginas': d.get('number_of_pages_median') or None,
                            'ano': str(d.get('first_publish_year') or ''),
                            'isbn': (d.get('isbn') or [''])[0],
                        })
            except Exception:
                aviso = 'Open Library indisponível neste ambiente; use "Enviar foto da capa" ou cole uma URL https://.'
            self.enviar_json(200, {'itens': itens[:16], 'aviso': aviso})
            return

        if MODO_DEMO and (caminho == '/' or caminho.endswith('.html')):
            rel = 'index.html' if caminho == '/' else caminho.lstrip('/')
            alvo = (PUBLIC_DIR / rel).resolve()
            if alvo.is_file() and PUBLIC_DIR in alvo.parents:
                html = alvo.read_text(encoding='utf-8')
                marcador = '<script src="/vendor/supabase.js" defer></script>'
                if marcador in html:
                    html = html.replace(
                        marcador,
                        marcador + '\n  <script src="/__demo_local.js" defer></script>',
                        1,
                    )
                data = html.encode('utf-8')
                self.send_response(200)
                self.send_header('Content-Type', 'text/html; charset=utf-8')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return

        super().do_GET()

    def end_headers(self):
        self.send_header('Content-Security-Policy', CSP)
        self.send_header('Referrer-Policy', 'strict-origin-when-cross-origin')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Cache-Control', 'no-store')
        if self.path.startswith('/admin'):
            self.send_header('X-Robots-Tag', 'noindex')
        super().end_headers()


class ThreadingTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main() -> None:
    global MODO_DEMO
    parser = argparse.ArgumentParser(description='Servidor HTTP local Eternos Leitores.')
    parser.add_argument('--demo', action='store_true', help='Ativa o modo demo local.')
    args = parser.parse_args()
    MODO_DEMO = bool(args.demo)

    with ThreadingTCPServer(('127.0.0.1', PORTA), HandlerLocal) as httpd:
        modo = 'MODO DEMO LOCAL' if MODO_DEMO else 'MODO PRODUCAO'
        print(f'Servidor Eternos Leitores ({modo}) ativo em http://localhost:{PORTA}', flush=True)
        httpd.serve_forever()


if __name__ == '__main__':
    main()
