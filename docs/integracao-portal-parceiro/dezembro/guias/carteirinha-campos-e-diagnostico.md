# Carteirinha: cor, avisos de manejo, porte e diagnóstico completo (app, site e portal)

**API:** commit local no worktree `wt/carteirinha-campos` (24/11), ainda sem push; o guia vale a partir do `develop` que trouxer `feat(pet): cor, avisos de manejo, porte e titulo completo do diagnostico na carteirinha`.
**Spec:** `docs/specs/2026/q4/q4-2/carteirinha-campos-e-diagnostico.md` (exceções X1 a X27). Origem: `petjourney-app/docs/specs/2026-08-14-carteirinha-campos-vet-e-diagnostico.md`.
**Card:** PJ-VZEBKP (API em PJ-VLLNEP).

## A ideia em uma frase

O veterinário pediu cor e temperamento na carteirinha, e reclamou do diagnóstico que saía como uma palavra só ("Pele", "Outra"). Agora o pet tem **cor** (texto curto), **avisos de manejo** (lista fechada: morde, precisa de focinheira...) com uma **observação** curta, o **porte** sai rotulado, e todo diagnóstico vem com um **título pronto** montado pela API (`tituloCompleto`), igual em todas as telas.

## Regras que valem em todas as telas

- **Use o título da API, não monte o seu.** `formatDiagnosticoTitulo()` (`src/features/saude-estruturada/format.ts`) e `diagnosticoTitulo()` (`utils/carteirinha-pdf.ts`) passam a ler `diagnostico.tituloCompleto` (e `tituloCurto` em chip). Fallback para o formato antigo só enquanto o campo não vier (API velha).
- **Rótulo é só de resposta.** `avisosDeManejoLabels`, `porteLabel`, `tituloCompleto` e `tituloCurto` nunca vão no POST/PATCH: a API responde 400 se vierem. O formulário manda só `cor`, `avisosDeManejo` e `avisoDeManejoObs`.
- **Ausente não é vazio.** Campo que não veio na resposta não aparece na tela (nada de "Não informado" para porte de peixe, nem para cor num acesso antigo). "Não informado" só onde a carteirinha já mostra isso hoje para campo do próprio pet (grade de identificação do PDF), e só para `cor`.
- **Aviso de manejo fica junto do alerta de alergia**, não na grade de identificação. É aviso de segurança para quem vai pegar o animal.
- Textos sem travessão e sem "tutor" (use "responsável"), nos 6 idiomas, com en-GB explícito.
- Endereço: o PDF continua buscando `GET /endereco?usuarioId=<o próprio usuário>`. Conta que não é a dona (família) recebe 403 ali: o PDF gerado pela família sai **sem** endereço. A carteirinha pública e o acesso do prestador **nunca** trazem endereço.

---

## Contrato

### Escrita: `POST /pet` e `PATCH /pet/:id`

| Campo | Tipo | Regra |
|---|---|---|
| `cor` | `string \| null` | Até 40 caracteres (emoji com variação conta 2). Espaços nas pontas, invisíveis e quebra de linha saem. `""`, só espaços ou `null` **limpam**. |
| `avisosDeManejo` | `AvisoDeManejo[] \| null` | `MORDE`, `PRECISA_FOCINHEIRA`, `PRECISA_SEDACAO`, `AGRESSIVO_COM_ANIMAIS`, `MEDROSO`. `[]` ou `null` **limpam**. Repetição sai e a ordem vira a do enum. Valor fora da lista: 400. |
| `avisoDeManejoObs` | `string \| null` | Até 140 caracteres. Mesmas regras de `cor`. |

- **Ausente mantém** (o app antigo não manda e não apaga nada).
- Aceitos nas 8 espécies.
- Erros: 400 do validador com o nome do campo (`cor deve ter no máximo 40 caracteres`, `each value in avisosDeManejo must be one of...`). Não há código novo de erro.

### Leitura do pet: `GET /pet/allinfos/:id`, `GET /pet/:id`, `GET /pet/byTutorId/:id`

Além dos três campos acima, crus:

- `avisosDeManejoLabels: string[]`: rótulos no idioma do pedido, na mesma ordem de `avisosDeManejo`.
- `porteLabel?: string`: só para cachorro com `dogInfo.porte` ("Grande", "Large"). Sem porte, a chave não vem.
- Só no `allinfos`: `diagnosticos[].tituloCompleto` e `diagnosticos[].tituloCurto`, e o mesmo em `tratamentosFixos[].diagnostico` (o diagnóstico vinculado).

### Diagnóstico: `GET /diagnostico?petId=`, `GET /diagnostico/:id`, `POST`, `PATCH`

