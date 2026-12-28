// Busca de capas por título e autor (edições) no Google Books (PENDENTE D5) e Open Library, restrita a admins.

function jsonResp(dados, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders
    }
  });
}

async function verificarAdmin(request, env) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return false;
  if (!env.SUPABASE_URL || !env.SUPABASE_CHAVE_PUBLICA) return false;

  const url = `${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/e_admin`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_CHAVE_PUBLICA,
      Authorization: auth,
      'Content-Type': 'application/json'
    },
    body: '{}'
  });
  if (!resp.ok) return false;
  const ok = await resp.json().catch(() => false);
  return ok === true;
}

function normalizarThumbGoogle(url) {
  if (!url) return '';
  return String(url)
    .replace(/^http:\/\//i, 'https://')
    .replace(/&edge=curl/gi, '');
}

function extrairAno(texto) {
  const m = String(texto || '').match(/\b(1[4-9]\d{2}|20\d{2}|2100)\b/);
  return m ? m[1] : '';
}

async function buscarOpenLibrary(titulo, autor, siteUrl) {
  const ua = `EternosLeitores/1.0 (+${siteUrl || 'https://eternos-leitores.pages.dev'})`;
  const params = new URLSearchParams({
    title: titulo,
    fields: 'key,title,author_name,cover_i,number_of_pages_median,first_publish_year',
    limit: '5'
  });
  if (autor) params.set('author', autor);

  const searchUrl = `https://openlibrary.org/search.json?${params.toString()}`;
  const resp = await fetch(searchUrl, { headers: { 'User-Agent': ua } });
  if (!resp.ok) return [];
  const data = await resp.json().catch(() => ({}));
  const docs = Array.isArray(data.docs) ? data.docs : [];
  if (docs.length === 0) return [];

  const edicoesPromises = docs.slice(0, 2).map(async (work) => {
    if (!work.key) return [];
    const edUrl = `https://openlibrary.org${work.key}/editions.json?limit=20`;
    const edResp = await fetch(edUrl, { headers: { 'User-Agent': ua } });
    if (!edResp.ok) return [];
    const edData = await edResp.json().catch(() => ({}));
    const entries = Array.isArray(edData.entries) ? edData.entries : [];
    const workAutor = Array.isArray(work.author_name) ? work.author_name[0] || '' : '';

    return entries
      .filter((ed) => Array.isArray(ed.covers) && ed.covers.length > 0 && ed.covers[0] > 0)
      .map((ed) => {
        const langs = Array.isArray(ed.languages) ? ed.languages.map((l) => l.key || '') : [];
        const ehPt = langs.some((k) => k === '/languages/por');
        return {
          fonte: 'open_library',
          ehPt,
          url: `https://covers.openlibrary.org/b/id/${ed.covers[0]}-L.jpg`,
          titulo: ed.title || work.title || '',
          autor: workAutor || autor || '',
          editora: Array.isArray(ed.publishers) ? (ed.publishers[0] || '') : '',
          ano: extrairAno(ed.publish_date) || (work.first_publish_year ? String(work.first_publish_year) : ''),
          paginas: ed.number_of_pages ? String(ed.number_of_pages) : (work.number_of_pages_median ? String(work.number_of_pages_median) : ''),
          isbn: Array.isArray(ed.isbn_13) ? (ed.isbn_13[0] || '') : ''
        };
      });
  });

  const resultadosEdicoes = (await Promise.all(edicoesPromises)).flat();
  if (resultadosEdicoes.length > 0) return resultadosEdicoes;

  return docs
    .filter((d) => d.cover_i)
    .map((d) => ({
      fonte: 'open_library',
      ehPt: false,
      url: `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg`,
      titulo: d.title || '',
      autor: Array.isArray(d.author_name) ? (d.author_name[0] || '') : '',
      editora: '',
      ano: d.first_publish_year ? String(d.first_publish_year) : '',
      paginas: d.number_of_pages_median ? String(d.number_of_pages_median) : '',
      isbn: ''
    }));
}

async function consultarGoogleVolumes(q, apiKey, langPt) {
  const langParam = langPt ? '&langRestrict=pt' : '';
  const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=20&printType=books${langParam}&key=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(url);
  if (!resp.ok) return [];
  const data = await resp.json().catch(() => ({}));
  const items = Array.isArray(data.items) ? data.items : [];
  return items
    .map((it) => {
      const info = it.volumeInfo || {};
      const thumb = normalizarThumbGoogle(info.imageLinks && (info.imageLinks.thumbnail || info.imageLinks.smallThumbnail));
      if (!thumb) return null;
      const ids = Array.isArray(info.industryIdentifiers) ? info.industryIdentifiers : [];
      const isbn13 = ids.find((x) => x.type === 'ISBN_13') || ids[0];
      return {
        fonte: 'google_books',
        ehPt: info.language === 'pt' || langPt,
        url: thumb,
        titulo: info.title || '',
        autor: Array.isArray(info.authors) ? (info.authors[0] || '') : '',
        editora: info.publisher || '',
        ano: extrairAno(info.publishedDate),
        paginas: info.pageCount ? String(info.pageCount) : '',
        isbn: isbn13 ? (isbn13.identifier || '') : ''
      };
    })
    .filter(Boolean);
}

async function buscarGoogleBooks(titulo, autor, apiKey) {
  const partes = [`intitle:${titulo}`];
  if (autor) partes.push(`inauthor:${autor}`);
  const q = partes.join('+');
  const emPt = await consultarGoogleVolumes(q, apiKey, true);
  if (emPt.length >= 4) return emPt;
  const todos = await consultarGoogleVolumes(q, apiKey, false);
  return emPt.concat(todos);
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const ehAdmin = await verificarAdmin(request, env);
  if (!ehAdmin) {
    return jsonResp({ erro: 'Acesso restrito à administração do clube.' }, 403);
  }

  const reqUrl = new URL(request.url);
  const titulo = (reqUrl.searchParams.get('titulo') || reqUrl.searchParams.get('q') || '').trim();
  const autor = (reqUrl.searchParams.get('autor') || '').trim();
  if (!titulo) {
    return jsonResp({ erro: 'Informe o título para buscar capas.' }, 400);
  }

  const cache = caches.default;
  const cacheKey = new Request(`https://cache.eternos-leitores.local/capas-v2?titulo=${encodeURIComponent(titulo)}&autor=${encodeURIComponent(autor)}`);
  const cached = await cache.match(cacheKey);
  if (cached) {
    return cached;
  }

  const tarefas = [buscarOpenLibrary(titulo, autor, env.SITE_URL)];
  let aviso = '';

  // PENDENTE D5
  if (env.GOOGLE_BOOKS_KEY) {
    tarefas.unshift(buscarGoogleBooks(titulo, autor, env.GOOGLE_BOOKS_KEY));
  } else {
    aviso = 'Google Books desligado (chave GOOGLE_BOOKS_KEY ausente); exibindo apenas Open Library.';
  }

  const resultados = (await Promise.all(tarefas)).flat();
  resultados.sort((a, b) => Number(b.ehPt) - Number(a.ehPt));

  const vistos = new Set();
  const itens = [];
  for (const item of resultados) {
    if (!item.url || vistos.has(item.url)) continue;
    vistos.add(item.url);
    itens.push({
      fonte: item.fonte,
      url: item.url,
      titulo: item.titulo || '',
      autor: item.autor || '',
      editora: item.editora || '',
      ano: item.ano || '',
      paginas: item.paginas || '',
      isbn: item.isbn || ''
    });
    if (itens.length >= 16) break;
  }

  if (itens.length === 0 && !aviso) {
    aviso = 'Não achei capas para esse título e autor. Confira a grafia, envie uma foto ou cole o endereço da imagem.';
  }

  const resposta = jsonResp({ itens, aviso }, 200, {
    'Cache-Control': 'public, max-age=86400'
  });
  context.waitUntil(cache.put(cacheKey, resposta.clone()));
  return resposta;
}
