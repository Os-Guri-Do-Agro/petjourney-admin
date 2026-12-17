<script setup lang="ts">
/**
 * Passo 5 da importação do histórico (guia, "Importar e acompanhar"): a gravação em segundo plano,
 * o fim e o desfazer, numa caixa só que muda com o status.
 *
 * - **Gravando:** a barra (linhas gravadas sobre as que o plano manda gravar), pausar e continuar.
 *   A tela relê o status a cada 2 s enquanto o servidor trabalha (e de 5 em 5 s depois de um
 *   tempo); ao sair dela, para de perguntar. A gravação segue com a aba fechada.
 * - **Parou:** o código do erro e continuar, que segue do mesmo lote (ou do mesmo ponto do desfazer).
 * - **Concluída, cancelada ou desfeita:** os números e o desfazer, que pede a mesma permissão do
 *   confirmar (o GESTOR não desfaz vacina, consulta nem anexo: o botão não aparece para ele).
 */
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import ProgressBar from 'primevue/progressbar'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import '@/components/parceiro/estabelecimento/gaveta.css'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { TIPOS_DE_PLANILHA } from '@/components/importacao-historico/planilhas-do-historico'
import { ApiError } from '@/service/api'
import {
  INTERVALO_DO_ACOMPANHAMENTO_MS,
  STATUS_EM_ANDAMENTO,
  STATUS_FINAIS,
  parouNoDesfazer,
  podeDesfazerImportacao,
  tiposSemPermissao,
} from '@/service/parceiro/importacao-historico-service'
import { useImportacaoDoHistoricoStore } from '@/stores/importacao-do-historico'
import { useParceiroStore } from '@/stores/parceiro'

const { t } = useI18n()
const store = useImportacaoDoHistoricoStore()
const parceiro = useParceiroStore()
const rotulos = useRotulosDoCadastro()

const importacao = computed(() => store.importacao)
const status = computed(() => importacao.value?.status ?? null)
const andando = computed(() => Boolean(status.value && STATUS_EM_ANDAMENTO.includes(status.value)))
const final = computed(() => Boolean(status.value && STATUS_FINAIS.includes(status.value)))

/** Parou no meio do desfazer: o que conta é o desfazer, não a gravação. */
const noDesfazer = computed(
  () =>
    status.value === 'DESFAZENDO' ||
    status.value === 'DESFEITA' ||
    Boolean(importacao.value && parouNoDesfazer(importacao.value)),
)

const gravando = computed(
  () =>
    !noDesfazer.value &&
    (status.value === 'PROCESSANDO' || status.value === 'PAUSADA' || status.value === 'FALHOU'),
)

/* ----------------------------------------------------------------------- acompanhar */

/* Depois de tantas leituras seguidas, de 5 em 5 s: a importação grande não gasta o teto de leituras. */
const LEITURAS_NO_RITMO_CHEIO = 60
const INTERVALO_LENTO_MS = 5_000

let relogio: ReturnType<typeof setTimeout> | null = null
let vivo = true
let leituras = 0

async function tique() {
  relogio = null
  if (!vivo) return

  /* Com a aba escondida, não pergunta: volta a perguntar quando ela aparece. */
  if (document.visibilityState !== 'hidden') {
    leituras += 1
    try {
      await store.atualizar()
    } catch {
      /* Uma leitura que falha não para o acompanhamento: a próxima tenta de novo. */
    }
  }

  agendar()
}

function agendar() {
  if (!vivo || relogio !== null || !andando.value) return
  const intervalo =
    leituras >= LEITURAS_NO_RITMO_CHEIO ? INTERVALO_LENTO_MS : INTERVALO_DO_ACOMPANHAMENTO_MS
  relogio = setTimeout(tique, intervalo)
}

watch(
  andando,
  (agora) => {
    if (agora) leituras = 0
    agendar()
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  vivo = false
  if (relogio !== null) clearTimeout(relogio)
})

/* A prévia diz que tipos entraram: é por ela que o desfazer sabe que permissão pede. */
watch(
  () => importacao.value?.id,
  (id) => {
    if (id && !store.resumo) void store.lerResumo().catch(() => undefined)
  },
  { immediate: true },
)

/* ------------------------------------------------------------------------- a tela */

const titulo = computed(() => {
  if (status.value === 'FALHOU' && noDesfazer.value) {
    return t('importacaoHistorico.importar.titulo.desfazerParou')
  }
  return status.value ? t(`importacaoHistorico.importar.titulo.${status.value}`) : ''
})

const texto = computed(() => {
  if (status.value === 'FALHOU' && noDesfazer.value) {
    return t('importacaoHistorico.importar.texto.desfazerParou')
  }
  return status.value ? t(`importacaoHistorico.importar.texto.${status.value}`) : ''
})

