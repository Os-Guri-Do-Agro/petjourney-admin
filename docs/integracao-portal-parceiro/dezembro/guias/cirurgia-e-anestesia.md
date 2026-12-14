# Cirurgia e anestesia

Spec: `docs/specs/2026/q4/q4-3/cirurgia-e-anestesia.md`. API no develop desde 11/12/2026 (`a3e33ceb`), depois de quatro rodadas de auditoria. Tipos gerados de `contrato/openapi.json`.

## O que muda, em linguagem simples

**Na clínica.** O atendimento de cirurgia (ou de emergência) ganha uma **ficha cirúrgica**: o procedimento, a sala, a equipe (cirurgião, anestesista, auxiliar, instrumentador, circulante) e a classificação ASA. A ficha anda em fases, sempre para a frente: **pré-operatório**, **intraoperatório**, **recuperação** e **alta** (ou **cancelada**, só no pré). Antes de começar, a equipe passa um **checklist** de 10 itens (identificação do paciente, peso, jejum de comida e de água, termo, exames, alergias, acesso venoso, medicação em uso, material). A tela mostra ao lado de cada item **o que o sistema já sabe** (o peso do dia, o jejum que o preparo do tipo pede, o termo aceito, as alergias) e a pessoa decide. Três itens nunca se dispensam: identificação, peso e alergias. Se o peso ou as alergias mudarem depois da marcação, o "iniciar" pede para marcar de novo.

Durante a cirurgia, a **ficha anestésica** registra o anestesista, a técnica, a via aérea, o peso da conta e o início e o fim. Cada **fármaco** aplicado passa pela mesma conta da receita (mg/kg, o que o animal recebe de verdade, alergia, espécie, faixa do catálogo; acima de 3 vezes o teto, recusa sempre). A **monitoração** são pontos (FC, FR, SpO2, temperatura, pressões, EtCO2), lançados pela enfermagem sem CRMV. **Intercorrências** (hipotensão, parada, hemorragia...) ficam registradas; a **grave** trava a alta e a liberação até alguém registrar que falou com o responsável por telefone.

Na **alta**, o veterinário escreve as instruções, marca os cuidados (colar, repouso, curativo...) e os dias até tirar os pontos (o retorno sugerido). Depois ele **libera** ao responsável: primeiro "em recuperação", depois a alta.

**No app.** O responsável vê **pouco, e só o que o veterinário liberou**: "em recuperação" com o horário; na alta, as instruções, os cuidados, o retorno sugerido e o contato da clínica. Nunca a ficha anestésica, os remédios, os sinais vitais, as intercorrências, a equipe, o checklist ou o nome do procedimento. O aviso é neutro ("Há uma atualização sobre Rex") e **nunca sai** quando houve intercorrência grave (a notícia grave é por telefone) nem com óbito.

---

## Portal (para quem implementa)

Todas com `?parceiroId=` quando o usuário tem mais de um parceiro. Módulo CLÍNICA. As escritas aceitam `Idempotency-Key` (a repetição devolve a ficha como está). **As escritas da ficha devolvem a ficha inteira (`CirurgiaDto`), menos as do ponto e do fármaco** (registrar e anular), que devolvem só o item e as versões: `{ id, ponto, versao, versaoDoRegistro }` e `{ id, farmaco, versao, versaoDoRegistro }` (a ficha inteira, no pior caso, passa de 1 MB; atualize o item na lista que a tela já tem). As passagens de fase, o PATCH, a anestesia e a alta levam a `versao` que a tela leu (diferente: 409 `CIRURGIA_ALTERADA` com `versaoAtual`; a tela relê e mostra o que mudou).

A ficha tem **duas versões**: `versao` (a ficha: PATCH, checklist, anestesia, fases) e `versaoDoRegistro` (sobe a cada fármaco, ponto, intercorrência, contato e anulação). Ponto, fármaco e intercorrência não pedem versão (a monitoração nunca trava); o **contato pede** a `versaoDoRegistro` que a tela viu (abaixo). O finalizar manda as duas (abaixo).

### Rotas

