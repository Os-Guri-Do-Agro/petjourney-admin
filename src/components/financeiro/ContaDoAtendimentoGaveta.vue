<script setup lang="ts">
/**
 * A conta do atendimento, aberta pelo botão "Conta" da tela do atendimento (PJ-BGISGY, guia
 * "financeiro integrado ao atendimento, à vacina e ao hotel", seções "A conta do atendimento e da
 * reserva" e "Pendências").
 *
 * A conta nasce sozinha (consulta, vacina aplicada, procedimento lançado). Abrir a gaveta só lê
 * (`GET`: não cria conta nem liga o financeiro); "Ir para o caixa" acerta na hora (`POST`) e abre a
 * conta no caixa. Mostra os itens, o total e o saldo, o aviso de itens sem preço, as pendências com
 * a ação de cada uma, "Atualizando a conta…" enquanto o acerto está na fila (relê sozinha algumas
 * vezes, só com o GET) e a falha do acerto com "Tentar de novo". O POST é um por clique.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  acertarContaDoAtendimento,
  obterContaDoAtendimento,
  type CodigoDaPendencia,
  type ContaDaOrigem,
  type ContaResumo,
  type PendenciaDaCobranca,
} from '@/service/parceiro/financeiro-integracoes-service'
import { obterConta, type ContaDoCliente } from '@/service/parceiro/financeiro-service'

const props = defineProps<{ atendimentoId: string }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const router = useRouter()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()

const situacao = ref<ContaDaOrigem | null>(null)
const detalhe = ref<ContaDoCliente | null>(null)
const carregandoDetalhe = ref(false)
const carregando = ref(false)
const erro = ref('')
/**
 * O que o POST está fazendo: levar ao caixa, tentar de novo, abrir a primeira conta, refazer pela
 * pendência ou abrir nova depois de conferir (a conta cancelada sem a pendência ainda gravada).
 */
type Acerto = 'caixa' | 'tentar' | 'abrir' | 'refazer' | 'novaConta'
const acertando = ref<Acerto | null>(null)
const erroDoAcerto = ref('')

/** O que cada pendência pede: refazer a conta (POST ?refazer=true) ou abrir a conta no caixa. */
const REFAZ: readonly CodigoDaPendencia[] = ['CONTA_CANCELADA', 'ANTES_DO_FINANCEIRO']
const LEVA_A_CONTA: readonly CodigoDaPendencia[] = [
  'CONTA_FECHADA_COM_MUDANCA',
  'SINAL_A_DECIDIR',
  'PAGO_ACIMA_DA_CONTA',
  'RETIRADA_ABAIXO_DO_PAGO',
  'RETIRADA_COM_DESCONTO',
]

/** A conta para levar ao caixa: a viva (a primeira que não foi cancelada). */
const principal = computed<ContaResumo | null>(
  () => situacao.value?.contas.find((conta) => conta.status !== 'CANCELADA') ?? null,
)
const outras = computed(
  () => situacao.value?.contas.filter((conta) => conta.id !== principal.value?.id) ?? [],
)
const semConta = computed(() => Boolean(situacao.value) && !situacao.value!.contas.length)

/* Na fila, relê (só o GET) a cada 5 s, no máximo 6 vezes, enquanto a gaveta está aberta. */
const RELEITURA_MS = 5000
const RELEITURAS_MAX = 12
let releituras = 0
let espera: ReturnType<typeof setTimeout> | undefined

function pararDeReler() {
  clearTimeout(espera)
  espera = undefined
}

function agendarReleitura() {
  pararDeReler()
  if (!aberta.value || !situacao.value?.naFila || releituras >= RELEITURAS_MAX) return

  releituras++
  espera = setTimeout(() => void ler({ silencioso: true }), RELEITURA_MS)
}

async function lerDetalhe() {
  const conta = principal.value

  if (!conta) {
    detalhe.value = null
    return
  }

  if (detalhe.value?.id !== conta.id) detalhe.value = null
  carregandoDetalhe.value = true

  try {
    detalhe.value = await obterConta(conta.id, parceiroQuery())
  } catch {
    detalhe.value = null
  } finally {
    carregandoDetalhe.value = false
  }
}

