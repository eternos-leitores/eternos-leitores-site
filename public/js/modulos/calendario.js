(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaCalendario', function () {
      return {
        carregando: true,
        moduloAtivo: true,
        logado: false,
        grupos: [],
        erro: '',

        init: function () {
          var self = this;
          Promise.all([
            EL.modulos.carregar(),
            EL.sessao.inicializar()
          ]).then(function () {
            self.moduloAtivo = EL.modulos.ligado('calendario');
            self.logado = EL.sessao.estado.logado;

            if (!self.moduloAtivo || !EL.configurado || !EL.supabase) {
              self.carregando = false;
              return;
            }

            var consultas = [
              EL.supabase
                .from('encontros')
                .select('id, livro_id, inicio, duracao_min, tipo, titulo, trecho, livros(titulo, slug)')
                .eq('publicado', true)
                .order('inicio', { ascending: true }),
              EL.supabase
                .from('calendario_leitura')
                .select('id, livro_id, data_limite, ate, ate_pagina, livros(titulo, slug, publicado)')
                .order('data_limite', { ascending: true })
            ];

            if (self.logado) {
              consultas.push(EL.supabase.rpc('links_dos_encontros'));
              consultas.push(EL.supabase.rpc('tem_acesso_extras'));
            }

            return Promise.all(consultas).then(function (res) {
              var resEnc = res[0];
              var resCal = res[1];
              var resLinks = res[2] || null;
              var resSelo = res[3] || null;

              if (resEnc.error) throw resEnc.error;
              if (resCal.error) throw resCal.error;

              var temSelo = Boolean(resSelo && !resSelo.error && resSelo.data === true);
              var mapaLinks = {};
              if (resLinks && !resLinks.error && Array.isArray(resLinks.data)) {
                resLinks.data.forEach(function (item) {
                  mapaLinks[item.encontro_id] = { tipo: item.tipo, link: item.link };
                });
              }

              var eventos = [];

              (resEnc.data || []).forEach(function (e) {
                var livroTitulo = e.livros && e.livros.titulo ? e.livros.titulo : '';
                var livroSlug = e.livros && e.livros.slug ? e.livros.slug : '';
                var infoLink = mapaLinks[e.id] || null;
                var linkReuniao = infoLink ? infoLink.link : '';
                var tipoLink = infoLink ? infoLink.tipo : '';
                var d = EL.formato.paraDate(e.inicio);
                eventos.push({
                  chaveUnica: 'enc-' + e.id,
                  encontroId: e.id,
                  ordemMs: d ? d.getTime() : 0,
                  mesChave: EL.formato.chaveMes(e.inicio),
                  mesTitulo: EL.formato.mesAno(e.inicio),
                  ehEncontro: true,
                  ehExtra: e.tipo === 'extra_pagantes',
                  dataTexto: EL.formato.dataEncontroCompleta(e.inicio),
                  titulo: (e.titulo && e.titulo.trim()) ? e.titulo.trim() : ('Encontro' + (livroTitulo ? ' — ' + livroTitulo : '')),
                  subtitulo: e.trecho ? ('Trecho combinado: ' + e.trecho) : 'Encontro ao vivo do clube',
                  livroTitulo: livroTitulo,
                  livroHref: livroSlug ? ('/livro.html?l=' + encodeURIComponent(livroSlug)) : '',
                  temLivroHref: Boolean(livroSlug),
                  mostrarBotaoMeet: Boolean(self.logado && tipoLink === 'meet' && linkReuniao),
                  mostrarBotaoYoutube: Boolean(self.logado && tipoLink === 'youtube' && linkReuniao),
                  mostrarConviteSelo: Boolean(self.logado && tipoLink === 'youtube' && !temSelo),
                  linkReuniao: linkReuniao,
                  googleAgendaHref: EL.formato.urlGoogleAgenda(e),
                  mostrarAvisoLogin: !self.logado,
                  encontroBruto: e
                });
              });

              (resCal.data || []).forEach(function (c) {
                if (c.livros && c.livros.publicado === false) return;
                var livroTitulo = c.livros && c.livros.titulo ? c.livros.titulo : '';
                var livroSlug = c.livros && c.livros.slug ? c.livros.slug : '';
                var d = EL.formato.paraDate(c.data_limite);
                eventos.push({
                  chaveUnica: 'cal-' + c.id,
                  ordemMs: d ? d.getTime() : 0,
                  mesChave: EL.formato.chaveMes(c.data_limite),
                  mesTitulo: EL.formato.mesAno(c.data_limite),
                  ehEncontro: false,
                  ehExtra: false,
                  dataTexto: EL.formato.dataSomenteDia(c.data_limite),
                  titulo: 'Prazo de leitura' + (livroTitulo ? ' — ' + livroTitulo : ''),
                  subtitulo: c.ate + (c.ate_pagina ? (' (até pág. ' + c.ate_pagina + ')') : ''),
                  livroTitulo: livroTitulo,
                  livroHref: livroSlug ? ('/livro.html?l=' + encodeURIComponent(livroSlug)) : '',
                  temLivroHref: Boolean(livroSlug),
                  mostrarBotaoMeet: false,
                  mostrarBotaoYoutube: false,
                  mostrarConviteSelo: false,
                  linkReuniao: '',
                  googleAgendaHref: '',
                  mostrarAvisoLogin: false,
                  encontroBruto: null
                });
              });

              eventos.sort(function (a, b) {
                return a.ordemMs - b.ordemMs;
              });

              var gruposMapa = {};
              var listaGrupos = [];
              eventos.forEach(function (ev) {
                var k = ev.mesChave || 'outros';
                if (!gruposMapa[k]) {
                  gruposMapa[k] = {
                    chave: k,
                    titulo: ev.mesTitulo || 'Agenda',
                    itens: []
                  };
                  listaGrupos.push(gruposMapa[k]);
                }
                gruposMapa[k].itens.push(ev);
              });

              self.grupos = listaGrupos;
              self.carregando = false;
              setTimeout(function () {
                if (EL.presenca && EL.presenca.atualizarTodos) EL.presenca.atualizarTodos();
              }, 0);
            });
          }).catch(function (err) {
            self.erro = EL.traduzirErro(err);
            self.carregando = false;
          });
        },

        entrarParaVerLinkHref: function () {
          return '/entrar.html?volta=' + encodeURIComponent('/calendario.html');
        },
        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; },
        mostrarVazio: function () { return !this.carregando && this.moduloAtivo && !this.erro && this.grupos.length === 0; },
        mostrarGrupos: function () { return !this.carregando && this.moduloAtivo && this.grupos.length > 0; },
        temErro: function () { return Boolean(this.erro); }
      };
    });
  });
})();
