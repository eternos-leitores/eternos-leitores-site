(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  function formVazio() {
    return {
      id: null,
      tipo: 'gravacao',
      titulo: '',
      encontro_id: '',
      livro_id: '',
      drive_file_id: '',
      drive_nome: '',
      mime: '',
      texto: '',
      conferido_autorizacao: false,
      publicado: false
    };
  }

  function rotuloTipo(t) {
    if (t === 'gravacao') return 'Gravação';
    if (t === 'transcricao') return 'Transcrição';
    return 'Material';
  }

  function formatarTamanho(bytes) {
    if (!bytes) return '';
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(1).replace('.', ',') + ' MB';
    return Math.round(bytes / 1024) + ' KB';
  }

  function obterTokenSessao() {
    if (!EL.supabase || !EL.supabase.auth) return Promise.resolve('');
    return EL.supabase.auth.getSession().then(function (res) {
      return (res && res.data && res.data.session && res.data.session.access_token) || '';
    });
  }

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaAdminAcervo', function () {
      return {
        carregando: true,
        permitido: false,
        moduloAtivo: true,
        itens: [],
        acessos: [],
        encontros: [],
        livros: [],
        arquivosDrive: [],
        carregandoDrive: false,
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
              EL.supabase.from('encontros').select('id, inicio, titulo').order('inicio', { ascending: false }),
              EL.supabase.from('livros').select('id, titulo').order('ordem', { ascending: true }),
              EL.supabase.rpc('acessos_acervo_admin'),
              self.carregarLista()
            ]).then(function (res) {
              self.encontros = (res[0].data || []).map(function (e) {
                var dataStr = e.inicio ? EL.formato.dataSomenteDia(e.inicio) : '';
                return { id: e.id, rotulo: (e.titulo || 'Encontro') + (dataStr ? ' · ' + dataStr : '') };
              });
              self.livros = res[1].data || [];
              var acRaw = (res[2] && !res[2].error && Array.isArray(res[2].data)) ? res[2].data : [];
              self.acessos = acRaw.map(function (a, idx) {
                return {
                  chave: idx + '-' + (a.aberto_em || ''),
                  nomeExibicao: a.apelido ? (a.nome + ' (' + a.apelido + ')') : (a.nome || ''),
                  material: a.material || '',
                  dataTexto: a.aberto_em ? EL.formato.dataHoraRegistro(a.aberto_em) : ''
                };
              });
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
            .from('acervo_itens')
            .select('id, tipo, titulo, encontro_id, livro_id, drive_file_id, mime, texto, conferido_autorizacao, publicado')
            .order('criado_em', { ascending: false })
            .then(function (res) {
              if (res.error) throw res.error;
              self.itens = (res.data || []).map(function (it) {
                return Object.assign({}, it, {
                  tipoRotulo: rotuloTipo(it.tipo),
                  rascunho: !it.publicado,
                  confirmandoApagar: false,
                  naoConfirmandoApagar: true
                });
              });
            });
        },

        novoItem: function () {
          this.form = formVazio();
          this.arquivosDrive = [];
          this.mensagem = '';
          this.erro = '';
        },

        editarItem: function (it) {
          var alvo = (it && it.id !== undefined) ? it : this.it;
          if (!alvo) return;
          this.form = {
            id: alvo.id,
            tipo: alvo.tipo || 'gravacao',
            titulo: alvo.titulo || '',
            encontro_id: alvo.encontro_id ? String(alvo.encontro_id) : '',
            livro_id: alvo.livro_id ? String(alvo.livro_id) : '',
            drive_file_id: alvo.drive_file_id || '',
            drive_nome: alvo.drive_file_id || '',
            mime: alvo.mime || '',
            texto: alvo.texto || '',
            conferido_autorizacao: Boolean(alvo.conferido_autorizacao),
            publicado: Boolean(alvo.publicado)
          };
          this.arquivosDrive = [];
          this.mensagem = '';
          this.erro = '';
        },

        abrirArquivosDrive: function () {
          var self = this;
          this.carregandoDrive = true;
          this.erro = '';
          obterTokenSessao().then(function (token) {
            return fetch('/api/acervo/arquivos', {
              headers: { Authorization: 'Bearer ' + token }
            });
          }).then(function (resp) {
            if (!resp.ok) throw new Error('Não foi possível listar os arquivos do Drive.');
            return resp.json();
          }).then(function (dados) {
            self.carregandoDrive = false;
            self.arquivosDrive = (dados.arquivos || []).map(function (a) {
              var partes = [];
              if (a.pasta) partes.push(a.pasta);
              if (a.size) partes.push(formatarTamanho(a.size));
              return Object.assign({}, a, { detalhe: partes.join(' · ') });
            });
          }).catch(function (err) {
            self.carregandoDrive = false;
            self.erro = (err && err.message) || 'Falha ao buscar arquivos.';
          });
        },

        selecionarArquivoDrive: function () {
          var arq = this.arq;
          if (!arq) return;
          this.form.drive_file_id = arq.id;
          this.form.drive_nome = arq.name;
          this.form.mime = arq.mimeType || '';
          this.arquivosDrive = [];
        },

        salvar: function (publicarAgora) {
          this.mensagem = '';
          this.erro = '';
          var titulo = String(this.form.titulo || '').trim();
          if (!titulo) {
            this.erro = 'Informe o título.';
            return;
          }
          var payload = {
            tipo: this.form.tipo,
            titulo: titulo,
            encontro_id: this.form.encontro_id ? parseInt(this.form.encontro_id, 10) : null,
            livro_id: this.form.livro_id ? parseInt(this.form.livro_id, 10) : null,
            drive_file_id: this.form.tipo === 'transcricao' ? null : (this.form.drive_file_id || null),
            mime: this.form.tipo === 'transcricao' ? null : (this.form.mime || null),
            texto: this.form.tipo === 'transcricao' ? (this.form.texto || '') : null,
            conferido_autorizacao: Boolean(this.form.conferido_autorizacao),
            publicado: Boolean(publicarAgora)
          };

          this.salvando = true;
          var self = this;
          var req = this.form.id
            ? EL.supabase.from('acervo_itens').update(payload).eq('id', this.form.id).select().single()
            : EL.supabase.from('acervo_itens').insert(payload).select().single();

          req.then(function (res) {
            self.salvando = false;
            if (res.error) throw res.error;
            return self.carregarLista().then(function () {
              self.editarItem(res.data);
              self.mensagem = 'Alterações salvas!';
            });
          }).catch(function (err) {
            self.salvando = false;
            self.erro = EL.admin.traduzirErroBanco(err);
          });
        },

        salvarRascunho: function () { this.salvar(false); },
        publicarItem: function () { this.salvar(true); },

        pedirConfirmacaoApagar: function () {
          var alvo = this.it;
          if (!alvo) return;
          this.itens.forEach(function (x) {
            x.confirmandoApagar = x.id === alvo.id;
            x.naoConfirmandoApagar = x.id !== alvo.id;
          });
        },

        cancelarApagar: function () {
          this.itens.forEach(function (x) {
            x.confirmandoApagar = false;
            x.naoConfirmandoApagar = true;
          });
        },

        confirmarApagar: function () {
          var alvo = this.it;
          if (!alvo) return;
          var self = this;
          EL.supabase.from('acervo_itens').delete().eq('id', alvo.id).then(function (res) {
            if (res.error) {
              self.erro = EL.admin.traduzirErroBanco(res.error);
              return;
            }
            if (self.form.id === alvo.id) self.novoItem();
            return self.carregarLista().then(function () {
              self.mensagem = 'Alterações salvas!';
            });
          }).catch(function (err) {
            self.erro = EL.admin.traduzirErroBanco(err);
          });
        },

        ehArquivo: function () { return this.form.tipo === 'gravacao' || this.form.tipo === 'material'; },
        ehTranscricao: function () { return this.form.tipo === 'transcricao'; },
        exigeConferencia: function () { return this.form.tipo === 'gravacao' || this.form.tipo === 'transcricao'; },
        desabilitarPublicar: function () {
          if (this.salvando) return true;
          if (this.exigeConferencia() && !this.form.conferido_autorizacao) return true;
          return false;
        },
        temArquivoEscolhido: function () { return Boolean(this.form.drive_file_id); },
        arquivoEscolhidoNome: function () { return this.form.drive_nome || this.form.drive_file_id; },
        temListaDrive: function () { return this.arquivosDrive.length > 0; },
        temAcessos: function () { return this.acessos.length > 0; },
        semAcessos: function () { return this.acessos.length === 0; },
        negado: function () { return !this.carregando && this.moduloAtivo && !this.permitido; },
        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; },
        temErro: function () { return Boolean(this.erro); },
        temMensagem: function () { return Boolean(this.mensagem); }
      };
    });
  });
})();
