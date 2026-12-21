<script setup lang="ts">
/**
 * Registrar um fármaco na ficha anestésica (guia "Anestesia, fármacos e monitoração"; PJ-T5R6YP).
 * A mesma conta da receita, feita pela API: a gaveta pede a **prévia** a cada mudança e mostra a conta
 * passo a passo, o mg que o animal recebe, a faixa do catálogo e os avisos. A tela nunca calcula.
 *
 * - Só medicamento do catálogo (o nome livre a API recusa).
 * - O `pesoKg` só vai quando a pessoa pesou o animal agora: o campo nunca vem preenchido com o
 *   peso da ficha.
 * - Acima de 3 vezes o teto do catálogo, a API recusa (`DOSE_MUITO_ACIMA_DA_FAIXA`), já na prévia
 *   e no registro, nem confirmando: a gaveta mostra a mensagem dela no campo da dose.
 * - O registro sem a confirmação pedida dá 422 `CONFIRMACAO_PENDENTE`: cada aviso ganha o "estou
 *   ciente", e só os marcados vão no reenvio. Mudar a dose, o peso ou o medicamento apaga tudo.
 * - A resposta é só o fármaco e as versões: quem abriu troca o item na lista que já tem.
 *
 * **A busca do medicamento** (pedido de 20/12: "Dipirona" não aparecia). Eram duas causas: a busca
 * ia com a espécie, e a API só devolve, com ela, o medicamento com dose cadastrada para a espécie (a
 * Dipirona da clínica, sem dose por espécie, sumia); e a tela só buscava a partir de 2 letras. Agora a
 * busca vai sem espécie: a conta usa a faixa da espécie ou, sem ela, a geral, e a espécie proibida
 * vira aviso com "estou ciente" (é a API que decide, na prévia). O catálogo pequeno vem inteiro ao
 * abrir e se filtra aqui, por qualquer parte do nome, do princípio ou do sinônimo, sem acento e sem
 * caixa, e a lista abre no foco; o grande vai à API a cada letra, só valendo a resposta mais nova.
 */
import AutoComplete from 'primevue/autocomplete'
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import InputNumber from 'primevue/inputnumber'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import {
  BUSCA_LIMITE,
  buscarMedicamentos,
  numeroDoPasso,
  type Medicamento,
} from '@/service/parceiro/catalogos-service'
import {
  CONFIRMACAO_DO_AVISO,
  MOMENTOS_DO_FARMACO,
  previaDoFarmaco,
  registrarFarmaco,
  type Cirurgia,
  type FarmacoRegistrado,
  type MomentoDoFarmacoNaFicha,
  type NovoFarmaco,
  type PedidoDeFarmaco,
  type PreviaDoFarmaco,
} from '@/service/parceiro/cirurgia-service'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'

import {
  confirmacoesMarcadas,
  filtrarMedicamentos,
  isoDoQuando,
  quandoInvalido,
  semAcento,
  type ModoDoQuando,
} from './ficha-cirurgica'
import QuandoFoi from './QuandoFoi.vue'

const props = defineProps<{
  atendimentoId: string
  ficha: Cirurgia
  /** A espécie do paciente. A busca não filtra por ela (a conta da API é que usa a faixa dela). */
  especie: string
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ registrou: [registro: FarmacoRegistrado] }>()

const { t, te } = useI18n()
const rotulos = useRotulosDoCadastro()
const { parceiroQuery } = useParceiroPortal()
const chaveador = criarChaveadorDeIdempotencia()

type Modo = 'PESO' | 'QUANTIDADE'
type Via = PedidoDeFarmaco['via']

const momento = ref<MomentoDoFarmacoNaFicha | null>(null)
const medicamento = ref<Medicamento | null>(null)
const sugestoes = ref<Medicamento[]>([])
const via = ref<Via | null>(null)
const modo = ref<Modo>('PESO')
const mgPorKg = ref<number | null>(null)
const quantidade = ref<number | null>(null)
const pesei = ref(false)
const pesoKg = ref<number | null>(null)
const modoQuando = ref<ModoDoQuando>('AGORA')
const hora = ref<Date | null>(null)

