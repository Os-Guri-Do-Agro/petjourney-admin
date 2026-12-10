# B5 · A ocorrência aparece nas notícias do hotel, no app do responsável

**Achado do teste do Luís (10/12/2026, item 12.5):** "Registrei a ocorrência, mas, ao abrir a
hospedagem como responsável, não apareceu o registro da ocorrência nas notícias do hotel."

## Como é hoje

O responsável só vê boletins (`GET /tutor/hotel/hospedagens/:id/boletins`). A ocorrência fica
só na casa: a grave pede a ligação e segura o boletim, mas, se a equipe não escrever e enviar um
boletim depois da ligação, o app não mostra nada do que aconteceu.

## O que muda

As ocorrências **moderadas e graves** aparecem nas notícias do hotel, no app, junto com os
boletins, em ordem de hora. As leves continuam só no resumo do boletim.

## Contrato

`GET /tutor/hotel/hospedagens/:id/ocorrencias` →

```ts
OcorrenciaDoAppDto[] // mais nova primeiro; só MODERADA e GRAVE; as anuladas não vêm

OcorrenciaDoAppDto {
  id: string
  kind: OcorrenciaKind         // o mesmo da casa (VOMITO, DIARREIA, BRIGA, TENTATIVA_DE_FUGA...)
  gravidade: 'MODERADA' | 'GRAVE'
  ocorridaEm: string           // ISO
  oQueHouve: string            // o texto "O que houve"
  oQueACasaFez: string | null  // a conduta
  contato: { em: string; canal: CanalDoContato; porNome: string } | null
}
```

- **Grave:** aparece depois de registrada a ligação ao responsável (quando ele já sabe pelo
  telefone). Antes disso, não aparece.
- **Moderada:** aparece assim que é registrada.
- Push ao responsável: "A casa registrou uma ocorrência com o Thor" (moderada, na hora; grave,
  depois da ligação), abrindo a estadia.

### Na casa

O `OcorrenciaDto` da casa ganha `visivelAoResponsavel: boolean` (MODERADA e GRAVE). Com ele, a
gaveta "Registrar ocorrência" do portal e do app do parceiro avisa: "O responsável vê no app o
que houve e o que a casa fez." Assim a equipe escreve sabendo que o texto chega a ele.

## O que o front já faz (10/12, sem push)

- **App do responsável:** "Notícias do hotel" intercala os boletins e as ocorrências pela hora.
  A ocorrência tem o ícone do tipo, o selo da gravidade, o que houve, o que a casa fez e "A casa
  falou com você por telefone às 19:13". Só aparece quando a rota responder.
- **Portal e app do parceiro:** o aviso na gaveta, quando vier `visivelAoResponsavel`.

## Aceite

1. A casa registra um vômito grave. O app ainda não mostra.
2. A casa registra a ligação. O app mostra a ocorrência nas notícias, acima do boletim anterior.
3. Uma ocorrência leve não aparece.
