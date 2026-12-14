# Onboarding do parceiro: a plataforma se configura em passos

Spec: `docs/specs/2026/q4/q4-3/onboarding-do-parceiro.md` (decisões D1 a D16).

## O que muda, em linguagem simples

Depois do cadastro, o dono do estabelecimento passa por um **assistente de configuração**, como um computador novo: tipo de estabelecimento, o que vai usar, dados do estabelecimento, horário, serviços, espaços, equipe e financeiro. Cada passo é salvo **na tela de verdade de cada assunto** (perfil, horários, tipos de atendimento, salas, convites), então o que ele configurar fora do assistente também conta como feito. Ele pode pular o que não é obrigatório e voltar depois ("Reabrir configuração").

A escolha das **áreas de uso** (agenda, prontuário, vacinação, internação, estoque, financeiro, hotel, ONG) só arruma o **menu, os selos e o painel**: ela nunca libera nem fecha nada (quem libera é o módulo). E o que **já tem dado nunca some** do menu.

Quem já usava o portal antes desta mudança entra com a configuração **concluída** e não vê o assistente, a menos que abra pelo menu.

## Portal do parceiro (petjourney-admin), para quem implementa

### Onde o assistente aparece

- No primeiro acesso do **dono**, quando `GET /parceiro/portal/eu` traz `onboarding.estado` diferente de `CONCLUIDO`: abra o assistente no `onboarding.passoAtual`.
- No menu, um item "Configuração inicial" (ou "Reabrir configuração" quando `concluido`) só para quem tem `onboarding.podeGerir`.
- O selo do menu vem de `GET /parceiro/portal/pendencias`, chave **`onboardingPendente`** (módulo `PORTAL`, tom `NEUTRO`, rota `/onboarding`): o número de passos que faltam. Só o dono recebe.

### `GET /parceiro/portal/eu` (campo novo, aditivo)

```jsonc
"onboarding": {
  "estado": "EM_ANDAMENTO",          // NAO_INICIADO | EM_ANDAMENTO | CONCLUIDO
  "concluido": false,
  "passoAtual": "ESTABELECIMENTO",   // null quando nada falta
  "pendentes": ["ESTABELECIMENTO", "EXPEDIENTE", "SERVICOS"],
  "areas": ["AGENDA", "FINANCEIRO"], // vazio = ainda não escolheu
  "podeGerir": true,                 // é o DONO
  "indisponivel": true               // SÓ quando o onboarding não pôde ser lido agora (falha ou demora)
}
```

**`indisponivel: true`:** o bloco vem neutro (`CONCLUIDO`, sem áreas, sem pendências). Mostre o menu inteiro (como antes do onboarding), não abra o assistente e não mostre erro: o resto do `/eu` veio certo. No próximo carregamento ele volta ao normal.

**Menu:** mostre um item quando ele está nas `areas` escolhidas **e** o módulo deixa ler (`modulos[].podeLer`) **e** a permissão existe (`permissoes`). Com `areas` vazio, mostre tudo o que o módulo e a permissão deixam (como hoje). Junte sempre as `areasComDados` do `GET /onboarding` (abaixo) num grupo "Mais áreas": o que tem dado nunca some.

| Área | Itens do menu |
|---|---|
| `AGENDA` | agenda, fila, pedidos online, pré-consulta, faltas |
| `PRONTUARIO` | atendimentos, prontuário, receitas, documentos, retornos, catálogos |
| `VACINACAO` | vacinas |
| `INTERNACAO` | internação, leitos, boletins |
| `ESTOQUE` | estoque |
| `FINANCEIRO` | caixa, contas, preços, fiscal, repasse |
| `HOTEL` | tudo do hotel |
| `ONG` | tudo da ONG |
| (sempre) | perfil, equipe, módulos, ajuda, pacientes e clientes, LGPD, importação, indicação |

### `GET /parceiro/portal/onboarding?parceiroId=`

Qualquer membro ativo lê. O **primeiro GET do dono** cria a configuração (estado `EM_ANDAMENTO`). Resposta:

