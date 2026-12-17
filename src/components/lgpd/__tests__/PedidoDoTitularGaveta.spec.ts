/**
 * Gerar, baixar e entregar o pacote do titular (PJ-74IC3K): a gaveta relê o pedido a cada 3 s
 * enquanto gera, baixa com o token e relê a conta das baixadas, pede o canal antes de registrar a
 * entrega, mostra a frase da API nos erros e oferece "Gerar de novo" ao pacote que expirou.
 */
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import SelectButton from 'primevue/selectbutton'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { PedidoDoTitular } from '@/service/parceiro/lgpd-service'

import PedidoDoTitularGaveta from '../PedidoDoTitularGaveta.vue'

type Servico = typeof import('@/service/parceiro/lgpd-service')

const servico = vi.hoisted(() => ({
  gerarPacoteDoTitular: vi.fn<Servico['gerarPacoteDoTitular']>(),
  lerPedidoDoTitular: vi.fn<Servico['lerPedidoDoTitular']>(),
  baixarPacoteDoTitular: vi.fn<Servico['baixarPacoteDoTitular']>(),
  entregarPacoteDoTitular: vi.fn<Servico['entregarPacoteDoTitular']>(),
  recusarPedidoDoTitular: vi.fn<Servico['recusarPedidoDoTitular']>(),
  salvarArquivo: vi.fn<Servico['salvarArquivo']>(),
}))
const pendencias = vi.hoisted(() => ({ invalidarPendenciasDoPortal: vi.fn<() => void>() }))

vi.mock('@/service/parceiro/lgpd-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/usePendenciasDoPortal', () => pendencias)
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))
vi.mock('../useHojeDaClinica', () => ({ useHojeDaClinica: () => computed(() => '2026-12-15') }))

i18n.global.locale.value = 'pt'

function pedido(extra: Partial<PedidoDoTitular> = {}): PedidoDoTitular {
  return {
    id: 'ped-0001abcd',
    clienteId: 'cli1',
    clienteNome: 'Marina Prado',
    status: 'ABERTO',
    canalDoPedido: 'EMAIL',
    motivo: 'Quer uma cópia dos dados.',
    identidadeConferida: true,
    recebidoEm: '2026-12-10T10:00:00-03:00',
    dataDoPedido: '2026-12-10',
    venceEm: '2026-12-25',
    vencido: false,
    geracaoErro: null,
    prontoEm: null,
    expiraEm: null,
    pacoteDisponivel: false,
    pacoteTamanho: null,
    anexosIncluidos: 0,
    anexosFora: 0,
    baixadas: 0,
    baixadasMaximo: 5,
    entregueEm: null,
    canalDaEntrega: null,
    recusadoEm: null,
    motivoRecusa: null,
    encerradoNaExclusaoEm: null,
    ...extra,
  } as PedidoDoTitular
}

const PRONTO = {
  status: 'PRONTO',
  prontoEm: '2026-12-14T10:00:00-03:00',
  expiraEm: '2026-12-21T10:00:00-03:00',
  pacoteDisponivel: true,
} as const

const montados: VueWrapper[] = []

