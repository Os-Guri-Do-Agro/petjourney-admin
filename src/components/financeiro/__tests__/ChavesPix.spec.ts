/**
 * Chaves Pix (PJ-EZCHJX): o nome e a cidade aparecem já convertidos para o QR, com o contador; o
 * telefone fixo pede um celular; a chave repetida oferece abrir a existente; só o DONO troca a
 * padrão (para os outros, o botão nem aparece).
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { ChavePix } from '@/service/parceiro/financeiro-service'

import ChavePixGaveta from '../ChavePixGaveta.vue'
import ChavesPixDoFinanceiro from '../ChavesPixDoFinanceiro.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  listarChavesPix: vi.fn<Servico['listarChavesPix']>(),
  listarContasFinanceiras: vi.fn<Servico['listarContasFinanceiras']>(),
  criarChavePix: vi.fn<Servico['criarChavePix']>(),
  editarChavePix: vi.fn<Servico['editarChavePix']>(),
}))
const papel = vi.hoisted(() => ({ dono: true }))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: {
      get isDono() {
        return papel.dono
      },
      temPermissao: () => true,
    },
  }),
}))

i18n.global.locale.value = 'pt'

function chave(extra: Partial<ChavePix>): ChavePix {
  return {
    id: 'k1',
    tipo: 'TELEFONE',
    chave: '+5511987654321',
    chaveMascarada: '+5511*****4321',
    nomeRecebedor: 'CLINICA SAO FRANCISCO',
    cidadeRecebedor: 'SAO PAULO',
    contaFinanceiraId: null,
    padrao: true,
    ativa: true,
    criadoEm: '2026-12-02T12:00:00.000Z',
    ...extra,
  }
}

const montados: VueWrapper[] = []
const global = {
  plugins: [i18n, PrimeVue, ToastService],
  stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
}

async function gaveta() {
  const g = mount(ChavePixGaveta, { props: { visible: false, ehDono: true }, global })
  montados.push(g)
  await g.setProps({ visible: true })
  return g
}

beforeEach(() => {
  for (const f of Object.values(servico)) f.mockReset()
  papel.dono = true
  servico.listarContasFinanceiras.mockResolvedValue([])
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('rede desligada no teste'))),
  )
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
  vi.unstubAllGlobals()
})

describe('gaveta da chave Pix', () => {
  it('mostra o nome e a cidade como vão no QR, com o contador', async () => {
    const g = await gaveta()
    await g.find('#cpg-nome').setValue('Clínica São Francisco')
    await g.find('#cpg-cidade').setValue('São Paulo')

    const qr = g.findAll('.cpg__qr').map((p) => p.findAll('span').map((s) => s.text()))
    expect(qr[0]).toEqual(['CLINICA SAO FRANCISCO', '21/25'])
    expect(qr[1]).toEqual(['SAO PAULO', '9/15'])
  })

  it('telefone fixo pede um celular com +55', async () => {
    servico.criarChavePix.mockRejectedValue(
      new ApiError('Este telefone não é celular.', 400, undefined, 'TELEFONE_FIXO', {
        codigo: 'PIX_CHAVE_INVALIDA',
      }),
    )
    const g = await gaveta()
    await g.find('#cpg-chave').setValue('+55 (11) 3333-4444')
    await g.find('#cpg-nome').setValue('Clínica')
    await g.find('#cpg-cidade').setValue('São Paulo')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(g.text()).toContain('Este número é de telefone fixo.')
    expect(g.find('#cpg-chave').classes()).toContain('p-invalid')
  })

  it('a chave repetida oferece abrir a que já existe', async () => {
    servico.criarChavePix.mockRejectedValue(
      new ApiError('Esta chave já está cadastrada.', 409, undefined, undefined, {
        codigo: 'PIX_CHAVE_DUPLICADA',
        detalhes: { chavePixId: 'k1' },
      }),
    )
    const g = await gaveta()
    await g.find('#cpg-chave').setValue('+55 (11) 98765-4321')
    await g.find('#cpg-nome').setValue('Clínica')
    await g.find('#cpg-cidade').setValue('São Paulo')
    await g.find('form').trigger('submit')
    await flushPromises()

    const abrir = g.findAll('button').find((b) => b.text().includes('Abrir a chave que já existe'))
    await abrir!.trigger('click')
    expect(g.emitted('abrir-existente')?.[0]).toEqual(['k1'])
  })
})

describe('lista das chaves', () => {
  it('quem não é dono não vê "Usar como padrão" nem edita a padrão', async () => {
    papel.dono = false
    servico.listarChavesPix.mockResolvedValue({
      itens: [
        chave({}),
        chave({ id: 'k2', chave: 'pix@clinica.com', tipo: 'EMAIL', padrao: false }),
      ],
    })
    const tela = mount(ChavesPixDoFinanceiro, { props: { podeGerir: true }, global })
    montados.push(tela)
    await flushPromises()

    const botoes = tela.findAll('button').map((b) => b.text())
    expect(botoes).not.toContain('Usar como padrão')
    expect(botoes.filter((b) => b === 'Editar')).toHaveLength(1)
  })
})
