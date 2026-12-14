# Spec: artigos de parceiros (o veterinário escreve no portal, a equipe revisa no CMS, o app publica)

**Status:** Implementado na pasta `C:\TRABALHO\PetJourney\wt\artigos-parceiros` (24/11/2026), sem push, aguardando a auditoria. Migrations aplicadas no dev; integração 31/31 e smoke 53/53 verdes
**Autor:** Nicolas (via Claude Sonnet 5.5, implementador)
**Criado em:** 2026-11-24
**Versão:** 0.4
**Origem:** card PJ-D8VQ5I, subtarefa PJ-KFHJQJ (API). Hoje o artigo nasce só no CMS (`Artigo` com `vetNome`, `vetCrmv`, `vetFoto`, `vetContato*`). Aqui o veterinário com selo de CRMV escreve no portal, a equipe PetJourney revisa no CMS e publica no app, com o autor e a clínica à vista.

---

## 1. Decisões do orquestrador (seguidas como estão)

1. **Quem escreve:** membro de parceiro clínica ou hospital veterinário, com o selo de CRMV verificado (o mesmo critério da receita). O autor é a pessoa verificada; a clínica aparece junto.
2. **Modelo:** reusa o `Artigo`, migration só de adição. `status` (RASCUNHO, EM_REVISAO, DEVOLVIDO, PUBLICADO, ARQUIVADO), `autorUsuarioId`, `autorParceiroId`, `motivoDevolucao`, `enviadoEm`, `revisadoPorId`, `revisadoEm`, `versao`. Os artigos de hoje nascem PUBLICADO (default) e seguem iguais no app. O app e o site só listam PUBLICADO e ativo.
3. **Portal:** criar e editar só em RASCUNHO e DEVOLVIDO, só pelo próprio autor; enviar para revisão (máximo 3 por parceiro, limite por usuário da casa); imagens pelo upload do artigo com lista fechada; prévia; PUBLICADO não se edita no portal.
4. **CMS:** fila de revisão, aprovar (gera o `slug` único e publica), devolver com motivo obrigatório e arquivar; grava quem fez e quando.
5. **Conteúdo:** texto puro, sem HTML; tetos em code points; links só `https` e fora do corpo, num campo de referências com teto; nada de telefone ou WhatsApp no corpo; o autor aceita publicar nome, CRMV, foto e clínica (aceite gravado com data).
6. **Avisos:** `ARTIGO_APROVADO` e `ARTIGO_DEVOLVIDO` para o autor, nos 6 locales (en-GB explícito); entram no handoff do app e do portal.
7. **Idioma:** o artigo é publicado no idioma em que foi escrito (`traducoes` vazio). Tradução fica para depois.

## 2. Decisões do implementador (o orquestrador mandou decidir)

| # | Decisão | Por quê |
|---|---|---|
| D8 | **"Nova versão" do publicado fica para depois.** O autor não edita PUBLICADO. Para corrigir, o CMS edita (rota antiga `PUT /artigo/:id`, que passa a incrementar `versao`) ou o autor retira do ar e escreve outro. | Voltar para revisão sem tirar a publicada do ar exige duas linhas por artigo (original e proposta) e a troca atômica de slug, imagens e `traducoes`. É o desenho mais caro e o que mais pode errar; a decisão 3 aceita deixar para depois. |
| D9 | **O DONO não vê os rascunhos da equipe.** Vê, em lista só de leitura, os artigos da clínica que já saíram do rascunho (EM_REVISAO sem corpo, PUBLICADO, ARQUIVADO) e **pode retirar do ar** (arquivar) os PUBLICADOS da clínica. | Rascunho é texto inacabado de uma pessoa que responde por ele com o próprio CRMV; o DONO não é revisor. Mas o nome da clínica vai a público, então o DONO precisa de um botão de retirada. |
| D10 | **O autor retira do ar o próprio publicado** (arquivar) e pode descartar RASCUNHO e DEVOLVIDO pela mesma rota. Nada é apagado de verdade. | O aceite de publicar nome, CRMV e foto é consentimento (LGPD): tem de poder ser retirado. Apagar a linha destruiria a trilha de uma devolução por abuso. |
| D11 | **Três permissões novas na matriz.** `artigo.ler` (ver e arquivar os próprios, sem exigir selo; DONO e VETERINARIO), `artigo.escrever` (escrever e enviar; exige CRMV e selo, como a receita; DONO e VETERINARIO), `artigo.gerir` (a lista da clínica e a retirada do ar; só o DONO). | A veterinária cujo selo venceu continua lendo e retirando o que já publicou; escrever e enviar exigem o selo vigente. O `eu` mostra `aguardandoCrmv` e `aguardandoConferencia` sem código novo no portal. |
| D12 | **Só categoria CLINICA_VETERINARIA** (clínica e hospital; o enum não tem "hospital"). O veterinário autônomo (`VETERINARIO`) fica de fora, como diz a decisão 1; abrir é uma constante (`CATEGORIAS_QUE_ESCREVEM`). O parceiro precisa estar APROVADO e ativo. O módulo Clínica **não** é exigido (artigo é editorial; o teste do módulo vence e suspende). | |
| D13 | **A autoria vem do servidor, nunca do corpo.** Nome = ficha do `Profissional`; CRMV = `CRMV-UF número` da ficha; clínica = `nomePublico` do perfil (ou o nome do parceiro). Gravados no envio (`vetNome`, `vetCrmv`, `autorClinicaNome`, `aceiteAutoriaEm`) e congelados: é o que o autor aceitou. A foto e o contato (WhatsApp, e-mail ou Instagram) são dele, nos campos próprios. | |
| D14 | **`versao` obrigatória em tudo que decide.** O PATCH, o enviar, o aprovar e o devolver mandam a `versao` lida; mudou, 409 `ARTIGO_VERSAO_MUDOU`. O enviar não incrementa (repetir o mesmo enviar devolve o estado atual, sem novo aviso). | O revisor aprova o texto que leu, e as duas abas do autor não se atropelam. |
| D15 | **Aprovar relê o selo na transação** (identidade `FOR SHARE`, relógio do banco depois da trava) e a clínica (categoria, operacional, membro ativo). Sem selo, 409 `ARTIGO_AUTOR_SEM_SELO` com `reason`. | O selo pode vencer ou ser revogado entre o envio e a aprovação. |
| D16 | **Admin não decide o próprio artigo** (403 `ARTIGO_DECISAO_PROPRIA`), como a identidade. | |
| D17 | **O rascunho é do autor, inclusive para a equipe PetJourney.** As listas e leituras antigas do admin (`GET /artigo`, `GET /artigo/:id`) não mostram RASCUNHO; a fila do CMS mostra EM_REVISAO, DEVOLVIDO, PUBLICADO e ARQUIVADO. | |
| D18 | **`idioma` do artigo** (um dos 6 locales, padrão `idiomaDosTextos` da clínica): o app pode avisar "escrito em X" e filtrar quando houver tradução. | A decisão 7 deixa o texto no idioma original; sem a coluna, ninguém sabe qual é. |

