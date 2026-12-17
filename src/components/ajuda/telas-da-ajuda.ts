/**
 * A chave de tela da ajuda (guia `ajuda-tour-e-suporte.md`, tabela 1.6): o painel pede os artigos
 * de `?tela=<chave>`, o chamado de suporte leva a chave no campo invisível `tela` e o tour diz em que
 * tela mora cada passo. As chaves são as do catálogo da API (`src/ajuda/telas.ts`), exatamente.
 *
 * Tela do portal fora do catálogo (as novas, como os orçamentos e os kits) fica sem chave: o painel
 * mostra a busca e o "Falar com o suporte", sem pedir a central inteira no lugar dos artigos dela.
 * Tela nova entra primeiro na API e depois aqui.
 */

type Regra = readonly [molde: RegExp, chave: string]

const ID = '[^/]+'

/** Na ordem: a primeira que casa vence (a mais específica vem antes). */
const REGRAS: readonly Regra[] = [
  [/^\/inicio$/, 'inicio'],

  [/^\/clinica\/meu-dia$/, 'clinica.hoje'],
  [/^\/clinica\/agenda$/, 'clinica.agenda'],
  [/^\/clinica\/pedidos$/, 'clinica.pedidos'],
  [/^\/clinica\/fila$/, 'clinica.fila'],
  [/^\/clinica\/pacientes$/, 'clinica.pacientes'],
  [/^\/clinica\/paciente\/novo$/, 'clinica.paciente-novo'],
  [/^\/clinica\/paciente\/importar$/, 'clinica.importar'],
  [new RegExp(`^/clinica/paciente/${ID}(/.*)?$`), 'clinica.paciente'],
  [new RegExp(`^/clinica/ficha/${ID}$`), 'clinica.paciente'],
  [/^\/clinica\/atendimentos$/, 'clinica.atendimentos'],
  [new RegExp(`^/clinica/atendimento/${ID}(/.*)?$`), 'clinica.atendimento'],
  [/^\/clinica\/correcoes$/, 'clinica.correcoes'],
  [/^\/clinica\/bulario$/, 'clinica.bulario'],
  [/^\/clinica\/copias-do-prontuario$/, 'clinica.copias'],
  [/^\/clinica\/internacao(\/.*)?$/, 'clinica.internacao'],
  [/^\/clinica\/atividades$/, 'clinica.atividades'],
  [/^\/clinica\/faltas$/, 'clinica.faltas'],
  [/^\/clinica\/retornos-pendentes$/, 'clinica.retornos'],
  [/^\/clinica\/vacinas$/, 'clinica.vacinas'],
  [/^\/clinica\/tratamentos$/, 'clinica.tratamentos'],
  [/^\/clinica\/estoque$/, 'clinica.estoque'],
  [/^\/clinica\/resumo$/, 'clinica.resumo'],
  [/^\/clinica\/configuracao$/, 'clinica.configuracao'],

  [/^\/hotel\/painel$/, 'hotel.painel'],
  [/^\/hotel\/rotina$/, 'hotel.rotina'],
  [/^\/hotel\/hospedes$/, 'hotel.hospedes'],
  [new RegExp(`^/hotel/hospedagem/${ID}$`), 'hotel.hospedagem'],
  [/^\/hotel\/mapa$/, 'hotel.mapa'],
  [/^\/hotel\/reservas$/, 'hotel.reservas'],
  [new RegExp(`^/hotel/reserva/${ID}$`), 'hotel.reserva'],
  [/^\/hotel\/pedidos$/, 'hotel.pedidos'],
  [/^\/hotel\/acomodacoes$/, 'hotel.acomodacoes'],
  [/^\/hotel\/rotina-padrao$/, 'hotel.rotina-padrao'],
  [/^\/hotel\/resumo$/, 'hotel.resumo'],

  [/^\/ong\/animais$/, 'ong.animais'],
  [new RegExp(`^/ong/animal/${ID}$`), 'ong.animal'],
  [/^\/ong\/entregas$/, 'ong.entregas'],

  [/^\/parceiro\/programas$/, 'portal.programas'],
  [/^\/parceiro\/acessos(\/.*)?$/, 'portal.acessos'],
  [/^\/parceiro\/carteira(\/.*)?$/, 'portal.carteira'],
  [/^\/parceiro\/equipe$/, 'portal.equipe'],
  [/^\/parceiro\/profissionais$/, 'portal.profissionais'],
  [/^\/parceiro\/auditoria$/, 'portal.auditoria'],
  [/^\/parceiro\/estabelecimento$/, 'portal.estabelecimento'],

  [/^\/perfil$/, 'conta.perfil'],
  [/^\/settings$/, 'conta.configuracoes'],

  [/^\/suporte\/chamados$/, 'suporte.chamados'],
  [new RegExp(`^/suporte/chamados/${ID}$`), 'suporte.chamado'],
  [/^\/ajuda(\/.*)?$/, 'ajuda'],
]

