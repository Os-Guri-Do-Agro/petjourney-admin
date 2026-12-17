<script setup lang="ts">
/**
 * O relatório "O que ficou sem cobrar" (PJ-XD55WI; guia "financeiro integrado ao atendimento, à
 * vacina e ao hotel", seção "O que ficou sem cobrar"), na aba Financeiro › Relatórios
 * (`?ver=sem-cobrar`). Responde "que dinheiro a clínica esqueceu de cobrar?".
 *
 * Cinco abas, escolhidas no alto: os atendimentos finalizados sem conta fechada, as reservas
 * encerradas sem conta fechada (só com o hotel ligado), os itens que entraram sozinhos e alguém
 * tirou da conta (quem e quando), a possível cobrança em dobro (a conta de um orçamento aprovado e
 * outra conta do paciente com o mesmo item, PJ-6S5B1U) e as falhas da integração (a fila desistiu
 * depois de 3 tentativas).
 * Período padrão de 30 dias até hoje, no máximo 92 (as falhas não têm período). A lista vem de 50
 * em 50, com "Carregar mais" até o `proximoCursor` vir `null`. Cada linha leva à conta: "Ver a
 * conta" no caixa, ou "Abrir conta" na gaveta da conta do atendimento (que abre, refaz ou tenta de
 * novo). Ler é `financeiro.ler`; os botões da conta pedem `caixa.operar`.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import ContaDaOrigemGaveta from '@/components/financeiro/ContaDaOrigemGaveta.vue'
import {
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import {
  itemTirado,
  passaDoTeto,
  periodoPadrao,
  usaPeriodo,
} from '@/components/financeiro/sem-cobrar'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import {
  DIAS_DAS_PENDENCIAS_MAX,
  listarPendencias,
  TIPOS_DE_PENDENCIA,
  type ContaResumo,
  type FonteDaPendencia,
  type PendenciaDoRelatorio,
  type SituacaoDaPendencia,
  type TipoDePendencia,
} from '@/service/parceiro/financeiro-integracoes-service'

const { t } = useI18n()
const router = useRouter()
const { parceiroQuery, store } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const hoje = diaDaApi(new Date())

/** As reservas só com o hotel ligado (o hotel pausado não mostra a aba). */
const comHotel = computed(() => Boolean(store.modulo('HOTEL')?.podeLer))
/** Os botões da conta levam ao caixa: pedem `caixa.operar`. */
const operaCaixa = computed(() => store.temPermissao('caixa.operar'))
/** O orçamento da cobrança em dobro abre para quem emite (`orcamento.emitir`). */
const emiteOrcamento = computed(() => store.temPermissao('orcamento.emitir'))

const tipo = ref<TipoDePendencia>('ATENDIMENTOS')
const periodo = ref<Date[] | null>(periodoPadrao(hoje))

const CHAVE: Record<TipoDePendencia, string> = {
  ATENDIMENTOS: 'atendimentos',
  RESERVAS: 'reservas',
  ITENS_TIRADOS: 'itensTirados',
  DUPLICIDADES: 'duplicidades',
  FALHAS: 'falhas',
}
const ICONE: Record<TipoDePendencia, string> = {
  ATENDIMENTOS: 'ph ph-stethoscope',
  RESERVAS: 'ph ph-bed',
  ITENS_TIRADOS: 'ph ph-minus-circle',
  DUPLICIDADES: 'ph ph-copy',
  FALHAS: 'ph ph-warning-octagon',
}

const opcoesDeTipo = computed(() =>
  TIPOS_DE_PENDENCIA.filter((valor) => valor !== 'RESERVAS' || comHotel.value).map((valor) => ({
    valor,
    rotulo: t(`financeiro.semCobrar.abas.${CHAVE[valor]}`),
    icone: ICONE[valor],
  })),
)

const periodoCompleto = computed<[Date, Date] | null>(() =>
  periodo.value?.[0] && periodo.value?.[1] ? [periodo.value[0], periodo.value[1]] : null,
)
const comPeriodo = computed(() => usaPeriodo(tipo.value))
const longoDemais = computed(
  () =>
    comPeriodo.value &&
    Boolean(periodoCompleto.value) &&
    passaDoTeto(periodoCompleto.value![0], periodoCompleto.value![1]),
)

