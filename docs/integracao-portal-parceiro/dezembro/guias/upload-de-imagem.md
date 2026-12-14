# Upload de imagem: foto grande e a recusa clara (app e portal)

Decisão do Nicolas (via gerente) de 01/12. Vale para **todo** upload de imagem: foto do pet, foto do diário, documento, laudo, anexo da consulta, foto do paciente, ajuda, artigo, ONG, suporte, pré-consulta, hotel, internação, identidade e importação do histórico.

## O que mudou na API

- **Foto de celular em alta resolução passa sempre.** JPEG de 48, 108 ou 200 MP (iPhone Pro em 48 MP, Samsung em 108 e 200 MP) é aceito: a API reduz no carregamento para 4096 px no lado maior (a foto de 12 MP, 4032 px, passa como está), aplica a orientação e tira os metadados (GPS, aparelho). Antes, acima de 50 MP era recusada.
- **O que não cabe na memória volta com um código só:** `422 IMAGEM_GRANDE_DEMAIS`, com `codigo: "IMAGEM_GRANDE_DEMAIS"` e `formato` (o que o servidor leu dos bytes: `png`, `webp`, `jpeg` e afins, ou `null`). Acontece com PNG, WebP e GIF grandes demais (por exemplo, 49 MP com 16 bits por canal), JPEG acima de 250 MP e JPEG **progressivo** acima de cerca de 76 MP (o progressivo é raro em foto de celular). O código antigo `UPLOAD_IMAGEM_GRANDE_DEMAIS` (400) deixou de existir.
- **Mensagem** (vem pronta no `message`, no idioma do pedido): pt-BR "Esta imagem é grande demais para enviar. Use uma foto com resolução menor ou em JPEG."; en-GB "This image is too large to upload. Please use a lower-resolution photo or a JPEG." (6 idiomas).
- As telas que antes recebiam o 400 da própria tela com `reason: PIXELS` (foto da estadia e documento do comprovante no hotel, foto do boletim da internação, arquivo da identidade) agora recebem este 422. A pré-consulta, que dizia `ILEGIVEL`, também. O suporte, que dizia "armazenamento indisponível" (503), também.

## O que a tela faz

| Onde | Código | O que mostrar |
|---|---|---|
| **App** (toda tela que envia foto) | `422 IMAGEM_GRANDE_DEMAIS` | O `message` da resposta num aviso, com o botão de escolher outra foto. Não tente de novo sozinho. Se a câmera estiver num modo de alta resolução em PNG ou HEIF convertido, a dica é "Use uma foto com resolução menor ou em JPEG". |
| **Portal** (toda tela que envia imagem) | `422 IMAGEM_GRANDE_DEMAIS` | O `message` ao lado do campo do arquivo, sem limpar o resto do formulário; o envio dos outros arquivos segue. |
| **Portal, importação do histórico** | situação `ANEXO_GRANDE_DEMAIS` no arquivo do pacote | Como já era: a linha do arquivo diz que ele é grande demais. |

Na **identidade**, o 422 traz também `campo` (`documento`, `documentoVerso` ou `selfie`): ponha a mensagem no arquivo certo, como já é feito com `IDENTIDADE_ARQUIVO_INVALIDO`.

Trate pelo `codigo`, nunca pelo texto. Se o front já tratava `reason: PIXELS` nas telas acima, troque para `codigo === 'IMAGEM_GRANDE_DEMAIS'`.

## Teto de 30 MB nas rotas que reduzem a foto (decisão de 01/12)

A foto de celular de 200 MP em JPEG tem de 25 a 30 MB. Nas rotas em que a API **reduz** a imagem antes de gravar, o arquivo recebido agora vai até **30 MB**. O que a API guarda como chegou (PDF, HEIC e, fora das rotas que sempre reduzem, PNG e WebP) continua com o teto de antes.

| Rota | JPEG | PNG e WebP | PDF ou HEIC |
|---|---|---|---|
| Foto da estadia e foto do diário do hotel; foto do boletim da internação (sempre reduzidas a 1.600 px) | 30 MB | 30 MB | não aceita |
| Documento do comprovante do hotel; documento e selfie da identidade (foto reduzida a 1.600 px) | 30 MB | 30 MB | PDF 8 MB |
| Foto da pré-consulta | 30 MB | 8 MB | não aceita |
| Foto do diário do pet (app) | 30 MB | 8 MB | HEIC 8 MB |
| Foto do paciente (portal) | 30 MB | 8 MB | HEIC 8 MB |
| Foto do animal da ONG | 30 MB | 10 MB | não aceita |
| Anexo do chamado de suporte | 30 MB | 10 MB | PDF 10 MB |
| Laudo anexado ao atendimento | 30 MB | 20 MB | PDF 20 MB (40 MB por envio, como antes) |
| Imagens do artigo da clínica (banner, galeria, foto do autor) | 30 MB | 5 MB | não aceita |
| Imagem da central de ajuda (CMS) | 30 MB | 5 MB | não aceita |

