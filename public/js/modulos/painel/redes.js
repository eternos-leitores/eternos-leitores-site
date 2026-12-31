(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  function formIncVazio() {
    return {
      id: null,
      url: '',
      plataforma: 'youtube',
      titulo: '',
      livro_id: '',
      ordem: 0,
      miniatura_path: '',
      publicado: true
    };
  }

  function nomeAleatorioMiniaturaWebp() {
    var parte = '';
    if (window.crypto && window.crypto.getRandomValues) {
      var arr = new Uint8Array(10);
      window.crypto.getRandomValues(arr);
      for (var i = 0; i < arr.length; i++) parte += arr[i].toString(16).padStart(2, '0');
    } else {
      parte = String(Date.now()) + String(Math.floor(Math.random() * 1e6));
    }
    return 'incorporacoes/' + parte + '.webp';
  }

  function converterBlobParaWebp640(blob) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var w = img.naturalWidth || 640;
        var h = img.naturalHeight || 360;
        var escala = w > 640 ? (640 / w) : 1;
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * escala));
        canvas.height = Math.max(1, Math.round(h * escala));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(function (out) {
          if (!out) reject(new Error('Falha ao converter miniatura.'));
          else resolve(out);
        }, 'image/webp', 0.82);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('Falha ao ler miniatura.'));
      };
      img.src = url;
    });
  }

  function obterTokenSessao() {
    if (!EL.supabase || !EL.supabase.auth) return Promise.resolve('');
    return EL.supabase.auth.getSession().then(function (res) {
      return (res && res.data && res.data.session && res.data.session.access_token) || '';
    });
  }

  function limparPlaylistId(valor) {
    var v = String(valor || '').trim();
    if (!v) return '';
    var m = v.match(/[?&]list=([^&#]+)/i) || v.match(/^list=([^&#]+)/i);
    if (m && m[1]) return m[1].trim();
    return v.split(/[&?#]/)[0].trim();
  }

  function limparCanalId(valor) {
    var v = String(valor || '').trim();
    if (!v) return '';
    var m = v.match(/\/channel\/(UC[^/?&#]+)/i);
    if (m && m[1]) return m[1].trim();
    return v.split(/[&?#/]/)[0].trim();
  }

  function limparUrlPerfil(valor) {
    var v = String(valor || '').trim();
    if (!v) return '';
    return v.split(/[?#]/)[0].trim();
  }

  function errosCamposVazio() {
    return {
      rede_instagram: '',
      rede_tiktok: '',
      rede_youtube: '',
      youtube_playlist_inicio: '',
      youtube_canal_id: '',
      whatsapp_grupo: ''
    };
  }

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaAdminRedes', function () {
      return {
        carregando: true,
        permitido: false,
        moduloAtivo: true,
        cfg: {
          rede_instagram: '',
          rede_tiktok: '',
          rede_youtube: '',
          youtube_playlist_inicio: '',
          youtube_canal_id: ''
        },
        whatsappGrupo: '',
        errosCampos: errosCamposVazio(),
        livros: [],
        incorporacoes: [],
        incForm: formIncVazio(),
        salvandoRedes: false,
        salvandoInc: false,
        enviandoMiniatura: false,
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
              EL.supabase.from('config').select('chave, valor'),
              EL.supabase.from('livros').select('id, titulo').order('ordem', { ascending: true }),
              EL.supabase.from('links_membros').select('valor').eq('chave', 'whatsapp_grupo').maybeSingle(),
              self.carregarIncorporacoes()
            ]).then(function (res) {
              (res[0].data || []).forEach(function (c) {
                if (Object.prototype.hasOwnProperty.call(self.cfg, c.chave)) {
                  self.cfg[c.chave] = c.valor || '';
                }
              });
              self.livros = res[1].data || [];
              if (res[2] && !res[2].error && res[2].data) {
                self.whatsappGrupo = res[2].data.valor || '';
              }
              self.carregando = false;
            });
          }).catch(function (err) {
            self.erro = EL.admin.traduzirErroBanco(err);
            self.carregando = false;
          });
        },

        carregarIncorporacoes: function () {
          var self = this;
          return EL.supabase
            .from('incorporacoes')
            .select('id, plataforma, url, titulo, livro_id, ordem, publicado, miniatura_path, livros(titulo)')
            .order('ordem', { ascending: true })
            .order('id', { ascending: true })
            .then(function (res) {
              if (res.error) throw res.error;
              self.incorporacoes = (res.data || []).map(function (i) {
                var livroTitulo = i.livros && i.livros.titulo ? i.livros.titulo : 'Página inicial';
                return Object.assign({}, i, {
                  livroTitulo: livroTitulo,
                  rotuloLista: i.titulo || i.url,
                  subtituloLista: i.plataforma + ' · ' + livroTitulo
                });
              });
            });
        },

        salvarRedes: function () {
          this.mensagem = '';
          this.erro = '';
          this.errosCampos = errosCamposVazio();
          this.salvandoRedes = true;
          var self = this;

          self.cfg.rede_instagram = limparUrlPerfil(self.cfg.rede_instagram);
          self.cfg.rede_tiktok = limparUrlPerfil(self.cfg.rede_tiktok);
          self.cfg.rede_youtube = limparUrlPerfil(self.cfg.rede_youtube);
          self.cfg.youtube_playlist_inicio = limparPlaylistId(self.cfg.youtube_playlist_inicio);
          self.cfg.youtube_canal_id = limparCanalId(self.cfg.youtube_canal_id);
          self.whatsappGrupo = limparUrlPerfil(self.whatsappGrupo);

          var campos = [
            { chave: 'rede_instagram', tabela: 'config', valor: self.cfg.rede_instagram },
            { chave: 'rede_tiktok', tabela: 'config', valor: self.cfg.rede_tiktok },
            { chave: 'rede_youtube', tabela: 'config', valor: self.cfg.rede_youtube },
            { chave: 'youtube_playlist_inicio', tabela: 'config', valor: self.cfg.youtube_playlist_inicio },
            { chave: 'youtube_canal_id', tabela: 'config', valor: self.cfg.youtube_canal_id },
            { chave: 'whatsapp_grupo', tabela: 'links_membros', valor: self.whatsappGrupo }
          ];

          var promessas = campos.map(function (c) {
            return EL.supabase
              .from(c.tabela)
              .update({ valor: c.valor })
              .eq('chave', c.chave)
              .then(function (r) { return { chave: c.chave, error: r && r.error ? r.error : null }; })
              .catch(function (err) { return { chave: c.chave, error: err }; });
          });

          Promise.all(promessas).then(function (resultados) {
            self.salvandoRedes = false;
            var falhas = [];
            resultados.forEach(function (r) {
              if (r.error) {
                var frase = EL.admin.traduzirErroBanco(r.error);
                self.errosCampos[r.chave] = frase;
                falhas.push(r.chave);
              }
            });
            if (falhas.length > 0) {
              self.erro = 'Confira este campo: o formato não está certo.';
              return;
            }
            self.mensagem = 'Salvo';
          }).catch(function (err) {
            self.salvandoRedes = false;
            self.erro = EL.admin.traduzirErroBanco(err);
          });
        },

        aoMudarUrl: function () {
          var info = EL.incorporar.analisarUrl(this.incForm.url);
          if (info) {
            this.incForm.plataforma = info.plataforma;
          }
        },

        novaIncorporacao: function () {
          this.incForm = formIncVazio();
          this.incForm.ordem = this.incorporacoes.length + 1;
        },

        editarIncorporacao: function (item) {
          var alvo = (item && item.id !== undefined) ? item : this.inc;
          if (!alvo) return;
          this.incForm = {
            id: alvo.id,
            url: alvo.url || '',
            plataforma: alvo.plataforma || 'youtube',
            titulo: alvo.titulo || '',
            livro_id: alvo.livro_id ? String(alvo.livro_id) : '',
            ordem: alvo.ordem || 0,
            miniatura_path: alvo.miniatura_path || '',
            publicado: Boolean(alvo.publicado)
          };
        },

        miniaturaPreviewUrl: function () {
          if (!this.incForm.miniatura_path || !EL.supabase) return '';
          var pub = EL.supabase.storage.from('site').getPublicUrl(this.incForm.miniatura_path);
          return (pub && pub.data && pub.data.publicUrl) ? pub.data.publicUrl : '';
        },
        temMiniaturaForm: function () { return Boolean(this.incForm.miniatura_path); },
        rotuloBotaoMiniatura: function () { return this.incForm.miniatura_path ? 'Trocar miniatura' : 'Enviar miniatura'; },

        enviarBlobMiniatura: function (blob, incId) {
          var self = this;
          var antiga = this.incForm.miniatura_path;
          var novoPath = nomeAleatorioMiniaturaWebp();
          return converterBlobParaWebp640(blob).then(function (webp) {
            return EL.supabase.storage.from('site').upload(novoPath, webp, { contentType: 'image/webp', upsert: true });
          }).then(function (resUp) {
            if (resUp.error) throw resUp.error;
            if (!incId) {
              self.incForm.miniatura_path = novoPath;
              return novoPath;
            }
            return EL.supabase.from('incorporacoes').update({ miniatura_path: novoPath }).eq('id', incId).then(function (resDb) {
              if (resDb.error) throw resDb.error;
              if (antiga && antiga !== novoPath) {
                EL.supabase.storage.from('site').remove([antiga]).catch(function () {});
              }
              self.incForm.miniatura_path = novoPath;
              return novoPath;
            });
          });
        },

        aoSelecionarMiniatura: function (ev) {
          var arq = ev && ev.target && ev.target.files ? ev.target.files[0] : null;
          if (!arq) return;
          var self = this;
          this.enviandoMiniatura = true;
          this.erro = '';
          this.enviarBlobMiniatura(arq, this.incForm.id).then(function () {
            self.enviandoMiniatura = false;
            return self.carregarIncorporacoes();
          }).then(function () {
            self.mensagem = 'Alterações salvas!';
          }).catch(function (err) {
            self.enviandoMiniatura = false;
            console.error('enviar miniatura:', err);
            self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
          });
        },

        removerMiniatura: function () {
          var antiga = this.incForm.miniatura_path;
          if (!antiga) return;
          var self = this;
          this.enviandoMiniatura = true;
          var p = this.incForm.id
            ? EL.supabase.from('incorporacoes').update({ miniatura_path: null }).eq('id', this.incForm.id)
            : Promise.resolve({ error: null });
          p.then(function (res) {
            if (res && res.error) throw res.error;
            return EL.supabase.storage.from('site').remove([antiga]).catch(function () {});
          }).then(function () {
            self.incForm.miniatura_path = '';
            self.enviandoMiniatura = false;
            return self.carregarIncorporacoes();
          }).catch(function (err) {
            self.enviandoMiniatura = false;
            console.error('remover miniatura:', err);
            self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
          });
        },

        buscarMiniaturaAutomatica: function (incId, plataforma, url) {
          var self = this;
          return obterTokenSessao().then(function (token) {
            return fetch('/api/miniatura?plataforma=' + encodeURIComponent(plataforma) + '&url=' + encodeURIComponent(url), {
              headers: { Authorization: 'Bearer ' + token }
            });
          }).then(function (resp) {
            if (!resp.ok) throw new Error('Falha /api/miniatura ' + resp.status);
            return resp.blob();
          }).then(function (blob) {
            return self.enviarBlobMiniatura(blob, incId);
          });
        },

        salvarIncorporacao: function () {
          this.mensagem = '';
          this.erro = '';
          var url = this.incForm.url.trim();
          var info = EL.incorporar.analisarUrl(url);
          if (!info) {
            this.erro = 'Use uma URL válida do YouTube, Instagram (/p/ ou /reel/) ou TikTok (@usuario/video/...).';
            return;
          }
          var payload = {
            plataforma: info.plataforma,
            url: url,
            titulo: this.incForm.titulo.trim() || null,
            livro_id: this.incForm.livro_id ? parseInt(this.incForm.livro_id, 10) : null,
            ordem: parseInt(this.incForm.ordem, 10) || 0,
            miniatura_path: this.incForm.miniatura_path || null,
            publicado: Boolean(this.incForm.publicado)
          };

          this.salvandoInc = true;
          var self = this;
          var jaTemMiniatura = Boolean(this.incForm.miniatura_path);
          var req = this.incForm.id
            ? EL.supabase.from('incorporacoes').update(payload).eq('id', this.incForm.id).select().single()
            : EL.supabase.from('incorporacoes').insert(payload).select().single();

          req.then(function (res) {
            if (res.error) throw res.error;
            var incId = res.data.id;
            if (!jaTemMiniatura && (info.plataforma === 'youtube' || info.plataforma === 'tiktok')) {
              return self.buscarMiniaturaAutomatica(incId, info.plataforma, url)
                .then(function () { return { avisoMiniatura: false }; })
                .catch(function (errM) {
                  console.error('miniatura auto:', errM);
                  return { avisoMiniatura: true };
                });
            }
            return { avisoMiniatura: false };
          }).then(function (st) {
            self.salvandoInc = false;
            return self.carregarIncorporacoes().then(function () {
              self.novaIncorporacao();
              if (st && st.avisoMiniatura) {
                self.erro = 'Não deu para buscar a miniatura agora. Você pode enviar uma imagem.';
              } else {
                self.mensagem = 'Incorporação salva.';
              }
            });
          }).catch(function (err) {
            self.salvandoInc = false;
            self.erro = EL.admin.traduzirErroBanco(err);
          });
        },

        apagarIncorporacao: function (id) {
          var self = this;
          var alvo = this.incorporacoes.find(function (x) { return x.id === id; });
          var minPath = alvo ? alvo.miniatura_path : '';
          EL.supabase.from('incorporacoes').delete().eq('id', id)
            .then(function (res) {
              if (res.error) {
                self.erro = EL.admin.traduzirErroBanco(res.error);
                return;
              }
              if (minPath) {
                EL.supabase.storage.from('site').remove([minPath]).catch(function () {});
              }
              return self.carregarIncorporacoes().then(function () {
                self.mensagem = 'Incorporação apagada.';
              });
            })
            .catch(function (err) {
              self.erro = EL.admin.traduzirErroBanco(err);
            });
        },

        apagarIncorporacaoAtual: function () {
          if (this.inc && this.inc.id !== undefined) this.apagarIncorporacao(this.inc.id);
        },

        negado: function () { return !this.carregando && this.moduloAtivo && !this.permitido; },
        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; },
        temErro: function () { return Boolean(this.erro); },
        temMensagem: function () { return Boolean(this.mensagem); }
      };
    });
  });
})();