async function montar(escolhido: PedidoDoTitular) {
  const wrapper = mount(PedidoDoTitularGaveta, {
    props: { escolhido, visible: true },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' },
        RouterLink: RouterLinkStub,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

function botao(wrapper: VueWrapper, rotulo: string) {
  const achado = wrapper.findAll('button').find((b) => b.text() === rotulo)
  if (!achado) throw new Error(`sem o botão "${rotulo}"`)
  return achado
}

function erroDaApi(codigo: string, mensagem: string, status = 409) {
  return new ApiError(mensagem, status, undefined, undefined, { codigo, detalhes: {} })
}

beforeEach(() => {
  for (const fn of Object.values(servico)) fn.mockReset()
  pendencias.invalidarPendenciasDoPortal.mockReset()
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
  vi.useRealTimers()
})

describe('PedidoDoTitularGaveta', () => {
  it('gera o pacote e relê a cada 3 s até ficar pronto', async () => {
    vi.useFakeTimers()
    servico.gerarPacoteDoTitular.mockResolvedValue(pedido({ status: 'GERANDO' }))
    servico.lerPedidoDoTitular
      .mockResolvedValueOnce(pedido({ status: 'GERANDO' }))
      .mockResolvedValueOnce(pedido({ ...PRONTO }))
    const wrapper = await montar(pedido())

    await botao(wrapper, 'Gerar pacote').trigger('click')
    await flushPromises()
    expect(servico.gerarPacoteDoTitular).toHaveBeenCalledWith('ped-0001abcd', { parceiroId: 'p1' })
    expect(wrapper.text()).toContain('Gerando o pacote')

    await vi.advanceTimersByTimeAsync(3000)
    expect(servico.lerPedidoDoTitular).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('Gerando o pacote')

    await vi.advanceTimersByTimeAsync(3000)
    expect(servico.lerPedidoDoTitular).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('Pacote pronto')
    expect(wrapper.text()).toContain('0 de 5 baixadas')

    /* Pronto: a gaveta para de reler. */
    await vi.advanceTimersByTimeAsync(9000)
    expect(servico.lerPedidoDoTitular).toHaveBeenCalledTimes(2)
    expect(wrapper.emitted('mudou')).toHaveLength(3)
  })

  it('baixa com o token, salva o ZIP e relê a conta das baixadas', async () => {
    const zip = new Blob(['PK'], { type: 'application/zip' })
    servico.baixarPacoteDoTitular.mockResolvedValue(zip)
    servico.lerPedidoDoTitular.mockResolvedValue(pedido({ ...PRONTO, baixadas: 1 }))
    const wrapper = await montar(pedido({ ...PRONTO }))

    expect(wrapper.text()).toContain('Abra o resumo.html e leia antes de entregar.')
    await botao(wrapper, 'Baixar').trigger('click')
    await flushPromises()

    expect(servico.baixarPacoteDoTitular).toHaveBeenCalledWith('ped-0001abcd', { parceiroId: 'p1' })
    expect(servico.salvarArquivo).toHaveBeenCalledWith(zip, 'dados-do-titular-0001abcd.zip')
    expect(wrapper.text()).toContain('1 de 5 baixadas')
  })

  it('pede o canal antes de registrar a entrega e mostra a frase da API', async () => {
    servico.entregarPacoteDoTitular.mockRejectedValue(
      erroDaApi(
        'EXPORTACAO_NAO_BAIXADA',
        'Baixe o pacote antes de registrar a entrega ao titular.',
      ),
    )
    const wrapper = await montar(pedido({ ...PRONTO }))

    await botao(wrapper, 'Registrar entrega').trigger('click')
    await botao(wrapper, 'Confirmar entrega').trigger('click')
    await flushPromises()
    expect(servico.entregarPacoteDoTitular).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escolha como o pacote foi entregue.')

    wrapper.findComponent(SelectButton).vm.$emit('update:modelValue', 'EM_MAOS')
    await botao(wrapper, 'Confirmar entrega').trigger('click')
    await flushPromises()

    expect(servico.entregarPacoteDoTitular).toHaveBeenCalledWith('ped-0001abcd', 'EM_MAOS', {
      parceiroId: 'p1',
    })
    expect(wrapper.text()).toContain('Baixe o pacote antes de registrar a entrega ao titular.')
    expect(pendencias.invalidarPendenciasDoPortal).not.toHaveBeenCalled()
  })

  it('registra a entrega e encerra o pedido', async () => {
    servico.entregarPacoteDoTitular.mockResolvedValue(
      pedido({
        ...PRONTO,
        status: 'ENTREGUE',
        baixadas: 1,
        entregueEm: '2026-12-15T11:00:00-03:00',
        canalDaEntrega: 'EM_MAOS',
      }),
    )
    const wrapper = await montar(pedido({ ...PRONTO, baixadas: 1 }))

    await botao(wrapper, 'Registrar entrega').trigger('click')
    wrapper.findComponent(SelectButton).vm.$emit('update:modelValue', 'EM_MAOS')
    await botao(wrapper, 'Confirmar entrega').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Entrega registrada. O pedido está encerrado.')
    expect(wrapper.text()).toContain('Em mãos')
    expect(pendencias.invalidarPendenciasDoPortal).toHaveBeenCalledTimes(1)
  })

  it('a recusa com motivo curto volta com a frase da API', async () => {
    servico.recusarPedidoDoTitular.mockRejectedValue(
      erroDaApi(
        'EXPORTACAO_MOTIVO_RECUSA',
        'Escreva o motivo da recusa, com 20 a 1000 caracteres.',
        422,
      ),
    )
    const wrapper = await montar(pedido())

    await botao(wrapper, 'Recusar').trigger('click')
    await wrapper.find('#pt-motivo-recusa').setValue('Curto demais')
    await botao(wrapper, 'Recusar pedido').trigger('click')
    await flushPromises()

    expect(servico.recusarPedidoDoTitular).toHaveBeenCalledWith('ped-0001abcd', 'Curto demais', {
      parceiroId: 'p1',
    })
    expect(wrapper.text()).toContain('Escreva o motivo da recusa, com 20 a 1000 caracteres.')
    expect(wrapper.find('#pt-motivo-recusa').classes()).toContain('p-invalid')
  })

  it('o pacote expirado ou esgotado oferece "Gerar de novo"', async () => {
    const wrapper = await montar(pedido({ ...PRONTO, pacoteDisponivel: false, baixadas: 5 }))

    expect(wrapper.text()).toContain('O pacote não está mais disponível')
    expect(wrapper.findAll('button').some((b) => b.text() === 'Baixar')).toBe(false)
    expect(botao(wrapper, 'Gerar de novo').exists()).toBe(true)
  })

  it('as 5 baixadas feitas oferecem "Gerar de novo" mesmo com pacoteDisponivel ainda true', async () => {
    const wrapper = await montar(pedido({ ...PRONTO, baixadas: 5 }))

    expect(wrapper.text()).toContain('O pacote não está mais disponível')
    expect(wrapper.text()).not.toContain('Abra o resumo.html')
    expect(wrapper.findAll('button').some((b) => b.text() === 'Baixar')).toBe(false)
    expect(botao(wrapper, 'Gerar de novo').exists()).toBe(true)
  })

  it('o 409 do crítico sem contato mostra quantos e um link para cada resultado (PJ-9SZOMI)', async () => {
    servico.gerarPacoteDoTitular.mockRejectedValue(
      new ApiError('Há resultado crítico sem contato.', 409, undefined, 'EXPORTACAO', {
        codigo: 'EXAME_CRITICO_SEM_CONTATO',
        detalhes: { resultados: 2, resultadoIds: ['res-1', 'res-2'] },
      }),
    )
    servico.lerPedidoDoTitular.mockResolvedValue(pedido())
    const wrapper = await montar(pedido())

    await botao(wrapper, 'Gerar pacote').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-criticos-sem-contato]').text()).toContain(
      'Há 2 resultados críticos sem contato com o responsável. Registre o contato antes de gerar o pacote.',
    )
    expect(wrapper.findAllComponents(RouterLinkStub).map((link) => link.props('to'))).toEqual([
      '/clinica/resultados/res-1',
      '/clinica/resultados/res-2',
    ])
  })

  it('a geração que parou no crítico sem contato leva aos pedidos de exame e oferece "Gerar de novo"', async () => {
    const wrapper = await montar(pedido({ geracaoErro: 'CRITICO_SEM_CONTATO' }))

    expect(wrapper.find('[data-criticos-sem-contato]').text()).toContain(
      'Registre o contato e gere o pacote de novo.',
    )
    expect(wrapper.findComponent(RouterLinkStub).props('to')).toEqual({
      path: '/clinica/exames',
      query: { critico: 'SEM_CONTATO' },
    })
    expect(botao(wrapper, 'Gerar de novo').exists()).toBe(true)
  })
})
