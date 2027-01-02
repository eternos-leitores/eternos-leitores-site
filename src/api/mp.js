// Integração de assinaturas com a API do Mercado Pago — Checkout Transparente (revisão 78, migração 0035).
// Nunca registra token, e-mail, nome, cartão ou corpo completo das respostas no log; só ids e status.
import { json } from './resposta.js';
import { processarAvisosAdmin } from './avisos-admin.js';

const MP_API = 'https://api.mercadopago.com';
const TIMEOUT_MS = 10000;
const BACK_URL_PADRAO = 'https://eternos-leitores.clube-eternosleitores.workers.dev/assinatura-obrigado';

function tokenDoAmbiente(env, ambiente) {
  return ambiente === 'teste' ? (env.MP_ACCESS_TOKEN_TESTE || '') : (env.MP_ACCESS_TOKEN || '');
}

function publicKeyDoAmbiente(env, ambiente) {
  return ambiente === 'teste' ? (env.MP_PUBLIC_KEY_TESTE || '') : (env.MP_PUBLIC_KEY || '');
}

function ambienteConfigurado(env, ambiente) {
  if (!env.MP_SEGREDO) return false;
  if (!tokenDoAmbiente(env, ambiente) || !publicKeyDoAmbiente(env, ambiente)) return false;
  if (ambiente === 'teste' && !String(env.MP_EMAIL_COMPRADOR_TESTE || '').trim()) return false;
  return true;
}

function dataBrasilia(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

function cardTokenValido(t) {
  const s = String(t || '').trim();
  return s.length >= 10 && s.length <= 256 && /^[A-Za-z0-9_-]+$/.test(s);
}

function hexParaBytes(hex) {
  const s = String(hex || '').trim();
  if (!/^[0-9a-f]+$/i.test(s) || s.length % 2 !== 0) return null;
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function verificarAssinaturaWebhook(manifest, v1Hex, segredo) {
  if (!segredo) return false;
  const sigBytes = hexParaBytes(v1Hex);
  if (!sigBytes) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(segredo)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );
  return crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(manifest));
}

async function rpcSupabase(env, nome, body, authHeader) {
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const headers = {
    apikey: env.SUPABASE_CHAVE_PUBLICA,
    'Content-Type': 'application/json',
  };
  if (authHeader) headers.Authorization = authHeader;
  const resp = await fetch(`${base}/rest/v1/rpc/${nome}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body || {}),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = await resp.json().catch(() => null);
  return { ok: resp.ok, status: resp.status, data };
}

async function mpGet(path, token) {
  const resp = await fetch(`${MP_API}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!resp.ok) return null;
  return resp.json().catch(() => null);
}

// GET /api/mp/disponivel — diz se a conta atual tem o ambiente completo configurado no Worker.
export async function mpDisponivel(request, env) {
  if (request.method !== 'GET') return json({ erro: 'Método não permitido.' }, 405, { Allow: 'GET' });
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ') || !env.SUPABASE_URL || !env.SUPABASE_CHAVE_PUBLICA) {
    return json({ api: false }, 200);
  }
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const resp = await fetch(`${base}/rest/v1/membros?select=conta_teste,email&limit=1`, {
    headers: { apikey: env.SUPABASE_CHAVE_PUBLICA, Authorization: auth },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!resp.ok) return json({ api: false }, 200);
  const rows = await resp.json().catch(() => []);
  if (!Array.isArray(rows) || rows.length === 0) return json({ api: false }, 200);
  const amb = rows[0].conta_teste === true ? 'teste' : 'producao';
  const ok = ambienteConfigurado(env, amb);
  if (!ok) return json({ api: false }, 200);
  const emailPagador = amb === 'teste'
    ? String(env.MP_EMAIL_COMPRADOR_TESTE || '').trim()
    : String(rows[0].email || '').trim();
  return json({ api: true, public_key: publicKeyDoAmbiente(env, amb), email: emailPagador }, 200);
}

