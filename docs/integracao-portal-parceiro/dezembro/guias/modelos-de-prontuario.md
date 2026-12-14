# Modelos de prontuário e de anamnese (portal da clínica)

**Spec:** `docs/specs/2026/q4/q4-3/modelos-de-prontuario.md`
**Backend:** pronto em dev (pasta `wt/modelos-prontuario`), validado por unitários, integração no Postgres de dev e smoke HTTP. Ainda não está em produção. Revisto em 01/12 depois da auditoria: o que vai para a cópia do responsável mudou (seção 3.9), o 409 do autosave ficou mais leve (3.6) e o nome do modelo ganhou duas recusas novas (3.3).
**Módulo:** Clínica (`@ExigeModulo(CLINICA)`). Base das rotas: `/parceiro/portal/clinica`. Quem tem mais de um parceiro manda `?parceiroId=` em toda rota.

---

## 1. O que a tela faz (linguagem simples)

A clínica monta **modelos** para encurtar o atendimento. Um modelo é um texto pronto e/ou uma lista de perguntas (campos) para uma destas três partes do atendimento:

- **Anamnese** (o texto vai para "história");
- **Exame físico** (o texto vai para "observação do exame");
- **Evolução** (parte nova do atendimento: a nota de evolução clínica, muito usada no retorno).

No atendimento, o veterinário abre a lista de modelos da parte em que está, escolhe um, e:

- o **texto** do modelo entra **depois** do que ele já escreveu, separado por uma linha em branco (nada do que ele escreveu some, e não precisa confirmar);
- os **campos** aparecem como um bloco com as perguntas. As respostas salvam no autosave de sempre.

Há dois tipos de modelo:

- **da clínica**: a equipe toda usa. Quem cria e edita é o dono ou o gestor;
- **pessoais**: só de quem criou, nessa clínica. Qualquer veterinário cria os seus.

Toda clínica começa com **6 modelos prontos**, no idioma em que escreve: Anamnese geral, Consulta de vacinação, Exame físico padrão do cão, Exame físico padrão do gato, Retorno (evolução) e Evolução clínica (SOAP). Eles são modelos da clínica como os outros: dá para editar, arquivar e reordenar.

Um modelo pode valer só para algumas espécies. O seletor mostra só os da espécie do paciente.

Um campo pode ser **obrigatório**. Ele não atrapalha o rascunho; só impede **finalizar** enquanto estiver vazio.

Editar ou arquivar um modelo **não muda** atendimento antigo: o atendimento guarda o modelo como ele estava quando foi aplicado.

---

## 2. Quem pode o quê

| Ação | Permissão | Papéis |
|---|---|---|
| Gerir os modelos da clínica (listar, ver, criar, editar, duplicar, arquivar, ordenar) | `catalogo.gerir` | DONO, GESTOR |
| Gerir os seus modelos pessoais | `prontuario.escrever` (com CRMV) | DONO e VETERINÁRIO com CRMV |
| Seletor, prévia, aplicar, remover, responder, escrever a evolução | `prontuario.escrever` (com CRMV) | DONO e VETERINÁRIO com CRMV |
| Ler o que foi aplicado no atendimento | `prontuario.ler` | DONO, VETERINÁRIO, ENFERMAGEM |

A RECEPÇÃO não vê nada disso (403 `SEM_PERMISSAO`). Esconda os botões pelo `GET /parceiro/portal/eu`. O veterinário que cura os modelos da clínica recebe também o papel GESTOR (os papéis somam).

---

## 3. Para quem implementa

### 3.1 Modelos da clínica: `/parceiro/portal/clinica/modelos-de-prontuario` (`catalogo.gerir`)

