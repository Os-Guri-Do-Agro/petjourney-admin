# Ajuda, tour e suporte no portal

**Para:** o Luís e o agente dele, nos repos `petjourney-admin` (portal do parceiro) e `petjourney-cms` (CMS). Uma linha para o `petjourney-app` no fim.
**Spec:** `docs/specs/2026/q4/q4-3/ajuda-tour-e-suporte.md` (decisões D1 a D24).
**Contrato:** `contrato/openapi.json` (tags `parceiro-portal` e `admin`). Os tipos vêm de lá.

## Em uma frase

A clínica aprende o portal sem sair dele: cada tela tem os seus artigos de ajuda, o primeiro acesso mostra um tour curto do papel da pessoa, e quem precisa de ajuda abre um chamado com protocolo **SUP**, que o suporte da PetJourney responde pelo CMS.

---

## Parte 1: portal (`petjourney-admin`)

Todas as rotas são de quem está logado e é membro ativo da clínica. Quem tem mais de uma clínica manda `?parceiroId=` (como no resto do portal). Nenhuma delas pede permissão da matriz, com uma exceção: ver os chamados de **toda** a clínica pede `suporte.gerir` (DONO e GESTOR). O `GET /parceiro/portal/eu` já traz `suporte.gerir` em `permissoes` para quem tem.

### 1.1 O botão de ajuda (em toda tela)

**O que a tela faz:** um botão fixo (sugestão: canto superior, ícone de interrogação, `data-tour="botao-ajuda"`) abre um painel lateral com:
- **os artigos desta tela**;
- **uma busca**;
- **"Falar com o suporte"**, que abre o formulário do chamado já com a tela preenchida;
- **"Rever o tour"**.

**Para quem implementa:**
- Cada rota do portal tem uma **chave de tela** (tabela 1.6). O painel chama `GET /parceiro/portal/ajuda/artigos?tela=<chave>`.
- A busca chama `GET /parceiro/portal/ajuda/artigos?busca=<texto>`, com espera de digitação de 300 ms e só a partir de 2 letras.
- Sem `tela` e sem `busca`, a rota devolve a central inteira (o que a pessoa pode ler, na ordem do CMS). Isso serve para a página "Central de ajuda" (`/ajuda`).
- O retorno é `{ itens: [{ id, slug, titulo, resumo, telas }] }`, já no idioma do `Accept-Language`. `limit` vai até 50; o padrão é 20.
- A lista **vazia é normal**: nem toda tela tem artigo, e chave desconhecida devolve vazio, sem erro. Mostre a busca e o "Falar com o suporte".

### 1.2 O artigo

`GET /parceiro/portal/ajuda/artigos/:slug` devolve `{ id, slug, titulo, resumo, blocos, telas, atualizadoEm, meuVoto }`.

**O texto chega em blocos, nunca em HTML. Não use `v-html` em nenhum lugar desta feature.** Desenhe cada bloco com um componente e cada `texto` como texto:

| `tipo` | Campos | Como desenhar |
|---|---|---|
| `titulo` | `nivel` (2 ou 3), `trechos` | `<h2>` ou `<h3>` |
| `paragrafo` | `trechos` | `<p>` |
| `lista` | `ordenada`, `itens` (lista de `trechos`) | `<ol>` ou `<ul>`, um `<li>` por item |
| `destaque` | `trechos` | caixa de dica (fundo suave, ícone de lâmpada) |
| `imagem` | `imagemId`, `alt`, `url` | `<img :src="url" :alt="alt">`, largura 100%, com zoom no clique |

Cada **trecho** é `{ texto, negrito?, italico?, codigo?, link? }`. As marcas se somam: `negrito` vira `<strong>`, `italico` vira `<em>` e `codigo` vira `<code>`. O `link.tipo` diz o que fazer:
- `externo` (`link.url`, sempre `https`): abre em nova aba com `rel="noopener noreferrer"`;
- `portal` (`link.caminho`, ex. `/clinica/agenda`): `router.push`;
- `ajuda` (`link.slug`): abre o outro artigo no mesmo painel.

**"Isso ajudou?"** fica no fim do artigo, com dois botões. Mande `PUT /parceiro/portal/ajuda/artigos/:slug/voto` com `{ "util": true }` ou `false`. A pessoa pode trocar o voto (vale o último). O `meuVoto` do GET diz qual botão já vem marcado (`true`, `false` ou `null`). Depois do "não", ofereça "Falar com o suporte".

