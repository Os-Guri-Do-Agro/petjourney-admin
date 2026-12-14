# Importação do histórico clínico (portal do parceiro)

Spec: `docs/specs/2026/q4/q4-3/importacao-historico-clinico.md`. Front: `petjourney-admin` (portal do parceiro).

## O que a tela faz

A clínica que veio de outro sistema (SimplesVet, Vetus ou planilha) já trouxe os clientes e os animais pelo migrador. Agora ela traz o **histórico** desses animais:

- vacinas aplicadas;
- consultas e anotações;
- pesos;
- alergias;
- anexos (exames e documentos), num zip.

O fluxo tem cinco passos, como o migrador do cadastro:

1. **Escolher os arquivos.** Uma planilha por tipo (vacinas, consultas, pesos, alergias) e, se houver anexos, o zip com uma planilha-manifesto que diz de qual animal é cada arquivo. A tela também pede quem responde pela transcrição (um veterinário da clínica), a ordem das datas e a unidade do peso.
2. **Ligar as colunas.** O portal lê as planilhas no navegador (como no migrador) e o usuário liga cada coluna ao campo certo. O animal é achado pelo **código do sistema anterior** (o mesmo que o migrador do cadastro gravou). Sem código, pelo microchip, ou pelo nome do animal junto com o nome do responsável.
3. **Vacinas sem correspondência.** Os nomes de vacina que o sistema não reconheceu sozinho aparecem numa lista. Para cada um, o usuário escolhe a vacina do catálogo ou "deixar de fora".
4. **Prévia.** Por tipo: quantos entram, quantos já existem (não duplicam) e quantos não entram, com o motivo. Também mostra os anexos esperados e os recebidos.
5. **Importar e acompanhar.** A gravação roda em segundo plano, em lotes. A tela mostra o progresso e pode pausar. Depois, o relatório por linha e o botão **Desfazer**.

O que fica claro para a clínica:

- nada é sobrescrito: vacina do mesmo dia, alergia já cadastrada e o mesmo arquivo não entram de novo;
- reimportar o mesmo arquivo não duplica nada;
- consulta antiga entra **somente leitura**, marcada como importada, com a data e o nome do profissional como estavam no sistema anterior. Não vira atendimento assinado;
- o peso antigo entra no histórico, mas **não vira o peso atual** do animal (o peso atual alimenta a dose);
- animal com óbito recebe só o histórico até o dia do óbito;
- animal cujo responsável pediu a exclusão de dados não recebe nada.

Quem pode importar: DONO e GESTOR (`importacao.executar`), com o módulo Clínica ativo. **Para confirmar**, quem confirma precisa também da permissão clínica de cada tipo que entra (revisão de 01/12, a mesma da tela manual equivalente):

| Tipo que entra | Permissão no confirmar |
|---|---|
| Vacina | `vacina.aplicar` |
| Consulta, anexo | `prontuario.escrever` |
| Peso, alergia | `paciente.escrever` |

O DONO tem todas. O GESTOR prepara a importação inteira (linhas, de-para, pacotes, prévia), mas o confirmar com vacina, consulta ou anexo volta 403 `SEM_PERMISSAO` com `permissao` e `tipo`: mostre "Peça a quem tem acesso ao prontuário (o dono ou um veterinário com essa permissão) para confirmar" e deixe o botão para quem pode. **O desfazer segue a mesma regra** (re-auditoria de 01/12): o GESTOR não desfaz a importação que gravou vacina, consulta ou anexo (403 `SEM_PERMISSAO` com `permissao` e `tipo`); a de peso e alergia, sim. Esconda o **Desfazer** de quem não tem a permissão dos tipos que a importação gravou. Quem lê o histórico importado no prontuário: quem tem `prontuario.ler`.

## Para quem implementa

Todas as rotas aceitam `?parceiroId=` (obrigatório quando o usuário tem mais de uma clínica). Datas e horas saem com o offset da clínica. Erros saem com `codigo` (e o extra indicado) e `message` no idioma do pedido.

### Prefixo `/parceiro/portal/importacoes-historico`

