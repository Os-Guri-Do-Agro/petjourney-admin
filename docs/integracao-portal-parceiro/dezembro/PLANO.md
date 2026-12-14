# Plano de dezembro: portal do parceiro e app (cards do Luís)

**Feito em:** 14/12/2026, depois de ler os 223 cards do quadro de dezembro do Nevo, os 51 guias
anexados e os comentários, e de conferir cada card com o código dos cinco repositórios e com a API
de dev.
**Onde está o material:** `cards-do-nevo.md` (descrição e comentários dos 114 cards abertos do Luís,
fora as Propostas de Evolução) e `guias/` (os 31 guias anexados a eles). O Nevo continua sendo a
fonte da verdade: antes de começar um card, reconfira se o guia dele foi reanexado.

## Onde estamos em 14/12

**O quadro:** 223 cards. 75 Concluídos, 10 Em teste, 2 Em andamento (os dois do Nicolas) e 136 A fazer.

**Pronto e no ar:** o financeiro de dezembro (os cards do portal e os do app, todos Concluídos) e o
hotel de dezembro. O portal está na 0.11.0 no `main` e no `develop` (11/12).

**Em teste, esperando o teste do Luís:**

| Card | O que | Onde está o código |
|---|---|---|
| PJ-QNR2EQ (+9 subtarefas) | Ajustes do hotel depois dos testes do guia | portal na 0.11.0; app no `develop` do GitHub; site no `develop` local (5 commits sem push) |
| PJ-GLXW9L | Portal: reserva do hotel com hóspede novo na gaveta | `767d09c` e `b3b8060`, no `origin/develop` do portal, ainda sem versão nova |
| PJ-09UJ1A (mãe do E7) | Hotel nos fronts: portal Concluído; PJ-57E3MH, PJ-N8E9AS e PJ-BFYEFS do app Em teste | app `b2a17fc9`, `6a463e71`, `0724da7c`, no `develop` do GitHub |
| PJ-34THTG (Propostas F03) | Ligar o Financeiro à API | feito pelos cards do financeiro; no ar na 0.11.0 |
| PJ-YQHCUB | App: carteira por foto sem o aviso de recurso desligado | nada a tirar: o app ainda não tem a carteira por foto (é o PJ-X6LF9O) |

**Sem push:** site com 5 commits (captcha próprio de 04/12 e o pedido de hotel de 11/12) e CMS com
1 (`03e775f`, Clínica e Hotel sem o "Ligar"). Portal e app estão iguais ao GitHub.

**A API:** todas as rotas dos guias do Luís já respondem na API de dev (401 sem login, e não 404).
A exceção é o convite por link do guia do E10 (`POST /parceiro/portal/equipe/convites-por-link` e
`POST /parceiro/portal/convites/aceitar-link`), que ainda dá 404. Os cards do hotel que esperam o
Nicolas (B1 a B5: comprovante, questionário, termos, vídeo, ocorrência) também têm rotas que ainda
dão 404; são os PJ-P5M2X6, PJ-ATB8EB, PJ-7TH43K, PJ-2440VK e PJ-OP41EI, e nenhum card do Luís
desta fila depende deles.

**O que falta:** dos cards abertos do Luís, nenhum começou. São 104 na fila abaixo: 62 do portal,
25 do app, 2 de app e portal juntos, 2 do site e 13 do CMS. Os dois criados em 11/12 (PJ-6DS2ID e
PJ-O5ZOSN) não têm guia.

## A fila, em quatro ondas

Foco no portal do parceiro e no app. As datas das ondas são as que estão no Nevo desde 14/12:

- **Onda 1 (até 16/12):** o urgente (hóspede novo no app), o auto-cadastro (o Nicolas pediu para
  15/12) e os pequenos de 01/12 que tinham vencido em 04/12 e 11/12. São quase todos uma troca de
  constante ou um código de erro novo.
- **Onda 2 (até 18/12):** os prazos que o Nicolas deu para menu personalizável, onboarding, um
  pedido por tela, preparo e acompanhamento. A LGPD da clínica e a promoção a DONO, que tinham
  vencido, entram aqui.
- **Onda 3 (até 22/12):** o clínico novo do E10, no prazo do Nicolas e na ordem dos "Antes deste,
  faça" dele.
