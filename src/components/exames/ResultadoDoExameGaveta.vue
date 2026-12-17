<script setup lang="ts">
/**
 * O resultado de um exame do pedido (PJ-P5V8I0; guia `exames-estruturados.md`): os parâmetros do
 * catálogo com a faixa do paciente (espécie, porte e idade), o valor de cada um e, quando o laudo
 * traz, a faixa do laboratório, que vale no lugar da nossa. Parâmetro fora do catálogo (ou o exame
 * pedido pelo nome) entra como livre, com nome, tipo e unidade.
 *
 * - "Salvar rascunho" manda o resultado inteiro (o corpo substitui o anterior) com a `versao` lida.
 *   Outra pessoa gravou antes: 409 `EXAME_RESULTADO_ALTERADO`, e a gaveta relê e mostra a versão
 *   atual.
 * - O 400 `EXAME_RESULTADO_INVALIDO` aponta o campo (`valores[2].faixaMin`, `dataDaColeta`): a linha
 *   certa fica marcada, com a frase da API.
 * - Sem `prontuario.escrever`, com o pedido cancelado ou com o resultado já finalizado, a gaveta só
 *   mostra.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { horaNaClinica, useFusoDaClinica } from '@/composables/useFusoDaClinica'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { listarLaudos, type Laudo } from '@/service/parceiro/documentos-service'
import {
  campoDoValor,
  CASAS_MAX,
  dataDoDia,
  diaIso,
  gravarRascunho,
  INTERPRETACAO_MAX,
  lerErroDoExame,
  lerResultado,
  NOME_DO_PARAMETRO_MAX,
  OBSERVACAO_MAX,
  parametrosDoExame,
  TEXTO_DO_VALOR_MAX,
  TIPOS_DE_VALOR,
  UNIDADE_MAX,
  VALORES_DA_ESCALA,
  VALORES_POR_RESULTADO_MAX,
  type ExameDoPedido,
  type Parametros,
  type PedidoDeExame,
  type Resultado,
} from '@/service/parceiro/exames-service'

import {
  corpoDoRascunho,
  extrasDe,
  faixaDoLaboratorio,
  faixaQueVale,
  linhaLivre,
  montarLinhas,
  problemaDaLinha,
  temValor,
  type ExtrasDoRascunho,
  type Faixa,
  type LinhaDoValor,
} from './rascunho-do-resultado'
import { intlDe } from '@/utils/format/parede'

import ValoresDoResultado from './ValoresDoResultado.vue'

const props = defineProps<{
  pedido: PedidoDeExame | null
  exame: ExameDoPedido | null
  pacienteId: string
  atendimentoId: string
  podeEscrever: boolean
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{
  /** O rascunho gravou: a lista do atendimento relê o resumo. */
  salvo: [resultado: Resultado]
  /** O pedido mudou por fora (cancelado, finalizado em outra aba): a lista relê. */
  recarregar: []
}>()

const { t, locale } = useI18n()
const fusoDaClinica = useFusoDaClinica()
const rotulos = useRotulosDoCadastro()
const { parceiroQuery } = useParceiroPortal()

const carregando = ref(false)
const erroDaLeitura = ref('')
const parametros = ref<Parametros | null>(null)
const resultado = ref<Resultado | null>(null)
const linhas = ref<LinhaDoValor[]>([])
const extras = ref<ExtrasDoRascunho>(extrasDe(null))
const versao = ref(0)
const comFaixaDoLaboratorio = ref(false)
const laudos = ref<Laudo[]>([])

const salvando = ref(false)
const tentou = ref(false)
const erro = ref('')
const aviso = ref('')
const salvoAs = ref('')
/** A linha que a API apontou (pela chave) e a frase que vai nela. */
const erroDaLinha = ref<{ chave: string; parte: string | null; mensagem: string } | null>(null)
const erroDaData = ref<{ campo: 'dataDaColeta' | 'dataDoResultado'; mensagem: string } | null>(null)
/** O que foi mandado por último: `valores[i]` do 400 é a chave `chaves[i]`. */
let chavesDoEnvio: string[] = []

