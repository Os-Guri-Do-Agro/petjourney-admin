<script setup lang="ts">
/**
 * LGPD › Pedidos do titular (PJ-43IFYL; guia `lgpd-da-clinica.md`, seção 2): os pedidos de "quero
 * meus dados" (LGPD, art. 18). Abertos primeiro, com o prazo legal de 15 dias corridos no selo (em
 * vermelho quando a API diz `vencido`); os encerrados à parte. Abre para quem tem `lgpd.gerir`.
 *
 * O pedido nasce na ficha do paciente (no menu do responsável), não aqui: a lista e o vazio dizem
 * isso. `pedidoId` (o endereço `/lgpd/pedidos-do-titular/:id`, que o aviso do sino abre) lê o
 * pedido e abre a gaveta dele.
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import {
  lerPedidoDoTitular,
  listarPedidosDoTitular,
  pedidoEmAberto,
  type PedidoDoTitular,
  type SituacaoDosPedidos,
} from '@/service/parceiro/lgpd-service'

import PedidoDoTitularGaveta from './PedidoDoTitularGaveta.vue'
import { ROTA_DOS_PEDIDOS_DO_TITULAR, useAbasDaLgpd } from './useAbasDaLgpd'
import { useHojeDaClinica } from './useHojeDaClinica'
import { diaEHoraDaClinica, useRotulosDaLgpd } from './useRotulosDaLgpd'

const props = withDefaults(defineProps<{ pedidoId?: string | null }>(), { pedidoId: null })

const { t } = useI18n()
const router = useRouter()
const rotulos = useRotulosDaLgpd()
const hoje = useHojeDaClinica()
const abas = useAbasDaLgpd()
const { store, ensureContext, parceiroQuery } = useParceiroPortal()

const podeVer = computed(() => store.temPermissao('lgpd.gerir'))
/* Antes do contexto, a permissão ainda não chegou: o cadeado só depois de saber. */
const contextoPronto = computed(() => store.loadState !== 'idle' && store.loadState !== 'loading')

/* ------------------------------------------------------------------------------ a lista */

const situacao = ref<SituacaoDosPedidos>('ABERTOS')
const itens = ref<PedidoDoTitular[]>([])
const cursor = ref<string | null>(null)
const carregando = ref(false)
const lido = ref(false)
const erro = ref('')
const semPermissao = ref(false)

const opcoesDeSituacao = computed(() => [
  { valor: 'ABERTOS', rotulo: t('lgpd.pedidos.abertos') },
  { valor: 'ENCERRADOS', rotulo: t('lgpd.pedidos.encerrados') },
])

let pedido = 0