**Link antigo:** um artigo despublicado (ou que não é para o papel da pessoa, ou que não existe) responde **404 `AJUDA_ARTIGO_INDISPONIVEL`**. Mostre "Este artigo não está mais disponível" (a `message` do erro já vem no idioma) e a busca. O endereço é `/ajuda/<slug>`, e o slug nunca muda depois de publicado.

### 1.3 O tour do primeiro acesso

**O que faz:** na primeira vez em que a pessoa entra, um tour curto, de 2 a 4 balões, aponta para as partes do portal do papel dela. Ela pode pular a qualquer momento. Quem tem dois papéis vê um tour por papel, um depois do outro.

**Para quem implementa:**
1. Ao abrir o portal (depois do `eu`), chame `GET /parceiro/portal/ajuda/tours`. A resposta traz `{ parceiroId, tours: [{ chave, titulo, versao, estado, versaoVista, mostrarAgora, passos: [{ chave, tela, ancora, titulo, texto }] }] }`, já na ordem e no idioma.
2. Mostre sozinho **o primeiro tour com `mostrarAgora: true`**. Para cada passo: navegue até a tela do passo (`tela`, tabela 1.6), espere o elemento `[data-tour="<ancora>"]` aparecer (até 3 s; sem ele, pule o passo) e mostre o balão com `titulo` e `texto`.
3. Grave o resultado com `PUT /parceiro/portal/ajuda/tours/:chave`, no corpo `{ "estado": "CONCLUIDO" | "PULADO" | "VISTO", "versao": <a versao do GET> }`:
   - `CONCLUIDO`: chegou ao último passo;
   - `PULADO`: clicou em "Pular";
   - `VISTO`: fechou o navegador ou saiu no meio (mande ao sair da tela).
4. Depois de gravar, se houver outro tour com `mostrarAgora`, pergunte "Quer ver o que muda para Veterinário?" (o `titulo` do próximo). Não encadeie sem perguntar.
5. **"Rever o tour"**, no painel de ajuda, lista todos os tours da resposta e roda qualquer um, mesmo os já vistos.

O estado é **por pessoa**, não por clínica: quem viu o tour comum numa clínica não o vê de novo na outra. O tour de hotel só vem onde o hotel está ligado. Quando a equipe mudar um tour de forma relevante, ele volta com `mostrarAgora: true`.

**Âncoras que o portal precisa ter** (`data-tour="..."` no elemento):

| Tour | Tela | Âncora | Onde |
|---|---|---|---|
| portal | inicio | `menu-principal` | o menu lateral |
| portal | inicio | `seletor-de-clinica` | o seletor de clínica no topo |
| portal | inicio | `sino` | o sino de avisos |
| portal | inicio | `botao-ajuda` | o botão de ajuda |
| dono | portal.equipe | `menu-equipe` | o item Equipe do menu |
| dono | portal.estabelecimento | `menu-estabelecimento` | o item Estabelecimento |
| dono | portal.modulos | `menu-modulos` | o item Módulos |
| gestor | portal.auditoria | `menu-auditoria` | a aba Auditoria |
| gestor | suporte.chamados | `chamados-da-clinica` | o filtro "Toda a clínica" da lista de chamados |
| clinica-recepcao | clinica.agenda | `agenda-novo-horario` | o botão "Novo horário" |
| clinica-recepcao | clinica.pedidos | `menu-pedidos` | a aba Pedidos |
| clinica-recepcao | clinica.pacientes | `pacientes-busca` | a busca de pacientes |
| clinica-veterinario | clinica.hoje | `meu-dia-lista` | a lista do "Meu dia" |
| clinica-veterinario | clinica.atendimento | `prontuario-secoes` | as seções do prontuário |
| clinica-veterinario | clinica.atendimento | `botao-receita` | o botão de receita |
| clinica-enfermagem | clinica.internacao | `internacao-mapa` | o mapa da internação |
| clinica-enfermagem | clinica.vacinas | `menu-vacinas` | a aba Vacinas |
| hotel-equipe | hotel.painel | `hotel-painel` | o painel do dia |
| hotel-equipe | hotel.rotina | `hotel-rotina` | a lista da rotina |
| financeiro | ajuda | `ajuda-busca` | a busca da central de ajuda |
| financeiro | suporte.chamados | `botao-novo-chamado` | o botão "Novo chamado" |
| ong | ong.animais | `ong-animais` | a lista de animais |
| ong | ong.entregas | `ong-entregar` | o botão de convite de adoção |