const editavel = computed(
  () =>
    props.podeEscrever &&
    props.pedido?.status !== 'CANCELADO' &&
    (!resultado.value || resultado.value.status === 'RASCUNHO'),
)

function limparAvisos() {
  erro.value = ''
  aviso.value = ''
  erroDaLinha.value = null
  erroDaData.value = null
  tentou.value = false
}

function aplicar(lido: Resultado | null) {
  resultado.value = lido
  linhas.value = montarLinhas(parametros.value?.parametros ?? [], lido)
  if (!linhas.value.length && editavel.value) linhas.value = [linhaLivre()]
  extras.value = extrasDe(lido)
  if (!lido && props.pedido?.coletadoEm) extras.value.dataDaColeta = props.pedido.coletadoEm
  versao.value = lido?.versao ?? 0
  comFaixaDoLaboratorio.value = linhas.value.some(
    (linha) => typeof linha.faixaMin === 'number' || typeof linha.faixaMax === 'number',
  )
}

async function carregarParametros() {
  const exameId = props.exame?.exameId
  parametros.value = exameId
    ? await parametrosDoExame(exameId, props.pacienteId, parceiroQuery())
    : null
}

async function carregar() {
  const exame = props.exame
  if (!exame) return
  carregando.value = true
  erroDaLeitura.value = ''
  limparAvisos()
  salvoAs.value = ''
  try {
    const [, lido] = await Promise.all([
      carregarParametros(),
      exame.resultado ? lerResultado(exame.resultado.id, parceiroQuery()) : Promise.resolve(null),
    ])
    aplicar(lido)
    if (editavel.value) {
      laudos.value =
        (await listarLaudos(props.atendimentoId, parceiroQuery()).catch(() => null))?.itens.filter(
          (laudo) => !laudo.removido,
        ) ?? []
    }
  } catch (err) {
    erroDaLeitura.value = lerErroDoExame(err, t('exames.resultado.erroAoLer')).mensagem
  } finally {
    carregando.value = false
  }
}

watch(aberta, (agora) => {
  if (agora) void carregar()
})

/* ---------------------------------------------------------------------------- a tela */

const paraQuem = computed(() => {
  const paciente = parametros.value?.paciente
  if (!paciente) return ''
  const partes = [t(`cadastro.especie.${paciente.especie}`)]
  if (paciente.porte) {
    partes.push(
      paciente.porteEstimado
        ? t('exames.resultado.porteEstimado', { porte: t(`cadastro.porte.${paciente.porte}`) })
        : t('exames.resultado.porte', { porte: t(`cadastro.porte.${paciente.porte}`) }),
    )
  }
  if (paciente.faixaEtaria) partes.push(t(`exames.faixaEtaria.${paciente.faixaEtaria}`))
  return t('exames.resultado.faixaPara', { quem: partes.join(' · ') })
})

const semReferencia = computed(
  () => linhas.value.filter((linha) => !linha.livre && !linha.faixaNossa).length,
)

function numero(valor: number, casas = 2) {
  return new Intl.NumberFormat(rotulos.intl(), {
    minimumFractionDigits: 0,
    maximumFractionDigits: Math.min(CASAS_MAX, Math.max(casas, 0)),
  }).format(valor)
}

function faixaEmTexto(faixa: Faixa, casas: number) {
  return t('exames.resultado.faixaDe', {
    min: numero(faixa.min, casas),
    max: numero(faixa.max, casas),
  })
}

const opcoesDaEscala = computed(() =>
  VALORES_DA_ESCALA.map((valor) => ({
    valor,
    rotulo: valor === 'negativo' ? t('exames.escala.negativo') : valor,
  })),
)

const opcoesDeTipo = computed(() =>
  TIPOS_DE_VALOR.map((valor) => ({ valor, rotulo: t(`exames.tipoValor.${valor}`) })),
)

const opcoesDeLaudo = computed(() =>
  laudos.value.map((laudo) => ({
    valor: laudo.id,
    rotulo: `${laudo.tipoExameNome} · ${rotulos.dia(laudo.dataDoResultado)}`,
  })),
)

const hoje = new Date()

