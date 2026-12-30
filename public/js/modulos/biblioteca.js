(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  function rotuloCapaFonte(fonte) {
    if (fonte === 'google_books') return 'Capa: Google Books';
    if (fonte === 'open_library') return 'Capa: Open Library';
    return '';
  }

  var MESES_MINUSCULOS = [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
  ];

  function rotuloMesLeitura(isoDate) {
    var m = String(isoDate || '').match(/^(\d{4})-(\d{2})/);
    if (!m) return '';
    var idx = parseInt(m[2], 10) - 1;
    if (idx < 0 || idx > 11) return '';
    return 'Leitura de ' + MESES_MINUSCULOS[idx] + ' de ' + m[1];
  }

  function formatarMediaCartao(valor) {
    return String(Number(valor).toFixed(1)).replace('.', ',').replace(/,0$/, '');
  }

  function gerarEstrelasCartao(media) {
    var nota = Math.round(Number(media) || 0);
    var s = '';
    for (var i = 1; i <= 5; i++) s += (i <= nota ? '★' : '☆');
    return s;
  }

  function montarLivroView(livro, mesRotulo, situacaoMes, infoNota) {
    var temCapa = Boolean(livro.capa_url && String(livro.capa_url).trim());
    var ehAtual = situacaoMes ? (situacaoMes === 'atual') : (livro.situacao === 'atual');
    var labelMes = mesRotulo || rotuloMesLeitura(livro.mes_leitura);
    var temNota = Boolean(infoNota && Number(infoNota.total) >= 1);
    var mediaFmt = temNota ? formatarMediaCartao(infoNota.media) : '';
    var totalNum = temNota ? Number(infoNota.total) : 0;
    return Object.assign({}, livro, {
      href: '/livro.html?l=' + encodeURIComponent(livro.slug),
      mesRotulo: labelMes,
      temCapa: temCapa,
      semCapa: !temCapa,
      capaCredito: rotuloCapaFonte(livro.capa_fonte),
      paginasTexto: livro.paginas ? (livro.paginas + ' páginas') : 'Páginas a definir',
      rotuloCard: ehAtual ? 'Livro do mês' : labelMes,
      ehAtual: ehAtual,
      temMesNaoAtual: !ehAtual && Boolean(labelMes),
      temNota: temNota,
      notaLabel: temNota ? ('Nota ' + mediaFmt + ' de 5') : '',
      notaEstrelas: temNota ? gerarEstrelasCartao(infoNota.media) : '',
      notaTexto: temNota ? (mediaFmt + ' de 5 · ' + (totalNum === 1 ? '1 avaliação' : (totalNum + ' avaliações'))) : ''
    });
  }

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaInicio', function () {
      return {
        carregando: true,
        logado: false,
        temPostNovo: false,
        destaque: null,
        livroAtual: null,
        proximoEncontro: null,
        livrosSemestre: [],
        anoLeituras: 2027,
        ultimoPost: null,
        playlistItem: null,
        videosRecentes: [],
        incorporacoesGerais: [],
        feedItens: [],

        init: function () {
          var self = this;
          Promise.all([
            EL.modulos.carregar(),
            EL.sessao.inicializar()
          ]).then(function () {
            self.logado = EL.sessao.estado.logado;
            self.temPostNovo = Boolean(EL.sessao.estado.temPostNovo);

            var cfgBanco = EL.sessao.estado.configBanco || {};
            if (EL.modulos.ligado('redes') && cfgBanco.youtube_playlist_inicio) {
              var pInfo = EL.incorporar.analisarPlaylist(cfgBanco.youtube_playlist_inicio);
              if (pInfo) {
                self.playlistItem = EL.redes.normalizarItem('playlist-inicio', pInfo, 'Playlist do clube no YouTube', 'Toque para abrir a playlist');
              }
            }

            if (!EL.configurado || !EL.supabase) {
              self.carregando = false;
              return;
            }

            var agoraIso = new Date().toISOString();
            var promessas = [
              EL.supabase
                .from('livros')
                .select('id, slug, titulo, autor, editora, paginas, capa_url, capa_fonte, sinopse, situacao, ordem, semestre, mes_leitura')
                .eq('publicado', true)
                .order('mes_leitura', { ascending: true, nullsFirst: false })
                .order('ordem', { ascending: true })
                .order('id', { ascending: true }),
              EL.supabase
                .from('livros_mes')
                .select('id, mes_leitura, situacao_mes'),
              EL.supabase
                .from('encontros')
                .select('id, livro_id, inicio, duracao_min, tipo, titulo, trecho')
                .eq('publicado', true)
                .eq('tipo', 'mensal_aberto')
                .gte('inicio', agoraIso)
                .order('inicio', { ascending: true })
                .limit(1),
              EL.modulos.ligado('blog')
                ? EL.supabase
                    .from('posts')
                    .select('id, slug, titulo, resumo, visibilidade, publicado_em')
                    .eq('publicado', true)
                    .lte('publicado_em', agoraIso)
                    .order('publicado_em', { ascending: false })
                    .limit(1)
                : Promise.resolve({ data: [] }),
              EL.redes ? EL.redes.carregarIncorporacoes(null) : Promise.resolve([]),
              EL.redes ? EL.redes.carregarVideosRecentes() : Promise.resolve([]),
              EL.redes ? EL.redes.carregarFeedRedes() : Promise.resolve([]),
              EL.supabase
                .from('destaque_inicio')
                .select('titulo, texto, foto_path, video_path, foto_alt')
                .eq('id', 1)
                .maybeSingle(),
              EL.supabase.rpc('medias_dos_livros')
            ];

            return Promise.all(promessas).then(function (res) {
              var resLivros = res[0];
              var resLivrosMes = res[1];
              var resEnc = res[2];
              var resPosts = res[3];
              self.incorporacoesGerais = res[4] || [];
              self.videosRecentes = res[5] || [];
              self.feedItens = res[6] || [];
              var resDest = res[7];
              var resMedias = res[8];
              if (resDest && !resDest.error && resDest.data) {
                self.destaque = resDest.data;
                setTimeout(function () {
                  if (EL.destaqueVideo && EL.destaqueVideo.montar) {
                    EL.destaqueVideo.montar(resDest.data);
                  }
                }, 0);
              }

              var mapaMedias = {};
              if (resMedias && !resMedias.error && Array.isArray(resMedias.data)) {
                resMedias.data.forEach(function (rm) {
                  mapaMedias[rm.livro_id] = rm;
                });
              }

              var mapaMes = {};
              if (resLivrosMes && !resLivrosMes.error && Array.isArray(resLivrosMes.data)) {
                resLivrosMes.data.forEach(function (rm) {
                  mapaMes[rm.id] = rm.situacao_mes;
                });
              }

              if (!resLivros.error && Array.isArray(resLivros.data)) {
                var lista = resLivros.data.map(function (l) {
                  return montarLivroView(l, '', mapaMes[l.id], mapaMedias[l.id]);
                });
                self.livroAtual = lista.find(function (l) { return l.ehAtual; }) || null;

                // Revisão 50: ano atual de Brasília se houver livro publicado nele; senão, o primeiro ano seguinte que tiver.
                var anoAtualBr = parseInt(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 4), 10);
                var anosComLivros = {};
                lista.forEach(function (l) {
                  var m = String(l.mes_leitura || '').match(/^(\d{4})-(\d{2})/);
                  if (m) anosComLivros[parseInt(m[1], 10)] = true;
                });
                var anosOrd = Object.keys(anosComLivros).map(Number).sort(function (a, b) { return a - b; });
                var anoAlvo = anoAtualBr;
                if (anosComLivros[anoAtualBr]) {
                  anoAlvo = anoAtualBr;
                } else {
                  var proximo = anosOrd.find(function (a) { return a > anoAtualBr; });
                  anoAlvo = proximo || (anosOrd.length > 0 ? anosOrd[0] : anoAtualBr);
                }
                self.anoLeituras = anoAlvo;
                self.livrosSemestre = lista.filter(function (l) {
                  return String(l.mes_leitura || '').slice(0, 4) === String(anoAlvo);
                });
              }
              if (!resEnc.error && Array.isArray(resEnc.data) && resEnc.data.length > 0) {
                var e = resEnc.data[0];
                self.proximoEncontro = {
                  id: e.id,
                  diaTexto: EL.formato.dataSomenteDia(e.inicio),
                  horaTexto: EL.formato.horaBrasilia(e.inicio),
                  titulo: e.titulo || 'Encontro mensal do clube',
                  trecho: e.trecho || ''
                };
                setTimeout(function () {
                  if (EL.presenca && EL.presenca.atualizarTodos) EL.presenca.atualizarTodos();
                }, 0);
              }
              if (resPosts && !resPosts.error && Array.isArray(resPosts.data) && resPosts.data.length > 0) {
                var p = resPosts.data[0];
                self.ultimoPost = {
                  titulo: p.titulo,
                  resumo: p.resumo || '',
                  dataTexto: EL.formato.dataSomenteDia(p.publicado_em),
                  href: '/post.html?p=' + encodeURIComponent(p.slug)
                };
              }
              self.carregando = false;
            });
          }).catch(function () {
            self.carregando = false;
          });
        },

        ocultarCapaLivro: function (livro) {
          var alvo = (livro && livro.id !== undefined) ? livro : this.livro;
          if (alvo) {
            alvo.temCapa = false;
            alvo.semCapa = true;
          }
        },
        ocultarCapaLivroAtual: function () {
          if (this.livroAtual) {
            this.livroAtual.temCapa = false;
            this.livroAtual.semCapa = true;
          }
        },

        abrirMidia: function (evento) {
          if (EL.redes && this.item) EL.redes.abrirCartao(this.item, evento);
        },
        abrirPlaylist: function (evento) {
          if (EL.redes && this.playlistItem) EL.redes.abrirCartao(this.playlistItem, evento);
        },

        ctaPrincipalHref: function () {
          return this.logado ? '/minha-leitura.html' : '/entrar.html';
        },
        ctaPrincipalTexto: function () {
          return this.logado ? 'Minhas leituras' : 'Inscrever-se';
        },
        deslogado: function () { return !this.logado; },
        destaqueTitulo: function () {
          return (this.destaque && this.destaque.titulo) ? this.destaque.titulo : 'Um lugar acolhedor para ler e conversar sem pressa.';
        },
        destaqueTexto: function () {
          return (this.destaque && this.destaque.titulo && this.destaque.texto)
            ? this.destaque.texto
            : 'Olá, eu sou a Karoline. No Eternos Leitores, escolhemos grandes livros para ler juntos ao longo do mês, com metas suaves e um encontro ao vivo para trocar impressões com calma.';
        },
        destaqueFotoUrl: function () {
          if (!this.destaque || !EL.fotos) return '';
          var path = this.destaque.foto_path || '';
          return path ? EL.fotos.urlPublicaSite(path) : '';
        },
        destaqueFotoAlt: function () {
          return (this.destaque && (this.destaque.foto_alt || this.destaque.titulo)) || 'Clube Eternos Leitores';
        },
        temDestaqueFoto: function () { return Boolean(this.destaqueFotoUrl()); },
        semDestaqueFoto: function () { return !this.destaqueFotoUrl(); },
        temLivroAtual: function () { return Boolean(this.livroAtual); },
        semLivroAtual: function () { return !this.livroAtual; },
        livroAtualHref: function () { return this.livroAtual ? this.livroAtual.href : '/biblioteca.html'; },
        livroAtualTemCapa: function () { return Boolean(this.livroAtual && this.livroAtual.temCapa); },
        livroAtualSemCapa: function () { return Boolean(this.livroAtual && !this.livroAtual.temCapa); },
        livroAtualTemCredito: function () { return Boolean(this.livroAtual && this.livroAtual.capaCredito); },
        livroAtualCredito: function () { return this.livroAtual ? this.livroAtual.capaCredito : ''; },
        livroAtualTitulo: function () { return this.livroAtual ? this.livroAtual.titulo : ''; },
        livroAtualAutor: function () { return this.livroAtual ? this.livroAtual.autor : ''; },
        livroAtualTemNota: function () { return Boolean(this.livroAtual && this.livroAtual.temNota); },
        livroAtualNotaLabel: function () { return this.livroAtual ? this.livroAtual.notaLabel : ''; },
        livroAtualNotaEstrelas: function () { return this.livroAtual ? this.livroAtual.notaEstrelas : ''; },
        livroAtualNotaTexto: function () { return this.livroAtual ? this.livroAtual.notaTexto : ''; },
        livroAtualSinopse: function () { return this.livroAtual ? this.livroAtual.sinopse : ''; },
        temProximoEncontro: function () { return Boolean(this.proximoEncontro); },
        semProximoEncontro: function () { return !this.proximoEncontro; },
        classeProximoEncontro: function () {
          var base = 'bg-light-primary-container text-light-on-primary-container rounded-lg p-gutter-lg flex flex-col justify-between gap-gutter-md';
          return (this.livroAtual ? 'lg:col-span-5 ' : 'lg:col-span-12 ') + base;
        },
        tituloListaLivros: function () { return 'Leituras de ' + this.anoLeituras; },
        temLivrosSemestre: function () { return this.livrosSemestre.length > 0; },
        temUltimoPost: function () { return Boolean(this.ultimoPost); },
        ultimoPostData: function () { return this.ultimoPost ? this.ultimoPost.dataTexto : ''; },
        ultimoPostTitulo: function () { return this.ultimoPost ? this.ultimoPost.titulo : ''; },
        ultimoPostTemResumo: function () { return Boolean(this.ultimoPost && this.ultimoPost.resumo); },
        ultimoPostResumo: function () { return this.ultimoPost ? this.ultimoPost.resumo : ''; },
        ultimoPostHref: function () { return this.ultimoPost ? this.ultimoPost.href : '/blog.html'; },
        temPlaylist: function () { return Boolean(this.playlistItem); },
        playlistFechada: function () { return Boolean(this.playlistItem && this.playlistItem.fechado); },
        temVideosRecentes: function () { return this.videosRecentes.length > 0; },
        temIncorporacoesGerais: function () { return this.incorporacoesGerais.length > 0; },
        temFeedItens: function () { return this.feedItens.length > 0; }
      };
    });

    Alpine.data('paginaBiblioteca', function () {
      return {
        carregando: true,
        moduloAtivo: true,
        livros: [],
        meses: [],
        filtroMes: 'todos',
        erro: '',

        init: function () {
          var self = this;
          Promise.all([
            EL.modulos.carregar(),
            EL.sessao.inicializar()
          ]).then(function () {
            self.moduloAtivo = EL.modulos.ligado('biblioteca');
            if (!self.moduloAtivo || !EL.configurado || !EL.supabase) {
              self.carregando = false;
              return;
            }
            return Promise.all([
              EL.supabase
                .from('livros')
                .select('id, slug, titulo, autor, editora, paginas, capa_url, capa_fonte, semestre, ordem, situacao, mes_leitura')
                .eq('publicado', true)
                .order('mes_leitura', { ascending: true, nullsFirst: false })
                .order('ordem', { ascending: true })
                .order('id', { ascending: true }),
              EL.supabase
                .from('livros_mes')
                .select('id, mes_leitura, situacao_mes'),
              EL.supabase.rpc('medias_dos_livros')
            ]).then(function (res) {
              var resLivros = res[0];
              var resLivrosMes = res[1];
              var resMediasBib = res[2];
              if (resLivros.error) {
                self.erro = EL.traduzirErro(resLivros.error);
                self.carregando = false;
                return;
              }
              var mapaMediasBib = {};
              if (resMediasBib && !resMediasBib.error && Array.isArray(resMediasBib.data)) {
                resMediasBib.data.forEach(function (rm) {
                  mapaMediasBib[rm.livro_id] = rm;
                });
              }
              var mapaMesBib = {};
              if (resLivrosMes && !resLivrosMes.error && Array.isArray(resLivrosMes.data)) {
                resLivrosMes.data.forEach(function (rm) {
                  mapaMesBib[rm.id] = rm.situacao_mes;
                });
              }
              // Revisão 45: meses vêm exclusivamente da lista de livros publicados (mes_leitura).
              var listaMeses = [];
              var vistos = {};
              var livrosViews = (resLivros.data || []).map(function (l) {
                var chave = '';
                var nome = '';
                if (l.mes_leitura) {
                  var m = String(l.mes_leitura).match(/^(\d{4})-(\d{2})/);
                  if (m) {
                    chave = m[1] + '-' + m[2];
                    nome = EL.formato.nomeMes(m[1] + '-' + m[2] + '-01T12:00:00Z');
                    if (nome && !vistos[chave]) {
                      vistos[chave] = true;
                      listaMeses.push({ chave: chave, nome: nome });
                    }
                  }
                }
                var v = montarLivroView(l, '', mapaMesBib[l.id], mapaMediasBib[l.id]);
                v.mesChave = chave;
                return v;
              });
              listaMeses.sort(function (a, b) {
                return a.chave < b.chave ? -1 : (a.chave > b.chave ? 1 : 0);
              });
              self.meses = listaMeses;
              self.livros = livrosViews;
              self.carregando = false;
            });
          }).catch(function (err) {
            self.erro = EL.traduzirErro(err);
            self.carregando = false;
          });
        },

        ocultarCapaLivro: function (livro) {
          var alvo = (livro && livro.id !== undefined) ? livro : this.livro;
          if (alvo) {
            alvo.temCapa = false;
            alvo.semCapa = true;
          }
        },
        livrosFiltrados: function () {
          if (this.filtroMes === 'todos') return this.livros;
          var alvo = this.filtroMes;
          return this.livros.filter(function (l) { return l.mesChave === alvo; });
        },
        selecionarTodosMeses: function () {
          this.filtroMes = 'todos';
        },
        classeBotaoTodos: function () {
          return this.classeBotaoFiltro('todos');
        },
        selecionarMesItem: function () {
          if (this.m) this.filtroMes = this.m.chave;
        },
        classeBotaoMesItem: function () {
          return this.m ? this.classeBotaoFiltro(this.m.chave) : '';
        },
        selecionarMes: function (chave) {
          this.filtroMes = chave;
        },
        classeBotaoFiltro: function (chave) {
          if (this.filtroMes === chave) {
            return 'min-h-[48px] px-gutter-md rounded-full bg-light-primary text-light-on-primary font-label text-label-md shrink-0 transition-colors';
          }
          return 'min-h-[48px] px-gutter-md rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant font-label text-label-md shrink-0 hover:bg-light-surface-container transition-colors';
        },
        temMeses: function () { return this.meses.length > 0; },
        temLivros: function () { return this.livros.length > 0; },
        mostrarVazio: function () { return !this.carregando && this.moduloAtivo && !this.erro && this.livros.length === 0; },
        mostrarLista: function () { return !this.carregando && this.moduloAtivo && this.livros.length > 0; },
        temErro: function () { return Boolean(this.erro); },
        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; }
      };
    });

    Alpine.data('paginaLivro', function () {
      return {
        carregando: true,
        logado: false,
        moduloLeituraAtivo: true,
        livro: null,
        leitura: null,
        calendario: [],
        incorporacoes: [],
        paginaInput: '0',
        salvando: false,
        erro: '',
        erroLeitura: '',
        mensagemLeitura: '',

        init: function () {
          var self = this;
          var params = new URLSearchParams(window.location.search);
          var slug = (params.get('l') || '').trim();

          Promise.all([
            EL.modulos.carregar(),
            EL.sessao.inicializar()
          ]).then(function () {
            self.logado = EL.sessao.estado.logado;
            self.moduloLeituraAtivo = EL.modulos.ligado('leitura');

            if (!slug) {
              self.erro = 'Livro não informado.';
              self.carregando = false;
              return;
            }
            if (!EL.configurado || !EL.supabase) {
              self.erro = 'A biblioteca ainda não está conectada ao banco de dados.';
              self.carregando = false;
              return;
            }

            return EL.supabase
              .from('livros')
              .select('id, slug, titulo, autor, editora, paginas, capa_url, capa_fonte, sinopse, sinopse_fonte, link_amazon, link_afiliado, semestre, situacao')
              .eq('slug', slug)
              .eq('publicado', true)
              .maybeSingle()
              .then(function (resLivro) {
                if (resLivro.error) throw resLivro.error;
                if (!resLivro.data) {
                  self.erro = 'Livro não encontrado.';
                  self.carregando = false;
                  return;
                }
                var l = resLivro.data;
                var temCapa = Boolean(l.capa_url && String(l.capa_url).trim());
                var capaCredito = rotuloCapaFonte(l.capa_fonte);
                self.livro = Object.assign({}, l, {
                  temCapa: temCapa,
                  semCapa: !temCapa,
                  capaCredito: capaCredito,
                  temCreditoCapa: temCapa && Boolean(capaCredito),
                  sinopseTexto: l.sinopse || 'Sinopse em preparação.',
                  ehAtual: l.situacao === 'atual',
                  temAmazon: Boolean(l.link_amazon && String(l.link_amazon).trim()),
                  rotuloAmazon: l.link_afiliado ? 'Comprar na Amazon (link de afiliado)' : 'Comprar na Amazon',
                  relAmazon: l.link_afiliado ? 'sponsored noopener' : 'noopener',
                  metaLinha: [l.autor, l.editora, l.paginas ? (l.paginas + ' páginas') : ''].filter(Boolean).join(' · ')
                });
                document.title = l.titulo + ' — Eternos Leitores';

                var consultas = [
                  EL.supabase
                    .from('calendario_leitura')
                    .select('id, data_limite, ate, ate_pagina')
                    .eq('livro_id', l.id)
                    .order('data_limite', { ascending: true }),
                  EL.redes ? EL.redes.carregarIncorporacoes(l.id) : Promise.resolve([])
                ];
                if (self.logado && EL.sessao.estado.usuario) {
                  consultas.push(
                    EL.supabase
                      .from('leituras')
                      .select('livro_id, situacao, pagina_atual, atualizado_em')
                      .eq('membro_id', EL.sessao.estado.usuario.id)
                      .eq('livro_id', l.id)
                      .maybeSingle()
                  );
                }
                return Promise.all(consultas).then(function (resExtra) {
                  var resCal = resExtra[0];
                  self.incorporacoes = resExtra[1] || [];
                  if (!resCal.error && Array.isArray(resCal.data)) {
                    self.calendario = resCal.data.map(function (c) {
                      return {
                        id: c.id,
                        dataTexto: EL.formato.dataCurta(c.data_limite),
                        ate: c.ate,
                        atePaginaTexto: c.ate_pagina ? ('Até pág. ' + c.ate_pagina) : ''
                      };
                    });
                  }
                  if (resExtra[2] && !resExtra[2].error && resExtra[2].data) {
                    self.leitura = resExtra[2].data;
                    self.paginaInput = String(resExtra[2].data.pagina_atual || 0);
                  }
                  self.carregando = false;
                });
              });
          }).catch(function (err) {
            self.erro = EL.traduzirErro(err);
            self.carregando = false;
          });
        },

        ocultarCapaLivro: function () {
          if (this.livro) {
            this.livro.temCapa = false;
            this.livro.semCapa = true;
            this.livro.temCreditoCapa = false;
          }
        },

        abrirMidia: function (evento) {
          if (EL.redes && this.item) EL.redes.abrirCartao(this.item, evento);
        },

        enviarRegistro: function (paginaNum, situacaoOpcional) {
          this.erroLeitura = '';
          this.mensagemLeitura = '';
          if (!this.livro || !EL.supabase) return;
          if (!this.logado) {
            window.location.href = this.entrarParaLerHref();
            return;
          }
          var pag = parseInt(String(paginaNum), 10);
          if (isNaN(pag)) {
            this.erroLeitura = 'Digite um número de página válido.';
            return;
          }

          this.salvando = true;
          var self = this;
          EL.supabase.rpc('registrar_leitura', {
            p_livro_id: this.livro.id,
            p_pagina: pag,
            p_situacao: situacaoOpcional || null
          }).then(function (res) {
            self.salvando = false;
            if (res.error) {
              self.erroLeitura = EL.traduzirErro(res.error);
              return;
            }
            self.leitura = res.data;
            self.paginaInput = String(res.data.pagina_atual);
            self.mensagemLeitura = res.data.situacao === 'concluido'
              ? 'Leitura marcada como concluída.'
              : (res.data.situacao === 'abandonado' ? 'Livro marcado como abandonado.' : 'Página atual salva.');
          }).catch(function (err) {
            self.salvando = false;
            self.erroLeitura = EL.traduzirErro(err);
          });
        },

        salvarPagina: function () {
          this.enviarRegistro(this.paginaInput, null);
        },
        marcarLendo: function () {
          var atual = this.leitura ? this.leitura.pagina_atual : 0;
          this.enviarRegistro(atual, 'lendo');
        },
        marcarConcluido: function () {
          var pagFinal = (this.livro && this.livro.paginas) ? this.livro.paginas : (parseInt(this.paginaInput, 10) || 0);
          this.enviarRegistro(pagFinal, 'concluido');
        },
        marcarAbandonado: function () {
          var atual = this.leitura ? this.leitura.pagina_atual : (parseInt(this.paginaInput, 10) || 0);
          this.enviarRegistro(atual, 'abandonado');
        },

        livroTemPaginas: function () {
          return Boolean(this.livro && this.livro.paginas && this.livro.paginas > 0);
        },
        porcentagem: function () {
          if (!this.livroTemPaginas() || !this.leitura) return 0;
          return EL.formato.porcentagemLeitura(this.leitura.pagina_atual, this.livro.paginas);
        },
        porcentagemTexto: function () {
          return this.livroTemPaginas() ? (this.porcentagem() + '%') : '';
        },
        progressoTopoTexto: function () {
          if (this.livroTemPaginas()) return this.porcentagem() + '%';
          if (this.leitura) return 'pág. ' + (this.leitura.pagina_atual || 0);
          return '';
        },
        rotuloSituacao: function () {
          if (!this.leitura) return 'Não iniciado';
          if (this.leitura.situacao === 'concluido') return 'Concluído';
          if (this.leitura.situacao === 'abandonado') return 'Abandonado';
          return 'Em leitura';
        },
        classeProgresso: function () {
          if (this.leitura && this.leitura.situacao === 'concluido') {
            return 'el-progresso el-progresso-concluido';
          }
          return 'el-progresso';
        },
        entrarParaLerHref: function () {
          return '/entrar.html?volta=' + encodeURIComponent(window.location.pathname + window.location.search);
        },
        temErro: function () { return Boolean(this.erro); },
        temLivro: function () { return !this.carregando && Boolean(this.livro); },
        deslogado: function () { return !this.logado; },
        destaqueTitulo: function () {
          return (this.destaque && this.destaque.titulo) ? this.destaque.titulo : 'Um lugar acolhedor para ler e conversar sem pressa.';
        },
        destaqueTexto: function () {
          return (this.destaque && this.destaque.titulo && this.destaque.texto)
            ? this.destaque.texto
            : 'Olá, eu sou a Karoline. No Eternos Leitores, escolhemos grandes livros para ler juntos ao longo do mês, com metas suaves e um encontro ao vivo para trocar impressões com calma.';
        },
        destaqueFotoUrl: function () {
          if (!this.destaque || !EL.fotos) return '';
          var path = this.destaque.foto_path || '';
          return path ? EL.fotos.urlPublicaSite(path) : '';
        },
        destaqueFotoAlt: function () {
          return (this.destaque && (this.destaque.foto_alt || this.destaque.titulo)) || 'Clube Eternos Leitores';
        },
        temDestaqueFoto: function () { return Boolean(this.destaqueFotoUrl()); },
        semDestaqueFoto: function () { return !this.destaqueFotoUrl(); },
        temCalendario: function () { return this.calendario.length > 0; },
        semCalendario: function () { return this.calendario.length === 0; },
        temIncorporacoes: function () { return this.incorporacoes.length > 0; },
        temErroLeitura: function () { return Boolean(this.erroLeitura); },
        temMensagemLeitura: function () { return Boolean(this.mensagemLeitura); }
      };
    });
  });
})();
