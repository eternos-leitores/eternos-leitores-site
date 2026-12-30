(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  function formVazio() {
    return {
      id: null,
      livro_id: '',
      inicio_local: '',
      duracao_min: 90,
      tipo: 'mensal_aberto',
      titulo: '',
      trecho: '',
      link_reuniao: '',
      link_youtube: '',
      publicado: false
    };
  }

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaAdminEncontros', function () {
      return {
        carregando: true,
        permitido: false,
        moduloAtivo: true,
        livros: [],
        encontros: [],
        linksMap: {},
        presencasLista: [],
        carregandoPresencas: false,
        form: formVazio(),
        salvando: false,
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
              EL.supabase.from('livros').select('id, titulo').order('ordem', { ascending: true }),
              self.carregarLista()
            ]).then(function (res) {
              self.livros = res[0].data || [];
              self.carregando = false;
            });
          }).catch(function (err) {
            self.erro = EL.admin.traduzirErroBanco(err);
            self.carregando = false;
          });
        },

        carregarLista: function () {
          var self = this;
          return Promise.all([
            EL.supabase
              .from('encontros')
              .select('id, livro_id, inicio, duracao_min, tipo, titulo, trecho, publicado, livros(titulo)')
              .order('inicio', { ascending: true }),
            EL.supabase.from('encontros_link').select('encontro_id, link_reuniao, link_youtube')
          ]).then(function (res) {
            if (res[0].error) throw res[0].error;
            if (res[1].error) throw res[1].error;
            var map = {};
            (res[1].data || []).forEach(function (lk) {
              map[lk.encontro_id] = {
                link_reuniao: lk.link_reuniao || '',
                link_youtube: lk.link_youtube || ''
              };
            });
            self.linksMap = map;
            self.encontros = (res[0].data || []).map(function (e) {
              var livroTitulo = e.livros && e.livros.titulo ? e.livros.titulo : 'Sem livro vinculado';
              var infoLk = map[e.id] || {};
              return Object.assign({}, e, {
                dataTexto: EL.formato.dataEncontroCompleta(e.inicio),
                livroTitulo: livroTitulo,
                rotuloLista: e.titulo || livroTitulo,
                rascunho: !e.publicado,
                temLink: Boolean(infoLk.link_reuniao || infoLk.link_youtube)
              });
            });
          });
        },

        novoEncontro: function () {
          this.form = formVazio();
          this.presencasLista = [];
          this.mensagem = '';
          this.erro = '';
        },

        editarEncontro: function (e) {
          var alvo = (e && e.id !== undefined) ? e : this.enc;
          if (!alvo) return;
          this.form = {
            id: alvo.id,
            livro_id: alvo.livro_id ? String(alvo.livro_id) : '',
            inicio_local: EL.admin.paraDatetimeLocalBrasilia(alvo.inicio),
            duracao_min: alvo.duracao_min || 90,
            tipo: alvo.tipo || 'mensal_aberto',
            titulo: alvo.titulo || '',
            trecho: alvo.trecho || '',
            link_reuniao: (this.linksMap[alvo.id] && this.linksMap[alvo.id].link_reuniao) || '',
            link_youtube: (this.linksMap[alvo.id] && this.linksMap[alvo.id].link_youtube) || '',
            publicado: Boolean(alvo.publicado)
          };
          this.mensagem = '';
          this.erro = '';
          this.carregarPresencas(alvo.id);
        },

        carregarPresencas: function (encontroId) {
          var self = this;
          self.presencasLista = [];
          if (!encontroId || !EL.supabase) return;
          self.carregandoPresencas = true;
          EL.supabase
            .from('presencas')
            .select('confirmado_em, membros(nome, apelido, email)')
            .eq('encontro_id', encontroId)
            .order('confirmado_em', { ascending: true })
            .then(function (res) {
              self.carregandoPresencas = false;
              if (res.error || !Array.isArray(res.data)) return;
              self.presencasLista = res.data.map(function (p, idx) {
                var m = p.membros || {};
                return {
                  chave: idx + '-' + (p.confirmado_em || ''),
                  nome: m.nome || '',
                  apelido: m.apelido || '',
                  email: m.email || '',
                  confirmadoTexto: EL.formato.dataEncontroCompleta(p.confirmado_em)
                };
              });
            })
            .catch(function () {
              self.carregandoPresencas = false;
            });
        },

        salvar: function () {
          this.mensagem = '';
          this.erro = '';
          var inicioUtc = EL.admin.datetimeLocalParaUtcIso(this.form.inicio_local);
          if (!inicioUtc) {
            this.erro = 'Informe a data e hora do encontro (horário de Brasília).';
            return;
          }
          var payload = {
            livro_id: this.form.livro_id ? parseInt(this.form.livro_id, 10) : null,
            inicio: inicioUtc,
            duracao_min: parseInt(this.form.duracao_min, 10) || 90,
            tipo: this.form.tipo || 'mensal_aberto',
            titulo: this.form.titulo.trim() || null,
            trecho: this.form.trecho.trim() || null,
            publicado: Boolean(this.form.publicado)
          };

          this.salvando = true;
          var self = this;
          var req = this.form.id
            ? EL.supabase.from('encontros').update(payload).eq('id', this.form.id).select().single()
            : EL.supabase.from('encontros').insert(payload).select().single();

          req.then(function (res) {
            if (res.error) throw res.error;
            var encId = res.data.id;
            var linkMeet = self.form.link_reuniao.trim();
            var linkYt = self.form.link_youtube.trim();
            if (linkMeet || linkYt) {
              return EL.supabase
                .from('encontros_link')
                .upsert({
                  encontro_id: encId,
                  link_reuniao: linkMeet || null,
                  link_youtube: linkYt || null
                }, { onConflict: 'encontro_id' })
                .then(function (resLk) {
                  if (resLk.error) throw resLk.error;
                  return encId;
                });
            }
            if (self.linksMap[encId]) {
              return EL.supabase
                .from('encontros_link')
                .delete()
                .eq('encontro_id', encId)
                .then(function (resDel) {
                  if (resDel.error) throw resDel.error;
                  return encId;
                });
            }
            return encId;
          }).then(function (encId) {
            return self.carregarLista().then(function () {
              var atualizado = self.encontros.find(function (x) { return x.id === encId; });
              if (atualizado) self.editarEncontro(atualizado);
              self.salvando = false;
              self.mensagem = 'Salvo.';
            });
          }).catch(function (err) {
            self.salvando = false;
            self.erro = EL.admin.traduzirErroBanco(err);
          });
        },

        apagar: function () {
          if (!this.form.id) return;
          this.mensagem = '';
          this.erro = '';
          var self = this;
          EL.supabase.from('encontros').delete().eq('id', this.form.id)
            .then(function (res) {
              if (res.error) {
                self.erro = EL.admin.traduzirErroBanco(res.error);
                return;
              }
              return self.carregarLista().then(function () {
                self.novoEncontro();
                self.mensagem = 'Encontro apagado.';
              });
            })
            .catch(function (err) {
              self.erro = EL.admin.traduzirErroBanco(err);
            });
        },

        podeApagar: function () { return Boolean(this.form.id); },
        mostrarPresencas: function () { return Boolean(this.form.id); },
        semPresencas: function () { return !this.carregandoPresencas && this.presencasLista.length === 0; },
        temPresencas: function () { return this.presencasLista.length > 0; },
        totalPresencas: function () { return this.presencasLista.length; },
        negado: function () { return !this.carregando && this.moduloAtivo && !this.permitido; },
        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; },
        temErro: function () { return Boolean(this.erro); },
        temMensagem: function () { return Boolean(this.mensagem); }
      };
    });
  });
})();
