(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  // Listas dos cartões (revisão 75 — sem etiqueta "Em breve").
  var ITENS_GRATIS = [
    'Participa do encontro mensal ao vivo',
    'Leituras do Clube com sinopses e calendário de leitura',
    'Registro das suas páginas e do seu progresso',
    'Vê as avaliações e a média de cada livro',
    'Blog do clube e grupo no WhatsApp',
    'Avisos do clube no celular pelo app'
  ];

  var ITENS_PAGO = [
    'Avalia e comenta os livros que você terminou',
    'Acervo com as gravações e transcrições dos encontros',
    'Conteúdos exclusivos na página de cada livro',
    'Brindes exclusivos para os leitores que mais pontuam no trimestre',
    'Biblioteca pessoal, para você organizar seus livros e ter o controle de seu acervo de forma fácil e ágil.',
    'Selo Eterno Leitor ao lado do seu nome'
  ];

  var MESES_MINUSCULOS = [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
  ];

  function rotuloMes(isoDate) {
    var m = String(isoDate || '').match(/^(\d{4})-(\d{2})/);
    if (!m) return '';
    var idx = parseInt(m[2], 10) - 1;
    if (idx < 0 || idx > 11) return '';
    return 'Leitura de ' + MESES_MINUSCULOS[idx] + ' de ' + m[1];
  }

  function preencherLista(ulId, itens) {
    var ul = document.getElementById(ulId);
    if (!ul) return;
    ul.innerHTML = '';
    itens.forEach(function (it) {
      var li = document.createElement('li');
      li.className = 'flex items-start gap-2';
      var dot = document.createElement('span');
      dot.setAttribute('aria-hidden', 'true');
      dot.className = 'text-gold-accent font-bold leading-6';
      dot.textContent = '•';
      li.appendChild(dot);

      var span = document.createElement('span');
      span.textContent = it;
      li.appendChild(span);
      ul.appendChild(li);
    });
  }

  function configurarBarraFixa() {
    var barra = document.getElementById('conheca-barra-fixa');
    var ctaTopo = document.getElementById('conheca-cta-topo');
    var ctaFinal = document.getElementById('conheca-cta-final');
    if (!barra || !ctaTopo || !ctaFinal || !('IntersectionObserver' in window)) return;

    var visiveis = { topo: true, final: false };
    var atualizar = function () {
      var rolou = window.scrollY > 120;
      barra.hidden = !rolou || visiveis.topo || visiveis.final;
    };

    var obs = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.target === ctaTopo) visiveis.topo = e.isIntersecting;
        if (e.target === ctaFinal) visiveis.final = e.isIntersecting;
      });
      atualizar();
    }, { threshold: 0.1 });

    obs.observe(ctaTopo);
    obs.observe(ctaFinal);
    window.addEventListener('scroll', atualizar, { passive: true });
    atualizar();
  }

  function carregarProximasLeituras() {
    if (!EL.supabase) return;
    EL.supabase
      .rpc('proximas_leituras_publicas')
      .then(function (res) {
        if (res.error || !Array.isArray(res.data) || res.data.length === 0) return;
        var sec = document.getElementById('conheca-leituras');
        var grid = document.getElementById('conheca-leituras-grid');
        var titulo = document.getElementById('conheca-leituras-titulo');
        if (!sec || !grid) return;
        var ano = String(res.data[0].mes_leitura || '').slice(0, 4);
        if (titulo && ano) titulo.textContent = 'Leituras de ' + ano;
        grid.innerHTML = '';
        res.data.forEach(function (l) {
          var card = document.createElement('div');
          card.className = 'flex flex-col gap-1.5';
          if (l.capa_url) {
            var img = document.createElement('img');
            img.src = l.capa_url;
            img.alt = l.titulo || '';
            img.loading = 'lazy';
            img.className = 'w-full aspect-[2/3] object-cover rounded-sm border border-light-outline-variant';
            card.appendChild(img);
          } else {
            var blk = document.createElement('div');
            blk.className = 'w-full aspect-[2/3] rounded-sm bg-light-primary text-light-on-primary p-2 flex items-end font-title text-[12px]';
            blk.textContent = l.titulo || '';
            card.appendChild(blk);
          }
          var selo = document.createElement('span');
          selo.className = 'font-label text-[11px] leading-tight text-light-primary';
          selo.textContent = rotuloMes(l.mes_leitura);
          card.appendChild(selo);
          var nm = document.createElement('span');
          nm.className = 'font-body text-[13px] leading-tight text-light-on-surface font-medium';
          nm.textContent = l.titulo || '';
          card.appendChild(nm);
          grid.appendChild(card);
        });
        sec.hidden = false;
      })
      .catch(function () {});
  }

  function carregarVagasELote() {
    if (!EL.supabase) return;
    var elPreco = document.getElementById('conheca-preco-valor');
    var elCont = document.getElementById('conheca-contador-vagas');
    var btnAssinar = document.getElementById('conheca-btn-assinar');
    var elEsgotadas = document.getElementById('conheca-vagas-esgotadas');

    Promise.all([
      EL.supabase.rpc('vagas_publicas'),
      EL.supabase.auth.getSession().catch(function () { return null; })
    ]).then(function (par) {
      var res = par[0];
      var sessRes = par[1];
      var logado = Boolean(sessRes && sessRes.data && sessRes.data.session && sessRes.data.session.user);
      if (res.error || !Array.isArray(res.data) || res.data.length === 0) return;
      var v = res.data[0];
      var lote = Number(v.lote);
      var ocupadas = Number(v.ocupadas) || 0;
      var lim1 = Number(v.limite_lote1) || 10;
      var lim = Number(v.limite) || 50;

      if (elPreco) {
        elPreco.textContent = lote === 1 ? 'R$ 9,90' : 'R$ 19,90';
      }
      if (elCont && ocupadas >= 6 && lote > 0) {
        if (lote === 1) {
          elCont.textContent = 'Restam ' + Math.max(0, lim1 - ocupadas) + ' das ' + lim1 + ' vagas com brinde';
        } else {
          elCont.textContent = 'Restam ' + Math.max(0, lim - ocupadas) + ' de ' + lim + ' vagas';
        }
        elCont.hidden = false;
      }

      if (lote > 0 && btnAssinar) {
        if (logado) {
          btnAssinar.href = '/assinar';
          btnAssinar.textContent = 'Quero ser Eterno Leitor';
        } else {
          btnAssinar.href = '/entrar.html?depois=assinar';
          btnAssinar.textContent = 'Inscreva-se gratuitamente';
        }
        btnAssinar.hidden = false;
        var avisoDev = document.getElementById('conheca-aviso-devolucao');
        if (avisoDev) avisoDev.hidden = false;
      } else if (lote === 0 && elEsgotadas) {
        elEsgotadas.hidden = false;
      }
    }).catch(function () {});
  }

  document.addEventListener('DOMContentLoaded', function () {
    preencherLista('conheca-lista-gratis', ITENS_GRATIS);
    preencherLista('conheca-lista-pago-base', ITENS_GRATIS);
    preencherLista('conheca-lista-pago', ITENS_PAGO);
    configurarBarraFixa();
    carregarProximasLeituras();
    carregarVagasELote();
  });
})();
