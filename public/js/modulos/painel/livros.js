(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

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
      situacao: 'planejado',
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
          return EL.supabase
            .from('livros')
            .select('*')
            .order('ordem', { ascending: true })
            .order('id', { ascending: true })
            .then(function (res) {
              if (res.error) throw res.error;
              self.livros = (res.data || []).map(function (l) {
                var aviso = avisoPendenciaLivro(l);
                return Object.assign({}, l, {
                  ehAtual: l.situacao === 'atual',
                  naoEhAtual: l.situacao !== 'atual',
                  ehRascunho: !l.publicado,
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
        },

        editarLivro: function (livro) {
          var alvo = livro || this.livro;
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
            situacao: alvo.situacao || 'planejado',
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

          var payload = {
            titulo: titulo,
            autor: autor,
            editora: this.form.editora.trim() || null,
            paginas: paginas,
            ano_edicao: anoEdicao,
            isbn: isbnLimpo,
            semestre: this.form.semestre.trim() || '2027-1',
            ordem: parseInt(this.form.ordem, 10) || (this.livros.length + 1),
            situacao: this.form.situacao || 'planejado',
            publicado: publicarAgora,
            capa_url: capaUrl,
            capa_fonte: capaFonte,
            sinopse: this.form.sinopse.trim() || null,
            sinopse_fonte: this.form.sinopse_fonte.trim() || null,
            link_amazon: this.form.link_amazon.trim() || null,
            link_afiliado: Boolean(this.form.link_afiliado)
          };

          if (this.form.id) {
            if (this.slugEditadoManual && this.form.slug.trim()) {
              payload.slug = this.form.slug.trim();
            }
          } else if (this.slugEditadoManual && this.form.slug.trim()) {
            payload.slug = this.form.slug.trim();
          }
          return payload;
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

          var req = this.form.id
            ? EL.supabase.from('livros').update(payload).eq('id', this.form.id).select().single()
            : EL.supabase.from('livros').insert(payload).select().single();

          return req.then(function (res) {
            self.salvando = false;
            if (res.error) {
              self.erro = EL.admin.traduzirErroBanco(res.error);
              return null;
            }
            return self.carregarLista().then(function () {
              self.editarLivro(res.data);
              self.mensagem = publicarAgora ? 'Livro publicado.' : 'Rascunho salvo.';
              return res.data;
            });
          }).catch(function (err) {
            self.salvando = false;
            self.erro = EL.admin.traduzirErroBanco(err);
            return null;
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

        ocultarLivro: function () {
          return this.gravarLivro(false);
        },

        tornarLivroDoMes: function () {
          var livro = this.livro;
          if (!livro) return;
          this.mensagem = '';
          this.erro = '';
          var self = this;
          EL.supabase.rpc('definir_livro_do_mes', { p_livro_id: livro.id })
            .then(function (res) {
              if (res.error) {
                self.erro = EL.admin.traduzirErroBanco(res.error);
                return;
              }
              return self.carregarLista().then(function () {
                if (self.form.id === livro.id) {
                  self.form.situacao = 'atual';
                  self.form.publicado = true;
                }
                self.mensagem = 'Livro do mês atualizado.';
              });
            })
            .catch(function (err) {
              self.erro = EL.admin.traduzirErroBanco(err);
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
            self.erro = EL.admin.traduzirErroBanco(err);
          });
        },

        apagar: function () {
          if (!this.form.id || this.form.publicado) return;
          this.mensagem = '';
          this.erro = '';
          var self = this;
          EL.supabase.from('livros').delete().eq('id', this.form.id)
            .then(function (res) {
              if (res.error) {
                self.erro = EL.admin.traduzirErroBanco(res.error);
                return;
              }
              return self.carregarLista().then(function () {
                self.novoLivro();
                self.mensagem = 'Rascunho apagado.';
              });
            })
            .catch(function (err) {
              self.erro = EL.admin.traduzirErroBanco(err);
            });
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
            this.form.isbn = opcao.isbn;
          }
          this.opcoesCapa = [];
          this.mensagem = 'Capa selecionada e dados da edição preenchidos.';
        },

        aoSelecionarArquivoCapa: function (evento) {
          var arquivo = evento.target && evento.target.files ? evento.target.files[0] : null;
          if (!arquivo) return;
          this.erro = '';
          this.mensagem = '';
          var self = this;

          var garantirRascunho = this.form.slug.trim()
            ? Promise.resolve(this.form)
            : this.gravarLivro(false);

          garantirRascunho.then(function (livroSalvo) {
            if (!livroSalvo || !livroSalvo.slug) {
              if (!self.erro) self.erro = 'Preencha título e autor antes de enviar a foto da capa.';
              return;
            }
            self.enviandoFoto = true;
            return EL.painelCapas.enviarUpload(arquivo, livroSalvo.slug + '.webp')
              .then(function (urlPublica) {
                self.enviandoFoto = false;
                self.form.capa_url = urlPublica;
                self.form.capa_fonte = 'upload';
                self.mensagem = 'Foto da capa enviada.';
              });
          }).catch(function (err) {
            self.enviandoFoto = false;
            self.erro = EL.admin.traduzirErroBanco(err);
          });
        },

        marcarCapaManual: function () {
          this.form.capa_fonte = this.form.capa_url.trim() ? 'outra' : '';
        },

        podePublicar: function () {
          var temCapa = Boolean(this.form.capa_url && /^https:\/\//.test(this.form.capa_url.trim()));
          return !this.salvando && temCapa;
        },
        desabilitarPublicar: function () {
          return !this.podePublicar();
        },
        avisoFaltaPublicar: function () {
          if (!this.form.capa_url || !/^https:\/\//.test(this.form.capa_url.trim())) {
            return 'Escolha uma capa para publicar.';
          }
          return '';
        },
        semPaginasAviso: function () {
          var pag = parseInt(this.form.paginas, 10);
          return isNaN(pag) || pag <= 0;
        },
        temFaltaPublicar: function () { return Boolean(this.avisoFaltaPublicar()); },
        mostrarBotaoOcultar: function () { return Boolean(this.form.id && this.form.publicado); },
        mostrarBotaoPublicar: function () { return !this.form.publicado; },
        tamanhoSinopse: function () {
          return (this.form.sinopse || '').length + ' caracteres';
        },
        rotuloMaisDetalhes: function () {
          return this.maisDetalhes ? 'Ocultar mais detalhes' : 'Mais detalhes';
        },
        podeApagar: function () { return Boolean(this.form.id && !this.form.publicado); },
        temOpcoesCapa: function () { return this.opcoesCapa.length > 0; },
        temAvisoCapa: function () { return Boolean(this.avisoCapa); },
        temCapaPreview: function () { return Boolean(this.form.capa_url && /^https:\/\//.test(this.form.capa_url)); },
        negado: function () { return !this.carregando && this.moduloAtivo && !this.permitido; },
        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; },
        temErro: function () { return Boolean(this.erro); },
        temMensagem: function () { return Boolean(this.mensagem); }
      };
    });
  });
})();
