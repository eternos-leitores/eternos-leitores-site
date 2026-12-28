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

  // Corrige x-model no build @alpinejs/csp v3.14.8, cuja avaliacao interna de
  // atribuicao ("campo = __placeholder") nao e aceita pelo avaliador dot-path.
  function lerCaminho(alvo, partes) {
    var atual = alvo;
    for (var i = 0; i < partes.length; i++) {
      if (atual === null || atual === undefined) return undefined;
      atual = atual[partes[i]];
    }
    return atual;
  }

  function gravarCaminho(alvo, partes, valor) {
    if (!alvo || partes.length === 0) return;
    var atual = alvo;
    for (var i = 0; i < partes.length - 1; i++) {
      if (atual[partes[i]] === null || atual[partes[i]] === undefined || typeof atual[partes[i]] !== 'object') {
        atual[partes[i]] = {};
      }
      atual = atual[partes[i]];
    }
    atual[partes[partes.length - 1]] = valor;
  }

  document.addEventListener('alpine:init', function () {
    if (!window.Alpine || typeof window.Alpine.directive !== 'function') return;

    window.Alpine.directive('model', function (el, info, util) {
      var expressao = String(info.expression || '').trim();
      if (!/^[A-Za-z_$][A-Za-z0-9_$]*(\.[A-Za-z_$][A-Za-z0-9_$]*)*$/.test(expressao)) {
        return;
      }
      var partes = expressao.split('.');
      var tag = el.tagName.toLowerCase();
      var tipo = (el.getAttribute('type') || '').toLowerCase();
      var ehCheckbox = tag === 'input' && tipo === 'checkbox';
      var ehRadio = tag === 'input' && tipo === 'radio';
      var ehSelect = tag === 'select';
      var modificadores = info.modifiers || [];
      var evento = (ehSelect || ehCheckbox || ehRadio || modificadores.indexOf('lazy') !== -1) ? 'change' : 'input';

      var obterDados = function () {
        return window.Alpine.$data(el);
      };

      var aplicarDoDom = function () {
        var dados = obterDados();
        var valor;
        if (ehCheckbox) {
          valor = Boolean(el.checked);
        } else if (ehRadio) {
          if (!el.checked) return;
          valor = el.value;
        } else {
          valor = el.value;
          if (modificadores.indexOf('trim') !== -1 && typeof valor === 'string') {
            valor = valor.trim();
          }
        }
        gravarCaminho(dados, partes, valor);
      };

      var aplicarParaDom = function () {
        var dados = obterDados();
        var valor = lerCaminho(dados, partes);
        if (ehCheckbox) {
          var marcado = Boolean(valor);
          if (el.checked !== marcado) el.checked = marcado;
        } else if (ehRadio) {
          var mesmo = valor !== undefined && valor !== null && String(valor) === String(el.value);
          if (el.checked !== mesmo) el.checked = mesmo;
        } else {
          var texto = (valor === undefined || valor === null) ? '' : String(valor);
          if (el.value !== texto) el.value = texto;
        }
      };

      el.addEventListener(evento, aplicarDoDom);
      if (evento !== 'change') {
        el.addEventListener('change', aplicarDoDom);
      }

      util.effect(aplicarParaDom);

      util.cleanup(function () {
        el.removeEventListener(evento, aplicarDoDom);
        if (evento !== 'change') {
          el.removeEventListener('change', aplicarDoDom);
        }
      });
    });
  });
})();
