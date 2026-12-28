(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  function formIncVazio() {
    return {
      id: null,
      url: '',
      plataforma: 'youtube',
      titulo: '',
      livro_id: '',
      ordem: 0,
      publicado: true
    };
  }

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaAdminRedes', function () {
      return {
        carregando: true,
        permitido: false,
        moduloAtivo: true,
        cfg: {
          rede_instagram: '',
          rede_tiktok: '',
          rede_youtube: '',
          youtube_playlist_inicio: '',
          youtube_canal_id: ''
        },
        whatsappGrupo: '',
        livros: [],
        incorporacoes: [],
        incForm: formIncVazio(),
        salvandoRedes: false,
        salvandoInc: false,
        mensagem: '',
        erro: '',

        init: function () {
          var self = this;
          EL.admin.exigirAdmin().then(function (st) {
            if (st.redirecionado) return;
            self.moduloAtivo = st.moduloAtivo;
            self.permitido = st.permitido;
            if (!st.permitido || !EL.supabase) {
              self.carregando = false;
              return;
            }
            return Promise.all([
              EL.supabase.from('config').select('chave, valor'),
              EL.supabase.from('livros').select('id, titulo').order('ordem', { ascending: true }),
              EL.supabase.from('links_membros').select('valor').eq('chave', 'whatsapp_grupo').maybeSingle(),
              self.carregarIncorporacoes()
            ]).then(function (res) {
              (res[0].data || []).forEach(function (c) {
                if (Object.prototype.hasOwnProperty.call(self.cfg, c.chave)) {
                  self.cfg[c.chave] = c.valor || '';
                }
              });
              self.livros = res[1].data || [];
              if (res[2] && !res[2].error && res[2].data) {
                self.whatsappGrupo = res[2].data.valor || '';
              }
              self.carregando = false;
            });
          }).catch(function (err) {
            self.erro = EL.admin.traduzirErroBanco(err);
            self.carregando = false;
          });
        },

        carregarIncorporacoes: function () {
          var self = this;
          return EL.supabase
            .from('incorporacoes')
            .select('id, plataforma, url, titulo, livro_id, ordem, publicado, livros(titulo)')
            .order('ordem', { ascending: true })
            .order('id', { ascending: true })
            .then(function (res) {
              if (res.error) throw res.error;
              self.incorporacoes = (res.data || []).map(function (i) {
                var livroTitulo = i.livros && i.livros.titulo ? i.livros.titulo : 'Página inicial';
                return Object.assign({}, i, {
                  livroTitulo: livroTitulo,
                  rotuloLista: i.titulo || i.url,
                  subtituloLista: i.plataforma + ' · ' + livroTitulo
                });
              });
            });
        },

        salvarRedes: function () {
          this.mensagem = '';
          this.erro = '';
          this.salvandoRedes = true;
          var self = this;
          var chaves = ['rede_instagram', 'rede_tiktok', 'rede_youtube', 'youtube_playlist_inicio', 'youtube_canal_id'];

          var promessas = chaves.map(function (k) {
            return EL.supabase.from('config').update({ valor: (self.cfg[k] || '').trim() }).eq('chave', k);
          });
          promessas.push(
            EL.supabase.from('links_membros').update({ valor: (self.whatsappGrupo || '').trim() }).eq('chave', 'whatsapp_grupo')
          );

          Promise.all(promessas).then(function (resultados) {
            self.salvandoRedes = false;
            var falha = resultados.find(function (r) { return r.error; });
            if (falha) {
              self.erro = EL.admin.traduzirErroBanco(falha.error);
              return;
            }
            self.mensagem = 'Redes salvas.';
          }).catch(function (err) {
            self.salvandoRedes = false;
            self.erro = EL.admin.traduzirErroBanco(err);
          });
        },

        aoMudarUrl: function () {
          var info = EL.incorporar.analisarUrl(this.incForm.url);
          if (info) {
            this.incForm.plataforma = info.plataforma;
          }
        },

        novaIncorporacao: function () {
          this.incForm = formIncVazio();
          this.incForm.ordem = this.incorporacoes.length + 1;
        },

        editarIncorporacao: function (item) {
          var alvo = (item && item.id !== undefined) ? item : this.inc;
          if (!alvo) return;
          this.incForm = {
            id: alvo.id,
            url: alvo.url || '',
            plataforma: alvo.plataforma || 'youtube',
            titulo: alvo.titulo || '',
            livro_id: alvo.livro_id ? String(alvo.livro_id) : '',
            ordem: alvo.ordem || 0,
            publicado: Boolean(alvo.publicado)
          };
        },

        salvarIncorporacao: function () {
          this.mensagem = '';
          this.erro = '';
          var url = this.incForm.url.trim();
          var info = EL.incorporar.analisarUrl(url);
          if (!info) {
            this.erro = 'Use uma URL válida do YouTube, Instagram (/p/ ou /reel/) ou TikTok (@usuario/video/...).';
            return;
          }
          var payload = {
            plataforma: info.plataforma,
            url: url,
            titulo: this.incForm.titulo.trim() || null,
            livro_id: this.incForm.livro_id ? parseInt(this.incForm.livro_id, 10) : null,
            ordem: parseInt(this.incForm.ordem, 10) || 0,
            publicado: Boolean(this.incForm.publicado)
          };

          this.salvandoInc = true;
          var self = this;
          var req = this.incForm.id
            ? EL.supabase.from('incorporacoes').update(payload).eq('id', this.incForm.id)
            : EL.supabase.from('incorporacoes').insert(payload);

          req.then(function (res) {
            self.salvandoInc = false;
            if (res.error) {
              self.erro = EL.admin.traduzirErroBanco(res.error);
              return;
            }
            return self.carregarIncorporacoes().then(function () {
              self.novaIncorporacao();
              self.mensagem = 'Incorporação salva.';
            });
          }).catch(function (err) {
            self.salvandoInc = false;
            self.erro = EL.admin.traduzirErroBanco(err);
          });
        },

        apagarIncorporacao: function (id) {
          var self = this;
          EL.supabase.from('incorporacoes').delete().eq('id', id)
            .then(function (res) {
              if (res.error) {
                self.erro = EL.admin.traduzirErroBanco(res.error);
                return;
              }
              return self.carregarIncorporacoes().then(function () {
                self.mensagem = 'Incorporação apagada.';
              });
            })
            .catch(function (err) {
              self.erro = EL.admin.traduzirErroBanco(err);
            });
        },

        apagarIncorporacaoAtual: function () {
          if (this.inc && this.inc.id !== undefined) this.apagarIncorporacao(this.inc.id);
        },

        negado: function () { return !this.carregando && this.moduloAtivo && !this.permitido; },
        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; },
        temErro: function () { return Boolean(this.erro); },
        temMensagem: function () { return Boolean(this.mensagem); }
      };
    });
  });
})();
