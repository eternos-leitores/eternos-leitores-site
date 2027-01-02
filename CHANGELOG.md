# Histórico de alterações — Eternos Leitores

## [1.25.3] - 2027-01-02

### Corrigido
- **Hashes adicionais do Mercado Pago no CSP** (`public/_headers`, apenas em `/assinar` e `/perfil`): adicionados `'sha256-Zu9+qgbVdGfXYdWT3vfbvdCZY5qYD11KImEPBruppcI='` (`security.js`) e `'sha256-np56geAXUw0EKlrAgUV+qkgjJgLohd/goSIrwbJlfe4='` (`sdk.mercadopago.com/js/v2`) em `script-src`, mantendo os anteriores. CSP global (`/*`) inalterada.

## [1.25.2] - 2027-01-02

### Adicionado / Corrigido
- **Device ID do Mercado Pago (`X-Meli-Session-Id`) para antifraude** (`public/assinar.html`, `public/perfil.html`, `public/js/nucleo/mp-cartao.js`, `public/js/assinar.js`, `public/js/modulos/perfil.js`, `src/api/mp.js`, `public/_headers`, Parte 3.35, itens 2, 4 e 6, revisão 88):
  - Carrega `https://www.mercadopago.com/v2/security.js` (`view="checkout"` em `/assinar`, `view="home"` em `/perfil`, `output="deviceId"`).
  - Envia `device_id` (validado: 8–200 chars `[A-Za-z0-9\-_:.]`) em `/api/mp/assinar` e `/api/mp/trocar-cartao`; o Worker encaminha no cabeçalho `X-Meli-Session-Id` ao Mercado Pago e registra no log apenas `device_id: sim` ou `não`.
  - CSP apenas de `/assinar` e `/perfil`: adicionados `https://www.mercadopago.com` e o hash `'sha256-9RY84ewIt7O8KpxyOpe64Mvofiive/XfTHGhA+0Vsts='` (ao lado do anterior) em `script-src`.
- **Detecção de conta apagada ou removida** (`public/js/nucleo/sessao.js`, Parte 3.35, item 13, revisão 88): ao abrir com sessão salva, chama `supabase.auth.getUser()`; se retornar `401`/`403` ou usuário inexistente, faz `signOut({ scope: 'local' })`, limpa `el_depois` e redireciona para `/conheca`. Erros de rede/`5xx` não desconectam a sessão. Sem migração nova.

## [1.25.1] - 2027-01-02

### Corrigido / Alterado
- **Botões dos dois cartões da `/conheca`** (`public/conheca.html`, `public/js/conheca.js`, Parte 3.22, itens 5 e 6, revisão 87):
  - O botão do cartão pago não depende mais do campo `link` (removido pela `0035`) e passa a aparecer sempre que o lote é `1` ou `2`.
  - No cartão pago, a dica *"Inscreva-se primeiro e depois assine…"* saiu; quem não entrou vê **"Inscreva-se gratuitamente"** (leva a `/entrar.html?depois=assinar`) e quem entrou vê **"Quero ser Eterno Leitor"** (leva a `/assinar`).
  - No cartão gratuito, o botão passou de *"Inscrever-me gratuitamente"* para **"Inscreva-se gratuitamente"**. Sem migração nova.

## [1.25.0] - 2027-01-02

### Adicionado (revisão 86 — substitui a 85, sem diagnóstico temporário)
- **Teste fechado em produção** (`src/api/mp.js`, `public/js/assinar.js`, Parte 3.35, item 1, revisão 86):
  - `GET /api/mp/disponivel` só retorna `{ api: true }` em produção se `rpc('minha_assinatura_aberta')` também retornar `true` (contas liberadas em `assinatura_liberada` ou `config.assinaturas_abertas = 'sim'`). Contas não liberadas veem apenas a mensagem de espera na `/assinar` e no Perfil.
  - `POST /api/mp/reservar` trata o erro `assinaturas_fechadas` (`403`) exibindo a mesma mensagem de espera.
- **Devolução pendente na desistência** (`src/api/mp.js`, `src/api/avisos-admin.js`, `public/js/modulos/perfil.js`, `public/js/modulos/painel/inscritos.js`, Parte 3.35, item 9, revisão 86):
  - Quando o Mercado Pago recusa o `POST /refunds` com `4xx` (exceto `429`) e a assinatura já está cancelada, o Worker chama `rpc('desistencia_pendente')`, registra `desistir: pendente <status> <error> <cause[].code>`, dispara avisos à administração e responde `200 { pendente: true }`.
  - Falha no `PUT /preapproval` ou falha passageira (`429`, `5xx`, rede) continua liberando nova tentativa (`desistencia_falhou`) e retornando `502`.
  - Cron `"*/5 * * * *"` consulta `rpc('devolucoes_pendentes')` e conclui automaticamente (`concluir_desistencia`) quando `GET /v1/payments/<id>` retorna `refunded`.
  - Novos avisos `devolucao_pendente`: e-mail ao clube (sem dados pessoais) e Web Push aos admins (com nome e valor).
  - Painel de Inscritos exibe **"Devolução pendente"** sem botões de selo nem *"Remover inscrito"* (só *"Conferir no Mercado Pago"*).
- **`public/favicon.ico`** (16×16 e 32×32) gerado a partir de `public/img/app/icone-192.png`.
- **Migração `0039_teste_fechado_devolucao_pendente.sql`** e teste `teste_teste_fechado_local.sql` (4 `ERROR` esperados).

### Removido / Corrigido
- **Diagnóstico temporário da devolução removido** (`src/api/mp.js`): sem logs de corpo de erro, prefixo/tamanho de token ou retorno de erro do MP ao navegador; permanecem apenas os logs curtos `desistir:` das revisões 84 e 85/86.
- **Perfil com `devolvida` e `devolucao_pendente`** (`public/js/modulos/perfil.js`): exibe *"Assinatura cancelada com devolução."* / *"Assinatura cancelada. A devolução está a caminho."*, mantém o convite e o botão *"Quero ser Eterno Leitor"* (quando disponível) e oculta o botão de desistência.

## [1.24.2] - 2027-01-01

### Corrigido
- **Diagnóstico e fluxo da desistência em 7 dias** (`src/api/mp.js`, Parte 3.35, item 9, revisão 84):
  - Log curto (`console.log`) em cada passo, sem dados pessoais nem token: `desistir: iniciar <ok|erro>`, `desistir: preapproval GET <status HTTP> <status>`, `desistir: preapproval PUT <status HTTP|pulado>`, `desistir: pagamento GET <status HTTP> <status>`, `desistir: refund POST <status HTTP> <error> <cause[].code>` e `desistir: concluir <ok|erro>`.
  - Confere `GET /v1/payments/<payment_id>` antes do `POST /refunds`: se já estiver `refunded`, pula o `POST` e conclui direto; se não estiver `approved`, libera a trava e retorna `502`.
  - Mantém o cancelamento apenas quando o status não é `cancelled` e trata respostas `400`/`409` de pagamento já devolvido como sucesso. Sem migração, sem texto novo e sem segredo novo.

## [1.24.1] - 2027-01-01

### Corrigido
- **Avisos para a administração sem espera** (`src/api/mp.js`, `src/worker.js`, Parte 3.35, item 7, e Parte 3.36, item 3, revisão 83):
  - `POST /api/mp/cancelar` e `POST /api/mp/trocar-cartao` agora disparam `processarAvisosAdmin(env)` via `ctx.waitUntil`, sem atrasar a resposta ao Perfil.
  - `conferirPendentesMp` (Cron `"*/5 * * * *"`) agora **sempre** lê e processa a fila `avisos_admin`, mesmo quando não há assinatura pendente — garantindo que nenhum aviso espere mais de 5 minutos. Sem migração, sem texto novo e sem segredo novo.

## [1.24.0] - 2027-01-01

### Adicionado (revisões 81 e 82 juntas)
- **Avisos para a administração** (`src/api/avisos-admin.js`, `src/api/avisos.js`, `src/worker.js`, `public/js/nucleo/sessao.js`, Parte 3.36, revisão 81):
  - Envio de e-mail ao clube (`clube.eternosleitores@gmail.com`) via **Resend** (sem nome, apelido, origem nem e-mail de ninguém) e **Web Push** aos aparelhos das contas admin (com nome e apelido) para: nova inscrição, primeiro pagamento aprovado, assinatura cancelada, cobrança recusada e desistência com devolução (prefixo `[Teste] ` para contas de teste).
  - Nova rota `POST /api/avisos-admin/agora` (disparada ao concluir as boas-vindas, máx. 1x/min por pessoa) e processamento automático após webhooks, conferências, desistência e crons.
