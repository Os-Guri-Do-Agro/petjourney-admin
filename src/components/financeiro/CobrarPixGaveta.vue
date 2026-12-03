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
 *
 * Com o QR na tela (PJ-M7ZAML, seções 3 e 5): "Já caiu, confirmar" registra o pagamento PIX (o
 * segundo clique volta `repetido` com o mesmo pagamento) e oferece "Recibo" e "Mandar recibo";
 * "Cancelar cobrança" tira o QR do ar. Vencida, a confirmação é recusada
 * (`PIX_COBRANCA_NAO_PENDENTE`) e a tela orienta registrar o Pix como pagamento comum.
 * Na pendente e na confirmada, os comprovantes (PJ-KHXYOS) ficam embaixo.
 *
 * Com `cobrancaId` (PJ-CNIY09, seção 5: o painel "Pix aguardando confirmação" e a lista de
 * cobranças), a gaveta abre a cobrança que já existe (`GET /pix/cobrancas/:id`, com o QR se ainda
 * vale) na etapa da situação dela: pendente com o QR, confirmada com os recibos, cancelada ou
 * vencida com a orientação. Sem a conta na mão, "Gerar de novo" dá lugar a "Abrir a conta".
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
import ComprovantesDoPix from '@/components/financeiro/ComprovantesDoPix.vue'
import { useAbrirRecibo } from '@/components/financeiro/useAbrirRecibo'
import {
  centavosDeReais,
  lerErroDoFinanceiro,
  reaisDeCentavos,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  baixarReciboDoPagamento,
  listarChavesPixAtivas,
  type ChavePixDoCaixa,
  type ContaDoCliente,
  type ParcelaAReceber,
} from '@/service/parceiro/financeiro-service'
import {
  cancelarCobrancaPix,
  confirmarCobrancaPix,
  gerarCobrancaPix,
  obterCobrancaPix,
  statusNaHora,
  VALIDADE_DE_CASA_MIN,
  VALIDADE_NO_BALCAO_MIN,
  type CobrancaPix,
  type CobrancaPixConfirmada,
  type CobrancaPixGerada,
} from '@/service/parceiro/financeiro-pix-service'

const props = defineProps<{
  /** A conta que se cobra (o valor padrão é `aReceber`). */
  conta?: ContaDoCliente | null
  /** O que falta receber na conta, fora do crediário. */
  aReceber?: number
  /** Ou a parcela do crediário (o valor vem calculado pela API). */
  parcela?: ParcelaAReceber | null
  /** Ou uma cobrança que já existe (do painel ou da lista): abre na situação dela. */
  cobrancaId?: string | null
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{
  gerada: [cobranca: CobrancaPixGerada]
  /** O Pix caiu e virou pagamento: a conta (ou a lista) relê. */
  confirmada: [cobranca: CobrancaPixConfirmada]
  /** "Mandar recibo" do pagamento confirmado: quem abriu a gaveta abre a de mandar. */
  'mandar-recibo': [
    pagamento: { id: string; forma: 'PIX'; valorCentavos: number; comandaId: string | null },
  ]
  /** A cobrança pendente foi cancelada: a lista relê. */
  cancelada: []
  /** A gaveta terminou de fechar (para abrir outra em seguida). */
  fechou: []
  mudou: []
}>()

const { t } = useI18n()
const toast = useToast()
const { store, parceiroQuery } = useParceiroPortal()
const { reais, intl } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

type Onde = 'balcao' | 'casa'

const etapa = ref<
  'gerar' | 'carregando' | 'qr' | 'confirmada' | 'cancelada' | 'vencida' | 'falhou'
>('gerar')
const valor = ref<number | null>(null)
const onde = ref<Onde>('balcao')
const avisar = ref(true)
const chaves = ref<ChavePixDoCaixa[] | null>(null)
const gerando = ref(false)
const erro = ref('')
const codigoDoErro = ref('')
const saldoDoErro = ref<number | null>(null)
const cobranca = ref<CobrancaPixGerada | null>(null)
const confirmada = ref<CobrancaPixConfirmada | null>(null)
const confirmando = ref(false)
const cancelando = ref(false)
const erroDoQr = ref('')
const orientacaoDoQr = ref('')
/** A cobrança aberta pelo `cobrancaId` (o painel e a lista). */
const detalhe = ref<CobrancaPix | null>(null)
const erroDoDetalhe = ref('')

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
  confirmada.value = null
  detalhe.value = null
  erroDoDetalhe.value = ''
  erroDoQr.value = ''
  orientacaoDoQr.value = ''
  erro.value = ''
  codigoDoErro.value = ''
  saldoDoErro.value = null
  onde.value = 'balcao'
  avisar.value = true
  if (props.cobrancaId) {
    void carregarCobranca(props.cobrancaId)
    return
  }
  valor.value = props.parcela ? null : reaisDeCentavos(Math.max(props.aReceber ?? 0, 0))
  void carregarChaves()
}

