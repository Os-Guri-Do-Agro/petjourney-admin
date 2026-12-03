<script setup lang="ts">
/**
 * Os dados fiscais da clínica (PJ-DHUX1V, guia "nota fiscal de serviço", seção 1), numa gaveta em
 * passos, um assunto por passo:
 *
 * 1. A clínica: CNPJ (o mesmo do cadastro; aceita o novo, com letras), razão social, nome fantasia,
 *    inscrição municipal, regime e o município (a busca do IBGE preenche o código).
 * 2. O serviço e o ISS: o item da lista (05.01, 05.02 ou 05.08), a alíquota, o ISS retido, os
 *    códigos opcionais e o texto que vai no fim de toda nota.
 * 3. Numeração e ambiente: a série e o próximo número da DPS e o ambiente (homologação ou produção).
 *
 * O `PUT /fiscal/configuracao` grava tudo de uma vez; o erro volta ao passo do campo dele.
 */
import AutoComplete from 'primevue/autocomplete'
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import { useToast } from 'primevue/usetoast'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { useListaAoClicar } from '@/components/cadastro/useListaAoClicar'
import { documentoNaTela } from '@/components/financeiro/fornecedores'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import {
  bpDePercentual,
  percentualDeBp,
  useRotulosDoFinanceiro,
} from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  listarMunicipios,
  semAcento,
  UFS,
  type Municipio,
} from '@/service/brasil/municipios-service'
import {
  ALIQUOTA_ISS_MAX_BP,
  AMBIENTES_FISCAIS,
  INSCRICAO_MAX,
  ITENS_DA_LISTA,
  RAZAO_SOCIAL_MAX,
  REGIMES,
  salvarConfiguracaoFiscal,
  SERIE_MAX,
  TEXTO_PADRAO_MAX,
  type AmbienteFiscal,
  type ConfiguracaoFiscal,
  type NovaConfiguracaoFiscal,
  type RegimeTributario,
} from '@/service/parceiro/financeiro-fiscal-service'
import { isValidCnpj } from '@/utils/validation/cnpj'

