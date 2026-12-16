/**
 * Os exames estruturados na demonstração (PJ-P5V8I0; guia `exames-estruturados.md`, "Portal:
 * rotas"): os parâmetros com a faixa do paciente, pedir exames no atendimento (com a
 * `Idempotency-Key`), a fila da clínica, a coleta, o cancelamento e o rascunho do resultado.
 */
import type { NovoPedido, Rascunho, StatusDoPedido } from '@/service/parceiro/exames-service'

import { paciente } from '../base/cadastro'
import { nomeDoProfissional } from '../dados/agenda-grade'
import {
  cancelar,
  criarPedido,
  exameDoPedido,
  gravarRascunho,
  parametrosParaOPaciente,
  pedido,
  pedidosDaClinica,
  pedidosDoAtendimento,
  problemaDoRascunho,
  registrarColeta,
  resultado,
  resultadoAtual,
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
}
