<script setup lang="ts">
/**
 * Configuração do financeiro › Chaves Pix (PJ-EZCHJX, guia "Pix sem provedor e recibo", seção 1 e
 * "Auditoria de 01/12").
 *
 * A chave decide para onde vai o dinheiro do Pix. Quem gere o financeiro vê a lista (com a chave
 * inteira) e muda nome, cidade e conta de chave que não é a padrão; cadastrar, trocar a padrão,
 * desativar a padrão e reativar quando ela assumiria são só do DONO (os botões nem aparecem para os
 * outros). Cadastro e troca avisam DONO e GESTOR (`CHAVE_PIX_ALTERADA`). Não existe apagar: as
 * cobranças antigas apontam a chave; errou, desativa e cadastra outra.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import ChavePixGaveta from '@/components/financeiro/ChavePixGaveta.vue'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  editarChavePix,
  listarChavesPix,
  listarContasFinanceiras,
  type ChavePix,
  type ContaFinanceira,
  type TipoDeChavePix,
} from '@/service/parceiro/financeiro-service'

const props = defineProps<{ podeGerir: boolean }>()

const { t } = useI18n()
const toast = useToast()
const { store, parceiroQuery } = useParceiroPortal()

const ehDono = computed(() => store.isDono)

const chaves = ref<ChavePix[]>([])
const contas = ref<ContaFinanceira[]>([])
const carregando = ref(true)
const erro = ref('')
const mexendo = ref<string | null>(null)

const ICONE: Record<TipoDeChavePix, string> = {
  TELEFONE: 'ph ph-device-mobile',
  CNPJ: 'ph ph-buildings',
  CPF: 'ph ph-identification-card',
  EMAIL: 'ph ph-at',
  ALEATORIA: 'ph ph-key',
}

async function carregar() {
  carregando.value = true
  erro.value = ''
  try {
    const [lista, listaDeContas] = await Promise.all([
      listarChavesPix(parceiroQuery()),
      listarContasFinanceiras(parceiroQuery()).catch(() => [] as ContaFinanceira[]),
    ])
    chaves.value = lista.itens
    contas.value = listaDeContas
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.pix.chaves.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

onMounted(() => void carregar())

/** A padrão primeiro, depois as ativas e as desativadas. */
const ordenadas = computed(() =>
  [...chaves.value].sort(
    (a, b) => Number(b.padrao) - Number(a.padrao) || Number(b.ativa) - Number(a.ativa),
  ),
)

function ondeCai(chave: ChavePix) {
  const conta = contas.value.find((c) => c.id === chave.contaFinanceiraId)
  return conta
    ? t('financeiro.maquininhas.caiEm', { conta: conta.nome })
    : t('financeiro.maquininhas.caiNoPadrao')
}

/** O DONO mexe em tudo; os outros, em nome, cidade e conta de chave que não é a padrão. */
function podeEditar(chave: ChavePix) {
  return props.podeGerir && (ehDono.value || !chave.padrao)
}

/* ---------------------------------------------------------------------------------- gaveta */

const gavetaAberta = ref(false)
const emEdicao = ref<ChavePix | null>(null)

function novaChave() {
  emEdicao.value = null
  gavetaAberta.value = true
}

function editar(chave: ChavePix) {
  emEdicao.value = chave
  gavetaAberta.value = true
}

function abrirExistente(id: string) {
  const existente = chaves.value.find((c) => c.id === id)
  if (existente) editar(existente)
}

/** A chave salva entra na lista na hora (e, se virou padrão, as outras deixam de ser); depois relê. */
function aoSalvar(salva: ChavePix) {
  const outras = chaves.value
    .filter((c) => c.id !== salva.id)
    .map((c) => (salva.padrao ? { ...c, padrao: false } : c))
  chaves.value = [salva, ...outras]
  void carregar()
}

/** Virar padrão, desativar e reativar valem na hora. */
async function trocar(chave: ChavePix, mudanca: { padrao?: true; ativa?: boolean }, aviso: string) {
  mexendo.value = chave.id
  try {
    await editarChavePix(chave.id, mudanca, parceiroQuery())
    toast.add({ severity: 'success', summary: aviso, life: 3000 })
    await carregar()
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: lerErroDoFinanceiro(err, t('financeiro.pix.chaves.erroAoSalvar')).mensagem,
      life: 6000,
    })
  } finally {
    mexendo.value = null
  }
}

