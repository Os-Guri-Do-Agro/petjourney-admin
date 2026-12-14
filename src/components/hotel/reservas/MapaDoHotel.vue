<script setup lang="ts">
/**
 * O mapa do hotel pela API (E7-02a, guia e7 15): cada acomodação no período, por corredor, com a
 * situação (livre, ocupada, reservada, em higienização, fora de operação) e quem está nela (até 3
 * conflitos; o hóspede que passou da saída prevista vem marcado). Abre em hoje e amanhã.
 *
 * "Tem vaga para um labrador?" é o filtro de porte e espécie (os dois juntos), sem animal
 * cadastrado: as que não servem dizem por quê.
 *
 * Quem opera o caixa vê a conta de cada reserva (PJ-BJO56S): a situação e o saldo, como na agenda
 * do dia, lidos numa chamada de lote para a tela inteira; a pendente não tem conta ("–").
 *
 * Sem porte e espécie (pedido do Luís, 14/12/2026: "uma opção de limpar filtro que mostra todas as
 * acomodações"), o mapa é a casa inteira: as livres no alto e a planta na ordem da casa, sem o "não
 * serve". A API só responde o mapa com um animal (guia do hotel, `GET /mapa`: "`pacienteId` OU
 * `porte` + `especie`, os dois ou nenhum: 400"), então a tela pede com um e tira os limites dele
 * (`ANIMAL_DA_CASA_INTEIRA`, lacuna D1). "Limpar filtro" volta a esse mapa; só o porte ou só a
 * espécie também, com o aviso do que falta.
 *
 * Teste do Luís, 10/12/2026 (0.0, "o mapa está feio"): o filtro mora à vista no alto (o período, o
 * porte e a espécie, lembrados no endereço e neste navegador); a planta vem por corredor, em
 * ladrilhos (`VagaNoMapa`, no desenho do mapa da internação) com o estado em pastel e o ícone. A
 * livre que serve tem "Reservar aqui", que abre a Nova reserva com ela e o período. O nome do
 * animal só aparece para quem lê o cadastro do paciente (o cuidador vê o estado e a data).
 *
 * Pedido do Luís, 14/12/2026 ("a acomodação disponível deveria aparecer com mais importância; tem
 * uma ala disponível, mas ela está no fim da fila"): a resposta vem primeiro, numa caixa só dela,
 * com as livres para o animal e o "Reservar" de cada uma (ou, sem nenhuma, o porquê e "Mudar o
 * período"). A planta vem depois, na ordem da procura (`mapa-do-hotel.ts`): os corredores com
 * livre na frente, os cheios atrás, e os que não servem para o animal recolhidos no fim. A borda
 * de cada ladrilho tem a cor do estado, com a legenda no alto da planta.
 */
import Button from 'primevue/button'
import Popover from 'primevue/popover'
import Select from 'primevue/select'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useContasDaLista } from '@/components/financeiro/useContasDaLista'
import { ICONE_DA_CASA } from '@/components/hotel/casa/useRotulosDaCasa'
import UiAtualizando from '@/components/ui/UiAtualizando.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  ESPECIES,
  lerCasa,
  PORTES,
  type CasaDoHotel,
  type EspecieDaCasa,
  type PorteDaCasa,
} from '@/service/parceiro/hotel-casa-service'
import {
  lerGrade,
  lerMapa,
  type MapaDoHotel,
  type Reserva,
  type VagaDoMapa,
} from '@/service/parceiro/hotel-reservas-service'

import CorredorDoMapa from './CorredorDoMapa.vue'
import './estados-do-mapa.css'
import { diasEntre, isoDoDia, somarDias } from './lista-de-reservas'
import {
  ANIMAL_DA_CASA_INTEIRA,
  livreParaOAnimal,
  ordemDaProcura,
  porCorredor,
  semOsLimitesDoAnimal,
  tipoQueAcrescenta,
} from './mapa-do-hotel'
import NovaReservaGaveta, { type VagaEscolhidaNoMapa } from './NovaReservaGaveta.vue'
import PeriodoDaGaveta from './PeriodoDaGaveta.vue'
import { datasDoPeriodo } from './periodo-da-reserva'
import { useRotulosDasReservas } from './useRotulosDasReservas'

const { t } = useI18n()
const rotulos = useRotulosDasReservas()
const route = useRoute()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()

/** "Montar a casa" no vazio: quem edita a casa (a mesma conta de `CasaDoHotel`). */
const editaCasa = computed(
  () =>
    Boolean(store.modulo('HOTEL')?.podeEscrever) && store.temPermissao('estabelecimento.editar'),
)
const podeReservar = computed(
  () => Boolean(store.modulo('HOTEL')?.podeEscrever) && store.temPermissao('hotel.reserva'),
)
/** O nome do animal no ladrilho: só para quem lê o cadastro do paciente. */
const veNomes = computed(() => store.temPermissao('paciente.ler'))

/* ------------------------------------------------------------------------------ o filtro */

/** O porte e a espécie da última procura, neste navegador: a volta ao mapa já abre nele. */
const LEMBRAR = 'petjourney-mapa-do-hotel'

function lembrado(): { porte: PorteDaCasa | null; especie: EspecieDaCasa | null } {
  try {
    const salvo = JSON.parse(localStorage.getItem(LEMBRAR) ?? '{}') as Record<string, unknown>
    return {
      porte: PORTES.includes(salvo.porte as PorteDaCasa) ? (salvo.porte as PorteDaCasa) : null,
      especie: ESPECIES.includes(salvo.especie as EspecieDaCasa)
        ? (salvo.especie as EspecieDaCasa)
        : null,
    }
  } catch {
    return { porte: null, especie: null }
  }
}

