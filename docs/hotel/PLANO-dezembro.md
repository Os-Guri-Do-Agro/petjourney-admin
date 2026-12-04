# Hotel em dezembro (cards do Nevo, 04/12/2026)

Em 04/12 o Luís pediu o foco no hotel: os cards dele de dezembro que tocam o hotel no portal
(web), no site, no app e no CMS. Os mesmos passos do financeiro: um card por vez, código no
develop do repositório dono (sem push), roteiro do card testado contra a API de dev, card no
Nevo "Em teste" com comentário e a caixa Web.

Conta de teste: `portal-demo@petjourney.test` (DONO da Clínica e Hotel Demo). O módulo Hotel
dela estava DESLIGADO pelo suporte desde 16/11; foi ligado em 04/12 pelo admin de dev
(`POST /admin/parceiro/:id/modulos/hotel`, ATIVO, origem ADMIN, protocolo MOD-2026-000305),
porque todos os cards contam com ele ligado. A categoria dela continua só Clínica veterinária.

Os subcards do épico E7 do portal (E7-01 a E7-06) já estavam em teste. O app tinha o
"Minhas reservas" feito e oculto (`e460aa1e`, `f2aef318`) e o "Pedir hospedagem" guardado no
stash do app ("E7-03 pedir hospedagem").

## Ordem (pelo prazo do card e pelas dependências)

| # | Card | Onde | Prazo | O que é | Situação |
|---|---|---|---|---|---|
| 1 | PJ-11OZ06 | site | 04/12 | Captcha novo no pedido de horário (o worker e o captcha que o do hotel usa) | em teste (site d4c4e09) |
| 2 | PJ-YK8Y34 | site | 04/12 | Captcha novo no pedido de hotel | em teste (site 0580ad3) |
| 2b | PJ-JX5AI0 | site | 04/12 | Captcha na verificação de receita e documento (tira o Turnstile de vez) | em teste (site e8f0c15) |
| 3 | PJ-FADKQY | portal | 04/12 | Módulos Clínica e Hotel vêm com a categoria | em teste (portal ab64cc3) |
| 4 | PJ-KI2JTU | portal | 04/12 | Categoria nova de clínica ou hotel passa pelo suporte | em teste (portal f94a4f3, 6b81b65) |
| 5 | PJ-1VUP4N | CMS | 11/12 | Módulos e categorias do parceiro aprovado | em teste (CMS 03e775f) |
| 6 | PJ-SXOYOH | portal | 11/12 | Comprovante da reserva aceita foto de até 30 MB | em teste (portal 4676487) |
| 7 | PJ-U2IVF6 | portal | 11/12 | Foto da estadia aceita até 30 MB | em teste (portal afd4f93) |
| 8 | PJ-UX2QNO | portal | 11/12 | Foto do diário do hotel aceita até 30 MB | em teste (portal be45ffe) |
| 9 | PJ-BFYEFS | app | 10/12 | E7-02: Minhas reservas de hotel | em teste (app 0724da7c) |
| 10 | PJ-N8E9AS | app | 10/12 | E7-03: Pedir hospedagem pelo app | em teste (app 6a463e71) |
| 11 | PJ-57E3MH | app | 10/12 | E7-05: Boletim do hotel no app | em teste (app b2a17fc9) |
| 12 | PJ-X74AAK | portal | 18/12 | Botão Conta na reserva do hotel e o que decidir | em teste (portal 7f7e8fe) |
| 13 | PJ-BJO56S | portal | 18/12 | Coluna Conta no mapa do hotel | em teste (portal e145096) |
| 14 | PJ-OJJOMM | portal | 18/12 | Pagamento do hotel com a forma (confirmar e saída) | em teste (portal d2b7f8c) |
| 15 | PJ-RUBZCC | app | 18/12 | Foto do boletim do hotel e da internação pede o link de novo | em teste (app 2831d39e) |

O PJ-11OZ06 não é do hotel, mas o card do hotel (PJ-YK8Y34) depende dele: é ele que cria o
worker e a função do captcha que o pedido de hotel usa. O PJ-JX5AI0 também não é do hotel,
mas é ele que apaga o `Captcha.tsx` do Turnstile, que o pedido de hotel usava.

