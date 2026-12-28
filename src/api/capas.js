// Busca de capas por título e autor (edições) no Google Books (PENDENTE D5) e Open Library, restrita a admins.
import { json } from './resposta.js';

const VERSAO_CACHE = '1.0.0';
const CAMPOS_OL = 'key,title,author_name,cover_i,number_of_pages_median,first_publish_year,edition_count';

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

function semAcentos(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function ultimoNome(autor) {
  const partes = String(autor || '').trim().split(/\s+/).filter(Boolean);
  return partes.length > 0 ? partes[partes.length - 1] : '';
}

async function consultarOpenLibraryEtapa(paramsObj, ua, etapa) {
  const params = new URLSearchParams({
    ...paramsObj,
    fields: CAMPOS_OL,
    limit: '10'
  });
  const searchUrl = `https://openlibrary.org/search.json?${params.toString()}`;
  const resp = await fetch(searchUrl, { headers: { 'User-Agent': ua } });
  if (!resp.ok) {
    console.error('openlibrary_search', etapa, resp.status);
    return [];
  }
  const data = await resp.json().catch(() => ({}));
  return Array.isArray(data.docs) ? data.docs : [];
}

async function buscarOpenLibrary(titulo, autor, siteUrl) {
  const ua = `EternosLeitores/1.0 (+${siteUrl || 'https://eternos-leitores.clube-eternosleitores.workers.dev'})`;
  const tituloNorm = semAcentos(titulo);
  const sobrenomeNorm = semAcentos(ultimoNome(autor));

  // Busca em cascata (revisão 20): para na primeira etapa que trouxer ao menos 1 obra com cover_i.
  const etapas = [];
  if (autor) {
    etapas.push({ nome: 'title_author', params: { title: titulo, author: autor } });
    etapas.push({ nome: 'q_titulo_autor', params: { q: `${titulo} ${autor}` } });
    etapas.push({ nome: 'q_sem_acento_sobrenome', params: { q: `${tituloNorm} ${sobrenomeNorm}`.trim() } });
    etapas.push({ nome: 'author_q_titulo', params: { author, q: titulo } });
  } else {
    etapas.push({ nome: 'title', params: { title: titulo } });
    etapas.push({ nome: 'q_titulo', params: { q: titulo } });
    etapas.push({ nome: 'q_sem_acento', params: { q: tituloNorm } });
  }

  let obrasComCapa = [];
  for (const etapa of etapas) {
    const docs = await consultarOpenLibraryEtapa(etapa.params, ua, etapa.nome);
    const filtradas = docs.filter((d) => Number(d.cover_i) > 0);
    if (filtradas.length > 0) {
      obrasComCapa = filtradas;
      break;
    }
  }

  if (obrasComCapa.length === 0) return [];

  // Ordena por edition_count (maior primeiro) e mantém até 3 obras.
  obrasComCapa.sort((a, b) => (Number(b.edition_count) || 0) - (Number(a.edition_count) || 0));
  const selecionadas = obrasComCapa.slice(0, 3);

  // A capa da própria obra já entra como opção.
  const capasObras = selecionadas.map((w) => ({
    fonte: 'open_library',
    ehPt: false,
    url: `https://covers.openlibrary.org/b/id/${w.cover_i}-L.jpg`,
    titulo: w.title || '',
    autor: Array.isArray(w.author_name) ? (w.author_name[0] || '') : (autor || ''),
    editora: '',
    ano: w.first_publish_year ? String(w.first_publish_year) : '',
    paginas: w.number_of_pages_median ? String(w.number_of_pages_median) : '',
    isbn: ''
  }));

  const edicoesPromises = selecionadas.map(async (work) => {
    if (!work.key) return [];
    const edUrl = `https://openlibrary.org${work.key}/editions.json?limit=50`;
    const edResp = await fetch(edUrl, { headers: { 'User-Agent': ua } });
    if (!edResp.ok) {
      console.error('openlibrary_editions', edResp.status);
      return [];
    }
    const edData = await edResp.json().catch(() => ({}));
    const entries = Array.isArray(edData.entries) ? edData.entries : [];
    const workAutor = Array.isArray(work.author_name) ? (work.author_name[0] || '') : '';

    return entries
      .map((ed) => {
        const capaId = Array.isArray(ed.covers) ? ed.covers.find((c) => Number(c) > 0) : null;
        if (!capaId) return null;
        const langs = Array.isArray(ed.languages) ? ed.languages.map((l) => l.key || '') : [];
        const ehPt = langs.some((k) => k === '/languages/por');
        return {
          fonte: 'open_library',
          ehPt,
          url: `https://covers.openlibrary.org/b/id/${capaId}-L.jpg`,
          titulo: ed.title || work.title || '',
          autor: workAutor || autor || '',
          editora: Array.isArray(ed.publishers) ? (ed.publishers[0] || '') : '',
          ano: extrairAno(ed.publish_date) || (work.first_publish_year ? String(work.first_publish_year) : ''),
          paginas: ed.number_of_pages ? String(ed.number_of_pages) : (work.number_of_pages_median ? String(work.number_of_pages_median) : ''),
          isbn: Array.isArray(ed.isbn_13) ? (ed.isbn_13[0] || '') : ''
        };
      })
      .filter(Boolean);
  });

  const resultadosEdicoes = (await Promise.all(edicoesPromises)).flat();
  return resultadosEdicoes.concat(capasObras);
}

async function consultarGoogleVolumes(q, apiKey, langPt) {
  const langParam = langPt ? '&langRestrict=pt' : '';
  const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=20&printType=books${langParam}&key=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(url);
  if (!resp.ok) {
    console.error('google_books', langPt ? 'pt' : 'all', resp.status);
    return [];
  }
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

export async function capas(request, env, ctx) {
  const ehAdmin = await verificarAdmin(request, env);
  if (!ehAdmin) {
    return json({ erro: 'Só a administração busca capas.' }, 403);
  }

  const reqUrl = new URL(request.url);
  const titulo = (reqUrl.searchParams.get('titulo') || reqUrl.searchParams.get('q') || '').trim();
  const autor = (reqUrl.searchParams.get('autor') || '').trim();
  if (!titulo) {
    return json({ erro: 'Informe o título para buscar capas.' }, 400);
  }

  const cache = caches.default;
  const cacheKey = new Request(
    `https://cache.eternos-leitores.local/capas?titulo=${encodeURIComponent(titulo)}&autor=${encodeURIComponent(autor)}&v=${encodeURIComponent(VERSAO_CACHE)}`
  );
  const cached = await cache.match(cacheKey);
  if (cached) {
    const respHit = new Response(cached.body, cached);
    respHit.headers.set('X-EL-Cache', 'HIT');
    return respHit;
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

  const headersExtras = { 'X-EL-Cache': 'MISS' };
  if (itens.length > 0) {
    headersExtras['Cache-Control'] = 'public, max-age=86400';
  }
  const resposta = json({ itens, aviso }, 200, headersExtras);
  if (itens.length > 0) {
    ctx.waitUntil(cache.put(cacheKey, resposta.clone()));
  }
  return resposta;
}
