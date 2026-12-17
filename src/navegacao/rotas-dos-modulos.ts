/**
 * Quem abre cada tela da Clínica, do Hotel e da ONG.
 *
 * Uma tela de módulo abre quando:
 * - o módulo dela tem `podeLer` no `GET /parceiro/portal/eu` (E1-02);
 * - a conta tem a permissão da tela, da matriz da E1-03;
 * - a tela já fala com a API (`integrada`).
 *
 * Fora disso, não abre. O modo demonstração não muda nada aqui: ele só responde a API no lugar do
 * servidor, e as telas abrem pelas mesmas regras.
 *
 * `integrada` é o estado da integração tela a tela: nasce `false` e vira `true` no commit que liga
 * a tela às rotas da API. Enquanto for `false`, a tela some do menu e a rota volta para o início:
 * protótipo sobre dado local não aparece para quem está trabalhando.
 *
 * As permissões seguem as seções "Quem entra" dos guias (`docs/integracao-portal-parceiro/guias`).
 */

import type { NomeDoModulo, Permissao } from '@/service/parceiro/acesso-service'
import { FORA_DA_PRODUCAO } from '@/utils/versao'

export type ModuloDaRota = NomeDoModulo | 'QUALQUER'

export type RotaDeModulo = {
  /** Prefixo do caminho. O mais longo que casa vence. */
  prefixo: string
  modulo: ModuloDaRota
  permissao: Permissao
  /** Outras permissões que também abrem a tela (o resumo do hotel abre para o financeiro). */
  ouPermissoes?: readonly Permissao[]
  integrada: boolean
}

