# B8 — O tipo da casa e a casa da reserva, no app do responsável

Ajustes do hotel de 10/12/2026, item 0.0 do app do responsável ("Serviços pet"). Prioridade 3.

## O que o app já faz

"Minhas clínicas" virou "Serviços pet" no app do responsável (commit `f8fbd11c` do app, develop). A
tela junta clínicas e hotéis:

- A lista "Casas" mostra o selo "Clínica", "Hotel" ou os dois.
- A tela da casa abre com as seções "Saúde" (pedir horário, termos, cópia do prontuário) e
  "Hospedagem" (pedir hospedagem, reservas, estadias). Uma casa só de hotel não mostra Saúde e
  fala em "a casa"; uma casa só de clínica não mostra Hospedagem.
- Cada casa diz "N reservas por vir nesta casa".

## O que falta na API

A API não diz o que cada casa oferece, e a reserva não diz de que casa é. Hoje o app deduz pelos
sinais que já tem:

- o pedido de hospedagem pelo slug;
- a reserva pelo nome público do hotel;
- o agendamento pelo id;
- o remédio e o pedido de horário pelo nome.

Sem nenhum sinal, a casa fica sem selo e é tratada como clínica. A comparação pelo nome erra quando
duas casas têm o mesmo nome público ou quando a casa muda o nome.

### 1. O que a casa oferece, na lista das casas do responsável

`GET /tutor/clinica/clinicas` → `ClinicaDoResponsavelDto` (`src/vinculo-clinico/dto/vinculo.dto.ts`)
ganha:

| Campo | Tipo | O que diz |
| --- | --- | --- |
| `modulos` | `('CLINICA' \| 'HOTEL')[]` | O que a casa oferece ao responsável: `CLINICA` quando o parceiro tem o módulo clínico; `HOTEL` quando tem o módulo de hotel. Nunca vazio. |
| `hotelOnline` | `boolean` | A casa recebe pedido de hospedagem pelo app: `ConfiguracaoReservaOnline.ativo`, a mesma condição em que `GET /tutor/hotel/estabelecimentos/:slug/reserva-online` responde em vez do 404. Com `false`, o app não mostra "Pedir hospedagem". |

### 2. De que casa é a reserva

`HotelDaReservaDto` (`src/hotel/reservas/dto/responsavel.dto.ts`), usado nas reservas do
responsável, ganha:

| Campo | Tipo | O que diz |
| --- | --- | --- |
| `parceiroId` | `string` | O mesmo `parceiroId` de `ClinicaDoResponsavelDto`. |
| `slug` | `string \| null` | O slug público da casa, como em `ClinicaDoResponsavelDto.slug`. |

## Critérios de aceite

1. Na conta qa-rafael (dev), `GET /tutor/clinica/clinicas` devolve `modulos` e `hotelOnline` em
   cada casa:
   - a Clínica e Hotel Demo, que tem os dois módulos, vem com `["CLINICA","HOTEL"]`;
   - uma casa sem o módulo de hotel vem com `["CLINICA"]` e `hotelOnline: false`.
2. `GET /tutor/hotel/reservas?quando=PROXIMAS` (e `PASSADAS`) traz `hotel.parceiroId` e
   `hotel.slug` em toda reserva.
3. O contrato (`openapi.json`) publicado com os campos novos, para o app gerar os tipos.

## Depois da API

O app troca a dedução pelos campos novos em `src/features/servicos-pet/casas.ts` (mudança pequena
do front, feita quando o contrato chegar). Até lá, a dedução continua valendo.
