# Um pedido por tela (BFF): o que muda no app e no portal

Spec: `docs/specs/2026/q4/q4-3/bff-telas-do-app-e-do-portal.md`. Plano com arquivo e linha de cada tela: `C:\TRABALHO\PetJourney\time-ia\plano-bff.md`.

## O que muda, em linguagem simples

Algumas telas abriam com 5 a 12 pedidos à API, alguns em sequência (um esperando o outro). Agora essas telas têm **uma rota que traz tudo de uma vez**, montada pelo servidor com as **mesmas regras** das rotas de sempre. A tela abre mais rápido, principalmente no 4G e no portal, onde cada pedido ainda pagava a conferência da clínica e da permissão.

**Nada antigo sai nem muda de forma.** As rotas de hoje continuam (as builds da loja usam). As rotas novas são aditivas: se a rota nova falhar ou não existir (API antiga), a tela cai no jeito de hoje.

Entrega 1: Início e Meu dia do portal, agenda do dia do portal, home do app e lembretes concluídos do app. Entrega 2: ficha do paciente (portal) e prontuário (app). Entrega 3: painel do hotel (portal) e carteirinha (app).

Toda parte opcional de uma tela nova vem assim:

```jsonc
{ "ok": true, "dados": { /* a resposta da rota antiga, igual */ } }
{ "ok": true, "dados": { /* lista cortada */ }, "truncado": true }   // a parte passou do teto de bytes dela
{ "ok": false, "motivo": "NAO_LIBERADO" }   // a rota antiga daria 403: um estado, não um erro
{ "ok": false, "motivo": "FALHOU" }          // ou "TEMPO_ESGOTADO" (passou de 2 s) ou "OCUPADO" (servidor sem vaga agora)
```

- **`ok: false`:** só aquela parte faltou. Mostre o resto.
  - Com `NAO_LIBERADO`, mostre o estado "não liberado" que a tela já tem (o responsável não ligou a chave, o vínculo não vale mais). Não ofereça "tentar de novo".
  - Com os outros motivos, peça a rota antiga daquela parte (ou mostre "não carregou" naquele pedaço).
- **`truncado: true`** (raro, só com dado muito grande): a tela cortou itens do fim de uma lista daquela parte para caber no teto dela. Se a pessoa quiser a lista inteira, peça a rota antiga **do começo**. Numa página cortada, o `proximoCursor` vem `null`.
- Parte que a permissão da pessoa não alcança **nem vem**: o nome dela aparece em `semPermissao`.

---

## Portal (petjourney-admin)

### 1. Início e Meu dia: sem `tipos-de-atendimento` e `profissionais`

`GET /parceiro/portal/clinica/meu-dia` (a mesma rota) agora preenche, nos itens dos blocos `atendimentos` e `salaDeEspera`:

| Campo | Bloco | O que é |
|---|---|---|
| `profissionalNome` | `atendimentos`, `salaDeEspera` | o nome do profissional do horário |
| `tipoNome` | `atendimentos` | o nome do tipo de atendimento |

Os dois já estavam no contrato (`ItemDoPainelDto`), mas vinham vazios. Profissional ou tipo apagado vem sem o nome (campo ausente): mostre "Profissional" ou "Atendimento".

**O que fazer:** em `useLinhaDoDia.ts` (faixa da clínica do Início) e em `useMeuDiaDaClinica.ts`, pare de pedir `tipos-de-atendimento` e `profissionais` só para trocar id por nome; use os campos do item. **3 pedidos para 1.**

**Pronto quando:** o Início e o Meu dia abrem com um pedido à API para a faixa da clínica (confira na aba Rede) e mostram os nomes como hoje.

### 2. Agenda do dia: `GET /parceiro/portal/clinica/telas/agenda`

**Rota nova.** Mesmos parâmetros de `agenda/dia`: `?data=AAAA-MM-DD&agrupar=PROFISSIONAL|SALA` e o `parceiroId` de sempre. Permissão `agenda.ler`, módulo Clínica.