| Método e rota | Corpo ou query | Resposta |
|---|---|---|
| `POST /` (com `Idempotency-Key`) | `{ arquivoNome, hashArquivo (sha256 hex), origemDetectada? (SIMPLESVET, VETUS, PLANILHA), totalLinhas (até 60.000, todas as planilhas somadas), profissionalId, ordemDasDatas? (DMY ou MDY), unidadeDoPeso? (KG ou G) }` | 201 `{ id, status, jaImportadoEm }` |
| `GET /` | `limite?` (até 20), `cursor?` | `{ itens: Importacao[], proximoCursor }` |
| `GET /:id` | | `Importacao` (status e progresso) |
| `POST /:id/linhas` (com `Idempotency-Key`) | `{ linhas: [{ tipo, numeroLinha, campos }] }`, até 500 por chamada e 1 MB por corpo (consulta longa: mande menos linhas) | `{ status, recebidas, totalLinhas, duvidasAbertas, linhas: [{ tipo, numeroLinha, destino, motivos, repetida }] }` |
| `GET /:id/vacinas` | `limite?` (até 50), `cursor?` | `{ itens: [{ nome, linhas, situacao, vacinaId, sugestoes: [{ vacinaId, nome }] }], proximoCursor, pendentes, total }` |
| `POST /:id/vacinas` | `{ respostas: [{ nome, vacinaId }] }`; `vacinaId: null` deixa de fora | `{ status, duvidasAbertas }` |
| `POST /:id/pacotes` | multipart, campo `file`: um `.zip` de até 50 MB | `{ recebidos, jaRecebidos, semLinha, recusados, restantes, arquivos: [{ arquivo, situacao }], anexosRecebidos, anexosEsperados }`; 503 `HISTORICO_PACOTES_OCUPADO` com `Retry-After` quando outros pacotes estão sendo abertos (mande um pacote por vez e reenvie depois do tempo indicado) |
| `GET /:id/resumo` | | a prévia (abaixo) |
| `GET /:id/linhas` | `tipo?`, `destino?`, `motivo?`, `desfecho?`, `limite?` (até 100), `cursor?` | `{ itens: [{ tipo, numeroLinha, destino, motivos, pacienteId, dia, registroId, gravadaEm, desfecho, codigoAnimal, resumo }], proximoCursor }` |
| `POST /:id/confirmar` | | `Importacao` (PROCESSANDO); 403 `SEM_PERMISSAO` (`permissao`, `tipo`) sem a permissão clínica de um tipo que entra |
| `POST /:id/pausar`, `/continuar`, `/descartar`, `/desfazer` | | `Importacao` |

**`tipo` da linha:** `VACINA`, `CONSULTA`, `PESO`, `ALERGIA`, `ANEXO` (o manifesto). `numeroLinha` é a linha na planilha daquele tipo.

**`campos`** (o texto da célula como está; a API relê tudo):

| Campo | Para | Observação |
|---|---|---|
| `codigoAnimal` | todos | O código do sistema anterior. É a chave preferida |
| `microchip` | todos | Segunda chave |
| `animal`, `responsavel` | todos | Só servem juntos, quando não há código nem microchip |
| `data` | todos (opcional na alergia) | DD/MM/AAAA, MM/DD/AAAA, ISO (com ou sem fuso), serial do Excel; pode ter hora |
| `hora` | todos | Quando a hora vem em coluna própria |
| `profissional` | todos | Quem aplicou ou atendeu, como texto |
| `vacina`, `lote`, `observacao` | VACINA | O lote e a observação vão para a observação interna |
| `titulo`, `texto` | CONSULTA | O texto corta em 8.000 caracteres (motivo `TEXTO_CORTADO`) |
| `peso` | PESO | "4,5", "4.5 kg", "4500 g"; sem sufixo, vale a `unidadeDoPeso` |
| `alergia`, `gravidade` | ALERGIA | Gravidade leve, moderada ou grave (sem dizer: grave) |
| `arquivo`, `tipoDoAnexo`, `descricao` | ANEXO | `arquivo` é o caminho dentro do zip, como no manifesto |

**Status** (`StatusImportacao`): `RECEBENDO_LINHAS` → (`COM_DUVIDAS` ou `PRONTA`) → `PROCESSANDO` → `CONCLUIDA`; também `PAUSADA`, `FALHOU` (com `ultimoErro`), `DESFAZENDO`, `DESFEITA` e `CANCELADA`.

**`Importacao`:** `{ id, arquivoNome, origemDetectada, profissionalId, status, totalLinhas, recebidas, aGravar, processadas, criados, duplicados, foraCount, anexosRecebidos, bytesDeAnexos, ultimoErro, criadaEm, confirmadaEm, concluidaEm, desfeitaEm, canceladaEm, dadosApagadosEm, desfazer: { fase, removidos, ficaram } | null }`. A barra de progresso é `processadas / aGravar`.

**Destino da linha:** `ENTRA`, `DUPLICADO`, `FORA`, `DUVIDA`.

