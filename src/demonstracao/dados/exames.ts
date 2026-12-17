/**
 * Os exames estruturados da demonstração (PJ-P5V8I0; guia `exames-estruturados.md`): os parâmetros
 * dos exames do catálogo, com a faixa por espécie, e os pedidos e resultados que a pessoa cria
 * na sessão. Nada vem pronto: a fila começa vazia, como numa clínica que acabou de ligar os exames.
 *
 * As regras são as da API: a faixa do laboratório vai inteira e só no numérico, a versão do
 * rascunho começa em 0 e muda a cada gravação (409 `EXAME_RESULTADO_ALTERADO`), o pedido
 * cancelado não recebe resultado e o pedido com resultado final não se cancela.
 */
import type {
  ExameDoPedido,
  ItemDoHistorico,
  PaginaDoHistorico,
  Parametro,
  Parametros,
  PedidoDeExame,
  Rascunho,
  Resultado,
  ResumoDoResultado,
  SerieDeExames,
  SerieDoParametro,
  StatusDoPedido,
  ValorDoResultado,
} from '@/service/parceiro/exames-service'

import { agoraIso, hoje } from '../relogio'
import { EXAMES, faixasDoPaciente } from './prontuario-catalogos'

type Especie = NonNullable<Parametros['paciente']>['especie']

/** [código, nome, unidade, casas, tipo, faixa do cão, faixa do gato] */
type Linha = [
  string,
  string,
  string | null,
  number,
  Parametro['tipoValor'],
  [number, number]?,
  [number, number]?,
]

const PARAMETROS_POR_EXAME: Record<string, Linha[]> = {
  Hemograma: [
    ['HEMATOCRITO', 'Hematócrito', '%', 1, 'NUMERICO', [37, 55], [24, 45]],
    ['HEMOGLOBINA', 'Hemoglobina', 'g/dL', 1, 'NUMERICO', [12, 18], [8, 15]],
    ['HEMACIAS', 'Hemácias', 'x10^6/µL', 2, 'NUMERICO', [5.5, 8.5], [5, 10]],
    ['LEUCOCITOS', 'Leucócitos', 'x10^3/µL', 1, 'NUMERICO', [6, 17], [5.5, 19.5]],
    ['PLAQUETAS', 'Plaquetas', 'x10^3/µL', 0, 'NUMERICO', [200, 500], [300, 800]],
  ],
  Bioquímico: [
    ['UREIA', 'Ureia', 'mg/dL', 1, 'NUMERICO', [21, 60], [42, 64]],
    ['CREATININA', 'Creatinina', 'mg/dL', 2, 'NUMERICO', [0.5, 1.5], [0.8, 1.8]],
    ['ALT', 'ALT (alanina aminotransferase)', 'U/L', 0, 'NUMERICO', [10, 125], [12, 130]],
    ['FOSFATASE_ALCALINA', 'Fosfatase alcalina (FA)', 'U/L', 0, 'NUMERICO', [23, 212], [14, 111]],
    ['ALBUMINA', 'Albumina', 'g/dL', 1, 'NUMERICO'],
  ],
  Urinálise: [
    ['DENSIDADE', 'Densidade', null, 3, 'NUMERICO', [1.015, 1.045], [1.035, 1.06]],
    ['PROTEINA', 'Proteína', null, 0, 'ESCALA'],
    ['COR', 'Cor', null, 0, 'TEXTO'],
  ],
}

function linhasDoExame(exameId: string): Linha[] {
  const nome = EXAMES.find((e) => e.id === exameId)?.nome ?? ''
  const chave = Object.keys(PARAMETROS_POR_EXAME).find((inicio) => nome.startsWith(inicio))
  return chave ? (PARAMETROS_POR_EXAME[chave] ?? []) : []
}

function parametrosDoExame(exameId: string, especie: Especie | null): Parametro[] {
  return linhasDoExame(exameId).map(([codigo, nome, unidade, casas, tipoValor, cao, gato], i) => {
    const pontas = especie === 'CACHORRO' ? cao : especie === 'GATO' ? gato : undefined
    const fonte = 'Referência revisada da demonstração'
    return {
      id: `demo-par-${exameId}-${codigo.toLowerCase()}`,
      codigo,
      nome,
      tipoValor,
      unidade,
      casas,
      ordem: i + 1,
      daClinica: false,
      revisado: Boolean(pontas),
      fonte: pontas ? fonte : null,
      faixa:
        pontas && especie
          ? {
              especie,
              porte: null,
              faixaEtaria: null,
              min: pontas[0],
              max: pontas[1],
              criticoAbaixo: null,
              criticoAcima: null,
              fonte,
            }
          : null,
    }
  })
}

