# Spec: carteirinha com cor, avisos de manejo, porte e diagnóstico completo (API)

**Status:** Implementado (commit local no worktree `wt/carteirinha-campos`, sobre `origin/develop` eb0ac801, sem push; aguardando a auditoria)
**Card:** PJ-VZEBKP, subtarefa PJ-VLLNEP (parte de API). App e PDF são do Luís, pelo guia.
**Criado em:** 2026-11-24
**Origem:** `petjourney-app/docs/specs/2026-08-14-carteirinha-campos-vet-e-diagnostico.md` (o veterinário pediu cor e temperamento; o diagnóstico aparecia como uma palavra só, "Pele", "Outra").

## 1. Decisões (do orquestrador, 24/11)

1. "Nome completo" do responsável não passa a ser obrigatório.
2. `Pet.cor`: texto livre curto (até 40 code points, `@MaxCodePoints`, CHECK no banco), no Pet base, todas as espécies.
3. Temperamento vira **aviso de manejo estruturado** no Pet base: `avisosDeManejo` (enum novo `AvisoDeManejo`: MORDE, PRECISA_FOCINHEIRA, PRECISA_SEDACAO, AGRESSIVO_COM_ANIMAIS, MEDROSO), coluna array com default `{}`, e `avisoDeManejoObs` (até 140 code points). Distinto do `TemperamentoPet` do diário (humor do dia).
4. Título do diagnóstico pronto na API, campo NOVO `tituloCompleto` (+ `tituloCurto` para chip). O `titulo` do snapshot é a CHAVE e não muda de sentido; `tituloLabel` fica.
5. Porte: o que existe (`dogInfo.porte`), com rótulo traduzido, e some quando não existe.
6. Endereço do responsável nunca na carteirinha pública nem no acesso do prestador.
7. Superfícies: all-info, carteirinha pública, acesso do prestador, emergência (avisos), POST/PATCH do pet.
8. Migration só aditiva; contrato exportado.

## 2. Exceções e tratamento

Origem: **[I]** minha lista (escrita antes do código), **[C]** cenarista independente, **[I+C]** as duas. Cada uma vira teste (arquivo indicado) ou cenário em `qa/cenarios/`.

### Contrato e build antiga

- **X1 [I+C] App antigo edita o pet sem os campos novos.** PATCH sem `cor`/`avisosDeManejo`/`avisoDeManejoObs`: nada muda (ausente = `undefined` no Prisma). Teste: `pet.service.spec` (PATCH sem o campo mantém) + integração (POST e PATCH reais).
- **X2 [I+C] Build nova limpa o campo.** `cor: ""`, `"   "` ou `null` viram `null` e limpam; `avisosDeManejo: []` ou `null` gravam `{}`; `avisoDeManejoObs` igual a `cor`. `avisosDeManejo: ""` conta como ausente (o mesmo `vazioComoAusente` do `porte` e do `sexo` deste DTO: lixo de formulário não apaga dado). Teste: `create-pet.dto.spec` + integração.
- **X3 [C, contestado em parte] "PATCH com o objeto inteiro de um GET".** Contestação: o GET do pet já traz `id`, `createdAt`, `especieLabel`, `carenciaAtiva`, `dogInfo.id`, e o `forbidNonWhitelisted` responde 400 a eles desde antes deste card; o app não ecoa o GET, ele monta o corpo com os campos do formulário (`normalizePetWritePayload`, `services/pet/pet-service.ts`). Tratamento: os rótulos e títulos (`avisosDeManejoLabels`, `porteLabel`, `tituloCompleto`, `tituloCurto`) ficam só na resposta, fora do DTO; o teste é o PATCH com os campos editáveis exatamente como o GET devolve (`cor: null`, `avisosDeManejo: []`, `avisoDeManejoObs: null`, `dogInfo` só com `raca/porte/castrado`) e a resposta 200 sem mudar nada. O guia diz que o rótulo não volta no PATCH.
- **X4 [I] Aviso repetido ou fora de ordem.** `["MORDE","MORDE","MEDROSO"]` grava `{MORDE, MEDROSO}` na ordem do enum, sem duplicata. Valor fora do enum: 400 com o nome do campo. Mais de 5 depois de tirar a duplicata não acontece (o enum tem 5). Teste: `create-pet.dto.spec`.
- **X5 [I] Build futura com aviso novo contra API velha / app velho lendo aviso novo.** API recusa o desconhecido com 400 (não grava lixo). Na volta, toda resposta leva `avisosDeManejoLabels` no idioma do pedido: o app velho que não conhece o código mostra o rótulo. Teste: unitário do rótulo.

