# B1 · O responsável envia o comprovante pendente da reserva (app e link)

**Pedido do Luís (10/12/2026, item 2.5 do teste do hotel):** "O envio do documento pendente na
reserva deveria ser feito por nós, nas nossas plataformas, para agilizar todo o processo."
**Prioridade máxima (5).**

## Como é hoje

- A casa exige documentos por espécie (vacinas, vermífugo, antipulgas, exame parasitológico,
  termo de responsabilidade).
- O comprovante só entra pelo balcão (`POST /parceiro/portal/hotel/reservas/:id/comprovantes`
  e `.../com-documento`) ou pela carteirinha de vacinas do app (`APP_COMPROVADA` e
  `APP_DECLARADA`, só vacinas, lida no check-in).
- No app, o responsável vê "O que falta apresentar · Vermífugo · Não apresentado · sem isso o
  pet não entra" e não tem como mandar nada. Precisa levar o papel ao balcão.

## O que muda

O responsável manda a foto ou o PDF do comprovante pelo app (reserva) e pela página do pedido
feito pelo link (`/reserva/:token` do site). O envio fica **em análise** até a casa conferir.
A casa aceita (vira comprovante de verdade, com a validade calculada como no balcão) ou recusa
com um motivo (o responsável é avisado e pode mandar de novo).

## Contrato

### Responsável (app)

**1. A reserva do responsável traz todas as exigências, com o envio.** O
`ReservaDoResponsavelDto` (`GET /tutor/hotel/reservas`) ganha `exigencias` (mantém
`exigenciasPendentes`, para não quebrar o app publicado):

```ts
exigencias: ExigenciaDaReservaDoResponsavelDto[] // todas as que a casa pede para a espécie

ExigenciaDaReservaDoResponsavelDto {
  kind: ExigenciaKind
  bloqueia: boolean
  situacao: 'AUSENTE' | 'VENCIDO' | 'VENCE_DURANTE' | 'DISPENSADO' | 'OK' // a mesma do ExigenciaPendenteDto
  validoAte: string | null       // YYYY-MM-DD do comprovante que vale, quando há
  envio: EnvioDoResponsavelDto | null // o último envio do responsável para este kind nesta reserva
  podeEnviar: boolean            // false: OK ou DISPENSADO, reserva fora de PENDENTE/CONFIRMADA, ou envio EM_ANALISE
}

EnvioDoResponsavelDto {
  id: string
  status: 'EM_ANALISE' | 'ACEITO' | 'RECUSADO'
  enviadoEm: string              // ISO
  apresentadoEm: string          // YYYY-MM-DD: a data da aplicação ou da emissão que o responsável informou
  documento: { tipo: 'FOTO' | 'PDF' }
  observacao: string | null
  recusa: { motivo: 'ILEGIVEL' | 'DOCUMENTO_ERRADO' | 'VENCIDO' | 'OUTRO'; mensagem: string | null } | null
  respondidoEm: string | null    // ISO
}
```

**2. Enviar.** `POST /tutor/hotel/reservas/:reservaId/comprovantes` (multipart/form-data,
`Idempotency-Key` obrigatório):

| Campo | Regra |
|---|---|
| `kind` | uma exigência que a casa pede para a espécie deste pet |
| `apresentadoEm` | YYYY-MM-DD; não pode estar no futuro nem ter mais de 5 anos (o mesmo `reason` FUTURO/ANTIGO do balcão) |
| `documento` | foto JPEG, PNG ou WebP até 30 MB (reduzida a 1.600 px como as outras) ou PDF até 8 MB |
| `observacao` | opcional, até 300 caracteres |

Resposta 201: `EnvioDoResponsavelDto`. Erros:

| Código | Quando |
|---|---|
| 404 `RESERVA_NAO_ENCONTRADA` | a reserva não é de um pet do responsável |
| 409 `RESERVA_NAO_ACEITA_ENVIO` | a reserva não está PENDENTE nem CONFIRMADA |
| 409 `ENVIO_JA_EM_ANALISE` | já há um envio em análise para este kind |
| 409 `EXIGENCIA_JA_ATENDIDA` | a situação é OK ou DISPENSADO |
| 422 `EXIGENCIA_NAO_PEDIDA` | a casa não pede este kind para a espécie |
| 422 `COMPROVANTE_DATA_INVALIDA` | `reason` FUTURO ou ANTIGO |
| 422 `COMPROVANTE_DOCUMENTO_INVALIDO` | tipo ou tamanho do arquivo (o mesmo do balcão) |

Limite: 20 envios por responsável por hora.

**3. Desistir do envio em análise** (o arquivo errado): `DELETE
/tutor/hotel/reservas/:reservaId/comprovantes/:envioId` → 204. Só com `EM_ANALISE`; senão 409
`ENVIO_JA_RESPONDIDO`.

