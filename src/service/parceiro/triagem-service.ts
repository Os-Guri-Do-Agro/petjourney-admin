/**
 * A triagem da chegada pela API (guia `dezembro/guias/triagem.md`; cards PJ-D9JIC4, PJ-3KJADS e
 * PJ-0S45CJ). Só no módulo Clínica, sob `/parceiro/portal/clinica`.
 *
 * - **Na chegada:** a recepção escreve uma queixa curta (até 200) e liga o sinal de atenção, que só
 *   sobe. Vão no corpo da chegada (`triagem`), e o desfazer da chegada leva os dois junto.
 * - **Antes da chegada** (o responsável ligou avisando), o registro grava o sinal; a equipe é chamada
 *   quando o animal chega, mesmo na chegada simples.
 * - **Chamar de novo:** `chamarDeNovo` com a `versao` lida, no máximo a cada 10 minutos por chegada
 *   (a triagem traz `proximaChamadaEm`; antes disso, 429 `TRIAGEM_CHAMADA_RECENTE`).
 * - **A cor** (PJ-3KJADS): só um profissional (`triagem.classificar` e ficha ativa) dá, a quem está
 *   na sala de espera. Baixar a prioridade pede motivo. Os nomes das cores e dos níveis vêm da escala
 *   (`GET triagem/escala`), nos 6 idiomas: a tela não repete a tabela.
 * - **A emergência avulsa** (PJ-0S45CJ): um clique abre o cadastro rápido (o animal novo pode ficar
 *   sem nome; o responsável, sem identificar), o agendamento de emergência já na sala de espera e a
 *   triagem com o sinal. A equipe clínica é avisada na hora. O `Idempotency-Key` é obrigatório.
 *
 * Toda escrita leva `Idempotency-Key`: o clique duplo não grava duas vezes. O erro decide a tela
 * pelo `codigo` (`lerErroDaTriagem`); a `message` da API já vem no idioma.
 */
import type { Locale } from '@/i18n/locales'

import { apiFetch, ApiError } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  ChegadaDto,
  ClassificacaoDaTriagemDto,
  EmergenciaAvulsaCriadaDto,
  EmergenciaAvulsaDto,
  EscalaDto,
  HistoricoDaTriagemDto,
  MutacaoDaAgendaDto,
  NivelDaEscalaDto,
  ReavaliacaoDto,
  RegistroDaTriagemDto,
  TriagemDto,
  TriagemNaChegadaDto,
} from '../contrato/openapi'
import { comIdempotencia } from '../idempotencia'

export type Triagem = TriagemDto
export type CorDaTriagem = NonNullable<TriagemDto['cor']>
export type RegistroDaTriagem = RegistroDaTriagemDto
export type TriagemNaChegada = TriagemNaChegadaDto
export type ClassificacaoDaTriagem = ClassificacaoDaTriagemDto
export type EscalaDaTriagem = EscalaDto
export type NivelDaEscala = NivelDaEscalaDto
export type HistoricoDaTriagem = HistoricoDaTriagemDto
export type Reavaliacao = ReavaliacaoDto
export type EmergenciaAvulsa = EmergenciaAvulsaDto
export type EmergenciaCriada = EmergenciaAvulsaCriadaDto
export type EspecieDaEmergencia = NonNullable<EmergenciaAvulsaDto['paciente']>['especie']
/** Quem pode atender a emergência, quando o servidor não acha um sozinho (422). */
export type CandidatoDaEmergencia = { id: string; nome: string }

/** As cinco cores, da mais urgente à menos (a ordem da escala quando ela ainda não chegou). */
export const CORES_DA_TRIAGEM: readonly CorDaTriagem[] = [
  'VERMELHO',
  'LARANJA',
  'AMARELO',
  'VERDE',
  'AZUL',
]

/** O motivo de baixar a prioridade: de 5 a 200 caracteres. */
export const MOTIVO_MIN = 5
export const MOTIVO_MAX = 200

type ParceiroQuery = { parceiroId?: string | null }

