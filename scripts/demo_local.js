(function () {
  'use strict';

  var STORAGE_KEY = 'el_demo_db_v2';
  var cfg = window.EL_CONFIG = window.EL_CONFIG || {};
  cfg.SUPABASE_URL = window.location.origin;
  cfg.SUPABASE_CHAVE_PUBLICA = 'demo-local-public-key';

  function clonar(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function dadosIniciais() {
    var agora = Date.now();
    var diaMs = 86400000;
    return {
      perfilAtivo: 'admin',
      ultimoId: 100,
      otpEmailPendente: '',
      membros: [
        {
          id: '00000000-0000-0000-0000-0000000000ad',
          email: 'admin@exemplo.com',
          nome: 'Karoline (Demo)',
          apelido: 'Karoline',
          origem: 'instagram',
          origem_detalhe: null,
          aparece_ranking: true,
          papel: 'admin',
          boas_vindas_em: new Date(agora - 10 * diaMs).toISOString(),
          criado_em: new Date(agora - 10 * diaMs).toISOString(),
          posts_vistos_em: null
        },
        {
          id: '00000000-0000-0000-0000-00000000000a',
          email: 'leitora@exemplo.com',
          nome: 'Marina Silva (Demo)',
          apelido: 'Mari',
          origem: 'youtube',
          origem_detalhe: null,
          aparece_ranking: true,
          papel: 'membro',
          boas_vindas_em: new Date(agora - 5 * diaMs).toISOString(),
          criado_em: new Date(agora - 5 * diaMs).toISOString(),
          posts_vistos_em: null
        }
      ],
      admins_master: [
        { email: 'admin@exemplo.com', criado_em: new Date(agora - 10 * diaMs).toISOString() }
      ],
      links_membros: [
        { chave: 'whatsapp_grupo', valor: 'https://chat.whatsapp.com/demo-grupo-eternos-leitores' }
      ],
      config: [
        { chave: 'fim_periodo_gratis', valor: '2027-02-28' },
        { chave: 'versao_termos', valor: '1' },
        { chave: 'versao_consentimento', valor: '1' },
        { chave: 'rede_instagram', valor: '' },
        { chave: 'rede_tiktok', valor: '' },
        { chave: 'rede_youtube', valor: '' },
        { chave: 'youtube_playlist_inicio', valor: '' },
        { chave: 'youtube_canal_id', valor: '' }
      ],
      modulos: [
        { chave: 'biblioteca', nome: 'Biblioteca', ligado: true, exige_selo: false },
        { chave: 'leitura', nome: 'Registro de leitura', ligado: true, exige_selo: false },
        { chave: 'calendario', nome: 'Calendários', ligado: true, exige_selo: false },
        { chave: 'ranking', nome: 'Ranking', ligado: false, exige_selo: false },
        { chave: 'acervo', nome: 'Acervo', ligado: false, exige_selo: true },
        { chave: 'selo', nome: 'Selo Eterno Leitor', ligado: false, exige_selo: false },
        { chave: 'votacao', nome: 'Votação de livros', ligado: false, exige_selo: true },
        { chave: 'painel', nome: 'Painel da administração', ligado: true, exige_selo: false },
        { chave: 'blog', nome: 'Blog do clube', ligado: true, exige_selo: false },
        { chave: 'redes', nome: 'Links das redes e playlist', ligado: true, exige_selo: false },
        { chave: 'incorporacoes', nome: 'Vídeos e posts incorporados', ligado: true, exige_selo: false },
        { chave: 'videos_recentes', nome: 'Últimos vídeos do YouTube', ligado: true, exige_selo: false },
        { chave: 'feed_redes', nome: 'Feed automático Instagram e TikTok', ligado: false, exige_selo: false },
        { chave: 'aviso_email', nome: 'Aviso de post novo por e-mail', ligado: false, exige_selo: false }
      ],
      consentimentos: [
        { id: 1, membro_id: '00000000-0000-0000-0000-0000000000ad', tipo: 'termos', aceito: true, versao_texto: '1', registrado_em: new Date(agora - 10 * diaMs).toISOString() },
        { id: 2, membro_id: '00000000-0000-0000-0000-0000000000ad', tipo: 'gravacao', aceito: true, versao_texto: '1', registrado_em: new Date(agora - 10 * diaMs).toISOString() },
        { id: 3, membro_id: '00000000-0000-0000-0000-0000000000ad', tipo: 'transcricao', aceito: true, versao_texto: '1', registrado_em: new Date(agora - 10 * diaMs).toISOString() },
        { id: 4, membro_id: '00000000-0000-0000-0000-00000000000a', tipo: 'termos', aceito: true, versao_texto: '1', registrado_em: new Date(agora - 5 * diaMs).toISOString() },
        { id: 5, membro_id: '00000000-0000-0000-0000-00000000000a', tipo: 'gravacao', aceito: false, versao_texto: '1', registrado_em: new Date(agora - 5 * diaMs).toISOString() },
        { id: 6, membro_id: '00000000-0000-0000-0000-00000000000a', tipo: 'transcricao', aceito: true, versao_texto: '1', registrado_em: new Date(agora - 5 * diaMs).toISOString() }
      ],
      livros: [
        {
          id: 1,
          slug: 'livro-exemplo-janeiro',
          titulo: 'Cadernos de Um Leitor (Exemplo)',
          autor: 'Autora de Demonstração',
          editora: 'Editora Exemplo',
          paginas: 240,
          ano_edicao: 2024,
          isbn: '9788535914849',
          capa_url: null,
          capa_fonte: null,
          sinopse: 'Exemplo de sinopse reescrita para visualização do layout da v1.0.0 antes da carga oficial dos livros do clube.',
          sinopse_fonte: 'Sinopse do clube, baseada na apresentação da Editora Exemplo.',
          link_amazon: 'https://www.amazon.com.br/',
          link_afiliado: false,
          semestre: '2027-1',
          ordem: 1,
          situacao: 'atual',
          publicado: true,
          atualizado_em: new Date(agora - 2 * diaMs).toISOString()
        },
        {
          id: 2,
          slug: 'livro-exemplo-fevereiro',
          titulo: 'Cartas de Fevereiro (Exemplo)',
          autor: 'Autor de Demonstração',
          editora: 'Editora Modelo',
          paginas: 192,
          ano_edicao: 2023,
          isbn: null,
          capa_url: null,
          capa_fonte: null,
          sinopse: 'Segundo livro de demonstração para testar a grade da biblioteca, a ordenação e a troca de livro do mês no painel.',
          sinopse_fonte: 'Sinopse do clube, baseada na apresentação da Editora Modelo.',
          link_amazon: null,
          link_afiliado: false,
          semestre: '2027-1',
          ordem: 2,
          situacao: 'planejado',
          publicado: true,
          atualizado_em: new Date(agora - 2 * diaMs).toISOString()
        }
      ],
      encontros: [
        {
          id: 1,
          livro_id: 1,
          inicio: '2027-01-30T23:00:00.000Z',
          duracao_min: 90,
          tipo: 'mensal_aberto',
          titulo: 'Encontro mensal de janeiro (Demo)',
          trecho: 'Leitura completa do livro de exemplo.',
          publicado: true
        },
        {
          id: 2,
          livro_id: 2,
          inicio: '2027-02-20T23:00:00.000Z',
          duracao_min: 60,
          tipo: 'extra_pagantes',
          titulo: 'Roda extra de fevereiro (Demo)',
          trecho: 'Capítulos 1 a 5.',
          publicado: true
        }
      ],
      encontros_link: [
        { encontro_id: 1, link_reuniao: 'https://meet.google.com/exemplo-demo' }
      ],
      calendario_leitura: [
        { id: 1, livro_id: 1, data_limite: '2027-01-15', ate: 'Capítulos 1 a 6', ate_pagina: 120, encontro_id: 1 },
        { id: 2, livro_id: 1, data_limite: '2027-01-29', ate: 'Conclusão do livro', ate_pagina: 240, encontro_id: 1 }
      ],
      leituras: [
        {
          membro_id: '00000000-0000-0000-0000-0000000000ad',
          livro_id: 1,
          situacao: 'lendo',
          pagina_atual: 120,
          iniciado_em: new Date(agora - 3 * diaMs).toISOString(),
          concluido_em: null,
          atualizado_em: new Date(agora - 1 * diaMs).toISOString()
        }
      ],
      registros_leitura: [
        { id: 1, membro_id: '00000000-0000-0000-0000-0000000000ad', livro_id: 1, pagina: 60, registrado_em: new Date(agora - 3 * diaMs).toISOString() },
        { id: 2, membro_id: '00000000-0000-0000-0000-0000000000ad', livro_id: 1, pagina: 120, registrado_em: new Date(agora - 1 * diaMs).toISOString() }
      ],
      posts: [
        {
          id: 1,
          slug: 'boas-vindas-demo',
          titulo: 'Boas-vindas ao clube (Exemplo)',
          resumo: 'Um recado de demonstração para testar o blog interno e o aviso de post novo.',
          corpo: '## Bem-vindo ao Eternos Leitores\n\nEste é um post de **demonstração local** em Markdown.\n\n- Tudo fica salvo no seu navegador.\n- Você pode editar ou criar novos posts em `/admin/blog.html`.',
          capa_url: null,
          midia_url: null,
          visibilidade: 'publico',
          publicado: true,
          publicado_em: new Date(agora - 2 * diaMs).toISOString(),
          autor_id: '00000000-0000-0000-0000-0000000000ad',
          criado_em: new Date(agora - 2 * diaMs).toISOString(),
          atualizado_em: new Date(agora - 2 * diaMs).toISOString()
        },
        {
          id: 2,
          slug: 'recado-membros-demo',
          titulo: 'Recado exclusivo para membros (Exemplo)',
          resumo: 'Post visível apenas quando você está logado como membro ou admin.',
          corpo: 'Conteúdo exclusivo para membros inscritos no clube.',
          capa_url: null,
          midia_url: null,
          visibilidade: 'membros',
          publicado: true,
          publicado_em: new Date(agora - 1 * diaMs).toISOString(),
          autor_id: '00000000-0000-0000-0000-0000000000ad',
          criado_em: new Date(agora - 1 * diaMs).toISOString(),
          atualizado_em: new Date(agora - 1 * diaMs).toISOString()
        }
      ],
      incorporacoes: []
    };
  }

  function lerDb() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    var init = dadosIniciais();
    salvarDb(init);
    return init;
  }

  function salvarDb(db) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch (_) {}
  }

  function proximoId(db) {
    db.ultimoId = (db.ultimoId || 100) + 1;
    return db.ultimoId;
  }

  function membroAtual(db) {
    if (db.perfilAtivo === 'visitante') return null;
    if (db.perfilAtivo === 'admin') {
      return db.membros.find(function (m) { return m.papel === 'admin'; }) || null;
    }
    return db.membros.find(function (m) { return m.papel === 'membro'; }) || null;
  }

  function ehAdmin(db) {
    var m = membroAtual(db);
    return Boolean(m && m.papel === 'admin');
  }

  function temAcessoExtras(db) {
    var cfgFim = (db.config.find(function (c) { return c.chave === 'fim_periodo_gratis'; }) || {}).valor || '2027-02-28';
    var hoje = new Date().toISOString().slice(0, 10);
    return hoje <= cfgFim;
  }

  function consentimentoAtualRows(db) {
    var mapa = {};
    db.consentimentos.forEach(function (c) {
      var k = c.membro_id + '::' + c.tipo;
      if (!mapa[k] || c.id > mapa[k].id) mapa[k] = c;
    });
    return Object.keys(mapa).map(function (k) { return clonar(mapa[k]); });
  }

  function filtrarVisibilidade(db, tabela, linhas) {
    var m = membroAtual(db);
    var admin = Boolean(m && m.papel === 'admin');
    var agora = Date.now();

    if (tabela === 'membros') {
      if (!m) return [];
      if (admin) return linhas;
      return linhas.filter(function (x) { return x.id === m.id; });
    }
    if (tabela === 'consentimentos' || tabela === 'consentimento_atual') {
      if (!m) return [];
      if (admin) return linhas;
      return linhas.filter(function (x) { return x.membro_id === m.id; });
    }
    if (tabela === 'livros') {
      return admin ? linhas : linhas.filter(function (x) { return x.publicado; });
    }
    if (tabela === 'encontros') {
      return admin ? linhas : linhas.filter(function (x) { return x.publicado; });
    }
    if (tabela === 'encontros_link') {
      if (!m) return [];
      if (admin) return linhas;
      var extras = temAcessoExtras(db);
      return linhas.filter(function (lk) {
        var enc = db.encontros.find(function (e) { return e.id === lk.encontro_id; });
        return enc && enc.publicado && (enc.tipo === 'mensal_aberto' || extras);
      });
    }
    if (tabela === 'calendario_leitura') {
      if (admin) return linhas;
      return linhas.filter(function (c) {
        var lv = db.livros.find(function (l) { return l.id === c.livro_id; });
        return lv && lv.publicado;
      });
    }
    if (tabela === 'leituras' || tabela === 'registros_leitura') {
      if (!m) return [];
      if (admin) return linhas;
      return linhas.filter(function (x) { return x.membro_id === m.id; });
    }
    if (tabela === 'posts') {
      if (admin) return linhas;
      var extrasOk = temAcessoExtras(db);
      return linhas.filter(function (p) {
        if (!p.publicado || !p.publicado_em || new Date(p.publicado_em).getTime() > agora) return false;
        if (p.visibilidade === 'publico') return true;
        if (p.visibilidade === 'membros') return Boolean(m);
        if (p.visibilidade === 'extras') return Boolean(m && extrasOk);
        return false;
      });
    }
    if (tabela === 'incorporacoes') {
      return admin ? linhas : linhas.filter(function (x) { return x.publicado; });
    }
    if (tabela === 'links_membros') {
      return m ? linhas : [];
    }
    if (tabela === 'admins_master') {
      return admin ? linhas : [];
    }
    return linhas;
  }

  function gerarSlugUnico(texto, lista, prefixo) {
    var base = String(texto || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || prefixo;
    var existentes = {};
    (lista || []).forEach(function (x) { if (x.slug) existentes[x.slug] = true; });
    var cand = base;
    var n = 2;
    while (existentes[cand]) {
      cand = base + '-' + n;
      n++;
    }
    return cand;
  }

  function inscritosPorOrigemRows(db) {
    if (!ehAdmin(db)) return [];
    var agora = Date.now();
    var d7 = 7 * 86400000;
    var d30 = 30 * 86400000;
    var mapa = {};
    (db.membros || []).forEach(function (m) {
      var orig = m.origem || 'nao_informado';
      if (!mapa[orig]) mapa[orig] = { origem: orig, total: 0, ultimos_7d: 0, ultimos_30d: 0 };
      mapa[orig].total += 1;
      var t = m.criado_em ? new Date(m.criado_em).getTime() : 0;
      if (agora - t <= d7) mapa[orig].ultimos_7d += 1;
      if (agora - t <= d30) mapa[orig].ultimos_30d += 1;
    });
    return Object.keys(mapa).map(function (k) { return mapa[k]; }).sort(function (a, b) { return b.total - a.total; });
  }

  function anexarRelacoes(db, selectStr, rows) {
    if (!selectStr || selectStr.indexOf('livros(') === -1) return rows;
    return rows.map(function (r) {
      var copia = clonar(r);
      var lv = db.livros.find(function (l) { return l.id === r.livro_id; }) || null;
      copia.livros = lv ? clonar(lv) : null;
      return copia;
    });
  }

  function validarHttps(url, nomeConstraint) {
    if (url && !/^https?:\/\//.test(url)) {
      return { code: '23514', message: 'violates check constraint "' + nomeConstraint + '"' };
    }
    if (url && url.indexOf('http://') === 0) {
      return { code: '23514', message: 'violates check constraint "' + nomeConstraint + '"' };
    }
    return null;
  }

  function criarQueryBuilder(tabela) {
    var op = 'select';
    var selectCols = '*';
    var payload = null;
    var upsertConflict = null;
    var filtros = [];
    var ordens = [];
    var limite = null;
    var modoSingle = null;

    function aplicarFiltros(rows) {
      return rows.filter(function (r) {
        return filtros.every(function (f) {
          var v = r[f.col];
          if (f.op === 'eq') return v === f.val;
          if (f.op === 'neq') return v !== f.val;
          if (f.op === 'gt') return v > f.val;
          if (f.op === 'gte') return v >= f.val;
          if (f.op === 'lte') return v <= f.val;
          if (f.op === 'is') return f.val === null ? (v === null || v === undefined) : v === f.val;
          return true;
        });
      });
    }

    function executar() {
      var db = lerDb();
      var admin = ehAdmin(db);
      var m = membroAtual(db);

      if (op === 'select') {
        var base = tabela === 'consentimento_atual'
          ? consentimentoAtualRows(db)
          : (tabela === 'inscritos_por_origem' ? inscritosPorOrigemRows(db) : clonar(db[tabela] || []));
        var visiveis = filtrarVisibilidade(db, tabela, base);
        var filtradas = aplicarFiltros(visiveis);
        if (ordens.length > 0) {
          filtradas.sort(function (a, b) {
            for (var i = 0; i < ordens.length; i++) {
              var o = ordens[i];
              var av = a[o.col];
              var bv = b[o.col];
              if (av === bv) continue;
              if (av === null || av === undefined) return o.asc ? -1 : 1;
              if (bv === null || bv === undefined) return o.asc ? 1 : -1;
              if (av < bv) return o.asc ? -1 : 1;
              return o.asc ? 1 : -1;
            }
            return 0;
          });
        }
        if (limite !== null) filtradas = filtradas.slice(0, limite);
        var comRelacoes = anexarRelacoes(db, selectCols, filtradas);
        if (modoSingle === 'single') {
          if (comRelacoes.length !== 1) return Promise.resolve({ data: null, error: { message: 'Registro não encontrado.' } });
          return Promise.resolve({ data: comRelacoes[0], error: null });
        }
        if (modoSingle === 'maybeSingle') {
          return Promise.resolve({ data: comRelacoes[0] || null, error: null });
        }
        return Promise.resolve({ data: comRelacoes, error: null });
      }

      var tabelasAdmin = ['livros', 'encontros', 'encontros_link', 'calendario_leitura', 'posts', 'incorporacoes', 'config', 'links_membros'];
      if (tabelasAdmin.indexOf(tabela) !== -1 && !admin) {
        if (op === 'insert' || op === 'upsert') {
          return Promise.resolve({ data: null, error: { code: '42501', message: 'new row violates row-level security policy' } });
        }
        return Promise.resolve({ data: [], error: null });
      }

      if (op === 'insert' || op === 'upsert') {
        var lista = Array.isArray(payload) ? clonar(payload) : [clonar(payload)];
        var inseridos = [];

        for (var i = 0; i < lista.length; i++) {
          var item = lista[i];
          if (tabela === 'consentimentos') {
            if (!m) return Promise.resolve({ data: null, error: { code: '42501', message: 'Sem login.' } });
            item.id = proximoId(db);
            item.registrado_em = new Date().toISOString();
            db.consentimentos.push(item);
            inseridos.push(item);
            continue;
          }
          if (tabela === 'livros') {
            if (!item.slug || !String(item.slug).trim()) {
              item.slug = gerarSlugUnico(item.titulo, db.livros, 'livro');
            }
            if (item.publicado && !item.capa_url) {
              return Promise.resolve({ data: null, error: { code: '23514', message: 'violates check constraint "livros_publicado_com_capa"' } });
            }
            var errCapa = validarHttps(item.capa_url, 'livros_capa_https');
            if (errCapa) return Promise.resolve({ data: null, error: errCapa });
            var errAmz = validarHttps(item.link_amazon, 'livros_amazon_https');
            if (errAmz) return Promise.resolve({ data: null, error: errAmz });
            if (item.isbn && !/^(?:[0-9]{9}[0-9X]|[0-9]{13})$/.test(item.isbn)) {
              return Promise.resolve({ data: null, error: { code: '23514', message: 'violates check constraint "livros_isbn_formato"' } });
            }
            if (db.livros.some(function (l) { return l.slug === item.slug; })) {
              return Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate key' } });
            }
            if (item.situacao === 'atual' && db.livros.some(function (l) { return l.situacao === 'atual'; })) {
              return Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate key livros_um_atual' } });
            }
            item.id = proximoId(db);
            item.atualizado_em = new Date().toISOString();
            db.livros.push(item);
            inseridos.push(item);
            continue;
          }
          if (tabela === 'encontros_link') {
            var errLk = validarHttps(item.link_reuniao, 'encontros_link_https');
            if (errLk) return Promise.resolve({ data: null, error: errLk });
            var existenteLk = db.encontros_link.findIndex(function (x) { return x.encontro_id === item.encontro_id; });
            if (existenteLk !== -1) db.encontros_link[existenteLk] = item;
            else db.encontros_link.push(item);
            inseridos.push(item);
            continue;
          }
          if (tabela === 'calendario_leitura' && op === 'upsert' && upsertConflict === 'livro_id,data_limite') {
            var idxCal = db.calendario_leitura.findIndex(function (c) {
              return c.livro_id === item.livro_id && c.data_limite === item.data_limite;
            });
            if (idxCal !== -1) {
              db.calendario_leitura[idxCal] = Object.assign({}, db.calendario_leitura[idxCal], item);
              inseridos.push(db.calendario_leitura[idxCal]);
            } else {
              item.id = proximoId(db);
              db.calendario_leitura.push(item);
              inseridos.push(item);
            }
            continue;
          }
          if (tabela === 'posts') {
            if (!item.slug || !String(item.slug).trim()) {
              item.slug = gerarSlugUnico(item.titulo, db.posts, 'post');
            }
            if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(item.slug || '')) {
              return Promise.resolve({ data: null, error: { code: '23514', message: 'violates check constraint "posts_slug_check"' } });
            }
            if (db.posts.some(function (p) { return p.slug === item.slug; })) {
              return Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate key' } });
            }
            item.id = proximoId(db);
            item.criado_em = new Date().toISOString();
            item.atualizado_em = new Date().toISOString();
            db.posts.push(item);
            inseridos.push(item);
            continue;
          }
          item.id = proximoId(db);
          db[tabela].push(item);
          inseridos.push(item);
        }

        salvarDb(db);
        if (modoSingle === 'single') return Promise.resolve({ data: clonar(inseridos[0]), error: null });
        return Promise.resolve({ data: clonar(inseridos), error: null });
      }

      if (op === 'update') {
        var alvos = aplicarFiltros(db[tabela] || []);
        var atualizados = [];
        for (var j = 0; j < alvos.length; j++) {
          var reg = alvos[j];
          if (tabela === 'membros') {
            if (!m || reg.id !== m.id) continue;
            ['nome', 'apelido', 'origem', 'origem_detalhe', 'aparece_ranking', 'boas_vindas_em', 'posts_vistos_em'].forEach(function (col) {
              if (Object.prototype.hasOwnProperty.call(payload, col)) reg[col] = payload[col];
            });
            atualizados.push(reg);
            continue;
          }
          if (tabela === 'livros') {
            var publicadoAlvo = Object.prototype.hasOwnProperty.call(payload, 'publicado') ? payload.publicado : reg.publicado;
            var capaAlvo = Object.prototype.hasOwnProperty.call(payload, 'capa_url') ? payload.capa_url : reg.capa_url;
            var pagAlvo = Object.prototype.hasOwnProperty.call(payload, 'paginas') ? payload.paginas : reg.paginas;
            if (publicadoAlvo && !capaAlvo) {
              return Promise.resolve({ data: null, error: { code: '23514', message: 'violates check constraint "livros_publicado_com_capa"' } });
            }
            var eCapa = validarHttps(payload.capa_url, 'livros_capa_https');
            if (eCapa) return Promise.resolve({ data: null, error: eCapa });
            var eAmz = validarHttps(payload.link_amazon, 'livros_amazon_https');
            if (eAmz) return Promise.resolve({ data: null, error: eAmz });
            if (payload.situacao === 'atual' && db.livros.some(function (l) { return l.situacao === 'atual' && l.id !== reg.id; })) {
              return Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate key livros_um_atual' } });
            }
            Object.assign(reg, payload, { atualizado_em: new Date().toISOString() });
            atualizados.push(reg);
            continue;
          }
          if (tabela === 'config') {
            if (reg.chave.indexOf('rede_') !== 0 && reg.chave.indexOf('youtube_') !== 0) continue;
            Object.assign(reg, payload);
            atualizados.push(reg);
            continue;
          }
          Object.assign(reg, payload);
          atualizados.push(reg);
        }
        salvarDb(db);
        if (modoSingle === 'single') return Promise.resolve({ data: clonar(atualizados[0] || null), error: null });
        return Promise.resolve({ data: clonar(atualizados), error: null });
      }

      if (op === 'delete') {
        var remover = aplicarFiltros(db[tabela] || []);
        var idsRemover = remover.map(function (r) { return r.id || r.encontro_id; });
        if (tabela === 'livros') {
          var emUso = remover.some(function (lv) {
            return db.encontros.some(function (e) { return e.livro_id === lv.id; }) ||
              db.leituras.some(function (lt) { return lt.livro_id === lv.id; });
          });
          if (emUso) {
            return Promise.resolve({ data: null, error: { code: '23503', message: 'violates foreign key constraint' } });
          }
        }
        db[tabela] = (db[tabela] || []).filter(function (r) {
          var chave = r.id || r.encontro_id;
          return idsRemover.indexOf(chave) === -1;
        });
        salvarDb(db);
        return Promise.resolve({ data: [], error: null });
      }

      return Promise.resolve({ data: [], error: null });
    }

    var builder = {
      select: function (cols) { if (op === 'select') selectCols = cols || '*'; return builder; },
      insert: function (dados) { op = 'insert'; payload = dados; return builder; },
      update: function (dados) { op = 'update'; payload = dados; return builder; },
      upsert: function (dados, opts) { op = 'upsert'; payload = dados; upsertConflict = opts && opts.onConflict; return builder; },
      delete: function () { op = 'delete'; return builder; },
      eq: function (col, val) { filtros.push({ op: 'eq', col: col, val: val }); return builder; },
      neq: function (col, val) { filtros.push({ op: 'neq', col: col, val: val }); return builder; },
      gt: function (col, val) { filtros.push({ op: 'gt', col: col, val: val }); return builder; },
      gte: function (col, val) { filtros.push({ op: 'gte', col: col, val: val }); return builder; },
      lte: function (col, val) { filtros.push({ op: 'lte', col: col, val: val }); return builder; },
      is: function (col, val) { filtros.push({ op: 'is', col: col, val: val }); return builder; },
      order: function (col, opts) { ordens.push({ col: col, asc: !opts || opts.ascending !== false }); return builder; },
      limit: function (n) { limite = n; return builder; },
      single: function () { modoSingle = 'single'; return executar(); },
      maybeSingle: function () { modoSingle = 'maybeSingle'; return executar(); },
      then: function (resolve, reject) { return executar().then(resolve, reject); },
      catch: function (reject) { return executar().catch(reject); }
    };
    return builder;
  }

  window.supabase = {
    createClient: function () {
      return {
        auth: {
          getSession: function () {
            var db = lerDb();
            var m = membroAtual(db);
            if (!m) return Promise.resolve({ data: { session: null }, error: null });
            var token = m.papel === 'admin' ? 'demo-admin-token' : 'demo-membro-token';
            return Promise.resolve({
              data: {
                session: {
                  access_token: token,
                  user: {
                    id: m.id,
                    email: m.email,
                    user_metadata: { full_name: m.nome }
                  }
                }
              },
              error: null
            });
          },
          signInWithOtp: function (opts) {
            var db = lerDb();
            db.otpEmailPendente = String((opts && opts.email) || '').trim().toLowerCase();
            salvarDb(db);
            return Promise.resolve({ data: {}, error: null });
          },
          verifyOtp: function (opts) {
            var db = lerDb();
            var email = String((opts && opts.email) || '').trim().toLowerCase();
            var token = String((opts && opts.token) || '').trim();
            if (!/^\d{6}$/.test(token)) {
              return Promise.resolve({ data: null, error: { message: 'Token invalid or expired' } });
            }
            var existente = db.membros.find(function (m) { return m.email === email; });
            if (!existente) {
              existente = {
                id: '00000000-0000-0000-0000-' + String(Date.now()).slice(-12),
                email: email,
                nome: '',
                apelido: '',
                origem: null,
                origem_detalhe: null,
                aparece_ranking: true,
                papel: 'membro',
                boas_vindas_em: null,
                criado_em: new Date().toISOString(),
                posts_vistos_em: null
              };
              db.membros.push(existente);
            }
            db.perfilAtivo = existente.papel === 'admin' ? 'admin' : 'membro';
            salvarDb(db);
            return Promise.resolve({ data: { user: { id: existente.id, email: existente.email } }, error: null });
          },
          signInWithOAuth: function () {
            var db = lerDb();
            db.perfilAtivo = 'membro';
            salvarDb(db);
            window.location.href = '/boas-vindas.html';
            return Promise.resolve({ data: {}, error: null });
          },
          signOut: function () {
            var db = lerDb();
            db.perfilAtivo = 'visitante';
            salvarDb(db);
            return Promise.resolve({ error: null });
          }
        },
        from: criarQueryBuilder,
        rpc: function (fn, params) {
          var db = lerDb();
          var m = membroAtual(db);
          if (fn === 'e_admin') {
            return Promise.resolve({ data: ehAdmin(db), error: null });
          }
          if (fn === 'definir_papel') {
            if (!m || !(db.admins_master || []).some(function (am) { return am.email.toLowerCase() === (m.email || '').toLowerCase(); })) {
              return Promise.resolve({ data: null, error: { code: '42501', message: 'Somente administradores master podem alterar papéis.' } });
            }
            var alvoId = params && params.p_membro_id;
            var novoPapel = params && params.p_papel;
            if (novoPapel !== 'admin' && novoPapel !== 'membro') {
              return Promise.resolve({ data: null, error: { message: 'Papel inválido.' } });
            }
            var membroAlvo = db.membros.find(function (x) { return x.id === alvoId; });
            if (!membroAlvo) return Promise.resolve({ data: null, error: { message: 'Membro não encontrado.' } });
            if ((db.admins_master || []).some(function (am) { return am.email.toLowerCase() === (membroAlvo.email || '').toLowerCase(); }) && novoPapel !== 'admin') {
              return Promise.resolve({ data: null, error: { message: 'Não é possível remover admin de um administrador master.' } });
            }
            membroAlvo.papel = novoPapel;
            salvarDb(db);
            return Promise.resolve({ data: null, error: null });
          }
          if (fn === 'definir_livro_do_mes') {
            if (!ehAdmin(db)) return Promise.resolve({ data: null, error: { code: '42501', message: 'Só a administração do clube troca o livro do mês.' } });
            var idAlvo = params && params.p_livro_id;
            var livroAlvo = db.livros.find(function (l) { return l.id === idAlvo; });
            if (!livroAlvo) return Promise.resolve({ data: null, error: { message: 'Livro não encontrado.' } });
            db.livros.forEach(function (l) {
              if (l.situacao === 'atual' && l.id !== idAlvo) l.situacao = 'lido';
            });
            livroAlvo.situacao = 'atual';
            livroAlvo.publicado = true;
            salvarDb(db);
            return Promise.resolve({ data: null, error: null });
          }
          if (fn === 'registrar_leitura') {
            if (!m) return Promise.resolve({ data: null, error: { message: 'Entre na sua conta para registrar a leitura.' } });
            var lv = db.livros.find(function (l) { return l.id === params.p_livro_id && l.publicado; });
            if (!lv) return Promise.resolve({ data: null, error: { message: 'Livro não encontrado.' } });
            var pag = params.p_pagina;
            if (pag === null || pag === undefined || pag < 0 || (lv.paginas && pag > lv.paginas)) {
              return Promise.resolve({ data: null, error: { message: 'Página fora do livro (0 a ' + (lv.paginas || '?') + ').' } });
            }
            var sit = params.p_situacao || (lv.paginas && pag === lv.paginas ? 'concluido' : 'lendo');
            var leitura = db.leituras.find(function (x) { return x.membro_id === m.id && x.livro_id === lv.id; });
            var agoraIso = new Date().toISOString();
            if (!leitura) {
              leitura = {
                membro_id: m.id,
                livro_id: lv.id,
                situacao: sit,
                pagina_atual: pag,
                iniciado_em: agoraIso,
                concluido_em: sit === 'concluido' ? agoraIso : null,
                atualizado_em: agoraIso
              };
              db.leituras.push(leitura);
            } else {
              leitura.situacao = sit;
              leitura.pagina_atual = pag;
              leitura.concluido_em = sit === 'concluido' ? (leitura.concluido_em || agoraIso) : null;
              leitura.atualizado_em = agoraIso;
            }
            var regs = db.registros_leitura.filter(function (r) { return r.membro_id === m.id && r.livro_id === lv.id; });
            var ultima = regs.length > 0 ? regs[regs.length - 1].pagina : null;
            if (ultima !== pag) {
              db.registros_leitura.push({
                id: proximoId(db),
                membro_id: m.id,
                livro_id: lv.id,
                pagina: pag,
                registrado_em: agoraIso
              });
            }
            salvarDb(db);
            return Promise.resolve({ data: clonar(leitura), error: null });
          }
          if (fn === 'excluir_minha_conta') {
            if (!m) return Promise.resolve({ data: null, error: { message: 'Entre na sua conta para excluí-la.' } });
            if (params.p_confirmacao !== 'EXCLUIR') return Promise.resolve({ data: null, error: { message: 'Digite EXCLUIR para confirmar.' } });
            if (m.papel === 'admin') return Promise.resolve({ data: null, error: { message: 'Conta de administração não se exclui pelo site.' } });
            db.membros = db.membros.filter(function (x) { return x.id !== m.id; });
            db.consentimentos = db.consentimentos.filter(function (x) { return x.membro_id !== m.id; });
            db.leituras = db.leituras.filter(function (x) { return x.membro_id !== m.id; });
            db.registros_leitura = db.registros_leitura.filter(function (x) { return x.membro_id !== m.id; });
            db.perfilAtivo = 'visitante';
            salvarDb(db);
            return Promise.resolve({ data: null, error: null });
          }
          return Promise.resolve({ data: null, error: null });
        },
        storage: {
          from: function () {
            return {
              upload: function (caminho, blob) {
                var db = lerDb();
                if (!ehAdmin(db)) {
                  return Promise.resolve({ data: null, error: { message: 'Só a administração pode enviar capas.' } });
                }
                return fetch('/__demo_upload?nome=' + encodeURIComponent(caminho), {
                  method: 'POST',
                  body: blob
                }).then(function (r) {
                  if (!r.ok) throw new Error('Falha no upload local.');
                  return { data: { path: caminho }, error: null };
                });
              },
              getPublicUrl: function (caminho) {
                return { data: { publicUrl: window.location.origin + '/__demo_capas/' + caminho } };
              }
            };
          }
        }
      };
    }
  };

  function montarBarraDemo() {
    var db = lerDb();
    var ativo = db.perfilAtivo || 'admin';
    var box = document.createElement('aside');
    box.setAttribute('aria-label', 'Controle do modo demonstração local');
    box.className = 'fixed bottom-20 lg:bottom-4 right-4 z-50 bg-light-surface-container-lowest border-2 border-gold-accent rounded-lg shadow-md p-2 flex flex-wrap items-center gap-1.5 text-light-on-surface';

    var titulo = document.createElement('span');
    titulo.className = 'font-label text-label-sm text-light-primary px-1.5';
    titulo.textContent = 'Demo local:';
    box.appendChild(titulo);

    [
      { id: 'admin', label: 'Admin' },
      { id: 'membro', label: 'Membro' },
      { id: 'visitante', label: 'Visitante' }
    ].forEach(function (op) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = op.label;
      btn.className = ativo === op.id
        ? 'px-2.5 py-1 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm'
        : 'px-2.5 py-1 rounded-full bg-light-surface-container text-light-on-surface font-label text-label-sm hover:bg-light-secondary-container';
      btn.addEventListener('click', function () {
        var atual = lerDb();
        atual.perfilAtivo = op.id;
        salvarDb(atual);
        window.location.reload();
      });
      box.appendChild(btn);
    });

    var btnReset = document.createElement('button');
    btnReset.type = 'button';
    btnReset.textContent = 'Resetar';
    btnReset.className = 'px-2 py-1 rounded-full border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant hover:text-light-primary';
    btnReset.addEventListener('click', function () {
      localStorage.removeItem(STORAGE_KEY);
      window.location.reload();
    });
    box.appendChild(btnReset);

    document.body.appendChild(box);
  }

  document.addEventListener('DOMContentLoaded', montarBarraDemo);
})();
