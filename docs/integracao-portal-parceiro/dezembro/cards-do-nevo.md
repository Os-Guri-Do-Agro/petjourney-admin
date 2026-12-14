# Cards do Luís no quadro de dezembro (Nevo), copiados em 14/12/2026

Descrição e comentários de cada card aberto do Luís (fora as Propostas de Evolução), em ordem de prazo, como estavam no Nevo depois da organização de 14/12. Os guias anexados estão em `guias/`. A fonte da verdade continua sendo o Nevo: antes de começar um card, reconfira se o guia dele foi reanexado.

---

## PJ-09UJ1A · Portal do parceiro · E7: Hotel (fronts)

- status: IN_TESTING
- responsáveis: Luis Gustavo
- prioridade: 2
- prazo: 2026-12-10
- criado: 2026-10-21
- tags: admin, app, portal-parceiro
- guias: `guias/portal-parceiro-e7-hotel.md`
- subtarefas: PJ-57E3MH (IN_TESTING) E7-05 (app) · Boletim do hotel no app; PJ-28JU4U (DONE) E7-02 (portal) · Reservas e grade de ocupação pela API; PJ-N8E9AS (IN_TESTING) E7-03 (app) · Pedir hospedagem pelo app; PJ-21T3ER (DONE) E7-05 (portal) · Rotina, prancheta, ocorrências e boletim do hotel; PJ-BFYEFS (IN_TESTING) E7-02 (app) · Minhas reservas de hotel; PJ-OG9YPX (DONE) E7-01 (portal) · A casa do hotel pela API; PJ-62YZHU (DONE) E7-06 (portal) · Resumo do hotel pela API; PJ-GLOYC4 (DONE) E7-04 (portal) · Check-in com a carteirinha do app, estadia e check-out; PJ-6B946W (DONE) E7-03 (portal, site) · Pedido de reserva: página no site, caixa no portal

### Descrição

As telas do épico E7: Hotel, ligadas à API que fica pronta em outubro. Cada subtarefa diz a superfície, o card da API de que depende e o que fazer. O handoff (docs/implementacao-por-superficie/front-portal-parceiro-e7.md) é anexado aqui quando a API terminar.
**Superfícies:** portal (petjourney-admin), app (petjourney-app).

### Comentários

- **Luis Gustavo**, 2026-12-14 16:36: Organização de 14/12: a mãe do E7 sai de A fazer. As subtarefas do portal estão Concluídas; as três do app (PJ-57E3MH, PJ-N8E9AS e PJ-BFYEFS) estão Em teste desde 04/12, no develop do app, ainda sem push. A mãe fecha quando elas fecharem.

---

## PJ-QNR2EQ · Hotel · Ajustes após os testes do guia (portal, app e site)

- status: IN_TESTING
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-11
- criado: 2026-12-10
- tags: app, web, portal-parceiro
- guias: `guias/plano-dos-ajustes-do-hotel-10-12.md`
- subtarefas: PJ-RCD6YF (IN_TESTING) Portal · Hoje, rotina, estadia e diário; PJ-ADQ5GE (IN_TESTING) App do parceiro · Reservas, Mapa, dia a dia e A casa; PJ-AC7X3M (IN_TESTING) Portal · Reserva, pagamento, check-out e cabeçalho; PJ-ZUICRU (IN_TESTING) Portal · A casa, questionário, termos, pedidos e conta; PJ-Y5JROL (IN_TESTING) Site · Link público do hotel; PJ-QUQWBH (IN_TESTING) App do parceiro · Diário, vídeo, pedido e reserva; PJ-AIUGZ4 (IN_TESTING) Portal · Reservas, Mapa e Nova reserva; PJ-L3AOZG (IN_TESTING) App do responsável · Serviços pet, pedido de hospedagem e Pedir horário; PJ-1A2B3Q (IN_TESTING) App do responsável · Reservas, estadias e notícias

### Descrição

**Contexto:** em 10/12 o Luís testou o módulo de hotel pelo guia de testes de 08/12 e mandou o documento "Ajustes após a análise dos testes do módulo de hotel", com ajustes no portal e no app do responsável e três funcionalidades novas: vídeo no diário com a opção de tirar o som, questionário da casa antes do pedido de hospedagem, e termos da casa aceitos no pedido.
**Como está sendo feito:** em levas de frentes trabalhando ao mesmo tempo. Leva 1 (em andamento): 4 frentes no portal. Leva 2 (preparada): 3 frentes no app (responsável e parceiro) e 1 no site (link público). Leva 3: o resto do app do parceiro, seguindo as decisões do portal.
**O que depende da API:** os cards do Nicolas criados hoje, com as especificações anexadas. O front é feito contra o contrato e cada parte nova só aparece quando a API mandar o campo ou a rota:

- PJ-P5M2X6 (B1, comprovante enviado pelo responsável, prioridade 5, prazo 15/12)
- PJ-ATB8EB (B2, questionário da casa)
- PJ-7TH43K (B3, termos da casa)
- PJ-2440VK (B4, vídeo no diário)
- PJ-OP41EI (B5, ocorrência nas notícias do responsável)
- PJ-UWASUQ (B6, reservas do responsável separadas pelo estado e ligadas à estadia)
- PJ-E5DF6B (B7, serviço com nome próprio)**Já feito em 10/12** (no develop do admin, sem push): o plano e as especificações (9a409e8) e o campo de dinheiro que aceita digitar sobre o "R$ 0,00" no portal inteiro, mais o aviso de "Atualizando" das telas (8a2203a).
O plano completo, item por item, está no documento desta atividade.

### Comentários

- **Luis Gustavo**, 2026-12-10 17:18: Começado em 10/12. Agora: leva 1 com as quatro frentes do portal trabalhando. Próximo: a leva 2 (app e site) sai quando a primeira terminar; os pedidos de cada frente já estão escritos.
- **Luis Gustavo**, 2026-12-11 18:35: **Todas as frentes estão prontas e com as 9 subtarefas em "Em teste" (11/12). Nada subiu: os commits estão no develop de cada repositório, esperando o seu teste e o seu pedido de push.** - **Portal:** 6c55029, 8de631a, 75a0882, 3b950bc, 761e3df, feb9950, 1045d1d e 521bb0a (as gavetas do lado certo no árabe, achado ao conferir); a documentação em 2f257e7. - **Site:** 5d59a32. O push espera o contrato da API: o CI confere as rotas dos termos e do comprovante pelo link, que só entram com o B1 e o B3. - **App:** c0f21763 (A2), f8fbd11c (A1), 4ec69dfb (A3), cdb57a8a e e0de4548 (A5), 2715a829 (A4) e 9ebdf9c2 (A6), mais os acabamentos a2e5a0fb, 73854d03, b7a9bc2f, 7538a765, b8afd4ca e e69e5966. **A API de dev ficou fora do ar desde a madrugada de 11/12**, então tudo foi conferido com a API simulada, e nada foi gravado nela. O que depende das rotas novas fica escondido na produção e acende quando elas chegarem: tarefas do Nicolas B1 (PJ-P5M2X6), B2 (PJ-ATB8EB), B3 (PJ-7TH43K), B4 (PJ-2440VK), B5 (PJ-OP41EI), B6 (PJ-UWASUQ), B7 (PJ-E5DF6B) e B8 (PJ-B21U2D). **Fica para o aparelho:** câmera, galeria e o vídeo do diário, os seletores de data, o teclado dos termos e, no árabe, o carrossel do início e a chave de ligar.

---

## PJ-YQHCUB · App: carteira de vacina por foto sem o aviso de recurso desligado

- status: IN_TESTING
- responsáveis: Luis Gustavo
- prioridade: 2
- prazo: 2026-12-11
- criado: 2026-12-01
- tags: app, portal-parceiro
- guias: `guias/sem-flags-portal-cms-app-site.md`

### Descrição

**O que é:** Na carteira de vacina por foto, sai do app o motivo FLAG_DESLIGADA (do GET de acesso e do 503): o que pode aparecer é só o motivo do plano ou do limite do mês.
**Por que:** a flag saiu da API; o aviso de "recurso desligado" não acontece mais.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-premium@petjourney.test (senha Teste@123), pet Luna; qa-basico@petjourney.test (senha Teste@123), pet Thor.
**Passo a passo:**

- Com a qa-premium, abra a carteira de vacina por foto da Luna e envie uma foto.

- Esperado: a leitura roda, sem aviso de desligado.

- Com a qa-basico, abra a mesma tela do Thor.

- Esperado: o aviso é o do plano, nunca "recurso desligado".
**Conferir:**

- O tratamento do motivo FLAG_DESLIGADA saiu do código e o tsc passa com os tipos novos do contrato.
**É bug se:**

- aparece o aviso de recurso desligado.
**Pronto quando:** os 2 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, App, "Carteira de vacina por foto"; GET .../acesso da carteira por foto (sem FLAG_DESLIGADA).

### Comentários