```jsonc
{
  "dia": { /* IGUAL a GET /parceiro/portal/clinica/agenda/dia (AgendaDiaDto) */ },
  "tipos": [ /* IGUAL a GET tipos-de-atendimento (sem filtro): ativos primeiro, na ordem da legenda */ ],
  "salas": [ /* IGUAL a GET salas (sem filtro): ativas primeiro */ ],
  "equipe": [ { "id": "...", "nome": "Ana Ribeiro", "usuarioId": "..." } ],  // quem atende na agenda (ativo e atendeNaAgenda), por nome
  "politica": { "granularidadeMinutos": 10, "cancelarAteHorasAntes": 2, "reservaMinutos": 5,
                "preConsultaAbreHorasAntes": 72, "ofertaDeVagaMinutos": 30, "confirmacaoAbreHorasAntes": 48 },
  "contas": { "ok": true, "dados": { "atendimentos": [ { "origemId": "<atendimentoId>", "conta": { /* ContaResumo */ } | null } ], "reservas": [] } },
  "semPermissao": []   // ["contas"] para quem não tem caixa.operar (e aí a chave "contas" nem vem)
}
```

- `equipe` substitui `GET /parceiro/portal/profissionais?ativo=true&atendeNaAgenda=true` (os mesmos `id`, `nome` e `usuarioId`, na mesma ordem). O `usuarioId` é o que a tela usa para "quem pediu o aviso".
- `politica` são os seis números de `GET politica` (o passo da grade é `granularidadeMinutos`). A tela de ajustes da política continua usando `GET politica` (ela precisa de `limites` e `personalizada`).
- `contas` é a conta viva de **cada atendimento do dia** (os `atendimentoId` de `dia.agendamentos`), igual a `GET /parceiro/portal/financeiro/integracoes/contas`, mas para o dia inteiro de uma vez (sem os lotes de 50 em série). Só com `caixa.operar`.
- **Cache:** a resposta leva `ETag` (com `Cache-Control: private, no-cache`). O navegador manda o `If-None-Match` sozinho na releitura; nada mudou, a API responde **304 sem corpo** e o navegador usa a cópia. Não guarde a resposta em outro cache.

**Erros:**

| Status | Código | Quando | O que fazer |
|---|---|---|---|
| 400 | `AGENDA_LEITURA_EXCEDIDA` | mais de 1.000 agendamentos no dia (o mesmo teto de `agenda/dia`) | o mesmo de hoje |
| 400 | `AGENDA_DATA_FORA_DO_LIMITE` | data fora de 2000 a 2100 | o mesmo de hoje |
| 403 | `SEM_PERMISSAO` | sem `agenda.ler` | o mesmo de hoje |
| 403 | `MODULO_INATIVO` / `MODULO_SOMENTE_LEITURA` | módulo Clínica desligado | o mesmo de hoje |
| 429 | `TELA_TAXA_EXCEDIDA` (**novo**, com `tela`, `limite` e `tenteDeNovoEmSegundos`) | mais de 600 aberturas da agenda por pessoa por hora | espere `tenteDeNovoEmSegundos` e tente de novo; enquanto isso, mostre o que já estava na tela |

**O que fazer:** em `AgendaDaClinica.vue`, troque `obterDia` + `carregarApoio` (tipos, salas, profissionais, política) por um pedido a `telas/agenda`, e alimente `useContasDaLista` com `contas.dados.atendimentos` em vez de pedir os lotes (com `contas.ok === false`, caia no `useContasDaLista` de hoje). Na visão de semana nada muda. **6 a 7 pedidos em 2 ondas para 1 (mais os selos do menu).**

**Pronto quando:** a agenda do dia abre com um pedido à API (mais `pendencias`), a coluna da conta aparece para quem tem `caixa.operar` e some para quem não tem, e a releitura de minuto em minuto volta 304 quando nada mudou (aba Rede).

---

## App (petjourney-app)

### 3. Home: o que ela pedia por fora vem no `home-bundle`

`GET /tutor/me/home-bundle` (a mesma rota) ganhou três campos. A build antiga ignora.

| Campo | É igual a | Falhou |
|---|---|---|
| `naoLidas` (número) | o `naoLidas` de `GET /notificacao` (o sino) | `null` e `"naoLidas"` em `errors[]` |
| `clinicas` (lista) | `GET /tutor/clinica/clinicas` | `null` e `"clinicas"` em `errors[]` |
| `leituraReceita` (objeto) | `GET /leitura-receita/pendentes` | `null` e `"leituraReceita"` em `errors[]` |