const itens = ref<PendenciaDoRelatorio[]>([])
const proximoCursor = ref<string | null>(null)
const carregando = ref(false)
const carregandoMais = ref(false)
const erro = ref('')
/** A lista mostrada é desta aba (a troca de aba não mostra a lista da outra). */
const lida = ref<TipoDePendencia | null>(null)

function filtro(cursor: string | null = null) {
  return {
    tipo: tipo.value,
    de: periodoCompleto.value ? diaDaApi(periodoCompleto.value[0]) : null,
    ate: periodoCompleto.value ? diaDaApi(periodoCompleto.value[1]) : null,
    cursor,
  }
}

function mensagemDoErro(err: unknown) {
  const lido = lerErroDoFinanceiro(err, t('financeiro.semCobrar.erro'))
  if (lido.codigo === 'FINANCEIRO_PERIODO_INVALIDO' && lido.reason === 'LONGO_DEMAIS') {
    return t('financeiro.semCobrar.longoDemais', { max: DIAS_DAS_PENDENCIAS_MAX })
  }
  if (lido.codigo === 'FINANCEIRO_PERIODO_INVALIDO' && lido.reason === 'INVERTIDO') {
    return t('financeiro.semCobrar.invertido')
  }
  return lido.mensagem
}

let pedido = 0

