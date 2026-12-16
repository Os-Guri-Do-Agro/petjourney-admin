<script setup lang="ts">
/**
 * Registrar o pedido de dados do titular (PJ-43IFYL; guia `lgpd-da-clinica.md`, seção 2): o cliente
 * pediu "quero meus dados" (LGPD, art. 18). A equipe diz por onde ele pediu e o quê, e marca que
 * conferiu a identidade de quem pede (obrigatório). O prazo legal de 15 dias corridos começa hoje.
 *
 * - Já havia um pedido aberto do cliente: a API devolve o mesmo (`jaExistia`), e quem abriu a
 *   gaveta mostra esse pedido em vez de um erro.
 * - `TITULAR_ANONIMIZADO`: o cliente já foi anonimizado, não há o que exportar (a frase da API).
 * - `CADASTRO_MESCLADO`: o cliente foi juntado a outro; "Abrir o cadastro que ficou" recarrega a
 *   ficha, que passa a mostrar o cadastro que ficou.
 * - `EXPORTACAO_JA_ABERTA` (dois registros ao mesmo tempo): registrar de novo devolve o que ficou.
 */
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import Select from 'primevue/select'
import Textarea from 'primevue/textarea'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  CANAIS_DO_PEDIDO,
  MOTIVO_DO_PEDIDO_MAX,
  MOTIVO_DO_PEDIDO_MIN,
  registrarPedidoDoTitular,
  type CanalDoPedidoDoTitular,
  type PedidoDoTitular,
} from '@/service/parceiro/lgpd-service'

import { vencimentoDoPedido } from './prazo-do-titular'
import { useHojeDaClinica } from './useHojeDaClinica'
import { useRotulosDaLgpd } from './useRotulosDaLgpd'

const props = defineProps<{ cliente: { id: string; nome: string } | null }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{
  registrado: [pedido: PedidoDoTitular, jaExistia: boolean]
  /** O cliente foi juntado a outro: quem abriu relê o cadastro. */
  mesclado: []
}>()

const { t } = useI18n()
const rotulos = useRotulosDaLgpd()
const hoje = useHojeDaClinica()
const { parceiroQuery } = useParceiroPortal()

const canal = ref<CanalDoPedidoDoTitular | null>(null)
const motivo = ref('')
const identidade = ref(false)
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const codigoDoErro = ref('')

watch(aberta, (agora) => {
  if (!agora) return
  canal.value = null
  motivo.value = ''
  identidade.value = false
  tentou.value = false
  erro.value = ''
  codigoDoErro.value = ''
})

const opcoesDeCanal = computed(() =>
  CANAIS_DO_PEDIDO.map((valor) => ({ valor, rotulo: rotulos.canalDoPedido(valor) })),
)

/* O motivo conta caracteres como a API (pontos de código: o emoji vale um). */
const tamanhoDoMotivo = computed(() => [...motivo.value.trim()].length)
const canalValido = computed(() => Boolean(canal.value))
const motivoValido = computed(
  () =>
    tamanhoDoMotivo.value >= MOTIVO_DO_PEDIDO_MIN && tamanhoDoMotivo.value <= MOTIVO_DO_PEDIDO_MAX,
)
const identidadeInvalida = computed(
  () =>
    (tentou.value && !identidade.value) ||
    codigoDoErro.value === 'EXPORTACAO_IDENTIDADE_NAO_CONFERIDA',
)

const vence = computed(() => rotulos.dia(vencimentoDoPedido(hoje.value)))

async function registrar() {
  tentou.value = true
  erro.value = ''
  codigoDoErro.value = ''
  const cliente = props.cliente
  if (!cliente || !canalValido.value || !motivoValido.value || !identidade.value) return

  salvando.value = true
  try {
    const resposta = await registrarPedidoDoTitular(
      {
        clienteId: cliente.id,
        canal: canal.value!,
        motivo: motivo.value.trim(),
        identidadeConferida: identidade.value,
      },
      parceiroQuery(),
    )
    aberta.value = false
    /* O recado vai na gaveta do pedido, que abre em seguida (o toast taparia o fechar dela). */
    emit('registrado', resposta.pedido, resposta.jaExistia)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('lgpd.pedidos.novo.erro'))
    codigoDoErro.value = lido.codigo
    erro.value = lido.mensagem
  } finally {
    salvando.value = false
  }
}

