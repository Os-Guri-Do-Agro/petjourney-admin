<script setup lang="ts">
/**
 * O plano de acompanhamento de um paciente (PJ-7I6JYD; guia `plano-cronico.md`, "Plano" e
 * "Passos"), em `/clinica/planos/:planoId`.
 *
 * Os passos em ordem, cada um com a data-alvo, o prazo (a tolerância) e a situação que a API já
 * calcula no dia da clínica. O plano nasce em rascunho: "Ativar plano" faz os passos valerem. Ativo,
 * cada passo aberto se conclui (a pesagem com o peso, a reavaliação com a decisão) ou se dispensa
 * com o motivo; o fechado se reabre até `reabrirAte`. O plano pausa (sem lembretes) e retoma com
 * todas as datas confirmadas, ou se cancela com motivo. Quando todos os passos fecham, a API
 * conclui o plano sozinha.
 *
 * O plano concluído com um passo aberto (`reativarPeloPassoId`: o atendimento que fechou o passo foi
 * anulado) mostra o aviso e "Reativar plano". Outra pessoa mexeu antes (409 `PLANO_ALTERADO`,
 * `PLANO_PASSO_JA_CONCLUIDO`): a frase da API e a tela relê.
 *
 * O retorno pendente se agenda pela agenda ou liga um horário que já está nela (PJ-JX6DQV,
 * `agenda.escrever`); o exame de controle se pede no atendimento (o pedido com os exames do passo
 * liga sozinho) ou liga um pedido à mão. Os dois fecham sozinhos: o "Concluir" à mão vai para o menu.
 *
 * Ler pede `prontuario.ler`; mexer, `prontuario.escrever` com o CRMV conferido.
 */
import Button from 'primevue/button'
import Menu from 'primevue/menu'
import type { MenuItem } from 'primevue/menuitem'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRouter } from 'vue-router'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import UiPagina from '@/components/ui/UiPagina.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { invalidarPendenciasDoPortal } from '@/composables/usePendenciasDoPortal'
import { ApiError } from '@/service/api'
import type { MutacaoDaAgendaDto } from '@/service/contrato/openapi'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import { listarTipos, type TipoDeAtendimento } from '@/service/parceiro/agenda-config-service'
import { abrirAvulso, obterAtendimento } from '@/service/parceiro/atendimentos-service'
import { obterPaciente, type Paciente } from '@/service/parceiro/pacientes-service'
import { listarProfissionais, type Profissional } from '@/service/parceiro/profissionais-service'
import {
  ativarPlano,
  obterPlano,
  passoAberto,
  pausarPlano,
  planoVivo,
  podeReabrir,
  reabrirPasso,
  somarDiasAoDia,
  type PassoDoPlano,
  type PassoNaAgenda,
  type PlanoDeAcompanhamento,
} from '@/service/parceiro/planos-service'

import AgendarPassoGaveta from './AgendarPassoGaveta.vue'
import CancelarPlanoGaveta from './CancelarPlanoGaveta.vue'
import ConcluirPassoGaveta from './ConcluirPassoGaveta.vue'
import HistoricoDoPlano from './HistoricoDoPlano.vue'
import LiberacaoDoPlano from './LiberacaoDoPlano.vue'
import LigarHorarioGaveta from './LigarHorarioGaveta.vue'
import LigarPedidoGaveta from './LigarPedidoGaveta.vue'
import type { PassoParaAgendar } from './passo-na-agenda'
import RetomarPlanoGaveta from './RetomarPlanoGaveta.vue'
import { ICONE_DO_KIND, TOM_DA_SITUACAO, useRotulosDoPlano } from './useRotulosDoPlano'

const props = defineProps<{ planoId: string }>()

const { t, locale } = useI18n()
const toast = useToast()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoPlano()

const podeEscrever = computed(
  () =>
    Boolean(store.modulo('CLINICA')?.podeEscrever) &&
    store.temPermissao('prontuario.escrever') &&
    !store.aguardaCrmv('prontuario.escrever'),
)

/** Liberar e retirar do app (PJ-BHCK89): `resumo.liberar`, o mesmo do resumo do atendimento. */
const podeLiberar = computed(
  () => Boolean(store.modulo('CLINICA')?.podeEscrever) && store.temPermissao('resumo.liberar'),
)

