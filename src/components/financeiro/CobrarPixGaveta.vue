<script setup lang="ts">
/**
 * Cobrar por Pix (PJ-PHFQ98, guia "Pix sem provedor e recibo", seção 2:
 * `POST /financeiro/pix/cobrancas`).
 *
 * Duas etapas:
 * - **Gerar:** na conta, o valor vem com o que falta (pode ser menos: pagamento misto); na parcela
 *   do crediário, o valor não se escolhe (o que falta mais juros e multa de hoje). "Como o cliente
 *   vai pagar": no balcão agora (QR de 30 minutos, sem aviso no app) ou de casa (24 horas, com o
 *   aviso no app, que dá para desligar). A chave é a padrão; sem chave, a tela diz a quem pedir.
 * - **QR:** o QR (o SVG da API, desenhado como imagem), o valor ("Inclui R$ X de juros e multa"
 *   na parcela), o recebedor, a validade com contagem regressiva, "Copiar código" (o copia e cola)
 *   e o txid pequeno com "Confira no extrato". Gerar de novo cancela o QR anterior da mesma dívida.
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import ToggleSwitch from 'primevue/toggleswitch'
import { useToast } from 'primevue/usetoast'
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import {
  centavosDeReais,
  lerErroDoFinanceiro,
  reaisDeCentavos,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  listarChavesPixAtivas,
  type ChavePixDoCaixa,
  type ContaDoCliente,
  type ParcelaAReceber,
} from '@/service/parceiro/financeiro-service'
import {
  gerarCobrancaPix,
  VALIDADE_DE_CASA_MIN,
  VALIDADE_NO_BALCAO_MIN,
  type CobrancaPixGerada,
} from '@/service/parceiro/financeiro-pix-service'

const props = defineProps<{
  /** A conta que se cobra (o valor padrão é `aReceber`). */
  conta?: ContaDoCliente | null
  /** O que falta receber na conta, fora do crediário. */
  aReceber?: number
  /** Ou a parcela do crediário (o valor vem calculado pela API). */
  parcela?: ParcelaAReceber | null
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ gerada: [cobranca: CobrancaPixGerada] }>()

const { t } = useI18n()
const toast = useToast()
const { store, parceiroQuery } = useParceiroPortal()
const { reais, intl } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

type Onde = 'balcao' | 'casa'

const etapa = ref<'gerar' | 'qr'>('gerar')
const valor = ref<number | null>(null)
const onde = ref<Onde>('balcao')
const avisar = ref(true)
const chaves = ref<ChavePixDoCaixa[] | null>(null)
const gerando = ref(false)
const erro = ref('')
const codigoDoErro = ref('')
const saldoDoErro = ref<number | null>(null)
const cobranca = ref<CobrancaPixGerada | null>(null)

const opcoesDeOnde = computed(() => [
  { valor: 'balcao', rotulo: t('financeiro.cobrarPix.noBalcao'), icone: 'ph ph-storefront' },
  { valor: 'casa', rotulo: t('financeiro.cobrarPix.deCasa'), icone: 'ph ph-house' },
])

const ehParcela = computed(() => Boolean(props.parcela))
const padrao = computed(() => chaves.value?.find((c) => c.padrao) ?? chaves.value?.[0] ?? null)
const semChave = computed(() => chaves.value !== null && !chaves.value.length)

/** Na parcela, o valor é o que falta mais os encargos de hoje (a API confirma ao gerar). */
const valorDaParcela = computed(() =>
  props.parcela
    ? props.parcela.restanteCentavos +
      props.parcela.jurosSugeridosCentavos +
      props.parcela.multaSugeridaCentavos
    : 0,
)

async function carregarChaves() {
  chaves.value = null
  try {
    chaves.value = (await listarChavesPixAtivas(parceiroQuery())).itens
  } catch {
    chaves.value = []
  }
}

function preparar() {
  etapa.value = 'gerar'
  cobranca.value = null
  erro.value = ''
  codigoDoErro.value = ''
  saldoDoErro.value = null
  onde.value = 'balcao'
  avisar.value = true
  valor.value = props.parcela ? null : reaisDeCentavos(Math.max(props.aReceber ?? 0, 0))
  void carregarChaves()
}

