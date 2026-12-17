/**
 * Os exames estruturados na demonstração (PJ-P5V8I0; guia `exames-estruturados.md`, "Portal:
 * rotas"): os parâmetros com a faixa do paciente, pedir exames no atendimento (com a
 * `Idempotency-Key`), a fila da clínica, a coleta, o cancelamento e o rascunho do resultado.
 */
import type {
  Contato,
  Finalizacao,
  Liberacao,
  NovoPedido,
  Rascunho,
  Retificacao,
  StatusDoPedido,
} from '@/service/parceiro/exames-service'

import { paciente } from '../base/cadastro'
import { PROFISSIONAIS } from '../base/clinica'
import { nomeDoProfissional } from '../dados/agenda-grade'
import {
  cancelar,
  criarPedido,
  exameDoPedido,
  finalizar,
  gravarRascunho,
  historicoDoPaciente,
  liberar,
  onde,
  parametrosParaOPaciente,
  pedido,
  pedidoDto,
  pedidosDaClinica,
  pedidosDoAtendimento,
  problemaDoRascunho,
  registrarColeta,
  registrarContatoDoResultado,
  resultado,
  resultadoAtual,
  retificar,
  serieDoPaciente,
  temResultadoFinal,
} from '../dados/exames'
import { registroDoAtendimento } from '../dados/prontuario'
import { corpoDe, erro, ok, rota } from '../roteador'

const CLINICA = '/parceiro/portal/clinica'

const PEDIDO_NAO_ENCONTRADO = () =>
  erro(404, 'EXAME_PEDIDO_NAO_ENCONTRADO', 'Pedido de exame não encontrado.')
const PEDIDO_CANCELADO = () =>
  erro(409, 'EXAME_PEDIDO_CANCELADO', 'Este pedido foi cancelado: não recebe coleta nem resultado.')