export const ROTAS_DOS_MODULOS: readonly RotaDeModulo[] = [
  /* Clínica: a recepção e o dia (E3). */
  /* O Meu dia pela rota `meu-dia` (E3-08, PJ-W2RB1D). */
  { prefixo: '/clinica/meu-dia', modulo: 'CLINICA', permissao: 'agenda.ler', integrada: true },
  /* A agenda pela API (E3-02, PJ-4BS8TK); a demonstração segue com a de sempre. */
  { prefixo: '/clinica/agenda', modulo: 'CLINICA', permissao: 'agenda.ler', integrada: true },
  {
    prefixo: '/clinica/pedidos',
    modulo: 'CLINICA',
    permissao: 'pedido.responder',
    /* A caixa pela API (E3-05, PJ-SVL85R); a demonstração segue com a de sempre. */
    integrada: true,
  },
  /* A fila pela API (E3-04, PJ-07YV9I): ler é agenda.ler; gerir, fila.gerir (a tela esconde os botões). */
  { prefixo: '/clinica/fila', modulo: 'CLINICA', permissao: 'agenda.ler', integrada: true },
  /* Os retornos dos planos sem horário (PJ-JX6DQV): a lista é da agenda, sem diagnóstico. */
  {
    prefixo: '/clinica/planos-a-agendar',
    modulo: 'CLINICA',
    permissao: 'agenda.ler',
    integrada: true,
  },
  /* As faltas pela API (E3-03, PJ-MVMNOZ); a demonstração segue com o painel de sempre. */
  { prefixo: '/clinica/faltas', modulo: 'CLINICA', permissao: 'agenda.ler', integrada: true },
  {
    prefixo: '/clinica/atividades',
    modulo: 'CLINICA',
    permissao: 'agenda.ler',
    integrada: true,
  },
  /* Atividades e resumo pelas rotas de painel (E3-08, PJ-W2RB1D). */
  { prefixo: '/clinica/resumo', modulo: 'CLINICA', permissao: 'agenda.ler', integrada: true },

  /* Clínica: a configuração da agenda (E3-01, PJ-GL3IVL), já pela API. */
  {
    prefixo: '/clinica/configuracao',
    modulo: 'CLINICA',
    permissao: 'agenda.ler',
    integrada: true,
  },

  /* Clínica: prontuário, receita, vacinas e adesão (E4). */
  /* O prontuário pela API (E4-01, PJ-QQT1WN): a lista, o atendimento e os retornos pendentes. */
  {
    prefixo: '/clinica/atendimentos',
    modulo: 'CLINICA',
    permissao: 'prontuario.ler',
    integrada: true,
  },
  {
    prefixo: '/clinica/atendimento',
    modulo: 'CLINICA',
    permissao: 'prontuario.ler',
    integrada: true,
  },
  /*
   * Os modelos de plano de acompanhamento (PJ-VQD00P): os da clínica para quem gere o catálogo
   * (o dono e o gestor), os seus para o veterinário que escreve prontuário.
   */
  {
    prefixo: '/clinica/planos-modelo',
    modulo: 'CLINICA',
    permissao: 'catalogo.gerir',
    integrada: true,
  },
  {
    prefixo: '/clinica/meus-planos-modelo',
    modulo: 'CLINICA',
    permissao: 'prontuario.escrever',
    integrada: true,
  },
  /*
   * O plano de acompanhamento de um paciente (PJ-7I6JYD), `/clinica/planos/:id`: ler o plano (com o
   * diagnóstico) é `prontuario.ler`; mexer pede `prontuario.escrever`, e a tela esconde os botões.
   */
  {
    prefixo: '/clinica/planos',
    modulo: 'CLINICA',
    permissao: 'prontuario.ler',
    integrada: true,
  },
  /* A fila de pedidos de exame (PJ-P5V8I0): o selo dos coletados sem resultado leva para cá. */
  {
    prefixo: '/clinica/exames',
    modulo: 'CLINICA',
    permissao: 'prontuario.ler',
    integrada: true,
  },
  /*
   * Os orçamentos do tratamento (PJ-4DSDCA), a lista e `/clinica/orcamentos/:id`: de quem emite (o
   * veterinário, o gestor e o dono). A recepção vê os do paciente na ficha, sem abrir estas telas.
   */
  {
    prefixo: '/clinica/orcamentos',
    modulo: 'CLINICA',
    permissao: 'orcamento.emitir',
    integrada: true,
  },
  /*
   * Um resultado de exame (PJ-9SZOMI), `/clinica/resultados/:id`: a cópia e a exportação que param
   * no crítico sem contato levam para cá. Contato e liberação pedem a permissão de cada um na tela.
   */
  {
    prefixo: '/clinica/resultados',
    modulo: 'CLINICA',
    permissao: 'prontuario.ler',
    integrada: true,
  },
  /* Os documentos da clínica toda (N35): o selo de termos pendentes leva para cá. */
  {
    prefixo: '/clinica/documentos',
    modulo: 'CLINICA',
    permissao: 'prontuario.ler',
    integrada: true,
  },
  /* A cópia do prontuário (E4-06c): o dono e o gestor. */
  {
    prefixo: '/clinica/copias-do-prontuario',
    modulo: 'CLINICA',
    permissao: 'copia.gerir',
    integrada: true,
  },
  /* A recepção marca o retorno sem ler o prontuário: a lista é da agenda. */
  {
    prefixo: '/clinica/retornos-pendentes',
    modulo: 'CLINICA',
    permissao: 'agenda.ler',
    integrada: true,
  },
  {
    prefixo: '/clinica/bulario',
    modulo: 'CLINICA',
    permissao: 'prontuario.ler',
    integrada: true,
  },
  /*
   * Os kits de prescrição (PJ-4F5HPF): os da clínica para quem gere o catálogo (o dono e o gestor),
   * os seus para o veterinário que escreve prontuário. A recepção não abre nenhum dos dois.
   */
  { prefixo: '/clinica/kits', modulo: 'CLINICA', permissao: 'catalogo.gerir', integrada: true },
  /* Os modelos de prontuário da clínica (PJ-3W5DE8): quem gere o catálogo (o dono e o gestor). */
  {
    prefixo: '/clinica/modelos-de-prontuario',
    modulo: 'CLINICA',
    permissao: 'catalogo.gerir',
    integrada: true,
  },
  {
    prefixo: '/clinica/meus-kits',
    modulo: 'CLINICA',
    permissao: 'prontuario.escrever',
    integrada: true,
  },
  /* Os modelos de prontuário de cada veterinário (PJ-R83N8I): quem escreve prontuário. */
  {
    prefixo: '/clinica/meus-modelos-de-prontuario',
    modulo: 'CLINICA',
    permissao: 'prontuario.escrever',
    integrada: true,
  },
  /* A lista de chamada e as aplicadas pela API (E4-04, PJ-VQVQ0C). */
  { prefixo: '/clinica/vacinas', modulo: 'CLINICA', permissao: 'agenda.ler', integrada: true },
  /* Os tratamentos em casa pela API (E4-05b, PJ-LU09N7). */
  {
    prefixo: '/clinica/tratamentos',
    modulo: 'CLINICA',
    permissao: 'prontuario.ler',
    integrada: true,
  },
  /*
   * O acompanhamento depois do atendimento (PJ-WRVOH6): a recepção também lê a lista; registrar
   * o contato é do prontuário com CRMV (a tela esconde o botão).
   */
  {
    prefixo: '/clinica/acompanhamentos',
    modulo: 'CLINICA',
    permissao: 'agenda.ler',
    integrada: true,
  },

  /* Clínica: internação e estoque (E5, E6). */
  /*
   * O mapa e o detalhe pela API (E5-01, PJ-7G0NQI): quem lê o prontuário (DONO, veterinário,
   * enfermagem). As vagas, sem paciente, também para a recepção.
   */
  {
    prefixo: '/clinica/internacao',
    modulo: 'CLINICA',
    permissao: 'prontuario.ler',
    integrada: true,
  },
  /* A fila de boletins (E5-03): também a recepção, que liga e envia sem ler o mapa. */
  {
    prefixo: '/clinica/internacao/boletins-pendentes',
    modulo: 'CLINICA',
    permissao: 'boletim.enviar',
    integrada: true,
  },
  {
    prefixo: '/clinica/internacao/vagas',
    modulo: 'CLINICA',
    permissao: 'agenda.ler',
    integrada: true,
  },
  {
    prefixo: '/clinica/estoque',
    modulo: 'CLINICA',
    permissao: 'estoque.ler',
    /* A geladeira, os movimentos e a análise pela API (E6-01, PJ-RFFOKT). */
    integrada: true,
  },

  /*
   * O cadastro de clientes e pacientes é dos dois módulos (E2-01, PJ-ECWI3Z): a lista, a ficha do
   * cadastro (`/clinica/ficha/:id`) e o cadastro novo falam com a API. A ficha da demonstração
   * (`/clinica/paciente/:id/historico`, vacinas, tratamento) espera o prontuário (E4).
   */
  {
    prefixo: '/clinica/pacientes',
    modulo: 'QUALQUER',
    permissao: 'paciente.ler',
    integrada: true,
  },
  /* Os pedidos de correção que os responsáveis mandam pelo app (E2-02, PJ-HD8PAB). */
  {
    prefixo: '/clinica/correcoes',
    modulo: 'QUALQUER',
    permissao: 'paciente.ler',
    integrada: true,
  },
  {
    prefixo: '/clinica/ficha',
    modulo: 'QUALQUER',
    permissao: 'paciente.ler',
    integrada: true,
  },
  {
    prefixo: '/clinica/paciente/novo',
    modulo: 'QUALQUER',
    permissao: 'paciente.escrever',
    integrada: true,
  },
  {
    prefixo: '/clinica/paciente',
    modulo: 'QUALQUER',
    permissao: 'paciente.ler',
    integrada: false,
  },
  {
    prefixo: '/clinica/paciente/importar',
    modulo: 'QUALQUER',
    permissao: 'importacao.executar',
    integrada: true,
  },
  /*
   * O histórico clínico de outro sistema (guia "importação do histórico clínico"): vacinas,
   * consultas, pesos, alergias e anexos são da Clínica; importa o DONO e o GESTOR.
   */
  {
    prefixo: '/clinica/paciente/importar-historico',
    modulo: 'CLINICA',
    permissao: 'importacao.executar',
    integrada: true,
  },

  /*
   * O histórico que viaja com o pet (PJ-QDDJOQ, doc 19): protótipo sobre os dados locais, só na
   * demonstração. A emergência de verdade é a de Acessos (PJ-4NARE1).
   */
  {
    prefixo: '/clinica/historico-liberado',
    modulo: 'CLINICA',
    permissao: 'paciente.ler',
    integrada: false,
  },
  /*
   * O caixa do balcão pela API (financeiro de dezembro de 2026, guia "financeiro da clínica"):
   * existe para Clínica ou Hotel, sem ativação, e abre com `caixa.operar` (recepção, financeiro,
   * gestão e dono). O que é só do financeiro (custo, criar e editar) a tela decide pela permissão.
   */
  {
    prefixo: '/clinica/caixa',
    modulo: 'QUALQUER',
    permissao: 'caixa.operar',
    integrada: true,
  },
  /*
   * Os preços do atendimento e das vacinas (guia "financeiro integrado"): ligar cada tipo de
   * atendimento e cada vacina a um item da tabela é de quem gere preços (financeiro, gestão e dono).
   */
  {
    prefixo: '/clinica/caixa/precos-do-atendimento',
    modulo: 'QUALQUER',
    permissao: 'precos.gerir',
    integrada: true,
  },
  /* A gestão do dinheiro pela API: com `financeiro.ler` (financeiro e dono), Clínica ou Hotel. */
  {
    prefixo: '/clinica/financeiro/caixa-e-banco',
    modulo: 'QUALQUER',
    permissao: 'financeiro.ler',
    integrada: true,
  },
  /* O resumo do dia do financeiro: só quem lê o financeiro. */
  {
    prefixo: '/clinica/financeiro/resumo',
    modulo: 'QUALQUER',
    permissao: 'financeiro.ler',
    integrada: true,
  },
  /* As sessões de caixa de todas as pessoas: só quem lê o financeiro (a recepção não vê). */
  {
    prefixo: '/clinica/financeiro/sessoes-de-caixa',
    modulo: 'QUALQUER',
    permissao: 'financeiro.ler',
    integrada: true,
  },
  /* O repasse por profissional (regras e fechamentos): só quem lê o financeiro. */
  {
    prefixo: '/clinica/repasses',
    modulo: 'QUALQUER',
    permissao: 'financeiro.ler',
    integrada: true,
  },
  /*
   * Meu repasse (guia "repasse", 1b): a própria participação, com `repasse.proprio` (quem atende,
   * a recepção, a gestão e o dono). O financeiro, que não atende, vê o de todos pelos fechamentos.
   */
  {
    prefixo: '/clinica/repasses/meu',
    modulo: 'QUALQUER',
    permissao: 'repasse.proprio',
    integrada: true,
  },
  /* A agenda de recebíveis do cartão e do convênio (e a conciliação): só quem lê o financeiro. */
  {
    prefixo: '/clinica/recebiveis',
    modulo: 'QUALQUER',
    permissao: 'financeiro.ler',
    integrada: true,
  },
  /* A nota fiscal de serviço: dono, financeiro e gestão (a recepção não vê). */
  {
    prefixo: '/clinica/notas-fiscais',
    modulo: 'QUALQUER',
    permissao: 'fiscal.emitir',
    integrada: true,
  },
  /* As contas a pagar: só quem lê o financeiro (a recepção não vê). */
  {
    prefixo: '/clinica/financeiro/a-pagar',
    modulo: 'QUALQUER',
    permissao: 'financeiro.ler',
    integrada: true,
  },
  /* Os relatórios (o DRE mês a mês): só quem lê o financeiro (a recepção não vê). */
  {
    prefixo: '/clinica/financeiro/relatorios',
    modulo: 'QUALQUER',
    permissao: 'financeiro.ler',
    integrada: true,
  },
  /* As contas recorrentes (aluguel, internet): só quem lê o financeiro (a recepção não vê). */
  {
    prefixo: '/clinica/financeiro/recorrentes',
    modulo: 'QUALQUER',
    permissao: 'financeiro.ler',
    integrada: true,
  },
  /* Os fornecedores (quem a clínica paga): só quem lê o financeiro (a recepção não vê). */
  {
    prefixo: '/clinica/financeiro/fornecedores',
    modulo: 'QUALQUER',
    permissao: 'financeiro.ler',
    integrada: true,
  },
  /* A configuração do financeiro (maquininhas e o que vier): ler é `financeiro.ler`. */
  {
    prefixo: '/clinica/financeiro/configuracao',
    modulo: 'QUALQUER',
    permissao: 'financeiro.ler',
    integrada: true,
  },
  /*
   * O financeiro da clínica e dos veterinários (protótipo de 18/11/2026, `features/financeiro`):
   * caixa, contas, repasses e resultado sobre dados ilustrativos, com o selo "Protótipo" em toda
   * tela. Como a Saúde pública, abre fora da produção (na máquina e no portal-dev) para quem tem a
   * Clínica e `financeiro.ler`; na `main` continua fechado até a API ganhar as rotas.
   */
  {
    prefixo: '/clinica/financeiro',
    modulo: 'CLINICA',
    permissao: 'financeiro.ler',
    integrada: FORA_DA_PRODUCAO,
  },
  /* Vitrine de design do módulo: não é tela de trabalho. */
  {
    prefixo: '/design/clinico',
    modulo: 'CLINICA',
    permissao: 'agenda.ler',
    integrada: false,
  },

  /* Hotel (E7): a casa (E7-01), as reservas (E7-02), a caixa de pedidos (E7-03), a estadia (E7-04) e a rotina (E7-05) pela API. */
  { prefixo: '/hotel/acomodacoes', modulo: 'HOTEL', permissao: 'hotel.ler', integrada: true },
  { prefixo: '/hotel/reservas', modulo: 'HOTEL', permissao: 'hotel.ler', integrada: true },
  { prefixo: '/hotel/reserva', modulo: 'HOTEL', permissao: 'hotel.ler', integrada: true },
  { prefixo: '/hotel/mapa', modulo: 'HOTEL', permissao: 'hotel.ler', integrada: true },
  { prefixo: '/hotel/pedidos', modulo: 'HOTEL', permissao: 'hotel.reserva', integrada: true },
  { prefixo: '/hotel/hospedes', modulo: 'HOTEL', permissao: 'hotel.ler', integrada: true },
  { prefixo: '/hotel/hospedagem', modulo: 'HOTEL', permissao: 'hotel.ler', integrada: true },
  /* A prancheta com o turno, e a rotina da casa (E7-05): ler é `hotel.ler` (o veterinário também). */
  { prefixo: '/hotel/rotina', modulo: 'HOTEL', permissao: 'hotel.ler', integrada: true },
  { prefixo: '/hotel/rotina-padrao', modulo: 'HOTEL', permissao: 'hotel.ler', integrada: true },
  /* O painel do dia, numa resposta só (`telas/painel`, PJ-LJEOMH): ler é `hotel.ler`. */
  { prefixo: '/hotel/painel', modulo: 'HOTEL', permissao: 'hotel.ler', integrada: true },
  /* O resumo (E7-06): `hotel.ler`, ou só o faturamento (o financeiro não lê a casa). */
  {
    prefixo: '/hotel/resumo',
    modulo: 'HOTEL',
    permissao: 'hotel.ler',
    ouPermissoes: ['hotel.faturamento'],
    integrada: true,
  },
  { prefixo: '/hotel', modulo: 'HOTEL', permissao: 'hotel.ler', integrada: false },

  /*
   * ONG (PJ-TJ07TW): os animais sob cuidado, a ficha, as entregas e o perfil. O módulo vem ligado
   * com a categoria ONG (regra de 26/11/2026); ler é `ong.ler` em todas, e a escrita a tela decide
   * por `ong.escrever` e `ong.entregar`.
   */
  { prefixo: '/ong/animais', modulo: 'ONG', permissao: 'ong.ler', integrada: true },
  { prefixo: '/ong/animal', modulo: 'ONG', permissao: 'ong.ler', integrada: true },
  { prefixo: '/ong/entregas', modulo: 'ONG', permissao: 'ong.ler', integrada: true },
  { prefixo: '/ong/perfil', modulo: 'ONG', permissao: 'ong.ler', integrada: true },
]

