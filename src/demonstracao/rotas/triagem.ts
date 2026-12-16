/**
 * A triagem na demonstração (guia `triagem.md`): ler a triagem de um horário, o registro da
 * recepção (a queixa, o sinal e o "chamar de novo"), a escala, a cor e o histórico das cores. Os dados
 * moram em `dados/triagem.ts`; a chegada com a triagem é a rota da agenda (`rotas/agenda.ts`), e a
 * sala de espera na ordem da fila é o Meu dia (`rotas/paineis.ts`). A emergência avulsa (PJ-0S45CJ)
 * mora em `dados/triagem-emergencia.ts`.
 */
import type {
  ClassificacaoDaTriagem,
  EmergenciaAvulsa,
  EmergenciaCriada,
  EscalaDaTriagem,
  HistoricoDaTriagem,
  RegistroDaTriagem,
  Triagem,
} from '@/service/parceiro/triagem-service'

import { ErroDaDemo, exigirAgendamento } from '../dados/agenda-grade'
import {
  classificarTriagem,
  ESCALA,
  historicoDaTriagem,
  registrarTriagem,
  triagemDto,
} from '../dados/triagem'
import { abrirEmergenciaDaDemo } from '../dados/triagem-emergencia'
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

  registrar('GET', `${CLINICA}/triagem/escala`, () => ok<EscalaDaTriagem>(ESCALA))

  registrar('PUT', `${CLINICA}/agendamentos/:id/triagem/classificacao`, (pedido) =>
    ok<Triagem>(
      classificarTriagem(
        exigirAgendamento(pedido.params.id ?? ''),
        corpoDe<ClassificacaoDaTriagem>(pedido),
      ),
    ),
  )

  registrar('GET', `${CLINICA}/agendamentos/:id/triagem/historico`, ({ params }) =>
    ok<HistoricoDaTriagem>(historicoDaTriagem(exigirAgendamento(params.id ?? ''))),
  )

  registrar('POST', `${CLINICA}/triagem/emergencias`, (pedido) => {
    const { criada, repetida } = abrirEmergenciaDaDemo(
      corpoDe<EmergenciaAvulsa>(pedido),
      pedido.headers.get('Idempotency-Key'),
    )
    return ok<EmergenciaCriada>(criada, repetida ? 200 : 201)
  })
}
