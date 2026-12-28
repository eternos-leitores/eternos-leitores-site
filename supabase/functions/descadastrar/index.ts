// Edge Function desligada na v1.0.0 (PENDENTE D7): descadastro de avisos por e-mail sem login.
// Segredos necessarios quando ligar: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, AVISO_SEGREDO.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

function json(dados: unknown, status = 200) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'content-type'
    }
  });
}

async function assinarHmac(valor: string, segredo: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(valor));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function igualConstante(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return json({ ok: true }, 200);
  if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const segredo = Deno.env.get('AVISO_SEGREDO') ?? '';
  const admin = createClient(supabaseUrl, serviceKey);

  const { data: mod } = await admin.from('modulos').select('ligado').eq('chave', 'aviso_email').maybeSingle();
  if (!mod?.ligado) {
    return json({ erro: 'Módulo de aviso por e-mail está desligado.' }, 403);
  }

  const body = await req.json().catch(() => ({}));
  const membroId = String(body.m ?? '').trim();
  const token = String(body.t ?? '').trim().toLowerCase();
  if (!membroId || !token) return json({ erro: 'Parâmetros inválidos.' }, 400);

  const esperado = await assinarHmac(membroId, segredo);
  if (!igualConstante(token, esperado)) {
    return json({ erro: 'Assinatura inválida.' }, 403);
  }

  const { data: cfg } = await admin.from('config').select('valor').eq('chave', 'versao_consentimento').maybeSingle();
  const versao = cfg?.valor ?? '1';

  const { error } = await admin.from('consentimentos').insert({
    membro_id: membroId,
    tipo: 'avisos_email',
    aceito: false,
    versao_texto: versao
  });
  if (error) return json({ erro: 'Não foi possível registrar o descadastro.' }, 500);

  return json({ ok: true }, 200);
});
