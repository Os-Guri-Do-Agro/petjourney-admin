<script setup lang="ts">
/**
 * A ficha cirúrgica do atendimento de cirurgia ou de emergência (guia
 * `dezembro/guias/cirurgia-e-anestesia.md`; PJ-NHSIRS). Uma tela própria, aberta pelo atendimento:
 * o procedimento, a sala, a equipe e a ASA, e as fases, que só andam para a frente (pré,
 * intraoperatório, recuperação e alta; cancelada só no pré).
 *
 * - **Antes de começar**, o checklist de 10 itens mostra o que o sistema já sabe, e o pé dele, o que
 *   o "iniciar" também confere (a equipe, o peso da ficha anestésica). O "iniciar" nunca passa
 *   calado: com falta que a tela já conhece (o checklist, a equipe), ele mostra o que falta sem
 *   perguntar; a recusa da API vira a mesma faixa, com o que falta e o botão que leva aonde se
 *   resolve. Cada tentativa redesenha a faixa e põe o foco nela (antes, a segunda recusa igual
 *   não mudava nada na tela e parecia que o clique não tinha feito nada).
 * - **Toda escrita** leva a versão que a tela leu e o `Idempotency-Key`. A ficha mudada em outro
 *   aparelho volta relida, com o que mudou à vista, e a pessoa faz de novo.
 * - **Sem ficha** (404 `CIRURGIA_NAO_ABERTA`), a tela ensina e oferece abrir.
 *
 * Quem lê o prontuário vê; a enfermagem (`cirurgia.monitorar`) confere o checklist e lança a
 * monitoração; o veterinário com CRMV (`prontuario.escrever`) abre, muda, dispensa e passa de fase.
 *
 * **Um assunto por vez** (`?secao=`, PJ-T5R6YP): o checklist e a equipe, a anestesia (a ficha
 * anestésica e os fármacos), a monitoração e as intercorrências. No intraoperatório a ficha abre na
 * monitoração. A intercorrência grave sem contato com o responsável vira um aviso fixo no alto, com o
 * botão de registrar o contato, até a API dizer que destravou (`graveSemContato`).
 *
 * **A alta e a liberação** (PJ-8CW620): na recuperação, o botão do cabeçalho dá a alta; a seção
 * "Alta e liberação" mostra o que foi para o responsável e libera "em recuperação" e a alta
 * (`resumo.liberar`, também com o atendimento finalizado; nunca com o anulado).
 */
import { PhCheck } from '@phosphor-icons/vue'
import Button from 'primevue/button'
import Menu from 'primevue/menu'
import { useToast } from 'primevue/usetoast'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import ConfirmActionDialog from '@/components/common/ConfirmActionDialog.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import type { Aba } from '@/navegacao/espacos'
import { ApiError } from '@/service/api'
import {
  FASES,
  passarDeFase,
  TIPOS_COM_CIRURGIA,
  type Cirurgia,
  type ItemDoChecklist,
  type MotivoDoContato,
} from '@/service/parceiro/cirurgia-service'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'

import AltaDaCirurgia from './AltaDaCirurgia.vue'
import AltaGaveta from './AltaGaveta.vue'
import AnestesiaDaCirurgia from './AnestesiaDaCirurgia.vue'
import CancelarCirurgiaGaveta from './CancelarCirurgiaGaveta.vue'
import ChecklistDaCirurgia from './ChecklistDaCirurgia.vue'
import CirurgiaGaveta from './CirurgiaGaveta.vue'
import ContatoGaveta from './ContatoGaveta.vue'
import {
  ehSecao,
  faltaDaRecusa,
  faltaQueImpede,
  faltasParaIniciar,
  fichaEditavel,
  graveMaisRecente,
  horaDoIso,
  indiceDaFase,
  ondeResolve,
  secaoPadrao,
  SECOES,
  type FaltaParaIniciar,
  type Mudanca,
  type Secao,
} from './ficha-cirurgica'
import IntercorrenciasDaCirurgia from './IntercorrenciasDaCirurgia.vue'
import MonitoracaoDaCirurgia from './MonitoracaoDaCirurgia.vue'
import { useFichaCirurgica } from './useFichaCirurgica'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const toast = useToast()
const rotulos = useRotulosDoCadastro()
const { store, parceiroQuery } = useParceiroPortal()

const id = computed(() => String(route.params.encounterId ?? ''))
const fc = useFichaCirurgica(id)
const { atendimento, ficha, mudancas } = fc

/* ------------------------------------------------------------------------- permissões */

const clinicaEscreve = computed(() => Boolean(store.modulo('CLINICA')?.podeEscrever))
const podeEscrever = computed(
  () => clinicaEscreve.value && store.temPermissao('prontuario.escrever'),
)
const podeMonitorar = computed(
  () => clinicaEscreve.value && store.temPermissao('cirurgia.monitorar'),
)
/** Liberar ao responsável vale com o atendimento finalizado; com o anulado, não. */
const podeLiberar = computed(
  () =>
    clinicaEscreve.value &&
    store.temPermissao('resumo.liberar') &&
    atendimento.value?.status !== 'ANULADO',
)
/** Atendimento fechado (finalizado ou anulado): a ficha só se lê. */
const somenteLeitura = computed(() => !fc.atendimentoAberto.value)

const tipoComCirurgia = computed(() =>
  (TIPOS_COM_CIRURGIA as readonly string[]).includes(atendimento.value?.tipo ?? ''),
)

/* -------------------------------------------------------------------------- o cabeçalho */

const paciente = computed(() => {
  const a = atendimento.value
  if (!a) return null
  return a.retrato ? { ...a.paciente, ...a.retrato } : a.paciente
})