| Rota | Permissão | O que faz |
|---|---|---|
| `POST /parceiro/portal/clinica/atendimentos/:id/cirurgia` | `prontuario.escrever` | abre: `{ procedimento, salaId?, emergencia?, asa?, equipe: [{ profissionalId, papel }] }` |
| `GET .../atendimentos/:id/cirurgia` | `prontuario.ler` | a ficha inteira; sem ficha: 404 `CIRURGIA_NAO_ABERTA` (a tela oferece abrir) |
| `PATCH .../atendimentos/:id/cirurgia` | `prontuario.escrever` | `{ versao, procedimento?, salaId?, emergencia?, asa?, equipe? }` (só no pré e no intra) |
| `PUT .../cirurgia/checklist/:momento/:item` | `cirurgia.monitorar` (dispensa e troca de item dispensado: `prontuario.escrever`) | `{ situacao, valorRelatado?, justificativa? }` |
| `POST .../cirurgia/iniciar` | `prontuario.escrever` | PRE para INTRA, `{ versao }` |
| `POST .../cirurgia/terminar` | `prontuario.escrever` | INTRA para RECUPERACAO, `{ versao }` |
| `POST .../cirurgia/cancelar` | `prontuario.escrever` | só no PRE, `{ versao, motivo }` (10 a 300) |
| `PUT .../cirurgia/anestesia` | `prontuario.escrever` | a ficha anestésica |
| `POST .../cirurgia/anestesia/farmacos/previa` | `prontuario.escrever` | a conta passo a passo e as confirmações pendentes, sem gravar |
| `POST .../cirurgia/anestesia/farmacos` | `prontuario.escrever` | grava o fármaco |
| `POST .../cirurgia/anestesia/farmacos/:farmacoId/anular` | `prontuario.escrever` | `{ motivo }` |
| `POST .../cirurgia/monitoracao` | `cirurgia.monitorar` | um ponto |
| `POST .../cirurgia/monitoracao/:pontoId/anular` | `cirurgia.monitorar` | `{ motivo }`, só no intra e na recuperação |
| `POST .../cirurgia/intercorrencias` | `prontuario.escrever` | uma intercorrência (não se edita) |
| `POST .../cirurgia/contato` | `prontuario.escrever` | `{ versaoDoRegistro, motivo, canal, nota? }`: um contato com o responsável, uma linha por conversa |
| `POST .../cirurgia/alta` | `prontuario.escrever` | RECUPERACAO para ALTA |
| `POST .../cirurgia/liberar` | `resumo.liberar` | `{ etapa: EM_RECUPERACAO \| ALTA }` (resposta própria, abaixo) |
| `GET /parceiro/portal/pacientes/:id/cirurgias?cursor=&limit=` | `prontuario.ler` | histórico do paciente (até 20 por página) |

`papel`: `CIRURGIAO` (um, obrigatório), `ANESTESISTA` (no máximo um; exigido no iniciar; pode ser a mesma pessoa), `AUXILIAR`, `INSTRUMENTADOR`, `CIRCULANTE`. Até 8. O cirurgião e o anestesista precisam de CRMV em dia e selo (422 `CIRURGIA_EQUIPE_SEM_CRMV` com `reason` e `papel`). Sala: só do tipo CIRURGIA e obrigatória fora da emergência (422 `CIRURGIA_SALA_INVALIDA` com `reason`).

### O checklist

`momento`: `PRE` (10 itens: `IDENTIFICACAO_DO_PACIENTE`, `PESO_CONFERIDO`, `JEJUM_DE_ALIMENTO`, `JEJUM_DE_AGUA`, `TERMO_ACEITO`, `EXAMES_PRE_OPERATORIOS`, `ALERGIAS_CONFERIDAS`, `ACESSO_VENOSO`, `MEDICACAO_EM_USO_CONFERIDA`, `MATERIAL_CONFERIDO`) e `POS` (6: `RECUPERACAO_DA_CONSCIENCIA`, `DOR_AVALIADA`, `TEMPERATURA_CONFERIDA`, `CURATIVO_E_SUTURA_CONFERIDOS`, `ANALGESIA_PROGRAMADA`, `INSTRUCOES_DE_ALTA_ENTREGUES`). `situacao`: `CONFERIDO`, `NAO_SE_APLICA`, `DISPENSADO` (com `justificativa` de 20 a 300). O PRE só se marca no pré; o POS, na recuperação.