// POST /api/mp/reservar — reserva a vaga (ou devolve a reserva viva) e informa public_key do ambiente.
export async function mpReservar(request, env) {
  if (request.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405, { Allow: 'POST' });
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return json({ erro: 'nao_autorizado' }, 401);

  const resReserva = await rpcSupabase(env, 'reservar_assinatura', {}, auth);
  if (!resReserva.ok) {
    const msg = String((resReserva.data && resReserva.data.message) || '');
    if (msg.indexOf('esgotado') !== -1) return json({ erro: 'esgotado' }, 409);
    if (msg.indexOf('ja_assina') !== -1) return json({ erro: 'ja_assina' }, 409);
    return json({ erro: 'indisponivel' }, 400);
  }
  const reserva = Array.isArray(resReserva.data) ? resReserva.data[0] : null;
  if (!reserva || !reserva.assinatura_id) return json({ erro: 'indisponivel' }, 502);

  if (!ambienteConfigurado(env, reserva.ambiente)) {
    return json({ erro: 'indisponivel' }, 503);
  }

  const emailPagador = reserva.ambiente === 'teste'
    ? String(env.MP_EMAIL_COMPRADOR_TESTE || '').trim()
    : String(reserva.email || '').trim();

  return json({
    assinatura_id: reserva.assinatura_id,
    valor: Number(reserva.valor),
    lote: Number(reserva.lote),
    public_key: publicKeyDoAmbiente(env, reserva.ambiente),
    email: emailPagador,
  }, 200);
}