const resumo = computed(() => {
  const a = atendimento.value
  const p = paciente.value
  if (!a || !p) return ''
  return [
    t('cirurgia.titulo'),
    ficha.value?.procedimento ?? '',
    rotulos.dia(a.dataDoAtendimento),
    rotulos.especie(p),
    p.pesoKg ? rotulos.peso(p.pesoKg) : '',
  ]
    .filter(Boolean)
    .join(' · ')
})

const erroDaLeitura = computed(() =>
  fc.erroDeLeitura.value
    ? lerErroDoCadastro(fc.erroDeLeitura.value, t('cirurgia.erro.carregar')).mensagem
    : '',
)

/* ------------------------------------------------------------------------------ as fases */

const hora = (iso: string | null) => (iso ? iso.slice(11, 16) : '')

const fases = computed(() => {
  const f = ficha.value
  if (!f || f.fase === 'CANCELADA') return []
  const atual = indiceDaFase(f.fase)
  const quando: Record<string, string | null> = {
    PRE_OPERATORIO: null,
    INTRAOPERATORIO: f.iniciadaEm,
    RECUPERACAO: f.terminadaEm,
    ALTA: f.altaEm,
  }
  return FASES.map((fase, indice) => {
    const h = hora(quando[fase] ?? null)
    const agora = indice === atual
    // A de agora diz "desde"; a alta, que é o fim, e as feitas dizem a hora em que começaram.
    const quandoFoi = !h
      ? agora
        ? t('cirurgia.agora')
        : ''
      : agora && fase !== 'ALTA'
        ? t('cirurgia.desde', { hora: h })
        : t('cirurgia.asHora', { hora: h })
    return { fase, numero: indice + 1, feita: indice < atual, agora, quandoFoi }
  })
})

/* ------------------------------------------------------------------- o que a tela avisa */

function fraseDaMudanca(m: Mudanca) {
  switch (m.tipo) {
    case 'fase':
      return t('cirurgia.mudou.fase', { fase: t(`cirurgia.fase.${m.para}`) })
    case 'checklist':
      return t('cirurgia.mudou.checklist', { n: m.itens.length }, m.itens.length)
    case 'farmacos':
    case 'pontos':
    case 'intercorrencias':
    case 'contatos':
      return t(`cirurgia.mudou.${m.tipo}`, { n: m.n }, m.n)
    default:
      return t(`cirurgia.mudou.${m.tipo}`)
  }
}

const fraseDasMudancas = computed(() => {
  const lista = mudancas.value
  if (!lista) return ''
  if (!lista.length) return t('cirurgia.mudou.nada')
  return t('cirurgia.mudou.lista', { lista: lista.map(fraseDaMudanca).join(', ') })
})

/* -------------------------------------------------------------------- passar de fase */

const chaveador = criarChaveadorDeIdempotencia()
const passando = ref(false)
const confirmando = ref<'iniciar' | 'terminar' | null>(null)

/**
 * A faixa do que impediu o passo. `TELA`: o "iniciar" com falta que a tela já conhece (não pergunta
 * nem chama a API), e as faltas acompanham a ficha: somem conforme se resolvem. `API`: a recusa,
 * que fica até a próxima tentativa ou até a ficha mudar. `vez` redesenha a faixa a cada clique.
 */
const aviso = ref<{
  passo: 'iniciar' | 'terminar'
  origem: 'TELA' | 'API'
  faltas: FaltaParaIniciar[]
  detalhe: string
  vez: number
} | null>(null)
let vezes = 0
const faixaDoAviso = ref<HTMLElement | null>(null)
const faltamPre = ref<ItemDoChecklist[]>([])
const mudouDesdeAMarcacao = ref(false)

/** O que a tela já sabe que falta para iniciar, com a ficha que tem (a API confere de novo). */
const faltasConhecidas = computed(() => {
  const f = ficha.value
  return f && f.fase === 'PRE_OPERATORIO' ? faltasParaIniciar(f) : []
})

const faltasDoAviso = computed(() => {
  const a = aviso.value
  if (!a) return []
  return a.origem === 'TELA' ? faltasConhecidas.value : a.faltas
})

/* A faixa da tela some quando não falta mais nada; a de qualquer origem, quando a fase muda. */
watch(faltasDoAviso, (faltas) => {
  if (aviso.value?.origem === 'TELA' && !faltas.length) limparAviso()
})
watch(
  () => ficha.value?.fase,
  () => limparAviso(),
)

function limparAviso() {
  aviso.value = null
  faltamPre.value = []
  mudouDesdeAMarcacao.value = false
}

const reduzMovimento = () =>
  typeof window !== 'undefined' &&
  Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

/** Mostra a faixa (nova a cada vez), aponta os itens do checklist e leva o foco até ela. */
async function mostrarAviso(
  passo: 'iniciar' | 'terminar',
  origem: 'TELA' | 'API',
  faltas: FaltaParaIniciar[],
  detalhe = '',
) {
  aviso.value = { passo, origem, faltas, detalhe, vez: ++vezes }
  const doChecklist = faltas.find((f) => f.tipo === 'CHECKLIST')
  const doTermo = faltas.some((f) => f.tipo === 'TERMO_AUSENTE' || f.tipo === 'TERMO_RECUSADO')
  faltamPre.value =
    doChecklist?.tipo === 'CHECKLIST' ? [...doChecklist.itens] : doTermo ? ['TERMO_ACEITO'] : []
  mudouDesdeAMarcacao.value = doChecklist?.tipo === 'CHECKLIST' && doChecklist.mudou
  await nextTick()
  const faixa = faixaDoAviso.value
  faixa?.scrollIntoView({ block: 'nearest', behavior: reduzMovimento() ? 'auto' : 'smooth' })
  faixa?.focus({ preventScroll: true })
}

