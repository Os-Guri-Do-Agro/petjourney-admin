# Menu personalizável: cada pessoa escolhe o que vê no portal e no app

Spec: `docs/specs/2026/q4/q4-3/menu-personalizavel-do-parceiro.md` (decisões D1 a D12).

## O que muda, em linguagem simples

Cada pessoa da equipe pode **arrumar o próprio menu**: esconder o que não usa, mudar a ordem dentro de cada seção, fixar até 8 itens no topo e escolher em que espaço o portal abre. A arrumação fica **na conta da pessoa, por estabelecimento**: vale no portal e no app do parceiro, em qualquer computador ou celular. A mesma pessoa pode ter um menu na clínica onde é recepção e outro na clínica onde é dona.

O **dono** pode definir o **menu padrão do estabelecimento**: quem ainda não arrumou o próprio menu vê o do dono (bom para a recepção nova, que já entra com o menu enxuto). Quem já arrumou não é afetado. **"Restaurar o padrão"** volta ao padrão do estabelecimento a qualquer momento.

Regras que a tela precisa respeitar:

- **Esconder é só exibição.** Nada aqui libera ou fecha tela. O que a pessoa não pode abrir (módulo desligado, sem permissão) **nunca vem** na lista, nem na tela de personalizar.
- **Trabalho atrasado não some.** Um item escondido que tem selo de pendência **em tom de atenção ou risco** (número maior que zero em `GET /pendencias`, com `tom` `ATENCAO` ou `RISCO`) aparece num grupo **"Precisa de atenção"** no topo do menu, até o número zerar. Selo neutro (acessos ativos, convites esperando resposta) não levanta nada.
- **As áreas que o dono escolheu no onboarding continuam valendo**: o que não é das áreas escolhidas e não tem dado vem em `foraDasAreas` (fora do menu). O que tem dado nunca sai.
- O **layout** (lateral ou topo, densidade, largura, selos, estilo, modo) sai do `localStorage` e passa a vir da API. Guarde no `localStorage` só como cache para o primeiro desenho da tela.

## Para quem implementa

### As chaves

Cada destino tem uma **chave estável**: o id do destino no portal (`navegacao/espacos.ts`) com o espaço na frente. O front mapeia a chave para ícone, rótulo e rota (a API não guarda rota). O enum `ChaveDoMenu` do contrato (`contrato/openapi.json`) é a lista oficial; **faça o teste espelho** no portal e no app: toda chave do enum tem destino na tela, e todo destino da tela tem chave no enum.