As chaves antigas continuam todas, com a mesma forma.

**O que fazer:**
- Semeie `useNaoLidas` com `naoLidas`, `useMinhasClinicas` com `clinicas` e `usePendentesReceita` com `leituraReceita` (como a home já faz com as outras partes; com `null`, a query busca sozinha como hoje).
- Tire o `fetchSubscription` do boot (`SubscriptionContext.tsx:184-186`) quando o bundle já trouxe `subscription`.
- **5 pedidos para 1** na abertura mais frequente do app.

**Pronto quando:** a home abre com um pedido à API (aba de rede do Flipper ou o log do axios), o sino mostra o número certo, o atalho das clínicas e o cartão das receitas pendentes aparecem como hoje.

### 4. Lembretes concluídos de todos os pets: um pedido

`GET /lembrete/historico` ganhou dois parâmetros:

| Parâmetro | O que é |
|---|---|
| `petIds` | ids dos pets, separados por vírgula, **até 20**: os do responsável **e os da família** que o seletor mostra. Cada pet é conferido (dono, família ou delegação com leitura) |
| `cursor` | a próxima página (o valor do header `X-Proximo-Cursor` da resposta anterior) |

- O corpo continua **a lista de lembretes de sempre** (com o `pet` de cada item), do concluído mais recente para o mais antigo.
- Quando há mais itens, a resposta traz o header **`X-Proximo-Cursor`**; mande-o de volta em `cursor` para a próxima página. Sem o header, acabou.
- `tutorId` e `offset` continuam valendo para a build antiga. Com `petIds`, o `tutorId` é opcional.

**Erros:**

| Status | Código | Quando |
|---|---|---|
| 400 | `LEMBRETE_HISTORICO_FILTRO_INVALIDO` (**novo**, `reason`: `PETS_DEMAIS` ou `ID_INVALIDO`) | mais de 20 pets, ou id vazio |
| 400 | `CURSOR_INVALIDO` | cursor de outro filtro, de outra pessoa ou adulterado: recarregue a lista do começo |
| 403 | `OWNERSHIP_FORBIDDEN` | um dos pets não é de quem pede (ou a família perdeu o acesso) |
| 404 | (sem código) | um dos pets não existe mais |

**O que fazer:** em `app/screens/lembrete/lista.tsx`, troque o laço de `GET /lembrete?petId=&status=CONCLUIDO&limit=100` por pet (`lista.tsx:217-235`) por **um** `GET /lembrete/historico?petIds=<os do seletor>&limit=100`. E tire a leitura dupla da montagem (`useEffect` e `useFocusEffect` chamam o mesmo `fetchItems`, `lista.tsx:285-293`): fique só com o `useFocusEffect`. **N pedidos para 1.**

**Pronto quando:** "Concluídos" com "todos os pets" abre com um pedido (e não um por pet), os pets da família aparecem, e rolar até o fim carrega a próxima página pelo `X-Proximo-Cursor`.

---

## Entrega 2 (ficha do portal e prontuário do app)

### 5. Ficha do paciente (portal): `GET /parceiro/portal/clinica/telas/ficha/:pacienteId`

**Rota nova.** `?parceiroId=` como as outras. Permissão `paciente.ler`, módulo Clínica. `Cache-Control: no-store` (traz dado do app).

```jsonc
{
  "paciente": { /* IGUAL a GET /parceiro/portal/pacientes/:id */ },
  "partes": {
    "vinculo": { "ok": true, "dados": { "vinculo": { /* GET .../pacientes/:id/vinculo */ } | null,
                                         "propostas": [ /* GET .../clientes/:clienteId/propostas-de-vinculo */ ],
                                         "correcoes": [ /* GET .../pedidos-de-correcao */ ] } },
    "vacinas": { "ok": true, "dados": { "plano": { /* GET .../vacinas/plano */ }, "historico": { /* GET .../vacinas */ } } },
    // as cinco abaixo SÓ com prontuario.ler (sem ela, nem vêm e aparecem em "semPermissao"):
    "resumoDoApp": { "ok": true, "dados": { /* GET .../pacientes/:id/resumo */ } },
    "resumoDosDocumentos": { "ok": false, "motivo": "NAO_LIBERADO" },   // ex.: sem a chave "documentos" (a rota daria 403)
    "linhaDoTempo": { "ok": true, "dados": { /* primeira página de GET .../linha-do-tempo, com proximoCursor */ } },
    "tratamentos": { "ok": true, "dados": { /* GET .../pacientes/:id/tratamentos */ } },
    "documentos": { "ok": true, "dados": { /* primeira página de GET /parceiro/portal/clinica/pacientes/:id/documentos */ } }
  },
  "semPermissao": []
}
```