const tituloDoAviso = computed(() =>
  aviso.value?.passo === 'terminar' ? t('cirurgia.inicio.naoTerminou') : t('cirurgia.inicio.naoDa'),
)

function kg(valor: number | null) {
  return valor === null ? '-' : rotulos.peso(valor)
}

/** A frase de cada falta: o que falta, com o nome de cada item. */
function textoDaFalta(falta: FaltaParaIniciar) {
  switch (falta.tipo) {
    case 'CHECKLIST': {
      const itens = falta.itens.map((item) => t(`cirurgia.checklist.item.${item}`)).join(', ')
      const n = falta.itens.length
      if (!n) return t('cirurgia.inicio.falta.checklistSemLista')
      return falta.mudou
        ? t('cirurgia.inicio.falta.checklistMudou', { n, itens }, n)
        : t('cirurgia.inicio.falta.checklist', { n, itens }, n)
    }
    case 'PESO_DIVERGENTE':
      return falta.fichaKg !== null && falta.conferidoKg !== null
        ? t('cirurgia.inicio.falta.peso', {
            ficha: kg(falta.fichaKg),
            conferido: kg(falta.conferidoKg),
          })
        : t('cirurgia.inicio.falta.pesoSemNumeros')
    case 'SEM_CIRURGIAO':
      return t('cirurgia.inicio.falta.semCirurgiao')
    case 'SEM_ANESTESISTA':
      return t('cirurgia.inicio.falta.semAnestesista')
    case 'TERMO_AUSENTE':
      return t('cirurgia.inicio.falta.termoAusente')
    case 'TERMO_RECUSADO':
      return t('cirurgia.inicio.falta.termoRecusado')
    default:
      return falta.mensagem
  }
}

/** O botão de cada falta, que leva aonde ela se resolve (a equipe, só para quem a edita). */
function acaoDaFalta(falta: FaltaParaIniciar) {
  const onde = ondeResolve(falta)
  if (onde === 'CHECKLIST') {
    return { rotulo: t('cirurgia.inicio.verNoChecklist'), icone: 'ph ph-list-checks' }
  }
  if (onde === 'EQUIPE' && podeEditar.value) {
    return { rotulo: t('cirurgia.equipe.editarEquipe'), icone: 'ph ph-users-three' }
  }
  if (onde === 'ANESTESIA') {
    return { rotulo: t('cirurgia.recusa.abrirAnestesia'), icone: 'ph ph-syringe' }
  }
  return null
}

async function resolver(falta: FaltaParaIniciar) {
  const onde = ondeResolve(falta)
  if (onde === 'EQUIPE') {
    gavetaAberta.value = true
    return
  }
  if (onde === 'ANESTESIA') return irPara('ANESTESIA')
  if (secao.value !== 'CHECKLIST') await router.push(destinoDaSecao('CHECKLIST'))
  await nextTick()
  const primeiro = faltamPre.value[0] ?? 'TERMO_ACEITO'
  const linha = document.querySelector<HTMLElement>(`[data-item="${primeiro}"]`)
  linha?.scrollIntoView({ block: 'center', behavior: reduzMovimento() ? 'auto' : 'smooth' })
}

const acaoDaFase = computed(() => {
  const f = ficha.value
  if (!f || somenteLeitura.value || !podeEscrever.value) return null
  if (f.fase === 'PRE_OPERATORIO') {
    return { passo: 'iniciar' as const, rotulo: t('cirurgia.acao.iniciar'), icone: 'ph ph-play' }
  }
  if (f.fase === 'INTRAOPERATORIO') {
    return {
      passo: 'terminar' as const,
      rotulo: t('cirurgia.acao.terminar'),
      icone: 'ph ph-flag-checkered',
    }
  }
  if (f.fase === 'RECUPERACAO') {
    return { passo: 'alta' as const, rotulo: t('cirurgia.alta.acao'), icone: 'ph ph-house-line' }
  }
  return null
})

/** O diálogo fecha (e limpa `confirmando`) antes de confirmar: o passo sai da fase. */
function confirmarPasso() {
  const acao = acaoDaFase.value
  if (acao && acao.passo !== 'alta') void passar(acao.passo)
}

/**
 * A alta abre a gaveta dela; iniciar e terminar pedem a confirmação. O iniciar com falta que a tela
 * já conhece (o checklist, a equipe) não pergunta: mostra o que falta.
 */
function acionar() {
  const acao = acaoDaFase.value
  if (!acao) return
  if (acao.passo === 'alta') {
    altaAberta.value = true
    return
  }
  if (acao.passo === 'iniciar' && faltasConhecidas.value.some(faltaQueImpede)) {
    void mostrarAviso('iniciar', 'TELA', faltasConhecidas.value)
    return
  }
  confirmando.value = acao.passo
}

async function passar(passo: 'iniciar' | 'terminar') {
  const f = ficha.value
  if (!f) return
  passando.value = true
  const corpo = { passo, versao: f.versao }
  try {
    const nova = await passarDeFase(
      id.value,
      passo,
      f.versao,
      chaveador.para(corpo),
      parceiroQuery(),
    )
    chaveador.concluir()
    fc.substituir(nova)
    limparAviso()
    toast.add({
      severity: 'success',
      summary: t(`cirurgia.acao.${passo}Feito`, { fase: t(`cirurgia.fase.${nova.fase}`) }),
      life: 3000,
    })
  } catch (err) {
    if (await fc.tratarAlterada(err)) return
    // Toda recusa vira a faixa, com o que falta e o caminho; o que a tela não sabe apontar leva a
    // frase da API. Nunca calada.
    const lido = lerErroDoCadastro(err, t('cirurgia.erro.passar'))
    const detalhes = err instanceof ApiError ? err.detalhes : {}
    const reason = err instanceof ApiError ? err.reason : undefined
    const falta = faltaDaRecusa(lido.codigo, detalhes, reason, lido.mensagem)
    const detalhe =
      lido.codigo === 'CIRURGIA_JEJUM_INSUFICIENTE' && detalhes.exigidoHoras != null
        ? t('cirurgia.checklist.jejumConta', {
            exigido: detalhes.exigidoHoras,
            relatado: detalhes.relatadoHoras ?? '-',
          })
        : ''
    await mostrarAviso(passo, 'API', [falta], detalhe)
  } finally {
    passando.value = false
  }
}

