# Carteira de vacina por foto (PJ-X6LF9O / PJ-7071DO): guia do app

API: spec `docs/specs/2026/q4/q4-2/carteira-de-vacina-por-foto.md` (pasta `C:\TRABALHO\PetJourney\wt\vacina-por-foto` até o push).
Só o app do responsável. Nenhum tipo de notificação novo. Um valor novo em `Vacina.origem`: `LEITURA_VACINA`.

**Por que:** menos de 10 trials abriram o app na semana. Fotografar a carteira e ter o histórico em 30 segundos é o atalho de ativação. A primeira carteira de cada pet é grátis em qualquer plano, inclusive no Básico.

## 1. Fluxo de telas sugerido

1. **Entrada.** Botão "Fotografar carteira de vacina" na tela de Vacinas do pet (e, se couber, no fim do cadastro do pet: "Tem a carteira de vacina? Fotografe e a gente preenche"). Antes de mostrar, chame `GET /leitura-vacina/acesso?petId=` (seção 2):
   - `disponivel: true` e `ativacaoGratis: true`: selo "Grátis para este pet";
   - `disponivel: false`: esconda o botão ou mostre a oferta pelo `motivo` (tabela da seção 6).
2. **Câmera.** De 1 a 6 fotos (uma por página) ou 1 PDF. Dica na tela: "Fotografe as páginas de vacina, com boa luz, uma de cada vez". HEIC precisa ser convertido para JPEG antes do envio (415 com `reason: "HEIC"`).
3. **Lendo.** `POST /leitura-vacina` devolve 202 com o `id`; faça `GET /leitura-vacina/:id` a cada 2 s até sair de `PROCESSANDO`. No bench, a leitura levou de 2 a 13 s. Mostre "Lendo a carteira..." e deixe sair da tela: a leitura continua e aparece de novo em `acesso.emAndamento`.
4. **Revisão.** Lista das `aplicacoes`, cada uma com:
   - caixa de marcação (`selecionadaPorPadrao`);
   - a vacina (chip do catálogo pré-selecionado, ou "Outra" com o texto);
   - data da aplicação (com os candidatos quando em dúvida);
   - próxima dose;
   - lote e fabricante.
   Os `motivosRevisao` aparecem logo abaixo do item, já traduzidos. Os `avisos` da leitura viram faixa no topo.
5. **Confirmar.** O botão manda só os itens marcados (`POST /leitura-vacina/:id/confirmar`).
6. **Resultado.** "3 vacinas adicionadas, 1 já estava no histórico, 2 lembretes de reforço criados". Para cada reforço `ATRASADO`, ofereça "Criar lembrete para hoje" (seção 5).
7. **Descartar.** "Não é isso" ou voltar na revisão chama `POST /leitura-vacina/:id/descartar`. Isso apaga a foto na hora.

## 2. `GET /leitura-vacina/acesso?petId=`

```json
{
  "disponivel": true,
  "motivo": null,
  "ativacaoGratis": true,
  "tentativasVoltamEm": null,
  "limiteMensal": 6,
  "usadasNoMes": 2,
  "renovaEm": "2026-12-01T03:00:00.000Z",
  "oferta": null,
  "emAndamento": [{ "id": "cm...", "status": "AGUARDANDO_CONFIRMACAO", "criadoEm": "..." }]
}
```

- `motivo`:
  - `null`;
  - `FLAG_DESLIGADA`;
  - `SOMENTE_LEITURA` (família só com leitura);
  - `PLANO` (o plano do dono não lê e a leitura grátis do pet já foi usada);
  - `TENTATIVAS_ESGOTADAS` (as leituras deste pet falharam o tanto permitido hoje; veja `tentativasVoltamEm`);
  - `GASTO_DO_DIA` (as leituras dos pets deste dono chegaram ao teto de gasto de 24 h; sem oferta);
  - `ORCAMENTO` (a leitura está fora por hoje; quem não paga vem com `oferta`);
  - `LIMITE_MENSAL`.
