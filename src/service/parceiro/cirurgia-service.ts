/**
 * A ficha cirúrgica pela API (guia `dezembro/guias/cirurgia-e-anestesia.md`; cards PJ-NHSIRS,
 * PJ-T5R6YP e PJ-8CW620). Mora no atendimento de cirurgia ou de emergência, sob
 * `/parceiro/portal/clinica/atendimentos/:id/cirurgia`, no módulo Clínica.
 *
 * - **Fases só para a frente:** pré-operatório, intraoperatório, recuperação e alta; cancelada só
 *   no pré. As passagens, o PATCH, a anestesia e a alta levam a `versao` que a tela leu (diferente:
 *   409 `CIRURGIA_ALTERADA` com `versaoAtual`; a tela relê e mostra o que mudou).
 * - **Duas versões:** `versao` (a ficha) e `versaoDoRegistro` (sobe a cada fármaco, ponto,
 *   intercorrência, contato e anulação). Ponto, fármaco e intercorrência não pedem versão; o
 *   contato pede a `versaoDoRegistro` que a tela viu.
 * - **Respostas:** as escritas devolvem a ficha inteira, menos as do ponto e do fármaco (registrar e
 *   anular), que devolvem só o item e as versões (a ficha inteira pode passar de 1 MB).
 *
 * Toda escrita que a API aceita com `Idempotency-Key` leva a chave (o clique duplo não grava duas
 * vezes; a repetição devolve a ficha como está). O erro decide a tela pelo `codigo`; a `message` da
 * API já vem no idioma da sessão.
 */
import { ApiError, apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  AbrirCirurgiaDto,
  AltaDaCirurgiaDto,
  AtualizarCirurgiaDto,
  CirurgiaDto,
  ClasseAsa,
  CanalDoContatoDaCirurgia,
  CuidadoNoPosOperatorio,
  FarmacoDaAnestesiaEntradaDto,
  FarmacoRegistradoDto,
  FarmacoRespostaDto,
  FaseDaCirurgia,
  GravarAnestesiaDto,
  GravidadeDaIntercorrencia,
  IntercorrenciaRespostaDto,
  ItemDoChecklistDaCirurgia,
  ItemDoChecklistRespostaDto,
  LiberacaoDaCirurgiaDto,
  MarcarItemDoChecklistDto,
  MembroDaEquipeDto,
  MembroDaEquipeRespostaDto,
  MomentoDoChecklist,
  MomentoDoFarmaco,
  MotivoDoContatoDaCirurgia,
  PaginaDoHistoricoDeCirurgiasDto,
  PapelNaCirurgia,
  PontoRegistradoDto,
  PontoRespostaDto,
  PreviaDoFarmacoDto,
  RegistrarContatoDaCirurgiaDto,
  RegistrarFarmacoDto,
  RegistrarIntercorrenciaDto,
  RegistrarPontoDto,
  SituacaoDoItemDoChecklist,
  TecnicaAnestesica,
  TipoDeIntercorrencia,
  ViaAereaDaAnestesia,
} from '../contrato/openapi'
import { comIdempotencia } from '../idempotencia'

