<script setup lang="ts">
/**
 * Passo 1 da importação do histórico: as planilhas, quem responde pela transcrição e como ler.
 *
 * Uma planilha por tipo, cada uma na linha dela (escolher ou soltar o arquivo em cima). Embaixo, o
 * que vale para todas: o veterinário que responde pela transcrição (vai em toda vacina importada),
 * a ordem das datas (lida das colunas de data, a pessoa troca) e a unidade do peso sem unidade.
 * O zip dos anexos vai depois, com as linhas já no servidor.
 */
import Button from 'primevue/button'
import FileUpload, { type FileUploadUploaderEvent } from 'primevue/fileupload'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import { useToast } from 'primevue/usetoast'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import '@/components/parceiro/estabelecimento/gaveta.css'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { TIPOS_DE_PLANILHA } from '@/components/importacao-historico/planilhas-do-historico'
import {
  ICONE_DO_TIPO,
  useRotulosDoHistorico,
} from '@/components/importacao-historico/useRotulosDoHistorico'
import { LIMITE_DO_ARQUIVO_MB } from '@/features/clinico/data/leitura-de-planilha'
import {
  LINHAS_POR_IMPORTACAO,
  STATUS_FINAIS,
  type ImportacaoDeHistorico,
  type OrdemDasDatas,
  type TipoDeHistorico,
  type UnidadeDoPeso,
} from '@/service/parceiro/importacao-historico-service'
import { listarProfissionais, type Profissional } from '@/service/parceiro/profissionais-service'
import { useImportacaoDoHistoricoStore } from '@/stores/importacao-do-historico'
import { useParceiroStore } from '@/stores/parceiro'

const { t } = useI18n()
const toast = useToast()
const store = useImportacaoDoHistoricoStore()
const parceiro = useParceiroStore()
const rotulos = useRotulosDoCadastro()
const rotulosDoHistorico = useRotulosDoHistorico()

/* -------------------------------------------------------------------------- planilhas */

const escolhas = ref<Partial<Record<TipoDeHistorico, { clear: () => void } | null>>>({})
const soltandoEm = ref<TipoDeHistorico | null>(null)

function guardarEscolha(tipo: TipoDeHistorico, el: unknown) {
  escolhas.value[tipo] = (el as { clear: () => void } | null) ?? null
}

async function aoEscolher(tipo: TipoDeHistorico, evento: FileUploadUploaderEvent) {
  const arquivo = (Array.isArray(evento.files) ? evento.files : [evento.files])[0]
  escolhas.value[tipo]?.clear()
  if (arquivo) await store.abrirPlanilha(tipo, arquivo)
}

async function aoSoltar(tipo: TipoDeHistorico, evento: DragEvent) {
  soltandoEm.value = null
  const arquivo = evento.dataTransfer?.files?.[0]
  if (arquivo) await store.abrirPlanilha(tipo, arquivo)
}

const linhas = computed(() =>
  TIPOS_DE_PLANILHA.map((tipo) => {
    const planilha = store.planilhas[tipo]
    return {
      tipo,
      planilha,
      detalhe: planilha
        ? t(
            'clinico.migracao.comum.linhasN',
            { n: rotulos.numero(planilha.linhas.length) },
            planilha.linhas.length,
          )
        : t(`importacaoHistorico.arquivos.dica.${tipo}`),
      erro:
        store.erroDeLeitura?.tipo === tipo
          ? t(`clinico.migracao.arquivo.erro.${store.erroDeLeitura.erro}`)
          : '',
    }
  }),
)

/* ------------------------------------------------------------------- quem e como ler */

const profissionais = ref<Profissional[]>([])
const carregandoProfissionais = ref(false)
const erroDosProfissionais = ref('')

