/**
 * O plano de acompanhamento crônico (guia `plano-cronico.md`): os modelos da clínica e os pessoais
 * (PJ-VQD00P), com as regras e os erros da API.
 *
 * A clínica de exemplo já vem com dois modelos (doença renal crônica e diabetes); os pessoais
 * começam vazios, para a tela mostrar o guia do vazio. Os planos dos pacientes (PJ-7I6JYD) também
 * começam vazios: nascem do modelo, no atendimento ou na ficha.
 */
import type {
  AgendarPassoDto,
  AtualizarModeloDePlanoDto,
  AtualizarPlanoDto,
  CancelarPlanoDto,
  ConcluirPassoDto,
  CriarModeloDePlanoDto,
  CriarPlanoDoAtendimentoDto,
  CriarPlanoDoPacienteDto,
  DispensarPassoDto,
  EventoDoPlanoDto,
  ModeloDePlanoDto,
  ModeloDePlanoUsavelDto,
  PassoAAgendarDto,
  PassoDefinicaoDto,
  PassoDoModeloDto,
  PassoDoPlanoDto,
  PassoNaAgendaDto,
  PlanoDeAcompanhamentoDto,
  PlanoResumoDto,
  ResultadoDoPassoDto,
  RetomarPlanoDto,
  VersaoDoPlanoDto,
  VincularAgendamentoDto,
  VincularPedidoDto,
} from '@/service/contrato/openapi'
import {
  LIMITES_DO_PLANO,
  passoAberto,
  passosNoPlano,
  planoVivo,
} from '@/service/parceiro/planos-service'

import { AGENDAMENTOS } from '../base/agenda'
import { paciente } from '../base/cadastro'
import { TIPOS } from '../base/clinica'
import {
  criarNaAgenda,
  ErroDaDemo,
  guardarDesfazer,
  mutacaoDe,
  primeiroLivre,
} from '../dados/agenda-grade'
import { vinculoDe } from '../dados/cadastro'
import { pedido as pedidoDeExame, temResultadoFinal } from '../dados/exames'
import { registroDoAtendimento } from '../dados/prontuario'
import { exame } from '../dados/prontuario-catalogos'
import { agoraIso, diasEntre, hoje, isoDe, somarDias } from '../relogio'
import { corpoDe, erro, normalizar, ok, paginar, rota, type Pedido } from '../roteador'

const CLINICA = '/parceiro/portal/clinica'

type Escopo = ModeloDePlanoDto['escopo']

const MAXIMO_DE_ATIVOS: Record<Escopo, number> = { CLINICA: 100, PESSOAL: 30 }

const MENSAGEM = {
  PLANO_MODELO_ALTERADO:
    'Este modelo de plano foi alterado ou arquivado. Atualize a lista e escolha de novo.',
  PLANO_MODELO_NOME_EM_USO: 'Já existe um modelo de plano ativo com esse nome. Escolha outro nome.',
  PLANO_MODELOS_DEMAIS:
    'O limite de modelos de plano foi atingido. Arquive um modelo que não usa mais e tente de novo.',
  PLANO_PASSOS_DEMAIS:
    'O plano passou do limite de passos. Diminua as repetições ou divida em dois planos.',
  PLANO_PASSO_INVALIDO: 'Um passo do plano não pode ser gravado assim. Confira o passo indicado.',
  PLANO_MODELO_INVALIDO: 'O modelo de plano não pode ser gravado assim. Confira o campo indicado.',
} as const

/* ------------------------------------------------------------------------------- os dados */

const MODELOS: ModeloDePlanoDto[] = []

let semeado = false
let sequencia = 0

function idDoExame(nome: string) {
  return exame(nome)?.id ?? null
}

function passosDe(definicoes: PassoDefinicaoDto[]): PassoDoModeloDto[] {
  return definicoes.map((d, i) => ({
    ordem: i + 1,
    kind: d.kind,
    ancora: d.ancora ?? 'INICIO_DO_PLANO',
    diasApos: d.diasApos,
    toleranciaDias: d.toleranciaDias ?? LIMITES_DO_PLANO.toleranciaPadrao,
    repeteACadaDias: d.repeteACadaDias ?? null,
    repeticoes: d.repeticoes ?? null,
    exameIds: d.kind === 'EXAME_DE_CONTROLE' ? (d.exameIds ?? []) : [],
    instrucao: d.instrucao?.trim() || null,
  }))
}

function novoModelo(
  escopo: Escopo,
  corpo: Pick<CriarModeloDePlanoDto, 'nome' | 'passos'> & Partial<CriarModeloDePlanoDto>,
): ModeloDePlanoDto {
  sequencia += 1
  const passos = passosDe(corpo.passos)

  return {
    id: `demo-plano-modelo-${sequencia}`,
    escopo,
    nome: corpo.nome.trim(),
    especies: corpo.especies ?? [],
    diagnosticoCodigo: corpo.diagnosticoCodigo ?? null,
    descricao: corpo.descricao?.trim() || null,
    versao: 1,
    ordem: ativos(escopo).length + 1,
    arquivadoEm: null,
    atualizadoEm: agoraIso(),
    passos,
    passosNoPlano: passosNoPlano(passos),
  }
}

function semear() {
  if (semeado) return
  semeado = true
  const bioquimico = idDoExame('Bioquímico')
  const sdma = idDoExame('SDMA')
  const urinalise = idDoExame('Urinálise')
  const glicemia = idDoExame('Glicemia')

  MODELOS.push(
    novoModelo('CLINICA', {
      nome: 'Doença renal crônica',
      especies: ['CACHORRO', 'GATO'],
      diagnosticoCodigo: 'UR-02',
      descricao: 'Estágios 2 e 3: função renal, peso e a dose da medicação.',
      passos: [
        { kind: 'RETORNO', diasApos: 15 },
        {
          kind: 'EXAME_DE_CONTROLE',
          diasApos: 30,
          exameIds: [bioquimico, sdma, urinalise].filter((id): id is string => !!id),
          instrucao: 'Venha em jejum de 8 horas.',
        },
        { kind: 'PESAGEM', diasApos: 30, repeteACadaDias: 30, repeticoes: 6 },
        { kind: 'REAVALIACAO_DE_MEDICACAO', diasApos: 90, toleranciaDias: 14 },
      ],
    }),
    novoModelo('CLINICA', {
      nome: 'Diabetes',
      especies: [],
      diagnosticoCodigo: null,
      descricao: null,
      passos: [
        { kind: 'RETORNO', diasApos: 7, toleranciaDias: 3 },
        {
          kind: 'EXAME_DE_CONTROLE',
          diasApos: 14,
          exameIds: glicemia ? [glicemia] : [],
          instrucao: 'Traga o caderno com as medições de glicose de casa.',
        },
        { kind: 'REAVALIACAO_DE_MEDICACAO', ancora: 'PASSO_ANTERIOR', diasApos: 1 },
      ],
    }),
  )
}

