// API do Acervo no Google Drive (revisão 48, Parte 3.21, item 3).
// Nunca expõe GOOGLE_SA_KEY nem ACERVO_SEGREDO em respostas ou logs.
import { json } from './resposta.js';
import { verificarAdmin } from './capas.js';

const SCOPE_DRIVE = 'https://www.googleapis.com/auth/drive.readonly';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const PASTA_MIME = 'application/vnd.google-apps.folder';
const TTL_LINK_SEG = 15 * 60; // 15 minutos (revisão 76)

function lerCookie(request, nome) {
  const header = request.headers.get('Cookie') || '';
  const partes = header.split(';');
  for (const parte of partes) {
    const idx = parte.indexOf('=');
    if (idx === -1) continue;
    const k = parte.slice(0, idx).trim();
    if (k === nome) return parte.slice(idx + 1).trim();
  }
  return '';
}

let cacheToken = { token: '', expiraEm: 0 };

function b64urlBytes(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlStr(str) {
  return b64urlBytes(new TextEncoder().encode(str));
}

function pemParaArrayBuffer(pem) {
  const limpo = String(pem || '')
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const bin = atob(limpo);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function bytesParaHex(buffer) {
  const bytes = new Uint8Array(buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

function hexParaBytes(hex) {
  const s = String(hex || '');
  if (!/^[0-9a-f]+$/i.test(s) || s.length % 2 !== 0) return null;
  const bytes = new Uint8Array(s.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function obterChaveHmac(segredo) {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(segredo || '')),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function assinarHmac(segredo, mensagem) {
  const key = await obterChaveHmac(segredo);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(mensagem));
  return bytesParaHex(sig);
}

async function verificarHmac(segredo, mensagem, sigHex) {
  const sigBytes = hexParaBytes(sigHex);
  if (!sigBytes) return false;
  const key = await obterChaveHmac(segredo);
  return crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(mensagem));
}

async function obterTokenGoogle(env) {
  const agora = Math.floor(Date.now() / 1000);
  if (cacheToken.token && cacheToken.expiraEm - 60 > agora) {
    return cacheToken.token;
  }
  if (!env.GOOGLE_SA_KEY) throw new Error('GOOGLE_SA_KEY ausente');
  const sa = typeof env.GOOGLE_SA_KEY === 'string' ? JSON.parse(env.GOOGLE_SA_KEY) : env.GOOGLE_SA_KEY;
  if (!sa || !sa.client_email || !sa.private_key) throw new Error('Conta de serviço inválida');

  const header = b64urlStr(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64urlStr(JSON.stringify({
    iss: sa.client_email,
    scope: SCOPE_DRIVE,
    aud: TOKEN_URL,
    iat: agora,
    exp: agora + 3600,
  }));
  const entrada = `${header}.${claim}`;
  const chavePrivada = await crypto.subtle.importKey(
    'pkcs8',
    pemParaArrayBuffer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const assinatura = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    chavePrivada,
    new TextEncoder().encode(entrada)
  );
  const jwt = `${entrada}.${b64urlBytes(new Uint8Array(assinatura))}`;

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion: jwt,
  });
  const resp = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!resp.ok) {
    console.error('acervo google token', resp.status);
    throw new Error('Falha ao obter token do Google');
  }
  const dados = await resp.json();
  if (!dados || !dados.access_token) throw new Error('Token do Google vazio');
  cacheToken = {
    token: dados.access_token,
    expiraEm: agora + (Number(dados.expires_in) || 3600),
  };
  return cacheToken.token;
}

function extensaoDoMime(mime) {
  const m = String(mime || '').toLowerCase();
  if (m === 'application/pdf') return 'pdf';
  if (m === 'video/mp4') return 'mp4';
  if (m === 'audio/mpeg') return 'mp3';
  if (m === 'audio/mp4') return 'm4a';
  if (m === 'image/png') return 'png';
  if (m === 'image/jpeg') return 'jpg';
  if (m === 'image/webp') return 'webp';
  if (m === 'text/plain') return 'txt';
  if (m.indexOf('wordprocessingml') !== -1) return 'docx';
  if (m.indexOf('presentationml') !== -1) return 'pptx';
  if (m.indexOf('spreadsheetml') !== -1) return 'xlsx';
  if (m === 'application/epub+zip') return 'epub';
  return 'bin';
}

export async function acervoLink(request, env) {
  if (request.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405, { Allow: 'POST' });
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return json({ erro: 'Não autorizado.' }, 401);
  if (!env.SUPABASE_URL || !env.SUPABASE_CHAVE_PUBLICA || !env.ACERVO_SEGREDO) {
    console.error('acervo link: configuração incompleta');
    return json({ erro: 'Serviço indisponível.' }, 502);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ erro: 'Pedido inválido.' }, 400);
  }
  const id = Number(body && body.id);
  if (!Number.isInteger(id) || id <= 0) return json({ erro: 'ID inválido.' }, 400);

  // Revisão 76: registra acesso e confere limite (20/dia) e permissão no banco antes de assinar.
  const baseSupa = env.SUPABASE_URL.replace(/\/$/, '');
  const respReg = await fetch(`${baseSupa}/rest/v1/rpc/registrar_acesso_acervo`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_CHAVE_PUBLICA,
      Authorization: auth,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_item: id }),
  });
  if (!respReg.ok) {
    const errBody = await respReg.json().catch(() => ({}));
    const errMsg = String((errBody && errBody.message) || '');
    if (errMsg.indexOf('limite_acervo') !== -1 || errBody.code === '54000') {
      return json({ erro: 'limite' }, 429);
    }
    return json({ erro: 'Acesso negado.' }, 403);
  }
  const uidRaw = await respReg.json().catch(() => '');
  const uid = String(uidRaw || '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(uid)) return json({ erro: 'Acesso negado.' }, 403);

  // Usa o token do próprio membro para ler os metadados do item.
  const urlSupa = `${baseSupa}/rest/v1/acervo_itens?id=eq.${id}&select=id,tipo,drive_file_id,mime`;
  const resp = await fetch(urlSupa, {
    headers: {
      apikey: env.SUPABASE_CHAVE_PUBLICA,
      Authorization: auth,
    },
  });
  if (!resp.ok) return json({ erro: 'Acesso negado.' }, 403);
  const linhas = await resp.json();
  if (!Array.isArray(linhas) || linhas.length === 0) return json({ erro: 'Acesso negado.' }, 403);
  const item = linhas[0];
  if (!item.drive_file_id || !/^[A-Za-z0-9_-]{10,100}$/.test(item.drive_file_id)) {
    return json({ erro: 'Item sem arquivo.' }, 404);
  }

  const d = item.tipo === 'material' ? '1' : '0';
  const exp = Math.floor(Date.now() / 1000) + TTL_LINK_SEG;
  const sig = await assinarHmac(env.ACERVO_SEGREDO, `${item.id}.${item.drive_file_id}.${exp}.${uid}.${d}`);
  const cookieSig = await assinarHmac(env.ACERVO_SEGREDO, `${uid}.${exp}`);
  const urlAssinada = `/api/acervo/arquivo/${item.id}?f=${encodeURIComponent(item.drive_file_id)}&exp=${exp}&u=${encodeURIComponent(uid)}&d=${d}&sig=${sig}`;
  return json(
    { url: urlAssinada },
    200,
    { 'Set-Cookie': `el_acervo=${uid}.${exp}.${cookieSig}; Path=/api/acervo/; Max-Age=900; Secure; HttpOnly; SameSite=Strict` }
  );
}

