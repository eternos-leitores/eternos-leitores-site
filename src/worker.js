import { capas, verificarAdmin } from './api/capas.js';
import { isbn } from './api/isbn.js';
import { avisosEnviar, enviarLembretesPendentes } from './api/avisos.js';
import { avisosAdminAgora, processarAvisosAdmin } from './api/avisos-admin.js';
import { mpDisponivel, mpReservar, mpAssinar, mpTrocarCartao, mpCancelar, mpConferir, mpMinhaConferencia, mpDesistir, mpNotificacao, conferirPendentesMp, conferirAssinaturasMp } from './api/mp.js';
import { videos } from './api/videos.js';
import { feed } from './api/feed.js';
import { acervoLink, acervoArquivo, acervoArquivos } from './api/acervo.js';
import { miniatura } from './api/miniatura.js';
import { json } from './api/resposta.js';

const VERSAO = '1.25.0';

async function verificarSegredoBuscas(request, env) {
  if (!env.BUSCAS_SEGREDO || !env.SUPABASE_URL || !env.SUPABASE_CHAVE_PUBLICA) return 'não';
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return 'não';
  try {
    const base = env.SUPABASE_URL.replace(/\/$/, '');
    const resp = await fetch(`${base}/rest/v1/rpc/segredo_worker_confere`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_CHAVE_PUBLICA,
        Authorization: auth,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ p_segredo: env.BUSCAS_SEGREDO }),
      signal: AbortSignal.timeout(8000)
    });
    if (!resp.ok) return 'não';
    const ok = await resp.json().catch(() => false);
    return ok === true ? 'sim' : 'não';
  } catch (_) {
    return 'não';
  }
}

async function diagnostico(request, env) {
  const ehAdmin = await verificarAdmin(request, env);
  if (!ehAdmin) return json({ erro: 'Só a administração acessa o diagnóstico.' }, 403);
  const confere = await verificarSegredoBuscas(request, env);
  return json({
    versao: VERSAO,
    google_books_key: Boolean(env.GOOGLE_BOOKS_KEY),
    tamanho_chave: (env.GOOGLE_BOOKS_KEY || '').length,
    buscas_segredo: (env.BUSCAS_SEGREDO && String(env.BUSCAS_SEGREDO).length >= 32) ? 'presente' : 'ausente',
    buscas_segredo_confere: confere,
    push_segredo: env.PUSH_SEGREDO ? 'presente' : 'ausente',
    vapid_public_key: env.VAPID_PUBLIC_KEY ? 'presente' : 'ausente',
    vapid_private_key: env.VAPID_PRIVATE_KEY ? 'presente' : 'ausente',
    mp_segredo: env.MP_SEGREDO ? 'presente' : 'ausente',
    mp_token_teste: env.MP_ACCESS_TOKEN_TESTE ? 'presente' : 'ausente',
    mp_token_producao: env.MP_ACCESS_TOKEN ? 'presente' : 'ausente',
    mp_webhook_teste: env.MP_WEBHOOK_SEGREDO_TESTE ? 'presente' : 'ausente',
    mp_webhook_producao: env.MP_WEBHOOK_SEGREDO ? 'presente' : 'ausente',
    mp_public_key_teste: env.MP_PUBLIC_KEY_TESTE ? 'presente' : 'ausente',
    mp_public_key_producao: env.MP_PUBLIC_KEY ? 'presente' : 'ausente',
    mp_email_comprador_teste: env.MP_EMAIL_COMPRADOR_TESTE ? 'presente' : 'ausente',
    resend_api_key: env.RESEND_API_KEY ? 'presente' : 'ausente',
    nomes_no_env: Object.keys(env).sort(),
  });
}

const ROTAS = {
  '/api/capas': capas,
  '/api/isbn': isbn,
  '/api/videos': videos,
  '/api/feed': feed,
  '/api/miniatura': miniatura,
  '/api/diagnostico': diagnostico,
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/acervo/')) {
      try {
        if (url.pathname === '/api/acervo/link') return await acervoLink(request, env);
        if (url.pathname === '/api/acervo/arquivos') return await acervoArquivos(request, env);
        const m = url.pathname.match(/^\/api\/acervo\/arquivo\/(\d+)$/);
        if (m) return await acervoArquivo(request, env, m[1]);
        return json({ erro: 'Não encontrado.' }, 404);
      } catch (e) {
        console.error(url.pathname, e && (e.stack || e.message));
        return json({ erro: 'drive' }, 502);
      }
    }
    if (url.pathname.startsWith('/api/mp/')) {
      try {
        if (url.pathname === '/api/mp/disponivel') return await mpDisponivel(request, env);
        if (url.pathname === '/api/mp/reservar') return await mpReservar(request, env);
        if (url.pathname === '/api/mp/assinar') return await mpAssinar(request, env);
        if (url.pathname === '/api/mp/trocar-cartao') return await mpTrocarCartao(request, env, ctx);
        if (url.pathname === '/api/mp/cancelar') return await mpCancelar(request, env, ctx);
        if (url.pathname === '/api/mp/conferir') return await mpConferir(request, env, ctx);
        if (url.pathname === '/api/mp/minha-conferencia') return await mpMinhaConferencia(request, env, ctx);
        if (url.pathname === '/api/mp/desistir') return await mpDesistir(request, env, ctx);
        if (url.pathname === '/api/mp/notificacao') return await mpNotificacao(request, env, ctx);
        return json({ erro: 'Não encontrado.' }, 404);
      } catch (e) {
        console.error(url.pathname, e && (e.stack || e.message));
        return json({ erro: 'Falha no Mercado Pago.' }, 502);
      }
    }
    if (url.pathname === '/api/avisos-admin/agora') {
      try {
        return await avisosAdminAgora(request, env, ctx);
      } catch (e) {
        console.error(url.pathname, e && (e.stack || e.message));
        return json({ ok: false }, 502);
      }
    }
    if (url.pathname === '/api/avisos/enviar') {
      try {
        return await avisosEnviar(request, env);
      } catch (e) {
        console.error(url.pathname, e && (e.stack || e.message));
        return json({ erro: 'Falha ao enviar aviso.' }, 502);
      }
    }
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
    if (controller && controller.cron === '*/5 * * * *') {
      ctx.waitUntil(conferirPendentesMp(env, 'cron'));
      return;
    }
    if (controller && controller.cron === '*/10 12-13 * * *') {
      ctx.waitUntil(enviarLembretesPendentes(env).then(() => processarAvisosAdmin(env)));
      return;
    }
    if (controller && controller.cron === '0 11 * * *') {
      ctx.waitUntil(conferirAssinaturasMp(env));
      return;
    }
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
