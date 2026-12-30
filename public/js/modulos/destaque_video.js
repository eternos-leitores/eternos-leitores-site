(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  function prefereEstatico() {
    var reduz = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var saveData = Boolean(navigator.connection && navigator.connection.saveData);
    return reduz || saveData;
  }

  function extrairMedidas(fotoPath) {
    if (!fotoPath) return null;
    var m = String(fotoPath).match(/-(\d+)x(\d+)\.webp$/i);
    if (!m) return null;
    var w = parseInt(m[1], 10);
    var h = parseInt(m[2], 10);
    if (!w || !h) return null;
    return { width: w, height: h };
  }

  function montarFotoSemCorte(wrap, fotoUrl, fotoPath) {
    if (!fotoUrl) return;
    var img = document.createElement('img');
    img.src = fotoUrl;
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.loading = 'eager';
    img.className = 'w-full h-auto block';
    img.style.width = '100%';
    img.style.height = 'auto';
    var medidas = extrairMedidas(fotoPath);
    if (medidas) {
      img.width = medidas.width;
      img.height = medidas.height;
    } else {
      img.addEventListener('load', function () {
        if (img.naturalWidth && img.naturalHeight) {
          img.style.aspectRatio = img.naturalWidth + ' / ' + img.naturalHeight;
        }
      });
    }
    wrap.innerHTML = '';
    wrap.appendChild(img);
  }

  function montarFotoFallbackNoVideo(wrap, fotoUrl) {
    if (!fotoUrl) return;
    var img = document.createElement('img');
    img.src = fotoUrl;
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.loading = 'eager';
    img.className = 'w-full h-full object-contain';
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

    // Sem vídeo: sem caixa 16:9; a foto aparece inteira na proporção dela.
    if (!videoUrl) {
      wrap.className = 'w-full rounded-lg overflow-hidden shadow-sm border border-light-outline-variant';
      montarFotoSemCorte(wrap, fotoUrl, destaque.foto_path);
      root.innerHTML = '';
      root.appendChild(wrap);
      return;
    }

    // Com vídeo: caixa 16:9 com fundo bordô #4A0007 e object-fit: contain.
    wrap.className = 'w-full aspect-video rounded-lg overflow-hidden shadow-sm border border-light-outline-variant';
    wrap.style.aspectRatio = '16 / 9';
    wrap.style.backgroundColor = '#4A0007';

    if (prefereEstatico()) {
      montarFotoFallbackNoVideo(wrap, fotoUrl);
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
    video.className = 'w-full h-full object-contain';

    var source = document.createElement('source');
    source.src = videoUrl;
    source.type = 'video/mp4';
    video.appendChild(source);

    video.addEventListener('error', function () {
      montarFotoFallbackNoVideo(wrap, fotoUrl);
    });
    source.addEventListener('error', function () {
      montarFotoFallbackNoVideo(wrap, fotoUrl);
    });

    wrap.appendChild(video);
    root.innerHTML = '';
    root.appendChild(wrap);

    var promessa = video.play ? video.play() : null;
    if (promessa && typeof promessa.catch === 'function') {
      promessa.catch(function () {
        montarFotoFallbackNoVideo(wrap, fotoUrl);
      });
    }
  }

  EL.destaqueVideo = { montar: montarMidia };
})();
