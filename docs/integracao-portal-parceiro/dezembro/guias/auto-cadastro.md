# O estabelecimento se cadastra e usa na hora (auto-cadastro)

Spec: `docs/specs/2026/q4/q4-3/auto-cadastro-do-parceiro.md`. Achados: `SEG-2026-12-10-CNPJ-SEGURADO-POR-TERCEIRO` (corrigido), `SEG-2026-12-10-CADASTRO-PELO-PROXY-DO-SITE` (aberto: depende do site), `SEG-2026-12-10-PROPOSTA-DE-PARCEIRO-NAO-VERIFICADO` (corrigido), `SEG-2026-12-10-QR-DA-CARTEIRINHA-SEM-BALCAO` (corrigido), `SEG-2026-12-10-UPLOAD-SEM-TETO-POR-CONTA` (corrigido).

> **Revisado em 10/12, depois da auditoria:** a verificação agora é **só a identidade do dono aprovada** (ou o credenciamento por uma pessoa). O CNPJ ativo não verifica mais; `comoResolver` é sempre `IDENTIDADE`. Toda proposta de vínculo ao app (e-mail, link, código, **QR da carteirinha** e **acesso temporário**) também exige a verificação. Acima do teto do dia, o cadastro nasce `PENDENTE`. Upload sem confiança tem teto de 200 MB por dia no portal, e toda conta tem 300 MB por dia nos uploads do app. O site precisa chamar o cadastro direto do navegador (seção do site).

## O que muda, em linguagem simples

Decisão do Nicolas (10/12/2026): **qualquer estabelecimento se cadastra e usa a PetJourney na hora**, sem esperar a nossa aprovação. A clínica cadastra a equipe, os pacientes e a agenda no mesmo minuto em que termina o cadastro.

Só duas coisas continuam com a equipe PetJourney:

- os programas **afiliado** (indicação com participação) e **participativo** (divulgação em redes): pedidos no cadastro, ficam "em análise" até o admin aprovar, como hoje;
- a **receita** e os outros atos com selo continuam exigindo o CRMV conferido de quem assina (nada muda nisso).

E uma coisa nova: para **aparecer ao público** (página pública e endereço, busca de clínicas do app, agendamento e reserva online, ficha de emergência, adoção da ONG) **e para propor a ligação ao app por qualquer caminho (e-mail, link, código, QR da carteirinha, acesso temporário)**, o estabelecimento precisa estar **verificado**: a **identidade do dono aprovada** (ou ter sido aprovado por alguém da PetJourney, como todo parceiro de antes). O CNPJ ativo na Receita **não basta**: ele prova que a empresa existe, não que quem se cadastrou é dela. Dentro do portal nada depende disso.

O cadastro agora pede o que a categoria exige **na hora**: clínica, farmácia e ONG precisam do CNPJ; o veterinário autônomo precisa do CRMV.

O aceite dos **termos do parceiro** passa a ser registrado, com versão.

## App (petjourney-app)

### Cadastro do estabelecimento

1. Antes do formulário, leia a versão dos termos: `GET /parceiro/termos` (pública, sem login) devolve `{ versao, url }`. Mostre o link `url` ("Termos do parceiro") e um aceite obrigatório na tela.
2. Mande o aceite junto: `POST /parceiro/portal/cadastro` com `aceiteDosTermos: { versao }` (a versão que a tela mostrou). Sem o campo o cadastro **também funciona** (é o app antigo), mas o parceiro fica com os termos pendentes.
3. Clínica (`CLINICA_VETERINARIA`), farmácia (`FARMACIA`) e ONG (`ONG`) em **qualquer** posição da lista de categorias: o CNPJ é obrigatório no formulário. Veterinário autônomo (`VETERINARIO`): o CRMV é obrigatório.
4. A resposta (201) mudou:

