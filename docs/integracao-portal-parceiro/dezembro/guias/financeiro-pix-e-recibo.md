# Handoff do portal: Pix sem provedor e recibo (financeiro da clínica)

**Para:** o Luís, no `petjourney-admin` (portal do parceiro). O app tem guia próprio: [financeiro-no-app.md](financeiro-no-app.md).
**Spec:** `docs/specs/2026/q4/q4-3/financeiro-da-clinica.md`, área "Pix sem provedor, recibo e o financeiro no app". **Contrato:** `contrato/openapi.json`, tag `parceiro-portal`, caminhos `/parceiro/portal/financeiro/pix/...` e `/parceiro/portal/financeiro/.../recibo...`. Os tipos saem do contrato; aqui vai o que a tela precisa saber.
**Depende de:** o núcleo do financeiro ([financeiro-da-clinica.md](financeiro-da-clinica.md)): a conta (comanda), as parcelas do crediário e o estorno são de lá.

## O que é

A clínica recebe Pix **sem contratar banco nem provedor**: ela cadastra a chave Pix dela, a recepção gera um QR com o valor certo da conta (o "Pix copia e cola"), o cliente paga pelo app do banco dele, a recepção confere no extrato que o dinheiro caiu e toca em **Confirmar**. A confirmação registra o pagamento PIX na conta, igual a um pagamento no balcão. Nada é automático: sem provedor, ninguém avisa a API que o Pix caiu.

O recibo em PDF (da conta inteira ou de um pagamento) sai para imprimir e por um **link seguro** para mandar ao cliente (WhatsApp, e-mail).

## Quem vê o quê

| Permissão | Quem tem | O que libera aqui |
|---|---|---|
| `financeiro.gerir` | FINANCEIRO, DONO | Cadastrar, editar e desativar as chaves Pix (tela "Chaves Pix" nas configurações do financeiro) |
| `caixa.operar` | RECEPCAO, FINANCEIRO, GESTOR, DONO | Gerar, ver, confirmar e cancelar cobrança Pix; anexar comprovante; imprimir recibo; gerar o link do recibo |

Vale para Clínica e Hotel (qualquer módulo), sem ativar nada. Todas as rotas aceitam `?parceiroId=` quando a pessoa tem mais de um parceiro.

## Rotas

Prefixo: `/parceiro/portal/financeiro`.

| Rota | Permissão | Para quê |
|---|---|---|
| `GET /pix/chaves` | financeiro.gerir | Todas as chaves (ativas primeiro), com a chave inteira |
| `GET /pix/chaves/ativas` | caixa.operar | As ativas para escolher na cobrança (chave mascarada, a padrão primeiro) |
| `POST /pix/chaves` | financeiro.gerir | Cadastrar chave |
| `PATCH /pix/chaves/:id` | financeiro.gerir | Nome, cidade, conta, virar padrão, desativar e reativar |
| `POST /pix/cobrancas` | caixa.operar | Gerar a cobrança (QR) da conta ou de uma parcela do crediário |
| `GET /pix/cobrancas?status&comandaId&dias&cursor&limit` | caixa.operar | Lista (20 por página, até 50; `dias` 1 a 366, padrão 30) |
| `GET /pix/cobrancas/:id` | caixa.operar | Uma cobrança, com o QR se ainda vale |
| `POST /pix/cobrancas/:id/confirmar` | caixa.operar | O Pix caiu: registra o pagamento |
| `POST /pix/cobrancas/:id/cancelar` | caixa.operar | Cancelar a cobrança pendente |
| `POST /pix/cobrancas/:id/comprovantes` | caixa.operar | Anexar o comprovante (multipart, campo `file`) |
| `GET /pix/cobrancas/:id/comprovantes` | caixa.operar | Os comprovantes da cobrança |
| `GET /pix/cobrancas/:id/comprovantes/:comprovanteId/url` | caixa.operar | URL de 15 minutos para abrir o comprovante |
| `GET /comandas/:id/recibo` | caixa.operar | PDF do recibo da conta (abre direto, `application/pdf`) |
| `GET /recebimentos/:id/recibo` | caixa.operar | PDF do recibo de UM pagamento |
| `POST /comandas/:id/recibo/link` | caixa.operar | Link seguro do recibo da conta |
| `POST /recebimentos/:id/recibo/link` | caixa.operar | Link seguro do recibo de um pagamento |