const DIA = /^\d{4}-\d{2}-\d{2}$/
const doEndereco = (chave: string) => {
  const valor = route.query[chave]
  return typeof valor === 'string' ? valor : null
}
const deData = (dia: string) => {
  const [a, m, d] = dia.split('-').map(Number)
  return new Date(a!, m! - 1, d!)
}

const hoje = isoDoDia(new Date())
const inicial = (() => {
  const de = doEndereco('de')
  const ate = doEndereco('ate')
  const guardado = lembrado()
  const porte = doEndereco('porte')
  const especie = doEndereco('especie')
  return {
    de: de && DIA.test(de) ? de : hoje,
    ate:
      de && ate && DIA.test(ate) && ate >= de ? ate : de && DIA.test(de) ? de : somarDias(hoje, 1),
    porte: PORTES.includes(porte as PorteDaCasa) ? (porte as PorteDaCasa) : guardado.porte,
    especie: ESPECIES.includes(especie as EspecieDaCasa)
      ? (especie as EspecieDaCasa)
      : guardado.especie,
  }
})()

const de = ref(inicial.de)
const ate = ref(inicial.ate)
const porte = ref<PorteDaCasa | null>(inicial.porte)
const especie = ref<EspecieDaCasa | null>(inicial.especie)

/** O animal do filtro, com os dois escolhidos; só um deles ainda é a casa inteira. */
function animalDoFiltro() {
  return porte.value && especie.value ? { porte: porte.value, especie: especie.value } : null
}

/** Só o porte ou só a espécie: o mapa segue o da casa inteira, e a tela diz o que falta. */
const faltaNoFiltro = computed(() => {
  if (porte.value && !especie.value) return t('reservasDoHotel.mapa.faltaEspecie')
  if (!porte.value && especie.value) return t('reservasDoHotel.mapa.faltaPorte')
  return ''
})

const opcoesDePorte = computed(() =>
  PORTES.map((valor) => ({ valor, rotulo: rotulos.porte(valor) })),
)
const opcoesDeEspecie = computed(() =>
  ESPECIES.map((valor) => ({ valor, rotulo: rotulos.especie(valor) })),
)

/** "de 9 de dez. a 10 de dez." ou "em 14 de jan.": o período do filtro, por extenso. */
const periodoPorExtenso = computed(() =>
  de.value === ate.value
    ? t('reservasDoHotel.mapa.periodoUmDia', { dia: rotulos.dia(de.value) })
    : t('reservasDoHotel.mapa.periodoDias', {
        de: rotulos.dia(de.value),
        ate: rotulos.dia(ate.value),
      }),
)

/**
 * Grava o filtro no endereço (voltar da reserva reabre o mesmo mapa) e o animal no navegador. O
 * porte e a espécie limpos saem do endereço (o roteador descarta o `undefined`).
 */
function guardar() {
  void router.replace({
    query: {
      ...route.query,
      de: de.value,
      ate: ate.value,
      porte: porte.value ?? undefined,
      especie: especie.value ?? undefined,
    },
  })
  try {
    localStorage.setItem(LEMBRAR, JSON.stringify({ porte: porte.value, especie: especie.value }))
  } catch {
    /* Sem armazenamento (aba anônima cheia): o filtro só não é lembrado. */
  }
}

/** Os corredores que não servem para o animal, recolhidos no fim da planta, abertos? */
const verOsOutros = ref(false)
/** Todas as livres na resposta do alto, ou só as primeiras? */
const todasAsLivres = ref(false)

function aoMudarOAnimal() {
  /* Outro animal, outros corredores que não servem: o grupo recolhido volta a fechar. */
  verOsOutros.value = false
  todasAsLivres.value = false
  guardar()
  /* Da casa inteira para só o porte (ou de volta), o mapa na tela já é o certo. */
  const animal = animalDoFiltro()
  const naTela = animalDoMapa.value
  const mesmo =
    animal && naTela
      ? animal.porte === naTela.porte && animal.especie === naTela.especie
      : !animal && !naTela
  if (mesmo && mapa.value && !carregando.value && !erro.value) return
  void carregar()
}

/** "Limpar filtro": sem porte nem espécie, o mapa volta a ser a casa inteira. */
function limparFiltro() {
  porte.value = null
  especie.value = null
  aoMudarOAnimal()
}

/* O período num balão com o calendário: um toque é um dia, dois são o intervalo. */
const balao = ref<InstanceType<typeof Popover> | null>(null)
const periodoNoBalao = ref<Date[] | null>(null)
const tentouOPeriodo = ref(false)

function abrirPeriodo(evento: Event) {
  periodoNoBalao.value =
    de.value === ate.value ? [deData(de.value)] : [deData(de.value), deData(ate.value)]
  tentouOPeriodo.value = false
  balao.value?.toggle(evento)
}

function aplicarPeriodo() {
  tentouOPeriodo.value = true
  const datas = datasDoPeriodo(periodoNoBalao.value, 'MESMO_DIA')
  if (!datas) return
  de.value = datas.entrada
  ate.value = datas.saida
  balao.value?.hide()
  guardar()
  void carregar()
}