- Os três de segurança (identificação, peso, alergias) só `CONFERIDO`: 409 `CIRURGIA_ITEM_INDISPENSAVEL`.
- Jejum: `valorRelatado` (horas, 0 a 72) contra o que o preparo do tipo pede (`sistema.jejumExigido`); relatado abaixo do exigido só passa `DISPENSADO` (409 `CIRURGIA_JEJUM_INSUFICIENTE` com `exigidoHoras` e `relatadoHoras`).
- Termo: `CONFERIDO` só com o termo aceito (409 `CIRURGIA_TERMO_AUSENTE`); recusado do atendimento: 409 `CIRURGIA_TERMO_RECUSADO` (sem dispensa); `DISPENSADO` só na emergência. Vale o termo **decidido mais recente** (uma recusa mais nova anula o aceite antigo).
- Peso: `CONFERIDO` sem peso nenhum no sistema dá 422 `PESO_AUSENTE` (peça o peso antes).
- Trocar um item que está `DISPENSADO` pede `prontuario.escrever` (a enfermagem recebe 403 `SEM_PERMISSAO`; esconda a ação).
- Cada item da resposta traz `vistoPeloSistema` (o que o sistema mostrava quando a pessoa marcou). No `iniciar`, se o peso ou as alergias mudaram desde a marcação (inclusive a alergia editada: outro detalhe ou outra severidade no mesmo alerta): 409 `CIRURGIA_CHECKLIST_INCOMPLETO` com `faltam` (o item a remarcar) e `reason: MUDOU_DESDE_A_MARCACAO`.
- Termo: vale a **decisão** mais recente (a hora em que o responsável aceitou ou recusou), não o documento emitido por último.

O `iniciar` ainda pode dar 409 `CIRURGIA_CHECKLIST_INCOMPLETO` (`faltam`), `CIRURGIA_TERMO_*`, `CIRURGIA_JEJUM_INSUFICIENTE` (relidos sob a trava), 409 `ANESTESIA_PESO_DIVERGENTE` (`pesoDaFichaKg`, `conferidoKg`: a ficha anestésica tem um peso a mais de 10% do conferido no checklist e ninguém confirmou depois da conferência; mostre os dois pesos e leve ao `PUT .../anestesia` com o peso certo ou com `pesoDivergenteConfirmado`) e 422 `CIRURGIA_EQUIPE_SEM_CRMV` (`SEM_ANESTESISTA`).

### Anestesia, fármacos e monitoração