- **Desistência em 7 dias com devolução integral** (`src/api/mp.js`, `src/worker.js`, `public/perfil.html`, `public/js/modulos/perfil.js`, Parte 3.35, item 9, revisão 82):
  - Nova rota `POST /api/mp/desistir`: cancela a assinatura se ainda não estiver `cancelled`, pede devolução integral (`POST /v1/payments/<payment_id>/refunds` com `X-Idempotency-Key: el-desiste-<assinatura_id>`) e conclui no banco (`rpc('concluir_desistencia')`: selo e marca de fundador saem na hora, status `devolvida`).
  - No Perfil, botão *"Desistir e receber o valor de volta"* (uma vez por pessoa, também se já cancelou dentro dos 7 dias) e exibição de *"Assinatura cancelada com devolução."*
- **Remover inscrito no painel** (`public/admin/inscritos.html`, `public/js/modulos/painel/inscritos.js`, Parte 3.10, revisão 82):
  - Botão *"Remover inscrito"* apenas para membros comuns sem assinatura em andamento (nunca própria conta, admin ou master), com escolha obrigatória do motivo (`Conta sem uso`, `Comportamento inadequado`, `Outro`) e bloqueio opcional do e-mail (apenas hash).
  - Tela de entrada trata erro `email_bloqueado` exibindo *"Não foi possível concluir a inscrição com este e-mail."*
- **Conferência automática das assinaturas pendentes** (`src/api/mp.js`, `src/worker.js`, `wrangler.jsonc`, `public/js/assinatura-obrigado.js`, `public/js/modulos/perfil.js`, Parte 3.35, itens 5, 6 e 7, revisão 82):
  - Nova rota `POST /api/mp/minha-conferencia`: chamada ao abrir `/assinatura-obrigado` e a cada 60 s (até 10x) enquanto pendente, e uma vez ao abrir `/perfil` se pendente.
  - Novo cron `"*/5 * * * *"` (4 crons no total) chamando `rpc('pendentes_para_conferir', { p_origem: 'cron' })` para pendentes das últimas 48h.
  - Fallback seguro no webhook `POST /api/mp/notificacao`: chaves verificadas só quando preenchidas; se `x-signature` falhar, estiver ausente ou `ts` expirar, responde `401`, registra apenas `aviso_mp_recusado` + tipo, e dispara `conferirPendentesMp(env, 'aviso')` sem usar nenhum dado do aviso (máx. 1x/min).
- **Migrações `0037_avisos_para_admin.sql` e `0038_desistencia_remover_conferir.sql`** e testes `teste_avisos_para_admin_local.sql` (5 ERROR) e `teste_desistencia_remover_local.sql` (7 ERROR).

### Alterado
- **Botões de selo em Inscritos conforme assinatura** (`public/admin/inscritos.html`, `public/js/modulos/painel/inscritos.js`, Parte 3.10, revisão 81): com assinatura em andamento, só *"Conferir no Mercado Pago"*; sem assinatura e com selo válido, *"Renovar selo"* e *"Tirar selo"*; sem assinatura e sem selo, *"Liberar selo"*. Coluna *Assinatura* exibe também *"Devolvida"*.
- **Termo do clube versão 10** (`public/termo.html`, Parte 3.18, revisão 82): acrescentada a frase sobre remoção de contas pela administração.
- **`/conheca`** (`public/conheca.html`, revisão 82): resposta de *"Posso cancelar a assinatura?"* atualizada para incluir a desistência com devolução em até 7 dias.
- **Diagnóstico** (`/api/diagnostico`): inclui presença de `resend_api_key`.

## [1.23.0] - 2027-01-01

### Adicionado
- **Botão *"Conferir no Mercado Pago"* em Inscritos** (`src/api/mp.js`, `src/worker.js`, `public/admin/inscritos.html`, `public/js/modulos/painel/inscritos.js`, Parte 3.35, item 10, revisão 80): nova rota `POST /api/mp/conferir` (só admin, validada no banco via `rpc('preapproval_do_membro')`) que consulta `GET /preapproval/<id>` e `GET /authorized_payments/search?preapproval_id=<id>` e atualiza o banco/selo na hora, com espera de 30 s por inscrito.
- **Migração `0036_admin_so_pelo_supabase.sql`** e teste `teste_admin_so_supabase_local.sql` (revisão 80): fecha `definir_papel` para a API (admin muda só pelo SQL Editor) e cria `preapproval_do_membro` (só admin).

### Alterado
- **Admin só pelo Supabase** (`public/admin/inscritos.html`, `public/js/modulos/painel/inscritos.js`, Parte 3.10, revisão 80): removidos os botões *"Tornar admin"* e *"Tirar admin"* e qualquer chamada a `definir_papel` no site.
- **E-mail pré-preenchido no formulário do cartão** (`src/api/mp.js`, `public/js/nucleo/mp-cartao.js`, `public/js/assinar.js`, `public/js/modulos/perfil.js`, Parte 3.35, item 2, revisão 80): `/api/mp/reservar` e `/api/mp/disponivel` devolvem `email` (da inscrição, ou `MP_EMAIL_COMPRADOR_TESTE` no teste) e o Card Payment Brick recebe `initialization.payer.email`, ocultando automaticamente o campo de e-mail. O Worker continua ignorando qualquer e-mail vindo do navegador.
- **Perfil com assinatura em andamento** (`public/perfil.html`, `public/js/modulos/perfil.js`, Parte 3.35, item 9, revisão 80): com assinatura `pendente`, `ativa`, `pausada` ou `recusada`, o cartão do selo não mostra mais o convite nem o botão *"Quero ser Eterno Leitor"*; `pendente` exibe *"Recebemos sua assinatura. Seu selo é liberado assim que o Mercado Pago aprovar o pagamento."*

## [1.22.1] - 2027-01-01

### Corrigido
- **CSP da `/assinar` e do `/perfil` para o Card Payment Brick** (`public/_headers`, Parte 3.35, item 2, revisão 79):
  - `connect-src` passa a incluir `https://http2.mlstatic.com` e `https://*.mlstatic.com` (o Brick baixa arquivos de texto `i18n/pt/cardPayment/index.json` desse domínio; sem isso, `Bricks.create` falhava).
  - `script-src` passa a incluir apenas o hash `'sha256-3foGhuZNwpvraFcMI7DlnBO6kUHtN64i9p55r2UmybQ='` do script inline injetado pelo SDK do Mercado Pago (verificado que não há `<script>` inline nem `on*=` em `assinar.html` ou `perfil.html`). **Nota:** este hash precisará ser atualizado se o Mercado Pago alterar o script. Sem `'unsafe-inline'` nem `'unsafe-eval'` em `script-src`.
  - `style-src` mantém `'unsafe-inline'` apenas nessas duas páginas porque o Card Payment Brick injeta estilos inline; `img-src` e `font-src` incluem `https://http2.mlstatic.com` e `https://*.mlstatic.com`.
  - A CSP global (`/*`) permanece inalterada.

## [1.22.0] - 2027-01-01

### Alterado (substitui a revisão 77)
- **Checkout transparente com cartão no próprio site** (`src/api/mp.js`, `public/js/nucleo/mp-cartao.js`, `public/assinar.html`, `public/js/assinar.js`, `public/_headers`, Parte 3.35, revisão 78):
  - Os campos de cartão vêm do SDK oficial do Mercado Pago (`https://sdk.mercadopago.com/js/v2`, **Card Payment Brick**, carregado dinamicamente só em `/assinar` e `/perfil`), para que quem assina **não precise ter conta no Mercado Pago** e o número do cartão nunca passe pelo site.
  - CSP em `public/_headers` mantida intacta em `/*` e liberada **apenas** em `/assinar`, `/assinar.html`, `/perfil` e `/perfil.html` (via `! Content-Security-Policy` seguido dos domínios do Mercado Pago).
  - `GET /api/mp/disponivel` exige `MP_SEGREDO`, `MP_ACCESS_TOKEN_TESTE`, `MP_PUBLIC_KEY_TESTE` e `MP_EMAIL_COMPRADOR_TESTE` para contas de teste (ou `MP_SEGREDO`, `MP_ACCESS_TOKEN` e `MP_PUBLIC_KEY` para produção) e retorna também a `public_key` do ambiente.
  - `POST /api/mp/reservar` reserva a vaga (ou devolve a reserva viva de 30 min) e entrega `assinatura_id`, `valor`, `lote` e `public_key`.
  - `POST /api/mp/assinar` chama `rpc('iniciar_pagamento')` (trava contra envio duplo), cria a assinatura já com `status: "authorized"`, `card_token_id` e `X-Idempotency-Key: el-<assinatura_id>-<tentativa>`, usando `MP_EMAIL_COMPRADOR_TESTE` no ambiente de teste. Em recusa 4xx de cartão, chama `rpc('pagamento_recusado')` para liberar nova tentativa na mesma reserva e recria o formulário.
  - Removido completamente o caminho antigo do link fixo em `/assinar` e o aviso de e-mail diferente em `/assinatura-obrigado`. Sem variáveis do ambiente da conta, `/assinar` exibe só a mensagem de espera.
