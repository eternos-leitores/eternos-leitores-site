(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  function prefereEstatico() {
    var reduz = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var saveData = Boolean(navigator.connection && navigator.connection.saveData);
    return reduz || saveData;
  }

  function montarFotoFallback(wrap, fotoUrl) {
    if (!fotoUrl) return;
    var img = document.createElement('img');
    img.src = fotoUrl;
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.loading = 'eager';
    img.className = 'w-full h-full object-cover';
    wrap.innerHTML = '';
    wrap.appendChild(img);
  }

  function montarMidia(destaque) {
    var root = document.getElementById('el-destaque-fotos-root');
    if (!root || !EL.fotos || !destaque) return;

    var fotoUrl = destaque.foto_path ? EL.fotos.urlPublicaSite(destaque.foto_path) : '';
    var videoUrl = destaque.video_path ? EL.fotos.urlPublicaSite(destaque.video_path) : '';
    if (!fotoUrl && !videoUrl) return;

    var altDesc = destaque.foto_alt || destaque.titulo || 'Clube Eternos Leitores';
    var wrap = document.createElement('div');
    wrap.setAttribute('role', 'img');
    wrap.setAttribute('aria-label', altDesc);
    wrap.className = 'w-full max-w-[360px] aspect-video rounded-lg overflow-hidden shadow-sm border border-light-outline-variant bg-light-surface-container-low';

    if (!videoUrl || prefereEstatico()) {
      montarFotoFallback(wrap, fotoUrl);
      root.innerHTML = '';
      root.appendChild(wrap);
      return;
    }

    var video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.preload = 'auto';
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('autoplay', '');
    video.setAttribute('aria-hidden', 'true');
    if (fotoUrl) video.poster = fotoUrl;
    video.className = 'w-full h-full object-cover';

    var source = document.createElement('source');
    source.src = videoUrl;
    source.type = 'video/mp4';
    video.appendChild(source);

    video.addEventListener('error', function () {
      montarFotoFallback(wrap, fotoUrl);
    });
    source.addEventListener('error', function () {
      montarFotoFallback(wrap, fotoUrl);
    });

    wrap.appendChild(video);
    root.innerHTML = '';
    root.appendChild(wrap);

    var promessa = video.play ? video.play() : null;
    if (promessa && typeof promessa.catch === 'function') {
      promessa.catch(function () {
        montarFotoFallback(wrap, fotoUrl);
      });
    }
  }

  EL.destaqueVideo = { montar: montarMidia };
})();