Não mudaram: as rotas que já aceitavam 50 MB (foto do pet, documentos, anexo da consulta, compartilhamento do portal, artigo do CMS); a **leitura de receita e de carteira de vacina** (5 MB por imagem: é o teto da entrada do modelo, e o portal já reduz a foto antes de enviar); o **canal público do prestador** (20 MB: rota sem login, com a fatia de 96 MB do orçamento das rotas públicas); e a rota legada `files-generics` (sem front).

Medido no dev (API local, 01/12): a foto de 200 MP com 28,3 MB subiu pela foto do paciente em 8,8 s; a memória da API foi de 273 MB para 470 MB no pico (+197 MB) e voltou. O orçamento da leitura multipart não mudou (256 MB por cópia da API, 2 envios ao mesmo tempo por pessoa): no pior caso, 8 envios de 30 MB em leitura e uma imagem decodificando por vez.

**O teto do lado do front também precisa subir**, senão a tela recusa antes de mandar. Ver os itens de card abaixo.

## Busca nos fronts (01/12, `origin/develop`)

- **`UPLOAD_IMAGEM_GRANDE_DEMAIS` (o código antigo):** nenhum código do app (`5882b840`), do portal (`3c5b0de`), do CMS (`9edff14`) ou do site (`71983e3`) trata esse código. Só aparece num guia copiado no portal: `petjourney-admin/docs/integracao-portal-parceiro/novembro/guias/portal-parceiro-e2.md:473`.
- **`IMAGEM_GRANDE_DEMAIS`:** ainda nenhum front trata. Sem tratamento, a tela mostra o `message` da API (já vem no idioma certo).

**Itens de card para o Luís** (o `codigo` novo e os tetos):

1. **Identidade, app e portal:** ao lado de `IDENTIDADE_ARQUIVO_INVALIDO`, tratar `IMAGEM_GRANDE_DEMAIS` com o `campo` para pôr o erro no arquivo certo. App: `src/features/parceiro/identidade/regras.ts:72`. Portal: `src/components/settings/IdentidadeGaveta.vue:213`. Teto do portal: `src/service/parceiro/identidade-service.ts:38` (8 MB): 30 MB para foto, 8 MB para PDF.
2. **Pré-consulta (app):** em `src/features/clinica/pre-consulta.ts:216`, `IMAGEM_GRANDE_DEMAIS` pode usar o mesmo texto da foto grande (`preConsulta.erro.fotoGrande`). Teto do app para JPEG: 30 MB.
3. **Diário do pet (app):** `src/features/diario-pet/types.ts:263` (`DIARIO_PET_MAX_FOTO_BYTES`, 8 MB): 30 MB para JPEG.
4. **Tetos do portal:** hotel `src/service/parceiro/hotel-estadia-service.ts:89`, `hotel-ocorrencias-service.ts:88` e `hotel-reservas-service.ts:101` (8 MB); internação `src/service/parceiro/boletins-da-internacao-service.ts:42` (12 MB); pacientes `src/service/parceiro/pacientes-service.ts:108` (8 MB); ONG `src/service/parceiro/ong-service.ts:85` (10 MB); laudo `src/service/parceiro/documentos-service.ts:71` (20 MB); pré-consulta `src/features/clinico/contrato/responsavel.ts:422` (8 MB). Suba para 30 MB nos JPEG, conforme a tabela acima. O anexo do suporte e a imagem da ajuda não têm teto próprio no portal nem no CMS (vale o da API). O artigo da clínica tem o teto novo na resposta: `limites.fotoJpegMaxBytes` (o `imagemMaxBytes` segue para PNG e WebP).
5. **Guia copiado no portal:** trocar `UPLOAD_IMAGEM_GRANDE_DEMAIS` (400, "acima de 50 megapixels") por `IMAGEM_GRANDE_DEMAIS` (422) em `docs/integracao-portal-parceiro/novembro/guias/portal-parceiro-e2.md:473`.
6. **Demonstração do portal:** `src/demonstracao/rotas/internacao.ts:1812` simula o teto de 12 MB da foto do boletim: 30 MB.

## A foto do app lida pela clínica

Na leitura das fotos do diário pela clínica (`GET /parceiro/portal/pacientes/:id/app/fotos/:fotoId/url`), o `motivo` ganhou `IMAGEM_GRANDE_DEMAIS` (a foto não cabe na memória de decodificar; mostre como "não dá para abrir esta foto"). A fila de imagens cheia agora volta **503 `UPLOAD_PROCESSAMENTO_OCUPADO`** com `Retry-After` (antes virava `FORMATO_NAO_SUPORTADO` de vez): tente de novo depois do tempo indicado.

**Pronto quando:** enviar uma foto de 48 MP do celular sobe sem erro, e um PNG enorme mostra a mensagem acima em vez de "erro inesperado".