- **Trocar cartão e cancelar assinatura direto no Perfil** (`src/api/mp.js`, `src/worker.js`, `public/perfil.html`, `public/js/modulos/perfil.js`, revisão 78):
  - `POST /api/mp/trocar-cartao`: consulta `rpc('minha_preapproval')` com o token da sessão e envia `PUT /preapproval/<id>` com `{ card_token_id }`.
  - `POST /api/mp/cancelar`: consulta `rpc('minha_preapproval')` com o token da sessão e envia `PUT /preapproval/<id>` com `{ status: "cancelled" }`, mantendo o selo até o fim do período pago.
  - Botão *"Quero ser Eterno Leitor"* no Perfil agora depende de `/api/mp/disponivel` (não mais de `vagas_publicas().link`, que agora é sempre vazio).
- **Migração `0035_assinaturas_mercado_pago.sql`** e teste `teste_assinaturas_mp_local.sql` atualizados para a revisão 78 (colunas `tentativas` e `tentando_ate`, funções `iniciar_pagamento`, `pagamento_recusado` e `minha_preapproval`, limpeza dos links fixos antigos em `config` e `vagas_publicas().link = null`).
- **`/conheca`** (`public/conheca.html`, revisão 78): resposta de *"Posso cancelar a assinatura?"* atualizada para *"Pode, quando quiser, no seu perfil do site."* e nova pergunta *"Apareceu uma cobrança pequena no meu cartão ao assinar?"*.
- **Diagnóstico** (`/api/diagnostico` em `src/worker.js`): passa a informar presença de `mp_public_key_teste`, `mp_public_key_producao` e `mp_email_comprador_teste`.

### Conferido na documentação oficial do Mercado Pago
- `Card Payment Brick` (`@mercadopago/sdk-js` v2): requer `script-src` (`sdk.mercadopago.com`, `http2.mlstatic.com`), `connect-src` (`api.mercadopago.com`, `*.mercadopago.com`, `api.mercadolibre.com`, `*.mercadolibre.com`), `frame-src` (`*.mercadopago.com`, `*.mercadolibre.com`, `*.mercadolivre.com`), `img-src` (`*.mlstatic.com`, `*.mercadopago.com`) e `style-src` (`'unsafe-inline'`, `http2.mlstatic.com`).
- `PUT /preapproval/{id}` com `{ card_token_id }`: troca o cartão de assinaturas ativas/pendentes/recusadas; assinaturas `paused` retornam erro `400 You can not modify a paused preapproval` e precisam ser reativadas antes.

## [1.21.0] - 2027-01-01

### Adicionado
- **Assinatura pela API do Mercado Pago e selo automático** (`src/api/mp.js`, `src/worker.js`, `wrangler.jsonc`, Parte 3.35, revisão 77):
  - `GET /api/mp/disponivel`: verifica se o Worker tem o token do ambiente da conta atual (`MP_ACCESS_TOKEN_TESTE` para conta marcada como teste, `MP_ACCESS_TOKEN` para as demais). Sem o token, `/assinar` segue no caminho antigo do link fixo.
  - `POST /api/mp/assinar`: reserva a vaga por 30 min (`rpc('reservar_assinatura')`), cria assinatura sem plano em `POST /preapproval` (`external_reference: "el-<id>"`, `X-Idempotency-Key`, `payer_email` editável) e vincula `preapproval_id` (`rpc('vincular_preapproval')`). Valida o host do `init_point`.
  - `POST /api/mp/notificacao`: valida `x-signature` (HMAC-SHA256 com `data.id` em minúsculas e tolerância de 10 min em `ts`, via `crypto.subtle.verify`), consulta sempre a API oficial do Mercado Pago e processa `subscription_preapproval`, `subscription_authorized_payment` e `payment` (`refunded`/`charged_back` removem o selo na hora).
  - Cron diário `"0 11 * * *"` (8h de Brasília) conferindo assinaturas via `rpc('assinaturas_para_conferir')`.
  - Diagnóstico `/api/diagnostico` exibe presença de `mp_segredo`, `mp_token_teste`, `mp_token_producao`, `mp_webhook_teste` e `mp_webhook_producao` (nunca os valores).
- **Migração `0035_assinaturas_mercado_pago.sql`** e teste `teste_assinaturas_mp_local.sql` (revisão 77): tabelas `assinaturas_mp` e `pagamentos_mp`, reserva de vaga em `vagas_publicas()`, funções do Worker protegidas por `MP_SEGREDO` e **Termo do clube versão 9**.
- **`public/js/assinatura-obrigado.js`**: no caminho novo, consulta `rpc('minha_assinatura')` a cada 5 s por até 1 min e troca a mensagem para *"Seu selo Eterno Leitor já está ativo!"* assim que o selo ativar.

### Alterado
- **`/assinar`** (`public/assinar.html`, `public/js/assinar.js`, revisão 77): alterna entre o formulário da API (e-mail da conta Mercado Pago editável, aviso de reserva de 30 min e aviso de lote 2) e o caminho antigo do link fixo.
- **`/conheca`** (`public/conheca.html`, revisão 77): dica abaixo do botão atualizada para *"Inscreva-se primeiro e depois assine: seu selo é liberado assim que o pagamento for aprovado."*
- **Perfil e Painel de Inscritos** (`perfil.html`, `perfil.js`, `admin/inscritos.html`, `painel/inscritos.js`, revisão 77): Perfil exibe próxima cobrança / cancelada / recusada e orientação para gerenciar no Mercado Pago; painel exibe coluna **"Assinatura"** (*Ativa*, *Pendente*, *Cancelada*, *Pagamento recusado*).
- **Termo do clube versão 9** (`public/termo.html`, revisão 77): adiciona a situação da assinatura no Mercado Pago e reforça que o site não vê nem guarda dados de cartão.

### Conferido na documentação oficial do Mercado Pago
- `POST /preapproval`: `payer_email` vincula o pagador; não existe campo `notification_url` no corpo de assinaturas — os webhooks são configurados globalmente em *Suas integrações > Webhooks*.
- `x-signature`: manifest `id:<data.id em minúsculas>;request-id:<x-request-id>;ts:<ts>;`, HMAC-SHA256 hex; eventos de assinaturas (`subscription_preapproval`, `subscription_authorized_payment`) e `payment`.

## [1.20.0] - 2027-01-01

### Adicionado
- **Migração `0034_conta_teste_acervo_avisos.sql`** e teste `teste_conta_teste_acervo_local.sql` (revisão 76): coluna `membros.conta_teste` protegida por `rpc('definir_conta_teste')`, exclusão automática de contas de teste de `fundadores_resumo`, `vagas_publicas` e `inscritos_por_origem`; tabela `acessos_acervo` com `rpc('registrar_acesso_acervo')` (limite de 20/dia) e `rpc('acessos_acervo_admin')` (últimos 30 dias); e restrição de `assinaturas_push.endpoint` apenas aos serviços de aviso do Google, Mozilla, Apple e Microsoft.
- **E-mail, busca e marca de conta de teste em Inscritos** (`admin/inscritos.html`, `painel/inscritos.js`, Parte 3.10, revisão 76): exibe o e-mail abaixo do nome (só admin lê pelo banco), campo *"Buscar por nome ou e-mail"* (sem diferenciar maiúsculas/acentos), confirmação de *"Liberar selo"* com nome e e-mail, etiqueta **"Teste"** e botão *"Marcar como teste"* / *"Tirar marca de teste"*.
- **Registro *"Acessos ao Acervo"* no painel** (`admin/acervo.html`, `painel/acervo.js`, Parte 3.21, item 4a, revisão 76): lista nome (ou apelido), material e data/hora dos últimos 30 dias.

### Alterado
- **Acervo ligado à pessoa e ao navegador** (`src/api/acervo.js`, `public/js/modulos/acervo.js`, Parte 3.21, item 3, revisão 76): `POST /api/acervo/link` registra o acesso em `registrar_acesso_acervo` antes de assinar (HTTP 429 no limite de 20/dia), reduz a validade do link para **15 minutos**, inclui `uid` e `d` na assinatura (`download=1` permitido só para itens `material`) e grava o cookie `el_acervo` (`HttpOnly; Secure; SameSite=Strict; Path=/api/acervo/; Max-Age=900`), conferido em `GET /api/acervo/arquivo/<id>` para impedir compartilhamento do link.

## [1.19.0] - 2026-12-31

