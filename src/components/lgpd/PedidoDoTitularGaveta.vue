<script setup lang="ts">
/**
 * O pedido de dados do titular (guia `lgpd-da-clinica.md`, seção 2 e "Estados do pedido"): quem
 * pediu, por onde, o quê, quando, e o prazo legal de 15 dias corridos (em vermelho quando a API diz
 * `vencido`). Nos encerrados, como terminou: entregue (quando e como), recusado (com o motivo) ou
 * encerrado na exclusão (o cliente pediu a exclusão e o pacote foi apagado).
 *
 * Abre da lista dos pedidos, do endereço `/lgpd/pedidos-do-titular/:id` e da ficha, logo depois do
 * registro (com o recado de "registrado" ou de "já existia").
 *
 * O caminho até o titular (PJ-74IC3K), pelo estado:
 * - ABERTO: "Gerar pacote" e "Recusar". Com `geracaoErro`, a última geração falhou: tente de novo.
 * - GERANDO: a gaveta relê o pedido a cada 3 s até sair de GERANDO.
 * - PRONTO: "Baixar" (fetch com o token; nunca uma URL pública), "X de 5 baixadas" e quando
 *   expira; o aviso de ler o resumo.html; "Registrar entrega" (a API recusa antes da primeira
 *   baixada, `EXPORTACAO_NAO_BAIXADA`) e "Recusar". Sem `pacoteDisponivel` (expirou ou esgotou as
 *   baixadas): "Gerar de novo".
 * - ENTREGUE: ainda baixa enquanto `pacoteDisponivel`.
 * Os cabeçalhos `X-Baixadas` não chegam ao navegador: depois de baixar, a gaveta relê o pedido. Um
 * download por vez (a API devolve `EXPORTACAO_ARQUIVO_INDISPONIVEL`/OCUPADO ao segundo): o botão
 * fica desligado enquanto baixa. Os erros mostram a frase da API.
 * - Resultado de exame crítico sem o contato em algum animal do titular (PJ-9SZOMI): 409
 *   `EXAME_CRITICO_SEM_CONTATO` (`reason: EXPORTACAO`) com os links para cada resultado; a geração
 *   que falha por isso depois do 202 volta com `geracaoErro: CRITICO_SEM_CONTATO`.
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import CriticosSemContato from '@/components/exames/CriticosSemContato.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { invalidarPendenciasDoPortal } from '@/composables/usePendenciasDoPortal'
import {
  CANAIS_DA_ENTREGA,
  MOTIVO_DA_RECUSA_MAX,
  MOTIVO_DA_RECUSA_MIN,
  RELER_GERACAO_MS,
  baixarPacoteDoTitular,
  entregarPacoteDoTitular,
  gerarPacoteDoTitular,
  lerPedidoDoTitular,
  nomeDoPacote,
  pedidoEmAberto,
  recusarPedidoDoTitular,
  salvarArquivo,
  type CanalDaEntrega,
  type PedidoDoTitular,
} from '@/service/parceiro/lgpd-service'
import { lerErroDoExame } from '@/service/parceiro/exames-service'

import { useHojeDaClinica } from './useHojeDaClinica'
import { diaEHoraDaClinica, useRotulosDaLgpd } from './useRotulosDaLgpd'

const props = defineProps<{
  escolhido: PedidoDoTitular | null
  /** O recado de quem abriu (o pedido acabou de ser registrado, ou já existia). */
  recado?: string
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{
  fechou: []
  /** O pedido mudou de estado (gerou, baixou, foi entregue ou recusado): quem lista atualiza. */
  mudou: [pedido: PedidoDoTitular]
}>()

const { t } = useI18n()
const rotulos = useRotulosDaLgpd()
const hoje = useHojeDaClinica()
const { parceiroQuery } = useParceiroPortal()

type Modo = 'ver' | 'entregar' | 'recusar'
type Acao = 'gerar' | 'entregar' | 'recusar'

