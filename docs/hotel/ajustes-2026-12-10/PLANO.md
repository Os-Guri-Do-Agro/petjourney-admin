# Ajustes do teste do hotel e funcionalidades novas (10/12/2026)

O Luís voltou da reunião com a possível parceira e mandou o documento "Ajustes após a análise
dos testes do módulo de hotel": 36 observações tiradas do guia de testes de 08/12
(`docs/testes/guia-de-testes-do-hotel-2026-12-08.pdf`) e três funcionalidades novas. O número de
cada item é o do passo do guia (H01 passo 1 = "1.1"); "0.0" é observação geral.

O que precisa da API virou tarefa do Nicolas em dezembro (B1 a B7). O front de tudo é feito agora,
contra o contrato das especificações. Onde a API ainda não responde, a parte nova fica escondida
e acende sozinha quando a rota chegar.

**Pedido de qualidade:** "Tudo de forma profissional, organizada e principalmente bonita, sempre
visando detalhes para não termos bug de funcionamento ou de layout."

## Tarefas do Nicolas (Nevo, dezembro)

| # | Tarefa | Especificação | Prioridade | Nevo |
|---|---|---|---|---|
| B1 | O responsável envia o comprovante pendente (app e link), a casa confere | `spec-B1-comprovante-pelo-responsavel.md` | 5 (máxima) | PJ-P5M2X6 (15/12) |
| B2 | Questionário da casa antes do pedido | `spec-B2-questionario-da-casa.md` | 4 | PJ-ATB8EB (18/12) |
| B3 | Termos da casa aceitos no pedido | `spec-B3-termos-da-casa.md` | 4 | PJ-7TH43K (18/12) |
| B4 | Vídeo no diário, com a opção de tirar o som | `spec-B4-video-no-diario.md` | 4 | PJ-2440VK (18/12) |
| B5 | A ocorrência aparece nas notícias do responsável | `spec-B5-ocorrencia-nas-noticias.md` | 4 | PJ-OP41EI (18/12) |
| B6 | Próximas e Passadas pelo estado; reserva e hospedagem ligadas | `spec-B6-reservas-do-responsavel.md` | 4 | PJ-UWASUQ (18/12) |
| B7 | Serviço da casa com nome próprio | `spec-B7-servico-com-nome-proprio.md` | 3 | PJ-E5DF6B (23/12) |
| B8 | O tipo da casa (clínica, hotel) e a casa da reserva no app do responsável (achado ao fazer "Serviços pet") | `spec-B8-tipo-da-casa-e-casa-da-reserva.md` | 3 | PJ-B21U2D (23/12) |

## Os itens do documento

P = portal (admin), AR = app do responsável, AP = app do parceiro, S = site (link).

