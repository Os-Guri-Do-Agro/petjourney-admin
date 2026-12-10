# B6 · Reservas do responsável: Próximas e Passadas pelo estado, e a ligação com a hospedagem

**Achados do teste do Luís (10/12/2026, itens 5.6 e 16.5/16.6):**

- "A ordem da lista de reservas está muito ruim (...) organizar por data, da mais próxima para a
  mais distante." No print, "Próximas" mostra cinco reservas canceladas no meio das vivas.
- Fluxo 14, passo 6: a reserva encerrada no check-out continua em "Próximas", e "Passadas" não a
  mostra até passar a saída prevista.
- "Esses dois fluxos (Hospedagem e Reservas de hotel) deveriam ter botões para se conectarem no
  app, para não ter que sempre fazer dois caminhos diferentes."

## Como é hoje

`GET /tutor/hotel/reservas?quando=PROXIMAS|PASSADAS` separa só pela `saidaPrevista`: PROXIMAS é
`saidaPrevista > agora` em qualquer estado (entra a CANCELADA e a ENCERRADA antes da hora);
PASSADAS é `saidaPrevista <= agora`.

A reserva do responsável (`ReservaDoResponsavelDto`) não diz qual é a hospedagem dela, e a
hospedagem do app (`HospedagemDoAppDto`) não diz qual é a reserva.

## Contrato

**1. PROXIMAS:** só `PENDENTE`, `CONFIRMADA` e `HOSPEDADO` (a hospedada com a saída atrasada
continua aqui), por `entradaPrevista` crescente.

**2. PASSADAS:** `ENCERRADA`, `CANCELADA` e `NAO_COMPARECEU`, em qualquer data, mais a viva
cuja saída prevista já passou. Ordem: a mais recente primeiro, pela data em que terminou
(`encerradaEm`, `canceladaEm` ou `saidaPrevista`).

**3.** `ReservaDoResponsavelDto` ganha:

```ts
hospedagemId: string | null // quando a reserva virou estadia (HOSPEDADO ou ENCERRADA)
terminouEm: string | null   // ISO: check-out, cancelamento ou não comparecimento
```

**4.** `HospedagemDoAppDto` ganha `reservaId: string | null`.

## O que o front já faz (10/12, sem push)

- A lista do app separa pelo estado mesmo antes da API: as reservas canceladas, encerradas e
  sem comparecimento saem de "Próximas" e entram em "Passadas". Agrupa por mês, com a data em
  destaque, da mais próxima para a mais distante.
- "Ver as notícias da estadia" na reserva e "Ver a reserva" na hospedagem. Sem os ids, o app
  liga pela combinação pet + hotel + datas. Com `hospedagemId` e `reservaId`, liga pelo id.

## Aceite

1. Uma reserva cancelada para janeiro aparece em "Passadas", não em "Próximas".
2. O check-out antecipado leva a reserva para "Passadas" na hora.
3. A reserva hospedada traz `hospedagemId`, e a hospedagem traz `reservaId`.