function dataDe(campo: 'dataDaColeta' | 'dataDoResultado') {
  return dataDoDia(extras.value[campo])
}

function mudarData(campo: 'dataDaColeta' | 'dataDoResultado', valor: unknown) {
  extras.value[campo] = valor instanceof Date ? diaIso(valor) : null
  if (erroDaData.value?.campo === campo) erroDaData.value = null
}

function adicionarLivre() {
  if (linhas.value.length >= VALORES_POR_RESULTADO_MAX) return
  linhas.value = [...linhas.value, linhaLivre()]
}

function tirarLivre(chave: string) {
  linhas.value = linhas.value.filter((linha) => linha.chave !== chave)
}

function mudarTipo(linha: LinhaDoValor, tipo: LinhaDoValor['tipoValor']) {
  linha.tipoValor = tipo
  linha.valorNumero = null
  linha.valorTexto = ''
  linha.faixaMin = null
  linha.faixaMax = null
}

/** Desligar a faixa do laboratório apaga a digitada: a nossa volta a valer. */
watch(comFaixaDoLaboratorio, (agora) => {
  if (agora) return
  for (const linha of linhas.value) {
    linha.faixaMin = null
    linha.faixaMax = null
  }
})

function problemaNaTela(linha: LinhaDoValor) {
  if (!tentou.value) return null
  const problema = problemaDaLinha(linha)
  return problema ? t(`exames.resultado.problema.${problema}`) : null
}

function erroNaLinha(linha: LinhaDoValor) {
  return erroDaLinha.value?.chave === linha.chave ? erroDaLinha.value.mensagem : null
}

function invalido(linha: LinhaDoValor, parte: 'valor' | 'faixa' | 'nome') {
  const problema = tentou.value ? problemaDaLinha(linha) : null
  const daApi = erroDaLinha.value?.chave === linha.chave ? erroDaLinha.value.parte : undefined
  if (parte === 'faixa') {
    return (
      problema === 'FAIXA_INCOMPLETA' ||
      problema === 'FAIXA_INVERTIDA' ||
      daApi === 'faixaMin' ||
      daApi === 'faixaMax'
    )
  }
  if (parte === 'nome') return problema === 'LIVRE_SEM_NOME'
  return (
    problema === 'LIVRE_SEM_VALOR' ||
    daApi === 'valorNumero' ||
    daApi === 'valorTexto' ||
    daApi === null
  )
}

const preenchidos = computed(() => linhas.value.filter(temValor).length)

/* --------------------------------------------------------------------------- gravar */

async function reler() {
  const exame = props.exame
  if (!exame) return
  const id = resultado.value?.id ?? exame.resultado?.id
  if (id) {
    aplicar(await lerResultado(id, parceiroQuery()))
    return
  }
  /* Era o primeiro resultado e alguém gravou antes: o pedido diz qual é. */
  emit('recarregar')
}