function doEscopo(escopo: Escopo) {
  return MODELOS.filter((m) => m.escopo === escopo)
}

function ativos(escopo: Escopo) {
  return doEscopo(escopo)
    .filter((m) => !m.arquivadoEm)
    .sort((a, b) => a.ordem - b.ordem)
}

function limites(escopo: Escopo) {
  return { ativos: ativos(escopo).length, maximoDeAtivos: MAXIMO_DE_ATIVOS[escopo] }
}

function lista(escopo: Escopo, arquivados: boolean) {
  const itens = arquivados
    ? doEscopo(escopo)
        .filter((m) => m.arquivadoEm)
        .sort((a, b) => (b.arquivadoEm ?? '').localeCompare(a.arquivadoEm ?? ''))
    : ativos(escopo)

  return { itens, limites: limites(escopo) }
}

function achar(escopo: Escopo, id: string | undefined) {
  return doEscopo(escopo).find((m) => m.id === id) ?? null
}

function naoAchado() {
  return erro(403, 'OWNERSHIP_FORBIDDEN', 'Você não tem acesso a este modelo de plano.')
}

function nomeEmUso(escopo: Escopo, nome: string, menosId?: string) {
  const alvo = normalizar(nome.trim())
  return ativos(escopo).some((m) => m.id !== menosId && normalizar(m.nome) === alvo)
}

/** As regras dos passos da API: devolve o erro, ou `null` quando fecha. */
function erroDosPassos(passos: PassoDefinicaoDto[] | undefined) {
  if (!passos?.length) {
    return erro(400, 'PLANO_MODELO_INVALIDO', MENSAGEM.PLANO_MODELO_INVALIDO, { campo: 'passos' })
  }
  if (passos.length > LIMITES_DO_PLANO.passosDoModelo) {
    return erro(400, 'PLANO_PASSOS_DEMAIS', MENSAGEM.PLANO_PASSOS_DEMAIS, {
      limite: LIMITES_DO_PLANO.passosDoModelo,
      total: passos.length,
    })
  }
  const invalido = passos.findIndex((p, indice) => {
    const exames = p.exameIds ?? []
    const repete = p.repeteACadaDias != null || p.repeticoes != null
    return (
      (indice === 0 && p.ancora === 'PASSO_ANTERIOR') ||
      p.diasApos < 0 ||
      p.diasApos > LIMITES_DO_PLANO.diasAposMax ||
      (p.kind === 'EXAME_DE_CONTROLE' &&
        (exames.length < LIMITES_DO_PLANO.examesMin ||
          exames.length > LIMITES_DO_PLANO.examesMax)) ||
      (p.kind !== 'EXAME_DE_CONTROLE' && exames.length > 0) ||
      (repete && (p.repeteACadaDias == null || p.repeticoes == null))
    )
  })
  if (invalido >= 0) {
    return erro(400, 'PLANO_PASSO_INVALIDO', MENSAGEM.PLANO_PASSO_INVALIDO, { indice: invalido })
  }
  const total = passosNoPlano(passos)
  if (total > LIMITES_DO_PLANO.passosDoPlano) {
    return erro(400, 'PLANO_PASSOS_DEMAIS', MENSAGEM.PLANO_PASSOS_DEMAIS, {
      limite: LIMITES_DO_PLANO.passosDoPlano,
      total,
    })
  }
  return null
}

function cheio(escopo: Escopo) {
  return erro(409, 'PLANO_MODELOS_DEMAIS', MENSAGEM.PLANO_MODELOS_DEMAIS, {
    reason: escopo === 'CLINICA' ? 'MODELOS_DA_CLINICA' : 'MODELOS_PESSOAIS',
    limite: MAXIMO_DE_ATIVOS[escopo],
  })
}

/** "Doença renal crônica (cópia)", "(cópia 2)"... até o nome ficar livre. */
function nomeDaCopia(escopo: Escopo, nome: string) {
  let candidato = `${nome} (cópia)`
  for (let n = 2; nomeEmUso(escopo, candidato); n++) candidato = `${nome} (cópia ${n})`
  return candidato
}

/* ------------------------------------------------------------------------------ as rotas */