export function parametrosParaOPaciente(exameId: string, pacienteId: string): Parametros {
  const faixas = faixasDoPaciente(pacienteId)
  return {
    exameId,
    paciente: faixas
      ? {
          pacienteId,
          especie: faixas.especie,
          porte: faixas.porte,
          porteEstimado: faixas.porteEstimado,
          faixaEtaria: faixas.faixaEtaria,
        }
      : null,
    parametros: parametrosDoExame(exameId, faixas?.especie ?? null),
  }
}

/* ------------------------------------------------------------------------- pedidos */

type ExameGuardado = Omit<ExameDoPedido, 'resultado'> & { resultadoId: string | null }
type PedidoGuardado = Omit<PedidoDeExame, 'exames' | 'aguardandoHaDias'> & {
  exames: ExameGuardado[]
}

const PEDIDOS: PedidoGuardado[] = []
const RESULTADOS = new Map<string, Resultado>()
const PELA_CHAVE = new Map<string, string>()
let sequencia = 0

const novoId = (tipo: string) => `demo-${tipo}-${String(++sequencia).padStart(4, '0')}`

function resumo(id: string | null): ResumoDoResultado | null {
  const r = id ? RESULTADOS.get(id) : null
  if (!r) return null
  return {
    id: r.id,
    status: r.status,
    versao: r.versao,
    temCritico: r.temCritico,
    contatoRegistrado: Boolean(r.contatoRegistradoEm),
    liberado: Boolean(r.liberadoEm),
    foraDaFaixa: r.valores.filter(
      (v) => v.flag && v.flag !== 'DENTRO' && v.flag !== 'SEM_REFERENCIA',
    ).length,
    retificacao: Boolean(r.retificaId),
  }
}

function dias(de: string) {
  return Math.max(0, Math.floor((Date.parse(hoje()) - Date.parse(de.slice(0, 10))) / 86_400_000))
}

function dto(p: PedidoGuardado): PedidoDeExame {
  return {
    ...p,
    aguardandoHaDias:
      p.status === 'CONCLUIDO' || p.status === 'CANCELADO'
        ? null
        : dias(p.coletadoEm ?? p.solicitadoEm),
    exames: p.exames.map(({ resultadoId, ...exame }) => ({
      ...exame,
      resultado: resumo(resultadoId),
    })),
  }
}

export function pedidosDoAtendimento(atendimentoId: string) {
  return PEDIDOS.filter((p) => p.atendimentoId === atendimentoId)
    .reverse()
    .map(dto)
}

export function pedidosDaClinica(status: StatusDoPedido | null, cursor: number, limite: number) {
  const todos = [...PEDIDOS].reverse().filter((p) => !status || p.status === status)
  return {
    itens: todos.slice(cursor, cursor + limite).map(dto),
    proximoCursor: cursor + limite < todos.length ? String(cursor + limite) : null,
  }
}

export type NovoPedidoDaDemo = {
  atendimentoId: string
  pacienteId: string
  pacienteNome: string
  solicitadoPor: string | null
  exames: { exameId?: string; nome?: string }[]
  urgente?: boolean
  indicacao?: string
  laboratorio?: string
  gerarDocumento?: boolean
}

/** O pedido; a mesma `Idempotency-Key` devolve o mesmo pedido. */
export function criarPedido(novo: NovoPedidoDaDemo, chave: string | null): PedidoDeExame {
  const repetido = chave ? PEDIDOS.find((p) => p.id === PELA_CHAVE.get(chave)) : null
  if (repetido) return dto(repetido)
  const pedido: PedidoGuardado = {
    id: novoId('pedido-exame'),
    atendimentoId: novo.atendimentoId,
    pacienteId: novo.pacienteId,
    pacienteNome: novo.pacienteNome,
    status: 'SOLICITADO',
    urgente: Boolean(novo.urgente),
    indicacao: novo.indicacao?.trim() || null,
    laboratorio: novo.laboratorio?.trim() || null,
    solicitadoEm: agoraIso(),
    solicitadoPor: novo.solicitadoPor,
    coletadoEm: null,
    concluidoEm: null,
    canceladoEm: null,
    motivoCancelamento: null,
    documentoClinicoId: null,
    versao: 1,
    exames: novo.exames.map((item, i) => {
      const doCatalogo = item.exameId ? EXAMES.find((e) => e.id === item.exameId) : null
      return {
        id: novoId('exame-do-pedido'),
        ordem: i + 1,
        exameId: doCatalogo?.id ?? null,
        nome: doCatalogo?.nome ?? item.nome?.trim() ?? '',
        grupo: doCatalogo?.grupo ?? null,
        resultadoId: null,
      }
    }),
  }
  PEDIDOS.push(pedido)
  if (chave) PELA_CHAVE.set(chave, pedido.id)
  return dto(pedido)
}

