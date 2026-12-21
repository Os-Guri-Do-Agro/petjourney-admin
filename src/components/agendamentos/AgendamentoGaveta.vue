<script setup lang="ts">
/**
 * Um horário da agenda (E3-02, guia e3 2.7): o que é, os avisos do servidor e o que cabe fazer na
 * situação dele (`acoesDaSituacao`). Na mesma gaveta, em vez de abrir outra: editar (tipo, duração,
 * salas, observação, encaixe), mudar o horário (o arrastar de quem usa toque ou teclado) e cancelar
 * com o motivo.
 *
 * Toda ação manda a `versao` que a tela tem. Mudou no meio do caminho (409 `AGENDAMENTO_ALTERADO`):
 * a página relê o dia e a gaveta mostra o horário novo. Dia especial fechado ao mudar o horário:
 * o 409 `CONFLITO_BLOQUEANTE` pede o segundo passo.
 *
 * Avisar o responsável (E3-06, guia e3 4.1 e 4.2): mudar e cancelar têm o interruptor e a mensagem,
 * ligado quando o comprovante diz que há canal no app. Mudar sem trocar dia, hora nem profissional
 * esconde os dois. Sem canal, a gaveta diz na hora que o aviso não chegou, com o telefone do
 * cadastro, o WhatsApp com a mensagem pronta e o convite para o app (pedido de 20/12/2026; sem botão
 * de ligar). O aviso da agenda abre a gaveta assim (`avisarSemCanal`). O comprovante (recolhido)
 * lista o que saiu e dá o selo "sem canal no app".
 *
 * O desenho do "ver" (pedido do Luís, 20/12/2026: "tem tudo que é necessário, mas devemos melhorar
 * tanto o layout quanto o design"): quem é no cabeçalho (o rosto, o nome e o responsável, com a
 * ficha); o horário de relance numa caixa só (a hora, a situação, o quê, com quem, onde, a conta,
 * os avisos e a observação); depois as seções por assunto, separadas por fio, cada uma com o título
 * e o ladrilho: a triagem, que é o que se faz na chegada, aberta; a pré-consulta, o histórico e os
 * avisos ao responsável recolhidos numa linha. O passo seguinte fica no pé.
 *
 * Depois da chegada, e sempre que a situação muda com a gaveta aberta (o desfazer da faixa da
 * agenda, outra pessoa), a gaveta lê o horário de novo e a triagem relê sozinha pela situação nova:
 * o estado novo aparece sem fechar e reabrir (mesmo pedido).
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import Drawer from 'primevue/drawer'
import InputMask from 'primevue/inputmask'
import InputNumber from 'primevue/inputnumber'
import Menu from 'primevue/menu'
import type { MenuItem } from 'primevue/menuitem'
import MultiSelect from 'primevue/multiselect'
import Select from 'primevue/select'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRouter } from 'vue-router'

import AvisoAoResponsavelCampos from '@/components/agendamentos/AvisoAoResponsavelCampos.vue'
import AvisosDoHorario from '@/components/agendamentos/AvisosDoHorario.vue'
import { horaNoFuso, ordenarConflitos } from '@/components/agendamentos/leitura-da-agenda'
import { useAvisoAoResponsavel } from '@/components/agendamentos/useAvisoAoResponsavel'
import { linkDoWhatsApp, primeiroNome } from '@/components/agendamentos/whatsapp-do-responsavel'
import {
  erroDoAviso,
  lerErroDaAgenda,
  useFrasesDaAgenda,
} from '@/components/agendamentos/useFrasesDaAgenda'
import LigarAoAppGaveta from '@/components/cadastro/LigarAoAppGaveta.vue'
import { iniciais, useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import PreConsultaDoHorario from '@/components/agendamentos/PreConsultaDoHorario.vue'
import FaltaDoHorario from '@/components/faltas/FaltaDoHorario.vue'
import ContaNaLinha from '@/components/financeiro/ContaNaLinha.vue'
import JustificativaCampos from '@/components/faltas/JustificativaCampos.vue'
import TriagemDoHorario from '@/components/triagem/TriagemDoHorario.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { useSidePanelOffset } from '@/composables/useSidePanelOffset'
import { useTelaLarga } from '@/composables/useTelaLarga'
import PetAvatar from '@/features/hotel/components/base/PetAvatar.vue'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import {
  diaLocal,
  DURACAO_MAX,
  DURACAO_MIN,
  DURACAO_PASSO,
  instanteNoFuso,
  type Sala,
  type TipoDeAtendimento,
} from '@/service/parceiro/agenda-config-service'
import {
  acoesDaSituacao,
  agirNoAgendamento,
  cancelarAgendamento,
  editarAgendamento,
  moverAgendamento,
  moverMudaParaOResponsavel,
  MOTIVOS_DE_CANCELAMENTO,
  obterAgendamento,
  type Agendamento,
  type EdicaoDoAgendamento,
  type MotivoDoCancelamento,
  type Mutacao,
} from '@/service/parceiro/agenda-service'
import {
  justificativaParaEnviar,
  marcarFalta,
  problemaDaJustificativa,
  type NovaJustificativa,
  type Obito,
} from '@/service/parceiro/faltas-service'
import { obterPaciente, telefoneNaTela, type Paciente } from '@/service/parceiro/pacientes-service'
import type { ContaResumo } from '@/service/parceiro/financeiro-integracoes-service'
import { chegarComTriagem } from '@/service/parceiro/triagem-service'
import { ESPECIE_DO_AVATAR } from '@/utils/parceiro/acesso-na-lista'

import '@/components/parceiro/estabelecimento/gaveta.css'

const OBSERVACAO_MAX = 500
/** A largura das gavetas do cadastro, que esta seguia pela `CadastroGaveta`. */
const LARGURA = '34rem'

const props = defineProps<{
  agendamento: Agendamento | null
  fuso: string
  profissionais: { id: string; nome: string }[]
  salas: Sala[]
  tipos: TipoDeAtendimento[]
  podeEscrever: boolean
  /** O óbito encerra o caso e pede `paciente.escrever` (guia 3.1). */
  podeObito: boolean
  /** `AAAA-MM-DD` de hoje na clínica e o relógio da página (a falta só depois do início). */
  hoje: string
  relogio: Date
  /** Quem pediu um aviso (o `enviadoPorId` do comprovante é o usuário da equipe). */
  nomeDoUsuario?: (usuarioId: string) => string
  /** A conta de cada atendimento do dia (PJ-X9AUVP); sem a prop, a gaveta não mostra a conta. */
  contas?: Record<string, ContaResumo | null> | null
  /** O id do horário que abriu pelo aviso "sem canal no app": a gaveta já mostra como avisar. */
  avisarSemCanal?: string | null
}>()
const emit = defineEmits<{
  mudou: [mutacao: Mutacao, texto: string]
  alterado: [mensagem: string]
  retorno: [agendamento: Agendamento]
  /** Contato registrado numa falta: a página relê. */
  justificado: [obito: Obito | null]
  obito: [obito: Obito]
}>()
const visible = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const rotulos = useRotulosDoCadastro()
const frases = useFrasesDaAgenda()
const { store, parceiroQuery } = useParceiroPortal()
const router = useRouter()

/*
 * A gaveta é a das do cadastro (`CadastroGaveta`: à direita, sem cobrir a tela, empurrando a página
 * em tela larga), montada aqui para o cabeçalho do "ver" levar o rosto e o responsável.
 */
const telaLarga = useTelaLarga()
useSidePanelOffset(
  computed(() => visible.value && telaLarga.value),
  LARGURA,
)

/**
 * O atendimento do horário (E4-01): quem lê prontuário abre daqui; quem escreve nele cai direto no
 * atendimento depois do "Iniciar". A recepção inicia e fica na agenda.
 */
