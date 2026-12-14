# Handoff do portal: contas a pagar, plano de contas, caixa e banco, DRE e fluxo

Spec: `docs/specs/2026/q4/q4-3/financeiro-da-clinica.md` (seção "Contas a pagar, DRE e fluxo de caixa"). Contrato: `contrato/openapi.json` (tag `parceiro-portal`). Todas as rotas abaixo começam com `/parceiro/portal/financeiro` e aceitam `?parceiroId=` quando a pessoa tem mais de um parceiro. Complementa o guia do núcleo (`financeiro-da-clinica.md`): a leitura do plano de contas (`GET /categorias`) e as contas financeiras (`GET/POST /contas`) continuam lá.

## Quem vê o quê

| Papel | O que vê | O que faz |
|---|---|---|
| FINANCEIRO, DONO (`financeiro.ler` + `financeiro.gerir`) | Tudo desta área | Tudo desta área |
| GESTOR, RECEPCAO | Nada desta área (403 `SEM_PERMISSAO`) | Nada |

- Leitura: `financeiro.ler`. Escrita: `financeiro.gerir`. Mesmo papel hoje (FINANCEIRO e DONO), mas a tela confere a permissão certa de cada botão pelo `/eu`.
- Módulo Clínica ou Hotel; não há ativação.

## Dinheiro e datas

- Valor sempre em **centavos** (inteiro). Datas `AAAA-MM-DD` no fuso da clínica; meses `AAAA-MM`.
- `competencia` = o mês em que a despesa conta no DRE. `vencimento` = quando pagar. `dia` do pagamento = quando o dinheiro saiu (entra no fluxo de caixa).

## Rotas

### Fornecedores

| Rota | Permissão | Para quê |
|---|---|---|
| `GET /fornecedores?busca&situacao=ATIVOS\|INATIVOS\|TODOS&cursor&limit` | ler | Lista por nome, busca por nome ou CPF/CNPJ (`proximoCursor`) |
| `GET /fornecedores/:id` | ler | Um fornecedor |
| `POST /fornecedores` | gerir | `{ nome, documento?, email?, telefone?, observacao?, categoriaPadraoId? }` |
| `PATCH /fornecedores/:id` | gerir | Só o que mudou; `null` limpa; `ativo:false` desativa |
| `DELETE /fornecedores/:id` | gerir | Só sem conta nem recorrência ligada (204) |

Exemplo:

```json
POST /fornecedores
{ "nome": "Distribuidora Vet Sul", "documento": "11.222.333/0001-81", "telefone": "(11) 3333-4444", "categoriaPadraoId": "cat..." }
-> 201 { "id": "...", "nome": "Distribuidora Vet Sul", "documento": "11222333000181", "tipoDocumento": "CNPJ", "telefone": "1133334444", "ativo": true, ... }
```

- CPF ou CNPJ é opcional; aceita pontuação e o CNPJ novo com letras (`12.ABC.345/01DE-35`). Volta só com dígitos (e letras maiúsculas).
- `categoriaPadraoId`: quando a pessoa escolhe esse fornecedor numa conta nova, pré-selecione essa categoria.

### Plano de contas (escrita)

A lista vem do `GET /categorias` do núcleo (com `ativa`, `grupo`, `paiId`, `chaveSistema`).

| Rota | Permissão | Para quê |
|---|---|---|
| `POST /categorias` | gerir | `{ nome, grupo, paiId?, ordem? }` |
| `PATCH /categorias/:id` | gerir | `{ nome?, grupo?, paiId?, ordem?, ativa? }` |

- Um nível de subcategoria: a pai é do mesmo grupo e não é subcategoria.
- Categoria com `chaveSistema` (as que o sistema usa: receitas, taxa de cartão, repasse, quebra de caixa, aluguel...): pode renomear; **não** troca de grupo nem desativa. Mostre o cadeado e esconda esses dois controles.
- Categoria já usada não troca de grupo (o DRE antigo mudaria): ofereça criar outra.
- Grupos: `RECEITA`, `CUSTO`, `DESPESA_FIXA`, `DESPESA_VARIAVEL`, `IMPOSTO`, `FORA_DO_RESULTADO` (aporte e retirada de sócio, empréstimo: não entram no resultado).

### Contas a pagar

