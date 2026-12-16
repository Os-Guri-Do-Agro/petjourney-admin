/**
 * Preparo e acompanhamento pós-atendimento (guia `preparo-e-acompanhamento.md`): o preparo de cada
 * tipo de atendimento e a política do acompanhamento, com as regras e os erros da API.
 *
 * A cirurgia da clínica de exemplo já vem com preparo (os dois jejuns e a caixa de transporte); os
 * outros tipos começam sem. A política começa no padrão (ligada, um dia depois, consulta, cirurgia
 * e emergência) até a primeira vez que alguém salva.
 */
import type {
  ItemDePreparoDto,
  ItemDoPreparoDto,
  KindAtendimento,
  PoliticaDeAcompanhamentoDto,
  PreparoDoTipoDto,
  SalvarPoliticaDeAcompanhamentoDto,
  SalvarPreparoDto,
} from '@/service/contrato/openapi'
import { KIND_LIVRE, pedeHoras } from '@/service/parceiro/acompanhamento-service'

import { TIPOS } from '../base/clinica'
import { agoraIso } from '../relogio'
import { corpoDe, erro, ok, rota } from '../roteador'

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
}
