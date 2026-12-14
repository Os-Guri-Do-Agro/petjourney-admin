# LGPD da clínica: consentimentos e pedido de dados do titular

Spec: `docs/specs/2026/q4/q4-3/lgpd-da-clinica.md`. Só o portal do parceiro (web). O app não muda.

## O que as telas fazem

São duas telas novas no portal, num menu "LGPD". Elas só aparecem para quem tem a permissão `lgpd.gerir`, que hoje é o DONO e o GESTOR. A recepção e o veterinário não veem o menu: se a tela abrir mesmo assim, a API devolve 403.

### 1. Consentimentos

É uma tabela com tudo o que os responsáveis aceitaram ou recusaram na clínica. Ela é a prova que a clínica apresenta se o titular ou a ANPD pedirem.

| Coluna | O que mostra |
|---|---|
| Data | quando aconteceu |
| Tipo | um dos seis tipos abaixo |
| Item | o detalhe do tipo (qual chave, qual termo, qual autorização) |
| Cliente | o nome do responsável |
| Animal | o nome do paciente |
| Canal | por onde a pessoa aceitou |
| Versão do texto | o identificador do texto aceito, quando existe |
| Concedido | sim ou não |
| Situação | vigente, revogado ou encerrado |
| Encerrado em / por | quando terminou e quem terminou |

Os seis tipos:

| Código | Texto sugerido na tela |
|---|---|
| `VINCULO_COM_O_APP` | Ligação com o app |
| `LEITURA_DO_APP` | O que a clínica lê do app (`item`: diário, peso, notas, documentos) |
| `TERMO_CLINICO` | Termo de consentimento, recusa ou eutanásia (`item` = o tipo do termo) |
| `GRAVACAO_DA_CONSULTA` | Autorização para gravar a consulta |
| `AUTORIZACAO_DO_HOTEL` | Autorização do check-in (`item`: banho, passeio, foto em rede social...) |
| `TERMO_DO_HOTEL` | Termo de responsabilidade do hotel |

**Filtros:** tipo, situação, período e cliente. O período vai até 366 dias; sem filtro, a tela mostra os últimos 90.

**Exportar CSV:** baixa o mesmo filtro em CSV, com até 10.000 linhas. O arquivo abre direto no Excel.

O que a tabela mostra em casos especiais:

- **"Anonimizado"** no lugar do nome: o cliente pediu a exclusão. Nesse caso o nome do animal e o de quem assinou vêm vazios.
- **"Responsável anterior"**, sem nome: o registro é de antes do responsável atual (o animal mudou de dono). A linha continua lá como prova, mas não leva o nome de ninguém. Na API: `responsavelAnterior: true`.
- **Versão do texto vazia** em "Ligação com o app" e "O que a clínica lê do app": o app ainda não informa a versão do texto. Mostre "não registrada".

### 2. Pedidos do titular

É quando o cliente pede "quero meus dados" (LGPD, art. 18). O fluxo da tela:

1. **Registrar o pedido.** Abre pelo botão "Pedido de dados do titular", na ficha do cliente ou do paciente. A pessoa da equipe:
   - escolhe o canal por onde o titular pediu;
   - escreve o motivo;
   - marca **"Conferi a identidade de quem pede"**. Essa marcação é obrigatória.

   O prazo legal é de **15 dias corridos** e já começa a correr. Ele aparece no pedido.
2. **Gerar o pacote.** O pedido fica "Gerando" por alguns segundos e depois vira "Pronto". A tela consulta o detalhe de tempos em tempos (a cada 3 s) até sair de GERANDO.
3. **Baixar.** O botão chama a rota do pacote com o token e salva o arquivo. Use `fetch`, pegue o blob e abra um link temporário. Não existe URL pública do arquivo, de propósito.
   - Cada clique conta como uma baixada, até 5 por pacote. Só conta o download que chega inteiro: se a conexão cair no meio, a baixada volta.
   - Conexão muito lenta é desconectada (30 s sem receber nada, ou um prazo total que cresce com o tamanho do pacote: 30 s mais o tempo a 128 KB/s); a baixada volta e dá para tentar de novo.
   - Uma clínica baixa um pacote por vez. Um segundo download ao mesmo tempo espera o primeiro acabar (até 30 s) e, se não der, volta `EXPORTACAO_ARQUIVO_INDISPONIVEL` com `reason: OCUPADO`: desabilite o botão enquanto um download está em andamento.
   - O pacote fica guardado por 7 dias.
   - Mostre "X de 5 baixadas" e a data em que o pacote expira.