Nos passos `clinica.atendimento`, a tela tem um id. Se não houver atendimento aberto, pule o passo.

### 1.4 Chamados de suporte

**O que a tela faz:** em `/suporte/chamados` fica a lista dos meus chamados. Quem tem `suporte.gerir` (DONO e GESTOR) vê também o filtro "Toda a clínica". O botão "Novo chamado" abre o formulário e o clique num chamado abre a conversa.

**Formulário (novo chamado):**
- **categoria** (obrigatória): `DUVIDA`, `PROBLEMA`, `SUGESTAO`, `FINANCEIRO`, `ACESSO_E_EQUIPE`, `DADOS_E_PRIVACIDADE` ou `OUTRO`. Os rótulos ficam no i18n do portal.
- **assunto** (3 a 120 caracteres).
- **descricao** (10 a 5000 caracteres, texto puro).
- **anexos** (opcional, até 3): imagem JPEG, PNG ou WebP, ou PDF, até 10 MB cada. **Clínica que ainda não foi aprovada** (cadastro em análise ou suspensa): só 1 anexo por chamado e 1 chamado em andamento por vez. Mostre o campo de anexo com "1 arquivo" nesse caso.
- **tela**: invisível; mande a chave da tela de onde a pessoa veio.

**Envio em dois passos:**
1. `POST /parceiro/portal/suporte/chamados` com `{ categoria, assunto, descricao, tela? }` e o header `Idempotency-Key: <uuid v4>` (evita chamado em dobro no duplo clique). Volta 201 com o chamado inteiro, inclusive `protocolo` (ex. `SUP-2026-000123`) e `mensagens[0].id`.
2. Para cada anexo: `POST /parceiro/portal/suporte/chamados/:id/mensagens/:mensagemId/anexos`, em multipart com o campo `file`, um arquivo por pedido. O prazo é de 30 minutos depois da mensagem.

Ao terminar, mostre "Chamado aberto. Protocolo SUP-2026-000123. Avisamos quando o suporte responder."

**Lista:** `GET /parceiro/portal/suporte/chamados?escopo=meus|clinica&status=&page=&limit=`.
- `status` filtra pelo que vale agora: `ABERTO`, `EM_ATENDIMENTO`, `AGUARDANDO_CLINICA`, `RESOLVIDO` ou `FECHADO`. `EM_ANDAMENTO` junta os três primeiros.
- Cada item traz `{ id, protocolo, categoria, assunto, status, tela, criadoEm, ultimaMensagemEm, ultimaMensagemLado, autorNome, souAutor }`.
- Destaque `AGUARDANDO_CLINICA` ("O suporte espera a sua resposta").

**Conversa:** `GET /parceiro/portal/suporte/chamados/:id` devolve o resumo e mais:
- `reabrirAte`, `fechadoEm`, `fuso` e `atendenteNome`;
- `podeResponder` e `podeResolver`;
- `mensagens: [{ id, lado, texto, criadaEm, autor: { nome, souEu }, anexos: [{ id, nome, mimetype, tamanho }], podeAnexar }]`: **as 50 mais novas**, em ordem de leitura (a mais antiga primeiro);
- `maisAntigas`: `null` quando não há mais nada; senão, o cursor das anteriores.

**Mensagens mais antigas (rolar para cima):** quando `maisAntigas` não é `null`, mostre "Ver mensagens anteriores" no topo. O clique chama `GET /parceiro/portal/suporte/chamados/:id/mensagens?antesDe=<maisAntigas>&limit=50` (`limit` até 100), que devolve `{ mensagens, maisAntigas }` no mesmo formato e na mesma ordem. Ponha as novas **acima** das que já estão na tela e guarde o `maisAntigas` novo; `null` esconde o botão. Depois de responder, use o detalhe que a resposta devolve (já vem com as 50 mais novas). Cursor que não é deste chamado: 400 `CURSOR_INVALIDO` (recarregue o detalhe).

Regras para desenhar a conversa:
- `lado: SUPORTE` aparece como "<nome> · Suporte PetJourney". O `nome` é só o primeiro nome; `null` vira "Suporte PetJourney".
- **O `texto` é texto puro.** Desenhe com as quebras de linha (`white-space: pre-wrap`) e **nunca** como HTML: a pessoa pode ter colado `<script>` e isso tem de aparecer como texto.
- Para abrir um anexo, chame `GET .../anexos/:anexoId/url`. A resposta é `{ url, expiraEm }`, uma URL assinada que vale 15 min. Abra na hora, sem guardar.
- Datas no `fuso` da clínica.