Rota pública (sem login, é o que o cliente abre): `GET /public/financeiro/recibos/:token`.

## 1. Chaves Pix (configurações do financeiro)

**Cadastrar** `POST /pix/chaves`:

```json
{ "tipo": "TELEFONE", "chave": "+55 (11) 98765-4321", "nomeRecebedor": "Clínica Bicho Feliz", "cidadeRecebedor": "São Paulo", "padrao": true }
```

- `tipo`: `CPF`, `CNPJ` (aceita o CNPJ com letras, o novo da Receita), `EMAIL`, `TELEFONE` (só **celular**, com `+55`) ou `ALEATORIA`. A pessoa pode digitar com máscara; a API grava sem.
- O tipo escolhido tem de ser o tipo da chave digitada (11 dígitos sem `+` é CPF; telefone começa com `+55`).
- `nomeRecebedor` (até 25 letras) e `cidadeRecebedor` (até 15) vão no QR em **maiúsculas e sem acento** ("Clínica São Francisco" vira "CLINICA SAO FRANCISCO"). Mostre um contador com o texto já convertido. O banco do cliente mostra o nome que está no cadastro da chave dele no Banco Central, não este: este é só exigência do padrão.
- `contaFinanceiraId` (opcional): a conta **BANCO** onde o Pix cai. Sem ela, vai para a conta bancária padrão.
- A primeira chave ativa já nasce padrão. Uma padrão por clínica.

Resposta (201):

```json
{ "id": "ck...", "tipo": "TELEFONE", "chave": "+5511987654321", "chaveMascarada": "+5511*****4321", "nomeRecebedor": "CLINICA BICHO FELIZ", "cidadeRecebedor": "SAO PAULO", "contaFinanceiraId": null, "padrao": true, "ativa": true, "criadoEm": "2026-12-01T12:00:00.000Z" }
```

**Editar** `PATCH /pix/chaves/:id`: `nomeRecebedor`, `cidadeRecebedor`, `contaFinanceiraId` (`null` tira), `padrao: true` (para trocar a padrão, marque outra; `false` é recusado) e `ativa`. A chave e o tipo **não mudam**: errou a chave, desative e cadastre outra. Desativar a padrão passa o posto para a ativa mais recente; reativar quando não há padrão ativa faz ela virar a padrão. Não existe apagar (as cobranças antigas apontam a chave). Nada do que já foi gerado muda: o QR fica gravado na cobrança.

Estado vazio: sem chave, mostre "Cadastre a chave Pix da clínica para cobrar por Pix" com o botão (só para quem tem `financeiro.gerir`; para a recepção, "Peça a quem cuida do financeiro para cadastrar a chave Pix").

## 2. Cobrar por Pix (tela da conta)

Botão **"Cobrar por Pix"** na conta ABERTA (e na FECHADA que ainda tem saldo fora do crediário) e em cada parcela ABERTA do crediário.

`POST /pix/cobrancas`:

```json
{ "comandaId": "cm...", "valorCentavos": 15000, "validadeMinutos": 1440, "avisarNoApp": true }
```

- Mande **ou** `comandaId` **ou** `parcelaAReceberId` (nunca os dois).
- Conta: `valorCentavos` é opcional; sem ele, vai **tudo o que falta**. Pode ser menos (pagamento misto: parte Pix, parte cartão). Mais do que falta: 409.
- Parcela do crediário: o valor **não se escolhe**: é o que falta da parcela mais juros e multa do atraso (calculados pela regra da clínica no dia de hoje). A resposta traz `jurosCentavos` e `multaCentavos`; mostre "Inclui R$ X de juros e multa".
- `chavePixId` (opcional): sem ele, a chave padrão.
- `validadeMinutos`: 5 a 10080 (7 dias); padrão 1440 (24 h). No balcão, com o cliente na frente, 30 minutos basta.
- `avisarNoApp` (padrão `true`): se o dono do pet tem o app com vínculo ativo com a clínica, ele recebe um aviso para pagar de casa. Com o cliente no balcão, mande `false`.
- **Gerar de novo cancela a anterior** da mesma dívida (`substituidas` diz quantas). O cliente nunca fica com dois QR válidos da mesma conta.

