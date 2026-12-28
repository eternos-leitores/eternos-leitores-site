(function () {
  'use strict';

  var EL = window.EL = window.EL || {};
  var CHAVE_IOS_DISPENSA = 'el_pwa_ios_fechado_em';
  var TRINTA_DIAS_MS = 30 * 24 * 60 * 60 * 1000;

  var eventoPrompt = null;
  var modalIos = null;

  function ehAdmin() {
    var p = window.location.pathname || '';
    return p === '/admin' || p.indexOf('/admin/') === 0;
  }

  function jaInstalado() {
    try {
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
    } catch (_) {}
    return window.navigator.standalone === true;
  }

  function ehIOS() {
    var ua = window.navigator.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua)) return true;
    if (/Macintosh/i.test(ua) && window.navigator.maxTouchPoints > 1) return true;
    return false;
  }

  function podeMostrarBotao() {
    if (ehAdmin()) return false;
    if (jaInstalado()) return false;
    return Boolean(eventoPrompt || ehIOS());
  }

  function atualizarBotoes() {
    var mostrar = podeMostrarBotao();
    var els = document.querySelectorAll('[data-el-instalar]');
    for (var i = 0; i < els.length; i++) {
      els[i].hidden = !mostrar;
    }
    var cartoes = document.querySelectorAll('[data-el-instalar-cartao]');
    for (var j = 0; j < cartoes.length; j++) {
      cartoes[j].hidden = !mostrar;
    }
  }

  function criarModalIOS() {
    if (modalIos) return modalIos;
    var overlay = document.createElement('div');
    overlay.id = 'el-modal-ios';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'el-modal-ios-titulo');
    overlay.className = 'fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-page-margin';
    overlay.hidden = true;

    overlay.innerHTML =
      '<div class="w-full max-w-md bg-light-surface-container-lowest rounded-xl border border-light-outline-variant shadow-lg p-gutter-lg flex flex-col gap-gutter-md">' +
        '<div class="flex items-start justify-between gap-gutter-sm">' +
          '<h2 id="el-modal-ios-titulo" class="font-headline text-headline-md text-light-primary">Instalar no iPhone ou iPad</h2>' +
          '<button type="button" data-el-ios-fechar aria-label="Fechar" class="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full text-light-on-surface-variant hover:bg-light-surface-container">' +
            '<svg class="el-icone text-[22px]" aria-hidden="true"><use href="/img/icones.svg#close"></use></svg>' +
          '</button>' +
        '</div>' +
        '<ol class="flex flex-col gap-gutter-sm font-body text-body-md text-light-on-surface">' +
          '<li class="flex items-start gap-gutter-sm">' +
            '<span class="shrink-0 w-7 h-7 rounded-full bg-light-secondary-container text-light-on-secondary-container font-mono text-mono-sm inline-flex items-center justify-center">1</span>' +
            '<span>Toque em <strong>Compartilhar</strong> (o quadrado com a seta para cima), na barra do Safari.</span>' +
          '</li>' +
          '<li class="flex items-start gap-gutter-sm">' +
            '<span class="shrink-0 w-7 h-7 rounded-full bg-light-secondary-container text-light-on-secondary-container font-mono text-mono-sm inline-flex items-center justify-center">2</span>' +
            '<span>Role e toque em <strong>Adicionar à Tela de Início</strong>.</span>' +
          '</li>' +
          '<li class="flex items-start gap-gutter-sm">' +
            '<span class="shrink-0 w-7 h-7 rounded-full bg-light-secondary-container text-light-on-secondary-container font-mono text-mono-sm inline-flex items-center justify-center">3</span>' +
            '<span>Toque em <strong>Adicionar</strong>.</span>' +
          '</li>' +
        '</ol>' +
        '<p class="font-body text-body-sm text-light-on-surface-variant">' +
          'Funciona no Safari, no Chrome e no Edge do iPhone pelo mesmo menu Compartilhar.' +
        '</p>' +
        '<button type="button" data-el-ios-fechar class="w-full min-h-[48px] rounded-full bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors">' +
          'Entendi' +
        '</button>' +
      '</div>';

    overlay.addEventListener('click', function (ev) {
      if (ev.target === overlay || ev.target.closest('[data-el-ios-fechar]')) {
        fecharModalIOS();
      }
    });

    document.body.appendChild(overlay);
    modalIos = overlay;
    return modalIos;
  }

  function abrirModalIOS() {
    var m = criarModalIOS();
    m.hidden = false;
  }

  function fecharModalIOS() {
    if (modalIos) modalIos.hidden = true;
    try {
      window.localStorage.setItem(CHAVE_IOS_DISPENSA, String(Date.now()));
    } catch (_) {}
  }

  function iosDispensadoRecentemente() {
    try {
      var ts = Number(window.localStorage.getItem(CHAVE_IOS_DISPENSA) || 0);
      return ts > 0 && (Date.now() - ts) < TRINTA_DIAS_MS;
    } catch (_) {
      return false;
    }
  }

  function acionarInstalacao() {
    if (eventoPrompt) {
      var ev = eventoPrompt;
      eventoPrompt = null;
      ev.prompt();
      ev.userChoice.then(function () {
        atualizarBotoes();
      }).catch(function () {
        atualizarBotoes();
      });
      return;
    }
    if (ehIOS()) {
      abrirModalIOS();
    }
  }

  function registrarServiceWorker() {
    if ('serviceWorker' in window.navigator) {
      window.navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {});
    }
  }

  window.addEventListener('beforeinstallprompt', function (ev) {
    ev.preventDefault();
    eventoPrompt = ev;
    atualizarBotoes();
  });

  window.addEventListener('appinstalled', function () {
    eventoPrompt = null;
    atualizarBotoes();
  });

  document.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-el-instalar]') : null;
    if (!btn) return;
    ev.preventDefault();
    acionarInstalacao();
  });

  window.addEventListener('load', function () {
    registrarServiceWorker();
    atualizarBotoes();
  });

  document.addEventListener('DOMContentLoaded', function () {
    atualizarBotoes();
  });

  EL.instalar = {
    atualizar: atualizarBotoes,
    acionar: acionarInstalacao,
    iosDispensadoRecentemente: iosDispensadoRecentemente
  };
})();