**Ações:**
- **Responder:** `POST .../:id/mensagens` com `{ texto }` e `Idempotency-Key`. Responder um `RESOLVIDO` reabre o chamado até `reabrirAte`, o fim do 7º dia no fuso da clínica. Mostre "Se algo ainda não estiver certo, responda até <reabrirAte> e o chamado volta a ficar aberto." A reabertura conta no limite de chamados em andamento: se a clínica já está no limite, volta 409 `SUPORTE_LIMITE_DE_ABERTOS` e a mensagem **não** é gravada. Mantenha o texto na caixa e mostre a `message` do erro.
- **"Meu problema foi resolvido":** `POST .../:id/resolver`, só quando `podeResolver`.
- **Fechado** (`podeResponder: false`): esconda a caixa de resposta e mostre "Chamado fechado. Abra um novo e cite o protocolo SUP-...". Ofereça o botão "Novo chamado" já com o assunto.

**Ciclo, para os rótulos:**

| `status` | O que dizer |
|---|---|
| `ABERTO` | Recebido, aguardando o suporte |
| `EM_ATENDIMENTO` | Em atendimento |
| `AGUARDANDO_CLINICA` | O suporte espera a sua resposta |
| `RESOLVIDO` | Resolvido (responda até <reabrirAte> para reabrir) |
| `FECHADO` | Fechado |

### 1.5 Erros (decida a tela pelo `codigo`; a `message` já vem no idioma)

| Código | Status | Quando | O que fazer |
|---|---|---|---|
| `OWNERSHIP_FORBIDDEN` | 403 | chamado de outra clínica, de outro membro (sem `suporte.gerir`) ou inexistente; mensagem que não é sua | voltar para a lista |
| `SEM_PERMISSAO` | 403 | `escopo=clinica` sem `suporte.gerir` | esconder o filtro |
| `SUPORTE_CHAMADO_FECHADO` | 409 | responder ou anexar em chamado fechado; `reason`: `FECHADO` ou `PRAZO_DE_REABERTURA` | mostrar o "Novo chamado" |
| `SUPORTE_TRANSICAO_INVALIDA` | 409 | marcar resolvido o que não está em andamento | recarregar |
| `SUPORTE_LIMITE_DE_ABERTOS` | 409 | chamados em andamento no limite da clínica (`limite`: 20 na aprovada, 1 na que ainda não foi aprovada), ao abrir **ou ao responder um resolvido** (a resposta reabriria) | mostrar a `message` (pede para marcar como resolvido um chamado já atendido); na resposta, manter o texto na caixa |
| `SUPORTE_LIMITE_DE_ANEXOS` | 409 | 3 por mensagem ou o teto do chamado (`limite`: 20, ou 1 na clínica que ainda não foi aprovada; `reason`: `MENSAGEM` ou `CHAMADO`) | desabilitar o anexo |
| `SUPORTE_ANEXO_FORA_DO_PRAZO` | 409 | anexo mais de 30 min depois da mensagem | pedir mensagem nova |
| `SUPORTE_ANEXO_INVALIDO` | 400 | `reason`: `FALTANDO` ou `TAMANHO` (também quando a imagem, regravada sem metadados, passa de 10 MB) | mensagem no campo |
| `CURSOR_INVALIDO` | 400 | `antesDe` que não é mensagem deste chamado | recarregar o detalhe |
| `UPLOAD_TIPO_NAO_PERMITIDO` | 400 | tipo fora de JPEG, PNG, WebP e PDF (lido do conteúdo, não da extensão) | mensagem no campo |
| `SUPORTE_ARMAZEM_INDISPONIVEL` | 503 | o armazenamento falhou (nada foi gravado) | "tente de novo" |
| `SUPORTE_TAXA_EXCEDIDA` | 429 | `janela`: `ABRIR` (5/h), `ABRIR_PESSOA_DIA` (9/dia), `ABRIR_CLINICA` (30/dia), `MENSAGEM` (30/h), `MENSAGEM_PESSOA_DIA` (60/dia), `MENSAGEM_CLINICA` (200/dia), `ANEXO` (20/h), `ANEXO_PESSOA_DIA` (18/dia), `ANEXO_KB_PESSOA_DIA` (60 MB/dia, em KB), `ANEXO_CLINICA` (60/dia; 3 na clínica não aprovada), `ANEXO_KB_CLINICA` (200 MB/dia, em KB; 10 MB na não aprovada), `LEITURA` (600/h); `limite` e `tenteDeNovoEmSegundos`. DONO e GESTOR não entram no dia da clínica de abrir e de mensagem | "tente de novo em N min"; nas janelas de anexo da clínica, "a clínica chegou ao limite de anexos de hoje" |
| `AJUDA_ARTIGO_INDISPONIVEL` | 404 | artigo despublicado, inexistente ou fora do papel | "não está mais disponível" e a busca |
| `AJUDA_TOUR_NAO_ENCONTRADO` | 404 | tour que não é do papel da pessoa nesta clínica | ignorar |
| `AJUDA_TOUR_VERSAO_INVALIDA` | 400 | versão maior que a do catálogo (`versaoAtual`) | recarregar os tours |
| `AJUDA_TAXA_EXCEDIDA` | 429 | `janela`: `LEITURA` (600/h), `VOTO` (60/h), `TOUR` (120/h) | esperar |

