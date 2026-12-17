<script setup lang="ts">
/**
 * Passo 2 da importação do histórico: para onde vai cada coluna, planilha por planilha, e o envio.
 *
 * O palpite vem pelo título; aqui se confere e se troca. Um campo vai para uma coluna só. Cada
 * planilha diz o que falta (um jeito de achar o animal, o campo principal e a data). As linhas saem
 * em lotes de até 500 linhas e 1 MB; com erro no meio, o envio para no lote que falhou e sai de novo
 * com a mesma chave.
 */
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import ProgressBar from 'primevue/progressbar'
import Select from 'primevue/select'
import { useToast } from 'primevue/usetoast'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import '@/components/parceiro/estabelecimento/gaveta.css'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import {
  CAMPOS_DO_ANIMAL,
  CAMPOS_DO_REGISTRO,
  type FaltaNaPlanilha,
} from '@/components/importacao-historico/planilhas-do-historico'
import {
  ICONE_DO_TIPO,
  useRotulosDoHistorico,
} from '@/components/importacao-historico/useRotulosDoHistorico'
import { exemplosDaColuna, preenchidasNaColuna } from '@/features/clinico/domain/migracao'
import { letraDaColuna } from '@/features/clinico/domain/planilha'
import { ApiError } from '@/service/api'
import type {
  CampoDoHistorico,
  TipoDeHistorico,
} from '@/service/parceiro/importacao-historico-service'
import { useImportacaoDoHistoricoStore } from '@/stores/importacao-do-historico'

const { t } = useI18n()
const toast = useToast()
const store = useImportacaoDoHistoricoStore()
const rotulos = useRotulosDoCadastro()
const rotulosDoHistorico = useRotulosDoHistorico()

const NAO_USAR = '__nao__'

function gruposDoTipo(tipo: TipoDeHistorico) {
  return [
    {
      rotulo: t('importacaoHistorico.colunas.grupoAnimal'),
      itens: CAMPOS_DO_ANIMAL.map((campo) => ({
        valor: campo,
        rotulo: rotulosDoHistorico.campo(campo),
      })),
    },
    {
      rotulo: t('importacaoHistorico.colunas.grupoRegistro'),
      itens: CAMPOS_DO_REGISTRO[tipo].map((campo) => ({
        valor: campo,
        rotulo: rotulosDoHistorico.campo(campo),
      })),
    },
    {
      rotulo: t('importacaoHistorico.colunas.grupoNenhum'),
      itens: [{ valor: NAO_USAR, rotulo: t('importacaoHistorico.colunas.naoUsar') }],
    },
  ]
}

const travadas = computed(() => Boolean(store.importacao) || Boolean(store.envio))

const planilhas = computed(() =>
  store.tiposEscolhidos.map((tipo) => {
    const planilha = store.planilhas[tipo]!
    const ligadas = store.colunas[tipo] ?? []
    return {
      tipo,
      planilha,
      grupos: gruposDoTipo(tipo),
      faltas: store.faltas[tipo] ?? [],
      colunas: planilha.cabecalhos.map((cabecalho, coluna) => ({
        coluna,
        letra: letraDaColuna(coluna),
        titulo: cabecalho || t('clinico.migracao.colunas.semTitulo'),
        exemplos: exemplosDaColuna(planilha, coluna).join(' · '),
        preenchidas: preenchidasNaColuna(planilha, coluna),
        campo: ligadas.find((item) => item.coluna === coluna)?.campo ?? null,
      })),
    }
  }),
)

function frase(faltas: FaltaNaPlanilha[]) {
  const lista = new Intl.ListFormat(rotulos.intl(), { type: 'conjunction' }).format(
    faltas.map((falta) =>
      falta === 'animal'
        ? t('importacaoHistorico.colunas.faltaAnimal')
        : rotulosDoHistorico.campo(falta),
    ),
  )
  return t('importacaoHistorico.colunas.falta', { campos: lista })
}

function trocar(tipo: TipoDeHistorico, coluna: number, valor: string) {
  store.ligarColuna(tipo, coluna, valor === NAO_USAR ? null : (valor as CampoDoHistorico))
}

/* ------------------------------------------------------------------------------ envio */

const erro = ref('')
/** 409 `HISTORICO_VACINAS_DEMAIS`: a coluna da vacina parece outra; conferir, descartar e recomeçar. */
const vacinasDemais = ref<number | null>(null)
const ocupado = ref(false)

