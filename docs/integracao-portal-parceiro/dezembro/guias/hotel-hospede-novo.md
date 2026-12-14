# Reserva do hotel com hóspede novo (card PJ-30M0H8)

Spec: `docs/specs/2026/q4/q4-3/reserva-do-hotel-com-hospede-novo.md`.

## O que muda, em linguagem simples

O hotel (inclusive a casa que só tem o módulo Hotel) faz a reserva no balcão ou por telefone **mesmo quando o hóspede é novo**. Na gaveta "Nova reserva", no passo do animal, entra **"Cadastrar novo"**: a recepção preenche o animal (nome, espécie, porte, raça, sexo, nascimento) e o responsável (um cliente que já é da casa ou um novo), e tudo vai **numa chamada só**. Se a reserva não puder ser feita (baia ocupada, datas erradas), **nada fica cadastrado**: nem o responsável, nem o animal.

Se o telefone (ou o CPF) do responsável novo já é de um cliente da casa, a API avisa antes de criar um cadastro repetido e mostra quem é; a recepção escolhe usar o cadastro que já existe ou, quando é outra pessoa com o mesmo telefone, confirma.

## Portal e app do parceiro (para quem implementa)

### Rota alterada (aditiva)

`POST /parceiro/portal/hotel/reservas?parceiroId=` (permissão `hotel.reserva`; com `hospedeNovo`, também `paciente.escrever`). Continua aceitando `Idempotency-Key` (UUID v4): mande sempre, porque com o cadastro dentro a repetição é ainda mais importante.

O hóspede vem de **um** destes dois jeitos:

- `pacienteId`: animal já cadastrado (como hoje; nada muda).
- `hospedeNovo`: o animal novo e o responsável.

```jsonc
{
  "hospedeNovo": {
    "paciente": {
      "nome": "Thor",
      "especie": "CACHORRO",        // OUTRO exige "especieOutra"
      "porte": "GRANDE",            // OBRIGATÓRIO aqui (a vaga e a diária dependem dele)
      "raca": "Labrador",
      "sexo": "MACHO",
      "nascimento": "2022-05-01",   // AAAA-MM-DD; "nascimentoEstimado": true quando veio de "3 anos"
      "microchip": "985112345678901"
      // os outros campos do cadastro de paciente também valem: castrado, pesoKg, pelagem, alertas (até 20)
    },
    // o responsável: UM dos dois
    "cliente": { "nome": "Ana Souza", "telefone": "67999990000", "cpf": null, "confirmarNovo": false },
    // ou "clienteId": "<id de um cliente da casa>"
  },
  "acomodacaoId": "...",
  "entradaData": "2026-12-20", "saidaData": "2026-12-27",
  "origem": "BALCAO",
  "servicos": [], "observacao": "..."
}
```

- `cliente` é o mesmo corpo do cadastro de cliente (`POST .../clientes`), mais `confirmarNovo` (booleano).
- `acompanhantePacienteId` continua aceito **só com `clienteId`** e tem de ser outro animal desse mesmo cliente. Com cliente novo, não há acompanhante possível (409 abaixo).
- `esperaId` não serve com hóspede novo (a lista de espera é de animal já cadastrado).
- `autorizados` (quem pode buscar o animal): com **cliente novo**, só pessoas digitadas (`nome`, `telefone`, `documento`, `relacao`); `pessoaAutorizadaId` não existe ainda e dá o 403 de posse. Com `clienteId`, `pessoaAutorizadaId` tem de ser do cadastro ativo desse cliente. Até 5 (409 `AUTORIZADOS_DEMAIS`).
- **Simular antes de criar:** `POST .../reservas/simular` já aceita `porte` + `especie` soltos, sem `pacienteId`. Use os dados do formulário para mostrar vaga e orçamento antes de confirmar.

### Resposta (201)

A `ReservaDto` de sempre e, quando o corpo trouxe `hospedeNovo`, o que foi cadastrado:

```jsonc
{
  "id": "...", "status": "PENDENTE", "pacienteId": "...", /* ... */
  "hospedeCadastrado": { "clienteId": "...", "pacienteId": "...", "clienteNovo": true }
}
```

Use `hospedeCadastrado` para a gaveta oferecer "Abrir ficha" do animal novo (e do responsável, se `clienteNovo`). Não há `petId` nem `tutorId`: o cadastro pelo balcão não liga o app. Para o responsável ligar o app, o convite é o de sempre, pela ficha.

A **repetição** com a mesma `Idempotency-Key` e o mesmo corpo devolve 201 com a mesma reserva e o mesmo `hospedeCadastrado` (nada é cadastrado de novo). A mesma chave com corpo diferente dá 422 `CHAVE_DE_IDEMPOTENCIA_REUSADA`: depois de um 409 de `RESPONSAVEL_EXISTENTE`, a chave fica livre, então mandar de novo com `confirmarNovo: true` (corpo novo) funciona com a mesma chave ou com uma nova.

### Erros

