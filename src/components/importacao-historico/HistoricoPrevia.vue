<script setup lang="ts">
/**
 * Passo 4 da importação do histórico: a prévia do servidor e o confirmar (guia, "Prévia").
 *
 * Por tipo, quantas linhas entram, já existem, não entram e ficaram em dúvida; os motivos de cada
 * grupo; os anexos esperados e recebidos. O confirmar só aparece para quem tem a permissão clínica
 * de todos os tipos que entram (vacina: `vacina.aplicar`; consulta e anexo: `prontuario.escrever`;
 * peso e alergia: `paciente.escrever`): o GESTOR prepara, o dono ou o veterinário confirma.
 */
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import Skeleton from 'primevue/skeleton'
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
import { ApiError } from '@/service/api'
import {
  PERMISSAO_DO_TIPO,
  tiposSemPermissao,
  type ContagemPorMotivoDoHistorico,
  type TipoDeHistorico,
} from '@/service/parceiro/importacao-historico-service'
import { useImportacaoDoHistoricoStore } from '@/stores/importacao-do-historico'
import { useParceiroStore } from '@/stores/parceiro'

const { t } = useI18n()
const toast = useToast()
const store = useImportacaoDoHistoricoStore()
const parceiro = useParceiroStore()
const rotulos = useRotulosDoCadastro()
const rotulosDoHistorico = useRotulosDoHistorico()

/* ------------------------------------------------------------------------------ leitura */

const lendo = ref(false)
const erroDeLeitura = ref('')

async function ler() {
  lendo.value = true
  erroDeLeitura.value = ''
  try {
    await store.lerResumo()
  } catch (err) {
    erroDeLeitura.value = lerErroDoCadastro(err, t('importacaoHistorico.previa.erro')).mensagem
  } finally {
    lendo.value = false
  }
}

onMounted(() => void ler())

const resumo = computed(() => store.resumo)

const porTipo = computed(() => {
  const lista = resumo.value?.porTipo ?? []
  return TIPOS_DE_PLANILHA.flatMap((tipo) => {
    const item = lista.find((linha) => linha.tipo === tipo)
    return item && item.linhas > 0 ? [item] : []
  })
})

const registros = computed(() => porTipo.value.reduce((soma, item) => soma + item.entram, 0))
const emDuvida = computed(() => porTipo.value.reduce((soma, item) => soma + item.emDuvida, 0))
const duvidas = computed(() => resumo.value?.duvidasAbertas ?? 0)

/** Linha em branco já vem contada à parte: não repete entre os motivos. */
const fora = computed(() =>
  (resumo.value?.foraPorMotivo ?? []).filter((item) => item.motivo !== 'LINHA_EM_BRANCO'),
)

const grupos = computed(() =>
  [
    {
      chave: 'fora',
      titulo: t('importacaoHistorico.previa.motivos.fora'),
      dica: t('importacaoHistorico.previa.motivos.foraDica'),
      itens: fora.value,
    },
    {
      chave: 'duplicados',
      titulo: t('importacaoHistorico.previa.motivos.duplicados'),
      dica: t('importacaoHistorico.previa.motivos.duplicadosDica'),
      itens: resumo.value?.duplicadosPorMotivo ?? [],
    },
    {
      chave: 'ajustes',
      titulo: t('importacaoHistorico.previa.motivos.ajustes'),
      dica: t('importacaoHistorico.previa.motivos.ajustesDica'),
      itens: resumo.value?.ajustesPorMotivo ?? [],
    },
  ].filter((grupo) => grupo.itens.length),
)

function ordenados(itens: readonly ContagemPorMotivoDoHistorico[]) {
  return [...itens].sort((a, b) => b.linhas - a.linhas)
}

function linhas(n: number) {
  return t('clinico.migracao.comum.linhasN', { n: rotulos.numero(n) }, n)
}

/* --------------------------------------------------------------------------- permissão */

/** Os tipos que entram e pedem uma permissão que esta conta não tem. */
const semPermissao = computed(() =>
  tiposSemPermissao(
    porTipo.value.filter((item) => item.entram > 0).map((item) => item.tipo),
    (permissao) => parceiro.temPermissao(permissao),
  ),
)

function lista(tipos: readonly TipoDeHistorico[]) {
  return new Intl.ListFormat(rotulos.intl(), { type: 'conjunction' }).format(
    tipos.map((tipo) => rotulosDoHistorico.tipo(tipo).toLocaleLowerCase(rotulos.intl())),
  )
}

