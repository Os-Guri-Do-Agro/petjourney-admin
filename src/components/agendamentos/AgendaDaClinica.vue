<script setup lang="ts">
/**
 * A agenda da Clínica pela API (E3-02, PJ-4BS8TK; guia e3 seção 2).
 *
 * O dia (colunas por profissional ou por sala) e a semana (a carga de cada dia), com a data, a visão
 * e o agrupamento na URL (`?data=&visao=semana&por=sala`). As regras são do servidor: conflitos,
 * carga, sugestões e prazos chegam prontos; a tela só desenha. Toda escrita aplica a resposta na
 * hora, mostra o "Desfazer" por 8 s e relê o período (os avisos dos outros cartões podem mudar).
 *
 * Ler é `agenda.ler`; marcar, mexer e desfazer, `agenda.escrever` com a Clínica escrevendo (a
 * enfermagem lê e não marca: os botões nem aparecem).
 *
 * Avisar o responsável (E3-06, guia e3 4.1): o arrastar que troca a hora ou o profissional pede a
 * confirmação com o interruptor e a mensagem; o que só troca de sala grava direto, sem aviso.
 * Depois de gravar, a faixa do "Desfazer" diz que o aviso sai em 1 a 2 minutos ou, sem canal no
 * app, o aviso pede para ligar, com o telefone do cadastro.
 *
 * A conta (PJ-X9AUVP): no dia, quem opera o caixa vê a situação da conta de cada atendimento no
 * cartão (falta, paga, "–"). Clínica que não usa o financeiro (nenhuma conta no dia) não vê nada.
 *
 * O dia numa resposta (PJ-WJZDAI, guia `bff-telas.md` seção 2): `telas/agenda` traz o dia, os
 * tipos, as salas, quem atende, a política e as contas, e se relê de minuto em minuto com a tela à
 * vista (o `ETag` faz o navegador receber 304 quando nada mudou). Com as contas `ok: false`, elas
 * vêm em lote como antes; sem a rota nova (API antiga, fora do ar), o dia e o apoio vêm em separado.
 * Com 429 `TELA_TAXA_EXCEDIDA`, o que está na tela fica e a leitura volta depois do tempo pedido. A
 * semana não muda.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import Dialog from 'primevue/dialog'
import Popover from 'primevue/popover'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import ToggleSwitch from 'primevue/toggleswitch'
import { useToast } from 'primevue/usetoast'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import AgendamentoGaveta from '@/components/agendamentos/AgendamentoGaveta.vue'
import AvisoAoResponsavelCampos from '@/components/agendamentos/AvisoAoResponsavelCampos.vue'
import DesfazerNaAgenda from '@/components/agendamentos/DesfazerNaAgenda.vue'
import GradeDoDia from '@/components/agendamentos/GradeDoDia.vue'
import {
  aplicarMutacao,
  destinoDoArraste,
  horaDe,
  minutosAgoraNoFuso,
  noPasso,
  ordenarConflitos,
  segundaDe,
  somarDias,
  STATUS_RISCADOS,
  tocaODia,
} from '@/components/agendamentos/leitura-da-agenda'
import MarcarGaveta, {
  type ContatoDoResponsavel,
  type InicioDaMarcacao,
} from '@/components/agendamentos/MarcarGaveta.vue'
import SemanaDaAgenda from '@/components/agendamentos/SemanaDaAgenda.vue'
import {
  contasDaTelaDaAgenda,
  esperaDaTaxa,
  taxaDaTelaExcedida,
  telaDaAgendaFaltou,
} from '@/components/agendamentos/tela-da-agenda'
import { useAvisoAoResponsavel } from '@/components/agendamentos/useAvisoAoResponsavel'
import {
  erroDoAviso,
  lerErroDaAgenda,
  useFrasesDaAgenda,
} from '@/components/agendamentos/useFrasesDaAgenda'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { useContasDaLista } from '@/components/financeiro/useContasDaLista'
import { hojeNoFuso } from '@/components/parceiro/estabelecimento/horario'
import { detalheComAcao } from '@/components/ui/aviso-com-acao'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  invalidarPendenciasDoPortal,
  usePendenciasDoPortal,
} from '@/composables/usePendenciasDoPortal'
import { useEspacos } from '@/navegacao/espacos'
import { ApiError } from '@/service/api'
import {
  instanteNoFuso,
  listarSalas,
  listarTipos,
  obterPolitica,
  type Sala,
  type TipoDeAtendimento,
} from '@/service/parceiro/agenda-config-service'
import {
  DESFAZER_NA_TELA_MS,
  desfazerNaAgenda,
  moverAgendamento,
  moverMudaParaOResponsavel,
  obterAgendamento,
  obterDia,
  obterSemana,
  type AgendaDaSemana,
  type AgendaDoDia,
  type Agendamento,
  type Agrupamento,
  type ColunaDaAgenda,
  type Mutacao,
} from '@/service/parceiro/agenda-service'
import {
  FALTAS_POR_LOTE,
  marcarFaltasEmLote,
  type IgnoradoNoLote,
  type Obito,
} from '@/service/parceiro/faltas-service'
import type { ContaResumo } from '@/service/parceiro/financeiro-integracoes-service'
import { obterCliente, obterPaciente, telefoneNaTela } from '@/service/parceiro/pacientes-service'
import { listarProfissionais } from '@/service/parceiro/profissionais-service'
import { lerTelaDaAgenda, type TelaDaAgenda } from '@/service/parceiro/telas-service'
import { criarUltimaLeitura } from '@/utils/ultima-leitura'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const toast = useToast()
const rotulos = useRotulosDoCadastro()
const frases = useFrasesDaAgenda()
const { store, parceiroQuery } = useParceiroPortal()

const podeEscrever = computed(
  () => Boolean(store.modulo('CLINICA')?.podeEscrever) && store.temPermissao('agenda.escrever'),
)

/** O óbito (na falta) encerra o caso: pede também `paciente.escrever` (guia e3 3.1). */
const podeObito = computed(() => podeEscrever.value && store.temPermissao('paciente.escrever'))

/* ------------------------------------------------------------------------- onde estou */

/** O fuso da clínica vem em toda leitura; antes da primeira, o do navegador. */
const fuso = ref(Intl.DateTimeFormat().resolvedOptions().timeZone)
const relogio = ref(new Date())
const hoje = computed(() => hojeNoFuso(fuso.value, relogio.value))

const DATA = /^\d{4}-\d{2}-\d{2}$/

const data = computed(() => {
  const pedida = route.query.data
  return typeof pedida === 'string' && DATA.test(pedida) ? pedida : hoje.value
})
const visao = computed<'dia' | 'semana'>(() => (route.query.visao === 'semana' ? 'semana' : 'dia'))
const agrupar = computed<Agrupamento>(() => (route.query.por === 'sala' ? 'SALA' : 'PROFISSIONAL'))

function irPara(mudanca: {
  data?: string | null
  visao?: 'dia' | 'semana'
  agrupar?: Agrupamento
}) {
  const query = { ...route.query }
  if (mudanca.data !== undefined) {
    if (!mudanca.data || mudanca.data === hoje.value) delete query.data
    else query.data = mudanca.data
  }
  if (mudanca.visao) {
    if (mudanca.visao === 'dia') delete query.visao
    else query.visao = mudanca.visao
  }
  if (mudanca.agrupar) {
    if (mudanca.agrupar === 'PROFISSIONAL') delete query.por
    else query.por = 'sala'
  }
  void router.replace({ query })
}

function andar(sentido: 1 | -1) {
  irPara({ data: somarDias(data.value, sentido * (visao.value === 'semana' ? 7 : 1)) })
}

const ehHoje = computed(() =>
  visao.value === 'semana'
    ? segundaDe(data.value) === segundaDe(hoje.value)
    : data.value === hoje.value,
)

