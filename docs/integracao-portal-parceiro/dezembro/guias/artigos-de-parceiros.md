# Artigos de parceiros (PJ-D8VQ5I / PJ-KFHJQJ): guia do portal, do CMS e do app

**Para:** o Luís e o agente dele, nos repos `petjourney-admin` (portal do parceiro), `petjourney-cms`, `petjourney-app` e `petjourney-web`.
**API:** spec `docs/specs/2026/q4/q4-2/artigos-de-parceiros.md`. Pasta de trabalho `C:\TRABALHO\PetJourney\wt\artigos-parceiros` até o push. Contrato: `contrato/openapi.json` (18 rotas novas).
**Resumo:** o veterinário de uma clínica, com o selo de CRMV, escreve o artigo no portal. A equipe PetJourney revisa no CMS, devolve com recado ou aprova. Aprovado, o artigo aparece no app e no site com o nome, o CRMV, a foto e a clínica do autor, e o selo "CRMV verificado".

---

## CMS: o que fazer agora (leia primeiro, rodada de correção de 28/11)

Três mudanças no `petjourney-cms`. Sem elas o CMS de hoje continua funcionando, mas a primeira e a terceira fecham de vez o achado SEG-2026-11-26-APROVAR-SEM-AMARRAR-CNPJ.

1. **Aprovar parceiro com o que a fila mostrou.** No `POST /parceiro/:id/auditoria/aprovar`, mande junto do `aprovarModos` os dois campos da linha de `GET /parceiro/auditoria/fila`: `{ cnpj: parceiro.cnpj, atualizadoEm: parceiro.updatedAt }`.
   - 409 `PARCEIRO_MUDOU_DESDE_A_TELA` (`reason` `CNPJ` ou `CADASTRO`): o responsável trocou o CNPJ, as categorias ou o CRMV depois que a fila carregou. Recarregue a fila e aprove de novo.
   - Com o `atualizadoEm`, a espera de 15 minutos (409 `PARCEIRO_ALTERADO_HA_POUCO`) some.
2. **No formulário de artigo, leia o `codigo` do 409.** Hoje todo 409 do salvar vira "slug em uso" (`create/page.tsx`). Trate pelo `codigo` e mostre a `message` da API:
   - `ARTIGO_DE_PARCEIRO_EDICAO_BLOQUEADA` (`campos`, `permitidos`): no artigo de parceiro, o formulário só muda `ativo`, `categoriaArtigoId` e `destaque`.
   - `ARTIGO_DE_PARCEIRO_NAO_SE_APAGA`: esconda "Excluir" no artigo de parceiro (tirar do ar é Arquivar na revisão).
   - Só o conflito de slug é "slug em uso".
3. **"CNPJ conferido à mão".** Quando o aprovar devolve 409 `PARCEIRO_CNPJ_NAO_CONSULTADO` (`reason` `NAO_ENCONTRADO` ou `FALHOU`), a Receita não achou o número ou não respondeu. Ofereça, ao lado de "Reconsultar CNPJ", o botão **"Conferi o CNPJ à mão"**:
   - Ele abre um campo obrigatório "Como você conferiu?" (5 a 500 caracteres, por exemplo "Cartão CNPJ emitido hoje no site da Receita: ativa").
   - Depois reenvia o aprovar com `{ cnpj, atualizadoEm, cnpjConferidoAMao: true, motivoCnpjConferidoAMao }`.
   - Aprovado, a resposta traz `protocoloCnpjConferido` (`CNP-2026-000123`). Mostre "Aprovado com o CNPJ conferido à mão (protocolo CNP-...)".
   - A fila passa a trazer `cnpjConferidoEm` e `cnpjConferidoPorId`: mostre "CNPJ conferido à mão em DD/MM" no lugar de "CNPJ não consultado".
   - Sem o `cnpj` ou sem o motivo: 400 `PARCEIRO_CONFERENCIA_MANUAL_INCOMPLETA` (`faltando`: `cnpj`, `motivoCnpjConferidoAMao`).
   - Só vale quando a consulta **desta** aprovação falhou ou não achou. Se a Receita responder dessa vez, o pedido é ignorado e a aprovação segue a regra de sempre (sem protocolo). Também não aprova CNPJ inativo (BAIXADA, INAPTA, NULA).

Detalhe, roteiro com "Esperado:" e "Não é bug": seção 9.7.

---

## 0. O que muda para quem já usa a API

- `GET /artigo` e `GET /artigo/:idOuSlug` (público) agora só devolvem artigo **PUBLICADO e ativo**. Os artigos de hoje são todos PUBLICADO: nada muda na lista nem no detalhe do app e do site.
- Campos **novos** nos artigos (aditivos; build antiga ignora):
  - `idioma` (`pt-BR`, `en-US`, `en-GB`, `es-419`, `sr-Latn` ou `ar`): o idioma em que o artigo foi escrito. Artigo de parceiro não tem tradução (`traducoes` vazio).
  - `referencias`: `[{ titulo, url }]`, até 10, só `https`. É o único lugar de links.
  - `autorClinicaNome`: o nome da clínica que aparece ao lado do autor.
  - `autoriaVerificada` (`true`/`false`): `true` = escrito por veterinário de parceiro com o selo e conferido pela equipe. É o "selo do autor". Os artigos do CMS vêm `false`.
- Nenhuma coluna interna (`status`, `versao`, `autorUsuarioId`, `motivoDevolucao`...) sai na rota pública.
- Três **permissões novas** no `GET /parceiro/portal/eu`: `artigo.ler`, `artigo.escrever`, `artigo.gerir`.
- Dois **tipos de aviso novos**: `ARTIGO_APROVADO` e `ARTIGO_DEVOLVIDO` (seção 5).
- Códigos de erro novos (seção 6). O `CodigoClinico` do contrato ganhou os 19 `ARTIGO_*`.

## 1. Quem escreve e como o portal descobre

| Permissão | Quem tem | Para quê |
|---|---|---|
| `artigo.escrever` | DONO e papel VETERINARIO | criar, editar, subir imagem, enviar. **Exige CRMV em dia e o selo** (o mesmo critério da receita) |
| `artigo.ler` | DONO e VETERINARIO | ver os **próprios** artigos, retirar da revisão, arquivar o próprio. **Não exige o selo**: quem perdeu o selo ainda retira do ar o que publicou |
| `artigo.gerir` | só o DONO | a lista de artigos da clínica e a retirada do ar de qualquer publicado da clínica |

