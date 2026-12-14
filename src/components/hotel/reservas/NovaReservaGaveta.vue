<script setup lang="ts">
/**
 * Uma reserva nova no balcão (E7-02a, guia e7 14 a 17): o hóspede (e o acompanhante, da mesma
 * casa), o período no calendário (horas opcionais: faltando, valem as da política), a acomodação
 * escolhida no mapa daquele período para aquele animal (as impedidas aparecem com o porquê), os
 * serviços, a origem e a observação.
 *
 * O orçamento é sempre o do servidor: a simulação roda a cada mudança (debounce) e mostra as
 * diárias, o total e o sinal (para quem vê dinheiro) e se o animal já está hospedado no período.
 * Criar manda `Idempotency-Key`; vinda da lista de espera, leva o `esperaId`; vinda do mapa, já
 * nasce com a acomodação e o período tocados lá.
 *
 * Teste do Luís, 10/12/2026:
 * - 8.1: um toque no calendário já é uma reserva de um dia (`periodo-da-reserva.ts`), e a
 *   acomodação diz o que falta em vez de só não abrir;
 * - 8.1: o erro de criar vira aviso (toast) no pé da gaveta, sem tapar o X; na gaveta fica um
 *   aviso só, junto do período, e "Criar reserva" fica bloqueado quando a simulação já diz que o
 *   animal tem reserva no período;
 * - 5.1: a linha do serviço com a quantidade em passos (`LinhaDoServico`).
 *
 * Hóspede novo (pedido do Luís, 11/12/2026, o mesmo do app de 10/12: "nem todo hotel é uma
 * clínica"; card PJ-GLXW9L, com o guia `hotel-hospede-novo.md`): a casa, mesmo só com o Hotel, faz
 * a reserva de quem nunca veio. "Cadastrar novo" troca a busca por três passos, um assunto em cada:
 * o pet (o porte é obrigatório, a acomodação sai dele), quem responde por ele (um cliente da casa ou
 * um novo, só o contato) e a reserva de sempre, com o mapa e o orçamento pelo porte e a espécie.
 * "Criar reserva" manda tudo em uma chamada (`hospedeNovo`, PJ-30M0H8): o cadastro só existe se a
 * reserva nascer. O responsável novo com o telefone ou o CPF de um cliente da casa (409
 * `RESPONSAVEL_EXISTENTE`, ou `CPF_JA_CADASTRADO` quando o cliente está inativo) mostra quem é, ali
 * na reserva: "Usar este cadastro" manda de novo com o `clienteId` dele e, só no telefone, "É outra
 * pessoa" manda de novo com `confirmarNovo`. Criada, a gaveta fica com a confirmação e "Abrir a
 * ficha" do pet novo (o `hospedeCadastrado`), onde o resto do cadastro se completa. Pede
 * `paciente.escrever`.
 *
 * A confirmação (pedido do Luís, 14/12/2026: "muito feio e simples isso", com a frase solta no alto
 * e a gaveta vazia até o pé): no alto, o visto com o estado da reserva; embaixo, o resumo do que
 * nasceu (o hóspede, quem responde, a acomodação, o período e, para quem vê dinheiro, o total e o
 * sinal) e os próximos passos: o sinal, que confirma a reserva (o pagamento se registra nela, pelo
 * "Ver a reserva" do pé), e o resto do cadastro, com o "Abrir a ficha" ali na linha.
 */
import AutoComplete from 'primevue/autocomplete'
import Button from 'primevue/button'
import InputMask from 'primevue/inputmask'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import {
  camposVazios,
  clienteParaApi,
  clienteVazio,
  pacienteParaApi,
  validarCliente,
  validarPaciente,
  type CamposDoCliente,
  type CamposDoPaciente,
  type ErrosDoCliente,
  type ErrosDoPaciente,
} from '@/components/cadastro/campos'
import ClienteCampos from '@/components/cadastro/ClienteCampos.vue'
import OpcaoDoPaciente from '@/components/cadastro/OpcaoDoPaciente.vue'
import PacienteCampos from '@/components/cadastro/PacienteCampos.vue'
import { useListaAoClicar } from '@/components/cadastro/useListaAoClicar'
import {
  lerErroDoCadastro,
  type ErroDoCadastro,
  type ResponsavelExistente,
} from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import type { CasaDoHotel, KindDeServico } from '@/service/parceiro/hotel-casa-service'
import {
  criarReserva,
  lerMapa,
  OBSERVACAO_MAX,
  ORIGENS_DO_BALCAO,
  SERVICOS_MAX,
  simularReserva,
  type HospedeNovo,
  type NovaReserva,
  type NovaReservaComHospedeNovo,
  type OrigemDoBalcao,
  type Reserva,
  type Simulacao,
  type VagaDoMapa,
} from '@/service/parceiro/hotel-reservas-service'
import {
  listarPacientes,
  obterCliente,
  telefoneNaTela,
  type Especie,
  type PacienteNaLista,
  type Porte,
} from '@/service/parceiro/pacientes-service'

import { levarAoPrimeiroErro } from './levar-ao-campo'
import LinhaDoServico, { type OpcaoDeServico } from './LinhaDoServico.vue'
import { tipoQueAcrescenta } from './mapa-do-hotel'
import PeriodoDaGaveta from './PeriodoDaGaveta.vue'
import { datasDoPeriodo, horasDoDiaServem } from './periodo-da-reserva'
import { SELO_DO_STATUS, useRotulosDasReservas } from './useRotulosDasReservas'

/** O que a lista de espera traz para a reserva nascer preenchida. */
export type InicioDaReserva = {
  esperaId: string
  paciente: { id: string; nome: string }
  entrada: string
  saida: string
}

/** O que o mapa traz: a acomodação livre tocada lá e o período do filtro (`AAAA-MM-DD`). */
export type VagaEscolhidaNoMapa = {
  acomodacaoId: string
  acomodacaoNome: string
  blocoId: string
  entrada: string
  saida: string
}

/** Os erros da criação que são da acomodação: o aviso deles fica no campo dela, não no período. */
const ERROS_DA_ACOMODACAO = new Set([
  'ACOMODACAO_INCOMPATIVEL',
  'ACOMODACAO_INATIVA',
  'ACOMODACAO_OCUPADA_NO_PERIODO',
])

const props = withDefaults(
  defineProps<{
    casa: CasaDoHotel
    inicio: InicioDaReserva | null
    doMapa?: VagaEscolhidaNoMapa | null
  }>(),
  { doMapa: null },
)
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ criada: [reserva: Reserva] }>()

const { t } = useI18n()
const toast = useToast()
const router = useRouter()
const rotulos = useRotulosDasReservas()
const { store, parceiroQuery } = useParceiroPortal()
const chaveador = criarChaveadorDeIdempotencia()
const veDinheiro = computed(() => store.temPermissao('hotel.valores'))

type Hospede = Pick<PacienteNaLista, 'id' | 'nome'> & { cliente?: { id?: string; nome?: string } }
type ServicoNaGaveta = { servico: KindDeServico | null; quantidade: number | null }

const paciente = ref<Hospede | string | null>(null)
const acompanhante = ref<Hospede | string | null>(null)
const sugestoes = ref<PacienteNaLista[]>([])
const periodo = ref<Date[] | null>(null)
const entradaHora = ref('')
const saidaHora = ref('')
const acomodacaoId = ref<string | null>(null)
const servicos = ref<ServicoNaGaveta[]>([])
const origem = ref<OrigemDoBalcao>('BALCAO')
const observacao = ref('')
const vagas = ref<VagaDoMapa[]>([])
const carregandoMapa = ref(false)
const erroDoMapa = ref('')
const simulacao = ref<Simulacao | null>(null)
const simulando = ref(false)
const erroDaSimulacao = ref('')
/** A API recusou por já haver reserva do animal no período (quando a simulação não pegou antes). */
const recusadoPorOcupado = ref(false)
/** A recusa da API ao criar: o aviso dela mora num lugar só (o período ou a acomodação). */
const erroAoCriar = ref<{ mensagem: string; daAcomodacao: boolean } | null>(null)
/** A acomodação que veio do mapa não serve para o animal escolhido. */
const vagaDoMapaRecusada = ref<{ nome: string; motivos: string } | null>(null)
const tentou = ref(false)
const salvando = ref(false)

/* ----------------------------------------------------------------------- o hóspede novo */

/** Cadastrar dentro da reserva pede `paciente.escrever` (a API confere de novo). */
const podeCadastrar = computed(() => store.temPermissao('paciente.escrever'))
const novo = ref(false)

type PassoDoNovo = 'pet' | 'responsavel' | 'reserva'
const PASSOS_DO_NOVO: readonly PassoDoNovo[] = ['pet', 'responsavel', 'reserva']
const passo = ref(0)
const passoAgora = computed<PassoDoNovo>(() => PASSOS_DO_NOVO[passo.value] ?? 'pet')
/** O formulário da reserva: o de sempre, ou o último passo do hóspede novo. */
const naReserva = computed(() => !novo.value || passoAgora.value === 'reserva')

const pet = ref<CamposDoPaciente>(camposVazios())
const errosDoPet = ref<ErrosDoPaciente>({})
const tentouPet = ref(false)

