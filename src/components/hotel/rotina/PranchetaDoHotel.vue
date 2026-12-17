<script setup lang="ts">
/**
 * A prancheta do hotel pela API (E7-05a, guia e7 42 e 45): a folha de papel do canil, em rondas.
 *
 * - **Para agora**: as rondas com alguma tarefa na janela ou atrasada (as de dias anteriores
 *   dizem o dia). **Mais tarde**: o resto do recorte. **Já resolvidas**, recolhidas.
 * - Ao lado, o **turno** (quem está com ele, as graves esperando a ligação, a passagem) e os
 *   **hóspedes**: um por animal na casa, os urgentes primeiro, com "Na internação" e o alerta da
 *   saída vencida ("A rotina deste animal parou...").
 * - O tablet se relê a cada minuto pedindo só as **próximas horas** (`de`, `ate`); o dia inteiro,
 *   quando a pessoa pede. As pendentes atrasadas de antes do recorte vêm sempre.
 * - Prancheta ocupada (503 `ROTINA_OCUPADA`): espera o tempo pedido e tenta de novo, sem mostrar
 *   erro na primeira vez.
 * - **Sem registro** (14/12/2026, a Rotina lotou depois de dias sem uso): a pendente que passou das
 *   12 horas sai de "Para agora" e fica, por dia e recolhida, só para consulta. O resumo, as rondas e
 *   o cartão de cada hóspede não contam mais com ela. É a regra que a API vai gravar como
 *   `NAO_REGISTRADA` (lacuna D2); até lá, a separação é daqui (`separarSemRegistro`).
 *
 * A situação de cada tarefa vem pronta do servidor: além das 12 horas, nenhuma regra de atraso mora
 * aqui. O veterinário lê; marcar é de quem cuida da rotina, com ficha de profissional.
 */
import { PhCat, PhDog, PhPawPrint } from '@phosphor-icons/vue'
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDasReservas } from '@/components/hotel/reservas/useRotulosDasReservas'
import UiAtualizando from '@/components/ui/UiAtualizando.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { invalidarPendenciasDoPortal, valorConferido } from '@/composables/usePendenciasDoPortal'
import {
  DIAS_PARA_FRENTE,
  DIAS_PARA_TRAS,
  lerPrancheta,
  type HospedeDaPrancheta,
  type Prancheta,
  type RecorteDaPrancheta,
  type RondaDaPrancheta as Ronda,
  type TarefaDaPrancheta,
} from '@/service/parceiro/hotel-rotina-service'

import MarcarTarefaGaveta from './MarcarTarefaGaveta.vue'
import RondaDaPrancheta from './RondaDaPrancheta.vue'
import {
  atrasadasPorHospede,
  atrasoRecenteInteiro,
  comTarefaTrocada,
  diaDaParede,
  diasEntre,
  esperaAntesDeTentarDeNovo,
  ficouSemRegistro,
  focoQueAindaVale,
  horaDaParede,
  linhasDaRonda,
  primeirasAtrasadas,
  recorteDasProximasHoras,
  rondasPorTempo,
  separarSemRegistro,
  somarDias,
  tarefasPorId,
  tomDoHospede,
} from './rotina-do-hotel'
import TarefasAtrasadasGaveta, { type HospedeDasAtrasadas } from './TarefasAtrasadasGaveta.vue'
import TurnoDoHotel from './TurnoDoHotel.vue'
import { useMarcacaoDaTarefa } from './useMarcacaoDaTarefa'
import { useRotulosDaRotina } from './useRotulosDaRotina'

/** O tablet se relê a cada minuto, com a aba visível. */
const RELER_MS = 60_000

const { t } = useI18n()
const rotulos = useRotulosDasReservas()
const rotulosDaRotina = useRotulosDaRotina()
const { store, parceiroQuery } = useParceiroPortal()

const prancheta = ref<Prancheta | null>(null)
const carregando = ref(false)
/** Trocar o dia, o recorte ou tentar de novo: a lista fica "Atualizando" até a nova chegar. */
const trocandoAVisao = ref(false)
/** A releitura depois de uma marcação: a linha que mudou de parte sai escorregando. */
const animarMudanca = ref(false)
const erro = ref('')
const erroAoReler = ref('')
/** `null`: hoje na casa (o servidor decide). */
const dia = ref<string | null>(null)
const modo = ref<'PROXIMAS' | 'DIA'>('PROXIMAS')
const passadoAberto = ref(false)
const turnoRef = ref<InstanceType<typeof TurnoDoHotel> | null>(null)

let relendo: ReturnType<typeof setInterval> | null = null
let desmontada = false
/* A leitura mais nova é a que vale: a de 60 s não sobrescreve a que a marcação pediu depois. */
let leituraAtual = 0

const esperar = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const hoje = computed(() => (prancheta.value ? diaDaParede(prancheta.value.agora) : null))
const ehHoje = computed(() => !dia.value || dia.value === hoje.value)
/** O relógio do servidor na última leitura (a prancheta se relê a cada minuto). */
const agoraMs = computed(() => (prancheta.value ? Date.parse(prancheta.value.agora) : Date.now()))

/** O relógio da casa: o da última leitura; antes dela, o do turno; sem os dois, o do aparelho. */
function horaDaCasa() {
  const agora = prancheta.value?.agora ?? turnoRef.value?.agora ?? null
  return (agora ? horaDaParede(agora) : null) ?? new Date().getHours()
}

