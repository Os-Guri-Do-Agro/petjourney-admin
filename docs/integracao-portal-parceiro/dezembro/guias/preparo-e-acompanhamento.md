# Preparo e acompanhamento pós-atendimento

Spec: `docs/specs/2026/q4/q4-3/preparo-e-acompanhamento-pos-atendimento.md`. Pasta da API: `wt/acompanhamento` (ainda não está no develop; o commit vem depois da auditoria).

## O que muda, em linguagem simples

**Antes do atendimento (preparo).** A clínica diz, para cada tipo de atendimento (consulta, cirurgia, exame...), o que o responsável precisa fazer antes: jejum de comida (quantas horas), jejum de água, levar os exames, levar a amostra, ir com a caixa de transporte, suspender um remédio ou uma orientação livre ("traga o último hemograma"). São até 8 itens por tipo. O responsável vê esse preparo no app, no detalhe do agendamento e na página de agendamento online, e o lembrete da véspera já fala do preparo ("Preparo: jejum de alimento de 8 h e caixa de transporte").

**Depois do atendimento (acompanhamento).** Quando o veterinário finaliza uma consulta, cirurgia ou emergência, o app pergunta ao dono do pet, no dia seguinte às 10h da clínica (ou nos dias que a clínica escolher, até 3 dias entre 1 e 14), "Como está o Rex?". A resposta é curta: melhor, igual ou pior, e, se quiser, apetite, fezes, urina e um comentário. Se a resposta for **pior**, o app mostra na hora como falar com a clínica, e a equipe da clínica recebe um aviso e um selo no portal ("acompanhamentos com piora"). A clínica vê a lista, filtra por "pior" e registra que já falou com a pessoa.

Vem **ligado** para toda clínica (consulta, cirurgia e emergência, um dia depois). A clínica muda ou desliga na configuração. O responsável pode silenciar pelas preferências de notificação que o app já tem (categoria "cuidado").

O que nunca acontece: o push não fala da clínica, do diagnóstico nem do motivo do atendimento (só o nome do pet); a resposta "pior" nunca vira diagnóstico nem valor medido (aparece como "relato do responsável"); a família lê, mas só o dono responde; o dono que recebeu o pet depois do atendimento não vê a pergunta.

---

## Portal (para quem implementa)

Todas com `?parceiroId=` quando o usuário tem mais de um parceiro. Módulo CLÍNICA.

### Preparo do tipo de atendimento (DONO e GESTOR: `estabelecimento.editar`)

`GET /parceiro/portal/clinica/tipos-de-atendimento/:id/preparo`
`PUT /parceiro/portal/clinica/tipos-de-atendimento/:id/preparo` (substitui a lista inteira, na ordem enviada; `itens: []` apaga)

```jsonc
// PUT
{
  "itens": [
    { "kind": "JEJUM_ALIMENTO", "horas": 8 },       // horas obrigatórias nos jejuns (1 a 48)
    { "kind": "JEJUM_AGUA", "horas": 2 },
    { "kind": "TRAZER_EXAMES", "texto": "o hemograma de outubro" }, // texto opcional (complemento), até 300
    { "kind": "TRANSPORTE" },
    { "kind": "OUTRO", "texto": "Não dar o remédio X no dia" }     // OUTRO exige texto
  ]
}
// resposta (GET e PUT)
{
  "tipoId": "...",
  "itens": [{ "kind": "JEJUM_ALIMENTO", "horas": 8, "texto": null }],
  "limites": { "maxItens": 8, "horasMin": 1, "horasMax": 48, "textoMax": 300 },
  "atualizadoEm": "2026-12-10T15:00:00-03:00"   // null sem preparo
}
```

`kind`: `JEJUM_ALIMENTO`, `JEJUM_AGUA`, `TRAZER_EXAMES`, `TRAZER_AMOSTRA`, `TRANSPORTE`, `SUSPENDER_MEDICACAO`, `OUTRO`. Cada `kind` aparece uma vez, menos `OUTRO`. Os rótulos de cada item são da tela (6 idiomas); a API devolve o código.