- **Onda 4 (até 30/12):** o que é maior e menos urgente para o uso de hoje. Ajuda e suporte,
  importação do histórico e modelos de prontuário, e o CMS.

A coluna "Antes dele" traz os "Antes deste, faça" dos comentários do Nicolas. Há quatro casos meus,
todos de um card do app que mostra o que uma tela do portal libera: PJ-6Z2SJQ depois do PJ-9SZOMI,
PJ-WMXH54 depois do PJ-BHCK89, PJ-D1OEH6 depois do PJ-8CW620, e o PJ-JX6DQV também depois do
PJ-P5V8I0.

### Onda 1, até 16/12: o urgente, o auto-cadastro e os pequenos que venceram

**Hotel (urgente)**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-GGY682 | App | hotel cadastra o hóspede novo dentro da reserva | - | 16/12 |

**Auto-cadastro do parceiro (prazo 15/12 mantido)**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-6FVTKW | Site | página dos termos do parceiro | - | 15/12 |
| PJ-CDAZ5T | Portal | aviso dos termos e da verificação para aparecer ao público | PJ-6FVTKW | 15/12 |
| PJ-E4VD9U | App | cadastro do estabelecimento vai direto ao portal, sem aprovação | PJ-6FVTKW | 15/12 |
| PJ-UJ1VZ9 | Site | cadastro do parceiro chama a API direto, sem o proxy | - | 15/12 |
| PJ-FJAKM1 | CMS | aprovar afiliado mostra o que falta (identidade e CNPJ) | - | 15/12 |
| PJ-9GVQI3 | CMS | revisão dos parceiros que entraram sozinhos | - | 15/12 |

**A entrada do profissional (sem guia)**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-6DS2ID | App e portal | trocar o termo "parceiro" por "profissional" | - | 16/12 |
| PJ-O5ZOSN | App e portal | Colocar dentro do app parceiro um botão visivel e tambem aparecer um card, mostrando e redirecionando o profissional para o portal desktop | - | 16/12 |

**Fotos de até 30 MB**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-TXWDWH | Portal | verificação de identidade aceita foto de até 30 MB | - | 16/12 |
| PJ-SFSS3M | Portal | verificação de identidade mostra o erro de imagem grande no campo certo | - | 16/12 |
| PJ-ICI674 | Portal | foto do paciente aceita até 30 MB | - | 16/12 |
| PJ-EOUNUT | Portal | foto do boletim da internação aceita até 30 MB | - | 16/12 |
| PJ-SD6WYZ | Portal | foto do animal da ONG aceita até 30 MB | - | 16/12 |
| PJ-V8KZN0 | Portal | laudo do atendimento aceita foto de até 30 MB | - | 16/12 |
| PJ-0KQGJK | Portal | imagem grande demais mostra a mensagem no campo | - | 16/12 |
| PJ-M0F1XC | App | diário aceita foto de celular de até 30 MB | - | 16/12 |
| PJ-L7778S | App | pré-consulta aceita foto de celular de até 30 MB | - | 16/12 |
| PJ-HR09Q3 | App | verificação de identidade mostra o erro de imagem grande no campo certo | - | 16/12 |
| PJ-A07TFZ | App | foto grande demais mostra a mensagem certa | - | 16/12 |

**PDF anulado continua abrindo**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-V7KGUO | Portal | ver o PDF do documento anulado | - | 16/12 |
| PJ-PB2UB4 | Portal | ver o PDF da receita cancelada | PJ-V7KGUO | 16/12 |

**Sem flags no app**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-A8MMMT | App | permitir que a clínica receba o cadastro do pet | - | 16/12 |
| PJ-BR2NXZ | App | espécie Outro sempre aceita no cadastro do pet | - | 16/12 |
| PJ-OBOVV5 | App | resumo dos documentos sem o aviso de recurso desligado | - | 16/12 |

**Conta excluída**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-SBMZXW | App | reativar conta desativada pelo suporte mostra o contato | - | 16/12 |


### Onda 2, até 18/12: entrada sob medida (E10), um pedido por tela, preparo e LGPD