4. **Ler antes de entregar.** Mostre, antes do botão de entrega, um aviso como este: "A observação do cadastro e o detalhe dos alertas vão ao titular exatamente como estão escritos. Abra o resumo.html e leia antes de entregar."
5. **Registrar a entrega.** Escolha entre em mãos, e-mail ou outro. O botão só funciona depois de pelo menos uma baixada; antes disso, a API devolve `EXPORTACAO_NAO_BAIXADA`.

   Ou **recusar**, com um motivo de 20 a 1000 caracteres (por exemplo: "identidade não confirmada").

O pacote é um ZIP com três partes:

- `resumo.html`: legível, abre no navegador e dá para imprimir;
- `dados.json`: os mesmos dados em formato de máquina (o cadastro, os animais, os agendamentos, as hospedagens, as reservas do hotel com os valores, os consentimentos e os pedidos anteriores);
- `anexos/`: os termos assinados, o registro do aceite e os comprovantes do hotel.

O conteúdo clínico (anamnese, diagnóstico, receitas, laudos) não entra: ele vai pela cópia do prontuário. O resumo explica isso ao titular.

Avisos que a tela precisa dar:

- **Pedido vencido:** marque em vermelho quando `vencido: true`.
- **Pacote de cliente que pediu exclusão:** o pedido aparece "Encerrado na exclusão" e o pacote some.
- **Animal que mudou de dono ou cadastros juntados:** o pacote traz só o histórico do responsável atual, a partir da troca registrada na clínica ou da junção dos cadastros.
  - Se o animal mudou de dono no app e a clínica não trocou o responsável no cadastro, o pacote leva só a ficha do animal.
  - Também só a ficha quando a conta antiga do app foi apagada, ou quando a troca na clínica foi feita com a conta antiga ainda ligada. Para o histórico ir, a equipe encerra o vínculo antigo primeiro e só depois troca o responsável.
  - O resumo explica o motivo ao titular; a tela não precisa fazer nada.
  - Para o histórico ir, a equipe precisa trocar o responsável na ficha do paciente.
- **No cadastro do cliente:** abaixo do campo de observação, mostre "vai no pedido de dados do titular".
- **Pessoas autorizadas:** o documento delas aparece no pacote só com os 3 últimos dígitos, porque são terceiros. O nome aparece inteiro.
- **Aceite que não é do titular, ou que não foi conferido:** o PDF do aceite tem o documento inteiro de quem assinou, então só vai quando esse documento confere com o do cadastro. Os outros aparecem na lista de anexos como "não incluído: documento de terceiro" (assinado por outra pessoa no balcão) ou "não incluído: documento não conferido" (sem CPF no cadastro, ou aceito pelo app).

## Para quem implementa

Base: `parceiro/portal/lgpd`. Todas as rotas usam JWT e o `?parceiroId=` de sempre (obrigatório quando o usuário tem mais de um parceiro).

### Rotas