- **Nicolas Castela**, 2026-12-01 19:25: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (sem-flags-portal-cms-app-site.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: Organização de 14/12: conferido no código do app, sem nada a tirar. O app ainda não tem a carteira de vacina por foto (fica para o PJ-X6LF9O), então não há o motivo FLAG_DESLIGADA em lugar nenhum. Quando a carteira por foto entrar, ela já nasce só com os motivos do plano e do limite do mês. Pode fechar.

---

## PJ-9GVQI3 · CMS: revisão dos parceiros que entraram sozinhos

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-15
- criado: 2026-12-10
- tags: cms
- guias: `guias/auto-cadastro.md`

### Descrição

**O que é:** A fila de aprovação de parceiros vira revisão a posteriori: GET /parceiro?credenciamento=AUTOMATICO, mais novos primeiro, com a razão social da Receita ao lado da situação do CNPJ. A ação é suspender (com motivo) e reativar. Disputa de CNPJ: limpar o CNPJ do impostor e suspender. Criar parceiro pelo CMS agora nasce aprovado.
**Por que:** ninguém mais espera aprovação; o CMS precisa achar rápido quem entrou e agir se algo estiver errado.
**Como testar**
**Onde testar:** CMS de dev (cms-dev) ou CMS local apontando para a API de dev, no Chrome.
**Conta pronta:** sua conta de administrador do CMS de dev.
**Antes de começar:** cadastre um estabelecimento novo pelo app de dev (card do app) para aparecer na revisão.
**Passo a passo:**

- Abra a revisão de parceiros.

- Esperado: o estabelecimento novo aparece no topo, com a data do credenciamento automático e a razão social da Receita (ou vazia enquanto consulta).

- Suspenda com um motivo.

- Esperado: o parceiro fica suspenso e, no portal, os módulos ficam só para consulta.

- Reative.

- Esperado: volta a operar.

- Crie um parceiro pelo CMS.

- Esperado: nasce aprovado.
**Conferir:**

- O filtro credenciamento=PESSOA lista os que um admin aprovou.

- rejeitar só aparece para pendente antigo.
**É bug se:**

- a lista não mostra os novos;

- suspender não fecha a escrita no portal.
**Pronto quando:** os 4 passos e o Conferir passam no CMS contra a API de dev, e o typecheck e os testes do CMS ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção "CMS", "A fila vira revisão a posteriori";

- este card substitui "CMS: criar parceiro manda para a fila de aprovação".

### Comentários

- **Nicolas Castela**, 2026-12-10 22:29: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (auto-cadastro.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-CDAZ5T · Portal: aviso dos termos e da verificação para aparecer ao público

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-15
- criado: 2026-12-10
- tags: portal-parceiro
- guias: `guias/auto-cadastro.md`

### Descrição

**O que é:** Com termos.aceita falso no /eu, o portal mostra um aviso fixo; o DONO tem o botão "Aceitar" (POST /parceiro/portal/termos/aceitar). Com verificado.ok falso, a área do estabelecimento explica que, para aparecer ao público, o dono precisa enviar a identidade em Minha identidade e esperar a aprovação; publicar ou escolher o endereço sem a verificação mostra o aviso (409 PARCEIRO_NAO_VERIFICADO). O DONO acrescenta Clínica ou Hotel pelo cadastro e o menu aparece na hora.
**Por que:** o estabelecimento opera na hora, mas só aparece ao público (página, busca, agendamento e reserva online, proposta de vínculo por e-mail ou link) com a identidade do dono aprovada; e o aceite dos termos passou a ser registrado.
**Depende de:** o card "Site: página dos termos do parceiro".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** o DONO do estabelecimento que você cadastrou no card do app (ou cadastre um pelo portal com outro e-mail seu).
**Passo a passo:**

- Entre no portal com o DONO novo.

- Esperado: o aviso dos termos aparece no topo com o link; o botão "Aceitar" está lá.

- Toque em "Aceitar".

- Esperado: o aviso some e não volta ao recarregar.

- Abra o perfil do estabelecimento e tente publicar a página.

- Esperado: aparece o aviso para enviar a identidade; a página não publica.

- No cadastro do estabelecimento, acrescente Hotel e creche e salve.

- Esperado: o menu do hotel aparece sem passar pelo suporte.
**Conferir:**

- Outros papéis veem o aviso dos termos sem o botão.

- Nada do portal é bloqueado por termos pendentes ou falta de verificação.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o portal bloqueia pacientes ou agenda por falta de verificação;

- o gestor consegue aceitar os termos.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção "Portal";

- pendenciasParaPublicar ganha VERIFICACAO; o 409 PARCEIRO_CATEGORIA_PELO_SUPORTE não sai mais para Clínica e Hotel (ONG continua).

### Comentários

- **Nicolas Castela**, 2026-12-10 22:29: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (auto-cadastro.md) tem as rotas, os erros e os textos. Antes deste, faça "Site: página dos termos do parceiro". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-E4VD9U · App: cadastro do estabelecimento vai direto ao portal, sem aprovação

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-15
- criado: 2026-12-10
- tags: app
- guias: `guias/auto-cadastro.md`

### Descrição

**O que é:** O cadastro do estabelecimento nasce aprovado: o app troca o token e vai direto ao portal, sem a tela "aguardando aprovação". O formulário mostra o link e o aceite dos termos (GET /parceiro/termos) e manda aceiteDosTermos. Clínica, farmácia e ONG exigem o CNPJ; veterinário autônomo exige o CRMV. Programa pedido no cadastro aparece "em análise".
**Por que:** decisão do Nicolas (10/12): qualquer estabelecimento usa a plataforma na hora; só os programas de afiliado e participativo passam pelo admin.
**Depende de:** o card "Site: página dos termos do parceiro".
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** a conta nova do passo "Antes de começar".
**Antes de começar:** crie uma conta nova no app de dev com outro e-mail seu (cada conta cadastra até 3 estabelecimentos por dia, e a mesma rede até 5).
**Passo a passo:**

- Abra "Cadastrar meu estabelecimento", escolha Clínica veterinária e tente salvar sem CNPJ.

- Esperado: o campo CNPJ fica marcado (400 PARCEIRO_CNPJ_OBRIGATORIO).

- Preencha um CNPJ de teste com dígito válido, marque o programa de afiliado, aceite os termos e salve.

- Esperado: o app vai direto ao portal do estabelecimento, sem "aguardando aprovação"; aparece "O programa de afiliado está em análise".

- No portal do app, cadastre um paciente.

- Esperado: funciona na hora (a Clínica já está ativa).

- Cadastre um veterinário autônomo sem CRMV com a mesma conta.

- Esperado: o campo CRMV fica marcado (400 PARCEIRO_CRMV_OBRIGATORIO).
**Conferir:**

- A tela "aguardando aprovação" só aparece para statusAuditoria PENDENTE (legado).

- Com 429 PARCEIRO_CADASTRO_TAXA_EXCEDIDA, a tela mostra a message e não tenta em laço.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o app ainda mostra "aguardando aprovação" depois do cadastro novo;

- o cadastro sai sem o aceite dos termos na tela.
**Pronto quando:** os 4 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção "App";

- ParceiroAuditBanner e ParceiroStatusPanel: "em análise" só para PENDENTE; programas por GET /parceiro/portal/status.

### Comentários

- **Nicolas Castela**, 2026-12-10 22:29: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (auto-cadastro.md) tem as rotas, os erros e os textos. Antes deste, faça "Site: página dos termos do parceiro". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-6FVTKW · Site: página dos termos do parceiro

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-15
- criado: 2026-12-10
- tags: web
- guias: `guias/auto-cadastro.md`

### Descrição

**O que é:** Publicar a cláusula dos termos do parceiro (seção 4.4 do parecer interno de 30/10) em petjourney.health/termos-do-parceiro, versão 2026-12-10. O app e o portal mostram esse link no aceite.
**Por que:** o aceite dos termos passou a ser registrado com versão; sem a página, o link do aceite abre vazio.
**Como testar**
**Onde testar:** site de dev (landing-page-dev) ou site local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** não precisa de conta.
**Passo a passo:**

- Abra /termos-do-parceiro no site de dev.

- Esperado: a página abre com o texto e a data da versão (10/12/2026).

- Chame GET /parceiro/termos na API de dev.

- Esperado: a url devolvida é a desta página.
**Conferir:**

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a página dá 404;

- a versão na página não é a da API.
**Pronto quando:** os 2 passos e o Conferir passam contra a API de dev, e o typecheck e os testes do site ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção "Site";

- texto em docs/nicolas/parecer-interno-juridico-portal-2026-10-30.md, seção 4.4 (o Nicolas revisa o texto final com o jurídico depois).

### Comentários

- **Nicolas Castela**, 2026-12-10 22:30: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (auto-cadastro.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-UJ1VZ9 · Site: cadastro do parceiro chama a API direto, sem o proxy

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-15
- criado: 2026-12-10
- tags: web
- guias: `guias/auto-cadastro.md`

### Descrição

**O que é:** A página /cadastro do site manda o POST /parceiro/portal/cadastro direto do navegador para a API (API_PUBLICA_URL, o mesmo caminho que o next.config.ts já usa para as rotas que limitam por IP), e não mais pelo /api/proxy.
**Por que:** pelo proxy, todo mundo chega à API com o IP do servidor do site, e o limite de 5 cadastros por dia por rede vira um só para o site inteiro: o 6º cadastro do dia pelo site leva 429.
**Como testar**
**Onde testar:** site de dev (landing-page-dev) ou site local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** duas contas suas de usuário no dev (o cadastro exige login).
**Passo a passo:**

- Abra /cadastro com a aba Rede aberta e cadastre um estabelecimento com a primeira conta.

- Esperado: o POST vai para o endereço da API, não para /api/proxy.

- Num navegador anônimo, faça o mesmo com a segunda conta.

- Esperado: também cadastra; nenhum 429.
**É bug se:**

- o POST do cadastro ainda passa por /api/proxy.
**Pronto quando:** os 2 passos passam contra a API de dev, e o typecheck e os testes do site ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção "Site";

- src/service/parceiro/parceiro-service.ts:78-80 e src/components/cadastro/ParceiroSignupForm.tsx:412.

### Comentários

- **Nicolas Castela**, 2026-12-10 22:30: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (auto-cadastro.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-FJAKM1 · CMS: aprovar afiliado mostra o que falta (identidade e CNPJ)

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-15
- criado: 2026-12-10
- tags: cms
- guias: `guias/auto-cadastro.md`

### Descrição

**O que é:** A aprovação do afiliado e do participativo passou a conferir o que o antigo aprovar do credenciamento conferia: identidade do dono, CNPJ ativo (ou conferido à mão com motivo) e CRMV do veterinário autônomo. O CMS mostra a lista faltando inteira e oferece a conferência à mão do CNPJ quando a Receita não confirma.
**Por que:** é onde o dinheiro chega ao parceiro: confirmar quem é antes de pagar participação.
**Como testar**
**Onde testar:** CMS de dev (cms-dev) ou CMS local apontando para a API de dev, no Chrome.
**Conta pronta:** sua conta de administrador do CMS de dev.
**Antes de começar:** use o estabelecimento novo do card do app, com o afiliado pedido e a identidade do dono ainda não enviada.
**Passo a passo:**

- Na fila de programas, aprove o afiliado dele.

- Esperado: 400 com faltando PARCEIRO_IDENTIDADE_DO_DONO_PENDENTE; a tela mostra a lista inteira.

- Aprove a identidade do dono e aprove o afiliado de novo.

- Esperado: afiliado ativo; no portal, a indicação mostra o código e o QR.
**Conferir:**

- Com 409 PARCEIRO_CNPJ_NAO_CONSULTADO, a tela oferece conferir à mão com motivo (protocolo CNP).

- Com 409 PARCEIRO_MUDOU_DESDE_A_TELA, a tela recarrega.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o afiliado aprova sem a identidade do dono.
**Pronto quando:** os 2 passos e o Conferir passam no CMS contra a API de dev, e o typecheck e os testes do CMS ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção "Programas";

- POST /parceiro/:id/modos/:modo/aprovar com o corpo opcional cnpj, atualizadoEm, cnpjConferidoAMao e motivoCnpjConferidoAMao.

### Comentários

- **Nicolas Castela**, 2026-12-10 22:29: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (auto-cadastro.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-M5SATT · Ajustes de rastreamento GA4 na Landing Page

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 2
- prazo: 2026-12-15
- criado: 2026-12-02
- tags: -
- guias: -

### Descrição

(sem descrição)

### Comentários

(nenhum)

---

## PJ-GGY682 · App: hotel cadastra o hóspede novo dentro da reserva

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-16
- criado: 2026-12-10
- tags: app, portal-parceiro
- guias: `guias/hotel-hospede-novo.md`

### Descrição

**O que é:** No app do parceiro, o passo do animal da reserva nova ganha "Cadastrar novo", com o mesmo comportamento do portal: animal e responsável novos numa chamada só, nada cadastrado se a reserva falhar, e o aviso de telefone ou CPF repetido.
**Por que:** hoje, no app, a casa só com Hotel não tem onde cadastrar o hóspede: a busca diz "Nenhum animal ativo" e para ali.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. No app, entre com essa conta e troque para o perfil da Clínica e Hotel Demo.
**Passo a passo:**

- No app, no perfil do parceiro, abra Hotel e depois Reservas. Em "Nova reserva", no passo do animal, toque em "Cadastrar novo". Preencha um animal novo (nome, espécie, porte, nascimento) e um responsável novo com um telefone que ninguém da casa usa. Escolha uma baia livre e datas da semana que vem.

- Esperado: a simulação mostra vaga e orçamento antes de confirmar.

- Confirme a reserva.

- Esperado: a reserva aparece PENDENTE e a tela oferece "Abrir ficha" do animal novo; a ficha está na lista de pacientes.

- Faça outra reserva com hóspede novo, mas escolha uma baia já ocupada nas mesmas datas.

- Esperado: a tela mostra que a baia está ocupada; o animal e o responsável desse formulário NÃO aparecem na lista de pacientes nem de clientes.

- Faça outra reserva com hóspede novo usando o telefone do responsável criado no passo 2.

- Esperado: aviso "Já existe (nome) (•••• últimos 4 dígitos) na casa", com "Usar este cadastro" e "É outra pessoa".

- Toque em "Usar este cadastro" e confirme.

- Esperado: a reserva sai com o responsável que já existia; nenhum cliente novo foi criado.

- Repita o passo 4 com outro animal e toque em "É outra pessoa".

- Esperado: a reserva sai e nasce um segundo cliente com o mesmo telefone.
**Conferir:**

- Mande sempre o Idempotency-Key.

- O porte é obrigatório no formulário do animal novo.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- sobra cliente ou animal depois de uma reserva recusada;

- o aviso de duplicado mostra o telefone inteiro.
**Pronto quando:** os 6 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "Rota alterada", "Erros" e "RESPONSAVEL_EXISTENTE";

- a lista de espera continua só com animal já cadastrado (esperaId não serve com hóspede novo).

### Comentários

- **Nicolas Castela**, 2026-12-10 16:37: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (hotel-hospede-novo.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 18/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: Prazo adiantado por ser urgente. Hoje a reserva do app cadastra o animal em duas chamadas; o guia pede uma só, com o hospedeNovo (o portal já faz assim no PJ-GLXW9L, que está Em teste). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-A8MMMT · App: permitir que a clínica receba o cadastro do pet

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-16
- criado: 2026-12-01
- tags: app, portal-parceiro
- guias: `guias/sem-flags-portal-cms-app-site.md`

### Descrição

**O que é:** Em Minhas clínicas, o grupo com aceiteDoCadastroPendente mostra um cartão com a frase "A clínica recebe também o cadastro do pet: nascimento, sexo, raça, castração, porte, pelagem e microchip." e o botão "Permitir" (só para o dono). O app novo manda a versão no X-App-Version, e a próxima versão das lojas precisa ser 1.3.7 ou mais nova.
**Por que:** a ficha do pet só chega à clínica para quem aceitou o texto com essa frase (LGPD).
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-bruna@petjourney.test (senha Teste@123), ligada à Clínica e Hotel Demo; a clínica age pelo portal com portal-demo@petjourney.test (senha Teste@123). Para o vínculo novo: qa-premium@petjourney.test (senha Teste@123), pet Luna.
**Passo a passo:**

- Com a qa-bruna, abra Minhas clínicas.

- Esperado: o cartão com a frase e "Permitir" no grupo da Clínica e Hotel Demo (o vínculo dela é de antes da regra).

- Toque em "Permitir".

- Esperado: o cartão some; no portal, a ficha da Fubá passa a mostrar nascimento, sexo, raça, castração, porte, pelagem e microchip.

- Com a qa-premium no app novo (1.3.7), ligue a Luna à Clínica e Hotel Demo pelo código da clínica e aceite no portal.

- Esperado: o cartão não aparece nesse vínculo (o aceite já valeu).
**Conferir:**

- O botão "Permitir" só aparece com podeAlterarConsentimento true (para a família, a API responde 403 SOMENTE_LEITURA).

- A versão do app em app.json/eas é 1.3.7 ou mais nova antes de ir para a loja.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o cartão aparece com o botão para quem não é o dono.
**Pronto quando:** os 3 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, App, "Ficha do app (LGPD)";

- GET /tutor/clinica/clinicas (aceiteDoCadastroPendente, podeAlterarConsentimento); POST /tutor/clinica/clinicas/:parceiroId/aceite-do-cadastro (sem corpo).

### Comentários

- **Nicolas Castela**, 2026-12-01 19:27: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (sem-flags-portal-cms-app-site.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 04/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: O app ainda não lê o aceiteDoCadastroPendente nem chama o .../aceite-do-cadastro. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-6DS2ID · trocar o termo "parceiro" por "profissional"

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-16
- criado: 2026-12-11
- tags: -
- guias: -

### Descrição

hoje na área parceiro no app e plataforma não tem somente parceiro indicação e conteudo, virou um portal profissional também. 
muitos profissionais ao se cadastrarem recebem um choque de informação logo de incio, sem entender o que de fato tem dentro desse app, parecendo somente parceria, mas hoje é uma área profissional em DENTRO podemos ofertar uma área para parceria, que no caso é a afiliação e conteudo.

### Comentários

- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 12/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: Sem guia. Antes de trocar, levantar onde "parceiro" aparece no app e no portal (textos nos 6 idiomas) e separar a área profissional do que continua sendo parceria (afiliação e conteúdo). Vai junto com o PJ-O5ZOSN e com o auto-cadastro, que mexem na mesma entrada. Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-O5ZOSN · Colocar dentro do app parceiro um botão visivel e tambem aparecer um card, mostrando e redirecionando o profissional para o portal desktop

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-16
- criado: 2026-12-11
- tags: -
- guias: -

### Descrição

se um profissional baixar o app, criar a conta pelo app parceiro, ele não sabe que existe um portal desktop para ele. 
ele so fica sabendo se acessar as redes sociais e procurar pelo link do portal. 
precisa de deixar evidente tanto no app, como no portal desktop que existe outra forma de uso "desktop e mobile"

### Comentários

- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 14/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: Sem guia. Vai junto com o PJ-6DS2ID e com o auto-cadastro (PJ-E4VD9U, que leva o cadastro direto ao portal). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-SFSS3M · Portal: verificação de identidade mostra o erro de imagem grande no campo certo

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-16
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/upload-de-imagem.md`

### Descrição

**O que é:** Na verificação de identidade, o 422 IMAGEM_GRANDE_DEMAIS traz o campo (documento, documentoVerso ou selfie), e a tela põe a mensagem no arquivo certo, como já faz com IDENTIDADE_ARQUIVO_INVALIDO.
**Por que:** com três arquivos no mesmo envio, a pessoa precisa saber qual trocar.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** o DONO de um parceiro novo que você cadastra pelo portal de dev com outro e-mail seu, ainda sem a identidade enviada.
**Antes de começar:** tenha um PNG de 7000 x 7000 px com 16 bits por canal (magick -size 7000x7000 xc:white -depth 16 png48:pesado.png; o arquivo fica pequeno, mas não cabe na memória de decodificar).
**Passo a passo:**

- Envie a identidade com o PNG pesado como selfie e fotos comuns no documento.

- Esperado: a mensagem aparece só no campo da selfie.

- Troque a selfie por uma foto comum e ponha o PNG pesado no verso do documento.

- Esperado: a mensagem aparece só no campo do verso.
**Conferir:**

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a mensagem aparece no topo da gaveta, sem dizer qual arquivo.
**Pronto quando:** os 2 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, item 1; src/components/settings/IdentidadeGaveta.vue:213 (tratar IMAGEM_GRANDE_DEMAIS ao lado de IDENTIDADE_ARQUIVO_INVALIDO, com detalhes.campo).

### Comentários

- **Nicolas Castela**, 2026-12-01 19:32: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (upload-de-imagem.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: A IdentidadeGaveta.vue trata o IDENTIDADE_ARQUIVO_INVALIDO, mas ainda não o IMAGEM_GRANDE_DEMAIS. Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-HR09Q3 · App: verificação de identidade mostra o erro de imagem grande no campo certo

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-16
- criado: 2026-12-01
- tags: app, portal-parceiro
- guias: `guias/upload-de-imagem.md`

### Descrição

**O que é:** Na verificação de identidade do parceiro no app, o 422 IMAGEM_GRANDE_DEMAIS traz o campo (documento, documentoVerso ou selfie), e a tela põe a mensagem no arquivo certo, como já faz com IDENTIDADE_ARQUIVO_INVALIDO.
**Por que:** com três arquivos no mesmo envio, a pessoa precisa saber qual trocar.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** o DONO de um parceiro novo que você cadastra pelo portal de dev com outro e-mail seu, ainda sem a identidade enviada. No app, entre com essa conta e abra a verificação de identidade do parceiro.
**Antes de começar:** tenha um PNG de 7000 x 7000 px com 16 bits por canal (magick -size 7000x7000 xc:white -depth 16 png48:pesado.png; o arquivo fica pequeno, mas não cabe na memória de decodificar). Para o emulador, arraste o arquivo para a janela dele: ele vai para a galeria.
**Passo a passo:**

- Envie a identidade com o PNG pesado como selfie e fotos comuns no documento.

- Esperado: a mensagem aparece só no campo da selfie.

- Troque a selfie por uma foto comum e ponha o PNG pesado no documento.

- Esperado: a mensagem aparece só no campo do documento.
**Conferir:**

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a mensagem aparece num aviso geral, sem dizer qual arquivo.
**Pronto quando:** os 2 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, item 1; src/features/parceiro/identidade/regras.ts:72 (tratar IMAGEM_GRANDE_DEMAIS ao lado de IDENTIDADE_ARQUIVO_INVALIDO, com corpo.campo).

### Comentários

- **Nicolas Castela**, 2026-12-01 19:32: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (upload-de-imagem.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: O app ainda não trata o IMAGEM_GRANDE_DEMAIS em nenhuma tela. Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-M0F1XC · App: diário aceita foto de celular de até 30 MB

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-16
- criado: 2026-12-01
- tags: app, portal-parceiro
- guias: `guias/upload-de-imagem.md`

### Descrição

**O que é:** No diário do pet (nova anotação e detalhe): o teto do arquivo conferido antes de enviar sobe de 8 MB para 30 MB na foto JPEG. PNG, WebP e HEIC seguem com 8 MB. O texto do limite na tela acompanha.
**Por que:** a foto de celular de 108 ou 200 MP tem de 25 a 30 MB: a API passou a aceitar, mas a tela ainda recusa antes de mandar.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-premium@petjourney.test (senha Teste@123), pet Luna.
**Antes de começar:** Para o emulador, arraste o arquivo para a janela dele: ele vai para a galeria.
**Passo a passo:**

- Com a qa-premium, poste no diário da Luna uma foto JPEG entre 20 e 30 MB (foto de 108 ou 200 MP do celular; ou gere com o ImageMagick, magick -size 10000x10000 plasma: -quality 95 foto-grande.jpg, e confira que ficou entre 20 e 30 MB).

- Esperado: sobe sem erro (a API reduz a foto antes de gravar).

- Repita com uma JPEG de mais de 30 MB.

- Esperado: a tela recusa antes de mandar, com o texto do limite novo (30 MB).

- Poste um PNG de 9 MB.

- Esperado: a tela recusa antes de mandar (PNG segue com 8 MB).
**Conferir:**

- O teto é conferido pelo tipo do arquivo: 30 MB para JPEG, o teto de antes para os outros tipos.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a foto JPEG de 25 MB é recusada pela tela;

- o texto do limite ainda fala no teto antigo.
**Pronto quando:** os 3 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, "Teto de 30 MB" e "Itens de card para o Luís"; src/features/diario-pet/types.ts:263 (DIARIO_PET_MAX_FOTO_BYTES), usado em app/screens/diario-pet/detalhe.tsx:346 e src/features/diario-pet/components/DiarioPetFormScreen.tsx:506.

- POST /diario-pet/:id/foto (JPEG 30 MB; PNG 8 MB; HEIC 8 MB).

### Comentários

- **Nicolas Castela**, 2026-12-01 19:32: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (upload-de-imagem.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: O DIARIO_PET_MAX_FOTO_BYTES segue 8 MB em src/features/diario-pet/types.ts. Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-L7778S · App: pré-consulta aceita foto de celular de até 30 MB

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-16
- criado: 2026-12-01
- tags: app, portal-parceiro
- guias: `guias/upload-de-imagem.md`

### Descrição

**O que é:** Na pré-consulta: o teto do arquivo conferido antes de enviar sobe de 8 MB para 30 MB na foto JPEG. PNG segue com 8 MB; o texto da foto grande (preConsulta.erro.fotoGrande), que hoje diz "passa de 8 MB", muda para o teto novo. O texto do limite na tela acompanha.
**Por que:** a foto de celular de 108 ou 200 MP tem de 25 a 30 MB: a API passou a aceitar, mas a tela ainda recusa antes de mandar.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-bruna@petjourney.test (senha Teste@123), ligada à Clínica e Hotel Demo; a clínica age pelo portal com portal-demo@petjourney.test (senha Teste@123).
**Antes de começar:** no portal, abra uma pré-consulta para um agendamento da Fubá. Para o emulador, arraste o arquivo para a janela dele: ele vai para a galeria.
**Passo a passo:**

- Com a qa-bruna, anexe na pré-consulta da Fubá uma foto JPEG entre 20 e 30 MB (foto de 108 ou 200 MP do celular; ou gere com o ImageMagick, magick -size 10000x10000 plasma: -quality 95 foto-grande.jpg, e confira que ficou entre 20 e 30 MB).

- Esperado: sobe sem erro (a API reduz a foto antes de gravar).

- Repita com uma JPEG de mais de 30 MB.

- Esperado: a tela recusa antes de mandar, com o texto do limite novo (30 MB).

- Anexe um PNG de 9 MB.

- Esperado: a tela recusa antes de mandar, com o texto da foto grande.
**Conferir:**

- O teto é conferido pelo tipo do arquivo: 30 MB para JPEG, o teto de antes para os outros tipos.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a foto JPEG de 25 MB é recusada pela tela;

- o texto do limite ainda fala no teto antigo.
**Pronto quando:** os 3 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, "Teto de 30 MB" e "Itens de card para o Luís"; services/clinica/pre-consulta-service.ts:119 (FOTO_DA_PRE_CONSULTA_MAX_BYTES), usado em app/screens/clinica/pre-consulta.tsx:211; texto preConsulta.erro.fotoGrande nos 6 locales; no portal, o contrato src/features/clinico/contrato/responsavel.ts:422 (fotoDaPreConsultaMaxBytes) também diz 8 MB: suba junto.

- Foto da pré-consulta: JPEG 30 MB; PNG 8 MB.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:32: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (upload-de-imagem.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: O FOTO_DA_PRE_CONSULTA_MAX_BYTES segue 8 MB em services/clinica/pre-consulta-service.ts. Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-TXWDWH · Portal: verificação de identidade aceita foto de até 30 MB

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-16
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/upload-de-imagem.md`

### Descrição

**O que é:** Na verificação de identidade (documento, verso e selfie): o teto do arquivo conferido antes de enviar sobe de 8 MB para 30 MB na foto JPEG. PNG e WebP também vão até 30 MB (a API sempre reduz essas fotos); o PDF do documento segue com 8 MB. O texto do limite na tela acompanha.
**Por que:** a foto de celular de 108 ou 200 MP tem de 25 a 30 MB: a API passou a aceitar, mas a tela ainda recusa antes de mandar.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** o DONO de um parceiro novo que você cadastra pelo portal de dev com outro e-mail seu, ainda sem a identidade enviada.
**Passo a passo:**

- Envie como foto do documento uma foto JPEG entre 20 e 30 MB (foto de 108 ou 200 MP do celular; ou gere com o ImageMagick, magick -size 10000x10000 plasma: -quality 95 foto-grande.jpg, e confira que ficou entre 20 e 30 MB).

- Esperado: sobe sem erro (a API reduz a foto antes de gravar).

- Repita com uma JPEG de mais de 30 MB.

- Esperado: a tela recusa antes de mandar, com o texto do limite novo (30 MB).

- Envie um PDF de 9 MB como documento.

- Esperado: a tela recusa antes de mandar (PDF segue com 8 MB).
**Conferir:**

- O teto é conferido pelo tipo do arquivo: 30 MB para JPEG, o teto de antes para os outros tipos.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a foto JPEG de 25 MB é recusada pela tela;

- o texto do limite ainda fala no teto antigo.
**Pronto quando:** os 3 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, "Teto de 30 MB" e "Itens de card para o Luís"; src/service/parceiro/identidade-service.ts:38 (TAMANHO_MAXIMO: 30 MB para foto, 8 MB para PDF).

- Documento e selfie da identidade: JPEG, PNG e WebP 30 MB; PDF 8 MB.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:32: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (upload-de-imagem.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: O TAMANHO_MAXIMO segue 8 MB em src/service/parceiro/identidade-service.ts. Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-EOUNUT · Portal: foto do boletim da internação aceita até 30 MB

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-16
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/upload-de-imagem.md`

### Descrição

**O que é:** Na foto do boletim da internação: o teto do arquivo conferido antes de enviar sobe de 12 MB para 30 MB na foto JPEG. PNG e WebP também vão até 30 MB (a API sempre reduz a foto do boletim). A demonstração do portal, que simula o teto de 12 MB, acompanha. O texto do limite na tela acompanha.
**Por que:** a foto de celular de 108 ou 200 MP tem de 25 a 30 MB: a API passou a aceitar, mas a tela ainda recusa antes de mandar.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Antes de começar:** tenha um paciente internado na Clínica e Hotel Demo.
**Passo a passo:**

- No boletim do internado, envie como foto uma foto JPEG entre 20 e 30 MB (foto de 108 ou 200 MP do celular; ou gere com o ImageMagick, magick -size 10000x10000 plasma: -quality 95 foto-grande.jpg, e confira que ficou entre 20 e 30 MB).

- Esperado: sobe sem erro (a API reduz a foto antes de gravar).

- Repita com uma JPEG de mais de 30 MB.

- Esperado: a tela recusa antes de mandar, com o texto do limite novo (30 MB).
**Conferir:**

- O teto é conferido pelo tipo do arquivo: 30 MB para JPEG, o teto de antes para os outros tipos.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a foto JPEG de 25 MB é recusada pela tela;

- o texto do limite ainda fala no teto antigo.
**Pronto quando:** os 2 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, "Teto de 30 MB" e "Itens de card para o Luís"; src/service/parceiro/boletins-da-internacao-service.ts:42 (FOTO_MAX_BYTES), usado em src/components/internacao/FotoDoBoletimGaveta.vue:122; demonstração src/demonstracao/rotas/internacao.ts:1812.

- Foto do boletim da internação: JPEG, PNG e WebP 30 MB.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:32: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (upload-de-imagem.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: O FOTO_MAX_BYTES segue 12 MB em src/service/parceiro/boletins-da-internacao-service.ts. Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-ICI674 · Portal: foto do paciente aceita até 30 MB

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-16
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/upload-de-imagem.md`

### Descrição

**O que é:** Na foto do paciente (ficha do paciente): o teto do arquivo conferido antes de enviar sobe de 8 MB para 30 MB na foto JPEG. PNG, WebP e HEIC seguem com 8 MB. O texto do limite na tela acompanha.
**Por que:** a foto de celular de 108 ou 200 MP tem de 25 a 30 MB: a API passou a aceitar, mas a tela ainda recusa antes de mandar.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Passo a passo:**

- Na ficha de um paciente, troque a foto por uma foto JPEG entre 20 e 30 MB (foto de 108 ou 200 MP do celular; ou gere com o ImageMagick, magick -size 10000x10000 plasma: -quality 95 foto-grande.jpg, e confira que ficou entre 20 e 30 MB).

- Esperado: sobe sem erro (a API reduz a foto antes de gravar).

- Repita com uma JPEG de mais de 30 MB.

- Esperado: a tela recusa antes de mandar, com o texto do limite novo (30 MB).

- Envie um PNG de 9 MB.

- Esperado: a tela recusa antes de mandar (PNG segue com 8 MB).
**Conferir:**

- O teto é conferido pelo tipo do arquivo: 30 MB para JPEG, o teto de antes para os outros tipos.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a foto JPEG de 25 MB é recusada pela tela;

- o texto do limite ainda fala no teto antigo.
**Pronto quando:** os 3 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, "Teto de 30 MB" e "Itens de card para o Luís"; src/service/parceiro/pacientes-service.ts:108 (FOTO_TAMANHO_MAX).

- Foto do paciente: JPEG 30 MB; PNG, WebP e HEIC 8 MB.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:32: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (upload-de-imagem.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: O FOTO_TAMANHO_MAX segue 8 MB em src/service/parceiro/pacientes-service.ts. Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-SD6WYZ · Portal: foto do animal da ONG aceita até 30 MB

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-16
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/upload-de-imagem.md`

### Descrição

**O que é:** Na foto do animal da ONG: o teto do arquivo conferido antes de enviar sobe de 10 MB para 30 MB na foto JPEG. PNG e WebP seguem com 10 MB. O texto do limite na tela acompanha.
**Por que:** a foto de celular de 108 ou 200 MP tem de 25 a 30 MB: a API passou a aceitar, mas a tela ainda recusa antes de mandar.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** o DONO da ONG que você cadastra e aprova em "Antes de começar".
**Antes de começar:** cadastre pelo portal de dev um parceiro novo da categoria ONG com outro e-mail seu (você é o DONO), envie a sua identidade e, no CMS de dev com a sua conta de administrador, aprove a identidade e depois o parceiro; o módulo ONG liga na aprovação.
**Passo a passo:**

- No cadastro de um animal da ONG, envie como foto uma foto JPEG entre 20 e 30 MB (foto de 108 ou 200 MP do celular; ou gere com o ImageMagick, magick -size 10000x10000 plasma: -quality 95 foto-grande.jpg, e confira que ficou entre 20 e 30 MB).

- Esperado: sobe sem erro (a API reduz a foto antes de gravar).

- Repita com uma JPEG de mais de 30 MB.

- Esperado: a tela recusa antes de mandar, com o texto do limite novo (30 MB).

- Envie um PNG de 11 MB.

- Esperado: a tela recusa antes de mandar (PNG segue com 10 MB).
**Conferir:**

- O teto é conferido pelo tipo do arquivo: 30 MB para JPEG, o teto de antes para os outros tipos.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a foto JPEG de 25 MB é recusada pela tela;

- o texto do limite ainda fala no teto antigo.
**Pronto quando:** os 3 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, "Teto de 30 MB" e "Itens de card para o Luís"; src/service/parceiro/ong-service.ts:85 (FOTO_DO_ANIMAL_MAX).

- Foto do animal da ONG: JPEG 30 MB; PNG e WebP 10 MB.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:31: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (upload-de-imagem.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: O FOTO_DO_ANIMAL_MAX segue 10 MB em src/service/parceiro/ong-service.ts. Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-V8KZN0 · Portal: laudo do atendimento aceita foto de até 30 MB

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-16
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/upload-de-imagem.md`

### Descrição

**O que é:** No laudo anexado ao atendimento: o teto do arquivo conferido antes de enviar sobe de 20 MB para 30 MB na foto JPEG. PNG e PDF seguem com 20 MB, e o envio inteiro com 40 MB, como antes. O texto do limite na tela acompanha.
**Por que:** a foto de celular de 108 ou 200 MP tem de 25 a 30 MB: a API passou a aceitar, mas a tela ainda recusa antes de mandar.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Antes de começar:** tenha um atendimento aberto na Clínica e Hotel Demo.
**Passo a passo:**

- No atendimento, anexe como laudo uma foto JPEG entre 20 e 30 MB (foto de 108 ou 200 MP do celular; ou gere com o ImageMagick, magick -size 10000x10000 plasma: -quality 95 foto-grande.jpg, e confira que ficou entre 20 e 30 MB).

- Esperado: sobe sem erro (a API reduz a foto antes de gravar).

- Repita com uma JPEG de mais de 30 MB.

- Esperado: a tela recusa antes de mandar, com o texto do limite novo (30 MB).

- Anexe dois laudos de 25 MB no mesmo envio.

- Esperado: a tela recusa antes de mandar (o envio segue com 40 MB).
**Conferir:**

- O teto é conferido pelo tipo do arquivo: 30 MB para JPEG, o teto de antes para os outros tipos.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a foto JPEG de 25 MB é recusada pela tela;

- o texto do limite ainda fala no teto antigo.
**Pronto quando:** os 3 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, "Teto de 30 MB" e "Itens de card para o Luís"; src/service/parceiro/documentos-service.ts:71 (LAUDO_MAX_BYTES; LAUDOS_MAX_BYTES_POR_ENVIO segue 40 MB).

- Laudo anexado ao atendimento: JPEG 30 MB; PNG 20 MB; PDF 20 MB; 40 MB por envio.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:31: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (upload-de-imagem.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: O LAUDO_MAX_BYTES segue 20 MB em src/service/parceiro/documentos-service.ts. Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-V7KGUO · Portal: ver o PDF do documento anulado

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-16
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/ttl-nao-e-teto.md`

### Descrição

**O que é:** No detalhe do documento ANULADO (atestado, declaração, termo), "Ver PDF anulado" busca o arquivo pela rota nova (fetch com o token, blob num iframe, sem cache), com o selo "Anulado em ... por ...". O documento emitido continua pela URL de 15 minutos. Este card cria o visualizador que a receita cancelada também usa.
**Por que:** o link de um PDF anulado parou de abrir de verdade, mas a clínica ainda precisa ver o documento (CRMV e fiscalização).
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Antes de começar:** emita e anule um atestado.
**Passo a passo:**

- Abra o atestado anulado e toque em "Ver PDF anulado".

- Esperado: o PDF aparece no iframe; a aba Rede mostra Cache-Control: no-store.

- Abra um documento emitido e toque em "Ver PDF".

- Esperado: continua pela URL de 15 minutos, como antes.

- Abra um documento em rascunho.

- Esperado: sem o botão de PDF.

- Com o override de resposta do DevTools, faça a rota nova responder 429 PDF_LEITURA_TAXA_EXCEDIDA com reason OCUPADO.

- Esperado: a mensagem da API e um botão "Tentar de novo", sem repetir sozinho em laço.
**Conferir:**

- O object URL é revogado ao fechar; nada fica em cache do service worker nem no localStorage.

- O 503 da URL do documento agora é PDF_INDISPONIVEL_NA_LEITURA (aceite também o código antigo).

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o PDF anulado abre por <a href> direto.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, Portal; GET /parceiro/portal/clinica/documentos/:id/pdf/arquivo (application/pdf);

- códigos PDF_LEITURA_TAXA_EXCEDIDA (OCUPADO, POR_HORA), PDF_INDISPONIVEL_NA_LEITURA, DOCUMENTO_NAO_EMITIDO.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (ttl-nao-e-teto.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: O portal ainda não usa a rota .../pdf/arquivo. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-PB2UB4 · Portal: ver o PDF da receita cancelada

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-16
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/ttl-nao-e-teto.md`

### Descrição

**O que é:** No detalhe da receita CANCELADA, "Ver PDF" busca o arquivo pela rota nova da receita, no mesmo visualizador do documento anulado. A receita assinada continua pela URL de 15 minutos.
**Por que:** a receita cancelada não abre mais por link, mas a clínica precisa vê-la.
**Depende de:** o card "Portal: ver o PDF do documento anulado".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Antes de começar:** assine e cancele uma receita (a conta demo assina, com CRMV e identidade aprovada).
**Passo a passo:**

- Abra a receita cancelada e toque em "Ver PDF".

- Esperado: o PDF aparece no visualizador; a aba Rede mostra a rota /receitas/:id/pdf/arquivo com Cache-Control: no-store.

- Abra uma receita assinada.

- Esperado: continua pela URL, como antes.

- Abra uma receita em rascunho.

- Esperado: sem o botão de PDF.
**Conferir:**

- O 503 da URL da receita continua RECEITA_ARQUIVO_INDISPONIVEL; o da rota nova é PDF_INDISPONIVEL_NA_LEITURA.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a receita cancelada abre por um link que não vence.
**Pronto quando:** os 3 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, Portal; GET /parceiro/portal/clinica/receitas/:id/pdf/arquivo (application/pdf);

- códigos PDF_LEITURA_TAXA_EXCEDIDA, PDF_INDISPONIVEL_NA_LEITURA, RECEITA_NAO_ASSINADA.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (ttl-nao-e-teto.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: ver o PDF do documento anulado". O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: O portal ainda não usa a rota .../pdf/arquivo. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-SBMZXW · App: reativar conta desativada pelo suporte mostra o contato

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-16
- criado: 2026-12-01
- tags: app
- guias: `guias/conta-excluida-sessao-e-portal.md`

### Descrição

**O que é:** Na tela de conta inativa, o botão "reativar" de uma conta desativada pelo suporte (inclusive a exclusão agendada) recebe "Esta conta foi desativada pelo suporte. Para reativar, fale com o suporte." e a tela troca o botão pelo contato do suporte. Conta já excluída mostra "Esta conta foi excluída e não pode ser reativada."
**Por que:** desde 01/12, só o suporte desfaz o que o suporte fez.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** duas contas novas que você cria no app de dev com outros e-mails seus.
**Antes de começar:** no CMS de dev, com a sua conta de administrador, inative a primeira conta agendando a exclusão (com prazo em dias); a segunda, inative você mesmo pela opção de inativar a conta no app.
**Passo a passo:**

- Entre com a primeira conta e toque em reativar.

- Esperado: 409 REATIVACAO_PELO_SUPORTE: a mensagem e o contato do suporte no lugar do botão.

- Entre com a segunda conta e reative.

- Esperado: reativa (201), como antes.
**Conferir:**

- Conta excluída: o token cai (401) e o app volta ao login pelo fluxo de sempre.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o botão continua tentando reativar depois do 409.
**Pronto quando:** os 2 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, App; POST /users/me/reactivate;

- códigos REATIVACAO_PELO_SUPORTE, CONTA_EXCLUIDA_NAO_REATIVA.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (conta-excluida-sessao-e-portal.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: O services/inativacao/inativacao-service.ts já chama o /users/me/reactivate, mas não trata o REATIVACAO_PELO_SUPORTE nem o CONTA_EXCLUIDA_NAO_REATIVA. Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-A07TFZ · App: foto grande demais mostra a mensagem certa

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-16
- criado: 2026-12-01
- tags: app
- guias: `guias/upload-de-imagem.md`

### Descrição

**O que é:** Em toda tela do app que envia foto, a resposta 422 IMAGEM_GRANDE_DEMAIS mostra o aviso que vem da API ("Esta imagem é grande demais para enviar. Use uma foto com resolução menor ou em JPEG.") com o botão de escolher outra foto, sem tentar de novo sozinho. Na pré-consulta, o mesmo código usa o texto da foto grande da própria tela.
**Por que:** antes aparecia "erro inesperado" ou cada tela tinha uma mensagem; o código antigo UPLOAD_IMAGEM_GRANDE_DEMAIS (400) não existe mais.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-bruna@petjourney.test (senha Teste@123), ligada à Clínica e Hotel Demo; a clínica age pelo portal com portal-demo@petjourney.test (senha Teste@123). Para a foto do pet: qa-premium@petjourney.test (senha Teste@123), pet Luna.
**Antes de começar:** tenha um PNG de 7000 x 7000 px com 16 bits por canal (magick -size 7000x7000 xc:white -depth 16 png48:pesado.png; o arquivo fica pequeno, mas não cabe na memória de decodificar). Para o emulador, arraste o arquivo para a janela dele: ele vai para a galeria. Para a pré-consulta, abra no portal uma pré-consulta para um agendamento da Fubá.
**Passo a passo:**

- Com a qa-premium, troque a foto da Luna por uma foto de 48 MP do celular (JPEG).

- Esperado: sobe sem erro.

- Com a qa-premium, poste o PNG pesado no diário da Luna.

- Esperado: o aviso com a mensagem da API e o botão de escolher outra foto; o app não tenta de novo sozinho.

- Com a qa-bruna, mande o PNG pesado na pré-consulta da Fubá.

- Esperado: o texto da foto grande da pré-consulta (preConsulta.erro.fotoGrande).
**Conferir:**

- Trate pelo codigo IMAGEM_GRANDE_DEMAIS, nunca pelo texto; o tratamento antigo de reason PIXELS e ILEGIVEL sai.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- aparece "erro inesperado";

- o app repete o envio sozinho.
**Pronto quando:** os 3 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, "O que a tela faz" e item 2 (src/features/clinica/pre-consulta.ts:216: IMAGEM_GRANDE_DEMAIS usa preConsulta.erro.fotoGrande);

- 422 IMAGEM_GRANDE_DEMAIS com codigo e formato.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (upload-de-imagem.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: O app ainda não trata o IMAGEM_GRANDE_DEMAIS em nenhuma tela. Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-0KQGJK · Portal: imagem grande demais mostra a mensagem no campo

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-16
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/upload-de-imagem.md`

### Descrição

**O que é:** Em toda tela do portal que envia imagem (hotel, internação, comprovante, suporte, foto do paciente, ONG, laudo), o 422 IMAGEM_GRANDE_DEMAIS aparece ao lado do campo do arquivo, sem limpar o resto do formulário; os outros arquivos do mesmo envio seguem.
**Por que:** uma mensagem só e clara, em vez de "erro inesperado" ou de cada tela tratar de um jeito (o hotel e a internação diziam PIXELS, o suporte dizia armazenamento indisponível).
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Antes de começar:** tenha um PNG de 7000 x 7000 px com 16 bits por canal (magick -size 7000x7000 xc:white -depth 16 png48:pesado.png; o arquivo fica pequeno, mas não cabe na memória de decodificar), e um hóspede com check-in feito no hotel da Clínica e Hotel Demo.
**Passo a passo:**

- Envie o PNG pesado como foto da estadia do hóspede, com uma legenda preenchida.

- Esperado: a mensagem da API ao lado do campo do arquivo; a legenda continua preenchida.

- Abra um chamado de suporte com o PNG pesado e um print comum anexados.

- Esperado: a mensagem no campo do PNG pesado; o print sobe.
**Conferir:**

- Trate pelo codigo IMAGEM_GRANDE_DEMAIS, nunca pelo texto; o tratamento antigo de reason PIXELS sai.

- No pacote da importação do histórico, o arquivo assim continua como ANEXO_GRANDE_DEMAIS na linha dele.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o formulário é limpo depois do erro;

- aparece "erro inesperado".
**Pronto quando:** os 2 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, "O que a tela faz";

- 422 IMAGEM_GRANDE_DEMAIS (codigo, formato);

- item 5: troque UPLOAD_IMAGEM_GRANDE_DEMAIS (400) por IMAGEM_GRANDE_DEMAIS (422) no guia copiado docs/integracao-portal-parceiro/novembro/guias/portal-parceiro-e2.md:473.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (upload-de-imagem.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: Só o anexo da conta a pagar e o hotel tratam o IMAGEM_GRANDE_DEMAIS no portal. Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-BR2NXZ · App: espécie Outro sempre aceita no cadastro do pet

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 2
- prazo: 2026-12-16
- criado: 2026-12-01
- tags: app, portal-parceiro
- guias: `guias/sem-flags-portal-cms-app-site.md`

### Descrição

**O que é:** A espécie Outro passa a ser sempre aceita no cadastro do pet: sai do app o caso PET_ESPECIE_INDISPONIVEL (reason ESPECIE_INDISPONIVEL), que não existe mais no contrato.
**Por que:** a flag da espécie Outro saiu da API; o código que tratava "indisponível" ficou morto.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-premium@petjourney.test (senha Teste@123).
**Passo a passo:**

- Cadastre um pet da espécie Outro (por exemplo, uma tartaruga).

- Esperado: o pet é criado, sem aviso de espécie indisponível.

- Edite esse pet e salve.

- Esperado: salva normal.
**Conferir:**

- src/features/pet/outras-especies.ts não trata mais o PET_ESPECIE_INDISPONIVEL, e o tsc passa com os tipos novos do contrato.
**É bug se:**

- aparece o aviso de espécie indisponível.
**Pronto quando:** os 2 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, App, "Espécie OUTRO"; código que saiu do contrato: PET_ESPECIE_INDISPONIVEL.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:25: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (sem-flags-portal-cms-app-site.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: O src/features/pet/outras-especies.ts ainda trata o ESPECIE_INDISPONIVEL. O commit 6f740bb8 (30/11) tirou as flags por variável de ambiente, não este caso. Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-OBOVV5 · App: resumo dos documentos sem o aviso de recurso desligado

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 2
- prazo: 2026-12-16
- criado: 2026-12-01
- tags: app, portal-parceiro
- guias: `guias/sem-flags-portal-cms-app-site.md`

### Descrição

**O que é:** No resumo dos documentos do pet, o 503 RESUMO_DOCUMENTOS_DESLIGADO só vem com o motivo MOTOR_NAO_CONFIGURADO: sai do app o caso de "recurso desligado", e o 503 mostra que o resumo está indisponível no momento.
**Por que:** a flag saiu da API; só a falta do motor ainda deixa o resumo indisponível.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-premium@petjourney.test (senha Teste@123), pet Luna (com pelo menos um documento).
**Passo a passo:**

- Com a qa-premium, abra o resumo dos documentos da Luna.

- Esperado: o resumo é gerado, sem aviso de desligado.

- Simule o 503 com motivo MOTOR_NAO_CONFIGURADO (override da resposta no Expo dev tools ou no mock de teste).

- Esperado: a tela diz que o resumo está indisponível no momento, sem erro genérico.
**Conferir:**

- O tsc passa com os tipos novos do contrato (o motivo só tem MOTOR_NAO_CONFIGURADO).
**É bug se:**

- aparece o aviso de recurso desligado.
**Pronto quando:** os 2 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, App, "Resumo dos documentos"; 503 RESUMO_DOCUMENTOS_DESLIGADO com motivo MOTOR_NAO_CONFIGURADO.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:25: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (sem-flags-portal-cms-app-site.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 16/12: onda 1 de 4 da fila de dezembro (rápidos, vencidos e o urgente). Hoje no código: O src/features/resumo-documentos/estado.ts ainda esconde o bloco no RESUMO_DOCUMENTOS_DESLIGADO; o guia pede o aviso de indisponível no momento. Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-IMJ9EF · App: pergunta ao dono sobre como o pet está depois do atendimento

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: app
- guias: `guias/preparo-e-acompanhamento.md`

### Descrição

**O que é:** Tela nova app/screens/clinica/acompanhamento: o dono responde melhor, igual ou pior, com apetite, fezes, urina (os rótulos da pré-consulta) e um comentário. Com "pior", a tela mostra na hora os contatos da clínica. A família lê sem responder. O tipo ACOMPANHAMENTO_PEDIDO abre a tela; ACOMPANHAMENTO_COM_PIORA vai ao inbox.
**Por que:** a clínica sabe quem piorou depois da consulta e liga antes de virar emergência.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-bruna@petjourney.test (senha Teste@123), ligada à Clínica e Hotel Demo; a clínica age pelo portal com portal-demo@petjourney.test (senha Teste@123).
**Antes de começar:** no portal, finalize um atendimento (consulta) da Fubá. Para não esperar até as 10h de amanhã, com a qa-bruna chame GET /dev/simulacao/acompanhamentos?petId=<Fubá> e depois POST /dev/simulacao/acompanhamentos/<id>/enviar-agora (só no dev): o aviso chega na hora.
**Passo a passo:**

- Toque no aviso "Como está a Fubá?".

- Esperado: abre a tela nova com a pergunta.

- Responda "pior", apetite pouco e um comentário.

- Esperado: a tela mostra "Fale com a clínica agora" com os botões que vierem; nenhum outro aviso chega a você.

- Tente responder de novo.

- Esperado: a tela mostra que já foi respondido.

- Com uma conta da família da Fubá, abra o mesmo acompanhamento.

- Esperado: lê, sem os botões de responder.
**Conferir:**

- rotas-notificacao.ts tem os dois tipos (o toque não cai em Unmatched Route).

- Canal Android: ACOMPANHAMENTO_PEDIDO em "cuidado".

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o toque cai em Unmatched Route;

- a família consegue responder.
**Pronto quando:** os 4 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "A pergunta" e "rotas-notificacao.ts".

### Comentários

- **Nicolas Castela**, 2026-12-10 22:14: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (preparo-e-acompanhamento.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-1DOHZZ · Portal: menu lateral vem da API e cada pessoa personaliza o seu

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: portal-parceiro
- guias: `guias/menu-personalizavel.md`

### Descrição

**O que é:** O menu lateral passa a vir de GET /parceiro/portal/menu: só o que a pessoa pode abrir, pelos módulos ativos e pela permissão. Uma tela "Personalizar menu" deixa esconder, reordenar dentro da seção, fixar até 8 no topo e escolher o espaço inicial, salvando em PUT /menu/preferencias; "Restaurar o padrão" volta ao padrão do estabelecimento. O layout (lateral ou topo, densidade, largura, estilo, selos) sai do localStorage e passa a vir da API.
**Por que:** pedido do Nicolas: cada pessoa arruma o próprio menu, e a arrumação vale em qualquer computador e no app.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel RECEPÇÃO é o que você convida no passo 1.
**Passo a passo:**

- Em Equipe, convide um membro com o papel RECEPÇÃO usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+recepcao@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel RECEPÇÃO. Nos passos com a recepção, entre com essa conta numa janela anônima.

- Com a recepção, abra "Personalizar menu", esconda Pacientes e fixe Agenda.

- Esperado: o menu muda na hora: Pacientes some e Agenda fica no topo.

- Abra o portal noutro navegador com a mesma conta.

- Esperado: o menu vem igual (preferência na conta, não no navegador).

- Deixe uma pendência de atenção em Pacientes (ex.: correção esperando) e recarregue.

- Esperado: Pacientes aparece em "Precisa de atenção" até a pendência sumir.

- Toque em "Restaurar o padrão".

- Esperado: o menu volta ao padrão.
**Conferir:**

- Nenhum item que a pessoa não pode abrir aparece, nem na tela de personalizar.

- Com 409 MENU_VERSAO_MUDOU, a tela relê e mostra o menu atual.

- O teste espelho: toda chave do enum ChaveDoMenu tem destino no portal, e todo destino tem chave.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- aparece no menu um item sem permissão;

- a preferência não acompanha a pessoa em outro navegador.
**Pronto quando:** os 5 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "As chaves", GET e PUT do menu, e o "Precisa de atenção" pelo destinosDoMenu de GET /pendencias.

### Comentários

- **Nicolas Castela**, 2026-12-10 22:45: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (menu-personalizavel.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-JIZWGB · Portal: assistente de configuração no primeiro acesso do dono

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: portal-parceiro
- guias: `guias/onboarding-do-parceiro.md`

### Descrição

**O que é:** O dono novo cai num assistente em passos (tipo, áreas, estabelecimento, horário, serviços, espaços, equipe, financeiro, revisão). Cada passo salva na tela de verdade do assunto; o assistente lê o estado em GET /parceiro/portal/onboarding e retoma de onde parou. Os 3 primeiros são obrigatórios; os outros podem ser pulados.
**Por que:** hoje o parceiro entra num portal vazio e não sabe por onde começar; a clínica nova nem tem tipo de atendimento para marcar horário.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** a conta nova do passo "Antes de começar".
**Antes de começar:** cadastre pelo portal de dev um estabelecimento novo da categoria Clínica veterinária com outro e-mail seu (você vira o DONO), usando um CNPJ de teste com dígito válido.
**Passo a passo:**

- Entre com o dono novo.

- Esperado: o assistente abre sozinho no passo do tipo ou das áreas (o primeiro que falta).

- Escolha as áreas Agenda e Financeiro.

- Esperado: aparecem os passos Serviços, Espaços e Financeiro.

- No passo Estabelecimento, confira o formulário.

- Esperado: o nome público e o fuso já vêm sugeridos; sem endereço nem telefone sugeridos.

- Salve o estabelecimento com telefone, pule Horário, saia do portal e entre de novo.

- Esperado: o assistente volta no passo seguinte ao último feito, e Horário aparece como pulado.

- Em Serviços, use "Criar o pacote inicial".

- Esperado: nascem Consulta, Retorno, Vacinação, Exame e Consultório 1, sem preço; Serviços e Espaços ficam feitos. Chamar de novo não duplica.

- Conclua.

- Esperado: o selo da configuração some do menu e o portal abre no Início.
**Conferir:**

- Com 409 ONBOARDING_VERSAO_MUDOU, a tela recarrega o estado.

- Com 409 ONBOARDING_PASSOS_OBRIGATORIOS, a tela leva ao primeiro de faltando.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o assistente abre para quem já usava o portal antes;

- o pacote inicial grava preço ou duplica tipos.
**Pronto quando:** os 6 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "Onde o assistente aparece", "Os passos" e "Pacote inicial";

- as rotas do assistente devolvem o estado completo; recarregue depois de salvar cada passo de domínio.

### Comentários

- **Nicolas Castela**, 2026-12-10 18:07: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (onboarding-do-parceiro.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-GLXW9L · Portal: reserva do hotel com hóspede novo na própria gaveta

- status: IN_TESTING
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: portal-parceiro
- guias: `guias/hotel-hospede-novo.md`

### Descrição

**O que é:** Na gaveta "Nova reserva" do hotel, o passo do animal ganha "Cadastrar novo": a recepção cadastra o animal (com porte obrigatório) e o responsável (da casa ou novo) e reserva numa chamada só. Se a reserva não puder ser feita, nada fica cadastrado. Telefone ou CPF repetido mostra quem já existe e deixa escolher.
**Por que:** hoje o hotel só reserva animal já cadastrado; quem liga pela primeira vez precisa de dois passos e a casa só com Hotel nem tem onde cadastrar.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel CUIDADOR é o que você convida no passo 1.
**Passo a passo:**

- Em Equipe, convide um membro com o papel CUIDADOR usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+cuidador@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel CUIDADOR. Nos passos com o cuidador, entre com essa conta numa janela anônima.

- No portal, abra Hotel e depois Reservas. Em "Nova reserva", no passo do animal, toque em "Cadastrar novo". Preencha um animal novo (nome, espécie, porte, nascimento) e um responsável novo com um telefone que ninguém da casa usa. Escolha uma baia livre e datas da semana que vem.

- Esperado: a simulação mostra vaga e orçamento antes de confirmar.

- Confirme a reserva.

- Esperado: a reserva aparece PENDENTE e a tela oferece "Abrir ficha" do animal novo; a ficha está na lista de pacientes.

- Faça outra reserva com hóspede novo, mas escolha uma baia já ocupada nas mesmas datas.

- Esperado: a tela mostra que a baia está ocupada; o animal e o responsável desse formulário NÃO aparecem na lista de pacientes nem de clientes.

- Faça outra reserva com hóspede novo usando o telefone do responsável criado no passo 2.

- Esperado: aviso "Já existe (nome) (•••• últimos 4 dígitos) na casa", com "Usar este cadastro" e "É outra pessoa".

- Toque em "Usar este cadastro" e confirme.

- Esperado: a reserva sai com o responsável que já existia; nenhum cliente novo foi criado.

- Repita o passo 4 com outro animal e toque em "É outra pessoa".

- Esperado: a reserva sai e nasce um segundo cliente com o mesmo telefone.

- Entre com o cuidador e abra "Nova reserva".

- Esperado: "Cadastrar novo" não aparece (o cuidador reserva, mas não cadastra).
**Conferir:**

- Mande sempre o Idempotency-Key: repetir o mesmo pedido não cadastra de novo.

- Com motivo CPF, só aparece "Usar este cadastro" (podeConfirmar falso).

- O porte é obrigatório no formulário do animal novo.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- sobra cliente ou animal na lista depois de uma reserva recusada;

- o cuidador vê "Cadastrar novo";

- o aviso de duplicado mostra o telefone inteiro.
**Pronto quando:** os 8 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "Rota alterada", "Erros" e "RESPONSAVEL_EXISTENTE";

- POST /parceiro/portal/hotel/reservas com hospedeNovo; resposta com hospedeCadastrado.

### Comentários

- **Nicolas Castela**, 2026-12-10 16:37: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (hotel-hospede-novo.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-11 22:01: **Portal feito no develop** (commits 767d09c e b3b8060), ainda sem push: sobe na versão 0.12.0. - "Cadastrar novo" na gaveta Nova reserva, abaixo do hóspede. Some sem paciente.escrever e na reserva vinda da lista de espera. - Três passos: o pet (porte obrigatório), o responsável (cliente da casa pela busca, ou novo só com o contato) e a reserva, com o mapa e o orçamento pelo porte e a espécie. - Uma chamada só, com hospedeNovo e Idempotency-Key. - RESPONSAVEL_EXISTENTE: "Já existe (nome) (•••• 1234) na casa.", com "Usar este cadastro" e, só no telefone, "É outra pessoa". Os dois mandam de novo na hora. CPF_JA_CADASTRADO (cliente inativo): o mesmo aviso, com o nome lido do cadastro dele. - Criada: a gaveta oferece "Abrir a ficha" do pet novo (hospedeCadastrado) e "Ver a reserva". - Textos nos 6 idiomas; vue-tsc, vitest e check:i18n limpos. Conferido em uma bancada com a API simulada (claro, escuro, 1024 com toque). Falta o roteiro do card com a conta demo contra a API de dev, depois do push. Os tipos do hospedeNovo estão no serviço do portal, tirados da API: gerar o contrato hoje quebra 32 pontos fora do hotel.

---

## PJ-LJEOMH · Portal: painel do hotel abre com dois pedidos (telas/painel)

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: portal-parceiro
- guias: `guias/bff-telas.md`

### Descrição

**O que é:** O painel do hotel troca as quatro leituras e a conferência das saídas por GET /parceiro/portal/hotel/telas/painel (mais o catálogo, que fica). As saídas do dia vêm com os impedimentos e o saldo (só para quem tem hotel.valores), no lugar dos campos que o mock do portal inventava.
**Por que:** eram 6 + N pedidos em 3 ondas; na medição, o painel ficou 13% mais rápido e sem o N+1 das saídas.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel CUIDADOR é o que você convida no passo 1.
**Antes de começar:** tenha pelo menos uma hospedagem com saída prevista para hoje na Clínica e Hotel Demo.
**Passo a passo:**

- Em Equipe, convide um membro com o papel CUIDADOR usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+cuidador@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel CUIDADOR. Nos passos com o cuidador, entre com essa conta numa janela anônima.

- Abra o painel do hotel com a conta demo.

- Esperado: na aba Rede, dois pedidos (catálogo e telas/painel); as saídas de hoje mostram impedimentos e saldo.

- Entre com o cuidador numa janela anônima e abra o painel.

- Esperado: as saídas aparecem sem o saldo.
**Conferir:**

- Com passagemRecebida.pendenciasTruncado ou pendenciasTruncado, a tela avisa que há mais e busca pela rota de sempre.

- As ocorrências graves sem contato aparecem sempre inteiras.
**É bug se:**

- o cuidador vê saldo;

- o painel ainda faz as leituras antigas ao abrir.
**Pronto quando:** os 3 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 8 (painel.vue: as quatro leituras e o conferirSaidas viram um pedido).

### Comentários

- **Nicolas Castela**, 2026-12-10 23:29: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (bff-telas.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-86TBLX · App: carteirinha abre com um pedido só e sem esperar o QR

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: app
- guias: `guias/bff-telas.md`

### Descrição

**O que é:** A carteirinha troca o allinfos, as métricas e o laço que esperava o QR por GET /tutor/me/telas/carteirinha/:petId. O objeto pet tem os mesmos nomes que a tela já lê. Sem QR pronto, vem qr null com qrPendente: a tela mostra "em preparo" sem ficar girando.
**Por que:** eram de 2 a 5 pedidos (com o laço do QR) e o prontuário inteiro; agora é 1 pedido e só o que a carteirinha desenha.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-bruna@petjourney.test (senha Teste@123), ligada à Clínica e Hotel Demo; a clínica age pelo portal com portal-demo@petjourney.test (senha Teste@123). Para a família: qa-premium@petjourney.test (senha Teste@123).
**Antes de começar:** Abra a aba de rede do Flipper (ou ligue o log do axios) antes de começar.
**Passo a passo:**

- Abra a carteirinha da Fubá.

- Esperado: um pedido a telas/carteirinha; a carteirinha aparece como hoje, com o QR.

- Com a conta da família, abra a carteirinha do pet compartilhado.

- Esperado: sem o link público e sem as métricas de leitura do QR.
**Conferir:**

- Pet sem QR: "em preparo", sem laço de pedidos.

- Parte de métricas com ok falso: a tela esconde só as métricas.
**É bug se:**

- a família vê as métricas;

- a tela ainda faz o laço de allinfos esperando o QR.
**Pronto quando:** os 2 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 9 (petCard.tsx).

### Comentários

- **Nicolas Castela**, 2026-12-10 23:29: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (bff-telas.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-7PPUIN · App: aba Saúde do pet abre com um pedido só (telas/prontuario)

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: app
- guias: `guias/bff-telas.md`

### Descrição

**O que é:** A aba Saúde troca o allinfos, as vacinas da clínica, as três consultas da saúde estruturada e a leitura de receita por GET /tutor/me/telas/prontuario/:petId, semeando cada query com a parte dela. O fallback de GET /medicamento sai.
**Por que:** eram até 7 pedidos em 2 ondas; no 4G, cada pedido a menos é uma ida e volta a menos.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-bruna@petjourney.test (senha Teste@123), ligada à Clínica e Hotel Demo; a clínica age pelo portal com portal-demo@petjourney.test (senha Teste@123). Para a família: qa-premium@petjourney.test (senha Teste@123).
**Antes de começar:** Abra a aba de rede do Flipper (ou ligue o log do axios) antes de começar.
**Passo a passo:**

- Abra a aba Saúde da Fubá.

- Esperado: um pedido a telas/prontuario; diagnósticos, alergias, tratamentos e vacinas como hoje.

- Puxe para atualizar.

- Esperado: um pedido só de novo.

- Com a conta da família, abra a Saúde do pet compartilhado.

- Esperado: tudo aparece, menos o cartão de ler receita.
**Conferir:**

- Lista com truncado mostra "100+" no contador e busca o resto pela rota de sempre.

- Parte com ok falso (motivo OCUPADO ou outro) faz a query daquela parte buscar sozinha.
**É bug se:**

- a família vê o cartão de ler receita;

- a aba ainda faz os pedidos antigos ao abrir.
**Pronto quando:** os 3 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 6 (medical-record.tsx);

- não há total na saúde estruturada.

### Comentários

- **Nicolas Castela**, 2026-12-10 22:29: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (bff-telas.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-M22BEZ · Portal: ficha do paciente abre com um pedido só (telas/ficha)

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: portal-parceiro
- guias: `guias/bff-telas.md`

### Descrição

**O que é:** A ficha do paciente troca os 12 pedidos em 3 ondas por GET /parceiro/portal/clinica/telas/ficha/:pacienteId. As partes (vínculo, vacinas, resumo do app, resumo dos documentos, linha do tempo, tratamentos, documentos) vão como props aos componentes filhos; cada filho só busca sozinho quando a parte vier ok falso ou para a página seguinte.
**Por que:** na medição, a ficha caiu de 1.386 ms para 758 ms.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel RECEPÇÃO é o que você convida no passo 1.
**Antes de começar:** escolha um paciente da conta demo ligado ao app (a Fubá, da qa-bruna).
**Passo a passo:**

- Em Equipe, convide um membro com o papel RECEPÇÃO usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+recepcao@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel RECEPÇÃO. Nos passos com a recepção, entre com essa conta numa janela anônima.

- Abra a ficha da Fubá com a conta demo.

- Esperado: na aba Rede, um pedido a telas/ficha; a ficha mostra tudo como hoje.

- Entre com a recepção numa janela anônima e abra a mesma ficha.

- Esperado: cadastro, vínculo e vacinas aparecem; resumo do app, documentos, linha do tempo e tratamentos não aparecem (a recepção não lê prontuário).

- Na conta demo, role a linha do tempo até o fim.

- Esperado: a página seguinte vem pela rota de sempre, com o proximoCursor da ficha.
**Conferir:**

- Parte com motivo NAO_LIBERADO mostra o estado "não liberado" que a tela já tem.

- Parte com truncado e cursor nulo: a tela pede a rota do começo.

- Duplo clique não gera dois pedidos a mais no servidor.
**É bug se:**

- a recepção vê o resumo do app;

- a ficha ainda faz os pedidos antigos ao abrir.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 5 (FichaDoPaciente.vue e os filhos);

- o diário, as notas e o peso de casa começam no dia em que o vínculo atual foi aceito.

### Comentários

- **Nicolas Castela**, 2026-12-10 22:29: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (bff-telas.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-T0KVES · App: atalhos do parceiro vêm da API e seguem o menu da pessoa

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: app
- guias: `guias/menu-personalizavel.md`

### Descrição

**O que é:** No perfil de parceiro do app, a lista de atalhos vem de GET /parceiro/portal/menu?superficie=APP: só os destinos do app, na ordem da pessoa, sem os escondidos. Esconder ou fixar no app grava pelo mesmo PUT e vale no portal também (e vice-versa).
**Por que:** a arrumação do menu é uma só, no portal e no app.
**Depende de:** o card "Portal: menu lateral vem da API e cada pessoa personaliza o seu".
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop), apontando para a API de dev.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. No app, entre com essa conta e troque para o perfil da Clínica e Hotel Demo.
**Passo a passo:**

- Abra os atalhos do parceiro no app.

- Esperado: vêm na ordem do portal, sem o que foi escondido lá.

- Esconda um atalho no app e abra o portal.

- Esperado: o item também some do menu do portal.
**Conferir:**

- Acessos e Carteira continuam na barra fixa do app (não são personalizáveis no app).

- O mapa de cada atalho do app para a chave está no guia.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o app mostra atalho que a pessoa não pode abrir;

- esconder no app apaga o que o portal tinha escondido.
**Pronto quando:** os 2 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção "App do parceiro".

### Comentários

- **Nicolas Castela**, 2026-12-10 22:45: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (menu-personalizavel.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: menu lateral vem da API e cada pessoa personaliza o seu". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-4ROLYN · Portal: preparo de cada tipo de atendimento e política do acompanhamento

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: portal-parceiro
- guias: `guias/preparo-e-acompanhamento.md`

### Descrição

**O que é:** Na configuração de cada tipo de atendimento, a clínica monta o preparo (jejum de alimento e de água com as horas, levar exames ou amostra, caixa de transporte, suspender remédio, orientação livre), até 8 itens. Numa tela de configuração, a política do acompanhamento: ligado ou não, em quais dias depois (até 3, de 1 a 14) e para quais tipos.
**Por que:** menos ligação de véspera e menos cirurgia remarcada por jejum errado; o acompanhamento vem ligado para toda clínica e ela ajusta.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Passo a passo:**

- Abra o tipo Cirurgia e monte o preparo: jejum de alimento de 8 h, jejum de água de 2 h e caixa de transporte. Salve.

- Esperado: o preparo aparece na ordem salva; com 9 itens, a tela recusa.

- Abra a política do acompanhamento e escolha 1 e 7 dias depois, só para Consulta e Cirurgia.

- Esperado: salva e mostra a escolha.
**Conferir:**

- O PUT substitui a lista inteira; itens vazios apagam o preparo.

- Horas só aparecem para os dois jejuns.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o preparo salvo volta em outra ordem;

- a recepção consegue editar o preparo.
**Pronto quando:** os 2 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "Preparo do tipo de atendimento" e "Política de acompanhamento".

### Comentários

- **Nicolas Castela**, 2026-12-10 22:14: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (preparo-e-acompanhamento.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-B4CCBO · App: preparo no agendamento e no agendamento online

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: app
- guias: `guias/preparo-e-acompanhamento.md`

### Descrição

**O que é:** O detalhe do agendamento e a escolha do serviço no agendamento online mostram o preparo que a clínica configurou (jejum com as horas, o que levar). O lembrete da véspera já fala do preparo sozinho.
**Por que:** o responsável chega preparado: jejum certo, exames na mão, caixa de transporte.
**Depende de:** o card "Portal: preparo de cada tipo de atendimento e política do acompanhamento".
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-bruna@petjourney.test (senha Teste@123), ligada à Clínica e Hotel Demo; a clínica age pelo portal com portal-demo@petjourney.test (senha Teste@123).
**Antes de começar:** no portal, monte o preparo da Cirurgia (card do preparo) e marque uma cirurgia para a Fubá daqui a 3 dias.
**Passo a passo:**

- Abra o agendamento da Fubá.

- Esperado: aparece "Preparo: jejum de alimento de 8 h, jejum de água de 2 h, caixa de transporte".

- Abra o agendamento online da Clínica e Hotel Demo e escolha Cirurgia.

- Esperado: o preparo aparece ao escolher o serviço.
**Conferir:**

- Sem preparo, nada aparece (lista vazia).

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o preparo de outro tipo aparece no agendamento.
**Pronto quando:** os 2 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção "Preparo no agendamento e no agendamento online".

### Comentários

- **Nicolas Castela**, 2026-12-10 22:14: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (preparo-e-acompanhamento.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: preparo de cada tipo de atendimento e política do acompanhamento". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-WRVOH6 · Portal: acompanhamentos com piora, lista e contato registrado

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: portal-parceiro
- guias: `guias/preparo-e-acompanhamento.md`

### Descrição

**O que é:** Tela de acompanhamentos com filtro por situação e "sem contato"; o selo acompanhamentosComPiora no menu (tom de atenção, só para quem tem prontuário.escrever com CRMV); "Registrar contato" com uma nota interna, que tira o item do selo. A linha do tempo do paciente mostra o relato do responsável.
**Por que:** a resposta "pior" precisa chegar a quem pode agir e ficar registrada.
**Depende de:** o card "App: pergunta ao dono sobre como o pet está depois do atendimento".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel RECEPÇÃO é o que você convida no passo 1.
**Passo a passo:**

- Em Equipe, convide um membro com o papel RECEPÇÃO usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+recepcao@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel RECEPÇÃO. Nos passos com a recepção, entre com essa conta numa janela anônima.

- Depois de responder "pior" no app (card da pergunta), abra o portal com a conta demo.

- Esperado: o selo de piora aparece no menu e a lista mostra a Fubá com o relato.

- Registre o contato com uma nota.

- Esperado: o item sai do selo e mostra quando foi o contato.

- Entre com a recepção.

- Esperado: a lista aparece; o selo e "Registrar contato" não aparecem (a recepção não tem CRMV).
**Conferir:**

- O corpo do contato sem nota é {} (corpo vazio com content-type dá 400 no Fastify).

- A nota nunca vai ao app.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a recepção registra contato;

- a nota aparece para o responsável.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "Lista dos acompanhamentos", "Registrar o contato" e "Selo, aviso e linha do tempo".

### Comentários

- **Nicolas Castela**, 2026-12-10 22:14: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (preparo-e-acompanhamento.md) tem as rotas, os erros e os textos. Antes deste, faça "App: pergunta ao dono sobre como o pet está depois do atendimento". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-WJZDAI · Portal: agenda do dia abre com um pedido só (telas/agenda)

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: portal-parceiro
- guias: `guias/bff-telas.md`

### Descrição

**O que é:** A agenda do dia troca o dia, os tipos, as salas, os profissionais, a política e os lotes de contas por um pedido só, GET /parceiro/portal/clinica/telas/agenda. A releitura de minuto em minuto volta 304 quando nada mudou. A visão de semana não muda.
**Por que:** eram 6 a 7 pedidos em duas ondas; com um, a agenda com conta caiu de 722 para 472 ms na medição.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel RECEPÇÃO é o que você convida no passo 1.
**Antes de começar:** tenha horários hoje, pelo menos um com atendimento aberto e conta lançada no caixa.
**Passo a passo:**

- Em Equipe, convide um membro com o papel RECEPÇÃO usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+recepcao@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel RECEPÇÃO. Nos passos com a recepção, entre com essa conta numa janela anônima.

- Abra a agenda do dia com a conta demo.

- Esperado: na aba Rede, um pedido a telas/agenda (mais o de pendências); a coluna da conta aparece nos atendimentos.

- Espere um minuto sem mexer em nada.

- Esperado: a releitura volta 304 na aba Rede e a tela não pisca.

- Marque um horário novo e espere a releitura.

- Esperado: volta 200 com o horário novo.

- Entre com a recepção numa janela anônima e abra a agenda do dia.

- Esperado: sem a coluna da conta (a recepção não tem caixa); o resto igual.
**Conferir:**

- Com contas.ok falso, a tela cai no useContasDaLista de hoje.

- Com 429 TELA_TAXA_EXCEDIDA, a tela mantém o que já mostrava e tenta de novo depois de tenteDeNovoEmSegundos.
**É bug se:**

- a recepção vê a conta;

- a tela ainda pede tipos, salas ou profissionais ao abrir o dia.
**Pronto quando:** os 5 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 2 (AgendaDaClinica.vue: obterDia e carregarApoio viram um pedido);

- equipe substitui profissionais?ativo=true&atendeNaAgenda=true.

### Comentários

- **Nicolas Castela**, 2026-12-10 18:48: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (bff-telas.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-50SZTY · App: home abre com um pedido só (sino, clínicas e receitas)

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: app
- guias: `guias/bff-telas.md`

### Descrição

**O que é:** O home-bundle passou a trazer o número do sino, as clínicas do responsável e as receitas pendentes. A home semeia essas três queries com o bundle e tira a busca da assinatura do boot quando o bundle já trouxe.
**Por que:** a home, a tela mais aberta do app, pedia 5 coisas; com 1, no 4G, são 4 idas e voltas a menos.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-bruna@petjourney.test (senha Teste@123), ligada à Clínica e Hotel Demo; a clínica age pelo portal com portal-demo@petjourney.test (senha Teste@123).
**Antes de começar:** Abra a aba de rede do Flipper (ou ligue o log do axios) antes de começar.
**Passo a passo:**

- Abra o app e espere a home.

- Esperado: um pedido ao home-bundle; o sino, o atalho das clínicas e o cartão das receitas pendentes aparecem como hoje.

- Leia uma notificação e volte à home.

- Esperado: o número do sino diminui.
**Conferir:**

- Com null em naoLidas, clinicas ou leituraReceita, a query busca sozinha como hoje.

- Versão antiga da API (sem os campos): a home funciona como hoje.
**É bug se:**

- a home ainda pede notificacao, tutor/clinica/clinicas ou leitura-receita/pendentes ao abrir;

- o número do sino fica errado.
**Pronto quando:** os 2 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 3;

- SubscriptionContext.tsx:184-186 (fetchSubscription no boot).

### Comentários

- **Nicolas Castela**, 2026-12-10 18:48: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (bff-telas.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-YI5IA3 · Portal: menu e painel seguem as áreas escolhidas, sem esconder dado

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: portal-parceiro
- guias: `guias/onboarding-do-parceiro.md`

### Descrição

**O que é:** O menu mostra o que está nas áreas escolhidas (e o módulo e a permissão deixam); o que tem dado e não foi escolhido vai para "Mais áreas". O Meu dia e as Atividades tiram só os blocos zerados de área não escolhida (blocosForaDasAreas, pilhasForaDasAreas), e o selo de pendências segue a mesma regra.
**Por que:** a clínica que só usa agenda e financeiro não precisa ver internação e estoque, mas nunca pode perder o que já registrou.
**Depende de:** o card "Portal: assistente de configuração no primeiro acesso do dono".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Passo a passo:**

- Com a conta demo, abra "Reabrir configuração" e escolha só Agenda e Financeiro.

- Esperado: o menu mostra agenda e financeiro; internação, estoque e hotel vão para "Mais áreas" porque a conta demo tem dados neles.

- Abra o Meu dia.

- Esperado: os blocos de área não escolhida que estão zerados não aparecem; os que têm número continuam.

- Volte as áreas para todas e conclua.

- Esperado: o menu volta a ser o de antes.
**Conferir:**

- Área escolhida não libera nada: o menu continua respeitando modulos[].podeLer e permissoes.

- Com areas vazio, o menu é o de hoje.
**É bug se:**

- um item com dado some do menu;

- um bloco com número some do Meu dia.
**Pronto quando:** os 3 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "GET /eu", "Menu" e "Painel";

- areasComDados vem do GET /onboarding.

### Comentários

- **Nicolas Castela**, 2026-12-10 18:07: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (onboarding-do-parceiro.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: assistente de configuração no primeiro acesso do dono". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-QS4YLB · App: nome do pet com no máximo 80 caracteres

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: app
- guias: `guias/bff-telas.md`

### Descrição

**O que é:** A API passou a recusar o nome do pet acima de 80 caracteres. O cadastro (addPet.tsx) e a edição (editPetProfile.tsx) do app não têm limite no campo: ponha maxLength 80 nos dois e em qualquer outro campo de nome do pet.
**Por que:** achado de segurança: texto sem limite no cadastro do pet deixava uma conta encher a resposta da carteirinha.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-bruna@petjourney.test (senha Teste@123), ligada à Clínica e Hotel Demo; a clínica age pelo portal com portal-demo@petjourney.test (senha Teste@123).
**Passo a passo:**

- No cadastro de pet, tente digitar um nome com mais de 80 caracteres.

- Esperado: o campo para em 80.

- Faça o mesmo na edição do pet.

- Esperado: o campo para em 80.
**É bug se:**

- o app deixa digitar mais de 80 e a API recusa com 400.
**Pronto quando:** os 2 passos passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 10 (tetos do pet).

### Comentários

- **Nicolas Castela**, 2026-12-10 23:28: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (bff-telas.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-8QXHA7 · App: tratamento fixo respeita o teto de texto e mostra o limite de escritas

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: app
- guias: `guias/bff-telas.md`

### Descrição

**O que é:** A API passou a recusar texto acima do teto no tratamento fixo (medicamento, dose, unidade, frequência e via 200; motivo 500; observações 2.000) e mais de 120 criações e edições por hora. O formulário já fica dentro do teto; o card é conferir e tratar os erros novos.
**Por que:** achado de segurança: texto sem limite deixava uma conta encher a memória da API.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-bruna@petjourney.test (senha Teste@123), ligada à Clínica e Hotel Demo; a clínica age pelo portal com portal-demo@petjourney.test (senha Teste@123).
**Passo a passo:**

- Crie um tratamento fixo para a Fubá com observações longas (perto de 500 caracteres).

- Esperado: salva.

- Confira os maxLength do TratamentoFixoSheet.tsx e do EditorDoRemedio.tsx.

- Esperado: nenhum acima da tabela do guia.
**Conferir:**

- O 429 TRATAMENTO_ESCRITA_TAXA_EXCEDIDA mostra a message da API.

- O 400 TRATAMENTO_TEXTO_LONGO aponta o campo.
**É bug se:**

- algum maxLength do app passa do teto da API.
**Pronto quando:** os 2 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 7.

### Comentários

- **Nicolas Castela**, 2026-12-10 22:29: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (bff-telas.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-00PEYS · Portal: dono define o menu padrão do estabelecimento

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: portal-parceiro
- guias: `guias/menu-personalizavel.md`

### Descrição

**O que é:** O dono monta o menu padrão do estabelecimento (GET e PUT /parceiro/portal/menu/padrao): quem ainda não personalizou o próprio menu vê o do dono. Quem já personalizou não é afetado.
**Por que:** a recepção nova já entra com o menu enxuto, sem o dono ensinar um por um.
**Depende de:** o card "Portal: menu lateral vem da API e cada pessoa personaliza o seu".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel RECEPÇÃO é o que você convida no passo 1.
**Passo a passo:**

- Em Equipe, convide um membro com o papel RECEPÇÃO usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+recepcao@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel RECEPÇÃO. Nos passos com a recepção, entre com essa conta numa janela anônima.

- Com a conta demo, monte o padrão escondendo Financeiro e Notas fiscais.

- Esperado: salva.

- Com a recepção, toque em "Restaurar o padrão".

- Esperado: o menu da recepção fica igual ao padrão do dono.

- Com a recepção, tente abrir a tela do padrão.

- Esperado: ela não aparece (só o dono grava o padrão).
**Conferir:**

- Com 403 MENU_APENAS_DONO, a tela não oferece a ação.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o padrão novo muda o menu de quem já tinha personalizado.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção do padrão.

### Comentários

- **Nicolas Castela**, 2026-12-10 22:44: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (menu-personalizavel.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: menu lateral vem da API e cada pessoa personaliza o seu". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-ME2D4S · Portal: Início e Meu dia abrem com um pedido só

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: portal-parceiro
- guias: `guias/bff-telas.md`

### Descrição

**O que é:** O meu-dia passou a trazer o nome do profissional e do tipo de atendimento em cada horário. O Início e o Meu dia param de pedir tipos de atendimento e profissionais só para trocar id por nome.
**Por que:** eram 3 pedidos para abrir a faixa da clínica; com 1, a tela abre mais rápido, principalmente pelo Railway.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Antes de começar:** tenha pelo menos 2 horários marcados para hoje na agenda da clínica, com profissionais e tipos diferentes.
**Passo a passo:**

- Abra o Início.

- Esperado: a faixa da clínica mostra os horários com o nome do profissional e do tipo, como hoje; na aba Rede, só o meu-dia é pedido para a faixa (sem tipos-de-atendimento nem profissionais).

- Abra o Meu dia.

- Esperado: os mesmos nomes; na aba Rede, um pedido para a lista do dia.

- Desative um tipo de atendimento usado hoje e abra o Meu dia de novo.

- Esperado: o horário mostra "Atendimento" no lugar do nome, sem erro.
**Conferir:**

- useLinhaDoDia.ts e useMeuDiaDaClinica.ts usam profissionalNome e tipoNome do item.
**É bug se:**

- a tela ainda pede tipos-de-atendimento ou profissionais ao abrir;

- aparece id no lugar do nome.
**Pronto quando:** os 3 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 1;

- GET /parceiro/portal/clinica/meu-dia (campos profissionalNome e tipoNome em ItemDoPainelDto).

### Comentários

- **Nicolas Castela**, 2026-12-10 18:48: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (bff-telas.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-97N6MG · App: lembretes concluídos de todos os pets num pedido só

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: app
- guias: `guias/bff-telas.md`

### Descrição

**O que é:** Em Lembretes, aba Concluídos com "todos os pets", a tela faz um pedido a GET /lembrete/historico com os pets do seletor (inclusive os da família) em vez de um por pet, e pagina pelo header X-Proximo-Cursor. A leitura dupla da montagem sai.
**Por que:** eram N pedidos (um por pet) e a tela lia duas vezes ao abrir.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-bruna@petjourney.test (senha Teste@123), ligada à Clínica e Hotel Demo; a clínica age pelo portal com portal-demo@petjourney.test (senha Teste@123). Para a família: qa-premium@petjourney.test (senha Teste@123), que tem pet compartilhado com a família.
**Antes de começar:** Abra a aba de rede do Flipper (ou ligue o log do axios) antes de começar. Tenha pelo menos 2 pets com lembretes concluídos.
**Passo a passo:**

- Abra Lembretes, aba Concluídos, com "todos os pets".

- Esperado: um pedido a lembrete/historico com petIds; os concluídos dos pets aparecem, do mais recente para o mais antigo.

- Role até o fim da lista.

- Esperado: a próxima página vem pelo X-Proximo-Cursor, sem repetir nem pular lembretes.

- Com a conta da família, abra a mesma aba.

- Esperado: aparecem os concluídos dos pets da família também.
**Conferir:**

- Com 400 CURSOR_INVALIDO, a lista recarrega do começo.

- Só o useFocusEffect busca ao abrir (lista.tsx:285-293).
**É bug se:**

- ainda sai um pedido por pet;

- a lista repete lembretes ao rolar.
**Pronto quando:** os 3 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 4 (lista.tsx:217-235);

- até 20 petIds; acima disso, 400 LEMBRETE_HISTORICO_FILTRO_INVALIDO.

### Comentários

- **Nicolas Castela**, 2026-12-10 18:48: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (bff-telas.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-7ARC8U · Portal: reabrir configuração, gestor e áreas indisponíveis

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-18
- criado: 2026-12-10
- tags: portal-parceiro
- guias: `guias/onboarding-do-parceiro.md`

### Descrição

**O que é:** O menu tem "Configuração inicial" ou "Reabrir configuração" só para quem pode gerir. O gestor vê o assistente, mas só edita os passos com podeEditar e não vê pular, confirmar nem concluir. Área sem módulo aparece indisponível com o caminho (acrescentar o tipo de estabelecimento, ou o suporte para ONG). Banho e tosa, pet shop e adestramento veem "ainda não disponível" e a opção "só o portal comercial".
**Por que:** o assistente não pode prometer o que o estabelecimento não tem, nem deixar quem não é dono mexer na configuração.
**Depende de:** o card "Portal: assistente de configuração no primeiro acesso do dono".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Passo a passo:**

- Com a conta demo, abra "Reabrir configuração".

- Esperado: o assistente abre no passo das áreas, com as escolhas de antes mantidas.

- Entre com o gestor e abra a configuração.

- Esperado: os passos que o gestor edita aparecem; pular, confirmar e concluir não aparecem.

- Com uma conta nova de Banho e tosa (mesmo jeito do card do assistente), abra o passo das áreas.

- Esperado: as áreas vêm indisponíveis com "ainda não disponível para o seu tipo de estabelecimento" e a opção "só o portal comercial".
**Conferir:**

- Com 409 ONBOARDING_AREA_SEM_MODULO, a tela mostra o caminho de comoResolver.

- Com 403 ONBOARDING_APENAS_DONO, a tela não oferece a ação de novo.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o gestor consegue concluir ou pular;

- a tela promete agenda de banho para quem não tem o módulo.
**Pronto quando:** os 3 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "Rotas de escrita", "opcoesDeArea" e "Banho e tosa".

### Comentários

- **Nicolas Castela**, 2026-12-10 18:07: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (onboarding-do-parceiro.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: assistente de configuração no primeiro acesso do dono". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-KLSP99 · Portal: tabela de consentimentos com filtro e CSV

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-18
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/lgpd-da-clinica.md`

### Descrição

**O que é:** Menu "LGPD › Consentimentos" (DONO e GESTOR): tabela com tudo o que os responsáveis aceitaram ou recusaram na clínica (seis tipos), com filtros por tipo, situação, período e cliente e o botão "Exportar CSV". Mostra "Anonimizado" e "Responsável anterior" quando é o caso, e "não registrada" na versão do texto que o app ainda não manda.
**Por que:** é a prova que a clínica apresenta ao titular ou à ANPD.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel RECEPÇÃO é o que você convida no passo 1.
**Passo a passo:**

- Em Equipe, convide um membro com o papel RECEPÇÃO usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+recepcao@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel RECEPÇÃO. Nos passos com a recepção, entre com essa conta numa janela anônima.

- Abra Consentimentos.

- Esperado: os últimos 90 dias, com as colunas do guia.

- Filtre por "Termo clínico" e por um cliente.

- Esperado: a tabela filtra, com cursor.

- Exporte o CSV.

- Esperado: abre no Excel com separador ";".

- Peça 400 dias.

- Esperado: LGPD_PERIODO_INVALIDO.

- Com a recepção, procure o menu.

- Esperado: não aparece (lgpd.gerir).
**Conferir:**

- CSV com mais de 10.000 linhas mostra LGPD_RELATORIO_GRANDE_DEMAIS.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o nome do responsável anterior aparece.
**Pronto quando:** os 6 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 1 e Rotas; GET /parceiro/portal/lgpd/consentimentos e /consentimentos.csv;

- códigos LGPD_PERIODO_INVALIDO, CURSOR_INVALIDO, LGPD_RELATORIO_GRANDE_DEMAIS.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (lgpd-da-clinica.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 18/12: onda 2 de 4 da fila de dezembro (entrada livre e sob medida (E10), BFF, preparo e LGPD). Hoje no código: O portal ainda não chama nenhuma rota /lgpd/. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-43IFYL · Portal: registrar o pedido de dados do titular

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-18
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/lgpd-da-clinica.md`

### Descrição

**O que é:** Botão "Pedido de dados do titular" na ficha do cliente e do paciente: canal, motivo e a marcação obrigatória "Conferi a identidade de quem pede". O prazo legal de 15 dias aparece no pedido. Pedido repetido abre o que já existe. No cadastro do cliente, abaixo da observação, "vai no pedido de dados do titular".
**Por que:** é a resposta da clínica ao "quero meus dados" do art. 18 da LGPD.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Passo a passo:**

- Registre um pedido sem marcar a conferência de identidade.

- Esperado: EXPORTACAO_IDENTIDADE_NAO_CONFERIDA.

- Registre com a marcação.

- Esperado: o pedido nasce ABERTO com "vence em" 15 dias.

- Registre de novo para o mesmo cliente.

- Esperado: abre o pedido existente (jaExistia).

- Registre para um cliente anonimizado.

- Esperado: TITULAR_ANONIMIZADO.
**Conferir:**

- A lista "Pedidos do titular" mostra abertos e encerrados; vencido em vermelho.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o pedido nasce sem a conferência de identidade.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 2; GET e POST /parceiro/portal/lgpd/pedidos-do-titular; GET /pedidos-do-titular/:id;

- códigos EXPORTACAO_IDENTIDADE_NAO_CONFERIDA, TITULAR_ANONIMIZADO, CADASTRO_MESCLADO.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (lgpd-da-clinica.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 18/12: onda 2 de 4 da fila de dezembro (entrada livre e sob medida (E10), BFF, preparo e LGPD). Hoje no código: O portal ainda não chama nenhuma rota /lgpd/. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-74IC3K · Portal: gerar, baixar e entregar o pacote do titular

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-18
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/lgpd-da-clinica.md`

### Descrição

**O que é:** No pedido: "Gerar pacote" (a tela consulta a cada 3 s até ficar PRONTO), "Baixar" (fetch com o token, até 5 baixadas, guardado 7 dias, mostrando "X de 5 baixadas" e a data de expirar), o aviso para ler o resumo.html antes de entregar, "Registrar entrega" (só depois de baixar) e "Recusar" com motivo.
**Por que:** é o caminho completo de entregar os dados ao titular com prova.
**Depende de:** o card "Portal: registrar o pedido de dados do titular".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Passo a passo:**

- Gere o pacote.

- Esperado: GERANDO e depois PRONTO.

- Registre a entrega antes de baixar.

- Esperado: EXPORTACAO_NAO_BAIXADA.

- Baixe.

- Esperado: o ZIP com resumo.html, dados.json e anexos/; "1 de 5 baixadas".

- Registre a entrega em mãos.

- Esperado: ENTREGUE.

- Noutro pedido, recuse com motivo curto.

- Esperado: EXPORTACAO_MOTIVO_RECUSA (20 a 1000).
**Conferir:**

- Pacote expirado ou com baixadas esgotadas mostra "Gerar de novo".

- EXPORTACAO_ARQUIVO_INDISPONIVEL (503) pede para tentar de novo.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o pacote abre por uma URL pública.
**Pronto quando:** os 5 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 2 e "Estados do pedido";

- POST /pedidos-do-titular/:id/gerar; GET /:id/pacote (application/zip, X-Baixadas); POST /:id/entregar { canal }; POST /:id/recusar { motivo };

- códigos EXPORTACAO_* da tabela do guia.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (lgpd-da-clinica.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: registrar o pedido de dados do titular". O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 18/12: onda 2 de 4 da fila de dezembro (entrada livre e sob medida (E10), BFF, preparo e LGPD). Hoje no código: O portal ainda não chama nenhuma rota /lgpd/. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-67NL9J · Portal: promover a DONO vira convite que a pessoa aceita

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-18
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/sem-flags-portal-cms-app-site.md`

### Descrição

**O que é:** Na equipe, promover alguém a DONO não muda mais o papel na hora: mostra "Aguardando a pessoa aceitar", com cancelar e reenviar. A pessoa vê o convite em "Meus convites" ("Você foi convidado(a) para ser DONO de {empresa}...") e aceita ou recusa. Rebaixar continua na hora.
**Por que:** achado da auditoria: o dono podia emprestar a identidade de outra pessoa promovendo e rebaixando.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro a promover é o que você convida no passo 1.
**Passo a passo:**

- Em Equipe, convide um membro com o papel RECEPÇÃO usando outro e-mail seu e aceite pelo link do e-mail.

- Esperado: o membro aparece na equipe.

- Com a conta demo, promova o membro a DONO.

- Esperado: o membro mostra "Aguardando a pessoa aceitar"; o convite aparece em convites com promocaoDe.

- Promova de novo.

- Esperado: CONVITE_JA_PENDENTE.

- Abra o link do e-mail da promoção com outra conta.

- Esperado: CONVITE_NAO_ENCONTRADO.

- Com o membro, abra Meus convites e aceite.

- Esperado: ele vira DONO (jaEraMembro: true).

- Com a conta demo, rebaixe o membro.

- Esperado: vale na hora, sem convite (promocaoPendente: null).
**Conferir:**

- Recusar e cancelar deixam o papel como estava.

- Reenviar a promoção funciona como qualquer convite.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o papel muda antes do aceite.
**Pronto quando:** os 6 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, "Promover a DONO pede o aceite";

- PATCH /parceiro/portal/equipe/:usuarioId (promocaoPendente); GET /equipe (convites); GET /equipe/meus-convites; POST /meus-convites/:id/aceitar e /recusar; DELETE /convites/:id; POST /convites/:id/reenviar.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (sem-flags-portal-cms-app-site.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 18/12: onda 2 de 4 da fila de dezembro (entrada livre e sob medida (E10), BFF, preparo e LGPD). Hoje no código: A promocaoPendente só existe no modo demonstração; a equipe ainda promove a DONO na hora. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-AQ3HHT · Portal: foto do diário do app que não abre mostra o aviso certo

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 2
- prazo: 2026-12-18
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/upload-de-imagem.md`

### Descrição

**O que é:** Na ficha do paciente, ao abrir uma foto do diário que o responsável compartilhou pelo app: o motivo novo IMAGEM_GRANDE_DEMAIS mostra "não dá para abrir esta foto", e o 503 UPLOAD_PROCESSAMENTO_OCUPADO (fila de imagens cheia, com Retry-After) mostra "tente de novo em instantes" e permite tentar depois do tempo indicado.
**Por que:** antes, a fila cheia virava FORMATO_NAO_SUPORTADO de vez, e a foto parecia perdida.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. No app: qa-bruna@petjourney.test (senha Teste@123), pet Fubá.
**Antes de começar:** com a qa-bruna, poste uma foto no diário da Fubá (com a leitura do diário permitida para a Clínica e Hotel Demo).
**Passo a passo:**

- Na ficha da Fubá, abra a foto do diário do app.

- Esperado: a foto abre.

- Com o override de resposta do DevTools, faça a URL da foto responder motivo IMAGEM_GRANDE_DEMAIS.

- Esperado: "não dá para abrir esta foto", sem erro genérico.

- Faça a mesma rota responder 503 UPLOAD_PROCESSAMENTO_OCUPADO com Retry-After de 10.

- Esperado: "tente de novo em instantes"; a tela deixa tentar de novo depois de 10 segundos, sem repetir sozinha em laço.
**Conferir:**

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a fila cheia aparece como formato não suportado.
**Pronto quando:** os 3 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, "A foto do app lida pela clínica"; GET /parceiro/portal/pacientes/:id/app/fotos/:fotoId/url (motivo IMAGEM_GRANDE_DEMAIS; 503 UPLOAD_PROCESSAMENTO_OCUPADO com Retry-After).

### Comentários

- **Nicolas Castela**, 2026-12-01 19:31: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (upload-de-imagem.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-553BQ3 · Portal: aviso de prazo e contador dos pedidos do titular

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 2
- prazo: 2026-12-18
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/lgpd-da-clinica.md`

### Descrição

**O que é:** O sino recebe "pedido do titular vencendo" 3 dias antes e no dia, e o toque abre o pedido. As pendências do portal ganham o contador "Pedidos do titular", em vermelho com pedido vencido.
**Por que:** o prazo legal é de 15 dias corridos.
**Depende de:** o card "Portal: registrar o pedido de dados do titular".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Passo a passo:**

- Com um pedido perto do vencimento, abra o sino.

- Esperado: o aviso EXPORTACAO_DO_TITULAR_PRAZO; o toque abre o pedido.

- Abra as pendências.

- Esperado: o contador pedidosDoTitular com a rota /lgpd/pedidos-do-titular e o tom certo.
**Pronto quando:** os 2 passos passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, "Aviso e contador"; dados { parceiroId, pedidoId, venceEm }; GET /parceiro/portal/pendencias (pedidosDoTitular).

### Comentários

- **Nicolas Castela**, 2026-12-01 19:24: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (lgpd-da-clinica.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: registrar o pedido de dados do titular". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-WCNJ09 · Portal: foto do paciente na lista renova depois de 15 minutos

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 2
- prazo: 2026-12-18
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/ttl-nao-e-teto.md`

### Descrição

**O que é:** A URL da foto do paciente (a miniatura que vem do app) passou de 60 para 15 minutos. Ao voltar para a lista ou a ficha depois de muito tempo, a tela recarrega para não mostrar imagem quebrada.
**Por que:** imagem com URL vencida dá 400 e aparece quebrada.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Passo a passo:**

- Abra a lista de pacientes, espere 16 minutos em outra tela e volte.

- Esperado: as fotos aparecem (a lista recarregou).
**Pronto quando:** o passo passa com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, "Foto do paciente (lista e ficha)".

### Comentários

- **Nicolas Castela**, 2026-12-01 19:24: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (ttl-nao-e-teto.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-LD7D6F · App: anexo da consulta pede o link de novo depois de 15 minutos

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 1
- prazo: 2026-12-18
- criado: 2026-12-01
- tags: app
- guias: `guias/ttl-nao-e-teto.md`

### Descrição

**O que é:** O link do anexo da consulta passou de 60 para 15 minutos. A tela que segura o anexo aberto pede o link de novo ao tocar, em vez de mostrar imagem quebrada.
**Por que:** o anexo não pode quebrar porque o link venceu com a tela aberta.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-premium@petjourney.test (senha Teste@123), pet Luna.
**Antes de começar:** registre uma consulta da Luna no app com um anexo (foto ou PDF).
**Passo a passo:**

- Abra o anexo da consulta.

- Esperado: abre; a resposta da URL traz expiresInSeconds 900.

- Deixe a tela aberta 16 minutos e toque no anexo de novo.

- Esperado: abre (o app pediu outro link).
**É bug se:**

- o anexo aparece quebrado depois de 15 minutos.
**Pronto quando:** os 2 passos passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, App; GET /consulta/:id/anexos/:anexoId/url (expiresInSeconds 900).

### Comentários

- **Nicolas Castela**, 2026-12-01 19:24: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (ttl-nao-e-teto.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-P5V8I0 · Portal: pedir exames e digitar o resultado no atendimento

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-22
- criado: 2026-12-10
- tags: portal-parceiro
- guias: `guias/exames-estruturados.md`

### Descrição

**O que é:** No atendimento, o veterinário pede exames do catálogo (ou com nome livre), registra a coleta e digita o resultado de cada parâmetro vendo a faixa do paciente (espécie, porte, idade). A faixa do laboratório, quando digitada, vale no lugar da nossa. A fila de pedidos da clínica lista o que espera resultado.
**Por que:** o exame deixa de ser só PDF: vira dado que dá para comparar no tempo e mostrar ao responsável.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Antes de começar:** abra um atendimento em rascunho da Fubá com a conta demo.
**Passo a passo:**

- No atendimento, peça um hemograma e uma bioquímica.

- Esperado: o pedido aparece no atendimento e na fila de pedidos da clínica.

- Registre a coleta e abra o resultado da bioquímica.

- Esperado: os parâmetros aparecem com a faixa do paciente, ou "sem referência" enquanto o catálogo não foi revisado.

- Digite a creatinina e a faixa do laboratório, e salve.

- Esperado: o rascunho salva; recarregar mantém os valores.
**Conferir:**

- Mande o Idempotency-Key no pedido.

- Com 409 EXAME_RESULTADO_ALTERADO, a tela relê.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a faixa do laboratório não substitui a nossa;

- o pedido some ao recarregar.
**Pronto quando:** os 3 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção "Portal: rotas" e "Corpos".

### Comentários

- **Nicolas Castela**, 2026-12-10 23:53: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (exames-estruturados.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-73729J · Portal: aplicar kit no atendimento com a prévia da dose do paciente

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-22
- criado: 2026-12-11
- tags: portal-parceiro
- guias: `guias/protocolos-terapeuticos.md`

### Descrição

**O que é:** No atendimento em rascunho, o botão "Aplicar kit" abre os kits da espécie do paciente. A prévia mostra, por remédio, a dose calculada para o peso dele, com o mg real que o animal recebe, os avisos e o texto que vai ao responsável. O que pede confirmação tem um "estou ciente" por confirmação (nunca um "confirmar tudo"); recusado e indisponível aparecem com o motivo e a opção de deixar de fora. Aplicar é tudo ou nada e vira prescrições, pedido de exame e orientações.
**Por que:** o mesmo kit dá a dose certa num gato de 3 kg e num cão de 38 kg, e nada vai para a receita sem o veterinário ver e confirmar.
**Depende de:** o card "Portal: biblioteca de kits de prescrição da clínica e pessoais".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Antes de começar:** tenha um gato e um cão com peso na Clínica e Hotel Demo e um atendimento em rascunho de cada um.
**Passo a passo:**

- No atendimento do gato, toque em "Aplicar kit" e escolha o kit do card anterior.

- Esperado: a prévia mostra cada remédio com a quantidade e o mg real ao lado; a orientação aparece como o responsável vai ler.

- Faça o mesmo no atendimento do cão.

- Esperado: as doses são diferentes das do gato.

- Num item que pede confirmação, aplique sem marcar o "estou ciente".

- Esperado: 409 PROTOCOLO_EXIGE_CONFIRMACAO: a tela mostra os itens e nada muda no atendimento.

- Marque a confirmação pedida e aplique.

- Esperado: as prescrições, o pedido de exame e as orientações aparecem no atendimento.

- Tente aplicar o mesmo kit de novo.

- Esperado: 409 PROTOCOLO_JA_APLICADO: a tela mostra o kit como já aplicado.

- Noutro atendimento, abra a prévia, troque o peso do paciente no cadastro e aplique.

- Esperado: 409 PROTOCOLO_PREVIA_DESATUALIZADA: a tela mostra a prévia nova e pede as confirmações de novo.
**Conferir:**

- O aplicar manda a chaveDaPrevia e só as confirmações que a prévia pediu, item a item.

- Os exames do kit viram um pedido de exame estruturado (pedidoDeExameId na resposta): ele aparece na fila de pedidos da clínica. Antes de aplicar, a tela deixa preencher indicação, urgente e laboratório do pedido (campo pedidoDeExame do aplicar).

- Sem peso: os remédios vêm recusados com PESO_AUSENTE e a tela pede o peso (?pesoKg=).

- Depois de aplicar, a tela recarrega prescrições, documentos e conduta e usa a versao nova no próximo PATCH.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- existe um "confirmar tudo";

- aplicar com erro deixa parte do kit no atendimento;

- a tela mostra só a quantidade, sem o mg real.
**Pronto quando:** os 6 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções 3.4 e 3.6 (a conta da dose) e o "Pronto quando" do guia.

### Comentários

- **Nicolas Castela**, 2026-12-11 01:06: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (protocolos-terapeuticos.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: biblioteca de kits de prescrição da clínica e pessoais". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-XJH0GE · App: responsável aprova tudo, parte ou recusa o orçamento com a senha

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-22
- criado: 2026-12-11
- tags: app
- guias: `guias/orcamento-aprovado.md`

### Descrição

**O que é:** O aviso "Orçamento do tratamento de Fubá" abre o orçamento: itens, fases, datas sugeridas, total e validade. O dono aprova tudo, aprova parte (por item) ou recusa, lendo o texto do aceite e digitando a senha da conta. Item obrigatório não desmarca. A família vê itens, fases, datas e a situação, sem nenhum valor e sem botões.
**Por que:** o responsável decide o tratamento pelo celular, e a clínica recebe a resposta com o que foi aprovado.
**Depende de:** o card "Portal: montar e enviar o orçamento do tratamento por itens e fases".
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-bruna@petjourney.test (senha Teste@123), ligada à Clínica e Hotel Demo; a clínica age pelo portal com portal-demo@petjourney.test (senha Teste@123). Para a família: qa-premium@petjourney.test (senha Teste@123).
**Antes de começar:** envie um orçamento da Fubá pelo portal (card anterior).
**Passo a passo:**

- Toque no aviso do orçamento.

- Esperado: abre o orçamento com os itens, o total e a validade.

- Desmarque um item não obrigatório e aprove com a senha.

- Esperado: o texto do aceite aparece antes da senha; fica "Aprovado em parte" com o total aprovado.

- Logo depois de aprovar, olhe o botão "Ver conta".

- Esperado: sem comandaId, aparece "A conta aparece em instantes"; relendo em alguns segundos, o botão abre a conta.

- Com a conta da família, abra o mesmo orçamento.

- Esperado: sem valores e sem botões.

- Pelo portal, revise um orçamento enviado e tente aprovar a versão antiga no app.

- Esperado: 409 ORCAMENTO_VERSAO_ANTIGA: a tela recarrega e mostra "A clínica está revisando este orçamento".
**Conferir:**

- rotas-notificacao.ts tem ORCAMENTO_PARA_APROVAR e ORCAMENTO_RESPONDIDO; o toque não cai em Unmatched Route.

- Senha errada, sem senha própria e bloqueio (401, 403, 429) mostram a mensagem certa.

- O total recalcula na tela ao marcar e desmarcar.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a família vê algum valor;

- dá para desmarcar item obrigatório;

- o toque no aviso cai em Unmatched Route.
**Pronto quando:** os 5 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "App: rotas", "Erros do app", "Notificações novas" e "Estados de tela".

### Comentários

- **Nicolas Castela**, 2026-12-11 01:16: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (orcamento-aprovado.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: montar e enviar o orçamento do tratamento por itens e fases". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-4DSDCA · Portal: montar e enviar o orçamento do tratamento por itens e fases

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-22
- criado: 2026-12-11
- tags: portal-parceiro
- guias: `guias/orcamento-aprovado.md`

### Descrição

**O que é:** O veterinário monta um orçamento por itens e fases (consulta, exames, cirurgia, internação, pós) escolhendo da tabela de preços da clínica, marca o que é obrigatório e a validade (1 a 60 dias, padrão 15) e envia ao responsável. O preço congela no envio. Depois do envio, mudar é "Revisar" (versão nova, que pede aprovação nova). O PDF da versão enviada baixa para imprimir.
**Por que:** o responsável aprova o tratamento pelo app, com o valor por escrito, e a conta já nasce com o que foi aprovado.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Antes de começar:** tenha a tabela de preços da clínica com pelo menos uma consulta, um exame e um procedimento.
**Passo a passo:**

- Na ficha da Fubá, crie um orçamento com uma consulta, um exame (obrigatório) e uma castração, em fases diferentes.

- Esperado: salva em rascunho; o total aparece em reais; o campo de preço só aparece onde podeTrocarPreco é verdadeiro.

- Envie.

- Esperado: vira "aguardando o responsável"; o PDF baixa; editar não aparece mais.

- Mude o preço da consulta na tabela e abra o orçamento de novo.

- Esperado: o orçamento mantém o preço do envio.

- Toque em "Revisar".

- Esperado: volta a rascunho como versão 2, com os itens copiados.

- Desative na tabela um item do rascunho e tente enviar.

- Esperado: 409 ORCAMENTO_ITEM_INDISPONIVEL: a linha do item fica marcada pela ordem.
**Conferir:**

- Mande o Idempotency-Key no criar.

- Valores sempre em centavos, mostrados em reais.

- Texto que o PDF não imprime dá 422 ORCAMENTO_TEXTO_NAO_IMPRIMIVEL no campo certo.

- A copy nunca diz "assinado digitalmente".

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o orçamento enviado muda de preço quando a tabela muda;

- dá para editar um orçamento enviado sem revisar.
**Pronto quando:** os 5 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "Portal: rotas", "Criar", "Situações" e "Erros do portal".

### Comentários

- **Nicolas Castela**, 2026-12-11 01:16: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (orcamento-aprovado.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-WMXH54 · App: próximos passos do acompanhamento do pet

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-22
- criado: 2026-12-11
- tags: app
- guias: `guias/plano-cronico.md`

### Descrição

**O que é:** Tela de próximos passos do pet: por clínica e plano liberado, o rótulo, até 20 próximos (retorno, exame, pesagem, reavaliação, com data, situação e a instrução) e os 3 últimos feitos. Sem plano liberado, o estado vazio ("nenhum acompanhamento"). Os avisos PLANO_PASSO_PROXIMO e PLANO_PASSO_ATRASADO abrem essa tela.
**Por que:** o responsável sabe o que vem pela frente no tratamento do pet e recebe o lembrete na hora certa.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-bruna@petjourney.test (senha Teste@123), ligada à Clínica e Hotel Demo; a clínica age pelo portal com portal-demo@petjourney.test (senha Teste@123). Para a família: qa-premium@petjourney.test (senha Teste@123).
**Antes de começar:** libere o plano da Fubá pelo portal (card de liberar).
**Passo a passo:**

- Abra os próximos passos da Fubá.

- Esperado: o rótulo (ou "Plano de acompanhamento"), os próximos e os feitos; nenhum diagnóstico.

- Com a conta da família, abra a mesma tela.

- Esperado: vê igual, só leitura.

- Retire o plano no portal e abra de novo.

- Esperado: estado vazio, sem erro.
**Conferir:**

- rotas-notificacao.ts tem PLANO_PASSO_PROXIMO, PLANO_PASSO_ATRASADO e PLANO_PASSO_VENCIDO; o toque não cai em Unmatched Route.

- dataAlvo nulo mostra "depois do passo anterior".

- O 403 OWNERSHIP_FORBIDDEN vira estado vazio, nunca tela de erro.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- aparece diagnóstico ou nome do modelo;

- o toque no aviso cai em Unmatched Route.
**Pronto quando:** os 3 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "App (responsável)" e "Notificações novas para o app".

### Comentários

- **Nicolas Castela**, 2026-12-11 08:55: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (plano-cronico.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-7I6JYD · Portal: criar, ativar e acompanhar o plano crônico do paciente

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-22
- criado: 2026-12-11
- tags: portal-parceiro
- guias: `guias/plano-cronico.md`

### Descrição

**O que é:** No atendimento (ou na ficha do paciente), o veterinário cria o plano a partir de um modelo (o sugerido pelo diagnóstico vem destacado), ativa, conclui e dispensa passos, pausa e retoma confirmando as datas, cancela com motivo e reabre um passo em até 7 dias. O plano conclui sozinho quando todos os passos fecham. O plano concluído com um passo reaberto mostra o "Reativar plano".
**Por que:** o paciente crônico deixa de depender da memória da clínica: cada retorno, exame e pesagem tem data e situação.
**Depende de:** o card "Portal: modelos de plano de acompanhamento da clínica e pessoais".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Antes de começar:** abra um atendimento em rascunho da Fubá.
**Passo a passo:**

- No atendimento, crie o plano com o modelo "Doença renal" e ative.

- Esperado: os 9 passos aparecem com data-alvo e situação; o diagnóstico do atendimento fica no plano.

- Conclua a pesagem informando o peso; depois tente um peso absurdo (ex.: 90 kg num gato).

- Esperado: o normal conclui; o absurdo pede "confirma?" (422 PLANO_PESO_IMPLAUSIVEL) e conclui ao confirmar.

- Reabra a pesagem concluída.

- Esperado: volta a aberta; depois de 7 dias o botão some (reabrirAte).

- Pause o plano e retome confirmando as datas.

- Esperado: a retomada pede todas as datas dos passos abertos.

- Conclua a reavaliação com "Ajustar".

- Esperado: aparece "abra um atendimento para a nova receita".
**Conferir:**

- Dois navegadores concluindo o mesmo passo: um recebe 409 PLANO_PASSO_JA_CONCLUIDO e recarrega.

- O histórico mostra quem, quando e "pelo sistema" quando foi a agenda ou o atendimento.

- Plano com reativarPeloPassoId mostra o aviso e o botão "Reativar plano".

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o plano aparece para quem não tem prontuario.ler;

- a sugestão pelo diagnóstico escolhe o modelo sozinha.
**Pronto quando:** os 5 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "Plano", "Passos" e o aviso do topo (mudanças de 10 e 11/12).

### Comentários

- **Nicolas Castela**, 2026-12-11 08:55: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (plano-cronico.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: modelos de plano de acompanhamento da clínica e pessoais". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-0S45CJ · Portal: emergência avulsa em um clique, com aviso imediato à equipe

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-22
- criado: 2026-12-11
- tags: portal-parceiro
- guias: `guias/triagem.md`

### Descrição

**O que é:** O botão "Emergência" abre, num clique, a ficha rápida (animal e responsável podem ficar sem identificar), o agendamento de emergência já na sala de espera com o sinal e o aviso imediato à equipe clínica (TRIAGEM_EMERGENCIA_NA_SALA, no sino e no app do parceiro). O selo "cadastros de emergência para completar" lembra a recepção; com o telefone de um cliente da casa, a tela oferece mesclar.
**Por que:** na emergência ninguém para para preencher cadastro: o animal entra na fila e a equipe já sabe.
**Depende de:** o card "Portal: queixa e sinal de atenção na chegada à sala de espera".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel RECEPÇÃO é o que você convida no passo 1.
**Passo a passo:**

- Em Equipe, convide um membro com o papel RECEPÇÃO usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+recepcao@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel RECEPÇÃO. Nos passos com a recepção, entre com essa conta numa janela anônima.

- Com a recepção, toque em "Emergência" e salve só com "cão grande, atropelado".

- Esperado: abre o agendamento de emergência na sala de espera com o sinal; o sino da conta demo toca.

- Repita com o telefone de um cliente que já existe.

- Esperado: a triagem traz clienteRepetidoId e a tela oferece "mesclar com este cliente".

- Complete o cadastro da emergência.

- Esperado: o selo de cadastros para completar some.
**Conferir:**

- O Idempotency-Key é obrigatório: gere ao abrir o formulário e reuse no reenvio; clique duplo não cria duas emergências.

- rotas-notificacao.ts do app tem TRIAGEM_EMERGENCIA_NA_SALA; o toque não cai em Unmatched Route.

- De madrugada, o aviso vai a quem está de expediente.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o clique duplo cria duas emergências;

- o aviso não chega à equipe.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "Emergência avulsa", "Contadores e selos" e "Notificação nova".

### Comentários

- **Nicolas Castela**, 2026-12-11 11:52: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (triagem.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: queixa e sinal de atenção na chegada à sala de espera". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-3KJADS · Portal: cor de prioridade e fila da sala de espera ordenada pelo servidor

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-22
- criado: 2026-12-11
- tags: portal-parceiro
- guias: `guias/triagem.md`

### Descrição

**O que é:** O veterinário ou a enfermagem (com ficha de profissional) dá a cor (Vermelho, Laranja, Amarelo, Verde, Azul) a quem está na sala de espera; baixar a prioridade pede motivo. A sala de espera e o Meu dia vêm na ordem do servidor: cor, depois quem tem só o sinal (Laranja provisório, "falta triar"), depois a chegada. A meta de espera de cada cor só destaca (acimaDoAlvo). O histórico mostra quem deu cada cor e a queixa da hora.
**Por que:** quem está pior é atendido primeiro, e a clínica vê quem está esperando além da meta.
**Depende de:** o card "Portal: queixa e sinal de atenção na chegada à sala de espera".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Antes de começar:** deixe dois pacientes na sala de espera (um com sinal e outro sem nada).
**Passo a passo:**

- Abra a sala de espera.

- Esperado: o com sinal aparece primeiro, com o selo "falta triar".

- Dê Vermelho ao segundo paciente.

- Esperado: ele passa para o topo; os nomes das cores vêm da API (GET triagem/escala).

- Baixe o Vermelho para Verde sem motivo e depois com motivo.

- Esperado: sem motivo, a API recusa; com motivo, grava e aparece no histórico.

- Classifique o mesmo paciente em duas abas ao mesmo tempo.

- Esperado: uma grava; a outra recebe 409 TRIAGEM_ALTERADA e relê.
**Conferir:**

- A tela não reordena a fila: mostra na ordem que vem.

- Releia a fila a cada 15 segundos, depois de cada escrita e ao receber TRIAGEM_EMERGENCIA_NA_SALA.

- Dono sem ficha de profissional: 403 TRIAGEM_SO_DO_PROFISSIONAL com a mensagem de cadastrar a ficha.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a fila muda de ordem no front;

- a recepção consegue dar cor.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "Quem vê o quê", "Rotas" (classificação, fila, histórico, Meu dia), TriagemDto e ItemDaFilaDto.

### Comentários

- **Nicolas Castela**, 2026-12-11 11:52: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (triagem.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: queixa e sinal de atenção na chegada à sala de espera". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-D9JIC4 · Portal: queixa e sinal de atenção na chegada à sala de espera

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-22
- criado: 2026-12-11
- tags: portal-parceiro
- guias: `guias/triagem.md`

### Descrição

**O que é:** Ao marcar "chegou", a recepção pode escrever uma queixa curta (até 200 caracteres) e ligar o sinal de atenção ("chamar um profissional agora"), que só sobe. O sinal marcado antes da chegada (o responsável ligou avisando) chama a equipe quando o animal chega. "Chamar de novo" chama outra vez, no máximo a cada 10 minutos.
**Por que:** o animal que chega mal não espera a vez da fila comum: a equipe é chamada na hora.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel RECEPÇÃO é o que você convida no passo 1.
**Antes de começar:** tenha um agendamento de consulta de hoje da Fubá na Clínica e Hotel Demo.
**Passo a passo:**

- Em Equipe, convide um membro com o papel RECEPÇÃO usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+recepcao@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel RECEPÇÃO. Nos passos com a recepção, entre com essa conta numa janela anônima.

- Com a recepção, marque a chegada da Fubá com a queixa "vomitando desde ontem" e o sinal ligado.

- Esperado: a chegada grava junto a queixa e o sinal; desfazer a chegada desfaz os dois.

- Toque em "Chamar de novo".

- Esperado: a equipe é chamada; o botão fica desligado até proximaChamadaEm.

- Tente chamar de novo antes dos 10 minutos.

- Esperado: 429 TRIAGEM_CHAMADA_RECENTE com proximaChamadaEm.
**Conferir:**

- Mande o Idempotency-Key nas escritas.

- Agendamento de banho não mostra os controles de triagem.

- Com cor, a queixa fica só leitura para a recepção (409 TRIAGEM_QUEIXA_DEPOIS_DA_COR).

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- dá para desligar o sinal;

- a chegada simples com sinal marcado antes não chama ninguém.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "O que a tela faz", "Rotas" (chegada e registro) e "Erros".

### Comentários

- **Nicolas Castela**, 2026-12-11 11:52: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (triagem.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-D1OEH6 · App: cirurgia do pet com recuperação, alta e cuidados

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-22
- criado: 2026-12-11
- tags: app
- guias: `guias/cirurgia-e-anestesia.md`

### Descrição

**O que é:** No pet, a cirurgia aparece só com o que o veterinário liberou: "em recuperação" com o horário e, na alta, as instruções, os cuidados, o retorno sugerido e o contato da clínica. Nunca a anestesia, os remédios, os sinais vitais, as intercorrências, a equipe ou o nome do procedimento. O aviso CIRURGIA_ATUALIZACAO é neutro e abre essa tela.
**Por que:** o responsável acompanha a recuperação e sabe o que fazer em casa, sem ver o que é da equipe.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-bruna@petjourney.test (senha Teste@123), ligada à Clínica e Hotel Demo; a clínica age pelo portal com portal-demo@petjourney.test (senha Teste@123). Para a família: qa-premium@petjourney.test (senha Teste@123).
**Antes de começar:** libere a recuperação e a alta da Fubá pelo portal (card da alta).
**Passo a passo:**

- Toque no aviso "Há uma atualização sobre Fubá".

- Esperado: abre a cirurgia com "em recuperação" e o horário.

- Depois da alta liberada, abra de novo.

- Esperado: instruções, cuidados, retorno e o contato da clínica.

- Com a conta da família, abra a mesma tela.

- Esperado: vê igual, só leitura.
**Conferir:**

- rotas-notificacao.ts tem CIRURGIA_ATUALIZACAO; o toque não cai em Unmatched Route.

- Nada não liberado aparece (nem como campo vazio).

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- aparece nome do procedimento, fármaco ou intercorrência;

- o toque no aviso cai em Unmatched Route.
**Pronto quando:** os 3 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "App: Rotas" e "Notificação nova".

### Comentários

- **Nicolas Castela**, 2026-12-11 12:49: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (cirurgia-e-anestesia.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-T5R6YP · Portal: ficha anestésica, fármacos, monitoração e intercorrências

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-22
- criado: 2026-12-11
- tags: portal-parceiro
- guias: `guias/cirurgia-e-anestesia.md`

### Descrição

**O que é:** A ficha anestésica (anestesista, técnica, via aérea, peso da conta, início e fim). Cada fármaco passa pela mesma conta da receita (mg/kg, o mg que o animal recebe, alergia, espécie, faixa; acima de 3x o teto, recusa). A monitoração em pontos (FC, FR, SpO2, temperatura, pressões, EtCO2) é lançada pela enfermagem. A intercorrência grave trava a alta e a liberação até registrar o contato com o responsável, com o motivo certo.
**Por que:** a anestesia fica documentada com a dose certa para o peso conferido, e notícia grave nunca chega ao responsável pela tela.
**Depende de:** o card "Portal: ficha cirúrgica com fases e checklist antes de começar".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Passo a passo:**

- Registre um fármaco pelo mg/kg.

- Esperado: a tela mostra a quantidade e o mg que o animal recebe.

- Registre uma dose acima de 3x o teto do catálogo.

- Esperado: a API recusa, mesmo confirmando.

- Lance três pontos de monitoração.

- Esperado: entram na lista sem recarregar a ficha inteira (a resposta traz só o ponto e as versões).

- Registre uma intercorrência grave e tente dar alta.

- Esperado: a alta trava até registrar o contato com o motivo "intercorrência grave".

- Escreva na conduta o nome de um controlado sem registrá-lo como fármaco e finalize.

- Esperado: 409 CIRURGIA_CONTROLADO_SEM_REGISTRO.
**Conferir:**

- Peso informado a mais de 10% do conferido pede confirmação (PESO_DIVERGENTE); sem peso conferido, PESO_NAO_CONFERIDO.

- O contato leva a versaoDoRegistro que a tela viu.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a tela calcula a dose sozinha em vez de mostrar a da API;

- a alta passa com intercorrência grave sem contato.
**Pronto quando:** os 5 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção "Anestesia, fármacos e monitoração" e "Erros novos".

### Comentários

- **Nicolas Castela**, 2026-12-11 12:49: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (cirurgia-e-anestesia.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: ficha cirúrgica com fases e checklist antes de começar". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-NHSIRS · Portal: ficha cirúrgica com fases e checklist antes de começar

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-22
- criado: 2026-12-11
- tags: portal-parceiro
- guias: `guias/cirurgia-e-anestesia.md`

### Descrição

**O que é:** No atendimento de cirurgia (ou emergência), a ficha cirúrgica: procedimento, sala, equipe e ASA, andando em fases só para a frente (pré, intra, recuperação, alta; cancelada só no pré). Antes de iniciar, o checklist de 10 itens mostra ao lado de cada um o que o sistema já sabe (peso do dia, jejum pedido, termo aceito, alergias). Identificação, peso e alergias nunca se dispensam.
**Por que:** a cirurgia começa com o paciente certo, o peso conferido e as alergias à vista, e cada fase fica registrada.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Antes de começar:** abra um atendimento de cirurgia em rascunho da Fubá.
**Passo a passo:**

- Abra a ficha cirúrgica, preencha a equipe e o ASA.

- Esperado: salva; a ficha está no pré-operatório.

- Marque o checklist e tente dispensar o peso.

- Esperado: identificação, peso e alergias não têm a opção de dispensar.

- Mude o peso no cadastro e tente iniciar.

- Esperado: o iniciar pede para marcar o peso de novo.

- Inicie e avance para a recuperação.

- Esperado: as fases só andam para a frente.
**Conferir:**

- As escritas levam a versao que a tela leu; 409 CIRURGIA_ALTERADA relê e mostra o que mudou.

- Mande o Idempotency-Key.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- dá para voltar de fase;

- o checklist deixa dispensar peso ou alergias.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "Rotas" e "O checklist".

### Comentários

- **Nicolas Castela**, 2026-12-11 12:49: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (cirurgia-e-anestesia.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-9SZOMI · Portal: finalizar, retificar, contato e liberar o resultado

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-22
- criado: 2026-12-10
- tags: portal-parceiro
- guias: `guias/exames-estruturados.md`

### Descrição

**O que é:** O veterinário com CRMV finaliza o resultado (os valores ficam marcados abaixo, dentro ou acima e não mudam mais); para corrigir, retifica com motivo. Resultado crítico só libera ao app depois de registrar o contato com o responsável. Os selos novos mostram exames esperando resultado e críticos sem contato.
**Por que:** notícia grave nunca chega ao responsável pela tela antes de alguém da clínica falar com ele.
**Depende de:** o card "Portal: pedir exames e digitar o resultado no atendimento".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel RECEPÇÃO é o que você convida no passo 1.
**Passo a passo:**

- Em Equipe, convide um membro com o papel RECEPÇÃO usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+recepcao@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel RECEPÇÃO. Nos passos com a recepção, entre com essa conta numa janela anônima.

- Finalize o resultado do card anterior marcando-o como crítico.

- Esperado: pede a senha (ou usa a janela de 15 minutos); os valores ficam com a seta; o selo de críticos sem contato acende.

- Tente liberar ao app.

- Esperado: 409 EXAME_CRITICO_SEM_CONTATO: a tela pede o contato.

- Registre o contato por telefone e libere.

- Esperado: libera; o selo apaga.

- Retifique o resultado com um motivo, sem marcar crítico.

- Esperado: o novo resultado continua crítico (a marca só liga) e precisa ser liberado de novo.

- Com a recepção, abra o resultado.

- Esperado: lê, mas não finaliza nem libera.
**Conferir:**

- A tela de cópias do prontuário e a do pacote LGPD mostram o 409 com o link para os críticos sem contato.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- libera crítico sem contato;

- a retificação tira a marca de crítico.
**Pronto quando:** os 6 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "Estados", "Códigos de erro", "Cópia do prontuário e pacote LGPD" e "Contadores novos".

### Comentários

- **Nicolas Castela**, 2026-12-10 23:53: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (exames-estruturados.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: pedir exames e digitar o resultado no atendimento". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-6Z2SJQ · App: exames do pet com setas, gráfico e laudo

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-22
- criado: 2026-12-10
- tags: app
- guias: `guias/exames-estruturados.md`

### Descrição

**O que é:** Aba de exames do pet: lista dos resultados liberados pela clínica, detalhe com cada valor, a faixa e a seta (abaixo, dentro, acima), gráfico de evolução e o laudo em PDF quando temLaudo for verdadeiro. O tipo EXAME_RESULTADO_DISPONIVEL abre a tela /screens/clinica/exame.
**Por que:** o responsável acompanha os exames do pet sem guardar PDF, e o aviso chega quando a clínica libera.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** qa-bruna@petjourney.test (senha Teste@123), ligada à Clínica e Hotel Demo; a clínica age pelo portal com portal-demo@petjourney.test (senha Teste@123). Para a família: qa-premium@petjourney.test (senha Teste@123).
**Antes de começar:** libere um resultado da Fubá pelo portal (card de finalizar e liberar).
**Passo a passo:**

- Toque no aviso "Resultado disponível de Fubá".

- Esperado: abre o detalhe do exame com as setas.

- Abra o gráfico da creatinina.

- Esperado: os pontos aparecem com a faixa.

- Abra o laudo.

- Esperado: o PDF abre (link de 15 minutos).
**Conferir:**

- rotas-notificacao.ts tem EXAME_RESULTADO_DISPONIVEL; o toque não cai em Unmatched Route.

- O app usa seta, não flag (gere os tipos do contrato de novo).

- Sem temLaudo, o botão do laudo não aparece.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o app mostra a palavra "crítico";

- o toque no aviso cai em Unmatched Route.
**Pronto quando:** os 3 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "App: rotas" e "Notificação nova".

### Comentários

- **Nicolas Castela**, 2026-12-10 23:53: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (exames-estruturados.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-4F5HPF · Portal: biblioteca de kits de prescrição da clínica e pessoais

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-22
- criado: 2026-12-11
- tags: portal-parceiro
- guias: `guias/protocolos-terapeuticos.md`

### Descrição

**O que é:** Uma tela de kits ("receita de sempre" de um caso): remédios com via, de quantas em quantas horas e por quantos dias, exames e a orientação ao responsável. Há os kits da clínica (dono e gestor) e os pessoais (de quem tem CRMV). O item de remédio não tem campo de dose: só o ponto da faixa do bulário (início, meio ou fim). Criar, editar com a versão, duplicar, arquivar, desarquivar e reordenar.
**Por que:** o veterinário monta uma vez o tratamento de um caso comum e aplica em segundos no atendimento, com a dose calculada para cada paciente.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel RECEPÇÃO é o que você convida no passo 1.
**Passo a passo:**

- Em Equipe, convide um membro com o papel RECEPÇÃO usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+recepcao@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel RECEPÇÃO. Nos passos com a recepção, entre com essa conta numa janela anônima.

- Em Kits da clínica, crie "Gastroenterite aguda" com dois remédios do catálogo que tenham dose por kg, um exame e uma orientação.

- Esperado: salva; o formulário do remédio só tem o ponto da faixa, nunca mg nem comprimidos.

- Edite o nome do kit em duas abas: salve numa e depois na outra.

- Esperado: a segunda recebe 409 PROTOCOLO_ALTERADO e a tela recarrega o kit.

- Em Meus kits, use "copiar para os meus" no kit da clínica.

- Esperado: a cópia aparece nos pessoais com o mesmo nome (ou com "(cópia)" se o nome já existir).

- Arquive o kit da clínica, abra os arquivados e desarquive.

- Esperado: ele volta para o fim da lista.

- Arraste os kits para mudar a ordem e recarregue.

- Esperado: a ordem nova fica.

- Com a recepção, tente abrir a tela de kits.

- Esperado: ela não aparece no menu; a rota responde 403 SEM_PERMISSAO.
**Conferir:**

- Item com disponivel falso aparece marcado como "saiu do catálogo".

- Mande o Idempotency-Key no criar e no duplicar; nas rotas sem corpo, não mande Content-Type.

- Mandar mgPorKg ou quantidade no item dá 400: a tela nunca manda dose.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o formulário deixa digitar dose;

- o kit pessoal aparece para outra pessoa da equipe.
**Pronto quando:** os 7 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções 3.1 a 3.3 e 3.5.

### Comentários

- **Nicolas Castela**, 2026-12-11 01:05: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (protocolos-terapeuticos.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-6S5B1U · Portal: resposta do orçamento, conta aberta e cobrança em dobro

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-22
- criado: 2026-12-11
- tags: portal-parceiro
- guias: `guias/orcamento-aprovado.md`

### Descrição

**O que é:** Depois da resposta do responsável, o orçamento mostra o que foi aprovado e a conta aberta no caixa (com valores só para quem lê o caixa). A aba "Orçamentos" entra na ficha do paciente. Clínica sem financeiro ganha o botão "Abrir conta". Quando o mesmo item está noutra conta viva do paciente, as duas contas avisam "possível cobrança em dobro" e o relatório de pendências ganha a aba de duplicidades.
**Por que:** a recepção cobra o aprovado como qualquer conta e não cobra a mesma consulta duas vezes.
**Depende de:** o card "App: responsável aprova tudo, parte ou recusa o orçamento com a senha".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel RECEPÇÃO é o que você convida no passo 1.
**Passo a passo:**

- Em Equipe, convide um membro com o papel RECEPÇÃO usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+recepcao@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel RECEPÇÃO. Nos passos com a recepção, entre com essa conta numa janela anônima.

- Abra o orçamento aprovado no card do app.

- Esperado: mostra as decisões por item e a conta com número, total e recebido; o sino avisou a resposta.

- Abra uma conta de atendimento da Fubá com a mesma consulta do orçamento.

- Esperado: as duas contas mostram o aviso amarelo com o link para a outra.

- Abra o relatório de pendências do financeiro, aba "Possível cobrança em dobro".

- Esperado: a linha traz as duas contas com total e recebido.

- Tire o item repetido de uma das contas e recarregue.

- Esperado: o aviso some nas duas.

- Com a recepção, abra a ficha da Fubá.

- Esperado: a aba Orçamentos aparece, mas sem criar nem enviar.
**Conferir:**

- Veterinário sem caixa recebe conta null e contaAberta: a tela mostra "Conta aberta no caixa" sem valores.

- Com usaFinanceiro falso, o botão "Abrir conta" chama a rota de integração com refazer=true.

- Cancelar um aprovado pede o motivo e tira os itens da conta aberta.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- quem não lê o caixa vê valores da conta;

- a cobrança em dobro some sem ninguém tirar o item.
**Pronto quando:** os 6 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "Quem vê o quê", "A conta do aprovado" e "Notificações novas" (sino do portal).

### Comentários

- **Nicolas Castela**, 2026-12-11 01:16: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (orcamento-aprovado.md) tem as rotas, os erros e os textos. Antes deste, faça "App: responsável aprova tudo, parte ou recusa o orçamento com a senha". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-BHCK89 · Portal: liberar o plano ao responsável e o aviso de passo vencido

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-22
- criado: 2026-12-11
- tags: portal-parceiro
- guias: `guias/plano-cronico.md`

### Descrição

**O que é:** O veterinário libera o plano ao responsável vendo exatamente o rótulo que vai ao app (rotuloNoApp), e pode retirar. Sem o responsável no app, a tela explica e não libera. A equipe recebe "passo vencido" no sino e vê os contadores no painel (vencidos e a agendar).
**Por que:** o responsável só vê o acompanhamento depois que o veterinário decide, e nunca o diagnóstico.
**Depende de:** o card "Portal: criar, ativar e acompanhar o plano crônico do paciente".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Passo a passo:**

- Abra o plano da Fubá e toque em "Liberar ao responsável".

- Esperado: a tela mostra "O responsável vai ler: ..." e libera.

- Libere o plano de um paciente cujo responsável não usa o app.

- Esperado: 409 PLANO_SEM_VINCULO: "convide e libere depois".

- Retire o plano do app.

- Esperado: some do app da qa-bruna.
**Conferir:**

- O aviso PLANO_PASSO_VENCIDO no sino abre o plano.

- Os contadores do painel abrem as listas certas.

- liberado.valeParaOVinculoAtual falso mostra "libere de novo".

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a tela de liberar mostra o nome do modelo ou o diagnóstico como o que vai ao app.
**Pronto quando:** os 3 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, linhas liberar e retirar de "Plano", "Painel e contadores" e "Notificação da equipe".

### Comentários

- **Nicolas Castela**, 2026-12-11 08:55: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (plano-cronico.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: criar, ativar e acompanhar o plano crônico do paciente". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-JX6DQV · Portal: retorno e exame do plano ligados à agenda e ao pedido de exame

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-22
- criado: 2026-12-11
- tags: portal-parceiro
- guias: `guias/plano-cronico.md`

### Descrição

**O que é:** O passo de retorno se marca pela agenda ("Agendar") ou liga um horário que a recepção já criou; o atendimento finalizado conclui o passo. O passo de exame se pede no atendimento: o pedido com os exames do passo liga sozinho, ou o veterinário liga à mão ("Ligar um pedido"); o resultado final conclui o passo. A recepção tem a lista "a agendar", sem diagnóstico, com o aviso de quem não recebe lembrete no app ("ligue").
**Por que:** os passos se fecham sozinhos pelo trabalho que a clínica já faz, sem ninguém marcar à mão.
**Depende de:** o card "Portal: criar, ativar e acompanhar o plano crônico do paciente".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel RECEPÇÃO é o que você convida no passo 1.
**Passo a passo:**

- Em Equipe, convide um membro com o papel RECEPÇÃO usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+recepcao@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel RECEPÇÃO. Nos passos com a recepção, entre com essa conta numa janela anônima.

- Com a recepção, abra a lista "a agendar" e marque o retorno da Fubá.

- Esperado: o horário entra na agenda com origem retorno; a lista não mostra diagnóstico.

- Com a conta demo, finalize o atendimento desse retorno.

- Esperado: o passo de retorno do plano fica feito.

- Num atendimento da Fubá dentro do período do exame, peça a creatinina.

- Esperado: o passo de exame fica "agendado" com o pedido; finalizado o resultado, o passo fica feito.

- Com a recepção, tente ligar ao passo um horário fora do período.

- Esperado: 422 com a janela: a tela mostra "escolha um horário entre ... e ...".
**Conferir:**

- A resposta do ligar horário é só de agenda: a recepção nunca lê o plano.

- semCanalNoApp verdadeiro mostra "ligue" na linha.

- O pedido cancelado devolve o passo a aberto.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a recepção vê o diagnóstico em algum lugar;

- o exame pedido no atendimento não liga o passo.
**Pronto quando:** os 5 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "Passos" (agendar, vincular-agendamento, vincular-pedido), "O passo de exame e o pedido de exame" e "A lista a agendar".

### Comentários

- **Nicolas Castela**, 2026-12-11 08:55: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (plano-cronico.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: criar, ativar e acompanhar o plano crônico do paciente". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-8CW620 · Portal: alta da cirurgia, liberação ao responsável e finalizar com a ficha

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-22
- criado: 2026-12-11
- tags: portal-parceiro
- guias: `guias/cirurgia-e-anestesia.md`

### Descrição

**O que é:** Na alta, o veterinário escreve as instruções, marca os cuidados (colar, repouso, curativo) e os dias até tirar os pontos, e libera ao responsável ("em recuperação" e depois a alta). O atendimento só finaliza com a ficha fechada. A cirurgia do dia aparece no Meu dia e nos selos; a cópia do prontuário traz a ficha.
**Por que:** o responsável recebe as orientações certas no app, e o prontuário fica completo.
**Depende de:** o card "Portal: ficha anestésica, fármacos, monitoração e intercorrências".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel RECEPÇÃO é o que você convida no passo 1.
**Passo a passo:**

- Em Equipe, convide um membro com o papel RECEPÇÃO usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+recepcao@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel RECEPÇÃO. Nos passos com a recepção, entre com essa conta numa janela anônima.

- Dê alta com instruções, colar e retorno em 10 dias.

- Esperado: a ficha fica em alta; o retorno sugerido aparece.

- Libere "em recuperação" e depois a alta ao responsável.

- Esperado: o app da qa-bruna recebe "Há uma atualização sobre Fubá".

- Finalize o atendimento.

- Esperado: finaliza; antes da alta, a API recusa e diz o que falta.

- Com a recepção, abra o Meu dia.

- Esperado: a cirurgia do dia aparece sem os detalhes clínicos.
**Conferir:**

- Com intercorrência grave ou óbito, nenhum aviso sai ao app.

- A cópia do prontuário mostra o CRMV só de quem assinou com o selo.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o app recebe aviso depois de intercorrência grave;

- a recepção vê fármacos ou intercorrências.
**Pronto quando:** os 5 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções "Alta, liberação e histórico", "Finalizar o atendimento com a ficha", "Selos e Meu dia" e "Cópia do prontuário".

### Comentários

- **Nicolas Castela**, 2026-12-11 12:49: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (cirurgia-e-anestesia.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: ficha anestésica, fármacos, monitoração e intercorrências". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-VQD00P · Portal: modelos de plano de acompanhamento da clínica e pessoais

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-22
- criado: 2026-12-11
- tags: portal-parceiro
- guias: `guias/plano-cronico.md`

### Descrição

**O que é:** Tela de modelos de plano ("doença renal: retorno em 15 dias, exame em 30, pesagem todo mês, reavaliação da medicação em 90"): da clínica (dono e gestor) e pessoais (veterinário com CRMV). Cada passo tem o tipo, os dias depois do início ou do passo anterior, a tolerância, a repetição e a instrução que vai ao responsável.
**Por que:** o veterinário monta uma vez o acompanhamento de cada doença crônica e aplica em segundos no paciente.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Passo a passo:**

- Em Modelos de plano, crie "Doença renal" com um retorno em 15 dias, um exame de controle em 30 (creatinina), uma pesagem a cada 30 dias repetida 6 vezes e uma reavaliação em 90.

- Esperado: salva; a lista mostra quantos passos o modelo vira (9).

- Edite o modelo em duas abas: salve numa e depois na outra.

- Esperado: a segunda recebe 409 PLANO_MODELO_ALTERADO e recarrega.

- Duplique, arquive e desarquive o modelo.

- Esperado: funciona como nos modelos de prontuário.
**Conferir:**

- Repetição acima de 60 passos no total dá 400 PLANO_PASSOS_DEMAIS com a mensagem.

- A instrução do passo aparece com o aviso de que vai ao responsável.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o modelo pessoal aparece para outra pessoa da equipe.
**Pronto quando:** os 3 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção "Modelos".

### Comentários

- **Nicolas Castela**, 2026-12-11 08:55: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (plano-cronico.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-SIA2RA · Portal: histórico e gráfico dos exames do paciente

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-22
- criado: 2026-12-10
- tags: portal-parceiro
- guias: `guias/exames-estruturados.md`

### Descrição

**O que é:** Na ficha do paciente, o histórico de exames e o gráfico de evolução de um ou mais parâmetros (creatinina, ureia...), com a faixa. A linha do tempo ganha o tipo EXAME.
**Por que:** o veterinário vê a curva do parâmetro no tempo, não um PDF por vez.
**Depende de:** o card "Portal: finalizar, retificar, contato e liberar o resultado".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Passo a passo:**

- Finalize dois resultados de bioquímica da Fubá em dias diferentes.

- Esperado: aparecem no histórico, do mais recente ao mais antigo.

- Abra o gráfico da creatinina.

- Esperado: dois pontos com a faixa.
**Conferir:**

- A série tem até 24 pontos por parâmetro; truncado diz quando havia mais.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o gráfico mistura parâmetros.
**Pronto quando:** os 2 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, rotas de histórico, série e linha do tempo.

### Comentários

- **Nicolas Castela**, 2026-12-10 23:53: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (exames-estruturados.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: finalizar, retificar, contato e liberar o resultado". O prazo é sugestão por semana: combine comigo se não couber.

---

## PJ-STJN40 · CMS: aprovação do parceiro mostra o que falta

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: cms, portal-parceiro
- guias: `guias/sem-flags-portal-cms-app-site.md`

### Descrição

**O que é:** Na fila de aprovação, a tela mostra a lista "faltando" (identidade do DONO, CNPJ, CRMV do autônomo, CNPJ ativo na Receita) e a tela de identidade. Sem a consulta do CNPJ, o admin aprova com "CNPJ conferido à mão" e o motivo.
**Por que:** aprovar passou a exigir sempre a identidade e o CNPJ; sem a lista, o admin não sabe por que não aprova.
**Como testar**
**Onde testar:** CMS de dev (cms-dev) ou CMS local apontando para a API de dev, no Chrome.
**Conta pronta:** sua conta de administrador do CMS de dev.
**Antes de começar:** pelo portal de dev, com outro e-mail seu, cadastre uma clínica veterinária nova sem CNPJ e sem enviar a identidade do DONO; ela entra na fila de aprovação do CMS.
**Passo a passo:**

- No CMS, tente aprovar essa clínica.

- Esperado: a lista "faltando" mostra a identidade do DONO pendente (PARCEIRO_IDENTIDADE_DO_DONO_PENDENTE) e o CNPJ (PARCEIRO_CNPJ_OBRIGATORIO).

- No portal, envie a identidade e preencha um CNPJ; no CMS, aprove a identidade e tente aprovar de novo.

- Esperado: se a Receita não respondeu, PARCEIRO_CNPJ_NAO_CONSULTADO com a opção "CNPJ conferido à mão" e o motivo.

- Aprove com "CNPJ conferido à mão" e um motivo.

- Esperado: o parceiro fica APROVADO.
**Conferir:**

- Isto precisa estar pronto antes do próximo master da API.
**É bug se:**

- o admin aprova sem a identidade.
**Pronto quando:** os 3 passos e o Conferir passam no CMS contra a API de dev, e o typecheck e os testes do CMS ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, CMS; POST /parceiro/:id/auditoria/aprovar (cnpjConferidoAMao);

- códigos PARCEIRO_IDENTIDADE_DO_DONO_PENDENTE, PARCEIRO_CNPJ_OBRIGATORIO, PARCEIRO_CRMV_OBRIGATORIO, PARCEIRO_CNPJ_INATIVO, PARCEIRO_CNPJ_NAO_CONSULTADO.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:27: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (sem-flags-portal-cms-app-site.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 04/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-D8VQ5I · Verificar o que fazer para aprovar artigos de parceiros (artigos tecnicos)

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 5
- prazo: 2026-12-30
- criado: 2026-07-21
- tags: -
- guias: `guias/artigos-de-parceiros.md`, `guias/spec-artigos-de-parceiros.md`

### Descrição

(sem descrição)

### Comentários

- **Nicolas Castela**, 2026-11-24 23:33: **Orquestração 24/11:** a parte da API virou a subtarefa "API › Artigos: veterinário do parceiro envia, a equipe revisa e publica", no nome do Nicolas. Este card fica com o Luís, para o front; o guia e o roteiro entram aqui quando a API estiver no dev.
- **Nicolas Castela**, 2026-11-25 01:13: **Card próprio da API (24/11):** a parte da API saiu deste card e virou o PJ-KFHJQJ, no nome do Nicolas. Este card fica só com o front.
- **Nicolas Castela**, 2026-11-25 04:36: **API no dev (dc41318b):** Luís, a parte da API (PJ-KFHJQJ) está no develop e na API de dev. O portal ganha a área de artigos do veterinário (rascunho, envio para revisão, retirar e arquivar) e o CMS ganha a fila de revisão (aprovar ou devolver com motivo). O artigo aprovado aparece no site e no app com o selo de autoria do veterinário. O guia (contrato, textos e roteiro de teste com "Esperado:") e a spec estão anexados.

---

## PJ-G8XBDH · CMS: criar parceiro manda para a fila de aprovação

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: cms, portal-parceiro
- guias: `guias/sem-flags-portal-cms-app-site.md`

### Descrição

**O que é:** Criar parceiro pelo CMS faz ele nascer PENDENTE (antes nascia aprovado e pulava as exigências); a tela leva o admin à fila de aprovação depois de criar.
**Por que:** achado da auditoria: o atalho do admin pulava a identidade e o CNPJ.
**Como testar**
**Onde testar:** CMS de dev (cms-dev) ou CMS local apontando para a API de dev, no Chrome.
**Conta pronta:** sua conta de administrador do CMS de dev.
**Passo a passo:**

- Crie um parceiro.

- Esperado: nasce PENDENTE e a tela leva à fila de aprovação.

- Aprove pela fila com identidade e CNPJ.

- Esperado: aprovado; os módulos da categoria ligam.
**É bug se:**

- o parceiro criado aparece aprovado.
**Pronto quando:** os 2 passos passam no CMS contra a API de dev, e o typecheck e os testes do CMS ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, CMS, "Criar parceiro pelo CMS"; POST /parceiro.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:27: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (sem-flags-portal-cms-app-site.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Nicolas Castela**, 2026-12-10 22:31: **Não precisa fazer este card (10/12).** Com o auto-cadastro no develop (0bf75f6a), criar parceiro pelo CMS nasce **aprovado** pelo admin que criou, e a fila de aprovação virou revisão a posteriori. O que vale agora está no card "CMS: revisão dos parceiros que entraram sozinhos" (PJ-9GVQI3), com o guia auto-cadastro.md.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 04/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-VZEBKP · Carteirinha: campos pedidos pelo veterinário e diagnóstico de uma palavra

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 4
- prazo: 2026-12-30
- criado: 2026-08-15
- tags: -
- guias: `guias/2026-08-14-carteirinha-campos-vet-e-diagnostico.md`, `guias/carteirinha-campos-e-diagnostico.md`, `guias/spec-carteirinha-campos-e-diagnostico.md`

### Descrição

Um veterinário que usa o app mandou a lista de campos da ficha de cadastro
dele e apontou que o diagnóstico na carteirinha aparece só com uma palavra.

São duas frentes:

1) Campos da ficha do vet
Dos 11 campos pedidos, 8 já saem na carteirinha hoje. Faltam 3:
- Cor: não existe no modelo do pet, precisa de backend
- Temperamento: não existe no modelo do pet, precisa de backend
- Endereço: já existe na API (endereço do tutor, com flag principal),
  mas a tela da carteirinha não carrega. Só trabalho de app.

Bônus barato: "porte" já existe no modelo, já é preenchido no cadastro e
já tem tradução nos 4 idiomas, mas nunca foi impresso no PDF.

2) Diagnóstico com uma palavra só
O subtipo é opcional no formulário. Sem ele, o título vira só a categoria:
"Pele", "Coração", "Rim", "Fígado". E "Outra" sem subtipo imprime a palavra
"Outra", que não informa nada num documento clínico.
Não é só do PDF: são 2 funções alimentando 5 telas, então a correção
precisa valer para o app inteiro.

Antes de começar, 4 decisões de produto estão pendentes (detalhe na spec),
sendo a mais importante: endereço do tutor NÃO deveria aparecer na
carteirinha pública, que é aberta por QR para qualquer um.

Spec completa com o levantamento, escopo por camada e critérios de aceite anexada na tarefa.

### Comentários

- **Nicolas Castela**, 2026-11-24 22:02: **Orquestração 24/11:** a parte da API virou a subtarefa "API › Carteirinha: cor, temperamento, porte e diagnóstico completo", no nome do Nicolas. Este card fica com o Luís, para o front; o guia e o roteiro entram aqui quando a API estiver no dev.
- **Nicolas Castela**, 2026-11-24 23:40: **API no dev (b1b551f0):** Luís, a parte da API (PJ-VLLNEP) está no develop e na API de dev. No app: cor, avisos de manejo e porte no cadastro, na edição, no perfil e no PDF, e o tituloCompleto do diagnóstico no lugar da palavra solta; no site e no portal, a carteirinha pública e o acesso do prestador mostram cor e avisos. O guia (contrato, textos e roteiro de teste com "Esperado:") e a spec estão anexados.
- **Nicolas Castela**, 2026-11-25 01:13: **Card próprio da API (24/11):** a parte da API saiu deste card e virou o PJ-VLLNEP, no nome do Nicolas. Este card fica só com o front.

---

## PJ-QZF82Y · Portal: botão de ajuda com os artigos de cada tela

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/ajuda-tour-e-suporte.md`

### Descrição

**O que é:** Um botão fixo de ajuda em toda tela abre um painel com os artigos daquela tela, a busca, "Falar com o suporte" (já com a tela preenchida) e "Rever o tour". A página /ajuda mostra a central inteira.
**Por que:** a clínica aprende o portal sem sair dele.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Antes de começar:** no CMS, publique um artigo ligado à tela clinica.agenda (ou use o card "CMS: editor do artigo de ajuda com prévia, idiomas e imagens").
**Passo a passo:**

- Na agenda, abra a ajuda.

- Esperado: o artigo da tela clinica.agenda aparece.

- Busque "agenda" (espera 300 ms, a partir de 2 letras).

- Esperado: os artigos da busca.

- Abra a ajuda numa tela sem artigo.

- Esperado: lista vazia, sem erro, com a busca e "Falar com o suporte".

- Abra /ajuda.

- Esperado: a central inteira na ordem do CMS.
**Conferir:**

- Cada rota usa a chave de tela da tabela 1.6 do guia.

- O botão tem data-tour="botao-ajuda".

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a tela sem artigo mostra erro.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções 1.1 e 1.6; GET /parceiro/portal/ajuda/artigos?tela|busca&limit.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:27: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (ajuda-tour-e-suporte.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 04/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-4QWZV3 · Portal: ler o artigo de ajuda e votar se ajudou

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/ajuda-tour-e-suporte.md`

### Descrição

**O que é:** O artigo é desenhado pelos blocos que a API manda (título, parágrafo, lista, destaque, imagem com zoom), nunca como HTML, com os três tipos de link (externo, do portal e de outro artigo). No fim, "Isso ajudou?" com sim e não; depois do "não", oferece o suporte. Link de artigo despublicado mostra "não está mais disponível" e a busca.
**Por que:** texto de ajuda não pode virar porta para HTML colado.
**Depende de:** o card "Portal: botão de ajuda com os artigos de cada tela".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Passo a passo:**

- Abra um artigo com lista, destaque, imagem e os três tipos de link.

- Esperado: cada bloco no componente certo; o link do portal navega, o externo abre em nova aba, o de ajuda abre no painel.

- Vote "não".

- Esperado: o botão fica marcado e aparece "Falar com o suporte".

- Despublique o artigo no CMS e abra o link antigo.

- Esperado: "Este artigo não está mais disponível" e a busca.
**Conferir:**

- Nenhum v-html nesta feature.

- meuVoto marca o botão ao reabrir.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- um <b> colado no artigo aparece em negrito em vez de texto.
**Pronto quando:** os 3 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 1.2; GET /parceiro/portal/ajuda/artigos/:slug; PUT /ajuda/artigos/:slug/voto { util };

- código AJUDA_ARTIGO_INDISPONIVEL (404).

### Comentários

- **Nicolas Castela**, 2026-12-01 19:27: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (ajuda-tour-e-suporte.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: botão de ajuda com os artigos de cada tela". O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 04/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-B9Z9TK · Portal: abrir um chamado de suporte com anexo

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/ajuda-tour-e-suporte.md`

### Descrição

**O que é:** Formulário "Novo chamado" com categoria, assunto, descrição e até 3 anexos (imagem ou PDF, 10 MB). O envio é em dois passos (o chamado, depois cada anexo) e termina com o protocolo SUP. Clínica ainda em análise: 1 chamado em andamento e 1 anexo.
**Por que:** a clínica pede ajuda sem e-mail solto, e o suporte responde pelo CMS.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Passo a passo:**

- Abra um chamado de problema com um print.

- Esperado: "Chamado aberto. Protocolo SUP-2026-000123. Avisamos quando o suporte responder."

- Clique duas vezes em enviar.

- Esperado: um chamado só (Idempotency-Key).

- Anexe um .exe renomeado para .png.

- Esperado: UPLOAD_TIPO_NAO_PERMITIDO no campo.

- Numa clínica em análise, abra o segundo chamado.

- Esperado: SUPORTE_LIMITE_DE_ABERTOS com a mensagem.
**Conferir:**

- A tela de origem vai no campo invisível tela.

- SUPORTE_TAXA_EXCEDIDA mostra "tente de novo em N min".

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o anexo vai antes de o chamado existir.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 1.4 (Formulário e Envio);

- POST /parceiro/portal/suporte/chamados (Idempotency-Key); POST .../chamados/:id/mensagens/:mensagemId/anexos;

- códigos SUPORTE_LIMITE_DE_ABERTOS, SUPORTE_LIMITE_DE_ANEXOS, SUPORTE_ANEXO_INVALIDO, UPLOAD_TIPO_NAO_PERMITIDO, SUPORTE_TAXA_EXCEDIDA, IMAGEM_GRANDE_DEMAIS.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:27: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (ajuda-tour-e-suporte.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 04/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-T3GXT8 · CMS: central de ajuda (lista e ordem dos artigos)

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: cms, portal-parceiro
- guias: `guias/ajuda-tour-e-suporte.md`

### Descrição

**O que é:** Lista dos artigos na ordem do portal, com status, telas, público e votos ("12 sim · 3 não"), filtros e reordenação arrastando.
**Por que:** é a porta de entrada da equipe que escreve a ajuda.
**Como testar**
**Onde testar:** CMS de dev (cms-dev) ou CMS local apontando para a API de dev, no Chrome.
**Conta pronta:** sua conta de administrador do CMS de dev.
**Passo a passo:**

- Abra Central de ajuda.

- Esperado: os artigos com status e votos.

- Filtre por tela e por status.

- Esperado: a lista filtra.

- Arraste um artigo para o topo.

- Esperado: a ordem muda no portal também.
**Conferir:**

- O seletor de telas vem de GET /admin/ajuda/telas.
**É bug se:**

- a ordem do CMS não bate com a do portal.
**Pronto quando:** os 3 passos e o Conferir passam no CMS contra a API de dev, e o typecheck e os testes do CMS ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 2.1; GET /admin/ajuda/artigos; PUT /admin/ajuda/artigos/ordem { ids }; GET /admin/ajuda/telas.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:27: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (ajuda-tour-e-suporte.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 04/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-3Q094C · CMS: editor do artigo de ajuda com prévia, idiomas e imagens

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: cms, portal-parceiro
- guias: `guias/ajuda-tour-e-suporte.md`

### Descrição

**O que é:** Editor do artigo em "Markdown da ajuda" (com a cola ao lado), prévia ao vivo com os mesmos componentes do portal, abas por idioma (o en-GB igual ao inglês americano até mudar), telas, público, slug, imagens (colar no cursor), publicar e despublicar. HTML e link http são recusados com a linha sublinhada.
**Por que:** é como a equipe escreve a ajuda sem programador.
**Como testar**
**Onde testar:** CMS de dev (cms-dev) ou CMS local apontando para a API de dev, no Chrome.
**Conta pronta:** sua conta de administrador do CMS de dev.
**Passo a passo:**

- Crie um artigo com uma imagem e traduza para en-US.

- Esperado: a aba en-GB mostra "igual ao inglês americano até você mudar".

- Cole um <script> no texto.

- Esperado: a linha fica sublinhada (AJUDA_CONTEUDO_INVALIDO com reason HTML) e não salva.

- Ligue a duas telas e publique.

- Esperado: o artigo aparece no portal pela tela e pela busca.

- Salve em duas abas.

- Esperado: a segunda recebe AJUDA_VERSAO_MUDOU: "Outra pessoa salvou; recarregue".

- Despublique.

- Esperado: o aviso de que o link antigo passa a mostrar "não está mais disponível".
**Conferir:**

- Apagar só o rascunho nunca publicado.

- Imagem ainda no texto não apaga (AJUDA_IMAGEM_EM_USO).
**É bug se:**

- a prévia usa componente diferente do portal.
**Pronto quando:** os 5 passos e o Conferir passam no CMS contra a API de dev, e o typecheck e os testes do CMS ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 2.2;

- POST/GET/PATCH /admin/ajuda/artigos[/:id]; POST /admin/ajuda/previa; POST /:id/publicar e /despublicar; DELETE /:id; POST/DELETE /:id/imagens[/:imagemId];

- códigos AJUDA_CONTEUDO_INVALIDO, AJUDA_TRADUCAO_INVALIDA, AJUDA_TELA_INVALIDA, AJUDA_SLUG_EM_USO, AJUDA_SLUG_FIXO, AJUDA_VERSAO_MUDOU, AJUDA_IMAGEM_EM_USO.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:27: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (ajuda-tour-e-suporte.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 04/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-EOXB1N · CMS: tirar a tela de configuração em tabela

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: cms, portal-parceiro
- guias: `guias/sem-flags-portal-cms-app-site.md`

### Descrição

**O que é:** A tela de configuração (chaves liga e desliga) sai do CMS junto com o serviço e o teste que citam a rota, que agora dá 404.
**Por que:** regra do Nicolas: funcionalidade nasce ligada no código, sem chave em tabela.
**Como testar**
**Onde testar:** CMS de dev (cms-dev) ou CMS local apontando para a API de dev, no Chrome.
**Conta pronta:** sua conta de administrador do CMS de dev.
**Passo a passo:**

- Procure o menu de configuração.

- Esperado: não existe mais; o build passa sem o configuracao-admin.service.ts.
**Pronto quando:** o passo passa no CMS contra a API de dev, e o typecheck e os testes do CMS ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, CMS; tirar a tela, src/services/configuracao-admin.service.ts e o teste de fetch-client; os códigos CONFIGURACAO_* saíram do contrato.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:27: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (sem-flags-portal-cms-app-site.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 04/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-1R0O6T · Portal: tour do primeiro acesso por papel

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/ajuda-tour-e-suporte.md`

### Descrição

**O que é:** Na primeira vez, um tour de 2 a 4 balões aponta as partes do portal do papel da pessoa; ela pode pular. Quem tem dois papéis vê um tour por papel, com a pergunta antes do segundo. "Rever o tour" roda qualquer um. Inclui marcar as 23 âncoras data-tour nas telas.
**Por que:** o primeiro acesso de cada papel precisa mostrar onde fica o que ele usa.
**Depende de:** o card "Portal: botão de ajuda com os artigos de cada tela".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel RECEPÇÃO é o que você convida no passo 1.
**Passo a passo:**

- Em Equipe, convide um membro com o papel RECEPÇÃO usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+recepcao@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel RECEPÇÃO. Nos passos com a recepção, entre com essa conta numa janela anônima.

- Entre pela primeira vez com a conta demo.

- Esperado: o tour comum roda; cada balão aponta a âncora certa.

- Pule o tour e recarregue.

- Esperado: não volta (PULADO gravado).

- Entre com a recepção.

- Esperado: o tour da recepção (agenda, pedidos, busca de pacientes).

- No painel de ajuda, "Rever o tour".

- Esperado: lista os tours e roda o escolhido, mesmo já visto.

- Num passo cuja âncora não está na tela (sem atendimento aberto).

- Esperado: o passo é pulado depois de 3 s.
**Conferir:**

- As 23 âncoras da tabela 1.3 existem.

- Sair no meio grava VISTO.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o tour encadeia o segundo papel sem perguntar.
**Pronto quando:** os 6 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 1.3; GET /parceiro/portal/ajuda/tours; PUT /ajuda/tours/:chave { estado, versao };

- códigos AJUDA_TOUR_NAO_ENCONTRADO, AJUDA_TOUR_VERSAO_INVALIDA.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (ajuda-tour-e-suporte.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: botão de ajuda com os artigos de cada tela". O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-8ZNMEC · Portal: conversa do chamado (responder, resolver e reabrir)

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/ajuda-tour-e-suporte.md`

### Descrição

**O que é:** Lista "Meus chamados" (e "Toda a clínica" para DONO e GESTOR) e a conversa: mensagens como texto puro, as 50 mais novas com "Ver mensagens anteriores", anexos por link de 15 minutos, responder, "Meu problema foi resolvido", reabrir respondendo até 7 dias depois de resolvido, e o fechado sem caixa de resposta.
**Por que:** é onde a clínica acompanha o atendimento do suporte.
**Depende de:** o card "Portal: abrir um chamado de suporte com anexo".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel RECEPÇÃO é o que você convida no passo 1.
**Antes de começar:** no CMS, responda e resolva um chamado da clínica demo.
**Passo a passo:**

- Em Equipe, convide um membro com o papel RECEPÇÃO usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+recepcao@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel RECEPÇÃO. Nos passos com a recepção, entre com essa conta numa janela anônima.

- Abra a lista.

- Esperado: os chamados com o status e o destaque "O suporte espera a sua resposta".

- Abra o chamado e responda com "<b>oi</b>".

- Esperado: a mensagem aparece com as tags visíveis, como texto.

- Num chamado resolvido, responda.

- Esperado: o chamado volta a aberto; a tela mostra o prazo de reabertura.

- Num chamado com mais de 50 mensagens, toque em "Ver mensagens anteriores".

- Esperado: as anteriores entram acima, até acabar.

- Com a recepção, procure "Toda a clínica".

- Esperado: não aparece (suporte.gerir).
**Conferir:**

- Fechado: "Chamado fechado. Abra um novo e cite o protocolo SUP-...", com "Novo chamado" já com o assunto.

- Na reabertura no limite, SUPORTE_LIMITE_DE_ABERTOS mantém o texto na caixa.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o texto da mensagem é desenhado como HTML.
**Pronto quando:** os 6 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 1.4 (Lista, Conversa, Ações) e 1.5;

- GET /suporte/chamados?escopo&status; GET /chamados/:id; GET /chamados/:id/mensagens?antesDe; POST /chamados/:id/mensagens; POST /chamados/:id/resolver; GET .../anexos/:anexoId/url;

- códigos SUPORTE_CHAMADO_FECHADO, SUPORTE_TRANSICAO_INVALIDA, CURSOR_INVALIDO.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (ajuda-tour-e-suporte.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: abrir um chamado de suporte com anexo". O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-QQDSL7 · CMS: fila de chamados do suporte

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: cms, portal-parceiro
- guias: `guias/ajuda-tour-e-suporte.md`

### Descrição

**O que é:** A fila do suporte com filtros (em andamento por padrão, categoria, só os meus, sem atendente, protocolo), ordenada pela última mensagem, com destaque para "a clínica espera". Inclui a rota /suporte/chamados/<id> que o e-mail do suporte abre.
**Por que:** o e-mail do suporte só leva o protocolo: a fila é a fonte de verdade.
**Como testar**
**Onde testar:** CMS de dev (cms-dev) ou CMS local apontando para a API de dev, no Chrome.
**Conta pronta:** sua conta de administrador do CMS de dev.
**Passo a passo:**

- Abra a fila.

- Esperado: os chamados em andamento, a clínica que espera em destaque.

- Busque pelo protocolo.

- Esperado: o chamado aparece.

- Abra o link do e-mail de chamado novo.

- Esperado: abre /suporte/chamados/<id> no CMS.
**Conferir:**

- Filtros "só os meus" e "sem atendente".
**É bug se:**

- a fila mostra o texto da clínica como HTML.
**Pronto quando:** os 3 passos e o Conferir passam no CMS contra a API de dev, e o typecheck e os testes do CMS ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 2.4; GET /admin/suporte/chamados?status&categoria&parceiroId&protocolo&meus&semAtendente.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (ajuda-tour-e-suporte.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-5LY4WS · CMS: atender um chamado (responder, nota interna e status)

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: cms, portal-parceiro
- guias: `guias/ajuda-tour-e-suporte.md`

### Descrição

**O que é:** No chamado: a conversa com as notas internas em amarelo ("Só o suporte vê"), "Ver mensagens anteriores", responder (e esperar, ou resolver), nota interna, mudar status (fechar pede confirmação), assumir, prioridade, anexar e abrir anexo. Mostra "Resolvido por" e "Fechado por". Clínica excluída: só nota interna e fechar.
**Por que:** é o trabalho do suporte no dia a dia.
**Depende de:** o card "CMS: fila de chamados do suporte".
**Como testar**
**Onde testar:** CMS de dev (cms-dev) ou CMS local apontando para a API de dev, no Chrome.
**Conta pronta:** sua conta de administrador do CMS de dev.
**Passo a passo:**

- Responda um chamado e escolha "responder e esperar".

- Esperado: a clínica recebe o aviso e o e-mail; o status vira AGUARDANDO_CLINICA.

- Escreva uma nota interna.

- Esperado: aparece em amarelo no CMS e não aparece no portal.

- Resolva e depois feche, confirmando.

- Esperado: "Resolvido por" e "Fechado por" com os nomes.

- Num chamado de clínica excluída, tente responder.

- Esperado: o "Responder" fica desabilitado (SUPORTE_PARCEIRO_EXCLUIDO).
**Conferir:**

- Assumir e prioridade (só o suporte vê).
**É bug se:**

- a nota interna chega à clínica.
**Pronto quando:** os 4 passos e o Conferir passam no CMS contra a API de dev, e o typecheck e os testes do CMS ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 2.5;

- GET /admin/suporte/chamados/:id e /mensagens?antesDe; POST /:id/mensagens { texto, interna?, status? }; POST /:id/status; PATCH /:id { assumir, prioridade }; anexos;

- códigos SUPORTE_CHAMADO_FECHADO, SUPORTE_TRANSICAO_INVALIDA, SUPORTE_PARCEIRO_EXCLUIDO, SUPORTE_TAXA_EXCEDIDA.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (ajuda-tour-e-suporte.md) tem as rotas, os erros e os textos. Antes deste, faça "CMS: fila de chamados do suporte". O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-ZDR723 · Portal: importar o histórico (planilhas e ligar colunas)

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/importacao-historico-clinico.md`

### Descrição

**O que é:** Os dois primeiros passos da importação do histórico: escolher as planilhas (vacinas, consultas, pesos, alergias), quem responde pela transcrição, a ordem das datas e a unidade do peso; depois ligar cada coluna ao campo certo no navegador e mandar as linhas em lotes, mostrando o destino de cada uma.
**Por que:** a clínica que veio de outro sistema traz o histórico dos animais, não só o cadastro.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. Planilhas: monte uma planilha (CSV ou XLSX) com o nome do animal, o nome do responsável (ou o microchip), a data e a vacina, usando pacientes da Clínica e Hotel Demo; para consultas, pesos e alergias, as colunas do guia.
**Passo a passo:**

- Escolha uma planilha de vacinas, o veterinário e a ordem DD/MM.

- Esperado: a importação nasce (status RECEBENDO_LINHAS).

- Ligue as colunas código do animal, data e vacina e envie.

- Esperado: as linhas voltam com o destino (ENTRA, DUPLICADO, FORA, DUVIDA) e o motivo traduzido.

- Envie a mesma planilha de novo noutra importação.

- Esperado: as linhas vêm como DUPLICADO (JA_IMPORTADA).

- Abra uma terceira importação com duas ainda abertas.

- Esperado: HISTORICO_ABERTAS_NO_LIMITE.
**Conferir:**

- Lotes de até 500 linhas e 1 MB; consulta longa manda menos linhas.

- HISTORICO_VACINAS_DEMAIS pede para conferir a coluna da vacina.

- Os motivos têm frase nos 6 idiomas (lista no guia).
**É bug se:**

- a tela manda o arquivo inteiro numa chamada.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, "O que a tela faz" e o prefixo /parceiro/portal/importacoes-historico;

- POST / (Idempotency-Key); POST /:id/linhas (Idempotency-Key); GET / e GET /:id;

- códigos HISTORICO_ABERTAS_NO_LIMITE, HISTORICO_LINHAS_EXCEDIDAS, HISTORICO_LOTES_EXCEDIDOS, HISTORICO_LINHA_REPETIDA, HISTORICO_VACINAS_DEMAIS.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (importacao-historico-clinico.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-M33OWJ · Portal: escolher a vacina certa para os nomes não reconhecidos

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/importacao-historico-clinico.md`

### Descrição

**O que é:** O passo 3: os nomes de vacina que o sistema não reconheceu aparecem numa lista, com sugestões. Para cada um, escolher a vacina do catálogo ou "deixar de fora". Os reconhecidos sozinhos dá para trocar.
**Por que:** cada sistema escreve o nome da vacina de um jeito.
**Depende de:** o card "Portal: importar o histórico (planilhas e ligar colunas)".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. Planilhas: monte uma planilha (CSV ou XLSX) com o nome do animal, o nome do responsável (ou o microchip), a data e a vacina, usando pacientes da Clínica e Hotel Demo; para consultas, pesos e alergias, as colunas do guia.
**Antes de começar:** envie uma planilha com nomes como "V10 importada" e "Raiva".
**Passo a passo:**

- Abra o de-para.

- Esperado: os nomes com a situação (PENDENTE, RECONHECIDA) e as sugestões.

- Escolha a vacina para um nome e deixe outro de fora.

- Esperado: as dúvidas abertas caem.

- Confirme com dúvida aberta.

- Esperado: HISTORICO_COM_DUVIDAS com quantas faltam.
**Conferir:**

- Paginação até 50 nomes.
**É bug se:**

- o nome deixado de fora entra.
**Pronto quando:** os 3 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado; GET /:id/vacinas?limite&cursor; POST /:id/vacinas { respostas: [{ nome, vacinaId|null }] };

- código HISTORICO_VACINA_INVALIDA (reason).

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (importacao-historico-clinico.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: importar o histórico (planilhas e ligar colunas)". O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-HV6LIA · Portal: prévia e confirmação da importação do histórico

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/importacao-historico-clinico.md`

### Descrição

**O que é:** O passo 4: por tipo, quantos entram, quantos já existem e quantos não entram (com o motivo), e os anexos esperados e recebidos. Confirmar pede a permissão clínica de cada tipo: o GESTOR prepara, mas quem confirma vacina, consulta ou anexo é o dono ou um veterinário com a permissão.
**Por que:** nada é gravado sem a clínica ver antes o que vai entrar.
**Depende de:** o card "Portal: importar o histórico (planilhas e ligar colunas)".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. Planilhas: monte uma planilha (CSV ou XLSX) com o nome do animal, o nome do responsável (ou o microchip), a data e a vacina, usando pacientes da Clínica e Hotel Demo; para consultas, pesos e alergias, as colunas do guia. O membro com o papel GESTOR é o que você convida no passo 1.
**Passo a passo:**

- Em Equipe, convide um membro com o papel GESTOR usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+gestor@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel GESTOR. Nos passos com o GESTOR, entre com essa conta numa janela anônima.

- Abra a prévia.

- Esperado: os números por tipo e os motivos.

- Com o GESTOR, confirme uma importação com vacinas.

- Esperado: SEM_PERMISSAO com permissao e tipo: "Peça a quem tem acesso ao prontuário... para confirmar".

- Com a conta demo, confirme.

- Esperado: a importação vai para PROCESSANDO.
**Conferir:**

- O botão confirmar só aparece para quem pode confirmar todos os tipos que entram.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- o GESTOR grava vacina.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado (tabela de permissões no confirmar); GET /:id/resumo; POST /:id/confirmar.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (importacao-historico-clinico.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: importar o histórico (planilhas e ligar colunas)". O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-6O2UMB · Portal: ver o histórico importado no prontuário

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/importacao-historico-clinico.md`

### Descrição

**O que é:** Na ficha do paciente, as consultas, os pesos e os anexos importados aparecem somente leitura com o selo "Importado de <origem>"; o texto antigo vem como texto puro (mesmo com HTML do sistema antigo). A linha do tempo ganha o tipo IMPORTADO, e as vacinas importadas aparecem como dose de outro lugar.
**Por que:** o veterinário vê a história do animal antes de atender.
**Depende de:** o card "Portal: prévia e confirmação da importação do histórico".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. Planilhas: monte uma planilha (CSV ou XLSX) com o nome do animal, o nome do responsável (ou o microchip), a data e a vacina, usando pacientes da Clínica e Hotel Demo; para consultas, pesos e alergias, as colunas do guia.
**Passo a passo:**

- Abra um paciente com histórico importado.

- Esperado: a lista do mais recente, com o selo e sem botão de editar.

- Abra uma consulta com "<b>" no texto antigo.

- Esperado: aparece o texto com as tags, sem interpretar, com as quebras de linha.

- Abra um anexo.

- Esperado: baixa pelo link de 15 minutos.

- Abra a linha do tempo.

- Esperado: os itens IMPORTADO com título traduzido; o toque abre o registro.
**Conferir:**

- HISTORICO_ARQUIVO_INDISPONIVEL mantém o resto do registro na tela.

- A carteira mostra a vacina importada como externa.
**É bug se:**

- o texto importado é desenhado com v-html.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, "Leitura no prontuário"; GET /parceiro/portal/pacientes/:id/historico-importado; GET /historico-importado/:id.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (importacao-historico-clinico.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: prévia e confirmação da importação do histórico". O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-3W5DE8 · Portal: modelos de anamnese, exame e evolução da clínica

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/modelos-de-prontuario.md`

### Descrição

**O que é:** Tela de gestão dos modelos da clínica, por parte (anamnese, exame físico, evolução): lista com arrastar para ordenar, filtro de arquivados, editor com nome, texto, espécies e campos (texto curto e longo, número com unidade e faixas, sim/não, escolha única e múltipla, data, obrigatório). Criar, editar, duplicar, arquivar e desarquivar. Toda clínica começa com 6 modelos prontos. O editor avisa o que vai para a cópia do responsável.
**Por que:** modelo encurta o atendimento e padroniza o prontuário da clínica.
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel VETERINÁRIO é o que você convida no passo 1.
**Passo a passo:**

- Em Equipe, convide um membro com o papel VETERINÁRIO usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+vet@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel VETERINÁRIO. Nos passos com o veterinário, entre com essa conta numa janela anônima.

- Com a conta demo, abra Configuração › Modelos.

- Esperado: os 6 modelos iniciais aparecem (marcados como iniciais).

- Crie um modelo de exame físico com um campo número "Temperatura" em °C, mínimo 30, máximo 45 e referência 37,5 a 39,2.

- Esperado: o modelo aparece na parte certa.

- Ponha unidade num campo de texto.

- Esperado: MODELO_INVALIDO com o campo indicado (campos.N.unidade).

- Crie outro com o mesmo nome na mesma parte.

- Esperado: MODELO_NOME_EM_USO.

- Arraste para reordenar e arquive um inicial.

- Esperado: a ordem fica; o arquivado só aparece no filtro de arquivados e não volta sozinho.

- Com o veterinário, abra a tela.

- Esperado: sem acesso (a gestão da clínica é catalogo.gerir).
**Conferir:**

- O aviso do editor de anamnese: só número, sim/não, escolha e data vão para a cópia do responsável; no exame e na evolução: "As respostas desta parte não vão para a cópia do responsável."

- Editar um modelo manda a versao; com versão velha, MODELO_ALTERADO.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- editar um modelo muda um atendimento antigo.
**Pronto quando:** os 7 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções 3.1, 3.3, 3.4 e 3.8;

- /parceiro/portal/clinica/modelos-de-prontuario (GET, GET :id, POST, PATCH :id, POST :id/duplicar, :id/arquivar, :id/desarquivar, PUT /ordem);

- códigos MODELO_INVALIDO, MODELO_NOME_EM_USO, MODELO_ALTERADO, MODELO_ORDEM_DESATUALIZADA, MODELO_LIMITE.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (modelos-de-prontuario.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-IK2J56 · Portal: aplicar um modelo no atendimento

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/modelos-de-prontuario.md`

### Descrição

**O que é:** No atendimento, em cada parte, um seletor lista os modelos da clínica e os meus da espécie do paciente, com prévia. Aplicar põe o texto depois do que já está escrito e o bloco de campos abaixo; o mesmo modelo entra uma vez. Remover tira o bloco (com confirmação se houver resposta) e deixa o texto.
**Por que:** é o uso do modelo no dia a dia do atendimento.
**Depende de:** o card "Portal: modelos de anamnese, exame e evolução da clínica".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Antes de começar:** abra um atendimento de um cão.
**Passo a passo:**

- Na anamnese, abra o seletor.

- Esperado: só modelos de cão (e de todas as espécies), clínica e meus separados.

- Veja a prévia e aplique "Anamnese geral".

- Esperado: o texto entra depois do que estava escrito, separado por uma linha; o bloco aparece.

- Abra o seletor de novo.

- Esperado: o modelo aparece como "aplicado" e desabilitado.

- Remova o bloco.

- Esperado: o bloco sai; o texto fica.
**Conferir:**

- Aplicar e remover usam a versao do atendimento; use a versao da resposta no próximo autosave.

- Texto que não cabe mostra MODELO_TEXTO_NAO_CABE.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- aplicar apaga o que o veterinário escreveu.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 3.5;

- GET /clinica/atendimentos/:id/modelos/disponiveis?secao e /disponiveis/:modeloId; POST /atendimentos/:id/modelos; POST /atendimentos/:id/modelos/:aplicacaoId/remover; GET /atendimentos/:id/modelos;

- códigos MODELO_JA_APLICADO, MODELO_ARQUIVADO, MODELO_DE_OUTRA_ESPECIE, MODELO_TEXTO_NAO_CABE.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (modelos-de-prontuario.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: modelos de anamnese, exame e evolução da clínica". O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-22G29Q · Portal: responder os campos do modelo e travar a finalização

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/modelos-de-prontuario.md`

### Descrição

**O que é:** O bloco aplicado mostra os campos por tipo; as respostas salvam no autosave de sempre (só o que mudou). Número fora da faixa de referência fica destacado. Campo obrigatório vazio não atrapalha o rascunho, mas impede finalizar: a tela destaca os campos que faltam.
**Por que:** resposta estruturada é o que permite comparar e cobrar o obrigatório.
**Depende de:** o card "Portal: aplicar um modelo no atendimento".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Passo a passo:**

- Responda a temperatura com 40,5.

- Esperado: o valor fica destacado como acima da referência.

- Responda um número fora do mínimo e máximo.

- Esperado: ATENDIMENTO_INVALIDO com reason FORA_DOS_LIMITES no campo.

- Deixe um obrigatório vazio e finalize.

- Esperado: ATENDIMENTO_INCOMPLETO com MODELO_CAMPO_OBRIGATORIO; os campos de faltamParaFinalizar ficam destacados.

- Responda e finalize.

- Esperado: finaliza; os blocos ficam só leitura.
**Conferir:**

- O 409 ATENDIMENTO_ALTERADO traz só os ids dos blocos: releia GET .../modelos para remontar.

- A enfermagem vê os blocos sem editar.
**É bug se:**

- o obrigatório vazio trava o rascunho.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seções 3.5 e 3.6;

- PATCH /parceiro/portal/clinica/atendimentos/:id com dados.modelos.respostas [{ campoId, valor }].

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (modelos-de-prontuario.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: aplicar um modelo no atendimento". O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-XE1763 · Portal: nota de evolução no atendimento

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/modelos-de-prontuario.md`

### Descrição

**O que é:** O atendimento ganha a parte "Evolução" (muito usada no retorno), com texto livre até 4000 caracteres e os modelos de evolução. A evolução entra na autoria do atendimento.
**Por que:** o retorno precisava de um lugar próprio para a nota de evolução.
**Depende de:** o card "Portal: aplicar um modelo no atendimento".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Passo a passo:**

- Abra a parte Evolução e escreva um texto.

- Esperado: salva no autosave (secao EVOLUCAO).

- Aplique o modelo "Evolução clínica (SOAP)".

- Esperado: o texto do modelo entra depois.

- Veja a autoria do atendimento.

- Esperado: a evolução aparece com o rótulo certo.
**Conferir:**

- A evolução não vem no GET principal: leia em GET .../modelos (evolucao.texto).

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- a evolução some depois de recarregar.
**Pronto quando:** os 3 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 3.6 (Evolução); enum SecaoDoAtendimento ganhou EVOLUCAO.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (modelos-de-prontuario.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: aplicar um modelo no atendimento". O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-7G98ZF · CMS: aviso antes de excluir a única dona de uma clínica

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: cms
- guias: `guias/conta-excluida-sessao-e-portal.md`

### Descrição

**O que é:** Antes de agendar a exclusão de uma conta, o CMS mostra as clínicas em que ela é a única dona ativa: "Esta pessoa é a única dona de: Clínica X. Depois da exclusão, a clínica fica sem dona até você definir outra no cadastro do parceiro." A exclusão não é bloqueada.
**Por que:** a clínica fica sem dona e o suporte precisa saber antes.
**Como testar**
**Onde testar:** CMS de dev (cms-dev) ou CMS local apontando para a API de dev, no Chrome.
**Conta pronta:** sua conta de administrador do CMS de dev.
**Antes de começar:** pelo portal de dev, cadastre um parceiro de teste com outro e-mail seu; essa conta fica como a única dona dele.
**Passo a passo:**

- No CMS, comece a agendar a exclusão dessa conta.

- Esperado: antes de confirmar, o aviso com o nome do parceiro de teste.

- Confirme.

- Esperado: o resultado repete a lista para o aviso depois de agendar.
**Pronto quando:** os 2 passos passam no CMS contra a API de dev, e o typecheck e os testes do CMS ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, CMS; GET /admin/users/:id/inactivation-preview ({ clinicasSemOutroDono }); POST /admin/users/:id/inactivate com scheduleDeletionDays.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (conta-excluida-sessao-e-portal.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-M02HYG · App: avisos novos da equipe abrem a central de avisos

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 3
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: app, portal-parceiro
- guias: `guias/ajuda-tour-e-suporte.md`, `guias/financeiro-contas-a-pagar.md`, `guias/financeiro-pix-e-recibo.md`, `guias/lgpd-da-clinica.md`

### Descrição

**O que é:** Entradas novas no rotas-notificacao.ts para os avisos da equipe que chegam a quem usa o app: SUPORTE_CHAMADO_RESPONDIDO, SUPORTE_CHAMADO_RESOLVIDO, CONTAS_A_PAGAR_VENCENDO, CHAVE_PIX_ALTERADA e EXPORTACAO_DO_TITULAR_PRAZO, todos para a central (/screens/notifications).
**Por que:** sem a entrada, o toque cai em Unmatched Route.
**Como testar**
**Onde testar:** app de dev no emulador (build novo do develop, apk-dev), apontando para a API de dev.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123) logada no app (é DONO e recebe os avisos da equipe).
**Passo a passo:**

- Responda pelo CMS um chamado da clínica demo e toque no push.

- Esperado: abre a central de avisos.

- Troque a chave Pix padrão no portal e toque no push.

- Esperado: abre a central.
**Conferir:**

- Nenhum dos cinco tipos cai em Unmatched Route.
**É bug se:**

- o toque abre tela em branco.
**Pronto quando:** os 2 passos e o Conferir passam no emulador com a API de dev, e o tsc e os testes do app ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guias anexados: ajuda-tour-e-suporte (1.7), financeiro-contas-a-pagar ("Aviso das contas vencendo"), financeiro-pix-e-recibo (auditoria), lgpd-da-clinica ("Aviso e contador").

### Comentários

- **Nicolas Castela**, 2026-12-01 19:26: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (ajuda-tour-e-suporte.md, financeiro-contas-a-pagar.md, financeiro-pix-e-recibo.md, lgpd-da-clinica.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-N6I3HU · Portal: avisos de chamado respondido e resolvido no sino

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 2
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/ajuda-tour-e-suporte.md`

### Descrição

**O que é:** No sino do portal, os avisos "o suporte respondeu" e "o suporte resolveu" abrem o chamado.
**Por que:** a clínica fica sabendo da resposta sem abrir a lista.
**Depende de:** o card "Portal: conversa do chamado (responder, resolver e reabrir)".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV.
**Passo a passo:**

- Responda no CMS um chamado da clínica demo.

- Esperado: o aviso SUPORTE_CHAMADO_RESPONDIDO chega no sino.

- Toque no aviso.

- Esperado: abre /suporte/chamados/<chamadoId>.

- Resolva pelo CMS.

- Esperado: o aviso SUPORTE_CHAMADO_RESOLVIDO com o prazo de reabertura.
**Conferir:**

- A parte do app está no card "App: avisos novos da equipe abrem a central de avisos".
**É bug se:**

- o toque abre a lista em vez do chamado.
**Pronto quando:** os 3 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 1.7.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:25: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (ajuda-tour-e-suporte.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: conversa do chamado (responder, resolver e reabrir)". O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-XJJ4D4 · Portal: enviar o zip dos anexos do histórico

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 2
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/importacao-historico-clinico.md`

### Descrição

**O que é:** Com a planilha-manifesto, a tela manda o zip dos anexos em pacotes de até 50 MB (divide no navegador se o export for maior) e mostra cada arquivo: recebido, já recebido, sem linha, tipo proibido, grande demais, suspeito ou corrompido. Pacote cheio é reenviado.
**Por que:** exames e documentos antigos fazem parte do histórico.
**Depende de:** o card "Portal: importar o histórico (planilhas e ligar colunas)".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. Planilhas: monte uma planilha (CSV ou XLSX) com o nome do animal, o nome do responsável (ou o microchip), a data e a vacina, usando pacientes da Clínica e Hotel Demo; para consultas, pesos e alergias, as colunas do guia.
**Passo a passo:**

- Envie um zip com 3 PDFs citados no manifesto.

- Esperado: os três RECEBIDO; anexos recebidos 3 de 3.

- Envie o mesmo zip de novo.

- Esperado: JA_RECEBIDO.

- Envie um zip com um .exe.

- Esperado: o arquivo vem ANEXO_TIPO_PROIBIDO.

- Envie dois pacotes ao mesmo tempo.

- Esperado: o segundo pode voltar HISTORICO_PACOTES_OCUPADO com Retry-After: a tela espera e reenvia.
**Conferir:**

- restantes > 0 (PACOTE_CHEIO): reenvia o mesmo pacote.

- Pacotes só depois de mandar todas as linhas.
**É bug se:**

- a tela manda dois pacotes em paralelo sem esperar o Retry-After.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, "Anexos"; POST /:id/pacotes (multipart, file);

- códigos HISTORICO_PACOTE_INVALIDO, HISTORICO_ANEXOS_NO_LIMITE, HISTORICO_PACOTES_OCUPADO, HISTORICO_ARMAZEM_INDISPONIVEL.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:25: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (importacao-historico-clinico.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: importar o histórico (planilhas e ligar colunas)". O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-R83N8I · Portal: modelos pessoais do veterinário

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 2
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/modelos-de-prontuario.md`

### Descrição

**O que é:** O veterinário com CRMV cria os próprios modelos (só ele usa, nesta clínica) com o mesmo editor, e copia um modelo da clínica para os dele ("copiar para os meus").
**Por que:** cada veterinário tem o jeito dele de anotar.
**Depende de:** o card "Portal: modelos de anamnese, exame e evolução da clínica".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. O membro com o papel VETERINÁRIO é o que você convida no passo 1.
**Passo a passo:**

- Em Equipe, convide um membro com o papel VETERINÁRIO usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+vet@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel VETERINÁRIO. Nos passos com o veterinário, entre com essa conta numa janela anônima.

- Com a conta demo (DONO com CRMV), abra Meus modelos e crie um de evolução.

- Esperado: aparece em Meus modelos.

- Copie para os meus um modelo da clínica sem dar nome.

- Esperado: a cópia mantém o nome ou ganha "(cópia)".

- Entre com o veterinário convidado e abra Meus modelos.

- Esperado: os modelos pessoais da conta demo não aparecem.
**Conferir:**

- Limite de 50 pessoais ativos mostra MODELO_LIMITE.

- Os textos aparecem nos 6 idiomas, sem chave crua.
**É bug se:**

- um veterinário vê o modelo pessoal do outro.
**Pronto quando:** os 4 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 3.2; /parceiro/portal/clinica/meus-modelos-de-prontuario (as mesmas 8 rotas).

### Comentários

- **Nicolas Castela**, 2026-12-01 19:25: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (modelos-de-prontuario.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: modelos de anamnese, exame e evolução da clínica". O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-V73NU2 · CMS: conta excluída não se reativa nem se agenda de novo

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 2
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: cms
- guias: `guias/conta-excluida-sessao-e-portal.md`

### Descrição

**O que é:** Para conta já excluída (e-mail terminando em @petjourney.deleted), o CMS esconde "reativar" e "inativar/agendar" e mostra as mensagens se forem chamados. Definir uma conta excluída como dona de parceiro mostra "Usuário (dono) não encontrado".
**Por que:** conta excluída não volta.
**Como testar**
**Onde testar:** CMS de dev (cms-dev) ou CMS local apontando para a API de dev, no Chrome.
**Conta pronta:** sua conta de administrador do CMS de dev.
**Antes de começar:** no relatório de inativação do CMS, ache uma conta já excluída (e-mail terminando em @petjourney.deleted); se não houver nenhuma, agende a exclusão de uma conta de teste sua com o menor prazo e volte depois que ela for executada.
**Passo a passo:**

- Abra uma conta excluída.

- Esperado: sem os botões de reativar e agendar.

- Chame o reativar pelo DevTools.

- Esperado: 409 CONTA_EXCLUIDA_NAO_REATIVA com a mensagem.
**Pronto quando:** os 2 passos passam no CMS contra a API de dev, e o typecheck e os testes do CMS ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, CMS; códigos CONTA_EXCLUIDA_NAO_REATIVA, CONTA_JA_EXCLUIDA.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:25: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (conta-excluida-sessao-e-portal.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-DPMOMY · CMS: tela de ritmo do outreach sem o aviso de envio desligado

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 2
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: cms, portal-parceiro
- guias: `guias/sem-flags-portal-cms-app-site.md`

### Descrição

**O que é:** Na tela de ritmo do outreach, saem o aviso "envio desligado por variável" e o texto da rampa. A pausa automática por bounce e complaint vem ligada por padrão, e o switch continua desligando.
**Por que:** o envio passou a ser sempre ligado; o aviso confunde.
**Como testar**
**Onde testar:** CMS de dev (cms-dev) ou CMS local apontando para a API de dev, no Chrome.
**Conta pronta:** sua conta de administrador do CMS de dev.
**Passo a passo:**

- Abra o ritmo do outreach.

- Esperado: sem o aviso de variável nem o texto da rampa; o switch da pausa automática reflete o banco.
**Pronto quando:** o passo passa no CMS contra a API de dev, e o typecheck e os testes do CMS ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, CMS, "Outreach"; GET /admin/outreach/config (warmupAuto sempre false, envioHabilitado sempre true, breakerAtivo do banco).

### Comentários

- **Nicolas Castela**, 2026-12-01 19:25: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (sem-flags-portal-cms-app-site.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 11/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-856FB6 · Portal: acompanhar, pausar e desfazer a importação do histórico

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 2
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: portal-parceiro
- guias: `guias/importacao-historico-clinico.md`

### Descrição

**O que é:** O passo 5: barra de progresso (processadas sobre a gravar), pausar, continuar, descartar, o relatório por linha (com filtros) e "Desfazer", com o desfecho de cada linha. O desfazer segue a mesma regra de permissão do confirmar.
**Por que:** importação grande leva tempo, e a clínica precisa poder voltar atrás.
**Depende de:** o card "Portal: prévia e confirmação da importação do histórico".
**Como testar**
**Onde testar:** portal de dev (admin-dev) ou portal local apontando para a API de dev, no Chrome, com a aba Rede aberta.
**Conta pronta:** portal-demo@petjourney.test (senha Teste@123), DONO da Clínica e Hotel Demo, com os módulos Clínica e Hotel ligados, o financeiro disponível e ficha de veterinário com CRMV. Planilhas: monte uma planilha (CSV ou XLSX) com o nome do animal, o nome do responsável (ou o microchip), a data e a vacina, usando pacientes da Clínica e Hotel Demo; para consultas, pesos e alergias, as colunas do guia. O membro com o papel GESTOR é o que você convida no passo 1.
**Passo a passo:**

- Em Equipe, convide um membro com o papel GESTOR usando outro e-mail seu (se o seu e-mail aceita apelido com +, como nome+gestor@gmail.com, serve) e aceite pelo link do e-mail.

- Esperado: o membro entra na equipe com o papel GESTOR. Nos passos com o GESTOR, entre com essa conta numa janela anônima.

- Acompanhe uma importação em andamento.

- Esperado: a barra anda; dá para pausar e continuar.

- Abra o relatório filtrando FORA.

- Esperado: as linhas que não entraram com o motivo.

- Desfaça a importação.

- Esperado: DESFAZENDO e depois DESFEITA; o relatório mostra o desfecho (DESFEITA, FICOU_EDITADO...).

- Com o GESTOR, procure "Desfazer" numa importação com vacina.

- Esperado: o botão não aparece.
**Conferir:**

- Desfazer com o job no ar mostra HISTORICO_OCUPADA.
**É bug se:**

- o desfazer apaga o que a equipe editou depois.
**Pronto quando:** os 5 passos e o Conferir passam com a conta demo contra a API de dev, e vue-tsc, vitest e check:i18n do portal ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado; GET /:id/linhas?tipo&destino&motivo&desfecho&cursor; POST /:id/pausar, /continuar, /descartar, /desfazer.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:24: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (importacao-historico-clinico.md) tem as rotas, os erros e os textos. Antes deste, faça "Portal: prévia e confirmação da importação do histórico". O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 18/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Prazo adiado junto com os outros cinco da importação do histórico: acompanhar e desfazer vêm depois de importar. Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-K2QMHT · CMS: quem viu cada tour

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 1
- prazo: 2026-12-30
- criado: 2026-12-01
- tags: cms, portal-parceiro
- guias: `guias/ajuda-tour-e-suporte.md`

### Descrição

**O que é:** Uma tabela simples com cada tour, a versão e quantas pessoas viram, pularam e concluíram.
**Por que:** mostra se o tour está sendo pulado.
**Como testar**
**Onde testar:** CMS de dev (cms-dev) ou CMS local apontando para a API de dev, no Chrome.
**Conta pronta:** sua conta de administrador do CMS de dev.
**Passo a passo:**

- Abra Central de ajuda › Tours.

- Esperado: a tabela com as contagens.
**Pronto quando:** o passo passa no CMS contra a API de dev, e o typecheck e os testes do CMS ficam limpos.
**Para quem implementa:**

- gere os tipos do contrato antes de começar (npm run contrato:gerar);

- guia anexado, seção 2.3; GET /admin/ajuda/tours.

### Comentários

- **Nicolas Castela**, 2026-12-01 19:23: Luís, esta é uma entrega de front de dezembro: uma tela, uma coisa só, com o roteiro de teste na descrição. O guia anexado (ajuda-tour-e-suporte.md) tem as rotas, os erros e os textos. O prazo é sugestão por semana: combine comigo se não couber.
- **Luis Gustavo**, 2026-12-14 16:36: **Organização de 14/12 (portal e app primeiro).** Prazo de 23/12 para 30/12: onda 4 de 4 da fila de dezembro (ajuda e suporte, importação do histórico, modelos de prontuário e o CMS). Hoje no código: Prazo junto com os outros cards de ajuda do CMS. Ainda não começado. As rotas do guia já respondem na API de dev (conferido em 14/12). Plano com a ordem de tudo: docs/integracao-portal-parceiro/dezembro/PLANO.md, no petjourney-admin (develop).

---

## PJ-T3YV4H · Conta no google cloud para big query centralizando os dados

- status: TODO
- responsáveis: Nicolas Castela, Luis Gustavo, Leonardo
- prioridade: 3
- prazo: 2026-12-31
- criado: 2026-11-28
- tags: -
- guias: -

### Descrição

(sem descrição)

### Comentários

(nenhum)

---

## PJ-X6LF9O · A CARTEIRINHA DE PAPEL VIRA DIGITAL POR FOTO-DOCUMENTO

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 2
- prazo: 2026-12-31
- criado: 2026-11-13
- tags: -
- guias: `guias/carteira-de-vacina-por-foto.md`, `guias/spec-carteira-de-vacina-por-foto.md`

### Descrição

a carteirinha de papel vira digital por foto
O tutor fotografa a carteira de vacina e a IA preenche o histórico em 30 segundos. Isso ataca a ativação, que hoje é o furo (menos de 10 trials abriram o app na semana). Não é uma aposta de negócio; é o que faz as outras quatro funcionarem.

### Comentários

- **Nicolas Castela**, 2026-11-24 22:02: **Orquestração 24/11:** a parte da API virou a subtarefa "API › Vacinas: ler a carteira de vacina por foto e preencher o histórico", no nome do Nicolas. Este card fica com o Luís, para o front; o guia e o roteiro entram aqui quando a API estiver no dev.
- **Nicolas Castela**, 2026-11-25 01:13: **Card próprio da API (24/11):** a parte da API saiu deste card e virou o PJ-7071DO, no nome do Nicolas. Este card fica só com o front.
- **Nicolas Castela**, 2026-11-25 04:35: **API no dev (dc41318b):** Luís, a parte da API (PJ-7071DO) está no develop e na API de dev. O app ganha a leitura da carteira de vacina por foto: o responsável fotografa a carteira, revisa as vacinas que a IA leu e confirma, e elas entram no histórico do pet sem duplicar. No dev a leitura já está ligada. O guia (contrato, textos e roteiro de teste com "Esperado:") e a spec estão anexados.

---

## PJ-PP2NF3 · Atividades da reunião do dia 1 de outubro

- status: TODO
- responsáveis: Luis Gustavo
- prioridade: 0
- prazo: null
- criado: 2026-10-13
- tags: -
- guias: -

### Descrição

Adições no modulo de agendamento:
dois caminhos:
Responsável solicita -> vet aceita na data selecionada pelo responsável ou agenda no melhor horário que ele tiver (no primeiro caso o usuário vê a agenda e pode escolher o profissional).
Também adicionar o atendimento de emergência onde passamos as informações de contato da clínica.
B2B:
Usuário pode anunciar seus produtos em nosso marketplace e também pode anunciar seus próprios produtos (nesse caso não tratamos pagamentos).
A clinica compra, recebe a nota fiscal.
O usuário precisa sempre conferir os pedidos, analisando oq veio e oq faltou e enviar de volta para o fabricante.

### Comentários

(nenhum)