const props = withDefaults(
  defineProps<{ configuracao: ConfiguracaoFiscal | null; passoInicial?: number }>(),
  { passoInicial: 0 },
)
const emit = defineEmits<{ salva: [configuracao: ConfiguracaoFiscal] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

/* ---------------------------------------------------------------------------------- passos */

type IdDoPasso = 'clinica' | 'servico' | 'numeracao'
const PASSOS: IdDoPasso[] = ['clinica', 'servico', 'numeracao']
const passo = ref(0)
const ultimo = computed(() => passo.value === PASSOS.length - 1)

/* ---------------------------------------------------------------------------------- campos */

const CODIGO_IBGE = /^\d{7}$/
const INSCRICAO = /^[0-9A-Za-z./-]{1,20}$/
const SETE_DIGITOS = /^\d{7}$/

const cnpj = ref('')
const razaoSocial = ref('')
const nomeFantasia = ref('')
const inscricaoMunicipal = ref('')
const regime = ref<RegimeTributario | null>(null)
const uf = ref<string | null>(null)
const municipio = ref<Municipio | string | null>(null)
const codigoManual = ref('')

const itemDaLista = ref<string | null>(null)
const aliquota = ref<number | null>(null)
const issRetido = ref(false)
const codigoServicoMunicipal = ref('')
const cnae = ref('')
const textoPadrao = ref('')

const serie = ref('1')
const proximoNumero = ref<number | null>(1)
const ambiente = ref<AmbienteFiscal>('HOMOLOGACAO')

const tentou = ref<Record<IdDoPasso, boolean>>({ clinica: false, servico: false, numeracao: false })
const salvando = ref(false)
const erro = ref('')
const campoComErro = ref('')

/* Os municípios da UF (IBGE). Sem o serviço, o código se escreve à mão. */
const municipios = ref<Municipio[]>([])
const sugestoes = ref<Municipio[]>([])
const lendoMunicipios = ref(false)
const semIbge = ref(false)
const { campo: campoDoMunicipio, abrirLista } = useListaAoClicar()

async function lerMunicipios(sigla: string | null, codigo: string | null = null) {
  municipios.value = []
  semIbge.value = false
  if (!sigla) return
  lendoMunicipios.value = true
  try {
    const lista = await listarMunicipios(sigla)
    if (uf.value !== sigla) return
    municipios.value = lista
    if (codigo) municipio.value = lista.find((m) => m.codigo === codigo) ?? municipio.value
  } catch {
    if (uf.value === sigla) semIbge.value = true
  } finally {
    lendoMunicipios.value = false
  }
}

function buscarMunicipios(evento: { query: string }) {
  const termo = semAcento(evento.query.trim())
  sugestoes.value = termo
    ? municipios.value.filter((m) => semAcento(m.nome).includes(termo)).slice(0, 50)
    : municipios.value.slice(0, 50)
}

const municipioEscolhido = computed(() =>
  municipio.value && typeof municipio.value === 'object' ? municipio.value : null,
)
const codigoDoMunicipio = computed(() =>
  semIbge.value ? codigoManual.value.trim() : (municipioEscolhido.value?.codigo ?? ''),
)

function trocarUf(sigla: string | null) {
  municipio.value = null
  codigoManual.value = ''
  void lerMunicipios(sigla)
}

function preencher() {
  const c = props.configuracao
  cnpj.value = documentoNaTela(c?.cnpj)
  razaoSocial.value = c?.razaoSocial ?? ''
  nomeFantasia.value = c?.nomeFantasia ?? ''
  inscricaoMunicipal.value = c?.inscricaoMunicipal ?? ''
  regime.value = c?.regime ?? null
  uf.value = c?.uf ?? null
  codigoManual.value = c?.codigoMunicipioIbge ?? ''
  municipio.value = c?.codigoMunicipioIbge
    ? { codigo: c.codigoMunicipioIbge, nome: c.codigoMunicipioIbge, uf: c.uf ?? '' }
    : null
  itemDaLista.value = c?.itemListaServico ?? null
  aliquota.value = c?.aliquotaIssBp != null ? percentualDeBp(c.aliquotaIssBp) : null
  issRetido.value = c?.issRetido ?? false
  codigoServicoMunicipal.value = c?.codigoServicoMunicipal ?? ''
  cnae.value = c?.cnae ?? ''
  textoPadrao.value = c?.textoPadraoDiscriminacao ?? ''
  serie.value = c?.serieRps ?? '1'
  proximoNumero.value = c?.proximoNumeroRps ?? 1
  ambiente.value = (c?.ambiente as AmbienteFiscal | undefined) ?? 'HOMOLOGACAO'
  tentou.value = { clinica: false, servico: false, numeracao: false }
  erro.value = ''
  campoComErro.value = ''
  passo.value = Math.min(Math.max(props.passoInicial, 0), PASSOS.length - 1)
  void lerMunicipios(uf.value, c?.codigoMunicipioIbge ?? null)
}

/* ----------------------------------------------------------------------------- validação */

const digitosDoCnpj = computed(() => cnpj.value.toUpperCase().replace(/[^0-9A-Z]/g, ''))

const invalido = computed(() => {
  const ver = tentou.value
  return {
    cnpj: ver.clinica && !isValidCnpj(digitosDoCnpj.value),
    razaoSocial: ver.clinica && !razaoSocial.value.trim(),
    inscricaoMunicipal: ver.clinica && !INSCRICAO.test(inscricaoMunicipal.value.trim()),
    regime: ver.clinica && !regime.value,
    municipio: ver.clinica && (!uf.value || !CODIGO_IBGE.test(codigoDoMunicipio.value)),
    itemDaLista: ver.servico && !itemDaLista.value,
    aliquota:
      ver.servico &&
      (aliquota.value === null ||
        aliquota.value < 0 ||
        aliquota.value > percentualDeBp(ALIQUOTA_ISS_MAX_BP)),
    cnae: ver.servico && Boolean(cnae.value.trim()) && !SETE_DIGITOS.test(cnae.value.trim()),
    codigoServicoMunicipal:
      ver.servico &&
      Boolean(codigoServicoMunicipal.value.trim()) &&
      !INSCRICAO.test(codigoServicoMunicipal.value.trim()),
    serie: ver.numeracao && !serieValida(serie.value),
    proximoNumero: ver.numeracao && !(proximoNumero.value && proximoNumero.value >= 1),
  }
})

function serieValida(valor: string) {
  const n = Number(valor.trim())
  return /^\d{1,5}$/.test(valor.trim()) && n >= 1 && n <= SERIE_MAX
}

function passoPronto(id: IdDoPasso) {
  tentou.value = { ...tentou.value, [id]: true }
  const i = invalido.value
  if (id === 'clinica') {
    return !(i.cnpj || i.razaoSocial || i.inscricaoMunicipal || i.regime || i.municipio)
  }
  if (id === 'servico') {
    return !(i.itemDaLista || i.aliquota || i.cnae || i.codigoServicoMunicipal)
  }
  return !(i.serie || i.proximoNumero)
}

/* Mexer no campo tira o erro da API dele. */
watch([cnpj, serie, proximoNumero], () => {
  if (campoComErro.value) {
    campoComErro.value = ''
    erro.value = ''
  }
})

/* --------------------------------------------------------------------------------- salvar */

/** O ambiente mudou e há token: o do outro ambiente é outro (a Focus dá um para cada). */
const trocouAmbiente = computed(
  () => Boolean(props.configuracao?.credencial) && ambiente.value !== props.configuracao?.ambiente,
)

function corpo(): NovaConfiguracaoFiscal {
  const c = props.configuracao
  const numeroMudou = !c?.salva || proximoNumero.value !== c.proximoNumeroRps
  return {
    cnpj: digitosDoCnpj.value,
    razaoSocial: razaoSocial.value.trim(),
    nomeFantasia: nomeFantasia.value.trim() || null,
    inscricaoMunicipal: inscricaoMunicipal.value.trim(),
    ...(c?.inscricaoEstadual ? { inscricaoEstadual: c.inscricaoEstadual } : {}),
    regime: regime.value!,
    codigoMunicipioIbge: codigoDoMunicipio.value,
    uf: uf.value!,
    itemListaServico: itemDaLista.value!,
    codigoServicoMunicipal: codigoServicoMunicipal.value.trim() || null,
    cnae: cnae.value.trim() || null,
    aliquotaIssBp: bpDePercentual(aliquota.value) ?? 0,
    issRetido: issRetido.value,
    serieRps: serie.value.trim(),
    ...(numeroMudou && proximoNumero.value ? { proximoNumeroRps: proximoNumero.value } : {}),
    ambiente: ambiente.value,
    provedor: 'FOCUS_NFE',
    emitirAoFechar: c?.emitirAoFechar ?? false,
    textoPadraoDiscriminacao: textoPadrao.value.trim() || null,
  }
}

async function avancar() {
  const id = PASSOS[passo.value]!
  if (!passoPronto(id) || salvando.value) return
  if (!ultimo.value) {
    passo.value += 1
    return
  }
  await salvar()
}

async function salvar() {
  salvando.value = true
  erro.value = ''
  campoComErro.value = ''
  try {
    const salva = await salvarConfiguracaoFiscal(corpo(), parceiroQuery())
    toast.add({ severity: 'success', summary: t('financeiro.fiscal.dados.salvos'), life: 3000 })
    emit('salva', salva)
    aberta.value = false
  } catch (err) {
    lerErro(err)
  } finally {
    salvando.value = false
  }
}

/** O erro volta ao passo do campo dele. */
function lerErro(err: unknown) {
  const lido = lerErroDoFinanceiro(err, t('financeiro.fiscal.dados.erro'))
  const reason = lido.reason || String(lido.detalhes.reason ?? '')
  erro.value = lido.mensagem
  if (lido.codigo !== 'FISCAL_CONFIGURACAO_INVALIDA') return
  if (reason === 'CNPJ_INVALIDO' || reason === 'CNPJ_DIFERENTE_DO_CADASTRO') {
    campoComErro.value = 'cnpj'
    erro.value = t(`financeiro.fiscal.dados.motivo.${reason}`)
    passo.value = 0
  } else if (reason === 'SERIE_INVALIDA') {
    campoComErro.value = 'serie'
    erro.value = t('financeiro.fiscal.dados.motivo.SERIE_INVALIDA', { max: SERIE_MAX })
    passo.value = 2
  } else if (reason === 'NUMERO_PARA_TRAS') {
    campoComErro.value = 'proximoNumero'
    const atual = Number(lido.detalhes.atual)
    erro.value = Number.isFinite(atual)
      ? t('financeiro.fiscal.dados.motivo.NUMERO_PARA_TRAS', { atual })
      : lido.mensagem
    passo.value = 2
  }
}

function voltar() {
  passo.value = Math.max(0, passo.value - 1)
}

/** Os passos feitos voltam pelo número; os da frente, só pelo "Continuar". */
function irPara(indice: number) {
  if (indice < passo.value && !salvando.value) passo.value = indice
}

/* ------------------------------------------------------------------------------- opções */

const opcoesDeRegime = computed(() =>
  REGIMES.map((valor) => ({ valor, rotulo: t(`financeiro.fiscal.regime.${valor}`) })),
)
const opcoesDeUf = UFS.map((valor) => ({ valor, rotulo: valor }))
const opcoesDoItem = computed(() =>
  ITENS_DA_LISTA.map((valor) => ({
    valor,
    rotulo: `${valor} · ${t(`financeiro.fiscal.item.${valor.replace('.', '_')}`)}`,
  })),
)
const opcoesDeAmbiente = computed(() =>
  AMBIENTES_FISCAIS.map((valor) => ({ valor, rotulo: t(`financeiro.fiscal.ambiente.${valor}`) })),
)

/* Abrir preenche com o que está salvo; trocar de passo volta a gaveta para o alto. */
watch(
  aberta,
  (agora) => {
    if (agora) preencher()
  },
  { immediate: true },
)
watch(passo, async () => {
  await nextTick()
  document.querySelector('.dfg__passos')?.scrollIntoView?.({ block: 'start' })
})
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.fiscal.dados.titulo')"
    icone="ph ph-invoice"
    largura="36rem"
  >
    <ol class="dfg__passos" :aria-label="t('financeiro.fiscal.dados.passos.rotulo')">
      <li
        v-for="(id, indice) in PASSOS"
        :key="id"
        class="dfg__passo"
        :class="{ 'dfg__passo--feito': indice < passo, 'dfg__passo--agora': indice === passo }"
      >
        <button
          type="button"
          class="dfg__ir"
          :disabled="indice >= passo || salvando"
          :aria-current="indice === passo ? 'step' : undefined"
          @click="irPara(indice)"
        >
          <span class="dfg__numero" aria-hidden="true">
            <i v-if="indice < passo" class="ph ph-check" />
            <template v-else>{{ indice + 1 }}</template>
          </span>
          <span class="dfg__nome">{{ t(`financeiro.fiscal.dados.etapas.${id}`) }}</span>
        </button>
      </li>
    </ol>

    <form id="dados-fiscais" class="eg" novalidate @submit.prevent="avancar">
      <!-- 1. A clínica -->
      <template v-if="passo === 0">
        <section class="eg__grupo">
          <div class="eg__secao">
            <label class="eg__rotulo" for="df-cnpj">{{ t('financeiro.fiscal.dados.cnpj') }}</label>
            <InputText
              id="df-cnpj"
              v-model="cnpj"
              maxlength="18"
              :invalid="invalido.cnpj || campoComErro === 'cnpj'"
              :disabled="salvando"
              autocomplete="off"
              placeholder="00.000.000/0000-00"
              @blur="cnpj = documentoNaTela(cnpj)"
            />
            <small v-if="campoComErro === 'cnpj'" class="eg__invalido" role="alert" data-erro-cnpj>
              {{ erro }}
            </small>
            <small v-else-if="invalido.cnpj" class="eg__invalido">
              {{ t('financeiro.fiscal.dados.cnpjInvalido') }}
            </small>
            <p v-else class="eg__dica">{{ t('financeiro.fiscal.dados.cnpjDica') }}</p>
          </div>

          <div class="eg__secao">
            <label class="eg__rotulo" for="df-razao">{{
              t('financeiro.fiscal.dados.razaoSocial')
            }}</label>
            <InputText
              id="df-razao"
              v-model="razaoSocial"
              :maxlength="RAZAO_SOCIAL_MAX"
              :invalid="invalido.razaoSocial"
              :disabled="salvando"
            />
            <small v-if="invalido.razaoSocial" class="eg__invalido">
              {{ t('financeiro.fiscal.dados.obrigatorio') }}
            </small>
          </div>

          <div class="eg__secao">
            <label class="eg__rotulo" for="df-fantasia">
              {{ t('financeiro.fiscal.dados.nomeFantasia') }}
              <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
            </label>
            <InputText
              id="df-fantasia"
              v-model="nomeFantasia"
              :maxlength="RAZAO_SOCIAL_MAX"
              :disabled="salvando"
            />
          </div>

          <div class="eg__linha">
            <div class="eg__secao">
              <label class="eg__rotulo" for="df-im">{{
                t('financeiro.fiscal.dados.inscricaoMunicipal')
              }}</label>
              <InputText
                id="df-im"
                v-model="inscricaoMunicipal"
                :maxlength="INSCRICAO_MAX"
                :invalid="invalido.inscricaoMunicipal"
                :disabled="salvando"
                autocomplete="off"
              />
            </div>
            <div class="eg__secao">
              <label class="eg__rotulo" for="df-regime">{{
                t('financeiro.fiscal.dados.regime')
              }}</label>
              <Select
                v-model="regime"
                input-id="df-regime"
                :options="opcoesDeRegime"
                option-label="rotulo"
                option-value="valor"
                :placeholder="t('financeiro.fiscal.dados.escolha')"
                :invalid="invalido.regime"
                :disabled="salvando"
              />
            </div>
          </div>
          <small v-if="invalido.inscricaoMunicipal || invalido.regime" class="eg__invalido">
            {{ t('financeiro.fiscal.dados.inscricaoERegime') }}
          </small>
          <p v-else class="eg__dica">{{ t('financeiro.fiscal.dados.regimeDica') }}</p>
        </section>

        <section class="eg__grupo">
          <h3 class="eg__grupo-titulo">{{ t('financeiro.fiscal.dados.municipio') }}</h3>
          <div class="dfg__cidade">
            <div class="eg__secao">
              <label class="eg__rotulo" for="df-uf">{{ t('financeiro.fiscal.dados.uf') }}</label>
              <Select
                v-model="uf"
                input-id="df-uf"
                :options="opcoesDeUf"
                option-label="rotulo"
                option-value="valor"
                filter
                :placeholder="t('financeiro.fiscal.dados.uf')"
                :invalid="invalido.municipio && !uf"
                :disabled="salvando"
                data-uf
                @update:model-value="trocarUf"
              />
            </div>
            <div class="eg__secao">
              <label class="eg__rotulo" :for="semIbge ? 'df-codigo' : 'df-cidade'">{{
                semIbge
                  ? t('financeiro.fiscal.dados.codigoIbge')
                  : t('financeiro.fiscal.dados.cidade')
              }}</label>
              <InputText
                v-if="semIbge"
                id="df-codigo"
                v-model="codigoManual"
                maxlength="7"
                inputmode="numeric"
                :invalid="invalido.municipio"
                :disabled="salvando"
              />
              <AutoComplete
                v-else
                ref="campoDoMunicipio"
                v-model="municipio"
                input-id="df-cidade"
                :suggestions="sugestoes"
                option-label="nome"
                force-selection
                :placeholder="
                  uf
                    ? t('financeiro.fiscal.dados.cidadeEscolha')
                    : t('financeiro.fiscal.dados.ufAntes')
                "
                :loading="lendoMunicipios"
                :invalid="invalido.municipio"
                :disabled="salvando || !uf || lendoMunicipios"
                data-cidade
                @complete="buscarMunicipios"
                @click="abrirLista"
                @keydown.down="abrirLista"
              />
            </div>
          </div>
          <small v-if="semIbge" class="eg__dica">{{ t('financeiro.fiscal.dados.semIbge') }}</small>
          <small v-else-if="invalido.municipio" class="eg__invalido">
            {{ t('financeiro.fiscal.dados.municipioObrigatorio') }}
          </small>
          <p v-else-if="codigoDoMunicipio" class="eg__dica" data-codigo-ibge>
            {{ t('financeiro.fiscal.dados.codigoIbgeE', { codigo: codigoDoMunicipio }) }}
          </p>
        </section>
      </template>

      <!-- 2. O serviço e o ISS -->
      <template v-else-if="passo === 1">
        <section class="eg__grupo">
          <div class="eg__secao">
            <label class="eg__rotulo" for="df-item">{{ t('financeiro.fiscal.dados.item') }}</label>
            <Select
              v-model="itemDaLista"
              input-id="df-item"
              :options="opcoesDoItem"
              option-label="rotulo"
              option-value="valor"
              :placeholder="t('financeiro.fiscal.dados.escolha')"
              :invalid="invalido.itemDaLista"
              :disabled="salvando"
              data-item
            />
            <small v-if="invalido.itemDaLista" class="eg__invalido">
              {{ t('financeiro.fiscal.dados.obrigatorio') }}
            </small>
            <p v-else class="eg__dica">{{ t('financeiro.fiscal.dados.itemDica') }}</p>
          </div>

          <div class="eg__linha">
            <div class="eg__secao">
              <label class="eg__rotulo" for="df-aliquota">{{
                t('financeiro.fiscal.dados.aliquota')
              }}</label>
              <InputNumber
                v-model="aliquota"
                input-id="df-aliquota"
                :min="0"
                :max="percentualDeBp(ALIQUOTA_ISS_MAX_BP)"
                :min-fraction-digits="0"
                :max-fraction-digits="2"
                :locale="rotulos.intl()"
                suffix=" %"
                :invalid="invalido.aliquota"
                :disabled="salvando"
              />
            </div>
            <div class="eg__secao">
              <label class="eg__rotulo" for="df-cnae">
                {{ t('financeiro.fiscal.dados.cnae') }}
                <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
              </label>
              <InputText
                id="df-cnae"
                v-model="cnae"
                maxlength="7"
                inputmode="numeric"
                :invalid="invalido.cnae"
                :disabled="salvando"
                placeholder="7500100"
              />
            </div>
          </div>
          <small v-if="invalido.aliquota || invalido.cnae" class="eg__invalido">
            {{ t('financeiro.fiscal.dados.aliquotaECnae') }}
          </small>
          <p v-else class="eg__dica">{{ t('financeiro.fiscal.dados.aliquotaDica') }}</p>

          <div class="eg__chave">
            <span class="dfg__chave-texto">
              <label class="eg__rotulo" for="df-retido">{{
                t('financeiro.fiscal.dados.issRetido')
              }}</label>
              <span class="eg__dica">{{ t('financeiro.fiscal.dados.issRetidoDica') }}</span>
            </span>
            <ToggleSwitch v-model="issRetido" input-id="df-retido" :disabled="salvando" />
          </div>

          <div class="eg__secao">
            <label class="eg__rotulo" for="df-servico-municipal">
              {{ t('financeiro.fiscal.dados.codigoServicoMunicipal') }}
              <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
            </label>
            <InputText
              id="df-servico-municipal"
              v-model="codigoServicoMunicipal"
              :maxlength="INSCRICAO_MAX"
              :invalid="invalido.codigoServicoMunicipal"
              :disabled="salvando"
              autocomplete="off"
            />
            <p class="eg__dica">{{ t('financeiro.fiscal.dados.codigoServicoMunicipalDica') }}</p>
          </div>
        </section>

        <section class="eg__grupo">
          <div class="eg__secao">
            <label class="eg__rotulo" for="df-texto">
              {{ t('financeiro.fiscal.dados.textoPadrao') }}
              <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
            </label>
            <Textarea
              id="df-texto"
              v-model="textoPadrao"
              rows="3"
              auto-resize
              :maxlength="TEXTO_PADRAO_MAX"
              :disabled="salvando"
              :placeholder="t('financeiro.fiscal.dados.textoPadraoExemplo')"
            />
            <p class="eg__dica">{{ t('financeiro.fiscal.dados.textoPadraoDica') }}</p>
          </div>
        </section>
      </template>

      <!-- 3. Numeração e ambiente -->
      <template v-else>
        <section class="eg__grupo">
          <h3 class="eg__grupo-titulo">{{ t('financeiro.fiscal.dados.numeracao') }}</h3>
          <div class="eg__linha">
            <div class="eg__secao">
              <label class="eg__rotulo" for="df-serie">{{
                t('financeiro.fiscal.dados.serie')
              }}</label>
              <InputText
                id="df-serie"
                v-model="serie"
                maxlength="5"
                inputmode="numeric"
                :invalid="invalido.serie || campoComErro === 'serie'"
                :disabled="salvando"
              />
            </div>
            <div class="eg__secao">
              <label class="eg__rotulo" for="df-numero">{{
                t('financeiro.fiscal.dados.proximoNumero')
              }}</label>
              <InputNumber
                v-model="proximoNumero"
                input-id="df-numero"
                :min="1"
                :use-grouping="false"
                :invalid="invalido.proximoNumero || campoComErro === 'proximoNumero'"
                :disabled="salvando"
              />
            </div>
          </div>
          <small
            v-if="campoComErro === 'serie' || campoComErro === 'proximoNumero'"
            class="eg__invalido"
            role="alert"
            data-erro-numeracao
          >
            {{ erro }}
          </small>
          <small v-else-if="invalido.serie || invalido.proximoNumero" class="eg__invalido">
            {{ t('financeiro.fiscal.dados.serieENumero', { max: SERIE_MAX }) }}
          </small>
          <p v-else class="eg__dica">{{ t('financeiro.fiscal.dados.numeracaoDica') }}</p>
        </section>

        <section class="eg__grupo">
          <h3 class="eg__grupo-titulo">{{ t('financeiro.fiscal.dados.ambiente') }}</h3>
          <SelectButton
            v-model="ambiente"
            :options="opcoesDeAmbiente"
            option-label="rotulo"
            option-value="valor"
            :allow-empty="false"
            :aria-label="t('financeiro.fiscal.dados.ambiente')"
            :disabled="salvando"
            data-ambiente
          />
          <p class="eg__dica">{{ t(`financeiro.fiscal.ambienteDica.${ambiente}`) }}</p>
          <p v-if="trocouAmbiente" class="dfg__aviso" data-trocou-ambiente>
            <i class="ph ph-key" aria-hidden="true" />
            <span>{{ t('financeiro.fiscal.dados.trocouAmbiente') }}</span>
          </p>
        </section>

        <p v-if="erro && !campoComErro" class="eg__erro" role="alert" data-erro-dados>
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
      </template>
    </form>

    <template #pe>
      <Button
        v-if="passo === 0"
        type="button"
        severity="secondary"
        outlined
        :label="t('cadastro.cancelar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        v-else
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-arrow-left"
        :label="t('cadastro.novo.voltar')"
        :disabled="salvando"
        @click="voltar"
      />
      <Button
        type="submit"
        form="dados-fiscais"
        :icon="ultimo ? 'ph ph-check' : 'ph ph-arrow-right'"
        :icon-pos="ultimo ? 'left' : 'right'"
        :label="ultimo ? t('financeiro.fiscal.dados.salvar') : t('cadastro.novo.continuar')"
        :loading="salvando"
        data-avancar
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
/* Os passos no alto, como no lançamento da conta a pagar: número na bolinha, nome ao lado. */
.dfg__passos {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 0 0 1rem;
  padding: 0;
  list-style: none;
}

.dfg__passo {
  min-width: 0;
}

.dfg__passo:not(:last-child) .dfg__ir::after {
  flex: 1 0 10px;
  height: 2px;
  border-radius: 2px;
  background: var(--linha);
  content: '';
}

.dfg__passo--feito:not(:last-child) .dfg__ir::after {
  background: color-mix(in oklab, var(--p-primary-color) 55%, var(--linha));
}

.dfg__ir {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 8px;
  padding: 2px 6px 2px 2px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--tinta-3);
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  text-align: start;
  cursor: default;
}