/** Agendar o retorno e ligar um horário (PJ-JX6DQV): `agenda.escrever`. */
const podeAgendar = computed(
  () => Boolean(store.modulo('CLINICA')?.podeEscrever) && store.temPermissao('agenda.escrever'),
)

/* ------------------------------------------------------------------------------- a leitura */

const plano = ref<PlanoDeAcompanhamento | null>(null)
const paciente = ref<Paciente | null>(null)
const carregando = ref(false)
const erro = ref('')
/** A reavaliação concluída com "Ajustar": abrir um atendimento para a nova receita. */
const avisoDeAjuste = ref(false)
/** O 409 `PLANO_JA_VIVO_DO_MODELO` traz o plano que já existe: a tela oferece abrir. */
const outroPlanoId = ref<string | null>(null)
let pedido = 0

async function carregar() {
  const meu = ++pedido
  carregando.value = true
  erro.value = ''
  try {
    const lido = await obterPlano(props.planoId, parceiroQuery())
    if (meu !== pedido) return
    /* O nome do paciente vem junto com o plano: o topo aparece inteiro de uma vez. */
    if (paciente.value?.id !== lido.pacienteId) {
      const doPlano = await obterPaciente(lido.pacienteId, parceiroQuery()).catch(() => null)
      if (meu !== pedido) return
      paciente.value = doPlano
    }
    plano.value = lido
  } catch (err) {
    if (meu !== pedido) return
    erro.value = lerErroDoCadastro(err, t('planoCronico.plano.erro')).mensagem
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

watch(
  () => props.planoId,
  () => {
    plano.value = null
    avisoDeAjuste.value = false
    outroPlanoId.value = null
    void carregar()
  },
  { immediate: true },
)

/* ------------------------------------------------------------------------------- o topo */

const titulo = computed(() => plano.value?.rotuloNoApp ?? t('planoCronico.plano.titulo'))

const resumo = computed(() => {
  const atual = plano.value
  if (!atual) return ''
  const quando = (iso: string | null) => (iso ? rotulos.diaDoInstante(iso, atual.hoje) : '')
  const estado =
    atual.status === 'ATIVO'
      ? t('planoCronico.plano.resumo.ATIVO', { data: quando(atual.ativadoEm) })
      : atual.status === 'CONCLUIDO' || atual.status === 'CANCELADO'
        ? t(`planoCronico.plano.resumo.${atual.status}`, { data: quando(atual.encerradoEm) })
        : t(`planoCronico.plano.resumo.${atual.status}`)

  return [paciente.value?.nome, estado].filter(Boolean).join(' · ')
})

const vivo = computed(() => (plano.value ? planoVivo(plano.value.status) : false))
const abertos = computed(() => plano.value?.passos.filter(passoAberto).length ?? 0)

/* ------------------------------------------------------------------------------- as ações */

const agindo = ref<string | null>(null)

const CONFLITOS = [
  'PLANO_ALTERADO',
  'PLANO_PASSO_JA_CONCLUIDO',
  'PLANO_REABERTURA_VENCIDA',
  'PLANO_ENCERRADO',
]

function aoConflito(mensagem: string) {
  toast.add({ severity: 'warn', summary: mensagem, life: 6000 })
  void carregar()
}

function tratarErro(err: unknown) {
  const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
  if (CONFLITOS.includes(lido.codigo)) {
    aoConflito(lido.mensagem)
    return
  }
  if (lido.codigo === 'PLANO_JA_VIVO_DO_MODELO' && err instanceof ApiError) {
    const id = err.detalhes.planoId
    outroPlanoId.value = typeof id === 'string' ? id : null
  }
  toast.add({ severity: 'error', summary: lido.mensagem, life: 7000 })
}

function aplicar(novo: PlanoDeAcompanhamento, aviso: string) {
  const antes = plano.value?.status
  plano.value = novo
  invalidarPendenciasDoPortal()
  const concluiuAgora = antes !== 'CONCLUIDO' && novo.status === 'CONCLUIDO'
  toast.add({
    severity: 'success',
    summary: concluiuAgora ? t('planoCronico.plano.concluidoSozinho') : aviso,
    life: 4000,
  })
}

async function agir(chave: string, acao: () => Promise<PlanoDeAcompanhamento>, aviso: string) {
  agindo.value = chave
  try {
    aplicar(await acao(), aviso)
  } catch (err) {
    tratarErro(err)
  } finally {
    agindo.value = null
  }
}

function ativar() {
  const atual = plano.value
  if (!atual) return
  void agir(
    'ativar',
    () => ativarPlano(atual.id, atual.versao, parceiroQuery()),
    t('planoCronico.plano.ativado'),
  )
}

function pausar() {
  const atual = plano.value
  if (!atual) return
  void agir(
    'pausar',
    () => pausarPlano(atual.id, atual.versao, parceiroQuery()),
    t('planoCronico.plano.pausado'),
  )
}

function reabrir(passo: PassoDoPlano) {
  outroPlanoId.value = null
  void agir(
    passo.id,
    () => reabrirPasso(passo.id, parceiroQuery()),
    t('planoCronico.passo.reaberto'),
  )
}

function reativar() {
  const passoId = plano.value?.reativarPeloPassoId
  if (!passoId) return
  outroPlanoId.value = null
  void agir(
    'reativar',
    () => reabrirPasso(passoId, parceiroQuery()),
    t('planoCronico.plano.reativado'),
  )
}

/* As gavetas: concluir ou dispensar um passo, retomar e cancelar o plano. */
const passoEmAcao = ref<PassoDoPlano | null>(null)
const modoDoPasso = ref<'concluir' | 'dispensar'>('concluir')
const gavetaDoPasso = ref(false)
const retomando = ref(false)
const cancelando = ref(false)

function abrirPasso(passo: PassoDoPlano, modo: 'concluir' | 'dispensar') {
  passoEmAcao.value = passo
  modoDoPasso.value = modo
  gavetaDoPasso.value = true
}

function aoFecharPasso(novo: PlanoDeAcompanhamento, aviso: 'ABRIR_ATENDIMENTO' | null) {
  if (aviso === 'ABRIR_ATENDIMENTO') avisoDeAjuste.value = true
  aplicar(
    novo,
    modoDoPasso.value === 'dispensar'
      ? t('planoCronico.passo.dispensado')
      : t('planoCronico.passo.concluido'),
  )
}

/* O menu "Mais ações": do plano (cancelar) ou de um passo (dispensar). */
const menuDoPlano = ref<InstanceType<typeof Menu> | null>(null)
const menuDoPasso = ref<InstanceType<typeof Menu> | null>(null)
const passoDoMenu = ref<PassoDoPlano | null>(null)

const itensDoPlano = computed<MenuItem[]>(() => [
  {
    label: t('planoCronico.plano.cancelar'),
    icon: 'ph ph-x-circle',
    command: () => (cancelando.value = true),
  },
])

const itensDoPasso = computed<MenuItem[]>(() => {
  const passo = passoDoMenu.value
  if (!passo) return []
  const itens: MenuItem[] = []
  if (esperaAgenda(passo)) {
    itens.push({
      label: t('planoCronico.agenda.ligar'),
      icon: 'ph ph-link',
      command: () => void abrirNaAgenda(passo, 'ligar'),
    })
  }
  if (esperaPedido(passo)) {
    itens.push({
      label: t('planoCronico.agenda.ligarPedido'),
      icon: 'ph ph-link',
      command: () => abrirLigarPedido(passo),
    })
  }
  /* O retorno e o exame fecham sozinhos: o "Concluir" à mão continua valendo, no menu. */
  if (acaoPrincipal(passo) !== 'concluir') {
    itens.push({
      label: t('planoCronico.passo.concluir'),
      icon: 'ph ph-check',
      command: () => abrirPasso(passo, 'concluir'),
    })
  }
  itens.push({
    label: t('planoCronico.passo.dispensar'),
    icon: 'ph ph-minus-circle',
    command: () => abrirPasso(passo, 'dispensar'),
  })
  return itens
})

function abrirMenuDoPasso(evento: Event, passo: PassoDoPlano) {
  passoDoMenu.value = passo
  menuDoPasso.value?.toggle(evento)
}

/* -------------------------------------------------------------------------------- os passos */

/** Concluir e dispensar valem com o plano ativo ou pausado (no rascunho, a API recusa). */
const passosMexem = computed(
  () =>
    podeEscrever.value && (plano.value?.status === 'ATIVO' || plano.value?.status === 'PAUSADO'),
)

/* ------------------------------------------------- a agenda e o pedido de exame (PJ-JX6DQV) */

/** O retorno pendente com data: agendar ou ligar um horário. */
function esperaAgenda(passo: PassoDoPlano) {
  return (
    podeAgendar.value &&
    passo.kind === 'RETORNO' &&
    passo.status === 'PENDENTE' &&
    Boolean(passo.dataAlvo)
  )
}

/** O exame de controle pendente: ligar um pedido (desde o início do plano). */
function esperaPedido(passo: PassoDoPlano) {
  return passo.kind === 'EXAME_DE_CONTROLE' && passo.status === 'PENDENTE'
}

/**
 * Pedir no atendimento só liga sozinho dentro do período do passo (de 7 dias antes da data-alvo em
 * diante): antes disso, o pedido de hoje não serve a este passo e o botão não aparece.
 */
function pedirAgora(passo: PassoDoPlano) {
  const hoje = plano.value?.hoje
  return (
    esperaPedido(passo) &&
    Boolean(passo.dataAlvo && hoje && hoje >= somarDiasAoDia(passo.dataAlvo, -7))
  )
}

/** O botão à vista no passo aberto: agendar o retorno, pedir o exame ou concluir à mão. */
function acaoPrincipal(passo: PassoDoPlano): 'agendar' | 'pedir' | 'concluir' {
  if (esperaAgenda(passo)) return 'agendar'
  if (pedirAgora(passo)) return 'pedir'
  return 'concluir'
}

const tipos = ref<TipoDeAtendimento[]>([])
const profissionais = ref<Profissional[]>([])
let agendaLida: Promise<void> | null = null

/** Os tipos e os profissionais da agenda, lidos na primeira vez que alguém agenda daqui. */
function lerAgenda() {
  agendaLida ??= Promise.all([
    listarTipos({ ...parceiroQuery(), ativos: true }).catch(() => []),
    listarProfissionais({ ...parceiroQuery(), ativo: true }).catch(() => []),
  ]).then(([listaDeTipos, listaDeProfissionais]) => {
    tipos.value = listaDeTipos
    profissionais.value = listaDeProfissionais
  })
  return agendaLida
}

const passoNaAgenda = ref<PassoParaAgendar | null>(null)
const agendando = ref(false)
const ligandoHorario = ref(false)

async function abrirNaAgenda(passo: PassoDoPlano, modo: 'agendar' | 'ligar') {
  const atual = plano.value
  if (!atual || !passo.dataAlvo) return
  agindo.value = `agenda-${passo.id}`
  await lerAgenda()
  agindo.value = null
  passoNaAgenda.value = {
    passoId: passo.id,
    pacienteId: atual.pacienteId,
    pacienteNome: paciente.value?.nome ?? '',
    dataAlvo: passo.dataAlvo,
    toleranciaDias: passo.toleranciaDias,
    profissionalId: atual.responsavelProfissionalId,
    profissionalNome: atual.responsavelProfissionalNome,
  }
  if (modo === 'agendar') agendando.value = true
  else ligandoHorario.value = true
}

/** A agenda respondeu: a tela relê o plano, que agora traz o horário no passo. */
function depoisDaAgenda(texto: string) {
  toast.add({ severity: 'success', summary: texto, life: 5000 })
  invalidarPendenciasDoPortal()
  void carregar()
}

function marcadoNaAgenda(_mutacao: MutacaoDaAgendaDto, texto: string) {
  depoisDaAgenda(texto)
}

function ligadoNaAgenda(_passo: PassoNaAgenda, texto: string) {
  depoisDaAgenda(texto)
}

const passoDoPedido = ref<PassoDoPlano | null>(null)
const ligandoPedido = ref(false)

function abrirLigarPedido(passo: PassoDoPlano) {
  passoDoPedido.value = passo
  ligandoPedido.value = true
}

const chaveadorDoAvulso = criarChaveadorDeIdempotencia()

/**
 * "Pedir no atendimento": o exame se pede no atendimento, e o pedido com os exames do passo liga
 * sozinho. Abre o atendimento de origem do plano se ainda está em rascunho; senão, um avulso do
 * paciente. Os dois na seção de exames.
 */
async function pedirNoAtendimento(passo: PassoDoPlano) {
  const atual = plano.value
  if (!atual) return
  agindo.value = `pedir-${passo.id}`
  try {
    let atendimentoId: string | null = null
    if (atual.atendimentoOrigemId) {
      const origem = await obterAtendimento(
        atual.atendimentoOrigemId,
        undefined,
        parceiroQuery(),
      ).catch(() => null)
      if (origem?.status === 'RASCUNHO') atendimentoId = origem.id
    }
    if (!atendimentoId) {
      const corpo = { pacienteId: atual.pacienteId }
      const novo = await abrirAvulso(corpo, chaveadorDoAvulso.para(corpo), parceiroQuery())
      chaveadorDoAvulso.concluir()
      atendimentoId = novo.id
    }
    void router.push({ path: `/clinica/atendimento/${atendimentoId}`, query: { secao: 'EXAMES' } })
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('planoCronico.agenda.erroAtendimento'))
    toast.add({ severity: 'error', summary: lido.mensagem, life: 7000 })
  } finally {
    agindo.value = null
  }
}

const formatoDoPeso = computed(
  () => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 3 }),
)

