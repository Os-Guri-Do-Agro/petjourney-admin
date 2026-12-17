/**
 * A ficha cirúrgica da demonstração (guia `dezembro/guias/cirurgia-e-anestesia.md`; PJ-NHSIRS,
 * PJ-T5R6YP e PJ-8CW620): as fichas por atendimento e as regras da API que a tela usa.
 *
 * A clínica de exemplo tem a castração do Duque (rottweiler de quase dois anos, 08:30 de hoje, o
 * Dr. Bruno operando e o Dr. Rafael na anestesia). Às 10:40 ele está em recuperação: o checklist
 * do pré conferido, a ficha anestésica, os fármacos com a conta da dose, a monitoração (com um ponto
 * anulado), uma hipotensão leve, a conversa com o responsável e metade do checklist do pós. Falta o
 * resto do pós e a alta, para quem demonstra fazer. A história é montada pelas mesmas funções das
 * rotas, na ordem e na hora de cada passo: em outra hora (`?hora=`), a ficha tem só o que já
 * aconteceu.
 *
 * O histórico de outro paciente: a desobstrução uretral da Lasanha (emergência de novembro), com
 * alta para a internação.
 *
 * Fora da demonstração (a tela só mostra a mensagem da API): a citação de fármacos no texto da
 * observação e da conduta (`CIRURGIA_CONTROLADO_SEM_REGISTRO`, `CIRURGIA_TEXTO_LONGO_DEMAIS`), o
 * peso implausível e os limites de taxa.
 */
import {
  CONDUTA_MAX,
  CONDUTA_MIN,
  EQUIPE_MAX,
  FASES_ABERTAS,
  FASES_DA_FICHA,
  FASES_DA_MONITORACAO,
  FASES_DO_MOMENTO,
  FARMACOS_MAX,
  INSTRUCOES_DE_ALTA_MAX,
  INSTRUCOES_DE_ALTA_MIN,
  INTERCORRENCIAS_MAX,
  ITENS_DE_JEJUM,
  ITENS_POS,
  ITENS_PRE,
  JEJUM_MAX_HORAS,
  JUSTIFICATIVA_MAX,
  JUSTIFICATIVA_MIN,
  MEDIDAS_DO_PONTO,
  MOTIVO_DA_ANULACAO_MAX,
  MOTIVO_DA_ANULACAO_MIN,
  MOTIVO_DO_CANCELAMENTO_MAX,
  MOTIVO_DO_CANCELAMENTO_MIN,
  NOTA_DO_CONTATO_MAX,
  NOTA_DO_PONTO_MAX,
  PONTOS_MAX,
  PROCEDIMENTO_MAX,
  PROCEDIMENTO_MIN,
  RETIRADA_DE_PONTOS_MAX,
  RETIRADA_DE_PONTOS_MIN,
  TIPOS_COM_CIRURGIA,
  type Alta,
  type AvisoConfirmavel,
  type Cirurgia,
  type EdicaoDaCirurgia,
  type FaseDaFicha,
  type Farmaco,
  type FarmacoRegistrado,
  type FichaAnestesica,
  type ItemDoChecklist,
  type Liberacao,
  type Marcacao,
  type MarcacaoDoItem,
  type MembroDaEquipe,
  type MembroNaFicha,
  type Momento,
  type NovaCirurgia,
  type NovaIntercorrencia,
  type NovoContato,
  type NovoFarmaco,
  type NovoPonto,
  type PedidoDeFarmaco,
  type Ponto,
  type PontoRegistrado,
  type PreviaDoFarmaco,
} from '@/service/parceiro/cirurgia-service'

import { AGENDAMENTOS } from '../base/agenda'
import { paciente } from '../base/cadastro'
import { profissional, sala } from '../base/clinica'
import { agora, agoraIso, FUSO, hoje, instante, somarDias, somarMinutos } from '../relogio'
import { normalizar } from '../roteador'
import { ErroDaDemo } from './agenda-grade'
import { historicoDoPaciente } from './exames'
import { INTERNACOES } from './internacao'
import {
  documentosDoPaciente,
  registroDoAtendimento,
  type RegistroDoAtendimento,
} from './prontuario'
import {
  faixaDoVital,
  faixaEtariaDe,
  fracionar,
  medicamento,
  statusDoVital,
} from './prontuario-catalogos'

/** Quem usa a demonstração (a dona, veterinária com CRMV e todas as permissões). */
export const QUEM_USA = 'demo-prof-marina'

const BRUNO = 'demo-prof-bruno'
const RAFAEL = 'demo-prof-rafael'
const LUCAS = 'demo-prof-lucas'
const CAMILA = 'demo-prof-camila'
const MARINA = 'demo-prof-marina'

const INDISPENSAVEIS: readonly ItemDoChecklist[] = [
  'IDENTIFICACAO_DO_PACIENTE',
  'PESO_CONFERIDO',
  'ALERGIAS_CONFERIDAS',
]

/** O preparo do tipo "Cirurgia eletiva" (o mesmo de `rotas/acompanhamento.ts`). */
const JEJUM_DA_CIRURGIA = { alimentoHoras: 8, aguaHoras: 2 }

const FICHAS = new Map<string, Cirurgia>()

let sequencia = 0
function novoId(prefixo: string) {
  sequencia += 1
  return `demo-${prefixo}-${String(sequencia).padStart(4, '0')}`
}

const falha = (status: number, codigo: string, mensagem: string, extra = {}) =>
  new ErroDaDemo(status, codigo, mensagem, extra)

const ms = (iso: string) => Date.parse(iso)
const arredondar = (n: number, casas = 3) => Math.round(n * 10 ** casas) / 10 ** casas
const tamanho = (texto: unknown) => (typeof texto === 'string' ? [...texto.trim()].length : 0)

/* ------------------------------------------------------------------------------ a leitura */

function registroDe(atendimentoId: string) {
  const r = registroDoAtendimento(atendimentoId)
  if (!r) throw falha(404, 'ATENDIMENTO_NAO_ENCONTRADO', 'Atendimento não encontrado.')
  return r
}

/** A ficha com o que muda fora dela (a situação do atendimento). */
function comoAPI(f: Cirurgia): Cirurgia {
  const r = registroDoAtendimento(f.atendimentoId)
  return structuredClone({ ...f, atendimentoStatus: r?.status ?? f.atendimentoStatus })
}

export function lerFicha(atendimentoId: string): Cirurgia {
  semear()
  registroDe(atendimentoId)
  const f = FICHAS.get(atendimentoId)
  if (!f) {
    throw falha(404, 'CIRURGIA_NAO_ABERTA', 'Este atendimento ainda não tem ficha cirúrgica.')
  }
  return comoAPI(f)
}

/** A ficha guardada, para as escritas (sem a cópia). */
function fichaDe(atendimentoId: string) {
  semear()
  const r = registroDe(atendimentoId)
  const f = FICHAS.get(atendimentoId)
  if (!f) {
    throw falha(404, 'CIRURGIA_NAO_ABERTA', 'Este atendimento ainda não tem ficha cirúrgica.')
  }
  if (r.status === 'ANULADO') {
    throw falha(409, 'ATENDIMENTO_ANULADO', 'O atendimento foi anulado: a ficha só se lê.')
  }
  return { f, r }
}

/** As escritas da ficha (não a liberação) pedem o atendimento aberto. */
function abertoParaEscrita(r: RegistroDoAtendimento) {
  if (r.status !== 'RASCUNHO') {
    throw falha(
      409,
      'ATENDIMENTO_FINALIZADO',
      'O atendimento já foi finalizado: a ficha cirúrgica só se lê.',
    )
  }
}

function conferirVersao(f: Cirurgia, versao: unknown) {
  if (versao !== f.versao) {
    throw falha(
      409,
      'CIRURGIA_ALTERADA',
      'A ficha cirúrgica foi alterada por outra pessoa. Veja o que mudou e faça de novo.',
      { versaoAtual: f.versao },
    )
  }
}

function conferirFase(f: Cirurgia, fases: readonly FaseDaFicha[]) {
  if (!fases.includes(f.fase)) {
    throw falha(
      409,
      'CIRURGIA_FASE_INVALIDA',
      'Isto não pode ser feito na fase atual da cirurgia.',
      {
        faseAtual: f.fase,
      },
    )
  }
}

function noFuturo(iso: string) {
  return ms(iso) > agora().getTime() + 60_000
}

function conferirHorario(iso: unknown, reason = 'NO_FUTURO') {
  if (typeof iso !== 'string' || Number.isNaN(ms(iso))) {
    throw falha(400, 'CIRURGIA_HORARIO_INVALIDO', 'Informe o horário.', { reason: 'AUSENTE' })
  }
  if (noFuturo(iso)) {
    throw falha(400, 'CIRURGIA_HORARIO_INVALIDO', 'O horário não pode estar no futuro.', { reason })
  }
}

/* ------------------------------------------------------------------------- a equipe */

function crmvDe(id: string) {
  const p = profissional(id)
  return p?.conselho === 'CRMV' && p.registro ? `CRMV-${p.uf} ${p.registro}` : null
}

function membroNaFicha(m: MembroDaEquipe): MembroNaFicha {
  const p = profissional(m.profissionalId)
  return {
    profissionalId: m.profissionalId,
    papel: m.papel,
    nome: p?.nome ?? 'Profissional da clínica',
    conselho: p?.conselho ?? 'NENHUM',
    registro: p?.registro ?? null,
    uf: p?.uf ?? null,
    crmv: crmvDe(m.profissionalId),
  }
}

function nomeDe(id: string) {
  return profissional(id)?.nome ?? null
}

function conferirEquipe(equipe: unknown): MembroDaEquipe[] {
  const lista = Array.isArray(equipe) ? (equipe as MembroDaEquipe[]) : []
  const invalida = (reason: string, mensagem: string) =>
    falha(400, 'CIRURGIA_EQUIPE_INVALIDA', mensagem, { reason })
  if (lista.length > EQUIPE_MAX) {
    throw invalida('EQUIPE_GRANDE_DEMAIS', `A equipe tem no máximo ${EQUIPE_MAX} pessoas.`)
  }
  const cirurgioes = lista.filter((m) => m.papel === 'CIRURGIAO')
  if (cirurgioes.length !== 1) {
    throw invalida('UM_CIRURGIAO', 'A equipe precisa de um cirurgião, e só um.')
  }
  if (lista.filter((m) => m.papel === 'ANESTESISTA').length > 1) {
    throw invalida('UM_ANESTESISTA', 'A equipe tem no máximo um anestesista.')
  }
  const repetido = lista.some((m, i) =>
    lista.some((o, j) => j < i && o.profissionalId === m.profissionalId && o.papel === m.papel),
  )
  if (repetido) throw invalida('MEMBRO_REPETIDO', 'A mesma pessoa está duas vezes no mesmo papel.')
  for (const m of lista) {
    const p = profissional(m.profissionalId)
    if (!p || !p.ativo) {
      throw invalida(
        'PROFISSIONAL_INVALIDO',
        'Um profissional da equipe não está ativo na clínica.',
      )
    }
    if ((m.papel === 'CIRURGIAO' || m.papel === 'ANESTESISTA') && !crmvDe(p.id)) {
      throw falha(
        422,
        'CIRURGIA_EQUIPE_SEM_CRMV',
        `${p.nome} não tem CRMV conferido: não pode ser ${m.papel === 'CIRURGIAO' ? 'o cirurgião' : 'o anestesista'}.`,
        { reason: 'SEM_CRMV', papel: m.papel },
      )
    }
  }
  return lista
}