/* Escolher o porte pelo guia da casa sem acomodação: abre a lista do campo do alto. */
const campoDoPorte = ref<InstanceType<typeof Select> | null>(null)
function escolherOPorte() {
  const campo = campoDoPorte.value as unknown as { show?: () => void } | null
  if (campo?.show) campo.show()
  else document.getElementById('mh-porte')?.focus()
}

/* ------------------------------------------------------------------------------- a leitura */

const mapa = ref<MapaDoHotel | null>(null)
/**
 * O animal do mapa que está na tela (o filtro pode já ter mudado enquanto o novo carrega); `null`
 * é a casa inteira.
 */
const animalDoMapa = ref<{ porte: PorteDaCasa; especie: EspecieDaCasa } | null>(null)
const casa = ref<CasaDoHotel | null>(null)
const nomes = ref<Map<string, string> | null>(null)
/* A tela abre lendo: o esqueleto aparece desde o primeiro quadro. */
const carregando = ref(true)
const erro = ref('')
let rodada = 0

async function carregar() {
  const minha = ++rodada
  erro.value = ''
  carregando.value = true
  const pedido = { de: de.value, ate: ate.value, animal: animalDoFiltro() }
  void lerNomes(minha, pedido.de, pedido.ate)
  try {
    const lido = await lerMapa(
      {
        entradaData: pedido.de,
        saidaData: pedido.ate,
        ...(pedido.animal ?? ANIMAL_DA_CASA_INTEIRA),
      },
      parceiroQuery(),
    )
    if (minha === rodada) {
      mapa.value = lido
      animalDoMapa.value = pedido.animal
    }
  } catch (err) {
    if (minha === rodada)
      erro.value = lerErroDoCadastro(err, t('reservasDoHotel.mapa.erro')).mensagem
  } finally {
    if (minha === rodada) carregando.value = false
  }
}

/**
 * Os nomes de quem está em cada reserva do período, pela grade (o mapa não traz nomes). Só para
 * quem lê o cadastro do paciente; a grade vai até 45 dias, então um período maior fica sem os
 * nomes do fim (o ladrilho mostra o estado no lugar).
 */
async function lerNomes(minha: number, inicio: string, fim: string) {
  if (!veNomes.value) {
    nomes.value = null
    return
  }
  const ultimo = diasEntre(inicio, fim) > 44 ? somarDias(inicio, 44) : fim
  try {
    const grade = await lerGrade(inicio, ultimo, false, parceiroQuery())
    if (minha !== rodada) return
    const doAnimal = new Map(grade.animais.map((a) => [a.pacienteId, a.nome]))
    const porReserva = new Map<string, string>()
    for (const barra of grade.barras)
      porReserva.set(
        barra.reservaId,
        barra.animais
          .map((a) => doAnimal.get(a.pacienteId) ?? '')
          .filter(Boolean)
          .join(' e '),
      )
    nomes.value = porReserva
  } catch {
    /* Sem os nomes, o ladrilho diz o estado da reserva no lugar. */
    if (minha === rodada) nomes.value = null
  }
}

/*
 * A casa dá o nome dos corredores, o tipo e o limite de cada acomodação e a gaveta do "Reservar
 * aqui": a planta só aparece com ela lida (sem pular de "Acomodações" para os nomes). Falhando, a
 * planta vem assim mesmo, com o aviso e o "Tentar de novo".
 */
const casaLida = ref(false)
const erroDaCasa = ref('')

async function lerACasa() {
  erroDaCasa.value = ''
  try {
    casa.value = await lerCasa(parceiroQuery())
  } catch (err) {
    const contexto = t('reservasDoHotel.nova.erroCasa')
    const mensagem = lerErroDoCadastro(err, contexto).mensagem
    erroDaCasa.value = mensagem === contexto ? contexto : `${contexto}: ${mensagem}`
  } finally {
    casaLida.value = true
  }
}

onMounted(() => {
  void carregar()
  void lerACasa()
})

/* ------------------------------------------------------------------------------- a planta */

const acomodacoes = computed(() => new Map((casa.value?.acomodacoes ?? []).map((a) => [a.id, a])))

/** O mapa na tela é de um animal; sem ele, é a casa inteira. */
const comAnimal = computed(() => Boolean(animalDoMapa.value))

/** As vagas na tela: da casa inteira, sem os limites do animal que a tela mandou à API. */
const vagasDoMapa = computed(() => {
  const vagas = mapa.value?.vagas ?? []
  return comAnimal.value ? vagas : vagas.map(semOsLimitesDoAnimal)
})

/** Os corredores com o nome e o ícone da casa, na ordem da casa. */
const corredores = computed(() =>
  porCorredor(vagasDoMapa.value, casa.value?.blocos ?? []).map((c) => ({
    ...c,
    nome: c.bloco?.nome || t('reservasDoHotel.mapa.semBloco'),
    icone: c.bloco ? ICONE_DA_CASA[c.bloco.icone] : 'ph ph-door',
  })),
)

/*
 * A ordem da procura: os corredores com livre para o animal na frente, depois os que servem mas
 * estão cheios; os que não servem para ele ficam recolhidos no fim, com "Mostrar". Quando nenhum
 * serve, não há o que recolher: a planta mostra todos, na ordem da casa. A casa inteira (sem
 * animal) é a planta na ordem da casa, sem nada recolhido: quem procura a livre tem a caixa do alto.
 */
