(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  document.addEventListener('DOMContentLoaded', function () {
    if (!EL.supabase || !EL.sessao || !EL.mpCartao) return;

    Promise.all([
      EL.modulos.carregar(),
      EL.sessao.inicializar()
    ]).then(function () {
      var est = EL.sessao.estado;
      if (!est.logado || !est.usuario) {
        window.location.replace('/entrar.html?depois=assinar');
        return;
      }

      var card = document.getElementById('assinar-card');
      var elEspera = document.getElementById('assinar-espera');
      var elEsgotadas = document.getElementById('assinar-vagas-esgotadas');
      var elCheckout = document.getElementById('assinar-checkout');
      var elAvisoLote2 = document.getElementById('assinar-aviso-lote2');
      var elErro = document.getElementById('assinar-erro');
      var elErroGeral = document.getElementById('assinar-erro-geral');

      var enviando = false;
      var brickController = null;
      var reservaAtual = null;
      var tokenSessao = '';

      if (card) card.hidden = false;

      function mostrarErro(msg) {
        if (elErro) {
          elErro.textContent = msg;
          elErro.hidden = !msg;
        }
      }

      function mostrarErroGeral(msg) {
        if (elErroGeral) {
          elErroGeral.textContent = msg;
          elErroGeral.hidden = !msg;
        }
      }

      function desmontarBrick() {
        if (brickController && typeof brickController.unmount === 'function') {
          try { brickController.unmount(); } catch (_) {}
        }
        brickController = null;
      }

      function montarFormulario(reserva) {
        reservaAtual = reserva;
        if (elAvisoLote2) elAvisoLote2.hidden = Number(reserva.lote) !== 2;
        if (elCheckout) elCheckout.hidden = false;

        var textoBotao = 'Assinar por ' + EL.mpCartao.formatarReais(reserva.valor) + ' por mês';
        desmontarBrick();

        EL.mpCartao.montarBrick({
          containerId: 'assinar-mp-brick',
          publicKey: reserva.public_key,
          valor: reserva.valor,
          email: reserva.email || '',
          textoBotao: textoBotao,
          aoEnviar: function (cardTokenId) {
            if (enviando) return Promise.resolve();
            enviando = true;
            mostrarErro('');
            var corpoAssinar = {
              assinatura_id: reserva.assinatura_id,
              card_token_id: cardTokenId
            };
            var devId = EL.mpCartao.lerDeviceId ? EL.mpCartao.lerDeviceId() : '';
            if (devId) corpoAssinar.device_id = devId;
            return fetch('/api/mp/assinar', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: tokenSessao ? ('Bearer ' + tokenSessao) : ''
              },
              body: JSON.stringify(corpoAssinar)
            }).then(function (r) {
              return r.json().catch(function () { return {}; }).then(function (d) {
                return { ok: r.ok, data: d };
              });
            }).then(function (res) {
              enviando = false;
              if (res.ok && res.data && res.data.ok) {
                window.location.assign('/assinatura-obrigado');
                return;
              }
              var codigo = (res.data && res.data.erro) || '';
              if (codigo === 'em_andamento') {
                return;
              }
              if (codigo === 'reserva_vencida') {
                mostrarErro('Não deu para abrir o pagamento agora. Tente de novo em instantes.');
                reservarEAbrir();
                return;
              }
              if (codigo === 'cartao') {
                mostrarErro('O cartão não foi aprovado. Confira os dados ou use outro cartão.');
                montarFormulario(reservaAtual);
                return;
              }
              mostrarErro('Não deu para abrir o pagamento agora. Tente de novo em instantes.');
              montarFormulario(reservaAtual);
            }).catch(function () {
              enviando = false;
              mostrarErro('Não deu para abrir o pagamento agora. Tente de novo em instantes.');
              montarFormulario(reservaAtual);
            });
          },
          aoErro: function (tipo) {
            if (tipo === 'cartao') {
              mostrarErro('O cartão não foi aprovado. Confira os dados ou use outro cartão.');
            } else {
              mostrarErro('Não deu para abrir o pagamento agora. Tente de novo em instantes.');
            }
          }
        }).then(function (ctrl) {
          brickController = ctrl;
        }).catch(function () {
          mostrarErro('Não deu para abrir o pagamento agora. Tente de novo em instantes.');
        });
      }

      function reservarEAbrir() {
        return fetch('/api/mp/reservar', {
          method: 'POST',
          headers: tokenSessao ? { Authorization: 'Bearer ' + tokenSessao } : {}
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) {
            return { ok: r.ok, data: d };
          });
        }).then(function (res) {
          if (res.ok && res.data && res.data.assinatura_id && res.data.public_key) {
            mostrarErroGeral('');
            montarFormulario(res.data);
            return;
          }
          var codigo = (res.data && res.data.erro) || '';
          if (elCheckout) elCheckout.hidden = true;
          if (codigo === 'assinaturas_fechadas') {
            if (elEspera) elEspera.hidden = false;
            return;
          }
          if (codigo === 'ja_assina') {
            window.location.replace('/perfil.html');
            return;
          }
          if (codigo === 'esgotado') {
            if (elEsgotadas) elEsgotadas.hidden = false;
            return;
          }
          mostrarErroGeral('Não deu para abrir o pagamento agora. Tente de novo em instantes.');
        }).catch(function () {
          if (elCheckout) elCheckout.hidden = true;
          mostrarErroGeral('Não deu para abrir o pagamento agora. Tente de novo em instantes.');
        });
      }

      EL.supabase.auth.getSession().then(function (sessRes) {
        tokenSessao = (sessRes && sessRes.data && sessRes.data.session && sessRes.data.session.access_token) || '';
        return fetch('/api/mp/disponivel', {
          headers: tokenSessao ? { Authorization: 'Bearer ' + tokenSessao } : {}
        })
          .then(function (r) { return r.ok ? r.json() : { api: false }; })
          .catch(function () { return { api: false }; })
          .then(function (disp) {
            if (!disp || disp.api !== true) {
              if (elEspera) elEspera.hidden = false;
              return;
            }
            return reservarEAbrir();
          });
      }).catch(function () {
        if (elEspera) elEspera.hidden = false;
      });
    }).catch(function () {
      window.location.replace('/entrar.html?depois=assinar');
    });
  });
})();