/** A queixa: de 1 a 200 caracteres, contados como a API conta (code points, depois de aparar). */
export const QUEIXA_MAX = 200

/** "Chamar de novo" no máximo uma vez a cada 10 minutos por chegada (o servidor manda a hora). */
export const INTERVALO_ENTRE_CHAMADAS_MIN = 10

/** Os limites do cadastro rápido da emergência (em code points, como a API conta). */
export const NOME_DO_ANIMAL_MAX = 80
export const ESPECIE_OUTRA_MAX = 60
export const NOME_DO_RESPONSAVEL_MIN = 2
export const NOME_DO_RESPONSAVEL_MAX = 120
export const TELEFONE_MAX = 30

const CLINICA = '/parceiro/portal/clinica'

function comQuery(caminho: string, params?: ParceiroQuery) {
  return params?.parceiroId
    ? `${caminho}?parceiroId=${encodeURIComponent(params.parceiroId)}`
    : caminho
}

function doAgendamento(id: string, resto = '') {
  return `${CLINICA}/agendamentos/${encodeURIComponent(id)}${resto}`
}

async function dados<T>(promise: Promise<ApiEnvelope<T>>) {
  return (await promise).data
}

/* ------------------------------------------------------------------------------- leitura */

/** A triagem corrente do agendamento (a perna principal). Sem triagem: `existe: false`, `versao: 0`. */
export function lerTriagem(agendamentoId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Triagem>>(comQuery(doAgendamento(agendamentoId, '/triagem'), params)),
  )
}

/** Os 5 níveis com os nomes nos 6 idiomas e a meta de espera de cada cor. */
export function lerEscala(params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<EscalaDaTriagem>>(comQuery(`${CLINICA}/triagem/escala`, params)),
  )
}

/** As cores dadas ao agendamento, da mais antiga à mais recente (até 20), com quem deu e o motivo. */
export function lerHistorico(agendamentoId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<HistoricoDaTriagem>>(
      comQuery(doAgendamento(agendamentoId, '/triagem/historico'), params),
    ),
  )
}

/* -------------------------------------------------------------------------------- escrita */

/**
 * A recepção registra a queixa e o sinal (antes de o atendimento começar). Sem `versao`, só cria
 * (já existindo, 409 `TRIAGEM_ALTERADA`); para mudar ou chamar de novo, a `versao` que a tela leu.
 */
export function registrarTriagem(
  agendamentoId: string,
  registro: RegistroDaTriagem,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Triagem>>(
      comQuery(doAgendamento(agendamentoId, '/triagem/registro'), params),
      comIdempotencia(chave, { method: 'PUT', body: JSON.stringify(registro) }),
    ),
  )
}

/**
 * A chegada com a triagem, numa transação só (a mesma resposta da chegada de sempre, com o
 * `desfazerToken`: o desfazer leva a triagem junto). Sem `triagem`, é a chegada simples.
 */
export function chegarComTriagem(
  agendamentoId: string,
  versao: number,
  triagem: TriagemNaChegada | null,
  chave: string,
  params?: ParceiroQuery,
) {
  const corpo: ChegadaDto = triagem ? { versao, triagem } : { versao }
  return dados(
    apiFetch<ApiEnvelope<MutacaoDaAgendaDto>>(
      comQuery(doAgendamento(agendamentoId, '/chegada'), params),
      comIdempotencia(chave, { method: 'POST', body: JSON.stringify(corpo) }),
    ),
  )
}

/**
 * O profissional dá ou muda a cor de quem está na sala de espera (`versao` 0 sem triagem). A queixa
 * nova vai junto; baixar a prioridade pede `motivo` (400 `TRIAGEM_MOTIVO_OBRIGATORIO`).
 */
export function classificarTriagem(
  agendamentoId: string,
  classificacao: ClassificacaoDaTriagem,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Triagem>>(
      comQuery(doAgendamento(agendamentoId, '/triagem/classificacao'), params),
      comIdempotencia(chave, { method: 'PUT', body: JSON.stringify(classificacao) }),
    ),
  )
}

