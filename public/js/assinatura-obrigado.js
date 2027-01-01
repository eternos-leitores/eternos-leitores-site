(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  document.addEventListener('DOMContentLoaded', function () {
    if (!EL.supabase || !EL.sessao) return;

    EL.sessao.inicializar().then(function () {
      if (!EL.sessao.estado.logado) return;
      var texto = document.getElementById('obrigado-texto');
      var timerPoll = null;
      var timerConf = null;
      var chamadasConf = 0;

      function pararTudo() {
        if (timerPoll) { clearInterval(timerPoll); timerPoll = null; }
        if (timerConf) { clearInterval(timerConf); timerConf = null; }
      }

      function pedirConferencia(token) {
        if (chamadasConf >= 10) {
          if (timerConf) { clearInterval(timerConf); timerConf = null; }
          return;
        }
        chamadasConf++;
        fetch('/api/mp/minha-conferencia', {
          method: 'POST',
          headers: token ? { Authorization: 'Bearer ' + token } : {}
        }).catch(function () {});
      }

      EL.supabase.auth.getSession().then(function (sRes) {
        var token = (sRes && sRes.data && sRes.data.session && sRes.data.session.access_token) || '';
        return EL.supabase.rpc('minha_assinatura').then(function (res) {
          if (res.error || !Array.isArray(res.data) || res.data.length === 0) return;
          if (res.data[0].selo_ativo) {
            if (texto) texto.textContent = 'Seu selo Eterno Leitor já está ativo!';
            return;
          }
          if (res.data[0].status === 'pendente') {
            pedirConferencia(token);
            timerConf = setInterval(function () {
              pedirConferencia(token);
            }, 60000);
          }

          // Lê minha_assinatura a cada 5 s enquanto pendente e página aberta
          timerPoll = setInterval(function () {
            EL.supabase.rpc('minha_assinatura').then(function (r2) {
              if (!r2.error && Array.isArray(r2.data) && r2.data.length > 0 && r2.data[0].selo_ativo) {
                if (texto) texto.textContent = 'Seu selo Eterno Leitor já está ativo!';
                pararTudo();
              } else if (!r2.error && Array.isArray(r2.data) && r2.data.length > 0 && r2.data[0].status !== 'pendente') {
                if (timerConf) { clearInterval(timerConf); timerConf = null; }
              }
            }).catch(function () {});
          }, 5000);
        });
      }).catch(function () {});
    }).catch(function () {});
  });
})();