`PUT .../anestesia`: `{ versao, anestesistaProfissionalId, tecnica, viaAerea?, asa?, pesoKg?, inicioEm?, fimEm?, observacao?, pesoDivergenteConfirmado?, alergiaConfirmada?, proibidoConfirmado? }`. O anestesista é o `ANESTESISTA` da equipe (400 `CIRURGIA_EQUIPE_INVALIDA` `ANESTESISTA_FORA_DA_EQUIPE`).
- **Peso.** A ficha nova nasce com o peso **conferido no checklist** (`PESO_CONFERIDO`); sem conferência, o do exame do atendimento ou o do cadastro; sem nenhum, 422 `PESO_AUSENTE`. O fármaco sem `pesoKg` usa o peso da ficha **só com a ficha conferida** (a até 10% do último `PESO_CONFERIDO`, ou confirmada depois dele), em qualquer fase, inclusive a MPA do pré: senão, 422 `CONFIRMACAO_PENDENTE` com `PESO_DIVERGENTE` e `pesoDivergente: { informadoKg, conferidoKg, daFicha: true }` (`conferidoKg` nulo: o peso ainda não foi conferido no checklist). Leve ao PUT da ficha com o peso certo, ou confirme no próprio fármaco. **O `pesoKg` do fármaco só vai quando a pessoa pesou o animal agora: nunca pré-preencha o campo com o peso da ficha.** Sem o `PESO_CONFERIDO` marcado no checklist, o fármaco com `pesoKg` dá 422 com `codigo: CONFIRMACAO_PENDENTE`, `avisos: ["PESO_NAO_CONFERIDO"]` e `pesoNaoConferido: { informadoKg }` (a `message` já diz o que confirmar, nos 6 idiomas): mostre "o peso ainda não foi conferido no checklist; 18 kg digitado" e reenvie com `pesoNaoConferidoConfirmado: true` (o fármaco grava a marca, o aviso `PESO_NAO_CONFERIDO` em `avisosNoAto` e quem aplicou). O mesmo número da ficha segue a regra da ficha: ficha conferida, ou confirmada depois da conferência, passa sem pedir nada. O `pesoKg` digitado a mais de 10% do conferido pede a confirmação: 422 `CONFIRMACAO_PENDENTE` com `avisos: ["PESO_DIVERGENTE"]` e `pesoDivergente: { informadoKg, conferidoKg }`; mostre os dois ("3,80 kg conferido, 38 kg digitado") e reenvie com `pesoDivergenteConfirmado: true` (a ficha guarda quem e quando: `anestesia.pesoDivergenteConfirmadoEm`). Reenviar o mesmo peso já confirmado com o resto da ficha não pede de novo; se o peso conferido mudar depois, pede.
- **As confirmações (`pesoDivergenteConfirmado`, `alergiaConfirmada`, `proibidoConfirmado`) só vão `true` em resposta ao 422 daquele mesmo salvamento**, depois que a pessoa leu o aviso. Nunca guarde o `true` no estado do formulário nem mande por padrão.
- **Observação.** O fármaco do catálogo citado no texto passa pela alergia e pela espécie: 422 `CONFIRMACAO_PENDENTE` (`avisos`: `ALERGIA`, `ESPECIE_PROIBIDA`; `farmacos`), e reenvie com `alergiaConfirmada`/`proibidoConfirmado` (fica em `anestesia.confirmacoesDaObservacao`). A conferência roda quando o texto muda; o mesmo texto reenviado mantém as confirmações. O controlado citado (do catálogo ou da lista oficial de substâncias controladas, como xilazina, tiletamina, zolazepam e medetomidina) precisa estar registrado e vivo como fármaco desta cirurgia: 409 `CIRURGIA_CONTROLADO_SEM_REGISTRO` (`farmacos`, até 5, na ordem do texto; `reason: SEM_REGISTRO` ou `FORA_DO_CATALOGO`, quando o controlado nem está no catálogo da clínica: cadastre-o e registre o fármaco). Todos os fármacos citados são conferidos (a lista da resposta é que para em 5, com `totalDeFarmacos`), no texto inteiro, até os 500 caracteres do campo: o fármaco citado no fim de uma conduta longa conta como o do começo. O nome é reconhecido como **palavra inteira**: acento, maiúscula e largura cheia não atrapalham, e o número colado ao nome também não ("tramadol2mg/kg" e "cetamina10%" contam); o nome colado em outra palavra de letras ("xtramadol") ou partido por hífen ("tra-madol") não conta como citação. Em sérvio e árabe, a flexão comum ("tramadolom", "الترامادول") também conta. Dois 422 novos, que a tela só mostra (a mensagem da API diz o que fazer): `CIRURGIA_TEXTO_LONGO_DEMAIS` (`limite`, `letras`), quando o texto tem caracteres especiais que o sistema expande (ligaduras, por exemplo) e cita um medicamento depois do trecho conferido, e `CIRURGIA_FARMACOS_CITADOS_DEMAIS` (`reason`: `PRINCIPIOS`, mais de 60 princípios distintos, com `limite` e `totalDeFarmacos`; ou `ITENS`, mais de 300 itens do catálogo, com `limiteDeItens` e `totalDeItens`). Apresentações do mesmo princípio contam como um. Um fármaco registrado cobre a citação escrita de outro jeito, por palavra inteira ("Cloridrato de tramadol" registrado cobre "tramadol" na conduta, e "Tramadol" cobre "Tramadol 100 mg"), mas não um fármaco de nome parecido ("remifentanil" registrado não cobre "fentanil") nem uma associação ("morfina" registrada não cobre "MLK (morfina + lidocaína + cetamina)"): registre cada controlado da associação.

**Catálogo da clínica (tela de medicamento próprio).** Criar ou editar um medicamento com o nome, o princípio ativo ou um sinônimo escrito com caracteres especiais que viram várias letras (os símbolos quadrados do japonês, as ligaduras árabes) dá 400 `CATALOGO_TEXTO_EXPANDIDO` com o `campo`. Mostre a mensagem da API no campo indicado.
- ASA: muda no pré e no intra; na recuperação, 409 `CIRURGIA_FASE_INVALIDA`.
- Início e fim gravados não mudam; mais de 1 minuto no futuro, fim antes do início ou sem início: 400 `CIRURGIA_HORARIO_INVALIDO` (`reason`).
- Equipe: **trocar o anestesista no PATCH da equipe troca o da ficha anestésica junto** (uma chamada só). Com ficha anestésica, a equipe não fica sem anestesista (400 `CIRURGIA_EQUIPE_INVALIDA` `ANESTESISTA_DA_FICHA_FORA`); depois do início, também não (`SEM_ANESTESISTA_DEPOIS_DO_INICIO`).