- `ativacaoGratis: true` só quando a próxima leitura deste pet sai de graça AGORA.
- `tentativasVoltamEm` (com `TENTATIVAS_ESGOTADAS`): quando a próxima tentativa do pet volta, em ISO. Até 24/11 o campo se chamava `ativacaoVoltaEm`, e o motivo, `ATIVACAO_ESGOTADA`: os dois saíram.
- `oferta` (com `PLANO`, `TENTATIVAS_ESGOTADAS`, `LIMITE_MENSAL` e, para quem não paga, `ORCAMENTO`): `PREMIUM` (quem é Pro) ou `PLANOS` (Básico e Freemium). O Premium nunca vê oferta.
- **Quem não paga gasta tentativa com a leitura que falha.** Não paga: Básico, Freemium em trial (todo cadastro novo) e conta sem assinatura paga da loja. Se a IA leu a foto e ela não era uma carteira (ou estava ilegível, ou a leitura passou do tempo), a tentativa conta, na leitura grátis e na cota do trial.
  - Por pet, em 24 h: Básico tem 1 tentativa que falha; o trial tem 2. Depois, `TENTATIVAS_ESGOTADAS` até a janela andar.
  - Quem paga (Pro e Premium da loja): a leitura grátis tem 2 tentativas e depois segue pela cota do mês; a falha na cota não gasta tentativa.
  - Falha nossa (motor fora do ar, orçamento do dia) não gasta.
  - A leitura grátis é de no máximo 5 pets por dono em 24 h. Apagar o pet e criar outro não devolve a leitura grátis: passou disso, a carteira segue pela cota do mês (ou o Básico recebe a oferta).
  - Por isso, na câmera de quem não paga, reforce a dica: "Fotografe só as páginas de vacina, com boa luz".
- `limiteMensal: null` e `renovaEm: null`: sem limite (o dev roda assim). Não mostre contador.
- A cota é do **dono** do pet: o mesmo número de leituras de receita do plano (Básico 0, Freemium 2, Pro 6, Premium 10), contado à parte da receita. A primeira carteira de cada pet não conta.
- Pet de outra conta ou inexistente: 403.

## 3. `POST /leitura-vacina` (multipart)

| Campo | Tipo | |
|---|---|---|
| `petId` | texto | obrigatório |
| `arquivos` | 1 a 6 imagens JPEG, PNG ou WebP (até 5 MB cada e **25 MB juntas**) ou 1 PDF (até 10 MB) | obrigatório, sem misturar PDF e imagem |
| `forcarNova` | `"true"` | lê de novo um arquivo já confirmado nas últimas 24 h |

- Mande os campos de texto (`petId`, `forcarNova`) **antes** dos arquivos, e só eles: a rota aceita até 4 campos de texto de até 1 KB (o 5º, ou um campo maior, dá 413 com código próprio; seção 6). Comprima as fotos no aparelho (uns 2.000 px no lado maior bastam): seis fotos de celular sem compressão passam dos 25 MB.

- **202** `{ "id": "cm...", "status": "PROCESSANDO" }`.
- **200** `{ "id": "...", "status": "...", "reaproveitada": true }`: o mesmo arquivo do mesmo pet nas últimas 24 h. Abra a leitura existente. Se estiver `CONFIRMADA`, mostre "Esta carteira já foi salva" e ofereça "Ler de novo" (`forcarNova`).

## 4. `GET /leitura-vacina/:id`