function registrarDoEscopo(escopo: Escopo, base: string) {
  rota('GET', base, ({ query }) => {
    semear()
    return ok(lista(escopo, query.get('arquivados') === 'true'))
  })

  rota('GET', `${base}/:id`, ({ params }) => {
    semear()
    const modelo = achar(escopo, params.id)
    return modelo ? ok(modelo) : naoAchado()
  })

  rota('POST', base, (pedido) => {
    semear()
    const corpo = corpoDe<CriarModeloDePlanoDto>(pedido)
    const nome = corpo.nome?.trim() ?? ''
    if (!nome || nome.length > LIMITES_DO_PLANO.nome) {
      return erro(400, 'PLANO_MODELO_INVALIDO', MENSAGEM.PLANO_MODELO_INVALIDO, { campo: 'nome' })
    }
    if (ativos(escopo).length >= MAXIMO_DE_ATIVOS[escopo]) return cheio(escopo)
    if (nomeEmUso(escopo, nome)) {
      return erro(409, 'PLANO_MODELO_NOME_EM_USO', MENSAGEM.PLANO_MODELO_NOME_EM_USO)
    }
    const problema = erroDosPassos(corpo.passos)
    if (problema) return problema

    const modelo = novoModelo(escopo, { ...corpo, nome, passos: corpo.passos ?? [] })
    MODELOS.push(modelo)
    return ok(modelo, 201)
  })

  rota('PATCH', `${base}/:id`, (pedido) => {
    semear()
    const modelo = achar(escopo, pedido.params.id)
    if (!modelo) return naoAchado()
    const corpo = corpoDe<AtualizarModeloDePlanoDto>(pedido)
    if (corpo.versao !== modelo.versao || modelo.arquivadoEm) {
      return erro(409, 'PLANO_MODELO_ALTERADO', MENSAGEM.PLANO_MODELO_ALTERADO, {
        versaoAtual: modelo.versao,
      })
    }
    if (corpo.nome !== undefined) {
      const nome = corpo.nome.trim()
      if (!nome || nome.length > LIMITES_DO_PLANO.nome) {
        return erro(400, 'PLANO_MODELO_INVALIDO', MENSAGEM.PLANO_MODELO_INVALIDO, {
          campo: 'nome',
        })
      }
      if (nomeEmUso(escopo, nome, modelo.id)) {
        return erro(409, 'PLANO_MODELO_NOME_EM_USO', MENSAGEM.PLANO_MODELO_NOME_EM_USO)
      }
      modelo.nome = nome
    }
    if (corpo.passos !== undefined) {
      const problema = erroDosPassos(corpo.passos)
      if (problema) return problema
      modelo.passos = passosDe(corpo.passos)
      modelo.passosNoPlano = passosNoPlano(modelo.passos)
    }
    if (corpo.especies !== undefined) modelo.especies = corpo.especies
    if (corpo.diagnosticoCodigo !== undefined) modelo.diagnosticoCodigo = corpo.diagnosticoCodigo
    if (corpo.descricao !== undefined) modelo.descricao = corpo.descricao?.trim() || null
    modelo.versao += 1
    modelo.atualizadoEm = agoraIso()
    return ok(modelo)
  })

  /** Copia para este escopo um modelo de qualquer um dos dois (a origem vem pelo id). */
  rota('POST', `${base}/:id/duplicar`, (pedido: Pedido) => {
    semear()
    const origem = MODELOS.find((m) => m.id === pedido.params.id)
    if (!origem) return naoAchado()
    if (ativos(escopo).length >= MAXIMO_DE_ATIVOS[escopo]) return cheio(escopo)
    const pedidoDeNome = corpoDe<{ nome?: string }>(pedido).nome?.trim()
    const nome =
      pedidoDeNome ||
      (origem.escopo === escopo || nomeEmUso(escopo, origem.nome)
        ? nomeDaCopia(escopo, origem.nome)
        : origem.nome)
    const copia = novoModelo(escopo, {
      nome,
      especies: [...origem.especies],
      diagnosticoCodigo: origem.diagnosticoCodigo,
      descricao: origem.descricao,
      passos: origem.passos.map(({ ordem: _ordem, ...passo }) => ({ ...passo })),
    })
    MODELOS.push(copia)
    return ok(copia, 201)
  })

  rota('POST', `${base}/:id/arquivar`, ({ params }) => {
    semear()
    const modelo = achar(escopo, params.id)
    if (!modelo) return naoAchado()
    if (!modelo.arquivadoEm) {
      modelo.arquivadoEm = agoraIso()
      modelo.versao += 1
      ativos(escopo).forEach((m, i) => (m.ordem = i + 1))
    }
    return ok(modelo)
  })

  rota('POST', `${base}/:id/desarquivar`, ({ params }) => {
    semear()
    const modelo = achar(escopo, params.id)
    if (!modelo) return naoAchado()
    if (modelo.arquivadoEm) {
      if (ativos(escopo).length >= MAXIMO_DE_ATIVOS[escopo]) return cheio(escopo)
      if (nomeEmUso(escopo, modelo.nome)) {
        return erro(409, 'PLANO_MODELO_NOME_EM_USO', MENSAGEM.PLANO_MODELO_NOME_EM_USO)
      }
      modelo.ordem = ativos(escopo).length + 1
      modelo.arquivadoEm = null
      modelo.versao += 1
    }
    return ok(modelo)
  })

  rota('PUT', `${base}/ordem`, (pedido) => {
    semear()
    const ids = corpoDe<{ ids: string[] }>(pedido).ids ?? []
    const atuais = ativos(escopo)
    const mesmos = ids.length === atuais.length && atuais.every((m) => ids.includes(m.id))
    if (!mesmos) {
      return erro(409, 'PLANO_MODELO_ALTERADO', MENSAGEM.PLANO_MODELO_ALTERADO)
    }
    ids.forEach((id, i) => {
      const modelo = achar(escopo, id)
      if (modelo) modelo.ordem = i + 1
    })
    return ok(lista(escopo, false))
  })
}

/* ---------------------------------------------------------------------- o plano do paciente */

/*
 * O plano (PJ-7I6JYD): nasce em rascunho de um modelo, do atendimento ou do paciente, e o
 * veterinário ativa, pausa, retoma, cancela e fecha os passos. A situação do passo sai da data,
 * como a API faz: antes do dia é `PROXIMO`, do dia ao fim da tolerância `NO_PRAZO`, depois
 * `ATRASADO`. O passo ancorado no anterior nasce sem data e ganha a data quando o anterior fecha.
 */

const RESPONSAVEL = { id: 'demo-prof-marina', nome: 'Dra. Marina Albuquerque' }

const MENSAGEM_DO_PLANO = {
  PLANO_ALTERADO: 'Este plano foi alterado por outra pessoa. Abra de novo para ver a versão atual.',
  PLANO_JA_VIVO_DO_MODELO:
    'Este paciente já tem um plano deste modelo em andamento. Abra o plano que já existe.',
  PLANOS_DEMAIS_DO_PACIENTE:
    'Este paciente já tem 5 planos em andamento. Conclua ou cancele um antes de criar outro.',
  PLANO_ENCERRADO: 'Este plano já foi concluído ou cancelado e não pode mais ser alterado.',
  PLANO_EM_RASCUNHO:
    'Este plano ainda é um rascunho. Ative o plano antes de agendar, concluir ou liberar passos.',
  PLANO_PASSO_JA_CONCLUIDO:
    'Este passo já foi concluído ou dispensado. Atualize o plano para ver como está.',
  PLANO_PESO_IMPLAUSIVEL:
    'O peso está acima do esperado para a espécie. Confira o número e confirme se estiver certo.',
  PLANO_REABERTURA_VENCIDA:
    'Este passo foi concluído há mais de 7 dias e não pode mais ser reaberto. Acrescente um passo novo.',
  PLANO_SEM_VINCULO:
    'O responsável por este paciente ainda não está ligado à clínica pelo app. Convide o responsável e libere o plano depois.',
  PLANO_NAO_LIBERADO: 'Este plano não está liberado para o responsável.',
} as const

/** O peso acima do qual a API pergunta "confirma?" (a demonstração usa só estes). */
const PESO_PLAUSIVEL: Partial<Record<string, number>> = {
  GATO: 15,
  CACHORRO: 100,
  COELHO: 10,
  ROEDOR: 3,
  AVE: 5,
}

const REABRIR_EM_DIAS = 7

type Plano = PlanoDeAcompanhamentoDto
type Passo = PassoDoPlanoDto

const PLANOS: Plano[] = []
const EVENTOS = new Map<string, EventoDoPlanoDto[]>()
let sequenciaDoPlano = 0

function situacaoDe(passo: Passo, dia: string): Passo['situacao'] {
  if (passo.status === 'CONCLUIDO') return 'FEITO'
  if (passo.status === 'DISPENSADO') return 'DISPENSADO'
  if (passo.status === 'AGENDADO') return 'AGENDADO'
  if (!passo.dataAlvo || dia < passo.dataAlvo) return 'PROXIMO'
  return passo.fimDoPrazo && dia > passo.fimDoPrazo ? 'ATRASADO' : 'NO_PRAZO'
}

/**
 * O plano como a API devolve: a situação de cada passo calculada com o dia de hoje. A liberação
 * (PJ-BHCK89) vale enquanto o responsável que a recebeu continua ligado pelo app; sem ela, ou sem o
 * app, o responsável não recebe lembrete (`semCanalNoApp`).
 */
function vista(plano: Plano): Plano {
  const dia = hoje()
  const comApp = Boolean(vinculoDe(plano.pacienteId))
  const liberado = plano.liberado ? { ...plano.liberado, valeParaOVinculoAtual: comApp } : null
  return {
    ...plano,
    hoje: dia,
    liberado,
    semCanalNoApp: !liberado?.valeParaOVinculoAtual,
    passos: plano.passos.map((p) => ({ ...p, situacao: situacaoDe(p, dia) })),
  }
}