export function registrarExames() {
  rota('GET', `${CLINICA}/catalogos/exames/:exameId/parametros`, ({ params, query }) =>
    ok(parametrosParaOPaciente(params.exameId ?? '', query.get('pacienteId') ?? '')),
  )

  rota('GET', `${CLINICA}/atendimentos/:id/pedidos-de-exame`, ({ params }) =>
    ok({ itens: pedidosDoAtendimento(params.id ?? '') }),
  )

  rota('POST', `${CLINICA}/atendimentos/:id/pedidos-de-exame`, (pedidoHttp) => {
    const r = registroDoAtendimento(pedidoHttp.params.id ?? '')
    if (!r) return erro(404, 'ATENDIMENTO_NAO_ENCONTRADO', 'Atendimento não encontrado.')
    if (r.status === 'ANULADO') {
      return erro(
        409,
        'ATENDIMENTO_ANULADO',
        'O atendimento foi anulado: não recebe pedido de exame.',
      )
    }
    const corpo = corpoDe<NovoPedido>(pedidoHttp)
    const exames = corpo.exames ?? []
    if (!exames.length) return erro(400, 'VALIDACAO', 'Escolha ao menos um exame.')
    if (exames.length > 20) {
      return erro(400, 'EXAME_ITENS_DEMAIS', 'Um pedido leva até 20 exames.', { limite: 20 })
    }
    const novo = criarPedido(
      {
        atendimentoId: r.id,
        pacienteId: r.pacienteId,
        pacienteNome: paciente(r.pacienteId)?.nome ?? '',
        solicitadoPor: nomeDoProfissional(r.profissionalId) || null,
        exames,
        urgente: corpo.urgente,
        indicacao: corpo.indicacao,
        laboratorio: corpo.laboratorio,
        gerarDocumento: corpo.gerarDocumento,
      },
      pedidoHttp.headers.get('Idempotency-Key'),
    )
    /* No rascunho, o pedido sobe a versão do atendimento (como a API). */
    if (r.status === 'RASCUNHO') r.versao += 1
    return ok(novo, 201)
  })

  rota('GET', `${CLINICA}/pedidos-de-exame`, ({ query }) =>
    ok(
      pedidosDaClinica(
        (query.get('status') as StatusDoPedido | null) || null,
        Number(query.get('cursor')) || 0,
        Math.min(Number(query.get('limit')) || 20, 50),
      ),
    ),
  )

  rota('POST', `${CLINICA}/pedidos-de-exame/:id/coleta`, (pedidoHttp) => {
    const p = pedido(pedidoHttp.params.id ?? '')
    if (!p) return PEDIDO_NAO_ENCONTRADO()
    if (p.status === 'CANCELADO') return PEDIDO_CANCELADO()
    const { coletadoEm } = corpoDe<{ coletadoEm: string }>(pedidoHttp)
    return ok(registrarColeta(p, coletadoEm ?? null))
  })

  rota('POST', `${CLINICA}/pedidos-de-exame/:id/cancelar`, (pedidoHttp) => {
    const p = pedido(pedidoHttp.params.id ?? '')
    if (!p) return PEDIDO_NAO_ENCONTRADO()
    if (p.status === 'CANCELADO') return PEDIDO_CANCELADO()
    if (temResultadoFinal(p)) {
      return erro(
        409,
        'EXAME_PEDIDO_COM_RESULTADO',
        'O pedido já tem resultado finalizado e não se cancela.',
      )
    }
    const { motivo } = corpoDe<{ motivo: string }>(pedidoHttp)
    if (!motivo || motivo.trim().length < 5) {
      return erro(400, 'VALIDACAO', 'Escreva o motivo, com ao menos 5 letras.')
    }
    return ok(cancelar(p, motivo))
  })

  rota('PUT', `${CLINICA}/exames-do-pedido/:id/resultado`, (pedidoHttp) => {
    const achado = exameDoPedido(pedidoHttp.params.id ?? '')
    if (!achado) return erro(404, 'EXAME_DO_PEDIDO_NAO_ENCONTRADO', 'Exame não encontrado.')
    const { pedido: p, exame } = achado
    if (p.status === 'CANCELADO') return PEDIDO_CANCELADO()
    const atual = resultadoAtual(exame)
    if (atual && atual.status !== 'RASCUNHO') {
      return erro(
        409,
        'EXAME_RESULTADO_IMUTAVEL',
        'O resultado finalizado não se edita: retifique.',
      )
    }
    const corpo = corpoDe<Rascunho>(pedidoHttp)
    const versaoAtual = atual?.versao ?? 0
    if (corpo.versao !== versaoAtual) {
      return erro(
        409,
        'EXAME_RESULTADO_ALTERADO',
        'O resultado foi alterado em outro lugar. Confira e salve de novo.',
        { versaoAtual },
      )
    }
    if ((corpo.valores?.length ?? 0) > 60) {
      return erro(400, 'EXAME_VALORES_DEMAIS', 'Um resultado leva até 60 valores.', { limite: 60 })
    }
    const problema = problemaDoRascunho(corpo, exame.exameId)
    if (problema) {
      const [reason, campo, mensagem] = problema
      return erro(400, 'EXAME_RESULTADO_INVALIDO', mensagem, { reason, campo })
    }
    return ok(gravarRascunho(p, exame, corpo))
  })

  rota('GET', `${CLINICA}/resultados/:id`, ({ params }) => {
    const r = resultado(params.id ?? '')
    return r
      ? ok(r)
      : erro(404, 'EXAME_RESULTADO_NAO_ENCONTRADO', 'Resultado de exame não encontrado.')
  })

  /* PJ-9SZOMI: o pedido, finalizar, retificar, contato e liberar. */

  rota('GET', `${CLINICA}/pedidos-de-exame/:id`, ({ params }) => {
    const p = pedido(params.id ?? '')
    return p ? ok(pedidoDto(p)) : PEDIDO_NAO_ENCONTRADO()
  })

  rota('POST', `${CLINICA}/resultados/:id/finalizar`, (pedidoHttp) => {
    const achado = onde(pedidoHttp.params.id ?? '')
    if (!achado) return RESULTADO_NAO_ENCONTRADO()
    const { resultado: r, pedido: p, exame } = achado
    if (p.status === 'CANCELADO') return PEDIDO_CANCELADO()
    if (r.status !== 'RASCUNHO') return IMUTAVEL()
    const { versao } = corpoDe<Finalizacao>(pedidoHttp)
    if (versao !== r.versao) return ALTERADO(r.versao)
    if (!r.valores.length && !r.interpretacao && !r.laudoId) {
      return erro(400, 'EXAME_RESULTADO_INVALIDO', 'Digite ao menos um valor antes de finalizar.', {
        reason: 'SEM_CONTEUDO',
        campo: 'valores',
      })
    }
    return ok(finalizar(r, p, exame, quemAssina()))
  })

  rota('POST', `${CLINICA}/resultados/:id/retificar`, (pedidoHttp) => {
    const achado = onde(pedidoHttp.params.id ?? '')
    if (!achado) return RESULTADO_NAO_ENCONTRADO()
    const { resultado: r, pedido: p, exame } = achado
    if (r.status === 'RASCUNHO') return NAO_FINAL()
    const corpo = corpoDe<Retificacao>(pedidoHttp)
    if (r.status === 'RETIFICADO' || corpo.versao !== r.versao) return ALTERADO(r.versao)
    if (!corpo.motivo || corpo.motivo.trim().length < 5) {
      return erro(400, 'VALIDACAO', 'Escreva o motivo da retificação, com ao menos 5 letras.')
    }
    const problema = problemaDoRascunho(corpo, exame.exameId)
    if (problema) {
      const [reason, campo, mensagem] = problema
      return erro(400, 'EXAME_RESULTADO_INVALIDO', mensagem, { reason, campo })
    }
    return ok(retificar(r, p, exame, { ...corpo, motivo: corpo.motivo }, quemAssina()))
  })

  rota('POST', `${CLINICA}/resultados/:id/contato`, (pedidoHttp) => {
    const r = resultado(pedidoHttp.params.id ?? '')
    if (!r) return RESULTADO_NAO_ENCONTRADO()
    if (r.status === 'RASCUNHO') return NAO_FINAL()
    if (r.status === 'RETIFICADO') return IMUTAVEL()
    const { canal, versao } = corpoDe<Contato>(pedidoHttp)
    if (r.contatoRegistradoEm) return ok(r)
    if (versao !== r.versao) return ALTERADO(r.versao)
    return ok(registrarContatoDoResultado(r, canal ?? null))
  })

  rota('POST', `${CLINICA}/resultados/:id/liberar`, (pedidoHttp) => {
    const r = resultado(pedidoHttp.params.id ?? '')
    if (!r) return RESULTADO_NAO_ENCONTRADO()
    if (r.status === 'RASCUNHO') return NAO_FINAL()
    if (r.status === 'RETIFICADO') return IMUTAVEL()
    if (r.liberadoEm) return ok(r)
    const { versao } = corpoDe<Liberacao>(pedidoHttp)
    if (versao !== r.versao) return ALTERADO(r.versao)
    if (r.temCritico && !r.contatoRegistradoEm) {
      return erro(
        409,
        'EXAME_CRITICO_SEM_CONTATO',
        'Resultado crítico: registre o contato com o responsável antes de liberar.',
      )
    }
    return ok(liberar(r))
  })

  /* PJ-SIA2RA: o histórico e a série do paciente, na ficha. */

  rota('GET', '/parceiro/portal/pacientes/:id/exames', ({ params, query }) =>
    ok(
      historicoDoPaciente(
        params.id ?? '',
        Number(query.get('cursor')) || 0,
        Math.min(Number(query.get('limit')) || 20, 50),
      ),
    ),
  )

  rota('GET', '/parceiro/portal/pacientes/:id/exames/serie', ({ params, query }) =>
    ok(serieDoPaciente(params.id ?? '', (query.get('parametro') ?? '').split(',').filter(Boolean))),
  )
}

const RESULTADO_NAO_ENCONTRADO = () =>
  erro(404, 'EXAME_RESULTADO_NAO_ENCONTRADO', 'Resultado de exame não encontrado.')
const IMUTAVEL = () =>
  erro(409, 'EXAME_RESULTADO_IMUTAVEL', 'O resultado finalizado não se edita: retifique.')
const NAO_FINAL = () => erro(409, 'EXAME_RESULTADO_NAO_FINAL', 'Finalize o resultado antes.')
const ALTERADO = (versaoAtual: number) =>
  erro(
    409,
    'EXAME_RESULTADO_ALTERADO',
    'O resultado foi alterado em outro lugar. Confira e tente de novo.',
    { versaoAtual },
  )

/** Quem assina na demonstração: a dona da conta, veterinária da casa. */
function quemAssina() {
  const eu = PROFISSIONAIS.find((p) => p.id === 'demo-prof-marina')
  return {
    nome: eu?.nome ?? nomeDoProfissional('demo-prof-marina'),
    crmv: eu ? `${eu.registro}-${eu.uf}` : null,
  }
}
