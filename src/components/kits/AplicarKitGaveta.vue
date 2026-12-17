<script setup lang="ts">
/**
 * Aplicar um kit no atendimento em rascunho (PJ-73729J, guia `protocolos-terapeuticos.md` 3.4 e 3.6).
 *
 * - **Escolher:** só os kits da espécie do paciente (os da clínica e os seus), com os já aplicados
 *   marcados.
 * - **Prévia:** por remédio, a dose do peso deste paciente com o **mg real** ao lado da quantidade
 *   (é o que o animal recebe quando o comprimido não fecha a conta), os avisos, as instruções e a
 *   orientação como o responsável vai ler. O que pede confirmação tem um "estou ciente" por
 *   confirmação; o recusado e o indisponível aparecem com o motivo e o "deixar de fora". Sem peso, a
 *   tela pede o peso e refaz a conta (`?pesoKg=`).
 * - **Aplicar:** tudo ou nada. Manda a `chaveDaPrevia` e só as confirmações que a prévia pediu, item
 *   a item: nunca um "confirmar tudo". Os 409/422 dizem o que falta e nada muda no atendimento; a
 *   prévia desatualizada é lida de novo e pede as confirmações outra vez.
 *
 * As confirmações saem sempre da **prévia**: a avaliação que volta no erro do aplicar já conta o que
 * foi confirmado (traz só o que falta), e serve só para apontar o item.
 */
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Skeleton from 'primevue/skeleton'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { useRotulosDaReceita } from '@/components/atendimento/useRotulosDaReceita'
import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import { INDICACAO_MAX, LABORATORIO_MAX } from '@/service/parceiro/exames-service'
import {
  aplicarKit,
  kitNoAtendimento,
  kitsDoAtendimento,
  previaDoKit,
  type AplicacaoDoKit,
  type ConfirmacaoDoKit,
  type EspecieDoKit,
  type ItemDaPrevia,
  type Kit,
  type KitAplicado,
  type KitsDoAtendimento,
  type PreviaDoKit,
  type ResumoDoKit,
} from '@/service/parceiro/protocolos-service'

import { ICONE_DO_TIPO, useRotulosDoKit } from './useRotulosDoKit'

const props = defineProps<{
  atendimentoId: string
  paciente: { nome: string; especie: EspecieDoKit }
  dispositivoId: string
  versao: () => number
  esperarGravar: () => Promise<boolean>
}>()
const emit = defineEmits<{
  aplicado: [resposta: KitAplicado]
  /** O kit já estava no atendimento (outra aba, toque repetido): a tela relê o que ele criou. */
  jaAplicado: []
  /** O atendimento mudou por fora (versão, lock, finalizado): a tela relê. */
  alterado: []
}>()

const aberta = defineModel<boolean>('visible', { default: false })

const { t, locale } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoKit()
const receita = useRotulosDaReceita()

/* ------------------------------------------------------------------------------ a escolha */

const lista = ref<KitsDoAtendimento | null>(null)
const lendoLista = ref(false)
const erroDaLista = ref('')

async function lerLista() {
  lendoLista.value = true
  erroDaLista.value = ''
  try {
    lista.value = await kitsDoAtendimento(props.atendimentoId, parceiroQuery())
  } catch (err) {
    erroDaLista.value = lerErroDoCadastro(err, t('kits.aplicar.erroDaLista')).mensagem
  } finally {
    lendoLista.value = false
  }
}

const grupos = computed(() =>
  lista.value
    ? [
        { chave: 'clinica', titulo: t('kits.menu.daClinica'), kits: lista.value.clinica },
        { chave: 'pessoais', titulo: t('kits.menu.meus'), kits: lista.value.pessoais },
      ].filter((grupo) => grupo.kits.length)
    : [],
)

const aplicados = computed(() => new Set(lista.value?.jaAplicados ?? []))

function resumoDoKit(kit: ResumoDoKit) {
  return [kit.indicacao, t('kits.aplicar.itens', { n: kit.totalDeItens }, kit.totalDeItens)]
    .filter(Boolean)
    .join(' · ')
}

/* ------------------------------------------------------------------------------- a prévia */

const escolhido = ref<ResumoDoKit | null>(null)
const previa = ref<PreviaDoKit | null>(null)
const lendoPrevia = ref(false)
const erroDaPrevia = ref('')
/** O peso que a tela mandou na prévia (`?pesoKg=`): o aplicar manda o mesmo. */
const pesoDaPrevia = ref<number | null>(null)
const pesoDigitado = ref<number | null>(null)

/** Um "estou ciente" por item e confirmação. */
const ciente = ref<Record<string, boolean>>({})
const deixados = ref<Record<string, boolean>>({})
/** A avaliação que voltou no erro do aplicar: aponta o item que ainda pede algo. */
const apontados = ref<Record<string, ItemDaPrevia>>({})
const aviso = ref<{ tom: 'atencao' | 'risco' | 'info'; texto: string } | null>(null)

const pedidoIndicacao = ref('')
const pedidoLaboratorio = ref('')
const pedidoUrgente = ref(false)