async function salvar() {
  const exame = props.exame
  if (!exame || !editavel.value) return
  tentou.value = true
  erro.value = ''
  aviso.value = ''
  erroDaLinha.value = null
  erroDaData.value = null
  if (linhas.value.some((linha) => problemaDaLinha(linha))) {
    erro.value = t('exames.resultado.corrija')
    return
  }
  const { corpo, chaves } = corpoDoRascunho(linhas.value, extras.value, versao.value)
  if (corpo.valores.length > VALORES_POR_RESULTADO_MAX) {
    erro.value = t('exames.resultado.demais', { n: VALORES_POR_RESULTADO_MAX })
    return
  }
  chavesDoEnvio = chaves
  salvando.value = true
  try {
    const gravado = await gravarRascunho(exame.id, corpo, parceiroQuery())
    resultado.value = gravado
    versao.value = gravado.versao
    tentou.value = false
    salvoAs.value = horaNaClinica(new Date(), fusoDaClinica.value, intlDe(locale.value))
    emit('salvo', gravado)
  } catch (err) {
    const lido = lerErroDoExame(err, t('exames.resultado.erroAoSalvar'))
    switch (lido.codigo) {
      case 'EXAME_RESULTADO_ALTERADO':
      case 'EXAME_RESULTADO_IMUTAVEL':
        /* Outra pessoa gravou (ou finalizou): a tela mostra o que vale agora. */
        await reler().catch(() => undefined)
        aviso.value = lido.mensagem
        tentou.value = false
        emit('recarregar')
        break
      case 'EXAME_PARAMETRO_DE_OUTRO_EXAME':
        await carregarParametros().catch(() => undefined)
        aplicar(resultado.value)
        aviso.value = lido.mensagem
        break
      case 'EXAME_PEDIDO_CANCELADO':
        aviso.value = lido.mensagem
        emit('recarregar')
        break
      case 'EXAME_VALORES_DEMAIS':
        erro.value = t('exames.resultado.demais', { n: lido.limite ?? VALORES_POR_RESULTADO_MAX })
        break
      case 'EXAME_RESULTADO_INVALIDO': {
        const doValor = campoDoValor(lido.campo)
        const chave = doValor ? chavesDoEnvio[doValor.indice] : undefined
        if (doValor && chave) {
          erroDaLinha.value = { chave, parte: doValor.parte, mensagem: lido.mensagem }
        } else if (lido.campo === 'dataDaColeta' || lido.campo === 'dataDoResultado') {
          erroDaData.value = { campo: lido.campo, mensagem: lido.mensagem }
        } else {
          erro.value = lido.mensagem
        }
        break
      }
      default:
        erro.value = lido.mensagem
    }
  } finally {
    salvando.value = false
  }
}

