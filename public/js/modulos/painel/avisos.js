(function () {
  'use strict';

  var EL = window.EL = window.EL || {};

  document.addEventListener('alpine:init', function () {
    Alpine.data('paginaAdminAvisos', function () {
      return {
        carregando: true,
        permitido: false,
        moduloAtivo: true,
        titulo: '',
        texto: '',
        url: '/',
        paginas: [
          { valor: '/', rotulo: 'Início' },
          { valor: '/biblioteca.html', rotulo: 'Leituras do Clube' },
          { valor: '/calendario.html', rotulo: 'Calendário' },
          { valor: '/blog.html', rotulo: 'Novidades' }
        ],
        totalAparelhos: 0,
        confirmando: false,
        enviando: false,
        mensagem: '',
        erro: '',

        init: function () {
          var self = this;
          EL.admin.exigirAdmin().then(function (st) {
            if (st.redirecionado) return;
            self.moduloAtivo = st.moduloAtivo;
            self.permitido = st.permitido;
            if (!st.permitido || !EL.supabase) {
              self.carregando = false;
              return;
            }
            return Promise.all([
              EL.supabase.rpc('contar_aparelhos'),
              EL.supabase.from('livros').select('titulo, slug').eq('publicado', true).order('ordem', { ascending: true }),
              EL.supabase.from('posts').select('titulo, slug').eq('publicado', true).eq('visibilidade', 'publico').order('publicado_em', { ascending: false }).limit(20)
            ]).then(function (res) {
              if (res[0] && !res[0].error) {
                self.totalAparelhos = Number(res[0].data) || 0;
              }
              var extras = [];
              if (res[1] && !res[1].error && Array.isArray(res[1].data)) {
                res[1].data.forEach(function (l) {
                  if (l.slug) extras.push({ valor: '/livro.html?l=' + encodeURIComponent(l.slug), rotulo: 'Livro: ' + l.titulo });
                });
              }
              if (res[2] && !res[2].error && Array.isArray(res[2].data)) {
                res[2].data.forEach(function (p) {
                  if (p.slug) extras.push({ valor: '/post.html?p=' + encodeURIComponent(p.slug), rotulo: 'Post: ' + p.titulo });
                });
              }
              self.paginas = self.paginas.concat(extras);
              self.carregando = false;
            });
          }).catch(function () {
            self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
            self.carregando = false;
          });
        },

        pedirConfirmacao: function () {
          var self = this;
          self.erro = '';
          self.mensagem = '';
          if (!self.titulo.trim() || !self.texto.trim()) {
            self.erro = 'Preencha título e texto.';
            return;
          }
          EL.supabase.rpc('contar_aparelhos').then(function (r) {
            if (!r.error) self.totalAparelhos = Number(r.data) || 0;
            if (self.totalAparelhos <= 0) {
              self.erro = 'Nenhum aparelho com avisos ativados.';
              return;
            }
            self.confirmando = true;
          }).catch(function () {
            self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
          });
        },

        cancelarConfirmacao: function () {
          this.confirmando = false;
        },

        enviarConfirmado: function () {
          var self = this;
          self.enviando = true;
          self.erro = '';
          self.mensagem = '';

          var token = '';
          EL.supabase.auth.getSession().then(function (sessRes) {
            token = sessRes && sessRes.data && sessRes.data.session ? sessRes.data.session.access_token : '';
            return EL.supabase.rpc('registrar_aviso', {
              p_titulo: self.titulo.trim(),
              p_texto: self.texto.trim(),
              p_url: self.url || '/'
            });
          }).then(function (res) {
            if (res.error || !Array.isArray(res.data) || res.data.length === 0) {
              throw new Error('registrar_aviso');
            }
            var avisoId = res.data[0].aviso_id;
            var totalEnviados = 0;

            function enviarProximoLote() {
              return fetch('/api/avisos/enviar', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: token ? ('Bearer ' + token) : ''
                },
                body: JSON.stringify({ aviso: avisoId, limite: 40 })
              }).then(function (r) {
                return r.json().catch(function () { return {}; }).then(function (d) {
                  if (!r.ok) throw new Error('envio');
                  totalEnviados += Number(d.enviados) || 0;
                  if (d.fim) return totalEnviados;
                  return enviarProximoLote();
                });
              });
            }

            return enviarProximoLote();
          }).then(function (total) {
            self.enviando = false;
            self.confirmando = false;
            self.mensagem = 'Aviso enviado para ' + total + ' aparelhos.';
            self.titulo = '';
            self.texto = '';
          }).catch(function () {
            self.enviando = false;
            self.confirmando = false;
            self.erro = 'Não deu para salvar agora. Tente de novo em instantes.';
          });
        },

        aparelhosTexto: function () { return this.totalAparelhos + ' aparelhos'; },
        perguntaConfirmacao: function () { return 'Enviar para ' + this.totalAparelhos + ' aparelhos?'; },
        botaoDesligado: function () { return this.totalAparelhos <= 0 || this.enviando; },
        naoConfirmando: function () { return !this.confirmando; },
        negado: function () { return !this.carregando && this.moduloAtivo && !this.permitido; },
        moduloDesligado: function () { return !this.carregando && !this.moduloAtivo; },
        temErro: function () { return Boolean(this.erro); },
        temMensagem: function () { return Boolean(this.mensagem); }
      };
    });
  });
})();
