/**
 * Os módulos no Início (pedido 2 do guia de 17/11 e PJ-FADKQY): a Clínica e o Hotel das categorias
 * vêm ativos, sem ligar nem desligar; fora da categoria, "Pedir ao suporte"; o que o suporte deu, o
 * DONO desliga com a prévia do que fica só para consulta e religa. Cada botão sai dos campos da API
 * (`podeLigar`, `ligarVira`, `podeDesligar`, `podeSolicitar`, `bloqueioAoLigar`); o portal não
 * recalcula. Depois de ligar ou desligar, e em qualquer 409, o contexto é relido para o menu
 * acompanhar.
 */

import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type {
  EfeitoDoDesligar,
  EuNoParceiro,
  ModuloDoPortal,
} from '@/service/parceiro/acesso-service'
import { useParceiroStore } from '@/stores/parceiro'

import HomeModulos from '../HomeModulos.vue'

type Servico = typeof import('@/service/parceiro/acesso-service')

const servico = vi.hoisted(() => ({
  ligarModulo: vi.fn<Servico['ligarModulo']>(),
  efeitoDoDesligar: vi.fn<Servico['efeitoDoDesligar']>(),
  desligarModulo: vi.fn<Servico['desligarModulo']>(),
  solicitarModulo: vi.fn<Servico['solicitarModulo']>(),
}))
const portal = vi.hoisted(() => ({ ensureContext: vi.fn<(force?: boolean) => Promise<void>>() }))
const toast = vi.hoisted(() => ({ add: vi.fn<(mensagem: Record<string, unknown>) => void>() }))

vi.mock('@/service/parceiro/acesso-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', async () => {
  const { useParceiroStore: store } = await import('@/stores/parceiro')

  return {
    useParceiroPortal: () => ({
      store: store(),
      ensureContext: portal.ensureContext,
      parceiroQuery: () => ({ parceiroId: 'p1' }),
    }),
  }
})
vi.mock('primevue/usetoast', () => ({ useToast: () => toast }))

i18n.global.locale.value = 'pt'

const montados: VueWrapper[] = []

/* Meio-dia em UTC: a data fica a mesma em qualquer fuso do teste. */
const DEZ_17 = '2026-12-17T15:00:00.000Z'

function modulo(nome: ModuloDoPortal['modulo'], campos: Partial<ModuloDoPortal> = {}) {
  return {
    modulo: nome,
    status: null,
    ativoAte: null,
    podeLer: false,
    podeEscrever: false,
    motivoSomenteLeitura: null,
    podeSolicitar: false,
    origem: null,
    desligadoPeloDono: false,
    podeLigar: false,
    ligarVira: null,
    bloqueioAoLigar: null,
    podeDesligar: false,
    ...campos,
  } satisfies ModuloDoPortal
}

/** Ativo sem prazo e sem desligar: o módulo que a categoria ligou. */
function daCategoria(nome: ModuloDoPortal['modulo']) {
  return modulo(nome, {
    status: 'ATIVO',
    podeLer: true,
    podeEscrever: true,
    bloqueioAoLigar: 'MODULO_JA_ATIVO',
  })
}

/** O DONO de pet shop: Clínica e Hotel fora da categoria, os dois com o "Pedir ao suporte". */
const SEM_MODULO = [
  modulo('CLINICA', { podeSolicitar: true, bloqueioAoLigar: 'MODULO_FORA_DA_CATEGORIA' }),
  modulo('HOTEL', { podeSolicitar: true, bloqueioAoLigar: 'MODULO_FORA_DA_CATEGORIA' }),
]

/** A Clínica que o próprio dono desligou: religa enquanto o prazo vale. */
function desligadoPeloDono(nome: ModuloDoPortal['modulo']) {
  return modulo(nome, {
    status: 'DESLIGADO',
    podeLer: true,
    motivoSomenteLeitura: 'MODULO_DESLIGADO',
    desligadoPeloDono: true,
    podeLigar: true,
    ligarVira: 'RELIGAR',
  })
}

