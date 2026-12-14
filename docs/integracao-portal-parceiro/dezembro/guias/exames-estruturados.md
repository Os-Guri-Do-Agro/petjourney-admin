# Exames com resultado estruturado (portal e app)

Spec: `docs/specs/2026/q4/q4-3/exames-com-resultado-estruturado.md` (fatias 1a e 1b). Contrato: `contrato/openapi.json` (gere os tipos dele).

## O que muda, em linguagem simples

**Portal (veterinário):** o exame deixa de ser só PDF. No atendimento, o veterinário pede os exames do catálogo (ou escreve um nome livre), digita o resultado de cada parâmetro (creatinina, ALT, hematócrito...) e vê a faixa de referência do paciente (espécie, porte e idade). Ao finalizar, cada valor fica marcado como **abaixo, dentro ou acima** da faixa, e isso não muda mais (é o retrato do dia). Se o laboratório mandou a faixa dele, o veterinário digita e ela vale no lugar da nossa. Resultado crítico só vai ao app depois que a clínica registra que falou com o responsável. Para corrigir um resultado finalizado, usa-se a **retificação** (o antigo fica guardado, o novo vale). O histórico mostra a curva de cada parâmetro no tempo.

**App (responsável):** a aba de exames do pet lista os resultados liberados pela clínica. Cada valor aparece com a faixa e uma seta (para baixo, dentro, para cima). Há um gráfico de evolução por parâmetro e o laudo em PDF, quando a clínica anexou. O aviso no celular é neutro: só diz que há um resultado do pet, sem valor nem gravidade.

**Importante até a curadoria:** a semente dos 30 parâmetros de hemograma e bioquímica vem com fonte (laboratório de referência), mas **sem revisão do veterinário revisor**. Até ele assinar, nenhum valor do catálogo global marca faixa: aparece "sem referência", sem seta. A faixa digitada do laboratório e os parâmetros criados pela própria clínica marcam normalmente.

## Portal: rotas (todas com `?parceiroId=` quando a pessoa tem mais de um parceiro)

| Tela | Rota | Permissão |
|---|---|---|
| Parâmetros do exame com a faixa do paciente | `GET /parceiro/portal/clinica/catalogos/exames/:exameId/parametros?pacienteId=` | `prontuario.ler` |
| Pedir exames no atendimento | `POST /parceiro/portal/clinica/atendimentos/:id/pedidos-de-exame` (mande `Idempotency-Key`) | `prontuario.escrever` |
| Pedidos do atendimento | `GET /parceiro/portal/clinica/atendimentos/:id/pedidos-de-exame` | `prontuario.ler` |
| Fila de pedidos da clínica | `GET /parceiro/portal/clinica/pedidos-de-exame?status=&cursor=&limit=` | `prontuario.ler` |
| Um pedido | `GET /parceiro/portal/clinica/pedidos-de-exame/:id` | `prontuario.ler` |
| Registrar a coleta | `POST /parceiro/portal/clinica/pedidos-de-exame/:id/coleta` `{ coletadoEm? }` | `prontuario.escrever` |
| Cancelar o pedido | `POST /parceiro/portal/clinica/pedidos-de-exame/:id/cancelar` `{ motivo }` | `prontuario.escrever` |
| Digitar o resultado (rascunho) | `PUT /parceiro/portal/clinica/exames-do-pedido/:id/resultado` | `prontuario.escrever` |
| Ver um resultado | `GET /parceiro/portal/clinica/resultados/:id` | `prontuario.ler` |
| Finalizar | `POST /parceiro/portal/clinica/resultados/:id/finalizar` `{ versao, senha? }` | `prontuario.finalizar` |
| Retificar | `POST /parceiro/portal/clinica/resultados/:id/retificar` `{ versao, motivo, senha?, ...conteúdo }` | `prontuario.finalizar` |
| Registrar o contato | `POST /parceiro/portal/clinica/resultados/:id/contato` `{ canal, versao }` | `prontuario.escrever` |
| Liberar ao app | `POST /parceiro/portal/clinica/resultados/:id/liberar` `{ versao }` | `resumo.liberar` |
| Histórico do paciente | `GET /parceiro/portal/pacientes/:id/exames?cursor=&limit=` | `prontuario.ler` |
| Série (gráfico) | `GET /parceiro/portal/pacientes/:id/exames/serie?parametro=CREATININA,UREIA` | `prontuario.ler` |
| Linha do tempo | `GET /parceiro/portal/pacientes/:id/linha-do-tempo?tipos=EXAME` (tipo novo `EXAME`) | `prontuario.ler` |

Curadoria no CMS (SystemAdmin): `GET /admin/catalogos-clinicos/exames/:id/parametros` lista os parâmetros globais com as faixas e o estado da revisão; a revisão usa a rota que já existe, `POST /admin/catalogos-clinicos/:tipo/:id/revisao` (e `/revisao/revogar`), com os tipos novos `parametrosDeExame` e `faixasDeParametro`.

### Corpos

