export default {
  async scheduled(_event, env, _ctx) {
    if (!env.SUPABASE_URL || env.SUPABASE_URL.includes('<ref>')) {
      return;
    }
    const url = `${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/modulos?select=chave&limit=1`;
    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        apikey: env.SUPABASE_CHAVE_PUBLICA,
        Authorization: `Bearer ${env.SUPABASE_CHAVE_PUBLICA}`
      }
    });
    if (!resp.ok) {
      throw new Error(`Keepalive falhou: ${resp.status}`);
    }
  }
};