| Chave | Espaço / seção | Módulo (qualquer um) | Permissão (qualquer uma) | Áreas | Superfícies |
|---|---|---|---|---|---|
| `clinica.hoje` | clínica / dia | CLINICA | agenda.ler | AGENDA | PORTAL |
| `clinica.agenda` | clínica / dia | CLINICA | agenda.ler, pedido.responder | AGENDA | PORTAL, APP |
| `clinica.pendencias` | clínica / dia | CLINICA | agenda.ler, prontuario.ler | AGENDA, PRONTUARIO | PORTAL, APP |
| `clinica.caixa` | clínica / dia | CLINICA, HOTEL, BANHO_TOSA | caixa.operar, precos.gerir | FINANCEIRO | PORTAL |
| `clinica.pacientes` | clínica / atendimento | CLINICA, HOTEL, BANHO_TOSA | paciente.ler | (nenhuma) | PORTAL, APP |
| `clinica.prontuarios` | clínica / atendimento | CLINICA | prontuario.ler, copia.gerir | PRONTUARIO | PORTAL, APP |
| `clinica.internacao` | clínica / atendimento | CLINICA | prontuario.ler, boletim.enviar, agenda.ler | INTERNACAO | PORTAL, APP |
| `clinica.vacinas` | clínica / atendimento | CLINICA | agenda.ler, estoque.ler | VACINACAO, ESTOQUE | PORTAL, APP |
| `clinica.financeiro` | clínica / gestão | CLINICA, HOTEL, BANHO_TOSA | financeiro.ler | FINANCEIRO | PORTAL |
| `clinica.repasses` | clínica / gestão | CLINICA, HOTEL, BANHO_TOSA | financeiro.ler, repasse.proprio | FINANCEIRO | PORTAL |
| `clinica.recebiveis` | clínica / gestão | CLINICA, HOTEL, BANHO_TOSA | financeiro.ler | FINANCEIRO | PORTAL |
| `clinica.notas-fiscais` | clínica / gestão | CLINICA, HOTEL, BANHO_TOSA | fiscal.emitir | FINANCEIRO | PORTAL |
| `clinica.relatorios` | clínica / gestão | CLINICA | agenda.ler | AGENDA | PORTAL, APP |
| `clinica.configuracao` | clínica / gestão | CLINICA | agenda.ler | AGENDA | PORTAL, APP |
| `hotel.hoje` | hotel / dia | HOTEL | hotel.ler | HOTEL | PORTAL, APP |
| `hotel.reservas` | hotel / dia | HOTEL | hotel.ler, hotel.reserva | HOTEL | PORTAL, APP |
| `hotel.casa` | hotel / gestão | HOTEL | hotel.ler | HOTEL | PORTAL, APP |
| `hotel.relatorios` | hotel / gestão | HOTEL | hotel.ler, hotel.faturamento | HOTEL | PORTAL, APP |
| `banho.hoje` | banho / dia | BANHO_TOSA | agenda.ler | AGENDA, BANHO_TOSA | PORTAL |
| `banho.agenda` | banho / dia | BANHO_TOSA | agenda.ler, pedido.responder | AGENDA, BANHO_TOSA | PORTAL, APP |
| `banho.fichas` | banho / dia | BANHO_TOSA | banho.ler | BANHO_TOSA | PORTAL, APP |
| `banho.pendencias` | banho / dia | BANHO_TOSA | agenda.ler | AGENDA, BANHO_TOSA | PORTAL, APP |
| `banho.relatorios` | banho / gestão | BANHO_TOSA | agenda.ler | AGENDA, BANHO_TOSA | PORTAL, APP |
| `banho.configuracao` | banho / gestão | BANHO_TOSA | agenda.ler | AGENDA, BANHO_TOSA | PORTAL, APP |
| `ong.animais` | ong / dia | ONG | ong.ler | ONG | PORTAL |
| `ong.entregas` | ong / dia | ONG | ong.ler | ONG | PORTAL |
| `ong.perfil` | ong / gestão | ONG | ong.ler | ONG | PORTAL |
| `portal.programas` | portal / empresa | (nenhum) | todo membro | (nenhuma) | PORTAL |
| `portal.acessos` | portal / clientes | (nenhum) | todo membro | (nenhuma) | PORTAL |
| `portal.divulgacao` | portal / clientes | (nenhum) | todo membro | (nenhuma) | PORTAL, APP |
| `portal.carteira` | portal / empresa | (nenhum) | todo membro | (nenhuma) | PORTAL |
| `portal.equipe` | portal / empresa | (nenhum) | todo membro | (nenhuma) | PORTAL, APP |
| `portal.estabelecimento` | portal / empresa | (nenhum) | todo membro | (nenhuma) | PORTAL, APP |

O destino aparece quando **qualquer aba** dele abre; o front continua escondendo a aba que a pessoa não abre (como hoje, por `rotas-dos-modulos.ts`). As condições de negócio do espaço Portal continuam no front, por cima da lista da API: Programas só sem os dois programas ativos, Carteira só de afiliado ativo, Estabelecimento e a aba Profissionais só com Clínica ou Hotel ligado, pedido ou elegível. A regra é: **o front nunca mostra o que a API não lista**, e pode esconder mais.

### `GET /parceiro/portal/menu?superficie=PORTAL|APP&parceiroId=`

Qualquer membro ativo. Leia **uma vez ao abrir** e **depois de salvar** (o PUT e o DELETE já devolvem o mesmo corpo). `superficie` padrão: `PORTAL`.

