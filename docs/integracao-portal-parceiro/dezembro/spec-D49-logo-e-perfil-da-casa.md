# D49 — Logo da casa e perfil da casa para o responsável

Pedido do Luís em 16/12/2026: a casa (clínica, hotel) ganha um perfil com logo, e o responsável vê a
casa no app como um perfil organizado: logo, nome, se está aberta, contatos, serviços, horário e
endereço. Os fronts já estão feitos e esperam três peças da API.

- Portal, commit `48528b60` (develop): a aba Perfil do estabelecimento envia e tira o logo, mostra a
  prévia de como a casa aparece no app e põe o logo no menu lateral e no topo.
- App, commit `0ae92ab0` (develop): a tela da clínica ou do hotel virou o perfil da casa.

## 1. Enviar e tirar o logo

O portal já chama estas rotas. Sem elas, a tela avisa "O envio do logo ainda não chegou ao servidor".

`PUT /parceiro/portal/estabelecimento/logo` (multipart, campo `file`, `?parceiroId=` como as outras
rotas do portal)

- Tipos: PNG, JPEG e WebP. Os tetos são os do guia de upload: JPEG até 30 MB; PNG e WebP até 10 MB.
  As recusas usam os mesmos códigos e as mesmas frases das outras fotos (por exemplo,
  `IMAGEM_GRANDE_DEMAIS`), com 422.
- Guardar reduzido: lado maior de 512 px, mantendo a proporção. O fundo transparente do PNG e do
  WebP fica: o app e o portal põem o logo sobre branco.
- A URL vai para a página pública, para o app e para o convite. Ela precisa ser pública e estável,
  sem assinatura que vença. Se a URL mudar a cada troca (por exemplo, com a versão no nome),
  melhor: o cache dos aparelhos não mostra o logo velho.
- Só o dono (`DONO`); os outros papéis recebem 403.
- Resposta: `{ "logoUrl": "https://..." }`. Grava em `Parceiro.logoUrl`, que já existe.

`DELETE /parceiro/portal/estabelecimento/logo`

- Tira o logo (`Parceiro.logoUrl = null`) e apaga o arquivo. Resposta 204 (o portal aceita 200
  também). Só o dono.

## 2. `logoUrl` nas respostas

| Rota | DTO | Quem lê |
|---|---|---|
| `GET /parceiro/portal/estabelecimento` | o do estabelecimento | portal (a aba Perfil) |
| `GET /tutor/clinica/clinicas` | `ClinicaDoResponsavelDto` | app (a lista Serviços pet e o perfil) |
| `GET /public/estabelecimentos/:slug` | `EstabelecimentoPublicoDto` | app e site |

`logoUrl: string | null`. A prévia do convite de vínculo já manda o logo; o painel do portal
(`dashboard.parceiro.logoUrl`) também.

## 3. O perfil da casa para o responsável

Hoje o app monta o perfil com três leituras:

- a página pública (`GET /public/estabelecimentos/:slug`), para a descrição, os contatos, o endereço
  e os horários;
- o agendamento online (`GET /tutor/clinica/clinicas/:id/agendamento-online`), para os serviços da
  clínica;
- a reserva online do hotel, para as acomodações e os extras.

As três dão 404 quando a casa não publicou a página ou não recebe pedidos pelo app. Nesse caso, o
responsável vinculado vê só o nome e os pets. Pedido: uma rota só, para quem tem vínculo com a casa,
que não dependa da página publicada nem do agendamento online.

`GET /tutor/clinica/clinicas/:parceiroId/perfil`

- Quem pode: o responsável com vínculo ativo com a casa (e quem tem acesso a um pet vinculado a
  ela). Sem vínculo, 404.
- Resposta: os campos do `EstabelecimentoPublicoDto`, com a mesma forma, para o app reaproveitar o
  que já lê: `nome`, `descricao`, `fusoHorario`, `abertoAgora`, `fechaEm`, `proximaAbertura`,
  `contatos` (telefone, whatsapp, telefonePlantao, email, site), `endereco`, `localizacao`,
  `horarios` e `diasEspeciais`. Mais estes:

| Campo | Tipo | O quê |
|---|---|---|
| `parceiroId` | string | a casa |
| `logoUrl` | string \| null | o logo (item 1) |
| `servicos.atendimentos` | `{ id, nome }[]` | os tipos de atendimento ativos da clínica |
| `servicos.acomodacoes` | `{ id, nome }[]` | os tipos de acomodação ativos do hotel |
| `servicos.extras` | `{ kind, nome }[]` | os serviços da estadia ativos do hotel |

- `atendimentos`: os tipos de atendimento ativos da casa (sem os internos, como Emergência, se
  houver regra para isso). `acomodacoes` e `extras`: os tipos de acomodação e os serviços da estadia
  ativos do hotel. Com o módulo desligado, a lista vem vazia.
- Contatos e endereço vêm do perfil do estabelecimento, publicado ou não. O contato que a casa não
  quer mostrar ao responsável (se houver essa opção) vem `null`.

## Como os fronts usam

- O app troca as três leituras por esta rota quando ela estiver no contrato. Até lá, cada parte do
  perfil some quando o dado não vem.
- O app já lê `logoUrl` da lista e da página pública; sem ele, mostra as iniciais da casa.
- O portal já envia e tira o logo; com a rota no ar, o aviso de "ainda não chegou ao servidor" some
  sozinho.

Pedimos o contrato (`openapi.json`) publicado com as rotas e os campos novos.