const previa = ref<PreviaDoFarmaco | null>(null)
const calculando = ref(false)
/** O que a prévia recusou (a dose acima de 3x o teto, o peso que falta): a mensagem da API. */
const erroDaConta = ref('')

type Pendencia = { aviso: string; texto: string }
const pendencias = ref<Pendencia[]>([])
const ciente = ref<Record<string, boolean>>({})
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const erroDoHorario = ref('')

watch(aberta, (agora) => {
  if (!agora) return
  momento.value = props.ficha.fase === 'PRE_OPERATORIO' ? 'PRE_ANESTESICO' : null
  medicamento.value = null
  sugestoes.value = []
  via.value = null
  modo.value = 'PESO'
  mgPorKg.value = null
  quantidade.value = null
  pesei.value = false
  pesoKg.value = null
  modoQuando.value = 'AGORA'
  hora.value = null
  previa.value = null
  erroDaConta.value = ''
  pendencias.value = []
  ciente.value = {}
  tentou.value = false
  erro.value = ''
  erroDoHorario.value = ''
  chaveador.concluir()
  void carregarCatalogo()
})

/* ---------------------------------------------------------------------- o medicamento */

/** Até aqui o catálogo vem inteiro e se filtra na tela; o limite da API é 50. */
const CATALOGO_LIMITE = 50

const catalogo = ref<Medicamento[] | null>(null)
/** Menos que o limite: é o catálogo todo (o filtro local responde sozinho). */
const catalogoCompleto = computed(
  () => catalogo.value !== null && catalogo.value.length < CATALOGO_LIMITE,
)
const buscando = ref(false)
let carregamento: Promise<void> | null = null
/** Só a resposta da busca mais nova vale (a API de dev leva mais de um segundo). */
let rodada = 0

function carregarCatalogo() {
  carregamento = buscarMedicamentos({ limite: CATALOGO_LIMITE }, parceiroQuery())
    .then((lista) => {
      catalogo.value = lista
    })
    .catch(() => {
      /* Sem a lista inteira, a busca vai à API a cada letra. */
    })
    .finally(() => {
      carregamento = null
    })
  return carregamento
}

async function buscar(evento: { query: string }) {
  const termo = evento.query
  const minha = ++rodada
  if (carregamento) {
    buscando.value = true
    await carregamento
    if (minha !== rodada) return
  }
  if (catalogoCompleto.value || !semAcento(termo)) {
    buscando.value = false
    sugestoes.value = filtrarMedicamentos(catalogo.value ?? [], termo)
    return
  }
  buscando.value = true
  try {
    const daApi = await buscarMedicamentos({ q: termo, limite: BUSCA_LIMITE }, parceiroQuery())
    if (minha !== rodada) return
    /* A API acha por semelhança (traz "Amoxicilina" para "tram"): o filtro local põe o que contém o
       termo na frente; sem nenhum que contenha, fica o que ela achou. */
    const juntos = new Map([...(catalogo.value ?? []), ...daApi].map((m) => [m.id, m]))
    const contem = filtrarMedicamentos([...juntos.values()], termo)
    sugestoes.value = contem.length ? contem : daApi
  } catch {
    if (minha === rodada) sugestoes.value = filtrarMedicamentos(catalogo.value ?? [], termo)
  } finally {
    if (minha === rodada) buscando.value = false
  }
}

function escolher(item: Medicamento | null) {
  medicamento.value = item
  if (!item) return
  const vias = item.viasPermitidas as Via[]
  if (vias.length === 1) via.value = vias[0]!
  else if (via.value && !vias.includes(via.value)) via.value = null
}

const opcoesDeMomento = computed(() =>
  MOMENTOS_DO_FARMACO.map((valor) => ({ valor, rotulo: t(`cirurgia.farmaco.momento.${valor}`) })),
)
const opcoesDeVia = computed(() =>
  ((medicamento.value?.viasPermitidas ?? []) as Via[]).map((valor) => ({
    valor,
    rotulo: t(`clinico.bulario.api.via.${valor}`),
  })),
)
const opcoesDeModo = computed(() => [
  { valor: 'PESO', rotulo: t('cirurgia.farmaco.gaveta.porPeso') },
  { valor: 'QUANTIDADE', rotulo: t('cirurgia.farmaco.gaveta.porQuantidade') },
])

