/**
 * Configuração do financeiro › Convênios (PJ-1C88SD): a lista com os ativos primeiro, o prazo, a
 * glosa, o CNPJ pontuado e o contato; o vazio que ensina; sem `financeiro.gerir`, sem "Editar". A
 * gaveta manda o CNPJ só com os dígitos, a glosa em pontos-base e, na edição, só o que mudou; o CNPJ
 * que não confere fica na tela; o nome repetido (`FINANCEIRO_NOME_DUPLICADO`) aparece no campo.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import InputMask from 'primevue/inputmask'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import ToastService from 'primevue/toastservice'
import ToggleSwitch from 'primevue/toggleswitch'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { Convenio } from '@/service/parceiro/financeiro-service'

import ConvenioGaveta from '../ConvenioGaveta.vue'
import ConveniosDoFinanceiro from '../ConveniosDoFinanceiro.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  listarConvenios: vi.fn<Servico['listarConvenios']>(),
  criarConvenio: vi.fn<Servico['criarConvenio']>(),
  editarConvenio: vi.fn<Servico['editarConvenio']>(),
}))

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

function convenio(extra: Partial<Convenio> = {}): Convenio {
  return {
    id: 'cv1',
    nome: 'PetPlano',
    ativo: true,
    prazoDias: 30,
    taxaBp: 500,
    documento: '11222333000181',
    contato: 'atendimento@petplano.example',
    ...extra,
  }
}

const global = {
  plugins: [i18n, PrimeVue, ToastService],
  stubs: {
    CadastroGaveta: {
      props: ['titulo'],
      template: '<div><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
    },
  },
}

const montados: VueWrapper[] = []

beforeEach(() => {
  servico.listarConvenios.mockResolvedValue([
    convenio({
      id: 'cv2',
      nome: 'Amigo Pet',
      ativo: false,
      prazoDias: 0,
      taxaBp: 0,
      documento: null,
      contato: null,
    }),
    convenio(),
  ])
})

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
  vi.clearAllMocks()
})

async function tela(podeGerir = true) {
  const wrapper = mount(ConveniosDoFinanceiro, {
    props: { podeGerir },
    global: {
      ...global,
      stubs: {
        ...global.stubs,
        ConvenioGaveta: true,
        UiVazioIlustrado: {
          props: ['titulo', 'texto', 'passos'],
          template:
            '<div class="vazio"><p>{{ titulo }} {{ texto }}</p><button v-for="p in passos.filter((x) => x.acao)" :key="p.id" class="cta" @click="p.acao.aoClicar">{{ p.acao.rotulo }}</button></div>',
        },
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

const texto = (w: { text: () => string }) => w.text().replace(/\s+/g, ' ')

describe('ConveniosDoFinanceiro (a lista)', () => {
  it('lê os ativos e os desativados e mostra os ativos primeiro, com prazo, glosa, CNPJ e contato', async () => {
    const w = await tela()

    expect(servico.listarConvenios).toHaveBeenCalledWith(
      { incluirInativos: true },
      { parceiroId: 'p1' },
    )
    const linhas = w.findAll('[data-convenio]')
    expect(linhas.map((l) => l.attributes('data-convenio'))).toEqual(['cv1', 'cv2'])
    expect(texto(linhas[0]!)).toContain(
      'Paga em 30 dias · glosa prevista de 5,00% · CNPJ 11.222.333/0001-81 · atendimento@petplano.example',
    )
    expect(texto(linhas[1]!)).toContain('Amigo Pet')
    expect(texto(linhas[1]!)).toContain('Paga no mesmo dia · sem glosa prevista')
    expect(linhas[1]!.find('[data-desativado]').text()).toBe('Desativado')
    expect(linhas[0]!.find('[data-desativado]').exists()).toBe(false)
  })

  it('"Editar" abre a gaveta com o convênio', async () => {
    const w = await tela()
    await w.find('[data-convenio="cv1"] [data-editar]').trigger('click')

    const gaveta = w.findComponent(ConvenioGaveta)
    expect(gaveta.props('visible')).toBe(true)
    expect(gaveta.props('convenio')).toMatchObject({ id: 'cv1' })
  })

  it('sem financeiro.gerir, sem "Editar"', async () => {
    const w = await tela(false)

    expect(w.find('[data-editar]').exists()).toBe(false)
  })

  it('sem convênio, o vazio ensina e chama para cadastrar', async () => {
    servico.listarConvenios.mockResolvedValue([])
    const w = await tela()

    expect(w.find('.vazio').text()).toContain('Nenhum convênio cadastrado')
    await w.find('.cta').trigger('click')
    expect(w.findComponent(ConvenioGaveta).props('visible')).toBe(true)
    expect(w.findComponent(ConvenioGaveta).props('convenio')).toBeNull()
  })

  it('a falha ao carregar oferece tentar de novo', async () => {
    servico.listarConvenios.mockRejectedValueOnce(new Error('rede'))
    const w = await tela()

    expect(texto(w)).toContain('Não deu para carregar os convênios.')
    servico.listarConvenios.mockResolvedValueOnce([convenio()])
    await w.find('button').trigger('click')
    await flushPromises()
    expect(w.findAll('[data-convenio]')).toHaveLength(1)
  })
})

async function gaveta(atual: Convenio | null = null) {
  const wrapper = mount(ConvenioGaveta, {
    props: { visible: false, convenio: atual },
    global,
  })
  montados.push(wrapper)
  await wrapper.setProps({ visible: true })
  await flushPromises()
  return wrapper
}

function campoDeTexto(w: VueWrapper, id: string) {
  return w.findAllComponents(InputText).find((c) => c.attributes('id') === id)!
}

function campoDeNumero(w: VueWrapper, id: string) {
  return w.findAllComponents(InputNumber).find((c) => c.props('inputId') === id)!
}

async function salvar(w: VueWrapper) {
  await w.find('form').trigger('submit')
  await flushPromises()
}

describe('ConvenioGaveta', () => {
  it('novo: 30 dias e sem glosa de saída; manda o CNPJ só com os dígitos e a glosa em pontos-base', async () => {
    servico.criarConvenio.mockResolvedValue(convenio())
    const w = await gaveta()

    expect(campoDeNumero(w, 'cv-prazo').props('modelValue')).toBe(30)
    expect(campoDeNumero(w, 'cv-glosa').props('modelValue')).toBe(0)
    await campoDeTexto(w, 'cv-nome').setValue('  PetPlano ')
    w.findComponent(InputMask).vm.$emit('update:modelValue', '11.222.333/0001-81')
    campoDeNumero(w, 'cv-glosa').vm.$emit('update:modelValue', 5)
    await campoDeTexto(w, 'cv-contato').setValue('atendimento@petplano.example')
    await salvar(w)

    expect(servico.criarConvenio).toHaveBeenCalledWith(
      {
        nome: 'PetPlano',
        documento: '11222333000181',
        prazoDias: 30,
        taxaBp: 500,
        contato: 'atendimento@petplano.example',
      },
      { parceiroId: 'p1' },
    )
    expect(w.emitted('salvo')?.[0]).toEqual([convenio()])
  })

  it('sem CNPJ e sem contato, eles não vão', async () => {
    servico.criarConvenio.mockResolvedValue(convenio())
    const w = await gaveta()
    await campoDeTexto(w, 'cv-nome').setValue('PetPlano')
    await salvar(w)

    expect(servico.criarConvenio).toHaveBeenCalledWith(
      { nome: 'PetPlano', prazoDias: 30, taxaBp: 0 },
      { parceiroId: 'p1' },
    )
  })

  it('o nome é obrigatório e o CNPJ que não confere não vai à API', async () => {
    const w = await gaveta()
    w.findComponent(InputMask).vm.$emit('update:modelValue', '11.222.333/0001-80')
    await salvar(w)

    expect(servico.criarConvenio).not.toHaveBeenCalled()
    expect(texto(w)).toContain('Escreva o nome do convênio.')
    expect(texto(w)).toContain('Este CNPJ não confere. Confira os 14 números.')
  })

  it('o nome repetido aparece no campo do nome', async () => {
    servico.criarConvenio.mockRejectedValue(
      new ApiError('Já existe um convênio com este nome.', 409, undefined, undefined, {
        codigo: 'FINANCEIRO_NOME_DUPLICADO',
        detalhes: { recurso: 'convenio' },
      }),
    )
    const w = await gaveta()
    await campoDeTexto(w, 'cv-nome').setValue('PetPlano')
    await salvar(w)

    expect(w.find('[data-nome-duplicado]').text()).toBe('Já existe um convênio com este nome.')
    expect(w.emitted('salvo')).toBeUndefined()

    await campoDeTexto(w, 'cv-nome').setValue('PetPlano Gold')
    expect(w.find('[data-nome-duplicado]').exists()).toBe(false)
  })

  it('editar abre com o que existe e manda só o que mudou', async () => {
    servico.editarConvenio.mockResolvedValue(convenio({ contato: '(11) 4000-1234' }))
    const w = await gaveta(convenio())

    expect(w.find('h2').text()).toBe('Editar o convênio')
    expect(w.findComponent(InputMask).props('modelValue')).toBe('11.222.333/0001-81')
    expect(campoDeNumero(w, 'cv-glosa').props('modelValue')).toBe(5)
    await campoDeTexto(w, 'cv-contato').setValue('(11) 4000-1234')
    await salvar(w)

    expect(servico.editarConvenio).toHaveBeenCalledWith(
      'cv1',
      { contato: '(11) 4000-1234' },
      { parceiroId: 'p1' },
    )
  })

  it('apagar o CNPJ e o contato manda null; desativar manda ativo: false', async () => {
    servico.editarConvenio.mockResolvedValue(convenio({ ativo: false }))
    const w = await gaveta(convenio())
    w.findComponent(InputMask).vm.$emit('update:modelValue', '')
    await campoDeTexto(w, 'cv-contato').setValue('')
    w.findComponent(ToggleSwitch).vm.$emit('update:modelValue', false)
    await salvar(w)

    expect(servico.editarConvenio).toHaveBeenCalledWith(
      'cv1',
      { documento: null, contato: null, ativo: false },
      { parceiroId: 'p1' },
    )
  })

  it('sem mudança, fecha sem pedir nada', async () => {
    const w = await gaveta(convenio())
    await salvar(w)

    expect(servico.editarConvenio).not.toHaveBeenCalled()
    const fechou = w.emitted('update:visible') ?? []
    expect(fechou[fechou.length - 1]).toEqual([false])
  })
})
