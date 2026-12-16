/**
 * O assistente de configuração na demonstração (PJ-JIZWGB, guia `onboarding-do-parceiro.md`). A
 * clínica de exemplo já está pronta: entra com a configuração concluída (como quem já usava o
 * portal) e sem áreas escolhidas, o menu inteiro. O estado mora em memória enquanto a aba está
 * aberta: escolher áreas, pular, concluir e reabrir mexem nele, e recarregar volta ao de fábrica.
 *
 * Só a Clínica está ligada: Hotel e Banho e tosa pedem o tipo de estabelecimento; ONG, o suporte.
 */
import type {
  AreaDoPortal,
  ConfiguracaoInicialDto,
  DefinirAreasDto,
  OnboardingDoParceiroDto,
  OnboardingNoEuDto,
  OpcaoDeAreaDto,
  PassoDoOnboardingChave,
  PassoDoOnboardingDto,
} from '@/service/contrato/openapi'

import { PARCEIRO_ID } from '../base/clinica'
import { corpoDe, erro, ok, rota } from '../roteador'

const OPCOES: OpcaoDeAreaDto[] = [
  ...(['AGENDA', 'PRONTUARIO', 'VACINACAO', 'INTERNACAO', 'ESTOQUE', 'FINANCEIRO'] as const).map(
    (area): OpcaoDeAreaDto => ({
      area,
      modulos: ['CLINICA'],
      disponivel: true,
      situacao: 'MODULO_LIGADO',
      comoResolver: null,
    }),
  ),
  {
    area: 'HOTEL',
    modulos: ['HOTEL'],
    disponivel: false,
    situacao: null,
    comoResolver: 'CATEGORIA',
  },
  { area: 'ONG', modulos: ['ONG'], disponivel: false, situacao: null, comoResolver: 'SUPORTE' },
]

/** A clínica de exemplo tem dado em tudo o que a Clínica faz. */
const COM_DADOS: AreaDoPortal[] = ['AGENDA', 'PRONTUARIO', 'VACINACAO', 'INTERNACAO', 'FINANCEIRO']

const estado = {
  concluido: true,
  areas: [] as AreaDoPortal[],
  versao: 1,
  pulados: new Set<PassoDoOnboardingChave>(),
  confirmados: new Set<PassoDoOnboardingChave>(['AREAS']),
  concluidoEm: '2026-12-10T09:00:00-03:00' as string | null,
  reabertoEm: null as string | null,
}

const OBRIGATORIOS: PassoDoOnboardingChave[] = ['TIPO', 'AREAS', 'ESTABELECIMENTO']

/** Os passos que aparecem para as áreas escolhidas (sem área, só os de sempre), como na API. */
function chavesQueAparecem(): PassoDoOnboardingChave[] {
  const tem = (...areas: AreaDoPortal[]) => areas.some((area) => estado.areas.includes(area))

  return [
    'TIPO',
    'AREAS',
    'ESTABELECIMENTO',
    'EXPEDIENTE',
    ...(tem('AGENDA', 'HOTEL') ? (['SERVICOS'] as const) : []),
    ...(tem('AGENDA', 'INTERNACAO', 'HOTEL') ? (['ESPACOS'] as const) : []),
    'EQUIPE',
    ...(tem('FINANCEIRO') ? (['FINANCEIRO'] as const) : []),
    'REVISAO',
  ]
}

/** Na clínica de exemplo, tudo o que é de dado já está feito; as áreas, depois de confirmadas. */
function estadoDoPasso(chave: PassoDoOnboardingChave): PassoDoOnboardingDto['estado'] {
  if (chave === 'AREAS') return estado.confirmados.has('AREAS') ? 'FEITO' : 'PENDENTE'

  if (chave === 'REVISAO') return estado.concluido ? 'FEITO' : 'PENDENTE'

  return estado.pulados.has(chave) ? 'PULADO' : 'FEITO'
}

function montar(): OnboardingDoParceiroDto {
  const chaves = chavesQueAparecem()
  const faltando = OBRIGATORIOS.filter((chave) => estadoDoPasso(chave) === 'PENDENTE')
  const passos = chaves.map(
    (chave, indice): PassoDoOnboardingDto => ({
      chave,
      ordem: indice + 1,
      obrigatorio: OBRIGATORIOS.includes(chave),
      confirmavel: chave === 'AREAS' || chave === 'FINANCEIRO',
      pulavel: !OBRIGATORIOS.includes(chave) && chave !== 'REVISAO',
      estado: estadoDoPasso(chave),
      disponivel: chave !== 'REVISAO' || faltando.length === 0,
      motivoIndisponivel: chave === 'REVISAO' && faltando.length ? 'FALTAM_OBRIGATORIOS' : null,
      podeEditar: true,
      rotasDeDominio: [],
      errosDeDominio: [],
    }),
  )
  /* Concluída, nada conta como pendente (o catálogo não mudou desde então). */
  const pendentes = estado.concluido
    ? []
    : passos
        .filter((passo) => passo.disponivel && passo.estado === 'PENDENTE')
        .map((passo) => passo.chave)

  return {
    parceiroId: PARCEIRO_ID,
    estado: estado.concluido ? 'CONCLUIDO' : 'EM_ANDAMENTO',
    concluido: estado.concluido,
    origem: 'LEGADO',
    areas: [...estado.areas],
    versao: estado.versao,
    versaoDoCatalogo: 1,
    passos,
    passoAtual: pendentes[0] ?? null,
    pendentes,
    faltando,
    podeConcluir: faltando.length === 0,
    podeGerir: true,
    opcoesDeArea: OPCOES,
    areasComDados: COM_DADOS,
    prefill: { estabelecimento: null },
    concluidoEm: estado.concluidoEm,
    reabertoEm: estado.reabertoEm,
  }
}