### Adicionado
- **Média dos leitores e ISBN guardado na biblioteca pessoal** (`public/minha-biblioteca.html`, `public/js/modulos/biblioteca_pessoal.js`, Parte 3.31, revisão 75): envia `p_isbn` ao adicionar/editar livros pessoais e exibe *"Nota dos leitores: 4,3 · 12 avaliações"* (vírgula decimal, mínimo de 3 pessoas, via `rpc('media_dos_leitores')`) no formulário e nos cartões.
- **Foto da capa no livro pessoal** (`public/minha-biblioteca.html`, `public/js/modulos/biblioteca_pessoal.js`, `public/js/modulos/perfil.js`, Parte 3.32, revisão 75): botão *"Enviar foto da capa"* (`JPG`, `PNG` ou `WEBP`, até 5 MB), reduzida no navegador para até 600 px (`imageOrientation: 'from-image'`, WebP 0,8 / 0,65 ou JPEG 0,8), salva no bucket privado `capas-pessoais` via `rpc('definir_foto_capa')` e exibida com URLs assinadas de 1 h. Excluir a conta também limpa `capas-pessoais/<uid>/`.
- **Livro pessoal em *"Lendo"* aparece em *Minha leitura*** (`public/minha-leitura.html`, `public/js/modulos/leitura.js`, Parte 3.31, revisão 75): com a etiqueta **"Minha biblioteca"**, registro de página inline e registros no histórico unificado.
- **Abas de texto no celular em *Clube* e *Leituras*** (`public/css/estilo.css`, `public/js/nucleo/layout.js`, `biblioteca.html`, `acervo.html`, `blog.html`, `minha-leitura.html`, `minha-biblioteca.html`, Parte 3.33, revisão 75): *Clube* ganha **"Leituras do Clube · Acervo · Novidades"**; ambas as barras usam abas de texto com traço bordô de 2 px (sem caixa/contorno) e o ícone *Clube* fica aceso em livros, Acervo, blog e posts.
- **Avisos no celular (Web Push) e lembrete da véspera** (`src/api/avisos.js`, `public/sw.js`, `public/perfil.html`, `public/js/modulos/perfil.js`, `public/admin/avisos.html`, `public/js/modulos/painel/avisos.js`, `wrangler.jsonc`, `src/worker.js`, Parte 3.34, revisão 75): implementação pura com `crypto.subtle` (RFC 8291 `aes128gcm` + RFC 8292 VAPID ES256, zero dependências externas), lotes de 40, ativação/desativação no Perfil (com detecção de iPhone Safari e permissão negada), página *"Avisos no celular"* no painel e cron `"*/10 12-13 * * *"` para lembrete automático na véspera dos encontros mensais.
- **Migrações `0032_media_dos_leitores.sql` e `0033_avisos_no_celular.sql`** e respectivos testes locais (`teste_media_dos_leitores_local.sql` e `teste_avisos_no_celular_local.sql`).
- **3 novos prints na `/conheca`** (`print-leituras-do-clube.webp`, `print-minha-leitura.webp`, `print-inicio.webp`), removendo os 3 prints antigos.

### Alterado
- **Busca de ISBN completa campo a campo** (`src/api/isbn.js`, Parte 3.28, item 4, revisão 75): mescla **BrasilAPI → Google Books → Open Library Books API (`bibkeys=ISBN:...`) → Open Library Covers (`covers.openlibrary.org`)** sem sobrescrever campos já preenchidos (`page_count = 0` conta como vazio) e registra no `console.log` apenas quais campos cada fonte preencheu.
- **Página `/conheca` sem *"grátis"*, verbos novos e texto do app** (`public/conheca.html`, `public/js/conheca.js`, revisão 75): trocados *"Grátis"* / *"grátis"* por *"Gratuito"* / *"gratuitamente"*, itens dos cartões com os verbos aprovados (removido *"Painel de perguntas de cada livro"*, nova frase da biblioteca pessoal) e texto *"Este app foi pensado..."*.
- **Termo do clube versão 8** (`public/termo.html`, revisão 75): inclui fotos de capa, endereço de avisos do aparelho e participação anônima das notas da biblioteca pessoal na média dos leitores.
- **Menu de cima no computador** (`public/js/nucleo/layout.js`, `public/css/estilo.css`, revisão 73): item da página atual marcado em dourado com traço dourado embaixo (`.el-nav-ativo`).

## [1.18.2] - 2026-12-31

### Alterado
- **Limpeza de campos de redes antes de gravar** (`public/js/modulos/painel/redes.js`, `public/admin/redes.html`, Parte 3.30, revisão 74): o ID da playlist extrai `list=` se vier URL completa e corta a partir de `&`, `?` ou `#`; o ID do canal extrai `UC...` se vier `/channel/UC...`; perfis e WhatsApp cortam a partir de `?` ou `#`. Cada campo é salvo e conferido separadamente (exibindo o valor limpo depois de gravar e o erro ao lado apenas do campo que falhar).
- **Frase de erro de formato para admin** (`public/js/nucleo/admin.js`, Parte 3.10, revisão 74): quando a conta é admin e uma regra de formato (`with check` / `42501`) recusa o valor, exibe *"Confira este campo: o formato não está certo."* em vez da frase de falta de permissão.
- **Capa de ISBN na Open Library e abertura automática da grade** (`src/api/isbn.js`, `public/js/modulos/biblioteca_pessoal.js`, Parte 3.28, item 4, revisão 74): quando BrasilAPI e Google Books não trazem capa, consulta `https://covers.openlibrary.org/b/isbn/<isbn>-L.jpg?default=false` (`HEAD`, salvando com `capa_fonte = 'open_library'` se retornar 200). Se ainda assim não houver capa, preenche título, autor e páginas e abre sozinha a grade de **"Buscar capa"**.

## [1.18.1] - 2026-12-31

### Alterado
- **Menu inferior no celular e abas em *Leituras*** (`public/js/nucleo/layout.js`, `public/minha-leitura.html`, `public/minha-biblioteca.html`, Parte 3.29, item 9, revisão 72): o ícone *"Biblioteca"* passa a se chamar **"Clube"** (mantendo o destino `/biblioteca.html`); o ícone **"Leituras"** abre `/minha-leitura.html` e também fica ativo em `/minha-biblioteca.html`. Nas duas páginas, apenas no celular (`lg:hidden`), aparecem as abas lado a lado **"Minha leitura"** e **"Minha biblioteca"** (`aria-current="page"` na atual). No computador, nada muda.
- **Chamada abaixo das 3 capas na `/conheca`** (`public/conheca.html`, Parte 3.22, item 4, revisão 72): adicionada a frase *"Inscreva-se grátis para ver as próximas leituras do ano!"* e o botão **"Inscrever-se grátis"** levando a `/entrar.html`.

## [1.18.0] - 2026-12-31

### Adicionado
- **Página própria `minha-biblioteca.html`** (Parte 3.29, revisão 71): `Minha biblioteca` sai de `minha-leitura.html` e ganha página e item de menu próprios (logo após *"Minha leitura"* no menu de cima, visível para todos os inscritos).
- **Migração `0031_quero_ler.sql`** e teste `teste_quero_ler_local.sql` (revisão 71): livro pessoal novo começa com `situacao = 'quero_ler'` (etiqueta **"Quero ler"**) até o primeiro registro acima da página 0; livros existentes em `"Lendo"` na página 0 viram `"Quero ler"`; aceita `'brasilapi'` em `capa_fonte`; cria `rpc('segredo_worker_confere')` (somente admin) para diagnóstico.
- **Diagnóstico de segredo em `/api/diagnostico`** (`src/worker.js`, revisão 71): adiciona `buscas_segredo_confere: "sim" | "não"`, comparando o `BUSCAS_SEGREDO` do Worker com `segredos_worker` no banco sem nunca expor o valor.

### Alterado
- **Nomes "Leituras do Clube" e "Minha leitura"** (`layout.js`, `biblioteca.html`, `minha-leitura.html`, `assinatura-obrigado.html`, `conheca.html`, `conheca.js`, revisão 71): *"Biblioteca"* vira **"Leituras do Clube"** (sempre com C maiúsculo) no menu de cima, título, `<title>`, botão da `/assinatura-obrigado`, cartão grátis e `alt` do primeiro print da `/conheca`; `minha-leitura.html` volta a se chamar **"Minha leitura"** e fica só com os livros do clube e histórico.
- **Cartão pago da `/conheca` com fundo vinho** (`public/conheca.html`, revisão 71): volta o fundo bordô (`#4A0007`), borda dourada, quadro de preço translúcido sobre o bordô, valor e destaques em dourado e textos em marfim (combinado com as 50 vagas, R\$ 9,90 / R\$ 19,90 e sem lista de espera da revisão 70).
- **Resiliência da busca de capas e ISBN** (`src/api/buscas.js`, `src/api/isbn.js`, revisão 71): erros de rede/banco em `pegar_busca_guardada` (exceto `42501`) valem como *"nada guardado"*; erros em `usar_cota_google` valem como `false` (pula o Google e segue com Open Library/BrasilAPI); capa da BrasilAPI agora é salva com `capa_fonte = 'brasilapi'`.

