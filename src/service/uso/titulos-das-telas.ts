/**
 * O nome de cada tela do portal no registro de uso, como a equipe lê no CMS.
 *
 * A chave é o molde da rota que o `file-routes.ts` gera (`/clinica/paciente/:petId/resumo`), nunca
 * o caminho com o ID. Em português e fixo: é dado que vai para a API, não texto da tela, então não
 * passa pelo idioma da sessão. Os nomes seguem o menu (`useAppNavigation.ts`).
 *
 * Tela nova sem nome aqui faz o `titulos-das-telas.spec.ts` falhar: o mapa não envelhece calado.
 */
export const TITULOS_DAS_TELAS: Readonly<Record<string, string>> = {
  '/inicio': 'Visão geral',
  '/perfil': 'Perfil',
  '/settings': 'Configurações',
  '/onboarding': 'Configuração inicial',
  '/ajuda': 'Central de ajuda',
  '/ajuda/:slug': 'Central de ajuda · Artigo',
  '/suporte/chamados': 'Chamados de suporte',
  '/suporte/chamados/:id': 'Chamados de suporte · Conversa',

  '/parceiro/selecionar': 'Escolher empresa',
  '/parceiro/convite': 'Convite para a equipe',
  '/parceiro/programas': 'Programas',
  '/parceiro/acessos': 'Acessos',
  '/parceiro/acessos/:id': 'Acesso',
  '/parceiro/divulgacao': 'Divulgação',
  '/parceiro/carteira': 'Carteira',
  '/parceiro/carteira/saques/:id': 'Carteira · Saque',
  '/parceiro/equipe': 'Equipe',
  '/parceiro/profissionais': 'Profissionais',
  '/parceiro/auditoria': 'Auditoria',
  '/parceiro/estabelecimento': 'Estabelecimento',

  '/clinica/meu-dia': 'Hoje na clínica',
  '/clinica/agenda': 'Agenda',
  '/clinica/pedidos': 'Pedidos de horário',
  '/clinica/fila': 'Fila de espera',
  '/clinica/planos-a-agendar': 'Retornos do plano a agendar',
  '/clinica/atendimentos': 'Atendimentos',
  '/clinica/atendimento/:encounterId': 'Atendimento',
  '/clinica/atendimento/:encounterId/cirurgia': 'Atendimento · Cirurgia',
  '/clinica/internacao': 'Internação',
  '/clinica/internacao/:internacaoId': 'Internação · Paciente internado',
  '/clinica/internacao/plantao': 'Internação · Plantão',
  '/clinica/internacao/boletins-pendentes': 'Boletins pendentes',
  '/clinica/internacao/vagas': 'Vagas da internação',
  '/clinica/atividades': 'Pendências',
  '/clinica/acompanhamentos': 'Acompanhamentos',
  '/clinica/faltas': 'Faltas',
  '/clinica/retornos-pendentes': 'Retornos',
  '/clinica/vacinas': 'Vacinas',
  '/clinica/estoque': 'Estoque de vacinas',
  '/clinica/tratamentos': 'Tratamentos em casa',
  '/clinica/resumo': 'Resumo da clínica',
  '/clinica/configuracao': 'Configuração da clínica',
  '/clinica/pacientes': 'Pacientes',
  '/clinica/paciente/novo': 'Novo paciente',
  '/clinica/paciente/importar': 'Importar pacientes',
  '/clinica/paciente/importar-historico': 'Importar histórico clínico',
  '/clinica/ficha/:petId': 'Ficha do paciente',
  '/clinica/paciente/:petId/resumo': 'Paciente · Resumo',
  '/clinica/paciente/:petId/historico': 'Paciente · Histórico',
  '/clinica/paciente/:petId/tratamento': 'Paciente · Tratamento',
  '/clinica/paciente/:petId/vacinas': 'Paciente · Vacinas',
  '/clinica/correcoes': 'Pedidos de correção',
  '/clinica/bulario': 'Bulário',
  '/clinica/kits': 'Kits de prescrição · Da clínica',
  '/clinica/meus-kits': 'Kits de prescrição · Meus kits',
  '/clinica/modelos-de-prontuario': 'Modelos de prontuário · Da clínica',
  '/clinica/meus-modelos-de-prontuario': 'Modelos de prontuário · Meus modelos',
  '/clinica/historico-liberado': 'Histórico liberado',
  '/clinica/copias-do-prontuario': 'Cópias do prontuário',
  '/clinica/documentos': 'Documentos da clínica',
  '/clinica/exames': 'Pedidos de exame',
  '/clinica/orcamentos': 'Orçamentos do tratamento',
  '/clinica/orcamentos/:orcamentoId': 'Orçamento do tratamento',
  '/clinica/resultados/:resultadoId': 'Resultado de exame',
  '/clinica/planos-modelo': 'Modelos de plano · Da clínica',
  '/clinica/meus-planos-modelo': 'Modelos de plano · Meus modelos',
  '/clinica/planos/:planoId': 'Plano de acompanhamento',
  '/clinica/financeiro': 'Financeiro · Caixa',
  '/clinica/financeiro/contas': 'Financeiro · Contas',
  '/clinica/financeiro/notas': 'Financeiro · Notas fiscais',
  '/clinica/financeiro/repasses': 'Financeiro · Repasses',
  '/clinica/financeiro/resultado': 'Financeiro · Resultado',
  /* O financeiro pela API (dezembro de 2026): o balcão, a gestão, os repasses e as notas. */
  '/clinica/caixa': 'Caixa · Contas',
  '/clinica/caixa/sessao': 'Caixa · Meu caixa',
  '/clinica/caixa/a-receber': 'Caixa · A receber',
  '/clinica/caixa/pix': 'Caixa · Pix',
  '/clinica/caixa/precos': 'Caixa · Preços',
  '/clinica/caixa/precos-do-atendimento': 'Caixa · Preços do atendimento',
  '/clinica/caixa/conta/:contaId': 'Caixa · Conta',
  '/clinica/financeiro/resumo': 'Financeiro · Resumo do dia',
  '/clinica/financeiro/a-pagar': 'Financeiro · A pagar',
  '/clinica/financeiro/recorrentes': 'Financeiro · Recorrentes',
  '/clinica/financeiro/caixa-e-banco': 'Financeiro · Caixa e banco',
  '/clinica/financeiro/sessoes-de-caixa': 'Financeiro · Sessões de caixa',
  '/clinica/financeiro/fornecedores': 'Financeiro · Fornecedores',
  '/clinica/financeiro/relatorios': 'Financeiro · Relatórios',
  '/clinica/financeiro/configuracao': 'Financeiro · Configuração',
  '/clinica/repasses': 'Repasses · Fechamentos',
  '/clinica/repasses/regras': 'Repasses · Regras',
  '/clinica/repasses/meu': 'Repasses · Meu repasse',
  '/clinica/recebiveis': 'Recebíveis · Agenda',
  '/clinica/recebiveis/conciliacao': 'Recebíveis · Conciliação',
  '/clinica/notas-fiscais': 'Notas fiscais · Notas emitidas',
  '/clinica/notas-fiscais/configuracao': 'Notas fiscais · Configuração',

  '/lgpd/consentimentos': 'LGPD · Consentimentos',
  '/lgpd/pedidos-do-titular': 'LGPD · Pedidos do titular',
  '/lgpd/pedidos-do-titular/:id': 'LGPD · Pedido do titular',

  '/hotel/painel': 'Painel do dia',
  '/hotel/mapa': 'Mapa de acomodações',
  '/hotel/reservas': 'Reservas',
  '/hotel/reserva/:reservaId': 'Reserva',
  '/hotel/pedidos': 'Pedidos de reserva',
  '/hotel/hospedes': 'Hóspedes na casa',
  '/hotel/hospedagem/:hospedagemId': 'Hospedagem',
  '/hotel/rotina': 'Rotina do turno',
  '/hotel/acomodacoes': 'Acomodações',
  '/hotel/rotina-padrao': 'Rotina padrão',
  '/hotel/resumo': 'Resumo do hotel',

  '/ong/animais': 'ONG · Animais',
  '/ong/animal/:animalId': 'ONG · Ficha do animal',
  '/ong/entregas': 'ONG · Entregas',
  '/ong/perfil': 'Perfil da ONG',

  '/saude-publica': 'Saúde pública',
  '/saude-publica/painel': 'Saúde pública · Painel',
  '/saude-publica/campanhas': 'Saúde pública · Campanhas',
  '/saude-publica/campanhas/:id': 'Saúde pública · Campanha',
  '/saude-publica/ongs': 'Saúde pública · ONGs',
  '/saude-publica/piloto': 'Saúde pública · Piloto',
  '/saude-publica/relatorio': 'Saúde pública · Relatório',
}

/**
 * Telas que nunca entram no registro: as de quem ainda não entrou (login, cadastro, senha), as
 * páginas públicas do responsável, a de endereço inexistente e a vitrine de design, que é
 * ferramenta de quem desenvolve.
 */
export const TELAS_FORA_DO_REGISTRO: ReadonlySet<string> = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/forgot-password',
  '/agendar/:clinica',
  '/reservar/:hotel',
  '/:pathMatch(.*)*',
  '/design/clinico',
])

/** Molde sem nome cadastrado vira o próprio molde: a equipe ainda sabe onde a pessoa estava. */
export function tituloDaTela(molde: string): string {
  return TITULOS_DAS_TELAS[molde] ?? molde
}