const atual = ref<PedidoDoTitular | null>(null)
const modo = ref<Modo>('ver')
const acao = ref<Acao | null>(null)
const baixando = ref(false)
const erro = ref('')
const codigoDoErro = ref('')
/** O 409 dos críticos sem contato (PJ-9SZOMI): quantos e os ids (até 20). */
const criticos = ref<{ resultados?: number; resultadoIds?: string[] } | null>(null)
/* O recado das ações (entrega, recusa); o de quem abriu vale até a primeira. */
const recadoDaAcao = ref('')
const releituraParou = ref(false)
const canalDaEntrega = ref<CanalDaEntrega | null>(null)
const motivoDaRecusa = ref('')

/* Outro pedido (ou a gaveta reaberta): tudo volta ao começo. */
watch(
  [aberta, () => props.escolhido?.id] as const,
  ([agora]) => {
    if (!agora) return
    atual.value = props.escolhido
    modo.value = 'ver'
    erro.value = ''
    codigoDoErro.value = ''
    criticos.value = null
    recadoDaAcao.value = ''
    releituraParou.value = false
  },
  { immediate: true },
)

const pedido = computed(() => atual.value)
const emAberto = computed(() => Boolean(pedido.value && pedidoEmAberto(pedido.value.status)))
const recadoVisivel = computed(() => recadoDaAcao.value || props.recado || '')
const ocupado = computed(() => Boolean(acao.value) || baixando.value)

function trocar(novo: PedidoDoTitular) {
  atual.value = novo
  emit('mudou', novo)
}

function mostrarErro(err: unknown) {
  const lido = lerErroDoCadastro(err, t('lgpd.pedidos.acao.erro'))
  codigoDoErro.value = lido.codigo
  erro.value = lido.mensagem
}

function limparErro() {
  erro.value = ''
  codigoDoErro.value = ''
}

/** Relê o pedido depois de um erro ou de uma baixada (o estado pode ter mudado na API). */
async function sincronizar(id: string) {
  try {
    const lido = await lerPedidoDoTitular(id, parceiroQuery())
    if (atual.value?.id === id) trocar(lido)
  } catch {
    /* Fica o que estava; o erro da ação já está na tela. */
  }
}

/* ------------------------------------------------------------------ gerando: relê a cada 3 s */

let relogio: ReturnType<typeof setTimeout> | null = null

function parar() {
  if (relogio) clearTimeout(relogio)
  relogio = null
}

function agendar() {
  parar()
  relogio = setTimeout(() => void reler(), RELER_GERACAO_MS)
}

async function reler() {
  relogio = null
  const id = atual.value?.id
  if (!id || !aberta.value) return
  try {
    const lido = await lerPedidoDoTitular(id, parceiroQuery())
    if (atual.value?.id !== id || !aberta.value) return
    trocar(lido)
    if (lido.status === 'GERANDO') agendar()
  } catch (err) {
    if (atual.value?.id !== id) return
    releituraParou.value = true
    mostrarErro(err)
  }
}

function voltarAReler() {
  releituraParou.value = false
  limparErro()
  void reler()
}

watch(
  () => (aberta.value && atual.value?.status === 'GERANDO' ? atual.value.id : null),
  (id) => {
    parar()
    if (id) agendar()
  },
  { immediate: true },
)

onBeforeUnmount(parar)

/* ------------------------------------------------------------------------------ as ações */

async function gerar() {
  const item = atual.value
  if (!item || ocupado.value) return
  acao.value = 'gerar'
  limparErro()
  criticos.value = null
  try {
    trocar(await gerarPacoteDoTitular(item.id, parceiroQuery()))
  } catch (err) {
    const lido = lerErroDoExame(err, t('lgpd.pedidos.acao.erro'))
    if (lido.codigo === 'EXAME_CRITICO_SEM_CONTATO') {
      criticos.value = { resultados: lido.resultados, resultadoIds: lido.resultadoIds }
    } else {
      mostrarErro(err)
    }
    await sincronizar(item.id)
  } finally {
    acao.value = null
  }
}

