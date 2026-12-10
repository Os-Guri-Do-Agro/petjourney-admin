# B7 · Serviço da casa com nome próprio

**Pergunta do Luís (10/12/2026, item 1.1):** "Nos serviços, ao cadastrar, notei que eles são um
select. De onde vêm as opções? São da API ou do front? O usuário ou o admin pode adicionar outros
tipos de serviço, se necessário?"

## Como é hoje

A lista é fixa, um enum da API (`BANHO`, `TOSA`, `PASSEIO_EXTRA`, `RECREACAO_INDIVIDUAL`,
`TRANSPORTE`, `ADESTRAMENTO`, `MEDICACAO_ASSISTIDA`), e o front traduz cada um. Cada casa tem no
máximo um serviço de cada tipo, e o portal só oferece os tipos que a casa ainda não tem. Nem a
casa nem o admin acrescentam outro tipo. "Hidratação", "Fisioterapia", "Day use", "Foto e vídeo"
ficam de fora.

## O que muda

O kind `OUTRO` com um `nome` escrito pela casa. Pode haver vários `OUTRO`, com nomes diferentes.

## Contrato

- `ServicoDaCasaDto` ganha `nome: string | null` (`null` nos tipos fixos; obrigatório no `OUTRO`).
- Criar e editar aceitam `kind: 'OUTRO'` com `nome` de 2 a 60 caracteres, único entre os serviços
  da casa sem contar maiúsculas e acentos: 409 `SERVICO_NOME_REPETIDO`; sem nome, 422
  `SERVICO_SEM_NOME`.
- Todo lugar que mostra o serviço passa a levar o nome: `ServicoDoOnlineDto` (app e link), as
  linhas do orçamento, os serviços da reserva e da estadia, a conta e os relatórios
  ("Serviços mais vendidos").
- Os tipos fixos continuam traduzidos pelo front. O `OUTRO` aparece com o nome que a casa
  escreveu, em qualquer idioma.

## O que o front já faz (10/12, sem push)

O portal oferece "Outro serviço (com nome)" na escolha do tipo, com o campo "Nome do serviço",
quando a lista de serviços da API trouxer o campo `nome`. O app e o site mostram o `nome` quando
vier.

## Aceite

1. A casa cria "Hidratação" (OUTRO) por R$ 40,00 por estadia e depois "Fisioterapia" (OUTRO).
2. O app e o link oferecem os dois pelo nome.
3. Um segundo "hidratação" dá 409 `SERVICO_NOME_REPETIDO`.
