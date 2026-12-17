<script setup lang="ts">
/**
 * Concluir ou dispensar um passo do plano (PJ-7I6JYD; guia `plano-cronico.md`, "Passos").
 *
 * Concluir: a pesagem pede o peso (0,1 a 200 kg; o peso vai ao app como aferido pela clínica). Peso
 * acima do plausível para a espécie volta 422 `PLANO_PESO_IMPLAUSIVEL`: a gaveta mostra a frase da
 * API e o botão vira "Confirmar", que reenvia com `confirmarPesoImplausivel`. A reavaliação da
 * medicação pede a decisão; com "Ajustar" a resposta traz `aviso: ABRIR_ATENDIMENTO`, e a tela do
 * plano avisa para abrir um atendimento para a nova receita. Retorno e exame concluem à mão com a
 * nota, se houver.
 *
 * Dispensar pede o motivo (até 300). Outra pessoa fechou o passo antes (409
 * `PLANO_PASSO_JA_CONCLUIDO`) ou mudou o plano (`PLANO_ALTERADO`): a gaveta fecha e a tela relê.
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import {
  concluirPasso,
  DECISOES_DA_REAVALIACAO,
  dispensarPasso,
  LIMITES_DO_PLANO,
  type ConclusaoDoPasso,
  type DecisaoDaReavaliacao,
  type PassoDoPlano,
  type PlanoDeAcompanhamento,
} from '@/service/parceiro/planos-service'

import { ICONE_DO_KIND, useRotulosDoPlano } from './useRotulosDoPlano'

const props = defineProps<{
  plano: PlanoDeAcompanhamento
  passo: PassoDoPlano | null
  modo: 'concluir' | 'dispensar'
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{
  feito: [plano: PlanoDeAcompanhamento, aviso: 'ABRIR_ATENDIMENTO' | null]
  conflito: [mensagem: string]
}>()

const { t, locale } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoPlano()
const chaveador = criarChaveadorDeIdempotencia()
const L = LIMITES_DO_PLANO

/** Os erros que dizem "a tela está velha": fecha e relê. */
const CONFLITOS = ['PLANO_PASSO_JA_CONCLUIDO', 'PLANO_ALTERADO', 'PLANO_ENCERRADO']

const pesoKg = ref<number | null>(null)
const decisao = ref<DecisaoDaReavaliacao | null>(null)
const nota = ref('')
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
/** A frase do 422 do peso; com ela, o próximo envio confirma. */
const avisoDoPeso = ref('')

watch(aberta, (agora) => {
  if (!agora) return
  pesoKg.value = props.passo?.pesoKg ?? null
  decisao.value = null
  nota.value = ''
  tentou.value = false
  erro.value = ''
  avisoDoPeso.value = ''
  chaveador.concluir()
})

/* Mudou o peso: a confirmação era do outro número. */
watch(pesoKg, () => {
  avisoDoPeso.value = ''
})

const kind = computed(() => props.passo?.kind ?? 'RETORNO')
const dispensando = computed(() => props.modo === 'dispensar')
const ehPesagem = computed(() => !dispensando.value && kind.value === 'PESAGEM')
const ehReavaliacao = computed(
  () => !dispensando.value && kind.value === 'REAVALIACAO_DE_MEDICACAO',
)

const titulo = computed(() =>
  t(dispensando.value ? 'planoCronico.concluir.tituloDispensar' : 'planoCronico.concluir.titulo', {
    tipo: rotulos.kind(kind.value),
  }),
)

const quando = computed(() => {
  const passo = props.passo
  if (!passo?.dataAlvo) return t('planoCronico.passo.semData')
  return rotulos.dia(passo.dataAlvo, props.plano.hoje)
})

const opcoesDeDecisao = computed(() =>
  DECISOES_DA_REAVALIACAO.map((valor) => ({ valor, rotulo: t(`planoCronico.decisao.${valor}`) })),
)

const pesoValido = computed(
  () => pesoKg.value !== null && pesoKg.value >= L.pesoMinKg && pesoKg.value <= L.pesoMaxKg,
)
const notaDaDispensaValida = computed(() => {
  const tamanho = [...nota.value.trim()].length
  return tamanho >= 1 && tamanho <= L.nota
})

const valido = computed(() => {
  if (dispensando.value) return notaDaDispensaValida.value
  if (ehPesagem.value && !pesoValido.value) return false
  if (ehReavaliacao.value && !decisao.value) return false
  return [...nota.value].length <= L.nota
})

const numero = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 3 }))

const rotuloDoBotao = computed(() => {
  if (dispensando.value) return t('planoCronico.concluir.dispensar')
  if (avisoDoPeso.value && pesoKg.value !== null) {
    return t('planoCronico.concluir.confirmarPeso', { peso: numero.value.format(pesoKg.value) })
  }
  return t('planoCronico.concluir.concluir')
})

