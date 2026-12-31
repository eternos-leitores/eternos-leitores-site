// Utilitários compartilhados de buscas guardadas, limite por pessoa (50/dia) e teto do Google Books (800/dia).
// Migração 0029 (revisão 69).
const TIMEOUT_MS = 8000;

function normalizarTextoChave(texto) {
  return String(texto || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function chaveCapa(titulo, autor) {
  return `capa:${normalizarTextoChave(titulo)}|${normalizarTextoChave(autor)}`;
}

export function chaveIsbn(isbn13) {
  return `isbn:${String(isbn13 || '').replace(/[^0-9]/g, '')}`;
}

function baseHeaders(env, auth) {
  return {
    apikey: env.SUPABASE_CHAVE_PUBLICA,
    Authorization: auth,
    'Content-Type': 'application/json'
  };
}

export function validarSegredoPresente(env) {
  return Boolean(env.BUSCAS_SEGREDO && String(env.BUSCAS_SEGREDO).length >= 32);
}

export async function pegarBuscaGuardada(auth, env, chave) {
  if (!auth.startsWith('Bearer ') || !env.SUPABASE_URL || !env.SUPABASE_CHAVE_PUBLICA) {
    return { status: 403, dados: null };
  }
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  try {
    const resp = await fetch(`${base}/rest/v1/rpc/pegar_busca_guardada`, {
      method: 'POST',
      headers: baseHeaders(env, auth),
      body: JSON.stringify({ p_chave: chave }),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (!resp.ok) {
      const corpo = await resp.json().catch(() => ({}));
      if (corpo.code === '42501') {
        return { status: 403, dados: null };
      }
      return { status: 200, dados: null };
    }
    const dados = await resp.json().catch(() => null);
    return { status: 200, dados: Array.isArray(dados) && dados.length > 0 ? dados : null };
  } catch (_) {
    return { status: 200, dados: null };
  }
}

export async function usarBuscaPessoa(auth, env) {
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  try {
    const resp = await fetch(`${base}/rest/v1/rpc/usar_busca_capa`, {
      method: 'POST',
      headers: baseHeaders(env, auth),
      body: '{}',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (!resp.ok) return false;
    const ok = await resp.json().catch(() => false);
    return ok === true;
  } catch (_) {
    return false;
  }
}

export async function usarCotaGoogle(auth, env) {
  if (!validarSegredoPresente(env)) return false;
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  try {
    const resp = await fetch(`${base}/rest/v1/rpc/usar_cota_google`, {
      method: 'POST',
      headers: baseHeaders(env, auth),
      body: JSON.stringify({ p_segredo: env.BUSCAS_SEGREDO }),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (!resp.ok) return false;
    const ok = await resp.json().catch(() => false);
    return ok === true;
  } catch (_) {
    return false;
  }
}

export async function guardarBusca(auth, env, chave, itens) {
  if (!validarSegredoPresente(env) || !Array.isArray(itens) || itens.length === 0) return;
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const enxutos = itens.slice(0, 20).map((it) => {
    const url = String(it.capa_url || it.url || '').trim();
    const urlHttps = /^https:\/\//i.test(url) ? url : '';
    return {
      titulo: String(it.titulo || '').slice(0, 200),
      autor: String(it.autor || '').slice(0, 160),
      editora: String(it.editora || '').slice(0, 160),
      ano: String(it.ano || '').slice(0, 10),
      paginas: it.paginas ? String(it.paginas) : '',
      isbn: String(it.isbn || '').replace(/[^0-9]/g, '').slice(0, 13),
      capa_url: urlHttps,
      url: urlHttps,
      capa_fonte: it.capa_fonte || it.fonte || '',
      fonte: it.fonte || it.capa_fonte || ''
    };
  });
  try {
    await fetch(`${base}/rest/v1/rpc/guardar_busca`, {
      method: 'POST',
      headers: baseHeaders(env, auth),
      body: JSON.stringify({
        p_segredo: env.BUSCAS_SEGREDO,
        p_chave: chave,
        p_resposta: enxutos
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
  } catch (_) {
    // Falha ao guardar não impede a resposta ao usuário.
  }
}
