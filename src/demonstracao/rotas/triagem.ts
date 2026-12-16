/**
 * A triagem na demonstração (guia `triagem.md`): ler a triagem de um horário e o registro da
 * recepção (a queixa, o sinal e o "chamar de novo"). Os dados moram em `dados/triagem.ts`; a chegada
 * com a triagem é a rota da agenda (`rotas/agenda.ts`).
 */
import type { RegistroDaTriagem, Triagem } from '@/service/parceiro/triagem-service'

import { ErroDaDemo, exigirAgendamento } from '../dados/agenda-grade'
import { registrarTriagem, triagemDto } from '../dados/triagem'
import { corpoDe, erro, ok, rota, type Manipulador, type Metodo } from '../roteador'

const CLINICA = '/parceiro/portal/clinica'

function registrar(metodo: Metodo, padrao: string, manipulador: Manipulador) {
  rota(metodo, padrao, async (pedido) => {
    try {
      return await manipulador(pedido)
    } catch (falha) {
      if (falha instanceof ErroDaDemo) {
        return erro(falha.status, falha.codigo, falha.message, falha.extra)
      }
      throw falha
    }
  })
}

export function registrarTriagemDaDemo() {
  registrar('GET', `${CLINICA}/agendamentos/:id/triagem`, ({ params }) =>
    ok<Triagem>(triagemDto(exigirAgendamento(params.id ?? ''))),
  )

  registrar('PUT', `${CLINICA}/agendamentos/:id/triagem/registro`, (pedido) =>
    ok<Triagem>(
      registrarTriagem(
        exigirAgendamento(pedido.params.id ?? ''),
        corpoDe<RegistroDaTriagem>(pedido),
      ),
    ),
  )
}