```json
{
  "id": "cm...", "status": "AGUARDANDO_CONFIRMACAO", "petId": "...", "criadoEm": "...", "ativacao": true,
  "motivoFalha": null, "mensagemFalha": null,
  "pet": { "especie": "CACHORRO", "dataNascimento": "2023-01-15" },
  "truncado": false, "totalLidas": 4,
  "avisos": [{ "codigo": "PET_NOME_DIFERENTE", "mensagem": "O nome na carteira é diferente do nome do pet. Confira se é a carteira certa." }],
  "arquivos": [{ "ordem": 0, "mimetype": "image/jpeg", "url": "https://... (15 min)" }],
  "aplicacoes": [
    {
      "indice": 0,
      "pagina": 1,
      "selecionadaPorPadrao": true,
      "vacina": { "comoEscrita": "Vanguard Plus V10", "chaveSugerida": "v10", "confianca": "ALTA", "chavePreSelecionada": "v10", "nomeSugerido": "V10" },
      "dataAplicacao": { "valor": "2025-03-10", "candidatos": ["2025-03-10"], "texto": "10/03/2025", "confianca": "ALTA" },
      "proximaDose": { "valor": "2027-03-10", "candidatos": ["2027-03-10"], "texto": "10/03/2027", "confianca": "ALTA" },
      "lote": { "valor": "123ABC", "confianca": "ALTA" },
      "fabricante": { "valor": "Zoetis", "confianca": "ALTA" },
      "motivosRevisao": [],
      "jaNoHistorico": null,
      "reforco": "FUTURO"
    }
  ],
  "resultado": null
}
```

Campos de cada aplicação:

- **`vacina.chavePreSelecionada`** é uma chave de `VACINAS_POR_ESPECIE` (`constants/vacinaCatalog.ts`): `v8`, `v10`, `v11`, `rabies`, `canineFlu`, `bordetella`, `leishmaniasis`, `giardia`, `felineTriple`, `felineQuad`, `felineQuint`, `felv`, `fiv`, `chlamydia`, `polyoma`, `pbfd`, `newcastle`, `salmonella`, `myxomatosis`, `vhd`, `rhdv2`.
  - Só vem preenchida com confiança ALTA e vacina da espécie do pet.
  - Com `chaveSugerida` e sem pré-seleção (MEDIA, deduzida pela marca), mostre a sugestão como dica ("Parece V10. Confirma?"), sem marcar o chip.
  - Sem nenhuma chave: "Outra", com `comoEscrita` no campo de texto.
- **`dataAplicacao.valor`** é a data pré-selecionada. Com `null` e `candidatos` com 2 ou mais datas, mostre os candidatos como chips ("3 de abril de 2025" / "4 de março de 2025"): a pessoa escolhe. Com `null` e candidatos vazios, abra o seletor de data. Mostre o `texto` ("na carteira: 03/04/25") para a pessoa conferir.
- **`proximaDose`**: as mesmas regras.
- **`reforco`**: `FUTURO` (vira lembrete às 09:00 no Confirmar), `ATRASADO` (já venceu), `SUPERADO` (há dose mais nova da mesma vacina: não mostre nada) ou `null` (sem reforço).
- **`jaNoHistorico`**: `{ vacinaId }` quando a mesma vacina no mesmo dia já está no app (mesmo a da clínica). Vem desmarcado. Se a pessoa marcar, o Confirmar não duplica: sai `JA_EXISTIA`.
- **`motivosRevisao`** (`{ codigo, mensagem }`, mensagem no idioma do pedido):

| codigo | Desmarca o item? | O que a tela faz |
|---|---|---|
| `DATA_ILEGIVEL`, `DATA_INVALIDA` | sim | abre o seletor de data |
| `DATA_AMBIGUA` | sim | chips com os `candidatos` |
| `DATA_NO_FUTURO` | sim | pede para conferir; para salvar assim mesmo, o item vai com `confirmarDataFutura: true` |
| `DATA_FORA_DA_FAIXA` | sim | antes de 1990: pede a data certa |
| `ANTES_DO_NASCIMENTO` | sim | "é deste pet?" |
| `ANTES_DA_IDADE_MINIMA` | não | só aviso |
| `REFORCO_AMBIGUO`, `REFORCO_INVALIDO`, `REFORCO_ANTES_DA_APLICACAO`, `REFORCO_FORA_DA_FAIXA` | não | o reforço vem sem pré-seleção; a pessoa escolhe ou deixa vazio |
| `REFORCO_ATRASADO` | não | o item salva; o reforço não vira lembrete |
| `VACINA_NAO_IDENTIFICADA` | sim | abre a escolha da vacina |
| `ESPECIE_DIFERENTE` | sim | "esta vacina é de outra espécie" |
| `CONFIANCA_BAIXA` | sim | pede conferência |
| `JA_NO_HISTORICO` | sim | "já está no histórico" |

