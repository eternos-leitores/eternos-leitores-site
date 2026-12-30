(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  function classeProporcaoMiniatura(info) {
    if (!info) return 'aspect-video';
    if (info.plataforma === 'youtube') return 'aspect-video';
    if (info.plataforma === 'instagram' && String(info.urlOriginal || '').indexOf('/p/') !== -1) {
      return 'aspect-[4/5] max-w-[360px]';
    }
    return 'aspect-[9/16] max-w-[320px]';
  }

  function normalizarItem(chave, info, titulo, subtitulo, miniaturaPath) {
    if (!info) return null;
    var miniaturaUrl = '';
    if (miniaturaPath && EL.fotos && EL.fotos.urlPublicaSite) {
      miniaturaUrl = EL.fotos.urlPublicaSite(miniaturaPath);
    } else if (miniaturaPath && EL.supabase) {
      var pub = EL.supabase.storage.from('site').getPublicUrl(miniaturaPath);
      miniaturaUrl = (pub && pub.data && pub.data.publicUrl) ? pub.data.publicUrl : '';
    }
    return {
      chave: chave,
      info: info,
      titulo: titulo || info.nomePlataforma,
      subtitulo: subtitulo || '',
      nomePlataforma: info.nomePlataforma,
      iconeHref: '/img/icones.svg#' + info.icone,
      urlOriginal: info.urlOriginal,
      miniaturaUrl: miniaturaUrl,
      temMiniatura: Boolean(miniaturaUrl),
      classeProporcaoMiniatura: 'relative w-full overflow-hidden rounded-md border border-light-outline-variant bg-light-surface-container ' + classeProporcaoMiniatura(info),
      aberto: false,
      fechado: true
    };
  }

  function carregarIncorporacoes(livroId) {
    if (!EL.modulos.ligado('incorporacoes') || !EL.configurado || !EL.supabase) {
      return Promise.resolve([]);
    }
    var q = EL.supabase
      .from('incorporacoes')
      .select('id, plataforma, url, titulo, livro_id, ordem, miniatura_path')
      .eq('publicado', true)
      .order('ordem', { ascending: true })
      .order('id', { ascending: true });

    if (livroId) {
      q = q.eq('livro_id', livroId);
    } else {
      q = q.is('livro_id', null);
    }

    return q.then(function (res) {
      if (res.error || !Array.isArray(res.data)) return [];
      return res.data
        .map(function (row) {
          var info = EL.incorporar.analisarUrl(row.url);
          return normalizarItem('inc-' + row.id, info, row.titulo, '', row.miniatura_path || '');
        })
        .filter(Boolean);
    }).catch(function () {
      return [];
    });
  }

  function carregarVideosRecentes() {
    var cfg = EL.sessao && EL.sessao.estado ? EL.sessao.estado.configBanco : {};
    if (!EL.modulos.ligado('videos_recentes') || !cfg.youtube_canal_id || !EL.configurado) {
      return Promise.resolve([]);
    }
    return fetch('/api/videos')
      .then(function (r) { return r.ok ? r.json() : { itens: [] }; })
      .then(function (dados) {
        var lista = Array.isArray(dados && dados.itens) ? dados.itens : [];
        return lista
          .map(function (v) {
            var info = EL.incorporar.analisarUrl('https://www.youtube.com/watch?v=' + v.id);
            return normalizarItem('yt-' + v.id, info, v.titulo, v.data ? EL.formato.dataCurta(v.data) : '');
          })
          .filter(Boolean);
      })
      .catch(function () {
        return [];
      });
  }

  function carregarFeedRedes() {
    if (!EL.modulos.ligado('feed_redes') || !EL.configurado) {
      return Promise.resolve([]);
    }
    return fetch('/api/feed')
      .then(function (r) { return r.ok ? r.json() : { itens: [] }; })
      .then(function (dados) {
        var lista = Array.isArray(dados && dados.itens) ? dados.itens : [];
        return lista
          .map(function (item, idx) {
            var info = EL.incorporar.analisarUrl(item.url);
            return normalizarItem('feed-' + (item.id || idx), info, item.legenda || item.titulo, item.data ? EL.formato.dataCurta(item.data) : '');
          })
          .filter(Boolean);
      })
      .catch(function () {
        return [];
      });
  }

  function abrirCartao(item, evento) {
    if (!item || item.aberto) return;
    item.aberto = true;
    item.fechado = false;
    var card = evento && evento.currentTarget ? evento.currentTarget.closest('[data-incorporar-card]') : null;
    var slot = card ? card.querySelector('[data-incorporar-slot]') : null;
    if (slot) {
      EL.incorporar.montarPlayer(slot, item.info, item.titulo);
    }
  }

  EL.redes = {
    normalizarItem: normalizarItem,
    carregarIncorporacoes: carregarIncorporacoes,
    carregarVideosRecentes: carregarVideosRecentes,
    carregarFeedRedes: carregarFeedRedes,
    abrirCartao: abrirCartao
  };
})();
