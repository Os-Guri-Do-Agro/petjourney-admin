<script setup lang="ts">
/**
 * Ligar um pedido de exame ao passo de exame do plano (PJ-JX6DQV, guia `plano-cronico.md`, "O passo
 * de exame e o pedido de exame"): os pedidos do paciente desde o início do plano, os que têm os
 * exames do passo primeiro. Liga pelo `POST planos/passos/:id/vincular-pedido` (`prontuario.escrever`),
 * que responde com o plano; com o resultado final já no pedido, o passo conclui na hora.
 *
 * A API não filtra a fila de pedidos pelo paciente: a gaveta lê as páginas da clínica, do mais novo,
 * até passar do início do plano (lacuna anotada).
 */
import Button from 'primevue/button'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import { pedidosDaClinica, type PedidoDeExame } from '@/service/parceiro/exames-service'
import {
  vincularPedido,
  type PassoDoPlano,
  type PlanoDeAcompanhamento,
} from '@/service/parceiro/planos-service'

import { pedidosParaOPasso } from './passo-na-agenda'
import { useRotulosDoPlano } from './useRotulosDoPlano'

const props = defineProps<{
  plano: PlanoDeAcompanhamento
  passo: PassoDoPlano | null
  pacienteNome: string
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{
  feito: [plano: PlanoDeAcompanhamento]
  conflito: [mensagem: string]
}>()

const { t } = useI18n()
const rotulos = useRotulosDoPlano()
const { parceiroQuery } = useParceiroPortal()
const chaveador = criarChaveadorDeIdempotencia()

/** Até 4 páginas de 50: a fila da clínica é do mais novo, e o plano raramente passa disso. */
const PAGINAS = 4

const pedidos = ref<PedidoDeExame[]>([])
const escolhido = ref<string | null>(null)
const lendo = ref(false)
const salvando = ref(false)
const erro = ref('')
let leitura = 0

watch([aberta, () => props.passo?.id] as const, ([agora]) => {
  if (!agora || !props.passo) return
  escolhido.value = null
  erro.value = ''
  void ler()
})

async function ler() {
  const minha = ++leitura
  const inicio = props.plano.iniciadoEm.slice(0, 10)
  lendo.value = true
  pedidos.value = []
  try {
    const todos: PedidoDeExame[] = []
    let cursor: string | null = null
    for (let pagina = 0; pagina < PAGINAS; pagina++) {
      const lida = await pedidosDaClinica({ cursor, limit: 50 }, parceiroQuery())
      todos.push(...lida.itens)
      cursor = lida.proximoCursor
      const maisVelho = lida.itens[lida.itens.length - 1]
      if (!cursor || !maisVelho || maisVelho.solicitadoEm.slice(0, 10) < inicio) break
    }
    if (minha !== leitura) return
    pedidos.value = todos
    const primeiro = lista.value[0]
    if (primeiro?.completo && !primeiro.ligado) escolhido.value = primeiro.pedido.id
  } catch (err) {
    if (minha !== leitura) return
    erro.value = lerErroDoCadastro(err, t('planoCronico.agenda.erroPedidos')).mensagem
  } finally {
    if (minha === leitura) lendo.value = false
  }
}

const lista = computed(() =>
  props.passo ? pedidosParaOPasso(pedidos.value, props.plano, props.passo) : [],
)

function exames(pedido: PedidoDeExame) {
  return pedido.exames.map((exame) => exame.nome).join(', ')
}

const CONFLITOS = ['PLANO_ALTERADO', 'PLANO_ENCERRADO', 'PLANO_PASSO_JA_CONCLUIDO']

async function ligar() {
  const passo = props.passo
  if (!passo || !escolhido.value) return
  salvando.value = true
  erro.value = ''
  try {
    const plano = await vincularPedido(
      passo.id,
      escolhido.value,
      chaveador.para({ id: passo.id, pedidoId: escolhido.value }),
      parceiroQuery(),
    )
    chaveador.concluir()
    emit('feito', plano)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    if (CONFLITOS.includes(lido.codigo)) {
      aberta.value = false
      emit('conflito', lido.mensagem)
      return
    }
    /* `PLANO_PEDIDO_INVALIDO` (cancelado, faltam exames, antes do plano) e `PLANO_PEDIDO_JA_LIGADO`. */
    erro.value = lido.mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('planoCronico.agenda.ligarPedidoTitulo')"
    icone="ph ph-link"
    largura="32rem"
  >
    <form v-if="passo" id="ligar-pedido-form" class="eg" novalidate @submit.prevent="ligar">
      <p class="eg__dica">
        {{
          t('planoCronico.agenda.ligarPedidoDica', {
            pet: pacienteNome,
            data: rotulos.dia(plano.iniciadoEm, plano.hoje),
          })
        }}
      </p>

      <section class="eg__secao" :aria-busy="lendo">
        <span id="ligar-pedido-lista" class="eg__rotulo">{{
          t('planoCronico.agenda.pedidosDoPaciente')
        }}</span>
        <div
          v-if="lista.length"
          class="lg__lista"
          role="radiogroup"
          aria-labelledby="ligar-pedido-lista"
        >
          <Button
            v-for="{ pedido, completo, ligado } in lista"
            :key="pedido.id"
            type="button"
            role="radio"
            class="lg__opcao"
            :class="{ 'lg__opcao--escolhida': escolhido === pedido.id }"
            :aria-checked="escolhido === pedido.id"
            severity="secondary"
            outlined
            :disabled="salvando || ligado"
            @click="escolhido = pedido.id"
          >
            <i
              :class="escolhido === pedido.id ? 'ph ph-check-circle' : 'ph ph-circle'"
              aria-hidden="true"
            />
            <span class="lg__texto">
              <strong>{{
                t('planoCronico.agenda.pedidoEm', { data: rotulos.instante(pedido.solicitadoEm) })
              }}</strong>
              <small>{{ exames(pedido) }}</small>
            </span>
            <span v-if="ligado" class="ui-selo ui-selo--contorno">{{
              t('planoCronico.agenda.ligadoAOutro')
            }}</span>
            <span v-else-if="completo" class="ui-selo ui-selo--ok">{{
              t('planoCronico.agenda.temOsExames')
            }}</span>
          </Button>
        </div>
        <small v-else-if="!lendo && !erro" class="eg__dica">{{
          t('planoCronico.agenda.semPedidos', { pet: pacienteNome })
        }}</small>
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
        form="ligar-pedido-form"
        icon="ph ph-link"
        :label="t('planoCronico.agenda.ligarConfirmar')"
        :disabled="!escolhido"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.lg__lista {
  display: grid;
  gap: 8px;
}

.lg__opcao {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  width: 100%;
  text-align: start;
}

.lg__opcao--escolhida {
  border-color: var(--segmento-escolhido-fundo);
  background: var(--p-content-hover-background);
  box-shadow: inset 0 0 0 1px var(--segmento-escolhido-fundo);
}

.lg__texto {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
}

.lg__texto small {
  opacity: 0.8;
  font-size: 12.5px;
}
</style>