const leProntuario = computed(
  () => Boolean(store.modulo('CLINICA')?.podeLer) && store.temPermissao('prontuario.ler'),
)
const escreveProntuario = computed(
  () => leProntuario.value && store.temPermissao('prontuario.escrever'),
)

type Modo = 'ver' | 'editar' | 'mudar' | 'cancelar' | 'falta'

const modo = ref<Modo>('ver')
const enviando = ref<string | null>(null)
const erro = ref('')
const tentou = ref(false)

/* Outro horário aberto, ou a gaveta reaberta: volta ao começo. */
watch(
  () => [visible.value, props.agendamento?.id] as const,
  ([aberta]) => {
    if (!aberta) return
    modo.value = 'ver'
    erro.value = ''
    tentou.value = false
    bloqueante.value = null
    semContato.value = false
  },
)

/**
 * O horário que a própria gaveta leu de novo (depois da chegada e quando a situação muda com ela
 * aberta). Fica o mais novo, pela `versao`, entre ele e o da página: a releitura do dia que volta
 * atrasada não leva a gaveta de volta ao estado de antes.
 */
const relido = ref<Agendamento | null>(null)

const ag = computed(() => {
  const daPagina = props.agendamento
  const meu = relido.value
  if (!daPagina || !meu || meu.id !== daPagina.id || meu.versao <= daPagina.versao) return daPagina
  /* A foto só vem na agenda do dia; a leitura pelo id manda `null`. */
  if (meu.paciente.fotoUrl || !daPagina.paciente.fotoUrl) return meu
  return { ...meu, paciente: { ...meu.paciente, fotoUrl: daPagina.paciente.fotoUrl } }
})

/**
 * Gravou: a página aplica e relê o dia, e a gaveta guarda o horário que a escrita devolveu. Assim a
 * releitura do dia que passou na frente da escrita não a mostra de antes, nem por um instante.
 */
function mudou(mutacao: Mutacao, texto: string) {
  const id = props.agendamento?.id
  const gravado = mutacao.agendamentos.find((item) => item.id === id)
  if (gravado) relido.value = gravado
  emit('mudou', mutacao, texto)
}

const relendo = ref(false)
let releitura: Promise<void> | null = null

/** Lê o horário de novo pelo id; duas chamadas juntas (a chegada e a situação nova) fazem uma. */
function relerOHorario() {
  const id = props.agendamento?.id
  if (!id) return Promise.resolve()
  if (releitura) return releitura
  relendo.value = true
  releitura = (async () => {
    try {
      const lido = await obterAgendamento(id, parceiroQuery())
      if (props.agendamento?.id === id) relido.value = lido
    } catch {
      /* Sem a releitura, fica o que a chegada devolveu e a página aplicou. */
    } finally {
      releitura = null
      relendo.value = false
    }
  })()
  return releitura
}

/*
 * A situação mudou com a gaveta aberta (a chegada, o desfazer da faixa da agenda, outra pessoa): a
 * gaveta lê o horário de novo, e a triagem relê sozinha pela situação nova.
 */
watch(
  () => [visible.value, ag.value?.id ?? null, ag.value?.status ?? null] as const,
  ([aberta, id, status], antes) => {
    if (!aberta || !id || !antes?.[0] || antes[1] !== id || antes[2] === status) return
    void relerOHorario()
  },
)

/** A conta do atendimento deste horário, quando a agenda leu (só quem opera o caixa). */
const contaDoHorario = computed(() => {
  const id = props.agendamento?.atendimentoId
  return (id && props.contas?.[id]) || null
})
const acoes = computed(() =>
  ag.value && props.podeEscrever ? acoesDaSituacao(ag.value.status) : acoesDaSituacao('CANCELADO'),
)

/* ------------------------------------------------------------------------------- leitura */

function nomeDoProfissional(id: string) {
  return props.profissionais.find((item) => item.id === id)?.nome ?? ''
}

function nomeDoTipo(id: string) {
  return props.tipos.find((item) => item.id === id)?.nome ?? ''
}

const nomesDasSalas = computed(() =>
  (ag.value?.salaIds ?? [])
    .map((id) => props.salas.find((sala) => sala.id === id)?.nome)
    .filter(Boolean)
    .join(', '),
)

const avisos = computed(() => (ag.value ? ordenarConflitos(ag.value.conflitos) : []))

const ICONE_DO_AVISO = {
  blocking: 'ph ph-prohibit',
  warning: 'ph ph-warning',
  info: 'ph ph-info',
} as const

/** "06/11, 09:05" na parede da clínica. */
function momento(iso: string) {
  try {
    return new Intl.DateTimeFormat(rotulos.intl(), {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: props.fuso,
    }).format(new Date(iso))
  } catch {
    return horaNoFuso(iso, props.fuso)
  }
}

/** O que aconteceu com o horário, do mais antigo ao mais novo. */
const rastro = computed(() => {
  const atual = ag.value
  if (!atual) return []

  const linhas: { icone: string; texto: string }[] = [
    {
      icone: 'ph ph-calendar-plus',
      texto: t('agendamentos.rastro.criado', {
        quando: momento(atual.criadoEm),
        origem: t(`agendamentos.origem.${atual.origem}`),
      }),
    },
  ]
  if (atual.confirmadoEm) {
    linhas.push({
      icone: 'ph ph-check-circle',
      texto: t('agendamentos.rastro.confirmado', {
        quando: momento(atual.confirmadoEm),
        quem: t(`agendamentos.porQuem.${atual.confirmadoPor ?? 'RECEPCAO'}`),
      }),
    })
  }
  if (atual.chegadaEm) {
    linhas.push({
      icone: 'ph ph-hourglass-medium',
      texto: t('agendamentos.rastro.chegada', { quando: momento(atual.chegadaEm) }),
    })
  }
  if (atual.iniciadoEm) {
    linhas.push({
      icone: 'ph ph-stethoscope',
      texto: t('agendamentos.rastro.iniciado', { quando: momento(atual.iniciadoEm) }),
    })
  }
  if (atual.finalizadoEm) {
    linhas.push({
      icone: 'ph ph-check-square',
      texto: t('agendamentos.rastro.finalizado', { quando: momento(atual.finalizadoEm) }),
    })
  }
  if (atual.faltaEm) {
    linhas.push({
      icone: 'ph ph-user-minus',
      texto: t('agendamentos.rastro.falta', { quando: momento(atual.faltaEm) }),
    })
  }
  if (atual.canceladoEm) {
    linhas.push({
      icone: 'ph ph-x-circle',
      texto: t('agendamentos.rastro.cancelado', {
        quando: momento(atual.canceladoEm),
        quem: t(`agendamentos.porQuem.${atual.canceladoPor ?? 'RECEPCAO'}`),
        motivo: atual.motivoCancelamento
          ? t(`agendamentos.cancelar.motivos.${atual.motivoCancelamento}`)
          : '',
      }),
    })
  }

  return linhas
})

/* --------------------------------------------------------------- avisar o responsável */

/** O canal de agora, pelo comprovante (`null` enquanto não se sabe): o selo e o padrão do aviso. */
const semCanalAgora = ref<boolean | null>(null)

const aviso = useAvisoAoResponsavel()
const comprovante = ref<InstanceType<typeof AvisosDoHorario> | null>(null)
/** Gravou com aviso e não há canal no app: quem avisar, com o telefone do cadastro (só dígitos). */
const ligar = ref<{ nome: string; telefone: string | null } | null>(null)
/** O paciente lido para o convite para o app; sem ele, o botão do convite não aparece. */
const pacienteDoConvite = ref<Paciente | null>(null)
const convidando = ref(false)

/*
 * Outro horário, ou a gaveta reaberta: some o canal e o "ligue". Só pelo id (o horário que a
 * página aplica depois de gravar é outro objeto do mesmo id, e o "ligue" tem de ficar à vista).
 */
