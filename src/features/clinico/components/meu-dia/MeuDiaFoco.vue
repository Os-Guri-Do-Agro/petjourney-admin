<script setup lang="ts">
/**
 * O Hoje da Clínica no **design do app** (perfil de parceiro), escolhido em 26/10/2026.
 *
 * A tela é a home do parceiro no app, trazida para a tela grande: a barra lateral de sempre,
 * vestida como o menu do app (o destaque sálvia em cima, os ícones em véu, o item aberto em
 * pílula cheia), e na folha branca o destaque na mesma cor. Nele, dois cartões de papel branco
 * lado a lado: o paciente da vez e o resumo do dia (a frase, a data, o andamento e os três
 * números). Embaixo, a fila numa lista lisa e, ao lado, o que pede ação num painel em véu. Tudo
 * na largura inteira da folha.
 *
 * Regras do app (`docs/design/padrao-tutor.md`, no petjourney-app): tela branca e lisa, sem
 * sombra nem degradê; destaque na cor do perfil com texto branco; marinho só como tinta; cor em
 * véu; atenção é marinho sobre cinza frio, nunca pêssego; Readex, peso máximo 700, título 26,
 * seção 17, linha 15,5. Os tokens moram em `components/layout/moldura-app.css`.
 *
 * A sala de espera é a da triagem (PJ-3KJADS): quem espera vem na ordem do servidor (a cor, depois o
 * sinal sem cor, depois a chegada), com a cor, os selos "falta triar" e "falta reavaliar", a queixa e
 * a espera acima da meta em destaque. O botão "Triagem" abre a gaveta da cor; cada escrita relê.
 *
 * O botão "Emergência" (PJ-0S45CJ), no cartão do resumo (no alto nas duas larguras), abre a
 * emergência avulsa: criada, a gaveta da triagem dela abre em seguida. O aviso do sino (`?triagem=<agendamento>`) abre o Meu dia
 * com a triagem daquele horário em foco.
 */
import { PhInfo, PhWarning, PhWarningOctagon } from '@phosphor-icons/vue'
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useAtalhosDoDia } from '@/components/meu-dia/atalhos-do-dia'
import CorDaTriagem from '@/components/triagem/CorDaTriagem.vue'
import EmergenciaGaveta from '@/components/triagem/EmergenciaGaveta.vue'
import TriagemGaveta from '@/components/triagem/TriagemGaveta.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useClinicFormat } from '@/features/clinico/composables/useClinicFormat'
import type { HorarioDoDia, ModeloDoMeuDia } from '@/features/clinico/composables/modelo-do-meu-dia'
import PetAvatar from '@/features/hotel/components/base/PetAvatar.vue'
import type { EmergenciaCriada } from '@/service/parceiro/triagem-service'
import { horaNaParede, intlDe } from '@/utils/format/parede'

const props = defineProps<{ dia: ModeloDoMeuDia }>()

const { t, locale } = useI18n()
const formato = useClinicFormat()
/*
 * A hora do horário vem com o offset da clínica (`...T21:45:00-03:00`): lida do texto, sai a da clínica.
 * O `formato.hora` usa o relógio fixo da demonstração (-04:00) e mostrava 20:45 para as 21:45 (26/11/2026).
 */
const horaDoHorario = (iso: string) => horaNaParede(iso, intlDe(locale.value))

/** Quantos da fila aparecem antes do "mostrar mais": o que cabe numa tela de 900 px. */
const LIMITE_DA_FILA = 7
const LIMITE_DE_PENDENCIAS = 6

const filaAberta = ref(false)
const pendenciasAbertas = ref(false)

/*
 * O dia sem ninguém (17/11/2026, "nada pode simplesmente ficar vazio"): o cartão do destaque diz
 * o que fazer e marca horário; a fila vazia ensina como ela se forma; e, com o dia calmo, o painel
 * ganha embaixo o "Para adiantar", com o que dá para fazer enquanto ninguém chega.
 */
const { podeMarcar, atalhos } = useAtalhosDoDia()

/*
 * Cada etapa com o botão dela (17/11/2026): marcar leva à agenda com a marcação aberta; a chegada
 * se registra na agenda, apagada enquanto não há ninguém marcado hoje (a fila está vazia). Iniciar
 * a consulta é o botão da linha do paciente, que ainda não existe: sem botão aqui.
 */
const passosDaFila = computed<PassoDoGuia[]>(() => {
  const passo = (id: string, icone: string, acao?: PassoDoGuia['acao']): PassoDoGuia => ({
    id,
    icone,
    titulo: t(`clinico.meuDia.vazio.passos.${id}.titulo`),
    texto: t(`clinico.meuDia.vazio.passos.${id}.texto`),
    acao,
  })

  return [
    passo(
      'agenda',
      'ph ph-calendar-check',
      podeMarcar.value
        ? {
            rotulo: t('clinico.meuDia.vazio.marcar'),
            icone: 'ph ph-calendar-plus',
            to: { path: '/clinica/agenda', query: { novo: '1' } },
          }
        : undefined,
    ),
    passo(
      'chegada',
      'ph ph-door-open',
      podeMarcar.value
        ? {
            rotulo: t('clinico.meuDia.vazio.passos.chegada.acao'),
            icone: 'ph ph-door-open',
            to: '/clinica/agenda',
            bloqueada: true,
          }
        : undefined,
    ),
    passo('sala', 'ph ph-stethoscope'),
  ]
})

/**
 * Os pacientes do cartão do destaque, um por vez num carrossel: todos os que estão em sala. Sem
 * ninguém em sala, o da vez (o primeiro da recepção, ou o próximo horário), como antes.
 */
const noCartao = computed<HorarioDoDia[]>(() => {
  if (props.dia.emConsulta.length) {
    return props.dia.emConsulta
  }

  return props.dia.destaque ? [props.dia.destaque] : []
})

const pagina = ref(0)

/* Alguém saiu da sala com o último cartão aberto: volta para um que ainda existe. */
watch(
  () => noCartao.value.length,
  (total) => {
    if (pagina.value >= total) {
      pagina.value = Math.max(0, total - 1)
    }
  },
)

/**
 * O paciente aberto. Até 03/11 era um `Carousel` do PrimeVue com todos os cartões na trilha; ele
 * deslocava a trilha uma posição a mais e o cartão ativo ia para fora da tela, deixando o destaque
 * vazio ao trocar de pet. Agora só o paciente aberto existe, e a troca é uma entrada curta.
 */
const atual = computed(() => noCartao.value[pagina.value] ?? noCartao.value[0] ?? null)

/** Para que lado o cartão novo entra: o movimento diz se andou para frente ou para trás. */
const direcao = ref<'avanca' | 'volta'>('avanca')

/** O controle que estava com o foco: o cartão novo o recebe de volta ao entrar. */
let controleParaFocar: string | null = null

/** Anda em roda: do último volta ao primeiro. */
function irPara(indice: number, controle: string | null = null) {
  const total = noCartao.value.length

  if (total < 2) return

  direcao.value = indice < pagina.value ? 'volta' : 'avanca'
  controleParaFocar = controle
  pagina.value = (indice + total) % total
}

/** Quem navega pelo teclado não perde o lugar: o mesmo controle, agora no cartão que entrou. */
function focarControle(elemento: Element) {
  if (!controleParaFocar) return

  elemento.querySelector<HTMLElement>(`[data-controle="${controleParaFocar}"]`)?.focus()
  controleParaFocar = null
}

/* No tablet, arrastar o cartão para o lado também passa de paciente. */
let inicioDoArraste: { x: number; y: number } | null = null

function comecarArraste(evento: PointerEvent) {
  inicioDoArraste = evento.pointerType === 'mouse' ? null : { x: evento.clientX, y: evento.clientY }
}

