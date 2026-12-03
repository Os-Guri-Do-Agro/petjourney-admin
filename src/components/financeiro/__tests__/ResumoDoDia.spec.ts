/**
 * Financeiro › Resumo do dia (PJ-7Z2UJE): sem dia, a API usa hoje e a tela guarda esse "hoje";
 * os números vêm como a API manda (o recebido já sem estornos) com o total; "Dia anterior" pede o
 * dia de antes e "Próximo dia" fica travado em hoje.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { ResumoDoDia as Resumo } from '@/service/parceiro/financeiro-service'

import ResumoDoDia from '../ResumoDoDia.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({ obterResumoDoDia: vi.fn<Servico['obterResumoDoDia']>() }))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }), store: {} }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

function resumo(extra: Partial<Resumo> = {}): Resumo {
  return {
    dia: '2026-12-02',
    contasFechadas: 15,
    receitaCentavos: 155000,
    ticketMedioCentavos: 10333,
    recebidoPorForma: [
      { forma: 'DINHEIRO', valorCentavos: 72000, quantidade: 13 },
      { forma: 'PIX', valorCentavos: 49000, quantidade: 12 },
    ],
    entradasCentavos: 151000,
    saidasCentavos: 28000,
    contasAbertas: 16,
    saldoDasAbertasCentavos: 107000,
    aReceberNoDiaCentavos: 0,
    emAtrasoCentavos: 5000,
    caixasAbertos: 0,
    caixasParaConferir: 3,
    ...extra,
  }
}

const UiPaginaFalsa = {
  props: ['carregando', 'erro', 'resumo'],
  template: '<div><slot /></div>',
}

const montados: VueWrapper[] = []

async function montar() {
  const wrapper = mount(ResumoDoDia, {
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        UiPagina: UiPaginaFalsa,
        RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()

  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  servico.obterResumoDoDia.mockImplementation(async (dia) =>
    dia === '2026-12-01'
      ? resumo({
          dia: '2026-12-01',
          contasFechadas: 1,
          receitaCentavos: 17000,
          recebidoPorForma: [],
        })
      : resumo(),
  )
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('Resumo do dia', () => {
  it('sem dia, pede hoje e mostra a receita, o recebido com o total e o livro', async () => {
    const wrapper = await montar()

    expect(servico.obterResumoDoDia).toHaveBeenCalledWith(null, { parceiroId: 'p1' })
    expect(wrapper.find('[data-dia]').text()).toBe('Quarta-feira, 2 de dezembro de 2026')
    const receita = wrapper.find('[data-receita]').text()
    expect(receita).toMatch(/R\$\s1\.550,00/)
    expect(receita).toContain('15 contas fechadas')
    expect(receita).toMatch(/ticket médio R\$\s103,33/)
    expect(wrapper.find('[data-formas]').text()).toMatch(/Total recebido\s*R\$\s1\.210,00/)
    expect(wrapper.find('[data-livro]').text()).toMatch(/Saldo do dia\s*R\$\s1\.230,00/)
    expect(wrapper.find('[data-agora]').text()).toContain('3 para conferir')
  })

  it('"Dia anterior" pede o dia de antes; em hoje, "Próximo dia" fica travado', async () => {
    const wrapper = await montar()

    expect(wrapper.find('[data-proximo-dia]').attributes('disabled')).toBeDefined()
    await wrapper.find('[data-dia-anterior]').trigger('click')
    await flushPromises()

    expect(servico.obterResumoDoDia).toHaveBeenLastCalledWith('2026-12-01', { parceiroId: 'p1' })
    expect(wrapper.find('[data-dia]').text()).toBe('Terça-feira, 1 de dezembro de 2026')
    expect(wrapper.find('[data-receita]').text()).toContain('1 conta fechada')
    expect(wrapper.find('[data-formas]').text()).toContain('Nenhum pagamento neste dia.')
    expect(wrapper.find('[data-proximo-dia]').attributes('disabled')).toBeUndefined()
  })
})