/** Os passos vencidos dos planos ativos, para a pilha das Atividades e o contador do painel. */
export function passosDePlanoVencidos() {
  const dia = hoje()
  return PLANOS.filter((p) => p.status === 'ATIVO').flatMap((plano) =>
    plano.passos
      .filter((passo) => situacaoDe(passo, dia) === 'ATRASADO')
      .map((passo) => ({
        id: passo.id,
        planoId: plano.id,
        pacienteId: plano.pacienteId,
        pacienteNome: paciente(plano.pacienteId)?.nome,
        kindDoPasso: passo.kind,
        data: passo.dataAlvo ?? undefined,
        diasDeAtraso: passo.fimDoPrazo ? diasEntre(passo.fimDoPrazo, dia) : 0,
        profissionalNome: plano.responsavelProfissionalNome ?? undefined,
      })),
  )
}

function comData(passo: Passo, dataAlvo: string | null) {
  passo.dataAlvo = dataAlvo
  passo.fimDoPrazo = dataAlvo ? somarDias(dataAlvo, passo.toleranciaDias) : null
}

/** Os passos do modelo viram os do plano: a repetição vira um passo por vez. */
function passosDoModelo(modelo: ModeloDePlanoDto, inicio: string, planoId: string): Passo[] {
  const passos: Passo[] = []
  for (const definicao of modelo.passos) {
    const vezes = definicao.repeticoes ?? 1
    const base = definicao.ancora === 'PASSO_ANTERIOR' ? null : inicio
    for (let vez = 0; vez < vezes; vez++) {
      const passo: Passo = {
        id: `${planoId}-passo-${passos.length + 1}`,
        ordem: passos.length + 1,
        kind: definicao.kind,
        ancora: definicao.ancora,
        diasApos: definicao.diasApos + vez * (definicao.repeteACadaDias ?? 0),
        dataAlvo: null,
        toleranciaDias: definicao.toleranciaDias,
        fimDoPrazo: null,
        exameIds: [...definicao.exameIds],
        instrucao: definicao.instrucao,
        status: 'PENDENTE',
        situacao: 'PROXIMO',
        agendamento: null,
        pedidoDeExameId: null,
        concluidoEm: null,
        concluidoPorAtendimentoId: null,
        reabrirAte: null,
        pesoKg: null,
        decisao: null,
        nota: null,
        lembreteEnviadoEm: null,
        atrasoAvisadoEm: null,
      }
      comData(passo, base ? somarDias(base, passo.diasApos) : null)
      passos.push(passo)
    }
  }
  return passos
}

/** O passo ancorado no anterior ganha a data quando o anterior fecha (e perde quando reabre). */
function datarOSeguinte(plano: Plano, passo: Passo) {
  const seguinte = plano.passos.find((p) => p.ordem === passo.ordem + 1)
  if (!seguinte || seguinte.ancora !== 'PASSO_ANTERIOR' || seguinte.status !== 'PENDENTE') return
  const fechado = passo.status === 'CONCLUIDO' || passo.status === 'DISPENSADO'
  comData(seguinte, fechado ? somarDias(hoje(), seguinte.diasApos) : null)
}

function registrar(plano: Plano, tipo: string, extra: Partial<EventoDoPlanoDto> = {}): void {
  const lista = EVENTOS.get(plano.id) ?? []
  lista.unshift({
    id: `${plano.id}-evento-${lista.length + 1}`,
    passoId: null,
    tipo,
    statusAntes: null,
    statusDepois: null,
    dataAlvoAntes: null,
    dataAlvoDepois: null,
    porNome: RESPONSAVEL.nome,
    peloSistema: false,
    em: agoraIso(),
    ...extra,
  })
  EVENTOS.set(plano.id, lista)
}

function mudou(plano: Plano) {
  plano.versao += 1
}

function vivosDoPaciente(pacienteId: string) {
  return PLANOS.filter((p) => p.pacienteId === pacienteId && planoVivo(p.status))
}

function resumoDe(plano: Plano): PlanoResumoDto {
  const v = vista(plano)
  const abertos = v.passos.filter(passoAberto)
  const proximo = abertos[0] ?? null
  return {
    id: v.id,
    rotulo: v.rotulo,
    rotuloNoApp: v.rotuloNoApp,
    status: v.status,
    iniciadoEm: v.iniciadoEm,
    passosAbertos: abertos.length,
    passosTotal: v.passos.length,
    proximoPasso: proximo
      ? { kind: proximo.kind, dataAlvo: proximo.dataAlvo, situacao: proximo.situacao }
      : null,
    liberado: Boolean(v.liberado),
    semCanalNoApp: v.semCanalNoApp,
    versao: v.versao,
    criadoEm: v.criadoEm,
  }
}

function usaveis(pacienteId: string, atendimentoId: string | null) {
  semear()
  const especie = paciente(pacienteId)?.especie
  const codigos = new Set(
    (atendimentoId ? registroDoAtendimento(atendimentoId)?.diagnostico.itens : [])
      ?.filter((d) => d.kind !== 'DIFERENCIAL')
      .map((d) => d.codigo),
  )
  const itens: ModeloDePlanoUsavelDto[] = [...ativos('CLINICA'), ...ativos('PESSOAL')]
    .filter((m) => !m.especies.length || (especie && m.especies.includes(especie)))
    .map((m) => ({ ...m, sugerido: !!m.diagnosticoCodigo && codigos.has(m.diagnosticoCodigo) }))
  return { itens }
}

type NovoPlano = {
  modeloId?: string
  versaoDoModelo?: number
  rotulo?: string
  iniciadoEm?: string
  diagnosticoTexto?: string | null
  diagnosticoCodigo?: string | null
}

