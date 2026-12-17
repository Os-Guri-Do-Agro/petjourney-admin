/**
 * O plano de acompanhamento crônico pela API (guia `plano-cronico.md`), módulo CLÍNICA, com
 * `?parceiroId=`.
 *
 * **Modelos** (PJ-VQD00P): "doença renal: retorno em 15 dias, exame em 30, pesagem todo mês" montado
 * uma vez. Os da clínica (`planos-modelo`, `catalogo.gerir`: o dono e o gestor) e os pessoais
 * (`meus-planos-modelo`, `prontuario.escrever`: o veterinário com CRMV), com as mesmas rotas: lista
 * (`?arquivados=true`), criar, editar com a versão (409 `PLANO_MODELO_ALTERADO`), duplicar, arquivar,
 * desarquivar e a ordem. O pessoal é só de quem o criou: a API nunca o mostra a outra pessoa.
 *
 * Os erros vêm com `codigo` (`PLANO_MODELO_ALTERADO`, `PLANO_MODELO_NOME_EM_USO`,
 * `PLANO_MODELOS_DEMAIS`, `PLANO_PASSOS_DEMAIS`, `PLANO_PASSO_INVALIDO` com `indice`...): a tela
 * decide por ele e mostra a `message`, que já vem no idioma.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  AgendarPassoDto,
  AtualizarModeloDePlanoDto,
  AtualizarPlanoDto,
  CancelarPlanoDto,
  ConcluirPassoDto,
  CriarModeloDePlanoDto,
  CriarPlanoDoAtendimentoDto,
  CriarPlanoDoPacienteDto,
  EventoDoPlanoDto,
  ListaDeModelosDePlanoDto,
  ModeloDePlanoDto,
  ModeloDePlanoUsavelDto,
  ModelosDePlanoUsaveisDto,
  MutacaoDaAgendaDto,
  PaginaAAgendarDto,
  PaginaDeEventosDto,
  PaginaDePlanosDto,
  PassoAAgendarDto,
  PassoDefinicaoDto,
  PassoDoModeloDto,
  PassoDoPlanoDto,
  PassoNaAgendaDto,
  PlanoDeAcompanhamentoDto,
  PlanoResumoDto,
  ResultadoDoPassoDto,
} from '../contrato/openapi'
import { comIdempotencia } from '../idempotencia'

type ParceiroQuery = { parceiroId?: string | null }

const CLINICA = '/parceiro/portal/clinica'

export type ModeloDePlano = ModeloDePlanoDto
export type ListaDeModelosDePlano = ListaDeModelosDePlanoDto
export type PassoDoModelo = PassoDoModeloDto
export type PassoDefinicao = PassoDefinicaoDto
export type NovoModeloDePlano = CriarModeloDePlanoDto
export type EdicaoDeModeloDePlano = AtualizarModeloDePlanoDto
export type KindDoPasso = PassoDefinicaoDto['kind']
export type AncoraDoPasso = NonNullable<PassoDefinicaoDto['ancora']>
export type EspecieDoModelo = ModeloDePlanoDto['especies'][number]

/** Da clínica (o dono e o gestor) ou pessoal (só de quem criou). */
export type EscopoDoModelo = ModeloDePlanoDto['escopo']

/** Os tipos de passo, na ordem em que a tela os oferece. */
export const KINDS_DO_PASSO: readonly KindDoPasso[] = [
  'RETORNO',
  'EXAME_DE_CONTROLE',
  'PESAGEM',
  'REAVALIACAO_DE_MEDICACAO',
]

/** Os tetos do guia e da API (`regras/limites.ts`). */
export const LIMITES_DO_PLANO = {
  nome: 80,
  rotulo: 80,
  descricao: 300,
  instrucao: 300,
  nota: 300,
  notaDoFimMin: 10,
  passosDoModelo: 12,
  passosDoPlano: 60,
  diasAposMax: 730,
  toleranciaMax: 30,
  toleranciaPadrao: 7,
  repeteACadaDiasMax: 365,
  repeticoesMin: 2,
  repeticoesMax: 12,
  examesMin: 1,
  examesMax: 8,
  pesoMinKg: 0.1,
  pesoMaxKg: 200,
} as const

/**
 * Quantos passos o modelo vira no plano: a repetição conta todas as vezes ("pesar todo mês por 6"
 * vira 6). É a conta do `passosNoPlano` da API, feita na tela enquanto a pessoa monta.
 */