- Só **clínica e hospital veterinário** escrevem (categoria `CLINICA_VETERINARIA`, em qualquer posição da lista de categorias). Pet shop, hotel e o veterinário autônomo (`VETERINARIO`) levam 403 `ARTIGO_APENAS_CLINICA`. O parceiro também precisa estar APROVADO e ativo (409 `PARCEIRO_NAO_OPERACIONAL`). O módulo Clínica **não** é exigido.
- Menu "Artigos": mostre quando `permissoes` tem `artigo.ler`. O botão "Novo artigo" fica ativo com `GET /parceiro/portal/artigos/autor` devolvendo `podeEscrever: true`; senão mostre o `motivo` (`SEM_PERMISSAO`, `CRMV_OBRIGATORIO`, `CRMV_NAO_CONFERIDO` com `reason` `SEM_SELO`/`VENCIDO`/`SEM_IDENTIDADE`, `FORA_DA_CATEGORIA`, `PARCEIRO_NAO_OPERACIONAL`) com o link para o que resolve (equipe, identidade, aprovação). `artigo.escrever` também aparece em `aguardandoCrmv` e `aguardandoConferencia` do `eu`.
- **O DONO não é revisor e não lê rascunho de ninguém** (decisão D9). Ele tem a lista da clínica só com o que já saiu do rascunho, sem corpo.

## 2. Portal (`petjourney-admin`)

Todas as rotas aceitam `?parceiroId=` (obrigatório quando a pessoa tem mais de um parceiro). Erros no formato de sempre: `codigo`, `message` no idioma, e os campos extras da tabela da seção 6.

### 2.1 Telas

1. **Meus artigos** (`GET /parceiro/portal/artigos?status=&page=&limit=`, limite máximo 50). Cada item: `id`, `status`, `versao`, `titulo`, `subTitulo`, `bannerUrl`, `slug`, `noAr`, `enviadoEm`, `revisadoEm`, `motivoDevolucao` (só no DEVOLVIDO), `criadoEm`, `atualizadoEm`. Sem `status`, vem tudo menos ARQUIVADO. Mostre um selo por status (Rascunho, Em revisão, Devolvido, Publicado, Arquivado) e destaque o Devolvido com o recado.
2. **Novo artigo / editor.**
   - `GET .../artigos/autor`: como a pessoa aparece ao lado do artigo (nome da ficha, `CRMV-SP 12345`, clínica, última foto e último contato usados), os limites (`emRevisaoPorClinica: 3`, `abertosPorAutor: 10`, `imagensDeGaleria: 4`, `imagemMaxBytes: 5242880`, `referencias: 10`) e quanto já usou (`abertos`, `emRevisaoNaClinica`). `idiomaPadrao` é o idioma dos textos da clínica.
   - `POST .../artigos` (aceita `Idempotency-Key`): só `titulo` é obrigatório. Devolve o artigo inteiro (seção 2.2) com `versao: 1`.
   - **Autosave:** `PATCH .../artigos/:id` com a `versao` lida. Ausente = não muda; `null` limpa os campos opcionais (não vale para `titulo`, `idioma` e `versao`). Cada resposta traz a `versao` nova: **mande sempre a última**. Duas abas: a segunda leva 409 `ARTIGO_VERSAO_MUDOU`, recarregue.
   - Campos de texto: **texto puro**. Parágrafos separados por linha em branco. Nada de editor rico, nada de HTML. O `conteudo` não é o HTML do editor do CMS.
   - Imagens: `PUT .../artigos/:id/banner` (troca o banner), `POST .../artigos/:id/galeria` (até 4), `DELETE .../artigos/:id/imagens/:imagemId`, `PUT .../artigos/:id/foto-autor` e `DELETE .../artigos/:id/foto-autor`. Multipart, campo `file`, JPEG, PNG ou WebP (o tipo vem do **conteúdo**, não da extensão), até 5 MB. Cada rota devolve o artigo inteiro com a `versao` nova.
   - `pendencias` (lista) é o que falta para enviar: `titulo`, `subTitulo`, `introducao` (50+ caracteres), `conteudo` (300+), `conclusao` (30+), `categoriaArtigoId`, `banner`. Use para o checklist; é a mesma conta do envio.
   - Categoria: `GET /categoria-artigo` (público).
3. **Prévia** (`GET .../artigos/:id/previa`): o artigo no formato exato que o app recebe, com `autoriaVerificada: true` e a autoria que será publicada. Renderize com o mesmo componente do site.
4. **Enviar para revisão** (`POST .../artigos/:id/enviar`, corpo `{ versao, aceitaPublicarAutoria: true }`).
   - O botão abre uma caixa de aceite com o texto: "Ao enviar, autorizo a PetJourney a publicar, junto do artigo, meu nome, meu CRMV, minha foto e o nome da minha clínica, e o contato que informei." A caixa precisa estar marcada; sem ela a API responde 400 `ARTIGO_ACEITE_OBRIGATORIO`.
   - A API grava a data do aceite e **congela** nome, CRMV e clínica (vêm da ficha, nunca do corpo).
   - Repetir o mesmo envio (duplo toque) devolve 200 com o mesmo estado: não precisa tratar como erro.
   - Erros: 400 `ARTIGO_INCOMPLETO` com `faltando` (lista), 400 `ARTIGO_CATEGORIA_INVALIDA`, 409 `ARTIGO_LIMITE_EM_REVISAO` (`limite: 3`), 403 `CRMV_NAO_CONFERIDO` com `reason`.
5. **Retirar da revisão** (`POST .../artigos/:id/retirar`): volta a RASCUNHO, sobe a `versao`. Útil para corrigir antes da decisão.
6. **Descartar ou tirar do ar** (`POST .../artigos/:id/arquivar`, corpo `{ motivo? }`): vale para RASCUNHO, DEVOLVIDO e PUBLICADO. Nada é apagado. "Tirar do ar" deve confirmar ("o artigo some do app e do site agora; na outra cópia da API pode levar até 5 minutos").
7. **Devolvido:** abra o artigo; `motivoDevolucao` é o recado da equipe. Editar e reenviar pelo mesmo fluxo (a lista do CMS mostra "já foi devolvido antes").
8. **Publicado:** somente leitura. Não existe "nova versão" nesta entrega: para mudar, o CMS edita, ou a pessoa tira do ar e escreve outro. Mostre o aviso na tela.
9. **Artigos da clínica (só DONO, `artigo.gerir`)**: `GET .../artigos/da-clinica?status=` (padrão EM_REVISAO e PUBLICADO; ARQUIVADO com `?status=ARQUIVADO`). Item: `id`, `status`, `titulo`, `subTitulo`, `autorNome`, `autorCrmv`, `slug`, `noAr`, `enviadoEm`, `revisadoEm`, `arquivadoEm`. **Sem corpo**, nunca rascunho nem devolvido. Botão "Tirar do ar" (`POST .../artigos/da-clinica/:id/arquivar`, corpo `{ motivo? }`): só PUBLICADO.

### 2.2 O artigo inteiro (`ArtigoDoAutorDto`)

