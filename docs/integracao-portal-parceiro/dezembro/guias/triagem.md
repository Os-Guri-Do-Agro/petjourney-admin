# Handoff: triagem e fila por prioridade (portal e app do parceiro)

Spec: `docs/specs/2026/q4/q4-3/triagem-e-fila-por-prioridade.md` (fatias 4a e 4b). Contrato: `contrato/openapi.json` (tag `parceiro-portal`; o enum de erros e o `CodigoClinico`). Tudo só no módulo **CLINICA**. Prefixo: `/parceiro/portal/clinica` (mande `?parceiroId=` quando o usuário tem mais de um parceiro). Horas sempre no fuso da clínica, com o offset (ex.: `2026-12-10T10:10:00-04:00`).

## O que a tela faz (em linguagem simples)

- **Na chegada:** a recepção marca "chegou" como hoje e pode escrever uma **queixa curta** ("vomitando desde ontem", até 200 caracteres) e ligar o **sinal de atenção** ("chamar um profissional agora"). O sinal só sobe: depois de ligado, não desliga.
- **O sinal marcado antes da chegada** (o responsável ligou: "chego em 10 minutos") fica gravado e **chama a equipe quando o animal chega**, mesmo na chegada simples (sem triagem no corpo). Antes da chegada ninguém é chamado.
- **Chamar de novo:** se o animal piora na sala (com ou sem cor), a recepção toca **"Chamar de novo"** (`chamarDeNovo: true`). A equipe é chamada outra vez, **no máximo uma vez a cada 10 minutos** por chegada: a triagem traz `proximaChamadaEm`; desligue o botão até lá. Com cor, o paciente fica **"falta reavaliar"** (`faltaReavaliar: true`) e sobe na fila para o nível do Laranja até um profissional reavaliar (a cor fica; a reavaliação, mesmo com a mesma cor, tira o selo).
- **Depois da cor, a queixa só muda pela reclassificação** (o profissional manda a queixa nova junto com a cor). O registro da recepção que tenta trocar a queixa de quem já tem cor recebe 409 `TRIAGEM_QUEIXA_DEPOIS_DA_COR`: na tela, deixe a queixa só leitura para a recepção quando há cor. Cada cor do histórico mostra a queixa que valia nela.
- **A cor:** só um **profissional** dá a cor de prioridade (veterinário ou enfermagem com ficha de profissional ativa na clínica). Cinco cores, da mais urgente à menos: Vermelho (Imediato), Laranja (Muito urgente), Amarelo (Urgente), Verde (Padrão), Azul (Não urgente). Cada cor dada fica no **histórico** com quem deu, quando e, se a prioridade baixou, o **motivo** (obrigatório).
- **A fila da sala de espera:** o servidor ordena. Primeiro a cor; quem tem só o sinal (sem cor) entra como **Laranja provisório**, com o selo "falta triar"; quem não tem nada entra como **Verde** (a fila de hoje, por ordem de chegada). Empate: quem chegou antes. **Não reordene no front.**
- **A meta de espera** de cada cor (0, 15, 30, 120 e 240 minutos) é só **alerta**: o item passa a `acimaDoAlvo: true` e a tela destaca. Nada impede atender fora de ordem.
- **Emergência avulsa (botão "Emergência"):** em um clique abre a ficha rápida (animal sem nome, responsável não identificado), o agendamento de emergência já na sala de espera e a triagem com o sinal. A equipe clínica é avisada na hora. A recepção completa o cadastro depois (o selo "cadastros de emergência para completar" lembra). Se o responsável novo entrou com o telefone de um cliente que já existe, a triagem traz `clienteRepetidoId` (o cadastro antigo): ofereça "mesclar com este cliente"; se for outra pessoa, a recepção completa o CPF do novo e o selo some.
- **O responsável no app não vê nada disto** (nem a cor, nem a queixa, nem a fila). O app do responsável não muda.
- **No atendimento:** a queixa e a cor **não** vão para a anamnese sozinhas. A tela do atendimento lê `GET agendamentos/:agendamentoId/triagem` e mostra a queixa como **sugestão** que o veterinário aceita (copia para a queixa principal) ou ignora. Depois que o atendimento começa, a triagem congela (só leitura).
- **Banho e tosa** não tem triagem: o banho aparece na fila sem cor (como Verde, pela chegada). Não mostre os controles de triagem em agendamento de banho.
- Copy: sem travessão, sem "tutor" em português (use "responsável"). Os nomes das cores e dos níveis vêm da API (`GET triagem/escala`), nos 6 locales: não repita a tabela no front.