function criarPlano(pacienteId: string, corpo: NovoPlano, atendimentoId: string | null) {
  semear()
  const modelo = MODELOS.find((m) => m.id === corpo.modeloId)
  if (!modelo || modelo.arquivadoEm || corpo.versaoDoModelo !== modelo.versao) {
    return erro(409, 'PLANO_MODELO_ALTERADO', MENSAGEM.PLANO_MODELO_ALTERADO, {
      versaoAtual: modelo?.versao ?? null,
    })
  }
  const vivos = vivosDoPaciente(pacienteId)
  const doModelo = vivos.find((p) => p.modeloId === modelo.id)
  if (doModelo) {
    return erro(409, 'PLANO_JA_VIVO_DO_MODELO', MENSAGEM_DO_PLANO.PLANO_JA_VIVO_DO_MODELO, {
      planoId: doModelo.id,
    })
  }
  if (vivos.length >= 5) {
    return erro(409, 'PLANOS_DEMAIS_DO_PACIENTE', MENSAGEM_DO_PLANO.PLANOS_DEMAIS_DO_PACIENTE, {
      limite: 5,
    })
  }
  sequenciaDoPlano += 1
  const id = `demo-plano-${sequenciaDoPlano}`
  const inicio = corpo.iniciadoEm ?? hoje()
  const rotulo = corpo.rotulo?.trim() || null
  const plano: Plano = {
    id,
    pacienteId,
    atendimentoOrigemId: atendimentoId,
    origemAnulada: false,
    modeloId: modelo.id,
    versaoDoModelo: modelo.versao,
    rotulo,
    rotuloNoApp: rotulo ?? 'Plano de acompanhamento',
    diagnosticoTexto: corpo.diagnosticoTexto ?? null,
    diagnosticoCodigo: corpo.diagnosticoCodigo ?? null,
    status: 'RASCUNHO',
    iniciadoEm: inicio,
    ativadoEm: null,
    encerradoEm: null,
    motivoDoFim: null,
    notaDoFim: null,
    reativarPeloPassoId: null,
    responsavelProfissionalId: RESPONSAVEL.id,
    responsavelProfissionalNome: RESPONSAVEL.nome,
    liberado: null,
    semCanalNoApp: true,
    versao: 1,
    hoje: hoje(),
    passos: passosDoModelo(modelo, inicio, id),
    criadoEm: agoraIso(),
  }
  PLANOS.push(plano)
  registrar(plano, 'CRIOU', { statusDepois: 'RASCUNHO' })
  return ok(vista(plano), 201)
}

function acharPlano(id: string | undefined) {
  return PLANOS.find((p) => p.id === id) ?? null
}

function acharPasso(id: string | undefined) {
  for (const plano of PLANOS) {
    const passo = plano.passos.find((p) => p.id === id)
    if (passo) return { plano, passo }
  }
  return null
}

function semAcesso() {
  return erro(403, 'OWNERSHIP_FORBIDDEN', 'Você não tem acesso a este plano.')
}

/** A versão e o estado que toda ação do plano confere antes de mudar. */
function conferir(plano: Plano, versao: unknown) {
  if (!planoVivo(plano.status)) {
    return erro(409, 'PLANO_ENCERRADO', MENSAGEM_DO_PLANO.PLANO_ENCERRADO, {
      status: plano.status,
    })
  }
  if (versao !== plano.versao) {
    return erro(409, 'PLANO_ALTERADO', MENSAGEM_DO_PLANO.PLANO_ALTERADO, {
      versaoAtual: plano.versao,
    })
  }
  return null
}

/** O plano conclui quando nenhum passo fica aberto. */
function talvezConcluir(plano: Plano) {
  if (plano.status !== 'ATIVO' || plano.passos.some(passoAberto)) return
  plano.status = 'CONCLUIDO'
  plano.encerradoEm = agoraIso()
  plano.motivoDoFim = 'CONCLUIDO'
  registrar(plano, 'CONCLUIU_PLANO', {
    statusAntes: 'ATIVO',
    statusDepois: 'CONCLUIDO',
    porNome: null,
    peloSistema: true,
  })
}

function fecharPasso(plano: Plano, passo: Passo, status: 'CONCLUIDO' | 'DISPENSADO') {
  const antes = passo.status
  passo.status = status
  passo.concluidoEm = agoraIso()
  passo.reabrirAte = isoDe(new Date(Date.now() + REABRIR_EM_DIAS * 24 * 60 * 60 * 1000))
  datarOSeguinte(plano, passo)
  registrar(plano, status === 'CONCLUIDO' ? 'CONCLUIU' : 'DISPENSOU', {
    passoId: passo.id,
    statusAntes: antes,
    statusDepois: status,
  })
  mudou(plano)
  talvezConcluir(plano)
}