/** Quem responde pela transcrição é veterinário: os com CRMV primeiro; sem nenhum, todos os ativos. */
const opcoesDeProfissional = computed(() => {
  const ativos = profissionais.value.filter((item) => item.ativo)
  const veterinarios = ativos.filter((item) => item.conselho === 'CRMV')
  return (veterinarios.length ? veterinarios : ativos).map((item) => ({
    valor: item.id,
    rotulo:
      item.conselho === 'CRMV' && item.registro
        ? `${item.nome} · CRMV ${item.registro}${item.uf ? `-${item.uf}` : ''}`
        : item.nome,
  }))
})

async function lerProfissionais() {
  carregandoProfissionais.value = true
  erroDosProfissionais.value = ''
  try {
    profissionais.value = await listarProfissionais({
      parceiroId: parceiro.parceiroId,
      ativo: true,
    })
    const [unico] = opcoesDeProfissional.value
    if (!store.profissionalId && opcoesDeProfissional.value.length === 1 && unico) {
      store.profissionalId = unico.valor
    }
  } catch (err) {
    erroDosProfissionais.value = lerErroDoCadastro(
      err,
      t('importacaoHistorico.leitura.erroProfissionais'),
    ).mensagem
  } finally {
    carregandoProfissionais.value = false
  }
}

onMounted(() => void lerProfissionais())

const opcoesDeOrdem = computed<Array<{ valor: OrdemDasDatas; rotulo: string }>>(() => [
  { valor: 'DMY', rotulo: t('importacaoHistorico.leitura.dmy') },
  { valor: 'MDY', rotulo: t('importacaoHistorico.leitura.mdy') },
])

const opcoesDePeso = computed<Array<{ valor: UnidadeDoPeso; rotulo: string }>>(() => [
  { valor: 'KG', rotulo: t('importacaoHistorico.leitura.kg') },
  { valor: 'G', rotulo: t('importacaoHistorico.leitura.g') },
])

const ordem = computed({
  get: () => store.ordemDasDatas,
  set: (valor: OrdemDasDatas | null) => {
    if (valor) store.escolherOrdemDasDatas(valor)
  },
})

const unidade = computed({
  get: () => store.unidadeDoPeso,
  set: (valor: UnidadeDoPeso | null) => {
    if (valor) store.unidadeDoPeso = valor
  },
})

/** O que falta para ligar as colunas, dito ao lado do botão. */
const falta = computed(() => {
  if (!store.tiposEscolhidos.length) return t('importacaoHistorico.arquivos.nenhuma')
  if (store.grandeDemais) {
    return t('importacaoHistorico.envio.grandeDemais', {
      n: rotulos.numero(store.totalDeLinhas),
      max: rotulos.numero(LINHAS_POR_IMPORTACAO),
    })
  }
  if (!store.profissionalId) return t('importacaoHistorico.leitura.semProfissional')
  return ''
})

/* -------------------------------------------------------------------------- abertas */

const ocupado = ref(false)

/** Recarregou no meio do envio: sem as planilhas, não há como seguir. */
const envioSemPlanilhas = computed(
  () => store.importacao?.status === 'RECEBENDO_LINHAS' && !store.tiposEscolhidos.length,
)

async function descartar() {
  ocupado.value = true
  try {
    await store.descartar()
    toast.add({ severity: 'success', summary: t('importacao.descartada'), life: 3000 })
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem,
      life: 6000,
    })
  } finally {
    ocupado.value = false
  }
}

const anteriores = computed(() =>
  store.historico.filter((item) => item.id !== store.importacao?.id),
)

/** A descartada antes de importar volta CANCELADA e sem `confirmadaEm`: não tem o que abrir. */
function rotuloDoStatus(item: ImportacaoDeHistorico) {
  return item.status === 'CANCELADA' && !item.confirmadaEm
    ? t('importacao.historico.descartada')
    : t(`importacao.status.${item.status}`)
}