**Motivos** (a frase é do portal, nos 6 idiomas):

- Não entra: `PACIENTE_NAO_IDENTIFICADO`, `PACIENTE_NAO_ENCONTRADO`, `PACIENTE_AMBIGUO`, `PACIENTE_NAO_CONFERE` (o código acha um animal, mas o nome do animal ou do responsável da linha não bate, por palavra inteira: "Mel" não confere com "Carmelita"), `CODIGO_DE_OUTRA_ORIGEM` (novo: o código só acha animal cadastrado a partir de outro sistema, por exemplo o cadastro veio do Vetus e o histórico do SimplesVet, e a linha não tem microchip nem o par animal e responsável; frase sugerida: "O código é de outro sistema. Inclua o microchip ou o nome do animal e do responsável"), `PACIENTE_ANONIMIZADO`, `DEPOIS_DO_OBITO`, `DATA_AUSENTE`, `DATA_INVALIDA`, `DATA_FUTURA`, `DATA_ANTES_DO_NASCIMENTO`, `VACINA_SEM_NOME`, `VACINA_DEIXADA_DE_FORA`, `VACINA_FORA_DA_ESPECIE`, `DEPOIS_DA_DOSE_DA_CLINICA` (novo: a dose da planilha é posterior à última dose que a própria clínica registrou dessa vacina no animal; ela tomaria o lugar da dose que cobra o reforço. Costuma ser data com dia e mês trocados; frase sugerida: "Depois da última dose registrada na clínica. Confira a data"), `CONSULTA_SEM_TEXTO`, `PESO_INVALIDO`, `SEM_ALERGIA` ("nega", "não"), `ALERTAS_NO_LIMITE`, `ANEXO_SEM_ARQUIVO`, `ANEXO_NAO_RECEBIDO`, `ANEXO_TIPO_PROIBIDO`, `ANEXO_GRANDE_DEMAIS`, `ANEXO_ZIP_SUSPEITO`, `ANEXO_CORROMPIDO`, `LINHA_EM_BRANCO`.
- Duplicado: `JA_IMPORTADA`, `REPETIDA_NO_ARQUIVO`, `JA_EXISTE_NA_CLINICA`.
- Entrou com ajuste: `DATA_AMERICANA`, `DATA_ANO_CURTO`, `DATA_DA_PLANILHA`, `DATA_SEM_DIA`, `HORA_IGNORADA`, `PESO_EM_GRAMAS`, `TEXTO_CORTADO`, `NOME_CORTADO`, `VACINA_RECONHECIDA`.
- Dúvida: `VACINA_SEM_CATALOGO`.

**Situação da vacina no de-para:** `PENDENTE` (escolher), `RECONHECIDA` (o sistema achou sozinho; dá para trocar), `MAPEADA` (escolhida), `FORA`.

**Prévia (`GET /:id/resumo`):** `{ status, porTipo: [{ tipo, linhas, entram, duplicados, naoEntram, emDuvida }], emBranco, duvidasAbertas, foraPorMotivo, duplicadosPorMotivo, ajustesPorMotivo (cada um [{ motivo, linhas }]), anexosEsperados, anexosRecebidos, bytesDeAnexos, pacientes }`.

**Anexos.** O zip vai em pacotes de até 50 MB. Se o export da clínica for maior, o portal divide em zips menores no navegador. O servidor só abre os arquivos que o manifesto cita. Limites:

- por pacote: 1.000 arquivos e 100 MB descompactados;
- por arquivo: 50 MB, com razão de compressão até 100:1;
- por importação: 10.000 anexos, 2 GB e 200 pacotes.

Quando o pacote passa de 100 MB descompactados, a resposta traz `restantes > 0` (situação `PACOTE_CHEIO`): **reenvie o mesmo pacote**, porque o que já chegou não é aberto de novo. Situação de cada arquivo: `RECEBIDO`, `JA_RECEBIDO`, `SEM_LINHA`, `ANEXO_TIPO_PROIBIDO`, `ANEXO_GRANDE_DEMAIS`, `ANEXO_ZIP_SUSPEITO`, `ANEXO_CORROMPIDO`, `PACOTE_CHEIO`. O mesmo arquivo duas vezes no zip (o nome só com a caixa diferente, `Exame.pdf` e `exame.pdf`) entra uma vez; a segunda vem `JA_RECEBIDO`. Pacotes só depois de mandar todas as linhas (status `COM_DUVIDAS` ou `PRONTA`).