const icone = computed(() => {
  if (andando.value) return 'ph ph-spin ph-circle-notch'
  switch (status.value) {
    case 'PAUSADA':
      return 'ph ph-pause'
    case 'FALHOU':
      return 'ph ph-warning'
    case 'CONCLUIDA':
      return 'ph ph-check-circle'
    case 'DESFEITA':
      return 'ph ph-arrow-counter-clockwise'
    default:
      return 'ph ph-prohibit'
  }
})

const tomDoLadrilho = computed(() => {
  if (status.value === 'CONCLUIDA') return 'ui-ladrilho--ok'
  if (status.value === 'FALHOU') return 'ui-ladrilho--atencao'
  if (status.value === 'DESFEITA' || status.value === 'CANCELADA') return 'ui-ladrilho--neutro'
  return ''
})

const percentual = computed(() => {
  const atual = importacao.value
  if (!atual?.aGravar) return 0
  return Math.min(100, Math.round((atual.processadas / atual.aGravar) * 100))
})

/** Os números do momento: o que entrou, ou o que saiu e o que ficou. */
const numeros = computed(() => {
  const atual = importacao.value
  if (!atual) return []
  const item = (chave: string, valor: number) => ({
    chave,
    valor,
    rotulo: t(`importacaoHistorico.importar.numeros.${chave}`, valor),
  })

  if (noDesfazer.value) {
    const desfazer = atual.desfazer
    if (!desfazer) return []
    return [
      item('removidos', desfazer.removidos),
      ...(desfazer.ficaram ? [item('ficaram', desfazer.ficaram)] : []),
    ]
  }
  if (gravando.value) return [item('criados', atual.criados)]
  /* O que entrou sempre; o que já existia e o que não entrou, só quando houve. */
  return [
    item('criados', atual.criados),
    ...(atual.duplicados ? [item('duplicados', atual.duplicados)] : []),
    ...(atual.foraCount ? [item('fora', atual.foraCount)] : []),
  ]
})

/* --------------------------------------------------------------------------- desfazer */

/** Os tipos que a importação gravou; sem a prévia ainda, todos (só o dono passa). */
const tiposGravados = computed(() =>
  store.resumo
    ? store.resumo.porTipo.filter((item) => item.entram > 0).map((item) => item.tipo)
    : [...TIPOS_DE_PLANILHA],
)

const semPermissao = computed(() =>
  tiposSemPermissao(tiposGravados.value, (permissao) => parceiro.temPermissao(permissao)),
)

const desfazivel = computed(() =>
  Boolean(importacao.value && podeDesfazerImportacao(importacao.value)),
)

const mostraDesfazer = computed(() => desfazivel.value && semPermissao.value.length === 0)

/* O aviso só com a prévia lida: sem ela, o botão espera, sem acusar falta de permissão. */
const avisaPermissao = computed(
  () => desfazivel.value && Boolean(store.resumo) && semPermissao.value.length > 0,
)

/* ---------------------------------------------------------------------------- as ações */

/* Desfazendo, nada a fazer: a caixa fica sem rodapé. */
const temAcoes = computed(
  () =>
    final.value ||
    mostraDesfazer.value ||
    status.value === 'PROCESSANDO' ||
    status.value === 'PAUSADA' ||
    status.value === 'FALHOU',
)

const perguntando = ref(false)
const ocupado = ref(false)
const erro = ref('')

function mensagemDoErro(err: unknown) {
  if (err instanceof ApiError) {
    switch (err.codigo) {
      case 'HISTORICO_OCUPADA':
      case 'HISTORICO_STATUS_INVALIDO':
      case 'SEM_PERMISSAO':
        return t(`importacaoHistorico.importar.erro.${err.codigo}`)
    }
  }
  return lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem
}

async function agir(acao: () => Promise<void>) {
  ocupado.value = true
  erro.value = ''

  try {
    await acao()
    return true
  } catch (err) {
    erro.value = mensagemDoErro(err)
    return false
  } finally {
    ocupado.value = false
  }
}

async function desfazer() {
  await agir(() => store.desfazer())
  perguntando.value = false
}

/* O status mudou (outra aba, o job acabou): o erro da ação anterior não vale mais. */
watch(status, () => {
  if (!ocupado.value) erro.value = ''
})
</script>