- **`avisos`**: `PET_NOME_DIFERENTE`, `DOCUMENTO_MODELO`, `LISTA_TRUNCADA` (com `truncado: true`, diga "Lemos `totalLidas` vacinas. Envie as outras páginas depois") e `FOTOS_SOBREPOSTAS`.
- **`status: FALHOU`**: mostre `mensagemFalha` e "Tentar outra foto" / "Registrar à mão". `motivoFalha` pode ser:
  - `NAO_E_CARTEIRA`;
  - `PARECE_RECEITA` (ofereça a leitura de receita);
  - `ILEGIVEL`, `SEM_APLICACOES`;
  - `RECUSA_DO_MODELO`, `SAIDA_INVALIDA`;
  - `MOTOR_INDISPONIVEL`, `MOTOR_NAO_CONFIGURADO`;
  - `ARQUIVO_ILEGIVEL_PELO_MOTOR`, `ARQUIVO_GRANDE_DEMAIS`;
  - `ORCAMENTO_ESGOTADO` (a leitura ficou fora por hoje antes de ler; nada foi lido nem cobrado, e não gasta tentativa);
  - `LIMITE_DO_DIA` (as leituras dos pets deste dono chegaram ao teto de gasto de 24 h antes de ler; nada foi lido nem cobrado).
  Falha não gasta a cota do mês. Para quem não paga, a falha que a IA chegou a ler (ou que passou do tempo) gasta uma tentativa do pet (seção 2).

## 5. `POST /leitura-vacina/:id/confirmar`

```json
{
  "aplicacoes": [
    { "indice": 0, "chaveCatalogo": "v10", "dataAplicacao": "2025-03-10", "proximaDose": "2027-03-10", "lote": "123ABC", "fabricante": "Zoetis" },
    { "indice": 2, "nome": "Vacina Exótica", "dataAplicacao": "2025-04-20" },
    { "indice": 3, "chaveCatalogo": "rabies", "dataAplicacao": "2026-12-01", "confirmarDataFutura": true, "criarLembrete": false }
  ]
}
```

- Só os itens marcados, cada `indice` uma vez. Item fora da lista não é gravado.
- **`chaveCatalogo`** (chave do catálogo) ou **`nome`** (texto, até 120 caracteres): sem `nome`, a API grava o nome do catálogo no idioma do pedido, o mesmo que o `VacinaForm` grava. Com os dois, o `nome` precisa ser da mesma vacina. A API nunca troca o nome escolhido.
- **Datas** em `AAAA-MM-DD`. A aplicação é gravada ao meio-dia UTC.
- **`lote`** (até 60 caracteres) e **`fabricante`** (até 80), opcionais. Nome e CRMV de quem aplicou não existem aqui: a foto não grava profissional.
- **`criarLembrete: false`** não cria o lembrete do reforço.
- É tudo ou nada: um item errado devolve 400 com o `indice` e nada é gravado.

Resposta **201** (repetir devolve **200** com `jaConfirmada: true` e o mesmo resultado):

