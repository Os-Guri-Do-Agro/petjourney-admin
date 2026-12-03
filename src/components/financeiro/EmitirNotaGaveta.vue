<script setup lang="ts">
/**
 * Emitir a nota fiscal de serviço da conta fechada (PJ-45LH65, guia "nota fiscal de serviço",
 * seção 2).
 *
 * Abrir pede a prévia (`POST /fiscal/notas/previa`, não grava nada): para quem sai a nota (CPF
 * mascarado), os valores, o ISS, o texto da nota e os avisos em faixa amarela (não bloqueiam; só
 * a falta do token desliga "Emitir"). Dá para acrescentar uma linha ao texto e emitir no CNPJ de
 * uma empresa; mexer nisso pede "Atualizar a prévia" antes de emitir.
 *
 * "Emitir" manda a nota com `Idempotency-Key` (o clique duplo emite uma só) e acompanha: emitindo,
 * consulta a cada 10 s por até 1 minuto; o emissor fora do ar põe a nota na fila, que sai sozinha
 * (a tela não pede para tentar de novo). Conta sem cliente oferece o CNPJ de uma empresa; conta que
 * já tem nota leva até ela.
 */
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import ProgressSpinner from 'primevue/progressspinner'
import Skeleton from 'primevue/skeleton'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRouter } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { documentoNaTela } from '@/components/financeiro/fornecedores'
import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import {
  CONSULTA_DA_NOTA_MAX_MS,
  CONSULTA_DA_NOTA_MS,
  DISCRIMINACAO_ADICIONAL_MAX,
  emitirNota,
  obterNota,
  previaDaNota,
  type NotaFiscal,
  type NovaNota,
  type PreviaDaNota,
} from '@/service/parceiro/financeiro-fiscal-service'
import { isValidCnpj } from '@/utils/validation/cnpj'

const props = defineProps<{ conta: { id: string; numero: number } }>()
const emit = defineEmits<{ mudou: [] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const router = useRouter()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const CONFIGURACAO = '/clinica/notas-fiscais/configuracao'

const previa = ref<PreviaDaNota | null>(null)
const carregando = ref(false)
const emitindo = ref(false)
const nota = ref<NotaFiscal | null>(null)
const consultando = ref(false)
const esperouDemais = ref(false)

/* O erro, com o que a tela oferece a partir dele. */
const erro = ref('')
const levarAConfiguracao = ref(false)
const jaEmitidaId = ref<string | null>(null)

/* O que se acrescenta: uma linha no texto e, se o cliente pedir, a empresa dele. */
const adicional = ref('')
const naEmpresa = ref(false)
const cnpj = ref('')
const razaoSocial = ref('')
const email = ref('')
const tentouEmpresa = ref(false)
/** O corpo que a prévia na tela mostra; mudou, pede "Atualizar a prévia". */
const corpoDaPrevia = ref('')

const chaveador = criarChaveadorDeIdempotencia()

const digitosDoCnpj = computed(() => cnpj.value.toUpperCase().replace(/[^0-9A-Z]/g, ''))
const empresaInvalida = computed(() => ({
  cnpj: tentouEmpresa.value && !isValidCnpj(digitosDoCnpj.value),
  razaoSocial: tentouEmpresa.value && !razaoSocial.value.trim(),
  email:
    tentouEmpresa.value &&
    Boolean(email.value.trim()) &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()),
}))

function corpo(): NovaNota {
  return {
    comandaId: props.conta.id,
    ...(naEmpresa.value
      ? {
          tomadorEmpresa: {
            cnpj: digitosDoCnpj.value,
            razaoSocial: razaoSocial.value.trim(),
            ...(email.value.trim() ? { email: email.value.trim() } : {}),
          },
        }
      : {}),
    ...(adicional.value.trim() ? { discriminacaoAdicional: adicional.value.trim() } : {}),
  }
}

const desatualizada = computed(
  () => Boolean(previa.value) && JSON.stringify(corpo()) !== corpoDaPrevia.value,
)
const semToken = computed(() => Boolean(previa.value?.avisos.includes('SEM_CREDENCIAL')))
const podeEmitir = computed(
  () => Boolean(previa.value) && !desatualizada.value && !semToken.value && !emitindo.value,
)

function limparErro() {
  erro.value = ''
  levarAConfiguracao.value = false
  jaEmitidaId.value = null
}

