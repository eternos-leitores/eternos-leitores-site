(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  function buscarCapas(opcoes) {
    var titulo = String((opcoes && opcoes.titulo) || '').trim();
    var autor = String((opcoes && opcoes.autor) || '').trim();
    if (!titulo) {
      return Promise.reject(new Error('Informe o título do livro para buscar capas.'));
    }
    var token = EL.sessao && EL.sessao.estado && EL.sessao.estado.session
      ? EL.sessao.estado.session.access_token
      : '';
    if (!token) {
      return Promise.reject(new Error('Sessão expirada. Entre novamente.'));
    }
    var qs = 'titulo=' + encodeURIComponent(titulo) + (autor ? ('&autor=' + encodeURIComponent(autor)) : '');
    return fetch('/api/capas?' + qs, {
      cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token }
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (dados) {
        if (!r.ok && !Array.isArray(dados.falhas)) {
          throw new Error(dados.erro || 'Não foi possível buscar capas agora.');
        }
        return dados;
      });
    });
  }

  function reduzirParaWebp(arquivo) {
    return new Promise(function (resolve, reject) {
      if (!arquivo) {
        reject(new Error('Nenhum arquivo selecionado.'));
        return;
      }
      var img = new Image();
      var urlObj = URL.createObjectURL(arquivo);
      img.onload = function () {
        URL.revokeObjectURL(urlObj);
        var larguraAlvo = Math.min(400, img.naturalWidth || 400);
        var proporcao = img.naturalWidth ? (img.naturalHeight / img.naturalWidth) : 1.5;
        var alturaAlvo = Math.max(1, Math.round(larguraAlvo * proporcao));

        var canvas = document.createElement('canvas');
        canvas.width = larguraAlvo;
        canvas.height = alturaAlvo;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, larguraAlvo, alturaAlvo);

        function tentarQualidade(q) {
          canvas.toBlob(function (blob) {
            if (!blob) {
              reject(new Error('Não foi possível converter a imagem.'));
              return;
            }
            if (blob.size <= 204800 || q <= 0.45) {
              if (blob.size > 204800) {
                reject(new Error('A imagem reduzida ainda passou de 200 KB. Escolha uma foto menor.'));
                return;
              }
              resolve(blob);
              return;
            }
            tentarQualidade(q - 0.15);
          }, 'image/webp', q);
        }
        tentarQualidade(0.8);
      };
      img.onerror = function () {
        URL.revokeObjectURL(urlObj);
        reject(new Error('Não foi possível ler a imagem selecionada.'));
      };
      img.src = urlObj;
    });
  }

  function enviarCapaStorage(arquivo, caminhoNoBucket) {
    if (!EL.supabase) {
      return Promise.reject(new Error('Supabase não configurado.'));
    }
    return reduzirParaWebp(arquivo).then(function (blob) {
      return EL.supabase.storage
        .from('capas')
        .upload(caminhoNoBucket, blob, {
          contentType: 'image/webp',
          upsert: true,
          cacheControl: '3600'
        })
        .then(function (res) {
          if (res.error) throw res.error;
          var pub = EL.supabase.storage.from('capas').getPublicUrl(caminhoNoBucket);
          var base = pub && pub.data ? pub.data.publicUrl : '';
          return base + '?v=' + Date.now();
        });
    });
  }

  EL.painelCapas = {
    buscar: buscarCapas,
    enviarUpload: enviarCapaStorage
  };
})();
