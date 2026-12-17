# D50 — Pacote do titular: `pacoteDisponivel` conta as baixadas

Achado no teste do PJ-74IC3K (16/12/2026), na API de dev.

## O que acontece

Depois das 5 baixadas do pacote de dados do titular, o pedido continua vindo com
`pacoteDisponivel: true`. O portal mostrava "Baixar", e a baixada dava 409
`EXPORTACAO_BAIXADAS_ESGOTADAS`.

A conta está em `src/lgpd-clinica/exportacao/apoio-da-exportacao.ts`, linha 57:

```ts
pacoteDisponivel: !!p.pacoteCaminho && !!p.expiraEm && p.expiraEm.getTime() > agora.getTime(),
```

Ela olha só o arquivo e a validade de 7 dias, e não `p.baixadas` contra `BAIXADAS_MAXIMO` (5).

## Pedido

```ts
pacoteDisponivel:
  !!p.pacoteCaminho && !!p.expiraEm && p.expiraEm.getTime() > agora.getTime() && p.baixadas < BAIXADAS_MAXIMO,
```

Mais um teste: com `baixadas = 5` e o pacote dentro da validade, `pacoteDisponivel` é `false`.

## No portal

Desde o commit `04e05f41` (develop), o portal também conta as baixadas e, com as 5 feitas, oferece
"Gerar de novo" no lugar de "Baixar". Com a correção na API, as duas contas passam a concordar; nada
muda na tela.