```jsonc
{
  "parceiroId": "...",
  "estado": "EM_ANDAMENTO", "concluido": false, "origem": "CADASTRO",  // origem: CADASTRO | LEGADO | ADMIN
  "areas": ["AGENDA"],
  "versao": 2,                      // mande no PUT areas
  "versaoDoCatalogo": 1,
  "passos": [
    {
      "chave": "ESTABELECIMENTO", "ordem": 3,
      "obrigatorio": true, "confirmavel": false, "pulavel": false,
      "estado": "PENDENTE",          // FEITO (vem dos dados reais) | PULADO | PENDENTE
      "disponivel": true,
      "motivoIndisponivel": null,    // PARCEIRO_SUSPENSO | AGUARDA_APROVACAO | AGUARDA_IDENTIDADE | SEM_MODULO | FALTAM_OBRIGATORIOS
      "podeEditar": true,            // quem pede consegue salvar na tela de domínio
      "rotasDeDominio": ["PUT /parceiro/portal/estabelecimento"],
      "errosDeDominio": ["ESTABELECIMENTO_APENAS_DONO", "ESTABELECIMENTO_FUSO_INVALIDO", "FUSO_COM_RESERVAS_VIVAS", "PARCEIRO_CADASTRO_SUSPENSO"]
    }
  ],
  "passoAtual": "ESTABELECIMENTO",
  "pendentes": ["ESTABELECIMENTO", "EXPEDIENTE", "SERVICOS", "ESPACOS", "EQUIPE"],
  "faltando": ["ESTABELECIMENTO"],   // obrigatórios que faltam para concluir
  "podeConcluir": false,
  "podeGerir": true,
  "opcoesDeArea": [
    { "area": "AGENDA", "modulos": ["CLINICA"], "disponivel": true, "situacao": "MODULO_LIGADO", "comoResolver": null },
    { "area": "HOTEL", "modulos": ["HOTEL"], "disponivel": false, "situacao": null, "comoResolver": "CATEGORIA" }
  ],
  "areasComDados": ["AGENDA"],
  "prefill": { "estabelecimento": { "nomePublico": "Clínica Pata Boa", "fusoHorario": "America/Sao_Paulo" } },
  "concluidoEm": null, "reabertoEm": null
}
```

- `passos` traz só os passos que **aparecem** para as áreas escolhidas, na ordem: escolher a área AGENDA faz aparecer SERVIÇOS e ESPAÇOS; FINANCEIRO faz aparecer o passo do financeiro. Recarregue o GET depois de cada passo salvo (as rotas do onboarding já devolvem o estado novo).
- `prefill.estabelecimento` só vem enquanto o perfil não existe: preencha o formulário do passo com ele. O fuso é **sugestão**: só vale quando o dono salva. Nunca traz endereço nem telefone.
- `areasComDados` só traz as áreas que **quem pede** consegue ler (o dono vê todas; o financeiro, por exemplo, não vê que o hotel tem reserva). Combine com o menu da própria pessoa.
- Se o servidor demorar demais para montar o assistente, o `GET` responde **503**: mostre "Não deu para carregar a configuração agora" com "Tentar de novo".
- `opcoesDeArea[].situacao`: `MODULO_LIGADO` (já usa) ou `VEM_COM_A_CATEGORIA` (a categoria está no cadastro e o módulo ainda não ligou, como no estabelecimento antigo ainda em análise; pode escolher já). Desde o auto-cadastro (10/12), cadastrar ou acrescentar Clínica e Hotel liga o módulo na hora. Indisponível: `comoResolver` `CATEGORIA` ("acrescente o tipo de estabelecimento no passo 1") ou `SUPORTE` (ONG: "fale com o suporte").

### Os passos e onde cada um é salvo