Erros: 400 `PREPARO_ITENS_DEMAIS` (`maximo: 8`); 400 `PREPARO_ITEM_INVALIDO` com `reason` (`JEJUM_SEM_HORAS`, `HORAS_SO_NO_JEJUM`, `OUTRO_SEM_TEXTO`, `ITEM_REPETIDO`) e `indice` (a linha que marcar); 403 `OWNERSHIP_FORBIDDEN` (tipo de outra clínica ou inexistente); 429 `ACOMPANHAMENTO_TAXA_EXCEDIDA`.

### Política de acompanhamento (DONO e GESTOR: `estabelecimento.editar`)

`GET /parceiro/portal/clinica/politica-de-acompanhamento`
`PUT /parceiro/portal/clinica/politica-de-acompanhamento`

```jsonc
// PUT
{ "ativo": true, "diasApos": [1, 7], "tiposAlvo": ["CONSULTA", "CIRURGIA", "EMERGENCIA"] }
// resposta
{
  "ativo": true, "diasApos": [1, 7], "tiposAlvo": ["CONSULTA", "CIRURGIA", "EMERGENCIA"],
  "personalizada": true,            // false: nunca salvou, valem os padrões (ligado, [1], consulta/cirurgia/emergência)
  "atualizadoEm": "2026-12-10T15:00:00-03:00",
  "limites": { "diasMin": 1, "diasMax": 14, "quantosMax": 3, "tiposPossiveis": ["CONSULTA", "RETORNO", "VACINA", "EXAME", "CIRURGIA", "EMERGENCIA"] }
}
```

- Vale para os atendimentos **finalizados dali em diante** (os já agendados ficam como estavam).
- **Desligar** (`ativo: false`) também segura os já agendados: eles saem como `CANCELADO` com motivo `POLITICA_DESLIGADA` na hora do envio.
- Erro: 400 `POLITICA_DIAS_INVALIDOS` (`minimo`, `maximo`, `maximoDeDias`): 1 a 3 dias diferentes, cada um de 1 a 14.

### Lista dos acompanhamentos (`agenda.ler`: recepção, veterinário, enfermagem, gestor, dono)

`GET /parceiro/portal/clinica/acompanhamentos?status=&situacao=&semContato=&pacienteId=&cursor=&limit=`

- `status`: `AGENDADO`, `ENVIADO`, `RESPONDIDO`, `SEM_RESPOSTA`, `CANCELADO`.
- `situacao`: `MELHOR`, `IGUAL`, `PIOR` (só os respondidos com ela).
- `semContato`: `true` (só os sem contato registrado) ou `false`.
- O selo `acompanhamentosComPiora` abre `?situacao=PIOR&semContato=true`.
- Ordem: o disparo mais recente primeiro; até 50 por página (`limit`, padrão 20); `proximoCursor` opaco (400 `CURSOR_INVALIDO` se vier de outro filtro).

```jsonc
{
  "fuso": "America/Sao_Paulo",
  "itens": [{
    "id": "...", "atendimentoId": "...",
    "paciente": { "id": "...", "nome": "Rex" },
    "tipo": "CIRURGIA",
    "diasApos": 1,
    "disparoEm": "2026-12-11T10:00:00-03:00",
    "status": "RESPONDIDO",
    "motivoCancelamento": null,   // no CANCELADO: SEM_CANAL_NO_APP, DONO_MUDOU, CONTA_ENCERRADA, NAO_AVISAR, OBITO, INTERNADO, ATENDIMENTO_ANULADO, SUPERADO, POLITICA_DESLIGADA, FORA_DO_PRAZO, EXCLUSAO_DO_TITULAR
    "enviadoEm": "2026-12-11T10:03:00-03:00",
    "respondivelAte": null,       // só no ENVIADO: até quando o responsável pode responder
    "procedencia": "RELATO_DO_RESPONSAVEL",
    "resposta": {                 // null sem resposta (e na clínica suspensa, que não lê o que vem do app)
      "situacao": "PIOR", "apetite": "POUCO", "evacuacao": "MOLE", "miccao": null,
      "comentario": "Vomitou de novo à noite", "respondidoEm": "2026-12-11T12:40:00-03:00"
    },
    "contato": { "registradoEm": "...", "porNome": "Dra. Ana", "nota": "Liguei, vem amanhã" }, // ou null
    "semCanalNoApp": false        // true: sem vínculo com o app na finalização, ou o vínculo foi ativado depois do atendimento (dono novo); a pergunta não sai, ligue
  }],
  "proximoCursor": null
}
```