/* ------------------------------------------------------------- a cobrança que já existe */

async function carregarCobranca(id: string) {
  etapa.value = 'carregando'
  try {
    const lida = await obterCobrancaPix(id, parceiroQuery())
    if (props.cobrancaId !== id || !aberta.value) return
    detalhe.value = lida
    mostrar(lida)
  } catch (err) {
    if (props.cobrancaId !== id) return
    erroDoDetalhe.value = lerErroDoFinanceiro(err, t('financeiro.listaPix.erroDoDetalhe')).mensagem
    etapa.value = 'falhou'
  }
}

/** A etapa é a da situação na hora: a pendente que venceu agora já abre como vencida. */
function mostrar(lida: CobrancaPix) {
  const status = statusNaHora(lida, Date.now())
  if (status === 'PENDENTE') {
    cobranca.value = { ...lida, avisoNoApp: false, substituidas: 0 }
    etapa.value = 'qr'
    ligarRelogio()
  } else if (status === 'CONFIRMADA') {
    confirmada.value = { ...lida, repetido: false }
    etapa.value = 'confirmada'
  } else {
    etapa.value = status === 'CANCELADA' ? 'cancelada' : 'vencida'
  }
}

/** A conta da cobrança, para "Abrir a conta" (no painel e na lista não há a conta na mão). */
const contaDaCobranca = computed(() =>
  props.cobrancaId && detalhe.value?.comandaId
    ? { id: detalhe.value.comandaId, numero: detalhe.value.comandaNumero ?? '' }
    : null,
)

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
  erroDoQr.value = ''
  orientacaoDoQr.value = ''
  etapa.value = 'gerar'
}

/* ------------------------------------------------------------------------ confirmar e cancelar */

/** O Pix caiu: um clique só (o botão trava); o segundo, se chegar, volta `repetido`. */
async function confirmar() {
  if (!cobranca.value || confirmando.value) return
  confirmando.value = true
  erroDoQr.value = ''
  orientacaoDoQr.value = ''

  try {
    const feita = await confirmarCobrancaPix(cobranca.value.id, {}, parceiroQuery())
    confirmada.value = feita
    pararRelogio()
    etapa.value = 'confirmada'
    emit('confirmada', feita)
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.confirmarPix.erro'))
    erroDoQr.value = lido.mensagem
    if (lido.codigo === 'PIX_COBRANCA_NAO_PENDENTE') {
      orientacaoDoQr.value =
        lido.detalhes.status === 'EXPIRADA'
          ? t('financeiro.confirmarPix.vencida')
          : t('financeiro.confirmarPix.naoPendente')
    }
    if (lido.codigo === 'FINANCEIRO_ALTERADO') emit('mudou')
  } finally {
    confirmando.value = false
  }
}

async function cancelarCobranca() {
  if (!cobranca.value || cancelando.value) return
  cancelando.value = true
  erroDoQr.value = ''

  try {
    await cancelarCobrancaPix(cobranca.value.id, parceiroQuery())
    pararRelogio()
    etapa.value = 'cancelada'
    emit('cancelada')
  } catch (err) {
    erroDoQr.value = lerErroDoFinanceiro(err, t('financeiro.confirmarPix.erroAoCancelar')).mensagem
  } finally {
    cancelando.value = false
  }
}

const { abrindo: abrindoRecibo, abrirRecibo } = useAbrirRecibo()

function recibo() {
  const id = confirmada.value?.recebimentoId
  if (id) void abrirRecibo(id, () => baixarReciboDoPagamento(id, parceiroQuery()))
}

