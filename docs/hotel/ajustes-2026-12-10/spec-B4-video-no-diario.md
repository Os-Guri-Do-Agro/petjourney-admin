# B4 · Vídeo no diário da estadia, com a opção de tirar o som

**Pedido do Luís (10/12/2026, funcionalidade nova):** "Adicionar vídeo no diário da hospedagem;
se possível, uma opção rápida de remover o áudio do vídeo."

## Como é hoje

Cada registro do diário aceita uma foto (`POST /parceiro/portal/hotel/hospedagens/:id/diario/:rid/foto`,
até 30 MB, reduzida a 1.600 px), aberta por URL assinada de 5 minutos. O boletim leva até 3 fotos
do diário ao responsável.

## O que muda

- O registro do diário aceita também **um vídeo** (além da foto, ou no lugar dela).
- Ao anexar, a equipe escolhe "Tirar o som". O som sai **do arquivo**, no servidor (não é só o
  player mudo): conversa da equipe e barulho do canil não chegam ao responsável.
- Um vídeo já enviado também pode perder o som depois ("Tirar o som").
- O boletim leva até 1 vídeo do diário, além das 3 fotos. O responsável assiste no app.

## Contrato

### Enviar

`POST /parceiro/portal/hotel/hospedagens/:id/diario/:rid/video` (multipart/form-data,
permissão de escrever no diário):

| Campo | Regra |
|---|---|
| `video` | MP4, MOV (inclui HEVC do iPhone) ou WebM; até 100 MB e até 60 segundos |
| `semSom` | `'true'` ou `'false'` (padrão `'false'`) |

Resposta **202** com o `RegistroDoDiarioDto`, já com `video.status = 'PROCESSANDO'`.

O servidor converte para MP4 H.264, até 720p, AAC (ou sem faixa de áudio com `semSom`), e tira o
pôster (JPEG do primeiro segundo). O formato único é o que toca em qualquer navegador e celular;
o HEVC do iPhone não toca no Chrome do Windows. Ao terminar, `status: 'PRONTO'`. Se falhar,
`status: 'FALHOU'` com o motivo, e a equipe pode mandar de novo.

Erros:

| Código | Quando |
|---|---|
| 409 `REGISTRO_JA_TEM_VIDEO` | o registro já tem vídeo (apague antes) |
| 422 `VIDEO_INVALIDO` | `reason`: TIPO, TAMANHO ou DURACAO |
| 409 `ESTADIA_ENCERRADA` | o mesmo do diário |

### Ler

`ItemDoDiarioDto` (lista do diário) e `RegistroDoDiarioDto` ganham:

```ts
video: {
  status: 'PROCESSANDO' | 'PRONTO' | 'FALHOU'
  duracaoSeg: number | null
  semSom: boolean
  motivoDaFalha: string | null
} | null
```

O campo vem sempre (com `null` quando não há vídeo). É por ele que o front sabe que a API já
aceita vídeo.

`GET /parceiro/portal/hotel/hospedagens/:id/diario/:rid/video/url` →
`{ url, posterUrl, expiraEm, duracaoSeg, semSom }` (URLs assinadas de 5 minutos).

### Tirar o som depois

`POST /parceiro/portal/hotel/hospedagens/:id/diario/:rid/video/sem-som` → 202 com o registro em
`PROCESSANDO`. O original com som é descartado quando o processamento termina.

### Apagar

`DELETE /parceiro/portal/hotel/hospedagens/:id/diario/:rid/video` → 204.

### Boletim

- `EntradaDoDiarioParaOBoletimDto` ganha `videoDisponivel: boolean` (só PRONTO).
- `ComporBoletimDoHotelDto` ganha `videoDiarioIds?: string[]` (até 1). 422
  `BOLETIM_VIDEOS_DEMAIS` acima disso.
- `BoletimDoHotelDoAppDto` (responsável) ganha `videos: number`.
- `GET /tutor/hotel/hospedagens/:id/boletins/:boletimId/videos/:n` →
  `{ url, posterUrl, expiraEm, duracaoSeg }`.

### Guarda e limites

- Mesma retenção das fotos do diário. O vídeo do boletim enviado continua disponível ao
  responsável pelo mesmo tempo que a foto.
- Processamento em fila (um por vez por casa); o pôster sai antes do vídeo, para a lista já ter a
  miniatura.

## O que o front já faz (10/12, sem push)

- **Portal e app do parceiro:** "Escrever no diário" com "Foto ou vídeo". O vídeo mostra a
  prévia, a duração e a chave "Tirar o som". A lista do diário mostra a miniatura com a duração e
  o selo "Sem som"; tocar abre o player. Enquanto `PROCESSANDO`, a miniatura diz "Preparando o
  vídeo". A opção de vídeo só aparece quando a lista do diário vier com o campo `video`.
- **Boletim:** escolher o vídeo do diário junto com as fotos, quando a API mandar
  `videoDisponivel`.
- **App do responsável:** o vídeo no boletim, com o pôster e o player, quando vier `videos`.

## Aceite

1. Vídeo de 20 s do iPhone (MOV, HEVC) com "Tirar o som": a lista mostra "Preparando o vídeo" e
   depois a miniatura com "Sem som"; o arquivo final não tem faixa de áudio.
2. O mesmo vídeo toca no Chrome do Windows e no Android.
3. Vídeo de 90 s: 422 `VIDEO_INVALIDO` com `reason: DURACAO`.
4. O boletim com o vídeo chega ao responsável e toca no app.