Toda resposta traz `tituloCompleto` e `tituloCurto` (até 48, para chip), no idioma do pedido. `GET /tratamento-fixo` e `GET /tratamento-fixo/:id` trazem o mesmo em `diagnostico`.

- `subtipo` ganhou teto de **120 caracteres** só na escrita (`OUTRA` sem subtipo continua aceito; diagnóstico antigo mais longo continua legível).

Como o título é montado (o app só exibe):

| O que o responsável preencheu | `tituloCompleto` (pt-BR) |
|---|---|
| Dermatológica + subtipo "atopia" | `Dermatológica: atopia` |
| Dermatológica, sem subtipo, observação "Coceira nas patas\n..." | `Dermatológica: Coceira nas patas` (só nas telas do responsável) |
| Dermatológica, sem nada | `Problema de pele` |
| Cardíaca / Renal / Hepática / Endócrina, sem nada | `Problema no coração` / `Problema nos rins` / `Problema no fígado` / `Problema hormonal` |
| Outra + subtipo "epilepsia" | `epilepsia` |
| Outra, sem nada | `Outro problema de saúde` (nunca "Outra") |
| FeLV / FIV / Câncer / Diabetes, sem nada | `Infecção por FeLV (leucemia felina)` / `Infecção por FIV (imunodeficiência felina)` / `Câncer (tipo não informado)` / `Diabetes (tipo não informado)` |

A observação só vira título nas telas do responsável (app e PDF dele). No acesso do prestador, na ficha de emergência e na mensagem do WhatsApp, a observação nunca entra (ela nunca fez parte do que eles recebem).

### Carteirinha pública: `GET /public/:slug` (QR da coleira)

Chaves novas: `cor`, `avisosDeManejo`, `avisosDeManejoLabels` e `porteLabel` (só cachorro com porte). **Não** vêm: a observação do aviso (texto livre num link permanente), endereço, telefone, e-mail, CPF, diagnóstico. Dono com a conta em exclusão: a página responde o mesmo 404 de link inválido.

### Acesso do prestador: `GET /prestador/acesso/:codigo` (site e app) e o detalhe do portal

Dentro de `snapshot`:

- `avisosDeManejo` (sempre em acesso criado ou com resumo atualizado depois desta versão; `[]` = nenhum aviso), `avisosDeManejoLabels`, e, quando existem, `avisoDeManejoObs`, `cor`, `porte` e `porteLabel`.
- Com o acesso vigente, esses campos vêm **ao vivo** do pet: o aviso "morde" salvo depois de criar o acesso chega ao tosador sem atualizar o resumo.
- **Acesso antigo não tem nenhum deles.** Não mostre o bloco (ausente não é vazio).
- `snapshot.diagnosticos[]` ganhou `tituloCompleto` e `tituloCurto`, também nos acessos antigos. `titulo` e `tituloLabel` continuam o nome da categoria e `detalhe` o subtipo. Quem desenha uma linha só lê `tituloCompleto`.
- `snapshot.tratamentosContinuos[].diagnostico` (o "ligado a ...") passou a ser o mesmo título: `ligado a Câncer: Linfoma`, `ligado a Problema de pele`.

### Ficha de emergência (portal): `POST /parceiro/portal/emergencia/ficha`

Novos: `avisosDeManejo`, `avisosDeManejoLabels`, `avisoDeManejoObs`, e `condicoes[].tituloCompleto` / `tituloCurto`.

---

## As 6 superfícies

### 1. Cadastro (`addPet.tsx`) e 2. Edição (`editPetProfile.tsx`)
- Campo **"Cor"** (texto, limite 40). Ajuda: "Ex.: caramelo com branco, preto, tigrado."
- Bloco **"Cuidados ao manusear"**, com chips de múltipla escolha:
  - "Morde"
  - "Precisa de focinheira"
  - "Precisa de sedação"
  - "Agressivo com outros animais"
  - "Medroso"
- Campo **"Observação para quem cuida"** (texto, limite 140). Ajuda: "Aparece para o veterinário e quem cuida do pet, nunca na página pública do QR."
- Edição: semeie com o que veio no GET. Para limpar, mande `cor: null` (ou `""`), `avisosDeManejo: []`, `avisoDeManejoObs: null`. Nunca mande os campos de rótulo.

### 3. Perfil do pet (`petProfile.tsx`) e carteirinha no app (`petCard.tsx`)
- Cor na identificação; porte com `porteLabel` (só quando vier).
- Avisos: uma faixa de atenção ao lado do alerta de alergia, com `avisosDeManejoLabels` e a observação embaixo.
- Diagnósticos: `tituloCompleto`.