/** As recusas da prévia e da emissão, como o guia pede. */
function lerErro(err: unknown) {
  const lido = lerErroDoFinanceiro(err, t('financeiro.nota.erro'))
  const reason = lido.reason || String(lido.detalhes.reason ?? '')
  switch (lido.codigo) {
    case 'FISCAL_NAO_CONFIGURADO':
      erro.value = t('financeiro.nota.recusa.FISCAL_NAO_CONFIGURADO')
      levarAConfiguracao.value = true
      return
    case 'FISCAL_SEM_CREDENCIAL':
      erro.value = t('financeiro.nota.recusa.FISCAL_SEM_CREDENCIAL')
      levarAConfiguracao.value = true
      return
    case 'NOTA_FISCAL_JA_EMITIDA':
      erro.value = t('financeiro.nota.recusa.NOTA_FISCAL_JA_EMITIDA')
      jaEmitidaId.value =
        typeof lido.detalhes.notaFiscalId === 'string' ? lido.detalhes.notaFiscalId : ''
      return
    case 'NOTA_FISCAL_NAO_EMITIVEL':
      erro.value = [
        'COMANDA_NAO_FECHADA',
        'SEM_SERVICO',
        'VALOR_ZERO',
        'DISCRIMINACAO_LONGA',
      ].includes(reason)
        ? t(`financeiro.nota.recusa.naoEmitivel.${reason}`, {
            maximo: Number(lido.detalhes.maximo) || 1000,
          })
        : lido.mensagem
      return
    case 'NOTA_FISCAL_SEM_TOMADOR':
      if (reason === 'SEM_CLIENTE') {
        erro.value = t('financeiro.nota.recusa.semTomador.SEM_CLIENTE')
        naEmpresa.value = true
      } else if (reason === 'SEM_NOME' || reason === 'NOME_LONGO') {
        erro.value = t('financeiro.nota.recusa.semTomador.NOME')
      } else {
        erro.value = t('financeiro.nota.recusa.semTomador.DOCUMENTO')
      }
      return
    case 'NOTA_FISCAL_TOMADOR_ANONIMIZADO':
      erro.value = t('financeiro.nota.recusa.NOTA_FISCAL_TOMADOR_ANONIMIZADO')
      return
    case 'FISCAL_CNPJ_ALFANUMERICO_NAO_SUPORTADO':
      erro.value = t(
        `financeiro.nota.recusa.cnpjComLetras.${reason === 'TOMADOR' ? 'TOMADOR' : 'PRESTADOR'}`,
      )
      return
    default:
      erro.value = lido.mensagem
  }
}

async function carregarPrevia() {
  if (naEmpresa.value) {
    tentouEmpresa.value = true
    const inv = empresaInvalida.value
    if (inv.cnpj || inv.razaoSocial || inv.email) return
  }
  carregando.value = true
  limparErro()
  const pedido = corpo()
  try {
    previa.value = await previaDaNota(pedido, parceiroQuery())
    corpoDaPrevia.value = JSON.stringify(pedido)
  } catch (err) {
    previa.value = null
    lerErro(err)
  } finally {
    carregando.value = false
  }
}

/* -------------------------------------------------------------------------------- emitir */

let consulta: ReturnType<typeof setTimeout> | null = null
let comecouEm = 0

function pararConsulta() {
  if (consulta) clearTimeout(consulta)
  consulta = null
  consultando.value = false
}

function acompanhar() {
  pararConsulta()
  const n = nota.value
  if (!n || n.status !== 'EMITINDO' || n.emContingencia) return
  if (Date.now() - comecouEm >= CONSULTA_DA_NOTA_MAX_MS) {
    esperouDemais.value = true
    return
  }
  consultando.value = true
  consulta = setTimeout(async () => {
    try {
      nota.value = await obterNota(n.id, parceiroQuery())
      if (nota.value.status !== 'EMITINDO') emit('mudou')
    } catch {
      /* A consulta seguinte tenta de novo; o servidor segue sozinho. */
    }
    acompanhar()
  }, CONSULTA_DA_NOTA_MS)
}

async function emitir() {
  if (!podeEmitir.value) return
  emitindo.value = true
  limparErro()
  const pedido = corpo()
  try {
    nota.value = await emitirNota(pedido, chaveador.para(pedido), parceiroQuery())
    chaveador.concluir()
    comecouEm = Date.now()
    esperouDemais.value = false
    emit('mudou')
    acompanhar()
  } catch (err) {
    lerErro(err)
  } finally {
    emitindo.value = false
  }
}

/** A nota que já existe abre no detalhe, em Notas fiscais. */
function verNota() {
  const id = jaEmitidaId.value
  aberta.value = false
  emit('mudou')
  if (id) void router?.push({ path: '/clinica/notas-fiscais', query: { nota: id } })
}

