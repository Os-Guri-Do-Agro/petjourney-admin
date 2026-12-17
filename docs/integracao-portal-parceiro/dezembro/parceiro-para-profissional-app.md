# "Parceiro" vira "profissional" no app (PJ-6DS2ID)

Levantamento e troca de 17/12/2026, só no app. O portal tem o seu em
`petjourney-admin/docs/integracao-portal-parceiro/dezembro/parceiro-para-profissional-portal.md`.

A regra é o glossário comum do portal e do app:

- **Vira "profissional"**: o que fala da empresa da pessoa e da área onde ela trabalha (portal, perfil,
  painel, cadastro, conta). "Empresa parceira" (a da própria pessoa) vira só "empresa".
- **"Modos parceiro" vira "Parcerias"**: é o lugar das parcerias (afiliação e conteúdo) dentro da área
  profissional.
- **Continua "parceiro"/"parceria"**: a parceria de verdade (indicação, cupons, conteúdo, selo),
  "laboratório parceiro" e os "Termos do parceiro" (nome do documento jurídico).
- **Não muda**: chave de tradução, nome no código, rota (`/screens/parceiro/...`), campo e código da API.

No lado do responsável, a frase foi decidida pelo contexto: quando "parceiro" é a clínica ou quem
vê os pets (QR, carteirinha, consultas), virou "profissional"; quando é quem deu o código de
indicação ou aceita o cupom, ficou "parceiro".

Os outros idiomas trocam só o que o pt troca, no termo de cada um: en/en-GB "professional"
("Partnerships" para "Parcerias"), es "profesional" ("Alianzas"), ar "مهني"/"المهنية" na área e
"المختص" no lado do responsável ("الشراكات"), sr "profesionalni"/"profesionalac" na área e
"stručnjak" no lado do responsável ("Partnerstva"), como esses idiomas já faziam.

## O que mudou (61 chaves, nos 6 idiomas)

