# Hotel no perfil de parceiro do app (04/12/2026)

## O pedido

Em 04/12, depois dos cards do hotel de dezembro, o Luís pediu: "tem que por o hotel para o lado do
parceiro também no app".

Até aqui, o app tinha o hotel só do lado do responsável:
- Minhas reservas;
- Pedir hospedagem;
- Boletim.

No perfil de parceiro, o app tinha a Clínica e o Portal, mas o hotel tinha ficado fora da paridade de
novembro, porque estava pausado.

O molde é a Clínica do parceiro no app: os mesmos padrões de tela, de ganchos e de textos. O
conteúdo é o hotel do portal: as mesmas rotas `/parceiro/portal/hotel/*`, as mesmas regras e as
mesmas permissões. Formulário vira tela com passos, e não gaveta.

## Onde mora no app

| O que | Onde |
|---|---|
| Serviços (um por serviço do portal, com os mesmos nomes) | `services/parceiro/hotel/*.ts` |
| Ganchos, menu e regras sem tela | `src/features/parceiro/hotel/` |
| Telas | `app/screens/parceiro/hotel/` |
| Textos | `parceiroHotel.*` nos 6 idiomas |

A entrada é o atalho "Hotel" na grade da home do parceiro, ao lado da Clínica, e a linha "Hotel" no
menu. Os dois aparecem só com o módulo Hotel lendo e com alguma tela liberada (`hotel.ler`, ou
`hotel.faturamento` para o Resumo).

## A tela Hotel

A tela Hotel junta o dia e o menu, como a Clínica. O dia é o Hoje do portal:
- quem chega hoje;
- quem está na casa;
- quem sai hoje;
- o que pede ação.

Embaixo ficam as áreas, as mesmas três do menu do portal:

| Área | Telas |
|---|---|
| Vender | Mapa, Reservas, Lista de espera, Pedidos |
| Dia a dia | Rotina (prancheta do turno), Hóspedes |
| A casa | Acomodações e configuração, Rotina padrão, Resumo |

## Fases

| # | Fase | Telas | Situação |
|---|---|---|---|
| 0 | Base | os serviços, ganchos, menu, a tela Hotel com o dia, a área, a entrada na home e no menu | feita: app `ba2da30e` e `3e981697` |
| 1 | Reservas | lista, detalhe, nova, editar, cancelar, não compareceu, pagamento com a forma, comprovantes e dispensas, autorizados | feita: `13072d72` |
| 1b | Vender | mapa, lista de espera, pedidos de hospedagem, reserva online | feita: `d7805cc1` |
| 2 | Estadia | check-in, check-out com a forma, mudar de baia, hóspedes, a estadia (pertences, serviços, fotos, medicação, cuidados) | feita: `0858de81`, `1ef03b93` |
| 3 | Rotina | prancheta, marcar tarefa, ronda, turno (assumir e passar), ocorrências e contato, diário, boletins | feita: `306767a9` |
| 4 | A casa | acomodações, tipos, tarifas, temporadas, serviços, exigências, política, rotina padrão, resumo | feita: `3bf950a0` |

Do portal, fica fora por enquanto o botão "Conta" da reserva (PJ-X74AAK). Ele abre a conta da reserva
no financeiro, e o app ainda não tem o financeiro do parceiro. O pagamento com a forma (PJ-OJJOMM)
entra, porque usa só o caixa, as maquininhas e as contas.

## O que a base decidiu

- **Pendências.** A API manda nove contadores do hotel. Cada um leva à tela onde se resolve:
  - a ligação da ocorrência, a rotina parada e as tarefas atrasadas levam à Rotina;
  - o boletim retido e o hóspede atrasado levam aos Hóspedes;
  - o pedido de reserva leva aos Pedidos;
  - a reserva sem o sinal, a chegada sem a documentação e a reserva cancelada pelo app levam às
    Reservas.

  O selo de cada área soma as telas dela, e o da home soma todas.
- **O portal não tem texto** para `reservasPendentesDeSinal`, `chegadasSemDocumentacao`,
  `hospedesAtrasados`, `pedidosDeReserva` e `reservasCanceladasPeloApp`: lá elas caem em "1
  pendência". No app elas têm nome.
- **Foto do cartão.** O cartão do dia usa a foto que o hóspede já traz (`fotoUrl`). A chegada fica
  com o ícone. Nenhuma tela do hotel lê a ficha da Clínica, que pede outra permissão (o cuidador
  levava 403).
- **Rotas das fases.** A reserva e a estadia ainda não existem: a tela Hotel abre as duas pela rota
  em texto. Quando a fase criar a tela, a rota volta a ser tipada.
- **Rotas tipadas sem o Metro.** O `.expo/types/router.d.ts` se regenera com o gerador do
  expo-router (`getTypedRoutesDeclarationFile`), sem subir o app.

## O que as fases deixaram

- **Duas formas de pagamento.** A reserva (`reservas/FormaDoPagamento.tsx`) e o check-out
  (`estadia/FormaDoPagamento.tsx`) têm cada um a sua. As regras são quase as mesmas, mas as props, os
  textos e o tratamento de erro diferem. As duas foram testadas até o fim na API de dev. Juntar é uma
  refatoração que pede refazer os dois pagamentos com dados novos: fica para depois.
- **Serviço repetido.** A reserva leva cada serviço uma vez só (`SERVICO_INVALIDO/REPETIDO`).
  "Acrescentar serviço" oferecia o que já estava na reserva, no app e no portal. Corrigido nos dois:
  app `1ef03b93`, portal `edb4396`.
- **Lacunas da API** (anotadas pelas fases, sem mudança no app):
  - não existe `GET /espera/:id`, e o `POST /espera` não aceita `Idempotency-Key`;
  - a lista de reservas não busca por texto, e a busca vai pelo animal, que pede `paciente.ler`: sem
    essa permissão, o cuidador não acha o animal para a nova reserva;
  - o `OcorrenciaDoHotelDto` não traz o nome do pet;
  - o "não compareceu" só é aceito depois que termina o dia da entrada (antes, 409);
  - o PUT da política marca `padrao: false` mesmo sem mudar nada, e nada volta ao padrão do sistema;
  - desfazer a rotina padrão cria uma versão nova, e nada volta à rotina inicial;
  - o serviço da casa não tem DELETE (só sai de venda).
- **Portal corrigido no caminho** (`7508869`, `edb4396` e o commit da rotina e da planta): as cinco
  pendências sem texto, o serviço repetido, o motivo do item recusado na rotina padrão e o corredor só
  com acomodações paradas.
- **No navegador** (app-web), as abas dos Pedidos ficam cortadas ("Penden…"). No aparelho, o
  `adjustsFontSizeToFit` diminui a letra.

## Como testar

- O app roda no navegador pelo `petjourney-app-web`, contra a API de dev.
- A conta é a `portal-demo@petjourney.test`: DONO da Clínica e Hotel Demo, com o Hotel ligado.
- O cuidador se testa trocando por um tempo a função do membro `qa-vacina-enfermagem`.
- O app só tem o tema claro: conferir os 6 idiomas.
- Commit no develop do app, só com os arquivos do hotel: a pasta tem trabalho de outra sessão (os
  requisitos da Clínica e os locales). Nada de push até o Luís pedir.