/**
 * O caminho de cada tela, para o tour ir até a tela do passo (guia 1.3; PJ-1R0O6T). Tela com id
 * (o atendimento, a ficha, a reserva) não tem caminho: o tour fica onde está e, sem a âncora, pula
 * o passo. `portal.modulos` não tem tela própria no portal: os módulos moram no Início.
 */
const CAMINHO_DA_TELA: Record<string, string> = {
  inicio: '/inicio',
  'clinica.hoje': '/clinica/meu-dia',
  'clinica.agenda': '/clinica/agenda',
  'clinica.pedidos': '/clinica/pedidos',
  'clinica.fila': '/clinica/fila',
  'clinica.pacientes': '/clinica/pacientes',
  'clinica.paciente-novo': '/clinica/paciente/novo',
  'clinica.importar': '/clinica/paciente/importar',
  'clinica.atendimentos': '/clinica/atendimentos',
  'clinica.correcoes': '/clinica/correcoes',
  'clinica.bulario': '/clinica/bulario',
  'clinica.copias': '/clinica/copias-do-prontuario',
  'clinica.internacao': '/clinica/internacao',
  'clinica.atividades': '/clinica/atividades',
  'clinica.faltas': '/clinica/faltas',
  'clinica.retornos': '/clinica/retornos-pendentes',
  'clinica.vacinas': '/clinica/vacinas',
  'clinica.tratamentos': '/clinica/tratamentos',
  'clinica.estoque': '/clinica/estoque',
  'clinica.resumo': '/clinica/resumo',
  'clinica.configuracao': '/clinica/configuracao',
  'hotel.painel': '/hotel/painel',
  'hotel.rotina': '/hotel/rotina',
  'hotel.hospedes': '/hotel/hospedes',
  'hotel.mapa': '/hotel/mapa',
  'hotel.reservas': '/hotel/reservas',
  'hotel.pedidos': '/hotel/pedidos',
  'hotel.acomodacoes': '/hotel/acomodacoes',
  'hotel.rotina-padrao': '/hotel/rotina-padrao',
  'hotel.resumo': '/hotel/resumo',
  'ong.animais': '/ong/animais',
  'ong.entregas': '/ong/entregas',
  'portal.programas': '/parceiro/programas',
  'portal.divulgacao': '/parceiro/divulgacao',
  'portal.indicados': '/parceiro/divulgacao?aba=indicados',
  'portal.acessos': '/parceiro/acessos',
  'portal.carteira': '/parceiro/carteira',
  'portal.equipe': '/parceiro/equipe',
  'portal.profissionais': '/parceiro/profissionais',
  'portal.auditoria': '/parceiro/auditoria',
  'portal.estabelecimento': '/parceiro/estabelecimento',
  'portal.modulos': '/inicio',
  'conta.perfil': '/perfil',
  'conta.configuracoes': '/settings',
  'suporte.chamados': '/suporte/chamados',
  ajuda: '/ajuda',
}

/** O caminho da tela da chave, ou `null` (tela com id, ou chave fora do catálogo). */
export function caminhoDaTela(chave: string): string | null {
  return CAMINHO_DA_TELA[chave] ?? null
}

/**
 * A chave da tela do caminho (sem a query, sem barra no fim), ou `null` quando a tela ainda não está
 * no catálogo. Os indicados moram numa aba da Divulgação (`?aba=indicados`), que tem chave própria.
 */
export function chaveDaTela(caminho: string, query: Record<string, unknown> = {}): string | null {
  const limpo = caminho.split('?')[0]!.replace(/\/+$/, '') || '/'

  if (limpo === '/parceiro/divulgacao') {
    return query.aba === 'indicados' ? 'portal.indicados' : 'portal.divulgacao'
  }

  return REGRAS.find(([molde]) => molde.test(limpo))?.[1] ?? null
}