const procura = computed(() => ordemDaProcura(corredores.value))
const naFrente = computed(() =>
  comAnimal.value && procura.value.naFrente.length ? procura.value.naFrente : corredores.value,
)
const recolhidos = computed(() =>
  comAnimal.value && procura.value.naFrente.length ? procura.value.semLugar : [],
)

/** "Canil, Gatil e Ala VIP · 19 acomodações": o que o grupo recolhido guarda. */
const oQueEstaRecolhido = computed(() => {
  const nomes = new Intl.ListFormat(rotulos.intl(), { style: 'long', type: 'conjunction' }).format(
    recolhidos.value.map((c) => c.nome),
  )
  const n = recolhidos.value.reduce((soma, c) => soma + c.vagas.length, 0)
  return `${nomes} · ${t('reservasDoHotel.mapa.acomodacoes', { n }, n)}`
})

/** A casa sem acomodação mostra o guia de como o mapa se forma, com ou sem o animal escolhido. */
const semAcomodacao = computed(() =>
  mapa.value ? !mapa.value.vagas.length : casa.value?.acomodacoes.length === 0,
)

/* ------------------------------------------------------------------------------ a resposta */

/**
 * As livres para o animal (ou da casa inteira), na ordem da planta: a resposta do alto, cada uma
 * com o "Reservar". Sem nenhum corredor que sirva, nenhuma é livre para o animal.
 */
const livres = computed(() =>
  naFrente.value.flatMap((c) =>
    c.vagas.filter(livreParaOAnimal).map((vaga) => ({ vaga, corredor: c })),
  ),
)

/** Uma casa grande vazia não empurra a planta para longe: as primeiras, e "Mostrar mais". */
const PRIMEIRAS_LIVRES = 6
const livresNaTela = computed(() =>
  todasAsLivres.value ? livres.value : livres.value.slice(0, PRIMEIRAS_LIVRES),
)

/** Quantas servem para o animal, livres ou não: diz se falta vaga no período ou na casa. */
const servemNaCasa = computed(() => corredores.value.reduce((soma, c) => soma + c.servem, 0))

const doAnimal = computed(() => ({
  porte: animalDoMapa.value ? rotulos.porte(animalDoMapa.value.porte) : '',
  especie: animalDoMapa.value ? rotulos.especie(animalDoMapa.value.especie) : '',
}))

/**
 * "1 acomodação livre para Mini, Roedor" ou "Nenhuma acomodação livre para Médio, Cachorro"; na
 * casa inteira, "12 acomodações livres".
 */
const tituloDaResposta = computed(() => {
  const n = livres.value.length
  if (!comAnimal.value)
    return n
      ? t('reservasDoHotel.mapa.livresTituloCasa', { n }, n)
      : t('reservasDoHotel.mapa.nenhumaLivreCasa')
  return n
    ? t('reservasDoHotel.mapa.livresTitulo', { n, ...doAnimal.value }, n)
    : t('reservasDoHotel.mapa.nenhumaLivre', doAnimal.value)
})

/** Sem livre: o período está cheio, ou nada na casa aceita este animal. */
const semLivreTexto = computed(() => {
  const n = servemNaCasa.value
  if (!comAnimal.value) return t('reservasDoHotel.mapa.cheiasTextoCasa', { n }, n)
  return n
    ? t('reservasDoHotel.mapa.cheiasTexto', { n }, n)
    : t('reservasDoHotel.mapa.nenhumaServe', doAnimal.value)
})