export type Cirurgia = CirurgiaDto
export type FaseDaFicha = FaseDaCirurgia
export type Papel = PapelNaCirurgia
export type Asa = ClasseAsa
export type MembroDaEquipe = MembroDaEquipeDto
export type MembroNaFicha = MembroDaEquipeRespostaDto
export type Momento = MomentoDoChecklist
export type ItemDoChecklist = ItemDoChecklistDaCirurgia
export type MarcacaoDoItem = ItemDoChecklistRespostaDto
export type Situacao = SituacaoDoItemDoChecklist
export type NovaCirurgia = AbrirCirurgiaDto
export type EdicaoDaCirurgia = AtualizarCirurgiaDto
export type Marcacao = MarcarItemDoChecklistDto
export type FichaAnestesica = GravarAnestesiaDto
export type Tecnica = TecnicaAnestesica
export type ViaAerea = ViaAereaDaAnestesia
export type MomentoDoFarmacoNaFicha = MomentoDoFarmaco
export type Farmaco = FarmacoRespostaDto
export type PedidoDeFarmaco = FarmacoDaAnestesiaEntradaDto
export type NovoFarmaco = RegistrarFarmacoDto
export type PreviaDoFarmaco = PreviaDoFarmacoDto
export type FarmacoRegistrado = FarmacoRegistradoDto
export type Ponto = PontoRespostaDto
export type NovoPonto = RegistrarPontoDto
export type PontoRegistrado = PontoRegistradoDto
export type Intercorrencia = IntercorrenciaRespostaDto
export type NovaIntercorrencia = RegistrarIntercorrenciaDto
export type TipoDaIntercorrencia = TipoDeIntercorrencia
export type Gravidade = GravidadeDaIntercorrencia
export type NovoContato = RegistrarContatoDaCirurgiaDto
export type MotivoDoContato = MotivoDoContatoDaCirurgia
export type CanalDoContato = CanalDoContatoDaCirurgia
export type Alta = AltaDaCirurgiaDto
export type Cuidado = CuidadoNoPosOperatorio
export type Liberacao = LiberacaoDaCirurgiaDto
export type EtapaDaLiberacao = Liberacao['etapa'] & string
export type HistoricoDeCirurgias = PaginaDoHistoricoDeCirurgiasDto

/* ---------------------------------------------------------------------- o que a tela lista */

/** As fases na ordem em que a cirurgia anda (a cancelada fica fora da linha). */
export const FASES: readonly FaseDaFicha[] = [
  'PRE_OPERATORIO',
  'INTRAOPERATORIO',
  'RECUPERACAO',
  'ALTA',
]

/** Os papéis na equipe, na ordem da tela. Um cirurgião sempre; no máximo um anestesista. */
export const PAPEIS: readonly Papel[] = [
  'CIRURGIAO',
  'ANESTESISTA',
  'AUXILIAR',
  'INSTRUMENTADOR',
  'CIRCULANTE',
]
/** Os papéis que cabem mais de uma pessoa (o resto da equipe). */
export const PAPEIS_DE_APOIO: readonly Papel[] = ['AUXILIAR', 'INSTRUMENTADOR', 'CIRCULANTE']
/** Até 8 pessoas na equipe. */
export const EQUIPE_MAX = 8

export const CLASSES_ASA: readonly Asa[] = ['I', 'II', 'III', 'IV', 'V']

/** Os 10 itens do pré e os 6 do pós, na ordem da API. */
export const ITENS_PRE: readonly ItemDoChecklist[] = [
  'IDENTIFICACAO_DO_PACIENTE',
  'PESO_CONFERIDO',
  'JEJUM_DE_ALIMENTO',
  'JEJUM_DE_AGUA',
  'TERMO_ACEITO',
  'EXAMES_PRE_OPERATORIOS',
  'ALERGIAS_CONFERIDAS',
  'ACESSO_VENOSO',
  'MEDICACAO_EM_USO_CONFERIDA',
  'MATERIAL_CONFERIDO',
]
export const ITENS_POS: readonly ItemDoChecklist[] = [
  'RECUPERACAO_DA_CONSCIENCIA',
  'DOR_AVALIADA',
  'TEMPERATURA_CONFERIDA',
  'CURATIVO_E_SUTURA_CONFERIDOS',
  'ANALGESIA_PROGRAMADA',
  'INSTRUCOES_DE_ALTA_ENTREGUES',
]
/** Os itens de jejum levam as horas relatadas pelo responsável (0 a 72). */
export const ITENS_DE_JEJUM: readonly ItemDoChecklist[] = ['JEJUM_DE_ALIMENTO', 'JEJUM_DE_AGUA']
export const JEJUM_MAX_HORAS = 72

/** A justificativa da dispensa: de 20 a 300. O motivo de cancelar: de 10 a 300. */
export const JUSTIFICATIVA_MIN = 20
export const JUSTIFICATIVA_MAX = 300
export const MOTIVO_DO_CANCELAMENTO_MIN = 10
export const MOTIVO_DO_CANCELAMENTO_MAX = 300