async function carregar(mais = false) {
  const meu = mais ? pedido : ++pedido
  carregando.value = true
  erro.value = ''
  try {
    await ensureContext()
    const pagina = await listarPedidosDoTitular(
      { situacao: situacao.value, cursor: mais ? cursor.value : null },
      parceiroQuery(),
    )
    if (meu !== pedido) return
    itens.value = mais ? [...itens.value, ...pagina.itens] : pagina.itens
    cursor.value = pagina.proximoCursor
    lido.value = true
  } catch (err) {
    if (meu !== pedido) return
    /* Cursor de outra situação ou adulterado: a lista volta do começo. */
    if (mais && err instanceof ApiError && err.codigo === 'CURSOR_INVALIDO') {
      void carregar()
      return
    }
    semPermissao.value = err instanceof ApiError && err.statusCode === 403 && !lido.value
    erro.value = lerErroDoCadastro(err, t('lgpd.pedidos.erro')).mensagem
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

watch(situacao, () => {
  if (podeVer.value) void carregar()
})

function meta(item: PedidoDoTitular) {
  return [
    t('lgpd.pedidos.recebidoEm', { dia: rotulos.dia(diaEHoraDaClinica(item.recebidoEm).dia) }),
    rotulos.canalDoPedido(item.canalDoPedido),
    item.motivo,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** O selo do prazo nos abertos; nos encerrados, como terminou. */
function seloDe(item: PedidoDoTitular) {
  if (pedidoEmAberto(item.status)) return rotulos.prazo(item, hoje.value)
  return { texto: rotulos.statusDoPedido(item.status), tom: item.status === 'ENTREGUE' ? 'ok' : '' }
}

const resumo = computed(() => {
  if (!podeVer.value) return ''
  if (!lido.value || situacao.value !== 'ABERTOS') return t('lgpd.pedidos.resumo')
  const vencidos = itens.value.filter((item) => item.vencido).length
  if (vencidos) return t('lgpd.pedidos.resumoVencidos', { n: vencidos }, vencidos)
  return itens.value.length
    ? t('lgpd.pedidos.resumoAbertos', { n: itens.value.length }, itens.value.length)
    : t('lgpd.pedidos.resumoEmDia')
})

/*
 * O vazio que ensina (17/11/2026): como o pedido anda, em três etapas. O pedido nasce na ficha do
 * paciente: a primeira etapa leva aos pacientes. Gerar e entregar são da gaveta do pedido.
 */
const passos = computed<PassoDoGuia[]>(() =>
  [
    { id: 'registrar', icone: 'ph ph-user-focus' },
    { id: 'gerar', icone: 'ph ph-file-zip' },
    { id: 'entregar', icone: 'ph ph-hand-arrow-up' },
  ].map(({ id, icone }) => ({
    id,
    icone,
    titulo: t(`lgpd.pedidos.guia.${id}.titulo`),
    texto: t(`lgpd.pedidos.guia.${id}.texto`),
    acao:
      id === 'registrar'
        ? {
            rotulo: t('lgpd.pedidos.guia.abrirPacientes'),
            icone: 'ph ph-paw-print',
            aoClicar: () => void router.push('/clinica/pacientes'),
          }
        : undefined,
  })),
)

/* ------------------------------------------------------------------------------ a gaveta */

const aberto = ref<PedidoDoTitular | null>(null)
const gavetaAberta = ref(false)
const erroDoEndereco = ref('')

function abrir(item: PedidoDoTitular) {
  aberto.value = item
  gavetaAberta.value = true
}

/** O pedido do endereço (`/lgpd/pedidos-do-titular/:id`): lê e abre; o encerrado, com os dele. */
async function abrirDoEndereco(id: string) {
  erroDoEndereco.value = ''
  try {
    const lidoDoEndereco = await lerPedidoDoTitular(id, parceiroQuery())
    const naSituacao: SituacaoDosPedidos = pedidoEmAberto(lidoDoEndereco.status)
      ? 'ABERTOS'
      : 'ENCERRADOS'
    if (situacao.value !== naSituacao) situacao.value = naSituacao
    abrir(lidoDoEndereco)
  } catch (err) {
    erroDoEndereco.value = lerErroDoCadastro(err, t('lgpd.pedidos.naoAbriu')).mensagem
  }
}

/* O pedido mudou na gaveta (gerou, baixou, foi entregue ou recusado): a linha acompanha; o que
 * deixou de ser da situação escolhida (o aberto que foi entregue) sai da lista. */
function aoMudar(novo: PedidoDoTitular) {
  const daSituacao = pedidoEmAberto(novo.status) === (situacao.value === 'ABERTOS')
  itens.value = daSituacao
    ? itens.value.map((item) => (item.id === novo.id ? novo : item))
    : itens.value.filter((item) => item.id !== novo.id)
}

/* Fechou a gaveta do pedido do endereço: o endereço volta ao da lista. */
function aoFecharGaveta() {
  if (props.pedidoId) void router.replace(ROTA_DOS_PEDIDOS_DO_TITULAR)
}

watch(
  () => props.pedidoId,
  (id) => {
    if (id && podeVer.value) void abrirDoEndereco(id)
  },
)

onMounted(async () => {
  await ensureContext()
  if (!podeVer.value) return
  void carregar()
  if (props.pedidoId) void abrirDoEndereco(props.pedidoId)
})
</script>

<template>
  <UiPagina
    class="tela-lgpd"
    :titulo="t('lgpd.titulo')"
    :resumo="resumo"
    icone="ph ph-shield-check"
    :abas-da-tela="abas"
    :aba-atual="ROTA_DOS_PEDIDOS_DO_TITULAR"
  >
    <div
      v-if="!contextoPronto"
      class="pd__esqueleto ui-folha"
      role="status"
      aria-busy="true"
      :aria-label="t('lgpd.pedidos.carregando')"
    >
      <Skeleton v-for="n in 4" :key="n" height="3.25rem" border-radius="10px" />
    </div>

    <UiVazioIlustrado
      v-else-if="!podeVer || semPermissao"
      icone="ph ph-lock"
      :titulo="t('lgpd.semPermissao.titulo')"
      :texto="t('lgpd.semPermissao.texto')"
    />

    <div v-else class="pd">
      <div class="pd__filtros">
        <SelectButton
          v-model="situacao"
          :options="opcoesDeSituacao"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          :aria-label="t('lgpd.pedidos.filtro')"
        />
      </div>

      <p v-if="erroDoEndereco" class="pd__aviso ui-folha" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erroDoEndereco }}</span>
      </p>

      <div v-if="erro" class="pd__aviso ui-folha" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
        <Button
          type="button"
          severity="secondary"
          outlined
          size="small"
          :label="t('lgpd.tentarDeNovo')"
          @click="carregar()"
        />
      </div>

      <div
        v-else-if="!lido"
        class="pd__esqueleto ui-folha"
        role="status"
        aria-busy="true"
        :aria-label="t('lgpd.pedidos.carregando')"
      >
        <Skeleton v-for="n in 4" :key="n" height="3.25rem" border-radius="10px" />
      </div>

      <UiVazioIlustrado
        v-else-if="!itens.length && situacao === 'ABERTOS'"
        icone="ph ph-file-lock"
        :titulo="t('lgpd.pedidos.vazio.titulo')"
        :texto="t('lgpd.pedidos.vazio.texto')"
        :guia-titulo="t('lgpd.pedidos.guia.titulo')"
        :passos="passos"
      />

      <UiVazioIlustrado
        v-else-if="!itens.length"
        icone="ph ph-archive"
        :titulo="t('lgpd.pedidos.vazio.encerradosTitulo')"
        :texto="t('lgpd.pedidos.vazio.encerradosTexto')"
      />

      <ul v-else class="ui-lista ui-folha pd__folha" :aria-busy="carregando">
        <li v-for="item in itens" :key="item.id" :data-status="item.status">
          <div class="ui-linha">
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo pd__nome">
                <span>{{ item.clienteNome }}</span>
                <span
                  class="ui-selo"
                  :class="seloDe(item).tom ? `ui-selo--${seloDe(item).tom}` : ''"
                  >{{ seloDe(item).texto }}</span
                >
                <span
                  v-if="item.status === 'GERANDO' || item.status === 'PRONTO'"
                  class="ui-selo ui-selo--contorno"
                  >{{ rotulos.statusDoPedido(item.status) }}</span
                >
              </strong>
              <span class="ui-linha__meta pd__meta">{{ meta(item) }}</span>
            </span>
            <span class="ui-linha__fim">
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                :label="t('lgpd.pedidos.abrir')"
                @click="abrir(item)"
              />
            </span>
          </div>
        </li>
      </ul>

      <Button
        v-if="cursor && itens.length"
        type="button"
        severity="secondary"
        outlined
        class="pd__mais"
        :label="t('lgpd.pedidos.mais')"
        :loading="carregando"
        @click="carregar(true)"
      />
    </div>

    <template #sempre>
      <PedidoDoTitularGaveta
        v-model:visible="gavetaAberta"
        :escolhido="aberto"
        @mudou="aoMudar"
        @fechou="aoFecharGaveta"
      />
    </template>
  </UiPagina>
</template>

<style scoped>
.pd {
  display: grid;
  gap: 16px;
}

.pd__filtros {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.pd__aviso {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  margin: 0;
  padding: 14px 18px;
  color: var(--tinta);
  font-size: 14px;
}

.pd__aviso span {
  flex: 1;
  min-width: 14rem;
}

.pd__aviso > i {
  color: var(--risco-tinta);
  font-size: 18px;
}

.pd__esqueleto {
  display: grid;
  gap: 10px;
  padding: 18px;
}

.pd__folha {
  transition: opacity 160ms ease-out;
}

.pd__folha[aria-busy='true'] {
  opacity: 0.55;
}

.pd__nome {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

/* O motivo pode ser longo: a linha fica em uma, com reticências. */
.pd__meta {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pd__mais {
  justify-self: start;
}

@media (prefers-reduced-motion: reduce) {
  .pd__folha {
    transition: none;
  }
}
</style>
