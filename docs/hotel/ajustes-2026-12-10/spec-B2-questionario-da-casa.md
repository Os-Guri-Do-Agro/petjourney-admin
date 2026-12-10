# B2 · Questionário da casa antes do pedido de hospedagem

**Pedido do Luís (10/12/2026, funcionalidade nova):** "Adicionar questionário pré-solicitação da
hospedagem, vinculado à hospedagem, visando adiantar toda a prestação do serviço. Seria
interessante a própria casa gerenciar as perguntas, que podem ser de sim/não, numérica ou de
texto livre."

## O que muda

- A casa monta, em "A casa › Questionário", as perguntas que quer ver respondidas antes de
  aceitar um pedido (ex.: "Convive bem com outros animais?", "Quantas refeições por dia?",
  "Tem medo de trovão ou fogos?").
- O responsável responde ao pedir a hospedagem, no app e no link.
- As respostas ficam no pedido e passam para a reserva quando a casa aceita. A casa as vê no
  pedido, na reserva e na estadia.

## Contrato

### Casa

`GET /parceiro/portal/hotel/questionario` (permissão `hotel.ler`) →

```ts
QuestionarioDaCasaDto {
  perguntas: PerguntaDaCasaDto[] // ativas e inativas, na ordem
  atualizadoEm: string | null
  atualizadoPorNome: string | null
}

PerguntaDaCasaDto {
  id: string
  texto: string            // 3 a 200 caracteres
  tipo: 'SIM_NAO' | 'NUMERO' | 'TEXTO'
  obrigatoria: boolean
  ajuda: string | null     // até 200: a dica sob a pergunta
  unidade: string | null   // só NUMERO, até 20 ("kg", "vezes ao dia")
  minimo: number | null    // só NUMERO
  maximo: number | null    // só NUMERO (maximo >= minimo)
  ativa: boolean
}
```

`PUT /parceiro/portal/hotel/questionario` (permissão de editar a casa, a mesma da política) com
`{ perguntas: (Omit<PerguntaDaCasaDto, 'id'> & { id?: string })[] }`, na ordem desejada. Sem `id`
é pergunta nova. Pergunta que some da lista é apagada. Devolve o `QuestionarioDaCasaDto`.

- Até 20 perguntas ativas (422 `QUESTIONARIO_GRANDE_DEMAIS`).
- Campos fora da regra: 422 `QUESTIONARIO_INVALIDO` com `detalhes: { indice, campo }[]`.
- Mudar ou apagar uma pergunta não mexe no que já foi respondido (a resposta guarda uma cópia).

### Pedido (app e link)

O `ReservaOnlineDoHotelDto` do app (`GET /tutor/hotel/estabelecimentos/:slug/reserva-online`) e
a leitura pública do link (`GET /public/estabelecimentos/:slug/hotel`) ganham:

```ts
questionario: PerguntaDoPedidoDto[] // só as ativas, na ordem; [] quando a casa não tem

PerguntaDoPedidoDto {
  id: string
  texto: string
  tipo: 'SIM_NAO' | 'NUMERO' | 'TEXTO'
  obrigatoria: boolean
  ajuda: string | null
  unidade: string | null
  minimo: number | null
  maximo: number | null
}
```

`CriarPedidoDeReservaDoAppDto` (`POST /tutor/hotel/pedidos`) e `CriarPedidoDeReservaPublicoDto`
(`POST /public/estabelecimentos/:slug/hotel/pedidos`) ganham:

```ts
respostas?: { perguntaId: string; valor: boolean | number | string }[]
```

| Erro | Quando |
|---|---|
| 422 `QUESTIONARIO_INCOMPLETO` com `perguntaIds` | falta resposta a uma pergunta obrigatória |
| 422 `RESPOSTA_INVALIDA` com `perguntaId` | tipo errado, número fora de `minimo`/`maximo`, texto vazio ou acima de 500 |
| 409 `QUESTIONARIO_MUDOU` | `perguntaId` que não existe ou não está ativa (o front relê a casa e pede de novo) |

As respostas valem para o pedido inteiro, mesmo com mais de um animal. A casa escreve a pergunta
pensando nisso ("Algum deles toma remédio?").

### Leitura das respostas

```ts
RespostaDoPedidoDto {
  perguntaId: string
  texto: string          // cópia do texto no momento da resposta
  tipo: 'SIM_NAO' | 'NUMERO' | 'TEXTO'
  unidade: string | null
  valor: boolean | number | string | null // null: pergunta opcional sem resposta
}
```

- Pedido da casa (`GET /parceiro/portal/hotel/pedidos/:id`): `respostas: RespostaDoPedidoDto[]`.
- Reserva da casa (`GET /parceiro/portal/hotel/reservas/:id`): `respostas: RespostaDoPedidoDto[]`,
  copiadas do pedido quando a casa aceita. Reserva do balcão: `[]`.
- Estadia (`GET /parceiro/portal/hotel/hospedagens/:id`): as mesmas `respostas` da reserva.
- Pedido do responsável no app (`PedidoDeReservaDoResponsavelDto`) e a leitura do pedido pelo
  link: `respostas`, para ele ver o que respondeu.

## O que o front já faz (10/12, sem push)

- **Portal, "A casa › Questionário":** a lista de perguntas, com acrescentar, editar, mudar a
  ordem, desligar e apagar; a prévia de como o responsável vê. Se a API ainda não tiver a rota
  (404), a aba não aparece na produção.
- **App do responsável e link:** o passo "Perguntas da casa" no pedir hospedagem, quando
  `questionario` vier com perguntas; sim/não em dois botões, número com a unidade, texto livre.
- **Portal e app do parceiro:** as respostas no pedido, na reserva e na estadia, quando a API
  mandar `respostas`.

## Aceite

1. A casa cria três perguntas (sim/não obrigatória, número com "vezes ao dia", texto opcional).
2. O responsável pede pelo app: o passo das perguntas aparece e não deixa enviar sem a
   obrigatória.
3. No portal, o pedido mostra as três respostas; ao aceitar, a reserva e depois a estadia também.
4. A casa muda o texto de uma pergunta: o pedido antigo continua mostrando o texto antigo.
5. Pedido com `perguntaId` desligada no meio do caminho dá 409 `QUESTIONARIO_MUDOU`.