export function passosNoPlano(passos: readonly Pick<PassoDefinicaoDto, 'repeticoes'>[]) {
  return passos.reduce((soma, passo) => soma + (passo.repeticoes ?? 1), 0)
}

function comQuery(caminho: string, query: Record<string, string | null | undefined>) {
  const busca = new URLSearchParams()
  for (const [chave, valor] of Object.entries(query)) {
    if (valor !== undefined && valor !== null && valor !== '') busca.set(chave, valor)
  }
  const texto = busca.toString()

  return texto ? `${caminho}?${texto}` : caminho
}

async function dados<T>(promise: Promise<ApiEnvelope<T>>) {
  return (await promise).data
}

function post(corpo?: unknown): RequestInit {
  return corpo === undefined ? { method: 'POST' } : { method: 'POST', body: JSON.stringify(corpo) }
}

/* -------------------------------------------------------------------------------- modelos */

/** A base de cada escopo: os da clínica e os seus têm as mesmas rotas. */
function baseDosModelos(escopo: EscopoDoModelo) {
  return `${CLINICA}/${escopo === 'CLINICA' ? 'planos-modelo' : 'meus-planos-modelo'}`
}

function doModelo(escopo: EscopoDoModelo, id: string, acao = '') {
  return `${baseDosModelos(escopo)}/${encodeURIComponent(id)}${acao ? `/${acao}` : ''}`
}

/** Os modelos em ordem, com os passos, e os limites (100 da clínica, 30 por profissional). */
export function listarModelosDePlano(
  escopo: EscopoDoModelo,
  filtro: { arquivados?: boolean } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ListaDeModelosDePlano>>(
      comQuery(baseDosModelos(escopo), {
        parceiroId: params?.parceiroId,
        arquivados: filtro.arquivados ? 'true' : null,
      }),
    ),
  )
}

/** Um modelo (para reler depois do 409 `PLANO_MODELO_ALTERADO`). */
export function obterModeloDePlano(escopo: EscopoDoModelo, id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDePlano>>(
      comQuery(doModelo(escopo, id), { parceiroId: params?.parceiroId }),
    ),
  )
}

/** Uma chave por clique em "Salvar" (`Idempotency-Key`): repetir o mesmo não cria dois. */
export function criarModeloDePlano(
  escopo: EscopoDoModelo,
  corpo: NovoModeloDePlano,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDePlano>>(
      comQuery(baseDosModelos(escopo), { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, post(corpo)),
    ),
  )
}

/** Com a `versao` que a tela tem; `passos` é a lista inteira. Divergiu: 409 `PLANO_MODELO_ALTERADO`. */
export function editarModeloDePlano(
  escopo: EscopoDoModelo,
  id: string,
  corpo: EdicaoDeModeloDePlano,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDePlano>>(
      comQuery(doModelo(escopo, id), { parceiroId: params?.parceiroId }),
      { method: 'PATCH', body: JSON.stringify(corpo) },
    ),
  )
}

/**
 * Copia um modelo para o escopo `destino`: `CLINICA` copia para a clínica (um da clínica ou um
 * pessoal seu); `PESSOAL` copia para os seus ("copiar para os meus"). Sem nome, a API dá o mesmo
 * nome (outro escopo) ou o nome com "(cópia)".
 */
export function duplicarModeloDePlano(
  destino: EscopoDoModelo,
  id: string,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDePlano>>(
      comQuery(doModelo(destino, id, 'duplicar'), { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, post({})),
    ),
  )
}

/** Sai da escolha; os planos criados com ele seguem. Já arquivado: 200 sem efeito. */
export function arquivarModeloDePlano(escopo: EscopoDoModelo, id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDePlano>>(
      comQuery(doModelo(escopo, id, 'arquivar'), { parceiroId: params?.parceiroId }),
      post(),
    ),
  )
}

/** Volta para o fim da lista. Já ativo: 200 sem efeito. */
export function desarquivarModeloDePlano(
  escopo: EscopoDoModelo,
  id: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDePlano>>(
      comQuery(doModelo(escopo, id, 'desarquivar'), { parceiroId: params?.parceiroId }),
      post(),
    ),
  )
}

/** A ordem nova de todos os modelos ativos do escopo (a lista inteira). */
export function ordenarModelosDePlano(
  escopo: EscopoDoModelo,
  ids: string[],
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ListaDeModelosDePlano>>(
      comQuery(`${baseDosModelos(escopo)}/ordem`, { parceiroId: params?.parceiroId }),
      { method: 'PUT', body: JSON.stringify({ ids }) },
    ),
  )
}

