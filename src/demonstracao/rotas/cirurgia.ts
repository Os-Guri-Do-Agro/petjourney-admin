/**
 * A ficha cirúrgica (guia `cirurgia-e-anestesia.md`; PJ-NHSIRS, PJ-T5R6YP e PJ-8CW620): as rotas de
 * `cirurgia-service.ts`, com as regras e os erros que a tela trata. O estado e a história da clínica
 * de exemplo (a castração do Duque em recuperação) moram em `dados/cirurgia.ts`.
 */
import type {
  Alta,
  EdicaoDaCirurgia,
  FichaAnestesica,
  Marcacao,
  NovaCirurgia,
  NovaIntercorrencia,
  NovoContato,
  NovoFarmaco,
  NovoPonto,
  PedidoDeFarmaco,
} from '@/service/parceiro/cirurgia-service'

import { paciente } from '../base/cadastro'
import {
  abrir,
  anularFarmaco,
  anularPonto,
  atualizar,
  cancelar,
  darAlta,
  gravarAnestesia,
  historico,
  lerFicha,
  liberar,
  marcar,
  passarDeFase,
  previa,
  registrarContato,
  registrarFarmaco,
  registrarIntercorrencia,
  registrarPonto,
} from '../dados/cirurgia'
import { ErroDaDemo } from '../dados/agenda-grade'
import { corpoDe, erro, ok, paginar, rota, type Pedido, type Resposta } from '../roteador'

const FICHA = '/parceiro/portal/clinica/atendimentos/:id/cirurgia'

/** Responde o que a função devolve; o erro da regra vira o erro da API. */
function responder(fazer: (pedido: Pedido, id: string) => unknown, status = 200) {
  return (pedido: Pedido): Resposta => {
    try {
      return ok(fazer(pedido, pedido.params.id ?? ''), status)
    } catch (falha) {
      if (falha instanceof ErroDaDemo) {
        return erro(falha.status, falha.codigo, falha.message, falha.extra)
      }
      throw falha
    }
  }
}

export function registrarCirurgia() {
  rota(
    'GET',
    FICHA,
    responder((_, id) => lerFicha(id)),
  )
  rota(
    'POST',
    FICHA,
    responder((p, id) => abrir(id, corpoDe<NovaCirurgia>(p)), 201),
  )
  rota(
    'PATCH',
    FICHA,
    responder((p, id) => atualizar(id, corpoDe<EdicaoDaCirurgia>(p))),
  )
  rota(
    'PUT',
    `${FICHA}/checklist/:momento/:item`,
    responder((p, id) =>
      marcar(id, p.params.momento ?? '', p.params.item ?? '', corpoDe<Marcacao>(p)),
    ),
  )
  rota(
    'POST',
    `${FICHA}/iniciar`,
    responder((p, id) => passarDeFase(id, 'iniciar', corpoDe<{ versao: number }>(p).versao)),
  )
  rota(
    'POST',
    `${FICHA}/terminar`,
    responder((p, id) => passarDeFase(id, 'terminar', corpoDe<{ versao: number }>(p).versao)),
  )
  rota(
    'POST',
    `${FICHA}/cancelar`,
    responder((p, id) => cancelar(id, corpoDe<{ versao: number; motivo: string }>(p))),
  )
  rota(
    'PUT',
    `${FICHA}/anestesia`,
    responder((p, id) => gravarAnestesia(id, corpoDe<FichaAnestesica>(p))),
  )
  rota(
    'POST',
    `${FICHA}/anestesia/farmacos/previa`,
    responder((p, id) => previa(id, corpoDe<PedidoDeFarmaco>(p))),
  )
  rota(
    'POST',
    `${FICHA}/anestesia/farmacos`,
    responder((p, id) => registrarFarmaco(id, corpoDe<NovoFarmaco>(p)), 201),
  )
  rota(
    'POST',
    `${FICHA}/anestesia/farmacos/:farmacoId/anular`,
    responder((p, id) =>
      anularFarmaco(id, p.params.farmacoId ?? '', corpoDe<{ motivo: string }>(p).motivo),
    ),
  )
  rota(
    'POST',
    `${FICHA}/monitoracao`,
    responder((p, id) => registrarPonto(id, corpoDe<NovoPonto>(p)), 201),
  )
  rota(
    'POST',
    `${FICHA}/monitoracao/:pontoId/anular`,
    responder((p, id) =>
      anularPonto(id, p.params.pontoId ?? '', corpoDe<{ motivo: string }>(p).motivo),
    ),
  )
  rota(
    'POST',
    `${FICHA}/intercorrencias`,
    responder((p, id) => registrarIntercorrencia(id, corpoDe<NovaIntercorrencia>(p)), 201),
  )
  rota(
    'POST',
    `${FICHA}/contato`,
    responder((p, id) => registrarContato(id, corpoDe<NovoContato>(p)), 201),
  )
  rota(
    'POST',
    `${FICHA}/alta`,
    responder((p, id) => darAlta(id, corpoDe<Alta>(p))),
  )
  rota(
    'POST',
    `${FICHA}/liberar`,
    responder((p, id) => liberar(id, corpoDe<{ etapa: string }>(p).etapa)),
  )

  /* O histórico do paciente nesta clínica, da mais nova, até 20 por página. */
  rota('GET', '/parceiro/portal/pacientes/:id/cirurgias', ({ params, query }) => {
    if (!paciente(params.id ?? '')) {
      return erro(404, 'PACIENTE_NAO_ENCONTRADO', 'Paciente não encontrado.')
    }
    const { itens, proximoCursor } = paginar(historico(params.id ?? ''), query, 20)
    return ok({ itens, proximoCursor })
  })
}