**Menu personalizável**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-1DOHZZ | Portal | menu lateral vem da API e cada pessoa personaliza o seu | - | 18/12 |
| PJ-00PEYS | Portal | dono define o menu padrão do estabelecimento | PJ-1DOHZZ | 18/12 |
| PJ-T0KVES | App | atalhos do parceiro vêm da API e seguem o menu da pessoa | PJ-1DOHZZ | 18/12 |

**Onboarding do dono**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-JIZWGB | Portal | assistente de configuração no primeiro acesso do dono | - | 18/12 |
| PJ-YI5IA3 | Portal | menu e painel seguem as áreas escolhidas, sem esconder dado | PJ-JIZWGB | 18/12 |
| PJ-7ARC8U | Portal | reabrir configuração, gestor e áreas indisponíveis | PJ-JIZWGB | 18/12 |

**Um pedido por tela (BFF)**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-LJEOMH | Portal | painel do hotel abre com dois pedidos (telas/painel) | - | 18/12 |
| PJ-M22BEZ | Portal | ficha do paciente abre com um pedido só (telas/ficha) | - | 18/12 |
| PJ-WJZDAI | Portal | agenda do dia abre com um pedido só (telas/agenda) | - | 18/12 |
| PJ-ME2D4S | Portal | Início e Meu dia abrem com um pedido só | - | 18/12 |
| PJ-86TBLX | App | carteirinha abre com um pedido só e sem esperar o QR | - | 18/12 |
| PJ-7PPUIN | App | aba Saúde do pet abre com um pedido só (telas/prontuario) | - | 18/12 |
| PJ-50SZTY | App | home abre com um pedido só (sino, clínicas e receitas) | - | 18/12 |
| PJ-97N6MG | App | lembretes concluídos de todos os pets num pedido só | - | 18/12 |
| PJ-QS4YLB | App | nome do pet com no máximo 80 caracteres | - | 18/12 |
| PJ-8QXHA7 | App | tratamento fixo respeita o teto de texto e mostra o limite de escritas | - | 18/12 |

**Preparo e acompanhamento**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-4ROLYN | Portal | preparo de cada tipo de atendimento e política do acompanhamento | - | 18/12 |
| PJ-B4CCBO | App | preparo no agendamento e no agendamento online | PJ-4ROLYN | 18/12 |
| PJ-IMJ9EF | App | pergunta ao dono sobre como o pet está depois do atendimento | - | 18/12 |
| PJ-WRVOH6 | Portal | acompanhamentos com piora, lista e contato registrado | PJ-IMJ9EF | 18/12 |

**LGPD da clínica**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-KLSP99 | Portal | tabela de consentimentos com filtro e CSV | - | 18/12 |
| PJ-43IFYL | Portal | registrar o pedido de dados do titular | - | 18/12 |
| PJ-74IC3K | Portal | gerar, baixar e entregar o pacote do titular | PJ-43IFYL | 18/12 |
| PJ-553BQ3 | Portal | aviso de prazo e contador dos pedidos do titular | PJ-43IFYL | 18/12 |

**Equipe, fotos e links de 15 minutos**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-67NL9J | Portal | promover a DONO vira convite que a pessoa aceita | - | 18/12 |
| PJ-AQ3HHT | Portal | foto do diário do app que não abre mostra o aviso certo | - | 18/12 |
| PJ-WCNJ09 | Portal | foto do paciente na lista renova depois de 15 minutos | - | 18/12 |
| PJ-LD7D6F | App | anexo da consulta pede o link de novo depois de 15 minutos | - | 18/12 |


### Onda 3, até 22/12: o clínico novo do E10, na ordem do Nicolas

**Triagem**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-D9JIC4 | Portal | queixa e sinal de atenção na chegada à sala de espera | - | 22/12 |
| PJ-3KJADS | Portal | cor de prioridade e fila da sala de espera ordenada pelo servidor | PJ-D9JIC4 | 22/12 |
| PJ-0S45CJ | Portal | emergência avulsa em um clique, com aviso imediato à equipe | PJ-D9JIC4 | 22/12 |