function linhaDaData(passo: PassoDoPlano) {
  const hoje = plano.value?.hoje
  if (passo.status === 'CONCLUIDO' && passo.concluidoEm) {
    return t('planoCronico.passo.feitoEm', { data: rotulos.diaDoInstante(passo.concluidoEm, hoje) })
  }
  if (passo.status === 'DISPENSADO' && passo.concluidoEm) {
    return t('planoCronico.passo.dispensadoEm', {
      data: rotulos.diaDoInstante(passo.concluidoEm, hoje),
    })
  }
  if (passo.pedidoDeExameId && passoAberto(passo)) return t('planoCronico.agenda.esperaResultado')
  if (passo.agendamento && passoAberto(passo)) {
    return t('planoCronico.passo.horario', { data: rotulos.instante(passo.agendamento.inicio) })
  }
  if (!passo.dataAlvo) return t('planoCronico.passo.semData')
  if (!passoAberto(passo)) return rotulos.dia(passo.dataAlvo, hoje)

  return t('planoCronico.passo.dataEPrazo', {
    data: rotulos.dia(passo.dataAlvo, hoje),
    prazo: rotulos.dia(passo.fimDoPrazo ?? passo.dataAlvo, hoje),
  })
}

function detalhe(passo: PassoDoPlano) {
  return [
    passo.pesoKg !== null
      ? t('planoCronico.passo.peso', { peso: formatoDoPeso.value.format(passo.pesoKg) })
      : '',
    passo.decisao
      ? t('planoCronico.passo.decisao', { decisao: t(`planoCronico.decisao.${passo.decisao}`) })
      : '',
    passo.nota ?? '',
  ]
    .filter(Boolean)
    .join(' · ')
}

