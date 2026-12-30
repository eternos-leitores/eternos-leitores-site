// Busca de miniatura de YouTube e TikTok para incorporações das redes (revisão 52, Parte 3.13).
// Somente administração. Retorna a imagem com Cache-Control: no-store (limite 2 MB).
import { json } from './resposta.js';
import { verificarAdmin } from './capas.js';

const LIMITE_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 8000;

function extrairIdYouTube(rawUrl) {
  const m = String(rawUrl || '').trim().match(/^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : '';
}

function hostTikTokPermitido(urlStr) {
  try {
    const u = new URL(urlStr);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return h.endsWith('.tiktokcdn.com') || h.endsWith('.tiktokcdn-us.com');
  } catch {
    return false;
  }
}

export async function miniatura(request, env) {
  const ehAdmin = await verificarAdmin(request, env);
  if (!ehAdmin) return json({ erro: 'Só a administração busca miniaturas.' }, 403);

  const reqUrl = new URL(request.url);
  const plataforma = (reqUrl.searchParams.get('plataforma') || '').toLowerCase();
  const alvo = (reqUrl.searchParams.get('url') || '').trim();
  if (!alvo || (plataforma !== 'youtube' && plataforma !== 'tiktok')) {
    return json({ erro: 'Parâmetros inválidos.' }, 400);
  }

  let imgUrl = '';
  if (plataforma === 'youtube') {
    const id = extrairIdYouTube(alvo);
    if (!id) return json({ erro: 'Link do YouTube inválido.' }, 400);
    imgUrl = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  } else {
    if (!/^https:\/\/(?:www\.)?tiktok\.com\/@[A-Za-z0-9_.]+\/video\/[0-9]+/.test(alvo)) {
      return json({ erro: 'Link do TikTok inválido.' }, 400);
    }
    const oembedResp = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(alvo)}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!oembedResp.ok) {
      console.error('miniatura tiktok oembed:', oembedResp.status);
      return json({ erro: 'Falha ao consultar oEmbed.' }, 502);
    }
    const dados = await oembedResp.json();
    const thumb = dados && dados.thumbnail_url ? String(dados.thumbnail_url) : '';
    if (!thumb || !hostTikTokPermitido(thumb)) {
      console.error('miniatura tiktok host recusado');
      return json({ erro: 'Host de miniatura não permitido.' }, 502);
    }
    imgUrl = thumb;
  }

  const imgResp = await fetch(imgUrl, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!imgResp.ok) {
    console.error('miniatura imagem:', plataforma, imgResp.status);
    return json({ erro: 'Não foi possível baixar a miniatura.' }, 502);
  }
  const cLen = Number(imgResp.headers.get('Content-Length') || 0);
  if (cLen > LIMITE_BYTES) {
    return json({ erro: 'Imagem acima do limite.' }, 502);
  }
  const buf = await imgResp.arrayBuffer();
  if (buf.byteLength === 0 || buf.byteLength > LIMITE_BYTES) {
    return json({ erro: 'Imagem acima do limite.' }, 502);
  }

  return new Response(buf, {
    status: 200,
    headers: {
      'Content-Type': imgResp.headers.get('Content-Type') || 'image/jpeg',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