Fármaco: `{ momento, medicamentoId, via, mgPorKg?, mgPorAdministracao?, quantidade?, unidade?, fracao?, pesoKg?, aplicadoEm, ...confirmações }`. `momento`: `PRE_ANESTESICO`, `INDUCAO`, `MANUTENCAO`, `ANALGESIA`, `RESGATE`, `REVERSAO`. **Só do catálogo** (nome livre: 422 `ANESTESIA_FARMACO_FORA_DO_CATALOGO`). Use a **prévia** primeiro: ela devolve `passos` (a conta), `faixa`, `avisos` e `confirmacoesPendentes`; o POST sem a confirmação pedida dá 422 `CONFIRMACAO_PENDENTE` (`avisos`, `dose`, `faixa`, `peso`). As confirmações: `alergiaConfirmada`, `proibidoConfirmado`, `arredondamentoConfirmado`, `foraDaFaixaConfirmada`, `pesoImplausivelConfirmado`, `pesoDivergenteConfirmado` (o `pesoKg` do fármaco a mais de 10% do conferido no checklist: `avisos` traz `PESO_DIVERGENTE` e a resposta, `pesoDivergente`; a prévia já lista) e `pesoNaoConferidoConfirmado` (o `pesoKg` antes do `PESO_CONFERIDO`: `PESO_NAO_CONFERIDO`, acima; a prévia já lista). Cada confirmação responde ao seu aviso: a de um não vale pelo outro. Acima de 3 vezes o teto: 422 `DOSE_MUITO_ACIMA_DA_FAIXA`, nem confirmando; no comprimido vale o que o animal recebe depois da fração (o corpo traz `mgPorKgRecebido` e `limiteMgKg`: 2,9x pedido que vira 1 e 1/4 comprimido pode passar do 3x). A conta que não cabe no registro (quantidade ou mg absurdos): 422 `PRESCRICAO_INVALIDA` `CONTA_IMPOSSIVEL`. Até 40 (409 `ANESTESIA_FARMACOS_DEMAIS`); sem ficha anestésica, 409 `ANESTESIA_SEM_FICHA`. O fármaco controlado vem com `controladoForaDoSistema: true` (a escrituração é fora do sistema).

Ponto: `{ em, frequenciaCardiaca?, frequenciaRespiratoria?, spo2?, temperaturaC?, pressaoSistolica?, pressaoDiastolica?, pressaoMedia?, etco2?, nota? }`, ao menos uma medida (400 `MONITORACAO_VALOR_INVALIDO` com `reason` e `campo`). Faixas: FC 0 a 400, FR 0 a 200, SpO2 0 a 100, temperatura 20 a 45, pressões 0 a 400, EtCO2 0 a 100. Antes do início da anestesia, o ponto grava com `foraDeOrdem: true` (nunca recusa). Até 288 (409 `MONITORACAO_PONTOS_DEMAIS`). Na resposta, cada ponto traz `foraDaFaixa` (os vitais fora da faixa do catálogo, tom neutro: não é alarme). Atalho de teclado sugerido: Enter grava e abre o próximo ponto com o horário de agora.

Intercorrência: `{ em, tipo, gravidade, conduta, desfecho?, alergiaConfirmada?, proibidoConfirmado? }`; `tipo`: `HIPOTENSAO`, `BRADICARDIA`, `ARRITMIA`, `HIPOXEMIA`, `HEMORRAGIA`, `REACAO_ANAFILATICA`, `PARADA_CARDIORRESPIRATORIA`, `DESPERTAR_DIFICIL`, `OUTRA`; `gravidade`: `LEVE`, `MODERADA`, `GRAVE`. Até 30. A `conduta` que cita um fármaco do catálogo segue a regra da observação (422 `CONFIRMACAO_PENDENTE` com `farmacos`; o controlado sem registro, 409 `CIRURGIA_CONTROLADO_SEM_REGISTRO`); a confirmação fica em `confirmacoesDaConduta`.

