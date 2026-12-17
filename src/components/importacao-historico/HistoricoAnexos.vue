<script setup lang="ts">
/**
 * Os anexos na prévia da importação do histórico (guia, "Anexos").
 *
 * O manifesto chegou como linhas ANEXO; aqui sai o zip com os arquivos. O portal divide o zip maior
 * que 50 MB no navegador e manda um pacote por vez: o servidor só abre o que o manifesto cita e
 * ainda não chegou. Com o servidor ocupado (503 `HISTORICO_PACOTES_OCUPADO`), a tela espera o tempo
 * pedido e manda o mesmo pacote; com `restantes`, também.
 */
import Button from 'primevue/button'
import FileUpload, { type FileUploadUploaderEvent } from 'primevue/fileupload'
import ProgressBar from 'primevue/progressbar'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import '@/components/parceiro/estabelecimento/gaveta.css'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import {
  ZipQueNaoAbre,
  type FalhaNoZip,
} from '@/components/importacao-historico/pacotes-do-historico'
import { ApiError } from '@/service/api'
import type { SituacaoDoArquivo } from '@/service/parceiro/importacao-historico-service'
import { useImportacaoDoHistoricoStore } from '@/stores/importacao-do-historico'

const { t } = useI18n()
const store = useImportacaoDoHistoricoStore()
const rotulos = useRotulosDoCadastro()

/** Até aqui a lista aparece inteira; acima, os primeiros e um botão para o resto. */
const ARQUIVOS_A_MOSTRAR = 8

/** O arquivo que só o navegador viu: passa sozinho do tamanho de um pacote. */
type Situacao = SituacaoDoArquivo | 'GRANDE_PARA_O_PACOTE'

const TOM: Record<Situacao, string> = {
  RECEBIDO: 'ui-selo--ok',
  JA_RECEBIDO: 'ui-selo--lugar',
  SEM_LINHA: 'ui-selo--lugar',
  PACOTE_CHEIO: 'ui-selo--atencao',
  ANEXO_TIPO_PROIBIDO: 'ui-selo--risco',
  ANEXO_GRANDE_DEMAIS: 'ui-selo--risco',
  ANEXO_ZIP_SUSPEITO: 'ui-selo--risco',
  ANEXO_CORROMPIDO: 'ui-selo--risco',
  GRANDE_PARA_O_PACOTE: 'ui-selo--risco',
}

/** O que pede atenção vem antes: recusado, o que não coube, o que está fora do manifesto. */
const ORDEM: Situacao[] = [
  'GRANDE_PARA_O_PACOTE',
  'ANEXO_TIPO_PROIBIDO',
  'ANEXO_GRANDE_DEMAIS',
  'ANEXO_ZIP_SUSPEITO',
  'ANEXO_CORROMPIDO',
  'PACOTE_CHEIO',
  'SEM_LINHA',
  'JA_RECEBIDO',
  'RECEBIDO',
]

const CHAVE_DA_FALHA: Record<FalhaNoZip, string> = {
  'nao-e-zip': 'naoEZip',
  zip64: 'zip64',
  multidisco: 'multidisco',
  corrompido: 'corrompido',
}

const recebidos = computed(
  () => store.anexosEnviados?.anexosRecebidos ?? store.resumo?.anexosRecebidos ?? 0,
)
const esperados = computed(
  () => store.anexosEnviados?.anexosEsperados || store.resumo?.anexosEsperados || 0,
)
const completo = computed(() => esperados.value > 0 && recebidos.value >= esperados.value)

const enviando = computed(() => Boolean(store.anexos && !store.anexos.parado))

/* ------------------------------------------------------------------------------ espera */

const agora = ref(Date.now())
let relogio: ReturnType<typeof setInterval> | null = null

watch(
  () => store.anexos?.esperandoAte ?? null,
  (ate) => {
    if (relogio) clearInterval(relogio)
    relogio = null
    agora.value = Date.now()
    if (ate) relogio = setInterval(() => (agora.value = Date.now()), 1000)
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  if (relogio) clearInterval(relogio)
})

const segundos = computed(() => {
  const ate = store.anexos?.esperandoAte
  return ate ? Math.max(1, Math.ceil((ate - agora.value) / 1000)) : 0
})

