/**
 * A reserva com hóspede novo (pedido do Luís, 11/12/2026; card PJ-GLXW9L e o guia da API do card
 * PJ-30M0H8): quem nunca veio entra em três passos (o pet com o porte, quem responde por ele, a
 * reserva) e tudo vai em uma chamada só, com `hospedeNovo` no lugar do `pacienteId`. O mapa e a
 * simulação usam o porte e a espécie. O responsável novo com o contato de um cliente da casa (409
 * `RESPONSAVEL_EXISTENTE`, ou `CPF_JA_CADASTRADO` do cliente inativo) vira um aviso ali na
 * reserva: "É outra pessoa" manda de novo com `confirmarNovo`, "Usar este cadastro" com o
 * `clienteId`. Criada, a gaveta oferece a ficha do pet novo. A reserva de sempre continua com o
 * `pacienteId`.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

import { camposVazios, clienteVazio } from '@/components/cadastro/campos'
import ClienteCampos from '@/components/cadastro/ClienteCampos.vue'
import PacienteCampos from '@/components/cadastro/PacienteCampos.vue'
import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { CasaDoHotel } from '@/service/parceiro/hotel-casa-service'
import type {
  NovaReservaComHospedeNovo,
  ReservaCriada,
} from '@/service/parceiro/hotel-reservas-service'

import NovaReservaGaveta, { type VagaEscolhidaNoMapa } from '../NovaReservaGaveta.vue'

type Reservas = typeof import('@/service/parceiro/hotel-reservas-service')
type Pacientes = typeof import('@/service/parceiro/pacientes-service')

const reservas = vi.hoisted(() => ({
  lerMapa: vi.fn<Reservas['lerMapa']>(),
  simularReserva: vi.fn<Reservas['simularReserva']>(),
  criarReserva: vi.fn<Reservas['criarReserva']>(),
}))
const pacientes = vi.hoisted(() => ({
  listarPacientes: vi.fn<Pacientes['listarPacientes']>(),
  obterCliente: vi.fn<Pacientes['obterCliente']>(),
}))
const toast = vi.hoisted(() => ({ add: vi.fn<(mensagem: Record<string, unknown>) => void>() }))
const rotas = vi.hoisted(() => ({ push: vi.fn<(destino: string) => Promise<void>>() }))
const permissoes = vi.hoisted(() => ({ lista: new Set<string>() }))

vi.mock('@/service/parceiro/hotel-reservas-service', async (importOriginal) => ({
  ...(await importOriginal<Reservas>()),
  ...reservas,
}))
vi.mock('@/service/parceiro/pacientes-service', async (importOriginal) => ({
  ...(await importOriginal<Pacientes>()),
  ...pacientes,
}))
vi.mock('primevue/usetoast', () => ({ useToast: () => toast }))
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => rotas,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: (p: string) => permissoes.lista.has(p) },
  }),
}))

i18n.global.locale.value = 'pt'

const GavetaFalsa = defineComponent({
  props: { visible: Boolean },
  emits: ['update:visible', 'fechou'],
  setup(_, { slots }) {
    return () => h('div', [slots.default?.(), slots.pe?.()])
  },
})

const casa = {
  politica: { horarioDeEntrada: '14:00', horarioDeSaida: '12:00' },
  blocos: [{ id: 'b1', nome: 'Canil' }],
  acomodacoes: [{ id: 'a1', nome: 'Baia 1', blocoId: 'b1' }],
  servicos: [],
} as unknown as CasaDoHotel

/** Vinda do mapa: o período e a acomodação já escolhidos (o calendário fica de fora do teste). */
const doMapa: VagaEscolhidaNoMapa = {
  acomodacaoId: 'a1',
  acomodacaoNome: 'Baia 1',
  blocoId: 'b1',
  entrada: '2030-01-10',
  saida: '2030-01-13',
}

const montados: VueWrapper[] = []