/* ------------------------------------------------------------------------- as gavetas */

const gavetaAberta = ref(false)
const cancelarAberto = ref(false)
const altaAberta = ref(false)
const menu = ref<InstanceType<typeof Menu> | null>(null)

const itensDoMenu = computed(() => {
  const f = ficha.value
  if (!f || somenteLeitura.value || !podeEscrever.value) return []
  const itens: { label: string; icon: string; command: () => void }[] = []
  if (f.fase === 'PRE_OPERATORIO') {
    itens.push({
      label: t('cirurgia.cancelamento.acao'),
      icon: 'ph ph-prohibit',
      command: () => (cancelarAberto.value = true),
    })
  }
  return itens
})

/** Gravou outra coisa (a equipe, a anestesia): a recusa da API já não vale; a da tela se refaz. */
function gravou(nova: Cirurgia) {
  fc.substituir(nova)
  if (aviso.value?.origem === 'API') limparAviso()
}

/** Marcar de novo tira a marca de "falta" do item; a recusa some quando nada mais falta. */
function marcou(nova: Cirurgia) {
  const antes = ficha.value
  const remarcados = new Set(
    nova.checklist.pre
      .filter((m) => antes?.checklist.pre.find((x) => x.item === m.item)?.em !== m.em)
      .map((m) => m.item),
  )
  fc.substituir(nova)
  faltamPre.value = faltamPre.value.filter((item) => !remarcados.has(item))
  if (!faltamPre.value.length) {
    mudouDesdeAMarcacao.value = false
    if (aviso.value?.origem === 'API') limparAviso()
  }
}

/** O termo emitido ou aceito na própria ficha: a ficha relida mostra a situação nova dele. */
async function termoMudou() {
  await fc.atualizar()
  if (aviso.value?.origem === 'API') limparAviso()
}

function altaDada(nova: Cirurgia) {
  fc.substituir(nova)
  toast.add({ severity: 'success', summary: t('cirurgia.alta.feita'), life: 3000 })
  irPara('ALTA')
}

function cancelada(nova: Cirurgia) {
  fc.substituir(nova)
  toast.add({ severity: 'success', summary: t('cirurgia.cancelamento.feito'), life: 3000 })
}

function aberta(nova: Cirurgia) {
  fc.substituir(nova)
  toast.add({ severity: 'success', summary: t('cirurgia.gaveta.aberta'), life: 3000 })
}

/* ---------------------------------------------------------------------- o vazio que ensina */

const passosDoVazio = computed<PassoDoGuia[]>(() => [
  {
    id: 'abrir',
    icone: 'ph ph-first-aid-kit',
    titulo: t('cirurgia.vazio.passo1'),
    texto: t('cirurgia.vazio.passo1Texto'),
    acao:
      podeEscrever.value && !somenteLeitura.value
        ? {
            rotulo: t('cirurgia.vazio.abrir'),
            icone: 'ph ph-plus',
            aoClicar: () => (gavetaAberta.value = true),
          }
        : undefined,
  },
  {
    id: 'checklist',
    icone: 'ph ph-clipboard-text',
    titulo: t('cirurgia.vazio.passo2'),
    texto: t('cirurgia.vazio.passo2Texto'),
  },
  {
    id: 'fases',
    icone: 'ph ph-play',
    titulo: t('cirurgia.vazio.passo3'),
    texto: t('cirurgia.vazio.passo3Texto'),
  },
])

/* ---------------------------------------------------------------------------- equipe */

function crmvDe(m: Cirurgia['equipe'][number]) {
  if (m.crmv) return m.crmv
  return m.conselho === 'CRMV' && m.registro ? `CRMV${m.uf ? `-${m.uf}` : ''} ${m.registro}` : ''
}

const descricaoDoProcedimento = computed(() => {
  const f = ficha.value
  if (!f) return ''
  return [
    f.sala?.nome ?? t('cirurgia.semSala'),
    f.asa ? t('cirurgia.asaCurta', { asa: f.asa }) : t('cirurgia.semAsa'),
    f.emergencia ? t('cirurgia.emergencia') : '',
  ]
    .filter(Boolean)
    .join(' · ')
})

const equipeOrdenada = computed(() => {
  const ordem = ['CIRURGIAO', 'ANESTESISTA', 'AUXILIAR', 'INSTRUMENTADOR', 'CIRCULANTE']
  return [...(ficha.value?.equipe ?? [])].sort(
    (a, b) => ordem.indexOf(a.papel) - ordem.indexOf(b.papel),
  )
})

const podeEditar = computed(
  () =>
    Boolean(ficha.value && fichaEditavel(ficha.value)) &&
    podeEscrever.value &&
    !somenteLeitura.value,
)

const mostraPos = computed(() => {
  const f = ficha.value
  return Boolean(f && f.fase !== 'PRE_OPERATORIO' && f.fase !== 'CANCELADA')
})

/* --------------------------------------------------------------------------- as seções */