async function gerar() {
  if (gerando.value) return
  erro.value = ''
  codigoDoErro.value = ''
  saldoDoErro.value = null

  const valorCentavos = centavosDeReais(valor.value)
  if (!ehParcela.value && (!valorCentavos || valorCentavos <= 0)) {
    erro.value = t('financeiro.receber.valorObrigatorio')
    return
  }

  gerando.value = true
  try {
    const gerada = await gerarCobrancaPix(
      {
        ...(props.parcela
          ? { parcelaAReceberId: props.parcela.id }
          : { comandaId: props.conta!.id, valorCentavos: valorCentavos! }),
        validadeMinutos: onde.value === 'balcao' ? VALIDADE_NO_BALCAO_MIN : VALIDADE_DE_CASA_MIN,
        avisarNoApp: onde.value === 'casa' && avisar.value,
      },
      parceiroQuery(),
    )
    cobranca.value = gerada
    etapa.value = 'qr'
    ligarRelogio()
    emit('gerada', gerada)
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.cobrarPix.erro'))
    erro.value = lido.mensagem
    codigoDoErro.value = lido.codigo
    if (
      lido.codigo === 'RECEBIMENTO_ACIMA_DO_SALDO' &&
      typeof lido.detalhes.saldoCentavos === 'number'
    ) {
      saldoDoErro.value = lido.detalhes.saldoCentavos
    }
  } finally {
    gerando.value = false
  }
}

function usarOSaldo() {
  if (saldoDoErro.value !== null) valor.value = reaisDeCentavos(saldoDoErro.value)
}

/** Gerar de novo: volta à etapa do valor; a API cancela o QR anterior da mesma dívida. */
function gerarDeNovo() {
  pararRelogio()
  etapa.value = 'gerar'
}

/* ------------------------------------------------------------------------------------- QR */