## Quem vê o quê

| Ação | Permissão | Quem tem |
|---|---|---|
| Ver a escala, a fila, a triagem de um agendamento, o Meu dia | `agenda.ler` | RECEPCAO, VETERINARIO, ENFERMAGEM, GESTOR, DONO (o banhista não: a fila é clínica) |
| Registrar queixa e sinal; chegada com triagem; abrir emergência | `agenda.escrever` | RECEPCAO, VETERINARIO, GESTOR, DONO |
| Emergência com animal novo | `agenda.escrever` **e** `paciente.escrever` | RECEPCAO, VETERINARIO, GESTOR, DONO |
| Dar ou mudar a cor | `triagem.classificar` **e** ficha de profissional ativa | VETERINARIO, ENFERMAGEM, DONO **com** ficha |
| Ver o histórico das cores (com motivo) | `prontuario.ler` | VETERINARIO, ENFERMAGEM, DONO |

Use `GET /parceiro/portal/eu` (`permissoes`) para esconder o que a pessoa não pode. O DONO tem `triagem.classificar`, mas sem ficha de profissional leva 403 `TRIAGEM_SO_DO_PROFISSIONAL` com `reason: SEM_PROFISSIONAL`: mostre "cadastre sua ficha de profissional na equipe para dar a cor".

## Rotas

| Método e rota | Permissão | O que faz |
|---|---|---|
| `GET triagem/escala` | `agenda.ler` | Os 5 níveis: `nivel`, `cor`, `nomes` (nível, 6 locales), `nomesDaCor` (6 locales), `metaMinutos`, `metaAConfirmar` (o Azul). E `revisada` (`false` até o veterinário revisor conferir), `nivelComSinal` (2) e `nivelSemTriagem` (4). Pode guardar em cache na sessão. |
| `POST agendamentos/:id/chegada` | `agenda.escrever` | A rota de hoje. Corpo `{ versao, triagem? }`. Com `triagem: { queixa?, sinalDeAtencao?: true, cor? }`, grava junto. Responde como hoje (`MutacaoDaAgendaDto`, com `desfazerToken`): o **desfazer** da chegada leva a triagem junto. |
| `PUT agendamentos/:id/triagem/registro` | `agenda.escrever` | A recepção registra `{ queixa?, sinalDeAtencao?: true, chamarDeNovo?: true, versao? }` antes do atendimento começar (AGENDADO, CONFIRMADO ou AGUARDANDO). Sem `versao`: só cria (já existindo, 409); para chamar de novo, mande a `versao` que a tela leu. Com cor, a `queixa` diferente da atual dá 409 `TRIAGEM_QUEIXA_DEPOIS_DA_COR`. Responde `TriagemDto`. |
| `PUT agendamentos/:id/triagem/classificacao` | `triagem.classificar` | A cor: `{ cor, queixa?, motivo?, versao }`. Só com o paciente **na sala de espera** (AGUARDANDO). `versao: 0` quando ainda não há triagem. Responde `TriagemDto`. |
| `GET agendamentos/:id/triagem` | `agenda.ler` | A triagem corrente (com `existe: false` e `versao: 0` quando não há). Responde `TriagemDto`. |
| `GET agendamentos/:id/triagem/historico` | `prontuario.ler` | `{ agendamentoId, reavaliacoes: [{ id, de, para, desceu, motivo, queixa, porProfissionalId, porProfissionalNome, porUsuarioId, em }] }` (`queixa`: a que o profissional tinha diante dele ao dar a cor), da mais antiga à mais recente (até 20). |
| `GET triagem/fila?cursor=` | `agenda.ler` | A sala de espera na ordem do servidor, até 100 por página: `{ fuso, geradoEm, itens, proximoCursor }`. |
| `POST triagem/emergencias` | `agenda.escrever` | A emergência avulsa (abaixo). 201 com `EmergenciaAvulsaCriadaDto`. **`Idempotency-Key` obrigatório** (gere um UUID v4 quando a tela abre o formulário e reuse no reenvio): sem ele, 400 `IDEMPOTENCIA_CHAVE_INVALIDA` com `reason: AUSENTE`. |
| `GET meu-dia` | `agenda.ler` | A rota de hoje. O bloco `salaDeEspera` vem **na ordem da fila** e com a triagem; o bloco `atendimentos` segue a ordem da agenda, e cada AGUARDANDO traz `cor`, `queixa`, `sinalDeAtencao`, `faltaClassificar` e `faltaReavaliar`. |