- **`motivo: "NAO_LIBERADO"` no resumo do app ou dos documentos** é o mesmo caso em que a rota de hoje dá 403 (`PET_SEM_ACESSO`, `SEM_CONSENTIMENTO`: sem vínculo, pet passado a outra conta, o app não liberou a chave). Mostre o estado "não liberado" que a tela já tem. Para saber o motivo exato, peça a rota de sempre daquela parte.
- **O diário, as notas e o peso de casa começam no dia em que o vínculo atual foi aceito.** Num vínculo encerrado e reativado, o que o responsável registrou no intervalo não aparece; no primeiro vínculo, nada anterior ao aceite aparece. Vale para o resumo da ficha e para as rotas de sempre do app (`resumo`, `diario`, `pesos`, foto). A forma da resposta não muda (`desde` e `ate` seguem a janela pedida).
- **Próximas páginas** da linha do tempo e dos documentos: pela rota de sempre, com o `proximoCursor` que veio aqui. Se a parte vier `truncado: true`, o cursor vem `null`: peça a rota do começo.
- **Teto de cada parte** (só abuso chega perto; um paciente de verdade fica entre 1 e 10 KB por parte): vínculo 256 KB, vacinas 384 KB, resumo do app 640 KB, resumo dos documentos 128 KB, linha do tempo 128 KB, tratamentos 320 KB, documentos 256 KB.
- **Muitas aberturas juntas** (duplo clique, duas abas) da mesma pessoa viram uma leitura só no servidor; cada uma ainda conta no limite de 600 por hora.
- **Erros:** 400 (id com mais de 60 caracteres, antes de contar no limite), 403 (paciente de outra clínica ou inexistente, o mesmo 403 de sempre), 403 `SEM_PERMISSAO` (sem `paciente.ler`), 429 `TELA_TAXA_EXCEDIDA` (600 aberturas por pessoa por hora).

**O que fazer:** em `FichaDoPaciente.vue`, um pedido a `telas/ficha` e as partes passadas como props aos filhos (`ResumoDoApp`, `ResumoDosDocumentos`, `VinculoCartao`, `VacinasDaFicha`, `LinhaDoTempoDaFicha`, `TratamentosDaFicha`, `DocumentosDoPaciente`); cada filho só busca sozinho quando a parte vier `ok: false` ou para a página seguinte. **12 pedidos em 3 ondas para 1.**

**Pronto quando:** a ficha abre com um pedido à API (aba Rede), a recepção (sem `prontuario.ler`) vê cadastro, vínculo e vacinas, e o veterinário vê tudo como hoje.

### 6. Prontuário do pet (app): `GET /tutor/me/telas/prontuario/:petId`

**Rota nova.** Headers `X-Timezone` e `lang` como o `allinfos`. `Cache-Control: private, no-store`.

```jsonc
{
  "pet": { /* IGUAL a GET /pet/allinfos/:id (semeie o cache do PetContext com ele) */ },
  "saudeEstruturada": { "ok": true, "dados": {
    "diagnosticos":     { "itens": [ /* GET /diagnostico?petId=&apenasAtivos=false */ ], "truncado": false },
    "alergias":         { "itens": [ /* GET /alergia?petId= */ ], "truncado": false },
    "tratamentosFixos": { "itens": [ /* GET /tratamento-fixo?petId=&apenasAtivos=false */ ], "truncado": false } } },
  "vacinasDaClinica": { "ok": true, "dados": [ /* GET /tutor/clinica/vacinas?petId= */ ] },
  "leituraReceita": { "ok": true, "dados": { /* GET /leitura-receita/pendentes */ } },   // SÓ o dono; a família não recebe a chave
  "semPermissao": [],            // ["leituraReceita"] para a família
  "souDono": true
}
```