const ICONE_DA_SECAO: Record<Secao, string> = {
  CHECKLIST: 'ph ph-clipboard-text',
  ANESTESIA: 'ph ph-syringe',
  MONITORACAO: 'ph ph-heartbeat',
  INTERCORRENCIAS: 'ph ph-warning-diamond',
  ALTA: 'ph ph-house-line',
}

/** A cancelada só tem o checklist e a equipe; sem ficha, nenhuma seção. */
const comSecoes = computed(() => Boolean(ficha.value && ficha.value.fase !== 'CANCELADA'))

const secao = computed<Secao>(() => {
  const pedida = route.query.secao
  if (!comSecoes.value) return 'CHECKLIST'
  return ehSecao(pedida) ? pedida : secaoPadrao(ficha.value)
})

function destinoDaSecao(s: Secao) {
  return router.resolve({ path: route.path, query: { ...route.query, secao: s } }).fullPath
}

const abas = computed<Aba[]>(() => {
  const f = ficha.value
  if (!f || !comSecoes.value) return []
  return SECOES.map((s) => ({
    rotulo: t(`cirurgia.secao.${s}`),
    icone: ICONE_DA_SECAO[s],
    to: destinoDaSecao(s),
    ...(s === 'INTERCORRENCIAS' && f.graveSemContato
      ? { selo: 1, tom: 'risco' as const, tituloDoSelo: t('cirurgia.secao.graveSelo') }
      : {}),
  }))
})

function irPara(s: Secao) {
  void router.push(destinoDaSecao(s))
}

/* --------------------------------------------------- a grave e o contato com o responsável */

const contatoAberto = ref(false)
const motivoDoContato = ref<MotivoDoContato | null>(null)

function abrirContato(motivo: MotivoDoContato | null) {
  motivoDoContato.value = motivo
  contatoAberto.value = true
}

const textoDaGrave = computed(() => {
  const f = ficha.value
  const grave = f ? graveMaisRecente(f) : undefined
  if (!grave) return t('cirurgia.grave.textoSemDetalhe')
  return t('cirurgia.grave.texto', {
    hora: horaDoIso(grave.em),
    tipo: t(`cirurgia.intercorrencia.tipo.${grave.tipo}`),
  })
})

function contatou(nova: Cirurgia) {
  fc.substituir(nova)
  toast.add({ severity: 'success', summary: t('cirurgia.contato.feito'), life: 3000 })
}

onMounted(() => {
  void fc.carregar()
})
</script>

