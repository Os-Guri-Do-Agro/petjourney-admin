# Handoff: orçamento e plano de tratamento aprovado no app

Spec: `docs/specs/2026/q4/q4-3/orcamento-aprovado-no-app.md` (decisões D1 a D17 e I1 a I14; D12 a D17 vieram da auditoria de 10/12). Contrato: `contrato/openapi.json` (tags `parceiro-portal` e `tutor-clinica`). Valores sempre em **centavos** (inteiros, BRL).

## O que a tela faz (em linguagem simples)

- **No portal (clínica):** o veterinário monta um orçamento por itens e fases (consulta, exames, cirurgia, internação, pós), escolhendo os itens da tabela de preços da clínica. Envia ao responsável. O preço **congela no envio**: se a tabela mudar depois, o orçamento não muda. Se precisar mudar algo, o veterinário **revisa** (vira versão nova, que precisa de aprovação nova). Pode baixar o PDF para imprimir ou mandar por outro canal.
- **No app (responsável):** chega o aviso "Orçamento do tratamento de Rex". O dono abre, vê itens, fases, datas sugeridas, total e validade, e **aprova tudo, aprova parte (por item) ou recusa**, digitando a senha da conta. A família vê o plano (itens, fases, datas, situação), mas **sem nenhum valor** e **não responde**.
- **Depois da aprovação:** os itens aprovados viram uma **conta aberta** na clínica (financeiro), com o preço do envio. Nada é cobrado sozinho: a recepção cobra no caixa como qualquer conta. Não há Pix nem sinal nesta versão.
- O orçamento **vence** no fim do dia da validade (padrão 15 dias, de 1 a 60, no fuso da clínica). Vencido não reabre: a clínica revisa (versão nova).
- Copy: nunca escrever "assinado digitalmente". A aprovação é "pelo aplicativo PetJourney, com a senha da conta". Sem "tutor" em português (use "responsável").

## Quem vê o quê (portal)

| Tela / ação | Permissão | Quem tem |
|---|---|---|
| Lista, criar, editar, enviar, revisar, cancelar, PDF, busca na tabela | `orcamento.emitir` | VETERINARIO, GESTOR, DONO |
| Aba "Orçamentos" na ficha do paciente | `orcamento.emitir` **ou** `caixa.operar` | VETERINARIO, GESTOR, DONO, RECEPCAO, FINANCEIRO |
| Conta do orçamento (financeiro) | `caixa.operar` | RECEPCAO, FINANCEIRO, GESTOR, DONO |

Sem a permissão, a API devolve 403 `SEM_PERMISSAO` (não mostre o botão). O módulo é o CLINICA.

## Portal: rotas (`/parceiro/portal/clinica/orcamentos`, `?parceiroId=` quando o usuário tem mais de um parceiro)

| Método e rota | O que faz |
|---|---|
| `GET /tabela?q=&tipo=` | Busca na tabela de preços (até 50, **sem custo**). Cada item traz `podeTrocarPreco`; a resposta traz `podeLancarAvulso`. |
| `GET /?pacienteId=&status=&cursor=` | Lista (50 por página, `proximoCursor`). `status=VENCIDO` inclui o enviado que passou da validade. |
| `POST /` | Cria em RASCUNHO. Aceita `Idempotency-Key` (UUID v4). |
| `GET /:id?versao=` | Detalhe: itens da versão atual (ou de uma anterior), respostas do dono (`decisoes`), `conta` (só para quem lê o caixa), `contaAberta` e `usaFinanceiro`. |
| `PATCH /:id` | Edita o RASCUNHO (`itens` troca a lista inteira). `titulo`, `observacao` e `atendimentoId` com `null` limpam. |
| `POST /:id/enviar` | Congela preços, validade e hash; avisa o dono no app. Resposta com `responsavelNoApp`. |
| `POST /:id/revisar` | Volta a RASCUNHO com `versao + 1` e os itens copiados (de ENVIADO, VENCIDO ou RECUSADO). Até 20 versões. |
| `POST /:id/cancelar` `{ motivo? }` | Cancela. Depois do primeiro envio, `motivo` (10 a 300) é obrigatório. Cancelar um aprovado tira os itens da conta aberta. |
| `GET /:id/pdf` | O PDF da versão enviada (binário, sem cache). Rascunho: 409. |