**Contato com o responsável.** `POST .../contato` `{ versaoDoRegistro, motivo: INTERCORRENCIA_GRAVE | OBITO | OUTRO, canal: TELEFONE | PRESENCIAL | VIDEOCHAMADA, nota? }` (nota até 300; vazio vira sem nota). Cada conversa é uma linha nova em `contatos` (`{ id, em, motivo, canal, nota, profissionalId, nome }`); a hora é a do servidor.
- **O motivo decide o que destrava.** A GRAVE só destrava com um contato `INTERCORRENCIA_GRAVE` registrado depois da GRAVE mais recente; o óbito, só com um `OBITO` registrado depois do registro do óbito. `OUTRO` (a ligação sobre o horário, por exemplo) nunca destrava. Na tela, o botão "registrei o contato sobre a intercorrência grave" manda `INTERCORRENCIA_GRAVE`; o do óbito, `OBITO`.
- **A versão que a tela viu.** Mande a `versaoDoRegistro` da ficha que está na tela. Se alguém gravou algo depois (uma GRAVE no tablet da anestesia, por exemplo): 409 `CIRURGIA_ALTERADA` com `versaoDoRegistroAtual`. Releia a ficha, mostre o que mudou e peça o contato de novo.
- `OBITO` só é aceito com o óbito já registrado no cadastro do paciente: antes disso, 409 `CIRURGIA_CONTATO_INVALIDO` (`reason: OBITO_NAO_REGISTRADO`).
- Teto: 20 contatos que não destravam nada (409 `CIRURGIA_CONTATOS_DEMAIS`, `limite: 20`), contados à parte para `OUTRO` e para `INTERCORRENCIA_GRAVE`/`OBITO` sem trava aberta; o contato que a trava aberta pede é sempre aceito, até 50 no total (`limite: 50`).
- Mostre um aviso fixo "ligue para o responsável" e o botão de registrar o contato enquanto `graveSemContato` estiver ligado. O campo `contato` (único) saiu.

### Alta, liberação e histórico

`POST .../alta`: `{ versao, destinoDaAlta: CASA | INTERNACAO, internacaoId?, instrucoesDeAlta, cuidados?, retiradaDePontosEmDias? }`. `instrucoesDeAlta` 10 a 2.000 (sem ela, 400). `cuidados` até 8: `COLAR_ELIZABETANO`, `REPOUSO`, `RESTRICAO_DE_ATIVIDADE`, `CURATIVO`, `DIETA_ESPECIAL`, `SEM_BANHO`, `MEDICACAO_CONFORME_RECEITA`, `RETIRADA_DE_PONTOS`. `retiradaDePontosEmDias` 1 a 60. `INTERNACAO` exige uma internação aberta do mesmo paciente (400 `CIRURGIA_ALTA_INVALIDA` `INTERNACAO_OBRIGATORIA`; `CASA` com `internacaoId`: `INTERNACAO_SO_NO_DESTINO_INTERNACAO`; de outro paciente ou encerrada: 403). Checklist pós incompleto ou anestesia sem fim: 409 `CIRURGIA_CHECKLIST_INCOMPLETO` com `faltam` (inclui `ANESTESIA_SEM_FIM`). GRAVE sem um contato registrado depois dela: 409 `CIRURGIA_GRAVE_SEM_CONTATO`.

Na ficha, `alta` traz `retornoSugeridoEm` (data). **A API não cria retorno**: leve essa data ao retorno do atendimento (o campo `retornoEmDias` da conduta, que já existe), se o veterinário quiser.

`POST .../liberar` `{ etapa }` responde `{ id, publicado, motivo, etapa, liberadaEm, avisado }`:
- `EM_RECUPERACAO` pede a fase RECUPERACAO ou ALTA; `ALTA` pede a fase ALTA (409 `CIRURGIA_FASE_INVALIDA` com `faseAtual`).
- Só avança: repetir (ou pedir a anterior) devolve como está, com `avisado: false`.
- `publicado: false` com `motivo`: `SEM_VINCULO` (o paciente não está ligado a um pet no app, ou a conta do dono está em exclusão) ou `OBITO`. Nada é gravado nem enviado: mostre "não há para quem liberar".
- `avisado`: o push neutro saiu. Com intercorrência GRAVE (e o contato posterior a ela registrado; sem ele, 409 `CIRURGIA_GRAVE_SEM_CONTATO`), libera sem push (`avisado: false`): é esperado. O push que ainda não saiu também é calado se aparecer GRAVE, óbito ou se quem recebe deixou de ler.
- Vale com o atendimento finalizado; com o anulado, 409 `ATENDIMENTO_ANULADO`.

Na ficha, `liberacao` (`etapa`, `liberadaEm`, quem) mostra o que o responsável vê agora.

