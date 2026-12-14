# Handoff: plano de acompanhamento crônico

Spec: `docs/specs/2026/q4/q4-3/plano-de-acompanhamento-cronico.md` (D1 a D17). Contrato: `contrato/openapi.json` (tags `parceiro-portal` e `tutor-clinica`). Datas-alvo são **datas civis** da clínica (`AAAA-MM-DD`); instantes vêm com o offset da clínica.

> **Mudou em 11/12 (reauditoria):**
> - **Reativar o plano.** Quando a anulação de um atendimento devolve um passo e o plano não pôde voltar a ativo (`NAO_REABRIU_*` no histórico), o plano fica `CONCLUIDO` com um passo aberto. O plano agora traz `reativarPeloPassoId` (o id desse passo; `null` nos outros casos). Mostre o aviso "Este plano foi concluído, mas o passo <tipo> voltou a ficar aberto porque o atendimento que o concluiu foi anulado" e o botão **"Reativar plano"**, que chama `POST planos/passos/{reativarPeloPassoId}/reabrir` (sem corpo). Se couber, o plano volta a `ATIVO` e o passo segue aberto (para agendar ou concluir). Se não couber, o mesmo 409 do reabrir: `PLANO_JA_VIVO_DO_MODELO` com `planoId` ("já existe um plano deste modelo em andamento: abra-o ou cancele-o primeiro"), `PLANOS_DEMAIS_DO_PACIENTE` ou `PLANO_PACIENTE_INDISPONIVEL`. Nada muda no 409.
> - **O pedido de exame sempre grava.** Se a ligação automática ao passo falhar por um erro interno, o pedido de exame é criado mesmo assim e o passo fica `PENDENTE`: o veterinário liga à mão com `vincular-pedido`. Nada muda nas rotas dos exames.
> - **Concluir a pesagem** pode devolver 409 `PLANO_ALTERADO` (com `versaoAtual`) quando o paciente acabou de ser mesclado em outro: recarregue o plano e tente de novo.
> - Os tipos da vacinação mudaram de nome no contrato (`ClienteResumoDaVacinacaoDto`, `ClinicaResumoDaVacinacaoDto`): regere os tipos (guia da E4).
>
> **Mudou em 10/12 (rodada da auditoria e decisão do gerente sobre o exame):**
> - `POST planos/passos/:id/pedir-exame` **saiu**. O exame do passo se pede **no atendimento** (a tela de pedido de exame que já existe); o pedido liga sozinho o passo de exame da janela, ou o veterinário liga à mão com `POST planos/passos/:id/vincular-pedido` (abaixo).
> - `vincular-agendamento` responde **só agenda** (`PassoNaAgendaDto`), não mais o plano. Só aceita horário no período do passo.
> - O schema do plano se chama `PlanoDeAcompanhamentoDto` (o nome `PlanoDto` volta a ser só o das metas do estoque). Regere os tipos.
> - `rotulo` pode vir `null`: o app mostra o rótulo padrão "Plano de acompanhamento" no idioma de quem lê. Campo novo `rotuloNoApp` (o que o responsável vai ler).
> - `semCanalNoApp` fica `true` também quando o plano não está liberado ao responsável de agora. `liberado` ganhou `valeParaOVinculoAtual`.

## O que a tela faz (em linguagem simples)

