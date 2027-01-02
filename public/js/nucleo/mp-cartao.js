(function () {
  'use strict';

  var EL = window.EL = window.EL || {};
  var SDK_URL = 'https://sdk.mercadopago.com/js/v2';
  var promessaSdk = null;

  function carregarSdk() {
    if (window.MercadoPago) return Promise.resolve(window.MercadoPago);
    if (promessaSdk) return promessaSdk;
    promessaSdk = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = SDK_URL;
      s.async = true;
      s.onload = function () {
        if (window.MercadoPago) resolve(window.MercadoPago);
        else reject(new Error('MercadoPago indisponivel'));
      };
      s.onerror = function () {
        promessaSdk = null;
        reject(new Error('Falha ao carregar SDK do Mercado Pago'));
      };
      document.head.appendChild(s);
    });
    return promessaSdk;
  }

  function formatarReais(valor) {
    var n = Number(valor);
    if (!Number.isFinite(n)) return 'R$ 0,00';
    return 'R$ ' + n.toFixed(2).replace('.', ',');
  }

  function montarBrick(opcoes) {
    var containerId = opcoes.containerId;
    var publicKey = String(opcoes.publicKey || '').trim();
    var valor = Number(opcoes.valor);
    var textoBotao = String(opcoes.textoBotao || 'Assinar');
    var aoEnviar = opcoes.aoEnviar || function () {};
    var aoErro = opcoes.aoErro || function () {};

    var el = document.getElementById(containerId);
    if (el) el.innerHTML = '';

    return carregarSdk().then(function (MercadoPagoCtor) {
      var mp = new MercadoPagoCtor(publicKey, { locale: 'pt-BR' });
      var bricksBuilder = mp.bricks();
      var initialization = { amount: valor };
      var emailPagador = String(opcoes.email || '').trim();
      if (emailPagador) {
        initialization.payer = { email: emailPagador };
      }
      return bricksBuilder.create('cardPayment', containerId, {
        initialization: initialization,
        customization: {
          visual: {
            hideFormTitle: true,
            texts: {
              formSubmit: textoBotao
            }
          },
          paymentMethods: {
            maxInstallments: 1,
            minInstallments: 1
          }
        },
        callbacks: {
          onReady: function () {
            if (typeof opcoes.aoPronto === 'function') opcoes.aoPronto();
          },
          onSubmit: function (formData) {
            var token = (formData && formData.token) ? String(formData.token) : '';
            if (!token) {
              aoErro('cartao');
              return Promise.resolve();
            }
            return Promise.resolve(aoEnviar(token));
          },
          onError: function () {
            aoErro('indisponivel');
          }
        }
      });
    });
  }

  function lerDeviceId() {
    var d = typeof window.deviceId === 'string' ? window.deviceId.trim() : '';
    if (d.length >= 8 && d.length <= 200 && /^[A-Za-z0-9\-_:.]+$/.test(d)) {
      return d;
    }
    return '';
  }

  EL.mpCartao = {
    carregarSdk: carregarSdk,
    formatarReais: formatarReais,
    lerDeviceId: lerDeviceId,
    montarBrick: montarBrick
  };
})();