<template>
  <UiPagina
    :titulo="paciente?.nome ?? ''"
    :resumo="resumo"
    icone="ph ph-first-aid-kit"
    :carregando="fc.carregando.value && !atendimento"
    :erro="atendimento ? '' : erroDaLeitura"
    :abas-da-tela="abas"
    :aba-atual="comSecoes ? destinoDaSecao(secao) : null"
    bloquear-se-suspenso
    @tentar-de-novo="fc.carregar"
  >
    <template #voltar>
      <RouterLink :to="`/clinica/atendimento/${id}`" class="fc__voltar">
        <i class="ph ph-arrow-left" aria-hidden="true" />
        {{ t('cirurgia.voltar') }}
      </RouterLink>
    </template>

    <template v-if="ficha" #acoes>
      <Button
        v-if="itensDoMenu.length"
        type="button"
        icon="ph ph-dots-three"
        :label="t('cirurgia.mais')"
        severity="secondary"
        outlined
        aria-haspopup="menu"
        @click="menu?.toggle($event)"
      />
      <Menu ref="menu" :model="itensDoMenu" popup />
      <Button
        v-if="acaoDaFase"
        type="button"
        :icon="acaoDaFase.icone"
        :label="acaoDaFase.rotulo"
        :loading="passando"
        @click="acionar"
      />
    </template>

    <div v-if="atendimento" class="fc">
      <!-- Sem ficha: o que é, como funciona e o botão de abrir. -->
      <template v-if="!ficha">
        <UiVazioIlustrado
          v-if="tipoComCirurgia"
          icone="ph ph-first-aid-kit"
          :titulo="t('cirurgia.vazio.titulo')"
          :texto="
            somenteLeitura
              ? t('cirurgia.vazio.textoFechado')
              : podeEscrever
                ? t('cirurgia.vazio.texto')
                : t('cirurgia.vazio.textoSemPermissao')
          "
          :guia-titulo="t('cirurgia.vazio.guia')"
          :passos="passosDoVazio"
        />
        <UiVazioIlustrado
          v-else
          icone="ph ph-first-aid-kit"
          :titulo="t('cirurgia.vazio.outroTipo')"
          :texto="t('cirurgia.vazio.outroTipoTexto')"
        />
      </template>

      <template v-else>
        <!-- As fases: só para a frente. A cancelada vira o aviso dela. -->
        <section
          v-if="ficha.fase === 'CANCELADA'"
          class="ui-folha fc__faixa fc__faixa--risco"
          role="status"
        >
          <i class="ph ph-prohibit fc__faixa-icone" aria-hidden="true" />
          <span class="fc__faixa-texto">
            <strong>{{
              t('cirurgia.cancelada', {
                dia: ficha.canceladaEm ? rotulos.dia(ficha.canceladaEm.slice(0, 10)) : '',
                hora: hora(ficha.canceladaEm),
              })
            }}</strong>
            <span v-if="ficha.motivoDoCancelamento">{{ ficha.motivoDoCancelamento }}</span>
          </span>
        </section>
        <!--
          As fases, em quatro colunas iguais: o marco no centro de cada uma, o fio de centro a
          centro (cheio até a fase de agora), o nome e a hora embaixo. Feita: marco cheio com o
          visto; agora: o anel com o ponto; a seguir: o número, vazado.
        -->
        <section v-else class="ui-folha fc__fases" :aria-label="t('cirurgia.fases')">
          <ol class="fc__fases-lista">
            <li
              v-for="item in fases"
              :key="item.fase"
              class="fc__fase"
              :class="{
                'fc__fase--feita': item.feita,
                'fc__fase--agora': item.agora,
                'fc__fase--alcancada': item.feita || item.agora,
              }"
              :aria-current="item.agora ? 'step' : undefined"
            >
              <span class="fc__fase-marco" aria-hidden="true">
                <PhCheck v-if="item.feita" weight="bold" />
                <span v-else-if="item.agora" class="fc__fase-ponto" />
                <span v-else class="ui-num">{{ item.numero }}</span>
              </span>
              <strong class="fc__fase-nome">{{ t(`cirurgia.fase.${item.fase}`) }}</strong>
              <span class="fc__fase-hora ui-num">
                <span v-if="item.feita" class="sr-only">{{ t('cirurgia.faseFeita') }}</span>
                {{ item.quandoFoi }}
              </span>
            </li>
          </ol>
        </section>

        <!-- A ficha relida depois de um 409: o que mudou, para fazer de novo. -->
        <section v-if="fraseDasMudancas" class="ui-folha fc__faixa fc__faixa--atencao" role="alert">
          <i class="ph ph-arrows-clockwise fc__faixa-icone" aria-hidden="true" />
          <span class="fc__faixa-texto">
            <strong>{{ t('cirurgia.mudou.titulo') }}</strong>
            <span>{{ fraseDasMudancas }}</span>
          </span>
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-x"
            :label="t('cirurgia.entendi')"
            @click="mudancas = null"
          />
        </section>

        <!--
          O que impediu o passo (o que a tela já sabia ou a recusa da API): uma linha por falta,
          cada uma com o botão que leva aonde se resolve. Redesenhada a cada clique, com o foco.
        -->
        <section
          v-if="aviso && faltasDoAviso.length"
          :key="aviso.vez"
          ref="faixaDoAviso"
          class="ui-folha fc__faixa fc__faixa--atencao fc__aviso"
          role="alert"
          tabindex="-1"
          data-aviso="passo"
        >
          <i class="ph ph-warning-circle fc__faixa-icone" aria-hidden="true" />
          <div class="fc__faixa-texto">
            <strong>{{ tituloDoAviso }}</strong>
            <span v-if="aviso.detalhe">{{ aviso.detalhe }}</span>
            <ul class="fc__faltas">
              <li v-for="(falta, indice) in faltasDoAviso" :key="indice" class="fc__falta">
                <span class="fc__falta-texto">{{ textoDaFalta(falta) }}</span>
                <Button
                  v-if="acaoDaFalta(falta)"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  :icon="acaoDaFalta(falta)!.icone"
                  :label="acaoDaFalta(falta)!.rotulo"
                  @click="resolver(falta)"
                />
              </li>
            </ul>
          </div>
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-x"
            :label="t('cirurgia.entendi')"
            class="fc__aviso-fechar"
            @click="limparAviso"
          />
        </section>

        <section v-if="somenteLeitura" class="ui-folha fc__faixa" role="status">
          <i class="ph ph-eye fc__faixa-icone" aria-hidden="true" />
          <span class="fc__faixa-texto">
            <strong>{{ t(`cirurgia.fechado.${atendimento.status}`) }}</strong>
            <span>{{ t('cirurgia.fechado.texto') }}</span>
          </span>
        </section>

        <!-- A grave sem contato: ligar para o responsável e registrar a conversa. -->
        <section
          v-if="ficha.graveSemContato"
          class="ui-folha fc__faixa fc__faixa--risco"
          role="alert"
          data-aviso="grave"
        >
          <i class="ph ph-phone fc__faixa-icone" aria-hidden="true" />
          <span class="fc__faixa-texto">
            <strong>{{ t('cirurgia.grave.titulo') }}</strong>
            <span>{{ textoDaGrave }}</span>
          </span>
          <Button
            v-if="podeEscrever && !somenteLeitura"
            type="button"
            size="small"
            icon="ph ph-check"
            :label="t('cirurgia.grave.acao')"
            @click="abrirContato('INTERCORRENCIA_GRAVE')"
          />
        </section>

        <AnestesiaDaCirurgia
          v-if="secao === 'ANESTESIA'"
          :atendimento-id="id"
          :ficha="ficha"
          :especie="atendimento.paciente.especie"
          :pode-escrever="podeEscrever"
          :somente-leitura="somenteLeitura"
          :tratar-alterada="fc.tratarAlterada"
          @gravou="gravou"
          @farmaco="fc.aplicarFarmaco"
        />
        <MonitoracaoDaCirurgia
          v-else-if="secao === 'MONITORACAO'"
          :atendimento-id="id"
          :ficha="ficha"
          :pode-monitorar="podeMonitorar"
          :somente-leitura="somenteLeitura"
          @ponto="fc.aplicarPonto"
        />
        <IntercorrenciasDaCirurgia
          v-else-if="secao === 'INTERCORRENCIAS'"
          :atendimento-id="id"
          :ficha="ficha"
          :pode-escrever="podeEscrever"
          :somente-leitura="somenteLeitura"
          @gravou="gravou"
          @registrar-contato="abrirContato(null)"
        />
        <AltaDaCirurgia
          v-else-if="secao === 'ALTA'"
          :atendimento-id="id"
          :ficha="ficha"
          :pode-dar-alta="acaoDaFase?.passo === 'alta'"
          :pode-liberar="podeLiberar"
          :atualizar="fc.atualizar"
          @dar-alta="altaAberta = true"
        />

        <div v-else class="fc__colunas">
          <!-- O checklist da fase vem primeiro; o de antes, depois de começar, vira resumo. -->
          <div class="fc__principal">
            <ChecklistDaCirurgia
              v-if="mostraPos && paciente"
              :atendimento-id="id"
              :ficha="ficha"
              momento="POS"
              :paciente="atendimento.paciente"
              :pode-monitorar="podeMonitorar"
              :pode-escrever="podeEscrever"
              :somente-leitura="somenteLeitura"
              :faltam="[]"
              :mudou-desde-a-marcacao="false"
              :tratar-alterada="fc.tratarAlterada"
              @gravou="gravou"
            />
            <ChecklistDaCirurgia
              v-if="paciente"
              :atendimento-id="id"
              :ficha="ficha"
              momento="PRE"
              :paciente="atendimento.paciente"
              :pode-monitorar="podeMonitorar"
              :pode-escrever="podeEscrever"
              :somente-leitura="somenteLeitura"
              :faltam="faltamPre"
              :mudou-desde-a-marcacao="mudouDesdeAMarcacao"
              :tratar-alterada="fc.tratarAlterada"
              :pode-editar-equipe="podeEditar"
              @gravou="marcou"
              @termo="termoMudou"
              @editar-equipe="gavetaAberta = true"
              @ir-para="irPara"
            />
          </div>

          <!-- O procedimento e a equipe: o que muda no pré e no intra. -->
          <section class="ui-folha ui-cartao fc__equipe" aria-labelledby="fc-procedimento">
            <header class="ui-cartao__cabeca">
              <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-first-aid-kit" /></span>
              <span class="ui-cartao__titulos">
                <h2 id="fc-procedimento" class="ui-cartao__titulo">{{ ficha.procedimento }}</h2>
                <p class="ui-cartao__descricao">{{ descricaoDoProcedimento }}</p>
              </span>
              <span v-if="podeEditar" class="ui-cartao__acoes">
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-pencil-simple"
                  :label="t('cirurgia.equipe.editar')"
                  @click="gavetaAberta = true"
                />
              </span>
            </header>
            <ul class="ui-lista">
              <li v-for="m in equipeOrdenada" :key="`${m.papel}-${m.profissionalId}`">
                <div class="ui-linha fc__membro">
                  <span class="ui-linha__texto">
                    <strong class="ui-linha__titulo">{{ m.nome }}</strong>
                    <span class="ui-linha__meta">
                      {{ [t(`cirurgia.papel.${m.papel}`), crmvDe(m)].filter(Boolean).join(' · ') }}
                    </span>
                  </span>
                </div>
              </li>
              <li v-if="!equipeOrdenada.some((m) => m.papel === 'ANESTESISTA')">
                <p class="fc__sem-anestesista">
                  <i class="ph ph-info" aria-hidden="true" />
                  {{ t('cirurgia.equipe.semAnestesista') }}
                </p>
              </li>
            </ul>
          </section>
        </div>
      </template>
    </div>

    <template #sempre>
      <template v-if="atendimento">
        <CirurgiaGaveta
          v-model:visible="gavetaAberta"
          :atendimento-id="id"
          :ficha="ficha"
          :emergencia-do-atendimento="atendimento.tipo === 'EMERGENCIA'"
          :tratar-alterada="fc.tratarAlterada"
          @gravou="ficha ? gravou($event) : aberta($event)"
          @ja-aberta="fc.reler"
        />
        <CancelarCirurgiaGaveta
          v-if="ficha"
          v-model:visible="cancelarAberto"
          :atendimento-id="id"
          :ficha="ficha"
          :tratar-alterada="fc.tratarAlterada"
          @gravou="cancelada"
        />
        <AltaGaveta
          v-if="ficha"
          v-model:visible="altaAberta"
          :atendimento-id="id"
          :ficha="ficha"
          :paciente-nome="paciente?.nome ?? ''"
          :tratar-alterada="fc.tratarAlterada"
          @gravou="altaDada"
          @ir-para="irPara"
        />
        <ContatoGaveta
          v-if="ficha"
          v-model:visible="contatoAberto"
          :atendimento-id="id"
          :ficha="ficha"
          :motivo-inicial="motivoDoContato"
          :tratar-alterada="fc.tratarAlterada"
          @gravou="contatou"
        />
        <ConfirmActionDialog
          :visible="confirmando !== null"
          :title="
            confirmando
              ? t(`cirurgia.acao.${confirmando}Titulo`, { pet: paciente?.nome ?? '' })
              : ''
          "
          :message="confirmando ? t(`cirurgia.acao.${confirmando}Texto`) : ''"
          :confirm-label="confirmando ? t(`cirurgia.acao.${confirmando}`) : ''"
          :cancel-label="t('cirurgia.cancelar')"
          severity="success"
          :icone="confirmando === 'terminar' ? 'ph ph-flag-checkered' : 'ph ph-play'"
          @update:visible="
            (v: boolean) => {
              if (!v) confirmando = null
            }
          "
          @confirm="confirmarPasso"
        />
      </template>
    </template>
  </UiPagina>
