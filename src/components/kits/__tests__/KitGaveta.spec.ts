/**
 * A gaveta do kit de prescrição (PJ-4F5HPF): o remédio sem campo de dose (só o ponto da faixa), o
 * corpo que vai à API, o item que saiu do catálogo marcado, o 409 PROTOCOLO_ALTERADO que relê o kit
 * e o item que a API aponta pelo `campo`.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import AutoComplete from 'primevue/autocomplete'
import PrimeVue from 'primevue/config'
import Select from 'primevue/select'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { Kit, ResumoDoKit } from '@/service/parceiro/protocolos-service'

import KitGaveta from '../KitGaveta.vue'

type Servico = typeof import('@/service/parceiro/protocolos-service')
type Catalogos = typeof import('@/service/parceiro/catalogos-service')

const servico = vi.hoisted(() => ({
  criarKit: vi.fn<Servico['criarKit']>(),
  editarKit: vi.fn<Servico['editarKit']>(),
  obterKit: vi.fn<Servico['obterKit']>(),
}))
const catalogos = vi.hoisted(() => ({
  buscarMedicamentos: vi.fn<Catalogos['buscarMedicamentos']>(),
  lerPacote: vi.fn<Catalogos['lerPacote']>(),
}))

vi.mock('@/service/parceiro/protocolos-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/service/parceiro/catalogos-service', async (importOriginal) => ({
  ...(await importOriginal<Catalogos>()),
  ...catalogos,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))

i18n.global.locale.value = 'pt'

const TRAMADOL = {
  id: 'med-tramadol',
  nome: 'Tramadol 50 mg/mL',
  principioAtivo: 'tramadol',
  apresentacao: 'Solução 50 mg/mL',
  viasPermitidas: ['ORAL', 'SUBCUTANEA'],
} as unknown as Awaited<ReturnType<Catalogos['buscarMedicamentos']>>[number]

const RESUMO: ResumoDoKit = {
  id: 'k1',
  escopo: 'CLINICA',
  nome: 'Gastroenterite aguda',
  indicacao: null,
  especies: [],
  ordem: 1,
  versao: 2,
  totalDeItens: 2,
  medicamentos: 1,
  exames: 1,
  orientacoes: 0,
  arquivadoEm: null,
  atualizadoEm: '2026-12-17T10:00:00-03:00',
}

function kit(extra: Partial<Kit> = {}): Kit {
  return {
    ...RESUMO,
    itens: [
      {
        id: 'i1',
        ordem: 1,
        tipo: 'MEDICAMENTO',
        medicamento: {
          id: 'med-velho',
          nome: 'Metronidazol 250 mg',
          apresentacao: 'Comprimido 250 mg',
          unidade: 'COMPRIMIDO',
          disponivel: false,
        },
        via: 'ORAL',
        frequenciaHoras: 12,
        duracaoDias: 5,
        reavaliarEmDias: null,
        pontoDaFaixa: 'MEIO',
        instrucoes: 'Com comida',
        critico: true,
        exame: null,
        orientacao: null,
      },
      {
        id: 'i2',
        ordem: 2,
        tipo: 'EXAME',
        medicamento: null,
        via: null,
        frequenciaHoras: null,
        duracaoDias: null,
        reavaliarEmDias: null,
        pontoDaFaixa: null,
        instrucoes: null,
        critico: false,
        exame: { id: 'ex-hemograma', nome: 'Hemograma', disponivel: true },
        orientacao: null,
      },
    ],
    ...extra,
  }
}

const montados: VueWrapper[] = []

async function montar(resumo: ResumoDoKit | null) {
  const wrapper = mount(KitGaveta, {
    props: { escopo: 'CLINICA', kit: resumo, visible: false },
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
  for (const fn of [...Object.values(servico), ...Object.values(catalogos)]) fn.mockReset()
  catalogos.lerPacote.mockResolvedValue({
    exames: [
      {
        id: 'ex-hemograma',
        nome: 'Hemograma',
        origem: 'GLOBAL',
        grupo: 'LABORATORIO',
        ativo: true,
      },
    ],
  } as unknown as Awaited<ReturnType<Catalogos['lerPacote']>>)
  catalogos.buscarMedicamentos.mockResolvedValue([TRAMADOL])
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
})

describe('KitGaveta', () => {
  it('o remédio não tem campo de dose: só via, frequência, dias e o ponto da faixa', async () => {
    const wrapper = await montar(null)
    const texto = wrapper.text()

    expect(wrapper.find('[data-item="MEDICAMENTO"]').exists()).toBe(true)
    expect(texto).toContain('Ponto da faixa do bulário')
    expect(texto).toContain('Início da faixa')
    expect(texto).not.toMatch(/mg\/kg|Quantidade|Dose por/i)
    expect(
      wrapper.findAll('input').some((campo) => /mg|dose/i.test(campo.attributes('id') ?? '')),
    ).toBe(false)
  })

  it('cria com o corpo do contrato: o remédio do bulário, o exame e a orientação', async () => {
    servico.criarKit.mockImplementation(async (_escopo, corpo) => ({ ...kit(), ...corpo }) as Kit)
    const wrapper = await montar(null)

    await wrapper.find('#kg-nome').setValue('Gastroenterite aguda')
    wrapper.findComponent(AutoComplete).vm.$emit('option-select', { value: TRAMADOL })
    await flushPromises()
    wrapper.findAllComponents(Select)[0]!.vm.$emit('update:modelValue', 'ORAL')
    await botao(wrapper, 'Adicionar exame').trigger('click')
    wrapper.findAllComponents(Select).slice(-1)[0]!.vm.$emit('update:modelValue', 'ex-hemograma')
    await botao(wrapper, 'Adicionar orientação').trigger('click')
    await wrapper.find('textarea[id^="kg-orientacao-"]').setValue('Água fresca à vontade.')
    await salvar(wrapper)

    expect(servico.criarKit).toHaveBeenCalledTimes(1)
    const [escopo, corpo, chave] = servico.criarKit.mock.calls[0]!
    expect(escopo).toBe('CLINICA')
    expect(chave).toEqual(expect.any(String))
    expect(corpo).toEqual({
      nome: 'Gastroenterite aguda',
      indicacao: null,
      especies: [],
      itens: [
        {
          tipo: 'MEDICAMENTO',
          medicamentoId: 'med-tramadol',
          via: 'ORAL',
          frequenciaHoras: 12,
          duracaoDias: 7,
          pontoDaFaixa: 'INICIO',
          instrucoes: null,
          critico: false,
        },
        { tipo: 'EXAME', exameId: 'ex-hemograma' },
        { tipo: 'ORIENTACAO', orientacao: 'Água fresca à vontade.' },
      ],
    })
  })

  it('não salva sem a via e diz o que falta no item', async () => {
    const wrapper = await montar(null)

    await wrapper.find('#kg-nome').setValue('Sem via')
    await salvar(wrapper)

    expect(servico.criarKit).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escolha o remédio no bulário.')
  })

  it('edita com a versão do kit lido e marca o remédio que saiu do catálogo', async () => {
    servico.obterKit.mockResolvedValue(kit())
    servico.editarKit.mockResolvedValue(kit({ versao: 3 }))
    const wrapper = await montar(RESUMO)

    expect(servico.obterKit).toHaveBeenCalledWith('CLINICA', 'k1', { parceiroId: 'p1' })
    expect(wrapper.find('[data-saiu]').text()).toContain('Saiu do catálogo')
    expect(wrapper.text()).toContain('Metronidazol 250 mg')

    await wrapper.find('#kg-nome').setValue('Gastroenterite aguda no cão')
    await salvar(wrapper)

    const [, id, corpo] = servico.editarKit.mock.calls[0]!
    expect(id).toBe('k1')
    expect(corpo).toMatchObject({ versao: 2, nome: 'Gastroenterite aguda no cão' })
    expect(corpo.itens?.[0]).toEqual({
      tipo: 'MEDICAMENTO',
      medicamentoId: 'med-velho',
      via: 'ORAL',
      frequenciaHoras: 12,
      duracaoDias: 5,
      pontoDaFaixa: 'MEIO',
      instrucoes: 'Com comida',
      critico: true,
    })
    expect(wrapper.emitted('salvou')).toHaveLength(1)
  })

  it('o 409 PROTOCOLO_ALTERADO mostra a frase da API e relê o kit', async () => {
    servico.obterKit.mockResolvedValueOnce(kit())
    servico.obterKit.mockResolvedValueOnce(kit({ nome: 'Nome da outra aba', versao: 3 }))
    servico.editarKit.mockRejectedValue(
      new ApiError('Este kit foi alterado por outra pessoa.', 409, 'Conflict', undefined, {
        codigo: 'PROTOCOLO_ALTERADO',
        detalhes: { versaoAtual: 3 },
      }),
    )
    const wrapper = await montar(RESUMO)

    await wrapper.find('#kg-nome').setValue('Nome desta aba')
    await salvar(wrapper)

    expect(servico.obterKit).toHaveBeenCalledTimes(2)
    expect(wrapper.emitted('mudou')).toHaveLength(1)
    expect(wrapper.text()).toContain('Este kit foi alterado por outra pessoa.')
    expect(wrapper.text()).toContain('A gaveta já mostra a versão atual')
    expect((wrapper.find('#kg-nome').element as HTMLInputElement).value).toBe('Nome da outra aba')
  })

  it('o item que a API aponta pelo campo ganha a marca', async () => {
    servico.obterKit.mockResolvedValue(kit())
    servico.editarKit.mockRejectedValue(
      new ApiError('Via não permitida.', 400, 'Bad Request', undefined, {
        codigo: 'PROTOCOLO_INVALIDO',
        detalhes: { campo: 'itens.1.exameId' },
      }),
    )
    const wrapper = await montar(RESUMO)

    await salvar(wrapper)

    const itens = wrapper.findAll('.kg__item')
    expect(itens[1]!.classes()).toContain('kg__item--apontado')
    expect(itens[0]!.classes()).not.toContain('kg__item--apontado')
  })
})