// POST /api/mp/assinar — recebe { assinatura_id, card_token_id } e cria assinatura já autorizada no MP.
export async function mpAssinar(request, env) {
  if (request.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405, { Allow: 'POST' });
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return json({ erro: 'nao_autorizado' }, 401);
  if (!env.MP_SEGREDO) return json({ erro: 'indisponivel' }, 503);

  const body = await request.json().catch(() => ({}));
  const assinaturaId = Number(body && body.assinatura_id);
  const cardTokenId = String((body && body.card_token_id) || '').trim();
  if (!Number.isInteger(assinaturaId) || assinaturaId <= 0) {
    return json({ erro: 'indisponivel' }, 400);
  }
  if (!cardTokenValido(cardTokenId)) {
    return json({ erro: 'cartao' }, 400);
  }

  // (a) Trava a tentativa no banco e busca valor/ambiente/e-mail/tentativa da própria pessoa.
  const resIni = await rpcSupabase(env, 'iniciar_pagamento', { p_assinatura: assinaturaId }, auth);
  if (!resIni.ok) {
    const msg = String((resIni.data && resIni.data.message) || '');
    if (msg.indexOf('reserva_vencida') !== -1) return json({ erro: 'reserva_vencida' }, 409);
    if (msg.indexOf('em_andamento') !== -1) return json({ erro: 'em_andamento' }, 409);
    return json({ erro: 'indisponivel' }, 400);
  }
  const ini = Array.isArray(resIni.data) ? resIni.data[0] : null;
  if (!ini) return json({ erro: 'indisponivel' }, 502);

  const ambiente = String(ini.ambiente || '');
  const token = tokenDoAmbiente(env, ambiente);
  const emailPagador = ambiente === 'teste'
    ? String(env.MP_EMAIL_COMPRADOR_TESTE || '').trim()
    : String(ini.email || '').trim();
  const valor = Number(ini.valor);
  const tentativa = Number(ini.tentativa || 1);
  if (!token || !emailPagador || !Number.isFinite(valor) || valor <= 0) {
    await rpcSupabase(env, 'pagamento_recusado', { p_segredo: env.MP_SEGREDO, p_assinatura: assinaturaId });
    return json({ erro: 'indisponivel' }, 503);
  }

  const ref = `el-${assinaturaId}`;

  // (b) Cria assinatura já autorizada com o card_token_id do formulário transparente.
  const mpResp = await fetch(`${MP_API}/preapproval`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Idempotency-Key': `${ref}-${tentativa}`,
    },
    body: JSON.stringify({
      reason: 'Eterno Leitor · Clube Eternos Leitores',
      external_reference: ref,
      payer_email: emailPagador,
      card_token_id: cardTokenId,
      back_url: BACK_URL_PADRAO,
      auto_recurring: {
        frequency: 1,
        frequency_type: 'months',
        transaction_amount: valor,
        currency_id: 'BRL',
      },
      status: 'authorized',
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!mpResp.ok) {
    console.error(JSON.stringify({ mp_preapproval_create: mpResp.status, ref, tentativa }));
    await rpcSupabase(env, 'pagamento_recusado', { p_segredo: env.MP_SEGREDO, p_assinatura: assinaturaId });
    if (mpResp.status >= 400 && mpResp.status < 500 && mpResp.status !== 401 && mpResp.status !== 403 && mpResp.status !== 429) {
      return json({ erro: 'cartao' }, 400);
    }
    return json({ erro: 'indisponivel' }, 502);
  }

  const pre = await mpResp.json().catch(() => null);
  if (!pre || !pre.id) {
    console.error(JSON.stringify({ mp_preapproval_invalido: true, ref, tentativa }));
    await rpcSupabase(env, 'pagamento_recusado', { p_segredo: env.MP_SEGREDO, p_assinatura: assinaturaId });
    return json({ erro: 'indisponivel' }, 502);
  }

  // (c) Vincula preapproval_id e grava o status inicial retornado pelo Mercado Pago.
  const resVinc = await rpcSupabase(env, 'vincular_preapproval', {
    p_segredo: env.MP_SEGREDO,
    p_assinatura: assinaturaId,
    p_preapproval: String(pre.id),
  });
  if (!resVinc.ok) {
    console.error(JSON.stringify({ mp_vincular_erro: resVinc.status, ref }));
    return json({ erro: 'indisponivel' }, 502);
  }

  if (pre.status) {
    await rpcSupabase(env, 'atualizar_assinatura_mp', {
      p_segredo: env.MP_SEGREDO,
      p_preapproval: String(pre.id),
      p_status: String(pre.status),
      p_proxima: dataBrasilia(pre.next_payment_date),
      p_referencia: pre.external_reference || ref,
    });
  }

  console.log(JSON.stringify({ mp_criada: pre.id, status: pre.status || '', amb: ambiente }));
  return json({ ok: true }, 200);
}

// POST /api/mp/trocar-cartao — troca o cartão da assinatura ativa/pendente/recusada da própria pessoa.
export async function mpTrocarCartao(request, env, ctx) {
  if (request.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405, { Allow: 'POST' });
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return json({ erro: 'nao_autorizado' }, 401);
  if (!env.MP_SEGREDO) return json({ erro: 'indisponivel' }, 503);

  const body = await request.json().catch(() => ({}));
  const cardTokenId = String((body && body.card_token_id) || '').trim();
  if (!cardTokenValido(cardTokenId)) return json({ erro: 'cartao' }, 400);

  const resPre = await rpcSupabase(env, 'minha_preapproval', {}, auth);
  if (!resPre.ok || !Array.isArray(resPre.data) || resPre.data.length === 0) {
    return json({ erro: 'nao_encontrada' }, 404);
  }
  const minha = resPre.data[0];
  const token = tokenDoAmbiente(env, minha.ambiente);
  if (!token || !minha.preapproval_id) return json({ erro: 'indisponivel' }, 503);

  const mpResp = await fetch(`${MP_API}/preapproval/${encodeURIComponent(minha.preapproval_id)}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ card_token_id: cardTokenId }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!mpResp.ok) {
    console.error(JSON.stringify({ mp_trocar_cartao: mpResp.status, pre: minha.preapproval_id }));
    if (mpResp.status >= 400 && mpResp.status < 500 && mpResp.status !== 401 && mpResp.status !== 403 && mpResp.status !== 429) {
      return json({ erro: 'cartao' }, 400);
    }
    return json({ erro: 'indisponivel' }, 502);
  }

  const pre = await mpGet(`/preapproval/${encodeURIComponent(minha.preapproval_id)}`, token);
  if (pre && pre.status) {
    await rpcSupabase(env, 'atualizar_assinatura_mp', {
      p_segredo: env.MP_SEGREDO,
      p_preapproval: String(minha.preapproval_id),
      p_status: String(pre.status),
      p_proxima: dataBrasilia(pre.next_payment_date),
      p_referencia: pre.external_reference || null,
    });
  }

  console.log(JSON.stringify({ mp_cartao_trocado: minha.preapproval_id, status: (pre && pre.status) || '' }));
  if (ctx && ctx.waitUntil) ctx.waitUntil(processarAvisosAdmin(env));
  else await processarAvisosAdmin(env);
  return json({ ok: true }, 200);
}

// POST /api/mp/cancelar — cancela a assinatura da própria pessoa no Mercado Pago.
export async function mpCancelar(request, env, ctx) {
  if (request.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405, { Allow: 'POST' });
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return json({ erro: 'nao_autorizado' }, 401);
  if (!env.MP_SEGREDO) return json({ erro: 'indisponivel' }, 503);

  const resPre = await rpcSupabase(env, 'minha_preapproval', {}, auth);
  if (!resPre.ok || !Array.isArray(resPre.data) || resPre.data.length === 0) {
    return json({ erro: 'nao_encontrada' }, 404);
  }
  const minha = resPre.data[0];
  const token = tokenDoAmbiente(env, minha.ambiente);
  if (!token || !minha.preapproval_id) return json({ erro: 'indisponivel' }, 503);

  const mpResp = await fetch(`${MP_API}/preapproval/${encodeURIComponent(minha.preapproval_id)}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ status: 'cancelled' }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!mpResp.ok) {
    console.error(JSON.stringify({ mp_cancelar: mpResp.status, pre: minha.preapproval_id }));
    return json({ erro: 'indisponivel' }, 502);
  }

  const pre = await mpGet(`/preapproval/${encodeURIComponent(minha.preapproval_id)}`, token);
  await rpcSupabase(env, 'atualizar_assinatura_mp', {
    p_segredo: env.MP_SEGREDO,
    p_preapproval: String(minha.preapproval_id),
    p_status: (pre && pre.status) ? String(pre.status) : 'cancelled',
    p_proxima: pre ? dataBrasilia(pre.next_payment_date) : null,
    p_referencia: (pre && pre.external_reference) || null,
  });

  console.log(JSON.stringify({ mp_cancelada: minha.preapproval_id }));
  if (ctx && ctx.waitUntil) ctx.waitUntil(processarAvisosAdmin(env));
  else await processarAvisosAdmin(env);
  return json({ ok: true }, 200);
}

