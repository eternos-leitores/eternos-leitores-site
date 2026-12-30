(function () {
  'use strict';

  var EL = window.EL = window.EL || {};
  var FUSO = (window.EL_CONFIG && window.EL_CONFIG.FUSO) || 'America/Sao_Paulo';

  function paraDate(valor) {
    if (!valor) return null;
    if (valor instanceof Date) return isNaN(valor.getTime()) ? null : valor;
    var texto = String(valor).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
      return new Date(texto + 'T12:00:00-03:00');
    }
    var d = new Date(texto);
    return isNaN(d.getTime()) ? null : d;
  }

  function capitalizarPrimeira(texto) {
    if (!texto) return '';
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  }

  function limparPontoAbreviacao(texto) {
    return String(texto || '').replace(/\.$/, '');
  }

  function horaFormatada(d) {
    var partes = new Intl.DateTimeFormat('pt-BR', {
      timeZone: FUSO,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(d);
    var hh = '00';
    var mm = '00';
    partes.forEach(function (p) {
      if (p.type === 'hour') hh = p.value;
      if (p.type === 'minute') mm = p.value;
    });
    return hh + 'h' + mm;
  }

  function dataSomenteDia(valor) {
    var d = paraDate(valor);
    if (!d) return '';
    var diaSemana = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, weekday: 'long' }).format(d);
    diaSemana = diaSemana.replace(/-feira$/i, '');
    var diaMes = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: 'numeric', month: 'long' }).format(d);
    return capitalizarPrimeira(diaSemana) + ', ' + diaMes;
  }

  function horaBrasilia(valor) {
    var d = paraDate(valor);
    if (!d) return '';
    return horaFormatada(d) + ' (Brasília)';
  }

  function dataEncontroCompleta(valor) {
    var d = paraDate(valor);
    if (!d) return '';
    return dataSomenteDia(d) + ' · ' + horaFormatada(d);
  }

  function dataCurta(valor) {
    var d = paraDate(valor);
    if (!d) return '';
    var dia = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit' }).format(d);
    var mes = limparPontoAbreviacao(
      new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, month: 'short' }).format(d)
    ).toLowerCase();
    return dia + ' ' + mes;
  }

  function dataHoraRegistro(valor) {
    var d = paraDate(valor);
    if (!d) return '';
    return dataCurta(d) + ', ' + horaFormatada(d);
  }

  function nomeMes(valor) {
    var d = paraDate(valor);
    if (!d) return '';
    return capitalizarPrimeira(new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, month: 'long' }).format(d));
  }

  function mesAno(valor) {
    var d = paraDate(valor);
    if (!d) return '';
    var mes = nomeMes(d);
    var ano = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, year: 'numeric' }).format(d);
    return mes + ' ' + ano;
  }

  function chaveMes(valor) {
    var d = paraDate(valor);
    if (!d) return '';
    var partes = new Intl.DateTimeFormat('pt-BR', {
      timeZone: FUSO,
      year: 'numeric',
      month: '2-digit'
    }).formatToParts(d);
    var ano = '';
    var mes = '';
    partes.forEach(function (p) {
      if (p.type === 'year') ano = p.value;
      if (p.type === 'month') mes = p.value;
    });
    return ano && mes ? (ano + '-' + mes) : '';
  }

  function porcentagemLeitura(paginaAtual, totalPaginas) {
    var pag = Number(paginaAtual) || 0;
    var tot = Number(totalPaginas) || 0;
    if (tot <= 0 || pag <= 0) return 0;
    if (pag >= tot) return 100;
    return Math.round((pag / tot) * 100);
  }

  function iniciaisNome(nome) {
    var texto = String(nome || '').trim();
    if (!texto) return 'EL';
    var partes = texto.split(/\s+/).filter(Boolean);
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
    return (partes[0].charAt(0) + partes[partes.length - 1].charAt(0)).toUpperCase();
  }

  function formatarUtcAgenda(d) {
    function pad(n) { return String(n).padStart(2, '0'); }
    return (
      d.getUTCFullYear() +
      pad(d.getUTCMonth() + 1) +
      pad(d.getUTCDate()) +
      'T' +
      pad(d.getUTCHours()) +
      pad(d.getUTCMinutes()) +
      pad(d.getUTCSeconds()) +
      'Z'
    );
  }

  // Link para o Google Agenda (revisão 44, sem link da reunião nos detalhes).
  function urlGoogleAgenda(encontro) {
    var inicio = paraDate(encontro && encontro.inicio);
    if (!inicio) return '';
    var duracao = Number(encontro && encontro.duracao_min) || 90;
    var fim = new Date(inicio.getTime() + duracao * 60000);
    var titulo = (encontro.titulo && encontro.titulo.trim()) ? encontro.titulo.trim() : 'Clube Eternos Leitores';
    var trecho = (encontro.trecho && encontro.trecho.trim()) ? encontro.trecho.trim() : '';
    return (
      'https://calendar.google.com/calendar/render?action=TEMPLATE' +
      '&text=' + encodeURIComponent(titulo) +
      '&dates=' + formatarUtcAgenda(inicio) + '/' + formatarUtcAgenda(fim) +
      '&details=' + encodeURIComponent(trecho) +
      '&ctz=America/Sao_Paulo'
    );
  }

  EL.formato = {
    paraDate: paraDate,
    dataSomenteDia: dataSomenteDia,
    horaBrasilia: horaBrasilia,
    dataEncontroCompleta: dataEncontroCompleta,
    dataCurta: dataCurta,
    dataHoraRegistro: dataHoraRegistro,
    nomeMes: nomeMes,
    mesAno: mesAno,
    chaveMes: chaveMes,
    porcentagemLeitura: porcentagemLeitura,
    iniciaisNome: iniciaisNome,
    urlGoogleAgenda: urlGoogleAgenda
  };
})();