| Item | Onde | O que pediu | O que fazer | API |
|---|---|---|---|---|
| 1.1 | P | O botão do serviço demora 1 a 2 s para trocar o texto depois do carregando; ver outras telas | O estado novo aparece com a resposta (sem esperar a releitura); o botão só sai do carregando com a tela já certa. Revisar o mesmo padrão nas outras ações do hotel | — |
| 1.1 | P | De onde vêm as opções do serviço? Dá para criar outros? | Responder: lista fixa da API. Serviço com nome próprio | B7 |
| 1.1 | P | Criar, editar e mudar o estado do serviço sem aviso | Aviso (toast) em toda ação da casa | — |
| 0.0 | AR | Clínica e hotel em um fluxo "Serviços Pet"; na clínica, separar serviços médicos e hospedagem | "Minhas clínicas" vira "Serviços pet"; a casa abre com as seções "Saúde" e "Hospedagem" | — |
| 1.1 | AR | Card de "quem vai" melhor; um pet só já vem escolhido | Cartões dos pets com foto; pré-seleção com um pet | — |
| 2.3 | P | "Responder" o pedido sem carregando até tudo chegar ("Onde vai ficar") | Esqueleto na gaveta até as leituras terminarem | — |
| 2.3 | P | Lista de reservas feia e desorganizada | Redesenho da lista: data em destaque, agrupada por dia, estado e o que falta | — |
| 2.5 | AR | Detalhe da reserva bagunçado; telas bonitas no fluxo do app | Redesenho da reserva no app (e do fluxo do hotel do responsável) | — |
| 2.5 | AR, S, P, AP | O responsável deveria mandar o documento pendente pela plataforma | Enviar comprovante no app e no link; a casa confere | B1 |
| 0.0 | P | Trocar Lista/Grade/Espera ou o filtro sem carregando | Esqueleto ao trocar a visão e o filtro | — |
| 2.6 | P | Formas de pagamento desorganizadas | Grade regular das formas, com ícone e rótulo alinhados | — |
| 2.6 | P | "Não entendi o que é o sinal" | Explicar o sinal; o campo vira "Quanto está pagando agora"; atalhos "Pagar o sinal" e "Pagar tudo" | — |
| 0.0 | AR | Datas e horários do "Pedir horário" desorganizados; escolher o horário dá carregando | Escolha só na tela; datas e horas organizadas | — |
| 5.1 | P | Serviços da "Nova reserva" com o layout quebrado | Linha do serviço com a quantidade em passos | — |
| 5.6 | AR | Lista de reservas fora de ordem, com canceladas em "Próximas" | Agrupar por mês, da mais próxima à mais distante; terminadas em "Passadas" | B6 |
| 0.0 | P | "Voltar" muito apagado | Voltar visível no cabeçalho (vale para todas as telas) | — |
| 7.5 | P | "Tipos que servem" parecem select, não botões | Botões de escolha com marca | — |
| 8.1 | P | Reserva de um dia pede dois cliques no mesmo dia, sem aviso | Um clique = um dia; aviso do que falta | — |
| 8.1 | P | Erro da criação da reserva pouco claro; queria toast | Toast com o motivo e um aviso só na gaveta | — |
| 8.1 | P | "Não compareceu" difícil de achar | Botão visível | — |
| 8.3 | P | Campo de valor com 0,00 não aceita digitar no fim | Campo de dinheiro que enche da direita (como o app do banco) | — |
| 8.4 | P | Registrar comprovante sem a data: nada acontece | Erro no campo e aviso | — |
| 8.5 | P | Vazios simples demais ("Quem pode buscar") | Vazio que explica e chama | — |
| 8.7 | P | "Hóspedes" deveria ser a primeira aba do Hoje; cartões melhores | Hóspedes primeiro e padrão; cartão do hóspede refeito | — |
| 10.2 | P | Marcar "Feito" sem reação clara; vale para várias telas | A lista mostra que está atualizando até o estado novo aparecer; aviso | — |
| 0.0 | P | Botões do topo da estadia apagados | Botões visíveis no cabeçalho (o mesmo do "Voltar") | — |
| 10.5 | P | "Ver a proposta" sem carregando | Esqueleto na gaveta | — |
| 11.2 | P, AP, AR | Fotos do diário e do boletim com prévia | Miniaturas no diário, no boletim e nas notícias | — |
| 12.5 | AR | Ocorrência não aparece nas notícias do responsável | Ocorrências nas notícias | B5 |
| 13.1 | P | Autorizações confusas | Lista com sim e não marcados | — |
| 0.0 | P | Mapa feio; a aba Reservas deveria ser a primeira | Redesenho do mapa; Reservas primeiro | — |
| 0.0 | P | "Tarefas atrasadas" sem dizer quais | Mostrar quais e levar até elas | — |
| 16.1 | P | Check-out demora a mostrar as ações; registrar o peso sem reação | Esqueleto até carregar; o peso registrado aparece | — |
| 16 | P | Mudar a quantidade na conta espera a requisição (urgente) | Quantidade muda na hora e grava sozinha depois | — |
| 16 | P | "Cancelar a conta" fora do padrão | Botão no padrão dos outros | — |
| 16.5/16.6 | AR | Hospedagem e reserva deveriam se ligar por botões | "Ver as notícias da estadia" e "Ver a reserva"; encerrada em "Passadas" | B6 |