function conferirSala(salaId: unknown, emergencia: boolean) {
  if (salaId == null || salaId === '') {
    if (emergencia) return null
    throw falha(422, 'CIRURGIA_SALA_INVALIDA', 'Escolha a sala de cirurgia.', {
      reason: 'SALA_OBRIGATORIA',
    })
  }
  const s = sala(String(salaId))
  if (!s || !s.ativa || s.tipo !== 'CIRURGIA') {
    throw falha(422, 'CIRURGIA_SALA_INVALIDA', 'A sala escolhida não é de cirurgia.', {
      reason: 'SALA_NAO_CIRURGICA',
    })
  }
  return { id: s.id, nome: s.nome }
}

/* -------------------------------------------------------------------- o que o sistema sabe */

function termoDe(r: RegistroDoAtendimento): Cirurgia['sistema']['termo'] {
  const desde = somarDias(r.dataDoAtendimento, -7)
  const termos = documentosDoPaciente(r.pacienteId, null).filter(
    (d) =>
      d.tipo === 'TERMO_CONSENTIMENTO' &&
      d.status === 'EMITIDO' &&
      (d.atendimentoId === r.id ||
        (d.atendimentoId === null && (d.emitidoEm ?? '').slice(0, 10) >= desde)),
  )
  /* Vale a decisão mais recente: uma recusa nova anula o aceite antigo. */
  const decidido = termos
    .filter((d) => d.aceiteStatus === 'ACEITO' || d.aceiteStatus === 'RECUSADO')
    .sort((a, b) =>
      (b.aceite.em ?? b.emitidoEm ?? '').localeCompare(a.aceite.em ?? a.emitidoEm ?? ''),
    )[0]
  if (decidido) {
    return {
      situacao: decidido.aceiteStatus === 'ACEITO' ? 'ACEITO' : 'RECUSADO',
      termoId: decidido.id,
    }
  }
  const pendente = termos.find((d) => d.aceiteStatus === 'PENDENTE')
  return pendente
    ? { situacao: 'PENDENTE', termoId: pendente.id }
    : { situacao: 'AUSENTE', termoId: null }
}

function examesRecentes(pacienteId: string, data: string) {
  const desde = somarDias(data, -30)
  return historicoDoPaciente(pacienteId, 0, 100).itens.filter((i) => i.dataDoResultado >= desde)
    .length
}

function sistemaDe(r: RegistroDoAtendimento): Cirurgia['sistema'] {
  const p = paciente(r.pacienteId)
  const doExame = r.exame.vitais.peso.valor
  const tipoDaAgenda = AGENDAMENTOS.find((a) => a.atendimentoId === r.id)?.tipoId
  return {
    pesoKg: doExame ?? p?.pesoKg ?? null,
    pesoOrigem: doExame ? 'EXAME' : p?.pesoKg ? 'CADASTRO' : null,
    jejumExigido: tipoDaAgenda === 'demo-tipo-cirurgia' ? { ...JEJUM_DA_CIRURGIA } : null,
    termo: termoDe(r),
    examesRecentes: examesRecentes(r.pacienteId, r.dataDoAtendimento),
    alergias: (p?.alertas ?? [])
      .filter((a) => a.tipo === 'ALERGIA' && a.ativo)
      .map((a) => ({ id: a.id, detalhe: a.detalhe })),
  }
}

/** O peso conferido no checklist (o que o sistema mostrava na marcação). */
function pesoConferido(f: Cirurgia): number | null {
  const m = f.checklist.pre.find((x) => x.item === 'PESO_CONFERIDO')
  if (m?.situacao !== 'CONFERIDO') return null
  const visto = m.vistoPeloSistema as { pesoKg?: number } | null
  return typeof visto?.pesoKg === 'number' ? visto.pesoKg : null
}

/* ---------------------------------------------------------------------------- o checklist */

function marcacaoVazia(momento: Momento, item: ItemDoChecklist): MarcacaoDoItem {
  return {
    momento,
    item,
    indispensavel: INDISPENSAVEIS.includes(item),
    situacao: null,
    valorRelatado: null,
    justificativa: null,
    vistoPeloSistema: null,
    porProfissionalId: null,
    porNome: null,
    em: null,
  }
}

function recontarChecklist(f: Cirurgia) {
  f.checklist.faltamPre = f.checklist.pre.filter((m) => !m.situacao).map((m) => m.item)
  f.checklist.faltamPos = f.checklist.pos.filter((m) => !m.situacao).map((m) => m.item)
}

function graveSemContato(f: Cirurgia) {
  const graves = f.intercorrencias.filter((i) => i.gravidade === 'GRAVE')
  if (!graves.length) return false
  const ultima = graves.reduce((a, b) => (ms(a.registradaEm) >= ms(b.registradaEm) ? a : b))
  return !f.contatos.some(
    (c) => c.motivo === 'INTERCORRENCIA_GRAVE' && ms(c.em) >= ms(ultima.registradaEm),
  )
}

/* ------------------------------------------------------------------- abrir e a ficha */

export function abrir(atendimentoId: string, corpo: Partial<NovaCirurgia>): Cirurgia {
  semear()
  const r = registroDe(atendimentoId)
  if (!(TIPOS_COM_CIRURGIA as readonly string[]).includes(r.tipo) || r.status !== 'RASCUNHO') {
    throw falha(
      409,
      'CIRURGIA_ATENDIMENTO_INVALIDO',
      'A ficha cirúrgica só abre em atendimento de cirurgia ou de emergência, ainda em rascunho.',
    )
  }
  if (FICHAS.has(atendimentoId)) {
    throw falha(409, 'CIRURGIA_JA_ABERTA', 'Este atendimento já tem ficha cirúrgica.')
  }
  const procedimento = typeof corpo.procedimento === 'string' ? corpo.procedimento.trim() : ''
  if (tamanho(procedimento) < PROCEDIMENTO_MIN || tamanho(procedimento) > PROCEDIMENTO_MAX) {
    throw falha(400, 'DADOS_INVALIDOS', 'Escreva o procedimento (de 3 a 120 caracteres).', {
      campo: 'procedimento',
    })
  }
  const emergencia = Boolean(corpo.emergencia)
  const equipe = conferirEquipe(corpo.equipe)
  const salaDaFicha = conferirSala(corpo.salaId, emergencia)
  const f: Cirurgia = {
    id: novoId('cirurgia'),
    atendimentoId,
    pacienteId: r.pacienteId,
    atendimentoStatus: r.status,
    dataDoAtendimento: r.dataDoAtendimento,
    fuso: FUSO,
    procedimento,
    sala: salaDaFicha,
    emergencia,
    asa: corpo.asa ?? null,
    fase: 'PRE_OPERATORIO',
    iniciadaEm: null,
    terminadaEm: null,
    altaEm: null,
    canceladaEm: null,
    motivoDoCancelamento: null,
    encerradaPorObitoEm: null,
    equipe: equipe.map(membroNaFicha),
    checklist: {
      pre: ITENS_PRE.map((item) => marcacaoVazia('PRE', item)),
      pos: ITENS_POS.map((item) => marcacaoVazia('POS', item)),
      faltamPre: [...ITENS_PRE],
      faltamPos: [...ITENS_POS],
    },
    sistema: sistemaDe(r),
    atoClinicoId: null,
    anestesia: null,
    farmacos: [],
    pontos: [],
    intercorrencias: [],
    contatos: [],
    graveSemContato: false,
    alta: null,
    liberacao: null,
    versao: 1,
    versaoDoRegistro: 0,
  }
  FICHAS.set(atendimentoId, f)
  return comoAPI(f)
}

export function atualizar(atendimentoId: string, corpo: Partial<EdicaoDaCirurgia>): Cirurgia {
  const { f, r } = fichaDe(atendimentoId)
  abertoParaEscrita(r)
  conferirVersao(f, corpo.versao)
  conferirFase(f, FASES_DA_FICHA)
  if (corpo.procedimento !== undefined) {
    const procedimento = String(corpo.procedimento).trim()
    if (tamanho(procedimento) < PROCEDIMENTO_MIN || tamanho(procedimento) > PROCEDIMENTO_MAX) {
      throw falha(400, 'DADOS_INVALIDOS', 'Escreva o procedimento (de 3 a 120 caracteres).', {
        campo: 'procedimento',
      })
    }
    f.procedimento = procedimento
  }
  if (corpo.emergencia !== undefined) {
    conferirFase(f, ['PRE_OPERATORIO'])
    f.emergencia = Boolean(corpo.emergencia)
  }
  if (corpo.salaId !== undefined) f.sala = conferirSala(corpo.salaId, f.emergencia)
  if (corpo.asa !== undefined) f.asa = corpo.asa
  if (corpo.equipe !== undefined) {
    const equipe = conferirEquipe(corpo.equipe)
    const anestesista = equipe.find((m) => m.papel === 'ANESTESISTA')
    if (f.anestesia && !anestesista) {
      throw falha(
        400,
        'CIRURGIA_EQUIPE_INVALIDA',
        'Com a ficha anestésica, a equipe precisa de um anestesista.',
        { reason: 'ANESTESISTA_DA_FICHA_FORA' },
      )
    }
    if (f.fase !== 'PRE_OPERATORIO' && !anestesista) {
      throw falha(
        400,
        'CIRURGIA_EQUIPE_INVALIDA',
        'Depois do início, a equipe não fica sem anestesista.',
        { reason: 'SEM_ANESTESISTA_DEPOIS_DO_INICIO' },
      )
    }
    f.equipe = equipe.map(membroNaFicha)
    /* Trocar o anestesista da equipe troca o da ficha anestésica junto. */
    if (f.anestesia && anestesista) {
      f.anestesia.anestesistaProfissionalId = anestesista.profissionalId
      f.anestesia.anestesistaNome = nomeDe(anestesista.profissionalId)
    }
  }
  f.versao += 1
  return comoAPI(f)
}

