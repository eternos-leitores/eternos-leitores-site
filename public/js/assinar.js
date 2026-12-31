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
      var texto = document.getElementById('assinar-texto');
      var btnPagar = document.getElementById('assinar-btn-pagar');
      var btnEspera = document.getElementById('assinar-btn-espera');
      var email = (est.membro && est.membro.email) || est.usuario.email || '';

      if (texto) {
        texto.innerHTML = '';
        texto.appendChild(document.createTextNode('Assine no Mercado Pago com o mesmo e-mail da sua inscrição: '));
        var strong = document.createElement('strong');
        strong.textContent = email;
        texto.appendChild(strong);
        texto.appendChild(document.createTextNode('.'));
      }
      if (card) card.hidden = false;

      EL.supabase.rpc('vagas_publicas').then(function (res) {
        if (res.error || !Array.isArray(res.data) || res.data.length === 0) return;
        var v = res.data[0];
        var lote = Number(v.lote);
        if (lote > 0 && v.link && btnPagar) {
          btnPagar.href = v.link;
          btnPagar.hidden = false;
        } else if (lote === 0 && btnEspera) {
          EL.supabase.from('lista_espera').select('membro_id').eq('membro_id', est.usuario.id).maybeSingle().then(function (r) {
            if (!r.error && r.data) {
              btnEspera.hidden = true;
              return;
            }
            btnEspera.hidden = false;
            btnEspera.addEventListener('click', function () {
              btnEspera.disabled = true;
              EL.supabase.rpc('entrar_lista_espera').then(function (resE) {
                if (!resE.error) btnEspera.hidden = true;
                else btnEspera.disabled = false;
              }).catch(function () {
                btnEspera.disabled = false;
              });
            });
          }).catch(function () {
            btnEspera.hidden = false;
          });
        }
      }).catch(function () {});
    }).catch(function () {
      window.location.replace('/entrar.html?depois=assinar');
    });
  });
})();