- Cada lista da saúde estruturada vem com até 100 itens e até 256 KB; `truncado: true` quer dizer que há mais (pegue pela rota de sempre, com `limit` e cursor). **Não há `total`**: para um contador, use o tamanho de `itens` e, com `truncado`, mostre "100+".
- **Família:** lê o prontuário como hoje (o contato do dono vem nulo dentro de `pet.tutor.usuario`, como no `allinfos`), sem `leituraReceita`. Pet inativo: só o dono.
- **Erros:** 404 (pet inexistente, o mesmo do `allinfos`), 403 `OWNERSHIP_FORBIDDEN` (pet de outra conta ou família sem acesso), 429 `TELA_TAXA_EXCEDIDA` (300 aberturas por pessoa por hora).
- Uma parte pode vir `ok: false` com `motivo: "OCUPADO"` quando o servidor está sem vaga de leitura: a query daquela parte busca sozinha, como nos outros motivos.

**O que fazer:** em `medical-record.tsx`, troque `buscarInfoPet` + `useVacinasDaClinica` + as três consultas do `SaudeEstruturadaHub` + o `useEntradaLerReceita` por um pedido a `telas/prontuario` e semeie cada query com a parte dela (`ok: false`: a query busca sozinha). O fallback antigo de `GET /medicamento?petId=` some (os medicamentos vêm no `pet`). **Até 7 pedidos em 2 ondas para 1.**

**Pronto quando:** a aba Saúde abre com um pedido à API, a família não vê o cartão de ler receita, e o pull-to-refresh refaz um pedido só.

### 7. Tratamento fixo (app): teto de texto e de escritas

**Rota de sempre, regra nova** (achado `SEG-2026-12-10-TRATAMENTO-TEXTO-SEM-TETO`). `POST /tratamento-fixo` e `PATCH /tratamento-fixo/:id` recusam texto acima do teto, contado em caracteres como o banco conta (um emoji com o seletor de variação, como ❤️, vale 2):

| Campo | Teto |
|---|---|
| `medicamento`, `dose`, `unidade`, `frequencia`, `via` | 200 |
| `motivo` | 500 |
| `observacoes` | 2.000 |

- **Erros novos:**
  - 400 de validação (o campo acima do teto);
  - 400 `TRATAMENTO_TEXTO_LONGO`, com `campo`, `maximo` e `posicao` do item, quando o tratamento nasce de uma consulta, de uma leitura de receita ou de uma receita da clínica;
  - 429 `TRATAMENTO_ESCRITA_TAXA_EXCEDIDA`, com `limite` e `tenteDeNovoEmSegundos`: mais de 120 criações e edições por hora da mesma conta.
- **O que fazer no app:** o formulário (`TratamentoFixoSheet.tsx`) já fica dentro do teto (medicamento 120, dose 20, unidade e via 20 e 40 no "Outro", frequência 80, motivo 200, observações 500). **Mantenha esses `maxLength`** e não suba nenhum acima da tabela. O editor da leitura de receita (`EditorDoRemedio.tsx`, 200 e 1.000) também cabe. O 429 mostra a mensagem que vem da API.

## Entrega 3 (painel do hotel no portal e carteirinha no app)

### 8. Painel do hotel (portal): `GET /parceiro/portal/hotel/telas/painel`

**Rota nova.** `?parceiroId=` como as outras. Módulo Hotel, permissão `hotel.ler`. Leva `ETag` (`Cache-Control: private, no-cache`): o navegador manda o `If-None-Match` sozinho e recebe 304 quando nada mudou. Na prática o 304 é raro, porque a prancheta e a passagem trazem o relógio da casa (`agora`) e o tempo de cada tarefa, que mudam a cada minuto.