async function baixar() {
  const item = atual.value
  if (!item || ocupado.value) return
  baixando.value = true
  limparErro()
  try {
    const zip = await baixarPacoteDoTitular(item.id, parceiroQuery())
    salvarArquivo(zip, nomeDoPacote(item.id))
  } catch (err) {
    mostrarErro(err)
  } finally {
    /* A conta das baixadas (e o pacote esgotado ou expirado) vem do pedido relido. */
    await sincronizar(item.id)
    baixando.value = false
  }
}

function abrirEntrega() {
  limparErro()
  canalDaEntrega.value = null
  modo.value = 'entregar'
}

function abrirRecusa() {
  limparErro()
  motivoDaRecusa.value = ''
  modo.value = 'recusar'
}

function voltar() {
  limparErro()
  modo.value = 'ver'
}

const tentouEntregar = ref(false)

async function entregar() {
  const item = atual.value
  tentouEntregar.value = true
  if (!item || !canalDaEntrega.value || ocupado.value) return
  acao.value = 'entregar'
  limparErro()
  try {
    trocar(await entregarPacoteDoTitular(item.id, canalDaEntrega.value, parceiroQuery()))
    modo.value = 'ver'
    recadoDaAcao.value = t('lgpd.pedidos.entrega.feito')
    invalidarPendenciasDoPortal()
  } catch (err) {
    mostrarErro(err)
  } finally {
    acao.value = null
  }
}

/* O motivo vai como está: o tamanho (20 a 1000) é a API que confere, com a frase dela. */
async function recusar() {
  const item = atual.value
  if (!item || ocupado.value) return
  acao.value = 'recusar'
  limparErro()
  try {
    trocar(await recusarPedidoDoTitular(item.id, motivoDaRecusa.value.trim(), parceiroQuery()))
    modo.value = 'ver'
    recadoDaAcao.value = t('lgpd.pedidos.recusa.feito')
    invalidarPendenciasDoPortal()
  } catch (err) {
    mostrarErro(err)
  } finally {
    acao.value = null
  }
}

watch(aberta, (agora) => {
  if (!agora) tentouEntregar.value = false
})

/* ------------------------------------------------------------------------------ o que mostra */

function quando(instante: string | null) {
  if (!instante) return ''
  const { dia, hora } = diaEHoraDaClinica(instante)
  return t('lgpd.pedidos.diaEHora', { dia: rotulos.dia(dia), hora })
}

const prazo = computed(() =>
  pedido.value && emAberto.value ? rotulos.prazo(pedido.value, hoje.value) : null,
)

/**
 * O pacote ainda guardado e com baixadas sobrando. A API de dev manda `pacoteDisponivel: true` com as
 * 5 baixadas feitas (só olha a validade), e o clique dava 409 `EXPORTACAO_BAIXADAS_ESGOTADAS`: a
 * conta das baixadas também decide.
 */
const pacoteNaMao = computed(() => {
  const item = pedido.value
  return Boolean(item && item.pacoteDisponivel && item.baixadas < item.baixadasMaximo)
})

/** O pacote que dá para baixar: pronto ou entregue, ainda dentro dos 7 dias e das 5 baixadas. */
const podeBaixar = computed(() => {
  const item = pedido.value
  return Boolean(
    item && pacoteNaMao.value && (item.status === 'PRONTO' || item.status === 'ENTREGUE'),
  )
})

const pacoteSumiu = computed(() => pedido.value?.status === 'PRONTO' && !pacoteNaMao.value)

const contaDoPacote = computed(() => {
  const item = pedido.value
  if (!item) return ''
  return [
    t('lgpd.pedidos.pacote.baixadas', { n: item.baixadas, max: item.baixadasMaximo }),
    item.expiraEm ? t('lgpd.pedidos.pacote.expira', { quando: quando(item.expiraEm) }) : '',
  ]
    .filter(Boolean)
    .join(' · ')
})

const opcoesDaEntrega = computed(() =>
  CANAIS_DA_ENTREGA.map((valor) => ({ valor, rotulo: rotulos.canalDaEntrega(valor) })),
)

const tamanhoDoMotivo = computed(() => [...motivoDaRecusa.value.trim()].length)