export async function acervoArquivo(request, env, idParam) {
  if (request.method !== 'GET') return json({ erro: 'Método não permitido.' }, 405, { Allow: 'GET' });
  if (!env.ACERVO_SEGREDO || !env.GOOGLE_SA_KEY) {
    console.error('acervo arquivo: configuração incompleta');
    return json({ erro: 'drive' }, 502);
  }

  const url = new URL(request.url);
  const f = url.searchParams.get('f') || '';
  const expStr = url.searchParams.get('exp') || '';
  const uid = url.searchParams.get('u') || '';
  const d = url.searchParams.get('d') || '0';
  const sig = url.searchParams.get('sig') || '';
  const download = url.searchParams.get('download') === '1' && d === '1';

  const id = Number(idParam);
  const exp = Number(expStr);
  const agora = Math.floor(Date.now() / 1000);
  if (
    !Number.isInteger(id) || id <= 0 ||
    !/^[A-Za-z0-9_-]{10,100}$/.test(f) ||
    !/^[0-9a-f-]{36}$/i.test(uid) ||
    (d !== '0' && d !== '1') ||
    !Number.isFinite(exp) || exp < agora
  ) {
    return json({ erro: 'Link inválido ou vencido.' }, 403);
  }

  const valido = await verificarHmac(env.ACERVO_SEGREDO, `${id}.${f}.${expStr}.${uid}.${d}`, sig);
  if (!valido) return json({ erro: 'Link inválido ou vencido.' }, 403);

  // Confere o cookie el_acervo para impedir compartilhamento do link entre navegadores/aparelhos.
  const cookieRaw = lerCookie(request, 'el_acervo');
  const cookiePartes = cookieRaw.split('.');
  if (cookiePartes.length !== 3) return json({ erro: 'Link inválido ou vencido.' }, 403);
  const [cUid, cExpStr, cSig] = cookiePartes;
  const cExp = Number(cExpStr);
  if (cUid !== uid || !Number.isFinite(cExp) || cExp < agora) {
    return json({ erro: 'Link inválido ou vencido.' }, 403);
  }
  const cookieValido = await verificarHmac(env.ACERVO_SEGREDO, `${cUid}.${cExpStr}`, cSig);
  if (!cookieValido) return json({ erro: 'Link inválido ou vencido.' }, 403);

  let token;
  try {
    token = await obterTokenGoogle(env);
  } catch (e) {
    console.error('acervo arquivo token:', e && e.message);
    return json({ erro: 'drive' }, 502);
  }

  const reqHeaders = { Authorization: `Bearer ${token}` };
  const range = request.headers.get('Range');
  if (range) reqHeaders.Range = range;

  const driveResp = await fetch(`${DRIVE_API}/${encodeURIComponent(f)}?alt=media`, {
    headers: reqHeaders,
  });
  if (!driveResp.ok && driveResp.status !== 206) {
    console.error('acervo drive download:', driveResp.status);
    return json({ erro: 'drive' }, 502);
  }

  const headers = new Headers();
  const cType = driveResp.headers.get('Content-Type') || 'application/octet-stream';
  headers.set('Content-Type', cType);
  const cLen = driveResp.headers.get('Content-Length');
  if (cLen) headers.set('Content-Length', cLen);
  const cRange = driveResp.headers.get('Content-Range');
  if (cRange) headers.set('Content-Range', cRange);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', 'private, no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  if (download) {
    headers.set('Content-Disposition', `attachment; filename="material.${extensaoDoMime(cType)}"`);
  } else {
    headers.set('Content-Disposition', 'inline');
  }

  return new Response(driveResp.body, {
    status: driveResp.status,
    headers,
  });
}