### 1.6 Chaves de tela

Use exatamente estas chaves. A lista com a descrição também sai em `GET /admin/ajuda/telas`. Tela nova precisa entrar **primeiro na API** (peça no handoff); até lá, a ajuda dela fica vazia, sem erro.

| Chave | Rota do portal |
|---|---|
| `inicio` | `/inicio` |
| `clinica.hoje` | `/clinica/meu-dia` |
| `clinica.agenda` | `/clinica/agenda` |
| `clinica.pedidos` | `/clinica/pedidos` |
| `clinica.fila` | `/clinica/fila` |
| `clinica.pacientes` | `/clinica/pacientes` |
| `clinica.paciente` | `/clinica/paciente/:petId/*` e `/clinica/ficha/:petId` |
| `clinica.paciente-novo` | `/clinica/paciente/novo` |
| `clinica.importar` | `/clinica/paciente/importar` |
| `clinica.atendimentos` | `/clinica/atendimentos` |
| `clinica.atendimento` | `/clinica/atendimento/:id` |
| `clinica.correcoes` | `/clinica/correcoes` |
| `clinica.bulario` | `/clinica/bulario` |
| `clinica.copias` | `/clinica/copias-do-prontuario` |
| `clinica.internacao` | `/clinica/internacao` e as filhas |
| `clinica.atividades` | `/clinica/atividades` |
| `clinica.faltas` | `/clinica/faltas` |
| `clinica.retornos` | `/clinica/retornos-pendentes` |
| `clinica.vacinas` | `/clinica/vacinas` |
| `clinica.tratamentos` | `/clinica/tratamentos` |
| `clinica.estoque` | `/clinica/estoque` |
| `clinica.resumo` | `/clinica/resumo` |
| `clinica.configuracao` | `/clinica/configuracao` |
| `hotel.painel` | `/hotel/painel` |
| `hotel.rotina` | `/hotel/rotina` |
| `hotel.hospedes` | `/hotel/hospedes` |
| `hotel.hospedagem` | `/hotel/hospedagem/:id` |
| `hotel.mapa` | `/hotel/mapa` |
| `hotel.reservas` | `/hotel/reservas` |
| `hotel.reserva` | `/hotel/reserva/:id` |
| `hotel.pedidos` | `/hotel/pedidos` |
| `hotel.acomodacoes` | `/hotel/acomodacoes` |
| `hotel.rotina-padrao` | `/hotel/rotina-padrao` |
| `hotel.resumo` | `/hotel/resumo` |
| `ong.animais` | a lista de animais da ONG |
| `ong.animal` | a ficha do animal |
| `ong.entregas` | as entregas (adoção) |
| `portal.programas` | `/parceiro/programas` |
| `portal.divulgacao` | `/parceiro/divulgacao` |
| `portal.indicados` | `/parceiro/indicados` |
| `portal.acessos` | `/parceiro/acessos` |
| `portal.carteira` | `/parceiro/carteira` |
| `portal.equipe` | `/parceiro/equipe` |
| `portal.profissionais` | `/parceiro/profissionais` |
| `portal.auditoria` | `/parceiro/auditoria` |
| `portal.estabelecimento` | `/parceiro/estabelecimento` |
| `portal.modulos` | a tela de módulos |
| `portal.artigos` | os artigos da clínica |
| `portal.identidade` | a verificação de identidade |
| `conta.perfil` | `/perfil` |
| `conta.configuracoes` | `/settings` |
| `suporte.chamados` | `/suporte/chamados` |
| `suporte.chamado` | `/suporte/chamados/:id` |
| `ajuda` | `/ajuda` |