const unidade = computed(() => medicamento.value?.unidadeApresentacao ?? 'ML')
const nomeDaUnidade = (codigo: string, n: number | null) =>
  t(`clinico.bulario.api.unidade.${codigo}`, n ?? 2)

/* ---------------------------------------------------------------------------- o peso */

const pesoDaFicha = computed(() => {
  const a = props.ficha.anestesia
  if (!a) return ''
  return t('cirurgia.farmaco.gaveta.pesoDaFicha', {
    peso: rotulos.peso(a.pesoKg),
    origem: t(`cirurgia.anestesia.pesoOrigem.${a.pesoOrigem}`),
  })
})

/* --------------------------------------------------------------------------- a prévia */

const temDose = computed(() =>
  modo.value === 'PESO' ? Boolean(mgPorKg.value) : Boolean(quantidade.value),
)
const prontoParaConta = computed(
  () =>
    Boolean(momento.value && medicamento.value && via.value && temDose.value) &&
    (!pesei.value || Boolean(pesoKg.value)),
)

function pedido(): PedidoDeFarmaco {
  return {
    momento: momento.value!,
    medicamentoId: medicamento.value!.id,
    via: via.value!,
    ...(modo.value === 'PESO'
      ? { mgPorKg: mgPorKg.value! }
      : { quantidade: quantidade.value!, unidade: unidade.value }),
    ...(pesei.value && pesoKg.value ? { pesoKg: pesoKg.value } : {}),
  }
}

let espera: ReturnType<typeof setTimeout> | undefined
let pedidoAtual = 0

async function fazerConta() {
  if (!prontoParaConta.value) {
    previa.value = null
    erroDaConta.value = ''
    return
  }
  const numero = ++pedidoAtual
  calculando.value = true
  try {
    const r = await previaDoFarmaco(props.atendimentoId, pedido(), parceiroQuery())
    if (numero !== pedidoAtual) return
    previa.value = r
    erroDaConta.value = ''
  } catch (err) {
    if (numero !== pedidoAtual) return
    previa.value = null
    erroDaConta.value = lerErroDoCadastro(err, t('cirurgia.farmaco.gaveta.erroDaConta')).mensagem
  } finally {
    if (numero === pedidoAtual) calculando.value = false
  }
}

/* Mudar o que entra na conta refaz a prévia e apaga as confirmações (valiam para a conta antiga). */
watch([momento, medicamento, via, modo, mgPorKg, quantidade, pesei, pesoKg], () => {
  pendencias.value = []
  ciente.value = {}
  clearTimeout(espera)
  espera = setTimeout(() => void fazerConta(), 350)
})

onBeforeUnmount(() => clearTimeout(espera))

function num(valor: number | null | undefined, casas = 2) {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return ''
  return new Intl.NumberFormat(rotulos.intl(), { maximumFractionDigits: casas }).format(valor)
}

/** "8 kg × 2 mg/kg = 16 mg" e "16 mg ÷ 50 mg/mL = 0,32 mL", da API. */
const passos = computed(() =>
  (previa.value?.passos ?? []).flatMap((passo) => {
    const p = passo.params as Record<string, unknown>
    if (passo.tipo === 'PESO_POR_DOSE') {
      return [
        t('clinico.bulario.api.dose.passoPeso', {
          peso: num(numeroDoPasso(p, 'pesoKg')),
          dose: num(numeroDoPasso(p, 'mgPorKg'), 3),
          mg: num(numeroDoPasso(p, 'mg')),
        }),
      ]
    }
    if (passo.tipo === 'DOSE_POR_CONCENTRACAO') {
      const q = numeroDoPasso(p, 'quantidade')
      const codigo = typeof p.unidade === 'string' ? p.unidade : unidade.value
      return [
        t('clinico.bulario.api.dose.passoConcentracao', {
          mg: num(numeroDoPasso(p, 'mg')),
          concentracao: num(numeroDoPasso(p, 'concentracao')),
          unidade: nomeDaUnidade(codigo, 1),
          quantidade: num(q, 3),
          unidades: nomeDaUnidade(codigo, q),
        }),
      ]
    }
    return []
  }),
)

