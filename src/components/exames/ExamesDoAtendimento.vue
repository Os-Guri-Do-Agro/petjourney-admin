<script setup lang="ts">
/**
 * Os exames do atendimento (PJ-P5V8I0; guia `exames-estruturados.md`): os pedidos, cada um com os
 * exames e o estado do resultado. Daqui se pede, se registra a coleta, se cancela e se digita o
 * resultado (na gaveta do resultado).
 *
 * Pedir vale no rascunho e no finalizado (o pedido fica fora do registro assinado); no anulado, não.
 * O pedido sobe a versão do rascunho: depois dele, a tela relê o atendimento (`mudou`).
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import Menu from 'primevue/menu'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { invalidarPendenciasDoPortal } from '@/composables/usePendenciasDoPortal'
import type { Atendimento } from '@/service/parceiro/atendimentos-service'
import {
  cancelarPedido,
  dataDoDia,
  diaIso,
  lerErroDoExame,
  MOTIVO_DO_CANCELAMENTO_MAX,
  MOTIVO_DO_CANCELAMENTO_MIN,
  pedidosDoAtendimento,
  pedidoTemResultadoFinal,
  registrarColeta,
  resultadoAberto,
  type ExameDoPedido,
  type PedidoDeExame,
} from '@/service/parceiro/exames-service'

import PedirExamesGaveta from './PedirExamesGaveta.vue'
import ResultadoDoExameGaveta from './ResultadoDoExameGaveta.vue'
import { usePedidosNaTela } from './usePedidosNaTela'

const props = defineProps<{
  atendimento: Atendimento
  esperarGravar: () => Promise<unknown>
}>()
const emit = defineEmits<{ mudou: [] }>()

const { t } = useI18n()
const toast = useToast()
const rotulos = useRotulosDoCadastro()
const { store, parceiroQuery } = useParceiroPortal()
const naTela = usePedidosNaTela()

const clinicaEscreve = computed(() => Boolean(store.modulo('CLINICA')?.podeEscrever))
const podeEscrever = computed(
  () => clinicaEscreve.value && store.temPermissao('prontuario.escrever'),
)
const anulado = computed(() => props.atendimento.status === 'ANULADO')
const podePedir = computed(() => podeEscrever.value && !anulado.value)

const pedidos = ref<PedidoDeExame[]>([])
const carregando = ref(false)
const lido = ref(false)
const erro = ref('')

async function carregar() {
  carregando.value = true
  erro.value = ''
  try {
    pedidos.value = (await pedidosDoAtendimento(props.atendimento.id, parceiroQuery())).itens
    lido.value = true
  } catch (err) {
    erro.value = lerErroDoExame(err, t('exames.erroAoCarregar')).mensagem
  } finally {
    carregando.value = false
  }
}

onMounted(carregar)
watch(
  () => props.atendimento.id,
  () => void carregar(),
)

/* ------------------------------------------------------------------------------ pedir */

const pedirAberto = ref(false)

function pedido(novo: PedidoDeExame) {
  pedidos.value = [novo, ...pedidos.value.filter((item) => item.id !== novo.id)]
  toast.add({
    severity: 'success',
    summary: novo.documentoClinicoId
      ? t('exames.pedir.feitoComDocumento')
      : t('exames.pedir.feito'),
    life: 4000,
  })
  invalidarPendenciasDoPortal()
  emit('mudou')
}

/* ------------------------------------------------------------------------------ coleta */

const coletaAberta = ref(false)
const naColeta = ref<PedidoDeExame | null>(null)
const diaDaColeta = ref<Date | null>(null)
const registrando = ref(false)
const erroDaColeta = ref('')
const hoje = new Date()

function abrirColeta(alvo: PedidoDeExame) {
  naColeta.value = alvo
  diaDaColeta.value = dataDoDia(alvo.coletadoEm) ?? new Date()
  erroDaColeta.value = ''
  coletaAberta.value = true
}

function trocar(novo: PedidoDeExame) {
  pedidos.value = pedidos.value.map((item) => (item.id === novo.id ? novo : item))
}

async function confirmarColeta() {
  const alvo = naColeta.value
  if (!alvo || !diaDaColeta.value) return
  registrando.value = true
  erroDaColeta.value = ''
  try {
    trocar(
      await registrarColeta(alvo.id, { coletadoEm: diaIso(diaDaColeta.value) }, parceiroQuery()),
    )
    coletaAberta.value = false
    toast.add({ severity: 'success', summary: t('exames.coleta.feita'), life: 3000 })
    invalidarPendenciasDoPortal()
  } catch (err) {
    const lido = lerErroDoExame(err, t('exames.coleta.erro'))
    erroDaColeta.value = lido.mensagem
    if (lido.codigo === 'EXAME_PEDIDO_CANCELADO') void carregar()
  } finally {
    registrando.value = false
  }
}