async function gaveta(props: { inicio?: never } | Record<string, unknown> = {}) {
  const g = mount(NovaReservaGaveta, {
    props: { visible: false, casa, inicio: null, doMapa, ...props },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: { CadastroGaveta: GavetaFalsa },
    },
  })
  montados.push(g)
  await g.setProps({ visible: true })
  await flushPromises()
  return g
}

const botao = (g: VueWrapper, texto: string) =>
  g.findAll('button').find((b) => b.text().includes(texto))

async function clicar(g: VueWrapper, texto: string) {
  const achado = botao(g, texto)
  expect(achado, `botão "${texto}"`).toBeTruthy()
  await achado!.trigger('click')
  await flushPromises()
}

async function enviar(g: VueWrapper) {
  await g.find('form').trigger('submit')
  await flushPromises()
}

const passoAgora = (g: VueWrapper) => g.find('.nr__passo--agora').text()

async function preencherOPet(g: VueWrapper) {
  g.findComponent(PacienteCampos).vm.$emit('update:modelValue', {
    ...camposVazios(),
    nome: 'Bolota',
    especie: 'CACHORRO',
    porte: 'MEDIO',
  })
  await flushPromises()
}

async function preencherOResponsavel(g: VueWrapper) {
  await clicar(g, 'Cliente novo')
  g.findComponent(ClienteCampos).vm.$emit('update:modelValue', {
    ...clienteVazio(),
    nome: 'Ana Souza',
    telefone: '(65) 99988-7766',
  })
  await flushPromises()
}

/** Até o passo da reserva com o pet novo e o responsável novo. */
async function ateAReserva(g: VueWrapper) {
  await clicar(g, 'Cadastrar novo')
  await preencherOPet(g)
  await enviar(g)
  await preencherOResponsavel(g)
  await enviar(g)
  expect(passoAgora(g)).toContain('Reserva')
}

const corpoEnviado = (i = 0) =>
  reservas.criarReserva.mock.calls[i]![0] as NovaReservaComHospedeNovo & { pacienteId?: string }
const chaveEnviada = (i = 0) => reservas.criarReserva.mock.calls[i]![1]

function contatoRepetido(motivo: 'TELEFONE' | 'CPF') {
  return new ApiError('Já existe um cliente com este telefone ou CPF.', 409, undefined, undefined, {
    codigo: 'RESPONSAVEL_EXISTENTE',
    detalhes: {
      motivo,
      clienteExistente: { id: 'c9', nome: 'Ana Souza Lima', telefoneMascarado: '•••• 7766' },
      podeConfirmar: motivo === 'TELEFONE',
    },
  })
}

function criada(extra: Partial<ReservaCriada> = {}): ReservaCriada {
  return {
    id: 'r1',
    entradaPrevista: '2030-01-10T14:00:00.000Z',
    saidaPrevista: '2030-01-13T12:00:00.000Z',
    ...extra,
  } as unknown as ReservaCriada
}

