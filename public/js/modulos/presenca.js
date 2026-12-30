(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  // Textos aprovados pelo Cleison (Parte 1B — revisão 16)
  var TXT_CONFIRMAR = 'Vou participar!';
  var TXT_DESFAZER = 'Não vou conseguir ir';
  var TXT_CONFIRMADO = 'Presença confirmada! Nos vemos no encontro.';
  var TXT_LISTA = 'Quem vai:';
  var TXT_FALHA = 'Não conseguimos registrar sua presença agora. Tente de novo em instantes, sua vaga na conversa está garantida!';

  function escapar(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function usuarioPodeUsar() {
    if (!EL.configurado || !EL.supabase) return false;
    if (!EL.modulos || !EL.modulos.ligado('presenca')) return false;
    if (!EL.sessao || !EL.sessao.estado || !EL.sessao.estado.logado) return false;
    var m = EL.sessao.estado.membro;
    return Boolean(m && m.boas_vindas_em);
  }

  function renderizarBloco(container, encontroId, estado) {
    var claro = container.getAttribute('data-presenca-tema') === 'escuro';
    var clsMsg = claro ? 'text-light-on-primary' : 'text-light-on-surface';
    var clsSub = claro ? 'text-light-on-primary-container' : 'text-light-on-surface-variant';
    var clsBtnPri = claro
      ? 'bg-light-secondary-container text-light-on-secondary-container'
      : 'bg-light-primary text-light-on-primary hover:bg-light-primary-container';
    var clsBtnSec = claro
      ? 'bg-transparent text-light-on-primary border border-light-on-primary/50 hover:bg-burgundy-deep'
      : 'bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:bg-light-surface-container';

    var html = '';
    if (estado.erro) {
      html += '<p role="alert" class="p-gutter-sm rounded-md bg-light-error-container text-light-on-error-container font-body text-body-sm">' + escapar(TXT_FALHA) + '</p>';
    }

    if (!estado.confirmado) {
      html +=
        '<button type="button" data-presenca-acao="confirmar" data-encontro-id="' + encontroId + '"' +
        (estado.ocupado ? ' disabled' : '') +
        ' class="inline-flex items-center justify-center min-h-[48px] px-gutter-lg rounded-full font-label text-label-lg transition-colors disabled:opacity-60 ' + clsBtnPri + '">' +
        escapar(TXT_CONFIRMAR) +
        '</button>';
    } else {
      html +=
        '<p class="font-body text-body-md font-medium ' + clsMsg + '">' + escapar(TXT_CONFIRMADO) + '</p>' +
        '<div>' +
          '<button type="button" data-presenca-acao="desfazer" data-encontro-id="' + encontroId + '"' +
          (estado.ocupado ? ' disabled' : '') +
          ' class="inline-flex items-center justify-center min-h-[48px] px-gutter-md rounded-full font-label text-label-md transition-colors disabled:opacity-60 ' + clsBtnSec + '">' +
          escapar(TXT_DESFAZER) +
          '</button>' +
        '</div>';

      if (estado.lista && estado.lista.length > 0) {
        html +=
          '<div class="flex flex-col gap-gutter-xs pt-gutter-xs">' +
            '<p class="font-label text-label-sm ' + clsSub + '">' + escapar(TXT_LISTA) + '</p>' +
            '<ul class="flex flex-col gap-0.5 font-body text-body-sm ' + clsMsg + '">' +
              estado.lista.map(function (item) {
                var nomeTxt = typeof item === 'string' ? item : item.nome;
                var marca = (item && item.eterno_leitor && EL.selo) ? (' ' + EL.selo.htmlMarca()) : '';
                return '<li class="flex items-center gap-1">' + escapar(nomeTxt) + marca + '</li>';
              }).join('') +
            '</ul>' +
          '</div>';
      }
    }

    container.innerHTML = '<div class="flex flex-col gap-gutter-sm pt-gutter-xs">' + html + '</div>';
    container.hidden = false;
  }

  function carregarEncontro(container, encontroId, mostrarErro) {
    if (!usuarioPodeUsar() || !encontroId) {
      container.innerHTML = '';
      container.hidden = true;
      return Promise.resolve();
    }

    return EL.supabase.rpc('presenca_aberta', { p_encontro: encontroId }).then(function (resAberta) {
      if (resAberta.error || resAberta.data !== true) {
        container.innerHTML = '';
        container.hidden = true;
        return;
      }

      var meuId = EL.sessao.estado.sessao && EL.sessao.estado.sessao.user
        ? EL.sessao.estado.sessao.user.id
        : null;

      return EL.supabase
        .from('presencas')
        .select('encontro_id')
        .eq('encontro_id', encontroId)
        .eq('membro_id', meuId)
        .then(function (resEu) {
          var confirmado = !resEu.error && Array.isArray(resEu.data) && resEu.data.length > 0;
          if (!confirmado) {
            renderizarBloco(container, encontroId, { confirmado: false, lista: [], erro: Boolean(mostrarErro), ocupado: false });
            return;
          }
          return EL.supabase.rpc('quem_vai', { p_encontro: encontroId }).then(function (resLista) {
            var nomes = (!resLista.error && Array.isArray(resLista.data))
              ? resLista.data
                  .filter(function (r) { return r && r.nome; })
                  .map(function (r) { return { nome: String(r.nome), eterno_leitor: Boolean(r.eterno_leitor) }; })
              : [];
            renderizarBloco(container, encontroId, { confirmado: true, lista: nomes, erro: Boolean(mostrarErro), ocupado: false });
          });
        });
    }).catch(function () {
      if (mostrarErro) {
        renderizarBloco(container, encontroId, { confirmado: false, lista: [], erro: true, ocupado: false });
      } else {
        container.innerHTML = '';
        container.hidden = true;
      }
    });
  }

  function atualizarTodos() {
    var nodes = document.querySelectorAll('[data-presenca-encontro]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var id = parseInt(el.getAttribute('data-presenca-encontro'), 10);
      if (!id || Number.isNaN(id)) {
        el.innerHTML = '';
        el.hidden = true;
        continue;
      }
      carregarEncontro(el, id, false);
    }
  }

  document.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-presenca-acao]') : null;
    if (!btn) return;
    ev.preventDefault();

    var acao = btn.getAttribute('data-presenca-acao');
    var encontroId = parseInt(btn.getAttribute('data-encontro-id'), 10);
    var container = btn.closest('[data-presenca-encontro]');
    if (!encontroId || !container) return;

    btn.disabled = true;
    var rpcNome = acao === 'desfazer' ? 'desfazer_presenca' : 'confirmar_presenca';

    EL.supabase.rpc(rpcNome, { p_encontro: encontroId })
      .then(function (res) {
        if (res.error) throw res.error;
        return carregarEncontro(container, encontroId, false);
      })
      .catch(function () {
        return carregarEncontro(container, encontroId, true);
      });
  });

  EL.presenca = {
    atualizarTodos: atualizarTodos,
    carregarEncontro: carregarEncontro
  };
})();
