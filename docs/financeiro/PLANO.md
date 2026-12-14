# Financeiro da clínica pela API (dezembro de 2026)

Os cards de dezembro do Nevo (quadro `cmmpbhi66001o19l6mpicyodq`) do financeiro no nome do Luís:
55 do portal (Clínica) e 4 do app. Os 3 do hotel ficam de fora enquanto o hotel está pausado. Cada
card aponta um dos 7 guias de front anexados no Nevo (núcleo, integrações, contas a pagar, Pix e
recibo, repasse e conciliação, NFS-e, app). Feitos um por um, na ordem das dependências que o
Nicolas deixou no comentário de cada card, cada um testado contra a API de dev antes do próximo.

Conta de teste dos cards: `portal-demo@petjourney.test` (DONO da Clínica e Hotel Demo). Para a
visão da recepção, o membro `qa-vacina-enfermagem@petjourney.test` ganha o papel RECEPÇÃO só
durante o teste (e perde no fim). O hotel da conta demo está desligado (só consulta).

## Onde mora cada coisa (espaço Financeiro)

Desde 14/12/2026 o dinheiro tem espaço próprio no menu, o **Financeiro**, depois dos módulos e antes
do Portal: ele é da casa que tem Clínica, Hotel ou os dois, e na Gestão da Clínica fazia a casa só
de Hotel ver uma Clínica que ela não tem (lacuna D3 de `docs/integracao-portal-parceiro/dezembro`).

| Destino | Seção | Quem vê | Abas |
|---|---|---|---|
| **Caixa** | Dia a dia | `caixa.operar` (recepção, financeiro, gestão, dono) | Contas, Meu caixa, A receber, Preços |
| **Financeiro** | Gestão | `financeiro.ler` (financeiro e dono) | Resumo, A pagar, Recorrentes, Caixa e banco, Relatórios (Resultado, Fluxo de caixa, Atraso e Sem cobrar; Arquivos para o contador) |
| **Repasses** | Gestão | `financeiro.ler`; "Meu repasse" com `repasse.proprio` | Fechamentos, Regras, Meu repasse |
| **Recebíveis** | Gestão | `financeiro.ler` | Agenda e Conciliação (dar baixa, desfazer e ler o extrato OFX ou CSV com `financeiro.gerir`) |
| **Notas fiscais** | Gestão | `fiscal.emitir` | Notas, Configuração fiscal |

A configuração do financeiro (contas da clínica, maquininhas, convênios, chaves Pix, plano de contas,
fechamento do mês) mora numa tela própria, aberta pelo botão "Configurar" do Caixa e do Financeiro.
Com algo fechado, o aviso "Fechado até…" fica no alto das abas do Financeiro e leva ao fechamento.

Rotas: o balcão em `/clinica/caixa/*` (a conta em `/clinica/caixa/conta/:id`), a gestão em
`/clinica/financeiro/*`. O protótipo de 18/11 (`src/features/financeiro`, dados ilustrativos)
continua só fora da produção e sai aos poucos, conforme a parte real de cada tela entra.

Código: serviços em `src/service/parceiro/financeiro-*.ts`, telas em `src/components/financeiro/`,
textos em `financeiro.*` nos 6 idiomas.

## Andamento