<template>
  <section v-if="importacao" class="ui-folha ui-cartao hand" aria-labelledby="hand-titulo">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" :class="tomDoLadrilho" aria-hidden="true">
        <i :class="icone" />
      </span>
      <span class="ui-cartao__titulos">
        <h2 id="hand-titulo" class="ui-cartao__titulo">{{ titulo }}</h2>
        <p class="ui-cartao__descricao">{{ texto }}</p>
      </span>
    </header>

    <div class="hand__corpo" role="status" aria-live="polite">
      <p v-if="importacao.arquivoNome || importacao.confirmadaEm" class="hand__arquivo">
        <bdi v-if="importacao.arquivoNome">{{ importacao.arquivoNome }}</bdi>
        <template v-if="importacao.arquivoNome && importacao.confirmadaEm"> · </template>
        <span v-if="importacao.confirmadaEm" class="ui-num">{{
          t('importacaoHistorico.importar.confirmadaEm', {
            data: rotulos.data(importacao.confirmadaEm),
          })
        }}</span>
      </p>

      <div v-if="gravando" class="hand__progresso">
        <span class="ui-num hand__feitas">
          {{
            t('importacaoHistorico.importar.progresso', {
              feitas: rotulos.numero(importacao.processadas),
              total: rotulos.numero(importacao.aGravar),
            })
          }}
        </span>
        <ProgressBar
          :value="percentual"
          :show-value="false"
          :aria-label="t('importacaoHistorico.importar.progressoAria')"
        />
      </div>
      <ProgressBar
        v-else-if="status === 'DESFAZENDO'"
        mode="indeterminate"
        :aria-label="t('importacaoHistorico.importar.titulo.DESFAZENDO')"
      />

      <ul v-if="numeros.length" class="hand__numeros">
        <li v-for="item in numeros" :key="item.chave">
          <strong class="ui-num">{{ rotulos.numero(item.valor) }}</strong>
          {{ item.rotulo }}
        </li>
      </ul>
    </div>

    <p v-if="status === 'FALHOU' && importacao.ultimoErro" class="eg__dica ui-num">
      {{ t('importacaoHistorico.importar.codigo', { codigo: importacao.ultimoErro }) }}
    </p>

    <p v-if="avisaPermissao" class="hand__aviso" role="status">
      <i class="ph ph-lock-simple" aria-hidden="true" />
      <span>{{ t('importacaoHistorico.importar.desfazerSemPermissao') }}</span>
    </p>

    <p v-if="erro" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>

    <footer v-if="temAcoes" class="ui-cartao__pe hand__pe">
      <Button
        v-if="final"
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-file-plus"
        :label="t('importacaoHistorico.importar.outra')"
        @click="store.recomecar()"
      />
      <span class="hand__espaco" />
      <Button
        v-if="mostraDesfazer"
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-arrow-counter-clockwise"
        :label="
          status === 'DESFEITA'
            ? t('importacaoHistorico.importar.desfazerDeNovo')
            : t('importacaoHistorico.importar.desfazer')
        "
        :disabled="ocupado"
        @click="perguntando = true"
      />
      <Button
        v-if="status === 'PROCESSANDO'"
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-pause"
        :label="t('importacaoHistorico.importar.pausar')"
        :loading="ocupado"
        @click="agir(() => store.pausar())"
      />
      <Button
        v-if="status === 'PAUSADA' || status === 'FALHOU'"
        type="button"
        icon="ph ph-play"
        :label="t('importacaoHistorico.importar.continuar')"
        :loading="ocupado"
        @click="agir(() => store.continuar())"
      />
    </footer>

    <Dialog
      v-model:visible="perguntando"
      modal
      :closable="!ocupado"
      :header="t('importacaoHistorico.importar.desfazerPergunta')"
      class="hand__dialogo"
    >
      <p class="hand__dialogo-texto">{{ t('importacaoHistorico.importar.desfazerTexto') }}</p>
      <template #footer>
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('importacaoHistorico.importar.voltar')"
          :disabled="ocupado"
          @click="perguntando = false"
        />
        <Button
          type="button"
          severity="danger"
          icon="ph ph-arrow-counter-clockwise"
          :label="t('importacaoHistorico.importar.desfazer')"
          :loading="ocupado"
          @click="desfazer"
        />
      </template>
    </Dialog>
  </section>
</template>

<style scoped>
.hand {
  display: grid;
  gap: 14px;
}

.hand__corpo {
  display: grid;
  gap: 12px;
}

.hand__arquivo {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
  overflow-wrap: anywhere;
}

.hand__progresso {
  display: grid;
  gap: 8px;
}

.hand__feitas {
  color: var(--tinta-2);
  font-size: 13.5px;
}

.hand :deep(.p-progressbar) {
  height: 8px;
}

/* A barra anda a cada leitura: o passo é curto, sem o segundo inteiro do tema. */
.hand :deep(.p-progressbar-value) {
  transition: width 200ms ease-out;
}

@media (prefers-reduced-motion: reduce) {
  .hand :deep(.p-progressbar-value) {
    transition: none;
  }
}

.hand__numeros {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 28px;
  margin: 0;
  padding: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
  list-style: none;
}

.hand__numeros strong {
  margin-inline-end: 4px;
  color: var(--tinta);
  font-size: 20px;
  font-weight: 650;
}

.hand__aviso {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--atencao-tinta);
  font-size: 13.5px;
  line-height: 1.45;
}

.hand__aviso i {
  margin-top: 1px;
  font-size: 16px;
}

.hand__pe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.hand__espaco {
  flex: 1;
}

.hand__dialogo-texto {
  max-width: 34rem;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.5;
}
</style>
