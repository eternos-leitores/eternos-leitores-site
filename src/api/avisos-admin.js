// Avisos para a administração: e-mail ao clube (Resend, sem dados de ninguém) e Web Push aos admins (revisões 81 e 82).
// Nunca registra nome, apelido, e-mail, endpoint nem corpo de resposta do Resend no log; só ids e status.
import { cifrarPayloadPush, criarCabecalhoVapid, configuracaoPushCompleta } from './avisos.js';
import { json } from './resposta.js';

const TIMEOUT_MS = 8000;
const RESEND_URL = 'https://api.resend.com/emails';
const DESTINO_CLUBE = 'clube.eternosleitores@gmail.com';
const REMETENTE_CLUBE = 'Eternos Leitores <onboarding@resend.dev>';

const ultimaChamadaPorUsuario = new Map();

function formatarReais(valor) {
  const n = Number(valor);
  if (!Number.isFinite(n)) return 'R$ 0,00';
  return 'R$ ' + n.toFixed(2).replace('.', ',');
}

function formatarDataExtenso(iso) {
  if (!iso) return '';
  const s = String(iso);
  const d = new Date(s.length === 10 ? (s + 'T12:00:00-03:00') : s);
  if (isNaN(d.getTime())) return s;
  return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });
}

function montarMensagens(av) {
  const prefixo = av.teste ? '[Teste] ' : '';
  const nome = String(av.nome || 'Leitor(a)').trim();
  const apelido = String(av.apelido || '').trim();
  const nomeComApelido = apelido ? `${nome} (${apelido})` : nome;
  const lote = Number(av.lote) || 1;
  const valor = formatarReais(av.valor);
  const dataValidade = formatarDataExtenso(av.pago_ate || av.selo_ate);

  if (av.evento === 'inscricao') {
    return {
      assunto: `${prefixo}Nova inscrição no clube`,
      corpo: 'Nova inscrição no clube. Veja no painel.',
      titulo: `${prefixo}Nova inscrição`,
      texto: `${nomeComApelido} se inscreveu no clube.`,
    };
  }
  if (av.evento === 'pagamento') {
    return {
      assunto: `${prefixo}Novo Eterno Leitor`,
      corpo: `Uma nova assinatura foi aprovada: lote ${lote}, ${valor} por mês. Veja no painel.`,
      titulo: `${prefixo}Novo Eterno Leitor`,
      texto: `${nome} assinou o lote ${lote}, ${valor} por mês.`,
    };
  }
  if (av.evento === 'cancelamento') {
    return {
      assunto: `${prefixo}Assinatura cancelada`,
      corpo: 'Uma assinatura foi cancelada. Veja no painel.',
      titulo: `${prefixo}Assinatura cancelada`,
      texto: dataValidade
        ? `${nome} cancelou. O selo vale até ${dataValidade}.`
        : `${nome} cancelou.`,
    };
  }
  if (av.evento === 'recusa') {
    return {
      assunto: `${prefixo}Cobrança recusada`,
      corpo: 'O Mercado Pago recusou uma cobrança. Veja no painel.',
      titulo: `${prefixo}Cobrança recusada`,
      texto: `O Mercado Pago recusou a cobrança de ${nome}.`,
    };
  }
  if (av.evento === 'desistencia') {
    return {
      assunto: `${prefixo}Desistência com devolução`,
      corpo: 'Uma assinatura foi cancelada com devolução integral. Veja no painel.',
      titulo: `${prefixo}Desistência`,
      texto: `${nome} desistiu e recebeu o valor de volta.`,
    };
  }
  if (av.evento === 'devolucao_pendente') {
    return {
      assunto: `${prefixo}Devolução pendente`,
      corpo: 'Uma desistência precisa de devolução manual no Mercado Pago. Veja no painel.',
      titulo: `${prefixo}Devolução pendente`,
      texto: `${nome} desistiu. Devolva ${valor} pelo Mercado Pago.`,
    };
  }
  return null;
}

async function rpcPush(env, nome, body) {
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const resp = await fetch(`${base}/rest/v1/rpc/${nome}`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_CHAVE_PUBLICA,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body || {}),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!resp.ok) return { ok: false, status: resp.status, data: null };
  const data = await resp.json().catch(() => null);
  return { ok: true, status: resp.status, data };
}

