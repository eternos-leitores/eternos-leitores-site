(function () {
  'use strict';

  var EL = window.EL = window.EL || {};
  var cacheMeuSelo = null;
  var promessaMeuSelo = null;
  var cacheVagasPublicas = null;
  var promessaVagasPublicas = null;

  var SVG_MARKUP =
    '<svg class="el-icone w-4 h-4 text-gold-accent shrink-0" aria-hidden="true">' +
    '<use href="/img/icones.svg#workspace_premium"></use>' +
    '</svg>';

  function htmlMarca(extraCls) {
    return (
      '<span role="img" aria-label="Eterno Leitor" title="Eterno Leitor" data-selo-dica="1" ' +
      'class="inline-flex items-center align-middle cursor-help shrink-0 ' + (extraCls || '') + '">' +
      SVG_MARKUP +
      '</span>'
    );
  }

  function criarMarca(extraCls) {
    var span = document.createElement('span');
    span.setAttribute('role', 'img');
    span.setAttribute('aria-label', 'Eterno Leitor');
    span.setAttribute('title', 'Eterno Leitor');
    span.setAttribute('data-selo-dica', '1');
    span.className = 'inline-flex items-center align-middle cursor-help shrink-0 ' + (extraCls || '');
    span.innerHTML = SVG_MARKUP;
    return span;
  }

  // No celular, tocar no ícone mostra a dica "Eterno Leitor" por 2 segundos.
  document.addEventListener('click', function (ev) {
    var alvo = ev.target && ev.target.closest ? ev.target.closest('[data-selo-dica]') : null;
    if (!alvo) return;
    var anterior = document.getElementById('el-selo-toast');
    if (anterior) anterior.remove();
    var rect = alvo.getBoundingClientRect();
    var toast = document.createElement('div');
    toast.id = 'el-selo-toast';
    toast.setAttribute('role', 'status');
    toast.textContent = 'Eterno Leitor';
    toast.className = 'fixed z-50 px-2.5 py-1 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm shadow-md pointer-events-none';
    toast.style.top = Math.max(8, rect.top - 32) + 'px';
    toast.style.left = Math.max(8, Math.min(window.innerWidth - 120, rect.left - 28)) + 'px';
    document.body.appendChild(toast);
    setTimeout(function () {
      if (toast && toast.parentNode) toast.parentNode.removeChild(toast);
    }, 2000);
  });

  function formatarValidadeExtenso(isoDate) {
    var meses = [
      'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
      'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
    ];
    var m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return String(isoDate || '');
    var dia = parseInt(m[3], 10);
    var mesIdx = parseInt(m[2], 10) - 1;
    if (mesIdx < 0 || mesIdx > 11) return String(isoDate || '');
    return dia + ' de ' + meses[mesIdx] + ' de ' + m[1];
  }

  function carregarMeuSelo() {
    if (cacheMeuSelo !== null) return Promise.resolve(cacheMeuSelo);
    if (promessaMeuSelo) return promessaMeuSelo;
    var u = EL.sessao && EL.sessao.estado ? EL.sessao.estado.usuario : null;
    if (!EL.supabase || !u || !u.id) {
      cacheMeuSelo = { valido: false, valido_ate: '', fundador: false };
      return Promise.resolve(cacheMeuSelo);
    }
    promessaMeuSelo = EL.supabase
      .from('selos')
      .select('valido_ate, fundador')
      .eq('membro_id', u.id)
      .maybeSingle()
      .then(function (res) {
        if (!res.error && res.data && res.data.valido_ate) {
          var hojeBr = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
          cacheMeuSelo = {
            valido: String(res.data.valido_ate) >= hojeBr,
            valido_ate: String(res.data.valido_ate),
            fundador: Boolean(res.data.fundador)
          };
        } else {
          cacheMeuSelo = { valido: false, valido_ate: '', fundador: false };
        }
        return cacheMeuSelo;
      })
      .catch(function () {
        cacheMeuSelo = { valido: false, valido_ate: '', fundador: false };
        return cacheMeuSelo;
      });
    return promessaMeuSelo;
  }

  function carregarVagasPublicas() {
    if (cacheVagasPublicas !== null) return Promise.resolve(cacheVagasPublicas);
    if (promessaVagasPublicas) return promessaVagasPublicas;
    if (!EL.supabase) {
      return Promise.resolve(null);
    }
    promessaVagasPublicas = EL.supabase.rpc('vagas_publicas')
      .then(function (res) {
        if (!res.error && Array.isArray(res.data) && res.data.length > 0) {
          cacheVagasPublicas = res.data[0];
        } else {
          cacheVagasPublicas = null;
        }
        return cacheVagasPublicas;
      })
      .catch(function () {
        cacheVagasPublicas = null;
        return null;
      });
    return promessaVagasPublicas;
  }

  EL.selo = {
    htmlMarca: htmlMarca,
    criarMarca: criarMarca,
    formatarValidadeExtenso: formatarValidadeExtenso,
    carregarMeuSelo: carregarMeuSelo,
    carregarVagasPublicas: carregarVagasPublicas
  };
})();
