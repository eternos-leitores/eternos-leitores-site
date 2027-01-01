(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  document.addEventListener('DOMContentLoaded', function () {
    if (!EL.supabase || !EL.sessao) return;

    EL.sessao.inicializar().then(function () {
      if (!EL.sessao.estado.logado) return;
      var texto = document.getElementById('obrigado-texto');
      var aviso = document.getElementById('obrigado-aviso');

      EL.supabase.rpc('minha_assinatura').then(function (res) {
        if (res.error || !Array.isArray(res.data) || res.data.length === 0) return;
        if (aviso) aviso.hidden = true;
        if (res.data[0].selo_ativo) {
          if (texto) texto.textContent = 'Seu selo Eterno Leitor já está ativo!';
          return;
        }
        if (texto) {
          texto.textContent = 'Recebemos sua assinatura. Seu selo é liberado assim que o Mercado Pago aprovar o pagamento, e você vê tudo pronto no seu perfil.';
        }

        // Consulta a cada 5 s por até 1 min (12 tentativas)
        var tentativas = 0;
        var timer = setInterval(function () {
          tentativas++;
          if (tentativas > 12) {
            clearInterval(timer);
            return;
          }
          EL.supabase.rpc('minha_assinatura').then(function (r2) {
            if (!r2.error && Array.isArray(r2.data) && r2.data.length > 0 && r2.data[0].selo_ativo) {
              if (texto) texto.textContent = 'Seu selo Eterno Leitor já está ativo!';
              clearInterval(timer);
            }
          }).catch(function () {});
        }, 5000);
      }).catch(function () {});
    }).catch(function () {});
  });
})();