type QuemResponde = 'existente' | 'novo'
const quemResponde = ref<QuemResponde>('existente')
const opcoesDeResponsavel = computed(() => [
  { valor: 'existente', rotulo: t('cadastro.novo.clienteDaCasa') },
  { valor: 'novo', rotulo: t('cadastro.novo.clienteNovo') },
])
/**
 * O cliente da casa: achado pela busca (um por cliente, com os pets dele para reconhecer) ou o do
 * aviso de contato repetido ("Usar"). O telefone já vem pronto para a tela.
 */
type ClienteDaCasa = { id: string; nome: string; telefone: string; pets: string[] }
const clienteDaCasa = ref<ClienteDaCasa | string | null>(null)
const sugestoesDeCliente = ref<ClienteDaCasa[]>([])
const faltaCliente = ref(false)
const cliente = ref<CamposDoCliente>(clienteVazio())
const errosDoCliente = ref<ErrosDoCliente>({})
const tentouCliente = ref(false)
/** O 409 `RESPONSAVEL_EXISTENTE`: o cliente da casa com o mesmo telefone ou CPF. */
const existente = ref<ResponsavelExistente | null>(null)
/** "É outra pessoa": o responsável novo vai mesmo com o telefone de um cliente da casa. */
const confirmarNovo = ref(false)

/**
 * Criada com o hóspede novo: no lugar do formulário, a confirmação e a ficha do pet novo. Fechar
 * (o X ou "Ver a reserva") segue para a reserva, como a reserva de sempre. O pet e quem responde
 * ficam guardados como estavam na hora de criar, para o resumo.
 */
type Pronta = {
  reserva: Reserva
  pacienteId: string
  pet: string
  /** "Cachorro · Médio": a espécie e o porte do pet novo. */
  doPet: string
  responsavel: { nome: string; telefone: string } | null
  texto: string
}
const pronta = ref<Pronta | null>(null)
const secaoDaPronta = ref<HTMLElement | null>(null)
/** "Abrir a ficha" fecha a gaveta sem ir para a reserva. */
let indoParaAFicha = false
const podeVerFicha = computed(() => store.temPermissao('paciente.ler'))

const deData = (iso: string) => {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(a!, m! - 1, d!)
}
const hoje = new Date()
hoje.setHours(0, 0, 0, 0)

watch(aberta, (agora) => {
  if (!agora) {
    if (pronta.value && !indoParaAFicha) emit('criada', pronta.value.reserva)
    return
  }
  pronta.value = null
  indoParaAFicha = false
  const inicio = props.inicio
  const doMapa = inicio ? null : props.doMapa
  paciente.value = inicio ? { id: inicio.paciente.id, nome: inicio.paciente.nome } : null
  acompanhante.value = null
  const vinda = inicio ?? doMapa
  /* O mesmo dia na entrada e na saída é o período de um toque (a reserva de um dia). */
  periodo.value = vinda
    ? vinda.entrada.slice(0, 10) === vinda.saida.slice(0, 10)
      ? [deData(vinda.entrada)]
      : [deData(vinda.entrada), deData(vinda.saida)]
    : null
  entradaHora.value = ''
  saidaHora.value = ''
  acomodacaoId.value = doMapa?.acomodacaoId ?? null
  servicos.value = []
  origem.value = 'BALCAO'
  observacao.value = ''
  vagas.value = []
  erroDoMapa.value = ''
  simulacao.value = null
  erroDaSimulacao.value = ''
  recusadoPorOcupado.value = false
  erroAoCriar.value = null
  vagaDoMapaRecusada.value = null
  tentou.value = false
  chaveador.concluir()
  novo.value = false
  passo.value = 0
  pet.value = camposVazios()
  errosDoPet.value = {}
  tentouPet.value = false
  quemResponde.value = 'existente'
  clienteDaCasa.value = null
  sugestoesDeCliente.value = []
  faltaCliente.value = false
  cliente.value = clienteVazio()
  errosDoCliente.value = {}
  tentouCliente.value = false
  existente.value = null
  confirmarNovo.value = false
})

/** Clicar no campo já mostra a lista; no acompanhante, os animais da mesma casa. */
const { campo: campoDoPaciente, abrirLista } = useListaAoClicar()
const { campo: campoDoAcompanhante, abrirLista: abrirAcompanhantes } = useListaAoClicar()

async function buscar(evento: { query: string }) {
  try {
    const pagina = await listarPacientes({ q: evento.query, limit: 20 }, parceiroQuery())
    sugestoes.value = pagina.itens.filter((item) => item.ativo)
  } catch {
    sugestoes.value = []
  }
}

/** O acompanhante é da mesma casa: só os animais do mesmo responsável. */
async function buscarAcompanhante(evento: { query: string }) {
  /* Sem termo (o clique no campo), procura pelo nome do responsável: vêm os animais da casa. */
  await buscar({ query: evento.query || (hospede.value?.cliente?.nome ?? '') })
  const dono = hospede.value?.cliente?.id
  sugestoes.value = sugestoes.value.filter(
    (item) => item.id !== hospede.value?.id && (!dono || item.cliente.id === dono),
  )
}

const rotuloDoPaciente = (item: Hospede) =>
  item.cliente?.nome ? `${item.nome} · ${item.cliente.nome}` : item.nome

const hospede = computed(() =>
  paciente.value && typeof paciente.value === 'object' ? paciente.value : null,
)
const segundo = computed(() =>
  acompanhante.value && typeof acompanhante.value === 'object' ? acompanhante.value : null,
)
const nomes = computed(() =>
  novo.value
    ? pet.value.nome.trim()
    : [hospede.value?.nome, segundo.value?.nome].filter(Boolean).join(' e '),
)

/* ------------------------------------------------------------- os passos do hóspede novo */

const passos = computed(() =>
  PASSOS_DO_NOVO.map((id) => ({ id, rotulo: t(`reservasDoHotel.nova.novo.passos.${id}`) })),
)
/** A frase do passo do cadastro; na reserva (a de sempre ou o último passo), nenhuma. */
const dicaDoPasso = computed(() =>
  naReserva.value ? '' : t(`reservasDoHotel.nova.novo.dica.${passoAgora.value}`),
)

/** O porte é obrigatório aqui: a acomodação e a diária saem dele. */
function errosDoPetAgora(): ErrosDoPaciente {
  const erros = validarPaciente(pet.value, t)
  if (!pet.value.porte) erros.porte = t('reservasDoHotel.nova.novo.faltaPorte')
  return erros
}

/* Depois da primeira tentativa de seguir, o erro sai assim que o campo fica certo. */
watch(
  pet,
  () => {
    if (tentouPet.value) errosDoPet.value = errosDoPetAgora()
  },
  { deep: true },
)
watch(
  cliente,
  (campos) => {
    if (tentouCliente.value) errosDoCliente.value = validarCliente(campos, t)
  },
  { deep: true },
)
/*
 * Outro telefone, outro CPF ou outra escolha de quem responde: o aviso do cliente da casa com o
 * mesmo contato (e o "É outra pessoa" dado a ele) não vale mais.
 */
watch(
  () => [cliente.value.telefone, cliente.value.cpf, quemResponde.value],
  () => {
    existente.value = null
    confirmarNovo.value = false
  },
)

const clienteEscolhido = computed(() =>
  clienteDaCasa.value && typeof clienteDaCasa.value === 'object' ? clienteDaCasa.value : null,
)
watch(clienteEscolhido, (valor) => {
  if (valor) faltaCliente.value = false
})

/** Clicar no campo do cliente já mostra os clientes da casa. */
const { campo: campoDoCliente, abrirLista: abrirClientes } = useListaAoClicar()

/** Pela lista dos pacientes, que acha pelo nome, telefone e CPF do responsável: um por cliente. */
async function buscarClientes(evento: { query: string }) {
  try {
    const pagina = await listarPacientes({ q: evento.query, limit: 30 }, parceiroQuery())
    const porId = new Map<string, ClienteDaCasa>()
    for (const item of pagina.itens) {
      const atual = porId.get(item.cliente.id)
      if (atual) atual.pets.push(item.nome)
      else
        porId.set(item.cliente.id, {
          id: item.cliente.id,
          nome: item.cliente.nome,
          telefone: telefoneNaTela(item.cliente.telefone),
          pets: [item.nome],
        })
    }
    sugestoesDeCliente.value = [...porId.values()]
  } catch {
    sugestoesDeCliente.value = []
  }
}

const metaDoCliente = (item: ClienteDaCasa) =>
  [item.telefone, item.pets.join(', ')].filter(Boolean).join(' · ')

function petPronto() {
  tentouPet.value = true
  errosDoPet.value = errosDoPetAgora()
  return !Object.keys(errosDoPet.value).length
}

function responsavelPronto() {
  if (quemResponde.value === 'existente') {
    faltaCliente.value = !clienteEscolhido.value
    return !faltaCliente.value
  }
  tentouCliente.value = true
  errosDoCliente.value = validarCliente(cliente.value, t)
  return !Object.keys(errosDoCliente.value).length
}

const formulario = ref<HTMLFormElement | null>(null)