| Método e caminho | Corpo | Resposta |
|---|---|---|
| `GET /modelos-de-prontuario?secao=&arquivados=` | `secao`: `ANAMNESE`, `EXAME_FISICO` ou `EVOLUCAO` (opcional). `arquivados=true` traz só os arquivados | 200 `ListaDeModelosDto` `{ itens: ModeloResumoDto[], limites: { ativos, maximoDeAtivos } }` |
| `GET /modelos-de-prontuario/:id` | | 200 `ModeloDto` |
| `POST /modelos-de-prontuario` | `CriarModeloDto` (abaixo). Mande `Idempotency-Key` | 201 `ModeloDto` |
| `PATCH /modelos-de-prontuario/:id` | `AtualizarModeloDto`: `versao` (obrigatória) e o que mudar. `campos` é a **lista inteira** | 200 `ModeloDto` com `versao` + 1 |
| `POST /modelos-de-prontuario/:id/duplicar` | `{ nome? }`. Aceita um modelo da clínica ou um pessoal **seu** (vira da clínica). Mande `Idempotency-Key` | 201 `ModeloDto` |
| `POST /modelos-de-prontuario/:id/arquivar` | sem corpo | 200 `ModeloDto` (`arquivadoEm` preenchido). Já arquivado: 200 sem efeito |
| `POST /modelos-de-prontuario/:id/desarquivar` | sem corpo | 200 `ModeloDto` (vai para o fim da parte) |
| `PUT /modelos-de-prontuario/ordem` | `{ secao, ids }`: **todos** os ativos daquela parte, na ordem nova | 200 `ListaDeModelosDto` da parte |

Na rota sem corpo (arquivar, desarquivar), **não mande** `Content-Type: application/json` sem corpo: o Fastify responde 400 antes da rota.

A **primeira leitura da lista** (gestão ou seletor) cria os 6 modelos iniciais, uma vez por clínica. Eles vêm com `inicial: true` e o autor é o sistema (não quem abriu a tela). Se a clínica arquivar um inicial, ele não volta.

### 3.2 Modelos pessoais: `/parceiro/portal/clinica/meus-modelos-de-prontuario` (`prontuario.escrever`)

As mesmas 8 rotas, com o mesmo corpo. O `duplicar` daqui aceita um modelo da **clínica** ("copiar para os meus") ou um pessoal seu, e o resultado é pessoal. Sem `nome`, a cópia mantém o nome (se estiver livre) ou ganha "(cópia)", "(cópia 2)"... no idioma do pedido.

### 3.3 Criar e editar: os campos do corpo

`CriarModeloDto`:

| Campo | Regra |
|---|---|
| `secao` | `ANAMNESE`, `EXAME_FISICO`, `EVOLUCAO`. Não muda depois (para outra parte, duplique e crie de novo) |
| `nome` | 1 a 80 caracteres, com algum que não é espaço nem acento solto. Único entre os ativos da mesma parte (e do mesmo dono, no pessoal), sem diferenciar acento e maiúscula |
| `texto?` | até 2000. `null` ou `""` limpa |
| `especies?` | lista de `Especie` sem repetir. Vazia ou ausente: todas |
| `campos?` | até 25, em ordem. Cada um é um `CampoDoModeloEntradaDto` |

`CampoDoModeloEntradaDto`:

| Campo | Regra |
|---|---|
| `rotulo` | 1 a 80 |
| `tipo` | `TEXTO_CURTO` (resposta até 120), `TEXTO_LONGO` (até 1000), `NUMERO`, `SIM_NAO`, `ESCOLHA_UNICA`, `ESCOLHA_MULTIPLA`, `DATA` |
| `obrigatorio?` | padrão `false` |
| `ajuda?` | dica sob o campo, até 160 |
| `unidade?`, `minimo?`, `maximo?`, `referenciaMinima?`, `referenciaMaxima?`, `casasDecimais?` (0 a 3, padrão 0) | **só no `NUMERO`**. `minimo`/`maximo`: o valor fora é recusado. `referencia*`: só marca abaixo, dentro ou acima; tem de caber nos limites |
| `opcoes?` | **só na escolha**: 2 a 15 opções de 1 a 60, sem repetir (sem diferenciar acento e maiúscula) |

A combinação errada (unidade em texto, opções faltando, limites invertidos...) dá 400 `MODELO_INVALIDO` com `reason` e `campo` (`campos.2.unidade`). Mostre a mensagem no campo indicado.

No `nome` (criar, editar e duplicar) há duas recusas com `campo: "nome"`:

- `NOME_SEM_LETRA`: o nome só tem acentos soltos (marcas sem letra), e fica vazio quando o sistema compara nomes;
- `NOME_LONGO_DEMAIS`: raro; acontece com nomes em escritas que crescem quando o acento é separado (coreano, por exemplo). Peça um nome mais curto.

**Aviso no editor (cópia do responsável).** Mostre no editor, perto dos campos, o que o responsável pelo pet pode receber na cópia do prontuário (o PDF que ele pede à clínica):