function tomDoStatus(item: ImportacaoDeHistorico) {
  if (item.status === 'CONCLUIDA') return 'ui-selo--ok'
  if (item.status === 'FALHOU' || item.status === 'PAUSADA') return 'ui-selo--atencao'
  if (STATUS_FINAIS.includes(item.status)) return ''
  return 'ui-selo--lugar'
}
</script>

<template>
  <div class="ha">
    <!-- Recarregou no meio do envio -->
    <section v-if="envioSemPlanilhas" class="ui-folha ui-cartao" aria-labelledby="ha-interrompido">
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-cloud-slash" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="ha-interrompido" class="ui-cartao__titulo">
            {{ t('importacaoHistorico.interrompido.titulo') }}
          </h2>
          <p class="ui-cartao__descricao">{{ t('importacaoHistorico.interrompido.texto') }}</p>
        </span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-trash"
          :label="t('importacao.descartar')"
          :loading="ocupado"
          @click="descartar"
        />
      </header>
    </section>

    <template v-else>
      <!-- As planilhas -->
      <section class="ui-folha ui-cartao" aria-labelledby="ha-planilhas">
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-files" /></span>
          <span class="ui-cartao__titulos">
            <h2 id="ha-planilhas" class="ui-cartao__titulo">
              {{ t('importacaoHistorico.arquivos.titulo') }}
            </h2>
            <p class="ui-cartao__descricao">{{ t('importacaoHistorico.arquivos.texto') }}</p>
          </span>
        </header>

        <ul class="ui-lista ha__lista">
          <li
            v-for="linha in linhas"
            :key="linha.tipo"
            class="ui-linha ha__linha"
            :class="{ 'ha__linha--soltando': soltandoEm === linha.tipo }"
            :data-planilha="linha.tipo"
            @dragenter.prevent="soltandoEm = linha.tipo"
            @dragover.prevent
            @dragleave.self="soltandoEm = null"
            @drop.prevent="aoSoltar(linha.tipo, $event)"
          >
            <span
              class="ui-ladrilho ui-ladrilho--p"
              :class="{ 'ha__ladrilho--pronto': linha.planilha }"
              aria-hidden="true"
            >
              <i
                :class="
                  store.lendo === linha.tipo
                    ? 'ph ph-spin ph-circle-notch'
                    : linha.planilha
                      ? 'ph ph-check'
                      : ICONE_DO_TIPO[linha.tipo]
                "
              />
            </span>
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo">
                {{ rotulosDoHistorico.tipo(linha.tipo) }}
              </strong>
              <span class="ui-linha__meta">
                <template v-if="linha.planilha">
                  <bdi class="ha__arquivo">{{ linha.planilha.arquivo }}</bdi> ·
                  <span class="ui-num">{{ linha.detalhe }}</span>
                </template>
                <template v-else>{{ linha.detalhe }}</template>
              </span>
              <span v-if="linha.erro" class="ha__erro" role="alert">
                <i class="ph ph-warning-circle" aria-hidden="true" />
                {{ linha.erro }}
              </span>
            </span>
            <span class="ui-linha__fim ha__acoes">
              <Button
                v-if="linha.planilha"
                type="button"
                size="small"
                severity="secondary"
                text
                icon="ph ph-x"
                :aria-label="
                  t('importacaoHistorico.arquivos.tirar', {
                    tipo: rotulosDoHistorico.tipo(linha.tipo),
                  })
                "
                :disabled="!store.podeTrocar"
                @click="store.tirarPlanilha(linha.tipo)"
              />
              <FileUpload
                :ref="(el) => guardarEscolha(linha.tipo, el)"
                mode="basic"
                accept=".xlsx,.csv,.txt,.xls"
                auto
                custom-upload
                :choose-icon="linha.planilha ? 'ph ph-arrow-clockwise' : 'ph ph-folder-open'"
                :choose-label="
                  linha.planilha
                    ? t('importacaoHistorico.arquivos.trocar')
                    : t('importacaoHistorico.arquivos.escolher')
                "
                :choose-button-props="{ severity: 'secondary', outlined: true, size: 'small' }"
                class="ha__escolher"
                :disabled="store.lendo !== null || !store.podeTrocar"
                @uploader="aoEscolher(linha.tipo, $event)"
              />
            </span>
          </li>
        </ul>

        <p class="eg__dica ha__formatos">
          {{ t('clinico.migracao.arquivo.formatos', { mb: LIMITE_DO_ARQUIVO_MB }) }}
          · {{ t('importacaoHistorico.arquivos.soltar') }}
        </p>
      </section>

      <!-- Quem responde e como ler -->
      <section class="ui-folha ui-cartao" aria-labelledby="ha-leitura">
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-sliders-horizontal" /></span>
          <span class="ui-cartao__titulos">
            <h2 id="ha-leitura" class="ui-cartao__titulo">
              {{ t('importacaoHistorico.leitura.titulo') }}
            </h2>
            <p class="ui-cartao__descricao">{{ t('importacaoHistorico.leitura.texto') }}</p>
          </span>
        </header>

        <div class="ha__assuntos">
          <div class="ha__assunto">
            <div class="ha__sobre">
              <h3 class="ha__titulo">{{ t('importacaoHistorico.leitura.profissional') }}</h3>
              <p class="ha__descricao">{{ t('importacaoHistorico.leitura.profissionalDica') }}</p>
            </div>
            <div class="eg__secao">
              <label class="eg__rotulo" for="ha-profissional">{{
                t('importacaoHistorico.leitura.veterinario')
              }}</label>
              <Select
                v-model="store.profissionalId"
                input-id="ha-profissional"
                :options="opcoesDeProfissional"
                option-label="rotulo"
                option-value="valor"
                :loading="carregandoProfissionais"
                :placeholder="t('importacaoHistorico.leitura.escolher')"
                :empty-message="t('importacaoHistorico.leitura.semVeterinarios')"
                :disabled="!store.podeTrocar"
                filter
                :filter-placeholder="t('importacaoHistorico.leitura.procurar')"
              />
              <p v-if="erroDosProfissionais" class="eg__invalido" role="alert">
                {{ erroDosProfissionais }}
              </p>
            </div>
          </div>

          <div class="ha__assunto">
            <div class="ha__sobre">
              <h3 class="ha__titulo">{{ t('importacaoHistorico.leitura.datas') }}</h3>
              <p class="ha__descricao">{{ t('importacaoHistorico.leitura.datasDica') }}</p>
            </div>
            <div class="eg__secao">
              <SelectButton
                v-model="ordem"
                :options="opcoesDeOrdem"
                option-label="rotulo"
                option-value="valor"
                :allow-empty="false"
                :disabled="!store.podeTrocar"
                :aria-label="t('importacaoHistorico.leitura.datas')"
              />
            </div>
          </div>

          <div v-if="store.planilhas.PESO" class="ha__assunto">
            <div class="ha__sobre">
              <h3 class="ha__titulo">{{ t('importacaoHistorico.leitura.peso') }}</h3>
              <p class="ha__descricao">{{ t('importacaoHistorico.leitura.pesoDica') }}</p>
            </div>
            <div class="eg__secao">
              <SelectButton
                v-model="unidade"
                :options="opcoesDePeso"
                option-label="rotulo"
                option-value="valor"
                :allow-empty="false"
                :disabled="!store.podeTrocar"
                :aria-label="t('importacaoHistorico.leitura.peso')"
              />
            </div>
          </div>
        </div>

        <footer class="ui-cartao__pe ha__pe">
          <p v-if="falta" class="eg__dica ha__falta">{{ falta }}</p>
          <span class="ha__espaco" />
          <Button
            type="button"
            icon="ph ph-arrow-right"
            icon-pos="right"
            :label="t('importacaoHistorico.leitura.continuar')"
            :disabled="!store.arquivosProntos"
            @click="store.irPara('colunas')"
          />
        </footer>
      </section>
    </template>

    <!-- As importações anteriores -->
    <section v-if="anteriores.length" class="ui-folha ui-cartao" aria-labelledby="ha-anteriores">
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"
          ><i class="ph ph-clock-counter-clockwise"
        /></span>
        <span class="ui-cartao__titulos">
          <h2 id="ha-anteriores" class="ui-cartao__titulo">
            {{ t('importacao.historico.titulo') }}
          </h2>
          <p class="ui-cartao__descricao">{{ t('importacao.historico.texto') }}</p>
        </span>
      </header>
      <ul class="ui-lista">
        <li v-for="item in anteriores" :key="item.id" class="ui-linha">
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo">
              <bdi>{{ item.arquivoNome || t('importacao.historico.semNome') }}</bdi>
              <span class="ui-selo" :class="tomDoStatus(item)">{{ rotuloDoStatus(item) }}</span>
            </strong>
            <span class="ui-linha__meta ui-num">
              {{ rotulos.data(item.criadaEm) }} ·
              {{
                t(
                  'importacao.linhasDoArquivo',
                  { n: rotulos.numero(item.totalLinhas) },
                  item.totalLinhas,
                )
              }}
              <template v-if="item.status === 'CONCLUIDA'">
                · {{ t('importacao.historico.entraram', { n: rotulos.numero(item.criados) }) }}
              </template>
            </span>
          </span>
          <!-- A confirmada abre no fim: o relatório e o desfazer. -->
          <span v-if="item.confirmadaEm && store.podeTrocar" class="ui-linha__fim">
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-arrow-right"
              icon-pos="right"
              :label="t('importacao.historico.abrir')"
              :aria-label="`${t('importacao.historico.abrir')}: ${item.arquivoNome || t('importacao.historico.semNome')}`"
              @click="store.abrirAnterior(item)"
            />
          </span>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.ha {
  display: grid;
  gap: 20px;
}