- **No portal (clínica):** o paciente com doença renal, diabetes ou otite recorrente não volta "em 30 dias" uma vez: volta em 15 dias, faz exame em 30, pesa todo mês e reavalia a medicação em 90. O veterinário monta isso uma vez como **modelo** (da clínica ou só dele) e, no atendimento (ou na ficha do paciente), cria o **plano**: uma lista de **passos**, cada um com tipo, data-alvo e tolerância. O plano nasce em **rascunho**, o veterinário **ativa**, pode **pausar** (internado, viagem) e **retomar** confirmando as datas, ou **cancelar** com motivo. Quando todos os passos são feitos ou dispensados, o plano **conclui sozinho**.
- **Os passos se fecham sozinhos quando dá:** o retorno agendado pela agenda conclui quando o atendimento é finalizado; a consulta finalizada dentro da janela conclui o retorno mais antigo; a pesagem conclui com o peso aferido no atendimento; o **exame de controle** conclui quando os exames do passo têm resultado final no pedido de exame ligado a ele (o pedido feito no atendimento liga sozinho; o cancelado solta). O que não fecha sozinho, o veterinário conclui à mão (pesagem com o peso, reavaliação com a decisão, exame sem pedido). Errou? **Reabrir** em até 7 dias de quando o plano fechou o passo.
- **A recepção** vê a lista **"a agendar"** (retornos do plano sem horário, até 7 dias à frente ou já vencidos), sem diagnóstico, e marca o horário dali.
- **O responsável só vê o plano depois que o veterinário libera** ("Liberar ao responsável"). No app aparecem o **rótulo** que o veterinário escreveu (ex.: "Acompanhamento renal") ou, se ele não escreveu, **"Plano de acompanhamento"** no idioma de quem lê; os próximos passos e os três últimos feitos. **O diagnóstico e o nome do modelo nunca vão ao app.** A tela de liberar mostra "O responsável vai ler: <`rotuloNoApp`>" com um atalho para editar o rótulo antes de liberar.
- **Lembretes:** o app avisa o responsável 3 dias antes de cada passo e quando ele atrasa (passou a tolerância), sempre às 10h da clínica, sem dizer o tipo do passo nem o diagnóstico. A equipe recebe "passo vencido" e vê os contadores.
- Copy: sem "tutor" em português (use "responsável"), sem travessão.

## Quem vê o quê (portal)

| Tela / ação | Permissão |
|---|---|
| Modelos da clínica (`/clinica/planos-modelo`) | `catalogo.gerir` (DONO, GESTOR) |
| Meus modelos | `prontuario.escrever` (veterinário com CRMV) |
| Ler o plano inteiro (com o diagnóstico copiado), histórico | `prontuario.ler` |
| Criar, ativar, editar, pausar, retomar, cancelar, concluir, dispensar, reabrir, ligar o pedido de exame | `prontuario.escrever` (CRMV; DONO sem CRMV leva 403) |
| Agendar o retorno, ligar um horário existente | `agenda.escrever` (a resposta é só de agenda: a recepção não lê o plano) |
| Lista "a agendar" | `agenda.ler` |
| Liberar e retirar do app | `resumo.liberar` (CRMV e o selo, o mesmo do resumo do atendimento) |

Sem a permissão, 403 `SEM_PERMISSAO` (esconda o botão). Módulo CLINICA. Destinos do menu: `clinica.planos` (os planos e a lista "a agendar") e `clinica.planos-modelo`.

## Portal: rotas (`/parceiro/portal/clinica`, `?parceiroId=` quando o usuário tem mais de um parceiro)

### Modelos

| Método e rota | O que faz |
|---|---|
| `GET planos-modelo` / `GET meus-planos-modelo` (`?arquivados=true`) | Lista (com `passosNoPlano`: quantos passos o modelo vira) e os limites (100 da clínica, 30 por profissional). |
| `POST planos-modelo` / `POST meus-planos-modelo` | Cria. `nome` (1 a 80), `especies`, `diagnosticoCodigo` (liga o modelo à sugestão), `descricao` (até 300), `passos` (até 12). |
| `PATCH .../:id` `{ versao, ... }` | Edita com versão otimista (409 `PLANO_MODELO_ALTERADO`). |
| `POST .../:id/duplicar`, `/arquivar`, `/desarquivar`, `PUT planos-modelo/ordem` | Como os modelos de prontuário. |
| `GET pacientes/:id/planos-modelo?atendimentoId=` | Os modelos usáveis para o paciente (espécie), com `sugerido` pelo diagnóstico do atendimento. **A sugestão é só destaque: quem decide é o veterinário.** |

Passo do modelo: `{ kind, ancora?, diasApos, toleranciaDias?, repeteACadaDias?, repeticoes?, exameIds?, instrucao? }`.
- `kind`: `RETORNO`, `EXAME_DE_CONTROLE` (1 a 8 `exameIds` do catálogo), `PESAGEM`, `REAVALIACAO_DE_MEDICACAO`.
- `ancora`: `INICIO_DO_PLANO` (padrão) ou `PASSO_ANTERIOR` (dias depois de o anterior ser feito: nasce **sem data**).
- `toleranciaDias`: 0 a 30 (padrão 7), dias **depois** da data-alvo.
- `repeteACadaDias` + `repeticoes` (os dois ou nenhum): "pesar todo mês por 6" vira 6 passos. O plano tem no máximo **60 passos** (400 `PLANO_PASSOS_DEMAIS`).
- `instrucao` (até 300): **vai ao responsável** no app (ex.: "Venha em jejum de 8 horas").