| Método e rota | Corpo ou query | Resposta |
|---|---|---|
| `GET consentimentos` | `tipo`, `estado`, `de`, `ate` (AAAA-MM-DD), `clienteId`, `cursor`, `limit` (1 a 100, padrão 50) | `PaginaDeConsentimentosDto`: `{ itens, proximoCursor, de, ate }` |
| `GET consentimentos.csv` | os mesmos filtros, sem cursor | `text/csv` (separador `;`, BOM UTF-8) |
| `GET pedidos-do-titular` | `situacao` (`ABERTOS` padrão ou `ENCERRADOS`), `clienteId`, `cursor`, `limit` (até 50) | `{ itens: PedidoDoTitularDto[], proximoCursor }` |
| `POST pedidos-do-titular` | `{ clienteId, canal, motivo, identidadeConferida: true }` | 201 `{ pedido, jaExistia }` |
| `GET pedidos-do-titular/:id` | | `PedidoDoTitularDto` |
| `POST pedidos-do-titular/:id/gerar` | sem corpo | 202 `PedidoDoTitularDto` (`status: GERANDO`) |
| `GET pedidos-do-titular/:id/pacote` | | o arquivo ZIP (`application/zip`), com os cabeçalhos `X-Baixadas` e `X-Baixadas-Maximo`. Erro vem em JSON |
| `POST pedidos-do-titular/:id/entregar` | `{ canal: EM_MAOS \| EMAIL \| OUTRO }` | `PedidoDoTitularDto` |
| `POST pedidos-do-titular/:id/recusar` | `{ motivo }` | `PedidoDoTitularDto` |

Notas sobre os campos:

- **`canal` do pedido:** `PRESENCIAL`, `EMAIL`, `TELEFONE`, `WHATSAPP`, `CORRESPONDENCIA` ou `OUTRO`.
- **`motivo`:** de 3 a 500 caracteres.
- **Pedido repetido:** se o cliente já tem um pedido aberto, o POST devolve o mesmo pedido com `jaExistia: true`. Abra esse pedido em vez de mostrar erro.

### Estados do pedido

| `status` | O que fazer na tela |
|---|---|
| `ABERTO` | Botões "Gerar pacote" e "Recusar". Se vier `geracaoErro`, a última geração falhou: mostre "não deu para gerar, tente de novo" |
| `GERANDO` | Spinner; consultar o detalhe de novo |
| `PRONTO` | Botões "Baixar" (se `pacoteDisponivel`), "Registrar entrega" e "Recusar". Com `pacoteDisponivel: false` (expirou ou esgotou as baixadas): botão "Gerar de novo" |
| `ENTREGUE` | Fim. Ainda dá para baixar enquanto `pacoteDisponivel` |
| `RECUSADO` | Fim. Mostrar `motivoRecusa` |
| `ENCERRADO_NA_EXCLUSAO` | Fim. O cliente pediu exclusão; o pacote foi apagado |

Campos úteis do `PedidoDoTitularDto`:

- `venceEm` e `vencido`;
- `prontoEm` e `expiraEm`;
- `baixadas` e `baixadasMaximo`;
- `anexosIncluidos` e `anexosFora` (anexos listados no `dados.json` sem o arquivo: não couberam, o armazenamento não entregou, ou é um aceite de terceiro ou não conferido);
- `clienteNome`, que vem "Anonimizado" depois da exclusão.

### Códigos de erro (`codigo` no corpo; mensagem nos 6 idiomas)