## 3. Modelo (migration só de adição)

`enum StatusArtigo { RASCUNHO EM_REVISAO DEVOLVIDO PUBLICADO ARQUIVADO }`. Colunas novas em `Artigo`:

| Coluna | Tipo | Nota |
|---|---|---|
| `status` | `StatusArtigo` default `PUBLICADO` | os artigos do CMS não mudam |
| `idioma` | text default `pt-BR` | CHECK nos 6 locales |
| `referencias` | jsonb | `[{ titulo, url }]`, no máximo 10 (CHECK) |
| `autorClinicaNome` | text | snapshot da clínica |
| `aceiteAutoriaEm` | timestamp | CHECK: EM_REVISAO ou PUBLICADO de autor exige aceite |
| `autorUsuarioId`, `autorParceiroId` | FK `Usuario`, `Parceiro`, `SET NULL` | nulos = artigo do CMS |
| `versao` | int default 1 | CHECK >= 1 |
| `enviadoEm`, `revisadoEm`, `arquivadoEm` | timestamp | |
| `motivoDevolucao` | text | CHECK 10 a 1000 code points |
| `revisadoPorId`, `arquivadoPorId` | FK `Usuario`, `SET NULL` | quem decidiu |
| `motivoArquivamento` | text | CHECK 5 a 500 |

CHECK `status = 'PUBLICADO' OR ativo = false`: nenhum caminho (nem o `PUT` antigo) põe no ar o que não passou pela revisão. Índices: `(status, enviadoEm)`, `(autorUsuarioId, status)`, `(autorParceiroId, status)`. `TipoNotificacao` ganha `ARTIGO_APROVADO` e `ARTIGO_DEVOLVIDO` numa migration própria (ADD VALUE não roda na mesma transação que o uso).

## 4. Máquina de estados

| De | Ação | Quem | Para |
|---|---|---|---|
| (nada) | criar | autor (`artigo.escrever`) | RASCUNHO |
| RASCUNHO, DEVOLVIDO | editar, imagens, foto | autor (`artigo.escrever`) | o mesmo (versao + 1) |
| RASCUNHO, DEVOLVIDO | enviar (aceite, completo, selo, limite de 3 por parceiro) | autor | EM_REVISAO |
| EM_REVISAO | retirar da revisão | autor (`artigo.ler`) | RASCUNHO (versao + 1) |
| EM_REVISAO | aprovar (`versao`) | SystemAdmin | PUBLICADO, `ativo`, slug, `revisadoPorId/Em` |
| EM_REVISAO | devolver (`versao`, motivo) | SystemAdmin | DEVOLVIDO, `revisadoPorId/Em` |
| RASCUNHO, DEVOLVIDO, PUBLICADO | arquivar | autor (`artigo.ler`) | ARQUIVADO, `ativo = false` |
| PUBLICADO | arquivar | DONO da clínica (`artigo.gerir`) | ARQUIVADO |
| EM_REVISAO, DEVOLVIDO, PUBLICADO | arquivar (motivo) | SystemAdmin | ARQUIVADO |
| ARQUIVADO | nada | | (fim) |

Qualquer outra combinação: 409 `ARTIGO_TRANSICAO_INVALIDA` (com o `status` atual) ou, na edição, 409 `ARTIGO_NAO_EDITAVEL`.

## 5. Rotas (resumo; o contrato fica no OpenAPI)

Portal, `parceiro/portal/artigos` (`?parceiroId=` quando há mais de um):
`GET autor`, `GET` (os meus), `GET da-clinica` (DONO), `POST` (criar), `GET :id`, `GET :id/previa`, `PATCH :id`, `POST :id/enviar`, `POST :id/retirar`, `POST :id/arquivar`, `POST da-clinica/:id/arquivar` (DONO), `PUT :id/banner`, `POST :id/galeria`, `DELETE :id/imagens/:imagemId`, `PUT :id/foto-autor`, `DELETE :id/foto-autor`.
CMS, `admin/artigos-de-parceiros`: `GET` (fila), `GET :id`, `POST :id/aprovar`, `POST :id/devolver`, `POST :id/arquivar`.
Públicas e antigas: `GET /artigo`, `GET /artigo/:idOuSlug`, `GET /tutor/home` (artigos), `GET /artigo/vet-autores` (admin): só PUBLICADO e ativo (o admin vê tudo menos RASCUNHO). `?status=` novo na listagem, só admin.

## 6. Conteúdo

- Tetos em code points: título 3 a 120, subtítulo 3 a 200, introdução até 2000 (mínimo 50 no envio), conteúdo até 20000 (mínimo 300), conclusão até 2000 (mínimo 30), 10 referências (rótulo 3 a 120, URL até 300), contato até 120. Normalização do `texto-livre.util` (invisíveis, bidi, CRLF, Zalgo) antes de contar.
- Texto puro: recusa `<` seguido de letra, `/`, `!` ou `?` (o app troca para o renderizador de HTML quando acha uma tag). Parágrafos separados por linha em branco (os dois fronts dividem por quebra de linha).
- Corpo (título, subtítulo, introdução, conteúdo, conclusão e rótulo de referência) recusa: endereço de site (`https://`, `www.`, domínio com extensão conhecida), e-mail, `@perfil`, telefone (padrões BR com DDD ou `+55`, 0800, sequência de 10 a 13 dígitos) e canal (WhatsApp, WPP, Zap, Telegram, Instagram, Facebook, TikTok, LinkedIn, Discord). Erro `ARTIGO_CONTEUDO_PROIBIDO` com `campo` e `reason`.
- Referências: `https`, sem credencial, sem porta, sem IP, sem `localhost`/`.local`/`.internal`, sem encurtador, sem domínio internacionalizado (`xn--`), sem rede social ou canal de contato, sem repetir. Erro `ARTIGO_LINK_INVALIDO` com `posicao` e `reason`.
- Contato do autor (campo próprio, é o único lugar): WhatsApp (10 a 13 dígitos), e-mail ou Instagram (`@usuario`).

## 7. Exceções

### 7.1 Do ponto de vista de quem usa e opera (10)