Mostre sempre "Relato do responsável" junto da resposta: nunca é medição da clínica. Os enums de apetite, fezes e urina são os da pré-consulta (`ConsumoDiario`, `AspectoFezes`, `EstadoUrina`), com os mesmos rótulos.

O acompanhamento de um atendimento **anulado** não aparece na lista nem conta no selo. Quando um atendimento mais antigo é finalizado depois de um mais novo do mesmo paciente, os marcadores do antigo já aparecem `CANCELADO` com motivo `SUPERADO` (vale a pergunta do mais novo).

### Registrar o contato (`prontuario.escrever`: veterinário com CRMV)

`POST /parceiro/portal/clinica/acompanhamentos/:id/contato` com `{ "nota": "..." }` (opcional, até 500, interna: nunca vai ao app). Sem nota, mande `{}` (corpo vazio com `content-type: application/json` dá 400 no Fastify). Aceita `Idempotency-Key`. Resposta: o item da lista. Tira a piora do selo.

Erros: 409 `ACOMPANHAMENTO_CONTATO_JA_REGISTRADO` (`registradoEm`: o primeiro contato fica); 403 `OWNERSHIP_FORBIDDEN` (de outra clínica, de cliente anonimizado ou inexistente); 403 `SEM_PERMISSAO` ou `CRMV_OBRIGATORIO`.

### Selo, aviso e linha do tempo

- Pendências (`GET /parceiro/portal/pendencias`): contador novo `acompanhamentosComPiora` (tom ATENÇÃO, rota `/clinica/acompanhamentos?situacao=PIOR&semContato=true`), só para quem tem `prontuario.escrever` com CRMV.
- Inbox do portal: tipo novo `ACOMPANHAMENTO_COM_PIORA` (`dados`: `parceiroId`, `acompanhamentoId`, `atendimentoId`, `pacienteId`, `pacienteNome`). O toque abre a lista com o filtro de piora. O push sai das 8h às 22h da clínica (de madrugada, fica para as 8h); o selo aparece na hora. A clínica suspensa (que não opera) não recebe esse aviso, nem o `PRE_CONSULTA_RESPONDIDA`.
- Linha do tempo do paciente: tipo novo `ACOMPANHAMENTO` (`titulo: "RELATO_DO_RESPONSAVEL"`, `situacao`: `MELHOR`, `IGUAL` ou `PIOR`), só o respondido, com `prontuario.ler`. O detalhe (apetite, comentário) abre pela lista com `pacienteId`.

---

## App (para quem implementa)

### Preparo no agendamento e no agendamento online

- `GET /tutor/clinica/agendamentos` e `GET /tutor/clinica/agendamentos/:id`: cada agendamento ganha `preparo: [{ kind, horas, texto }]` (vazio sem preparo).
- `GET /tutor/clinica/estabelecimentos/:slug/agendamento-online` e `GET /tutor/clinica/clinicas/:parceiroId/agendamento-online` (e a página pública do site): cada item de `servicos` ganha `preparo` (mostre ao escolher o serviço).
- Mostre os rótulos do app para cada `kind` (6 idiomas) com as horas nos jejuns; `texto` é da clínica (mostre como veio). O lembrete da véspera (`AGENDAMENTO_LEMBRETE_VESPERA`) não muda de tipo nem de rota: o texto do push já traz o preparo, e `dados.preparo` vem com `{ itens: [{ kind, horas }], temOrientacao }` (sem o texto).