function chaveDa(itemId: string, tipo: ConfirmacaoDoKit) {
  return `${itemId}:${tipo}`
}

function limparEscolhas() {
  ciente.value = {}
  deixados.value = {}
  apontados.value = {}
}

async function lerPrevia(peso: number | null = pesoDaPrevia.value) {
  if (!escolhido.value) return
  lendoPrevia.value = true
  erroDaPrevia.value = ''
  try {
    previa.value = await previaDoKit(props.atendimentoId, escolhido.value.id, peso, parceiroQuery())
    pesoDaPrevia.value = peso
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('kits.aplicar.erroDaPrevia'))
    erroDaPrevia.value = lido.mensagem
    if (lido.codigo === 'PROTOCOLO_ARQUIVADO' || lido.codigo === 'PROTOCOLO_OUTRA_ESPECIE') {
      void lerLista()
    }
  } finally {
    lendoPrevia.value = false
  }
}

async function escolher(kit: ResumoDoKit) {
  escolhido.value = kit
  previa.value = null
  pesoDaPrevia.value = null
  pesoDigitado.value = null
  kitInteiro.value = null
  verKit.value = false
  aviso.value = null
  pedidoIndicacao.value = ''
  pedidoLaboratorio.value = ''
  pedidoUrgente.value = false
  limparEscolhas()
  await lerPrevia(null)
}

function voltar() {
  escolhido.value = null
  previa.value = null
  aviso.value = null
  erroDaPrevia.value = ''
}

const jaAplicado = computed(() =>
  Boolean(escolhido.value && aplicados.value.has(escolhido.value.id)),
)

/** Sem peso, os remédios voltam recusados com `PESO_AUSENTE`: a tela pede o peso. */
const faltaPeso = computed(
  () =>
    Boolean(previa.value) &&
    (!previa.value!.peso || previa.value!.itens.some((item) => item.motivo === 'PESO_AUSENTE')),
)

async function refazerComOPeso() {
  if (!pesoDigitado.value || pesoDigitado.value <= 0) return
  limparEscolhas()
  aviso.value = null
  await lerPrevia(pesoDigitado.value)
}

/* O kit inteiro, pela rota do atendimento (o veterinário não tem a gestão dos kits). */
const kitInteiro = ref<Kit | null>(null)
const verKit = ref(false)
const lendoKit = ref(false)
const erroDoKit = ref('')

async function alternarKit() {
  verKit.value = !verKit.value
  if (!verKit.value || kitInteiro.value || !escolhido.value) return
  lendoKit.value = true
  erroDoKit.value = ''
  try {
    kitInteiro.value = await kitNoAtendimento(
      props.atendimentoId,
      escolhido.value.id,
      parceiroQuery(),
    )
  } catch (err) {
    erroDoKit.value = lerErroDoCadastro(err, t('kits.aplicar.erroDoKit')).mensagem
  } finally {
    lendoKit.value = false
  }
}

/* ------------------------------------------------------------------------- os rótulos */

const intl = computed(() => (locale.value === 'pt' ? 'pt-BR' : locale.value))

function numero(valor: number | null | undefined, casas = 2) {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return ''
  /* A API manda 3 casas abaixo de 0,05 mg (guia 3.6): a tela não arredonda o que veio. */
  const maximo = Math.abs(valor) > 0 && Math.abs(valor) < 0.05 ? 3 : casas
  return new Intl.NumberFormat(intl.value, { maximumFractionDigits: maximo }).format(valor)
}

const QUARTOS: Record<number, string> = { 1: '¼', 2: '½', 3: '¾' }

/** O comprimido em quartos ("½", "1 ½"); o resto em número. */
function quantidadeDa(item: ItemDaPrevia) {
  const dose = item.dose
  if (!dose || dose.quantidade === null) return ''
  const unidade = dose.unidade
    ? t(`clinico.bulario.api.unidade.${dose.unidade}`, dose.quantidade > 1 ? 2 : 1)
    : ''
  let quantidade = numero(dose.quantidade)
  if (dose.unidade === 'COMPRIMIDO') {
    const quartos = Math.round(dose.quantidade * 4)
    if (Math.abs(quartos - dose.quantidade * 4) < 1e-6 && quartos % 4 !== 0) {
      const inteiros = Math.floor(quartos / 4)
      quantidade = `${inteiros ? `${numero(inteiros)} ` : ''}${QUARTOS[quartos % 4]}`
    }
  }
  return t('kits.aplicar.dose.quantidade', { quantidade, unidade })
}

function contaDa(item: ItemDaPrevia) {
  const dose = item.dose
  const kg = previa.value?.peso?.kg
  if (!dose || dose.mgPorKg === null || dose.mgPorAdministracao === null || !kg) return ''
  return t('kits.aplicar.dose.conta', {
    kg: numero(kg),
    mgKg: numero(dose.mgPorKg),
    mg: numero(dose.mgPorAdministracao),
  })
}