async function aplicar(nova: ContaDaOrigem) {
  situacao.value = nova
  await lerDetalhe()
  agendarReleitura()
}

async function ler({ silencioso = false } = {}) {
  if (!silencioso) carregando.value = true
  erro.value = ''

  try {
    await aplicar(await obterContaDoAtendimento(props.atendimentoId, parceiroQuery()))
  } catch (err) {
    if (!silencioso)
      erro.value = lerErroDoFinanceiro(err, t('financeiro.contaDaOrigem.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

/** O POST: um por clique (os botões ficam travados enquanto ele anda). */
/** A conta só tem cancelada e o acerto pediu para refazer. */
function precisaRefazer(conta: ContaDaOrigem) {
  return (
    !conta.contas.some((c) => c.status !== 'CANCELADA') &&
    conta.pendencias.some((pendencia) => REFAZ.includes(pendencia.codigo))
  )
}

async function acertar(motivo: Acerto) {
  if (acertando.value) return

  acertando.value = motivo
  erroDoAcerto.value = ''

  try {
    let nova = await acertarContaDoAtendimento(
      props.atendimentoId,
      { refazer: motivo === 'refazer' },
      parceiroQuery(),
    )

    /* A pendência nasce no acerto: conferido o cancelamento, refaz (um POST a mais, não um laço). */
    if (motivo === 'novaConta' && precisaRefazer(nova)) {
      nova = await acertarContaDoAtendimento(
        props.atendimentoId,
        { refazer: true },
        parceiroQuery(),
      )
    }

    const viva = nova.contas.find((conta) => conta.status !== 'CANCELADA')

    if (motivo === 'caixa' && viva) {
      aberta.value = false
      void router.push(`/clinica/caixa/conta/${encodeURIComponent(viva.id)}`)
      return
    }

    await aplicar(nova)
  } catch (err) {
    erroDoAcerto.value = lerErroDoFinanceiro(
      err,
      t('financeiro.contaDaOrigem.erroAoAcertar'),
    ).mensagem
  } finally {
    acertando.value = null
  }
}

function abrirNoCaixa(contaId: string) {
  aberta.value = false
  void router.push(`/clinica/caixa/conta/${encodeURIComponent(contaId)}`)
}

watch(
  aberta,
  (agora) => {
    if (agora) {
      releituras = 0
      erroDoAcerto.value = ''
      void ler()
    } else {
      pararDeReler()
    }
  },
  { immediate: true },
)

onUnmounted(pararDeReler)

/* ------------------------------------------------------------------------------ pendências */

type AcaoDaPendencia = { rotulo: string; icone: string; aoClicar: () => void; principal?: boolean }

function textoDaPendencia(pendencia: PendenciaDaCobranca) {
  return t(`financeiro.contaDaOrigem.pendencias.${pendencia.codigo}`, {
    valor: reais(pendencia.valorCentavos ?? 0),
  })
}

function acaoDaPendencia(pendencia: PendenciaDaCobranca): AcaoDaPendencia | null {
  if (REFAZ.includes(pendencia.codigo)) {
    return {
      rotulo:
        pendencia.codigo === 'CONTA_CANCELADA'
          ? t('financeiro.contaDaOrigem.abrirNovaConta')
          : t('financeiro.contaDaOrigem.abrirConta'),
      icone: 'ph ph-plus',
      aoClicar: () => void acertar('refazer'),
      principal: true,
    }
  }

  if (LEVA_A_CONTA.includes(pendencia.codigo) && pendencia.comandaId) {
    const comandaId = pendencia.comandaId

    return {
      rotulo: t('financeiro.contaDaOrigem.abrirAConta'),
      icone: 'ph ph-arrow-square-out',
      aoClicar: () => abrirNoCaixa(comandaId),
    }
  }

  return null
}

const pendencias = computed(() =>
  (situacao.value?.pendencias ?? []).map((pendencia, indice) => ({
    chave: `${pendencia.codigo}-${indice}`,
    texto: textoDaPendencia(pendencia),
    acao: acaoDaPendencia(pendencia),
  })),
)

/** A conta cancelada tem a própria pendência com "Abrir nova conta": o vazio não repete o botão. */
const pedeRefazer = computed(() =>
  (situacao.value?.pendencias ?? []).some((pendencia) => REFAZ.includes(pendencia.codigo)),
)

/**
 * Só conta cancelada e nenhuma pendência ainda (o GET mostra a do último acerto, e o cancelamento
 * não acerta): a tela já sabe que foi cancelada e oferece abrir outra.
 */
const soCanceladas = computed(
  () =>
    Boolean(situacao.value?.contas.length) &&
    !principal.value &&
    !situacao.value!.naFila &&
    !pedeRefazer.value,
)

function textoDaFalha(codigo: string) {
  if (codigo === 'FINANCEIRO_CLIENTE_INDISPONIVEL')
    return t('financeiro.contaDaOrigem.falha.clienteIndisponivel')
  if (codigo === 'TRAVA_OCUPADA') return t('financeiro.contaDaOrigem.falha.travaOcupada')

  return t('financeiro.contaDaOrigem.falha.generica', { codigo })
}

/** O atendimento é de um pet só: a linha do item diz só a quantidade, quando passa de uma. */
function metaDoItem(item: ContaDoCliente['itens'][number]) {
  return item.quantidade !== 1
    ? t('financeiro.contaDaOrigem.quantidadeVezes', {
        quantidade: item.quantidade,
        valor: reais(item.precoUnitarioCentavos),
      })
    : ''
}

function rotuloDaConta(conta: ContaResumo) {
  return [
    t('financeiro.contaDaOrigem.numero', { numero: conta.numero }),
    t(`financeiro.contasDoCliente.origem.${conta.origem}`),
    t(`financeiro.contasDoCliente.status.${conta.status}`),
  ].join(' · ')
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.contaDaOrigem.titulo')"
    icone="ph ph-receipt"
    largura="32rem"
  >
    <div class="cda" aria-live="polite">
      <div v-if="carregando && !situacao" class="cda__carregando" aria-busy="true">
        <Skeleton width="60%" height="1.1rem" />
        <Skeleton width="100%" height="4rem" />
        <Skeleton width="100%" height="3rem" />
      </div>

      <p v-else-if="erro && !situacao" class="cda__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('cadastro.tentarDeNovo')"
          @click="ler()"
        />
      </p>

      <template v-else-if="situacao">
        <!-- A fila: o acerto ainda vai passar. -->
        <p v-if="situacao.naFila" class="cda__nota cda__nota--fila" role="status">
          <i class="ph ph-circle-notch ph-spin" aria-hidden="true" />
          <span>{{ t('financeiro.contaDaOrigem.naFila') }}</span>
        </p>

        <!-- A falha do acerto, com "Tentar de novo" (o POST). -->
        <section v-if="situacao.falha" class="cda__aviso cda__aviso--risco" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span class="cda__aviso-texto">
            <strong>{{ t('financeiro.contaDaOrigem.falha.titulo') }}</strong>
            <span>{{ textoDaFalha(situacao.falha.codigo) }}</span>
          </span>
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-arrow-clockwise"
            :label="t('financeiro.contaDaOrigem.tentarDeNovo')"
            :loading="acertando === 'tentar'"
            :disabled="Boolean(acertando)"
            @click="acertar('tentar')"
          />
        </section>

        <!-- As pendências do último acerto, cada uma com a sua ação. -->
        <section
          v-for="pendencia in pendencias"
          :key="pendencia.chave"
          class="cda__aviso"
          data-pendencia
        >
          <i class="ph ph-info" aria-hidden="true" />
          <span class="cda__aviso-texto">{{ pendencia.texto }}</span>
          <Button
            v-if="pendencia.acao"
            type="button"
            size="small"
            :severity="pendencia.acao.principal ? undefined : 'secondary'"
            :outlined="!pendencia.acao.principal"
            :icon="pendencia.acao.icone"
            :label="pendencia.acao.rotulo"
            :loading="pendencia.acao.principal && acertando === 'refazer'"
            :disabled="Boolean(acertando)"
            @click="pendencia.acao.aoClicar"
          />
        </section>

        <section v-if="soCanceladas" class="cda__aviso" data-pendencia>
          <i class="ph ph-info" aria-hidden="true" />
          <span class="cda__aviso-texto">{{
            t('financeiro.contaDaOrigem.pendencias.CONTA_CANCELADA')
          }}</span>
          <Button
            type="button"
            size="small"
            icon="ph ph-plus"
            :label="t('financeiro.contaDaOrigem.abrirNovaConta')"
            :loading="acertando === 'novaConta'"
            :disabled="Boolean(acertando)"
            @click="acertar('novaConta')"
          />
        </section>

        <!-- Sem conta: a clínica que ainda não usa o financeiro, ou o atendimento de antes dele. -->
        <section v-if="semConta && !situacao.naFila && !pedeRefazer" class="cda__vazio">
          <i class="ph ph-receipt" aria-hidden="true" />
          <strong>{{ t('financeiro.contaDaOrigem.semConta') }}</strong>
          <span>{{ t('financeiro.contaDaOrigem.semContaTexto') }}</span>
          <Button
            type="button"
            icon="ph ph-plus"
            :label="t('financeiro.contaDaOrigem.abrirConta')"
            :loading="acertando === 'abrir'"
            :disabled="Boolean(acertando)"
            @click="acertar('abrir')"
          />
        </section>

        <!-- A conta viva: itens, total e saldo. -->
        <section v-if="principal" class="cda__conta" data-conta-principal>
          <header class="cda__cabeca">
            <strong class="cda__numero">
              {{ t('financeiro.contaDaOrigem.numero', { numero: principal.numero }) }}
            </strong>
            <span
              class="ui-selo"
              :class="principal.status === 'FECHADA' ? 'ui-selo--ok' : 'ui-selo--contorno'"
            >
              {{ t(`financeiro.contasDoCliente.status.${principal.status}`) }}
            </span>
          </header>

          <p v-if="principal.itensSemPreco > 0" class="cda__sem-preco" role="status">
            <i class="ph ph-warning" aria-hidden="true" />
            <span>{{ t('financeiro.contaDaOrigem.itensSemPreco', principal.itensSemPreco) }}</span>
          </p>

          <ul v-if="carregandoDetalhe && !detalhe" class="ui-lista cda__itens" aria-busy="true">
            <li v-for="n in 3" :key="n" class="ui-linha cda__item">
              <Skeleton width="60%" height="0.95rem" />
              <Skeleton width="4.5rem" height="0.95rem" />
            </li>
          </ul>
          <ul v-else-if="detalhe?.itens.length" class="ui-lista cda__itens" data-itens>
            <li v-for="item in detalhe.itens" :key="item.id" class="ui-linha cda__item">
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo">{{ item.descricao }}</strong>
                <span v-if="metaDoItem(item)" class="ui-linha__meta">{{ metaDoItem(item) }}</span>
              </span>
              <strong
                class="ui-num cda__valor"
                :class="{ 'cda__valor--zero': item.totalCentavos === 0 }"
                >{{ reais(item.totalCentavos) }}</strong
              >
            </li>
          </ul>

          <dl class="cda__valores">
            <div class="cda__valores--total">
              <dt>{{ t('financeiro.contaDoCliente.total') }}</dt>
              <dd class="ui-num">{{ reais(principal.totalCentavos) }}</dd>
            </div>
            <div>
              <dt>{{ t('financeiro.contaDoCliente.recebido') }}</dt>
              <dd class="ui-num">{{ reais(principal.recebidoCentavos) }}</dd>
            </div>
            <div class="cda__valores--falta">
              <dt>{{ t('financeiro.contaDoCliente.falta') }}</dt>
              <dd class="ui-num">{{ reais(Math.max(principal.saldoCentavos, 0)) }}</dd>
            </div>
          </dl>
        </section>

        <!-- As outras contas da origem (complemento, vacina aplicada depois, canceladas). -->
        <section v-if="outras.length" class="cda__outras">
          <h3 class="cda__subtitulo">{{ t('financeiro.contaDaOrigem.outras') }}</h3>
          <ul class="ui-lista">
            <li
              v-for="conta in outras"
              :key="conta.id"
              class="ui-linha cda__outra"
              :class="{ 'cda__outra--cancelada': conta.status === 'CANCELADA' }"
            >
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo">{{ rotuloDaConta(conta) }}</strong>
              </span>
              <span class="ui-num cda__valor">{{ reais(conta.totalCentavos) }}</span>
              <Button
                v-if="conta.status !== 'CANCELADA'"
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-arrow-square-out"
                :label="t('financeiro.contaDaOrigem.abrir')"
                @click="abrirNoCaixa(conta.id)"
              />
            </li>
          </ul>
        </section>

        <p v-if="erroDoAcerto" class="cda__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroDoAcerto }}</span>
        </p>
      </template>
    </div>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('financeiro.contaDaOrigem.fechar')"
        @click="aberta = false"
      />
      <Button
        v-if="principal"
        type="button"
        icon="ph ph-cash-register"
        :label="t('financeiro.contaDaOrigem.irParaOCaixa')"
        :loading="acertando === 'caixa'"
        :disabled="Boolean(acertando)"
        @click="acertar('caixa')"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.cda {
  display: grid;
  gap: 1rem;
}

.cda__carregando {
  display: grid;
  gap: 0.75rem;
}

.cda__nota {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.9rem;
}

.cda__aviso {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: 0.5rem 0.65rem;
  padding: 0.75rem 0.85rem;
  border-radius: 0.85rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.9rem;
}

.cda__aviso > i {
  margin-top: 0.15rem;
}

.cda__aviso > .p-button {
  grid-column: 2;
  justify-self: start;
}

.cda__aviso--risco {
  background: var(--risco-fundo);
  color: var(--risco-tinta);
}

.cda__aviso-texto {
  display: grid;
  gap: 0.2rem;
}

.cda__vazio {
  display: grid;
  justify-items: center;
  gap: 0.5rem;
  padding: 1.5rem 1rem;
  border-radius: 1rem;
  background: var(--superficie-2);
  text-align: center;
  color: var(--tinta-2);
}

.cda__vazio > i {
  font-size: 1.6rem;
  color: var(--musgo);
}

.cda__vazio > strong {
  color: var(--tinta-1);
}

.cda__conta {
  display: grid;
  gap: 0.75rem;
}

.cda__cabeca {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.cda__numero {
  font-size: 1.05rem;
}

.cda__sem-preco {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
  color: var(--atencao-tinta);
  font-size: 0.9rem;
  font-weight: 600;
}

.cda__item,
.cda__outra {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.25rem 0.75rem;
}

.cda__outra {
  grid-template-columns: minmax(0, 1fr) auto auto;
}

.cda__outra--cancelada .ui-linha__titulo,
.cda__outra--cancelada .cda__valor {
  color: var(--tinta-3, var(--tinta-2));
  text-decoration: line-through;
}

.cda__valor {
  white-space: nowrap;
}

.cda__valor--zero {
  color: var(--atencao-tinta);
}

.cda__valores {
  display: grid;
  gap: 0.35rem;
  margin: 0;
  padding: 0.75rem 0.85rem;
  border-radius: 0.85rem;
  background: var(--superficie-2);
}

.cda__valores > div {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
}

.cda__valores dt {
  color: var(--tinta-2);
}

.cda__valores dd {
  margin: 0;
}

.cda__valores--total dd,
.cda__valores--falta dd {
  font-weight: 700;
}

.cda__valores--falta dt {
  color: var(--tinta-1);
  font-weight: 600;
}

.cda__outras {
  display: grid;
  gap: 0.5rem;
}

.cda__subtitulo {
  margin: 0;
  font-size: 0.9rem;
  color: var(--tinta-2);
}

.cda__erro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  color: var(--risco-tinta);
}
</style>