async function listarPastaDrive(token, pastaId) {
  const q = encodeURIComponent(`'${pastaId}' in parents and trashed = false`);
  const fields = encodeURIComponent('files(id,name,mimeType,size,modifiedTime)');
  const resp = await fetch(`${DRIVE_API}?q=${q}&fields=${fields}&pageSize=100`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok) {
    console.error('acervo drive list:', resp.status);
    throw new Error('Falha ao listar Drive');
  }
  const dados = await resp.json();
  return Array.isArray(dados.files) ? dados.files : [];
}

export async function acervoArquivos(request, env) {
  if (request.method !== 'GET') return json({ erro: 'Método não permitido.' }, 405, { Allow: 'GET' });
  const ehAdmin = await verificarAdmin(request, env);
  if (!ehAdmin) return json({ erro: 'Só a administração acessa os arquivos.' }, 403);
  if (!env.ACERVO_PASTA_ID || !env.GOOGLE_SA_KEY) {
    console.error('acervo arquivos: configuração incompleta');
    return json({ erro: 'drive' }, 502);
  }

  try {
    const token = await obterTokenGoogle(env);
    const resultado = [];

    const percorrer = async (pastaId, nivel, caminho) => {
      const itens = await listarPastaDrive(token, pastaId);
      for (const it of itens) {
        if (it.mimeType === PASTA_MIME) {
          if (nivel < 2) {
            await percorrer(it.id, nivel + 1, caminho ? `${caminho} / ${it.name}` : it.name);
          }
        } else {
          resultado.push({
            id: it.id,
            name: it.name,
            pasta: caminho || '',
            mimeType: it.mimeType || 'application/octet-stream',
            size: it.size ? Number(it.size) : null,
            modifiedTime: it.modifiedTime || '',
          });
        }
      }
    };

    await percorrer(env.ACERVO_PASTA_ID, 0, '');
    resultado.sort((a, b) => (a.modifiedTime < b.modifiedTime ? 1 : a.modifiedTime > b.modifiedTime ? -1 : 0));
    return json({ arquivos: resultado }, 200);
  } catch (e) {
    console.error('acervo arquivos erro:', e && e.message);
    return json({ erro: 'drive' }, 502);
  }
}
