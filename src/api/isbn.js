// Busca de livro por ISBN-13 (revisões 69, 74 e 75).
// Ordem: busca guardada (90 dias) -> cota por pessoa (50/dia) -> junta campos de:
//   BrasilAPI -> Google Books (teto 800/dia) -> Open Library Books API -> Open Library Covers (capa).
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

function paginaValida(valor) {
  const n = parseInt(String(valor || ''), 10);
  return (!isNaN(n) && n > 0) ? String(n) : '';
}

function mesclarCampos(destino, candidato, origem) {
  const preenchidos = [];
  if (!candidato) return preenchidos;
  if (!destino.titulo && candidato.titulo) {
    destino.titulo = String(candidato.titulo).trim();
    if (destino.titulo) preenchidos.push('titulo');
  }
  if (!destino.autor && candidato.autor) {
    destino.autor = String(candidato.autor).trim();
    if (destino.autor) preenchidos.push('autor');
  }
  if (!destino.editora && candidato.editora) {
    destino.editora = String(candidato.editora).trim();
  }
  if (!destino.ano && candidato.ano) {
    destino.ano = String(candidato.ano).slice(0, 4);
  }
  if (!destino.paginas) {
    const pag = paginaValida(candidato.paginas);
    if (pag) {
      destino.paginas = pag;
      preenchidos.push('paginas');
    }
  }
  if (!destino.capa_url && candidato.capa_url) {
    const capa = limparUrlHttps(candidato.capa_url);
    if (capa) {
      destino.capa_url = capa;
      destino.url = capa;
      destino.capa_fonte = candidato.capa_fonte || origem;
      preenchidos.push('capa');
    }
  }
  if (preenchidos.length > 0 && !destino.fonte) {
    destino.fonte = origem;
  }
  return preenchidos;
}

function faltandoAlgo(livro) {
  return !livro.titulo || !livro.autor || !livro.paginas || !livro.capa_url;
}

async function buscarBrasilApi(isbn13) {
  const url = `https://brasilapi.com.br/api/isbn/v1/${encodeURIComponent(isbn13)}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!resp.ok) return null;
  const d = await resp.json().catch(() => null);
  if (!d) return null;
  const capa = limparUrlHttps(d.cover_url);
  const autor = Array.isArray(d.authors) && d.authors.length > 0 ? String(d.authors[0] || '').trim() : '';
  return {
    titulo: d.title ? String(d.title).trim() : '',
    autor,
    editora: d.publisher ? String(d.publisher).trim() : '',
    ano: d.year ? String(d.year) : '',
    paginas: paginaValida(d.page_count),
    capa_url: capa,
    capa_fonte: capa ? 'brasilapi' : '',
    fonte: d.provider ? String(d.provider) : 'brasilapi'
  };
}

async function buscarGooglePorIsbn(isbn13, apiKey) {
  const u = new URL('https://www.googleapis.com/books/v1/volumes');
  u.searchParams.set('q', `isbn:${isbn13}`);
  u.searchParams.set('maxResults', '5');
  u.searchParams.set('printType', 'books');
  u.searchParams.set('key', apiKey);
  const resp = await fetch(u.toString(), { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!resp.ok) return null;
  const data = await resp.json().catch(() => null);
  const items = data && Array.isArray(data.items) ? data.items : [];
  if (items.length === 0) return null;
  const info = items[0].volumeInfo || {};
  const imgLinks = info.imageLinks || {};
  const capa = limparUrlHttps(imgLinks.thumbnail || imgLinks.smallThumbnail);
  return {
    titulo: info.title ? String(info.title).trim() : '',
    autor: Array.isArray(info.authors) && info.authors.length > 0 ? String(info.authors[0] || '').trim() : '',
    editora: info.publisher ? String(info.publisher).trim() : '',
    ano: String(info.publishedDate || '').slice(0, 4),
    paginas: paginaValida(info.pageCount),
    capa_url: capa,
    capa_fonte: capa ? 'google_books' : '',
    fonte: 'google_books'
  };
}

async function buscarOpenLibraryBooks(isbn13) {
  const url = `https://openlibrary.org/api/books?bibkeys=ISBN:${encodeURIComponent(isbn13)}&format=json&jscmd=data`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!resp.ok) return null;
  const data = await resp.json().catch(() => null);
  const entry = data ? data[`ISBN:${isbn13}`] : null;
  if (!entry) return null;
  const autor = Array.isArray(entry.authors) && entry.authors.length > 0
    ? String((entry.authors[0] && entry.authors[0].name) || '').trim()
    : '';
  const editora = Array.isArray(entry.publishers) && entry.publishers.length > 0
    ? String((entry.publishers[0] && entry.publishers[0].name) || '').trim()
    : '';
  const capa = limparUrlHttps(entry.cover && (entry.cover.large || entry.cover.medium));
  return {
    titulo: entry.title ? String(entry.title).trim() : '',
    autor,
    editora,
    ano: entry.publish_date ? String(entry.publish_date).match(/\b(1[4-9]\d{2}|20\d{2})\b/)?.[0] || '' : '',
    paginas: paginaValida(entry.number_of_pages),
    capa_url: capa,
    capa_fonte: capa ? 'open_library' : '',
    fonte: 'open_library'
  };
}

