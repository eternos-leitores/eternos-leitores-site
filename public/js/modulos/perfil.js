(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaPerfil', function () {
      return {
        carregando: true,
        nome: '',
        apelido: '',
        email: '',
        origem: '',
        origemDetalhe: '',
        opcoesOrigem: EL.ORIGENS_CLUBE || [],
        papel: 'membro',
        apareceRanking: true,
        fotoPath: '',
        fotoUrl: '',
        enviandoFoto: false,
        erroFoto: '',
        whatsappLink: '',
        temSeloValido: false,
        seloValidoAte: '',
        seloFundador: false,
        linkAssinatura: '',
        salvandoPerfil: false,
        mensagemPerfil: '',
        erroPerfil: '',

        termosAceitoTexto: 'Aceito',
        termosDataTexto: '',
        gravacaoAceita: false,
        gravacaoDataTexto: '',
        transcricaoAceita: false,
        transcricaoDataTexto: '',
        confirmandoRetirada: false,
        mostrarAvisoEmail: false,
        avisosEmailAceito: false,
        avisosEmailDataTexto: '',
        salvandoConsentimento: false,
        mensagemConsentimento: '',
        erroConsentimento: '',

        abrirExclusao: false,
        textoConfirmacao: '',
        excluindo: false,
        erroExclusao: '',
        contaExcluida: false,

        init: function () {
          var self = this;
          Promise.all([
            EL.modulos.carregar(),
            EL.sessao.exigirBoasVindas()
          ]).then(function (res) {
            var ok = res[1];
            if (!ok) return;

            self.mostrarAvisoEmail = EL.modulos.ligado('aviso_email');
            self.sincronizarEstado();
            self.verificarEstadoPush();
            return Promise.all([self.carregarWhatsapp(), self.carregarSelo()]).then(function () {
              self.carregando = false;
            });
          }).catch(function (err) {
            self.erroPerfil = EL.traduzirErro(err);
            self.carregando = false;
          });
        },

        carregarSelo: function () {
          var self = this;
          var meuId = EL.sessao.estado.usuario ? EL.sessao.estado.usuario.id : '';
          var pDisp = EL.supabase ? EL.supabase.auth.getSession().then(function (sRes) {
            var tok = (sRes && sRes.data && sRes.data.session && sRes.data.session.access_token) || '';
            return fetch('/api/mp/disponivel', { headers: tok ? { Authorization: 'Bearer ' + tok } : {} })
              .then(function (r) { return r.ok ? r.json() : { api: false }; })
              .then(function (d) {
                self.assinaturaDisponivel = Boolean(d && d.api === true);
                self.assinaturaPublicKey = (d && d.public_key) ? String(d.public_key) : '';
                self.assinaturaEmail = (d && d.email) ? String(d.email) : '';
              })
              .catch(function () {
                self.assinaturaDisponivel = false;
                self.assinaturaPublicKey = '';
                self.assinaturaEmail = '';
              });
          }).catch(function () { self.assinaturaDisponivel = false; }) : Promise.resolve();
          if (!EL.supabase || !meuId) return pDisp;
          var pSelo = EL.supabase
            .from('selos')
            .select('valido_ate, fundador')
            .eq('membro_id', meuId)
            .maybeSingle()
            .then(function (res) {
              if (!res.error && res.data && res.data.valido_ate) {
                var hojeBr = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
                self.seloValidoAte = String(res.data.valido_ate);
                self.seloFundador = Boolean(res.data.fundador);
                self.temSeloValido = self.seloValidoAte >= hojeBr;
              } else {
                self.seloValidoAte = '';
                self.seloFundador = false;
                self.temSeloValido = false;
              }
            })
            .catch(function () {});
          var pAssinatura = EL.supabase.rpc('minha_assinatura').then(function (r) {
            if (!r.error && Array.isArray(r.data) && r.data.length > 0) {
              var a = r.data[0];
              self.temAssinaturaMp = true;
              self.assinaturaStatus = String(a.status || '');
              self.assinaturaPagoAte = a.pago_ate ? String(a.pago_ate) : '';
              self.assinaturaValor = Number(a.valor || 0);
              var formatarDataBr = function (iso) {
                if (!iso) return '';
                var d = new Date(String(iso) + 'T12:00:00-03:00');
                return isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });
              };
              if (a.status === 'ativa' && a.proxima_cobranca) {
                self.assinaturaStatusTexto = 'Próxima cobrança em ' + formatarDataBr(a.proxima_cobranca) + '.';
              } else if (a.status === 'pendente') {
                self.assinaturaStatusTexto = 'Recebemos sua assinatura. Seu selo é liberado assim que o Mercado Pago aprovar o pagamento.';
                if (!self._jaConferiuPendente) {
                  self._jaConferiuPendente = true;
                  EL.supabase.auth.getSession().then(function (sRes) {
                    var tok = (sRes && sRes.data && sRes.data.session && sRes.data.session.access_token) || '';
                    if (tok) {
                      fetch('/api/mp/minha-conferencia', {
                        method: 'POST',
                        headers: { Authorization: 'Bearer ' + tok }
                      }).then(function (mr) {
                        if (mr.ok) {
                          setTimeout(function () { self.carregarSelo(); }, 2000);
                        }
                      }).catch(function () {});
                    }
                  }).catch(function () {});
                }
              } else if (a.status === 'cancelada' && a.pago_ate) {
                self.assinaturaStatusTexto = 'Assinatura cancelada. Seu selo vale até ' + formatarDataBr(a.pago_ate) + '.';
              } else if (a.status === 'devolvida') {
                self.assinaturaStatusTexto = 'Assinatura cancelada com devolução.';
              } else if (a.status === 'devolucao_pendente') {
                self.assinaturaStatusTexto = 'Assinatura cancelada. A devolução está a caminho.';
              } else if (a.status === 'recusada') {
                self.assinaturaStatusTexto = 'O Mercado Pago não conseguiu cobrar sua assinatura. Toque em Trocar cartão para usar outro.';
              } else {
                self.assinaturaStatusTexto = '';
              }
            } else {
              self.temAssinaturaMp = false;
              self.assinaturaStatus = '';
              self.assinaturaPagoAte = '';
              self.assinaturaValor = 0;
              self.assinaturaStatusTexto = '';
            }
          }).catch(function () {
            self.temAssinaturaMp = false;
            self.assinaturaStatus = '';
            self.assinaturaPagoAte = '';
            self.assinaturaValor = 0;
            self.assinaturaStatusTexto = '';
          });
          var pDesistencia = EL.supabase.rpc('minha_desistencia').then(function (rd) {
            if (!rd.error && Array.isArray(rd.data) && rd.data.length > 0 && rd.data[0].disponivel === true) {
              self.desistenciaDisponivel = true;
              self.desistenciaValor = Number(rd.data[0].valor || 0);
            } else {
              self.desistenciaDisponivel = false;
              self.desistenciaValor = 0;
            }
          }).catch(function () {
            self.desistenciaDisponivel = false;
            self.desistenciaValor = 0;
          });
          return Promise.all([pDisp, pSelo, pAssinatura, pDesistencia]);
        },
        semSeloValido: function () { return !this.temSeloValido; },
        assinaturaEmAndamento: function () {
          return this.assinaturaStatus === 'pendente' || this.assinaturaStatus === 'ativa' || this.assinaturaStatus === 'pausada' || this.assinaturaStatus === 'recusada';
        },
        mostrarConviteSelo: function () {
          return !this.temSeloValido && !this.assinaturaEmAndamento();
        },
        seloFundadorAtivo: function () { return Boolean(this.temSeloValido && this.seloFundador); },
        seloValidadeTexto: function () {
          if (!this.seloValidoAte) return '';
          var fmt = (EL.selo && EL.selo.formatarValidadeExtenso)
            ? EL.selo.formatarValidadeExtenso(this.seloValidoAte)
            : this.seloValidoAte;
          return 'Válido até ' + fmt;
        },
        temLinkAssinatura: function () { return Boolean(this.linkAssinatura); },
        naoEhAdmin: function () { return !this.ehAdmin(); },

        carregarWhatsapp: function () {
          var self = this;
          if (!EL.supabase) return Promise.resolve();
          return EL.supabase
            .from('links_membros')
            .select('valor')
            .eq('chave', 'whatsapp_grupo')
            .maybeSingle()
            .then(function (res) {
              if (!res.error && res.data && res.data.valor) {
                self.whatsappLink = res.data.valor.trim();
              }
            })
            .catch(function () {});
        },

        sincronizarEstado: function () {
          var est = EL.sessao.estado;
          var m = est.membro || {};
          this.nome = m.nome || '';
          this.apelido = m.apelido || '';
          this.origem = m.origem || '';
          this.origemDetalhe = m.origem_detalhe || '';
          this.email = m.email || (est.usuario ? est.usuario.email : '') || '';
          this.papel = m.papel || 'membro';
          this.apareceRanking = m.aparece_ranking !== false;
          this.fotoPath = m.foto_path || '';
          this.carregarFotoAssinada();

          var c = est.consentimentos || {};
          if (c.termos) {
            this.termosAceitoTexto = c.termos.aceito ? ('Aceito (versão ' + c.termos.versao_texto + ')') : 'Pendente';
            this.termosDataTexto = c.termos.registrado_em ? EL.formato.dataHoraRegistro(c.termos.registrado_em) : '';
          }
          if (c.gravacao) {
            this.gravacaoAceita = Boolean(c.gravacao.aceito);
            this.gravacaoDataTexto = c.gravacao.registrado_em ? EL.formato.dataHoraRegistro(c.gravacao.registrado_em) : '';
          } else {
            this.gravacaoAceita = false;
            this.gravacaoDataTexto = '';
          }
          if (c.transcricao) {
            this.transcricaoAceita = Boolean(c.transcricao.aceito);
            this.transcricaoDataTexto = c.transcricao.registrado_em ? EL.formato.dataHoraRegistro(c.transcricao.registrado_em) : '';
          } else {
            this.transcricaoAceita = false;
            this.transcricaoDataTexto = '';
          }
          if (c.avisos_email) {
            this.avisosEmailAceito = Boolean(c.avisos_email.aceito);
            this.avisosEmailDataTexto = c.avisos_email.registrado_em ? EL.formato.dataHoraRegistro(c.avisos_email.registrado_em) : '';
          } else {
            this.avisosEmailAceito = false;
            this.avisosEmailDataTexto = '';
          }
        },

        iniciais: function () {
          return EL.formato.iniciaisNome(this.apelido || this.nome || this.email);
        },

        nomeVisivel: function () {
          return this.nome.trim() || this.apelido.trim() || 'Leitor(a)';
        },

        salvarPerfil: function () {
          this.mensagemPerfil = '';
          this.erroPerfil = '';
          var nomeLimpo = this.nome.trim();
          if (nomeLimpo.length < 2) {
            this.erroPerfil = 'Informe seu nome (pelo menos 2 letras).';
            return;
          }
          if (!this.origem) {
            this.erroPerfil = 'Escolha como você ficou sabendo do clube.';
            return;
          }
          if (!EL.supabase || !EL.sessao.estado.usuario) return;

          this.salvandoPerfil = true;
          var self = this;
          var apelidoLimpo = this.apelido.trim() || null;
          var detalheLimpo = (this.origem === 'indicacao' || this.origem === 'outro')
            ? (this.origemDetalhe.trim().slice(0, 80) || null)
            : null;

          EL.supabase
            .from('membros')
            .update({
              nome: nomeLimpo,
              apelido: apelidoLimpo,
              origem: this.origem,
              origem_detalhe: detalheLimpo,
              aparece_ranking: Boolean(this.apareceRanking)
            })
            .eq('id', EL.sessao.estado.usuario.id)
            .then(function (res) {
              self.salvandoPerfil = false;
              if (res.error) {
                self.erroPerfil = EL.traduzirErro(res.error);
                return;
              }
              return EL.sessao.inicializar(true).then(function () {
                self.sincronizarEstado();
                if (EL.layout) EL.layout.renderizar();
                self.mensagemPerfil = 'Dados salvos com sucesso.';
              });
            })
            .catch(function (err) {
              self.salvandoPerfil = false;
              self.erroPerfil = EL.traduzirErro(err);
            });
        },

        carregarFotoAssinada: function () {
          var self = this;
          if (!this.fotoPath || !EL.fotos) {
            this.fotoUrl = '';
            return;
          }
          EL.fotos.assinarFotosPerfil([this.fotoPath]).then(function (mapa) {
            self.fotoUrl = mapa[self.fotoPath] || '';
          });
        },

        aoSelecionarFotoPerfil: function (ev) {
          var input = ev.target;
          var arquivo = input && input.files ? input.files[0] : null;
          if (!arquivo || !EL.supabase || !EL.sessao.estado.usuario || !EL.fotos) return;
          this.erroFoto = '';
          this.enviandoFoto = true;
          var self = this;
          var uid = EL.sessao.estado.usuario.id;
          var antiga = this.fotoPath || '';
          var novoPath = uid + '/' + EL.fotos.nomeAleatorioWebp();

          EL.fotos.cortarQuadrado(arquivo, 256, 0.85)
            .then(function (blob) {
              return EL.supabase.storage
                .from('fotos-perfil')
                .upload(novoPath, blob, { contentType: 'image/webp', upsert: true });
            })
            .then(function (resUp) {
              if (resUp.error) throw resUp.error;
              return EL.supabase
                .from('membros')
                .update({ foto_path: novoPath })
                .eq('id', uid);
            })
            .then(function (resDb) {
              if (resDb.error) throw resDb.error;
              if (antiga && antiga !== novoPath) {
                EL.supabase.storage.from('fotos-perfil').remove([antiga]).catch(function () {});
              }
              self.fotoPath = novoPath;
              if (EL.sessao.estado.membro) EL.sessao.estado.membro.foto_path = novoPath;
              self.carregarFotoAssinada();
              self.enviandoFoto = false;
              if (input) input.value = '';
            })
            .catch(function (err) {
              self.enviandoFoto = false;
              self.erroFoto = (err && err.message === EL.fotos.MSG_GRANDE_DEMAIS)
                ? EL.fotos.MSG_GRANDE_DEMAIS
                : 'Não deu para salvar agora. Tente de novo em instantes.';
              console.error('foto perfil:', err);
              if (input) input.value = '';
            });
        },

        removerFotoPerfil: function () {
          if (!this.fotoPath || !EL.supabase || !EL.sessao.estado.usuario) return;
          this.erroFoto = '';
          this.enviandoFoto = true;
          var self = this;
          var uid = EL.sessao.estado.usuario.id;
          var antiga = this.fotoPath;

          EL.supabase
            .from('membros')
            .update({ foto_path: null })
            .eq('id', uid)
            .then(function (resDb) {
              if (resDb.error) throw resDb.error;
              return EL.supabase.storage.from('fotos-perfil').remove([antiga]).catch(function () {});
            })
            .then(function () {
              self.fotoPath = '';
              self.fotoUrl = '';
              if (EL.sessao.estado.membro) EL.sessao.estado.membro.foto_path = null;
              self.enviandoFoto = false;
            })
            .catch(function (err) {
              self.enviandoFoto = false;
              console.error('remover foto perfil:', err);
              self.erroFoto = 'Não deu para salvar agora. Tente de novo em instantes.';
            });
        },

        rotuloBotaoFoto: function () { return this.fotoPath ? 'Trocar foto' : 'Adicionar foto'; },
        temFotoPerfil: function () { return Boolean(this.fotoUrl); },
        semFotoPerfil: function () { return !this.fotoUrl; },
        temErroFoto: function () { return Boolean(this.erroFoto); },

        alternarConsentimento: function (tipo) {
          this.mensagemConsentimento = '';
          this.erroConsentimento = '';
          if (!EL.supabase || !EL.sessao.estado.usuario) return;

          var novoValor = tipo === 'gravacao'
            ? !this.gravacaoAceita
            : (tipo === 'transcricao' ? !this.transcricaoAceita : !this.avisosEmailAceito);
          var versao = String((EL.sessao.estado.configBanco && EL.sessao.estado.configBanco.versao_consentimento) || '1');
          this.salvandoConsentimento = true;
          var self = this;

          EL.supabase
            .from('consentimentos')
            .insert({
              membro_id: EL.sessao.estado.usuario.id,
              tipo: tipo,
              aceito: novoValor,
              versao_texto: versao
            })
            .then(function (res) {
              self.salvandoConsentimento = false;
              if (res.error) {
                self.erroConsentimento = EL.traduzirErro(res.error);
                return;
              }
              return EL.sessao.inicializar(true).then(function () {
                self.sincronizarEstado();
                self.mensagemConsentimento = 'Preferência atualizada e registrada no histórico.';
              });
            })
            .catch(function (err) {
              self.salvandoConsentimento = false;
              self.erroConsentimento = EL.traduzirErro(err);
            });
        },

        alternarGravacao: function () { this.alternarConsentimento('gravacao'); },
        alternarTranscricao: function () { this.alternarConsentimento('transcricao'); },
        alternarAvisosEmail: function () { this.alternarConsentimento('avisos_email'); },

        abrirConfirmarRetirada: function () {
          this.confirmandoRetirada = true;
          this.mensagemConsentimento = '';
          this.erroConsentimento = '';
        },
        cancelarConfirmarRetirada: function () {
          this.confirmandoRetirada = false;
        },
        definirGravacoes: function (autoriza) {
          this.mensagemConsentimento = '';
          this.erroConsentimento = '';
          if (!EL.supabase) return;
          this.salvandoConsentimento = true;
          var self = this;
          EL.supabase.rpc('autorizar_gravacoes', { p_autoriza: Boolean(autoriza) })
            .then(function (res) {
              if (res.error) throw res.error;
              self.confirmandoRetirada = false;
              return EL.sessao.inicializar(true).then(function () {
                self.sincronizarEstado();
                self.salvandoConsentimento = false;
                self.mensagemConsentimento = autoriza
                  ? 'Pronto! Você autorizou de novo.'
                  : 'Pronto! Sua autorização foi retirada.';
              });
            })
            .catch(function (err) {
              console.error('autorizar_gravacoes:', err);
              self.confirmandoRetirada = false;
              return EL.sessao.inicializar(true).catch(function () {}).then(function () {
                self.sincronizarEstado();
                self.salvandoConsentimento = false;
                self.erroConsentimento = 'Não deu para salvar agora. Tente de novo em instantes.';
              });
            });
        },
        confirmarRetirarGravacoes: function () { this.definirGravacoes(false); },
        autorizarGravacoesNovamente: function () { this.definirGravacoes(true); },

        autorizaGravacoes: function () { return Boolean(this.gravacaoAceita && this.transcricaoAceita); },
        naoAutorizaGravacoes: function () { return !(this.gravacaoAceita && this.transcricaoAceita); },
        naoConfirmandoRetirada: function () { return !this.confirmandoRetirada; },

        rotuloGravacao: function () { return this.gravacaoAceita ? 'Autorizado' : 'Não autorizado'; },
        botaoGravacao: function () { return this.gravacaoAceita ? 'Revogar autorização' : 'Autorizar'; },
        rotuloTranscricao: function () { return this.transcricaoAceita ? 'Autorizado' : 'Não autorizado'; },
        botaoTranscricao: function () { return this.transcricaoAceita ? 'Revogar autorização' : 'Autorizar'; },
        rotuloAvisosEmail: function () { return this.avisosEmailAceito ? 'Autorizado' : 'Não autorizado'; },
        botaoAvisosEmail: function () { return this.avisosEmailAceito ? 'Revogar autorização' : 'Autorizar'; },
        gravacaoTextoData: function () { return this.gravacaoDataTexto || 'Sem registro'; },
        transcricaoTextoData: function () { return this.transcricaoDataTexto || 'Sem registro'; },
        avisosEmailTextoData: function () { return this.avisosEmailDataTexto || 'Sem registro'; },
        ehAdmin: function () { return EL.sessao.ehAdmin() && EL.modulos.ligado('painel'); },

        sairDaConta: function () {
          EL.sessao.sair();
        },

        mostrarConfirmacaoExclusao: function () {
          this.abrirExclusao = true;
          this.erroExclusao = '';
          this.textoConfirmacao = '';
        },

        cancelarExclusao: function () {
          this.abrirExclusao = false;
          this.erroExclusao = '';
          this.textoConfirmacao = '';
        },

        confirmarExclusao: function () {
          this.erroExclusao = '';
          if (this.textoConfirmacao.trim() !== 'EXCLUIR') {
            this.erroExclusao = 'Digite EXCLUIR em letras maiúsculas para confirmar.';
            return;
          }
          if (!EL.supabase) return;
          this.excluindo = true;
          var self = this;

          var uid = EL.sessao.estado.usuario ? EL.sessao.estado.usuario.id : '';
          var limparBucket = function (bucket) {
            if (!uid) return Promise.resolve();
            return EL.supabase.storage.from(bucket).list(uid).then(function (resList) {
              if (resList.error || !Array.isArray(resList.data) || resList.data.length === 0) return;
              var caminhos = resList.data.map(function (f) { return uid + '/' + f.name; });
              return EL.supabase.storage.from(bucket).remove(caminhos);
            }).catch(function (errFoto) {
              console.error('limpar ' + bucket + ' ao excluir conta:', errFoto);
            });
          };
          var limparFotos = Promise.all([limparBucket('fotos-perfil'), limparBucket('capas-pessoais')]);

          limparFotos.then(function () {
            return EL.supabase.rpc('excluir_minha_conta', { p_confirmacao: 'EXCLUIR' });
          })
            .then(function (res) {
              if (res.error) {
                self.excluindo = false;
                self.erroExclusao = EL.traduzirErro(res.error);
                return;
              }
              return EL.supabase.auth.signOut().catch(function () {}).then(function () {
                self.excluindo = false;
                self.contaExcluida = true;
                EL.sessao.estado.logado = false;
                EL.sessao.estado.membro = null;
                EL.sessao.estado.usuario = null;
                if (EL.layout) EL.layout.renderizar();
              });
            })
            .catch(function (err) {
              self.excluindo = false;
              self.erroExclusao = EL.traduzirErro(err);
            });
        },

        assinaturaDisponivel: false,
        assinaturaPublicKey: '',
        assinaturaEmail: '',
        assinaturaStatus: '',
        assinaturaPagoAte: '',
        assinaturaValor: 0,
        assinaturaMsg: '',
        assinaturaErro: '',
        assinaturaOcupado: false,
        mostrandoTrocarCartao: false,
        confirmandoCancelamento: false,
        desistenciaDisponivel: false,
        desistenciaValor: 0,
        confirmandoDesistencia: false,
        _jaConferiuPendente: false,
        _brickPerfil: null,
        pushEstado: 'carregando',
        temAssinaturaMp: false,
        assinaturaStatusTexto: '',
        pushMensagem: '',
        pushErro: '',
        pushOcupado: false,

        _formatarDataExtenso: function (iso) {
          var base = iso || new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
          var d = new Date(String(base) + 'T12:00:00-03:00');
          return isNaN(d.getTime()) ? String(base) : d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });
        },
        podeGerirAssinatura: function () {
          return this.assinaturaStatus === 'ativa' || this.assinaturaStatus === 'pendente' || this.assinaturaStatus === 'pausada' || this.assinaturaStatus === 'recusada';
        },
        temAssinaturaMsg: function () { return Boolean(this.assinaturaMsg); },
        temAssinaturaErro: function () { return Boolean(this.assinaturaErro); },
        textoConfirmarCancelamento: function () {
          return 'Cancelar sua assinatura? Seu selo vale até ' + this._formatarDataExtenso(this.assinaturaPagoAte) + ' e não haverá novas cobranças.';
        },
        mostrarBotaoDesistir: function () {
          return Boolean(this.desistenciaDisponivel && !this.confirmandoDesistencia);
        },
        textoConfirmarDesistencia: function () {
          var v = Number(this.desistenciaValor || 0);
          var txt = 'R$ ' + v.toFixed(2).replace('.', ',');
          return 'Desistir da assinatura? Você recebe de volta ' + txt + ' no cartão, e o selo sai agora.';
        },
        abrirConfirmarDesistencia: function () {
          this.fecharTrocarCartao();
          this.confirmandoCancelamento = false;
          this.assinaturaMsg = '';
          this.assinaturaErro = '';
          this.confirmandoDesistencia = true;
        },
        confirmarDesistencia: function () {
          var self = this;
          self.assinaturaErro = '';
          self.assinaturaMsg = '';
          self.assinaturaOcupado = true;
          EL.supabase.auth.getSession().then(function (sRes) {
            var tok = (sRes && sRes.data && sRes.data.session && sRes.data.session.access_token) || '';
            return fetch('/api/mp/desistir', {
              method: 'POST',
              headers: tok ? { Authorization: 'Bearer ' + tok } : {}
            });
          }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
          }).then(function (res) {
            self.assinaturaOcupado = false;
            self.confirmandoDesistencia = false;
            if (!res.ok || !res.data || (!res.data.ok && !res.data.pendente)) {
              self.assinaturaErro = 'Não deu para pedir a devolução agora. Tente de novo em instantes.';
              return;
            }
            if (res.data.pendente) {
              var v = Number(self.desistenciaValor || self.assinaturaValor || 0);
              var txt = 'R$ ' + v.toFixed(2).replace('.', ',');
              self.assinaturaMsg = 'Pronto. Sua assinatura foi cancelada, e a devolução de ' + txt + ' vai ser feita pela administração do clube. O prazo para aparecer na fatura depende do banco do cartão.';
            } else {
              self.assinaturaMsg = 'Pronto. A devolução foi pedida ao Mercado Pago. O prazo para aparecer na fatura depende do banco do cartão.';
            }
            return self.carregarSelo();
          }).catch(function () {
            self.assinaturaOcupado = false;
            self.confirmandoDesistencia = false;
            self.assinaturaErro = 'Não deu para pedir a devolução agora. Tente de novo em instantes.';
          });
        },
        abrirConfirmarCancelamento: function () {
          this.fecharTrocarCartao();
          this.confirmandoDesistencia = false;
          this.assinaturaMsg = '';
          this.assinaturaErro = '';
          this.confirmandoCancelamento = true;
        },
        manterAssinatura: function () {
          this.confirmandoCancelamento = false;
          this.confirmandoDesistencia = false;
        },
        confirmarCancelarAssinatura: function () {
          var self = this;
          self.assinaturaErro = '';
          self.assinaturaMsg = '';
          self.assinaturaOcupado = true;
          EL.supabase.auth.getSession().then(function (sRes) {
            var tok = (sRes && sRes.data && sRes.data.session && sRes.data.session.access_token) || '';
            return fetch('/api/mp/cancelar', {
              method: 'POST',
              headers: tok ? { Authorization: 'Bearer ' + tok } : {}
            });
          }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
          }).then(function (res) {
            self.assinaturaOcupado = false;
            self.confirmandoCancelamento = false;
            if (!res.ok || !res.data || !res.data.ok) {
              self.assinaturaErro = 'Não deu para cancelar agora. Tente de novo em instantes.';
              return;
            }
            return self.carregarSelo();
          }).catch(function () {
            self.assinaturaOcupado = false;
            self.confirmandoCancelamento = false;
            self.assinaturaErro = 'Não deu para cancelar agora. Tente de novo em instantes.';
          });
        },
        fecharTrocarCartao: function () {
          if (this._brickPerfil && typeof this._brickPerfil.unmount === 'function') {
            try { this._brickPerfil.unmount(); } catch (_) {}
          }
          this._brickPerfil = null;
          this.mostrandoTrocarCartao = false;
        },
        abrirTrocarCartao: function () {
          var self = this;
          self.confirmandoCancelamento = false;
          self.assinaturaMsg = '';
          self.assinaturaErro = '';
          self.mostrandoTrocarCartao = true;
          if (!EL.mpCartao) {
            self.assinaturaErro = 'Não deu para abrir o formulário do cartão agora.';
            return;
          }
          EL.supabase.auth.getSession().then(function (sRes) {
            var tok = (sRes && sRes.data && sRes.data.session && sRes.data.session.access_token) || '';
            if (self.assinaturaPublicKey) {
              self._montarBrickTroca(self.assinaturaPublicKey, tok);
              return;
            }
            return fetch('/api/mp/disponivel', {
              headers: tok ? { Authorization: 'Bearer ' + tok } : {}
            }).then(function (r) {
              return r.ok ? r.json() : { api: false };
            }).then(function (d) {
              var pk = (d && d.public_key) ? String(d.public_key) : '';
              if (!pk) {
                self.assinaturaErro = 'Não deu para abrir o formulário do cartão agora.';
                return;
              }
              self.assinaturaPublicKey = pk;
              self.assinaturaEmail = (d && d.email) ? String(d.email) : self.assinaturaEmail;
              self._montarBrickTroca(pk, tok);
            });
          }).catch(function () {
            self.assinaturaErro = 'Não deu para abrir o formulário do cartão agora.';
          });
        },
        _montarBrickTroca: function (publicKey, tokenSessao) {
          var self = this;
          if (self._brickPerfil && typeof self._brickPerfil.unmount === 'function') {
            try { self._brickPerfil.unmount(); } catch (_) {}
          }
          self._brickPerfil = null;
          EL.mpCartao.montarBrick({
            containerId: 'perfil-mp-brick',
            publicKey: publicKey,
            valor: self.assinaturaValor || 9.9,
            email: self.assinaturaEmail || '',
            textoBotao: 'Trocar cartão',
            aoEnviar: function (cardTokenId) {
              self.assinaturaErro = '';
              self.assinaturaMsg = '';
              self.assinaturaOcupado = true;
              var corpoTroca = { card_token_id: cardTokenId };
              var devId = (EL.mpCartao && EL.mpCartao.lerDeviceId) ? EL.mpCartao.lerDeviceId() : '';
              if (devId) corpoTroca.device_id = devId;
              return fetch('/api/mp/trocar-cartao', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: tokenSessao ? ('Bearer ' + tokenSessao) : ''
                },
                body: JSON.stringify(corpoTroca)
              }).then(function (r) {
                return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
              }).then(function (res) {
                self.assinaturaOcupado = false;
                if (res.ok && res.data && res.data.ok) {
                  self.fecharTrocarCartao();
                  self.assinaturaMsg = 'Cartão atualizado.';
                  return self.carregarSelo();
                }
                if (res.data && res.data.erro === 'cartao') {
                  self.assinaturaErro = 'O cartão não foi aprovado. Confira os dados ou use outro cartão.';
                } else {
                  self.assinaturaErro = 'Não deu para trocar o cartão agora. Tente de novo em instantes.';
                }
                self._montarBrickTroca(publicKey, tokenSessao);
              }).catch(function () {
                self.assinaturaOcupado = false;
                self.assinaturaErro = 'Não deu para trocar o cartão agora. Tente de novo em instantes.';
                self._montarBrickTroca(publicKey, tokenSessao);
              });
            },
            aoErro: function (tipo) {
              self.assinaturaErro = tipo === 'cartao'
                ? 'O cartão não foi aprovado. Confira os dados ou use outro cartão.'
                : 'Não deu para abrir o formulário do cartão agora.';
            }
          }).then(function (ctrl) {
            self._brickPerfil = ctrl;
          }).catch(function () {
            self.assinaturaErro = 'Não deu para abrir o formulário do cartão agora.';
          });
        },

        _base64UrlParaUint8: function (b64u) {
          var s = String(b64u || '').replace(/-/g, '+').replace(/_/g, '/');
          while (s.length % 4) s += '=';
          var bin = atob(s);
          var out = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
          return out;
        },

        verificarEstadoPush: function () {
          var self = this;
          var ua = navigator.userAgent || '';
          var ehIphone = /iPhone|iPad|iPod/i.test(ua);
          var ehStandalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
          if (ehIphone && !ehStandalone) {
            self.pushEstado = 'iphone_safari';
            self.pushMensagem = 'No iPhone, instale o app na tela inicial para ativar os avisos.';
            return;
          }
          if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
            self.pushEstado = 'sem_suporte';
            self.pushMensagem = 'Este navegador não recebe avisos.';
            return;
          }
          if (Notification.permission === 'denied') {
            self.pushEstado = 'bloqueado';
            self.pushMensagem = 'Os avisos estão bloqueados neste navegador. Libere nas configurações para ativar.';
            return;
          }
          navigator.serviceWorker.ready.then(function (reg) {
            return reg.pushManager.getSubscription();
          }).then(function (sub) {
            if (sub) {
              self.pushEstado = 'ativo';
              self.pushMensagem = 'Avisos ativados neste aparelho.';
            } else {
              self.pushEstado = 'inativo';
              self.pushMensagem = '';
            }
          }).catch(function () {
            self.pushEstado = 'inativo';
          });
        },

        ativarAvisosCelular: function () {
          var self = this;
          self.pushErro = '';
          var vapidPub = (window.EL_CONFIG && window.EL_CONFIG.VAPID_PUBLIC_KEY) || '';
          if (!vapidPub) {
            self.pushErro = 'Os avisos ainda não estão configurados.';
            return;
          }
          self.pushOcupado = true;
          Notification.requestPermission().then(function (perm) {
            if (perm !== 'granted') {
              self.pushOcupado = false;
              if (perm === 'denied') {
                self.pushEstado = 'bloqueado';
                self.pushMensagem = 'Os avisos estão bloqueados neste navegador. Libere nas configurações para ativar.';
              }
              return null;
            }
            return navigator.serviceWorker.ready.then(function (reg) {
              return reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: self._base64UrlParaUint8(vapidPub)
              });
            }).then(function (sub) {
              var j = sub.toJSON ? sub.toJSON() : {};
              var keys = j.keys || {};
              return EL.supabase.rpc('ativar_avisos', {
                p_endpoint: sub.endpoint,
                p_p256dh: keys.p256dh || '',
                p_auth: keys.auth || ''
              });
            }).then(function (res) {
              self.pushOcupado = false;
              if (res && res.error) {
                self.pushErro = 'Não deu para salvar agora. Tente de novo em instantes.';
                return;
              }
              self.pushEstado = 'ativo';
              self.pushMensagem = 'Avisos ativados neste aparelho.';
            });
          }).catch(function () {
            self.pushOcupado = false;
            self.pushErro = 'Não deu para salvar agora. Tente de novo em instantes.';
          });
        },

        desativarAvisosCelular: function () {
          var self = this;
          self.pushErro = '';
          self.pushOcupado = true;
          navigator.serviceWorker.ready.then(function (reg) {
            return reg.pushManager.getSubscription();
          }).then(function (sub) {
            if (!sub) return null;
            var ep = sub.endpoint;
            return sub.unsubscribe().catch(function () {}).then(function () {
              return EL.supabase.rpc('desativar_avisos', { p_endpoint: ep });
            });
          }).then(function () {
            self.pushOcupado = false;
            self.pushEstado = 'inativo';
            self.pushMensagem = '';
          }).catch(function () {
            self.pushOcupado = false;
            self.pushErro = 'Não deu para salvar agora. Tente de novo em instantes.';
          });
        },

        mostrarBotaoAtivarPush: function () { return this.pushEstado === 'inativo'; },
        mostrarBotaoDesativarPush: function () { return this.pushEstado === 'ativo'; },
        temPushMensagem: function () { return Boolean(this.pushMensagem); },
        temPushErro: function () { return Boolean(this.pushErro); },
        mostrarConteudoPerfil: function () { return !this.contaExcluida && !this.carregando; },
        mostrarBotaoExcluir: function () { return this.podeExcluir() && !this.abrirExclusao; },
        mostrarDetalheOrigem: function () { return this.origem === 'indicacao' || this.origem === 'outro'; },
        rotuloDetalheOrigem: function () { return this.origem === 'indicacao' ? 'Quem indicou? (opcional)' : 'Onde? (opcional)'; },
        temWhatsapp: function () { return Boolean(this.whatsappLink); },
        podeExcluir: function () { return this.papel !== 'admin'; },
        temMensagemPerfil: function () { return Boolean(this.mensagemPerfil); },
        temErroPerfil: function () { return Boolean(this.erroPerfil); },
        temMensagemConsentimento: function () { return Boolean(this.mensagemConsentimento); },
        temErroConsentimento: function () { return Boolean(this.erroConsentimento); },
        temErroExclusao: function () { return Boolean(this.erroExclusao); },
        temApelido: function () { return Boolean(this.apelido && this.apelido.trim()); }
      };
    });
  });
})();
