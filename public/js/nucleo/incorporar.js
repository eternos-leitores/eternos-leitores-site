(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  function analisarUrl(url) {
    var texto = String(url || '').trim();
    if (!texto) return null;

    var ytMatch = texto.match(/^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    if (ytMatch) {
      var ytId = ytMatch[1];
      return {
        plataforma: 'youtube',
        nomePlataforma: 'YouTube',
        icone: 'youtube',
        id: ytId,
        proporcao: 'aspect-video',
        embedSrc: 'https://www.youtube-nocookie.com/embed/' + ytId,
        urlOriginal: texto
      };
    }

    var igMatch = texto.match(/^https:\/\/(?:www\.)?instagram\.com\/(p|reel)\/([A-Za-z0-9_-]+)\/?/);
    if (igMatch) {
      var tipoIg = igMatch[1];
      var igId = igMatch[2];
      return {
        plataforma: 'instagram',
        nomePlataforma: 'Instagram',
        icone: 'instagram',
        id: igId,
        proporcao: 'aspect-[9/16] max-w-[380px]',
        embedSrc: 'https://www.instagram.com/' + tipoIg + '/' + igId + '/embed/',
        urlOriginal: texto
      };
    }

    var ttMatch = texto.match(/^https:\/\/(?:www\.)?tiktok\.com\/@[A-Za-z0-9_.]+\/video\/([0-9]+)/);
    if (ttMatch) {
      var ttId = ttMatch[1];
      return {
        plataforma: 'tiktok',
        nomePlataforma: 'TikTok',
        icone: 'tiktok',
        id: ttId,
        proporcao: 'aspect-[9/16] max-w-[380px]',
        embedSrc: 'https://www.tiktok.com/player/v1/' + ttId,
        urlOriginal: texto
      };
    }

    return null;
  }

  function analisarPlaylist(playlistId) {
    var pid = String(playlistId || '').trim();
    if (!/^[A-Za-z0-9_-]{10,64}$/.test(pid)) return null;
    return {
      plataforma: 'youtube',
      nomePlataforma: 'YouTube · Playlist',
      icone: 'youtube',
      id: pid,
      proporcao: 'aspect-video',
      embedSrc: 'https://www.youtube-nocookie.com/embed/videoseries?list=' + encodeURIComponent(pid),
      urlOriginal: 'https://www.youtube.com/playlist?list=' + encodeURIComponent(pid)
    };
  }

  function montarPlayerNoElemento(container, info, titulo) {
    if (!container || !info) return;
    container.innerHTML = '';

    var wrap = document.createElement('div');
    wrap.className = 'flex flex-col gap-gutter-sm';

    var box = document.createElement('div');
    box.className = 'w-full overflow-hidden rounded-md border border-light-outline-variant bg-light-surface-container ' + info.proporcao;

    var iframe = document.createElement('iframe');
    iframe.src = info.embedSrc;
    iframe.title = titulo || ('Conteúdo incorporado de ' + info.nomePlataforma);
    iframe.loading = 'lazy';
    iframe.className = 'w-full h-full border-0';
    iframe.setAttribute('allow', 'encrypted-media; picture-in-picture; fullscreen');
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    iframe.setAttribute('allowfullscreen', '');

    box.appendChild(iframe);
    wrap.appendChild(box);

    var fallback = document.createElement('a');
    fallback.href = info.urlOriginal;
    fallback.target = '_blank';
    fallback.rel = 'noopener';
    fallback.className = 'self-start inline-flex items-center gap-gutter-xs font-label text-label-sm text-light-primary underline underline-offset-4';
    fallback.textContent = 'Não abriu aqui? Abrir no ' + info.nomePlataforma;
    wrap.appendChild(fallback);

    container.appendChild(wrap);
  }

  function imagemPermitidaCsp(src) {
    var s = String(src || '').trim();
    if (!/^https:\/\//.test(s)) return false;
    return (
      s.indexOf('.supabase.co/') !== -1 ||
      s.indexOf('https://covers.openlibrary.org/') === 0 ||
      s.indexOf('https://books.google.com/') === 0 ||
      s.indexOf('googleusercontent.com/') !== -1
    );
  }

  function converterMarkdownSeguro(corpo) {
    if (!corpo) return '';
    if (!window.marked || !window.DOMPurify) {
      return '';
    }
    var bruto = window.marked.parse(String(corpo));
    var limpo = window.DOMPurify.sanitize(bruto, {
      ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'a', 'ul', 'ol', 'li', 'blockquote', 'h2', 'h3', 'img'],
      ALLOWED_ATTR: ['href', 'src', 'alt', 'title']
    });

    var tpl = document.createElement('template');
    tpl.innerHTML = limpo;
    tpl.content.querySelectorAll('a').forEach(function (a) {
      var href = a.getAttribute('href') || '';
      if (!/^https?:\/\//i.test(href) && href.charAt(0) !== '/') {
        a.removeAttribute('href');
      } else {
        a.setAttribute('rel', 'noopener');
        a.setAttribute('target', '_blank');
      }
    });
    tpl.content.querySelectorAll('img').forEach(function (img) {
      var src = img.getAttribute('src') || '';
      if (!imagemPermitidaCsp(src)) {
        img.remove();
      } else {
        img.setAttribute('loading', 'lazy');
      }
    });
    return tpl.innerHTML;
  }

  EL.incorporar = {
    analisarUrl: analisarUrl,
    analisarPlaylist: analisarPlaylist,
    montarPlayer: montarPlayerNoElemento
  };

  EL.markdown = {
    converterSeguro: converterMarkdownSeguro
  };
})();
