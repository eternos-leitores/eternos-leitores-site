// Busca de livro por ISBN-13 (revisão 69, Parte 3.28 e Parte 3.11).
// Ordem: busca guardada (90 dias) -> cota por pessoa (50/dia) -> BrasilAPI -> Google Books (teto 800/dia).
import { json } from './resposta.js';
import {
  chaveIsbn,
  pegarBuscaGuardada,
  usarBuscaPessoa,
  usarCotaGoogle,
  guardarBusca
} from './buscas.js';

const TIMEOUT_MS = 8000;

function limparUrlHttps(url) {
  if (!url) return '';
  const limpa = String(url).trim().replace(/^http:\/\//i, 'https://').replace(/&edge=curl/gi, '');
  if (!/^https:\/\//i.test(limpa)) return '';
  try {
    const u = new URL(limpa);
    if (u.hostname.includes('books.google')) u.searchParams.set('zoom', '1');
    return u.toString();
  } catch (_) {
    return '';
  }
}

async function buscarBrasilApi(isbn) {
  const url = `https://brasilapi.com.br/api/isbn/v1/${encodeURIComponent(isbn)}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!resp.ok) return null;
  const d = await resp.json().catch(() => null);
  if (!d || !d.title || !String(d.title).trim()) return null;
  const capa = limparUrlHttps(d.cover_url);
  const autor = Array.isArray(d.authors) && d.authors.length > 0 ? String(d.authors[0] || '') : '';
  const fonteCapa = capa ? 'brasilapi' : '';
  return {
    titulo: String(d.title).trim(),
    autor: autor.trim(),
    editora: d.publisher ? String(d.publisher).trim() : '',
    ano: d.year ? String(d.year) : '',
    paginas: d.page_count ? String(d.page_count) : '',
    isbn,
    capa_url: capa,
    url: capa,
    capa_fonte: fonteCapa,
    fonte: d.provider ? String(d.provider) : 'brasilapi'
  };
}

async function buscarGooglePorIsbn(isbn, apiKey) {
  const u = new URL('https://www.googleapis.com/books/v1/volumes');
  u.searchParams.set('q', `isbn:${isbn}`);
  u.searchParams.set('maxResults', '5');
  u.searchParams.set('printType', 'books');
  u.searchParams.set('key', apiKey);
  const resp = await fetch(u.toString(), { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!resp.ok) return null;
  const data = await resp.json().catch(() => null);
  const items = data && Array.isArray(data.items) ? data.items : [];
  if (items.length === 0) return null;
  const info = items[0].volumeInfo || {};
  if (!info.title || !String(info.title).trim()) return null;
  const imgLinks = info.imageLinks || {};
  const capa = limparUrlHttps(imgLinks.thumbnail || imgLinks.smallThumbnail);
  return {
    titulo: String(info.title).trim(),
    autor: Array.isArray(info.authors) && info.authors.length > 0 ? String(info.authors[0] || '').trim() : '',
    editora: info.publisher ? String(info.publisher).trim() : '',
    ano: String(info.publishedDate || '').slice(0, 4),
    paginas: info.pageCount ? String(info.pageCount) : '',
    isbn,
    capa_url: capa,
    url: capa,
    capa_fonte: capa ? 'google_books' : '',
    fonte: 'google_books'
  };
}

async function buscarCapaOpenLibraryPorIsbn(isbn) {
  const url = `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(isbn)}-L.jpg?default=false`;
  try {
    const resp = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (resp.ok && resp.status === 200) {
      return url;
    }
  } catch (_) {
    // Sem capa ou timeout na Open Library
  }
  return '';
}

export async function isbn(request, env, ctx) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) {
    return json({ erro: 'Entre na sua conta para buscar por ISBN.' }, 403);
  }

  const reqUrl = new URL(request.url);
  const isbnLimpo = String(reqUrl.searchParams.get('isbn') || '').replace(/[^0-9]/g, '');
  if (!/^97[89]\d{10}$/.test(isbnLimpo)) {
    return json({ erro: 'ISBN-13 inválido.' }, 400);
  }

  const chave = chaveIsbn(isbnLimpo);

  // 1-2. Busca guardada (90 dias)
  const guardada = await pegarBuscaGuardada(auth, env, chave);
  if (guardada.status === 403) {
    return json({ erro: 'A busca por ISBN é para quem tem o selo Eterno Leitor.' }, 403);
  }
  if (guardada.dados && guardada.dados.length > 0) {
    return json({ livro: guardada.dados[0], itens: guardada.dados, teto: false }, 200, { 'X-EL-Cache': 'HIT-DB' });
  }

  // 3. Cota por pessoa (50/dia)
  const liberadoPessoa = await usarBuscaPessoa(auth, env);
  if (!liberadoPessoa) {
    return json({
      motivo: 'pessoa',
      erro: 'Você já fez 50 buscas hoje. Tente amanhã ou preencha os dados à mão.'
    }, 429);
  }

  // 4. Fontes: BrasilAPI -> Google Books (teto 800/dia)
  let encontrado = null;
  let googlePulado = false;

  try {
    encontrado = await buscarBrasilApi(isbnLimpo);
  } catch (_) {
    encontrado = null;
  }

  if (!encontrado) {
    if (env.GOOGLE_BOOKS_KEY) {
      const liberadoGoogle = await usarCotaGoogle(auth, env);
      if (liberadoGoogle) {
        try {
          encontrado = await buscarGooglePorIsbn(isbnLimpo, env.GOOGLE_BOOKS_KEY);
        } catch (_) {
          encontrado = null;
        }
      } else {
        googlePulado = true;
      }
    } else {
      googlePulado = true;
    }
  }

  if (!encontrado) {
    return json({ livro: null, itens: [], teto: googlePulado }, 200, { 'X-EL-Cache': 'MISS' });
  }

  // Revisão 74: se BrasilAPI e Google Books não trouxeram capa, tenta a capa direta da Open Library pelo ISBN.
  if (!encontrado.capa_url) {
    const capaOl = await buscarCapaOpenLibraryPorIsbn(isbnLimpo);
    if (capaOl) {
      encontrado.capa_url = capaOl;
      encontrado.url = capaOl;
      encontrado.capa_fonte = 'open_library';
    }
  }

  // 5. Guarda o resultado por 90 dias
  if (ctx && ctx.waitUntil) {
    ctx.waitUntil(guardarBusca(auth, env, chave, [encontrado]));
  } else {
    await guardarBusca(auth, env, chave, [encontrado]);
  }

  return json({ livro: encontrado, itens: [encontrado], teto: false }, 200, { 'X-EL-Cache': 'MISS' });
}
