(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  function rotuloVisibilidade(v) {
    if (v === 'membros') return 'Membros';
    if (v === 'extras') return 'Extras';
    return '';
  }

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaBlog', function () {
      return {
        carregando: true,
        moduloAtivo: true,
        posts: [],
        erro: '',

        init: function () {
          var self = this;
          Promise.all([
            EL.modulos.carregar(),
            EL.sessao.inicializar()
          ]).then(function () {
            self.moduloAtivo = EL.modulos.ligado('blog');
            if (!self.moduloAtivo || !EL.configurado || !EL.supabase) {
              self.carregando = false;
              return;
            }
            if (EL.sessao.estado.logado) {
              EL.sessao.marcarPostsVistos();
            }
            return EL.supabase
              .from('posts')
              .select('id, slug, titulo, resumo, capa_url, visibilidade, publicado_em')
              .eq('publicado', true)
              .lte('publicado_em', new Date().toISOString())
              .order('publicado_em', { ascending: false })
              .then(function (res) {
                if (res.error) throw res.error;
                self.posts = (res.data || []).map(function (p) {
                  return Object.assign({}, p, {
                    href: '/post.html?p=' + encodeURIComponent(p.slug),
                    dataTexto: EL.formato.dataSomenteDia(p.publicado_em),
                    etiqueta: rotuloVisibilidade(p.visibilidade),
                    temEtiqueta: p.visibilidade !== 'publico',
                    temCapa: Boolean(p.capa_url && String(p.capa_url).trim())
                  });
                });
                self.carregando = false;
              });
          }).catch(function (err) {
            self.erro = EL.traduzirErro(err);
            self.carregando = false;
          });
        },

        ocultarCapa: function (post) {
          var alvo = (post && post.id !== undefined) ? post : this.post;
          if (alvo) alvo.temCapa = false;
        },

        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; },
        mostrarVazio: function () { return !this.carregando && this.moduloAtivo && !this.erro && this.posts.length === 0; },
        mostrarLista: function () { return !this.carregando && this.moduloAtivo && this.posts.length > 0; },
        temErro: function () { return Boolean(this.erro); }
      };
    });

    Alpine.data('paginaPost', function () {
      return {
        carregando: true,
        moduloAtivo: true,
        logado: false,
        post: null,
        corpoHtml: '',
        midiaItem: null,
        restritoMembros: false,
        naoEncontrado: false,
        erro: '',

        init: function () {
          var self = this;
          var params = new URLSearchParams(window.location.search);
          var slug = (params.get('p') || '').trim();

          Promise.all([
            EL.modulos.carregar(),
            EL.sessao.inicializar()
          ]).then(function () {
            self.moduloAtivo = EL.modulos.ligado('blog');
            self.logado = EL.sessao.estado.logado;
            if (!self.moduloAtivo) {
              self.carregando = false;
              return;
            }
            if (!slug) {
              self.naoEncontrado = true;
              self.carregando = false;
              return;
            }
            if (!EL.configurado || !EL.supabase) {
              self.naoEncontrado = true;
              self.carregando = false;
              return;
            }
            if (self.logado) {
              EL.sessao.marcarPostsVistos();
            }

            return EL.supabase
              .from('posts')
              .select('id, slug, titulo, resumo, corpo, capa_url, midia_url, visibilidade, publicado_em')
              .eq('slug', slug)
              .eq('publicado', true)
              .lte('publicado_em', new Date().toISOString())
              .maybeSingle()
              .then(function (res) {
                if (res.error) throw res.error;
                if (!res.data) {
                  if (!self.logado) {
                    self.restritoMembros = true;
                  } else {
                    self.naoEncontrado = true;
                  }
                  self.carregando = false;
                  return;
                }
                var p = res.data;
                self.post = Object.assign({}, p, {
                  dataTexto: EL.formato.dataSomenteDia(p.publicado_em),
                  etiqueta: rotuloVisibilidade(p.visibilidade),
                  temEtiqueta: p.visibilidade !== 'publico',
                  temCapa: Boolean(p.capa_url && String(p.capa_url).trim())
                });
                document.title = p.titulo + ' — Eternos Leitores';
                self.corpoHtml = EL.markdown.converterSeguro(p.corpo);

                if (p.midia_url && EL.modulos.ligado('incorporacoes')) {
                  var info = EL.incorporar.analisarUrl(p.midia_url);
                  if (info) {
                    self.midiaItem = EL.redes.normalizarItem('post-' + p.id, info, p.titulo, '');
                  }
                }
                self.carregando = false;
              });
          }).catch(function (err) {
            self.erro = EL.traduzirErro(err);
            self.carregando = false;
          });
        },

        abrirMidia: function (evento) {
          EL.redes.abrirCartao(this.midiaItem, evento);
        },

        ocultarCapa: function () {
          if (this.post) this.post.temCapa = false;
        },

        entrarHref: function () {
          return '/entrar.html?volta=' + encodeURIComponent(window.location.pathname + window.location.search);
        },

        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; },
        temPost: function () { return !this.carregando && this.moduloAtivo && Boolean(this.post); },
        temMidia: function () { return Boolean(this.midiaItem); },
        midiaFechada: function () { return Boolean(this.midiaItem && this.midiaItem.fechado); },
        temErro: function () { return Boolean(this.erro); }
      };
    });

    Alpine.data('paginaDescadastrar', function () {
      return {
        carregando: true,
        moduloAtivo: false,
        concluido: false,
        erro: '',

        init: function () {
          var self = this;
          var params = new URLSearchParams(window.location.search);
          var m = (params.get('m') || '').trim();
          var t = (params.get('t') || '').trim();

          EL.modulos.carregar().then(function () {
            self.moduloAtivo = EL.modulos.ligado('aviso_email');
            if (!self.moduloAtivo) {
              self.carregando = false;
              return;
            }
            if (!m || !t) {
              self.erro = 'Link de descadastro incompleto.';
              self.carregando = false;
              return;
            }
            if (!EL.configurado) {
              self.erro = 'Serviço indisponível no momento.';
              self.carregando = false;
              return;
            }
            var url = window.EL_CONFIG.SUPABASE_URL.replace(/\/$/, '') + '/functions/v1/descadastrar';
            return fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ m: m, t: t })
            }).then(function (r) {
              return r.json().catch(function () { return {}; }).then(function (body) {
                if (!r.ok) {
                  throw new Error(body.erro || 'Não foi possível concluir o descadastro.');
                }
                self.concluido = true;
                self.carregando = false;
              });
            });
          }).catch(function (err) {
            self.erro = EL.traduzirErro(err);
            self.carregando = false;
          });
        },

        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; },
        temErro: function () { return Boolean(this.erro); }
      };
    });
  });
})();