### A pergunta "como ele está?"

Tipo novo de notificação **`ACOMPANHAMENTO_PEDIDO`** (ao dono; `dados`: `parceiroId`, `acompanhamentoId`, `petId`, `petNome`). Hoje a `url` é o inbox (`/screens/notifications`); **crie a tela `app/screens/clinica/acompanhamento.tsx`** que lê `?id=` e mapeie o tipo para ela.

`GET /tutor/clinica/acompanhamentos/:id`

```jsonc
{
  "id": "...",
  "pet": { "id": "...", "nome": "Rex" },
  "clinica": { "id": "...", "nome": "Clínica Bem Estar", "fuso": "America/Sao_Paulo" },
  "tipo": "CIRURGIA",
  "atendimentoEm": "2026-12-10",
  "diasApos": 1,
  "enviadoEm": "2026-12-11T10:03:00-03:00",
  "respondivelAte": "2026-12-25T10:03:00-03:00",
  "status": "ENVIADO",          // ENVIADO (aberta), RESPONDIDO, SEM_RESPOSTA (a janela de 14 dias passou)
  "podeResponder": true,        // o dono, com a pergunta aberta
  "somenteLeitura": false,      // família: lê, não responde
  "resposta": null,             // depois de responder: { situacao, apetite, evacuacao, miccao, comentario, respondidoEm } (comentario: null para a família)
  "contatoDaClinica": null      // só com PIOR: { telefone, whatsapp, telefonePlantao } (os canais que a página da clínica mostra; podem vir null)
}
```

`PUT /tutor/clinica/acompanhamentos/:id` (só o dono)

```jsonc
{ "situacao": "PIOR", "apetite": "POUCO", "evacuacao": "MOLE", "miccao": "NORMAL", "comentario": "Vomitou de novo à noite" }
```

- `situacao` obrigatória (`MELHOR`, `IGUAL`, `PIOR`); `apetite` (`ConsumoDiario`), `evacuacao` (`AspectoFezes`), `miccao` (`EstadoUrina`) e `comentario` (até 500) opcionais. Os enums e os rótulos são os da pré-consulta.
- Resposta: o mesmo objeto do GET. Com **PIOR**, mostre na hora o `contatoDaClinica` ("Fale com a clínica agora") com os botões que vierem preenchidos; se nenhum vier, "Procure a clínica". Nunca outro push a quem respondeu.
- Erros: 409 `ACOMPANHAMENTO_JA_RESPONDIDO` (`respondidoEm`); 409 `ACOMPANHAMENTO_FORA_DA_JANELA` (`respondivelAte`); 403 `SOMENTE_LEITURA` (família); 403 `PET_INATIVO`; 403 `OWNERSHIP_FORBIDDEN` (de outra pessoa, ainda não enviada, cancelada, pet que mudou de dono ou inexistente: o mesmo 403); 429 `ACOMPANHAMENTO_TAXA_EXCEDIDA` (30 respostas e 600 leituras por pessoa por hora).

### `rotas-notificacao.ts` (obrigatório, senão o toque cai em Unmatched Route)

Os dois tipos novos entram no `Record` do app:

| Tipo | Perfil | Rota |
|---|---|---|
| `ACOMPANHAMENTO_PEDIDO` | responsável (`tutor`) | a tela nova `app/screens/clinica/acompanhamento` com `?id=<dados.acompanhamentoId>`; enquanto ela não existir, `ROTA_INBOX` |
| `ACOMPANHAMENTO_COM_PIORA` | equipe (`null`, como `ADESAO_EM_QUEDA`) | `ROTA_INBOX` |

Canal do Android: `ACOMPANHAMENTO_PEDIDO` em "cuidado", `ACOMPANHAMENTO_COM_PIORA` em "conta". Preferência: `ACOMPANHAMENTO_PEDIDO` é da categoria CLÍNICO (o responsável silencia por ela).