const frase = computed(() => ({
  registros: t(
    'importacaoHistorico.previa.confirmar.registros',
    { n: rotulos.numero(registros.value) },
    registros.value,
  ),
  pacientes: t(
    'importacaoHistorico.previa.confirmar.pacientes',
    { n: rotulos.numero(resumo.value?.pacientes ?? 0) },
    resumo.value?.pacientes ?? 0,
  ),
}))

/*
 * Com vacina ainda sem escolha, o confirmar fica de pé: o servidor recusa com
 * HISTORICO_COM_DUVIDAS, e o aviso diz quantas faltam e leva ao passo das vacinas.
 */
const podeConfirmar = computed(
  () => Boolean(resumo.value) && registros.value > 0 && semPermissao.value.length === 0,
)

/** A importação tem planilha de vacinas: o passo anterior é o delas. */
const temVacinas = computed(() => porTipo.value.some((item) => item.tipo === 'VACINA'))

/* ---------------------------------------------------------------------------- confirmar */

const perguntando = ref(false)
const ocupado = ref(false)
const erro = ref('')

async function confirmar() {
  ocupado.value = true
  erro.value = ''
  try {
    await store.confirmar()
    perguntando.value = false
    toast.add({
      severity: 'success',
      summary: t('importacaoHistorico.previa.confirmar.feito'),
      life: 4000,
    })
  } catch (err) {
    perguntando.value = false
    if (err instanceof ApiError && err.codigo === 'SEM_PERMISSAO') {
      const tipo = err.detalhes.tipo
      erro.value =
        typeof tipo === 'string' && tipo in PERMISSAO_DO_TIPO
          ? t('importacaoHistorico.previa.confirmar.recusada', {
              tipo: lista([tipo as TipoDeHistorico]),
            })
          : err.message
    } else {
      erro.value = lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem
    }
  } finally {
    ocupado.value = false
  }
}

async function descartar() {
  ocupado.value = true
  erro.value = ''
  try {
    await store.descartar()
    toast.add({ severity: 'success', summary: t('importacao.descartada'), life: 3000 })
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem
  } finally {
    ocupado.value = false
  }
}
</script>

