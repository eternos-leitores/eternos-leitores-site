(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  function formVazio() {
    return {
      id: null,
      titulo: '',
      slug: '',
      resumo: '',
      corpo: '',
      capa_url: '',
      midia_url: '',
      visibilidade: 'publico',
      publicado: false,
      agendar_local: ''
    };
  }

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaAdminBlog', function () {
      return {
        carregando: true,
        permitido: false,
        moduloAtivo: true,
        avisoEmailLigado: false,
        posts: [],
        form: formVazio(),
        slugEditadoManual: false,
        maisDetalhes: false,
        abaVisualizar: false,
        previewHtml: '',
        salvando: false,
        enviandoCapa: false,
        enviandoAviso: false,
        mensagem: '',
        erro: '',

        init: function () {
          var self = this;
          EL.admin.exigirAdmin().then(function (st) {
            if (st.redirecionado) return;
            self.moduloAtivo = st.moduloAtivo;
            self.permitido = st.permitido;
            self.avisoEmailLigado = EL.modulos.ligado('aviso_email');
            if (!st.permitido || !EL.supabase) {
              self.carregando = false;
              return;
            }
            return self.carregarLista().then(function () {
              self.carregando = false;
            });
          }).catch(function (err) {
            self.erro = EL.admin.traduzirErroBanco(err);
            self.carregando = false;
          });
        },

        carregarLista: function () {
          var self = this;
          var agoraMs = Date.now();
          return EL.supabase
            .from('posts')
            .select('*')
            .order('criado_em', { ascending: false })
            .then(function (res) {
              if (res.error) throw res.error;
              self.posts = (res.data || []).map(function (p) {
                var status = 'Rascunho';
                if (p.publicado && p.publicado_em) {
                  status = new Date(p.publicado_em).getTime() > agoraMs ? 'Agendado' : 'Publicado';
                }
                return Object.assign({}, p, { statusTexto: status });
              });
            });
        },

        novoPost: function () {
          this.form = formVazio();
          this.slugEditadoManual = false;
          this.maisDetalhes = false;
          this.abaVisualizar = false;
          this.previewHtml = '';
          this.mensagem = '';
          this.erro = '';
        },

        editarPost: function (postArg) {
          var p = postArg || this.p;
          if (!p) return;
          this.form = {
            id: p.id,
            titulo: p.titulo || '',
            slug: p.slug || '',
            resumo: p.resumo || '',
            corpo: p.corpo || '',
            capa_url: p.capa_url || '',
            midia_url: p.midia_url || '',
            visibilidade: p.visibilidade || 'publico',
            publicado: Boolean(p.publicado),
            agendar_local: p.publicado_em ? EL.admin.paraDatetimeLocalBrasilia(p.publicado_em) : ''
          };
          this.slugEditadoManual = false;
          this.abaVisualizar = false;
          this.atualizarPreview();
          this.mensagem = '';
          this.erro = '';
        },

        marcarSlugManual: function () {
          this.slugEditadoManual = true;
        },

        alternarMaisDetalhes: function () {
          this.maisDetalhes = !this.maisDetalhes;
        },

        inserirMarkdown: function (prefixo, sufixo) {
          var el = document.getElementById('editor-corpo-post');
          if (!el) {
            this.form.corpo = (this.form.corpo || '') + prefixo + sufixo;
            return;
          }
          var start = el.selectionStart || 0;
          var end = el.selectionEnd || 0;
          var texto = this.form.corpo || '';
          var sel = texto.slice(start, end);
          this.form.corpo = texto.slice(0, start) + prefixo + sel + sufixo + texto.slice(end);
          this.atualizarPreview();
        },

        inserirNegrito: function () { this.inserirMarkdown('**', '**'); },
        inserirItalico: function () { this.inserirMarkdown('*', '*'); },
        inserirLink: function () { this.inserirMarkdown('[texto](https://', ')'); },
        inserirLista: function () { this.inserirMarkdown('\n- ', ''); },

        abrirEdicao: function () { this.abaVisualizar = false; },
        abrirPreview: function () {
          this.atualizarPreview();
          this.abaVisualizar = true;
        },

        atualizarPreview: function () {
          this.previewHtml = EL.markdown.converterSeguro(this.form.corpo);
        },

        gravar: function (publicadoFlag, publicadoEmIso) {
          this.mensagem = '';
          this.erro = '';
          var titulo = this.form.titulo.trim();
          if (!titulo) {
            this.erro = 'Preencha o título do post.';
            return Promise.resolve(null);
          }

          var payload = {
            titulo: titulo,
            resumo: this.form.resumo.trim() || null,
            corpo: this.form.corpo || '',
            capa_url: this.form.capa_url.trim() || null,
            midia_url: this.form.midia_url.trim() || null,
            visibilidade: this.form.visibilidade || 'publico',
            publicado: Boolean(publicadoFlag),
            publicado_em: publicadoFlag ? publicadoEmIso : null,
            autor_id: EL.sessao.estado.usuario ? EL.sessao.estado.usuario.id : null
          };
          if (this.slugEditadoManual && this.form.slug.trim()) {
            payload.slug = this.form.slug.trim();
          }

          this.salvando = true;
          var self = this;
          var req = this.form.id
            ? EL.supabase.from('posts').update(payload).eq('id', this.form.id).select().single()
            : EL.supabase.from('posts').insert(payload).select().single();

          return req.then(function (res) {
            self.salvando = false;
            if (res.error) {
              self.erro = EL.admin.traduzirErroBanco(res.error);
              return null;
            }
            return self.carregarLista().then(function () {
              self.editarPost(res.data);
              self.mensagem = 'Salvo.';
              return res.data;
            });
          }).catch(function (err) {
            self.salvando = false;
            self.erro = EL.admin.traduzirErroBanco(err);
            return null;
          });
        },

        publicarAgora: function () {
          return this.gravar(true, new Date().toISOString());
        },

        agendarPost: function () {
          var iso = EL.admin.datetimeLocalParaUtcIso(this.form.agendar_local);
          if (!iso) {
            this.erro = 'Escolha a data e hora de agendamento (horário de Brasília).';
            return Promise.resolve(null);
          }
          return this.gravar(true, iso);
        },

        guardarRascunho: function () {
          return this.gravar(false, null);
        },

        aoSelecionarCapaPost: function (evento) {
          var arquivo = evento.target && evento.target.files ? evento.target.files[0] : null;
          if (!arquivo) return;
          this.erro = '';
          this.mensagem = '';
          var self = this;

          var garantirPost = this.form.slug.trim()
            ? Promise.resolve(this.form)
            : this.guardarRascunho();

          garantirPost.then(function (postSalvo) {
            if (!postSalvo || !postSalvo.slug) {
              if (!self.erro) self.erro = 'Preencha o título antes de enviar a capa.';
              return;
            }
            self.enviandoCapa = true;
            return EL.painelCapas.enviarUpload(arquivo, 'posts/' + postSalvo.slug + '.webp')
              .then(function (urlPublica) {
                self.enviandoCapa = false;
                self.form.capa_url = urlPublica;
                self.mensagem = 'Capa do post enviada.';
              });
          }).catch(function (err) {
            self.enviandoCapa = false;
            self.erro = EL.admin.traduzirErroBanco(err);
          });
        },

        enviarAvisoEmail: function () {
          if (!this.avisoEmailLigado || !this.form.id || !EL.sessao.estado.session) return;
          this.erro = '';
          this.mensagem = '';
          this.enviandoAviso = true;
          var self = this;
          var url = window.EL_CONFIG.SUPABASE_URL.replace(/\/$/, '') + '/functions/v1/enviar-aviso';
          fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: 'Bearer ' + EL.sessao.estado.session.access_token
            },
            body: JSON.stringify({ post_id: this.form.id })
          }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (body) {
              self.enviandoAviso = false;
              if (!r.ok) {
                self.erro = body.erro || 'Não foi possível enviar os avisos.';
                return;
              }
              self.mensagem = 'Avisos enviados: ' + (body.enviados || 0) + '.';
            });
          }).catch(function (err) {
            self.enviandoAviso = false;
            self.erro = EL.traduzirErro(err);
          });
        },

        apagar: function () {
          if (!this.form.id) return;
          var self = this;
          EL.supabase.from('posts').delete().eq('id', this.form.id)
            .then(function (res) {
              if (res.error) {
                self.erro = EL.admin.traduzirErroBanco(res.error);
                return;
              }
              return self.carregarLista().then(function () {
                self.novoPost();
                self.mensagem = 'Post apagado.';
              });
            })
            .catch(function (err) {
              self.erro = EL.admin.traduzirErroBanco(err);
            });
        },

        mostrarEditorTexto: function () { return !this.abaVisualizar; },
        rotuloMaisDetalhes: function () { return this.maisDetalhes ? 'Ocultar mais detalhes' : 'Mais detalhes'; },
        podeApagar: function () { return Boolean(this.form.id); },
        podeEnviarAviso: function () { return Boolean(this.avisoEmailLigado && this.form.id && this.form.publicado && this.form.visibilidade !== 'extras'); },
        negado: function () { return !this.carregando && this.moduloAtivo && !this.permitido; },
        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; },
        temErro: function () { return Boolean(this.erro); },
        temMensagem: function () { return Boolean(this.mensagem); }
      };
    });
  });
})();
