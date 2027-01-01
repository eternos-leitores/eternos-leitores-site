// Envio de Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID ES256) usando só crypto.subtle (zero deps).
// Revisão 75, migração 0033. Nunca registra endpoint, chaves do aparelho ou payload cifrado no log.
import { json } from './resposta.js';

const TIMEOUT_MS = 8000;
const LOTE_MAX = 40;

function base64UrlParaBytes(b64u) {
  const s = String(b64u || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const bin = atob(s + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesParaBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function concatenar(...arrays) {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const a of arrays) {
    out.set(a, pos);
    pos += a.length;
  }
  return out;
}

function utf8(str) {
  return new TextEncoder().encode(String(str || ''));
}

async function hkdfExpand(prkBytes, infoBytes, len) {
  const prk = await crypto.subtle.importKey('raw', prkBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', prk, concatenar(infoBytes, new Uint8Array([1])));
  return new Uint8Array(sig).slice(0, len);
}

async function hkdfExtract(saltBytes, ikmBytes) {
  const key = await crypto.subtle.importKey('raw', saltBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, ikmBytes));
}

// RFC 8291: cifra o JSON do aviso com aes128gcm
export async function cifrarPayloadPush(payloadJson, p256dhB64u, authB64u) {
  const uaPubBytes = base64UrlParaBytes(p256dhB64u);
  const authSecret = base64UrlParaBytes(authB64u);
  const uaPubKey = await crypto.subtle.importKey(
    'raw',
    uaPubBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );

  const asPar = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPubBytes = new Uint8Array(await crypto.subtle.exportKey('raw', asPar.publicKey));
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: uaPubKey }, asPar.privateKey, 256)
  );

  const prkKey = await hkdfExtract(authSecret, sharedSecret);
  const keyInfo = concatenar(utf8('WebPush: info\0'), uaPubBytes, asPubBytes);
  const ikm = await hkdfExpand(prkKey, keyInfo, 32);

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hkdfExtract(salt, ikm);
  const cek = await hkdfExpand(prk, utf8('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdfExpand(prk, utf8('Content-Encoding: nonce\0'), 12);

  const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const plaintext = concatenar(utf8(payloadJson), new Uint8Array([2])); // delimitador final 0x02
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, plaintext));

  // Header aes128gcm: salt (16) + rs (4, big-endian 4096) + idlen (1 = 65) + keyid (asPub 65)
  const rs = new Uint8Array([0, 0, 16, 0]);
  const idLen = new Uint8Array([asPubBytes.length]);
  return concatenar(salt, rs, idLen, asPubBytes, ciphertext);
}

// RFC 8292: JWT ES256 assinado com a chave privada VAPID (raw 32 bytes em base64url)
export async function criarCabecalhoVapid(endpoint, env) {
  const pubBytes = base64UrlParaBytes(env.VAPID_PUBLIC_KEY);
  const x = bytesParaBase64Url(pubBytes.slice(1, 33));
  const y = bytesParaBase64Url(pubBytes.slice(33, 65));
  const d = env.VAPID_PRIVATE_KEY.trim();

  const privKey = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x, y, d, key_ops: ['sign'], ext: false },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const aud = new URL(endpoint).origin;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const sub = env.VAPID_SUBJECT || 'mailto:clube.eternosleitores@gmail.com';
  const headerB64 = bytesParaBase64Url(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claimsB64 = bytesParaBase64Url(utf8(JSON.stringify({ aud, exp, sub })));
  const input = `${headerB64}.${claimsB64}`;

  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privKey, utf8(input))
  );
  const jwt = `${input}.${bytesParaBase64Url(sig)}`;
  return `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY.trim()}`;
}

export function configuracaoPushCompleta(env) {
  return Boolean(
    env.PUSH_SEGREDO &&
    env.VAPID_PUBLIC_KEY &&
    env.VAPID_PRIVATE_KEY &&
    env.SUPABASE_URL &&
    env.SUPABASE_CHAVE_PUBLICA
  );
}

async function rpcSupabase(env, nome, body) {
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const resp = await fetch(`${base}/rest/v1/rpc/${nome}`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_CHAVE_PUBLICA,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!resp.ok) {
    throw new Error(`rpc_${nome}_${resp.status}`);
  }
  return resp.json().catch(() => null);
}

