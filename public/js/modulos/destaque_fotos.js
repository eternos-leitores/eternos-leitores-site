(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  function prefereEstatico() {
    var reduz = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var saveData = Boolean(navigator.connection && navigator.connection.saveData);
    return reduz || saveData;
  }

  function montarSequencia(destaque) {
    var root = document.getElementById('el-destaque-fotos-root');
    if (!root || !EL.fotos || !destaque) return;

    var lista = Array.isArray(destaque.fotos) ? destaque.fotos.filter(Boolean) : [];
    if (lista.length === 0 && destaque.foto_path) {
      lista = [destaque.foto_path];
    }
    if (lista.length === 0) {
      return;
    }

    var altDesc = destaque.foto_alt || destaque.titulo || 'Clube Eternos Leitores';
    var wrap = document.createElement('div');
    wrap.setAttribute('role', 'img');
    wrap.setAttribute('aria-label', altDesc);
    wrap.className = 'relative w-full max-w-[320px] aspect-square rounded-lg overflow-hidden shadow-sm border border-light-outline-variant';

    // Apenas 1 foto ou economia de dados / movimento reduzido: mostra só a última, sem baixar as outras.
    if (lista.length === 1 || prefereEstatico()) {
      var unica = document.createElement('img');
      unica.src = EL.fotos.urlPublicaSite(lista[lista.length - 1]);
      unica.alt = '';
      unica.setAttribute('aria-hidden', 'true');
      unica.width = 320;
      unica.height = 320;
      unica.loading = 'eager';
      unica.decoding = 'async';
      unica.className = 'absolute inset-0 w-full h-full object-cover';
      wrap.appendChild(unica);
      root.innerHTML = '';
      root.appendChild(wrap);
      return;
    }

    // 2 ou mais fotos: empilhadas no mesmo lugar, 4 s cada, esmaecido de 1 s, para na última.
    var imgs = lista.map(function (path, idx) {
      var img = document.createElement('img');
      img.src = EL.fotos.urlPublicaSite(path);
      img.alt = '';
      img.setAttribute('aria-hidden', 'true');
      img.width = 320;
      img.height = 320;
      img.loading = 'eager';
      img.decoding = 'async';
      img.className = 'absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 ease-in-out ' +
        (idx === 0 ? 'opacity-100' : 'opacity-0');
      wrap.appendChild(img);
      return img;
    });

    root.innerHTML = '';
    root.appendChild(wrap);

    // Só começa a troca quando todas carregaram (img.decode()).
    Promise.all(imgs.map(function (img) {
      return img.decode ? img.decode().catch(function () {}) : Promise.resolve();
    })).then(function () {
      var atual = 0;
      function avancar() {
        if (atual >= imgs.length - 1) return;
        imgs[atual].classList.remove('opacity-100');
        imgs[atual].classList.add('opacity-0');
        atual += 1;
        imgs[atual].classList.remove('opacity-0');
        imgs[atual].classList.add('opacity-100');
        if (atual < imgs.length - 1) {
          setTimeout(avancar, 4000);
        }
      }
      setTimeout(avancar, 4000);
    });
  }

  EL.destaqueFotos = { montar: montarSequencia };
})();