.ha__lista {
  margin: 0;
}

.ha__linha {
  transition: background-color 160ms ease-out;
}

/* Arrastando um arquivo por cima, a linha acende: é nela que ele cai. */
.ha__linha--soltando {
  background: var(--superficie-2);
  outline: 1.5px dashed var(--tinta-3);
  outline-offset: -4px;
}

.ha__ladrilho--pronto {
  background: var(--ok-fundo);
  color: var(--ok-tinta);
}

.ha__arquivo {
  color: var(--tinta);
  font-weight: 550;
}

.ha__erro {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--risco-tinta);
  font-size: 13px;
}

.ha__acoes {
  display: flex;
  align-items: center;
  gap: 4px;
}

.ha__escolher :deep(.p-fileupload-choose-button) {
  white-space: nowrap;
}

.ha__formatos {
  margin-top: 4px;
}

.ha__assuntos {
  display: grid;
  container: ha-leitura / inline-size;
}

/* Um assunto por faixa: à esquerda o que ele muda, à direita o campo (o modelo da Política). */
.ha__assunto {
  display: grid;
  gap: 12px 40px;
  padding: 18px 0;
}

.ha__assunto + .ha__assunto {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.ha__assunto:first-child {
  padding-top: 4px;
}

@container ha-leitura (min-width: 760px) {
  .ha__assunto {
    grid-template-columns: minmax(14rem, 22rem) minmax(0, 28rem);
  }
}

.ha__sobre {
  display: grid;
  align-content: start;
  gap: 4px;
}

.ha__titulo {
  margin: 0;
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 650;
  line-height: 1.35;
}

.ha__descricao {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.ha__pe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
}

.ha__falta {
  max-width: 40rem;
}

.ha__espaco {
  flex: 1;
}

@media (prefers-reduced-motion: reduce) {
  .ha__linha {
    transition: none;
  }
}
</style>