O que é recusado (`ANEXO_TIPO_PROIBIDO`), com qualquer nome: executável, script, HTML e SVG; arquivo compactado dentro do zip (zip, 7z, rar, gz, tar e afins), imagem de disco (iso, img, dmg), atalho (lnk, url), documento do Office com macro (docm, xlsm, pptm e afins, e também o docx com macro dentro) e BMP. Documento do Office e do ODF sem macro (docx, xlsx, pptx, odt, ods, odp) entra, desde que seja mesmo do formato: um zip qualquer renomeado para `.docx` é recusado. Imagem (e TIFF) acima do orçamento de memória (por exemplo, 49 MP com 16 bits por canal) vem `ANEXO_GRANDE_DEMAIS`. TIFF (radiografia exportada) entra regravado como PNG, sem perda e sem metadados: o anexo baixa como `.png`. O nome para baixar usa sempre a extensão do tipo guardado (um "receita.pdf" que era uma foto baixa como "receita.png").

**Desfecho do desfazer** (`GET /:id/linhas?desfecho=`): `DESFEITA`, `NADA_A_DESFAZER`, `FICOU_EDITADO` (a equipe anulou, editou ou ligou lembrete, ou o registro foi levado para outro cadastro por uma mescla no meio do desfazer), `FICOU_REGISTRO_POSTERIOR` (houve dose posterior da mesma vacina). Se a importação tinha parado o lembrete de reforço de uma dose (a importada passou a ser a última), o desfazer religa esse lembrete com o próximo envio que ele tinha.

**Vacinas de nomes demais.** Uma importação aceita até 2.000 nomes de vacina diferentes. Acima disso, o envio das linhas volta 409 `HISTORICO_VACINAS_DEMAIS` (`limite`): quase sempre a coluna ligada como "vacina" é outra (o lote, a observação). A tela pede para conferir a ligação das colunas, descartar e começar de novo.

### Leitura no prontuário

| Método e rota | Resposta |
|---|---|
| `GET /parceiro/portal/pacientes/:id/historico-importado?tipo=&limite=&cursor=` | `{ itens: RegistroImportado[], proximoCursor }`, do mais recente |
| `GET /parceiro/portal/historico-importado/:id` | `RegistroImportado` com `texto` (consulta) e `url` (anexo, assinada, 15 minutos, para baixar) |

`RegistroImportado`: `{ id, pacienteId, tipo (CONSULTA, PESO, ANEXO), ocorridoEm, dataOriginal, profissionalNome, titulo, categoria (anexo: EXAME, DOCUMENTO, IMAGEM, OUTRO), pesoKg, anexo: { nome, mimetype, tamanho } | null, origem (SIMPLESVET, VETUS, PLANILHA), importadoEm, somenteLeitura: true }`. Mostre com um selo "Importado de <origem>" e sem botão de editar.

**`texto` e `titulo` são texto puro.** Sistemas antigos exportam HTML (`<b>`, `<br>`, `&nbsp;`) e a API guarda como veio, sem interpretar. Renderize sempre como texto (sem `innerHTML`/`v-html`), preservando as quebras de linha. Nada de markdown nem de link clicável automático.

Se o detalhe do anexo não conseguir gerar a URL assinada, volta 503 `HISTORICO_ARQUIVO_INDISPONIVEL`: mostre "Não conseguimos abrir este arquivo agora. Tente de novo em alguns instantes" e mantenha o resto do registro na tela.

A **linha do tempo** (`GET .../pacientes/:id/linha-do-tempo`) ganhou o tipo `IMPORTADO`:

- `titulo` é `CONSULTA`, `PESO` ou `ANEXO` (traduza);
- `situacao` é sempre `IMPORTADO`;
- `detalhe` traz o título antigo ou o peso ("12.50 kg");
- o toque abre `GET /parceiro/portal/historico-importado/:id`.

As vacinas importadas aparecem na carteira e na linha do tempo como dose **de outro lugar** (`origem: EXTERNA`), com `externaLocal` igual ao sistema de origem (SimplesVet, Vetus ou Planilha). Elas não geram push nem e-mail ao responsável, e não disparam aviso de reforço (o reforço automático é só da dose aplicada na clínica).

**No app do responsável** (correção de 01/12; a versão anterior deste guia dizia que não iam ao app, e isso estava errado): com o pet vinculado, a dose importada aparece na lista de vacinas da clínica e no plano **só se foi aplicada a partir do dia em que o vínculo atual foi ativado**. A dose importada de antes disso, do tempo de um dono anterior, não aparece, mesmo tendo sido gravada agora. O mesmo corte vale na cópia do prontuário pedida pelo app. Nenhuma mudança de tela no app: a regra é do servidor.

