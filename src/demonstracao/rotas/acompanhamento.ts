/**
 * Preparo e acompanhamento pós-atendimento (guia `preparo-e-acompanhamento.md`): o preparo de cada
 * tipo de atendimento e a política do acompanhamento, com as regras e os erros da API.
 *
 * A cirurgia da clínica de exemplo já vem com preparo (os dois jejuns e a caixa de transporte); os
 * outros tipos começam sem. A política começa no padrão (ligada, um dia depois, consulta, cirurgia
 * e emergência) até a primeira vez que alguém salva.
 *
 * Os acompanhamentos (PJ-WRVOH6) já vêm com uma semana de perguntas: duas pioras sem contato, uma
 * piora com o contato registrado, respostas de melhor e igual, uma esperando, uma marcada, uma sem
 * resposta e uma que não saiu (o responsável sem o app). O relato também entra na linha do tempo.
 */
import type {
  AcompanhamentoDaClinicaDto,
  ItemDaLinhaDoTempoDto,
  ItemDePreparoDto,
  ItemDoPreparoDto,
  KindAtendimento,
  PaginaDeAcompanhamentosDto,
  PoliticaDeAcompanhamentoDto,
  PreparoDoTipoDto,
  RegistrarContatoDoAcompanhamentoDto,
  SalvarPoliticaDeAcompanhamentoDto,
  SalvarPreparoDto,
} from '@/service/contrato/openapi'
import { KIND_LIVRE, pedeHoras } from '@/service/parceiro/acompanhamento-service'

import { pacientesAtivos } from '../base/cadastro'
import { EQUIPE, TIPOS, USUARIO_ID } from '../base/clinica'
import { registrarFonteDaLinhaDoTempo } from '../dados/prontuario'
import { agoraIso, FUSO, hoje, instante, somarDias } from '../relogio'
import { corpoDe, erro, ok, paginar, rota } from '../roteador'

const CLINICA = '/parceiro/portal/clinica'

const LIMITES_DO_PREPARO = { maxItens: 8, horasMin: 1, horasMax: 48, textoMax: 300 }

const LIMITES_DA_POLITICA: PoliticaDeAcompanhamentoDto['limites'] = {
  diasMin: 1,
  diasMax: 14,
  quantosMax: 3,
  tiposPossiveis: ['CONSULTA', 'RETORNO', 'VACINA', 'EXAME', 'CIRURGIA', 'EMERGENCIA'],
}

/* ------------------------------------------------------------------------------- os dados */

const PREPAROS = new Map<string, { itens: ItemDoPreparoDto[]; atualizadoEm: string }>()

let semeado = false

function semear() {
  if (semeado) return
  semeado = true
  PREPAROS.set('demo-tipo-cirurgia', {
    itens: [
      { kind: 'JEJUM_ALIMENTO', horas: 8, texto: null },
      { kind: 'JEJUM_AGUA', horas: 2, texto: null },
      { kind: 'TRANSPORTE', horas: null, texto: null },
    ],
    atualizadoEm: agoraIso(),
  })
}

let politica: Omit<PoliticaDeAcompanhamentoDto, 'limites'> = {
  ativo: true,
  diasApos: [1],
  tiposAlvo: ['CONSULTA', 'CIRURGIA', 'EMERGENCIA'],
  personalizada: false,
  atualizadoEm: null,
}

/* ------------------------------------------------------------------ os acompanhamentos */

type AcompanhamentoDaDemo = AcompanhamentoDaClinicaDto & { pacienteId: string }

const ACOMPANHAMENTOS: AcompanhamentoDaDemo[] = []

type Semente = {
  tipo: KindAtendimento
  diasApos: number
  /** Dias desde o disparo (negativo: ainda vai sair). */
  ha: number
  status: AcompanhamentoDaClinicaDto['status']
  resposta?: Omit<NonNullable<AcompanhamentoDaClinicaDto['resposta']>, 'respondidoEm'>
  contato?: { porId: string; nota: string | null }
  motivo?: AcompanhamentoDaClinicaDto['motivoCancelamento']
}