```json
{
  "id": "cm...",
  "status": "RASCUNHO",
  "versao": 3,
  "titulo": "Cuidados com o filhote",
  "subTitulo": "O primeiro mês em casa",
  "introducao": "...", "conteudo": "...", "conclusao": "...",
  "idioma": "pt-BR",
  "categoriaArtigoId": "cm...",
  "referencias": [{ "titulo": "Diretrizes de vacinação da WSAVA", "url": "https://www.wsava.org/Guidelines/Vaccination-Guidelines" }],
  "imagens": [{ "id": "cm...", "imagemUrl": "https://...", "isBanner": true }],
  "autoria": { "nome": "Dra. Ana", "crmv": "CRMV-SP 12345", "clinicaNome": "Clínica Pet Vida", "fotoUrl": null, "contatoTipo": "EMAIL", "contatoValor": "ana@clinica.com.br", "congelada": false },
  "pendencias": ["banner"],
  "podeEditar": true,
  "noAr": false,
  "slug": null,
  "enviadoEm": null, "revisadoEm": null, "motivoDevolucao": null,
  "aceiteAutoriaEm": null, "arquivadoEm": null, "motivoArquivamento": null,
  "criadoEm": "2026-11-24T15:00:00.000Z", "atualizadoEm": "2026-11-24T15:10:00.000Z"
}
```

- `autoria.congelada`: `false` = prévia com o que a ficha tem hoje (rascunho e devolvido); `true` = o que foi aceito no envio.
- Contato do autor (campo próprio, é o **único** lugar para WhatsApp, e-mail ou Instagram): `vetContatoTipo` (`WHATSAPP`, `EMAIL`, `INSTAGRAM`) e `vetContatoValor`. Mande os dois juntos. WhatsApp com DDD (a API guarda só os dígitos), e-mail (guarda em minúscula), Instagram com ou sem `@` (guarda sem). 400 `ARTIGO_CONTATO_INVALIDO` com `reason` `TIPO` ou `VALOR`.

### 2.3 O que o texto não pode ter (mostre a regra no editor)

O corpo (título, subtítulo, introdução, conteúdo, conclusão e o rótulo de cada referência) é recusado com 400 `ARTIGO_CONTEUDO_PROIBIDO` (`campo`, `reason`) quando tem:

| `reason` | O que é |
|---|---|
| `HTML` | `<` colado numa letra, `/`, `!` ou `?` (tag, comentário). "x < y" e "<3" passam |
| `LINK` | `https://`, `www.`, endereço com extensão (`algo.com.br`, `algo.vet`...), `javascript:`, `mailto:` |
| `EMAIL` | e-mail |
| `PERFIL_SOCIAL` | `@perfil` |
| `TELEFONE` | telefone com DDD, `+55`, 0800, 10 a 13 dígitos seguidos |
| `CANAL_DE_CONTATO` | WhatsApp, WPP, Zap, Telegram, Instagram, Facebook, TikTok, LinkedIn, Discord |

Links vão nas **referências** (400 `ARTIGO_LINK_INVALIDO`, `posicao` de 1 a 10 e `reason`): só `https`, de site público; recusa encurtador (`ENCURTADOR`), IP e `localhost` (`IP`, `HOST`), usuário e senha na URL (`CREDENCIAL`), porta (`PORTA`), domínio com acento ou homógrafo (`IDN`), WhatsApp, Instagram e afins (`CONTATO`), link repetido (`DUPLICADO`), mais de 300 caracteres ou rótulo fora de 3 a 120 (`TAMANHO`), URL malformada (`FORMATO`, `PROTOCOLO`). A API valida no salvar e **de novo no envio**.

Tetos (em caracteres Unicode): título 3 a 120, subtítulo até 200, introdução até 2.000, conteúdo até 20.000, conclusão até 2.000. A API normaliza o texto antes de contar (tira caracteres invisíveis, quebra de linha do Windows vira `\n`, no máximo uma linha em branco seguida).

## 3. CMS (`petjourney-cms`): "Artigos de parceiros"

Só SystemAdmin (`admin/artigos-de-parceiros`).

1. **Fila** (`GET /admin/artigos-de-parceiros?status=&page=&limit=`): padrão EM_REVISAO, do **mais antigo para o mais novo**; `status` aceita `DEVOLVIDO`, `PUBLICADO` e `ARQUIVADO`. Item: `id`, `status`, `versao`, `titulo`, `subTitulo`, `idioma`, `autorNome`, `autorCrmv`, `clinicaNome`, `parceiroId`, `enviadoEm`, `revisadoEm`, `devolvidoAntes`. Sem corpo. O rascunho **nunca** aparece (é do autor).
2. **Detalhe** (`GET /admin/artigos-de-parceiros/:id`): o artigo inteiro (o mesmo formato da seção 2.2) mais `autorUsuarioId`, `parceiroId`, `parceiroNome`, `revisadoPorId`, `arquivadoPorId` e dois blocos para decidir:
   - `selo`: `{ vigente, motivo }`, o selo do autor **agora** (`motivo`: `SEM_SELO`, `VENCIDO`, `SEM_IDENTIDADE`, `FORA_DA_EQUIPE`, `SEM_PERMISSAO`, `PARCEIRO_FORA_DA_CATEGORIA`, `PARCEIRO_NAO_OPERACIONAL`). Com `vigente: false`, desabilite "Aprovar" e explique.
   - `sinais`: ajuda contra propaganda disfarçada, **não bloqueia nada**: `nomeDaClinicaNoTexto` (quantas vezes o nome da clínica aparece), `chamadasParaAcao` (ex.: `["agende", "desconto"]`), `valoresEmReais`, `referencias`. Mostre como alertas. A decisão é do revisor.
   - Para ler com as imagens e o formato do app, use `imagens` e `referencias` do próprio detalhe.
3. **Aprovar** (`POST .../:id/aprovar`, corpo `{ versao }`). A `versao` é a do detalhe aberto; se o autor mexeu depois, 409 `ARTIGO_VERSAO_MUDOU` (recarregue e releia). Devolve o detalhe com `status: PUBLICADO`, `slug` e `noAr: true`. O autor recebe `ARTIGO_APROVADO`.
   - Erros: 409 `ARTIGO_AUTOR_SEM_SELO` (`reason`; o selo venceu ou foi revogado entre o envio e agora: devolva ou arquive), 409 `ARTIGO_TRANSICAO_INVALIDA` (outro revisor decidiu antes; `status`), 409 `ARTIGO_CATEGORIA_INVALIDA`, 403 `ARTIGO_DECISAO_PROPRIA` (o admin é o autor).