/** O bloco `onboarding` do `/eu` da demonstração. */
export function resumoDoOnboardingNaDemonstracao(): OnboardingNoEuDto {
  const atual = montar()

  return {
    estado: atual.estado,
    concluido: atual.concluido,
    passoAtual: atual.passoAtual,
    pendentes: atual.pendentes,
    areas: atual.areas,
    podeGerir: true,
  }
}

/** O pacote da clínica de exemplo: tudo já existe. */
const PACOTE: ConfiguracaoInicialDto = {
  tipos: [
    { chave: 'CONSULTA', nome: 'Consulta', id: 'demo-tipo-consulta', situacao: 'JA_EXISTIA' },
    { chave: 'RETORNO', nome: 'Retorno', id: 'demo-tipo-retorno', situacao: 'JA_EXISTIA' },
    { chave: 'VACINACAO', nome: 'Vacinação', id: 'demo-tipo-vacina', situacao: 'JA_EXISTIA' },
    { chave: 'EXAME', nome: 'Exame', id: 'demo-tipo-exame', situacao: 'JA_EXISTIA' },
  ],
  salas: [
    { chave: 'SALA_CONSULTORIO', nome: 'Consultório 1', id: 'demo-sala-1', situacao: 'JA_EXISTIA' },
  ],
}

export function registrarOnboarding() {
  rota('GET', '/parceiro/portal/onboarding', () => ok(montar()))

  rota('PUT', '/parceiro/portal/onboarding/areas', (pedido) => {
    const corpo = corpoDe<DefinirAreasDto>(pedido)

    if (corpo.versao !== estado.versao) {
      return erro(409, 'ONBOARDING_VERSAO_MUDOU', 'A configuração mudou em outro aparelho.', {
        versaoAtual: estado.versao,
      })
    }

    const semModulo = (corpo.areas ?? []).find(
      (area) => !OPCOES.find((opcao) => opcao.area === area)?.disponivel,
    )

    if (semModulo) {
      const opcao = OPCOES.find((item) => item.area === semModulo)

      return erro(
        409,
        'ONBOARDING_AREA_SEM_MODULO',
        'Esta área precisa de um módulo que não está ligado.',
        {
          area: semModulo,
          modulos: opcao?.modulos ?? [],
          comoResolver: opcao?.comoResolver ?? 'SUPORTE',
        },
      )
    }

    /* A ordem do menu, sem repetir; a lista vazia é "só o portal comercial" e também resolve o passo. */
    estado.areas = OPCOES.map((opcao) => opcao.area).filter((area) => corpo.areas?.includes(area))
    estado.versao += 1
    estado.confirmados.add('AREAS')

    return ok(montar())
  })

  rota('POST', '/parceiro/portal/onboarding/passos/:passo/pular', ({ params }) => {
    const passo = params.passo as PassoDoOnboardingChave

    if (OBRIGATORIOS.includes(passo)) {
      return erro(409, 'ONBOARDING_PASSO_OBRIGATORIO', 'Este passo é obrigatório.', { passo })
    }

    estado.pulados.add(passo)

    return ok(montar())
  })

  rota('POST', '/parceiro/portal/onboarding/passos/:passo/confirmar', ({ params }) => {
    const passo = params.passo as PassoDoOnboardingChave

    if (passo !== 'AREAS' && passo !== 'FINANCEIRO') {
      return erro(400, 'ONBOARDING_PASSO_INVALIDO', 'Este passo não se confirma.', {
        reason: 'NAO_CONFIRMAVEL',
      })
    }

    /* Confirma a escolha gravada (áreas) ou o "vejo depois" (financeiro). */
    estado.confirmados.add(passo)

    return ok(montar())
  })

  rota('POST', '/parceiro/portal/onboarding/concluir', () => {
    const atual = montar()

    if (atual.faltando.length) {
      return erro(409, 'ONBOARDING_PASSOS_OBRIGATORIOS', 'Faltam passos obrigatórios.', {
        faltando: atual.faltando,
      })
    }

    estado.concluido = true
    estado.concluidoEm = new Date().toISOString()

    return ok(montar())
  })

  /* Mantém áreas e marcas; o assistente volta a abrir nas áreas. */
  rota('POST', '/parceiro/portal/onboarding/reabrir', () => {
    if (!estado.concluido) {
      return erro(409, 'ONBOARDING_NAO_CONCLUIDO', 'A configuração ainda não foi concluída.')
    }

    /* Áreas e marcas ficam; o passo das áreas volta a pedir confirmação (o passoAtual vai a ele). */
    estado.concluido = false
    estado.reabertoEm = new Date().toISOString()
    estado.confirmados.delete('AREAS')

    return ok(montar())
  })

  rota('POST', '/parceiro/portal/clinica/configuracao-inicial', () => ok(PACOTE))
}