export function marcar(
  atendimentoId: string,
  momento: string,
  item: string,
  corpo: Partial<Marcacao>,
  quem = QUEM_USA,
  em = agoraIso(),
): Cirurgia {
  const { f, r } = fichaDe(atendimentoId)
  abertoParaEscrita(r)
  const lista = momento === 'PRE' ? f.checklist.pre : momento === 'POS' ? f.checklist.pos : null
  const marcacao = lista?.find((m) => m.item === item)
  if (!lista || !marcacao) {
    throw falha(400, 'CIRURGIA_CHECKLIST_INVALIDO', 'Este item não é deste momento do checklist.', {
      reason: 'ITEM_INVALIDO',
    })
  }
  conferirFase(f, FASES_DO_MOMENTO[momento as Momento])
  const situacao = corpo.situacao
  if (situacao !== 'CONFERIDO' && situacao !== 'NAO_SE_APLICA' && situacao !== 'DISPENSADO') {
    throw falha(400, 'CIRURGIA_CHECKLIST_INVALIDO', 'Escolha a situação do item.', {
      reason: 'SITUACAO_INVALIDA',
    })
  }
  if (marcacao.indispensavel && situacao !== 'CONFERIDO') {
    throw falha(
      409,
      'CIRURGIA_ITEM_INDISPENSAVEL',
      'Identificação, peso e alergias só se marcam como conferidos.',
    )
  }
  const justificativa = typeof corpo.justificativa === 'string' ? corpo.justificativa.trim() : ''
  if (situacao === 'DISPENSADO') {
    if (tamanho(justificativa) < JUSTIFICATIVA_MIN || tamanho(justificativa) > JUSTIFICATIVA_MAX) {
      throw falha(
        400,
        'CIRURGIA_CHECKLIST_INVALIDO',
        'A dispensa pede a justificativa, de 20 a 300 caracteres.',
        { reason: 'JUSTIFICATIVA' },
      )
    }
  }
  const sistema = sistemaDe(r)
  f.sistema = sistema
  let vistoPeloSistema: Record<string, unknown> | null = null
  const jejum = ITENS_DE_JEJUM.includes(marcacao.item)
  const relatado = corpo.valorRelatado ?? null
  if (jejum) {
    const exigido =
      marcacao.item === 'JEJUM_DE_AGUA'
        ? sistema.jejumExigido?.aguaHoras
        : sistema.jejumExigido?.alimentoHoras
    if (relatado !== null && (relatado < 0 || relatado > JEJUM_MAX_HORAS)) {
      throw falha(400, 'CIRURGIA_CHECKLIST_INVALIDO', 'O jejum relatado vai de 0 a 72 horas.', {
        reason: 'JEJUM_FORA_DA_FAIXA',
      })
    }
    if (exigido && relatado !== null && relatado < exigido && situacao !== 'DISPENSADO') {
      throw falha(
        409,
        'CIRURGIA_JEJUM_INSUFICIENTE',
        `O preparo pede ${exigido} horas de jejum e o responsável relatou ${relatado}. Para seguir, dispense o item com a justificativa.`,
        { exigidoHoras: exigido, relatadoHoras: relatado },
      )
    }
    vistoPeloSistema = { exigidoHoras: exigido ?? null }
  }
  if (marcacao.item === 'TERMO_ACEITO') {
    if (sistema.termo.situacao === 'RECUSADO' && situacao !== 'NAO_SE_APLICA') {
      throw falha(
        409,
        'CIRURGIA_TERMO_RECUSADO',
        'O responsável recusou o termo de consentimento: a cirurgia não pode seguir.',
      )
    }
    if (situacao === 'CONFERIDO' && sistema.termo.situacao !== 'ACEITO') {
      throw falha(
        409,
        'CIRURGIA_TERMO_AUSENTE',
        'O termo de consentimento ainda não foi aceito pelo responsável.',
      )
    }
    if (situacao === 'DISPENSADO' && !f.emergencia) {
      throw falha(
        409,
        'CIRURGIA_TERMO_AUSENTE',
        'O termo só se dispensa na cirurgia de emergência.',
      )
    }
    vistoPeloSistema = { ...sistema.termo }
  }
  if (marcacao.item === 'PESO_CONFERIDO') {
    if (!sistema.pesoKg) {
      throw falha(
        422,
        'PESO_AUSENTE',
        'Não há peso do paciente: pese e registre antes de conferir.',
      )
    }
    vistoPeloSistema = { pesoKg: sistema.pesoKg, pesoOrigem: sistema.pesoOrigem }
  }
  if (marcacao.item === 'ALERGIAS_CONFERIDAS') {
    vistoPeloSistema = { alergias: sistema.alergias.map((a) => a.id) }
  }
  if (marcacao.item === 'EXAMES_PRE_OPERATORIOS') {
    vistoPeloSistema = { examesRecentes: sistema.examesRecentes }
  }
  Object.assign(marcacao, {
    situacao,
    valorRelatado: jejum ? relatado : null,
    justificativa: situacao === 'DISPENSADO' ? justificativa : null,
    vistoPeloSistema,
    porProfissionalId: quem,
    porNome: nomeDe(quem),
    em,
  } satisfies Partial<MarcacaoDoItem>)
  recontarChecklist(f)
  f.versao += 1
  return comoAPI(f)
}

export function passarDeFase(
  atendimentoId: string,
  passo: 'iniciar' | 'terminar',
  versao: unknown,
  em = agoraIso(),
): Cirurgia {
  const { f, r } = fichaDe(atendimentoId)
  abertoParaEscrita(r)
  conferirVersao(f, versao)
  if (passo === 'iniciar') {
    conferirFase(f, ['PRE_OPERATORIO'])
    if (f.checklist.faltamPre.length) {
      throw falha(
        409,
        'CIRURGIA_CHECKLIST_INCOMPLETO',
        'Falta marcar itens do checklist do pré-operatório.',
        { faltam: [...f.checklist.faltamPre] },
      )
    }
    if (!f.equipe.some((m) => m.papel === 'ANESTESISTA')) {
      throw falha(
        422,
        'CIRURGIA_EQUIPE_SEM_CRMV',
        'Para começar, a equipe precisa de um anestesista com CRMV.',
        { reason: 'SEM_ANESTESISTA', papel: 'ANESTESISTA' },
      )
    }
    f.fase = 'INTRAOPERATORIO'
    f.iniciadaEm = em
  } else {
    conferirFase(f, ['INTRAOPERATORIO'])
    f.fase = 'RECUPERACAO'
    f.terminadaEm = em
  }
  f.versao += 1
  return comoAPI(f)
}

export function cancelar(atendimentoId: string, corpo: { versao?: unknown; motivo?: unknown }) {
  const { f, r } = fichaDe(atendimentoId)
  abertoParaEscrita(r)
  conferirVersao(f, corpo.versao)
  conferirFase(f, ['PRE_OPERATORIO'])
  const motivo = typeof corpo.motivo === 'string' ? corpo.motivo.trim() : ''
  if (
    tamanho(motivo) < MOTIVO_DO_CANCELAMENTO_MIN ||
    tamanho(motivo) > MOTIVO_DO_CANCELAMENTO_MAX
  ) {
    throw falha(
      400,
      'MOTIVO_INVALIDO',
      'Escreva o motivo do cancelamento (de 10 a 300 caracteres).',
    )
  }
  f.fase = 'CANCELADA'
  f.canceladaEm = agoraIso()
  f.motivoDoCancelamento = motivo
  f.versao += 1
  return comoAPI(f)
}

/* ------------------------------------------------------------------------- a anestesia */

const divergeMaisDe10 = (a: number, b: number) => Math.abs(a - b) / b > 0.1

export function gravarAnestesia(
  atendimentoId: string,
  corpo: Partial<FichaAnestesica>,
  em = agoraIso(),
): Cirurgia {
  const { f, r } = fichaDe(atendimentoId)
  abertoParaEscrita(r)
  conferirVersao(f, corpo.versao)
  conferirFase(f, FASES_ABERTAS)
  const anestesista = f.equipe.find((m) => m.papel === 'ANESTESISTA')
  if (!anestesista || corpo.anestesistaProfissionalId !== anestesista.profissionalId) {
    throw falha(
      400,
      'CIRURGIA_EQUIPE_INVALIDA',
      'O anestesista da ficha é o anestesista da equipe.',
      { reason: 'ANESTESISTA_FORA_DA_EQUIPE' },
    )
  }
  if (!corpo.tecnica) {
    throw falha(400, 'DADOS_INVALIDOS', 'Escolha a técnica anestésica.', { campo: 'tecnica' })
  }
  if (corpo.asa !== undefined && corpo.asa !== f.asa && f.fase === 'RECUPERACAO') {
    throw falha(409, 'CIRURGIA_FASE_INVALIDA', 'A classificação ASA não muda na recuperação.', {
      faseAtual: f.fase,
    })
  }
  const antes = f.anestesia
  const inicioEm = corpo.inicioEm ?? antes?.inicioEm ?? null
  const fimEm = corpo.fimEm ?? antes?.fimEm ?? null
  const horario = (reason: string, mensagem: string) =>
    falha(400, 'CIRURGIA_HORARIO_INVALIDO', mensagem, { reason })
  if (antes?.inicioEm && corpo.inicioEm && ms(corpo.inicioEm) !== ms(antes.inicioEm)) {
    throw horario('JA_GRAVADO', 'O início da anestesia já foi gravado e não muda.')
  }
  if (antes?.fimEm && corpo.fimEm && ms(corpo.fimEm) !== ms(antes.fimEm)) {
    throw horario('JA_GRAVADO', 'O fim da anestesia já foi gravado e não muda.')
  }
  if ((inicioEm && noFuturo(inicioEm)) || (fimEm && noFuturo(fimEm))) {
    throw horario('NO_FUTURO', 'O horário não pode estar no futuro.')
  }
  if (fimEm && !inicioEm) throw horario('FIM_SEM_INICIO', 'Grave o início antes do fim.')
  if (fimEm && inicioEm && ms(fimEm) < ms(inicioEm)) {
    throw horario('FIM_ANTES_DO_INICIO', 'O fim da anestesia é antes do início.')
  }

  const sistema = sistemaDe(r)
  const conferido = pesoConferido(f)
  let pesoKg: number
  let pesoOrigem: NonNullable<Cirurgia['anestesia']>['pesoOrigem']
  if (corpo.pesoKg) {
    pesoKg = corpo.pesoKg
    pesoOrigem = 'INFORMADO'
  } else if (antes) {
    pesoKg = antes.pesoKg
    pesoOrigem = antes.pesoOrigem
  } else if (conferido) {
    pesoKg = conferido
    pesoOrigem = sistema.pesoOrigem === 'CADASTRO' ? 'CADASTRO' : 'EXAME'
  } else if (sistema.pesoKg) {
    pesoKg = sistema.pesoKg
    pesoOrigem = sistema.pesoOrigem === 'CADASTRO' ? 'CADASTRO' : 'EXAME'
  } else {
    throw falha(422, 'PESO_AUSENTE', 'Não há peso do paciente: informe o peso da anestesia.')
  }
  let pesoDivergenteConfirmadoEm = antes?.pesoDivergenteConfirmadoEm ?? null
  const mesmoPesoJaConfirmado = antes && antes.pesoKg === pesoKg && pesoDivergenteConfirmadoEm
  if (conferido && divergeMaisDe10(pesoKg, conferido) && !mesmoPesoJaConfirmado) {
    if (!corpo.pesoDivergenteConfirmado) {
      throw falha(
        422,
        'CONFIRMACAO_PENDENTE',
        `O peso da ficha (${pesoKg} kg) está a mais de 10% do conferido no checklist (${conferido} kg). Confirme ou corrija o peso.`,
        {
          avisos: ['PESO_DIVERGENTE'],
          pesoDivergente: { informadoKg: pesoKg, conferidoKg: conferido },
        },
      )
    }
    pesoDivergenteConfirmadoEm = em
  }
  f.anestesia = {
    anestesistaProfissionalId: anestesista.profissionalId,
    anestesistaNome: nomeDe(anestesista.profissionalId),
    tecnica: corpo.tecnica,
    viaAerea: corpo.viaAerea ?? antes?.viaAerea ?? 'NENHUMA',
    pesoKg,
    pesoOrigem,
    pesoDivergenteConfirmadoEm,
    inicioEm,
    fimEm,
    observacao:
      corpo.observacao === undefined
        ? (antes?.observacao ?? null)
        : corpo.observacao?.trim() || null,
    confirmacoesDaObservacao: antes?.confirmacoesDaObservacao ?? [],
  }
  if (corpo.asa !== undefined) f.asa = corpo.asa
  f.versao += 1
  return comoAPI(f)
}

