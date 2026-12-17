<script setup lang="ts">
/**
 * Hoje no Hotel, o painel do dia, pela API (PJ-LJEOMH, guia `bff-telas.md`, seção 8).
 *
 * Quem abre o portal às sete não pergunta "que acomodação está livre"; pergunta **quem entra, quem
 * está e quem sai hoje, e o que não pode esperar**. A tela responde no caminho que o hóspede faz
 * pela casa (o desenho de 19/10/2026): chegam hoje, na casa, saem hoje; embaixo, o que pede ação e,
 * por último, calmo, o bem-estar da casa e a medicação de hoje.
 *
 * ## Um pedido
 *
 * O painel era um protótipo com dados locais. Agora tudo vem de `GET .../hotel/telas/painel` (o
 * catálogo da casa segue no `GET /catalogos` de todo o Hotel): os hóspedes, a prancheta do dia, a
 * passagem do turno (só com `hotel.rotina`), as reservas de hoje e as saídas com o que trava o
 * check-out e o saldo (só com `hotel.valores`; o cuidador não vê). Eram quatro leituras e mais uma
 * estadia por animal que saía.
 *
 * Parte que veio `ok: false` pede a rota de sempre daquela parte; as saídas não têm outra rota e
 * mostram "não carregou". A passagem e a prancheta cortadas (`truncado`) avisam e buscam a lista
 * inteira pela rota de sempre. As ocorrências graves sem contato vêm sempre inteiras.
 */
import Button from 'primevue/button'
import { useToast } from 'primevue/usetoast'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { iniciais } from '@/components/cadastro/useRotulosDoCadastro'
import { porGravidade, type LinhaDaTabela } from '@/components/home/pauta-tabela'
import { useRotulosDasReservas } from '@/components/hotel/reservas/useRotulosDasReservas'
import PassagemDoHotelGaveta from '@/components/hotel/rotina/PassagemDoHotelGaveta.vue'
import UiAbertura, { type IndicadorDaAbertura } from '@/components/ui/UiAbertura.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiPauta from '@/components/ui/UiPauta.vue'
import UiSecao from '@/components/ui/UiSecao.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import HotelTour from '@/features/hotel/components/base/HotelTour.vue'
import PetAvatar from '@/features/hotel/components/base/PetAvatar.vue'
import type { PassoDoTour } from '@/features/hotel/components/base/tour-types'
import { INTL_LOCALE, type Locale } from '@/i18n/locales'
import { listarHospedes, type Hospede } from '@/service/parceiro/hotel-estadia-service'
import { listarReservas, type ItemDaLista } from '@/service/parceiro/hotel-reservas-service'
import {
  lerPrancheta,
  lerTurnoAtual,
  type EntregaDoTurno,
  type Prancheta,
  type TurnoAtual,
} from '@/service/parceiro/hotel-rotina-service'
import { listarProfissionais, type Profissional } from '@/service/parceiro/profissionais-service'
import {
  dadosDaParte,
  lerTelaDoPainelDoHotel,
  type ImpedimentoDaSaida,
  type ParteDaTela,
  type SaidaDoPainel,
} from '@/service/parceiro/telas-service'
import { ESPECIE_DO_AVATAR } from '@/utils/parceiro/acesso-na-lista'

import BemEstarDoPainel from './BemEstarDoPainel.vue'
import {
  acompanhantes,
  animalPrincipal,
  assuntosDaPauta,
  chegamHoje,
  naCasa,
  noitesNaCasa,
  ocorrenciasPorEstadia,
  passagemCortada,
  prontaParaSair,
  remediosPendentes,
  saidasNoPainel,
  type HospedeNoPainel,
  type SaidaNoPainel,
} from './painel-do-hotel'

const { t, locale } = useI18n()
const toast = useToast()
const rotulos = useRotulosDasReservas()
const { store, parceiroQuery } = useParceiroPortal()

/**
 * Quantas linhas cada coluna mostra antes do link para a lista inteira: com a casa cheia (13 saídas
 * de uma vez), a coluna descia três telas e empurrava a pauta para longe.
 */
const LIMITE_POR_COLUNA = 6

/* Fazer o check-in e o check-out: o balcão do hotel (`hotel.reserva`), com o Hotel para escrever. */
const escreve = computed(() => Boolean(store.modulo('HOTEL')?.podeEscrever))
const balcao = computed(() => escreve.value && store.temPermissao('hotel.reserva'))
const podeExecutarRotina = computed(() => escreve.value && store.temPermissao('hotel.rotina'))

/* ---------------------------------------------------------------------------- a leitura */

const hoje = ref('')
const hospedes = ref<Hospede[]>([])
const maisHospedes = ref(false)
const prancheta = ref<Prancheta | null>(null)
const turno = ref<TurnoAtual | null>(null)
const reservas = ref<ItemDaLista[]>([])
/** As reservas de hoje vêm só na primeira página (20): com mais, as chegadas dizem "mais de". */
const reservasCortadas = ref(false)
/** `null`: a parte não carregou (as saídas não têm outra rota). */
const saidas = ref<SaidaDoPainel[] | null>([])
const saidasCortadas = ref(false)

/** As partes que faltaram mesmo depois da rota de sempre: o pedaço diz "não carregou". */
const falhou = ref({ hospedes: false, reservas: false, prancheta: false })
/** A passagem veio cortada: a tela avisa e busca a lista inteira (`buscando` enquanto isso). */
const passagemInteira = ref<'buscando' | 'falhou' | null>(null)

const carregou = ref(false)
const carregando = ref(false)
const erro = ref('')
/** Releitura que falhou com a tela já desenhada: o que estava fica, com o aviso em cima. */
const avisoDaReleitura = ref('')

/** Com `NAO_LIBERADO` a parte é um estado; com os outros motivos, a rota de sempre responde. */
function pedeARotaDeSempre(parte: ParteDaTela<unknown> | undefined) {
  return Boolean(parte && !parte.ok && parte.motivo !== 'NAO_LIBERADO')
}