| # | Cenário concreto | O que deve acontecer | Como testar |
|---|---|---|---|
| E1 | A veterinária envia com o selo em dia; antes de o revisor aprovar, o selo vence ou o admin revoga a identidade. | O aprovar relê o selo dentro da transação (relógio do banco, identidade `FOR SHARE`) e recusa com 409 `ARTIGO_AUTOR_SEM_SELO` (`reason` SEM_SELO, VENCIDO, SEM_IDENTIDADE). O artigo fica EM_REVISAO; o revisor devolve ou arquiva. | unitário (motivos) e integração (revogação real) |
| E2 | A autora sai da clínica (membership removida, ficha desativada, conta encerrada) com artigo em rascunho, em revisão ou publicado. | Perde o portal (guard). EM_REVISAO não aprova (409 `ARTIGO_AUTOR_SEM_SELO`, `reason` FORA_DA_EQUIPE). PUBLICADO fica (o aceite foi dado) e o DONO ou o CMS retiram do ar. | integração |
| E3 | Toque duplo em "Enviar para revisão" ou duas abas. | O enviar é idempotente por `versao`: a repetição devolve 200 com o estado atual, sem segundo aviso e sem mexer no limite; `versao` velha, 409 `ARTIGO_VERSAO_MUDOU`. | unitário e integração |
| E4 | A clínica tem 2 em revisão e duas veterinárias enviam ao mesmo tempo. | Trava consultiva do parceiro e contagem depois: um entra, o outro recebe 409 `ARTIGO_LIMITE_EM_REVISAO`. | integração em paralelo |
| E5 | Dois revisores aprovam o mesmo artigo juntos; ou dois artigos com o mesmo título são aprovados juntos. | `FOR UPDATE` e status na transação: um 200, o outro 409 `ARTIGO_TRANSICAO_INVALIDA`. Títulos iguais: o `slug` único sai com `-2` (a violação `P2002` refaz a transação com o próximo livre). | integração em paralelo |
| E6 | A autora retira da revisão, edita e reenvia enquanto o revisor está com a versão antiga aberta. | Retirar e editar incrementam `versao`; o aprovar e o devolver exigem a versão lida: 409 `ARTIGO_VERSAO_MUDOU`, nada é publicado às cegas. | unitário e integração |
| E7 | O texto vem com HTML, `<script>`, link no corpo, telefone, WhatsApp, e-mail ou `@perfil`. | 400 `ARTIGO_CONTEUDO_PROIBIDO` (`campo`, `reason`), no salvar e de novo no enviar (a regra pode mudar depois do rascunho). | unitário (tabela) |
| E8 | Texto com caractere invisível, bidi, Zalgo, CRLF, só espaços, emoji com seletor de variação. | Normaliza antes de contar (code points, como o `CHECK`); campo que fica vazio vira `null` e o envio diz `ARTIGO_INCOMPLETO` com `faltando`. | unitário |
| E9 | Imagem que não é imagem (HTML renomeado, SVG, PDF poliglota), gigante, HEIC, a 6ª em paralelo, de artigo alheio, ou o envio ao storage dá certo e o banco falha. | Lista fechada JPEG, PNG e WebP lida do conteúdo; 5 MB; o sharp regrava (teto de 50 MP); 1 banner e 4 de galeria sob `FOR UPDATE` do artigo; o objeto órfão é removido; artigo alheio, 403. | unitário e integração (limite em paralelo) |
| E10 | A categoria é desativada entre o rascunho e o envio, ou o CMS antigo tenta `ativo = true` num artigo que está em revisão. | Envio e aprovação conferem a categoria (400 `ARTIGO_CATEGORIA_INVALIDA`); o `PUT` antigo recusa `ativo = true` fora de PUBLICADO (409 `ARTIGO_PUBLICAR_PELA_REVISAO`) e o `CHECK` do banco é a última barreira. | unitário e integração |
| E11 | O admin lista com `?ativo=true` e o público pede a mesma página (mesma chave de cache); o publicado é retirado e outra réplica ainda serve. | A chave do cache leva o status e se é admin; o público lê só colunas listadas (nunca `a.*`). A retirada vale na hora na réplica que a recebeu e em até 5 minutos nas outras (cache em memória, TTL do detalhe). | unitário |
| E12 | O DONO tenta ler o rascunho de uma veterinária da equipe; a administradora PetJourney é também autora. | DONO: o mesmo 403 de qualquer alheio (lê só a lista resumida da clínica). Admin autor: 403 `ARTIGO_DECISAO_PROPRIA`. | unitário e integração |
| E13 | A notificação falha ou o push fica adiado para a manhã e o artigo foi arquivado no meio. | O aviso é best-effort (nunca desfaz a decisão). Uma conferência antes do push só deixa sair se o artigo ainda está no status que o aviso anuncia. | unitário |

### 7.2 Do ponto de vista de quem abusa (9)