async function buscar() {
  const meu = ++pedido
  if (longoDemais.value || (comPeriodo.value && !periodoCompleto.value)) {
    carregando.value = false
    return
  }
  carregando.value = true
  erro.value = ''
  try {
    const pagina = await listarPendencias(filtro(), parceiroQuery())
    if (meu !== pedido) return
    itens.value = pagina.itens
    proximoCursor.value = pagina.proximoCursor ?? null
    lida.value = tipo.value
  } catch (err) {
    if (meu !== pedido) return
    itens.value = []
    proximoCursor.value = null
    lida.value = tipo.value
    erro.value = mensagemDoErro(err)
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

async function carregarMais() {
  if (!proximoCursor.value || carregandoMais.value) return
  const meu = pedido
  carregandoMais.value = true
  try {
    const pagina = await listarPendencias(filtro(proximoCursor.value), parceiroQuery())
    if (meu !== pedido) return
    itens.value = [...itens.value, ...pagina.itens]
    proximoCursor.value = pagina.proximoCursor ?? null
  } catch (err) {
    if (meu !== pedido) return
    /* O cursor venceu (a lista mudou por baixo): recomeça da primeira página. */
    if (err instanceof ApiError && err.codigo === 'CURSOR_INVALIDO') void buscar()
    else erro.value = mensagemDoErro(err)
  } finally {
    carregandoMais.value = false
  }
}

/* As falhas não têm período: mudar o período nelas não pede de novo. */
watch(tipo, () => void buscar())
watch(periodoCompleto, () => {
  if (comPeriodo.value) void buscar()
})
void buscar()

/* Sem o hotel, a aba das reservas some; se ela estava escolhida, volta aos atendimentos. */
watch(comHotel, (agora) => {
  if (!agora && tipo.value === 'RESERVAS') tipo.value = 'ATENDIMENTOS'
})

const mostrando = computed(() => (lida.value === tipo.value ? itens.value : []))
const lendoAPrimeira = computed(() => carregando.value && lida.value !== tipo.value)

const descricao = computed(() => {
  const chave = CHAVE[tipo.value]
  if (!comPeriodo.value || !periodoCompleto.value)
    return t(`financeiro.semCobrar.${chave}.descricao`)
  return t(`financeiro.semCobrar.${chave}.descricao`, {
    de: rotulos.dia(diaDaApi(periodoCompleto.value[0])),
    ate: rotulos.dia(diaDaApi(periodoCompleto.value[1])),
  })
})

/* ------------------------------------------------------------------------------ as linhas */

const SELO: Record<SituacaoDaPendencia, string> = {
  SEM_CONTA: 'ui-selo--atencao',
  CONTA_ABERTA: 'ui-selo--lugar',
  CONTA_CANCELADA: 'ui-selo--risco',
}

const chaveDa = (item: PendenciaDoRelatorio, i: number) =>
  `${item.tipo}-${item.origemId}-${item.removidoEm ?? ''}-${i}`

function quando(item: PendenciaDoRelatorio) {
  return item.tipo === 'RESERVAS'
    ? t('financeiro.semCobrar.reservas.dia', { dia: rotulos.dia(item.dia) })
    : t('financeiro.semCobrar.atendimentos.dia', { dia: rotulos.dia(item.dia) })
}

function resumoDaConta(conta: ContaResumo | null | undefined) {
  if (!conta) return ''
  if (conta.status === 'CANCELADA') {
    return t('financeiro.semCobrar.conta.cancelada', { numero: conta.numero })
  }
  if (conta.status === 'FECHADA') {
    return t('financeiro.semCobrar.conta.fechada', { numero: conta.numero })
  }
  if (conta.saldoCentavos > 0) {
    return t('financeiro.semCobrar.conta.abertaComSaldo', {
      numero: conta.numero,
      valor: reais(conta.saldoCentavos),
    })
  }
  return t('financeiro.semCobrar.conta.aberta', { numero: conta.numero })
}

/** "Ana tirou a consulta da conta 1234 em 01/12 às 10:32." */
function frase(item: PendenciaDoRelatorio) {
  const quem = item.removidoPorNome || t('financeiro.semCobrar.itensTirados.alguem')
  const oQue = t(`financeiro.semCobrar.itensTirados.itens.${itemTirado(item.referenciaTipo)}`)
  const quando = rotulos.diaEHora(item.removidoEm)
  return item.conta
    ? t('financeiro.semCobrar.itensTirados.frase', {
        quem,
        item: oQue,
        numero: item.conta.numero,
        quando,
      })
    : t('financeiro.semCobrar.itensTirados.fraseSemConta', { quem, item: oQue, quando })
}

const FONTE: Record<FonteDaPendencia, string> = {
  ATENDIMENTO: 'atendimento',
  APLICACAO_DE_VACINA: 'vacina',
  RESERVA_DE_HOTEL: 'reserva',
  ORCAMENTO: 'orcamento',
}
const FALHAS_CONHECIDAS = ['FINANCEIRO_CLIENTE_INDISPONIVEL', 'TRAVA_OCUPADA']

function tituloDaFalha(item: PendenciaDoRelatorio) {
  return t(`financeiro.semCobrar.falhas.fontes.${FONTE[item.fonte ?? 'ATENDIMENTO']}`)
}

function textoDaFalha(item: PendenciaDoRelatorio) {
  const codigo = item.falha?.codigo ?? ''
  return FALHAS_CONHECIDAS.includes(codigo)
    ? t(`financeiro.semCobrar.falhas.codigos.${codigo}`)
    : t('financeiro.semCobrar.falhas.codigos.outro')
}

function tentativas(item: PendenciaDoRelatorio) {
  if (!item.falha) return ''
  return t('financeiro.semCobrar.falhas.tentativas', {
    vezes: t('financeiro.semCobrar.falhas.vezes', item.falha.tentativas),
    quando: rotulos.diaEHora(item.falha.proximaTentativaEm),
  })
}

/** A cobrança em dobro: as duas contas, cada uma com o total e o recebido. */
function contaDoOrcamento(item: PendenciaDoRelatorio) {
  if (!item.conta) return ''
  return t('financeiro.semCobrar.duplicidades.contaDoOrcamento', {
    numero: item.conta.numero,
    total: reais(item.conta.totalCentavos),
    recebido: reais(item.conta.recebidoCentavos),
  })
}

function outraConta(item: PendenciaDoRelatorio) {
  if (!item.outraConta) return ''
  return t('financeiro.semCobrar.duplicidades.outraConta', {
    numero: item.outraConta.numero,
    origem: t(`financeiro.contasDoCliente.origem.${item.outraConta.origem}`),
    total: reais(item.outraConta.totalCentavos),
    recebido: reais(item.outraConta.recebidoCentavos),
  })
}

function verOrcamento(item: PendenciaDoRelatorio) {
  void router.push(`/clinica/orcamentos/${encodeURIComponent(item.origemId)}`)
}

/* ------------------------------------------------------------------------------- as ações */

/** A conta que dá para ver no caixa (a aberta ou a fechada; a cancelada não). */
function contaParaVer(item: PendenciaDoRelatorio) {
  return item.conta && item.conta.status !== 'CANCELADA' ? item.conta : null
}

/** Na cobrança em dobro, as duas contas vivas vão ao caixa. */
function contasDaDuplicidade(item: PendenciaDoRelatorio) {
  return [item.conta, item.outraConta].filter(
    (conta): conta is ContaResumo => Boolean(conta) && conta!.status !== 'CANCELADA',
  )
}

/** Sem conta (ou com ela cancelada) e de um atendimento: a gaveta da conta do atendimento abre. */
function abreNaGaveta(item: PendenciaDoRelatorio) {
  if (item.tipo === 'ATENDIMENTOS') return item.situacao !== 'CONTA_ABERTA'
  if (item.tipo === 'FALHAS') return item.fonte === 'ATENDIMENTO'
  return false
}

function verConta(conta: ContaResumo) {
  void router.push(`/clinica/caixa/conta/${encodeURIComponent(conta.id)}`)
}

const atendimentoDaGaveta = ref<string | null>(null)
const gavetaAberta = ref(false)

function abrirGaveta(item: PendenciaDoRelatorio) {
  atendimentoDaGaveta.value = item.origemId
  gavetaAberta.value = true
}

/* Ao fechar a gaveta, a conta pode ter aberto: a aba se lê de novo. */
watch(gavetaAberta, (aberta, antes) => {
  if (antes && !aberta) void buscar()
})

const ajudaAberta = ref(false)

defineExpose({ abrirAjuda: () => (ajudaAberta.value = true) })
</script>

<template>
  <div class="scf">
    <!-- A aba e o período ficam fora da caixa, em cima. -->
    <div class="scf__filtros" role="search">
      <SelectButton
        v-model="tipo"
        :options="opcoesDeTipo"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('financeiro.semCobrar.abas.rotulo')"
        data-aba-sem-cobrar
      >
        <template #option="{ option }">
          <i :class="option.icone" aria-hidden="true" />
          <span>{{ option.rotulo }}</span>
        </template>
      </SelectButton>
      <DatePicker
        v-if="comPeriodo"
        v-model="periodo"
        selection-mode="range"
        :manual-input="false"
        show-icon
        icon-display="input"
        :max-date="dataDoDia(hoje)"
        :aria-label="t('financeiro.semCobrar.periodo')"
        class="scf__periodo"
        data-periodo-sem-cobrar
      />
    </div>

    <section class="ui-folha ui-cartao" aria-labelledby="scf-titulo" data-sem-cobrar>
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i :class="ICONE[tipo]" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="scf-titulo" class="ui-cartao__titulo">
            {{ t(`financeiro.semCobrar.${CHAVE[tipo]}.titulo`) }}
          </h2>
          <p class="ui-cartao__descricao" data-descricao>{{ descricao }}</p>
        </span>
      </header>

      <p v-if="longoDemais" class="eg__erro" role="alert" data-longo-demais>
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ t('financeiro.semCobrar.longoDemais', { max: DIAS_DAS_PENDENCIAS_MAX }) }}</span>
      </p>

      <div v-else-if="erro && !mostrando.length" class="scf__falha">
        <p class="eg__erro" role="alert" data-erro>
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-arrow-clockwise"
          :label="t('financeiro.semCobrar.tentarDeNovo')"
          :loading="carregando"
          @click="buscar"
        />
      </div>

      <ul v-else-if="lendoAPrimeira" class="ui-lista" aria-busy="true" data-carregando>
        <li v-for="n in 3" :key="n" class="ui-linha">
          <Skeleton shape="circle" size="2.25rem" />
          <span class="ui-linha__texto">
            <Skeleton width="14rem" height="0.95rem" />
            <Skeleton width="18rem" height="0.8rem" />
          </span>
        </li>
      </ul>

      <UiVazioIlustrado
        v-else-if="!mostrando.length"
        aninhado
        icone="ph ph-check-circle"
        :titulo="t('financeiro.semCobrar.vazio')"
        :texto="t(`financeiro.semCobrar.${CHAVE[tipo]}.vazio`)"
        data-vazio
      />

      <template v-else>
        <ul class="ui-lista" :class="{ 'scf__lista--velha': carregando }">
          <li
            v-for="(item, i) in mostrando"
            :key="chaveDa(item, i)"
            class="ui-linha scf__linha"
            :data-pendencia="item.tipo"
            :data-origem="item.origemId"
          >
            <!-- Atendimentos e reservas: o paciente, o dia e a conta. -->
            <template v-if="item.tipo === 'ATENDIMENTOS' || item.tipo === 'RESERVAS'">
              <span class="ui-ladrilho ui-ladrilho--p ui-ladrilho--atencao" aria-hidden="true">
                <i :class="ICONE[item.tipo]" />
              </span>
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo">{{
                  item.pacienteNome || t('financeiro.semCobrar.semNome')
                }}</strong>
                <span class="ui-linha__meta">
                  {{ quando(item) }}
                  <template v-if="resumoDaConta(item.conta)">
                    · {{ resumoDaConta(item.conta) }}</template
                  >
                </span>
                <small
                  v-if="item.conta && item.conta.itensSemPreco > 0"
                  class="scf__aviso"
                  data-sem-preco
                >
                  <i class="ph ph-tag" aria-hidden="true" />
                  {{ t('financeiro.semCobrar.semPreco', item.conta.itensSemPreco) }}
                </small>
              </span>
              <span
                v-if="item.situacao"
                class="ui-selo"
                :class="SELO[item.situacao]"
                :data-situacao="item.situacao"
                >{{ t(`financeiro.semCobrar.situacao.${item.situacao}`) }}</span
              >
            </template>

            <!-- Itens tirados: quem tirou o quê, de que conta e quando. -->
            <template v-else-if="item.tipo === 'ITENS_TIRADOS'">
              <span class="ui-ladrilho ui-ladrilho--p ui-ladrilho--atencao" aria-hidden="true">
                <i class="ph ph-minus-circle" />
              </span>
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo" data-frase>{{ frase(item) }}</strong>
                <span v-if="item.conta" class="ui-linha__meta">{{
                  resumoDaConta(item.conta)
                }}</span>
              </span>
            </template>

            <!-- Cobrança em dobro: o paciente, o dia e as duas contas, com total e recebido. -->
            <template v-else-if="item.tipo === 'DUPLICIDADES'">
              <span class="ui-ladrilho ui-ladrilho--p ui-ladrilho--atencao" aria-hidden="true">
                <i class="ph ph-copy" />
              </span>
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo">{{
                  item.pacienteNome || t('financeiro.semCobrar.semNome')
                }}</strong>
                <span class="ui-linha__meta">{{
                  t('financeiro.semCobrar.duplicidades.dia', { dia: rotulos.dia(item.dia) })
                }}</span>
                <small class="scf__conta" data-conta-do-orcamento>{{
                  contaDoOrcamento(item)
                }}</small>
                <small class="scf__conta" data-outra-conta>{{ outraConta(item) }}</small>
              </span>
            </template>

            <!-- Falhas: de onde veio, o porquê e o código. -->
            <template v-else>
              <span class="ui-ladrilho ui-ladrilho--p ui-ladrilho--risco" aria-hidden="true">
                <i class="ph ph-warning-octagon" />
              </span>
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo">{{ tituloDaFalha(item) }}</strong>
                <span class="ui-linha__meta">
                  {{ textoDaFalha(item) }}
                  <code class="scf__codigo" data-codigo>{{ item.falha?.codigo }}</code>
                </span>
                <small class="scf__tentativas">{{ tentativas(item) }}</small>
              </span>
            </template>

            <!-- Cobrança em dobro: o orçamento (quem emite) e as duas contas (quem opera o caixa). -->
            <span
              v-if="item.tipo === 'DUPLICIDADES' && (operaCaixa || emiteOrcamento)"
              class="scf__acao scf__acao--varias"
            >
              <Button
                v-if="emiteOrcamento"
                type="button"
                severity="secondary"
                text
                size="small"
                icon="ph ph-receipt"
                :label="t('financeiro.semCobrar.duplicidades.verOrcamento')"
                data-ver-orcamento
                @click="verOrcamento(item)"
              />
              <template v-if="operaCaixa">
                <Button
                  v-for="conta in contasDaDuplicidade(item)"
                  :key="conta.id"
                  type="button"
                  severity="secondary"
                  outlined
                  size="small"
                  icon="ph ph-arrow-right"
                  icon-pos="right"
                  :label="t('financeiro.semCobrar.duplicidades.verConta', { numero: conta.numero })"
                  data-ver-conta
                  @click="verConta(conta)"
                />
              </template>
            </span>

            <span v-else-if="operaCaixa && item.tipo !== 'DUPLICIDADES'" class="scf__acao">
              <Button
                v-if="contaParaVer(item)"
                type="button"
                severity="secondary"
                outlined
                size="small"
                icon="ph ph-arrow-right"
                icon-pos="right"
                :label="t('financeiro.semCobrar.verConta')"
                data-ver-conta
                @click="verConta(contaParaVer(item)!)"
              />
              <Button
                v-else-if="abreNaGaveta(item)"
                type="button"
                severity="secondary"
                outlined
                size="small"
                icon="ph ph-receipt"
                :label="
                  item.tipo === 'FALHAS'
                    ? t('financeiro.semCobrar.verConta')
                    : item.situacao === 'CONTA_CANCELADA'
                      ? t('financeiro.semCobrar.abrirNovaConta')
                      : t('financeiro.semCobrar.abrirConta')
                "
                data-abrir-conta
                @click="abrirGaveta(item)"
              />
            </span>
          </li>
        </ul>

        <div v-if="proximoCursor" class="scf__mais">
          <Button
            type="button"
            severity="secondary"
            outlined
            icon="ph ph-arrow-down"
            :label="t('financeiro.fornecedores.carregarMais')"
            :loading="carregandoMais"
            data-carregar-mais
            @click="carregarMais"
          />
        </div>
      </template>
    </section>

    <ContaDaOrigemGaveta
      v-if="operaCaixa && atendimentoDaGaveta"
      v-model:visible="gavetaAberta"
      :atendimento-id="atendimentoDaGaveta"
    />

    <CadastroGaveta
      v-model:visible="ajudaAberta"
      :titulo="t('financeiro.semCobrar.ajuda.titulo')"
      icone="ph ph-question"
      largura="34rem"
    >
      <div class="eg scf__ajuda" data-ajuda-sem-cobrar>
        <section v-for="valor in opcoesDeTipo" :key="valor.valor">
          <h3>{{ valor.rotulo }}</h3>
          <p>{{ t(`financeiro.semCobrar.ajuda.${CHAVE[valor.valor]}`) }}</p>
        </section>
        <section>
          <h3>{{ t('financeiro.semCobrar.ajuda.periodo.titulo') }}</h3>
          <p>
            {{ t('financeiro.semCobrar.ajuda.periodo.texto', { max: DIAS_DAS_PENDENCIAS_MAX }) }}
          </p>
        </section>
      </div>
      <template #pe>
        <Button
          type="button"
          :label="t('financeiro.dre.ajuda.entendi')"
          icon="ph ph-check"
          @click="ajudaAberta = false"
        />
      </template>
    </CadastroGaveta>
  </div>
