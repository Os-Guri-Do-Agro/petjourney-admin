/**
 * O PDF de cada situação na lista da ficha (ttl-nao-e-teto, PJ-V7KGUO): o emitido abre pela URL de
 * 15 minutos, como antes; o anulado abre só pela rota de arquivo, no visualizador; o rascunho não
 * tem botão de PDF.
 */

import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { Documento } from '@/service/parceiro/documentos-service'

import DocumentosDoPaciente from '../DocumentosDoPaciente.vue'

type Servico = typeof import('@/service/parceiro/documentos-service')

const servico = vi.hoisted(() => ({
  listarDocumentosDoPaciente: vi.fn<Servico['listarDocumentosDoPaciente']>(),
  pdfDoDocumento: vi.fn<Servico['pdfDoDocumento']>(),
  arquivoDoPdfDoDocumento: vi.fn<Servico['arquivoDoPdfDoDocumento']>(),
}))
const toast = vi.hoisted(() => ({ add: vi.fn<(mensagem: unknown) => void>() }))

vi.mock('@/service/parceiro/documentos-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    store: { modulo: () => ({ podeEscrever: true }), temPermissao: () => true },
    parceiroQuery: () => ({ parceiroId: 'p1' }),
  }),
}))
vi.mock('primevue/usetoast', () => ({ useToast: () => toast }))

i18n.global.locale.value = 'pt'

function documento(id: string, status: Documento['status'], extra: Partial<Documento> = {}) {
  return {
    id,
    tipo: 'ATESTADO_SAUDE',
    status,
    pacienteId: 'pac1',
    atendimentoId: null,
    internacaoId: null,
    idioma: 'pt-BR',
    conteudo: {},
    emitidoEm: status === 'RASCUNHO' ? null : '2026-12-10T10:00:00-03:00',
    codigoVerificador: status === 'RASCUNHO' ? null : `COD-${id}`,
    autorNome: 'Marina',
    autorCrmv: null,
    resumoDoConteudo: '',
    foraDoHashDoAtendimento: false,
    anulacao: null,
    pdfDisponivel: status === 'EMITIDO',
    aceiteStatus: 'NAO_SE_APLICA',
    aceite: { em: null, por: null, canal: null },
    aceitePeloApp: false,
    salvoNoApp: false,
    criadoEm: '2026-12-10T09:00:00-03:00',
    atualizadoEm: '2026-12-10T09:00:00-03:00',
    ...extra,
  } as Documento
}

const ANULADO = documento('d-anulado', 'ANULADO', {
  anulacao: {
    em: '2026-12-12T15:00:00-03:00',
    origem: 'PROFISSIONAL',
    motivo: 'Emitido no paciente errado.',
  },
})

let wrapper: VueWrapper | null = null
const abrirJanela = vi.fn<typeof window.open>()

async function montar(itens: Documento[]) {
  servico.listarDocumentosDoPaciente.mockResolvedValue({ itens, proximoCursor: null })
  wrapper = mount(DocumentosDoPaciente, {
    props: { pacienteId: 'pac1' },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        DocumentoGaveta: true,
        AceiteGaveta: true,
        AnularDocumentoGaveta: true,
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
    .findAll('.dc__linha')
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
      createObjectURL: vi.fn<(conteudo: Blob) => string>(() => 'blob:anulado'),
      revokeObjectURL: vi.fn<(endereco: string) => void>(),
    }),
  )
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('DocumentosDoPaciente: o PDF de cada situação', () => {
  it('rascunho não tem botão de PDF; emitido tem "Abrir PDF"; anulado tem "Ver PDF anulado"', async () => {
    const w = await montar([
      documento('d-rasc', 'RASCUNHO'),
      documento('d-emit', 'EMITIDO'),
      ANULADO,
    ])

    expect(botoesDa(w, 0).some((b) => b.includes('PDF'))).toBe(false)
    expect(botoesDa(w, 1)).toContain('Abrir PDF')
    expect(botoesDa(w, 1)).not.toContain('Ver PDF anulado')
    expect(botoesDa(w, 2)).toContain('Ver PDF anulado')
    expect(botoesDa(w, 2)).not.toContain('Abrir PDF')
  })

  it('o emitido continua pela URL de 15 minutos', async () => {
    servico.pdfDoDocumento.mockResolvedValue({
      id: 'd-emit',
      url: 'https://armazem.exemplo/doc.pdf',
      expiraEm: '2026-12-15T10:15:00-03:00',
    })
    const w = await montar([documento('d-emit', 'EMITIDO')])

    await w
      .findAll('button')
      .find((b) => b.text() === 'Abrir PDF')!
      .trigger('click')
    await flushPromises()

    expect(servico.pdfDoDocumento).toHaveBeenCalledWith('d-emit', { parceiroId: 'p1' })
    expect(servico.arquivoDoPdfDoDocumento).not.toHaveBeenCalled()
  })

  it('o anulado abre no visualizador pela rota de arquivo, sem aba nem link', async () => {
    servico.arquivoDoPdfDoDocumento.mockResolvedValue(
      new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
    )
    const w = await montar([ANULADO])

    await w
      .findAll('button')
      .find((b) => b.text() === 'Ver PDF anulado')!
      .trigger('click')
    await flushPromises()

    expect(servico.arquivoDoPdfDoDocumento).toHaveBeenCalledWith('d-anulado', { parceiroId: 'p1' })
    expect(servico.pdfDoDocumento).not.toHaveBeenCalled()
    expect(abrirJanela).not.toHaveBeenCalled()
    expect(w.find('.gaveta iframe').attributes('src')).toBe('blob:anulado#navpanes=0&view=FitH')
    expect(w.find('.gaveta').text()).toContain('em 12 de dezembro de 2026')
    expect(w.find('.gaveta').text()).toContain('Motivo: Emitido no paciente errado.')
  })
})