/* ---------------------------------------------------------------- os fármacos e a conta */

type Conta = {
  previa: PreviaDoFarmaco
  pendentes: AvisoConfirmavel[]
  detalhes: Record<string, unknown>
  avisosNoAto: string[]
}

/** A conta da dose como a API faz (o mesmo motor da receita), sem gravar. */
function conta(f: Cirurgia, r: RegistroDoAtendimento, pedido: Partial<PedidoDeFarmaco>): Conta {
  if (!pedido.medicamentoId) {
    throw falha(
      422,
      'ANESTESIA_FARMACO_FORA_DO_CATALOGO',
      'Na ficha anestésica, só medicamento do catálogo da clínica.',
    )
  }
  const m = medicamento(pedido.medicamentoId)
  if (!m || !m.ativo) {
    throw falha(
      422,
      'ANESTESIA_FARMACO_FORA_DO_CATALOGO',
      'Na ficha anestésica, só medicamento do catálogo da clínica.',
    )
  }
  if (!pedido.via || !m.viasPermitidas.includes(pedido.via)) {
    throw falha(422, 'PRESCRICAO_INVALIDA', 'Esta via não é permitida para o medicamento.', {
      reason: 'VIA_NAO_PERMITIDA',
    })
  }
  const p = paciente(r.pacienteId)
  const sistema = sistemaDe(r)
  const conferido = pesoConferido(f)
  const pendentes: AvisoConfirmavel[] = []
  const detalhes: Record<string, unknown> = {}

  let pesoKg: number
  let pesoOrigem: PreviaDoFarmaco['pesoOrigem']
  if (pedido.pesoKg) {
    pesoKg = pedido.pesoKg
    pesoOrigem = 'INFORMADO'
    if (conferido === null) {
      pendentes.push('PESO_NAO_CONFERIDO')
      detalhes.pesoNaoConferido = { informadoKg: pesoKg }
    } else if (divergeMaisDe10(pesoKg, conferido)) {
      pendentes.push('PESO_DIVERGENTE')
      detalhes.pesoDivergente = { informadoKg: pesoKg, conferidoKg: conferido }
    }
  } else if (f.anestesia) {
    pesoKg = f.anestesia.pesoKg
    pesoOrigem = f.anestesia.pesoOrigem
    const fichaConferida =
      conferido !== null &&
      (!divergeMaisDe10(pesoKg, conferido) || Boolean(f.anestesia.pesoDivergenteConfirmadoEm))
    if (!fichaConferida) {
      pendentes.push('PESO_DIVERGENTE')
      detalhes.pesoDivergente = { informadoKg: pesoKg, conferidoKg: conferido, daFicha: true }
    }
  } else if (sistema.pesoKg) {
    pesoKg = sistema.pesoKg
    pesoOrigem = sistema.pesoOrigem === 'CADASTRO' ? 'CADASTRO' : 'EXAME'
  } else {
    throw falha(422, 'PESO_AUSENTE', 'Não há peso do paciente: informe o peso para a conta.')
  }

  const unidade = m.unidadeApresentacao
  const daEspecie = m.doses.find((d) => d.especie === p?.especie) ?? null
  const faixa = daEspecie
    ? { mgKgMin: daEspecie.mgKgMin, mgKgMax: daEspecie.mgKgMax, origem: 'ESPECIE' }
    : { mgKgMin: m.doseUsualMgKg.min, mgKgMax: m.doseUsualMgKg.max, origem: 'GERAL' }

  let mgPorAdministracao: number | null
  let quantidade: number
  let fracao: string | null = null
  let mgReal: number
  const passos: PreviaDoFarmaco['passos'] = []
  if (pedido.mgPorKg) {
    mgPorAdministracao = arredondar(pedido.mgPorKg * pesoKg)
    const frac = fracionar(mgPorAdministracao / m.concentracao, unidade)
    quantidade = frac.quantidade
    fracao = unidade === 'COMPRIMIDO' ? frac.tipo : null
    mgReal = arredondar(quantidade * m.concentracao)
    passos.push(
      {
        tipo: 'PESO_POR_DOSE',
        params: { pesoKg, mgPorKg: pedido.mgPorKg, mg: mgPorAdministracao } as never,
      },
      {
        tipo: 'DOSE_POR_CONCENTRACAO',
        params: {
          mg: mgPorAdministracao,
          concentracao: m.concentracao,
          unidade,
          quantidade,
        } as never,
      },
    )
    if (
      mgPorAdministracao > 0 &&
      Math.abs(mgReal - mgPorAdministracao) / mgPorAdministracao > 0.1
    ) {
      pendentes.push('DOSE_ARREDONDADA')
      detalhes.dose = { mgReal, mgCalculado: mgPorAdministracao }
    }
  } else {
    if (!pedido.quantidade || pedido.quantidade <= 0) {
      throw falha(422, 'PRESCRICAO_INVALIDA', 'Informe a dose por peso ou a quantidade.', {
        reason: 'SEM_DOSE',
      })
    }
    quantidade = pedido.quantidade
    mgPorAdministracao = arredondar(quantidade * m.concentracao)
    mgReal = mgPorAdministracao
  }
  if (quantidade > 1000 || mgReal > 100_000) {
    throw falha(422, 'PRESCRICAO_INVALIDA', 'A conta da dose não cabe no registro.', {
      reason: 'CONTA_IMPOSSIVEL',
    })
  }
  const recebido = arredondar(mgReal / pesoKg, 4)
  if (faixa.mgKgMax > 0 && recebido > faixa.mgKgMax * 3) {
    throw falha(
      422,
      'DOSE_MUITO_ACIMA_DA_FAIXA',
      'A dose passa de 3 vezes o teto da faixa do catálogo e não pode ser registrada, nem com confirmação.',
      { mgPorKgRecebido: recebido, limiteMgKg: arredondar(faixa.mgKgMax * 3, 4) },
    )
  }
  const avisos: Record<string, unknown>[] = []
  const avisosNoAto: string[] = []
  const pedidoMgKg = pedido.mgPorKg ?? recebido
  if (
    faixa.mgKgMax > 0 &&
    (pedidoMgKg > faixa.mgKgMax * 1.0001 || pedidoMgKg < faixa.mgKgMin * 0.9999)
  ) {
    pendentes.push('FORA_DA_FAIXA')
    detalhes.faixa = faixa
    const lado = pedidoMgKg > faixa.mgKgMax ? 'ACIMA_DA_USUAL' : 'ABAIXO_DA_USUAL'
    avisos.push({ codigo: lado, bloqueante: false, cuidado: null, detalhe: null })
    avisosNoAto.push(lado)
  }
  if (daEspecie?.proibido) {
    pendentes.push('ESPECIE_PROIBIDA')
    avisos.push({
      codigo: 'ESPECIE_PROIBIDA',
      bloqueante: true,
      cuidado: null,
      detalhe: daEspecie.nota,
    })
  }
  const alergia = (p?.alertas ?? []).find(
    (a) =>
      a.tipo === 'ALERGIA' &&
      normalizar(a.detalhe).includes(normalizar(m.principioAtivo.split(' ')[0])),
  )
  if (alergia) {
    pendentes.push('ALERGIA')
    avisos.push({ codigo: 'ALERGIA', bloqueante: true, cuidado: null, detalhe: alergia.detalhe })
  }
  if (!daEspecie && m.doses.length) {
    avisos.push({ codigo: 'SEM_DOSE_DA_ESPECIE', bloqueante: false, cuidado: null, detalhe: null })
  }
  if (daEspecie?.nota && !daEspecie.proibido) {
    avisos.push({ codigo: 'CUIDADO', bloqueante: false, cuidado: null, detalhe: daEspecie.nota })
  }
  const idoso = p ? faixaEtariaDe(p.nascimento, p.especie) === 'IDOSO' : false
  for (const cuidado of m.cuidados) {
    if (cuidado === 'IDOSO' && idoso) {
      avisos.push({ codigo: 'CUIDADO', bloqueante: false, cuidado, detalhe: null })
    }
  }
  if (pendentes.length) detalhes.peso = { kg: pesoKg, origem: pesoOrigem }

  return {
    previa: {
      pesoKg,
      pesoOrigem,
      mgPorAdministracao,
      quantidade,
      unidade,
      fracao,
      mgReal,
      passos,
      faixa: faixa as never,
      avisos: avisos as never,
      confirmacoesPendentes: pendentes,
      controladoForaDoSistema: m.controle !== 'NENHUM',
    },
    pendentes,
    detalhes,
    avisosNoAto,
  }
}

export function previa(atendimentoId: string, pedido: Partial<PedidoDeFarmaco>): PreviaDoFarmaco {
  const { f, r } = fichaDe(atendimentoId)
  conferirFase(f, FASES_ABERTAS)
  return conta(f, r, pedido).previa
}

const CONFIRMACAO: Record<AvisoConfirmavel, keyof NovoFarmaco> = {
  ALERGIA: 'alergiaConfirmada',
  ESPECIE_PROIBIDA: 'proibidoConfirmado',
  DOSE_ARREDONDADA: 'arredondamentoConfirmado',
  FORA_DA_FAIXA: 'foraDaFaixaConfirmada',
  PESO_IMPLAUSIVEL: 'pesoImplausivelConfirmado',
  PESO_DIVERGENTE: 'pesoDivergenteConfirmado',
  PESO_NAO_CONFERIDO: 'pesoNaoConferidoConfirmado',
}

