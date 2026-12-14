---
status: Implementada em dev (sem push)
area: vacina, leitura-ia
card: PJ-X6LF9O (subtarefa PJ-7071DO)
criada: 2026-11-24
---

# Carteira de vacina por foto vira histórico (API)

O responsável fotografa a carteira de vacina de papel (1 a 6 fotos ou 1 PDF), a IA lê as aplicações, a API sugere a vacina do catálogo do app, marca o que precisa de revisão, e o Confirmar grava as vacinas (origem `LEITURA_VACINA`) sem duplicar e com o lembrete do próximo reforço.

**Por que:** menos de 10 trials abriram o app na semana. A carteira em 30 segundos é o atalho de ativação.

Só API. O app recebe o guia em `docs/frontend/novembro-2026/carteira-de-vacina-por-foto.md`.

## Decisões (orquestrador, 24/11; as do cenarista entram como D-C)

| # | Decisão |
|---|---|
| D1 | Módulo irmão `src/leitura-vacina`, tabela própria `LeituraVacina`. Da receita reaproveita: validação de arquivo por conteúdo (parametrizada com as chaves de erro da vacina), staging privado com o mesmo prefixo de bucket, o adaptador Anthropic (extraído para `ExtratorAnthropicBase`, a receita passa a herdar dele sem mudar comportamento), as classes de erro do motor, o custo por micros, o fake por marcador e o padrão claim/fence/cron. |
| D2 | Mesmo modelo da receita (`claude-opus-5-5`, effort `low`, fallback server-side de recusa). Schema próprio: **todo campo em `required`**, o que pode faltar é `anyOf [tipo, null]` (D-C1). `rascunho-vacina.schema.spec.ts` trava os opcionais em 0 (teto da Anthropic: 24). |
| D3 | A IA devolve aplicações com: `vacinaComoEscrita`, `vacinaProvavel` (chave do catálogo ou `OUTRA`), `dataAplicacao` e `proximaDose` (texto cru, interpretação AAAA-MM-DD e `ambigua`), `lote`, `fabricante`, cada um com confiança; mais `ehCarteiraDeVacina` com motivo, `documentoModelo`, `legibilidade`, `nomeDoAnimal` e `haMaisAplicacoes`. **Sem `aplicadoPor`** (D-C8): nome e CRMV de quem aplicou não são pedidos nem gravados. |
| D4 | O catálogo é o do app (`VACINAS_POR_ESPECIE`, 21 chaves, `constants/vacinaCatalog.ts`): o app grava `Vacina.nome` como o nome traduzido da chave e o resolve de volta por `resolveVacinaNomeKey`. A API espelha as chaves, as espécies, os nomes nos 6 locales e sinônimos (`helpers/catalogo-vacinas.ts`), mais a idade mínima do catálogo clínico (`catalogo-global.dados.ts`: polivalente canina 42 dias, antirrábica 84, as outras de cão e gato 56; aves e coelhos sem idade mínima). |
| D5 | Datas: ver "Datas" abaixo. Gravadas ao meio-dia UTC (`AAAA-MM-DDT12:00:00.000Z`, o mesmo do `diaCivilAoMeioDiaUtc`). |
| D6 | Duplicata: chave = pet + dia civil + vacina normalizada (chave do catálogo quando resolvida, senão o texto normalizado). Trava a leitura (`FOR UPDATE`) e depois o Pet (`FOR NO KEY UPDATE`, `travarPet` do tratamento-fixo) antes de conferir. Item repetido sai `JA_EXISTIA` com o id existente; nada existente é alterado, nunca o da clínica (PARCEIRO). |
| D7 | Confirmar é tudo ou nada; erro de item vem com `indice`. Revalida posse de escrita e pet ativo na hora (pet passado a outra conta ou inativado no meio: 403). |
| D8 | Reforço (MUDANÇA do orquestrador): lembrete só para reforço FUTURO, às 09:00 no fuso do responsável, com tolerância de 15 min. Reforço vencido sai `ATRASADO`, sem lembrete; o app oferece "criar lembrete para hoje" pelo `POST /lembrete` que já existe. Teto de 10 lembretes por Confirmar. |
| D9 | Permissão: dono ou família com edição (`assertLeituraDoPetSemVazar` + `assertEscritaDoResponsavelNoPet`, as mesmas regras do `assertPetCreateAccess` do `POST /vacina`, mas pet inexistente dá 403, igual a alheio). A leitura é de quem a criou (`assertLeituraVacinaOwnership`). |
| D10 | Custo e cota (D-C9, refeita na v0.4): orçamento do dia PRÓPRIO, US$ 10, lido SÓ do livro de gasto `GastoIaDia` (dia civil de Brasília, área VACINA), que não tem ligação com usuário e que a exclusão de conta não apaga. Dividido por grupo, gravado na leitura (`pagante`) no envio: NÃO PAGANTE (Básico, Freemium em trial, qualquer conta sem pagamento) tem US$ 3 que cobrem tudo dele; PAGANTE (assinatura mensal ou anual da loja, ativa, com valor pago, fora do sandbox) tem os US$ 7 restantes. Antes de cada chamada paga, o processor reserva o pior custo de forma atômica; não coube, a chamada não sai. Teto por conta de 10 leituras em 24 h (3 para conta com menos de 24 h), contado à parte da receita; cota do mês com o MESMO número do plano PADRAO (`Plano.leiturasReceitaMes`), contada à parte; o plano, a cota e o grupo são do DONO do pet. Exceção de ativação: a primeira carteira de cada pet não conta na cota (no máximo 1 por pet). Falha não conta na cota do mês. Quem não paga gasta tentativa com toda falha paga do pet (ativação e cota do trial, 2 em 24 h; Básico, 1); quem paga, só na ativação (2, depois segue pela cota). Em dev (`semLimiteDeUso`) teto, cota, tentativas e orçamento não barram, e o gasto segue no livro. |
| D11 | Limite de pedidos na primeira linha das rotas de escrita: balde `leitura-vacina:<usuario>` de 30 por hora (`TaxaService`), 429 `LEITURA_VACINA_TAXA_EXCEDIDA`. Vale em dev. |
| D12 | Flag `LEITURA_VACINA_ENABLED`: ligada por padrão só com `NODE_ENV` development ou test (dev e testes nascem ligados sem mexer no `.env`); em produção, e com `NODE_ENV` ausente, desligada até `LEITURA_VACINA_ENABLED=true`. `LEITURA_VACINA_EXTRATOR=fake` liga o extrator determinístico (nunca em produção). |
| D13 | Retenção igual à da receita: FALHOU sai em 24 h, PROCESSANDO parado em 24 h vira FALHOU, AGUARDANDO expira em 30 dias (DESCARTADA). O staging sai no Confirmar (depois do commit) e no Descartar; o cron diário cobre o que sobrar. A foto não vira Documento. O rascunho é zerado no Confirmar e no Descartar. |
| D14 | LGPD (D-C8): o schema e o prompt não pedem nada do responsável (nome, CPF, endereço, telefone) nem de quem aplicou. O nome do animal lido só serve para o aviso `PET_NOME_DIFERENTE` e não é gravado: o processor compara com `pet.nome` e guarda só o booleano. Logs só com ids e contagens (`leitura-vacina.vazamento-pii.spec.ts`). Na exclusão de conta as leituras e o staging saem, como as da receita. |