Ficha do paciente: `GET /parceiro/portal/pacientes/:id/orcamentos` (os 100 mais novos, `cortado`).

### Criar (corpo)

```json
{
  "pacienteId": "cm...",
  "atendimentoId": "cm...",
  "titulo": "Castração e exames pré-operatórios",
  "observacao": "Jejum de 8 horas antes da cirurgia.",
  "validadeDias": 15,
  "itens": [
    { "fase": "CIRURGIA", "kind": "PROCEDIMENTO", "itemCobravelId": "cm...", "quantidade": 1, "obrigatorio": true, "dataSugerida": "2026-12-20" },
    { "fase": "EXAMES", "kind": "EXAME", "exameId": "cm...", "itemCobravelId": "cm...", "quantidade": 1 },
    { "fase": "CONSULTA", "kind": "ATENDIMENTO", "tipoDeAtendimentoId": "cm...", "quantidade": 1 },
    { "fase": "POS", "kind": "MEDICAMENTO", "descricao": "Analgésico (5 dias)", "quantidade": 1, "precoUnitarioCentavos": 4500 }
  ]
}
```

- `fase`: `CONSULTA`, `EXAMES`, `CIRURGIA`, `INTERNACAO`, `POS`, `OUTRA`. `kind`: `EXAME`, `PROCEDIMENTO`, `ATENDIMENTO`, `MEDICAMENTO`, `DIARIA`, `OUTRO`.
- `exameId` só no `EXAME`; `tipoDeAtendimentoId` só no `ATENDIMENTO` (sem `itemCobravelId`, o preço vem do item da tabela ligado ao tipo).
- **Preço:** sem `precoUnitarioCentavos`, vale o da tabela (e ele é refeito no envio). Outro preço: só com item de preço livre ou quem tem `precos.gerir`. Item sem tabela (avulso): só com `precos.gerir`. Use `podeTrocarPreco` e `podeLancarAvulso` para mostrar ou esconder o campo de preço. Desconto não existe no orçamento: é dado na conta, no caixa.
- `obrigatorio`: o dono aprova junto ou recusa o orçamento inteiro.
- Tetos: 1 a 60 itens, quantidade 1 a 999, R$ 1 milhão por unidade, R$ 10 milhões por item e no total.

### Situações (campo `status`)

`RASCUNHO` (editável), `ENVIADO` (aguardando o dono), `APROVADO`, `APROVADO_PARCIAL`, `RECUSADO`, `VENCIDO`, `CANCELADO`. O `ENVIADO` que passou da validade já vem `VENCIDO`.

| Situação | Editar | Enviar | Revisar | Cancelar | PDF |
|---|---|---|---|---|---|
| RASCUNHO | sim | sim | não | sim | não |
| ENVIADO | não | não | sim | sim | sim |
| VENCIDO | não | não | sim | sim | sim |
| RECUSADO | não | não | sim | não | sim |
| APROVADO / APROVADO_PARCIAL | não | não | não | sim | sim |
| CANCELADO | não | não | não | não | sim (se foi enviado) |

### Erros do portal

| Código | Status | Quando | Extra |
|---|---|---|---|
| `ORCAMENTO_DADOS_INVALIDOS` | 400 | falta preço ou descrição, exame fora do kind EXAME, tipo fora do ATENDIMENTO, valor acima do teto, sem itens, motivo do cancelamento | `reason`, `ordem` |
| `PRECO_NAO_EDITAVEL` | 403 | trocar o preço da tabela sem preço livre, ou avulso, sem `precos.gerir` | `reason` (PRECO_DA_TABELA, AVULSO), `ordem` |
| `OWNERSHIP_FORBIDDEN` | 403 | orçamento, paciente, atendimento ou item da tabela de outra clínica, ou inexistente | |
| `ORCAMENTO_ITEM_INDISPONIVEL` | 409 | o item da tabela foi desativado (troque ou tire e envie de novo) | `ordens` |
| `ORCAMENTO_PACIENTE_INDISPONIVEL` | 409 | óbito, inativo ou mesclado | `reason`, `mescladoEmId` |
| `ORCAMENTO_STATUS_INVALIDO` | 409 | a ação não vale na situação (ver tabela) | `status`, `acao` |
| `ORCAMENTO_JA_RESPONDIDO` | 409 | o dono já respondeu (revisar ou editar um aprovado/recusado) | `status` |
| `ORCAMENTO_LIMITE` | 409 | 1000 abertos na clínica ou 20 versões | `recurso`, `limite` |
| `ORCAMENTO_TEXTO_NAO_IMPRIMIVEL` | 422 | texto que o PDF não imprime (escrita árabe, ideograma) | `campo`, `caracteres` |
| `ORCAMENTO_TAXA_EXCEDIDA` | 429 | 300 ações ou 1200 leituras por hora | `tenteDeNovoEmSegundos` |