```jsonc
{
  "versaoDoCatalogo": 4,
  "superficie": "PORTAL",
  "espacos": [
    {
      "espaco": "clinica",                 // clinica | hotel | banho | ong | portal, nesta ordem; espaço vazio não vem
      "secoes": [
        {
          "secao": "dia",                  // dia | atendimento | clientes | gestao | empresa, nesta ordem
          "destinos": [                    // na ordem da pessoa; chave nova do catálogo vem no fim da seção
            { "chave": "clinica.agenda", "fixado": true, "oculto": false, "areas": ["AGENDA"], "precisaDeAtencao": false },
            { "chave": "clinica.pendencias", "fixado": false, "oculto": true, "areas": ["AGENDA", "PRONTUARIO"], "precisaDeAtencao": true }
          ]
        }
      ]
    }
  ],
  "fixados": ["clinica.agenda"],           // o topo do menu, nesta ordem (até 8 nesta superfície)
  "foraDasAreas": ["clinica.internacao"],  // fora das áreas do dono e sem dado: fora do menu
  "ocultos": ["clinica.pendencias"],       // os mesmos com oculto: true
  "precisaDeAtencao": ["clinica.pendencias"], // escondidos com selo aceso: o grupo "Precisa de atenção"
  "espacoInicial": "clinica",              // inicio | clinica | hotel | banho | ong | portal | null (o padrão do front)
  "layout": { "formato": "topo", "densidade": "compacta" }, // ou null (o padrão do front)
  "personalizado": true,                   // false: a pessoa segue o padrão do estabelecimento
  "versao": 3,                             // mande no PUT; 0 quando ainda não há
  "padraoDoEstabelecimento": true          // o dono definiu um padrão
}
```

**"Precisa de atenção" ao vivo:** o GET traz o cálculo inicial. Depois, use o polling de `GET /parceiro/portal/pendencias` que o portal e o app já fazem: cada item agora traz **`destinosDoMenu`** (as chaves do menu que aquele selo acende). Um destino com `oculto: true` entra no grupo quando algum item com ele em `destinosDoMenu` tem `valor > 0` e `tom` `ATENCAO` ou `RISCO`; sai quando nenhum tem. Se as pendências demorarem, o GET do menu responde sem esperar (prazo de 600 ms): nesse caso `precisaDeAtencao` vem vazio e o polling acende o grupo logo depois.

**Como montar o menu:** grupo "Precisa de atenção" (`precisaDeAtencao`) no topo, depois `fixados`, depois os espaços e seções com os destinos que têm `oculto: false`. Fixado pode aparecer também na seção dele (escolha do design). **Tela "Personalizar menu":** todos os destinos de `espacos` (inclusive os `oculto: true`), com arrastar (ordem dentro da seção), olho (esconder) e alfinete (fixar); os de `foraDasAreas` podem aparecer apagados, com a frase "fora das áreas escolhidas pelo dono".

### `PUT /parceiro/portal/menu/preferencias?superficie=&parceiroId=`

```jsonc
{
  "versao": 3,                              // a lida no GET (0 quando ainda não há)
  "ocultos": ["clinica.pendencias"],        // opcional
  "ordem": ["clinica.agenda", "clinica.hoje"], // opcional: a ordem dentro de cada seção
  "fixados": ["clinica.agenda"],            // opcional, até 8
  "espacoInicial": "clinica",               // opcional; null limpa
  "layout": { "formato": "topo" }           // opcional; null limpa
}
```

- **Campo ausente fica como está.** Mande as listas inteiras que a tela mostrou (o que a pessoa vê nesta superfície).
- **Só o layout** (sem `ocultos`, `ordem`, `fixados` e `espacoInicial`) **não personaliza o menu**: a pessoa continua seguindo o padrão do dono. A tela "Aparência" manda só o `layout`.
- **O app só mexe no que é do app.** Com `?superficie=APP`, as chaves que não são do app (o caixa, por exemplo) ficam como o portal deixou, inclusive a posição delas na ordem.
- **Chave que não existe** (build antiga, chave que saiu do catálogo) ou que a pessoa não vê é **descartada sem erro**; o resto salva.
- Fixar tira dos ocultos.
- **O teto de 8 fixados é por superfície**: conta só o que a tela desta superfície mostra (no app, os fixados que só existem no portal não contam). Só vale quando o pedido manda `fixados`. Fixado de destino que a pessoa não abre mais (perdeu a permissão ou o módulo) sai sozinho no próximo PUT.
- `?parceiroId=` vazio vale como ausente.
- Devolve o mesmo corpo do GET (200).

