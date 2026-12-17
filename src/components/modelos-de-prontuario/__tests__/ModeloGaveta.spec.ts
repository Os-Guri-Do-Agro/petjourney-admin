/**
 * A gaveta do modelo de prontuário (PJ-3W5DE8): o corpo que vai à API (só o que vale para o tipo da
 * pergunta), o aviso da cópia do responsável por parte, o 409 MODELO_ALTERADO que relê o modelo, a
 * pergunta que a API aponta pelo `campo` e o nome em uso no campo do nome.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import Select from 'primevue/select'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type {
  ModeloDeProntuario,
  ResumoDoModelo,
} from '@/service/parceiro/modelos-de-prontuario-service'

import ModeloGaveta from '../ModeloGaveta.vue'

type Servico = typeof import('@/service/parceiro/modelos-de-prontuario-service')

const servico = vi.hoisted(() => ({
  criarModelo: vi.fn<Servico['criarModelo']>(),
  editarModelo: vi.fn<Servico['editarModelo']>(),
  obterModelo: vi.fn<Servico['obterModelo']>(),
}))

vi.mock('@/service/parceiro/modelos-de-prontuario-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))

i18n.global.locale.value = 'pt'

const RESUMO: ResumoDoModelo = {
  id: 'm1',
  escopo: 'CLINICA',
  secao: 'EXAME_FISICO',
  nome: 'Exame padrão',
  especies: [],
  ordem: 1,
  versao: 2,
  temTexto: true,
  totalDeCampos: 1,
  camposObrigatorios: 1,
  inicial: false,
  arquivadoEm: null,
  atualizadoEm: '2026-12-17T10:00:00-03:00',
}

function modelo(extra: Partial<ModeloDeProntuario> = {}): ModeloDeProntuario {
  return {
    ...RESUMO,
    texto: 'Animal alerta.',
    campos: [
      {
        id: 'c1',
        ordem: 1,
        rotulo: 'Temperatura',
        tipo: 'NUMERO',
        obrigatorio: true,
        ajuda: null,
        unidade: '°C',
        minimo: 30,
        maximo: 45,
        referenciaMinima: 37.5,
        referenciaMaxima: 39.2,
        casasDecimais: 1,
        opcoes: [],
      },
    ],
    ...extra,
  }
}

const montados: VueWrapper[] = []

async function montar(resumo: ResumoDoModelo | null, secaoInicial = 'ANAMNESE' as const) {
  const wrapper = mount(ModeloGaveta, {
    props: { escopo: 'CLINICA', modelo: resumo, secaoInicial, visible: false },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
    },
  })
  montados.push(wrapper)
  await wrapper.setProps({ visible: true })
  await flushPromises()
  return wrapper
}

function botao(wrapper: VueWrapper, rotulo: string) {
  const achado = wrapper
    .findAll('button')
    .find((b) => b.text() === rotulo || b.attributes('aria-label') === rotulo)
  if (!achado) throw new Error(`sem o botão "${rotulo}"`)
  return achado
}

async function salvar(wrapper: VueWrapper) {
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

beforeEach(() => {
  for (const fn of Object.values(servico)) fn.mockReset()
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
})

describe('ModeloGaveta', () => {
  it('cria na parte da lista com só o que vale para o tipo de cada pergunta', async () => {
    servico.criarModelo.mockImplementation(async () => modelo())
    const wrapper = await montar(null)

    expect(wrapper.find('[data-aviso-copia]').text()).toContain(
      'aparecem só as respostas de anamnese do tipo número, sim/não, escolha e data',
    )
    await wrapper.find('#mg-nome').setValue('Consulta de pele')
    await botao(wrapper, 'Adicionar pergunta').trigger('click')
    await wrapper.find('input[id^="mg-rotulo-"]').setValue('Prurido')
    /* Escolha única com duas opções. */
    wrapper.findAllComponents(Select)[0]!.vm.$emit('update:modelValue', 'ESCOLHA_UNICA')
    await flushPromises()
    const opcoes = wrapper.findAll('.mg__opcao input')
    await opcoes[0]!.setValue('Leve')
    await opcoes[1]!.setValue('Intenso')
    await salvar(wrapper)

    expect(servico.criarModelo).toHaveBeenCalledTimes(1)
    const [escopo, corpo, chave] = servico.criarModelo.mock.calls[0]!
    expect(escopo).toBe('CLINICA')
    expect(chave).toEqual(expect.any(String))
    expect(corpo).toEqual({
      secao: 'ANAMNESE',
      nome: 'Consulta de pele',
      texto: null,
      especies: [],
      campos: [
        {
          rotulo: 'Prurido',
          tipo: 'ESCOLHA_UNICA',
          obrigatorio: false,
          ajuda: null,
          opcoes: ['Leve', 'Intenso'],
        },
      ],
    })
  })

  it('não deixa salvar com opções repetidas (sem diferenciar acento e maiúscula)', async () => {
    const wrapper = await montar(null)

    await wrapper.find('#mg-nome').setValue('Pele')
    await botao(wrapper, 'Adicionar pergunta').trigger('click')
    await wrapper.find('input[id^="mg-rotulo-"]').setValue('Lesão')
    wrapper.findAllComponents(Select)[0]!.vm.$emit('update:modelValue', 'ESCOLHA_MULTIPLA')
    await flushPromises()
    const opcoes = wrapper.findAll('.mg__opcao input')
    await opcoes[0]!.setValue('Pápula')
    await opcoes[1]!.setValue('papula')
    await salvar(wrapper)

    expect(servico.criarModelo).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Há opções repetidas.')
  })

  it('edita com a versão e a lista inteira de perguntas; no exame, o aviso da cópia é outro', async () => {
    servico.obterModelo.mockResolvedValue(modelo())
    servico.editarModelo.mockResolvedValue(modelo({ versao: 3 }))
    const wrapper = await montar(RESUMO)

    expect(wrapper.find('[data-parte-fixa]').text()).toContain('Exame físico')
    expect(wrapper.find('[data-aviso-copia]').text()).toBe(
      'As respostas desta parte não vão para a cópia do responsável.',
    )
    await salvar(wrapper)

    const [, id, corpo] = servico.editarModelo.mock.calls[0]!
    expect(id).toBe('m1')
    expect(corpo).toEqual({
      versao: 2,
      nome: 'Exame padrão',
      texto: 'Animal alerta.',
      especies: [],
      campos: [
        {
          rotulo: 'Temperatura',
          tipo: 'NUMERO',
          obrigatorio: true,
          ajuda: null,
          unidade: '°C',
          minimo: 30,
          maximo: 45,
          referenciaMinima: 37.5,
          referenciaMaxima: 39.2,
          casasDecimais: 1,
        },
      ],
    })
    expect(wrapper.emitted('salvou')).toHaveLength(1)
  })

  it('409 MODELO_ALTERADO relê o modelo e mostra a frase da API', async () => {
    servico.obterModelo.mockResolvedValue(modelo())
    servico.editarModelo.mockRejectedValue(
      new ApiError('Este modelo foi alterado por outra pessoa.', 409, 'Conflict', undefined, {
        codigo: 'MODELO_ALTERADO',
        detalhes: { versaoAtual: 3 },
      }),
    )
    const wrapper = await montar(RESUMO)
    await salvar(wrapper)

    expect(servico.obterModelo).toHaveBeenCalledTimes(2)
    expect(wrapper.emitted('mudou')).toHaveLength(1)
    expect(wrapper.text()).toContain('Este modelo foi alterado por outra pessoa.')
    expect(wrapper.text()).toContain('A gaveta já mostra a versão atual')
  })

  it('MODELO_INVALIDO aponta a pergunta do `campo`; o nome em uso vai para o nome', async () => {
    servico.obterModelo.mockResolvedValue(modelo())
    servico.editarModelo.mockRejectedValueOnce(
      new ApiError('Unidade só vale para número.', 400, 'Bad Request', undefined, {
        codigo: 'MODELO_INVALIDO',
        detalhes: { reason: 'SO_NO_NUMERO', campo: 'campos.0.unidade' },
      }),
    )
    const wrapper = await montar(RESUMO)
    await salvar(wrapper)

    expect(wrapper.find('[data-apontado]').text()).toBe('Unidade só vale para número.')
    expect(wrapper.find('.mg__campo--apontado').exists()).toBe(true)
    expect(wrapper.find('input[id^="mg-unidade-"]').classes()).toContain('p-invalid')

    servico.editarModelo.mockRejectedValueOnce(
      new ApiError('Já existe um modelo com esse nome.', 409, 'Conflict', undefined, {
        codigo: 'MODELO_NOME_EM_USO',
      }),
    )
    await salvar(wrapper)

    expect(wrapper.find('[data-apontado]').exists()).toBe(false)
    expect(wrapper.find('#mg-nome').classes()).toContain('p-invalid')
    expect(wrapper.text()).toContain('Já existe um modelo com esse nome.')
  })
})