```json
{
  "id": "cm...", "status": "CONFIRMADA",
  "itens": [
    { "indice": 0, "resultado": "CRIADA", "vacinaId": "cm...", "dataAplicacao": "2025-03-10",
      "reforco": { "situacao": "AGENDADO", "data": "2027-03-10", "lembreteSerieId": "cm..." } }
  ],
  "resumo": { "criadas": 1, "jaExistiam": 0, "lembretes": 1, "reforcosAtrasados": 0 }
}
```

- `resultado`:
  - `CRIADA`;
  - `JA_EXISTIA`: a mesma vacina no mesmo dia já estava no pet. O `vacinaId` é a existente, e ela não muda; a da clínica nunca muda.
- `reforco.situacao`:
  - `AGENDADO`: lembrete às 09:00 no fuso do aparelho, do tipo VACINA, ligado à vacina;
  - `ATRASADO`: vencido, sem lembrete;
  - `SUPERADO`: há dose mais nova;
  - `JA_TINHA_LEMBRETE`: já há lembrete pendente da mesma vacina;
  - `DA_CLINICA`: a vacina existente é da clínica;
  - `TETO`: mais de 10 lembretes num Confirmar;
  - `DESLIGADO`: o item veio com `criarLembrete: false`;
  - `SEM_REFORCO`.
- **"Criar lembrete para hoje"** (reforço `ATRASADO`) usa a rota que já existe:

```json
POST /lembrete
{ "petId": "...", "tipo": "VACINA", "titulo": "Reforço de V10", "dataHora": "<hoje, daqui a 1 h, no fuso do aparelho, em ISO>",
  "origem": { "tipoEntidade": "VACINA", "entidadeId": "<vacinaId do item>" } }
```

- Depois do Confirmar, recarregue `GET /vacina?petId=` e os lembretes. As vacinas novas vêm com `origem: "LEITURA_VACINA"`: acrescente o valor ao tipo `OrigemDoRegistro` (`src/features/clinica/registro-da-clinica.tsx`). Elas são editáveis e removíveis como as do responsável (só `PARCEIRO` é somente leitura).

## 6. Erros (decida a tela por `codigo`, nunca pelo texto)