### Corrigido
- **Botões *"Editar"*, *"Tirar"*, *"Buscar capa"* e avaliação na biblioteca pessoal** (`minha-biblioteca.html`, `biblioteca_pessoal.js`, revisão 71): **causa raiz:** o site usa a compilação CSP-safe do Alpine (`alpine.min.js`), que não executa expressões inline (`x-show="a !== b"`, `x-text="x ? 'a' : 'b'"`) nem chamadas com argumentos (`@click="abrirEditar(livro)"`). Reescrito integralmente com propriedades e métodos sem argumentos (padrão do restante do site): confirmação de *"Tirar"* só abre ao tocar em *"Tirar"*, *"Editar"* abre o formulário preenchido, *"Buscar capa"* aparece e funciona em *"Adicionar livro"* e *"Editar"*, e todas as classes CSS usadas existem no `estilo.css` compilado.

### Conferido (revisão 70, incluída no mesmo pacote)
- `0030_cinquenta_vagas.sql`, 50 vagas, preços **R\$ 9,90 / R\$ 19,90**, *"As vagas de Eterno Leitor estão esgotadas."*, passo 4 citando a biblioteca pessoal e remoção completa da lista de espera (já commitados em `fcfead4` e publicados junto com esta versão).

## [1.17.0] - 2026-12-31

### Adicionado
- **Migração `0030_cinquenta_vagas.sql`** e teste `teste_cinquenta_vagas_local.sql` (revisão 70): eleva `limite_fundadores` para `50` (mantendo `limite_lote1` em `10`) e remove permissão de execução de `entrar_lista_espera()` e `sair_lista_espera()` para `public`, `anon` e `authenticated` (a tabela e os registros já existentes ficam preservados).

### Alterado
- **50 vagas e preços novos na `/conheca`** (`public/conheca.html`, `public/js/conheca.js`, revisão 70): lote 1 passa a exibir **R$ 9,90 por mês** (10 primeiros com brinde) e lote 2 passa a exibir **R$ 19,90 por mês** (do 11º ao 50º); passo 4 de *"Como funciona"* passa a citar a biblioteca pessoal; quando as 50 vagas acabarem (`lote === 0`), exibe *"As vagas de Eterno Leitor estão esgotadas."* sem botão, sem contador e sem aviso de 7 dias.
- **Página `/assinar`** (`public/assinar.html`, `public/js/assinar.js`, revisão 70): no lote 0 exibe *"As vagas de Eterno Leitor estão esgotadas."* sem botão.

### Removido
- **Lista de espera removida do site e do painel** (`conheca.html`, `conheca.js`, `assinar.html`, `assinar.js`, `admin/inscritos.html`, `painel/inscritos.js`, revisão 70): removidos os botões *"Entrar na lista de espera"*, as chamadas a `entrar_lista_espera` / `lista_espera_admin` e a seção *"Lista de espera"* no painel.

## [1.16.0] - 2026-12-31

### Adicionado
- **Leitor de código de barras (ISBN) na biblioteca pessoal** (`public/minha-leitura.html`, `public/js/modulos/biblioteca_pessoal.js`, Parte 3.28, revisão 69): botão *"Ler código de barras"* no formulário de livro pessoal, tela de câmera traseira com moldura e botões *"Digitar o ISBN"* / *"Cancelar"*, validação EAN-13 (`978`/`979` + dígito verificador) e ISBN-10 (convertido para 13), encerramento automático da câmera ao achar/cancelar/sair, uso nativo de `BarcodeDetector` (com importação tardia de `/js/vendor/barcode-detector.js` quando não suportado) e preenchimento sem salvar automaticamente.
- **Rota `GET /api/isbn`** (`src/api/isbn.js`, `src/api/buscas.js`, Parte 3.28, revisão 69): consulta primeiro as buscas guardadas por 90 dias, depois a cota por pessoa (50/dia), depois a BrasilAPI (`https://brasilapi.com.br/api/isbn/v1/<isbn>`) e, se necessário, o Google Books (`q=isbn:<isbn>` com teto de 800/dia). Campos confirmados na resposta real da BrasilAPI (`9788535914849`): `title`, `authors` (array de strings), `publisher`, `year`, `page_count`, `cover_url` (`null` quando ausente; aceita só `https://`) e `provider`.
- **Migração `0029_buscas_guardadas.sql`** e teste `teste_buscas_guardadas_local.sql` (revisão 69): tabelas `segredos_worker`, `buscas_guardadas` (90 dias) e `cota_google` (800 chamadas/dia no horário de Brasília), funções `chave_busca`, `pegar_busca_guardada`, `guardar_busca` e `usar_cota_google`, e limite por pessoa de `usar_busca_capa()` elevado de 15 para 50.

### Alterado
- **Busca de capas com cache no banco e teto do site** (`src/api/capas.js`, `src/api/buscas.js`, Parte 3.11, revisão 69): segue a ordem busca guardada → cota por pessoa (50/dia, HTTP 429 `motivo: "pessoa"`) → teto do Google Books (800/dia via `BUSCAS_SEGREDO`; sem ele ou no teto, segue só com Open Library e sinaliza `teto: true` se vier vazio) → grava resultado válido por 90 dias.
- **Diagnóstico** (`src/worker.js`, revisão 69): `/api/diagnostico` agora informa `buscas_segredo: "presente"` ou `"ausente"` (nunca expõe o valor).
- **Mensagens na biblioteca pessoal** (`public/js/modulos/biblioteca_pessoal.js`, revisão 69): frase de limite atualizada de 15 para 50 buscas/dia e adicionada a frase de teto do site.

## [1.15.0] - 2026-12-31

### Adicionado
- **Biblioteca pessoal de quem assina** (`public/minha-leitura.html`, `public/js/modulos/biblioteca_pessoal.js`, Parte 3.27, revisão 68): seção *"Minha biblioteca"* abaixo de *"Leituras do clube"* (com *"Só você vê sua biblioteca."*), formulário *"Adicionar livro"* / *"Editar"*, busca de capa pelo `/api/capas`, retângulo bordô sem capa, acompanhamento com registro de página, porcentagem, histórico, *"Concluí"*, *"Abandonei"*, avaliação pessoal de 1 a 5 estrelas, confirmação de *"Tirar"*, limite de 200 livros e aviso de selo vencido (somente leitura, podendo tirar).
- **Migração `0028_biblioteca_pessoal.sql`** e teste `teste_biblioteca_pessoal_local.sql` (revisão 68): tabelas `livros_pessoais`, `registros_pessoais` e `buscas_capa`, funções `adicionar_livro_pessoal`, `editar_livro_pessoal`, `registrar_leitura_pessoal`, `avaliar_livro_pessoal`, `tirar_livro_pessoal`, `contagem_bibliotecas` e `usar_busca_capa`, e elevação de `versao_termos` e `versao_consentimento` para `7`.
- **Contagem de livros pessoais no painel** (`admin/inscritos.html`, `painel/inscritos.js`, revisão 68): coluna *"Livros pessoais"* usando `rpc('contagem_bibliotecas')` (só o número, nunca os livros).

### Alterado
- **Busca de capas aberta a quem tem selo** (`src/api/capas.js`, Parte 3.11, revisão 68): usa `rpc('usar_busca_capa')` (admin sem limite; assinante até 15 buscas/dia no horário de Brasília, retornando HTTP 429 com a frase de limite).
- **Cartão pago da `/conheca`** (`public/js/conheca.js`, revisão 68): adicionado o item *"Biblioteca pessoal, com o mesmo acompanhamento das leituras do clube"*.
- **Termo do clube versão 7** (`public/termo.html`, revisão 68): adicionada a biblioteca pessoal em *"O que o site guarda"* e a frase de privacidade correspondente em *"Quem vê o quê"*.

## [1.14.0] - 2026-12-31

### Adicionado
- **Migração `0027_meet_para_todos.sql`** e teste `teste_meet_para_todos_local.sql` (revisão 67): `links_dos_encontros()` passa a entregar o link do Meet a todos os inscritos (e a live do YouTube apenas se não houver Meet cadastrado); eleva `versao_termos` e `versao_consentimento` para `6`. A regra de `extra_pagantes` permanece no banco, mas o painel não oferece mais esse tipo.

### Alterado
- **Meet para todos os inscritos** (`calendario.html`, `calendario.js`, revisão 67): todos os encontros com link exibem apenas o botão *"Entrar na reunião"*, sem botão de YouTube, sem convite ao selo abaixo dele e sem etiqueta *"Extra"*. Texto abaixo do título do Calendário atualizado.
- **Painel de encontros** (`admin/encontros.html`, `painel/encontros.js`, revisão 67): removido o seletor de tipo (novos encontros são sempre `mensal_aberto`) e o campo de link do YouTube (preservando eventual valor já salvo no banco); *"Link do Meet"* agora é obrigatório e validado com `https://`.
- **Página `/conheca`** (`conheca.html`, `js/conheca.js`, revisão 67): atualizados os passos 3 e 4 de *"Como funciona"*, os itens dos cartões de planos (removidos *"câmera e microfone"* e *"Encontros extras"*) e a resposta da primeira pergunta.
- **Cartão do selo no perfil** (`perfil.html`, revisão 67): texto sem selo atualizado para destacar o Acervo completo e a avaliação dos livros concluídos.
- **Termo do clube versão 6** (`termo.html`, revisão 67): frase do encontro mensal atualizada na parte 1 (*"Todos os inscritos participam do encontro mensal ao vivo."*).

