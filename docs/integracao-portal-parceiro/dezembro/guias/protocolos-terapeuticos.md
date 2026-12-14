# Kits de prescrição e protocolos terapêuticos (portal da clínica)

**Spec:** `docs/specs/2026/q4/q4-3/kits-de-prescricao-e-protocolos.md`
**Backend:** pronto em dev, validado por unitários (golden de dose), integração no Postgres de dev e smoke HTTP (`npm run script:smoke-protocolo`). Revisto em 10/12 depois da auditoria: o aplicar exige a `chaveDaPrevia` (3.4), a prévia traz os textos que vão ao responsável, há uma rota para o veterinário ler o kit inteiro, e a conta da dose mudou para doses muito pequenas (3.6). **Fatia 2 (10/12):** os exames do kit viram um **pedido de exame estruturado**, o mesmo da tela de exames (3.4: `exame` na prévia, `pedidoDeExame` no aplicar e `pedidoDeExameId` na resposta).
**Módulo:** Clínica (`@ExigeModulo(CLINICA)`). Base das rotas: `/parceiro/portal/clinica`. Quem tem mais de um parceiro manda `?parceiroId=` em toda rota.
**App do responsável:** nada novo. Ele vê a receita de sempre (PDF e lembretes) e as orientações no resumo liberado. Nenhum push novo.

---

## 1. O que a tela faz (linguagem simples)

O veterinário monta uma vez a "receita de sempre" de um caso, por exemplo **Gastroenterite aguda no cão**: os remédios (com via, de quantas em quantas horas e por quantos dias), os exames que costuma pedir e a orientação para o responsável. Isso é um **kit**.

No atendimento, ele escolhe o kit e vê uma **prévia**: para cada remédio, a dose **já calculada para o peso deste paciente**. O kit **nunca guarda a dose em mg**: ele diz só em que ponto da faixa do bulário a dose fica (início, meio ou fim da faixa **da espécie do paciente**), e o sistema faz a conta na hora. Por isso o mesmo kit dá doses diferentes para um gato de 3,2 kg e um cão de 38 kg.

Alguns itens pedem que o veterinário confirme antes (o kit nunca confirma sozinho):

- **alergia**: o paciente tem alergia registrada ao remédio ou à classe dele (ex.: "alergia a penicilinas" e a amoxicilina);
- **dose arredondada**: o comprimido não parte na conta exata (ex.: 32 mg viraria 1/4 de comprimido de 250 mg, que dá 62,5 mg);
- **fora da faixa**: o bulário não traz a espécie, ou a dose ficou acima do usual;
- **peso fora do comum** para a espécie (provável erro de digitação).

Outros itens **não podem** ser prescritos por kit para este paciente (recusados): remédio **proibido na espécie**, dose muito acima da faixa, menos de 1/8 de comprimido, sem peso, remédio sem dose por kg no bulário (a pomada: ele informa a quantidade), mais de 10 remédios no atendimento, orientação que não cabe. E um remédio que **saiu do catálogo** depois que o kit foi montado aparece como **indisponível**.

Ao **aplicar**, é **tudo ou nada**: se algum item ainda pede confirmação, foi recusado ou está indisponível, **nada** é aplicado e a resposta traz a avaliação de todos os itens (a mesma da prévia). O veterinário então confirma o que falta, ajusta a dose de um item ou **deixa o item de fora** de propósito. Nunca um item some sem ele escolher.

Aplicado, o kit vira:

- **prescrições** normais do atendimento (as mesmas da tela de receita: dá para editar, remover e fazer a receita);
- um **pedido de exame** com todos os exames do kit, o mesmo que o veterinário faria à mão na tela de exames: aparece na lista de pedidos do atendimento e na fila de exames da clínica, recebe o resultado, é finalizado e liberado ao responsável como qualquer pedido. Na prévia, o veterinário pode informar a suspeita clínica, se é urgente e o laboratório (como no pedido à mão); a suspeita vai também ao rascunho do PDF do pedido (para imprimir ou mandar ao laboratório);
- as **orientações** do kit anexadas às orientações do atendimento (vão ao responsável quando o resumo for liberado).

Cada kit é aplicado **uma vez por atendimento**. O atendimento guarda o "retrato" do kit (nome, versão e o que aconteceu com cada item); editar o kit depois não muda o atendimento.

Há dois tipos de kit, como os modelos de prontuário:

- **da clínica**: a equipe toda usa; quem cria e edita é o dono ou o gestor;
- **pessoais**: só de quem criou, nessa clínica.

Não existe kit pronto da PetJourney: a responsabilidade clínica é da clínica.

---

## 2. Quem pode o quê

| Ação | Permissão | Papéis |
|---|---|---|
| Gerir os kits da clínica (listar, ver, criar, editar, duplicar, arquivar, desarquivar, ordenar) | `catalogo.gerir` | DONO, GESTOR |
| Gerir os seus kits pessoais | `prontuario.escrever` (com CRMV) | DONO e VETERINÁRIO com CRMV |
| Seletor do atendimento e ver o que foi aplicado | `prontuario.ler` | DONO, VETERINÁRIO, ENFERMAGEM |
| Ler o kit inteiro no atendimento, prévia e aplicar | `prontuario.escrever` (com CRMV) | DONO e VETERINÁRIO com CRMV |

A RECEPÇÃO não vê nada disso (403 `SEM_PERMISSAO`). Esconda os botões pelo `GET /parceiro/portal/eu`.

---

## 3. Para quem implementa

### 3.1 Kits da clínica: `/parceiro/portal/clinica/protocolos` (`catalogo.gerir`)

| Método e caminho | Corpo | Resposta |
|---|---|---|
| `GET /protocolos?arquivados=` | `arquivados=true` traz só os arquivados | 200 `ListaDeProtocolosDto` `{ itens: ProtocoloResumoDto[], limites: { ativos, maximoDeAtivos } }` |
| `GET /protocolos/:id` | | 200 `ProtocoloDto` (com os itens) |
| `POST /protocolos` | `CriarProtocoloDto`. Mande `Idempotency-Key` | 201 `ProtocoloDto` |
| `PATCH /protocolos/:id` | `{ versao, nome?, indicacao?, especies?, itens? }`. `itens` é a **lista inteira** (os ids dos itens mudam) | 200 `ProtocoloDto` com `versao` + 1 |
| `POST /protocolos/:id/duplicar` | `{ nome? }`. Aceita um kit da clínica ou um pessoal **seu** (vira da clínica). Mande `Idempotency-Key` | 201 `ProtocoloDto` |
| `POST /protocolos/:id/arquivar` | sem corpo | 200 `ProtocoloDto`. Já arquivado: 200 sem efeito |
| `POST /protocolos/:id/desarquivar` | sem corpo | 200 `ProtocoloDto` (vai para o fim da lista) |
| `PUT /protocolos/ordem` | `{ ids }`: **todos** os ativos, na ordem nova | 200 `ListaDeProtocolosDto` |

Na rota sem corpo, **não mande** `Content-Type: application/json` (o Fastify responde 400).

### 3.2 Kits pessoais: `/parceiro/portal/clinica/meus-protocolos` (`prontuario.escrever`)

As mesmas 8 rotas, com o mesmo corpo. O `duplicar` daqui aceita um kit da **clínica** ("copiar para os meus") ou um pessoal seu. Sem `nome`, a cópia mantém o nome (se estiver livre) ou ganha "(cópia)", "(cópia 2)"... no idioma do pedido.

### 3.3 Criar e editar: os campos

`CriarProtocoloDto`:

| Campo | Regra |
|---|---|
| `nome` | 1 a 80 caracteres. Único entre os ativos do mesmo escopo (e dono), sem diferenciar acento e maiúscula: senão 409 `PROTOCOLO_NOME_EM_USO` |
| `indicacao` | opcional, até 300. Só para a equipe (nunca vai ao responsável) |
| `especies` | opcional. Vazio: todas. Com espécies, o seletor só mostra o kit para elas e aplicar em outra dá 422 `PROTOCOLO_OUTRA_ESPECIE` |
| `itens` | 1 a 15 itens, até 10 remédios (acima: 400 `PROTOCOLO_ITENS_DEMAIS` com `reason` `TOTAL` ou `MEDICAMENTOS`) |

Cada item (`ItemDoProtocoloEntradaDto`), pelo `tipo`:

| `tipo` | Campos | Regra |
|---|---|---|
| `MEDICAMENTO` | `medicamentoId`, `via`, `frequenciaHoras` (1 a 720), `duracaoDias` (1 a 3650; ausente ou null = uso contínuo), `reavaliarEmDias` (1 a 730, só no uso contínuo), `pontoDaFaixa` (`INICIO`, `MEIO`, `FIM`; padrão `INICIO`), `instrucoes` (até 300, o que o responsável lê), `critico` | Remédio do catálogo que a clínica prescreve (o global revisado ou o dela); a via tem de ser uma das do catálogo; com espécies no kit, o remédio não pode ser proibido em nenhuma delas |
| `EXAME` | `exameId` | Exame do catálogo da clínica ou global, ativo |
| `ORIENTACAO` | `orientacao` (até 1000) | Vai às orientações do atendimento |

**Nunca mande dose** no item: `mgPorKg`, `quantidade`, `fracao` ou `mgPorAdministracao` dão 400 (o campo não existe). Combinação que não fecha com o tipo: 400 `PROTOCOLO_INVALIDO` com `reason` (`MEDICAMENTO_OBRIGATORIO`, `VIA_OBRIGATORIA`, `FREQUENCIA_OBRIGATORIA`, `REAVALIACAO_SO_NO_USO_CONTINUO`, `CAMPO_DE_OUTRO_TIPO`, `EXAME_OBRIGATORIO`, `ORIENTACAO_OBRIGATORIA`, `MEDICAMENTO_REPETIDO`, `EXAME_REPETIDO`, `VIA_NAO_PERMITIDA` com `viasPermitidas`, `MEDICAMENTO_PROIBIDO_NA_ESPECIE` com `especie`) e `campo` (`itens.<i>.<campo>`). Remédio ou exame fora do catálogo da clínica: 403.

Editar com a versão velha: 409 `PROTOCOLO_ALTERADO` com `versaoAtual` (recarregue). Editar arquivado: 409 `PROTOCOLO_ARQUIVADO`.

Na leitura (`ProtocoloDto.itens[]`), o remédio e o exame vêm com `nome` no idioma do pedido e `disponivel`. **Mostre o item com `disponivel: false` marcado** ("saiu do catálogo"): ele vai sair como indisponível no atendimento.

### 3.4 No atendimento: `/parceiro/portal/clinica/atendimentos/:id/protocolos`

| Método e caminho | Permissão | Resposta |
|---|---|---|
| `GET /atendimentos/:id/protocolos/disponiveis` | `prontuario.ler` | 200 `{ especie, clinica: ProtocoloResumoDto[], pessoais: ProtocoloResumoDto[], jaAplicados: string[] }` (só os da espécie do paciente) |
| `GET /atendimentos/:id/protocolos/:protocoloId` | `prontuario.escrever` | 200 `ProtocoloDto`: o kit inteiro (itens, instruções, orientações) para o veterinário ler antes de aplicar. O VETERINÁRIO não tem `catalogo.gerir` e não lê o kit pela gestão. Só o kit que ele pode usar, ativo (senão 409 `PROTOCOLO_ARQUIVADO`) e da espécie do paciente (senão 422 `PROTOCOLO_OUTRA_ESPECIE`) |
| `GET /atendimentos/:id/protocolos/:protocoloId/previa?pesoKg=` | `prontuario.escrever` | 200 `PreviaDoProtocoloDto` |
| `POST /atendimentos/:id/protocolos/:protocoloId/aplicar` | `prontuario.escrever` | 201 `ProtocoloAplicadoNaGravacaoDto`. Mande `Idempotency-Key` |
| `GET /atendimentos/:id/protocolos` | `prontuario.ler` | 200 `{ atendimentoId, aplicacoes: ProtocoloAplicadoDto[] }` |

**Prévia** (`PreviaDoProtocoloDto`): `versaoDoProtocolo` e **`chaveDaPrevia`** (mande os dois no aplicar), `versaoDoAtendimento`, `especie`, `peso` (`{ kg, origem }`: `INFORMADO`, `EXAME` ou `CADASTRO`; null sem peso), `prontoParaAplicar` (todos `PRONTO`) e `itens[]` (`AvaliacaoDoItemDto`), um por item, na ordem do kit:

| Campo | O que é |
|---|---|
| `itemId`, `ordem`, `tipo`, `nome` | O item (nome no idioma do atendimento) |
| `via`, `frequenciaHoras`, `duracaoDias`, `reavaliarEmDias`, `critico` | O que o kit guarda do remédio (`duracaoDias` null: uso contínuo) |
| `instrucoes`, `orientacao` | **O texto que vai ao responsável**: as instruções do remédio (na receita) e a orientação (nas orientações do atendimento). Mostre na prévia: o veterinário aplica o que leu |
| `situacao` | `PRONTO`, `EXIGE_CONFIRMACAO`, `RECUSADO`, `INDISPONIVEL` (no erro do aplicar também `DEIXADO`) |
| `confirmacoes` | Em `EXIGE_CONFIRMACAO`: quais faltam (`ALERGIA`, `DOSE_ARREDONDADA`, `FORA_DA_FAIXA`, `PESO_IMPLAUSIVEL`) |
| `motivo` | Em `RECUSADO` e `INDISPONIVEL`: `ESPECIE_PROIBIDA`, `DOSE_MUITO_ACIMA_DA_FAIXA`, `DOSE_MENOR_QUE_UM_QUARTO_DE_COMPRIMIDO`, `VIA_NAO_PERMITIDA`, `PESO_AUSENTE`, `SEM_DOSE_NO_CATALOGO`, `PRESCRICAO_LIMITE`, `ORIENTACAO_NAO_CABE`, `EXAME_ITENS_DEMAIS` (a regra do pedido de exame: até 20 exames; `detalhes.limite`), `ITEM_INDISPONIVEL` (no exame: saiu do catálogo da clínica)... |
| `exame` | **Novo (fatia 2).** No item `EXAME`: o que vai ao pedido de exame. `{ exameId, nome, grupo, parametros }`: `nome` e `grupo` são os que o pedido grava (o `nome` daqui é o do catálogo, sem tradução, enquanto o `nome` do item vem no idioma do atendimento: mostre este como "vai ao pedido como"); `parametros` é quantos parâmetros estruturados o catálogo tem para esse exame. Com `parametros` maior que 0, o resultado se digita pelos parâmetros (com faixa e seta); com 0 (ex.: ultrassom), o exame entra no mesmo pedido e o resultado se digita com valores de nome livre. Mostre isso na prévia ("resultado estruturado" ou "resultado em texto"). `null` nos outros tipos e no exame `INDISPONIVEL` |
| `dose` | Remédio: `origem` (`FAIXA` ou `AJUSTE`), `pontoDaFaixa`, `faixa` (`mgKgMin`, `mgKgMax`, `origem` `ESPECIE` ou `GERAL`), `mgPorKg`, `mgPorAdministracao` (a conta), `quantidade`, `unidade`, `fracao`, **`mgReal`** (o que o animal recebe de verdade) e `aproximado` |
| `avisos` | Os avisos do bulário (`ALERGIA`, `REATIVIDADE_CRUZADA`, `ACIMA_DA_USUAL`, `SEM_DOSE_DA_ESPECIE`, `CUIDADO`...) |
| `detalhes` | O que a regra devolveu (ex.: `limiteMgKg`, `quantidadeExata`, `disponivel`) |

Mostre **sempre o `mgReal`** ao lado da quantidade: quando a fração do comprimido não fecha, é ele que diz quanto o animal recebe. Sem peso, os remédios saem `RECUSADO` com `PESO_AUSENTE`: peça o peso e chame de novo com `?pesoKg=`.

**Aplicar** (`AplicarProtocoloDto`):