## Datas

- O motor devolve o texto cru (`texto`), a interpretação (`interpretada`, AAAA-MM-DD) e `ambigua`. O servidor relê o texto: dia/mês/ano com `/`, `-`, `.` ou espaço, ano com 2 ou 4 dígitos, mês por extenso ou abreviado (pt, es, en) ou em romano.
- **Formato preferido pelo locale do responsável:** pt-BR, es-419, en-GB, sr-Latn e ar leem dd/mm; en-US lê mm/dd.
- **Candidatos:** a leitura no formato preferido e a interpretação do motor. A leitura no outro formato só entra como candidata quando o motor a escolheu ou marcou `ambigua`. Dois candidatos válidos e diferentes: `DATA_AMBIGUA`, data sem pré-seleção, a lista vai ao app.
  - **Contestação (D-C2, "com dois candidatos possíveis, ambígua"):** se toda data com dia até 12 contasse como ambígua, 40% das datas de uma carteira brasileira (12 de 30 dias por mês) chegariam sem pré-seleção. Numa carteira de 20 aplicações, umas 8 a mais para digitar. A carteira brasileira é dd/mm; quem decide a dúvida é o locale, o contexto da página (o motor) e a janela do pet. A regra acima mantém o "sem pré-seleção" para dúvida real e o teste de tabela cobre os 5 casos pedidos.
- Data impossível (31/02) não vira 03/03: `DATA_INVALIDA`, sem data.
- **Ano com 2 dígitos:** o século que põe a data entre o nascimento do pet (ou hoje menos 30 anos, sem nascimento) e hoje. Nenhum dos dois cabe: o mais perto dessa janela ("05/06/19" num pet de 2024 vira 2019 com `ANTES_DO_NASCIMENTO`; "01/02/27" vira 2027 com `DATA_NO_FUTURO`, nunca 1927).
- **Linha do tempo** (hoje no fuso do responsável):
  - aplicação no futuro: `DATA_NO_FUTURO`, sem pré-seleção; o Confirmar recusa (400 `LEITURA_VACINA_DATA_NO_FUTURO`, com `indice`) sem `confirmarDataFutura: true` no item;
  - antes do nascimento: aviso `ANTES_DO_NASCIMENTO`, a data não vem pré-selecionada, o item vem desmarcado e o Confirmar aceita;
  - antes da idade mínima da vacina: só o aviso `ANTES_DA_IDADE_MINIMA`; a data e a marcação ficam (vacinar uns dias antes é comum e o nascimento é aproximado);
  - data sem pré-seleção (em dúvida): o problema que todos os candidatos têm também aparece (ex.: `DATA_AMBIGUA` com `DATA_NO_FUTURO`);
  - reforço antes ou no dia da aplicação: `REFORCO_ANTES_DA_APLICACAO`, reforço sem pré-seleção; o Confirmar recusa;
  - reforço a mais de 5 anos da aplicação: o Confirmar recusa (`REFORCO_FORA_DA_FAIXA`); aplicação antes de 1990: recusa (`DATA_FORA_DA_FAIXA`).

## Rotas

| Rota | O quê |
|---|---|
| `GET /leitura-vacina/acesso?petId=` | Se o responsável pode ler agora para esse pet (plano, cota, ativação grátis) e as leituras em curso do pet. |
| `POST /leitura-vacina` | Multipart `petId`, `arquivos` (1 a 6 imagens JPEG/PNG/WebP até 5 MB cada e 25 MB juntas, ou 1 PDF até 10 MB), `forcarNova`; no máximo 4 campos de texto de até 1 KB. 202 `{ id, status: PROCESSANDO }`; 200 `reaproveitada: true` para o mesmo arquivo do mesmo pet em 24 h. |
| `GET /leitura-vacina/:id` | Status, aplicações sugeridas, motivos de revisão, avisos, arquivos (URL assinada de 15 min) e, se CONFIRMADA, o resultado. |
| `POST /leitura-vacina/:id/confirmar` | `{ aplicacoes: [...] }` conferidas. 201; repetir devolve 200 `jaConfirmada: true` com o mesmo resultado. |
| `POST /leitura-vacina/:id/descartar` | Apaga foto e rascunho. Idempotente. |