function registrado<T extends { id: string }>(f: Cirurgia, item: T) {
  return { id: item.id, versao: f.versao, versaoDoRegistro: f.versaoDoRegistro }
}

export function registrarFarmaco(
  atendimentoId: string,
  corpo: Partial<NovoFarmaco>,
  quem = QUEM_USA,
): FarmacoRegistrado {
  const { f, r } = fichaDe(atendimentoId)
  abertoParaEscrita(r)
  conferirFase(f, FASES_ABERTAS)
  if (!f.anestesia) {
    throw falha(409, 'ANESTESIA_SEM_FICHA', 'Grave a ficha anestésica antes do primeiro fármaco.')
  }
  if (f.farmacos.length >= FARMACOS_MAX) {
    throw falha(409, 'ANESTESIA_FARMACOS_DEMAIS', 'A ficha chegou ao limite de 40 fármacos.')
  }
  conferirHorario(corpo.aplicadoEm)
  const c = conta(f, r, corpo)
  const faltam = c.pendentes.filter((aviso) => !corpo[CONFIRMACAO[aviso]])
  if (faltam.length) {
    throw falha(422, 'CONFIRMACAO_PENDENTE', 'A dose tem avisos que pedem a sua confirmação.', {
      ...c.detalhes,
      avisos: faltam,
    })
  }
  const m = medicamento(corpo.medicamentoId)!
  const pesoConfirmado = c.pendentes.some(
    (a) => a === 'PESO_DIVERGENTE' || a === 'PESO_NAO_CONFERIDO',
  )
  const farmaco: Farmaco = {
    id: novoId('farmaco'),
    ordem: f.farmacos.length + 1,
    momento: corpo.momento ?? 'MANUTENCAO',
    medicamentoId: m.id,
    medicamentoNome: m.nome,
    principioAtivo: m.principioAtivo,
    concentracao: m.concentracao,
    unidadeApresentacao: m.unidadeApresentacao,
    regimeControle: m.controle,
    controladoForaDoSistema: m.controle !== 'NENHUM',
    via: corpo.via!,
    mgPorKg: corpo.mgPorKg ?? null,
    pesoKg: c.previa.pesoKg,
    pesoOrigem: c.previa.pesoOrigem,
    mgPorAdministracao: c.previa.mgPorAdministracao,
    quantidade: c.previa.quantidade,
    unidade: c.previa.unidade,
    fracao: c.previa.fracao,
    mgReal: c.previa.mgReal,
    alergiaConfirmada: c.pendentes.includes('ALERGIA'),
    proibidoConfirmado: c.pendentes.includes('ESPECIE_PROIBIDA'),
    arredondamentoConfirmado: c.pendentes.includes('DOSE_ARREDONDADA'),
    foraDaFaixaConfirmada: c.pendentes.includes('FORA_DA_FAIXA'),
    pesoImplausivelConfirmado: false,
    pesoDivergenteConfirmado: pesoConfirmado,
    avisosNoAto: [
      ...c.avisosNoAto,
      ...c.pendentes.filter((a) => a === 'PESO_DIVERGENTE' || a === 'PESO_NAO_CONFERIDO'),
    ],
    aplicadoEm: corpo.aplicadoEm!,
    aplicadoPorProfissionalId: quem,
    aplicadoPorNome: nomeDe(quem),
    anuladoEm: null,
    motivoDaAnulacao: null,
  }
  f.farmacos.push(farmaco)
  f.versaoDoRegistro += 1
  return { ...registrado(f, farmaco), farmaco: structuredClone(farmaco) }
}

function conferirMotivoDaAnulacao(motivo: unknown) {
  const texto = typeof motivo === 'string' ? motivo.trim() : ''
  if (tamanho(texto) < MOTIVO_DA_ANULACAO_MIN || tamanho(texto) > MOTIVO_DA_ANULACAO_MAX) {
    throw falha(400, 'MOTIVO_INVALIDO', 'Escreva o motivo da anulação (de 10 a 300 caracteres).')
  }
  return texto
}

export function anularFarmaco(
  atendimentoId: string,
  farmacoId: string,
  motivo: unknown,
  em = agoraIso(),
): FarmacoRegistrado {
  const { f, r } = fichaDe(atendimentoId)
  abertoParaEscrita(r)
  conferirFase(f, FASES_ABERTAS)
  const farmaco = f.farmacos.find((x) => x.id === farmacoId)
  if (!farmaco) throw falha(404, 'FARMACO_NAO_ENCONTRADO', 'Fármaco não encontrado na ficha.')
  if (farmaco.anuladoEm) {
    throw falha(409, 'CIRURGIA_REGISTRO_JA_ANULADO', 'Este registro já foi anulado.')
  }
  farmaco.motivoDaAnulacao = conferirMotivoDaAnulacao(motivo)
  farmaco.anuladoEm = em
  f.versaoDoRegistro += 1
  return { ...registrado(f, farmaco), farmaco: structuredClone(farmaco) }
}

/* ------------------------------------------------------------------------- a monitoração */

const VITAL_DA_MEDIDA = {
  frequenciaCardiaca: 'FREQUENCIA_CARDIACA',
  frequenciaRespiratoria: 'FREQUENCIA_RESPIRATORIA',
  temperaturaC: 'TEMPERATURA',
} as const

function foraDaFaixaDe(pacienteId: string, ponto: Partial<NovoPonto>): Ponto['foraDaFaixa'] {
  const p = paciente(pacienteId)
  if (!p) return []
  const etaria = faixaEtariaDe(p.nascimento, p.especie)
  const fora: Ponto['foraDaFaixa'] = []
  for (const [campo, vital] of Object.entries(VITAL_DA_MEDIDA)) {
    const valor = ponto[campo as keyof typeof VITAL_DA_MEDIDA]
    if (typeof valor !== 'number') continue
    const faixa = faixaDoVital(vital, p.especie as never, p.porte, etaria)
    const status = statusDoVital(valor, false, faixa)
    if (status === 'ABAIXO' || status === 'ACIMA') fora.push(vital)
  }
  return fora
}

export function registrarPonto(
  atendimentoId: string,
  corpo: Partial<NovoPonto>,
  quem = QUEM_USA,
): PontoRegistrado {
  const { f, r } = fichaDe(atendimentoId)
  abertoParaEscrita(r)
  conferirFase(f, FASES_DA_MONITORACAO)
  if (f.pontos.length >= PONTOS_MAX) {
    throw falha(409, 'MONITORACAO_PONTOS_DEMAIS', 'A ficha chegou ao limite de 288 pontos.')
  }
  conferirHorario(corpo.em)
  const medidas = MEDIDAS_DO_PONTO.filter((m) => typeof corpo[m.campo] === 'number')
  if (!medidas.length) {
    throw falha(400, 'MONITORACAO_VALOR_INVALIDO', 'Lance ao menos uma medida.', {
      reason: 'SEM_MEDIDA',
      campo: null,
    })
  }
  for (const m of medidas) {
    const valor = corpo[m.campo] as number
    if (valor < m.min || valor > m.max) {
      throw falha(
        400,
        'MONITORACAO_VALOR_INVALIDO',
        `O valor está fora do que se mede (${m.min} a ${m.max}).`,
        {
          reason: 'FORA_DO_LIMITE',
          campo: m.campo,
        },
      )
    }
  }
  const nota = typeof corpo.nota === 'string' ? corpo.nota.trim() : ''
  if (tamanho(nota) > NOTA_DO_PONTO_MAX) {
    throw falha(400, 'DADOS_INVALIDOS', 'A nota vai até 120 caracteres.', { campo: 'nota' })
  }
  const inicio = f.anestesia?.inicioEm
  const ponto: Ponto = {
    id: novoId('ponto'),
    em: corpo.em!,
    frequenciaCardiaca: corpo.frequenciaCardiaca ?? null,
    frequenciaRespiratoria: corpo.frequenciaRespiratoria ?? null,
    spo2: corpo.spo2 ?? null,
    temperaturaC: corpo.temperaturaC ?? null,
    pressaoSistolica: corpo.pressaoSistolica ?? null,
    pressaoDiastolica: corpo.pressaoDiastolica ?? null,
    pressaoMedia: corpo.pressaoMedia ?? null,
    etco2: corpo.etco2 ?? null,
    foraDeOrdem: !inicio || ms(corpo.em!) < ms(inicio),
    foraDaFaixa: foraDaFaixaDe(f.pacienteId, corpo),
    nota: nota || null,
    registradoPorProfissionalId: quem,
    registradoPorNome: nomeDe(quem),
    anuladoEm: null,
    motivoDaAnulacao: null,
  }
  f.pontos.push(ponto)
  f.pontos.sort((a, b) => ms(a.em) - ms(b.em))
  f.versaoDoRegistro += 1
  return { ...registrado(f, ponto), ponto: structuredClone(ponto) }
}

export function anularPonto(
  atendimentoId: string,
  pontoId: string,
  motivo: unknown,
  em = agoraIso(),
): PontoRegistrado {
  const { f, r } = fichaDe(atendimentoId)
  abertoParaEscrita(r)
  conferirFase(f, FASES_DA_MONITORACAO)
  const ponto = f.pontos.find((x) => x.id === pontoId)
  if (!ponto) throw falha(404, 'PONTO_NAO_ENCONTRADO', 'Ponto não encontrado na ficha.')
  if (ponto.anuladoEm) {
    throw falha(409, 'CIRURGIA_REGISTRO_JA_ANULADO', 'Este registro já foi anulado.')
  }
  ponto.motivoDaAnulacao = conferirMotivoDaAnulacao(motivo)
  ponto.anuladoEm = em
  f.versaoDoRegistro += 1
  return { ...registrado(f, ponto), ponto: structuredClone(ponto) }
}

/* ------------------------------------------------------------- intercorrências e contatos */

