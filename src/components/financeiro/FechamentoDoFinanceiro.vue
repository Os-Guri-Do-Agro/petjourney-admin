<script setup lang="ts">
/**
 * Fechamento do financeiro (PJ-8P3WFE, "fechar o mês para o contador"), na aba "Fechamento" da
 * configuração. Duas caixas:
 *
 * - **O estado**: até que dia está fechado, quando e por quem; "Reabrir" para quem gere. O botão
 *   "Fechar o mês" fica no alto da tela, como o "Nova" das outras abas (`defineExpose`).
 * - **O histórico**: os 20 eventos mais recentes, fechar e reabrir, com o motivo das reaberturas.
 *
 * Nada fechado e nada no histórico: o vazio ensina as três etapas, com o botão de fechar. Lê o
 * período de novo ao abrir (outra pessoa pode ter mexido) e guarda o que fechar e reabrir devolvem
 * em `usePeriodoFechado`, para o aviso do topo mudar junto.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { somarDias } from '@/components/financeiro/a-pagar'
import FecharPeriodoGaveta from '@/components/financeiro/FecharPeriodoGaveta.vue'
import ReabrirPeriodoGaveta from '@/components/financeiro/ReabrirPeriodoGaveta.vue'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { guardarPeriodoFechado, lerPeriodoFechado } from '@/composables/usePeriodoFechado'
import { listarEquipe } from '@/service/parceiro/equipe-service'
import type {
  EventoDoPeriodo,
  PeriodoFechado,
} from '@/service/parceiro/financeiro-tesouraria-service'

const props = defineProps<{ podeGerir: boolean }>()

const { t } = useI18n()
const { store, parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

const periodo = ref<PeriodoFechado | null>(null)
const carregando = ref(false)
const erro = ref('')
const nomes = ref(new Map<string, string>())
const fechando = ref(false)
const reabrindo = ref(false)

async function carregar() {
  const parceiroId = store.parceiroId
  if (!parceiroId) return
  carregando.value = true
  erro.value = ''
  try {
    const [lido, equipe] = await Promise.all([
      lerPeriodoFechado(parceiroId, true),
      listarEquipe(parceiroQuery()).catch(() => null),
    ])
    periodo.value = lido
    nomes.value = new Map((equipe?.membros ?? []).map((m) => [m.usuarioId, m.nome]))
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.fechamento.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

onMounted(carregar)

/** Fechar e reabrir devolvem o período inteiro: a tela e o aviso do topo mudam juntos. */
function atualizar(novo: PeriodoFechado) {
  periodo.value = novo
  if (store.parceiroId) guardarPeriodoFechado(store.parceiroId, novo)
}

function nomeDe(usuarioId: string) {
  return nomes.value.get(usuarioId) ?? t('financeiro.sessao.alguem')
}

const fechadoAte = computed(() => periodo.value?.fechadoAte ?? null)
const historico = computed(() => periodo.value?.historico ?? [])
const vazio = computed(() => !fechadoAte.value && !historico.value.length)

/** Já está fechado até ontem: o próximo dia só fecha amanhã. */
const fechadoAteOntem = computed(() =>
  Boolean(
    periodo.value && fechadoAte.value && fechadoAte.value >= somarDias(periodo.value.hoje, -1),
  ),
)

/** O evento que deixou o fechamento como está (o mais recente, se for dele). */
const ultimoEvento = computed(() => {
  const evento = historico.value[0]
  return evento && (evento.depois ?? null) === fechadoAte.value ? evento : null
})

function quemEQuando(evento: EventoDoPeriodo) {
  return t('financeiro.fechamento.quemEQuando', {
    quando: rotulos.diaEHora(evento.em),
    quem: nomeDe(evento.usuarioId),
  })
}

