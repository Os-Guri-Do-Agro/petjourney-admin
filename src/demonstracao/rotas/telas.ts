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
 * - Ficha do paciente (`telas/ficha`, PJ-M22BEZ): o paciente e as partes. O 403 da leitura do app
 *   vira `NAO_LIBERADO`; o resumo dos documentos só sai com o vínculo e a chave `documentos`, como
 *   na API; a rota que falhar deixa a parte `ok: false` (o cartão lê sozinho, como antes).
 */
import type { TelaDaAgendaDto, TelaDaFichaDto } from '@/service/contrato/openapi'
import type { Politica, Sala, TipoDeAtendimento } from '@/service/parceiro/agenda-config-service'
import type { AgendaDoDia } from '@/service/parceiro/agenda-service'
import type { Paciente } from '@/service/parceiro/pacientes-service'
import type { Profissional } from '@/service/parceiro/profissionais-service'
import type { Vinculo } from '@/service/parceiro/vinculo-service'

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

type Parte<T> = { ok: true; dados: T } | { ok: false; motivo: 'FALHOU' | 'NAO_LIBERADO' }

/** A parte de uma rota de sempre: o 403 da leitura do app é "não liberado"; o resto, "falhou". */
function parteDe<T>(lido: Lido, comNaoLiberado = false): Parte<T> {
  if (lido.status < 400) return { ok: true, dados: dadosDe<T>(lido) }
  return { ok: false, motivo: comNaoLiberado && lido.status === 403 ? 'NAO_LIBERADO' : 'FALHOU' }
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

  rota('GET', `${CLINICA}/telas/ficha/:pacienteId`, async ({ params }) => {
    const id = encodeURIComponent(params.pacienteId ?? '')
    const doPaciente = `/parceiro/portal/pacientes/${id}`
    const lidoOPaciente = await lerPorDentro(doPaciente)
    if (lidoOPaciente.status >= 400) return cru(lidoOPaciente.status, lidoOPaciente.corpo)
    const paciente = dadosDe<Paciente>(lidoOPaciente)

    const [
      vinculo,
      propostas,
      correcoes,
      plano,
      historico,
      resumo,
      linha,
      tratamentos,
      documentos,
    ] = await Promise.all([
      lerPorDentro(`${doPaciente}/vinculo`),
      lerPorDentro(
        `/parceiro/portal/clientes/${encodeURIComponent(paciente.cliente.id)}/propostas-de-vinculo`,
      ),
      lerPorDentro('/parceiro/portal/pedidos-de-correcao'),
      lerPorDentro(`${doPaciente}/vacinas/plano`),
      lerPorDentro(`${doPaciente}/vacinas`),
      lerPorDentro(`${doPaciente}/resumo`),
      lerPorDentro(`${doPaciente}/linha-do-tempo?limit=20`),
      lerPorDentro(`${doPaciente}/tratamentos`),
      lerPorDentro(`${CLINICA}/pacientes/${id}/documentos?limit=20`),
    ])

    const oVinculo = vinculo.status < 400 ? dadosDe<Vinculo | null>(vinculo) : null
    const documentosLiberados = Boolean(oVinculo?.consentimento.documentos)
    const resumoDosDocumentos = documentosLiberados
      ? parteDe(await lerPorDentro(`${doPaciente}/app/resumo-documentos`), true)
      : ({ ok: false, motivo: 'NAO_LIBERADO' } as const)

    return ok({
      paciente,
      partes: {
        vinculo:
          vinculo.status < 400 && propostas.status < 400
            ? {
                ok: true,
                dados: {
                  vinculo: oVinculo,
                  propostas: dadosDe(propostas),
                  correcoes: correcoes.status < 400 ? dadosDe(correcoes) : [],
                },
              }
            : { ok: false, motivo: 'FALHOU' },
        vacinas:
          plano.status < 400 && historico.status < 400
            ? { ok: true, dados: { plano: dadosDe(plano), historico: dadosDe(historico) } }
            : { ok: false, motivo: 'FALHOU' },
        resumoDoApp: parteDe(resumo, true),
        resumoDosDocumentos,
        linhaDoTempo: parteDe(linha),
        tratamentos: parteDe(tratamentos),
        documentos: parteDe(documentos),
      },
      semPermissao: [],
    } as TelaDaFichaDto)
  })
}