const titulo = computed(() => props.exame?.nome ?? t('exames.resultado.titulo'))
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-flask" largura="48rem">
    <div v-if="carregando" class="rg__nota" role="status">{{ t('exames.carregando') }}</div>
    <div v-else-if="erroDaLeitura" class="rg__nota" role="alert">
      <p class="eg__erro">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erroDaLeitura }}</span>
      </p>
      <Button
        type="button"
        size="small"
        severity="secondary"
        outlined
        :label="t('exames.tentarDeNovo')"
        @click="carregar"
      />
    </div>

    <template v-else-if="exame">
      <!-- Só leitura: o finalizado (com a faixa usada e a seta), ou quem não escreve. -->
      <ValoresDoResultado
        v-if="!editavel && resultado"
        :resultado="resultado"
        :para-quem="paraQuem"
      />
      <p v-else-if="!editavel" class="eg__dica">{{ t('exames.resultado.semResultado') }}</p>

      <form v-else id="resultado-exame" class="eg rg" novalidate @submit.prevent="salvar">
        <p v-if="aviso" class="eg__aviso" role="status">
          <i class="ph ph-arrows-clockwise" aria-hidden="true" />
          <span>{{ aviso }}</span>
        </p>

        <section class="rg__quem">
          <p v-if="paraQuem" class="rg__para-quem">
            <i class="ph ph-paw-print" aria-hidden="true" />
            <span>{{ paraQuem }}</span>
          </p>
          <p v-if="semReferencia" class="eg__dica">
            {{ t('exames.resultado.semReferenciaDica', { n: semReferencia }, semReferencia) }}
          </p>
        </section>

        <div class="eg__linha rg__datas">
          <section class="eg__secao">
            <label class="eg__rotulo" for="rg-coleta">
              {{ t('exames.resultado.dataDaColeta') }}
              <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
            </label>
            <DatePicker
              :model-value="dataDe('dataDaColeta')"
              input-id="rg-coleta"
              show-icon
              icon-display="input"
              :max-date="hoje"
              :invalid="erroDaData?.campo === 'dataDaColeta'"
              :disabled="salvando"
              @update:model-value="mudarData('dataDaColeta', $event)"
            />
            <small v-if="erroDaData?.campo === 'dataDaColeta'" class="eg__invalido">{{
              erroDaData.mensagem
            }}</small>
          </section>
          <section class="eg__secao">
            <label class="eg__rotulo" for="rg-resultado">
              {{ t('exames.resultado.dataDoResultado') }}
              <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
            </label>
            <DatePicker
              :model-value="dataDe('dataDoResultado')"
              input-id="rg-resultado"
              show-icon
              icon-display="input"
              :max-date="hoje"
              :placeholder="t('exames.resultado.dataDoResultadoDica')"
              :invalid="erroDaData?.campo === 'dataDoResultado'"
              :disabled="salvando"
              @update:model-value="mudarData('dataDoResultado', $event)"
            />
            <small v-if="erroDaData?.campo === 'dataDoResultado'" class="eg__invalido">{{
              erroDaData.mensagem
            }}</small>
          </section>
        </div>

        <section class="eg__secao rg__valores" aria-labelledby="rg-valores">
          <div class="rg__cabeca">
            <span id="rg-valores" class="eg__rotulo">{{ t('exames.resultado.valores') }}</span>
            <label class="rg__chave" for="rg-laboratorio">
              <span>{{ t('exames.resultado.comFaixaDoLaboratorio') }}</span>
              <ToggleSwitch
                v-model="comFaixaDoLaboratorio"
                input-id="rg-laboratorio"
                :disabled="salvando"
              />
            </label>
          </div>
          <p v-if="comFaixaDoLaboratorio" class="eg__dica">
            {{ t('exames.resultado.faixaDoLaboratorioDica') }}
          </p>

          <div class="rg__tabela" role="table" :aria-label="t('exames.resultado.valores')">
            <div class="rg__linha rg__linha--titulos" role="row">
              <span role="columnheader">{{ t('exames.resultado.parametro') }}</span>
              <span role="columnheader">{{ t('exames.resultado.valor') }}</span>
              <span role="columnheader">{{
                comFaixaDoLaboratorio
                  ? t('exames.resultado.faixaDoLaboratorio')
                  : t('exames.resultado.faixa')
              }}</span>
            </div>

            <div
              v-for="linha in linhas"
              :key="linha.chave"
              class="rg__linha"
              :class="{ 'rg__linha--erro': erroNaLinha(linha) || problemaNaTela(linha) }"
              role="row"
              :data-parametro="linha.codigo ?? linha.chave"
            >
              <!-- O parâmetro: do catálogo (nome e unidade) ou livre (nome, tipo e unidade). -->
              <span v-if="!linha.livre" class="rg__nome" role="cell">
                <strong>{{ linha.nome }}</strong>
                <small v-if="linha.unidade">{{ linha.unidade }}</small>
              </span>
              <span v-else class="rg__livre" role="cell">
                <InputText
                  v-model="linha.nome"
                  :maxlength="NOME_DO_PARAMETRO_MAX"
                  :placeholder="t('exames.resultado.nomeDoParametro')"
                  :aria-label="t('exames.resultado.nomeDoParametro')"
                  :invalid="invalido(linha, 'nome')"
                  :disabled="salvando"
                />
                <span class="rg__livre-linha">
                  <Select
                    :model-value="linha.tipoValor"
                    :options="opcoesDeTipo"
                    option-label="rotulo"
                    option-value="valor"
                    :aria-label="t('exames.resultado.tipoDoValor')"
                    :disabled="salvando"
                    @update:model-value="mudarTipo(linha, $event)"
                  />
                  <InputText
                    v-model="linha.unidade"
                    :maxlength="UNIDADE_MAX"
                    :placeholder="t('exames.resultado.unidade')"
                    :aria-label="t('exames.resultado.unidade')"
                    :disabled="salvando || linha.tipoValor !== 'NUMERICO'"
                  />
                </span>
              </span>

              <!-- O valor, no tipo do parâmetro. -->
              <span class="rg__valor" role="cell">
                <InputNumber
                  v-if="linha.tipoValor === 'NUMERICO'"
                  v-model="linha.valorNumero"
                  :min-fraction-digits="0"
                  :max-fraction-digits="CASAS_MAX"
                  :locale="rotulos.intl()"
                  :use-grouping="false"
                  :aria-label="t('exames.resultado.valorDe', { nome: linha.nome || '' })"
                  :invalid="invalido(linha, 'valor')"
                  :disabled="salvando"
                />
                <Select
                  v-else-if="linha.tipoValor === 'ESCALA'"
                  v-model="linha.valorTexto"
                  :options="opcoesDaEscala"
                  option-label="rotulo"
                  option-value="valor"
                  show-clear
                  :placeholder="t('exames.resultado.escolher')"
                  :aria-label="t('exames.resultado.valorDe', { nome: linha.nome || '' })"
                  :invalid="invalido(linha, 'valor')"
                  :disabled="salvando"
                />
                <InputText
                  v-else
                  v-model="linha.valorTexto"
                  :maxlength="TEXTO_DO_VALOR_MAX"
                  :aria-label="t('exames.resultado.valorDe', { nome: linha.nome || '' })"
                  :invalid="invalido(linha, 'valor')"
                  :disabled="salvando"
                />
              </span>

              <!-- A faixa: a nossa (ou "sem referência") e, com a chave ligada, a do laboratório. -->
              <span class="rg__faixa" role="cell">
                <template v-if="comFaixaDoLaboratorio && linha.tipoValor === 'NUMERICO'">
                  <span class="rg__faixa-campos">
                    <InputNumber
                      v-model="linha.faixaMin"
                      :min-fraction-digits="0"
                      :max-fraction-digits="CASAS_MAX"
                      :locale="rotulos.intl()"
                      :use-grouping="false"
                      :placeholder="t('exames.resultado.min')"
                      :aria-label="t('exames.resultado.minDe', { nome: linha.nome || '' })"
                      :invalid="invalido(linha, 'faixa')"
                      :disabled="salvando"
                    />
                    <span aria-hidden="true">–</span>
                    <InputNumber
                      v-model="linha.faixaMax"
                      :min-fraction-digits="0"
                      :max-fraction-digits="CASAS_MAX"
                      :locale="rotulos.intl()"
                      :use-grouping="false"
                      :placeholder="t('exames.resultado.max')"
                      :aria-label="t('exames.resultado.maxDe', { nome: linha.nome || '' })"
                      :invalid="invalido(linha, 'faixa')"
                      :disabled="salvando"
                    />
                  </span>
                  <small
                    v-if="!linha.livre"
                    class="rg__nossa"
                    :class="{ 'rg__nossa--trocada': faixaDoLaboratorio(linha) }"
                  >
                    {{
                      linha.faixaNossa
                        ? t('exames.resultado.nossa', {
                            faixa: faixaEmTexto(linha.faixaNossa, linha.casas),
                          })
                        : t('exames.resultado.semReferencia')
                    }}
                  </small>
                </template>
                <template v-else-if="linha.tipoValor === 'NUMERICO' && faixaQueVale(linha)">
                  <span class="rg__vale">{{
                    faixaEmTexto(faixaQueVale(linha)!.faixa, linha.casas)
                  }}</span>
                </template>
                <span v-else-if="!linha.livre" class="rg__sem">{{
                  t('exames.resultado.semReferencia')
                }}</span>
                <Button
                  v-if="linha.livre"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-trash"
                  class="rg__tirar"
                  :aria-label="t('exames.resultado.tirar', { nome: linha.nome || '' })"
                  :disabled="salvando"
                  @click="tirarLivre(linha.chave)"
                />
              </span>

              <small
                v-if="erroNaLinha(linha) || problemaNaTela(linha)"
                class="eg__invalido rg__erro-da-linha"
                role="alert"
                >{{ erroNaLinha(linha) ?? problemaNaTela(linha) }}</small
              >
            </div>
          </div>

          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-plus"
            class="rg__mais"
            :label="t('exames.resultado.adicionarParametro')"
            :disabled="salvando || linhas.length >= VALORES_POR_RESULTADO_MAX"
            @click="adicionarLivre"
          />
        </section>

        <section v-if="opcoesDeLaudo.length" class="eg__secao">
          <label class="eg__rotulo" for="rg-laudo">
            {{ t('exames.resultado.laudo') }}
            <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </label>
          <Select
            v-model="extras.laudoId"
            input-id="rg-laudo"
            :options="opcoesDeLaudo"
            option-label="rotulo"
            option-value="valor"
            show-clear
            :placeholder="t('exames.resultado.laudoDica')"
            :disabled="salvando"
          />
        </section>

        <section class="eg__secao">
          <label class="eg__rotulo" for="rg-interpretacao">
            {{ t('exames.resultado.interpretacao') }}
            <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </label>
          <Textarea
            id="rg-interpretacao"
            v-model="extras.interpretacao"
            rows="2"
            auto-resize
            :maxlength="INTERPRETACAO_MAX"
            :disabled="salvando"
          />
          <small class="eg__dica">{{ t('exames.resultado.interpretacaoDica') }}</small>
        </section>

        <section class="eg__secao">
          <label class="eg__rotulo" for="rg-observacao">
            {{ t('exames.resultado.observacao') }}
            <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </label>
          <Textarea
            id="rg-observacao"
            v-model="extras.observacao"
            rows="2"
            auto-resize
            :maxlength="OBSERVACAO_MAX"
            :disabled="salvando"
          />
          <small class="eg__dica">{{ t('exames.resultado.observacaoDica') }}</small>
        </section>

        <p v-if="erro" class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
      </form>
    </template>

    <template #pe>
      <span v-if="editavel && !carregando" class="rg__estado" aria-live="polite">
        <template v-if="salvoAs">
          <i class="ph ph-cloud-check" aria-hidden="true" />
          {{ t('exames.resultado.salvoAs', { hora: salvoAs }) }}
        </template>
        <template v-else>
          {{ t('exames.resultado.preenchidos', { n: preenchidos }, preenchidos) }}
        </template>
      </span>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('exames.fechar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        v-if="editavel && !carregando && !erroDaLeitura"
        type="submit"
        form="resultado-exame"
        icon="ph ph-floppy-disk"
        :label="t('exames.resultado.salvar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.rg__nota {
  display: grid;
  justify-items: start;
  gap: 12px;
  color: var(--tinta-2);
  font-size: 14px;
}