watch(
  () => [visible.value, props.agendamento?.id ?? null] as const,
  ([aberta, id], antes) => {
    if (!aberta || (antes && antes[0] && antes[1] === id)) return
    semCanalAgora.value = null
    ligar.value = null
    pacienteDoConvite.value = null
    relido.value = null
  },
)

/* Aberta pelo aviso da agenda: já mostra como avisar (depois do watch acima, que limpa). */
watch(
  () => [visible.value, props.avisarSemCanal ?? null, props.agendamento?.id ?? null] as const,
  ([aberta, pedido, id]) => {
    const atual = ag.value
    if (aberta && pedido && pedido === id && atual && !ligar.value) void mostrarSemCanal(atual)
  },
  { immediate: true },
)

function prepararAviso() {
  aviso.reiniciar(semCanalAgora.value === null ? null : !semCanalAgora.value)
}

function nomeDeQuemPediu(usuarioId: string) {
  return props.nomeDoUsuario?.(usuarioId) ?? ''
}

/** Depois de mudar ou cancelar com aviso: relê o comprovante e, sem canal, mostra como avisar. */
async function depoisDoAviso(mutacao: Mutacao) {
  if (!mutacao.aviso) return
  comprovante.value?.reler()
  const atual = ag.value
  if (!mutacao.aviso.semCanalNoApp || !atual) return
  await mostrarSemCanal(atual)
}

/** Sem canal no app: quem avisar, com o telefone do cadastro, e o paciente para o convite. */
async function mostrarSemCanal(atual: Agendamento) {
  const nome = atual.paciente.clienteNome
  ligar.value = { nome, telefone: null }
  pacienteDoConvite.value = null
  try {
    const paciente = await obterPaciente(atual.paciente.id, parceiroQuery())
    if (ligar.value && ag.value?.id === atual.id) {
      ligar.value = {
        nome: paciente.cliente.nome || nome,
        telefone: paciente.cliente.telefone ?? null,
      }
      pacienteDoConvite.value = paciente
    }
  } catch {
    /* Sem o cadastro, fica o nome: o número está na ficha. */
  }
}

/**
 * O WhatsApp com a mensagem pronta do horário como está agora (marcado, mudado ou cancelado). Com o
 * número do cadastro, a conversa abre nele; sem número, a recepção escolhe o contato.
 */
const whatsappDoResponsavel = computed(() => {
  const atual = ag.value
  const quem = ligar.value
  if (!atual || !quem) return ''

  const nome = primeiroNome(quem.nome)
  const texto = t(
    atual.status === 'CANCELADO'
      ? 'agendamentos.aviso.resolver.cancelado'
      : 'agendamentos.aviso.resolver.marcado',
    {
      ola: nome
        ? t('agendamentos.aviso.resolver.olaComNome', { nome })
        : t('agendamentos.aviso.resolver.ola'),
      clinica: store.parceiroNome,
      pet: atual.paciente.nome,
      tipo: nomeDoTipo(atual.tipoId),
      dia: frases.diaNaFrase(atual.inicio.slice(0, 10)),
      hora: horaNoFuso(atual.inicio, props.fuso),
    },
  )

  return linkDoWhatsApp(quem.telefone, texto)
})

/* ------------------------------------------------------------------------------ escrever */

/**
 * O erro de uma escrita: versão velha ou situação que mudou fazem a página reler (a gaveta mostra o
 * horário novo); o resto é a mensagem da API, que já vem traduzida.
 */
function falhou(err: unknown) {
  const lido = lerErroDaAgenda(err, t('agendamentos.erros.salvar'))
  if (lido.codigo === 'AGENDAMENTO_ALTERADO') {
    modo.value = 'ver'
    emit('alterado', t('agendamentos.erros.alterado'))
    return
  }
  if (lido.codigo === 'AGENDAMENTO_STATUS_INVALIDO') {
    modo.value = 'ver'
    emit('alterado', lido.mensagem)
    return
  }
  erro.value = erroDoAviso(lido, t) ?? lido.mensagem
}

/* --------------------------------------------------------------------------- triagem */

/** A triagem do horário (PJ-D9JIC4): a queixa e o sinal que a recepção escreveu vão com a chegada. */
const triagemDoHorario = ref<InstanceType<typeof TriagemDoHorario> | null>(null)
const chavesDaChegada = criarChaveadorDeIdempotencia()

/** Banho e tosa não tem triagem (guia `triagem.md`): a seção nem aparece. */
const ehBanho = computed(
  () => props.tipos.find((tipo) => tipo.id === ag.value?.tipoId)?.kind === 'BANHO',
)

/** A chegada: simples, ou com a queixa e o sinal da triagem, numa mutação só (o desfazer leva os dois). */
async function marcarChegada() {
  const atual = ag.value
  if (!atual) return
  const triagem = triagemDoHorario.value?.paraAChegada() ?? null
  if (triagem === false) return
  enviando.value = 'chegada'
  erro.value = ''

  try {
    const chave = chavesDaChegada.para({ id: atual.id, versao: atual.versao, triagem })
    const mutacao = await chegarComTriagem(atual.id, atual.versao, triagem, chave, parceiroQuery())
    chavesDaChegada.concluir()
    mudou(mutacao, t(triagem ? 'triagem.horario.feito.chegada' : 'agendamentos.feito.chegada'))
    /* A gaveta busca de novo o horário (e a triagem relê pela situação nova): o estado da sala. */
    void relerOHorario()
  } catch (err) {
    /* A chave fica para a repetição do mesmo pedido; a versão nova (409) já faz outra. */
    falhou(err)
  } finally {
    enviando.value = null
  }
}

async function agir(acao: 'confirmar-presenca' | 'chegada' | 'iniciar') {
  if (acao === 'chegada') return marcarChegada()
  const atual = ag.value
  if (!atual) return
  enviando.value = acao
  erro.value = ''

  try {
    const mutacao = await agirNoAgendamento(atual.id, acao, atual.versao, parceiroQuery())
    mudou(mutacao, t(`agendamentos.feito.${acao}`))
    const atendimentoId = mutacao.agendamentos.find((item) => item.id === atual.id)?.atendimentoId
    if (acao === 'iniciar' && atendimentoId && escreveProntuario.value) {
      void router.push(`/clinica/atendimento/${atendimentoId}`)
    }
  } catch (err) {
    falhou(err)
  } finally {
    enviando.value = null
  }
}

/* ---------------------------------------------------------------------------- editar */

const tipoId = ref('')
const duracao = ref(30)
const salaIds = ref<string[]>([])
const observacao = ref('')
const encaixe = ref(false)

const opcoesDeTipo = computed(() =>
  props.tipos
    .filter((tipo) => tipo.ativo || tipo.id === ag.value?.tipoId)
    .map((tipo) => ({ valor: tipo.id, rotulo: tipo.nome })),
)

/* Sala desativada fica se já estava (guia 2.7); nova, só das ativas. */
const opcoesDeSala = computed(() =>
  props.salas
    .filter((sala) => sala.ativa || ag.value?.salaIds.includes(sala.id))
    .map((sala) => ({ valor: sala.id, rotulo: sala.nome })),
)

function abrirEdicao() {
  const atual = ag.value
  if (!atual) return
  tipoId.value = atual.tipoId
  duracao.value = atual.duracaoMinutos
  salaIds.value = [...atual.salaIds]
  observacao.value = atual.observacao ?? ''
  encaixe.value = atual.encaixe
  erro.value = ''
  tentou.value = false
  modo.value = 'editar'
}

/** Escolher outro tipo traz a duração dele: é o que a recepção espera. */
function trocarTipo(novo: string) {
  tipoId.value = novo
  const tipo = props.tipos.find((item) => item.id === novo)
  if (tipo) duracao.value = tipo.duracaoMinutos
}