/** O SVG da API vira imagem (data URL): desenha o QR sem pôr HTML de fora na página. */
const imagemDoQr = computed(() =>
  cobranca.value?.qrSvg
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cobranca.value.qrSvg)}`
    : '',
)

const agora = ref(Date.now())
let relogio: ReturnType<typeof setInterval> | undefined

function ligarRelogio() {
  pararRelogio()
  agora.value = Date.now()
  relogio = setInterval(() => (agora.value = Date.now()), 1000)
}

function pararRelogio() {
  if (relogio) clearInterval(relogio)
  relogio = undefined
}

onUnmounted(pararRelogio)

/* Pode montar já aberta (a parcela escolhida na lista): o preparo roda na montagem. */
watch(
  aberta,
  (agora) => {
    if (agora) preparar()
    else pararRelogio()
  },
  { immediate: true },
)

const segundosRestantes = computed(() => {
  const expira = cobranca.value?.expiraEm
  if (!expira) return null
  return Math.max(Math.floor((new Date(expira).getTime() - agora.value) / 1000), 0)
})

const contagem = computed(() => {
  const s = segundosRestantes.value
  if (s === null) return ''
  const horas = Math.floor(s / 3600)
  const minutos = Math.floor((s % 3600) / 60)
  const segundos = s % 60
  const dois = (n: number) => String(n).padStart(2, '0')
  return horas > 0
    ? `${horas}:${dois(minutos)}:${dois(segundos)}`
    : `${dois(minutos)}:${dois(segundos)}`
})

const encargos = computed(
  () => (cobranca.value?.jurosCentavos ?? 0) + (cobranca.value?.multaCentavos ?? 0),
)

async function copiarCodigo() {
  if (!cobranca.value) return
  try {
    await navigator.clipboard.writeText(cobranca.value.copiaECola)
    toast.add({ severity: 'success', summary: t('financeiro.cobrarPix.copiado'), life: 2500 })
  } catch {
    toast.add({ severity: 'warn', summary: t('financeiro.mandarRecibo.naoCopiou'), life: 4000 })
  }
}

const titulo = computed(() =>
  props.parcela
    ? t('financeiro.cobrarPix.tituloParcela', {
        n: props.parcela.numero,
        total: props.parcela.deTotal,
      })
    : t('financeiro.cobrarPix.titulo', { numero: props.conta?.numero ?? '' }),
)
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-pix-logo" largura="32rem">
    <!-- Gerar -->
    <div v-if="etapa === 'gerar'" class="eg">
      <!-- Sem chave Pix: a tela diz a quem pedir. -->
      <div v-if="semChave" class="cpx__sem-chave" role="alert" data-sem-chave>
        <i class="ph ph-pix-logo" aria-hidden="true" />
        <span>
          {{
            store.isDono
              ? t('financeiro.cobrarPix.semChaveDono')
              : t('financeiro.cobrarPix.semChave')
          }}
          <RouterLink
            v-if="store.isDono"
            to="/clinica/financeiro/configuracao?aba=pix"
            class="cpx__link"
            >{{ t('financeiro.cobrarPix.cadastrarChave') }}</RouterLink
          >
        </span>
      </div>

      <template v-else>
        <!-- O valor: na conta escolhe; na parcela vem calculado. -->
        <div v-if="!parcela" class="eg__secao">
          <label class="eg__rotulo" for="cpx-valor">{{ t('financeiro.cobrarPix.valor') }}</label>
          <InputNumber
            v-model="valor"
            input-id="cpx-valor"
            mode="currency"
            currency="BRL"
            :locale="intl()"
            :min="0"
            :disabled="gerando"
          />
          <p class="eg__dica">{{ t('financeiro.cobrarPix.valorDica') }}</p>
        </div>
        <div v-else class="cpx__valor-parcela" data-valor-parcela>
          <span>{{ t('financeiro.cobrarPix.valorDaParcela') }}</span>
          <strong class="ui-num">{{ reais(valorDaParcela) }}</strong>
          <small
            v-if="parcela.jurosSugeridosCentavos + parcela.multaSugeridaCentavos > 0"
            class="cpx__encargos"
          >
            {{
              t('financeiro.cobrarPix.incluiEncargos', {
                valor: reais(parcela.jurosSugeridosCentavos + parcela.multaSugeridaCentavos),
              })
            }}
          </small>
        </div>

        <div class="eg__secao">
          <span id="cpx-onde" class="eg__rotulo">{{ t('financeiro.cobrarPix.onde') }}</span>
          <SelectButton
            v-model="onde"
            :options="opcoesDeOnde"
            option-label="rotulo"
            option-value="valor"
            :allow-empty="false"
            aria-labelledby="cpx-onde"
            :disabled="gerando"
          >
            <template #option="{ option }">
              <i :class="option.icone" aria-hidden="true" />
              <span>{{ option.rotulo }}</span>
            </template>
          </SelectButton>
          <p class="eg__dica">
            {{
              onde === 'balcao'
                ? t('financeiro.cobrarPix.noBalcaoDica')
                : t('financeiro.cobrarPix.deCasaDica')
            }}
          </p>
        </div>

        <div v-if="onde === 'casa'" class="eg__chave">
          <span class="cpx__chave-texto">
            <label class="eg__rotulo" for="cpx-avisar">{{
              t('financeiro.cobrarPix.avisar')
            }}</label>
            <span class="eg__dica">{{ t('financeiro.cobrarPix.avisarDica') }}</span>
          </span>
          <ToggleSwitch v-model="avisar" input-id="cpx-avisar" :disabled="gerando" />
        </div>

        <p v-if="padrao" class="cpx__recebedor">
          <i class="ph ph-pix-logo" aria-hidden="true" />
          <span>{{
            t('financeiro.cobrarPix.recebedor', {
              nome: padrao.nomeRecebedor,
              chave: padrao.chaveMascarada,
            })
          }}</span>
        </p>
        <Skeleton v-else-if="chaves === null" width="70%" height="1rem" />
      </template>

      <div v-if="erro" class="cpx__erro" role="alert">
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
        <Button
          v-if="codigoDoErro === 'RECEBIMENTO_ACIMA_DO_SALDO' && saldoDoErro !== null"
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('financeiro.cobrarPix.usarSaldo', { valor: reais(saldoDoErro) })"
          @click="usarOSaldo"
        />
      </div>
    </div>

    <!-- O QR -->
    <div v-else-if="cobranca" class="cpx" data-cobranca>
      <figure class="cpx__qr">
        <img v-if="imagemDoQr" :src="imagemDoQr" :alt="t('financeiro.cobrarPix.qrAlt')" data-qr />
      </figure>

      <div class="cpx__valor">
        <strong class="ui-num" data-valor>{{ reais(cobranca.valorCentavos) }}</strong>
        <small v-if="encargos > 0" class="cpx__encargos" data-encargos>
          {{ t('financeiro.cobrarPix.incluiEncargos', { valor: reais(encargos) }) }}
        </small>
      </div>

      <p class="cpx__recebedor" data-recebedor>
        <i class="ph ph-pix-logo" aria-hidden="true" />
        <span>{{
          t('financeiro.cobrarPix.recebedor', {
            nome: cobranca.chave.nomeRecebedor,
            chave: cobranca.chave.chaveMascarada,
          })
        }}</span>
      </p>

      <p
        class="cpx__validade"
        :class="{ 'cpx__validade--fim': segundosRestantes === 0 }"
        role="timer"
        data-validade
      >
        <i class="ph ph-timer" aria-hidden="true" />
        <span>{{
          segundosRestantes === 0
            ? t('financeiro.cobrarPix.expirou')
            : t('financeiro.cobrarPix.valePor', {
                tempo: contagem,
                ate: rotulos.diaEHora(cobranca.expiraEm),
              })
        }}</span>
      </p>

      <Button
        type="button"
        icon="ph ph-copy"
        :label="t('financeiro.cobrarPix.copiar')"
        class="cpx__copiar"
        data-copiar-codigo
        @click="copiarCodigo"
      />

      <p v-if="cobranca.avisoNoApp" class="cpx__aviso" data-aviso-app>
        <i class="ph ph-device-mobile" aria-hidden="true" />
        <span>{{ t('financeiro.cobrarPix.avisado') }}</span>
      </p>
      <p v-if="(cobranca.substituidas ?? 0) > 0" class="eg__dica" data-substituidas>
        {{ t('financeiro.cobrarPix.substituidas', cobranca.substituidas ?? 0) }}
      </p>

      <p class="cpx__txid" data-txid>
        {{ t('financeiro.cobrarPix.txid', { txid: cobranca.txid }) }}
      </p>
    </div>

    <template #pe>
      <template v-if="etapa === 'gerar'">
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('cadastro.cancelar')"
          :disabled="gerando"
          @click="aberta = false"
        />
        <Button
          v-if="!semChave"
          type="button"
          icon="ph ph-qr-code"
          :label="t('financeiro.cobrarPix.gerar')"
          :loading="gerando"
          :disabled="chaves === null"
          data-gerar-pix
          @click="gerar"
        />
      </template>
      <template v-else>
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-arrow-clockwise"
          :label="t('financeiro.cobrarPix.gerarDeNovo')"
          data-gerar-de-novo
          @click="gerarDeNovo"
        />
        <Button
          type="button"
          :label="t('financeiro.contaDaOrigem.fechar')"
          @click="aberta = false"
        />
      </template>
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.cpx {
  display: grid;
  justify-items: center;
  gap: 0.85rem;
  text-align: center;
}

.cpx__qr {
  display: grid;
  place-items: center;
  width: 15rem;
  height: 15rem;
  margin: 0;
  padding: 0.75rem;
  border-radius: 1rem;
  background: #fff;
}

.cpx__qr img {
  width: 100%;
  height: 100%;
}

.cpx__valor {
  display: grid;
  gap: 0.15rem;
}

.cpx__valor strong {
  font-size: 1.6rem;
}

.cpx__encargos {
  color: var(--atencao-tinta);
  font-weight: 600;
}

.cpx__valor-parcela {
  display: grid;
  gap: 0.2rem;
  padding: 0.85rem 1rem;
  border-radius: 0.85rem;
  background: var(--superficie-2);
}

.cpx__valor-parcela strong {
  font-size: 1.35rem;
}

.cpx__recebedor {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.9rem;
}

.cpx__validade {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.cpx__validade--fim {
  color: var(--risco-tinta);
}

.cpx__copiar {
  min-width: 14rem;
}

.cpx__aviso {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
  padding: 0.55rem 0.85rem;
  border-radius: 0.85rem;
  background: var(--ok-fundo);
  color: var(--ok-tinta);
  font-size: 0.9rem;
}

.cpx__txid {
  margin: 0;
  color: var(--tinta-3, var(--tinta-2));
  font-size: 0.75rem;
  word-break: break-all;
}

.cpx__sem-chave {
  display: flex;
  gap: 0.6rem;
  padding: 0.85rem 1rem;
  border-radius: 0.85rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
}

.cpx__link {
  margin-inline-start: 0.25rem;
  color: inherit;
  font-weight: 700;
  text-decoration: underline;
}

.cpx__chave-texto {
  display: grid;
  gap: 0.15rem;
}

.cpx__erro {
  display: grid;
  gap: 0.4rem;
  justify-items: start;
}
</style>