### A conta do aprovado (financeiro)

- No detalhe, `conta` traz `comandaId`, `numero`, `status`, `totalCentavos` e `recebidoCentavos`, **só para quem tem `caixa.operar` ou `financeiro.ler`** (recepção, financeiro, gestor, dono). O veterinário recebe `conta: null` e `contaAberta: true` quando o aprovado já tem conta: mostre "Conta aberta no caixa" sem valores. A conta abre sozinha segundos depois da aprovação, só com os itens aprovados, pelo preço do envio (origem `ORCAMENTO` na lista de contas).
- `usaFinanceiro: false`: a clínica ainda não usa o financeiro. O aprovado fica registrado, sem conta. O botão "Abrir conta" chama `POST /parceiro/portal/financeiro/integracoes/orcamentos/:id/conta?refazer=true` (`caixa.operar`). `GET` da mesma rota só lê.
- **Possível cobrança em dobro.** A conta do orçamento é separada da conta do atendimento e da vacina. Quando o mesmo paciente tem outra conta viva (entre o envio do orçamento e a validade + 7 dias) com o mesmo item da tabela de um item da conta do orçamento (por exemplo, a consulta do dia e a consulta do orçamento), **as duas contas** mostram a pendência `POSSIVEL_DUPLICIDADE` com o id da outra:
  - na leitura da conta (`GET /parceiro/portal/financeiro/integracoes/orcamentos/:id/conta` e a do atendimento ou da vacina), em `pendencias[]`: `{ "codigo": "POSSIVEL_DUPLICIDADE", "comandaId": "<a outra conta>" }`. A tela mostra um aviso amarelo na conta: "Este item pode estar também na conta Nº <numero da outra>", com o link para a outra conta;
  - no relatório de pendências do financeiro, a aba nova `tipo=DUPLICIDADES` (`GET /parceiro/portal/financeiro/integracoes/pendencias?tipo=DUPLICIDADES&de=&ate=`): cada linha traz o orçamento (`origemId`, `fonte: ORCAMENTO`), o paciente, `conta` (a do orçamento) e `outraConta`, as duas com total e recebido, pelo dia em que o item repetido entrou na outra conta.
  - Nada é cobrado nem tirado sozinho: a recepção decide (tira o item repetido de uma das contas, ou deixa as duas, se o serviço foi feito duas vezes). Depois que ela tira, a pendência some na próxima leitura.

## App: rotas (`/tutor/clinica/orcamentos`)

| Método e rota | O que faz |
|---|---|
| `GET /?petId=` | Os orçamentos dos pets que a pessoa lê (dono ou família com leitura), do mais novo. Sem `petId`, todos. |
| `GET /:id` | Detalhe. Para o dono que pode responder, traz `textoDoAceite` no idioma do pedido (mostre antes da senha) e `versaoDoTexto`. |
| `POST /:id/aprovar` `{ versao, itensAprovados[], senha }` | O dono aprova a versão que viu (todos: APROVADO; parte: APROVADO_PARCIAL). Devolve `decisao`, `totalAprovadoCentavos`, `decididoEm`, `hash` e `comandaId`. **`comandaId` pode vir null; a conta aparece em segundos** (a resposta espera a conta no máximo 2 s): mostre "Aprovado" e, sem o id, releia o `GET /:id` depois de alguns segundos para o botão "Ver conta". |
| `POST /:id/recusar` `{ versao, senha }` | O dono recusa o orçamento inteiro. |

