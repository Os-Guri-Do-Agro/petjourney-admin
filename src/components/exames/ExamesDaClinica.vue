<script setup lang="ts">
/**
 * A fila de pedidos de exame da clínica (PJ-P5V8I0; guia `exames-estruturados.md`): do mais novo,
 * por estado, com quanto tempo o coletado espera o resultado. Cada pedido abre o atendimento na aba
 * Exames, onde se registra a coleta e se digita o resultado.
 *
 * O selo `examesAguardandoResultado` abre esta tela com `?status=COLETADO`. O de
 * `resultadosCriticosSemContato` abre com `?critico=SEM_CONTATO`, que a API ainda não filtra
 * (lacuna D44): a linha do pedido com resultado crítico sem contato ganha o selo, para ser achada
 * (PJ-9SZOMI).
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  lerErroDoExame,
  pedidosDaClinica,
  type PedidoDeExame,
  type StatusDoPedido,
} from '@/service/parceiro/exames-service'

import { usePedidosNaTela } from './usePedidosNaTela'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const rotulos = useRotulosDoCadastro()
const { parceiroQuery } = useParceiroPortal()
const naTela = usePedidosNaTela()

type Filtro = StatusDoPedido | 'TODOS'
const FILTROS: readonly Filtro[] = ['TODOS', 'SOLICITADO', 'COLETADO', 'CONCLUIDO', 'CANCELADO']

const filtro = computed<Filtro>(() => {
  const valor = route.query.status
  return FILTROS.find((item) => item === valor) ?? 'TODOS'
})

function filtrar(valor: Filtro) {
  const query = { ...route.query }
  if (valor === 'TODOS') delete query.status
  else query.status = valor
  void router.replace({ query })
}

const opcoesDeFiltro = computed(() =>
  FILTROS.map((valor) => ({ valor, rotulo: t(`exames.fila.filtro.${valor}`) })),
)

const itens = ref<PedidoDeExame[]>([])
const cursor = ref<string | null>(null)
const carregando = ref(false)
const lido = ref(false)
const erro = ref('')

async function carregar(mais = false) {
  carregando.value = true
  erro.value = ''
  try {
    const pagina = await pedidosDaClinica(
      {
        status: filtro.value === 'TODOS' ? null : filtro.value,
        cursor: mais ? cursor.value : null,
      },
      parceiroQuery(),
    )
    itens.value = mais ? [...itens.value, ...pagina.itens] : pagina.itens
    cursor.value = pagina.proximoCursor
    lido.value = true
  } catch (err) {
    erro.value = lerErroDoExame(err, t('exames.erroAoCarregar')).mensagem
  } finally {
    carregando.value = false
  }
}

onMounted(() => void carregar())
watch(filtro, () => void carregar())

function destino(item: PedidoDeExame) {
  return { path: `/clinica/atendimento/${item.atendimentoId}`, query: { secao: 'EXAMES' } }
}

/** O pedido tem resultado crítico que ainda espera o contato com o responsável. */
function comCriticoSemContato(item: PedidoDeExame) {
  return item.exames.some(
    (exame) =>
      exame.resultado?.status === 'FINAL' &&
      exame.resultado.temCritico &&
      !exame.resultado.contatoRegistrado,
  )
}

function exames(item: PedidoDeExame) {
  return item.exames.map((exame) => exame.nome).join(', ')
}

function meta(item: PedidoDeExame) {
  return [t('exames.pedidoDe', { dia: rotulos.data(item.solicitadoEm) }), naTela.metaDoPedido(item)]
    .filter(Boolean)
    .join(' · ')
}

