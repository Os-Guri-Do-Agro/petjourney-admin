<script setup lang="ts">
/**
 * O pedido de dados do titular (guia `lgpd-da-clinica.md`, seção 2 e "Estados do pedido"): quem
 * pediu, por onde, o quê, quando, e o prazo legal de 15 dias corridos (em vermelho quando a API diz
 * `vencido`). Nos encerrados, como terminou: entregue (quando e como), recusado (com o motivo) ou
 * encerrado na exclusão (o cliente pediu a exclusão e o pacote foi apagado).
 *
 * Abre da lista dos pedidos, do endereço `/lgpd/pedidos-do-titular/:id` e da ficha, logo depois do
 * registro (com o recado de "registrado" ou de "já existia").
 */
import Button from 'primevue/button'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { pedidoEmAberto, type PedidoDoTitular } from '@/service/parceiro/lgpd-service'

import { useHojeDaClinica } from './useHojeDaClinica'
import { diaEHoraDaClinica, useRotulosDaLgpd } from './useRotulosDaLgpd'

const props = defineProps<{
  escolhido: PedidoDoTitular | null
  /** O recado de quem abriu (o pedido acabou de ser registrado, ou já existia). */
  recado?: string
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ fechou: [] }>()

const { t } = useI18n()
const rotulos = useRotulosDaLgpd()
const hoje = useHojeDaClinica()

const atual = ref<PedidoDoTitular | null>(null)

/* Com a gaveta aberta, outro item da lista troca o conteúdo (não só o abrir). */
watch(
  [aberta, () => props.escolhido] as const,
  ([agora]) => {
    if (!agora) return
    atual.value = props.escolhido
  },
  { immediate: true },
)

const pedido = computed(() => atual.value)
const emAberto = computed(() => Boolean(pedido.value && pedidoEmAberto(pedido.value.status)))

function quando(instante: string | null) {
  if (!instante) return ''
  const { dia, hora } = diaEHoraDaClinica(instante)
  return t('lgpd.pedidos.diaEHora', { dia: rotulos.dia(dia), hora })
}

const prazo = computed(() =>
  pedido.value && emAberto.value ? rotulos.prazo(pedido.value, hoje.value) : null,
)

const fatos = computed(() => {
  const item = pedido.value
  if (!item) return []
  const linhas: { rotulo: string; valor: string; tom?: string }[] = [
    { rotulo: t('lgpd.pedidos.fato.titular'), valor: item.clienteNome ?? '' },
    { rotulo: t('lgpd.pedidos.fato.canal'), valor: rotulos.canalDoPedido(item.canalDoPedido) },
    { rotulo: t('lgpd.pedidos.fato.motivo'), valor: item.motivo },
    { rotulo: t('lgpd.pedidos.fato.recebido'), valor: quando(item.recebidoEm) },
    {
      rotulo: t('lgpd.pedidos.fato.identidade'),
      valor: item.identidadeConferida ? t('lgpd.pedidos.fato.identidadeConferida') : '',
    },
  ]
  if (emAberto.value) {
    linhas.push({
      rotulo: t('lgpd.pedidos.fato.prazo'),
      valor: item.vencido
        ? t('lgpd.pedidos.prazo.venceu', { dia: rotulos.dia(item.venceEm) })
        : t('lgpd.pedidos.fato.venceEm', { dia: rotulos.dia(item.venceEm) }),
      tom: item.vencido ? 'risco' : undefined,
    })
  }
  if (item.entregueEm) {
    linhas.push({
      rotulo: t('lgpd.pedidos.fato.entregue'),
      valor: [
        quando(item.entregueEm),
        item.canalDaEntrega ? rotulos.canalDaEntrega(item.canalDaEntrega) : '',
      ]
        .filter(Boolean)
        .join(' · '),
    })
  }
  if (item.recusadoEm) {
    linhas.push({ rotulo: t('lgpd.pedidos.fato.recusado'), valor: quando(item.recusadoEm) })
  }
  if (item.motivoRecusa) {
    linhas.push({ rotulo: t('lgpd.pedidos.fato.motivoRecusa'), valor: item.motivoRecusa })
  }
  if (item.encerradoNaExclusaoEm) {
    linhas.push({
      rotulo: t('lgpd.pedidos.fato.encerrado'),
      valor: quando(item.encerradoNaExclusaoEm),
    })
  }
  return linhas.filter((linha) => linha.valor)
})
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="pedido?.clienteNome || t('lgpd.pedidos.novo.titulo')"
    icone="ph ph-file-lock"
    largura="34rem"
    @fechou="emit('fechou')"
  >
    <div v-if="pedido" class="eg pt">
      <p v-if="recado" class="eg__aviso pt__recado" role="status">
        <i class="ph ph-check-circle" aria-hidden="true" />
        <span>{{ recado }}</span>
      </p>

      <p class="pt__estado">
        <span
          class="ui-selo"
          :class="{
            'ui-selo--ok': pedido.status === 'ENTREGUE',
            'ui-selo--contorno': emAberto,
          }"
          >{{ rotulos.statusDoPedido(pedido.status) }}</span
        >
        <span v-if="prazo" class="ui-selo" :class="prazo.tom ? `ui-selo--${prazo.tom}` : ''">{{
          prazo.texto
        }}</span>
      </p>

      <dl class="pt__fatos">
        <div v-for="fato in fatos" :key="fato.rotulo" class="pt__fato">
          <dt>{{ fato.rotulo }}</dt>
          <dd :class="fato.tom ? `pt__fato--${fato.tom}` : ''">{{ fato.valor }}</dd>
        </div>
      </dl>

      <p v-if="pedido.status === 'ENCERRADO_NA_EXCLUSAO'" class="eg__dica">
        {{ t('lgpd.pedidos.encerradoNaExclusao') }}
      </p>
    </div>

    <template #pe>
      <Button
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
.pt__recado i {
  color: var(--ok-tinta);
}

.pt__estado {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
}

.pt__fatos {
  display: grid;
  margin: 0;
}

.pt__fato {
  display: grid;
  grid-template-columns: minmax(8rem, 11rem) 1fr;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--linha);
  font-size: 14px;
  line-height: 1.45;
}

.pt__fato:first-child {
  padding-top: 0;
}

.pt__fato dt {
  color: var(--tinta-2);
}

.pt__fato dd {
  margin: 0;
  color: var(--tinta);
  overflow-wrap: anywhere;
  white-space: pre-line;
}

.pt__fato--risco {
  color: var(--risco-tinta);
  font-weight: 600;
}
</style>