### Texto livre

- **X6 [I+C] Texto acima do teto.** `cor` com 41 code points ou `avisoDeManejoObs` com 141: 400 com o nome do campo, nunca truncamento silencioso. "❤️" conta 2 (o CHECK do banco conta como o `char_length`). Teste: `create-pet.dto.spec`.
- **X7 [C] Controle, bidi e invisível.** `transformTextoCurto`: tira `\p{Cf}` (bidi U+202E, zero-width), troca controle por espaço, colapsa, apara, NFC. Só invisível vira `null`. Teste: `create-pet.dto.spec`.
- **X8 [C] Subtipo do diagnóstico sem teto.** Ganha `@MaxCodePoints(120)` e a mesma normalização, só no DTO (escrita nova). Sem CHECK no banco: linha antiga mais longa continua legível e o PATCH que não manda `subtipo` não dá 400. `OUTRA` sem subtipo continua aceito. Teste: `diagnostico.service.spec` / dto.

### Título do diagnóstico

- **X9 [I+C] Cascata numa função pura (`tituloDoDiagnostico`).** Ordem: subtipo útil, depois (só nas superfícies do responsável) a primeira linha útil da observação, depois o rótulo longo. Com subtipo: `"Rótulo: subtipo"`; `OUTRA` com subtipo: só o subtipo; subtipo que já começa pelo rótulo ("Renal crônica" em RENAL): só o subtipo. Separador `": "`, nunca travessão. Teste em tabela: 13 categorias x {subtipo, só observação, nada} x 6 locales, mais a propriedade "nunca 'Outra', nunca o rótulo curto sozinho, nunca travessão" (`diagnostico-titulo.spec.ts`).
- **X10 [C] Subtipo inútil.** Vazio, só espaço, só pontuação, ou igual à categoria em qualquer idioma ("renal" em RENAL, "Outra" em OUTRA, "DERMATOLOGICA"): não conta como subtipo, a cascata segue. Teste: tabela.
- **X11 [C] Observação enorme ou que começa com quebra de linha.** Pega a primeira linha com letra ou número, corta em 80 code points com reticências (U+2026) no fim de palavra, sem partir emoji nem sequência ZWJ (corte por grafema, `Intl.Segmenter`). Teste: tabela + emoji de família.
- **X12 [C] OUTRA sem nada.** "Outro problema de saúde" (pt), nunca "Outra". O cenarista trocou o "Diagnóstico sem descrição" do pedido inicial; aceito: diz o que é sem soar como erro. Teste: tabela.
- **X13 [I] Rótulo longo igual ao curto.** FELV, FIV, CANCER e DIABETES já eram descritivos, mas a propriedade "nunca o rótulo curto sozinho" exige texto diferente: "Infecção por FeLV (leucemia felina)", "Infecção por FIV (imunodeficiência felina)", "Câncer (tipo não informado)", "Diabetes (tipo não informado)". Diz ao veterinário que o tipo não foi informado. Teste: tabela.
- **X14 [C] Árabe.** O texto digitado (subtipo ou linha da observação) vai isolado com FSI/PDI (U+2068/U+2069) só no `ar`, para "Dermatológica: atopia" não inverter a ordem. As marcas não contam no teto. Teste: tabela.
- **X15 [I+C] Observação com telefone não vaza.** A observação só entra no título das superfícies do responsável (GET/POST/PATCH `/diagnostico`, all-info, tratamento contínuo do app). Snapshot do prestador, mensagem do WhatsApp, ficha de encaminhamento, ficha de emergência e leitura da clínica usam a cascata sem observação. A carteirinha pública não tem diagnóstico desde 14/08 (duas camadas) e continua sem. Teste: observação "ligar 11 99999-0000" e o snapshot, a emergência e o QR sem o número.
- **X16 [I+C] Paridade.** Uma função só nos construtores: `montar-snapshot` (diagnósticos e o `diagnostico` do tratamento contínuo), `rotular-snapshot` (leitura), `handoff.helper` (WhatsApp), `ficha-encaminhamento` (alerta de condição), emergência, leitura da clínica, all-info e `/diagnostico`. Audit grep de `traduzDiagnostico` e `DIAGNOSTICO_LABELS`. Teste de paridade: o mesmo diagnóstico dá o mesmo título em todos.
- **X17 [I] Diagnóstico embutido no tratamento.** `tratamentosFixos[].diagnostico` do all-info e do `GET /tratamento-fixo` ganha o mesmo título do diagnóstico (a observação é lida para o cálculo e não sai). Sem isto o PDF mostra "Pele" no tratamento e "Pele: coceira" no diagnóstico.