| Campo | Antes | Agora |
|---|---|---|
| `statusAuditoria` | `PENDENTE` | **`APROVADO`**; **`PENDENTE`** só quando o dia passou do teto de cadastros da plataforma (300): o cadastro entra na fila de antes |
| `credenciadoAutomaticamenteEm` | | **novo**: a hora do credenciamento; `null` no `PENDENTE` |
| `programasSolicitados` | os programas pedidos | igual (legado) |
| `programasEmAnalise` | | **novo**: os mesmos programas, que seguem com o admin |
| `termos` | | **novo**: `{ versaoAtual, aceita }` |
| `access_token` | token novo com o perfil de parceiro | igual: troque o token e vá **direto ao portal** |

5. Com `statusAuditoria: 'APROVADO'`, **não mostre mais a tela "aguardando aprovação"** (`/screens/parceiro/aguardando-aprovacao`): vá direto ao portal do parceiro. Com **`'PENDENTE'`** (o teto do dia da plataforma), mostre a tela "aguardando aprovação" de sempre: o app antigo já faz isso, e o aviso que chega é o `PARCEIRO_CADASTRO_RECEBIDO`. Se `programasEmAnalise` não estiver vazio, mostre "O programa de afiliado está em análise. Avisamos quando sair a decisão."
6. `ParceiroAuditBanner` e `ParceiroStatusPanel`: "em análise" só para `statusAuditoria === 'PENDENTE'` (legado). Para os programas, use `GET /parceiro/portal/status` (`afiliado.status`, `participativo.status`), como hoje.

### Erros do cadastro

| Status | Código | Quando | O que mostrar |
|---|---|---|---|
| 400 | `PARCEIRO_CNPJ_OBRIGATORIO` | clínica, farmácia ou ONG sem CNPJ; o corpo traz `faltando` (lista de códigos) | marque o campo CNPJ |
| 400 | `PARCEIRO_CRMV_OBRIGATORIO` | veterinário autônomo sem CRMV; `faltando` | marque o campo CRMV |
| 400 | `CNPJ_INVALIDO` | dígito verificador errado | "CNPJ inválido" |
| 409 | `PARCEIRO_CADASTRO_JA_EXISTE`, `PARCEIRO_CADASTRO_SUSPENSO`, `PARCEIRO_CADASTRO_NOME_EM_USO`, `PARCEIRO_CADASTRO_CNPJ_EM_USO` | como antes | como antes |
| 429 | `PARCEIRO_CADASTRO_TAXA_EXCEDIDA` (**novo**), `janela: USUARIO`, `tenteDeNovoEmSegundos` | 3 tentativas por conta por dia (o teto da plataforma não dá mais 429: o cadastro nasce `PENDENTE`) | a `message` da API; não tente sozinho em laço |
| 429 | `TAXA_PUBLICA_EXCEDIDA`, com `Retry-After` | 5 cadastros por dia da mesma rede (o formulário inválido, 400, não conta) | a `message` da API |

### Convite da clínica (vínculo)

- `GET /tutor/clinica/vinculos-propostos` e o detalhe: o convite de estabelecimento **não verificado** não aparece (a lista vem sem ele; o detalhe, o resgate e a resposta dão o 404 de sempre, `PROPOSTA_NAO_ENCONTRADA`). A prévia pública (`POST /public/vinculo-clinico/previa`) devolve `situacao: 'INDISPONIVEL'`. Nada a mudar no app: são as respostas que ele já trata.
- Campo novo **`clinica.razaoSocial`** (string ou `null`) na lista, no detalhe, em `GET /tutor/clinica/clinicas` e na prévia: a razão social da Receita, quando o CNPJ foi consultado **e o estabelecimento é verificado** (do não verificado vem `null`). Mostre embaixo do nome ("Razão social: ...") para a pessoa conferir com quem está falando; com `null`, não mostre a linha.
- A proposta de estabelecimento **não verificado** não chega por canal nenhum (o QR da carteirinha e o acesso temporário também): nada a mudar no app.

### Envio de arquivos (teto novo da conta)