/**
 * A emergência avulsa (`POST triagem/emergencias`): o cadastro rápido, o agendamento de emergência
 * já na sala de espera e a triagem com o sinal, numa transação. A chave é obrigatória: nasce quando
 * o formulário abre e se repete no reenvio, e o clique duplo não cria duas emergências.
 */
export function abrirEmergencia(corpo: EmergenciaAvulsa, chave: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<EmergenciaCriada>>(
      comQuery(`${CLINICA}/triagem/emergencias`, params),
      comIdempotencia(chave, { method: 'POST', body: JSON.stringify(corpo) }),
    ),
  )
}

/** O formulário da emergência, como a tela guarda. */
export type FormularioDaEmergencia = {
  /** O animal novo (cadastro rápido) ou um paciente da casa. */
  animal: 'NOVO' | 'CADASTRADO'
  pacienteId: string | null
  especie: EspecieDaEmergencia | null
  especieOutra: string
  nome: string
  responsavel: string
  telefone: string
  queixa: string
  profissionalId: string | null
}

/** O que falta ou passa do tamanho, campo a campo (vazio: o corpo vai). */
export type FaltaNaEmergencia =
  | 'PACIENTE'
  | 'ESPECIE'
  | 'ESPECIE_OUTRA'
  | 'NOME'
  | 'RESPONSAVEL'
  | 'TELEFONE'
  | 'QUEIXA'
  | 'PROFISSIONAL'

/**
 * O que impede de abrir a emergência. `pedeProfissional`: o servidor já respondeu que não acha
 * quem atende (422), e a pessoa precisa escolher.
 */
export function faltasDaEmergencia(
  f: FormularioDaEmergencia,
  pedeProfissional = false,
): FaltaNaEmergencia[] {
  const faltas: FaltaNaEmergencia[] = []
  const tamanho = tamanhoDaQueixa
  if (f.animal === 'CADASTRADO') {
    if (!f.pacienteId) faltas.push('PACIENTE')
  } else {
    if (!f.especie) faltas.push('ESPECIE')
    if (f.especie === 'OUTRO') {
      const n = tamanho(f.especieOutra)
      if (n < 1 || n > ESPECIE_OUTRA_MAX) faltas.push('ESPECIE_OUTRA')
    }
    if (tamanho(f.nome) > NOME_DO_ANIMAL_MAX) faltas.push('NOME')
    const responsavel = tamanho(f.responsavel)
    if (
      responsavel &&
      (responsavel < NOME_DO_RESPONSAVEL_MIN || responsavel > NOME_DO_RESPONSAVEL_MAX)
    ) {
      faltas.push('RESPONSAVEL')
    }
    if (tamanho(f.telefone) > TELEFONE_MAX) faltas.push('TELEFONE')
  }
  if (!queixaCabe(f.queixa)) faltas.push('QUEIXA')
  if (pedeProfissional && !f.profissionalId) faltas.push('PROFISSIONAL')
  return faltas
}

/**
 * O corpo da emergência: o paciente da casa (`pacienteId`) ou o animal novo (`paciente`, com o
 * responsável novo só se alguém escreveu o nome ou o telefone; sem nada, o servidor grava "Responsável
 * não identificado"). A queixa e quem atende só quando há.
 */
export function corpoDaEmergencia(f: FormularioDaEmergencia): EmergenciaAvulsa {
  const corpo: EmergenciaAvulsa = {}
  if (f.animal === 'CADASTRADO') {
    if (f.pacienteId) corpo.pacienteId = f.pacienteId
  } else if (f.especie) {
    const nome = f.nome.trim()
    corpo.paciente = { especie: f.especie }
    if (nome) corpo.paciente.nome = nome
    if (f.especie === 'OUTRO') corpo.paciente.especieOutra = f.especieOutra.trim()
    const responsavel = f.responsavel.trim()
    const telefone = f.telefone.trim()
    if (responsavel || telefone) {
      corpo.cliente = {}
      if (responsavel) corpo.cliente.nome = responsavel
      if (telefone) corpo.cliente.telefone = telefone
    }
  }
  const queixa = f.queixa.trim()
  if (queixa) corpo.queixa = queixa
  if (f.profissionalId) corpo.profissionalId = f.profissionalId
  return corpo
}