const problemaDaEdicao = computed(() => {
  if (!salaIds.value.length) return t('agendamentos.editar.semSala')
  if (salaIds.value.length > 4) return t('agendamentos.editar.salasDemais')
  if (duracao.value < DURACAO_MIN || duracao.value > DURACAO_MAX)
    return t('agendamentos.editar.duracaoInvalida')
  return ''
})

async function salvarEdicao() {
  const atual = ag.value
  if (!atual) return
  tentou.value = true
  erro.value = ''
  if (problemaDaEdicao.value) return

  /* Só o que mudou: `observacao: null` apaga; o resto não aceita `null`. */
  const edicao: EdicaoDoAgendamento = { versao: atual.versao }
  if (tipoId.value !== atual.tipoId) edicao.tipoId = tipoId.value
  if (duracao.value !== atual.duracaoMinutos) edicao.duracaoMinutos = duracao.value
  if ([...salaIds.value].sort().join() !== [...atual.salaIds].sort().join())
    edicao.salaIds = salaIds.value
  const texto = observacao.value.trim()
  if (texto !== (atual.observacao ?? '')) edicao.observacao = texto || null
  if (encaixe.value !== atual.encaixe) edicao.encaixe = encaixe.value

  if (Object.keys(edicao).length === 1) {
    modo.value = 'ver'
    return
  }

  enviando.value = 'editar'
  try {
    const mutacao = await editarAgendamento(atual.id, edicao, parceiroQuery())
    modo.value = 'ver'
    mudou(mutacao, t('agendamentos.feito.editar'))
  } catch (err) {
    falhou(err)
  } finally {
    enviando.value = null
  }
}

/* ----------------------------------------------------------------------------- mudar */

const novoDia = ref(new Date())
const novaHora = ref('09:00')
const novoProfissional = ref('')
const bloqueante = ref<string | null>(null)

function dataDe(iso: string) {
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number)
  return new Date(ano!, mes! - 1, dia!)
}

