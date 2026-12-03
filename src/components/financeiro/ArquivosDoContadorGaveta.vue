<script setup lang="ts">
/**
 * Os arquivos para o contador (PJ-7TTKDY; guia "contas a pagar, caixa e banco, DRE e fluxo", seção
 * "Relatórios e arquivos"), em Financeiro › Relatórios › "Arquivos para o contador".
 *
 * Um período em meses (mês passado, este mês, este ano ou outro) e os três arquivos embaixo, cada um
 * com o seu "Baixar": o livro de caixa (todas as contas ou uma), as contas a pagar e o resultado
 * (DRE). O CSV vem em fluxo, sem tamanho: a linha diz "Gerando o arquivo…" até ele chegar inteiro.
 *
 * - Outros arquivos sendo gerados (503 `FINANCEIRO_EXPORTACAO_OCUPADA`): a linha conta o tempo da
 *   API (`tenteDeNovoEmSegundos`) e tenta de novo sozinha, no máximo duas vezes;
 * - a conexão caiu no meio: "Não deu para baixar; tente de novo." (o fetch falha e nada se salva);
 * - período longo demais, arquivo grande demais ou taxa excedida: a mensagem da API e o porquê.
 *
 * Fechar a gaveta não para o que está sendo baixado: o arquivo salva quando chega (com um aviso).
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import { useToast } from 'primevue/usetoast'
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import {
  ARQUIVOS_DO_CONTADOR,
  ATALHOS_DO_ARQUIVO,
  TETO_EM_MESES,
  mesesDoAtalho,
  nomeDoArquivo,
  passaDoTeto,
  periodoDoArquivo,
  quantosMeses,
  type AtalhoDoArquivo,
  type MesesDoArquivo,
} from '@/components/financeiro/arquivos-do-contador'
import {
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import {
  ESPERA_DA_EXPORTACAO_S,
  TENTATIVAS_DA_EXPORTACAO,
  baixarArquivoDoContador,
  type ArquivoDoContador,
  type PedidoDoArquivo,
} from '@/service/parceiro/financeiro-relatorios-service'
import {
  listarContasFinanceiras,
  type ContaFinanceira,
} from '@/service/parceiro/financeiro-service'

const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

/* ---------------------------------------------------------------------------------- período */

const hoje = ref(diaDaApi(new Date()))
const atalho = ref<AtalhoDoArquivo>('MES_PASSADO')
const inicial = mesesDoAtalho('MES_PASSADO', hoje.value)
const mesDe = ref<Date>(dataDoDia(`${inicial.de}-01`))
const mesAte = ref<Date>(dataDoDia(`${inicial.ate}-01`))

function mesDaData(data: Date) {
  return diaDaApi(data).slice(0, 7)
}

const opcoesDeAtalho = computed(() =>
  ATALHOS_DO_ARQUIVO.map((valor) => ({ valor, rotulo: t(`financeiro.arquivos.atalhos.${valor}`) })),
)

const meses = computed<MesesDoArquivo>(() =>
  atalho.value === 'OUTRO'
    ? { de: mesDaData(mesDe.value), ate: mesDaData(mesAte.value) }
    : mesesDoAtalho(atalho.value, hoje.value),
)
const totalDeMeses = computed(() => quantosMeses(meses.value))

const escolhido = computed(() =>
  meses.value.de === meses.value.ate
    ? t('financeiro.arquivos.escolhidoUm', { mes: rotulos.mes(meses.value.de) })
    : t('financeiro.arquivos.escolhidoVarios', {
        de: rotulos.mes(meses.value.de),
        ate: rotulos.mes(meses.value.ate),
        meses: t('financeiro.arquivos.meses', totalDeMeses.value),
      }),
)

/* O fim nunca antes do começo: mexeu no começo para depois do fim, o fim vai junto. */
watch(mesDe, (de) => {
  if (mesDaData(mesAte.value) < mesDaData(de)) mesAte.value = new Date(de)
})

