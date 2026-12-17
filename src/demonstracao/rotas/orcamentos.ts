/**
 * O orçamento do tratamento (guia `orcamento-aprovado.md`, PJ-4DSDCA): a tabela de preços para montar,
 * a lista, criar, editar o rascunho, enviar (o preço congela), revisar (versão nova com os itens
 * copiados), cancelar e o PDF da versão enviada, com as regras e os erros da API.
 *
 * A clínica de exemplo começa sem orçamento: a ficha mostra o vazio e o "Novo orçamento". A tabela é
 * a de preços da Vila Madalena Pet (consulta, exames, castração, diária, analgésico e um procedimento
 * de valor a definir). A Marina é dona: troca preço e lança avulso (`precos.gerir`).
 */
import type {
  CancelarOrcamentoDto,
  CriarOrcamentoDto,
  EditarOrcamentoDto,
  ItemDaTabelaDoOrcamentoDto,
  ItemDoOrcamentoDto,
  ItemDoOrcamentoEntradaDto,
  OrcamentoDetalheDto,
  OrcamentoResumoDto,
  StatusDoOrcamento,
} from '@/service/contrato/openapi'
import { LIMITES_DO_ORCAMENTO } from '@/service/parceiro/orcamentos-service'

import { paciente } from '../base/cadastro'
import { pdfDe, type Bloco } from '../dados/prontuario-pdf'
import { agoraIso, hoje, instante, somarDias } from '../relogio'
import { arquivo, corpoDe, erro, normalizar, ok, paginar, rota } from '../roteador'

const BASE = '/parceiro/portal/clinica/orcamentos'
const L = LIMITES_DO_ORCAMENTO

/* ------------------------------------------------------------------------------- a tabela */

const TABELA: ItemDaTabelaDoOrcamentoDto[] = [
  item('demo-preco-consulta', 'SERVICO', 'Consulta clínica', 18000, false, 'demo-tipo-consulta'),
  item('demo-preco-hemograma', 'SERVICO', 'Hemograma completo', 8500),
  item('demo-preco-bioquimico', 'SERVICO', 'Perfil bioquímico (renal e hepático)', 14000),
  item('demo-preco-castracao', 'PROCEDIMENTO', 'Castração (fêmea, até 15 kg)', 95000),
  item('demo-preco-diaria', 'DIARIA_HOTEL', 'Diária de internação', 32000),
  item('demo-preco-analgesico', 'PRODUTO', 'Analgésico (5 dias)', 4500),
  item('demo-preco-a-definir', 'PROCEDIMENTO', 'Procedimento (valor a definir)', 0, true),
]

function item(
  id: string,
  tipo: ItemDaTabelaDoOrcamentoDto['tipo'],
  nome: string,
  precoCentavos: number,
  precoLivre = false,
  tipoDeAtendimentoId: string | null = null,
): ItemDaTabelaDoOrcamentoDto {
  /* A Marina é dona: com `precos.gerir`, troca o preço de qualquer item. */
  return {
    id,
    tipo,
    nome,
    codigo: null,
    unidade: 'un',
    precoCentavos,
    precoLivre,
    podeTrocarPreco: true,
    tipoDeAtendimentoId,
  }
}

/* ------------------------------------------------------------------------------- os orçamentos */

type Orcamento = Omit<
  OrcamentoDetalheDto,
  'itens' | 'versaoLida' | 'conta' | 'contaAberta' | 'usaFinanceiro'
> & {
  /** Os itens de cada versão (a enviada não muda mais). */
  versoes: Map<number, ItemDoOrcamentoDto[]>
}

const ORCAMENTOS: Orcamento[] = []
let proximoNumero = 1
let proximoItem = 1

function semAcesso() {
  return erro(403, 'OWNERSHIP_FORBIDDEN', 'Você não tem acesso a este orçamento.')
}

function acharOrcamento(id: string | undefined) {
  return ORCAMENTOS.find((o) => o.id === id) ?? null
}

/** O enviado que passou da validade sai VENCIDO (como a API calcula na leitura). */
function statusDe(o: Orcamento): StatusDoOrcamento {
  if (o.status === 'ENVIADO' && o.validadeAte && agoraIso() >= o.validadeAte) return 'VENCIDO'
  return o.status
}

function itensDe(o: Orcamento, versao = o.versao) {
  return o.versoes.get(versao) ?? []
}

function somar(itens: readonly { totalCentavos: number }[]) {
  return itens.reduce((soma, i) => soma + i.totalCentavos, 0)
}