| Rota | Permissão | Para quê |
|---|---|---|
| `GET /contas-a-pagar?situacao=ABERTAS\|VENCIDAS\|PAGAS\|CANCELADAS\|TODAS&de&ate&fornecedorId&categoriaId&busca&cursor&limit` | ler | A lista é de **parcelas** (uma linha por parcela), por vencimento, com a conta ao lado e `totais` do filtro |
| `GET /contas-a-pagar/:id` | ler | A conta com parcelas, pagamento de cada uma e anexos |
| `POST /contas-a-pagar` | gerir | Lançar (aceita `Idempotency-Key`) |
| `PATCH /contas-a-pagar/:id` | gerir | Descrição, fornecedor, documento, observação; categoria e competência só sem parcela paga |
| `PATCH /contas-a-pagar/:id/parcelas/:parcelaId` | gerir | Vencimento, linha digitável, Pix; valor só sem parcela paga |
| `POST /contas-a-pagar/:id/cancelar` | gerir | `{ motivo }` 3 a 300 |
| `POST /contas-a-pagar/:id/parcelas/:parcelaId/pagar` | gerir | Pagar a parcela |
| `POST /pagamentos/:id/estornar` | gerir | Estornar o pagamento (`id` = `parcela.pagamento.lancamentoId`), `{ motivo }` 10 a 300 |
| `POST /contas-a-pagar/:id/anexos` | gerir | Multipart, campo `file` (PDF, JPG, PNG; 10 MB; 5 por conta) |
| `GET /contas-a-pagar/:id/anexos/:anexoId/url` | ler | URL de 15 minutos para abrir ou baixar |
| `DELETE /contas-a-pagar/:id/anexos/:anexoId` | gerir | Remover (204) |

Lançar à vista ou parcelado:

```json
POST /contas-a-pagar
{
  "descricao": "Compra de material cirúrgico",
  "categoriaId": "cat...",
  "competencia": "2026-12-01",
  "valorTotalCentavos": 100000,
  "fornecedorId": "for...",
  "numeroDocumento": "NF 1234",
  "parcelamento": { "quantidade": 3, "primeiroVencimento": "2026-12-10" }
}
```

ou, com as datas e valores de cada parcela (ex.: boleto a boleto):

```json
"parcelas": [
  { "vencimento": "2026-12-10", "valorCentavos": 50000, "linhaDigitavel": "23793.38128 60000.000003 00000.000400 1 84340000010000" },
  { "vencimento": "2027-01-10", "valorCentavos": 50000, "pixCopiaECola": "000201..." }
]
```

- Mande **um** dos dois (`parcelas` ou `parcelamento`). Sem `valorCentavos` nas parcelas, o total é dividido e **o centavo que sobra vai na última** (100000 em 3 = 33333, 33333, 33334). Com valor, todas têm valor e a soma é o total.
- O mês curto: dia 31 vence no último dia do mês; o mês seguinte volta ao dia 31.
- A resposta é a conta inteira (`ContaAPagarDto`): `situacao` ABERTA, PARCIAL, PAGA ou CANCELADA; `pagoCentavos`, `emAbertoCentavos`; parcelas com `situacao` ABERTA, VENCIDA, PAGA ou CANCELADA, `diasDeAtraso`.
- **Fim de semana e feriado**: cada parcela traz `venceEmDiaUtil` e `proximoDiaUtil`. O vencimento **não muda sozinho**: mostre "vence no sábado; o banco costuma aceitar até segunda (14/12)".
- **Quantidade de parcelas não muda depois de lançada** (o banco congela). Para outro parcelamento: cancelar e lançar de novo.

Pagar:

```json
POST /contas-a-pagar/c.../parcelas/p.../pagar
{ "contaFinanceiraId": "banco...", "dia": "2026-11-30", "forma": "PIX", "jurosCentavos": 120, "multaCentavos": 200, "descontoCentavos": 0, "valorPagoCentavos": 33653 }
-> 200 ContaAPagarDto (a parcela vem com "pagamento": { "lancamentoId", "dia", "valorPagoCentavos", "jurosCentavos", ... })
```