4. **Devolver** (`POST .../:id/devolver`, corpo `{ versao, motivo }`): `motivo` de 10 a 1.000 caracteres, **obrigatório**. O autor lê o motivo no portal; o aviso dele não leva o texto. Devolve o detalhe com `status: DEVOLVIDO`.
5. **Arquivar** (`POST .../:id/arquivar`, corpo `{ motivo }`, 5 a 500 caracteres, obrigatório): vale para EM_REVISAO, DEVOLVIDO e PUBLICADO (tira do ar na hora). O autor **não é avisado** (spam não merece aviso; a retirada de um publicado aparece como Arquivado, com o motivo, na lista dele).
6. **Lista antiga (`GET /artigo` com login de admin):** passa a trazer as colunas novas e aceita `?status=` (EM_REVISAO, DEVOLVIDO, PUBLICADO, ARQUIVADO). O rascunho de parceiro não sai. Artigo de parceiro tem `autorUsuarioId` preenchido: abra a tela de revisão, **não** o formulário antigo.
7. **Formulário antigo (`PUT /artigo/:id`):** continua para os artigos do CMS. Em artigo de parceiro ele nunca põe no ar o que não está PUBLICADO: `ativo: true` dá 409 `ARTIGO_PUBLICAR_PELA_REVISAO`. Todo `PUT` sobe a `versao` (quem tinha a tela de revisão aberta precisa reler antes de aprovar).

## 4. App (`petjourney-app`) e site (`petjourney-web`)

- **O selo do autor.** O `VetAutoriaCard` (nome, foto, CRMV e contato) ganha, quando `autoriaVerificada === true`, o selo "CRMV verificado" (o texto vem do catálogo de i18n do front) e a linha da clínica (`autorClinicaNome`). Sem `autoriaVerificada` (artigos antigos), o card fica como hoje.
- **Referências.** Se `referencias.length > 0`, seção "Referências" no fim do artigo: lista de `titulo`, cada um abrindo `url`. No app, `Linking.openURL` **depois de um aviso** "Você vai sair do PetJourney para um site externo" (o conteúdo vem de terceiros). No site, `<a href target="_blank" rel="noopener noreferrer nofollow ugc">`. Nunca monte HTML com o `titulo`: texto puro.
- **O texto é puro.** `introducao`, `conteudo` e `conclusao` dos artigos de parceiro vêm **sem HTML**, parágrafos separados por `\n`. O app já cai no renderizador de texto quando não há tag (`temTag`), e o site já tem o `dividirParagrafos`: nada a mudar, mas teste um artigo de parceiro nos dois.
- **Idioma.** O artigo aparece no idioma em que foi escrito para todo mundo. Se `idioma` for diferente do idioma do app, uma etiqueta discreta "Escrito em English" ajuda. Filtrar por idioma fica para quando houver tradução.
- **Aviso no inbox (app).** Em `services/notificacao/rotas-notificacao.ts`, os 2 tipos nos três `Record`:
  - `ROTA_POR_TIPO`: `ROTA_INBOX` para os dois (`/screens/notifications`);
  - `AFETA_HOME_POR_TIPO`: `false`;
  - `PERFIL_POR_TIPO`: `null` (abre nos dois perfis);
  - ícone em `ICONES_POR_TIPO` (`app/screens/notifications.tsx`): aprovado `SealCheckIcon` ou o de verificado que já existir; devolvido `PencilSimpleLineIcon` ou o de edição que já existir.
  - O `audit:notificacao-rotas` da API reprova até o app ganhar os dois tipos.
- **Home do app (`GET /tutor/home`)** já passa a mostrar só PUBLICADO: sem mudança.

## 5. Avisos (inbox e push)

| Tipo | Quando | Para quem | `dados` | Copy (pt-BR) |
|---|---|---|---|---|
| `ARTIGO_APROVADO` | a equipe aprovou | só o autor | `{ parceiroId, artigoId, slug, url }` | "Seu artigo foi publicado" / "A equipe PetJourney aprovou o seu artigo. Ele já está no app com o seu nome e o CRMV." |
| `ARTIGO_DEVOLVIDO` | a equipe devolveu | só o autor | `{ parceiroId, artigoId, url }` | "Seu artigo voltou para ajustes" / "A equipe PetJourney deixou um recado sobre o seu artigo. Abra o portal para ver o que ajustar e enviar de novo." |

- **Portal:** o sino por parceiro (`GET /notificacao?parceiroId=`, seção 6.2 do `portal-parceiro-e1.md`) já recorta pelo `dados.parceiroId`. Ao tocar no aviso, abra `/artigos/<dados.artigoId>` (devolvido: o editor com o recado; aprovado: o artigo publicado). A `url` do `dados` é a rota do **app** (`/screens/notifications`): o portal ignora.
- **Copy fixa, nos 6 idiomas (en-GB explícito):** nunca leva o título do artigo (texto livre do autor num aviso com o nosso remetente) nem o motivo da devolução. Quem lê o motivo é o portal.
- Categoria `PARCEIRO` (o opt-out cala o push; o inbox fica), canal Android `conta`. **Sem e-mail** nesta entrega (o portal tem o sino).
- O push adiado para a manhã só sai se o artigo ainda está no status que o aviso anuncia (aprovado e arquivado depois = o push não sai; o inbox fica).

## 6. Erros novos

| Código | HTTP | Extra | Quando |
|---|---|---|---|
| `ARTIGO_APENAS_CLINICA` | 403 | | parceiro que não é clínica ou hospital veterinário |
| `ARTIGO_TRANSICAO_INVALIDA` | 409 | `status` | a ação não vale para a etapa (inclusive "outro revisor decidiu antes") |
| `ARTIGO_NAO_EDITAVEL` | 409 | `status` | editar ou subir imagem fora de RASCUNHO e DEVOLVIDO |
| `ARTIGO_VERSAO_MUDOU` | 409 | `versao` | a `versao` enviada não é a atual: recarregue |
| `ARTIGO_INCOMPLETO` | 400 | `faltando` | enviar sem o que a lista de `pendencias` pede |
| `ARTIGO_CONTEUDO_PROIBIDO` | 400 | `campo`, `reason` | seção 2.3 |
| `ARTIGO_LINK_INVALIDO` | 400 | `posicao`, `reason` | seção 2.3 |
| `ARTIGO_CONTATO_INVALIDO` | 400 | `reason` (`TIPO`, `VALOR`) | contato do autor |
| `ARTIGO_CATEGORIA_INVALIDA` | 400 (portal), 409 (aprovar) | | categoria que não existe ou foi desativada |
| `ARTIGO_ACEITE_OBRIGATORIO` | 400 | | enviar sem `aceitaPublicarAutoria: true` |
| `ARTIGO_LIMITE_EM_REVISAO` | 409 | `limite` (3) | a clínica já tem 3 em revisão |
| `ARTIGO_LIMITE_DE_RASCUNHOS` | 409 | `limite` (10) | 10 rascunhos e devolvidos abertos: descarte um |
| `ARTIGO_LIMITE_DE_IMAGENS` | 409 | `limite` (4) | a 5ª imagem de galeria |
| `ARTIGO_IMAGEM_INVALIDA` | 400 | `reason` (`FALTANDO`, `TAMANHO`) | arquivo vazio ou maior que 5 MB |
| `ARTIGO_TAXA_EXCEDIDA` | 429 | `janela` (`ESCRITA` 240/h, `IMAGEM` 40/h, `ENVIO` 10/dia), `limite`, `tenteDeNovoEmSegundos` | muitas ações por usuário |
| `ARTIGO_AUTOR_SEM_SELO` | 409 | `reason` | CMS: o autor perdeu o selo, saiu da equipe ou a clínica não está apta |
| `ARTIGO_DECISAO_PROPRIA` | 403 | | CMS: o admin é o autor |
| `ARTIGO_NAO_ENCONTRADO` | 404 | | CMS: id inexistente, rascunho ou artigo do CMS antigo |
| `ARTIGO_PUBLICAR_PELA_REVISAO` | 409 | `status` | `PUT /artigo/:id` com `ativo: true` em artigo de parceiro que não está PUBLICADO |