/* ---------------------------------------------------------------------------- cancelar */

const cancelarAberto = ref(false)
const noCancelar = ref<PedidoDeExame | null>(null)
const motivo = ref('')
const cancelando = ref(false)
const erroDoCancelar = ref('')

function abrirCancelar(alvo: PedidoDeExame) {
  noCancelar.value = alvo
  motivo.value = ''
  erroDoCancelar.value = ''
  cancelarAberto.value = true
}

async function confirmarCancelar() {
  const alvo = noCancelar.value
  if (!alvo) return
  if (motivo.value.trim().length < MOTIVO_DO_CANCELAMENTO_MIN) {
    erroDoCancelar.value = t('exames.cancelar.motivoCurto', { min: MOTIVO_DO_CANCELAMENTO_MIN })
    return
  }
  cancelando.value = true
  erroDoCancelar.value = ''
  try {
    trocar(await cancelarPedido(alvo.id, motivo.value.trim(), parceiroQuery()))
    cancelarAberto.value = false
    toast.add({ severity: 'success', summary: t('exames.cancelar.feito'), life: 3000 })
    invalidarPendenciasDoPortal()
  } catch (err) {
    const lido = lerErroDoExame(err, t('exames.cancelar.erro'))
    erroDoCancelar.value = lido.mensagem
    if (lido.codigo === 'EXAME_PEDIDO_COM_RESULTADO' || lido.codigo === 'EXAME_PEDIDO_CANCELADO') {
      void carregar()
    }
  } finally {
    cancelando.value = false
  }
}

/* --------------------------------------------------------------------------- resultado */

const gavetaDoResultado = ref(false)
const noResultado = ref<{ pedido: PedidoDeExame; exame: ExameDoPedido } | null>(null)

function abrirResultado(alvo: PedidoDeExame, exame: ExameDoPedido) {
  noResultado.value = { pedido: alvo, exame }
  gavetaDoResultado.value = true
}

async function resultadoSalvo() {
  await carregar()
  /* A gaveta continua aberta: o exame dela passa a apontar o resultado gravado. */
  const atual = noResultado.value
  if (!atual) return
  const pedidoNovo = pedidos.value.find((item) => item.id === atual.pedido.id)
  const exameNovo = pedidoNovo?.exames.find((item) => item.id === atual.exame.id)
  if (pedidoNovo && exameNovo) noResultado.value = { pedido: pedidoNovo, exame: exameNovo }
  invalidarPendenciasDoPortal()
}

/* ------------------------------------------------------------------------------ a lista */

const menu = ref<InstanceType<typeof Menu> | null>(null)
const itensDoMenu = ref<{ label: string; icon: string; command: () => void }[]>([])

function abrirMenu(evento: Event, alvo: PedidoDeExame) {
  itensDoMenu.value = [
    {
      label: t('exames.cancelar.acao'),
      icon: 'ph ph-x-circle',
      command: () => abrirCancelar(alvo),
    },
  ]
  menu.value?.toggle(evento)
}

function podeColetar(alvo: PedidoDeExame) {
  return podeEscrever.value && alvo.status === 'SOLICITADO'
}

function podeCancelar(alvo: PedidoDeExame) {
  return (
    podeEscrever.value &&
    (alvo.status === 'SOLICITADO' || alvo.status === 'COLETADO') &&
    !pedidoTemResultadoFinal(alvo)
  )
}

function acaoDoExame(alvo: PedidoDeExame, exame: ExameDoPedido) {
  if (podeEscrever.value && alvo.status !== 'CANCELADO' && resultadoAberto(exame)) {
    return exame.resultado
      ? { rotulo: t('exames.resultado.continuar'), icone: 'ph ph-pencil-simple', cheio: false }
      : {
          rotulo: t('exames.resultado.digitar'),
          icone: 'ph ph-keyboard',
          /* Cheio só quando é o próximo passo: coletado, esperando resultado. */
          cheio: alvo.status === 'COLETADO',
        }
  }
  return exame.resultado
    ? { rotulo: t('exames.resultado.ver'), icone: 'ph ph-eye', cheio: false }
    : null
}
</script>

