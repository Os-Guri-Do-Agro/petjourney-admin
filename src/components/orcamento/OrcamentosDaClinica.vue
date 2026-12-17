<script setup lang="ts">
/**
 * Os orçamentos da clínica (PJ-4DSDCA; guia `orcamento-aprovado.md`, rota `GET /`): do mais recente
 * para o mais antigo (50 por página), por situação. "Vencido" inclui o enviado que passou da
 * validade. `?pacienteId=` mostra só os de um paciente (a ficha leva para cá quando tem mais de 100).
 *
 * O orçamento nasce na ficha do paciente: o vazio ensina o caminho. Pede `orcamento.emitir`.
 */
import Button from 'primevue/button'
import Select from 'primevue/select'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  lerErroDoOrcamento,
  listarOrcamentos,
  STATUS_DO_ORCAMENTO,
  type OrcamentoResumo,
  type StatusDoOrcamento,
} from '@/service/parceiro/orcamentos-service'

import { TOM_DO_STATUS, useRotulosDoOrcamento } from './useRotulosDoOrcamento'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoOrcamento()

type Filtro = StatusDoOrcamento | 'TODOS'

const filtro = computed<Filtro>(() => {
  const valor = route.query.status
  return STATUS_DO_ORCAMENTO.find((item) => item === valor) ?? 'TODOS'
})

const pacienteId = computed(() =>
  typeof route.query.pacienteId === 'string' && route.query.pacienteId
    ? route.query.pacienteId
    : null,
)

function filtrar(valor: Filtro) {
  const query = { ...route.query }
  if (valor === 'TODOS') delete query.status
  else query.status = valor
  void router.replace({ query })
}

function tirarPaciente() {
  const query = { ...route.query }
  delete query.pacienteId
  void router.replace({ query })
}

const opcoesDeFiltro = computed(() => [
  { valor: 'TODOS' as Filtro, rotulo: t('orcamento.lista.todas') },
  ...STATUS_DO_ORCAMENTO.map((valor) => ({
    valor: valor as Filtro,
    rotulo: rotulos.status(valor),
  })),
])

const itens = ref<OrcamentoResumo[]>([])
const cursor = ref<string | null>(null)
const carregando = ref(false)
const lido = ref(false)
const erro = ref('')
let pedido = 0