/* -------------------------------------------------------------------------------- o plano */

/**
 * **Plano** (PJ-7I6JYD): nasce em rascunho do atendimento (`atendimentos/:id/plano`) ou do paciente
 * (`pacientes/:id/planos`), a partir de um modelo; o veterinário ativa, pausa, retoma confirmando
 * todas as datas e cancela com motivo. Toda ação manda a `versao` (409 `PLANO_ALTERADO`). Os passos
 * se concluem (a pesagem com o peso, a reavaliação com a decisão), se dispensam com nota e se
 * reabrem até `reabrirAte`.
 */
export type PlanoDeAcompanhamento = PlanoDeAcompanhamentoDto
export type PassoDoPlano = PassoDoPlanoDto
export type PlanoResumo = PlanoResumoDto
export type PaginaDePlanos = PaginaDePlanosDto
export type EventoDoPlano = EventoDoPlanoDto
export type PaginaDeEventos = PaginaDeEventosDto
export type ModeloDePlanoUsavel = ModeloDePlanoUsavelDto
export type NovoPlanoDoAtendimento = CriarPlanoDoAtendimentoDto
export type NovoPlanoDoPaciente = CriarPlanoDoPacienteDto
export type EdicaoDoPlano = AtualizarPlanoDto
export type ConclusaoDoPasso = ConcluirPassoDto
export type ResultadoDoPasso = ResultadoDoPassoDto
export type CancelamentoDoPlano = CancelarPlanoDto
export type StatusDoPlano = PlanoDeAcompanhamentoDto['status']
export type SituacaoDoPasso = PassoDoPlanoDto['situacao']
export type DecisaoDaReavaliacao = NonNullable<ConcluirPassoDto['decisao']>
export type MotivoDoCancelamento = CancelarPlanoDto['motivo']

export const DECISOES_DA_REAVALIACAO: readonly DecisaoDaReavaliacao[] = [
  'CONTINUAR',
  'AJUSTAR',
  'ENCERRAR',
]

export const MOTIVOS_DO_CANCELAMENTO: readonly MotivoDoCancelamento[] = [
  'DECISAO_CLINICA',
  'TRANSFERIDO',
  'OUTRO',
]

/** O plano ainda muda (editar, pausar, retomar, cancelar, liberar). */
export function planoVivo(status: StatusDoPlano) {
  return status === 'RASCUNHO' || status === 'ATIVO' || status === 'PAUSADO'
}

/** O passo ainda espera alguma coisa (concluir, dispensar). */
export function passoAberto(passo: Pick<PassoDoPlano, 'status'>) {
  return passo.status === 'PENDENTE' || passo.status === 'AGENDADO'
}

/** Ainda dá para reabrir o passo fechado: até `reabrirAte` (7 dias de quando o plano o fechou). */
export function podeReabrir(
  passo: Pick<PassoDoPlano, 'status' | 'reabrirAte'>,
  agora = Date.now(),
) {
  if (passoAberto(passo) || !passo.reabrirAte) return false
  return new Date(passo.reabrirAte).getTime() > agora
}

function doPlano(id: string, acao = '') {
  return `${CLINICA}/planos/${encodeURIComponent(id)}${acao ? `/${acao}` : ''}`
}

function doPasso(id: string, acao: string) {
  return `${CLINICA}/planos/passos/${encodeURIComponent(id)}/${acao}`
}

/** Os modelos que dá para usar no paciente (espécie); com o atendimento, o `sugerido` pelo diagnóstico. */
export function modelosUsaveisDoPaciente(
  pacienteId: string,
  filtro: { atendimentoId?: string | null } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ModelosDePlanoUsaveisDto>>(
      comQuery(`${CLINICA}/pacientes/${encodeURIComponent(pacienteId)}/planos-modelo`, {
        parceiroId: params?.parceiroId,
        atendimentoId: filtro.atendimentoId,
      }),
    ),
  )
}

/** Cria em rascunho a partir do atendimento (o diagnóstico deste atendimento vai junto). */
export function criarPlanoDoAtendimento(
  atendimentoId: string,
  corpo: NovoPlanoDoAtendimento,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PlanoDeAcompanhamento>>(
      comQuery(`${CLINICA}/atendimentos/${encodeURIComponent(atendimentoId)}/plano`, {
        parceiroId: params?.parceiroId,
      }),
      comIdempotencia(chave, post(corpo)),
    ),
  )
}