async function enviarEmailResend(env, assunto, corpo) {
  if (!env.RESEND_API_KEY) return true; // sem chave configurada, marca como feito e segue
  try {
    const resp = await fetch(RESEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: REMETENTE_CLUBE,
        to: [DESTINO_CLUBE],
        subject: assunto,
        text: corpo,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!resp.ok) {
      console.error(JSON.stringify({ resend_status: resp.status }));
      return false;
    }
    return true;
  } catch (e) {
    console.error(JSON.stringify({ resend_erro: e && e.message }));
    return false;
  }
}

export async function processarAvisosAdmin(env) {
  if (!env.PUSH_SEGREDO || !env.SUPABASE_URL || !env.SUPABASE_CHAVE_PUBLICA) return;
  try {
    const resPend = await rpcPush(env, 'avisos_admin_pendentes', { p_segredo: env.PUSH_SEGREDO });
    if (!resPend.ok || !Array.isArray(resPend.data) || resPend.data.length === 0) return;

    let aparelhos = null;
    for (const av of resPend.data) {
      const msg = montarMensagens(av);
      if (!msg) continue;

      let emailOk = !av.falta_email;
      let pushOk = !av.falta_push;
      const apagar = [];

      if (av.falta_email) {
        emailOk = await enviarEmailResend(env, msg.assunto, msg.corpo);
      }

      if (av.falta_push) {
        if (!configuracaoPushCompleta(env)) {
          pushOk = true;
        } else {
          if (aparelhos === null) {
            const resAp = await rpcPush(env, 'aparelhos_dos_admins', { p_segredo: env.PUSH_SEGREDO });
            aparelhos = (resAp.ok && Array.isArray(resAp.data)) ? resAp.data : [];
          }
          const payloadJson = JSON.stringify({
            titulo: msg.titulo,
            texto: msg.texto,
            url: '/admin/inscritos.html',
          });
          let enviados = 0;
          let falhas = 0;
          for (const ap of aparelhos) {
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
                  Urgency: 'normal',
                },
                body,
                signal: AbortSignal.timeout(TIMEOUT_MS),
              });
              if (resp.status === 404 || resp.status === 410) {
                apagar.push(ap.endpoint);
              } else if (resp.ok) {
                enviados++;
              } else {
                falhas++;
              }
            } catch (_) {
              falhas++;
            }
          }
          pushOk = aparelhos.length === 0 || enviados > 0 || falhas === 0;
        }
      }

      await rpcPush(env, 'aviso_admin_enviado', {
        p_segredo: env.PUSH_SEGREDO,
        p_aviso: av.id,
        p_email: emailOk,
        p_push: pushOk,
        p_apagar: apagar,
      });
      console.log(JSON.stringify({ aviso_admin: av.id, evento: av.evento, emailOk, pushOk, apagados: apagar.length }));
    }
  } catch (e) {
    console.error(JSON.stringify({ avisos_admin_erro: e && e.message }));
  }
}

// POST /api/avisos-admin/agora — disparado logo após concluir boas-vindas (máx 1x/min por pessoa).
export async function avisosAdminAgora(request, env, ctx) {
  if (request.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405, { Allow: 'POST' });
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ') || !env.SUPABASE_URL || !env.SUPABASE_CHAVE_PUBLICA) {
    return json({ ok: false }, 401);
  }
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const respUser = await fetch(`${base}/rest/v1/membros?select=id&limit=1`, {
    headers: { apikey: env.SUPABASE_CHAVE_PUBLICA, Authorization: auth },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!respUser.ok) return json({ ok: false }, 401);
  const rows = await respUser.json().catch(() => []);
  const uid = Array.isArray(rows) && rows[0] ? String(rows[0].id) : '';
  if (!uid) return json({ ok: false }, 401);

  const agora = Date.now();
  const ultima = ultimaChamadaPorUsuario.get(uid) || 0;
  if (agora - ultima < 60000) return json({ ok: true, limitado: true }, 200);
  ultimaChamadaPorUsuario.set(uid, agora);

  const trabalho = processarAvisosAdmin(env);
  if (ctx && ctx.waitUntil) ctx.waitUntil(trabalho);
  else await trabalho;

  return json({ ok: true }, 200);
}
