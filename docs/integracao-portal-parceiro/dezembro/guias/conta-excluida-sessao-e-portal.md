# Conta excluída perde a sessão e o portal (01/12/2026)

Spec: `docs/specs/2026/q4/q4-3/conta-excluida-sessao-e-portal.md`. Correção de segurança só na API: nenhuma rota nova, nenhum campo novo, nenhuma notificação nova. Este guia diz o que o app, o portal e o CMS podem passar a ver.

## O que mudou, em linguagem simples

- **Conta excluída sai na hora.** Antes, a conta cuja exclusão foi agendada pelo suporte continuava logada para sempre depois que o sistema executava a exclusão: o app renovava a sessão sozinho e o portal da clínica abria normalmente. Agora, assim que a conta é excluída (pela própria pessoa ou pelo agendamento), qualquer pedido com o token dela recebe 401 e a renovação da sessão também.
- **Quem está no prazo ainda pode desistir, pelo suporte.** A pessoa cuja exclusão foi agendada continua entrando e vê a tela de conta inativa. Desde 01/12, só o suporte desfaz o que o suporte fez: reativar pelo app dá 409 `REATIVACAO_PELO_SUPORTE`, e quem desiste fala com o suporte, que reativa no CMS. Quem se inativou sozinha continua voltando sozinha.
- **O domínio `@petjourney.deleted` é reservado.** Cadastro e convite de equipe com esse e-mail dão 400.
- **A equipe da clínica perde o membro excluído.** A pessoa sai de todas as equipes no mesmo momento: o convite que ela tinha feito e ainda estava pendente é cancelado, e a ficha de profissional ligada ao login dela fica inativa. Se ela era a única dona da clínica, a clínica fica sem dono ativo até o suporte definir outro dono no CMS.
- **Conta excluída não volta.** Reativar uma conta que já foi excluída agora é recusado, tanto no app quanto no CMS.

## Para quem implementa

### App (petjourney-app)

| Situação | Rota | Resposta | O que fazer |
|---|---|---|---|
| Token de conta excluída | qualquer rota logada | 401 `Usuário não encontrado ou banido` | O fluxo de sempre do 401: tenta o refresh. |
| Refresh de conta excluída | `POST /auth/refresh` | 401 `Refresh token inválido ou expirado` | O fluxo de sempre: sai da sessão e vai para o login. |
| Reativar conta excluída | `POST /users/me/reactivate` | 409 `codigo: CONTA_EXCLUIDA_NAO_REATIVA` | Mostrar a `message` (já vem traduzida). Na prática o app quase nunca vê, porque o token morre antes. |
| Reativar uma inativação feita pelo suporte (inclusive a exclusão agendada) | `POST /users/me/reactivate` | 409 `codigo: REATIVACAO_PELO_SUPORTE` | Mostrar a `message` ("Esta conta foi desativada pelo suporte. Para reativar, fale com o suporte.") e oferecer o contato do suporte no lugar do botão "reativar". |
| Cadastro com e-mail `@petjourney.deleted` | `POST /usuario` | 400, mensagem de validação "Este e-mail não pode ser usado. Use outro endereço." | O fluxo de erro de validação de sempre. |
| Excluir a conta com o banco lento | `DELETE /users/me` | 200 (antes podia dar 503 de prazo) | Nada a fazer. Dois toques seguidos: o segundo recebe 400 "Esta conta já foi marcada para exclusão definitiva". |

Para a conta com a exclusão agendada ainda no prazo, o login continua devolvendo `tutorInactive: true` e o app mostra a tela de conta inativa. A diferença: o botão de reativar recebe 409 `REATIVACAO_PELO_SUPORTE`. Quem se inativou sozinha (`POST /users/me/inactivate`) continua reativando com 201. O app não sabe, antes de tentar, quem fez a inativação; a tela pode mostrar o botão e, no 409, trocar pelo contato do suporte.

### Portal do parceiro (petjourney-admin)