/** A Clínica em teste, que o dono pode desligar. */
const CLINICA_EM_TESTE = modulo('CLINICA', {
  status: 'TESTE',
  origem: 'TESTE_GRATUITO',
  ativoAte: DEZ_17,
  podeLer: true,
  podeEscrever: true,
  bloqueioAoLigar: 'MODULO_JA_ATIVO',
  podeDesligar: true,
})

function efeito(campos: Partial<EfeitoDoDesligar> = {}): EfeitoDoDesligar {
  const base = {
    modulo: 'CLINICA' as const,
    agendamentosFuturos: 0,
    internacoesAbertas: 0,
    reservasFuturas: 0,
    hospedagensAbertas: 0,
    animaisEmCuidado: 0,
    ...campos,
  }

  return {
    ...base,
    total:
      base.agendamentosFuturos +
      base.internacoesAbertas +
      base.reservasFuturas +
      base.hospedagensAbertas,
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  window.localStorage.clear()
  Object.values(servico).forEach((dublê) => dublê.mockReset())
  portal.ensureContext.mockReset()
  toast.add.mockReset()
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('rede desligada no teste'))),
  )
  document.body.innerHTML = ''
})

afterEach(() => {
  while (montados.length) {
    montados.pop()?.unmount()
  }

  vi.unstubAllGlobals()
})

type Conta = {
  elegiveis?: ModuloDoPortal['modulo'][]
  papel?: EuNoParceiro['papel']
  identidade?: EuNoParceiro['identidade']
}

function montar(
  modulos: ModuloDoPortal[],
  { elegiveis = ['CLINICA'], papel = 'DONO', identidade = { status: 'APROVADA' } }: Conta = {},
) {
  const store = useParceiroStore()

  store.eu = { modulos, elegiveis, papel, identidade } as unknown as EuNoParceiro

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:qualquer(.*)*', component: { template: '<div />' } }],
  })
  const wrapper = mount(HomeModulos, {
    global: { plugins: [i18n, PrimeVue, router] },
    attachTo: document.body,
  })

  montados.push(wrapper)

  return wrapper
}

function linha(wrapper: VueWrapper, nome: string) {
  const item = wrapper.findAll('li.modulo').find((li) => li.text().startsWith(nome))

  if (!item) {
    throw new Error(`sem a linha ${nome}`)
  }

  return item
}

function botao(wrapper: VueWrapper, nome: string, rotulo: string) {
  return linha(wrapper, nome)
    .findAll('button')
    .find((b) => b.text().includes(rotulo))
}

function atalho(wrapper: VueWrapper, nome: string) {
  return linha(wrapper, nome).find('a')
}

function dialogo() {
  return document.body.querySelector('.confirm-dialog')?.textContent ?? ''
}

function confirmarNoDialogo() {
  const desligar = [
    ...document.body.querySelectorAll<HTMLButtonElement>('.confirm-dialog button'),
  ].find((b) => b.textContent?.includes('Desligar'))

  desligar?.click()
}

function resumoDoToast() {
  const chamadas = toast.add.mock.calls

  return chamadas[chamadas.length - 1]?.[0]
}

