/**
 * Aplicar o kit no atendimento (PJ-73729J): a escolha só com os kits da espécie e o já aplicado
 * marcado; a prévia com a quantidade e o mg real; o aplicar que manda a `chaveDaPrevia` e só as
 * confirmações pedidas (nunca um "confirmar tudo"); o 409 que aponta o item sem mudar nada; a
 * prévia desatualizada lida de novo; o peso que falta; e o pedido de exame só com exame pronto.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type {
  ItemDaPrevia,
  KitAplicado,
  PreviaDoKit,
  ResumoDoKit,
} from '@/service/parceiro/protocolos-service'

import AplicarKitGaveta from '../AplicarKitGaveta.vue'

type Servico = typeof import('@/service/parceiro/protocolos-service')

const servico = vi.hoisted(() => ({
  kitsDoAtendimento: vi.fn<Servico['kitsDoAtendimento']>(),
  previaDoKit: vi.fn<Servico['previaDoKit']>(),
  aplicarKit: vi.fn<Servico['aplicarKit']>(),
  kitNoAtendimento: vi.fn<Servico['kitNoAtendimento']>(),
}))

vi.mock('@/service/parceiro/protocolos-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))

i18n.global.locale.value = 'pt'

const RESUMO: ResumoDoKit = {
  id: 'k1',
  escopo: 'CLINICA',
  nome: 'Gastroenterite aguda',
  indicacao: 'Vômito há menos de 3 dias',
  especies: ['GATO', 'CACHORRO'],
  ordem: 1,
  versao: 3,
  totalDeItens: 3,
  medicamentos: 1,
  exames: 1,
  orientacoes: 1,
  arquivadoEm: null,
  atualizadoEm: '2026-12-17T10:00:00-03:00',
}

function item(extra: Partial<ItemDaPrevia>): ItemDaPrevia {
  return {
    itemId: 'i1',
    ordem: 1,
    tipo: 'MEDICAMENTO',
    nome: 'Metronidazol 250 mg',
    situacao: 'PRONTO',
    motivo: null,
    confirmacoes: [],
    via: 'ORAL',
    frequenciaHoras: 12,
    duracaoDias: 5,
    reavaliarEmDias: null,
    instrucoes: 'Dar junto com a comida.',
    orientacao: null,
    critico: true,
    dose: null,
    avisos: [],
    detalhes: null,
    exame: null,
    ...extra,
  }
}

/* O caso do smoke (guia 4.6): metronidazol 32 mg no gato de 3,2 kg vira 1/4 de 250 mg, 62,5 mg. */
const REMEDIO_DO_GATO = item({
  situacao: 'EXIGE_CONFIRMACAO',
  confirmacoes: ['DOSE_ARREDONDADA', 'FORA_DA_FAIXA'],
  dose: {
    origem: 'FAIXA',
    pontoDaFaixa: 'INICIO',
    faixa: { mgKgMin: 10, mgKgMax: 15, origem: 'ESPECIE' },
    mgPorKg: 10,
    mgPorAdministracao: 32,
    quantidade: 0.25,
    unidade: 'COMPRIMIDO',
    fracao: 'QUARTO',
    mgReal: 62.5,
    aproximado: true,
  },
})

const EXAME = item({
  itemId: 'i2',
  ordem: 2,
  tipo: 'EXAME',
  nome: 'Hemograma',
  via: null,
  frequenciaHoras: null,
  duracaoDias: null,
  instrucoes: null,
  critico: false,
  exame: { exameId: 'ex-h', nome: 'Hemograma completo', grupo: 'LABORATORIO', parametros: 12 },
})

const ORIENTACAO = item({
  itemId: 'i3',
  ordem: 3,
  tipo: 'ORIENTACAO',
  nome: null,
  via: null,
  frequenciaHoras: null,
  duracaoDias: null,
  instrucoes: null,
  critico: false,
  orientacao: 'Água fresca à vontade e comida leve.',
})

function previa(extra: Partial<PreviaDoKit> = {}): PreviaDoKit {
  return {
    protocoloId: 'k1',
    nome: 'Gastroenterite aguda',
    versaoDoProtocolo: 3,
    chaveDaPrevia: 'chave-1',
    atendimentoId: 'at1',
    versaoDoAtendimento: 7,
    especie: 'GATO',
    peso: { kg: 3.2, origem: 'CADASTRO' },
    itens: [REMEDIO_DO_GATO, EXAME, ORIENTACAO],
    prontoParaAplicar: false,
    ...extra,
  }
}

const montados: VueWrapper[] = []

async function montar() {
  const wrapper = mount(AplicarKitGaveta, {
    props: {
      atendimentoId: 'at1',
      paciente: { nome: 'Mingau', especie: 'GATO' },
      dispositivoId: 'aba-1',
      versao: () => 7,
      esperarGravar: () => Promise.resolve(true),
      visible: false,
    },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' },
        RouterLink: { template: '<a><slot /></a>' },
      },
    },
  })
  montados.push(wrapper)
  await wrapper.setProps({ visible: true })
  await flushPromises()
  return wrapper
}