function faixaDa(item: ItemDaPrevia) {
  const faixa = item.dose?.faixa
  if (!faixa) return ''
  const valores = { min: numero(faixa.mgKgMin), max: numero(faixa.mgKgMax) }
  const texto =
    faixa.origem === 'ESPECIE'
      ? t('kits.aplicar.dose.faixaEspecie', valores)
      : t('kits.aplicar.dose.faixaGeral', valores)
  const ponto = item.dose?.pontoDaFaixa
  return ponto ? `${rotulos.ponto(ponto)} · ${texto}` : texto
}

function metaDo(item: ItemDaPrevia) {
  return [
    item.via ? rotulos.via(item.via) : '',
    item.frequenciaHoras ? receita.frequencia(item.frequenciaHoras) : '',
    item.tipo === 'MEDICAMENTO' ? receita.duracao(item.duracaoDias) : '',
    receita.reavaliacao(item.duracaoDias, item.reavaliarEmDias),
  ]
    .filter(Boolean)
    .join(' · ')
}

const AVISOS_CONHECIDOS = new Set([
  'ALERGIA',
  'REATIVIDADE_CRUZADA',
  'ACIMA_DA_USUAL',
  'ABAIXO_DA_USUAL',
  'SEM_DOSE_DA_ESPECIE',
  'ESPECIE_PROIBIDA',
  'CUIDADO',
])

function avisosDo(item: ItemDaPrevia) {
  return item.avisos.map((a) => {
    const rotulo = AVISOS_CONHECIDOS.has(a.codigo)
      ? t(`kits.aplicar.aviso.${a.codigo}`)
      : t('kits.aplicar.aviso.outro')
    const texto = a.detalhe ?? a.cuidado
    return { chave: `${a.codigo}-${texto ?? ''}`, texto: texto ? `${rotulo}: ${texto}` : rotulo }
  })
}

const MOTIVOS_CONHECIDOS = new Set([
  'ESPECIE_PROIBIDA',
  'DOSE_MUITO_ACIMA_DA_FAIXA',
  'DOSE_MENOR_QUE_UM_QUARTO_DE_COMPRIMIDO',
  'VIA_NAO_PERMITIDA',
  'PESO_AUSENTE',
  'SEM_DOSE_NO_CATALOGO',
  'PRESCRICAO_LIMITE',
  'ORIENTACAO_NAO_CABE',
  'EXAME_ITENS_DEMAIS',
  'ITEM_INDISPONIVEL',
])

function motivoDo(item: ItemDaPrevia) {
  if (!item.motivo) return t('kits.aplicar.motivo.outro')
  if (!MOTIVOS_CONHECIDOS.has(item.motivo)) return t('kits.aplicar.motivo.outro')
  const detalhes = (item.detalhes ?? {}) as Record<string, unknown>
  return t(`kits.aplicar.motivo.${item.motivo}`, {
    limite: numero(Number(detalhes.limiteMgKg ?? detalhes.limite)),
  })
}

/** O texto de cada "estou ciente", com a conta do item. */
function textoDaConfirmacao(item: ItemDaPrevia, tipo: ConfirmacaoDoKit) {
  const dose = item.dose
  switch (tipo) {
    case 'DOSE_ARREDONDADA':
      return t('kits.aplicar.ciente.DOSE_ARREDONDADA', {
        real: numero(dose?.mgReal),
        conta: numero(dose?.mgPorAdministracao),
      })
    case 'FORA_DA_FAIXA':
      return dose?.faixa
        ? t(
            dose.faixa.origem === 'ESPECIE'
              ? 'kits.aplicar.ciente.FORA_DA_FAIXA'
              : 'kits.aplicar.ciente.FORA_DA_FAIXA_GERAL',
            { min: numero(dose.faixa.mgKgMin), max: numero(dose.faixa.mgKgMax) },
          )
        : t('kits.aplicar.ciente.FORA_DA_FAIXA_SEM_FAIXA')
    case 'PESO_IMPLAUSIVEL':
      return t('kits.aplicar.ciente.PESO_IMPLAUSIVEL', { kg: numero(previa.value?.peso?.kg) })
    default:
      return t('kits.aplicar.ciente.ALERGIA')
  }
}

function situacaoDo(item: ItemDaPrevia) {
  if (deixados.value[item.itemId]) return { texto: t('kits.aplicar.situacao.DEIXADO'), tom: '' }
  switch (item.situacao) {
    case 'EXIGE_CONFIRMACAO':
      return { texto: t('kits.aplicar.situacao.EXIGE_CONFIRMACAO'), tom: 'ui-selo--atencao' }
    case 'RECUSADO':
      return { texto: t('kits.aplicar.situacao.RECUSADO'), tom: 'ui-selo--risco' }
    case 'INDISPONIVEL':
      return { texto: t('kits.aplicar.situacao.INDISPONIVEL'), tom: 'ui-selo--risco' }
    default:
      return null
  }
}

function podeDeixar(item: ItemDaPrevia) {
  return item.situacao === 'RECUSADO' || item.situacao === 'INDISPONIVEL'
}