Todas as escritas aceitam `Idempotency-Key` (UUID v4): o clique duplo não grava duas vezes (a repetição devolve o estado atual). Na emergência ele é obrigatório.

**Atualização da sala de espera:** releia a fila **a cada 15 segundos** (não menos) e, além disso, logo depois de cada escrita da própria tela e ao receber o push `TRIAGEM_EMERGENCIA_NA_SALA`. O limite é 1.200 leituras da fila por hora por pessoa (duas telas abertas a cada 10 s cabem); acima disso, 429 `TRIAGEM_TAXA_EXCEDIDA`.

### `TriagemDto`

`id` e `agendamentoId` (a perna principal; a triagem mora nela), `existe`, `cor` (ou `null`), `nivel`, `nivelEfetivo` (o que ordena), `queixa`, `sinalDeAtencao`, `faltaClassificar` (sinal sem cor), `faltaReavaliar` (a recepção chamou de novo depois da última cor), `sinalEm` (a última chamada), `proximaChamadaEm` (quando a recepção pode chamar de novo; `null` sem sinal), `cadastroRapido`, `clienteRepetidoId` (emergência: o cliente da casa com o mesmo telefone), `origem` (`CHEGADA` ou `EMERGENCIA_AVULSA`), `registradaEm`, `classificadaEm`, `classificadaPorProfissionalId` e `...Nome`, `versao` (mande de volta na escrita), `status` (do agendamento), `chegadaEm`, `esperaMinutos` (só AGUARDANDO), `alvoMinutos` (a meta da cor, `null` sem cor), `acimaDoAlvo`.

### Item da fila (`ItemDaFilaDto`)

`agendamentoId`, `pacienteId`, `pacienteNome`, `profissionalId`, `profissionalNome`, `tipoId`, `tipoNome`, `chegadaEm`, `esperaMinutos`, `cor`, `nivel`, `nivelEfetivo`, `sinalDeAtencao`, `faltaClassificar`, `faltaReavaliar`, `queixa`, `cadastroRapido`, `clienteRepetidoId`, `origem`, `alvoMinutos`, `acimaDoAlvo`, `versaoDaTriagem` (0 sem triagem). A sala de espera é quem está AGUARDANDO e chegou nas últimas 24 horas (quem chegou às 23h50 continua na fila depois da meia-noite).

### Emergência avulsa (`POST triagem/emergencias`)

```json
{
  "paciente": { "especie": "GATO", "nome": "Mia" },
  "cliente": { "nome": "Rita", "telefone": "67999990000" },
  "queixa": "Atropelado",
  "profissionalId": "cm..."
}
```