function cancelarArraste() {
  inicioDoArraste = null
}

function terminarArraste(evento: PointerEvent) {
  if (!inicioDoArraste) return

  const dx = evento.clientX - inicioDoArraste.x
  const dy = evento.clientY - inicioDoArraste.y

  inicioDoArraste = null

  if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
    irPara(pagina.value + (dx < 0 ? 1 : -1))
  }
}

type Entrada = { item: HorarioDoDia; estado: 'espera' | 'marcado' }

/** A recepção e depois os horários, sem repetir quem já está no cartão. */
const fila = computed<Entrada[]>(() => {
  const noDestaque = new Set(noCartao.value.map((item) => item.id))

  return [
    ...props.dia.naRecepcao
      .filter((item) => !noDestaque.has(item.id))
      .map((item) => ({ item, estado: 'espera' as const })),
    ...props.dia.aSeguir
      .filter((item) => !noDestaque.has(item.id))
      .map((item) => ({ item, estado: 'marcado' as const })),
  ]
})

const filaVisivel = computed(() =>
  filaAberta.value ? fila.value : fila.value.slice(0, LIMITE_DA_FILA),
)
const filaEscondida = computed(() => Math.max(0, fila.value.length - LIMITE_DA_FILA))

const pendenciasVisiveis = computed(() =>
  pendenciasAbertas.value
    ? props.dia.linhasDaPauta
    : props.dia.linhasDaPauta.slice(0, LIMITE_DE_PENDENCIAS),
)
const pendenciasEscondidas = computed(() =>
  Math.max(0, props.dia.linhasDaPauta.length - LIMITE_DE_PENDENCIAS),
)

/** Os números do resumo: os três que dizem como está a clínica agora. */
const numeros = computed(() =>
  props.dia.indicadores.filter((indicador) => indicador.id !== 'a-seguir'),
)

/**
 * "Esperando há 4 min", e no primeiro minuto "Chegou agora": "há 0 min" lia como conta errada, e
 * a lista "O que pede ação" ao lado já dizia "esperando agora".
 */
function tempoDesde(desde: string | null | undefined, chave: 'sala' | 'espera') {
  const minutos = props.dia.minutosDesde(desde) ?? 0

  return minutos < 1
    ? t(`clinico.meuDia.estado.${chave}Agora`)
    : t(`clinico.meuDia.estado.${chave}`, { tempo: formato.duracao(minutos) })
}

/** O estado do paciente do cartão, na pílula em véu ao lado do nome. */
function estadoDe(item: HorarioDoDia) {
  if (item.status === 'em-atendimento') {
    return tempoDesde(item.iniciadoEm ?? item.inicio, 'sala')
  }

  if (item.status === 'aguardando') {
    return tempoDesde(item.chegadaEm, 'espera')
  }

  return t('clinico.meuDia.estado.marcado', { hora: horaDoHorario(item.inicio) })
}

/** Quantos alertas cabem como selo ao lado do nome, na fila; o resto vira "+N". */
const ALERTAS_NA_LINHA = 2

/**
 * Os alertas da linha da fila em selo curto, só com o tipo ("Alergia", "Condição crônica"). O
 * texto inteiro, com o detalhe, fica no título do selo e no leitor de tela: a terceira linha em
 * negrito com tudo escrito era o que mais pesava na lista (03/11).
 */
function alertasDaLinha(item: HorarioDoDia) {
  const alertas = props.dia.alertasRelevantes(props.dia.pet(item.petId))

  return {
    selos: alertas.slice(0, ALERTAS_NA_LINHA).map((alerta) => ({
      id: alerta.id,
      rotulo: formato.alerta(alerta.kind),
      texto: props.dia.textoDoAlerta(alerta),
      severidade: alerta.severidade,
    })),
    resto: Math.max(0, alertas.length - ALERTAS_NA_LINHA),
    completo: alertas.map(props.dia.textoDoAlerta).join(' · '),
  }
}

/** Os alertas de cada linha visível, calculados uma vez por troca da fila, não a cada leitura. */
const alertasPorLinha = computed(
  () => new Map(filaVisivel.value.map(({ item }) => [item.id, alertasDaLinha(item)])),
)

function alertasDe(item: HorarioDoDia) {
  return alertasPorLinha.value.get(item.id) ?? alertasDaLinha(item)
}

/** O rótulo do botão, sem o nome: o nome já é o título do cartão, e nome longo estourava o botão. */
function acaoCurtaDe(item: HorarioDoDia) {
  return item.status === 'em-atendimento'
    ? t('clinico.meuDia.carrossel.continuar')
    : t('clinico.hoje.chamar')
}

/** Quem está na sala se continua; quem espera ou vem, se atende. Para o leitor de tela, com o nome. */
function acaoDe(item: HorarioDoDia) {
  const pet = props.dia.pet(item.petId)?.nome ?? ''

  return item.status === 'em-atendimento'
    ? t('clinico.meuDia.continuarCom', { pet })
    : t('clinico.meuDia.atenderCom', { pet })
}

const ICONE_DO_TOM = { risco: PhWarningOctagon, atencao: PhWarning, neutro: PhInfo }

/* ------------------------------------------------------------------------------ a triagem */

/** Quem está com a gaveta da triagem aberta (fica o mesmo enquanto o Meu dia relê). */
const naTriagem = ref<{
  id: string
  nome: string
  pacienteId: string | null
  recado: string
} | null>(null)
const gavetaDaTriagem = ref(false)

function abrirTriagem(item: HorarioDoDia) {
  naTriagem.value = {
    id: item.id,
    nome: props.dia.pet(item.petId)?.nome ?? '',
    pacienteId: item.petId,
    recado: '',
  }
  gavetaDaTriagem.value = true
}

/* ---------------------------------------------------------------------- a emergência avulsa */

const gavetaDaEmergencia = ref(false)
/** Quem marca horário abre a emergência (a API pede `agenda.escrever`), só na clínica de verdade. */
const podeAbrirEmergencia = computed(() => Boolean(props.dia.triagem) && podeMarcar.value)
/** A emergência que acabou de abrir: a gaveta dela espera a da emergência terminar de fechar. */
let emergenciaCriada: EmergenciaCriada | null = null
/** "Emergência" com a triagem aberta: a gaveta da emergência espera a da triagem fechar. */
let emergenciaEsperando = false

function abrirEmergencia() {
  if (gavetaDaTriagem.value) {
    emergenciaEsperando = true
    gavetaDaTriagem.value = false
    return
  }
  gavetaDaEmergencia.value = true
}

function aoFecharTriagem() {
  if (!emergenciaEsperando) return
  emergenciaEsperando = false
  gavetaDaEmergencia.value = true
}

function aoCriarEmergencia(criada: EmergenciaCriada) {
  emergenciaCriada = criada
  void props.dia.carregar()
}

function aoFecharEmergencia() {
  const criada = emergenciaCriada
  emergenciaCriada = null
  if (!criada) return
  const doHorario = criada.agendamento.agendamentos.find((a) => a.id === criada.id)
  naTriagem.value = {
    id: criada.id,
    nome: doHorario?.paciente.nome ?? '',
    pacienteId: criada.pacienteId,
    recado: criada.tipoCriado
      ? `${t('triagem.emergencia.feita')} ${t('triagem.emergencia.tipoCriado')}`
      : t('triagem.emergencia.feita'),
  }
  gavetaDaTriagem.value = true
}

/*
 * O aviso do sino (TRIAGEM_EMERGENCIA_NA_SALA) abre `?triagem=<agendamento>`: depois que o dia chega,
 * a triagem daquele horário abre em foco, e a busca sai do endereço (recarregar não reabre).
 */