/** O item ainda pede algo depois do erro do aplicar. */
function apontado(item: ItemDaPrevia) {
  const avaliacao = apontados.value[item.itemId]
  if (!avaliacao || deixados.value[item.itemId]) return false
  if (avaliacao.situacao === 'EXIGE_CONFIRMACAO') {
    return item.confirmacoes.some((tipo) => !ciente.value[chaveDa(item.itemId, tipo)])
  }
  return avaliacao.situacao === 'RECUSADO' || avaliacao.situacao === 'INDISPONIVEL'
}

/** A confirmação que o erro do aplicar disse que falta. */
function faltaConfirmar(item: ItemDaPrevia, tipo: ConfirmacaoDoKit) {
  const avaliacao = apontados.value[item.itemId]
  return Boolean(
    avaliacao?.confirmacoes.includes(tipo) && !ciente.value[chaveDa(item.itemId, tipo)],
  )
}

function textoDoPeso() {
  const peso = previa.value?.peso
  if (!peso) return ''
  return t(`kits.aplicar.peso.${peso.origem}`, { kg: numero(peso.kg) })
}

/* --------------------------------------------------------------------- o pedido de exame */

const deixadosAgora = computed(() =>
  (previa.value?.itens ?? [])
    .filter((item) => deixados.value[item.itemId] && podeDeixar(item))
    .map((item) => item.itemId),
)

/** Os três campos do pedido só valem com algum exame pronto que vai ao pedido (guia 3.4). */
const temExameNoPedido = computed(() =>
  (previa.value?.itens ?? []).some(
    (item) =>
      item.tipo === 'EXAME' &&
      item.situacao === 'PRONTO' &&
      !deixadosAgora.value.includes(item.itemId),
  ),
)

/* --------------------------------------------------------------------------- aplicar */

const chaveador = criarChaveadorDeIdempotencia()
const aplicando = ref(false)

function corpo(p: PreviaDoKit): AplicacaoDoKit {
  const deixar = deixadosAgora.value
  const confirmacoes = p.itens
    .filter((item) => item.situacao === 'EXIGE_CONFIRMACAO' && !deixar.includes(item.itemId))
    .flatMap((item) =>
      item.confirmacoes
        .filter((tipo) => ciente.value[chaveDa(item.itemId, tipo)])
        .map((tipo) => ({ itemId: item.itemId, tipo })),
    )
  const indicacao = pedidoIndicacao.value.trim()
  const laboratorio = pedidoLaboratorio.value.trim()
  return {
    versao: props.versao(),
    dispositivoId: props.dispositivoId,
    versaoDoProtocolo: p.versaoDoProtocolo,
    chaveDaPrevia: p.chaveDaPrevia,
    ...(pesoDaPrevia.value ? { pesoKg: pesoDaPrevia.value } : {}),
    ...(confirmacoes.length ? { confirmacoes } : {}),
    ...(deixar.length ? { itensDeixados: deixar } : {}),
    ...(temExameNoPedido.value
      ? {
          pedidoDeExame: {
            urgente: pedidoUrgente.value,
            ...(indicacao ? { indicacao } : {}),
            ...(laboratorio ? { laboratorio } : {}),
          },
        }
      : {}),
  }
}

const formulario = ref<HTMLElement | null>(null)

async function rolarAoApontado() {
  await nextTick()
  formulario.value
    ?.querySelector('.ak__item--apontado, .ak__aviso')
    ?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
}

async function aplicar() {
  const p = previa.value
  if (!p || !escolhido.value) return
  aviso.value = null
  aplicando.value = true
  try {
    const gravou = await props.esperarGravar()
    if (!gravou) {
      aviso.value = { tom: 'risco', texto: t('atendimento.finalizar.naoGravou') }
      return
    }
    const pedido = corpo(p)
    const resposta = await aplicarKit(
      props.atendimentoId,
      escolhido.value.id,
      pedido,
      chaveador.para({ kit: escolhido.value.id, ...pedido }),
      parceiroQuery(),
    )
    chaveador.concluir()
    aberta.value = false
    emit('aplicado', resposta)
  } catch (err) {
    await tratarErro(err, p)
  } finally {
    aplicando.value = false
  }
}