/**
 * Troca de passo: a gaveta volta ao alto e, no pet, o cursor já vai para o nome. Com `aoErro` (a
 * recusa ao criar), vai direto ao campo marcado.
 */
async function irParaOPasso(indice: number, aoErro = false) {
  passo.value = indice
  await nextTick()
  if (aoErro) return levarAoPrimeiroErro(formulario.value)
  formulario.value?.closest('.p-drawer-content')?.scrollTo?.({ top: 0 })
  if (passoAgora.value === 'pet')
    document.getElementById('nrp-nome')?.focus({ preventScroll: true })
}

/** "Cadastrar hóspede novo": a busca dá lugar aos passos do cadastro, a começar pelo pet. */
function cadastrarNovo() {
  paciente.value = null
  acompanhante.value = null
  novo.value = true
  void irParaOPasso(0)
}

/** De volta à busca; o que já foi preenchido do pet e do responsável fica, se ele voltar. */
async function voltarParaABusca() {
  novo.value = false
  passo.value = 0
  await nextTick()
  document.getElementById('nr-hospede')?.focus({ preventScroll: true })
}

function voltar() {
  if (passo.value === 0) void voltarParaABusca()
  else void irParaOPasso(passo.value - 1)
}

/** Os passos já feitos podem ser revistos pelo número; os da frente, só pelo "Continuar". */
function irPara(indice: number) {
  if (indice < passo.value && !salvando.value) void irParaOPasso(indice)
}

function continuar() {
  const pronto = passoAgora.value === 'pet' ? petPronto() : responsavelPronto()
  if (pronto) void irParaOPasso(passo.value + 1)
  else void levarAoPrimeiroErro(formulario.value)
}

/** O botão principal: "Continuar" nos passos do cadastro, "Criar reserva" na reserva. */
function enviar() {
  if (naReserva.value) void criar()
  else continuar()
}

/** "Usar este cadastro": o pet novo fica com o cliente da casa do aviso, e a reserva vai de novo. */
function usarExistente() {
  const quem = existente.value
  if (!quem) return
  clienteDaCasa.value = {
    id: quem.id,
    nome: quem.nome,
    telefone: quem.telefoneMascarado ?? '',
    pets: [],
  }
  quemResponde.value = 'existente'
  existente.value = null
  errosDoCliente.value = {}
  void criar()
}

/** "É outra pessoa" (só no telefone): o responsável novo vai mesmo assim, e a reserva vai de novo. */
function confirmarOutraPessoa() {
  confirmarNovo.value = true
  existente.value = null
  void criar()
}

/** "Já existe Ana Maria (•••• 1234) na casa.", com o telefone só no final, como a API manda. */
const textoDoExistente = computed(() => {
  const quem = existente.value
  if (!quem) return ''
  return quem.telefoneMascarado
    ? t('reservasDoHotel.nova.novo.existente.aviso', {
        nome: quem.nome,
        telefone: quem.telefoneMascarado,
      })
    : t('reservasDoHotel.nova.novo.existente.avisoSemTelefone', { nome: quem.nome })
})

/** O final do telefone, como a API mostra no aviso ("•••• 1234"): nunca o número inteiro. */
function finalDoTelefone(telefone: string | null | undefined) {
  const digitos = (telefone ?? '').replace(/\D/g, '')
  return digitos.length >= 4 ? `•••• ${digitos.slice(-4)}` : null
}

/** "Cachorro · Médio": a espécie (a escrita, em Outra) e o porte do pet novo, no resumo. */
const resumoDoPet = computed(() => {
  const { especie, especieOutra, porte } = pet.value
  return [
    especie === 'OUTRO' ? especieOutra.trim() : especie ? t(`cadastro.especie.${especie}`) : '',
    porte ? t(`cadastro.porte.${porte}`) : '',
  ]
    .filter(Boolean)
    .join(' · ')
})

const responsavelNoResumo = computed(() => {
  if (quemResponde.value === 'existente')
    return clienteEscolhido.value
      ? t('reservasDoHotel.nova.novo.responsavelDaCasa', { nome: clienteEscolhido.value.nome })
      : ''
  const nome = cliente.value.nome.trim()
  return nome ? t('reservasDoHotel.nova.novo.responsavelNovo', { nome }) : ''
})

/** O pet e quem responde por ele, para o `hospedeNovo` (já validados nos passos). */
function hospedeNovoDoCorpo(): HospedeNovo {
  const doPet = { ...pacienteParaApi(pet.value), porte: pet.value.porte! }
  if (quemResponde.value === 'existente' && clienteEscolhido.value)
    return { paciente: doPet, clienteId: clienteEscolhido.value.id }
  return {
    paciente: doPet,
    cliente: {
      ...clienteParaApi(cliente.value),
      ...(confirmarNovo.value ? { confirmarNovo: true } : {}),
    },
  }
}

/* ----------------------------------------------------------------------------- o período */

const datas = computed(() => datasDoPeriodo(periodo.value, 'MESMO_DIA'))
const entradaData = computed(() => datas.value?.entrada ?? null)
const saidaData = computed(() => datas.value?.saida ?? null)
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/
const horaOk = (valor: string) => !valor || HORA.test(valor)
/** No mesmo dia, a saída depois da entrada (com as horas da política quando em branco). */
const horasDoDiaOk = computed(() =>
  horasDoDiaServem(datas.value, entradaHora.value, saidaHora.value, props.casa.politica),
)
const horasOk = computed(
  () => horaOk(entradaHora.value) && horaOk(saidaHora.value) && horasDoDiaOk.value,
)

/* ------------------------------------------------------------------------------- o mapa */

/**
 * O animal do mapa e da simulação: o hóspede escolhido ou, no hóspede novo, o porte e a espécie
 * (a API pede os dois juntos).
 */
const animal = computed<{ pacienteId: string } | { porte: Porte; especie: Especie } | null>(() => {
  if (!novo.value) return hospede.value ? { pacienteId: hospede.value.id } : null
  const { porte, especie } = pet.value
  return porte && especie ? { porte, especie } : null
})

let rodadaDoMapa = 0
async function lerVagas() {
  const minha = ++rodadaDoMapa
  vagas.value = []
  erroDoMapa.value = ''
  const quem = animal.value
  if (!quem || !entradaData.value || !saidaData.value) {
    carregandoMapa.value = false
    return
  }
  carregandoMapa.value = true
  try {
    const mapa = await lerMapa(
      {
        entradaData: entradaData.value,
        saidaData: saidaData.value,
        ...quem,
        ocupantes: segundo.value ? 2 : 1,
      },
      parceiroQuery(),
    )
    if (minha !== rodadaDoMapa) return
    vagas.value = mapa.vagas
    const escolhida = mapa.vagas.find((v) => v.acomodacaoId === acomodacaoId.value)
    if (escolhida?.impedimentos.length) {
      /* A que veio do mapa (ou a escolhida antes de mudar o período) não serve: diz por quê. */
      if (props.doMapa?.acomodacaoId === escolhida.acomodacaoId)
        vagaDoMapaRecusada.value = {
          nome: escolhida.nome,
          motivos: escolhida.impedimentos.map(rotulos.impedimento).join(', '),
        }
      acomodacaoId.value = null
    }
  } catch (err) {
    if (minha === rodadaDoMapa)
      erroDoMapa.value = lerErroDoCadastro(err, t('reservasDoHotel.nova.erroMapa')).mensagem
  } finally {
    if (minha === rodadaDoMapa) carregandoMapa.value = false
  }
}

watch(
  () => [
    aberta.value,
    JSON.stringify(animal.value),
    segundo.value?.id,
    entradaData.value,
    saidaData.value,
  ],
  () => {
    if (aberta.value) void lerVagas()
  },
)

const nomeDoBloco = computed(() => new Map(props.casa.blocos.map((b) => [b.id, b.nome])))
/** A acomodação do catálogo: o limite dela explica por que não serve ("Porte até Pequeno"). */
const daCasa = computed(() => new Map(props.casa.acomodacoes.map((a) => [a.id, a])))
const opcoesDeVaga = computed(() => {
  /* Vinda do mapa, a acomodação tocada lá aparece já no campo, antes do hóspede ser escolhido. */
  const doMapa = props.doMapa
  if (!vagas.value.length && doMapa && acomodacaoId.value === doMapa.acomodacaoId)
    return [
      {
        rotulo: nomeDoBloco.value.get(doMapa.blocoId) ?? '',
        itens: [{ valor: doMapa.acomodacaoId, rotulo: doMapa.acomodacaoNome, impedida: false }],
      },
    ]
  const grupos = new Map<
    string,
    { rotulo: string; itens: { valor: string; rotulo: string; impedida: boolean }[] }
  >()
  for (const v of vagas.value) {
    const grupo = grupos.get(v.blocoId) ?? {
      rotulo: nomeDoBloco.value.get(v.blocoId) ?? '',
      itens: [],
    }
    grupo.itens.push({
      valor: v.acomodacaoId,
      rotulo: v.impedimentos.length
        ? `${v.nome} · ${rotulos.porQueNaoServe(v.impedimentos, daCasa.value.get(v.acomodacaoId)).join(' · ')}`
        : v.nome,
      impedida: v.impedimentos.length > 0,
    })
    grupos.set(v.blocoId, grupo)
  }
  return [...grupos.values()]
})
const livres = computed(() => vagas.value.filter((v) => !v.impedimentos.length).length)