## Ordem das travas

1. Criar: `pg_advisory_xact_lock` de `leitura-vacina:cota:<dono>` e de `leitura-vacina:teto:<quem lê>`, em ordem alfabética das duas chaves (uma só quando é a mesma pessoa).
2. Confirmar: `LeituraVacina` (`FOR UPDATE`), depois `Pet` (`FOR NO KEY UPDATE`). Ninguém trava Pet e depois LeituraVacina. Depois das travas só há INSERT (Vacina, LembreteSerie, LembreteOcorrencia) e o UPDATE da própria leitura; a ordem global do `tratamento-fixo/travas.ts` (Pet primeiro) fica respeitada.
3. Descartar e cron: `UPDATE` condicional ao status na própria leitura, sem outra trava.
4. Livro de gasto (v0.4): a reserva é UMA instrução (`INSERT ... ON CONFLICT DO UPDATE ... WHERE reservado + gasto + pior <= teto RETURNING`) na linha do dia, área e grupo, fora de transação e sem outra trava; a quitação é um `UPDATE` na mesma linha. Ninguém segura essa linha junto com outra.

## Exceções (a lista de implementação, com a do cenarista)

Cada uma vira teste (unitário ou integração) ou cenário em `qa/cenarios/leitura-vacina.json`.

| # | Cenário | O que acontece | Como testo |
|---|---|---|---|
| X1 | Data ambígua "03/04/25" em pt-BR e o motor concorda | 2025-04-03 pré-selecionada | `datas-da-carteira.spec` (tabela) |
| X2 | "03/04/25" com o motor lendo 2025-03-04 | `DATA_AMBIGUA`, candidatos [2025-04-03, 2025-03-04], sem pré-seleção | idem |
| X3 | "13/04/25" em en-US; "04/13/25" em pt-BR | 2025-04-13 nos dois (um só candidato válido) | idem |
| X4 | "31/02/24" | `DATA_INVALIDA`, sem data | idem |
| X5 | Pet de 2024 com "05/06/19" | 2019-06-05 com `ANTES_DO_NASCIMENTO`, item desmarcado | idem |
| X6 | Aplicação no futuro (hoje no fuso) e virada de dia em America/Campo_Grande e Asia/Dubai | `DATA_NO_FUTURO`; Confirmar recusa sem `confirmarDataFutura` | `datas-da-carteira.spec`, `leitura-vacina.service.spec` |
| X7 | Reforço antes da aplicação | `REFORCO_ANTES_DA_APLICACAO`, reforço sem pré-seleção; Confirmar recusa com `indice` | normalizar + service spec |
| X8 | Mesma vacina no mesmo dia já no histórico (do app ou da clínica) | `JA_EXISTIA` com o id, nada alterado (nem o da clínica) | service spec + integração |
| X9 | Duas leituras diferentes da mesma carteira confirmadas em paralelo | 1 linha por aplicação; a outra sai `JA_EXISTIA` | integração (`Promise.all`) |
| X10 | A mesma leitura confirmada duas vezes em paralelo | uma 201, a outra 200 `jaConfirmada`, sem duplicar | integração |
| X11 | Doses de filhote da mesma vacina em dias diferentes | 3 vacinas criadas | integração |
| X12 | Fotos sobrepostas: a mesma aplicação em duas páginas | uma só sugestão (fica a de maior confiança, junta lote e fabricante) | normalizar spec |
| X13 | Reforço vencido | `ATRASADO`, sem lembrete | service spec + integração |
| X14 | Reforço futuro | lembrete às 09:00 do fuso (nunca meia-noite UTC), origem VACINA ligado à vacina | integração |
| X15 | Reforço de dose antiga já superada por dose mais nova (na carteira ou no histórico) | `SUPERADO`, sem lembrete nem aviso de atraso | normalizar spec + service spec |
| X16 | Já existe lembrete pendente da mesma vacina | `JA_TINHA_LEMBRETE`, sem segundo lembrete | service spec |
| X17 | Mais de 10 reforços futuros | os 10 primeiros com lembrete, o resto `TETO` | service spec |
| X18 | Vacina de gato num cão | `ESPECIE_DIFERENTE`, sem chave pré-selecionada, item desmarcado | normalizar spec |
| X19 | Nome do animal na carteira diferente do pet | aviso `PET_NOME_DIFERENTE`; o nome lido não é gravado | processor spec |
| X20 | Folha que não é carteira | FALHOU `NAO_E_CARTEIRA`, não conta na cota | processor spec + bench |
| X21 | Carteira com mais de 60 aplicações, ou o motor diz que há mais | `truncado: true`, "lemos N aplicações" | normalizar spec |
| X22 | Campo ilegível | vem `null`, nunca inventado; item de confiança BAIXA chega desmarcado | normalizar spec |
| X23 | Sugestão do catálogo com confiança MEDIA (só a marca, ou motor e tabela discordam) | sugerida, não pré-selecionada | catálogo spec |
| X24 | Membro da família só com leitura | 403 `SOMENTE_LEITURA` antes do upload e da IA | service spec |
| X25 | Pet de outra conta, pet inexistente, leitura de outra pessoa | o mesmo 403 `OWNERSHIP_FORBIDDEN` | service spec + cenário |
| X26 | Pet passado a outra conta ou inativado entre a leitura e o Confirmar | 403 no Confirmar, nada gravado | service spec |
| X27 | Dois POST em paralelo na última vaga da cota | 1 aceito, 1 429 `LEITURA_VACINA_LIMITE_MENSAL` | integração |
| X28 | Básico (0 leituras no mês) no primeiro envio do pet | aceito como ativação; o segundo do mesmo pet dá 403 `LEITURA_VACINA_PLANO` com a oferta | service spec |
| X29 | Falha do motor (transitória ou definitiva) | não conta na cota nem gasta a ativação; transitória volta pelo cron | processor spec |
| X30 | Leitura descartada ou expirada enquanto o app confirma | 409 `LEITURA_VACINA_STATUS_INVALIDO` | service spec |
| X31 | Flag desligada ou motor fora | 503 nas rotas da leitura; `POST /vacina` à mão segue funcionando | cenário |
| X32 | Texto da carteira (vacina, lote, nome do animal) | nunca em log nem em mensagem de erro | `leitura-vacina.vazamento-pii.spec` |
| X33 | Item com índice repetido ou fora do rascunho | 400 `LEITURA_VACINA_ITEM_INVALIDO` com o `indice` | service spec |
| X34 | Nome escolhido diferente da chave (chave `v10`, nome "Antirrábica") | 400 `NOME_E_CHAVE_DIFERENTES`; o nome gravado é sempre o escolhido ou escrito, nunca trocado | service spec |
| X35 | Freemium em trial (cota 2) com 2 falhas pagas na cota do mês do mesmo pet em 24 h (v0.4) | 429 `LEITURA_VACINA_TENTATIVAS_ESGOTADAS` sem upload; a cota segue livre | service spec + integração `LVAC-FREEMIUM-FALHA-NA-COTA` |
| X36 | Conta com leitura paga excluída (v0.4) | o gasto do dia no livro não muda | integração `LVAC-EXCLUSAO-NAO-APAGA-GASTO` + smoke |
| X37 | 9 reservas em paralelo com o livro a US$ 2,99 (v0.4) | passam só as que cabem; nenhum pior caso de US$ 0,40 | integração `LVAC-ORCAMENTO-EM-VOO` |
| X38 | Timeout ou abort (v0.4) | conta como chamada paga: o custo da entrada fica na leitura e no livro, e a falha gasta tentativa | adaptador + processor + integração `LVAC-TIMEOUT-GASTA-TENTATIVA` |
| X39 | Duas ativações no mesmo pet ao mesmo tempo (v0.4) | uma passa; a outra segue pela cota ou leva o 403 do plano | integração `LVAC-ATIVACAO-PARALELA` |
| X40 | Não pagante esgota os US$ 3 do dia (v0.4) | 503 `ORCAMENTO_NAO_PAGANTE` para ele; o pagante segue 202 e é lido | service spec + processor + integração `LVAC-PAGANTE-NUNCA-503-POR-NAO-PAGANTE` |
| X41 | Arquivos juntos acima de 25 MB; 5º campo de texto; campo acima de 1 KB (v0.4) | 413 `LEITURA_VACINA_ARQUIVO_GRANDE` com `escopo: SOMA`; o parser corta o campo a mais e o valor longo | service spec + multipart-http spec |