- Toda tela que envia arquivo pela conta (foto do pet e do perfil, documentos, foto do diário, foto da pré-consulta, anexo da consulta, leitura de receita e de vacina): a conta envia até **300 MB por dia**. Passou: **429 `CONTA_UPLOAD_TETO_DIARIO`** (código novo, com `limiteMb: 300`, `tenteDeNovoEmSegundos` e `Retry-After`), antes de o arquivo subir. Mostre a `message` da API ("Esta conta chegou ao limite de arquivos enviados hoje..."); não tente de novo em laço.
- O **site** (página do prestador, `prestador/acesso/:codigo/anotacoes`): os anexos contam no limite da conta de quem compartilhou. O 429 é o mesmo código; mostre a `message`.

### Aviso (push e e-mail)

O cadastro manda o **`PARCEIRO_APROVADO`** que já existe (mesma rota no app, `/screens/account-switch`). Os `dados` ganham `automatico: true` e, quando houver, `programasEmAnalise: ['afiliado' | 'participativo']`. **Nenhum tipo novo**: nada a mudar em `rotas-notificacao.ts`. O `PARCEIRO_CADASTRO_RECEBIDO` só sai no cadastro que nasce `PENDENTE` (o teto do dia), com a rota de sempre.

## Portal do parceiro (petjourney-admin)

### `GET /parceiro/portal/eu` (campos novos)

```json
{
  "termos": { "versaoAtual": "2026-12-10", "url": "https://petjourney.health/termos-do-parceiro", "aceita": false, "aceitoEm": null },
  "verificado": { "ok": false, "comoResolver": "IDENTIDADE" }
}
```

- **Termos:** com `aceita: false`, mostre um aviso fixo no topo para o **DONO** ("Leia e aceite os termos do parceiro") com o link `url` e o botão "Aceitar", que chama `POST /parceiro/portal/termos/aceitar` com `{ "versao": termos.versaoAtual }`. Resposta 200 `{ versaoAtual, url, aceita: true, aceitoEm }`. Aceitar de novo a mesma versão é idempotente (devolve o primeiro aceite). Outros papéis veem o aviso sem o botão. **Nada é bloqueado** por termos pendentes nesta versão.
- **Verificação:** com `ok: false`, mostre um aviso na área do estabelecimento: "Para aparecer ao público e convidar clientes, envie a identidade do dono em Minha identidade". `comoResolver` é sempre `IDENTIDADE` (o valor `CNPJ` não existe mais; o CNPJ ativo não verifica).
- O resto do portal (pacientes, agenda, prontuário, internação, estoque, hotel, financeiro) funciona com `ok: false`.

### Estabelecimento (`GET /parceiro/portal/estabelecimento`)

- `pendenciasParaPublicar` ganha **`VERIFICACAO`** (opera, mas falta a identidade do dono). `APROVACAO` fica só para o parceiro que não opera (suspenso, pendente antigo).
- Campo novo `verificacao: { ok, comoResolver }` (o mesmo do `/eu`).
- `visivelPublicamente` agora exige a verificação.
- Sem a verificação, salvar o perfil **não reserva o endereço** (`slug` continua `null`); `PUT .../slug` e `POST .../publicar` respondem **409 `PARCEIRO_NAO_VERIFICADO`** com `faltando: ['VERIFICACAO']` e `comoResolver`. Mostre o mesmo aviso da verificação.

### Cadastro (`PATCH /parceiro/portal/cadastro`)

- O DONO **acrescenta sozinho** `CLINICA_VETERINARIA`, `VETERINARIO` e `HOTEL_CRECHE`: o módulo liga na hora. O `409 PARCEIRO_CATEGORIA_PELO_SUPORTE` **não sai mais** (a chave fica no catálogo). Continua o 409 `PARCEIRO_CATEGORIA_EXIGE_CNPJ` / `_EXIGE_CRMV` se faltar o CNPJ ou o CRMV no mesmo PATCH.
- A **ONG** continua pelo suporte (`409 ONG_CATEGORIA_PELO_SUPORTE`, `ONG_CNPJ_TROCA_PELO_SUPORTE`).
- O passo TIPO do onboarding pode oferecer Clínica e Hotel ao dono.