/**
 * O que o campo da acomodação diz embaixo (e dentro da lista, se aberta): o que falta para ela
 * abrir, que está procurando, quantas servem ou que nenhuma serve.
 */
const situacaoDaVaga = computed<{ texto: string; tom: 'dica' | 'falta' | 'aviso' }>(() => {
  if (!animal.value && props.doMapa && acomodacaoId.value === props.doMapa.acomodacaoId)
    return {
      texto: t('reservasDoHotel.nova.vaga.conferirComHospede', {
        acomodacao: props.doMapa.acomodacaoNome,
      }),
      tom: 'falta',
    }
  if (!animal.value) return { texto: t('reservasDoHotel.nova.vaga.semHospede'), tom: 'falta' }
  if (!entradaData.value) return { texto: t('reservasDoHotel.nova.vaga.semPeriodo'), tom: 'falta' }
  if (carregandoMapa.value) return { texto: t('reservasDoHotel.nova.vaga.procurando'), tom: 'dica' }
  if (erroDoMapa.value) return { texto: erroDoMapa.value, tom: 'aviso' }
  if (!livres.value)
    return { texto: t('reservasDoHotel.nova.vaga.nenhuma', { nome: nomes.value }), tom: 'aviso' }
  return { texto: t('reservasDoHotel.nova.livres', { n: livres.value }, livres.value), tom: 'dica' }
})

/* ------------------------------------------------------------------------- os serviços */

const ativos = computed(() => props.casa.servicos.filter((s) => s.ativo))
function opcoesDaLinha(indice: number): OpcaoDeServico[] {
  const usados = new Set(servicos.value.filter((_, i) => i !== indice).map((s) => s.servico))
  return ativos.value.map((s) => ({
    valor: s.kind,
    rotulo: rotulos.servico(s.kind),
    usado: usados.has(s.kind),
  }))
}
const cabeMaisUm = computed(
  () => servicos.value.length < SERVICOS_MAX && servicos.value.length < ativos.value.length,
)
function acrescentarServico() {
  if (cabeMaisUm.value) servicos.value.push({ servico: null, quantidade: 1 })
}

/** Os serviços por diária escolhidos: a quantidade deles vale para cada dia. */
const porDiaria = computed(() =>
  servicos.value
    .map((s) => ativos.value.find((a) => a.kind === s.servico))
    .filter((s) => s?.porDiaria)
    .map((s) => rotulos.servico(s!.kind)),
)

const servicosDoCorpo = computed(() =>
  servicos.value
    .filter((s) => s.servico && s.quantidade)
    .map((s) => ({ servico: s.servico!, quantidade: s.quantidade! })),
)

/* ------------------------------------------------------------------------- a simulação */

/** O período, a acomodação e os serviços: o que a simulação e a reserva levam além do animal. */
const daReserva = computed(() => {
  if (!entradaData.value || !saidaData.value || !acomodacaoId.value || !horasOk.value) return null
  return {
    acomodacaoId: acomodacaoId.value,
    entradaData: entradaData.value,
    saidaData: saidaData.value,
    ...(entradaHora.value ? { entradaHora: entradaHora.value } : {}),
    ...(saidaHora.value ? { saidaHora: saidaHora.value } : {}),
    ...(servicosDoCorpo.value.length ? { servicos: servicosDoCorpo.value } : {}),
  }
})

const base = computed(() => {
  const quem = animal.value
  if (!quem || !daReserva.value) return null
  return {
    ...quem,
    ...(segundo.value ? { acompanhantePacienteId: segundo.value.id } : {}),
    ...daReserva.value,
  }
})

let espera: ReturnType<typeof setTimeout> | null = null
let rodada = 0
watch(
  () => (aberta.value && base.value ? JSON.stringify(base.value) : null),
  (chave) => {
    if (espera) clearTimeout(espera)
    simulacao.value = null
    erroDaSimulacao.value = ''
    recusadoPorOcupado.value = false
    erroAoCriar.value = null
    rodada++
    simulando.value = Boolean(chave)
    if (!chave) return
    espera = setTimeout(async () => {
      const minha = ++rodada
      try {
        const resposta = await simularReserva(base.value!, parceiroQuery())
        if (minha === rodada) simulacao.value = resposta
      } catch (err) {
        if (minha === rodada)
          erroDaSimulacao.value = lerErroDoCadastro(
            err,
            t('reservasDoHotel.nova.erroSimular'),
          ).mensagem
      } finally {
        if (minha === rodada) simulando.value = false
      }
    }, 400)
  },
)
onBeforeUnmount(() => {
  if (espera) clearTimeout(espera)
})

/** O animal já tem reserva no período: pela simulação ou pela recusa da API ao criar. */
const ocupado = computed(() => Boolean(simulacao.value?.petJaHospedado) || recusadoPorOcupado.value)
/** A acomodação escolhida não serve (corrida: outra reserva entrou entre o mapa e a simulação). */
const indisponivel = computed(() =>
  Boolean(simulacao.value && !simulacao.value.petJaHospedado && !simulacao.value.disponivel),
)
const bloqueada = computed(() => ocupado.value || indisponivel.value)

/* ------------------------------------------------------------------------------- criar */

const opcoesDeOrigem = computed(() =>
  ORIGENS_DO_BALCAO.map((valor) => ({ valor, rotulo: rotulos.origem(valor) })),
)

const secaoDoHospede = ref<HTMLElement | null>(null)
const secaoDoPeriodo = ref<HTMLElement | null>(null)
const secaoDaVaga = ref<HTMLElement | null>(null)

/** Leva até o primeiro campo que falta, sem animação para quem pediu menos movimento. */
async function levarAte(secao: HTMLElement | null, campoId?: string) {
  await nextTick()
  const calmo = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  secao?.scrollIntoView({ block: 'center', behavior: calmo ? 'auto' : 'smooth' })
  if (campoId) document.getElementById(campoId)?.focus({ preventScroll: true })
}

/** Os campos do pet que o passo dele mostra; os do responsável que só ele tem (o nome é dos dois). */
const CAMPOS_DO_PET = new Set(['nome', 'especie', 'especieOutra', 'porte'])
const CAMPOS_SO_DO_CLIENTE = new Set([
  'cpf',
  'telefone',
  'telefoneSecundario',
  'emergenciaTelefone',
  'email',
])

/**
 * O contato do responsável novo já é de um cliente da casa: não é erro, é uma pergunta, feita ali
 * na reserva. O 409 `RESPONSAVEL_EXISTENTE` traz quem é; o `CPF_JA_CADASTRADO` (o CPF de um cliente
 * inativo) traz só o `clienteId`, e o nome vem do cadastro dele. `false`: não deu para saber quem é.
 */
async function avisarQuemJaExiste(lido: ErroDoCadastro) {
  if (lido.responsavelExistente) existente.value = lido.responsavelExistente
  else if (lido.codigo === 'CPF_JA_CADASTRADO' && lido.clienteId) {
    try {
      const doCpf = await obterCliente(lido.clienteId, parceiroQuery())
      existente.value = {
        motivo: 'CPF',
        id: doCpf.id,
        nome: doCpf.nome,
        telefoneMascarado: finalDoTelefone(doCpf.telefone),
        podeConfirmar: false,
      }
    } catch {
      return false
    }
  } else return false
  confirmarNovo.value = false
  return true
}

/**
 * A recusa que é do cadastro volta ao passo dele, com o aviso no campo: o CPF ou o telefone
 * recusado (o `campo` deles) e o porte que faltou (`hospedeNovo.paciente.porte`). `false`: a recusa
 * é da reserva.
 */
function devolveAoCadastro(lido: ErroDoCadastro) {
  const [, dono, nome] = /^hospedeNovo\.(paciente|cliente)\.(\w+)$/.exec(lido.campo ?? '') ?? []
  if (lido.codigo === 'PORTE_NAO_INFORMADO' || (dono === 'paciente' && CAMPOS_DO_PET.has(nome!))) {
    errosDoPet.value =
      lido.codigo === 'PORTE_NAO_INFORMADO'
        ? { porte: t('reservasDoHotel.nova.novo.faltaPorte') }
        : { [nome!]: lido.mensagem }
    void irParaOPasso(0, true)
    return true
  }
  const doCliente =
    dono === 'cliente' ? nome : lido.campo && CAMPOS_SO_DO_CLIENTE.has(lido.campo) ? lido.campo : ''
  if (doCliente && quemResponde.value === 'novo') {
    errosDoCliente.value = { [doCliente]: lido.mensagem }
    void irParaOPasso(1, true)
    return true
  }
  return false
}