describe('linha de cada módulo', () => {
  it('da categoria: Clínica e Hotel ativos, com o texto da categoria e sem ligar nem desligar', () => {
    const wrapper = montar([daCategoria('CLINICA'), daCategoria('HOTEL')], {
      elegiveis: ['CLINICA', 'HOTEL'],
    })

    for (const nome of ['Clínica', 'Hotel']) {
      const item = linha(wrapper, nome)
      expect(item.text()).toContain('Ativo')
      expect(item.text()).toContain(
        'Vem com a categoria do seu negócio. Para pausar, fale com o suporte.',
      )
      expect(item.text()).not.toContain('Este módulo já está ativo.')
      expect(item.findAll('button')).toHaveLength(0)
    }
    expect(wrapper.text()).not.toContain('teste grátis')
  })

  it('da categoria, para o OPERADOR: não aparece (já está no menu)', () => {
    const wrapper = montar([daCategoria('CLINICA')], { papel: 'OPERADOR' })

    expect(wrapper.find('li.modulo').exists()).toBe(false)
  })

  it('fora da categoria: o texto do código e o "Pedir ao suporte", sem ligar', () => {
    const wrapper = montar(SEM_MODULO, { elegiveis: [] })
    const hotel = linha(wrapper, 'Hotel')

    expect(hotel.text()).toContain(
      'Este módulo não faz parte das categorias do seu cadastro. Peça ao suporte e a equipe PetJourney analisa.',
    )
    expect(botao(wrapper, 'Hotel', 'Pedir ao suporte')).toBeTruthy()
    expect(botao(wrapper, 'Hotel', 'Ligar')).toBeUndefined()
    expect(hotel.text()).not.toContain('Combina com o seu cadastro')
  })

  it('módulo que o portal ainda não tem (Banho e tosa, 14/12/2026): fica fora, sem a chave crua', () => {
    const banho = modulo('BANHO_TOSA' as ModuloDoPortal['modulo'], {
      podeSolicitar: true,
      bloqueioAoLigar: 'MODULO_FORA_DA_CATEGORIA',
    })
    const wrapper = montar([...SEM_MODULO, banho], { elegiveis: [] })

    expect(wrapper.findAll('li.modulo')).toHaveLength(2)
    expect(wrapper.text()).not.toContain('inicio.modulos')
    expect(wrapper.text()).not.toContain('BANHO_TOSA')
  })

  it('aprovado antes da identidade: a frase da categoria e o atalho para a identidade', () => {
    const semLinha = modulo('CLINICA', { bloqueioAoLigar: 'MODULO_SEM_TESTE' })
    const wrapper = montar([semLinha], { identidade: null })
    const clinica = linha(wrapper, 'Clínica')

    expect(clinica.text()).toContain(
      'Vem com a categoria do seu negócio e liga quando a identidade de um dono for aprovada.',
    )
    expect(atalho(wrapper, 'Clínica').text()).toContain('Verificar identidade')
    expect(atalho(wrapper, 'Clínica').attributes('href')).toBe('/settings?identidade=enviar')
    expect(clinica.findAll('button')).toHaveLength(0)
  })

  it('aprovado antes da identidade, com o envio recusado: "Enviar a identidade de novo"', () => {
    const wrapper = montar([modulo('HOTEL', { bloqueioAoLigar: 'MODULO_SEM_TESTE' })], {
      elegiveis: ['HOTEL'],
      identidade: { status: 'RECUSADA' },
    })

    expect(atalho(wrapper, 'Hotel').text()).toContain('Enviar a identidade de novo')
  })

  it('aprovado antes da identidade, com ela em análise: a frase, sem atalho', () => {
    const wrapper = montar([modulo('CLINICA', { bloqueioAoLigar: 'MODULO_SEM_TESTE' })], {
      identidade: { status: 'EM_ANALISE' },
    })

    expect(linha(wrapper, 'Clínica').text()).toContain(
      'liga quando a sua identidade for aprovada. Ela está em análise.',
    )
    expect(atalho(wrapper, 'Clínica').exists()).toBe(false)
  })

  it('teste antigo da categoria sem a identidade: segue até vencer, com o atalho', () => {
    const wrapper = montar(
      [
        modulo('CLINICA', {
          status: 'TESTE',
          origem: 'TESTE_GRATUITO',
          ativoAte: DEZ_17,
          podeLer: true,
          podeEscrever: true,
          bloqueioAoLigar: 'MODULO_JA_ATIVO',
        }),
      ],
      { identidade: null },
    )
    const clinica = linha(wrapper, 'Clínica')

    expect(clinica.text()).toContain('Em teste até 17 de dezembro.')
    expect(clinica.text()).toContain(
      'Para o módulo ficar ligado de vez, confirme a sua identidade.',
    )
    expect(atalho(wrapper, 'Clínica').text()).toContain('Verificar identidade')
  })

  it('desligado pelo dono: a data até quando religar e o botão "Religar"', () => {
    const wrapper = montar([{ ...desligadoPeloDono('CLINICA'), ativoAte: DEZ_17 }], {
      elegiveis: [],
    })

    expect(linha(wrapper, 'Clínica').text()).toContain(
      'Desligado por você. Você pode religar até 17 de dezembro.',
    )
    expect(botao(wrapper, 'Clínica', 'Religar')).toBeTruthy()
  })

  it('desligado pelo dono sem prazo: só "Desligado por você."', () => {
    const wrapper = montar([desligadoPeloDono('CLINICA')], { elegiveis: [] })

    expect(linha(wrapper, 'Clínica').text()).toContain('Desligado por você.')
    expect(linha(wrapper, 'Clínica').text()).not.toContain('religar até')
  })

  it('dado pelo suporte fora da categoria: aparece para o dono porque ele pode desligar', () => {
    const ativo = { ...daCategoria('HOTEL'), origem: 'ADMIN' as const }

    expect(montar([ativo], { elegiveis: [] }).find('li.modulo').exists()).toBe(false)

    const wrapper = montar([{ ...ativo, podeDesligar: true }], { elegiveis: [] })
    expect(botao(wrapper, 'Hotel', 'Desligar')).toBeTruthy()
    expect(linha(wrapper, 'Hotel').text()).not.toContain('Vem com a categoria')
    expect(linha(wrapper, 'Hotel').text()).not.toContain('Este módulo já está ativo.')
  })

  it('desligado pela equipe: o texto do código, sem botão', () => {
    const wrapper = montar([
      modulo('HOTEL', {
        status: 'DESLIGADO',
        podeLer: true,
        motivoSomenteLeitura: 'MODULO_DESLIGADO',
        bloqueioAoLigar: 'MODULO_DECIDIDO_PELO_SUPORTE',
      }),
    ])
    const hotel = linha(wrapper, 'Hotel')

    expect(hotel.text()).toContain(
      'A equipe PetJourney suspendeu, recusou ou desligou este módulo. Para ligá-lo de novo, fale com a equipe PetJourney.',
    )
    expect(hotel.findAll('button')).toHaveLength(0)
  })

  it('pedido refeito depois de uma recusa: só "O pedido está com a equipe", sem o texto da recusa', () => {
    const wrapper = montar([
      modulo('HOTEL', { status: 'SOLICITADO', bloqueioAoLigar: 'MODULO_DECIDIDO_PELO_SUPORTE' }),
    ])
    const hotel = linha(wrapper, 'Hotel')

    expect(hotel.text()).toContain('O pedido está com a equipe PetJourney.')
    expect(hotel.text()).not.toContain('suspendeu, recusou ou desligou')
    expect(hotel.findAll('button')).toHaveLength(0)
  })

  it('pedido em análise com o cadastro ainda não aprovado: o aviso do cadastro continua', () => {
    const wrapper = montar([
      modulo('HOTEL', { status: 'SOLICITADO', bloqueioAoLigar: 'PARCEIRO_NAO_OPERACIONAL' }),
    ])

    expect(linha(wrapper, 'Hotel').text()).toContain(
      'Seu cadastro profissional ainda não está aprovado para operar.',
    )
  })

  it('OPERADOR: os estados aparecem sem nenhum botão, com "Só o dono liga ou desliga módulos."', () => {
    const conta: Conta = { papel: 'OPERADOR', identidade: null }
    const wrapper = montar(
      [
        modulo('CLINICA', {
          status: 'TESTE',
          ativoAte: DEZ_17,
          podeLer: true,
          podeEscrever: true,
          bloqueioAoLigar: 'MODULO_GERENCIAR_APENAS_DONO',
        }),
        modulo('HOTEL', { bloqueioAoLigar: 'MODULO_GERENCIAR_APENAS_DONO' }),
      ],
      conta,
    )

    expect(wrapper.findAll('button')).toHaveLength(0)
    expect(wrapper.findAll('a')).toHaveLength(0)
    expect(linha(wrapper, 'Clínica').text()).toContain('Em teste até 17 de dezembro.')
    expect(linha(wrapper, 'Clínica').text()).toContain('Só o dono liga ou desliga módulos.')
    /* O Hotel nunca pedido não tem o que mostrar a quem não decide. */
    expect(wrapper.findAll('li.modulo')).toHaveLength(1)
  })
})