</template>

<style scoped>
/* A ficha mede a si mesma: com a gaveta aberta ela estreita sem a janela mudar. */
.fc {
  display: grid;
  gap: 16px;
  container: ficha / inline-size;
}

.fc__voltar {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tinta-2);
  font-size: 13.5px;
  text-decoration: none;
}

.fc__voltar:hover {
  color: var(--tinta);
}

/* ------------------------------------------------------------------------- as fases */

/*
 * Quatro colunas iguais, o marco no centro de cada uma. O fio vai do centro da fase anterior ao
 * centro desta (o `::before` de cada fase, menos a primeira), com um respiro de 6 px em volta dos
 * marcos; cheio até a fase de agora. Propriedades lógicas: no árabe a linha corre da direita.
 */
.fc__fases {
  --marco: 32px;

  padding: 18px 16px 16px;
}

.fc__fases-lista {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin: 0;
  padding: 0;
  list-style: none;
}

.fc__fase {
  position: relative;
  display: grid;
  min-width: 0;
  justify-items: center;
  gap: 2px;
  padding-inline: 6px;
  text-align: center;
}

.fc__fase + .fc__fase::before {
  position: absolute;
  top: calc(var(--marco) / 2 - 1.5px);
  inset-inline-start: calc(-50% + var(--marco) / 2 + 6px);
  inset-inline-end: calc(50% + var(--marco) / 2 + 6px);
  height: 3px;
  border-radius: 3px;
  background: var(--linha-media);
  content: '';
}