<template>
  <section class="ui-folha ui-cartao ea" aria-labelledby="ea-titulo" :aria-busy="carregando">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-flask" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="ea-titulo" class="ui-cartao__titulo">{{ t('exames.titulo') }}</h2>
        <p class="ui-cartao__descricao">{{ t('exames.descricao') }}</p>
      </span>
      <Button
        v-if="podePedir"
        type="button"
        size="small"
        icon="ph ph-plus"
        :label="t('exames.pedir.acao')"
        data-pedir-exames
        @click="pedirAberto = true"
      />
    </header>

    <p v-if="erro" class="ea__nota ea__erro" role="alert">
      {{ erro }}
      <Button
        type="button"
        size="small"
        severity="secondary"
        outlined
        :label="t('exames.tentarDeNovo')"
        @click="carregar"
      />
    </p>
    <p v-else-if="carregando && !lido" class="ea__nota" role="status">
      {{ t('exames.carregando') }}
    </p>

    <div v-else-if="lido && !pedidos.length" class="ea__vazio">
      <p class="ea__nota">
        {{ podePedir ? t('exames.vazio') : t('exames.vazioSemPedir') }}
      </p>
    </div>

    <ol v-else class="ea__pedidos">
      <li v-for="item in pedidos" :key="item.id" class="ea__pedido" :data-pedido="item.id">
        <div class="ea__cabeca">
          <span class="ea__titulos">
            <strong class="ea__titulo">
              {{ t('exames.pedidoDe', { dia: rotulos.data(item.solicitadoEm) }) }}
              <span class="ui-selo" :class="naTela.tomDoPedido(item)">
                {{ naTela.estadoDoPedido(item) }}
              </span>
              <span v-if="item.urgente" class="ui-selo ui-selo--risco">
                <i class="ph ph-lightning" aria-hidden="true" />
                {{ t('exames.urgente') }}
              </span>
            </strong>
            <span class="ea__meta">{{ naTela.metaDoPedido(item) }}</span>
            <span v-if="item.indicacao" class="ea__indicacao">
              {{ t('exames.indicacaoNaLinha', { texto: item.indicacao }) }}
            </span>
            <span
              v-if="item.status === 'CANCELADO' && item.motivoCancelamento"
              class="ea__indicacao"
            >
              {{ t('exames.motivoNaLinha', { texto: item.motivoCancelamento }) }}
            </span>
          </span>
          <span class="ea__acoes">
            <Button
              v-if="podeColetar(item)"
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-drop"
              :label="t('exames.coleta.acao')"
              @click="abrirColeta(item)"
            />
            <Button
              v-if="podeCancelar(item)"
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-dots-three"
              :aria-label="t('exames.maisDoPedido')"
              aria-haspopup="menu"
              @click="abrirMenu($event, item)"
            />
          </span>
        </div>

        <ul class="ui-lista ea__exames">
          <li v-for="exame in item.exames" :key="exame.id">
            <div
              class="ui-linha ea__exame"
              :class="{ 'ea__exame--cancelado': item.status === 'CANCELADO' }"
            >
              <i class="ph ph-test-tube ea__icone" aria-hidden="true" />
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo">{{ exame.nome }}</strong>
                <span class="ui-linha__meta">{{ naTela.metaDoExame(exame) }}</span>
              </span>
              <span class="ui-linha__fim ea__fim">
                <span
                  v-for="selo in naTela.selosDoExame(exame, item.status)"
                  :key="selo.texto"
                  class="ui-selo"
                  :class="selo.tom ? `ui-selo--${selo.tom}` : 'ui-selo--contorno'"
                >
                  <i v-if="selo.icone" :class="selo.icone" aria-hidden="true" />
                  {{ selo.texto }}
                </span>
                <Button
                  v-if="acaoDoExame(item, exame)"
                  type="button"
                  size="small"
                  :severity="acaoDoExame(item, exame)!.cheio ? undefined : 'secondary'"
                  :outlined="!acaoDoExame(item, exame)!.cheio"
                  :icon="acaoDoExame(item, exame)!.icone"
                  :label="acaoDoExame(item, exame)!.rotulo"
                  :data-exame="exame.id"
                  @click="abrirResultado(item, exame)"
                />
              </span>
            </div>
          </li>
        </ul>
      </li>
    </ol>

    <Menu ref="menu" :model="itensDoMenu" popup />

    <PedirExamesGaveta
      v-model:visible="pedirAberto"
      :atendimento-id="atendimento.id"
      :esperar-gravar="esperarGravar"
      @pedido="pedido"
    />

    <ResultadoDoExameGaveta
      v-model:visible="gavetaDoResultado"
      :pedido="noResultado?.pedido ?? null"
      :exame="noResultado?.exame ?? null"
      :paciente-id="atendimento.paciente.id"
      :atendimento-id="atendimento.id"
      :pode-escrever="podeEscrever"
      @salvo="resultadoSalvo"
      @recarregar="carregar"
    />

    <CadastroGaveta
      v-model:visible="coletaAberta"
      :titulo="t('exames.coleta.titulo')"
      icone="ph ph-drop"
    >
      <form id="coleta-exame" class="eg" novalidate @submit.prevent="confirmarColeta">
        <p class="eg__dica">
          {{
            t('exames.coleta.dica', {
              exames: naColeta?.exames.map((e) => e.nome).join(', ') ?? '',
            })
          }}
        </p>
        <section class="eg__secao">
          <span id="coleta-dia" class="eg__rotulo">{{ t('exames.coleta.dia') }}</span>
          <DatePicker
            v-model="diaDaColeta"
            inline
            :max-date="hoje"
            aria-labelledby="coleta-dia"
            :disabled="registrando"
          />
        </section>
        <p v-if="erroDaColeta" class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroDaColeta }}</span>
        </p>
      </form>
      <template #pe>
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('cadastro.cancelar')"
          :disabled="registrando"
          @click="coletaAberta = false"
        />
        <Button
          type="submit"
          form="coleta-exame"
          icon="ph ph-check"
          :label="t('exames.coleta.confirmar')"
          :loading="registrando"
          :disabled="!diaDaColeta"
        />
      </template>
    </CadastroGaveta>

    <CadastroGaveta
      v-model:visible="cancelarAberto"
      :titulo="t('exames.cancelar.titulo')"
      icone="ph ph-x-circle"
    >
      <form id="cancelar-pedido" class="eg" novalidate @submit.prevent="confirmarCancelar">
        <p class="eg__dica">
          {{
            t('exames.cancelar.dica', {
              exames: noCancelar?.exames.map((e) => e.nome).join(', ') ?? '',
            })
          }}
        </p>
        <section class="eg__secao">
          <label class="eg__rotulo" for="cancelar-motivo">{{ t('exames.cancelar.motivo') }}</label>
          <Textarea
            id="cancelar-motivo"
            v-model="motivo"
            rows="3"
            auto-resize
            :maxlength="MOTIVO_DO_CANCELAMENTO_MAX"
            :disabled="cancelando"
          />
        </section>
        <p v-if="erroDoCancelar" class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroDoCancelar }}</span>
        </p>
      </form>
      <template #pe>
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('exames.voltar')"
          :disabled="cancelando"
          @click="cancelarAberto = false"
        />
        <Button
          type="submit"
          form="cancelar-pedido"
          severity="danger"
          icon="ph ph-x-circle"
          :label="t('exames.cancelar.confirmar')"
          :loading="cancelando"
        />
      </template>
    </CadastroGaveta>
  </section>
