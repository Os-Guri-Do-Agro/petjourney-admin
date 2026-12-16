/**
 * As telas numa resposta (guia `bff-telas.md`, dezembro de 2026): a demonstração responde as rotas
 * novas para as telas continuarem abrindo nela.
 *
 * Cada tela é montada das rotas de sempre da própria demonstração, lidas por dentro: os dados são os
 * mesmos que as telas viam pedido a pedido, e o que mudar numa rota (marcar, cancelar) aparece na
 * tela. A rota de sempre que der erro devolve o mesmo erro (no dia) ou deixa a parte `ok: false`.
 *
 * - Painel do hotel (`telas/painel`, PJ-LJEOMH): a clínica da demonstração não tem o Hotel (o
 *   módulo vem fora da categoria em `base/clinica.ts`), e a API responde 403 `MODULO_INATIVO` a quem
 *   não tem o módulo. O portal nem abre o painel sem o módulo (`rotas-dos-modulos.ts`).
 * - Agenda do dia (`telas/agenda`, PJ-WJZDAI): o dia, os tipos, as salas, quem atende e a política.
 *   A demonstração não tem o financeiro integrado: as contas vêm todas sem conta, e a coluna não
 *   aparece (como antes, quando o lote de contas não tinha resposta).
 */
import type { TelaDaAgendaDto } from '@/service/contrato/openapi'
import type { Politica, Sala, TipoDeAtendimento } from '@/service/parceiro/agenda-config-service'
import type { AgendaDoDia } from '@/service/parceiro/agenda-service'
import type { Profissional } from '@/service/parceiro/profissionais-service'

import { cru, despachar, erro, ok, rota } from '../roteador'

const CLINICA = '/parceiro/portal/clinica'

type Lido = { status: number; corpo: unknown }

/** Uma rota de sempre da demonstração, pedida por dentro. */
async function lerPorDentro(caminho: string): Promise<Lido> {
  const resposta = await despachar(caminho, { method: 'GET' })
  const corpo = resposta.status === 204 ? null : await resposta.json().catch(() => null)
  return { status: resposta.status, corpo }
}

function dadosDe<T>(lido: Lido) {
  return (lido.corpo as { data: T }).data
}

export function registrarTelas() {
  rota('GET', '/parceiro/portal/hotel/telas/painel', () =>
    erro(403, 'MODULO_INATIVO', 'Este módulo não está ativo para o seu estabelecimento.', {
      reason: 'SEM_MODULO',
    }),
  )

  rota('GET', `${CLINICA}/telas/agenda`, async ({ query }) => {
    const busca = new URLSearchParams()
    if (query.get('data')) busca.set('data', query.get('data') as string)
    busca.set('agrupar', query.get('agrupar') === 'SALA' ? 'SALA' : 'PROFISSIONAL')

    const lidos = await Promise.all([
      lerPorDentro(`${CLINICA}/agenda/dia?${busca}`),
      lerPorDentro(`${CLINICA}/tipos-de-atendimento`),
      lerPorDentro(`${CLINICA}/salas`),
      lerPorDentro('/parceiro/portal/profissionais?ativo=true&atendeNaAgenda=true'),
      lerPorDentro(`${CLINICA}/politica`),
    ])
    const falha = lidos.find((lido) => lido.status >= 400)
    if (falha) return cru(falha.status, falha.corpo)

    const [dia, tipos, salas, equipe, politica] = lidos as [Lido, Lido, Lido, Lido, Lido]
    const doDia = dadosDe<AgendaDoDia>(dia)
    const numeros = dadosDe<Politica>(politica)
    const atendimentos = [
      ...new Set(
        doDia.agendamentos
          .map((agendamento) => agendamento.atendimentoId)
          .filter((id): id is string => Boolean(id)),
      ),
    ]

    return ok<TelaDaAgendaDto>({
      dia: doDia,
      tipos: dadosDe<TipoDeAtendimento[]>(tipos),
      salas: dadosDe<Sala[]>(salas),
      equipe: dadosDe<Profissional[]>(equipe).map((pessoa) => ({
        id: pessoa.id,
        nome: pessoa.nome,
        usuarioId: pessoa.usuarioId ?? null,
      })),
      politica: {
        granularidadeMinutos: numeros.granularidadeMinutos,
        cancelarAteHorasAntes: numeros.cancelarAteHorasAntes,
        reservaMinutos: numeros.reservaMinutos,
        preConsultaAbreHorasAntes: numeros.preConsultaAbreHorasAntes,
        ofertaDeVagaMinutos: numeros.ofertaDeVagaMinutos,
        confirmacaoAbreHorasAntes: numeros.confirmacaoAbreHorasAntes,
      },
      contas: {
        ok: true,
        dados: {
          atendimentos: atendimentos.map((origemId) => ({ origemId, conta: null })),
          reservas: [],
        },
      },
      semPermissao: [],
    })
  })
}