async function processarPreapproval(env, preapprovalId, ambienteHint) {
  let amb = ambienteHint;
  if (!amb) {
    const resAmb = await rpcSupabase(env, 'ambiente_da_assinatura', {
      p_segredo: env.MP_SEGREDO,
      p_preapproval: preapprovalId,
    });
    amb = resAmb.ok && resAmb.data ? String(resAmb.data) : '';
  }
  if (!amb) return;
  const token = tokenDoAmbiente(env, amb);
  if (!token) return;
  const pre = await mpGet(`/preapproval/${encodeURIComponent(preapprovalId)}`, token);
  if (!pre || !pre.status) return;
  await rpcSupabase(env, 'atualizar_assinatura_mp', {
    p_segredo: env.MP_SEGREDO,
    p_preapproval: String(preapprovalId),
    p_status: String(pre.status),
    p_proxima: dataBrasilia(pre.next_payment_date),
    p_referencia: pre.external_reference || null,
  });
  console.log(JSON.stringify({ mp_sync_pre: preapprovalId, status: pre.status }));
}

async function processarAuthorizedPayment(env, authPayId, ambienteHint) {
  let amb = ambienteHint || 'producao';
  let token = tokenDoAmbiente(env, amb);
  if (!token) {
    amb = amb === 'producao' ? 'teste' : 'producao';
    token = tokenDoAmbiente(env, amb);
  }
  if (!token) return;
  const ap = await mpGet(`/authorized_payments/${encodeURIComponent(authPayId)}`, token);
  if (!ap || !ap.preapproval_id || !ap.payment || !ap.payment.id) return;

  const pre = await mpGet(`/preapproval/${encodeURIComponent(ap.preapproval_id)}`, token);
  await rpcSupabase(env, 'registrar_pagamento_mp', {
    p_segredo: env.MP_SEGREDO,
    p_preapproval: String(ap.preapproval_id),
    p_payment: String(ap.payment.id),
    p_status: String(ap.payment.status || ''),
    p_valor: ap.transaction_amount != null ? Number(ap.transaction_amount) : null,
    p_pago_em: ap.date_created || null,
    p_proxima: pre ? dataBrasilia(pre.next_payment_date) : null,
  });
  console.log(JSON.stringify({ mp_sync_ap: ap.payment.id, status: ap.payment.status }));
}