| # | Passo | Obrigatório | Aparece | Salvar em | Feito quando |
|---|---|---|---|---|---|
| 1 | `TIPO` | sim | sempre | `PATCH /parceiro/portal/cadastro` (categorias) | tem categoria |
| 2 | `AREAS` | sim | sempre | `PUT /parceiro/portal/onboarding/areas` | escolheu (lista vazia = "só o portal comercial", vale) |
| 3 | `ESTABELECIMENTO` | sim | sempre | `PUT /parceiro/portal/estabelecimento` | nome público, fuso e telefone |
| 4 | `EXPEDIENTE` | não | sempre | `PUT /parceiro/portal/estabelecimento/horarios` | os 7 dias |
| 5 | `SERVICOS` | não | AGENDA ou HOTEL | `POST /parceiro/portal/clinica/configuracao-inicial` (pacote), `POST .../clinica/tipos-de-atendimento`, `POST .../hotel/servicos`, `POST .../hotel/tarifas` | um tipo de atendimento ativo, ou um serviço ou tarifa do hotel |
| 6 | `ESPACOS` | não | AGENDA, INTERNACAO ou HOTEL | o pacote, `POST .../clinica/salas`, `POST .../clinica/leitos`, `POST .../hotel/acomodacoes` | uma sala, leito ou acomodação ativos |
| 7 | `EQUIPE` | não | sempre | `POST /parceiro/portal/equipe/convites`, `POST /parceiro/portal/profissionais` | alguém além do dono (profissional, membro ou convite pendente) |
| 8 | `FINANCEIRO` | não | FINANCEIRO | abrir o financeiro (as contas nascem sozinhas) ou `POST .../passos/FINANCEIRO/confirmar` ("vejo depois") | a configuração existe ou confirmou |
| 9 | `REVISAO` | | sempre | `POST /parceiro/portal/onboarding/concluir` | concluído |

**Erros das telas de domínio no passo:** o passo lista em `errosDeDominio` o que a rota dele pode responder. Mostre o texto do passo, por exemplo:
- `FUSO_COM_RESERVAS_VIVAS` (409, com `quantidade`): "Seu hotel tem reservas abertas; o fuso não muda enquanto elas existirem."
- `ONG_CATEGORIA_PELO_SUPORTE` (409): ONG sempre pelo suporte. Mostre o botão de falar com o suporte.
- **Clínica e Hotel o dono acrescenta sozinho** no passo 1 (auto-cadastro, 10/12): o `PARCEIRO_CATEGORIA_PELO_SUPORTE` saiu do `errosDeDominio` do `TIPO` e a API não o responde mais (a chave fica no catálogo para o portal antigo). Faltando o CNPJ ou o CRMV no mesmo envio: `PARCEIRO_CATEGORIA_EXIGE_CNPJ` / `PARCEIRO_CATEGORIA_EXIGE_CRMV` (marque o campo).

**Banho e tosa, pet shop, adestramento:** sem módulo operacional ainda. Para eles as áreas vêm indisponíveis; mostre "ainda não disponível para o seu tipo de estabelecimento" e ofereça "só o portal comercial" (PUT areas com lista vazia). Não prometa agenda de banho.

### Rotas de escrita do assistente (só o dono)

Todas devolvem o estado completo (o mesmo do GET). `?parceiroId=` quando a pessoa tem mais de um estabelecimento.

| Rota | Corpo | Erros |
|---|---|---|
| `PUT /parceiro/portal/onboarding/areas` | `{ "areas": ["AGENDA"], "versao": 2 }` (até 8, sem repetir) | 409 `ONBOARDING_VERSAO_MUDOU` (`versaoAtual`: recarregue); 409 `ONBOARDING_AREA_SEM_MODULO` (`area`, `modulo`, `modulos`, `comoResolver`) |
| `POST /parceiro/portal/onboarding/passos/:passo/pular` | sem corpo | 409 `ONBOARDING_PASSO_OBRIGATORIO` (`passo`); 400 `ONBOARDING_PASSO_INVALIDO` (`reason` DESCONHECIDO ou REVISAO) |
| `POST /parceiro/portal/onboarding/passos/:passo/confirmar` | sem corpo; só `AREAS` e `FINANCEIRO` | 400 `ONBOARDING_PASSO_INVALIDO` (`reason` NAO_CONFIRMAVEL) |
| `POST /parceiro/portal/onboarding/concluir` | sem corpo | 409 `ONBOARDING_PASSOS_OBRIGATORIOS` (`faltando`). Já concluído: 200 sem mudar nada |
| `POST /parceiro/portal/onboarding/reabrir` | sem corpo | 409 `ONBOARDING_NAO_CONCLUIDO` |