function resumoDe(o: Orcamento): OrcamentoResumoDto {
  return {
    id: o.id,
    numero: o.numero,
    versao: o.versao,
    status: statusDe(o),
    titulo: o.titulo,
    pacienteId: o.pacienteId,
    pacienteNome: o.pacienteNome,
    totalCentavos: somar(itensDe(o)),
    validadeAte: o.validadeAte,
    enviadoEm: o.enviadoEm,
    decididoEm: o.decididoEm,
    totalAprovadoCentavos: o.totalAprovadoCentavos,
    criadoEm: o.criadoEm,
    atualizadoEm: o.atualizadoEm,
  }
}

function vista(o: Orcamento, versao = o.versao): OrcamentoDetalheDto {
  const itens = itensDe(o, versao)
  return {
    ...resumoDe(o),
    totalCentavos: somar(itens),
    versaoLida: versao,
    atendimentoId: o.atendimentoId,
    observacao: o.observacao,
    validadeDias: o.validadeDias,
    hash: o.hash,
    publicadoEm: o.publicadoEm,
    canceladoEm: o.canceladoEm,
    motivoCancelamento: o.motivoCancelamento,
    itens,
    decisoes: o.decisoes,
    conta: null,
    contaAberta: false,
    usaFinanceiro: false,
  }
}

/* ------------------------------------------------------------------------------- os itens */

type Problema = { status: number; codigo: string; mensagem: string; extra: Record<string, unknown> }

function problema(
  status: number,
  codigo: string,
  mensagem: string,
  extra: Record<string, unknown> = {},
): Problema {
  return { status, codigo, mensagem, extra }
}

function resposta(p: Problema) {
  return erro(p.status, p.codigo, p.mensagem, p.extra)
}

/** Os itens da entrada com o preço pela regra da comanda e a descrição padrão, como a API resolve. */
function resolverItens(entrada: readonly ItemDoOrcamentoEntradaDto[] | undefined) {
  if (!entrada?.length) {
    return problema(400, 'ORCAMENTO_DADOS_INVALIDOS', 'Inclua pelo menos um item no orçamento.', {
      reason: 'SEM_ITENS',
    })
  }
  if (entrada.length > L.itens) {
    return problema(409, 'ORCAMENTO_LIMITE', `O orçamento passa de ${L.itens} itens.`, {
      recurso: 'ITENS',
      limite: L.itens,
    })
  }
  const itens: ItemDoOrcamentoDto[] = []
  for (const [ordem, i] of entrada.entries()) {
    const linha = i.itemCobravelId ? TABELA.find((t) => t.id === i.itemCobravelId) : null
    if (i.itemCobravelId && !linha)
      return problema(403, 'OWNERSHIP_FORBIDDEN', 'Item não encontrado.')
    if (!linha && i.precoUnitarioCentavos === undefined) {
      return problema(400, 'ORCAMENTO_DADOS_INVALIDOS', 'Informe o preço do item fora da tabela.', {
        reason: 'SEM_PRECO',
        ordem,
      })
    }
    const preco = i.precoUnitarioCentavos ?? linha?.precoCentavos ?? 0
    const descricao = (i.descricao ?? linha?.nome ?? '').trim()
    if (!descricao) {
      return problema(400, 'ORCAMENTO_DADOS_INVALIDOS', 'Escreva a descrição do item.', {
        reason: 'SEM_DESCRICAO',
        ordem,
      })
    }
    const total = i.quantidade * preco
    if (total > L.totalCentavos) {
      return problema(400, 'ORCAMENTO_DADOS_INVALIDOS', 'O valor do item passa do limite.', {
        reason: 'ITEM_ACIMA',
        ordem,
      })
    }
    itens.push({
      id: `demo-item-orcamento-${proximoItem++}`,
      ordem,
      fase: i.fase,
      dataSugerida: i.dataSugerida ?? null,
      kind: i.kind,
      itemCobravelId: linha?.id ?? null,
      exameId: i.exameId ?? null,
      tipoDeAtendimentoId: i.tipoDeAtendimentoId ?? null,
      descricao,
      quantidade: i.quantidade,
      precoUnitarioCentavos: preco,
      precoDaTabela: Boolean(linha) && preco === linha?.precoCentavos,
      totalCentavos: total,
      obrigatorio: i.obrigatorio ?? false,
      decisao: null,
    })
  }
  if (somar(itens) > L.totalCentavos) {
    return problema(400, 'ORCAMENTO_DADOS_INVALIDOS', 'O total do orçamento passa do limite.', {
      reason: 'TOTAL_ACIMA',
    })
  }
  return itens
}

function statusInvalido(o: Orcamento, acao: string) {
  return erro(
    409,
    'ORCAMENTO_STATUS_INVALIDO',
    'Esta ação não vale para o orçamento nesta situação.',
    {
      status: statusDe(o),
      acao,
    },
  )
}

function mudou(o: Orcamento) {
  o.atualizadoEm = agoraIso()
}

/* ------------------------------------------------------------------------------- o PDF */

function reais(centavos: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
    centavos / 100,
  )
}