### Equipe e vínculo (tetos novos, mesmos códigos)

- `POST /parceiro/portal/equipe/convites` (e reenviar, promover): **429 `CONVITE_LIMITE_DIARIO`** com `escopo: 'PARCEIRO'` e `limite` (5 por dia até um dono ter a identidade aprovada ou o admin aprovar; 30 depois) ou `escopo: 'PLATAFORMA'` (500 por dia somando os parceiros ainda sem identidade; o de confiança não entra nesse teto). Mostre a `message` e o `limite`.
- **Ligar ao app, todos os caminhos**: convite (`POST /parceiro/portal/clientes/:clienteId/propostas-de-vinculo`, canais `EMAIL`, `LINK` e `CODIGO`), **QR da carteirinha** (`POST /parceiro/portal/vinculos/por-qr`) e **acesso temporário** (`POST /parceiro/portal/compartilhamentos/:id/propor-vinculo`). Sem a verificação, os três respondem **409 `PARCEIRO_NAO_VERIFICADO`** com `faltando: ['VERIFICACAO']` e `comoResolver: 'IDENTIDADE'`, sem `alternativa` (não existe hoje um caminho em que o cliente lê um QR fixo da clínica). Com `verificado.ok: false`, troque a gaveta "Ligar ao app" inteira pelo aviso: "Para ligar clientes ao app, envie a identidade do dono em Minha identidade". O resto da ficha do paciente funciona normalmente.

### Upload de arquivos (teto novo)

- Toda rota de upload do portal (fotos do hotel, documentos e anexos clínicos, boletim, foto do paciente, comprovantes do financeiro, anexo do suporte, artigos, compartilhamentos, leitura de receita, importação, voz da anamnese, fotos da ONG): o estabelecimento **sem a identidade do dono aprovada** envia até **200 MB por dia**. Passou: **429 `PARCEIRO_UPLOAD_TETO_DIARIO`** (código novo, com `limiteMb: 200`, `tenteDeNovoEmSegundos` e `Retry-After`), antes de o arquivo subir. Mostre a `message` (ela diz que a identidade do dono tira o limite). O envio da **identidade** não conta.

### Ninguém mais espera aprovação

- `GET /parceiro/portal/status`: `podeOperar: true` desde o cadastro; `afiliado.podeSolicitar` e `participativo.podeSolicitar` já valem.
- `GET /parceiro/portal/indicacao`: sem afiliado ativo, `podeIndicar: false`, sem código nem QR (como hoje). `GET .../indicacao/metricas` responde 409 até o afiliado ser aprovado.

## CMS (petjourney-cms)

### A fila vira revisão a posteriori (`partner-audits`)

- `GET /parceiro?page=&credenciamento=AUTOMATICO` (mais novo primeiro): quem entrou sem ninguém olhar. Cada linha ganha `credenciadoAutomaticamenteEm` e `cnpjRazaoSocial` (a razão social da Receita) ao lado de `cnpjSituacao`. `credenciamento=PESSOA` lista o resto.
- A ação da revisão é **suspender** (`POST /parceiro/:id/auditoria/suspender`, com motivo). **Reativar** é o `POST /parceiro/:id/auditoria/aprovar` (também aprova o pendente antigo). `rejeitar` só vale para o pendente antigo.
- **Disputa de CNPJ ou de nome** (alguém cadastrou o CNPJ de uma clínica de verdade): limpe o `cnpj` do impostor com `PATCH /parceiro/:id` (`{ "cnpj": "" }`) e suspenda. A exclusão sozinha não libera o CNPJ.
- `POST /parceiro` (criar pelo admin) agora nasce **APROVADO** pelo admin que criou.

### Programas (`partner-mode-requests`, a fila principal)

`POST /parceiro/:id/modos/:modo/aprovar` passou a conferir o que o antigo aprovar do credenciamento conferia, com os mesmos códigos e o `faltando` (mostre a lista inteira):