Resposta (201, a mesma forma do detalhe, mais dois campos):

```json
{
  "id": "cp...", "status": "PENDENTE", "comandaId": "cm...", "comandaNumero": 1234, "parcelaAReceberId": null, "parcela": null,
  "valorCentavos": 15000, "jurosCentavos": 0, "multaCentavos": 0,
  "txid": "K3J9Q2Z7X1C8V5B6N4M0L2P7Q",
  "copiaECola": "00020126...6304ABCD",
  "qrSvg": "<svg xmlns=\"http://www.w3.org/2000/svg\" ...>...</svg>",
  "chave": { "id": "ck...", "tipo": "TELEFONE", "chaveMascarada": "+5511*****4321", "nomeRecebedor": "CLINICA BICHO FELIZ", "padrao": true },
  "expiraEm": "2026-12-02T12:00:00.000Z", "criadoEm": "2026-12-01T12:00:00.000Z",
  "confirmadaEm": null, "canceladaEm": null, "recebimentoId": null, "comprovantes": 0,
  "avisoNoApp": true, "substituidas": 0
}
```

O que a tela faz:

- Mostra o **QR** (`qrSvg` é um SVG pronto: coloque no HTML com `v-html` num container de uns 240 px; ou desenhe o QR do `copiaECola` com a biblioteca que preferir), o valor, o recebedor e o botão **"Copiar código"** (copia `copiaECola`).
- Mostra a validade (`expiraEm`, contagem regressiva) e "O cliente recebeu um aviso no app" quando `avisoNoApp` é `true`.
- Botões: **"Já caiu, confirmar"**, **"Cancelar"** e **"Anexar comprovante"**.
- O `txid` (25 letras e números) é o identificador que aparece no extrato do banco da clínica: mostre pequeno, com "Confira no extrato".

## 3. Confirmar (o Pix caiu)

A recepção confere no app do banco da clínica que o Pix chegou (valor e, se o banco mostra, o `txid`) e toca em **Confirmar**:

`POST /pix/cobrancas/:id/confirmar` com `{ "observacao": "conferido no extrato", "contaFinanceiraId": "..." }` (os dois opcionais; a conta, se não vier, é a da chave ou a bancária padrão).

- Registra o pagamento **PIX** na conta (ou na parcela), no livro de caixa, no dia de hoje da clínica.
- **Dois cliques ao mesmo tempo não pagam duas vezes**: o segundo volta 200 com `repetido: true` e o mesmo `recebimentoId`. Pode desabilitar o botão depois do clique, mas não precisa tratar erro.
- Cobrança **vencida** (passou do `expiraEm`) não confirma (409 `PIX_COBRANCA_NAO_PENDENTE` com `status: EXPIRADA`). O Pix com valor fixo não vence no banco do cliente: se o dinheiro caiu depois, registre como pagamento comum na conta (forma PIX, pela tela de pagamento do núcleo). Mostre essa orientação junto do erro.
- Confirmou errado? Estorne o pagamento pela tela de pagamentos (núcleo, `financeiro.gerir`). A cobrança continua CONFIRMADA (é história); gere outra se precisar.

Depois de confirmar, atualize a conta (o saldo mudou) e ofereça **"Recibo"** e **"Mandar recibo"**.

## 4. Comprovante (opcional)

`POST /pix/cobrancas/:id/comprovantes`, `multipart/form-data` com **só** o campo `file`. Foto (JPG, PNG, WEBP: o print do app do banco) ou PDF do extrato, até 10 MB, até 5 por cobrança. A API lê o tipo pelo conteúdo, e a foto é regravada em JPEG sem os metadados (GPS, data do aparelho). Vale na cobrança pendente ou confirmada. Para ver: `GET .../comprovantes` (lista) e `GET .../comprovantes/:comprovanteId/url` (URL de 15 minutos; abra em nova aba). O comprovante não se apaga.