async function criar() {
  tentou.value = true
  if (novo.value) {
    if (!petPronto()) return irParaOPasso(0, true)
    if (!responsavelPronto()) return irParaOPasso(1, true)
  } else if (!hospede.value) return levarAte(secaoDoHospede.value, 'nr-hospede')
  if (!entradaData.value || !horasOk.value) return levarAte(secaoDoPeriodo.value)
  if (!acomodacaoId.value) return levarAte(secaoDaVaga.value)
  if (!daReserva.value || !base.value || bloqueada.value) return levarAte(secaoDoPeriodo.value)
  const comum = {
    ...daReserva.value,
    origem: origem.value,
    ...(observacao.value.trim() ? { observacao: observacao.value.trim() } : {}),
    ...(props.inicio ? { esperaId: props.inicio.esperaId } : {}),
  }
  /* O hóspede novo vai na mesma chamada: cadastro e reserva nascem juntos, ou nenhum dos dois. */
  const corpo: NovaReserva | NovaReservaComHospedeNovo = novo.value
    ? { ...comum, hospedeNovo: hospedeNovoDoCorpo() }
    : {
        pacienteId: hospede.value!.id,
        ...(segundo.value ? { acompanhantePacienteId: segundo.value.id } : {}),
        ...comum,
      }
  salvando.value = true
  try {
    const reserva = await criarReserva(corpo, chaveador.para(corpo), parceiroQuery())
    chaveador.concluir()
    const cadastrado = reserva.hospedeCadastrado
    if (cadastrado) {
      /* Com o hóspede novo, a gaveta fica: a confirmação e a ficha do pet novo. */
      pronta.value = {
        reserva,
        pacienteId: cadastrado.pacienteId,
        pet: nomes.value,
        doPet: resumoDoPet.value,
        responsavel: responsavelAgora(),
        texto: cadastrado.clienteNovo
          ? t('reservasDoHotel.nova.novo.cadastradoComResponsavel', {
              pet: nomes.value,
              responsavel: cliente.value.nome.trim(),
            })
          : t('reservasDoHotel.nova.novo.cadastrado', { pet: nomes.value }),
      }
      await nextTick()
      /* O formulário era mais comprido: a confirmação começa do alto da gaveta. */
      secaoDaPronta.value?.closest('.p-drawer-content')?.scrollTo?.({ top: 0 })
      document.getElementById('nr-ver-reserva')?.focus({ preventScroll: true })
      return
    }
    toast.add({
      severity: 'success',
      summary: t('reservasDoHotel.nova.criada', { nome: nomes.value }),
      detail: rotulos.periodo(reserva.entradaPrevista, reserva.saidaPrevista),
      life: 5000,
    })
    aberta.value = false
    emit('criada', reserva)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    if (novo.value && quemResponde.value === 'novo' && (await avisarQuemJaExiste(lido))) {
      /* Os botões do aviso já soltos, o foco vai no primeiro ("Usar este cadastro"). */
      salvando.value = false
      void levarAoPrimeiroErro(formulario.value)
      return
    }
    /* O toast fica no pé da gaveta (não tapa o X); dentro dela, um aviso só, no assunto do erro. */
    toast.add({
      severity: 'error',
      summary: t('reservasDoHotel.nova.erroCriar'),
      detail: lido.mensagem,
      life: 8000,
    })
    if (novo.value && devolveAoCadastro(lido)) return
    if (lido.codigo === 'PET_JA_HOSPEDADO_NO_PERIODO') recusadoPorOcupado.value = true
    else
      erroAoCriar.value = {
        mensagem: lido.mensagem,
        daAcomodacao: ERROS_DA_ACOMODACAO.has(lido.codigo),
      }
    void levarAte(erroAoCriar.value?.daAcomodacao ? secaoDaVaga.value : secaoDoPeriodo.value)
  } finally {
    salvando.value = false
  }
}

/**
 * Quem responde pelo pet novo, como foi para a reserva: o cliente da casa (com o telefone já
 * formatado pela busca) ou o novo, com o telefone como foi digitado (quem normaliza é a API).
 */
function responsavelAgora(): Pronta['responsavel'] {
  if (quemResponde.value === 'existente') {
    const quem = clienteEscolhido.value
    return quem ? { nome: quem.nome, telefone: quem.telefone } : null
  }
  const nome = cliente.value.nome.trim()
  return nome ? { nome, telefone: cliente.value.telefone.trim() } : null
}

type LinhaDoResumo = { id: string; icone: string; rotulo: string; valor: string; detalhe: string }

/**
 * O resumo da reserva criada, uma linha por assunto: o hóspede, quem responde, a acomodação (com o
 * corredor e o tipo, como no mapa), o período com as diárias, os serviços e, para quem vê
 * dinheiro, o total com o sinal.
 */
const linhasDaPronta = computed<LinhaDoResumo[]>(() => {
  const feita = pronta.value
  if (!feita) return []
  const r = feita.reserva
  const linhas: LinhaDoResumo[] = [
    {
      id: 'hospede',
      icone: 'ph ph-paw-print',
      rotulo: t('reservasDoHotel.nova.hospede'),
      valor: feita.pet,
      detalhe: feita.doPet,
    },
  ]
  if (feita.responsavel)
    linhas.push({
      id: 'responsavel',
      icone: 'ph ph-user',
      rotulo: t('reservasDoHotel.nova.novo.passos.responsavel'),
      valor: feita.responsavel.nome,
      detalhe: feita.responsavel.telefone,
    })
  const acomodacao = daCasa.value.get(r.acomodacaoId)
  const nomeDaAcomodacao =
    acomodacao?.nome ??
    (props.doMapa?.acomodacaoId === r.acomodacaoId ? props.doMapa.acomodacaoNome : '')
  if (nomeDaAcomodacao)
    linhas.push({
      id: 'acomodacao',
      icone: 'ph ph-door',
      rotulo: t('reservasDoHotel.nova.onde'),
      valor: nomeDaAcomodacao,
      detalhe: acomodacao
        ? [
            acomodacao.blocoNome || nomeDoBloco.value.get(acomodacao.blocoId),
            tipoQueAcrescenta(acomodacao.nome, acomodacao.tipoNome, rotulos.intl()),
          ]
            .filter(Boolean)
            .join(' · ')
        : '',
    })
  if (r.entradaPrevista && r.saidaPrevista)
    linhas.push({
      id: 'periodo',
      icone: 'ph ph-calendar-blank',
      rotulo: t('reservasDoHotel.nova.quando'),
      valor: rotulos.periodo(r.entradaPrevista, r.saidaPrevista),
      detalhe: r.diarias ? rotulos.diarias(r.diarias) : '',
    })
  if (r.servicos?.length)
    linhas.push({
      id: 'servicos',
      icone: 'ph ph-sparkle',
      rotulo: t('reservasDoHotel.nova.servicos'),
      valor: r.servicos
        .map((s) =>
          s.quantidade > 1
            ? `${rotulos.servico(s.servico)} × ${s.quantidade}`
            : rotulos.servico(s.servico),
        )
        .join(', '),
      detalhe: '',
    })
  if (veDinheiro.value && r.orcamento)
    linhas.push({
      id: 'total',
      icone: 'ph ph-receipt',
      rotulo: t('reservasDoHotel.orcamento.total'),
      valor: rotulos.dinheiro(r.orcamento.totalCentavos),
      detalhe: r.orcamento.sinalCentavos
        ? t('reservasDoHotel.nova.novo.pronta.sinalDe', {
            sinal: rotulos.dinheiro(r.orcamento.sinalCentavos),
          })
        : '',
    })
  return linhas
})

/** O selo do estado em que a reserva nasceu (Pendente, à espera do sinal, ou já Confirmada). */
const seloDaPronta = computed(() => {
  const status = pronta.value?.reserva.status
  return status ? { ...SELO_DO_STATUS[status], texto: rotulos.status(status) } : null
})

/**
 * O que falta depois de criar: o sinal, que tira a reserva do Pendente (o pagamento se registra
 * nela, pelo "Ver a reserva"), e o resto do cadastro, na ficha do pet novo.
 */
const passosDaPronta = computed(() => {
  const feita = pronta.value
  if (!feita) return []
  const passos: {
    id: 'sinal' | 'ficha'
    icone: string
    tom: string
    titulo: string
    texto: string
  }[] = []
  if (feita.reserva.status === 'PENDENTE') {
    const sinal = feita.reserva.orcamento?.sinalCentavos
    passos.push({
      id: 'sinal',
      icone: 'ph ph-hand-coins',
      tom: 'atencao',
      titulo: t('reservasDoHotel.nova.novo.pronta.receberSinal'),
      texto:
        veDinheiro.value && sinal
          ? t('reservasDoHotel.nova.novo.pronta.sinalTexto', { sinal: rotulos.dinheiro(sinal) })
          : t('reservasDoHotel.nova.novo.pronta.sinalTextoSemValor'),
    })
  }
  if (podeVerFicha.value)
    passos.push({
      id: 'ficha',
      icone: 'ph ph-identification-card',
      tom: '',
      titulo: t('reservasDoHotel.nova.novo.pronta.completarCadastro'),
      texto: t('reservasDoHotel.nova.novo.pronta.completar'),
    })
  return passos
})