</template>

<style scoped>
.scf {
  display: grid;
  gap: 1rem;
  container-type: inline-size;
}

.scf__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1rem;
}

/* Cinco abas: o rótulo nunca quebra; no estreito (tablet em pé), as abas ficam sem o ícone. */
.scf__filtros :deep(.p-togglebutton-content) {
  white-space: nowrap;
}

@container (max-width: 760px) {
  .scf__filtros :deep(.p-togglebutton-content > i) {
    display: none;
  }
}

.scf__periodo {
  inline-size: 16rem;
}

.scf__falha {
  display: grid;
  justify-items: start;
  gap: 0.75rem;
}

.scf__linha {
  align-items: center;
}

.scf__lista--velha {
  opacity: 0.6;
  transition: opacity 0.2s;
}

.scf__aviso,
.scf__tentativas {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--tinta-2);
  font-size: 0.8125rem;
}

.scf__codigo {
  margin-inline-start: 0.35rem;
  padding: 0.05rem 0.35rem;
  border-radius: 0.375rem;
  background: var(--superficie-2);
  color: var(--tinta-2);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.75rem;
}

.scf__acao {
  display: flex;
  flex-shrink: 0;
}

/* A cobrança em dobro tem três saídas: o orçamento e as duas contas. */
.scf__acao--varias {
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.4rem;
  max-inline-size: 22rem;
}

/* No estreito, as três saídas em coluna: o texto das duas contas fica com a largura. */
@container (max-width: 760px) {
  .scf__acao--varias {
    flex-direction: column;
    flex-wrap: nowrap;
    align-items: flex-end;
  }
}

.scf__conta {
  color: var(--tinta-2);
  font-size: 0.8125rem;
}

.scf__mais {
  display: flex;
  justify-content: center;
  padding-block-start: 0.75rem;
}

.scf__ajuda {
  gap: 1.25rem;
}

.scf__ajuda h3 {
  margin: 0 0 0.35rem;
  color: var(--tinta);
  font-size: 0.9375rem;
  font-weight: 650;
}

.scf__ajuda p {
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.875rem;
  line-height: 1.55;
}
</style>
