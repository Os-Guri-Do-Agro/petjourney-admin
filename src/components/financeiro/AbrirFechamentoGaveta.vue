<script setup lang="ts">
/**
 * Abrir o fechamento do repasse (PJ-YYRYTI): o primeiro do profissional pede o início (o dia em que a
 * clínica começa a repassar pelo sistema); os seguintes começam sozinhos no dia seguinte ao último.
 * O fim vai até hoje e no máximo 92 dias depois do início. A prévia do período escolhido aparece
 * antes de abrir (não grava), com o aviso dos itens sem regra.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { somarDias } from '@/components/financeiro/a-pagar'
import {
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  abrirFechamento,
  DIAS_DO_FECHAMENTO_MAX,
  previaDoRepasse,
  type CalculoDoFechamento,
  type Fechamento,
  type PreviaDoRepasse,
} from '@/service/parceiro/financeiro-repasse-service'

const props = defineProps<{
  profissional: { id: string; nome: string } | null
  /** O último fechamento que vale (não cancelado): o novo começa no dia seguinte ao fim dele. */
  ultimo: Fechamento | null
  hoje: string
}>()
const emit = defineEmits<{ aberto: [fechamento: CalculoDoFechamento]; abrir: [id: string] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const inicio = ref<Date>(dataDoDia(props.hoje))
const fim = ref<Date>(dataDoDia(props.hoje))
const observacao = ref('')
const salvando = ref(false)
const erro = ref('')
const outroAbertoId = ref<string | null>(null)
const previa = ref<PreviaDoRepasse | null>(null)
const lendoPrevia = ref(false)

/** O início que vale: o dia seguinte ao último, ou o escolhido no primeiro. */
const inicioFixo = computed(() => (props.ultimo ? somarDias(props.ultimo.fim, 1) : null))
const inicioDaApi = computed(() => inicioFixo.value ?? diaDaApi(inicio.value))
const fimDaApi = computed(() => diaDaApi(fim.value))

const minimoDoFim = computed(() => dataDoDia(inicioDaApi.value))
const maximoDoFim = computed(() => {
  const limite = somarDias(inicioDaApi.value, DIAS_DO_FECHAMENTO_MAX)
  return dataDoDia(limite < props.hoje ? limite : props.hoje)
})

const periodoInvalido = computed(
  () => fimDaApi.value < inicioDaApi.value || fimDaApi.value > props.hoje,
)

/** Só a última leitura da prévia vale (o período muda enquanto a anterior ainda volta). */
let pedido = 0

watch(
  aberta,
  (agora) => {
    if (!agora) return
    erro.value = ''
    outroAbertoId.value = null
    observacao.value = ''
    /* O primeiro começa no dia 1 do mês; o fim de saída é ontem (só se fecha depois que o período acaba). */
    inicio.value = dataDoDia(`${props.hoje.slice(0, 7)}-01`)
    const ontem = somarDias(props.hoje, -1)
    const comeco = inicioFixo.value ?? diaDaApi(inicio.value)
    fim.value = dataDoDia(ontem >= comeco ? ontem : props.hoje)
    void lerPrevia()
  },
  { immediate: true },
)

async function lerPrevia() {
  if (!props.profissional || periodoInvalido.value) {
    previa.value = null
    return
  }
  const atual = ++pedido
  lendoPrevia.value = true
  try {
    const lida = await previaDoRepasse(
      {
        profissionalId: props.profissional.id,
        fim: fimDaApi.value,
        inicio: inicioFixo.value ? null : inicioDaApi.value,
      },
      parceiroQuery(),
    )
    if (atual === pedido) previa.value = lida
  } catch {
    if (atual === pedido) previa.value = null
  } finally {
    if (atual === pedido) lendoPrevia.value = false
  }
}

watch([inicio, fim], () => {
  erro.value = ''
  void lerPrevia()
})

async function abrir() {
  if (!props.profissional || salvando.value || periodoInvalido.value) return
  salvando.value = true
  erro.value = ''
  outroAbertoId.value = null
  try {
    const criado = await abrirFechamento(
      {
        profissionalId: props.profissional.id,
        fim: fimDaApi.value,
        ...(inicioFixo.value ? {} : { inicio: inicioDaApi.value }),
        ...(observacao.value.trim() ? { observacao: observacao.value.trim() } : {}),
      },
      parceiroQuery(),
    )
    toast.add({
      severity: 'success',
      summary: t('financeiro.repasse.fechamentos.abrir.feito'),
      life: 3000,
    })
    emit('aberto', criado)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.repasse.fechamentos.erro'))
    const reason = lido.reason || String(lido.detalhes.reason ?? '')
    if (lido.codigo === 'REPASSE_FECHAMENTO_EM_ABERTO') {
      erro.value = t('financeiro.repasse.fechamentos.abrir.jaAberto')
      outroAbertoId.value =
        typeof lido.detalhes.fechamentoId === 'string' ? lido.detalhes.fechamentoId : null
    } else if (reason === 'INICIO_DIFERENTE' && typeof lido.detalhes.inicioEsperado === 'string') {
      erro.value = t('financeiro.repasse.fechamentos.abrir.inicioDiferente', {
        dia: rotulos.dia(lido.detalhes.inicioEsperado),
      })
    } else {
      erro.value = lido.mensagem
    }
  } finally {
    salvando.value = false
  }
}

function abrirOutro() {
  if (!outroAbertoId.value) return
  emit('abrir', outroAbertoId.value)
  aberta.value = false
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.repasse.fechamentos.abrir.titulo')"
    icone="ph ph-calendar-plus"
    largura="32rem"
  >
    <form id="abrir-fechamento" class="eg" novalidate @submit.prevent="abrir">
      <p v-if="profissional" class="eg__dica">
        {{ t('financeiro.repasse.regras.gaveta.de', { nome: profissional.nome }) }}
      </p>

      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.repasse.fechamentos.abrir.periodo') }}</h3>
        <p v-if="inicioFixo" class="eg__dica" data-inicio-fixo>
          {{ t('financeiro.repasse.fechamentos.abrir.comecaEm', { dia: rotulos.dia(inicioFixo) }) }}
        </p>
        <div v-else class="eg__secao">
          <span id="af-inicio" class="eg__rotulo">{{
            t('financeiro.repasse.fechamentos.abrir.inicio')
          }}</span>
          <DatePicker
            v-model="inicio"
            inline
            :max-date="dataDoDia(hoje)"
            aria-labelledby="af-inicio"
            :disabled="salvando"
            class="af__calendario"
            data-inicio
          />
          <p class="eg__dica">{{ t('financeiro.repasse.fechamentos.abrir.inicioDica') }}</p>
        </div>
        <div class="eg__secao">
          <span id="af-fim" class="eg__rotulo">{{
            t('financeiro.repasse.fechamentos.abrir.fim')
          }}</span>
          <DatePicker
            v-model="fim"
            inline
            :min-date="minimoDoFim"
            :max-date="maximoDoFim"
            aria-labelledby="af-fim"
            :disabled="salvando"
            class="af__calendario"
            data-fim
          />
          <p class="eg__dica" data-periodo-escolhido>
            {{
              t('financeiro.repasse.fechamentos.periodo', {
                de: rotulos.dia(inicioDaApi),
                ate: rotulos.dia(fimDaApi),
              })
            }}
            ·
            {{ t('financeiro.repasse.fechamentos.abrir.fimDica', { max: DIAS_DO_FECHAMENTO_MAX }) }}
          </p>
        </div>
      </section>

      <!-- A prévia do período -->
      <section class="eg__grupo" :class="{ af__velha: lendoPrevia }" data-previa-abrir>
        <h3 class="eg__grupo-titulo">{{ t('financeiro.repasse.fechamentos.previa.titulo') }}</h3>
        <dl v-if="previa" class="af__numeros">
          <div>
            <dt>{{ t('financeiro.repasse.fechamentos.base') }}</dt>
            <dd class="ui-num">{{ reais(previa.baseCentavos) }}</dd>
          </div>
          <div>
            <dt>{{ t('financeiro.repasse.fechamentos.total') }}</dt>
            <dd class="ui-num">{{ reais(previa.totalCentavos) }}</dd>
          </div>
        </dl>
        <p v-if="previa && previa.semRegra.itens > 0" class="af__aviso" data-sem-regra>
          <i class="ph ph-warning" aria-hidden="true" />
          <span>{{
            t(
              'financeiro.repasse.fechamentos.previa.semRegra',
              { n: previa.semRegra.itens, base: reais(previa.semRegra.baseCentavos) },
              previa.semRegra.itens,
            )
          }}</span>
        </p>
      </section>

      <div class="eg__secao">
        <label class="eg__rotulo" for="af-obs">
          {{ t('financeiro.repasse.fechamentos.abrir.observacao') }}
          <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
        </label>
        <Textarea
          id="af-obs"
          v-model="observacao"
          rows="2"
          auto-resize
          maxlength="300"
          :disabled="salvando"
        />
      </div>

      <div v-if="erro" class="af__erro" role="alert" data-erro-abrir>
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
        <Button
          v-if="outroAbertoId"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-arrow-square-out"
          :label="t('financeiro.repasse.fechamentos.abrir.abrirEsse')"
          data-abrir-esse
          @click="abrirOutro"
        />
      </div>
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
        form="abrir-fechamento"
        icon="ph ph-calendar-plus"
        :label="t('financeiro.repasse.fechamentos.abrir.botao')"
        :loading="salvando"
        :disabled="periodoInvalido"
        data-confirmar-abrir
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.af__calendario {
  width: 100%;
}

.af__velha {
  opacity: 0.6;
}

.af__numeros {
  display: flex;
  gap: 1.5rem;
  margin: 0;
}

.af__numeros div {
  display: grid;
}

.af__numeros dt {
  color: var(--tinta-2);
  font-size: 0.8rem;
}

.af__numeros dd {
  margin: 0;
  color: var(--tinta);
  font-weight: 700;
}

.af__aviso {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.6rem 0.8rem;
  border-radius: 0.75rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.9rem;
}

.af__erro {
  display: grid;
  gap: 0.4rem;
  justify-items: start;
}
</style>