/** Cria em rascunho sem atendimento (o crônico que veio de outro sistema). */
export function criarPlanoDoPaciente(
  pacienteId: string,
  corpo: NovoPlanoDoPaciente,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PlanoDeAcompanhamento>>(
      comQuery(`${CLINICA}/pacientes/${encodeURIComponent(pacienteId)}/planos`, {
        parceiroId: params?.parceiroId,
      }),
      comIdempotencia(chave, post(corpo)),
    ),
  )
}

/** Os planos do paciente em resumo: os vivos primeiro, do mais novo. */
export function listarPlanosDoPaciente(
  pacienteId: string,
  cursor?: string | null,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDePlanos>>(
      comQuery(`${CLINICA}/pacientes/${encodeURIComponent(pacienteId)}/planos`, {
        parceiroId: params?.parceiroId,
        cursor,
      }),
    ),
  )
}

export function obterPlano(id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PlanoDeAcompanhamento>>(
      comQuery(doPlano(id), { parceiroId: params?.parceiroId }),
    ),
  )
}

/** O histórico: quem, quando, a data antes e depois; `peloSistema` quando foi a agenda ou o atendimento. */
export function listarEventosDoPlano(id: string, cursor?: string | null, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDeEventos>>(
      comQuery(doPlano(id, 'eventos'), { parceiroId: params?.parceiroId, cursor }),
    ),
  )
}

/** Edita o rótulo, o início, as datas, ou dispensa e acrescenta passos. `rotulo: null` volta ao padrão. */
export function editarPlano(id: string, corpo: EdicaoDoPlano, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PlanoDeAcompanhamento>>(
      comQuery(doPlano(id), { parceiroId: params?.parceiroId }),
      { method: 'PATCH', body: JSON.stringify(corpo) },
    ),
  )
}

function acaoDoPlano(id: string, acao: string, corpo: object, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PlanoDeAcompanhamento>>(
      comQuery(doPlano(id, acao), { parceiroId: params?.parceiroId }),
      post(corpo),
    ),
  )
}

export function ativarPlano(id: string, versao: number, params?: ParceiroQuery) {
  return acaoDoPlano(id, 'ativar', { versao }, params)
}

export function pausarPlano(id: string, versao: number, params?: ParceiroQuery) {
  return acaoDoPlano(id, 'pausar', { versao }, params)
}

/** Todas as datas dos passos abertos com data, mesmo as que não mudam. */
export function retomarPlano(
  id: string,
  corpo: { versao: number; datas: { passoId: string; dataAlvo: string }[] },
  params?: ParceiroQuery,
) {
  return acaoDoPlano(id, 'retomar', corpo, params)
}

export function cancelarPlano(id: string, corpo: CancelamentoDoPlano, params?: ParceiroQuery) {
  return acaoDoPlano(id, 'cancelar', corpo, params)
}

/**
 * Libera ao responsável (PJ-BHCK89; `resumo.liberar`, com o selo): só com o plano ativo ou pausado
 * e o responsável ligado à clínica pelo app agora (409 `PLANO_SEM_VINCULO`). O app lê o
 * `rotuloNoApp`, os próximos passos e os três últimos feitos; nunca o diagnóstico nem o modelo.
 */
export function liberarPlano(id: string, versao: number, params?: ParceiroQuery) {
  return acaoDoPlano(id, 'liberar', { versao }, params)
}

/** Tira do app, em qualquer estado (409 `PLANO_NAO_LIBERADO` se não estava). */
export function retirarPlano(id: string, versao: number, params?: ParceiroQuery) {
  return acaoDoPlano(id, 'retirar', { versao }, params)
}

/**
 * A liberação que o app vê: feita para o vínculo de agora. Depois de o pet mudar de dono ou de o
 * paciente ser mesclado, a antiga não vale (`valeParaOVinculoAtual: false`): libere de novo.
 */
export function liberadoAgora(plano: Pick<PlanoDeAcompanhamento, 'liberado'>) {
  return Boolean(plano.liberado?.valeParaOVinculoAtual)
}

/** A pesagem com o peso (o implausível pede `confirmarPesoImplausivel`), a reavaliação com a decisão. */
export function concluirPasso(
  passoId: string,
  corpo: ConclusaoDoPasso,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ResultadoDoPasso>>(
      comQuery(doPasso(passoId, 'concluir'), { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, post(corpo)),
    ),
  )
}