- `situacao`: `ENVIADO` (para aprovar), `VENCIDO`, `APROVADO`, `APROVADO_PARCIAL`, `RECUSADO`, `CANCELADO`, `EM_REVISAO` (a clínica está mudando: sem título, itens, total nem observação, sem botões; mostre "A clínica está revisando este orçamento").
- Mostre os botões só com `podeResponder: true`. A família vê `dono: false` e nunca recebe `textoDoAceite` nem `comandaId`.
- **A família não lê dinheiro:** com `dono: false`, todos os valores vêm `null` (`totalCentavos`, `totalAprovadoCentavos`, `precoUnitarioCentavos` e `totalCentavos` de cada item, `totalAprovadoCentavos` de cada decisão). Esconda as colunas e os totais de valor; mostre itens, fases, datas e a situação.
- Itens trazem `decisao` (`APROVADO`, `RECUSADO` ou `null`) depois da resposta. Item `obrigatorio` não pode ser desmarcado (aprova junto ou recusa tudo).
- Depois de aprovar, o botão "Ver conta" abre `/tutor/financeiro/comandas/:comandaId` (tela do financeiro no app).

### Erros do app

| Código | Status | O que mostrar |
|---|---|---|
| `ASSINATURA_SENHA_INCORRETA` | 401 | senha errada |
| `ASSINATURA_SENHA_NECESSARIA` | 403 | conta sem senha própria: criar a senha no perfil |
| `ASSINATURA_SENHA_BLOQUEADA` | 429 | 5 erros em 15 min (`tenteDeNovoEmSegundos`) |
| `OWNERSHIP_FORBIDDEN` | 403 | não encontrado (alheio, família tentando responder, vínculo encerrado) |
| `ORCAMENTO_VERSAO_ANTIGA` | 409 | "A clínica mudou este orçamento": recarregue (`versaoAtual`, `emRevisao`) |
| `ORCAMENTO_VENCIDO` | 409 | passou da validade: peça versão nova à clínica |
| `ORCAMENTO_JA_RESPONDIDO` | 409 | já respondido: recarregue |
| `ORCAMENTO_CANCELADO` | 409 | a clínica cancelou |
| `ORCAMENTO_ITEM_OBRIGATORIO` | 422 | faltou item necessário (`itemIds`) |
| `ORCAMENTO_ITEM_INVALIDO` | 422 | item de outra versão ou repetido: recarregue |
| `ORCAMENTO_TAXA_EXCEDIDA` | 429 | 600 leituras ou 30 respostas por hora |

## Notificações novas (app: `rotas-notificacao.ts`)

| Tipo | Para quem | `dados` | Rota hoje | Rota quando a tela existir |
|---|---|---|---|---|
| `ORCAMENTO_PARA_APROVAR` | o dono do pet (nunca a família) | `parceiroId`, `orcamentoId`, `versao`, `petId`, `petNome` | `/screens/notifications` | `/screens/clinica/orcamento?id=<orcamentoId>` |
| `ORCAMENTO_RESPONDIDO` | a equipe (portal; `orcamento.emitir` e, no aprovado, `caixa.operar`) | `parceiroId`, `orcamentoId`, `numero`, `versao`, `decisao` | `/screens/notifications` | o portal abre `/clinica/orcamentos/<orcamentoId>` |

Sem o mapeamento no `rotas-notificacao.ts`, o toque cai em Unmatched Route: mapeie os dois tipos (o da equipe para o inbox no app). O push do pedido ao dono não toca se, na hora de sair, o orçamento já foi cancelado, revisado, venceu ou o pet mudou de dono.

No sino do portal (inbox com `?parceiroId=`, N71): `ORCAMENTO_RESPONDIDO` é da EQUIPE e aparece; `ORCAMENTO_PARA_APROVAR` é do RESPONSAVEL e fica só no app, mesmo quando quem é da equipe também é dono de um pet da clínica.

## Estados de tela que precisam existir

- Portal: rascunho vazio (sem itens), item sem preço (bloqueia o envio), item da tabela desativado (marcar a linha pela `ordem`), enviado aguardando, vencido (botão "Revisar"), aprovado com conta, aprovado sem financeiro (botão "Abrir conta"), recusado (botão "Revisar"), cancelado.
- App: para aprovar (com seleção por item e total recalculado na tela), em revisão, vencido, respondido (com o que foi aprovado e o total aprovado), aprovado sem a conta ainda (`comandaId` null: "A conta aparece em instantes"), cancelado, leitura da família (sem botões e sem valores).
- Portal (financeiro): conta com a pendência `POSSIVEL_DUPLICIDADE` (aviso com o link para a outra conta) e a aba "Possível cobrança em dobro" no relatório de pendências.
