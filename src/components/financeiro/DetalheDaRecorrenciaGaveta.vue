<script setup lang="ts">
/**
 * O detalhe da conta recorrente (PJ-2PH1SL, guia "contas a pagar, DRE e fluxo", "Contas
 * recorrentes"), aberto pelo link (`?recorrencia=<id>`): o valor de cada mês, o dia, o período, a
 * categoria e o fornecedor, e as contas já geradas (as 24 mais recentes), cada uma levando à conta
 * em A pagar, onde se paga, edita e cancela como qualquer outra.
 *
 * Com `financeiro.gerir` e a recorrente ativa: "Editar" (a gaveta em passos) e "Encerrar". Encerrar
 * pergunta antes, para de gerar e, se sobrarem contas em aberto deste mês em diante
 * (`contasEmAberto`), oferece cancelar uma a uma, com o motivo (3 a 300 letras) já escrito.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  cancelarContaAPagar,
  encerrarRecorrencia,
  MOTIVO_DO_CANCELAMENTO_A_PAGAR_MAX,
  MOTIVO_DO_CANCELAMENTO_A_PAGAR_MIN,
  obterRecorrencia,
  type ContaGerada,
  type Recorrencia,
} from '@/service/parceiro/financeiro-a-pagar-service'

const props = defineProps<{ recorrenciaId: string | null; podeGerir: boolean }>()
const emit = defineEmits<{ mudou: []; editar: [recorrencia: Recorrencia]; fechou: [] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

type Modo = 'ver' | 'encerrar' | 'emAberto'

const recorrencia = ref<Recorrencia | null>(null)
const carregando = ref(false)
const erro = ref('')
const modo = ref<Modo>('ver')
const salvando = ref(false)
const erroDaAcao = ref('')

let pedido = 0

async function carregar() {
  const id = props.recorrenciaId
  if (!id) return
  const atual = ++pedido
  carregando.value = true
  erro.value = ''
  try {
    const lida = await obterRecorrencia(id, parceiroQuery())
    if (atual !== pedido) return
    recorrencia.value = lida
  } catch (err) {
    if (atual !== pedido) return
    recorrencia.value = null
    erro.value = lerErroDoFinanceiro(err, t('financeiro.recorrentes.detalhe.erro')).mensagem
  } finally {
    if (atual === pedido) carregando.value = false
  }
}

watch(
  [aberta, () => props.recorrenciaId],
  ([agora, id], antes) => {
    if (!agora || !id) return
    if (antes && antes[0] && antes[1] === id) return
    modo.value = 'ver'
    erroDaAcao.value = ''
    recorrencia.value = null
    void carregar()
  },
  { immediate: true },
)

/* ------------------------------------------------------------------------------- o resumo */

const periodo = computed(() => {
  const r = recorrencia.value
  if (!r) return ''
  return r.fim
    ? t('financeiro.recorrentes.periodoAte', {
        inicio: rotulos.mes(r.inicio),
        fim: rotulos.mes(r.fim),
      })
    : t('financeiro.recorrentes.periodoSemFim', { inicio: rotulos.mes(r.inicio) })
})

const contas = computed(() =>
  [...(recorrencia.value?.contas ?? [])].sort((a, b) => b.competencia.localeCompare(a.competencia)),
)

const SELO: Record<ContaGerada['situacao'], string> = {
  ABERTA: 'ui-selo--contorno',
  PARCIAL: 'ui-selo--atencao',
  PAGA: 'ui-selo--ok',
  CANCELADA: 'ui-selo--contorno',
}

function linkDaConta(conta: ContaGerada) {
  return { path: '/clinica/financeiro/a-pagar', query: { conta: conta.contaId } }
}

/* ------------------------------------------------------------------------------- encerrar */

const emAberto = ref<ContaGerada[]>([])
const canceladas = ref<string[]>([])
const cancelando = ref<string | null>(null)
const motivo = ref('')
const tentouCancelar = ref(false)

const motivoCurto = computed(() => {
  const n = motivo.value.trim().length
  return n < MOTIVO_DO_CANCELAMENTO_A_PAGAR_MIN || n > MOTIVO_DO_CANCELAMENTO_A_PAGAR_MAX
})

