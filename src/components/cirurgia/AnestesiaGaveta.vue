<script setup lang="ts">
/**
 * A ficha anestésica (guia "Anestesia, fármacos e monitoração"; PJ-T5R6YP): o anestesista (o da
 * equipe), a técnica, a via aérea, a ASA, o peso da conta, o início e o fim e a observação.
 *
 * - **Peso.** Sem "pesei agora", fica o peso que a ficha já tem (ou o conferido no checklist, o do
 *   exame, o do cadastro). O peso digitado a mais de 10% do conferido pede a confirmação (422
 *   `CONFIRMACAO_PENDENTE` com `pesoDivergente`): a gaveta mostra os dois e o "estou ciente".
 * - **Início e fim** se gravam uma vez só: gravados, viram texto.
 * - **Observação.** Só vai quando muda (o mesmo texto mantém as confirmações gravadas). O fármaco
 *   citado passa pela alergia e pela espécie (confirmar); o controlado sem registro dá 409
 *   `CIRURGIA_CONTROLADO_SEM_REGISTRO`, com a mensagem da API no campo.
 * - As confirmações só vão `true` em resposta ao 422 deste salvamento, nunca guardadas.
 */
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import InputNumber from 'primevue/inputnumber'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import {
  CLASSES_ASA,
  gravarAnestesia,
  OBSERVACAO_DA_ANESTESIA_MAX,
  TECNICAS,
  VIAS_AEREAS,
  type Asa,
  type Cirurgia,
  type FichaAnestesica,
  type Tecnica,
  type ViaAerea,
} from '@/service/parceiro/cirurgia-service'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'

import {
  CONFIRMACAO_DO_TEXTO,
  confirmacoesMarcadas,
  fichaEditavel,
  horaDoIso,
  isoDoQuando,
  quandoInvalido,
  tamanho,
  type ModoDoQuando,
} from './ficha-cirurgica'
import QuandoFoi from './QuandoFoi.vue'

const props = defineProps<{
  atendimentoId: string
  ficha: Cirurgia
  tratarAlterada: (err: unknown) => Promise<boolean>
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ gravou: [ficha: Cirurgia] }>()

const { t } = useI18n()
const rotulos = useRotulosDoCadastro()
const { parceiroQuery } = useParceiroPortal()
const chaveador = criarChaveadorDeIdempotencia()

const tecnica = ref<Tecnica | null>(null)
const viaAerea = ref<ViaAerea>('NENHUMA')
const asa = ref<Asa | null>(null)
const pesei = ref(false)
const pesoKg = ref<number | null>(null)
const modoInicio = ref<ModoDoQuando>('AINDA_NAO')
const horaInicio = ref<Date | null>(null)
const modoFim = ref<ModoDoQuando>('AINDA_NAO')
const horaFim = ref<Date | null>(null)
const observacao = ref('')

type Pendencia = { aviso: string; texto: string }
const pendencias = ref<Pendencia[]>([])
const ciente = ref<Record<string, boolean>>({})
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const alterada = ref(false)
/** O erro que a API apontou num campo (o horário, a observação). */
const erroNoCampo = ref<{ campo: string; mensagem: string } | null>(null)

const anestesia = computed(() => props.ficha.anestesia)
const anestesista = computed(() => props.ficha.equipe.find((m) => m.papel === 'ANESTESISTA'))
const asaMuda = computed(() => fichaEditavel(props.ficha))

watch(aberta, (agora) => {
  if (!agora) return
  const a = anestesia.value
  tecnica.value = a?.tecnica ?? null
  viaAerea.value = a?.viaAerea ?? 'NENHUMA'
  asa.value = props.ficha.asa
  pesei.value = false
  pesoKg.value = null
  modoInicio.value = 'AINDA_NAO'
  horaInicio.value = null
  modoFim.value = 'AINDA_NAO'
  horaFim.value = null
  observacao.value = a?.observacao ?? ''
  pendencias.value = []
  ciente.value = {}
  tentou.value = false
  erro.value = ''
  alterada.value = false
  erroNoCampo.value = null
  chaveador.concluir()
})

/* Mudar o que a API conferiu apaga as confirmações: valiam para o salvamento anterior. */
watch([pesei, pesoKg, observacao], () => {
  pendencias.value = []
  ciente.value = {}
})

/* ---------------------------------------------------------------------------- o peso */

const origemDoPeso = (origem: string) => t(`cirurgia.anestesia.pesoOrigem.${origem}`)

const pesoAtual = computed(() => {
  const a = anestesia.value
  if (a) return { kg: a.pesoKg, origem: a.pesoOrigem }
  const s = props.ficha.sistema
  return s.pesoKg ? { kg: s.pesoKg, origem: s.pesoOrigem ?? 'CADASTRO' } : null
})