/**
 * Os tamanhos dos textos, em caracteres depois de aparar (os `TEXTOS` de `regras/limites.ts` da
 * API, os mesmos dos CHECKs do banco).
 */
export const PROCEDIMENTO_MIN = 3
export const PROCEDIMENTO_MAX = 120
export const OBSERVACAO_DA_ANESTESIA_MAX = 500
export const NOTA_DO_PONTO_MAX = 120
export const CONDUTA_MIN = 5
export const CONDUTA_MAX = 500
export const DESFECHO_MAX = 300
export const NOTA_DO_CONTATO_MAX = 300
export const MOTIVO_DA_ANULACAO_MIN = 10
export const MOTIVO_DA_ANULACAO_MAX = 300

/** Os tetos da ficha (a API recusa o seguinte com 409). */
export const FARMACOS_MAX = 40
export const PONTOS_MAX = 288
export const INTERCORRENCIAS_MAX = 30

/** As fases em que a ficha (procedimento, sala, ASA, equipe) ainda muda. */
export const FASES_DA_FICHA: readonly FaseDaFicha[] = ['PRE_OPERATORIO', 'INTRAOPERATORIO']
/** Anestesia, fármaco e intercorrência: até a recuperação (depois da alta, nada mais se grava). */
export const FASES_ABERTAS: readonly FaseDaFicha[] = [
  'PRE_OPERATORIO',
  'INTRAOPERATORIO',
  'RECUPERACAO',
]
/** A monitoração (registrar e anular ponto): só no intra e na recuperação. */
export const FASES_DA_MONITORACAO: readonly FaseDaFicha[] = ['INTRAOPERATORIO', 'RECUPERACAO']

/* -------------------------------------------------------------------- anestesia e fármacos */

export const TECNICAS: readonly Tecnica[] = [
  'GERAL_INALATORIA',
  'GERAL_INJETAVEL',
  'SEDACAO',
  'LOCORREGIONAL',
  'EPIDURAL',
]
export const VIAS_AEREAS: readonly ViaAerea[] = ['INTUBADO', 'MASCARA', 'NENHUMA']
export const MOMENTOS_DO_FARMACO: readonly MomentoDoFarmacoNaFicha[] = [
  'PRE_ANESTESICO',
  'INDUCAO',
  'MANUTENCAO',
  'ANALGESIA',
  'RESGATE',
  'REVERSAO',
]

/**
 * Cada aviso que a API pede confirmado e o campo que o confirma (guia "Anestesia, fármacos e
 * monitoração"): a confirmação de um não vale pelo outro.
 */
export const CONFIRMACAO_DO_AVISO = {
  ALERGIA: 'alergiaConfirmada',
  ESPECIE_PROIBIDA: 'proibidoConfirmado',
  DOSE_ARREDONDADA: 'arredondamentoConfirmado',
  FORA_DA_FAIXA: 'foraDaFaixaConfirmada',
  PESO_IMPLAUSIVEL: 'pesoImplausivelConfirmado',
  PESO_DIVERGENTE: 'pesoDivergenteConfirmado',
  PESO_NAO_CONFERIDO: 'pesoNaoConferidoConfirmado',
} as const satisfies Record<PreviaDoFarmaco['confirmacoesPendentes'][number], keyof NovoFarmaco>
export type AvisoConfirmavel = keyof typeof CONFIRMACAO_DO_AVISO

/* ------------------------------------------------------------------------------ monitoração */

/** As medidas do ponto, na ordem da tabela, com a faixa que a API aceita (fora dela: 400). */
export const MEDIDAS_DO_PONTO = [
  { campo: 'frequenciaCardiaca', min: 0, max: 400, casas: 0 },
  { campo: 'frequenciaRespiratoria', min: 0, max: 200, casas: 0 },
  { campo: 'spo2', min: 0, max: 100, casas: 0 },
  { campo: 'temperaturaC', min: 20, max: 45, casas: 1 },
  { campo: 'pressaoSistolica', min: 0, max: 400, casas: 0 },
  { campo: 'pressaoDiastolica', min: 0, max: 400, casas: 0 },
  { campo: 'pressaoMedia', min: 0, max: 400, casas: 0 },
  { campo: 'etco2', min: 0, max: 100, casas: 0 },
] as const satisfies readonly {
  campo: keyof NovoPonto & keyof Ponto
  min: number
  max: number
  casas: number
}[]
export type MedidaDoPonto = (typeof MEDIDAS_DO_PONTO)[number]['campo']