function abrirMudanca() {
  const atual = ag.value
  if (!atual) return
  novoDia.value = dataDe(atual.inicio)
  novaHora.value = atual.inicio.slice(11, 16)
  novoProfissional.value = atual.profissionalId
  bloqueante.value = null
  erro.value = ''
  tentou.value = false
  prepararAviso()
  modo.value = 'mudar'
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/

/** O mudar que troca dia, hora ou profissional muda algo para o responsável: aí cabe avisar. */
const mudancaAvisavel = computed(() => {
  const atual = ag.value
  if (!atual || !HORA.test(novaHora.value)) return false
  const inicio = instanteNoFuso(props.fuso, diaLocal(novoDia.value), novaHora.value)
  return moverMudaParaOResponsavel(atual, inicio, novoProfissional.value)
})

async function salvarMudanca(confirmar = false) {
  const atual = ag.value
  if (!atual) return
  tentou.value = true
  erro.value = ''
  if (!HORA.test(novaHora.value)) return

  const inicio = instanteNoFuso(props.fuso, diaLocal(novoDia.value), novaHora.value)
  const outroProfissional = novoProfissional.value !== atual.profissionalId
  if (!moverMudaParaOResponsavel(atual, inicio, novoProfissional.value)) {
    modo.value = 'ver'
    return
  }
  if (aviso.longa.value) return

  enviando.value = 'mudar'
  try {
    const mutacao = await moverAgendamento(
      atual.id,
      {
        inicio,
        versao: atual.versao,
        ...(outroProfissional ? { destino: { profissionalId: novoProfissional.value } } : {}),
        ...(confirmar ? { confirmarConflitos: ['holiday-closed' as const] } : {}),
        ...aviso.corpo(),
      },
      parceiroQuery(),
    )
    modo.value = 'ver'
    bloqueante.value = null
    mudou(mutacao, t('agendamentos.feito.mover'))
    void depoisDoAviso(mutacao)
  } catch (err) {
    const lido = lerErroDaAgenda(err, t('agendamentos.erros.salvar'))
    if (lido.codigo === 'CONFLITO_BLOQUEANTE') {
      const fechado = lido.conflitos.find((conflito) => conflito.severity === 'blocking')
      bloqueante.value = fechado ? frases.frase(fechado) : lido.mensagem
    } else {
      falhou(err)
    }
  } finally {
    enviando.value = null
  }
}

/* --------------------------------------------------------------------------- cancelar */

const motivo = ref<MotivoDoCancelamento | null>(null)

const opcoesDeMotivo = computed(() =>
  MOTIVOS_DE_CANCELAMENTO.map((valor) => ({
    valor,
    rotulo: t(`agendamentos.cancelar.motivos.${valor}`),
  })),
)

function abrirCancelamento() {
  motivo.value = null
  erro.value = ''
  tentou.value = false
  prepararAviso()
  modo.value = 'cancelar'
}

async function cancelar() {
  const atual = ag.value
  if (!atual) return
  tentou.value = true
  erro.value = ''
  if (!motivo.value || aviso.longa.value) return

  enviando.value = 'cancelar'
  try {
    const mutacao = await cancelarAgendamento(
      atual.id,
      { versao: atual.versao, motivo: motivo.value, ...aviso.corpo() },
      parceiroQuery(),
    )
    modo.value = 'ver'
    mudou(mutacao, t('agendamentos.feito.cancelar'))
    void depoisDoAviso(mutacao)
  } catch (err) {
    falhou(err)
  } finally {
    enviando.value = null
  }
}

/* ------------------------------------------------------------------------------ falta */

/** A falta só depois do início (guia 3.2) e só de quem ainda não chegou. */
const podeMarcarFalta = computed(() => {
  const atual = ag.value
  if (!atual || !props.podeEscrever) return false
  if (atual.status !== 'AGENDADO' && atual.status !== 'CONFIRMADO') return false
  return props.relogio.getTime() >= Date.parse(atual.inicio)
})

const comContato = ref(false)
const justificativa = ref<NovaJustificativa>({ canal: 'TELEFONE', motivo: null })
/** Cliente anonimizado: a falta se marca, o contato não (guia 3.3). */
const semContato = ref(false)

function abrirFalta() {
  comContato.value = false
  justificativa.value = { canal: 'TELEFONE', motivo: null }
  erro.value = ''
  tentou.value = false
  modo.value = 'falta'
}

async function salvarFalta() {
  const atual = ag.value
  if (!atual) return
  tentou.value = true
  erro.value = ''
  if (comContato.value && problemaDaJustificativa(justificativa.value, props.hoje)) return

  enviando.value = 'falta'
  try {
    const marcada = await marcarFalta(
      atual.id,
      {
        versao: atual.versao,
        ...(comContato.value
          ? { justificativa: justificativaParaEnviar(justificativa.value) }
          : {}),
      },
      parceiroQuery(),
    )
    modo.value = 'ver'
    mudou(marcada, t('faltas.feito.marcada'))
    if (marcada.obito) emit('obito', marcada.obito)
  } catch (err) {
    const lido = lerErroDaAgenda(err, t('agendamentos.erros.salvar'))
    if (lido.codigo === 'CLIENTE_ANONIMIZADO') {
      semContato.value = true
      comContato.value = false
    }
    if (lido.codigo === 'AGENDAMENTO_ALTERADO' || lido.codigo === 'AGENDAMENTO_STATUS_INVALIDO') {
      falhou(err)
      return
    }
    erro.value = lido.mensagem
  } finally {
    enviando.value = null
  }
}

/** O horário em falta, para o bloco da falta (registros, contato e reagendar). */
const horarioQueFaltou = computed(() => {
  const atual = ag.value
  if (!atual || atual.status !== 'FALTA') return null
  return {
    agendamentoId: atual.id,
    pacienteId: atual.paciente.id,
    pacienteNome: atual.paciente.nome,
    inicio: atual.inicio,
    profissionalId: atual.profissionalId,
    tipoId: atual.tipoId,
  }
})

/* ------------------------------------------------------------------------------- topo */

const titulo = computed(() => {
  if (modo.value === 'editar') return t('agendamentos.editar.titulo')
  if (modo.value === 'mudar') return t('agendamentos.mudar.titulo')
  if (modo.value === 'cancelar') return t('agendamentos.cancelar.titulo')
  if (modo.value === 'falta') return t('faltas.marcar.titulo')
  return ag.value?.paciente.nome ?? t('agendamentos.detalhe.titulo')
})

const icone = computed(() => {
  if (modo.value === 'editar') return 'ph ph-pencil-simple'
  if (modo.value === 'mudar') return 'ph ph-calendar-dots'
  if (modo.value === 'cancelar') return 'ph ph-calendar-x'
  if (modo.value === 'falta') return 'ph ph-user-minus'
  return 'ph ph-calendar-check'
})

const ROTULO_DA_ACAO = {
  'confirmar-presenca': 'agendamentos.acao.confirmar',
  chegada: 'agendamentos.acao.chegada',
  iniciar: 'agendamentos.acao.iniciar',
} as const

const ICONE_DA_ACAO = {
  'confirmar-presenca': 'ph ph-phone-call',
  chegada: 'ph ph-door-open',
  iniciar: 'ph ph-stethoscope',
} as const

/*
 * A situação no selo do horário, com o ícone da grade: cor só quando ela diz algo (confirmado e
 * finalizado em verde, esperando na sala em atenção, falta em risco); agendado e cancelado, neutros.
 */
const SELO_DA_SITUACAO: Record<Agendamento['status'], string> = {
  AGENDADO: '',
  CONFIRMADO: 'ui-selo--ok',
  AGUARDANDO: 'ui-selo--atencao',
  EM_ATENDIMENTO: 'ui-selo--clinica',
  FINALIZADO: 'ui-selo--ok',
  FALTA: 'ui-selo--risco',
  CANCELADO: 'ui-selo--contorno',
}

const ICONE_DA_SITUACAO: Record<Agendamento['status'], string> = {
  AGENDADO: 'ph ph-calendar-blank',
  CONFIRMADO: 'ph ph-check-circle',
  AGUARDANDO: 'ph ph-hourglass-medium',
  EM_ATENDIMENTO: 'ph ph-stethoscope',
  FINALIZADO: 'ph ph-check-square',
  FALTA: 'ph ph-user-minus',
  CANCELADO: 'ph ph-x-circle',
}

/** O histórico recolhido mostra o último passo; aberto, todos, do mais antigo ao mais novo. */
const rastroAberto = ref(false)
watch(
  () => props.agendamento?.id,
  () => {
    rastroAberto.value = false
  },
)
const rastroNaTela = computed(() =>
  rastroAberto.value || rastro.value.length < 2 ? rastro.value : rastro.value.slice(-1),
)

/**
 * O atendimento que o "Iniciar" abriu (E4-01), para quem lê prontuário: durante o atendimento é o
 * passo do pé; finalizado, fica ao lado do "Marcar retorno".
 */
const atendimentoDoHorario = computed(() =>
  ag.value?.atendimentoId && leProntuario.value
    ? `/clinica/atendimento/${ag.value.atendimentoId}`
    : null,
)
const retornoNoPe = computed(() => ag.value?.status === 'FINALIZADO' && props.podeEscrever)

/**
 * O passo que vem a seguir é o único em destaque: antes de chegar, a chegada; aguardando, iniciar.
 * O resto (confirmar presença, editar, mudar, cancelar) fica recolhido em "Mais ações".
 */
const principal = computed(() => {
  const a = acoes.value
  if (a.chegada) return 'chegada' as const
  if (a.iniciar) return 'iniciar' as const
  return null
})

const menu = ref<InstanceType<typeof Menu> | null>(null)

const itensDoMenu = computed<MenuItem[]>(() => {
  const a = acoes.value
  const itens: MenuItem[] = []
  if (a.confirmar) {
    itens.push({
      label: t(ROTULO_DA_ACAO['confirmar-presenca']),
      icon: ICONE_DA_ACAO['confirmar-presenca'],
      command: () => void agir('confirmar-presenca'),
    })
  }
  /* Antes de chegar, iniciar também vale (o servidor grava a chegada junto). */
  if (a.chegada && a.iniciar) {
    itens.push({
      label: t(ROTULO_DA_ACAO.iniciar),
      icon: ICONE_DA_ACAO.iniciar,
      command: () => void agir('iniciar'),
    })
  }
  if (a.editar) {
    itens.push({
      label: t('agendamentos.acao.editar'),
      icon: 'ph ph-pencil-simple',
      command: abrirEdicao,
    })
  }
  if (a.mover) {
    itens.push({
      label: t('agendamentos.acao.mudar'),
      icon: 'ph ph-calendar-dots',
      command: abrirMudanca,
    })
  }
  if (a.cancelar) {
    if (itens.length) itens.push({ separator: true })
    itens.push({
      label: t('agendamentos.cancelar.titulo'),
      icon: 'ph ph-calendar-x',
      command: abrirCancelamento,
    })
  }
  return itens
})
</script>

<template>
  <Drawer
    v-model:visible="visible"
    position="right"
    :modal="false"
    :dismissable="false"
    :block-scroll="false"
    class="cadastro-gaveta"
    :style="{ width: `min(${LARGURA}, 100vw)` }"
  >
    <template #header>
      <!-- Ver: quem é, de relance (o rosto, o nome e o responsável, com o caminho da ficha). -->
      <div v-if="ag && modo === 'ver'" class="agv-cabeca">
        <PetAvatar
          :nome="ag.paciente.nome"
          :iniciais="iniciais(ag.paciente.nome)"
          :especie="ESPECIE_DO_AVATAR[ag.paciente.especie] ?? null"
          :foto-url="ag.paciente.fotoUrl"
          tamanho="md"
        />
        <span class="agv-cabeca__texto">
          <h2 class="agv-cabeca__titulo">
            <bdi>{{ ag.paciente.nome }}</bdi>
          </h2>
          <span class="agv-cabeca__meta">
            <span>{{
              t('agendamentos.detalhe.responsavel', { nome: ag.paciente.clienteNome })
            }}</span>
            <span v-if="semCanalAgora" class="ui-selo ui-selo--atencao">
              <i class="ph ph-phone" aria-hidden="true" />
              {{ t('agendamentos.aviso.semCanalSelo') }}
            </span>
            <RouterLink class="agv-cabeca__ficha" :to="`/clinica/ficha/${ag.paciente.id}`">
              {{ t('agendamentos.detalhe.abrirFicha') }}
              <i class="ph ph-arrow-right" aria-hidden="true" />
            </RouterLink>
          </span>
        </span>
      </div>
      <h2 v-else class="eg-titulo">
        <span class="ui-ladrilho ui-ladrilho--lugar" aria-hidden="true">
          <i :class="icone" />
        </span>
        {{ titulo }}
      </h2>
    </template>

    <div class="eg">
      <template v-if="ag">
        <!-- Ver -->
        <template v-if="modo === 'ver'">
          <!--
          Gravou com aviso e não há canal no app: o aviso não chegou. O WhatsApp leva a mensagem
          pronta do horário e o convite resolve os próximos avisos (sem botão de ligar: o número fica
          escrito).
        -->
          <section v-if="ligar" class="agv__ligar" role="status">
            <i class="ph ph-bell-slash" aria-hidden="true" />
            <div class="agv__ligar-corpo">
              <strong>{{ t('agendamentos.aviso.semCanal') }}</strong>
              <span class="ui-num">{{
                ligar.telefone ? `${ligar.nome} · ${telefoneNaTela(ligar.telefone)}` : ligar.nome
              }}</span>
              <div class="agv__ligar-acoes">
                <Button
                  as="a"
                  :href="whatsappDoResponsavel"
                  target="_blank"
                  rel="noopener noreferrer"
                  size="small"
                  icon="ph ph-whatsapp-logo"
                  :label="t('agendamentos.aviso.resolver.whatsapp')"
                />
                <Button
                  v-if="pacienteDoConvite"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-device-mobile"
                  :label="t('agendamentos.aviso.resolver.convidar')"
                  @click="convidando = true"
                />
              </div>
              <span v-if="pacienteDoConvite" class="agv__ligar-dica">{{
                t('agendamentos.aviso.resolver.dica')
              }}</span>
            </div>
          </section>

          <!--
          O horário de relance, a única caixa da gaveta: a hora e a situação em cima, o dia embaixo;
          depois o quê, com quem, onde e a conta; os avisos do servidor e a observação no fim.
        -->
          <section
            class="agv__resumo ui-poco"
            :aria-label="t('agendamentos.detalhe.titulo')"
            :aria-busy="relendo"
            data-resumo-do-horario
          >
            <div class="agv__resumo-topo">
              <p class="agv__horas">
                <bdi dir="ltr" class="ui-num">{{
                  `${ag.inicio.slice(11, 16)}–${ag.fim.slice(11, 16)}`
                }}</bdi>
              </p>
              <span class="ui-selo" :class="SELO_DA_SITUACAO[ag.status]" data-situacao>
                <i :class="ICONE_DA_SITUACAO[ag.status]" aria-hidden="true" />
                {{ t(`agendamentos.status.${ag.status}`) }}
              </span>
            </div>
            <p class="agv__dia">
              {{ frases.diaPorExtenso(ag.inicio.slice(0, 10)) }} ·
              <span class="ui-num">{{ frases.duracao(ag.duracaoMinutos) }}</span>
            </p>

            <dl class="agv__dados">
              <div>
                <dt>{{ t('agendamentos.detalhe.tipo') }}</dt>
                <dd>
                  {{ nomeDoTipo(ag.tipoId) }}
                  <span v-if="ag.encaixe" class="ui-selo">{{ t('agendamentos.encaixe') }}</span>
                </dd>
              </div>
              <div>
                <dt>{{ t('agendamentos.detalhe.profissional') }}</dt>
                <dd>{{ nomeDoProfissional(ag.profissionalId) }}</dd>
              </div>
              <div v-if="nomesDasSalas">
                <dt>{{ t('agendamentos.detalhe.salas', ag.salaIds.length) }}</dt>
                <dd>{{ nomesDasSalas }}</dd>
              </div>
              <!-- A conta do atendimento (PJ-X9AUVP): a situação e o caminho para cobrar. -->
              <div v-if="contaDoHorario" data-conta-do-horario>
                <dt class="ui-num">
                  {{ t('financeiro.contaNaLinha.numero', { numero: contaDoHorario.numero }) }}
                </dt>
                <dd>
                  <ContaNaLinha :conta="contaDoHorario" />
                  <RouterLink
                    class="agv__link"
                    :to="`/clinica/caixa/conta/${encodeURIComponent(contaDoHorario.id)}`"
                    data-abrir-conta-do-horario
                  >
                    {{ t('financeiro.contaNaLinha.abrir') }}
                    <i class="ph ph-arrow-right" aria-hidden="true" />
                  </RouterLink>
                </dd>
              </div>
            </dl>

            <!-- Os avisos do servidor: a urgência no ícone, a frase em tinta. -->
            <ul
              v-if="avisos.length"
              class="agv__avisos"
              :aria-label="t('agendamentos.detalhe.avisos')"
            >
              <li
                v-for="(aviso, indice) in avisos"
                :key="`${aviso.kind}-${indice}`"
                :class="`agv__aviso--${aviso.severity}`"
              >
                <i :class="ICONE_DO_AVISO[aviso.severity]" aria-hidden="true" />
                <span>{{ frases.frase(aviso) }}</span>
              </li>
            </ul>

            <div v-if="ag.observacao" class="agv__observacao">
              <span class="agv__observacao-rotulo">{{ t('agendamentos.detalhe.observacao') }}</span>
              <p>{{ ag.observacao }}</p>
            </div>
          </section>

          <!-- A falta: em que pé está, os registros, o contato e o reagendar. -->
          <FaltaDoHorario
            v-if="horarioQueFaltou"
            :falta="horarioQueFaltou"
            :fuso="fuso"
            :profissionais="profissionais"
            :pode-escrever="podeEscrever"
            :pode-obito="podeObito"
            :hoje="hoje"
            @justificado="(obito) => emit('justificado', obito)"
            @reagendado="(mutacao) => emit('mudou', mutacao, t('faltas.feito.reagendada'))"
          />

          <!-- A triagem (PJ-D9JIC4): a queixa e o sinal, na chegada e na sala de espera. -->
          <TriagemDoHorario
            ref="triagemDoHorario"
            class="agv__secao"
            ladrilho
            :agendamento-id="ag.id"
            :status="ag.status"
            :fuso="fuso"
            :pode-escrever="podeEscrever"
            :banho="ehBanho"
            @alterado="(mensagem) => emit('alterado', mensagem)"
          />

          <!-- A pré-consulta do app (E3-07): recolhida até alguém pedir para ler. -->
          <PreConsultaDoHorario
            v-if="ag.status !== 'CANCELADO'"
            class="agv__secao"
            :agendamento-id="ag.id"
            :fuso="fuso"
          />

          <!-- O histórico: recolhido, o último passo; aberto, todos. -->
          <section class="eg__secao agv__secao" :aria-labelledby="`agv-rastro-${ag.id}`">
            <header class="agv__secao-cabeca">
              <h3 :id="`agv-rastro-${ag.id}`" class="agv__titulo">
                <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
                  <i class="ph ph-clock-counter-clockwise" />
                </span>
                {{ t('agendamentos.detalhe.rastro') }}
              </h3>
              <Button
                v-if="rastro.length > 1"
                type="button"
                size="small"
                severity="secondary"
                outlined
                :icon="rastroAberto ? 'ph ph-caret-up' : 'ph ph-caret-down'"
                :label="
                  rastroAberto
                    ? t('agendamentos.detalhe.rastroRecolher')
                    : t('agendamentos.detalhe.rastroVer', { n: rastro.length })
                "
                :aria-expanded="rastroAberto"
                :aria-controls="`agv-rastro-lista-${ag.id}`"
                data-ver-rastro
                @click="rastroAberto = !rastroAberto"
              />
            </header>
            <ul :id="`agv-rastro-lista-${ag.id}`" class="agv__rastro">
              <li v-for="linha in rastroNaTela" :key="linha.texto">
                <i :class="linha.icone" aria-hidden="true" />
                <span>{{ linha.texto }}</span>
              </li>
            </ul>
          </section>
        </template>

        <!-- Editar -->
        <form
          v-else-if="modo === 'editar'"
          id="agendamento-editar"
          class="eg"
          novalidate
          @submit.prevent="salvarEdicao"
        >
          <p class="eg__dica">
            {{ ag.paciente.nome }} · {{ frases.diaPorExtenso(ag.inicio.slice(0, 10)) }},
            {{ ag.inicio.slice(11, 16) }}
          </p>
          <div class="eg__linha">
            <section class="eg__secao">
              <label class="eg__rotulo" for="ag-editar-tipo">{{
                t('agendamentos.detalhe.tipo')
              }}</label>
              <Select
                :model-value="tipoId"
                input-id="ag-editar-tipo"
                :options="opcoesDeTipo"
                option-label="rotulo"
                option-value="valor"
                :disabled="Boolean(enviando)"
                @update:model-value="trocarTipo"
              />
            </section>
            <section class="eg__secao">
              <label class="eg__rotulo" for="ag-editar-duracao">{{
                t('agendamentos.marcar.duracao')
              }}</label>
              <InputNumber
                v-model="duracao"
                input-id="ag-editar-duracao"
                :min="DURACAO_MIN"
                :max="DURACAO_MAX"
                :step="DURACAO_PASSO"
                :suffix="` ${t('agendamentos.duracao.sufixo')}`"
                show-buttons
                :disabled="Boolean(enviando)"
              />
            </section>
          </div>
          <section class="eg__secao">
            <label class="eg__rotulo" for="ag-editar-salas">{{
              t('agendamentos.marcar.salas')
            }}</label>
            <MultiSelect
              v-model="salaIds"
              input-id="ag-editar-salas"
              :options="opcoesDeSala"
              option-label="rotulo"
              option-value="valor"
              :selection-limit="4"
              display="chip"
              :invalid="tentou && Boolean(problemaDaEdicao) && !salaIds.length"
              :disabled="Boolean(enviando)"
            />
          </section>
          <section class="eg__secao">
            <label class="eg__rotulo" for="ag-editar-observacao">
              {{ t('agendamentos.detalhe.observacao') }}
              <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
            </label>
            <Textarea
              id="ag-editar-observacao"
              v-model="observacao"
              rows="3"
              auto-resize
              :maxlength="OBSERVACAO_MAX"
              :disabled="Boolean(enviando)"
            />
            <small class="eg__dica">{{ t('agendamentos.marcar.observacaoDica') }}</small>
          </section>
          <label class="agv__chave">
            <span>
              <strong>{{ t('agendamentos.encaixe') }}</strong>
              <small>{{ t('agendamentos.marcar.encaixeDica') }}</small>
            </span>
            <ToggleSwitch v-model="encaixe" :disabled="Boolean(enviando)" />
          </label>
        </form>

        <!-- Mudar o horário -->
        <form
          v-else-if="modo === 'mudar'"
          id="agendamento-mudar"
          class="eg"
          novalidate
          @submit.prevent="salvarMudanca()"
        >
          <p class="eg__dica">{{ t('agendamentos.mudar.dica') }}</p>
          <section class="eg__secao">
            <span id="ag-mudar-dia" class="eg__rotulo">{{ t('agendamentos.marcar.dia') }}</span>
            <DatePicker
              v-model="novoDia"
              inline
              aria-labelledby="ag-mudar-dia"
              class="agv__calendario"
              :disabled="Boolean(enviando)"
            />
          </section>
          <div class="eg__linha">
            <section class="eg__secao">
              <label class="eg__rotulo" for="ag-mudar-hora">{{
                t('agendamentos.marcar.hora')
              }}</label>
              <InputMask
                id="ag-mudar-hora"
                v-model="novaHora"
                mask="99:99"
                :auto-clear="false"
                :invalid="tentou && !HORA.test(novaHora)"
                :disabled="Boolean(enviando)"
              />
            </section>
            <section class="eg__secao">
              <label class="eg__rotulo" for="ag-mudar-profissional">{{
                t('agendamentos.detalhe.profissional')
              }}</label>
              <Select
                v-model="novoProfissional"
                input-id="ag-mudar-profissional"
                :options="profissionais"
                option-label="nome"
                option-value="id"
                :disabled="Boolean(enviando)"
              />
            </section>
          </div>
          <AvisoAoResponsavelCampos
            v-if="mudancaAvisavel"
            :aviso="aviso"
            :prefixo="`ag-mudar-aviso-${ag.id}`"
            :desabilitado="Boolean(enviando)"
          />
          <div v-if="bloqueante" class="agv__confirmar" role="alert">
            <p>
              <i class="ph ph-prohibit" aria-hidden="true" />
              <span>{{ bloqueante }}</span>
            </p>
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              :label="t('agendamentos.marcar.mesmoAssim')"
              :loading="enviando === 'mudar'"
              @click="salvarMudanca(true)"
            />
          </div>
        </form>

        <!-- Marcar a falta, com o contato junto se já houve -->
        <form
          v-else-if="modo === 'falta'"
          id="agendamento-falta"
          class="eg"
          novalidate
          @submit.prevent="salvarFalta"
        >
          <p class="eg__dica">
            {{
              t('faltas.marcar.dica', {
                paciente: ag.paciente.nome,
                hora: ag.inicio.slice(11, 16),
              })
            }}
          </p>
          <label v-if="!semContato" class="agv__chave">
            <span>
              <strong>{{ t('faltas.marcar.comContato') }}</strong>
              <small>{{ t('faltas.marcar.comContatoDica') }}</small>
            </span>
            <ToggleSwitch v-model="comContato" :disabled="Boolean(enviando)" />
          </label>
          <JustificativaCampos
            v-if="comContato && !semContato"
            v-model="justificativa"
            :prefixo="`falta-${ag.id}`"
            :pode-obito="podeObito"
            :tentou="tentou"
            :desabilitado="Boolean(enviando)"
            :hoje="hoje"
          />
        </form>

        <!-- Cancelar -->
        <form v-else id="agendamento-cancelar" class="eg" novalidate @submit.prevent="cancelar">
          <p class="eg__dica">
            {{
              t('agendamentos.cancelar.dica', {
                paciente: ag.paciente.nome,
                quando: `${frases.diaNaFrase(ag.inicio.slice(0, 10))}, ${ag.inicio.slice(11, 16)}`,
              })
            }}
          </p>
          <section class="eg__secao">
            <label class="eg__rotulo" for="ag-cancelar-motivo">{{
              t('agendamentos.cancelar.motivo')
            }}</label>
            <Select
              v-model="motivo"
              input-id="ag-cancelar-motivo"
              :options="opcoesDeMotivo"
              option-label="rotulo"
              option-value="valor"
              :placeholder="t('agendamentos.cancelar.escolha')"
              :invalid="tentou && !motivo"
              :disabled="Boolean(enviando)"
            />
            <small v-if="tentou && !motivo" class="eg__invalido">{{
              t('agendamentos.cancelar.semMotivo')
            }}</small>
          </section>
          <AvisoAoResponsavelCampos
            :aviso="aviso"
            :prefixo="`ag-cancelar-aviso-${ag.id}`"
            :desabilitado="Boolean(enviando)"
          />
        </form>

        <!--
        O comprovante dos avisos (E3-06): montado em todos os modos para ler uma vez ao abrir e
        reler depois de uma escrita com aviso; à vista só no "ver", depois do histórico.
      -->
        <AvisosDoHorario
          v-show="modo === 'ver'"
          ref="comprovante"
          class="agv__secao"
          :agendamento-id="ag.id"
          :nome-do-usuario="nomeDeQuemPediu"
          @canal="(valor) => (semCanalAgora = valor)"
        />
      </template>
    </div>

    <template #footer>
      <div class="agv__rodape">
        <!-- O erro da escrita fica junto do botão que a pediu, à vista com a gaveta rolada. -->
        <p
          v-if="ag && (erro || (tentou && modo === 'editar' && problemaDaEdicao))"
          class="eg__erro"
          role="alert"
        >
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro || problemaDaEdicao }}</span>
        </p>

        <div class="eg__pe">
          <template v-if="ag && modo === 'ver'">
            <div class="agv__pe">
              <template v-if="itensDoMenu.length">
                <Button
                  type="button"
                  severity="secondary"
                  outlined
                  icon="ph ph-dots-three"
                  :label="t('agendamentos.acao.mais')"
                  aria-haspopup="true"
                  :loading="Boolean(enviando) && enviando !== principal"
                  :disabled="Boolean(enviando)"
                  @click="menu?.toggle($event)"
                />
                <Menu ref="menu" :model="itensDoMenu" popup />
              </template>
              <div class="agv__passos">
                <Button
                  v-if="podeMarcarFalta"
                  type="button"
                  severity="secondary"
                  outlined
                  icon="ph ph-user-minus"
                  :label="t('faltas.marcar.titulo')"
                  :disabled="Boolean(enviando)"
                  @click="abrirFalta"
                />
                <Button
                  v-if="principal"
                  type="button"
                  :icon="ICONE_DA_ACAO[principal]"
                  :label="t(ROTULO_DA_ACAO[principal])"
                  :loading="enviando === principal"
                  :disabled="Boolean(enviando) && enviando !== principal"
                  @click="agir(principal)"
                />
                <template v-else>
                  <!-- O atendimento que o "Iniciar" abriu (E4-01): o passo do pé enquanto ele corre. -->
                  <Button
                    v-if="atendimentoDoHorario"
                    :as="RouterLink"
                    :to="atendimentoDoHorario"
                    icon="ph ph-note-pencil"
                    :label="t('atendimento.abrirDoHorario')"
                    :severity="retornoNoPe ? 'secondary' : undefined"
                    :outlined="retornoNoPe"
                    data-abrir-atendimento
                  />
                  <Button
                    v-if="retornoNoPe"
                    type="button"
                    icon="ph ph-arrow-clockwise"
                    :label="t('agendamentos.acao.retorno')"
                    @click="emit('retorno', ag)"
                  />
                  <Button
                    v-if="!atendimentoDoHorario && !retornoNoPe"
                    type="button"
                    severity="secondary"
                    outlined
                    :label="t('agenda.config.expediente.fechar')"
                    @click="visible = false"
                  />
                </template>
              </div>
            </div>
          </template>

          <template v-else-if="ag">
            <Button
              type="button"
              severity="secondary"
              outlined
              :label="t('agendamentos.voltar')"
              :disabled="Boolean(enviando)"
              @click="modo = 'ver'"
            />
            <Button
              v-if="modo === 'editar'"
              type="submit"
              form="agendamento-editar"
              icon="ph ph-check"
              :label="t('cadastro.salvar')"
              :loading="enviando === 'editar'"
            />
            <Button
              v-else-if="modo === 'mudar'"
              type="submit"
              form="agendamento-mudar"
              icon="ph ph-check"
              :label="t('agendamentos.mudar.salvar')"
              :loading="enviando === 'mudar' && !bloqueante"
              :disabled="Boolean(bloqueante)"
            />
            <Button
              v-else-if="modo === 'falta'"
              type="submit"
              form="agendamento-falta"
              icon="ph ph-user-minus"
              :label="t('faltas.marcar.titulo')"
              :loading="enviando === 'falta'"
            />
            <Button
              v-else
              type="submit"
              form="agendamento-cancelar"
              severity="danger"
              icon="ph ph-calendar-x"
              :label="t('agendamentos.cancelar.confirmar')"
              :loading="enviando === 'cancelar'"
            />
          </template>
        </div>
      </div>
    </template>
  </Drawer>

  <!-- O convite para o app, por cima da gaveta do horário (abre só pelo bloco "sem canal"). -->
  <LigarAoAppGaveta v-model:visible="convidando" :paciente="pacienteDoConvite" />