const route = useRoute()
const router = useRouter()

watch(
  () => [route.query.triagem, props.dia.carregando, Boolean(props.dia.triagem)] as const,
  ([alvo, carregando, comTriagem]) => {
    if (typeof alvo !== 'string' || !alvo || carregando || !comTriagem) return
    const item = [...props.dia.naRecepcao, ...props.dia.emConsulta, ...props.dia.aSeguir].find(
      (horario) => horario.id === alvo,
    )
    naTriagem.value = {
      id: alvo,
      nome: item ? (props.dia.pet(item.petId)?.nome ?? '') : '',
      pacienteId: item?.petId ?? null,
      recado: '',
    }
    gavetaDaTriagem.value = true
    const resto = { ...route.query }
    delete resto.triagem
    void router.replace({ query: resto })
  },
  { immediate: true },
)

/** A triagem que vale mostrar: só de quem está na sala de espera. */
function triagemDe(item: HorarioDoDia) {
  return item.status === 'aguardando' ? (item.triagem ?? null) : null
}

/** "Minha agenda" ou "Clínica" (só na clínica de verdade, e só para quem tem ficha). */
const opcoesDeEscopo = computed(() => [
  { valor: 'PROFISSIONAL', rotulo: t('clinico.meuDia.escopo.minha') },
  { valor: 'CLINICA', rotulo: t('clinico.meuDia.escopo.clinica') },
])
</script>