| HTTP | codigo | Quando | Tela |
|---|---|---|---|
| 503 | `LEITURA_VACINA_INDISPONIVEL` | `motivo`: `FLAG_DESLIGADA` (leitura desligada), `ORCAMENTO` (orçamento do dia de quem paga) ou `ORCAMENTO_NAO_PAGANTE` (acabou o orçamento do dia de quem não paga; vem com `oferta`). `ORCAMENTO_ATIVACAO` saiu em 24/11 | "Registrar à mão" (o `POST /vacina` segue funcionando); com `ORCAMENTO_NAO_PAGANTE`, também a oferta |
| 429 | `LEITURA_VACINA_TENTATIVAS_ESGOTADAS` | quem não paga: as leituras do pet falharam o tanto permitido em 24 h (`tenteDeNovoEmSegundos`, `oferta`). Substitui o `LEITURA_VACINA_ATIVACAO_ESGOTADA` | "Tente mais tarde com uma foto nítida, ou registre à mão" e a oferta |
| 415 | `LEITURA_VACINA_FORMATO_NAO_SUPORTADO` | `reason`: `HEIC`, `TIPO`, `MISTURA_PDF_IMAGEM`, `CONTEUDO_NAO_CONFERE` | converter HEIC; outra foto |
| 413 | `LEITURA_VACINA_ARQUIVO_GRANDE` | `limiteBytes` e `escopo`: `ARQUIVO` (imagem acima de 5 MB ou PDF acima de 10 MB) ou `SOMA` (as fotos juntas acima de 25 MB) | reduzir as fotos ou mandar menos páginas |
| 413 | `MULTIPART_ARQUIVO_GRANDE_DEMAIS` | um arquivo acima de 10 MB (o leitor do envio corta antes de chegar à carteira) | reduzir a foto |
| 413 | `MULTIPART_ITENS_DEMAIS` | `excedido`: `ARQUIVOS` (8 arquivos ou mais), `CAMPOS` (5 campos de texto ou mais, antes ou depois das fotos) ou `PARTES` | nunca mande mais de 6 fotos, nem outros campos |
| 413 | `MULTIPART_CAMPO_GRANDE_DEMAIS` | um campo de texto acima de 1 KB (antes chegava cortado) | |
| 400 | `CORPO_MULTIPART_INVALIDO` | o corpo não se lê como multipart (sem boundary, parte quebrada, cortado no meio) | enviar de novo |
| 401 | (o do login) | sem token de acesso válido: o envio é recusado ANTES de ler as fotos | renovar o token e reenviar |
| 400 | `LEITURA_VACINA_QUANTIDADE_ARQUIVOS` | 0 ou 7 arquivos, ou PDF com foto (`limite: 6`) | |
| 429 | `LEITURA_VACINA_TAXA_EXCEDIDA` | mais de 30 envios, Confirmar ou Descartar na hora (`tenteDeNovoEmSegundos`) | esperar |
| 429 | `LEITURA_VACINA_LIMITE_DIARIO` | 10 leituras em 24 h (3 para conta nova), com `limite`; ou, com `motivo: GASTO_DO_DONO` (sem `limite`), as leituras dos pets deste dono chegaram ao teto de gasto de 24 h | "amanhã ou à mão" |
| 429 | `LEITURA_VACINA_LIMITE_MENSAL` | cota do mês do dono (`limite`, `usadas`, `renovaEm`, `oferta`) | oferta |
| 403 | `LEITURA_VACINA_PLANO` | plano sem leitura e grátis do pet já usada (`oferta`) | oferta |
| 403 | `SOMENTE_LEITURA` | família só com leitura | esconder o botão |
| 403 | `OWNERSHIP_FORBIDDEN` | pet ou leitura de outra pessoa, ou inexistente | |
| 403 | `PET_INATIVO`, `SELECAO_PETS_PENDENTE` | já existentes | |
| 409 | `LEITURA_VACINA_STATUS_INVALIDO` | a leitura foi descartada, expirou (30 dias) ou falhou (`status`) | "Envie a carteira de novo" |
| 400 | `LEITURA_VACINA_DATA_NO_FUTURO` | item no futuro sem `confirmarDataFutura` (`indice`, `hoje`) | voltar ao item |
| 400 | `LEITURA_VACINA_ITEM_INVALIDO` | `indice` e `motivo`: `INDICE_INVALIDO`, `NOME_AUSENTE`, `NOME_E_CHAVE_DIFERENTES`, `DATA_FORA_DA_FAIXA`, `REFORCO_ANTES_DA_APLICACAO`, `REFORCO_FORA_DA_FAIXA` | voltar ao item |

Os erros dos arquivos (415, o 413 com `codigo` e o 400) trazem `codigo`, além do `reason`. Até 24/11 só traziam `reason`.

Mande sempre `Accept-Language` e `X-Timezone`. O "hoje" (aplicação no futuro, reforço vencido) e a hora do lembrete saem do fuso.

## 7. Textos sugeridos (pt-BR; os 6 idiomas no i18n do app)

- Botão: "Fotografar carteira de vacina". Selo: "Grátis para este pet".
- Lendo: "Lendo a carteira... isso leva alguns segundos."
- Revisão, título: "Confira as vacinas". Subtítulo: "Marque o que está certo. Você pode corrigir qualquer dado."
- Botão: "Salvar N vacinas".
- Resultado: "Pronto! N vacinas no histórico." e "Reforço atrasado: V10 venceu em 10/03/2026. Criar lembrete para hoje?"

Sem travessão e sem "tutor" em pt.

## 8. Roteiro de teste (dev)

Conta `qa-premium@petjourney.test` (senha `Teste@123`), pet Luna (nascida em 16/06/2026). Use uma carteira de mentira, com datas depois do nascimento.

