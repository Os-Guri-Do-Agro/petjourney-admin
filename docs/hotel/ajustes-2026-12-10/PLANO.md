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

## Os itens do documento

P = portal (admin), AR = app do responsável, AP = app do parceiro, S = site (link).

| Item | Onde | O que pediu | O que fazer | API |
|---|---|---|---|---|
| 1.1 | P | O botão do serviço demora 1 a 2 s para trocar o texto depois do carregando; ver outras telas | O estado novo aparece com a resposta (sem esperar a releitura); o botão só sai do carregando com a tela já certa. Revisar o mesmo padrão nas outras ações do hotel | — |
| 1.1 | P | De onde vêm as opções do serviço? Dá para criar outros? | Responder: lista fixa da API. Serviço com nome próprio | B7 |
| 1.1 | P | Criar, editar e mudar o estado do serviço sem aviso | Aviso (toast) em toda ação da casa | — |
| 0.0 | AR | Clínica e hotel num fluxo "Serviços Pet"; na clínica, separar serviços médicos e hospedagem | "Minhas clínicas" vira "Serviços pet"; a casa abre com as seções "Saúde" e "Hospedagem" | — |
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

(preenchida conforme as frentes terminam)