<template>
  <UiPagina
    class="app-pj"
    :carregando="dia.carregando"
    :erro="dia.erro"
    bloquear-se-suspenso
    @tentar-de-novo="dia.carregar"
  >
    <!--
      Na faixa do app (a do `UiPagina`), dois cartões brancos em vez do cartão do título. O resumo
      vem primeiro no documento (é o título da página), mas fica à direita na tela larga; o
      paciente da vez, à esquerda, é onde a mão vai.
    -->
    <template #destaque>
      <div class="destaque">
        <!--
          A faixa aparece antes dos dados (é do `UiPagina`, que só troca o corpo pelo "Carregando").
          Sem isto ela dizia "Nada parado" e três zeros até o dia chegar: os dois cartões ficam
          em esqueleto, na mesma forma, e a troca não pula.
        -->
        <div v-if="dia.carregando" class="destaque__miolo" aria-hidden="true">
          <div class="cartao resumo cartao--esqueleto">
            <Skeleton width="70%" height="1.4rem" border-radius="8px" />
            <Skeleton width="40%" height="0.9rem" border-radius="6px" />
            <Skeleton height="3.6rem" border-radius="16px" />
          </div>
          <div class="cartao paciente cartao--esqueleto">
            <Skeleton shape="circle" size="3.5rem" />
            <Skeleton width="60%" height="0.9rem" border-radius="6px" />
            <Skeleton width="12rem" height="3rem" border-radius="16px" />
          </div>
        </div>

        <div v-else class="destaque__miolo">
          <!--
            O resumo do dia, de cima para baixo e sem vão: a frase, a data, o andamento numa barra e
            os três números numa fileira. A altura sobra no meio, não num canto vazio.
          -->
          <section class="cartao resumo" aria-labelledby="foco-resumo">
            <div class="resumo__textos">
              <h1 id="foco-resumo">{{ dia.fraseDoResumo }}</h1>
              <p>{{ dia.dataDeHoje }}</p>
            </div>

            <!--
              O escopo do dia e a emergência avulsa (PJ-0S45CJ): no alto, à mão nas duas larguras. O
              animal entra na sala de espera com o sinal, e a equipe clínica é avisada na hora.
            -->
            <div v-if="dia.escopo || podeAbrirEmergencia" class="resumo__acoes">
              <SelectButton
                v-if="dia.escopo"
                class="resumo__escopo"
                size="small"
                :model-value="dia.escopo.atual"
                :options="opcoesDeEscopo"
                option-label="rotulo"
                option-value="valor"
                :allow-empty="false"
                :aria-label="t('clinico.meuDia.escopo.rotulo')"
                @update:model-value="
                  (valor: 'PROFISSIONAL' | 'CLINICA') => dia.escopo?.trocar(valor)
                "
              />
              <Button
                v-if="podeAbrirEmergencia"
                class="resumo__emergencia"
                size="small"
                severity="danger"
                outlined
                icon="ph ph-siren"
                :label="t('triagem.emergencia.botao')"
                data-emergencia
                @click="abrirEmergencia"
              />
            </div>

            <div v-if="dia.progressoDoDia.total" class="resumo__andamento">
              <span class="resumo__barra" aria-hidden="true">
                <span
                  :style="{
                    width: `${(dia.progressoDoDia.feitos / dia.progressoDoDia.total) * 100}%`,
                  }"
                />
              </span>
              <span>{{ dia.andamentoDoDia }}</span>
            </div>

            <ul class="numeros" :aria-label="t('clinico.meuDia.abertura.indicadores')">
              <li v-for="numero in numeros" :key="numero.id">
                <!--
                  Botão de verdade: fundo cheio, a seta de ir na ponta e o mesmo hover dos botões do
                  app. Como placa de número solta, ninguém via que levava a algum lugar (03/11).
                -->
                <RouterLink class="numero" :to="numero.to ?? '/clinica/agenda'">
                  <span class="numero__icone" aria-hidden="true"><i :class="numero.icone" /></span>
                  <span
                    v-if="numero.tom"
                    class="numero__ponto"
                    :class="`numero__ponto--${numero.tom}`"
                    aria-hidden="true"
                  />
                  <span class="numero__textos">
                    <strong>{{ numero.valor }}</strong>
                    <span class="numero__rotulo">{{ numero.rotulo }}</span>
                  </span>
                  <i class="ph ph-caret-right numero__seta" aria-hidden="true" />
                </RouterLink>
              </li>
            </ul>
          </section>

          <!--
            Os pacientes em sala, um cartão por vez. Os rostos no pé do cartão são a paginação: dizem
            quem mais está lá dentro e levam até ele; as setas andam em roda. Sem passar sozinho:
            tela de trabalho não troca o que a pessoa está lendo. No tablet, arrastar também passa.
          -->
          <section
            v-if="atual"
            class="paciente carrossel"
            :aria-label="t('clinico.meuDia.carrossel.grupo')"
            @pointerdown="comecarArraste"
            @pointerup="terminarArraste"
            @pointercancel="cancelarArraste"
          >
            <Transition :name="`troca-${direcao}`" mode="out-in" @enter="focarControle">
              <article :key="atual.id" class="cartao" :aria-labelledby="`foco-agora-${atual.id}`">
                <div class="cartao__quem">
                  <span class="cartao__rosto">
                    <PetAvatar
                      :nome="dia.pet(atual.petId)?.nome ?? ''"
                      :iniciais="dia.pet(atual.petId)?.iniciais ?? ''"
                      :especie="dia.pet(atual.petId)?.especie ?? null"
                      :foto-url="dia.pet(atual.petId)?.fotoUrl ?? ''"
                      tamanho="lg"
                    />
                  </span>
                  <div class="cartao__nome">
                    <h2 :id="`foco-agora-${atual.id}`">{{ dia.pet(atual.petId)?.nome }}</h2>
                    <p v-if="dia.pet(atual.petId) && dia.linhaDoPaciente(dia.pet(atual.petId)!)">
                      {{ dia.linhaDoPaciente(dia.pet(atual.petId)!) }}
                    </p>
                  </div>
                  <span class="cartao__estado">
                    <i class="ph ph-clock" aria-hidden="true" />
                    {{ estadoDe(atual) }}
                  </span>
                </div>

                <!--
                  O atendimento numa linha só: serviço, quem atende e a sala. O tutor e a equipe
                  inteira da cirurgia saíram daqui; moram no prontuário, a um clique.
                -->
                <p class="cartao__fato" :title="dia.linhaDoAtendimento(atual)">
                  <i class="ph ph-stethoscope" aria-hidden="true" />
                  <span>{{ dia.linhaCurtaDoAtendimento(atual) }}</span>
                </p>

                <!-- A triagem de quem espera: a cor (ou o que falta) e a queixa, numa linha cada. -->
                <template v-if="triagemDe(atual)">
                  <p
                    v-if="
                      triagemDe(atual)!.cor ||
                      triagemDe(atual)!.faltaClassificar ||
                      triagemDe(atual)!.faltaReavaliar ||
                      triagemDe(atual)!.acimaDoAlvo
                    "
                    class="cartao__triagem"
                  >
                    <CorDaTriagem
                      v-if="triagemDe(atual)!.cor"
                      :cor="triagemDe(atual)!.cor!"
                      completo
                    />
                    <span
                      v-if="triagemDe(atual)!.faltaClassificar"
                      class="ui-selo ui-selo--atencao"
                    >
                      <i class="ph ph-siren" aria-hidden="true" />
                      {{ t('triagem.horario.faltaTriar') }}
                    </span>
                    <span v-if="triagemDe(atual)!.faltaReavaliar" class="ui-selo ui-selo--atencao">
                      <i class="ph ph-arrow-counter-clockwise" aria-hidden="true" />
                      {{ t('triagem.horario.faltaReavaliar') }}
                    </span>
                    <span v-if="triagemDe(atual)!.acimaDoAlvo" class="ui-selo ui-selo--atencao">
                      <i class="ph ph-hourglass-high" aria-hidden="true" />
                      {{ t('triagem.horario.cor.acimaDaMeta') }}
                    </span>
                  </p>
                  <p v-if="triagemDe(atual)!.queixa" class="cartao__fato">
                    <i class="ph ph-chat-text" aria-hidden="true" />
                    <span>{{ triagemDe(atual)!.queixa }}</span>
                  </p>
                </template>

                <!-- O alerta em selo pastel: é a única coisa do cartão que não pode sumir. -->
                <ul
                  v-if="dia.alertasRelevantes(dia.pet(atual.petId)).length"
                  class="cartao__alertas"
                >
                  <li
                    v-for="alerta in dia.alertasRelevantes(dia.pet(atual.petId))"
                    :key="alerta.id"
                    class="cartao__alerta"
                    :class="`cartao__alerta--${alerta.severidade}`"
                  >
                    <i class="ph ph-warning" aria-hidden="true" />
                    {{ dia.textoDoAlerta(alerta) }}
                  </li>
                </ul>

                <div class="cartao__acoes">
                  <Button
                    type="button"
                    class="cartao__principal"
                    icon="ph ph-stethoscope"
                    :label="acaoCurtaDe(atual)"
                    :aria-label="acaoDe(atual)"
                    @click="dia.abrirProntuario(atual)"
                  />
                  <Button
                    v-if="dia.triagem && atual.status === 'aguardando'"
                    type="button"
                    severity="secondary"
                    class="cartao__triagem-botao"
                    icon="ph ph-traffic-signal"
                    :label="t('triagem.fila.botao')"
                    :aria-label="
                      t('triagem.fila.botaoDe', { pet: dia.pet(atual.petId)?.nome ?? '' })
                    "
                    data-abrir-triagem
                    @click="abrirTriagem(atual)"
                  />
                  <RouterLink class="cartao__secundario" :to="dia.rotaDoResumo(atual)">
                    <i class="ph ph-notepad" aria-hidden="true" />
                    {{ t('clinico.resumoDoPaciente.verResumo') }}
                  </RouterLink>

                  <!--
                    Os rostos de quem está na sala são a paginação: dizem quem mais está lá dentro
                    e levam até ele; as setas andam em roda. Sem passar sozinho.
                  -->
                  <div v-if="noCartao.length > 1" class="carrossel__paginas">
                    <Button
                      type="button"
                      text
                      rounded
                      class="carrossel__seta"
                      icon="ph ph-caret-left"
                      data-controle="anterior"
                      :aria-label="t('clinico.meuDia.carrossel.anterior')"
                      @click="irPara(pagina - 1, 'anterior')"
                    />
                    <Button
                      v-for="(outro, posicao) in noCartao"
                      :key="outro.id"
                      type="button"
                      text
                      rounded
                      class="carrossel__rosto"
                      :class="{ 'carrossel__rosto--atual': posicao === pagina }"
                      :aria-label="
                        t('clinico.meuDia.carrossel.ver', { pet: dia.pet(outro.petId)?.nome })
                      "
                      :aria-current="posicao === pagina || undefined"
                      :data-controle="`rosto-${posicao}`"
                      @click="irPara(posicao, `rosto-${posicao}`)"
                    >
                      <PetAvatar
                        :nome="dia.pet(outro.petId)?.nome ?? ''"
                        :iniciais="dia.pet(outro.petId)?.iniciais ?? ''"
                        :especie="dia.pet(outro.petId)?.especie ?? null"
                        :foto-url="dia.pet(outro.petId)?.fotoUrl ?? ''"
                        tamanho="sm"
                      />
                    </Button>
                    <Button
                      type="button"
                      text
                      rounded
                      class="carrossel__seta"
                      icon="ph ph-caret-right"
                      data-controle="proximo"
                      :aria-label="t('clinico.meuDia.carrossel.proximo')"
                      @click="irPara(pagina + 1, 'proximo')"
                    />
                  </div>
                </div>
              </article>
            </Transition>

            <p v-if="noCartao.length > 1" class="so-leitor" aria-live="polite">
              {{
                t('clinico.meuDia.carrossel.posicao', { atual: pagina + 1, total: noCartao.length })
              }}
            </p>
          </section>

          <article v-else class="cartao paciente cartao--vazio" aria-labelledby="foco-ninguem">
            <span class="vazio-hero__icone" aria-hidden="true"
              ><i class="ph ph-sun-horizon"
            /></span>
            <span class="vazio-hero__texto">
              <strong id="foco-ninguem">{{ t('clinico.meuDia.vazio.heroTitulo') }}</strong>
              <span>{{ t('clinico.meuDia.vazio.heroTexto') }}</span>
            </span>
            <span class="vazio-hero__acoes">
              <Button
                v-if="podeMarcar"
                :as="RouterLink"
                :to="{ path: '/clinica/agenda', query: { novo: '1' } }"
                icon="ph ph-calendar-plus"
                :label="t('clinico.meuDia.vazio.marcar')"
              />
              <Button
                :as="RouterLink"
                to="/clinica/agenda"
                severity="secondary"
                outlined
                icon="ph ph-calendar-dots"
                :label="t('clinico.meuDia.vazio.abrirAgenda')"
              />
            </span>
          </article>
        </div>
      </div>
    </template>

    <!--
      A largura que decide uma ou duas colunas é a do corpo, não a da janela: com a gaveta da triagem
      aberta, a página encolhe e a fila não pode ficar espremida embaixo do painel.
    -->
    <div class="corpo-largura">
      <div class="corpo" :class="{ 'corpo--com-gaveta': gavetaDaTriagem || gavetaDaEmergencia }">
        <!-- A fila: recepção e depois horários, de ponta a ponta, sem caixa. -->
        <section class="secao" data-tour="meu-dia-lista" aria-labelledby="foco-fila">
          <header class="secao__cabeca">
            <h2 id="foco-fila">{{ t('clinico.meuDia.fila') }}</h2>
            <span v-if="fila.length" class="contagem">{{ fila.length }}</span>
            <RouterLink class="secao__acao" to="/clinica/agenda">
              {{ t('clinico.fila.aceite.verNaAgenda') }}
              <i class="ph ph-caret-right" aria-hidden="true" />
            </RouterLink>
          </header>

          <ul v-if="fila.length" class="lista">
            <li
              v-for="{ item, estado } in filaVisivel"
              :key="item.id"
              class="linha"
              :class="`linha--${estado}`"
            >
              <RouterLink
                class="linha__toque"
                :to="estado === 'espera' ? dia.rotaDoProntuario(item) : dia.focoNaAgenda(item.id)"
              >
                <PetAvatar
                  :nome="dia.pet(item.petId)?.nome ?? ''"
                  :iniciais="dia.pet(item.petId)?.iniciais ?? ''"
                  :especie="dia.pet(item.petId)?.especie ?? null"
                  :foto-url="dia.pet(item.petId)?.fotoUrl ?? ''"
                  tamanho="md"
                />
                <span class="linha__texto">
                  <span class="linha__nome">
                    <strong>{{ dia.pet(item.petId)?.nome }}</strong>
                    <span
                      v-for="selo in alertasDe(item).selos"
                      :key="selo.id"
                      class="selo-alerta"
                      :class="`selo-alerta--${selo.severidade}`"
                      :title="selo.texto"
                      aria-hidden="true"
                    >
                      <i class="ph ph-warning" />
                      {{ selo.rotulo }}
                    </span>
                    <span
                      v-if="alertasDe(item).resto"
                      class="selo-alerta selo-alerta--resto"
                      :title="alertasDe(item).completo"
                      aria-hidden="true"
                    >
                      +{{ alertasDe(item).resto }}
                    </span>
                    <span v-if="alertasDe(item).completo" class="so-leitor">{{
                      alertasDe(item).completo
                    }}</span>
                    <template v-if="triagemDe(item)">
                      <CorDaTriagem v-if="triagemDe(item)!.cor" :cor="triagemDe(item)!.cor!" />
                      <span
                        v-if="triagemDe(item)!.faltaClassificar"
                        class="ui-selo ui-selo--atencao"
                      >
                        <i class="ph ph-siren" aria-hidden="true" />
                        {{ t('triagem.horario.faltaTriar') }}
                      </span>
                      <span v-if="triagemDe(item)!.faltaReavaliar" class="ui-selo ui-selo--atencao">
                        <i class="ph ph-arrow-counter-clockwise" aria-hidden="true" />
                        {{ t('triagem.horario.faltaReavaliar') }}
                      </span>
                      <span v-if="triagemDe(item)!.cadastroRapido" class="ui-selo">
                        <i class="ph ph-user-circle-dashed" aria-hidden="true" />
                        {{ t('triagem.fila.cadastroRapido') }}
                      </span>
                    </template>
                  </span>
                  <span>{{ dia.linhaDoAtendimento(item) }}</span>
                  <span v-if="triagemDe(item)?.queixa" class="linha__queixa">
                    <i class="ph ph-chat-text" aria-hidden="true" />
                    {{ triagemDe(item)!.queixa }}
                  </span>
                </span>

                <span
                  v-if="estado === 'espera'"
                  class="pilula-fria"
                  :class="{ 'pilula-fria--acima': triagemDe(item)?.acimaDoAlvo }"
                  :title="
                    triagemDe(item)?.acimaDoAlvo ? t('triagem.horario.cor.acimaDaMeta') : undefined
                  "
                >
                  <i
                    v-if="triagemDe(item)?.acimaDoAlvo"
                    class="ph ph-hourglass-high"
                    :aria-label="t('triagem.horario.cor.acimaDaMeta')"
                    role="img"
                  />
                  {{ tempoDesde(item.chegadaEm, 'espera') }}
                </span>
                <!-- A hora no quadradinho em véu, como a lista de consultas da home do app. -->
                <span v-else class="linha__hora" :title="formato.status(item.status)">
                  {{ horaDoHorario(item.inicio) }}
                  <i
                    v-if="item.status === 'confirmado'"
                    class="ph ph-check"
                    :aria-label="formato.status(item.status)"
                  />
                </span>
              </RouterLink>

              <span v-if="estado === 'espera'" class="linha__acoes">
                <Button
                  v-if="dia.triagem"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  class="linha__triagem"
                  icon="ph ph-traffic-signal"
                  :label="t('triagem.fila.botao')"
                  :aria-label="t('triagem.fila.botaoDe', { pet: dia.pet(item.petId)?.nome ?? '' })"
                  data-abrir-triagem
                  @click="abrirTriagem(item)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  class="linha__chamar"
                  icon="ph ph-door-open"
                  :label="t('clinico.hoje.chamar')"
                  @click="dia.abrirProntuario(item)"
                />
              </span>
            </li>
          </ul>
          <UiVazioIlustrado
            v-else
            icone="ph ph-users-three"
            :titulo="t('clinico.meuDia.vazio.filaTitulo')"
            :texto="t('clinico.meuDia.vazio.filaTexto')"
            :guia-titulo="t('clinico.meuDia.vazio.guiaTitulo')"
            :passos="passosDaFila"
          />

          <Button
            v-if="filaEscondida > 0"
            type="button"
            class="mais"
            text
            :icon="filaAberta ? 'ph ph-caret-up' : 'ph ph-caret-down'"
            :label="
              filaAberta
                ? t('clinico.meuDia.pauta.mostrarMenos')
                : t('clinico.meuDia.pauta.mostrarMais', { total: filaEscondida })
            "
            :aria-expanded="filaAberta"
            @click="filaAberta = !filaAberta"
          />
        </section>

        <!-- O que pede ação: um painel em véu, o único bloco com fundo da tela. -->
        <aside class="secao lado" aria-labelledby="foco-pendencias">
          <header class="secao__cabeca">
            <h2 id="foco-pendencias">{{ t('inicio.pauta.titulo') }}</h2>
            <span v-if="dia.linhasDaPauta.length" class="contagem">
              {{ dia.linhasDaPauta.length }}
            </span>
          </header>

          <div class="painel">
            <!-- Bloco que passou do tempo de leitura: só ele falta, o resto da tela vale. -->
            <p v-if="dia.falhas?.length" class="falhou" role="status">
              <i class="ph ph-cloud-slash" aria-hidden="true" />
              <span>{{ t('clinico.meuDia.falhou', { blocos: dia.falhas.join(', ') }) }}</span>
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                :label="t('clinico.meuDia.tentarDeNovo')"
                @click="dia.carregar"
              />
            </p>
            <ul v-if="dia.linhasDaPauta.length" class="lista">
              <li v-for="linha in pendenciasVisiveis" :key="linha.id" class="linha">
                <RouterLink class="linha__toque" :to="linha.to">
                  <span class="icone-veu" :class="`icone-veu--${linha.tom}`" aria-hidden="true">
                    <component :is="ICONE_DO_TOM[linha.tom]" :size="22" weight="duotone" />
                  </span>
                  <span class="linha__texto">
                    <strong>
                      <span class="so-leitor">{{ t(`inicio.pauta.gravidade.${linha.tom}`) }}:</span>
                      {{ linha.frase }}
                    </strong>
                    <span class="linha__duas">
                      {{ [linha.detalhe, linha.onde].filter(Boolean).join(' · ') }}
                    </span>
                  </span>
                  <i class="ph ph-caret-right linha__seta" aria-hidden="true" />
                </RouterLink>
              </li>
            </ul>
            <p v-else class="calmo">
              <span class="icone-veu icone-veu--ok" aria-hidden="true">
                <i class="ph ph-check-circle" />
              </span>
              <span class="linha__texto">
                <strong>{{ t('clinico.meuDia.vazio.pautaTitulo') }}</strong>
                <span class="linha__duas">{{ t('clinico.meuDia.vazio.pautaTexto') }}</span>
              </span>
            </p>

            <Button
              v-if="pendenciasEscondidas > 0"
              type="button"
              class="mais"
              text
              :icon="pendenciasAbertas ? 'ph ph-caret-up' : 'ph ph-caret-down'"
              :label="
                pendenciasAbertas
                  ? t('clinico.meuDia.pauta.mostrarMenos')
                  : t('clinico.meuDia.pauta.mostrarMais', { total: pendenciasEscondidas })
              "
              :aria-expanded="pendenciasAbertas"
              @click="pendenciasAbertas = !pendenciasAbertas"
            />
          </div>

          <!-- Com ninguém na fila, o que dá para adiantar enquanto o dia está calmo. -->
          <section
            v-if="!fila.length && atalhos.length"
            class="adiantar"
            aria-labelledby="foco-adiantar"
          >
            <h3 id="foco-adiantar" class="adiantar__titulo">
              {{ t('clinico.meuDia.vazio.adiantar.titulo') }}
            </h3>
            <ul class="lista painel">
              <li v-for="atalho in atalhos" :key="atalho.id" class="linha">
                <RouterLink class="linha__toque" :to="atalho.to">
                  <span class="icone-veu" aria-hidden="true"><i :class="atalho.icone" /></span>
                  <span class="linha__texto">
                    <strong>{{ atalho.rotulo }}</strong>
                    <span class="linha__duas">{{ atalho.dica }}</span>
                  </span>
                  <i class="ph ph-caret-right linha__seta" aria-hidden="true" />
                </RouterLink>
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </div>

    <template #sempre>
      <slot name="sempre" />
    </template>

    <TriagemGaveta
      v-if="dia.triagem"
      v-model:visible="gavetaDaTriagem"
      :agendamento-id="naTriagem?.id ?? null"
      :nome="naTriagem?.nome ?? ''"
      :paciente-id="naTriagem?.pacienteId ?? null"
      :recado="naTriagem?.recado ?? ''"
      :fuso="dia.triagem.fuso"
      @mudou="dia.carregar"
      @fechou="aoFecharTriagem"
    />
    <EmergenciaGaveta
      v-if="podeAbrirEmergencia"
      v-model:visible="gavetaDaEmergencia"
      @criada="aoCriarEmergencia"
      @fechou="aoFecharEmergencia"
    />
  </UiPagina>