**Cópia legal do prontuário (E4-06c):** o `RegistroImportado` (consulta, peso e anexo importados) **não entra** na cópia; as vacinas importadas entram pela regra acima. A cópia é o prontuário assinado da clínica; o histórico importado é transcrição de outro sistema, somente leitura, sem assinatura (decisão da spec, D21).

### Para quem sobe a API (operação)

Antes do deploy em produção, rode a consulta só de leitura da seção *Antes do deploy em produção (B4)* da spec: ela diz quantos pacientes a migration `20261201200100` preenche com a tabela travada. Até 20.000, o `migrate deploy` normal (menos de 1 s de trava); acima, o caminho em lotes descrito na spec.

**Upload de imagem (todo o portal e o app):** ver [upload-de-imagem.md](upload-de-imagem.md). A foto de celular de 48 a 200 MP em JPEG sobe (a API reduz no carregamento); a imagem que não cabe na memória volta `422 IMAGEM_GRANDE_DEMAIS` (com `codigo`, `formato` e a mensagem pronta: "Use uma foto com resolução menor ou em JPEG"). No pacote do histórico, o arquivo assim fica `ANEXO_GRANDE_DEMAIS`.

### Erros novos

| Código | HTTP | Extra | Quando |
|---|---|---|---|
| `HISTORICO_ABERTAS_NO_LIMITE` | 409 | `limite` | Já há 2 importações de histórico abertas |
| `HISTORICO_STATUS_INVALIDO` | 409 | `status` | A ação não vale no status atual |
| `HISTORICO_LINHAS_EXCEDIDAS` | 409 | `limite`, `recebidas` | Mais linhas que o total declarado |
| `HISTORICO_LOTES_EXCEDIDOS` | 409 | `limite` | Chamadas de linhas demais (400) |
| `HISTORICO_STAGING_CHEIO` | 409 | `limiteBytes` | A importação passou de 128 MB de dados |
| `HISTORICO_LINHA_REPETIDA` | 400 | `tipo`, `numeroLinha` | A mesma linha duas vezes na chamada |
| `HISTORICO_COM_DUVIDAS` | 409 | `duvidasAbertas` | Confirmar com vacina sem de-para |
| `HISTORICO_OCUPADA` | 409 | | Desfazer com o job no ar |
| `HISTORICO_TAXA_EXCEDIDA` | 429 | `limite`, `tenteDeNovoEmSegundos` | Pedidos demais na hora |
| `HISTORICO_VACINA_INVALIDA` | 400 | `nome`, `reason` (`NOME_DESCONHECIDO`, `VACINA_INATIVA`, `SEM_ESCOLHA`) | De-para inválido |
| `HISTORICO_PACOTE_INVALIDO` | 400 | `motivo` (`NAO_E_ZIP`, `SEM_ARQUIVO`, `ARQUIVOS_DEMAIS`, `ENTRADAS_DEMAIS`, `ZIP64`, `MULTIDISCO`, `ESTRUTURA`) | O zip não serve |
| `HISTORICO_ANEXOS_NO_LIMITE` | 409 | `reason` (`QUANTIDADE`, `BYTES`, `PACOTES`), `limite` | Teto de anexos da importação |
| `HISTORICO_ARMAZEM_INDISPONIVEL` | 503 | | O armazenamento falhou; reenvie o pacote |
| `HISTORICO_LIMITE_POR_PAGINA` | 400 | `maximo` | `limite` acima do teto |
| `HISTORICO_VACINAS_DEMAIS` | 409 | `limite` (2.000) | Nomes de vacina diferentes demais: a coluna da vacina parece errada |
| `HISTORICO_PACOTES_OCUPADO` | 503 | `motivo` (`FILA_CHEIA`, `ESPERA_ESGOTADA`), `tenteDeNovoEmSegundos` (+ `Retry-After`) | Outros pacotes sendo abertos; nada mudou, reenvie |
| `HISTORICO_ARQUIVO_INDISPONIVEL` | 503 | | A URL do arquivo do registro importado não saiu; tente de novo |

Também podem vir: `PROFISSIONAL_INDISPONIVEL` (409, profissional inativo), `CURSOR_INVALIDO` (400), `SEM_PERMISSAO` (403, com `permissao`; no confirmar também com `tipo`) e o 403 de recurso de outra clínica (igual ao inexistente).

Nenhum tipo de notificação novo: a importação não manda push nem e-mail. A importação pausada ou com falha entra no contador `importacoesPausadas` que já existe.