/** "Roedores · Suíte · Cabe 1 animal": onde fica a livre e o que ela é. */
function sobreALivre(v: VagaDoMapa, corredor: string) {
  const a = acomodacoes.value.get(v.acomodacaoId)
  return [
    corredor,
    tipoQueAcrescenta(v.nome, a?.tipoNome, rotulos.intl()),
    a ? t('reservasDoHotel.mapa.limite.capacidade', { n: a.capacidade }, a.capacidade) : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

/** "20 acomodações em 4 corredores". */
const resumoDaPlanta = computed(() => {
  const n = mapa.value?.vagas.length ?? 0
  const c = corredores.value.length
  return t('reservasDoHotel.mapa.plantaResumo', {
    acomodacoes: t('reservasDoHotel.mapa.acomodacoes', { n }, n),
    corredores: t('reservasDoHotel.mapa.corredores', { n: c }, c),
  })
})

/** O que o leitor de tela ouve quando o mapa chega: a resposta, como o título da caixa do alto. */
const anuncio = computed(() => (mapa.value && !carregando.value ? tituloDaResposta.value : ''))

/*
 * O vazio que ensina (o desenho de Acessos, 17/11/2026): a casa sem acomodação não tem mapa.
 * Como o mapa se forma, em três etapas, com o botão de cada uma (17/11/2026): "Montar a casa" para
 * quem edita; a situação de cada acomodação o mapa mostra sozinho, sem botão; procurar vaga fica
 * apagado até haver acomodação.
 */
const passosDoMapa = computed<PassoDoGuia[]>(() => {
  const passo = (id: string, icone: string, acao?: PassoDoGuia['acao']): PassoDoGuia => ({
    id,
    icone,
    titulo: t(`reservasDoHotel.mapa.guia.${id}.titulo`),
    texto: t(`reservasDoHotel.mapa.guia.${id}.texto`),
    acao,
  })

  return [
    passo(
      'casa',
      'ph ph-building',
      editaCasa.value
        ? {
            rotulo: t('reservasDoHotel.mapa.montarCasa'),
            icone: 'ph ph-building',
            to: '/hotel/acomodacoes',
          }
        : undefined,
    ),
    passo('situacao', 'ph ph-squares-four'),
    passo('vaga', 'ph ph-funnel', {
      rotulo: t('reservasDoHotel.mapa.procurar'),
      icone: 'ph ph-funnel',
      aoClicar: escolherOPorte,
      bloqueada: true,
    }),
  ]
})

/* ---------------------------------------------------------------------------- a conta */

const veOCaixa = computed(() => store.temPermissao('caixa.operar'))

/* Uma chamada de lote para as reservas da tela (até 50 por vez), relida no máximo a cada 60 s. */
const { contas, algumaTemConta } = useContasDaLista(
  () => (mapa.value?.vagas ?? []).flatMap((v) => v.conflitos.map((c) => c.reservaId)),
  () => veOCaixa.value,
  'reservas',
)

/** Sem conta nenhuma no mapa, a conta não aparece (o hotel não usa o financeiro). */
const contasNoMapa = computed(() => (veOCaixa.value && algumaTemConta.value ? contas.value : null))

/* --------------------------------------------------------------------- reservar daqui */

const novaAberta = ref(false)
const vagaEscolhida = ref<VagaEscolhidaNoMapa | null>(null)

function reservar(v: VagaDoMapa) {
  if (!casa.value || !mapa.value) return
  vagaEscolhida.value = {
    acomodacaoId: v.acomodacaoId,
    acomodacaoNome: v.nome,
    blocoId: v.blocoId,
    entrada: mapa.value.entrada.slice(0, 10),
    saida: mapa.value.saida.slice(0, 10),
  }
  novaAberta.value = true
}

function criada(r: Reserva) {
  void router.push(`/hotel/reserva/${r.id}`)
}

/** A legenda: a borda de cada estado (`estados-do-mapa.css`) com o nome dele. */
const LEGENDA = ['serve', 'reservada', 'ocupada', 'higienizacao', 'fora', 'naoServe'] as const
/** Na casa inteira nada deixa de servir: a legenda não tem o "Não serve". */
const legenda = computed(() =>
  comAnimal.value ? LEGENDA : LEGENDA.filter((chave) => chave !== 'naoServe'),
)
</script>

<template>
  <UiPagina
    :titulo="t('reservasDoHotel.mapa.titulo')"
    :resumo="t('reservasDoHotel.mapa.descricao')"
    icone="ph ph-squares-four"
  >
    <div class="mh">
      <!-- O filtro à vista, fora da caixa: o período, o porte e a espécie, e o que eles dão. -->
      <div class="mh__filtro" role="group" :aria-label="t('reservasDoHotel.mapa.procurar')">
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-calendar-blank"
          :label="periodoPorExtenso"
          :aria-label="t('reservasDoHotel.mapa.mudarPeriodo', { periodo: periodoPorExtenso })"
          aria-haspopup="dialog"
          class="mh__periodo"
          @click="abrirPeriodo"
        />
        <Select
          ref="campoDoPorte"
          v-model="porte"
          input-id="mh-porte"
          :options="opcoesDePorte"
          option-label="rotulo"
          option-value="valor"
          :placeholder="t('reservasDoHotel.mapa.porte')"
          :aria-label="t('reservasDoHotel.mapa.porte')"
          class="mh__campo"
          @change="aoMudarOAnimal"
        />
        <Select
          v-model="especie"
          input-id="mh-especie"
          :options="opcoesDeEspecie"
          option-label="rotulo"
          option-value="valor"
          :placeholder="t('reservasDoHotel.mapa.especie')"
          :aria-label="t('reservasDoHotel.mapa.especie')"
          class="mh__campo"
          @change="aoMudarOAnimal"
        />
        <Button
          v-if="porte || especie"
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-funnel-x"
          :label="t('reservasDoHotel.mapa.limparFiltro')"
          @click="limparFiltro"
        />
        <p v-if="faltaNoFiltro" class="mh__falta">
          <i class="ph ph-info" aria-hidden="true" />
          {{ faltaNoFiltro }}
        </p>
        <p class="sr-only" aria-live="polite">{{ anuncio }}</p>
      </div>

      <Popover ref="balao" class="mh__balao">
        <div class="mh__balao-corpo" role="dialog" aria-labelledby="mh-periodo">
          <p id="mh-periodo" class="eg__rotulo">{{ t('reservasDoHotel.nova.quando') }}</p>
          <PeriodoDaGaveta
            v-model="periodoNoBalao"
            um-toque="MESMO_DIA"
            rotulo-id="mh-periodo"
            :invalido="tentouOPeriodo && !periodoNoBalao?.[0]"
          />
          <div class="mh__balao-pe">
            <Button
              type="button"
              severity="secondary"
              outlined
              :label="t('cadastro.cancelar')"
              @click="balao?.hide()"
            />
            <Button
              type="button"
              icon="ph ph-check"
              :label="t('reservasDoHotel.mapa.ver')"
              @click="aplicarPeriodo"
            />
          </div>
        </div>
      </Popover>

      <UiVazioIlustrado
        v-if="semAcomodacao"
        icone="ph ph-squares-four"
        :titulo="t('reservasDoHotel.mapa.vazio')"
        :texto="t('reservasDoHotel.mapa.vazioTexto')"
        :guia-titulo="t('reservasDoHotel.mapa.guia.titulo')"
        :passos="passosDoMapa"
      />

      <!--
        A primeira leitura (o mapa e a casa): o esqueleto no desenho do mapa, com os mesmos
        respiros: a resposta com as livres, e a planta com a legenda, um corredor e os ladrilhos.
      -->
      <div
        v-else-if="(!mapa && carregando) || (mapa && !casaLida)"
        class="mh__resultado"
        aria-busy="true"
        :aria-label="t('reservasDoHotel.mapa.carregando')"
      >
        <section class="ui-folha ui-cartao mh__caixa" aria-hidden="true">
          <header class="ui-cartao__cabeca">
            <Skeleton width="36px" height="36px" border-radius="11px" />
            <span class="mh__esqueleto-titulos">
              <Skeleton width="16rem" height="1rem" />
              <Skeleton width="12rem" height="0.8rem" />
            </span>
          </header>
          <div class="mh__livres">
            <div v-for="n in 2" :key="n" class="mh__livre mh__livre--esqueleto">
              <Skeleton width="30px" height="30px" border-radius="9px" />
              <span class="mh__esqueleto-titulos mh__livre-textos">
                <Skeleton width="5rem" height="0.95rem" />
                <Skeleton width="11rem" height="0.75rem" />
              </span>
              <Skeleton width="6.5rem" height="2.25rem" border-radius="10px" />
            </div>
          </div>
        </section>
        <section class="ui-folha ui-cartao mh__caixa" aria-hidden="true">
          <header class="ui-cartao__cabeca mh__planta-cabeca">
            <Skeleton width="36px" height="36px" border-radius="11px" />
            <span class="mh__esqueleto-titulos">
              <Skeleton width="9rem" height="1rem" />
              <Skeleton width="11rem" height="0.8rem" />
            </span>
            <span class="mh__legenda">
              <Skeleton v-for="n in 5" :key="n" width="5.5rem" height="0.8rem" />
            </span>
          </header>
          <div class="mh__corredor-esqueleto">
            <span class="mh__corredor-esqueleto-cabeca">
              <Skeleton width="30px" height="30px" border-radius="9px" />
              <Skeleton width="5rem" height="0.95rem" />
              <Skeleton width="8rem" height="0.8rem" />
            </span>
            <div class="mh__vagas-esqueleto">
              <div v-for="n in 8" :key="n" class="mh__vaga-esqueleto">
                <span class="mh__vaga-esqueleto-topo">
                  <Skeleton width="4.5rem" height="0.95rem" />
                  <Skeleton width="5.5rem" height="1.4rem" border-radius="999px" />
                </span>
                <Skeleton width="75%" height="0.75rem" />
                <span class="mh__vaga-esqueleto-aviso" />
              </div>
            </div>
          </div>
        </section>
      </div>

      <section v-else-if="!mapa && erro" class="ui-folha ui-vazio mh__falha" role="alert">
        <strong>{{ t('reservasDoHotel.mapa.erro') }}</strong>
        <span>{{ erro }}</span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-arrow-clockwise"
          :label="t('common.tryAgain')"
          @click="carregar"
        />
      </section>

      <UiAtualizando v-else-if="mapa" :ativo="carregando">
        <div class="mh__resultado">
          <p v-if="erro" class="mh__erro" role="alert">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ erro }}</span>
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-arrow-clockwise"
              :label="t('common.tryAgain')"
              @click="carregar"
            />
          </p>
          <p v-if="erroDaCasa" class="mh__erro" role="alert">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ erroDaCasa }}</span>
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-arrow-clockwise"
              :label="t('common.tryAgain')"
              @click="lerACasa"
            />
          </p>
          <!-- A resposta: onde o animal cabe no período, com o "Reservar" de cada livre. -->
          <section
            class="ui-folha ui-cartao mh__caixa"
            aria-labelledby="mh-resposta"
            data-mapa-resposta
          >
            <header class="ui-cartao__cabeca">
              <span
                class="ui-ladrilho"
                :class="{ 'ui-ladrilho--ok': livres.length }"
                aria-hidden="true"
              >
                <i :class="livres.length ? 'ph ph-check-circle' : 'ph ph-calendar-x'" />
              </span>
              <span class="ui-cartao__titulos">
                <h2 id="mh-resposta" class="ui-cartao__titulo">{{ tituloDaResposta }}</h2>
                <p class="ui-cartao__descricao">
                  {{ rotulos.periodo(mapa.entrada, mapa.saida) }} ·
                  {{ rotulos.diarias(mapa.diarias) }}
                </p>
              </span>
            </header>

            <template v-if="livres.length">
              <ul class="mh__livres">
                <li
                  v-for="l in livresNaTela"
                  :key="l.vaga.acomodacaoId"
                  class="mh__livre estado-do-mapa--serve"
                >
                  <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
                    <i :class="l.corredor.icone" />
                  </span>
                  <span class="mh__livre-textos">
                    <strong class="mh__livre-nome ui-num">{{ l.vaga.nome }}</strong>
                    <small class="mh__livre-sobre">{{
                      sobreALivre(l.vaga, l.corredor.nome)
                    }}</small>
                  </span>
                  <Button
                    v-if="podeReservar && casa"
                    type="button"
                    icon="ph ph-calendar-plus"
                    :label="t('reservasDoHotel.mapa.reservar')"
                    :aria-label="
                      t('reservasDoHotel.mapa.reservarAquiNome', { acomodacao: l.vaga.nome })
                    "
                    class="mh__livre-acao"
                    @click="reservar(l.vaga)"
                  />
                </li>
              </ul>
              <Button
                v-if="livres.length > PRIMEIRAS_LIVRES"
                type="button"
                size="small"
                severity="secondary"
                outlined
                :icon="todasAsLivres ? 'ph ph-caret-up' : 'ph ph-caret-down'"
                :label="
                  todasAsLivres
                    ? t('reservasDoHotel.mapa.mostrarMenos')
                    : t('reservasDoHotel.mapa.mostrarMais', { n: livres.length - PRIMEIRAS_LIVRES })
                "
                class="mh__mais"
                @click="todasAsLivres = !todasAsLivres"
              />
            </template>

            <div v-else class="mh__sem-livre">
              <p>{{ semLivreTexto }}</p>
              <Button
                v-if="servemNaCasa"
                type="button"
                severity="secondary"
                outlined
                icon="ph ph-calendar-blank"
                :label="t('reservasDoHotel.mapa.outroPeriodo')"
                aria-haspopup="dialog"
                @click="abrirPeriodo"
              />
            </div>
          </section>

          <!-- A planta: os corredores na ordem da procura, a borda de cada ladrilho no estado dele. -->
          <section class="ui-folha ui-cartao mh__caixa" aria-labelledby="mh-planta">
            <header class="ui-cartao__cabeca mh__planta-cabeca">
              <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-squares-four" /></span>
              <span class="ui-cartao__titulos">
                <h2 id="mh-planta" class="ui-cartao__titulo">
                  {{ t('reservasDoHotel.mapa.planta') }}
                </h2>
                <p class="ui-cartao__descricao ui-num">{{ resumoDaPlanta }}</p>
              </span>
              <ul class="mh__legenda" :aria-label="t('reservasDoHotel.mapa.legenda.titulo')">
                <li v-for="chave in legenda" :key="chave">
                  <span
                    class="mh__amostra"
                    :class="`estado-do-mapa--${chave}`"
                    aria-hidden="true"
                  />
                  {{ t(`reservasDoHotel.mapa.legenda.${chave}`) }}
                </li>
              </ul>
            </header>

            <p v-if="mapa.truncado" class="mh__nota">{{ t('reservasDoHotel.mapa.truncado') }}</p>

            <div class="mh__corredores">
              <CorredorDoMapa
                v-for="c in naFrente"
                :id="c.id"
                :key="c.id"
                :nome="c.nome"
                :icone="c.icone"
                :vagas="c.vagas"
                :livres="c.livres"
                :servem="c.servem"
                :sem-lugar="c.servem === 0"
                :acomodacoes="acomodacoes"
                :hoje="hoje"
                :nomes="nomes"
                :contas="contasNoMapa"
                :pode-reservar="podeReservar && Boolean(casa)"
                @reservar="reservar"
              />
            </div>

            <!-- Os corredores que não servem para o animal: recolhidos, com o que eles guardam. -->
            <template v-if="recolhidos.length">
              <div class="mh__outros">
                <span class="ui-ladrilho ui-ladrilho--p mh__outros-icone" aria-hidden="true">
                  <i class="ph ph-prohibit" />
                </span>
                <span class="mh__outros-textos">
                  <strong id="mh-outros-titulo">{{
                    t('reservasDoHotel.mapa.naoServemTitulo', doAnimal)
                  }}</strong>
                  <small class="ui-num">{{ oQueEstaRecolhido }}</small>
                </span>
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  :icon="verOsOutros ? 'ph ph-caret-up' : 'ph ph-caret-down'"
                  icon-pos="right"
                  :label="
                    verOsOutros
                      ? t('reservasDoHotel.mapa.esconder')
                      : t('reservasDoHotel.mapa.mostrar')
                  "
                  :aria-expanded="verOsOutros"
                  aria-controls="mh-outros"
                  aria-describedby="mh-outros-titulo"
                  @click="verOsOutros = !verOsOutros"
                />
              </div>
              <Transition name="mh-abre">
                <div v-show="verOsOutros" id="mh-outros" class="mh__corredores">
                  <CorredorDoMapa
                    v-for="c in recolhidos"
                    :id="c.id"
                    :key="c.id"
                    :nome="c.nome"
                    :icone="c.icone"
                    :vagas="c.vagas"
                    :livres="c.livres"
                    :servem="c.servem"
                    sem-lugar
                    :acomodacoes="acomodacoes"
                    :hoje="hoje"
                    :nomes="nomes"
                    :contas="contasNoMapa"
                    :pode-reservar="podeReservar && Boolean(casa)"
                    @reservar="reservar"
                  />
                </div>
              </Transition>
            </template>
          </section>
        </div>
      </UiAtualizando>
    </div>

    <NovaReservaGaveta
      v-if="casa && podeReservar"
      v-model:visible="novaAberta"
      :casa="casa"
      :inicio="null"
      :do-mapa="vagaEscolhida"
      @criada="criada"
    />
  </UiPagina>