### Superfícies públicas e do prestador

- **X18 [I+C] Carteirinha pública (QR).** Entram `cor`, `avisosDeManejo` e os rótulos, e `porteLabel` quando existe. Não entram `avisoDeManejoObs` (texto livre num link permanente) nem endereço. Teste de contrato com a whitelist EXATA das chaves (falha se aparecer chave nova); pet com endereço, telefone, e-mail e CPF cadastrados não tem nada disso no JSON. Teste: `public-pet.controller.spec`.
- **X19 [I] Pet de dono com exclusão agendada no QR.** Hoje a carteirinha pública não confere o dono (a do tutor confere). Com os campos novos, um link permanente seguiria mostrando nome e avisos de quem pediu para sair. Tratamento: dono com `Usuario.ativo=false` ou e-mail `@petjourney.deleted` dá o mesmo 404 de slug inexistente. Pet sem responsável (paciente externo) segue como hoje. Teste: `public-pet.controller.spec`.
- **X20 [I+C] Acesso do prestador.** Chaves próprias no snapshot: `avisosDeManejo` (sempre, `[]` quando não há), `avisosDeManejoLabels` (na leitura), `avisoDeManejoObs`, `cor`, `porte` e `porteLabel` (estes só quando existem). Fora das categorias: é segurança de quem pega o animal, e o dono os vê na tela de compartilhar. Não se misturam com `comportamento`.
- **X21 [I] Canal do código sem login zera raça, sexo e nascimento (revisão de segurança de aebc8cea).** Por isso os campos novos entram pelo snapshot, que é o registro do que o dono consentiu, e não pelo cabeçalho. Valor AO VIVO quando o acesso está vigente, a conta do criador viva e o pet ainda dele (a mesma regra da identidade ao vivo): o aviso "morde" salvo depois de criar o acesso chega ao tosador sem esperar o "atualizar resumo". Fora disso vale a cópia gravada.
- **X22 [I+C] Snapshot antigo (sem as chaves novas).** Ausente não é vazio: as chaves não aparecem, o dado ao vivo não entra (o dono não consentiu esses campos naquele acesso), nada de "Não informado". `tituloCompleto` é montado na leitura a partir de `titulo` (enum) e `detalhe` (subtipo), e cai no rótulo longo. Nunca 500. Teste com fixture antiga.
- **X23 [I+C] Endereço nunca no acesso do prestador.** O `petSnapshotInclude` não lê `tutor` nem `endereco`; o SQL da identidade ao vivo não junta `Endereco`. Teste trava as duas coisas e a whitelist das chaves do snapshot.
- **X24 [I] Emergência.** A ficha (veterinário com selo) leva `avisosDeManejo`, rótulos e `avisoDeManejoObs`, e cada condição ganha `tituloCompleto`/`tituloCurto` sem observação. Teste: `emergencia.service.spec`.

### Família, posse e espécie

- **X25 [C] Quatro papéis.** Leitura do all-info pelo assert de leitura (dono e família leem; estranho 403); PATCH pelo assert de dono (família e estranho: 403). Pet inexistente segue o 404 "Pet não encontrado" que o módulo do pet sempre deu (`assertPetOwnership`, compartilhado por dezenas de rotas): achado antigo, registrado no relatório, fora deste card. `GET /endereco?usuarioId=<dono>` pedido por outra conta, família inclusive, dá o mesmo 403 de `usuarioId` inexistente: o PDF gerado pela família sai sem o endereço do dono. Teste: `pet.service.spec` e `endereco.service.spec`.
- **X26 [C] Espécies.** `cor` e avisos aceitos nas 8 espécies (não passam pelo `recusaEspecie`). `porteLabel` só para cachorro com porte, no idioma do pedido; peixe, gato e os outros não têm a chave. Teste: unitário nas 8.
- **X27 [I] Família lê, não edita.** Membro da família vê cor e avisos no all-info (precisa para levar ao veterinário); editar segue só do dono.