O mapa do hotel (`/hotel/mapa`) abria sem o animal e mostrava "O servidor não aceitou os dados
enviados": o `GET /mapa` da API só responde com `pacienteId` ou `porte` + `especie` (guia do
hotel, desde 29/10), e a tela tinha sido feita em 06/11 contra o simulador. Antes do PJ-BJO56S, a
correção cd1a6c1 fez o mapa pedir o porte e a espécie antes de perguntar à API.

## Dados de teste no dev

- Hotel da Clínica e Hotel Demo ligado em 04/12 (ver acima).
- Pedidos de teste do captcha ("QA Captcha 04/12" e "QA Captcha Hotel 04/12") já cancelados.
- Documento verificável na conta: `3D4WQTA5KM` (atestado de saúde anulado). Não há receita
  assinada com código; os termos de consentimento não são verificáveis pela página pública.
- Limites por rede na API: 30 desafios, 5 pedidos de horário e 5 pedidos de hotel a cada 10 min.
- Em 04/12 (PJ-FADKQY), o DONO da demo acrescentou a categoria HOTEL_CRECHE pelo portal
  (`PATCH /parceiro/portal/cadastro`, aceito porque o Hotel já estava ATIVO sem prazo). Agora a
  Clínica e o Hotel vêm da categoria e não se desligam (409 MODULO_SEMPRE_LIGADO).
- Pet shop de QA: `luis.qa.petshop@petjourney.test` (DONO do "Pet Shop Luís QA", aprovado). Até o
  PJ-1VUP4N era só PET_SHOP, sem identidade; em 04/12 a identidade do dono foi enviada (imagens de
  teste) e aprovada, e o admin acrescentou HOTEL_CRECHE pelo CMS: o Hotel ficou ATIVO sem prazo
  (suspenso e reativado no teste, MOD-2026-000306). A Clínica segue fora da categoria, com "Pedir ao
  suporte". Clínica de QA: `luis.qa.clinica@petjourney.test` (Clínica ATIVO dado pelo admin, Hotel
  SOLICITADO).
- Para os três cards de 30 MB (04/12), a casa da demo ganhou a exigência "Vermífugo" (bloqueia, 6
  meses), e o Bidu tem a reserva `cmx8vc4gr048e0po4bq475i5k` (Suíte 1, de 04/12 a 06/12,
  observação "QA 30 MB 04/12", sinal de R$ 72,00 pago). Ela tem o comprovante com a foto de 23,5 MB
  e o check-in feito, e a hospedagem `cmx8vrtkj049z0po4taxbyivz` tem duas fotos da estadia e uma
  entrada do diário com foto. Os arquivos de teste (JPEG de 23,5 MB, de 34,8 MB e PDF de 9 MB) são
  gerados no Chrome por um canvas com ruído; a JPEG de 23,5 MB leva de 60 a 80 s para subir ao dev
  daqui.
- Para os cards do app (04/12), a conta `qa-bruna@petjourney.test` (Bruna Castro) é a responsável:
  - Fubá: reserva `cmx8wj72904bz0po4t3y8ibhi` pendente, Suíte 2, de 10/12 a 13/12 ("QA app 04/12");
  - Amora: ganhou o porte Pequeno pelo pedido de hospedagem;
  - pedidos de hospedagem: `cmx8xd2c104cp0po4yrl1g2sq` (desistido, 15/12) e `cmx8xgx6a04cy0po4ur4gft6h` (aceito na Suíte 2 e com a reserva cancelada, 18/12). Os dois contam no teto de 3 pedidos dela nesse hotel até a saída.