`layout` aceita só estes campos e valores (os que o `useLayoutPreferences.ts` já usa); o texto de apoio (`guidance`) continua no navegador:

| Campo | Valores |
|---|---|
| `formato` | `secoes`, `ladrilhos`, `icones`, `topo` |
| `densidade` | `confortavel`, `compacta` |
| `largura` | `larga`, `icones`, `auto` |
| `selos` | `numero`, `ponto` |
| `estilo` | `secoes`, `ladrilhos` |
| `modo` | `secoes`, `lista` |

### `DELETE /parceiro/portal/menu/preferencias?superficie=&parceiroId=`

"Restaurar o padrão". O menu volta ao padrão do estabelecimento (ou ao do catálogo); **o layout fica**. Devolve o corpo do GET com **200** (não 204), para a tela não precisar reler.

### `GET /parceiro/portal/menu/padrao` e `PUT /parceiro/portal/menu/padrao` (mesmos parâmetros)

O padrão do estabelecimento. Qualquer membro lê (no recorte dele); **só o dono salva**. Mesmo corpo do menu, **sem `layout` e sem `personalizado`**, com `podeEditar` (é o dono). O PUT recebe `{ versao, ocultos?, ordem?, fixados?, espacoInicial? }` (sem layout) e devolve o padrão. Tela sugerida: em Configurações do estabelecimento, "Menu padrão da equipe", a mesma tela de personalizar.

### `GET /parceiro/portal/eu` (campo novo, aditivo)

```jsonc
"menu": { "versaoDoCatalogo": 4, "personalizado": true }
```

Use para saber **quando reler** o menu: se `versaoDoCatalogo` mudou desde o cache, releia `GET /menu`.

Desde 10/12 o `/eu` tem também `permissoesNaAgendaDoBanho` (as abas da agenda que só o banhista abre; veja "Banho e tosa", abaixo). Para todos os outros papéis ele vem vazio e `permissoes` não mudou.

### Erros (o campo `codigo` decide a tela; a `message` já vem no idioma)

| Código | Status | Quando | O que a tela faz |
|---|---|---|---|
| `MENU_VERSAO_MUDOU` | 409 | outro aparelho salvou antes (traz `versaoAtual`) | relê o GET e pede para a pessoa conferir |
| `MENU_FIXADOS_DEMAIS` | 400 | mais de 8 fixados nesta superfície (traz `limite` e `fixados`) | avisa que cabem 8 |
| `MENU_APENAS_DONO` | 403 | PUT do padrão por quem não é dono | esconda o botão quando `podeEditar` é false |
| `MENU_LAYOUT_INVALIDO` | 400 | layout fora da lista (traz `reason`, `campo`, `permitidos`) | erro de build: atualize a página |
| `MENU_TAXA_EXCEDIDA` | 429 | mais de 600 leituras ou 120 gravações por hora (traz `janela`, `limite`, `tenteDeNovoEmSegundos`) | espere e tente de novo |

Outro estabelecimento por `?parceiroId` dá o mesmo 403 de sempre (igual ao inexistente).

## App do parceiro (petjourney-app)

A lista de atalhos da Clínica, do Hotel e de "Minha empresa" usa a **mesma rota** com `?superficie=APP`: mostre só os atalhos cuja chave veio em `espacos` com `oculto: false` (mais os de `precisaDeAtencao`), na ordem da resposta. A preferência é uma só (o que a pessoa esconder no portal some no app, e vice-versa); o layout é só do portal. A barra de baixo (Acessos, Carteira) não muda.

Mapa dos atalhos do app para as chaves (um atalho segue a chave do destino em que ele mora no portal):