### Plano

| Método e rota | O que faz |
|---|---|
| `POST atendimentos/:id/plano` | Cria em RASCUNHO do atendimento (`modeloId`, `versaoDoModelo`, `rotulo` opcional, `iniciadoEm`, `diagnosticoId` do atendimento, ou `passos` à mão). Sem `rotulo`, o plano fica com `rotulo: null` e o app lê o padrão (nunca o nome do modelo). Aceita `Idempotency-Key`. |
| `POST pacientes/:id/planos` | O mesmo sem atendimento (o crônico que veio de outro sistema): `diagnosticoTexto`, `diagnosticoCodigo`. |
| `GET pacientes/:id/planos?cursor=` | Os planos do paciente (resumo: `rotulo`, `rotuloNoApp`, próximo passo, abertos, `liberado`, `semCanalNoApp`). |
| `GET planos/:id` | O plano inteiro: `rotulo` (pode ser `null`), `rotuloNoApp`, passos em ordem com `situacao` (`PROXIMO`, `NO_PRAZO`, `ATRASADO`, `AGENDADO`, `FEITO`, `DISPENSADO`), `fimDoPrazo`, `agendamento`, `pedidoDeExameId`, `reabrirAte`, `semCanalNoApp`, `liberado` (`{ em, porProfissionalNome, valeParaOVinculoAtual }`), `origemAnulada`, `reativarPeloPassoId` (11/12: o passo aberto de um plano concluído; veja "Reativar o plano"). |
| `GET planos/:id/eventos?cursor=` | O histórico (quem, quando, data antes e depois; `peloSistema` quando foi a agenda, o atendimento, o óbito). |
| `PATCH planos/:id` `{ versao, rotulo?, iniciadoEm?, datas?, dispensar?, adicionarPassos? }` | Edita (só RASCUNHO, ATIVO ou PAUSADO). `rotulo: null` volta ao rótulo padrão do app. Mudar a data zera os lembretes daquele passo. |
| `POST planos/:id/ativar` `{ versao }` | RASCUNHO para ATIVO (ao menos um passo; paciente ativo e sem óbito). |
| `POST planos/:id/pausar` `{ versao }` | ATIVO para PAUSADO: sem lembrete. |
| `POST planos/:id/retomar` `{ versao, datas: [{ passoId, dataAlvo }] }` | **Todas** as datas dos passos abertos com data, mesmo as que não mudam (400 `PLANO_PASSO_INVALIDO` com `reason: DATAS_DA_RETOMADA` e o `passoId` que faltou). |
| `POST planos/:id/cancelar` `{ versao, motivo, nota }` | Cancela (`motivo` do enum, `nota` de 10 a 300). |
| `POST planos/:id/liberar` `{ versao }` | Libera ao responsável (selo). **Exige o responsável no app agora** (409 `PLANO_SEM_VINCULO`: mostre "o responsável ainda não está ligado à clínica pelo app; convide e libere depois"). Liberar de novo para o mesmo responsável é idempotente. A liberação vale só para o vínculo de quando foi feita: se o pet mudar de dono ou o paciente for mesclado, `liberado.valeParaOVinculoAtual` fica `false` (ou a liberação some) e o app não vê mais; libere de novo depois de conversar com o responsável. Antes de liberar, mostre `rotuloNoApp`. |
| `POST planos/:id/retirar` `{ versao }` | Tira do app (409 `PLANO_NAO_LIBERADO` se não estava). |

### Passos