function pedirEncerrar() {
  erroDaAcao.value = ''
  modo.value = 'encerrar'
}

async function encerrar() {
  const r = recorrencia.value
  if (!r || salvando.value) return
  salvando.value = true
  erroDaAcao.value = ''
  try {
    const feito = await encerrarRecorrencia(r.id, parceiroQuery())
    recorrencia.value = { ...feito.recorrencia, contas: feito.recorrencia.contas ?? r.contas }
    emit('mudou')
    emAberto.value = [...feito.contasEmAberto].sort((a, b) =>
      a.competencia.localeCompare(b.competencia),
    )
    canceladas.value = []
    motivo.value = t('financeiro.recorrentes.encerrar.motivoPadrao')
    tentouCancelar.value = false
    toast.add({
      severity: 'success',
      summary: t('financeiro.recorrentes.encerrar.feito'),
      detail: emAberto.value.length
        ? t('financeiro.recorrentes.encerrar.feitoComAberto', emAberto.value.length)
        : t('financeiro.recorrentes.encerrar.feitoSemAberto'),
      life: 4000,
    })
    modo.value = emAberto.value.length ? 'emAberto' : 'ver'
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.recorrentes.encerrar.erro'))
    if (lido.codigo === 'RECORRENCIA_ENCERRADA') {
      erroDaAcao.value = t('financeiro.recorrentes.form.jaEncerrada')
      modo.value = 'ver'
      emit('mudou')
      void carregar()
    } else {
      erroDaAcao.value = lido.mensagem
    }
  } finally {
    salvando.value = false
  }
}

async function cancelarConta(conta: ContaGerada) {
  tentouCancelar.value = true
  if (motivoCurto.value || cancelando.value) return
  cancelando.value = conta.contaId
  erroDaAcao.value = ''
  try {
    await cancelarContaAPagar(conta.contaId, motivo.value.trim(), parceiroQuery())
    canceladas.value = [...canceladas.value, conta.contaId]
    emit('mudou')
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.aPagar.conta.erroAoCancelar'))
    erroDaAcao.value =
      lido.codigo === 'CONTA_A_PAGAR_NAO_EDITAVEL' || lido.codigo === 'CONTA_A_PAGAR_CANCELADA'
        ? t('financeiro.recorrentes.encerrar.naoCancelou', { mes: rotulos.mes(conta.competencia) })
        : lido.mensagem
  } finally {
    cancelando.value = null
  }
}

const todasCanceladas = computed(
  () =>
    emAberto.value.length > 0 && emAberto.value.every((c) => canceladas.value.includes(c.contaId)),
)

function terminarEncerramento() {
  modo.value = 'ver'
  void carregar()
}

/* ------------------------------------------------------------------------------- a tela */

const titulo = computed(
  () => recorrencia.value?.descricao ?? t('financeiro.recorrentes.detalhe.titulo'),
)