function recorte(): RecorteDaPrancheta {
  const doDia = dia.value ? { dia: dia.value } : {}
  if (modo.value === 'DIA' || !ehHoje.value) return doDia
  return { ...doDia, ...recorteDasProximasHoras(horaDaCasa()) }
}

/**
 * Lê a prancheta. Ocupada (503 `ROTINA_OCUPADA`), espera o tempo pedido e tenta de novo em silêncio
 * uma vez, **dentro da mesma promessa**: quem espera a leitura (o botão de uma marcação, o
 * "Atualizando") só solta quando a lista nova chegou ou o erro apareceu. Devolve se leu.
 */
async function carregar(): Promise<boolean> {
  const esta = ++leituraAtual
  carregando.value = true
  try {
    for (let tentativa = 0; ; tentativa += 1) {
      try {
        const lida = await lerPrancheta(recorte(), parceiroQuery())
        if (esta !== leituraAtual) return true
        prancheta.value = lida
        erro.value = ''
        erroAoReler.value = ''
        return true
      } catch (err) {
        const espera = esperaAntesDeTentarDeNovo(err, tentativa)
        if (espera !== null && !desmontada) {
          await esperar(espera)
          if (desmontada || esta !== leituraAtual) return false
          continue
        }
        if (esta !== leituraAtual) return false
        const lido = lerErroDoCadastro(err, t('rotinaDoHotel.prancheta.erro'))
        const texto =
          lido.codigo === 'ROTINA_OCUPADA' ? t('rotinaDoHotel.prancheta.ocupada') : lido.mensagem
        if (prancheta.value) erroAoReler.value = texto
        else erro.value = texto
        return false
      }
    }
  } finally {
    if (esta === leituraAtual) carregando.value = false
  }
}

/** Trocar o que a lista mostra (dia, recorte, tentar de novo): "Atualizando" até a nova chegar. */
async function trocarAVisao() {
  trocandoAVisao.value = true
  try {
    await carregar()
  } finally {
    trocandoAVisao.value = false
  }
}

/** As atrasadas de um hóspede, na gaveta aberta pela lista de hóspedes ao lado. */
const hospedeDasAtrasadas = ref<HospedeDasAtrasadas | null>(null)
const gavetaDasAtrasadas = ref(false)

const marcacao = useMarcacaoDaTarefa(async (tarefa) => {
  animarMudanca.value = true
  const releu = await carregar()
  /* Não releu: a linha muda pelo que a API devolveu, e o aviso de "não foi atualizada" fica. */
  if (!releu && tarefa && prancheta.value)
    prancheta.value = comTarefaTrocada(prancheta.value, tarefa)
  await nextTick()
  animarMudanca.value = false
  void turnoRef.value?.carregar()
  invalidarPendenciasDoPortal()
})

onMounted(() => {
  void carregar()
  relendo = setInterval(() => {
    if (document.visibilityState !== 'visible') return
    if (marcacao.gavetaAberta.value || marcacao.ocupada.value || carregando.value) return
    void carregar()
  }, RELER_MS)
})
onBeforeUnmount(() => {
  desmontada = true
  if (relendo) clearInterval(relendo)
})

/* ------------------------------------------------------------------------------- o dia */

const primeiroDia = computed(() => (hoje.value ? somarDias(hoje.value, -DIAS_PARA_TRAS) : null))
const ultimoDia = computed(() => (hoje.value ? somarDias(hoje.value, DIAS_PARA_FRENTE) : null))
const diaMostrado = computed(() => prancheta.value?.dia ?? dia.value ?? hoje.value ?? '')

function nomeDoDia(valor: string) {
  if (!hoje.value) return rotulos.dia(valor)
  const distancia = diasEntre(hoje.value, valor)
  if (distancia === 0) return t('rotinaDoHotel.dia.hoje')
  if (distancia === -1) return t('rotinaDoHotel.dia.ontem')
  if (distancia === 1) return t('rotinaDoHotel.dia.amanha')
  return rotulos.dia(valor)
}

function irPara(passo: number) {
  if (!diaMostrado.value) return
  dia.value = somarDias(diaMostrado.value, passo)
  void trocarAVisao()
}

function voltarParaHoje() {
  dia.value = null
  void trocarAVisao()
}

const opcoesDeModo = computed(() => [
  { valor: 'PROXIMAS', rotulo: t('rotinaDoHotel.prancheta.proximasHoras') },
  { valor: 'DIA', rotulo: t('rotinaDoHotel.prancheta.diaInteiro') },
])

function trocarModo(novo: 'PROXIMAS' | 'DIA') {
  modo.value = novo
  void trocarAVisao()
}

/* ------------------------------------------------------------------------------- as rondas */

/*
 * O que passou das 12 horas sai das listas de trabalho e vai para "Sem registro" (14/12/2026). As
 * partes da tela, as atrasadas de cada hóspede e as contas do resumo vêm do que sobrou.
 */
const separado = computed(() => separarSemRegistro(prancheta.value?.rondas ?? [], agoraMs.value))
const partes = computed(() => rondasPorTempo(separado.value.rondas))
const porId = computed(() => tarefasPorId(prancheta.value?.rondas ?? []))
const nomes = computed(
  () => new Map([...porId.value.values()].map((tarefa) => [tarefa.id, tarefa.pacienteNome])),
)

