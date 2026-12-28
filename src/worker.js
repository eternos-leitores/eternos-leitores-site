import { capas } from './api/capas.js';
import { videos } from './api/videos.js';
import { feed } from './api/feed.js';
import { json } from './api/resposta.js';

const ROTAS = {
  '/api/capas': capas,
  '/api/videos': videos,
  '/api/feed': feed,
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      const rota = ROTAS[url.pathname];
      if (!rota) return json({ erro: 'Não encontrado.' }, 404);
      if (request.method !== 'GET') return json({ erro: 'Método não permitido.' }, 405, { Allow: 'GET' });
      try {
        return await rota(request, env, ctx);
      } catch (e) {
        console.error(url.pathname, e && (e.stack || e.message)); // nunca registre token, chave ou e-mail
        return json({ erro: 'Falha ao buscar. Tente de novo.' }, 502);
      }
    }
    return env.ASSETS.fetch(request); // só chega aqui o que não é arquivo (vira 404 dos estáticos)
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(manterSupabaseAcordado(env));
  },
};

async function manterSupabaseAcordado(env) {
  // Chave publicável (sb_publishable_…) vai só em apikey; ela não é token e não vai em Authorization.
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/modulos?select=chave&limit=1`, {
    headers: { apikey: env.SUPABASE_CHAVE_PUBLICA },
  });
  if (!r.ok) console.error('keepalive', r.status);
}