- **Sem pagamento parcial**: o pagamento quita a parcela. O que sai do caixa é valor + juros + multa - desconto. Mostre esse total antes de confirmar; `valorPagoCentavos` é opcional e serve de conferência (se a conta da tela não bater, 400).
- `dia` padrão hoje; nunca no futuro; até um ano para trás; nunca no período fechado.
- **Da gaveta (conta CAIXA)**: só com o caixa da pessoa aberto, só hoje, e até o dinheiro que tem na gaveta. Do **cofre**: até o saldo dele. Banco pode ficar negativo.
- Estorno: a parcela volta a ABERTA; o inverso entra no livro **hoje** (o mês fechado não muda).

### Contas recorrentes

| Rota | Permissão | Para quê |
|---|---|---|
| `GET /recorrencias?situacao=ATIVAS\|ENCERRADAS\|TODAS&cursor&limit` | ler | Lista |
| `GET /recorrencias/:id` | ler | Com as 24 contas geradas mais recentes |
| `POST /recorrencias` | gerir | `{ descricao, categoriaId, fornecedorId?, valorCentavos, diaDoVencimento (1 a 31), inicio: "2026-12", fim?: "2027-11" }` (aceita `Idempotency-Key`) |
| `PATCH /recorrencias/:id` | gerir | Vale para os meses ainda não gerados |
| `POST /recorrencias/:id/encerrar` | gerir | Para de gerar; devolve `contasEmAberto` (deste mês em diante) para a tela oferecer cancelar cada uma |

- Ao criar, a conta deste mês e a do mês seguinte já aparecem. Depois, todo mês o sistema gera a do mês seguinte (a conta aparece um mês antes de vencer).
- A conta gerada é uma conta a pagar comum (`recorrenciaId` preenchido): paga, edita e cancela como qualquer outra.

### Caixa e banco (tesouraria)

| Rota | Permissão | Para quê |
|---|---|---|
| `GET /saldos?ate` | ler | Saldo de cada conta até o dia (padrão hoje) e o total. **É a rota da tela de saldos/tesouraria.** O número é o mesmo do `saldoCentavos` do `GET /financeiro/contas` (as duas leem a mesma fonte); aquela serve para escolher a conta (recepção vê a lista sem saldo) |
| `GET /extrato?contaId&de&ate&cursor&limit` | ler | O livro (todas as contas ou uma), com `saldoAposCentavos` em cada linha e `saldoAnteriorCentavos` |
| `POST /transferencias` | gerir | `{ origemId, destinoId, valorCentavos, dia?, descricao }` (ex.: depósito do cofre no banco) |
| `POST /transferencias/:id/estornar` | gerir | Desfaz as duas pernas (`id` de qualquer uma), `{ motivo }` |
| `POST /contas/:id/ajustes` | gerir | Saldo inicial ou diferença do extrato: `{ valorCentavos (+ entra, - sai), dia?, descricao, categoriaId? }` |
| `POST /ajustes/:id/estornar` | gerir | Desfaz um ajuste, `{ motivo }` |
| `GET /periodo-fechado` | ler | `fechadoAte`, `hoje` e o histórico (com o motivo das reaberturas) |
| `PUT /periodo-fechado` | gerir | `{ fechadoAte }`: fecha até o dia (inclusive), só para frente e só até ontem |
| `POST /periodo-fechado/reabrir` | gerir | `{ fechadoAte: "2026-09-30" \| null, motivo }` |

- **Saldo inicial**: ao começar a usar o sistema, a tela pede o saldo de cada banco e do cofre no dia e chama `POST /contas/:id/ajustes` (sem `categoriaId`: vai para "Saldo inicial", fora do DRE).
- A gaveta (CAIXA) não aparece em transferência nem ajuste: ela mexe pela sangria e pelo suprimento do caixa.
- **Período fechado**: depois que o contador fechou o mês, ninguém lança, paga, cancela nem muda a competência de nada até aquele dia. Mostre um aviso fixo "Fechado até 31/10" no topo do financeiro.

### Relatórios e arquivos

| Rota | Permissão | Para quê |
|---|---|---|
| `GET /relatorios/dre?de=2026-01&ate=2026-11` | ler | DRE mês a mês (até 24 meses) |
| `GET /relatorios/fluxo?de&ate&granularidade=DIA\|SEMANA\|MES&contaId?` | ler | Realizado + previsto + saldo projetado |
| `GET /relatorios/atraso` | ler | A receber e a pagar em faixas de atraso |
| `GET /exportar/livro.csv?de&ate&contaId?` | ler | CSV do livro de caixa |
| `GET /exportar/contas-a-pagar.csv?de&ate` | ler | CSV das parcelas a pagar (por vencimento) |
| `GET /exportar/dre.csv?de&ate` | ler | CSV do DRE |