async function tratarErro(err: unknown, p: PreviaDoKit) {
  const lido = lerErroDoCadastro(err, t('kits.aplicar.erro'))
  const detalhes = err instanceof ApiError ? (err.detalhes ?? {}) : {}
  const itens = Array.isArray(detalhes.itens) ? (detalhes.itens as ItemDaPrevia[]) : null
  const chave = typeof detalhes.chaveDaPrevia === 'string' ? detalhes.chaveDaPrevia : null
  switch (lido.codigo) {
    case 'PROTOCOLO_EXIGE_CONFIRMACAO':
    case 'PROTOCOLO_ITEM_RECUSADO':
    case 'PROTOCOLO_ITEM_INDISPONIVEL':
      /* Nada aplicado: a prévia fica (é dela que saem as confirmações) e o erro aponta o item. */
      apontados.value = Object.fromEntries((itens ?? []).map((item) => [item.itemId, item]))
      if (chave) previa.value = { ...p, chaveDaPrevia: chave }
      aviso.value = { tom: 'atencao', texto: lido.mensagem }
      await rolarAoApontado()
      return
    case 'PROTOCOLO_PREVIA_DESATUALIZADA':
      /* A prévia nova (com o peso de agora) e as confirmações pedidas de novo. */
      limparEscolhas()
      await lerPrevia()
      if (!previa.value || previa.value.chaveDaPrevia === p.chaveDaPrevia) {
        if (itens && chave) previa.value = { ...p, itens, chaveDaPrevia: chave }
      }
      aviso.value = { tom: 'atencao', texto: lido.mensagem }
      await rolarAoApontado()
      return
    case 'PROTOCOLO_ALTERADO':
      limparEscolhas()
      kitInteiro.value = null
      await lerPrevia()
      aviso.value = { tom: 'atencao', texto: lido.mensagem }
      return
    case 'PROTOCOLO_JA_APLICADO':
      if (lista.value && escolhido.value) {
        lista.value = {
          ...lista.value,
          jaAplicados: [...new Set([...lista.value.jaAplicados, escolhido.value.id])],
        }
      }
      aviso.value = { tom: 'info', texto: lido.mensagem }
      emit('jaAplicado')
      return
    case 'PROTOCOLO_ARQUIVADO':
    case 'PROTOCOLO_OUTRA_ESPECIE':
      aviso.value = { tom: 'risco', texto: lido.mensagem }
      void lerLista()
      return
    case 'ATENDIMENTO_ALTERADO':
    case 'EDICAO_EM_OUTRO_DISPOSITIVO':
    case 'EDICAO_ASSUMIDA':
    case 'RECEITA_ATENDIMENTO_FECHADO':
    case 'ATENDIMENTO_ANULADO':
    case 'CADASTRO_MESCLADO':
      aviso.value = { tom: 'risco', texto: lido.mensagem }
      emit('alterado')
      return
    default:
      aviso.value = { tom: 'risco', texto: lido.mensagem }
  }
}

/* ---------------------------------------------------------------------------- a gaveta */

watch(aberta, (agora) => {
  if (!agora) return
  voltar()
  limparEscolhas()
  chaveador.concluir()
  void lerLista()
})

