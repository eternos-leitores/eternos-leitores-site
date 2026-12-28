(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  function rotuloSituacao(sit) {
    if (sit === 'concluido') return 'Concluído';
    if (sit === 'abandonado') return 'Abandonado';
    return 'Em leitura';
  }

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaMinhaLeitura', function () {
      return {
        carregando: true,
        moduloAtivo: true,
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
                .limit(50)
            ]).then(function (dados) {
              var resLeituras = dados[0];
              var resReg = dados[1];
              if (resLeituras.error) throw resLeituras.error;
              if (resReg.error) throw resReg.error;

              self.leituras = (resLeituras.data || []).map(function (item) {
                var livro = item.livros || {};
                var total = livro.paginas || 0;
                var pct = EL.formato.porcentagemLeitura(item.pagina_atual, total);
                var resumo = total
                  ? ('pág. ' + item.pagina_atual + ' de ' + total + ' · ' + pct + '%')
                  : ('pág. ' + item.pagina_atual);
                return {
                  livroId: item.livro_id,
                  titulo: livro.titulo || 'Livro',
                  autor: livro.autor || '',
                  capaUrl: livro.capa_url || '',
                  temCapa: Boolean(livro.capa_url && String(livro.capa_url).trim()),
                  semCapa: !Boolean(livro.capa_url && String(livro.capa_url).trim()),
                  href: livro.slug ? ('/livro.html?l=' + encodeURIComponent(livro.slug)) : '/biblioteca.html',
                  paginaAtual: item.pagina_atual,
                  totalPaginas: total || 100,
                  temPaginas: total > 0,
                  porcentagem: pct,
                  porcentagemTexto: total > 0 ? (pct + '%') : '',
                  resumoTexto: resumo,
                  situacao: item.situacao,
                  situacaoTexto: rotuloSituacao(item.situacao),
                  ehConcluido: item.situacao === 'concluido',
                  classeProgresso: item.situacao === 'concluido' ? 'el-progresso el-progresso-concluido' : 'el-progresso'
                };
              });

              self.registros = (resReg.data || []).map(function (r) {
                var livro = r.livros || {};
                var pct = EL.formato.porcentagemLeitura(r.pagina, livro.paginas || 0);
                return {
                  id: r.id,
                  titulo: (livro.titulo || 'Livro') + ' · pág. ' + r.pagina,
                  dataTexto: EL.formato.dataHoraRegistro(r.registrado_em),
                  porcentagemTexto: (livro.paginas ? (pct + '%') : '')
                };
              });

              self.carregando = false;
            });
          }).catch(function (err) {
            self.erro = EL.traduzirErro(err);
            self.carregando = false;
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
