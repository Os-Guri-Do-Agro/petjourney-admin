<script setup lang="ts">
/**
 * Um resultado de exame pelo endereço (`/clinica/resultados/:id`; PJ-9SZOMI, guia
 * `exames-estruturados.md`, "Cópia do prontuário e pacote LGPD"): é o destino dos links do 409
 * `EXAME_CRITICO_SEM_CONTATO` da cópia e do pacote do titular. Mostra os valores com a marca e o
 * caminho até o responsável (contato do crítico e liberação ao app). Digitar, finalizar e retificar
 * continuam no atendimento, que esta tela abre.
 */
import Button from 'primevue/button'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import UiPagina from '@/components/ui/UiPagina.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  lerErroDoExame,
  lerPedido,
  lerResultado,
  type PedidoDeExame,
  type Resultado,
} from '@/service/parceiro/exames-service'

import ResultadoAoResponsavel from './ResultadoAoResponsavel.vue'
import ValoresDoResultado from './ValoresDoResultado.vue'

const props = defineProps<{ id: string }>()

const { t } = useI18n()
const rotulos = useRotulosDoCadastro()
const { store, parceiroQuery } = useParceiroPortal()

const clinicaEscreve = computed(() => Boolean(store.modulo('CLINICA')?.podeEscrever))
const podeContato = computed(
  () => clinicaEscreve.value && store.temPermissao('prontuario.escrever'),
)
const podeLiberar = computed(() => clinicaEscreve.value && store.temPermissao('resumo.liberar'))

const resultado = ref<Resultado | null>(null)
const pedido = ref<PedidoDeExame | null>(null)
const carregando = ref(false)
const erro = ref('')

async function carregar() {
  const id = props.id
  if (!id) return
  carregando.value = true
  erro.value = ''
  try {
    const lido = await lerResultado(id, parceiroQuery())
    if (props.id !== id) return
    resultado.value = lido
    pedido.value = await lerPedido(lido.pedidoId, parceiroQuery()).catch(() => null)
  } catch (err) {
    if (props.id !== id) return
    resultado.value = null
    pedido.value = null
    erro.value = lerErroDoExame(err, t('exames.resultado.erroAoLer')).mensagem
  } finally {
    carregando.value = false
  }
}

watch(() => props.id, carregar, { immediate: true })

const titulo = computed(() => resultado.value?.exameNome ?? t('exames.resultado.titulo'))

const resumo = computed(() => {
  const r = resultado.value
  if (!r) return ''
  const partes: string[] = []
  if (pedido.value?.pacienteNome) partes.push(pedido.value.pacienteNome)
  if (r.dataDoResultado) {
    partes.push(t('exames.tela.doDia', { dia: rotulos.dia(r.dataDoResultado) }))
  }
  partes.push(t(`exames.estadoDoResultado.${r.status}`))
  return partes.join(' · ')
})

const noAtendimento = computed(() =>
  pedido.value
    ? { path: `/clinica/atendimento/${pedido.value.atendimentoId}`, query: { secao: 'EXAMES' } }
    : null,
)

function mudou(novo: Resultado) {
  resultado.value = novo
}
</script>

<template>
  <UiPagina
    :titulo="titulo"
    :resumo="resumo"
    icone="ph ph-flask"
    sem-abas
    :carregando="carregando && !resultado"
    :erro="erro && !resultado ? erro : ''"
    @tentar-de-novo="carregar"
  >
    <template #acoes>
      <Button
        v-if="noAtendimento"
        :as="RouterLink"
        :to="noAtendimento"
        icon="ph ph-stethoscope"
        severity="secondary"
        outlined
        :label="t('exames.tela.abrirAtendimento')"
        data-abrir-atendimento
      />
    </template>

    <div v-if="resultado" class="rt">
      <section class="ui-folha ui-cartao rt__cartao" aria-labelledby="rt-valores">
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-list-numbers" /></span>
          <span class="ui-cartao__titulos">
            <h2 id="rt-valores" class="ui-cartao__titulo">{{ t('exames.resultado.valores') }}</h2>
          </span>
        </header>
        <p v-if="resultado.status === 'RASCUNHO'" class="rt__nota">
          {{ t('exames.tela.rascunho') }}
        </p>
        <ValoresDoResultado v-else :resultado="resultado" />
      </section>

      <section
        v-if="resultado.status !== 'RASCUNHO'"
        class="ui-folha ui-cartao rt__cartao"
        aria-labelledby="rt-app"
      >
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-device-mobile" /></span>
          <span class="ui-cartao__titulos">
            <h2 id="rt-app" class="ui-cartao__titulo">{{ t('exames.final.rotulo') }}</h2>
          </span>
        </header>
        <ResultadoAoResponsavel
          :resultado="resultado"
          :pode-contato="podeContato"
          :pode-liberar="podeLiberar"
          link-da-versao-nova
          @mudou="mudou"
          @alterado="carregar"
        />
      </section>
    </div>
  </UiPagina>
</template>

<style scoped>
.rt {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  align-items: start;
  gap: 16px;
}

@media (max-width: 1100px) {
  .rt {
    grid-template-columns: minmax(0, 1fr);
  }
}

/*
 * O conteúdo a 14 px do fio do título, como nas caixas da ficha (20/12/2026, "arrumar espaçamentos
 * entre as seções"): "Finalizado por" encostava no fio e os valores ficavam a 9 px dele.
 */
.rt__cartao {
  gap: 14px;
}

.rt__nota {
  margin: 0;
  color: var(--tinta-2);
  font-size: 14px;
}
</style>