Reaproveitados: `OWNERSHIP_FORBIDDEN` (403, **o mesmo** para o artigo de outro membro, de outra clínica e para id que não existe), `CRMV_OBRIGATORIO` e `CRMV_NAO_CONFERIDO` (403, com `reason`), `PARCEIRO_NAO_OPERACIONAL` (409) e o 400 do upload com tipo fora da lista (`reason: "UPLOAD_TIPO_NAO_PERMITIDO"` e `permitidos`: o arquivo não é JPEG, PNG nem WebP, lido do conteúdo).

## 7. Roteiro de teste, com "Esperado:"

**Contas (dev):** o portal (DONO e veterinária com selo): `portal-demo@petjourney.test`, senha `Teste@123`, clínica "Clínica e Hotel Demo". Um SystemAdmin de dev para o CMS (peça a conta ao Nicolas, ou use uma cadastrada e marcada como admin). API de dev ou a local do `develop`.

1. **Menu.** Entre no portal com o demo. Esperado: o menu "Artigos" aparece; `GET .../artigos/autor` traz `podeEscrever: true`, o nome da ficha, `CRMV-SP 12345` e "Clínica e Hotel Demo".
2. **Escrever.** Novo artigo com o título "Cuidados com o filhote" e salve. Esperado: aparece em "Meus artigos" como Rascunho; `pendencias` lista o que falta.
3. **Regras do texto.** No conteúdo escreva "Fale no WhatsApp (11) 99999-8888". Esperado: o editor mostra o erro do campo `conteudo` (`CANAL_DE_CONTATO` ou `TELEFONE`). Apague; escreva "https://exemplo.com" no corpo. Esperado: erro `LINK`. Ponha o endereço em Referências. Esperado: salva. Ponha `https://bit.ly/abc` como referência. Esperado: erro de link (`ENCURTADOR`).
4. **Duas abas.** Abra o mesmo rascunho em duas abas, salve na primeira e na segunda. Esperado: a segunda recebe "O artigo mudou desde que você o abriu" e recarrega.
5. **Imagens.** Suba um JPEG de banner e um de galeria. Esperado: aparecem; `pendencias` perde `banner`. Suba um `.html` renomeado para `.png`. Esperado: recusado ("Envie uma foto JPG, PNG ou WebP").
6. **Prévia.** Esperado: o artigo como no app, com o selo "CRMV verificado", o nome, o CRMV e a clínica.
7. **Enviar sem aceite.** Tente enviar sem marcar o aceite. Esperado: erro pedindo o aceite. Marque e envie. Esperado: status Em revisão, os campos de edição travados.
8. **Editar depois de enviar.** Esperado: botão de salvar desabilitado; pela API, 409 `ARTIGO_NAO_EDITAVEL`.
9. **Fila.** No CMS, abra "Artigos de parceiros". Esperado: o artigo está na fila; o detalhe mostra o selo vigente e os sinais.
10. **Devolver.** Devolva com o motivo "Reescreva a introdução sem citar a clínica." Esperado: o autor vê o sino com "Seu artigo voltou para ajustes" (sem o motivo no aviso), abre o artigo e lê o recado.
11. **Corrigir e reenviar.** Edite a introdução e envie de novo. Esperado: na fila, o item mostra que já foi devolvido antes.
12. **Aprovar.** Aprove. Esperado: Publicado com o `slug`; o autor recebe "Seu artigo foi publicado".
13. **Ver no app e no site.** `GET /artigo?titulo=Cuidados` (sem login). Esperado: o artigo aparece com `autoriaVerificada: true`, o nome, o CRMV, a clínica e as referências, e **sem** nenhuma coluna interna. No app, o card do autor mostra o selo; o toque numa referência pede a confirmação antes de sair.
14. **Depois de aprovado.** Esperado: o portal mostra o artigo só para leitura; `PATCH` dá 409.
15. **Retirar do ar.** Como autor, "Tirar do ar". Esperado: Arquivado; some do app e do site na hora (na outra cópia da API, até 5 minutos).
16. **O selo vence.** (Pelo banco do dev, com o Nicolas) envie um artigo, depois apague a conferência do CRMV do autor e tente aprovar. Esperado: 409 `ARTIGO_AUTOR_SEM_SELO`; o CMS já mostrava `selo.vigente: false`.
17. **Privacidade.** Entre com outro veterinário da mesma clínica e abra o id do rascunho do colega. Esperado: 403 (o mesmo de um id que não existe). Entre com o DONO e abra o mesmo id. Esperado: 403; a lista "Artigos da clínica" não mostra rascunho nem devolvido.
18. **Anônimo.** `GET /artigo?status=EM_REVISAO` sem login. Esperado: 403.

**Não é bug:**
- O autor não consegue editar o artigo publicado: "nova versão" ficou para depois.
- O autor não recebe aviso quando o CMS arquiva (spam) ou tira do ar: o status Arquivado e o motivo aparecem na lista dele.
- O artigo aparece no idioma em que foi escrito para todos (tradução vem depois).
- A retirada do ar pode levar até 5 minutos para valer em uma das cópias da API (cache em memória).
- Veterinário autônomo (`VETERINARIO`) não escreve: só clínica e hospital.

## 8. Pronto quando