export function registrarIntercorrencia(
  atendimentoId: string,
  corpo: Partial<NovaIntercorrencia>,
  quem = QUEM_USA,
  registradaEm = agoraIso(),
): Cirurgia {
  const { f, r } = fichaDe(atendimentoId)
  abertoParaEscrita(r)
  conferirFase(f, FASES_ABERTAS)
  if (f.intercorrencias.length >= INTERCORRENCIAS_MAX) {
    throw falha(
      409,
      'CIRURGIA_INTERCORRENCIAS_DEMAIS',
      'A ficha chegou ao limite de 30 intercorrências.',
    )
  }
  conferirHorario(corpo.em)
  if (!corpo.tipo || !corpo.gravidade) {
    throw falha(400, 'DADOS_INVALIDOS', 'Escolha o tipo e a gravidade.', { campo: 'tipo' })
  }
  const conduta = typeof corpo.conduta === 'string' ? corpo.conduta.trim() : ''
  if (tamanho(conduta) < CONDUTA_MIN || tamanho(conduta) > CONDUTA_MAX) {
    throw falha(400, 'DADOS_INVALIDOS', 'Escreva a conduta (de 5 a 500 caracteres).', {
      campo: 'conduta',
    })
  }
  f.intercorrencias.push({
    id: novoId('intercorrencia'),
    em: corpo.em!,
    fase: f.fase as 'PRE_OPERATORIO' | 'INTRAOPERATORIO' | 'RECUPERACAO',
    tipo: corpo.tipo,
    gravidade: corpo.gravidade,
    conduta,
    desfecho: corpo.desfecho?.trim() || null,
    confirmacoesDaConduta: [],
    registradaEm,
    registradaPorProfissionalId: quem,
    registradaPorNome: nomeDe(quem),
  })
  f.intercorrencias.sort((a, b) => ms(a.em) - ms(b.em))
  f.versaoDoRegistro += 1
  f.graveSemContato = graveSemContato(f)
  return comoAPI(f)
}

export function registrarContato(
  atendimentoId: string,
  corpo: Partial<NovoContato>,
  quem = QUEM_USA,
  em = agoraIso(),
): Cirurgia {
  const { f, r } = fichaDe(atendimentoId)
  abertoParaEscrita(r)
  if (corpo.versaoDoRegistro !== f.versaoDoRegistro) {
    throw falha(
      409,
      'CIRURGIA_ALTERADA',
      'Alguém registrou algo na ficha depois que você a abriu. Veja o que mudou e registre o contato de novo.',
      { versaoDoRegistroAtual: f.versaoDoRegistro },
    )
  }
  if (!corpo.motivo || !corpo.canal) {
    throw falha(400, 'DADOS_INVALIDOS', 'Escolha o motivo e o canal do contato.', {
      campo: 'motivo',
    })
  }
  if (corpo.motivo === 'OBITO' && !paciente(f.pacienteId)?.obitoEm) {
    throw falha(
      409,
      'CIRURGIA_CONTATO_INVALIDO',
      'O óbito ainda não está registrado no cadastro do paciente.',
      { reason: 'OBITO_NAO_REGISTRADO' },
    )
  }
  const nota = typeof corpo.nota === 'string' ? corpo.nota.trim() : ''
  if (tamanho(nota) > NOTA_DO_CONTATO_MAX) {
    throw falha(400, 'DADOS_INVALIDOS', 'A nota vai até 300 caracteres.', { campo: 'nota' })
  }
  const destrava = corpo.motivo === 'INTERCORRENCIA_GRAVE' && f.graveSemContato
  if (!destrava && f.contatos.length >= 20) {
    throw falha(409, 'CIRURGIA_CONTATOS_DEMAIS', 'A ficha chegou ao limite de contatos.', {
      limite: 20,
    })
  }
  f.contatos.push({
    id: novoId('contato'),
    em,
    motivo: corpo.motivo,
    canal: corpo.canal,
    nota: nota || null,
    profissionalId: quem,
    nome: nomeDe(quem),
  })
  f.versaoDoRegistro += 1
  f.graveSemContato = graveSemContato(f)
  return comoAPI(f)
}

/* ------------------------------------------------------------------ a alta e a liberação */

export function darAlta(
  atendimentoId: string,
  corpo: Partial<Alta>,
  quem = QUEM_USA,
  em = agoraIso(),
): Cirurgia {
  const { f, r } = fichaDe(atendimentoId)
  abertoParaEscrita(r)
  conferirVersao(f, corpo.versao)
  conferirFase(f, ['RECUPERACAO'])
  const instrucoes = typeof corpo.instrucoesDeAlta === 'string' ? corpo.instrucoesDeAlta.trim() : ''
  if (
    tamanho(instrucoes) < INSTRUCOES_DE_ALTA_MIN ||
    tamanho(instrucoes) > INSTRUCOES_DE_ALTA_MAX
  ) {
    throw falha(
      400,
      'DADOS_INVALIDOS',
      'Escreva as instruções de alta (de 10 a 2.000 caracteres).',
      {
        campo: 'instrucoesDeAlta',
      },
    )
  }
  const invalida = (reason: string, mensagem: string) =>
    falha(400, 'CIRURGIA_ALTA_INVALIDA', mensagem, { reason })
  if (corpo.destinoDaAlta === 'INTERNACAO' && !corpo.internacaoId) {
    throw invalida('INTERNACAO_OBRIGATORIA', 'Escolha a internação para onde o paciente vai.')
  }
  if (corpo.destinoDaAlta !== 'INTERNACAO' && corpo.internacaoId) {
    throw invalida(
      'INTERNACAO_SO_NO_DESTINO_INTERNACAO',
      'A internação só vai com o destino internação.',
    )
  }
  if (corpo.internacaoId) {
    const i = INTERNACOES.find((x) => x.id === corpo.internacaoId)
    if (!i || i.pacienteId !== f.pacienteId || i.status !== 'INTERNADO') {
      throw falha(
        403,
        'INTERNACAO_INVALIDA',
        'A internação não é deste paciente ou já foi encerrada.',
      )
    }
  }
  const dias = corpo.retiradaDePontosEmDias
  if (dias != null && (dias < RETIRADA_DE_PONTOS_MIN || dias > RETIRADA_DE_PONTOS_MAX)) {
    throw falha(400, 'DADOS_INVALIDOS', 'A retirada dos pontos vai de 1 a 60 dias.', {
      campo: 'retiradaDePontosEmDias',
    })
  }
  const faltam: string[] = [...f.checklist.faltamPos]
  if (f.anestesia && !f.anestesia.fimEm) faltam.push('ANESTESIA_SEM_FIM')
  if (faltam.length) {
    throw falha(
      409,
      'CIRURGIA_CHECKLIST_INCOMPLETO',
      'Falta o checklist do pós-operatório ou o fim da anestesia para dar alta.',
      { faltam },
    )
  }
  if (f.graveSemContato) {
    throw falha(
      409,
      'CIRURGIA_GRAVE_SEM_CONTATO',
      'Houve intercorrência grave: registre o contato com o responsável antes da alta.',
    )
  }
  f.fase = 'ALTA'
  f.altaEm = em
  f.alta = {
    destino: corpo.destinoDaAlta === 'INTERNACAO' ? 'INTERNACAO' : 'CASA',
    internacaoId: corpo.internacaoId ?? null,
    instrucoes,
    cuidados: [...new Set(corpo.cuidados ?? [])],
    retiradaDePontosEmDias: dias ?? null,
    retornoSugeridoEm: dias ? somarDias(em.slice(0, 10), dias) : null,
    porProfissionalId: quem,
    porNome: nomeDe(quem),
  }
  f.versao += 1
  return comoAPI(f)
}

export function liberar(
  atendimentoId: string,
  etapa: unknown,
  quem = QUEM_USA,
  em = agoraIso(),
): Liberacao {
  const { f } = fichaDe(atendimentoId)
  if (etapa !== 'EM_RECUPERACAO' && etapa !== 'ALTA') {
    throw falha(400, 'DADOS_INVALIDOS', 'Escolha a etapa a liberar.', { campo: 'etapa' })
  }
  const pode = etapa === 'ALTA' ? f.fase === 'ALTA' : f.fase === 'RECUPERACAO' || f.fase === 'ALTA'
  if (!pode) {
    throw falha(409, 'CIRURGIA_FASE_INVALIDA', 'Esta etapa ainda não pode ser liberada.', {
      faseAtual: f.fase,
    })
  }
  if (f.graveSemContato) {
    throw falha(
      409,
      'CIRURGIA_GRAVE_SEM_CONTATO',
      'Houve intercorrência grave: registre o contato com o responsável antes de liberar.',
    )
  }
  const p = paciente(f.pacienteId)
  if (p?.obitoEm || !p?.noApp) {
    return {
      id: f.id,
      publicado: false,
      motivo: p?.obitoEm ? 'OBITO' : 'SEM_VINCULO',
      etapa: null,
      liberadaEm: null,
      avisado: false,
    }
  }
  const ordem = ['EM_RECUPERACAO', 'ALTA']
  const atual = f.liberacao ? ordem.indexOf(f.liberacao.etapa) : -1
  if (f.liberacao && ordem.indexOf(etapa) <= atual) {
    return {
      id: f.id,
      publicado: true,
      motivo: null,
      etapa: f.liberacao.etapa,
      liberadaEm: f.liberacao.liberadaEm,
      avisado: false,
    }
  }
  f.liberacao = { etapa, liberadaEm: em, porProfissionalId: quem, porNome: nomeDe(quem) }
  const teveGrave = f.intercorrencias.some((i) => i.gravidade === 'GRAVE')
  return { id: f.id, publicado: true, motivo: null, etapa, liberadaEm: em, avisado: !teveGrave }
}

/* ----------------------------------------------------------- histórico e o finalizar */

export function historico(pacienteId: string) {
  semear()
  return [...FICHAS.values()]
    .filter((f) => f.pacienteId === pacienteId)
    .map(comoAPI)
    .sort(
      (a, b) => b.dataDoAtendimento.localeCompare(a.dataDoAtendimento) || b.id.localeCompare(a.id),
    )
    .map((f) => ({
      id: f.id,
      atendimentoId: f.atendimentoId,
      data: f.dataDoAtendimento,
      procedimento: f.procedimento,
      fase: f.fase,
      emergencia: f.emergencia,
      atendimentoStatus: f.atendimentoStatus,
      teveIntercorrenciaGrave: f.intercorrencias.some((i) => i.gravidade === 'GRAVE'),
    }))
}

/** O que a ficha cobra no finalizar do atendimento (o `faltam` do 422 `ATENDIMENTO_INCOMPLETO`). */
export function faltasDaCirurgia(atendimentoId: string): string[] {
  semear()
  const f = FICHAS.get(atendimentoId)
  if (!f || f.fase === 'ALTA' || f.fase === 'CANCELADA') return []
  const faltam = ['CIRURGIA_SEM_ALTA']
  if (f.checklist.faltamPos.length && f.fase !== 'PRE_OPERATORIO') {
    faltam.push('CIRURGIA_CHECKLIST_INCOMPLETO')
  }
  if (f.anestesia && !f.anestesia.fimEm) faltam.push('ANESTESIA_SEM_FIM')
  if (f.graveSemContato) faltam.push('CIRURGIA_GRAVE_SEM_CONTATO')
  return faltam
}

/**
 * O finalizar manda as duas versões da ficha que a tela mostrou: ausentes ou velhas, 409
 * `CIRURGIA_ALTERADA` (a tela relê e pede a confirmação de novo). `null` quando está tudo certo.
 */