function mandarRecibo() {
  const feita = confirmada.value
  if (!feita?.recebimentoId) return
  emit('mandar-recibo', {
    id: feita.recebimentoId,
    forma: 'PIX',
    valorCentavos: feita.valorCentavos,
    comandaId: feita.comandaId,
  })
  aberta.value = false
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

/* Outra cobrança com a gaveta aberta (o link trocado): abre a nova. */
watch(
  () => props.cobrancaId,
  (id, antes) => {
    if (aberta.value && id && id !== antes) preparar()
  },
)

/**
 * Sem a conta na mão (o painel e a lista), "Mandar recibo" precisa da conta da cobrança: o Pix de
 * uma parcela do crediário não traz a conta, e o recibo dele sai pelo "Recibo".
 */
const podeMandarRecibo = computed(() => !props.cobrancaId || Boolean(confirmada.value?.comandaId))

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

/** A parcela vem como "2/3" na cobrança. */
function tituloDaCobranca(lida: CobrancaPix | null) {
  if (lida?.comandaNumero) return t('financeiro.cobrarPix.titulo', { numero: lida.comandaNumero })
  const [n, total] = (lida?.parcela ?? '').split('/')
  if (n && total) return t('financeiro.cobrarPix.tituloParcela', { n, total })
  return t('financeiro.listaPix.detalhe')
}

const titulo = computed(() =>
  props.cobrancaId
    ? tituloDaCobranca(detalhe.value)
    : props.parcela
      ? t('financeiro.cobrarPix.tituloParcela', {
          n: props.parcela.numero,
          total: props.parcela.deTotal,
        })
      : t('financeiro.cobrarPix.titulo', { numero: props.conta?.numero ?? '' }),
)
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="titulo"
    icone="ph ph-pix-logo"
    largura="32rem"
    @fechou="emit('fechou')"
  >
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

    <!-- A cobrança que já existe, chegando -->
    <div v-else-if="etapa === 'carregando'" class="cpx" aria-busy="true" data-carregando-cobranca>
      <Skeleton width="15rem" height="15rem" border-radius="1rem" />
      <Skeleton width="8rem" height="1.6rem" />
      <Skeleton width="70%" height="1rem" />
    </div>

    <div v-else-if="etapa === 'falhou'" class="cpx__erro-qr" role="alert" data-erro-detalhe>
      <p class="eg__erro">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erroDoDetalhe }}</span>
      </p>
    </div>

    <!-- O QR -->
    <div v-else-if="etapa === 'qr' && cobranca" class="cpx" data-cobranca>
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

      <Button
        v-if="!cobrancaId"
        type="button"
        size="small"
        severity="secondary"
        outlined
        icon="ph ph-arrow-clockwise"
        :label="t('financeiro.cobrarPix.gerarDeNovo')"
        :disabled="confirmando || cancelando"
        data-gerar-de-novo
        @click="gerarDeNovo"
      />
      <Button
        v-if="contaDaCobranca"
        :as="RouterLink"
        :to="`/clinica/caixa/conta/${encodeURIComponent(contaDaCobranca.id)}`"
        size="small"
        severity="secondary"
        outlined
        icon="ph ph-receipt"
        :label="t('financeiro.listaPix.abrirConta', { numero: contaDaCobranca.numero })"
        data-abrir-conta
      />

      <p class="cpx__txid" data-txid>
        {{ t('financeiro.cobrarPix.txid', { txid: cobranca.txid }) }}
      </p>

      <div v-if="erroDoQr" class="cpx__erro-qr" role="alert" data-erro-qr>
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroDoQr }}</span>
        </p>
        <p v-if="orientacaoDoQr" class="eg__dica">{{ orientacaoDoQr }}</p>
      </div>

      <ComprovantesDoPix :cobranca-id="cobranca.id" />
    </div>

    <!-- Confirmado: o pagamento entrou; o recibo sai daqui. -->
    <div v-else-if="etapa === 'confirmada' && confirmada" class="cpx" data-confirmada>
      <span class="cpx__selo" aria-hidden="true"><i class="ph ph-check-circle" /></span>
      <h3 class="cpx__titulo">
        {{
          confirmada.repetido
            ? t('financeiro.confirmarPix.jaEstava')
            : t('financeiro.confirmarPix.confirmado')
        }}
      </h3>
      <strong class="ui-num cpx__valor-feito">{{ reais(confirmada.valorCentavos) }}</strong>
      <p v-if="cobrancaId && confirmada.confirmadaEm" class="eg__dica" data-confirmada-em>
        {{
          t('financeiro.listaPix.confirmadaEm', {
            quando: rotulos.diaEHora(confirmada.confirmadaEm),
          })
        }}
      </p>
      <p v-else class="eg__dica">{{ t('financeiro.confirmarPix.entrou') }}</p>
      <div class="cpx__recibos">
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-printer"
          :label="t('financeiro.recibo.botao')"
          :loading="abrindoRecibo === confirmada.recebimentoId"
          data-recibo-pix
          @click="recibo"
        />
        <Button
          v-if="podeMandarRecibo"
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-share-network"
          :label="t('financeiro.mandarRecibo.botao')"
          data-mandar-recibo-pix
          @click="mandarRecibo"
        />
      </div>
      <Button
        v-if="contaDaCobranca"
        :as="RouterLink"
        :to="`/clinica/caixa/conta/${encodeURIComponent(contaDaCobranca.id)}`"
        size="small"
        severity="secondary"
        outlined
        icon="ph ph-receipt"
        :label="t('financeiro.listaPix.abrirConta', { numero: contaDaCobranca.numero })"
        data-abrir-conta
      />

      <ComprovantesDoPix :cobranca-id="confirmada.id" />
    </div>

    <!-- Cancelada: o QR não vale mais. -->
    <div v-else-if="etapa === 'cancelada'" class="cpx" data-cancelada>
      <span class="cpx__selo cpx__selo--neutro" aria-hidden="true"
        ><i class="ph ph-prohibit"
      /></span>
      <h3 class="cpx__titulo">{{ t('financeiro.confirmarPix.cancelada') }}</h3>
      <strong v-if="detalhe" class="ui-num cpx__valor-feito">{{
        reais(detalhe.valorCentavos)
      }}</strong>
      <p v-if="detalhe?.canceladaEm" class="eg__dica" data-cancelada-em>
        {{
          t('financeiro.listaPix.canceladaEm', { quando: rotulos.diaEHora(detalhe.canceladaEm) })
        }}
      </p>
      <p v-else class="eg__dica">{{ t('financeiro.confirmarPix.canceladaDica') }}</p>
      <Button
        v-if="contaDaCobranca"
        :as="RouterLink"
        :to="`/clinica/caixa/conta/${encodeURIComponent(contaDaCobranca.id)}`"
        size="small"
        severity="secondary"
        outlined
        icon="ph ph-receipt"
        :label="t('financeiro.listaPix.abrirConta', { numero: contaDaCobranca.numero })"
        data-abrir-conta
      />
      <ComprovantesDoPix
        v-if="detalhe && detalhe.comprovantes > 0"
        :cobranca-id="detalhe.id"
        somente-leitura
      />
    </div>

    <!-- Vencida: o QR não vale mais; o dinheiro que caiu depois entra como pagamento comum. -->
    <div v-else-if="etapa === 'vencida' && detalhe" class="cpx" data-vencida>
      <span class="cpx__selo cpx__selo--neutro" aria-hidden="true"><i class="ph ph-timer" /></span>
      <h3 class="cpx__titulo">{{ t('financeiro.listaPix.vencida') }}</h3>
      <strong class="ui-num cpx__valor-feito">{{ reais(detalhe.valorCentavos) }}</strong>
      <p v-if="detalhe.expiraEm" class="eg__dica" data-vencida-em>
        {{ t('financeiro.listaPix.vencidaEm', { quando: rotulos.diaEHora(detalhe.expiraEm) }) }}
      </p>
      <p class="cpx__orientacao">{{ t('financeiro.confirmarPix.vencida') }}</p>
      <Button
        v-if="contaDaCobranca"
        :as="RouterLink"
        :to="`/clinica/caixa/conta/${encodeURIComponent(contaDaCobranca.id)}`"
        size="small"
        severity="secondary"
        outlined
        icon="ph ph-receipt"
        :label="t('financeiro.listaPix.abrirConta', { numero: contaDaCobranca.numero })"
        data-abrir-conta
      />
      <ComprovantesDoPix
        v-if="detalhe.comprovantes > 0"
        :cobranca-id="detalhe.id"
        somente-leitura
      />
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
      <template v-else-if="etapa === 'qr'">
        <Button
          type="button"
          severity="danger"
          outlined
          icon="ph ph-prohibit"
          :label="t('financeiro.confirmarPix.cancelar')"
          :loading="cancelando"
          :disabled="confirmando"
          data-cancelar-cobranca
          @click="cancelarCobranca"
        />
        <Button
          type="button"
          icon="ph ph-check"
          :label="t('financeiro.confirmarPix.confirmar')"
          :loading="confirmando"
          :disabled="confirmando || cancelando"
          data-confirmar-pix
          @click="confirmar"
        />
      </template>
      <template v-else>
        <Button
          v-if="etapa === 'cancelada' && !cobrancaId"
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-qr-code"
          :label="t('financeiro.confirmarPix.gerarOutra')"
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

.cpx__selo {
  display: grid;
  place-items: center;
  width: 3rem;
  height: 3rem;
  border-radius: 999px;
  background: var(--ok-fundo);
  color: var(--ok-tinta);
  font-size: 1.6rem;
}

.cpx__selo--neutro {
  background: var(--superficie-2);
  color: var(--tinta-2);
}

.cpx__titulo {
  margin: 0;
  font-size: 1.1rem;
}

.cpx__valor-feito {
  font-size: 1.5rem;
}

.cpx__recibos {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.5rem;
}

.cpx__erro-qr {
  display: grid;
  gap: 0.35rem;
  text-align: start;
  justify-self: stretch;
}

.cpx__orientacao {
  margin: 0;
  padding: 0.75rem 0.9rem;
  border-radius: 0.85rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.9rem;
  text-align: start;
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