## 5. Lista de cobranças

`GET /pix/cobrancas?status=PENDENTE&dias=7`. O `status` é o **efetivo**: a pendente que passou do prazo já aparece como `EXPIRADA` (o sistema grava a expiração a cada 10 minutos). A lista não traz o QR (`qrSvg: null`); abra o detalhe para mostrar. Paginação: mande `cursor` = `proximoCursor` com os mesmos filtros. Estado vazio: "Nenhuma cobrança Pix neste período".

Uso sugerido: um painel "Pix aguardando confirmação" na tela do caixa (`status=PENDENTE`), para a recepção conferir o extrato de tempos em tempos.

## 6. Recibo

- **Imprimir**: `GET /comandas/:id/recibo` ou `GET /recebimentos/:id/recibo` devolvem o **PDF direto** (`Content-Type: application/pdf`). Baixe com o token no cabeçalho (fetch + blob + `URL.createObjectURL`) e abra numa aba ou mande para a impressora. O idioma segue o `Accept-Language` (como o resto da API).
- O recibo da conta tem: clínica (nome, CNPJ, telefone e endereço se ela mostra), número da conta e situação, cliente, animais, itens com quantidade, preço e desconto, subtotal, desconto, total, pago, o que falta, os pagamentos (forma, parcelas do cartão, troco, juros e multa; o estornado aparece **ESTORNADO em ...**) e as parcelas do crediário. Nunca custo, observação interna nem id. O rodapé diz que **não é nota fiscal**.
- O recibo de um pagamento: "Recebemos de Fulano o valor de R$ X, referente à conta nº N", com a forma e a data. O id de um estorno dá o recibo do pagamento original, marcado como estornado.
- **Mandar ao cliente**: `POST /comandas/:id/recibo/link` (ou `/recebimentos/:id/recibo/link`) com `{ "validadeHoras": 72 }` (1 a 168; padrão 72):

```json
{ "url": "https://api.petjourney.health/public/financeiro/recibos/Zk3...", "caminho": "/public/financeiro/recibos/Zk3...", "expiraEm": "2026-12-04T12:00:00.000Z" }
```

  Mostre "Copiar link" e "Mandar por WhatsApp" (abra `https://wa.me/?text=` com uma frase e o `url`; com o telefone do cliente, `https://wa.me/55DDDNUMERO?text=...`). O link abre o PDF sem conta, até `expiraEm`. Não dá para desfazer um link já mandado: por isso o prazo curto. Avise na tela: "Quem tiver o link vê o recibo até {data}".

## Erros (campo `codigo`) e o que a tela faz