| Método e rota | O que faz |
|---|---|
| `POST planos/passos/:id/agendar` | Marca o horário do retorno pela agenda (`tipoId` de CONSULTA ou RETORNO, `inicio`, `profissionalId`, e os campos da agenda): `origem RETORNO`. Resposta: o horário, a mesma `MutacaoDaAgendaDto` da agenda (conflitos e avisos iguais). Na tela da recepção, atualize a linha da lista "a agendar"; quem tem `prontuario.ler` relê o plano. |
| `POST planos/passos/:id/vincular-agendamento` `{ agendamentoId }` | Liga um horário que a recepção já criou: mesmo paciente, CONSULTA ou RETORNO, não cancelado nem falta, e **no período do passo** (de 7 dias antes da data-alvo até o fim da tolerância; o horário já atendido também pelo dia em que foi atendido). Resposta **só de agenda** (`PassoNaAgendaDto`: `{ id, kind, status, dataAlvo, agendamento: { id, inicio, status } }`); `status: CONCLUIDO` quando o horário já foi atendido. 422 `PLANO_AGENDAMENTO_INVALIDO` com `reason` (`OUTRO_PACIENTE`, `TIPO`, `CANCELADO`, `FALTA`, `SEM_DATA` quando o passo espera o anterior, `FORA_DA_JANELA` com `janela: { de, ate }`: mostre "escolha um horário entre <de> e <ate>, ou peça ao veterinário para mudar a data do passo"). Um horário vale para um passo só: 409 `PLANO_AGENDAMENTO_JA_LIGADO` com `passoId`. |
| `POST planos/passos/:id/vincular-pedido` `{ pedidoId }` | **Novo (D6 b).** Só no passo `EXAME_DE_CONTROLE`, por quem tem `prontuario.escrever`. Liga um pedido de exame feito num atendimento do mesmo paciente: não cancelado, com **todos** os exames do passo, pedido a partir do início do plano. Resposta: o plano. Se os exames do passo já têm resultado final, o passo conclui na hora. 422 `PLANO_PEDIDO_INVALIDO` com `reason` (`CANCELADO`, `ATENDIMENTO_ANULADO`, `FALTAM_EXAMES` com `faltam`: os `exameIds` que o pedido não tem, `ANTES_DO_PLANO`); 409 `PLANO_PEDIDO_JA_LIGADO` com `passoId`; pedido de outro paciente ou de outra clínica: o mesmo 403 do inexistente. Para escolher, liste os pedidos do paciente pela rota dos exames (`GET pacientes/:id/exames` ou os pedidos do atendimento). |
| `POST planos/passos/:id/concluir` | `PESAGEM`: `pesoKg` (0,1 a 200; peso implausível para a espécie dá 422 `PLANO_PESO_IMPLAUSIVEL` com a faixa: pergunte "confirma?" e reenvie com `confirmarPesoImplausivel: true`; o peso vai ao app). `REAVALIACAO_DE_MEDICACAO`: `decisao` (`CONTINUAR`, `AJUSTAR`, `ENCERRAR`) e `nota`; com `AJUSTAR` a resposta traz `aviso: "ABRIR_ATENDIMENTO"` (mostre "abra um atendimento para a nova receita"). |
| `POST planos/passos/:id/dispensar` `{ nota }` | Dispensa com motivo (até 300). |
| `POST planos/passos/:id/reabrir` (sem corpo) | Até 7 dias de quando o plano fechou o passo (409 `PLANO_REABERTURA_VENCIDA` com `reabrirAte`; use o `reabrirAte` do passo). Se o plano tinha concluído e não cabe voltar (outro plano vivo do mesmo modelo, 5 planos vivos, paciente com óbito ou bloqueado): 409 `PLANO_JA_VIVO_DO_MODELO` (`planoId`: ofereça abrir aquele plano), `PLANOS_DEMAIS_DO_PACIENTE` ou `PLANO_PACIENTE_INDISPONIVEL`; nada muda. **No passo que já está aberto** (11/12): num plano `CONCLUIDO`, é o "Reativar plano" (o `reativarPeloPassoId`), com as mesmas checagens e os mesmos 409, sem prazo; num plano ativo ou pausado, 200 sem efeito. |

