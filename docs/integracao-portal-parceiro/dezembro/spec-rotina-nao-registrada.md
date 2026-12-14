# Spec: tarefa não registrada, dia fechado e histórico da rotina do hotel

**Para:** Nicolas (API) · **De:** Luís (portal) · **Origem:** pedido do Luís em 14/12/2026, com a
Rotina lotada depois de alguns dias sem uso · **Data:** 14/12/2026

As referências de código são do `origin/develop` da API em `a3e33ce` (11/12), caminhos a partir de
`src/hotel/rotina/`.

## 1. O problema

O Luís ficou alguns dias sem usar a conta de demonstração. Em 14/12 a aba Rotina mostrava 730, a
prancheta dizia "0 de 534 resolvidas · 508 atrasadas · 9 medicações atrasadas" e o cartão do turno,
"600 pendências até o fim do turno+". Uma casa de verdade chega no mesmo ponto depois de um fim de
semana sem marcar, ou marcando só parte da rotina (a água, por exemplo).

- **A tarefa nasce sem uso.** O cron de hora em hora (`materializacao.cron.ts`, `25 * * * *`) garante
  hoje e amanhã para todo hóspede HOSPEDADO, use a casa a rotina ou não.
- **Nada vence.** A PENDENTE conta como atrasada por 7 dias (`DIAS_DE_ATRASO`, `regras/rotina.ts:13`)
  e, depois disso, fica PENDENTE para sempre, fora das contagens.
- **A leitura pesa.** A prancheta manda até 500 atrasadas de antes da janela em toda leitura
  (`ATRASO_MAX`, `prancheta.service.ts`). O portal relê a cada 60 s e depois de cada marcação: são
  cerca de 270 KB por leitura. O comentário do `ATRASO_MAX` já mede 8 mil linhas em 7 dias numa casa
  que não marca a água.
- **Os números enganam.** `progresso`, `atrasadas` e `medicacoesAtrasadas` são contados sobre as
  linhas que vieram, já cortadas em 500.
- **O turno trava.** Com mais de 600 pendências, a passagem dá 409 `PASSAGEM_DO_HOTEL_GRANDE_DEMAIS`
  (`turnos-do-hotel.service.ts:37` e `:387`).
- **O registro mente.** "Feito" numa tarefa de 10/12 grava a hora de agora (o `executadaEm` só volta
  12 h, `dto/rotina.dto.ts:100`), e a FEITA entra no boletim do tutor.

## 2. A regra (decisão do Luís, 14/12)

**Tarefa PENDENTE cujo `previstaPara` passou há mais de 12 horas vira `NAO_REGISTRADA`.** É estado
final: sai da prancheta, dos contadores e da passagem de turno, e fica no histórico (seção 4).

- **Por que 12 horas:** é o limite que a API já usa para aceitar o `executadaEm`. Depois dele não há
  como registrar a hora verdadeira, então a tarefa deixa de ser trabalho e passa a ser fato.
- **Por que um estado novo, e não SUSPENSA:** a auditoria da E7-05a (MÉDIO 1, comentário em
  `materializacao.service.ts:257-261`) vetou reescrever o esquecimento como suspensão, porque
  apagaria que a tarefa era devida. `NAO_REGISTRADA` diz exatamente isso, e o nome já existe,
  calculado, na passagem de turno (`turnos-do-hotel.service.ts:240-246`).
- **"Atrasada" continua leitura**, como diz o schema: vale da hora prevista até 12 horas depois.
- **Remédio não some em silêncio.** A dose que vence entra numa contagem própria
  (`medicacoesNaoRegistradas`) no resumo do dia e num contador do `GET /parceiro/portal/pendencias`
  (últimos 7 dias), que leva ao dia dela. Se você preferir uma ocorrência automática, também serve:
  a exigência é que alguém veja. O boletim conta a dose `NAO_REGISTRADA` como não registrada, nunca
  como dada.

### 2.1 Como vencer (sugestão)

