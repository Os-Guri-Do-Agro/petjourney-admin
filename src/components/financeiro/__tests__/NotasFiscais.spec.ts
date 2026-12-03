/**
 * Notas fiscais emitidas (PJ-E856TT): a lista pede os últimos 90 dias, filtra pela situação e pelo
 * período (no link), pagina pelo cursor, pinta cada situação e risca a cancelada; o vazio diz
 * "Nenhuma nota emitida neste período". O detalhe (`?nota=`) mostra o tomador mascarado (ou "Dados
 * do cliente apagados a pedido dele"), abre o PDF e o XML pelo link de 15 minutos, oferece a
 * consulta pública quando o arquivo ainda não chegou e "Consultar agora" na nota emitindo.
 * Cancelar (PJ-KTUUW0): justificativa de 15 a 255 letras e a confirmação antes do pedido; a recusa
 * do emissor tem a mensagem dele; fora do ar, o pedido fica na fila. Corrigir e reenviar
 * (PJ-NPLVYP): `podeReprocessar` decide o botão; "Abrir cadastro do cliente" abre a gaveta do
 * responsável da conta; o reenvio é a mesma nota, acompanhada até sair.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import SelectButton from 'primevue/selectbutton'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { NotaFiscal } from '@/service/parceiro/financeiro-fiscal-service'

import DetalheDaNota from '../DetalheDaNota.vue'
import { tituloDaNota } from '../fiscal'
import NotasFiscais from '../NotasFiscais.vue'

type Fiscal = typeof import('@/service/parceiro/financeiro-fiscal-service')

const fiscal = vi.hoisted(() => ({
  listarNotas: vi.fn<Fiscal['listarNotas']>(),
  obterNota: vi.fn<Fiscal['obterNota']>(),
  atualizarNota: vi.fn<Fiscal['atualizarNota']>(),
  arquivoDaNota: vi.fn<Fiscal['arquivoDaNota']>(),
  cancelarNota: vi.fn<Fiscal['cancelarNota']>(),
  reprocessarNota: vi.fn<Fiscal['reprocessarNota']>(),
}))
const cadastro = vi.hoisted(() => ({
  obterConta: vi.fn<(id: string) => Promise<{ clienteId: string | null }>>(),
  obterCliente: vi.fn<(id: string) => Promise<{ id: string; nome: string }>>(),
}))
const rota = vi.hoisted(() => ({
  query: {} as Record<string, string>,
  replace: vi.fn<(destino: { query: Record<string, string> }) => void>(),
}))
const papel = vi.hoisted(() => ({ ler: true }))
const aba = vi.hoisted(() => ({
  janela: { location: { href: '' }, close: vi.fn<() => void>() },
}))

vi.mock('@/service/parceiro/financeiro-fiscal-service', async (importOriginal) => ({
  ...(await importOriginal<Fiscal>()),
  ...fiscal,
}))
vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  obterConta: cadastro.obterConta,
}))
vi.mock('@/service/parceiro/pacientes-service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  obterCliente: cadastro.obterCliente,
}))
vi.mock('vue-router', () => ({
  RouterLink: { props: ['to'], template: '<a :data-para="JSON.stringify(to)"><slot /></a>' },
  useRoute: () => rota,
  useRouter: () => ({ replace: rota.replace }),
}))
vi.mock('@/utils/arquivo-assinado', () => ({
  abrirAbaVazia: () => aba.janela,
  levarAoArquivo: (janela: { location: { href: string } }, url: string) => {
    janela.location.href = url
  },
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: (p: string) => p === 'financeiro.ler' && papel.ler },
  }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

function nota(extra: Partial<NotaFiscal> = {}): NotaFiscal {
  return {
    id: 'n1',
    comandaId: 'c88',
    comandaNumero: 88,
    status: 'AUTORIZADA',
    ambiente: 'HOMOLOGACAO',
    provedor: 'FOCUS_NFE',
    numero: '1007',
    serie: '1',
    numeroRps: 3,
    codigoVerificacao: 'ABC123',
    valorServicosCentavos: 16000,
    valorDescontoCentavos: 0,
    aliquotaIssBp: 200,
    valorIssCentavos: 320,
    issRetido: false,
    discriminacao: 'Serviços veterinários. Conta nº 88.',
    tomador: {
      nome: 'Gustavo',
      documento: '***.966.995-**',
      tipoDocumento: 'CPF',
      email: 'gu@gmail.com',
      comEndereco: true,
    },
    temPdf: true,
    temXml: true,
    urlConsulta: 'https://www.nfse.gov.br/consulta',
    mensagemDoProvedor: null,
    emContingencia: false,
    tentativas: 0,
    proximaTentativaEm: null,
    emitidaEm: '2026-12-03T13:00:05.000Z',
    cancelamentoPedidoEm: null,
    canceladaEm: null,
    motivoCancelamento: null,
    anonimizada: false,
    podeCancelar: true,
    podeReprocessar: false,
    criadoEm: '2026-12-03T13:00:00.000Z',
    versao: 1,
    ...extra,
  }
}

/** O guia diz que a nota anonimizada vem com `tomador: null`; o contrato ainda não marca como anulável. */
const SEM_TOMADOR = null as unknown as NotaFiscal['tomador']