function registrarPlanosDoPaciente() {
  rota('GET', `${CLINICA}/pacientes/:id/planos-modelo`, ({ params, query }) =>
    ok(usaveis(params.id ?? '', query.get('atendimentoId'))),
  )

  rota('POST', `${CLINICA}/atendimentos/:id/plano`, (pedido) => {
    const registro = registroDoAtendimento(pedido.params.id ?? '')
    if (!registro) return semAcesso()
    const corpo = corpoDe<CriarPlanoDoAtendimentoDto>(pedido)
    const diagnostico = registro.diagnostico.itens.find((d) => d.id === corpo.diagnosticoId)
    return criarPlano(
      registro.pacienteId,
      {
        ...corpo,
        diagnosticoTexto: diagnostico?.descricao ?? null,
        diagnosticoCodigo: diagnostico?.codigo ?? null,
      },
      registro.id,
    )
  })

  rota('POST', `${CLINICA}/pacientes/:id/planos`, (pedido) =>
    criarPlano(pedido.params.id ?? '', corpoDe<CriarPlanoDoPacienteDto>(pedido), null),
  )

  rota('GET', `${CLINICA}/pacientes/:id/planos`, ({ params, query }) => {
    const ordem = (p: Plano) => (planoVivo(p.status) ? 0 : 1)
    const lista = PLANOS.filter((p) => p.pacienteId === params.id)
      .sort((a, b) => ordem(a) - ordem(b) || b.criadoEm.localeCompare(a.criadoEm))
      .map(resumoDe)
    return ok(paginar(lista, query))
  })

  rota('GET', `${CLINICA}/planos/:id`, ({ params }) => {
    const plano = acharPlano(params.id)
    return plano ? ok(vista(plano)) : semAcesso()
  })

  rota('GET', `${CLINICA}/planos/:id/eventos`, ({ params, query }) => {
    const plano = acharPlano(params.id)
    return plano ? ok(paginar(EVENTOS.get(plano.id) ?? [], query)) : semAcesso()
  })

  rota('POST', `${CLINICA}/planos/:id/ativar`, (pedido) => {
    const plano = acharPlano(pedido.params.id)
    if (!plano) return semAcesso()
    const problema = conferir(plano, corpoDe<VersaoDoPlanoDto>(pedido).versao)
    if (problema) return problema
    if (plano.status === 'RASCUNHO') {
      plano.status = 'ATIVO'
      plano.ativadoEm = agoraIso()
      registrar(plano, 'ATIVOU', { statusAntes: 'RASCUNHO', statusDepois: 'ATIVO' })
      mudou(plano)
    }
    return ok(vista(plano))
  })

  rota('POST', `${CLINICA}/planos/:id/pausar`, (pedido) => {
    const plano = acharPlano(pedido.params.id)
    if (!plano) return semAcesso()
    const problema = conferir(plano, corpoDe<VersaoDoPlanoDto>(pedido).versao)
    if (problema) return problema
    if (plano.status === 'ATIVO') {
      plano.status = 'PAUSADO'
      registrar(plano, 'PAUSOU', { statusAntes: 'ATIVO', statusDepois: 'PAUSADO' })
      mudou(plano)
    }
    return ok(vista(plano))
  })

  rota('POST', `${CLINICA}/planos/:id/retomar`, (pedido) => {
    const plano = acharPlano(pedido.params.id)
    if (!plano) return semAcesso()
    const corpo = corpoDe<RetomarPlanoDto>(pedido)
    const problema = conferir(plano, corpo.versao)
    if (problema) return problema
    if (plano.status === 'PAUSADO') {
      for (const { passoId, dataAlvo } of corpo.datas ?? []) {
        const passo = plano.passos.find((p) => p.id === passoId)
        if (!passo || !passoAberto(passo) || passo.dataAlvo === dataAlvo) continue
        registrar(plano, 'MUDOU_DATA', {
          passoId,
          dataAlvoAntes: passo.dataAlvo,
          dataAlvoDepois: dataAlvo,
        })
        comData(passo, dataAlvo)
      }
      plano.status = 'ATIVO'
      registrar(plano, 'RETOMOU', { statusAntes: 'PAUSADO', statusDepois: 'ATIVO' })
      mudou(plano)
    }
    return ok(vista(plano))
  })

  rota('PATCH', `${CLINICA}/planos/:id`, (pedido) => {
    const plano = acharPlano(pedido.params.id)
    if (!plano) return semAcesso()
    const corpo = corpoDe<AtualizarPlanoDto>(pedido)
    const problema = conferir(plano, corpo.versao)
    if (problema) return problema
    if (corpo.rotulo !== undefined) {
      const rotulo = corpo.rotulo?.trim() || null
      plano.rotulo = rotulo
      plano.rotuloNoApp = rotulo ?? 'Plano de acompanhamento'
      registrar(plano, 'MUDOU_ROTULO')
      mudou(plano)
    }
    return ok(vista(plano))
  })

  /* Liberar ao responsável e retirar do app (PJ-BHCK89). */
  rota('POST', `${CLINICA}/planos/:id/liberar`, (pedido) => {
    const plano = acharPlano(pedido.params.id)
    if (!plano) return semAcesso()
    if (plano.status === 'RASCUNHO') {
      return erro(409, 'PLANO_EM_RASCUNHO', MENSAGEM_DO_PLANO.PLANO_EM_RASCUNHO)
    }
    const problema = conferir(plano, corpoDe<VersaoDoPlanoDto>(pedido).versao)
    if (problema) return problema
    if (!vinculoDe(plano.pacienteId)) {
      return erro(409, 'PLANO_SEM_VINCULO', MENSAGEM_DO_PLANO.PLANO_SEM_VINCULO)
    }
    if (!plano.liberado) {
      plano.liberado = {
        em: agoraIso(),
        porProfissionalNome: RESPONSAVEL.nome,
        valeParaOVinculoAtual: true,
      }
      registrar(plano, 'LIBEROU')
      mudou(plano)
    }
    return ok(vista(plano))
  })

  rota('POST', `${CLINICA}/planos/:id/retirar`, (pedido) => {
    const plano = acharPlano(pedido.params.id)
    if (!plano) return semAcesso()
    if (corpoDe<VersaoDoPlanoDto>(pedido).versao !== plano.versao) {
      return erro(409, 'PLANO_ALTERADO', MENSAGEM_DO_PLANO.PLANO_ALTERADO, {
        versaoAtual: plano.versao,
      })
    }
    if (!plano.liberado) {
      return erro(409, 'PLANO_NAO_LIBERADO', MENSAGEM_DO_PLANO.PLANO_NAO_LIBERADO)
    }
    plano.liberado = null
    registrar(plano, 'RETIROU')
    mudou(plano)
    return ok(vista(plano))
  })

  rota('POST', `${CLINICA}/planos/:id/cancelar`, (pedido) => {
    const plano = acharPlano(pedido.params.id)
    if (!plano) return semAcesso()
    const corpo = corpoDe<CancelarPlanoDto>(pedido)
    const problema = conferir(plano, corpo.versao)
    if (problema) return problema
    const antes = plano.status
    plano.status = 'CANCELADO'
    plano.encerradoEm = agoraIso()
    plano.motivoDoFim = corpo.motivo ?? 'OUTRO'
    plano.notaDoFim = corpo.nota?.trim() || null
    registrar(plano, 'CANCELOU', { statusAntes: antes, statusDepois: 'CANCELADO' })
    mudou(plano)
    return ok(vista(plano))
  })

  /** Antes das ações do passo: o plano em rascunho ou encerrado não mexe em passo. */
  function doPassoAberto(id: string | undefined) {
    const achado = acharPasso(id)
    if (!achado) return { falha: semAcesso() }
    const { plano, passo } = achado
    if (plano.status === 'RASCUNHO') {
      return { falha: erro(409, 'PLANO_EM_RASCUNHO', MENSAGEM_DO_PLANO.PLANO_EM_RASCUNHO) }
    }
    if (!planoVivo(plano.status)) {
      return {
        falha: erro(409, 'PLANO_ENCERRADO', MENSAGEM_DO_PLANO.PLANO_ENCERRADO, {
          status: plano.status,
        }),
      }
    }
    if (!passoAberto(passo)) {
      return {
        falha: erro(409, 'PLANO_PASSO_JA_CONCLUIDO', MENSAGEM_DO_PLANO.PLANO_PASSO_JA_CONCLUIDO),
      }
    }
    return { plano, passo }
  }

  rota('POST', `${CLINICA}/planos/passos/:id/concluir`, (pedido) => {
    const achado = doPassoAberto(pedido.params.id)
    if (!achado.plano) return achado.falha
    const { plano, passo } = achado
    const corpo = corpoDe<ConcluirPassoDto>(pedido)
    if (passo.kind === 'PESAGEM') {
      const pesoKg = Number(corpo.pesoKg)
      if (!(pesoKg >= 0.1 && pesoKg <= LIMITES_DO_PLANO.pesoMaxKg)) {
        return erro(400, 'PLANO_PASSO_INVALIDO', MENSAGEM.PLANO_PASSO_INVALIDO, {
          reason: 'PESO_OBRIGATORIO',
          indice: null,
        })
      }
      const limiteKg = PESO_PLAUSIVEL[paciente(plano.pacienteId)?.especie ?? '']
      if (limiteKg && pesoKg > limiteKg && corpo.confirmarPesoImplausivel !== true) {
        return erro(422, 'PLANO_PESO_IMPLAUSIVEL', MENSAGEM_DO_PLANO.PLANO_PESO_IMPLAUSIVEL, {
          pesoKg,
          limiteKg,
        })
      }
      passo.pesoKg = pesoKg
    }
    if (passo.kind === 'REAVALIACAO_DE_MEDICACAO') {
      if (!corpo.decisao) {
        return erro(400, 'PLANO_PASSO_INVALIDO', MENSAGEM.PLANO_PASSO_INVALIDO, {
          reason: 'DECISAO_OBRIGATORIA',
          indice: null,
        })
      }
      passo.decisao = corpo.decisao
    }
    passo.nota = corpo.nota?.trim() || null
    fecharPasso(plano, passo, 'CONCLUIDO')
    const aviso: ResultadoDoPassoDto['aviso'] =
      passo.decisao === 'AJUSTAR' ? 'ABRIR_ATENDIMENTO' : null
    return ok({ ...vista(plano), aviso })
  })

  rota('POST', `${CLINICA}/planos/passos/:id/dispensar`, (pedido) => {
    const achado = doPassoAberto(pedido.params.id)
    if (!achado.plano) return achado.falha
    achado.passo.nota = corpoDe<DispensarPassoDto>(pedido).nota?.trim() || null
    fecharPasso(achado.plano, achado.passo, 'DISPENSADO')
    return ok(vista(achado.plano))
  })

  rota('POST', `${CLINICA}/planos/passos/:id/reabrir`, ({ params }) => {
    const achado = acharPasso(params.id)
    if (!achado) return semAcesso()
    const { plano, passo } = achado
    if (passoAberto(passo)) return ok(vista(plano))
    if (!planoVivo(plano.status)) {
      return erro(409, 'PLANO_ENCERRADO', MENSAGEM_DO_PLANO.PLANO_ENCERRADO, {
        status: plano.status,
      })
    }
    if (!passo.reabrirAte || Date.parse(passo.reabrirAte) <= Date.now()) {
      return erro(409, 'PLANO_REABERTURA_VENCIDA', MENSAGEM_DO_PLANO.PLANO_REABERTURA_VENCIDA, {
        reabrirAte: passo.reabrirAte,
      })
    }
    const antes = passo.status
    passo.status = passo.agendamento ? 'AGENDADO' : 'PENDENTE'
    passo.concluidoEm = null
    passo.reabrirAte = null
    passo.pesoKg = null
    passo.decisao = null
    passo.nota = null
    datarOSeguinte(plano, passo)
    registrar(plano, 'REABRIU', {
      passoId: passo.id,
      statusAntes: antes,
      statusDepois: passo.status,
    })
    mudou(plano)
    return ok(vista(plano))
  })

  registrarPlanoNaAgenda(doPassoAberto)
}

