// Busca de capas por título e autor (edições) no Google Books (D5) e Open Library, restrita a admins.
// Revisões 20–23: cascata Open Library, cache separado do navegador (no-store), fontes independentes com log,
// e tratamento da resposta real do Google Books (sem artigo inicial, sobrenome, zoom=1, dedup por id e ISBN-13).
import { json } from './resposta.js';
import {
  chaveCapa,
  pegarBuscaGuardada,
  usarBuscaPessoa,
  usarCotaGoogle,
  guardarBusca
} from './buscas.js';

const VERSAO_CACHE = '1.23.0';
const TIMEOUT_MS = 8000;
const CAMPOS_OL = 'key,title,author_name,cover_i,number_of_pages_median,first_publish_year,edition_count';

export async function verificarAdmin(request, env) {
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
    body: '{}',
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!resp.ok) return false;
  const ok = await resp.json().catch(() => false);
  return ok === true;
}

async function verificarAcessoCapas(request, env) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return { permitido: false, status: 403 };
  if (!env.SUPABASE_URL || !env.SUPABASE_CHAVE_PUBLICA) return { permitido: false, status: 403 };

  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const headers = {
    apikey: env.SUPABASE_CHAVE_PUBLICA,
    Authorization: auth,
    'Content-Type': 'application/json'
  };

  const resp = await fetch(`${base}/rest/v1/rpc/usar_busca_capa`, {
    method: 'POST',
    headers,
    body: '{}',
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!resp.ok) return { permitido: false, status: 403 };
  const liberado = await resp.json().catch(() => false);
  if (liberado === true) return { permitido: true, status: 200 };

  const respSelo = await fetch(`${base}/rest/v1/rpc/tem_acesso_extras`, {
    method: 'POST',
    headers,
    body: '{}',
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  const temSelo = respSelo.ok && (await respSelo.json().catch(() => false)) === true;
  return { permitido: false, status: temSelo ? 429 : 403 };
}

function sanitizarUrlParaLog(urlStr) {
  try {
    const u = new URL(urlStr);
    u.searchParams.delete('key');
    return u.toString();
  } catch (_) {
    return String(urlStr || '').replace(/([?&]key=)[^&]+/gi, '$1');
  }
}

function registrarFalha(falhas, fonte, etapa, urlStr, status, corpo) {
  console.error(JSON.stringify({
    fonte,
    etapa,
    url: sanitizarUrlParaLog(urlStr),
    status,
    corpo: String(corpo || '').slice(0, 300)
  }));
  falhas.push({ fonte, etapa, status });
}

function normalizarThumbGoogle(url) {
  if (!url) return '';
  const limpa = String(url)
    .replace(/^http:\/\//i, 'https://')
    .replace(/&edge=curl/gi, '');
  try {
    const u = new URL(limpa);
    u.searchParams.set('zoom', '1');
    return u.toString();
  } catch (_) {
    return limpa;
  }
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

function semArtigoInicial(titulo) {
  return String(titulo || '')
    .trim()
    .replace(/^(a|o|as|os|um|uma)\s+/i, '')
    .trim();
}

function ultimoNome(autor) {
  const partes = String(autor || '').trim().split(/\s+/).filter(Boolean);
  return partes.length > 0 ? partes[partes.length - 1] : '';
}

async function fetchComTimeout(url, opcoes = {}) {
  return fetch(url, { ...opcoes, signal: AbortSignal.timeout(TIMEOUT_MS) });
}

async function consultarOpenLibraryEtapa(paramsObj, ua, etapa, falhas) {
  const params = new URLSearchParams({
    ...paramsObj,
    fields: CAMPOS_OL,
    limit: '10'
  });
  const searchUrl = `https://openlibrary.org/search.json?${params.toString()}`;
  const resp = await fetchComTimeout(searchUrl, { headers: { 'User-Agent': ua } });
  if (!resp.ok) {
    const corpo = await resp.text().catch(() => '');
    registrarFalha(falhas, 'openlibrary', etapa, searchUrl, resp.status, corpo);
    return { ok: false, docs: [] };
  }
  const data = await resp.json().catch(() => null);
  if (!data || !Array.isArray(data.docs)) {
    registrarFalha(falhas, 'openlibrary', etapa, searchUrl, 'json_invalido', '');
    return { ok: false, docs: [] };
  }
  return { ok: true, docs: data.docs };
}

async function buscarOpenLibrary(titulo, autor, siteUrl) {
  const ua = `EternosLeitores/1.0 (+${siteUrl || 'https://eternos-leitores.clube-eternosleitores.workers.dev'})`;
  const tituloNorm = semAcentos(titulo);
  const sobrenomeNorm = semAcentos(ultimoNome(autor));
  const falhas = [];
  let algumaRespostaOk = false;

  const etapas = [];
  if (autor) {
    etapas.push({ nome: 'title_author', params: { title: titulo, author: autor } });
    etapas.push({ nome: 'q_titulo_autor', params: { q: `${titulo} ${autor}` } });
    etapas.push({ nome: 'q_sem_acento_sobrenome', params: { q: `${tituloNorm} ${sobrenomeNorm}`.trim() } });
    etapas.push({ nome: 'author_q_titulo', params: { author: autor, q: titulo } });
  } else {
    etapas.push({ nome: 'title', params: { title: titulo } });
    etapas.push({ nome: 'q_titulo', params: { q: titulo } });
    etapas.push({ nome: 'q_sem_acento', params: { q: tituloNorm } });
  }

  let obrasComCapa = [];
  const contagem = { 'title+author': 0, q: 0, 'q-sem-acento': 0, 'author+q': 0 };
  const mapaChaveContagem = {
    title_author: 'title+author',
    q_titulo_autor: 'q',
    q_sem_acento_sobrenome: 'q-sem-acento',
    author_q_titulo: 'author+q'
  };

  for (const etapa of etapas) {
    try {
      const res = await consultarOpenLibraryEtapa(etapa.params, ua, etapa.nome, falhas);
      if (res.ok) algumaRespostaOk = true;
      const chaveC = mapaChaveContagem[etapa.nome];
      if (chaveC) contagem[chaveC] = res.docs.length;
      const filtradas = res.docs.filter((d) => Number(d.cover_i) > 0);
      if (filtradas.length > 0) {
        obrasComCapa = filtradas;
        break;
      }
    } catch (e) {
      registrarFalha(falhas, 'openlibrary', etapa.nome, 'https://openlibrary.org/search.json', (e && e.name) || 'erro', e && e.message);
    }
  }

  if (obrasComCapa.length === 0) {
    console.error(JSON.stringify({ fonte: 'openlibrary', contagem }));
    falhas.push({ fonte: 'openlibrary', etapa: 'sem-resultado', status: 0 });
    return { ok: algumaRespostaOk, itens: [], falhas };
  }

  obrasComCapa.sort((a, b) => (Number(b.edition_count) || 0) - (Number(a.edition_count) || 0));
  const selecionadas = obrasComCapa.slice(0, 3);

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
    try {
      const edResp = await fetchComTimeout(edUrl, { headers: { 'User-Agent': ua } });
      if (!edResp.ok) {
        const corpo = await edResp.text().catch(() => '');
        registrarFalha(falhas, 'openlibrary', 'editions', edUrl, edResp.status, corpo);
        return [];
      }
      const edData = await edResp.json().catch(() => null);
      if (!edData || !Array.isArray(edData.entries)) {
        registrarFalha(falhas, 'openlibrary', 'editions', edUrl, 'json_invalido', '');
        return [];
      }
      const workAutor = Array.isArray(work.author_name) ? (work.author_name[0] || '') : '';
      return edData.entries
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
    } catch (e) {
      registrarFalha(falhas, 'openlibrary', 'editions', edUrl, (e && e.name) || 'erro', e && e.message);
      return [];
    }
  });

  const resultadosEdicoes = (await Promise.all(edicoesPromises)).flat();
  return { ok: true, itens: resultadosEdicoes.concat(capasObras), falhas };
}

async function consultarGoogleVolumes(q, apiKey, langPt, falhas) {
  const params = new URLSearchParams({
    q,
    maxResults: '20',
    printType: 'books',
    key: apiKey
  });
  if (langPt) params.set('langRestrict', 'pt');
  const etapa = langPt ? 'volumes_pt' : 'volumes_all';
  const url = `https://www.googleapis.com/books/v1/volumes?${params.toString()}`;

  const resp = await fetchComTimeout(url);
  if (!resp.ok) {
    const corpo = await resp.text().catch(() => '');
    registrarFalha(falhas, 'google', etapa, url, resp.status, corpo);
    return { ok: false, itens: [] };
  }
  const data = await resp.json().catch(() => null);
  if (!data || (data.items !== undefined && !Array.isArray(data.items))) {
    registrarFalha(falhas, 'google', etapa, url, 'json_invalido', '');
    return { ok: false, itens: [] };
  }
  const items = Array.isArray(data.items) ? data.items : [];
  const filtrados = items
    .map((it) => {
      const info = it.volumeInfo || {};
      const imgLinks = info.imageLinks || {};
      const thumb = normalizarThumbGoogle(imgLinks.thumbnail || imgLinks.smallThumbnail);
      if (!thumb) return null;
      const ids = Array.isArray(info.industryIdentifiers) ? info.industryIdentifiers : [];
      const isbn13 = ids.find((x) => x.type === 'ISBN_13');
      const lang = String(info.language || '').toLowerCase();
      return {
        googleId: it.id || '',
        fonte: 'google_books',
        ehPt: lang.startsWith('pt') || langPt,
        url: thumb,
        titulo: info.title || '',
        autor: Array.isArray(info.authors) ? (info.authors[0] || '') : '',
        editora: info.publisher || '',
        ano: String(info.publishedDate || '').slice(0, 4),
        paginas: info.pageCount ? String(info.pageCount) : '',
        isbn: isbn13 ? String(isbn13.identifier || '').replace(/[^0-9]/g, '') : ''
      };
    })
    .filter(Boolean);
  return { ok: true, itens: filtrados };
}

async function buscarGoogleBooks(titulo, autor, apiKey, auth, env) {
  const falhas = [];
  const tituloBusca = semArtigoInicial(titulo) || titulo;
  const sobrenome = ultimoNome(autor);
  const q = sobrenome
    ? `intitle:${tituloBusca} inauthor:${sobrenome}`
    : `intitle:${tituloBusca}`;

  let ok = false;
  let pulado = false;
  let brutos = [];
  try {
    const podePt = await usarCotaGoogle(auth, env);
    if (!podePt) {
      pulado = true;
      falhas.push({ fonte: 'google', etapa: 'cota', status: 'teto' });
      return { ok: false, itens: [], falhas, pulado: true };
    }
    const rPt = await consultarGoogleVolumes(q, apiKey, true, falhas);
    if (rPt.ok) ok = true;
    brutos = brutos.concat(rPt.itens);
    if (rPt.itens.length < 4) {
      const podeAll = await usarCotaGoogle(auth, env);
      if (podeAll) {
        const rAll = await consultarGoogleVolumes(q, apiKey, false, falhas);
        if (rAll.ok) ok = true;
        brutos = brutos.concat(rAll.itens);
      } else {
        pulado = true;
      }
    }
  } catch (e) {
    registrarFalha(falhas, 'google', 'volumes', 'https://www.googleapis.com/books/v1/volumes', (e && e.name) || 'erro', e && e.message);
  }

  // Deduplica por id do Google Books.
  const vistosId = new Set();
  const itens = [];
  for (const it of brutos) {
    if (it.googleId && vistosId.has(it.googleId)) continue;
    if (it.googleId) vistosId.add(it.googleId);
    itens.push(it);
  }
  return { ok, itens, falhas, pulado };
}

export async function capas(request, env, ctx) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) {
    return json({ erro: 'A busca de capas é para quem tem o selo Eterno Leitor ou administração.' }, 403);
  }

  const reqUrl = new URL(request.url);
  const titulo = (reqUrl.searchParams.get('titulo') || reqUrl.searchParams.get('q') || '').trim();
  const autor = (reqUrl.searchParams.get('autor') || '').trim();
  if (!titulo) {
    return json({ erro: 'Informe o título para buscar capas.' }, 400);
  }

  const chave = chaveCapa(titulo, autor);

  // 1-2. Busca guardada no banco (90 dias), sem contar no limite
  const guardada = await pegarBuscaGuardada(auth, env, chave);
  if (guardada.status === 403) {
    return json({ erro: 'A busca de capas é para quem tem o selo Eterno Leitor ou administração.' }, 403);
  }
  if (guardada.dados) {
    const capasNorm = guardada.dados.map((c) => Object.assign({}, c, { url: c.url || c.capa_url || '' }));
    return json({ capas: capasNorm, falhas: [] }, 200, { 'X-EL-Cache': 'HIT-DB' });
  }

  // 3. Limite por pessoa (50/dia; admin não conta)
  const liberado = await usarBuscaPessoa(auth, env);
  if (!liberado) {
    return json({
      motivo: 'pessoa',
      erro: 'Você já fez 50 buscas hoje. Tente amanhã ou preencha os dados à mão.'
    }, 429);
  }

  const temChaveGoogle = Boolean(env.GOOGLE_BOOKS_KEY);
  const falhas = [];
  const tarefas = [];
  let googlePulado = false;
  if (temChaveGoogle) {
    tarefas.push(buscarGoogleBooks(titulo, autor, env.GOOGLE_BOOKS_KEY, auth, env));
  } else {
    googlePulado = true;
    falhas.push({ fonte: 'google', etapa: 'chave', status: 'ausente' });
  }
  tarefas.push(buscarOpenLibrary(titulo, autor, env.SITE_URL));

  const liquidas = await Promise.allSettled(tarefas);
  let resultados = [];
  let algumaFonteOk = false;

  for (const res of liquidas) {
    if (res.status === 'fulfilled' && res.value) {
      if (res.value.ok) algumaFonteOk = true;
      if (res.value.pulado) googlePulado = true;
      if (Array.isArray(res.value.itens)) resultados = resultados.concat(res.value.itens);
      if (Array.isArray(res.value.falhas)) {
        for (const f of res.value.falhas) falhas.push(f);
      }
    } else {
      const err = res.status === 'rejected' ? res.reason : null;
      registrarFalha(falhas, 'desconhecida', 'promise', '', (err && err.name) || 'erro', err && err.message);
    }
  }

  // Edições em português primeiro.
  resultados.sort((a, b) => Number(Boolean(b.ehPt)) - Number(Boolean(a.ehPt)));

  const vistosUrl = new Set();
  const vistosIsbn = new Set();
  const listaCapas = [];
  for (const item of resultados) {
    if (!item.url || vistosUrl.has(item.url)) continue;
    const isbnLimpo = String(item.isbn || '').replace(/[^0-9]/g, '');
    if (isbnLimpo.length === 13 && vistosIsbn.has(isbnLimpo)) continue;
    vistosUrl.add(item.url);
    if (isbnLimpo.length === 13) vistosIsbn.add(isbnLimpo);
    listaCapas.push({
      fonte: item.fonte,
      capa_fonte: item.fonte,
      url: item.url,
      capa_url: item.url,
      titulo: item.titulo || '',
      autor: item.autor || '',
      editora: item.editora || '',
      ano: item.ano || '',
      paginas: item.paginas || '',
      isbn: isbnLimpo.length === 13 ? isbnLimpo : ''
    });
    if (listaCapas.length >= 16) break;
  }

  const teto = listaCapas.length === 0 && googlePulado;
  const corpo = { capas: listaCapas, falhas, teto };

  if (listaCapas.length > 0) {
    if (ctx && ctx.waitUntil) {
      ctx.waitUntil(guardarBusca(auth, env, chave, listaCapas));
    } else {
      await guardarBusca(auth, env, chave, listaCapas);
    }
  }

  const statusHttp = (algumaFonteOk || teto) ? 200 : 502;
  return json(corpo, statusHttp, { 'X-EL-Cache': 'MISS' });
}
