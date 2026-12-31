(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  var ROTULOS_ORIGEM = {
    instagram: 'Instagram',
    tiktok: 'TikTok',
    youtube: 'YouTube',
    indicacao: 'Indicação de alguém',
    whatsapp: 'Grupo do WhatsApp',
    outro: 'Outro',
    sem_resposta: 'Sem resposta'
  };

  function exigirAdmin() {
    return Promise.all([
      EL.modulos.carregar(),
      EL.sessao.exigirLogin()
    ]).then(function (res) {
      var ok = res[1];
      if (!ok) {
        return { permitido: false, ehAdmin: false, moduloAtivo: false, redirecionado: true };
      }
      var moduloAtivo = EL.modulos.ligado('painel');
      var ehAdmin = EL.sessao.ehAdmin();
      return {
        permitido: Boolean(moduloAtivo && ehAdmin),
        ehAdmin: ehAdmin,
        moduloAtivo: moduloAtivo,
        redirecionado: false
      };
    });
  }

  function traduzirErroBanco(erro) {
    if (!erro) return 'Ocorreu um erro ao salvar.';
    var code = erro.code || '';
    var msg = typeof erro === 'string' ? erro : (erro.message || '');
    var lower = msg.toLowerCase();

    if (code === '42501' || lower.indexOf('row-level security') !== -1 || lower.indexOf('permission denied') !== -1) {
      if (msg && /só a administração|master|próprio papel/i.test(msg)) return msg;
      if (EL.sessao && EL.sessao.ehAdmin && EL.sessao.ehAdmin()) {
        return 'Confira este campo: o formato não está certo.';
      }
      return 'Só a administração pode fazer isso.';
    }
    if (code === '23505' || lower.indexOf('duplicate key') !== -1) {
      return 'Já existe um registro com esse endereço ou essa data.';
    }
    if (code === '23503' || lower.indexOf('foreign key') !== -1) {
      return 'Este livro tem leituras ou encontros ligados; oculte em vez de apagar.';
    }
    if (code === '23514' || lower.indexOf('check constraint') !== -1) {
      if (lower.indexOf('livros_publicado_com_capa') !== -1) return 'Escolha uma capa para publicar.';
      if (lower.indexOf('livros_publicado_completo') !== -1) return 'Escolha uma capa para publicar.';
      if (lower.indexOf('livros_ano_edicao') !== -1 || lower.indexOf('ano_edicao') !== -1) return 'O ano da edição deve estar entre 1450 e 2100.';
      if (lower.indexOf('livros_capa_https') !== -1) return 'O endereço da capa precisa começar com https://.';
      if (lower.indexOf('livros_amazon_https') !== -1) return 'O link da Amazon precisa começar com https://.';
      if (lower.indexOf('livros_isbn_formato') !== -1) return 'O ISBN deve ter 10 dígitos (pode terminar com X) ou 13 dígitos, sem traços.';
      if (lower.indexOf('encontros_link_https') !== -1) return 'O link da reunião precisa começar com https://.';
      if (lower.indexOf('links_membros_formato') !== -1) return 'O link do WhatsApp deve ser https://chat.whatsapp.com/<código>.';
      if (lower.indexOf('membros_boas_vindas_completa') !== -1) return 'Preencha seu nome (pelo menos 2 letras) e como ficou sabendo do clube.';
      if (lower.indexOf('posts_slug') !== -1) return 'O endereço (slug) deve usar apenas letras minúsculas, números e hífens.';
      if (lower.indexOf('posts_midia_permitida') !== -1) return 'A mídia do post deve ser um link https:// do YouTube, Instagram ou TikTok.';
      if (lower.indexOf('incorporacoes_url_plataforma') !== -1) return 'A URL não corresponde ao formato esperado da plataforma escolhida.';
      if (lower.indexOf('config_admin_editar_redes') !== -1) return 'Um dos endereços ou IDs de rede está fora do formato esperado.';
      return 'Um dos campos está fora do formato permitido pelo banco: ' + msg;
    }
    return EL.traduzirErro(erro);
  }

  function gerarSlug(texto) {
    return String(texto || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function paraDatetimeLocalBrasilia(iso) {
    if (!iso) return '';
    var d = EL.formato.paraDate(iso);
    if (!d) return '';
    var partes = new Intl.DateTimeFormat('sv-SE', {
      timeZone: (window.EL_CONFIG && window.EL_CONFIG.FUSO) || 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(d);
    var map = {};
    partes.forEach(function (p) { map[p.type] = p.value; });
    return map.year + '-' + map.month + '-' + map.day + 'T' + map.hour + ':' + map.minute;
  }

  function datetimeLocalParaUtcIso(valorLocal) {
    var v = String(valorLocal || '').trim();
    if (!v) return '';
    var comSegundos = v.length === 16 ? (v + ':00') : v;
    var d = new Date(comSegundos + '-03:00');
    if (isNaN(d.getTime())) return '';
    return d.toISOString();
  }

  EL.admin = {
    ROTULOS_ORIGEM: ROTULOS_ORIGEM,
    exigirAdmin: exigirAdmin,
    traduzirErroBanco: traduzirErroBanco,
    gerarSlug: gerarSlug,
    paraDatetimeLocalBrasilia: paraDatetimeLocalBrasilia,
    datetimeLocalParaUtcIso: datetimeLocalParaUtcIso
  };

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaAdminResumo', function () {
      return {
        carregando: true,
        permitido: false,
        moduloAtivo: true,
        proximoEncontro: null,
        proximoTemLink: false,
        semProximoLink: false,
        livrosSemCapa: [],
        livrosSemSinopse: [],
        livrosSemPaginas: [],
        postsAgendados: [],
        totalInscritos: 0,
        inscritos7d: 0,
        inscritos30d: 0,
        origens: [],
        avisos: [],
        erro: '',

        init: function () {
          var self = this;
          exigirAdmin().then(function (st) {
            if (st.redirecionado) return;
            self.moduloAtivo = st.moduloAtivo;
            self.permitido = st.permitido;
            if (!st.permitido || !EL.supabase) {
              self.carregando = false;
              return;
            }

            var agoraIso = new Date().toISOString();
            return Promise.all([
              EL.supabase.from('livros').select('id, titulo, capa_url, sinopse, paginas, publicado').order('ordem', { ascending: true }),
              EL.supabase.from('encontros').select('id, inicio, titulo, publicado').gte('inicio', agoraIso).order('inicio', { ascending: true }).limit(1),
              EL.supabase.from('encontros_link').select('encontro_id'),
              EL.supabase.from('posts').select('id, titulo, publicado_em, publicado').eq('publicado', true).gt('publicado_em', agoraIso).order('publicado_em', { ascending: true }),
              EL.supabase.from('config').select('chave, valor'),
              EL.supabase.from('inscritos_por_origem').select('origem, total, ultimos_7_dias, ultimos_30_dias'),
              EL.supabase.from('links_membros').select('valor').eq('chave', 'whatsapp_grupo').maybeSingle()
            ]).then(function (res) {
              var livros = res[0].data || [];
              var encontros = res[1].data || [];
              var links = res[2].data || [];
              var agendados = res[3].data || [];
              var configs = res[4].data || [];
              var origensRaw = res[5].data || [];
              var whatsappRow = res[6] && res[6].data ? res[6].data : null;

              var livrosPublicados = livros.filter(function (l) { return l.publicado; });
              self.livrosSemCapa = livrosPublicados.filter(function (l) { return !l.capa_url; });
              self.livrosSemSinopse = livrosPublicados.filter(function (l) { return !l.sinopse || !l.sinopse.trim(); });
              self.livrosSemPaginas = livrosPublicados.filter(function (l) { return !l.paginas || l.paginas <= 0; });

              if (encontros.length > 0) {
                var enc = encontros[0];
                self.proximoEncontro = {
                  titulo: enc.titulo || 'Próximo encontro',
                  dataTexto: EL.formato.dataEncontroCompleta(enc.inicio)
                };
                self.proximoTemLink = links.some(function (lk) { return lk.encontro_id === enc.id; });
                self.semProximoLink = !self.proximoTemLink;
              }

              self.postsAgendados = agendados.map(function (p) {
                return {
                  id: p.id,
                  titulo: p.titulo,
                  dataTexto: EL.formato.dataHoraRegistro(p.publicado_em)
                };
              });

              var somaTotal = 0;
              var soma7 = 0;
              var soma30 = 0;
              origensRaw.forEach(function (o) {
                somaTotal += Number(o.total || 0);
                soma7 += Number(o.ultimos_7_dias || 0);
                soma30 += Number(o.ultimos_30_dias || 0);
              });
              self.totalInscritos = somaTotal;
              self.inscritos7d = soma7;
              self.inscritos30d = soma30;
              self.origens = origensRaw
                .slice()
                .sort(function (a, b) { return Number(b.total || 0) - Number(a.total || 0); })
                .map(function (o) {
                  var tot = Number(o.total || 0);
                  var pct = somaTotal > 0 ? Math.round((tot / somaTotal) * 100) : 0;
                  return {
                    origem: o.origem,
                    rotulo: ROTULOS_ORIGEM[o.origem] || o.origem,
                    total: tot,
                    porcentagem: pct,
                    resumo: tot + ' (' + pct + '%)'
                  };
                });

              var avisos = [];
              if (livrosPublicados.length === 0) {
                avisos.push('Nenhum livro publicado no momento.');
              }
              var cfgMap = {};
              configs.forEach(function (c) { cfgMap[c.chave] = c.valor; });
              if (!cfgMap.rede_instagram && !cfgMap.rede_tiktok && !cfgMap.rede_youtube) {
                avisos.push('Redes sociais ainda não preenchidas.');
              }
              if (!whatsappRow || !whatsappRow.valor || !whatsappRow.valor.trim()) {
                avisos.push('Link do grupo de WhatsApp vazio.');
              }
              if (self.proximoEncontro && !self.proximoTemLink) {
                avisos.push('O próximo encontro publicado ainda está sem link de reunião.');
              }
              self.avisos = avisos;
              self.carregando = false;
            });
          }).catch(function (err) {
            self.erro = traduzirErroBanco(err);
            self.carregando = false;
          });
        },

        negado: function () { return !this.carregando && this.moduloAtivo && !this.permitido; },
        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; },
        temProximoEncontro: function () { return Boolean(this.proximoEncontro); },
        semProximoEncontro: function () { return !this.proximoEncontro; },
        temAvisos: function () { return this.avisos.length > 0; },
        temOrigens: function () { return this.origens.length > 0; },
        temLivrosSemCapa: function () { return this.livrosSemCapa.length > 0; },
        temLivrosSemSinopse: function () { return this.livrosSemSinopse.length > 0; },
        temLivrosSemPaginas: function () { return this.livrosSemPaginas.length > 0; },
        temPostsAgendados: function () { return this.postsAgendados.length > 0; },
        semPostsAgendados: function () { return this.postsAgendados.length === 0; },
        temErro: function () { return Boolean(this.erro); }
      };
    });
  });
})();
