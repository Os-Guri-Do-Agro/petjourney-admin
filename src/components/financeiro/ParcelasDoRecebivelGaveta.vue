<script setup lang="ts">
/**
 * As parcelas da agenda de recebíveis (PJ-6SCBRN), na gaveta pelo link: as de um dia (`?dia=`) ou
 * as vencidas sem conciliação (`?vencidas=1`). Cada parcela traz a conta (com o atalho para ela), a
 * maquininha ou o convênio, a bandeira, o NSU e a autorização (para achar no extrato) e o líquido,
 * com o bruto e a taxa (no convênio, a glosa prevista). Só as abertas; mais de 100, "carregar mais".
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { somarDias } from '@/components/financeiro/a-pagar'
import {
  dataDoDia,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import {
  parcelasDosRecebiveis,
  type AgendaDeRecebiveis,
  type DiaDeRecebiveis,
  type OrigemDoRecebivel,
  type ParcelaDoRecebivel,
} from '@/service/parceiro/financeiro-recebiveis-service'

const props = defineProps<{
  origem: OrigemDoRecebivel
  hoje: string
  /** Os dias da agenda: o total do dia aberto vem daqui. */
  dias: DiaDeRecebiveis[]
  vencidas: AgendaDeRecebiveis['atrasadas'] | null
}>()

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const diaNoLink = computed(() =>
  typeof route.query.dia === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(route.query.dia)
    ? route.query.dia
    : null,
)
const vencidasNoLink = computed(() => !diaNoLink.value && route.query.vencidas === '1')

const aberta = computed({
  get: () => Boolean(diaNoLink.value || vencidasNoLink.value),
  set: (valor: boolean) => {
    if (valor) return
    const query = { ...route.query }
    delete query.dia
    delete query.vencidas
    void router.replace({ query })
  },
})

const parcelas = ref<ParcelaDoRecebivel[]>([])
const proximoCursor = ref<string | null>(null)
const carregando = ref(false)
const carregandoMais = ref(false)
const erro = ref('')

/** O período pedido: o dia aberto, ou da vencida mais antiga até ontem (no máximo 366 dias). */
function periodo() {
  if (diaNoLink.value) return { de: diaNoLink.value, ate: diaNoLink.value }
  const ontem = somarDias(props.hoje, -1)
  const limite = somarDias(ontem, -365)
  const maisAntiga = props.vencidas?.maisAntiga
  return { de: maisAntiga && maisAntiga > limite ? maisAntiga : limite, ate: ontem }
}

let pedido = 0

async function carregar() {
  const atual = ++pedido
  carregando.value = true
  erro.value = ''
  parcelas.value = []
  proximoCursor.value = null
  try {
    const pagina = await parcelasDosRecebiveis(
      { ...periodo(), origem: props.origem },
      parceiroQuery(),
    )
    if (atual !== pedido) return
    parcelas.value = pagina.itens
    proximoCursor.value = pagina.proximoCursor ?? null
  } catch (err) {
    if (atual !== pedido) return
    erro.value = lerErroDoFinanceiro(err, t('financeiro.recebiveis.parcela.erro')).mensagem
  } finally {
    if (atual === pedido) carregando.value = false
  }
}

async function carregarMais() {
  if (!proximoCursor.value || carregandoMais.value) return
  const atual = pedido
  carregandoMais.value = true
  try {
    const pagina = await parcelasDosRecebiveis(
      { ...periodo(), origem: props.origem, cursor: proximoCursor.value },
      parceiroQuery(),
    )
    if (atual !== pedido) return
    parcelas.value = [...parcelas.value, ...pagina.itens]
    proximoCursor.value = pagina.proximoCursor ?? null
  } catch (err) {
    if (err instanceof ApiError && err.codigo === 'CURSOR_INVALIDO') void carregar()
    else erro.value = lerErroDoFinanceiro(err, t('financeiro.recebiveis.parcela.erro')).mensagem
  } finally {
    carregandoMais.value = false
  }
}

watch(
  () => [diaNoLink.value, vencidasNoLink.value, props.origem] as const,
  () => {
    if (aberta.value) void carregar()
  },
  { immediate: true, deep: true },
)

/* ---------------------------------------------------------------------------- a tela */

const doDia = computed(() =>
  diaNoLink.value ? (props.dias.find((d) => d.dia === diaNoLink.value) ?? null) : null,
)

