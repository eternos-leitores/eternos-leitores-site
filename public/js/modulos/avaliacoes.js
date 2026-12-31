(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  // Textos aprovados pelo Cleison (Parte 1B — revisão 32)
  var TXT_TITULO = 'O que os leitores acharam';
  var TXT_CHAMADA = 'Você terminou este livro! Que nota você dá?';
  var TXT_PLACEHOLDER = 'Conte em poucas palavras o que achou (opcional)';
  var TXT_BOTAO = 'Enviar avaliação';
  var TXT_ENVIADA_SEM = 'Avaliação enviada! Que bom saber o que você achou.';
  var TXT_ENVIADA_COM = 'Avaliação enviada! Sua nota já conta, e o comentário aparece assim que for aprovado.';
  var TXT_MUDAR = 'Mudar minha avaliação';
  var TXT_APAGAR = 'Apagar minha avaliação';
  var TXT_MENOS_3 = 'Ainda sem avaliações. Termine a leitura e seja a primeira pessoa a avaliar!';
  var TXT_CONCLUIR = 'Marque Concluí para avaliar este livro.';
  var TXT_ENTRAR = 'Entre para ler e deixar comentários.';
  var TXT_PENDENTE = 'Aguardando aprovação';
  var TXT_RECUSADO = 'Não publicado';
  var TXT_FALHA = 'Não deu para salvar agora. Tente de novo em instantes.';

  function rotuloDarEstrela(n) {
    return n === 1 ? 'Dar 1 estrela' : ('Dar ' + n + ' estrelas');
  }

  function formatarMedia(valor) {
    return String(Number(valor).toFixed(1)).replace('.', ',');
  }

  function criarEstrelasLeitura(nota, label) {
    var span = document.createElement('span');
    span.setAttribute('aria-label', label || ('Nota ' + formatarMedia(nota) + ' de 5'));
    span.className = 'inline-flex items-center gap-0.5 text-gold-accent';
    for (var i = 1; i <= 5; i++) {
      var st = document.createElement('span');
      st.setAttribute('aria-hidden', 'true');
      st.textContent = i <= Math.round(nota) ? '★' : '☆';
      st.className = 'text-[18px] leading-none';
      span.appendChild(st);
    }
    return span;
  }

  function montar(container, livroId) {
    if (!container || !livroId || !EL.supabase) return;
    var estado = {
      estrelas: 0,
      comentario: '',
      editando: false,
      msg: '',
      erro: '',
      ocupado: false
    };

    function carregar() {
      var logado = Boolean(EL.sessao && EL.sessao.estado && EL.sessao.estado.logado);
      var boasVindasOk = Boolean(logado && EL.sessao.estado.membro && EL.sessao.estado.membro.boas_vindas_em);
      var ehAdmin = Boolean(EL.sessao && EL.sessao.ehAdmin && EL.sessao.ehAdmin());
      var uid = (logado && EL.sessao.estado.usuario) ? EL.sessao.estado.usuario.id : null;

      var promessas = [
        EL.supabase.rpc('media_do_livro', { p_livro: livroId }),
        boasVindasOk ? EL.supabase.rpc('avaliacoes_do_livro', { p_livro: livroId }) : Promise.resolve({ data: [] }),
        boasVindasOk
          ? EL.supabase.from('leituras').select('situacao').eq('livro_id', livroId).eq('membro_id', uid).maybeSingle()
          : Promise.resolve({ data: null }),
        boasVindasOk
          ? EL.supabase.from('avaliacoes').select('estrelas, comentario, status_comentario').eq('livro_id', livroId).eq('membro_id', uid).maybeSingle()
          : Promise.resolve({ data: null }),
        ehAdmin
          ? EL.supabase.rpc('comentarios_moderacao', { p_status: 'aprovado' })
          : Promise.resolve({ data: [] }),
        boasVindasOk ? EL.supabase.rpc('tem_acesso_extras') : Promise.resolve({ data: false }),
        (EL.selo && EL.selo.carregarVagasPublicas) ? EL.selo.carregarVagasPublicas() : Promise.resolve(null)
      ];

      Promise.all(promessas).then(function (res) {
        var mediaRow = (!res[0].error && Array.isArray(res[0].data) && res[0].data[0]) ? res[0].data[0] : null;
        var lista = (!res[1].error && Array.isArray(res[1].data)) ? res[1].data : [];
        var leituraRow = (!res[2].error && res[2].data) ? res[2].data : null;
        var minhaAv = (!res[3].error && res[3].data) ? res[3].data : null;
        var aprovadosMod = (!res[4].error && Array.isArray(res[4].data))
          ? res[4].data.filter(function (m) { return m.tipo === 'avaliacao' && Number(m.livro_id) === Number(livroId); })
          : [];
        var temSeloOuAdmin = Boolean((res[5] && !res[5].error && res[5].data === true) || ehAdmin);
        var linkAssinatura = (res[6] && res[6].link) ? String(res[6].link).trim() : '';
        var concluiu = Boolean(leituraRow && leituraRow.situacao === 'concluido');

        var caminhosFotos = lista.map(function (it) { return it.foto_path; }).filter(Boolean);
        return (EL.fotos ? EL.fotos.assinarFotosPerfil(caminhosFotos) : Promise.resolve({})).then(function (mapaFotos) {
          pintar(mediaRow, lista, mapaFotos, logado, boasVindasOk, concluiu, minhaAv, ehAdmin, aprovadosMod, temSeloOuAdmin, linkAssinatura);
        });
      }).catch(function (err) {
        console.error('avaliacoes carregar:', err);
      });
    }

    function pintar(mediaRow, lista, mapaFotos, logado, boasVindasOk, concluiu, minhaAv, ehAdmin, aprovadosMod, temSeloOuAdmin, linkAssinatura) {
      var section = document.createElement('section');
      section.className = 'bg-light-surface-container-lowest rounded-lg p-gutter-lg border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md';

      var h2 = document.createElement('h2');
      h2.className = 'font-headline text-headline-md text-light-primary';
      h2.textContent = TXT_TITULO;
      section.appendChild(h2);

      // Média pública (desde a primeira avaliação, revisão 37)
      if (mediaRow && mediaRow.total >= 1) {
        var mediaDiv = document.createElement('div');
        mediaDiv.className = 'flex flex-wrap items-center gap-gutter-sm';
        var mediaFormatada = formatarMedia(mediaRow.media).replace(/,0$/, '');
        mediaDiv.appendChild(criarEstrelasLeitura(Number(mediaRow.media), 'Nota ' + mediaFormatada + ' de 5'));
        var mediaTxt = document.createElement('span');
        mediaTxt.className = 'font-body text-body-md text-light-on-surface tabular-nums';
        mediaTxt.textContent = mediaFormatada + ' de 5 · ' + (mediaRow.total === 1 ? '1 avaliação' : (mediaRow.total + ' avaliações'));
        mediaDiv.appendChild(mediaTxt);
        section.appendChild(mediaDiv);
      } else {
        var pSem = document.createElement('p');
        pSem.className = 'font-body text-body-md text-light-on-surface-variant';
        pSem.textContent = TXT_MENOS_3;
        section.appendChild(pSem);
      }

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

      if (!logado || !boasVindasOk) {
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
        // Área do membro logado
        if (concluiu && !temSeloOuAdmin && !minhaAv) {
          var boxSemSelo = document.createElement('div');
          boxSemSelo.className = 'p-gutter-md rounded-md bg-light-surface-container-low border border-light-outline-variant flex flex-col items-start gap-gutter-sm';
          var pSemSelo = document.createElement('p');
          pSemSelo.className = 'font-body text-body-md text-light-on-surface';
          pSemSelo.textContent = 'Avaliar e comentar os livros é para quem é Eterno Leitor. Assine e conte o que achou!';
          boxSemSelo.appendChild(pSemSelo);
          if (linkAssinatura) {
            var aAssinar = document.createElement('a');
            aAssinar.href = linkAssinatura;
            aAssinar.target = '_blank';
            aAssinar.rel = 'noopener';
            aAssinar.className = 'inline-flex items-center justify-center min-h-[44px] px-gutter-lg rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors';
            aAssinar.textContent = 'Quero ser Eterno Leitor';
            boxSemSelo.appendChild(aAssinar);
          }
          section.appendChild(boxSemSelo);
        } else if (concluiu && temSeloOuAdmin && (!minhaAv || estado.editando)) {
          if (estado.estrelas === 0 && minhaAv) {
            estado.estrelas = minhaAv.estrelas;
            estado.comentario = minhaAv.comentario || '';
          }
          var form = document.createElement('div');
          form.className = 'p-gutter-md rounded-md bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-sm';

          var pCh = document.createElement('p');
          pCh.className = 'font-label text-label-md text-light-primary';
          pCh.textContent = TXT_CHAMADA;
          form.appendChild(pCh);

          var starsRow = document.createElement('div');
          starsRow.className = 'flex items-center gap-1';
          for (var s = 1; s <= 5; s++) {
            (function (nota) {
              var b = document.createElement('button');
              b.type = 'button';
              b.setAttribute('aria-pressed', estado.estrelas === nota ? 'true' : 'false');
              b.setAttribute('aria-label', rotuloDarEstrela(nota));
              b.textContent = nota <= estado.estrelas ? '★' : '☆';
              b.className = 'min-w-[44px] min-h-[44px] text-[28px] leading-none rounded-full text-gold-accent hover:bg-light-surface-container';
              b.addEventListener('click', function () {
                estado.estrelas = nota;
                pintar(mediaRow, lista, mapaFotos, logado, boasVindasOk, concluiu, minhaAv);
              });
              starsRow.appendChild(b);
            })(s);
          }
          form.appendChild(starsRow);

          var ta = document.createElement('textarea');
          ta.rows = 3;
          ta.maxLength = 280;
          ta.placeholder = TXT_PLACEHOLDER;
          ta.value = estado.comentario;
          ta.className = 'p-gutter-md rounded-md border border-light-outline bg-light-surface-container-lowest font-body text-body-md';
          ta.addEventListener('input', function () { estado.comentario = ta.value; });
          form.appendChild(ta);

          var btnRow = document.createElement('div');
          btnRow.className = 'flex flex-wrap gap-gutter-sm';
          var btnEnv = document.createElement('button');
          btnEnv.type = 'button';
          btnEnv.disabled = estado.ocupado || estado.estrelas < 1;
          btnEnv.className = 'min-h-[48px] px-gutter-xl rounded-full bg-light-primary text-light-on-primary font-label text-label-lg disabled:opacity-50';
          btnEnv.textContent = TXT_BOTAO;
          btnEnv.addEventListener('click', function () {
            if (estado.estrelas < 1) return;
            estado.ocupado = true;
            estado.msg = '';
            estado.erro = '';
            var comentLimpo = estado.comentario.trim() || null;
            EL.supabase.rpc('avaliar_livro', {
              p_livro: livroId,
              p_estrelas: estado.estrelas,
              p_comentario: comentLimpo
            }).then(function (r) {
              estado.ocupado = false;
              if (r.error) {
                console.error('avaliar_livro:', r.error);
                estado.erro = TXT_FALHA;
              } else {
                estado.editando = false;
                estado.msg = comentLimpo ? TXT_ENVIADA_COM : TXT_ENVIADA_SEM;
              }
              carregar();
            }).catch(function (err) {
              estado.ocupado = false;
              console.error('avaliar_livro catch:', err);
              estado.erro = TXT_FALHA;
              carregar();
            });
          });
          btnRow.appendChild(btnEnv);
          form.appendChild(btnRow);
          section.appendChild(form);
        } else if (concluiu && minhaAv) {
          var boxMinha = document.createElement('div');
          boxMinha.className = 'p-gutter-md rounded-md bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-xs';
          boxMinha.appendChild(criarEstrelasLeitura(minhaAv.estrelas));
          if (minhaAv.comentario) {
            var pMc = document.createElement('p');
            pMc.className = 'font-body text-body-md text-light-on-surface whitespace-pre-wrap';
            pMc.textContent = minhaAv.comentario;
            boxMinha.appendChild(pMc);
            if (minhaAv.status_comentario === 'pendente' || minhaAv.status_comentario === 'recusado') {
              var badge = document.createElement('span');
              badge.className = 'self-start px-2 py-0.5 rounded-full bg-light-surface-container-highest text-light-on-surface-variant font-label text-label-sm';
              badge.textContent = minhaAv.status_comentario === 'pendente' ? TXT_PENDENTE : TXT_RECUSADO;
              boxMinha.appendChild(badge);
            }
          }
          var acoesM = document.createElement('div');
          acoesM.className = 'flex flex-wrap gap-gutter-sm pt-1';
          var bMudar = document.createElement('button');
          bMudar.type = 'button';
          bMudar.className = 'min-h-[40px] px-gutter-md rounded-full bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-label-md';
          bMudar.textContent = TXT_MUDAR;
          bMudar.addEventListener('click', function () {
            estado.editando = true;
            estado.estrelas = minhaAv.estrelas;
            estado.comentario = minhaAv.comentario || '';
            estado.msg = '';
            estado.erro = '';
            pintar(mediaRow, lista, mapaFotos, logado, boasVindasOk, concluiu, minhaAv, ehAdmin, aprovadosMod, temSeloOuAdmin, linkAssinatura);
          });
          var bApagar = document.createElement('button');
          bApagar.type = 'button';
          bApagar.className = 'min-h-[40px] px-gutter-md rounded-full bg-light-error-container text-light-on-error-container font-label text-label-md';
          bApagar.textContent = TXT_APAGAR;
          bApagar.addEventListener('click', function () {
            EL.supabase.rpc('apagar_minha_avaliacao', { p_livro: livroId }).then(function (r) {
              if (r.error) console.error('apagar_minha_avaliacao:', r.error);
              estado.estrelas = 0;
              estado.comentario = '';
              estado.editando = false;
              estado.msg = '';
              carregar();
            });
          });
          if (temSeloOuAdmin) acoesM.appendChild(bMudar);
          acoesM.appendChild(bApagar);
          boxMinha.appendChild(acoesM);
          section.appendChild(boxMinha);
        } else {
          var pCon = document.createElement('p');
          pCon.className = 'font-body text-body-md text-light-on-surface-variant';
          pCon.textContent = TXT_CONCLUIR;
          section.appendChild(pCon);
        }

        // Comentários aprovados (e os próprios)
        var outros = lista.filter(function (it) { return !it.minha; });
        if (outros.length > 0) {
          var ul = document.createElement('ul');
          ul.className = 'flex flex-col gap-gutter-sm border-t border-light-outline-variant pt-gutter-md';
          outros.forEach(function (it) {
            var li = document.createElement('li');
            li.className = 'flex items-start gap-gutter-sm';
            if (EL.fotos) {
              li.appendChild(EL.fotos.renderizarAvatar(it.nome, mapaFotos[it.foto_path] || '', 'pequeno'));
            }
            var body = document.createElement('div');
            body.className = 'flex flex-col gap-0.5 min-w-0';
            var head = document.createElement('div');
            head.className = 'flex flex-wrap items-center gap-gutter-xs';
            var nm = document.createElement('span');
            nm.className = 'font-label text-label-md text-light-on-surface inline-flex items-center gap-1';
            nm.textContent = it.nome || '';
            if (it.eterno_leitor && EL.selo) nm.appendChild(EL.selo.criarMarca());
            head.appendChild(nm);
            head.appendChild(criarEstrelasLeitura(it.estrelas));
            body.appendChild(head);
            var txt = document.createElement('p');
            txt.className = 'font-body text-body-md text-light-on-surface whitespace-pre-wrap';
            txt.textContent = it.comentario || '';
            body.appendChild(txt);
            if (ehAdmin && Array.isArray(aprovadosMod)) {
              var matchMod = aprovadosMod.find(function (m) {
                return m.texto === it.comentario && m.enviado_em === it.atualizado_em;
              }) || aprovadosMod.find(function (m) {
                return m.texto === it.comentario;
              });
              if (matchMod) {
                var btnOcultar = document.createElement('button');
                btnOcultar.type = 'button';
                btnOcultar.className = 'self-start mt-1 font-label text-label-sm text-light-error underline underline-offset-4';
                btnOcultar.textContent = 'Ocultar';
                btnOcultar.addEventListener('click', function () {
                  btnOcultar.disabled = true;
                  EL.supabase.rpc('moderar_comentario', {
                    p_tipo: 'avaliacao',
                    p_status: 'oculto',
                    p_livro_id: matchMod.livro_id,
                    p_membro_id: matchMod.membro_id
                  }).then(function (r) {
                    if (r.error) {
                      console.error('ocultar avaliacao:', r.error);
                      estado.erro = TXT_FALHA;
                    }
                    carregar();
                  });
                });
                body.appendChild(btnOcultar);
              }
            }
            li.appendChild(body);
            ul.appendChild(li);
          });
          section.appendChild(ul);
        }
      }

      container.innerHTML = '';
      container.appendChild(section);
    }

    carregar();
  }

  function inicializarDaUrl() {
    var root = document.getElementById('el-avaliacoes');
    if (!root || !EL.supabase) return;
    var params = new URLSearchParams(window.location.search);
    var slug = (params.get('l') || '').trim();
    if (!slug) return;
    Promise.all([EL.modulos.carregar(), EL.sessao.inicializar()]).then(function () {
      return EL.supabase.from('livros').select('id').eq('slug', slug).maybeSingle();
    }).then(function (res) {
      if (!res.error && res.data && res.data.id) {
        montar(root, res.data.id);
      }
    }).catch(function () {});
  }

  document.addEventListener('DOMContentLoaded', function () {
    setTimeout(inicializarDaUrl, 300);
  });

  EL.avaliacoes = { montar: montar };
})();