Histórico: `GET /parceiro/portal/pacientes/:id/cirurgias` devolve `{ itens: [{ id, atendimentoId, data, procedimento, fase, emergencia, atendimentoStatus, teveIntercorrenciaGrave }], proximoCursor }`. O cursor de outro paciente: 400 `CURSOR_INVALIDO`.

### Finalizar o atendimento com a ficha (mudança no prontuário)

`POST /parceiro/portal/clinica/atendimentos/:id/finalizar` ganhou **`versaoDaCirurgia`** e **`versaoDoRegistroDaCirurgia`**: a `versao` e a `versaoDoRegistro` da ficha cirúrgica que a tela de finalizar mostrou. **As duas são obrigatórias quando o atendimento tem ficha cirúrgica.** Ausentes: 409 `CIRURGIA_ALTERADA` com `reason: VERSAO_DA_CIRURGIA_OBRIGATORIA`; velhas (alguém mexeu na ficha, gravou um ponto, um fármaco, uma intercorrência ou um contato em outro aparelho): 409 `CIRURGIA_ALTERADA` com `versaoAtual` e `versaoDoRegistroAtual`. Nos dois casos, releia a ficha, mostre o resumo dela e peça a confirmação de novo. O salvamento automático do prontuário não muda.

O finalizar também reconfere a observação e as condutas: o controlado citado cujo registro foi anulado depois dá 409 `CIRURGIA_CONTROLADO_SEM_REGISTRO` (com `origem`: `OBSERVACAO` ou `CONDUTA`, e `intercorrenciaId` na conduta), e o texto longo demais dá 422 `CIRURGIA_TEXTO_LONGO_DEMAIS` (com `origem` e `intercorrenciaId`). Nesse 422, a mensagem já diz a saída: a conduta registrada não se edita; se o medicamento entrou no catálogo depois, desative o item no catálogo; senão, anule o atendimento. Destaque a intercorrência pelo `intercorrenciaId` e mostre a mensagem da API.

O `faltam` do 422 `ATENDIMENTO_INCOMPLETO` pode trazer: `CIRURGIA_SEM_ALTA` (a ficha ainda aberta), `CIRURGIA_CHECKLIST_INCOMPLETO`, `ANESTESIA_SEM_FIM`, `CIRURGIA_GRAVE_SEM_CONTATO` e `CIRURGIA_OBITO_SEM_CONTATO` (o paciente morreu, no dia da ficha ou depois, com a ficha aberta: o atendimento fecha sem alta, mas pede um contato com o responsável registrado depois do óbito). Depois, a ficha mostra `encerradaPorObitoEm` como **data** (`2026-12-10`), a data do óbito do cadastro. No cadastro do paciente (`POST .../pacientes/:id/inativar` com `OBITO`), a data do óbito no futuro, no fuso da clínica, passa a dar 400 (era aceita e fechava a ficha). Descartar o rascunho com ficha: 409 `ATENDIMENTO_COM_CONTEUDO` (anule).

### Selos e Meu dia

- Contadores novos em `GET /parceiro/portal/pendencias` (área Prontuário, `prontuario.escrever`, acendem **Prontuários** no menu): `cirurgiasSemFecho` (na recuperação há mais de 12 h sem alta, tom ATENÇÃO) e `cirurgiasComGraveSemContato` (tom RISCO). O clique abre `/clinica/meu-dia?bloco=cirurgiasDeHoje`.
- Bloco novo no Meu dia: `cirurgiasDeHoje` (com `prontuario.ler`): as cirurgias do dia e as que ainda cobram algo de outro dia. Cada item: `id` (o atendimento: abra a ficha por ele), `pacienteId`, `pacienteNome`, `quando`, `fase`, `emergencia` e `pendencia` (`GRAVE_SEM_CONTATO`, `SEM_FECHO` ou ausente). As que cobram vêm primeiro.

### Cópia do prontuário

A cópia do prontuário ganhou a seção "Cirurgia" dentro de cada atendimento (a equipe, checklists com as dispensas e as justificativas, anestesia, fármacos com as doses, até 120 pontos com "mais N pontos no registro" e o resumo por medida, intercorrências, contatos, alta). A cópia sai da clínica, então o CRMV vai só de quem assinou com o selo (o cirurgião e o anestesista); auxiliar, instrumentador e circulante saem só com o nome. A tela do portal continua mostrando o cadastro de todos. Nada a fazer na tela.