### 4. PDF (`utils/carteirinha-pdf.ts`)
- Grade de identificação: entram **Cor** (`cor`, ou "Não informado") e **Porte** (`porteLabel`, só cachorro; a linha some para as outras espécies). A grade vai de 8 para até 10 campos: rode `npm run preview:carteirinha` antes e depois e compare a contagem de páginas.
- Alerta: junto do bloco de alergia, "Cuidados ao manusear: Morde, Precisa de focinheira" e a observação.
- Diagnóstico: `tituloCompleto` no lugar de `diagnosticoTitulo()`. No tratamento, `tratamento.diagnostico.tituloCompleto`.
- Endereço: o que o PDF já busca (`GET /endereco?usuarioId=` do próprio usuário, o `principal`). Sem resposta (família), sem a linha.

### 5. Carteirinha pública (`app/carteirinha/[slug].tsx` e a página do site)
- Cor na identificação, porte com `porteLabel`, e os avisos (`avisosDeManejoLabels`) junto de `alertasCriticos`. Ex.: "Atenção: morde. Precisa de focinheira."
- Não há observação nem diagnóstico aqui.

### 6. Acesso do prestador (site `service/prestador/snapshot-blocos.ts`, app e portal)
- Bloco "Cuidados ao manusear" no topo, só quando `snapshot.avisosDeManejo` existe e não está vazio, com a observação.
- Cor e porte na identificação, só quando vierem.
- Diagnóstico: o site imprime `titulo` direto (hoje "Dermatológica"): passe a imprimir `tituloCompleto ?? titulo`.

---

## Roteiro de teste (conta `qa-premium@petjourney.test`, senha `Teste@123`, pet Luna)

1. Editar a Luna: cor "Caramelo com branco", marcar "Morde" e "Precisa de focinheira", observação "Só com petisco". Salvar.
   - **Esperado:** salva; ao reabrir, os três campos voltam como foram salvos (os chips na ordem Morde, Precisa de focinheira).
2. Editar de novo e só trocar o nome. Salvar.
   - **Esperado:** cor, avisos e observação continuam lá.
3. Colar 41 letras na cor.
   - **Esperado:** o campo não deixa passar de 40 (se passar, a API responde erro e nada muda).
4. Abrir o perfil e a carteirinha da Luna (português e, trocando o idioma do aparelho, inglês britânico).
   - **Esperado:** cor; porte "Médio" (en-GB: "Medium"); faixa de atenção com "Morde, Precisa de focinheira" (en-GB: "Bites, Needs a muzzle") ao lado das alergias.
5. Cadastrar 3 diagnósticos: "Outra" sem nada; "Dermatológica" sem subtipo com observação "Coceira nas patas"; "Renal" com subtipo "Fase 2".
   - **Esperado:** os cards mostram "Outro problema de saúde", "Dermatológica: Coceira nas patas" e "Renal: Fase 2". Nunca "Outra", nunca "Pele" sozinho.
6. Exportar o PDF da carteirinha.
   - **Esperado:** grade com Cor e Porte; aviso de manejo junto da alergia; os 3 diagnósticos com os títulos do passo 5; endereço principal do responsável.
7. Abrir a carteirinha pública pelo QR (sem login).
   - **Esperado:** cor, porte e "Morde, Precisa de focinheira". **Não** aparecem "Só com petisco", nem endereço, telefone ou diagnósticos.
8. Criar um acesso de prestador marcando Diagnósticos e abrir o link.
   - **Esperado:** bloco "Cuidados ao manusear" com a observação; diagnósticos "Outro problema de saúde", "Problema de pele" (sem a observação, de propósito) e "Renal: Fase 2".
9. Com o acesso aberto, voltar ao app, marcar também "Precisa de sedação" e recarregar o link.
   - **Esperado:** o aviso novo aparece sem precisar de "atualizar resumo".
10. Abrir um acesso criado antes desta versão.
    - **Esperado:** nenhum bloco de cuidados nem cor/porte; os diagnósticos já com o título completo.
11. Logado como `qa-familia-convidado@petjourney.test` (família), abrir um pet da líder e exportar o PDF.
    - **Esperado:** cor e avisos aparecem; o PDF sai sem o endereço da dona (a rota de endereço responde 403 para a família).
12. Desfazer: limpar cor, avisos e observação da Luna e apagar os 3 diagnósticos.
    - **Esperado:** a carteirinha volta ao que era antes do passo 1.

**Não é bug:**
- Porte só aparece em cachorro.
- No acesso do prestador o diagnóstico sem subtipo mostra o rótulo longo ("Problema de pele") mesmo quando há observação: a observação não vai para o prestador.
- Acesso antigo sem bloco de cuidados: o dono não tinha compartilhado esses campos naquele acesso.