async function processarPayment(env, paymentId, ambienteHint) {
  const resPre = await rpcSupabase(env, 'preapproval_do_pagamento', {
    p_segredo: env.MP_SEGREDO,
    p_payment: String(paymentId),
  });
  const preapprovalId = resPre.ok && resPre.data ? String(resPre.data) : '';
  if (!preapprovalId) return;

  const resAmb = await rpcSupabase(env, 'ambiente_da_assinatura', {
    p_segredo: env.MP_SEGREDO,
    p_preapproval: preapprovalId,
  });
  const amb = (resAmb.ok && resAmb.data) ? String(resAmb.data) : (ambienteHint || 'producao');
  const token = tokenDoAmbiente(env, amb);
  if (!token) return;

  const pay = await mpGet(`/v1/payments/${encodeURIComponent(paymentId)}`, token);
  if (!pay || !pay.status) return;
  const pre = await mpGet(`/preapproval/${encodeURIComponent(preapprovalId)}`, token);

  await rpcSupabase(env, 'registrar_pagamento_mp', {
    p_segredo: env.MP_SEGREDO,
    p_preapproval: preapprovalId,
    p_payment: String(paymentId),
    p_status: String(pay.status),
    p_valor: pay.transaction_amount != null ? Number(pay.transaction_amount) : null,
    p_pago_em: pay.date_approved || pay.date_created || null,
    p_proxima: pre ? dataBrasilia(pre.next_payment_date) : null,
  });
  console.log(JSON.stringify({ mp_sync_pay: paymentId, status: pay.status }));
}

async function sincronizarAssinatura(env, preapprovalId, ambiente) {
  const token = tokenDoAmbiente(env, ambiente);
  if (!token || !preapprovalId) return;
  await processarPreapproval(env, preapprovalId, ambiente);
  const busca = await mpGet(`/authorized_payments/search?preapproval_id=${encodeURIComponent(preapprovalId)}`, token);
  const lista = busca && Array.isArray(busca.results) ? busca.results : [];
  for (const ap of lista.slice(0, 5)) {
    if (ap && ap.id) await processarAuthorizedPayment(env, String(ap.id), ambiente);
  }
}

// POST /api/mp/minha-conferencia — pessoa com assinatura pendente confere a própria assinatura (máx 1x/min).
export async function mpMinhaConferencia(request, env, ctx) {
  if (request.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405, { Allow: 'POST' });
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return json({ erro: 'nao_autorizado' }, 401);
  if (!env.MP_SEGREDO) return json({ erro: 'indisponivel' }, 503);

  const res = await rpcSupabase(env, 'conferir_minha_assinatura', {}, auth);
  if (!res.ok) return json({ erro: 'indisponivel' }, 400);
  const row = Array.isArray(res.data) && res.data.length > 0 ? res.data[0] : null;
  if (!row || !row.preapproval_id) return json({ ok: true, conferida: false }, 200);

  await sincronizarAssinatura(env, row.preapproval_id, row.ambiente);
  if (ctx && ctx.waitUntil) ctx.waitUntil(processarAvisosAdmin(env));
  else await processarAvisosAdmin(env);
  return json({ ok: true, conferida: true }, 200);
}