</template>

<style scoped>
.mh {
  display: grid;
  gap: 16px;
}

/* O filtro: o período, o porte e a espécie numa linha, e o resumo do que eles dão. */
.mh__filtro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
}

.mh__campo {
  min-width: 9.5rem;
}

/* Só o porte ou só a espécie: o que falta para o mapa ser do animal. */
.mh__falta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
}

.mh__falta i {
  flex: none;
  font-size: 15px;
}

/* O que mostra o mapa (a resposta e a planta), uma caixa embaixo da outra. */
.mh__resultado {
  display: grid;
  min-width: 0;
  gap: 16px;
}

/*
 * Dentro de cada caixa, o mesmo respiro entre o fio do título e o conteúdo e entre as partes (a
 * Política da agenda é o modelo): o tema dá o fio, mas não o espaço depois dele.
 */
.mh__caixa {
  gap: 16px;
}

.mh__balao-corpo {
  display: grid;
  width: min(21rem, calc(100vw - 48px));
  gap: 12px;
}

.mh__balao-corpo .eg__rotulo {
  margin: 0;
}

.mh__balao-pe {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.mh__erro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  margin: 0;
  color: var(--tinta);
  font-size: 13.5px;
}

.mh__erro i {
  color: var(--risco-tinta);
  font-size: 16px;
}

