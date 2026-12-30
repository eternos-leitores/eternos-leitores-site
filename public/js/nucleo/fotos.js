(function () {
  'use strict';

  var EL = window.EL = window.EL || {};
  var LIMITE_ORIGINAL_BYTES = 5 * 1024 * 1024;
  var MSG_GRANDE_DEMAIS = 'Essa imagem é grande demais. Escolha uma de até 5 MB.';

  function nomeAleatorioWebp() {
    var parte = '';
    if (window.crypto && window.crypto.getRandomValues) {
      var arr = new Uint8Array(12);
      window.crypto.getRandomValues(arr);
      for (var i = 0; i < arr.length; i++) {
        parte += arr[i].toString(16).padStart(2, '0');
      }
    } else {
      parte = String(Date.now()) + '-' + String(Math.floor(Math.random() * 1e9));
    }
    return parte + '.webp';
  }

  function validarArquivo(arquivo) {
    if (!arquivo) return Promise.reject(new Error('Nenhum arquivo selecionado.'));
    if (arquivo.size > LIMITE_ORIGINAL_BYTES) {
      return Promise.reject(new Error(MSG_GRANDE_DEMAIS));
    }
    var tipos = ['image/jpeg', 'image/png', 'image/webp'];
    if (arquivo.type && tipos.indexOf(arquivo.type) === -1) {
      return Promise.reject(new Error('Use uma imagem JPG, PNG ou WebP.'));
    }
    return Promise.resolve(arquivo);
  }

  function carregarImagem(arquivo) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(arquivo);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('Não foi possível ler a imagem.'));
      };
      img.src = url;
    });
  }

  function canvasParaWebp(canvas, qualidade) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (!blob) {
          reject(new Error('Não foi possível converter a imagem.'));
          return;
        }
        resolve(blob);
      }, 'image/webp', qualidade);
    });
  }

  // Redimensiona para no máximo maxLargura px mantendo proporção, devolvendo blob e medidas reais.
  function reduzirLarguraComMedidas(arquivo, maxLargura, qualidade) {
    return validarArquivo(arquivo).then(carregarImagem).then(function (img) {
      var w = img.naturalWidth || maxLargura;
      var h = img.naturalHeight || maxLargura;
      var escala = w > maxLargura ? (maxLargura / w) : 1;
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * escala));
      canvas.height = Math.max(1, Math.round(h * escala));
      var ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvasParaWebp(canvas, qualidade || 0.82).then(function (blob) {
        return { blob: blob, width: canvas.width, height: canvas.height };
      });
    });
  }

  // Redimensiona para no máximo maxLargura px mantendo proporção (destaque do Início: 1200 px, 0.82).
  function reduzirLargura(arquivo, maxLargura, qualidade) {
    return reduzirLarguraComMedidas(arquivo, maxLargura, qualidade).then(function (res) {
      return res.blob;
    });
  }

  // Corta no centro em quadrado e reduz para lado x lado px (foto de perfil: 256 px, 0.85).
  function cortarQuadrado(arquivo, lado, qualidade) {
    return validarArquivo(arquivo).then(carregarImagem).then(function (img) {
      var w = img.naturalWidth || lado;
      var h = img.naturalHeight || lado;
      var min = Math.min(w, h);
      var sx = Math.floor((w - min) / 2);
      var sy = Math.floor((h - min) / 2);
      var canvas = document.createElement('canvas');
      canvas.width = lado;
      canvas.height = lado;
      var ctx = canvas.getContext('2d');
      ctx.drawImage(img, sx, sy, min, min, 0, 0, lado, lado);
      return canvasParaWebp(canvas, qualidade || 0.85);
    });
  }

  // Gera URLs assinadas (1 hora) para caminhos no bucket privado fotos-perfil.
  function assinarFotosPerfil(caminhos) {
    if (!EL.supabase || !Array.isArray(caminhos)) return Promise.resolve({});
    var unicos = [];
    var vistos = {};
    caminhos.forEach(function (c) {
      if (c && !vistos[c]) {
        vistos[c] = true;
        unicos.push(c);
      }
    });
    if (unicos.length === 0) return Promise.resolve({});
    return EL.supabase.storage
      .from('fotos-perfil')
      .createSignedUrls(unicos, 3600)
      .then(function (res) {
        var mapa = {};
        if (!res.error && Array.isArray(res.data)) {
          res.data.forEach(function (it) {
            if (it && it.path && it.signedUrl) {
              mapa[it.path] = it.signedUrl;
            }
          });
        }
        return mapa;
      })
      .catch(function () {
        return {};
      });
  }

  function urlPublicaSite(caminho) {
    if (!EL.supabase || !caminho) return '';
    var pub = EL.supabase.storage.from('site').getPublicUrl(caminho);
    return (pub && pub.data && pub.data.publicUrl) ? pub.data.publicUrl : '';
  }

  function inicialNome(nome) {
    var s = String(nome || '').trim();
    return s ? s.charAt(0).toUpperCase() : '?';
  }

  function renderizarAvatar(nome, fotoUrl, tamanhoPx) {
    var cls = tamanhoPx === 'grande' ? 'w-20 h-20 text-headline-md' : 'w-10 h-10 text-label-lg';
    if (fotoUrl) {
      var img = document.createElement('img');
      img.src = fotoUrl;
      img.alt = '';
      img.loading = 'lazy';
      img.className = cls + ' rounded-full object-cover border border-light-outline-variant shrink-0';
      return img;
    }
    var div = document.createElement('div');
    div.setAttribute('aria-hidden', 'true');
    div.className = cls + ' rounded-full bg-light-primary text-light-on-primary font-headline inline-flex items-center justify-center shrink-0';
    div.textContent = inicialNome(nome);
    return div;
  }

  EL.fotos = {
    MSG_GRANDE_DEMAIS: MSG_GRANDE_DEMAIS,
    nomeAleatorioWebp: nomeAleatorioWebp,
    reduzirLargura: reduzirLargura,
    reduzirLarguraComMedidas: reduzirLarguraComMedidas,
    cortarQuadrado: cortarQuadrado,
    assinarFotosPerfil: assinarFotosPerfil,
    urlPublicaSite: urlPublicaSite,
    inicialNome: inicialNome,
    renderizarAvatar: renderizarAvatar
  };
})();