**O passo de exame e o pedido de exame (D6 b).** O exame se pede no atendimento. O pedido criado num atendimento do paciente, com todos os exames de um passo `EXAME_DE_CONTROLE` do plano ativo e no período desse passo, **liga sozinho** o passo mais antigo (o passo vira `AGENDADO` com `pedidoDeExameId`; o histórico mostra `LIGOU_PEDIDO` pelo sistema). O pedido feito pelo kit de prescrição liga do mesmo jeito. O passo conclui quando os exames do passo têm resultado **final** nesse pedido (a retificação mantém), e volta a `PENDENTE` se o pedido for cancelado ou o atendimento anulado. Na tela do passo de exame: botão "Pedir no atendimento" (abre o atendimento) e "Ligar um pedido" (`vincular-pedido`); "Concluir" à mão continua valendo. Enquanto o passo espera o resultado, não há lembrete ao responsável.

**Anular um atendimento que concluiu passos** sempre funciona: os passos voltam a `PENDENTE`; se o plano tinha concluído e não cabe voltar a ativo, ele fica concluído e o histórico mostra `NAO_REABRIU_MODELO`, `NAO_REABRIU_TETO` ou `NAO_REABRIU_PACIENTE` (mostre "o plano não foi reaberto porque..."). O plano assim vem com `reativarPeloPassoId`: depois de resolver o motivo (cancelar o outro plano do modelo, por exemplo), a pessoa usa "Reativar plano". Anular o atendimento de um pedido de exame também devolve a `PENDENTE` o passo ligado a esse pedido (aberto ou já concluído pelo resultado) e o passo seguinte, ancorado nele, volta a ficar sem data.

Dois aparelhos concluindo o mesmo passo: um recebe 200, o outro 409 `PLANO_PASSO_JA_CONCLUIDO` (recarregue).

### A lista "a agendar" (recepção)

`GET planos-a-agendar?cursor=&limit=` (`agenda.ler`): `{ hoje, itens: [{ passoId, pacienteId, pacienteNome, kind, dataAlvo, toleranciaDias, situacao, diasDeAtraso, profissionalNome, semCanalNoApp }], proximoCursor }`. Do mais antigo. `semCanalNoApp: true` quer dizer que o responsável **não recebe lembrete no app** (sem app, vínculo encerrado, dono trocado, ou o veterinário ainda não liberou o plano a ele): **ligue**. Para marcar, use `POST planos/passos/:passoId/agendar`, ou ligue um horário já marcado no período do passo com `vincular-agendamento`.

### Painel e contadores

- `GET /parceiro/portal/pendencias`: `passosDePlanoVencidos` (área PRONTUARIO, `prontuario.escrever`, tom ATENÇÃO, abre `/clinica/planos?situacao=ATRASADO`) e `passosDePlanoAAgendar` (área AGENDA, `agenda.escrever`, abre `/clinica/planos-a-agendar`).
- `GET /parceiro/portal/clinica/atividades`: pilha `passosDePlano` (até 20 passos vencidos: `id` do passo, `planoId`, `pacienteNome`, `kindDoPasso`, `data` (data-alvo), `diasDeAtraso`, `profissionalNome`). Só para quem escreve prontuário.

### Notificação da equipe

- `PLANO_PASSO_VENCIDO` (sino do portal; `dados`: `planoId`, `passoId`, `pacienteId`, `pacienteNome`, `parceiroId`): abra o plano `planos/:planoId`.

## App (responsável)

`GET /tutor/clinica/pets/:petId/proximos-passos` (dono atual e família com leitura; tudo o mais é o mesmo 403, inclusive pet inexistente):

```json
{
  "petId": "cm...",
  "petNome": "Rex",
  "somenteLeitura": false,
  "clinicas": [
    {
      "parceiroId": "cm...",
      "clinicaNome": "Clínica Boa Vista",
      "planos": [
        {
          "planoId": "cm...",
          "rotulo": "Acompanhamento renal",
          "versaoDoPlano": 4,
          "proximos": [
            { "tipo": "RETORNO", "dataAlvo": "2027-01-15", "situacao": "AGENDADO", "instrucao": "Venha em jejum de 8 horas", "horario": "2027-01-15T09:00:00-03:00", "feitoEm": null },
            { "tipo": "PESAGEM", "dataAlvo": "2027-02-01", "situacao": "PROXIMO", "instrucao": null, "horario": null, "feitoEm": null }
          ],
          "feitos": [
            { "tipo": "EXAME_DE_CONTROLE", "dataAlvo": "2027-01-05", "situacao": "FEITO", "instrucao": null, "horario": null, "feitoEm": "2027-01-06T10:12:00-03:00" }
          ]
        }
      ]
    }
  ]
}
```