- só entram as respostas de modelos de **anamnese**;
- e só as de número, sim/não, escolha e data;
- **texto curto e texto longo nunca entram**, nem nada do **exame físico** e da **evolução**;
- o **nome do modelo** nunca aparece (o bloco se chama "Respostas da anamnese").

Sugestão de texto: "Na cópia do prontuário que o responsável pede, aparecem só as respostas de anamnese do tipo número, sim/não, escolha e data. Textos, exame físico, evolução e o nome do modelo ficam só na clínica." No editor de exame físico e de evolução: "As respostas desta parte não vão para a cópia do responsável." Isso ajuda quem cria uma pergunta de escolha com opções que não devem chegar ao responsável a usar texto curto no lugar.

### 3.4 Saída: `ModeloResumoDto` e `ModeloDto`

`ModeloResumoDto`: `id`, `escopo` (`CLINICA`, `PESSOAL`), `secao`, `nome`, `especies`, `ordem`, `versao`, `temTexto`, `totalDeCampos`, `camposObrigatorios`, `inicial`, `arquivadoEm`, `atualizadoEm`.

`ModeloDto` = resumo + `texto` + `campos[]` (`id`, `ordem`, `rotulo`, `tipo`, `obrigatorio`, `ajuda`, `unidade`, `minimo`, `maximo`, `referenciaMinima`, `referenciaMaxima`, `casasDecimais`, `opcoes`).

Guarde a `versao`: ela vai no `PATCH` do modelo e no aplicar (`versaoDoModelo`).

### 3.5 No atendimento

| Método e caminho | Permissão | Corpo | Resposta |
|---|---|---|---|
| `GET /atendimentos/:id/modelos/disponiveis?secao=` | `prontuario.escrever` | | 200 `{ secao, especie, clinica: ModeloResumoDto[], pessoais: ModeloResumoDto[], jaAplicados: string[] }` |
| `GET /atendimentos/:id/modelos/disponiveis/:modeloId` | `prontuario.escrever` | | 200 `ModeloDto` (a prévia) |
| `POST /atendimentos/:id/modelos` | `prontuario.escrever` | `{ modeloId, versaoDoModelo, versao, dispositivoId, dispositivoRotulo? }` | 201 `{ id, versao, semMudanca, lock, aplicacao: ModeloAplicadoDto, textoAnexadoEm }` |
| `POST /atendimentos/:id/modelos/:aplicacaoId/remover` | `prontuario.escrever` | `{ versao, dispositivoId }` | 200 `{ id, versao, semMudanca, lock }` |
| `GET /atendimentos/:id/modelos` | `prontuario.ler` | | 200 `ModelosDoAtendimentoDto` |

- `versao` e `dispositivoId` são **os do atendimento**, os mesmos do autosave. Aplicar e remover passam pelo mesmo lock e pela mesma versão do `PATCH`: **use a `versao` da resposta no próximo PATCH**.
- `jaAplicados`: os modelos que já estão neste atendimento. Mostre como "aplicado" e desabilite (o mesmo modelo entra uma vez só).
- `textoAnexadoEm`: o campo que recebeu o texto (`historia`, `observacao` ou `texto` da evolução), ou `null` quando o modelo não tinha texto. Releia esse campo no `GET` do atendimento (ou da evolução) para mostrar o texto novo.
- Remover tira o **bloco de campos** e as respostas. O texto que já entrou no campo livre **fica** (agora é do veterinário). Peça confirmação se o bloco tiver respostas.

`ModelosDoAtendimentoDto`:

```
{
  atendimentoId, status, versao,
  evolucao: { texto },
  aplicacoes: [{
    id, secao, modeloId, modeloNome, modeloVersao, modeloEscopo, textoAnexado, ordem,
    aplicadoEm, aplicadoPor: { profissionalId, nome },
    campos: [{ id, ordem, rotulo, tipo, obrigatorio, ajuda, unidade, minimo, maximo,
               referenciaMinima, referenciaMaxima, casasDecimais, opcoes, valor, referencia }]
  }],
  faltamParaFinalizar: [{ aplicacaoId, campoId, rotulo }]
}
```