function reabrirAte(passo: PassoDoPlano) {
  return passo.reabrirAte
    ? t('planoCronico.passo.reabrirAte', { data: rotulos.instante(passo.reabrirAte) })
    : undefined
}

/* ------------------------------------------------------------------------------- o plano */

const passoReativavel = computed(() => {
  const id = plano.value?.reativarPeloPassoId
  return id ? (plano.value?.passos.find((passo) => passo.id === id) ?? null) : null
})

const diagnostico = computed(() => {
  const atual = plano.value
  if (!atual?.diagnosticoTexto && !atual?.diagnosticoCodigo) return ''
  return [atual.diagnosticoCodigo, atual.diagnosticoTexto].filter(Boolean).join(' · ')
})

const fim = computed(() => {
  const atual = plano.value
  if (!atual?.motivoDoFim) return ''
  return [t(`planoCronico.motivo.${atual.motivoDoFim}`), atual.notaDoFim].filter(Boolean).join(': ')
})

function abrirOutroPlano() {
  if (outroPlanoId.value) void router.push(`/clinica/planos/${outroPlanoId.value}`)
}
</script>

<template>
  <UiPagina
    class="tela-plano-de-acompanhamento"
    :titulo="titulo"
    :resumo="resumo"
    icone="ph ph-path"
    :carregando="carregando && !plano"
    :erro="!plano ? erro : ''"
  >
    <template #voltar>
      <RouterLink v-if="plano" :to="`/clinica/ficha/${plano.pacienteId}`" class="pl__voltar">
        <i class="ph ph-arrow-left" aria-hidden="true" />
        {{
          paciente
            ? t('planoCronico.plano.voltarPara', { nome: paciente.nome })
            : t('planoCronico.plano.voltar')
        }}
      </RouterLink>
    </template>

    <template v-if="plano && podeEscrever && vivo" #acoes>
      <Button
        v-if="plano.status === 'RASCUNHO'"
        type="button"
        icon="ph ph-play"
        :label="t('planoCronico.plano.ativar')"
        :loading="agindo === 'ativar'"
        :disabled="agindo !== null || !plano.passos.length"
        @click="ativar"
      />
      <Button
        v-else-if="plano.status === 'ATIVO'"
        type="button"
        icon="ph ph-pause"
        :label="t('planoCronico.plano.pausar')"
        :loading="agindo === 'pausar'"
        :disabled="agindo !== null"
        @click="pausar"
      />
      <Button
        v-else
        type="button"
        icon="ph ph-play"
        :label="t('planoCronico.plano.retomar')"
        :disabled="agindo !== null"
        @click="retomando = true"
      />
      <Button
        type="button"
        icon="ph ph-dots-three"
        :aria-label="t('planoCronico.plano.maisAcoes')"
        aria-haspopup="menu"
        :disabled="agindo !== null"
        @click="menuDoPlano?.toggle($event)"
      />
    </template>

    <div v-if="plano" class="pl">
      <!-- O plano concluído com um passo que voltou a ficar aberto: reativar. -->
      <section v-if="plano.status === 'CONCLUIDO' && passoReativavel" class="ui-folha ui-cartao">
        <header class="ui-cartao__cabeca ui-cartao__cabeca--atencao">
          <span class="ui-ladrilho" aria-hidden="true"
            ><i class="ph ph-arrow-counter-clockwise"
          /></span>
          <span class="ui-cartao__titulos">
            <h2 class="ui-cartao__titulo">{{ t('planoCronico.plano.reativar.titulo') }}</h2>
            <p class="ui-cartao__descricao">
              {{
                t('planoCronico.plano.reativar.texto', { tipo: rotulos.kind(passoReativavel.kind) })
              }}
            </p>
          </span>
          <span v-if="podeEscrever" class="ui-cartao__acoes">
            <Button
              v-if="outroPlanoId"
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-arrow-square-out"
              :label="t('planoCronico.plano.abrirOutro')"
              @click="abrirOutroPlano"
            />
            <Button
              type="button"
              size="small"
              icon="ph ph-arrow-counter-clockwise"
              :label="t('planoCronico.plano.reativar.botao')"
              :loading="agindo === 'reativar'"
              :disabled="agindo !== null"
              @click="reativar"
            />
          </span>
        </header>
      </section>

      <!-- A reavaliação com "Ajustar": o plano não prescreve. -->
      <section v-if="avisoDeAjuste" class="ui-folha ui-cartao" role="status">
        <header class="ui-cartao__cabeca ui-cartao__cabeca--atencao">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-prescription" /></span>
          <span class="ui-cartao__titulos">
            <h2 class="ui-cartao__titulo">{{ t('planoCronico.plano.ajuste.titulo') }}</h2>
            <p class="ui-cartao__descricao">{{ t('planoCronico.plano.ajuste.texto') }}</p>
          </span>
          <span class="ui-cartao__acoes">
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-x"
              :aria-label="t('planoCronico.plano.ajuste.fechar')"
              @click="avisoDeAjuste = false"
            />
          </span>
        </header>
      </section>

      <div class="pl__colunas">
        <!-- Os passos: um assunto, uma caixa. -->
        <section class="ui-folha ui-cartao" aria-labelledby="pl-passos">
          <header class="ui-cartao__cabeca">
            <span class="ui-cartao__titulos">
              <h2 id="pl-passos" class="ui-cartao__titulo">
                {{ t('planoCronico.plano.osPassos') }}
              </h2>
              <p class="ui-cartao__descricao">
                {{
                  plano.status === 'RASCUNHO'
                    ? t('planoCronico.plano.rascunho')
                    : plano.status === 'PAUSADO'
                      ? t('planoCronico.plano.pausadoAviso')
                      : t('planoCronico.plano.abertos', {
                          abertos,
                          total: plano.passos.length,
                        })
                }}
              </p>
            </span>
          </header>

          <ol class="ui-lista">
            <li
              v-for="(passo, indice) in plano.passos"
              :key="passo.id"
              class="ui-linha pl__passo"
              :class="{ 'pl__passo--fechado': !passoAberto(passo) }"
            >
              <span
                class="ui-ladrilho ui-ladrilho--p"
                :class="{ 'ui-ladrilho--neutro': !passoAberto(passo) }"
                aria-hidden="true"
              >
                <i :class="ICONE_DO_KIND[passo.kind]" />
              </span>
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo pl__titulo">{{ rotulos.kind(passo.kind) }}</strong>
                <span class="ui-linha__meta">{{ linhaDaData(passo) }}</span>
                <span v-if="detalhe(passo)" class="ui-linha__meta">{{ detalhe(passo) }}</span>
                <span
                  v-if="passo.instrucao && passoAberto(passo)"
                  class="ui-linha__meta pl__instrucao"
                >
                  <i class="ph ph-device-mobile" aria-hidden="true" />
                  {{ passo.instrucao }}
                </span>
              </span>
              <span class="ui-linha__fim pl__fim">
                <span class="ui-selo" :class="TOM_DA_SITUACAO[passo.situacao]">
                  {{ rotulos.situacao(passo.situacao) }}
                </span>
                <template v-if="passosMexem && passoAberto(passo)">
                  <!-- O retorno e o exame fecham sozinhos pela agenda e pelo pedido (PJ-JX6DQV). -->
                  <Button
                    v-if="acaoPrincipal(passo) === 'agendar'"
                    type="button"
                    size="small"
                    severity="secondary"
                    outlined
                    icon="ph ph-calendar-plus"
                    :label="t('planoCronico.agenda.agendar')"
                    :loading="agindo === `agenda-${passo.id}`"
                    :disabled="agindo !== null"
                    @click="abrirNaAgenda(passo, 'agendar')"
                  />
                  <Button
                    v-else-if="acaoPrincipal(passo) === 'pedir'"
                    type="button"
                    size="small"
                    severity="secondary"
                    outlined
                    icon="ph ph-test-tube"
                    :label="t('planoCronico.agenda.pedirNoAtendimento')"
                    :loading="agindo === `pedir-${passo.id}`"
                    :disabled="agindo !== null"
                    @click="pedirNoAtendimento(passo)"
                  />
                  <Button
                    v-else
                    type="button"
                    size="small"
                    severity="secondary"
                    outlined
                    icon="ph ph-check"
                    :label="t('planoCronico.passo.concluir')"
                    :disabled="agindo !== null"
                    @click="abrirPasso(passo, 'concluir')"
                  />
                  <Button
                    type="button"
                    size="small"
                    severity="secondary"
                    outlined
                    icon="ph ph-dots-three"
                    :aria-label="t('planoCronico.passo.maisAcoes', { numero: indice + 1 })"
                    aria-haspopup="menu"
                    :disabled="agindo !== null"
                    @click="abrirMenuDoPasso($event, passo)"
                  />
                </template>
                <Button
                  v-else-if="podeEscrever && plano.status !== 'CANCELADO' && podeReabrir(passo)"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-arrow-counter-clockwise"
                  :label="t('planoCronico.passo.reabrir')"
                  :title="reabrirAte(passo)"
                  :loading="agindo === passo.id"
                  :disabled="agindo !== null"
                  @click="reabrir(passo)"
                />
              </span>
            </li>
          </ol>
        </section>

        <div class="pl__lado">
          <!-- O plano: o que a equipe precisa saber; o diagnóstico nunca vai ao app. -->
          <section class="ui-folha ui-cartao" aria-labelledby="pl-sobre">
            <header class="ui-cartao__cabeca">
              <span class="ui-cartao__titulos">
                <h2 id="pl-sobre" class="ui-cartao__titulo">{{ t('planoCronico.plano.sobre') }}</h2>
              </span>
            </header>
            <dl class="ui-cartao__corpo pl__dados">
              <div>
                <dt>{{ t('planoCronico.plano.diagnostico') }}</dt>
                <dd>
                  {{ diagnostico || t('planoCronico.plano.semDiagnostico') }}
                  <small class="pl__so-equipe">
                    <i class="ph ph-lock-simple" aria-hidden="true" />
                    {{ t('planoCronico.plano.soEquipe') }}
                  </small>
                </dd>
              </div>
              <div>
                <dt>{{ t('planoCronico.plano.inicio') }}</dt>
                <dd>{{ rotulos.dia(plano.iniciadoEm, plano.hoje) }}</dd>
              </div>
              <div v-if="plano.responsavelProfissionalNome">
                <dt>{{ t('planoCronico.plano.veterinario') }}</dt>
                <dd>{{ plano.responsavelProfissionalNome }}</dd>
              </div>
              <div v-if="plano.atendimentoOrigemId">
                <dt>{{ t('planoCronico.plano.origem') }}</dt>
                <dd>
                  <RouterLink :to="`/clinica/atendimento/${plano.atendimentoOrigemId}`">
                    {{ t('planoCronico.plano.verAtendimento') }}
                  </RouterLink>
                  <small v-if="plano.origemAnulada" class="pl__so-equipe">
                    {{ t('planoCronico.plano.origemAnulada') }}
                  </small>
                </dd>
              </div>
              <div v-if="fim">
                <dt>{{ t('planoCronico.plano.fim') }}</dt>
                <dd>{{ fim }}</dd>
              </div>
            </dl>
          </section>

          <!-- O que o responsável vê no app (PJ-BHCK89): liberar, retirar, liberar de novo. -->
          <LiberacaoDoPlano
            :plano="plano"
            :pode-liberar="podeLiberar"
            @feito="aplicar"
            @atualizado="(novo) => (plano = novo)"
            @conflito="aoConflito"
            @erro="(mensagem) => toast.add({ severity: 'error', summary: mensagem, life: 7000 })"
          />

          <HistoricoDoPlano :plano="plano" />
        </div>
      </div>
    </div>

    <template #sempre>
      <Menu ref="menuDoPlano" :model="itensDoPlano" popup />
      <Menu ref="menuDoPasso" :model="itensDoPasso" popup />
      <template v-if="plano && podeEscrever">
        <ConcluirPassoGaveta
          v-model:visible="gavetaDoPasso"
          :plano="plano"
          :passo="passoEmAcao"
          :modo="modoDoPasso"
          @feito="aoFecharPasso"
          @conflito="aoConflito"
        />
        <RetomarPlanoGaveta
          v-model:visible="retomando"
          :plano="plano"
          @feito="(novo) => aplicar(novo, t('planoCronico.plano.retomado'))"
          @conflito="aoConflito"
        />
        <CancelarPlanoGaveta
          v-model:visible="cancelando"
          :plano="plano"
          @feito="(novo) => aplicar(novo, t('planoCronico.plano.cancelado'))"
          @conflito="aoConflito"
        />
        <LigarPedidoGaveta
          v-model:visible="ligandoPedido"
          :plano="plano"
          :passo="passoDoPedido"
          :paciente-nome="paciente?.nome ?? ''"
          @feito="(novo) => aplicar(novo, t('planoCronico.agenda.pedidoLigado'))"
          @conflito="aoConflito"
        />
      </template>
      <template v-if="plano && podeAgendar">
        <AgendarPassoGaveta
          v-model:visible="agendando"
          :passo="passoNaAgenda"
          :hoje="plano.hoje"
          :tipos="tipos"
          :profissionais="profissionais"
          @marcado="marcadoNaAgenda"
          @conflito="aoConflito"
        />
        <LigarHorarioGaveta
          v-model:visible="ligandoHorario"
          :passo="passoNaAgenda"
          :hoje="plano.hoje"
          :tipos="tipos"
          :profissionais="profissionais"
          @ligado="ligadoNaAgenda"
          @conflito="aoConflito"
        />
      </template>
    </template>
  </UiPagina>
</template>

<style scoped>
.pl {
  display: grid;
  gap: 16px;
  container-type: inline-size;
}

.pl__voltar {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: inherit;
  font-size: 13.5px;
  text-decoration: none;
  opacity: 0.88;
}

.pl__voltar:hover {
  opacity: 1;
}

.pl__colunas {
  display: grid;
  gap: 16px;
  align-items: start;
}

/* Na tela larga, os passos à esquerda; o plano e o histórico ao lado. */
@container (min-width: 1000px) {
  .pl__colunas {
    grid-template-columns: minmax(0, 1.8fr) minmax(300px, 1fr);
  }
}

.pl__lado {
  display: grid;
  gap: 16px;
}

/* Um passo por linha, separado do vizinho pelo fio da lista: a caixa é da seção, não do passo. */
.pl__passo--fechado .pl__titulo {
  color: var(--tinta-2);
}

.pl__instrucao {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.pl__fim {
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.pl__dados {
  display: grid;
  gap: 14px;
  margin: 0;
}

.pl__dados div {
  display: grid;
  gap: 2px;
}

.pl__dados dt {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
}

.pl__dados dd {
  display: grid;
  gap: 2px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
}

.pl__so-equipe {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--tinta-2);
  font-size: 12.5px;
}
</style>