function corpoDaConclusao(): ConclusaoDoPasso {
  const corpo: ConclusaoDoPasso = { nota: nota.value.trim() || null }
  if (ehPesagem.value && pesoKg.value !== null) {
    corpo.pesoKg = pesoKg.value
    if (avisoDoPeso.value) corpo.confirmarPesoImplausivel = true
  }
  if (ehReavaliacao.value && decisao.value) corpo.decisao = decisao.value
  return corpo
}

async function salvar() {
  tentou.value = true
  erro.value = ''
  const passo = props.passo
  if (!passo || !valido.value) return

  salvando.value = true
  try {
    if (dispensando.value) {
      const texto = nota.value.trim()
      const plano = await dispensarPasso(
        passo.id,
        texto,
        chaveador.para({ dispensar: passo.id, texto }),
        parceiroQuery(),
      )
      chaveador.concluir()
      aberta.value = false
      emit('feito', plano, null)
      return
    }
    const corpo = corpoDaConclusao()
    const resultado = await concluirPasso(passo.id, corpo, chaveador.para(corpo), parceiroQuery())
    chaveador.concluir()
    aberta.value = false
    const { aviso, ...plano } = resultado
    emit('feito', plano, aviso)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    if (lido.codigo === 'PLANO_PESO_IMPLAUSIVEL') {
      avisoDoPeso.value = lido.mensagem
      return
    }
    if (CONFLITOS.includes(lido.codigo)) {
      aberta.value = false
      emit('conflito', lido.mensagem)
      return
    }
    erro.value = lido.mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="titulo"
    :icone="ICONE_DO_KIND[kind]"
    largura="30rem"
  >
    <form id="concluir-passo" class="eg cp" novalidate @submit.prevent="salvar">
      <p class="cp__quando">
        <i :class="ICONE_DO_KIND[kind]" aria-hidden="true" />
        <span>{{ rotulos.kind(kind) }} · {{ quando }}</span>
      </p>

      <section v-if="ehPesagem" class="eg__secao">
        <label class="eg__rotulo" for="cp-peso">{{ t('planoCronico.concluir.peso') }}</label>
        <InputNumber
          v-model="pesoKg"
          input-id="cp-peso"
          :min="0"
          :max="L.pesoMaxKg"
          :max-fraction-digits="3"
          :invalid="tentou && !pesoValido"
          :disabled="salvando"
          suffix=" kg"
          fluid
        />
        <small v-if="tentou && !pesoValido" class="eg__invalido">
          {{
            t('planoCronico.concluir.pesoInvalido', {
              min: numero.format(L.pesoMinKg),
              max: numero.format(L.pesoMaxKg),
            })
          }}
        </small>
        <small v-else class="eg__dica cp__app">
          <i class="ph ph-device-mobile" aria-hidden="true" />
          {{ t('planoCronico.concluir.pesoVaiAoApp') }}
        </small>
      </section>

      <p v-if="avisoDoPeso" class="eg__aviso" role="alert">
        <i class="ph ph-warning" aria-hidden="true" />
        <span>{{ avisoDoPeso }}</span>
      </p>

      <section v-if="ehReavaliacao" class="eg__secao">
        <span id="cp-decisao" class="eg__rotulo">{{ t('planoCronico.concluir.decisao') }}</span>
        <SelectButton
          v-model="decisao"
          :options="opcoesDeDecisao"
          option-label="rotulo"
          option-value="valor"
          aria-labelledby="cp-decisao"
          :invalid="tentou && !decisao"
          :disabled="salvando"
        />
        <small v-if="tentou && !decisao" class="eg__invalido">
          {{ t('planoCronico.concluir.decisaoObrigatoria') }}
        </small>
        <small v-else-if="decisao === 'AJUSTAR'" class="eg__dica">
          {{ t('planoCronico.concluir.ajustarDica') }}
        </small>
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="cp-nota">
          {{ dispensando ? t('planoCronico.concluir.motivo') : t('planoCronico.concluir.nota') }}
          <span v-if="!dispensando" class="eg__opcional">{{
            t('planoCronico.modelo.opcional')
          }}</span>
        </label>
        <Textarea
          id="cp-nota"
          v-model="nota"
          rows="3"
          auto-resize
          :maxlength="L.nota"
          :invalid="tentou && dispensando && !notaDaDispensaValida"
          :disabled="salvando"
        />
        <small v-if="tentou && dispensando && !notaDaDispensaValida" class="eg__invalido">
          {{ t('planoCronico.concluir.motivoObrigatorio', { max: L.nota }) }}
        </small>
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
        :label="t('cadastro.cancelar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="concluir-passo"
        :icon="dispensando ? 'ph ph-minus-circle' : 'ph ph-check'"
        :label="rotuloDoBotao"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.cp__quando {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 14px;
}

.cp__app {
  display: flex;
  align-items: center;
  gap: 6px;
}
</style>
