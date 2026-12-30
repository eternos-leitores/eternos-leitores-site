(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  // Textos aprovados pelo Cleison (Parte 1B — revisão 39)
  var TXT_SALVO = 'Alterações salvas!';
  var TXT_FALHA = 'Não deu para salvar agora. Tente de novo em instantes.';
  var TXT_AJUDA_FOTOS = 'Coloque até 4 fotos na ordem em que devem aparecer. A última fica na tela.';
  var TXT_LIMITE_FOTOS = 'O destaque aceita até 4 fotos.';

  function renderizarDestaque(root) {
    if (!root || !EL.supabase) return;
    var estado = {
      titulo: '',
      texto: '',
      fotos: [],
      fotosSalvas: [],
      foto_alt: '',
      salvando: false,
      enviando: false,
      msg: '',
      erro: ''
    };

    function pintar() {
      var card = document.createElement('article');
      card.className = 'bg-light-surface-container-lowest rounded-lg p-gutter-lg border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md';

      var h2 = document.createElement('h2');
      h2.className = 'font-headline text-headline-md text-light-primary';
      h2.textContent = 'Destaque da página inicial';
      card.appendChild(h2);

      if (estado.erro) {
        var pErr = document.createElement('p');
        pErr.setAttribute('role', 'alert');
        pErr.className = 'p-gutter-sm rounded-md bg-light-error-container text-light-on-error-container font-body text-body-sm';
        pErr.textContent = estado.erro;
        card.appendChild(pErr);
      }
      if (estado.msg) {
        var pMsg = document.createElement('p');
        pMsg.setAttribute('role', 'status');
        pMsg.className = 'p-gutter-sm rounded-md bg-light-surface-container-low border border-light-outline-variant text-success font-body text-body-sm';
        pMsg.textContent = estado.msg;
        card.appendChild(pMsg);
      }

      // Campo Fotos (até 4 fotos em sequência, revisão 39)
      var blocoFotos = document.createElement('div');
      blocoFotos.className = 'flex flex-col gap-gutter-sm';

      var lblFotos = document.createElement('span');
      lblFotos.className = 'font-label text-label-md text-light-on-surface';
      lblFotos.textContent = 'Fotos';
      blocoFotos.appendChild(lblFotos);

      var ajuda = document.createElement('p');
      ajuda.className = 'font-body text-body-sm text-light-on-surface-variant';
      ajuda.textContent = TXT_AJUDA_FOTOS;
      blocoFotos.appendChild(ajuda);

      if (estado.fotos.length > 0) {
        var ul = document.createElement('ul');
        ul.className = 'flex flex-col gap-gutter-sm';
        estado.fotos.forEach(function (path, idx) {
          var li = document.createElement('li');
          li.className = 'flex items-center gap-gutter-md p-gutter-sm rounded-md bg-light-surface-container-low border border-light-outline-variant';

          var img = document.createElement('img');
          img.src = EL.fotos ? EL.fotos.urlPublicaSite(path) : '';
          img.alt = '';
          img.className = 'w-16 h-16 rounded-sm object-cover border border-light-outline-variant shrink-0';
          li.appendChild(img);

          var acoes = document.createElement('div');
          acoes.className = 'flex flex-wrap items-center gap-gutter-xs';

          var bSubir = document.createElement('button');
          bSubir.type = 'button';
          bSubir.disabled = idx === 0;
          bSubir.className = 'min-h-[36px] px-gutter-md rounded-full bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-label-sm disabled:opacity-40';
          bSubir.textContent = 'Subir';
          bSubir.addEventListener('click', function () {
            if (idx === 0) return;
            var tmp = estado.fotos[idx - 1];
            estado.fotos[idx - 1] = estado.fotos[idx];
            estado.fotos[idx] = tmp;
            pintar();
          });
          acoes.appendChild(bSubir);

          var bDescer = document.createElement('button');
          bDescer.type = 'button';
          bDescer.disabled = idx === estado.fotos.length - 1;
          bDescer.className = 'min-h-[36px] px-gutter-md rounded-full bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-label-sm disabled:opacity-40';
          bDescer.textContent = 'Descer';
          bDescer.addEventListener('click', function () {
            if (idx >= estado.fotos.length - 1) return;
            var tmp = estado.fotos[idx + 1];
            estado.fotos[idx + 1] = estado.fotos[idx];
            estado.fotos[idx] = tmp;
            pintar();
          });
          acoes.appendChild(bDescer);

          var bRemover = document.createElement('button');
          bRemover.type = 'button';
          bRemover.className = 'min-h-[36px] px-gutter-md rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm';
          bRemover.textContent = 'Remover foto';
          bRemover.addEventListener('click', function () {
            estado.fotos.splice(idx, 1);
            pintar();
          });
          acoes.appendChild(bRemover);

          li.appendChild(acoes);
          ul.appendChild(li);
        });
        blocoFotos.appendChild(ul);
      }

      if (estado.fotos.length < 4) {
        var lblAdd = document.createElement('label');
        lblAdd.className = 'self-start inline-flex items-center justify-center min-h-[44px] px-gutter-md rounded-full bg-light-surface-container-low text-light-primary border border-light-outline-variant cursor-pointer font-label text-label-md';
        var spanAdd = document.createElement('span');
        spanAdd.textContent = 'Adicionar foto';
        lblAdd.appendChild(spanAdd);
        var input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/jpeg,image/png,image/webp';
        input.disabled = estado.enviando;
        input.className = 'sr-only';
        input.addEventListener('change', function (ev) {
          var arq = ev.target && ev.target.files ? ev.target.files[0] : null;
          if (!arq || !EL.fotos || estado.fotos.length >= 4) return;
          estado.erro = '';
          estado.msg = '';
          estado.enviando = true;
          var novoPath = 'destaque/' + EL.fotos.nomeAleatorioWebp();
          EL.fotos.reduzirLargura(arq, 1200, 0.82)
            .then(function (blob) {
              return EL.supabase.storage.from('site').upload(novoPath, blob, { contentType: 'image/webp', upsert: true });
            })
            .then(function (resUp) {
              if (resUp.error) throw resUp.error;
              estado.fotos.push(novoPath);
              estado.enviando = false;
              pintar();
            })
            .catch(function (err) {
              estado.enviando = false;
              console.error('destaque foto:', err);
              estado.erro = (err && err.message === EL.fotos.MSG_GRANDE_DEMAIS) ? EL.fotos.MSG_GRANDE_DEMAIS : TXT_FALHA;
              pintar();
            });
        });
        lblAdd.appendChild(input);
        blocoFotos.appendChild(lblAdd);
      } else {
        var pLim = document.createElement('p');
        pLim.className = 'font-body text-body-sm text-light-on-surface-variant';
        pLim.textContent = TXT_LIMITE_FOTOS;
        blocoFotos.appendChild(pLim);
      }

      card.appendChild(blocoFotos);

      // Título
      var lblTitulo = document.createElement('label');
      lblTitulo.className = 'flex flex-col gap-gutter-xs';
      var spT = document.createElement('span');
      spT.className = 'font-label text-label-md';
      spT.textContent = 'Título';
      lblTitulo.appendChild(spT);
      var inT = document.createElement('input');
      inT.type = 'text';
      inT.maxLength = 80;
      inT.value = estado.titulo;
      inT.className = 'min-h-[48px] px-gutter-md rounded-md border border-light-outline bg-light-surface-container-lowest';
      inT.addEventListener('input', function () { estado.titulo = inT.value; });
      lblTitulo.appendChild(inT);
      card.appendChild(lblTitulo);

      // Texto
      var lblTexto = document.createElement('label');
      lblTexto.className = 'flex flex-col gap-gutter-xs';
      var spTx = document.createElement('span');
      spTx.className = 'font-label text-label-md';
      spTx.textContent = 'Texto';
      lblTexto.appendChild(spTx);
      var ta = document.createElement('textarea');
      ta.rows = 3;
      ta.maxLength = 400;
      ta.value = estado.texto;
      ta.className = 'p-gutter-md rounded-md border border-light-outline bg-light-surface-container-lowest';
      ta.addEventListener('input', function () { estado.texto = ta.value; });
      lblTexto.appendChild(ta);
      card.appendChild(lblTexto);

      // Salvar alterações
      var divBtn = document.createElement('div');
      var bSalvar = document.createElement('button');
      bSalvar.type = 'button';
      bSalvar.disabled = estado.salvando || estado.enviando;
      bSalvar.className = 'inline-flex items-center justify-center min-h-[48px] px-gutter-xl rounded-full bg-light-primary text-light-on-primary font-label text-label-lg disabled:opacity-60';
      bSalvar.textContent = 'Salvar alterações';
      bSalvar.addEventListener('click', function () {
        estado.titulo = inT.value.trim();
        estado.texto = ta.value.trim();
        estado.salvando = true;
        estado.erro = '';
        estado.msg = '';
        var fotosParaSalvar = estado.fotos.slice(0, 4);
        var ultimaFoto = fotosParaSalvar.length > 0 ? fotosParaSalvar[fotosParaSalvar.length - 1] : null;
        var removidas = estado.fotosSalvas.filter(function (antiga) {
          return fotosParaSalvar.indexOf(antiga) === -1;
        });

        EL.supabase
          .from('destaque_inicio')
          .update({
            titulo: estado.titulo,
            texto: estado.texto,
            fotos: fotosParaSalvar,
            foto_path: ultimaFoto,
            foto_alt: estado.titulo || null
          })
          .eq('id', 1)
          .then(function (res) {
            estado.salvando = false;
            if (res.error) {
              console.error('destaque salvar:', res.error);
              estado.erro = TXT_FALHA;
            } else {
              estado.fotosSalvas = fotosParaSalvar.slice();
              if (removidas.length > 0) {
                EL.supabase.storage.from('site').remove(removidas).catch(function () {});
              }
              estado.msg = TXT_SALVO;
            }
            pintar();
          })
          .catch(function (err) {
            estado.salvando = false;
            console.error('destaque salvar catch:', err);
            estado.erro = TXT_FALHA;
            pintar();
          });
      });
      divBtn.appendChild(bSalvar);
      card.appendChild(divBtn);

      root.innerHTML = '';
      root.appendChild(card);
    }

    EL.supabase
      .from('destaque_inicio')
      .select('titulo, texto, foto_path, fotos, foto_alt')
      .eq('id', 1)
      .maybeSingle()
      .then(function (res) {
        if (!res.error && res.data) {
          estado.titulo = res.data.titulo || '';
          estado.texto = res.data.texto || '';
          estado.foto_alt = res.data.foto_alt || '';
          var listaFotos = Array.isArray(res.data.fotos) ? res.data.fotos.filter(Boolean) : [];
          if (listaFotos.length === 0 && res.data.foto_path) {
            listaFotos = [res.data.foto_path];
          }
          estado.fotos = listaFotos.slice(0, 4);
          estado.fotosSalvas = estado.fotos.slice();
        }
        pintar();
      })
      .catch(function (err) {
        console.error('destaque carregar:', err);
        pintar();
      });
  }

  function atualizarResumoComentarios(resumoRoot) {
    if (!resumoRoot || !EL.supabase) return;
    EL.supabase.rpc('comentarios_para_aprovar')
      .then(function (res) {
        if (res.error) {
          console.error('comentarios_para_aprovar:', res.error);
          return;
        }
        var qtd = typeof res.data === 'number' ? res.data : 0;
        if (qtd > 0) {
          resumoRoot.textContent = qtd === 1 ? '1 comentário para aprovar' : (qtd + ' comentários para aprovar');
          resumoRoot.hidden = false;
        } else {
          resumoRoot.hidden = true;
        }
      })
      .catch(function (err) {
        console.error('comentarios_para_aprovar catch:', err);
      });
  }

  document.addEventListener('DOMContentLoaded', function () {
    EL.admin.exigirAdmin().then(function (st) {
      if (!st || !st.permitido || !EL.supabase) return;
      atualizarResumoComentarios(document.getElementById('el-admin-resumo-comentarios'));
      renderizarDestaque(document.getElementById('el-admin-destaque'));
    }).catch(function () {});
  });
})();