// POST /api/mp/desistir — desistência em até 7 dias com cancelamento + devolução integral (revisões 82 e 84).
export async function mpDesistir(request, env, ctx) {
  if (request.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405, { Allow: 'POST' });
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return json({ erro: 'nao_autorizado' }, 401);
  if (!env.MP_SEGREDO) {
    console.log('desistir: iniciar erro');
    return json({ erro: 'indisponivel' }, 503);
  }

  const resIni = await rpcSupabase(env, 'iniciar_desistencia', {}, auth);
  if (!resIni.ok) {
    console.log('desistir: iniciar erro');
    const msg = String((resIni.data && resIni.data.message) || '');
    if (msg.indexOf('fora_do_prazo') !== -1) return json({ erro: 'fora_do_prazo' }, 403);
    if (msg.indexOf('em_andamento') !== -1) return json({ erro: 'em_andamento' }, 409);
    return json({ erro: 'indisponivel' }, 400);
  }
  const d = Array.isArray(resIni.data) && resIni.data.length > 0 ? resIni.data[0] : null;
  if (!d || !d.assinatura_id || !d.preapproval_id || !d.payment_id) {
    console.log('desistir: iniciar erro');
    return json({ erro: 'indisponivel' }, 502);
  }
  console.log('desistir: iniciar ok');

  const tokenEnvVar = d.ambiente === 'teste' ? 'MP_ACCESS_TOKEN_TESTE' : 'MP_ACCESS_TOKEN';
  const token = tokenDoAmbiente(env, d.ambiente);
  if (!token) {
    await rpcSupabase(env, 'desistencia_falhou', { p_segredo: env.MP_SEGREDO, p_assinatura: d.assinatura_id });
    return json({ erro: 'indisponivel' }, 503);
  }
  const metaToken = (tok) => {
    const s = String(tok || '');
    const prefixo = s.startsWith('APP_USR-') ? 'APP_USR-' : (s.startsWith('TEST-') ? 'TEST-' : 'outro');
    return { envVar: tokenEnvVar, prefixo, len: s.length };
  };
  const mascararId = (id) => {
    const s = String(id || '');
    return s.length <= 4 ? '***' : `***${s.slice(-4)}`;
  };
  const payIdStr = String(d.payment_id);
  const payIdPareceNumerico = /^\d+$/.test(payIdStr);
  const preIdStr = String(d.preapproval_id);
  const idemKey = `el-desiste-${d.assinatura_id}`;

  // (b) Consulta a assinatura e cancela só se ainda não estiver cancelled
  const preResp = await fetch(`${MP_API}/preapproval/${encodeURIComponent(d.preapproval_id)}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const preAtual = preResp.ok ? await preResp.json().catch(() => null) : null;
  const preStatus = preAtual && preAtual.status ? String(preAtual.status) : '';
  console.log(`desistir: preapproval GET ${preResp.status} ${preStatus || 'sem_status'}`);
  if (!preResp.ok || !preAtual) {
    await rpcSupabase(env, 'desistencia_falhou', { p_segredo: env.MP_SEGREDO, p_assinatura: d.assinatura_id });
    return json({ erro: 'indisponivel' }, 502);
  }
  if (preStatus !== 'cancelled') {
    const cancelResp = await fetch(`${MP_API}/preapproval/${encodeURIComponent(d.preapproval_id)}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'cancelled' }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    console.log(`desistir: preapproval PUT ${cancelResp.status}`);
    if (!cancelResp.ok) {
      await rpcSupabase(env, 'desistencia_falhou', { p_segredo: env.MP_SEGREDO, p_assinatura: d.assinatura_id });
      return json({ erro: 'indisponivel' }, 502);
    }
  } else {
    console.log('desistir: preapproval PUT pulado');
  }

  // (b2) Confere o pagamento antes de pedir devolução (DIAGNÓSTICO TEMPORÁRIO)
  const payResp = await fetch(`${MP_API}/v1/payments/${encodeURIComponent(payIdStr)}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const payAtual = payResp.ok ? await payResp.json().catch(() => null) : null;
  const payStatus = payAtual && payAtual.status ? String(payAtual.status) : '';
  console.log(JSON.stringify({
    diag: 'desistir_pagamento_GET',
    status: payResp.status,
    payStatus: payStatus || 'sem_status',
    paymentId: mascararId(payIdStr),
    paymentIdLen: payIdStr.length,
    paymentIdSomenteDigitos: payIdPareceNumerico,
    igualPreapprovalId: payIdStr === preIdStr,
    tokenMeta: metaToken(token),
  }));
  console.log(`desistir: pagamento GET ${payResp.status} ${payStatus || 'sem_status'}`);
  if (!payResp.ok || !payAtual) {
    await rpcSupabase(env, 'desistencia_falhou', { p_segredo: env.MP_SEGREDO, p_assinatura: d.assinatura_id });
    return json({ erro: 'indisponivel' }, 502);
  }

  // (c) Pede devolução integral se ainda não estiver refunded (DIAGNÓSTICO TEMPORÁRIO)
  if (payStatus !== 'refunded') {
    if (payStatus !== 'approved') {
      await rpcSupabase(env, 'desistencia_falhou', { p_segredo: env.MP_SEGREDO, p_assinatura: d.assinatura_id });
      return json({ erro: 'indisponivel' }, 502);
    }
    const refundPath = `/v1/payments/${encodeURIComponent(payIdStr)}/refunds`;
    console.log(JSON.stringify({
      diag: 'desistir_refund_POST_alvo',
      urlAlvo: `/v1/payments/${mascararId(payIdStr)}/refunds`,
      paymentId: mascararId(payIdStr),
      paymentIdLen: payIdStr.length,
      paymentIdSomenteDigitos: payIdPareceNumerico,
      preapprovalId: mascararId(preIdStr),
      igualPreapprovalId: payIdStr === preIdStr,
      temIdempotencyKey: Boolean(idemKey),
      tokenMeta: metaToken(token),
    }));
    const refResp = await fetch(`${MP_API}${refundPath}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': idemKey,
      },
      body: '{}',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const refRawText = await refResp.text().catch(() => '');
    let refBody = null;
    try { refBody = refRawText ? JSON.parse(refRawText) : null; } catch (_) { refBody = null; }
    const errCode = refBody && refBody.error ? String(refBody.error) : '';
    const causeCodes = refBody && Array.isArray(refBody.cause)
      ? refBody.cause.map((c) => String((c && c.code) || '')).filter(Boolean).join(',')
      : '';
    console.log(`desistir: refund POST ${refResp.status} ${errCode || '-'} ${causeCodes || '-'}`);

    if (!refResp.ok) {
      const payloadErro = refBody && typeof refBody === 'object'
        ? {
            message: refBody.message ?? null,
            error: refBody.error ?? null,
            code: refBody.code ?? null,
            cause: refBody.cause ?? null,
          }
        : { raw: refRawText.slice(0, 500) };
      console.log(JSON.stringify({
        diag: 'desistir_refund_POST_erro',
        status: refResp.status,
        statusText: refResp.statusText || '',
        paymentId: mascararId(payIdStr),
        tokenEnvVar,
        tokenMeta: metaToken(token),
        temIdempotencyKey: Boolean(idemKey),
        erroMp: payloadErro,
      }));
    }

    const jaDevolvido = (refResp.status === 400 || refResp.status === 409) && (
      /already_refunded/i.test(errCode) ||
      /already_refunded/i.test(causeCodes) ||
      /\b(2033|2034)\b/.test(causeCodes)
    );
    if (!(refResp.status === 200 || refResp.status === 201 || jaDevolvido)) {
      await rpcSupabase(env, 'desistencia_falhou', { p_segredo: env.MP_SEGREDO, p_assinatura: d.assinatura_id });
      if (d.ambiente === 'teste') {
        return json({
          erro: 'indisponivel',
          diag_status_mp: refResp.status,
          diag_erro_mp: refBody && typeof refBody === 'object'
            ? {
                message: refBody.message ?? null,
                error: refBody.error ?? null,
                code: refBody.code ?? null,
                cause: refBody.cause ?? null,
              }
            : null,
        }, refResp.status >= 400 && refResp.status < 600 ? refResp.status : 502);
      }
      return json({ erro: 'indisponivel' }, 502);
    }
  }

  // (d) Conclui no banco (selo sai, fundador sai, status 'devolvida')
  const resConc = await rpcSupabase(env, 'concluir_desistencia', { p_segredo: env.MP_SEGREDO, p_assinatura: d.assinatura_id });
  console.log(`desistir: concluir ${resConc.ok ? 'ok' : 'erro'}`);
  if (!resConc.ok) {
    return json({ erro: 'indisponivel' }, 502);
  }
  if (ctx && ctx.waitUntil) ctx.waitUntil(processarAvisosAdmin(env));
  else await processarAvisosAdmin(env);

  return json({ ok: true }, 200);
}