- **Pedir:** `{ exames: [{ exameId } | { nome }], urgente?, indicacao? (até 1000), laboratorio? (até 120), gerarDocumento? }`. De 1 a 20 exames. `gerarDocumento: true` cria também o rascunho do PDF `PEDIDO_EXAME` (assinar e emitir pela tela de documentos, com o `documentoClinicoId` da resposta).
- **Rascunho (PUT):** `{ versao, valores: [...], dataDaColeta?, dataDoResultado?, laudoId?, observacao?, interpretacao?, criticoManual? }`. O `laudoId` tem de ser um laudo **do mesmo atendimento do pedido** (laudo de outro atendimento, mesmo do mesmo paciente: 403); ofereça só os laudos do atendimento aberto. O corpo substitui o rascunho anterior inteiro. `versao` é a lida (0 no primeiro). Cada valor:
  - do catálogo: `{ parametroId, valorNumero }` (ou `valorTexto` nos tipos `ESCALA` e `TEXTO`), mais `faixaMin` e `faixaMax` se o laudo trouxer a faixa;
  - livre: `{ nome, tipoValor, unidade?, valorNumero | valorTexto }`.
  - Até 60 valores. `observacao` é interna (nunca vai ao app nem à cópia); `interpretacao` vai ao responsável quando o resultado é liberado. `criticoManual: true` marca o resultado como crítico (exige o contato antes de liberar).
- **Finalizar e retificar** pedem a senha da conta, ou valem sem ela com a janela de 15 minutos aberta (como o finalizar do atendimento).
- **Retificar um resultado crítico:** a marca "crítico" do antigo vai junto e não sai pela retificação (mande ou não `criticoManual`). A versão nova pede o contato de novo antes de liberar.
- **Contato:** `canal` é `TELEFONE`, `PRESENCIAL` ou `MENSAGEM`. Sem texto livre.

### Estados

- Pedido: `SOLICITADO` → `COLETADO` (coleta registrada ou primeiro resultado digitado) → `CONCLUIDO` (todo exame com resultado final); ou `CANCELADO`. `aguardandoHaDias` conta da coleta (ou do pedido) no dia da clínica.
- Resultado: `RASCUNHO` → `FINAL` → (retificação) `RETIFICADO`, e a versão nova `FINAL` traz `retificaId` e `motivoRetificacao`. A versão nova **não herda a liberação**: libere de novo.
- Flag de cada valor (só no `FINAL`): `ABAIXO`, `DENTRO`, `ACIMA`, `CRITICO_ABAIXO`, `CRITICO_ACIMA`, `SEM_REFERENCIA`. `faixaDoLaudo: true` quando a faixa usada veio do laboratório.

### Códigos de erro (`codigo` no corpo)

| Código | Quando | Tela |
|---|---|---|
| `EXAME_ITENS_DEMAIS` (400, `limite`) | 21º exame no pedido | Avise "até 20 por pedido" |
| `EXAME_VALORES_DEMAIS` (400, `limite`) | 61º valor | Avise "até 60" |
| `EXAME_PARAMETRO_DE_OUTRO_EXAME` (400, `parametroId`) | Parâmetro de outro exame do catálogo | Recarregue os parâmetros |
| `EXAME_RESULTADO_INVALIDO` (400, `reason`, `campo`) | `VALOR_DO_TIPO`, `FAIXA_INVERTIDA`, `FAIXA_INCOMPLETA`, `FAIXA_SO_NUMERICA`, `CASAS`, `GRANDE`, `LIVRE_SEM_NOME_OU_TIPO`, `PARAMETRO_REPETIDO`, `DATA_NO_FUTURO`, `COLETA_DEPOIS_DO_RESULTADO`, `SEM_CONTEUDO`, `ID_OU_NOME`, `FORA_DO_LIMITE` | Marque o campo |
| `EXAME_RESULTADO_ALTERADO` (409, `versaoAtual`) | Outra pessoa gravou, finalizou, liberou ou retificou | Recarregue |
| `EXAME_RESULTADO_IMUTAVEL` (409) | Mudar o finalizado ou o retificado | Ofereça "Retificar" |
| `EXAME_RESULTADO_NAO_FINAL` (409) | Contato, liberar ou retificar um rascunho | Finalize antes |
| `EXAME_CRITICO_SEM_CONTATO` (409) | Liberar o crítico sem o contato | Abra "Registrar contato" |
| `EXAME_CRITICO_SEM_CONTATO` (409, `reason: COPIA`, `resultados`, `resultadoIds`) | Gerar a cópia do prontuário com resultado crítico sem contato no período | Veja "Cópia do prontuário" abaixo |
| `EXAME_CRITICO_SEM_CONTATO` (409, `reason: EXPORTACAO`, `resultados`, `resultadoIds`) | Gerar o pacote LGPD do titular com resultado crítico sem contato em algum animal dele | O mesmo da cópia, na tela do pedido do titular |
| `EXAME_PEDIDO_COM_RESULTADO` (409) | Cancelar pedido com resultado final | Esconda o cancelar |
| `EXAME_PEDIDO_CANCELADO` (409) | Digitar ou coletar em pedido cancelado | Recarregue |
| `ATENDIMENTO_ANULADO` (409) | Pedir ou liberar em atendimento anulado | |
| `OWNERSHIP_FORBIDDEN` (403) | De outra clínica ou inexistente (o mesmo 403) | |
| `ASSINATURA_SENHA_EXIGIDA` (401) e os da senha | Finalizar e retificar sem senha nem janela | Peça a senha |
| `ATENDIMENTO_TAXA_EXCEDIDA` (429) | Limite do prontuário | |

