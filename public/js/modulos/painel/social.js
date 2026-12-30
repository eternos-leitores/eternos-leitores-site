(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  // Textos aprovados pelo Cleison (Parte 1B — revisão 32)
  var TXT_SALVO = 'Alterações salvas!';
  var TXT_FALHA = 'Não deu para salvar agora. Tente de novo em instantes.';
  var TXT_FILA_VAZIA = 'Nenhum comentário esperando aprovação.';

  function escapar(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderizarDestaque(root) {
    if (!root || !EL.supabase) return;
    var estado = { titulo: '', texto: '', foto_path: '', foto_alt: '', salvando: false, enviando: false, msg: '', erro: '' };

    function pintar() {
      var fotoUrl = estado.foto_path && EL.fotos ? EL.fotos.urlPublicaSite(estado.foto_path) : '';
      root.innerHTML =
        '<article class="bg-light-surface-container-lowest rounded-lg p-gutter-lg border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">' +
          '<h2 class="font-headline text-headline-md text-light-primary">Destaque da página inicial</h2>' +
          (estado.erro ? '<p role="alert" class="p-gutter-sm rounded-md bg-light-error-container text-light-on-error-container font-body text-body-sm">' + escapar(estado.erro) + '</p>' : '') +
          (estado.msg ? '<p role="status" class="p-gutter-sm rounded-md bg-light-surface-container-low border border-light-outline-variant text-success font-body text-body-sm">' + escapar(estado.msg) + '</p>' : '') +
          '<div class="flex flex-col sm:flex-row gap-gutter-md items-start">' +
            (fotoUrl ? '<img src="' + escapar(fotoUrl) + '" alt="' + escapar(estado.foto_alt || estado.titulo) + '" class="w-40 aspect-[4/3] object-cover rounded-md border border-light-outline-variant shrink-0">' : '') +
            '<label class="inline-flex items-center justify-center min-h-[44px] px-gutter-md rounded-full bg-light-surface-container-low text-light-primary border border-light-outline-variant cursor-pointer font-label text-label-md">' +
              '<span>Foto</span>' +
              '<input type="file" accept="image/jpeg,image/png,image/webp" data-destaque-foto class="sr-only">' +
            '</label>' +
          '</div>' +
          '<label class="flex flex-col gap-gutter-xs">' +
            '<span class="font-label text-label-md">Título</span>' +
            '<input type="text" maxlength="80" data-destaque-titulo value="' + escapar(estado.titulo) + '" class="min-h-[48px] px-gutter-md rounded-md border border-light-outline bg-light-surface-container-lowest">' +
          '</label>' +
          '<label class="flex flex-col gap-gutter-xs">' +
            '<span class="font-label text-label-md">Texto</span>' +
            '<textarea rows="3" maxlength="400" data-destaque-texto class="p-gutter-md rounded-md border border-light-outline bg-light-surface-container-lowest">' + escapar(estado.texto) + '</textarea>' +
          '</label>' +
          '<div>' +
            '<button type="button" data-destaque-salvar' + (estado.salvando ? ' disabled' : '') + ' class="inline-flex items-center justify-center min-h-[48px] px-gutter-xl rounded-full bg-light-primary text-light-on-primary font-label text-label-lg disabled:opacity-60">Salvar alterações</button>' +
          '</div>' +
        '</article>';

      var inputFoto = root.querySelector('[data-destaque-foto]');
      if (inputFoto) {
        inputFoto.addEventListener('change', function (ev) {
          var arq = ev.target && ev.target.files ? ev.target.files[0] : null;
          if (!arq || !EL.fotos) return;
          estado.erro = '';
          estado.msg = '';
          estado.enviando = true;
          var antiga = estado.foto_path;
          var novoPath = 'destaque/' + EL.fotos.nomeAleatorioWebp();
          EL.fotos.reduzirLargura(arq, 1200, 0.82)
            .then(function (blob) {
              return EL.supabase.storage.from('site').upload(novoPath, blob, { contentType: 'image/webp', upsert: true });
            })
            .then(function (resUp) {
              if (resUp.error) throw resUp.error;
              return EL.supabase.from('destaque_inicio').update({ foto_path: novoPath }).eq('id', 1);
            })
            .then(function (resDb) {
              if (resDb.error) throw resDb.error;
              if (antiga && antiga !== novoPath) {
                EL.supabase.storage.from('site').remove([antiga]).catch(function () {});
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
      }

      var btnSalvar = root.querySelector('[data-destaque-salvar]');
      if (btnSalvar) {
        btnSalvar.addEventListener('click', function () {
          var t = (root.querySelector('[data-destaque-titulo]') || {}).value || '';
          var tx = (root.querySelector('[data-destaque-texto]') || {}).value || '';
          estado.titulo = t.trim();
          estado.texto = tx.trim();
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
      }
    }

    EL.supabase
      .from('destaque_inicio')
      .select('titulo, texto, foto_path, foto_alt')
      .eq('id', 1)
      .maybeSingle()
      .then(function (res) {
        if (!res.error && res.data) {
          estado.titulo = res.data.titulo || '';
          estado.texto = res.data.texto || '';
          estado.foto_path = res.data.foto_path || '';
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
    }).catch(function () {});
  });
})();
