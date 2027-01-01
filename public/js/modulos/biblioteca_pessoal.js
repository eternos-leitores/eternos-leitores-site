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
      isbn: '',
      capa_url: '',
      capa_fonte: '',
      capa_arquivo_antigo: '',
      foto_blob: null,
      foto_ext: 'webp',
      foto_preview: ''
    };
  }

  function formatarMediaTexto(media, total) {
    var m = Number(media);
    var t = parseInt(total, 10);
    if (!isFinite(m) || isNaN(t) || t < 3) return '';
    return 'Nota dos leitores: ' + m.toFixed(1).replace('.', ',') + ' · ' + t + ' avaliações';
  }

  function reduzirFotoCapa(file) {
    var tipo = String(file.type || '').toLowerCase();
    if (tipo !== 'image/jpeg' && tipo !== 'image/png' && tipo !== 'image/webp') {
      return Promise.reject(new Error('Escolha uma foto em JPG, PNG ou WEBP.'));
    }
    if (file.size > 5 * 1024 * 1024) {
      return Promise.reject(new Error('Essa imagem é grande demais. Escolha uma de até 5 MB.'));
    }
    var lerBitmap = typeof createImageBitmap === 'function'
      ? createImageBitmap(file, { imageOrientation: 'from-image' })
      : new Promise(function (resolve, reject) {
          var url = URL.createObjectURL(file);
          var img = new Image();
          img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
          img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Escolha uma foto em JPG, PNG ou WEBP.')); };
          img.src = url;
        });

    return lerBitmap.then(function (bmp) {
      var w = bmp.width || bmp.naturalWidth || 600;
      var h = bmp.height || bmp.naturalHeight || 900;
      var maxLado = 600;
      var escala = Math.max(w, h) > maxLado ? (maxLado / Math.max(w, h)) : 1;
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * escala));
      canvas.height = Math.max(1, Math.round(h * escala));
      canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
      if (typeof bmp.close === 'function') bmp.close();

      function paraBlob(mime, qualidade) {
        return new Promise(function (resolve) {
          canvas.toBlob(function (b) { resolve(b); }, mime, qualidade);
        });
      }

      return paraBlob('image/webp', 0.8).then(function (b) {
        if (b && b.type === 'image/webp') {
          if (b.size > 90 * 1024) {
            return paraBlob('image/webp', 0.65).then(function (b2) {
              return { blob: b2 || b, ext: 'webp' };
            });
          }
          return { blob: b, ext: 'webp' };
        }
        return paraBlob('image/jpeg', 0.8).then(function (bj) {
          if (!bj) throw new Error('Não deu para salvar agora. Tente de novo em instantes.');
          return { blob: bj, ext: 'jpg' };
        });
      });
    });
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
        erroFoto: '',
        mediaFormTexto: '',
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
              .select('id, titulo, autor, paginas, isbn, capa_url, capa_fonte, capa_arquivo, situacao, pagina_atual, nota, concluido_em, criado_em, atualizado_em')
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

            var brutos = res[1].data || [];
            var arquivos = brutos.filter(function (l) { return Boolean(l.capa_arquivo); }).map(function (l) { return l.capa_arquivo; });
            var assinarPromise = arquivos.length > 0
              ? EL.supabase.storage.from('capas-pessoais').createSignedUrls(arquivos, 3600).then(function (r) {
                  var mapa = {};
                  if (r && !r.error && Array.isArray(r.data)) {
                    r.data.forEach(function (it) {
                      if (it.path && it.signedUrl) mapa[it.path] = it.signedUrl;
                    });
                  }
                  return mapa;
                }).catch(function () { return {}; })
              : Promise.resolve({});

            return assinarPromise.then(function (mapaUrls) {
              self.livros = brutos.map(function (l) {
                var capaAssinada = (l.capa_arquivo && mapaUrls[l.capa_arquivo]) ? mapaUrls[l.capa_arquivo] : '';
                return self.decorarLivro(l, capaAssinada);
              });
              if (self.temSelo && self.livros.length > 0) {
                self.carregarMediasDosLivros();
              }
            });
          });
        },

        carregarMediasDosLivros: function () {
          var self = this;
          self.livros.forEach(function (livro) {
            EL.supabase.rpc('media_dos_leitores', {
              p_titulo: livro.titulo,
              p_autor: livro.autor,
              p_isbn: livro.isbn || null
            }).then(function (r) {
              if (!r || r.error || !Array.isArray(r.data) || r.data.length === 0) return;
              var row = r.data[0];
              var texto = formatarMediaTexto(row.media, row.total);
              if (texto) {
                livro.mediaTexto = texto;
                livro.temMedia = true;
              }
            }).catch(function () {});
          });
        },

        consultarMediaForm: function () {
          var self = this;
          self.mediaFormTexto = '';
          if (!self.temSelo || !EL.supabase) return;
          var titulo = (self.form.titulo || '').trim();
          var autor = (self.form.autor || '').trim();
          var isbn = (self.form.isbn || '').trim();
          if ((!titulo || !autor) && !isbn) return;
          EL.supabase.rpc('media_dos_leitores', {
            p_titulo: titulo,
            p_autor: autor,
            p_isbn: isbn || null
          }).then(function (r) {
            if (!r || r.error || !Array.isArray(r.data) || r.data.length === 0) return;
            var row = r.data[0];
            self.mediaFormTexto = formatarMediaTexto(row.media, row.total);
          }).catch(function () {});
        },

        decorarLivro: function (l, capaAssinada) {
          var capaExibicao = capaAssinada || l.capa_url || '';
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
            capaExibicao: capaExibicao,
            temCapa: Boolean(capaExibicao),
            semCapa: !capaExibicao,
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
            temMedia: false,
            mediaTexto: '',
            textoConfirmarTirar: 'Tirar ' + (l.titulo || '') + ' da sua biblioteca? O registro de leitura dele também some.'
          });
        },

        abrirNovo: function () {
          this.limparFotoPreview();
          this.form = formVazio();
          this.editandoId = null;
          this.capasEncontradas = [];
          this.avisoCapas = '';
          this.erroForm = '';
          this.erroFoto = '';
          this.mediaFormTexto = '';
          this.avisoIsbn = '';
          this.erroIsbn = '';
          this.digitandoIsbn = false;
          this.isbnDigitado = '';
          this.abertoForm = true;
        },

        abrirEditar: function () {
          var l = this.livro;
          if (!l) return;
          this.limparFotoPreview();
          this.form = {
            id: l.id,
            titulo: l.titulo || '',
            autor: l.autor || '',
            paginas: l.paginas ? String(l.paginas) : '',
            isbn: l.isbn || '',
            capa_url: l.capa_url || '',
            capa_fonte: l.capa_fonte || '',
            capa_arquivo_antigo: l.capa_arquivo || '',
            foto_blob: null,
            foto_ext: 'webp',
            foto_preview: (l.capa_fonte === 'foto' && l.capaExibicao) ? l.capaExibicao : ''
          };
          this.editandoId = l.id;
          this.capasEncontradas = [];
          this.avisoCapas = '';
          this.erroForm = '';
          this.erroFoto = '';
          this.mediaFormTexto = l.mediaTexto || '';
          this.avisoIsbn = '';
          this.erroIsbn = '';
          this.digitandoIsbn = false;
          this.isbnDigitado = l.isbn || '';
          this.abertoForm = true;
          this.consultarMediaForm();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },

        fecharForm: function () {
          this.fecharLeitor();
          this.limparFotoPreview();
          this.abertoForm = false;
          this.editandoId = null;
          this.capasEncontradas = [];
          this.avisoCapas = '';
          this.avisoIsbn = '';
          this.erroIsbn = '';
          this.erroFoto = '';
          this.mediaFormTexto = '';
          this.digitandoIsbn = false;
          this.isbnDigitado = '';
          this.erroForm = '';
        },

        limparFotoPreview: function () {
          if (this.form && this.form.foto_preview && this.form.foto_preview.indexOf('blob:') === 0) {
            try { URL.revokeObjectURL(this.form.foto_preview); } catch (_) {}
          }
        },

        aoSelecionarFotoCapa: function (ev) {
          var arq = ev && ev.target && ev.target.files ? ev.target.files[0] : null;
          if (!arq) return;
          var self = this;
          self.erroFoto = '';
          reduzirFotoCapa(arq).then(function (res) {
            self.limparFotoPreview();
            self.form.foto_blob = res.blob;
            self.form.foto_ext = res.ext;
            self.form.foto_preview = URL.createObjectURL(res.blob);
            self.form.capa_url = '';
            self.form.capa_fonte = 'foto';
            self.capasEncontradas = [];
          }).catch(function (err) {
            self.erroFoto = (err && err.message) || 'Não deu para salvar agora. Tente de novo em instantes.';
          });
          if (ev && ev.target) ev.target.value = '';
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
          this.limparFotoPreview();
          this.form.foto_blob = null;
          this.form.foto_preview = '';
          this.form.capa_url = capa.url || capa.capa_url || '';
          this.form.capa_fonte = capa.fonte || capa.capa_fonte || 'google_books';
          if (!this.form.paginas && capa.paginas) {
            this.form.paginas = String(capa.paginas);
          }
          if (capa.isbn && /^97[89]\d{10}$/.test(String(capa.isbn))) {
            this.form.isbn = String(capa.isbn);
          }
          this.capasEncontradas = [];
          this.consultarMediaForm();
        },

        removerCapa: function () {
          this.limparFotoPreview();
          this.form.foto_blob = null;
          this.form.foto_preview = '';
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
            self.form.isbn = isbn13;
            if (livro.capa_url && /^https:\/\//i.test(livro.capa_url)) {
              self.limparFotoPreview();
              self.form.foto_blob = null;
              self.form.foto_preview = '';
              self.form.capa_url = livro.capa_url;
              self.form.capa_fonte = livro.capa_fonte || 'brasilapi';
            }
            self.digitandoIsbn = false;
            self.avisoIsbn = 'Encontramos o livro! Confira os dados e toque em Salvar.';
            self.consultarMediaForm();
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

          var fotoBlob = self.form.foto_blob;
          var fotoExt = self.form.foto_ext || 'webp';
          var arquivoAntigo = self.form.capa_arquivo_antigo || '';
          var mantendoFotoAntiga = Boolean(!fotoBlob && self.form.capa_fonte === 'foto' && arquivoAntigo);

          var args = {
            p_titulo: titulo,
            p_autor: autor,
            p_paginas: paginas,
            p_capa_url: (fotoBlob || mantendoFotoAntiga) ? null : (self.form.capa_url || null),
            p_capa_fonte: fotoBlob
              ? (mantendoFotoAntiga ? 'foto' : null)
              : (mantendoFotoAntiga ? 'foto' : (self.form.capa_url ? (self.form.capa_fonte || null) : null)),
            p_isbn: (self.form.isbn && /^97[89]\d{10}$/.test(self.form.isbn)) ? self.form.isbn : null
          };

          var promessa = self.editandoId
            ? EL.supabase.rpc('editar_livro_pessoal', Object.assign({ p_id: self.editandoId }, args))
            : EL.supabase.rpc('adicionar_livro_pessoal', args);

          promessa.then(function (res) {
            if (res.error) {
              self.salvandoForm = false;
              var msg = String(res.error.message || '');
              if (msg.indexOf('limite_200') !== -1) {
                self.erroForm = 'Sua biblioteca chegou a 200 livros. Tire um para adicionar outro.';
              } else {
                self.erroForm = msg || 'Não deu para salvar agora. Tente de novo em instantes.';
              }
              return;
            }
            var salvo = res.data;
            var livroId = salvo && salvo.id ? salvo.id : self.editandoId;
            var uid = EL.sessao.estado.usuario ? EL.sessao.estado.usuario.id : '';

            // Se trocou uma foto por URL ou removeu a capa, apaga o arquivo antigo do Storage.
            var limparAntigoDepois = function () {
              if (arquivoAntigo && !mantendoFotoAntiga && !fotoBlob) {
                EL.supabase.storage.from('capas-pessoais').remove([arquivoAntigo]).catch(function () {});
              }
            };

            if (!fotoBlob || !uid || !livroId) {
              limparAntigoDepois();
              self.salvandoForm = false;
              self.fecharForm();
              return self.carregarTudo();
            }

            var novoPath = uid + '/' + livroId + '-' + Date.now() + '.' + fotoExt;
            var contentType = fotoExt === 'jpg' ? 'image/jpeg' : 'image/webp';
            return EL.supabase.storage.from('capas-pessoais').upload(novoPath, fotoBlob, { contentType: contentType, upsert: false })
              .then(function (upRes) {
                if (upRes.error) throw upRes.error;
                return EL.supabase.rpc('definir_foto_capa', { p_id: livroId, p_arquivo: novoPath });
              })
              .then(function (defRes) {
                if (defRes.error) throw defRes.error;
                if (arquivoAntigo && arquivoAntigo !== novoPath) {
                  EL.supabase.storage.from('capas-pessoais').remove([arquivoAntigo]).catch(function () {});
                }
                self.salvandoForm = false;
                self.fecharForm();
                return self.carregarTudo();
              })
              .catch(function () {
                self.salvandoForm = false;
                self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
                self.fecharForm();
                return self.carregarTudo();
              });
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
          var removerArquivo = l.capa_arquivo
            ? EL.supabase.storage.from('capas-pessoais').remove([l.capa_arquivo]).catch(function () {})
            : Promise.resolve();
          removerArquivo.then(function () {
            return EL.supabase.rpc('tirar_livro_pessoal', { p_id: l.id });
          }).then(function (res) {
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
        temErroFoto: function () { return Boolean(this.erroFoto); },
        temMediaForm: function () { return Boolean(this.mediaFormTexto); },
        capaPreviewForm: function () { return this.form.foto_preview || this.form.capa_url || ''; },
        temCapaForm: function () { return Boolean(this.form.foto_preview || this.form.capa_url); },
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