</template>

<style scoped>
/* Os botões do app moram no tema (`moldura-app.css`); aqui só o tamanho dos pequenos. */
.app-pj {
  /* Readex nos números também, como no app. */
  --font-dados: var(--font-texto);

  color: var(--app-tinta);
  font-family: var(--font-texto);
}

.app-pj .p-button {
  min-height: 44px;
  border-width: 0;
}

.app-pj .p-button.p-button-sm {
  min-height: 38px;
  border-radius: 12px;
}

/* O contornado precisa do contorno: sem ele, num cartão branco, virava texto solto. */
.app-pj .p-button.p-button-outlined {
  border-width: 1px;
  border-color: var(--linha-media);
}

/* ------------------------------------------------------------------------------ destaque */

/* A faixa (cor, desenhos, cantos) é a do `UiPagina`: aqui só o miolo dela. */
.destaque {
  min-width: 0;
}

/* Os dois cartões lado a lado e da mesma altura: o paciente à esquerda, o resumo à direita. */
.destaque__miolo {
  display: grid;
  align-items: stretch;
  gap: 18px;
  grid-template-areas: 'paciente resumo';
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
}

.paciente {
  grid-area: paciente;
}

.resumo {
  grid-area: resumo;
}

/*
 * O resumo do dia, em coluna: a frase e a data, o andamento, os números. Juntos e no meio do
 * cartão: quando o paciente ao lado é mais alto, a sobra vira margem igual em cima e embaixo, nunca
 * um vão entre os blocos nem um canto vazio.
 */