/** A ficha do pet novo (e do responsável dele), onde o resto do cadastro se completa. */
function abrirAFicha() {
  const id = pronta.value?.pacienteId
  if (!id) return
  indoParaAFicha = true
  aberta.value = false
  void router.push(`/clinica/ficha/${id}`)
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('reservasDoHotel.nova.titulo')"
    icone="ph ph-calendar-plus"
    largura="40rem"
  >
    <!-- O hóspede novo: os passos no alto, como no cadastro do paciente. -->
    <ol
      v-if="novo && !pronta"
      class="nr__passos"
      :aria-label="t('reservasDoHotel.nova.novo.passos.rotulo')"
    >
      <li
        v-for="(item, indice) in passos"
        :key="item.id"
        class="nr__passo"
        :class="{ 'nr__passo--feito': indice < passo, 'nr__passo--agora': indice === passo }"
      >
        <Button
          unstyled
          type="button"
          class="nr__ir"
          :disabled="indice >= passo || salvando"
          :aria-current="indice === passo ? 'step' : undefined"
          @click="irPara(indice)"
        >
          <span class="nr__numero" aria-hidden="true">
            <i v-if="indice < passo" class="ph ph-check" />
            <template v-else>{{ indice + 1 }}</template>
          </span>
          <span class="nr__nome">{{ item.rotulo }}</span>
        </Button>
      </li>
    </ol>

    <!--
      Criada com o hóspede novo: no lugar do formulário, o visto com o estado, o resumo da reserva e
      os próximos passos. "Ver a reserva" fica no pé.
    -->
    <section
      v-if="pronta"
      ref="secaoDaPronta"
      class="nr__pronta"
      aria-labelledby="nr-pronta-titulo"
    >
      <header class="nr__pronta-topo" role="status">
        <span class="ui-ladrilho ui-ladrilho--ok nr__pronta-visto" aria-hidden="true">
          <i class="ph ph-check-fat" />
        </span>
        <div class="nr__pronta-titulos">
          <h3 id="nr-pronta-titulo">
            {{ t('reservasDoHotel.nova.criada', { nome: pronta.pet }) }}
          </h3>
          <p>{{ pronta.texto }}</p>
        </div>
        <span
          v-if="seloDaPronta"
          class="ui-selo nr__pronta-selo"
          :class="seloDaPronta.tom ? `ui-selo--${seloDaPronta.tom}` : ''"
        >
          <i :class="seloDaPronta.icone" aria-hidden="true" />
          {{ seloDaPronta.texto }}
        </span>
      </header>

      <section class="eg__grupo" aria-labelledby="nr-pronta-resumo">
        <h4 id="nr-pronta-resumo" class="eg__grupo-titulo">
          {{ t('reservasDoHotel.nova.novo.pronta.resumo') }}
        </h4>
        <dl class="nr__dados">
          <div v-for="linha in linhasDaPronta" :key="linha.id" class="nr__dado">
            <dt>
              <i :class="linha.icone" aria-hidden="true" />
              <span>{{ linha.rotulo }}</span>
            </dt>
            <dd>
              <span class="nr__dado-valor">{{ linha.valor }}</span>
              <span v-if="linha.detalhe" class="nr__dado-detalhe">{{ linha.detalhe }}</span>
            </dd>
          </div>
        </dl>
      </section>

      <section v-if="passosDaPronta.length" class="eg__grupo" aria-labelledby="nr-pronta-passos">
        <h4 id="nr-pronta-passos" class="eg__grupo-titulo">
          {{ t('reservasDoHotel.nova.novo.pronta.proximos') }}
        </h4>
        <ul class="nr__proximos">
          <li v-for="item in passosDaPronta" :key="item.id" class="nr__proximo">
            <span
              class="ui-ladrilho ui-ladrilho--p"
              :class="item.tom ? `ui-ladrilho--${item.tom}` : ''"
              aria-hidden="true"
            >
              <i :class="item.icone" />
            </span>
            <span class="nr__proximo-texto">
              <span class="nr__proximo-titulo">{{ item.titulo }}</span>
              <span>{{ item.texto }}</span>
            </span>
            <Button
              v-if="item.id === 'ficha'"
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-identification-card"
              :label="t('reservasDoHotel.nova.novo.pronta.abrirFicha')"
              class="nr__proximo-acao"
              @click="abrirAFicha"
            />
          </li>
        </ul>
      </section>
    </section>

    <form
      v-else
      id="nova-reserva"
      ref="formulario"
      class="eg nr"
      novalidate
      @submit.prevent="enviar"
    >
      <p v-if="dicaDoPasso" class="nr__dica">{{ dicaDoPasso }}</p>

      <!-- 1. O pet do hóspede novo: o essencial e o porte, que escolhe a acomodação. -->
      <PacienteCampos
        v-if="!naReserva && passoAgora === 'pet'"
        id="nrp"
        v-model="pet"
        parte="essencial"
        porte-obrigatorio
        :erros="errosDoPet"
        :desabilitado="salvando"
      />

      <!-- 2. Quem responde por ele: um cliente da casa ou um novo, só com o contato. -->
      <template v-else-if="!naReserva">
        <SelectButton
          v-model="quemResponde"
          :options="opcoesDeResponsavel"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          :aria-label="t('cadastro.novo.responsavel')"
          :disabled="salvando"
        />

        <div v-if="quemResponde === 'existente'" class="eg__secao">
          <label class="eg__rotulo" for="nr-cliente">{{
            t('cadastro.novo.procurarCliente')
          }}</label>
          <AutoComplete
            ref="campoDoCliente"
            v-model="clienteDaCasa"
            input-id="nr-cliente"
            :suggestions="sugestoesDeCliente"
            option-label="nome"
            :placeholder="t('cadastro.novo.procurarExemplo')"
            :empty-search-message="t('cadastro.novo.nenhumCliente')"
            :invalid="faltaCliente"
            :disabled="salvando"
            force-selection
            @complete="buscarClientes"
            @click="abrirClientes"
            @keydown.down="abrirClientes"
          >
            <template #option="{ option }">
              <span class="nr__cliente">
                <span class="nr__cliente-nome">{{ option.nome }}</span>
                <span v-if="metaDoCliente(option)" class="nr__cliente-meta">{{
                  metaDoCliente(option)
                }}</span>
              </span>
            </template>
          </AutoComplete>
          <small v-if="faltaCliente" class="eg__invalido" role="alert">{{
            t('cadastro.novo.faltaCliente')
          }}</small>
        </div>

        <ClienteCampos
          v-else
          id="nrc"
          v-model="cliente"
          :erros="errosDoCliente"
          :desabilitado="salvando"
          sem-endereco
        />
      </template>

      <!-- 3. A reserva: a de sempre, ou o último passo do hóspede novo. -->
      <template v-else>
        <section ref="secaoDoHospede" class="eg__grupo">
          <h3 class="eg__grupo-titulo">{{ t('reservasDoHotel.nova.quem') }}</h3>
          <template v-if="novo">
            <div class="nr__novo">
              <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
                <i class="ph ph-paw-print" />
              </span>
              <span class="nr__novo-texto">
                <strong>{{ pet.nome }}</strong>
                <span v-if="resumoDoPet">{{ resumoDoPet }}</span>
                <span v-if="responsavelNoResumo">{{ responsavelNoResumo }}</span>
              </span>
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-pencil-simple"
                :label="t('reservasDoHotel.nova.novo.editar')"
                :disabled="salvando"
                @click="irPara(0)"
              />
            </div>
            <!--
              O telefone ou o CPF do responsável novo já é de um cliente da casa (a recusa ao criar):
              "Usar este cadastro" ou, só no telefone, "É outra pessoa". Os dois mandam de novo.
            -->
            <div
              v-if="existente && quemResponde === 'novo'"
              class="nr__existente"
              data-campo-com-erro
            >
              <p class="eg__aviso" role="alert">
                <i class="ph ph-info" aria-hidden="true" />
                <span>{{ textoDoExistente }}</span>
              </p>
              <div class="nr__existente-acoes">
                <Button
                  type="button"
                  size="small"
                  icon="ph ph-user-check"
                  :label="t('reservasDoHotel.nova.novo.existente.usar')"
                  :disabled="salvando"
                  @click="usarExistente"
                />
                <Button
                  v-if="existente.podeConfirmar"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-user-plus"
                  :label="t('reservasDoHotel.nova.novo.existente.outraPessoa')"
                  :disabled="salvando"
                  @click="confirmarOutraPessoa"
                />
              </div>
            </div>
            <small v-else class="eg__dica">{{
              t('reservasDoHotel.nova.novo.juntoComAReserva')
            }}</small>
          </template>
          <template v-else>
            <div class="eg__secao">
              <label class="eg__rotulo" for="nr-hospede">{{
                t('reservasDoHotel.nova.hospede')
              }}</label>
              <AutoComplete
                ref="campoDoPaciente"
                v-model="paciente"
                input-id="nr-hospede"
                :suggestions="sugestoes"
                :option-label="rotuloDoPaciente"
                :placeholder="t('fila.buscarPaciente')"
                :empty-search-message="
                  podeCadastrar && !inicio ? t('reservasDoHotel.nova.novo.buscaVazia') : undefined
                "
                :invalid="tentou && !hospede"
                :disabled="salvando || Boolean(inicio)"
                force-selection
                @complete="buscar"
                @click="abrirLista"
                @keydown.down="abrirLista"
              >
                <template #option="{ option }">
                  <OpcaoDoPaciente :paciente="option">{{
                    rotuloDoPaciente(option)
                  }}</OpcaoDoPaciente>
                </template>
              </AutoComplete>
              <small v-if="tentou && !hospede" class="eg__invalido" role="alert">{{
                t('reservasDoHotel.nova.faltaHospede')
              }}</small>
              <!-- Quem nunca veio: o cadastro em passos, junto com a reserva (pede `paciente.escrever`). -->
              <Button
                v-if="podeCadastrar && !inicio"
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-plus"
                :label="t('reservasDoHotel.nova.novo.cadastrar')"
                :disabled="salvando"
                class="nr__mais"
                @click="cadastrarNovo"
              />
            </div>
            <div class="eg__secao">
              <label class="eg__rotulo" for="nr-acompanhante">
                {{ t('reservasDoHotel.nova.acompanhante') }}
                <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
              </label>
              <AutoComplete
                ref="campoDoAcompanhante"
                v-model="acompanhante"
                input-id="nr-acompanhante"
                :suggestions="sugestoes"
                :option-label="rotuloDoPaciente"
                :placeholder="
                  hospede ? t('fila.buscarPaciente') : t('reservasDoHotel.nova.acompanhanteAntes')
                "
                :disabled="salvando || !hospede"
                force-selection
                @complete="buscarAcompanhante"
                @click="abrirAcompanhantes"
                @keydown.down="abrirAcompanhantes"
              >
                <template #option="{ option }">
                  <OpcaoDoPaciente :paciente="option">{{
                    rotuloDoPaciente(option)
                  }}</OpcaoDoPaciente>
                </template>
              </AutoComplete>
              <small class="eg__dica">{{ t('reservasDoHotel.nova.acompanhanteDica') }}</small>
            </div>
          </template>
        </section>

        <section ref="secaoDoPeriodo" class="eg__grupo">
          <h3 id="nr-periodo" class="eg__grupo-titulo">{{ t('reservasDoHotel.nova.quando') }}</h3>
          <PeriodoDaGaveta
            v-model="periodo"
            um-toque="MESMO_DIA"
            rotulo-id="nr-periodo"
            :minimo="hoje"
            :invalido="tentou && !entradaData"
            :desabilitado="salvando"
          />
          <div class="eg__linha">
            <div class="eg__secao">
              <label class="eg__rotulo" for="nr-entrada">{{
                t('reservasDoHotel.nova.entradaHora')
              }}</label>
              <InputMask
                id="nr-entrada"
                v-model="entradaHora"
                mask="99:99"
                :placeholder="casa.politica.horarioDeEntrada"
                :invalid="!horaOk(entradaHora)"
                :disabled="salvando"
              />
            </div>
            <div class="eg__secao">
              <label class="eg__rotulo" for="nr-saida">{{
                t('reservasDoHotel.nova.saidaHora')
              }}</label>
              <InputMask
                id="nr-saida"
                v-model="saidaHora"
                mask="99:99"
                :placeholder="casa.politica.horarioDeSaida"
                :invalid="!horaOk(saidaHora) || !horasDoDiaOk"
                :disabled="salvando"
              />
            </div>
          </div>
          <small v-if="!horasDoDiaOk" class="eg__invalido" role="alert">{{
            t('reservasDoHotel.nova.periodo.horasDoDia')
          }}</small>
          <small v-else class="eg__dica">{{ t('reservasDoHotel.nova.horasDica') }}</small>

          <!--
          O aviso do período, um só: o animal já tem reserva nele (pela simulação ou pela recusa ao
          criar), a API recusou a reserva, ou a simulação não respondeu.
        -->
          <p v-if="ocupado" id="nr-aviso-do-periodo" class="eg__erro" role="alert">
            <i class="ph ph-calendar-x" aria-hidden="true" />
            <span>{{ t('reservasDoHotel.nova.jaHospedadoNome', { nome: nomes }) }}</span>
          </p>
          <p
            v-else-if="erroAoCriar && !erroAoCriar.daAcomodacao"
            id="nr-aviso-do-periodo"
            class="eg__erro"
            role="alert"
          >
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ erroAoCriar.mensagem }}</span>
          </p>
          <p v-else-if="erroDaSimulacao" class="eg__aviso" role="alert">
            <i class="ph ph-warning" aria-hidden="true" />
            <span>{{ erroDaSimulacao }}</span>
          </p>
        </section>

        <section ref="secaoDaVaga" class="eg__grupo">
          <h3 id="nr-onde" class="eg__grupo-titulo">{{ t('reservasDoHotel.nova.onde') }}</h3>
          <Select
            v-model="acomodacaoId"
            :options="opcoesDeVaga"
            option-label="rotulo"
            option-value="valor"
            option-group-label="rotulo"
            option-group-children="itens"
            option-disabled="impedida"
            :placeholder="t('reservasDoHotel.nova.escolhaVaga')"
            :empty-message="situacaoDaVaga.texto"
            :loading="carregandoMapa"
            aria-labelledby="nr-onde"
            :invalid="tentou && !acomodacaoId"
            :disabled="salvando"
          />
          <p v-if="erroAoCriar?.daAcomodacao" id="nr-aviso-da-vaga" class="eg__erro" role="alert">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ erroAoCriar.mensagem }}</span>
          </p>
          <p
            v-else-if="indisponivel && simulacao"
            id="nr-aviso-da-vaga"
            class="eg__erro"
            role="alert"
          >
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{
              t('reservasDoHotel.nova.indisponivel', {
                motivos: simulacao.impedimentos.map(rotulos.impedimento).join(', '),
              })
            }}</span>
          </p>
          <p v-else-if="vagaDoMapaRecusada && !acomodacaoId" class="eg__aviso" role="status">
            <i class="ph ph-warning" aria-hidden="true" />
            <span>{{
              t('reservasDoHotel.nova.vaga.doMapaNaoServe', {
                acomodacao: vagaDoMapaRecusada.nome,
                nome: nomes,
                motivos: vagaDoMapaRecusada.motivos,
              })
            }}</span>
          </p>
          <small
            v-else
            :class="
              tentou && !acomodacaoId
                ? 'eg__invalido'
                : situacaoDaVaga.tom === 'dica'
                  ? 'eg__dica'
                  : 'eg__dica nr__falta'
            "
            aria-live="polite"
          >
            <i
              v-if="situacaoDaVaga.tom !== 'dica'"
              :class="situacaoDaVaga.tom === 'aviso' ? 'ph ph-warning' : 'ph ph-arrow-up'"
              aria-hidden="true"
            />
            {{
              tentou && !acomodacaoId && hospede && entradaData && !carregandoMapa
                ? t('reservasDoHotel.nova.faltaVaga')
                : situacaoDaVaga.texto
            }}
          </small>
          <Button
            v-if="erroDoMapa"
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-arrow-clockwise"
            :label="t('common.tryAgain')"
            class="nr__mais"
            @click="lerVagas"
          />
        </section>

        <section class="eg__grupo">
          <h3 class="eg__grupo-titulo">{{ t('reservasDoHotel.nova.servicos') }}</h3>
          <LinhaDoServico
            v-for="(s, i) in servicos"
            :key="i"
            v-model:servico="s.servico"
            v-model:quantidade="s.quantidade"
            :opcoes="opcoesDaLinha(i)"
            :desabilitado="salvando"
            @tirar="servicos.splice(i, 1)"
          />
          <small v-if="porDiaria.length" class="eg__dica">{{
            t('reservasDoHotel.nova.porDiaria', { servicos: porDiaria.join(', ') })
          }}</small>
          <Button
            v-if="ativos.length"
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-plus"
            :label="t('reservasDoHotel.nova.acrescentarServico')"
            :disabled="salvando || !cabeMaisUm"
            class="nr__mais"
            @click="acrescentarServico"
          />
          <small v-else class="eg__dica">{{ t('reservasDoHotel.nova.semServicos') }}</small>
        </section>

        <div class="eg__linha">
          <div class="eg__secao">
            <label class="eg__rotulo" for="nr-origem">{{ t('reservasDoHotel.nova.origem') }}</label>
            <Select
              v-model="origem"
              input-id="nr-origem"
              :options="opcoesDeOrigem"
              option-label="rotulo"
              option-value="valor"
              :disabled="salvando"
            />
          </div>
        </div>
        <div class="eg__secao">
          <label class="eg__rotulo" for="nr-obs">
            {{ t('reservasDoHotel.nova.observacao') }}
            <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </label>
          <Textarea
            id="nr-obs"
            v-model="observacao"
            rows="2"
            auto-resize
            :maxlength="OBSERVACAO_MAX"
            :disabled="salvando"
          />
        </div>

        <section v-if="simulacao && !bloqueada" class="eg__grupo nr__previa" aria-live="polite">
          <p class="nr__resumo">
            <i class="ph ph-receipt" aria-hidden="true" />
            <span>{{
              [
                rotulos.periodo(simulacao.entrada, simulacao.saida),
                rotulos.diarias(simulacao.diarias),
                veDinheiro && simulacao.orcamento
                  ? t('reservasDoHotel.nova.total', {
                      total: rotulos.dinheiro(simulacao.orcamento.totalCentavos),
                      sinal: rotulos.dinheiro(simulacao.orcamento.sinalCentavos),
                    })
                  : '',
              ]
                .filter(Boolean)
                .join(' · ')
            }}</span>
          </p>
        </section>
        <p v-else-if="simulando" class="eg__dica nr__calculando" aria-live="polite">
          <i class="ph ph-spinner-gap" aria-hidden="true" />
          {{ t('reservasDoHotel.nova.calculando') }}
        </p>
      </template>
    </form>
    <template #pe>
      <!-- Criada com o hóspede novo: a reserva (o X também vai para ela); a ficha fica no passo dela. -->
      <template v-if="pronta">
        <Button
          id="nr-ver-reserva"
          type="button"
          icon="ph ph-calendar-check"
          :label="t('reservasDoHotel.nova.novo.pronta.verReserva')"
          @click="aberta = false"
        />
      </template>
      <template v-else>
        <!--
          Bloqueado, o "Criar reserva" diz por quê ao lado (o molde do Editar aplicação da vacina): o
          aviso com o que fazer está no período ou na acomodação.
        -->
        <p v-if="naReserva && bloqueada" id="nr-bloqueio" class="nr__porque">
          <i class="ph ph-lock-simple" aria-hidden="true" />
          <span>{{
            ocupado
              ? t('reservasDoHotel.nova.bloqueio.ocupado', { nome: nomes })
              : t('reservasDoHotel.nova.bloqueio.vaga')
          }}</span>
        </p>
        <Button
          v-if="!novo"
          type="button"
          severity="secondary"
          outlined
          :label="t('cadastro.cancelar')"
          :disabled="salvando"
          @click="aberta = false"
        />
        <!-- No hóspede novo: do primeiro passo, de volta à busca; dos outros, ao passo anterior. -->
        <Button
          v-else
          type="button"
          severity="secondary"
          outlined
          :icon="passo === 0 ? 'ph ph-magnifying-glass' : 'ph ph-arrow-left'"
          :label="
            passo === 0 ? t('reservasDoHotel.nova.novo.voltarParaBusca') : t('cadastro.novo.voltar')
          "
          :disabled="salvando"
          @click="voltar"
        />
        <Button
          type="submit"
          form="nova-reserva"
          :icon="naReserva ? 'ph ph-check' : 'ph ph-arrow-right'"
          :icon-pos="naReserva ? 'left' : 'right'"
          :label="naReserva ? t('reservasDoHotel.nova.criar') : t('cadastro.novo.continuar')"
          :loading="salvando"
          :disabled="naReserva && bloqueada"
          :aria-describedby="naReserva && bloqueada ? 'nr-bloqueio' : undefined"
        />
      </template>
    </template>
  </CadastroGaveta>