/* ----------------------------------------------------------------------------------- contas */

const TODAS = 'TODAS'
const contaId = ref(TODAS)
const contas = ref<ContaFinanceira[]>([])
let contasLidas = false

const opcoesDeConta = computed(() => [
  { valor: TODAS, rotulo: t('financeiro.arquivos.livro.todas') },
  ...contas.value.map((c) => ({ valor: c.id, rotulo: c.nome })),
])

async function lerContas() {
  if (contasLidas) return
  contasLidas = true
  try {
    contas.value = await listarContasFinanceiras(parceiroQuery())
  } catch {
    /* Sem a lista, fica só "Todas as contas". */
    contasLidas = false
  }
}

watch(
  aberta,
  (agora) => {
    if (!agora) return
    hoje.value = diaDaApi(new Date())
    void lerContas()
  },
  { immediate: true },
)

/* ---------------------------------------------------------------------------------- arquivos */

type Estado =
  | { fase: 'parado' }
  | { fase: 'gerando' }
  | { fase: 'esperando'; segundos: number; tentativa: number }
  | { fase: 'baixado'; nome: string }
  | { fase: 'erro'; mensagem: string; explicacao: string }

const estados = reactive<Record<ArquivoDoContador, Estado>>({
  livro: { fase: 'parado' },
  'contas-a-pagar': { fase: 'parado' },
  dre: { fase: 'parado' },
})
const relogios: Partial<Record<ArquivoDoContador, ReturnType<typeof setInterval>>> = {}

const ICONE: Record<ArquivoDoContador, string> = {
  livro: 'ph ph-book-open-text',
  'contas-a-pagar': 'ph ph-receipt',
  dre: 'ph ph-scales',
}

/* Outro período: o que já foi baixado ou recusado era do período anterior. */
watch(meses, () => {
  for (const arquivo of ARQUIVOS_DO_CONTADOR) {
    const fase = estados[arquivo].fase
    if (fase === 'baixado' || fase === 'erro') estados[arquivo] = { fase: 'parado' }
  }
})
watch(contaId, () => {
  const fase = estados.livro.fase
  if (fase === 'baixado' || fase === 'erro') estados.livro = { fase: 'parado' }
})

function ocupado(arquivo: ArquivoDoContador) {
  const fase = estados[arquivo].fase
  return fase === 'gerando' || fase === 'esperando'
}

function pedidoDe(arquivo: ArquivoDoContador): PedidoDoArquivo {
  return {
    arquivo,
    ...periodoDoArquivo(arquivo, meses.value),
    contaId: arquivo === 'livro' && contaId.value !== TODAS ? contaId.value : null,
  }
}

