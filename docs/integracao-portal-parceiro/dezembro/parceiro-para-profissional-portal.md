# PJ-6DS2ID no portal: "parceiro" vira "profissional"

Feito em 17/12/2026, no develop do portal. O app segue o mesmo glossário, em outro commit.

## A regra

O card: a área onde a pessoa trabalha deixou de ser só parceria (indicação e conteúdo) e virou uma
área profissional; a parceria passa a ser uma parte dela.

- **Vira "profissional"** tudo o que fala da empresa da pessoa e da área onde ela trabalha: o
  portal, a conta, o cadastro. Quando a frase é sobre a empresa da própria pessoa, "empresa
  parceira" vira só "empresa".
- **Continua "parceiro"/"parceria"** o que é parceria de verdade: indicação e afiliação, conteúdo,
  cupons, o selo de parceiro participativo, "programas feitos para parceiros", e os usos comuns da
  palavra ("laboratório parceiro").
- **Não muda nunca**: chave de tradução, nome no código, rota (`/parceiro/...`), campo e código da
  API (`PARCEIRO_NAO_OPERACIONAL` como chave), nome de arquivo.

Os outros idiomas levam o mesmo corte, no termo que cada um já usa: en e en-GB "partner" →
"professional" ("Professional portal", "Professional account") ou "company"; es "socio" →
"profesional" ou "empresa"; ar "الشريك" → "المهني" ou "الشركة"; sr "partnerski" → "profesionalni"
ou "firma".

## O que mudou (34 frases, nos 6 idiomas)

Chave, antes e depois em pt. As marcadas com * não aparecem em tela nenhuma hoje (chave sem uso no
código); mudaram junto para não voltarem com o termo antigo.

### "parceiro" que era a área profissional ou a empresa da pessoa (31)