</template>

<style scoped>
/* ------------------------------------------------------------------------------ cabeçalho */

.agv-cabeca {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 12px;
}

.agv-cabeca__texto {
  display: grid;
  min-width: 0;
  gap: 3px;
}

.agv-cabeca__titulo {
  margin: 0;
  color: var(--tinta);
  font-size: 18px;
  font-weight: 650;
  letter-spacing: -0.01em;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.agv-cabeca__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  color: var(--tinta-2);
  font-size: 13px;
}

.agv-cabeca__ficha,
.agv__link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--tinta);
  font-size: 13px;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
}

[dir='rtl'] .agv-cabeca__ficha .ph-arrow-right,
[dir='rtl'] .agv__link .ph-arrow-right {
  transform: scaleX(-1);
}

/* ------------------------------------------------------------------ o horário, de relance */

.agv__resumo {
  display: grid;
  gap: 12px;
  padding: 16px 18px;
}

.agv__resumo-topo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 12px;
}

.agv__horas {
  margin: 0;
  color: var(--tinta);
  font-size: 22px;
  font-weight: 650;
  letter-spacing: -0.02em;
  line-height: 1.15;
}

.agv__dia {
  margin: -8px 0 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

/*
 * Na caixa em véu, o selo sem cor (agendado, cancelado, encaixe) é papel: o fundo neutro dele é o
 * mesmo tom do véu e sumia, sobretudo no escuro.
 */
.agv__resumo
  .ui-selo:not(
    .ui-selo--ok,
    .ui-selo--atencao,
    .ui-selo--risco,
    .ui-selo--clinica,
    .ui-selo--lugar
  ) {
  background: var(--superficie);
}

/* O rótulo numa coluna só, na largura do maior: os valores começam todos no mesmo lugar. */
.agv__dados {
  display: grid;
  align-items: baseline;
  gap: 8px 16px;
  margin: 0;
  padding-top: 12px;
  border-top: 1px solid var(--linha-suave);
  grid-template-columns: max-content minmax(0, 1fr);
}

.agv__dados > div {
  display: contents;
}

.agv__dados dt {
  color: var(--tinta-2);
  font-size: 13px;
}

.agv__dados dd {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 550;
  overflow-wrap: anywhere;
}

.agv__resumo > .agv__avisos,
.agv__resumo > .agv__observacao {
  padding-top: 12px;
  border-top: 1px solid var(--linha-suave);
}

.agv__observacao {
  display: grid;
  gap: 2px;
}

.agv__observacao-rotulo {
  color: var(--tinta-2);
  font-size: 13px;
}

.agv__observacao p {
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.5;
  overflow-wrap: anywhere;
  white-space: pre-line;
}

/* ------------------------------------------------------------------------- as seções */

/* Cada assunto depois da caixa do horário: o fio em cima, o título com o ladrilho. */
.agv__secao {
  padding-top: 18px;
  border-top: 1px solid var(--linha);
}

/* O título de cada seção: o ladrilho e o nome, menores que o do cabeçalho. */
.agv__titulo {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
  margin: 0;
  color: var(--tinta);
  font-size: 15.5px;
  font-weight: 650;
  letter-spacing: -0.01em;
  line-height: 1.3;
}

.agv__secao-cabeca {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.agv__ligar {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin: 0;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 13.5px;
}

.agv__ligar > i {
  margin-top: 2px;
  font-size: 16px;
}

.agv__ligar-corpo {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.agv__ligar-acoes {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.agv__ligar-dica {
  margin-top: 2px;
  font-size: 12.5px;
}

.agv__ligar strong {
  font-weight: 650;
}

.agv__avisos,
.agv__rastro {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13.5px;
}

.agv__avisos li,
.agv__rastro li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--tinta);
}

.agv__avisos i,
.agv__rastro i {
  margin-top: 2px;
  font-size: 15px;
}

.agv__rastro li {
  color: var(--tinta-2);
}

.agv__aviso--blocking i {
  color: var(--risco-tinta);
}

.agv__aviso--warning i {
  color: var(--atencao-tinta);
}

.agv__aviso--info i {
  color: var(--tinta-2);
}

.agv__chave {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  cursor: pointer;
}

.agv__chave span {
  display: grid;
  gap: 2px;
}

.agv__chave strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.agv__chave small {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.agv__calendario {
  justify-self: start;
}

.agv__confirmar {
  display: grid;
  gap: 8px;
}

.agv__confirmar p {
  display: flex;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 13.5px;
}

.agv__confirmar i {
  margin-top: 2px;
  color: var(--risco-tinta);
}

.agv__confirmar :deep(.p-button) {
  justify-self: start;
}

.agv__pe {
  display: flex;
  width: 100%;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.agv__passos {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-inline-start: auto;
}

/* O pé: o erro da escrita (quando houver) em cima dos botões. */
.agv__rodape {
  display: grid;
  width: 100%;
  gap: 10px;
}
</style>