| Código | Quando | Tela |
|---|---|---|
| `PIX_CHAVE_INVALIDA` (400) | `reason`: `FORMATO`, `TIPO_DIFERENTE`, `TELEFONE_FIXO`, `NOME_NAO_ASCII`, `NOME_TAMANHO`, `CIDADE_NAO_ASCII`, `CIDADE_TAMANHO` (`maximo`), `PADRAO_SO_TRUE` | Marque o campo: formato ou tipo na chave; telefone fixo: "Use um celular com +55"; nome/cidade: "Use só letras sem símbolo especial" ou o limite |
| `PIX_CHAVE_DUPLICADA` (409) | A chave já existe (`chavePixId`), ativa ou não | "Esta chave já está cadastrada": leve até ela (reative se estiver desativada) |
| `PIX_SEM_CHAVE` (409) | Sem chave ativa; `reason: INATIVA` quando a escolhida está desativada | Recepção: "Peça a quem cuida do financeiro para cadastrar a chave Pix"; financeiro: leve ao cadastro |
| `PIX_COBRANCA_INVALIDA` (400) | `reason`: `ALVO` (conta e parcela juntos, ou nenhum), `VALOR_DA_PARCELA` (traz `valorCentavos` certo), `PARCELA_DE_TERCEIRO` (parcela de cartão ou convênio) | Erro de tela; no `VALOR_DA_PARCELA` use o valor que veio |
| `PIX_COBRANCA_NAO_PENDENTE` (409) | Confirmar, cancelar ou anexar na cobrança que não está mais pendente (`status`) | Recarregue a cobrança; `EXPIRADA` no confirmar: oriente o pagamento PIX comum |
| `RECEBIMENTO_ACIMA_DO_SALDO` (409) | Valor maior do que falta (`saldoCentavos`; 0 = conta paga) | "A conta deve R$ X": preencha com o saldo |
| `COMANDA_NAO_ABERTA` (409) | Conta cancelada | Recarregue a conta |
| `PARCELA_NAO_ABERTA` (409) | Parcela paga ou cancelada | Recarregue as parcelas |
| `FINANCEIRO_ALTERADO` (409) | Outra pessoa mexeu na mesma conta ao mesmo tempo | Recarregue e tente de novo |
| `FINANCEIRO_CONTA_INVALIDA` (409) | A conta onde o Pix cai não é BANCO ou está desativada (`reason`) | Escolha outra conta |
| `FINANCEIRO_PERIODO_FECHADO` (409) | O dia está num período fechado pelo financeiro | "Período fechado: fale com quem cuida do financeiro" |
| `FINANCEIRO_LIMITE` (409) | Mais de 20 chaves (`recurso: chave-pix`) | "Limite de chaves: desative uma que não usa" |
| `ANEXO_FINANCEIRO_INVALIDO` | `reason`: `TIPO` (400), `TAMANHO` (413), `PIXELS` ou `ILEGIVEL` (422), `ANEXOS_DEMAIS` (409, `maximo: 5`) | Mensagem do catálogo; no `ANEXOS_DEMAIS` esconda o botão |
| `OWNERSHIP_FORBIDDEN` (403) | Registro de outra clínica ou que não existe | "Não encontrado" e volte à lista |
| `FINANCEIRO_TAXA_EXCEDIDA` (429) | 300 ações ou 1.200 leituras por hora por pessoa (`tenteDeNovoEmSegundos`) | "Muitas ações seguidas, aguarde" |

Todos têm `message` pronta no idioma da pessoa (seis idiomas).

## Pronto quando

- O financeiro cadastra uma chave (com máscara, vendo o nome convertido) e troca a padrão.
- A recepção gera o Pix de uma conta e de uma parcela em atraso, mostra o QR e o "copiar código", confirma (dois cliques rápidos não duplicam), cancela e anexa um print PNG.
- A conta mostra o pagamento PIX depois da confirmação e o saldo certo.
- O recibo da conta e de um pagamento abre em PDF, e o link do recibo abre numa aba anônima sem login.

## Auditoria de 01/12 (o que muda para a tela)

- **Chave Pix só do DONO.** Cadastrar chave e trocar a padrão (marcar padrão, desativar a padrão, reativar quando ela assumiria) é só do DONO. Os outros papéis com `financeiro.gerir` veem a lista e mudam nome, cidade e conta de chave que não é a padrão; o resto dá 403 `SEM_PERMISSAO` (`reason` CHAVE_PIX_SO_DO_DONO). Esconda os botões para quem não é DONO. Cadastro e troca avisam DONO e GESTOR (`CHAVE_PIX_ALTERADA`, push, inbox e e-mail, com o tipo e a chave mascarada).
- **Link público do recibo.** Abria 404 com ids reais (corrigido). Novos estados: 429 `FINANCEIRO_TAXA_EXCEDIDA` (o mesmo link aberto mais de 20 vezes em 10 minutos) e 503 `RECIBO_OCUPADO` (`tenteDeNovoEmSegundos`: muitos recibos sendo gerados; tente de novo).
- **Cancelar a conta** cancela também o Pix pendente das parcelas dela.
- **Comprovante.** A cobrança que não aceita comprovante recusa antes de ler o arquivo (409 `PIX_COBRANCA_NAO_PENDENTE` mesmo com arquivo inválido).
- **Aviso ao dono.** No máximo um por cobrança e três por conta por hora; nada para cliente anonimizado.