function tituloDoEvento(evento: EventoDoPeriodo) {
  if (evento.acao === 'FECHAR') {
    return t('financeiro.fechamento.historico.fechou', { dia: rotulos.dia(evento.depois) })
  }
  return evento.depois
    ? t('financeiro.fechamento.historico.reabriuAte', { dia: rotulos.dia(evento.depois) })
    : t('financeiro.fechamento.historico.reabriuTudo')
}

function antesDoEvento(evento: EventoDoPeriodo) {
  return evento.antes
    ? t('financeiro.fechamento.historico.antes', { dia: rotulos.dia(evento.antes) })
    : t('financeiro.fechamento.historico.antesNada')
}

function fecharOMes() {
  if (!props.podeGerir || !periodo.value || fechadoAteOntem.value) return
  fechando.value = true
}

const passosDoGuia = computed<PassoDoGuia[]>(() => [
  {
    id: 'conferir',
    icone: 'ph ph-user-check',
    titulo: t('financeiro.fechamento.guia.conferir.titulo'),
    texto: t('financeiro.fechamento.guia.conferir.texto'),
  },
  {
    id: 'fechar',
    icone: 'ph ph-lock-simple',
    titulo: t('financeiro.fechamento.guia.fechar.titulo'),
    texto: t('financeiro.fechamento.guia.fechar.texto'),
    acao: props.podeGerir
      ? {
          rotulo: t('financeiro.fechamento.fecharOMes'),
          icone: 'ph ph-lock-simple',
          aoClicar: fecharOMes,
        }
      : undefined,
  },
  {
    id: 'reabrir',
    icone: 'ph ph-lock-simple-open',
    titulo: t('financeiro.fechamento.guia.reabrir.titulo'),
    texto: t('financeiro.fechamento.guia.reabrir.texto'),
  },
])

defineExpose({
  fecharOMes,
  podeFechar: computed(() => Boolean(periodo.value) && !fechadoAteOntem.value),
})
</script>