const textoDoPesoAtual = computed(() =>
  pesoAtual.value
    ? t('cirurgia.anestesia.gaveta.pesoAtual', {
        peso: rotulos.peso(pesoAtual.value.kg),
        origem: origemDoPeso(pesoAtual.value.origem),
      })
    : t('cirurgia.anestesia.gaveta.semPeso'),
)

/* --------------------------------------------------------------------------- validar */

const faltaTecnica = computed(() => !tecnica.value)
const faltaPeso = computed(() => pesei.value && !pesoKg.value)
const inicioInvalido = computed(
  () => !anestesia.value?.inicioEm && quandoInvalido(modoInicio.value, horaInicio.value),
)
const fimInvalido = computed(
  () => !anestesia.value?.fimEm && quandoInvalido(modoFim.value, horaFim.value),
)
/** O fim só com o início (gravado ou marcado agora). */
const temInicio = computed(
  () => Boolean(anestesia.value?.inicioEm) || modoInicio.value !== 'AINDA_NAO',
)
const fimSemInicio = computed(() => modoFim.value !== 'AINDA_NAO' && !temInicio.value)

const valido = computed(
  () =>
    Boolean(anestesista.value) &&
    !faltaTecnica.value &&
    !faltaPeso.value &&
    !inicioInvalido.value &&
    !fimInvalido.value &&
    !fimSemInicio.value,
)
const faltaCiente = computed(() => pendencias.value.some((p) => !ciente.value[p.aviso]))

/* ------------------------------------------------------------------------- os avisos */

function numero(valor: unknown) {
  const n = Number(valor)
  return Number.isFinite(n) ? rotulos.peso(n) : '-'
}

function lista(valor: unknown) {
  return Array.isArray(valor) ? valor.filter((x) => typeof x === 'string').join(', ') : ''
}

function textoDoAviso(aviso: string, detalhes: Readonly<Record<string, unknown>>) {
  const divergente = (detalhes.pesoDivergente ?? {}) as Record<string, unknown>
  switch (aviso) {
    case 'PESO_DIVERGENTE':
      return divergente.conferidoKg == null
        ? t('cirurgia.aviso.pesoNaoConferidoDaFicha', { informado: numero(divergente.informadoKg) })
        : t('cirurgia.aviso.pesoDivergente', {
            informado: numero(divergente.informadoKg),
            conferido: numero(divergente.conferidoKg),
          })
    case 'ALERGIA':
      return t('cirurgia.aviso.alergiaNoTexto', { farmacos: lista(detalhes.farmacos) })
    case 'ESPECIE_PROIBIDA':
      return t('cirurgia.aviso.especieNoTexto', { farmacos: lista(detalhes.farmacos) })
    default:
      return t('atendimento.receita.aviso.outro')
  }
}

const CONFIRMACAO = {
  ...CONFIRMACAO_DO_TEXTO,
  PESO_DIVERGENTE: 'pesoDivergenteConfirmado',
} as const

/* ------------------------------------------------------------------------------ salvar */

function corpo(): FichaAnestesica {
  const a = anestesia.value
  const texto = observacao.value.trim()
  const textoMudou = texto !== (a?.observacao ?? '')
  const inicioEm = a?.inicioEm ? undefined : isoDoQuando(modoInicio.value, horaInicio.value)
  const fimEm = a?.fimEm ? undefined : isoDoQuando(modoFim.value, horaFim.value)
  return {
    versao: props.ficha.versao,
    anestesistaProfissionalId: anestesista.value!.profissionalId,
    tecnica: tecnica.value!,
    viaAerea: viaAerea.value,
    ...(asaMuda.value ? { asa: asa.value } : {}),
    ...(pesei.value && pesoKg.value ? { pesoKg: pesoKg.value } : {}),
    ...(inicioEm ? { inicioEm } : {}),
    ...(fimEm ? { fimEm } : {}),
    ...(textoMudou ? { observacao: texto || null } : {}),
    ...confirmacoesMarcadas(
      pendencias.value.map((p) => p.aviso),
      ciente.value,
      CONFIRMACAO,
    ),
  }
}