| # | Ataque | Tratamento | Teste |
|---|---|---|---|
| A1 | **Spam:** 500 rascunhos, enviar e retirar em laço para entupir a fila. | Teto de 10 abertos por autor (RASCUNHO e DEVOLVIDO, sob trava consultiva), 3 em revisão por clínica, 10 envios por dia por usuário, 240 escritas e 40 imagens por hora por usuário (balde no banco, antes de qualquer trabalho). Erros `ARTIGO_LIMITE_*` e `ARTIGO_TAXA_EXCEDIDA`. | unitário e integração |
| A2 | **Link malicioso:** encurtador, `javascript:`, `data:`, `http:`, IP, `localhost`, `user:senha@`, porta, domínio com homógrafo, Markdown `[x](url)`, link no corpo. | `ARTIGO_LINK_INVALIDO` e `ARTIGO_CONTEUDO_PROIBIDO`; o link só existe em `referencias`, e o app abre com aviso de saída. | unitário (tabela) |
| A3 | **Artigo de outra clínica ou de colega:** ler, editar, enviar, arquivar ou subir imagem por id alheio; `?parceiroId` de clínica onde não é membro; id inexistente; `autorUsuarioId`, `status` ou `parceiroId` no corpo. | `OwnershipService.assertArtigoDoAutor` (autor e clínica do contexto): o MESMO 403 `OWNERSHIP_FORBIDDEN` para alheio e inexistente; o `ValidationPipe` (`forbidNonWhitelisted`) barra campo fora do DTO. | unitário, integração, `qa/cenarios` |
| A4 | **Editar depois de aprovado (troca de conteúdo):** PATCH, imagem ou foto em EM_REVISAO ou PUBLICADO. | 409 `ARTIGO_NAO_EDITAVEL`. Para mudar, retira da revisão (volta a RASCUNHO) e reenvia; o publicado só se retira do ar. | unitário e integração |
| A5 | **Propaganda disfarçada:** "agende já", preço, promoção, nome da clínica a cada parágrafo, contato no texto. | Contato e link no corpo são recusados (objetivo). O resto é decisão editorial: o detalhe do CMS traz `sinais` (vezes que o nome da clínica aparece, chamadas para ação, valores em reais, sem referências) e o revisor devolve com motivo ou arquiva. Sem bloqueio automático por palavra (falso positivo em "agende o retorno"). | unitário |
| A6 | **Falsa autoria:** mandar `vetNome` ou `vetCrmv` de outra pessoa; usar CRMV declarado sem selo; membro de dois parceiros com selo só em um. | Nome, CRMV e clínica saem da ficha do servidor; o guard confere a ficha do parceiro do contexto (`CRMV_OBRIGATORIO` ou `CRMV_NAO_CONFERIDO`); o envio exige o aceite e grava a data. | unitário e integração |
| A7 | **Forjar o "publicado":** mandar `status`, `ativo` ou `slug` no corpo; religar pelo `PUT` antigo do CMS; `UPDATE` direto. | O DTO recusa o campo (`forbidNonWhitelisted`); o `PUT` antigo dá 409 `ARTIGO_PUBLICAR_PELA_REVISAO` para o que não está PUBLICADO; o `CHECK` do banco (`status = PUBLICADO OR ativo = false`) é a última barreira; a conta comum e o autor levam 403 nas rotas do CMS. | unitário, integração (CHECKs) e `qa/cenarios` |
| A8 | **Enumerar e ver o que está fora do ar:** `?ativo=false`, `?status=RASCUNHO`, id ou slug de rascunho; id inexistente contra id alheio. | `?ativo=` e `?status=` dão 403 a quem não é admin (o admin é lido do banco, não do token); a leitura por id só acha PUBLICADO e ativo (404); no portal, alheio e inexistente dão o MESMO 403. | unitário, integração e `qa/cenarios` |
| A9 | **Phishing pelo aviso:** título do artigo como "sua conta foi bloqueada, entre em ..." para sair num push com o nosso remetente. | O aviso é copy fixa, sem o título e sem o motivo; só o autor o recebe. | unitário (catálogo) |

## 8. Critérios de aceite

- [x] AC1 Só quem tem `artigo.escrever` com selo vigente cria e envia; sem selo, 403 `CRMV_NAO_CONFERIDO` com `reason`.
- [x] AC2 Parceiro que não é CLINICA_VETERINARIA ou não está APROVADO: 403 `ARTIGO_APENAS_CLINICA` ou 409 `PARCEIRO_NAO_OPERACIONAL`.
- [x] AC3 Toda rota com id: o mesmo 403 para alheio e inexistente (incluindo outro membro da mesma clínica).
- [x] AC4 Edição só em RASCUNHO e DEVOLVIDO, com `versao`; 409 nos outros casos.
- [x] AC5 Enviar: aceite, campos completos, categoria ativa, banner, selo relido, no máximo 3 em revisão por clínica (paralelo seguro), idempotente.
- [x] AC6 Aprovar publica com `slug` único (corrida segura), `ativo`, quem e quando; devolver exige motivo; arquivar grava quem e quando.
- [x] AC7 Nenhuma rota pública mostra RASCUNHO, EM_REVISAO, DEVOLVIDO ou ARQUIVADO nem coluna interna (`autorUsuarioId`, `motivoDevolucao`, `versao`...).
- [x] AC8 Conteúdo: sem HTML, sem contato no corpo, links só em `referencias` e válidos.
- [x] AC9 Imagens: lista fechada pelo conteúdo, tetos, órfão removido.
- [x] AC10 `ARTIGO_APROVADO` e `ARTIGO_DEVOLVIDO` chegam só ao autor, sem título nem motivo no aviso.
- [x] AC11 Copy nos 6 locales, sem travessão e sem "tutor"; `lint:copy`, `tsc`, testes e integração verdes.

## 9. Travas e custo (checklist do portal)

- **Ordem das travas:** trava consultiva do parceiro (`artigo-revisao:<parceiro>`) e, dentro, o `FOR UPDATE` do artigo (só o enviar). O criar usa só a trava consultiva do autor (`artigo-rascunhos:<usuario>`; a linha-mãe, o `Usuario`, é atualizada pelo login a toda hora, por isso a trava consultiva). Editar, imagens, retirar, aprovar, devolver e arquivar travam só o artigo (o aprovar lê a identidade `FOR SHARE` depois). Nenhum caminho pega a trava do parceiro depois da do artigo: sem ciclo. Nunca `COUNT ... FOR UPDATE`: trava e conta depois.
- **Relógio depois da trava:** o selo, o `enviadoEm`, o `aceiteAutoriaEm` e o `revisadoEm` usam o `clock_timestamp()` do banco lido depois do `FOR UPDATE`.
- **Limite antes de qualquer trabalho:** `TaxaService.consumir` é a primeira linha de toda escrita do autor (teste unitário nas 11).
- **Slug fora da transação:** a consulta do próximo slug livre usa outra conexão do pool; dentro da transação seria uma conexão esperando outra (a lição do `emitirUmaVez`).
- **Custo medido:** as detecções do texto, no pior caso de 20 mil code points (12 formas hostis: 20 mil "a", "a." repetido, "1 " repetido, "@" repetido, `x`*19990 + `.com` ...), levam de 0,3 a 2,8 ms cada, lineares (todo regex começa num lookbehind de início de token). Listas: `limit` máximo 50; a fila do CMS lê só colunas de lista (sem corpo).

## 10. Arquivos