const podeMexer = computed(() => props.podeGerir && Boolean(recorrencia.value?.ativa))
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="titulo"
    icone="ph ph-repeat"
    largura="34rem"
    @fechou="emit('fechou')"
  >
    <div v-if="carregando && !recorrencia" class="drc" aria-busy="true">
      <Skeleton width="100%" height="6rem" />
      <Skeleton width="100%" height="9rem" />
    </div>

    <p v-else-if="erro" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>

    <div v-else-if="recorrencia" class="drc" :data-detalhe-da-recorrencia="recorrencia.id">
      <!-- O resumo -->
      <section class="eg__grupo drc__resumo" data-resumo>
        <div class="drc__valor">
          <span class="drc__rotulo">{{ t('financeiro.recorrentes.detalhe.porMes') }}</span>
          <strong class="ui-num drc__grande" data-valor>{{
            reais(recorrencia.valorCentavos)
          }}</strong>
        </div>
        <dl class="drc__dados">
          <div>
            <dt>{{ t('financeiro.recorrentes.detalhe.vence') }}</dt>
            <dd data-dia>
              {{ t('financeiro.recorrentes.todoDia', { dia: recorrencia.diaDoVencimento }) }}
            </dd>
          </div>
          <div>
            <dt>{{ t('financeiro.recorrentes.detalhe.periodo') }}</dt>
            <dd data-periodo>{{ periodo }}</dd>
          </div>
          <div>
            <dt>{{ t('financeiro.aPagar.lancar.categoria') }}</dt>
            <dd>{{ recorrencia.categoria.nome }}</dd>
          </div>
          <div v-if="recorrencia.fornecedor">
            <dt>{{ t('financeiro.recorrentes.detalhe.fornecedor') }}</dt>
            <dd>{{ recorrencia.fornecedor.nome }}</dd>
          </div>
        </dl>
        <p v-if="!recorrencia.ativa" class="drc__encerrada" data-encerrada>
          <i class="ph ph-stop-circle" aria-hidden="true" />
          {{
            recorrencia.ultimoMesGerado
              ? t('financeiro.recorrentes.detalhe.encerrada', {
                  mes: rotulos.mes(recorrencia.ultimoMesGerado),
                })
              : t('financeiro.recorrentes.detalhe.encerradaSemConta')
          }}
        </p>
      </section>

      <p v-if="erroDaAcao" class="eg__erro" role="alert" data-erro-acao>
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erroDaAcao }}</span>
      </p>

      <!-- Encerrar: pergunta antes -->
      <section v-if="modo === 'encerrar'" class="drc__confirmar" data-confirmar-encerrar>
        <strong>{{
          t('financeiro.recorrentes.encerrar.titulo', { descricao: recorrencia.descricao })
        }}</strong>
        <span>{{ t('financeiro.recorrentes.encerrar.texto') }}</span>
      </section>

      <!-- Encerrada: as que seguem em aberto, para cancelar uma a uma -->
      <section v-else-if="modo === 'emAberto'" class="eg__grupo" data-contas-em-aberto>
        <h3 class="drc__titulo">{{ t('financeiro.recorrentes.encerrar.abertasTitulo') }}</h3>
        <p class="eg__dica">{{ t('financeiro.recorrentes.encerrar.abertasTexto') }}</p>
        <div class="eg__secao">
          <label class="eg__rotulo" for="drc-motivo">{{
            t('financeiro.recorrentes.encerrar.motivo')
          }}</label>
          <Textarea
            id="drc-motivo"
            v-model="motivo"
            rows="2"
            auto-resize
            :maxlength="MOTIVO_DO_CANCELAMENTO_A_PAGAR_MAX"
            :invalid="tentouCancelar && motivoCurto"
            data-motivo
          />
          <small v-if="tentouCancelar && motivoCurto" class="eg__invalido">{{
            t('financeiro.aPagar.conta.motivoCurto', {
              min: MOTIVO_DO_CANCELAMENTO_A_PAGAR_MIN,
              max: MOTIVO_DO_CANCELAMENTO_A_PAGAR_MAX,
            })
          }}</small>
        </div>
        <ul class="ui-lista">
          <li
            v-for="conta in emAberto"
            :key="conta.contaId"
            class="ui-linha drc__conta"
            :data-em-aberto="conta.competencia.slice(0, 7)"
          >
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo">{{ rotulos.mes(conta.competencia) }}</strong>
              <span class="ui-linha__meta ui-num">{{ reais(conta.valorTotalCentavos) }}</span>
            </span>
            <span
              v-if="canceladas.includes(conta.contaId)"
              class="ui-selo ui-selo--contorno"
              data-cancelada
            >
              <i class="ph ph-prohibit" aria-hidden="true" />
              {{ t('financeiro.aPagar.situacaoDaConta.CANCELADA') }}
            </span>
            <Button
              v-else
              type="button"
              size="small"
              severity="danger"
              outlined
              icon="ph ph-prohibit"
              :label="t('financeiro.recorrentes.encerrar.cancelar')"
              :aria-label="
                t('financeiro.recorrentes.encerrar.cancelarDe', {
                  mes: rotulos.mes(conta.competencia),
                })
              "
              :loading="cancelando === conta.contaId"
              :disabled="Boolean(cancelando) && cancelando !== conta.contaId"
              data-cancelar-conta
              @click="cancelarConta(conta)"
            />
          </li>
        </ul>
      </section>

      <!-- As contas geradas -->
      <section v-else class="eg__grupo" data-contas-geradas>
        <h3 class="drc__titulo">{{ t('financeiro.recorrentes.detalhe.contas') }}</h3>
        <p v-if="!contas.length" class="eg__dica" data-sem-contas>
          {{ t('financeiro.recorrentes.detalhe.semContas') }}
        </p>
        <template v-else>
          <p class="eg__dica">{{ t('financeiro.recorrentes.detalhe.contasDica') }}</p>
          <ul class="ui-lista">
            <li
              v-for="conta in contas"
              :key="conta.contaId"
              :data-conta-gerada="conta.competencia.slice(0, 7)"
            >
              <RouterLink class="ui-linha ui-linha--clicavel drc__conta" :to="linkDaConta(conta)">
                <span class="ui-linha__texto">
                  <strong class="ui-linha__titulo">{{ rotulos.mes(conta.competencia) }}</strong>
                  <span class="ui-linha__meta ui-num">{{ reais(conta.valorTotalCentavos) }}</span>
                </span>
                <span class="ui-selo" :class="SELO[conta.situacao]">{{
                  t(`financeiro.aPagar.situacaoDaConta.${conta.situacao}`)
                }}</span>
                <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
              </RouterLink>
            </li>
          </ul>
        </template>
      </section>
    </div>

    <template #pe>
      <template v-if="modo === 'encerrar'">
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-arrow-left"
          :label="t('cadastro.novo.voltar')"
          :disabled="salvando"
          @click="modo = 'ver'"
        />
        <Button
          type="button"
          severity="danger"
          icon="ph ph-stop-circle"
          :label="t('financeiro.recorrentes.encerrar.sim')"
          :loading="salvando"
          data-sim-encerrar
          @click="encerrar"
        />
      </template>
      <Button
        v-else-if="modo === 'emAberto'"
        type="button"
        icon="ph ph-check"
        :label="
          todasCanceladas
            ? t('financeiro.recorrentes.encerrar.pronto')
            : t('financeiro.recorrentes.encerrar.manter')
        "
        :disabled="Boolean(cancelando)"
        data-terminar
        @click="terminarEncerramento"
      />
      <template v-else-if="podeMexer && recorrencia">
        <Button
          type="button"
          severity="danger"
          outlined
          icon="ph ph-stop-circle"
          :label="t('financeiro.recorrentes.detalhe.encerrar')"
          data-encerrar
          @click="pedirEncerrar"
        />
        <Button
          type="button"
          icon="ph ph-pencil-simple"
          :label="t('financeiro.recorrentes.detalhe.editar')"
          data-editar
          @click="emit('editar', recorrencia)"
        />
      </template>
      <Button
        v-else
        type="button"
        severity="secondary"
        outlined
        :label="t('cadastro.fechar')"
        @click="aberta = false"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.drc {
  display: grid;
  gap: 1rem;
}

/* O resumo numa caixa com fio, como o previsto na gaveta do lote. */
.drc__resumo {
  gap: 0.75rem;
  padding: 0.85rem 1rem;
  border: 1px solid var(--linha);
  border-radius: 0.9rem;
}

.drc__valor {
  display: grid;
  gap: 0.1rem;
}

.drc__rotulo,
.drc__dados dt {
  color: var(--tinta-2);
  font-size: 0.8rem;
}

.drc__grande {
  color: var(--tinta);
  font-size: 1.5rem;
}

.drc__dados {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.6rem 1rem;
  margin: 0;
}

.drc__dados div {
  display: grid;
  gap: 0.1rem;
  min-width: 0;
}

.drc__dados dd {
  margin: 0;
  color: var(--tinta);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.drc__encerrada {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
  padding: 0.55rem 0.75rem;
  border-radius: 0.75rem;
  background: var(--neutro-fundo);
  color: var(--neutro-tinta);
  font-size: 0.9rem;
}

.drc__titulo {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
}

.drc__conta {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.75rem;
}

.drc__confirmar {
  display: grid;
  gap: 0.35rem;
  padding: 0.8rem 0.95rem;
  border-radius: 0.85rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.92rem;
}
</style>