<template>
  <div class="hv">
    <!-- O plano -->
    <section class="ui-folha ui-cartao" aria-labelledby="hv-titulo" aria-live="polite">
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-eye" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="hv-titulo" class="ui-cartao__titulo">
            {{ t('importacaoHistorico.previa.titulo') }}
          </h2>
          <p class="ui-cartao__descricao">{{ t('importacaoHistorico.previa.texto') }}</p>
        </span>
      </header>

      <div v-if="lendo && !resumo" class="hv__lendo" role="status">
        <span class="sr-only">{{ t('importacaoHistorico.previa.lendo') }}</span>
        <Skeleton v-for="n in 3" :key="n" height="2.2rem" />
      </div>

      <div v-else-if="erroDeLeitura && !resumo" class="hv__falha">
        <p class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroDeLeitura }}</span>
        </p>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-arrow-clockwise"
          :label="t('cadastro.tentarDeNovo')"
          @click="ler"
        />
      </div>

      <template v-else-if="resumo">
        <table class="hv__tabela">
          <thead>
            <tr>
              <th scope="col">{{ t('importacaoHistorico.resultado.planilha') }}</th>
              <th scope="col" class="hv__num">{{ t('importacaoHistorico.previa.linhas') }}</th>
              <th scope="col" class="hv__num">{{ rotulosDoHistorico.destino('ENTRA') }}</th>
              <th scope="col" class="hv__num">{{ rotulosDoHistorico.destino('DUPLICADO') }}</th>
              <th scope="col" class="hv__num">{{ rotulosDoHistorico.destino('FORA') }}</th>
              <th scope="col" class="hv__num">{{ rotulosDoHistorico.destino('DUVIDA') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in porTipo" :key="item.tipo" :data-tipo="item.tipo">
              <th scope="row">
                <span class="hv__tipo">
                  <i :class="ICONE_DO_TIPO[item.tipo]" aria-hidden="true" />
                  {{ rotulosDoHistorico.tipo(item.tipo) }}
                </span>
              </th>
              <td class="hv__num ui-num">{{ rotulos.numero(item.linhas) }}</td>
              <td class="hv__num ui-num hv__entra">
                <span :class="{ hv__zero: !item.entram }">{{ rotulos.numero(item.entram) }}</span>
              </td>
              <td class="hv__num ui-num">
                <span :class="{ hv__zero: !item.duplicados }">{{
                  rotulos.numero(item.duplicados)
                }}</span>
              </td>
              <td class="hv__num ui-num">
                <span :class="{ hv__zero: !item.naoEntram }">{{
                  rotulos.numero(item.naoEntram)
                }}</span>
              </td>
              <td class="hv__num ui-num">
                <span :class="{ hv__zero: !item.emDuvida }">{{
                  rotulos.numero(item.emDuvida)
                }}</span>
              </td>
            </tr>
          </tbody>
        </table>

        <ul v-if="resumo.emBranco || resumo.anexosEsperados" class="hv__notas">
          <li v-if="resumo.anexosEsperados">
            <i class="ph ph-paperclip" aria-hidden="true" />
            {{
              t('importacaoHistorico.previa.anexos', {
                recebidos: rotulos.numero(resumo.anexosRecebidos),
                esperados: rotulos.numero(resumo.anexosEsperados),
              })
            }}
          </li>
          <li v-if="resumo.emBranco">
            <i class="ph ph-minus-circle" aria-hidden="true" />
            {{
              t(
                'importacaoHistorico.previa.emBranco',
                { n: rotulos.numero(resumo.emBranco) },
                resumo.emBranco,
              )
            }}
          </li>
        </ul>
      </template>
    </section>

    <!-- Os motivos -->
    <section v-if="grupos.length" class="ui-folha ui-cartao" aria-labelledby="hv-motivos">
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"
          ><i class="ph ph-list-magnifying-glass"
        /></span>
        <span class="ui-cartao__titulos">
          <h2 id="hv-motivos" class="ui-cartao__titulo">
            {{ t('importacaoHistorico.previa.motivos.titulo') }}
          </h2>
          <p class="ui-cartao__descricao">{{ t('importacaoHistorico.previa.motivos.texto') }}</p>
        </span>
      </header>

      <div class="hv__assuntos">
        <div
          v-for="grupo in grupos"
          :key="grupo.chave"
          class="hv__assunto"
          :data-grupo="grupo.chave"
        >
          <div class="hv__sobre">
            <h3 class="hv__titulo">{{ grupo.titulo }}</h3>
            <p class="hv__descricao">{{ grupo.dica }}</p>
          </div>
          <ul class="hv__motivos">
            <li v-for="item in ordenados(grupo.itens)" :key="item.motivo" class="hv__motivo">
              <span>{{ rotulosDoHistorico.motivo(item.motivo) }}</span>
              <span class="hv__quantas ui-num">{{ linhas(item.linhas) }}</span>
            </li>
          </ul>
        </div>
      </div>
    </section>

    <!-- O confirmar -->
    <section class="ui-folha ui-cartao" aria-labelledby="hv-confirmar">
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-check-circle" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="hv-confirmar" class="ui-cartao__titulo">
            {{ t('importacaoHistorico.previa.confirmar.titulo') }}
          </h2>
          <p class="ui-cartao__descricao">
            {{ t('importacaoHistorico.previa.confirmar.texto') }}
          </p>
        </span>
      </header>

      <div v-if="resumo" class="hv__confirmar">
        <p v-if="registros" class="hv__resumo ui-num">
          {{ t('importacaoHistorico.previa.confirmar.resumo', frase, registros) }}
        </p>
        <p v-else class="eg__erro" role="alert">
          <i class="ph ph-info" aria-hidden="true" />
          <span>{{ t('importacaoHistorico.previa.confirmar.nada') }}</span>
        </p>

        <div v-if="duvidas || emDuvida" class="hv__duvidas">
          <p class="hv__aviso" role="status">
            <i class="ph ph-syringe" aria-hidden="true" />
            <span>{{
              t(
                'importacaoHistorico.previa.confirmar.duvidas',
                { n: rotulos.numero(duvidas || emDuvida) },
                duvidas || emDuvida,
              )
            }}</span>
          </p>
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-syringe"
            :label="t('importacaoHistorico.previa.confirmar.escolher')"
            :disabled="ocupado"
            @click="store.irPara('vacinas')"
          />
        </div>

        <p v-if="registros && semPermissao.length" class="hv__aviso" role="status">
          <i class="ph ph-lock-simple" aria-hidden="true" />
          <span>{{
            t('importacaoHistorico.previa.confirmar.semPermissao', { tipos: lista(semPermissao) })
          }}</span>
        </p>

        <p v-if="erro" class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
      </div>

      <footer class="ui-cartao__pe hv__pe">
        <Button
          v-if="temVacinas"
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-arrow-left"
          :label="t('importacaoHistorico.previa.voltarAsVacinas')"
          :disabled="ocupado"
          @click="store.irPara('vacinas')"
        />
        <Button
          v-else-if="store.recebidas.length"
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-arrow-left"
          :label="t('importacaoHistorico.previa.voltarAoResultado')"
          :disabled="ocupado"
          @click="store.irPara('colunas')"
        />
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-trash"
          :label="t('importacao.descartar')"
          :disabled="ocupado"
          @click="descartar"
        />
        <span class="hv__espaco" />
        <Button
          v-if="!semPermissao.length"
          type="button"
          icon="ph ph-check"
          :label="t('importacaoHistorico.previa.confirmar.botao')"
          :disabled="!podeConfirmar || ocupado"
          @click="perguntando = true"
        />
      </footer>
    </section>

    <Dialog
      v-model:visible="perguntando"
      modal
      :closable="!ocupado"
      :header="t('importacaoHistorico.previa.confirmar.pergunta')"
      class="hv__dialogo"
    >
      <p class="hv__dialogo-texto">
        {{ t('importacaoHistorico.previa.confirmar.perguntaTexto', frase, registros) }}
      </p>
      <template #footer>
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('importacaoHistorico.previa.confirmar.voltar')"
          :disabled="ocupado"
          @click="perguntando = false"
        />
        <Button
          type="button"
          icon="ph ph-check"
          :label="t('importacaoHistorico.previa.confirmar.sim')"
          :loading="ocupado"
          @click="confirmar"
        />
      </template>
    </Dialog>
  </div>
</template>

<style scoped>
.hv {
  display: grid;
  gap: 20px;
}

.hv__lendo {
  display: grid;
  gap: 10px;
}

.hv__falha {
  display: grid;
  justify-items: start;
  gap: 10px;
}

.hv__tabela {
  width: 100%;
  border-collapse: collapse;
  font-size: 13.5px;
}

.hv__tabela th,
.hv__tabela td {
  padding: 10px 12px;
  border-bottom: 1px solid var(--app-regua, var(--linha-suave));
  text-align: start;
}

.hv__tabela thead th {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
}

.hv__tabela tbody th {
  color: var(--tinta);
  font-weight: 600;
}

.hv__tabela tbody tr:last-child > * {
  border-bottom: 0;
}

.hv__num {
  width: 7.5rem;
  text-align: end !important;
}

.hv__entra {
  color: var(--tinta);
  font-weight: 650;
}

.hv__zero {
  color: var(--tinta-3);
  font-weight: 400;
}

.hv__tipo {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.hv__tipo i {
  color: var(--tinta-2);
  font-size: 17px;
}

.hv__notas {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
  list-style: none;
}

.hv__notas li {
  display: flex;
  align-items: center;
  gap: 8px;
}

.hv__notas i {
  font-size: 16px;
}

/* Cada grupo de motivos à esquerda, a lista à direita; no estreito, um embaixo do outro. */
.hv__assuntos {
  display: grid;
  container: hv-motivos / inline-size;
}

.hv__assunto {
  display: grid;
  gap: 10px 40px;
  padding: 16px 0;
}

.hv__assunto:first-child {
  padding-top: 0;
}

.hv__assunto:last-child {
  padding-bottom: 0;
}

.hv__assunto + .hv__assunto {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

@container hv-motivos (min-width: 760px) {
  .hv__assunto {
    grid-template-columns: minmax(14rem, 22rem) minmax(0, 1fr);
  }
}

.hv__sobre {
  display: grid;
  align-content: start;
  gap: 4px;
}

.hv__titulo {
  margin: 0;
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 600;
}

.hv__descricao {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.hv__motivos {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.hv__motivo {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  padding: 7px 0;
  color: var(--tinta);
  font-size: 13.5px;
}

.hv__motivo + .hv__motivo {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.hv__quantas {
  flex: none;
  color: var(--tinta-2);
}

.hv__confirmar {
  display: grid;
  gap: 10px;
}

.hv__resumo {
  margin: 0;
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 550;
}

.hv__duvidas {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}

.hv__aviso {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--atencao-tinta);
  font-size: 13.5px;
  line-height: 1.45;
}

.hv__aviso i {
  margin-top: 1px;
  font-size: 16px;
}

.hv__pe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.hv__espaco {
  flex: 1;
}

.hv__dialogo-texto {
  max-width: 34rem;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.5;
}
</style>
