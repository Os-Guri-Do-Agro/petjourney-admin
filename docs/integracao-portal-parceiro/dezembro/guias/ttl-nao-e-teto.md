# O link do PDF anulado deixa de abrir de verdade (ttl-nao-e-teto)

Spec: `docs/specs/2026/q4/q4-3/ttl-nao-e-teto.md`. Achado: `SEG-2026-12-01-TTL-NAO-E-TETO`.

## O que muda, em linguagem simples

Quando a clínica **anula um documento** (atestado, declaração, termo), **cancela uma receita**, **remove um laudo** ou **anula o comprovante de vacina do hotel**, o link do PDF que alguém já tinha baixado agora **para de abrir** em segundos (no dev, em menos de 2 s; em produção o Supabase garante até 60 s). Antes, o link podia continuar abrindo por muito tempo, porque o CDN de produção guarda a cópia mesmo depois do link vencer.

A equipe da clínica **continua conseguindo ver** o documento anulado e a receita cancelada (o CRMV e a fiscalização pedem), mas **só pela API**, nunca por link: uma rota nova devolve o PDF direto, sem cache.

Para o responsável no app **nada muda**: o anulado e o cancelado já vinham sem link (`url: null`).

## Portal (para quem implementa)

### Rotas novas

| Rota | Permissão | Para quê |
|---|---|---|
| `GET /parceiro/portal/clinica/documentos/:id/pdf/arquivo?parceiroId=` | `prontuario.ler` | O PDF do documento **EMITIDO ou ANULADO** |
| `GET /parceiro/portal/clinica/receitas/:id/pdf/arquivo?parceiroId=` | `prontuario.ler` | O PDF da receita **ASSINADA ou CANCELADA** |

- A resposta é o **arquivo**, não JSON: `200`, `Content-Type: application/pdf`, `Cache-Control: no-store, private`, `Content-Disposition: attachment; filename="documento-<codigo>.pdf"` (ou `receita-<codigo>.pdf`).
- Como a rota exige o `Authorization: Bearer`, não dá para abrir com `<a href>` nem `window.open`. Faça `fetch` com o token, pegue o `blob()`, crie um `URL.createObjectURL(blob)` e mostre num `<iframe>` ou baixe. Revogue o object URL ao fechar.
- **Não guarde** o PDF em cache do service worker nem em `localStorage`.
- Use esta rota para o **anulado** e a **cancelada** (no detalhe, o botão "Ver PDF" do item anulado/cancelado). Para o emitido e a assinada, **use a rota de URL** (`GET .../pdf`, 15 min), que é mais leve: a rota binária tem teto (6 aberturas ao mesmo tempo por servidor, 60 por hora por pessoa) e fica para o que não tem link.
- Cada abertura entra na trilha (IMPRIMIR), como a URL.

### Erros

| Status | Código | Quando | O que mostrar |
|---|---|---|---|
| 401 | | sem login | volta ao login |
| 403 | `OWNERSHIP_FORBIDDEN` | documento de outra clínica **ou inexistente** (o mesmo 403) | "Não encontrado" |
| 409 | `DOCUMENTO_NAO_EMITIDO` / `RECEITA_NAO_ASSINADA` | ainda é rascunho | esconda o botão no rascunho |
| 429 | `PDF_LEITURA_TAXA_EXCEDIDA` (**novo**), `reason: "OCUPADO"` | o servidor já está abrindo 6 PDFs ao mesmo tempo | a `message` da API; um botão "Tentar de novo" (o corpo traz `tenteDeNovoEmSegundos: 5`). **Não** tente sozinho em laço |
| 429 | `PDF_LEITURA_TAXA_EXCEDIDA` (**novo**), `reason: "POR_HORA"` | a mesma pessoa abriu 60 PDFs por estas rotas na hora | a `message` da API ("Você chegou ao limite de 60 PDFs abertos por hora. Tente de novo mais tarde."); o corpo traz `limite` e `tenteDeNovoEmSegundos` (pode chegar a 1 h) |
| 429 | `ATENDIMENTO_TAXA_EXCEDIDA` | muitas leituras do prontuário | "Tente de novo em instantes" |
| 503 | `PDF_INDISPONIVEL_NA_LEITURA` (**novo**) | storage fora, ou o arquivo não confere com o tamanho e o hash gravados | a `message` da API ("Não conseguimos abrir este PDF agora. O documento continua guardado; tente de novo em alguns minutos.") |

Como a resposta de sucesso é binária, leia o corpo de erro como JSON só quando `status !== 200`.