</template>

<style scoped>
/* Nada dentro da gaveta passa da largura dela (o passo do serviço vazava 65 px, 08/12/2026). */
.nr,
.nr > * {
  min-width: 0;
}

.nr__mais {
  justify-self: start;
}

/*
 * Os passos do hóspede novo no alto, como no cadastro do paciente: número na bolinha e o nome ao
 * lado, ligados por um fio. O de agora na cor principal; os feitos, com o visto, voltam pelo clique.
 */
.nr__passos {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.nr__passo {
  min-width: 0;
}

.nr__passo:not(:last-child) .nr__ir::after {
  flex: 1 0 10px;
  height: 2px;
  border-radius: 2px;
  background: var(--linha);
  content: '';
}

.nr__passo--feito:not(:last-child) .nr__ir::after {
  background: color-mix(in oklab, var(--p-primary-color) 55%, var(--linha));
}

.nr__ir {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 8px;
  padding: 2px 6px 2px 2px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--tinta-3);
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  text-align: start;
  cursor: default;
}

.nr__passo--feito .nr__ir {
  color: var(--tinta-2);
  cursor: pointer;
}

.nr__passo--feito .nr__ir:hover {
  background: color-mix(in oklab, var(--linha) 60%, transparent);
}

.nr__ir:focus-visible {
  outline: 2px solid var(--p-primary-color);
  outline-offset: 2px;
}