- Para o boletim no app (PJ-57E3MH), o Fubá ficou hospedado na Suíte 2 de 04/12 a 07/12 (reserva `cmx8y8fw104du0po4546le792`, hospedagem `cmx8y8rer04e10po4w8oeqv3a`), com dispensa do vermífugo e sinal pago. A estadia tem uma entrada do diário com foto e dois boletins enviados: um em português, com a foto, e outro em espanhol. O envio do boletim (`POST /boletins/:id/enviar`) vai sem corpo e sem o cabeçalho de JSON, senão dá 400. Depois do teste, o check-out foi feito pela API (pede o peso de saída antes e o documento de quem retira), e o boletim de saída chegou ao app em cerca de 1 minuto. A estadia está encerrada e aparece no app até 03/01.
- Para a conta da reserva (PJ-X74AAK, 04/12), todas da Bruna, na Clínica e Hotel Demo:
  - A `cmx8zolc404h60po4n2ekd8jd` (Fubá, confirmada, sinal de R$ 126,00 em Pix): conta nº 104 com
    banho; a saída passou para 18/12 no teste e a conta foi para 4 diárias (R$ 540,00);
  - B `cmx8zozno04hl0po4r45h4f29`: conta nº 105 fechada;
  - canceladas com sinal de R$ 72,00: B2 `cmx908y0w04k00po4h0cx51tb` (devolvido: estornado e conta
    cancelada), B3 `cmx909mzt04kj0po4ip4nkuzn` (virou crédito: a Bruna tem R$ 72,00 de haver),
    B4 `cmx90gn2c04mn0po47nyltq7u`, B5 `cmx90iak104ne0po4vylxgomt` e B6 `cmx90km9r04o50po47ng58muw`
    (retidas) e B7 `cmx90pq3e04pq0po45vucr7mj` (conta nº 112, com a decisão ainda em aberto para o
    teste);
  - a reserva encerrada do Fubá (`cmx8y8fw104du0po4546le792`) mostra o pago sem a forma como
    "Outro" (R$ 108,00);
  - a API de dev respondeu devagar neste dia (de 3 a 5 s por chamada).
- Para o pagamento com a forma (PJ-OJJOMM, 04/12), o animal "QA Ficha 30/11" (`cmx3jxieg00gt0plajotib4db`, paciente da clínica):
  - reserva `cmx922b2104sx0po4cmqc762g` (Suíte 3, de 04/12 a 06/12, "QA pagamento com a forma 04/12"):
    confirmada pela tela com R$ 150,00 em Pix (conta nº 113), Pix estornado na conta para o teste da
    reserva alterada e saída pela tela com R$ 240,00 em dinheiro (entregue R$ 250,00, troco R$ 10,00).
    Está encerrada;
  - o caixa da Portal Demo ficou aberto em 04/12, com fundo de R$ 50,00 e o dinheiro dessa saída;
  - reserva `cmx92fuqx04vo0po4q6u7bd3a` ("QA saída pelo cuidador 04/12"): sinal de R$ 72,00 em
    dinheiro pela API e saída feita pelo membro `qa-vacina-enfermagem` com a função CUIDADOR. A
    função foi trocada só para o teste e voltou a ENFERMAGEM (convite novo só se aceita pelo link
    do e-mail, que o teste não lê).

## Lacunas da API vistas no caminho

| # | O que | Onde | Visto em |
|---|---|---|---|
| H1 | O 409 MODULO_SEMPRE_LIGADO da Clínica e do Hotel vem com o texto do módulo ONG ("O módulo ONG fica sempre ligado para o seu cadastro, sem custo..."). A tela não chama o desligar desses módulos, mas o texto aparece se o estado da tela estiver velho. | `src/ong/erros.ts` (a mensagem é a do ONG para os três módulos) | PJ-FADKQY, 04/12 |
| H2 | No `GET /parceiro/portal/pendencias` da Clínica e Hotel Demo, o contador do hotel `ocorrenciasSemContato` volta com `valor: null` (falhou no servidor), e o Início mostra "Parte das pendências não pôde ser conferida." Sem o log do dev, não dá para saber se é o orçamento do contador ou a consulta. | `src/hotel/rotina/ganchos-das-ocorrencias.ts` (`contadorOcorrenciasSemContato`) | 04/12, com o Hotel ligado |
| H3 | O boletim de saída sem tarefa registrada no período sai como "Fubá voltou para casa. Um resumo da estadia com a gente: Obrigado pela confiança. Até a próxima!": depois dos dois-pontos não vem nada. Com contagem zero, a frase do resumo poderia sair ou dizer que não houve registro. | molde do boletim de saída do hotel (E7-05c) | PJ-57E3MH, 04/12 |