const SEMENTES: Semente[] = [
  {
    tipo: 'CIRURGIA',
    diasApos: 1,
    ha: 0,
    status: 'RESPONDIDO',
    resposta: {
      situacao: 'PIOR',
      apetite: 'POUCO',
      evacuacao: null,
      miccao: null,
      comentario: 'Está quietinho e não quis a ração de manhã. O curativo parece úmido.',
    },
  },
  {
    tipo: 'EMERGENCIA',
    diasApos: 1,
    ha: 1,
    status: 'RESPONDIDO',
    resposta: {
      situacao: 'PIOR',
      apetite: 'NADA',
      evacuacao: 'DIARREIA',
      miccao: 'COM_DIFICULDADE',
      comentario: null,
    },
  },
  {
    tipo: 'CONSULTA',
    diasApos: 1,
    ha: 2,
    status: 'RESPONDIDO',
    resposta: {
      situacao: 'PIOR',
      apetite: 'POUCO',
      evacuacao: 'MOLE',
      miccao: null,
      comentario: 'Voltou a coçar a orelha à noite.',
    },
    contato: { porId: 'demo-usr-rafael', nota: 'Falei com a responsável: retorno amanhã às 9 h.' },
  },
  { tipo: 'CONSULTA', diasApos: 1, ha: 0, status: 'ENVIADO' },
  {
    tipo: 'CONSULTA',
    diasApos: 1,
    ha: 1,
    status: 'RESPONDIDO',
    resposta: {
      situacao: 'MELHOR',
      apetite: 'NORMAL',
      evacuacao: 'NORMAL',
      miccao: 'NORMAL',
      comentario: 'Já está brincando de novo. Obrigada!',
    },
  },
  {
    tipo: 'CIRURGIA',
    diasApos: 7,
    ha: 2,
    status: 'RESPONDIDO',
    resposta: {
      situacao: 'IGUAL',
      apetite: 'NORMAL',
      evacuacao: null,
      miccao: null,
      comentario: null,
    },
  },
  { tipo: 'EMERGENCIA', diasApos: 1, ha: 3, status: 'SEM_RESPOSTA' },
  {
    tipo: 'CONSULTA',
    diasApos: 1,
    ha: 4,
    status: 'RESPONDIDO',
    resposta: {
      situacao: 'MELHOR',
      apetite: 'MUITO',
      evacuacao: null,
      miccao: null,
      comentario: null,
    },
  },
  { tipo: 'CONSULTA', diasApos: 1, ha: 5, status: 'CANCELADO', motivo: 'SEM_CANAL_NO_APP' },
  { tipo: 'CIRURGIA', diasApos: 7, ha: -5, status: 'AGENDADO' },
]

let acompanhamentosSemeados = false

function nomeDaEquipe(usuarioId: string) {
  return EQUIPE.find((pessoa) => pessoa.usuarioId === usuarioId)?.nome ?? null
}

function semearAcompanhamentos() {
  if (acompanhamentosSemeados) return
  acompanhamentosSemeados = true
  const pacientes = pacientesAtivos()

  SEMENTES.forEach((semente, i) => {
    const paciente = pacientes[(i * 3) % pacientes.length]
    if (!paciente) return
    const dia = somarDias(hoje(), -semente.ha)
    const disparoEm = instante(dia, '10:00')
    const saiu = semente.status !== 'AGENDADO' && semente.status !== 'CANCELADO'
    ACOMPANHAMENTOS.push({
      id: `demo-acomp-${String(i + 1).padStart(2, '0')}`,
      atendimentoId: `demo-atd-acomp-${i + 1}`,
      pacienteId: paciente.id,
      paciente: { id: paciente.id, nome: paciente.nome },
      tipo: semente.tipo,
      diasApos: semente.diasApos,
      disparoEm,
      status: semente.status,
      motivoCancelamento: semente.motivo ?? null,
      enviadoEm: saiu ? disparoEm : null,
      respondivelAte: saiu ? instante(somarDias(dia, 2), '10:00') : null,
      procedencia: 'RELATO_DO_RESPONSAVEL',
      resposta: semente.resposta
        ? { ...semente.resposta, respondidoEm: instante(dia, semente.ha ? '18:20' : '10:35') }
        : null,
      contato: semente.contato
        ? {
            registradoEm: instante(dia, '19:05'),
            porNome: nomeDaEquipe(semente.contato.porId),
            nota: semente.contato.nota,
          }
        : null,
      semCanalNoApp: semente.motivo === 'SEM_CANAL_NO_APP',
    })
  })
}