/* --------------------------------------------------------------------------- abrir e fechar */

watch(
  aberta,
  (agora) => {
    if (!agora) {
      pararConsulta()
      return
    }
    previa.value = null
    nota.value = null
    esperouDemais.value = false
    adicional.value = ''
    naEmpresa.value = false
    cnpj.value = ''
    razaoSocial.value = ''
    email.value = ''
    tentouEmpresa.value = false
    corpoDaPrevia.value = ''
    limparErro()
    void carregarPrevia()
  },
  { immediate: true },
)

onUnmounted(pararConsulta)

const AVISOS_EM_FAIXA = [
  'SEM_CREDENCIAL',
  'TEM_PRODUTO',
  'ITEM_DA_LISTA_DIFERENTE',
  'SEM_ENDERECO_DO_TOMADOR',
  'SEM_EMAIL_DO_TOMADOR',
  'HOMOLOGACAO',
]
const avisos = computed(() =>
  (previa.value?.avisos ?? []).filter((a) => AVISOS_EM_FAIXA.includes(a)),
)

const situacao = computed(() => {
  const n = nota.value
  if (!n) return null
  if (n.status === 'EMITINDO') {
    if (n.emContingencia)
      return { tom: 'atencao', icone: 'ph ph-cloud-slash', chave: 'contingencia' }
    return esperouDemais.value
      ? { tom: 'neutro', icone: 'ph ph-hourglass-medium', chave: 'demorando' }
      : { tom: 'neutro', icone: '', chave: 'emitindo' }
  }
  if (n.status === 'AUTORIZADA')
    return { tom: 'ok', icone: 'ph ph-check-circle', chave: 'autorizada' }
  if (n.status === 'REJEITADA') return { tom: 'risco', icone: 'ph ph-x-circle', chave: 'rejeitada' }
  return { tom: 'neutro', icone: 'ph ph-file-x', chave: 'outra' }
})
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.nota.titulo', { numero: conta.numero })"
    icone="ph ph-invoice"
    largura="34rem"
  >
    <!-- Depois de emitir: o que aconteceu com a nota -->
    <div
      v-if="nota && situacao"
      class="en__resultado"
      :class="`en__resultado--${situacao.tom}`"
      role="status"
      data-resultado
    >
      <ProgressSpinner
        v-if="situacao.chave === 'emitindo'"
        class="en__girando"
        stroke-width="5"
        aria-hidden="true"
      />
      <i v-else :class="situacao.icone" class="en__icone" aria-hidden="true" />
      <div class="en__resultado-texto">
        <strong data-situacao>{{
          t(`financeiro.nota.situacao.${situacao.chave}.titulo`, {
            numero: nota.numero ?? '',
          })
        }}</strong>
        <span v-if="situacao.chave === 'rejeitada' && nota.mensagemDoProvedor" data-mensagem>
          {{ nota.mensagemDoProvedor }}
        </span>
        <span v-else>{{ t(`financeiro.nota.situacao.${situacao.chave}.texto`) }}</span>
        <a
          v-if="situacao.chave === 'autorizada' && nota.urlConsulta"
          :href="nota.urlConsulta"
          target="_blank"
          rel="noopener noreferrer"
          class="en__link"
        >
          <i class="ph ph-arrow-square-out" aria-hidden="true" />
          {{ t('financeiro.nota.verNoPortal') }}
        </a>
      </div>
    </div>

    <form v-else id="emitir-nota" class="eg" novalidate @submit.prevent="emitir">
      <!-- A prévia -->
      <section v-if="carregando && !previa" class="eg__grupo" aria-busy="true">
        <Skeleton width="60%" height="1.1rem" />
        <Skeleton width="100%" height="5rem" />
        <Skeleton width="100%" height="6rem" />
      </section>

      <template v-if="previa">
        <ul v-if="avisos.length" class="en__avisos" data-avisos>
          <li v-for="aviso in avisos" :key="aviso" :data-aviso="aviso">
            <i
              :class="aviso === 'SEM_CREDENCIAL' ? 'ph ph-key' : 'ph ph-warning'"
              aria-hidden="true"
            />
            <span>{{ t(`financeiro.nota.avisos.${aviso}`) }}</span>
          </li>
        </ul>
        <Button
          v-if="semToken"
          :as="RouterLink"
          :to="CONFIGURACAO"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-gear-six"
          :label="t('financeiro.nota.irParaConfiguracao')"
          class="en__ir"
          data-ir-configuracao
        />

        <section class="eg__grupo" :class="{ en__velha: desatualizada || carregando }">
          <h3 class="eg__grupo-titulo">{{ t('financeiro.nota.paraQuem') }}</h3>
          <dl class="en__campos" data-tomador>
            <div>
              <dt>{{ t('financeiro.nota.nome') }}</dt>
              <dd>{{ previa.tomador.nome ?? '—' }}</dd>
            </div>
            <div>
              <dt>{{ previa.tomador.tipoDocumento ?? t('financeiro.nota.documento') }}</dt>
              <dd data-documento>{{ previa.tomador.documento ?? '—' }}</dd>
            </div>
            <div>
              <dt>{{ t('financeiro.nota.email') }}</dt>
              <dd>{{ previa.tomador.email ?? t('financeiro.nota.semEmail') }}</dd>
            </div>
          </dl>
        </section>

        <section class="eg__grupo" :class="{ en__velha: desatualizada || carregando }">
          <h3 class="eg__grupo-titulo">{{ t('financeiro.nota.valores') }}</h3>
          <dl class="en__valores" data-valores>
            <div>
              <dt>{{ t('financeiro.nota.servicos') }}</dt>
              <dd class="ui-num">{{ reais(previa.valorServicosCentavos) }}</dd>
            </div>
            <div v-if="previa.valorDescontoCentavos > 0">
              <dt>{{ t('financeiro.nota.desconto') }}</dt>
              <dd class="ui-num">- {{ reais(previa.valorDescontoCentavos) }}</dd>
            </div>
            <div class="en__base">
              <dt>{{ t('financeiro.nota.base') }}</dt>
              <dd class="ui-num">{{ reais(previa.baseCentavos) }}</dd>
            </div>
            <div>
              <dt>
                {{ t('financeiro.nota.iss', { pct: rotulos.percentual(previa.aliquotaIssBp) }) }}
                <span v-if="previa.issRetido" class="ui-selo ui-selo--contorno">{{
                  t('financeiro.nota.retido')
                }}</span>
              </dt>
              <dd class="ui-num">{{ reais(previa.valorIssCentavos) }}</dd>
            </div>
          </dl>
        </section>

        <section class="eg__grupo" :class="{ en__velha: desatualizada || carregando }">
          <h3 class="eg__grupo-titulo">
            {{ t('financeiro.nota.texto', { item: previa.itemListaServico }) }}
          </h3>
          <p class="en__discriminacao" data-discriminacao>{{ previa.discriminacao }}</p>
        </section>
      </template>

      <!-- O que se acrescenta -->
      <section v-if="previa || naEmpresa" class="eg__grupo">
        <div v-if="previa" class="eg__secao">
          <label class="eg__rotulo" for="en-adicional">
            {{ t('financeiro.nota.adicional') }}
            <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
          </label>
          <Textarea
            id="en-adicional"
            v-model="adicional"
            rows="2"
            auto-resize
            :maxlength="DISCRIMINACAO_ADICIONAL_MAX"
            :placeholder="t('financeiro.nota.adicionalExemplo')"
            :disabled="emitindo"
          />
        </div>

        <div class="eg__chave">
          <span class="en__chave-texto">
            <label class="eg__rotulo" for="en-empresa">{{ t('financeiro.nota.naEmpresa') }}</label>
            <span class="eg__dica">{{ t('financeiro.nota.naEmpresaDica') }}</span>
          </span>
          <ToggleSwitch
            v-model="naEmpresa"
            input-id="en-empresa"
            :disabled="emitindo"
            data-na-empresa
          />
        </div>

        <template v-if="naEmpresa">
          <div class="eg__linha">
            <div class="eg__secao">
              <label class="eg__rotulo" for="en-cnpj">{{ t('financeiro.nota.cnpj') }}</label>
              <InputText
                id="en-cnpj"
                v-model="cnpj"
                maxlength="18"
                autocomplete="off"
                placeholder="00.000.000/0000-00"
                :invalid="empresaInvalida.cnpj"
                :disabled="emitindo"
                @blur="cnpj = documentoNaTela(cnpj)"
              />
            </div>
            <div class="eg__secao">
              <label class="eg__rotulo" for="en-email">
                {{ t('financeiro.nota.email') }}
                <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
              </label>
              <InputText
                id="en-email"
                v-model="email"
                type="email"
                autocomplete="off"
                :invalid="empresaInvalida.email"
                :disabled="emitindo"
              />
            </div>
          </div>
          <div class="eg__secao">
            <label class="eg__rotulo" for="en-razao">{{ t('financeiro.nota.razaoSocial') }}</label>
            <InputText
              id="en-razao"
              v-model="razaoSocial"
              maxlength="150"
              :invalid="empresaInvalida.razaoSocial"
              :disabled="emitindo"
            />
          </div>
          <small
            v-if="empresaInvalida.cnpj || empresaInvalida.razaoSocial || empresaInvalida.email"
            class="eg__invalido"
          >
            {{ t('financeiro.nota.empresaInvalida') }}
          </small>
        </template>

        <div v-if="desatualizada || (naEmpresa && !previa)" class="en__atualizar">
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-arrows-clockwise"
            :label="t('financeiro.nota.atualizar')"
            :loading="carregando"
            data-atualizar-previa
            @click="carregarPrevia"
          />
          <span class="eg__dica">{{ t('financeiro.nota.atualizarDica') }}</span>
        </div>
      </section>

      <!-- A recusa -->
      <div v-if="erro" class="en__erro" role="alert" data-erro-nota>
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
        <Button
          v-if="levarAConfiguracao"
          :as="RouterLink"
          :to="CONFIGURACAO"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-gear-six"
          :label="t('financeiro.nota.irParaConfiguracao')"
          data-ir-configuracao
        />
        <Button
          v-if="jaEmitidaId !== null"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-invoice"
          :label="t('financeiro.nota.verNota')"
          data-ver-nota
          @click="verNota"
        />
      </div>
    </form>

    <template #pe>
      <template v-if="nota">
        <Button
          type="button"
          icon="ph ph-check"
          :label="t('financeiro.nota.pronto')"
          data-pronto
          @click="aberta = false"
        />
      </template>
      <template v-else>
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('cadastro.cancelar')"
          :disabled="emitindo"
          @click="aberta = false"
        />
        <Button
          type="submit"
          form="emitir-nota"
          icon="ph ph-paper-plane-tilt"
          :label="t('financeiro.nota.emitir')"
          :loading="emitindo"
          :disabled="!podeEmitir"
          data-emitir
        />
      </template>
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.en__avisos {
  display: grid;
  gap: 0.4rem;
  margin: 0;
  padding: 0.65rem 0.85rem;
  border-radius: 0.8rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.9rem;
  list-style: none;
}