export function conflitoDoFinalizar(
  atendimentoId: string,
  corpo: { versaoDaCirurgia?: unknown; versaoDoRegistroDaCirurgia?: unknown },
): ErroDaDemo | null {
  semear()
  const f = FICHAS.get(atendimentoId)
  if (!f) return null
  if (corpo.versaoDaCirurgia == null || corpo.versaoDoRegistroDaCirurgia == null) {
    return falha(
      409,
      'CIRURGIA_ALTERADA',
      'O atendimento tem ficha cirúrgica: confira a ficha antes de finalizar.',
      { reason: 'VERSAO_DA_CIRURGIA_OBRIGATORIA' },
    )
  }
  if (
    corpo.versaoDaCirurgia !== f.versao ||
    corpo.versaoDoRegistroDaCirurgia !== f.versaoDoRegistro
  ) {
    return falha(
      409,
      'CIRURGIA_ALTERADA',
      'A ficha cirúrgica mudou depois que você a abriu. Confira o resumo e finalize de novo.',
      { versaoAtual: f.versao, versaoDoRegistroAtual: f.versaoDoRegistro },
    )
  }
  return null
}

/** O atendimento com ficha não se descarta: anula. */
export function temFicha(atendimentoId: string) {
  semear()
  return FICHAS.has(atendimentoId)
}

/* ------------------------------------------------------------------- a história do dia */

/** A castração de hoje (08:30, `base/agenda.ts`): o paciente e o atendimento. */
export const DUQUE = 'demo-pac-002-2'
/** A emergência de novembro com sedação e alta para a internação. */
export const LASANHA = 'demo-pac-g017'

let semeado = false

type Passo = { em: string; fazer: () => unknown }

/** Roda os passos até a hora da demonstração; o que ainda não aconteceu fica de fora. */
function viver(passos: Passo[]) {
  const limite = agora().getTime()
  for (const passo of passos.sort((a, b) => ms(a.em) - ms(b.em))) {
    if (ms(passo.em) > limite) break
    passo.fazer()
  }
}

function semearCastracaoDoDuque() {
  const dia = hoje()
  const a = AGENDAMENTOS.find(
    (x) => x.pacienteId === DUQUE && x.tipoId === 'demo-tipo-cirurgia' && x.inicio.startsWith(dia),
  )
  if (!a?.atendimentoId) return
  const id = a.atendimentoId
  const r = registroDoAtendimento(id)
  if (!r || r.status !== 'RASCUNHO') return
  const h = (hora: string) => instante(dia, hora)
  const v = () => FICHAS.get(id)!.versao
  const marcar1 = (
    momento: Momento,
    item: ItemDoChecklist,
    hora: string,
    quem: string,
    resto = {},
  ) => ({
    em: h(hora),
    fazer: () => marcar(id, momento, item, { situacao: 'CONFERIDO', ...resto }, quem, h(hora)),
  })
  const farmaco = (
    hora: string,
    momento: NovoFarmaco['momento'],
    medicamentoId: string,
    via: NovoFarmaco['via'],
    mgPorKg: number,
  ) => ({
    em: h(hora),
    fazer: () =>
      registrarFarmaco(id, { momento, medicamentoId, via, mgPorKg, aplicadoEm: h(hora) }, RAFAEL),
  })
  const pontos: Array<[string, Partial<NovoPonto>, string]> = [
    [
      '08:55',
      {
        frequenciaCardiaca: 84,
        frequenciaRespiratoria: 12,
        spo2: 98,
        temperaturaC: 38.1,
        pressaoSistolica: 118,
        pressaoDiastolica: 64,
        pressaoMedia: 82,
        etco2: 38,
        nota: 'Intubado, isoflurano a 2%',
      },
      RAFAEL,
    ],
    [
      '09:00',
      {
        frequenciaCardiaca: 78,
        frequenciaRespiratoria: 10,
        spo2: 99,
        temperaturaC: 37.9,
        pressaoSistolica: 110,
        pressaoDiastolica: 60,
        pressaoMedia: 76,
        etco2: 40,
      },
      RAFAEL,
    ],
    [
      '09:05',
      {
        frequenciaCardiaca: 76,
        frequenciaRespiratoria: 10,
        spo2: 99,
        temperaturaC: 37.7,
        pressaoSistolica: 104,
        pressaoDiastolica: 56,
        pressaoMedia: 70,
        etco2: 41,
        nota: 'Incisão pré-escrotal',
      },
      RAFAEL,
    ],
    [
      '09:10',
      {
        frequenciaCardiaca: 72,
        frequenciaRespiratoria: 10,
        spo2: 98,
        temperaturaC: 37.6,
        pressaoSistolica: 92,
        pressaoDiastolica: 44,
        pressaoMedia: 60,
        etco2: 42,
      },
      RAFAEL,
    ],
    [
      '09:15',
      {
        frequenciaCardiaca: 70,
        frequenciaRespiratoria: 9,
        spo2: 98,
        temperaturaC: 37.5,
        pressaoSistolica: 86,
        pressaoDiastolica: 42,
        pressaoMedia: 57,
        etco2: 43,
        nota: 'Isoflurano reduzido a 1,5%',
      },
      RAFAEL,
    ],
    [
      '09:20',
      {
        frequenciaCardiaca: 210,
        frequenciaRespiratoria: 10,
        spo2: 98,
        temperaturaC: 37.4,
        pressaoSistolica: 98,
        pressaoDiastolica: 52,
        pressaoMedia: 66,
        etco2: 41,
      },
      LUCAS,
    ],
    [
      '09:25',
      {
        frequenciaCardiaca: 82,
        frequenciaRespiratoria: 11,
        spo2: 99,
        temperaturaC: 37.3,
        pressaoSistolica: 112,
        pressaoDiastolica: 60,
        pressaoMedia: 76,
        etco2: 40,
      },
      RAFAEL,
    ],
    [
      '09:30',
      {
        frequenciaCardiaca: 86,
        frequenciaRespiratoria: 12,
        spo2: 99,
        temperaturaC: 37.2,
        pressaoSistolica: 116,
        pressaoDiastolica: 62,
        pressaoMedia: 79,
        etco2: 39,
      },
      RAFAEL,
    ],
    [
      '09:35',
      {
        frequenciaCardiaca: 88,
        frequenciaRespiratoria: 12,
        spo2: 98,
        temperaturaC: 37.1,
        pressaoSistolica: 118,
        pressaoDiastolica: 64,
        pressaoMedia: 81,
        etco2: 38,
        nota: 'Sutura intradérmica',
      },
      RAFAEL,
    ],
    [
      '09:40',
      {
        frequenciaCardiaca: 90,
        frequenciaRespiratoria: 13,
        spo2: 98,
        temperaturaC: 37.0,
        pressaoSistolica: 120,
        pressaoDiastolica: 66,
        pressaoMedia: 83,
        etco2: 38,
      },
      RAFAEL,
    ],
    [
      '09:45',
      {
        frequenciaCardiaca: 92,
        frequenciaRespiratoria: 14,
        spo2: 98,
        temperaturaC: 36.9,
        pressaoSistolica: 122,
        pressaoDiastolica: 68,
        pressaoMedia: 85,
        etco2: 37,
        nota: 'Isoflurano desligado',
      },
      RAFAEL,
    ],
    [
      '09:55',
      {
        frequenciaCardiaca: 104,
        frequenciaRespiratoria: 18,
        spo2: 97,
        temperaturaC: 36.8,
        nota: 'Extubado, reflexo de deglutição presente',
      },
      RAFAEL,
    ],
    [
      '10:10',
      {
        frequenciaCardiaca: 98,
        frequenciaRespiratoria: 20,
        temperaturaC: 37.1,
        nota: 'Manta térmica',
      },
      LUCAS,
    ],
    ['10:25', { frequenciaCardiaca: 96, frequenciaRespiratoria: 22, temperaturaC: 37.5 }, LUCAS],
  ]
  const passos: Passo[] = [
    {
      em: h('08:34'),
      fazer: () =>
        abrir(id, {
          procedimento: 'Orquiectomia eletiva pré-escrotal',
          salaId: 'demo-sala-cir',
          asa: 'I',
          equipe: [
            { profissionalId: BRUNO, papel: 'CIRURGIAO' },
            { profissionalId: RAFAEL, papel: 'ANESTESISTA' },
            { profissionalId: LUCAS, papel: 'CIRCULANTE' },
          ],
        }),
    },
    marcar1('PRE', 'IDENTIFICACAO_DO_PACIENTE', '08:36', LUCAS),
    marcar1('PRE', 'PESO_CONFERIDO', '08:36', LUCAS),
    marcar1('PRE', 'JEJUM_DE_ALIMENTO', '08:37', LUCAS, { valorRelatado: 12 }),
    marcar1('PRE', 'JEJUM_DE_AGUA', '08:37', LUCAS, { valorRelatado: 3 }),
    marcar1('PRE', 'TERMO_ACEITO', '08:38', LUCAS),
    marcar1('PRE', 'EXAMES_PRE_OPERATORIOS', '08:38', BRUNO),
    marcar1('PRE', 'ALERGIAS_CONFERIDAS', '08:39', LUCAS),
    marcar1('PRE', 'ACESSO_VENOSO', '08:44', LUCAS),
    marcar1('PRE', 'MEDICACAO_EM_USO_CONFERIDA', '08:39', LUCAS, { situacao: 'NAO_SE_APLICA' }),
    marcar1('PRE', 'MATERIAL_CONFERIDO', '08:45', LUCAS),
    {
      em: h('08:40'),
      fazer: () =>
        gravarAnestesia(
          id,
          {
            versao: v(),
            anestesistaProfissionalId: RAFAEL,
            tecnica: 'GERAL_INALATORIA',
            viaAerea: 'INTUBADO',
            asa: 'I',
          },
          h('08:40'),
        ),
    },
    farmaco('08:41', 'PRE_ANESTESICO', 'demo-med-dexmedetomidina', 'INTRAMUSCULAR', 0.005),
    farmaco('08:41', 'PRE_ANESTESICO', 'demo-med-metadona', 'INTRAMUSCULAR', 0.3),
    farmaco('08:42', 'PRE_ANESTESICO', 'demo-med-maropitant-10', 'SUBCUTANEA', 1),
    { em: h('08:48'), fazer: () => passarDeFase(id, 'iniciar', v(), h('08:48')) },
    {
      em: h('08:50'),
      fazer: () =>
        gravarAnestesia(
          id,
          {
            versao: v(),
            anestesistaProfissionalId: RAFAEL,
            tecnica: 'GERAL_INALATORIA',
            viaAerea: 'INTUBADO',
            inicioEm: h('08:50'),
            observacao:
              'Indução com propofol até o efeito. Manutenção com isoflurano em oxigênio a 100%, vaporizador entre 1,5 e 2%. Fluidoterapia com ringer com lactato a 5 mL/kg/h.',
          },
          h('08:50'),
        ),
    },
    farmaco('08:50', 'INDUCAO', 'demo-med-propofol', 'INTRAVENOSA', 3),
    farmaco('08:52', 'INDUCAO', 'demo-med-cefazolina-1g', 'INTRAVENOSA', 22),
    ...pontos.map(([hora, medidas, quem]) => ({
      em: h(hora),
      fazer: () => registrarPonto(id, { em: h(hora), ...medidas }, quem),
    })),
    {
      em: h('09:22'),
      fazer: () =>
        registrarIntercorrencia(
          id,
          {
            em: h('09:12'),
            tipo: 'HIPOTENSAO',
            gravidade: 'LEVE',
            conduta:
              'PAM de 57 a 60 mmHg depois da tração do cordão espermático. Isoflurano reduzido de 2% para 1,5% e bolus de ringer com lactato, 5 mL/kg em 10 minutos.',
            desfecho: 'PAM voltou a 76 mmHg às 09:25, sem outra medida.',
          },
          RAFAEL,
          h('09:22'),
        ),
    },
    {
      em: h('09:24'),
      fazer: () => {
        const ponto = FICHAS.get(id)!.pontos.find((p) => p.frequenciaCardiaca === 210)
        if (ponto) {
          anularPonto(
            id,
            ponto.id,
            'Frequência digitada errado: era 110 bpm no monitor.',
            h('09:24'),
          )
        }
      },
    },
    farmaco('09:30', 'ANALGESIA', 'demo-med-dipirona-500', 'INTRAVENOSA', 25),
    { em: h('09:50'), fazer: () => passarDeFase(id, 'terminar', v(), h('09:50')) },
    {
      em: h('09:58'),
      fazer: () =>
        gravarAnestesia(
          id,
          {
            versao: v(),
            anestesistaProfissionalId: RAFAEL,
            tecnica: 'GERAL_INALATORIA',
            fimEm: h('09:55'),
          },
          h('09:58'),
        ),
    },
    { em: h('10:02'), fazer: () => liberar(id, 'EM_RECUPERACAO', BRUNO, h('10:02')) },
    {
      em: h('10:05'),
      fazer: () =>
        registrarContato(
          id,
          {
            versaoDoRegistro: FICHAS.get(id)!.versaoDoRegistro,
            motivo: 'OUTRO',
            canal: 'TELEFONE',
            nota: 'Ricardo avisado de que a cirurgia terminou bem. Vem às 11 h com o Thor e leva o Duque depois da alta.',
          },
          BRUNO,
          h('10:05'),
        ),
    },
    marcar1('POS', 'RECUPERACAO_DA_CONSCIENCIA', '10:08', LUCAS),
    marcar1('POS', 'DOR_AVALIADA', '10:15', LUCAS),
    marcar1('POS', 'TEMPERATURA_CONFERIDA', '10:26', LUCAS),
  ]
  viver(passos)
}