.fc__fase--alcancada + .fc__fase--alcancada::before {
  background: var(--p-primary-color);
}

.fc__fase-marco {
  display: grid;
  width: var(--marco);
  height: var(--marco);
  box-sizing: border-box;
  margin-bottom: 6px;
  place-items: center;
  border: 2px solid var(--linha-forte, var(--linha-media));
  border-radius: 50%;
  color: var(--tinta-2);
  font-size: 13px;
  font-weight: 650;
}

.fc__fase--feita .fc__fase-marco {
  border-color: var(--p-primary-color);
  background: var(--p-primary-color);
  color: var(--p-primary-contrast-color);
  font-size: 16px;
}

/* Agora: o anel na cor da ação, um halo leve em volta e o ponto no meio. */
.fc__fase--agora .fc__fase-marco {
  border-color: var(--p-primary-color);
  box-shadow: 0 0 0 4px color-mix(in oklab, var(--p-primary-color) 20%, transparent);
}

.fc__fase-ponto {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--p-primary-color);
}

.fc__fase-nome {
  max-width: 100%;
  overflow: hidden;
  color: var(--tinta-2);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fc__fase--feita .fc__fase-nome {
  color: var(--tinta);
}

.fc__fase--agora .fc__fase-nome {
  color: var(--tinta);
  font-weight: 700;
}

/* A hora: a linha existe sempre (a fase a seguir fica vazia), para os nomes ficarem alinhados. */
.fc__fase-hora {
  min-height: 1.45em;
  color: var(--tinta-2);
  font-size: 12.5px;
  line-height: 1.45;
  white-space: nowrap;
}

.fc__fase--agora .fc__fase-hora {
  padding: 0 8px;
  border-radius: 999px;
  background: color-mix(in oklab, var(--p-primary-color) 14%, transparent);
  color: var(--tinta);
  font-weight: 600;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

/* ------------------------------------------------------------------------- as faixas */

.fc__faixa {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  padding: 14px 20px;
}

.fc__faixa-icone {
  flex: none;
  color: var(--tinta-2);
  font-size: 20px;
}

.fc__faixa--atencao .fc__faixa-icone {
  color: var(--atencao-tinta);
}

.fc__faixa--risco .fc__faixa-icone {
  color: var(--risco-tinta);
}

.fc__faixa-texto {
  display: grid;
  min-width: 0;
  flex: 1 1 18rem;
  gap: 2px;
  color: var(--tinta-2);
  font-size: 13.5px;
  line-height: 1.5;
}

.fc__faixa-texto strong {
  color: var(--tinta);
  font-size: 14px;
}

/*
 * A faixa do passo recusado: o fundo no pastel da atenção (é estado, não enfeite) e as faltas, uma
 * por linha, cada uma com o botão dela. Cada tentativa redesenha a faixa; o realce curto da chegada
 * diz que a recusa é nova, mesmo quando o texto é o mesmo.
 */
.fc__aviso {
  align-items: flex-start;
  border-color: color-mix(in oklab, var(--atencao) 45%, var(--linha));
  background: color-mix(in oklab, var(--atencao-fundo) 40%, var(--superficie));
}

.fc__aviso:focus {
  outline: none;
}

.fc__aviso:focus-visible {
  box-shadow: var(--anel-foco);
}

.fc__aviso .fc__faixa-icone {
  margin-top: 1px;
}

.fc__faltas {
  display: grid;
  gap: 8px;
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
}

.fc__falta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 12px;
  padding-top: 8px;
  border-top: 1px solid color-mix(in oklab, var(--atencao) 30%, var(--linha-suave));
  color: var(--tinta);
}

.fc__falta-texto {
  min-width: 0;
  flex: 1 1 18rem;
}

.fc__aviso-fechar {
  flex: none;
}

@media (prefers-reduced-motion: no-preference) {
  .fc__aviso {
    animation: fc-aviso-chega 200ms ease-out;
  }
}

@keyframes fc-aviso-chega {
  from {
    box-shadow: 0 0 0 4px color-mix(in oklab, var(--atencao) 50%, transparent);
    transform: translateY(-3px);
  }

  to {
    box-shadow: none;
    transform: none;
  }
}

/* ------------------------------------------------------------------- o corpo em colunas */

.fc__colunas {
  display: grid;
  grid-template-columns: minmax(0, 1.75fr) minmax(18rem, 1fr);
  align-items: start;
  gap: 16px;
}

.fc__principal {
  display: grid;
  min-width: 0;
  gap: 16px;
}

.fc__membro {
  min-height: 0;
  padding-block: 12px;
}

.fc__sem-anestesista {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 12px 24px 16px;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.fc__sem-anestesista i {
  margin-top: 2px;
}

/* Pela largura da ficha, não da janela: a gaveta lateral empurra o conteúdo e as duas colunas
   ficavam uma por cima da outra. 52rem é a largura da ficha numa janela de 1180 px. */
@container ficha (max-width: 52rem) {
  .fc__colunas {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