.dfg__passo--feito .dfg__ir {
  color: var(--tinta-2);
  cursor: pointer;
}

.dfg__passo--feito .dfg__ir:hover {
  background: color-mix(in oklab, var(--linha) 60%, transparent);
}

.dfg__ir:focus-visible {
  outline: 2px solid var(--p-primary-color);
  outline-offset: 2px;
}

.dfg__passo--agora .dfg__ir {
  color: var(--tinta);
  font-weight: 700;
}

.dfg__numero {
  display: grid;
  flex: none;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 1.5px solid var(--linha);
  border-radius: 50%;
  font-family: var(--font-dados);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
}

.dfg__passo--agora .dfg__numero {
  border-color: var(--p-primary-color);
  background: var(--p-primary-color);
  color: var(--p-primary-contrast-color);
}

.dfg__passo--feito .dfg__numero {
  border-color: color-mix(in oklab, var(--p-primary-color) 55%, var(--linha));
  background: color-mix(in oklab, var(--p-primary-color) 18%, transparent);
  color: var(--tinta);
  font-size: 15px;
}

.dfg__nome {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dfg__cidade {
  display: grid;
  grid-template-columns: 7.5rem minmax(0, 1fr);
  gap: 12px;
}

.dfg__chave-texto {
  display: grid;
  gap: 0.2rem;
}

.dfg__aviso {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.6rem 0.8rem;
  border-radius: 0.75rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.9rem;
}
</style>