## [1.13.0] - 2026-12-31

### Adicionado
- **Migração `0026_fechar_para_visitantes.sql`** e teste `teste_fechar_visitantes_local.sql` (Parte 3.26, revisão 66): remove leitura direta de `livros`, `encontros`, `calendario_leitura`, `posts`, `incorporacoes`, `livros_mes` e `destaque_inicio` (e execução de `media_do_livro` / `medias_dos_livros`) para `anon`, e cria `rpc('proximas_leituras_publicas')` retornando só os 3 próximos livros publicados.

### Alterado
- **Clube fechado para quem não entrou** (`sessao.js`, Parte 3.26, revisão 66): páginas fechadas ficam ocultas até confirmar a sessão; sem login, `/` leva a `/conheca` e qualquer outra página fechada leva a `/entrar.html?volta=<caminho>`. Fallback de `sanitizarVolta` atualizado para `/index.html`.
- **`/conheca` usa `rpc('proximas_leituras_publicas')`** (`public/js/conheca.js`, revisão 66): exibe os 3 próximos livros publicados sem depender da leitura direta de `livros`.
- **Topo da tela de entrada** (`layout.js`, revisão 66): botão *"Voltar ao início"* substituído por *"Conhecer o clube"* levando a `/conheca`.
- **Rodapé** (`layout.js`, revisão 66): link *"Novidades"* oculto para visitantes sem login.

## [1.12.0] - 2026-12-31

### Adicionado
- **Página `/assinar` — inscrição antes do pagamento** (`public/assinar.html`, `public/js/assinar.js`, Parte 3.25, revisão 65): `noindex`, sem menu inferior, sem linha em `_redirects` e sem rota no Worker. Quem não entrou vai para `entrar.html?depois=assinar` (grava `localStorage.el_depois` por 24 h e exibe o aviso *"Primeiro, faça sua inscrição. Em seguida, você vai para o pagamento no Mercado Pago."*). Após login/boas-vindas, volta automaticamente para `/assinar`, que mostra o e-mail da conta em negrito e o botão *"Ir para o pagamento"* (abrindo o link do lote atual na mesma aba) ou *"Entrar na lista de espera"* no lote 0.

### Alterado
- Todos os botões *"Quero ser Eterno Leitor"* do site (`/conheca`, perfil, Acervo e página do livro) agora levam a `/assinar`. Nenhum outro botão abre o Mercado Pago direto.

### Corrigido
- Cartão pago (*Eterno Leitor*) na `/conheca` volta a exibir os seis itens do plano gratuito antes de *"E só para quem assina:"* (Parte 3.22, item 5, revisão 65).

## [1.11.1] - 2026-12-31

### Corrigido
- **Laço de redirecionamento (`ERR_TOO_MANY_REDIRECTS`) em `/conheca` e `/assinatura-obrigado`** (revisão 64): removidas de `public/_redirects` as linhas `/conheca /conheca.html 200` e `/assinatura-obrigado /assinatura-obrigado.html 200`, deixando o `html_handling` padrão dos assets do Cloudflare Worker servir as duas páginas sem laço. Conferido que `src/worker.js` não trata essas rotas.

## [1.11.0] - 2026-12-31

### Alterado
- **`/conheca` finalizada e aprovada** (`public/conheca.html`, `public/js/conheca.js`, `public/img/conheca/karoline.webp`, revisões 60 a 63):
  - Subtítulo atualizado (*"Um clássico por mês, metas que cabem na rotina e um encontro ao vivo, tudo organizado num aplicativo feito especialmente para o clube."*).
  - Seção *"Quem conduz"* publicada com a foto real da Karoline (`karoline.webp`, 170 × 170 px circular com borda dourada) e o texto aprovado (constante `KAROL_APROVOU` removida).
  - *"Por que ler clássicos?"* com fundo vinho, sem texto de abertura, e lista dos 6 benefícios aprovados.
  - *"Como funciona"* com fundo vinho e 4 passos numerados com círculo dourado.
  - Cartões de planos sem etiquetas *"(Em breve)"*.
  - Aviso de devolução em até 7 dias exibido junto com o botão *"Quero ser Eterno Leitor"*.
  - Quatro perguntas publicadas (a primeira já aberta), com as respostas atualizadas da revisão 63.
- Verificação pré-commit (Parte 5A) passa a barrar também `mpago.la` e `mercadopago.com` (revisão 60).

## [1.10.0] - 2026-12-30

### Adicionado
- **Página de apresentação `/conheca`** (`public/conheca.html`, `public/js/conheca.js`, imagens em `public/img/conheca/`, Parte 3.22, revisões 55, 56, 58 e 59): mobile-first (até 560 px), barra fixa *"Quero participar"*, 3 próximas leituras publicadas (sem *"Ver todos"*), dois cartões de plano gerados em JS com etiquetas *"Em breve"*, preço e contador por lote via `rpc('vagas_publicas')` (visível a partir da 6ª vaga), aviso de devolução em até 7 dias abaixo do botão de assinar (r59), botão *"Entrar na lista de espera"* no lote 0 e seção *"Quem conduz"* / pergunta de cancelamento (com devolução em até 7 dias) atrás de `KAROL_APROVOU = false`.
- **Página de retorno da assinatura `/assinatura-obrigado`** (`public/assinatura-obrigado.html`, Parte 3.24, revisão 56): pública, `noindex`, sem menu inferior, sem ler parâmetros do Mercado Pago e sem gravar no banco.
- **Lista de espera no painel** (`admin/inscritos.html` e `painel/inscritos.js`, revisão 56): seção *"Lista de espera"* lendo `rpc('lista_espera_admin')` (nome, apelido, e-mail e data, só para admin).
- **Migração `0024_avaliar_selo_lotes_espera.sql`** e teste `teste_lotes_espera_local.sql` adicionados ao repositório.
- Rotas `/conheca /conheca.html 200` e `/assinatura-obrigado /assinatura-obrigado.html 200` em `public/_redirects`.

### Alterado
- **Avaliar e comentar livros só com selo válido** (`avaliacoes.js`, Parte 3.23, revisão 55 e 56): quem concluiu e não tem selo vê o texto aprovado e o botão *"Quero ser Eterno Leitor"* (com link do lote atual via `vagas_publicas()`). Avaliações antigas continuam podendo ser apagadas.
- **Links de assinatura por lote** (`selo.js`, `perfil.js`, `acervo.js`, `avaliacoes.js`, `conheca.js`): substituem `config.link_assinatura` por `rpc('vagas_publicas').link`.
- **Topo do Calendário** (`calendario.html`, Parte 3.5, revisão 55): texto substituído pela versão aprovada *"Todo mês tem encontro ao vivo…"*.

## [1.9.0] - 2026-12-30

### Adicionado
- **Botão com a foto e selo no topo do site** (Parte 3.1, revisão 53, opção B): círculo de 34 px com a miniatura da foto de perfil (`membros.foto_path`) ou iniciais em marfim sobre bordô no lugar do ícone de pessoa. Com selo válido, o botão recebe borda dourada `#FDCE66` (2 px), anel dourado de 2,5 px em volta do círculo, medalha de 19 px no canto inferior direito (`role="img"`, `aria-label="Eterno Leitor"`) e *"Eterno Leitor"* (12 px) embaixo do nome (oculto no celular se faltar espaço).
- **Migração `0023_fundadores_sem_admin.sql`** e teste `teste_fundadores_local.sql` (revisão 54): o contador de fundadores ignora contas de administração, permitindo selo de teste para admins sem ocupar vaga do lote dos 30 nem exibir a etiqueta *"Fundador"*.

### Alterado
- **Link da O30D Solutions no rodapé** (Parte 1A, revisão 54): *"O30D Solutions"* agora aponta para `https://www.instagram.com/o30dsolutions/` (`target="_blank" rel="noopener"`) em todas as páginas.

## [1.8.0] - 2026-12-30