- Paciente: `pacienteId` (já cadastrado) **ou** `paciente` (novo: `especie` obrigatória; `nome` opcional, sem nome vira "Sem nome"; `OUTRO` pede `especieOutra`).
- Responsável do animal novo: `clienteId`, **ou** `cliente` novo (`nome` e `telefone` opcionais), **ou** nada (vira "Responsável não identificado (emergência)"). Com o telefone de um cliente da casa, o cadastro entra mesmo assim (a mescla junta depois).
- `profissionalId` (quem atende): opcional. Sem ele, vale quem pede (se for veterinário com CRMV em dia), senão o único veterinário com expediente agora. Senão, **422 `TRIAGEM_SEM_PROFISSIONAL`** com `candidatos: [{ id, nome }]`: a tela pergunta e reenvia com `profissionalId`.
- `cor`: só de quem classifica. A recepção abre sem cor (sempre com o sinal).
- Resposta: `{ id, agendamento (MutacaoDaAgendaDto, sem desfazer), triagem (TriagemDto), pacienteId, clienteId, cadastroRapido, tipoId, tipoCriado }`. Se a clínica não tinha tipo de emergência ativo, o servidor cria "Emergência" (30 min) e `tipoCriado` vem `true`.
- Limite: 30 emergências por pessoa por hora; 120 por clínica por hora só para as que criam cadastro novo (o pedido inválido não gasta o da clínica).
- `triagem.clienteRepetidoId`: o responsável novo entrou com o telefone deste cliente da casa. Mostre o atalho "mesclar".

## Erros (o `codigo` no corpo decide a tela; a `message` já vem no idioma)

| Código | Status | Quando | Tela |
|---|---|---|---|
| `TRIAGEM_SO_DO_PROFISSIONAL` | 403 | `reason: SEM_PERMISSAO` (recepção mandou cor) ou `SEM_PROFISSIONAL` (sem ficha) | Esconda a cor para quem não classifica; ofereça o sinal |
| `TRIAGEM_ALTERADA` | 409 | Outra pessoa mudou antes (`versaoAtual`) | Releia e mostre a triagem nova |
| `TRIAGEM_FORA_DA_ESPERA` | 409 | A cor fora da sala de espera, ou o registro depois do atendimento começar (`status`) | Atualize a tela |
| `TRIAGEM_MOTIVO_OBRIGATORIO` | 400 | Baixou a prioridade sem motivo | Peça o motivo (5 a 200) |
| `TRIAGEM_REAVALIACOES_DEMAIS` | 409 | 20 reavaliações (`limite`) | "Registre a evolução no prontuário" |
| `TRIAGEM_SEM_QUEIXA_NEM_COR` | 400 | Pedido vazio | Valide antes |
| `TRIAGEM_SEM_PROFISSIONAL` | 422 | Emergência sem veterinário escolhível (`candidatos`) | Pergunte quem atende |
| `TRIAGEM_PACIENTE_INDISPONIVEL` | 409 | `reason`: INATIVO, OBITO, MESCLADO, ANONIMIZADO | Mensagem da API |
| `TRIAGEM_FORA_DA_CLINICA` | 409 | Agendamento de banho e tosa (`kind`) | Não mostre a triagem no banho |
| `TRIAGEM_DADOS_INVALIDOS` | 400 | Emergência com corpo inconsistente (`reason`) | Valide antes |
| `TRIAGEM_TAXA_EXCEDIDA` | 429 | Muitos pedidos (`janela`, `limite`, `tenteDeNovoEmSegundos`) | Aguarde |
| `TRIAGEM_CHAMADA_RECENTE` | 429 | Chamou de novo antes de 10 minutos (`janela: AGENDAMENTO`, `tenteDeNovoEmSegundos`, `proximaChamadaEm`) | "A equipe já foi chamada; dá para chamar de novo às HH:MM" |
| `TRIAGEM_QUEIXA_DEPOIS_DA_COR` | 409 | A recepção tentou trocar a queixa de quem já tem cor (`cor`) | A queixa fica só leitura para a recepção; o profissional muda na reclassificação |
| `IDEMPOTENCIA_CHAVE_INVALIDA` | 400 | Emergência sem `Idempotency-Key` (`reason: AUSENTE`) ou com chave que não é UUID v4 | Erro de programação: sempre mande a chave |
| `OWNERSHIP_FORBIDDEN` | 403 | Agendamento de outra clínica ou inexistente | Erro genérico |
| `MODULO_INATIVO` / `MODULO_SOMENTE_LEITURA` | 403 | Sem o módulo Clínica (ou suspenso, na escrita) | Como nas outras telas da clínica |