function lerErroDoEnvio(err: unknown) {
  if (err instanceof ApiError && err.codigo === 'HISTORICO_VACINAS_DEMAIS') {
    const limite = Number(err.detalhes.limite)
    vacinasDemais.value = Number.isFinite(limite) && limite > 0 ? limite : 2000
    erro.value = ''
    return
  }
  erro.value = lerErroDoCadastro(err, t('importacao.envio.erro')).mensagem
}

async function enviar() {
  erro.value = ''
  vacinasDemais.value = null
  ocupado.value = true
  try {
    await store.enviar()
  } catch (err) {
    lerErroDoEnvio(err)
  } finally {
    ocupado.value = false
  }
}

async function tentarDeNovo() {
  erro.value = ''
  ocupado.value = true
  try {
    await store.mandarLinhas()
  } catch (err) {
    lerErroDoEnvio(err)
  } finally {
    ocupado.value = false
  }
}

async function descartar() {
  ocupado.value = true
  try {
    await store.descartar()
    erro.value = ''
    vacinasDemais.value = null
    toast.add({ severity: 'success', summary: t('importacao.descartada'), life: 3000 })
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem
  } finally {
    ocupado.value = false
  }
}

async function responderReimportacao(importar: boolean) {
  ocupado.value = true
  try {
    await store.responderReimportacao(importar)
  } catch (err) {
    lerErroDoEnvio(err)
  } finally {
    ocupado.value = false
  }
}

const resumoDoEnvio = computed(() =>
  t('importacaoHistorico.envio.resumo', {
    linhas: t(
      'clinico.migracao.comum.linhasN',
      { n: rotulos.numero(store.totalDeLinhas) },
      store.totalDeLinhas,
    ),
    planilhas: t(
      'importacaoHistorico.envio.planilhas',
      { n: store.tiposEscolhidos.length },
      store.tiposEscolhidos.length,
    ),
  }),
)
</script>