| Campo | Regra |
|---|---|
| `versao`, `dispositivoId` | Os do atendimento (o mesmo lock e versão do PATCH) |
| `versaoDoProtocolo` | A da prévia. Mudou depois: 409 `PROTOCOLO_ALTERADO` (recarregue a prévia) |
| `chaveDaPrevia` | **Obrigatória**: a da prévia que a tela mostrou. O aplicar refaz a prévia; se o peso, os alertas ou a dose de algum item mudaram (ex.: alguém trocou o peso no cadastro, ou criou um alerta de alergia), 409 `PROTOCOLO_PREVIA_DESATUALIZADA` com `itens` (a prévia nova) e `chaveDaPrevia` (a nova): mostre a prévia nova, peça as confirmações de novo e reenvie com a chave nova |
| `pesoKg` | O mesmo da prévia, se ela usou um |
| `confirmacoes` | `[{ itemId, tipo }]`, **item a item, exatamente as que a prévia pediu** (as `confirmacoes` de cada item em `EXIGE_CONFIRMACAO`). Uma confirmação vale só para o item dela. **Nunca um "confirmar tudo"**: confirmação que o item não pediu (ou de item deixado de fora) dá 400 `PROTOCOLO_CONFIRMACAO_NAO_PEDIDA` com `itemId`, `tipo` e `campo`, e nada é aplicado. Com `ajustesDeDose`, as que valem são as que o 409 `PROTOCOLO_EXIGE_CONFIRMACAO` daquele ajuste pediu |
| `ajustesDeDose` | `[{ itemId, mgPorKg }]` ou `[{ itemId, quantidade }]`: a dose decidida no ato para um item (opcional). Passa pelas mesmas regras: acima de 3x o teto da faixa, recusado; acima da faixa, pede `FORA_DA_FAIXA`. Para mostrar a conta de um ajuste antes de aplicar, use o `POST /parceiro/portal/clinica/dose/calcular` |
| `itensDeixados` | Os `itemId` que o veterinário deixa de fora (o recusado ou indisponível que ele viu). Deixar todos: 400 `PROTOCOLO_INVALIDO` `NADA_A_APLICAR` |
| `pedidoDeExame` | **Novo (opcional).** `{ indicacao?, urgente?, laboratorio? }` do pedido de exame que o kit cria, com as mesmas regras do pedido feito à mão na tela de exames: `indicacao` é a suspeita clínica (até 1000 caracteres; vai também ao PDF do pedido), `urgente` (padrão falso), `laboratorio` ("Interno" ou o nome do laboratório, até 120). Texto vazio vale como não informado. **Esses três campos não mudam depois de criado o pedido**: mostre os campos na prévia, só quando ela tem algum exame `PRONTO`, e mande no aplicar. Sem `pedidoDeExame`, o pedido nasce sem indicação, não urgente e sem laboratório. Mandado com o kit sem exame (ou com todos os exames deixados de fora): 400 `PROTOCOLO_INVALIDO` `reason` `PEDIDO_SEM_EXAME`, nada aplicado. Texto acima do limite ou campo desconhecido: 400 |

Resposta 201: `{ id, versao (a nova do atendimento: use no próximo PATCH), lock, aplicacao: ProtocoloAplicadoDto, orientacoesAnexadas }`. O `aplicacao.itens[]` traz, por item, `resultado` (`APLICADO` ou `DEIXADO`), `prescricaoId` (remédio), **`pedidoDeExameId`** (exame, **campo novo**: o pedido de exame estruturado, o mesmo id em todos os exames do kit; abra com `GET /parceiro/portal/clinica/pedidos-de-exame/:id`) e `documentoId` (exame: o rascunho do PDF do pedido, o `documentoClinicoId` do pedido; continua igual; se o rascunho do PDF for descartado, a leitura devolve `null`). Depois de aplicar, **recarregue** as prescrições (`GET /atendimentos/:id/prescricoes`), os pedidos de exame (`GET /atendimentos/:id/pedidos-de-exame`), os documentos e a conduta.

Kit aplicado **antes de 10/12/2026** (só documento, sem pedido estruturado): `pedidoDeExameId` vem `null` e o `documentoId` continua. Não há migração retroativa; nessa linha a tela mostra só o documento.

Se o nome de um exame mudar no catálogo depois da prévia, o aplicar devolve 409 `PROTOCOLO_PREVIA_DESATUALIZADA` com a prévia nova (a chave considera o que vai ao pedido de exame): mostre a prévia nova e reenvie com a chave nova.

**Nada aplicado** (o corpo traz `itens`, a avaliação de todos, igual à prévia):

| Status e código | Quando | O que a tela faz |
|---|---|---|
| 409 `PROTOCOLO_EXIGE_CONFIRMACAO` | Falta a confirmação de algum item | Mostra os itens em `EXIGE_CONFIRMACAO` com um "estou ciente" por confirmação e reenvia |
| 422 `PROTOCOLO_ITEM_RECUSADO` | Regra dura num item | Mostra o motivo; o veterinário ajusta a dose ou deixa o item de fora |
| 409 `PROTOCOLO_ITEM_INDISPONIVEL` | Remédio ou exame saiu do catálogo | Deixa o item de fora ou corrige o kit |
| 409 `PROTOCOLO_PREVIA_DESATUALIZADA` | O peso, os alertas ou a dose mudaram depois da prévia | Mostra a prévia nova (`itens`) e usa a `chaveDaPrevia` nova |

Esses 409/422 também trazem `chaveDaPrevia`.