function outroDia(ronda: Ronda) {
  const doDia = prancheta.value?.dia
  return doDia && ronda.dia !== doDia ? nomeDoDia(ronda.dia).toLocaleLowerCase() : ''
}

const pendentesEm = (rondas: Ronda[]) => rondas.reduce((soma, ronda) => soma + ronda.pendentes, 0)
const resolvidasNoPassado = computed(() =>
  partes.value.PASSADO.reduce((soma, ronda) => soma + linhasDaRonda(ronda).length, 0),
)

const escreve = computed(() => Boolean(store.modulo('HOTEL')?.podeEscrever))
const podeMarcar = computed(() => escreve.value && store.temPermissao('hotel.rotina'))
const meuId = computed(() => store.eu?.profissional?.id ?? null)

function ronda(chave: string, ids: string[]) {
  void marcacao.ronda(chave, ids, nomes.value)
}

/* ------------------------------------------------------------------------------ o resumo */

/** "Segunda-feira, 9 de novembro": o dia da prancheta por extenso, no calendário da casa. */
function diaPorExtenso(valor: string) {
  const [ano, mes, d] = valor.split('-').map(Number)
  const texto = new Intl.DateTimeFormat(rotulos.intl(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(ano ?? 1970, (mes ?? 1) - 1, d ?? 1)))
  return texto.charAt(0).toLocaleUpperCase(rotulos.intl()) + texto.slice(1)
}

/*
 * As contas da API são feitas sobre as linhas que vieram, e cada uma que ficou sem registro entra
 * nelas uma vez (pendente e vencida: no total e nas atrasadas). Tiradas essas, sobra o trabalho.
 */
const contas = computed(() => {
  const lida = prancheta.value
  if (!lida) return null
  const sem = separado.value
  return {
    resolvidas: lida.progresso.resolvidas,
    total: Math.max(lida.progresso.resolvidas, lida.progresso.total - sem.tarefas),
    atrasadas: Math.max(0, lida.atrasadas - sem.tarefas),
    medicacoesAtrasadas: Math.max(0, lida.medicacoesAtrasadas - sem.medicacoes),
  }
})

const resumo = computed(() => {
  const lida = prancheta.value
  const conta = contas.value
  if (!lida || !conta) return ''
  const partesDoResumo: string[] = []
  /* Um dia em que tudo ficou sem registro não diz "0 de 0 resolvidas". */
  if (conta.total || !separado.value.tarefas)
    partesDoResumo.push(
      t(
        'rotinaDoHotel.prancheta.progresso',
        { feitas: conta.resolvidas, total: conta.total },
        conta.total,
      ),
    )
  if (conta.atrasadas)
    partesDoResumo.push(
      t('rotinaDoHotel.prancheta.atrasadas', { n: conta.atrasadas }, conta.atrasadas),
    )
  if (conta.medicacoesAtrasadas)
    partesDoResumo.push(
      t(
        'rotinaDoHotel.prancheta.medicacoesAtrasadas',
        { n: conta.medicacoesAtrasadas },
        conta.medicacoesAtrasadas,
      ),
    )
  return partesDoResumo.length
    ? `${diaPorExtenso(lida.dia)}. ${partesDoResumo.join(' · ')}`
    : `${diaPorExtenso(lida.dia)}.`
})

/* ---------------------------------------------------------------------------- sem registro */

const semRegistroAberto = ref(false)
/** O dia aberto em "Sem registro": um por vez, porque um dia esquecido passa de cem linhas. */
const diaAbertoSemRegistro = ref<string | null>(null)

/*
 * Num dia que já passou, "Sem registro" é o registro daquele dia: a caixa abre nele. De volta a
 * hoje, recolhe. A releitura de cada minuto (o mesmo dia) não mexe no que a pessoa abriu.
 */
watch(
  () => prancheta.value?.dia,
  (novo, antigo) => {
    if (!novo || novo === antigo) return
    const passado = hoje.value !== null && novo < hoje.value
    semRegistroAberto.value = passado
    diaAbertoSemRegistro.value = passado ? novo : null
  },
)

/**
 * Quantas ficaram sem registro e não vieram na prancheta. Com mais de 500 atrasadas, a API corta as
 * mais antigas (`atrasoTruncado`). No dia de hoje, a prancheta tem todo o atraso que ainda vale (se
 * ele veio inteiro), e o contador do menu (`tarefasAtrasadas`: 7 dias, sem teto) tem tudo: a
 * diferença é o que ficou de fora. `null`: cortado, mas sem como contar (outro dia, ou sem o número
 * do menu).
 */
const foraDaPrancheta = computed(() => {
  const lida = prancheta.value
  const conta = contas.value
  if (!lida?.atrasoTruncado || !conta) return 0
  if (!ehHoje.value || !atrasoRecenteInteiro(lida, agoraMs.value)) return null
  const doMenu = valorConferido('tarefasAtrasadas')
  if (doMenu === null) return null
  const fora = doMenu - conta.atrasadas - separado.value.tarefas
  return fora > 0 ? fora : null
})

const totalSemRegistro = computed(
  () => separado.value.tarefas + Math.max(0, foraDaPrancheta.value ?? 0),
)

const descricaoSemRegistro = computed(() => {
  const n = totalSemRegistro.value
  const remedios = separado.value.medicacoes
  return [
    t('rotinaDoHotel.semRegistro.descricao', { n }, n),
    remedios ? t('rotinaDoHotel.semRegistro.medicacoes', { n: remedios }, remedios) : '',
  ]
    .filter(Boolean)
    .join(' · ')
})