| Chave | Onde aparece | Antes (pt) | Depois (pt) |
|---|---|---|---|
| `auth.selectProfile.partnerDesc` | Troca de perfil, cartão Profissional | Portal, modos, cupons e carteira do parceiro | Portal, parcerias, cupons e carteira |
| `settings.items.addPartnerProfile` | sem uso na tela hoje | Criar perfil Parceiro | Criar perfil profissional |
| `nav.sidebar.addPartnerProfile` | sem uso na tela hoje | Criar perfil Parceiro | Criar perfil profissional |
| `nav.sidebar.partnerPortal` | sem uso na tela hoje | Portal do parceiro | Portal profissional |
| `nav.sidebar.partnerPrograms` | Menu do profissional | Modos parceiro | Parcerias |
| `vetHome.dashboard.title` | Home do profissional | Painel do parceiro | Painel profissional |
| `vetHome.dashboard.subtitle` | Home do profissional | Portal, modos de parceria e sua carteira. | Portal, parcerias e sua carteira. |
| `vetHome.partner.modesPromo.cta` | Home, aviso das parcerias (acompanha "Modos parceiro" → "Parcerias") | Conhecer os modos | Conhecer as parcerias |
| `vetHome.partner.modesPromo.pendingBody` | sem uso na tela hoje | Estamos avaliando seu pedido. Toque para acompanhar o status dos modos parceiro. | Estamos avaliando seu pedido. Toque para acompanhar o status das parcerias. |
| `vetHome.partner.programs.label` | sem uso na tela hoje | Modos parceiro | Parcerias |
| `parceiro.hub.eyebrow` | sem uso na tela hoje | Portal do parceiro | Portal profissional |
| `parceiro.hub.links.programs` | sem uso na tela hoje | Modos parceiro | Parcerias |
| `parceiro.hub.locked.noVinculo` | Portal e Empresa, conta sem empresa | Sua conta ainda não está vinculada a uma empresa parceira. Solicite a afiliação para liberar. | Sua conta ainda não está vinculada a uma empresa. Solicite a afiliação para liberar. |
| `parceiro.cadastro.eyebrow` | sem uso na tela hoje | Portal do parceiro | Portal profissional |
| `parceiro.programas.eyebrow` | sem uso na tela hoje | Portal do parceiro | Portal profissional |
| `parceiro.cupons.eyebrow` | sem uso na tela hoje | Portal do parceiro | Portal profissional |
| `parceiro.resgates.eyebrow` | sem uso na tela hoje | Portal do parceiro | Portal profissional |
| `parceiro.validarCupom.eyebrow` | sem uso na tela hoje | Portal do parceiro | Portal profissional |
| `parceiro.escanearCarteirinha.eyebrow` | sem uso na tela hoje | Portal do parceiro | Portal profissional |
| `parceiro.equipe.eyebrow` | sem uso na tela hoje | Portal do parceiro | Portal profissional |
| `parceiro.convitesRecebidos.abraOPortal` | Convite de equipe recebido | Para aceitar, entre no portal do parceiro. | Para aceitar, entre no portal profissional. |
| `afiliado.wizard.portal.title` | Cadastro, passo 1 | Parceiro PetJourney | Área profissional |
| `afiliado.wizard.portal.cartaoTitulo` | Cadastro, passo 1 | Portal do parceiro | Portal profissional |
| `afiliado.wizard.portal.mensagemCompartilhar` | Cadastro, passo 1, "Compartilhar" | Portal do parceiro PetJourney: {link} | Portal profissional PetJourney: {link} |
| `afiliado.wizard.what.title` | Cadastro, "O que é" | O que é ser parceiro | O que é a área profissional |
| `afiliado.wizard.what.body` | Cadastro, "O que é" | Ser parceiro é cadastrar o seu negócio na PetJourney, sem custo. Com o cadastro aprovado, você usa o portal web e pode ativar os programas Ganhe por indicação e Faça parte da rede. | A área profissional é o seu negócio na PetJourney, sem custo. Com o cadastro aprovado, você usa o portal web. Dentro dela, você também pode ativar as parcerias Ganhe por indicação e Faça parte da rede. |
| `afiliado.wizard.what.lead` | Cadastro, "O que é" | Ser parceiro é cadastrar o seu negócio na PetJourney, sem custo. Com o cadastro aprovado, você usa o portal web e pode ativar os programas Ganhe por indicação e Faça parte da rede. | A área profissional é o seu negócio na PetJourney, sem custo. Com o cadastro aprovado, você usa o portal web. Dentro dela, você também pode ativar as parcerias Ganhe por indicação e Faça parte da rede. |
| `tutorial.parceiro.cadastro.etapas.texto` | Tutorial do cadastro | Os primeiros passos explicam a parceria. Depois, você escolhe os programas e informa os dados do negócio. | Os primeiros passos explicam a área profissional. Depois, você escolhe os programas e informa os dados do negócio. |
| `auth.register.partnerHint` | sem uso na tela hoje | Depois do cadastro você informa os dados do seu negócio e solicita a parceria. Não cria perfil responsável nem plano Freemium. | Depois do cadastro você informa os dados do seu negócio para abrir a área profissional. Não cria perfil responsável nem plano Freemium. |
| `auth.register.partnerHintCurto` | sem uso na tela hoje | Depois do cadastro, você informa os dados do seu negócio e pede a parceria. | Depois do cadastro, você informa os dados do seu negócio para abrir a área profissional. |
| `parceiro.cadastro.title` | Cadastro | Cadastro de parceiro | Cadastro profissional |
| `parceiro.cadastro.status.APROVADO.title` | Cadastro aprovado | Bem-vindo ao time de parceiros | Bem-vindo à área profissional |
| `parceiro.cadastro.reasons.jaExiste` | Cadastro, erro | Você já tem um cadastro de parceiro. | Você já tem um cadastro profissional. |
| `parceiro.aguardando.title` | Cadastro em análise | Seu cadastro de parceiro está em análise | Seu cadastro profissional está em análise |
| `parceiro.aguardando.body` | Cadastro em análise | Nossa equipe está revisando as informações do seu negócio. Assim que a análise for aprovada, você vai poder usar o portal do parceiro normalmente. | Nossa equipe está revisando as informações do seu negócio. Assim que a análise for aprovada, você vai poder usar o portal profissional normalmente. |
| `account.partnerInfo` | Editar perfil, seção da empresa | Dados do parceiro | Dados da empresa |
| `parceiro.programas.empty.title` | Parcerias, conta sem empresa | Ainda sem empresa parceira | Ainda sem empresa |
| `parceiroPortal.equipe.resumo` | Equipe | Quem opera a parceria com você e o que cada pessoa pode fazer. | Quem trabalha com você na empresa e o que cada pessoa pode fazer. |
| `parceiroPortal.equipe.papelDica.OPERADOR` | Equipe, papel Operador | Acompanha a parceria e opera o dia a dia. Não mexe na equipe nem na carteira. | Opera o dia a dia da empresa. Não mexe na equipe nem na carteira. |
| `parceiroPortal.equipe.confirmar.operador.mensagem` | Equipe, trocar papel para Operador | {nome} continua acompanhando a parceria, mas deixa de mexer na equipe e na carteira. | {nome} continua no dia a dia da empresa, mas deixa de mexer na equipe e na carteira. |
| `parceiro.indicados.apenasDono.body` | Indicados, sem ser dono | A lista mostra o nome de clientes, por isso só a pessoa responsável pela conta do parceiro pode ver. | A lista mostra o nome de clientes, por isso só a pessoa responsável pela conta profissional pode ver. |
| `parceiro.indicados.naoOperacional.body` | Indicados, cadastro inativo | Seu cadastro de parceiro não está ativo agora. Assim que ele voltar a ficar ativo, a lista aparece aqui. | Seu cadastro profissional não está ativo agora. Assim que ele voltar a ficar ativo, a lista aparece aqui. |
| `parceiro.validarCupom.errors.forbidden` | Validar cupom, erro 403 | Sem acesso a este cupom. Verifique o cadastro do parceiro. | Sem acesso a este cupom. Verifique o cadastro profissional. |
| `parceiro.validarCupom.errors.noPartner` | Validar cupom, conta sem empresa | Esta conta não está vinculada a um parceiro. | Esta conta não está vinculada a uma empresa. |
| `pacientes.portal.partnerNotReady` | Pacientes, vincular por código | Seu cadastro de parceiro ainda não está aprovado para operar. | Seu cadastro profissional ainda não está aprovado para operar. |
| `pacientes.portal.noPartner` | Pacientes, conta sem empresa | Conta sem parceiro operacional. | Conta sem cadastro profissional ativo. |
| `parceiroPortal.modulos.bloqueio.PARCEIRO_NAO_OPERACIONAL` | Módulos bloqueados | Seu cadastro de parceiro ainda não está aprovado para operar. | Seu cadastro profissional ainda não está aprovado para operar. |
| `parceiroAcessos.vincular.naoOperacional` | Pets compartilhados, vincular por código | Seu cadastro de parceiro ainda não está aprovado para operar. | Seu cadastro profissional ainda não está aprovado para operar. |
| `parceiroClinica.semAcesso` | Clínica, sem acesso | Você não acessa a clínica deste parceiro | Você não acessa esta clínica |
| `parceiroHotel.semAcesso` | Hotel, sem acesso | Você não acessa o hotel deste parceiro | Você não acessa este hotel |
| `plans.taglines.business` | Planos, plano Business | Para empresas parceiras | Para profissionais e empresas |
| `plans.benefits.vetProfile` | sem uso na tela hoje | Perfil de parceiro completo | Perfil profissional completo |
| `profile.tutorQrDesc` | Perfil do responsável, Meu QR | Mostre aos parceiros para ver seus pets | Mostre aos profissionais para ver seus pets |
| `tutorQr.subtitle` | Meu QR do responsável | Mostre este QR para o parceiro ver todos os seus pets de uma vez | Mostre este QR para o profissional ver todos os seus pets de uma vez |
| `tutorQr.qrLabel` | Meu QR do responsável | Para o parceiro escanear | Para o profissional escanear |
| `pet.carteirinha.pageSubtitles.publicSubtitle` | Carteirinha do pet, QR público | Mostre o QR rastreável para o parceiro escanear | Mostre o QR rastreável para o profissional escanear |
| `qrPublic.carteirinha.partnerView` | Carteirinha pública, visão de quem escaneia | Visualização parceiro | Visualização profissional |
| `notifications.preferences.categoria.PARCEIRO.titulo` | Preferências de notificação do responsável (descrição: indicações, cupons e acesso de clínica) | Parceiros e prestadores | Profissionais e parceiros |
| `compartilhamentoPrestador.simular.defaultCompany` | sem uso na tela hoje (simulação de anotação) | Empresa parceira | Empresa do profissional |
| `account.deactivationDetails.items.appointments.description` | Desativar conta | Responsáveis e parceiros com consultas marcadas ou em andamento não podem desativar a conta. (...) | Responsáveis e profissionais com consultas marcadas ou em andamento não podem desativar a conta. Conclua ou cancele os atendimentos pendentes antes de prosseguir. |
| `account.deletionDetails.items.appointments.description` | Excluir conta | Responsáveis e parceiros com consultas marcadas ou em andamento não podem excluir a conta. (...) | Responsáveis e profissionais com consultas marcadas ou em andamento não podem excluir a conta. Conclua ou cancele os atendimentos pendentes antes de prosseguir. |