/* ------------------------------------------------- a agenda e o pedido de exame (PJ-JX6DQV) */

const MENSAGEM_DA_AGENDA = {
  PLANO_PASSO_JA_AGENDADO: 'Este passo já tem um horário. Atualize para ver como está.',
  PLANO_PASSO_FORA_DO_TIPO: 'Este passo não se marca por aqui.',
  RETORNO_SEM_HORARIO: 'Sem horário livre nas próximas cinco semanas.',
  OUTRO_PACIENTE: 'Este horário é de outro paciente.',
  TIPO: 'O retorno do plano se marca num tipo de consulta ou de retorno.',
  CANCELADO: 'Este horário foi cancelado.',
  FALTA: 'Este horário virou falta.',
  SEM_DATA: 'Este passo ainda espera o passo anterior.',
  FORA_DA_JANELA: 'Este horário está fora do período do passo.',
  PLANO_AGENDAMENTO_JA_LIGADO: 'Este horário já está ligado a outro passo de plano.',
  PEDIDO_CANCELADO: 'Este pedido de exame foi cancelado.',
  FALTAM_EXAMES: 'Este pedido não tem todos os exames do passo.',
  ANTES_DO_PLANO: 'Este pedido é de antes do início do plano.',
  PLANO_PEDIDO_JA_LIGADO: 'Este pedido de exame já está ligado a outro passo de plano.',
} as const

/** O período em que um horário vale para o passo: 7 dias antes da data-alvo até o fim do prazo. */
function janelaDe(passo: Passo) {
  const alvo = passo.dataAlvo ?? hoje()
  return { de: somarDias(alvo, -7), ate: passo.fimDoPrazo ?? alvo }
}

/** A lista "a agendar": os retornos pendentes dos planos ativos, até 7 dias à frente ou vencidos. */
function passosAAgendar(): PassoAAgendarDto[] {
  const dia = hoje()
  const limite = somarDias(dia, 7)
  return PLANOS.filter((plano) => plano.status === 'ATIVO')
    .flatMap((plano) => {
      const { semCanalNoApp } = vista(plano)
      return plano.passos
        .filter(
          (passo) =>
            passo.kind === 'RETORNO' &&
            passo.status === 'PENDENTE' &&
            passo.dataAlvo !== null &&
            passo.dataAlvo <= limite,
        )
        .map((passo) => ({
          passoId: passo.id,
          pacienteId: plano.pacienteId,
          pacienteNome: paciente(plano.pacienteId)?.nome ?? '',
          kind: passo.kind,
          dataAlvo: passo.dataAlvo ?? dia,
          toleranciaDias: passo.toleranciaDias,
          situacao: situacaoDe(passo, dia),
          diasDeAtraso:
            passo.fimDoPrazo && dia > passo.fimDoPrazo ? diasEntre(passo.fimDoPrazo, dia) : 0,
          profissionalNome: plano.responsavelProfissionalNome,
          semCanalNoApp,
        }))
    })
    .sort((a, b) => a.dataAlvo.localeCompare(b.dataAlvo))
}

/** Para o contador `passosDePlanoAAgendar` do painel. */
export function contagemDosPassosAAgendar() {
  return passosAAgendar().length
}

function naoLiga(codigo: string, reason: keyof typeof MENSAGEM_DA_AGENDA, extra = {}) {
  return erro(422, codigo, MENSAGEM_DA_AGENDA[reason], { reason, ...extra })
}