/** "Ontem", "Hoje" ou o dia por extenso ("Sábado, 12 de dezembro"). */
function nomeDoDiaSemRegistro(valor: string) {
  const distancia = hoje.value ? diasEntre(hoje.value, valor) : null
  if (distancia === 0) return t('rotinaDoHotel.dia.hoje')
  if (distancia === -1) return t('rotinaDoHotel.dia.ontem')
  return diaPorExtenso(valor)
}

function abrirDiaSemRegistro(valor: string) {
  diaAbertoSemRegistro.value = diaAbertoSemRegistro.value === valor ? null : valor
}

const proxima = computed(() => {
  const tarefa = prancheta.value?.proxima
  if (!tarefa) return ''
  return t('rotinaDoHotel.prancheta.proxima', {
    tarefa: t(`rotinaDoHotel.kind.${tarefa.kind}`),
    hora: tarefa.hora,
    nome: tarefa.pacienteNome,
  })
})

/* ---------------------------------------------------------------------------- os hóspedes */

const hospedes = computed(() => prancheta.value?.hospedes ?? [])

function iconeDaEspecie(hospede: HospedeDaPrancheta) {
  if (hospede.especie === 'CACHORRO') return PhDog
  if (hospede.especie === 'GATO') return PhCat
  return PhPawPrint
}

/** As linhas de cada estadia que ainda dá para registrar (para achar o foco do cartão). */
const linhasPorHospede = computed(() => {
  const mapa = new Map<string, TarefaDaPrancheta[]>()
  for (const linha of separado.value.rondas.flatMap((ronda) => linhasDaRonda(ronda))) {
    const lista = mapa.get(linha.hospedagemId)
    if (lista) lista.push(linha)
    else mapa.set(linha.hospedagemId, [linha])
  }
  return mapa
})

/**
 * O foco que a API escolheu é a atrasada mais antiga: com atraso de dias, uma que ficou sem
 * registro. Nesse caso, o foco é refeito com a mesma regra, só entre as que ainda valem.
 */
function foco(hospede: HospedeDaPrancheta) {
  const daApi = hospede.focoId ? porId.value.get(hospede.focoId) : undefined
  const tarefa =
    daApi && !ficouSemRegistro(daApi, agoraMs.value)
      ? daApi
      : focoQueAindaVale(linhasPorHospede.value.get(hospede.hospedagemId) ?? [], agoraMs.value)
  if (!tarefa) return ''
  const chave =
    tarefa.situacao === 'ATRASADA'
      ? 'rotinaDoHotel.hospedes.atrasada'
      : 'rotinaDoHotel.hospedes.proxima'
  return t(chave, { tarefa: t(`rotinaDoHotel.kind.${tarefa.kind}`), hora: tarefa.hora })
}

/*
 * As atrasadas de cada hóspede, pelo nome (item 0.0 do teste de 10/12/2026): "Atrasadas: Água
 * 07:00, Refeição 07:00 e mais 3", com o "Ver" que abre a gaveta delas. Só no dia de hoje: em
 * outro dia a prancheta não traz o atraso inteiro. E só as que ainda dá para registrar.
 */
const atrasadas = computed(() =>
  ehHoje.value
    ? atrasadasPorHospede(separado.value.rondas)
    : new Map<string, TarefaDaPrancheta[]>(),
)

function atrasadasDe(hospede: HospedeDaPrancheta) {
  return atrasadas.value.get(hospede.hospedagemId) ?? []
}

function fraseDasAtrasadas(hospede: HospedeDaPrancheta) {
  const lista = atrasadasDe(hospede)
  if (!lista.length) return ''
  const { mostradas, resto } = primeirasAtrasadas(lista)
  const nomes = mostradas.map((tarefa) => rotulosDaRotina.tarefa(tarefa, hoje.value ?? undefined))
  return resto
    ? t('rotinaDoHotel.atrasadas.fraseComResto', { tarefas: nomes.join(', '), n: resto }, resto)
    : t('rotinaDoHotel.atrasadas.frase', { tarefas: nomes.join(', ') })
}

const remedioAtrasado = (hospede: HospedeDaPrancheta) =>
  atrasadasDe(hospede).some((tarefa) => tarefa.kind === 'MEDICACAO')

function abrirAtrasadas(hospede: HospedeDaPrancheta) {
  hospedeDasAtrasadas.value = {
    hospedagemId: hospede.hospedagemId,
    pacienteNome: hospede.pacienteNome,
    acomodacaoNome: hospede.acomodacaoNome,
  }
  gavetaDasAtrasadas.value = true
}

const tarefasDaGaveta = computed(() =>
  hospedeDasAtrasadas.value
    ? (atrasadas.value.get(hospedeDasAtrasadas.value.hospedagemId) ?? [])
    : [],
)

function metaDoHospede(hospede: HospedeDaPrancheta) {
  /* O progresso do cartão sem as que ficaram sem registro, como o do resumo. */
  const { resolvidas } = hospede.progresso
  const total = Math.max(
    resolvidas,
    hospede.progresso.total - (separado.value.porHospede.get(hospede.hospedagemId) ?? 0),
  )
  return [
    hospede.acomodacaoNome,
    total ? t('rotinaDoHotel.hospedes.progresso', { feitas: resolvidas, total }, total) : '',
    /* Com atrasadas, a frase delas vem na linha de baixo: o foco repetiria a primeira. */
    atrasadasDe(hospede).length ? '' : foco(hospede),
  ]
    .filter(Boolean)
    .join(' · ')
}
</script>