export function pedido(id: string) {
  return PEDIDOS.find((p) => p.id === id) ?? null
}

export function registrarColeta(p: PedidoGuardado, dia: string | null) {
  p.coletadoEm = dia ?? hoje()
  if (p.status === 'SOLICITADO') p.status = 'COLETADO'
  p.versao += 1
  return dto(p)
}

export function temResultadoFinal(p: PedidoGuardado) {
  return p.exames.some((e) => {
    const r = e.resultadoId ? RESULTADOS.get(e.resultadoId) : null
    return r && r.status !== 'RASCUNHO'
  })
}

export function cancelar(p: PedidoGuardado, motivo: string) {
  p.status = 'CANCELADO'
  p.canceladoEm = agoraIso()
  p.motivoCancelamento = motivo.trim()
  p.versao += 1
  return dto(p)
}

/* ----------------------------------------------------------------------- resultados */

export function exameDoPedido(id: string) {
  for (const p of PEDIDOS) {
    const exame = p.exames.find((e) => e.id === id)
    if (exame) return { pedido: p, exame }
  }
  return null
}

export function resultado(id: string): Resultado | null {
  return RESULTADOS.get(id) ?? null
}

export function resultadoAtual(exame: ExameGuardado) {
  return exame.resultadoId ? (RESULTADOS.get(exame.resultadoId) ?? null) : null
}

/** O que a API recusa em 400 `EXAME_RESULTADO_INVALIDO`: `[reason, campo, mensagem]`. */
export function problemaDoRascunho(
  corpo: Partial<Rascunho>,
  exameId: string | null,
): [string, string, string] | null {
  const parametros = exameId ? parametrosDoExame(exameId, null) : []
  for (const [i, v] of (corpo.valores ?? []).entries()) {
    const par = v.parametroId ? parametros.find((x) => x.id === v.parametroId) : null
    if (!par && !(v.nome?.trim() && v.tipoValor)) {
      return [
        'LIVRE_SEM_NOME_OU_TIPO',
        `valores[${i}]`,
        'O parâmetro livre precisa de nome e tipo.',
      ]
    }
    const tipo = par?.tipoValor ?? v.tipoValor
    if (tipo === 'NUMERICO' && typeof v.valorNumero !== 'number') {
      return ['VALOR_DO_TIPO', `valores[${i}].valorNumero`, 'Este parâmetro pede um número.']
    }
    if (tipo !== 'NUMERICO' && !v.valorTexto?.trim()) {
      return ['VALOR_DO_TIPO', `valores[${i}].valorTexto`, 'Este parâmetro pede um texto.']
    }
    const temMin = typeof v.faixaMin === 'number'
    if (temMin !== (typeof v.faixaMax === 'number')) {
      return [
        'FAIXA_INCOMPLETA',
        `valores[${i}].faixaMin`,
        'A faixa do laboratório vai com as duas pontas.',
      ]
    }
    if (temMin && (v.faixaMin as number) > (v.faixaMax as number)) {
      return ['FAIXA_INVERTIDA', `valores[${i}].faixaMin`, 'O mínimo da faixa passa do máximo.']
    }
  }
  if (corpo.dataDaColeta && corpo.dataDaColeta > hoje()) {
    return ['DATA_NO_FUTURO', 'dataDaColeta', 'A data não pode ser depois de hoje.']
  }
  if (corpo.dataDoResultado && corpo.dataDoResultado > hoje()) {
    return ['DATA_NO_FUTURO', 'dataDoResultado', 'A data não pode ser depois de hoje.']
  }
  return null
}