<template>
  <div class="hc">
    <section
      v-for="item in planilhas"
      :key="item.tipo"
      class="ui-folha ui-cartao"
      :aria-labelledby="`hc-${item.tipo}`"
      :data-colunas="item.tipo"
    >
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i :class="ICONE_DO_TIPO[item.tipo]" /></span>
        <span class="ui-cartao__titulos">
          <h2 :id="`hc-${item.tipo}`" class="ui-cartao__titulo">
            {{ rotulosDoHistorico.tipo(item.tipo) }}
          </h2>
          <p class="ui-cartao__descricao">
            <bdi>{{ item.planilha.arquivo }}</bdi> ·
            <span class="ui-num">{{
              t(
                'clinico.migracao.comum.linhasN',
                { n: rotulos.numero(item.planilha.linhas.length) },
                item.planilha.linhas.length,
              )
            }}</span>
          </p>
        </span>
      </header>

      <p v-if="item.faltas.length" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ frase(item.faltas) }}</span>
      </p>

      <ul class="hc__lista">
        <li v-for="coluna in item.colunas" :key="coluna.coluna" class="hc__coluna">
          <span class="hc__texto">
            <strong>
              {{ t('clinico.migracao.colunas.coluna', { letra: coluna.letra }) }} ·
              <bdi>{{ coluna.titulo }}</bdi>
            </strong>
            <span class="hc__exemplos">{{
              coluna.exemplos || t('clinico.migracao.colunas.vazia')
            }}</span>
            <span v-if="!coluna.campo && coluna.preenchidas" class="hc__aviso">
              {{
                t(
                  'importacaoHistorico.colunas.naoVem',
                  { n: coluna.preenchidas },
                  coluna.preenchidas,
                )
              }}
            </span>
          </span>
          <Select
            :model-value="coluna.campo ?? NAO_USAR"
            :options="item.grupos"
            option-group-label="rotulo"
            option-group-children="itens"
            option-label="rotulo"
            option-value="valor"
            class="hc__campo"
            :disabled="travadas"
            :aria-label="
              t('importacaoHistorico.colunas.vaiPara', {
                coluna: coluna.letra,
                planilha: rotulosDoHistorico.tipo(item.tipo),
              })
            "
            @update:model-value="(valor: string) => trocar(item.tipo, coluna.coluna, valor)"
          />
        </li>
      </ul>
    </section>

    <!-- O envio -->
    <section class="ui-folha ui-cartao" aria-labelledby="hc-enviar">
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-paper-plane-tilt" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="hc-enviar" class="ui-cartao__titulo">
            {{ t('importacaoHistorico.envio.titulo') }}
          </h2>
          <p class="ui-cartao__descricao">{{ t('importacaoHistorico.envio.texto') }}</p>
        </span>
      </header>

      <div class="hc__envio">
        <p class="hc__nota ui-num">{{ resumoDoEnvio }}</p>

        <div v-if="store.envio" class="hc__progresso" role="status">
          <span class="ui-num">
            {{
              t(
                store.envio.parado ? 'importacaoHistorico.envio.parou' : 'importacao.envio.andando',
                {
                  feitas: rotulos.numero(store.envio.feitas),
                  total: rotulos.numero(store.envio.total),
                },
              )
            }}
          </span>
          <ProgressBar
            :value="
              store.envio.total ? Math.round((store.envio.feitas / store.envio.total) * 100) : 0
            "
            :show-value="false"
            :aria-label="t('importacaoHistorico.envio.titulo')"
          />
        </div>

        <p v-if="vacinasDemais !== null" class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{
            t('importacaoHistorico.envio.vacinasDemais', { limite: rotulos.numero(vacinasDemais) })
          }}</span>
        </p>

        <p v-if="erro" class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
      </div>

      <footer class="ui-cartao__pe hc__pe">
        <Button
          v-if="!store.importacao"
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-arrow-left"
          :label="t('importacaoHistorico.colunas.voltar')"
          :disabled="ocupado"
          @click="store.irPara('arquivos')"
        />
        <span class="hc__espaco" />
        <Button
          v-if="store.importacao && store.envio?.parado && !store.jaImportadoEm"
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-trash"
          :label="t('importacao.descartar')"
          :disabled="ocupado"
          @click="descartar"
        />
        <Button
          v-if="
            store.importacao &&
            store.envio?.parado &&
            !store.jaImportadoEm &&
            vacinasDemais === null
          "
          type="button"
          icon="ph ph-arrow-clockwise"
          :label="t('cadastro.tentarDeNovo')"
          :loading="ocupado"
          @click="tentarDeNovo"
        />
        <Button
          v-else-if="!store.importacao"
          type="button"
          icon="ph ph-paper-plane-tilt"
          :label="t('importacaoHistorico.envio.enviar')"
          :loading="ocupado"
          :disabled="!store.semFaltas || !store.arquivosProntos"
          @click="enviar"
        />
      </footer>
    </section>

    <Dialog
      :visible="store.jaImportadoEm !== null"
      modal
      :closable="false"
      :header="t('importacaoHistorico.jaImportado.titulo')"
      class="hc__dialogo"
    >
      <p class="hc__dialogo-texto">
        {{
          t('importacaoHistorico.jaImportado.texto', {
            data: store.jaImportadoEm ? rotulos.data(store.jaImportadoEm) : '',
          })
        }}
      </p>
      <template #footer>
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('importacao.jaImportado.nao')"
          :disabled="ocupado"
          @click="responderReimportacao(false)"
        />
        <Button
          type="button"
          :label="t('importacao.jaImportado.sim')"
          :loading="ocupado"
          @click="responderReimportacao(true)"
        />
      </template>
    </Dialog>
  </div>
</template>

<style scoped>
.hc {
  display: grid;
  gap: 20px;
}

.hc__lista {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
  container: hc-colunas / inline-size;
}

/* A coluna à esquerda (título e o começo do conteúdo), o campo à direita; no estreito, embaixo. */
.hc__coluna {
  display: grid;
  align-items: center;
  gap: 8px 24px;
  padding: 12px 0;
}

.hc__coluna + .hc__coluna {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

@container hc-colunas (min-width: 640px) {
  .hc__coluna {
    grid-template-columns: minmax(0, 1fr) minmax(15rem, 20rem);
  }
}

.hc__texto {
  display: grid;
  min-width: 0;
  gap: 2px;
  color: var(--tinta-2);
  font-size: 13px;
}

.hc__texto strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.hc__exemplos {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hc__aviso {
  color: var(--atencao-tinta);
}

.hc__campo {
  width: 100%;
}

.hc__envio {
  display: grid;
  gap: 12px;
}

.hc__nota {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.hc__progresso {
  display: grid;
  gap: 6px;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.hc__progresso :deep(.p-progressbar) {
  height: 8px;
}

.hc__pe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.hc__espaco {
  flex: 1;
}

.hc__dialogo-texto {
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.5;
}
</style>
