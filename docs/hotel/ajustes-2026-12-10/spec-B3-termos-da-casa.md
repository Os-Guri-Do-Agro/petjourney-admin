# B3 · Termos da casa aceitos no pedido de hospedagem

**Pedido do Luís (10/12/2026, funcionalidade nova):** "Adicionar o aceite de termos do próprio
hotel, que o responsável tenha que aceitar ao solicitar uma hospedagem na casa. A casa deve ter o
controle sobre os seus termos."

## O que muda

- A casa escreve os termos dela em "A casa › Termos" (regras da casa, responsabilidades,
  saúde, pertences, cancelamento) e liga ou desliga a exigência do aceite.
- Cada vez que o texto muda, nasce uma versão nova. O pedido guarda a versão aceita.
- Com os termos ligados, o pedido pelo app e pelo link só sai com o aceite ("Li e aceito os
  termos da casa"). A casa vê no pedido e na reserva qual versão foi aceita e quando.

## Contrato

### Casa

`GET /parceiro/portal/hotel/termos` (permissão `hotel.ler`) →

```ts
TermosDaCasaDto {
  ativo: boolean           // exigir o aceite no pedido
  titulo: string           // "Termos de hospedagem" por padrão
  texto: string            // texto simples com quebras de linha, até 20.000 caracteres
  versao: number           // 0: nunca publicado
  publicadoEm: string | null
  publicadoPorNome: string | null
}
```

`PUT /parceiro/portal/hotel/termos` (permissão de editar a casa) com
`{ ativo: boolean; titulo: string; texto: string }`. Devolve o `TermosDaCasaDto`.

- Mudou `titulo` ou `texto`: `versao + 1`, `publicadoEm` agora.
- Só `ativo` mudou: a versão fica.
- `ativo: true` com o texto vazio: 422 `TERMOS_SEM_TEXTO`.
- Título de 3 a 120 caracteres; texto até 20.000: 422 `TERMOS_INVALIDOS`.

`GET /parceiro/portal/hotel/termos/versoes` → `{ versao, titulo, publicadoEm, publicadoPorNome }[]`
(mais nova primeiro) e `GET /parceiro/portal/hotel/termos/versoes/:versao` →
`{ versao, titulo, texto, publicadoEm, publicadoPorNome }`, para ver o que alguém aceitou.

### Pedido (app e link)

`ReservaOnlineDoHotelDto` (app) e a leitura pública do link ganham:

```ts
termos: { versao: number; titulo: string; texto: string } | null // null quando ativo = false
```

`CriarPedidoDeReservaDoAppDto` e `CriarPedidoDeReservaPublicoDto` ganham:

```ts
termosAceitos?: { versao: number }
```

| Erro | Quando |
|---|---|
| 422 `TERMOS_NAO_ACEITOS` | a casa exige e o pedido não trouxe `termosAceitos` |
| 409 `TERMOS_MUDARAM` com `versaoAtual` | a versão aceita não é a atual (o front relê e pede o aceite de novo) |

O aceite guarda: versão, título, hora, canal (`APP` ou `LINK`), quem aceitou (o nome do
responsável) e, só no servidor, o IP e o navegador.

### Leitura do aceite

```ts
AceiteDosTermosDto {
  versao: number
  titulo: string
  aceitoEm: string
  canal: 'APP' | 'LINK'
  aceitoPorNome: string
}
```

- Pedido da casa e reserva da casa: `termos: AceiteDosTermosDto | null`. A reserva copia do pedido
  ao aceitar; a do balcão fica `null`.
- Pedido do responsável no app e leitura pública do pedido: `termos: AceiteDosTermosDto | null`.
- O responsável relê a versão que aceitou: `GET /tutor/hotel/pedidos/:id/termos` →
  `{ versao, titulo, texto }` e, no link, `GET /public/reservas/:token/termos`.

## O que o front já faz (10/12, sem push)

- **Portal, "A casa › Termos":** editor do título e do texto, a chave "Pedir o aceite no pedido",
  a versão em vigor, o histórico das versões e a prévia de como o responsável lê. Se a API ainda
  não tiver a rota (404), a aba não aparece na produção.
- **App do responsável e link:** na conferência do pedido, "Termos da casa" com "Ler os termos"
  (folha com o texto inteiro) e a caixa "Li e aceito os termos da casa", que segura o envio. No
  409 `TERMOS_MUDARAM`, o app relê e avisa "A casa atualizou os termos. Leia de novo antes de
  enviar."
- **Portal e app do parceiro:** "Aceitou os termos (versão 3) em 10 de dez., 14:02, pelo app",
  com "Ler esta versão".

## Aceite

1. A casa escreve os termos e liga a exigência: versão 1.
2. O responsável pede pelo app: não envia sem marcar o aceite; enviado, o pedido no portal mostra
   "Aceitou os termos (versão 1)".
3. A casa muda o texto: versão 2. Um pedido aberto antes, enviado depois, recebe 409
   `TERMOS_MUDARAM` e o app pede o aceite de novo.
4. A casa desliga a exigência: o pedido sai sem o passo dos termos.