export function gravarRascunho(
  p: PedidoGuardado,
  exame: ExameGuardado,
  corpo: Partial<Rascunho>,
): Resultado {
  const parametros = exame.exameId ? parametrosDoExame(exame.exameId, null) : []
  const valores: ValorDoResultado[] = (corpo.valores ?? []).map((v, i) => {
    const par = v.parametroId ? parametros.find((x) => x.id === v.parametroId) : null
    return {
      ordem: i + 1,
      parametroId: par?.id ?? null,
      codigo: par?.codigo ?? null,
      nome: par?.nome ?? v.nome?.trim() ?? '',
      unidade: par ? par.unidade : (v.unidade ?? null),
      tipoValor: par?.tipoValor ?? v.tipoValor ?? 'NUMERICO',
      casas: par?.casas ?? 2,
      valorNumero: typeof v.valorNumero === 'number' ? v.valorNumero : null,
      valorTexto: v.valorTexto?.trim() || null,
      faixaMin: v.faixaMin ?? null,
      faixaMax: v.faixaMax ?? null,
      faixaDoLaudo: typeof v.faixaMin === 'number',
      criticoAbaixo: null,
      criticoAcima: null,
      fonteDaFaixa: null,
      flag: null,
    }
  })
  const r: Resultado = resultadoAtual(exame) ?? {
    id: novoId('resultado-exame'),
    exameDoPedidoId: exame.id,
    pedidoId: p.id,
    pacienteId: p.pacienteId,
    exameNome: exame.nome,
    status: 'RASCUNHO' as const,
    origem: 'DIGITADO' as const,
    versao: 0,
    dataDaColeta: null,
    dataDoResultado: null,
    laudoId: null,
    observacao: null,
    interpretacao: null,
    criticoManual: false,
    temCritico: false,
    finalizadoEm: null,
    finalizadoPorNome: null,
    finalizadoPorCrmv: null,
    contatoRegistradoEm: null,
    contatoCanal: null,
    liberadoEm: null,
    retificaId: null,
    motivoRetificacao: null,
    retificadoPorId: null,
    valores: [],
  }
  Object.assign(r, {
    versao: r.versao + 1,
    origem: corpo.laudoId ? 'LAUDO_ANEXO' : 'DIGITADO',
    dataDaColeta: corpo.dataDaColeta ?? null,
    dataDoResultado: corpo.dataDoResultado ?? null,
    laudoId: corpo.laudoId ?? null,
    observacao: corpo.observacao?.trim() || null,
    interpretacao: corpo.interpretacao?.trim() || null,
    criticoManual: Boolean(corpo.criticoManual),
    valores,
  })
  RESULTADOS.set(r.id, r)
  exame.resultadoId = r.id
  return r
}

/* ------------------------------------------- finalizar, retificar, contato e liberar */

/** A marca de cada valor, como a API congela: a faixa do laboratório vale no lugar da nossa. */
function congelar(r: Resultado, exameId: string | null) {
  const nossos = exameId ? parametrosParaOPaciente(exameId, r.pacienteId).parametros : []
  r.valores = r.valores.map((v) => {
    const nossa = nossos.find((p) => p.id === v.parametroId)?.faixa ?? null
    const min = v.faixaDoLaudo ? v.faixaMin : (nossa?.min ?? null)
    const max = v.faixaDoLaudo ? v.faixaMax : (nossa?.max ?? null)
    const numero = v.tipoValor === 'NUMERICO' ? v.valorNumero : null
    const flag: ValorDoResultado['flag'] =
      numero === null || min === null || max === null
        ? 'SEM_REFERENCIA'
        : numero < min
          ? 'ABAIXO'
          : numero > max
            ? 'ACIMA'
            : 'DENTRO'
    return { ...v, faixaMin: min, faixaMax: max, fonteDaFaixa: nossa?.fonte ?? null, flag }
  })
  r.temCritico = r.criticoManual
}

/** Todo exame com resultado final: o pedido conclui. */
function concluirSePronto(p: PedidoGuardado) {
  const todos = p.exames.every((e) => {
    const r = e.resultadoId ? RESULTADOS.get(e.resultadoId) : null
    return r && r.status === 'FINAL'
  })
  if (todos && p.status !== 'CONCLUIDO' && p.status !== 'CANCELADO') {
    p.status = 'CONCLUIDO'
    p.concluidoEm = agoraIso()
    p.coletadoEm ??= hoje()
    p.versao += 1
  }
}

export function onde(resultadoId: string) {
  const r = RESULTADOS.get(resultadoId)
  if (!r) return null
  const achado = exameDoPedido(r.exameDoPedidoId)
  return achado ? { resultado: r, ...achado } : null
}

export function finalizar(
  r: Resultado,
  p: PedidoGuardado,
  exame: ExameGuardado,
  quem: { nome: string; crmv: string | null },
) {
  congelar(r, exame.exameId)
  Object.assign(r, {
    status: 'FINAL',
    versao: r.versao + 1,
    dataDoResultado: r.dataDoResultado ?? hoje(),
    finalizadoEm: agoraIso(),
    finalizadoPorNome: quem.nome,
    finalizadoPorCrmv: quem.crmv,
  })
  concluirSePronto(p)
  return r
}

