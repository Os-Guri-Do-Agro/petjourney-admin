/**
 * A reserva com hóspede novo (pedido do Luís, 11/12/2026; API do card PJ-30M0H8): quem nunca veio
 * entra em três passos (o pet com o porte, quem responde por ele, a reserva) e tudo vai numa
 * chamada só, com `hospedeNovo` no lugar do `pacienteId`. O mapa e a simulação usam o porte e a
 * espécie. O responsável novo com o telefone de um cliente da casa (409 `RESPONSAVEL_EXISTENTE`)
 * volta ao passo dele: "É outra pessoa" reenvia com `confirmarNovo`, "Usar" manda o `clienteId`.
 * A reserva de sempre continua com o `pacienteId`.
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
const pacientes = vi.hoisted(() => ({ listarPacientes: vi.fn<Pacientes['listarPacientes']>() }))
const toast = vi.hoisted(() => ({ add: vi.fn<(mensagem: Record<string, unknown>) => void>() }))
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
  toast.add.mockReset()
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
    expect(botao(deSempre, 'Cadastrar hóspede novo')).toBeTruthy()
    /* A reserva de sempre não tem passos nem a frase deles. */
    expect(deSempre.find('.nr__passos').exists()).toBe(false)
    expect(deSempre.find('.nr__dica').exists()).toBe(false)

    permissoes.lista.delete('paciente.escrever')
    expect(botao(await gaveta(), 'Cadastrar hóspede novo')).toBeFalsy()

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
    expect(botao(daEspera, 'Cadastrar hóspede novo')).toBeFalsy()
  })

  it('o pet pede o porte; o mapa sai do porte e da espécie; vai tudo numa chamada', async () => {
    const g = await gaveta()
    await clicar(g, 'Cadastrar hóspede novo')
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
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'success',
        summary: 'Reserva de Bolota criada.',
        detail: 'Bolota e Ana Souza entraram no cadastro da casa.',
      }),
    )
    expect(g.emitted('criada')?.[0]?.[0]).toMatchObject({ id: 'r1' })
  })

  it('telefone de um cliente da casa: volta ao responsável e "É outra pessoa" reenvia confirmado', async () => {
    const g = await gaveta()
    await clicar(g, 'Cadastrar hóspede novo')
    await preencherOPet(g)
    await enviar(g)
    await preencherOResponsavel(g)
    await enviar(g)

    reservas.criarReserva.mockRejectedValueOnce(contatoRepetido('TELEFONE'))
    await enviar(g)

    expect(passoAgora(g)).toContain('Responsável')
    expect(g.find('.nr__existente').text()).toContain(
      'O telefone é de Ana Souza Lima, que já é cliente da casa.',
    )
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }))

    /* Sem resposta ao aviso, "Continuar" não sai do passo. */
    await enviar(g)
    expect(passoAgora(g)).toContain('Responsável')

    await clicar(g, 'É outra pessoa')
    expect(g.find('.nr__existente').text()).toContain('Combinado')
    await enviar(g)
    expect(passoAgora(g)).toContain('Reserva')

    reservas.criarReserva.mockResolvedValueOnce(
      criada({ hospedeCadastrado: { clienteId: 'c10', pacienteId: 'p10', clienteNovo: true } }),
    )
    await enviar(g)

    expect(corpoEnviado(1).hospedeNovo.cliente).toMatchObject({
      nome: 'Ana Souza',
      confirmarNovo: true,
    })
    /* Outro corpo, outra ação: a chave não se repete (a API recusaria a mesma com corpo novo). */
    expect(chaveEnviada(1)).not.toBe(chaveEnviada(0))
    expect(g.emitted('criada')).toHaveLength(1)
  })

  it('CPF de um cliente da casa: só "Usar", e a reserva vai com o clienteId dele', async () => {
    const g = await gaveta()
    await clicar(g, 'Cadastrar hóspede novo')
    await preencherOPet(g)
    await enviar(g)
    await preencherOResponsavel(g)
    await enviar(g)

    reservas.criarReserva.mockRejectedValueOnce(contatoRepetido('CPF'))
    await enviar(g)

    expect(g.find('.nr__existente').text()).toContain('O CPF é de Ana Souza Lima')
    expect(botao(g, 'É outra pessoa')).toBeFalsy()

    await clicar(g, 'Usar Ana Souza Lima')
    await enviar(g)
    expect(passoAgora(g)).toContain('Reserva')
    expect(g.find('.nr__novo').text()).toContain('Responsável: Ana Souza Lima')

    reservas.criarReserva.mockResolvedValueOnce(
      criada({ hospedeCadastrado: { clienteId: 'c9', pacienteId: 'p10', clienteNovo: false } }),
    )
    await enviar(g)

    expect(corpoEnviado(1).hospedeNovo).toEqual({
      paciente: expect.objectContaining({ nome: 'Bolota', porte: 'MEDIO' }),
      clienteId: 'c9',
    })
    expect(toast.add).toHaveBeenLastCalledWith(
      expect.objectContaining({ detail: 'Bolota entrou no cadastro da casa.' }),
    )
  })

  it('"Voltar para a busca" desfaz o modo; a reserva de sempre segue com o pacienteId', async () => {
    const g = await gaveta()
    await clicar(g, 'Cadastrar hóspede novo')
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
  })
})