DRE (resposta):

```json
{
  "meses": ["2026-10", "2026-11"],
  "linhas": [
    { "grupo": "RECEITA", "categoriaId": "...", "paiId": null, "nome": "Consultas e serviços", "chave": "RECEITA_SERVICOS", "porMes": { "2026-10": 1200000, "2026-11": 900000 }, "totalCentavos": 2100000 },
    { "grupo": "RECEITA", "categoriaId": null, "nome": null, "chave": "DESCONTOS_CONCEDIDOS", "porMes": { ... }, "totalCentavos": 35000 }
  ],
  "totaisPorMes": { "2026-10": { "receitaBrutaCentavos": ..., "descontosCentavos": ..., "impostosCentavos": ..., "receitaLiquidaCentavos": ..., "custosCentavos": ..., "margemBrutaCentavos": ..., "despesasVariaveisCentavos": ..., "despesasFixasCentavos": ..., "resultadoCentavos": ..., "foraDoResultadoCentavos": ... } },
  "totais": { ... },
  "mesParcial": "2026-11"
}
```

- Linha com `nome: null` é sintética; traduza pela `chave`: `DESCONTOS_CONCEDIDOS` "Descontos concedidos", `CUSTO_DOS_ITENS_VENDIDOS` "Custo dos itens vendidos", `JUROS_RECEBIDOS` "Juros e multas recebidos", `JUROS_E_MULTAS_PAGOS` "Juros e multas pagos (menos descontos)".
- Todo valor de linha vem no sinal do grupo (despesa positiva = gastou). Desenhe: Receita bruta, (-) Descontos, (-) Impostos, = Receita líquida, (-) Custos, = Margem bruta, (-) Despesas variáveis, (-) Despesas fixas, = Resultado; "Fora do resultado" à parte, em cinza.
- `mesParcial`: o mês corrente, ainda em andamento (marque a coluna).
- O que entra: receita das contas (comandas) fechadas na competência; taxa de cartão prevista no mês da venda; contas a pagar pela competência; repasse fechado no mês do fim do período; juros pagos no mês do pagamento.
- **Aviso para a tela de ajuda**: se a clínica preenche o custo na tabela de preços, a compra de estoque não deve ir como CUSTO nas contas a pagar (o custo apareceria duas vezes).
- **ISS**: no Lucro Presumido e no Real (quando o fiscal estiver ligado), o ISS do DRE vem das notas autorizadas, e a guia do ISS lançada como conta a pagar na categoria "Impostos sobre serviços" (ou subcategoria dela) não entra de novo no DRE (só no fluxo de caixa). No MEI e no Simples, o imposto do DRE é o das contas a pagar (o DAS). Explique isso na ajuda do DRE.

Fluxo:

- `faixas[]` com `inicio`, `fim`, `realizado` (o que passou pelo livro), `previsto` (o que vence em aberto de hoje em diante, mais as recorrências ainda não geradas) e `saldoProjetadoCentavos`.
- `aReceberVencidoCentavos` e `aPagarVencidoCentavos`: o que já venceu e segue em aberto (fora das faixas; mostre num quadro "Atrasado").
- Sem `contaId`: consolidado, sem as transferências entre contas. Com `contaId`: só o realizado daquela conta (o previsto ainda não tem conta).
- Limites: DIA até 92 dias, SEMANA até 371, MES até 24 meses.
- `previstoAte` (novo, 01/12): o último dia que o previsto cobre, até o fim do 24º mês depois do mês de hoje. Depois dele as faixas do futuro vêm sem previsto (zeros). `null` sem previsto (com `contaId`, ou o período todo no passado ou além do horizonte). Quando `previstoAte` for antes de `ate`, mostre "Previsão até DD/MM/AAAA" no gráfico.

Atraso: `aReceber.faixas` (e `porTipo`: CREDIARIO, CARTAO, CONVENIO) e `aPagar.faixas`, cada faixa com `quantidade` e `valorCentavos`: `A_VENCER`, `ATE_30`, `DE_31_A_60`, `DE_61_A_90`, `MAIS_DE_90`.

