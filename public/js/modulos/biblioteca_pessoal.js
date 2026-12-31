(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  var ROTULOS_SITUACAO = {
    lendo: 'Lendo',
    concluido: 'Concluído',
    abandonado: 'Abandonado'
  };

  function formVazio() {
    return {
      id: null,
      titulo: '',
      autor: '',
      paginas: '',
      capa_url: '',
      capa_fonte: ''
    };
  }

  function calcularPorcentagem(paginaAtual, paginas) {
    if (!paginas || paginas <= 0) return 0;
    var p = Math.round((Math.min(paginaAtual, paginas) / paginas) * 100);
    return Math.max(0, Math.min(100, p));
  }

  document.addEventListener('alpine:init', function () {
    Alpine.data('secaoBibliotecaPessoal', function () {
      return {
        carregando: true,
        logado: false,
        temSelo: false,
        livros: [],
        registrosPorLivro: {},
        abertoForm: false,
        editandoId: null,
        form: formVazio(),
        salvandoForm: false,
        buscandoCapas: false,
        capasEncontradas: [],
        avisoCapas: '',
        erroForm: '',
        erro: '',
        mensagem: '',
        confirmandoTirarId: null,
        tirandoId: null,
        paginasInputs: {},
        historicoAbertoId: null,

        init: function () {
          var self = this;
          EL.sessao.inicializar().then(function () {
            self.logado = EL.sessao.estado.logado;
            if (!self.logado || !EL.supabase) {
              self.carregando = false;
              return;
            }
            return self.carregarTudo().then(function () {
              self.carregando = false;
            });
          }).catch(function () {
            self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
            self.carregando = false;
          });
        },

        carregarTudo: function () {
          var self = this;
          return Promise.all([
            EL.supabase.rpc('tem_acesso_extras'),
            EL.supabase
              .from('livros_pessoais')
              .select('id, titulo, autor, paginas, capa_url, capa_fonte, situacao, pagina_atual, nota, concluido_em, criado_em, atualizado_em')
              .order('atualizado_em', { ascending: false }),
            EL.supabase
              .from('registros_pessoais')
              .select('id, livro_pessoal_id, pagina, registrado_em')
              .order('registrado_em', { ascending: false })
              .order('id', { ascending: false })
          ]).then(function (res) {
            self.temSelo = Boolean(res[0] && !res[0].error && res[0].data === true);
            if (res[1] && res[1].error) throw res[1].error;

            var mapaReg = {};
            if (res[2] && !res[2].error && Array.isArray(res[2].data)) {
              res[2].data.forEach(function (r) {
                if (!mapaReg[r.livro_pessoal_id]) mapaReg[r.livro_pessoal_id] = [];
                mapaReg[r.livro_pessoal_id].push({
                  id: r.id,
                  pagina: r.pagina,
                  dataTexto: r.registrado_em ? EL.formato.dataCurta(r.registrado_em) : ''
                });
              });
            }
            self.registrosPorLivro = mapaReg;

            var novosInputs = Object.assign({}, self.paginasInputs);
            self.livros = (res[1].data || []).map(function (l) {
              if (novosInputs[l.id] === undefined) {
                novosInputs[l.id] = String(l.pagina_atual || 0);
              }
              return self.decorarLivro(l);
            });
            self.paginasInputs = novosInputs;
          });
        },

        decorarLivro: function (l) {
          var paginas = l.paginas ? Number(l.paginas) : null;
          var atual = Number(l.pagina_atual) || 0;
          var pct = paginas ? calcularPorcentagem(atual, paginas) : 0;
          var resumo = paginas
            ? ('pág. ' + atual + ' de ' + paginas + ' · ' + pct + '%')
            : ('pág. ' + atual);
          var registros = this.registrosPorLivro[l.id] || [];
          return Object.assign({}, l, {
            temCapa: Boolean(l.capa_url),
            semCapa: !l.capa_url,
            temPaginas: Boolean(paginas),
            porcentagem: pct,
            resumoTexto: resumo,
            situacaoTexto: ROTULOS_SITUACAO[l.situacao] || l.situacao,
            concluido: l.situacao === 'concluido',
            notaAtual: l.nota ? Number(l.nota) : 0,
            classeProgresso: l.situacao === 'concluido' ? 'el-progresso el-progresso-concluido w-full' : 'el-progresso w-full',
            registros: registros,
            temRegistros: registros.length > 0
          });
        },

        abrirNovo: function () {
          this.form = formVazio();
          this.editandoId = null;
          this.capasEncontradas = [];
          this.avisoCapas = '';
          this.erroForm = '';
          this.mensagem = '';
          this.abertoForm = true;
        },

        abrirEditar: function (l) {
          this.form = {
            id: l.id,
            titulo: l.titulo || '',
            autor: l.autor || '',
            paginas: l.paginas ? String(l.paginas) : '',
            capa_url: l.capa_url || '',
            capa_fonte: l.capa_fonte || ''
          };
          this.editandoId = l.id;
          this.capasEncontradas = [];
          this.avisoCapas = '';
          this.erroForm = '';
          this.mensagem = '';
          this.abertoForm = true;
        },

        fecharForm: function () {
          this.abertoForm = false;
          this.editandoId = null;
          this.capasEncontradas = [];
          this.avisoCapas = '';
          this.erroForm = '';
        },

        buscarCapas: function () {
          var self = this;
          var titulo = (self.form.titulo || '').trim();
          var autor = (self.form.autor || '').trim();
          if (!titulo) {
            self.erroForm = 'Informe o título para buscar capas.';
            return;
          }
          self.erroForm = '';
          self.avisoCapas = '';
          self.capasEncontradas = [];
          self.buscandoCapas = true;

          EL.supabase.auth.getSession().then(function (sessRes) {
            var token = sessRes && sessRes.data && sessRes.data.session ? sessRes.data.session.access_token : '';
            var params = new URLSearchParams({ titulo: titulo });
            if (autor) params.set('autor', autor);
            return fetch('/api/capas?' + params.toString(), {
              headers: token ? { Authorization: 'Bearer ' + token } : {}
            });
          }).then(function (resp) {
            return resp.json().catch(function () { return {}; }).then(function (data) {
              return { status: resp.status, ok: resp.ok, data: data };
            });
          }).then(function (r) {
            self.buscandoCapas = false;
            if (r.status === 429) {
              self.avisoCapas = 'Você já buscou capas 15 vezes hoje. Tente amanhã ou salve o livro sem capa.';
              return;
            }
            if (!r.ok) {
              self.avisoCapas = (r.data && r.data.erro) || 'Não deu para buscar capas agora.';
              return;
            }
            var lista = Array.isArray(r.data && r.data.capas) ? r.data.capas : [];
            self.capasEncontradas = lista;
            if (lista.length === 0) {
              self.avisoCapas = 'Nenhuma capa encontrada. Você pode salvar o livro sem capa.';
            }
          }).catch(function () {
            self.buscandoCapas = false;
            self.avisoCapas = 'Não deu para salvar agora. Tente de novo em instantes.';
          });
        },

        escolherCapa: function (capa) {
          this.form.capa_url = capa.url || '';
          this.form.capa_fonte = capa.fonte || 'google_books';
          if (!this.form.paginas && capa.paginas) {
            this.form.paginas = String(capa.paginas);
          }
          this.capasEncontradas = [];
        },

        removerCapa: function () {
          this.form.capa_url = '';
          this.form.capa_fonte = '';
        },

        salvarLivro: function () {
          var self = this;
          var titulo = (self.form.titulo || '').trim();
          var autor = (self.form.autor || '').trim();
          if (!titulo || !autor) {
            self.erroForm = 'Preencha o título e o autor.';
            return;
          }
          var paginas = self.form.paginas ? parseInt(self.form.paginas, 10) : null;
          if (self.form.paginas && (isNaN(paginas) || paginas < 1)) {
            self.erroForm = 'Número de páginas inválido.';
            return;
          }

          self.salvandoForm = true;
          self.erroForm = '';
          self.mensagem = '';

          var args = {
            p_titulo: titulo,
            p_autor: autor,
            p_paginas: paginas,
            p_capa_url: self.form.capa_url || null,
            p_capa_fonte: self.form.capa_url ? (self.form.capa_fonte || null) : null
          };

          var promessa = self.editandoId
            ? EL.supabase.rpc('editar_livro_pessoal', Object.assign({ p_id: self.editandoId }, args))
            : EL.supabase.rpc('adicionar_livro_pessoal', args);

          promessa.then(function (res) {
            self.salvandoForm = false;
            if (res.error) {
              var msg = String(res.error.message || '');
              if (msg.indexOf('limite_200') !== -1) {
                self.erroForm = 'Sua biblioteca chegou a 200 livros. Tire um para adicionar outro.';
              } else {
                self.erroForm = msg || 'Não deu para salvar agora. Tente de novo em instantes.';
              }
              return;
            }
            self.fecharForm();
            return self.carregarTudo();
          }).catch(function () {
            self.salvandoForm = false;
            self.erroForm = 'Não deu para salvar agora. Tente de novo em instantes.';
          });
        },

        registrarPagina: function (l, situacao) {
          var self = this;
          self.erro = '';
          var raw = self.paginasInputs[l.id];
          var pag = (situacao === 'concluido' && l.paginas)
            ? Number(l.paginas)
            : parseInt(raw, 10);
          if (isNaN(pag) || pag < 0) {
            pag = Number(l.pagina_atual) || 0;
          }
          if (l.paginas && pag > Number(l.paginas)) {
            pag = Number(l.paginas);
          }

          EL.supabase.rpc('registrar_leitura_pessoal', {
            p_id: l.id,
            p_pagina: pag,
            p_situacao: situacao || null
          }).then(function (res) {
            if (res.error) {
              self.erro = res.error.message || 'Não deu para salvar agora. Tente de novo em instantes.';
              return;
            }
            self.paginasInputs[l.id] = String(res.data.pagina_atual || 0);
            return self.carregarTudo();
          }).catch(function () {
            self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
          });
        },

        darNota: function (l, nota) {
          var self = this;
          self.erro = '';
          EL.supabase.rpc('avaliar_livro_pessoal', {
            p_id: l.id,
            p_nota: nota
          }).then(function (res) {
            if (res.error) {
              self.erro = res.error.message || 'Não deu para salvar agora. Tente de novo em instantes.';
              return;
            }
            return self.carregarTudo();
          }).catch(function () {
            self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
          });
        },

        alternarHistorico: function (id) {
          this.historicoAbertoId = this.historicoAbertoId === id ? null : id;
        },

        pedirTirar: function (id) {
          this.confirmandoTirarId = id;
          this.erro = '';
        },

        cancelarTirar: function () {
          this.confirmandoTirarId = null;
        },

        confirmarTirar: function (l) {
          var self = this;
          self.tirandoId = l.id;
          self.erro = '';
          EL.supabase.rpc('tirar_livro_pessoal', { p_id: l.id }).then(function (res) {
            self.tirandoId = null;
            if (res.error) {
              self.erro = res.error.message || 'Não deu para salvar agora. Tente de novo em instantes.';
              return;
            }
            self.confirmandoTirarId = null;
            return self.carregarTudo();
          }).catch(function () {
            self.tirandoId = null;
            self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
          });
        },

        mostrarConviteSemSelo: function () { return !this.carregando && this.logado && !this.temSelo && this.livros.length === 0; },
        mostrarSeloVencido: function () { return !this.carregando && this.logado && !this.temSelo && this.livros.length > 0; },
        mostrarVazioComSelo: function () { return !this.carregando && this.logado && this.temSelo && this.livros.length === 0 && !this.abertoForm; },
        mostrarLista: function () { return !this.carregando && this.logado && this.livros.length > 0; },
        mostrarBotaoAdicionar: function () { return !this.carregando && this.logado && this.temSelo && !this.abertoForm; }
      };
    });
  });
})();