```jsonc
{
  "hoje": "2026-12-10",                     // na casa (fuso do estabelecimento)
  "hospedes":       { "ok": true, "dados": { /* GET .../hotel/hospedes, primeira página (50) */ } },
  "prancheta":      { "ok": true, "dados": { /* GET .../hotel/prancheta (hoje) */ } },
  "passagem":       { "ok": true, "dados": { /* GET .../hotel/turnos/atual */ } },   // só com hotel.rotina
  "reservasDeHoje": { "ok": true, "dados": { /* GET .../hotel/reservas?de=hoje&ate=hoje, primeira página */ } },
  "saidas": { "ok": true, "dados": {
    "itens": [ {
      "hospedagemId": "...", "reservaId": "...", "pacienteId": "...",
      "saidaPrevista": "2026-12-10T12:00:00-03:00", "atrasado": false,
      "impedimentos": [ { "kind": "PERTENCE", "ids": ["..."] }, { "kind": "PESO_DE_SAIDA", "ids": [] } ],
      "saldoCentavos": 30000                  // só com hotel.valores
    } ],
    "truncado": false } },
  "semPermissao": []                          // ["passagem"] sem hotel.rotina
}
```

- **`saidas`** substitui o `GET /hospedagens/:id` por animal que sai hoje (o `conferirSaidas`): vêm todos os que têm a saída prevista até o fim de hoje na casa, atrasados inclusive, com os **mesmos impedimentos do check-out** (`PERTENCE`, `PESO_DE_SAIDA`, `OCORRENCIA_SEM_CONTATO`) e, com `hotel.valores`, o **saldo da reserva** (a mesma conta de `GET reservas/:id`; negativo é crédito). Lista vazia de `impedimentos`: nada trava a saída agora. Até 200 saídas (`truncado`).
- O catálogo continua em `GET .../hotel/catalogos`, com o ETag dele (o painel não o repete).
- Cada parte segue a regra do topo deste guia (`ok: false` com motivo; `truncado`).
- **Passagem muito grande** (raro): as ocorrências graves sem contato vêm sempre inteiras; se a parte passar do teto, as pendências do fim saem com `pendenciasTruncado: true` e as da passagem recebida com `passagemRecebida.pendenciasTruncado: true`. Para ver tudo, peça `GET .../hotel/turnos/atual`.
- **Prancheta de uma casa muito grande** (acima de ~180 hóspedes): os cartões dos hóspedes vêm todos e as rondas do fim saem, com `truncado: true`; para a lista inteira, `GET .../hotel/prancheta`.
- **Erros:** 403 `SEM_PERMISSAO` (sem `hotel.ler`) ou módulo desligado, 429 `TELA_TAXA_EXCEDIDA` (600 aberturas por pessoa por hora).

**O que fazer:** em `painel.vue`, troque as quatro leituras da onda 2 e o `conferirSaidas` por um pedido a `telas/painel`; o `hotelStore.carregar()` (catálogo) fica. Os campos que o mock inventava (`saiHoje`, `impedimentos`, `saldoCentavos`) passam a vir de `saidas`. **6 + N pedidos em 3 ondas para 2 (catálogo e painel).**

**Pronto quando:** o painel abre com dois pedidos (aba Rede), o cuidador (sem `hotel.valores`) não vê saldo, e o veterinário (só `hotel.ler`) não vê a passagem.

### 9. Carteirinha do pet (app): `GET /tutor/me/telas/carteirinha/:petId`

**Rota nova.** Headers `X-Timezone` e `lang` como o `allinfos`. `Cache-Control: private, no-store`.

```jsonc
{
  "pet": { /* só o que a carteirinha desenha, com os MESMOS nomes do allinfos: id, nome, foto, especiePet,
              especieLabel, sexo, dataNascimento, createdAt, dogInfo...otherInfo, microchip, alergias,
              responsavelNome, responsavelTelefone, tutor.usuario { nome, telefone },
              pesosRegistro (só o mais recente), diagnosticos, alergiasEstruturadas, tratamentosFixos,
              vacinas (com gerouLembrete.ativo e proximaPendente.dataPrevista), documents */ },
  "qr": { "codigo": "...", "imagemUrl": "https://...", "publicSlug": "luna-123" },   // publicSlug só para o dono
  "qrPendente": false,
  "metricas": { "ok": true, "dados": { /* GET /pet/:id/qr/metricas */ } },        // só o dono
  "truncado": false,
  "semPermissao": [],             // ["metricas"] para a família
  "souDono": true
}
```