CSV: baixe como arquivo (`Content-Disposition: attachment`, nome tipo `livro-caixa_2026-10-01_2026-10-31.csv`). Separador `;`, vírgula decimal, toda célula entre aspas, abre direto no Excel. Até 366 dias (DRE: 24 meses), 50.000 linhas e 25 MB. Use `fetch` com o token e salve o blob (não abra a URL direto no navegador: a rota exige o `Authorization`).

- O arquivo vem **em fluxo** (chunked, sem `Content-Length`): não dá para mostrar porcentagem; mostre "Gerando o arquivo..." até o `blob()` terminar. Se a conexão cair no meio, o `fetch` falha (nunca chega um arquivo pela metade com cara de inteiro): mostre "Não deu para baixar; tente de novo".
- `503 FINANCEIRO_EXPORTACAO_OCUPADA`: dois arquivos já estão sendo gerados nesta cópia da API. Mostre a mensagem e tente de novo sozinho depois de `tenteDeNovoEmSegundos` (30), no máximo duas vezes.
- `422 FINANCEIRO_RELATORIO_GRANDE_DEMAIS`: `reason` `LINHAS` (`limite` de linhas) ou `BYTES` (`limiteBytes`): "Escolha um período menor".

## Erros e o que a tela faz

| Código | Status | Tela |
|---|---|---|
| `OWNERSHIP_FORBIDDEN` | 403 | Registro de outra clínica ou inexistente: volte para a lista |
| `SEM_PERMISSAO` | 403 | Esconda o botão |
| `FINANCEIRO_TAXA_EXCEDIDA` | 429 | "Muitas ações; tente em X s" (`tenteDeNovoEmSegundos`) |
| `FORNECEDOR_DOCUMENTO_INVALIDO` | 400 | Marque o campo CPF/CNPJ |
| `FORNECEDOR_DUPLICADO` | 409 | Ofereça abrir o existente (`fornecedorId`) |
| `FORNECEDOR_INATIVO` | 409 | Ofereça reativar ou escolher outro |
| `FORNECEDOR_EM_USO` | 409 | Ofereça "Desativar" |
| `CATEGORIA_DUPLICADA` | 409 | Marque o nome |
| `CATEGORIA_INVALIDA` | 409 | Pelo `reason`: `GRUPO_ERRADO` (categoria de receita numa conta a pagar), `INATIVA`, `NIVEL`, `OUTRO_GRUPO`, `EM_USO`, `SISTEMA`, `TEM_SUBCATEGORIAS` |
| `CONTA_A_PAGAR_PARCELAMENTO_INVALIDO` | 400 | Pelo `reason`: `SOMA_DIFERENTE`, `PARCELAS_DEMAIS` (máx. 120), `VENCIMENTOS_FORA_DE_ORDEM`, `FORMA`, `VALOR_POR_PARCELA` |
| `CONTA_A_PAGAR_NAO_EDITAVEL` | 409 | `COM_PAGAMENTO`: "Estorne o pagamento antes"; `TEVE_PAGAMENTO` (mudar o valor de uma parcela que já foi paga, mesmo estornada): "Esta parcela já teve pagamento; o valor não muda. Cancele a conta e lance de novo." |
| `CONTA_A_PAGAR_CANCELADA` | 409 | Recarregue (só leitura) |
| `PARCELA_A_PAGAR_NAO_ABERTA` | 409 | Recarregue (outra pessoa pagou) |
| `PAGAMENTO_DE_CONTA_INVALIDO` | 400 | `DESCONTO_ACIMA` ou `VALOR_NAO_FECHA` (mostra o `valorPagoCentavos` certo); `ENCARGOS_ACIMA` (juros + multa) ou `VALOR_PAGO_ACIMA` (o valor pago), os dois com `limite` em centavos: marque juros e multa |
| `LANCAMENTO_DATA_INVALIDA` | 400 | `DATA_FUTURA`, `DATA_ANTIGA` (`maxDias`), `CAIXA_SO_HOJE` |
| `LANCAMENTO_JA_ESTORNADO` | 409 | Recarregue |
| `CONTA_FINANCEIRA_SEM_SALDO` | 409 | "O cofre tem R$ X" (`saldoCentavos`) |
| `SANGRIA_ACIMA_DO_SALDO` | 409 | Pagamento da gaveta maior que o dinheiro do caixa (`saldoCentavos`) |
| `CAIXA_NAO_ABERTO` | 409 | Ofereça "Abrir caixa" ou outra conta |
| `FINANCEIRO_CONTA_INVALIDA` | 409 | `INATIVA`, `MESMA_CONTA`, `GAVETA_PELO_CAIXA`, `CONTA_DA_SESSAO` |
| `FINANCEIRO_PERIODO_FECHADO` | 409 | "Fechado até DD/MM" (`fechadoAte`); só quem gere pode reabrir |
| `PERIODO_FECHADO_INVALIDO` | 400/409 | `FUTURO` (só até ontem), `PARA_TRAS` (use reabrir), `NAO_VOLTA` |
| `RECORRENCIA_INVALIDA` | 400 | `INICIO_NO_PASSADO` (`mesAtual`), `FIM_ANTES_DO_INICIO`, `FIM_NO_PASSADO` |
| `RECORRENCIA_ENCERRADA` | 409 | Recarregue |
| `ANEXO_FINANCEIRO_INVALIDO` | 400 | `TIPO`, `TAMANHO`, `ANEXOS_DEMAIS`, `PIXELS`, `ILEGIVEL` |
| `FINANCEIRO_PERIODO_INVALIDO` | 400 | `INVERTIDO`, `LONGO_DEMAIS` (`maxDias` ou `maxMeses`) |
| `FINANCEIRO_RELATORIO_GRANDE_DEMAIS` | 422 | "Escolha um período menor" (`reason` `LINHAS` ou `BYTES`) |
| `FINANCEIRO_EXPORTACAO_OCUPADA` | 503 | Só nos CSV: "Outros arquivos estão sendo gerados; tente em alguns segundos" (`tenteDeNovoEmSegundos`) |
| `FINANCEIRO_ALTERADO` | 409 | Outra pessoa editou: recarregue (mande `versao` no PATCH da conta) |
| `OWNERSHIP_FORBIDDEN` no `POST /ajustes/:id/estornar` | 403 | O ajuste veio de outra tela (comanda, contas a receber, recebimento, repasse, caixa): esconda "Estornar" no extrato quando o lançamento tem origem (`comandaId`, `parcelaAPagarId` etc.); só o ajuste feito em "Caixa e banco" se estorna aqui |
| `FINANCEIRO_LIMITE` | 409 | `recurso` (FORNECEDORES, CATEGORIAS, PARCELAS_A_PAGAR_ABERTAS, RECORRENCIAS_ATIVAS) |