const resultado = computed(() => {
  const r = previa.value
  if (!r) return ''
  const dose = `${num(r.quantidade, 3)} ${nomeDaUnidade(r.unidade, r.quantidade)}`
  return r.mgReal !== null
    ? t('cirurgia.farmaco.gaveta.resultado', { dose, mg: num(r.mgReal) })
    : dose
})

const faixa = computed(() => {
  const f = previa.value?.faixa as
    | { mgKgMin?: number; mgKgMax?: number; origem?: string }
    | undefined
  if (!f || f.mgKgMin == null || f.mgKgMax == null) return ''
  return t(
    f.origem === 'ESPECIE'
      ? 'clinico.bulario.api.dose.faixaEspecie'
      : 'clinico.bulario.api.dose.faixaGeral',
    { min: num(f.mgKgMin), max: num(f.mgKgMax) },
  )
})

const pesoDaConta = computed(() => {
  const r = previa.value
  if (!r) return ''
  return t('cirurgia.farmaco.gaveta.pesoDaConta', {
    peso: rotulos.peso(r.pesoKg),
    origem: t(`cirurgia.anestesia.pesoOrigem.${r.pesoOrigem}`),
  })
})

/** Os avisos da dose (alergia, espécie, faixa, cuidados), com os textos do bulário. */
const avisosDaPrevia = computed(() =>
  ((previa.value?.avisos ?? []) as Record<string, unknown>[]).flatMap((aviso) => {
    const codigo = typeof aviso.codigo === 'string' ? aviso.codigo : ''
    const chave = `clinico.bulario.api.aviso.${codigo}`
    if (!codigo || !te(chave)) return []
    const cuidado = typeof aviso.cuidado === 'string' ? aviso.cuidado : ''
    const base = t(chave, { cuidado: cuidado ? t(`clinico.bulario.api.cuidado.${cuidado}`) : '' })
    const detalhe = typeof aviso.detalhe === 'string' ? aviso.detalhe : ''
    return [detalhe ? `${base}: ${detalhe}` : base]
  }),
)

/* ------------------------------------------------------------------- as confirmações */

function textoDoAviso(aviso: string, detalhes: Readonly<Record<string, unknown>>) {
  const dose = (detalhes.dose ?? {}) as Record<string, unknown>
  const faixaPedida = (detalhes.faixa ?? {}) as Record<string, unknown>
  const peso = (detalhes.peso ?? {}) as Record<string, unknown>
  const divergente = (detalhes.pesoDivergente ?? {}) as Record<string, unknown>
  const naoConferido = (detalhes.pesoNaoConferido ?? {}) as Record<string, unknown>
  const kg = (valor: unknown) => {
    const n = Number(valor)
    return Number.isFinite(n) ? rotulos.peso(n) : '-'
  }
  switch (aviso) {
    case 'ALERGIA':
    case 'ESPECIE_PROIBIDA':
      return t(`atendimento.receita.aviso.${aviso}`)
    case 'DOSE_ARREDONDADA':
      return t('atendimento.receita.aviso.DOSE_ARREDONDADA', {
        real: num(Number(dose.mgReal)),
        calculado: num(Number(dose.mgCalculado)),
      })
    case 'FORA_DA_FAIXA':
      return t(
        faixaPedida.origem === 'ESPECIE'
          ? 'atendimento.receita.aviso.FORA_DA_FAIXA_ESPECIE'
          : 'atendimento.receita.aviso.FORA_DA_FAIXA',
        { min: num(Number(faixaPedida.mgKgMin)), max: num(Number(faixaPedida.mgKgMax)) },
      )
    case 'PESO_IMPLAUSIVEL':
      return t('atendimento.receita.aviso.PESO_IMPLAUSIVEL', {
        kg: num(Number(peso.kg)),
        limite: num(Number(peso.limiteKg)),
      })
    case 'PESO_DIVERGENTE':
      return divergente.conferidoKg == null
        ? t('cirurgia.aviso.pesoNaoConferidoDaFicha', { informado: kg(divergente.informadoKg) })
        : t('cirurgia.aviso.pesoDivergente', {
            informado: kg(divergente.informadoKg),
            conferido: kg(divergente.conferidoKg),
          })
    case 'PESO_NAO_CONFERIDO':
      return t('cirurgia.aviso.pesoNaoConferido', { informado: kg(naoConferido.informadoKg) })
    default:
      return t('atendimento.receita.aviso.outro')
  }
}