| Arquivo | O quê |
|---|---|
| `prisma/schema.prisma`, `migrations/20261124170000_artigos_de_parceiros_enum`, `migrations/20261124170100_artigos_de_parceiros` | enum, 15 colunas, 3 índices, 4 FKs com `SET NULL`, 7 CHECKs, 2 valores de `TipoNotificacao` (aditivas) |
| `src/artigo-parceiro/` | `artigo-parceiro.controller.ts`, `artigo-revisao.controller.ts`, `artigo-parceiro.service.ts`, `artigo-revisao.service.ts`, `conferencia-do-aviso-de-artigo.ts`, `erros.ts`, `erro.ts`, `mapeadores.ts`, `dto/`, `regras/` (`conteudo`, `links`, `sinais`, `autoria`, `limites`) e os specs |
| `src/artigo/` | `artigo.service.ts` (colunas e filtros públicos, `status`, cache, `PUT` antigo, conflito de slug com o adaptador `pg`), `artigo-publico.ts` (colunas públicas e internas), `artigo.controller.ts`, `dto/query-artigo.dto.ts` |
| `src/auth/guards/admin-somente-para-filtro-ativo.guard.ts` | `?status=` só admin |
| `src/auth/services/ownership.service.ts` | `assertArtigoDoAutor`, `assertArtigoDoParceiro` |
| `src/parceiro-portal/permissoes/` | 3 permissões, `EXIGE_CRMV` e `EXIGE_SELO`, `PERMISSOES_COM_SELO_FORA_DE_ATO`, specs |
| `src/identidade/regras/regras.spec.ts`, `src/identidade/selo-consumidores.spec.ts` | o selo passou a barrar 5 permissões (os 4 atos e o artigo) |
| `src/notificacao/**`, `scripts/smoke-push-device.ts` | os 2 tipos: catálogo (6 locales), rota, canal, categoria, e-mail desligado |
| `src/common/errors/`, `src/app.module.ts` | 19 códigos novos; módulo no fim da lista (o contrato não reordena) |
| `qa/cenarios/artigos-de-parceiros.json`, `scripts/smoke-artigos-parceiros.ts`, `contrato/openapi.json` | 57 cenários (20 HTTP), smoke de 53 passos, contrato com 18 rotas novas |

## 11. Change Log e verificação

- 2026-11-24 (spec): escrita antes do código, com as exceções das seções 7.1 e 7.2.
- 2026-11-24 (implementação, Sonnet 5.5): tudo da seção 2 e 5 a 8. Decisões tomadas no caminho:
  - **O `?parceiroId=` entra nos DTOs de query do portal** (`PaginaDoPortalDto`). Achado do smoke: sem ele o `forbidNonWhitelisted` recusava com 400 a lista de quem escolhe o parceiro; os unitários não pegavam porque validavam o DTO sem a query do guard. Teste novo no spec do DTO.
  - **`isSlugConflict` olha a mensagem e o `meta` inteiro, não só `meta.target`.** Achado da integração (duas aprovações de títulos iguais): com o adaptador `pg` do Prisma 7 o `target` não vem, então o conflito do slug nunca era reconhecido (o `create` do CMS tinha o mesmo defeito latente: a corrida virava 500 em vez de refazer). Teste novo.
  - **`EXIGE_SELO` ganhou `artigo.escrever`** e a lista de "permissões com selo fora de ato" (`PERMISSOES_COM_SELO_FORA_DE_ATO`): o spec do `eu` exigia que toda permissão com selo fosse de um ato legal. Dois specs da identidade foram atualizados (4 para 5).
  - **Admin não vê rascunho** (D17), também no `GET /artigo/:id` e no `vet-autores` (que só lê PUBLICADO).
  - **O módulo novo fica no fim do `imports`** do `AppModule`: no meio, ele reordenava os `paths` do contrato (diff de 22 mil linhas); no fim, o diff é só o que é novo.
  - **Sem e-mail** para `ARTIGO_APROVADO` e `ARTIGO_DEVOLVIDO` (o portal tem o sino por parceiro); sem aviso quando o CMS arquiva.
  - **Sem feature flag:** a rota nova só é chamada pelo front que a usa, e nada vai ao público sem a aprovação do CMS.