async function salvar() {
  tentou.value = true
  erro.value = ''
  alterada.value = false
  erroNoCampo.value = null
  if (!valido.value || faltaCiente.value) return
  salvando.value = true
  const pedido = corpo()
  try {
    const nova = await gravarAnestesia(
      props.atendimentoId,
      pedido,
      chaveador.para(pedido),
      parceiroQuery(),
    )
    chaveador.concluir()
    aberta.value = false
    emit('gravou', nova)
  } catch (err) {
    if (await props.tratarAlterada(err)) {
      alterada.value = true
      return
    }
    const lido = lerErroDoCadastro(err, t('cirurgia.anestesia.gaveta.erro'))
    const detalhes = err instanceof ApiError ? err.detalhes : {}
    switch (lido.codigo) {
      case 'CONFIRMACAO_PENDENTE': {
        const avisos = Array.isArray(detalhes.avisos) ? (detalhes.avisos as string[]) : []
        pendencias.value = avisos.map((aviso) => ({ aviso, texto: textoDoAviso(aviso, detalhes) }))
        ciente.value = {}
        await nextTick()
        document.querySelector('.ag__pendencias')?.scrollIntoView({ block: 'nearest' })
        return
      }
      case 'CIRURGIA_HORARIO_INVALIDO':
        erroNoCampo.value = {
          campo: detalhes.campo === 'fimEm' ? 'fim' : 'inicio',
          mensagem: lido.mensagem,
        }
        return
      case 'CIRURGIA_CONTROLADO_SEM_REGISTRO':
      case 'CIRURGIA_TEXTO_LONGO_DEMAIS':
      case 'CIRURGIA_FARMACOS_CITADOS_DEMAIS':
        erroNoCampo.value = { campo: 'observacao', mensagem: lido.mensagem }
        return
      case 'PESO_AUSENTE':
        pesei.value = true
        erroNoCampo.value = { campo: 'peso', mensagem: lido.mensagem }
        return
      default:
        erro.value = lido.mensagem
    }
  } finally {
    salvando.value = false
  }
}

/* ---------------------------------------------------------------------------- opções */

const opcoesDeTecnica = computed(() =>
  TECNICAS.map((valor) => ({ valor, rotulo: t(`cirurgia.anestesia.tecnica.${valor}`) })),
)
const opcoesDeVia = computed(() =>
  VIAS_AEREAS.map((valor) => ({ valor, rotulo: t(`cirurgia.anestesia.viaAerea.${valor}`) })),
)
const opcoesDeAsa = computed(() => CLASSES_ASA.map((valor) => ({ valor, rotulo: valor })))