const titulo = computed(() =>
  escolhido.value ? escolhido.value.nome : t('kits.aplicar.titulo', { pet: props.paciente.nome }),
)
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="titulo"
    icone="ph ph-first-aid-kit"
    largura="44rem"
  >
    <!-- A escolha do kit. -->
    <section v-if="!escolhido" class="ak" aria-labelledby="ak-escolher">
      <p id="ak-escolher" class="eg__dica ak__dica">
        {{ t('kits.aplicar.escolherDica', { especie: rotulos.especie(paciente.especie) }) }}
      </p>
      <div v-if="lendoLista && !lista" class="ak__lendo" aria-busy="true">
        <Skeleton v-for="n in 3" :key="n" height="3.25rem" />
      </div>
      <p v-else-if="erroDaLista" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erroDaLista }}</span>
      </p>
      <div v-else-if="lista && !grupos.length" class="ak__vazio">
        <i class="ph ph-first-aid-kit" aria-hidden="true" />
        <p>{{ t('kits.aplicar.vazio', { especie: rotulos.especie(paciente.especie) }) }}</p>
        <RouterLink to="/clinica/meus-kits">{{ t('kits.aplicar.montar') }}</RouterLink>
      </div>
      <template v-else>
        <section v-for="grupo in grupos" :key="grupo.chave" class="ak__grupo">
          <h3 class="ak__grupo-titulo">{{ grupo.titulo }}</h3>
          <ul class="ak__kits">
            <li v-for="kit in grupo.kits" :key="kit.id">
              <Button
                type="button"
                severity="secondary"
                text
                class="ak__kit"
                :data-kit="kit.id"
                @click="escolher(kit)"
              >
                <span class="ak__kit-texto">
                  <strong>{{ kit.nome }}</strong>
                  <small>{{ resumoDoKit(kit) }}</small>
                </span>
                <span v-if="aplicados.has(kit.id)" class="ui-selo ui-selo--ok" data-aplicado>
                  <i class="ph ph-check" aria-hidden="true" />
                  {{ t('kits.aplicar.jaAplicado') }}
                </span>
                <i class="ph ph-caret-right ak__seta" aria-hidden="true" />
              </Button>
            </li>
          </ul>
        </section>
      </template>
    </section>

    <!-- A prévia. -->
    <form v-else id="aplicar-kit" ref="formulario" class="ak" novalidate @submit.prevent="aplicar">
      <div class="ak__topo">
        <Button
          type="button"
          size="small"
          severity="secondary"
          text
          icon="ph ph-arrow-left"
          :label="t('kits.aplicar.trocar')"
          :disabled="aplicando"
          @click="voltar"
        />
        <Button
          type="button"
          size="small"
          severity="secondary"
          text
          :icon="verKit ? 'ph ph-caret-up' : 'ph ph-caret-down'"
          :label="t('kits.aplicar.verKit')"
          :aria-expanded="verKit"
          @click="alternarKit"
        />
      </div>

      <!-- O kit como foi montado (indicação e ponto da faixa de cada remédio). -->
      <section v-if="verKit" class="ak__kit-inteiro" aria-live="polite">
        <Skeleton v-if="lendoKit" height="4rem" />
        <p v-else-if="erroDoKit" class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroDoKit }}</span>
        </p>
        <template v-else-if="kitInteiro">
          <p v-if="kitInteiro.indicacao" class="ak__indicacao">
            <i class="ph ph-users-three" aria-hidden="true" />
            <span>{{ kitInteiro.indicacao }}</span>
          </p>
          <ol class="ak__kit-itens">
            <li v-for="item in kitInteiro.itens" :key="item.id">
              <i :class="['ph', ICONE_DO_TIPO[item.tipo]]" aria-hidden="true" />
              <span>
                {{ item.medicamento?.nome ?? item.exame?.nome ?? rotulos.tipo(item.tipo) }}
                <small v-if="item.pontoDaFaixa">{{ rotulos.ponto(item.pontoDaFaixa) }}</small>
              </span>
            </li>
          </ol>
          <small class="eg__dica">
            {{
              t('kits.aplicar.versaoDoKit', {
                versao: kitInteiro.versao,
                especies: rotulos.especies(kitInteiro.especies),
              })
            }}
          </small>
        </template>
      </section>

      <p
        v-if="aviso"
        class="ak__aviso"
        :class="`ak__aviso--${aviso.tom}`"
        :role="aviso.tom === 'info' ? 'status' : 'alert'"
      >
        <i
          :class="aviso.tom === 'info' ? 'ph ph-check-circle' : 'ph ph-warning-circle'"
          aria-hidden="true"
        />
        <span>{{ aviso.texto }}</span>
      </p>
      <p v-else-if="jaAplicado" class="ak__aviso ak__aviso--info" role="status">
        <i class="ph ph-check-circle" aria-hidden="true" />
        <span>{{ t('kits.aplicar.jaAplicadoAqui') }}</span>
      </p>

      <div v-if="lendoPrevia && !previa" class="ak__lendo" aria-busy="true">
        <Skeleton v-for="n in 3" :key="n" height="5rem" />
      </div>
      <p v-else-if="erroDaPrevia" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erroDaPrevia }}</span>
      </p>

      <template v-if="previa">
        <!-- O peso da conta (e o pedido de peso quando falta). -->
        <section class="ak__peso" :aria-busy="lendoPrevia">
          <p v-if="previa.peso" class="ak__peso-texto">
            <i class="ph ph-scales" aria-hidden="true" />
            <span>{{ textoDoPeso() }}</span>
          </p>
          <div v-if="faltaPeso" class="ak__peso-campo">
            <label class="eg__rotulo" for="ak-peso">{{ t('kits.aplicar.peso.pedir') }}</label>
            <small class="eg__dica">{{ t('kits.aplicar.peso.pedirDica') }}</small>
            <div class="ak__peso-linha">
              <InputNumber
                v-model="pesoDigitado"
                input-id="ak-peso"
                :min="0.01"
                :max="999"
                :max-fraction-digits="2"
                :locale="intl"
                suffix=" kg"
                :disabled="lendoPrevia || aplicando"
              />
              <Button
                type="button"
                severity="secondary"
                outlined
                icon="ph ph-calculator"
                :label="t('kits.aplicar.peso.refazer')"
                :loading="lendoPrevia"
                :disabled="!pesoDigitado || aplicando"
                @click="refazerComOPeso"
              />
            </div>
          </div>
        </section>

        <ol class="ak__itens">
          <li
            v-for="item in previa.itens"
            :key="item.itemId"
            class="ak__item"
            :class="{
              'ak__item--apontado': apontado(item),
              'ak__item--deixado': deixados[item.itemId],
            }"
            :data-item="item.itemId"
          >
            <div class="ak__item-cabeca">
              <span class="ak__icone" aria-hidden="true">
                <i :class="['ph', ICONE_DO_TIPO[item.tipo]]" />
              </span>
              <strong class="ak__nome">
                {{ item.nome ?? rotulos.tipo(item.tipo) }}
                <span v-if="item.critico" class="ui-selo ui-selo--atencao">{{
                  t('atendimento.receita.critico')
                }}</span>
                <span
                  v-if="situacaoDo(item)"
                  class="ui-selo"
                  :class="situacaoDo(item)!.tom"
                  data-situacao
                  >{{ situacaoDo(item)!.texto }}</span
                >
              </strong>
            </div>

            <!-- Remédio: a dose do peso dele, com o mg real ao lado. -->
            <div v-if="item.tipo === 'MEDICAMENTO'" class="ak__corpo">
              <p v-if="item.dose && item.dose.quantidade !== null" class="ak__dose" data-dose>
                <span class="ak__quantidade">{{ quantidadeDa(item) }}</span>
                <span v-if="item.dose.mgReal !== null" class="ak__real" data-mg-real>
                  {{ t('kits.aplicar.dose.recebe', { mg: numero(item.dose.mgReal) }) }}
                </span>
                <span v-if="item.dose.aproximado" class="ui-selo ui-selo--contorno">{{
                  t('kits.aplicar.dose.aproximado')
                }}</span>
              </p>
              <small v-if="contaDa(item)" class="ak__meta">{{ contaDa(item) }}</small>
              <small v-if="faixaDa(item)" class="ak__meta">{{ faixaDa(item) }}</small>
              <small v-if="metaDo(item)" class="ak__meta">{{ metaDo(item) }}</small>
              <ul v-if="item.avisos.length" class="ak__avisos">
                <li v-for="a in avisosDo(item)" :key="a.chave">
                  <i class="ph ph-warning" aria-hidden="true" />
                  <span>{{ a.texto }}</span>
                </li>
              </ul>
              <p v-if="item.instrucoes" class="ak__responsavel">
                <small>{{ t('kits.aplicar.naReceita') }}</small>
                <span>{{ item.instrucoes }}</span>
              </p>
            </div>

            <!-- Exame: o que vai ao pedido e como o resultado se digita. -->
            <div v-else-if="item.tipo === 'EXAME'" class="ak__corpo">
              <small v-if="item.exame" class="ak__meta">
                {{ t('kits.aplicar.exame.vaiComo', { nome: item.exame.nome }) }}
                ·
                {{
                  item.exame.parametros > 0
                    ? t(
                        'kits.aplicar.exame.estruturado',
                        { n: item.exame.parametros },
                        item.exame.parametros,
                      )
                    : t('kits.aplicar.exame.texto')
                }}
              </small>
            </div>

            <!-- Orientação: como o responsável vai ler. -->
            <div v-else class="ak__corpo">
              <p v-if="item.orientacao" class="ak__responsavel">
                <small>{{ t('kits.aplicar.oResponsavelLe') }}</small>
                <span>{{ item.orientacao }}</span>
              </p>
            </div>

            <!-- O que pede confirmação: um "estou ciente" por confirmação. -->
            <div
              v-if="item.situacao === 'EXIGE_CONFIRMACAO' && item.confirmacoes.length"
              class="ak__confirmacoes"
            >
              <label
                v-for="tipo in item.confirmacoes"
                :key="tipo"
                class="ak__ciente"
                :class="{ 'ak__ciente--falta': faltaConfirmar(item, tipo) }"
                :for="`ak-${item.itemId}-${tipo}`"
              >
                <Checkbox
                  v-model="ciente[chaveDa(item.itemId, tipo)]"
                  :input-id="`ak-${item.itemId}-${tipo}`"
                  binary
                  :disabled="aplicando"
                />
                <span>
                  <strong>{{ t('kits.aplicar.ciente.rotulo') }}</strong>
                  {{ textoDaConfirmacao(item, tipo) }}
                </span>
              </label>
            </div>

            <!-- Recusado ou indisponível: o motivo e o deixar de fora. -->
            <div v-if="podeDeixar(item)" class="ak__recusa">
              <p class="ak__motivo">
                <i class="ph ph-prohibit" aria-hidden="true" />
                <span>{{ motivoDo(item) }}</span>
              </p>
              <label class="ak__ciente" :for="`ak-deixar-${item.itemId}`">
                <Checkbox
                  v-model="deixados[item.itemId]"
                  :input-id="`ak-deixar-${item.itemId}`"
                  binary
                  :disabled="aplicando"
                />
                <span>{{ t('kits.aplicar.deixar') }}</span>
              </label>
            </div>
          </li>
        </ol>

        <!-- O pedido de exame do kit: só com algum exame pronto, e não muda depois. -->
        <section v-if="temExameNoPedido" class="ak__pedido" aria-labelledby="ak-pedido">
          <h3 id="ak-pedido" class="ak__grupo-titulo">{{ t('kits.aplicar.pedido.titulo') }}</h3>
          <small class="eg__dica">{{ t('kits.aplicar.pedido.dica') }}</small>
          <label class="eg__rotulo" for="ak-indicacao">
            {{ t('exames.pedir.indicacao') }}
            <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </label>
          <Textarea
            id="ak-indicacao"
            v-model="pedidoIndicacao"
            rows="2"
            auto-resize
            :maxlength="INDICACAO_MAX"
            :placeholder="t('exames.pedir.indicacaoDica')"
            :disabled="aplicando"
          />
          <label class="eg__rotulo" for="ak-laboratorio">
            {{ t('exames.pedir.laboratorio') }}
            <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </label>
          <InputText
            id="ak-laboratorio"
            v-model="pedidoLaboratorio"
            :maxlength="LABORATORIO_MAX"
            :placeholder="t('exames.pedir.laboratorioDica')"
            :disabled="aplicando"
          />
          <label class="eg__chave" for="ak-urgente">
            <span class="ak__chave-texto">
              <span class="eg__rotulo">{{ t('exames.pedir.urgente') }}</span>
              <small class="eg__dica">{{ t('exames.pedir.urgenteDica') }}</small>
            </span>
            <ToggleSwitch v-model="pedidoUrgente" input-id="ak-urgente" :disabled="aplicando" />
          </label>
        </section>

        <p class="eg__dica ak__tudo">
          <i class="ph ph-info" aria-hidden="true" />
          <span>{{ t('kits.aplicar.tudoOuNada') }}</span>
        </p>
      </template>
    </form>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('cadastro.cancelar')"
        :disabled="aplicando"
        @click="aberta = false"
      />
      <Button
        v-if="escolhido"
        type="submit"
        form="aplicar-kit"
        icon="ph ph-check"
        :label="t('kits.aplicar.acao')"
        :loading="aplicando"
        :disabled="!previa || lendoPrevia"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.ak {
  display: grid;
  gap: 16px;
}

