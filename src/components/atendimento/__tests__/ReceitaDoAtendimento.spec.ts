/**
 * O PDF de cada receita do atendimento (ttl-nao-e-teto, PJ-PB2UB4): a assinada abre pela URL de 15
 * minutos, como antes; a cancelada abre só pela rota de arquivo, no visualizador do documento
 * anulado; o rascunho não tem botão de PDF.
 */

import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { Atendimento } from '@/service/parceiro/atendimentos-service'
import type { Receita } from '@/service/parceiro/receitas-service'

import ReceitaDoAtendimento from '../ReceitaDoAtendimento.vue'

type Servico = typeof import('@/service/parceiro/receitas-service')

const servico = vi.hoisted(() => ({
  listarPrescricoes: vi.fn<Servico['listarPrescricoes']>(),
  listarReceitas: vi.fn<Servico['listarReceitas']>(),
  pdfDaReceita: vi.fn<Servico['pdfDaReceita']>(),
  arquivoDoPdfDaReceita: vi.fn<Servico['arquivoDoPdfDaReceita']>(),
}))
const toast = vi.hoisted(() => ({ add: vi.fn<(mensagem: unknown) => void>() }))

vi.mock('@/service/parceiro/receitas-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    store: { modulo: () => ({ podeEscrever: true }), temPermissao: () => true },
    parceiroQuery: () => ({ parceiroId: 'p1' }),
  }),
}))
vi.mock('@/composables/useSeloDeAssinatura', () => ({
  useSeloDeAssinatura: () => ({ permissaoAguarda: () => false, motivo: { value: null } }),
}))
vi.mock('primevue/usetoast', () => ({ useToast: () => toast }))

i18n.global.locale.value = 'pt'

function receita(id: string, status: Receita['status'], extra: Partial<Receita> = {}) {
  return {
    id,
    atendimentoId: 'at1',
    status,
    folhas: [],
    emitidaEm: status === 'RASCUNHO' ? null : '2026-12-10T10:00:00-03:00',
    validaAte: null,
    codigoVerificador: status === 'RASCUNHO' ? null : `REC-${id}`,
    prescritorNome: 'Marina',
    prescritorCrmv: null,
    resumoDoConteudo: '',
    itens: [{ nome: 'Amoxicilina' }],
    foraDoPdf: [],
    exigeNotificacaoOficial: false,
    cancelamento: null,
    pdfDisponivel: status === 'ASSINADA',
    versaoDoAtendimento: 1,
    ...extra,
  } as unknown as Receita
}

const CANCELADA = receita('r-cancelada', 'CANCELADA', {
  cancelamento: {
    em: '2026-12-12T15:00:00-03:00',
    origem: 'PROFISSIONAL',
    motivo: 'Dose errada: refeita na receita seguinte.',
  },
})

const ATENDIMENTO = {
  id: 'at1',
  paciente: { id: 'pac1', especie: 'GATO' },
} as unknown as Atendimento

let wrapper: VueWrapper | null = null
const abrirJanela = vi.fn<typeof window.open>()

async function montar(receitas: Receita[]) {
  servico.listarPrescricoes.mockResolvedValue({ itens: [] } as never)
  servico.listarReceitas.mockResolvedValue({ itens: receitas } as never)
  wrapper = mount(ReceitaDoAtendimento, {
    props: {
      atendimento: ATENDIMENTO,
      editando: false,
      dispositivoId: 'disp1',
      versao: () => 1,
      esperarGravar: async () => true,
    },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        AssinarReceitaGaveta: true,
        CancelarReceitaGaveta: true,
        PrescricaoGaveta: true,
        RepetirReceitaGaveta: true,
        CadastroGaveta: {
          props: ['visible'],
          template: '<div v-if="visible" class="gaveta"><slot /><slot name="pe" /></div>',
        },
      },
    },
  })
  await flushPromises()
  return wrapper
}

function botoesDa(w: VueWrapper, indice: number) {
  return w
    .findAll('.rc__receita')
    [indice]!.findAll('button')
    .map((b) => b.text())
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('open', abrirJanela)
  abrirJanela.mockReturnValue({
    location: { href: '' },
    close: vi.fn<() => void>(),
  } as unknown as Window)
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: vi.fn<(conteudo: Blob) => string>(() => 'blob:cancelada'),
      revokeObjectURL: vi.fn<(endereco: string) => void>(),
    }),
  )
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('ReceitaDoAtendimento: o PDF de cada receita', () => {
  it('a assinada tem "Abrir o PDF"; a cancelada tem "Ver PDF"', async () => {
    const w = await montar([receita('r-assinada', 'ASSINADA'), CANCELADA])

    expect(botoesDa(w, 0)).toContain('Abrir o PDF')
    expect(botoesDa(w, 0)).not.toContain('Ver PDF')
    expect(botoesDa(w, 1)).toContain('Ver PDF')
    expect(botoesDa(w, 1)).not.toContain('Abrir o PDF')
  })

  it('o rascunho não tem botão de PDF', async () => {
    const w = await montar([receita('r-rascunho', 'RASCUNHO')])

    expect(w.findAll('button').some((b) => b.text().includes('PDF'))).toBe(false)
  })

  it('a assinada continua pela URL de 15 minutos', async () => {
    servico.pdfDaReceita.mockResolvedValue({
      id: 'r-assinada',
      url: 'https://armazem.exemplo/receita.pdf',
      expiraEm: '2026-12-15T10:15:00-03:00',
      cancelada: false,
      motivo: null,
    } as never)
    const w = await montar([receita('r-assinada', 'ASSINADA')])

    await w
      .findAll('button')
      .find((b) => b.text() === 'Abrir o PDF')!
      .trigger('click')
    await flushPromises()

    expect(servico.pdfDaReceita).toHaveBeenCalledWith('r-assinada', { parceiroId: 'p1' })
    expect(servico.arquivoDoPdfDaReceita).not.toHaveBeenCalled()
  })

  it('a cancelada abre no visualizador pela rota de arquivo, sem aba nem link', async () => {
    servico.arquivoDoPdfDaReceita.mockResolvedValue(
      new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
    )
    const w = await montar([CANCELADA])

    await w
      .findAll('button')
      .find((b) => b.text() === 'Ver PDF')!
      .trigger('click')
    await flushPromises()

    expect(servico.arquivoDoPdfDaReceita).toHaveBeenCalledWith('r-cancelada', {
      parceiroId: 'p1',
    })
    expect(servico.pdfDaReceita).not.toHaveBeenCalled()
    expect(abrirJanela).not.toHaveBeenCalled()
    const gaveta = w.find('.gaveta')
    expect(gaveta.find('iframe').attributes('src')).toBe('blob:cancelada#navpanes=0&view=FitH')
    expect(gaveta.text()).toContain('Cancelada')
    expect(gaveta.text()).toContain('em 12 de dezembro de 2026')
    expect(gaveta.text()).toContain('Motivo: Dose errada: refeita na receita seguinte.')
  })
})
