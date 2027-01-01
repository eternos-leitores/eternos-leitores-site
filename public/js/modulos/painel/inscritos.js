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
        buscaTexto: '',
        filtroOrigem: 'todos',
        salvandoTeste: false,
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
        seloValidoAte: '',
        salvandoSelo: false,
        fundadoresResumo: null,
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
          var hojeBr = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
          return Promise.all([
            EL.supabase
              .from('membros')
              .select('id, email, nome, apelido, origem, origem_detalhe, papel, conta_teste, criado_em')
              .order('criado_em', { ascending: false }),
            EL.supabase.from('admins_master').select('email'),
            EL.supabase.rpc('situacao_gravacoes'),
            EL.supabase.from('selos').select('membro_id, valido_ate, fundador'),
            EL.supabase.rpc('fundadores_resumo'),
            EL.supabase.rpc('contagem_bibliotecas'),
            EL.supabase.rpc('assinaturas_admin')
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
            var mapaSelos = {};
            if (res[3] && !res[3].error && Array.isArray(res[3].data)) {
              res[3].data.forEach(function (s) {
                mapaSelos[s.membro_id] = s;
              });
            }
            if (res[4] && !res[4].error && Array.isArray(res[4].data) && res[4].data.length > 0) {
              self.fundadoresResumo = res[4].data[0];
            } else {
              self.fundadoresResumo = null;
            }
            var mapaBib = {};
            if (res[5] && !res[5].error && Array.isArray(res[5].data)) {
              res[5].data.forEach(function (b) {
                mapaBib[b.membro_id] = Number(b.livros) || 0;
              });
            }
            var mapaAss = {};
            var rotulosAss = {
              ativa: 'Ativa',
              reservada: 'Pendente',
              pendente: 'Pendente',
              pausada: 'Pendente',
              cancelada: 'Cancelada',
              recusada: 'Pagamento recusado'
            };
            if (res[6] && !res[6].error && Array.isArray(res[6].data)) {
              res[6].data.forEach(function (a) {
                mapaAss[a.membro_id] = rotulosAss[a.status] || '';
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
              var selo = mapaSelos[m.id] || null;
              var validoAte = selo && selo.valido_ate ? String(selo.valido_ate) : '';
              var seloValido = Boolean(validoAte && validoAte >= hojeBr);
              var seloTexto = '';
              if (validoAte) {
                var p = validoAte.split('-');
                seloTexto = (p.length === 3 ? (p[2] + '/' + p[1] + '/' + p[0]) : validoAte);
              }
              var emailMembro = m.email || '';
              var nomeEx = m.nome || 'Sem nome';
              var ehTeste = Boolean(m.conta_teste);
              return {
                id: m.id,
                nome: nomeEx,
                email: emailMembro,
                temEmail: Boolean(emailMembro),
                apelido: m.apelido || '',
                temApelido: Boolean(m.apelido && m.apelido.trim()),
                origemChave: origChave,
                origemTexto: origTexto,
                dataTexto: EL.formato.dataCurta(m.criado_em),
                papel: m.papel,
                ehMaster: ehMaster,
                ehAdminSomente: ehAdmin && !ehMaster,
                contaTeste: ehTeste,
                rotuloBotaoTeste: ehTeste ? 'Tirar marca de teste' : 'Marcar como teste',
                novoTesteAlvo: !ehTeste,
                confirmarTesteTexto: ehTeste
                  ? ('Tirar a marca de teste de ' + nomeEx + ' (' + emailMembro + ')?')
                  : ('Marcar ' + nomeEx + ' (' + emailMembro + ') como conta de teste? Ela não ocupa vaga nem entra em ranking.'),
                confirmandoTeste: false,
                naoConfirmandoTeste: true,
                confirmarSeloTexto: 'Liberar o selo para ' + nomeEx + ' (' + emailMembro + ')?',
                podeAlterarPapel: podeAlterar,
                rotuloBotaoPapel: ehAdmin ? 'Tirar admin' : 'Tornar admin',
                novoPapelAlvo: ehAdmin ? 'membro' : 'admin',
                gravacoesTexto: mapaGrav[m.id] === true ? 'Autoriza' : 'Não autoriza',
                seloValido: seloValido,
                seloTexto: seloTexto,
                assinaturaTexto: mapaAss[m.id] || '',
                livrosPessoais: mapaBib[m.id] || 0,
                editandoSelo: false,
                confirmandoTirarSelo: false,
                mostrarBotaoLiberarSelo: true,
                mostrarBotaoTirarSelo: seloValido,
                confirmandoEste: false,
                naoConfirmandoEste: true
              };
            });
          });
        },

        inscritosFiltrados: function () {
          var alvo = this.filtroOrigem;
          var q = String(this.buscaTexto || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim();
          return this.inscritos.filter(function (i) {
            if (alvo !== 'todos' && i.origemChave !== alvo) return false;
            if (!q) return true;
            var hay = (i.nome + ' ' + i.email)
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toLowerCase();
            return hay.indexOf(q) !== -1;
          });
        },

        pedirConfirmacaoTeste: function () {
          var item = this.item;
          if (!item) return;
          this.inscritos.forEach(function (x) {
            x.confirmandoTeste = x.id === item.id;
            x.naoConfirmandoTeste = x.id !== item.id;
          });
          this.mensagem = '';
          this.erro = '';
        },

        cancelarTeste: function () {
          this.inscritos.forEach(function (x) {
            x.confirmandoTeste = false;
            x.naoConfirmandoTeste = true;
          });
        },

        confirmarContaTeste: function () {
          var item = this.item;
          if (!item || !EL.supabase) return;
          this.salvandoTeste = true;
          this.mensagem = '';
          this.erro = '';
          var self = this;
          EL.supabase.rpc('definir_conta_teste', {
            p_membro_id: item.id,
            p_teste: item.novoTesteAlvo
          }).then(function (res) {
            self.salvandoTeste = false;
            if (res.error) {
              self.erro = EL.admin.traduzirErroBanco(res.error);
              return;
            }
            return self.carregarLista().then(function () {
              self.mensagem = 'Alterações salvas!';
            });
          }).catch(function (err) {
            self.salvandoTeste = false;
            self.erro = EL.admin.traduzirErroBanco(err);
          });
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

        dataPadraoSelo: function () {
          var d = new Date();
          d.setDate(d.getDate() + 35);
          return d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
        },

        abrirLiberarSelo: function () {
          var item = this.item;
          if (!item) return;
          this.seloValidoAte = this.dataPadraoSelo();
          this.inscritos.forEach(function (x) {
            var eh = x.id === item.id;
            x.editandoSelo = eh;
            x.confirmandoTirarSelo = false;
            x.mostrarBotaoLiberarSelo = !eh;
            x.mostrarBotaoTirarSelo = eh ? false : x.seloValido;
          });
          this.mensagem = '';
          this.erro = '';
        },

        pedirConfirmacaoTirarSelo: function () {
          var item = this.item;
          if (!item) return;
          this.inscritos.forEach(function (x) {
            var eh = x.id === item.id;
            x.editandoSelo = false;
            x.confirmandoTirarSelo = eh;
            x.mostrarBotaoLiberarSelo = !eh;
            x.mostrarBotaoTirarSelo = eh ? false : x.seloValido;
          });
          this.mensagem = '';
          this.erro = '';
        },

        cancelarSelo: function () {
          this.inscritos.forEach(function (x) {
            x.editandoSelo = false;
            x.confirmandoTirarSelo = false;
            x.mostrarBotaoLiberarSelo = true;
            x.mostrarBotaoTirarSelo = x.seloValido;
          });
        },

        confirmarLiberarSelo: function () {
          var item = this.item;
          if (!item || !EL.supabase) return;
          this.salvandoSelo = true;
          this.mensagem = '';
          this.erro = '';
          var self = this;
          EL.supabase.rpc('liberar_selo', {
            p_membro_id: item.id,
            p_valido_ate: self.seloValidoAte || null
          }).then(function (res) {
            self.salvandoSelo = false;
            if (res.error) {
              self.erro = EL.admin.traduzirErroBanco(res.error);
              return;
            }
            return self.carregarLista().then(function () {
              self.mensagem = 'Alterações salvas!';
            });
          }).catch(function (err) {
            self.salvandoSelo = false;
            self.erro = EL.admin.traduzirErroBanco(err);
          });
        },

        confirmarTirarSelo: function () {
          var item = this.item;
          if (!item || !EL.supabase) return;
          this.salvandoSelo = true;
          this.mensagem = '';
          this.erro = '';
          var self = this;
          EL.supabase.rpc('tirar_selo', { p_membro_id: item.id }).then(function (res) {
            self.salvandoSelo = false;
            if (res.error) {
              self.erro = EL.admin.traduzirErroBanco(res.error);
              return;
            }
            return self.carregarLista().then(function () {
              self.mensagem = 'Alterações salvas!';
            });
          }).catch(function (err) {
            self.salvandoSelo = false;
            self.erro = EL.admin.traduzirErroBanco(err);
          });
        },

        temContadorFundadores: function () { return Boolean(this.fundadoresResumo); },
        contadorFundadoresTexto: function () {
          if (!this.fundadoresResumo) return '';
          return 'Fundadores: ' + this.fundadoresResumo.fundadores + ' de ' + this.fundadoresResumo.limite;
        },
        loteFundadoresCompleto: function () {
          return Boolean(this.fundadoresResumo && this.fundadoresResumo.fundadores >= this.fundadoresResumo.limite);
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