function folhaDo(o: Orcamento) {
  const itens = itensDe(o)
  const blocos: Bloco[] = [
    { tipo: 'campo', rotulo: 'Paciente', texto: o.pacienteNome },
    { tipo: 'campo', rotulo: 'Versão', texto: String(o.versao) },
    ...(o.validadeAte
      ? [
          {
            tipo: 'campo' as const,
            rotulo: 'Vale até',
            texto: somarDias(o.validadeAte.slice(0, 10), -1),
          },
        ]
      : []),
    { tipo: 'linha' },
    ...itens.map((i) => ({
      tipo: 'texto' as const,
      texto: `${i.descricao}${i.obrigatorio ? ' (necessário)' : ''}: ${i.quantidade} x ${reais(i.precoUnitarioCentavos)} = ${reais(i.totalCentavos)}`,
    })),
    { tipo: 'linha' },
    { tipo: 'campo', rotulo: 'Total', texto: reais(somar(itens)) },
    ...(o.observacao ? [{ tipo: 'texto' as const, texto: o.observacao }] : []),
  ]
  return {
    titulo: o.titulo ?? `Orçamento Nº ${o.numero}`,
    blocos,
    rodape: `Sem valor fiscal. Resumo: ${(o.hash ?? '').slice(0, 16)}`,
  }
}

/* ------------------------------------------------------------------------------- as rotas */