/** Caminhos de módulo que não têm entrada própria caem no prefixo do módulo. */
const PREFIXOS_DO_MODULO: ReadonlyArray<[string, NomeDoModulo]> = [
  ['/clinica', 'CLINICA'],
  ['/hotel', 'HOTEL'],
  ['/ong', 'ONG'],
]

function casa(caminho: string, prefixo: string) {
  return caminho === prefixo || caminho.startsWith(`${prefixo}/`)
}

/** A entrada do registro para o caminho, ou `null` quando ele não é de módulo. */
export function rotaDoModulo(caminho: string): RotaDeModulo | null {
  const candidatas = ROTAS_DOS_MODULOS.filter((rota) => casa(caminho, rota.prefixo))

  if (candidatas.length) {
    return candidatas.reduce((maior, rota) =>
      rota.prefixo.length > maior.prefixo.length ? rota : maior,
    )
  }

  const modulo = PREFIXOS_DO_MODULO.find(([prefixo]) => casa(caminho, prefixo))?.[1]

  /* Tela de módulo sem entrada é tela nova ou protótipo: não abre até alguém registrá-la. */
  return modulo ? { prefixo: caminho, modulo, permissao: 'agenda.ler', integrada: false } : null
}

export type AcessoDaConta = {
  podeLer: (modulo: NomeDoModulo) => boolean
  temPermissao: (permissao: Permissao) => boolean
}

export function podeAbrirRotaDeModulo(rota: RotaDeModulo, acesso: AcessoDaConta): boolean {
  if (!rota.integrada) {
    return false
  }

  const moduloLiberado =
    rota.modulo === 'QUALQUER'
      ? acesso.podeLer('CLINICA') || acesso.podeLer('HOTEL')
      : acesso.podeLer(rota.modulo)

  return (
    moduloLiberado &&
    [rota.permissao, ...(rota.ouPermissoes ?? [])].some((permissao) =>
      acesso.temPermissao(permissao),
    )
  )
}

/** Atalho para o guard e para o menu: caminho que não é de módulo sempre abre. */
export function podeAbrirCaminho(caminho: string, acesso: AcessoDaConta): boolean {
  const rota = rotaDoModulo(caminho)

  return rota ? podeAbrirRotaDeModulo(rota, acesso) : true
}