.nr__passo--agora .nr__ir {
  color: var(--tinta);
  font-weight: 700;
}

.nr__numero {
  display: grid;
  flex: none;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 1.5px solid var(--linha);
  border-radius: 50%;
  font-family: var(--font-dados);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
}

.nr__passo--agora .nr__numero {
  border-color: var(--p-primary-color);
  background: var(--p-primary-color);
  color: var(--p-primary-contrast-color);
}

.nr__passo--feito .nr__numero {
  border-color: color-mix(in oklab, var(--p-primary-color) 55%, var(--linha));
  background: color-mix(in oklab, var(--p-primary-color) 18%, transparent);
  color: var(--tinta);
  font-size: 15px;
}

.nr__nome {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nr__dica {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

/* O cliente na lista da busca: o nome e, embaixo, o telefone e os pets, para reconhecer. */
.nr__cliente {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.nr__cliente-nome {
  font-weight: 600;
}

.nr__cliente-meta {
  color: var(--tinta-2);
  font-size: 12.5px;
}

/* O contato repetido: o aviso e, embaixo do texto, as duas saídas. */
.nr__existente {
  display: grid;
  gap: 10px;
}

.nr__existente-acoes {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-inline-start: 24px;
}

/*
 * Criada com o hóspede novo: o visto num cartão em toque de verde (o papel com o pastel, a cor
 * cheia só no ladrilho), o resumo em linhas com fio e os próximos passos. Entra num fade curto,
 * que diz que o formulário virou a confirmação.
 */
.nr__pronta {
  display: grid;
  gap: 24px;
  animation: nr-aparece 180ms ease-out;
}

.nr__pronta-topo {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 16px 18px;
  border: 1px solid color-mix(in oklab, var(--ok) 55%, transparent);
  border-radius: 16px;
  background: color-mix(in oklab, var(--ok-fundo) 38%, var(--superficie));
}

.app-dark .nr__pronta-topo {
  border-color: color-mix(in oklab, var(--ok) 40%, transparent);
  background: color-mix(in oklab, var(--ok-fundo) 45%, var(--superficie));
}

.nr__pronta-visto {
  background: var(--ok);
  color: color-mix(in oklab, var(--ok-tinta) 80%, #000);
  font-size: 18px;
}

.app-dark .nr__pronta-visto {
  color: #0f2a17;
}

.nr__pronta-titulos {
  display: grid;
  flex: 1;
  gap: 3px;
  min-width: 0;
  padding-top: 1px;
}

.nr__pronta-titulos h3 {
  margin: 0;
  color: var(--tinta);
  font-size: 16.5px;
  font-weight: 700;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.nr__pronta-titulos p {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
  line-height: 1.45;
}

.nr__pronta-selo {
  flex: none;
  margin-top: 2px;
}

/* O resumo: o assunto à esquerda, com o ícone; o valor e o detalhe dele à direita. */
.nr__dados {
  display: grid;
  margin: 0;
}

.nr__dado {
  display: grid;
  grid-template-columns: minmax(8rem, 27%) minmax(0, 1fr);
  align-items: start;
  gap: 4px 14px;
  padding: 11px 0;
  border-top: 1px solid var(--linha);
}

.nr__dado:first-child {
  padding-top: 0;
  border-top: 0;
}

.nr__dado:last-child {
  padding-bottom: 0;
}

.nr__dado dt {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 21px;
  color: var(--tinta-2);
  font-size: 13.5px;
  font-weight: 600;
}

.nr__dado dt i {
  flex: none;
  color: var(--tinta-3);
  font-size: 16px;
}

.nr__dado dd {
  display: grid;
  gap: 2px;
  min-width: 0;
  margin: 0;
}

.nr__dado-valor {
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 650;
  line-height: 21px;
  overflow-wrap: anywhere;
}

.nr__dado-detalhe {
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.4;
}

/* Os próximos passos: o ladrilho do assunto, o que fazer e, na ficha, o botão ali na linha. */
.nr__proximos {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.nr__proximo {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 0;
  border-top: 1px solid var(--linha);
}

.nr__proximo:first-child {
  padding-top: 0;
  border-top: 0;
}

.nr__proximo:last-child {
  padding-bottom: 0;
}

.nr__proximo-texto {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.nr__proximo-titulo {
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 650;
}

.nr__proximo-acao {
  flex: none;
}

@keyframes nr-aparece {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
}

/* O pet novo no passo da reserva: o nome, a espécie e o porte, quem responde, e "Editar". */
.nr__novo {
  display: flex;
  align-items: center;
  gap: 12px;
}

.nr__novo-texto {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.nr__novo-texto strong {
  overflow: hidden;
  color: var(--tinta);
  font-size: 14.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nr__porque {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 6px;
  margin: 0;
  margin-inline-end: auto;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.35;
}

.nr__porque i {
  flex: none;
  color: var(--risco-tinta);
  font-size: 15px;
}

.nr__falta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.nr__previa {
  padding-top: 16px;
  border-top: 1px solid var(--linha);
}

.nr__resumo {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
}

.nr__resumo i {
  margin-top: 3px;
  color: var(--tinta-2);
}

.nr__calculando {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.nr__calculando i {
  animation: nr-gira 900ms linear infinite;
}

@keyframes nr-gira {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .nr__calculando i,
  .nr__pronta {
    animation: none;
  }
}
</style>
