/**
 * A emergência avulsa (PJ-0S45CJ): salva só com a espécie e a queixa; a chave nasce ao abrir e se
 * repete no reenvio (o clique duplo não cria duas); sem quem atender, o 422 pergunta e reenvia; sem
 * `paciente.escrever`, só o paciente da casa.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import Select from 'primevue/select'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { EmergenciaCriada } from '@/service/parceiro/triagem-service'

import EmergenciaGaveta from '../EmergenciaGaveta.vue'

type Servico = typeof import('@/service/parceiro/triagem-service')

const servico = vi.hoisted(() => ({
  abrirEmergencia: vi.fn<Servico['abrirEmergencia']>(),
}))

const loja = vi.hoisted(() => ({
  permissoes: new Set<string>(),
  temPermissao(permissao: string) {
    return this.permissoes.has(permissao)
  },
}))

vi.mock('@/service/parceiro/triagem-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/service/parceiro/pacientes-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/service/parceiro/pacientes-service')>()),
  listarPacientes: vi.fn<() => Promise<{ itens: never[]; proximoCursor: null }>>(async () => ({
    itens: [],
    proximoCursor: null,
  })),
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))
vi.mock('@/stores/parceiro', () => ({ useParceiroStore: () => loja }))

i18n.global.locale.value = 'pt'

const CRIADA = { id: 'ag9', pacienteId: 'pac9' } as EmergenciaCriada

const montados: VueWrapper[] = []

async function montar() {
  const wrapper = mount(EmergenciaGaveta, {
    props: { visible: true },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

async function especie(wrapper: VueWrapper, valor: string) {
  wrapper.findComponent(Select).vm.$emit('update:modelValue', valor)
  await flushPromises()
}

async function abrir(wrapper: VueWrapper) {
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

beforeEach(() => {
  servico.abrirEmergencia.mockReset()
  loja.permissoes = new Set(['agenda.ler', 'agenda.escrever', 'paciente.escrever'])
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
})

describe('a emergência avulsa', () => {
  it('abre só com a espécie e a queixa, com a chave da abertura', async () => {
    servico.abrirEmergencia.mockResolvedValue(CRIADA)
    const wrapper = await montar()
    await especie(wrapper, 'CACHORRO')
    await wrapper.find('[data-queixa]').setValue('cão grande, atropelado')
    await abrir(wrapper)

    expect(servico.abrirEmergencia).toHaveBeenCalledTimes(1)
    const [corpo, chave, params] = servico.abrirEmergencia.mock.calls[0]!
    expect(corpo).toEqual({
      paciente: { especie: 'CACHORRO' },
      queixa: 'cão grande, atropelado',
    })
    expect(chave).toMatch(/^[0-9a-f-]{36}$/)
    expect(params).toEqual({ parceiroId: 'p1' })
    expect(wrapper.emitted('criada')?.[0]).toEqual([CRIADA])
    const fechar = wrapper.emitted('update:visible') ?? []
    expect(fechar[fechar.length - 1]).toEqual([false])
  })

  it('sem a espécie não envia e diz o que falta', async () => {
    const wrapper = await montar()
    await abrir(wrapper)
    expect(servico.abrirEmergencia).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escolha a espécie.')
  })

  it('o clique duplo envia uma vez, e o reenvio depois da falha usa a mesma chave', async () => {
    let falhar!: (motivo: unknown) => void
    servico.abrirEmergencia.mockImplementationOnce(
      () => new Promise((_, rejeitar) => (falhar = rejeitar)),
    )
    const wrapper = await montar()
    await especie(wrapper, 'GATO')

    await wrapper.find('form').trigger('submit')
    await wrapper.find('form').trigger('submit')
    expect(servico.abrirEmergencia).toHaveBeenCalledTimes(1)

    falhar(new Error('A conexão caiu.'))
    await flushPromises()
    expect(wrapper.find('[role="alert"]').text()).toContain('A conexão caiu.')

    servico.abrirEmergencia.mockResolvedValue(CRIADA)
    await abrir(wrapper)
    expect(servico.abrirEmergencia).toHaveBeenCalledTimes(2)
    expect(servico.abrirEmergencia.mock.calls[1]![1]).toBe(
      servico.abrirEmergencia.mock.calls[0]![1],
    )
  })

  it('sem quem atender, pergunta e reenvia com o escolhido e a mesma chave', async () => {
    servico.abrirEmergencia.mockRejectedValueOnce(
      new ApiError('Diga quem atende.', 422, undefined, undefined, {
        codigo: 'TRIAGEM_SEM_PROFISSIONAL',
        detalhes: {
          candidatos: [
            { id: 'pr1', nome: 'Dra. Helena' },
            { id: 'pr2', nome: 'Dr. Caio' },
          ],
        },
      }),
    )
    const wrapper = await montar()
    await especie(wrapper, 'AVE')
    await abrir(wrapper)

    const quem = wrapper.find('[data-quem-atende]')
    expect(quem.text()).toContain('Dra. Helena')
    expect(quem.text()).toContain('Dr. Caio')

    await abrir(wrapper)
    expect(servico.abrirEmergencia).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('Escolha quem atende.')

    servico.abrirEmergencia.mockResolvedValue(CRIADA)
    await wrapper.find('#emergencia-prof-pr2').trigger('change')
    await abrir(wrapper)
    expect(servico.abrirEmergencia).toHaveBeenCalledTimes(2)
    const [corpo, chave] = servico.abrirEmergencia.mock.calls[1]!
    expect(corpo).toEqual({ paciente: { especie: 'AVE' }, profissionalId: 'pr2' })
    expect(chave).toBe(servico.abrirEmergencia.mock.calls[0]![1])
  })

  it('o limite de emergências mostra a frase da API', async () => {
    servico.abrirEmergencia.mockRejectedValue(
      new ApiError(
        'Muitas emergências nesta hora. Tente em 10 minutos.',
        429,
        undefined,
        undefined,
        {
          codigo: 'TRIAGEM_TAXA_EXCEDIDA',
        },
      ),
    )
    const wrapper = await montar()
    await especie(wrapper, 'COELHO')
    await abrir(wrapper)
    expect(wrapper.find('[role="alert"]').text()).toContain('Muitas emergências nesta hora.')
    expect(wrapper.emitted('criada')).toBeUndefined()
  })

  it('sem paciente.escrever, só o paciente da casa', async () => {
    loja.permissoes.delete('paciente.escrever')
    const wrapper = await montar()
    expect(wrapper.find('[data-animal]').exists()).toBe(false)
    expect(wrapper.find('#emergencia-paciente').exists()).toBe(true)
    expect(wrapper.find('[data-especie]').exists()).toBe(false)
    await abrir(wrapper)
    expect(servico.abrirEmergencia).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escolha o paciente.')
  })
})