### Funcionalidades novas

| Funcionalidade | Onde | API |
|---|---|---|
| Vídeo no diário, com "Tirar o som" | P, AP (gravar), AR (assistir) | B4 |
| Questionário da casa antes do pedido | P (montar e ler), AR e S (responder), AP (ler) | B2 |
| Termos da casa aceitos no pedido | P (escrever e ler), AR e S (aceitar), AP (ler) | B3 |

## Situação

### Portal (pronto, no develop sem push, 11/12)

| Commit | Assunto | Itens |
|---|---|---|
| `6c55029` | O aviso do portal anda para o lado da gaveta aberta (um só, `UiAvisos`); o − e o + do campo numérico visíveis no escuro | 8.1, regra do X da gaveta |
| `8de631a` | O voltar e os botões do topo visíveis em todas as telas | 0.0 (Voltar, botões da estadia) |
| `75a0882` | Reservas e Hóspedes como primeira aba | 0.0 (Mapa), 8.7 |
| `3b950bc` | A casa (estado na hora e avisos), questionário (B2), termos (B3), pedidos com esqueleto, conta sem espera | 1.1, 2.3, 16, B2, B3, B7 |
| `761e3df` | Lista de reservas por dia, mapa redesenhado, um toque = um dia, serviço em passos, tipos em botões | 2.3, 0.0, 5.1, 7.5, 8.1 |
| `feb9950` | Detalhe da reserva organizado, sinal explicado, formas em grade, check-out, comprovante do responsável (B1), respostas e termos na reserva | 2.5, 2.6, 8.1, 8.4, 8.5, 16.1, B1 |
| `1045d1d` | Cartão do hóspede, tarefas atrasadas à mão, marcar "Feito" com reação, autorizações, miniaturas e vídeo no diário (B4), respostas na estadia | 8.7, 0.0, 10.2, 10.5, 13.1, 11.2, B4 |
| `521bb0a` | Achado ao conferir o `6c55029` no árabe: 11 gavetas trocavam o lado à mão e, com o espelho do `main.css`, abriam por cima do menu; o aviso passa a medir o lado da gaveta na tela | regra do X da gaveta (árabe) |

O `6c55029` e o `521bb0a` foram conferidos na demonstração do portal (Estabelecimento › Horários,
Avisos do menu e Política da agenda), em 1440, 1280, 1024 e 768, no português claro e no árabe
escuro: o aviso fica ao lado da gaveta e nunca sobre o X; o − e o + do campo numérico aparecem no
escuro, e o claro ficou como estava.

O que depende da API nova fica escondido e acende sozinho: `envioDoResponsavel` (B1), as rotas
do questionário e dos termos (B2, B3: as abas aparecem só fora da produção, com o aviso), `video`
no diário (B4), `nome` no serviço (B7), `respostas` e `termos` na reserva e na estadia.

Nevo: PJ-AIUGZ4, PJ-AC7X3M, PJ-RCD6YF e PJ-ZUICRU em "Em teste", com Web.

### Site (pronto, no develop sem push, 11/12)

`5d59a32` no petjourney-web: o passo "Perguntas da casa" e o aceite dos termos no pedido pelo link
(B2, B3); a página da reserva de cima para baixo, com os documentos de cada animal e o envio do
comprovante pelo link (B1). Conferido só com a API simulada (a de dev estava fora do ar). **O push
espera o contrato:** o CI do site confere as rotas em `contrato/openapi.json`, e
`GET /public/reservas/:token/termos` e `POST /public/reservas/:token/comprovantes` só entram com a
API do B1 e do B3. Nevo: PJ-Y5JROL em "Em teste".