.resumo.resumo {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 16px;
  container-type: inline-size;
  container-name: resumo;
}

/* Nenhum bloco do resumo encolhe: o cartão cresce, nunca um bloco por cima do outro. */
.resumo.resumo > * {
  flex-shrink: 0;
}

/*
 * Resumo estreito (os dois cartões lado a lado num notebook): o ícone do botão sai e o lugar fica
 * para o rótulo numa linha e a seta de ir. O ícone é enfeite; a seta é o que diz que é botão.
 */
@container resumo (max-width: 540px) {
  /* Com o `.numeros` na frente: a regra base do botão vem depois no arquivo e ganharia pela ordem. */
  .numeros .numero__icone {
    display: none;
  }

  .numeros .numero {
    padding-inline: 14px 10px;
  }
}

.resumo__textos {
  display: grid;
  min-width: 0;
  gap: 4px;
}

.resumo__textos h1 {
  margin: 0;
  color: var(--app-tinta);
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.4px;
  line-height: 1.25;
  text-wrap: balance;
}

.resumo__textos p {
  margin: 0;
  color: var(--app-texto-2);
  font-size: 14.5px;
  line-height: 1.4;
}

.resumo__acoes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.resumo__escopo {
  align-self: flex-start;
  justify-self: start;
  width: auto;
}

.resumo__emergencia {
  margin-inline-start: auto;
}

/* Um bloco do painel não veio (a leitura passou do tempo): a frase e o tentar de novo, no topo. */
.falhou {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  margin: 0 0 12px;
  color: var(--app-texto-2);
  font-size: 14px;
}

.falhou i {
  font-size: 18px;
}

/* O andamento do dia: a barra fina na sálvia e a frase ao lado, numa linha. */
.resumo__andamento {
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--app-tinta);
  font-size: 14px;
  font-weight: 600;
}

.resumo__barra {
  display: block;
  overflow: hidden;
  width: 120px;
  height: 8px;
  flex: none;
  border-radius: 999px;
  background: var(--app-veu-forte);
}

.resumo__barra span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--app-salvia);
}

/* Os números numa fileira que ocupa a largura do cartão: ícone ao lado do valor, baixos. */
.numeros {
  display: grid;
  gap: 8px;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 0;
  padding: 0;
  list-style: none;
}

.numeros li {
  display: flex;
  min-width: 0;
}

/*
 * O número é um botão: fundo cheio (o véu forte, o mesmo dos botões de apoio do app), a seta de ir
 * na ponta, e o hover escurece e empurra a seta. Antes, em véu claro e sem seta, lia como placa.
 */
.numero {
  position: relative;
  display: flex;
  min-width: 0;
  min-height: 60px;
  flex: 1;
  align-items: center;
  gap: 10px;
  padding: 10px;
  border-radius: 16px;
  background: var(--app-veu-forte);
  color: var(--app-tinta);
  cursor: pointer;
  text-decoration: none;
  transition: background-color 150ms ease-out;
}

.numero:hover {
  background: var(--app-regua);
}

.numero:active {
  background: color-mix(in oklab, var(--app-regua) 80%, var(--app-salvia));
}

.numero:focus-visible {
  outline: 2px solid var(--app-salvia-texto);
  outline-offset: 2px;
}

.numero__icone {
  position: relative;
  display: grid;
  width: 34px;
  height: 34px;
  flex: none;
  place-items: center;
  border-radius: 11px;
  background: var(--app-cartao);
  color: var(--app-salvia-texto);
  font-size: 18px;
}

.numero__seta {
  flex: none;
  margin-inline-start: auto;
  color: var(--app-salvia-texto);
  font-size: 15px;
  transition: translate 150ms ease-out;
}

.numero:hover .numero__seta {
  translate: 2px 0;
}

[dir='rtl'] .numero__seta {
  scale: -1 1;
}

