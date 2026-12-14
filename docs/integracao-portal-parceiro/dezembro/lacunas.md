# Lacunas e perguntas de dezembro

O que os guias não cobrem ou o que o front decidiu sozinho, para o Nicolas confirmar (a regra do
`PLANO.md`, "Como tocar cada card", item 2). Erro da API não se conserta no front: vem para cá e
vira tarefa no Nevo só quando o Luís pedir. As de novembro estão em `../novembro/lacunas.md`.

| # | Card | O quê | Decisão provisória | Tarefa no Nevo |
|---|---|---|---|---|
| D1 | Pedido do Luís (14/12), Mapa do hotel | `GET /parceiro/portal/hotel/mapa` só responde com o animal (`pacienteId` OU `porte` + `especie`, senão 400; a N76 de novembro já registrava o 400 ao abrir), e o Luís pediu "uma opção de limpar filtro que mostra todas as acomodações". A situação de cada acomodação não depende do animal: em `regras/disponibilidade.ts` (`avaliarVaga`), o animal só acrescenta os impedimentos PORTE, ESPECIE e CAPACIDADE. | Com o filtro limpo, o portal pede o mapa com Mini e Cachorro (`ANIMAL_DA_CASA_INTEIRA`, em `components/hotel/reservas/mapa-do-hotel.ts`) e tira esses três impedimentos (`semOsLimitesDoAnimal`). Se a API passar a aceitar o mapa sem animal, só a constante sai. | a criar se ele quiser |
| D2 | Pedido do Luís (14/12), Rotina do hotel | A Rotina lotou depois de alguns dias sem uso da conta (730 no menu, "0 de 534 resolvidas · 508 atrasadas", "600 pendências até o fim do turno+"). Nenhuma tarefa vence: a PENDENTE conta como atrasada por 7 dias, a prancheta manda até 500 atrasadas em toda leitura (a cada 60 s), a passagem de turno dá 409 acima de 600, e "Feito" em tarefa velha grava a hora de agora. | Pedido em `spec-rotina-nao-registrada.md`: a PENDENTE com mais de 12 horas vira `NAO_REGISTRADA` (decisão do Luís) e cada dia vira registro consultável depois, paginado com teto. Até a API mudar, a Rotina do portal recolhe o atraso de mais de 12 horas em uma linha por dia. | a criar se ele quiser |
