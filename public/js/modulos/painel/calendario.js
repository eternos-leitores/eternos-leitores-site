(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  function somarDiasIso(dataIso, dias) {
    var d = new Date(dataIso + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + dias);
    return d.toISOString().slice(0, 10);
  }

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaAdminCalendario', function () {
      return {
        carregando: true,
        permitido: false,
        moduloAtivo: true,
        livros: [],
        encontros: [],
        livroSelecionadoId: '',
        prazos: [],
        form: {
          id: null,
          data_limite: '',
          ate: '',
          ate_pagina: '',
          encontro_id: ''
        },
        semanasRepetir: 4,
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
              EL.supabase.from('encontros').select('id, livro_id, inicio, titulo').order('inicio', { ascending: true })
            ]).then(function (res) {
              self.livros = res[0].data || [];
              self.encontros = (res[1].data || []).map(function (e) {
                return Object.assign({}, e, {
                  rotulo: EL.formato.dataCurta(e.inicio) + (e.titulo ? (' · ' + e.titulo) : '')
                });
              });
              if (self.livros.length > 0) {
                self.livroSelecionadoId = String(self.livros[0].id);
                return self.carregarPrazos();
              }
            }).then(function () {
              self.carregando = false;
            });
          }).catch(function (err) {
            self.erro = EL.admin.traduzirErroBanco(err);
            self.carregando = false;
          });
        },

        carregarPrazos: function () {
          this.novoPrazo();
          if (!this.livroSelecionadoId || !EL.supabase) {
            this.prazos = [];
            return Promise.resolve();
          }
          var self = this;
          return EL.supabase
            .from('calendario_leitura')
            .select('id, livro_id, data_limite, ate, ate_pagina, encontro_id')
            .eq('livro_id', parseInt(this.livroSelecionadoId, 10))
            .order('data_limite', { ascending: true })
            .then(function (res) {
              if (res.error) throw res.error;
              self.prazos = (res.data || []).map(function (p) {
                return Object.assign({}, p, {
                  dataTexto: EL.formato.dataCurta(p.data_limite)
                });
              });
            });
        },

        novoPrazo: function () {
          this.form = { id: null, data_limite: '', ate: '', ate_pagina: '', encontro_id: '' };
          this.mensagem = '';
          this.erro = '';
        },

        editarPrazo: function (p) {
          var alvo = (p && p.id !== undefined) ? p : this.p;
          if (!alvo) return;
          this.form = {
            id: alvo.id,
            data_limite: alvo.data_limite || '',
            ate: alvo.ate || '',
            ate_pagina: alvo.ate_pagina ? String(alvo.ate_pagina) : '',
            encontro_id: alvo.encontro_id ? String(alvo.encontro_id) : ''
          };
          this.mensagem = '';
          this.erro = '';
        },

        salvar: function () {
          this.mensagem = '';
          this.erro = '';
          if (!this.livroSelecionadoId || !this.form.data_limite || !this.form.ate.trim()) {
            this.erro = 'Escolha o livro, a data limite e o trecho ("até onde").';
            return;
          }
          var payload = {
            livro_id: parseInt(this.livroSelecionadoId, 10),
            data_limite: this.form.data_limite,
            ate: this.form.ate.trim(),
            ate_pagina: this.form.ate_pagina ? parseInt(this.form.ate_pagina, 10) : null,
            encontro_id: this.form.encontro_id ? parseInt(this.form.encontro_id, 10) : null
          };

          this.salvando = true;
          var self = this;
          var req = this.form.id
            ? EL.supabase.from('calendario_leitura').update(payload).eq('id', this.form.id)
            : EL.supabase.from('calendario_leitura').insert(payload);

          req.then(function (res) {
            self.salvando = false;
            if (res.error) {
              self.erro = EL.admin.traduzirErroBanco(res.error);
              return;
            }
            return self.carregarPrazos().then(function () {
              self.mensagem = 'Salvo.';
            });
          }).catch(function (err) {
            self.salvando = false;
            self.erro = EL.admin.traduzirErroBanco(err);
          });
        },

        repetirSemanal: function () {
          this.mensagem = '';
          this.erro = '';
          if (!this.livroSelecionadoId || !this.form.data_limite) {
            this.erro = 'Informe a primeira data limite antes de repetir a cada 7 dias.';
            return;
          }
          var qtd = Math.max(1, Math.min(12, parseInt(this.semanasRepetir, 10) || 4));
          var livroId = parseInt(this.livroSelecionadoId, 10);
          var linhas = [];
          for (var i = 0; i < qtd; i++) {
            linhas.push({
              livro_id: livroId,
              data_limite: somarDiasIso(this.form.data_limite, i * 7),
              ate: this.form.ate.trim() ? (this.form.ate.trim() + ' (' + (i + 1) + ')') : ('Meta ' + (i + 1) + ' — editar texto')
            });
          }

          this.salvando = true;
          var self = this;
          EL.supabase
            .from('calendario_leitura')
            .upsert(linhas, { onConflict: 'livro_id,data_limite' })
            .then(function (res) {
              self.salvando = false;
              if (res.error) {
                self.erro = EL.admin.traduzirErroBanco(res.error);
                return;
              }
              return self.carregarPrazos().then(function () {
                self.mensagem = qtd + ' datas semanais geradas. Ajuste o texto de cada uma.';
              });
            })
            .catch(function (err) {
              self.salvando = false;
              self.erro = EL.admin.traduzirErroBanco(err);
            });
        },

        apagar: function (id) {
          this.mensagem = '';
          this.erro = '';
          var self = this;
          EL.supabase.from('calendario_leitura').delete().eq('id', id)
            .then(function (res) {
              if (res.error) {
                self.erro = EL.admin.traduzirErroBanco(res.error);
                return;
              }
              return self.carregarPrazos().then(function () {
                self.mensagem = 'Prazo apagado.';
              });
            })
            .catch(function (err) {
              self.erro = EL.admin.traduzirErroBanco(err);
            });
        },

        apagarPrazoAtual: function () {
          if (this.p && this.p.id !== undefined) this.apagar(this.p.id);
        },

        negado: function () { return !this.carregando && this.moduloAtivo && !this.permitido; },
        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; },
        temPrazos: function () { return this.prazos.length > 0; },
        semPrazos: function () { return this.prazos.length === 0; },
        temErro: function () { return Boolean(this.erro); },
        temMensagem: function () { return Boolean(this.mensagem); }
      };
    });
  });
})();