| Chave | Antes | Depois |
|---|---|---|
| `auth.register.step1.description` | Informe nome e e-mail para criar sua conta de parceiro. | Informe nome e e-mail para criar sua conta profissional. |
| `shell.brand.badge` * | Painel parceiro | Painel profissional |
| `shell.user.role` | Conta parceiro | Conta profissional |
| `shell.cupom.disabledTitle` * | Disponível apenas para parceiros com operação liberada | Disponível apenas para empresas com operação liberada |
| `shell.cupom.disabledAria` * | Validar cupom indisponível: conta sem acesso de parceiro | Validar cupom indisponível: conta sem acesso profissional |
| `shell.cupom.blockedBanner` | Este parceiro ainda não pode operar. A validação fica disponível após a aprovação. | Esta empresa ainda não pode operar. A validação fica disponível após a aprovação. |
| `shell.cupom.errors.noOp.title` | Parceiro sem operação | Empresa sem operação |
| `shell.cupom.errors.forbidden.message` | Sem acesso a este cupom. Verifique o cadastro e a aprovação do parceiro. | Sem acesso a este cupom. Verifique o cadastro e a aprovação da empresa. |
| `shell.cupom.errors.noBusiness.message` | Selecione a empresa parceira e tente validar de novo. | Selecione a empresa e tente validar de novo. |
| `frame.noAccess.title` | Portal do parceiro ainda não liberado | Portal profissional ainda não liberado |
| `frame.noAccess.body` | Sua conta ainda não está vinculada a uma empresa parceira. Cadastre sua empresa em Configurações, na aba Empresa: o cadastro nasce em análise e a equipe PetJourney aprova. | Sua conta ainda não está vinculada a uma empresa. Cadastre sua empresa em Configurações, na aba Empresa: o cadastro nasce em análise e a equipe PetJourney aprova. |
| `frame.accessRevoked.body` | Este cadastro de parceiro não está mais ativo, então as áreas do portal ficaram indisponíveis para esta conta. | Este cadastro profissional não está mais ativo, então as áreas do portal ficaram indisponíveis para esta conta. |
| `frame.suspended.body` | O acesso ao portal do parceiro está bloqueado. Somente o suporte PetJourney pode reativar a operação. | O acesso ao portal profissional está bloqueado. Somente o suporte PetJourney pode reativar a operação. |
| `inicio.modulos.bloqueio.PARCEIRO_NAO_OPERACIONAL` | Seu cadastro de parceiro ainda não está aprovado para operar. | Seu cadastro profissional ainda não está aprovado para operar. |
| `programas.ledeNoAccess` | Cadastre sua empresa parceira para entrar na rede PetJourney. Use o botão Credenciamento acima para abrir o cadastro. | Cadastre sua empresa para entrar na rede PetJourney. Use o botão Credenciamento acima para abrir o cadastro. |
| `parceiroCadastro.wizard.title` | Cadastre sua empresa parceira | Cadastre sua empresa |
| `parceiroCadastro.errors.jaExiste` | Sua conta já tem um cadastro de parceiro em análise ou aprovado. | Sua conta já tem um cadastro profissional em análise ou aprovado. |
| `acessos.vincular.eyebrow` * | Portal do parceiro | Portal profissional |
| `acessos.vincular.naoOperacional` | Seu cadastro de parceiro ainda não está aprovado para operar. | Seu cadastro profissional ainda não está aprovado para operar. |
| `parceiro.store.errorNeedsSelection` | Selecione qual empresa parceira você deseja operar. Informe o identificador do parceiro. | Selecione qual empresa você deseja operar. Informe o identificador da empresa. |
| `parceiro.store.errorNoAccess` | Sua conta não possui acesso ao portal do parceiro. | Sua conta não possui acesso ao portal profissional. |
| `parceiro.store.errorAccessRevoked` | Seu acesso ao portal do parceiro foi encerrado. | Seu acesso ao portal profissional foi encerrado. |
| `parceiro.store.errorGeneric` | Não foi possível carregar o contexto do parceiro. | Não foi possível carregar os dados da empresa. |
| `parceiro.selecionar.title` * | Selecionar parceiro | Escolher a empresa |
| `parceiro.selecionar.body` | Sua conta participa de mais de uma empresa parceira. Escolha qual você quer operar agora. | Sua conta participa de mais de uma empresa. Escolha qual você quer operar agora. |
| `parceiro.selecionar.emptyBody` | Sua conta ainda não participa de nenhuma empresa parceira. | Sua conta ainda não participa de nenhuma empresa. |
| `parceiro.convite.link.corpo` | Você recebeu um convite para a equipe de uma empresa parceira do PetJourney. Aceitando, você passa a usar o portal dela. | Você recebeu um convite para a equipe de uma empresa na PetJourney. Aceitando, você passa a usar o portal profissional dela. |
| `parceiro.convite.link.empresaSemNome` | Empresa parceira do PetJourney | Empresa na PetJourney |
| `parceiro.indicados.apenasDono.corpo` | A lista mostra o nome de clientes, por isso só quem é dono da conta do parceiro pode ver. | A lista mostra o nome de clientes, por isso só quem é dono da empresa pode ver. |
| `parceiro.indicados.naoOperacional.corpo` | Seu cadastro de parceiro não está ativo agora. Assim que ele voltar a ficar ativo, a lista aparece aqui. | Seu cadastro profissional não está ativo agora. Assim que ele voltar a ficar ativo, a lista aparece aqui. |
| `settings.tabs.empresa.description` | Credenciamento e dados da empresa parceira. | Credenciamento e dados da empresa. |

Os dois de `parceiro.indicados.*` ficam na lista de indicados (parceria de verdade), mas falam do
cadastro e do dono da empresa: por isso mudaram.

### "parceria" que era a empresa, não a afiliação (3)

A equipe é a equipe da empresa inteira (veterinário, recepção, gestão), não só de quem cuida da
indicação.

| Chave | Antes | Depois |
|---|---|---|
| `parceiro.equipe.resumo` | Quem opera a parceria com você e o que cada pessoa pode fazer. | Quem trabalha com você na empresa e o que cada pessoa pode fazer. |
| `parceiro.equipe.papelDica.OPERADOR` | Acompanha a parceria e opera o dia a dia. Não mexe na equipe nem na carteira. | Opera o dia a dia da empresa. Não mexe na equipe nem na carteira. |
| `parceiro.equipe.confirmar.operador.mensagem` | {nome} continua acompanhando a parceria, mas deixa de mexer na equipe e na carteira. | {nome} continua no dia a dia da empresa, mas deixa de mexer na equipe e na carteira. |

## O que ficou "parceiro" ou "parceria" de propósito (15 frases)