**Exames com resultado estruturado**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-P5V8I0 | Portal | pedir exames e digitar o resultado no atendimento | - | 22/12 |
| PJ-9SZOMI | Portal | finalizar, retificar, contato e liberar o resultado | PJ-P5V8I0 | 22/12 |
| PJ-SIA2RA | Portal | histórico e gráfico dos exames do paciente | PJ-9SZOMI | 22/12 |
| PJ-6Z2SJQ | App | exames do pet com setas, gráfico e laudo | PJ-9SZOMI | 22/12 |

**Kits de prescrição**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-4F5HPF | Portal | biblioteca de kits de prescrição da clínica e pessoais | - | 22/12 |
| PJ-73729J | Portal | aplicar kit no atendimento com a prévia da dose do paciente | PJ-4F5HPF | 22/12 |

**Orçamento aprovado no app**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-4DSDCA | Portal | montar e enviar o orçamento do tratamento por itens e fases | - | 22/12 |
| PJ-XJH0GE | App | responsável aprova tudo, parte ou recusa o orçamento com a senha | PJ-4DSDCA | 22/12 |
| PJ-6S5B1U | Portal | resposta do orçamento, conta aberta e cobrança em dobro | PJ-XJH0GE | 22/12 |

**Plano de acompanhamento crônico**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-VQD00P | Portal | modelos de plano de acompanhamento da clínica e pessoais | - | 22/12 |
| PJ-7I6JYD | Portal | criar, ativar e acompanhar o plano crônico do paciente | PJ-VQD00P | 22/12 |
| PJ-BHCK89 | Portal | liberar o plano ao responsável e o aviso de passo vencido | PJ-7I6JYD | 22/12 |
| PJ-JX6DQV | Portal | retorno e exame do plano ligados à agenda e ao pedido de exame | PJ-7I6JYD, PJ-P5V8I0 | 22/12 |
| PJ-WMXH54 | App | próximos passos do acompanhamento do pet | PJ-BHCK89 | 22/12 |

**Cirurgia e anestesia**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-NHSIRS | Portal | ficha cirúrgica com fases e checklist antes de começar | - | 22/12 |
| PJ-T5R6YP | Portal | ficha anestésica, fármacos, monitoração e intercorrências | PJ-NHSIRS | 22/12 |
| PJ-8CW620 | Portal | alta da cirurgia, liberação ao responsável e finalizar com a ficha | PJ-T5R6YP | 22/12 |
| PJ-D1OEH6 | App | cirurgia do pet com recuperação, alta e cuidados | PJ-8CW620 | 22/12 |


### Onda 4, até 30/12: ajuda e suporte, importação, modelos de prontuário e o CMS

**Ajuda, tour e suporte**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-QZF82Y | Portal | botão de ajuda com os artigos de cada tela | - | 30/12 |
| PJ-4QWZV3 | Portal | ler o artigo de ajuda e votar se ajudou | PJ-QZF82Y | 30/12 |
| PJ-1R0O6T | Portal | tour do primeiro acesso por papel | PJ-QZF82Y | 30/12 |
| PJ-B9Z9TK | Portal | abrir um chamado de suporte com anexo | - | 30/12 |
| PJ-8ZNMEC | Portal | conversa do chamado (responder, resolver e reabrir) | PJ-B9Z9TK | 30/12 |
| PJ-N6I3HU | Portal | avisos de chamado respondido e resolvido no sino | PJ-8ZNMEC | 30/12 |
| PJ-M02HYG | App | avisos novos da equipe abrem a central de avisos | - | 30/12 |
| PJ-T3GXT8 | CMS | central de ajuda (lista e ordem dos artigos) | - | 30/12 |
| PJ-3Q094C | CMS | editor do artigo de ajuda com prévia, idiomas e imagens | - | 30/12 |
| PJ-QQDSL7 | CMS | fila de chamados do suporte | - | 30/12 |
| PJ-5LY4WS | CMS | atender um chamado (responder, nota interna e status) | PJ-QQDSL7 | 30/12 |
| PJ-K2QMHT | CMS | quem viu cada tour | - | 30/12 |