| Situação | Rota | Resposta |
|---|---|---|
| Membro com a conta excluída usando um token antigo | qualquer rota do portal | 401 (a sessão cai, o portal vai para o login) |
| A mesma conta, se o token ainda passasse | rotas com `ParceiroGuard` / `@ExigePermissao` | 403 `Acesso restrito a parceiros` / `Acesso negado a este parceiro` (o mesmo de sempre) |

- **Equipe:** o membro excluído some da lista de membros (a membership fica `ativo = false`), e o convite pendente que ele tinha feito sai da lista de convites (fica `CANCELADO`).
- **Clínica sem dono ativo:** acontece quando a única dona exclui a conta. As telas de gestão da equipe respondem `EQUIPE_APENAS_DONO` para quem sobrou. O caminho é o suporte definir uma nova dona no CMS. Não há tela nova para isso.

### CMS (petjourney-cms)

**Aviso antes de agendar a exclusão (novo).** Antes de agendar a exclusão de uma conta, o CMS chama `GET /admin/users/:id/inactivation-preview` (admin). A resposta é `{ "clinicasSemOutroDono": [{ "parceiroId": "...", "nome": "..." }] }`: os parceiros em que essa conta é a única dona ativa. Se a lista vier com itens, mostre um aviso antes de confirmar. Sugestão de texto: "Esta pessoa é a única dona de: Clínica X. Depois da exclusão, a clínica fica sem dona até você definir outra no cadastro do parceiro." A exclusão não é bloqueada. O `POST /admin/users/:id/inactivate` com `scheduleDeletionDays` também devolve `clinicasSemOutroDono`, para o aviso depois de agendar.

| Situação | Rota | Resposta | O que fazer |
|---|---|---|---|
| Reativar conta excluída | `POST /admin/users/:id/reactivate` | 409 `codigo: CONTA_EXCLUIDA_NAO_REATIVA` | Mostrar a `message`. Sugestão: esconder o botão "reativar" quando a conta já foi excluída (no relatório de inativação, e-mail terminando em `@petjourney.deleted`). |
| Definir como dono uma conta excluída | `POST` / `PATCH /admin/parceiros` com `donoUsuarioId` | 404 `Usuário (dono) não encontrado` (o mesmo de conta inexistente) | Mostrar a mensagem e pedir outra conta. |
| Agendar de novo a exclusão de uma conta já excluída | `POST /admin/users/:id/inactivate` | 409 `codigo: CONTA_JA_EXCLUIDA` | Mostrar a `message`; esconder "inativar/agendar" para conta já excluída. |
| Desistir da exclusão agendada a pedido da pessoa | `POST /admin/users/:id/reactivate` | 201, como antes | Agora é o único caminho: a pessoa não desfaz sozinha. |

### Códigos de erro novos

Os três estão no enum `CodigoClinico` do `contrato/openapi.json`, com a mensagem nos 6 idiomas (en-GB igual ao en-US).

| Código | Status | pt-BR |
|---|---|---|
| `CONTA_EXCLUIDA_NAO_REATIVA` | 409 | Esta conta foi excluída e não pode ser reativada. |
| `REATIVACAO_PELO_SUPORTE` | 409 | Esta conta foi desativada pelo suporte. Para reativar, fale com o suporte. |
| `CONTA_JA_EXCLUIDA` | 409 | Esta conta já foi excluída. |

`CONTA_EXCLUIDA_NAO_REATIVA` nos 6 idiomas:

| Locale | Mensagem |
|---|---|
| pt-BR | Esta conta foi excluída e não pode ser reativada. |
| en-US / en-GB | This account has been deleted and can't be reactivated. |
| es-419 | Esta cuenta fue eliminada y no se puede reactivar. |
| sr-Latn | Ovaj nalog je obrisan i ne može ponovo da se aktivira. |
| ar | تم حذف هذا الحساب ولا يمكن إعادة تفعيله. |
