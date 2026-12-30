(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  // Textos aprovados pelo Cleison (Parte 1B — revisão 37)
  var TXT_TITULO = 'Comentários para aprovar';
  var TXT_VAZIA = 'Nenhum comentário esperando aprovação.';
  var TXT_FALHA = 'Não deu para salvar agora. Tente de novo em instantes.';

  function criarEstrelas(n) {
    var span = document.createElement('span');
    span.className = 'inline-flex items-center gap-0.5 text-gold-accent text-[16px] leading-none';
    span.setAttribute('aria-label', 'Nota ' + n + ' de 5');
    for (var i = 1; i <= 5; i++) {
      var s = document.createElement('span');
      s.setAttribute('aria-hidden', 'true');
      s.textContent = i <= n ? '★' : '☆';
      span.appendChild(s);
    }
    return span;
  }

  function iniciar(root) {
    if (!root || !EL.supabase) return;
    var erroMsg = '';

    function carregar() {
      EL.supabase.rpc('comentarios_moderacao')
        .then(function (res) {
          if (res.error) {
            console.error('comentarios_moderacao:', res.error);
            erroMsg = TXT_FALHA;
            pintar([]);
            return;
          }
          var itens = Array.isArray(res.data) ? res.data : [];
          // Se for avaliação e a RPC não trouxer estrelas, busca só as notas das chaves pendentes.
          var avaliacoesSemNota = itens.filter(function (it) {
            return it.tipo === 'avaliacao' && it.estrelas === undefined && it.livro_id && it.membro_id;
          });
          if (avaliacoesSemNota.length === 0) {
            pintar(itens);
            return;
          }
          return Promise.all(avaliacoesSemNota.map(function (it) {
            return EL.supabase
              .from('avaliacoes')
              .select('estrelas')
              .eq('livro_id', it.livro_id)
              .eq('membro_id', it.membro_id)
              .maybeSingle()
              .then(function (r) {
                if (!r.error && r.data && r.data.estrelas) it.estrelas = r.data.estrelas;
              })
              .catch(function () {});
          })).then(function () {
            pintar(itens);
          });
        })
        .catch(function (err) {
          console.error('comentarios_moderacao catch:', err);
          erroMsg = TXT_FALHA;
          pintar([]);
        });
    }

    function pintar(itens) {
      var sec = document.createElement('section');
      sec.className = 'bg-light-surface-container-lowest rounded-lg p-gutter-lg border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md';

      var h1 = document.createElement('h1');
      h1.className = 'font-headline text-headline-lg-mobile lg:text-headline-lg text-light-primary';
      h1.textContent = TXT_TITULO;
      sec.appendChild(h1);

      if (erroMsg) {
        var pErr = document.createElement('p');
        pErr.setAttribute('role', 'alert');
        pErr.className = 'p-gutter-sm rounded-md bg-light-error-container text-light-on-error-container font-body text-body-sm';
        pErr.textContent = erroMsg;
        sec.appendChild(pErr);
      }

      if (itens.length === 0) {
        var pVz = document.createElement('p');
        pVz.className = 'font-body text-body-md text-light-on-surface-variant';
        pVz.textContent = TXT_VAZIA;
        sec.appendChild(pVz);
      } else {
        var ul = document.createElement('ul');
        ul.className = 'flex flex-col gap-gutter-sm';

        itens.forEach(function (it) {
          var li = document.createElement('li');
          li.className = 'p-gutter-md rounded-md bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-xs';

          var head = document.createElement('div');
          head.className = 'flex flex-wrap items-center gap-gutter-xs font-body text-body-sm text-light-on-surface-variant';
          var metaTxt = document.createElement('span');
          metaTxt.textContent = [it.onde, it.nome, it.email].filter(Boolean).join(' · ');
          head.appendChild(metaTxt);
          if (it.tipo === 'avaliacao' && it.estrelas) {
            head.appendChild(criarEstrelas(Number(it.estrelas)));
          }
          li.appendChild(head);

          var pTxt = document.createElement('p');
          pTxt.className = 'font-body text-body-md text-light-on-surface whitespace-pre-wrap';
          pTxt.textContent = it.texto || '';
          li.appendChild(pTxt);

          var acoes = document.createElement('div');
          acoes.className = 'flex flex-wrap items-center gap-gutter-sm pt-1';

          function criarBotao(rotulo, status, cls) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'min-h-[40px] px-gutter-md rounded-full font-label text-label-md ' + cls;
            b.textContent = rotulo;
            b.addEventListener('click', function () {
              b.disabled = true;
              erroMsg = '';
              var args = { p_tipo: it.tipo, p_status: status };
              if (it.tipo === 'blog') {
                args.p_comentario_id = it.comentario_id;
              } else {
                args.p_livro_id = it.livro_id;
                args.p_membro_id = it.membro_id;
              }
              EL.supabase.rpc('moderar_comentario', args)
                .then(function (r) {
                  if (r.error) {
                    console.error('moderar_comentario:', r.error);
                    erroMsg = TXT_FALHA;
                    b.disabled = false;
                    carregar();
                    return;
                  }
                  if (EL.layout && EL.layout.atualizarBadgeComentarios) {
                    EL.layout.atualizarBadgeComentarios();
                  }
                  carregar();
                })
                .catch(function (err) {
                  console.error('moderar_comentario catch:', err);
                  erroMsg = TXT_FALHA;
                  b.disabled = false;
                  carregar();
                });
            });
            return b;
          }

          acoes.appendChild(criarBotao('Aprovar', 'aprovado', 'bg-light-primary text-light-on-primary'));
          acoes.appendChild(criarBotao('Recusar', 'recusado', 'bg-light-error-container text-light-on-error-container'));
          li.appendChild(acoes);
          ul.appendChild(li);
        });
        sec.appendChild(ul);
      }

      root.innerHTML = '';
      root.appendChild(sec);
    }

    carregar();
  }

  document.addEventListener('DOMContentLoaded', function () {
    var root = document.getElementById('el-admin-comentarios-root');
    if (!root) return;
    EL.admin.exigirAdmin().then(function (st) {
      if (st.redirecionado) return;
      if (!st.permitido) {
        root.innerHTML =
          '<section class="bg-light-surface-container-lowest rounded-xl p-gutter-xl border border-light-outline-variant shadow-sm max-w-lg mx-auto flex flex-col items-start gap-gutter-md">' +
            '<h1 class="font-headline text-headline-md text-light-primary">Esta área é da administração do clube</h1>' +
            '<a href="/index.html" class="inline-flex items-center justify-center min-h-[48px] px-gutter-lg rounded-full bg-light-primary text-light-on-primary font-label text-label-lg">Voltar ao início</a>' +
          '</section>';
        return;
      }
      iniciar(root);
    }).catch(function () {});
  });
})();