### 1.7 Avisos no sino (portal) e no app

Há dois tipos novos de notificação. Os dois vão ao autor do chamado e a quem da clínica já escreveu nele; se ninguém deles ainda vê o chamado, vão a quem tem `suporte.gerir`. Cada aviso também sai por **e-mail**, no idioma do chamado e sem o texto da resposta.

| Tipo | Quando | `dados` |
|---|---|---|
| `SUPORTE_CHAMADO_RESPONDIDO` | o suporte respondeu (mensagem pública) | `parceiroId`, `chamadoId`, `protocolo`, `idioma` |
| `SUPORTE_CHAMADO_RESOLVIDO` | o suporte marcou como resolvido | os mesmos, mais `prazoLocal` (texto do prazo de reabertura) |

- **Portal:** no sino, o toque abre `/suporte/chamados/<dados.chamadoId>`.
- **App (`petjourney-app`):** acrescentar os dois tipos em `rotas-notificacao.ts` apontando para `/screens/notifications` (o inbox). Quem da equipe usa o app nunca deve cair em Unmatched Route.

### 1.8 Pronto quando (portal)

- [ ] O botão de ajuda aparece em toda tela, com os artigos da chave daquela tela, a busca e o "Falar com o suporte" já com a tela preenchida.
- [ ] O artigo é desenhado pelos blocos (nenhum `v-html`), com os três tipos de link e o "Isso ajudou?".
- [ ] O link antigo de artigo despublicado mostra "não está mais disponível" e a busca.
- [ ] O tour roda no primeiro acesso para DONO, RECEPCAO e VETERINARIO (testado com as contas de QA), grava o estado e não volta depois de pulado. As 23 âncoras existem.
- [ ] Abrir chamado, anexar um print, ver o protocolo, ver a resposta do suporte, responder, marcar como resolvido, e ver o chamado fechado sem caixa de resposta.
- [ ] Uma mensagem com `<b>oi</b>` aparece com as tags visíveis, como texto.
- [ ] Um chamado com mais de 50 mensagens mostra as mais novas e "Ver mensagens anteriores" até acabar.
- [ ] Na clínica em análise: o segundo chamado e o segundo anexo mostram a mensagem do limite.
- [ ] Os dois avisos novos abrem o chamado no portal; o app abre o inbox.

---

## Parte 2: CMS (`petjourney-cms`)

Rotas `/admin/*`, só para SystemAdmin.

### 2.1 Central de ajuda: lista e ordem

**O que a tela faz:** a lista de artigos na ordem do portal, com o status (`RASCUNHO`, `PUBLICADO` ou `DESPUBLICADO`), as telas, o público e os votos ("12 sim · 3 não"). Tem filtros por status, tela e busca, e reordenação arrastando.

- `GET /admin/ajuda/artigos?status=&tela=&busca=&page=&limit=` devolve `{ data: [...], meta }`. Cada item traz `votos: { sim, nao }`.
- Arrastar para reordenar chama `PUT /admin/ajuda/artigos/ordem` com `{ "ids": [...] }`, a lista inteira na ordem nova (até 300).
- O seletor de telas vem de `GET /admin/ajuda/telas`, que devolve `[{ chave, descricao }]`.

### 2.2 Editor do artigo

**Campos:**
- **titulo** (3 a 120) e **resumo** (até 300), em pt-BR;
- **conteudo**, até 12 mil caracteres, em "Markdown da ajuda" (cola abaixo);
- **telas**: chaves do catálogo, até 20;
- **publico**: vazio = toda a equipe. Os valores são `DONO`, `GESTOR`, `RECEPCAO`, `VETERINARIO`, `ENFERMAGEM`, `CUIDADOR`, `BANHISTA`, `ADESTRADOR` e `FINANCEIRO`. O DONO lê todos;
- **slug**: opcional; sem ele, sai do título. Fica fixo depois da primeira publicação;
- **ordem**;
- **traducoes**: uma aba por idioma (en-US, en-GB, es-419, sr-Latn, ar), cada uma com `titulo`, `resumo` e `conteudo`. Sem en-GB próprio, a API copia o en-US para o en-GB. Mostre isso na aba ("igual ao inglês americano até você mudar").