async function lerHospedesPelaRota() {
  try {
    const pagina = await listarHospedes(null, parceiroQuery())
    hospedes.value = pagina.hospedes
    maisHospedes.value = Boolean(pagina.proximoCursor)
  } catch {
    falhou.value.hospedes = true
  }
}

async function lerReservasPelaRota(dia: string) {
  try {
    const pagina = await listarReservas({ de: dia, ate: dia }, parceiroQuery())
    reservas.value = pagina.itens
    reservasCortadas.value = Boolean(pagina.proximoCursor)
  } catch {
    falhou.value.reservas = true
  }
}

async function lerPranchetaPelaRota(dia: string) {
  try {
    prancheta.value = await lerPrancheta({ dia }, parceiroQuery())
  } catch {
    /* Cortada e a rota falhou: fica a cortada, que tem os cartões e as contas. */
    if (!prancheta.value) falhou.value.prancheta = true
  }
}

async function lerTurnoPelaRota() {
  try {
    turno.value = await lerTurnoAtual(parceiroQuery())
    passagemInteira.value = null
  } catch {
    if (passagemInteira.value) passagemInteira.value = 'falhou'
  }
}

async function carregar() {
  if (carregando.value) return
  carregando.value = true
  avisoDaReleitura.value = ''

  try {
    const tela = await lerTelaDoPainelDoHotel(parceiroQuery())
    const dia = tela.hoje
    const depois: Promise<void>[] = []

    hoje.value = dia
    falhou.value = { hospedes: false, reservas: false, prancheta: false }

    const daLista = dadosDaParte(tela.hospedes)
    hospedes.value = daLista?.hospedes ?? []
    maisHospedes.value = Boolean(daLista?.proximoCursor) || Boolean(tela.hospedes.truncado)
    if (pedeARotaDeSempre(tela.hospedes)) depois.push(lerHospedesPelaRota())

    const dasReservas = dadosDaParte(tela.reservasDeHoje)
    reservas.value = dasReservas?.itens ?? []
    reservasCortadas.value = Boolean(dasReservas?.proximoCursor)
    if (pedeARotaDeSempre(tela.reservasDeHoje)) depois.push(lerReservasPelaRota(dia))

    prancheta.value = dadosDaParte(tela.prancheta)
    if (pedeARotaDeSempre(tela.prancheta) || tela.prancheta.truncado)
      depois.push(lerPranchetaPelaRota(dia))

    turno.value = dadosDaParte(tela.passagem)
    passagemInteira.value = null
    if (pedeARotaDeSempre(tela.passagem)) depois.push(lerTurnoPelaRota())
    else if (passagemCortada(turno.value)) {
      passagemInteira.value = 'buscando'
      depois.push(lerTurnoPelaRota())
    }

    const dasSaidas = dadosDaParte(tela.saidas)
    saidas.value = dasSaidas ? dasSaidas.itens : null
    saidasCortadas.value = Boolean(dasSaidas?.truncado || tela.saidas.truncado)

    erro.value = ''
    carregou.value = true
    await Promise.all(depois)
  } catch (err) {
    const mensagem = lerErroDoCadastro(err, t('painelDoHotel.erro')).mensagem
    if (carregou.value) avisoDaReleitura.value = mensagem
    else erro.value = mensagem
  } finally {
    carregando.value = false
  }
}

/* O relógio de "em 20 min" e "atrasou 1 h": anda sozinho, sem reler a API. */
const agora = ref(Date.now())
const pulso = setInterval(() => (agora.value = Date.now()), 30_000)
onBeforeUnmount(() => clearInterval(pulso))

onMounted(carregar)

/* ------------------------------------------------------------------------------ o caminho */

const chegam = computed(() => chegamHoje(reservas.value, hoje.value))
const saem = computed<SaidaNoPainel[]>(() =>
  saidas.value ? saidasNoPainel(saidas.value, hospedes.value, reservas.value) : [],
)
const ocorrencias = computed(() => ocorrenciasPorEstadia(turno.value))
const remedios = computed(() => remediosPendentes(prancheta.value))
const naCasaOrdenados = computed(() => naCasa(hospedes.value, ocorrencias.value, remedios.value))
const naCasaVisiveis = computed(() => naCasaOrdenados.value.slice(0, LIMITE_POR_COLUNA))
const chegamVisiveis = computed(() => chegam.value.slice(0, LIMITE_POR_COLUNA))
const rotuloChegam = computed(() =>
  reservasCortadas.value ? `${chegam.value.length}+` : String(chegam.value.length),
)
const saemVisiveis = computed(() => saem.value.slice(0, LIMITE_POR_COLUNA))
/** As saídas que não cabem na coluna (com a lista cortada pela API, "mais de"). */
const saidasDeFora = computed(() => Math.max(0, saem.value.length - LIMITE_POR_COLUNA))

type Tom = 'risco' | 'atencao' | 'ok' | 'neutro' | 'lugar'
type Selo = { id: string; tom: Tom; icone: string; texto: string }

const especie = (valor: string | null | undefined) =>
  valor ? (ESPECIE_DO_AVATAR[valor] ?? null) : null

/** Duração curta: minutos na primeira hora, horas até dois dias, depois dias. */
function duracao(minutos: number) {
  if (minutos < 60) return t('hotel.formato.minutos', { valor: minutos })
  if (minutos < 48 * 60) return t('hotel.formato.horas', { valor: Math.floor(minutos / 60) })
  const dias = Math.floor(minutos / (24 * 60))
  return t('hotel.formato.dias', { valor: dias }, dias)
}

/**
 * O relógio de uma chegada ou saída: quanto falta, ou quanto atrasou. Meia hora de folga: o
 * trânsito de quem vem trazer o animal não é atraso. As datas vêm com o offset da casa.
 */