| Chave | Texto em pt | Motivo |
|---|---|---|
| `auth.layout.benefits.programs` | Programas feitos para parceiros que querem crescer | Parceria de verdade: os programas de afiliação e participação (o glossário cita a frase). |
| `programas.card.participativo.feature1` | Selo de parceiro participativo no seu perfil | O selo de parceiro participativo é da parceria. |
| `parceiroCadastro.programas.participativo.feature3` | Selo de parceiro e convites para ações da rede | O selo de parceiro é da parceria. |
| `shell.termos.rotulo` | Termos do parceiro | Nome do documento jurídico (a página do site, PJ-6FVTKW). Decisão do jurídico e do site: vai como lacuna. |
| `shell.termos.pedido` | Leia e aceite os termos do parceiro. | Mesmo documento. |
| `shell.termos.pedidoAoDono` | O dono da empresa precisa aceitar os termos do parceiro. | Mesmo documento. |
| `catalogo.dica` | ...o exame do laboratório parceiro, o código próprio. | Uso comum da palavra (laboratório parceiro da clínica). |
| `catalogo.secao.exames.descricao` | Os exames do laboratório parceiro e os próprios. | Uso comum da palavra. |
| `catalogo.secao.exames.vazioTexto` | Os exames do laboratório parceiro e os que a clínica faz entram aqui, por grupo. | Uso comum da palavra. |
| `auth.login.description` | Acesse o portal e impulsione sua parceria com indicação e resultados. | Fala da indicação, que é parceria. A entrada inteira (esta frase e o painel ao lado) apresenta o portal só pela parceria: reescrever a entrada é decisão de produto e vai como lacuna. |
| `inicio.lede` | Indicação e participação da parceria, organizadas para você agir rápido. | Indicação e participação são parceria. Sem uso na tela hoje. |
| `inicio.dash.focus.lede` | Participação e indicação: o que move a parceria hoje. | Indicação e participação são parceria. Sem uso na tela hoje. |
| `espacos.secoes.parceria` | Parceria | Nome de seção do menu que não entra mais na ordem das seções (`ORDEM_DAS_SECOES`); e é parceria de verdade. |
| `shell.avisos.de` | Os avisos de {parceiro} | Só o nome da variável: na tela aparece o nome da empresa. |
| `settings.perfil.partnerContext.template` | {parceiroNome} · {papel} | Só o nome da variável: na tela aparece o nome da empresa. |

### Fora dos arquivos de tradução

| Onde | Texto | Motivo |
|---|---|---|
| `src/utils/parceiro/modo-participacao.ts` | Selo de parceiro participativo | O selo é da parceria. |
| `src/utils/parceiro/cupom-resgate.ts` (`resolveValidarCupomError`) | Verifique o cadastro e a aprovação do parceiro. / Selecione a empresa parceira... | Nenhuma tela usa esta função (só o teste dela): a janela de validar cupom usa as chaves `shell.cupom.*`, que mudaram. |
| `src/demonstracao/dados/*.ts` | laboratório parceiro | Uso comum da palavra, nos dados da demonstração. |
| `src/_mocks/` | Conta parceira ativa... | Fora do build (`tsconfig.app.json` exclui a pasta). |
| Aviso da identidade (Configurações, Perfil) | Para representar o parceiro e assinar atos pela PetJourney... | O texto vem da API, inteiro; o portal só corta em partes. Vai como lacuna para a API. |
| Mensagens de erro da API | variam | O portal mostra a `message` da API como ela vem. Vai na mesma lacuna. |

O teste `src/components/settings/__tests__/identidade-aviso.spec.ts` continua com "Para representar
o parceiro": ele usa o texto da API como amostra, e a API ainda não mudou.

## Onde conferir na tela

- Pé da barra lateral e menu da conta: "Conta profissional".
- Início de uma conta sem empresa: "Portal profissional ainda não liberado".
- Configurações › Empresa de uma conta sem empresa: "Cadastre sua empresa".
- Menu da conta › Trocar de empresa, com mais de uma empresa: "Sua conta participa de mais de uma
  empresa."
- Equipe: "Quem trabalha com você na empresa..." e, em "Convidar", a dica do Operador ("Opera o dia a
  dia da empresa..."), também na página do convite por link.