- **QR:** o servidor tenta gerar o QR uma vez antes de responder. Se não deu agora, `qr: null` e `qrPendente: true` (nunca 503). **Tire o laço de até 3 `allinfos` esperando o QR**; mostre "QR em preparo" e deixe a pessoa puxar para atualizar.
- **Família:** vê a carteirinha (o telefone do dono vem nulo, como no `allinfos`), sem `publicSlug` (o botão de compartilhar o link some) e sem métricas (a chave nem vem). O QR continua na tela dela e abre a mesma página pública: esconder o link não é uma proteção, é só a escolha do que cada um vê.
- `truncado: true` (raro, só com texto muito grande): uma lista perdeu itens do fim; o `allinfos` traz a lista inteira.
- O PDF da carteirinha (exportar) lê campos que a tela não desenha (o veterinário de contato): ele continua pelo `allinfos`, só quando a pessoa exporta.
- **Erros:** 400 (id com mais de 60 caracteres), 403 `OWNERSHIP_FORBIDDEN` (pet de outra conta; família num pet inativo), 404 (pet inexistente, o mesmo do `allinfos`), 429 `TELA_TAXA_EXCEDIDA` (300 aberturas por pessoa por hora).

**O que fazer:** em `petCard.tsx`, troque o `getPetAllInfo` + `loadMetricas` + o laço do QR por um pedido a `telas/carteirinha`; o objeto `pet` tem os nomes que a tela já lê. **De 2 a 5 pedidos para 1**, e o payload cai do prontuário inteiro para o que a carteirinha mostra.

**Pronto quando:** a carteirinha abre com um pedido, a família não vê o link nem as métricas, e um pet sem QR mostra "em preparo" sem ficar girando.

### 10. Pet (app): teto de texto

**Rota de sempre, regra nova** (achado `SEG-2026-12-10-PET-TEXTO-SEM-TETO`). `POST /pet` e `PATCH /pet/:id` recusam com 400 de validação o texto acima do teto, contado em caracteres como o banco conta (um emoji com o seletor de variação vale 2):

| Campo | Teto |
|---|---|
| `nome` | 80 |
| `responsavelNome` | 120 |
| `responsavelTelefone` | 30 |
| `responsavelEmail` | 254 |
| `responsavelCpf` | 20 |
| `alergias` | 2.000 |

**O que fazer no app:** o nome do pet em `addPet.tsx` e em `editPetProfile.tsx` **não tem `maxLength`**: ponha `maxLength={80}` nos dois (e no cadastro rápido, se houver outro input de nome). O app não tem campo de responsável nem de alergia em texto livre; se ganhar, use os tetos da tabela.

## Números (dev, API local, banco de dev em São Paulo; 20 aberturas)

| Tela | Antes | Depois |
|---|---|---|
| Home do app | 5 pedidos, p50 438 ms, 58 KB | 1 pedido, p50 442 ms, 47 KB |
| Agenda do dia com conta (portal) | 7 pedidos em 2 ondas, p50 722 ms | 2 pedidos (tela + selos do menu) em 1 onda, p50 472 ms |
| Início e Meu dia (portal) | 3 pedidos, p50 778 ms (p95 2,6 s) | 1 pedido, p50 784 ms (p95 0,8 s) |
| Lembretes concluídos, 2 pets (app) | 2 pedidos | 1 pedido (cresce com o número de pets) |
| Ficha do paciente com vínculo (portal) | 12 pedidos em 3 ondas, p50 1.386 ms | 1 pedido, p50 758 ms |
| Prontuário do pet (app) | 6 pedidos, p50 541 ms | 1 pedido, p50 538 ms |
| Painel do hotel (portal) | 8 pedidos em 3 ondas, p50 1.382 ms | 2 pedidos (catálogo e painel), p50 1.208 ms |
| Carteirinha (app) | 2 pedidos, p50 221 ms, 10,3 KB | 1 pedido, p50 297 ms, 1,9 KB |

Medido com a API e o script na mesma máquina, onde um pedido a menos quase não custa. No 4G e no portal pelo Railway, cada pedido a menos é uma ida e volta a menos (100 a 300 ms no celular). Detalhe na spec.