</template>

<style scoped>
.ea__nota {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.ea__erro {
  color: var(--risco-tinta);
}

/*
 * O ritmo da caixa (20/12/2026, "o espaçamento está incorreto entre a barra e o botão e demais
 * itens"): o que vem depois do fio do título fica a 14 px dele, como nas caixas da ficha; o primeiro
 * pedido encostava no fio. O fio entre dois pedidos segue o mesmo passo, uns 16 px até o texto em
 * cima e embaixo.
 */
.ea > header + * {
  margin-top: 14px;
}

.ea__pedidos {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ea__pedido {
  display: grid;
  gap: 4px;
  padding-block: 14px 6px;
}

.ea__pedido:first-child {
  padding-top: 0;
}

.ea__pedido:last-child {
  padding-bottom: 0;
}

.ea__pedido + .ea__pedido {
  border-top: 1px solid var(--app-regua, var(--linha));
}

/*
 * O cabeçalho do pedido no mesmo recuo das linhas dos exames (o da linha do app, 10 px), para o
 * texto e os botões dos dois alinharem nas duas pontas; os botões no meio do bloco de texto.
 */
.ea__cabeca {
  display: flex;
  min-height: 40px;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  padding-inline: 10px;
}

.ea__titulos {
  display: grid;
  gap: 3px;
  min-width: 0;
  flex: 1 1 18rem;
}

.ea__titulo {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 650;
}

.ea__meta,
.ea__indicacao {
  color: var(--tinta-2);
  font-size: 13px;
}

.ea__indicacao {
  overflow-wrap: anywhere;
  white-space: pre-line;
}

.ea__acoes {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

/*
 * Os exames são filhos do pedido: o ícone fica na coluna do título do pedido e o nome do exame
 * começa depois dele, um recuo que vem do desenho e não de uma margem solta. O fio entre dois exames
 * começa no texto, e o fio inteiro fica para separar um pedido do outro.
 */
.ea .ea__exames > li + li {
  position: relative;
  border-top: 0;
}

.ea .ea__exames > li + li::before {
  position: absolute;
  top: 0;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
  content: '';
  inset-inline: 42px 0;
}

.ea .ea__exame.ui-linha {
  min-height: 52px;
  gap: 12px;
  padding: 10px;
}

.ea__icone {
  flex: none;
  width: 20px;
  color: var(--tinta-2);
  font-size: 20px;
}

.ea__fim {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.ea__exame--cancelado .ui-linha__titulo {
  color: var(--tinta-2);
  text-decoration: line-through;
}
</style>
