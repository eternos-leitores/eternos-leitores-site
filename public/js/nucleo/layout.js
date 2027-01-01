(function () {
  'use strict';

  var EL = window.EL = window.EL || {};
  var cfg = window.EL_CONFIG || {};

  function paginaAtual() {
    var p = window.location.pathname || '/index.html';
    if (p === '/' || p === '') return '/index.html';
    if (p === '/admin' || p === '/admin/') return '/admin/index.html';
    return p;
  }

  function linkAtivo(alvo) {
    var atual = paginaAtual();
    if (alvo === '/biblioteca.html' && atual === '/livro.html') return true;
    if (alvo === '/blog.html' && atual === '/post.html') return true;
    return atual === alvo;
  }

  function iconeSvg(id, classes) {
    return '<svg class="el-icone ' + (classes || '') + '" aria-hidden="true"><use href="/img/icones.svg#' + id + '"></use></svg>';
  }

  function destinoProtegido(destino, logado) {
    if (logado) return destino;
    return '/entrar.html?volta=' + encodeURIComponent(destino);
  }

  function escaparHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function montarTopo(variante, est, nome) {
    var logado = est.logado;
    var carregando = est.carregando;
    var ehAdmin = EL.sessao && EL.sessao.ehAdmin();
    var temPostNovo = Boolean(est.temPostNovo);

    if (variante === 'voltar-inicio') {
      return (
        '<div class="max-w-[1160px] mx-auto px-page-margin lg:px-gutter-lg h-16 flex items-center justify-between">' +
          '<a href="/conheca" class="inline-flex items-center gap-gutter-xs min-h-[48px] text-light-on-primary hover:text-light-secondary-container transition-colors">' +
            iconeSvg('arrow_back', 'text-[22px]') +
            '<span class="font-label text-label-lg">Conhecer o clube</span>' +
          '</a>' +
          '<img src="/img/logo.png" alt="Brasão Eternos Leitores" class="w-10 h-10 rounded-full object-cover border border-gold-accent">' +
        '</div>'
      );
    }

    if (variante === 'boas-vindas') {
      return (
        '<div class="max-w-[1160px] mx-auto px-page-margin lg:px-gutter-lg h-16 flex items-center justify-between">' +
          '<div class="flex items-center gap-gutter-sm">' +
            '<img src="/img/logo.png" alt="Brasão Eternos Leitores" class="w-10 h-10 rounded-full object-cover border border-gold-accent">' +
            '<span class="font-title text-title-lg text-light-on-primary">Eternos Leitores</span>' +
          '</div>' +
          '<span class="font-label text-label-md text-light-secondary-container">Boas-vindas</span>' +
        '</div>'
      );
    }

    if (variante === 'admin') {
      var abasAdmin = [
        { href: '/admin/index.html', rotulo: 'Resumo' },
        { href: '/admin/inscritos.html', rotulo: 'Inscritos' },
        { href: '/admin/livros.html', rotulo: 'Livros' },
        { href: '/admin/encontros.html', rotulo: 'Encontros' },
        { href: '/admin/calendario.html', rotulo: 'Calendário' },
        { href: '/admin/blog.html', rotulo: 'Blog' },
        { href: '/admin/comentarios.html', rotulo: 'Comentários para aprovar', badgeComentarios: true },
        { href: '/admin/acervo.html', rotulo: 'Acervo' },
        { href: '/admin/avisos.html', rotulo: 'Avisos no celular' },
        { href: '/admin/redes.html', rotulo: 'Redes' }
      ];
      var subNav = (!carregando && ehAdmin)
        ? (
            '<div class="bg-light-primary-container border-t border-gold-accent/20">' +
              '<div class="max-w-[1160px] mx-auto px-page-margin lg:px-gutter-lg flex items-center gap-gutter-md overflow-x-auto">' +
                abasAdmin.map(function (a) {
                  var ativo = linkAtivo(a.href);
                  var cls = ativo
                    ? 'shrink-0 min-h-[44px] inline-flex items-center gap-1.5 font-label text-label-md text-light-secondary-container underline underline-offset-4'
                    : 'shrink-0 min-h-[44px] inline-flex items-center gap-1.5 font-label text-label-md text-light-on-primary/90 hover:text-light-secondary-container';
                  var badge = a.badgeComentarios
                    ? '<span id="el-badge-comentarios-nav" hidden class="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-mono text-[11px] font-semibold tabular-nums"></span>'
                    : '';
                  return '<a href="' + a.href + '"' + (ativo ? ' aria-current="page"' : '') + ' class="' + cls + '"><span>' + a.rotulo + '</span>' + badge + '</a>';
                }).join('') +
              '</div>' +
            '</div>'
          )
        : '';

      return (
        '<div class="max-w-[1160px] mx-auto px-page-margin lg:px-gutter-lg h-16 flex items-center justify-between gap-gutter-md">' +
          '<a href="/admin/index.html" class="flex items-center gap-gutter-sm min-h-[48px]">' +
            '<img src="/img/logo.png" alt="Brasão Eternos Leitores" class="w-10 h-10 rounded-full object-cover border border-gold-accent">' +
            '<span class="font-title text-title-lg text-light-on-primary">Painel · Eternos Leitores</span>' +
          '</a>' +
          '<div class="flex items-center gap-gutter-sm">' +
            '<a href="/index.html" class="inline-flex items-center min-h-[48px] px-gutter-md rounded-full bg-light-surface-container-lowest/10 text-light-on-primary border border-gold-accent/40 font-label text-label-md hover:bg-burgundy-deep transition-colors">Ver site</a>' +
          '</div>' +
        '</div>' +
        subNav
      );
    }

    var pontoBlog = temPostNovo
      ? '<span class="w-2 h-2 rounded-full bg-light-secondary-container inline-block" aria-label="Post novo"></span>'
      : '';

    var itensNav = [
      { href: '/index.html', rotulo: 'Início', visivel: true },
      { href: '/biblioteca.html', rotulo: 'Leituras do Clube', visivel: EL.modulos.ligado('biblioteca') },
      { href: '/calendario.html', rotulo: 'Calendário', visivel: EL.modulos.ligado('calendario') },
      { href: destinoProtegido('/minha-leitura.html', logado), rotulo: 'Minha leitura', chave: '/minha-leitura.html', visivel: EL.modulos.ligado('leitura') },
      { href: destinoProtegido('/minha-biblioteca.html', logado), rotulo: 'Minha biblioteca', chave: '/minha-biblioteca.html', visivel: Boolean(logado && EL.modulos.ligado('leitura')) },
      { href: '/blog.html', rotulo: 'Novidades', ponto: pontoBlog, visivel: EL.modulos.ligado('blog') },
      { href: '/acervo.html', rotulo: 'Acervo', visivel: Boolean(logado && EL.modulos.ligado('acervo')) },
      { href: destinoProtegido('/perfil.html', logado), rotulo: 'Perfil', chave: '/perfil.html', visivel: true },
      { href: '/admin/index.html', rotulo: 'Painel', visivel: Boolean(!carregando && ehAdmin && EL.modulos.ligado('painel')) }
    ];

    var navHtml = itensNav
      .filter(function (i) { return i.visivel; })
      .map(function (i) {
        var ativo = linkAtivo(i.chave || i.href);
        var cls = ativo
          ? 'inline-flex items-center gap-1.5 font-label text-label-md el-nav-ativo'
          : 'inline-flex items-center gap-1.5 font-label text-label-md text-light-on-primary/90 hover:text-light-secondary-container transition-colors';
        var aria = ativo ? ' aria-current="page"' : '';
        return '<a href="' + i.href + '"' + aria + ' class="' + cls + '"><span>' + i.rotulo + '</span>' + (i.ponto || '') + '</a>';
      })
      .join('');

    var esquerdaHtml = variante === 'voltar-biblioteca'
      ? (
          '<a href="/biblioteca.html" class="lg:hidden inline-flex items-center gap-gutter-xs min-h-[48px] text-light-on-primary">' +
            iconeSvg('arrow_back', 'text-[22px]') +
            '<span class="font-label text-label-lg">Biblioteca</span>' +
          '</a>' +
          '<a href="/index.html" class="hidden lg:flex items-center gap-gutter-sm min-h-[48px]">' +
            '<img src="/img/logo.png" alt="Brasão Eternos Leitores" class="w-10 h-10 rounded-full object-cover border border-gold-accent">' +
            '<span class="font-title text-title-lg text-light-on-primary">Eternos Leitores</span>' +
          '</a>'
        )
      : (
          '<a href="/index.html" class="flex items-center gap-gutter-sm min-h-[48px]">' +
            '<img src="/img/logo.png" alt="Brasão Eternos Leitores" class="w-10 h-10 rounded-full object-cover border border-gold-accent">' +
            '<span class="font-title text-title-lg text-light-on-primary">Eternos Leitores</span>' +
          '</a>'
        );

    var slotContaHtml = '';
    if (!carregando) {
      if (logado) {
        var iniciaisTopo = (EL.formato && EL.formato.iniciaisNome) ? EL.formato.iniciaisNome(nome) : (nome ? nome.charAt(0).toUpperCase() : '?');
        slotContaHtml =
          '<a id="el-topo-conta-btn" href="/perfil.html" class="inline-flex items-center gap-gutter-xs min-h-[48px] px-2.5 pr-3.5 rounded-full bg-light-primary-container text-light-secondary-container border border-gold-accent/40 font-label text-label-md hover:bg-burgundy-deep transition-colors">' +
            '<span id="el-topo-avatar-wrap" class="relative inline-flex items-center justify-center w-[34px] h-[34px] shrink-0">' +
              '<span id="el-topo-avatar-circulo" class="w-[34px] h-[34px] rounded-full overflow-hidden bg-light-primary text-light-on-primary inline-flex items-center justify-center font-headline text-[13px] font-semibold">' +
                '<span id="el-topo-avatar-iniciais">' + escaparHtml(iniciaisTopo) + '</span>' +
              '</span>' +
              '<span id="el-topo-selo-medalha" hidden role="img" aria-label="Eterno Leitor" title="Eterno Leitor" class="absolute -bottom-1 -right-1 w-[19px] h-[19px] rounded-full bg-light-primary flex items-center justify-center">' +
                '<svg class="el-icone w-[15px] h-[15px] text-gold-accent" aria-hidden="true"><use href="/img/icones.svg#workspace_premium"></use></svg>' +
              '</span>' +
            '</span>' +
            '<span class="flex flex-col leading-tight min-w-0">' +
              '<span class="max-w-[120px] truncate">' + escaparHtml(nome) + '</span>' +
              '<span id="el-topo-selo-legenda" hidden class="hidden sm:block text-[12px] leading-none text-gold-accent font-normal">Eterno Leitor</span>' +
            '</span>' +
          '</a>';
      } else {
        slotContaHtml =
          '<a href="/entrar.html" class="inline-flex items-center justify-center min-h-[48px] px-gutter-md rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-md hover:opacity-90 transition-opacity">' +
            '<span>Entrar</span>' +
          '</a>';
      }
    } else {
      slotContaHtml = '<span class="inline-block w-20 min-h-[48px]" aria-hidden="true"></span>';
    }

    var atalhoMobileBlog = EL.modulos.ligado('blog')
      ? ('<a href="/blog.html" class="lg:hidden inline-flex items-center gap-1 min-h-[48px] px-gutter-xs font-label text-label-sm text-light-on-primary/90"><span>Novidades</span>' + pontoBlog + '</a>')
      : '';

    return (
      '<div class="max-w-[1160px] mx-auto px-page-margin lg:px-gutter-lg h-16 flex items-center justify-between gap-gutter-sm">' +
        esquerdaHtml +
        '<nav aria-label="Navegação principal" class="hidden lg:flex items-center gap-gutter-lg">' + navHtml + '</nav>' +
        '<div class="flex items-center gap-gutter-xs">' +
          atalhoMobileBlog +
          slotContaHtml +
        '</div>' +
      '</div>'
    );
  }

  function montarMenuInferior(variante, logado) {
    if (variante === 'voltar-inicio' || variante === 'boas-vindas' || variante === 'admin') {
      return '';
    }
    var itens = [
      { href: '/index.html', rotulo: 'Início', icone: 'home', visivel: true },
      { href: '/biblioteca.html', rotulo: 'Clube', icone: 'auto_stories', ativoExtras: ['/livro.html', '/acervo.html', '/blog.html', '/post.html'], visivel: EL.modulos.ligado('biblioteca') },
      { href: '/calendario.html', rotulo: 'Calendário', icone: 'calendar_month', visivel: EL.modulos.ligado('calendario') },
      { href: destinoProtegido('/minha-leitura.html', logado), chave: '/minha-leitura.html', ativoExtras: ['/minha-biblioteca.html'], rotulo: 'Leituras', icone: 'bookmark', visivel: EL.modulos.ligado('leitura') },
      { href: destinoProtegido('/perfil.html', logado), chave: '/perfil.html', rotulo: 'Perfil', icone: 'person', visivel: true }
    ].filter(function (i) { return i.visivel; });

    var gridCols = itens.length === 5 ? 'grid-cols-5' : (itens.length === 4 ? 'grid-cols-4' : 'grid-cols-3');

    var atualPagina = paginaAtual();
    var links = itens.map(function (i) {
      var ativo = linkAtivo(i.chave || i.href) || (Array.isArray(i.ativoExtras) && i.ativoExtras.indexOf(atualPagina) !== -1);
      var cls = ativo
        ? 'flex flex-col items-center justify-center min-h-[56px] py-gutter-xs text-light-primary'
        : 'flex flex-col items-center justify-center min-h-[56px] py-gutter-xs text-light-on-surface-variant';
      var aria = ativo ? ' aria-current="page"' : '';
      var iconeId = ativo ? (i.icone + '-fill') : i.icone;
      return (
        '<a href="' + i.href + '"' + aria + ' class="' + cls + '">' +
          iconeSvg(iconeId, 'text-[22px]') +
          '<span class="font-label text-label-sm">' + i.rotulo + '</span>' +
        '</a>'
      );
    }).join('');

    return '<div class="grid ' + gridCols + '">' + links + '</div>';
  }

  function montarRedesRodape(configBanco) {
    if (!EL.modulos.ligado('redes') || !configBanco) return '';
    var redes = [
      { chave: 'rede_instagram', nome: 'Instagram', icone: 'instagram' },
      { chave: 'rede_tiktok', nome: 'TikTok', icone: 'tiktok' },
      { chave: 'rede_youtube', nome: 'YouTube', icone: 'youtube' }
    ];
    var links = redes
      .filter(function (r) { return configBanco[r.chave] && String(configBanco[r.chave]).trim(); })
      .map(function (r) {
        return (
          '<a href="' + escaparHtml(configBanco[r.chave].trim()) + '" target="_blank" rel="noopener" aria-label="' + r.nome + ' do Eternos Leitores" class="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container text-light-primary hover:bg-light-secondary-container transition-colors">' +
            iconeSvg(r.icone, 'text-[20px]') +
          '</a>'
        );
      });
    if (links.length === 0) return '';
    return '<div class="flex items-center gap-gutter-sm">' + links.join('') + '</div>';
  }

  function montarRodape(est) {
    var versao = cfg.VERSAO || '1.0.0';
    var linkBlog = (est.logado && EL.modulos.ligado('blog'))
      ? '<a href="/blog.html" class="font-body text-body-sm underline underline-offset-4 hover:text-light-primary">Novidades</a>'
      : '';
    var botaoInstalar = (paginaAtual().indexOf('/admin') !== 0)
      ? '<span data-el-instalar-cartao hidden class="inline-flex items-center gap-gutter-xs"><span class="font-body text-body-sm">Leve o Eternos Leitores no bolso!</span><button type="button" data-el-instalar hidden class="font-body text-body-sm underline underline-offset-4 text-light-primary hover:opacity-80">Instalar app</button></span>'
      : '';
    var redesHtml = montarRedesRodape(est.configBanco);

    return (
      '<div class="flex flex-col sm:flex-row items-center justify-between gap-gutter-md text-light-on-surface-variant">' +
        '<p class="font-body text-body-sm">Desenvolvido por <a href="https://www.instagram.com/o30dsolutions/" target="_blank" rel="noopener" class="underline underline-offset-4 hover:text-light-primary">O30D Solutions</a> · v' + escaparHtml(versao) + '</p>' +
        redesHtml +
        '<div class="flex flex-wrap items-center justify-center gap-gutter-md">' +
          botaoInstalar +
          linkBlog +
          '<a href="/termo.html" class="font-body text-body-sm underline underline-offset-4 hover:text-light-primary">Privacidade e termos</a>' +
        '</div>' +
      '</div>'
    );
  }

  function renderizarLayout() {
    var topo = document.getElementById('el-topo');
    var navInf = document.getElementById('el-menu-inferior');
    var rodape = document.getElementById('el-rodape');
    var variante = document.body.getAttribute('data-variante-topo') || 'padrao';
    var est = EL.sessao ? EL.sessao.estado : { carregando: false, logado: false, temPostNovo: false, configBanco: {} };
    var nome = EL.sessao ? EL.sessao.nomeExibicao() : '';

    if (topo) {
      topo.innerHTML = montarTopo(variante, est, nome);
    }
    if (navInf) {
      var htmlInf = montarMenuInferior(variante, est.logado);
      navInf.innerHTML = htmlInf;
      navInf.hidden = !htmlInf;
    }
    if (rodape) {
      rodape.innerHTML = montarRodape(est);
    }
    if (EL.instalar && EL.instalar.atualizar) {
      EL.instalar.atualizar();
    }
    if (variante === 'admin' && !est.carregando && EL.sessao && EL.sessao.ehAdmin()) {
      atualizarBadgeComentarios();
    }
    if (variante !== 'admin' && !est.carregando && est.logado) {
      var fotoPath = est.membro && est.membro.foto_path ? String(est.membro.foto_path) : '';
      if (fotoPath && EL.supabase && EL.supabase.storage) {
        EL.supabase.storage.from('fotos-perfil').createSignedUrl(fotoPath, 3600).then(function (res) {
          var circulo = document.getElementById('el-topo-avatar-circulo');
          if (!circulo || res.error || !res.data || !res.data.signedUrl) return;
          var img = document.createElement('img');
          img.src = res.data.signedUrl;
          img.alt = '';
          img.className = 'w-full h-full object-cover';
          circulo.innerHTML = '';
          circulo.appendChild(img);
        }).catch(function () {});
      }
      if (EL.selo && EL.selo.carregarMeuSelo) {
        EL.selo.carregarMeuSelo().then(function (s) {
          if (!s || !s.valido) return;
          var btn = document.getElementById('el-topo-conta-btn');
          var circulo = document.getElementById('el-topo-avatar-circulo');
          var medalha = document.getElementById('el-topo-selo-medalha');
          var legenda = document.getElementById('el-topo-selo-legenda');
          if (btn) {
            btn.classList.remove('border', 'border-gold-accent/40');
            btn.classList.add('border-2', 'border-[#FDCE66]');
            btn.style.borderColor = '#FDCE66';
          }
          if (circulo) {
            circulo.style.boxShadow = '0 0 0 2.5px #FDCE66';
          }
          if (medalha) medalha.hidden = false;
          if (legenda) legenda.hidden = false;
        });
      }
    }
  }

  function atualizarBadgeComentarios() {
    if (!EL.supabase || !EL.sessao || !EL.sessao.ehAdmin()) return;
    EL.supabase.rpc('comentarios_para_aprovar').then(function (res) {
      var badge = document.getElementById('el-badge-comentarios-nav');
      if (!badge) return;
      var n = (!res.error && typeof res.data === 'number') ? res.data : 0;
      if (n > 0) {
        var label = n === 1 ? '1 comentário para aprovar' : (n + ' comentários para aprovar');
        badge.textContent = String(n);
        badge.setAttribute('aria-label', label);
        badge.hidden = false;
      } else {
        badge.hidden = true;
      }
    }).catch(function () {});
  }

  document.addEventListener('DOMContentLoaded', function () {
    renderizarLayout();
    if (EL.sessao) {
      EL.sessao.aoMudar(renderizarLayout);
      Promise.all([
        EL.modulos.carregar(),
        EL.sessao.inicializar()
      ]).then(renderizarLayout);
    }
  });

  EL.layout = {
    renderizar: renderizarLayout,
    atualizarBadgeComentarios: atualizarBadgeComentarios
  };
})();