const rotuloDaData = computed(() => {
  if (visao.value === 'dia') return frases.diaPorExtenso(data.value)
  const de = segundaDe(data.value)
  const civil = (dia: string) => new Date(`${dia}T12:00:00Z`)
  return new Intl.DateTimeFormat(rotulos.intl(), {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).formatRange(civil(de), civil(somarDias(de, 6)))
})

const calendario = ref<InstanceType<typeof Popover> | null>(null)

const diaDoCalendario = computed(() => {
  const [ano, mes, dia] = data.value.split('-').map(Number)
  return new Date(ano!, mes! - 1, dia!)
})

function escolherNoCalendario(valor: Date | Date[] | (Date | null)[] | null | undefined) {
  if (!(valor instanceof Date)) return
  const escolhido = `${valor.getFullYear()}-${String(valor.getMonth() + 1).padStart(2, '0')}-${String(valor.getDate()).padStart(2, '0')}`
  calendario.value?.hide()
  irPara({ data: escolhido })
}

/* ---------------------------------------------------------------------------- exibição */

const opcoesDeVisao = computed(() => [
  { valor: 'dia', rotulo: t('agendamentos.visao.dia') },
  { valor: 'semana', rotulo: t('agendamentos.visao.semana') },
])

const opcoesDeAgrupamento = computed(() => [
  { valor: 'PROFISSIONAL', rotulo: t('agendamentos.agrupar.PROFISSIONAL') },
  { valor: 'SALA', rotulo: t('agendamentos.agrupar.SALA') },
])

const exibicao = ref<InstanceType<typeof Popover> | null>(null)

const PREFERENCIA = 'pj.agenda.ocultarRiscados'

function lerPreferencia() {
  try {
    return localStorage.getItem(PREFERENCIA) === '1'
  } catch {
    return false
  }
}

const ocultarRiscados = ref(lerPreferencia())

watch(ocultarRiscados, (valor) => {
  try {
    localStorage.setItem(PREFERENCIA, valor ? '1' : '0')
  } catch {
    /* Sem o armazenamento, a escolha vale só até recarregar. */
  }
})

/* ------------------------------------------------------------------------------ leitura */

const dia = ref<AgendaDoDia | null>(null)
const semana = ref<AgendaDaSemana | null>(null)
const carregando = ref(true)
const jaCarregou = ref(false)
const erro = ref('')

/* Trocar de dia antes de a resposta chegar: a leitura do dia anterior não vale mais. */
const leitura = criarUltimaLeitura()

/**
 * @param silencioso sem o "carregando" (a releitura depois de uma escrita, a do minuto).
 * @param doMinuto a releitura do minuto: se falhar, fica o que estava e ela tenta no próximo.
 */
async function carregar(silencioso = false, doMinuto = false) {
  const vez = leitura.nova()
  if (!silencioso) carregando.value = true
  if (!doMinuto) erro.value = ''

  try {
    if (visao.value === 'dia') {
      if (!(await carregarODia(vez))) return
    } else {
      const lida = await obterSemana(data.value, parceiroQuery())
      if (!leitura.valendo(vez)) return
      semana.value = lida
      fuso.value = lida.fuso
      if (!apoioLido) void carregarApoio()
    }
    jaCarregou.value = true
  } catch (err) {
    if (!leitura.valendo(vez) || doMinuto) return
    erro.value = lerErroDaAgenda(err, t('agendamentos.erroAoCarregar')).mensagem
  } finally {
    if (leitura.valendo(vez)) carregando.value = false
  }
}

/* ------------------------------------------------------------ o dia numa resposta só */

/** A API não tem `telas/agenda` (404): o resto da visita lê do jeito de antes. */
let semATelaNova = false
/** Até quando não pedir a tela (429 `TELA_TAXA_EXCEDIDA`), e a nova tentativa marcada. */
let esperarAte = 0
let novaTentativa: ReturnType<typeof setTimeout> | undefined
/** Quando o dia foi lido pela última vez (a releitura do minuto conta daqui). */
let diaLidoEm = 0

/**
 * As contas do dia que vieram na tela. Com `contas.ok: false`, ou lendo do jeito de antes,
 * `contasEmLote` liga o `useContasDaLista`, que pede em lotes.
 */
const contasDaTela = ref<Record<string, ContaResumo | null>>({})
const contasEmLote = ref(false)

/** Espera o tempo que a API pediu e lê de novo, sem laço: uma tentativa por 429. */
function tentarDeNovoDepois(err: ApiError) {
  const espera = esperaDaTaxa(err)
  esperarAte = Date.now() + espera
  clearTimeout(novaTentativa)
  novaTentativa = setTimeout(() => {
    if (visao.value === 'dia') void carregar(true, true)
  }, espera)
}

function aplicarTela(tela: TelaDaAgenda) {
  dia.value = tela.dia
  fuso.value = tela.dia.fuso
  tipos.value = tela.tipos
  salas.value = tela.salas
  equipe.value = tela.equipe.map((pessoa) => ({ ...pessoa }))
  equipeLida.value = true
  if (tela.politica.granularidadeMinutos) passo.value = tela.politica.granularidadeMinutos
  apoioLido = true

  const { contas, emLote } = contasDaTelaDaAgenda(tela)
  contasDaTela.value = contas
  contasEmLote.value = emLote
}

/** Lê o dia; `false` quando outra leitura passou na frente. */
async function carregarODia(vez: number) {
  if (!semATelaNova) {
    try {
      const tela = await lerTelaDaAgenda(
        { data: data.value, agrupar: agrupar.value },
        parceiroQuery(),
      )
      if (!leitura.valendo(vez)) return false
      aplicarTela(tela)
      diaLidoEm = Date.now()
      return true
    } catch (err) {
      if (!leitura.valendo(vez)) return false
      if (taxaDaTelaExcedida(err)) {
        tentarDeNovoDepois(err)
        /* O que já estava na tela fica; sem nada deste dia na tela, as rotas de sempre. */
        if (diaNaTela.value) return true
      } else if (telaDaAgendaFaltou(err)) {
        if (err instanceof ApiError && err.statusCode === 404) semATelaNova = true
      } else {
        throw err
      }
    }
  }

  const lido = await obterDia(data.value, agrupar.value, parceiroQuery())
  if (!leitura.valendo(vez)) return false
  dia.value = lido
  fuso.value = lido.fuso
  contasEmLote.value = true
  diaLidoEm = Date.now()
  if (!apoioLido) void carregarApoio()
  return true
}

/*
 * A releitura do minuto: só no dia, com a tela à vista e nada lendo agora. Confere a cada 10 s se o
 * minuto passou (entre 60 e 70 s depois da última leitura, como as contas em lote faziam).
 */
const RELER_O_DIA_MS = 60_000
const CONFERIR_A_CADA_MS = 10_000
let conferir: ReturnType<typeof setInterval> | undefined

function relerSePassouOMinuto() {
  if (visao.value !== 'dia' || carregando.value || document.visibilityState !== 'visible') return
  if (Date.now() < esperarAte || Date.now() - diaLidoEm < RELER_O_DIA_MS) return
  /* Com um arraste esperando a confirmação, o dia fica como está até ela. */
  if (movendo.value || aConfirmar.value || aMover.value) return
  void carregar(true, true)
}

watch([data, visao, agrupar], () => void carregar())

/* O que a tela mostra é do período pedido: o dia ou a semana de outra data esperam a leitura. */
const diaNaTela = computed(() =>
  dia.value && dia.value.data === data.value && dia.value.agrupar === agrupar.value
    ? dia.value
    : null,
)
const semanaNaTela = computed(() =>
  semana.value && semana.value.de === segundaDe(data.value) ? semana.value : null,
)

/* ------------------------------------------------------------------------------ dia livre */

/*
 * O dia sem nada marcado (17/11/2026, "não podemos pôr algo em vez de mostrar algo tão grande e
 * vazio?"): no lugar da grade das 7 às 22 em branco, quem atende, o "Marcar horário", o próximo dia
 * que tem horário e quem está esperando para encher o dia. A grade fica a um clique, para quem marca
 * clicando no horário. Qualquer agendamento no dia (até cancelado) traz a grade de volta.
 */
const gradeAberta = ref(false)
watch(data, () => {
  gradeAberta.value = false
})

const diaLivre = computed(
  () =>
    visao.value === 'dia' &&
    Boolean(diaNaTela.value?.colunas.length) &&
    !diaNaTela.value?.agendamentos.length &&
    !diaNaTela.value?.clinicaFechada &&
    !gradeAberta.value,
)

const diaPassou = computed(() => data.value < hoje.value)

const quemAtende = computed(() => {
  const nomes = diaNaTela.value?.colunas.map((coluna) => coluna.nome) ?? []
  if (!nomes.length) return ''
  const lista = new Intl.ListFormat(locale.value, { style: 'long', type: 'conjunction' })
  return t(nomes.length === 1 ? 'agendamentos.livre.quemUm' : 'agendamentos.livre.quem', {
    nomes: lista.format(nomes),
  })
})

/** O próximo dia com horário, pela carga da semana (desta e, se preciso, da seguinte). */
const proximoComHorario = ref<string | null>(null)
const leituraDoProximo = criarUltimaLeitura()

async function acharProximo() {
  const vez = leituraDoProximo.nova()
  proximoComHorario.value = null
  if (!diaLivre.value) return
  try {
    for (const semanaDe of [data.value, somarDias(data.value, 7)]) {
      const lida = await obterSemana(semanaDe, parceiroQuery())
      if (!leituraDoProximo.valendo(vez)) return
      const achado = lida.dias.find((item) => item.data > data.value && item.agendados > 0)
      if (achado) {
        proximoComHorario.value = achado.data
        return
      }
    }
  } catch {
    /* Sem a semana, o botão só não aparece: o resto do dia livre vale. */
  }
}

watch(diaLivre, (livre) => {
  if (livre) void acharProximo()
})

/* Quem está esperando, pelos números do menu (a mesma leitura do servidor, sem pedir de novo). */
const { espacos } = useEspacos()
const pendencias = usePendenciasDoPortal(
  () => store.loadState === 'ready' && !store.semAcessoParceiro && !store.cadastroSuspenso,
)

function temTela(to: string) {
  return espacos.value.some((espaco) =>
    espaco.destinos.some((destino) => destino.abas.some((aba) => aba.to === to)),
  )
}

const paraEncher = computed(() =>
  (
    [
      { id: 'espera', icone: 'ph ph-hourglass-medium', to: '/clinica/fila' },
      { id: 'retornos', icone: 'ph ph-arrow-u-up-left', to: '/clinica/retornos-pendentes' },
      { id: 'pedidos', icone: 'ph ph-tray-arrow-down', to: '/clinica/pedidos' },
    ] as const
  )
    .filter((item) => temTela(item.to))
    .map((item) => ({
      ...item,
      rotulo: t(`agendamentos.livre.encher.${item.id}.rotulo`),
      dica: t(`agendamentos.livre.encher.${item.id}.dica`),
      total: pendencias.selos.value.get(item.to)?.total ?? 0,
    })),
)

/* --------------------------------------------------------------------- tipos e equipe */

const tipos = ref<TipoDeAtendimento[]>([])
const salas = ref<Sala[]>([])
const equipe = ref<{ id: string; nome: string; usuarioId: string | null }[]>([])
/** A equipe que atende na agenda foi lida de fato (a falha não conta como "ninguém"). */
const equipeLida = ref(false)
const passo = ref(15)
/** Os tipos, as salas, a equipe e o passo já vieram (na tela do dia ou pelas rotas de sempre). */
let apoioLido = false

/** O apoio pelas rotas de sempre: na semana, ou quando o dia não veio pela tela numa resposta. */
async function carregarApoio() {
  apoioLido = true
  const [listaDeTipos, listaDeSalas, listaDeProfissionais, politica] = await Promise.all([
    listarTipos(parceiroQuery()).catch(() => [] as TipoDeAtendimento[]),
    listarSalas(parceiroQuery()).catch(() => [] as Sala[]),
    listarProfissionais({ ...parceiroQuery(), ativo: true, atendeNaAgenda: true }).catch(
      () => null,
    ),
    obterPolitica(parceiroQuery()).catch(() => null),
  ])
  tipos.value = listaDeTipos
  salas.value = listaDeSalas
  equipe.value = (listaDeProfissionais ?? []).map((item) => ({
    id: item.id,
    nome: item.nome,
    usuarioId: item.usuarioId ?? null,
  }))
  equipeLida.value = listaDeProfissionais !== null
  if (politica?.granularidadeMinutos) passo.value = politica.granularidadeMinutos
}

function nomeDoTipo(id: string) {
  return tipos.value.find((tipo) => tipo.id === id)?.nome ?? ''
}

/** Quem pediu um aviso ao responsável (o comprovante traz o usuário da equipe). */
function nomeDoUsuario(usuarioId: string) {
  return equipe.value.find((pessoa) => pessoa.usuarioId === usuarioId)?.nome ?? ''
}

/** Quem atende na agenda e, para dizer o nome, quem tem horário no dia mesmo inativo. */
const profissionais = computed(() => {
  const lista = equipe.value.map((pessoa) => ({ id: pessoa.id, nome: pessoa.nome }))
  for (const item of dia.value?.profissionais ?? []) {
    if (!lista.some((outro) => outro.id === item.id)) lista.push({ id: item.id, nome: item.nome })
  }
  return lista
})

const profissionaisQueMarcam = computed(() =>
  equipe.value.map((pessoa) => ({ id: pessoa.id, nome: pessoa.nome })),
)

/* ------------------------------------------------------------------------------ relógio */

let tique: ReturnType<typeof setInterval> | undefined

onMounted(() => {
  void carregar()
  /* Na semana o apoio vem pelas rotas de sempre, junto com ela; no dia, vem na tela do dia. */
  if (visao.value !== 'dia') void carregarApoio()
  tique = setInterval(() => {
    relogio.value = new Date()
  }, 60_000)
  conferir = setInterval(relerSePassouOMinuto, CONFERIR_A_CADA_MS)
  document.addEventListener('visibilitychange', relerSePassouOMinuto)
})

onBeforeUnmount(() => {
  clearInterval(tique)
  clearInterval(conferir)
  clearTimeout(novaTentativa)
  document.removeEventListener('visibilitychange', relerSePassouOMinuto)
})

const agora = computed(() =>
  diaNaTela.value && diaNaTela.value.data === hoje.value
    ? minutosAgoraNoFuso(fuso.value, relogio.value)
    : null,
)

/*
 * A agenda (e a linha do agora) fica na hora da clínica, que é a dos horários marcados. Quem olha de
 * outro fuso (a clínica em São Paulo, o computador em Campo Grande) vê a linha uma hora adiante do
 * relógio dele: o aviso diz a diferença, e só aparece quando ela existe.
 */
const fusoDoComputador = Intl.DateTimeFormat().resolvedOptions().timeZone

/** Minutos que a clínica está à frente (positivo) ou atrás (negativo) do computador, agora. */
const diferencaDoFuso = computed(() => {
  if (!fusoDoComputador || fusoDoComputador === fuso.value) return 0

  const diferenca =
    minutosAgoraNoFuso(fuso.value, relogio.value) -
    minutosAgoraNoFuso(fusoDoComputador, relogio.value)

  /* Perto da meia-noite um lado já virou o dia: 23:30 contra 00:30 é uma hora, não 23. */
  if (diferenca > 720) return diferenca - 1440
  if (diferenca < -720) return diferenca + 1440
  return diferenca
})

const avisoDoFuso = computed(() => {
  const diferenca = diferencaDoFuso.value
  if (!diferenca) return null

  const minutos = Math.abs(diferenca)
  const unidade = (valor: number, unit: 'hour' | 'minute') =>
    new Intl.NumberFormat(rotulos.intl(), { style: 'unit', unit, unitDisplay: 'short' }).format(
      valor,
    )
  const quanto = [
    minutos >= 60 ? unidade(Math.floor(minutos / 60), 'hour') : '',
    minutos % 60 ? unidade(minutos % 60, 'minute') : '',
  ]
    .filter(Boolean)
    .join(' ')

  return {
    texto: t(diferenca > 0 ? 'agendamentos.fuso.frente' : 'agendamentos.fuso.atras', { quanto }),
    dica: t('agendamentos.fuso.dica', {
      fuso: fuso.value.replace(/_/g, ' '),
      pagina: t('parceiro.estabelecimento.titulo'),
    }),
  }
})

/* ------------------------------------------------------------------------------- resumo */

const marcadosNoDia = computed(
  () =>
    diaNaTela.value?.agendamentos.filter(
      (item) =>
        (!item.grupoId || item.grupoId === item.id) &&
        !STATUS_RISCADOS.includes(item.status) &&
        item.inicio.slice(0, 10) === diaNaTela.value?.data,
    ).length ?? 0,
)

const marcadosNaSemana = computed(
  () => semanaNaTela.value?.dias.reduce((soma, item) => soma + item.agendados, 0) ?? 0,
)

const fraseDoResumo = computed(() => {
  const n = visao.value === 'dia' ? marcadosNoDia.value : marcadosNaSemana.value
  if (visao.value === 'dia' && !diaNaTela.value) return ''
  if (visao.value === 'semana' && !semanaNaTela.value) return ''
  return n
    ? t('agendamentos.resumo.marcados', { n: rotulos.numero(n) }, n)
    : t('agendamentos.resumo.nenhum')
})

/* ------------------------------------------------------------------------------ escrita */

const feito = ref<{ texto: string; ate: number; token: string } | null>(null)
const desfazendo = ref(false)

function aplicarNaTela(mutacao: Pick<Mutacao, 'agendamentos' | 'removidos'>) {
  if (dia.value) {
    const lido = dia.value
    dia.value = aplicarMutacao(lido, mutacao, (item) => tocaODia(item, lido.data))
  }
  if (semana.value) {
    const lida = semana.value
    semana.value = aplicarMutacao(lida, mutacao, (item) => {
      const inicio = item.inicio.slice(0, 10)
      return inicio >= lida.de && inicio <= lida.ate
    })
  }
}

/**
 * Depois de gravar: aplica, oferece o "Desfazer" e relê. Os avisos do horário gravado aparecem
 * depois (guia 2.6: mostra, não impede), só em quem acabou de marcar, mover ou editar.
 *
 * O aviso ao responsável (guia e3 4.1): a faixa diz que ele sai em 1 a 2 minutos. Sem canal no app,
 * o aviso diz que não chegou, com o nome e o telefone (`contato`), e o botão "Avisar o responsável"
 * abre a gaveta do horário com o WhatsApp e o convite para o app (pedido de 20/12/2026).
 */
function depoisDeMudar(
  mutacao: Mutacao,
  texto: string,
  avisar = false,
  contato: ContatoDoResponsavel | null = null,
) {
  aplicarNaTela(mutacao)
  const comAviso = mutacao.aviso && !mutacao.aviso.semCanalNoApp
  const frase = comAviso ? t('agendamentos.aviso.feitoComAviso', { feito: texto }) : texto
  feito.value = mutacao.desfazerToken
    ? { texto: frase, token: mutacao.desfazerToken, ate: Date.now() + DESFAZER_NA_TELA_MS }
    : null
  invalidarPendenciasDoPortal()
  const alvo = mutacao.agendamentos.find((item) => item.id === mutacao.id)
  if (mutacao.aviso?.semCanalNoApp && contato) void avisarSemCanal(contato, alvo ?? null)

  const avisos = ordenarConflitos(alvo?.conflitos ?? []).filter((item) => item.severity !== 'info')
  if (avisar && avisos.length) {
    toast.add({
      severity: 'warn',
      summary: t('agendamentos.gravadoComAviso'),
      detail: frases.frase(avisos[0]!),
      life: 6000,
    })
  }

  void carregar(true)
}

/** O nome e o telefone do cadastro de quem ligar: o que já se tem, ou o cliente lido agora. */
async function contatoCompleto(contato: ContatoDoResponsavel) {
  if (contato.telefone) return { nome: contato.nome ?? '', telefone: contato.telefone }
  try {
    if (contato.clienteId) {
      const cliente = await obterCliente(contato.clienteId, parceiroQuery())
      return { nome: cliente.nome || contato.nome || '', telefone: cliente.telefone }
    }
    const paciente = await obterPaciente(contato.pacienteId, parceiroQuery())
    return {
      nome: paciente.cliente.nome || contato.nome || '',
      telefone: paciente.cliente.telefone ?? null,
    }
  } catch {
    return { nome: contato.nome ?? '', telefone: null }
  }
}

/**
 * Sem canal no app: o aviso não chegou, com o nome e o número (sem botão de ligar). O botão do aviso
 * abre a gaveta do horário já com o que resolve: WhatsApp com a mensagem pronta e o convite.
 */
async function avisarSemCanal(contato: ContatoDoResponsavel, agendamento: Agendamento | null) {
  const { nome, telefone } = await contatoCompleto(contato)
  const texto = [nome, telefoneNaTela(telefone)].filter(Boolean).join(' · ') || undefined
  toast.add({
    severity: 'warn',
    summary: t('agendamentos.aviso.semCanal'),
    detail: agendamento
      ? detalheComAcao(texto, {
          rotulo: t('agendamentos.aviso.resolver.avisar'),
          icone: 'ph ph-chat-circle-text',
          executar: () => abrirParaAvisar(agendamento),
        })
      : texto,
    life: 20000,
  })
}

async function desfazer() {
  const atual = feito.value
  if (!atual) return
  desfazendo.value = true

  try {
    const mutacao = await desfazerNaAgenda(atual.token, parceiroQuery())
    feito.value = null
    aplicarNaTela(mutacao)
    invalidarPendenciasDoPortal()
    toast.add({ severity: 'success', summary: t('agendamentos.desfazer.feito'), life: 3000 })
    void carregar(true)
  } catch (err) {
    feito.value = null
    const lido = lerErroDaAgenda(err, t('agendamentos.erros.salvar'))
    toast.add({
      severity: 'warn',
      summary:
        lido.codigo === 'DESFAZER_EXPIRADO' ? t('agendamentos.desfazer.expirado') : lido.mensagem,
      life: 6000,
    })
  } finally {
    desfazendo.value = false
  }
}

/** Versão velha ou situação que mudou: avisa e relê (a gaveta aberta mostra o horário novo). */
function alterado(mensagem: string) {
  toast.add({ severity: 'warn', summary: mensagem, life: 6000 })
  void carregar(true)
}

/** Contato registrado numa falta: relê o dia (a situação muda) e avisa o óbito, se houve. */
function justificado(obito: Obito | null) {
  toast.add({ severity: 'success', summary: t('faltas.feito.contato'), life: 3000 })
  if (obito) avisarObito(obito)
  invalidarPendenciasDoPortal()
  void carregar(true)
}

/** O óbito encerra o caso: diz quantos horários dele foram cancelados (guia e3 3.6). */
function avisarObito(obito: Obito) {
  toast.add({
    severity: 'info',
    summary: t('faltas.obito.titulo'),
    detail: t(
      'faltas.obito.cancelados',
      { n: obito.agendamentosCancelados },
      obito.agendamentosCancelados,
    ),
    life: 8000,
  })
}

/* ----------------------------------------------------------------------- fechar o turno */

/**
 * Os horários do dia que já acabaram e ninguém chegou: o "fechar o turno" (guia e3 3.2) marca
 * todos de uma vez. O servidor confere de novo e devolve os que ficaram de fora e por quê.
 */
const semChegada = computed(() => {
  const lido = diaNaTela.value
  if (!lido || !podeEscrever.value) return []
  const agora = relogio.value.getTime()
  return lido.agendamentos
    .filter(
      (item) =>
        (!item.grupoId || item.grupoId === item.id) &&
        (item.status === 'AGENDADO' || item.status === 'CONFIRMADO') &&
        item.inicio.slice(0, 10) === lido.data &&
        Date.parse(item.fim) <= agora,
    )
    .sort((a, b) => a.inicio.localeCompare(b.inicio))
})

const fecharTurnoAberto = ref(false)
const fechandoTurno = ref(false)

async function fecharTurno() {
  const lido = diaNaTela.value
  if (!lido) return
  fechandoTurno.value = true
  try {
    const resposta = await marcarFaltasEmLote(
      {
        data: lido.data,
        agendamentoIds: semChegada.value.slice(0, FALTAS_POR_LOTE).map((item) => item.id),
      },
      parceiroQuery(),
    )
    fecharTurnoAberto.value = false
    aplicarNaTela({ agendamentos: resposta.marcados, removidos: [] })
    const n = resposta.marcados.length
    feito.value = resposta.desfazerToken
      ? {
          texto: t('faltas.lote.marcadas', { n }, n),
          token: resposta.desfazerToken,
          ate: Date.now() + DESFAZER_NA_TELA_MS,
        }
      : null
    if (resposta.ignorados.length) {
      toast.add({
        severity: 'info',
        summary: t(
          'faltas.lote.deFora',
          { n: resposta.ignorados.length },
          resposta.ignorados.length,
        ),
        detail: porquesDoLote(resposta.ignorados),
        life: 8000,
      })
    }
    invalidarPendenciasDoPortal()
    void carregar(true)
  } catch (err) {
    const lido = lerErroDaAgenda(err, t('agendamentos.erros.salvar'))
    toast.add({ severity: 'error', summary: lido.mensagem, life: 6000 })
    if (lido.codigo === 'AGENDAMENTO_ALTERADO') void carregar(true)
  } finally {
    fechandoTurno.value = false
  }
}

/** "2 ainda não acabaram, 1 chegou": cada motivo com quantos. */
function porquesDoLote(ignorados: IgnoradoNoLote[]) {
  const contagem = new Map<IgnoradoNoLote['reason'], number>()
  for (const item of ignorados) contagem.set(item.reason, (contagem.get(item.reason) ?? 0) + 1)
  return [...contagem.entries()]
    .map(([motivo, n]) => t(`faltas.lote.porque.${motivo}`, { n }, n))
    .join(' · ')
}

/* ------------------------------------------------------------------------------- a conta */

const veOCaixa = computed(() => store.temPermissao('caixa.operar'))

/* As contas vêm na tela do dia; em lote só quando a parte falhou ou o dia veio do jeito de antes. */
const { contas: contasDosLotes } = useContasDaLista(
  () =>
    (diaNaTela.value?.agendamentos ?? [])
      .map((agendamento) => agendamento.atendimentoId)
      .filter((id): id is string => Boolean(id)),
  () => veOCaixa.value && visao.value === 'dia' && contasEmLote.value,
)

const contasDoDia = computed(() => (contasEmLote.value ? contasDosLotes.value : contasDaTela.value))

/** Sem conta nenhuma no dia, a grade não mostra a conta (a clínica não usa o financeiro). */
const contasNaGrade = computed(() =>
  veOCaixa.value && Object.values(contasDoDia.value).some(Boolean) ? contasDoDia.value : null,
)

/* ------------------------------------------------------------------------------- abrir */

const abertoId = ref<string | null>(null)
const ultimoAberto = ref<Agendamento | null>(null)
const detalheAberto = ref(false)

const aberto = computed(() => {
  const id = abertoId.value
  if (!id) return null
  return (
    dia.value?.agendamentos.find((item) => item.id === id) ??
    semana.value?.agendamentos.find((item) => item.id === id) ??
    ultimoAberto.value
  )
})

watch(aberto, (atual) => {
  if (atual) ultimoAberto.value = atual
})

function abrir(agendamento: Agendamento) {
  abertoId.value = agendamento.id
  ultimoAberto.value = agendamento
  detalheAberto.value = true
}

/** O horário cujo responsável ficou sem o aviso: a gaveta abre com o WhatsApp e o convite. */
const avisarNaGaveta = ref<string | null>(null)

function abrirParaAvisar(agendamento: Agendamento) {
  avisarNaGaveta.value = agendamento.id
  abrir(agendamento)
}

watch(detalheAberto, (aberta) => {
  if (!aberta) avisarNaGaveta.value = null
})

/**
 * Veio de outra tela (Meu dia, Atividades, a caixa de pedidos) com `?horario=<id>`: abre a gaveta
 * dele quando o dia chegar, uma vez, e tira o parâmetro (voltar não reabre). Fora do dia na tela, o
 * horário é lido pelo id (N24) e a agenda vai ao dia dele.
 */
function tirarHorarioDaUrl() {
  const query = { ...route.query }
  delete query.horario
  void router.replace({ query })
}

let lendoHorario: string | null = null

async function abrirPeloId(id: string) {
  if (lendoHorario === id) return
  lendoHorario = id

  try {
    const lido = await obterAgendamento(id, parceiroQuery())
    if (route.query.horario !== id) return

    const diaDele = lido.inicio.slice(0, 10)
    if (visao.value === 'dia' && diaDele !== data.value) {
      /* No dia dele, a leitura do dia traz o horário e o `watch` abaixo abre a gaveta. */
      void router.replace({ query: { ...route.query, data: diaDele } })
      return
    }
    abrir(lido)
    tirarHorarioDaUrl()
  } catch {
    /* De outro parceiro, apagado ou sem rede: a agenda fica como está. */
    if (route.query.horario === id) tirarHorarioDaUrl()
  } finally {
    lendoHorario = null
  }
}

watch(
  () => [dia.value, route.query.horario] as const,
  ([lido, pedido]) => {
    if (!lido || typeof pedido !== 'string' || !pedido) return
    /* A leitura de outro dia ainda na tela: espera a do dia pedido. */
    if (lido.data !== data.value) return
    const alvo = lido.agendamentos.find((item) => item.id === pedido)
    if (!alvo) {
      void abrirPeloId(pedido)
      return
    }
    abrir(alvo)
    tirarHorarioDaUrl()
  },
  { immediate: true },
)

function mudouNaGaveta(mutacao: Mutacao, texto: string) {
  depoisDeMudar(mutacao, texto, true)
}

/* ------------------------------------------------------------------------------ marcar */

const marcarAberto = ref(false)
const inicioDaMarcacao = ref<InicioDaMarcacao>({ data: '', hora: '09:00', profissionalId: null })

function horaSugerida() {
  if (data.value !== hoje.value) return '09:00'
  const proximo = noPasso(minutosAgoraNoFuso(fuso.value) + passo.value, passo.value)
  return horaDe(Math.min(proximo, 23 * 60))
}

function abrirMarcacao(inicio?: Partial<InicioDaMarcacao>) {
  detalheAberto.value = false
  inicioDaMarcacao.value = {
    data: data.value,
    hora: horaSugerida(),
    profissionalId: null,
    ...inicio,
  }
  marcarAberto.value = true
}

function marcarNaGrade(dados: { coluna: ColunaDaAgenda; inicioMin: number }) {
  abrirMarcacao({
    data: data.value,
    hora: horaDe(dados.inicioMin),
    profissionalId: dados.coluna.tipo === 'PROFISSIONAL' ? dados.coluna.id : null,
    salaId: dados.coluna.tipo === 'SALA' ? dados.coluna.id : null,
  })
}

function marcarRetorno(agendamento: Agendamento) {
  const retorno = tipos.value.find((tipo) => tipo.ativo && tipo.kind === 'RETORNO')
  abrirMarcacao({
    data: somarDias(hoje.value, 1),
    hora: '09:00',
    profissionalId: agendamento.profissionalId,
    paciente: {
      id: agendamento.paciente.id,
      nome: agendamento.paciente.nome,
      responsavel: agendamento.paciente.clienteNome,
      clienteId: agendamento.paciente.clienteId,
    },
    tipoId: retorno?.id ?? agendamento.tipoId,
    retorno: true,
  })
}

/**
 * Veio das Atividades com `?retorno=<paciente>&nome=&profissional=`: abre a marcação de retorno
 * com o paciente e quem atendeu, quando os tipos chegarem, e tira os parâmetros.
 */
watch(
  () => [tipos.value.length, route.query.retorno] as const,
  ([quantosTipos, pacienteId]) => {
    if (!quantosTipos || typeof pacienteId !== 'string' || !pacienteId) return
    const nome = typeof route.query.nome === 'string' ? route.query.nome : ''
    const profissional =
      typeof route.query.profissional === 'string' && route.query.profissional
        ? route.query.profissional
        : null
    const retorno = tipos.value.find((tipo) => tipo.ativo && tipo.kind === 'RETORNO')
    abrirMarcacao({
      data: somarDias(hoje.value, 1),
      hora: '09:00',
      profissionalId: profissional,
      paciente: { id: pacienteId, nome, responsavel: '' },
      tipoId: retorno?.id ?? null,
      retorno: true,
    })
    const query = { ...route.query }
    delete query.retorno
    delete query.nome
    delete query.profissional
    void router.replace({ query })
  },
  { immediate: true },
)

/**
 * Veio das "Ações rápidas" do Início com `?novo=1` (ou `?novo=1&paciente=<id>`): abre a marcação
 * vazia, no próximo horário de hoje, quando os tipos chegarem, e tira o pedido da URL (recarregar
 * não reabre a gaveta).
 */
watch(
  () => [tipos.value.length, route.query.novo] as const,
  ([quantosTipos, novo]) => {
    if (!quantosTipos || novo !== '1' || !podeEscrever.value) return
    abrirMarcacao()
    const query = { ...route.query }
    delete query.novo
    void router.replace({ query })
  },
  { immediate: true },
)

function marcado(mutacao: Mutacao, contato: ContatoDoResponsavel) {
  depoisDeMudar(mutacao, t('agendamentos.feito.criar'), true, contato)
  const novo = mutacao.agendamentos.find((item) => item.id === mutacao.id)
  const outroDia = novo ? novo.inicio.slice(0, 10) : null
  if (visao.value === 'dia' && outroDia && outroDia !== data.value) irPara({ data: outroDia })
}

/* ---------------------------------------------------------------------------- arrastar */

type Movimento = {
  agendamento: Agendamento
  origem: ColunaDaAgenda
  destino: ColunaDaAgenda
  inicioMin: number
}

const movendo = ref(false)
/** O arraste que esbarrou no dia especial fechado: espera o "mudar mesmo assim". */
const aConfirmar = ref<{ movimento: Movimento; frase: string } | null>(null)

/**
 * O arraste que troca a hora ou o profissional (guia e3 4.1): espera a confirmação com o aviso ao
 * responsável. `frase` é o dia especial fechado, que vira o "mudar mesmo assim" no mesmo diálogo.
 */
const aMover = ref<{ movimento: Movimento; frase: string | null } | null>(null)
const avisoDoArraste = useAvisoAoResponsavel()
const erroDoArraste = ref('')

function inicioDoArraste(movimento: Movimento) {
  const lido = diaNaTela.value
  return lido ? instanteNoFuso(lido.fuso, lido.data, horaDe(movimento.inicioMin)) : null
}

/** Soltou o cartão: só a sala grava direto (nada muda para o responsável); o resto confirma. */
function soltouNaGrade(movimento: Movimento) {
  const inicio = inicioDoArraste(movimento)
  if (!inicio) return
  const destino = destinoDoArraste(movimento.agendamento, movimento.origem, movimento.destino)
  if (!moverMudaParaOResponsavel(movimento.agendamento, inicio, destino?.profissionalId)) {
    void moverPelaGrade(movimento)
    return
  }
  avisoDoArraste.reiniciar()
  void avisoDoArraste.lerVinculo(movimento.agendamento.paciente.id, parceiroQuery())
  erroDoArraste.value = ''
  aMover.value = { movimento, frase: null }
}

/** "Bolinha: de 09:00 para 10:30, com Dra. Helena." */
function fraseDoArraste(movimento: Movimento) {
  const destino = destinoDoArraste(movimento.agendamento, movimento.origem, movimento.destino)
  const params = {
    paciente: movimento.agendamento.paciente.nome,
    de: movimento.agendamento.inicio.slice(11, 16),
    para: horaDe(movimento.inicioMin),
  }
  if (!destino?.profissionalId) return t('agendamentos.aviso.arraste', params)
  const profissional =
    profissionais.value.find((item) => item.id === destino.profissionalId)?.nome ?? ''
  /* Só o profissional muda: a hora fica, e a frase não repete "de 14:45 para 14:45". */
  return params.de === params.para
    ? t('agendamentos.aviso.arrasteSoProfissional', { ...params, profissional })
    : t('agendamentos.aviso.arrasteCom', { ...params, profissional })
}

function confirmarArraste() {
  const atual = aMover.value
  if (!atual || avisoDoArraste.longa.value || avisoDoArraste.lendo.value) return
  void moverPelaGrade(atual.movimento, Boolean(atual.frase), true)
}

async function moverPelaGrade(movimento: Movimento, confirmar = false, comAviso = false) {
  const lido = diaNaTela.value
  if (!lido) return
  const destino = destinoDoArraste(movimento.agendamento, movimento.origem, movimento.destino)
  movendo.value = true
  erroDoArraste.value = ''

  try {
    const mutacao = await moverAgendamento(
      movimento.agendamento.id,
      {
        inicio: instanteNoFuso(lido.fuso, lido.data, horaDe(movimento.inicioMin)),
        versao: movimento.agendamento.versao,
        ...(destino ? { destino } : {}),
        ...(confirmar ? { confirmarConflitos: ['holiday-closed' as const] } : {}),
        ...(comAviso ? avisoDoArraste.corpo() : {}),
      },
      parceiroQuery(),
    )
    aConfirmar.value = null
    aMover.value = null
    const { paciente } = movimento.agendamento
    depoisDeMudar(mutacao, t('agendamentos.feito.mover'), true, {
      pacienteId: paciente.id,
      clienteId: paciente.clienteId,
      nome: paciente.clienteNome,
    })
  } catch (err) {
    const erroLido = lerErroDaAgenda(err, t('agendamentos.erros.salvar'))
    if (erroLido.codigo === 'CONFLITO_BLOQUEANTE') {
      const fechado = erroLido.conflitos.find((item) => item.severity === 'blocking')
      const frase = fechado ? frases.frase(fechado) : erroLido.mensagem
      /* Com o diálogo do aviso aberto, o "mudar mesmo assim" fica nele (nada de diálogo em cima). */
      if (comAviso && aMover.value) aMover.value = { movimento, frase }
      else aConfirmar.value = { movimento, frase }
      return
    }
    /* O erro do aviso (a mensagem) fica no diálogo, para corrigir sem perder o arraste. */
    const doAviso = erroDoAviso(erroLido, t)
    if (doAviso && comAviso && aMover.value) {
      erroDoArraste.value = doAviso
      return
    }
    aConfirmar.value = null
    aMover.value = null
    if (erroLido.codigo === 'AGENDAMENTO_ALTERADO') {
      alterado(t('agendamentos.erros.alterado'))
      return
    }
    toast.add({ severity: 'error', summary: doAviso ?? erroLido.mensagem, life: 6000 })
    void carregar(true)
  } finally {
    movendo.value = false
  }
}

/* ------------------------------------------------------------------------------ avisos */

const feriado = computed(() => diaNaTela.value?.feriado ?? null)

/* ---------------------------------------------------------------------------- o vazio */

/*
 * O vazio que ensina (o desenho de Acessos, 17/11/2026): sem ninguém que atenda na agenda, todo
 * dia fica sem coluna; aí o vazio mostra como a agenda se monta, em três etapas, e leva a
 * Profissionais quem gere a equipe. Com equipe, o dia sem coluna é folga de todos: o recado, o
 * "Ver a semana" e, com a clínica aberta nesse dia, o "Ajustar os expedientes" para quem gere a
 * equipe (17/11/2026: o vazio chama para o que resolve).
 */
const semEquipeNaAgenda = computed(() => equipeLida.value && equipe.value.length === 0)
const podeGerirEquipe = computed(() => store.temPermissao('equipe.gerir') && store.podeOperar)

const podeEditarHorario = computed(
  () => store.temPermissao('estabelecimento.editar') && store.podeOperar,
)

/*
 * Cada etapa com o botão dela (17/11/2026, "a clínica deve cadastrar profissional e configurar
 * horário"): cadastrar quem atende, configurar o horário da clínica e, apagado até haver alguém na
 * agenda, marcar. Só aparece o botão de quem pode fazer aquilo.
 */
const passosDaAgenda = computed<PassoDoGuia[]>(() => {
  const passo = (id: string, icone: string, acao?: PassoDoGuia['acao']): PassoDoGuia => ({
    id,
    icone,
    titulo: t(`agendamentos.guia.${id}.titulo`),
    texto: t(`agendamentos.guia.${id}.texto`),
    acao,
  })

  return [
    passo(
      'equipe',
      'ph ph-user-plus',
      podeGerirEquipe.value
        ? {
            rotulo: t('agendamentos.guia.cadastrarProfissional'),
            icone: 'ph ph-user-plus',
            to: { path: '/parceiro/profissionais', query: { novo: '1' } },
          }
        : undefined,
    ),
    passo(
      'expediente',
      'ph ph-clock',
      podeEditarHorario.value
        ? {
            rotulo: t('agendamentos.guia.configurarHorario'),
            icone: 'ph ph-clock',
            to: { path: '/parceiro/estabelecimento', query: { aba: 'horarios', editar: '1' } },
          }
        : undefined,
    ),
    passo(
      'marcar',
      'ph ph-calendar-plus',
      podeEscrever.value
        ? { rotulo: t('agendamentos.marcar.titulo'), icone: 'ph ph-calendar-plus', bloqueada: true }
        : undefined,
    ),
  ]
})
</script>

<template>
  <UiPagina
    class="tela-agenda"
    :carregando="carregando && !jaCarregou"
    :erro="erro && !jaCarregou ? erro : ''"
    @tentar-de-novo="carregar"
  >
    <template v-if="fraseDoResumo" #resumo>
      <span aria-live="polite">{{ fraseDoResumo }}</span>
    </template>

    <template v-if="podeEscrever" #acoes>
      <Button
        v-if="visao === 'dia' && semChegada.length"
        type="button"
        severity="secondary"
        icon="ph ph-user-minus"
        :label="t('faltas.lote.botao', { n: semChegada.length })"
        @click="fecharTurnoAberto = true"
      />
      <Button
        type="button"
        icon="ph ph-calendar-plus"
        data-tour="agenda-novo-horario"
        :label="t('agendamentos.marcar.titulo')"
        @click="abrirMarcacao()"
      />
    </template>

    <div class="ag">
      <!-- Onde estou e o que estou vendo: fora da caixa, em cima. -->
      <div class="ag__barra">
        <div class="ag__onde" role="group" :aria-label="t('agendamentos.navegar')">
          <Button
            type="button"
            severity="secondary"
            outlined
            icon="ph ph-caret-left"
            :aria-label="
              visao === 'dia' ? t('agendamentos.diaAnterior') : t('agendamentos.semanaAnterior')
            "
            :title="
              visao === 'dia' ? t('agendamentos.diaAnterior') : t('agendamentos.semanaAnterior')
            "
            @click="andar(-1)"
          />
          <Button
            type="button"
            severity="secondary"
            outlined
            class="ag__data"
            icon="ph ph-calendar-blank"
            :label="rotuloDaData"
            :aria-label="`${t('agendamentos.escolherDia')}: ${rotuloDaData}`"
            aria-haspopup="dialog"
            @click="calendario?.toggle($event)"
          />
          <Button
            type="button"
            severity="secondary"
            outlined
            icon="ph ph-caret-right"
            :aria-label="
              visao === 'dia' ? t('agendamentos.proximoDia') : t('agendamentos.proximaSemana')
            "
            :title="
              visao === 'dia' ? t('agendamentos.proximoDia') : t('agendamentos.proximaSemana')
            "
            @click="andar(1)"
          />
          <Button
            v-if="!ehHoje"
            type="button"
            severity="secondary"
            outlined
            icon="ph ph-arrow-u-up-left"
            :label="t('agendamentos.hoje')"
            @click="irPara({ data: null })"
          />
          <span v-if="avisoDoFuso" class="ag__fuso" :title="avisoDoFuso.dica">
            <i class="ph ph-clock-countdown" aria-hidden="true" />
            {{ avisoDoFuso.texto }}
            <span class="sr-only">. {{ avisoDoFuso.dica }}</span>
          </span>
        </div>

        <div class="ag__como">
          <SelectButton
            :model-value="visao"
            :options="opcoesDeVisao"
            option-label="rotulo"
            option-value="valor"
            :allow-empty="false"
            :aria-label="t('agendamentos.visao.rotulo')"
            @update:model-value="(valor: 'dia' | 'semana') => irPara({ visao: valor })"
          />
          <Button
            type="button"
            severity="secondary"
            outlined
            icon="ph ph-sliders-horizontal"
            :label="t('agendamentos.exibicao')"
            aria-haspopup="dialog"
            @click="exibicao?.toggle($event)"
          />
        </div>
      </div>

      <Popover ref="calendario">
        <DatePicker
          :model-value="diaDoCalendario"
          inline
          :aria-label="t('agendamentos.escolherDia')"
          @update:model-value="escolherNoCalendario"
        />
      </Popover>

      <Popover ref="exibicao">
        <div class="ag__exibicao">
          <section v-if="visao === 'dia'" class="ag__opcao">
            <span id="ag-colunas" class="ag__rotulo">{{ t('agendamentos.agrupar.rotulo') }}</span>
            <SelectButton
              :model-value="agrupar"
              :options="opcoesDeAgrupamento"
              option-label="rotulo"
              option-value="valor"
              :allow-empty="false"
              aria-labelledby="ag-colunas"
              @update:model-value="(valor: Agrupamento) => irPara({ agrupar: valor })"
            />
          </section>
          <label class="ag__chave">
            <span>{{ t('agendamentos.ocultarRiscados') }}</span>
            <ToggleSwitch v-model="ocultarRiscados" />
          </label>
        </div>
      </Popover>

      <p v-if="erro && jaCarregou" class="ag__aviso ui-folha" role="alert">
        <span class="ui-ladrilho ui-ladrilho--risco" aria-hidden="true">
          <i class="ph ph-warning-circle" />
        </span>
        <span>{{ erro }}</span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('cadastro.tentarDeNovo')"
          @click="carregar()"
        />
      </p>

      <!-- O dia -->
      <template v-if="visao === 'dia'">
        <p v-if="diaNaTela?.clinicaFechada" class="ag__aviso ui-folha" role="status">
          <span class="ui-ladrilho ui-ladrilho--atencao" aria-hidden="true">
            <i class="ph ph-calendar-x" />
          </span>
          <span>
            {{
              feriado
                ? t('agendamentos.fechadoNoFeriado', { nome: feriado.nome })
                : t('agendamentos.fechado')
            }}
          </span>
        </p>
        <p v-else-if="feriado" class="ag__aviso ui-folha" role="status">
          <span class="ui-ladrilho ui-ladrilho--neutro" aria-hidden="true">
            <i class="ph ph-calendar-star" />
          </span>
          <span>
            {{
              feriado.abre && feriado.fecha
                ? t('agendamentos.feriadoComHorario', {
                    nome: feriado.nome,
                    abre: feriado.abre,
                    fecha: feriado.fecha,
                  })
                : feriado.nome
            }}
          </span>
        </p>

        <div v-if="!diaNaTela" class="ag__folha ui-folha" aria-busy="true">
          <Skeleton height="2rem" width="40%" />
          <Skeleton height="24rem" />
        </div>

        <UiVazioIlustrado
          v-else-if="!diaNaTela.colunas.length && semEquipeNaAgenda"
          icone="ph ph-users-three"
          :titulo="t('agendamentos.guia.vazioTitulo')"
          :texto="t('agendamentos.guia.vazioTexto')"
          :guia-titulo="t('agendamentos.guia.titulo')"
          :passos="passosDaAgenda"
        >
        </UiVazioIlustrado>

        <UiVazioIlustrado
          v-else-if="!diaNaTela.colunas.length"
          icone="ph ph-moon"
          :titulo="t('agendamentos.vazio.titulo')"
          :texto="t('agendamentos.vazio.descricao')"
        >
          <template #acao>
            <!-- A clínica abre e ninguém tem expediente: quem gere a equipe acerta o de cada um. -->
            <Button
              v-if="podeGerirEquipe && !diaNaTela.clinicaFechada"
              :as="RouterLink"
              to="/parceiro/profissionais"
              icon="ph ph-clock-user"
              :label="t('agendamentos.vazio.expedientes')"
            />
            <Button
              type="button"
              severity="secondary"
              outlined
              icon="ph ph-calendar-blank"
              :label="t('agendamentos.vazio.semana')"
              @click="irPara({ visao: 'semana' })"
            />
          </template>
        </UiVazioIlustrado>

        <section v-else-if="diaLivre" class="ag-livre ui-folha" aria-labelledby="ag-livre">
          <div class="ag-livre__recado">
            <span class="ui-ladrilho ui-ladrilho--g ui-ladrilho--lugar" aria-hidden="true">
              <i class="ph ph-calendar-blank" />
            </span>
            <h2 id="ag-livre" class="ag-livre__titulo">{{ t('agendamentos.livre.titulo') }}</h2>
            <p class="ag-livre__texto">
              <span v-if="quemAtende">{{ quemAtende }}</span>
              {{ diaPassou ? t('agendamentos.livre.passado') : t('agendamentos.livre.convite') }}
            </p>
            <div class="ag-livre__acoes">
              <Button
                v-if="podeEscrever && !diaPassou"
                type="button"
                icon="ph ph-calendar-plus"
                :label="t('agendamentos.marcar.titulo')"
                @click="abrirMarcacao()"
              />
              <Button
                v-if="proximoComHorario"
                type="button"
                severity="secondary"
                outlined
                icon="ph ph-arrow-right"
                icon-pos="right"
                :label="
                  t('agendamentos.livre.proximo', {
                    dia: frases.diaPorExtenso(proximoComHorario),
                  })
                "
                @click="irPara({ data: proximoComHorario })"
              />
              <Button
                type="button"
                severity="secondary"
                outlined
                icon="ph ph-rows"
                :label="t('agendamentos.livre.grade')"
                @click="gradeAberta = true"
              />
            </div>
          </div>

          <div v-if="paraEncher.length && !diaPassou" class="ag-livre__encher">
            <h3 class="ag-livre__subtitulo">{{ t('agendamentos.livre.encher.titulo') }}</h3>
            <ul class="ag-livre__lista">
              <li v-for="item in paraEncher" :key="item.id">
                <RouterLink class="ag-livre__item" :to="item.to">
                  <span class="ui-ladrilho" aria-hidden="true"><i :class="item.icone" /></span>
                  <span class="ag-livre__item-texto">
                    <strong>{{ item.rotulo }}</strong>
                    <small>{{ item.dica }}</small>
                  </span>
                  <span v-if="item.total" class="ui-contagem">{{
                    rotulos.numero(item.total)
                  }}</span>
                  <i class="ph ph-caret-right ag-livre__seta" aria-hidden="true" />
                </RouterLink>
              </li>
            </ul>
          </div>
        </section>

        <div
          v-else
          class="ag__folha ui-folha"
          :class="{ 'ag__folha--lendo': carregando || movendo }"
          :aria-busy="carregando || movendo"
        >
          <GradeDoDia
            :dia="diaNaTela"
            :passo="passo"
            :pode-escrever="podeEscrever"
            :ocultar-riscados="ocultarRiscados"
            :agora="agora"
            :nome-do-tipo="nomeDoTipo"
            :contas="contasNaGrade"
            @abrir="abrir"
            @criar="marcarNaGrade"
            @mover="soltouNaGrade"
          />
        </div>
      </template>

      <!-- A semana -->
      <template v-else>
        <div v-if="!semanaNaTela" class="ag__folha ui-folha" aria-busy="true">
          <Skeleton height="12rem" />
        </div>
        <div v-else class="ag__folha ui-folha" :class="{ 'ag__folha--lendo': carregando }">
          <SemanaDaAgenda
            :semana="semanaNaTela"
            :hoje="hoje"
            :ocultar-riscados="ocultarRiscados"
            @escolher="(escolhido) => irPara({ data: escolhido, visao: 'dia' })"
          />
        </div>
      </template>
    </div>

    <template #sempre>
      <AgendamentoGaveta
        v-model:visible="detalheAberto"
        :agendamento="aberto"
        :contas="contasNaGrade"
        :fuso="fuso"
        :profissionais="profissionais"
        :salas="salas"
        :tipos="tipos"
        :pode-escrever="podeEscrever"
        :pode-obito="podeObito"
        :hoje="hoje"
        :relogio="relogio"
        :nome-do-usuario="nomeDoUsuario"
        :avisar-sem-canal="avisarNaGaveta"
        @mudou="mudouNaGaveta"
        @alterado="alterado"
        @retorno="marcarRetorno"
        @justificado="justificado"
        @obito="avisarObito"
      />

      <Dialog
        v-model:visible="fecharTurnoAberto"
        modal
        :header="t('faltas.lote.titulo')"
        :style="{ width: 'min(30rem, calc(100vw - 32px))' }"
      >
        <p class="ag__confirmar">
          {{ t('faltas.lote.pergunta', { n: semChegada.length }, semChegada.length) }}
        </p>
        <ul class="ag__turno">
          <li v-for="item in semChegada" :key="item.id">
            <span class="ui-num">{{ item.inicio.slice(11, 16) }}</span>
            <bdi>{{ item.paciente.nome }}</bdi>
            <span class="ag__turno-com">{{
              profissionais.find((pessoa) => pessoa.id === item.profissionalId)?.nome ?? ''
            }}</span>
          </li>
        </ul>
        <template #footer>
          <Button
            type="button"
            severity="secondary"
            outlined
            :label="t('agendamentos.voltar')"
            :disabled="fechandoTurno"
            @click="fecharTurnoAberto = false"
          />
          <Button
            type="button"
            icon="ph ph-user-minus"
            :label="t('faltas.lote.confirmar')"
            :loading="fechandoTurno"
            @click="fecharTurno"
          />
        </template>
      </Dialog>

      <MarcarGaveta
        v-if="podeEscrever"
        v-model:visible="marcarAberto"
        :inicio="inicioDaMarcacao"
        :fuso="fuso"
        :profissionais="profissionaisQueMarcam"
        :salas="salas"
        :tipos="tipos"
        @marcado="marcado"
      />

      <Dialog
        :visible="Boolean(aConfirmar)"
        modal
        :header="t('agendamentos.fechadoTitulo')"
        :style="{ width: 'min(28rem, calc(100vw - 32px))' }"
        @update:visible="(valor: boolean) => !valor && (aConfirmar = null)"
      >
        <p class="ag__confirmar">{{ aConfirmar?.frase }}</p>
        <template #footer>
          <Button
            type="button"
            severity="secondary"
            outlined
            :label="t('agendamentos.voltar')"
            :disabled="movendo"
            @click="aConfirmar = null"
          />
          <Button
            type="button"
            :label="t('agendamentos.mudar.mesmoAssim')"
            :loading="movendo"
            @click="aConfirmar && moverPelaGrade(aConfirmar.movimento, true)"
          />
        </template>
      </Dialog>

      <!-- O arraste que muda a hora ou o profissional: confirmar, com o aviso ao responsável. -->
      <Dialog
        :visible="Boolean(aMover)"
        modal
        :header="t('agendamentos.mudar.titulo')"
        :style="{ width: 'min(30rem, calc(100vw - 32px))' }"
        @update:visible="(valor: boolean) => !valor && !movendo && (aMover = null)"
      >
        <div v-if="aMover" class="ag__mover">
          <p class="ag__confirmar">{{ fraseDoArraste(aMover.movimento) }}</p>
          <AvisoAoResponsavelCampos
            :aviso="avisoDoArraste"
            prefixo="arraste-aviso"
            :desabilitado="movendo"
          />
          <p v-if="aMover.frase" class="eg__aviso" role="alert">
            <i class="ph ph-prohibit" aria-hidden="true" />
            <span>{{ aMover.frase }}</span>
          </p>
          <p v-if="erroDoArraste" class="eg__erro" role="alert">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ erroDoArraste }}</span>
          </p>
        </div>
        <template #footer>
          <Button
            type="button"
            severity="secondary"
            outlined
            :label="t('agendamentos.voltar')"
            :disabled="movendo"
            @click="aMover = null"
          />
          <Button
            type="button"
            icon="ph ph-check"
            :label="
              aMover?.frase ? t('agendamentos.mudar.mesmoAssim') : t('agendamentos.mudar.salvar')
            "
            :loading="movendo"
            :disabled="avisoDoArraste.lendo.value"
            @click="confirmarArraste"
          />
        </template>
      </Dialog>

      <DesfazerNaAgenda
        :feito="feito"
        :desfazendo="desfazendo"
        @desfazer="desfazer"
        @sumiu="feito = null"
      />
    </template>
  </UiPagina>