const andamento = computed(() => {
  const envio = store.anexos
  if (!envio) return ''
  if (envio.esperandoAte) {
    return t('importacaoHistorico.anexos.esperando', { s: rotulos.numero(segundos.value) })
  }
  return envio.partes > 1
    ? t('importacaoHistorico.anexos.enviandoParte', {
        parte: rotulos.numero(envio.parte),
        partes: rotulos.numero(envio.partes),
        arquivo: envio.arquivo,
      })
    : t('importacaoHistorico.anexos.enviando', { arquivo: envio.arquivo })
})

const porcentagem = computed(() => {
  const envio = store.anexos
  return envio && envio.partes > 1 ? Math.round(((envio.parte - 1) / envio.partes) * 100) : 0
})

/* ---------------------------------------------------------------------------- resultado */

const arquivos = computed(() => {
  const enviados = store.anexosEnviados
  if (!enviados) return []
  const lista: { arquivo: string; situacao: Situacao }[] = [
    ...enviados.grandesDemais.map((arquivo) => ({
      arquivo,
      situacao: 'GRANDE_PARA_O_PACOTE' as const,
    })),
    ...enviados.arquivos,
  ]
  return lista.sort((a, b) => ORDEM.indexOf(a.situacao) - ORDEM.indexOf(b.situacao))
})

const todos = ref(false)
const visiveis = computed(() =>
  todos.value ? arquivos.value : arquivos.value.slice(0, ARQUIVOS_A_MOSTRAR),
)

const contagem = computed(() => {
  const enviados = store.anexosEnviados
  if (!enviados) return ''
  const partes = (
    [
      ['recebidos', enviados.recebidos],
      ['jaRecebidos', enviados.jaRecebidos],
      ['recusados', enviados.recusados + enviados.grandesDemais.length],
      ['semLinha', enviados.semLinha],
      ['restantes', enviados.restantes],
    ] as const
  )
    .filter(([, n]) => n > 0)
    .map(([chave, n]) =>
      t(`importacaoHistorico.anexos.contagem.${chave}`, { n: rotulos.numero(n) }, n),
    )
  return partes.join(' · ')
})

function situacao(item: Situacao) {
  return t(`importacaoHistorico.anexos.situacao.${item}`)
}

/* -------------------------------------------------------------------------------- envio */

const erro = ref('')
const escolha = ref<{ clear: () => void } | null>(null)

function lerErro(err: unknown) {
  if (err instanceof ZipQueNaoAbre) {
    return t(`importacaoHistorico.anexos.zip.${CHAVE_DA_FALHA[err.motivo]}`, {
      arquivo: err.arquivo,
    })
  }
  /* A importação mudou de status em outra aba: a tela relê e mostra o passo certo. */
  if (err instanceof ApiError && err.codigo === 'HISTORICO_STATUS_INVALIDO') {
    void store.atualizar().catch(() => undefined)
  }
  return lerErroDoCadastro(err, t('importacaoHistorico.anexos.erro')).mensagem
}

async function aoEscolher(evento: FileUploadUploaderEvent) {
  const escolhidos = Array.isArray(evento.files) ? evento.files : [evento.files]
  escolha.value?.clear()
  if (!escolhidos.length) return
  erro.value = ''
  todos.value = false
  try {
    await store.enviarAnexos(escolhidos)
  } catch (err) {
    erro.value = lerErro(err)
  }
}

async function tentarDeNovo() {
  erro.value = ''
  try {
    await store.tentarAnexosDeNovo()
  } catch (err) {
    erro.value = lerErro(err)
  }
}
</script>