export async function enviarLoteAviso(env, avisoId, limite = LOTE_MAX) {
  if (!configuracaoPushCompleta(env)) {
    return { enviados: 0, apagados: 0, fim: true, erro: 'config' };
  }
  const lim = Math.min(Math.max(parseInt(limite, 10) || LOTE_MAX, 1), 40);

  const infoRows = await rpcSupabase(env, 'aviso_para_envio', {
    p_segredo: env.PUSH_SEGREDO,
    p_aviso: avisoId
  });
  if (!Array.isArray(infoRows) || infoRows.length === 0) {
    return { enviados: 0, apagados: 0, fim: true };
  }
  const aviso = infoRows[0];

  const aparelhos = await rpcSupabase(env, 'lote_de_aparelhos', {
    p_segredo: env.PUSH_SEGREDO,
    p_aviso: avisoId,
    p_limite: lim
  });
  if (!Array.isArray(aparelhos) || aparelhos.length === 0) {
    await rpcSupabase(env, 'lote_enviado', {
      p_segredo: env.PUSH_SEGREDO,
      p_aviso: avisoId,
      p_ultimo_id: 0,
      p_apagar: [],
      p_concluiu: true
    });
    return { enviados: 0, apagados: 0, fim: true };
  }

  const payloadJson = JSON.stringify({
    titulo: aviso.titulo,
    texto: aviso.texto,
    url: (aviso.url && String(aviso.url).startsWith('/')) ? aviso.url : '/'
  });

  let enviados = 0;
  let ultimoId = 0;
  const apagar = [];

  for (const ap of aparelhos) {
    ultimoId = Math.max(ultimoId, Number(ap.id) || 0);
    try {
      const body = await cifrarPayloadPush(payloadJson, ap.p256dh, ap.auth);
      const authHeader = await criarCabecalhoVapid(ap.endpoint, env);
      const resp = await fetch(ap.endpoint, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          TTL: '86400',
          Urgency: 'normal'
        },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS)
      });
      if (resp.status === 404 || resp.status === 410) {
        apagar.push(ap.endpoint);
      } else if (resp.ok) {
        enviados++;
      }
    } catch (_) {
      // Falha individual não interrompe o lote; nunca registrar endpoint/chaves
    }
  }

  const concluiu = aparelhos.length < lim;
  await rpcSupabase(env, 'lote_enviado', {
    p_segredo: env.PUSH_SEGREDO,
    p_aviso: avisoId,
    p_ultimo_id: ultimoId,
    p_apagar: apagar,
    p_concluiu: concluiu
  });

  console.log(JSON.stringify({ push_lote: avisoId, enviados, apagados: apagar.length, fim: concluiu }));
  return { enviados, apagados: apagar.length, fim: concluiu };
}

export async function avisosEnviar(request, env) {
  if (request.method !== 'POST') {
    return json({ erro: 'Método não permitido.' }, 405, { Allow: 'POST' });
  }
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ') || !env.SUPABASE_URL || !env.SUPABASE_CHAVE_PUBLICA) {
    return json({ erro: 'Só a administração envia avisos.' }, 403);
  }
  // Confere admin com o token do usuário
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const respAdmin = await fetch(`${base}/rest/v1/rpc/e_admin`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_CHAVE_PUBLICA,
      Authorization: auth,
      'Content-Type': 'application/json'
    },
    body: '{}',
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  const ehAdmin = respAdmin.ok && (await respAdmin.json().catch(() => false)) === true;
  if (!ehAdmin) return json({ erro: 'Só a administração envia avisos.' }, 403);

  const body = await request.json().catch(() => ({}));
  const avisoId = parseInt(body.aviso, 10);
  if (!avisoId || avisoId < 1) {
    return json({ erro: 'Aviso inválido.' }, 400);
  }

  const res = await enviarLoteAviso(env, avisoId, body.limite);
  return json(res, res.erro ? 500 : 200);
}

export async function enviarLembretesPendentes(env) {
  if (!configuracaoPushCompleta(env)) return;
  try {
    const pendentes = await rpcSupabase(env, 'lembretes_pendentes', { p_segredo: env.PUSH_SEGREDO });
    if (!Array.isArray(pendentes) || pendentes.length === 0) return;
    for (const av of pendentes) {
      await enviarLoteAviso(env, av.aviso_id, LOTE_MAX);
    }
  } catch (e) {
    console.error('lembretes_pendentes', e && e.message);
  }
}