.ak__dica {
  margin: 0;
}

.ak__lendo {
  display: grid;
  gap: 10px;
}

.ak__vazio {
  display: grid;
  justify-items: start;
  gap: 8px;
  color: var(--tinta-2);
}

.ak__vazio > i {
  font-size: 28px;
  color: var(--tinta-2);
}

.ak__vazio p {
  margin: 0;
}

.ak__grupo {
  display: grid;
  gap: 6px;
}

.ak__grupo-titulo {
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 650;
}

.ak__kits {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ak__kits li + li {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.ak__kit.p-button {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: flex-start;
  gap: 12px;
  padding: 12px 6px;
  text-align: start;
}

.ak__kit-texto {
  display: grid;
  flex: 1 1 auto;
  gap: 2px;
  min-width: 0;
  color: var(--tinta);
}

.ak__kit-texto small {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 400;
}

.ak__seta {
  color: var(--tinta-2);
}

.ak__topo {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 6px;
  margin: -6px 0 -4px;
}

.ak__kit-inteiro {
  display: grid;
  gap: 8px;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--superficie-2, var(--app-veu));
}

.ak__indicacao {
  display: flex;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
}

.ak__kit-itens {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
  color: var(--tinta);
  font-size: 14px;
}

.ak__kit-itens li {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.ak__kit-itens small {
  margin-inline-start: 6px;
  color: var(--tinta-2);
  font-size: 12.5px;
}

.ak__aviso {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 12px 14px;
  border-radius: 14px;
  color: var(--tinta);
  font-size: 14px;
}

.ak__aviso > i {
  margin-top: 2px;
}

.ak__aviso--risco {
  background: var(--risco-fundo);
}

.ak__aviso--atencao {
  background: var(--atencao-fundo, var(--risco-fundo));
}

.ak__aviso--info {
  background: var(--superficie-2, var(--app-veu));
}

.ak__peso {
  display: grid;
  gap: 8px;
}

.ak__peso-texto {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
}

.ak__peso-campo {
  display: grid;
  gap: 4px;
}

.ak__peso-linha {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.ak__itens {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Um item por vez, separado do vizinho por um fio: a caixa é da gaveta, não do item. */
.ak__item {
  display: grid;
  gap: 8px;
  padding: 14px 0;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
  transition: opacity 180ms ease-out;
}

.ak__item:first-child {
  border-top: 0;
}

.ak__item--deixado .ak__corpo {
  opacity: 0.55;
}

.ak__item--apontado .ak__icone {
  background: var(--risco-fundo);
  color: var(--risco-tinta);
}

.ak__item-cabeca {
  display: flex;
  align-items: center;
  gap: 10px;
}

.ak__icone {
  display: inline-grid;
  flex: 0 0 auto;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--superficie-2, var(--app-veu));
  color: var(--tinta);
  font-size: 15px;
}

.ak__nome {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 650;
}

.ak__corpo {
  display: grid;
  gap: 3px;
  padding-inline-start: 38px;
}

.ak__dose {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  margin: 0;
  color: var(--tinta);
}

.ak__quantidade {
  font-size: 15px;
  font-weight: 650;
}

.ak__real {
  font-size: 14px;
}

.ak__meta {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.ak__avisos {
  display: grid;
  gap: 2px;
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
  color: var(--tinta);
  font-size: 13px;
}

.ak__avisos li {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.ak__responsavel {
  display: grid;
  gap: 2px;
  margin: 6px 0 0;
  padding-inline-start: 10px;
  border-inline-start: 2px solid var(--app-regua, var(--linha-suave));
  color: var(--tinta);
  font-size: 14px;
  white-space: pre-line;
}

.ak__responsavel small {
  color: var(--tinta-2);
  font-size: 12px;
}

.ak__confirmacoes,
.ak__recusa {
  display: grid;
  gap: 6px;
  padding-inline-start: 38px;
}

.ak__ciente {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 10px;
  color: var(--tinta);
  font-size: 13.5px;
  cursor: pointer;
}

.ak__ciente--falta {
  background: var(--risco-fundo);
}

.ak__motivo {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 0;
  color: var(--tinta);
  font-size: 13.5px;
}

.ak__pedido {
  display: grid;
  gap: 6px;
  padding-top: 14px;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.ak__chave-texto {
  display: grid;
  gap: 2px;
}

.ak__tudo {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 0;
}

@media (prefers-reduced-motion: reduce) {
  .ak__item {
    transition: none;
  }
}
</style>