/** Os veterinários que o 422 `TRIAGEM_SEM_PROFISSIONAL` oferece (a tela pergunta quem atende). */
export function candidatosDoErro(err: unknown): CandidatoDaEmergencia[] {
  if (!(err instanceof ApiError)) return []
  const lista = err.detalhes.candidatos
  if (!Array.isArray(lista)) return []
  return lista.filter(
    (c): c is CandidatoDaEmergencia =>
      Boolean(c) && typeof c.id === 'string' && typeof c.nome === 'string',
  )
}

/* -------------------------------------------------------------------------------- escala */

/** A chave do nome na escala (`nomes`, `nomesDaCor`) para cada idioma do portal. */
const CHAVE_DO_NOME: Record<Locale, string> = {
  pt: 'pt-BR',
  en: 'en-US',
  'en-GB': 'en-GB',
  es: 'es-419',
  sr: 'sr-Latn',
  ar: 'ar',
}

/** O nome no idioma da tela; sem ele, o português (o idioma padrão da API). */
export function nomeNaEscala(nomes: Record<string, string> | undefined, locale: string) {
  if (!nomes) return ''
  return nomes[CHAVE_DO_NOME[locale as Locale] ?? ''] ?? nomes['pt-BR'] ?? ''
}

/** O nível da cor (1 é o mais urgente): o da escala; sem ela, a posição na ordem das cores. */
export function nivelDaCor(cor: CorDaTriagem, escala?: EscalaDaTriagem | null) {
  return escala?.niveis.find((n) => n.cor === cor)?.nivel ?? CORES_DA_TRIAGEM.indexOf(cor) + 1
}

/** A cor nova baixa a prioridade (de Vermelho para Verde, por exemplo): o motivo é obrigatório. */
export function baixaAPrioridade(
  de: CorDaTriagem | null | undefined,
  para: CorDaTriagem,
  escala?: EscalaDaTriagem | null,
) {
  return Boolean(de) && nivelDaCor(para, escala) > nivelDaCor(de!, escala)
}

/** O motivo cabe: de 5 a 200 caracteres (code points, depois de aparar). */
export function motivoCabe(texto: string) {
  const n = tamanhoDaQueixa(texto)
  return n >= MOTIVO_MIN && n <= MOTIVO_MAX
}

/**
 * A classificação a partir do formulário: a cor, a `versao` lida, a queixa só se mudou (vazia não
 * apaga) e o motivo só quando a prioridade baixa.
 */
export function classificacaoDoFormulario(
  formulario: { cor: CorDaTriagem; queixa: string; motivo: string },
  atual: Pick<Triagem, 'versao' | 'cor' | 'queixa'> | null,
  escala?: EscalaDaTriagem | null,
): ClassificacaoDaTriagem {
  const corpo: ClassificacaoDaTriagem = { cor: formulario.cor, versao: atual?.versao ?? 0 }
  const queixa = formulario.queixa.trim()
  if (queixa && queixa !== (atual?.queixa ?? '')) corpo.queixa = queixa
  if (baixaAPrioridade(atual?.cor, formulario.cor, escala)) corpo.motivo = formulario.motivo.trim()
  return corpo
}

/* ------------------------------------------------------------------------------- regras */

/** O tamanho da queixa como a API conta: em code points, depois de aparar. */
export function tamanhoDaQueixa(texto: string) {
  return [...texto.trim()].length
}

/** A queixa cabe (vazia vale: a queixa é opcional). */
export function queixaCabe(texto: string) {
  return tamanhoDaQueixa(texto) <= QUEIXA_MAX
}

/**
 * O que a chegada leva da triagem, a partir do que a recepção escreveu antes de marcar: a queixa
 * que mudou (vazia não apaga: a API só grava de 1 a 200) e o sinal que ainda não estava ligado.
 * Nada mudou: `null`, e a chegada vai simples (o sinal de antes chama a equipe do mesmo jeito).
 */