| # | Card | O quê | Estado |
|---|---|---|---|
| 1 | PJ-XDDWZM | Tabela de preços (criar, editar, desativar) | Feito, em teste |
| 2 | PJ-4ZN63A | Contas da clínica (gaveta, cofre, bancos) em Financeiro › Caixa e banco | Feito, em teste |
| 3 | PJ-MZFI6G | Maquininhas e taxas na Configuração do financeiro | Feito, em teste |
| 4 | PJ-2ZCBI8 | Caixa › Meu caixa: abrir e fechar com contagem cega | Feito, em teste |
| 5 | PJ-R0S6GP | Caixa › Contas: abrir a conta, lançar, mudar quantidade e tirar itens | Feito, em teste |
| 6 | PJ-EI7W7R | Receber na conta: dinheiro com troco, cartão, Pix, misto, sem cobrar duas vezes | Feito, em teste |
| 7 | PJ-61OAB0 | Fechar a conta e parcelar o saldo no crediário | Feito, em teste |
| 8 | PJ-5WR5ZA | Desconto na conta com teto (10%) e pedido ao financeiro | Feito, em teste |
| 9 | PJ-0FJ03J | Retirar da gaveta (sangria) e reforçar a gaveta (suprimento) no Meu caixa | Feito, em teste |
| 10 | PJ-EZCHJX | Chaves Pix da clínica na Configuração do financeiro (só o dono cadastra e troca a padrão) | Feito, em teste |
| 11 | PJ-HLUNUW | Caixa › Preços do atendimento: cada tipo de atendimento e cada vacina ligado a um item da tabela | Feito, em teste |
| 12 | PJ-BGISGY | Botão "Conta" no atendimento: a conta que nasceu sozinha, com pendências, fila e "Ir para o caixa" | Feito, em teste |
| 13 | PJ-6KH4AI | Financeiro › Sessões de caixa: os caixas de todas as pessoas, com filtro e diferença | Feito, em teste |
| 14 | PJ-9NOGHV | Conferir o fechamento do caixa: a sessão por dentro (livro) e o "Conferir" com observação | Feito, em teste |
| 15 | PJ-MGEYFI | Estornar um pagamento da conta: riscado como estornado, com motivo, só financeiro.gerir | Feito, em teste |
| 16 | PJ-U19V0Y | Cancelar a conta do cliente, com motivo (aberta: caixa; fechada: financeiro.gerir) | Feito, em teste |
| 17 | PJ-QSSABI | Caixa › A receber: parcelas do crediário com atraso e encargos, baixa (recepção pelo cliente) e prorrogação | Feito, em teste |
| 18 | PJ-316WWE | Crédito do cliente (haver) com movimentos e adiantamento, na ficha financeira (A receber com o cliente) | Feito, em teste |
| 19 | PJ-7Z2UJE | Financeiro › Resumo do dia: receita, recebido por forma, movimento e o que pede atenção agora | Feito, em teste |
| 20 | PJ-SZUKG4 | Recibo em PDF da conta e de cada pagamento, baixado com o token | Feito, em teste |
| 21 | PJ-BOQJ7I | Mandar o recibo: link seguro com prazo, copiar e WhatsApp para o celular do cadastro | Feito, em teste |
| 22 | PJ-PHFQ98 | Cobrar por Pix na conta e na parcela: QR, copia e cola, validade e aviso no app | Feito, em teste |
| 23 | PJ-M7ZAML | Confirmar que o Pix caiu (um pagamento só, recibos em seguida) e cancelar a cobrança | Feito, em teste |
| 24 | PJ-KHXYOS | Anexar o comprovante do Pix (print ou PDF, até 5 por cobrança) e abrir pelo link de 15 minutos | Feito, em teste |
| 25 | PJ-CNIY09 | Pix aguardando confirmação no Caixa e a aba Pix com a lista (situação, período, cursor) e o detalhe na gaveta | Feito, em teste |
| 26 | PJ-X9AUVP | A conta de cada atendimento na agenda do dia (selo no cartão e na gaveta), lida em lote no máximo a cada minuto | Feito, em teste |
| 27 | PJ-H2SV2Y | Plano de contas na Configuração do financeiro: categorias por grupo do DRE, subcategoria, cadeado do sistema e "Criar outra" no EM_USO | Feito, em teste |
| 28 | PJ-687N09 | Fornecedores: aba do Financeiro com busca, situação e cursor; cadastro com CPF/CNPJ (também com letras), duplicado, em uso | Feito, em teste |
| 29 | PJ-9RZ3XY | Contas a pagar: aba A pagar por parcela, lançar em passos (à vista, parcelado, boleto a boleto), aviso do dia útil, editar e cancelar | Feito, em teste |
| 30 | PJ-DBB4R0 | Pagar a parcela (conta de onde sai, dia, forma, encargos e o total antes) e estornar com motivo | Feito, em teste |
| 31 | PJ-KVI0J5 | Boleto e nota na conta a pagar: anexar (PDF, JPG, PNG), abrir pelo link curto, remover, e o clipe na lista | Feito, em teste |
| 32 | PJ-Y3MAIU | Caixa e banco: saldos até o dia com o total, extrato com o saldo corrido, "Estornar" só no ajuste daqui e o atalho do saldo inicial | Feito, em teste |
| 33 | PJ-ENQI1Z | Repasses › Regras: por profissional, padrão, por categoria, por item, as futuras e as encerradas; "Mudar" substitui a partir de um dia; JA_VIGENTE e período conferido explicados | Feito, em teste |
| 34 | PJ-1C88SD | Convênios na Configuração do financeiro: lista com prazo, glosa, CNPJ e contato; cadastro e edição na gaveta; a recepção vê só o nome no balcão | Feito, em teste |
| 35 | PJ-DHUX1V | Notas fiscais › Configuração: o que falta para emitir, dados fiscais em gaveta de 3 passos (município pelo IBGE), token do emissor (só o final), emissão automática | Feito, em teste |
| 36 | PJ-45LH65 | Nota fiscal na conta fechada: prévia (CPF mascarado, valores, avisos), CNPJ de empresa, emitir com Idempotency-Key e acompanhar (emitindo, fila, autorizada, rejeitada) | Feito, em teste |
| 37 | PJ-E856TT | Notas fiscais › Notas emitidas: lista por situação e período com cursor, detalhe na gaveta, PDF e XML pelo link, consulta pública, "Consultar agora" | Feito, em teste |
| 38 | PJ-KTUUW0 | Cancelar a nota na gaveta (justificativa e confirmação antes do pedido), recusa do emissor e fila; a conta com nota viva leva até ela | Feito, em teste |
| 39 | PJ-NPLVYP | Nota rejeitada: mensagem da prefeitura, "Abrir cadastro do cliente" (a gaveta do responsável por cima) e "Reenviar" a mesma nota, acompanhada até sair | Feito, em teste |
| 40 | PJ-GSJYRM | Faixa no topo de Notas emitidas (só financeiro.ler): rejeitadas em vermelho com o atalho para a lista filtrada, contingência em amarelo, autorizadas e ISS do mês | Feito, em teste |
| 41 | PJ-FNZJPP | "Exportar para o contador" (só financeiro.ler): mês no calendário, CSV baixado com o token; a API de dev responde 500 no CSV (registrado no card) | Feito, em teste |
| 42 | PJ-YYRYTI | Repasses › Fechamentos: resumo e "se fechar agora" por profissional, abrir (o primeiro com início), conferir as linhas (estorno em vermelho), fechar só depois do período, pagar (conta padrão ou dinheiro) e cancelar o mais recente | Feito, em teste |
| 43 | PJ-OO96QR | Repasses › Meu repasse (repasse.proprio): resumo em conferência, conferido, último pago e pago no ano; linhas por fechamento (estorno marcado), período de 30 dias a 12 meses com "carregar mais"; login sem ficha vê o aviso | Feito, em teste |
| 44 | PJ-6SCBRN | Recebíveis › Agenda (destino novo): período e origem no alto, vencidas sem conciliação em destaque, totais, dia a dia e quadro por maquininha e convênio; parcelas do dia na gaveta com NSU, autorização, bandeira e a conta. O contrato ainda tipa a parcela como a do crediário (tipo local, anotado no card) | Feito, em teste |
| 45 | PJ-B5LI85 | Recebíveis › Conciliação: lotes a conciliar (vencidos, de hoje e próximos) e conciliadas; a gaveta dá baixa com o previsto da tela (pelo lote, pelas parcelas ou em blocos de 50), confirma a diferença acima de R$ 1,00, relê o lote que mudou; o desfazer pede motivo e vai de 25 em 25 | Feito, em teste |
| 46 | PJ-0Y53MY | Recebíveis › Conciliação › Pelo extrato: o arquivo OFX ou CSV com a sugestão de cada linha (lote ou parcela, exata ou com diferença); "Liquidar" só no clique, com os `parcelaIds`, o previsto e o valor e o dia da linha; diferença acima de R$ 1,00 pergunta na linha; mais de 50 parcelas abre a gaveta do lote já preenchida | Feito, em teste |
| 47 | PJ-2PH1SL | Financeiro › Recorrentes (aba nova): aluguel, internet e contador cadastrados uma vez; a gaveta mostra o que nasce ao criar (o mês corrente e o seguinte, o mês curto no último dia, o aviso de fim de semana) e, na edição, que vale só para os meses não gerados (manda só o que mudou); o detalhe lista as contas geradas e, ao encerrar, oferece cancelar uma a uma as que seguem em aberto | Feito, em teste |
| 48 | PJ-3BCTOP | Caixa e banco › Ajustar saldo: cada banco e o cofre (nunca a gaveta) abrem o mesmo formulário do saldo inicial, que também lança a diferença do extrato (entrou ou saiu, descrição, categoria opcional; sem categoria fica fora do DRE) e mostra como fica o saldo de hoje; cofre sem saldo diz quanto tem; o estorno com motivo segue no extrato | Feito, em teste |
| 49 | PJ-C6OJS3 | Caixa e banco › Transferir: do cofre padrão para o banco padrão por padrão, De e Para sem a gaveta e sem repetir a conta, prévia das duas pernas, descrição sugerida; cofre sem saldo diz quanto tem; no extrato, "Estornar" na perna da transferência feita aqui desfaz as duas (a perna da sangria e do suprimento, forma Dinheiro, não) | Feito, em teste |
| 50 | PJ-8P3WFE | Configuração › Fechamento: fechar até um dia (só até ontem, só para frente, abre no fim do mês passado), reabrir até um dia antes ou tudo com motivo, histórico com quem, quando e o motivo; o aviso fixo "Fechado até…" no alto das abas do Financeiro; FUTURO, PARA_TRAS e NAO_VOLTA no dia | Feito, em teste |
| 51 | PJ-FYDX01 | Financeiro › Relatórios (aba nova): o resultado pela competência mês a mês (receita bruta, descontos, impostos, receita líquida, custos, margem, despesas variáveis e fixas, resultado; "Fora do resultado" em cinza, à parte), atalhos 3/6/12 meses e este ano, outro período em gaveta com calendário de meses (LONGO_DEMAIS acima de 24), mês em andamento marcado, subcategoria embaixo da pai, linhas sem categoria traduzidas, ajuda do custo e do ISS | Feito, em teste |
| 52 | PJ-WYK9CU | Relatórios › Fluxo de caixa (`?ver=fluxo`, escolha do relatório no alto): 30 dias por dia, 3 meses por semana, 12 meses por mês ou outro período em gaveta (forma de ver e teto de cada uma: 92 dias, 371 dias, 24 meses), todas as contas ou uma; saldo projetado no fim em destaque com "Falta dinheiro" na primeira faixa negativa, atrasado à parte, "Previsão até", "Nada vencendo no período.", gráfico em SVG (saldo; entradas e saídas, realizado e previsto) lido pelas setas, tabela faixa a faixa e ajuda | Feito, em teste |
| 53 | PJ-SKSSL9 | Relatórios › Atraso (`?ver=atraso`): a posição de hoje, uma caixa para o a receber e outra para o a pagar; o vencido em destaque com o selo das parcelas vencidas e o a vencer ao lado; as cinco faixas (a vencer, até 30, 31 a 60, 61 a 90, mais de 90 dias) com parcelas, valor e barra, e o total em aberto; "Ver por tipo" no a receber (crediário, cartão, convênio); cada caixa leva à lista dela e o quadro se lê de novo na volta; ajuda | Feito, em teste |
| 54 | PJ-7TTKDY | Relatórios › "Arquivos para o contador" (gaveta): período em meses (mês passado, este mês, este ano, outro com dois calendários de meses), livro de caixa (todas as contas ou uma), contas a pagar e DRE, cada um com o seu "Baixar"; fetch com o token e nome da API; "Gerando o arquivo…"; OCUPADA conta o tempo e tenta de novo sozinha até 2 vezes; queda da conexão sem arquivo pela metade; teto de 12 meses (366 dias) e 24 no DRE avisado na linha e explicado na recusa | Feito, em teste |
| 55 | PJ-YBXLGM | Aviso diário das contas a pagar vencendo (CONTAS_A_PAGAR_VENCENDO, quantidade e soma, sem fornecedor): ícone do recibo no sino e o toque leva ao A pagar em `?situacao=ABERTAS`, aplicado uma vez, com a busca e o período limpos e o parâmetro fora do endereço; conferido com o aviso real do cron. Na API de dev, quem desliga a categoria Parceiro ainda recebe no sino (PARCEIRO só cala o push; registrado no card) | Feito, em teste |
| 56 | PJ-XD55WI | Relatórios › Sem cobrar (`?ver=sem-cobrar`): abas Atendimentos, Reservas (só com o hotel), Itens tirados e Falhas; período padrão de 30 dias, teto de 92 avisado antes (as falhas sem período); paciente, dia, conta e selo (sem conta, conta aberta, cancelada), aviso do item sem preço, "Ver a conta" no caixa e "Abrir conta" na gaveta da conta do atendimento; "Fulano tirou a consulta da conta nº 1234 em 01/12 às 10:32."; falhas com o porquê, o código e as tentativas; 50 por página até o cursor vir nulo; vazio e ajuda | Feito, em teste |