.mh__falha {
  justify-items: start;
}

.mh__nota {
  margin: 0;
  color: var(--tinta-2);
  font-size: 14px;
}

/* ------------------------------------------------------------------------------ a resposta */

/* As livres: cartões baixos com a borda verde da livre, o "Reservar" à mão em cada um. */
.mh__livres {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 25rem), 1fr));
  list-style: none;
}

.mh__livre {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 12px;
  padding: 12px 12px 12px 14px;
  border: 2px solid var(--estado-borda);
  border-radius: var(--raio-cartao-pequeno, 14px);
  background: var(--estado-fundo);
}

.mh__livre-textos {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 2px;
}

.mh__livre-nome {
  overflow: hidden;
  color: var(--tinta);
  font-size: 15.5px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mh__livre-sobre {
  color: var(--tinta-2);
  font-size: 12.5px;
  line-height: 1.35;
}

.mh__livre-acao {
  flex: none;
}

.mh__mais {
  justify-self: start;
}

.mh__sem-livre {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
}

.mh__sem-livre p {
  max-width: 46rem;
  margin: 0;
  color: var(--tinta-2);
  font-size: 14px;
  line-height: 1.5;
}

/* ------------------------------------------------------------------------------- a planta */

.mh__planta-cabeca {
  flex-wrap: wrap;
  container-type: inline-size;
}

/* A legenda no alto da planta: a borda de cada estado, como no ladrilho, com o nome dele. */
.mh__legenda {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  margin: 0;
  margin-inline-start: auto;
  padding: 0;
  color: var(--tinta-2);
  font-size: 12.5px;
  list-style: none;
}

.mh__legenda li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

/* Sem lugar ao lado do título (tablet, menu aberto), a legenda desce e se alinha com ele. */
@container (max-width: 60rem) {
  .mh__legenda {
    flex-basis: 100%;
    margin-inline-start: 50px;
  }
}

.mh__amostra {
  width: 14px;
  height: 14px;
  flex: none;
  border: 2px var(--estado-traco, solid) var(--estado-borda, var(--linha));
  border-radius: 4px;
  background: var(--estado-fundo, var(--superficie));
}

/* Os corredores um embaixo do outro, com um fio entre eles: os ladrilhos caem na mesma grade. */
.mh__corredores {
  display: grid;
  min-width: 0;
  gap: 16px;
}

.mh__corredores > * + * {
  padding-top: 16px;
  border-top: 1px solid var(--app-regua, var(--linha));
}

/* O grupo recolhido: a linha que diz o que ele guarda, e o "Mostrar" (o respiro vem da caixa). */
.mh__outros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
  padding-top: 16px;
  border-top: 1px solid var(--app-regua, var(--linha));
}