function semPacienteInterno({ pacienteId: _pacienteId, ...item }: AcompanhamentoDaDemo) {
  return structuredClone(item) as AcompanhamentoDaClinicaDto
}

/** O selo `acompanhamentosComPiora`: piora respondida sem contato registrado. */
export function acompanhamentosComPioraSemContato(): number {
  semearAcompanhamentos()
  return ACOMPANHAMENTOS.filter((a) => a.resposta?.situacao === 'PIOR' && !a.contato).length
}

/** O relato entra na linha do tempo da ficha como a API manda: só a situação. */
function relatosNaLinhaDoTempo(pacienteId: string): ItemDaLinhaDoTempoDto[] {
  semearAcompanhamentos()
  return ACOMPANHAMENTOS.filter(
    (a) => a.pacienteId === pacienteId && a.status === 'RESPONDIDO',
  ).map((a) => ({
    tipo: 'ACOMPANHAMENTO' as const,
    id: a.id,
    em: a.resposta!.respondidoEm,
    titulo: 'RELATO_DO_RESPONSAVEL',
    situacao: a.resposta!.situacao,
    profissionalNome: null,
    detalhe: null,
  }))
}

/* ------------------------------------------------------------------------------- as regras */

function preparoDe(tipoId: string): PreparoDoTipoDto {
  semear()
  const guardado = PREPAROS.get(tipoId)
  return {
    tipoId,
    itens: guardado ? guardado.itens.map((item) => ({ ...item })) : [],
    limites: { ...LIMITES_DO_PREPARO },
    atualizadoEm: guardado?.atualizadoEm ?? null,
  }
}

/** As regras entre campos da API (`problemaNoPreparo`), na mesma ordem. */
function problemaNoPreparo(itens: ItemDePreparoDto[]) {
  if (itens.length > LIMITES_DO_PREPARO.maxItens) {
    return erro(
      400,
      'PREPARO_ITENS_DEMAIS',
      'O preparo pode ter no máximo 8 itens. Junte ou tire algum item.',
      { maximo: LIMITES_DO_PREPARO.maxItens },
    )
  }

  const invalido = (reason: string, indice: number) =>
    erro(
      400,
      'PREPARO_ITEM_INVALIDO',
      'Um item do preparo está incompleto. Jejum pede as horas; "Outro" pede o texto; cada item aparece uma vez.',
      { reason, indice },
    )
  const vistos = new Set<string>()

  for (const [indice, item] of itens.entries()) {
    const temHoras = item.horas !== null && item.horas !== undefined
    if (pedeHoras(item.kind) && !temHoras) return invalido('JEJUM_SEM_HORAS', indice)
    if (!pedeHoras(item.kind) && temHoras) return invalido('HORAS_SO_NO_JEJUM', indice)
    if (item.kind === KIND_LIVRE && !item.texto?.trim()) return invalido('OUTRO_SEM_TEXTO', indice)
    if (item.kind !== KIND_LIVRE && vistos.has(item.kind)) return invalido('ITEM_REPETIDO', indice)
    vistos.add(item.kind)
  }

  return null
}

function politicaAtual(): PoliticaDeAcompanhamentoDto {
  return {
    ...politica,
    diasApos: [...politica.diasApos],
    tiposAlvo: [...politica.tiposAlvo],
    limites: { ...LIMITES_DA_POLITICA, tiposPossiveis: [...LIMITES_DA_POLITICA.tiposPossiveis] },
  }
}

/* -------------------------------------------------------------------------------- as rotas */