// POST /api/mp/notificacao — Webhook oficial do Mercado Pago (revisão 82: fallback seguro se x-signature falhar).
export async function mpNotificacao(request, env, ctx) {
  if (request.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405, { Allow: 'POST' });

  const xSig = request.headers.get('x-signature') || '';
  const xReqId = request.headers.get('x-request-id') || '';
  const reqUrl = new URL(request.url);
  const dataIdRaw = reqUrl.searchParams.get('data.id') || reqUrl.searchParams.get('id') || '';
  const dataIdLower = dataIdRaw.toLowerCase();
  const body = await request.json().catch(() => ({}));
  const tipo = String((body && body.type) || reqUrl.searchParams.get('type') || reqUrl.searchParams.get('topic') || '');

  const dispararFallback = (motivo) => {
    console.log(JSON.stringify({ aviso_mp_recusado: motivo, type: tipo }));
    if (env.MP_SEGREDO) {
      const trabFallback = conferirPendentesMp(env, 'aviso');
      if (ctx && ctx.waitUntil) ctx.waitUntil(trabFallback);
    }
    return json({ erro: 'assinatura_invalida' }, 401);
  };

  let ts = '';
  let v1 = '';
  xSig.split(',').forEach((p) => {
    const [k, v] = p.trim().split('=');
    if (k === 'ts') ts = v || '';
    if (k === 'v1') v1 = v || '';
  });
  if (!ts || !v1 || !dataIdLower || !xReqId) {
    return dispararFallback('sem cabeçalho');
  }

  // Rejeita timestamps com mais de 10 minutos (em segundos)
  const tsNum = Number(ts);
  const tsSeg = tsNum > 1e12 ? Math.floor(tsNum / 1000) : tsNum;
  const agoraSeg = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(tsSeg) || Math.abs(agoraSeg - tsSeg) > 600) {
    return dispararFallback('ts');
  }

  const manifest = `id:${dataIdLower};request-id:${xReqId};ts:${ts};`;
  let ambiente = '';
  if (env.MP_WEBHOOK_SEGREDO && await verificarAssinaturaWebhook(manifest, v1, env.MP_WEBHOOK_SEGREDO)) {
    ambiente = 'producao';
  } else if (env.MP_WEBHOOK_SEGREDO_TESTE && await verificarAssinaturaWebhook(manifest, v1, env.MP_WEBHOOK_SEGREDO_TESTE)) {
    ambiente = 'teste';
  } else {
    return dispararFallback('assinatura');
  }

  const idEvento = String((body && body.data && body.data.id) || dataIdRaw || '');

  const trabalho = (async () => {
    try {
      if (tipo === 'subscription_preapproval' && idEvento) {
        await processarPreapproval(env, idEvento, ambiente);
      } else if (tipo === 'subscription_authorized_payment' && idEvento) {
        await processarAuthorizedPayment(env, idEvento, ambiente);
      } else if (tipo === 'payment' && idEvento) {
        await processarPayment(env, idEvento, ambiente);
      }
      await processarAvisosAdmin(env);
    } catch (e) {
      console.error(JSON.stringify({ mp_webhook_erro: tipo, msg: e && e.message }));
    }
  })();

  if (ctx && ctx.waitUntil) ctx.waitUntil(trabalho);
  else await trabalho;

  return json({ ok: true }, 200);
}