.rg__quem {
  display: grid;
  gap: 6px;
}

.rg__para-quem {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.rg__para-quem i {
  color: var(--tinta-2);
  font-size: 17px;
}

.rg__datas :deep(.p-datepicker) {
  width: 100%;
}

.rg__cabeca {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}

.rg__chave {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--tinta);
  font-size: 13.5px;
  cursor: pointer;
}

.rg__tabela {
  display: grid;
}

.rg__linha {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(7rem, 0.75fr) minmax(11rem, 1fr);
  align-items: center;
  gap: 6px 12px;
  padding: 10px 0;
}

.rg__linha + .rg__linha {
  border-top: 1px solid var(--linha-suave);
}

.rg__linha--titulos {
  padding-top: 0;
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
}

.rg__nome {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.rg__nome strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.rg__nome small,
.rg__nossa,
.rg__sem {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.rg__livre {
  display: grid;
  gap: 6px;
  min-width: 0;
}

.rg__livre-linha {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 0.8fr);
  gap: 6px;
}

.rg__livre .p-inputtext,
.rg__livre .p-select {
  width: 100%;
  min-width: 0;
}

.rg__valor :deep(.p-inputnumber),
.rg__valor :deep(.p-inputnumber-input),
.rg__valor .p-select,
.rg__valor .p-inputtext {
  width: 100%;
  min-width: 0;
}

.rg__faixa {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  min-width: 0;
}

.rg__faixa-campos {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 6px;
  width: 100%;
  color: var(--tinta-2);
}

.rg__faixa-campos :deep(.p-inputnumber),
.rg__faixa-campos :deep(.p-inputnumber-input) {
  width: 100%;
  min-width: 0;
}

.rg__nossa--trocada {
  text-decoration: line-through;
}

.rg__vale {
  color: var(--tinta);
  font-size: 13.5px;
  font-variant-numeric: tabular-nums;
}

.rg__tirar {
  margin-inline-start: auto;
}

.rg__erro-da-linha {
  grid-column: 1 / -1;
}

.rg__mais {
  justify-self: start;
}

.rg__estado {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-inline-end: auto;
  color: var(--tinta-2);
  font-size: 13px;
}
</style>
