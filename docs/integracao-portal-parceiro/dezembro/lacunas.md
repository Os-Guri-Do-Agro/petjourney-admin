# Lacunas e perguntas de dezembro

O que os guias não cobrem ou o que o front decidiu sozinho, para o Nicolas confirmar (a regra do
`PLANO.md`, "Como tocar cada card", item 2). Erro da API não se conserta no front: vem para cá e
vira tarefa no Nevo só quando o Luís pedir. As de novembro estão em `../novembro/lacunas.md`.

| # | Card | O quê | Decisão provisória | Tarefa no Nevo |
|---|---|---|---|---|
| D1 | Pedido do Luís (14/12), Mapa do hotel | `GET /parceiro/portal/hotel/mapa` só responde com o animal (`pacienteId` OU `porte` + `especie`, senão 400; a N76 de novembro já registrava o 400 ao abrir), e o Luís pediu "uma opção de limpar filtro que mostra todas as acomodações". A situação de cada acomodação não depende do animal: em `regras/disponibilidade.ts` (`avaliarVaga`), o animal só acrescenta os impedimentos PORTE, ESPECIE e CAPACIDADE. | Com o filtro limpo, o portal pede o mapa com Mini e Cachorro (`ANIMAL_DA_CASA_INTEIRA`, em `components/hotel/reservas/mapa-do-hotel.ts`) e tira esses três impedimentos (`semOsLimitesDoAnimal`). Se a API passar a aceitar o mapa sem animal, só a constante sai. | a criar se ele quiser |