const fatos = computed(() => {
  const item = pedido.value
  if (!item) return []
  const linhas: { rotulo: string; valor: string; tom?: string }[] = [
    { rotulo: t('lgpd.pedidos.fato.titular'), valor: item.clienteNome ?? '' },
    { rotulo: t('lgpd.pedidos.fato.canal'), valor: rotulos.canalDoPedido(item.canalDoPedido) },
    { rotulo: t('lgpd.pedidos.fato.motivo'), valor: item.motivo },
    { rotulo: t('lgpd.pedidos.fato.recebido'), valor: quando(item.recebidoEm) },
    {
      rotulo: t('lgpd.pedidos.fato.identidade'),
      valor: item.identidadeConferida ? t('lgpd.pedidos.fato.identidadeConferida') : '',
    },
  ]
  if (emAberto.value) {
    linhas.push({
      rotulo: t('lgpd.pedidos.fato.prazo'),
      valor: item.vencido
        ? t('lgpd.pedidos.prazo.venceu', { dia: rotulos.dia(item.venceEm) })
        : t('lgpd.pedidos.fato.venceEm', { dia: rotulos.dia(item.venceEm) }),
      tom: item.vencido ? 'risco' : undefined,
    })
  }
  if (item.entregueEm) {
    linhas.push({
      rotulo: t('lgpd.pedidos.fato.entregue'),
      valor: [
        quando(item.entregueEm),
        item.canalDaEntrega ? rotulos.canalDaEntrega(item.canalDaEntrega) : '',
      ]
        .filter(Boolean)
        .join(' · '),
    })
  }
  if (item.recusadoEm) {
    linhas.push({ rotulo: t('lgpd.pedidos.fato.recusado'), valor: quando(item.recusadoEm) })
  }
  if (item.motivoRecusa) {
    linhas.push({ rotulo: t('lgpd.pedidos.fato.motivoRecusa'), valor: item.motivoRecusa })
  }
  if (item.encerradoNaExclusaoEm) {
    linhas.push({
      rotulo: t('lgpd.pedidos.fato.encerrado'),
      valor: quando(item.encerradoNaExclusaoEm),
    })
  }
  return linhas.filter((linha) => linha.valor)
})
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="pedido?.clienteNome || t('lgpd.pedidos.novo.titulo')"
    icone="ph ph-file-lock"
    largura="34rem"
    @fechou="emit('fechou')"
  >
    <div v-if="pedido" class="eg pt">
      <p v-if="recadoVisivel && modo === 'ver'" class="eg__aviso pt__recado" role="status">
        <i class="ph ph-check-circle" aria-hidden="true" />
        <span>{{ recadoVisivel }}</span>
      </p>

      <p class="pt__estado">
        <span
          class="ui-selo"
          :class="{
            'ui-selo--ok': pedido.status === 'ENTREGUE',
            'ui-selo--contorno': emAberto,
          }"
          >{{ rotulos.statusDoPedido(pedido.status) }}</span
        >
        <span v-if="prazo" class="ui-selo" :class="prazo.tom ? `ui-selo--${prazo.tom}` : ''">{{
          prazo.texto
        }}</span>
      </p>

      <!-- Registrar a entrega: como o pacote chegou ao titular. -->
      <template v-if="modo === 'entregar'">
        <p class="eg__aviso pt__ler">
          <i class="ph ph-book-open-text" aria-hidden="true" />
          <span>{{ t('lgpd.pedidos.pacote.lerAntes') }}</span>
        </p>
        <section class="eg__secao">
          <span id="pt-canal-rotulo" class="eg__rotulo">{{
            t('lgpd.pedidos.entrega.titulo')
          }}</span>
          <SelectButton
            v-model="canalDaEntrega"
            :options="opcoesDaEntrega"
            option-label="rotulo"
            option-value="valor"
            :disabled="ocupado"
            :invalid="tentouEntregar && !canalDaEntrega"
            aria-labelledby="pt-canal-rotulo"
          />
          <small v-if="tentouEntregar && !canalDaEntrega" class="eg__invalido">{{
            t('lgpd.pedidos.entrega.canalObrigatorio')
          }}</small>
        </section>
      </template>

      <!-- Recusar: o motivo vai no pedido (20 a 1000 caracteres). -->
      <section v-else-if="modo === 'recusar'" class="eg__secao">
        <label class="eg__rotulo" for="pt-motivo-recusa">{{
          t('lgpd.pedidos.recusa.motivo')
        }}</label>
        <Textarea
          id="pt-motivo-recusa"
          v-model="motivoDaRecusa"
          rows="4"
          auto-resize
          :maxlength="MOTIVO_DA_RECUSA_MAX"
          :invalid="codigoDoErro === 'EXPORTACAO_MOTIVO_RECUSA'"
          :disabled="ocupado"
          aria-describedby="pt-motivo-recusa-dica"
        />
        <small id="pt-motivo-recusa-dica" class="eg__dica pt__contagem">
          <span>{{
            t('lgpd.pedidos.recusa.dica', { min: MOTIVO_DA_RECUSA_MIN, max: MOTIVO_DA_RECUSA_MAX })
          }}</span>
          <span>{{ tamanhoDoMotivo }}/{{ MOTIVO_DA_RECUSA_MAX }}</span>
        </small>
      </section>

      <template v-else>
        <!-- O pacote: gerando, pronto para baixar, ou expirado/esgotado. -->
        <div v-if="pedido.status === 'GERANDO'" class="pt__pacote" role="status">
          <i class="ph ph-circle-notch ph-spin pt__pacote-icone pt__girando" aria-hidden="true" />
          <span class="pt__pacote-texto">
            <strong>{{ t('lgpd.pedidos.pacote.gerando') }}</strong>
            <small class="eg__dica">{{ t('lgpd.pedidos.pacote.gerandoDica') }}</small>
          </span>
          <Button
            v-if="releituraParou"
            type="button"
            size="small"
            severity="secondary"
            outlined
            :label="t('lgpd.tentarDeNovo')"
            @click="voltarAReler"
          />
        </div>

        <div v-else-if="podeBaixar" class="pt__pacote">
          <i class="ph ph-file-zip pt__pacote-icone" aria-hidden="true" />
          <span class="pt__pacote-texto">
            <strong>{{
              t(
                pedido.status === 'ENTREGUE'
                  ? 'lgpd.pedidos.pacote.guardado'
                  : 'lgpd.pedidos.pacote.pronto',
              )
            }}</strong>
            <small class="eg__dica">{{ contaDoPacote }}</small>
          </span>
          <Button
            type="button"
            size="small"
            icon="ph ph-download-simple"
            :label="t('lgpd.pedidos.pacote.baixar')"
            :loading="baixando"
            :disabled="ocupado"
            @click="baixar"
          />
        </div>

        <div v-else-if="pacoteSumiu" class="pt__pacote">
          <i class="ph ph-clock-countdown pt__pacote-icone" aria-hidden="true" />
          <span class="pt__pacote-texto">
            <strong>{{ t('lgpd.pedidos.pacote.indisponivel') }}</strong>
            <small class="eg__dica">{{ t('lgpd.pedidos.pacote.indisponivelDica') }}</small>
          </span>
          <Button
            type="button"
            size="small"
            icon="ph ph-arrows-clockwise"
            :label="t('lgpd.pedidos.pacote.gerarDeNovo')"
            :loading="acao === 'gerar'"
            :disabled="ocupado"
            @click="gerar"
          />
        </div>

        <CriticosSemContato
          v-if="criticos"
          quando="EXPORTACAO"
          :resultados="criticos.resultados"
          :resultado-ids="criticos.resultadoIds"
        />
        <CriticosSemContato
          v-else-if="pedido.status === 'ABERTO' && pedido.geracaoErro === 'CRITICO_SEM_CONTATO'"
          quando="EXPORTACAO"
        />
        <p
          v-else-if="pedido.status === 'ABERTO' && pedido.geracaoErro"
          class="eg__erro"
          role="alert"
        >
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ t('lgpd.pedidos.pacote.geracaoErro') }}</span>
        </p>

        <p v-if="pedido.status === 'PRONTO' && pacoteNaMao" class="eg__aviso pt__ler">
          <i class="ph ph-book-open-text" aria-hidden="true" />
          <span>{{ t('lgpd.pedidos.pacote.lerAntes') }}</span>
        </p>

        <dl class="pt__fatos">
          <div v-for="fato in fatos" :key="fato.rotulo" class="pt__fato">
            <dt>{{ fato.rotulo }}</dt>
            <dd :class="fato.tom ? `pt__fato--${fato.tom}` : ''">{{ fato.valor }}</dd>
          </div>
        </dl>

        <p v-if="pedido.status === 'ENCERRADO_NA_EXCLUSAO'" class="eg__dica">
          {{ t('lgpd.pedidos.encerradoNaExclusao') }}
        </p>
      </template>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </div>

    <template #pe>
      <template v-if="modo === 'entregar'">
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('cadastro.voltar')"
          :disabled="ocupado"
          @click="voltar"
        />
        <Button
          type="button"
          icon="ph ph-hand-arrow-up"
          :label="t('lgpd.pedidos.entrega.confirmar')"
          :loading="acao === 'entregar'"
          @click="entregar"
        />
      </template>

      <template v-else-if="modo === 'recusar'">
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('cadastro.voltar')"
          :disabled="ocupado"
          @click="voltar"
        />
        <Button
          type="button"
          severity="danger"
          icon="ph ph-x-circle"
          :label="t('lgpd.pedidos.recusa.confirmar')"
          :loading="acao === 'recusar'"
          @click="recusar"
        />
      </template>

      <template v-else-if="pedido?.status === 'ABERTO'">
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('lgpd.pedidos.acao.recusar')"
          :disabled="ocupado"
          @click="abrirRecusa"
        />
        <Button
          type="button"
          icon="ph ph-file-zip"
          :label="
            pedido.geracaoErro
              ? t('lgpd.pedidos.pacote.gerarDeNovo')
              : t('lgpd.pedidos.pacote.gerar')
          "
          :loading="acao === 'gerar'"
          :disabled="ocupado"
          @click="gerar"
        />
      </template>

      <template v-else-if="pedido?.status === 'PRONTO'">
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('lgpd.pedidos.acao.recusar')"
          :disabled="ocupado"
          @click="abrirRecusa"
        />
        <Button
          type="button"
          icon="ph ph-hand-arrow-up"
          :label="t('lgpd.pedidos.acao.entregar')"
          :disabled="ocupado"
          @click="abrirEntrega"
        />
      </template>

      <Button
        v-else
        type="button"
        severity="secondary"
        outlined
        :label="t('cadastro.fechar')"
        @click="aberta = false"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.pt__recado i {
  color: var(--ok-tinta);
}

.pt__estado {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
}

/* O pacote numa linha só: o que é, a conta, e a ação dele. */
.pt__pacote {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
  padding: 12px 0;
  border-top: 1px solid var(--linha);
  border-bottom: 1px solid var(--linha);
}

.pt__pacote-icone {
  color: var(--tinta-2);
  font-size: 22px;
}

.pt__pacote-texto {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 12rem;
  color: var(--tinta);
  font-size: 14px;
}

.pt__pacote-texto strong {
  font-weight: 600;
}

.pt__ler i {
  color: var(--tinta-2);
}

.pt__contagem {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.pt__contagem span:last-child {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.pt__fatos {
  display: grid;
  margin: 0;
}

.pt__fato {
  display: grid;
  grid-template-columns: minmax(8rem, 11rem) 1fr;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--linha);
  font-size: 14px;
  line-height: 1.45;
}

.pt__fato:first-child {
  padding-top: 0;
}

.pt__fato dt {
  color: var(--tinta-2);
}

.pt__fato dd {
  margin: 0;
  color: var(--tinta);
  overflow-wrap: anywhere;
  white-space: pre-line;
}

.pt__fato dd.pt__fato--risco {
  color: var(--risco-tinta);
  font-weight: 600;
}
</style>