/** O CSV baixa como arquivo, com o nome que a API dá (o tipo e o período). */
function salvar(arquivo: Blob, nome: string) {
  const url = URL.createObjectURL(arquivo)
  const link = document.createElement('a')
  link.href = url
  link.download = nome
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

function pararRelogio(arquivo: ArquivoDoContador) {
  const relogio = relogios[arquivo]
  if (relogio) clearInterval(relogio)
  delete relogios[arquivo]
}

function numero(valor: unknown) {
  const n = Number(valor)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** "3 min" ou "40 s". */
function tempo(segundos: number) {
  return segundos >= 60
    ? t('financeiro.arquivos.tempo.minutos', { n: Math.ceil(segundos / 60) })
    : t('financeiro.arquivos.tempo.segundos', { n: segundos })
}

function lerFalha(arquivo: ArquivoDoContador, err: unknown) {
  /* A conexão caiu (antes da resposta ou no meio do arquivo): nada foi salvo. */
  if (!(err instanceof ApiError) || err.statusCode === 0) {
    return { mensagem: t('financeiro.arquivos.naoBaixou'), explicacao: '' }
  }
  const lido = lerErroDoFinanceiro(err, t('financeiro.arquivos.naoBaixou'))
  switch (lido.codigo) {
    /* A frase da API é genérica (fala de datas e de limite): aqui, o que houve com este arquivo. */
    case 'FINANCEIRO_PERIODO_INVALIDO':
      return lido.reason === 'INVERTIDO'
        ? { mensagem: t('financeiro.arquivos.invertido'), explicacao: '' }
        : {
            mensagem: t('financeiro.arquivos.longoDemais'),
            explicacao: t(`financeiro.arquivos.teto.${arquivo === 'dre' ? 'dre' : 'dias'}`),
          }
    case 'FINANCEIRO_RELATORIO_GRANDE_DEMAIS': {
      const bytes = numero(lido.detalhes.limiteBytes)
      const explicacao =
        lido.reason === 'BYTES'
          ? t('financeiro.arquivos.grande.BYTES', { mb: Math.round((bytes ?? 25_000_000) / 1e6) })
          : t('financeiro.arquivos.grande.LINHAS', {
              limite: (numero(lido.detalhes.limite) ?? 50_000).toLocaleString(rotulos.intl()),
            })
      return { mensagem: lido.mensagem, explicacao }
    }
    case 'FINANCEIRO_EXPORTACAO_OCUPADA':
      return { mensagem: lido.mensagem, explicacao: t('financeiro.arquivos.ocupadaFim') }
    case 'FINANCEIRO_TAXA_EXCEDIDA': {
      const segundos = numero(lido.detalhes.tenteDeNovoEmSegundos)
      return {
        mensagem: lido.mensagem,
        explicacao: segundos ? t('financeiro.arquivos.taxa', { tempo: tempo(segundos) }) : '',
      }
    }
    default:
      return { mensagem: lido.mensagem, explicacao: '' }
  }
}

function esperar(
  arquivo: ArquivoDoContador,
  pedido: PedidoDoArquivo,
  tentativa: number,
  segundos: number,
) {
  pararRelogio(arquivo)
  estados[arquivo] = { fase: 'esperando', segundos, tentativa }
  relogios[arquivo] = setInterval(() => {
    const agora = estados[arquivo]
    if (agora.fase !== 'esperando') return pararRelogio(arquivo)
    if (agora.segundos <= 1) {
      pararRelogio(arquivo)
      void baixar(arquivo, pedido, tentativa)
      return
    }
    estados[arquivo] = { ...agora, segundos: agora.segundos - 1 }
  }, 1000)
}

/**
 * Pede o arquivo e salva quando ele chega inteiro. A API ocupada com outros arquivos: espera o
 * tempo que ela diz e tenta de novo, até duas vezes (o pedido é o mesmo do primeiro clique).
 */
async function baixar(arquivo: ArquivoDoContador, pedido = pedidoDe(arquivo), tentativa = 0) {
  pararRelogio(arquivo)
  estados[arquivo] = { fase: 'gerando' }
  try {
    const conteudo = await baixarArquivoDoContador(pedido, parceiroQuery())
    const nome = nomeDoArquivo(arquivo, pedido)
    salvar(conteudo, nome)
    estados[arquivo] = { fase: 'baixado', nome }
    if (!aberta.value) {
      toast.add({
        severity: 'success',
        summary: t('financeiro.arquivos.feito', {
          arquivo: t(`financeiro.arquivos.${arquivo}.titulo`),
        }),
        life: 3500,
      })
    }
  } catch (err) {
    if (
      err instanceof ApiError &&
      err.codigo === 'FINANCEIRO_EXPORTACAO_OCUPADA' &&
      tentativa < TENTATIVAS_DA_EXPORTACAO
    ) {
      const segundos = numero(err.detalhes.tenteDeNovoEmSegundos) ?? ESPERA_DA_EXPORTACAO_S
      esperar(arquivo, pedido, tentativa + 1, segundos)
      return
    }
    estados[arquivo] = { fase: 'erro', ...lerFalha(arquivo, err) }
  }
}

onBeforeUnmount(() => {
  for (const arquivo of ARQUIVOS_DO_CONTADOR) pararRelogio(arquivo)
})
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.arquivos.titulo')"
    icone="ph ph-file-csv"
    largura="36rem"
  >
    <div class="eg adc">
      <p class="eg__dica">{{ t('financeiro.arquivos.dica') }}</p>

      <div class="eg__secao">
        <span id="adc-periodo" class="eg__rotulo">{{ t('financeiro.arquivos.periodo') }}</span>
        <SelectButton
          v-model="atalho"
          :options="opcoesDeAtalho"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          aria-labelledby="adc-periodo"
          class="adc__atalhos"
          data-atalho-do-arquivo
        />
      </div>

      <div v-if="atalho === 'OUTRO'" class="adc__meses">
        <div class="eg__secao">
          <span id="adc-de" class="eg__rotulo">{{ t('financeiro.arquivos.de') }}</span>
          <DatePicker
            v-model="mesDe"
            inline
            view="month"
            aria-labelledby="adc-de"
            class="adc__calendario"
            data-mes-de
          />
        </div>
        <div class="eg__secao">
          <span id="adc-ate" class="eg__rotulo">{{ t('financeiro.arquivos.ate') }}</span>
          <DatePicker
            v-model="mesAte"
            inline
            view="month"
            :min-date="mesDe"
            aria-labelledby="adc-ate"
            class="adc__calendario"
            data-mes-ate
          />
        </div>
      </div>

      <p class="adc__escolhido ui-num" data-periodo-escolhido>
        <i class="ph ph-calendar-dots" aria-hidden="true" />
        <span>{{ escolhido }}</span>
      </p>

      <ul class="adc__arquivos" :aria-label="t('financeiro.arquivos.titulo')">
        <li
          v-for="arquivo in ARQUIVOS_DO_CONTADOR"
          :key="arquivo"
          class="adc__arquivo"
          :data-arquivo="arquivo"
        >
          <span class="ui-ladrilho" aria-hidden="true"><i :class="ICONE[arquivo]" /></span>
          <span class="adc__texto">
            <strong :id="`adc-${arquivo}`" class="adc__titulo">{{
              t(`financeiro.arquivos.${arquivo}.titulo`)
            }}</strong>
            <span class="adc__descricao">{{ t(`financeiro.arquivos.${arquivo}.descricao`) }}</span>

            <Select
              v-if="arquivo === 'livro'"
              v-model="contaId"
              :options="opcoesDeConta"
              option-label="rotulo"
              option-value="valor"
              :aria-label="t('financeiro.arquivos.livro.conta')"
              :disabled="ocupado('livro')"
              size="small"
              class="adc__conta"
              data-conta-do-livro
            />

            <small
              v-if="passaDoTeto(arquivo, meses) && estados[arquivo].fase === 'parado'"
              class="adc__estado adc__estado--aviso"
              data-passa-do-teto
            >
              <i class="ph ph-warning-circle" aria-hidden="true" />
              {{ t('financeiro.arquivos.passaDoTeto', { n: TETO_EM_MESES[arquivo] }) }}
            </small>

            <small
              v-if="estados[arquivo].fase !== 'parado'"
              class="adc__estado"
              :class="`adc__estado--${estados[arquivo].fase}`"
              :role="estados[arquivo].fase === 'erro' ? 'alert' : 'status'"
              :data-estado="arquivo"
              :data-fase="estados[arquivo].fase"
            >
              <template v-if="estados[arquivo].fase === 'gerando'">
                <i class="ph ph-spinner-gap adc__girando" aria-hidden="true" />
                {{ t('financeiro.arquivos.gerando') }}
              </template>
              <template v-else-if="estados[arquivo].fase === 'esperando'">
                <i class="ph ph-hourglass-medium" aria-hidden="true" />
                {{
                  t('financeiro.arquivos.esperando', {
                    segundos: (estados[arquivo] as { segundos: number }).segundos,
                    tentativa: (estados[arquivo] as { tentativa: number }).tentativa,
                    total: TENTATIVAS_DA_EXPORTACAO,
                  })
                }}
              </template>
              <template v-else-if="estados[arquivo].fase === 'baixado'">
                <i class="ph ph-check-circle" aria-hidden="true" />
                {{
                  t('financeiro.arquivos.baixado', {
                    nome: (estados[arquivo] as { nome: string }).nome,
                  })
                }}
              </template>
              <template v-else-if="estados[arquivo].fase === 'erro'">
                <i class="ph ph-warning-circle" aria-hidden="true" />
                <span>
                  <span data-mensagem>{{
                    (estados[arquivo] as { mensagem: string }).mensagem
                  }}</span>
                  <span
                    v-if="(estados[arquivo] as { explicacao: string }).explicacao"
                    class="adc__explicacao"
                    data-explicacao
                  >
                    {{ (estados[arquivo] as { explicacao: string }).explicacao }}</span
                  >
                </span>
              </template>
            </small>
          </span>

          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            :icon="
              estados[arquivo].fase === 'erro' ? 'ph ph-arrow-clockwise' : 'ph ph-download-simple'
            "
            :label="
              estados[arquivo].fase === 'esperando'
                ? t('financeiro.arquivos.esperar')
                : estados[arquivo].fase === 'erro'
                  ? t('financeiro.arquivos.tentarDeNovo')
                  : estados[arquivo].fase === 'baixado'
                    ? t('financeiro.arquivos.baixarDeNovo')
                    : t('financeiro.arquivos.baixar')
            "
            :loading="estados[arquivo].fase === 'gerando'"
            :disabled="ocupado(arquivo)"
            :aria-describedby="`adc-${arquivo}`"
            class="adc__baixar"
            :data-baixar="arquivo"
            @click="baixar(arquivo)"
          />
        </li>
      </ul>

      <p class="eg__dica" data-tetos>{{ t('financeiro.arquivos.tetos') }}</p>
    </div>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('financeiro.arquivos.fechar')"
        data-fechar
        @click="aberta = false"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.adc {
  gap: 1.1rem;
}

.adc__atalhos {
  flex-wrap: wrap;
}

.adc__meses {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
  gap: 1rem;
}

.adc__calendario {
  width: 100%;
}

.adc__escolhido {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  padding: 0.55rem 0.75rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
  color: var(--tinta);
  font-size: 0.875rem;
  font-weight: 600;
}

.adc__arquivos {
  display: grid;
  margin: 0;
  padding: 0;
  border-top: 1px solid var(--linha-suave);
  list-style: none;
}

.adc__arquivo {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: 0.85rem;
  padding: 0.9rem 0.25rem;
  border-bottom: 1px solid var(--linha-suave);
}

.adc__texto {
  display: grid;
  gap: 0.3rem;
  min-width: 0;
}

.adc__titulo {
  color: var(--tinta);
  font-size: 0.9375rem;
  font-weight: 650;
}

.adc__descricao {
  color: var(--tinta-2);
  font-size: 0.8125rem;
  line-height: 1.45;
}

.adc__conta {
  justify-self: start;
  min-width: 12rem;
  margin-top: 0.2rem;
}

.adc__baixar {
  align-self: center;
  white-space: nowrap;
}

.adc__estado {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  margin-top: 0.15rem;
  color: var(--tinta-2);
  font-size: 0.8125rem;
  line-height: 1.45;
}

.adc__estado i {
  margin-top: 0.15rem;
}

.adc__estado--baixado {
  color: var(--ok-tinta);
}

.adc__estado--erro,
.adc__estado--aviso {
  color: var(--risco-tinta);
}

.adc__estado--esperando {
  color: var(--atencao-tinta);
}

.adc__explicacao {
  display: block;
  color: var(--tinta-2);
}

.adc__girando {
  animation: adc-girar 1s linear infinite;
}

@keyframes adc-girar {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .adc__girando {
    animation: none;
  }
}
</style>