**Cola do "Markdown da ajuda"** (ponha ao lado do editor):

```
## Título            ### Subtítulo
**negrito**   *itálico*   `código`
- item               1. item numerado
> dica em destaque
[texto](https://site.com)   [texto](/clinica/agenda)   [texto](ajuda:outro-artigo)
![descrição](imagem:<id>)     (sozinha na linha, só imagem deste artigo)
\*  escreve o asterisco
```

HTML não entra, nem link `http`, `javascript:` ou `mailto:`.

**Rotas:**
- `POST /admin/ajuda/artigos`: cria; nasce `RASCUNHO`.
- `GET /admin/ajuda/artigos/:id`: traz `conteudo`, `traducoes`, `imagens`, `votos`, `blocos` (prévia do pt-BR) e `versao`.
- `PATCH /admin/ajuda/artigos/:id`: o corpo **sempre** leva a `versao` lida. Se outra aba salvou antes, volta 409 `AJUDA_VERSAO_MUDOU` com `versaoAtual`; mostre "Outra pessoa salvou; recarregue".
- `POST /admin/ajuda/previa` com `{ conteudo }`: devolve `{ blocos, problemas: [{ reason, linha }] }`. Chame enquanto a pessoa digita (espera de 500 ms) para desenhar a prévia com **os mesmos componentes do portal** e sublinhar a linha com problema.
- `POST .../:id/publicar` e `POST .../:id/despublicar` (corpo opcional `{ versao }`). Ao despublicar, avise que "o link antigo passa a mostrar 'não está mais disponível'".
- `DELETE .../:id`: só rascunho que nunca foi publicado (senão 409 `AJUDA_APAGAR_SO_RASCUNHO`).

**Imagens:**
- `POST .../:id/imagens`, multipart com o campo `file`: JPEG, PNG ou WebP, até 5 MB, 20 por artigo. A resposta traz `markdown` (`![](imagem:<id>)`); cole no cursor do editor.
- `DELETE .../:id/imagens/:imagemId`: se a imagem ainda está no texto, volta 409 `AJUDA_IMAGEM_EM_USO` com os `locales` onde ela aparece.

**Erros do editor:**

| Código | Status | Mostrar |
|---|---|---|
| `AJUDA_CONTEUDO_INVALIDO` | 400 | sublinhar a `linha` no idioma `locale`; `reason`: `HTML`, `LINK`, `IMAGEM`, `IMAGEM_NA_LINHA` ou `TAMANHO` |
| `AJUDA_TRADUCAO_INVALIDA` | 400 | o campo e o idioma (`locale`, `campo`, `reason`) |
| `AJUDA_TELA_INVALIDA` | 400 | as `invalidas` |
| `AJUDA_SLUG_EM_USO`, `AJUDA_SLUG_FIXO` | 409 | no campo do slug |
| `AJUDA_VERSAO_MUDOU` | 409 | recarregar |
| `AJUDA_TRANSICAO_INVALIDA` | 409 | recarregar (`status`) |
| `AJUDA_ORDEM_INVALIDA` | 400 | recarregar a lista |
| `AJUDA_LIMITE_DE_IMAGENS`, `AJUDA_IMAGEM_INVALIDA`, `UPLOAD_TIPO_NAO_PERMITIDO` | 409/400 | no campo da imagem |
| `AJUDA_ARTIGO_NAO_ENCONTRADO` | 404 | voltar à lista |

### 2.3 Tours (só leitura)

`GET /admin/ajuda/tours` devolve `{ tours: [{ tour, versao, vistos, pulados, concluidos }] }`. É uma tabela simples: quantas pessoas concluíram cada tour. Os passos são editados no código da API (spec, D10), não no CMS.

### 2.4 Fila de chamados

**O que a tela faz:** a fila do suporte, com filtros:
- status (`EM_ANDAMENTO` é o padrão);
- categoria;
- "só os meus" e "sem atendente";
- busca por protocolo.

Ordene pela última mensagem e destaque `ultimaMensagemLado: CLINICA` ("a clínica espera").

`GET /admin/suporte/chamados?status=&categoria=&parceiroId=&protocolo=&meus=true&semAtendente=true&page=&limit=` devolve `{ data, meta }`. Cada item traz:
- `parceiro { id, nome, excluido, fuso }`;
- `autor { id, nome, email }` e `atendente`;
- `prioridade`, `primeiraRespostaEm`, `reaberturas` e o resto do resumo.