As chaves "sem uso na tela hoje" (nenhuma tela do app lê) mudaram também, para não voltarem com o termo velho se uma tela passar a usá-las.

Texto fixo fora dos idiomas:

| Arquivo | Antes | Depois |
|---|---|---|
| `services/parceiro/parceiro-service.ts` (guarda do cadastro sem nome) | Nome do parceiro é obrigatório | Nome da empresa é obrigatório |

Ajustes por causa do tamanho (vistos no app no navegador, 390 de largura):

- `afiliado.wizard.portal.title` ficou só "Área profissional": "Área profissional da PetJourney" quebrava em duas linhas no cabeçalho do cadastro.
- `afiliado.wizard.what.title` em en ficou "About the professional area" (o "What the professional area is" encostava no botão de ajuda).
- `vetHome.dashboard.title` em sr ficou "Profesionalni panel" ("Profesionalna kontrolna tabla" quebrava na home).

## O que ficou "parceiro" de propósito (36 chaves)

| Chave | Texto (pt) | Motivo |
|---|---|---|
| `auth.register.referralHint` | Recebeu um código de um parceiro? Informe aqui. | Indicação: quem deu o código é o parceiro da afiliação. |
| `auth.register.referralNotice` | O parceiro dono deste código vai ver seu nome e se você assinou um plano. | Indicação. |
| `profile.indicacao.subtitle` | Informe o código de um parceiro antes de assinar | Indicação (lado do responsável). |
| `profile.indicacao.linkedSubtitle` | Parceiro vinculado à sua conta | Indicação: "parceiro vinculado" está no glossário. |
| `profile.indicacao.partnerFallback` | Parceiro | Indicação: nome de quem indicou, quando a API não manda. |
| `profile.indicacao.codeLabel` | Código do parceiro | Indicação: "código do parceiro" está no glossário. |
| `profile.indicacao.confirmTitle` | Vincular ao parceiro? | Indicação. |
| `profile.indicacao.confirmMessage` | Confirma o código {code}? Depois de vincular, não dá para trocar o parceiro. | Indicação. |
| `profile.indicacao.successTitle` | Parceiro vinculado | Indicação. |
| `profile.indicacao.scanTitle` | Escanear QR do parceiro | Indicação: QR de indicação. |
| `profile.indicacao.scanHint` | Aponte para o QR de indicação do parceiro | Indicação: QR de indicação. |
| `profile.indicacao.errors.alreadyLinked` | Você já tem um parceiro vinculado. A indicação não pode ser alterada. | Indicação. |
| `profile.indicacao.errors.selfReferral` | Você não pode usar o código de indicação do seu próprio parceiro. | Indicação. |
| `profile.indicacao.errors.notReferralQr` | Este não é um QR de indicação de parceiro. | Indicação: QR de indicação. |
| `cupons.comingSoon.body` | Estamos caprichando nos descontos com nossos parceiros. (...) | Cupons e descontos. |
| `cupons.partner` | Parceiro | Cupons: rótulo de quem oferece o cupom. |
| `cupons.rulesDisclaimer` | Cupons sujeitos à disponibilidade do parceiro. (...) | Cupons: frase citada no glossário. |
| `cupons.redeem.scanHint` | Mostre ao parceiro no caixa | Cupons: frase citada no glossário. |
| `cupons.redeem.checkoutHint` | O parceiro escaneia este QR ou digita o código. (...) | Cupons. |
| `cupons.redeem.alreadyUsedBody` | Este cupom de uso único já foi validado pelo parceiro. | Cupons. |
| `cupons.redeem.presentToPartner` | Apresente o cupom ao parceiro para validar no balcão. | Cupons. |
| `parceiro.programas.modos.participativo.benefits.1` | Selo de parceiro na comunidade | Conteúdo: selo de parceiro participativo. |
| `parceiro.programas.escolha.participativo.description` | Seu negócio aparece como parceiro da PetJourney e você pode publicar artigos para os responsáveis. | Conteúdo: "aparece como parceiro da PetJourney" está no glossário. |
| `parceiro.programas.escolha.participativo.bullets.0` | Selo de parceiro da PetJourney | Conteúdo: selo de parceiro participativo. |
| `parceiro.programas.modos.participativo.subtitle` | Visibilidade e parcerias | Conteúdo: o modo participativo é parceria de verdade. |
| `parceiro.programas.escolha.participativo.tagline` | Visibilidade e parcerias | Conteúdo. |
| `vetHome.partner.modesPromo.eyebrow` | Parceria PetJourney | Aviso que oferece as parcerias (afiliação, cupons, conteúdo). |
| `vetHome.partner.modesPromo.title` | Potencialize sua parceria | Mesmo aviso: fala das parcerias. |
| `vetHome.partner.title` | Parceria PetJourney | Sem uso na tela hoje; mesmo nome do aviso das parcerias. |
| `parceiro.termos.titulo` | Termos do parceiro | Nome do documento jurídico (página do site, PJ-6FVTKW): fica, e virou lacuna. |
| `parceiro.termos.link` | Ler os termos do parceiro | Idem. |
| `parceiro.termos.aceito` | Li e aceito os termos do parceiro | Idem. |
| `parceiro.termos.falta` | Para enviar, aceite os termos do parceiro. | Idem. |
| `parceiroClinica.config.catalogo.dica` | (...) o exame do laboratório parceiro (...) | "Laboratório parceiro": uso comum da palavra. |
| `parceiroClinica.config.catalogo.secao.exames.descricao` | Os exames do laboratório parceiro e os próprios. | Idem. |
| `parceiro.convitesRecebidos.titulo` | Você tem um convite de {parceiro} | "parceiro" aqui é só o nome da variável; na tela aparece o nome da empresa. |

## Para decidir depois

- **"Termos do parceiro"**: o nome do documento é do jurídico e do site (PJ-6FVTKW). Se mudar lá, as 4 chaves `parceiro.termos.*` acompanham.
- **"Solicitar afiliação"**: o botão que começa o cadastro profissional e a frase "Solicite a afiliação para liberar" usam "afiliação" para o cadastro inteiro, e o glossário guarda "afiliação" para o programa de indicação. Não tem "parceiro", ficou de fora deste card.