.mh__outros-icone {
  background: var(--neutro-fundo);
  color: var(--neutro-tinta);
}

.mh__outros-textos {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 2px;
}

.mh__outros-textos strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 650;
}

.mh__outros-textos small {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.mh-abre-enter-active,
.mh-abre-leave-active {
  transition:
    opacity 160ms ease-out,
    transform 160ms ease-out;
}

.mh-abre-enter-from,
.mh-abre-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

/* ------------------------------------------------------------------------------ o esqueleto */

.mh__esqueleto-titulos {
  display: grid;
  gap: 8px;
}

/* A livre que ainda vem: o cartão baixo da resposta, sem a cor do estado. */
.mh__livre--esqueleto {
  border-color: var(--linha);
  background: var(--superficie);
}

/* Um corredor que ainda vem: o título dele e os ladrilhos, na grade do `CorredorDoMapa`. */
.mh__corredor-esqueleto {
  display: grid;
  gap: 12px;
}

.mh__corredor-esqueleto-cabeca {
  display: flex;
  align-items: center;
  gap: 10px;
}

.mh__vagas-esqueleto {
  display: grid;
  gap: 10px;
  grid-auto-rows: 1fr;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 212px), 1fr));
}

/* O ladrilho que ainda vem, na anatomia do `VagaNoMapa`: o nome e o selo, a linha, o aviso. */
.mh__vaga-esqueleto {
  display: flex;
  min-height: 140px;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px 13px;
  border: 1.5px solid var(--linha);
  border-radius: var(--raio-cartao-pequeno, 14px);
  background: var(--superficie);
}

.mh__vaga-esqueleto-topo {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.mh__vaga-esqueleto-aviso {
  min-height: 44px;
  flex: 1;
  border-radius: 10px;
  background: color-mix(in oklab, var(--linha) 45%, var(--superficie));
}

@media (prefers-reduced-motion: reduce) {
  .mh-abre-enter-active,
  .mh-abre-leave-active {
    transition: none;
  }
}
</style>
