<script setup lang="ts">
/**
 * As cirurgias do paciente na ficha (PJ-8CW620; guia `cirurgia-e-anestesia.md`, "Alta, liberação e
 * histórico"): da mais nova, cinco por vez e "Ver mais" pelo cursor; o clique abre a ficha cirúrgica
 * do atendimento.
 *
 * - Recolhida: o paciente que nunca operou nesta clínica não ganha a caixa (não há o que fazer aqui;
 *   a cirurgia nasce no atendimento).
 * - A intercorrência grave vira selo; o detalhe fica na ficha. O atendimento anulado sai riscado.
 * - Quem entra: `prontuario.ler` (a ficha só mostra esta caixa a quem lê o prontuário).
 */
import Button from 'primevue/button'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  historicoDeCirurgias,
  type HistoricoDeCirurgias,
} from '@/service/parceiro/cirurgia-service'

import { rotaDaFicha } from './ficha-cirurgica'

type ItemDoHistorico = HistoricoDeCirurgias['itens'][number]

const props = defineProps<{ pacienteId: string }>()

const POR_PAGINA = 5

const { t } = useI18n()
const rotulos = useRotulosDoCadastro()
const { parceiroQuery } = useParceiroPortal()

const itens = ref<ItemDoHistorico[]>([])
const cursor = ref<string | null>(null)
const carregando = ref(false)
const erro = ref('')

/** Troca de paciente sem remontar: a leitura velha que chegar depois não vale. */
let leitura = 0

async function carregar(mais = false) {
  const minha = mais ? leitura : ++leitura
  carregando.value = true
  erro.value = ''
  try {
    const pagina = await historicoDeCirurgias(
      props.pacienteId,
      { cursor: mais ? cursor.value : null, limit: POR_PAGINA },
      parceiroQuery(),
    )
    if (minha !== leitura) return
    itens.value = mais ? [...itens.value, ...pagina.itens] : pagina.itens
    cursor.value = pagina.proximoCursor
  } catch (err) {
    if (minha === leitura) {
      erro.value = lerErroDoCadastro(err, t('cirurgia.historico.erro')).mensagem
    }
  } finally {
    if (minha === leitura) carregando.value = false
  }
}

watch(
  () => props.pacienteId,
  () => {
    itens.value = []
    cursor.value = null
    void carregar()
  },
  { immediate: true },
)

function meta(item: ItemDoHistorico) {
  return [
    rotulos.dia(item.data),
    t(`cirurgia.fase.${item.fase}`),
    item.emergencia ? t('cirurgia.emergencia') : '',
  ]
    .filter(Boolean)
    .join(' · ')
}
</script>

<template>
  <section
    v-if="itens.length || erro"
    class="ui-folha ui-cartao cp"
    aria-labelledby="cp-titulo"
    :aria-busy="carregando"
    data-cirurgias-do-paciente
  >
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-first-aid-kit" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="cp-titulo" class="ui-cartao__titulo">{{ t('cirurgia.historico.titulo') }}</h2>
        <p class="ui-cartao__descricao">{{ t('cirurgia.historico.descricao') }}</p>
      </span>
    </header>

    <p v-if="erro" class="cp__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
      <Button
        type="button"
        size="small"
        severity="secondary"
        outlined
        :label="t('cadastro.tentarDeNovo')"
        @click="carregar()"
      />
    </p>

    <ul v-if="itens.length" class="ui-lista">
      <li
        v-for="item in itens"
        :key="item.id"
        :class="{ 'cp__item--anulado': item.atendimentoStatus === 'ANULADO' }"
        :data-cirurgia="item.id"
      >
        <RouterLink :to="rotaDaFicha(item.atendimentoId)" class="ui-linha cp__linha">
          <i class="ph ph-first-aid-kit cp__icone" aria-hidden="true" />
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo cp__titulo">
              <span class="cp__nome">{{ item.procedimento }}</span>
              <span v-if="item.atendimentoStatus === 'ANULADO'" class="ui-selo">{{
                t('cirurgia.historico.anulado')
              }}</span>
              <span v-else-if="item.teveIntercorrenciaGrave" class="ui-selo ui-selo--risco">
                <i class="ph ph-warning-octagon" aria-hidden="true" />
                {{ t('cirurgia.historico.grave') }}
              </span>
            </strong>
            <span class="ui-linha__meta">{{ meta(item) }}</span>
          </span>
          <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
        </RouterLink>
      </li>
    </ul>

    <Button
      v-if="cursor"
      type="button"
      severity="secondary"
      outlined
      size="small"
      class="cp__mais"
      :label="t('cirurgia.historico.verMais')"
      :loading="carregando"
      @click="carregar(true)"
    />
  </section>
</template>

<style scoped>
.cp__erro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin: 0;
  color: var(--risco-tinta);
  font-size: 13.5px;
}

.cp__linha {
  color: inherit;
  text-decoration: none;
}

.cp__icone {
  flex: none;
  color: var(--tinta-2);
  font-size: 18px;
}

.cp__titulo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.cp__item--anulado .cp__nome,
.cp__item--anulado .ui-linha__meta {
  text-decoration: line-through;
}

.cp__mais {
  justify-self: start;
}
</style>
