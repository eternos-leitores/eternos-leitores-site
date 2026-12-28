(function () {
  'use strict';

  var EL = window.EL = window.EL || {};
  var cfg = window.EL_CONFIG || {};

  function urlConfigurada(url) {
    if (typeof url !== 'string') return false;
    if (url.indexOf('<') !== -1 || url.indexOf('>') !== -1) return false;
    return /^https?:\/\/[^/]+/.test(url);
  }

  function chaveConfigurada(chave) {
    if (typeof chave !== 'string') return false;
    if (chave.indexOf('<') !== -1 || chave.indexOf('>') !== -1) return false;
    return chave.trim().length > 10;
  }

  EL.configurado = Boolean(
    urlConfigurada(cfg.SUPABASE_URL) &&
    chaveConfigurada(cfg.SUPABASE_CHAVE_PUBLICA) &&
    window.supabase &&
    typeof window.supabase.createClient === 'function'
  );

  if (EL.configurado) {
    EL.supabase = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_CHAVE_PUBLICA, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
  } else {
    EL.supabase = null;
  }

  EL.traduzirErro = function (erro) {
    if (!erro) return 'Ocorreu um erro inesperado. Tente novamente.';
    var msg = typeof erro === 'string' ? erro : (erro.message || erro.error_description || '');
    var lower = msg.toLowerCase();

    if (
      lower.indexOf('membros_email_key') !== -1 ||
      lower.indexOf('duplicate key') !== -1 ||
      lower.indexOf('already registered') !== -1 ||
      lower.indexOf('already exists') !== -1
    ) {
      return 'Esse e-mail já entrou pelo outro jeito; use o mesmo de antes.';
    }
    if (lower.indexOf('token has expired') !== -1 || lower.indexOf('otp') !== -1 && lower.indexOf('invalid') !== -1) {
      return 'Código inválido ou expirado. Confira os 6 dígitos ou peça um novo código.';
    }
    if (lower.indexOf('rate limit') !== -1 || lower.indexOf('too many requests') !== -1) {
      return 'Muitas tentativas seguidas. Aguarde alguns minutos antes de tentar de novo.';
    }
    if (lower.indexOf('network') !== -1 || lower.indexOf('failed to fetch') !== -1) {
      return 'Não foi possível conectar ao servidor. Verifique sua internet e tente novamente.';
    }
    if (msg) return msg;
    return 'Ocorreu um erro inesperado. Tente novamente.';
  };
})();