## Fora do escopo

- Desfazer a importação inteira: cada vacina se apaga pelo `DELETE /vacina/:id` que já existe.
- Salvar a foto da carteira nos Documentos.
- Ligar a vacina ao catálogo clínico (`VacinaDoCatalogo`): o app do responsável usa o catálogo do app.

## Change Log

| Data | Versão | O quê | Quem |
|---|---|---|---|
| 2026-11-24 | 0.1 | Mini-spec com as decisões do orquestrador, a lista do cenarista (D-C1 a D-C10) e as exceções X1 a X34, antes do código. Contestada a D-C2 literal (ver Datas). | Claude (implementador) |
| 2026-11-24 | 0.2 | **Implementada em dev, sem push** (pasta `C:\TRABALHO\PetJourney\wt\vacina-por-foto`). Migration `20261124130000_leitura_vacina` (só adição) aplicada no dev. Bench sintético real: 6 de 6 carteiras, 57 de 57 campos (vacina, data e reforço), US$ 0,034 por leitura, de 2 a 13 s. Smoke HTTP na 3108 (qa-premium, Luna): 21 de 21, com o motor real, limpeza conferida; com a flag desligada, 503 na leitura e `POST /vacina` à mão 201. Integração contra o dev: 9 de 9 (inclui X9, X10 e X27 em paralelo); a da receita, 20 de 20. **Decisões da implementação:** (1) o ano de 2 dígitos sem século na janela vai ao mais perto dela (o bench pegou "01/02/27" virando 1927); (2) a data em dúvida também mostra o problema que todos os candidatos têm; (3) a idade mínima é só aviso, sem desmarcar; (4) a flag só liga sozinha com `NODE_ENV` development ou test (ausente vale como produção); (5) a carteira inteira decide o formato quando uma data só existe num deles (25/03 prova dia/mês); (6) o reforço de uma dose já existente sem lembrete ganha o lembrete (só a ligação vazia `gerouLembreteId` é preenchida; a da clínica nunca muda, sai `DA_CLINICA`); (7) o fabricante e o lote vão em `Vacina.lote` e `Vacina.fabricante`, que já existiam; (8) o reaproveitamento por hash e as contagens ficam na tabela `LeituraVacina` (o mesmo arquivo na receita e na vacina não divide nada). **Fora:** desfazer a importação inteira (cada vacina sai pelo `DELETE /vacina/:id`) e a foto nos Documentos. **Risco aceito:** apagar o pet e criar outro dá uma nova leitura grátis (teto diário, cota do dono e orçamento seguram o custo). | Claude (implementador) |
| 2026-11-24 | 0.3 | Correção da auditoria (ALTO 1, bug 2, MÉDIO 3), sobre o develop local 87dd8dd5, com as decisões do orquestrador. Detalhe na seção "Correção da auditoria (v0.3)", abaixo. | Claude (implementador) |
| 2026-11-24 | 0.4 | Reauditoria do b98f56dd (2 ALTOS de custo), commit `25b42031`: o orçamento vira um livro de gasto que a exclusão não apaga, separado por pagante, com reserva atômica antes de cada chamada. Sobre o develop local 56ccec5c. Migration `20261125010000_livro_de_gasto_ia` (só adição) aplicada no dev. Detalhe na seção "Correção da reauditoria (v0.4)", abaixo. | Claude (implementador) |
| 2026-11-24 | 0.5 | Reauditoria do 25b42031: teto de gasto e de ativações por dono (ALTO), adaptador com a soma das tentativas do fallback e a reserva inteira no timeout, falha do orçamento no teto de falhas, a receita no livro. Um commit por grupo. A fatia por origem (MÉDIO 4) foi devolvida com o motivo. Detalhe na seção "Correção da reauditoria (v0.5)", abaixo. | Claude (implementador) |