- `modeloNome` e os `campos` são o **retrato** do modelo quando foi aplicado: use sempre estes, nunca o modelo atual.
- `valor`: texto; número; `true`/`false`; `"AAAA-MM-DD"` (data); lista de opções (`ESCOLHA_UNICA` com uma, `ESCOLHA_MULTIPLA` com várias); `null` sem resposta.
- `referencia`: `ABAIXO`, `DENTRO`, `ACIMA` (número com faixa de referência e com valor) ou `null`. Pinte o valor fora da faixa.
- `faltamParaFinalizar`: os obrigatórios vazios. Destaque esses campos antes de o veterinário tentar finalizar.

### 3.6 Responder e escrever a evolução: o PATCH de sempre

`PATCH /parceiro/portal/clinica/atendimentos/:id` (`prontuario.escrever`), com `versao` e `dispositivoId` como sempre.

**Respostas** (nas partes `ANAMNESE`, `EXAME_FISICO` e `EVOLUCAO`): a chave `modelos` dentro de `dados`, só com os campos que mudaram (1 a 150):

```json
{
  "secao": "EXAME_FISICO",
  "versao": 12,
  "dispositivoId": "aba-3f9c2b1e",
  "dados": {
    "modelos": {
      "respostas": [
        { "campoId": "<id do campo>", "valor": true },
        { "campoId": "<id>", "valor": 150 },
        { "campoId": "<id>", "valor": ["Crosta", "Pápula"] },
        { "campoId": "<id>", "valor": "2025-11-20" },
        { "campoId": "<id>", "valor": null }
      ]
    }
  }
}
```

- `campoId` é o `id` de `aplicacoes[].campos[]` (o do retrato), mandado na parte do bloco.
- A chave `modelos` está declarada em `AnamneseDadosDto`, `ExameFisicoDadosDto` e `EvolucaoDadosDto` no contrato: o tipo gerado já tem o campo.
- **409 `ATENDIMENTO_ALTERADO`:** o estado da parte que vem no 409 traz `modelos: { aplicacoes: [{ id }] }`, só os ids dos blocos (as respostas não vêm, para o 409 não ficar pesado). Para remontar os blocos, releia `GET .../atendimentos/:id/modelos`.
- Pode mandar `modelos` junto com os outros campos da parte (ex.: `historia` e `modelos` no mesmo PATCH da anamnese).
- `null` ou `""` limpa. Escolha única aceita a opção sozinha (`"Normal"`) ou numa lista de uma.

**Evolução** (parte nova): `{ "secao": "EVOLUCAO", "dados": { "texto": "..." } }` (até 4000; `null` limpa). A evolução não aparece no `GET` principal do atendimento: leia em `GET .../atendimentos/:id/modelos` (`evolucao.texto`). Ela entra na autoria (`EVOLUCAO` em `edicoes` e em `autores[].secoes`): trate o valor novo nos rótulos.

**Finalizar:** com obrigatório vazio, o `POST .../finalizar` responde 422 `ATENDIMENTO_INCOMPLETO` com `MODELO_CAMPO_OBRIGATORIO` em `faltam`. Mostre os campos de `faltamParaFinalizar`.

### 3.7 Códigos de erro