<template>
  <UiPagina
    :resumo="resumo"
    :carregando="carregando && !prancheta"
    :erro="prancheta ? '' : erro"
    @tentar-de-novo="carregar"
  >
    <div v-if="prancheta" class="pr">
      <!-- O que pede alguém agora, em frase: a rotina parada é do balcão, sempre em vermelho. -->
      <p v-if="prancheta.rotinasParadas" class="ui-folha pr__recado" role="status">
        <i class="ph ph-warning-octagon pr__icone--risco" aria-hidden="true" />
        <span>{{
          t(
            'rotinaDoHotel.prancheta.rotinasParadas',
            { n: prancheta.rotinasParadas },
            prancheta.rotinasParadas,
          )
        }}</span>
      </p>
      <p v-if="erroAoReler" class="ui-folha pr__recado" role="alert">
        <i class="ph ph-cloud-slash pr__icone--atencao" aria-hidden="true" />
        <span>{{ t('rotinaDoHotel.prancheta.naoReleu', { motivo: erroAoReler }) }}</span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('rotinaDoHotel.prancheta.tentarDeNovo')"
          :loading="trocandoAVisao"
          @click="trocarAVisao"
        />
      </p>

      <!-- O dia e o recorte: fora das caixas, em cima. -->
      <div class="pr__barra">
        <span class="pr__dia" role="group" :aria-label="t('rotinaDoHotel.dia.rotulo')">
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-caret-left"
            :aria-label="t('rotinaDoHotel.dia.anterior')"
            :disabled="!primeiroDia || diaMostrado <= primeiroDia || carregando"
            @click="irPara(-1)"
          />
          <strong class="pr__nome-do-dia">{{ nomeDoDia(diaMostrado) }}</strong>
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-caret-right"
            :aria-label="t('rotinaDoHotel.dia.seguinte')"
            :disabled="!ultimoDia || diaMostrado >= ultimoDia || carregando"
            @click="irPara(1)"
          />
          <Button
            v-if="!ehHoje"
            type="button"
            size="small"
            severity="secondary"
            outlined
            :label="t('rotinaDoHotel.dia.voltarParaHoje')"
            @click="voltarParaHoje"
          />
        </span>
        <SelectButton
          v-if="ehHoje"
          :model-value="modo"
          :options="opcoesDeModo"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          :aria-label="t('rotinaDoHotel.prancheta.recorte')"
          :disabled="carregando"
          @update:model-value="trocarModo"
        />
      </div>

      <div class="pr__grade">
        <UiAtualizando
          :ativo="marcacao.atualizando.value || trocandoAVisao"
          :rotulo="t('rotinaDoHotel.prancheta.atualizando')"
          class="pr__coluna"
        >
          <div class="pr__principal" data-tour="hotel-rotina">
            <section class="ui-folha ui-cartao" aria-labelledby="pr-agora">
              <header class="ui-cartao__cabeca">
                <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-clock" /></span>
                <span class="ui-cartao__titulos">
                  <h2 id="pr-agora" class="ui-cartao__titulo">
                    {{ t('rotinaDoHotel.prancheta.paraAgora') }}
                  </h2>
                  <!-- Com tarefas sem registro, nada por fazer não é "Tudo em dia". -->
                  <p class="ui-cartao__descricao">
                    {{
                      pendentesEm(partes.AGORA) || separado.tarefas
                        ? t(
                            'rotinaDoHotel.prancheta.pendentes',
                            { n: pendentesEm(partes.AGORA) },
                            pendentesEm(partes.AGORA),
                          )
                        : t('rotinaDoHotel.prancheta.emDia')
                    }}
                  </p>
                </span>
              </header>
              <TransitionGroup
                v-if="partes.AGORA.length"
                tag="div"
                :name="animarMudanca ? 'pr-ronda' : 'pr-quieta'"
                class="pr__rondas"
              >
                <RondaDaPrancheta
                  v-for="item in partes.AGORA"
                  :key="item.chave"
                  :ronda="item"
                  :outro-dia="outroDia(item)"
                  :pode-marcar="podeMarcar"
                  :meu-id="meuId"
                  :agora-ms="agoraMs"
                  :ocupada="marcacao.ocupada.value"
                  :animar="animarMudanca"
                  @feito="marcacao.feito"
                  @nao-feito="marcacao.naoFeito"
                  @desfazer="marcacao.desfazer"
                  @ronda="(ids) => ronda(item.chave, ids)"
                />
              </TransitionGroup>
              <p v-else class="pr__nota">
                {{ t('rotinaDoHotel.prancheta.nadaAgora')
                }}<template v-if="proxima"> {{ proxima }}</template>
              </p>
            </section>

            <!--
              O que passou das 12 horas, recolhido: por dia, só para consulta. O remédio que ficou
              sem registro pinta o ícone da caixa e a conta do dia.
            -->
            <section
              v-if="separado.dias.length"
              class="ui-folha ui-cartao"
              aria-labelledby="pr-sem-registro"
            >
              <header class="ui-cartao__cabeca">
                <span
                  class="ui-ladrilho"
                  :class="{ 'ui-ladrilho--risco': separado.medicacoes }"
                  aria-hidden="true"
                  ><i class="ph ph-clock-counter-clockwise"
                /></span>
                <span class="ui-cartao__titulos">
                  <h2 id="pr-sem-registro" class="ui-cartao__titulo">
                    {{ t('rotinaDoHotel.semRegistro.titulo') }}
                  </h2>
                  <p class="ui-cartao__descricao">{{ descricaoSemRegistro }}</p>
                </span>
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  :icon="semRegistroAberto ? 'ph ph-caret-up' : 'ph ph-caret-down'"
                  :label="semRegistroAberto ? t('rotinaDoHotel.ocultar') : t('rotinaDoHotel.ver')"
                  :aria-expanded="semRegistroAberto"
                  aria-controls="pr-sem-registro-dias"
                  @click="semRegistroAberto = !semRegistroAberto"
                />
              </header>
              <div v-if="semRegistroAberto" id="pr-sem-registro-dias" class="pr__sem-registro">
                <p class="pr__explica">{{ t('rotinaDoHotel.semRegistro.explica') }}</p>
                <ul class="ui-lista">
                  <li v-for="item in separado.dias" :key="item.dia">
                    <div class="ui-linha pr__dia-sem-registro">
                      <span class="ui-linha__texto">
                        <strong class="ui-linha__titulo">{{
                          nomeDoDiaSemRegistro(item.dia)
                        }}</strong>
                        <span class="ui-linha__meta pr__conta-do-dia">
                          <span>{{
                            t(
                              'rotinaDoHotel.semRegistro.tarefas',
                              { n: item.tarefas },
                              item.tarefas,
                            )
                          }}</span>
                          <span v-if="item.medicacoes" class="pr__remedio">
                            <i class="ph ph-pill" aria-hidden="true" />
                            {{
                              t(
                                'rotinaDoHotel.semRegistro.medicacoes',
                                { n: item.medicacoes },
                                item.medicacoes,
                              )
                            }}
                          </span>
                        </span>
                      </span>
                      <span class="ui-linha__fim">
                        <Button
                          type="button"
                          size="small"
                          severity="secondary"
                          outlined
                          :icon="
                            diaAbertoSemRegistro === item.dia
                              ? 'ph ph-caret-up'
                              : 'ph ph-caret-down'
                          "
                          :label="
                            diaAbertoSemRegistro === item.dia
                              ? t('rotinaDoHotel.ocultar')
                              : t('rotinaDoHotel.ver')
                          "
                          :aria-label="
                            t(
                              diaAbertoSemRegistro === item.dia
                                ? 'rotinaDoHotel.semRegistro.ocultarDia'
                                : 'rotinaDoHotel.semRegistro.verDia',
                              { dia: nomeDoDiaSemRegistro(item.dia) },
                            )
                          "
                          :aria-expanded="diaAbertoSemRegistro === item.dia"
                          :aria-controls="`pr-sem-registro-${item.dia}`"
                          @click="abrirDiaSemRegistro(item.dia)"
                        />
                      </span>
                    </div>
                    <div
                      v-if="diaAbertoSemRegistro === item.dia"
                      :id="`pr-sem-registro-${item.dia}`"
                      class="pr__rondas pr__rondas-sem-registro"
                    >
                      <RondaDaPrancheta
                        v-for="daquele in item.rondas"
                        :key="daquele.chave"
                        :ronda="daquele"
                        outro-dia=""
                        :pode-marcar="false"
                        :meu-id="meuId"
                        :agora-ms="agoraMs"
                        :ocupada="null"
                        sem-registro
                      />
                    </div>
                  </li>
                </ul>
                <p v-if="foraDaPrancheta !== 0" class="pr__dica">
                  <i class="ph ph-scissors" aria-hidden="true" />
                  {{
                    foraDaPrancheta
                      ? t(
                          'rotinaDoHotel.semRegistro.foraDaPrancheta',
                          { n: foraDaPrancheta },
                          foraDaPrancheta,
                        )
                      : t('rotinaDoHotel.semRegistro.foraDaPranchetaSemNumero')
                  }}
                </p>
              </div>
            </section>

            <section
              v-if="partes.ADIANTE.length"
              class="ui-folha ui-cartao"
              aria-labelledby="pr-adiante"
            >
              <header class="ui-cartao__cabeca">
                <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-fast-forward" /></span>
                <span class="ui-cartao__titulos">
                  <h2 id="pr-adiante" class="ui-cartao__titulo">
                    {{ t('rotinaDoHotel.prancheta.maisTarde') }}
                  </h2>
                  <p class="ui-cartao__descricao">
                    {{
                      t(
                        'rotinaDoHotel.prancheta.pendentes',
                        { n: pendentesEm(partes.ADIANTE) },
                        pendentesEm(partes.ADIANTE),
                      )
                    }}
                  </p>
                </span>
              </header>
              <RondaDaPrancheta
                v-for="item in partes.ADIANTE"
                :key="item.chave"
                :ronda="item"
                :outro-dia="outroDia(item)"
                :pode-marcar="podeMarcar"
                :meu-id="meuId"
                :agora-ms="agoraMs"
                :ocupada="marcacao.ocupada.value"
                :animar="animarMudanca"
                @feito="marcacao.feito"
                @nao-feito="marcacao.naoFeito"
                @desfazer="marcacao.desfazer"
                @ronda="(ids) => ronda(item.chave, ids)"
              />
            </section>

            <section
              v-if="partes.PASSADO.length"
              class="ui-folha ui-cartao"
              aria-labelledby="pr-passado"
            >
              <header class="ui-cartao__cabeca">
                <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-check-circle" /></span>
                <span class="ui-cartao__titulos">
                  <h2 id="pr-passado" class="ui-cartao__titulo">
                    {{ t('rotinaDoHotel.prancheta.resolvidas') }}
                  </h2>
                  <p class="ui-cartao__descricao">
                    {{
                      t(
                        'rotinaDoHotel.prancheta.resolvidasConta',
                        { n: resolvidasNoPassado },
                        resolvidasNoPassado,
                      )
                    }}
                  </p>
                </span>
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  :icon="passadoAberto ? 'ph ph-caret-up' : 'ph ph-caret-down'"
                  :label="passadoAberto ? t('rotinaDoHotel.ocultar') : t('rotinaDoHotel.ver')"
                  :aria-expanded="passadoAberto"
                  aria-controls="pr-passado-lista"
                  @click="passadoAberto = !passadoAberto"
                />
              </header>
              <TransitionGroup
                v-if="passadoAberto"
                id="pr-passado-lista"
                tag="div"
                :name="animarMudanca ? 'pr-ronda' : 'pr-quieta'"
                class="pr__rondas"
              >
                <RondaDaPrancheta
                  v-for="item in partes.PASSADO"
                  :key="item.chave"
                  :ronda="item"
                  :outro-dia="outroDia(item)"
                  :pode-marcar="podeMarcar"
                  :meu-id="meuId"
                  :agora-ms="agoraMs"
                  :ocupada="marcacao.ocupada.value"
                  :animar="animarMudanca"
                  @feito="marcacao.feito"
                  @nao-feito="marcacao.naoFeito"
                  @desfazer="marcacao.desfazer"
                  @ronda="(ids) => ronda(item.chave, ids)"
                />
              </TransitionGroup>
            </section>

            <p v-if="prancheta.truncado" class="pr__dica">
              <i class="ph ph-scissors" aria-hidden="true" />
              {{ t('rotinaDoHotel.prancheta.truncado') }}
            </p>
            <!-- O corte que pegou só o que ficou sem registro é dito dentro de "Sem registro". -->
            <p v-if="!atrasoRecenteInteiro(prancheta, agoraMs)" class="pr__dica">
              <i class="ph ph-scissors" aria-hidden="true" />
              {{ t('rotinaDoHotel.prancheta.atrasoTruncado') }}
            </p>
          </div>
        </UiAtualizando>

        <div class="pr__lateral">
          <TurnoDoHotel
            v-if="store.temPermissao('hotel.rotina')"
            ref="turnoRef"
            :pode-executar="podeMarcar"
            @mudou="carregar"
          />

          <section class="ui-folha ui-cartao" aria-labelledby="pr-hospedes">
            <header class="ui-cartao__cabeca">
              <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-heart" /></span>
              <span class="ui-cartao__titulos">
                <h2 id="pr-hospedes" class="ui-cartao__titulo">
                  {{ t('rotinaDoHotel.hospedes.titulo') }}
                </h2>
                <p class="ui-cartao__descricao">
                  {{ t('rotinaDoHotel.hospedes.naCasa', { n: hospedes.length }, hospedes.length) }}
                </p>
              </span>
            </header>
            <ul v-if="hospedes.length" class="ui-lista">
              <li
                v-for="hospede in hospedes"
                :key="hospede.hospedagemId"
                class="ui-linha ui-linha--clicavel pr__linha-do-hospede"
                :class="{
                  'ui-marca ui-marca--risco': tomDoHospede(hospede) === 'risco',
                  'ui-marca ui-marca--atencao': tomDoHospede(hospede) === 'atencao',
                }"
              >
                <RouterLink :to="`/hotel/hospedagem/${hospede.hospedagemId}`" class="pr__hospede">
                  <component
                    :is="iconeDaEspecie(hospede)"
                    class="pr__especie"
                    weight="duotone"
                    aria-hidden="true"
                  />
                  <span class="ui-linha__texto">
                    <strong class="ui-linha__titulo pr__nome">
                      {{ hospede.pacienteNome }}
                      <span v-if="hospede.naInternacao" class="ui-selo ui-selo--contorno">{{
                        t('rotinaDoHotel.hospedes.naInternacao')
                      }}</span>
                      <span
                        v-if="hospede.alertas.includes('SAIDA_VENCIDA')"
                        class="ui-selo ui-selo--atencao"
                        >{{ t('rotinaDoHotel.hospedes.saidaVencida') }}</span
                      >
                    </strong>
                    <span class="ui-linha__meta">{{ metaDoHospede(hospede) }}</span>
                    <span
                      v-if="hospede.alertas.includes('ROTINA_PARADA_SAIDA_VENCIDA')"
                      class="pr__parada"
                    >
                      <i class="ph ph-warning-octagon" aria-hidden="true" />
                      {{ t('rotinaDoHotel.hospedes.rotinaParada') }}
                    </span>
                  </span>
                  <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
                </RouterLink>
                <!-- Quais estão atrasadas, pelo nome, e o atalho para marcá-las ali mesmo. -->
                <p
                  v-if="atrasadasDe(hospede).length"
                  class="pr__atrasadas"
                  :class="{ 'pr__atrasadas--risco': remedioAtrasado(hospede) }"
                >
                  <i class="ph ph-clock-countdown" aria-hidden="true" />
                  <span>{{ fraseDasAtrasadas(hospede) }}</span>
                  <Button
                    type="button"
                    size="small"
                    severity="secondary"
                    outlined
                    :label="t('rotinaDoHotel.atrasadas.ver')"
                    :aria-label="t('rotinaDoHotel.atrasadas.verDe', { nome: hospede.pacienteNome })"
                    @click="abrirAtrasadas(hospede)"
                  />
                </p>
              </li>
            </ul>
            <p v-else class="pr__nota">{{ t('rotinaDoHotel.hospedes.vazio') }}</p>
          </section>
        </div>
      </div>
    </div>

    <TarefasAtrasadasGaveta
      v-model:visible="gavetaDasAtrasadas"
      :hospede="hospedeDasAtrasadas"
      :tarefas="tarefasDaGaveta"
      :pode-marcar="podeMarcar"
      :ocupada="marcacao.ocupada.value"
      :atualizando="marcacao.atualizando.value"
      :hoje="hoje"
      @feito="marcacao.feito"
      @nao-feito="marcacao.naoFeito"
      @fechou="hospedeDasAtrasadas = null"
    />
    <MarcarTarefaGaveta
      v-model:visible="marcacao.gavetaAberta.value"
      :pedido="marcacao.pedido.value"
      @marcada="marcacao.registradaNaGaveta"
      @recado="marcacao.recadoDaGaveta"
    />
  </UiPagina>