### Adicionado
- **Cartão real do Selo Eterno Leitor no perfil** (`perfil.html`, Parte 3.6b, revisão 52): removida a faixa amarela do topo e substituído o espaço reservado pelo cartão com validade por extenso (*"Válido até …"*), etiqueta *"Fundador"* (quando `fundador = true`), e convite com botão *"Quero ser Eterno Leitor"* para quem não tem selo válido (oculto enquanto `config.link_assinatura` não existir).
- **Marca do selo ao lado do nome** (`public/js/nucleo/selo.js`, migração `0022_marca_selo_miniaturas.sql`): ícone dourado de 16 px (`role="img"`, `aria-label="Eterno Leitor"`, `title="Eterno Leitor"` e dica por 2 s ao tocar no celular) no perfil, no botão da conta no topo do site, nas avaliações (`avaliacoes.js`), nos comentários do blog (`comentarios.js`), nos comentários que rodam na biblioteca (`destaques.js`) e na lista *"Quem vai:"* (`presenca.js`).
- **Miniaturas nas incorporações das redes** (Parte 3.13, revisão 52):
  - Nova rota `GET /api/miniatura?plataforma=<youtube|tiktok>&url=<url>` (`src/api/miniatura.js`, só admin, até 2 MB, `Cache-Control: no-store`, validando hosts `.tiktokcdn.com` / `.tiktokcdn-us.com` no TikTok).
  - Cartões de incorporação (`index.html`, `livro.html`, `redes.js`) exibem a miniatura salva no bucket `site` com botão de play por cima e proporção por plataforma (`aspect-video`, `aspect-[4/5]` ou `aspect-[9/16]`).
  - Painel de Redes (`admin/redes.html` e `painel/redes.js`): *"Miniatura (opcional)"*, busca automática ao salvar YouTube/TikTok sem miniatura (WebP até 640 px), *"Enviar miniatura"* / *"Trocar miniatura"*, *"Remover miniatura"* e remoção do arquivo ao apagar a incorporação.
- Migração `0022_marca_selo_miniaturas.sql` e teste `teste_marca_selo_local.sql` adicionados ao repositório.

### Alterado
- **Termo do clube versão 5** (`termo.html`, Parte 3.18, revisão 52): adicionada a frase sobre a exibição do selo Eterno Leitor em *"Quem vê o quê"*. A `0022` eleva `versao_termos` e `versao_consentimento` para `5`.
- **Três textos corrigidos no perfil** (`perfil.html`, revisão 52): caixa do ranking (*"Aparecer no ranking de leitura com meu apelido."*), nome do aceite (*"Termo do clube"*) e frase *"Para retirar este aceite, use a opção de excluir conta abaixo."* visível apenas para membros (não admin).

## [1.7.1] - 2026-12-30

### Alterado
- **Texto do destaque do Início justificado** (Parte 3.20, item 5, revisão 51): classe `.el-destaque-texto` com `text-align: justify`, `hyphens: auto`, `-webkit-hyphens: auto` e `overflow-wrap: break-word` (voltando para `text-align: left` via `@supports` caso o navegador não suporte hifenização). Título e etiqueta permanecem alinhados à esquerda.

## [1.7.0] - 2026-12-30

### Adicionado
- **Apagar post e tirar/mostrar no site no painel do blog** (`admin/blog.html`, Parte 3.12, revisão 50):
  - Posts publicados têm *"Tirar do site"* (`publicado = false`, mantendo `publicado_em` e comentários) e *"Apagar post"*.
  - Posts fora do site têm *"Mostrar no site"* (`publicado = true`) e *"Apagar post"*; rascunhos e agendados têm *"Apagar post"*.
  - Confirmação com o título real (*"Apagar o post \"...\" de vez? Os comentários dele também somem. Isso não pode ser desfeito."*), botões *"Apagar"* e *"Cancelar"*, exclusão com `.select()` e remoção da capa `posts/<slug>.webp` do Storage (erros de Storage só no `console.error`).

### Alterado
- **Início: lista *"Leituras de \<ano\>"*** (Parte 3.2, item 5, revisão 50): título dinâmico calculado a partir dos livros publicados com `mes_leitura` (ano atual de Brasília se houver livro nele, senão o primeiro ano seguinte que tiver), exibindo todos os livros com mês daquele ano em ordem (sem livros sem mês).

### Removido
- Botão *"Ver livros do semestre"* removido do Início (tanto de dentro da caixa do livro do mês quanto de fora dela). Sem livro do mês, o cartão do próximo encontro ocupa a linha inteira (`lg:col-span-12`).

## [1.6.0] - 2026-12-30

### Adicionado
- **Selo Eterno Leitor desde janeiro** (revisão 48, migração `0021_selo_links_acervo.sql`):
  - No perfil (`perfil.html`), quem tem selo válido vê *"Você é Eterno Leitor! Obrigado por fazer o clube crescer."* no topo.
  - No painel (`admin/inscritos.html`), contador *"Fundadores: X de Y"* (com *"O lote de fundadores está completo."* ao atingir o limite), coluna *Selo* com a validade, botão *"Liberar selo"* (*Válido até*, padrão hoje + 35 dias) e *"Tirar selo"* com confirmação.
- **Links do encontro por selo** (Parte 3.1, revisão 48):
  - No calendário (`calendario.html`), o site deixa de ler `encontros_link` direto e passa a chamar `rpc('links_dos_encontros')`: *"Entrar na reunião"* (Meet) para quem tem selo/admin e *"Assistir ao vivo no YouTube"* para inscritos sem selo (com *"Quer conversar com a gente no encontro? Seja Eterno Leitor!"*).
  - No painel (`admin/encontros.html`), dois campos: *"Link do Meet (quem tem o selo)"* e *"Link da live no YouTube (todos os inscritos)"*.
- **Acervo no Google Drive privado** (Parte 3.21, revisão 48):
  - API no Worker (`src/api/acervo.js`): `POST /api/acervo/link` (valida RLS com o token do membro e gera URL assinada HMAC-SHA256 por 3 horas), `GET /api/acervo/arquivo/<id>` (valida assinatura em tempo constante e faz streaming com suporte a `Range` via conta de serviço do Google) e `GET /api/acervo/arquivos` (listagem do Drive só para admin).
  - Página `acervo.html` (+ `js/modulos/acervo.js`) com gate de selo, botão *"Quero ser Eterno Leitor"* (quando `config.link_assinatura` existir), busca segura nas transcrições (`rpc('buscar_acervo')`), player `<video controls playsinline preload="metadata" controlslist="nodownload">` carregado sob demanda e download de materiais.
  - Painel `admin/acervo.html` (+ `js/modulos/painel/acervo.js`) com *"Novo conteúdo"*, *"Escolher arquivo do Drive"*, caixa obrigatória de autorização para gravação/transcrição, etiqueta *"Rascunho, só a administração vê"*, *"Editar"* e *"Apagar"*.
  - Item *"Acervo"* adicionado à navegação superior (logados) e ao menu do painel.
- Migração `0021_selo_links_acervo.sql` e teste `teste_selo_acervo_local.sql` adicionados ao repositório.

### Alterado
- **Termo do clube versão 4** (`termo.html`, Parte 3.18, revisão 48): atualizadas a frase do encontro mensal (parte 1), *"Onde ficam"* (parte 2) e a parte 3 (*"Gravações, transcrições e Acervo"*). A `0021` eleva `versao_termos` e `versao_consentimento` para `4`.

### Removido
- **Página `2027.html` ("O que vem em 2027")** (revisão 49): arquivo removido, links retirados do topo, do menu mobile e do estado vazio da biblioteca, e adicionado redirecionamento `/2027.html / 301` em `public/_redirects`.

## [1.5.5] - 2026-12-30

### Corrigido
- **Selo do mês nos cartões da biblioteca e do Início** (Parte 3.4, revisões 46 e 47): livros com mês de leitura que não são o *"Livro do mês"* agora exibem *"Leitura de <mês> de <ano>"* (mês em minúsculas) no cartão da biblioteca (`public/biblioteca.html`), e livros sem mês não mostram rótulo extra no Início (`rotuloCard`). Corrigido o parâmetro passado a `montarLivroView` em `paginaBiblioteca` (que antes enviava `"Outubro"` no lugar de `"Leitura de outubro de 2027"`).
- **Cache-busting para nunca misturar página nova com script velho** (Parte 3.16, revisão 47):
  - `public/_headers` passa a enviar `Cache-Control: no-cache` para `/`, `/*.html`, `/admin/*`, `/js/*` e `/css/*` (além de `/sw.js` e `/manifest.webmanifest`).
  - Todos os `<script src="/...">` e `<link rel="stylesheet" href="/...">` nas 24 páginas HTML passam a levar `?v=1.5.5`.

## [1.5.4] - 2026-12-30

### Alterado
- **Agenda só pelo Google Agenda** (Parte 3.5, revisão 44): o botão *"Salvar na agenda"* e o gerador de `.ics` (`gerarConteudoICS` / `baixarICS`) foram substituídos pelo link *"Salvar no Google Agenda"* (`target="_blank" rel="noopener"`), sem incluir o link da reunião nos detalhes.

### Corrigido
- **Meses da biblioteca vindos só dos livros publicados** (Parte 3.4, revisão 45): `paginaBiblioteca` não monta mais os filtros de mês a partir de `encontros`; agora usa exclusivamente `mes_leitura` da lista de `livros` filtrada por `.eq('publicado', true)`.
- **Semestre calculado pelo mês da leitura** (Parte 3.10, revisão 45, migração `0020_semestre_pelo_mes.sql`): no painel de livros (*"Mais detalhes"*), o campo *Semestre* fica só leitura com o valor calculado (`<ano>-1` ou `<ano>-2`) quando o livro tem mês definido, e continua editável apenas quando não há mês.
- Migração `0020_semestre_pelo_mes.sql` e teste `teste_semestre_local.sql` adicionados ao repositório.