| Atalho do app | Chave |
|---|---|
| Clínica: `agenda`, `pedidos`, `fila` | `clinica.agenda` |
| Clínica: `retornos`, `faltas`, `atividades`, `tratamentos`, `pendencias` | `clinica.pendencias` |
| Clínica: `atendimentos`, `bulario`, `copias` | `clinica.prontuarios` |
| Clínica: `pacientes`, `correcoes` | `clinica.pacientes` |
| Clínica: `internacao`, `vagas` | `clinica.internacao` |
| Clínica: `vacinas`, `estoque` | `clinica.vacinas` |
| Clínica: `resumo` | `clinica.relatorios` |
| Clínica: `configuracao` | `clinica.configuracao` |
| Hotel: `mapa`, `reservas`, `espera`, `pedidos` | `hotel.reservas` |
| Hotel: `rotina`, `hospedes` | `hotel.hoje` |
| Hotel: `acomodacoes`, `rotinaPadrao` | `hotel.casa` |
| Hotel: `resumo` | `hotel.relatorios` |
| Banho: `agenda`, `pedidos`, `fila` | `banho.agenda` |
| Banho: `fichas` (a ficha do banho e o histórico do animal) | `banho.fichas` |
| Banho: `faltas`, `atividades` | `banho.pendencias` |
| Banho: `resumo` | `banho.relatorios` |
| Banho: `configuracao` | `banho.configuracao` |
| Minha empresa: `team`, `professionals`, `audit` | `portal.equipe` |
| Minha empresa: `establishment` | `portal.estabelecimento` |
| Minha empresa: `referrals` | `portal.divulgacao` |
| Minha empresa: `identity` | (sem chave: é da pessoa, sempre aparece) |

Cada atalho continua com a própria regra de permissão do app por cima (ex.: `vagas` só para quem não lê o prontuário). Nenhum tipo de notificação novo nesta entrega.

### `GET /parceiro/portal/pendencias` (campo novo, aditivo)

Cada item ganha `destinosDoMenu: ChaveDoMenu[]` (vazio quando o contador não tem destino no menu, como `onboardingPendente`). O acompanhamento com piora (`acompanhamentosComPiora`, rota `/clinica/acompanhamentos`) acende `clinica.pendencias`: ponha a aba de acompanhamentos dentro de Pendências, ou avise para o mapa mudar. Exemplo: `{ "chave": "pedidos", "valor": 3, "tom": "ATENCAO", "rota": "/clinica/pedidos", "destinosDoMenu": ["clinica.agenda"] }`.

## Banho e tosa (versão 2 do catálogo, 10/12)

O módulo **Banho e tosa** (`ModuloParceiro.BANHO_TOSA`, spec `docs/specs/2026/q4/q4-3/modulo-banho-e-tosa.md`) ganhou o espaço **`banho`** no menu, entre o Hotel e a ONG, com cinco destinos (a tabela de chaves acima): `banho.hoje`, `banho.agenda`, `banho.pendencias`, `banho.relatorios` e `banho.configuracao`. **As telas são as da agenda da clínica, nos mesmos caminhos da API** (`/parceiro/portal/clinica/agenda/...`, `/clinica/fila`, `/clinica/pedidos`, `/clinica/faltas`, `/clinica/resumo`, `/clinica/salas`, `/clinica/tipos-de-atendimento`, `/clinica/bloqueios`, `/clinica/politica`, o expediente e o agendamento online): a API já devolve só o que é de banho para quem opera só o banho. A ficha do banho (`banho.fichas`) e os pacotes (`banho.pacotes`) entram nas fatias seguintes, com versão nova do catálogo.