Toda mensagem já vem traduzida em `message`; decida pelo `codigo` e pelo `reason`.

## Estados vazios

- Contas a pagar: "Nenhuma conta em aberto. Lance a primeira ou crie uma conta recorrente (aluguel, internet)."
- Recorrências: "Contas que se repetem todo mês aparecem sozinhas um mês antes de vencer."
- Fornecedores: "Cadastre quem você paga; o CPF ou CNPJ é opcional."
- Saldos sem lançamento: mostre o atalho "Informar saldo inicial" em cada banco e no cofre.
- DRE sem movimento: zeros (não esconda as linhas de total).
- Fluxo sem previsto: "Nada vencendo no período."

## Aviso das contas vencendo (novo tipo de notificação)

- `CONTAS_A_PAGAR_VENCENDO`: uma vez por dia, a partir das 8h no fuso da clínica, para quem tem `financeiro.gerir`, quando há conta vencendo hoje ou amanhã. Só quantidade e soma (hoje, amanhã, em atraso), sem fornecedor.
- Portal web: a central de avisos (filtrada por `parceiroId`) já mostra; o toque leva para `Contas a pagar` filtrada em ABERTAS.
- App: entra na central de notificações e no push de quem tem o app. **Entrada no `rotas-notificacao.ts`**: `CONTAS_A_PAGAR_VENCENDO: '/screens/notifications'` (a mesma do `COPIA_PRAZO_VENCENDO`; o app não tem tela de financeiro). Sem isso o toque cai em Unmatched Route.
- Respeita a preferência de notificação da categoria PARCEIRO (quem desligou não recebe). Sem e-mail.