</template>

<style scoped>
.pr {
  display: grid;
  gap: 20px;
  container: prancheta / inline-size;
}

.pr__recado {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin: 0;
  padding: 14px 20px;
  color: var(--tinta);
  font-size: 14px;
}

.pr__recado > span {
  flex: 1;
  min-width: 12rem;
}

.pr__recado > i {
  font-size: 18px;
}

.pr__icone--risco {
  color: var(--risco-tinta);
}

.pr__icone--atencao {
  color: var(--atencao-tinta);
}

.pr__icone--ok {
  color: var(--ok-tinta);
}

.pr__barra {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.pr__dia {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.pr__nome-do-dia {
  min-width: 6.5rem;
  color: var(--tinta);
  font-size: 15px;
  font-weight: 650;
  text-align: center;
}

.pr__grade {
  display: grid;
  align-items: start;
  gap: 20px;
}

@container prancheta (min-width: 1000px) {
  .pr__grade {
    grid-template-columns: minmax(0, 1fr) 360px;
  }
}

.pr__principal,
.pr__lateral {
  display: grid;
  align-content: start;
  gap: 20px;
  min-width: 0;
}

.pr__nota {
  margin: 0;
  padding: 4px 10px 14px;
  color: var(--tinta-2);
  font-size: 14px;
}

.pr__dica {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
}

/* "Sem registro" aberta: a regra em uma frase, um dia por linha e, aberto, as rondas dele. */
.pr__sem-registro {
  display: grid;
  gap: 6px;
  padding-top: 14px;
}

.pr__explica {
  margin: 0;
  padding: 0 10px 4px;
  color: var(--tinta-2);
  font-size: 13.5px;
  line-height: 1.5;
}

.pr__dia-sem-registro {
  padding-inline: 10px;
}

.pr__conta-do-dia {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
}

.pr__remedio {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--risco-tinta);
  font-weight: 600;
}

.pr__rondas-sem-registro {
  padding-bottom: 10px;
}

.pr__sem-registro > .pr__dica {
  padding: 6px 10px 0;
}

.pr__hospede {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 12px;
  min-width: 0;
  color: inherit;
  text-decoration: none;
}

.pr__especie {
  width: 22px;
  height: 22px;
  flex: none;
  color: var(--tinta-2);
}

.pr__nome {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

.pr__coluna {
  min-width: 0;
}

.pr__rondas {
  position: relative;
  display: grid;
}

/* A linha do hóspede ganha uma segunda fila, fora do link: as atrasadas e o "Ver". */
.pr__linha-do-hospede {
  flex-wrap: wrap;
  row-gap: 8px;
}

.pr__atrasadas {
  display: flex;
  flex-basis: 100%;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding-inline-start: 34px;
  color: var(--atencao-tinta);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
}

.pr__atrasadas > span {
  flex: 1;
  min-width: 0;
}

.pr__atrasadas--risco {
  color: var(--risco-tinta);
}

/*
 * A ronda que ficou toda resolvida sai de "Para agora" quando a releitura chega: esmaece, e as de
 * baixo sobem. Só na releitura de uma marcação; nada com o "reduzir movimento".
 */
.pr-ronda-move,
.pr-ronda-leave-active,
.pr-ronda-enter-active {
  transition:
    opacity var(--pj-tempo-medio, 200ms) ease-out,
    transform var(--pj-tempo-medio, 200ms) ease-out;
}

.pr-ronda-leave-active {
  position: absolute;
  inset-inline: 0;
}

.pr-ronda-leave-to,
.pr-ronda-enter-from {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .pr-ronda-move,
  .pr-ronda-leave-active,
  .pr-ronda-enter-active {
    transition: none;
  }
}

.pr__parada {
  display: inline-flex;
  align-items: flex-start;
  gap: 6px;
  color: var(--risco-tinta);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
}

.pr__parada i {
  margin-top: 2px;
}
</style>