### Correção da auditoria (v0.3)

**ALTO 1: a leitura grátis abria a IA a custo zero.** Antes, a falha devolvia a ativação.
- A falha da ativação que a IA leu gasta tentativa: por pet, em 24 h, até 2 (Básico, 1).
  - Com cota, a leitura segue pela cota do mês.
  - Sem cota, 429 `LEITURA_VACINA_ATIVACAO_ESGOTADA`, sem upload.
- Sub-orçamento diário só da ativação: US$ 3, a soma do `custoUsdMicros` com `ativacao = true`. Estourado, o Básico leva 503 `ORCAMENTO_ATIVACAO` e quem tem cota segue pela cota.
- A ativação é decidida junto com o retrato do orçamento, antes da trava e de novo dentro dela.
- A falha fora da ativação segue fora da cota do mês e dentro do teto diário de falhas.

**Bug 2: 5 e 6 fotos davam 413 em inglês** (o `files: 4` global do `main.ts`).
- `@RouteConfig` na rota: 7 arquivos no parser e 10 MB por arquivo.
- A 7ª foto chega ao service e sai com o 400 traduzido. É um desvio de +1 sobre o pedido, para esse erro sair traduzido; da 8ª em diante o parser corta.
- Os erros de arquivo ganham `codigo`.

**MÉDIO 3: o orçamento só era lido na admissão.** O processor confere o geral e o da ativação, sem cache, antes de cada chamada paga. Estourado: FALHOU `ORCAMENTO_ESGOTADO`, sem chamar o motor e sem contar na cota.

**Refinamentos meus:**
- A falha sem chamada paga (motor fora, orçamento) não gasta tentativa da ativação.
- O `acesso` ganha os motivos `ATIVACAO_ESGOTADA` e `ORCAMENTO` e o campo `ativacaoVoltaEm`.

### Correção da reauditoria (v0.4)

**ALTO 1: todo cadastro novo é Freemium em trial (cota 2) e ficava fora do sub-orçamento.** A falha não contava na cota, e 3 contas novas zeravam o geral.
- O orçamento passa a ser por PAGANTE e NÃO PAGANTE, não por ativação e cota.
- `LeituraVacina.pagante` é gravado no envio: `SubscriptionService.temAssinaturaPagaAtiva` (método novo; o nível não informa trial).
- O processor reserva no grupo gravado na leitura.
- NÃO PAGANTE: US$ 3 por dia que cobrem tudo dele. PAGANTE: US$ 7. A soma é o geral de US$ 10.
- Quem não paga gasta tentativa com toda falha paga do pet, na ativação e na cota do trial: 2 em 24 h, Básico 1, depois 429 `LEITURA_VACINA_TENTATIVAS_ESGOTADAS`. Quem paga segue a regra de antes.

**ALTO 2: a exclusão de conta apagava as leituras, e o orçamento era a soma delas.** O ciclo cadastrar, enviar e excluir zerava o gasto.
- Tabela `GastoIaDia` (dia civil de Brasília, `area` VACINA ou RECEITA, `grupo`, `reservadoMicros`, `gastoMicros`), sem ligação com usuário e sem nenhuma linha apagada. O orçamento lê só dela.
- Antes de cada chamada paga, o adaptador (`ExtratorAnthropicBase`, pelo gancho `orcamento` da `EntradaExtracao`) reserva o pior custo depois do `countTokens`. A reserva é atômica: `INSERT ... ON CONFLICT DO UPDATE ... WHERE reservado + gasto + pior <= teto RETURNING`. Não coube, a chamada não sai e a leitura falha com `ORCAMENTO_ESGOTADO`.
- Pior custo: entrada contada x US$ 5 por MTok, mais `max_tokens` x US$ 25, acima de todo modelo da tabela de preço.
- Na volta, a reserva vira o custo real. No timeout, no abort e na rede caída fica o custo da entrada contada (decisão 4: conta como chamada paga, na leitura e no livro). No 429 e no 5xx, a reserva volta inteira.
- Fecha também o estouro em voo: duas réplicas na última vaga não passam as duas.

