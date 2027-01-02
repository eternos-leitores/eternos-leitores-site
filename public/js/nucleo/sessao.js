(function () {
  'use strict';

  var EL = window.EL = window.EL || {};
  var cfg = window.EL_CONFIG || {};

  var ORIGENS_OPCOES = [
    { valor: 'instagram', rotulo: 'Instagram' },
    { valor: 'tiktok', rotulo: 'TikTok' },
    { valor: 'youtube', rotulo: 'YouTube' },
    { valor: 'indicacao', rotulo: 'Indicação de alguém' },
    { valor: 'whatsapp', rotulo: 'Grupo do WhatsApp' },
    { valor: 'outro', rotulo: 'Outro' }
  ];

  var estado = {
    carregando: true,
    logado: false,
    usuario: null,
    session: null,
    membro: null,
    temPostNovo: false,
    configBanco: {
      versao_termos: '1',
      versao_consentimento: '1',
      fim_periodo_gratis: '2027-02-28',
      rede_instagram: '',
      rede_tiktok: '',
      rede_youtube: '',
      youtube_playlist_inicio: '',
      youtube_canal_id: ''
    },
    consentimentos: {}
  };

  var promessaInicializacao = null;
  var ouvintes = [];

  function notificar() {
    ouvintes.forEach(function (fn) {
      try { fn(estado); } catch (_) {}
    });
  }

  function aoMudar(fn) {
    ouvintes.push(fn);
    return function () {
      ouvintes = ouvintes.filter(function (f) { return f !== fn; });
    };
  }

  // Páginas abertas sem login (Parte 3.26, revisão 66).
  var PAGINAS_ABERTAS = {
    '/conheca': true,
    '/conheca.html': true,
    '/entrar': true,
    '/entrar.html': true,
    '/boas-vindas': true,
    '/boas-vindas.html': true,
    '/termo': true,
    '/termo.html': true,
    '/privacidade.html': true,
    '/termos.html': true,
    '/assinatura-obrigado': true,
    '/assinatura-obrigado.html': true,
    '/descadastrar': true,
    '/descadastrar.html': true,
    '/assinar': true,
    '/assinar.html': true,
    '/offline.html': true
  };

  function ehPaginaAberta() {
    var p = window.location.pathname || '/';
    return Boolean(PAGINAS_ABERTAS[p]);
  }

  function ehPaginaInicial() {
    var p = window.location.pathname || '/';
    return p === '/' || p === '/index.html';
  }

  // Esconde imediatamente o corpo nas páginas fechadas até confirmar a sessão.
  if (!ehPaginaAberta() && document.documentElement) {
    document.documentElement.style.visibility = 'hidden';
    document.addEventListener('DOMContentLoaded', function () {
      inicializar().then(function () {
        if (!estado.logado) {
          if (ehPaginaInicial()) {
            window.location.replace('/conheca');
          } else {
            window.location.replace('/entrar.html?volta=' + encodeURIComponent(caminhoAtualComQuery()));
          }
          return;
        }
        document.documentElement.style.visibility = '';
      }).catch(function () {
        window.location.replace(ehPaginaInicial() ? '/conheca' : ('/entrar.html?volta=' + encodeURIComponent(caminhoAtualComQuery())));
      });
    });
  }

  function sanitizarVolta(url) {
    if (typeof url !== 'string') return '/index.html';
    var limpa = url.trim();
    if (!limpa || limpa.charAt(0) !== '/' || limpa.indexOf('//') === 0) {
      return '/index.html';
    }
    return limpa;
  }

  // Intenção de assinar guardada por 24h durante login/boas-vindas (revisão 65).
  function gravarDepoisAssinar() {
    try {
      localStorage.setItem('el_depois', JSON.stringify({ acao: 'assinar', em: Date.now() }));
    } catch (e) {}
  }

  function consumirDepoisAssinar() {
    try {
      var raw = localStorage.getItem('el_depois');
      if (!raw) return false;
      var obj = JSON.parse(raw);
      localStorage.removeItem('el_depois');
      if (obj && obj.acao === 'assinar' && Number(obj.em) && (Date.now() - Number(obj.em)) <= 24 * 60 * 60 * 1000) {
        return true;
      }
    } catch (e) {}
    return false;
  }

  function caminhoAtualComQuery() {
    return window.location.pathname + window.location.search;
  }

  function aplicarConfig(lista) {
    if (!Array.isArray(lista)) return;
    lista.forEach(function (item) {
      estado.configBanco[item.chave] = item.valor;
    });
  }

  function inicializar(forcar) {
    if (promessaInicializacao && !forcar) return promessaInicializacao;

    if (!EL.configurado || !EL.supabase) {
      estado.carregando = false;
      estado.logado = false;
      estado.usuario = null;
      estado.session = null;
      estado.membro = null;
      estado.temPostNovo = false;
      promessaInicializacao = Promise.resolve(estado);
      notificar();
      return promessaInicializacao;
    }

    estado.carregando = true;
    notificar();

    promessaInicializacao = Promise.all([
      EL.supabase.auth.getSession(),
      EL.supabase.from('config').select('chave, valor'),
      EL.modulos.carregar().then(function () {
        if (!EL.modulos.ligado('blog')) return { data: [] };
        return EL.supabase
          .from('posts')
          .select('publicado_em')
          .eq('publicado', true)
          .lte('publicado_em', new Date().toISOString())
          .order('publicado_em', { ascending: false })
          .limit(1);
      })
    ]).then(function (baseRes) {
      var resAuth = baseRes[0];
      var resConfig = baseRes[1];
      var resPost = baseRes[2];

      if (!resConfig.error) aplicarConfig(resConfig.data);

      var ultimoPostEm = (resPost && !resPost.error && Array.isArray(resPost.data) && resPost.data.length > 0)
        ? resPost.data[0].publicado_em
        : null;

      var session = resAuth && resAuth.data ? resAuth.data.session : null;
      if (!session || !session.user) {
        estado.logado = false;
        estado.usuario = null;
        estado.session = null;
        estado.membro = null;
        estado.consentimentos = {};
        estado.temPostNovo = Boolean(ultimoPostEm);
        estado.carregando = false;
        notificar();
        return estado;
      }

      estado.logado = true;
      estado.usuario = session.user;
      estado.session = session;

      // Revisão 88: confere se a conta ainda existe no Supabase (evita sessão antiga após remoção/exclusão).
      return EL.supabase.auth.getUser().then(function (uRes) {
        if (uRes && uRes.error) {
          var uSt = Number(uRes.error.status || 0);
          var uMsg = String(uRes.error.message || '').toLowerCase();
          var contaInvalida = uSt === 401 || uSt === 403 ||
            uMsg.indexOf('user_not_found') !== -1 ||
            uMsg.indexOf('not found') !== -1 ||
            uMsg.indexOf('does not exist') !== -1 ||
            uMsg.indexOf('sub claim') !== -1;
          if (contaInvalida) {
            try { localStorage.removeItem('el_depois'); } catch (_) {}
            estado.logado = false;
            estado.usuario = null;
            estado.session = null;
            estado.membro = null;
            estado.consentimentos = {};
            estado.carregando = false;
            return EL.supabase.auth.signOut({ scope: 'local' }).catch(function () {}).then(function () {
              if (!ehPaginaAberta() || window.location.pathname.indexOf('/boas-vindas') === 0) {
                window.location.replace('/conheca');
              }
              return null;
            });
          }
        }
        return Promise.all([
          EL.supabase
            .from('membros')
            .select('id, email, nome, apelido, origem, origem_detalhe, aparece_ranking, papel, boas_vindas_em, criado_em, posts_vistos_em, foto_path')
            .eq('id', session.user.id)
            .maybeSingle(),
          EL.supabase
            .from('consentimento_atual')
            .select('tipo, aceito, versao_texto, registrado_em')
            .eq('membro_id', session.user.id)
        ]);
      }).then(function (resultados) {
        if (!resultados) return estado;
        var resMembro = resultados[0];
        var resConsent = resultados[1];

        if (!resMembro.error && resMembro.data) {
          estado.membro = resMembro.data;
        }
        var mapaC = {};
        if (!resConsent.error && Array.isArray(resConsent.data)) {
          resConsent.data.forEach(function (c) {
            mapaC[c.tipo] = c;
          });
        }
        estado.consentimentos = mapaC;

        if (ultimoPostEm) {
          var vistoEm = estado.membro ? estado.membro.posts_vistos_em : null;
          estado.temPostNovo = !vistoEm || (new Date(ultimoPostEm).getTime() > new Date(vistoEm).getTime());
        } else {
          estado.temPostNovo = false;
        }

        estado.carregando = false;
        notificar();
        return estado;
      });
    }).catch(function () {
      estado.carregando = false;
      notificar();
      return estado;
    });

    return promessaInicializacao;
  }

  function marcarPostsVistos() {
    if (!estado.logado || !estado.usuario || !EL.supabase) return Promise.resolve();
    var agora = new Date().toISOString();
    return EL.supabase
      .from('membros')
      .update({ posts_vistos_em: agora })
      .eq('id', estado.usuario.id)
      .then(function (res) {
        if (!res.error) {
          if (estado.membro) estado.membro.posts_vistos_em = agora;
          estado.temPostNovo = false;
          notificar();
        }
      })
      .catch(function () {});
  }

  function precisaBoasVindas() {
    if (!estado.logado) return false;
    if (!estado.membro || !estado.membro.boas_vindas_em) return true;
    var termosAtual = estado.consentimentos.termos;
    if (!termosAtual || !termosAtual.aceito) return true;
    if (String(termosAtual.versao_texto) !== String(estado.configBanco.versao_termos)) return true;
    return false;
  }

  function exigirLogin() {
    return inicializar().then(function () {
      if (!estado.logado) {
        var volta = encodeURIComponent(caminhoAtualComQuery());
        window.location.replace('/entrar.html?volta=' + volta);
        return false;
      }
      return true;
    });
  }

  function exigirBoasVindas() {
    return exigirLogin().then(function (ok) {
      if (!ok) return false;
      if (precisaBoasVindas()) {
        var volta = encodeURIComponent(caminhoAtualComQuery());
        window.location.replace('/boas-vindas.html?volta=' + volta);
        return false;
      }
      return true;
    });
  }

  function ehAdmin() {
    return Boolean(estado.logado && estado.membro && estado.membro.papel === 'admin');
  }

  function nomeExibicao() {
    if (!estado.membro) return 'Leitor(a)';
    if (estado.membro.apelido && estado.membro.apelido.trim()) {
      return estado.membro.apelido.trim();
    }
    if (estado.membro.nome && estado.membro.nome.trim()) {
      return estado.membro.nome.trim().split(/\s+/)[0];
    }
    return 'Leitor(a)';
  }

  function sair() {
    if (!EL.supabase) {
      window.location.href = '/index.html';
      return Promise.resolve();
    }
    return EL.supabase.auth.signOut().then(function () {
      window.location.href = '/index.html';
    });
  }

  EL.ORIGENS_CLUBE = ORIGENS_OPCOES;
  EL.sessao = {
    estado: estado,
    inicializar: inicializar,
    aoMudar: aoMudar,
    exigirLogin: exigirLogin,
    exigirBoasVindas: exigirBoasVindas,
    precisaBoasVindas: precisaBoasVindas,
    ehAdmin: ehAdmin,
    marcarPostsVistos: marcarPostsVistos,
    nomeExibicao: nomeExibicao,
    sanitizarVolta: sanitizarVolta,
    sair: sair
  };

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaEntrar', function () {
      return {
        etapa: 1,
        email: '',
        codigo: '',
        carregando: false,
        erro: '',
        aviso: '',
        permiteGoogle: Boolean(cfg.LOGIN_GOOGLE),
        permiteCodigo: Boolean(cfg.LOGIN_CODIGO),
        volta: '/biblioteca.html',

        init: function () {
          var params = new URLSearchParams(window.location.search);
          var hashParams = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
          var erroUrl = String(params.get('error_description') || hashParams.get('error_description') || params.get('error') || hashParams.get('error') || '');
          if (erroUrl && erroUrl.toLowerCase().indexOf('email_bloqueado') !== -1) {
            this.erro = 'Não foi possível concluir a inscrição com este e-mail.';
          }
          this.volta = sanitizarVolta(params.get('volta'));
          if (params.get('depois') === 'assinar') {
            gravarDepoisAssinar();
            this.aviso = 'Primeiro, faça sua inscrição. Em seguida, você vai para o pagamento no Mercado Pago.';
          }
          var self = this;
          inicializar().then(function () {
            if (estado.logado) {
              if (precisaBoasVindas()) {
                window.location.replace('/boas-vindas.html?volta=' + encodeURIComponent(self.volta));
              } else if (consumirDepoisAssinar()) {
                window.location.replace('/assinar');
              } else {
                window.location.replace(self.volta);
              }
            }
          });
        },

        entrarComGoogle: function () {
          this.erro = '';
          this.aviso = '';
          if (!EL.configurado || !EL.supabase) {
            this.erro = 'O projeto Supabase ainda não foi configurado em js/config.js.';
            return;
          }
          this.carregando = true;
          var baseDestino = window.location.origin && window.location.origin.indexOf('http') === 0
            ? window.location.origin
            : (cfg.SITE_URL || '');
          var redirecionarPara = baseDestino + '/boas-vindas.html?volta=' + encodeURIComponent(this.volta);
          var self = this;
          EL.supabase.auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo: redirecionarPara }
          }).then(function (res) {
            if (res.error) {
              self.erro = EL.traduzirErro(res.error);
              self.carregando = false;
            }
          }).catch(function (err) {
            self.erro = EL.traduzirErro(err);
            self.carregando = false;
          });
        },

        enviarCodigo: function () {
          this.erro = '';
          this.aviso = '';
          var emailLimpo = this.email.trim().toLowerCase();
          if (!emailLimpo) {
            this.erro = 'Informe seu e-mail para receber o código.';
            return;
          }
          if (!EL.configurado || !EL.supabase) {
            this.erro = 'O projeto Supabase ainda não foi configurado em js/config.js.';
            return;
          }
          this.carregando = true;
          var self = this;
          EL.supabase.auth.signInWithOtp({
            email: emailLimpo,
            options: { shouldCreateUser: true }
          }).then(function (res) {
            self.carregando = false;
            if (res.error) {
              var msgErr = String(res.error.message || '');
              self.erro = msgErr.toLowerCase().indexOf('email_bloqueado') !== -1
                ? 'Não foi possível concluir a inscrição com este e-mail.'
                : EL.traduzirErro(res.error);
              return;
            }
            self.email = emailLimpo;
            self.etapa = 2;
            self.aviso = 'Código enviado. Confira também a caixa de spam se não chegar em 1 minuto.';
          }).catch(function (err) {
            self.carregando = false;
            self.erro = EL.traduzirErro(err);
          });
        },

        confirmarCodigo: function () {
          this.erro = '';
          this.aviso = '';
          var emailLimpo = this.email.trim().toLowerCase();
          var token = this.codigo.replace(/\D/g, '');
          if (!emailLimpo) {
            this.erro = 'Informe o e-mail usado para pedir o código.';
            this.etapa = 1;
            return;
          }
          if (token.length !== 6) {
            this.erro = 'Digite os 6 dígitos numéricos do código.';
            return;
          }
          if (!EL.configurado || !EL.supabase) {
            this.erro = 'O projeto Supabase ainda não foi configurado em js/config.js.';
            return;
          }
          this.carregando = true;
          var self = this;
          EL.supabase.auth.verifyOtp({
            email: emailLimpo,
            token: token,
            type: 'email'
          }).then(function (res) {
            if (res.error) {
              self.carregando = false;
              var msgOtp = String(res.error.message || '');
              self.erro = msgOtp.toLowerCase().indexOf('email_bloqueado') !== -1
                ? 'Não foi possível concluir a inscrição com este e-mail.'
                : EL.traduzirErro(res.error);
              return;
            }
            return inicializar(true).then(function () {
              if (precisaBoasVindas()) {
                window.location.replace('/boas-vindas.html?volta=' + encodeURIComponent(self.volta));
              } else if (consumirDepoisAssinar()) {
                window.location.replace('/assinar');
              } else {
                window.location.replace(self.volta);
              }
            });
          }).catch(function (err) {
            self.carregando = false;
            self.erro = EL.traduzirErro(err);
          });
        },

        irParaEtapa2: function () {
          this.erro = '';
          this.aviso = '';
          this.etapa = 2;
        },

        voltarEtapa1: function () {
          this.erro = '';
          this.aviso = '';
          this.etapa = 1;
        },

        ehEtapa1: function () { return this.etapa === 1; },
        ehEtapa2: function () { return this.etapa === 2; },
        temErro: function () { return Boolean(this.erro); },
        temAviso: function () { return Boolean(this.aviso); }
      };
    });

    Alpine.data('paginaBoasVindas', function () {
      return {
        carregando: true,
        salvando: false,
        concluido: false,
        modoReaceite: false,
        nome: '',
        apelido: '',
        origem: '',
        origemDetalhe: '',
        opcoesOrigem: ORIGENS_OPCOES,
        aceiteTermos: false,
        aceiteGravacao: false,
        aceiteTranscricao: false,
        aceiteAvisosEmail: false,
        mostrarAvisoEmail: false,
        whatsappLink: '',
        proximoEncontro: null,
        erro: '',
        volta: '/biblioteca.html',

        init: function () {
          var params = new URLSearchParams(window.location.search);
          var hashParams = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
          var erroUrl = String(params.get('error_description') || hashParams.get('error_description') || params.get('error') || hashParams.get('error') || '');
          if (erroUrl && erroUrl.toLowerCase().indexOf('email_bloqueado') !== -1) {
            this.erro = 'Não foi possível concluir a inscrição com este e-mail.';
          }
          this.volta = sanitizarVolta(params.get('volta'));
          var self = this;
          Promise.all([
            EL.modulos.carregar(),
            exigirLogin()
          ]).then(function (res) {
            var ok = res[1];
            if (!ok) return;
            self.mostrarAvisoEmail = EL.modulos.ligado('aviso_email');

            if (!precisaBoasVindas()) {
              if (consumirDepoisAssinar()) {
                window.location.replace('/assinar');
                return;
              }
              return self.carregarDadosPosConclusao().then(function () {
                self.concluido = true;
                self.carregando = false;
              });
            }

            if (estado.membro && estado.membro.boas_vindas_em) {
              self.modoReaceite = true;
              self.carregando = false;
              return;
            }

            if (estado.membro && estado.membro.nome) {
              self.nome = estado.membro.nome;
            } else if (estado.usuario && estado.usuario.user_metadata) {
              self.nome = estado.usuario.user_metadata.full_name || estado.usuario.user_metadata.name || '';
            }
            if (estado.membro && estado.membro.apelido) {
              self.apelido = estado.membro.apelido;
            }
            if (estado.membro && estado.membro.origem) {
              self.origem = estado.membro.origem;
            }
            if (estado.membro && estado.membro.origem_detalhe) {
              self.origemDetalhe = estado.membro.origem_detalhe;
            }
            self.carregando = false;
          });
        },

        carregarDadosPosConclusao: function () {
          var self = this;
          if (!EL.supabase) return Promise.resolve();
          var agoraIso = new Date().toISOString();
          return Promise.all([
            EL.supabase.from('links_membros').select('valor').eq('chave', 'whatsapp_grupo').maybeSingle(),
            EL.supabase
              .from('encontros')
              .select('inicio, titulo, trecho')
              .eq('publicado', true)
              .eq('tipo', 'mensal_aberto')
              .gte('inicio', agoraIso)
              .order('inicio', { ascending: true })
              .limit(1)
          ]).then(function (res) {
            var resLink = res[0];
            var resEnc = res[1];
            if (resLink && !resLink.error && resLink.data && resLink.data.valor) {
              self.whatsappLink = resLink.data.valor.trim();
            }
            if (resEnc && !resEnc.error && Array.isArray(resEnc.data) && resEnc.data.length > 0) {
              var e = resEnc.data[0];
              self.proximoEncontro = {
                titulo: e.titulo || 'Próximo encontro do clube',
                dataTexto: EL.formato.dataEncontroCompleta(e.inicio),
                trecho: e.trecho || ''
              };
            }
          }).catch(function () {});
        },

        confirmar: function () {
          this.erro = '';
          var nomeLimpo = this.nome.trim();
          if (nomeLimpo.length < 2) {
            this.erro = 'Informe seu nome (pelo menos 2 letras).';
            return;
          }
          if (!this.origem) {
            this.erro = 'Escolha como você ficou sabendo do clube.';
            return;
          }
          if (!this.aceiteTermos) {
            this.erro = 'Você precisa aceitar os Termos de Uso e a Política de Privacidade para continuar.';
            return;
          }
          if (!EL.configurado || !EL.supabase || !estado.usuario) {
            this.erro = 'Sessão indisponível no momento. Tente entrar novamente.';
            return;
          }

          this.salvando = true;
          var self = this;
          var uid = estado.usuario.id;
          var vTermos = String(estado.configBanco.versao_termos || '1');
          var vConsent = String(estado.configBanco.versao_consentimento || '1');

          var detalheLimpo = (this.origem === 'indicacao' || this.origem === 'outro')
            ? (this.origemDetalhe.trim().slice(0, 80) || null)
            : null;

          EL.supabase.rpc('aceitar_termo_unico')
            .then(function (resT) {
              if (resT.error) throw resT.error;
              if (self.mostrarAvisoEmail) {
                return EL.supabase.from('consentimentos').insert([{
                  membro_id: uid,
                  tipo: 'avisos_email',
                  aceito: Boolean(self.aceiteAvisosEmail),
                  versao_texto: vConsent
                }]);
              }
            })
            .then(function (resC) {
              if (resC && resC.error) throw resC.error;
              return EL.supabase.from('membros').update({
                nome: nomeLimpo,
                apelido: self.apelido.trim() || null,
                origem: self.origem,
                origem_detalhe: detalheLimpo,
                boas_vindas_em: new Date().toISOString()
              }).eq('id', uid);
            })
            .then(function (resM) {
              if (resM.error) throw resM.error;
              // Dispara aviso de nova inscrição para a administração (revisão 81)
              EL.supabase.auth.getSession().then(function (sRes) {
                var tok = (sRes && sRes.data && sRes.data.session && sRes.data.session.access_token) || '';
                if (tok) {
                  fetch('/api/avisos-admin/agora', {
                    method: 'POST',
                    headers: { Authorization: 'Bearer ' + tok }
                  }).catch(function () {});
                }
              }).catch(function () {});
              return inicializar(true);
            })
            .then(function () {
              return self.carregarDadosPosConclusao();
            })
            .then(function () {
              self.salvando = false;
              if (consumirDepoisAssinar()) {
                window.location.replace('/assinar');
                return;
              }
              self.concluido = true;
            })
            .catch(function (err) {
              self.salvando = false;
              self.erro = EL.traduzirErro(err);
            });
        },

        aceitarNovoTermo: function () {
          this.erro = '';
          if (!this.aceiteTermos || !EL.supabase) return;
          this.salvando = true;
          var self = this;
          EL.supabase.rpc('aceitar_termo_unico')
            .then(function (res) {
              if (res.error) throw res.error;
              return inicializar(true);
            })
            .then(function () {
              if (consumirDepoisAssinar()) {
                window.location.replace('/assinar');
              } else {
                window.location.replace(self.volta || '/index.html');
              }
            })
            .catch(function (err) {
              self.salvando = false;
              console.error('aceitar_termo_unico:', err);
              self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
            });
        },

        mostrarFormulario: function () { return !this.carregando && !this.concluido && !this.modoReaceite; },
        mostrarReaceite: function () { return !this.carregando && !this.concluido && this.modoReaceite; },
        botaoReaceiteDesabilitado: function () { return this.salvando || !this.aceiteTermos; },
        mostrarConcluido: function () { return !this.carregando && this.concluido; },
        mostrarDetalheOrigem: function () { return this.origem === 'indicacao' || this.origem === 'outro'; },
        rotuloDetalheOrigem: function () { return this.origem === 'indicacao' ? 'Quem indicou? (opcional)' : 'Onde? (opcional)'; },
        botaoDesabilitado: function () {
          return this.salvando || !this.aceiteTermos || this.nome.trim().length < 2 || !this.origem;
        },
        temErro: function () { return Boolean(this.erro); },
        temWhatsapp: function () { return Boolean(this.whatsappLink); },
        temProximoEncontro: function () { return Boolean(this.proximoEncontro); }
      };
    });
  });
})();
