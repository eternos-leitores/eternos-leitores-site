(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  // Textos aprovados pelo Cleison (Parte 1B — revisão 38)
  var TXT_TITULO = 'O que os leitores estão dizendo';
  var TXT_ENTRAR = 'Entre para ler e deixar comentários.';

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

  function criarCartao(it, mapaFotos) {
    var article = document.createElement('article');
    article.className = 'flex flex-col gap-gutter-sm';

    article.appendChild(criarEstrelas(Number(it.estrelas) || 0));

    var p = document.createElement('p');
    p.className = 'font-body text-body-md text-light-on-surface whitespace-pre-wrap text-pretty';
    p.textContent = it.comentario || '';
    article.appendChild(p);

    var rod = document.createElement('div');
    rod.className = 'flex items-center gap-gutter-sm pt-1';
    if (EL.fotos) {
      rod.appendChild(EL.fotos.renderizarAvatar(it.nome, mapaFotos[it.foto_path] || '', 'pequeno'));
    }
    var info = document.createElement('div');
    info.className = 'flex flex-col min-w-0';
    var nm = document.createElement('span');
    nm.className = 'font-label text-label-md text-light-on-surface inline-flex items-center gap-1';
    nm.textContent = it.nome || '';
    if (it.eterno_leitor && EL.selo) nm.appendChild(EL.selo.criarMarca());
    info.appendChild(nm);

    var aLivro = document.createElement('a');
    aLivro.href = '/livro.html?l=' + encodeURIComponent(it.livro_slug || '');
    aLivro.className = 'font-body text-body-sm text-light-primary underline underline-offset-4 truncate';
    aLivro.textContent = it.livro_titulo || '';
    info.appendChild(aLivro);

    rod.appendChild(info);
    article.appendChild(rod);
    return article;
  }

  function iniciar() {
    var root = document.getElementById('el-comentarios-destaque');
    if (!root || !EL.supabase) return;

    Promise.all([EL.modulos.carregar(), EL.sessao.inicializar()]).then(function () {
      var logado = Boolean(EL.sessao && EL.sessao.estado && EL.sessao.estado.logado);
      var boasVindasOk = Boolean(logado && EL.sessao.estado.membro && EL.sessao.estado.membro.boas_vindas_em);

      if (!logado || !boasVindasOk) {
        var secEnt = document.createElement('section');
        secEnt.className = 'bg-light-surface-container-lowest rounded-lg p-gutter-lg border border-light-outline-variant shadow-sm flex flex-col items-start gap-gutter-sm';
        var h2e = document.createElement('h2');
        h2e.className = 'font-headline text-headline-md text-light-primary';
        h2e.textContent = TXT_TITULO;
        secEnt.appendChild(h2e);
        var pe = document.createElement('p');
        pe.className = 'font-body text-body-md text-light-on-surface-variant';
        pe.textContent = TXT_ENTRAR;
        secEnt.appendChild(pe);
        var ae = document.createElement('a');
        ae.href = '/entrar.html?volta=' + encodeURIComponent('/biblioteca.html');
        ae.className = 'inline-flex items-center justify-center min-h-[44px] px-gutter-lg rounded-full bg-light-primary text-light-on-primary font-label text-label-md';
        ae.textContent = 'Entrar';
        secEnt.appendChild(ae);
        root.innerHTML = '';
        root.appendChild(secEnt);
        return;
      }

      return EL.supabase.rpc('comentarios_em_destaque', { p_limite: 20 }).then(function (res) {
        var lista = (!res.error && Array.isArray(res.data)) ? res.data : [];
        if (lista.length === 0) {
          root.innerHTML = '';
          return;
        }
        var caminhos = lista.map(function (it) { return it.foto_path; }).filter(Boolean);
        return (EL.fotos ? EL.fotos.assinarFotosPerfil(caminhos) : Promise.resolve({})).then(function (mapaFotos) {
          renderizar(root, lista, mapaFotos);
        });
      });
    }).catch(function () {});
  }

  function renderizar(root, lista, mapaFotos) {
    var sec = document.createElement('section');
    sec.className = 'bg-light-surface-container-lowest rounded-lg p-gutter-lg border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md';

    var h2 = document.createElement('h2');
    h2.className = 'font-headline text-headline-md text-light-primary';
    h2.textContent = TXT_TITULO;
    sec.appendChild(h2);

    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || lista.length === 1) {
      var ul = document.createElement('ul');
      ul.className = 'flex flex-col gap-gutter-md';
      lista.forEach(function (it) {
        var li = document.createElement('li');
        li.appendChild(criarCartao(it, mapaFotos));
        ul.appendChild(li);
      });
      sec.appendChild(ul);
      root.innerHTML = '';
      root.appendChild(sec);
      return;
    }

    var palco = document.createElement('div');
    palco.className = 'transition-opacity duration-300';
    sec.appendChild(palco);

    var indice = 0;
    var pausado = false;
    var timer = null;
    var toqueX = null;

    function mostrar(i) {
      indice = ((i % lista.length) + lista.length) % lista.length;
      palco.style.opacity = '0';
      setTimeout(function () {
        palco.innerHTML = '';
        palco.appendChild(criarCartao(lista[indice], mapaFotos));
        palco.style.opacity = '1';
      }, 150);
    }

    function proximo() {
      if (!pausado) mostrar(indice + 1);
    }

    function iniciarTimer() {
      if (timer) clearInterval(timer);
      timer = setInterval(proximo, 6000);
    }

    sec.addEventListener('mouseenter', function () { pausado = true; });
    sec.addEventListener('mouseleave', function () { pausado = false; });
    sec.addEventListener('focusin', function () { pausado = true; });
    sec.addEventListener('focusout', function () { pausado = false; });

    sec.addEventListener('touchstart', function (ev) {
      pausado = true;
      toqueX = (ev.touches && ev.touches[0]) ? ev.touches[0].clientX : null;
    }, { passive: true });
    sec.addEventListener('touchend', function (ev) {
      var fimX = (ev.changedTouches && ev.changedTouches[0]) ? ev.changedTouches[0].clientX : null;
      if (toqueX !== null && fimX !== null) {
        var dx = fimX - toqueX;
        if (Math.abs(dx) > 40) {
          mostrar(dx < 0 ? indice + 1 : indice - 1);
        }
      }
      toqueX = null;
      pausado = false;
    }, { passive: true });

    palco.appendChild(criarCartao(lista[0], mapaFotos));
    iniciarTimer();

    root.innerHTML = '';
    root.appendChild(sec);
  }

  document.addEventListener('DOMContentLoaded', iniciar);
})();