| Status | Código | O que falta |
|---|---|---|
| 400 | `PARCEIRO_IDENTIDADE_DO_DONO_PENDENTE` | um dono com a identidade aprovada |
| 400 | `PARCEIRO_CNPJ_OBRIGATORIO` / `PARCEIRO_CRMV_OBRIGATORIO` | o CNPJ (clínica, farmácia, ONG) ou o CRMV (veterinário autônomo) |
| 400 | `PARCEIRO_CNPJ_INATIVO` (com `situacao`) | o CNPJ está baixado, inapto ou nulo |
| 409 | `PARCEIRO_CNPJ_NAO_CONSULTADO` | a Receita não confirmou: o admin confere à mão |
| 409 | `PARCEIRO_MUDOU_DESDE_A_TELA` / `PARCEIRO_ALTERADO_HA_POUCO` | o dono mudou o CNPJ, as categorias ou o CRMV |
| 409 | `PARCEIRO_MODO_CREDENCIAMENTO_PENDENTE` / `PARCEIRO_MODO_TRANSICAO_INVALIDA` | como antes |

O corpo **opcional** é o mesmo do aprovar do credenciamento (sem `aprovarModos`): `cnpj` e `atualizadoEm` que a tela mostrou, e `cnpjConferidoAMao` + `motivoCnpjConferidoAMao` para a conferência à mão (protocolo CNP; a resposta traz `protocoloCnpjConferido`). Sem corpo, como o CMS de hoje, continua valendo. A cascata (`aprovarModos` no aprovar do credenciamento) confere o mesmo quando um modo pedido está SOLICITADO.

## Site (petjourney-web)

### O cadastro de parceiro direto do navegador (achado ALTO, prazo 17/12)

Hoje o cadastro de parceiro pelo site passa pelo proxy do Next: a API vê o IP do **servidor do site**, e o limite de 5 cadastros por dia por rede vira um só para o site inteiro (um robô esgota e ninguém mais se cadastra pelo site no dia). A correção é o site chamar **`POST /parceiro/portal/cadastro` direto do navegador**, com o token do usuário, usando o `API_PUBLICA_URL` / `apiFetch` que o `next.config.ts` do site já suporta (o mesmo caminho das rotas públicas que já vão direto). Nada muda no corpo nem na resposta. Pronto quando a rota sair do proxy (o achado `SEG-2026-12-10-CADASTRO-PELO-PROXY-DO-SITE` fecha).

### Termos

Publicar a cláusula dos termos do parceiro (seção 4.4 do parecer de 30/10) em **`https://petjourney.health/termos-do-parceiro`**. A versão é a data `2026-12-10`; versão nova do texto: avise a API (troca a constante `TERMOS_DO_PARCEIRO`) e todos voltam a ver `aceita: false`.

## Pronto quando

- App: o envio de arquivo acima de 300 MB no dia mostra a `message` do 429 `CONTA_UPLOAD_TETO_DIARIO`; a razão social não aparece na proposta nem em "Minhas clínicas" de estabelecimento não verificado.
- App: conta nova cadastra uma clínica com CNPJ e vai direto ao portal, com a Clínica ativa; sem CNPJ, o campo fica marcado (400); o afiliado pedido aparece "em análise"; o aceite dos termos vai no cadastro.
- Portal: o aviso dos termos some depois do "Aceitar"; o aviso da verificação aparece e some quando a identidade do dono é aprovada (o CNPJ ativo não tira o aviso); publicar e convidar por e-mail, link ou código sem a verificação mostram o aviso (409); o QR da carteirinha e o acesso temporário também mostram o aviso (409); o upload acima de 200 MB no dia mostra a mensagem do 429; o dono acrescenta Hotel pelo cadastro e o menu do hotel aparece.
- CMS: a tela de revisão lista `credenciamento=AUTOMATICO` com a razão social; suspender e reativar funcionam; a aprovação do afiliado mostra a lista `faltando` quando falta a identidade do dono.
- Site: a página `/termos-do-parceiro` no ar.