.en__avisos li {
  display: flex;
  gap: 0.5rem;
}

.en__avisos i {
  margin-top: 2px;
}

.en__ir {
  justify-self: start;
}

.en__campos,
.en__valores {
  display: grid;
  gap: 0.45rem;
  margin: 0;
}

.en__campos > div,
.en__valores > div {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
}

.en__campos dt,
.en__valores dt {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--tinta-2);
}

.en__campos dd,
.en__valores dd {
  margin: 0;
  color: var(--tinta);
  text-align: end;
  overflow-wrap: anywhere;
}

.en__base {
  padding-top: 0.45rem;
  border-top: 1px solid var(--linha);
  font-weight: 700;
}

.en__discriminacao {
  margin: 0;
  padding: 0.7rem 0.85rem;
  border: 1px solid var(--linha);
  border-radius: 0.7rem;
  color: var(--tinta);
  font-size: 0.9rem;
  line-height: 1.5;
  white-space: pre-wrap;
}

.en__velha {
  opacity: 0.55;
}

.en__chave-texto {
  display: grid;
  gap: 0.2rem;
}

.en__atualizar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
}

.en__erro {
  display: grid;
  gap: 0.5rem;
  justify-items: start;
}

.en__resultado {
  display: flex;
  align-items: flex-start;
  gap: 0.9rem;
  padding: 1rem 1.1rem;
  border-radius: 0.9rem;
  background: var(--neutro-fundo, color-mix(in oklab, var(--linha) 45%, transparent));
  color: var(--tinta);
}

.en__resultado--ok {
  background: var(--ok-fundo);
}

.en__resultado--atencao {
  background: var(--atencao-fundo);
}

.en__resultado--risco {
  background: var(--risco-fundo);
}

.en__resultado-texto {
  display: grid;
  gap: 0.3rem;
  font-size: 0.925rem;
  line-height: 1.45;
}

.en__resultado-texto strong {
  font-size: 1rem;
}

.en__icone {
  font-size: 1.6rem;
}

.en__resultado--ok .en__icone {
  color: var(--ok-tinta);
}

.en__resultado--atencao .en__icone {
  color: var(--atencao-tinta);
}

.en__resultado--risco .en__icone {
  color: var(--risco-tinta);
}

.en__girando {
  width: 1.6rem;
  height: 1.6rem;
  margin: 0;
}

.en__link {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--tinta);
  font-weight: 600;
}
</style>