export function registrarOrcamentos() {
  rota('GET', `${BASE}/tabela`, ({ query }) => {
    const busca = normalizar(query.get('q'))
    const tipo = query.get('tipo')
    const itens = TABELA.filter(
      (t) => (!busca || normalizar(t.nome).includes(busca)) && (!tipo || t.tipo === tipo),
    )
    return ok({ itens, podeLancarAvulso: true })
  })

  rota('GET', BASE, ({ query }) => {
    const status = query.get('status')
    const pacienteId = query.get('pacienteId')
    const lista = ORCAMENTOS.filter(
      (o) => (!pacienteId || o.pacienteId === pacienteId) && (!status || statusDe(o) === status),
    )
      .sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm))
      .map(resumoDe)
    return ok(paginar(lista, query, 50))
  })

  rota('GET', '/parceiro/portal/pacientes/:id/orcamentos', ({ params }) => {
    const lista = ORCAMENTOS.filter((o) => o.pacienteId === params.id)
      .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))
      .map(resumoDe)
    return ok({ itens: lista.slice(0, 100), cortado: lista.length > 100 })
  })

  rota('POST', BASE, (pedido) => {
    const corpo = corpoDe<CriarOrcamentoDto>(pedido)
    const pet = corpo.pacienteId ? paciente(corpo.pacienteId) : null
    if (!pet) return semAcesso()
    if (!pet.ativo) {
      return erro(409, 'ORCAMENTO_PACIENTE_INDISPONIVEL', 'O paciente não está ativo.', {
        reason: 'INATIVO',
      })
    }
    const itens = resolverItens(corpo.itens)
    if (!Array.isArray(itens)) return resposta(itens)
    const agoraNaClinica = agoraIso()
    const novo: Orcamento = {
      id: `demo-orcamento-${proximoNumero}`,
      numero: proximoNumero++,
      versao: 1,
      status: 'RASCUNHO',
      titulo: corpo.titulo?.trim() || null,
      pacienteId: pet.id,
      pacienteNome: pet.nome,
      totalCentavos: somar(itens),
      validadeAte: null,
      enviadoEm: null,
      decididoEm: null,
      totalAprovadoCentavos: null,
      criadoEm: agoraNaClinica,
      atualizadoEm: agoraNaClinica,
      atendimentoId: corpo.atendimentoId ?? null,
      observacao: corpo.observacao?.trim() || null,
      validadeDias: corpo.validadeDias ?? L.validadePadrao,
      hash: null,
      publicadoEm: null,
      canceladoEm: null,
      motivoCancelamento: null,
      decisoes: [],
      versoes: new Map([[1, itens]]),
    }
    ORCAMENTOS.push(novo)
    return ok(vista(novo), 201)
  })

  rota('GET', `${BASE}/:id`, ({ params, query }) => {
    const o = acharOrcamento(params.id)
    if (!o) return semAcesso()
    const versao = Number(query.get('versao') ?? o.versao) || o.versao
    if (!o.versoes.has(versao)) {
      return erro(400, 'ORCAMENTO_DADOS_INVALIDOS', 'Esta versão não existe.', {
        reason: 'VERSAO_INEXISTENTE',
      })
    }
    return ok(vista(o, versao))
  })

  rota('PATCH', `${BASE}/:id`, (pedido) => {
    const o = acharOrcamento(pedido.params.id)
    if (!o) return semAcesso()
    if (statusDe(o) !== 'RASCUNHO') return statusInvalido(o, 'EDITAR')
    const corpo = corpoDe<EditarOrcamentoDto>(pedido)
    if (corpo.itens) {
      const itens = resolverItens(corpo.itens)
      if (!Array.isArray(itens)) return resposta(itens)
      o.versoes.set(o.versao, itens)
    }
    if (corpo.titulo !== undefined) o.titulo = corpo.titulo?.trim() || null
    if (corpo.observacao !== undefined) o.observacao = corpo.observacao?.trim() || null
    if (corpo.atendimentoId !== undefined) o.atendimentoId = corpo.atendimentoId
    if (corpo.validadeDias !== undefined) o.validadeDias = corpo.validadeDias
    mudou(o)
    return ok(vista(o))
  })

  rota('POST', `${BASE}/:id/enviar`, ({ params }) => {
    const o = acharOrcamento(params.id)
    if (!o) return semAcesso()
    if (statusDe(o) !== 'RASCUNHO') return statusInvalido(o, 'ENVIAR')
    const itens = itensDe(o)
    if (!itens.length) {
      return erro(400, 'ORCAMENTO_DADOS_INVALIDOS', 'Inclua pelo menos um item no orçamento.', {
        reason: 'SEM_ITENS',
      })
    }
    /* O preço da tabela congela agora. */
    for (const i of itens) {
      const linha = i.itemCobravelId ? TABELA.find((t) => t.id === i.itemCobravelId) : null
      if (linha && i.precoDaTabela) {
        i.precoUnitarioCentavos = linha.precoCentavos
        i.totalCentavos = i.quantidade * linha.precoCentavos
      }
    }
    const enviadoEm = agoraIso()
    o.status = 'ENVIADO'
    o.enviadoEm = enviadoEm
    o.publicadoEm ??= enviadoEm
    o.validadeAte = instante(somarDias(hoje(), o.validadeDias + 1), '00:00')
    o.hash = `demo${o.id}v${o.versao}`.padEnd(64, '0')
    mudou(o)
    /* O responsável da demonstração usa o app quando o pet está ligado a ele. */
    const noApp = Boolean(paciente(o.pacienteId)?.noApp)
    return ok({ ...vista(o), responsavelNoApp: noApp })
  })

  rota('POST', `${BASE}/:id/revisar`, ({ params }) => {
    const o = acharOrcamento(params.id)
    if (!o) return semAcesso()
    const status = statusDe(o)
    if (status === 'APROVADO' || status === 'APROVADO_PARCIAL') {
      return erro(409, 'ORCAMENTO_JA_RESPONDIDO', 'O responsável já respondeu este orçamento.', {
        status,
      })
    }
    if (status !== 'ENVIADO' && status !== 'VENCIDO' && status !== 'RECUSADO') {
      return statusInvalido(o, 'REVISAR')
    }
    if (o.versao >= 20) {
      return erro(409, 'ORCAMENTO_LIMITE', 'O orçamento chegou a 20 versões: faça um novo.', {
        recurso: 'VERSOES',
        limite: 20,
      })
    }
    const copia = itensDe(o).map((i) => ({
      ...i,
      id: `demo-item-orcamento-${proximoItem++}`,
      decisao: null,
    }))
    o.versao += 1
    o.versoes.set(o.versao, copia)
    o.status = 'RASCUNHO'
    o.enviadoEm = null
    o.validadeAte = null
    o.hash = null
    o.decididoEm = null
    o.totalAprovadoCentavos = null
    mudou(o)
    return ok(vista(o))
  })

  rota('POST', `${BASE}/:id/cancelar`, (pedido) => {
    const o = acharOrcamento(pedido.params.id)
    if (!o) return semAcesso()
    const status = statusDe(o)
    if (status === 'CANCELADO' || status === 'RECUSADO') return statusInvalido(o, 'CANCELAR')
    const motivo = corpoDe<CancelarOrcamentoDto>(pedido).motivo?.trim() ?? ''
    const pedeMotivo = Boolean(o.publicadoEm)
    if (
      (pedeMotivo || motivo) &&
      ([...motivo].length < L.motivoMin || [...motivo].length > L.motivoMax)
    ) {
      return erro(400, 'ORCAMENTO_DADOS_INVALIDOS', 'Escreva o motivo do cancelamento.', {
        reason: 'MOTIVO_OBRIGATORIO',
      })
    }
    o.status = 'CANCELADO'
    o.canceladoEm = agoraIso()
    o.motivoCancelamento = motivo || null
    mudou(o)
    return ok(vista(o))
  })

  rota('GET', `${BASE}/:id/pdf`, ({ params }) => {
    const o = acharOrcamento(params.id)
    if (!o) return semAcesso()
    if (!o.enviadoEm) return statusInvalido(o, 'PDF')
    return arquivo(new Blob([pdfDe(folhaDo(o)) as BlobPart], { type: 'application/pdf' }))
  })
}