Comuns: 403 `ONBOARDING_APENAS_DONO` (membro que não é o dono; o gestor edita as telas de domínio que `podeEditar` indicar), 409 `PARCEIRO_CADASTRO_SUSPENSO`, 429 `ONBOARDING_TAXA_EXCEDIDA` (`janela` LEITURA 600/h ou ESCRITA 60/h por pessoa, `tenteDeNovoEmSegundos`). Estabelecimento de outra pessoa: o 403 de sempre.

**Pular** guarda a marca; se o dono configurar o passo depois, ele vira FEITO sozinho. **Reabrir** mantém áreas e marcas e leva o `passoAtual` para AREAS (o dono confirma ou muda as áreas; para ligar mais módulos, volta ao passo TIPO e acrescenta a categoria).

### Pacote inicial (passos SERVIÇOS e ESPAÇOS)

`POST /parceiro/portal/clinica/configuracao-inicial?parceiroId=` (módulo Clínica ligado; permissão `estabelecimento.editar`, dono ou gestor). Sem corpo. Cria, **sem preço**, pelas categorias:

- clínica: Consulta (30 min), Retorno (20), Vacinação (15), Exame (30) e "Consultório 1";
- veterinário autônomo: os mesmos tipos, sem sala;
- banho e tosa (com o módulo Clínica): Banho e Tosa (60 min) e a sala de banho e tosa.

Pode chamar de novo: o que já existe (com o nome em qualquer idioma, ativo ou desativado) fica como está. O nome nasce no idioma do pedido (`Accept-Language`).

```jsonc
{
  "tipos": [{ "chave": "CONSULTA", "nome": "Consulta", "id": "...", "situacao": "CRIADO" }],  // CRIADO | JA_EXISTIA
  "salas": [{ "chave": "SALA_CONSULTORIO", "nome": "Consultório 1", "id": "...", "situacao": "JA_EXISTIA" }]
}
```

Hotel não tem pacote: o passo aponta para a tela da casa (tarifa e política são dinheiro e ficam com o dono).

### Painel (Meu dia e Atividades)

`MeuDiaDto` ganha `blocosForaDasAreas` e `AtividadesDto` ganha `pilhasForaDasAreas`: os blocos **zerados** de área que o dono não escolheu saem de `blocos`/`pilhas` e vêm listados ali. Bloco com número, ou que falhou, nunca sai. Sem áreas escolhidas, as listas vêm vazias. As pendências (`GET /pendencias`) seguem a mesma regra: o contador zerado de área não escolhida não vem.

## App do responsável

Nada muda. Nenhum tipo de notificação novo (o lembrete por push ficou fora da v1).

## Pronto quando

- O dono novo cai no assistente no primeiro acesso, faz os 3 obrigatórios e conclui; o selo some.
- Escolher AGENDA faz aparecer SERVIÇOS e ESPAÇOS; o pacote inicial marca os dois como feitos.
- Escolher HOTEL numa clínica mostra o aviso com "acrescente o tipo de estabelecimento" (sem ligar nada).
- Trocar o fuso com reserva de hotel aberta mostra o aviso do passo, e o perfil fica como estava.
- O menu esconde o que não foi escolhido, mas mostra em "Mais áreas" o que tem dado.
- Quem já usava o portal não vê o assistente; "Reabrir configuração" leva às áreas.
- O gestor vê o assistente, mas só os passos com `podeEditar`; pular, confirmar e concluir não aparecem para ele.