---

## Exportação LGPD e cópia do prontuário (portal, sem tela nova)

- **Exportação do titular** (`dados.json` e `resumo.html`): o esquema passa a `versao: 2`. Cada animal ganha `acompanhamentos` (data e tipo do atendimento, `diasApos`, `enviadoEm`, `status`, `respondidoEm`, `situacao`, `apetite`, `evacuacao`, `miccao`, `comentario`, `contato: { registradoEm, nota }`) e `preConsultas` (`consultaEm`, `respondidaEm`, `atualizadaEm`, `motivo`, `queixaPrincipal`, `sintomas`, `desdeQuando`, `evolucao`, `alimentacao`, `hidratacao`, `fezes`, `urina`, `vitalidade`, `pesoKg`, `pesadoEm`, `observacao`, `fotos` com a contagem). Os dois seguem o mesmo corte do histórico dos outros itens. `cortes` pode trazer `acompanhamentos` e `preConsultas`. Se o portal mostra o pacote, nada muda: ele é o mesmo ZIP.
- **Cópia do prontuário** (o PDF): bloco novo "Relatos do responsável" no fim, com a pré-consulta e o acompanhamento respondido, marcado como informado pelo responsável. A nota interna do contato não entra.

## Como testar sem esperar o cron (só no dev)

As duas rotas abaixo existem **só fora de produção** (`NODE_ENV`): em produção dão 404 antes do login, como as outras de `/dev/simulacao`. Não entram no contrato (`contrato/openapi.json`) nem nos tipos gerados: chame direto.

1. Finalize um atendimento de CONSULTA (ou CIRURGIA, EMERGÊNCIA) de um paciente com vínculo ATIVO com o app. Nascem os marcadores `AGENDADO` (D+1 às 10h da clínica, e os outros dias da política).
2. **Achar o id** (app, com o login do dono do pet):
   `GET /dev/simulacao/acompanhamentos?petId=<id do pet no app>`
   ```jsonc
   { "itens": [{ "id": "...", "status": "AGENDADO", "motivoCancelamento": null, "diasApos": 1,
     "disparoEm": "2026-12-11T10:00:00-03:00", "enviadoEm": null, "clinica": "Clínica Bem Estar",
     "atendimento": { "tipo": "CONSULTA", "em": "2026-12-10T14:00:00-03:00" } }] }
   ```
   No portal, o id já vem na lista `GET /parceiro/portal/clinica/acompanhamentos?status=AGENDADO`.
3. **Mandar a pergunta agora** (o dono do pet, ou alguém da equipe ativa da clínica do atendimento):
   `POST /dev/simulacao/acompanhamentos/:id/enviar-agora` (sem corpo)
   ```jsonc
   { "resultado": "ENVIADO",       // ou CANCELADO (com o motivo que o cron daria) ou ESPERANDO (a clínica não opera)
     "motivo": null,               // no CANCELADO: DONO_MUDOU, CONTA_ENCERRADA, SEM_CANAL_NO_APP...
     "entregue": true,             // o push saiu (null quando nada foi enviado)
     "acompanhamento": { "id": "...", "status": "ENVIADO", "motivoCancelamento": null, "enviadoEm": "...", "diasApos": 1 } }
   ```
   O envio passa pelo mesmo caminho do cron (dono atual, vínculo ativo e ativado até o atendimento, conta viva, o mesmo push neutro `ACOMPANHAMENTO_PEDIDO`). Só o horário fica de fora: funciona de madrugada e antes do dia do disparo.
4. Abra a notificação no app (ou `GET /tutor/clinica/acompanhamentos/:id`), responda `PIOR` e veja o selo e o aviso no portal.

Erros: 403 `OWNERSHIP_FORBIDDEN` (de outra pessoa ou inexistente, o mesmo 403); 409 `ACOMPANHAMENTO_NAO_AGENDADO` (`status`: a pergunta já saiu ou foi cancelada); 404 em produção.