const global = {
  plugins: [i18n, PrimeVue, ToastService],
  stubs: {
    CadastroGaveta: {
      props: ['titulo', 'visible'],
      template: '<div v-if="visible"><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
    },
  },
}

const montados: VueWrapper[] = []
const texto = (w: { text: () => string }) => w.text().replace(/\s+/g, ' ')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-03T15:00:00.000Z'))
  rota.query = {}
  papel.ler = true
  aba.janela.location.href = ''
  fiscal.listarNotas.mockResolvedValue({
    itens: [
      nota({ id: 'e', status: 'EMITINDO', numero: null, emitidaEm: null }),
      nota({ id: 'a' }),
      nota({ id: 'r', status: 'REJEITADA', numero: null, emitidaEm: null }),
      nota({ id: 'x', status: 'CANCELADA', numero: '1005', canceladaEm: '2026-12-02T12:00:00Z' }),
    ],
    proximoCursor: 'pagina-2',
  })
})

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
  vi.clearAllMocks()
  vi.useRealTimers()
})

describe('tituloDaNota', () => {
  const t = (chave: string, v?: Record<string, unknown>) => `${chave}:${JSON.stringify(v ?? {})}`
  it('com número, sem número emitindo e a rejeitada pela conta', () => {
    expect(tituloDaNota({ numero: '1', status: 'AUTORIZADA', comandaNumero: 8 }, t)).toBe(
      'financeiro.nota.numero:{"numero":"1"}',
    )
    expect(tituloDaNota({ numero: null, status: 'EMITINDO', comandaNumero: 8 }, t)).toBe(
      'financeiro.nota.semNumero:{}',
    )
    expect(tituloDaNota({ numero: null, status: 'REJEITADA', comandaNumero: 8 }, t)).toBe(
      'financeiro.notas.daConta:{"numero":8}',
    )
  })
})