/** Os vitais que a API marca fora da faixa do catálogo (tom neutro: não é alarme). */
export const FORA_DA_FAIXA_DO_CAMPO: Partial<Record<MedidaDoPonto, Ponto['foraDaFaixa'][number]>> =
  {
    frequenciaCardiaca: 'FREQUENCIA_CARDIACA',
    frequenciaRespiratoria: 'FREQUENCIA_RESPIRATORIA',
    temperaturaC: 'TEMPERATURA',
  }

/* -------------------------------------------------------------- intercorrências e contatos */

export const TIPOS_DE_INTERCORRENCIA: readonly TipoDaIntercorrencia[] = [
  'HIPOTENSAO',
  'BRADICARDIA',
  'ARRITMIA',
  'HIPOXEMIA',
  'HEMORRAGIA',
  'REACAO_ANAFILATICA',
  'PARADA_CARDIORRESPIRATORIA',
  'DESPERTAR_DIFICIL',
  'OUTRA',
]
export const GRAVIDADES: readonly Gravidade[] = ['LEVE', 'MODERADA', 'GRAVE']
export const CANAIS_DO_CONTATO: readonly CanalDoContato[] = [
  'TELEFONE',
  'PRESENCIAL',
  'VIDEOCHAMADA',
]
export const MOTIVOS_DO_CONTATO: readonly MotivoDoContato[] = [
  'INTERCORRENCIA_GRAVE',
  'OBITO',
  'OUTRO',
]

/* ---------------------------------------------------------------------------- a alta */

/** As instruções de alta (vão ao responsável na liberação da alta): de 10 a 2.000. */
export const INSTRUCOES_DE_ALTA_MIN = 10
export const INSTRUCOES_DE_ALTA_MAX = 2000
/** Os dias até tirar os pontos viram o retorno sugerido: de 1 a 60. */
export const RETIRADA_DE_PONTOS_MIN = 1
export const RETIRADA_DE_PONTOS_MAX = 60
export const DESTINOS_DA_ALTA: readonly Alta['destinoDaAlta'][] = ['CASA', 'INTERNACAO']
/** Os cuidados do pós-operatório, na ordem da API (até 8: todos). */
export const CUIDADOS: readonly Cuidado[] = [
  'COLAR_ELIZABETANO',
  'REPOUSO',
  'RESTRICAO_DE_ATIVIDADE',
  'CURATIVO',
  'DIETA_ESPECIAL',
  'SEM_BANHO',
  'MEDICACAO_CONFORME_RECEITA',
  'RETIRADA_DE_PONTOS',
]
/** O que o 409 `CIRURGIA_CHECKLIST_INCOMPLETO` da alta lista além dos itens do pós. */
export const FALTA_DA_ANESTESIA = 'ANESTESIA_SEM_FIM'

/** Em que fase cada momento do checklist se marca. */
export const FASES_DO_MOMENTO: Readonly<Record<Momento, readonly FaseDaFicha[]>> = {
  PRE: ['PRE_OPERATORIO'],
  POS: ['INTRAOPERATORIO', 'RECUPERACAO'],
}

/** A cirurgia só existe no atendimento destes tipos. */
export const TIPOS_COM_CIRURGIA = ['CIRURGIA', 'EMERGENCIA'] as const

/* ------------------------------------------------------------------------------- caminhos */

type ParceiroQuery = { parceiroId?: string | null }

const ATENDIMENTOS = '/parceiro/portal/clinica/atendimentos'

function comQuery(
  caminho: string,
  params?: ParceiroQuery & { cursor?: string | null; limit?: number },
) {
  const busca = new URLSearchParams()
  if (params?.parceiroId) busca.set('parceiroId', params.parceiroId)
  if (params?.cursor) busca.set('cursor', params.cursor)
  if (params?.limit) busca.set('limit', String(params.limit))
  const texto = busca.toString()
  return texto ? `${caminho}?${texto}` : caminho
}

