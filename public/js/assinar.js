(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  document.addEventListener('DOMContentLoaded', function () {
    if (!EL.supabase || !EL.sessao) return;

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
      var blocoAntigo = document.getElementById('assinar-antigo');
      var texto = document.getElementById('assinar-texto');
      var btnPagar = document.getElementById('assinar-btn-pagar');
      var formApi = document.getElementById('assinar-form-api');
      var inputEmail = document.getElementById('assinar-email-mp');
      var avisoLote2 = document.getElementById('assinar-aviso-lote2');
      var erroApi = document.getElementById('assinar-erro-api');
      var btnApi = document.getElementById('assinar-btn-api');
      var elEsgotadas = document.getElementById('assinar-vagas-esgotadas');
      var email = (est.membro && est.membro.email) || est.usuario.email || '';

      if (card) card.hidden = false;

      EL.supabase.auth.getSession().then(function (sessRes) {
        var token = (sessRes && sessRes.data && sessRes.data.session && sessRes.data.session.access_token) || '';
        return Promise.all([
          fetch('/api/mp/disponivel', { headers: token ? { Authorization: 'Bearer ' + token } : {} })
            .then(function (r) { return r.ok ? r.json() : { api: false }; })
            .catch(function () { return { api: false }; }),
          EL.supabase.rpc('vagas_publicas')
        ]).then(function (resPar) {
          var disp = resPar[0] || { api: false };
          var vagasRes = resPar[1] || {};
          var v = (!vagasRes.error && Array.isArray(vagasRes.data) && vagasRes.data.length > 0) ? vagasRes.data[0] : null;
          var lote = v ? Number(v.lote) : 1;

          if (disp.api === true && formApi && inputEmail) {
            if (lote === 0 && !(est.membro && est.membro.conta_teste)) {
              if (elEsgotadas) elEsgotadas.hidden = false;
              return;
            }
            inputEmail.value = email;
            if (lote === 2 && avisoLote2) avisoLote2.hidden = false;
            formApi.hidden = false;

            formApi.addEventListener('submit', function (ev) {
              ev.preventDefault();
              if (erroApi) { erroApi.hidden = true; erroApi.textContent = ''; }
              if (btnApi) btnApi.disabled = true;
              var emailMp = (inputEmail.value || '').trim();
              fetch('/api/mp/assinar', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: token ? ('Bearer ' + token) : ''
                },
                body: JSON.stringify({ email_mp: emailMp })
              }).then(function (r) {
                return r.json().catch(function () { return {}; }).then(function (d) {
                  return { ok: r.ok, data: d };
                });
              }).then(function (r) {
                if (r.ok && r.data && r.data.url) {
                  window.location.assign(r.data.url);
                  return;
                }
                if (btnApi) btnApi.disabled = false;
                var codigo = (r.data && r.data.erro) || '';
                if (codigo === 'ja_assina') {
                  window.location.replace('/perfil.html');
                  return;
                }
                if (codigo === 'esgotado') {
                  formApi.hidden = true;
                  if (elEsgotadas) elEsgotadas.hidden = false;
                  return;
                }
                if (erroApi) {
                  erroApi.textContent = 'Não deu para abrir o pagamento agora. Tente de novo em instantes.';
                  erroApi.hidden = false;
                }
              }).catch(function () {
                if (btnApi) btnApi.disabled = false;
                if (erroApi) {
                  erroApi.textContent = 'Não deu para abrir o pagamento agora. Tente de novo em instantes.';
                  erroApi.hidden = false;
                }
              });
            });
            return;
          }

          // Caminho antigo (enquanto não houver token do ambiente)
          if (texto) {
            texto.innerHTML = '';
            texto.appendChild(document.createTextNode('Assine no Mercado Pago com o mesmo e-mail da sua inscrição: '));
            var strong = document.createElement('strong');
            strong.textContent = email;
            texto.appendChild(strong);
            texto.appendChild(document.createTextNode('.'));
          }
          if (blocoAntigo) blocoAntigo.hidden = false;
          if (v && lote > 0 && v.link && btnPagar) {
            btnPagar.href = v.link;
            btnPagar.hidden = false;
          } else if (v && lote === 0 && elEsgotadas) {
            elEsgotadas.hidden = false;
          }
        });
      }).catch(function () {});
    }).catch(function () {
      window.location.replace('/entrar.html?depois=assinar');
    });
  });
})();