const faltaCiente = computed(() => pendencias.value.some((p) => !ciente.value[p.aviso]))

/* --------------------------------------------------------------------------- registrar */

const horarioInvalido = computed(() => quandoInvalido(modoQuando.value, hora.value))

const valido = computed(() => prontoParaConta.value && !horarioInvalido.value)

async function registrar() {
  tentou.value = true
  erro.value = ''
  erroDoHorario.value = ''
  if (!valido.value || faltaCiente.value) return
  salvando.value = true
  const corpo: NovoFarmaco = {
    ...pedido(),
    aplicadoEm: isoDoQuando(modoQuando.value, hora.value)!,
    ...confirmacoesMarcadas(
      pendencias.value.map((p) => p.aviso),
      ciente.value,
      CONFIRMACAO_DO_AVISO,
    ),
  }
  try {
    const registro = await registrarFarmaco(
      props.atendimentoId,
      corpo,
      chaveador.para({ ...corpo, aplicadoEm: undefined }),
      parceiroQuery(),
    )
    chaveador.concluir()
    aberta.value = false
    emit('registrou', registro)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cirurgia.farmaco.gaveta.erro'))
    const detalhes = err instanceof ApiError ? err.detalhes : {}
    switch (lido.codigo) {
      case 'CONFIRMACAO_PENDENTE': {
        const avisos = Array.isArray(detalhes.avisos) ? (detalhes.avisos as string[]) : []
        pendencias.value = avisos.map((aviso) => ({ aviso, texto: textoDoAviso(aviso, detalhes) }))
        ciente.value = {}
        await nextTick()
        document.querySelector('.fg__pendencias')?.scrollIntoView({ block: 'nearest' })
        return
      }
      case 'DOSE_MUITO_ACIMA_DA_FAIXA':
      case 'PRESCRICAO_INVALIDA':
        previa.value = null
        erroDaConta.value = lido.mensagem
        return
      case 'CIRURGIA_HORARIO_INVALIDO':
        erroDoHorario.value = lido.mensagem
        return
      default:
        erro.value = lido.mensagem
    }
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('cirurgia.farmaco.gaveta.titulo')"
    icone="ph ph-pill"
    largura="36rem"
  >
    <form id="cirurgia-farmaco" class="eg" novalidate @submit.prevent="registrar">
      <section class="eg__secao">
        <label class="eg__rotulo" for="fg-momento">{{
          t('cirurgia.farmaco.gaveta.momento')
        }}</label>
        <Select
          v-model="momento"
          input-id="fg-momento"
          :options="opcoesDeMomento"
          option-label="rotulo"
          option-value="valor"
          :placeholder="t('cirurgia.anestesia.gaveta.escolher')"
          :invalid="tentou && !momento"
          :disabled="salvando"
        />
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="fg-medicamento">
          {{ t('cirurgia.farmaco.gaveta.medicamento') }}
        </label>
        <AutoComplete
          :model-value="medicamento"
          input-id="fg-medicamento"
          :suggestions="sugestoes"
          option-label="nome"
          :placeholder="t('cirurgia.farmaco.gaveta.buscar')"
          :invalid="tentou && !medicamento"
          :disabled="salvando"
          :loading="buscando"
          :delay="catalogoCompleto ? 0 : 300"
          :min-length="1"
          :empty-search-message="t('cirurgia.farmaco.gaveta.nenhum')"
          complete-on-focus
          dropdown
          dropdown-icon="ph ph-caret-down"
          force-selection
          @complete="buscar"
          @update:model-value="
            (valor: unknown) =>
              escolher(valor && typeof valor === 'object' ? (valor as Medicamento) : null)
          "
        >
          <template #option="{ option }">
            <span class="fg__opcao">
              <strong>{{ (option as Medicamento).nome }}</strong>
              <small>{{ (option as Medicamento).principioAtivo }}</small>
            </span>
          </template>
        </AutoComplete>
        <small class="eg__dica">{{ t('cirurgia.farmaco.gaveta.soCatalogo') }}</small>
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="fg-via">{{ t('cirurgia.farmaco.gaveta.via') }}</label>
        <Select
          v-model="via"
          input-id="fg-via"
          :options="opcoesDeVia"
          option-label="rotulo"
          option-value="valor"
          :placeholder="t('cirurgia.anestesia.gaveta.escolher')"
          :invalid="tentou && !via"
          :disabled="salvando || !medicamento"
        />
      </section>

      <section class="eg__secao">
        <span id="fg-dose-rotulo" class="eg__rotulo">{{ t('cirurgia.farmaco.gaveta.dose') }}</span>
        <SelectButton
          v-model="modo"
          :options="opcoesDeModo"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          aria-labelledby="fg-dose-rotulo"
          :disabled="salvando"
        />
        <InputNumber
          v-if="modo === 'PESO'"
          v-model="mgPorKg"
          input-id="fg-mgkg"
          class="fg__numero"
          :min="0"
          :max="9999"
          :max-fraction-digits="3"
          suffix=" mg/kg"
          :aria-label="t('cirurgia.farmaco.gaveta.mgPorKg')"
          :invalid="(tentou && !mgPorKg) || Boolean(erroDaConta)"
          :disabled="salvando"
        />
        <InputNumber
          v-else
          v-model="quantidade"
          input-id="fg-quantidade"
          class="fg__numero"
          :min="0"
          :max="99999"
          :max-fraction-digits="3"
          :suffix="` ${nomeDaUnidade(unidade, quantidade)}`"
          :aria-label="t('cirurgia.farmaco.gaveta.quantidade')"
          :invalid="(tentou && !quantidade) || Boolean(erroDaConta)"
          :disabled="salvando"
        />
      </section>

      <section class="eg__secao">
        <span class="eg__rotulo">{{ t('cirurgia.anestesia.campo.peso') }}</span>
        <p v-if="pesoDaFicha" class="eg__dica fg__peso">{{ pesoDaFicha }}</p>
        <label class="fg__marcar" for="fg-pesei">
          <Checkbox v-model="pesei" input-id="fg-pesei" binary :disabled="salvando" />
          <span>{{ t('cirurgia.anestesia.gaveta.pesei') }}</span>
        </label>
        <InputNumber
          v-if="pesei"
          v-model="pesoKg"
          input-id="fg-peso"
          class="fg__numero"
          :min="0.01"
          :max="999"
          :max-fraction-digits="3"
          suffix=" kg"
          :aria-label="t('cirurgia.anestesia.gaveta.pesoNovo')"
          :invalid="tentou && !pesoKg"
          :disabled="salvando"
        />
        <small v-if="pesei" class="eg__dica">{{ t('cirurgia.farmaco.gaveta.peseiDica') }}</small>
      </section>

      <!-- A conta da API: nunca feita aqui. -->
      <section
        v-if="previa || erroDaConta || calculando"
        class="eg__secao fg__conta"
        :aria-busy="calculando"
        aria-live="polite"
      >
        <span class="eg__rotulo">{{ t('cirurgia.farmaco.gaveta.conta') }}</span>
        <p v-if="erroDaConta" class="eg__erro" role="alert">
          <i class="ph ph-prohibit" aria-hidden="true" />
          <span>{{ erroDaConta }}</span>
        </p>
        <template v-else-if="previa">
          <ol v-if="passos.length" class="fg__passos">
            <li v-for="(passo, indice) in passos" :key="indice" class="ui-num">{{ passo }}</li>
          </ol>
          <p class="fg__resultado ui-num">{{ resultado }}</p>
          <p class="eg__dica fg__linha-da-conta">{{ pesoDaConta }}</p>
          <p v-if="faixa" class="eg__dica fg__linha-da-conta">{{ faixa }}</p>
          <ul v-if="avisosDaPrevia.length" class="fg__avisos">
            <li v-for="(aviso, indice) in avisosDaPrevia" :key="indice">
              <i class="ph ph-warning" aria-hidden="true" />
              <span>{{ aviso }}</span>
            </li>
          </ul>
          <p v-if="previa.controladoForaDoSistema" class="eg__dica fg__linha-da-conta">
            <i class="ph ph-lock-key" aria-hidden="true" />
            {{ t('cirurgia.farmaco.controlado') }}
          </p>
          <p v-if="previa.confirmacoesPendentes.length" class="eg__dica fg__linha-da-conta">
            {{
              t(
                'cirurgia.farmaco.gaveta.vaiPedir',
                { n: previa.confirmacoesPendentes.length },
                previa.confirmacoesPendentes.length,
              )
            }}
          </p>
        </template>
        <p v-else class="eg__dica">{{ t('cirurgia.farmaco.gaveta.calculando') }}</p>
      </section>

      <QuandoFoi
        id="fg-quando"
        v-model:modo="modoQuando"
        v-model:hora="hora"
        :rotulo="t('cirurgia.farmaco.gaveta.quando')"
        :tentou="tentou"
        :erro="erroDoHorario"
        :disabled="salvando"
      />

      <section v-if="pendencias.length" class="eg__secao fg__pendencias">
        <span class="eg__rotulo">{{ t('cirurgia.confirme') }}</span>
        <label
          v-for="item in pendencias"
          :key="item.aviso"
          class="fg__marcar"
          :for="`fg-ciente-${item.aviso}`"
        >
          <Checkbox
            v-model="ciente[item.aviso]"
            :input-id="`fg-ciente-${item.aviso}`"
            binary
            :disabled="salvando"
          />
          <span>{{ item.texto }}</span>
        </label>
      </section>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </form>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('cirurgia.cancelar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="cirurgia-farmaco"
        icon="ph ph-check"
        :label="t('cirurgia.farmaco.gaveta.registrar')"
        :loading="salvando"
        :disabled="faltaCiente || Boolean(erroDaConta)"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.fg__opcao {
  display: grid;
  gap: 2px;
}

.fg__opcao small {
  color: var(--tinta-2);
}

.fg__numero {
  width: 11rem;
}

.fg__peso {
  margin: 0;
}

.fg__marcar {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.45;
  cursor: pointer;
}

/* A conta: o resultado em destaque, os passos e a faixa como notas. */
.fg__conta {
  gap: 6px;
  padding: 12px 14px;
  border: 1px solid var(--linha);
  border-radius: var(--raio-controle);
  background: var(--superficie-2);
}

.fg__passos {
  display: grid;
  gap: 2px;
  margin: 0;
  padding-inline-start: 18px;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.fg__resultado {
  margin: 2px 0 0;
  color: var(--tinta);
  font-size: 16px;
  font-weight: 700;
}

.fg__linha-da-conta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
}

.fg__avisos {
  display: grid;
  gap: 4px;
  margin: 2px 0 0;
  padding: 0;
  list-style: none;
}

.fg__avisos li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--tinta);
  font-size: 13.5px;
  line-height: 1.45;
}

.fg__avisos i {
  margin-top: 2px;
  color: var(--atencao-tinta);
}

.fg__pendencias {
  padding: 12px 14px;
  border: 1px solid var(--linha);
  border-radius: var(--raio-controle);
  background: color-mix(in oklab, var(--atencao-fundo) 45%, transparent);
}
</style>