function registrarPlanoNaAgenda(
  doPassoAberto: (
    id: string | undefined,
  ) =>
    | { plano: Plano; passo: Passo; falha?: undefined }
    | { falha: ReturnType<typeof erro>; plano?: undefined; passo?: undefined },
) {
  rota('GET', `${CLINICA}/planos-a-agendar`, ({ query }) =>
    ok({ hoje: hoje(), ...paginar(passosAAgendar(), query, 50) }),
  )

  rota('POST', `${CLINICA}/planos/passos/:id/agendar`, (pedido) => {
    const achado = doPassoAberto(pedido.params.id)
    if (!achado.plano) return achado.falha
    const { plano, passo } = achado
    if (passo.kind !== 'RETORNO') {
      return erro(409, 'PLANO_PASSO_FORA_DO_TIPO', MENSAGEM_DA_AGENDA.PLANO_PASSO_FORA_DO_TIPO)
    }
    if (passo.status === 'AGENDADO') {
      return erro(409, 'PLANO_PASSO_JA_AGENDADO', MENSAGEM_DA_AGENDA.PLANO_PASSO_JA_AGENDADO)
    }
    const corpo = corpoDe<AgendarPassoDto>(pedido)
    const tipoId = corpo.tipoId ?? ''
    const tipo = TIPOS.find((item) => item.id === tipoId)
    if (tipo && tipo.kind !== 'CONSULTA' && tipo.kind !== 'RETORNO') {
      return naoLiga('PLANO_AGENDAMENTO_INVALIDO', 'TIPO')
    }
    const profissionalId = corpo.profissionalId ?? plano.responsavelProfissionalId
    const alvo = passo.dataAlvo ?? hoje()
    try {
      const inicio =
        corpo.inicio ??
        primeiroLivre({
          tipoId,
          pacienteId: plano.pacienteId,
          profissionalIds: [profissionalId],
          aPartirDe: alvo > hoje() ? alvo : hoje(),
        })?.inicio
      if (!inicio) {
        return erro(409, 'RETORNO_SEM_HORARIO', MENSAGEM_DA_AGENDA.RETORNO_SEM_HORARIO)
      }
      const { principal } = criarNaAgenda({
        pacienteId: plano.pacienteId,
        profissionalId,
        tipoId,
        inicio,
        duracaoMinutos: corpo.duracaoMinutos,
        salaIds: corpo.salaIds,
        origem: 'RETORNO',
        confirmarConflitos: corpo.confirmarConflitos,
      })
      passo.status = 'AGENDADO'
      passo.agendamento = { id: principal.id, inicio: principal.inicio, status: principal.status }
      registrar(plano, 'AGENDOU', { passoId: passo.id, statusAntes: 'PENDENTE' })
      mudou(plano)
      const desfazer = guardarDesfazer([], [principal], () => {
        passo.status = 'PENDENTE'
        passo.agendamento = null
        mudou(plano)
      })
      return ok(mutacaoDe(principal, [principal], desfazer))
    } catch (falha) {
      if (falha instanceof ErroDaDemo) {
        return erro(falha.status, falha.codigo, falha.message, falha.extra)
      }
      throw falha
    }
  })

  rota('POST', `${CLINICA}/planos/passos/:id/vincular-agendamento`, (pedido) => {
    const achado = doPassoAberto(pedido.params.id)
    if (!achado.plano) return achado.falha
    const { plano, passo } = achado
    if (passo.kind !== 'RETORNO') {
      return erro(409, 'PLANO_PASSO_FORA_DO_TIPO', MENSAGEM_DA_AGENDA.PLANO_PASSO_FORA_DO_TIPO)
    }
    const { agendamentoId } = corpoDe<VincularAgendamentoDto>(pedido)
    const horario = AGENDAMENTOS.find((item) => item.id === agendamentoId)
    if (!horario) return semAcesso()
    if (horario.pacienteId !== plano.pacienteId) {
      return naoLiga('PLANO_AGENDAMENTO_INVALIDO', 'OUTRO_PACIENTE')
    }
    if (horario.status === 'CANCELADO') return naoLiga('PLANO_AGENDAMENTO_INVALIDO', 'CANCELADO')
    if (horario.status === 'FALTA') return naoLiga('PLANO_AGENDAMENTO_INVALIDO', 'FALTA')
    const tipo = TIPOS.find((item) => item.id === horario.tipoId)
    if (tipo && tipo.kind !== 'CONSULTA' && tipo.kind !== 'RETORNO') {
      return naoLiga('PLANO_AGENDAMENTO_INVALIDO', 'TIPO')
    }
    if (!passo.dataAlvo) return naoLiga('PLANO_AGENDAMENTO_INVALIDO', 'SEM_DATA')
    const janela = janelaDe(passo)
    const dia = horario.inicio.slice(0, 10)
    if (dia < janela.de || dia > janela.ate) {
      return naoLiga('PLANO_AGENDAMENTO_INVALIDO', 'FORA_DA_JANELA', { janela })
    }
    const outro = PLANOS.flatMap((p) => p.passos).find(
      (item) => item.id !== passo.id && item.agendamento?.id === horario.id,
    )
    if (outro) {
      return erro(
        409,
        'PLANO_AGENDAMENTO_JA_LIGADO',
        MENSAGEM_DA_AGENDA.PLANO_AGENDAMENTO_JA_LIGADO,
        {
          passoId: outro.id,
        },
      )
    }
    passo.agendamento = { id: horario.id, inicio: horario.inicio, status: horario.status }
    if (horario.status === 'FINALIZADO') fecharPasso(plano, passo, 'CONCLUIDO')
    else passo.status = 'AGENDADO'
    registrar(plano, 'VINCULOU', { passoId: passo.id })
    mudou(plano)
    const resposta: PassoNaAgendaDto = {
      id: passo.id,
      kind: passo.kind,
      status: passo.status,
      dataAlvo: passo.dataAlvo,
      agendamento: passo.agendamento,
    }
    return ok(resposta)
  })

  rota('POST', `${CLINICA}/planos/passos/:id/vincular-pedido`, (pedido) => {
    const achado = doPassoAberto(pedido.params.id)
    if (!achado.plano) return achado.falha
    const { plano, passo } = achado
    if (passo.kind !== 'EXAME_DE_CONTROLE') {
      return erro(409, 'PLANO_PASSO_FORA_DO_TIPO', MENSAGEM_DA_AGENDA.PLANO_PASSO_FORA_DO_TIPO)
    }
    const { pedidoId } = corpoDe<VincularPedidoDto>(pedido)
    const doExame = pedidoDeExame(pedidoId ?? '')
    if (!doExame || doExame.pacienteId !== plano.pacienteId) return semAcesso()
    if (doExame.status === 'CANCELADO') {
      return erro(422, 'PLANO_PEDIDO_INVALIDO', MENSAGEM_DA_AGENDA.PEDIDO_CANCELADO, {
        reason: 'CANCELADO',
      })
    }
    const faltam = passo.exameIds.filter(
      (id) => !doExame.exames.some((exame) => exame.exameId === id),
    )
    if (faltam.length) {
      return erro(422, 'PLANO_PEDIDO_INVALIDO', MENSAGEM_DA_AGENDA.FALTAM_EXAMES, {
        reason: 'FALTAM_EXAMES',
        faltam,
      })
    }
    if (doExame.solicitadoEm.slice(0, 10) < plano.iniciadoEm) {
      return erro(422, 'PLANO_PEDIDO_INVALIDO', MENSAGEM_DA_AGENDA.ANTES_DO_PLANO, {
        reason: 'ANTES_DO_PLANO',
      })
    }
    const outro = PLANOS.flatMap((p) => p.passos).find(
      (item) => item.id !== passo.id && item.pedidoDeExameId === doExame.id,
    )
    if (outro) {
      return erro(409, 'PLANO_PEDIDO_JA_LIGADO', MENSAGEM_DA_AGENDA.PLANO_PEDIDO_JA_LIGADO, {
        passoId: outro.id,
      })
    }
    passo.pedidoDeExameId = doExame.id
    passo.status = 'AGENDADO'
    registrar(plano, 'LIGOU_PEDIDO', { passoId: passo.id })
    if (temResultadoFinal(doExame)) fecharPasso(plano, passo, 'CONCLUIDO')
    mudou(plano)
    return ok(vista(plano))
  })
}

export function registrarPlanos() {
  registrarDoEscopo('CLINICA', `${CLINICA}/planos-modelo`)
  registrarDoEscopo('PESSOAL', `${CLINICA}/meus-planos-modelo`)
  registrarPlanosDoPaciente()
}