<template>
  <section class="ui-folha ui-cartao han" aria-labelledby="han-titulo">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-paperclip" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="han-titulo" class="ui-cartao__titulo">
          {{ t('importacaoHistorico.anexos.titulo') }}
        </h2>
        <p class="ui-cartao__descricao">{{ t('importacaoHistorico.anexos.texto') }}</p>
      </span>
    </header>

    <div class="han__corpo">
      <p class="han__chegaram ui-num" data-teste="anexos-chegaram">
        <span>{{
          t('importacaoHistorico.anexos.chegaram', {
            recebidos: rotulos.numero(recebidos),
            esperados: rotulos.numero(esperados),
          })
        }}</span>
        <span v-if="completo" class="ui-selo ui-selo--ok">{{
          t('importacaoHistorico.anexos.todos')
        }}</span>
      </p>

      <div v-if="store.anexos && !store.anexos.parado" class="han__envio" role="status">
        <p class="han__andamento ui-num">
          <i
            class="ph"
            :class="store.anexos.esperandoAte ? 'ph-hourglass-medium' : 'ph-upload-simple'"
            aria-hidden="true"
          />
          <span>{{ andamento }}</span>
        </p>
        <ProgressBar
          v-if="store.anexos.partes > 1"
          :value="porcentagem"
          :show-value="false"
          class="han__barra"
        />
      </div>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>

      <div v-if="store.anexosEnviados && arquivos.length" class="han__resultado">
        <p class="han__contagem ui-num" role="status">
          {{ t('importacaoHistorico.anexos.desteEnvio', { contagem }) }}
        </p>
        <ul class="han__arquivos">
          <li
            v-for="item in visiveis"
            :key="`${item.situacao}:${item.arquivo}`"
            class="han__arquivo"
            :data-situacao="item.situacao"
          >
            <span class="han__nome">
              <i class="ph ph-file" aria-hidden="true" />
              <span>{{ item.arquivo }}</span>
            </span>
            <span class="ui-selo" :class="TOM[item.situacao]">{{ situacao(item.situacao) }}</span>
          </li>
        </ul>
        <Button
          v-if="arquivos.length > ARQUIVOS_A_MOSTRAR"
          type="button"
          size="small"
          severity="secondary"
          text
          class="han__mais"
          :icon="todos ? 'ph ph-caret-up' : 'ph ph-caret-down'"
          :label="
            todos
              ? t('importacaoHistorico.anexos.menos')
              : t('importacaoHistorico.anexos.todosOsArquivos', {
                  n: rotulos.numero(arquivos.length),
                })
          "
          @click="todos = !todos"
        />
      </div>
    </div>

    <footer class="ui-cartao__pe han__pe">
      <Button
        v-if="store.anexos?.parado"
        type="button"
        icon="ph ph-arrow-clockwise"
        :label="t('cadastro.tentarDeNovo')"
        @click="tentarDeNovo"
      />
      <FileUpload
        ref="escolha"
        mode="basic"
        accept=".zip,application/zip"
        multiple
        auto
        custom-upload
        choose-icon="ph ph-file-zip"
        :choose-label="
          store.anexosEnviados || recebidos
            ? t('importacaoHistorico.anexos.outroZip')
            : t('importacaoHistorico.anexos.escolher')
        "
        :choose-button-props="{
          severity: 'secondary',
          outlined: Boolean(store.anexosEnviados || recebidos || store.anexos?.parado),
        }"
        :disabled="enviando || !store.podeMandarAnexos"
        class="han__escolher"
        @uploader="aoEscolher"
      />
      <span class="han__dica eg__dica">{{ t('importacaoHistorico.anexos.dica') }}</span>
    </footer>
  </section>
</template>

<style scoped>
.han__corpo {
  display: grid;
  gap: 12px;
}

.han__chegaram {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin: 0;
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 550;
}

.han__envio {
  display: grid;
  gap: 8px;
}

.han__andamento {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.han__andamento i {
  font-size: 16px;
}

.han__barra {
  height: 6px;
}

.han__resultado {
  display: grid;
  gap: 8px;
}

.han__contagem {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.han__arquivos {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.han__arquivo {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 8px 0;
  font-size: 13.5px;
}

.han__arquivo + .han__arquivo {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.han__nome {
  display: inline-flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
  color: var(--tinta);
}

.han__nome span {
  overflow-wrap: anywhere;
}

.han__nome i {
  flex: none;
  color: var(--tinta-2);
  font-size: 16px;
}

.han__arquivo .ui-selo {
  flex: none;
}

.han__mais {
  justify-self: start;
}

.han__pe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.han__dica {
  margin: 0;
}
</style>
