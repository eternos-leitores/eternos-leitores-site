(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  var ROTULOS_SITUACAO = {
    quero_ler: 'Quero ler',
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

  function montarEstrelas(livroId, notaAtual) {
    var lista = [];
    for (var n = 1; n <= 5; n++) {
      lista.push({
        livroId: livroId,
        valor: n,
        ariaLabel: n + (n === 1 ? ' estrela' : ' estrelas'),
        classe: n <= notaAtual ? 'text-gold-accent' : 'text-light-on-surface-variant'
      });
    }
    return lista;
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
        avisoIsbn: '',
        erroIsbn: '',
        leitorAberto: false,
        digitandoIsbn: false,
        isbnDigitado: '',
        buscandoIsbn: false,
        _streamCamera: null,
        _intervaloScan: null,
        erro: '',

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
                  paginaTexto: 'pág. ' + r.pagina,
                  dataTexto: r.registrado_em ? EL.formato.dataCurta(r.registrado_em) : ''
                });
              });
            }
            self.registrosPorLivro = mapaReg;

            self.livros = (res[1].data || []).map(function (l) {
              return self.decorarLivro(l);
            });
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
          var situacao = l.situacao || 'quero_ler';
          var concluido = situacao === 'concluido';
          var notaAtual = l.nota ? Number(l.nota) : 0;
          return Object.assign({}, l, {
            situacao: situacao,
            temCapa: Boolean(l.capa_url),
            semCapa: !l.capa_url,
            temPaginas: Boolean(paginas),
            maxPagina: paginas || 20000,
            paginaInput: String(atual),
            porcentagem: pct,
            resumoTexto: resumo,
            situacaoTexto: ROTULOS_SITUACAO[situacao] || situacao,
            concluido: concluido,
            notaAtual: notaAtual,
            estrelas: montarEstrelas(l.id, notaAtual),
            mostrarNotaLeitura: Boolean(!this.temSelo && concluido && notaAtual > 0),
            notaLeituraTexto: notaAtual + '/5',
            classeProgresso: concluido ? 'el-progresso el-progresso-concluido w-full' : 'el-progresso w-full',
            registros: registros,
            temRegistros: registros.length > 0,
            historicoAberto: false,
            rotuloHistorico: 'Ver histórico',
            confirmandoTirar: false,
            naoConfirmandoTirar: true,
            tirando: false,
            textoConfirmarTirar: 'Tirar ' + (l.titulo || '') + ' da sua biblioteca? O registro de leitura dele também some.'
          });
        },

        abrirNovo: function () {
          this.form = formVazio();
          this.editandoId = null;
          this.capasEncontradas = [];
          this.avisoCapas = '';
          this.erroForm = '';
          this.avisoIsbn = '';
          this.erroIsbn = '';
          this.digitandoIsbn = false;
          this.isbnDigitado = '';
          this.abertoForm = true;
        },

        abrirEditar: function () {
          var l = this.livro;
          if (!l) return;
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
          this.avisoIsbn = '';
          this.erroIsbn = '';
          this.digitandoIsbn = false;
          this.isbnDigitado = '';
          this.abertoForm = true;
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },

        fecharForm: function () {
          this.fecharLeitor();
          this.abertoForm = false;
          this.editandoId = null;
          this.capasEncontradas = [];
          this.avisoCapas = '';
          this.avisoIsbn = '';
          this.erroIsbn = '';
          this.digitandoIsbn = false;
          this.isbnDigitado = '';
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
              self.avisoCapas = 'Você já fez 50 buscas hoje. Tente amanhã ou preencha os dados à mão.';
              return;
            }
            if (!r.ok) {
              self.avisoCapas = (r.data && r.data.erro) || 'Não deu para buscar capas agora.';
              return;
            }
            var lista = Array.isArray(r.data && r.data.capas) ? r.data.capas : [];
            self.capasEncontradas = lista.map(function (c) {
              var info = c.editora || c.ano || '';
              if (c.editora && c.ano) info = c.editora + ' · ' + c.ano;
              return Object.assign({}, c, {
                url: c.url || c.capa_url || '',
                altTexto: c.titulo || 'Capa',
                infoLinha: info,
                temPaginas: Boolean(c.paginas),
                paginasTexto: c.paginas ? (c.paginas + ' p.') : ''
              });
            });
            if (lista.length === 0) {
              self.avisoCapas = (r.data && r.data.teto === true)
                ? 'Hoje o site já usou todas as buscas disponíveis. Preencha os dados à mão ou tente amanhã.'
                : 'Nenhuma capa encontrada. Você pode salvar o livro sem capa.';
            }
          }).catch(function () {
            self.buscandoCapas = false;
            self.avisoCapas = 'Não deu para salvar agora. Tente de novo em instantes.';
          });
        },

        escolherCapa: function () {
          var capa = this.capa;
          if (!capa) return;
          this.form.capa_url = capa.url || capa.capa_url || '';
          this.form.capa_fonte = capa.fonte || capa.capa_fonte || 'google_books';
          if (!this.form.paginas && capa.paginas) {
            this.form.paginas = String(capa.paginas);
          }
          this.capasEncontradas = [];
        },

        removerCapa: function () {
          this.form.capa_url = '';
          this.form.capa_fonte = '';
        },

        calcularDvEan13: function (d12) {
          var soma = 0;
          for (var i = 0; i < 12; i++) {
            soma += parseInt(d12[i], 10) * (i % 2 === 0 ? 1 : 3);
          }
          return String((10 - (soma % 10)) % 10);
        },

        validarEConverterIsbn: function (raw, vindoDaCamera) {
          var limpo = String(raw || '').toUpperCase().replace(/[^0-9X]/g, '');
          if (limpo.length === 13 && /^[0-9]{13}$/.test(limpo)) {
            if (this.calcularDvEan13(limpo.slice(0, 12)) !== limpo[12]) {
              return { ok: false, motivo: vindoDaCamera ? 'formato' : 'digito' };
            }
            if (limpo.slice(0, 3) !== '978' && limpo.slice(0, 3) !== '979') {
              return { ok: false, motivo: 'nao_livro' };
            }
            return { ok: true, isbn: limpo };
          }
          if (!vindoDaCamera && limpo.length === 10 && /^[0-9]{9}[0-9X]$/.test(limpo)) {
            var soma10 = 0;
            for (var j = 0; j < 9; j++) soma10 += parseInt(limpo[j], 10) * (10 - j);
            soma10 += (limpo[9] === 'X' ? 10 : parseInt(limpo[9], 10));
            if (soma10 % 11 !== 0) return { ok: false, motivo: 'digito' };
            var base12 = '978' + limpo.slice(0, 9);
            return { ok: true, isbn: base12 + this.calcularDvEan13(base12) };
          }
          return { ok: false, motivo: 'digito' };
        },

        pararCamera: function () {
          if (this._intervaloScan) {
            clearInterval(this._intervaloScan);
            this._intervaloScan = null;
          }
          if (this._streamCamera) {
            try {
              this._streamCamera.getTracks().forEach(function (t) { t.stop(); });
            } catch (_) {}
            this._streamCamera = null;
          }
          var video = document.getElementById('el-isbn-video');
          if (video) video.srcObject = null;
        },

        fecharLeitor: function () {
          this.pararCamera();
          this.leitorAberto = false;
        },

        abrirDigitacaoIsbn: function () {
          this.pararCamera();
          this.leitorAberto = false;
          this.digitandoIsbn = true;
          this.erroIsbn = '';
        },

        criarDetectorEan13: function () {
          if (typeof window.BarcodeDetector === 'function' && typeof window.BarcodeDetector.getSupportedFormats === 'function') {
            return window.BarcodeDetector.getSupportedFormats().then(function (formatos) {
              if (Array.isArray(formatos) && formatos.indexOf('ean_13') !== -1) {
                return new window.BarcodeDetector({ formats: ['ean_13'] });
              }
              return null;
            }).catch(function () { return null; });
          }
          return Promise.resolve(null);
        },

        abrirLeitor: function () {
          var self = this;
          self.erroIsbn = '';
          self.avisoIsbn = '';
          self.digitandoIsbn = false;

          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            self.erroIsbn = 'Não conseguimos abrir a câmera. Digite o ISBN.';
            self.digitandoIsbn = true;
            return;
          }

          self.criarDetectorEan13().then(function (detectorNativo) {
            if (detectorNativo) return detectorNativo;
            return import('/js/vendor/barcode-detector.js').then(function (mod) {
              if (mod && mod.BarcodeDetector) {
                return new mod.BarcodeDetector({ formats: ['ean_13'] });
              }
              return null;
            }).catch(function () { return null; });
          }).then(function (detector) {
            if (!detector) {
              self.erroIsbn = 'Não conseguimos abrir a câmera. Digite o ISBN.';
              self.digitandoIsbn = true;
              return;
            }
            self.leitorAberto = true;
            return navigator.mediaDevices.getUserMedia({
              video: { facingMode: { ideal: 'environment' } },
              audio: false
            }).then(function (stream) {
              self._streamCamera = stream;
              var video = document.getElementById('el-isbn-video');
              if (!video) {
                self.fecharLeitor();
                return;
              }
              video.srcObject = stream;
              return video.play().then(function () {
                var processando = false;
                self._intervaloScan = setInterval(function () {
                  if (processando || !self.leitorAberto || video.readyState < 2) return;
                  processando = true;
                  detector.detect(video).then(function (codigos) {
                    processando = false;
                    if (!Array.isArray(codigos) || codigos.length === 0) return;
                    var raw = codigos[0].rawValue || '';
                    var val = self.validarEConverterIsbn(raw, true);
                    if (!val.ok) {
                      if (val.motivo === 'nao_livro') {
                        self.fecharLeitor();
                        self.erroIsbn = 'Esse código não é de livro. Procure o que começa com 978 ou 979.';
                        self.digitandoIsbn = true;
                      }
                      return;
                    }
                    self.fecharLeitor();
                    self.isbnDigitado = val.isbn;
                    self.consultarIsbnApi(val.isbn);
                  }).catch(function () {
                    processando = false;
                  });
                }, 200);
              });
            });
          }).catch(function (err) {
            self.fecharLeitor();
            self.digitandoIsbn = true;
            if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
              self.erroIsbn = 'Sem acesso à câmera. Libere a câmera nas configurações do navegador ou digite o ISBN.';
            } else {
              self.erroIsbn = 'Não conseguimos abrir a câmera. Digite o ISBN.';
            }
          });
        },

        buscarIsbnDigitado: function () {
          var self = this;
          self.erroIsbn = '';
          self.avisoIsbn = '';
          var val = self.validarEConverterIsbn(self.isbnDigitado, false);
          if (!val.ok) {
            self.erroIsbn = val.motivo === 'nao_livro'
              ? 'Esse código não é de livro. Procure o que começa com 978 ou 979.'
              : 'Esse ISBN não parece certo. Confira os 13 números atrás do livro.';
            return;
          }
          self.consultarIsbnApi(val.isbn);
        },

        consultarIsbnApi: function (isbn13) {
          var self = this;
          self.buscandoIsbn = true;
          self.erroIsbn = '';
          self.avisoIsbn = '';
          EL.supabase.auth.getSession().then(function (sessRes) {
            var token = sessRes && sessRes.data && sessRes.data.session ? sessRes.data.session.access_token : '';
            return fetch('/api/isbn?isbn=' + encodeURIComponent(isbn13), {
              headers: token ? { Authorization: 'Bearer ' + token } : {}
            });
          }).then(function (resp) {
            return resp.json().catch(function () { return {}; }).then(function (data) {
              return { status: resp.status, ok: resp.ok, data: data };
            });
          }).then(function (r) {
            self.buscandoIsbn = false;
            if (r.status === 429) {
              self.erroIsbn = 'Você já fez 50 buscas hoje. Tente amanhã ou preencha os dados à mão.';
              return;
            }
            if (!r.ok) {
              self.erroIsbn = (r.data && r.data.erro) || 'Não deu para salvar agora. Tente de novo em instantes.';
              return;
            }
            var livro = r.data && r.data.livro;
            if (!livro) {
              self.erroIsbn = (r.data && r.data.teto === true)
                ? 'Hoje o site já usou todas as buscas disponíveis. Preencha os dados à mão ou tente amanhã.'
                : 'Não encontramos esse ISBN. Preencha os dados à mão ou busque a capa pelo título.';
              return;
            }
            if (livro.titulo) self.form.titulo = livro.titulo;
            if (livro.autor) self.form.autor = livro.autor;
            if (livro.paginas) self.form.paginas = String(livro.paginas);
            if (livro.capa_url && /^https:\/\//i.test(livro.capa_url)) {
              self.form.capa_url = livro.capa_url;
              self.form.capa_fonte = livro.capa_fonte || 'brasilapi';
            }
            self.digitandoIsbn = false;
            self.avisoIsbn = 'Encontramos o livro! Confira os dados e toque em Salvar.';
            // Revisão 74: sem capa em nenhuma fonte do ISBN, abre sozinha a grade de "Buscar capa".
            if ((!livro.capa_url || !/^https:\/\//i.test(livro.capa_url)) && self.form.titulo) {
              self.buscarCapas();
            }
          }).catch(function () {
            self.buscandoIsbn = false;
            self.erroIsbn = 'Não deu para salvar agora. Tente de novo em instantes.';
          });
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

        _registrar: function (l, situacao) {
          var self = this;
          if (!l) return;
          self.erro = '';
          var pag = (situacao === 'concluido' && l.paginas)
            ? Number(l.paginas)
            : parseInt(l.paginaInput, 10);
          if (isNaN(pag) || pag < 0) pag = Number(l.pagina_atual) || 0;
          if (l.paginas && pag > Number(l.paginas)) pag = Number(l.paginas);

          EL.supabase.rpc('registrar_leitura_pessoal', {
            p_id: l.id,
            p_pagina: pag,
            p_situacao: situacao || null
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

        registrarPagina: function () { this._registrar(this.livro, null); },
        marcarConcluido: function () { this._registrar(this.livro, 'concluido'); },
        marcarAbandonado: function () { this._registrar(this.livro, 'abandonado'); },

        darNota: function () {
          var est = this.est;
          if (!est) return;
          var self = this;
          self.erro = '';
          EL.supabase.rpc('avaliar_livro_pessoal', {
            p_id: est.livroId,
            p_nota: est.valor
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

        alternarHistorico: function () {
          var l = this.livro;
          if (!l) return;
          l.historicoAberto = !l.historicoAberto;
          l.rotuloHistorico = l.historicoAberto ? 'Esconder histórico' : 'Ver histórico';
        },

        pedirTirar: function () {
          var alvo = this.livro;
          if (!alvo) return;
          this.livros.forEach(function (x) {
            x.confirmandoTirar = (x.id === alvo.id);
            x.naoConfirmandoTirar = (x.id !== alvo.id);
          });
          this.erro = '';
        },

        cancelarTirar: function () {
          this.livros.forEach(function (x) {
            x.confirmandoTirar = false;
            x.naoConfirmandoTirar = true;
          });
        },

        confirmarTirar: function () {
          var l = this.livro;
          if (!l) return;
          var self = this;
          l.tirando = true;
          self.erro = '';
          EL.supabase.rpc('tirar_livro_pessoal', { p_id: l.id }).then(function (res) {
            l.tirando = false;
            if (res.error) {
              self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
              return;
            }
            return self.carregarTudo();
          }).catch(function () {
            l.tirando = false;
            self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
          });
        },

        tituloForm: function () { return this.editandoId ? 'Editar' : 'Adicionar livro'; },
        rotuloBuscarCapa: function () { return this.buscandoCapas ? 'Buscando...' : 'Buscar capa'; },
        rotuloBuscarIsbn: function () { return this.buscandoIsbn ? 'Buscando...' : 'Buscar'; },
        temErro: function () { return Boolean(this.erro); },
        temErroForm: function () { return Boolean(this.erroForm); },
        temAvisoCapas: function () { return Boolean(this.avisoCapas); },
        temAvisoIsbn: function () { return Boolean(this.avisoIsbn); },
        temErroIsbn: function () { return Boolean(this.erroIsbn); },
        temCapaForm: function () { return Boolean(this.form.capa_url); },
        temCapasEncontradas: function () { return this.capasEncontradas.length > 0; },
        mostrarConviteSemSelo: function () { return !this.carregando && this.logado && !this.temSelo && this.livros.length === 0; },
        mostrarSeloVencido: function () { return !this.carregando && this.logado && !this.temSelo && this.livros.length > 0; },
        mostrarVazioComSelo: function () { return !this.carregando && this.logado && this.temSelo && this.livros.length === 0 && !this.abertoForm; },
        mostrarLista: function () { return !this.carregando && this.logado && this.livros.length > 0; },
        mostrarBotaoAdicionar: function () { return !this.carregando && this.logado && this.temSelo && !this.abertoForm; }
      };
    });
  });
})();