beforeEach(() => {
  permissoes.lista = new Set(['hotel.reserva', 'paciente.ler', 'paciente.escrever'])
  for (const funcao of Object.values(reservas)) funcao.mockReset()
  pacientes.listarPacientes.mockReset()
  pacientes.obterCliente.mockReset()
  toast.add.mockReset()
  rotas.push.mockReset()
  reservas.lerMapa.mockResolvedValue({
    vagas: [{ acomodacaoId: 'a1', nome: 'Baia 1', blocoId: 'b1', impedimentos: [] }],
  } as never)
  reservas.simularReserva.mockResolvedValue({
    entrada: '2030-01-10T14:00:00.000Z',
    saida: '2030-01-13T12:00:00.000Z',
    diarias: 3,
    disponivel: true,
    petJaHospedado: false,
    impedimentos: [],
    orcamento: null,
  } as never)
  pacientes.listarPacientes.mockResolvedValue({ itens: [], proximoCursor: null } as never)
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('NovaReservaGaveta: hóspede novo', () => {
  it('só aparece para quem cadastra paciente, e não na reserva da lista de espera', async () => {
    const deSempre = await gaveta()
    expect(botao(deSempre, 'Cadastrar novo')).toBeTruthy()
    /* A reserva de sempre não tem passos nem a frase deles. */
    expect(deSempre.find('.nr__passos').exists()).toBe(false)
    expect(deSempre.find('.nr__dica').exists()).toBe(false)

    permissoes.lista.delete('paciente.escrever')
    expect(botao(await gaveta(), 'Cadastrar novo')).toBeFalsy()

    permissoes.lista.add('paciente.escrever')
    const daEspera = await gaveta({
      doMapa: null,
      inicio: {
        esperaId: 'e1',
        paciente: { id: 'p1', nome: 'Nino' },
        entrada: '2030-01-10',
        saida: '2030-01-13',
      },
    })
    expect(botao(daEspera, 'Cadastrar novo')).toBeFalsy()
  })

  it('o pet pede o porte; o mapa sai do porte e da espécie; vai tudo numa chamada', async () => {
    const g = await gaveta()
    await clicar(g, 'Cadastrar novo')
    expect(passoAgora(g)).toContain('Pet')

    await enviar(g)
    expect(g.text()).toContain('Escolha o porte. É por ele que o hotel escolhe a acomodação.')
    expect(passoAgora(g)).toContain('Pet')

    await preencherOPet(g)
    expect(reservas.lerMapa).toHaveBeenLastCalledWith(
      expect.objectContaining({
        entradaData: '2030-01-10',
        saidaData: '2030-01-13',
        porte: 'MEDIO',
        especie: 'CACHORRO',
      }),
      { parceiroId: 'p1' },
    )
    expect(reservas.lerMapa.mock.lastCall![0]).not.toHaveProperty('pacienteId')

    await enviar(g)
    expect(passoAgora(g)).toContain('Responsável')
    await clicar(g, 'Cliente novo')
    await enviar(g)
    expect(g.text()).toContain('Informe o nome do responsável.')

    await preencherOResponsavel(g)
    await enviar(g)
    expect(passoAgora(g)).toContain('Reserva')
    const resumo = g.find('.nr__novo').text()
    expect(resumo).toContain('Bolota')
    expect(resumo).toContain('Cachorro · Médio')
    expect(resumo).toContain('Responsável: Ana Souza (cliente novo)')

    reservas.criarReserva.mockResolvedValue(
      criada({ hospedeCadastrado: { clienteId: 'c10', pacienteId: 'p10', clienteNovo: true } }),
    )
    await enviar(g)

    const corpo = corpoEnviado()
    expect(corpo).not.toHaveProperty('pacienteId')
    expect(corpo).toMatchObject({
      acomodacaoId: 'a1',
      entradaData: '2030-01-10',
      saidaData: '2030-01-13',
      origem: 'BALCAO',
      hospedeNovo: {
        paciente: { nome: 'Bolota', especie: 'CACHORRO', porte: 'MEDIO' },
        cliente: { nome: 'Ana Souza', telefone: '(65) 99988-7766' },
      },
    })
    expect(corpo.hospedeNovo).not.toHaveProperty('clienteId')
    expect(corpo.hospedeNovo.cliente).not.toHaveProperty('confirmarNovo')
    expect(chaveEnviada()).toEqual(expect.any(String))

    /* Criada com o hóspede novo: a gaveta fica, com a confirmação; "Ver a reserva" segue para ela. */
    const pronta = g.find('.nr__pronta').text()
    expect(pronta).toContain('Reserva de Bolota criada.')
    expect(pronta).toContain('Bolota e Ana Souza entraram no cadastro da casa.')
    expect(toast.add).not.toHaveBeenCalled()
    expect(g.emitted('criada')).toBeUndefined()

    await clicar(g, 'Ver a reserva')
    expect(g.emitted('criada')?.[0]?.[0]).toMatchObject({ id: 'r1' })
    expect(rotas.push).not.toHaveBeenCalled()
  })

  it('telefone de um cliente da casa: o aviso fica na reserva e "É outra pessoa" manda de novo', async () => {
    const g = await gaveta()
    await ateAReserva(g)

    reservas.criarReserva.mockRejectedValueOnce(contatoRepetido('TELEFONE'))
    await enviar(g)

    /* Não é erro: é uma pergunta, ali na reserva, com o telefone só no final. */
    expect(passoAgora(g)).toContain('Reserva')
    expect(g.find('.nr__existente').text()).toContain(
      'Já existe Ana Souza Lima (•••• 7766) na casa.',
    )
    expect(toast.add).not.toHaveBeenCalled()

    reservas.criarReserva.mockResolvedValueOnce(
      criada({ hospedeCadastrado: { clienteId: 'c10', pacienteId: 'p10', clienteNovo: true } }),
    )
    await clicar(g, 'É outra pessoa')

    expect(corpoEnviado(1).hospedeNovo.cliente).toMatchObject({
      nome: 'Ana Souza',
      confirmarNovo: true,
    })
    /* Outro corpo, outra ação: a chave não se repete (a API recusaria a mesma com corpo novo). */
    expect(chaveEnviada(1)).not.toBe(chaveEnviada(0))

    /* "Abrir a ficha": a do pet novo, sem passar pela reserva. */
    await clicar(g, 'Abrir a ficha')
    expect(rotas.push).toHaveBeenCalledWith('/clinica/ficha/p10')
    expect(g.emitted('criada')).toBeUndefined()
  })

  it('CPF de um cliente da casa: só "Usar este cadastro", e a reserva vai com o clienteId', async () => {
    const g = await gaveta()
    await ateAReserva(g)

    reservas.criarReserva.mockRejectedValueOnce(contatoRepetido('CPF'))
    await enviar(g)

    expect(g.find('.nr__existente').text()).toContain(
      'Já existe Ana Souza Lima (•••• 7766) na casa.',
    )
    expect(botao(g, 'É outra pessoa')).toBeFalsy()

    reservas.criarReserva.mockResolvedValueOnce(
      criada({ hospedeCadastrado: { clienteId: 'c9', pacienteId: 'p10', clienteNovo: false } }),
    )
    await clicar(g, 'Usar este cadastro')

    expect(corpoEnviado(1).hospedeNovo).toEqual({
      paciente: expect.objectContaining({ nome: 'Bolota', porte: 'MEDIO' }),
      clienteId: 'c9',
    })
    expect(g.find('.nr__pronta').text()).toContain('Bolota entrou no cadastro da casa.')
  })

  it('CPF de um cliente inativo: o nome vem do cadastro dele; sem ele, o CPF fica marcado', async () => {
    const cpfDeInativo = () =>
      new ApiError('Este CPF já está no cadastro da casa.', 409, undefined, undefined, {
        codigo: 'CPF_JA_CADASTRADO',
        detalhes: { clienteId: 'c7' },
      })

    const g = await gaveta()
    await ateAReserva(g)
    pacientes.obterCliente.mockResolvedValueOnce({
      id: 'c7',
      nome: 'Rita Lima',
      telefone: '65999881234',
    } as never)
    reservas.criarReserva.mockRejectedValueOnce(cpfDeInativo())
    await enviar(g)

    expect(pacientes.obterCliente).toHaveBeenCalledWith('c7', { parceiroId: 'p1' })
    expect(g.find('.nr__existente').text()).toContain('Já existe Rita Lima (•••• 1234) na casa.')
    expect(botao(g, 'É outra pessoa')).toBeFalsy()

    reservas.criarReserva.mockResolvedValueOnce(
      criada({ hospedeCadastrado: { clienteId: 'c7', pacienteId: 'p10', clienteNovo: false } }),
    )
    await clicar(g, 'Usar este cadastro')
    expect(corpoEnviado(1).hospedeNovo).toMatchObject({ clienteId: 'c7' })

    /* Sem o cadastro dele (a leitura falhou), o CPF fica marcado no passo do responsável. */
    const outra = await gaveta()
    await ateAReserva(outra)
    pacientes.obterCliente.mockRejectedValueOnce(new Error('sem rede'))
    reservas.criarReserva.mockRejectedValueOnce(cpfDeInativo())
    await enviar(outra)

    expect(passoAgora(outra)).toContain('Responsável')
    expect(outra.text()).toContain('Este CPF já está no cadastro da casa.')
  })

  it('"Voltar para a busca" desfaz o modo; a reserva de sempre segue com o pacienteId', async () => {
    const g = await gaveta()
    await clicar(g, 'Cadastrar novo')
    await clicar(g, 'Voltar para a busca')
    expect(g.find('.nr__passos').exists()).toBe(false)

    g.findAllComponents({ name: 'AutoComplete' })[0]!.vm.$emit('update:modelValue', {
      id: 'p1',
      nome: 'Nino',
      cliente: { id: 'c1', nome: 'Rita' },
    })
    await flushPromises()
    expect(reservas.lerMapa).toHaveBeenLastCalledWith(
      expect.objectContaining({ pacienteId: 'p1' }),
      { parceiroId: 'p1' },
    )

    reservas.criarReserva.mockResolvedValue(criada())
    await enviar(g)

    expect(corpoEnviado()).toMatchObject({ pacienteId: 'p1', acomodacaoId: 'a1' })
    expect(corpoEnviado()).not.toHaveProperty('hospedeNovo')
    /* A de sempre não muda: o aviso e a reserva, na hora. */
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'success', summary: 'Reserva de Nino criada.' }),
    )
    expect(g.emitted('criada')?.[0]?.[0]).toMatchObject({ id: 'r1' })
  })

  /* A confirmação (pedido do Luís, 14/12/2026): o estado, o resumo da reserva e o que falta. */
  const pendente = () =>
    criada({
      status: 'PENDENTE',
      acomodacaoId: 'a1',
      diarias: 3,
      orcamento: { linhas: [], totalCentavos: 45000, sinalCentavos: 13500 },
      hospedeCadastrado: { clienteId: 'c10', pacienteId: 'p10', clienteNovo: true },
    } as Partial<ReservaCriada>)
  const texto = (g: VueWrapper, seletor: string) =>
    g.find(seletor).exists() ? g.find(seletor).text().replace(/\s+/g, ' ') : ''

  it('a confirmação resume a reserva e diz o que falta: o sinal e a ficha', async () => {
    permissoes.lista.add('hotel.valores')
    const g = await gaveta()
    await ateAReserva(g)
    reservas.criarReserva.mockResolvedValue(pendente())
    await enviar(g)

    expect(texto(g, '.nr__pronta-topo')).toContain('Pendente')
    const resumo = texto(g, '.nr__dados')
    for (const trecho of [
      'Bolota',
      'Cachorro · Médio',
      'Ana Souza',
      '(65) 99988-7766',
      'Baia 1',
      'Canil',
      '3 diárias',
      'R$ 450,00',
      'Sinal de R$ 135,00',
    ])
      expect(resumo).toContain(trecho)

    const passos = texto(g, '.nr__proximos')
    expect(passos).toContain('Receber o sinal')
    expect(passos).toContain('Com o sinal de R$ 135,00, a reserva fica Confirmada.')
    expect(passos).toContain('Completar o cadastro')
    expect(botao(g, 'Abrir a ficha')).toBeTruthy()
  })

  it('sem ver dinheiro nem a ficha: sem o total, o sinal sem valor e sem o passo da ficha', async () => {
    permissoes.lista.delete('paciente.ler')
    const g = await gaveta()
    await ateAReserva(g)
    reservas.criarReserva.mockResolvedValue(pendente())
    await enviar(g)

    expect(texto(g, '.nr__dados')).not.toContain('R$')
    const passos = texto(g, '.nr__proximos')
    expect(passos).toContain('Com o sinal, a reserva fica Confirmada.')
    expect(passos).not.toContain('Completar o cadastro')
    expect(botao(g, 'Abrir a ficha')).toBeFalsy()
    expect(botao(g, 'Ver a reserva')).toBeTruthy()
  })
})