describe('ligar', () => {
  it('pedir ao suporte: toast do pedido e o contexto relido', async () => {
    servico.solicitarModulo.mockResolvedValue({ modulo: 'HOTEL', status: 'SOLICITADO' })
    const wrapper = montar(SEM_MODULO, { elegiveis: [] })

    await botao(wrapper, 'Hotel', 'Pedir ao suporte')?.trigger('click')
    await flushPromises()

    expect(servico.solicitarModulo).toHaveBeenCalledWith('HOTEL', { parceiroId: 'p1' })
    expect(resumoDoToast()).toMatchObject({ severity: 'success', summary: 'Pedido enviado' })
    expect(portal.ensureContext).toHaveBeenCalledWith(true)
  })

  it('religar: "Clínica religada." e "Hotel religado."', async () => {
    servico.ligarModulo.mockImplementation(async (nome) => ({
      modulo: nome,
      status: 'ATIVO',
      origem: 'ADMIN',
      ativoAte: null,
      acao: 'RELIGADO',
    }))
    const wrapper = montar([desligadoPeloDono('CLINICA'), desligadoPeloDono('HOTEL')], {
      elegiveis: [],
    })

    await botao(wrapper, 'Clínica', 'Religar')?.trigger('click')
    await flushPromises()
    expect(resumoDoToast()?.summary).toBe('Clínica religada.')

    await botao(wrapper, 'Hotel', 'Religar')?.trigger('click')
    await flushPromises()
    expect(resumoDoToast()?.summary).toBe('Hotel religado.')
    expect(portal.ensureContext).toHaveBeenCalledWith(true)
  })

  it('409: a mensagem da API e o contexto relido', async () => {
    servico.ligarModulo.mockRejectedValue(
      new ApiError(
        'O prazo deste módulo terminou enquanto ele estava desligado.',
        409,
        undefined,
        undefined,
        { codigo: 'MODULO_PRAZO_VENCIDO_PARA_RELIGAR' },
      ),
    )
    const wrapper = montar([desligadoPeloDono('CLINICA')], { elegiveis: [] })

    await botao(wrapper, 'Clínica', 'Religar')?.trigger('click')
    await flushPromises()

    expect(resumoDoToast()).toMatchObject({
      severity: 'error',
      detail: 'O prazo deste módulo terminou enquanto ele estava desligado.',
    })
    expect(portal.ensureContext).toHaveBeenCalledWith(true)
  })

  it('429: a mensagem, sem reler o contexto', async () => {
    servico.ligarModulo.mockRejectedValue(
      new ApiError(
        'Muitas trocas neste módulo em pouco tempo. Tente de novo daqui a pouco.',
        429,
        undefined,
        undefined,
        { codigo: 'MODULO_TAXA_EXCEDIDA' },
      ),
    )
    const wrapper = montar([desligadoPeloDono('CLINICA')], { elegiveis: [] })

    await botao(wrapper, 'Clínica', 'Religar')?.trigger('click')
    await flushPromises()

    expect(resumoDoToast()?.detail).toBe(
      'Muitas trocas neste módulo em pouco tempo. Tente de novo daqui a pouco.',
    )
    expect(portal.ensureContext).not.toHaveBeenCalled()
  })
})

