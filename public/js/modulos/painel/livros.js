(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  var MESES_NOMES = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];

  function formatarMesAnoCap(isoDate) {
    var m = String(isoDate || '').match(/^(\d{4})-(\d{2})/);
    if (!m) return '';
    var mesIdx = parseInt(m[2], 10) - 1;
    if (mesIdx < 0 || mesIdx > 11) return '';
    return MESES_NOMES[mesIdx] + ' de ' + m[1];
  }

  function formatarMesLeituraInput(isoDate) {
    var m = String(isoDate || '').match(/^(\d{4}-\d{2})/);
    return m ? m[1] : '';
  }

  function mesInputParaDate(valor) {
    var m = String(valor || '').trim().match(/^(\d{4})-(\d{2})$/);
    return m ? (m[1] + '-' + m[2] + '-01') : null;
  }

  function formVazio() {
    return {
      id: null,
      titulo: '',
      autor: '',
      editora: '',
      paginas: '',
      ano_edicao: '',
      isbn: '',
      slug: '',
      semestre: '2027-1',
      ordem: 0,
      mes_input: '',
      publicado: false,
      capa_url: '',
      capa_fonte: '',
      sinopse: '',
      sinopse_fonte: '',
      link_amazon: '',
      link_afiliado: false
    };
  }

  function avisoPendenciaLivro(livro) {
    if (livro.publicado) return '';
    var faltas = [];
    if (!livro.capa_url) faltas.push('sem capa');
    if (!livro.paginas) faltas.push('sem páginas');
    return faltas.join(' · ');
  }

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaAdminLivros', function () {
      return {
        carregando: true,
        permitido: false,
        moduloAtivo: true,
        livros: [],
        form: formVazio(),
        slugEditadoManual: false,
        maisDetalhes: false,
        salvando: false,
        buscandoCapa: false,
        enviandoFoto: false,
        opcoesCapa: [],
        avisoCapa: '',
        mensagem: '',
        erro: '',
        modalApagar: null,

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
            console.error('admin/livros init:', err);
            self.erro = EL.admin.traduzirErroBanco(err);
            self.carregando = false;
          });
        },

        carregarLista: function () {
          var self = this;
          return Promise.all([
            EL.supabase
              .from('livros')
              .select('id, slug, titulo, autor, editora, paginas, ano_edicao, isbn, capa_url, capa_fonte, sinopse, sinopse_fonte, link_amazon, link_afiliado, semestre, ordem, publicado, mes_leitura')
              .order('mes_leitura', { ascending: true, nullsFirst: false })
              .order('ordem', { ascending: true })
              .order('id', { ascending: true }),
            EL.supabase
              .from('livros_mes')
              .select('id, situacao_mes')
          ]).then(function (res) {
            var resLivros = res[0];
            var resMes = res[1];
            if (resLivros.error) throw resLivros.error;
            var mapaMes = {};
            if (resMes && !resMes.error && Array.isArray(resMes.data)) {
              resMes.data.forEach(function (r) {
                mapaMes[r.id] = r.situacao_mes;
              });
            }
            self.livros = (resLivros.data || []).map(function (l) {
              var sitMes = mapaMes[l.id] || 'sem_mes';
              var aviso = avisoPendenciaLivro(l);
              var mesTexto = l.mes_leitura ? ('Leitura de ' + formatarMesAnoCap(l.mes_leitura).toLowerCase()) : 'Ainda sem mês';
              return Object.assign({}, l, {
                situacao_mes: sitMes,
                ehAtual: sitMes === 'atual',
                ehRascunho: !l.publicado,
                mesTexto: mesTexto,
                avisoPendencia: aviso,
                temPendencia: Boolean(aviso)
              });
            });
          });
        },

        novoLivro: function () {
          this.form = formVazio();
          this.form.ordem = this.livros.length + 1;
          this.slugEditadoManual = false;
          this.maisDetalhes = false;
          this.opcoesCapa = [];
          this.avisoCapa = '';
          this.mensagem = '';
          this.erro = '';
          this.modalApagar = null;
        },

        editarLivro: function (livro) {
          var alvo = (livro && livro.id !== undefined) ? livro : this.livro;
          if (!alvo) return;
          this.form = {
            id: alvo.id,
            titulo: alvo.titulo || '',
            autor: alvo.autor || '',
            editora: alvo.editora || '',
            paginas: alvo.paginas ? String(alvo.paginas) : '',
            ano_edicao: alvo.ano_edicao ? String(alvo.ano_edicao) : '',
            isbn: alvo.isbn || '',
            slug: alvo.slug || '',
            semestre: alvo.semestre || '2027-1',
            ordem: alvo.ordem || 0,
            mes_input: formatarMesLeituraInput(alvo.mes_leitura),
            publicado: Boolean(alvo.publicado),
            capa_url: alvo.capa_url || '',
            capa_fonte: alvo.capa_fonte || '',
            sinopse: alvo.sinopse || '',
            sinopse_fonte: alvo.sinopse_fonte || '',
            link_amazon: alvo.link_amazon || '',
            link_afiliado: Boolean(alvo.link_afiliado)
          };
          this.slugEditadoManual = false;
          this.opcoesCapa = [];
          this.avisoCapa = '';
          this.mensagem = '';
          this.erro = '';
          this.modalApagar = null;
        },

        marcarSlugManual: function () {
          this.slugEditadoManual = true;
        },

        alternarMaisDetalhes: function () {
          this.maisDetalhes = !this.maisDetalhes;
        },

        montarPayload: function (publicarAgora) {
          var titulo = this.form.titulo.trim();
          var autor = this.form.autor.trim();
          var isbnLimpo = this.form.isbn.replace(/[^0-9Xx]/g, '').toUpperCase() || null;
          var paginas = this.form.paginas ? parseInt(this.form.paginas, 10) : null;
          var anoEdicao = this.form.ano_edicao ? parseInt(this.form.ano_edicao, 10) : null;
          var capaUrl = this.form.capa_url.trim() || null;
          var capaFonte = capaUrl ? (this.form.capa_fonte || 'outra') : null;
          var mesLeitura = mesInputParaDate(this.form.mes_input);
          var semestrePayload = this.semestreCalculadoForm() || this.form.semestre.trim() || '2027-1';

          var payload = {
            titulo: titulo,
            autor: autor,
            editora: this.form.editora.trim() || null,
            paginas: paginas,
            ano_edicao: anoEdicao,
            isbn: isbnLimpo,
            semestre: semestrePayload,
            ordem: parseInt(this.form.ordem, 10) || (this.livros.length + 1),
            mes_leitura: mesLeitura,
            publicado: publicarAgora,
            capa_url: capaUrl,
            capa_fonte: capaFonte,
            sinopse: this.form.sinopse.trim() || null,
            sinopse_fonte: this.form.sinopse_fonte.trim() || null,
            link_amazon: this.form.link_amazon.trim() || null,
            link_afiliado: Boolean(this.form.link_afiliado)
          };

          if (this.slugEditadoManual && this.form.slug.trim()) {
            payload.slug = this.form.slug.trim();
          }
          return payload;
        },

        tratarErroSalvar: function (err, mesDate) {
          console.error('Erro ao salvar livro:', err);
          var msg = String((err && (err.message || err.details)) || '');
          if (err && err.code === '23505' && msg.indexOf('livros_um_por_mes') !== -1 && mesDate) {
            var self = this;
            return EL.supabase
              .from('livros')
              .select('titulo')
              .eq('mes_leitura', mesDate)
              .limit(1)
              .then(function (r) {
                var outro = (r.data && r.data[0] && r.data[0].titulo) ? r.data[0].titulo : 'outro livro';
                self.erro = formatarMesAnoCap(mesDate) + ' já tem um livro: ' + outro + '. Escolha outro mês.';
              })
              .catch(function () {
                self.erro = formatarMesAnoCap(mesDate) + ' já tem um livro. Escolha outro mês.';
              });
          }
          if (msg.indexOf('livros_publicado_com_capa') !== -1) {
            this.erro = 'Escolha uma capa para publicar';
            return Promise.resolve();
          }
          this.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
          return Promise.resolve();
        },

        gravarLivro: function (publicarAgora) {
          this.mensagem = '';
          this.erro = '';
          var titulo = this.form.titulo.trim();
          var autor = this.form.autor.trim();
          if (!titulo || !autor) {
            this.erro = 'Preencha título e autor.';
            return Promise.resolve(null);
          }

          var payload = this.montarPayload(publicarAgora);
          this.salvando = true;
          var self = this;
          var eraEdicao = Boolean(this.form.id);

          var req = eraEdicao
            ? EL.supabase.from('livros').update(payload).eq('id', this.form.id).select()
            : EL.supabase.from('livros').insert(payload).select();

          return req.then(function (res) {
            self.salvando = false;
            if (res.error) {
              return self.tratarErroSalvar(res.error, payload.mes_leitura).then(function () { return null; });
            }
            var salvo = Array.isArray(res.data) ? res.data[0] : res.data;
            if (!salvo) {
              console.error('Update em livros retornou zero linhas para id:', self.form.id);
              self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
              return null;
            }
            return self.carregarLista().then(function () {
              self.editarLivro(salvo);
              self.mensagem = eraEdicao ? 'Alterações salvas!' : (publicarAgora ? 'Alterações salvas!' : 'Rascunho salvo.');
              return salvo;
            });
          }).catch(function (err) {
            self.salvando = false;
            return self.tratarErroSalvar(err, payload.mes_leitura).then(function () { return null; });
          });
        },

        salvarRascunho: function () {
          return this.gravarLivro(false);
        },

        publicarLivro: function () {
          return this.gravarLivro(true);
        },

        salvarAlteracoes: function () {
          return this.gravarLivro(Boolean(this.form.publicado));
        },

        mostrarNoSite: function () {
          if (!this.form.id) return Promise.resolve(null);
          return this.gravarLivro(true);
        },

        tirarDoSiteDireto: function (livroId) {
          var self = this;
          this.mensagem = '';
          this.erro = '';
          return EL.supabase
            .from('livros')
            .update({ publicado: false })
            .eq('id', livroId)
            .select()
            .then(function (res) {
              if (res.error) {
                console.error('Erro ao tirar do site:', res.error);
                self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
                return;
              }
              var salvo = Array.isArray(res.data) ? res.data[0] : res.data;
              self.modalApagar = null;
              return self.carregarLista().then(function () {
                if (salvo && self.form.id === livroId) self.editarLivro(salvo);
                self.mensagem = 'Alterações salvas!';
              });
            });
        },

        subirLivro: function () {
          this.moverOrdem(this.idx, -1);
        },

        descerLivro: function () {
          this.moverOrdem(this.idx, 1);
        },

        moverOrdem: function (indice, direcao) {
          var alvo = indice + direcao;
          if (alvo < 0 || alvo >= this.livros.length) return;
          var lista = this.livros.slice();
          var temp = lista[indice];
          lista[indice] = lista[alvo];
          lista[alvo] = temp;

          var self = this;
          var updates = lista.map(function (item, idx) {
            return EL.supabase.from('livros').update({ ordem: idx + 1 }).eq('id', item.id);
          });
          Promise.all(updates).then(function () {
            return self.carregarLista();
          }).catch(function (err) {
            console.error('moverOrdem:', err);
            self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
          });
        },

        pedirApagarLivro: function () {
          if (!this.form.id) return;
          var self = this;
          var livroId = this.form.id;
          var titulo = this.form.titulo.trim() || 'este livro';
          this.mensagem = '';
          this.erro = '';
          EL.supabase.rpc('livro_em_uso', { p_livro: livroId })
            .then(function (res) {
              if (res.error) {
                console.error('livro_em_uso:', res.error);
                self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
                return;
              }
              var uso = res.data || {};
              var total = (Number(uso.leituras) || 0) + (Number(uso.registros) || 0) + (Number(uso.encontros) || 0) + (Number(uso.avaliacoes) || 0);
              if (total > 0) {
                self.modalApagar = {
                  id: livroId,
                  emUso: true,
                  texto: titulo + ' já tem leituras ou encontros, então não pode ser apagado. Você pode tirá-lo do site, e as leituras ficam guardadas.'
                };
              } else {
                self.modalApagar = {
                  id: livroId,
                  emUso: false,
                  texto: 'Apagar ' + titulo + ' de vez? Isso não pode ser desfeito.'
                };
              }
            })
            .catch(function (err) {
              console.error('livro_em_uso catch:', err);
              self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
            });
        },

        cancelarApagar: function () {
          this.modalApagar = null;
        },

        confirmarApagar: function () {
          if (!this.modalApagar || this.modalApagar.emUso) return;
          var self = this;
          var livroId = this.modalApagar.id;
          EL.supabase.rpc('apagar_livro', { p_livro: livroId })
            .then(function (res) {
              if (res.error) {
                console.error('apagar_livro:', res.error);
                self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
                self.modalApagar = null;
                return;
              }
              self.modalApagar = null;
              return self.carregarLista().then(function () {
                self.novoLivro();
              });
            })
            .catch(function (err) {
              console.error('apagar_livro catch:', err);
              self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
              self.modalApagar = null;
            });
        },

        tirarDoSiteModal: function () {
          if (!this.modalApagar) return;
          this.tirarDoSiteDireto(this.modalApagar.id);
        },

        buscarCapas: function () {
          this.avisoCapa = '';
          this.erro = '';
          this.opcoesCapa = [];
          var titulo = this.form.titulo.trim();
          var autor = this.form.autor.trim();
          if (!titulo) {
            this.erro = 'Digite o título do livro antes de buscar capas.';
            return;
          }
          this.buscandoCapa = true;
          var self = this;

          EL.painelCapas.buscar({ titulo: titulo, autor: autor })
            .then(function (dados) {
              self.buscandoCapa = false;
              var lista = Array.isArray(dados.capas) ? dados.capas : (dados.itens || []);
              self.opcoesCapa = lista.map(function (it) {
                var partesMeta = [];
                if (it.editora) partesMeta.push(it.editora);
                if (it.ano) partesMeta.push(it.ano);
                if (it.paginas) partesMeta.push(it.paginas + ' pág.');
                return Object.assign({}, it, {
                  metaTexto: partesMeta.join(' · ') || it.fonte
                });
              });
              var falhas = Array.isArray(dados.falhas) ? dados.falhas : [];
              if (falhas.length > 0) {
                var statusPorFonte = {};
                falhas.forEach(function (f) {
                  if (!statusPorFonte[f.fonte]) statusPorFonte[f.fonte] = f.status;
                });
                var partesFalha = ['google', 'openlibrary'].map(function (f) {
                  return f + ' ' + (statusPorFonte[f] !== undefined ? statusPorFonte[f] : 'ok');
                });
                self.avisoCapa = partesFalha.join(' · ');
              } else if (dados.aviso) {
                self.avisoCapa = dados.aviso;
              }
              if (self.opcoesCapa.length === 0 && !self.avisoCapa) {
                self.avisoCapa = 'Não achei capas para esse título e autor. Confira a grafia, envie uma foto ou cole o endereço da imagem.';
              }
            })
            .catch(function (err) {
              self.buscandoCapa = false;
              console.error('buscarCapas:', err);
              self.erro = err.message || 'Erro ao buscar capas.';
            });
        },

        escolherCapa: function () {
          var opcao = this.op;
          if (!opcao) return;
          this.form.capa_url = opcao.url;
          this.form.capa_fonte = opcao.fonte;
          if (!this.form.editora.trim() && opcao.editora) {
            this.form.editora = opcao.editora;
          }
          if (!String(this.form.paginas || '').trim() && opcao.paginas) {
            this.form.paginas = String(opcao.paginas);
          }
          if (!String(this.form.ano_edicao || '').trim() && opcao.ano) {
            this.form.ano_edicao = String(opcao.ano);
          }
          if (!this.form.isbn.trim() && opcao.isbn) {
            this.form.isbn = String(opcao.isbn).replace(/[^0-9Xx]/g, '').toUpperCase();
          }
          this.opcoesCapa = [];
        },

        marcarCapaManual: function () {
          this.form.capa_fonte = this.form.capa_url.trim() ? 'outra' : '';
        },

        aoSelecionarArquivoCapa: function (ev) {
          var input = ev.target;
          var arquivo = input && input.files ? input.files[0] : null;
          if (!arquivo) return;
          this.erro = '';
          this.mensagem = '';
          var self = this;

          var garantirRascunho = this.form.id && this.form.slug
            ? Promise.resolve({ id: this.form.id, slug: this.form.slug })
            : this.gravarLivro(false);

          garantirRascunho.then(function (livroSalvo) {
            if (!livroSalvo || !livroSalvo.slug) {
              if (input) input.value = '';
              return;
            }
            self.enviandoFoto = true;
            return EL.painelCapas.enviarUpload(arquivo, livroSalvo.slug + '.webp')
              .then(function (urlPublica) {
                self.enviandoFoto = false;
                self.form.capa_url = urlPublica;
                self.form.capa_fonte = 'upload';
                self.mensagem = 'Foto da capa enviada.';
                if (input) input.value = '';
              });
          }).catch(function (err) {
            self.enviandoFoto = false;
            console.error('upload capa:', err);
            self.erro = EL.admin.traduzirErroBanco(err);
            if (input) input.value = '';
          });
        },

        temCapaPreview: function () { return Boolean(this.form.capa_url && this.form.capa_url.trim()); },
        temOpcoesCapa: function () { return this.opcoesCapa.length > 0; },
        temAvisoCapa: function () { return Boolean(this.avisoCapa); },
        faltaCapaPublicar: function () { return !this.form.capa_url || !this.form.capa_url.trim(); },
        desabilitarPublicar: function () { return this.salvando || this.faltaCapaPublicar(); },
        avisoFaltaPublicar: function () {
          return this.faltaCapaPublicar() ? 'Escolha uma capa para publicar' : '';
        },
        temFaltaPublicar: function () { return Boolean(this.avisoFaltaPublicar()); },
        semPaginasAviso: function () { return !String(this.form.paginas || '').trim(); },
        temMesNoForm: function () { return Boolean(this.form.mes_input && /^\d{4}-\d{2}$/.test(this.form.mes_input)); },
        semMesNoForm: function () { return !this.temMesNoForm(); },
        semestreCalculadoForm: function () {
          var m = String(this.form.mes_input || '').match(/^(\d{4})-(\d{2})$/);
          if (!m) return '';
          var mesNum = parseInt(m[2], 10);
          return m[1] + '-' + (mesNum <= 6 ? '1' : '2');
        },
        ehNovo: function () { return !this.form.id; },
        ehEdicao: function () { return Boolean(this.form.id); },
        mostrarMostrarNoSite: function () { return Boolean(this.form.id && !this.form.publicado); },
        podeApagar: function () { return Boolean(this.form.id); },
        temModalApagar: function () { return Boolean(this.modalApagar); },
        modalApagarEmUso: function () { return Boolean(this.modalApagar && this.modalApagar.emUso); },
        modalApagarLivre: function () { return Boolean(this.modalApagar && !this.modalApagar.emUso); },
        modalApagarTexto: function () { return this.modalApagar ? this.modalApagar.texto : ''; },
        rotuloMaisDetalhes: function () { return this.maisDetalhes ? 'Menos detalhes' : 'Mais detalhes'; },
        tamanhoSinopse: function () { return (this.form.sinopse || '').length + ' car.'; },
        negado: function () { return !this.carregando && this.moduloAtivo && !this.permitido; },
        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; },
        temErro: function () { return Boolean(this.erro); },
        temMensagem: function () { return Boolean(this.mensagem); }
      };
    });
  });
})();
