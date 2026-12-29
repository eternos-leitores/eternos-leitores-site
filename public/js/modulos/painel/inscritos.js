(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaAdminInscritos', function () {
      return {
        carregando: true,
        permitido: false,
        moduloAtivo: true,
        inscritos: [],
        mastersSet: {},
        filtroOrigem: 'todos',
        opcoesFiltro: [
          { valor: 'todos', rotulo: 'Todos' },
          { valor: 'instagram', rotulo: 'Instagram' },
          { valor: 'tiktok', rotulo: 'TikTok' },
          { valor: 'youtube', rotulo: 'YouTube' },
          { valor: 'indicacao', rotulo: 'Indicação' },
          { valor: 'whatsapp', rotulo: 'WhatsApp' },
          { valor: 'outro', rotulo: 'Outro' },
          { valor: 'sem_resposta', rotulo: 'Sem resposta' }
        ],
        confirmandoId: null,
        salvandoPapel: false,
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
          var meuId = EL.sessao.estado.usuario ? EL.sessao.estado.usuario.id : '';
          return Promise.all([
            EL.supabase
              .from('membros')
              .select('id, email, nome, apelido, origem, origem_detalhe, papel, criado_em')
              .order('criado_em', { ascending: false }),
            EL.supabase.from('admins_master').select('email'),
            EL.supabase.rpc('situacao_gravacoes')
          ]).then(function (res) {
            if (res[0].error) throw res[0].error;
            var masters = {};
            if (!res[1].error && Array.isArray(res[1].data)) {
              res[1].data.forEach(function (m) {
                masters[String(m.email || '').toLowerCase()] = true;
              });
            }
            var mapaGrav = {};
            if (res[2] && !res[2].error && Array.isArray(res[2].data)) {
              res[2].data.forEach(function (g) {
                mapaGrav[g.membro_id] = Boolean(g.autoriza);
              });
            }
            self.mastersSet = masters;
            self.inscritos = (res[0].data || []).map(function (m) {
              var ehMaster = Boolean(masters[String(m.email || '').toLowerCase()]);
              var ehAdmin = m.papel === 'admin';
              var origChave = m.origem || 'sem_resposta';
              var origTexto = EL.admin.ROTULOS_ORIGEM[origChave] || origChave;
              if (m.origem_detalhe) origTexto += ' (' + m.origem_detalhe + ')';
              var podeAlterar = m.id !== meuId && !ehMaster;
              return {
                id: m.id,
                nome: m.nome || 'Sem nome',
                apelido: m.apelido || '',
                temApelido: Boolean(m.apelido && m.apelido.trim()),
                origemChave: origChave,
                origemTexto: origTexto,
                dataTexto: EL.formato.dataCurta(m.criado_em),
                papel: m.papel,
                ehMaster: ehMaster,
                ehAdminSomente: ehAdmin && !ehMaster,
                podeAlterarPapel: podeAlterar,
                rotuloBotaoPapel: ehAdmin ? 'Tirar admin' : 'Tornar admin',
                novoPapelAlvo: ehAdmin ? 'membro' : 'admin',
                gravacoesTexto: mapaGrav[m.id] === true ? 'Autoriza' : 'Não autoriza',
                confirmandoEste: false,
                naoConfirmandoEste: true
              };
            });
          });
        },

        inscritosFiltrados: function () {
          if (this.filtroOrigem === 'todos') return this.inscritos;
          var alvo = this.filtroOrigem;
          return this.inscritos.filter(function (i) { return i.origemChave === alvo; });
        },

        selecionarFiltro: function () {
          if (this.op) this.filtroOrigem = this.op.valor;
        },

        classeBotaoFiltro: function () {
          var valor = this.op ? this.op.valor : '';
          if (this.filtroOrigem === valor) {
            return 'min-h-[40px] px-gutter-md rounded-full bg-light-primary text-light-on-primary font-label text-label-md shrink-0';
          }
          return 'min-h-[40px] px-gutter-md rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant font-label text-label-md shrink-0';
        },

        pedirConfirmacao: function () {
          var item = this.item;
          if (!item) return;
          this.inscritos.forEach(function (x) {
            x.confirmandoEste = x.id === item.id;
            x.naoConfirmandoEste = x.id !== item.id;
          });
          this.mensagem = '';
          this.erro = '';
        },

        cancelarConfirmacao: function () {
          this.inscritos.forEach(function (x) {
            x.confirmandoEste = false;
            x.naoConfirmandoEste = true;
          });
        },

        confirmarTrocaPapel: function () {
          var item = this.item;
          if (!item || !EL.supabase) return;
          this.salvandoPapel = true;
          this.mensagem = '';
          this.erro = '';
          var self = this;

          EL.supabase.rpc('definir_papel', {
            p_membro_id: item.id,
            p_papel: item.novoPapelAlvo
          }).then(function (res) {
            self.salvandoPapel = false;
            if (res.error) {
              self.erro = EL.admin.traduzirErroBanco(res.error);
              return;
            }
            return self.carregarLista().then(function () {
              self.mensagem = 'Papel atualizado para ' + item.nome + '.';
            });
          }).catch(function (err) {
            self.salvandoPapel = false;
            self.erro = EL.admin.traduzirErroBanco(err);
          });
        },

        negado: function () { return !this.carregando && this.moduloAtivo && !this.permitido; },
        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; },
        temErro: function () { return Boolean(this.erro); },
        temMensagem: function () { return Boolean(this.mensagem); }
      };
    });
  });
})();
