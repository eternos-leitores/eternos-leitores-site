(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  var PADRAO = {
    biblioteca: true,
    leitura: true,
    calendario: true,
    ranking: false,
    acervo: false,
    selo: false,
    votacao: false,
    painel: true,
    blog: true,
    redes: true,
    incorporacoes: true,
    videos_recentes: true,
    feed_redes: false,
    aviso_email: false, // PENDENTE D7
    presenca: true
  };

  var promessaModulos = null;
  var mapaModulos = Object.assign({}, PADRAO);

  function carregarModulos() {
    if (promessaModulos) return promessaModulos;
    if (!EL.configurado || !EL.supabase) {
      promessaModulos = Promise.resolve(mapaModulos);
      return promessaModulos;
    }
    promessaModulos = EL.supabase
      .from('modulos')
      .select('chave, nome, ligado, exige_selo')
      .then(function (res) {
        if (!res.error && Array.isArray(res.data) && res.data.length > 0) {
          var novo = {};
          res.data.forEach(function (m) {
            novo[m.chave] = Boolean(m.ligado);
          });
          mapaModulos = Object.assign({}, PADRAO, novo);
        }
        return mapaModulos;
      })
      .catch(function () {
        return mapaModulos;
      });
    return promessaModulos;
  }

  function moduloLigado(chave) {
    if (!chave) return true;
    if (Object.prototype.hasOwnProperty.call(mapaModulos, chave)) {
      return Boolean(mapaModulos[chave]);
    }
    return false;
  }

  EL.modulos = {
    carregar: carregarModulos,
    ligado: moduloLigado,
    mapa: function () { return mapaModulos; }
  };
})();
