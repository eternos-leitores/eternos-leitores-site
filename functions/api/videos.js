// Últimos vídeos do canal do YouTube (feed Atom sem chave, ou YouTube Data API v3 opcional).

function jsonResp(dados, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders
    }
  });
}

function decodificarXml(txt) {
  return String(txt || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function extrairVideosDoFeed(xml) {
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
  const itens = [];
  for (const entry of entries.slice(0, 6)) {
    const idMatch = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
    const titleMatch = entry.match(/<title>([^<]+)<\/title>/);
    const pubMatch = entry.match(/<published>([^<]+)<\/published>/);
    if (idMatch) {
      itens.push({
        id: idMatch[1].trim(),
        titulo: titleMatch ? decodificarXml(titleMatch[1].trim()) : 'Vídeo no YouTube',
        data: pubMatch ? pubMatch[1].trim() : ''
      });
    }
  }
  return itens;
}

export async function onRequestGet(context) {
  const { env } = context;
  if (!env.SUPABASE_URL || !env.SUPABASE_CHAVE_PUBLICA) {
    return jsonResp({ itens: [] }, 200);
  }

  const cache = caches.default;
  const cacheKey = new Request('https://cache.eternos-leitores.local/videos');
  const cached = await cache.match(cacheKey);
  if (cached) {
    return cached;
  }

  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const headersSb = {
    apikey: env.SUPABASE_CHAVE_PUBLICA,
    Authorization: `Bearer ${env.SUPABASE_CHAVE_PUBLICA}`
  };

  const [modResp, cfgResp] = await Promise.all([
    fetch(`${base}/rest/v1/modulos?chave=eq.videos_recentes&select=ligado`, { headers: headersSb }),
    fetch(`${base}/rest/v1/config?chave=eq.youtube_canal_id&select=valor`, { headers: headersSb })
  ]);

  const mods = modResp.ok ? await modResp.json().catch(() => []) : [];
  const cfgs = cfgResp.ok ? await cfgResp.json().catch(() => []) : [];
  const ligado = Array.isArray(mods) && mods[0] && mods[0].ligado === true;
  const canalId = Array.isArray(cfgs) && cfgs[0] ? String(cfgs[0].valor || '').trim() : '';

  if (!ligado || !/^UC[A-Za-z0-9_-]{22}$/.test(canalId)) {
    return jsonResp({ itens: [] }, 200, { 'Cache-Control': 'public, max-age=300' });
  }

  let itens = [];
  const feedResp = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(canalId)}`);
  if (feedResp.ok) {
    const xml = await feedResp.text();
    itens = extrairVideosDoFeed(xml);
  } else if (env.YOUTUBE_API_KEY) {
    const uploadsId = 'UU' + canalId.slice(2);
    const apiUrl = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=6&playlistId=${encodeURIComponent(uploadsId)}&key=${encodeURIComponent(env.YOUTUBE_API_KEY)}`;
    const apiResp = await fetch(apiUrl);
    if (apiResp.ok) {
      const apiData = await apiResp.json().catch(() => ({}));
      itens = (apiData.items || [])
        .map((it) => {
          const sn = it.snippet || {};
          const vid = sn.resourceId && sn.resourceId.videoId;
          return vid ? { id: vid, titulo: sn.title || 'Vídeo no YouTube', data: sn.publishedAt || '' } : null;
        })
        .filter(Boolean);
    }
  }

  const resposta = jsonResp({ itens }, 200, { 'Cache-Control': 'public, max-age=3600' });
  context.waitUntil(cache.put(cacheKey, resposta.clone()));
  return resposta;
}