### App (pronto, commits locais no develop do app, sem push, 11/12)

| Commit | Frente | O que entrou | Nevo |
| --- | --- | --- | --- |
| `c0f21763` | A2, app do responsável | Reservas pelo estado (Próximas e Passadas), detalhe com "O que falta", enviar comprovante (B1), notícias da estadia com fotos, vídeo (B4) e ocorrências (B5), reserva e estadia ligadas (B6), respostas (B2) e termos aceitos (B3) no pedido | PJ-1A2B3Q, Em teste |
| `f8fbd11c` | A1, app do responsável | "Serviços pet" no lugar de "Minhas clínicas" (a casa com Saúde e Hospedagem), "Quem vai" em cartões com o porte que falta, perguntas (B2) e termos (B3) da casa no pedido, Pedir horário com dias e horários organizados | PJ-L3AOZG, Em teste |
| `4ec69dfb` | A3, app do parceiro | Diário com prévia das fotos e vídeo (B4), boletim com miniaturas, pedido no esqueleto, perguntas e termos (B2/B3), comprovante do responsável (B1), detalhe da reserva na ordem do balcão, pagamento com o sinal explicado, check-out | PJ-QUQWBH, Em teste |
| `a2e5a0fb` | Acabamento do diário | Alto-falante riscado em "Tirar o som" e câmera de vídeo em "Gravar" (os ícones provisórios saíram) | — |
| `73854d03` | Acabamento de Serviços pet | Na casa só de hotel, o resumo dos documentos também diz "a casa" | — |
| `cdb57a8a` | A5, app do parceiro | Hóspedes em cartões (o que pede atenção com ícone), tarefas atrasadas pelo nome com tela própria, "Feito" com reação clara em todas as ações do dia, esqueletos, ficha da entrada e check-in com as autorizações em Sim e Não, vazios da estadia; leva o bloco das respostas da A3 na estadia | PJ-ADQ5GE, Em teste |
| `2715a829` | A4, app do parceiro | Reservas por dia com o desenho do portal, mapa com o filtro no alto e "Reservar aqui", um toque = um dia, serviços em linhas, tipos da espera em botões, recusa da API em um aviso com o motivo | PJ-ADQ5GE, Em teste |
| `b7a9bc2f` | Acabamento do detalhe da reserva | A pendência de documento sem o nome do animal mostra só a exigência (nunca "Vermífugo de") | — |
| `e0de4548` | A5, início do hotel | O hóspede com tarefas atrasadas diz quais e o toque abre a tela das atrasadas dele | PJ-ADQ5GE, Em teste |
| `7538a765` | Acabamento dos dados simulados | A reserva com hóspede novo dos "Dados simulados no hotel" guarda quem pode buscar e a observação no aparelho (antes dava erro ao salvar) | — |
| `9ebdf9c2` | A6, app do parceiro | A casa: estado novo junto com o fim do carregando, menu de ações com a confirmação dentro, aviso em toda ação, tipo do serviço em cartões e "Outro serviço (com nome)" quando a API trouxer o nome (B7), questionário do pedido (B2) e termos da casa (B3) com prévia, entrada que acende quando a API chegar | PJ-ADQ5GE, Em teste |
| `b8afd4ca` | Acabamento do árabe | O "R$" não vira mais "$R" nas reservas, no pagamento, no check-out e na ficha da entrada do parceiro | — |
| `e69e5966` | Acabamento do inglês | "Authorization" com a grafia americana no `en` (pagamento da estadia e forma de pagamento da reserva) | — |

As três frentes do app do parceiro (A4, A5 e A6) estão na mesma subtarefa do Nevo, PJ-ADQ5GE.

Conferido só no navegador com a API simulada: a API de dev estava fora do ar desde a madrugada de 11/12. O app não tem `docs/CHANGELOG.md` nesta máquina (a pasta `docs/` do app fica fora do git); as entradas ficam em `CHANGELOG-app.md`, ao lado deste plano.