**BAIXOS:**
- A volta da tentativa usa `falhas[n - teto]`; o teste que gravava 21 h passou a 23 h.
- Teto da soma dos arquivos: 25 MB.
- `ORCAMENTO_ESGOTADO` não conta no teto diário de falhas nem gasta tentativa.
- `fields: 4, fieldSize: 1024` no `@RouteConfig`.
- A cota por nível lê só o plano PADRAO (o `Plano` é único por `(nivel, variante)` desde a campanha do influenciador). Teste: dois planos de nível 3, vale o PADRAO.

**Decisões minhas:**
1. **Partição fixa (US$ 7 e US$ 3).** O "geral menos o que o não pagante pode ocupar" virou US$ 7 fixos. O pagante pegar a sobra do outro exigiria a reserva olhar duas linhas, sem ganho real: US$ 7 dão umas 140 leituras por dia.
2. **"Paga de verdade".** É a assinatura ATIVA mais recente (o mesmo critério do nível) que é mensal ou anual, não venceu, não é do sandbox e tem `valorPagoCentavos > 0`. Não pagam:
   - o trial;
   - o CUSTOM (Básico, cortesia);
   - o período grátis da loja;
   - a compra de sandbox;
   - a herança de família.

   Risco aceito: assinatura antiga sem valor gravado (de antes da spec de região) conta como não pagante até a próxima renovação trazer o valor. Fica no grupo de US$ 3, e a falha gasta tentativa. Do lado de gastar menos.
3. **Falha na consulta.** Fecha como não pagante.
4. **Códigos.** `LEITURA_VACINA_ATIVACAO_ESGOTADA` virou `LEITURA_VACINA_TENTATIVAS_ESGOTADAS`. O motivo do `acesso` virou `TENTATIVAS_ESGOTADAS`, e `ativacaoVoltaEm` virou `tentativasVoltamEm`. O 503 `ORCAMENTO_ATIVACAO` virou `ORCAMENTO_NAO_PAGANTE`, com `oferta`. Nada disso chegou ao app (só o guia) nem ao master.
5. **Soma dos arquivos: 25 MB.** A doc da Anthropic (Messages, conferida em 24/11) aceita 128 MB por pedido na API própria (32 MB na AWS e no Foundry, 20 MB no Bedrock) e 10 MB por imagem em base64. O teto segura a memória da réplica e deixa margem; 25 MB viram uns 34 MB em base64. Erro: 413 `LEITURA_VACINA_ARQUIVO_GRANDE` com `escopo: SOMA`; o de um arquivo ganhou `escopo: ARQUIVO`. A copy fala dos dois.
6. **"Tentativa gasta".** É falha com `custoUsdMicros > 0`, e não mais com `modeloServido`, para o timeout (sem resposta, com custo estimado) contar. A falha do orçamento fica de fora.
7. **Admissão (antes do upload).** O grupo precisa comportar ao menos uma chamada sem entrada (US$ 0,40); senão, 503. Quem barra de verdade é a reserva.
8. **Dev.** O teto vira US$ 2.000 por dia (abaixo do `int`), e o gasto segue no livro.
9. **Quinto campo de texto antes dos arquivos.** O `@fastify/multipart` responde 500 (`ERR_STREAM_PREMATURE_CLOSE`, o arquivo pendente é destruído); depois dos arquivos, 413. Nos dois casos nada chega ao service. O app manda 2 campos antes das fotos (guia).
10. **Logs.** O log da admissão sem orçamento é `warn` (o `acesso` repete); o do processor que deixou de chamar é `error`.

**A conta do atacante, com as regras novas.** Antes: US$ 2,88 por conta e US$ 288 por dia com 100 contas.
- Uma leitura reserva no máximo 3 chamadas x US$ 0,70 = US$ 2,10. O real no Opus 5.5 com a entrada no teto é US$ 0,56 por chamada; o típico, US$ 0,05 por leitura (bench).
- **1 conta nova** (trial):
  - até 3 leituras válidas e 6 falhas em 24 h (teto por conta);
  - até 2 falhas por pet em 24 h;
  - no típico, uns US$ 0,45 por dia;
  - no pior caso artificial (entrada no teto e saída inteira em toda chamada), chega ao teto do grupo, US$ 3.
- **10 contas:** US$ 3 por dia. **100 contas:** US$ 3 por dia, no máximo US$ 90 por mês.
- O teto é do grupo, no banco, com a reserva do pior caso antes da chamada. Não depende do número de contas, e a exclusão não o zera.
- Pro e Premium pagos têm os US$ 7 deles e nunca levam 503 por causa de quem não paga.
- O efeito colateral é que, num dia de abuso, quem não paga leva `ORCAMENTO_NAO_PAGANTE` até a meia-noite de Brasília. O funil grátis para naquele dia, e o pago segue.

**Riscos que ficam:**
- Uma réplica que cai entre a reserva e a quitação deixa a reserva até o fim do dia (gasta menos, nunca mais).
- A falha ao quitar só loga (`QUITAR_GASTO_FALHOU`), e a reserva fica.

**Follow-up (não mexido agora):** a leitura de receita tem o mesmo padrão. O orçamento dela soma `LeituraReceita`, que a exclusão de conta apaga. O livro já nasce com `area = RECEITA`; falta a receita passar o gancho `orcamento` e ler o livro.