- **No cron que já roda de hora em hora**, por hospedagem, na transação curta que ele já abre:
  `UPDATE "TarefaDoHotel" SET status = 'NAO_REGISTRADA' WHERE hospedagemId = $1 AND status = 'PENDENTE'
  AND "previstaPara" < now() - interval '12 hours'`, com um evento `NAO_REGISTRADA` em
  `EventoDeTarefaDoHotel` (só recebe linhas novas) para a trilha. O índice parcial
  `TarefaDoHotel_pendente_idx` já cobre a busca.
- **As pendentes de estadias encerradas** também vencem. Hoje ficam PENDENTE para sempre, só fora
  das contagens pelo filtro de HOSPEDADO.
- **Gatilho `pj_tarefa_do_hotel_transicao`:** PENDENTE → `NAO_REGISTRADA` já passa hoje (cai no
  `RETURN NEW`). Falta torná-la final, como a SUSPENSA: `IF OLD.status = 'NAO_REGISTRADA' AND NEW IS
  DISTINCT FROM OLD THEN RAISE`.
- **Migração:** o enum `StatusTarefa` ganha `NAO_REGISTRADA`. O primeiro passe vence o acumulado em
  lotes: na demonstração são cerca de 725; numa casa grande, milhares.
- Calcular na leitura em vez de gravar também funcionaria, mas espalha a regra por toda consulta
  (prancheta, contadores, turno, boletim, histórico). Gravar é mais simples de manter.

## 3. Prancheta, contadores e turno

- **Prancheta:** o atraso de antes da janela passa a ser só o das últimas 12 horas, sem mudar a
  consulta: o resto já venceu. O `ATRASO_MAX` fica como guarda. `atrasadas` e `medicacoesAtrasadas`
  passam a ser contados no banco, e não sobre as linhas que vieram.
- **`GET /parceiro/portal/pendencias` › `tarefasAtrasadas`:** só as PENDENTES atrasadas, isto é, até
  12 horas.
- **Turno:** a passagem conta só o que ainda é trabalho. A não registrada do turno aparece no resumo
  da passagem, como hoje, agora lida do estado gravado. O 409 por tamanho deixa de acontecer por
  atraso antigo.
- **`DIAS_DE_ATRASO`** (7) deixa de ser o piso das contagens; a navegação da prancheta (hoje − 7 a
  hoje + 2, 400 `PRANCHETA_DIA_INVALIDO`) continua como está.

## 4. O histórico

Pedido do Luís: "cada dia realmente virar um registro onde o usuário pode consultar depois, em um
paginado com limite para não lotar o banco".

O dia não é uma cópia das tarefas: elas já são o registro. O que falta é ler por dia, com teto
em cada página. O índice `TarefaDoHotel_parceiroId_previstaPara_id_idx` já serve às três rotas.

### 4.1 Lista de dias

```
GET /parceiro/portal/hotel/rotina/dias?parceiroId=<id>&antesDe=2026-12-14&limite=30
```

- `antesDe` (opcional, `AAAA-MM-DD` na parede da casa): os dias anteriores a ele, do mais recente
  para trás. Padrão: hoje (o dia de hoje está na prancheta).
- `limite`: de 1 a 31, padrão 30. Acima disso, 400.
- Só entram os dias com tarefa.

Resposta, no envelope de sempre:

```json
{
  "dias": [
    {
      "dia": "2026-12-13",
      "animais": 17,
      "total": 512,
      "feitas": 0,
      "naoFeitas": 0,
      "naoRegistradas": 498,
      "suspensas": 14,
      "pendentes": 0,
      "medicacoesNaoRegistradas": 9
    }
  ],
  "proximo": "2026-11-13"
}
```

- `naoFeitas` = RECUSADA + PULADA.
- `pendentes`: o dia de ontem ainda pode ter tarefa no prazo de 12 horas. O portal mostra esse dia
  como "fechando".
- `proximo`: o `antesDe` da página seguinte (o último dia desta), ou `null` no fim.

### 4.2 Um dia

```
GET /parceiro/portal/hotel/rotina/dias/2026-12-10?parceiroId=<id>
```