Outros erros do aplicar: 409 `PROTOCOLO_JA_APLICADO` (`aplicacaoId`; o kit já está no atendimento, trate como aplicado), 409 `PROTOCOLO_ARQUIVADO`, 409 `RECEITA_ATENDIMENTO_FECHADO` (atendimento finalizado) e `ATENDIMENTO_ANULADO`, 409 `ATENDIMENTO_ALTERADO`, `EDICAO_EM_OUTRO_DISPOSITIVO`, `EDICAO_ASSUMIDA` e `CADASTRO_MESCLADO` (os de sempre do atendimento), 422 `PROTOCOLO_OUTRA_ESPECIE`, 403 (atendimento ou kit alheio, ou sem permissão).

### 3.5 Erros novos (todos no enum `CodigoClinico` do contrato)

`PROTOCOLO_CONFIRMACAO_NAO_PEDIDA` (400), `PROTOCOLO_PREVIA_DESATUALIZADA` (409), `PROTOCOLO_ALTERADO`, `PROTOCOLO_NOME_EM_USO`, `PROTOCOLO_OUTRA_ESPECIE`, `PROTOCOLO_ITENS_DEMAIS`, `PROTOCOLO_JA_APLICADO`, `PROTOCOLO_ITEM_INDISPONIVEL`, `PROTOCOLO_EXIGE_CONFIRMACAO`, `PROTOCOLO_ITEM_RECUSADO`, `PROTOCOLO_ARQUIVADO`, `PROTOCOLO_LIMITE` (`reason`: `PROTOCOLOS_DA_CLINICA` 200 ativos, `PROTOCOLOS_PESSOAIS` 50, `TOTAL_DA_CLINICA` 1000, `TOTAL_PESSOAL` 200), `PROTOCOLO_INVALIDO`, `PROTOCOLO_ORDEM_DESATUALIZADA`, `PROTOCOLO_TAXA_EXCEDIDA` (429). A mensagem (`message`) já vem no idioma do pedido; a tela decide pelo `codigo`.

### 3.6 A conta da dose (vale para o kit, a receita e a internação)

Desde 10/12, a quantidade sai do mg **exato** (peso × mg/kg). O `mgPorAdministracao` é só para mostrar: 2 casas, e **3 casas abaixo de 0,05 mg** (ex.: meloxicam no gato de 1,7 kg mostra 0,034 mg, não 0,03). O `mgReal` (quantidade × concentração) é o que o animal recebe. A faixa do bulário confere o mg/kg que o animal **recebe**: o comprimido partido que passa da faixa (1/4 de 250 mg num gato de 3,2 kg dá 19,5 mg/kg) pede também `FORA_DA_FAIXA`, além de `DOSE_ARREDONDADA`. Para a tela, nada muda no contrato: siga as `confirmacoes` que vierem.

### 3.7 Tipos de notificação

Nenhum. Aplicar um kit não manda push a ninguém.

---

## 4. Pronto quando

1. A biblioteca de kits da clínica e a dos pessoais criam, editam (com a versão), duplicam, arquivam, desarquivam e reordenam; o item que saiu do catálogo aparece marcado.
2. O formulário do item não tem campo de dose: só o ponto da faixa (início, meio, fim).
3. No atendimento, o botão "Aplicar kit" abre o seletor só com os kits da espécie do paciente e marca os já aplicados.
4. A prévia mostra, por remédio, a dose do peso do paciente com o **mg real**, os avisos, as instruções e a orientação que vão ao responsável, e um "estou ciente" por confirmação pedida (nunca um "confirmar tudo"); recusados e indisponíveis aparecem com o motivo e a opção de deixar de fora. O veterinário consegue abrir o kit inteiro pela rota do atendimento.
5. Aplicar manda a `chaveDaPrevia` e só as confirmações pedidas. Sem uma confirmação, a tela mostra o 409 com os itens e não muda nada; com a prévia desatualizada, mostra a prévia nova; com tudo certo, atualiza as prescrições, os pedidos de exame (o do kit aparece na lista do atendimento e abre pelo `pedidoDeExameId`) e as orientações.
6. Com o mesmo kit, um gato de 3,2 kg e um cão de 38 kg mostram doses diferentes (o caso de teste do smoke: metronidazol 32 mg viram 1/4 de comprimido, 62,5 mg, no gato; 380 mg viram 1 e 1/2, 375 mg, no cão).
7. Na prévia, cada exame diz se o resultado vai ser estruturado (`exame.parametros` maior que 0) ou em texto (0).
8. Com exame `PRONTO` na prévia, a tela oferece a suspeita clínica, a urgência e o laboratório do pedido (`pedidoDeExame`), e o pedido criado mostra os três.