- `rotulo` é sempre texto: o do veterinário ou o padrão no idioma do pedido (`Accept-Language`/`?lang=`), "Plano de acompanhamento" em português, "Care plan" em inglês.
- Até 20 próximos (do mais próximo; `dataAlvo: null` = "depois do passo anterior") e os 3 últimos feitos. `situacao`: `PROXIMO`, `NO_PRAZO`, `ATRASADO`, `AGENDADO` (com horário marcado, ou o exame pedido esperando o resultado: `horario: null`), `FEITO`.
- Textos sugeridos por tipo: `RETORNO` "Retorno", `EXAME_DE_CONTROLE` "Exame de controle", `PESAGEM` "Pesagem", `REAVALIACAO_DE_MEDICACAO` "Reavaliação da medicação".
- **Nada se faz pelo app na v1** (marcar horário é pela página de agendamento da clínica que já existe). A família vê igual (`somenteLeitura: true`).
- 403 com `OWNERSHIP_FORBIDDEN` quando não há plano liberado: mostre o estado vazio ("nenhum acompanhamento"), nunca erro.

### Notificações novas para o app (`rotas-notificacao.ts`)

| Tipo | Quem | `dados` | Toque |
|---|---|---|---|
| `PLANO_PASSO_PROXIMO` | responsável | `parceiroId`, `planoId`, `petId`, `petNome`, `dataAlvo`, `url` | abrir os próximos passos do pet (`/pet/[petId]/proximos-passos`, quando a tela existir; até lá, a caixa de notificações, que é o `url` de hoje) |
| `PLANO_PASSO_ATRASADO` | responsável | os mesmos | o mesmo |
| `PLANO_PASSO_VENCIDO` | equipe | `planoId`, `passoId`, `pacienteId`, `pacienteNome`, `parceiroId` | caixa de notificações no app; no portal, o plano |

Os três precisam de linha em `rotas-notificacao.ts`, senão o toque cai em Unmatched Route. Push neutro: só o nome do pet e a data. Categoria `CLINICO` (o opt-out cala o push; a caixa fica). Sem e-mail.

## Erros (todos com `codigo`, 6 idiomas)

`PLANO_ALTERADO` (409, `versaoAtual`), `PLANO_MODELO_ALTERADO`, `PLANO_MODELO_NOME_EM_USO`, `PLANO_MODELOS_DEMAIS`, `PLANO_MODELO_OUTRA_ESPECIE` (422), `PLANO_MODELO_INVALIDO` (400), `PLANO_JA_VIVO_DO_MODELO` (409, `planoId`), `PLANOS_DEMAIS_DO_PACIENTE` (409, 5), `PLANO_PASSOS_DEMAIS` (400, 60), `PLANO_PASSO_INVALIDO` (400, `reason`, `indice`), `PLANO_ENCERRADO`, `PLANO_EM_RASCUNHO`, `PLANO_PACIENTE_INDISPONIVEL` (409, `reason` MESCLADO, OBITO, INATIVO ou ANONIMIZADO), `PLANO_SEM_PASSOS`, `PLANO_PASSO_JA_CONCLUIDO`, `PLANO_PASSO_JA_AGENDADO`, `PLANO_PASSO_FORA_DO_TIPO`, `PLANO_PESO_IMPLAUSIVEL` (422), `PLANO_AGENDAMENTO_INVALIDO` (422, `reason`, `janela`), `PLANO_AGENDAMENTO_JA_LIGADO` (409, `passoId`), `PLANO_PEDIDO_INVALIDO` (422, `reason`, `faltam`), `PLANO_PEDIDO_JA_LIGADO` (409, `passoId`), `PLANO_REABERTURA_VENCIDA`, `PLANO_NAO_LIBERADO`, `PLANO_SEM_VINCULO` (409), `PLANO_HISTORICO_CHEIO` (409, `limite` e `balde`: 200 alterações da equipe ou 100 da agenda; cancele e crie outro; liberar e retirar nunca dão este erro), `PLANO_TAXA_EXCEDIDA` (429). Saiu: `PLANO_EXAME_INDISPONIVEL` (com a rota `pedir-exame`).