/** A desobstrução uretral da Lasanha (emergência de novembro): fechada, com alta para a internação. */
function semearDesobstrucaoDaLasanha() {
  const a = AGENDAMENTOS.find(
    (x) =>
      x.pacienteId === LASANHA &&
      x.tipoId === 'demo-tipo-emergencia' &&
      x.status === 'FINALIZADO' &&
      x.atendimentoId,
  )
  if (!a?.atendimentoId) return
  const r = registroDoAtendimento(a.atendimentoId)
  if (!r) return
  const dia = a.inicio.slice(0, 10)
  const inicio = a.iniciadoEm ?? a.inicio
  const t = (min: number) => somarMinutos(inicio, min)
  const peso = r.exame.vitais.peso.valor ?? paciente(LASANHA)?.pesoKg ?? 1.6
  const marcacoes = (momento: Momento, itens: readonly ItemDoChecklist[], em: string) =>
    itens.map((item) => {
      const m = marcacaoVazia(momento, item)
      const naoSeAplica = item === 'JEJUM_DE_ALIMENTO' || item === 'JEJUM_DE_AGUA'
      return {
        ...m,
        situacao:
          item === 'TERMO_ACEITO' ? 'DISPENSADO' : naoSeAplica ? 'NAO_SE_APLICA' : 'CONFERIDO',
        justificativa:
          item === 'TERMO_ACEITO'
            ? 'Emergência: bexiga distendida e risco de ruptura; a responsável autorizou por telefone.'
            : null,
        vistoPeloSistema: item === 'PESO_CONFERIDO' ? { pesoKg: peso, pesoOrigem: 'EXAME' } : null,
        porProfissionalId: MARINA,
        porNome: nomeDe(MARINA),
        em,
      } satisfies MarcacaoDoItem
    })
  const pre = marcacoes('PRE', ITENS_PRE, t(6))
  const pos = marcacoes('POS', ITENS_POS, t(70))
  const ponto = (
    min: number,
    fc: number,
    fr: number,
    spo2: number,
    temp: number,
    nota: string | null = null,
  ): Ponto => ({
    id: novoId('ponto'),
    em: t(min),
    frequenciaCardiaca: fc,
    frequenciaRespiratoria: fr,
    spo2,
    temperaturaC: temp,
    pressaoSistolica: null,
    pressaoDiastolica: null,
    pressaoMedia: null,
    etco2: null,
    foraDeOrdem: false,
    foraDaFaixa: foraDaFaixaDe(LASANHA, {
      frequenciaCardiaca: fc,
      frequenciaRespiratoria: fr,
      temperaturaC: temp,
    }),
    nota,
    registradoPorProfissionalId: LUCAS,
    registradoPorNome: nomeDe(LUCAS),
    anuladoEm: null,
    motivoDaAnulacao: null,
  })
  const f: Cirurgia = {
    id: novoId('cirurgia'),
    atendimentoId: r.id,
    pacienteId: LASANHA,
    atendimentoStatus: r.status,
    dataDoAtendimento: dia,
    fuso: FUSO,
    procedimento: 'Desobstrução uretral com sondagem',
    sala: null,
    emergencia: true,
    asa: 'III',
    fase: 'ALTA',
    iniciadaEm: t(12),
    terminadaEm: t(48),
    altaEm: t(75),
    canceladaEm: null,
    motivoDoCancelamento: null,
    encerradaPorObitoEm: null,
    equipe: [
      membroNaFicha({ profissionalId: MARINA, papel: 'CIRURGIAO' }),
      membroNaFicha({ profissionalId: CAMILA, papel: 'ANESTESISTA' }),
      membroNaFicha({ profissionalId: LUCAS, papel: 'AUXILIAR' }),
    ],
    checklist: { pre, pos, faltamPre: [], faltamPos: [] },
    sistema: { ...sistemaDe(r), jejumExigido: null },
    atoClinicoId: null,
    anestesia: {
      anestesistaProfissionalId: CAMILA,
      anestesistaNome: nomeDe(CAMILA),
      tecnica: 'SEDACAO',
      viaAerea: 'MASCARA',
      pesoKg: peso,
      pesoOrigem: 'EXAME',
      pesoDivergenteConfirmadoEm: null,
      inicioEm: t(14),
      fimEm: t(50),
      observacao:
        'Oxigênio por máscara durante a sedação. Sonda uretral fixada e ligada ao coletor.',
      confirmacoesDaObservacao: [],
    },
    farmacos: [],
    pontos: [
      ponto(16, 188, 28, 97, 37.4, 'Sedado, oxigênio por máscara'),
      ponto(26, 176, 24, 98, 37.2, 'Sonda passada; urina com sangue e cristais'),
      ponto(36, 170, 24, 98, 37.0),
      ponto(46, 182, 30, 97, 37.1, 'Acordando'),
    ],
    intercorrencias: [],
    contatos: [],
    graveSemContato: false,
    alta: {
      destino: 'INTERNACAO',
      internacaoId: null,
      instrucoes:
        'Segue para a internação por 48 horas com a sonda, soro e controle da urina. A família é avisada pelo boletim.',
      cuidados: ['COLAR_ELIZABETANO', 'REPOUSO', 'MEDICACAO_CONFORME_RECEITA'],
      retiradaDePontosEmDias: null,
      retornoSugeridoEm: null,
      porProfissionalId: MARINA,
      porNome: nomeDe(MARINA),
    },
    liberacao: null,
    versao: 24,
    versaoDoRegistro: 4,
  }
  /* Os fármacos passam pela mesma conta das rotas (peso da ficha, conferido no checklist). */
  FICHAS.set(r.id, f)
  const doses: Array<[number, NovoFarmaco['momento'], string, NovoFarmaco['via'], number]> = [
    [10, 'PRE_ANESTESICO', 'demo-med-dexmedetomidina', 'INTRAMUSCULAR', 0.008],
    [12, 'INDUCAO', 'demo-med-cetamina', 'INTRAVENOSA', 2],
    [14, 'ANALGESIA', 'demo-med-metadona', 'INTRAMUSCULAR', 0.2],
  ]
  for (const [min, momento, medicamentoId, via, mgPorKg] of doses) {
    const c = conta(f, r, { momento, medicamentoId, via, mgPorKg })
    const m = medicamento(medicamentoId)!
    f.farmacos.push({
      id: novoId('farmaco'),
      ordem: f.farmacos.length + 1,
      momento,
      medicamentoId,
      medicamentoNome: m.nome,
      principioAtivo: m.principioAtivo,
      concentracao: m.concentracao,
      unidadeApresentacao: m.unidadeApresentacao,
      regimeControle: m.controle,
      controladoForaDoSistema: m.controle !== 'NENHUM',
      via,
      mgPorKg,
      pesoKg: c.previa.pesoKg,
      pesoOrigem: c.previa.pesoOrigem,
      mgPorAdministracao: c.previa.mgPorAdministracao,
      quantidade: c.previa.quantidade,
      unidade: c.previa.unidade,
      fracao: c.previa.fracao,
      mgReal: c.previa.mgReal,
      alergiaConfirmada: false,
      proibidoConfirmado: false,
      arredondamentoConfirmado: c.pendentes.includes('DOSE_ARREDONDADA'),
      foraDaFaixaConfirmada: c.pendentes.includes('FORA_DA_FAIXA'),
      pesoImplausivelConfirmado: false,
      pesoDivergenteConfirmado: false,
      avisosNoAto: c.avisosNoAto,
      aplicadoEm: t(min),
      aplicadoPorProfissionalId: CAMILA,
      aplicadoPorNome: nomeDe(CAMILA),
      anuladoEm: null,
      motivoDaAnulacao: null,
    })
  }
  f.versaoDoRegistro = f.farmacos.length + f.pontos.length
}

function semear() {
  if (semeado) return
  semeado = true
  semearDesobstrucaoDaLasanha()
  semearCastracaoDoDuque()
}

/** Para os testes: volta ao estado da carga da página. */
export function reiniciarCirurgias() {
  FICHAS.clear()
  semeado = false
}