## [1.5.3] - 2026-12-30

### Corrigido
- **Validação de vídeo do destaque no painel** (Parte 3.20, item 1, revisões 42 e 43):
  - A mensagem *"Esse vídeo é grande demais. Escolha um de até 10 segundos e 1 MB."* agora é exibida **exclusivamente** na checagem local de tamanho/duração (`err.validacaoLocal`), nunca em erro de envio ao Storage ou tipo inválido (que exibem *"Não deu para salvar agora. Tente de novo em instantes."* e registram o erro no Console).
  - Aceita o arquivo se `file.type === 'video/mp4'` **ou** se o nome terminar em `.mp4` (sem diferença de maiúsculas, para o caso de `file.type` vir vazio no Windows), enviando sempre com `contentType: 'video/mp4'`.
  - Conferência de tamanho mantida em bytes exatos (`file.size <= 1048576`).
  - Duração lida após `loadedmetadata` aceitando até `10.5` segundos; se `duration` vier `NaN`, `Infinity`, `<= 0`, ocorrer erro de leitura de metadados ou o evento não disparar em 5 segundos, não recusa por duração e segue pelo tamanho.
  - Cada recusa local registra no Console o motivo e os valores lidos (`motivo`, `size`, `duration`, `type`, `name`).

## [1.5.2] - 2026-12-30

### Corrigido
- **Botão do vídeo no destaque do painel** (Parte 3.20, item 1, revisão 41): ligado com `<label for="destaque-video">` e `<input type="file" id="destaque-video" accept="video/mp4,.mp4" class="sr-only">` (e o mesmo padrão para `destaque-foto`), sem `disabled` por falta de foto (apenas o botão *"Salvar alterações"* fica desabilitado quando há vídeo sem foto).
- **Foto do destaque sem corte no painel e no Início** (Partes 3.17, item 1, e 3.20, item 2, revisão 41):
  - No painel, a prévia da foto exibe a imagem inteira (`h-auto`, sem `aspect-video` nem `object-cover`), a prévia do vídeo usa `object-contain` com fundo bordô `#4A0007` e o upload grava as dimensões reais no nome (`destaque/<aleatório>-<largura>x<altura>.webp`).
  - No Início, sem vídeo não há caixa 16:9 (foto inteira com `width: 100%; height: auto` e atributos `width`/`height` lidos do nome do arquivo, ou `aspect-ratio` ao carregar para arquivos antigos); com vídeo, a caixa 16:9 usa fundo bordô `#4A0007` e `object-contain` tanto no `<video>` quanto na foto de reserva/economia de dados.

## [1.5.1] - 2026-12-30

### Removido
- Cartão *"Curadoria 2027"* do Início quando não há livro do mês; conforme a Parte 3.2, fica apenas o botão *"Ver livros do semestre"*.

## [1.5.0] - 2026-12-29

### Adicionado
- Destaque da página inicial com **vídeo curto opcional** (MP4 sem som, até 10 segundos e 1 MB, `0019_destaque_video.sql`): no painel, campo *"Vídeo curto (opcional)"* com validação local de tamanho/duração, prévia muda com controles, *"Remover vídeo"* e `cacheControl: '31536000'`.
- No Início, contêiner fixo 16:9 (`aspect-video`) com `<video muted playsinline autoplay preload="auto" poster="...">` sem `loop` e sem `controls` (toca uma vez e para no último quadro), fallback silencioso para a foto em erro/autoplay bloqueado e respeito a `prefers-reduced-motion: reduce` / `saveData`.
- CSP em `public/_headers` atualizada com `media-src 'self' https://*.supabase.co;`.
- Teste local `teste_destaque_video_local.sql`.

## [1.4.0] - 2026-12-29

### Adicionado
- Nota de estrelas e contagem em todo cartão de livro no Início (livro do mês e livros do semestre) e na Biblioteca, carregadas numa única chamada `rpc('medias_dos_livros')` (`0017_medias_e_destaques.sql`).
- Seção *"O que os leitores estão dizendo"* na Biblioteca com comentários aprovados em ordem aleatória (`rpc('comentarios_em_destaque')`), rotação suave a cada 6 segundos (pausa ao tocar/hover/foco, suporte a deslize e lista estática com `prefers-reduced-motion: reduce`), e convite *"Entre para ler e deixar comentários."* para visitantes sem login.
- Teste local `teste_destaques_local.sql`.

## [1.3.0] - 2026-12-29

### Adicionado
- Página própria para a fila de aprovação em `admin/comentarios.html`, com item *"Comentários para aprovar"* e círculo contador no menu do painel (`0015_fila_aprovacao.sql`).
- Botão *"Ocultar"* para a administração diretamente nos comentários publicados na página do livro e no post do blog.
- Teste local `teste_media_local.sql`.

### Mudado
- Média de estrelas dos livros exibida desde a primeira avaliação (ex.: *"5 de 5 · 1 avaliação"* no singular) (`0016_media_desde_primeira.sql`).
- Termo do clube atualizado para a versão 3 (frase da média em *"Quem vê o quê"*) e aviso genérico de atualização em `boas-vindas.html`: *"Fizemos uma atualização no termo do clube. Para continuar, é só ler e aceitar a nova versão."*

### Corrigido
- Link da fila de aprovação no Resumo (`admin/index.html`) movido para fora de `<template x-if>` para exibir corretamente a contagem de pendentes acima do cartão de Inscritos.

## [1.2.1] - 2026-12-29

### Corrigido
- Fila de aprovação de comentários no painel refeita para usar exclusivamente as funções `comentarios_moderacao` e `moderar_comentario` (`0015_fila_aprovacao.sql`), exibindo comentários pendentes e aprovados de blog e avaliações numa lista só.
- Adicionado teste local `teste_fila_local.sql`.

## [1.2.0] - 2026-12-29

### Adicionado
- Termo único do clube (`termo.html`) com redirecionamento 301 de `/privacidade.html` e `/termos.html`, caixa única obrigatória na inscrição, reaceite para contas antigas e seção "Gravações dos encontros" no perfil com coluna no painel de inscritos (`0014_termo_unico.sql`).
- Teste local `teste_termo_local.sql`.

## [1.1.0] - 2026-12-29

### Adicionado
- Destaque da página inicial editável pelo painel (foto, título e texto) com upload no bucket público `site` (`0013_avaliacoes_comentarios_fotos.sql`).
- Avaliação dos livros por estrelas (1 a 5) com comentário opcional após marcar "Concluí", média pública a partir de 3 avaliações e moderação de comentários.
- Comentários nos posts do blog, visíveis para membros após aprovação pela administração.
- Fila de aprovação de comentários no painel (`Aprovar`, `Recusar`, `Ocultar`) e contagem no resumo.
- Foto de perfil opcional no bucket privado `fotos-perfil` (URLs assinadas de 1 hora), exibida nos comentários e avaliações e removida ao excluir a conta.
- Migração `0013_avaliacoes_comentarios_fotos.sql` e teste local `teste_social_local.sql`.

### Mudado
- `livro_em_uso` passa a considerar avaliações ao impedir exclusão direta de livro.

## [1.0.0] - 2026-12-29

### Adicionado
- Inscrição e entrada pelo e-mail, com código de 6 dígitos, ou pela conta Google.
- Boas-vindas com nome, apelido, origem e aceite dos termos e escolhas separadas de gravação e transcrição,
  com histórico de consentimento e revogação no perfil.
- Biblioteca com os livros do semestre, sinopses e links da Amazon.
- Página do livro com registro da página atual, porcentagem lida (quando há número de páginas) e calendário de leitura.
- Calendário de encontros e de leitura, link da reunião para quem entrou, arquivo `.ics` e confirmação de presença (`0011_presencas.sql`).
- Minhas leituras: livros, histórico de registros e página de perfil com edição, saída e exclusão de conta.
- Página "O que vem em 2027", política de privacidade e termos de uso.
- Painel da administração: livros com busca de capa por edição, mês da leitura (`0012_mes_leitura.sql`), encontros com lista de presenças, calendário, blog, redes e inscritos.
- Blog do clube com posts públicos, para membros ou para quem tem os extras, agendamento e aviso de post novo.
- Links dos perfis do clube, playlist e últimos vídeos do YouTube, e vídeos/posts que só carregam depois do clique.
- App instalável (PWA) no celular e tablet com manifesto, ícones, botão "Instalar app" e página sem internet.
- Site hospedado em Cloudflare Worker com rotas `/api/capas`, `/api/videos`, `/api/feed`, `/api/diagnostico` e Cron de keepalive do Supabase.
- Aviso de post novo por e-mail e feed automático das redes prontos e desligados.
- Banco com políticas de acesso por linha em todas as tabelas e período grátis até 28/02/2027.