## Estados de tela

- **Item sem triagem:** sem cor, ordem de chegada (nada muda para quem não usa a triagem).
- **Sinal sem cor:** selo "falta triar" (`faltaClassificar`), cor neutra com destaque de atenção.
- **Chamou de novo depois da cor:** a cor continua visível com o selo "falta reavaliar" (`faltaReavaliar`), na posição do Laranja na fila. O botão "Chamar de novo" fica desligado até `proximaChamadaEm`.
- **Com cor:** a cor e o nome do nível (de `GET triagem/escala`), a espera e a meta; `acimaDoAlvo` destacado.
- **Cadastro rápido:** marca "completar cadastro" (`cadastroRapido`), com atalho para a ficha do cliente.
- **Atendimento começou:** a triagem congela (mostre só leitura).
- **Histórico:** lista das reavaliações; a que baixou a prioridade mostra o motivo.

## Contadores e selos (`GET /parceiro/portal/pendencias`)

| Chave | Quem vê | Tom | Destino no menu |
|---|---|---|---|
| `triagemSemClassificacao` | `triagem.classificar` | RISCO quando há algum (sinal sem cor, ou "falta reavaliar") | `clinica.hoje` (Meu dia) |
| `esperaAcimaDoAlvo` | `agenda.ler` | ATENÇÃO | `clinica.hoje` |
| `cadastrosDeEmergenciaParaCompletar` | `paciente.escrever` | NEUTRO (sem telefone nem documento, ou com o telefone de um cliente da casa ainda não mesclado) | `clinica.pacientes` |

## Notificação nova: `TRIAGEM_EMERGENCIA_NA_SALA` (equipe)

- Para quem classifica e tem ficha ativa na clínica (veterinário, enfermagem), **na hora** (fura a janela noturna: é o plantão), menos quem causou. Sai quando entra Vermelho ou Laranja, quando a recepção chama (o sinal com o paciente na sala, o sinal de antes da chegada na hora em que ele chega, e cada "chamar de novo") e na emergência avulsa. Uma vez por evento.
- **De madrugada (22h às 8h no fuso da clínica)** o aviso vai só a quem tem expediente agora e a quem atende o agendamento; se ninguém tiver expediente, vai a todos os que classificam. De dia, a todos.
- Texto: só o nome do animal e a palavra "triagem" (nunca a queixa nem a cor).
- `dados`: `parceiroId`, `agendamentoId`, `pacienteNome`, `motivo` (`COR`, `SINAL` ou `EMERGENCIA`), `cor`.
- `url` de hoje: `/screens/notifications` (o inbox). **App do parceiro:** acrescentar `TRIAGEM_EMERGENCIA_NA_SALA` em `rotas-notificacao.ts`, abrindo a sala de espera (a fila da triagem) quando a tela existir, com `dados.agendamentoId`; até lá, o inbox (sem o mapa, o toque cai em Unmatched Route). **Portal:** o toque abre o Meu dia (sala de espera) com o agendamento em foco.

## Mudanças da rodada de correção (11/12)

- Novos no contrato: `chamarDeNovo` no registro; `faltaReavaliar`, `sinalEm`, `proximaChamadaEm` e `clienteRepetidoId` na triagem; `faltaReavaliar` e `clienteRepetidoId` no item da fila; `faltaReavaliar` no item do Meu dia; `queixa` em cada reavaliação do histórico; os erros `TRIAGEM_CHAMADA_RECENTE` e `TRIAGEM_QUEIXA_DEPOIS_DA_COR`.
- `Idempotency-Key` passou a ser obrigatório na emergência.
- O registro do sinal antes da chegada não avisa mais na hora (avisa na chegada).

## O que não está nesta versão

- Triagem obrigatória por clínica e a cor no painel de TV da sala de espera (fora da v1, P10).
- Texto de apoio por cor e a revisão das metas pelo veterinário revisor (gate de produção, P8: `revisada: false` até lá).