</template>

<style scoped>
.ag {
  display: grid;
  gap: 16px;
}

.ag__barra {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
}

/* O aviso do fuso: texto de apoio ao lado da data, não um alerta (nada está errado). */
.ag__fuso {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tinta-2);
  font-size: 13px;
}

.ag__fuso i {
  font-size: 15px;
}

.ag__onde,
.ag__como {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.ag__data :deep(.p-button-label) {
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

.ag__exibicao {
  display: grid;
  gap: 14px;
  min-width: 16rem;
}

.ag__opcao {
  display: grid;
  gap: 6px;
}

.ag__rotulo {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
}

.ag__chave {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: var(--tinta);
  font-size: 14px;
  cursor: pointer;
}

.ag__aviso {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0;
  padding: 12px 16px;
  color: var(--tinta);
  font-size: 14px;
}

.ag__aviso > span:nth-child(2) {
  flex: 1;
}

.ag__folha {
  display: grid;
  gap: 12px;
  padding: 16px;
  transition: opacity 150ms ease-out;
}

.ag__folha--lendo {
  opacity: 0.7;
}

.ag__turno {
  display: grid;
  max-height: 16rem;
  margin: 12px 0 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}

.ag__turno li {
  display: grid;
  align-items: baseline;
  gap: 10px;
  padding: 8px 0;
  color: var(--tinta);
  font-size: 14px;
  grid-template-columns: auto minmax(0, 1fr) auto;
}

.ag__turno li + li {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.ag__turno .ui-num,
.ag__turno-com {
  color: var(--tinta-2);
  font-size: 13px;
}

.ag__confirmar {
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
}

.ag__mover {
  display: grid;
  gap: 18px;
}

.ag__mover .eg__aviso i {
  color: var(--risco-tinta);
}

@media (prefers-reduced-motion: reduce) {
  .ag__folha {
    transition: none;
  }
}

/* --------------------------------------------------------------------------- dia livre */

/*
 * O recado à esquerda (o ladrilho, o título, quem atende e as ações) e, à direita, quem está
 * esperando para encher o dia. Sem largura, um embaixo do outro.
 */
.ag-livre {
  container: dia-livre / inline-size;
  display: grid;
  align-items: start;
  gap: 24px 40px;
  padding: 28px;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
}

.ag-livre__recado {
  display: grid;
  justify-items: start;
  gap: 10px;
}

.ag-livre__titulo {
  margin: 6px 0 0;
  color: var(--tinta);
  font-size: 19px;
  font-weight: 650;
  letter-spacing: -0.015em;
}

.ag-livre__texto {
  display: grid;
  max-width: 52ch;
  gap: 2px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 14px;
  line-height: 1.5;
}

.ag-livre__acoes {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 6px;
}

.ag-livre__encher {
  display: grid;
  gap: 8px;
}

.ag-livre__subtitulo {
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 650;
}

.ag-livre__lista {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ag-livre__lista > li + li {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.ag-livre__item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 8px;
  border-radius: 12px;
  color: inherit;
  text-decoration: none;
}

.ag-livre__item:hover {
  background: color-mix(in oklab, var(--tinta) 4.5%, transparent);
}

.ag-livre__item:focus-visible {
  outline: 2px solid var(--p-primary-color);
  outline-offset: -2px;
}

.ag-livre__item-texto {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: 1px;
}

.ag-livre__item-texto strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 650;
}

.ag-livre__item-texto small {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.ag-livre__seta {
  color: var(--tinta-3);
  font-size: 15px;
}

@container dia-livre (max-width: 760px) {
  .ag-livre {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