const erroDe = (campo: string) =>
  erroNoCampo.value?.campo === campo ? erroNoCampo.value.mensagem : ''
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('cirurgia.anestesia.gaveta.titulo')"
    icone="ph ph-syringe"
    largura="34rem"
  >
    <form id="cirurgia-anestesia" class="eg" novalidate @submit.prevent="salvar">
      <p v-if="alterada" class="eg__aviso" role="alert">
        <i class="ph ph-arrows-clockwise" aria-hidden="true" />
        <span>{{ t('cirurgia.gaveta.alterada') }}</span>
      </p>

      <section class="eg__secao">
        <span class="eg__rotulo">{{ t('cirurgia.anestesia.campo.anestesista') }}</span>
        <p v-if="anestesista" class="ag__fixo">
          <i class="ph ph-user" aria-hidden="true" />
          <span>{{ anestesista.nome }}</span>
        </p>
        <p v-else class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ t('cirurgia.anestesia.gaveta.semAnestesista') }}</span>
        </p>
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="ag-tecnica">{{
          t('cirurgia.anestesia.campo.tecnica')
        }}</label>
        <Select
          v-model="tecnica"
          input-id="ag-tecnica"
          :options="opcoesDeTecnica"
          option-label="rotulo"
          option-value="valor"
          :placeholder="t('cirurgia.anestesia.gaveta.escolher')"
          :invalid="tentou && faltaTecnica"
          :disabled="salvando"
        />
        <small v-if="tentou && faltaTecnica" class="eg__invalido">
          {{ t('cirurgia.anestesia.gaveta.faltaTecnica') }}
        </small>
      </section>

      <section class="eg__secao">
        <span id="ag-via-rotulo" class="eg__rotulo">{{
          t('cirurgia.anestesia.campo.viaAerea')
        }}</span>
        <SelectButton
          v-model="viaAerea"
          :options="opcoesDeVia"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          aria-labelledby="ag-via-rotulo"
          :disabled="salvando"
        />
      </section>

      <section class="eg__secao">
        <span id="ag-asa-rotulo" class="eg__rotulo">{{ t('cirurgia.anestesia.campo.asa') }}</span>
        <SelectButton
          v-model="asa"
          :options="opcoesDeAsa"
          option-label="rotulo"
          option-value="valor"
          aria-labelledby="ag-asa-rotulo"
          :disabled="salvando || !asaMuda"
        />
        <small v-if="!asaMuda" class="eg__dica">{{
          t('cirurgia.anestesia.gaveta.asaFechada')
        }}</small>
      </section>

      <section class="eg__secao">
        <span class="eg__rotulo">{{ t('cirurgia.anestesia.campo.peso') }}</span>
        <p class="eg__dica ag__peso-atual">{{ textoDoPesoAtual }}</p>
        <label class="ag__marcar" for="ag-pesei">
          <Checkbox v-model="pesei" input-id="ag-pesei" binary :disabled="salvando" />
          <span>{{ t('cirurgia.anestesia.gaveta.pesei') }}</span>
        </label>
        <InputNumber
          v-if="pesei"
          v-model="pesoKg"
          input-id="ag-peso"
          class="ag__numero"
          :min="0.01"
          :max="999"
          :max-fraction-digits="3"
          suffix=" kg"
          :aria-label="t('cirurgia.anestesia.gaveta.pesoNovo')"
          :invalid="(tentou && faltaPeso) || Boolean(erroDe('peso'))"
          :disabled="salvando"
        />
        <small v-if="erroDe('peso')" class="eg__invalido">{{ erroDe('peso') }}</small>
        <small v-else-if="tentou && faltaPeso" class="eg__invalido">
          {{ t('cirurgia.anestesia.gaveta.faltaPeso') }}
        </small>
        <small v-else-if="pesei" class="eg__dica">{{
          t('cirurgia.anestesia.gaveta.peseiDica')
        }}</small>
      </section>

      <section v-if="anestesia?.inicioEm" class="eg__secao">
        <span class="eg__rotulo">{{ t('cirurgia.anestesia.campo.inicio') }}</span>
        <p class="ag__fixo ui-num">
          <i class="ph ph-lock-simple" aria-hidden="true" />
          <span>{{
            t('cirurgia.anestesia.gaveta.gravado', { hora: horaDoIso(anestesia.inicioEm) })
          }}</span>
        </p>
      </section>
      <QuandoFoi
        v-else
        id="ag-inicio"
        v-model:modo="modoInicio"
        v-model:hora="horaInicio"
        :rotulo="t('cirurgia.anestesia.campo.inicio')"
        opcional
        :tentou="tentou"
        :erro="erroDe('inicio')"
        :disabled="salvando"
      />

      <section v-if="anestesia?.fimEm" class="eg__secao">
        <span class="eg__rotulo">{{ t('cirurgia.anestesia.campo.fim') }}</span>
        <p class="ag__fixo ui-num">
          <i class="ph ph-lock-simple" aria-hidden="true" />
          <span>{{
            t('cirurgia.anestesia.gaveta.gravado', { hora: horaDoIso(anestesia.fimEm) })
          }}</span>
        </p>
      </section>
      <template v-else>
        <QuandoFoi
          id="ag-fim"
          v-model:modo="modoFim"
          v-model:hora="horaFim"
          :rotulo="t('cirurgia.anestesia.campo.fim')"
          opcional
          :tentou="tentou"
          :erro="erroDe('fim') || (fimSemInicio ? t('cirurgia.anestesia.gaveta.fimSemInicio') : '')"
          :disabled="salvando"
        />
      </template>

      <section class="eg__secao">
        <label class="eg__rotulo" for="ag-observacao">
          {{ t('cirurgia.anestesia.campo.observacao') }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </label>
        <Textarea
          id="ag-observacao"
          v-model="observacao"
          rows="3"
          auto-resize
          :maxlength="OBSERVACAO_DA_ANESTESIA_MAX"
          :invalid="Boolean(erroDe('observacao'))"
          :disabled="salvando"
        />
        <small v-if="erroDe('observacao')" class="eg__invalido" role="alert">
          {{ erroDe('observacao') }}
        </small>
        <small v-else class="eg__dica">
          {{
            t('cirurgia.anestesia.gaveta.observacaoDica', {
              n: tamanho(observacao),
              max: OBSERVACAO_DA_ANESTESIA_MAX,
            })
          }}
        </small>
      </section>

      <section v-if="pendencias.length" class="eg__secao ag__pendencias">
        <span class="eg__rotulo">{{ t('cirurgia.confirme') }}</span>
        <label
          v-for="item in pendencias"
          :key="item.aviso"
          class="ag__marcar"
          :for="`ag-ciente-${item.aviso}`"
        >
          <Checkbox
            v-model="ciente[item.aviso]"
            :input-id="`ag-ciente-${item.aviso}`"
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
        form="cirurgia-anestesia"
        icon="ph ph-check"
        :label="t('cirurgia.anestesia.gaveta.salvar')"
        :loading="salvando"
        :disabled="!anestesista || faltaCiente"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.ag__fixo {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
}

.ag__fixo i {
  color: var(--tinta-2);
}

.ag__peso-atual {
  margin: 0;
}

.ag__numero {
  width: 10rem;
}

.ag__pendencias {
  padding: 12px 14px;
  border: 1px solid var(--linha);
  border-radius: var(--raio-controle);
  background: color-mix(in oklab, var(--atencao-fundo) 45%, transparent);
}

.ag__marcar {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.45;
  cursor: pointer;
}
</style>