- [ ] Portal: menu, editor com autosave por `versao`, imagens, prévia, aceite, os 5 estados e a lista da clínica do DONO, sem calcular regra no navegador.
- [ ] CMS: fila, detalhe com selo e sinais, aprovar, devolver e arquivar.
- [ ] App e site: o selo "CRMV verificado", a clínica, as referências com aviso de saída, e os 2 tipos de aviso nos três `Record` + ícone (`audit:notificacao-rotas` verde).
- [ ] O roteiro da seção 7 passa de ponta a ponta.


## 9. Rodada de 28/11: o que muda no contrato (portal, CMS, site e app)

**API:** pasta `C:\TRABALHO\PetJourney\wt\artigos-pendencias` até o push. Specs: a dos artigos (Change Log de 28/11) e `docs/specs/2026/q4/q4-2/ongs-e-entrega-de-pet.md` (o aprovar do parceiro). Contrato: `contrato/openapi.json` (1 rota nova, 5 códigos novos, campos opcionais). Tudo aditivo: nenhum front publicado quebra; o que muda de comportamento está marcado com **Atenção**.

### 9.1 Portal (`petjourney-admin`)

1. **Caixa de aceite pela API (rota nova).** `GET /parceiro/portal/artigos/:id/aceite` (permissão `artigo.escrever`) devolve `{ versao, texto, versaoDoArtigo }`. O `texto` vem no idioma do pedido e cita o que vai a público **neste** artigo: nome, CRMV, clínica, a foto (se tem) e o contato com o valor ("o meu contato (WhatsApp (11) 99999-8888)"). Mostre o `texto` como está, no lugar do texto fixo da seção 2.1, passo 4.
   - No envio, mande `versao: versaoDoArtigo` e o campo novo `versaoDoAceite: versao`: `POST .../artigos/:id/enviar` com `{ versao, aceitaPublicarAutoria: true, versaoDoAceite }`.
   - 409 `ARTIGO_ACEITE_DESATUALIZADO` (`versaoAtual`): o texto mudou desde que a caixa abriu; busque o aceite de novo e mostre. 409 `ARTIGO_VERSAO_MUDOU`: a pessoa mexeu no contato ou na foto depois; recarregue o artigo e o aceite.
   - O portal antigo (sem `versaoDoAceite`) continua enviando; a API grava a versão de agora.
   - O artigo inteiro (`ArtigoDoAutorDto`) ganhou `aceiteVersao` (a versão aceita; nulo antes do envio ou em envio anterior a 28/11).
2. **Atenção: o teto de 10 abertos conta o "Em revisão".** `abertos` (no `GET .../artigos/autor`) e o 409 `ARTIGO_LIMITE_DE_RASCUNHOS` agora contam rascunho, devolvido **e em revisão**. Antes o retirar e o devolver passavam de 10. A copy do erro já diz isso.
3. **Atenção: a lista da clínica (DONO).** `GET .../artigos/da-clinica?status=ARQUIVADO` traz só o que **esteve no ar** (foi publicado e saiu). O rascunho que alguém da equipe descartou não aparece mais. `POST .../artigos/da-clinica/:id/arquivar` num rascunho, devolvido ou rascunho descartado da equipe dá **403** `OWNERSHIP_FORBIDDEN` (o mesmo do artigo de outra clínica); no que aparece na lista e não está publicado, segue 409 `ARTIGO_TRANSICAO_INVALIDA` com `status`.
4. **O filtro do texto ficou mais esperto** (mesmos `reason` da seção 2.3, nada novo para tratar): pega telefone com espaço, ponto ou asterisco entre os dígitos, dígito de largura total, `.pet`, `.pt`, `.mx` e as outras extensões, e link em Markdown `[texto](endereco)`. Texto clínico (doses `mg.kg`, datas com ponto, listas de números) continua passando.
5. **E-mail do autor mais estrito:** só letras sem acento, dígitos e `._%+-` antes do `@`. `ana@clínica.com` e `a@x.com?subject=` dão 400 `ARTIGO_CONTATO_INVALIDO` (`reason` `VALOR`).
6. Trocar ou tirar a foto do autor agora apaga o arquivo antigo do storage (se nenhum outro artigo da pessoa usar). Nada muda na tela.

### 9.2 CMS (`petjourney-cms`)

1. **Atenção: o formulário antigo não edita artigo de parceiro** (`PUT /artigo/:id`). No artigo de parceiro (tem `autorUsuarioId` ou `autoriaVerificada: true`) ele só muda `ativo`, `categoriaArtigoId` e `destaque`. Trocar nome, CRMV, contato, foto, texto, imagens, slug ou traduções dá 409 `ARTIGO_DE_PARCEIRO_EDICAO_BLOQUEADA` com `campos` (o que mudaria) e `permitidos`. O que chega igual ao gravado não conta, então o formulário inteiro reenviado sem mexer passa; mas o editor rico regrava o texto com HTML, e aí o `conteudo` conta. Arquivo (banner, galeria, foto) é recusado antes de subir.
   - **Hoje o CMS trata todo 409 do salvar como "slug em uso"** (`create/page.tsx`). Leia o `codigo` e mostre a `message` da API.
   - O melhor: para artigo de parceiro, abra a tela de revisão (`/admin/artigos-de-parceiros/:id`) e não o formulário; se quiser deixar o formulário para destaque e categoria, mande só esses campos.
2. **Atenção: `DELETE /artigo/:id` não apaga artigo de parceiro:** 409 `ARTIGO_DE_PARCEIRO_NAO_SE_APAGA`. Esconda "Excluir" nesse artigo; tirar do ar é **Arquivar** na revisão (`POST /admin/artigos-de-parceiros/:id/arquivar`).
3. **Destaque (card PJ-ZM3M8D).** Campo `destaque` no `POST /artigo` e no `PUT /artigo/:id` (multipart, `"true"` ou `"false"`; ausente no POST = `false`; ausente no PUT = mantém). Vale para artigo do CMS e de parceiro. Sem teto de destaques. A lista do admin (`GET /artigo`) já traz a coluna, e o filtro `?destaque=true` funciona para o admin também. Sugestão: um interruptor "Destaque na vitrine" no formulário e uma coluna na lista.
4. **Sinais de contato para o revisor.** O detalhe da revisão (`GET /admin/artigos-de-parceiros/:id`) ganhou `sinais.possivelContato`: até 10 `{ motivo, trecho }` com o que **parece** contato e o filtro deixou passar. `motivo`: `NUMERO_LONGO`, `NUMERO_POR_EXTENSO`, `DOMINIO_COM_PALAVRA` ("clinica.de"), `ENDERECO_DISFARCADO` ("ponto com", "arroba"), `PEDIDO_DE_CONTATO` ("me chama", "link na bio", "direct"). Mostre como os outros sinais (alerta, não bloqueia); a decisão é do revisor.
5. **O aprovar do parceiro amarra o que estava na tela** (`POST /parceiro/:id/auditoria/aprovar`). Mande no corpo, junto do `aprovarModos`, o que a fila mostrou: `{ cnpj: parceiro.cnpj, atualizadoEm: parceiro.updatedAt }` (os dois vêm em `GET /parceiro/auditoria/fila`).
   - 409 `PARCEIRO_MUDOU_DESDE_A_TELA` (`reason` `CNPJ` ou `CADASTRO`): o responsável mudou o cadastro depois que a fila carregou. Recarregue a fila, confira de novo e aprove.
   - **Enquanto o CMS não mandar o `atualizadoEm`:** se o responsável trocou o CNPJ, as categorias ou o CRMV há menos de 15 minutos, 409 `PARCEIRO_ALTERADO_HA_POUCO` com `liberaEm` (ISO). Mostre "o cadastro mudou há pouco: confira e aprove depois de HH:MM". Com o `atualizadoEm` no corpo, não há espera.
   - **ONG:** só aprova com o CNPJ de agora consultado na Receita. A API consulta na hora; se a Receita não achar ou não responder, 409 `PARCEIRO_CNPJ_NAO_CONSULTADO` (`reason` `NAO_ENCONTRADO` ou `FALHOU`, o CMS já mostra "Reconsultar CNPJ"); sem CNPJ, 400 `PARCEIRO_CNPJ_OBRIGATORIO` (`faltando`).