const titulo = computed(() => {
  if (vencidasNoLink.value) return t('financeiro.recebiveis.vencidas.titulo')
  if (!diaNoLink.value) return t('financeiro.recebiveis.parcela.titulo')
  const dia = dataDoDia(diaNoLink.value).toLocaleDateString(rotulos.intl(), {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
  return t('financeiro.recebiveis.parcela.tituloDoDia', { dia })
})

function nomeDaParcela(p: ParcelaDoRecebivel) {
  const conta = p.comanda
    ? t('financeiro.notas.contaNumero', { numero: p.comanda.numero })
    : t('financeiro.recebiveis.parcela.semConta')
  return p.deTotal > 1
    ? t('financeiro.recebiveis.parcela.nome', { conta, numero: p.numero, de: p.deTotal })
    : conta
}

function origemDaParcela(p: ParcelaDoRecebivel) {
  if (p.tipo === 'CONVENIO') {
    return t('financeiro.recebiveis.origem.convenio', {
      nome: p.convenio?.nome ?? t('financeiro.recebiveis.convenio'),
    })
  }
  const partes = [p.maquininha?.nome ?? t('financeiro.recebiveis.cartao')]
  if (p.bandeira) partes.push(rotulos.bandeira(p.bandeira))
  return partes.join(' · ')
}

/** NSU e autorização para achar no extrato da adquirente (só no cartão). */
function rastroDaParcela(p: ParcelaDoRecebivel) {
  if (p.tipo !== 'CARTAO') return ''
  if (!p.nsu && !p.autorizacao) return t('financeiro.recebiveis.parcela.semNsu')
  return [
    p.nsu ? t('financeiro.recebiveis.parcela.nsu', { nsu: p.nsu }) : '',
    p.autorizacao
      ? t('financeiro.recebiveis.parcela.autorizacao', { autorizacao: p.autorizacao })
      : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

function descontoDaParcela(p: ParcelaDoRecebivel) {
  return t(
    p.tipo === 'CONVENIO'
      ? 'financeiro.recebiveis.parcela.brutoMenosGlosa'
      : 'financeiro.recebiveis.parcela.brutoMenosTaxa',
    { bruto: reais(p.valorCentavos), taxa: reais(p.taxaCentavos) },
  )
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="titulo"
    :icone="vencidasNoLink ? 'ph ph-warning-circle' : 'ph ph-calendar-dots'"
    largura="34rem"
  >
    <div class="pr" data-parcelas>
      <!-- O total do dia (ou das vencidas) -->
      <dl v-if="doDia" class="pr__totais" data-total-do-dia>
        <div>
          <dt>{{ t('financeiro.recebiveis.totais.liquido') }}</dt>
          <dd class="ui-num pr__liquido">{{ reais(doDia.liquidoCentavos) }}</dd>
        </div>
        <div>
          <dt>{{ t('financeiro.recebiveis.totais.bruto') }}</dt>
          <dd class="ui-num">{{ reais(doDia.brutoCentavos) }}</dd>
        </div>
        <div>
          <dt>{{ t('financeiro.recebiveis.totais.taxa') }}</dt>
          <dd class="ui-num">{{ reais(doDia.taxaCentavos) }}</dd>
        </div>
      </dl>
      <p v-else-if="vencidasNoLink && vencidas" class="pr__aviso" data-total-vencidas>
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{
          t(
            'financeiro.recebiveis.vencidas.texto',
            {
              n: vencidas.quantidade,
              liquido: reais(vencidas.liquidoCentavos),
              dia: rotulos.dia(vencidas.maisAntiga),
            },
            vencidas.quantidade,
          )
        }}</span>
      </p>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>

      <div v-if="carregando" class="pr__esqueleto" aria-busy="true">
        <Skeleton v-for="n in 3" :key="n" width="100%" height="3.2rem" />
      </div>

      <p v-else-if="!parcelas.length && !erro" class="eg__dica" data-sem-parcelas>
        {{ t('financeiro.recebiveis.parcela.vazio') }}
      </p>

      <ul v-else class="ui-lista">
        <li
          v-for="p in parcelas"
          :key="p.id"
          class="ui-linha pr__linha"
          :data-parcela="p.id"
          :data-tipo="p.tipo"
        >
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo">
              <RouterLink
                v-if="p.comanda"
                :to="`/clinica/caixa/conta/${encodeURIComponent(p.comanda.id)}`"
                class="pr__conta"
                data-conta
                >{{ nomeDaParcela(p) }}</RouterLink
              >
              <template v-else>{{ nomeDaParcela(p) }}</template>
            </strong>
            <span class="ui-linha__meta" data-origem>{{ origemDaParcela(p) }}</span>
            <span v-if="rastroDaParcela(p)" class="ui-linha__meta" data-rastro>{{
              rastroDaParcela(p)
            }}</span>
            <span v-if="vencidasNoLink" class="ui-linha__meta pr__venceu" data-venceu>{{
              t('financeiro.recebiveis.parcela.venceuEm', { dia: rotulos.dia(p.vencimento) })
            }}</span>
          </span>
          <span class="pr__valores">
            <strong class="ui-num" data-liquido>{{ reais(p.liquidoCentavos) }}</strong>
            <small class="ui-num">{{ descontoDaParcela(p) }}</small>
          </span>
        </li>
      </ul>

      <Button
        v-if="proximoCursor"
        type="button"
        size="small"
        severity="secondary"
        outlined
        icon="ph ph-arrow-down"
        :label="t('financeiro.notas.carregarMais')"
        :loading="carregandoMais"
        class="pr__mais"
        data-carregar-mais
        @click="carregarMais"
      />
    </div>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('financeiro.notas.detalhe.fechar')"
        @click="aberta = false"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.pr {
  display: grid;
  gap: 1rem;
}

.pr__totais {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.5rem 2rem;
  margin: 0;
  padding: 0.85rem 1rem;
  border: 1px solid var(--linha);
  border-radius: 0.9rem;
}

.pr__totais div {
  display: grid;
  gap: 0.1rem;
}

.pr__totais dt {
  color: var(--tinta-2);
  font-size: 0.8rem;
}

.pr__totais dd {
  margin: 0;
  color: var(--tinta);
  font-weight: 700;
}

.pr__liquido {
  font-size: 1.25rem;
}

.pr__aviso {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.6rem 0.8rem;
  border-radius: 0.75rem;
  background: var(--risco-fundo);
  color: var(--risco-tinta);
  font-size: 0.9rem;
}

.pr__esqueleto {
  display: grid;
  gap: 0.5rem;
}

.pr__linha {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
}

.pr__conta {
  color: var(--tinta);
  text-decoration: underline;
  text-underline-offset: 0.2em;
}

.pr__venceu {
  color: var(--risco-tinta);
}

.pr__valores {
  display: grid;
  justify-items: end;
  gap: 0.1rem;
}

.pr__valores small {
  color: var(--tinta-2);
  font-size: 0.78rem;
}

.pr__mais {
  justify-self: start;
}
</style>