async function abrirPrevia(wrapper: VueWrapper) {
  await wrapper.find('[data-kit="k1"]').trigger('click')
  await flushPromises()
}

async function aplicar(wrapper: VueWrapper) {
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

function corpoDoAplicar(chamada = 0) {
  return servico.aplicarKit.mock.calls[chamada]![2]
}

async function marcar(wrapper: VueWrapper, id: string) {
  await wrapper.find(`input[id="${id}"]`).setValue(true)
}

const APLICADO = {
  id: 'at1',
  versao: 8,
  lock: null,
  orientacoesAnexadas: true,
  aplicacao: { nome: 'Gastroenterite aguda', itensAplicados: 3, itensDeixados: 0, itens: [] },
} as unknown as KitAplicado

function falha(codigo: string, mensagem: string, extras: Record<string, unknown> = {}) {
  return new ApiError(mensagem, 409, 'Conflict', undefined, { codigo, detalhes: extras })
}

beforeEach(() => {
  for (const fn of Object.values(servico)) fn.mockReset()
  servico.kitsDoAtendimento.mockResolvedValue({
    especie: 'GATO',
    clinica: [RESUMO],
    pessoais: [{ ...RESUMO, id: 'k2', escopo: 'PESSOAL', nome: 'Otite' }],
    jaAplicados: ['k2'],
  })
  servico.previaDoKit.mockResolvedValue(previa())
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
})

describe('AplicarKitGaveta', () => {
  it('a escolha mostra os kits da clínica e os seus, com o já aplicado marcado', async () => {
    const wrapper = await montar()

    expect(servico.kitsDoAtendimento).toHaveBeenCalledWith('at1', { parceiroId: 'p1' })
    expect(wrapper.text()).toContain('Kits da clínica')
    expect(wrapper.text()).toContain('Meus kits')
    expect(wrapper.find('[data-kit="k1"] [data-aplicado]').exists()).toBe(false)
    expect(wrapper.find('[data-kit="k2"] [data-aplicado]').exists()).toBe(true)
  })

  it('a prévia mostra a quantidade com o mg real, o exame e a orientação como o responsável lê', async () => {
    const wrapper = await montar()
    await abrirPrevia(wrapper)

    expect(servico.previaDoKit).toHaveBeenCalledWith('at1', 'k1', null, { parceiroId: 'p1' })
    const dose = wrapper.find('[data-item="i1"] [data-dose]').text()
    expect(dose).toContain('¼ comprimido')
    expect(wrapper.find('[data-item="i1"] [data-mg-real]').text()).toContain('62,5 mg')
    expect(wrapper.text()).toContain('3,2 kg × 10 mg/kg = 32 mg')
    expect(wrapper.text()).toContain('Dar junto com a comida.')
    expect(wrapper.text()).toContain('Vai ao pedido de exame como Hemograma completo')
    expect(wrapper.text()).toContain('resultado estruturado, com 12 parâmetros')
    expect(wrapper.text()).toContain('Água fresca à vontade e comida leve.')
    /* Um "estou ciente" por confirmação pedida, e nenhum "confirmar tudo". */
    expect(wrapper.findAll('[data-item="i1"] input[type="checkbox"]')).toHaveLength(2)
    expect(wrapper.text()).not.toMatch(/confirmar tudo/i)
  })

  it('sem o "estou ciente", o 409 aponta o item e nada muda; com ele, manda só o que a prévia pediu', async () => {
    const wrapper = await montar()
    await abrirPrevia(wrapper)
    servico.aplicarKit.mockRejectedValueOnce(
      falha(
        'PROTOCOLO_EXIGE_CONFIRMACAO',
        'Alguns itens do kit precisam da sua confirmação antes de aplicar. Nada foi aplicado.',
        { itens: [REMEDIO_DO_GATO, EXAME, ORIENTACAO], chaveDaPrevia: 'chave-1' },
      ),
    )

    await aplicar(wrapper)

    const primeiro = corpoDoAplicar(0)
    expect(primeiro).toMatchObject({
      versao: 7,
      dispositivoId: 'aba-1',
      versaoDoProtocolo: 3,
      chaveDaPrevia: 'chave-1',
      pedidoDeExame: { urgente: false },
    })
    expect(primeiro.confirmacoes).toBeUndefined()
    expect(wrapper.emitted('aplicado')).toBeUndefined()
    expect(wrapper.text()).toContain('Nada foi aplicado.')
    expect(wrapper.find('[data-item="i1"]').classes()).toContain('ak__item--apontado')

    servico.aplicarKit.mockResolvedValueOnce(APLICADO)
    await marcar(wrapper, 'ak-i1-DOSE_ARREDONDADA')
    await marcar(wrapper, 'ak-i1-FORA_DA_FAIXA')
    await wrapper.find('#ak-indicacao').setValue('Suspeita de giardíase')
    await aplicar(wrapper)

    const segundo = corpoDoAplicar(1)
    expect(segundo.confirmacoes).toEqual([
      { itemId: 'i1', tipo: 'DOSE_ARREDONDADA' },
      { itemId: 'i1', tipo: 'FORA_DA_FAIXA' },
    ])
    expect(segundo.pedidoDeExame).toEqual({ urgente: false, indicacao: 'Suspeita de giardíase' })
    /* Uma chave de idempotência por corpo: o corpo novo leva outra. */
    expect(servico.aplicarKit.mock.calls[1]![3]).not.toBe(servico.aplicarKit.mock.calls[0]![3])
    expect(wrapper.emitted('aplicado')?.[0]).toEqual([APLICADO])
  })

  it('a prévia desatualizada é lida de novo e pede as confirmações outra vez', async () => {
    const wrapper = await montar()
    await abrirPrevia(wrapper)
    await marcar(wrapper, 'ak-i1-DOSE_ARREDONDADA')
    await marcar(wrapper, 'ak-i1-FORA_DA_FAIXA')
    servico.aplicarKit.mockRejectedValueOnce(
      falha('PROTOCOLO_PREVIA_DESATUALIZADA', 'O peso mudou depois da prévia. Nada foi aplicado.', {
        itens: [REMEDIO_DO_GATO],
        chaveDaPrevia: 'chave-2',
      }),
    )
    servico.previaDoKit.mockResolvedValueOnce(
      previa({ chaveDaPrevia: 'chave-2', peso: { kg: 4, origem: 'CADASTRO' } }),
    )

    await aplicar(wrapper)

    expect(servico.previaDoKit).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('Conta com 4 kg')
    expect(wrapper.text()).toContain('O peso mudou depois da prévia.')
    const marcado = wrapper.find('input[id="ak-i1-DOSE_ARREDONDADA"]').element as HTMLInputElement
    expect(marcado.checked).toBe(false)

    servico.aplicarKit.mockResolvedValueOnce(APLICADO)
    await aplicar(wrapper)
    expect(corpoDoAplicar(1).chaveDaPrevia).toBe('chave-2')
    expect(corpoDoAplicar(1).confirmacoes).toBeUndefined()
  })

  it('sem peso, pede o peso, refaz a conta com ?pesoKg= e manda o mesmo peso no aplicar', async () => {
    servico.previaDoKit.mockResolvedValueOnce(
      previa({
        peso: null,
        itens: [
          item({ situacao: 'RECUSADO', motivo: 'PESO_AUSENTE' }),
          { ...EXAME, situacao: 'INDISPONIVEL', motivo: 'ITEM_INDISPONIVEL', exame: null },
          ORIENTACAO,
        ],
      }),
    )
    const wrapper = await montar()
    await abrirPrevia(wrapper)

    expect(wrapper.text()).toContain('Sem peso, não há conta da dose.')
    expect(wrapper.find('#ak-peso').exists()).toBe(true)
    /* O exame indisponível pode sair do kit; sem exame pronto, nada de pedido de exame. */
    expect(wrapper.find('#ak-indicacao').exists()).toBe(false)

    servico.previaDoKit.mockResolvedValueOnce(
      previa({
        peso: { kg: 3.2, origem: 'INFORMADO' },
        itens: [
          { ...REMEDIO_DO_GATO, situacao: 'PRONTO', confirmacoes: [] },
          { ...EXAME, situacao: 'INDISPONIVEL', motivo: 'ITEM_INDISPONIVEL', exame: null },
          ORIENTACAO,
        ],
      }),
    )
    const campo = wrapper.findComponent({ name: 'InputNumber' })
    campo.vm.$emit('update:modelValue', 3.2)
    await flushPromises()
    const refazer = wrapper.findAll('button').find((b) => b.text() === 'Refazer a conta')!
    await refazer.trigger('click')
    await flushPromises()
    expect(servico.previaDoKit).toHaveBeenLastCalledWith('at1', 'k1', 3.2, { parceiroId: 'p1' })

    await marcar(wrapper, 'ak-deixar-i2')
    servico.aplicarKit.mockResolvedValueOnce(APLICADO)
    await aplicar(wrapper)
    expect(corpoDoAplicar(0)).toMatchObject({ pesoKg: 3.2, itensDeixados: ['i2'] })
    expect(corpoDoAplicar(0).pedidoDeExame).toBeUndefined()
  })

  it('o 409 PROTOCOLO_JA_APLICADO mostra o kit como aplicado', async () => {
    const wrapper = await montar()
    await abrirPrevia(wrapper)
    await marcar(wrapper, 'ak-i1-DOSE_ARREDONDADA')
    await marcar(wrapper, 'ak-i1-FORA_DA_FAIXA')
    servico.aplicarKit.mockRejectedValueOnce(
      falha('PROTOCOLO_JA_APLICADO', 'Este kit já foi aplicado neste atendimento.', {
        aplicacaoId: 'ap1',
      }),
    )

    await aplicar(wrapper)

    expect(wrapper.text()).toContain('Este kit já foi aplicado neste atendimento.')
    expect(wrapper.emitted('jaAplicado')).toHaveLength(1)
    expect(wrapper.emitted('aplicado')).toBeUndefined()
  })
})