| Status | Código | Quando |
|---|---|---|
| 400 | `LGPD_PERIODO_INVALIDO` | período invertido ou com mais de 366 dias (`campo`, `maximoDias`) |
| 400 | `CURSOR_INVALIDO` | cursor de outro filtro ou adulterado: recarregue a lista |
| 403 | `SEM_PERMISSAO` | sem `lgpd.gerir` |
| 403 | `OWNERSHIP_FORBIDDEN` | pedido ou cliente de outra clínica, ou que não existe |
| 409 | `TITULAR_ANONIMIZADO` | o cliente já foi anonimizado, não há o que exportar (`bloqueadoAte`) |
| 409 | `CADASTRO_MESCLADO` | o cliente foi juntado a outro (`mescladoEmId`): abra o que ficou |
| 409 | `EXPORTACAO_JA_ABERTA` | corrida rara de dois registros juntos: recarregue |
| 409 | `EXPORTACAO_EM_GERACAO` | ainda gerando |
| 409 | `EXPORTACAO_JA_GERADA` | o pacote pronto ainda vale: baixe |
| 409 | `EXPORTACAO_NAO_PRONTA` | baixar ou entregar antes de gerar |
| 409 | `EXPORTACAO_PACOTE_EXPIRADO` | passou de 7 dias: gere de novo |
| 409 | `EXPORTACAO_BAIXADAS_ESGOTADAS` | 5 baixadas (`maximo`): gere de novo |
| 409 | `EXPORTACAO_ENCERRADA` | pedido entregue, recusado ou encerrado (`status`) |
| 422 | `EXPORTACAO_IDENTIDADE_NAO_CONFERIDA` | não marcou a conferência da identidade |
| 422 | `EXPORTACAO_MOTIVO_RECUSA` | motivo da recusa fora de 20 a 1000 (`minimo`, `maximo`) |
| 422 | `LGPD_RELATORIO_GRANDE_DEMAIS` | CSV com mais de 10.000 linhas: diminua o período |
| 429 | `LGPD_TAXA_EXCEDIDA` | muitas ações seguidas (`reason`, `tenteDeNovoEmSegundos`) |
| 409 | `EXPORTACAO_NAO_BAIXADA` | registrar a entrega antes de baixar o pacote |
| 503 | `EXPORTACAO_ARQUIVO_INDISPONIVEL` | o armazenamento não respondeu ou a conexão caiu antes do envio, e a baixada foi devolvida; ou, com `reason: OCUPADO`, havia downloads demais ao mesmo tempo: tente de novo em alguns segundos |

O CSV (`consentimentos.csv`) e o ZIP (`pacote`) vêm crus, sem o envelope `{ statusCode, message, data }`. Só os erros vêm em JSON, no formato de sempre.

### Motivo do corte no `dados.json`

Cada paciente traz `historicoDesde` (AAAA-MM-DD ou null) e `motivoDoCorte`:

| `motivoDoCorte` | O que significa |
|---|---|
| `null` | todo o histórico é do titular |
| `TROCA_DE_RESPONSAVEL` | a clínica trocou o responsável na ficha; o histórico começa nessa data |
| `MESCLA_DE_CADASTROS` | o cadastro do animal foi juntado com o de outro responsável; nada de antes da junção vai |
| `DONO_MUDOU_NO_APP` | o dono mudou no app e a clínica registrou a troca; o histórico começa na ligação com o dono atual |
| `DONO_MUDOU_SEM_TROCA_NO_CADASTRO` | o dono mudou no app e a clínica não trocou o responsável; só a ficha vai |
| `TROCA_ANTES_DO_FIM_DO_VINCULO_ANTIGO` | a clínica trocou o responsável com a conta antiga ainda ligada ao animal no app; só a ficha vai |
| `VINCULO_ANTIGO_APAGADO` | outra conta que já foi ligada ao animal no app foi apagada (ou apagou o animal) e não dá para saber quando; só a ficha vai |
| `MESCLAS_DEMAIS` | o cadastro do animal foi juntado com outros vezes demais (mais de 32 níveis); só a ficha vai |

Cada anexo do `dados.json` traz `incluido` e `motivo`: `null` (está no ZIP), `LIMITE` (não coube), `INDISPONIVEL` (o armazenamento não entregou), `DOCUMENTO_DE_TERCEIRO` (o aceite assinado por outra pessoa) ou `DOCUMENTO_NAO_CONFERIDO` (o aceite cujo documento não foi conferido com o do titular).

### Aviso e contador

- **Notificação nova `EXPORTACAO_DO_TITULAR_PRAZO`**, para a equipe com `lgpd.gerir`:
  - chega 3 dias antes do vencimento e de novo no dia;
  - `dados`: `{ parceiroId, pedidoId, venceEm }`;
  - no portal, o toque abre `pedidos-do-titular/:pedidoId`;
  - no app, a rota é `/screens/notifications` (o inbox). Por isso não precisa mexer no `rotas-notificacao.ts` do app.
- **Contador novo `pedidosDoTitular`** em `GET /parceiro/portal/pendencias`:
  - módulo `PORTAL`;
  - rota `/lgpd/pedidos-do-titular`;
  - o tom fica RISCO quando há pedido vencido e ATENCAO no dia ou depois do aviso.