export function registrarAcompanhamento() {
  rota('GET', `${CLINICA}/tipos-de-atendimento/:id/preparo`, ({ params }) => {
    if (!TIPOS.some((tipo) => tipo.id === params.id)) {
      return erro(403, 'OWNERSHIP_FORBIDDEN', 'Sem acesso a este tipo de atendimento.')
    }
    return ok<PreparoDoTipoDto>(preparoDe(params.id!))
  })

  rota('PUT', `${CLINICA}/tipos-de-atendimento/:id/preparo`, (pedido) => {
    const tipoId = pedido.params.id!
    if (!TIPOS.some((tipo) => tipo.id === tipoId)) {
      return erro(403, 'OWNERSHIP_FORBIDDEN', 'Sem acesso a este tipo de atendimento.')
    }
    const itens = corpoDe<SalvarPreparoDto>(pedido).itens ?? []
    const problema = problemaNoPreparo(itens)
    if (problema) return problema

    semear()
    if (!itens.length) {
      PREPAROS.delete(tipoId)
    } else {
      PREPAROS.set(tipoId, {
        itens: itens.map((item) => ({
          kind: item.kind,
          horas: item.horas ?? null,
          texto: item.texto?.trim() || null,
        })),
        atualizadoEm: agoraIso(),
      })
    }
    return ok<PreparoDoTipoDto>(preparoDe(tipoId))
  })

  rota('GET', `${CLINICA}/politica-de-acompanhamento`, () =>
    ok<PoliticaDeAcompanhamentoDto>(politicaAtual()),
  )

  rota('PUT', `${CLINICA}/politica-de-acompanhamento`, (pedido) => {
    const corpo = corpoDe<SalvarPoliticaDeAcompanhamentoDto>(pedido)
    const dias = [...new Set(corpo.diasApos ?? [])].sort((a, b) => a - b)
    const { diasMin, diasMax, quantosMax } = LIMITES_DA_POLITICA

    if (
      !dias.length ||
      dias.length > quantosMax ||
      dias.some((dia) => !Number.isInteger(dia) || dia < diasMin || dia > diasMax)
    ) {
      return erro(
        400,
        'POLITICA_DIAS_INVALIDOS',
        'Escolha de 1 a 3 dias diferentes para o acompanhamento, cada um entre 1 e 14 dias depois do atendimento.',
        { minimo: diasMin, maximo: diasMax, maximoDeDias: quantosMax },
      )
    }

    politica = {
      ativo: corpo.ativo ?? true,
      diasApos: dias,
      tiposAlvo: [...new Set(corpo.tiposAlvo ?? [])] as KindAtendimento[],
      personalizada: true,
      atualizadoEm: agoraIso(),
    }
    return ok<PoliticaDeAcompanhamentoDto>(politicaAtual())
  })

  /* ---- os acompanhamentos (PJ-WRVOH6) */

  registrarFonteDaLinhaDoTempo(relatosNaLinhaDoTempo)

  rota('GET', `${CLINICA}/acompanhamentos`, ({ query }) => {
    semearAcompanhamentos()
    const status = query.get('status')
    const situacao = query.get('situacao')
    const semContato = query.get('semContato')
    const pacienteId = query.get('pacienteId')
    const lista = ACOMPANHAMENTOS.filter(
      (a) =>
        (!status || a.status === status) &&
        (!situacao || a.resposta?.situacao === situacao) &&
        (semContato !== 'true' || !a.contato) &&
        (semContato !== 'false' || !!a.contato) &&
        (!pacienteId || a.pacienteId === pacienteId),
    ).sort((x, y) => y.disparoEm.localeCompare(x.disparoEm) || y.id.localeCompare(x.id))
    const { itens, proximoCursor } = paginar(lista, query, 20)
    return ok<PaginaDeAcompanhamentosDto>({
      fuso: FUSO,
      itens: itens.map(semPacienteInterno),
      proximoCursor,
    })
  })

  rota('POST', `${CLINICA}/acompanhamentos/:id/contato`, (pedido) => {
    semearAcompanhamentos()
    const item = ACOMPANHAMENTOS.find((a) => a.id === pedido.params.id)
    if (!item) return erro(403, 'OWNERSHIP_FORBIDDEN', 'Sem acesso a este acompanhamento.')
    if (item.contato) {
      return erro(
        409,
        'ACOMPANHAMENTO_CONTATO_JA_REGISTRADO',
        'O contato deste acompanhamento já foi registrado por outra pessoa da equipe.',
        { registradoEm: item.contato.registradoEm },
      )
    }
    const nota = corpoDe<RegistrarContatoDoAcompanhamentoDto>(pedido).nota?.trim() || null
    item.contato = { registradoEm: agoraIso(), porNome: nomeDaEquipe(USUARIO_ID), nota }
    return ok<AcompanhamentoDaClinicaDto>(semPacienteInterno(item))
  })
}