const passos = computed<PassoDoGuia[]>(() => [
  {
    id: 'abrir',
    icone: 'ph ph-stethoscope',
    titulo: t('exames.fila.guia.abrir.titulo'),
    texto: t('exames.fila.guia.abrir.texto'),
    acao: {
      rotulo: t('exames.fila.guia.abrir.acao'),
      icone: 'ph ph-clipboard-text',
      to: '/clinica/atendimentos',
    },
  },
  {
    id: 'pedir',
    icone: 'ph ph-flask',
    titulo: t('exames.fila.guia.pedir.titulo'),
    texto: t('exames.fila.guia.pedir.texto'),
  },
  {
    id: 'digitar',
    icone: 'ph ph-keyboard',
    titulo: t('exames.fila.guia.digitar.titulo'),
    texto: t('exames.fila.guia.digitar.texto'),
  },
])

const resumo = computed(() => (lido.value ? t('exames.fila.resumo') : ''))
</script>

<template>
  <UiPagina
    :resumo="resumo"
    :carregando="carregando && !lido"
    :erro="lido ? '' : erro"
    @tentar-de-novo="carregar"
  >
    <div class="ec">
      <div class="ec__filtros">
        <SelectButton
          :model-value="filtro"
          :options="opcoesDeFiltro"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          :aria-label="t('exames.fila.filtroRotulo')"
          @update:model-value="filtrar"
        />
      </div>

      <p v-if="erro && lido" class="ec__erro" role="alert">{{ erro }}</p>

      <UiVazioIlustrado
        v-if="lido && !carregando && !itens.length && filtro === 'TODOS'"
        icone="ph ph-flask"
        :titulo="t('exames.fila.vazio')"
        :texto="t('exames.fila.guia.texto')"
        :guia-titulo="t('exames.fila.guia.titulo')"
        :passos="passos"
      />
      <section v-else-if="lido && !carregando && !itens.length" class="ui-folha ui-vazio ec__vazio">
        <i class="ph ph-check-circle" aria-hidden="true" />
        <span>{{ t(`exames.fila.vazioDoFiltro.${filtro}`) }}</span>
      </section>

      <section v-else class="ui-folha ui-lista" :aria-busy="carregando">
        <ul class="ui-lista">
          <li v-for="item in itens" :key="item.id">
            <RouterLink :to="destino(item)" class="ui-linha ec__linha" :data-pedido="item.id">
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo ec__titulo">
                  {{ item.pacienteNome }}
                  <span class="ui-selo" :class="naTela.tomDoPedido(item)">
                    {{ naTela.estadoDoPedido(item) }}
                  </span>
                  <span v-if="item.urgente" class="ui-selo ui-selo--risco">
                    <i class="ph ph-lightning" aria-hidden="true" />
                    {{ t('exames.urgente') }}
                  </span>
                  <span
                    v-if="comCriticoSemContato(item)"
                    class="ui-selo ui-selo--risco"
                    data-critico-sem-contato
                  >
                    <i class="ph ph-warning-octagon" aria-hidden="true" />
                    {{ t('exames.estadoDoResultado.criticoSemContato') }}
                  </span>
                </strong>
                <span class="ec__exames">{{ exames(item) }}</span>
                <span class="ui-linha__meta">{{ meta(item) }}</span>
              </span>
              <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
            </RouterLink>
          </li>
        </ul>
      </section>

      <Button
        v-if="cursor"
        type="button"
        severity="secondary"
        outlined
        class="ec__mais"
        :label="t('exames.fila.verMais')"
        :loading="carregando"
        @click="carregar(true)"
      />
    </div>
  </UiPagina>
</template>

<style scoped>
.ec {
  display: grid;
  gap: 16px;
}

.ec__filtros {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.ec__erro {
  margin: 0;
  color: var(--risco-tinta);
  font-size: 13.5px;
}

.ec__vazio {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--tinta-2);
  font-size: 14px;
}

.ec__vazio i {
  font-size: 20px;
}

.ec__linha {
  color: inherit;
  text-decoration: none;
}

.ec__titulo {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}

.ec__exames {
  color: var(--tinta);
  font-size: 13.5px;
  overflow-wrap: anywhere;
}

.ec__mais {
  justify-self: center;
}
</style>