- Verificação: `tsc` limpo; `npm test` 781 suítes, 13.972 testes, 0 falha (2 todo antigos); integração dos artigos 31/31 (`--runInBand`, `DB_POOL_MAX=5`) e a do profissional 8/8; smoke 53/53 na 3111 com a conta portal-demo (selo em dia, nada preparado nem desfeito) e um admin temporário; `lint:copy`, `audit:endpoints` e `openapi:conferir` verdes; `prettier --check` limpo nos arquivos tocados; `lint:catraca` sem erro novo.
- Migration aplicada no dev (`aytykedscyvbynxegkwn`): as duas, sob a trava de integração. O `migrate diff` do dev contra o schema só mostra objetos de outras specs (`CampanhaInfluencer`, `TicketDoTempoReal`, `Plano.variante`, `ProdutoGateway.loja`): nada do `Artigo`.
- Não exercitado: o push num aparelho real (sem device na conta do smoke; `npm run script:smoke-push -- --tipo=ARTIGO_APROVADO` confere).
- Ficou de fora: "nova versão" do publicado (D8); tradução; e-mail e aviso de arquivamento pelo CMS; contador de pendência do autor e do CMS no menu; o endurecimento da rota antiga `POST/PUT /artigo` (continua com `validarUploadSeguro`, a lista aberta; só admin).
- 2026-11-28 (rodada de fechamento dos achados da auditoria de 24/11, card PJ-KFHJQJ, e o destaque do card PJ-ZM3M8D; Opus 5.5, pasta `wt/artigos-pendencias`, sem push). O Nicolas pediu "zero pendências": os 6 MÉDIOS, os BAIXOS e o cache.
  - **SEG-2026-11-24-ARTIGO-DONO-VE-DESCARTADO (MÉDIO).** O recorte do DONO (`ondeOVisivelAoDono`, `regras/limites.ts`) é EM_REVISAO, PUBLICADO e o ARQUIVADO **que esteve no ar** (tem `slug`, que só a aprovação dá). O rascunho que a colega descartou também é ARQUIVADO e saiu da lista. O `assertArtigoDoParceiro` do `OwnershipService` usa o mesmo recorte: rascunho, devolvido e rascunho descartado dão o MESMO 403 do alheio; no que o DONO vê e não está publicado, segue o 409 com o `status` (decisão: o 403 em tudo confundiria o DONO que clica "tirar do ar" num artigo que a autora acabou de arquivar, e o status de algo que já está na lista dele não vaza nada). Se a autora retira da revisão no meio, o 409 confere o recorte de novo e vira 403.
  - **SEG-2026-11-24-ARTIGO-PUT-DELETE-ANTIGO-SEM-REVISAO (MÉDIO).** `PUT /artigo/:id` em artigo de parceiro (tem `autorUsuarioId`, `autorParceiroId` ou `aceiteAutoriaEm`; o último cobre o autor que encerrou a conta) só muda `ativo`, `categoriaArtigoId` e `destaque`; o resto dá 409 `ARTIGO_DE_PARCEIRO_EDICAO_BLOQUEADA` com `campos` e `permitidos`. **Decisão:** o que chega igual ao gravado não conta, porque o CMS de hoje (`create/page.tsx`, origin/develop de 28/11) manda o formulário inteiro a cada salvar; vazio e nulo são iguais. Arquivo (banner, galeria, foto) é recusado **antes** de subir (`conferirAntesDosArquivosDoPut` no controller), sem órfão no storage. `DELETE` dá 409 `ARTIGO_DE_PARCEIRO_NAO_SE_APAGA`. O artigo do CMS segue igual. O CMS trata todo 409 do salvar como "slug em uso": está no handoff (seção 9.2).
  - **SEG-2026-11-24-ARTIGO-REVOGACAO-SEGUE-NO-AR (MÉDIO).** `IdentidadeAdminService.revogar` arquiva, na MESMA transação, os PUBLICADOS do autor em todas as clínicas; `ParceiroService.excluir` arquiva PUBLICADO, EM_REVISAO e DEVOLVIDO da clínica (o RASCUNHO é do autor e não aparece em lugar nenhum). Motivo fixo, `arquivadoPorId` do admin, e o cache dos artigos cai na réplica. **Decisão:** na revogação o EM_REVISAO fica (o aprovar relê o selo e recusa; se a pessoa fizer uma verificação nova, o texto pode seguir). Ordem de travas: revogação, a linha da `VerificacaoIdentidade` e depois as do `Artigo`; exclusão, o `Parceiro` e depois o `Artigo`; o aprovar do artigo trava o `Artigo` e lê a identidade `FOR SHARE`, sem ciclo (o `UPDATE` da revogação só trava linha PUBLICADA, e a que o aprovar segura está EM_REVISAO).
  - **SEG-2026-11-24-ARTIGO-CONTA-ENCERRADA-SEGUE-PUBLICO (MÉDIO, LGPD, decisão do gerente).** A auto-exclusão, a exclusão agendada pelo admin e o expurgo dos 5 anos (`inactivation.service.ts`) arquivam o que não está arquivado (quem arquivou: a pessoa na auto-exclusão, ninguém nas outras) e tiram `vetFoto`, `vetContatoTipo` e `vetContatoValor` de **todos** os artigos dela, na transação da anonimização. O expurgo também tira `vetNome` e `vetCrmv`, antes do `usuario.delete`. A foto sai do bucket depois do commit se nenhum artigo apontar mais para ela, e só o que o portal subiu (`uploads/artigos/parceiros/`). A migration arquiva e limpa os artigos de quem encerrou a conta antes da regra (no dev, nenhuma linha). Ex-membro da equipe pede pelo CMS (o admin arquiva): no handoff. Módulo novo: `src/artigo-parceiro/retirada-em-massa.ts` (as três retiradas e a limpeza da foto).
  - **SEG-2026-11-24-ARTIGO-FILTRO-CONTATO-CONTORNAVEL (MÉDIO).** A busca é numa cópia NFKC sem invisíveis e com dígito árabe em ASCII (`regras/deteccao.ts`); telefone também é a sequência de 10 a 13 dígitos com separadores quaisquer (espaço, ponto, hífen, parênteses, sublinhado, asterisco...) **quando tem a forma do Brasil** (DDD em uso e assinante válido, com ou sem 55 ou o 0 da operadora) ou começa com `+`; domínio é qualquer extensão de país ou genérica conhecida; link em Markdown é link; o canal é procurado sem acento. **Decisão contra o falso positivo:** sem a forma do Brasil, "Doses: 1000 2000 3000 UI" seria telefone; a extensão de país que também é palavra curta (`de`, `no`, `se`, `in`, `it`, `je`...) com uma etiqueta só ("remedio.de 8 em 8 horas") e a unidade que é país (`mg.kg`, `mg.ml`) não barram; com subdomínio ou caminho, barram. O que só parece contato vai ao revisor em `sinais.possivelContato` (até 10, motivo e trecho). Medido nos corpos reais do dev (13 artigos do CMS, 664 parágrafos nos 6 idiomas, sem o HTML): zero achado no filtro antigo e no novo, zero sinal.
  - **SEG-2026-11-24-CACHE-LISTA-ARTIGOS-SEM-TETO (MÉDIO) e SEG-2026-11-25-CACHE-SERVICE-SEM-TETO (BAIXO).** `CacheService` com LRU sobre o `Map`: 2000 chaves, 64 MB de peso estimado (quem guarda página grande informa o peso; a lista e o detalhe do artigo passam `pesoEmJson`), 8 MB por entrada, e a gravação poda todas as vencidas a cada 30 s. A lista pública sai com no máximo 20 por página e o admin com 100 (acima, o teto e o `meta.limit` diz qual valeu: nenhum 400; site e app pedem 3, 4, 6 e 9 em origin/develop e no master do app; o CMS pede 10, e 50 no caminho de reserva do autofill, com login de admin). Só as 20 primeiras páginas e a categoria com cara de id entram no cache. **Medido** (`scripts/medir-cache.ts`, o robô variando `limit`, 2 locales, raw e i18n, páginas de 60 artigos no teto): antes, 240 chaves = 319 MB de heap e 800 chaves = 1,78 GB; depois, as mesmas 800 = 30 MB (12 páginas pesadas no cache). 200 mil chaves de pendências: antes 200 mil no mapa e `invalidatePrefix` de 28 ms; depois 1996 chaves e 0,4 ms. Pesar uma página de 50 artigos no teto (4,3 MB) custa 3 a 5 ms, só no miss.
  - **SEG-2026-11-24-ARTIGO-BAIXOS.** (a) `BARRAS_DE_ENDERECO` virou `(?<![\p{L}\p{N}])(?:https?|ftp)\s*(?::\s*)?\/\/` (os dois `\s*` seguidos eram o quadrático); o pior caso de 20 mil espaços está no teste. (b) O teto de 10 abertos conta rascunho, devolvido **e em revisão** (`ABERTOS_DO_AUTOR`): enviar, retirar e devolver só trocam a etapa dentro dos 10, e o único caminho que acrescenta (o criar) confere sob a trava do autor. Decisão: não barrar o devolver do revisor por causa do teto do autor. (c) `slugEmUso` também confere o id de outro artigo. (d) Trocar ou tirar a foto do autor apaga a antiga sem outro uso, depois do commit. (e) E-mail do autor com charset conservador (ASCII, `._%+-`, etiquetas de domínio, extensão de letras). (f) O texto do aceite vem da API (`GET /parceiro/portal/artigos/:id/aceite`, `regras/aceite.ts`, 6 idiomas, en-GB explícito) e cita nome, CRMV, clínica, a foto e o contato com o valor; o envio grava `aceiteAutoriaVersao` (`VERSAO_DO_ACEITE = 2026-11-28`) e recusa a versão velha (409 `ARTIGO_ACEITE_DESATUALIZADO`); o portal antigo, sem o campo, segue enviando.
  - **Destaque (card PJ-ZM3M8D, decisão do gerente).** Nenhum front usa nome para isso (git grep de `destaque` e `featured` em origin/develop do CMS e do site: só UI), então `destaque`. Coluna `Artigo.destaque` (boolean, default false), marcada só pelo admin no `POST` e no `PUT` do CMS (no artigo de parceiro, entre o que o `PUT` ainda aceita); `GET /artigo?destaque=true|false` filtra a lista paginada pública, entra na chave do cache e a resposta pública leva a coluna. Sem teto de destaques.
  - **Migration** `20261128150000_artigos_cache_aprovar_pendencias`: `Artigo.aceiteAutoriaVersao`, `Artigo.destaque`, `Parceiro.exigenciasAlteradasEm` (a do aprovar, na spec das ONGs) e o UPDATE de LGPD acima. `SET LOCAL lock_timeout = '5s'`; aditiva, sem `DROP`.
  - **Erros novos** (`LocalizedException`, 6 locales, en-GB explícito, no enum do contrato): `ARTIGO_DE_PARCEIRO_EDICAO_BLOQUEADA`, `ARTIGO_DE_PARCEIRO_NAO_SE_APAGA`, `ARTIGO_ACEITE_DESATUALIZADO` (e os dois do aprovar, na spec das ONGs). Copy nova do `ARTIGO_LIMITE_DE_RASCUNHOS`.
  - **Testes novos:** `cache.service.spec`, `artigo-de-parceiro-no-cms.spec`, `retirada-em-massa.spec`, `regras/aceite.spec`, os contornos e o pior caso em `conteudo.spec`, `possiveisContatos` em `sinais-e-autoria.spec`, e casos novos em `artigo.service.spec`, `artigo-parceiro.service.spec`, `ownership.artigo.spec`, `identidade-admin.service.spec`, `parceiro.service.spec`, `inactivation.*.spec` e nos DTOs. Integração: 5 casos novos em `artigo-parceiro.integration.spec` e `retirada-em-massa.integration.spec` (novo: a revogação, a exclusão do parceiro e a da conta pelos serviços de verdade, com o cache aquecido antes, e o aprovar amarrado). Cenários em `qa/cenarios/artigos-de-parceiros.json` (18 novos, o `ART-CONTEUDO-PROIBIDO` ampliado). Smoke `scripts/smoke-artigos-pendencias.ts`.
  - **Handoff:** seção 9 de `docs/frontend/novembro-2026/artigos-de-parceiros.md` (portal, CMS, site e app; erros; roteiro com "Esperado:" e "Não é bug").
  - **Gates (28/11, na pasta):** `tsc` limpo; `npm test` 855 suítes e 15.460 testes (2 todo), zero falha; `lint:catraca` sem erro novo (2647 na base); `lint:copy`, `audit:endpoints`, `openapi:exportar` e `openapi:conferir` em dia (o contrato só com esta rodada: 1 rota, 5 códigos, campos opcionais); prettier nos alterados. Integração contra o dev, com a trava e `--runInBand`, `DB_POOL_MAX=5`: `artigo-parceiro.integration` 36/36, `retirada-em-massa.integration` 6/6, `identidade.integration` 22/22, `parceiro-equipe.integration` 15/15. `parceiro-cadastro-funil.integration` 0/9 por um erro de injeção do `QrModule` (o `ModuloGuard` da carteirinha, de e326de21) que **já falha no HEAD 13b2c5bf** sem esta rodada (conferido com `git stash`): fora daqui. Migration aplicada no dev sob a trava; o `migrate diff --from-config-datasource` só mostra `PacienteDoParceiro.sincronizarFichaEm`, da pasta ficha-pendencias: nada do `Artigo` nem do `Parceiro`. Smoke `scripts/smoke-artigos-pendencias.ts` na 3120 contra o dev: 30/30 (casos 1, 2, 4 e 8, o aceite, o destaque e o teto do `limit`), zero resíduo (artigos, parceiros, contas e os 2 objetos do storage).