export function dispensarPasso(
  passoId: string,
  nota: string,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PlanoDeAcompanhamento>>(
      comQuery(doPasso(passoId, 'dispensar'), { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, post({ nota })),
    ),
  )
}

/** Reabre o passo fechado; no passo aberto de um plano concluído é o "Reativar plano". */
export function reabrirPasso(passoId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PlanoDeAcompanhamento>>(
      comQuery(doPasso(passoId, 'reabrir'), { parceiroId: params?.parceiroId }),
      post(),
    ),
  )
}

/* ---------------------------------------------------- a agenda e o pedido de exame (PJ-JX6DQV) */

export type PassoAAgendar = PassoAAgendarDto
export type PaginaAAgendar = PaginaAAgendarDto
export type PassoNaAgenda = PassoNaAgendaDto
export type AgendamentoDoPasso = AgendarPassoDto

/**
 * A lista "a agendar" da recepção (`agenda.ler`): os retornos do plano sem horário, até 7 dias à
 * frente ou já vencidos, do mais antigo. Sem diagnóstico: a recepção não lê o plano.
 * `semCanalNoApp`: o responsável não recebe o lembrete no app, a recepção liga.
 */
export function listarPassosAAgendar(
  filtro: { cursor?: string | null; limit?: number } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaAAgendar>>(
      comQuery(`${CLINICA}/planos-a-agendar`, {
        parceiroId: params?.parceiroId,
        cursor: filtro.cursor,
        limit: String(filtro.limit ?? 50),
      }),
    ),
  )
}

/**
 * Marca o retorno do plano pela agenda (`agenda.escrever`): o horário nasce com `origem RETORNO` e a
 * resposta é a da agenda (conflitos, avisos e o `desfazerToken`). Sem `inicio`, a API escolhe o
 * primeiro horário livre a partir da data-alvo.
 */
export function agendarPasso(
  passoId: string,
  corpo: AgendamentoDoPasso,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<MutacaoDaAgendaDto>>(
      comQuery(doPasso(passoId, 'agendar'), { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, post(corpo)),
    ),
  )
}

/**
 * Liga ao passo um horário que já está na agenda (`agenda.escrever`). A resposta é só de agenda
 * (`PassoNaAgendaDto`): quem não lê prontuário não recebe o plano. Fora do período do passo: 422
 * `PLANO_AGENDAMENTO_INVALIDO` com `reason: FORA_DA_JANELA` e a `janela` (veja `janelaDoErro`).
 */
export function vincularAgendamento(
  passoId: string,
  agendamentoId: string,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PassoNaAgenda>>(
      comQuery(doPasso(passoId, 'vincular-agendamento'), { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, post({ agendamentoId })),
    ),
  )
}

/**
 * Liga um pedido de exame ao passo de exame de controle (`prontuario.escrever`): do mesmo paciente,
 * não cancelado, com todos os exames do passo, pedido a partir do início do plano. Se os exames já
 * têm resultado final, o passo conclui na hora. A resposta é o plano.
 */
export function vincularPedido(
  passoId: string,
  pedidoId: string,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PlanoDeAcompanhamento>>(
      comQuery(doPasso(passoId, 'vincular-pedido'), { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, post({ pedidoId })),
    ),
  )
}

/** `AAAA-MM-DD` mais `n` dias, pelo calendário (sem fuso). */
export function somarDiasAoDia(dia: string, n: number) {
  const [ano, mes, data] = dia.split('-').map(Number)
  return new Date(Date.UTC(ano!, mes! - 1, data! + n)).toISOString().slice(0, 10)
}

/**
 * O período em que um horário vale para o passo, como a API confere: de 7 dias antes da data-alvo
 * até o fim da tolerância. A tela marca os horários de dentro; a API é quem decide.
 */
export function janelaDoPasso(passo: { dataAlvo: string; toleranciaDias: number }) {
  return {
    de: somarDiasAoDia(passo.dataAlvo, -7),
    ate: somarDiasAoDia(passo.dataAlvo, passo.toleranciaDias),
  }
}

/** A `janela` do 422 `FORA_DA_JANELA` (`{ de, ate }`, dias da clínica), quando veio. */
export function janelaDoErro(detalhes: Readonly<Record<string, unknown>> | undefined) {
  const janela = detalhes?.janela
  if (!janela || typeof janela !== 'object') return null
  const { de, ate } = janela as Record<string, unknown>

  return typeof de === 'string' && typeof ate === 'string'
    ? { de: de.slice(0, 10), ate: ate.slice(0, 10) }
    : null
}