// POST /api/mp/conferir — admin confere a assinatura de um inscrito direto no Mercado Pago (revisão 80).
export async function mpConferir(request, env, ctx) {
  if (request.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405, { Allow: 'POST' });
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return json({ erro: 'nao_autorizado' }, 401);
  if (!env.MP_SEGREDO) return json({ erro: 'indisponivel' }, 503);

  const body = await request.json().catch(() => ({}));
  const membroId = String((body && body.membro_id) || '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(membroId)) {
    return json({ erro: 'invalido' }, 400);
  }

  // Só admin passa aqui (o banco valida e_admin()).
  const resPre = await rpcSupabase(env, 'preapproval_do_membro', { p_membro_id: membroId }, auth);
  if (!resPre.ok) {
    return json({ erro: 'nao_autorizado' }, resPre.status === 401 || resPre.status === 403 ? 403 : 400);
  }
  const row = Array.isArray(resPre.data) && resPre.data.length > 0 ? resPre.data[0] : null;
  if (!row || !row.preapproval_id) return json({ erro: 'nao_encontrada' }, 404);

  await sincronizarAssinatura(env, row.preapproval_id, row.ambiente);
  if (ctx && ctx.waitUntil) ctx.waitUntil(processarAvisosAdmin(env));
  else await processarAvisosAdmin(env);

  return json({ ok: true }, 200);
}

// Cron "*/5 * * * *" e fallback de webhook: confere até 6 pendentes das últimas 48h e SEMPRE processa a fila de avisos admin (revisão 83).
export async function conferirPendentesMp(env, origem = 'cron') {
  if (env.MP_SEGREDO) {
    const res = await rpcSupabase(env, 'pendentes_para_conferir', { p_segredo: env.MP_SEGREDO, p_origem: origem });
    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      for (const row of res.data) {
        try {
          await sincronizarAssinatura(env, row.preapproval_id, row.ambiente);
        } catch (e) {
          console.error(JSON.stringify({ mp_pendente_erro: row.preapproval_id, msg: e && e.message }));
        }
      }
    }
  }
  await processarAvisosAdmin(env);
}

// Cron diário ("0 11 * * *"): confere assinaturas pendentes/ativas/pausadas/recusadas
export async function conferirAssinaturasMp(env) {
  if (!env.MP_SEGREDO) return;
  const res = await rpcSupabase(env, 'assinaturas_para_conferir', { p_segredo: env.MP_SEGREDO });
  if (res.ok && Array.isArray(res.data)) {
    for (const row of res.data) {
      try {
        await sincronizarAssinatura(env, row.preapproval_id, row.ambiente);
      } catch (e) {
        console.error(JSON.stringify({ mp_cron_erro: row.preapproval_id, msg: e && e.message }));
      }
    }
  }
  await processarAvisosAdmin(env);
}
