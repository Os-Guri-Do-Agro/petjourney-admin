<script setup lang="ts">
/**
 * Trazer o histórico clínico de outro sistema (guia `importacao-historico-clinico.md`).
 *
 * Os cinco passos do guia, um assunto por vez: as planilhas, as colunas, as vacinas sem
 * correspondência, a prévia e a importação. O estado mora no store
 * (`stores/importacao-do-historico.ts`) e no servidor: ao abrir a tela, a importação aberta volta
 * pelo histórico.
 */
import Button from 'primevue/button'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import HistoricoAndamento from '@/components/importacao-historico/HistoricoAndamento.vue'
import HistoricoArquivos from '@/components/importacao-historico/HistoricoArquivos.vue'
import HistoricoColunas from '@/components/importacao-historico/HistoricoColunas.vue'
import HistoricoPassos from '@/components/importacao-historico/HistoricoPassos.vue'
import HistoricoPrevia from '@/components/importacao-historico/HistoricoPrevia.vue'
import HistoricoRelatorio from '@/components/importacao-historico/HistoricoRelatorio.vue'
import HistoricoResultado from '@/components/importacao-historico/HistoricoResultado.vue'
import HistoricoVacinas from '@/components/importacao-historico/HistoricoVacinas.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import { useImportacaoDoHistoricoStore } from '@/stores/importacao-do-historico'

const { t } = useI18n()
const store = useImportacaoDoHistoricoStore()

const erro = ref('')

async function retomar() {
  erro.value = ''
  try {
    await store.retomar()
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('importacaoHistorico.erroAoCarregar')).mensagem
  }
}

onMounted(() => void retomar())

const status = computed(() => store.importacao?.status ?? null)

/** "Nada é gravado até você confirmar": vale até o botão de importar. */
const antesDeConfirmar = computed(() => store.etapa !== 'importar')

/** Recarregou no meio do envio, sem as planilhas: o passo 1 mostra o que fazer. */
const interrompido = computed(
  () => status.value === 'RECEBENDO_LINHAS' && !store.tiposEscolhidos.length,
)

const vendoResultado = computed(
  () => (status.value === 'COM_DUVIDAS' || status.value === 'PRONTA') && !store.envio,
)

/*
 * O botão que troca de passo mora no pé do passo anterior (ou numa linha lá embaixo, como o "Abrir"
 * das importações anteriores): com os passos fora da vista, o passo novo começa do alto da página.
 * Do alto mesmo, e não dos passos: rolada até o fim, a página ficaria presa ao pé enquanto o
 * relatório cresce embaixo.
 */
const topo = ref<HTMLElement | null>(null)

watch(
  () => store.etapa,
  async () => {
    const el = topo.value
    if (!el || el.getBoundingClientRect().top >= 0) return
    await nextTick()
    el.closest('.tela-historico')?.scrollIntoView({ block: 'start' })
  },
)
</script>

<template>
  <UiPagina
    class="tela-historico"
    :titulo="t('importacaoHistorico.titulo')"
    :resumo="t('importacaoHistorico.resumo')"
    :carregando="store.retomando && !store.importacao && !store.tiposEscolhidos.length && !erro"
    :erro="erro && !store.importacao && !store.tiposEscolhidos.length ? erro : ''"
    bloquear-se-suspenso
    @tentar-de-novo="retomar"
  >
    <template #voltar>
      <RouterLink to="/clinica/pacientes">
        <i class="ph ph-arrow-left" aria-hidden="true" />
        {{ t('importacaoHistorico.voltar') }}
      </RouterLink>
    </template>

    <div class="ih">
      <div ref="topo" class="ui-folha ih__topo">
        <HistoricoPassos class="ih__passos" :etapa="store.etapa" />
        <p v-if="antesDeConfirmar" class="ih__garantia">
          <i class="ph ph-lock-simple" aria-hidden="true" />
          {{ t('importacaoHistorico.garantia') }}
        </p>
      </div>

      <HistoricoArquivos v-if="interrompido || store.etapa === 'arquivos'" />
      <HistoricoResultado v-else-if="store.etapa === 'colunas' && vendoResultado">
        <template #continuar>
          <Button
            type="button"
            icon="ph ph-arrow-right"
            icon-pos="right"
            :label="t('importacaoHistorico.resultado.continuar')"
            @click="store.continuarDoResultado()"
          />
        </template>
      </HistoricoResultado>
      <HistoricoColunas v-else-if="store.etapa === 'colunas'" />
      <HistoricoVacinas v-else-if="store.etapa === 'vacinas'" />
      <HistoricoPrevia v-else-if="store.etapa === 'previa'" />
      <template v-else-if="store.importacao">
        <HistoricoAndamento />
        <HistoricoRelatorio />
      </template>
    </div>
  </UiPagina>
</template>

<style scoped>
.ih {
  display: grid;
  min-width: 0;
  gap: 20px;
}

/* Os passos à esquerda, a garantia à direita; no estreito, um embaixo do outro. */
.ih__topo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px 32px;
  padding: 14px 16px 14px 22px;
}

.ih__passos {
  flex: 1 1 34rem;
  max-width: 52rem;
}

.ih__garantia {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 8px 14px;
  border-radius: var(--raio-controle);
  background: var(--ok-fundo);
  color: var(--ok-tinta);
  font-size: 13.5px;
  font-weight: 550;
}

.ih__garantia i {
  font-size: 17px;
}
</style>
