(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  function rotuloSituacao(sit) {
    if (sit === 'concluido') return 'Concluído';
    if (sit === 'abandonado') return 'Abandonado';
    if (sit === 'quero_ler') return 'Quero ler';
    return 'Em leitura';
  }

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaMinhaLeitura', function () {
      return {
        carregando: true,
        moduloAtivo: true,
        temSelo: false,
        leituras: [],
        registros: [],
        erro: '',

        init: function () {
          var self = this;
          Promise.all([
            EL.modulos.carregar(),
            EL.sessao.exigirBoasVindas()
          ]).then(function (res) {
            var ok = res[1];
            if (!ok) return;

            self.moduloAtivo = EL.modulos.ligado('leitura');
            if (!self.moduloAtivo || !EL.configurado || !EL.supabase || !EL.sessao.estado.usuario) {
              self.carregando = false;
              return;
            }
            return self.carregarTudo().then(function () {
              self.carregando = false;
            });
          }).catch(function (err) {
            self.erro = EL.traduzirErro(err);
            self.carregando = false;
          });
        },

        carregarTudo: function () {
          var self = this;
          var uid = EL.sessao.estado.usuario.id;
          return Promise.all([
            EL.supabase
              .from('leituras')
              .select('livro_id, situacao, pagina_atual, atualizado_em, livros(slug, titulo, autor, capa_url, paginas)')
              .eq('membro_id', uid)
              .order('atualizado_em', { ascending: false }),
            EL.supabase
              .from('registros_leitura')
              .select('id, livro_id, pagina, registrado_em, livros(slug, titulo, paginas)')
              .eq('membro_id', uid)
              .order('registrado_em', { ascending: false })
              .order('id', { ascending: false })
              .limit(50),
            EL.supabase.rpc('tem_acesso_extras'),
            EL.supabase
              .from('livros_pessoais')
              .select('id, titulo, autor, capa_url, capa_arquivo, paginas, situacao, pagina_atual, atualizado_em')
              .eq('membro_id', uid)
              .eq('situacao', 'lendo')
              .order('atualizado_em', { ascending: false }),
            EL.supabase
              .from('registros_pessoais')
              .select('id, livro_pessoal_id, pagina, registrado_em, livros_pessoais(titulo, paginas)')
              .eq('membro_id', uid)
              .order('registrado_em', { ascending: false })
              .order('id', { ascending: false })
              .limit(50)
          ]).then(function (dados) {
            var resLeituras = dados[0];
            var resReg = dados[1];
            var resSelo = dados[2];
            var resPessoais = dados[3];
            var resRegPessoais = dados[4];

            if (resLeituras.error) throw resLeituras.error;
            if (resReg.error) throw resReg.error;
            self.temSelo = Boolean(resSelo && !resSelo.error && resSelo.data === true);

            var pessoaisLista = (resPessoais && !resPessoais.error && Array.isArray(resPessoais.data)) ? resPessoais.data : [];
            var arquivos = pessoaisLista.filter(function (p) { return Boolean(p.capa_arquivo); }).map(function (p) { return p.capa_arquivo; });

            var assinarPromise = arquivos.length > 0
              ? EL.supabase.storage.from('capas-pessoais').createSignedUrls(arquivos, 3600).then(function (r) {
                  var mapa = {};
                  if (r && !r.error && Array.isArray(r.data)) {
                    r.data.forEach(function (it) {
                      if (it.path && it.signedUrl) mapa[it.path] = it.signedUrl;
                    });
                  }
                  return mapa;
                }).catch(function () { return {}; })
              : Promise.resolve({});

            return assinarPromise.then(function (mapaUrls) {
              var listaClube = (resLeituras.data || []).map(function (item) {
                var livro = item.livros || {};
                var total = livro.paginas || 0;
                var pct = EL.formato.porcentagemLeitura(item.pagina_atual, total);
                var resumo = total
                  ? ('pág. ' + item.pagina_atual + ' de ' + total + ' · ' + pct + '%')
                  : ('pág. ' + item.pagina_atual);
                return {
                  chave: 'clube-' + item.livro_id,
                  ehPessoal: false,
                  ehClube: true,
                  livroId: item.livro_id,
                  titulo: livro.titulo || 'Livro',
                  autor: livro.autor || '',
                  capaUrl: livro.capa_url || '',
                  temCapa: Boolean(livro.capa_url && String(livro.capa_url).trim()),
                  semCapa: !Boolean(livro.capa_url && String(livro.capa_url).trim()),
                  href: livro.slug ? ('/livro.html?l=' + encodeURIComponent(livro.slug)) : '/biblioteca.html',
                  paginaAtual: item.pagina_atual,
                  paginaInput: String(item.pagina_atual || 0),
                  maxPagina: total || 20000,
                  totalPaginas: total || 100,
                  temPaginas: total > 0,
                  porcentagem: pct,
                  porcentagemTexto: total > 0 ? (pct + '%') : '',
                  resumoTexto: resumo,
                  situacao: item.situacao,
                  situacaoTexto: rotuloSituacao(item.situacao),
                  podeRegistrarPessoal: false,
                  ordemMs: item.atualizado_em ? new Date(item.atualizado_em).getTime() : 0,
                  classeProgresso: item.situacao === 'concluido' ? 'el-progresso el-progresso-concluido' : 'el-progresso'
                };
              });

              var listaPessoal = pessoaisLista.map(function (p) {
                var total = p.paginas || 0;
                var pct = EL.formato.porcentagemLeitura(p.pagina_atual, total);
                var resumo = total
                  ? ('pág. ' + p.pagina_atual + ' de ' + total + ' · ' + pct + '%')
                  : ('pág. ' + p.pagina_atual);
                var capa = (p.capa_arquivo && mapaUrls[p.capa_arquivo]) ? mapaUrls[p.capa_arquivo] : (p.capa_url || '');
                return {
                  chave: 'pessoal-' + p.id,
                  ehPessoal: true,
                  ehClube: false,
                  livroId: p.id,
                  titulo: p.titulo || 'Livro',
                  autor: p.autor || '',
                  capaUrl: capa,
                  temCapa: Boolean(capa),
                  semCapa: !Boolean(capa),
                  href: '/minha-biblioteca.html',
                  paginaAtual: p.pagina_atual,
                  paginaInput: String(p.pagina_atual || 0),
                  maxPagina: total || 20000,
                  totalPaginas: total || 100,
                  temPaginas: total > 0,
                  porcentagem: pct,
                  porcentagemTexto: total > 0 ? (pct + '%') : '',
                  resumoTexto: resumo,
                  situacao: p.situacao,
                  situacaoTexto: rotuloSituacao(p.situacao),
                  podeRegistrarPessoal: self.temSelo,
                  ordemMs: p.atualizado_em ? new Date(p.atualizado_em).getTime() : 0,
                  classeProgresso: 'el-progresso'
                };
              });

              var unidas = listaClube.concat(listaPessoal);
              unidas.sort(function (a, b) { return b.ordemMs - a.ordemMs; });
              self.leituras = unidas;

              var regClube = (resReg.data || []).map(function (r) {
                var livro = r.livros || {};
                var pct = EL.formato.porcentagemLeitura(r.pagina, livro.paginas || 0);
                return {
                  chave: 'rc-' + r.id,
                  ehPessoal: false,
                  titulo: (livro.titulo || 'Livro') + ' · pág. ' + r.pagina,
                  dataTexto: EL.formato.dataHoraRegistro(r.registrado_em),
                  ordemMs: r.registrado_em ? new Date(r.registrado_em).getTime() : 0,
                  porcentagemTexto: (livro.paginas ? (pct + '%') : '')
                };
              });

              var regPessoalRaw = (resRegPessoais && !resRegPessoais.error && Array.isArray(resRegPessoais.data)) ? resRegPessoais.data : [];
              var regPessoal = regPessoalRaw.map(function (r) {
                var livro = r.livros_pessoais || {};
                var pct = EL.formato.porcentagemLeitura(r.pagina, livro.paginas || 0);
                return {
                  chave: 'rp-' + r.id,
                  ehPessoal: true,
                  titulo: (livro.titulo || 'Livro') + ' · pág. ' + r.pagina,
                  dataTexto: EL.formato.dataHoraRegistro(r.registrado_em),
                  ordemMs: r.registrado_em ? new Date(r.registrado_em).getTime() : 0,
                  porcentagemTexto: (livro.paginas ? (pct + '%') : '')
                };
              });

              var regs = regClube.concat(regPessoal);
              regs.sort(function (a, b) { return b.ordemMs - a.ordemMs; });
              self.registros = regs.slice(0, 50);
            });
          });
        },

        registrarPessoal: function () {
          var item = this.item;
          if (!item || !item.ehPessoal) return;
          var self = this;
          self.erro = '';
          var pag = parseInt(item.paginaInput, 10);
          if (isNaN(pag) || pag < 0) pag = Number(item.paginaAtual) || 0;
          if (item.temPaginas && pag > item.maxPagina) pag = item.maxPagina;
          EL.supabase.rpc('registrar_leitura_pessoal', {
            p_id: item.livroId,
            p_pagina: pag,
            p_situacao: null
          }).then(function (res) {
            if (res.error) {
              self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
              return;
            }
            return self.carregarTudo();
          }).catch(function () {
            self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
          });
        },

        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; },
        temLeituras: function () { return !this.carregando && this.moduloAtivo && this.leituras.length > 0; },
        mostrarVazio: function () { return !this.carregando && this.moduloAtivo && !this.erro && this.leituras.length === 0; },
        temRegistros: function () { return !this.carregando && this.moduloAtivo && this.registros.length > 0; },
        temErro: function () { return Boolean(this.erro); }
      };
    });
  });
})();