**Provas (25b42031):** tsc limpo; `npm test` 778 suítes e 13.773 testes verdes; vacina, receita, livro e assinatura: 46 suítes e 1.156 testes; integração da vacina contra o dev 16 de 16 (as 6 regressões novas); smoke na 3108 com o motor real 28 de 28 (o livro somou o custo real, US$ 0,046, e apagar as leituras não mudou o gasto); lint:catraca sem erro novo; lint:copy e audit:endpoints ok; contrato exportado e conferido; migration aplicada no dev, e o `migrate diff` contra o dev não tem nenhuma linha desta spec.

### Correção da reauditoria (v0.5)

Sobre o 25b42031, um commit por grupo para a integração em partes:

| Grupo | Commit | O quê |
|---|---|---|
| 1 | `ef347a3a` | ALTO: teto de gasto e de ativações por dono |
| 2 | `9d7cf509` | MÉDIOs do adaptador, compartilhado com a receita |
| 3 | `b5b343fb` | BAIXO 4 e os dois testes fracos |
| 4 | `de160f0a` | A receita no livro (SEG-2026-11-24-EXCLUSAO-DE-CONTA-APAGA-GASTO-DE-IA) |
| 5 | não feito | Motivo abaixo |

**1. ALTO: uma conta paga gastava sozinha os US$ 7 do PAGANTE.**
- **Teto de gasto por dono em 24 h: US$ 1,50.**
  - Conta pelo `contaDaCotaUsuarioId`: as leituras dos pets do dono, de quem quer que envie. O convidado da família conta no dono, e apagar o pet não zera nada.
  - Soma o custo real mais as reservas das chamadas em voo.
  - A reserva é exata, por chamada, na própria leitura (`LeituraVacina.reservadoMicros`, migration `20261125020000_teto_de_gasto_do_dono`). Ela é feita sob a MESMA trava consultiva `leitura-vacina:cota:<dono>` que o envio toma.
  - Na volta, custo, tokens e reserva zerada saem numa instrução só.
  - O envio confere que ainda cabe uma chamada; se não cabe, 429 `LEITURA_VACINA_LIMITE_DIARIO` com `motivo: GASTO_DO_DONO` e o `acesso` mostra `GASTO_DO_DIA`.
  - No processor:
    - teto esgotado: FALHOU `LIMITE_DO_DIA`, com copy nos 6 locales;
    - só a reserva de outra leitura do dono em voo ocupa o teto: espera até 5 x 2 s, depois solta o claim, devolve a contagem da chamada e o cron retoma.
- **Decisão: US$ 1,50, não US$ 1,00.** Cada chamada reserva o pior caso: a saída inteira sozinha vale US$ 0,40, e uma carteira de 6 fotos reserva uns US$ 0,53. Um dia de cadastro com 5 pets e carteiras de 6 fotos custa uns US$ 0,75 de verdade, e com US$ 1,00 a 5ª já não caberia.
- **Teto de ativações por dono em 24 h: 5**, o maior número de pets de um plano.
  - Contado pelo dono; a falha paga da ativação conta.
  - Passou do teto: segue pela cota do mês, ou o Básico recebe o 403 do plano.
- **Decisão: o teto do dono vale para todos os donos, não só para quem paga.** Para quem não paga é uma segunda trava, abaixo do pote de US$ 3.

**2. MÉDIOs do adaptador.**
- **(a) Fallback.**
  - O custo da resposta é a soma de `usage.iterations`, cada tentativa pelo preço do modelo dela. O formato vem do SDK 0.131.0: entradas `message` e `fallback_message`, com `model`. A skill claude-api diz que o `usage` de cima só cobre a tentativa que produziu a mensagem.
  - `claude-opus-5` e `claude-opus-4-8` (US$ 5/25) entraram na tabela, e os fakes a zero.
  - Modelo desconhecido ou nulo vale o pior preço da tabela.
  - O pior caso é a entrada contada e o `max_tokens`, no pior preço (entrada US$ 6,25 por MTok, a escrita de cache do Opus 5; saída US$ 25), vezes 2 com o fallback. O adaptador calcula e passa ao gancho: `reservar({ tokensDeEntrada, piorMicros })` e `quitar({ custoMicros, uso })`.
  - **Decisão: o fallback de recusa saiu da carteira de vacina.** Com ele, o pior caso dobra e aperta o teto do dono. Nenhuma das 6 carteiras do bench foi recusada, e uma recusa sai como `RECUSA_DO_MODELO`. A receita segue com o fallback e reserva 2x.
- **(b) Timeout, abort e rede caída** quitam a reserva inteira, que fica no livro e na leitura.

**3. BAIXO 4.**
- `ORCAMENTO_ESGOTADO` volta a contar no teto de falhas da pessoa. Ela segue sem gastar tentativa.
- O processor confere se o grupo comporta uma chamada ANTES de baixar o staging.
- A falha que vem depois de uma chamada paga sai com o motivo da chamada paga: a nova tentativa de `SAIDA_INVALIDA`, barrada pelo orçamento ou pelo teto do dono, sai como `SAIDA_INVALIDA`.
- Os dois testes fracos:
  - o do pior preço agora prova os modelos do fallback e o pior de entrada (6,25);
  - o do 5º campo antes do arquivo espera o 500 exato do plugin. O conserto é do dev do multipart.

**4. Receita no livro.** Detalhe no Change Log 1.0 de `docs/specs/2026/q4/q4-1/leitura-receita-ia/01-leitura-e-confirmacao-tutor.md`.
- Reserva atômica do pior caso, 2x com o fallback.
- Grupos: não pagante US$ 5, pagante e parceiro US$ 15. **Decisão: a receita também separa.**
- Os códigos de erro e a cota por plano ficam como estão.

