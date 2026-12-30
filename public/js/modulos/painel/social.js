(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  // Textos aprovados pelo Cleison (Parte 1B — revisão 40)
  var TXT_SALVO = 'Alterações salvas!';
  var TXT_FALHA = 'Não deu para salvar agora. Tente de novo em instantes.';
  var TXT_VIDEO_AJUDA = 'Dê vida ao destaque com um vídeo curtinho! Até 10 segundos e 1 MB, sem som.';
  var TXT_VIDEO_GRANDE = 'Esse vídeo é grande demais. Escolha um de até 10 segundos e 1 MB.';
  var LIMITE_VIDEO_BYTES = 1048576;
  var LIMITE_VIDEO_SEGUNDOS = 10.5;

  function nomeAleatorioMp4() {
    var parte = '';
    if (window.crypto && window.crypto.getRandomValues) {
      var arr = new Uint8Array(12);
      window.crypto.getRandomValues(arr);
      for (var i = 0; i < arr.length; i++) {
        parte += arr[i].toString(16).padStart(2, '0');
      }
    } else {
      parte = String(Date.now()) + '-' + String(Math.floor(Math.random() * 1e9));
    }
    return 'destaque/' + parte + '.mp4';
  }

  function erroValidacaoLocal(msg) {
    var err = new Error(msg);
    err.validacaoLocal = true;
    return err;
  }

  function validarVideoMp4(arquivo) {
    return new Promise(function (resolve, reject) {
      if (!arquivo) {
        reject(new Error(TXT_FALHA));
        return;
      }
      var nome = String(arquivo.name || '');
      var tipo = String(arquivo.type || '');
      var ehMp4 = (tipo === 'video/mp4') || /\.mp4$/i.test(nome);
      if (!ehMp4) {
        console.warn('destaque video recusado (tipo):', {
          motivo: 'tipo_invalido',
          size: arquivo.size,
          duration: null,
          type: tipo,
          name: nome
        });
        reject(new Error(TXT_FALHA));
        return;
      }
      // Tamanho exato em bytes (sem arredondar para KB/MB).
      if (arquivo.size > LIMITE_VIDEO_BYTES) {
        console.warn('destaque video recusado (tamanho):', {
          motivo: 'tamanho',
          size: arquivo.size,
          duration: null,
          type: tipo,
          name: nome
        });
        reject(erroValidacaoLocal(TXT_VIDEO_GRANDE));
        return;
      }
      var finalizado = false;
      var url = URL.createObjectURL(arquivo);
      var v = document.createElement('video');
      v.preload = 'metadata';

      var timer = setTimeout(function () {
        if (finalizado) return;
        finalizado = true;
        URL.revokeObjectURL(url);
        resolve(arquivo);
      }, 5000);

      v.onloadedmetadata = function () {
        if (finalizado) return;
        finalizado = true;
        clearTimeout(timer);
        var dur = Number(v.duration);
        URL.revokeObjectURL(url);
        // Se duração for NaN, Infinity ou <= 0, não recusa por duração: segue pelo tamanho.
        if (Number.isFinite(dur) && dur > LIMITE_VIDEO_SEGUNDOS) {
          console.warn('destaque video recusado (duracao):', {
            motivo: 'duracao',
            size: arquivo.size,
            duration: dur,
            type: tipo,
            name: nome
          });
          reject(erroValidacaoLocal(TXT_VIDEO_GRANDE));
          return;
        }
        resolve(arquivo);
      };
      v.onerror = function () {
        if (finalizado) return;
        finalizado = true;
        clearTimeout(timer);
        URL.revokeObjectURL(url);
        // Se não foi possível ler os metadados no navegador, segue pelo tamanho.
        resolve(arquivo);
      };
      v.src = url;
    });
  }

  function renderizarDestaque(root) {
    if (!root || !EL.supabase) return;
    var estado = {
      titulo: '',
      texto: '',
      foto_path: '',
      video_path: '',
      foto_alt: '',
      salvando: false,
      enviando: false,
      msg: '',
      erro: ''
    };

    function pintar() {
      var fotoUrl = estado.foto_path && EL.fotos ? EL.fotos.urlPublicaSite(estado.foto_path) : '';
      var videoUrl = estado.video_path && EL.fotos ? EL.fotos.urlPublicaSite(estado.video_path) : '';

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

      // Campo Foto (obrigatória quando houver vídeo)
      var blocoFoto = document.createElement('div');
      blocoFoto.className = 'flex flex-col gap-gutter-sm';
      var lblF = document.createElement('span');
      lblF.className = 'font-label text-label-md text-light-on-surface';
      lblF.textContent = 'Foto';
      blocoFoto.appendChild(lblF);

      var rowF = document.createElement('div');
      rowF.className = 'flex flex-col sm:flex-row gap-gutter-md items-start';
      if (fotoUrl) {
        var img = document.createElement('img');
        img.src = fotoUrl;
        img.alt = estado.foto_alt || estado.titulo;
        img.className = 'w-48 h-auto rounded-md border border-light-outline-variant shrink-0';
        rowF.appendChild(img);
      }
      var inFoto = document.createElement('input');
      inFoto.type = 'file';
      inFoto.id = 'destaque-foto';
      inFoto.accept = 'image/jpeg,image/png,image/webp';
      inFoto.className = 'sr-only';
      inFoto.addEventListener('change', function (ev) {
        var arq = ev.target && ev.target.files ? ev.target.files[0] : null;
        if (!arq || !EL.fotos || estado.enviando) return;
        estado.erro = '';
        estado.msg = '';
        estado.enviando = true;
        var antiga = estado.foto_path;
        var novoPath = '';
        EL.fotos.reduzirLarguraComMedidas(arq, 1200, 0.82)
          .then(function (resImg) {
            var base = EL.fotos.nomeAleatorioWebp().replace(/\.webp$/i, '');
            novoPath = 'destaque/' + base + '-' + resImg.width + 'x' + resImg.height + '.webp';
            return EL.supabase.storage.from('site').upload(novoPath, resImg.blob, { contentType: 'image/webp', upsert: true });
          })
          .then(function (resUp) {
            if (resUp.error) throw resUp.error;
            var payload = { foto_path: novoPath };
            if (estado.video_path) payload.video_path = estado.video_path;
            return EL.supabase.from('destaque_inicio').update(payload).eq('id', 1);
          })
          .then(function (resDb) {
            if (resDb.error) throw resDb.error;
            if (antiga && antiga !== novoPath) {
              EL.supabase.storage.from('site').remove([antiga]).catch(function () { });
            }
            estado.foto_path = novoPath;
            estado.enviando = false;
            estado.msg = TXT_SALVO;
            pintar();
          })
          .catch(function (err) {
            estado.enviando = false;
            console.error('destaque foto:', err);
            estado.erro = (err && err.message === EL.fotos.MSG_GRANDE_DEMAIS) ? EL.fotos.MSG_GRANDE_DEMAIS : TXT_FALHA;
            pintar();
          });
      });
      var lblFotoIn = document.createElement('label');
      lblFotoIn.setAttribute('for', 'destaque-foto');
      lblFotoIn.className = 'inline-flex items-center justify-center min-h-[44px] px-gutter-md rounded-full bg-light-surface-container-low text-light-primary border border-light-outline-variant cursor-pointer font-label text-label-md';
      lblFotoIn.textContent = 'Foto';
      rowF.appendChild(inFoto);
      rowF.appendChild(lblFotoIn);
      blocoFoto.appendChild(rowF);
      card.appendChild(blocoFoto);

      // Campo Vídeo curto (opcional, revisão 40)
      var blocoVideo = document.createElement('div');
      blocoVideo.className = 'flex flex-col gap-gutter-sm border-t border-light-outline-variant pt-gutter-md';
      var lblV = document.createElement('span');
      lblV.className = 'font-label text-label-md text-light-on-surface';
      lblV.textContent = 'Vídeo curto (opcional)';
      blocoVideo.appendChild(lblV);

      var pAjudaV = document.createElement('p');
      pAjudaV.className = 'font-body text-body-sm text-light-on-surface-variant';
      pAjudaV.textContent = TXT_VIDEO_AJUDA;
      blocoVideo.appendChild(pAjudaV);

      if (videoUrl) {
        var preview = document.createElement('video');
        preview.src = videoUrl;
        preview.muted = true;
        preview.controls = true;
        preview.playsInline = true;
        preview.className = 'w-full max-w-sm aspect-video object-contain rounded-md border border-light-outline-variant';
        preview.style.backgroundColor = '#4A0007';
        blocoVideo.appendChild(preview);
      }

      var rowV = document.createElement('div');
      rowV.className = 'flex flex-wrap items-center gap-gutter-sm';

      var inVideo = document.createElement('input');
      inVideo.type = 'file';
      inVideo.id = 'destaque-video';
      inVideo.accept = 'video/mp4,.mp4';
      inVideo.className = 'sr-only';
      inVideo.addEventListener('change', function (ev) {
        var arq = ev.target && ev.target.files ? ev.target.files[0] : null;
        if (!arq || estado.enviando) return;
        estado.erro = '';
        estado.msg = '';
        estado.enviando = true;
        var antigo = estado.video_path;
        var novoPath = nomeAleatorioMp4();
        validarVideoMp4(arq)
          .then(function (okFile) {
            return EL.supabase.storage.from('site').upload(novoPath, okFile, {
              contentType: 'video/mp4',
              cacheControl: '31536000',
              upsert: true
            });
          })
          .then(function (resUp) {
            if (resUp.error) throw resUp.error;
            if (!estado.foto_path) {
              return { error: null, pendenteFoto: true };
            }
            return EL.supabase.from('destaque_inicio').update({ video_path: novoPath }).eq('id', 1);
          })
          .then(function (resDb) {
            if (resDb && resDb.error) throw resDb.error;
            if (antigo && antigo !== novoPath) {
              EL.supabase.storage.from('site').remove([antigo]).catch(function () { });
            }
            estado.video_path = novoPath;
            estado.enviando = false;
            estado.msg = (resDb && resDb.pendenteFoto) ? '' : TXT_SALVO;
            pintar();
          })
          .catch(function (err) {
            estado.enviando = false;
            console.error('destaque video:', err);
            estado.erro = (err && err.validacaoLocal) ? TXT_VIDEO_GRANDE : TXT_FALHA;
            pintar();
          });
      });
      var lblVidIn = document.createElement('label');
      lblVidIn.setAttribute('for', 'destaque-video');
      lblVidIn.className = 'inline-flex items-center justify-center min-h-[44px] px-gutter-md rounded-full bg-light-surface-container-low text-light-primary border border-light-outline-variant cursor-pointer font-label text-label-md';
      lblVidIn.textContent = 'Vídeo curto (opcional)';
      rowV.appendChild(inVideo);
      rowV.appendChild(lblVidIn);

      if (estado.video_path) {
        var bRemV = document.createElement('button');
        bRemV.type = 'button';
        bRemV.disabled = estado.enviando;
        bRemV.className = 'min-h-[44px] px-gutter-md rounded-full bg-light-error-container text-light-on-error-container font-label text-label-md disabled:opacity-60';
        bRemV.textContent = 'Remover vídeo';
        bRemV.addEventListener('click', function () {
          var antigo = estado.video_path;
          estado.enviando = true;
          estado.erro = '';
          estado.msg = '';
          EL.supabase.from('destaque_inicio').update({ video_path: null }).eq('id', 1)
            .then(function (res) {
              if (res.error) throw res.error;
              if (antigo) {
                EL.supabase.storage.from('site').remove([antigo]).catch(function () { });
              }
              estado.video_path = '';
              estado.enviando = false;
              estado.msg = TXT_SALVO;
              pintar();
            })
            .catch(function (err) {
              estado.enviando = false;
              console.error('remover video:', err);
              estado.erro = TXT_FALHA;
              pintar();
            });
        });
        rowV.appendChild(bRemV);
      }

      blocoVideo.appendChild(rowV);
      card.appendChild(blocoVideo);

      // Título
      var lblTitulo = document.createElement('label');
      lblTitulo.className = 'flex flex-col gap-gutter-xs border-t border-light-outline-variant pt-gutter-md';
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

      // Salvar alterações (desabilitado se houver vídeo sem foto)
      var faltaFotoParaVideo = Boolean(estado.video_path && !estado.foto_path);
      var divBtn = document.createElement('div');
      var bSalvar = document.createElement('button');
      bSalvar.type = 'button';
      bSalvar.disabled = estado.salvando || estado.enviando || faltaFotoParaVideo;
      bSalvar.className = 'inline-flex items-center justify-center min-h-[48px] px-gutter-xl rounded-full bg-light-primary text-light-on-primary font-label text-label-lg disabled:opacity-60';
      bSalvar.textContent = 'Salvar alterações';
      bSalvar.addEventListener('click', function () {
        if (faltaFotoParaVideo) return;
        estado.titulo = inT.value.trim();
        estado.texto = ta.value.trim();
        estado.salvando = true;
        estado.erro = '';
        estado.msg = '';
        EL.supabase
          .from('destaque_inicio')
          .update({
            titulo: estado.titulo,
            texto: estado.texto,
            foto_alt: estado.titulo || null
          })
          .eq('id', 1)
          .then(function (res) {
            estado.salvando = false;
            if (res.error) {
              console.error('destaque salvar:', res.error);
              estado.erro = TXT_FALHA;
            } else {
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
      .select('titulo, texto, foto_path, video_path, foto_alt')
      .eq('id', 1)
      .maybeSingle()
      .then(function (res) {
        if (!res.error && res.data) {
          estado.titulo = res.data.titulo || '';
          estado.texto = res.data.texto || '';
          estado.foto_path = res.data.foto_path || '';
          estado.video_path = res.data.video_path || '';
          estado.foto_alt = res.data.foto_alt || '';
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
    }).catch(function () { });
  });
})();