| HTTP | `codigo` | Quando | O que a tela faz |
|---|---|---|---|
| 400 | `MODELO_INVALIDO` (`reason`, `campo`) | definição do modelo que não fecha | mostra no campo indicado |
| 400 | `ATENDIMENTO_INVALIDO` (`reason`, `campo`) | resposta errada: `TIPO_ERRADO`, `TEXTO_LONGO_DEMAIS`, `FORA_DOS_LIMITES`, `CASAS_DEMAIS`, `OPCAO_INEXISTENTE`, `OPCAO_REPETIDA`, `DATA_INVALIDA`, `CAMPO_REPETIDO` | marca a resposta `modelos.respostas.N.valor` |
| 403 | `OWNERSHIP_FORBIDDEN` | modelo de outra clínica, pessoal de outra pessoa, inexistente; atendimento de outra clínica ou de cliente anonimizado; campo de outro atendimento | "Sem acesso" e recarrega |
| 403 | `SEM_PERMISSAO`, `CRMV_OBRIGATORIO` | papel sem a permissão; sem CRMV | esconde o botão |
| 409 | `MODELO_ALTERADO` (`versaoAtual`) | editou ou aplicou com a versão velha do modelo (outra pessoa mudou) | recarrega o modelo (ou a prévia) e tenta de novo |
| 409 | `MODELO_ARQUIVADO` | aplicar ou editar modelo arquivado (aba antiga) | recarrega o seletor |
| 409 | `MODELO_JA_APLICADO` (`aplicacaoId`) | o modelo já está no atendimento | recarrega os blocos |
| 409 | `MODELO_NOME_EM_USO` | outro ativo da mesma parte com esse nome | pede outro nome |
| 409 | `MODELO_ORDEM_DESATUALIZADA` | alguém criou ou arquivou enquanto você ordenava | recarrega a lista |
| 409 | `ATENDIMENTO_FINALIZADO`, `ATENDIMENTO_ANULADO`, `ATENDIMENTO_ALTERADO`, `EDICAO_EM_OUTRO_DISPOSITIVO`, `EDICAO_ASSUMIDA` | as regras do autosave | como no autosave |
| 422 | `MODELO_DE_OUTRA_ESPECIE` (`especies`) | modelo de outra espécie | não acontece pelo seletor; recarrega |
| 422 | `MODELO_TEXTO_NAO_CABE` (`campo`, `limite`, `disponivel`) | o texto do modelo não cabe no que já está escrito | "Encurte o texto do campo" |
| 422 | `MODELO_LIMITE` (`reason`, `limite`) | `MODELOS_DA_CLINICA` (200 ativos), `TOTAL_DA_CLINICA` (1000), `MODELOS_PESSOAIS` (50), `TOTAL_PESSOAL` (200), `APLICADOS_NA_SECAO` (2 por parte) | explica o limite |
| 422 | `ATENDIMENTO_INCOMPLETO` com `MODELO_CAMPO_OBRIGATORIO` | finalizar com obrigatório vazio | mostra os obrigatórios |
| 429 | `MODELO_TAXA_EXCEDIDA`, `ATENDIMENTO_TAXA_EXCEDIDA` (`tenteDeNovoEmSegundos`) | muitas gravações | espera e tenta |

As mensagens (`message`) vêm no idioma do pedido, nos 6 idiomas.

### 3.8 Estados da tela

- **Gestão:** lista por parte, com arrastar para ordenar (`PUT .../ordem`), filtro de arquivados, editor de campos (tipo, obrigatório, opções, número com unidade e faixas), espécies.
- **Seletor no atendimento:** vazio ("Nenhum modelo para esta espécie"), lista (clínica e meus, separados), item "já aplicado" desabilitado, prévia.
- **Bloco aplicado:** título com o `modeloNome`, campos por tipo, obrigatórios marcados, valor fora da faixa destacado, botão remover (com confirmação se houver resposta).
- **Finalizado ou anulado:** os blocos em leitura (sem seletor, sem remover).
- **Somente leitura** (enfermagem, outro dispositivo): mostra os blocos sem editar.

### 3.9 O que não muda

- O resumo do app (o que o responsável recebe) **não leva** nada dos modelos.
- A **cópia do prontuário** (o PDF que o responsável pede) traz, por atendimento, só o bloco **"Respostas da anamnese"** com "rótulo: valor" das respostas de número, sim/não, escolha e data dos modelos de anamnese. Texto curto e longo, exame físico, evolução e o nome do modelo **não entram** (regra J2 conservadora, como a anamnese nativa). Nada a fazer no front da cópia; o aviso fica no editor (seção 3.3).
- A escuta por voz continua preenchendo a anamnese. Se o veterinário aplicar um modelo depois, o texto entra depois do que a escuta escreveu.
- Notificação nova: nenhuma.

---

## 4. Contrato

Os tipos estão no `contrato/openapi.json`: `CriarModeloDto`, `AtualizarModeloDto`, `CampoDoModeloEntradaDto`, `DuplicarModeloDto`, `OrdemDosModelosDto`, `ModeloResumoDto`, `ModeloDto`, `ListaDeModelosDto`, `AplicarModeloDto`, `RemoverModeloAplicadoDto`, `ModelosDisponiveisDto`, `ModelosDoAtendimentoDto`, `ModeloAplicadoDto`, `CampoAplicadoDto`, `ModeloAplicadoNaGravacaoDto`, `RemocaoDoModeloDto`, `EvolucaoDadosDto`, `RespostasDosModelosDto`. O enum `SecaoDoAtendimento` ganhou `EVOLUCAO`; o `CodigoClinico` ganhou os 10 códigos `MODELO_*`.