async function buscarCapaOpenLibraryPorIsbn(isbn13) {
  const url = `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(isbn13)}-L.jpg?default=false`;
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

  // 4. Mescla campo a campo: BrasilAPI -> Google Books -> Open Library Books -> Open Library Covers
  const resultado = {
    titulo: '',
    autor: '',
    editora: '',
    ano: '',
    paginas: '',
    isbn: isbnLimpo,
    capa_url: '',
    url: '',
    capa_fonte: '',
    fonte: ''
  };
  let googlePulado = false;
  const logFontes = [];

  try {
    const br = await buscarBrasilApi(isbnLimpo);
    const p = mesclarCampos(resultado, br, 'brasilapi');
    if (p.length > 0) logFontes.push(`brasilapi:${p.join(',')}`);
  } catch (_) {}

  if (faltandoAlgo(resultado)) {
    if (env.GOOGLE_BOOKS_KEY) {
      const liberadoGoogle = await usarCotaGoogle(auth, env);
      if (liberadoGoogle) {
        try {
          const gb = await buscarGooglePorIsbn(isbnLimpo, env.GOOGLE_BOOKS_KEY);
          const p = mesclarCampos(resultado, gb, 'google_books');
          if (p.length > 0) logFontes.push(`google_books:${p.join(',')}`);
        } catch (_) {}
      } else {
        googlePulado = true;
      }
    } else {
      googlePulado = true;
    }
  }

  if (faltandoAlgo(resultado)) {
    try {
      const ol = await buscarOpenLibraryBooks(isbnLimpo);
      const p = mesclarCampos(resultado, ol, 'open_library');
      if (p.length > 0) logFontes.push(`open_library:${p.join(',')}`);
    } catch (_) {}
  }

  if (!resultado.capa_url) {
    const capaOl = await buscarCapaOpenLibraryPorIsbn(isbnLimpo);
    if (capaOl) {
      resultado.capa_url = capaOl;
      resultado.url = capaOl;
      resultado.capa_fonte = 'open_library';
      logFontes.push('covers_ol:capa');
    }
  }

  if (logFontes.length > 0) {
    console.log(logFontes.join(' | '));
  }

  if (!resultado.titulo) {
    return json({ livro: null, itens: [], teto: googlePulado }, 200, { 'X-EL-Cache': 'MISS' });
  }

  // 5. Guarda o resultado já juntado por 90 dias
  if (ctx && ctx.waitUntil) {
    ctx.waitUntil(guardarBusca(auth, env, chave, [resultado]));
  } else {
    await guardarBusca(auth, env, chave, [resultado]);
  }

  return json({ livro: resultado, itens: [resultado], teto: false }, 200, { 'X-EL-Cache': 'MISS' });
}
