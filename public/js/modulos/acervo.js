(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  function criarElemento(tag, cls, texto) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (texto !== undefined && texto !== null) el.textContent = String(texto);
    return el;
  }

  function anexarTrechoMarcado(destino, trecho) {
    var bruto = String(trecho || '');
    var partes = bruto.split(/(«[^»]*»)/g);
    partes.forEach(function (parte) {
      if (parte.length >= 2 && parte.charAt(0) === '«' && parte.charAt(parte.length - 1) === '»') {
        var mk = document.createElement('mark');
        mk.className = 'bg-light-secondary-container text-light-on-secondary-container px-0.5 rounded-sm';
        mk.textContent = parte.slice(1, -1);
        destino.appendChild(mk);
      } else if (parte) {
        destino.appendChild(document.createTextNode(parte));
      }
    });
  }

  function obterTokenSessao() {
    if (!EL.supabase || !EL.supabase.auth) return Promise.resolve('');
    return EL.supabase.auth.getSession().then(function (res) {
      return (res && res.data && res.data.session && res.data.session.access_token) || '';
    });
  }

  function pedirLinkAssinado(itemId, download) {
    return obterTokenSessao().then(function (token) {
      if (!token) throw new Error('Sessão expirada.');
      return fetch('/api/acervo/link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token
        },
        body: JSON.stringify({ id: itemId })
      });
    }).then(function (resp) {
      if (resp.status === 429) {
        throw new Error('Você já abriu muitos materiais hoje. Volte amanhã para ver mais.');
      }
      if (resp.status === 403) {
        throw new Error('Este link expirou. Volte ao Acervo e abra de novo.');
      }
      if (!resp.ok) throw new Error('Não foi possível abrir este arquivo agora.');
      return resp.json();
    }).then(function (dados) {
      if (!dados || !dados.url) throw new Error('Link indisponível.');
      return download ? (dados.url + '&download=1') : dados.url;
    });
  }

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaAcervo', function () {
      return {
        carregando: true,
        moduloAtivo: true,
        temAcesso: false,
        linkAssinatura: '',
        itens: [],
        termoBusca: '',
        buscando: false,
        erro: '',
        timerBusca: null,

        init: function () {
          var self = this;
          Promise.all([
            EL.modulos.carregar(),
            EL.sessao.exigirBoasVindas()
          ]).then(function (res) {
            if (!res[1]) return;
            self.moduloAtivo = EL.modulos.ligado('acervo');
            if (!self.moduloAtivo || !EL.supabase) {
              self.carregando = false;
              return;
            }
            return Promise.all([
              EL.supabase.rpc('tem_acesso_extras'),
              (EL.selo && EL.selo.carregarVagasPublicas) ? EL.selo.carregarVagasPublicas() : Promise.resolve(null)
            ]).then(function (resPar) {
              var resAcesso = resPar[0];
              var vagas = resPar[1];
              self.linkAssinatura = (vagas && vagas.link) ? String(vagas.link).trim() : '';
              self.temAcesso = Boolean(!resAcesso.error && resAcesso.data === true);
              if (!self.temAcesso) {
                self.carregando = false;
                return;
              }
              return self.carregarItens().then(function () {
                self.carregando = false;
              });
            });
          }).catch(function (err) {
            self.erro = EL.traduzirErro(err);
            self.carregando = false;
          });
        },

        carregarItens: function () {
          var self = this;
          return EL.supabase
            .from('acervo_itens')
            .select('id, tipo, titulo, encontro_id, livro_id, drive_file_id, mime, texto, publicado, encontros(id, inicio, titulo), livros(id, titulo)')
            .order('criado_em', { ascending: false })
            .then(function (res) {
              if (res.error) throw res.error;
              self.itens = res.data || [];
              self.renderizarGrupos();
            });
        },

        renderizarGrupos: function () {
          var root = document.getElementById('el-acervo-grupos-root');
          if (!root) return;
          root.innerHTML = '';
          if (this.itens.length === 0) return;

          var gruposMapa = {};
          var listaGrupos = [];
          this.itens.forEach(function (it) {
            var chave = '';
            var tituloGrupo = '';
            var ordemMs = 0;
            if (it.encontro_id && it.encontros) {
              chave = 'enc-' + it.encontro_id;
              var d = EL.formato.paraDate(it.encontros.inicio);
              ordemMs = d ? d.getTime() : 0;
              var dataStr = it.encontros.inicio ? EL.formato.dataSomenteDia(it.encontros.inicio) : '';
              tituloGrupo = (it.encontros.titulo || 'Encontro') + (dataStr ? ' · ' + dataStr : '');
            } else if (it.livro_id && it.livros) {
              chave = 'liv-' + it.livro_id;
              tituloGrupo = it.livros.titulo || 'Livro';
            } else {
              chave = 'outros';
              tituloGrupo = 'Acervo do clube';
            }
            if (!gruposMapa[chave]) {
              gruposMapa[chave] = { chave: chave, titulo: tituloGrupo, ordemMs: ordemMs, itens: [] };
              listaGrupos.push(gruposMapa[chave]);
            }
            gruposMapa[chave].itens.push(it);
          });

          listaGrupos.sort(function (a, b) { return b.ordemMs - a.ordemMs; });

          var self = this;
          listaGrupos.forEach(function (g) {
            var sec = criarElemento('section', 'flex flex-col gap-gutter-md');
            sec.appendChild(criarElemento('h2', 'font-headline text-headline-md text-light-primary', g.titulo));
            var grid = criarElemento('div', 'flex flex-col gap-gutter-sm');

            g.itens.forEach(function (it) {
              var card = criarElemento('article', 'bg-light-surface-container-lowest rounded-lg p-gutter-md border border-light-outline-variant shadow-sm flex flex-col gap-gutter-sm');
              var cab = criarElemento('div', 'flex flex-wrap items-center justify-between gap-gutter-sm');
              var esquerda = criarElemento('div', 'flex flex-wrap items-center gap-gutter-xs');

              var rotuloTipo = it.tipo === 'gravacao' ? 'Gravação' : (it.tipo === 'transcricao' ? 'Transcrição' : 'Material');
              esquerda.appendChild(criarElemento('span', 'px-2 py-0.5 rounded-full bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant', rotuloTipo));
              if (!it.publicado) {
                esquerda.appendChild(criarElemento('span', 'px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm', 'Rascunho, só a administração vê'));
              }
              cab.appendChild(esquerda);

              var corpo = criarElemento('div', 'flex flex-col gap-gutter-xs');
              if (it.tipo === 'gravacao') {
                cab.insertBefore(criarElemento('h3', 'font-title text-title-md text-light-on-surface', it.titulo), cab.firstChild);
                var btnAssistir = criarElemento('button', 'inline-flex items-center justify-center min-h-[44px] px-gutter-lg rounded-full bg-light-primary text-light-on-primary font-label text-label-md shrink-0', 'Assistir');
                btnAssistir.type = 'button';
                var slotPlayer = criarElemento('div', 'hidden pt-gutter-xs');
                btnAssistir.addEventListener('click', function () {
                  btnAssistir.disabled = true;
                  self.erro = '';
                  pedirLinkAssinado(it.id, false).then(function (url) {
                    slotPlayer.innerHTML = '';
                    var video = document.createElement('video');
                    video.controls = true;
                    video.playsInline = true;
                    video.preload = 'metadata';
                    video.setAttribute('controlslist', 'nodownload');
                    video.className = 'w-full max-w-3xl rounded-md bg-black';
                    video.src = url;
                    slotPlayer.appendChild(video);
                    slotPlayer.className = 'pt-gutter-xs';
                    btnAssistir.disabled = false;
                  }).catch(function (err) {
                    btnAssistir.disabled = false;
                    self.erro = (err && err.message) || 'Não foi possível abrir o vídeo agora.';
                  });
                });
                cab.appendChild(btnAssistir);
                card.appendChild(cab);
                card.appendChild(slotPlayer);
              } else if (it.tipo === 'transcricao') {
                var btnTit = criarElemento('button', 'text-left font-title text-title-md text-light-primary underline underline-offset-4', it.titulo);
                btnTit.type = 'button';
                var slotTxt = criarElemento('div', 'hidden pt-gutter-xs whitespace-pre-wrap font-body text-body-md text-light-on-surface bg-light-surface-container-low p-gutter-md rounded-md border border-light-outline-variant', it.texto || '');
                btnTit.addEventListener('click', function () {
                  slotTxt.classList.toggle('hidden');
                });
                cab.insertBefore(btnTit, cab.firstChild);
                card.appendChild(cab);
                card.appendChild(slotTxt);
              } else {
                var btnMat = criarElemento('button', 'text-left font-title text-title-md text-light-primary underline underline-offset-4', it.titulo);
                btnMat.type = 'button';
                btnMat.addEventListener('click', function () {
                  self.erro = '';
                  pedirLinkAssinado(it.id, true).then(function (url) {
                    window.open(url, '_blank', 'noopener');
                  }).catch(function (err) {
                    self.erro = (err && err.message) || 'Não foi possível baixar o material agora.';
                  });
                });
                cab.insertBefore(btnMat, cab.firstChild);
                card.appendChild(cab);
                card.appendChild(corpo);
              }
              grid.appendChild(card);
            });
            sec.appendChild(grid);
            root.appendChild(sec);
          });
        },

        aoDigitarBusca: function () {
          var self = this;
          clearTimeout(this.timerBusca);
          var termo = String(this.termoBusca || '').trim();
          var root = document.getElementById('el-acervo-busca-root');
          if (termo.length < 2) {
            if (root) root.innerHTML = '';
            return;
          }
          this.timerBusca = setTimeout(function () {
            self.buscando = true;
            EL.supabase.rpc('buscar_acervo', { p_termo: termo }).then(function (res) {
              self.buscando = false;
              if (!root) return;
              root.innerHTML = '';
              if (res.error || !Array.isArray(res.data) || res.data.length === 0) return;
              res.data.forEach(function (r) {
                var card = criarElemento('article', 'bg-light-surface-container-lowest rounded-lg p-gutter-md border border-light-outline-variant shadow-sm flex flex-col gap-gutter-xs');
                card.appendChild(criarElemento('h3', 'font-title text-title-md text-light-primary', r.titulo));
                var p = criarElemento('p', 'font-body text-body-sm text-light-on-surface');
                anexarTrechoMarcado(p, r.trecho);
                card.appendChild(p);
                root.appendChild(card);
              });
            }).catch(function () {
              self.buscando = false;
            });
          }, 300);
        },

        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; },
        semSelo: function () { return !this.carregando && this.moduloAtivo && !this.temAcesso; },
        comSelo: function () { return !this.carregando && this.moduloAtivo && this.temAcesso; },
        temLinkAssinatura: function () { return Boolean(this.linkAssinatura); },
        mostrandoBusca: function () { return this.comSelo() && String(this.termoBusca || '').trim().length >= 2; },
        mostrarVazio: function () { return this.comSelo() && !this.mostrandoBusca() && this.itens.length === 0; },
        mostrarGrupos: function () { return this.comSelo() && !this.mostrandoBusca() && this.itens.length > 0; },
        temErro: function () { return Boolean(this.erro); }
      };
    });
  });
})();