<template>
  <div class="fch">
    <section
      v-if="carregando && !periodo"
      class="ui-folha ui-cartao"
      aria-busy="true"
      data-carregando
    >
      <Skeleton width="12rem" height="1.1rem" />
      <Skeleton width="100%" height="4rem" />
    </section>

    <section v-else-if="erro && !periodo" class="ui-folha ui-cartao">
      <p class="eg__erro" role="alert" data-erro>
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
      <Button
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-arrow-clockwise"
        :label="t('financeiro.fechamento.tentarDeNovo')"
        class="fch__de-novo"
        @click="carregar"
      />
    </section>

    <section v-else-if="periodo && vazio" class="ui-folha" data-vazio>
      <UiVazioIlustrado
        aninhado
        icone="ph ph-lock-simple"
        :titulo="t('financeiro.fechamento.vazio.titulo')"
        :texto="
          podeGerir
            ? t('financeiro.fechamento.vazio.texto')
            : t('financeiro.fechamento.vazio.soQuemGere')
        "
        :guia-titulo="t('financeiro.fechamento.guia.titulo')"
        :passos="passosDoGuia"
      />
    </section>

    <template v-else-if="periodo">
      <section class="ui-folha ui-cartao" aria-labelledby="fch-titulo" data-estado>
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-lock-simple" /></span>
          <span class="ui-cartao__titulos">
            <h2 id="fch-titulo" class="ui-cartao__titulo">
              {{ t('financeiro.fechamento.titulo') }}
            </h2>
            <p class="ui-cartao__descricao">{{ t('financeiro.fechamento.descricao') }}</p>
          </span>
        </header>

        <div class="ui-linha fch__estado">
          <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true"
            ><i :class="fechadoAte ? 'ph ph-lock-simple' : 'ph ph-lock-simple-open'"
          /></span>
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo ui-num" data-fechado-ate>{{
              fechadoAte
                ? t('financeiro.fechamento.fechadoAteDia', { dia: rotulos.dia(fechadoAte) })
                : t('financeiro.fechamento.nadaFechado')
            }}</strong>
            <span class="ui-linha__meta">
              <template v-if="fechadoAte && ultimoEvento">{{
                t('financeiro.fechamento.mexidoPor', {
                  acao:
                    ultimoEvento.acao === 'FECHAR'
                      ? t('financeiro.fechamento.acaoFechou')
                      : t('financeiro.fechamento.acaoReabriu'),
                  quemEQuando: quemEQuando(ultimoEvento),
                })
              }}</template>
              <template v-else-if="fechadoAte">{{
                t('financeiro.fechamento.oQueValeFechado')
              }}</template>
              <template v-else>{{ t('financeiro.fechamento.oQueValeAberto') }}</template>
            </span>
          </span>
          <span v-if="podeGerir && fechadoAte" class="fch__acoes">
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-lock-simple-open"
              :label="t('financeiro.fechamento.reabrir')"
              data-reabrir
              @click="reabrindo = true"
            />
          </span>
        </div>

        <p v-if="podeGerir && fechadoAteOntem" class="fch__dica" data-fechado-ate-ontem>
          <i class="ph ph-info" aria-hidden="true" />
          <span>{{ t('financeiro.fechamento.jaAteOntem') }}</span>
        </p>
        <p v-else-if="!podeGerir" class="fch__dica">
          <i class="ph ph-info" aria-hidden="true" />
          <span>{{ t('financeiro.fechamento.soQuemGere') }}</span>
        </p>
      </section>

      <section class="ui-folha ui-cartao" aria-labelledby="fch-historico" data-historico>
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"
            ><i class="ph ph-clock-counter-clockwise"
          /></span>
          <span class="ui-cartao__titulos">
            <h2 id="fch-historico" class="ui-cartao__titulo">
              {{ t('financeiro.fechamento.historico.titulo') }}
            </h2>
            <p class="ui-cartao__descricao">
              {{ t('financeiro.fechamento.historico.descricao') }}
            </p>
          </span>
        </header>

        <ul class="ui-lista">
          <li
            v-for="evento in historico"
            :key="evento.id"
            class="ui-linha fch__evento"
            :data-evento="evento.acao"
          >
            <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true"
              ><i
                :class="evento.acao === 'FECHAR' ? 'ph ph-lock-simple' : 'ph ph-lock-simple-open'"
            /></span>
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo ui-num">{{ tituloDoEvento(evento) }}</strong>
              <span class="ui-linha__meta ui-num"
                >{{ antesDoEvento(evento) }} · {{ quemEQuando(evento) }}</span
              >
              <span v-if="evento.motivo" class="fch__motivo" data-motivo>{{
                t('financeiro.fechamento.historico.motivo', { motivo: evento.motivo })
              }}</span>
            </span>
          </li>
        </ul>
      </section>
    </template>

    <FecharPeriodoGaveta
      v-if="periodo && podeGerir"
      v-model:visible="fechando"
      :periodo="periodo"
      @fechado="atualizar"
    />
    <ReabrirPeriodoGaveta
      v-if="periodo?.fechadoAte && podeGerir"
      v-model:visible="reabrindo"
      :periodo="periodo"
      @reaberto="atualizar"
    />
  </div>
</template>

<style scoped>
.fch {
  display: grid;
  gap: 1rem;
}

.fch__estado {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.25rem 1rem;
}

.fch__acoes {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.4rem;
}

.fch__evento {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: 0.25rem 1rem;
}

.fch__motivo {
  display: block;
  margin-top: 0.25rem;
  color: var(--tinta-2);
  font-size: 0.875rem;
  font-style: italic;
  line-height: 1.5;
}

.fch__dica {
  display: flex;
  gap: 0.5rem;
  margin: 0.75rem 0 0;
  color: var(--tinta-2);
  font-size: 0.875rem;
}

.fch__dica i {
  margin-top: 0.15rem;
}

.fch__de-novo {
  justify-self: start;
  margin-top: 0.75rem;
}
</style>
