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

  function renderizarModeracao(root, resumoRoot) {
    if (!root || !EL.supabase) return;

    function carregar() {
      Promise.all([
        EL.supabase.rpc('comentarios_para_aprovar'),
        EL.supabase
          .from('comentarios_posts')
          .select('id, post_id, texto, status, criado_em, membros(nome, email), posts(titulo)')
          .in('status', ['pendente', 'aprovado'])
          .order('criado_em', { ascending: true }),
        EL.supabase
          .from('avaliacoes')
          .select('livro_id, membro_id, estrelas, comentario, status_comentario, atualizado_em, membros(nome, email), livros(titulo)')
          .in('status_comentario', ['pendente', 'aprovado'])
          .order('atualizado_em', { ascending: true })
      ]).then(function (res) {
        var qtd = (!res[0].error && typeof res[0].data === 'number') ? res[0].data : 0;
        if (resumoRoot) {
          if (qtd > 0) {
            resumoRoot.textContent = qtd === 1 ? '1 comentário para aprovar' : (qtd + ' comentários para aprovar');
            resumoRoot.hidden = false;
          } else {
            resumoRoot.hidden = true;
          }
        }

        var itensPendentes = [];
        var itensAprovados = [];

        var postsRows = (!res[1].error && Array.isArray(res[1].data)) ? res[1].data : [];
        postsRows.forEach(function (r) {
          var obj = {
            tipo: 'post',
            id: r.id,
            data: r.criado_em || '',
            autorNome: (r.membros && r.membros.nome) || '',
            autorEmail: (r.membros && r.membros.email) || '',
            alvo: (r.posts && r.posts.titulo) || '',
            texto: r.texto || '',
            status: r.status
          };
          if (r.status === 'pendente') itensPendentes.push(obj);
          else itensAprovados.push(obj);
        });

        var avRows = (!res[2].error && Array.isArray(res[2].data)) ? res[2].data : [];
        avRows.forEach(function (r) {
          if (!r.comentario) return;
          var obj = {
            tipo: 'avaliacao',
            livro_id: r.livro_id,
            membro_id: r.membro_id,
            data: r.atualizado_em || '',
            autorNome: (r.membros && r.membros.nome) || '',
            autorEmail: (r.membros && r.membros.email) || '',
            alvo: (r.livros && r.livros.titulo) || '',
            texto: r.comentario || '',
            status: r.status_comentario
          };
          if (r.status_comentario === 'pendente') itensPendentes.push(obj);
          else itensAprovados.push(obj);
        });

        itensPendentes.sort(function (a, b) { return a.data < b.data ? -1 : 1; });

        var card = document.createElement('article');
        card.className = 'bg-light-surface-container-lowest rounded-lg p-gutter-lg border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md';

        var h2 = document.createElement('h2');
        h2.className = 'font-headline text-headline-md text-light-primary';
        h2.textContent = 'Comentários para aprovar';
        card.appendChild(h2);

        if (itensPendentes.length === 0) {
          var pVazio = document.createElement('p');
          pVazio.className = 'font-body text-body-md text-light-on-surface-variant';
          pVazio.textContent = TXT_FILA_VAZIA;
          card.appendChild(pVazio);
        } else {
          var ul = document.createElement('ul');
          ul.className = 'flex flex-col gap-gutter-sm';
          itensPendentes.forEach(function (it) {
            ul.appendChild(criarLinha(it, false));
          });
          card.appendChild(ul);
        }

        if (itensAprovados.length > 0) {
          var ulAp = document.createElement('ul');
          ulAp.className = 'flex flex-col gap-gutter-sm border-t border-light-outline-variant pt-gutter-md';
          itensAprovados.forEach(function (it) {
            ulAp.appendChild(criarLinha(it, true));
          });
          card.appendChild(ulAp);
        }

        root.innerHTML = '';
        root.appendChild(card);
      }).catch(function (err) {
        console.error('moderacao carregar:', err);
      });
    }

    function criarLinha(it, aprovado) {
      var li = document.createElement('li');
      li.className = 'p-gutter-md rounded-md bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-xs';

      var meta = document.createElement('div');
      meta.className = 'font-body text-body-sm text-light-on-surface-variant';
      meta.textContent = [it.autorNome, it.autorEmail, it.alvo].filter(Boolean).join(' · ');
      li.appendChild(meta);

      var corpo = document.createElement('p');
      corpo.className = 'font-body text-body-md text-light-on-surface whitespace-pre-wrap';
      corpo.textContent = it.texto;
      li.appendChild(corpo);

      var acoes = document.createElement('div');
      acoes.className = 'flex flex-wrap items-center gap-gutter-sm pt-1';

      function botao(rotulo, novoStatus, cls) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'min-h-[40px] px-gutter-md rounded-full font-label text-label-md ' + cls;
        b.textContent = rotulo;
        b.addEventListener('click', function () {
          b.disabled = true;
          var p = it.tipo === 'post'
            ? EL.supabase.from('comentarios_posts').update({ status: novoStatus }).eq('id', it.id)
            : EL.supabase.from('avaliacoes').update({ status_comentario: novoStatus }).eq('livro_id', it.livro_id).eq('membro_id', it.membro_id);
          p.then(function (r) {
            if (r.error) console.error('moderar:', r.error);
            carregar();
          });
        });
        return b;
      }

      if (!aprovado) {
        acoes.appendChild(botao('Aprovar', 'aprovado', 'bg-light-primary text-light-on-primary'));
        acoes.appendChild(botao('Recusar', 'recusado', 'bg-light-error-container text-light-on-error-container'));
      } else {
        acoes.appendChild(botao('Ocultar', 'oculto', 'bg-light-surface-container-lowest text-light-primary border border-light-outline-variant'));
      }
      li.appendChild(acoes);
      return li;
    }

    carregar();
  }

  document.addEventListener('DOMContentLoaded', function () {
    EL.admin.exigirAdmin().then(function (st) {
      if (!st || !st.permitido || !EL.supabase) return;
      renderizarDestaque(document.getElementById('el-admin-destaque'));
      renderizarModeracao(document.getElementById('el-admin-moderacao'), document.getElementById('el-admin-resumo-comentarios'));
    }).catch(function () {});
  });
})();