function daCirurgia(atendimentoId: string, resto = '') {
  return `${ATENDIMENTOS}/${encodeURIComponent(atendimentoId)}/cirurgia${resto}`
}

async function dados<T>(promise: Promise<ApiEnvelope<T>>) {
  return (await promise).data
}

function escrita(metodo: 'POST' | 'PUT' | 'PATCH', corpo: unknown, chave?: string): RequestInit {
  const init: RequestInit = { method: metodo, body: JSON.stringify(corpo) }
  return chave ? comIdempotencia(chave, init) : init
}

/* --------------------------------------------------------------------------------- leitura */

/**
 * A ficha inteira. Sem ficha (404 `CIRURGIA_NAO_ABERTA`), devolve `null`: a tela oferece abrir.
 * Qualquer outro erro sobe.
 */
export async function lerCirurgia(
  atendimentoId: string,
  params?: ParceiroQuery,
): Promise<Cirurgia | null> {
  try {
    return await dados(apiFetch<ApiEnvelope<Cirurgia>>(comQuery(daCirurgia(atendimentoId), params)))
  } catch (err) {
    if (err instanceof ApiError && err.codigo === 'CIRURGIA_NAO_ABERTA') return null
    throw err
  }
}

/** O histórico do paciente nesta clínica, da mais nova, até 20 por página. */
export function historicoDeCirurgias(
  pacienteId: string,
  pagina: { cursor?: string | null; limit?: number } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<HistoricoDeCirurgias>>(
      comQuery(`/parceiro/portal/pacientes/${encodeURIComponent(pacienteId)}/cirurgias`, {
        ...params,
        cursor: pagina.cursor,
        limit: pagina.limit,
      }),
    ),
  )
}

/* ------------------------------------------------------------------ a ficha e as fases */

export function abrirCirurgia(
  atendimentoId: string,
  corpo: NovaCirurgia,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Cirurgia>>(
      comQuery(daCirurgia(atendimentoId), params),
      escrita('POST', corpo, chave),
    ),
  )
}

/** Procedimento, sala, ASA, emergência e a equipe inteira, só no pré e no intra. */
export function atualizarCirurgia(
  atendimentoId: string,
  corpo: EdicaoDaCirurgia,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Cirurgia>>(
      comQuery(daCirurgia(atendimentoId), params),
      escrita('PATCH', corpo, chave),
    ),
  )
}

/** Um item do checklist. O PRE só no pré; o POS no intra e na recuperação. */
export function marcarItem(
  atendimentoId: string,
  momento: Momento,
  item: ItemDoChecklist,
  corpo: Marcacao,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Cirurgia>>(
      comQuery(
        daCirurgia(
          atendimentoId,
          `/checklist/${encodeURIComponent(momento)}/${encodeURIComponent(item)}`,
        ),
        params,
      ),
      escrita('PUT', corpo, chave),
    ),
  )
}

/** As passagens de fase com a versão lida: pré para intra (`iniciar`), intra para recuperação. */
export function passarDeFase(
  atendimentoId: string,
  passo: 'iniciar' | 'terminar',
  versao: number,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Cirurgia>>(
      comQuery(daCirurgia(atendimentoId, `/${passo}`), params),
      escrita('POST', { versao }, chave),
    ),
  )
}

/** Só no pré, com motivo (10 a 300). */
export function cancelarCirurgia(
  atendimentoId: string,
  corpo: { versao: number; motivo: string },
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Cirurgia>>(
      comQuery(daCirurgia(atendimentoId, '/cancelar'), params),
      escrita('POST', corpo, chave),
    ),
  )
}

/* ----------------------------------------------------- anestesia, fármacos e monitoração */

export function gravarAnestesia(
  atendimentoId: string,
  corpo: FichaAnestesica,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Cirurgia>>(
      comQuery(daCirurgia(atendimentoId, '/anestesia'), params),
      escrita('PUT', corpo, chave),
    ),
  )
}