### Erros novos (6 idiomas no catálogo)

`CIRURGIA_ATENDIMENTO_INVALIDO`, `CIRURGIA_JA_ABERTA`, `CIRURGIA_NAO_ABERTA`, `CIRURGIA_ALTERADA`, `CIRURGIA_FASE_INVALIDA`, `CIRURGIA_CHECKLIST_INCOMPLETO`, `CIRURGIA_CHECKLIST_INVALIDO`, `CIRURGIA_ITEM_INDISPENSAVEL`, `CIRURGIA_JEJUM_INSUFICIENTE`, `CIRURGIA_TERMO_RECUSADO`, `CIRURGIA_TERMO_AUSENTE`, `CIRURGIA_EQUIPE_INVALIDA`, `CIRURGIA_EQUIPE_SEM_CRMV`, `CIRURGIA_SALA_INVALIDA`, `CIRURGIA_GRAVE_SEM_CONTATO`, `CIRURGIA_SEM_ALTA`, `CIRURGIA_ATO_VINCULADO`, `ANESTESIA_FARMACO_FORA_DO_CATALOGO`, `ANESTESIA_FARMACOS_DEMAIS`, `MONITORACAO_PONTOS_DEMAIS`, `MONITORACAO_VALOR_INVALIDO`, `CIRURGIA_INTERCORRENCIAS_DEMAIS`, `CIRURGIA_TAXA_EXCEDIDA`, `ANESTESIA_SEM_FICHA`, `CIRURGIA_HORARIO_INVALIDO`, `CIRURGIA_REGISTRO_JA_ANULADO`, `CIRURGIA_ALTA_INVALIDA`, `ANESTESIA_PESO_DIVERGENTE`, `CIRURGIA_CONTATOS_DEMAIS`, `CIRURGIA_CONTROLADO_SEM_REGISTRO`, `CIRURGIA_CONTATO_INVALIDO`, `CIRURGIA_TEXTO_LONGO_DEMAIS`, `CIRURGIA_FARMACOS_CITADOS_DEMAIS`. Use a mensagem da API; os códigos servem para a tela decidir o que destacar.

---

## App (para quem implementa)

### Rotas (o dono e a família com leitura)

- `GET /tutor/clinica/cirurgias?petId=` → `{ itens: CirurgiaDoApp[] }` (até 50, da liberação mais nova).
- `GET /tutor/clinica/cirurgias/:id` → `CirurgiaDoApp`.

```jsonc
{
  "id": "...",
  "petId": "...",
  "clinicaNome": "Clínica Aurora",
  "etapa": "EM_RECUPERACAO",          // ou "ALTA"
  "liberadaEm": "2026-12-10T15:20:00-03:00", // o "horário" (fuso da clínica)
  "alta": null,                        // só na ALTA: { instrucoes, cuidados[], retiradaDePontosEmDias, retornoSugeridoEm }
  "contatoDaClinica": null,            // só na ALTA: { telefone, whatsapp, telefonePlantao } do perfil publicado (podem vir nulos)
  "somenteLeitura": false              // a família lê; não há ação do responsável
}
```

Em recuperação, mostre só "Em recuperação" e o horário. Na alta, as instruções, os cuidados (rótulos do app nos 6 idiomas), "retirada dos pontos em N dias" e o retorno sugerido, e os botões de ligar e de WhatsApp quando houver. Não há rota da ficha anestésica, dos remédios, dos sinais vitais, das intercorrências nem da equipe: é proposital.

Erros: 403 `OWNERSHIP_FORBIDDEN` para a cirurgia não liberada, de outro pet, do dono anterior, conta em exclusão ou inexistente (nunca 404); 429 `CIRURGIA_TAXA_EXCEDIDA` (600 leituras por hora).

### Notificação nova: `CIRURGIA_ATUALIZACAO`

- Texto (catálogo da API, 6 idiomas): "Há uma atualização sobre {pet}". Só o nome do pet.
- `dados`: `{ cirurgiaId, petId, petNome }` (e `paraMembro: true` para a família).
- **Mapear em `rotas-notificacao.ts`**: abrir a tela da cirurgia (`/cirurgia/[id]` com `dados.cirurgiaId`). Até o app mapear, a API manda a rota do inbox (`/screens/notifications`), que já existe.
- Canal Android: CUIDADO. Categoria de preferência: CLÍNICO. Sem e-mail.