- **Uma abertura por clique.** Não pré-carregue os PDFs da lista nem abra vários em paralelo: as duas rotas dividem 6 vagas por servidor e 60 aberturas por hora por pessoa. Guarde o `blob` enquanto a tela estiver aberta, em vez de pedir de novo.
- **Rotas de URL** (o 503 de leitura): a do documento (`GET .../documentos/:id/pdf`), a do laudo e a da cópia do prontuário (`GET .../copias/:id/pdf`) agora respondem `PDF_INDISPONIVEL_NA_LEITURA` (era `DOCUMENTO_ARQUIVO_INDISPONIVEL`, cuja copy dizia "Nada foi emitido"). Se o portal compara o código, aceite os dois. A da receita segue `RECEITA_ARQUIVO_INDISPONIVEL`.
- O 429 `OCUPADO` não gasta as 60 da hora (a unidade volta), mas ainda assim não tente sozinho em laço: mostre o botão.

### Foto do paciente (lista e ficha)

A URL da foto do paciente no portal (a miniatura que vem do app) passou de 60 para **15 min**; a API reaproveita a mesma URL enquanto faltarem mais de 5 min. Se a tela fica aberta muito tempo, recarregue a lista ao voltar para ela (o `<img>` com URL vencida dá 400).

### Estados no detalhe

- **EMITIDO / ASSINADA:** "Ver PDF" pela URL, como hoje.
- **ANULADO / CANCELADA:** a rota de URL dá 409 (como antes). Mostre "Ver PDF anulado" chamando a rota nova, com o selo "Anulado em ... por ..." que o detalhe já traz.
- **Laudo removido e comprovante anulado:** continuam sem visualização (era o arquivo errado); nada muda na tela.

## App (para quem implementa)

Nenhuma rota nova nem campo novo. A URL do documento (`GET /tutor/clinica/documentos/:id/url`) responde o 503 de leitura como `PDF_INDISPONIVEL_NA_LEITURA` (era `DOCUMENTO_ARQUIVO_INDISPONIVEL`); a tela já mostra a `message` da API. Dois prazos encurtaram; o app já pede a URL de novo quando ela vence:

| Onde | Antes | Agora |
|---|---|---|
| `GET /consulta/:id/anexos/:anexoId/url` (`expiresInSeconds`) | 3600 | **900** |
| Foto do boletim do hotel e foto do boletim da internação (`expiraEm`) | 10 min | **5 min** |

Se a tela segura a URL aberta por mais tempo (por exemplo, a galeria do boletim), peça uma nova ao tocar de novo, como já se faz com as outras fotos.

## Para o Nicolas: rodar em produção os dados de antes desta correção

O código novo gira o caminho na hora de anular. O que já estava anulado antes do deploy continua no caminho antigo até rodar o script `scripts/girar-caminhos-anulados.ts`. Ele é idempotente (a segunda rodada dá 0), grava um arquivo por transação e não imprime dado pessoal, só contagens.

0. **Espere a troca de réplicas terminar.** O script só roda quando **nenhuma réplica com o código antigo** estiver no ar (no Railway, o deploy novo ativo e o anterior já removido). Uma réplica antiga ainda emitiria URL do caminho de antes para o anulado.
1. Depois do deploy no master (as migrations `20261201234000_ttl_nao_e_teto`, `20261201234100_ttl_nao_e_teto_correcao` e `20261201234200_ttl_nao_e_teto_mesma_pasta` aplicadas), com o `.env` apontando para produção, a partir do repo:
   - contar (não grava): `npx tsx scripts/girar-caminhos-anulados.ts` (a trava de produção vai pedir as duas confirmações);
   - gravar: `CONFIRMO_PRODUCAO=ttfhgvbpqhoklhsucnoh npx tsx scripts/girar-caminhos-anulados.ts --aplicar --prod`.
2. Conferir a saída: `adiados` tem de ser 0 (se não for, o cron de 10 min tenta de novo; rode o script de novo depois de 15 min e confira que `encontrados` dá 0).
3. Rodar de novo: tudo 0.
4. **Conferência final no banco** (só leitura): `SELECT count(*) FROM "RemocaoPendenteDeArquivo" WHERE destino IS NOT NULL;` tem de dar **0** (nenhuma rotação esperando). Se não der, espere o cron de 10 min e confira de novo; seguindo acima de 0 depois de 30 min, o log `ROTACAO_ADIADA` diz o motivo (sem caminho de pessoa).

No dev, em 01/12: 7 documentos anulados (9 arquivos, com 2 aceites), 11 receitas canceladas (8 giradas e 3 que já não tinham arquivo no storage) e 1 laudo removido; 0 adiados; a segunda rodada deu 0.