async function lista() {
  const wrapper = mount(NotasFiscais, {
    global: {
      ...global,
      stubs: {
        ...global.stubs,
        UiPagina: {
          props: ['carregando', 'erro', 'resumo'],
          template: '<div><slot name="acoes" /><slot /></div>',
        },
        UiVazioIlustrado: {
          props: ['titulo', 'passos'],
          template: '<p class="vazio" data-vazio>{{ titulo }} {{ passos ? "com guia" : "" }}</p>',
        },
        DetalheDaNota: true,
        FaixaDasNotas: true,
        ExportarNotasGaveta: true,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('NotasFiscais (a lista)', () => {
  it('pede os últimos 90 dias, de todas as situações', async () => {
    await lista()

    expect(fiscal.listarNotas).toHaveBeenCalledWith(
      { status: null, de: '2026-09-05', ate: '2026-12-03', cursor: null },
      { parceiroId: 'p1' },
    )
  })

  it('cada situação com a sua cor; a cancelada riscada; o documento como veio (mascarado)', async () => {
    const w = await lista()

    const selo = (id: string) => w.find(`[data-nota="${id}"] .ui-selo`).classes()
    expect(selo('e')).toContain('ui-selo--contorno')
    expect(selo('a')).toContain('ui-selo--ok')
    expect(selo('r')).toContain('ui-selo--risco')
    expect(w.find('[data-nota="x"] .ui-linha__titulo').classes()).toContain(
      'nfl__titulo--cancelada',
    )
    expect(w.find('[data-nota="e"] .ui-linha__titulo').text()).toBe('Nota em emissão')
    expect(w.find('[data-nota="r"] .ui-linha__titulo').text()).toBe('Nota da conta nº 88')
    expect(w.find('[data-nota="a"] [data-meta]').text()).toContain('Gustavo · ***.966.995-**')
  })

  it('cada linha abre o detalhe pelo link', async () => {
    const w = await lista()

    expect(JSON.parse(w.find('[data-nota="a"] a').attributes('data-para')!)).toEqual({
      query: { nota: 'a' },
    })
  })

  it('"Carregar mais" vai com o cursor e os mesmos filtros', async () => {
    const w = await lista()
    fiscal.listarNotas.mockResolvedValueOnce({
      itens: [nota({ id: 'z', anonimizada: true, tomador: SEM_TOMADOR })],
      proximoCursor: null,
    })
    await w.find('[data-carregar-mais]').trigger('click')
    await flushPromises()

    expect(fiscal.listarNotas).toHaveBeenLastCalledWith(
      { status: null, de: '2026-09-05', ate: '2026-12-03', cursor: 'pagina-2' },
      { parceiroId: 'p1' },
    )
    expect(w.find('[data-nota="z"] [data-meta]').text()).toContain('Cliente apagado a pedido dele')
    expect(w.find('[data-carregar-mais]').exists()).toBe(false)
  })

  it('os filtros vão à API e ao link', async () => {
    const w = await lista()
    const [situacao, periodo] = w.findAllComponents(SelectButton)
    situacao!.vm.$emit('update:modelValue', 'AUTORIZADA')
    periodo!.vm.$emit('update:modelValue', 30)
    await flushPromises()

    expect(fiscal.listarNotas).toHaveBeenLastCalledWith(
      { status: 'AUTORIZADA', de: '2026-11-04', ate: '2026-12-03', cursor: null },
      { parceiroId: 'p1' },
    )
    expect(rota.replace).toHaveBeenLastCalledWith({
      query: { situacao: 'AUTORIZADA', dias: '30' },
    })
  })

  it('"Exportar para o contador" só para quem lê o financeiro (o GESTOR não)', async () => {
    let w = await lista()
    expect(w.find('[data-exportar]').exists()).toBe(true)

    papel.ler = false
    w = await lista()
    expect(w.find('[data-exportar]').exists()).toBe(false)
  })

  it('o vazio do período (com o guia em "Todas")', async () => {
    fiscal.listarNotas.mockResolvedValue({ itens: [], proximoCursor: null })
    const w = await lista()

    expect(w.find('[data-vazio]').text()).toBe('Nenhuma nota emitida neste período. com guia')
  })
})

async function detalhe(id: string) {
  rota.query = { nota: id }
  const wrapper = mount(DetalheDaNota, { global })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('DetalheDaNota', () => {
  it('a autorizada: tomador mascarado, valores, código e consulta pública', async () => {
    fiscal.obterNota.mockResolvedValue(nota())
    const w = await detalhe('n1')

    expect(fiscal.obterNota).toHaveBeenCalledWith('n1', { parceiroId: 'p1' })
    expect(w.find('h2').text()).toBe('Nota nº 1007')
    expect(w.find('[data-documento]').text()).toBe('***.966.995-**')
    expect(texto(w.find('[data-valores]'))).toContain('ISS (2,00%)')
    expect(texto(w)).toContain('ABC123')
    expect(w.find('[data-consulta-publica]').attributes('href')).toBe(
      'https://www.nfse.gov.br/consulta',
    )
    expect(w.find('[data-consultar-agora]').exists()).toBe(false)
  })

  it('PDF e XML abrem pelo link de 15 minutos', async () => {
    fiscal.obterNota.mockResolvedValue(nota())
    fiscal.arquivoDaNota.mockResolvedValue({
      url: 'https://arquivos.exemplo/nfse-1007.pdf',
      expiraEmSegundos: 900,
      nomeArquivo: 'nfse-1007.pdf',
    })
    const w = await detalhe('n1')
    await w.find('[data-pdf]').trigger('click')
    await flushPromises()

    expect(fiscal.arquivoDaNota).toHaveBeenCalledWith('n1', 'pdf', { parceiroId: 'p1' })
    expect(aba.janela.location.href).toBe('https://arquivos.exemplo/nfse-1007.pdf')

    await w.find('[data-xml]').trigger('click')
    await flushPromises()
    expect(fiscal.arquivoDaNota).toHaveBeenLastCalledWith('n1', 'xml', { parceiroId: 'p1' })
  })

  it('o arquivo que ainda não chegou oferece a consulta pública e fecha a aba vazia', async () => {
    fiscal.obterNota.mockResolvedValue(nota())
    fiscal.arquivoDaNota.mockRejectedValue(
      new ApiError('Ainda não.', 409, undefined, 'AINDA_NAO_BAIXADO', {
        codigo: 'NOTA_FISCAL_ARQUIVO_INDISPONIVEL',
        detalhes: { urlConsulta: 'https://www.nfse.gov.br/consulta?chave=1007' },
      }),
    )
    const w = await detalhe('n1')
    await w.find('[data-pdf]').trigger('click')
    await flushPromises()

    expect(w.find('[data-erro-arquivo]').text()).toContain(
      'O arquivo chega alguns minutos depois da autorização.',
    )
    expect(w.find('[data-consulta-do-erro]').attributes('href')).toBe(
      'https://www.nfse.gov.br/consulta?chave=1007',
    )
    expect(aba.janela.close).toHaveBeenCalled()
  })

  it('emitindo: "Consultar agora" atualiza a situação e avisa a lista', async () => {
    fiscal.obterNota.mockResolvedValue(nota({ status: 'EMITINDO', numero: null }))
    fiscal.atualizarNota.mockResolvedValue(nota({ numero: '1008' }))
    const w = await detalhe('n1')

    expect(w.find('[data-selo]').text()).toBe('Emitindo')
    expect(w.find('[data-pdf]').exists()).toBe(false)
    await w.find('[data-consultar-agora]').trigger('click')
    await flushPromises()

    expect(fiscal.atualizarNota).toHaveBeenCalledWith('n1', { parceiroId: 'p1' })
    expect(w.find('[data-selo]').text()).toBe('Autorizada')
    expect(w.find('h2').text()).toBe('Nota nº 1008')
    expect(w.emitted('mudou')).toHaveLength(1)
  })

  it('cliente que pediu a exclusão: só o aviso no lugar dos dados', async () => {
    fiscal.obterNota.mockResolvedValue(nota({ anonimizada: true, tomador: SEM_TOMADOR }))
    const w = await detalhe('n1')

    expect(w.find('[data-anonimizada]').text()).toBe('Dados do cliente apagados a pedido dele.')
    expect(w.find('[data-tomador]').exists()).toBe(false)
  })

  it('a rejeitada mostra o motivo do emissor, sem PDF', async () => {
    fiscal.obterNota.mockResolvedValue(
      nota({ status: 'REJEITADA', numero: null, mensagemDoProvedor: 'E160: inscrição inválida' }),
    )
    const w = await detalhe('n1')

    expect(w.find('[data-situacao]').text()).toBe('E160: inscrição inválida')
    expect(w.find('[data-pdf]').exists()).toBe(false)
  })

  it('a nota de outra clínica (ou que não existe) diz que não foi encontrada', async () => {
    fiscal.obterNota.mockRejectedValue(
      new ApiError('Acesso negado a este recurso', 403, undefined, undefined, {
        codigo: 'OWNERSHIP_FORBIDDEN',
      }),
    )
    const w = await detalhe('nao-existe')

    expect(texto(w)).toContain('Esta nota não foi encontrada nesta clínica.')
  })
})

describe('DetalheDaNota › cancelar', () => {
  async function irAoCancelamento(justificativa: string) {
    fiscal.obterNota.mockResolvedValue(nota())
    const w = await detalhe('n1')
    await w.find('[data-cancelar]').trigger('click')
    await w.find('#dn-justificativa').setValue(justificativa)
    return w
  }
  async function seguir(w: VueWrapper) {
    await w.find('form').trigger('submit')
    await flushPromises()
  }

  it('só na nota que a API deixa cancelar', async () => {
    fiscal.obterNota.mockResolvedValue(nota({ podeCancelar: false }))
    const w = await detalhe('n1')

    expect(w.find('[data-cancelar]').exists()).toBe(false)
  })

  it('justificativa curta não anda; a confirmação vem antes do pedido', async () => {
    const w = await irAoCancelamento('Erro')
    await seguir(w)
    expect(texto(w)).toContain('Escreva de 15 a 255 letras.')
    expect(fiscal.cancelarNota).not.toHaveBeenCalled()

    await w.find('#dn-justificativa').setValue('Emitida em duplicidade pela recepção')
    await seguir(w)
    expect(w.find('[data-confirmar-cancelamento]').text()).toBe(
      'Cancelar a nota nº 1007? Isto não pode ser desfeito.',
    )
    expect(fiscal.cancelarNota).not.toHaveBeenCalled()

    fiscal.cancelarNota.mockResolvedValue(
      nota({
        status: 'CANCELADA',
        podeCancelar: false,
        motivoCancelamento: 'Emitida em duplicidade pela recepção',
      }),
    )
    await seguir(w)
    expect(fiscal.cancelarNota).toHaveBeenCalledWith('n1', 'Emitida em duplicidade pela recepção', {
      parceiroId: 'p1',
    })
    expect(w.find('[data-selo]').text()).toBe('Cancelada')
    expect(w.emitted('mudou')).toHaveLength(1)
  })

  it('o emissor que recusa (fora do prazo) tem a mensagem dele', async () => {
    fiscal.cancelarNota.mockRejectedValue(
      new ApiError('Recusado.', 409, undefined, 'RECUSADO_PELO_EMISSOR', {
        codigo: 'NOTA_FISCAL_NAO_CANCELAVEL',
        detalhes: { mensagem: 'V999: NFSe fora do prazo de cancelamento permitido' },
      }),
    )
    const w = await irAoCancelamento('Valor errado lançado na conta')
    await seguir(w)
    await seguir(w)

    const erro = texto(w.find('[data-erro-cancelamento]'))
    expect(erro).toContain('V999: NFSe fora do prazo de cancelamento permitido')
    expect(erro).toContain('o cancelamento é feito no portal da prefeitura')
    expect(w.find('[data-confirmar-cancelamento]').exists()).toBe(false)
  })

  it('emissor fora do ar: o pedido fica na fila e a nota é relida', async () => {
    fiscal.cancelarNota.mockRejectedValue(
      new ApiError('Fora do ar.', 503, undefined, undefined, {
        codigo: 'NOTA_FISCAL_PROVEDOR_INDISPONIVEL',
      }),
    )
    const w = await irAoCancelamento('Emitida em duplicidade pela recepção')
    fiscal.obterNota.mockResolvedValue(nota({ cancelamentoPedidoEm: '2026-12-03T15:00:00Z' }))
    await seguir(w)
    await seguir(w)

    expect(w.find('[data-situacao]').text()).toContain('O pedido de cancelamento está na fila')
    expect(w.find('[data-consultar-agora]').exists()).toBe(true)
    expect(w.emitted('mudou')).toHaveLength(1)
  })
})

describe('DetalheDaNota › corrigir e reenviar', () => {
  const rejeitada = (extra: Partial<NotaFiscal> = {}) =>
    nota({
      status: 'REJEITADA',
      numero: null,
      emitidaEm: null,
      mensagemDoProvedor: 'E0034: CPF do tomador ***.966.995-** inválido',
      podeReprocessar: true,
      podeCancelar: false,
      ...extra,
    })

  it('a mensagem da prefeitura, o cadastro e "Reenviar" (só com podeReprocessar)', async () => {
    fiscal.obterNota.mockResolvedValue(rejeitada())
    let w = await detalhe('n1')
    expect(w.find('[data-situacao]').text()).toBe('E0034: CPF do tomador ***.966.995-** inválido')
    expect(w.find('[data-abrir-cadastro]').exists()).toBe(true)
    expect(w.find('[data-reenviar]').exists()).toBe(true)

    fiscal.obterNota.mockResolvedValue(rejeitada({ podeReprocessar: false }))
    w = await detalhe('n2')
    expect(w.find('[data-reenviar]').exists()).toBe(false)
  })

  it('"Abrir cadastro do cliente" abre a gaveta do responsável da conta', async () => {
    fiscal.obterNota.mockResolvedValue(rejeitada())
    cadastro.obterConta.mockResolvedValue({ clienteId: 'cli1' })
    cadastro.obterCliente.mockResolvedValue({ id: 'cli1', nome: 'Gustavo' })
    const w = await detalhe('n1')
    await w.find('[data-abrir-cadastro]').trigger('click')
    await flushPromises()

    expect(cadastro.obterConta).toHaveBeenCalledWith('c88', { parceiroId: 'p1' })
    expect(cadastro.obterCliente).toHaveBeenCalledWith('cli1', { parceiroId: 'p1' })
    const gaveta = w.findComponent({ name: 'ClienteGaveta' })
    expect(gaveta.props('cliente')).toMatchObject({ id: 'cli1' })
    expect(gaveta.props('visible')).toBe(true)
  })

  it('reenviar refaz a mesma nota e acompanha até autorizar', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date('2026-12-03T15:00:00.000Z'))
    fiscal.obterNota.mockResolvedValue(rejeitada())
    fiscal.reprocessarNota.mockResolvedValue(
      rejeitada({ status: 'EMITINDO', podeReprocessar: false }),
    )
    const w = await detalhe('n1')
    await w.find('[data-reenviar]').trigger('click')
    await flushPromises()

    expect(fiscal.reprocessarNota).toHaveBeenCalledWith('n1', { parceiroId: 'p1' })
    expect(w.find('[data-selo]').text()).toBe('Emitindo')

    fiscal.obterNota.mockResolvedValue(nota({ numero: '1009' }))
    await vi.advanceTimersByTimeAsync(10_000)
    await flushPromises()
    expect(w.find('[data-selo]').text()).toBe('Autorizada')
    expect(w.emitted('mudou')).toHaveLength(2)
  })

  it('a que não está mais rejeitada (STATUS) avisa e é relida', async () => {
    fiscal.obterNota.mockResolvedValue(rejeitada())
    fiscal.reprocessarNota.mockRejectedValue(
      new ApiError('Não rejeitada.', 409, undefined, 'STATUS', {
        codigo: 'NOTA_FISCAL_NAO_EMITIVEL',
      }),
    )
    const w = await detalhe('n1')
    await w.find('[data-reenviar]').trigger('click')
    await flushPromises()

    expect(w.find('[data-erro-reenvio]').text()).toContain('Esta nota não está mais rejeitada')
    expect(fiscal.obterNota).toHaveBeenCalledTimes(2)
  })
})
