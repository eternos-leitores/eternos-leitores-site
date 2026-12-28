// Edge Function desligada na v1.0.0 (PENDENTE D7): envio de aviso de post novo por e-mail.
// Segredos necessarios quando ligar: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, BREVO_API_KEY,
// REMETENTE_EMAIL, REMETENTE_NOME, SITE_URL, AVISO_SEGREDO.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

function json(dados: unknown, status = 200) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization, content-type'
    }
  });
}

async function assinarHmac(valor: string, segredo: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(valor));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return json({ ok: true }, 200);
  if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const brevoKey = Deno.env.get('BREVO_API_KEY') ?? '';
  const remetenteEmail = Deno.env.get('REMETENTE_EMAIL') ?? '';
  const remetenteNome = Deno.env.get('REMETENTE_NOME') ?? 'Eternos Leitores';
  const siteUrl = (Deno.env.get('SITE_URL') ?? 'https://eternos-leitores.clube-eternosleitores.workers.dev').replace(/\/$/, '');
  const segredo = Deno.env.get('AVISO_SEGREDO') ?? '';

  const admin = createClient(supabaseUrl, serviceKey);

  const { data: mod } = await admin.from('modulos').select('ligado').eq('chave', 'aviso_email').maybeSingle();
  if (!mod?.ligado) {
    return json({ erro: 'Módulo de aviso por e-mail está desligado.' }, 403);
  }

  const auth = req.headers.get('Authorization') ?? '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (!token) return json({ erro: 'Sessão ausente.' }, 401);

  const { data: userData } = await admin.auth.getUser(token);
  const uid = userData?.user?.id;
  if (!uid) return json({ erro: 'Sessão inválida.' }, 401);

  const { data: membroAdmin } = await admin.from('membros').select('papel').eq('id', uid).maybeSingle();
  if (membroAdmin?.papel !== 'admin') return json({ erro: 'Acesso restrito à administração.' }, 403);

  const body = await req.json().catch(() => ({}));
  const postId = Number(body.post_id);
  if (!postId) return json({ erro: 'post_id inválido.' }, 400);

  const { data: post } = await admin
    .from('posts')
    .select('id, slug, titulo, resumo, visibilidade, publicado, publicado_em')
    .eq('id', postId)
    .maybeSingle();

  if (!post || !post.publicado || !post.publicado_em || new Date(post.publicado_em) > new Date()) {
    return json({ erro: 'O post precisa estar publicado e no ar.' }, 400);
  }
  if (post.visibilidade === 'extras') {
    return json({ erro: 'Posts exclusivos de extras não geram aviso por e-mail.' }, 400);
  }

  const { error: errTrava } = await admin
    .from('avisos_envios')
    .insert({ post_id: post.id, solicitado_por: uid });
  if (errTrava) {
    return json({ erro: 'Este post já teve aviso enviado.' }, 409);
  }

  const { data: inscritos } = await admin
    .from('consentimento_atual')
    .select('membro_id, aceito, membros!inner(email, nome)')
    .eq('tipo', 'avisos_email')
    .eq('aceito', true);

  let enviados = 0;
  let falhas = 0;

  for (const item of inscritos ?? []) {
    const m = (item as unknown as { membro_id: string; membros: { email: string; nome: string | null } });
    const hmac = await assinarHmac(m.membro_id, segredo);
    const linkPost = `${siteUrl}/post.html?p=${encodeURIComponent(post.slug)}`;
    const linkSair = `${siteUrl}/descadastrar.html?m=${encodeURIComponent(m.membro_id)}&t=${hmac}`;

    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': brevoKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: { name: remetenteNome, email: remetenteEmail },
        to: [{ email: m.membros.email, name: m.membros.nome ?? undefined }],
        subject: `Novidade no Eternos Leitores: ${post.titulo}`,
        htmlContent: `<p><strong>${post.titulo}</strong></p><p>${post.resumo ?? ''}</p><p><a href="${linkPost}">Ler no site</a></p><p style="font-size:12px;color:#666"><a href="${linkSair}">Não quero mais receber estes avisos</a></p>`
      })
    });
    if (resp.ok) enviados += 1;
    else falhas += 1;
  }

  await admin
    .from('avisos_envios')
    .update({ enviados, falhas, concluido_em: new Date().toISOString() })
    .eq('post_id', post.id);

  return json({ enviados, falhas }, 200);
});