**4. Ver o que mandou:** `GET /tutor/hotel/reservas/:reservaId/comprovantes/:envioId/documento`
→ `{ url, expiraEm }` (URL assinada de 5 minutos, como as fotos do boletim).

### Pedido pelo link (site, sem conta)

**5.** `GET /public/reservas/:token` ganha, quando o pedido virou reserva, `exigencias` por animal:

```ts
exigencias: { reservaId: string; animalNome: string; itens: ExigenciaDaReservaDoResponsavelDto[] }[]
```

**6.** `POST /public/reservas/:token/comprovantes` (multipart): os mesmos campos do item 2, mais
`reservaId` (uma das reservas do pedido). Cabeçalhos `X-Captcha-Token` (o mesmo captcha do pedido)
e `Idempotency-Key`. Mesmos erros, mais 404 `PEDIDO_NAO_ENCONTRADO` para token inválido.
Limite por rede igual ao do pedido.

### Casa (portal e app do parceiro)

**7. A admissão mostra o envio.** Cada item de `ReservaDetalheDto.admissao` (por animal e por
exigência) ganha:

```ts
envioDoResponsavel: EnvioParaConferirDto | null // só o último; null quando não há

EnvioParaConferirDto {
  id: string
  status: 'EM_ANALISE' | 'ACEITO' | 'RECUSADO'
  canal: 'APP' | 'LINK'
  enviadoEm: string
  enviadoPorNome: string
  apresentadoEm: string
  documento: { tipo: 'FOTO' | 'PDF'; bytes: number }
  observacao: string | null
  recusa: { motivo: 'ILEGIVEL' | 'DOCUMENTO_ERRADO' | 'VENCIDO' | 'OUTRO'; mensagem: string | null } | null
  respondidoEm: string | null
  respondidoPorNome: string | null
}
```

**8. Abrir o documento:** `GET /parceiro/portal/hotel/envios-do-responsavel/:envioId/documento/url`
→ `{ url, expiraEm }`. Permissão `hotel.ler`.

**9. Aceitar:** `POST /parceiro/portal/hotel/envios-do-responsavel/:envioId/aceitar` com
`{ apresentadoEm?: string; referencia?: string }` (a casa pode corrigir a data lida no
documento). Cria o `Comprovante` com `fonte: APP_RESPONSAVEL`, `temDocumento: true` e a validade
calculada como no balcão; o envio vira `ACEITO`. Devolve o `ReservaDetalheDto` atualizado.
Permissão `hotel.reserva`. 409 `ENVIO_JA_RESPONDIDO` se não estiver em análise.

**10. Recusar:** `POST /parceiro/portal/hotel/envios-do-responsavel/:envioId/recusar` com
`{ motivo: 'ILEGIVEL' | 'DOCUMENTO_ERRADO' | 'VENCIDO' | 'OUTRO'; mensagem?: string }`
(mensagem até 300, obrigatória no OUTRO). Devolve o `ReservaDetalheDto`. Permissão `hotel.reserva`.

**11. Pendência da casa:** a contagem das pendências do hotel (a do Início, "O que pede ação")
ganha "N comprovantes enviados pelo responsável para conferir", com o tom de atenção, levando à
lista de reservas.

### Avisos

- **À casa**, quando chega um envio: aviso do portal e push no app do parceiro, "Comprovante
  enviado pelo responsável", com o pet, o documento e o link da reserva.
- **Ao responsável**, quando a casa responde: "Comprovante aceito" ("O vermífugo do Thor vale
  até 1 de jun.") ou "Comprovante recusado" com o motivo e a mensagem.

### Auditoria

Envio, desistência, aceite e recusa entram na trilha da reserva (quem, quando, canal).

## O que o front já faz (10/12, sem push)

- **App do responsável:** a reserva mostra "Documentos" com cada exigência e o botão "Enviar
  comprovante" (câmera, galeria ou PDF, a data e a observação). Depois, "Em análise", "Aceito" ou
  "Recusado: motivo · Enviar de novo". A seção só aparece quando a API devolver `exigencias`.
- **Site (página do pedido pelo link):** o mesmo, com o captcha.
- **Portal e app do parceiro:** na "Documentação" da reserva, o envio em análise aparece com a
  prévia do documento e os botões "Aceitar" e "Recusar". Só aparece com `envioDoResponsavel`.

## Aceite

1. O responsável manda a foto do vermífugo pelo app. Na reserva do portal aparece "Enviado pelo
   responsável · em análise" com a prévia.
2. A casa aceita. O item passa a "Em dia, vale até ..." e a admissão libera, se era o único que
   bloqueava. O responsável recebe "Comprovante aceito".
3. A casa recusa com "Ilegível". O responsável vê o motivo e manda de novo.
4. O mesmo pelo link, com o captcha.
5. Um segundo envio do mesmo kind em análise dá 409 `ENVIO_JA_EM_ANALISE`.