/* O vazio que ensina: cadastrar a chave, cobrar no balcão, confirmar quando cair. */
const passosDoGuia = computed<PassoDoGuia[]>(() => [
  {
    id: 'cadastrar',
    icone: 'ph ph-pix-logo',
    titulo: t('financeiro.pix.chaves.guia.cadastrar.titulo'),
    texto: t('financeiro.pix.chaves.guia.cadastrar.texto'),
    acao:
      props.podeGerir && ehDono.value
        ? { rotulo: t('financeiro.pix.chaves.nova'), icone: 'ph ph-plus', aoClicar: novaChave }
        : undefined,
  },
  {
    id: 'cobrar',
    icone: 'ph ph-qr-code',
    titulo: t('financeiro.pix.chaves.guia.cobrar.titulo'),
    texto: t('financeiro.pix.chaves.guia.cobrar.texto'),
  },
  {
    id: 'confirmar',
    icone: 'ph ph-check-circle',
    titulo: t('financeiro.pix.chaves.guia.confirmar.titulo'),
    texto: t('financeiro.pix.chaves.guia.confirmar.texto'),
  },
])

defineExpose({ novaChave })
</script>

<template>
  <div class="cp">
    <section v-if="carregando && !chaves.length" class="ui-folha ui-cartao" aria-busy="true">
      <Skeleton width="12rem" height="1.1rem" />
      <Skeleton width="100%" height="5rem" />
    </section>

    <section v-else-if="erro && !chaves.length" class="ui-folha ui-cartao">
      <p class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </section>

    <section v-else-if="!chaves.length" class="ui-folha">
      <UiVazioIlustrado
        aninhado
        icone="ph ph-pix-logo"
        :titulo="t('financeiro.pix.chaves.vazio.titulo')"
        :texto="
          ehDono ? t('financeiro.pix.chaves.vazio.texto') : t('financeiro.pix.chaves.vazio.soDono')
        "
        :guia-titulo="t('financeiro.pix.chaves.guia.titulo')"
        :passos="passosDoGuia"
      />
    </section>

    <section v-else class="ui-folha ui-cartao" aria-labelledby="cp-titulo">
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-pix-logo" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="cp-titulo" class="ui-cartao__titulo">{{ t('financeiro.pix.chaves.titulo') }}</h2>
          <p class="ui-cartao__descricao">{{ t('financeiro.pix.chaves.descricao') }}</p>
        </span>
      </header>

      <ul class="ui-lista">
        <li
          v-for="chave in ordenadas"
          :key="chave.id"
          class="ui-linha cp__linha"
          :class="{ 'cp__linha--inativa': !chave.ativa }"
          :data-chave="chave.id"
        >
          <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true"
            ><i :class="ICONE[chave.tipo]"
          /></span>
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo cp__titulo">
              <span class="ui-num">{{ chave.chave }}</span>
              <span v-if="chave.padrao" class="ui-selo ui-selo--ok">{{
                t('financeiro.contas.padrao')
              }}</span>
              <span v-if="!chave.ativa" class="ui-selo ui-selo--contorno">{{
                t('financeiro.contas.desativada')
              }}</span>
            </strong>
            <span class="ui-linha__meta">
              {{ t(`financeiro.pix.tipos.${chave.tipo}`) }} · {{ chave.nomeRecebedor }} ·
              {{ chave.cidadeRecebedor }} ·
              {{ ondeCai(chave) }}
            </span>
          </span>
          <span class="cp__acoes">
            <Button
              v-if="ehDono && podeGerir && chave.ativa && !chave.padrao"
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-star"
              :label="t('financeiro.pix.chaves.virarPadrao')"
              :loading="mexendo === chave.id"
              @click="trocar(chave, { padrao: true }, t('financeiro.pix.chaves.padraoTrocada'))"
            />
            <Button
              v-if="podeEditar(chave)"
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-pencil-simple"
              :label="t('financeiro.maquininhas.editar')"
              :disabled="mexendo === chave.id"
              @click="editar(chave)"
            />
          </span>
        </li>
      </ul>

      <p class="cp__dica">
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{
          ehDono ? t('financeiro.pix.chaves.dicaDono') : t('financeiro.pix.chaves.dicaOutros')
        }}</span>
      </p>
    </section>

    <ChavePixGaveta
      v-model:visible="gavetaAberta"
      :chave="emEdicao"
      :contas="contas"
      :eh-dono="ehDono"
      @salva="aoSalvar"
      @abrir-existente="abrirExistente"
      @trocar="(chave, mudanca, aviso) => trocar(chave, mudanca, aviso)"
    />
  </div>
</template>

<style scoped>
.cp__linha {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.25rem 1rem;
}

.cp__linha--inativa .ui-linha__titulo {
  color: var(--tinta-3);
}

.cp__titulo {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.cp__acoes {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.4rem;
}

.cp__dica {
  display: flex;
  gap: 0.5rem;
  margin: 0.75rem 0 0;
  color: var(--tinta-2);
  font-size: 0.875rem;
}
</style>