### Fora do escopo (registrado)

- Endereço no PDF: o app já busca `GET /endereco?usuarioId=` (do próprio usuário); a API não muda.
- Aviso de manejo na mensagem do WhatsApp (handoff) e nos alertas da ficha de encaminhamento: o prestador vê o bloco ao abrir o link. Fica como follow-up (mexe nos moldes de 6 idiomas).
- `Pet.porteClinico` (o porte declarado ao hotel, 5 faixas): não entra na carteirinha; a ficha do hotel vence e ele só é gravado pela rota do hotel.
- Leitura da clínica vinculada (`vinculo-clinico/leitura`, carteirinha para o portal): não ganhou `tituloCompleto`. O serviço não recebe idioma hoje e o portal já recebe categoria, subtipo e observação; fica como follow-up junto com o i18n do portal.
- Pet inexistente no `PATCH /pet/:id` segue 404 (comportamento antigo do `assertPetOwnership`, compartilhado).

## 3. Decisões tomadas na implementação

- **D-I1. Nome dos campos de título.** `tituloCompleto` e `tituloCurto` em toda superfície (diagnóstico, all-info, tratamento, snapshot, emergência), por decisão do orquestrador: no snapshot `titulo` é a chave e `tituloLabel` o rótulo da categoria, e os dois não mudam de sentido.
- **D-I2. A observação entra como "Rótulo: linha"**, não a linha sozinha (o leitor sabe que é de pele). OUTRA com texto sai sem prefixo.
- **D-I3. Identificação no snapshot, não no cabeçalho.** O canal do código zera o cabeçalho que o dono não consentiu (raça, sexo, nascimento). Cor, porte e aviso entram como chaves do snapshot (consentidas na criação) e vêm ao vivo enquanto o acesso vale.
- **D-I4. Carteirinha pública chave a chave.** A resposta deixou de espalhar o objeto do banco: um campo que entre no `select` por engano não chega ao link permanente.
- **D-I5. Mensagem do WhatsApp e ficha de encaminhamento** usam o mesmo título ("Tem Problema de pele no histórico de saúde."; "Condição ativa registrada pelo responsável: Renal: Fase 2.").
- **D-I6. `tratamentosContinuos[].diagnostico`** do snapshot passou do subtipo sozinho para o título completo ("Câncer: Linfoma"), pela paridade.
- **D-I7. `avisosDeManejo: ""`** conta como ausente (mesma regra do `porte`/`sexo` do DTO), para lixo de formulário não apagar o aviso.

## 4. Migration (ação manual em produção)

`prisma/migrations/20261124150000_carteirinha_cor_e_avisos_de_manejo/migration.sql`: cria o enum `AvisoDeManejo`, as colunas `Pet.cor`, `Pet.avisosDeManejo` (array, default `{}`) e `Pet.avisoDeManejoObs`, e os CHECKs `Pet_cor_tamanho` (1 a 40) e `Pet_avisoDeManejoObs_tamanho` (1 a 140). Só adição; colunas novas nascem vazias, então os CHECKs não reprovam linha existente. Aplicada no dev em 24/11.

## 5. Change Log

- 2026-11-24: exceções escritas antes do código e fundidas com a lista do cenarista.
- 2026-11-24: implementado. Schema e migration; `CreatePetDto` com os três campos; `PetService` (POST/PATCH campo a campo, rótulos e títulos nas leituras); `tituloDoDiagnostico` (`src/common/i18n/diagnostico-titulo.ts`) usado em `/diagnostico`, all-info, `/tratamento-fixo`, snapshot (montagem e leitura), WhatsApp, ficha de encaminhamento e emergência; rótulos `AVISO_DE_MANEJO_LABELS`, `PORTE_CACHORRO_LABELS` e `DIAGNOSTICO_TITULO_LONGO_LABELS` nos 6 idiomas; carteirinha pública com a whitelist e o 404 do dono em exclusão; identificação ao vivo no snapshot; cenários em `qa/cenarios/carteirinha-campos.json`; guia em `docs/frontend/novembro-2026/carteirinha-campos-e-diagnostico.md`.