1. Abra Vacinas da Luna e toque em "Fotografar carteira".
   **Esperado:** o botão aparece, com o selo "Grátis para este pet" na primeira vez.
2. Fotografe uma carteira escrita à mão: V10 15/08/2026 (próxima 14/09/2026), V10 14/09/2026 (próxima 14/09/2027) e Antirrábica 24/09/2026 (próxima 24/09/2027).
   **Esperado:** em até uns 15 s, 3 itens marcados. V10 e Antirrábica vêm com o chip escolhido. A primeira V10 não mostra lembrete, e as outras duas mostram o reforço de 2027.
3. Toque em "Salvar".
   **Esperado:** "3 vacinas, 2 lembretes". Em Vacinas, as 3 aparecem. Em Lembretes, "Reforço de V10" em 14/09/2027 às 09:00.
4. Fotografe a mesma carteira de novo e escolha "Ler de novo".
   **Esperado:** os 3 itens chegam desmarcados com "já está no histórico". Salvando, nada se repete.
5. Escreva uma data "03/04/25" sozinha numa linha.
   **Esperado:** se a leitura ficar em dúvida, aparecem os dois chips (3 de abril / 4 de março).
6. Escreva uma aplicação em 2027.
   **Esperado:** o item vem desmarcado com "A data de aplicação está no futuro".
7. Fotografe um cupom de mercado.
   **Esperado:** "Não parece uma carteira de vacina." O contador do mês não anda.
8. Conta `qa-basico@petjourney.test` (Thor). A primeira carteira passa como grátis.
   **Esperado:** depois disso, a segunda dá a oferta dos planos.
9. Envie 6 fotos de uma vez (por exemplo, 3 páginas fotografadas duas vezes).
   **Esperado:** a leitura sai normal, sem erro de tamanho; as repetidas aparecem uma vez só.
10. Em `api-DEV` não há limite de uso: o "tente mais tarde" (`TENTATIVAS_ESGOTADAS`) e o orçamento do dia (`ORCAMENTO_NAO_PAGANTE`) não aparecem no dev. Eles valem em produção. No dev, simule pela resposta (seção 6).

## 9. Não é bug

- A primeira V10 de uma série sem lembrete: o reforço dela é a dose seguinte, que já está na carteira (`SUPERADO`).
- Reforço vencido não vira lembrete sozinho: o app oferece "Criar lembrete para hoje".
- A vacina da clínica no mesmo dia não duplica e não muda.
- O nome do animal escrito na carteira não é salvo em lugar nenhum: só serve para o aviso de nome diferente.
- Em dev não há limite do mês nem do dia (`limiteMensal: null`). Para ver a oferta, use a conta Básico com a leitura grátis do pet já usada.
- A foto some do servidor quando você salva ou descarta. Sem decisão, ela fica até 30 dias.
- Quem não paga e mandou uma foto que não é carteira recebe "tente mais tarde" quando gasta as tentativas do pet (Básico: na próxima; trial: depois de 2 falhas). Isso é proteção de custo: a tentativa foi gasta.
- Num dia de abuso, quem não paga pode receber "indisponível agora" (`ORCAMENTO_NAO_PAGANTE`) enquanto Pro e Premium seguem lendo. É de propósito: o orçamento de quem não paga é separado e nunca tira o de quem paga.
- "Limite de hoje" (`GASTO_DO_DONO`, `GASTO_DO_DIA`, `LIMITE_DO_DIA`) para quem mandou muitas carteiras grandes no mesmo dia: o teto é de gasto por dono em 24 h e conta as leituras do convidado da família nos pets do dono. Um uso normal (umas 10 carteiras por dia) não chega lá.
- Família que herda o Pro do líder conta como quem não paga (o pagamento é da conta do líder): o orçamento e as tentativas são os de quem não paga, e a cota do mês continua sendo a do Pro.