- 2026-11-28 (rodada de correção da auditoria do 3e2b6155; Opus 5.5, mesma pasta, commit novo sem reescrever o anterior). A auditoria liberou o 3e2b6155 e o orquestrador pediu "zero pendências" no que é da API:
  - **ART-VET-AUTORES-SEM-PARCEIRO (MÉDIO, anterior ao commit).** `GET /artigo/vet-autores` (autofill de autoria do CMS) filtrava só `vetNome IS NOT NULL AND status = 'PUBLICADO'`. Por isso oferecia o artigo de parceiro, e o admin copiava nome, CRMV, foto e o WhatsApp pessoal da veterinária para um artigo do CMS sem `autorUsuarioId`, que a retirada não alcançava. Agora o filtro também exige `autorUsuarioId`, `autorParceiroId` e `aceiteAutoriaEm` nulos (`artigo.service.ts`).
  - **ART-CONTA-ENCERRADA-LIMPA-COPIA-NO-CMS (mesmo achado).** Na exclusão da conta (auto, agendada e expurgo) e na revogação da identidade, `copiasNoCmsDaPessoa` (`retirada-em-massa.ts`) acha os artigos do CMS com a autoria da pessoa, e `limparCopiasNoCms` tira a foto, o contato, o nome e o CRMV, **sem arquivar** (o artigo é da casa).
    - As chaves vêm dos artigos da pessoa e das fichas de `Profissional` com CRMV dela.
    - O banco filtra pelo registro (dígitos sem zero à esquerda) e pelo contato (texto sem caixa nem `@`, telefone pelos dígitos com e sem o 55), até 1000 linhas.
    - A confirmação é `ehCopiaDaPessoa`: mesmo contato, ou mesmo CRMV com UF e registro iguais; sem UF legível no CMS, o registro e o nome (sem acento e sem "Dr."/"Dra.") têm de bater. O registro sozinho se repete entre estados.
    - A foto da cópia entra na limpeza do storage, que só apaga o que o portal subiu e nenhum artigo aponta mais.
    - Na exclusão, as cópias são lidas antes da transação e limpas dentro dela; na revogação, dentro da transação. O cache dos artigos cai.
    - **Decisão:** a revogação limpa a cópia mesmo se o CRMV for de quem foi personificado (o artigo da casa perde o autor, mas o contato do impostor sai). Decisão do gerente, mantida.
  - **Consulta só de leitura no dev (28/11, `scripts/contar-copias-de-autoria-no-cms.ts`, transação READ ONLY):** 0 artigos de parceiro (os smokes limpam), 13 artigos do CMS com autoria, 0 cópias, 0 a limpar retroativamente. O autofill tinha 4 entradas antes do filtro e segue com 4. O mesmo script com `--aplicar` limpa as cópias de quem já encerrou a conta ou teve a identidade revogada antes da regra. Passa pela trava de produção; a consulta de produção fica com o orquestrador.
  - **Sinais (BAIXO, ART-SINAL-POSSIVEL-CONTATO ampliado; `regras/deteccao.ts`, `regras/sinais.ts`). Só sinal, nada bloqueia:**
    - `NUMERO_LONGO`: a sequência com separador solto (barra, vírgula, dois pontos, ponto e vírgula, quebra de linha, 4 espaços ou mais; até 8 entre os dígitos) quando os dígitos têm forma de telefone.
    - `DOMINIO_COM_PALAVRA`:
      - a extensão conhecida em MAIÚSCULA, e a mista só com subdomínio ou caminho ("Www.Clinica.Com"), porque "tratamento.Com isso" é fim de frase sem espaço;
      - o ponto com espaço ("clinica . com", "clinica .com"; com o espaço só depois do ponto, só a extensão em minúscula que não continua a frase);
      - o ponto entre colchetes ("[.]", "(.)", "{.}");
      - a letra cirílica ou grega parecida, trocada pela latina só nos tokens que misturam alfabetos ou têm ponto entre letras (o sérvio cirílico não vira sinal);
      - o dígito no lugar da letra ("cl1n1ca.c0m"; só com a extensão genérica, para "0.5mg.kg" não virar domínio).
    - **Decisão:** o nome de canal disfarçado ("1nst4gram", "wh4ts4pp", "іnstagram" com o i cirílico) vai como `ENDERECO_DISFARCADO` e não como `DOMINIO_COM_PALAVRA`: é o canal escrito para escapar do filtro, como o "ponto com", e não um domínio. O enum do contrato não muda.
    - O `CANAL` do filtro mudou para `deteccao.ts` (o mesmo regex, para o sinal reaproveitar).
    - O pior caso de 20 mil code points de cada regra nova roda em menos de 300 ms (o teste mede 14 ms).
  - **Cache (recomendação):**
    - `pesoEmJson` devolve infinito quando o `JSON.stringify` falha (ciclo, BigInt), e o valor não entra (antes contava 1024).
    - O `set` passou a somar o tamanho da chave no peso: a chave do `findAllPaginated` da categoria de artigo leva o `nome` da busca, que é texto de quem pede.
    - Conferidos todos os usos do `CacheService` (`wrap`/`set`). Ganharam `peso: pesoEmJson`: o `findAll` e o autofill dos artigos, o `findAll` e o paginado da categoria de artigo, o dos planos, o das dicas de saúde e o dos cupons do responsável.
    - O de pendências do portal (valor pequeno, chave por parceiro e usuário) e o da configuração em tabela (chaves fixas) ficaram com o peso padrão, que é maior que o valor deles. Os outros `.set` do código são `Map` locais, não o `CacheService`.
    - **Decisão:** o detalhe do artigo (`CACHE_TTL_DETAIL_MS`) caiu de 5 minutos para 1, o mesmo da lista. Quem retira o artigo limpa a réplica dele, e nas outras o artigo vivia até 5 minutos. Com 1 minuto sai de todas em até 60 s; o custo é uma leitura por id ou slug (índice único) por artigo, idioma e réplica a cada minuto.
  - **CMS (handoff):** seção curta no topo de `docs/frontend/novembro-2026/artigos-de-parceiros.md` com:
    - o aprovar com `cnpj` e `atualizadoEm`;
    - o `codigo` do 409 do formulário de artigo;
    - o "CNPJ conferido à mão".

    Seção 9.7 com o detalhe, o roteiro com "Esperado:" e o "Não é bug".
  - **Testes novos:**
    - `sinais-disfarcados.spec` (30 casos, com os negativos e o pior caso);
    - `retirada-em-massa.spec` > a cópia da autoria nos artigos do CMS;
    - `artigo.service.spec` > ART-VET-AUTORES-SEM-PARCEIRO;
    - `cache.service.spec`: o peso infinito e a chave no peso;
    - integração `retirada-em-massa.integration.spec`: ART-VET-AUTORES-SEM-PARCEIRO e ART-CONTA-ENCERRADA-LIMPA-COPIA-NO-CMS, na auto-exclusão e na revogação.

    Cenários em `qa/cenarios/artigos-de-parceiros.json`: os 2 novos e o ART-SINAL-POSSIVEL-CONTATO ampliado. Smoke `scripts/smoke-artigos-pendencias.ts` ganhou o autofill e a cópia no CMS.
  - O aprovar do parceiro (a re-submissão, o laço e o CNPJ conferido à mão) está no Change Log da spec das ONGs.
  - **Gates desta rodada (28/11, na pasta, antes do rebase):** `tsc` limpo; `npm test` 856 suítes e 15.510 testes (2 todo), zero falha; `lint:catraca` sem erro novo (2647 na base); `lint:copy`, `audit:endpoints` e `openapi:conferir` em dia (contrato: 3 campos no corpo do aprovar e 1 código). Integração contra o dev, com a trava, `--runInBand` e `DB_POOL_MAX=5`: `retirada-em-massa.integration` 10/10 (4 casos novos), `artigo-parceiro.integration`, `identidade.integration` e `parceiro-equipe.integration` 73/73. As duas migrations foram aplicadas no dev sob a trava; o `migrate diff --from-config-datasource` só mostra `PacienteDoParceiro.nasceuDoApp` e `sincronizarFichaEm` (da ficha-pendencias). Smoke `scripts/smoke-artigos-pendencias.ts` na 3120: 38/38, zero resíduo (artigos, parceiros, protocolos, contas e os 2 objetos do storage).
  - **Push (28/11):** `git rebase origin/develop` sobre a ficha-do-app (b4c63617, sem conflito; as migrations da ficha, 20261128120000 e 140000, vêm antes das daqui, 150000, 190000 e 190100). Gates de novo depois do rebase: `tsc` limpo, `npm test` 856 suítes e 15.547 testes, `lint:catraca` sem erro novo, `openapi:conferir` em dia; o `migrate diff --from-config-datasource` contra o dev saiu vazio. Push `b4c63617..f3fc9c3c` no `develop` (os dois commits da rodada: e49e69de e f3fc9c3c). CI run 46122541890: verde.