6. **Revogar identidade e excluir parceiro tiram os artigos do ar.** Revogar a identidade arquiva os artigos **publicados** da pessoa (em todas as clínicas); excluir o parceiro arquiva o publicado, o em revisão e o devolvido da clínica. Os dois gravam o admin como quem arquivou e um motivo fixo. A resposta das rotas não muda; vale um aviso na caixa de confirmação ("os artigos publicados por esta pessoa saem do app e do site").
7. **Ex-membro da equipe** que pede para tirar um artigo do ar: o admin arquiva pela tela de revisão (a pessoa já não entra no portal da clínica).

### 9.3 Site (`petjourney-web`) e app (`petjourney-app`)

1. **`destaque` na resposta pública** de `GET /artigo` e `GET /artigo/:idOuSlug` (`true`/`false`). Filtro novo `GET /artigo?destaque=true` (público, sem login; valor fora de `true`/`false` dá 400). A seção "Destaques" do site (`ArtigosDestaqueSection`, hoje `page=1&limit=3`) pode passar a pedir `destaque=true&limit=3` e, se vier vazio, cair na lista normal.
2. **Atenção: no máximo 20 por página no público.** `limit` acima de 20 devolve 20 (sem 400); o `meta.limit` diz quanto valeu e o `meta.totalPages` é calculado com ele. Site e app pedem 3, 4, 6 e 9 hoje: nada muda.
3. Artigo de quem encerrou a conta, ou cujo selo foi revogado, sai do ar: o detalhe passa a dar 404 como qualquer artigo arquivado.

### 9.4 Erros novos (todos com `codigo`, `message` nos 6 idiomas)

| Código | HTTP | Extra | Quando |
|---|---|---|---|
| `ARTIGO_ACEITE_DESATUALIZADO` | 409 | `versaoAtual` | portal: o texto do aceite mudou desde que a caixa abriu |
| `ARTIGO_DE_PARCEIRO_EDICAO_BLOQUEADA` | 409 | `campos`, `permitidos` | CMS: o formulário antigo tentou mudar o que não pode no artigo de parceiro |
| `ARTIGO_DE_PARCEIRO_NAO_SE_APAGA` | 409 | `status` | CMS: `DELETE /artigo/:id` em artigo de parceiro |
| `PARCEIRO_MUDOU_DESDE_A_TELA` | 409 | `reason` (`CNPJ`, `CADASTRO`) | CMS: o aprovar com o que a tela mostrou, e o cadastro mudou |
| `PARCEIRO_ALTERADO_HA_POUCO` | 409 | `liberaEm` | CMS: o aprovar sem `atualizadoEm` até 15 minutos depois da troca feita pelo responsável |

Reaproveitados: `OWNERSHIP_FORBIDDEN` (agora também para o DONO no rascunho da equipe), `ARTIGO_LIMITE_DE_RASCUNHOS` (copy nova), `PARCEIRO_CNPJ_NAO_CONSULTADO` e `PARCEIRO_CNPJ_OBRIGATORIO` (agora também na ONG, com a chave desligada).

### 9.5 Roteiro de teste, com "Esperado:"

**Contas (dev):** `portal-demo@petjourney.test`, senha `Teste@123` (DONO e veterinária com selo); um SystemAdmin para o CMS.

1. **Aceite.** No portal, abra "Enviar" num artigo com contato WhatsApp. Esperado: a caixa mostra o texto da API com o nome, o CRMV, a clínica e "WhatsApp (11) 9...". Envie. Esperado: Em revisão; o artigo traz `aceiteVersao`.
2. **Descartado.** Crie um rascunho e descarte. Como DONO, filtre "Arquivados" na lista da clínica. Esperado: o rascunho descartado não aparece; um artigo publicado e depois tirado do ar aparece.
3. **Formulário antigo.** No CMS, abra um artigo de parceiro publicado no formulário antigo, troque o nome do veterinário e salve. Esperado: erro "Este artigo é de um parceiro: por este formulário só mudam a categoria, o destaque e o ativo..." (não "slug em uso"). Marque só o destaque e salve. Esperado: salva.
4. **Excluir.** No CMS, tente excluir o artigo de parceiro. Esperado: erro "Artigo de parceiro não se apaga. Para tirar do ar, use Arquivar na fila de revisão."
5. **Destaque no site.** Marque um artigo do CMS como destaque. `GET /artigo?destaque=true` (sem login). Esperado: só ele, com `"destaque": true`.
6. **Aprovar com a tela velha.** Deixe um parceiro PENDENTE aberto na fila; pelo portal, como o responsável, troque o CNPJ; no CMS, aprove sem recarregar. Esperado (CMS novo): "O cadastro deste parceiro mudou depois que a tela foi carregada"; recarregue e aprove. Esperado (CMS de hoje): "...mudou o CNPJ, as categorias ou o CRMV há menos de 15 minutos"; depois de 15 minutos aprova.
7. **ONG.** Aprove uma ONG com CNPJ inventado. Esperado: "Não conseguimos consultar o CNPJ deste parceiro na Receita agora" e o parceiro segue pendente.
8. **Conta encerrada.** Uma veterinária com artigo publicado exclui a conta pelo app. Esperado: o artigo some do app e do site (404 no detalhe) e, no CMS, aparece Arquivado com "Retirado do ar: o autor encerrou a conta."