export function retificar(
  antigo: Resultado,
  p: PedidoGuardado,
  exame: ExameGuardado,
  corpo: Partial<Rascunho> & { motivo: string },
  quem: { nome: string; crmv: string | null },
) {
  antigo.status = 'RETIFICADO'
  antigo.versao += 1
  exame.resultadoId = null
  const novo = gravarRascunho(p, exame, {
    ...corpo,
    criticoManual: Boolean(corpo.criticoManual) || antigo.criticoManual,
  })
  novo.retificaId = antigo.id
  novo.motivoRetificacao = corpo.motivo.trim()
  antigo.retificadoPorId = novo.id
  return finalizar(novo, p, exame, quem)
}

export function registrarContatoDoResultado(r: Resultado, canal: Resultado['contatoCanal']) {
  if (!r.contatoRegistradoEm) {
    r.contatoRegistradoEm = agoraIso()
    r.contatoCanal = canal
    r.versao += 1
  }
  return r
}

export function liberar(r: Resultado) {
  if (!r.liberadoEm) {
    r.liberadoEm = agoraIso()
    r.versao += 1
  }
  return r
}

export function pedidoDto(p: PedidoGuardado) {
  return dto(p)
}

/* ------------------------------------------------- o histórico e a série da ficha (PJ-SIA2RA) */

/** Os finalizados vivos do paciente (o retificado sai), do mais recente: o pedido e o resultado. */
function finaisDoPaciente(pacienteId: string) {
  return PEDIDOS.filter((p) => p.pacienteId === pacienteId)
    .flatMap((p) =>
      p.exames.map((e) => ({ p, r: e.resultadoId ? RESULTADOS.get(e.resultadoId) : undefined })),
    )
    .filter((x): x is { p: PedidoGuardado; r: Resultado } => x.r?.status === 'FINAL')
    .sort((a, b) => (b.r.finalizadoEm ?? '').localeCompare(a.r.finalizadoEm ?? ''))
}

export function historicoDoPaciente(
  pacienteId: string,
  cursor: number,
  limite: number,
): PaginaDoHistorico {
  const todos = finaisDoPaciente(pacienteId)
  const itens: ItemDoHistorico[] = todos.slice(cursor, cursor + limite).map(({ p, r }) => ({
    id: r.id,
    pedidoId: p.id,
    exameNome: r.exameNome,
    grupo: p.exames.find((e) => e.id === r.exameDoPedidoId)?.grupo ?? null,
    dataDaColeta: r.dataDaColeta,
    dataDoResultado: r.dataDoResultado ?? hoje(),
    valores: r.valores.length,
    foraDaFaixa: r.valores.filter(
      (v) => v.flag && v.flag !== 'DENTRO' && v.flag !== 'SEM_REFERENCIA',
    ).length,
    temCritico: r.temCritico,
    contatoRegistrado: Boolean(r.contatoRegistradoEm),
    liberado: Boolean(r.liberadoEm),
    retificacao: Boolean(r.retificaId),
    atendimentoAnulado: false,
  }))
  const proximo = cursor + limite
  return { itens, proximoCursor: proximo < todos.length ? String(proximo) : null }
}

const PONTOS_MAX = 24

/** Cada parâmetro numérico com código, do mais antigo ao mais recente, até 24 pontos. */
export function serieDoPaciente(pacienteId: string, codigos: string[]): SerieDeExames {
  const porCodigo = new Map<string, SerieDoParametro>()
  for (const { r } of [...finaisDoPaciente(pacienteId)].reverse()) {
    for (const v of r.valores) {
      if (!v.codigo || v.valorNumero === null || v.tipoValor !== 'NUMERICO') continue
      if (codigos.length && !codigos.includes(v.codigo)) continue
      const serie = porCodigo.get(v.codigo) ?? {
        codigo: v.codigo,
        nome: v.nome,
        unidade: v.unidade,
        casas: v.casas,
        pontos: [],
        truncado: false,
      }
      serie.pontos.push({
        data: r.dataDoResultado ?? hoje(),
        valor: v.valorNumero,
        faixaMin: v.faixaMin,
        faixaMax: v.faixaMax,
        flag: v.flag,
        resultadoId: r.id,
      })
      porCodigo.set(v.codigo, serie)
    }
  }
  const parametros = [...porCodigo.values()].map((s) =>
    s.pontos.length > PONTOS_MAX
      ? { ...s, pontos: s.pontos.slice(-PONTOS_MAX), truncado: true }
      : s,
  )
  return {
    parametros: parametros.slice(0, 60),
    parametrosOmitidos: Math.max(0, parametros.length - 60),
  }
}