describe('desligar', () => {
  it('pede a prévia, mostra os números com plural e o destaque do internado', async () => {
    servico.efeitoDoDesligar.mockResolvedValue(
      efeito({ agendamentosFuturos: 3, internacoesAbertas: 1 }),
    )
    const wrapper = montar([CLINICA_EM_TESTE])

    await botao(wrapper, 'Clínica', 'Desligar')?.trigger('click')
    await flushPromises()

    expect(servico.efeitoDoDesligar).toHaveBeenCalledWith('CLINICA', { parceiroId: 'p1' })
    expect(dialogo()).toContain('Desligar a Clínica?')
    expect(dialogo()).toContain(
      'O que já foi registrado continua disponível para consulta e exportação.',
    )
    expect(dialogo()).toContain(
      'Ficam só para consulta: 3 agendamentos futuros e 1 internação em andamento.',
    )
    expect(dialogo()).toContain(
      'Há paciente internado: a equipe não vai conseguir registrar medicação nem evolução até você religar.',
    )
    expect(dialogo()).toContain(
      'Nada é cancelado nem apagado, e os responsáveis não recebem aviso.',
    )
    expect(servico.desligarModulo).not.toHaveBeenCalled()
  })

  it('só os números maiores que zero, no singular quando é 1', async () => {
    servico.efeitoDoDesligar.mockResolvedValue(efeito({ agendamentosFuturos: 1 }))
    const wrapper = montar([CLINICA_EM_TESTE])

    await botao(wrapper, 'Clínica', 'Desligar')?.trigger('click')
    await flushPromises()

    expect(dialogo()).toContain('Ficam só para consulta: 1 agendamento futuro.')
    expect(dialogo()).not.toContain('internação')
    expect(dialogo()).not.toContain('Há paciente internado')
  })

  it('Hotel: reservas e hospedagens, com o título no masculino', async () => {
    servico.efeitoDoDesligar.mockResolvedValue(
      efeito({ modulo: 'HOTEL', reservasFuturas: 2, hospedagensAbertas: 1 }),
    )
    const wrapper = montar([{ ...CLINICA_EM_TESTE, modulo: 'HOTEL' }])

    await botao(wrapper, 'Hotel', 'Desligar')?.trigger('click')
    await flushPromises()

    expect(dialogo()).toContain('Desligar o Hotel?')
    expect(dialogo()).toContain(
      'Ficam só para consulta: 2 reservas futuras e 1 hospedagem em andamento.',
    )
  })

  it('nada em andamento: "Nada em andamento será afetado."', async () => {
    servico.efeitoDoDesligar.mockResolvedValue(efeito())
    const wrapper = montar([CLINICA_EM_TESTE])

    await botao(wrapper, 'Clínica', 'Desligar')?.trigger('click')
    await flushPromises()

    expect(dialogo()).toContain('Nada em andamento será afetado.')
  })

  it('a prévia falhou: o texto sem os números, e ainda dá para desligar', async () => {
    servico.efeitoDoDesligar.mockRejectedValue(new Error('rede'))
    servico.desligarModulo.mockResolvedValue({
      modulo: 'CLINICA',
      status: 'DESLIGADO',
      efeito: efeito(),
    })
    const wrapper = montar([CLINICA_EM_TESTE])

    await botao(wrapper, 'Clínica', 'Desligar')?.trigger('click')
    await flushPromises()

    expect(dialogo()).toContain('Desligar a Clínica?')
    expect(dialogo()).not.toContain('Ficam só para consulta')
    expect(dialogo()).not.toContain('Nada em andamento será afetado.')

    confirmarNoDialogo()
    await flushPromises()

    expect(servico.desligarModulo).toHaveBeenCalledWith('CLINICA', { parceiroId: 'p1' })
    expect(resumoDoToast()).toMatchObject({ severity: 'success', summary: 'Clínica desligada.' })
    expect(portal.ensureContext).toHaveBeenCalledWith(true)
  })

  it('409 no desligar (o módulo virou da categoria): a mensagem e o contexto relido', async () => {
    servico.efeitoDoDesligar.mockResolvedValue(efeito())
    servico.desligarModulo.mockRejectedValue(
      new ApiError(
        'Este módulo fica sempre ligado para o seu cadastro. Se precisar pausar, fale com o suporte.',
        409,
        undefined,
        undefined,
        { codigo: 'MODULO_SEMPRE_LIGADO' },
      ),
    )
    const wrapper = montar([CLINICA_EM_TESTE])

    await botao(wrapper, 'Clínica', 'Desligar')?.trigger('click')
    await flushPromises()
    confirmarNoDialogo()
    await flushPromises()

    expect(resumoDoToast()).toMatchObject({
      severity: 'error',
      detail:
        'Este módulo fica sempre ligado para o seu cadastro. Se precisar pausar, fale com o suporte.',
    })
    expect(portal.ensureContext).toHaveBeenCalledWith(true)
  })
})