.numero__textos {
  display: grid;
  min-width: 0;
}

.numero strong {
  font-size: 22px;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  line-height: 1.1;
}

/*
 * O rótulo quebra em vez de cortar: com três números lado a lado no cartão do resumo, "Na
 * recepção" e "Em consulta" viravam "Na recepç…" e "Em consu…" já em 1440.
 */
.numero .numero__rotulo {
  color: var(--app-texto-2);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.25;
  overflow-wrap: break-word;
}

/*
 * Número que é alerta: um ponto no canto do botão, na cor do estado (o rótulo diz o que é). No
 * canto do botão, e não do ícone: no resumo estreito o ícone sai e o ponto fica.
 */
.numero .numero__ponto {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--app-tinta);
}

[dir='rtl'] .numero .numero__ponto {
  right: auto;
  left: 8px;
}

.numero .numero__ponto--risco {
  background: var(--risco-tinta);
}

/* O paciente da vez: papel branco dentro do destaque, com a tinta do app. */
.cartao {
  display: grid;
  gap: 14px;
  margin: 0;
  padding: 20px 22px;
  border-radius: 22px;
  background: var(--app-cartao);
  color: var(--app-tinta);
}

/*
 * O destaque sem ninguém: o ícone no véu, o recado e as duas ações, de cima para baixo e alinhados
 * à esquerda, como o cartão do paciente que ele substitui.
 */
.cartao--vazio {
  align-content: center;
  justify-items: start;
  gap: 14px;
}

.vazio-hero__icone {
  display: grid;
  width: 48px;
  height: 48px;
  place-items: center;
  border-radius: 15px;
  background: var(--app-veu-forte);
  color: var(--app-salvia-texto);
  font-size: 26px;
}

.vazio-hero__texto {
  display: grid;
  gap: 4px;
}

.vazio-hero__texto strong {
  font-size: 18px;
  font-weight: 700;
}

.vazio-hero__texto span {
  max-width: 46ch;
  color: var(--app-texto-2);
  font-size: 14.5px;
  line-height: 1.45;
}