| Status | Código | Quando | O que fazer na tela |
|---|---|---|---|
| 400 | `HOSPEDE_OBRIGATORIO` (**novo**) | `pacienteId` e `hospedeNovo` juntos, ou nenhum | erro de formulário (não deveria acontecer com a tela certa) |
| 400 | `CLIENTE_OBRIGATORIO` | `clienteId` e `cliente` juntos, ou nenhum | idem |
| 400 | `PORTE_NAO_INFORMADO` (`campo: "hospedeNovo.paciente.porte"`) | porte faltando | marque o campo porte |
| 400 | `ESPECIE_OUTRA_OBRIGATORIA`, `CPF_INVALIDO`, `TELEFONE_INVALIDO` (`campo`) | como no cadastro de cliente e paciente | marque o campo |
| 403 | `SEM_PERMISSAO` (`permissao: "paciente.escrever"`) | o papel reserva mas não cadastra (cuidador, banhista, adestrador) | esconda "Cadastrar novo" para quem não tem `paciente.escrever` |
| 403 | (sem `codigo`, só a `message` "Acesso negado a este recurso") | acomodação, cliente ou acompanhante de outra casa **ou inexistente** (o mesmo 403, o de todo o portal) | "Não encontrado" |
| 403 | `MODULO_SOMENTE_LEITURA` | o Hotel está só para consulta (suspenso, prazo vencido) | a `message` da API |
| 409 | `RESPONSAVEL_EXISTENTE` (**novo**) | o telefone ou o CPF do cliente novo já é de um cliente da casa | ver abaixo |
| 409 | `CPF_JA_CADASTRADO` (`clienteId`) | o CPF é de um cliente **inativo** da casa | ofereça usar esse cliente (`clienteId`) |
| 409 | `CLIENTE_ANONIMIZADO`, `CADASTRO_MESCLADO` | o `clienteId` foi anonimizado ou mesclado | a `message` da API; peça para escolher outro |
| 409 | `ACOMPANHANTE_INVALIDO` (`reason: "OUTRA_CASA"`) | acompanhante com cliente novo, ou de outro cliente | tire o acompanhante |
| 409 | `ESPERA_INVALIDA` (`reason: "PACIENTE"`) | `esperaId` com hóspede novo | não mande `esperaId` com hóspede novo |
| 409 | `ACOMODACAO_OCUPADA_NO_PERIODO`, `ACOMODACAO_INCOMPATIVEL`, `ACOMODACAO_INATIVA` | como hoje | como hoje; **nada foi cadastrado** |
| 422 | `PERIODO_INVALIDO`, `SERVICO_INVALIDO`, `ORCAMENTO_ACIMA_DO_LIMITE` | como hoje | como hoje; **nada foi cadastrado** |
| 429 | `HOTEL_TAXA_EXCEDIDA` | o balde de ações do hotel | como hoje |

#### `RESPONSAVEL_EXISTENTE`

```jsonc
{
  "statusCode": 409,
  "codigo": "RESPONSAVEL_EXISTENTE",
  "message": "Já existe um cliente com este telefone ou CPF. ...",
  "motivo": "TELEFONE",            // ou "CPF"
  "clienteExistente": { "id": "...", "nome": "Ana Maria", "telefoneMascarado": "•••• 1234" },
  "podeConfirmar": true             // false quando o motivo é CPF
}
```

Mostre: "Já existe **Ana Maria** (•••• 1234) na casa." com dois botões:

- **"Usar este cadastro"**: troque `hospedeNovo.cliente` por `hospedeNovo.clienteId = clienteExistente.id` e mande de novo.
- **"É outra pessoa"** (só com `podeConfirmar: true`): mande o mesmo corpo com `hospedeNovo.cliente.confirmarNovo: true`. A confirmação fica registrada com quem fez.

Com `motivo: "CPF"` não há "É outra pessoa" (o CPF é único na casa): só "Usar este cadastro".

Telefone de enchimento (99999-9999, 1111-1111) e o telefone da própria casa não disparam o aviso. Cliente anonimizado não conta.

### O que a recepção vê depois

- A ficha nova aparece em `GET /parceiro/portal/pacientes` (busca e lista) e em `GET .../clientes/:id/pacientes`.
- A auditoria (trilha) mostra o cadastro do cliente e do paciente com quem fez e a marca `origem.RESERVA_HOTEL` em `campos` (e `confirmarNovo` quando a recepção confirmou que era outra pessoa).

### App do responsável

Nada muda. O cadastro pelo balcão não cria vínculo com o app nem manda aviso; nenhum tipo de notificação novo.

## Pronto quando

- Portal: a gaveta "Nova reserva" tem "Cadastrar novo" no passo do animal (com o porte obrigatório e o responsável da casa ou novo), simula com os dados do formulário, cria numa chamada com `Idempotency-Key`, trata o `RESPONSAVEL_EXISTENTE` com "Usar este cadastro" e "É outra pessoa", e abre a ficha nova pelo `hospedeCadastrado`.
- App do parceiro: o mesmo no passo do animal da reserva.
- "Cadastrar novo" some para quem não tem `paciente.escrever`.