/** A conta passo a passo e as confirmações que o registro vai pedir, sem gravar. */
export function previaDoFarmaco(
  atendimentoId: string,
  corpo: PedidoDeFarmaco,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PreviaDoFarmaco>>(
      comQuery(daCirurgia(atendimentoId, '/anestesia/farmacos/previa'), params),
      escrita('POST', corpo),
    ),
  )
}

export function registrarFarmaco(
  atendimentoId: string,
  corpo: NovoFarmaco,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<FarmacoRegistrado>>(
      comQuery(daCirurgia(atendimentoId, '/anestesia/farmacos'), params),
      escrita('POST', corpo, chave),
    ),
  )
}

export function anularFarmaco(
  atendimentoId: string,
  farmacoId: string,
  motivo: string,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<FarmacoRegistrado>>(
      comQuery(
        daCirurgia(atendimentoId, `/anestesia/farmacos/${encodeURIComponent(farmacoId)}/anular`),
        params,
      ),
      escrita('POST', { motivo }, chave),
    ),
  )
}

export function registrarPonto(
  atendimentoId: string,
  corpo: NovoPonto,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PontoRegistrado>>(
      comQuery(daCirurgia(atendimentoId, '/monitoracao'), params),
      escrita('POST', corpo, chave),
    ),
  )
}

export function anularPonto(
  atendimentoId: string,
  pontoId: string,
  motivo: string,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PontoRegistrado>>(
      comQuery(
        daCirurgia(atendimentoId, `/monitoracao/${encodeURIComponent(pontoId)}/anular`),
        params,
      ),
      escrita('POST', { motivo }, chave),
    ),
  )
}

export function registrarIntercorrencia(
  atendimentoId: string,
  corpo: NovaIntercorrencia,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Cirurgia>>(
      comQuery(daCirurgia(atendimentoId, '/intercorrencias'), params),
      escrita('POST', corpo, chave),
    ),
  )
}

/** Uma conversa com o responsável, com a `versaoDoRegistro` que a tela mostrou. */
export function registrarContato(
  atendimentoId: string,
  corpo: NovoContato,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Cirurgia>>(
      comQuery(daCirurgia(atendimentoId, '/contato'), params),
      escrita('POST', corpo, chave),
    ),
  )
}

/* -------------------------------------------------------------------- alta e liberação */

/** Recuperação para alta, com a versão lida. */
export function darAlta(atendimentoId: string, corpo: Alta, chave: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Cirurgia>>(
      comQuery(daCirurgia(atendimentoId, '/alta'), params),
      escrita('POST', corpo, chave),
    ),
  )
}

/** Libera ao responsável: "em recuperação" ou a alta. Só avança; repetir devolve como está. */
export function liberarCirurgia(
  atendimentoId: string,
  etapa: EtapaDaLiberacao,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Liberacao>>(
      comQuery(daCirurgia(atendimentoId, '/liberar'), params),
      escrita('POST', { etapa }),
    ),
  )
}

/* -------------------------------------------------------------- a ficha que a tela já tem */

/**
 * O ponto e o fármaco voltam sozinhos (com as versões): a tela troca o item na lista que já tem,
 * sem reler a ficha inteira. Item novo entra no fim (a API manda na ordem); o mesmo `id`, no lugar.
 */
export function comPonto(ficha: Cirurgia, r: PontoRegistrado): Cirurgia {
  const pontos = ficha.pontos.some((p) => p.id === r.ponto.id)
    ? ficha.pontos.map((p) => (p.id === r.ponto.id ? r.ponto : p))
    : [...ficha.pontos, r.ponto].sort((a, b) => Date.parse(a.em) - Date.parse(b.em))
  return { ...ficha, pontos, versao: r.versao, versaoDoRegistro: r.versaoDoRegistro }
}

export function comFarmaco(ficha: Cirurgia, r: FarmacoRegistrado): Cirurgia {
  const farmacos = ficha.farmacos.some((f) => f.id === r.farmaco.id)
    ? ficha.farmacos.map((f) => (f.id === r.farmaco.id ? r.farmaco : f))
    : [...ficha.farmacos, r.farmaco]
  return { ...ficha, farmacos, versao: r.versao, versaoDoRegistro: r.versaoDoRegistro }
}