**Não é bug:**
- Aprovar ONG no dev pede um CNPJ que a Receita conhece (o inventado nunca é consultado).
- O CMS de hoje espera 15 minutos para aprovar depois de o responsável trocar CNPJ, categoria ou CRMV; some quando o CMS mandar o `atualizadoEm`.
- O formulário antigo recusa o artigo de parceiro mesmo sem mudança visível: o editor rico regravou o texto com HTML.
- A lista pública devolve 20 mesmo pedindo mais.

### 9.6 Pronto quando

- [ ] Portal: a caixa de aceite usa `GET :id/aceite` e manda `versaoDoAceite`; o 409 do aceite recarrega.
- [ ] CMS: o aprovar manda `cnpj` e `atualizadoEm`; o formulário antigo lê o `codigo` (sem "slug em uso" falso) e não oferece excluir artigo de parceiro; o interruptor de destaque; `sinais.possivelContato` na revisão.
- [ ] CMS: o "Conferi o CNPJ à mão" no 409 `PARCEIRO_CNPJ_NAO_CONSULTADO`, com o motivo obrigatório, o protocolo CNP na resposta e o selo na fila (topo do guia e seção 9.7).
- [ ] Site: a seção de destaques usa `?destaque=true` (com a lista normal de reserva).

### 9.7 Rodada de correção de 28/11 (segundo commit): autofill, cópia da autoria, aprovar e sinais

**API:** mesma pasta, commit novo depois do 3e2b6155. Contrato: 3 campos opcionais no corpo do aprovar, 1 código novo, 2 campos novos no parceiro (`cnpjConferidoEm`, `cnpjConferidoPorId`). Tudo aditivo.

**CMS (`petjourney-cms`):**

1. **Atenção: o autofill de autoria (`GET /artigo/vet-autores`) só oferece os artigos da casa.** A veterinária que escreve pelo portal não aparece mais na lista. Antes, escolher ela copiava nome, CRMV, foto e o WhatsApp pessoal para o artigo do CMS, e a cópia ficava no ar quando ela encerrava a conta. Nada muda na tela além da lista mais curta.
2. **Atenção: a exclusão da conta e a revogação da identidade limpam a cópia.** O artigo do CMS com o mesmo CRMV ou o mesmo contato da pessoa perde a foto, o contato, o nome e o CRMV. O artigo **continua no ar**, sem autor (o texto é da casa). No CMS ele aparece com a autoria vazia; o admin pode preencher outra.
3. **O aprovar não entra mais em laço com a Receita fora.** A consulta do CNPJ que o próprio aprovar faz muda o `updatedAt` do parceiro. Antes, isso virava 409 `PARCEIRO_MUDOU_DESDE_A_TELA` no primeiro clique da ONG. Agora o `atualizadoEm` da tela só é recusado quando o **responsável** trocou o CNPJ, as categorias ou o CRMV depois dele (a re-submissão do rejeitado também conta). Com a Receita fora, o aprovar segue dando `PARCEIRO_CNPJ_NAO_CONSULTADO` até alguém usar o "CNPJ conferido à mão" (topo do guia).
4. **Mais sinais de contato na revisão** (mesmos `motivo`, nada novo para tratar). `NUMERO_LONGO` agora pega o telefone com barra, vírgula, dois pontos, quebra de linha ou 4 espaços entre os dígitos. `DOMINIO_COM_PALAVRA` pega:
   - a extensão em maiúscula (`CLINICA.COM`);
   - o ponto com espaço (`clinica . com`) ou entre colchetes (`clinica[.]com`, `clinica(.)com`);
   - a letra cirílica ou grega no domínio e o dígito no lugar da letra (`cl1n1ca.c0m`).

   O nome de canal disfarçado (`1nst4gram`, `wh4ts4pp`, `instagram` com o "i" cirílico) vem como `ENDERECO_DISFARCADO`. O trecho mostra o texto como está no artigo: a letra de outro alfabeto parece a latina.

**Site e app:** o detalhe do artigo (`GET /artigo/:idOuSlug`) agora fica no máximo 1 minuto no cache da API (antes, 5). O artigo tirado do ar some de todas as cópias da API em até 1 minuto. Nada muda no contrato.

**Erro novo:**

| Código | HTTP | Extra | Quando |
|---|---|---|---|
| `PARCEIRO_CONFERENCIA_MANUAL_INCOMPLETA` | 400 | `faltando` (`cnpj`, `motivoCnpjConferidoAMao`) | CMS: o "CNPJ conferido à mão" sem o número da tela ou sem o motivo |

`PARCEIRO_CNPJ_NAO_CONSULTADO` ganhou a frase "ou aprove com o CNPJ conferido à mão, dizendo como conferiu" na `message`.

**Roteiro de teste, com "Esperado:"** (SystemAdmin no CMS de dev):

1. **Autofill.** No formulário de artigo do CMS, abra a lista de autores. Esperado: só autores de artigos do CMS; nenhuma veterinária que escreveu pelo portal.
2. **Conta encerrada com cópia.** Num artigo do CMS, preencha à mão o CRMV (`CRMV-SP` e o número) de uma veterinária do portal com artigo publicado. Faça a veterinária excluir a conta pelo app. Esperado: o artigo do CMS segue publicado, sem nome, CRMV, foto e contato; o artigo dela aparece Arquivado.
3. **ONG com a Receita sem o CNPJ.** Aprove uma ONG de CNPJ inventado (válido no dígito) duas vezes seguidas, sem recarregar. Esperado: as duas vezes "Não conseguimos consultar o CNPJ...", nunca "O cadastro deste parceiro mudou depois que a tela foi carregada". Use "Conferi o CNPJ à mão" com o motivo. Esperado: aprovado; a resposta traz `protocoloCnpjConferido` `CNP-...`; a fila mostra o selo.
4. **Pedido incompleto.** Clique "Conferi o CNPJ à mão" e envie o motivo vazio. Esperado: 400 "Para aprovar com o CNPJ conferido à mão, mande o CNPJ que você conferiu e o motivo (de 5 a 500 caracteres)."
5. **Sinal.** Num artigo de parceiro em revisão com "Agende pelo 11/99999/8888" no texto (o portal aceita), abra o detalhe. Esperado: `possivelContato` com `NUMERO_LONGO` e o trecho `11/99999/8888`.

**Não é bug:**
- A veterinária do portal não aparece no autofill do CMS (de propósito).
- O artigo do CMS fica sem autor depois que a veterinária com o mesmo CRMV ou contato encerra a conta ou perde a identidade: a LGPD manda tirar o dado dela, e o texto é da casa.
- Com a Receita respondendo, o "CNPJ conferido à mão" é ignorado e a aprovação sai sem protocolo CNP.
- `possivelContato` mostra `clinica.com` "normal" num artigo que o filtro deixou passar: o trecho tem uma letra de outro alfabeto.