- **`versaoDoCatalogo` subiu para 2.** O `/eu` avisa; releia `GET /menu`.
- **O cadastro comum também é do banho:** `clinica.caixa`, `clinica.pacientes`, `clinica.financeiro`, `clinica.repasses`, `clinica.recebiveis` e `clinica.notas-fiscais` passam a vir com o Banho e tosa ligado (como já vinham com o Hotel). A condição de negócio do front "Estabelecimento e a aba Profissionais só com Clínica ou Hotel ligado" passa a valer também com o Banho e tosa (o banho precisa cadastrar a equipe para a agenda).
- **O estabelecimento com Clínica e Banho e tosa** vê os dois espaços: a agenda da clínica (todos os serviços) e a do banho (só os de banho). Cada pessoa esconde o que não usa.
- **O banhista** (papel `BANHISTA` sozinho) vê só o que a API abre a ele: `*.hoje`, `*.agenda` (só a aba da agenda: a fila e os pedidos dão 403) e `*.configuracao` (só leitura), no espaço da clínica e no do banho, conforme os módulos ligados. **Nunca** `clinica.pendencias`, `clinica.internacao`, `clinica.vacinas`, `clinica.relatorios`, `banho.pendencias`, `banho.relatorios` nem `clinica.pacientes`: a lista de `GET /menu` já vem sem eles. O banhista que também é recepção, enfermagem ou gestão vê a agenda inteira pelo outro papel.
- **As abas dentro do destino (mudou em 10/12, reauditoria da 1a):** o menu decide o destino; as abas dentro dele saem do `/eu`. A lista `permissoes` do `/eu` é a que a API confere em toda rota, e a agenda que vem só do `BANHISTA` vem à parte, no campo novo `permissoesNaAgendaDoBanho` (aditivo; vazio para todos os outros papéis e para o DONO). Dentro de `*.agenda`, a aba da agenda aparece com `agenda.ler` em `permissoes` **ou** em `permissoesNaAgendaDoBanho`; a aba **Fila** (e Pedidos) só com a permissão dela em `permissoes` (`agenda.ler`, `fila.gerir`, `pedido.responder`). Dentro de `*.pendencias`, Faltas e Atividades só por `permissoes`. Para o banhista sozinho, `permissoes` não tem `agenda.ler`: a aba Fila some, em vez de abrir e dar 403 `SEM_PERMISSAO`. Tabela completa no guia do banho (`docs/frontend/dezembro-2026/modulo-banho-e-tosa.md`, "O banhista").
- **Selo do "Precisa de atenção":** os contadores da agenda (`agendamentosSemConfirmacao`, `fila`, `filaComOferta`, `vagasParaAFila`, `pedidos`, `faltasSemJustificativa`) saem em `GET /pendencias` com `modulo: "BANHO_TOSA"` quando o estabelecimento não tem a Clínica; aí o `destinosDoMenu` é `banho.agenda` (ou `banho.pendencias`, nas faltas). Com a Clínica, continuam acendendo `clinica.agenda` e `clinica.pendencias` (o número conta todos os serviços).
- **Teste espelho:** o enum `ChaveDoMenu` do contrato ganhou as cinco chaves `banho.*`, e `EspacoDoMenu` ganhou `banho`.

### A ficha do banho (versão 4 do catálogo, 11/12)

A versão 3 é a do plano de acompanhamento crônico (`clinica.planos` e `clinica.planos-modelo`), que chegou ao develop antes; o banho entrou por cima dela como a 4. O front não fixa o número: relê o menu quando o `/eu` traz um diferente.

- **Destino novo `banho.fichas`** (espaço `banho`, seção `dia`, entre `banho.agenda` e `banho.pendencias`): as fichas do dia, a ficha com as fotos, finalizar, retirar do app e o histórico do animal (rotas `/parceiro/portal/banho/...`, guia `modulo-banho-e-tosa.md`). Permissão `banho.ler`, área `BANHO_TOSA`, portal e app.
- **O banhista abre `banho.fichas`** pela permissão própria (`banho.ler` é do papel): não é uma tela da agenda e não leva a marca `abertaAoBanhista`. O financeiro e o veterinário sem outro papel não veem.
- **`versaoDoCatalogo` subiu para 3.** O `/eu` avisa; releia `GET /menu`. O enum `ChaveDoMenu` do contrato ganhou `banho.fichas` (teste espelho).
- **Selo:** o contador novo `banhosSemFicha` (ficha em andamento há mais de 12 horas, `modulo: "BANHO_TOSA"`) acende `banho.fichas`.