function relogio(iso: string) {
  const minutos = Math.round((Date.parse(iso) - agora.value) / 60_000)
  if (minutos < -30)
    return { texto: t('hotel.hoje.selo.atrasou', { tempo: duracao(-minutos) }), atrasado: true }
  if (minutos <= 5) return { texto: t('hotel.hospedes.foco.agora'), atrasado: false }
  return { texto: t('hotel.hospedes.foco.em', { tempo: duracao(minutos) }), atrasado: false }
}

/** "08:00" hoje; de outro dia, só a data ("10 de dez."): o selo diz que atrasou. */
function horaOuDia(iso: string) {
  return iso.slice(0, 10) === hoje.value ? rotulos.hora(iso) : rotulos.dia(iso)
}

function metaDaChegada(reserva: ItemDaLista) {
  const outros = acompanhantes(reserva)
  return [
    reserva.acomodacao.nome,
    outros.length
      ? t('hotel.hospedes.cartao.com', { pet: outros.map((animal) => animal.nome).join(', ') })
      : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

function metaDoHospede(hospede: Hospede) {
  const noites = noitesNaCasa(hospede.entradaEm, hoje.value)
  return [hospede.acomodacaoNome, t('hotel.hospedes.cartao.noites', { total: noites }, noites)]
    .filter(Boolean)
    .join(' · ')
}

function selosNaCasa(item: HospedeNoPainel): Selo[] {
  const selos: Selo[] = []
  const { hospede, remedio } = item

  if (item.ocorrencias > 0)
    selos.push({
      id: 'ocorrencia',
      tom: 'risco',
      icone: 'ph ph-phone-call',
      texto: t('hotel.hoje.selo.ocorrencia'),
    })

  if (remedio) {
    const hora = horaOuDia(remedio.previstaPara)
    selos.push({
      id: 'remedio',
      tom:
        remedio.situacao === 'ATRASADA'
          ? 'risco'
          : remedio.situacao === 'NA_JANELA'
            ? 'atencao'
            : 'neutro',
      icone: 'ph ph-pill',
      texto:
        remedio.situacao === 'ATRASADA'
          ? t('hotel.hoje.selo.remedioAtrasado', { hora })
          : t('hotel.hoje.selo.remedio', { hora }),
    })
  }

  if (hospede.boletimRetido && item.ocorrencias === 0)
    selos.push({
      id: 'boletim',
      tom: 'atencao',
      icone: 'ph ph-envelope-simple',
      texto: t('hotel.hoje.selo.boletim'),
    })

  if (hospede.atrasado)
    selos.push({
      id: 'saida',
      tom: 'atencao',
      icone: 'ph ph-sign-out',
      texto: t('estadiaDoHotel.hospedes.cartao.passouDaSaida'),
    })
  else if (hospede.saidaPrevista.slice(0, 10) === hoje.value)
    selos.push({
      id: 'sai',
      tom: 'lugar',
      icone: 'ph ph-sign-out',
      texto: t('hotel.hoje.selo.saiHoje', { hora: rotulos.hora(hospede.saidaPrevista) }),
    })

  return selos
}

const SELO_DO_IMPEDIMENTO: Record<
  ImpedimentoDaSaida['kind'],
  { tom: Tom; icone: string; chave: string }
> = {
  PESO_DE_SAIDA: { tom: 'atencao', icone: 'ph ph-scales', chave: 'hotel.painel.faltaPesar' },
  PERTENCE: { tom: 'atencao', icone: 'ph ph-backpack', chave: 'hotel.hoje.selo.pertences' },
  OCORRENCIA_SEM_CONTATO: {
    tom: 'risco',
    icone: 'ph ph-phone-call',
    chave: 'hotel.hoje.selo.ocorrencia',
  },
}

/** O que falta para liberar: os impedimentos do check-out e, para quem vê valores, o saldo. */
function selosDaSaida({ saida }: SaidaNoPainel): Selo[] {
  const selos: Selo[] = saida.impedimentos.map((impedimento) => ({
    id: impedimento.kind,
    tom: SELO_DO_IMPEDIMENTO[impedimento.kind].tom,
    icone: SELO_DO_IMPEDIMENTO[impedimento.kind].icone,
    texto: t(SELO_DO_IMPEDIMENTO[impedimento.kind].chave),
  }))

  if ((saida.saldoCentavos ?? 0) > 0)
    selos.push({
      id: 'saldo',
      tom: 'neutro',
      icone: 'ph ph-money',
      texto: t('hotel.hoje.selo.saldo', { valor: rotulos.dinheiro(saida.saldoCentavos ?? 0) }),
    })

  return selos.length
    ? selos
    : [
        {
          id: 'pronto',
          tom: 'ok',
          icone: 'ph ph-check-circle',
          texto: t('hotel.painel.prontoParaSair'),
        },
      ]
}

const rotaDaEstadia = (hospedagemId: string) => `/hotel/hospedagem/${hospedagemId}`
const rotaDaReserva = (reservaId: string) => `/hotel/reserva/${reservaId}`

/** Quantos animais estão na casa; com mais de uma página, "50+". */
const totalNaCasa = computed(() => hospedes.value.length)
const rotuloNaCasa = computed(() =>
  maisHospedes.value ? `${totalNaCasa.value}+` : String(totalNaCasa.value),
)

/* ------------------------------------------------------------------------ o que pede ação */

const linhasDaPauta = computed<LinhaDaTabela[]>(() => {
  const porEstadia = new Map(hospedes.value.map((hospede) => [hospede.hospedagemId, hospede]))
  const rosto = (nome: string, hospede?: Hospede): LinhaDaTabela['pet'] => ({
    nome,
    iniciais: iniciais(nome),
    especie: especie(hospede?.especie),
    fotoUrl: hospede?.fotoUrl ?? undefined,
  })

  const linhas = assuntosDaPauta(turno.value, hospedes.value, prancheta.value).map<LinhaDaTabela>(
    (assunto) => {
      if (assunto.tipo === 'ocorrencia')
        return {
          id: `ocor-${assunto.hospedagemId}`,
          to: rotaDaEstadia(assunto.hospedagemId),
          frase: t('hotel.painel.pauta.ocorrencia', { pet: assunto.pacienteNome }),
          detalhe:
            assunto.quantas > 1
              ? t('rotinaDoHotel.turno.travas', { n: assunto.quantas }, assunto.quantas)
              : undefined,
          tom: 'risco',
          onde: t('hotel.painel.onde.estadia'),
          pet: rosto(assunto.pacienteNome, porEstadia.get(assunto.hospedagemId)),
        }
      if (assunto.tipo === 'boletim')
        return {
          id: `bol-${assunto.hospede.hospedagemId}`,
          to: rotaDaEstadia(assunto.hospede.hospedagemId),
          frase: t('hotel.painel.pauta.boletim', { pet: assunto.hospede.pacienteNome }),
          tom: 'atencao',
          onde: t('hotel.painel.onde.estadia'),
          pet: rosto(assunto.hospede.pacienteNome, assunto.hospede),
        }
      return {
        id: 'rotina',
        to: '/hotel/rotina',
        frase: t('inicio.pauta.rotina', { total: assunto.atrasadas }, assunto.atrasadas),
        detalhe:
          assunto.medicacoes > 0
            ? t(
                'inicio.pauta.parte.medicacoesAtrasadas',
                { total: assunto.medicacoes },
                assunto.medicacoes,
              )
            : undefined,
        tom: assunto.tom,
        onde: t('inicio.pauta.onde.rotina'),
      }
    },
  )

  return porGravidade(linhas)
})

/* ----------------------------------------------------------------------------- o cabeçalho */

const fraseDoResumo = computed(() => {
  const total = linhasDaPauta.value.length
  const urgentes = linhasDaPauta.value.filter((linha) => linha.tom === 'risco').length
  if (urgentes > 0) return t('clinico.meuDia.resumo.urgentes', { total: urgentes }, urgentes)
  if (total > 0) return t('clinico.meuDia.resumo.pendentes', { total }, total)
  return t('hotel.hoje.painel.emDia')
})

const dataDeHoje = computed(() => {
  if (!hoje.value) return ''
  const intl = INTL_LOCALE[locale.value as Locale]
  const rotulo = new Intl.DateTimeFormat(intl, {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${hoje.value}T12:00:00Z`))
  return rotulo.charAt(0).toLocaleUpperCase(intl) + rotulo.slice(1)
})

/** O turno numa frase, como na Rotina: "Tarde, das 14:00 às 22:00, com Taís." */
const fraseDoTurno = computed(() => {
  const atual = turno.value?.atual
  if (atual)
    return t('rotinaDoHotel.turno.atual', {
      turno: t(`rotinaDoHotel.turno.kind.${atual.kind}`),
      inicio: rotulos.hora(atual.inicio),
      fim: rotulos.hora(atual.fimPrevisto),
      nome: atual.responsavel.nome,
    })
  const sugerido = turno.value?.sugerido
  if (sugerido)
    return t('rotinaDoHotel.turno.semTurno', {
      turno: t(`rotinaDoHotel.turno.kind.${sugerido.kind}`),
      inicio: rotulos.hora(sugerido.inicio),
      fim: rotulos.hora(sugerido.fimPrevisto),
    })
  return ''
})

const sobreAAbertura = computed(() =>
  [dataDeHoje.value, fraseDoTurno.value].filter(Boolean).join(' · '),
)

/** "0 de 49 tarefas da rotina feitas": o ritmo do dia, embaixo da frase principal. */
const andamentoDaRotina = computed(() => {
  const progresso = prancheta.value?.progresso
  if (!progresso?.total) return ''
  return t(
    'inicio.espacos.hotel.andamento',
    { feitas: progresso.resolvidas, total: progresso.total },
    progresso.total,
  )
})

/** Os números da casa, cada um levando aonde se resolve. */
const indicadores = computed<IndicadorDaAbertura[]>(() => {
  const lista: IndicadorDaAbertura[] = [
    {
      id: 'casa',
      valor: rotuloNaCasa.value,
      rotulo: t('inicio.espacos.hotel.naCasa'),
      icone: 'ph ph-house-line',
      to: '/hotel/hospedes',
    },
    {
      id: 'chegam',
      valor: rotuloChegam.value,
      rotulo: t('inicio.espacos.hotel.chegam', { total: chegam.value.length }, chegam.value.length),
      icone: 'ph ph-sign-in',
      to: '/hotel/reservas',
    },
  ]
  if (saidas.value)
    lista.push({
      id: 'saem',
      valor: saidasCortadas.value ? `${saem.value.length}+` : saem.value.length,
      rotulo: t('inicio.espacos.hotel.saem', { total: saem.value.length }, saem.value.length),
      icone: 'ph ph-sign-out',
      to: '/hotel/hospedes',
    })
  if (prancheta.value)
    lista.push({
      id: 'rotina',
      valor: prancheta.value.atrasadas,
      rotulo: t(
        'inicio.espacos.hotel.rotina',
        { total: prancheta.value.atrasadas },
        prancheta.value.atrasadas,
      ),
      icone: 'ph ph-list-checks',
      to: '/hotel/rotina',
      tom:
        prancheta.value.atrasadas === 0
          ? undefined
          : prancheta.value.tom === 'RISCO'
            ? 'risco'
            : 'atencao',
    })
  return lista
})

const vazio = computed(
  () =>
    carregou.value &&
    !erro.value &&
    !falhou.value.hospedes &&
    !falhou.value.reservas &&
    hospedes.value.length === 0 &&
    chegam.value.length === 0 &&
    saem.value.length === 0,
)

/*
 * O vazio que ensina: o dia sem ninguém mostra o caminho do hóspede pela casa (chega, fica, sai),
 * e o "Ver reservas" é o botão da etapa de quem chega (o check-in sai da reserva).
 */
const passosDoDia = computed<PassoDoGuia[]>(() =>
  [
    { id: 'chegam', titulo: 'chegam', icone: 'ph ph-sign-in' },
    { id: 'casa', titulo: 'naCasa', icone: 'ph ph-house-line' },
    { id: 'saem', titulo: 'saem', icone: 'ph ph-sign-out' },
  ].map(({ id, titulo, icone }) => ({
    id,
    icone,
    titulo: t(`hotel.hoje.painel.${titulo}`),
    texto: t(`hotel.hoje.painel.tour.${id}.texto`),
    acao:
      id === 'chegam'
        ? {
            rotulo: t('hotel.mapa.verReservas'),
            icone: 'ph ph-calendar-blank',
            to: '/hotel/reservas',
          }
        : undefined,
  })),
)

/* ------------------------------------------------------------------------------- o turno */

const meuId = computed(() => store.eu?.profissional?.id ?? null)
const souDono = computed(() => store.eu?.papel === 'DONO')

/* Passa quem está com o turno; o dono destrava o vencido (a API confere e diz quando não pode). */
const podePassar = computed(() => {
  const atual = turno.value?.atual
  if (!atual || !podeExecutarRotina.value) return false
  return atual.responsavel.profissionalId === meuId.value || (souDono.value && atual.vencido)
})

const passagemAberta = ref(false)
const profissionais = ref<Profissional[]>([])

async function abrirPassagem() {
  passagemAberta.value = true
  if (!profissionais.value.length)
    profissionais.value = await listarProfissionais({ ...parceiroQuery(), ativo: true }).catch(
      () => [],
    )
}

async function entregue(entrega: EntregaDoTurno) {
  await carregar()
  toast.add({
    severity: 'success',
    summary: t(
      'rotinaDoHotel.turno.entregue',
      { nome: entrega.novo.responsavel.nome, n: entrega.pendenciasCongeladas },
      entrega.pendenciasCongeladas,
    ),
    life: 4000,
  })
}

/* ------------------------------------------------------------------------------ o tutorial */

const tourAberto = ref(false)

const passosDoTour = computed<PassoDoTour[]>(() => [
  {
    titulo: t('hotel.hoje.painel.tour.pergunta.titulo'),
    texto: t('hotel.hoje.painel.tour.pergunta.texto'),
  },
  {
    alvo: '.posto--chegam',
    titulo: t('hotel.hoje.painel.tour.chegam.titulo'),
    texto: t('painelDoHotel.tour.chegam'),
  },
  {
    alvo: '.posto--casa',
    titulo: t('hotel.hoje.painel.tour.casa.titulo'),
    texto: t('hotel.hoje.painel.tour.casa.texto'),
  },
  {
    alvo: '.posto--saem',
    titulo: t('hotel.hoje.painel.tour.saem.titulo'),
    texto: t('hotel.hoje.painel.tour.saem.texto'),
  },
  {
    alvo: '.pauta-do-dia',
    titulo: t('hotel.hoje.painel.tour.pauta.titulo'),
    texto: t('painelDoHotel.tour.pauta'),
  },
  {
    alvo: '.bem-estar',
    titulo: t('hotel.hoje.painel.tour.bemEstar.titulo'),
    texto: t('hotel.hoje.painel.tour.bemEstar.texto'),
  },
  ...(podePassar.value
    ? [
        {
          alvo: '.acao-turno',
          titulo: t('hotel.hoje.painel.tour.turno.titulo'),
          texto: t('hotel.hoje.painel.tour.turno.texto'),
        },
      ]
    : []),
])
</script>

<template>
  <UiPagina
    :carregando="!carregou && !erro"
    :erro="erro"
    :vazio="vazio"
    :vazio-titulo="t('hotel.painel.vazioTitulo')"
    :vazio-descricao="t('hotel.painel.vazioDescricao')"
    vazio-icone="ph ph-sun-horizon"
    :vazio-guia-titulo="t('hotel.painel.guiaTitulo')"
    :vazio-passos="passosDoDia"
    @tentar-de-novo="carregar"
  >
    <!--
      A abertura responde "como está a casa" antes de qualquer lista: a data e o turno em cima, a
      frase do momento, o ritmo da rotina e os números da casa. Sem dados, sem frase nem número.
    -->
    <template #cabecalho>
      <UiAbertura
        class="hoje__abertura"
        :sobre="sobreAAbertura"
        :titulo="erro || !carregou ? t('hotel.painel.titulo') : fraseDoResumo"
        :resumo="erro || !carregou ? '' : andamentoDaRotina"
        :indicadores="erro || !carregou ? [] : indicadores"
        :rotulo-dos-indicadores="t('clinico.meuDia.abertura.indicadores')"
      >
        <template #acoes>
          <Button
            :as="RouterLink"
            to="/hotel/rotina"
            icon="ph ph-list-checks"
            :label="t('hotel.painel.irParaRotina')"
          />
          <Button
            v-if="podePassar"
            type="button"
            class="acao-turno"
            icon="ph ph-arrows-left-right"
            :label="t('rotinaDoHotel.turno.passar')"
            severity="secondary"
            @click="abrirPassagem"
          />
          <Button
            type="button"
            icon="ph ph-question"
            :label="t('shell.guidance.tour')"
            severity="secondary"
            text
            :title="t('shell.guidance.tourTitulo')"
            @click="tourAberto = true"
          />
        </template>
      </UiAbertura>
    </template>

    <div class="hoje">
      <p v-if="avisoDaReleitura" class="ui-folha hoje__aviso" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ avisoDaReleitura }}</span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('rotinaDoHotel.prancheta.tentarDeNovo')"
          :loading="carregando"
          @click="carregar"
        />
      </p>

      <!--
        A passagem veio cortada (passou do teto da tela): o painel avisa e busca a lista inteira
        pela rota de sempre; se ela falhar, a lista inteira continua na Rotina.
      -->
      <p v-if="passagemInteira" class="ui-folha hoje__aviso" role="status">
        <i
          :class="passagemInteira === 'buscando' ? 'ph ph-hourglass' : 'ph ph-info'"
          aria-hidden="true"
        />
        <span>
          {{
            passagemInteira === 'buscando'
              ? t('painelDoHotel.passagemCortada')
              : t('painelDoHotel.passagemCortadaNaRotina')
          }}
        </span>
        <Button
          v-if="passagemInteira === 'falhou'"
          :as="RouterLink"
          to="/hotel/rotina"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-list-checks"
          :label="t('hotel.painel.irParaRotina')"
        />
      </p>

      <!-- O caminho do hóspede pela casa: entra, fica, sai. -->
      <div class="caminho" data-tour="hotel-painel">
        <section class="posto posto--chegam ui-folha" aria-labelledby="posto-chegam">
          <header class="posto__cabeca">
            <span class="ui-ladrilho ui-ladrilho--ok" aria-hidden="true">
              <i class="ph ph-sign-in" />
            </span>
            <h2 id="posto-chegam">{{ t('hotel.hoje.painel.chegam') }}</h2>
            <span v-if="!falhou.reservas" class="posto__total ui-num">{{ rotuloChegam }}</span>
          </header>

          <ul v-if="chegam.length" class="ui-lista">
            <li v-for="reserva in chegamVisiveis" :key="reserva.id" class="posto__item">
              <div class="posto__quem">
                <PetAvatar
                  :nome="animalPrincipal(reserva)?.nome ?? ''"
                  :iniciais="iniciais(animalPrincipal(reserva)?.nome ?? '')"
                  :especie="especie(animalPrincipal(reserva)?.especie)"
                  tamanho="md"
                />
                <span class="ui-linha__texto">
                  <strong class="ui-linha__titulo">{{ animalPrincipal(reserva)?.nome }}</strong>
                  <span class="ui-linha__meta">{{ metaDaChegada(reserva) }}</span>
                </span>
                <span
                  class="posto__tempo"
                  :class="{ 'posto__tempo--atrasado': relogio(reserva.entradaPrevista).atrasado }"
                >
                  <strong class="ui-num">{{ rotulos.hora(reserva.entradaPrevista) }}</strong>
                  <small>{{ relogio(reserva.entradaPrevista).texto }}</small>
                </span>
              </div>

              <ul class="posto__selos" :aria-label="t('hotel.hoje.painel.situacao')">
                <li
                  class="ui-selo"
                  :class="reserva.status === 'CONFIRMADA' ? 'ui-selo--ok' : 'ui-selo--atencao'"
                >
                  <i
                    :class="
                      reserva.status === 'CONFIRMADA' ? 'ph ph-check-circle' : 'ph ph-hourglass'
                    "
                    aria-hidden="true"
                  />
                  {{ rotulos.status(reserva.status) }}
                </li>
              </ul>

              <div class="posto__acoes">
                <Button
                  :as="RouterLink"
                  :to="rotaDaReserva(reserva.id)"
                  size="small"
                  :icon="balcao ? 'ph ph-sign-in' : 'ph ph-calendar-blank'"
                  :label="balcao ? t('hotel.reserva.fazerCheckIn') : t('painelDoHotel.verReserva')"
                  :severity="balcao ? undefined : 'secondary'"
                  :outlined="!balcao"
                />
              </div>
            </li>
          </ul>
          <p v-else-if="falhou.reservas" class="posto__falhou">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            {{ t('painelDoHotel.naoCarregou') }}
          </p>
          <UiVazioIlustrado
            v-else-if="!reservasCortadas"
            class="posto__vazio"
            aninhado
            icone="ph ph-sign-in"
            :titulo="t('hotel.painel.semChegadas')"
            :texto="t('painelDoHotel.semChegadasTexto')"
          />

          <footer v-if="chegam.length > LIMITE_POR_COLUNA || reservasCortadas" class="posto__pe">
            <RouterLink class="ui-mais" to="/hotel/reservas">
              {{
                reservasCortadas
                  ? t('painelDoHotel.chegadasCortadas')
                  : t(
                      'painelDoHotel.maisChegadas',
                      { total: chegam.length - LIMITE_POR_COLUNA },
                      chegam.length - LIMITE_POR_COLUNA,
                    )
              }}
              <i class="ph ph-arrow-right" aria-hidden="true" />
            </RouterLink>
          </footer>
        </section>

        <section class="posto posto--casa ui-folha" aria-labelledby="posto-casa">
          <header class="posto__cabeca">
            <span class="ui-ladrilho" aria-hidden="true">
              <i class="ph ph-house-line" />
            </span>
            <h2 id="posto-casa">{{ t('hotel.hoje.painel.naCasa') }}</h2>
            <span v-if="!falhou.hospedes" class="posto__total ui-num">{{ rotuloNaCasa }}</span>
          </header>

          <ul v-if="naCasaVisiveis.length" class="ui-lista">
            <li v-for="item in naCasaVisiveis" :key="item.hospede.hospedagemId">
              <RouterLink
                class="posto__item posto__item--link"
                :to="rotaDaEstadia(item.hospede.hospedagemId)"
              >
                <span class="posto__quem">
                  <PetAvatar
                    :nome="item.hospede.pacienteNome"
                    :iniciais="iniciais(item.hospede.pacienteNome)"
                    :especie="especie(item.hospede.especie)"
                    :foto-url="item.hospede.fotoUrl"
                    tamanho="md"
                  />
                  <span class="ui-linha__texto">
                    <strong class="ui-linha__titulo">{{ item.hospede.pacienteNome }}</strong>
                    <span class="ui-linha__meta">{{ metaDoHospede(item.hospede) }}</span>
                  </span>
                  <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
                </span>

                <span v-if="selosNaCasa(item).length" class="posto__selos">
                  <span
                    v-for="selo in selosNaCasa(item)"
                    :key="selo.id"
                    class="ui-selo"
                    :class="`ui-selo--${selo.tom}`"
                  >
                    <i :class="selo.icone" aria-hidden="true" />
                    {{ selo.texto }}
                  </span>
                </span>
              </RouterLink>
            </li>
          </ul>
          <p v-else-if="falhou.hospedes" class="posto__falhou">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            {{ t('painelDoHotel.naoCarregou') }}
          </p>
          <UiVazioIlustrado
            v-else
            class="posto__vazio"
            aninhado
            icone="ph ph-house-line"
            :titulo="t('hotel.hospedes.vazioTitulo')"
            :texto="t('hotel.painel.naCasaVaziaTexto')"
          />

          <footer v-if="hospedes.length" class="posto__pe">
            <RouterLink class="ui-mais" to="/hotel/hospedes">
              {{ t('hotel.hoje.painel.todosOsHospedes', { total: rotuloNaCasa }, totalNaCasa) }}
              <i class="ph ph-arrow-right" aria-hidden="true" />
            </RouterLink>
          </footer>
        </section>

        <section class="posto posto--saem ui-folha" aria-labelledby="posto-saem">
          <header class="posto__cabeca">
            <span class="ui-ladrilho ui-ladrilho--neutro" aria-hidden="true">
              <i class="ph ph-sign-out" />
            </span>
            <h2 id="posto-saem">{{ t('hotel.hoje.painel.saem') }}</h2>
            <span v-if="saidas" class="posto__total ui-num">
              {{ saidasCortadas ? `${saem.length}+` : saem.length }}
            </span>
          </header>

          <ul v-if="saem.length" class="ui-lista">
            <li v-for="item in saemVisiveis" :key="item.saida.hospedagemId" class="posto__item">
              <div class="posto__quem">
                <PetAvatar
                  :nome="item.nome || t('painelDoHotel.hospede')"
                  :iniciais="iniciais(item.nome)"
                  :especie="especie(item.especie)"
                  :foto-url="item.fotoUrl"
                  tamanho="md"
                />
                <span class="ui-linha__texto">
                  <strong class="ui-linha__titulo">{{
                    item.nome || t('painelDoHotel.hospede')
                  }}</strong>
                  <span v-if="item.acomodacaoNome" class="ui-linha__meta">
                    {{ item.acomodacaoNome }}
                  </span>
                </span>
                <span
                  class="posto__tempo"
                  :class="{ 'posto__tempo--atrasado': relogio(item.saida.saidaPrevista).atrasado }"
                >
                  <strong class="ui-num">{{ rotulos.hora(item.saida.saidaPrevista) }}</strong>
                  <small>{{ relogio(item.saida.saidaPrevista).texto }}</small>
                </span>
              </div>

              <ul class="posto__selos" :aria-label="t('hotel.hoje.painel.faltaParaSair')">
                <li
                  v-for="selo in selosDaSaida(item)"
                  :key="selo.id"
                  class="ui-selo"
                  :class="`ui-selo--${selo.tom}`"
                >
                  <i :class="selo.icone" aria-hidden="true" />
                  {{ selo.texto }}
                </li>
              </ul>

              <div class="posto__acoes">
                <Button
                  :as="RouterLink"
                  :to="rotaDaEstadia(item.saida.hospedagemId)"
                  size="small"
                  :icon="balcao ? 'ph ph-sign-out' : 'ph ph-house-line'"
                  :label="balcao ? t('hotel.estadia.fazerCheckOut') : t('painelDoHotel.verEstadia')"
                  :severity="balcao && prontaParaSair(item.saida) ? undefined : 'secondary'"
                  :outlined="!(balcao && prontaParaSair(item.saida))"
                />
              </div>
            </li>
          </ul>
          <p v-else-if="!saidas" class="posto__falhou">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            {{ t('painelDoHotel.saidasNaoCarregaram') }}
          </p>
          <UiVazioIlustrado
            v-else
            class="posto__vazio"
            aninhado
            icone="ph ph-sign-out"
            :titulo="t('hotel.painel.semSaidas')"
            :texto="t('hotel.painel.semSaidasTexto')"
          />

          <footer v-if="saidasDeFora || saidasCortadas" class="posto__pe">
            <RouterLink class="ui-mais" to="/hotel/hospedes">
              {{
                saidasCortadas
                  ? t('painelDoHotel.saidasCortadas')
                  : t('painelDoHotel.maisSaidas', { total: saidasDeFora }, saidasDeFora)
              }}
              <i class="ph ph-arrow-right" aria-hidden="true" />
            </RouterLink>
          </footer>
        </section>
      </div>

      <UiSecao
        id="hoje-pauta"
        class="pauta-do-dia"
        :titulo="t('inicio.pauta.titulo')"
        :contagem="linhasDaPauta.length || null"
      >
        <UiPauta v-if="linhasDaPauta.length" :linhas="linhasDaPauta" />
        <p v-else class="ui-folha ui-vazio calma">
          <i class="ph ph-check-circle" aria-hidden="true" />
          <strong>{{ t('inicio.pauta.calma') }}</strong>
        </p>
      </UiSecao>

      <!--
        Como os bichos estão. Vem por último de propósito: chegada e saída têm hora marcada e por
        isso mandam na manhã, mas o animal estressado não tem hora; ele fica até alguém olhar.
      -->
      <BemEstarDoPainel
        class="bem-estar"
        :hospedes="hospedes"
        :prancheta="prancheta"
        :hoje="hoje"
        :prancheta-falhou="falhou.prancheta"
      />
    </div>

    <template #sempre>
      <PassagemDoHotelGaveta
        v-model:visible="passagemAberta"
        :turno="turno"
        :profissionais="profissionais"
        @entregue="entregue"
        @releu="carregar"
      />

      <HotelTour v-model:aberto="tourAberto" :passos="passosDoTour" />
    </template>
  </UiPagina>
</template>

<style scoped>
.hoje {
  display: grid;
  gap: 40px;
  grid-template-columns: minmax(0, 1fr);
}

.hoje__abertura {
  flex: 1;
  min-width: 0;
}

/* O aviso da releitura e o da passagem cortada: uma linha calma, com o que fazer à direita. */
.hoje__aviso {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  padding: 12px 18px;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.hoje__aviso > span {
  flex: 1;
}

.hoje__aviso > i {
  color: var(--atencao-tinta);
  font-size: 18px;
}

/*
 * As três colunas são o caminho do hóspede: da esquerda (chega) para a direita (sai). Um nó entre
 * elas diz que é um caminho, e não três listas soltas; o mesmo desenho do Hoje da Clínica.
 */
.caminho {
  display: grid;
  align-items: start;
  gap: 28px;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.posto {
  position: relative;
  display: flex;
  flex-direction: column;
}

.caminho > .posto:not(:last-child)::after {
  position: absolute;
  z-index: 1;
  top: 30px;
  right: -23px;
  width: 18px;
  height: 18px;
  border: 1px solid var(--linha);
  border-radius: 50%;
  background: var(--superficie);
  box-shadow: var(--sombra-xs);
  content: '';
}

.caminho > .posto:not(:last-child)::before {
  position: absolute;
  z-index: 2;
  top: 36px;
  right: -16px;
  width: 5px;
  height: 5px;
  border-top: 1.5px solid var(--tinta-3);
  border-right: 1.5px solid var(--tinta-3);
  content: '';
  transform: rotate(45deg);
}

.posto__cabeca {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 18px 24px 16px;
  border-radius: var(--raio-cartao) var(--raio-cartao) 0 0;
}

/* O cabeçalho de cada coluna desce do tom do estado para o papel: entrar, estar, sair. */
.posto--chegam .posto__cabeca {
  background: linear-gradient(
    180deg,
    color-mix(in oklab, var(--ok-fundo) 70%, var(--superficie)),
    var(--superficie)
  );
}

.posto--casa .posto__cabeca {
  background: linear-gradient(
    180deg,
    color-mix(in oklab, var(--pj-lugar-fundo) 75%, var(--superficie)),
    var(--superficie)
  );
}

.posto--saem .posto__cabeca {
  background: linear-gradient(
    180deg,
    color-mix(in oklab, var(--superficie-3) 70%, var(--superficie)),
    var(--superficie)
  );
}

.posto__cabeca h2 {
  flex: 1;
  margin: 0;
  font-size: 15.5px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.posto__total {
  color: var(--tinta);
  font-size: 22px;
  font-weight: 650;
  letter-spacing: -0.02em;
}

.posto > .ui-lista {
  border-top: 1px solid var(--linha-suave);
}

.posto__item {
  display: grid;
  gap: 12px;
  padding: 16px 24px 18px;
}

.posto__item--link {
  gap: 10px;
  padding-block: 14px 16px;
  color: var(--tinta);
  text-decoration: none;
  transition: background-color var(--pj-tempo-curto) var(--pj-curva-chega);
}

.posto__item--link:hover {
  background: var(--superficie-2);
}

.posto__item--link:hover .ui-linha__seta {
  color: var(--tinta);
  transform: translateX(2px);
}

.posto__item--link:focus-visible {
  outline: 2px solid var(--pj-lugar);
  outline-offset: -2px;
}

.posto .ui-lista > li:last-child > .posto__item--link {
  border-radius: 0 0 calc(var(--raio-cartao) - 1px) calc(var(--raio-cartao) - 1px);
}

.posto__quem {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

/*
 * O número grande é a hora marcada, como o tempo de espera no Hoje da Clínica; embaixo, quanto
 * falta ou quanto atrasou. Atraso pinta o número e a legenda de âmbar, e a legenda diz em palavra.
 */
.posto__tempo {
  display: grid;
  flex: none;
  justify-items: end;
  line-height: 1.05;
}

.posto__tempo strong {
  color: var(--tinta);
  font-size: 24px;
  font-weight: 650;
  letter-spacing: -0.02em;
}

.posto--chegam .posto__tempo strong {
  color: var(--ok-tinta);
}

.posto__tempo small {
  margin-top: 2px;
  color: var(--tinta-3);
  font-size: 11.5px;
  white-space: nowrap;
}

.posto .posto__tempo--atrasado strong,
.posto .posto__tempo--atrasado small {
  color: var(--atencao-tinta);
}

.posto__tempo--atrasado small {
  font-weight: 600;
}

.posto__selos {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0 0 0 51px;
  list-style: none;
}

.posto__selos .ui-selo {
  flex: 0 1 auto;
  max-width: 100%;
  height: auto;
  min-height: 24px;
  padding-block: 4px;
  white-space: normal;
}

.posto__acoes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  padding-inline-start: 51px;
}

.posto__acoes :deep(a.p-button) {
  text-decoration: none;
}

/* O vazio do posto ocupa a altura que sobra, sob o fio do cabeçalho, como a lista ocuparia. */
.posto__vazio {
  flex: 1;
  align-content: center;
  border-top: 1px solid var(--linha-suave);
}

/* O pedaço que não carregou: diz em palavra, sob o fio, sem tomar a coluna. */
.posto__falhou {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 18px 24px 20px;
  border-top: 1px solid var(--linha-suave);
  color: var(--tinta-2);
  font-size: 13.5px;
}

.posto__falhou i {
  color: var(--atencao-tinta);
  font-size: 18px;
}

.posto__pe {
  margin-top: auto;
  padding: 14px 24px 18px;
  border-top: 1px solid var(--linha-suave);
}

.calma {
  grid-auto-flow: column;
  justify-content: start;
  align-items: center;
  gap: 10px;
}

.calma i {
  color: var(--ok-tinta);
  font-size: 20px;
}

@media (max-width: 1240px) {
  .caminho {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .posto--casa {
    grid-row: span 2;
  }

  .caminho > .posto:nth-child(2)::before,
  .caminho > .posto:nth-child(2)::after {
    display: none;
  }
}

@media (max-width: 760px) {
  .caminho {
    grid-template-columns: minmax(0, 1fr);
  }

  .posto--casa {
    grid-row: auto;
  }

  .caminho > .posto::before,
  .caminho > .posto::after {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .posto__item--link {
    transition: none;
  }
}
</style>