### Os 4 do app (petjourney-app, develop, sem push)

Testados no app web (o app no navegador, worktree `petjourney-app-web`) com a API de dev; o
emulador, o push e a folha de compartilhar ficam "não conferido no aparelho" nos comentários.

| # | Card | O que entregou | Situação |
|---|---|---|---|
| 57 | PJ-DHXEQC | Menu › Contas na clínica (só para o dono com pet ligado a uma clínica) e a linha no perfil do pet: a lista com o que falta em destaque e o selo "Pagar com Pix"; a conta com itens (o resto em "Outros itens desta conta"), pagamentos (o estornado riscado), crediário (a vencida em vermelho); 403 vira "Conta não encontrada" e 429 "Muitas tentativas". Commits a0140f5d (contrato de 01/12), 20c39dbe e 205be7b0 | Feito, em teste |
| 58 | PJ-7E4J4M | "Pagar com Pix" na conta: valor (com juros e multa da parcela atrasada), QR, "Copiar código Pix" com a dica, recebedor, tipo e chave mascarada, validade; o Pix que vence com a tela aberta sai na hora; a conta relê quando o app volta do banco. Commit 9442b74c | Feito, em teste |
| 59 | PJ-P8YDHZ | "Recibo" no resumo da conta: o PDF no idioma do app, com o token, e o compartilhamento do celular (no navegador, baixa); 429, 403, sem rede e sessão vencida tratados. Commit 278f128f | Feito, em teste |
| 60 | PJ-KCC7ZL | O aviso COBRANCA_PIX_GERADA abre a conta pelo `dados.comandaId` (central e push); a troca da rota no `ROTA_POR_TIPO` da API ficou pedida no comentário do card. Commit c759d107 | Feito, em teste |

## Fila

> Vazia: os 59 cards (55 do portal e 4 do app) estão feitos e em teste. O dev não tem token da
> Focus NFe: a emissão real (autorizada, PDF, XML, cancelar) segue "não conferido com token real".

Dados de teste no dev (Clínica e Hotel Demo): itens "Consulta clínica" (CONS), "Vacina V10"
(VAC-V10), "Vacina antirrábica" (VAC-RAIVA), "Teste do caixa (QA)" (QA-CAIXA, R$ 50,00); banco "Itaú
PJ"; maquininha "Stone balcão" (débito 1,99% D+1, crédito à vista 3,19% D+30, parcelado 2 a 6 vezes
4,99% D+30); cliente anonimizado "QA Exclusão Financeiro 02/12" com a conta nº 6.
