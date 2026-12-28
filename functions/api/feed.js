// Feed automático do Instagram e do TikTok (módulo feed_redes desligado na v1.0.0).

function jsonResp(dados, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders
    }
  });
}

export async function onRequestGet(context) {
  const { env } = context;
  if (!env.SUPABASE_URL || !env.SUPABASE_CHAVE_PUBLICA) {
    return jsonResp({ itens: [] }, 200);
  }

  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const modResp = await fetch(`${base}/rest/v1/modulos?chave=eq.feed_redes&select=ligado`, {
    headers: {
      apikey: env.SUPABASE_CHAVE_PUBLICA,
      Authorization: `Bearer ${env.SUPABASE_CHAVE_PUBLICA}`
    }
  });
  const mods = modResp.ok ? await modResp.json().catch(() => []) : [];
  const ligado = Array.isArray(mods) && mods[0] && mods[0].ligado === true;

  if (!ligado || (!env.INSTAGRAM_TOKEN && !env.TIKTOK_TOKEN)) {
    return jsonResp({ itens: [] }, 200, { 'Cache-Control': 'public, max-age=300' });
  }

  const cache = caches.default;
  const cacheKey = new Request('https://cache.eternos-leitores.local/feed');
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const itens = [];

  if (env.INSTAGRAM_TOKEN) {
    const igUrl = `https://graph.instagram.com/me/media?fields=id,caption,media_type,permalink,timestamp&limit=6&access_token=${encodeURIComponent(env.INSTAGRAM_TOKEN)}`;
    const igResp = await fetch(igUrl);
    if (igResp.ok) {
      const igData = await igResp.json().catch(() => ({}));
      for (const m of igData.data || []) {
        if (m.permalink) {
          itens.push({
            id: `ig-${m.id}`,
            plataforma: 'instagram',
            url: m.permalink,
            legenda: (m.caption || '').slice(0, 120),
            data: m.timestamp || ''
          });
        }
      }
    }
  }

  if (env.TIKTOK_TOKEN) {
    const ttResp = await fetch('https://open.tiktokapis.com/v2/video/list/?fields=id,title,share_url,create_time', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.TIKTOK_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ max_count: 6 })
    });
    if (ttResp.ok) {
      const ttData = await ttResp.json().catch(() => ({}));
      const videos = (ttData.data && ttData.data.videos) || [];
      for (const v of videos) {
        if (v.share_url) {
          itens.push({
            id: `tt-${v.id}`,
            plataforma: 'tiktok',
            url: v.share_url,
            legenda: (v.title || '').slice(0, 120),
            data: v.create_time ? new Date(v.create_time * 1000).toISOString() : ''
          });
        }
      }
    }
  }

  const resposta = jsonResp({ itens }, 200, { 'Cache-Control': 'public, max-age=3600' });
  context.waitUntil(cache.put(cacheKey, resposta.clone()));
  return resposta;
}