async function carregar(mais = false) {
  const meu = ++pedido
  carregando.value = true
  erro.value = ''
  try {
    const pagina = await listarOrcamentos(
      {
        status: filtro.value === 'TODOS' ? null : filtro.value,
        pacienteId: pacienteId.value,
        cursor: mais ? cursor.value : null,
      },
      parceiroQuery(),
    )
    if (meu !== pedido) return
    itens.value = mais ? [...itens.value, ...pagina.itens] : pagina.itens
    cursor.value = pagina.proximoCursor
    lido.value = true
  } catch (err) {
    if (meu !== pedido) return
    erro.value = lerErroDoOrcamento(err, t('orcamento.lista.erro')).mensagem
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

watch([filtro, pacienteId], () => void carregar(), { immediate: true })

const semFiltro = computed(() => filtro.value === 'TODOS' && !pacienteId.value)

/** "Nº 12 · versão 2 · R$ 1.200,00 · aprovado R$ 900,00 · atualizado em 17 de dez., 10:40" */
function meta(item: OrcamentoResumo) {
  return [
    rotulos.numero(item),
    rotulos.reais(item.totalCentavos),
    item.totalAprovadoCentavos !== null
      ? t('orcamento.doPaciente.aprovado', { valor: rotulos.reais(item.totalAprovadoCentavos) })
      : '',
    t('orcamento.lista.atualizadoEm', { data: rotulos.instante(item.atualizadoEm) }),
  ]
    .filter(Boolean)
    .join(' · ')
}

const passos = computed<PassoDoGuia[]>(() => [
  {
    id: 'ficha',
    icone: 'ph ph-paw-print',
    titulo: t('orcamento.lista.guia.ficha.titulo'),
    texto: t('orcamento.lista.guia.ficha.texto'),
    acao: {
      rotulo: t('orcamento.lista.guia.ficha.acao'),
      icone: 'ph ph-users',
      to: '/clinica/pacientes',
    },
  },
  {
    id: 'montar',
    icone: 'ph ph-list-plus',
    titulo: t('orcamento.lista.guia.montar.titulo'),
    texto: t('orcamento.lista.guia.montar.texto'),
  },
  {
    id: 'enviar',
    icone: 'ph ph-paper-plane-tilt',
    titulo: t('orcamento.lista.guia.enviar.titulo'),
    texto: t('orcamento.lista.guia.enviar.texto'),
  },
])

const resumo = computed(() => (lido.value ? t('orcamento.lista.resumo') : ''))
</script>

<template>
  <UiPagina
    :resumo="resumo"
    :carregando="carregando && !lido"
    :erro="lido ? '' : erro"
    @tentar-de-novo="carregar()"
  >
    <div class="ol">
      <div class="ol__filtros">
        <Select
          :model-value="filtro"
          :options="opcoesDeFiltro"
          option-label="rotulo"
          option-value="valor"
          :aria-label="t('orcamento.lista.filtro')"
          class="ol__filtro"
          @update:model-value="filtrar"
        />
        <Button
          v-if="pacienteId"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-x"
          icon-pos="right"
          :label="t('orcamento.lista.soDoPaciente', { nome: itens[0]?.pacienteNome ?? '' })"
          :aria-label="t('orcamento.lista.tirarPaciente')"
          @click="tirarPaciente"
        />
      </div>

      <p v-if="erro && lido" class="ol__erro" role="alert">{{ erro }}</p>

      <UiVazioIlustrado
        v-if="lido && !carregando && !itens.length && semFiltro"
        icone="ph ph-receipt"
        :titulo="t('orcamento.lista.vazio')"
        :texto="t('orcamento.lista.guia.texto')"
        :guia-titulo="t('orcamento.lista.guia.titulo')"
        :passos="passos"
      />
      <section v-else-if="lido && !carregando && !itens.length" class="ui-folha ui-vazio ol__vazio">
        <i class="ph ph-receipt" aria-hidden="true" />
        <span>{{ t('orcamento.lista.vazioDoFiltro') }}</span>
      </section>

      <section v-else-if="itens.length" class="ui-folha ui-lista" :aria-busy="carregando">
        <ul class="ui-lista">
          <li v-for="item in itens" :key="item.id">
            <RouterLink :to="`/clinica/orcamentos/${item.id}`" class="ui-linha ol__linha">
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo ol__titulo">
                  {{ item.pacienteNome }}
                  <span class="ui-selo" :class="TOM_DO_STATUS[item.status]">
                    {{ rotulos.status(item.status) }}
                  </span>
                </strong>
                <span class="ol__nome">{{ rotulos.titulo(item) }}</span>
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
        class="ol__mais"
        :label="t('orcamento.lista.verMais')"
        :loading="carregando"
        @click="carregar(true)"
      />
    </div>
  </UiPagina>
</template>

<style scoped>
.ol {
  display: grid;
  gap: 16px;
}

.ol__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.ol__filtro {
  min-width: 14rem;
}

.ol__erro {
  margin: 0;
  color: var(--risco-tinta);
  font-size: 13.5px;
}

.ol__vazio {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--tinta-2);
  font-size: 14px;
}

.ol__vazio i {
  font-size: 20px;
}

.ol__linha {
  color: inherit;
  text-decoration: none;
}

.ol__titulo {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}

.ol__nome {
  color: var(--tinta);
  font-size: 13.5px;
  overflow-wrap: anywhere;
}

.ol__mais {
  justify-self: center;
}
</style>