.vazio-hero__acoes {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.cartao--esqueleto {
  min-height: 210px;
  align-content: center;
}

/* O nome numa linha só (nome longo corta), a idade embaixo e o tempo de sala à direita. */
.cartao__quem {
  display: flex;
  align-items: center;
  gap: 14px;
}

.cartao__rosto {
  display: grid;
  flex: none;
  padding: 3px;
  border-radius: 50%;
  background: var(--app-veu-forte);
}

.cartao__nome {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 2px;
}

.cartao__nome h2,
.cartao__nome p {
  overflow: hidden;
  margin: 0;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cartao__nome h2 {
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.4px;
  line-height: 1.2;
}

.cartao__nome p {
  color: var(--app-texto-2);
  font-size: 14px;
}

.cartao__estado {
  display: inline-flex;
  min-height: 32px;
  flex: none;
  align-items: center;
  gap: 7px;
  padding: 0 13px;
  border-radius: 999px;
  background: var(--app-veu-forte);
  color: var(--app-salvia-texto);
  font-size: 13.5px;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  white-space: nowrap;
}

/* O atendimento: uma linha de texto com ícone, que corta antes de quebrar. */
.cartao__fato {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 7px;
  margin: 0;
  color: var(--app-texto-2);
  font-size: 14px;
}

.cartao__fato i {
  flex: none;
  color: var(--app-salvia-texto);
  font-size: 16px;
}

.cartao__fato span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cartao__alertas {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

/*
 * O alerta do paciente aberto, com o texto inteiro. As mesmas cores dos selos da fila (a regra do
 * app): atenção é marinho sobre cinza frio, risco é o véu rosado. Até 03/11 ficava em pêssego, e a
 * tela tinha duas cores para o mesmo alerta.
 */
.cartao__alerta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 3px 12px;
  border-radius: 999px;
  background: var(--app-fria);
  color: var(--app-tinta);
  font-size: 13.5px;
  font-weight: 700;
}

.cartao__alerta--risco {
  background: var(--app-risco-veu);
  color: var(--app-risco);
}

.cartao__acoes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

/* A ação principal é o botão cheio do app; a de apoio, o mesmo tamanho em véu. */
.app-pj .cartao__principal {
  min-height: 48px;
  padding-inline: 20px;
  font-size: 15px;
}

.cartao__secundario {
  display: inline-flex;
  min-height: 48px;
  flex: none;
  align-items: center;
  gap: 8px;
  padding: 0 18px;
  border-radius: 16px;
  background: var(--app-veu);
  color: var(--app-salvia-texto);
  font-size: 15px;
  font-weight: 700;
  text-decoration: none;
  transition: background-color 150ms ease-out;
}

.cartao__secundario:hover {
  background: var(--app-veu-forte);
}

.cartao__secundario:focus-visible {
  outline: 2px solid var(--app-tinta);
  outline-offset: 2px;
}

.cartao__secundario i {
  font-size: 18px;
}

/* -------------------------------------------------------------------------- carrossel */

/*
 * Só o paciente aberto existe: a altura é a dele, e ao lado do resumo o cartão estica até a altura
 * da fileira, com a pouca sobra antes das ações. `pan-y`: o arraste lateral é do cartão (passa de
 * paciente), o vertical continua rolando a página.
 */
.carrossel {
  display: flex;
  min-width: 0;
  flex-direction: column;
  touch-action: pan-y;
}

.carrossel .cartao {
  display: flex;
  flex: 1;
  flex-direction: column;
}

.carrossel .cartao__acoes {
  margin-top: auto;
}

/*
 * A troca de paciente: o cartão novo entra pelo lado para onde se andou, em 180 ms. O que sai some
 * na hora; dois cartões ao mesmo tempo faziam o destaque pular.
 */
.troca-avanca-enter-active,
.troca-volta-enter-active {
  transition:
    opacity 180ms ease-out,
    transform 180ms ease-out;
}

.troca-avanca-enter-from {
  opacity: 0;
  transform: translateX(12px);
}

.troca-volta-enter-from {
  opacity: 0;
  transform: translateX(-12px);
}

[dir='rtl'] .troca-avanca-enter-from {
  transform: translateX(-12px);
}

[dir='rtl'] .troca-volta-enter-from {
  transform: translateX(12px);
}

/* Os rostos de quem está na sala, no canto do pé: a paginação diz quem mais está lá dentro. */
.carrossel__paginas {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-inline-start: auto;
}

.app-pj .carrossel__seta {
  width: 36px;
  min-height: 36px;
  height: 36px;
  color: var(--app-salvia-texto);
}

.app-pj .carrossel__rosto {
  width: 40px;
  min-height: 40px;
  height: 40px;
  padding: 0;
  opacity: 0.55;
  transition: opacity 150ms ease-out;
}

.app-pj .carrossel__rosto:hover {
  opacity: 0.85;
}

/* O rosto aberto: inteiro e com o anel na cor do perfil (a forma marca, não só a cor). */
.app-pj .carrossel__rosto--atual,
.app-pj .carrossel__rosto--atual:hover {
  box-shadow:
    0 0 0 2px var(--app-cartao),
    0 0 0 4px var(--app-destaque) !important;
  opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
  .troca-avanca-enter-active,
  .troca-volta-enter-active,
  .numero,
  .numero__seta {
    transition: none;
  }

  .troca-avanca-enter-from,
  .troca-volta-enter-from {
    transform: none;
  }
}

/* -------------------------------------------------------------------------------- corpo */

.corpo-largura {
  container-type: inline-size;
  container-name: corpo;
}

.corpo {
  display: grid;
  align-items: start;
  gap: 36px 40px;
  grid-template-columns: minmax(0, 1fr) clamp(320px, 32%, 560px);
  padding: 12px 0 0;
}

.secao {
  display: grid;
  min-width: 0;
  gap: 6px;
}

.secao__cabeca {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 34px;
}

.secao__cabeca h2 {
  margin: 0;
  color: var(--app-tinta);
  font-size: 17px;
  font-weight: 700;
}

.secao__acao {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-inline-start: auto;
  border-radius: 8px;
  color: var(--app-salvia-texto);
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
}

.secao__acao:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.secao__acao:focus-visible {
  outline: 2px solid var(--app-salvia-texto);
  outline-offset: 2px;
}

.contagem {
  display: inline-grid;
  min-width: 26px;
  height: 24px;
  padding: 0 8px;
  place-items: center;
  border-radius: 999px;
  background: var(--app-veu);
  color: var(--app-salvia-texto);
  font-size: 13px;
  font-weight: 700;
}

.lado {
  position: sticky;
  top: 20px;
}

/* ------------------------------------------------------------------- lista de ponta a ponta */

.lista {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.linha {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
}

/* A régua do app começa no texto, não na borda: avatar de 40 mais o vão de 14. */
.linha + .linha::before {
  position: absolute;
  top: 0;
  right: 0;
  left: 54px;
  height: 1px;
  background: var(--app-regua);
  content: '';
}

.painel .linha + .linha::before {
  left: 54px;
}

.linha__toque {
  display: flex;
  min-width: 0;
  min-height: 64px;
  flex: 1 1 22rem;
  align-items: center;
  gap: 14px;
  padding: 12px 0;
  border-radius: 14px;
  color: var(--app-tinta);
  text-decoration: none;
  transition: background-color 150ms ease-out;
}

.linha__toque:hover {
  background: var(--app-toque);
}

.linha__toque:focus-visible {
  outline: 2px solid var(--app-salvia-texto);
  outline-offset: 2px;
}

.linha__texto {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 2px;
}

.linha__texto strong {
  overflow: hidden;
  color: var(--app-tinta);
  font-size: 15.5px;
  font-weight: 600;
  line-height: 1.3;
  text-overflow: ellipsis;
}

.linha__texto > span {
  overflow: hidden;
  color: var(--app-texto-2);
  font-size: 13px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* O nome e, ao lado, os alertas em selo curto. Selo que não cabe some antes do nome cortar. */
.linha__texto > .linha__nome {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  overflow: visible;
  color: var(--app-tinta);
  font-size: inherit;
  white-space: normal;
}

/*
 * O selo do alerta, só com o tipo escrito. Atenção é a pílula fria do app (marinho sobre cinza frio,
 * nunca pêssego); risco, o véu rosado com a tinta de risco, como o ícone da pauta ao lado.
 */
.selo-alerta {
  display: inline-flex;
  min-height: 22px;
  align-items: center;
  gap: 4px;
  padding: 0 8px;
  border-radius: 999px;
  background: var(--app-fria);
  color: var(--app-tinta);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
}

.selo-alerta i {
  font-size: 13px;
}

.selo-alerta--risco {
  background: var(--app-risco-veu);
  color: var(--app-risco);
}

.selo-alerta--resto {
  background: var(--app-veu);
  color: var(--app-texto-2);
}

.linha__duas {
  display: -webkit-box !important;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  white-space: normal !important;
}

/* A hora no quadradinho em véu, como a lista de consultas da home do app. */
.linha__hora {
  display: inline-flex;
  min-width: 64px;
  height: 40px;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 0 10px;
  border-radius: 13px;
  background: var(--app-veu);
  color: var(--app-salvia-texto);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
}

.linha__seta {
  flex: none;
  color: var(--app-texto-2);
  font-size: 18px;
}

/* Quem espera: a pílula fria do app (marinho sobre cinza frio) no lugar da hora. */
.pilula-fria {
  display: inline-flex;
  min-height: 30px;
  flex: none;
  align-items: center;
  padding: 0 12px;
  border-radius: 999px;
  background: var(--app-fria);
  color: var(--app-tinta);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
}

.linha__chamar {
  flex: none;
  margin-inline-start: 12px;
}

/* Os botões de quem espera. Sem largura para tudo numa linha, descem e ficam no fim. */
.linha__acoes {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  margin-inline-start: auto;
  padding-block: 6px;
  padding-inline-start: 12px;
}

.linha__acoes .linha__chamar {
  margin-inline-start: 0;
}

/* A queixa de quem espera: uma linha, que corta antes de quebrar. */
.linha__texto > .linha__queixa {
  color: var(--app-tinta);
}

.linha__queixa i {
  margin-inline-end: 4px;
  color: var(--app-texto-2);
  vertical-align: -2px;
}

/* A espera passou da meta da cor: a pílula ganha o tom de atenção e o ampulheta (só alerta). */
.pilula-fria--acima {
  gap: 6px;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
}

.cartao__triagem {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 0;
}

.app-pj .cartao__triagem-botao {
  min-height: 48px;
  padding-inline: 18px;
  font-size: 15px;
}

.mais {
  justify-self: start;
}

/* ------------------------------------------------------------------------ painel em véu */

.painel {
  display: grid;
  padding: 6px 16px 8px;
  border-radius: 22px;
  background: var(--app-veu);
}

.painel .linha__toque {
  min-height: 0;
  align-items: flex-start;
  padding: 14px 0;
}

.painel .linha__seta {
  align-self: center;
}

/* Nada pedindo ação: a mesma linha das pendências, com o ícone do que está em ordem. */
.calmo {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  margin: 0;
  padding: 14px 0;
}

.icone-veu--ok {
  background: var(--ok-fundo);
  color: var(--ok-tinta);
  font-size: 22px;
}

/* O "Para adiantar": o mesmo painel em véu, com o título pequeno em cima. */
.adiantar {
  display: grid;
  gap: 10px;
  margin-top: 22px;
}

.adiantar__titulo {
  margin: 0;
  color: var(--app-tinta);
  font-size: 15px;
  font-weight: 700;
}

.adiantar .icone-veu {
  font-size: 21px;
}

/* O quadradinho de ícone do app: 40 px, cantos de 13, ícone duotone sobre o véu do estado. */
.icone-veu {
  display: grid;
  width: 40px;
  height: 40px;
  flex: none;
  place-items: center;
  border-radius: 13px;
  background: var(--app-fundo);
  color: var(--app-salvia-texto);
}

.icone-veu--risco {
  background: var(--app-risco-veu);
  color: var(--app-risco);
}

.icone-veu--atencao {
  background: var(--app-fria);
  color: var(--app-tinta);
}

.so-leitor {
  position: absolute;
  overflow: hidden;
  width: 1px;
  height: 1px;
  clip-path: inset(50%);
  white-space: nowrap;
}

/* ---------------------------------------------------------------------------- estreito */

/*
 * Cada cartão precisa de uns 480 px: abaixo disso eles empilham, o resumo em cima. A conta é pela
 * largura do destaque, não da janela: com a barra recolhida cabe lado a lado mais cedo.
 */
@container faixa (max-width: 1060px) {
  .destaque__miolo {
    grid-template-areas:
      'resumo'
      'paciente';
    grid-template-columns: minmax(0, 1fr);
  }
}

/* Uns 840 px de corpo: o que sobra de uma janela de 1180 px com a barra aberta. */
@container corpo (max-width: 840px) {
  .corpo {
    grid-template-columns: minmax(0, 1fr);
  }

  .lado {
    position: static;
    order: -1;
  }

  /* Com a gaveta da triagem aberta, a fila fica em cima: é nela que a cor muda a ordem. */
  .corpo--com-gaveta .lado {
    order: 0;
  }
}
</style>