### Cópia do prontuário e pacote LGPD

- **A tela de cópias mostra o 409 com o link para os resultados críticos.** O `gerar` da cópia (`POST /parceiro/portal/clinica/pedidos-de-copia/:id/gerar`) responde 409 `EXAME_CRITICO_SEM_CONTATO` com `reason: COPIA`, `resultados` (quantos) e `resultadoIds` (até 20, do mais recente) quando o período tem resultado crítico sem o contato registrado. Mostre "Há N resultado(s) crítico(s) sem contato com o responsável. Registre o contato antes de gerar a cópia." com um link para cada resultado (`/clinica/resultados/:id`, a tela que já registra o contato) ou para a lista `/clinica/exames?critico=SEM_CONTATO`. Registrado o contato, o "Gerar" funciona de novo.
- O mesmo vale para o pacote do titular (`POST /parceiro/portal/lgpd/pedidos-do-titular/:id/gerar`), com `reason: EXPORTACAO`.
- Se um crítico for finalizado depois do 202 e antes de o PDF (ou o ZIP) ficar pronto, o pedido volta à fila da equipe com `geracaoErro: CRITICO_SEM_CONTATO`: mostre a mesma frase e o botão "Gerar de novo".
- O pacote LGPD agora leva os valores dos exames no `dados.json` (`pacientes[].exames`: pedido, exame, datas, cada valor com unidade, faixa e seta). O resumo HTML diz que eles estão lá e que a interpretação e o laudo vão pela cópia.

### Contadores novos (`GET /parceiro/portal/pendencias`)

- `examesAguardandoResultado`: pedidos coletados há mais de 7 dias (tom ATENÇÃO), rota sugerida `/clinica/exames?status=COLETADO`.
- `resultadosCriticosSemContato`: resultados críticos finalizados sem o contato (tom RISCO), rota sugerida `/clinica/exames?critico=SEM_CONTATO`.
- No menu personalizável, o selo de `resultadosCriticosSemContato` acende `clinica.pendencias` (a lista de quem ligar, como a piora do acompanhamento) e o de `examesAguardandoResultado` acende `clinica.prontuarios`.

## App: rotas (`/tutor/clinica`, só JWT; dono e família com leitura)

| Tela | Rota |
|---|---|
| Lista de exames do pet | `GET /tutor/clinica/exames?petId=&cursor=&limit=` |
| Detalhe com as setas | `GET /tutor/clinica/exames/:id` (`Accept-Language` traduz o nome do parâmetro) |
| Laudo do exame | `GET /tutor/clinica/exames/:id/laudo` → `{ url, expiraEm }` (15 min) |
| Gráfico de evolução | `GET /tutor/clinica/pets/:petId/exames/serie?parametro=CREATININA` |

- Cada item do detalhe: `nome`, `unidade`, `valorNumero` ou `valorTexto`, `faixa: { min, max, doLaboratorio } | null` e `seta: ABAIXO | DENTRO | ACIMA | null` (nula = sem referência, sem seta). O app **nunca** recebe "crítico", observação interna, contato nem quem liberou.
- **Série do app (contrato próprio, `SerieDeExamesDoAppDto`):** cada ponto é `{ data, valor, faixaMin, faixaMax, seta, resultadoId }`, com `seta` = `ABAIXO`, `DENTRO`, `ACIMA` ou nula. **Não existe mais `flag` no app** (mudou nesta rodada; gere os tipos do contrato de novo). Até 24 pontos por parâmetro e 60 parâmetros; `truncado` diz quando havia mais pontos. A clínica excluída sai da série, como da lista.
- **`temLaudo`** só vem `true` quando o laudo abre: do mesmo atendimento do pedido, não removido, de atendimento não anulado e anexado depois do vínculo atual. A rota do laudo dá 403 nos outros casos; não mostre o botão quando `temLaudo` for `false`.
- 403 (nunca 404) para resultado de outro pet, não liberado, retificado, de antes do vínculo atual, vínculo encerrado ou conta em exclusão. Família não age (o app não tem ação nesses exames).

### Notificação nova: `EXAME_RESULTADO_DISPONIVEL`

- Push e inbox ao **dono** atual (nunca à família). Texto neutro: "Resultado disponível de {pet}".
- `dados`: `{ parceiroId, petId, petNome, resultadoId }`.
- **Entra em `rotas-notificacao.ts` do app**: `EXAME_RESULTADO_DISPONIVEL → /screens/clinica/exame?id={resultadoId}` (tela de detalhe acima). Até a tela existir, a API manda o inbox (`/screens/notifications`); sem a entrada no app, o toque cai em Unmatched Route.
- Canal Android: `CUIDADO`. Categoria de preferência: `CLINICO`. Sem e-mail.