function abrirOQueFicou() {
  aberta.value = false
  emit('mesclado')
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('lgpd.pedidos.novo.titulo')"
    icone="ph ph-file-lock"
    largura="34rem"
  >
    <form id="novo-pedido-do-titular" class="eg" novalidate @submit.prevent="registrar">
      <p class="eg__dica">{{ t('lgpd.pedidos.novo.dica', { nome: cliente?.nome ?? '' }) }}</p>

      <section class="eg__secao">
        <label class="eg__rotulo" for="npt-canal">{{ t('lgpd.pedidos.novo.canal') }}</label>
        <Select
          v-model="canal"
          input-id="npt-canal"
          :options="opcoesDeCanal"
          option-label="rotulo"
          option-value="valor"
          :placeholder="t('lgpd.pedidos.novo.canalEscolha')"
          :invalid="tentou && !canalValido"
          :disabled="salvando"
        />
        <small v-if="tentou && !canalValido" class="eg__invalido">{{
          t('lgpd.pedidos.novo.canalObrigatorio')
        }}</small>
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="npt-motivo">{{ t('lgpd.pedidos.novo.motivo') }}</label>
        <Textarea
          id="npt-motivo"
          v-model="motivo"
          rows="3"
          auto-resize
          :maxlength="MOTIVO_DO_PEDIDO_MAX"
          :invalid="tentou && !motivoValido"
          :disabled="salvando"
          aria-describedby="npt-motivo-dica"
        />
        <small
          id="npt-motivo-dica"
          :class="tentou && !motivoValido ? 'eg__invalido' : 'eg__dica'"
          >{{
            t('lgpd.pedidos.novo.motivoDica', {
              min: MOTIVO_DO_PEDIDO_MIN,
              max: MOTIVO_DO_PEDIDO_MAX,
            })
          }}</small
        >
      </section>

      <section class="eg__secao">
        <label class="npt__conferi" for="npt-identidade">
          <Checkbox
            v-model="identidade"
            input-id="npt-identidade"
            binary
            :invalid="identidadeInvalida"
            :disabled="salvando"
            aria-describedby="npt-identidade-dica"
          />
          <span>
            <strong>{{ t('lgpd.pedidos.novo.identidade') }}</strong>
            <small id="npt-identidade-dica" class="eg__dica">{{
              t('lgpd.pedidos.novo.identidadeDica')
            }}</small>
          </span>
        </label>
        <small v-if="tentou && !identidade" class="eg__invalido">{{
          t('lgpd.pedidos.novo.identidadeObrigatoria')
        }}</small>
      </section>

      <p class="eg__aviso npt__prazo">
        <i class="ph ph-hourglass-medium" aria-hidden="true" />
        <span>{{ t('lgpd.pedidos.novo.prazo', { dia: vence }) }}</span>
      </p>

      <div v-if="erro" class="eg__erro npt__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
        <Button
          v-if="codigoDoErro === 'CADASTRO_MESCLADO'"
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('lgpd.pedidos.novo.abrirQueFicou')"
          @click="abrirOQueFicou"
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
        form="novo-pedido-do-titular"
        icon="ph ph-check"
        :label="t('lgpd.pedidos.novo.confirmar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.npt__conferi {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.45;
  cursor: pointer;
}

.npt__conferi > span {
  display: grid;
  gap: 2px;
}

.npt__conferi strong {
  font-weight: 600;
}

.npt__prazo i {
  color: var(--tinta-2);
}

.npt__erro {
  flex-wrap: wrap;
  align-items: center;
}

.npt__erro span {
  flex: 1;
  min-width: 12rem;
}
</style>
