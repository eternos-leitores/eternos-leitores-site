(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  // Textos aprovados pelo Cleison (Parte 1B — revisão 32)
  var TXT_TITULO = 'Comentários';
  var TXT_VAZIO = 'Seja a primeira pessoa a comentar!';
  var TXT_PLACEHOLDER = 'Escreva seu comentário';
  var TXT_BOTAO = 'Comentar';
  var TXT_ENVIADO = 'Comentário enviado! Ele aparece aqui assim que for aprovado.';
  var TXT_ENTRAR = 'Entre para ler e deixar comentários.';
  var TXT_PENDENTE = 'Aguardando aprovação';
  var TXT_RECUSADO = 'Não publicado';
  var TXT_CONFIRMAR_APAGAR = 'Apagar seu comentário?';
  var TXT_FALHA = 'Não deu para salvar agora. Tente de novo em instantes.';

  function montar(container, postId) {
    if (!container || !postId || !EL.supabase) return;
    var estado = { texto: '', msg: '', erro: '', ocupado: false, confirmarId: null };

    function carregar() {
      var logado = Boolean(EL.sessao && EL.sessao.estado && EL.sessao.estado.logado);
      var boasVindasOk = Boolean(logado && EL.sessao.estado.membro && EL.sessao.estado.membro.boas_vindas_em);
      var ehAdmin = Boolean(EL.sessao && EL.sessao.ehAdmin && EL.sessao.ehAdmin());
      if (!logado || !boasVindasOk) {
        pintar([], {}, false, false);
        return;
      }
      Promise.all([
        EL.supabase.rpc('comentarios_do_post', { p_post: postId }),
        ehAdmin ? EL.supabase.rpc('comentarios_moderacao', { p_status: 'aprovado' }) : Promise.resolve({ data: [] })
      ]).then(function (res) {
        var lista = (!res[0].error && Array.isArray(res[0].data)) ? res[0].data : [];
        var aprovadosSet = {};
        if (!res[1].error && Array.isArray(res[1].data)) {
          res[1].data.forEach(function (m) {
            if (m.tipo === 'blog' && m.comentario_id) aprovadosSet[m.comentario_id] = true;
          });
        }
        var caminhos = lista.map(function (c) { return c.foto_path; }).filter(Boolean);
        return (EL.fotos ? EL.fotos.assinarFotosPerfil(caminhos) : Promise.resolve({})).then(function (mapaFotos) {
          pintar(lista, mapaFotos, true, ehAdmin, aprovadosSet);
        });
      }).catch(function (err) {
        console.error('comentarios carregar:', err);
      });
    }

    function pintar(lista, mapaFotos, podeComentar, ehAdmin, aprovadosSet) {
      var section = document.createElement('section');
      section.className = 'bg-light-surface-container-lowest rounded-lg p-gutter-lg border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md';

      var h2 = document.createElement('h2');
      h2.className = 'font-headline text-headline-md text-light-primary';
      h2.textContent = TXT_TITULO;
      section.appendChild(h2);

      if (estado.msg) {
        var pMsg = document.createElement('p');
        pMsg.setAttribute('role', 'status');
        pMsg.className = 'p-gutter-sm rounded-md bg-light-surface-container-low border border-light-outline-variant text-success font-body text-body-sm';
        pMsg.textContent = estado.msg;
        section.appendChild(pMsg);
      }
      if (estado.erro) {
        var pErr = document.createElement('p');
        pErr.setAttribute('role', 'alert');
        pErr.className = 'p-gutter-sm rounded-md bg-light-error-container text-light-on-error-container font-body text-body-sm';
        pErr.textContent = estado.erro;
        section.appendChild(pErr);
      }

      if (!podeComentar) {
        var wrapEntrar = document.createElement('div');
        wrapEntrar.className = 'flex flex-wrap items-center gap-gutter-sm';
        var pEnt = document.createElement('p');
        pEnt.className = 'font-body text-body-md text-light-on-surface-variant';
        pEnt.textContent = TXT_ENTRAR;
        wrapEntrar.appendChild(pEnt);
        var aEnt = document.createElement('a');
        aEnt.href = '/entrar.html?volta=' + encodeURIComponent(window.location.pathname + window.location.search);
        aEnt.className = 'inline-flex items-center justify-center min-h-[44px] px-gutter-lg rounded-full bg-light-primary text-light-on-primary font-label text-label-md';
        aEnt.textContent = 'Entrar';
        wrapEntrar.appendChild(aEnt);
        section.appendChild(wrapEntrar);
      } else {
        if (lista.length === 0) {
          var pVz = document.createElement('p');
          pVz.className = 'font-body text-body-md text-light-on-surface-variant';
          pVz.textContent = TXT_VAZIO;
          section.appendChild(pVz);
        } else {
          var ul = document.createElement('ul');
          ul.className = 'flex flex-col gap-gutter-sm';
          lista.forEach(function (c) {
            var li = document.createElement('li');
            li.className = 'flex items-start gap-gutter-sm p-gutter-md rounded-md bg-light-surface-container-low border border-light-outline-variant';
            if (EL.fotos) {
              li.appendChild(EL.fotos.renderizarAvatar(c.nome, mapaFotos[c.foto_path] || '', 'pequeno'));
            }
            var body = document.createElement('div');
            body.className = 'flex flex-col gap-1 flex-1 min-w-0';
            var head = document.createElement('div');
            head.className = 'flex flex-wrap items-center gap-gutter-xs';
            var nm = document.createElement('span');
            nm.className = 'font-label text-label-md text-light-on-surface inline-flex items-center gap-1';
            nm.textContent = c.nome || '';
            if (c.eterno_leitor && EL.selo) nm.appendChild(EL.selo.criarMarca());
            head.appendChild(nm);
            if (c.status === 'pendente' || c.status === 'recusado') {
              var badge = document.createElement('span');
              badge.className = 'px-2 py-0.5 rounded-full bg-light-surface-container-highest text-light-on-surface-variant font-label text-label-sm';
              badge.textContent = c.status === 'pendente' ? TXT_PENDENTE : TXT_RECUSADO;
              head.appendChild(badge);
            }
            body.appendChild(head);

            var txt = document.createElement('p');
            txt.className = 'font-body text-body-md text-light-on-surface whitespace-pre-wrap';
            txt.textContent = c.texto || '';
            body.appendChild(txt);

            if (c.meu) {
              var ac = document.createElement('div');
              ac.className = 'flex flex-wrap items-center gap-gutter-xs pt-1';
              if (estado.confirmarId === c.id) {
                var pConf = document.createElement('span');
                pConf.className = 'font-body text-body-sm text-light-on-surface-variant';
                pConf.textContent = TXT_CONFIRMAR_APAGAR;
                ac.appendChild(pConf);
                var bSim = document.createElement('button');
                bSim.type = 'button';
                bSim.className = 'min-h-[36px] px-gutter-md rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm';
                bSim.textContent = 'Apagar';
                bSim.addEventListener('click', function () {
                  EL.supabase.from('comentarios_posts').delete().eq('id', c.id).then(function (r) {
                    if (r.error) console.error('apagar comentario:', r.error);
                    estado.confirmarId = null;
                    carregar();
                  });
                });
                var bNao = document.createElement('button');
                bNao.type = 'button';
                bNao.className = 'min-h-[36px] px-gutter-md rounded-full bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-label-sm';
                bNao.textContent = 'Cancelar';
                bNao.addEventListener('click', function () {
                  estado.confirmarId = null;
                  pintar(lista, mapaFotos, true, ehAdmin, aprovadosSet);
                });
                ac.appendChild(bSim);
                ac.appendChild(bNao);
              } else {
                var bDel = document.createElement('button');
                bDel.type = 'button';
                bDel.className = 'font-label text-label-sm text-light-error underline underline-offset-4';
                bDel.textContent = 'Apagar';
                bDel.addEventListener('click', function () {
                  estado.confirmarId = c.id;
                  pintar(lista, mapaFotos, true, ehAdmin, aprovadosSet);
                });
                ac.appendChild(bDel);
              }
              body.appendChild(ac);
            }
            if (ehAdmin && aprovadosSet && aprovadosSet[c.id]) {
              var bOc = document.createElement('button');
              bOc.type = 'button';
              bOc.className = 'self-start mt-1 font-label text-label-sm text-light-error underline underline-offset-4';
              bOc.textContent = 'Ocultar';
              bOc.addEventListener('click', function () {
                bOc.disabled = true;
                EL.supabase.rpc('moderar_comentario', {
                  p_tipo: 'blog',
                  p_status: 'oculto',
                  p_comentario_id: c.id
                }).then(function (r) {
                  if (r.error) {
                    console.error('ocultar comentario:', r.error);
                    estado.erro = TXT_FALHA;
                  }
                  carregar();
                });
              });
              body.appendChild(bOc);
            }
            li.appendChild(body);
            ul.appendChild(li);
          });
          section.appendChild(ul);
        }

        // Formulário
        var form = document.createElement('div');
        form.className = 'flex flex-col gap-gutter-sm border-t border-light-outline-variant pt-gutter-md';
        var ta = document.createElement('textarea');
        ta.rows = 3;
        ta.maxLength = 500;
        ta.placeholder = TXT_PLACEHOLDER;
        ta.value = estado.texto;
        ta.className = 'p-gutter-md rounded-md border border-light-outline bg-light-surface-container-lowest font-body text-body-md';
        ta.addEventListener('input', function () { estado.texto = ta.value; });
        form.appendChild(ta);

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.disabled = estado.ocupado;
        btn.className = 'self-start min-h-[48px] px-gutter-xl rounded-full bg-light-primary text-light-on-primary font-label text-label-lg disabled:opacity-60';
        btn.textContent = TXT_BOTAO;
        btn.addEventListener('click', function () {
          var limpo = estado.texto.trim();
          if (!limpo) return;
          estado.ocupado = true;
          estado.msg = '';
          estado.erro = '';
          EL.supabase.from('comentarios_posts').insert({ post_id: postId, texto: limpo }).then(function (r) {
            estado.ocupado = false;
            if (r.error) {
              console.error('comentarios inserir:', r.error);
              estado.erro = TXT_FALHA;
            } else {
              estado.texto = '';
              estado.msg = TXT_ENVIADO;
            }
            carregar();
          }).catch(function (err) {
            estado.ocupado = false;
            console.error('comentarios inserir catch:', err);
            estado.erro = TXT_FALHA;
            carregar();
          });
        });
        form.appendChild(btn);
        section.appendChild(form);
      }

      container.innerHTML = '';
      container.appendChild(section);
    }

    carregar();
  }

  function inicializarDaUrl() {
    var root = document.getElementById('el-comentarios');
    if (!root || !EL.supabase) return;
    var params = new URLSearchParams(window.location.search);
    var slug = (params.get('p') || '').trim();
    if (!slug) return;
    Promise.all([EL.modulos.carregar(), EL.sessao.inicializar()]).then(function () {
      return EL.supabase.from('posts').select('id').eq('slug', slug).maybeSingle();
    }).then(function (res) {
      if (!res.error && res.data && res.data.id) {
        montar(root, res.data.id);
      }
    }).catch(function () {});
  }

  document.addEventListener('DOMContentLoaded', function () {
    setTimeout(inicializarDaUrl, 300);
  });

  EL.comentarios = { montar: montar };
})();