**5. MÉDIO 4 (fatia por origem): NÃO FEITO, devolvido.**
- **Por que não feito:**
  - O `TaxaService.consumir` (`BaldeDeTaxa`) soma sempre e só depois compara, e devolve uma unidade, não um peso.
  - Contar LEITURAS por origem não segura US$ 0,50 no pior caso. Uma leitura sozinha reserva até 3 x US$ 0,775 = US$ 2,33.
  - Segurar dinheiro por origem exige uma reserva condicional por chamada, como o livro e o teto do dono, presa a uma chave de origem com hash gravada na leitura (o processor não tem o IP). São duas chaves: o /64 e o agregado /48.
  - É um refactor do `TaxaService` (ou um livro novo) e passa o IP do controller até o processor.
- **Desenho proposto:**
  - `LeituraVacina.origemHash64` e `origemHash48`: HMAC com a chave do `sinais.helper`, nunca o IP cru.
  - Um `INSERT ... ON CONFLICT DO UPDATE ... WHERE contagem + pior <= teto` no `BaldeDeTaxa`, janela do dia de Brasília: US$ 0,50 por /64 e US$ 1,50 por /48.
  - IP de `ipParaSinal`; sem IP (navegador), um balde só.
- **O que já melhora sem isso:** com o teto de US$ 1,50 por dono, uma conta nova já não ocupa os US$ 3 sozinha: são precisas 2 para fechar o funil grátis do dia, e não 1.

**A conta do atacante, refeita.** O pior caso realista de uma leitura é 2 chamadas x US$ 0,56 = US$ 1,12, no Opus 5.5 com a entrada no teto e a saída inteira; o reservado, até 3 x US$ 0,775.

- Contas novas, que não pagam:

  | Contas | Gasto por dia | Efeito |
  |---|---|---|
  | 1 | no máximo US$ 1,50 (teto do dono) | antes, US$ 2,89 dos US$ 3 |
  | 10 | US$ 3 (o pote inteiro) | o pagante intacto |
  | 100 | US$ 3, no máximo US$ 90 por mês | o pagante intacto |

  Duas contas novas fecham o funil grátis do dia; antes, uma. O MÉDIO 4 fica aberto.
- Pagante abusivo:

  | Caso | Do pote PAGANTE (US$ 7) | Antes | O resto |
  |---|---|---|---|
  | Sem família | no máximo US$ 1,50 por dia (21%) | US$ 9,64 | |
  | Com 1 convidado | US$ 1,50 | US$ 12,53 | os pets do dono contam no dono; os pets próprios do convidado (não paga) vão ao pote de US$ 3, com o teto dele de US$ 1,50 |
  | Com 3 convidados | US$ 1,50 | US$ 18,32 | o pote não pagante, de US$ 3, pode fechar; o do pagante, não |

  São precisas 5 famílias pagantes abusivas, cada uma com assinatura de verdade, para esvaziar o pote de quem paga.
- Exclusão de conta: o livro não muda (vacina e receita).

**Riscos que ficam** (registrados pelo orquestrador):
- sandbox seguido de trial de produção cair em PAGANTE;
- reserva órfã até a meia-noite (no teto do dono, só enquanto a leitura fica em PROCESSANDO);
- reembolso mantendo PAGANTE;
- o 500 do 5º campo.

**Reaplicação sobre a ponta b8556fe5 (25/11).** Os 5 commits foram reaplicados (cherry-pick) sobre o develop local. Entraram ali a campanha, o SSE, os artigos, a rodada 3 dos limites, as ONGs e o multipart só nas rotas de upload (fcbb689a).
- Sem conflito de texto no schema, no catálogo de erros nem no contrato. O `openapi:exportar` não mudou o conteúdo.
- O multipart novo mudou o trabalho em três pontos:
  - a rota já tinha o `@AceitaMultipart()`; o teto dela segue no `@RouteConfig({ multipartOptions })` (`files` 7, `fileSize` 10 MB, `fields` 4, `fieldSize` 1 KB) e ganhou `parts` 11 (o global é 44);
  - o `leitura-vacina.multipart-http.spec.ts` usa o `registrarMultipart(app)` de produção e manda token válido;
  - o 5º campo de texto (antes ou depois das fotos) dá 413 `MULTIPART_ITENS_DEMAIS` (`excedido: CAMPOS`), e o campo acima de 1 KB dá 413 `MULTIPART_CAMPO_GRANDE_DEMAIS`. Antes eram o 500 do plugin e o `petId` cortado com 202.
- O ajuste da rota e do teste entrou no commit do livro de gasto (onde a rota ganhou os campos).
- A migration do teto do dono tinha o mesmo carimbo da `20261125020000_campanha_influencer_correcoes` e virou `20261125020500_teto_de_gasto_do_dono`. No dev, só o `migration_name` da linha em `_prisma_migrations` foi trocado (não reaplicada).
- O `migrate status` deu "Database schema is up to date!" (297 migrations), e o `migrate diff` contra o dev saiu vazio.
- Shas novos, na ordem: `797ceaf6` (livro, v0.4), `1642f348` (grupo 1), `2d2c6d6c` (grupo 2), `dce30608` (grupo 3), `6a25fd71` (grupo 4). Os de antes (25b42031, ef347a3a, 9d7cf509, b5b343fb, de160f0a) ficam só na história da pasta.