export function triagemParaAChegada(
  rascunho: { queixa: string; sinal: boolean },
  atual: Pick<Triagem, 'queixa' | 'sinalDeAtencao'> | null,
): TriagemNaChegada | null {
  const corpo: TriagemNaChegada = {}
  const queixa = rascunho.queixa.trim()
  if (queixa && queixa !== (atual?.queixa ?? '')) corpo.queixa = queixa
  if (rascunho.sinal && !atual?.sinalDeAtencao) corpo.sinalDeAtencao = true
  return Object.keys(corpo).length ? corpo : null
}

/**
 * O registro a partir do que a recepção mudou: a queixa nova e o sinal que sobe. Com a triagem já
 * gravada vai a `versao`; sem ela, nada (só cria). `null` quando não há o que gravar (a API recusaria
 * com 400 `TRIAGEM_SEM_QUEIXA_NEM_COR`).
 */
export function registroDoRascunho(
  rascunho: { queixa: string; sinal: boolean },
  atual: Pick<Triagem, 'existe' | 'versao' | 'queixa' | 'sinalDeAtencao'> | null,
): RegistroDaTriagem | null {
  const doCorpo = triagemParaAChegada(rascunho, atual)
  if (!doCorpo) return null
  const registro: RegistroDaTriagem = {}
  if (doCorpo.queixa) registro.queixa = doCorpo.queixa
  if (doCorpo.sinalDeAtencao) registro.sinalDeAtencao = true
  if (atual?.existe) registro.versao = atual.versao
  return registro
}

/** Chamar de novo só com o sinal ligado e depois de `proximaChamadaEm` (o relógio da tela). */
export function podeChamarDeNovo(
  triagem: Pick<Triagem, 'sinalDeAtencao' | 'proximaChamadaEm'> | null,
  agora: number,
) {
  if (!triagem?.sinalDeAtencao) return false
  if (!triagem.proximaChamadaEm) return true
  return Date.parse(triagem.proximaChamadaEm) <= agora
}

/** As situações em que a recepção ainda registra a queixa e o sinal (o atendimento não começou). */
export function triagemAberta(status: string | null | undefined) {
  return status === 'AGENDADO' || status === 'CONFIRMADO' || status === 'AGUARDANDO'
}

/* -------------------------------------------------------------------------------- erros */

export type ErroDaTriagem = {
  codigo: string
  mensagem: string
  status: number
  reason: string | null
  /** `TRIAGEM_ALTERADA`: a versão de agora. */
  versaoAtual: number | null
  /** `TRIAGEM_CHAMADA_RECENTE`: quando a recepção pode chamar de novo. */
  proximaChamadaEm: string | null
  /** 429: quantos segundos esperar. */
  tenteDeNovoEmSegundos: number | null
}

/** O erro de uma rota da triagem, pelo `codigo` (a tela decide por ele, nunca pela mensagem). */
export function lerErroDaTriagem(err: unknown, generico: string): ErroDaTriagem {
  if (!(err instanceof ApiError)) {
    return {
      codigo: '',
      mensagem: err instanceof Error && err.message ? err.message : generico,
      status: 0,
      reason: null,
      versaoAtual: null,
      proximaChamadaEm: null,
      tenteDeNovoEmSegundos: null,
    }
  }
  const d = err.detalhes
  const numero = (valor: unknown) => (typeof valor === 'number' ? valor : null)
  return {
    codigo: err.codigo ?? '',
    mensagem: err.message || generico,
    status: err.statusCode,
    reason: err.reason ?? (typeof d.reason === 'string' ? d.reason : null),
    versaoAtual: numero(d.versaoAtual),
    proximaChamadaEm: typeof d.proximaChamadaEm === 'string' ? d.proximaChamadaEm : null,
    tenteDeNovoEmSegundos: numero(d.tenteDeNovoEmSegundos),
  }
}