### 2.5 O chamado no CMS

`GET /admin/suporte/chamados/:id` traz as **50 mensagens mais novas**, **inclusive as notas internas** (`interna: true`; mostre com fundo amarelo e a marca "Só o suporte vê"), o `idioma` da clínica, a `tela` de origem, as datas, `resolvidoPor` e `fechadoPor` (`{ id, nome }` ou `null`; mostre "Resolvido por <nome>" e "Fechado por <nome>", e "pelo prazo" quando o chamado fechou sozinho sem `fechadoPor`) e `maisAntigas`.

**Mensagens mais antigas:** igual ao portal, com `GET /admin/suporte/chamados/:id/mensagens?antesDe=<maisAntigas>&limit=50` (`{ mensagens, maisAntigas }`, com as notas internas).

**Ações:**
- **Responder:** `POST .../:id/mensagens` com `{ texto, interna?, status? }`.
  - O `status` da resposta pública é `AGUARDANDO_CLINICA` (padrão, "responder e esperar"), `EM_ATENDIMENTO` ou `RESOLVIDO` ("responder e resolver").
  - A resposta pública avisa a clínica (sino, push e e-mail).
  - A nota interna não avisa ninguém e não muda o status.
- **Mudar status:** `POST .../:id/status` com `{ status }`.
  - Destinos: `EM_ATENDIMENTO`, `AGUARDANDO_CLINICA`, `RESOLVIDO` ou `FECHADO`.
  - **`FECHADO` é final**: confirme antes ("A clínica não poderá mais responder").
  - `RESOLVIDO` avisa a clínica e abre 7 dias para ela reabrir respondendo.
- **Assumir e prioridade:** `PATCH .../:id` com `{ assumir: true }` e/ou `{ prioridade: "BAIXA" | "NORMAL" | "ALTA" | "URGENTE" }`. A prioridade só o suporte vê.
- **Anexar na própria mensagem:** `POST .../:id/mensagens/:mensagemId/anexos`, até 30 min depois dela.
- **Abrir anexo:** `GET .../:id/anexos/:anexoId/url`.

Quem respondeu fica gravado na mensagem. Na clínica aparece só o primeiro nome de quem respondeu.

**Clínica excluída** (`parceiro.excluido: true`): o chamado ainda se lê e se fecha, mas a resposta pública volta 409 `SUPORTE_PARCEIRO_EXCLUIDO`. Desabilite "Responder" e deixe só "Nota interna" e "Fechar".

**Texto da clínica é texto puro**: desenhe como texto, nunca como HTML.

**Erros:**
- `SUPORTE_CHAMADO_NAO_ENCONTRADO` (404);
- `SUPORTE_CHAMADO_FECHADO` e `SUPORTE_TRANSICAO_INVALIDA` (409, por exemplo mudar para o mesmo status);
- `SUPORTE_PARCEIRO_EXCLUIDO` (409);
- os de anexo da tabela 1.5;
- `SUPORTE_TAXA_EXCEDIDA` (429, 120 respostas por hora por atendente).

O e-mail de chamado novo, de mensagem da clínica e de "a clínica marcou como resolvido" chega no endereço de atendimento (o mesmo do contato do site) **só com o protocolo, a clínica, a categoria e o botão "Abrir no CMS"**, que leva a `/suporte/chamados/<id>` no CMS. Crie essa rota. A mensagem, quem escreveu e os anexos ficam só no CMS (dado de cliente não vai para a caixa de e-mail). Acima de 200 e-mails por hora (todas as clínicas somadas) o e-mail não sai: a fila do CMS é a fonte de verdade, então deixe-a aberta e ordenada pela última mensagem.

### 2.6 Pronto quando (CMS)

- [ ] Criar um artigo com uma imagem, traduzir para o en-US (e ver o en-GB igual), ligar a duas telas, publicar e vê-lo no portal pela tela e pela busca.
- [ ] Um `<script>` colado no editor aparece sublinhado na linha certa e não salva.
- [ ] Reordenar arrastando, despublicar e ver o link antigo dar "não está mais disponível" no portal.
- [ ] Responder um chamado e ver a clínica receber o aviso e o e-mail.
- [ ] Nota interna invisível no portal; resolver; fechar (com confirmação); procurar pelo protocolo.
- [ ] "Resolvido por" e "Fechado por" aparecem no chamado; "Ver mensagens anteriores" carrega o resto da conversa.
- [ ] A tabela dos tours mostra as contagens.