O resumo do dia (os mesmos campos de 4.1) e uma linha por animal:
`{ hospedagemId, pacienteNome, especie, acomodacaoNome, total, feitas, naoFeitas, naoRegistradas,
medicacoesNaoRegistradas }`. O número de animais de um dia já é limitado pela casa
(`HOSPEDES_NA_PRANCHETA_MAX`). Dia sem tarefa: 200 com as contagens zeradas e a lista vazia.

### 4.3 As tarefas de um dia

```
GET /parceiro/portal/hotel/rotina/dias/2026-12-10/tarefas?parceiroId=<id>&hospedagemId=<id>&status=NAO_REGISTRADA&cursor=<id>&limite=50
```

- `hospedagemId`, `status` e `kind`: filtros opcionais.
- `limite`: de 1 a 100, padrão 50. Acima disso, 400.
- Ordem: `previstaPara`, depois `id`. `cursor` é o `id` da última linha da página anterior, que
  continua estável quando entra linha nova.
- Cada tarefa: `id, kind, descricao, previstaPara, status, executadaEm, registradaEm, executadaPor`
  (o nome), `motivo, observacao, hospedagemId, pacienteNome`. Os instantes vêm em ISO com o offset
  da casa, como na prancheta.
- Resposta: `{ "tarefas": [...], "proximo": "<cursor>" | null }`.

### 4.4 Regras comuns

| Regra | Comportamento |
|---|---|
| Quem pode | `hotel.ler`, como a prancheta. |
| Parceiro | Só as tarefas do parceiro do contexto (`?parceiroId=`). |
| Dinheiro | Nenhum. |
| Limite de requisições | O mesmo das leituras da rotina (`rotina-apoio.ts`). |
| Desempenho | A lista de 31 dias agrega no máximo 31 dias de uma casa. Se a medição mostrar lentidão, gravar um resumo por casa e por dia quando o dia fecha (uma linha por dia, tabela pequena). |

## 5. Guarda dos dados

- **O detalhe das tarefas fica.** É a prova do cuidado, e o volume é pequeno para o banco: centenas
  de linhas por dia numa casa média.
- **Se um dia pesar,** o detalhe antigo dos tipos que não são de saúde (AGUA, HIGIENE, PASSEIO,
  RECREACAO) pode ser arquivado depois de alguns meses, mantendo as contagens do dia.
- **Medicação fica fora de qualquer arquivamento:** é registro de saúde, com prazo de guarda a
  confirmar.

## 6. Testes sugeridos (API)

1. PENDENTE com `previstaPara` em agora − 12 h − 1 min: o cron a vence (`NAO_REGISTRADA`, com evento).
   Em agora − 11 h 59 min, continua PENDENTE (atrasada).
2. `NAO_REGISTRADA` não se marca nem se desfaz: o gatilho recusa.
3. Medicação vencida entra em `medicacoesNaoRegistradas`, no dia e no contador das pendências.
4. Prancheta depois de 3 dias sem marcar: o atraso só traz as últimas 12 horas, e `atrasadas` bate
   com o COUNT.
5. Passagem de turno depois de 3 dias sem marcar: sem 409.
6. `GET .../rotina/dias?limite=32`: 400. Duas páginas com `limite=2` e o `proximo`: nenhum dia
   repetido nem pulado.
7. `GET .../dias/:dia/tarefas`: o mesmo com o `cursor`; `limite=101`: 400.
8. Outro parceiro não vê os dias nem as tarefas.
9. O primeiro passe da migração, repetido, não muda nada.

## 7. O que muda no portal

- **Já agora, sem esperar a API (14/12):** a Rotina separa o atraso de mais de 12 horas da lista
  "Para agora" e o resume, por dia, em uma linha recolhida. A lista fica com o que ainda dá para
  fazer.
- **Com a API:** a linha recolhida some, porque o atraso velho não vem mais. Os contadores do menu
  ficam pequenos e certos, e a Rotina ganha "Dias anteriores", com 4.1, 4.2 e 4.3.

## 8. Fora deste pedido

- **Baixa em lote:** com o vencimento automático, ninguém precisa dar baixa em nada.
- **Arquivar detalhe antigo (seção 5):** só se o volume pedir.
- **Mudar o horizonte de criação (hoje e amanhã):** fica como está.