**Importação do histórico clínico**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-ZDR723 | Portal | importar o histórico (planilhas e ligar colunas) | - | 30/12 |
| PJ-M33OWJ | Portal | escolher a vacina certa para os nomes não reconhecidos | PJ-ZDR723 | 30/12 |
| PJ-HV6LIA | Portal | prévia e confirmação da importação do histórico | PJ-ZDR723 | 30/12 |
| PJ-XJJ4D4 | Portal | enviar o zip dos anexos do histórico | PJ-ZDR723 | 30/12 |
| PJ-6O2UMB | Portal | ver o histórico importado no prontuário | PJ-HV6LIA | 30/12 |
| PJ-856FB6 | Portal | acompanhar, pausar e desfazer a importação do histórico | PJ-HV6LIA | 30/12 |

**Modelos de prontuário**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-3W5DE8 | Portal | modelos de anamnese, exame e evolução da clínica | - | 30/12 |
| PJ-IK2J56 | Portal | aplicar um modelo no atendimento | PJ-3W5DE8 | 30/12 |
| PJ-22G29Q | Portal | responder os campos do modelo e travar a finalização | PJ-IK2J56 | 30/12 |
| PJ-XE1763 | Portal | nota de evolução no atendimento | PJ-IK2J56 | 30/12 |
| PJ-R83N8I | Portal | modelos pessoais do veterinário | PJ-3W5DE8 | 30/12 |

**CMS: sem flags e conta excluída**

| Card | Onde | O que | Antes dele | Prazo |
|---|---|---|---|---|
| PJ-STJN40 | CMS | aprovação do parceiro mostra o que falta | - | 30/12 |
| PJ-G8XBDH | CMS | criar parceiro manda para a fila de aprovação | - | 30/12 |
| PJ-EOXB1N | CMS | tirar a tela de configuração em tabela | - | 30/12 |
| PJ-DPMOMY | CMS | tela de ritmo do outreach sem o aviso de envio desligado | - | 30/12 |
| PJ-7G98ZF | CMS | aviso antes de excluir a única dona de uma clínica | - | 30/12 |
| PJ-V73NU2 | CMS | conta excluída não se reativa nem se agenda de novo | - | 30/12 |


## Fora da fila agora

- **Sem guia e sem data apertada:** PJ-M5SATT (GA4 na landing, 15/12, site), PJ-VZEBKP e PJ-D8VQ5I
  (30/12), PJ-X6LF9O e PJ-T3YV4H (31/12), PJ-PP2NF3 (reunião de 01/10).
- **Propostas de Evolução (F01 a F11):** seguem com prazo 31/12. Quatro subtarefas ganharam um
  comentário ligando-as aos cards novos que já cobrem parte delas: PJ-DX6APW (ajuda e tour), PJ-7JK2J8
  (onboarding), PJ-F6WJNS (orçamento) e PJ-O9RHDU (convite por link, que espera a API).

## O que mudou no Nevo em 14/12

- **53 prazos.** Os vencidos e os que mudaram de onda foram para a data da onda: 20 para 16/12, 4
  para 18/12 e 29 para 30/12. Cada um ganhou um comentário com o prazo de antes, a onda e o que o
  código mostra hoje. O PJ-GGY682 foi adiantado de 18/12 para 16/12 por ser urgente.
- **3 status.** PJ-09UJ1A, PJ-34THTG e PJ-YQHCUB saíram de A fazer e foram para Em teste, cada um
  com um comentário.
- **Comentários de ligação:** 4 nas Propostas e 1 resumo da fila no E10 do Nicolas (PJ-WYQ2PU),
  pedindo que ele avise se alguma onda não servir para a API.
- O antes de cada card mudado (prazo e status) ficou guardado fora do repositório, para desfazer se
  for preciso.

## Como tocar cada card

1. `npm run contrato:gerar` antes de começar: o contrato do portal é de 02/12 e a API de dev já tem
   as rotas de 11/12.
2. Leia o card e o guia inteiros, e faça só o que eles documentam. O que faltar vai para um
   `lacunas.md` nesta pasta, não para o código.
3. Status segue o trabalho: Em andamento ao começar; Em teste, com comentário e a caixa Web, assim
   que estiver feito e conferido (mesmo sem push). Revisado e Concluído só depois do teste do Luís.
4. Um commit por card no `develop` de cada repositório. Push só quando o Luís pedir, com a versão
   nova (Regra 5 do CLAUDE.md).
5. Tela nova ou mudada: olhar antes e depois no navegador, nos dois temas, em 1440 e em 1024.
