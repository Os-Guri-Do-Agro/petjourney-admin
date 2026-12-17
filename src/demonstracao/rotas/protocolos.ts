/**
 * Os kits de prescrição (guia `protocolos-terapeuticos.md`, 3.1 a 3.3): os da clínica e os pessoais
 * (PJ-4F5HPF), com as regras e os erros da API.
 *
 * A clínica de exemplo já vem com um kit (gastroenterite aguda no cão); os pessoais começam vazios,
 * para a tela mostrar o guia do vazio. O item nunca guarda dose: mandar `mgPorKg` ou `quantidade` dá
 * 400, como na API.
 *
 * No atendimento (PJ-73729J): os kits da espécie do paciente, a prévia com a conta da dose e o
 * aplicar tudo ou nada (no fim do arquivo).
 */
import type {
  AplicarProtocoloDto,
  AvaliacaoDoItemDto,
  ItemDoProtocoloDto,
  ProtocoloAplicadoDto,
  ProtocoloDto,
} from '@/service/contrato/openapi'
import {
  LIMITES_DO_KIT,
  type EdicaoDoKit,
  type EscopoDoKit,
  type ItemDoKitEntrada,
  type NovoKit,
} from '@/service/parceiro/protocolos-service'

import { paciente } from '../base/cadastro'
import { criarPedido } from '../dados/exames'
import {
  marcarEdicao,
  montarPrescricao,
  registroDoAtendimento,
  type RegistroDoAtendimento,
} from '../dados/prontuario'
import { EXAMES, exame, medicamento } from '../dados/prontuario-catalogos'
import { agoraIso } from '../relogio'
import { corpoDe, erro, normalizar, ok, rota, type Pedido, type Resposta } from '../roteador'

const CLINICA = '/parceiro/portal/clinica'

const MAXIMO_DE_ATIVOS: Record<EscopoDoKit, number> = { CLINICA: 200, PESSOAL: 50 }

const MENSAGEM = {
  PROTOCOLO_INVALIDO: 'O kit tem um item que não fecha. Confira o item apontado.',
  PROTOCOLO_NOME_EM_USO: 'Já existe um kit em uso com esse nome.',
  PROTOCOLO_ALTERADO: 'Este kit foi alterado por outra pessoa. Carregamos a versão atual.',
  PROTOCOLO_ARQUIVADO: 'Este kit está arquivado. Desarquive para editar.',
  PROTOCOLO_ITENS_DEMAIS: 'O kit passou do limite de itens.',
  PROTOCOLO_LIMITE: 'Os kits em uso chegaram ao limite. Arquive um para criar outro.',
  PROTOCOLO_ORDEM_DESATUALIZADA: 'A lista de kits mudou. Recarregue e tente de novo.',
  NAO_ACHADO: 'Você não tem acesso a este kit.',
  DOSE: 'O kit não guarda dose: a dose sai do peso do paciente no atendimento.',
} as const

/* ------------------------------------------------------------------------------- os dados */

const KITS: ProtocoloDto[] = []

let semeado = false
let sequencia = 0
let sequenciaDeItem = 0

function itensDe(entradas: ItemDoKitEntrada[]): ItemDoProtocoloDto[] {
  return entradas.map((entrada, i) => {
    sequenciaDeItem += 1
    const remedio = entrada.tipo === 'MEDICAMENTO' ? medicamento(entrada.medicamentoId) : null
    const doExame =
      entrada.tipo === 'EXAME' ? (EXAMES.find((e) => e.id === entrada.exameId) ?? null) : null

    return {
      id: `demo-kit-item-${sequenciaDeItem}`,
      ordem: i + 1,
      tipo: entrada.tipo,
      medicamento:
        entrada.tipo === 'MEDICAMENTO'
          ? {
              id: entrada.medicamentoId ?? '',
              nome: remedio?.nome ?? null,
              apresentacao: remedio?.apresentacao ?? null,
              unidade: remedio?.unidadeApresentacao ?? null,
              disponivel: Boolean(remedio?.ativo),
            }
          : null,
      via: entrada.tipo === 'MEDICAMENTO' ? (entrada.via ?? null) : null,
      frequenciaHoras: entrada.tipo === 'MEDICAMENTO' ? (entrada.frequenciaHoras ?? null) : null,
      duracaoDias: entrada.tipo === 'MEDICAMENTO' ? (entrada.duracaoDias ?? null) : null,
      reavaliarEmDias: entrada.tipo === 'MEDICAMENTO' ? (entrada.reavaliarEmDias ?? null) : null,
      pontoDaFaixa: entrada.tipo === 'MEDICAMENTO' ? (entrada.pontoDaFaixa ?? 'INICIO') : null,
      instrucoes: entrada.tipo === 'MEDICAMENTO' ? entrada.instrucoes?.trim() || null : null,
      critico: entrada.tipo === 'MEDICAMENTO' ? Boolean(entrada.critico) : false,
      exame:
        entrada.tipo === 'EXAME'
          ? {
              id: entrada.exameId ?? '',
              nome: doExame?.nome ?? null,
              disponivel: Boolean(doExame?.ativo),
            }
          : null,
      orientacao: entrada.tipo === 'ORIENTACAO' ? (entrada.orientacao?.trim() ?? null) : null,
    }
  })
}

function contar(kit: ProtocoloDto) {
  kit.totalDeItens = kit.itens.length
  kit.medicamentos = kit.itens.filter((item) => item.tipo === 'MEDICAMENTO').length
  kit.exames = kit.itens.filter((item) => item.tipo === 'EXAME').length
  kit.orientacoes = kit.itens.filter((item) => item.tipo === 'ORIENTACAO').length
}

function novoKit(escopo: EscopoDoKit, corpo: NovoKit): ProtocoloDto {
  sequencia += 1
  const kit: ProtocoloDto = {
    id: `demo-kit-${sequencia}`,
    escopo,
    nome: corpo.nome.trim(),
    indicacao: corpo.indicacao?.trim() || null,
    especies: corpo.especies ?? [],
    ordem: ativos(escopo).length + 1,
    versao: 1,
    totalDeItens: 0,
    medicamentos: 0,
    exames: 0,
    orientacoes: 0,
    arquivadoEm: null,
    atualizadoEm: agoraIso(),
    itens: itensDe(corpo.itens),
  }
  contar(kit)

  return kit
}

function semear() {
  if (semeado) return
  semeado = true
  const hemograma = exame('Hemograma')
  const copro = exame('Coproparasitológico')

  KITS.push(
    novoKit('CLINICA', {
      nome: 'Gastroenterite aguda no cão',
      indicacao: 'Vômito e diarreia há menos de 3 dias, sem sinal de obstrução.',
      especies: ['CACHORRO'],
      itens: [
        {
          tipo: 'MEDICAMENTO',
          medicamentoId: 'demo-med-metronidazol-250',
          via: 'ORAL',
          frequenciaHoras: 12,
          duracaoDias: 5,
          pontoDaFaixa: 'MEIO',
          instrucoes: 'Dar junto com a comida.',
          critico: true,
        },
        {
          tipo: 'MEDICAMENTO',
          medicamentoId: 'demo-med-ondansetrona-4',
          via: 'ORAL',
          frequenciaHoras: 12,
          duracaoDias: 3,
          pontoDaFaixa: 'INICIO',
        },
        ...(hemograma ? [{ tipo: 'EXAME' as const, exameId: hemograma.id }] : []),
        ...(copro ? [{ tipo: 'EXAME' as const, exameId: copro.id }] : []),
        {
          tipo: 'ORIENTACAO',
          orientacao: 'Oferecer água fresca à vontade e comida leve em porções pequenas.',
        },
      ],
    }),
  )
}

function doEscopo(escopo: EscopoDoKit) {
  return KITS.filter((kit) => kit.escopo === escopo)
}

function ativos(escopo: EscopoDoKit) {
  return doEscopo(escopo)
    .filter((kit) => !kit.arquivadoEm)
    .sort((a, b) => a.ordem - b.ordem)
}

/** A lista traz o resumo: sem os itens. */
function resumo({ itens: _itens, ...kit }: ProtocoloDto) {
  return kit
}

function lista(escopo: EscopoDoKit, arquivados: boolean) {
  const itens = arquivados
    ? doEscopo(escopo)
        .filter((kit) => kit.arquivadoEm)
        .sort((a, b) => (b.arquivadoEm ?? '').localeCompare(a.arquivadoEm ?? ''))
    : ativos(escopo)

  return {
    itens: itens.map(resumo),
    limites: { ativos: ativos(escopo).length, maximoDeAtivos: MAXIMO_DE_ATIVOS[escopo] },
  }
}

function achar(escopo: EscopoDoKit, id: string | undefined) {
  return doEscopo(escopo).find((kit) => kit.id === id) ?? null
}

function naoAchado() {
  return erro(403, 'OWNERSHIP_FORBIDDEN', MENSAGEM.NAO_ACHADO)
}

function nomeEmUso(escopo: EscopoDoKit, nome: string, menosId?: string) {
  const alvo = normalizar(nome.trim())
  return ativos(escopo).some((kit) => kit.id !== menosId && normalizar(kit.nome) === alvo)
}

function invalido(reason: string, campo: string) {
  return erro(400, 'PROTOCOLO_INVALIDO', MENSAGEM.PROTOCOLO_INVALIDO, { reason, campo })
}

/** As regras dos itens da API (guia 3.3): devolve o erro, ou `null` quando fecha. */
function erroDosItens(itens: ItemDoKitEntrada[] | undefined) {
  if (!itens?.length) return invalido('ITENS_OBRIGATORIOS', 'itens')
  const remedios = itens.filter((item) => item.tipo === 'MEDICAMENTO').length
  if (itens.length > LIMITES_DO_KIT.itens || remedios > LIMITES_DO_KIT.medicamentos) {
    return erro(400, 'PROTOCOLO_ITENS_DEMAIS', MENSAGEM.PROTOCOLO_ITENS_DEMAIS, {
      reason: itens.length > LIMITES_DO_KIT.itens ? 'TOTAL' : 'MEDICAMENTOS',
    })
  }
  const vistos = new Set<string>()
  for (const [i, item] of itens.entries()) {
    const comDose = item as Record<string, unknown>
    if (['mgPorKg', 'quantidade', 'fracao', 'mgPorAdministracao'].some((c) => c in comDose)) {
      return erro(400, 'VALIDATION_ERROR', MENSAGEM.DOSE)
    }
    if (item.tipo === 'MEDICAMENTO') {
      const remedio = medicamento(item.medicamentoId)
      if (!remedio) return invalido('MEDICAMENTO_OBRIGATORIO', `itens.${i}.medicamentoId`)
      if (vistos.has(remedio.id))
        return invalido('MEDICAMENTO_REPETIDO', `itens.${i}.medicamentoId`)
      vistos.add(remedio.id)
      if (!item.via) return invalido('VIA_OBRIGATORIA', `itens.${i}.via`)
      if (!remedio.viasPermitidas.includes(item.via)) {
        return erro(400, 'PROTOCOLO_INVALIDO', MENSAGEM.PROTOCOLO_INVALIDO, {
          reason: 'VIA_NAO_PERMITIDA',
          campo: `itens.${i}.via`,
          viasPermitidas: remedio.viasPermitidas,
        })
      }
      if (!item.frequenciaHoras)
        return invalido('FREQUENCIA_OBRIGATORIA', `itens.${i}.frequenciaHoras`)
      if (item.duracaoDias != null && item.reavaliarEmDias != null) {
        return invalido('REAVALIACAO_SO_NO_USO_CONTINUO', `itens.${i}.reavaliarEmDias`)
      }
    } else if (item.tipo === 'EXAME') {
      if (!EXAMES.some((e) => e.id === item.exameId && e.ativo)) {
        return invalido('EXAME_OBRIGATORIO', `itens.${i}.exameId`)
      }
      if (vistos.has(item.exameId!)) return invalido('EXAME_REPETIDO', `itens.${i}.exameId`)
      vistos.add(item.exameId!)
    } else if (!item.orientacao?.trim()) {
      return invalido('ORIENTACAO_OBRIGATORIA', `itens.${i}.orientacao`)
    }
  }

  return null
}

function cheio(escopo: EscopoDoKit) {
  return erro(409, 'PROTOCOLO_LIMITE', MENSAGEM.PROTOCOLO_LIMITE, {
    reason: escopo === 'CLINICA' ? 'PROTOCOLOS_DA_CLINICA' : 'PROTOCOLOS_PESSOAIS',
  })
}

/** "Gastroenterite aguda (cópia)", "(cópia 2)"... até o nome ficar livre. */
function nomeDaCopia(escopo: EscopoDoKit, nome: string) {
  let candidato = `${nome} (cópia)`
  for (let n = 2; nomeEmUso(escopo, candidato); n++) candidato = `${nome} (cópia ${n})`
  return candidato
}

/** O item lido de volta para a entrada (a cópia e a lista inteira do PATCH). */
function entradaDe(item: ItemDoProtocoloDto): ItemDoKitEntrada {
  if (item.tipo === 'EXAME') return { tipo: 'EXAME', exameId: item.exame?.id ?? '' }
  if (item.tipo === 'ORIENTACAO') return { tipo: 'ORIENTACAO', orientacao: item.orientacao ?? '' }

  return {
    tipo: 'MEDICAMENTO',
    medicamentoId: item.medicamento?.id ?? '',
    via: item.via ?? undefined,
    frequenciaHoras: item.frequenciaHoras ?? undefined,
    duracaoDias: item.duracaoDias,
    reavaliarEmDias: item.reavaliarEmDias,
    pontoDaFaixa: item.pontoDaFaixa ?? 'INICIO',
    instrucoes: item.instrucoes,
    critico: item.critico,
  }
}

/* ------------------------------------------------------------------------------ as rotas */

function registrarDoEscopo(escopo: EscopoDoKit, base: string) {
  rota('GET', base, ({ query }) => {
    semear()
    return ok(lista(escopo, query.get('arquivados') === 'true'))
  })

  rota('PUT', `${base}/ordem`, (pedido) => {
    semear()
    const ids = corpoDe<{ ids?: string[] }>(pedido).ids ?? []
    const atuais = ativos(escopo)
    const mesmos = ids.length === atuais.length && atuais.every((kit) => ids.includes(kit.id))
    if (!mesmos) {
      return erro(409, 'PROTOCOLO_ORDEM_DESATUALIZADA', MENSAGEM.PROTOCOLO_ORDEM_DESATUALIZADA)
    }
    ids.forEach((id, i) => {
      const kit = achar(escopo, id)
      if (kit) kit.ordem = i + 1
    })
    return ok(lista(escopo, false))
  })

  rota('GET', `${base}/:id`, ({ params }) => {
    semear()
    const kit = achar(escopo, params.id)
    return kit ? ok(kit) : naoAchado()
  })

  rota('POST', base, (pedido) => {
    semear()
    const corpo = corpoDe<NovoKit>(pedido)
    const nome = corpo.nome?.trim() ?? ''
    if (!nome || nome.length > LIMITES_DO_KIT.nome) return invalido('NOME_OBRIGATORIO', 'nome')
    if (ativos(escopo).length >= MAXIMO_DE_ATIVOS[escopo]) return cheio(escopo)
    if (nomeEmUso(escopo, nome)) {
      return erro(409, 'PROTOCOLO_NOME_EM_USO', MENSAGEM.PROTOCOLO_NOME_EM_USO)
    }
    const problema = erroDosItens(corpo.itens)
    if (problema) return problema

    const kit = novoKit(escopo, { ...corpo, nome, itens: corpo.itens ?? [] })
    KITS.push(kit)
    return ok(kit, 201)
  })

  rota('PATCH', `${base}/:id`, (pedido) => {
    semear()
    const kit = achar(escopo, pedido.params.id)
    if (!kit) return naoAchado()
    const corpo = corpoDe<EdicaoDoKit>(pedido)
    if (kit.arquivadoEm) {
      return erro(409, 'PROTOCOLO_ARQUIVADO', MENSAGEM.PROTOCOLO_ARQUIVADO)
    }
    if (corpo.versao !== kit.versao) {
      return erro(409, 'PROTOCOLO_ALTERADO', MENSAGEM.PROTOCOLO_ALTERADO, {
        versaoAtual: kit.versao,
      })
    }
    if (corpo.nome !== undefined) {
      const nome = corpo.nome.trim()
      if (!nome || nome.length > LIMITES_DO_KIT.nome) return invalido('NOME_OBRIGATORIO', 'nome')
      if (nomeEmUso(escopo, nome, kit.id)) {
        return erro(409, 'PROTOCOLO_NOME_EM_USO', MENSAGEM.PROTOCOLO_NOME_EM_USO)
      }
      kit.nome = nome
    }
    if (corpo.itens !== undefined) {
      const problema = erroDosItens(corpo.itens)
      if (problema) return problema
      kit.itens = itensDe(corpo.itens)
      contar(kit)
    }
    if (corpo.especies !== undefined) kit.especies = corpo.especies
    if (corpo.indicacao !== undefined) kit.indicacao = corpo.indicacao?.trim() || null
    kit.versao += 1
    kit.atualizadoEm = agoraIso()
    return ok(kit)
  })

  /** Copia para este escopo um kit de qualquer um dos dois (a origem vem pelo id). */
  rota('POST', `${base}/:id/duplicar`, (pedido: Pedido) => {
    semear()
    const origem = KITS.find((kit) => kit.id === pedido.params.id)
    if (!origem) return naoAchado()
    if (ativos(escopo).length >= MAXIMO_DE_ATIVOS[escopo]) return cheio(escopo)
    const pedidoDeNome = corpoDe<{ nome?: string }>(pedido).nome?.trim()
    const nome =
      pedidoDeNome ||
      (origem.escopo === escopo || nomeEmUso(escopo, origem.nome)
        ? nomeDaCopia(escopo, origem.nome)
        : origem.nome)
    const copia = novoKit(escopo, {
      nome,
      indicacao: origem.indicacao,
      especies: [...origem.especies],
      itens: origem.itens.map(entradaDe),
    })
    KITS.push(copia)
    return ok(copia, 201)
  })

  rota('POST', `${base}/:id/arquivar`, ({ params }) => {
    semear()
    const kit = achar(escopo, params.id)
    if (!kit) return naoAchado()
    if (!kit.arquivadoEm) {
      kit.arquivadoEm = agoraIso()
      kit.versao += 1
      ativos(escopo).forEach((outro, i) => (outro.ordem = i + 1))
    }
    return ok(kit)
  })

  rota('POST', `${base}/:id/desarquivar`, ({ params }) => {
    semear()
    const kit = achar(escopo, params.id)
    if (!kit) return naoAchado()
    if (kit.arquivadoEm) {
      if (ativos(escopo).length >= MAXIMO_DE_ATIVOS[escopo]) return cheio(escopo)
      if (nomeEmUso(escopo, kit.nome)) {
        return erro(409, 'PROTOCOLO_NOME_EM_USO', MENSAGEM.PROTOCOLO_NOME_EM_USO)
      }
      kit.ordem = ativos(escopo).length + 1
      kit.arquivadoEm = null
      kit.versao += 1
    }
    return ok(kit)
  })
}

export function registrarProtocolos() {
  registrarDoEscopo('CLINICA', `${CLINICA}/protocolos`)
  registrarDoEscopo('PESSOAL', `${CLINICA}/meus-protocolos`)
  registrarNoAtendimento()
}

/* --------------------------------------------------------------- no atendimento (PJ-73729J) */

/*
 * Aplicar o kit (guia 3.4): a prévia faz a conta de cada remédio com a mesma regra da prescrição da
 * demonstração (`montarPrescricao`), o aplicar é tudo ou nada, confere a `chaveDaPrevia` e só as
 * confirmações pedidas, e vira prescrições, um pedido de exame e as orientações da conduta.
 */

const APLICADOS = new Map<string, ProtocoloAplicadoDto[]>()
type Avaliacao = AvaliacaoDoItemDto
type Confirmacao = Avaliacao['confirmacoes'][number]

function usaveis(especie: string) {
  return (escopo: EscopoDoKit) =>
    ativos(escopo).filter((kit) => !kit.especies.length || kit.especies.includes(especie as never))
}

function kitUsavel(id: string | undefined) {
  return KITS.find((kit) => kit.id === id) ?? null
}

function mgPorKgDo(item: ItemDoProtocoloDto, especie: string) {
  const m = medicamento(item.medicamento?.id)
  const dose = m?.doses.find((d) => d.especie === especie)
  if (!dose || dose.proibido || !dose.mgKgMax) return null
  if (item.pontoDaFaixa === 'INICIO') return dose.mgKgMin
  if (item.pontoDaFaixa === 'FIM') return dose.mgKgMax
  return Math.round(((dose.mgKgMin + dose.mgKgMax) / 2) * 100) / 100
}

function avaliar(
  r: RegistroDoAtendimento,
  kit: ProtocoloDto,
  pesoKg: number | null,
  confirmadas: Set<string> = new Set(),
): { itens: Avaliacao[]; peso: { kg: number; origem: 'INFORMADO' | 'EXAME' | 'CADASTRO' } | null } {
  const p = paciente(r.pacienteId)
  const especie = p?.especie ?? 'CACHORRO'
  const doExame = r.exame.vitais.peso.valor
  const kg = pesoKg ?? doExame ?? p?.pesoKg ?? null
  const peso = kg
    ? {
        kg,
        origem: pesoKg
          ? ('INFORMADO' as const)
          : doExame
            ? ('EXAME' as const)
            : ('CADASTRO' as const),
      }
    : null
  const itens = kit.itens.map((item): Avaliacao => {
    const base: Avaliacao = {
      itemId: item.id,
      ordem: item.ordem,
      tipo: item.tipo,
      nome: item.medicamento?.nome ?? item.exame?.nome ?? null,
      situacao: 'PRONTO',
      motivo: null,
      confirmacoes: [],
      via: item.via,
      frequenciaHoras: item.frequenciaHoras,
      duracaoDias: item.duracaoDias,
      reavaliarEmDias: item.reavaliarEmDias,
      instrucoes: item.instrucoes,
      orientacao: item.orientacao,
      critico: item.critico,
      dose: null,
      avisos: [],
      detalhes: null,
      exame: null,
    }
    if (item.tipo === 'ORIENTACAO') return base
    if (item.tipo === 'EXAME') {
      const doCatalogo = EXAMES.find((e) => e.id === item.exame?.id && e.ativo)
      if (!doCatalogo) return { ...base, situacao: 'INDISPONIVEL', motivo: 'ITEM_INDISPONIVEL' }
      return {
        ...base,
        exame: {
          exameId: doCatalogo.id,
          nome: doCatalogo.nome,
          grupo: doCatalogo.grupo,
          parametros: doCatalogo.grupo === 'IMAGEM' ? 0 : 6,
        },
      }
    }
    const m = medicamento(item.medicamento?.id)
    if (!m || !m.ativo) return { ...base, situacao: 'INDISPONIVEL', motivo: 'ITEM_INDISPONIVEL' }
    const daEspecie = m.doses.find((d) => d.especie === especie)
    if (daEspecie?.proibido) return { ...base, situacao: 'RECUSADO', motivo: 'ESPECIE_PROIBIDA' }
    const mgPorKg = mgPorKgDo(item, especie)
    if (mgPorKg === null) return { ...base, situacao: 'RECUSADO', motivo: 'SEM_DOSE_NO_CATALOGO' }
    if (!peso) return { ...base, situacao: 'RECUSADO', motivo: 'PESO_AUSENTE' }
    const entrada = {
      medicamentoId: m.id,
      mgPorKg,
      pesoKg: peso.kg,
      via: item.via ?? 'ORAL',
      frequenciaHoras: item.frequenciaHoras ?? 24,
      duracaoDias: item.duracaoDias,
    }
    const tudo = {
      alergiaConfirmada: true,
      arredondamentoConfirmado: true,
      foraDaFaixaConfirmada: true,
      proibidoConfirmado: true,
    }
    const conta = montarPrescricao(r, 'previa', 0, { ...entrada, ...tudo })
    if (!conta.ok) return { ...base, situacao: 'RECUSADO', motivo: conta.codigo }
    const pedidas = montarPrescricao(r, 'previa', 0, entrada)
    const confirmacoes = (
      !pedidas.ok && pedidas.codigo === 'CONFIRMACAO_PENDENTE'
        ? ((pedidas.detalhes.avisos as string[]) ?? [])
        : []
    ).filter((c): c is Confirmacao => c !== 'ESPECIE_PROIBIDA')
    const faltam = confirmacoes.filter((c) => !confirmadas.has(`${item.id}:${c}`))
    const pr = conta.prescricao
    return {
      ...base,
      situacao: faltam.length ? 'EXIGE_CONFIRMACAO' : 'PRONTO',
      confirmacoes: faltam,
      avisos: conta.avisos,
      dose: {
        origem: 'FAIXA',
        pontoDaFaixa: item.pontoDaFaixa,
        faixa: daEspecie
          ? { mgKgMin: daEspecie.mgKgMin, mgKgMax: daEspecie.mgKgMax, origem: 'ESPECIE' }
          : null,
        mgPorKg,
        mgPorAdministracao: pr.mgPorAdministracao,
        quantidade: pr.quantidade,
        unidade: pr.unidade,
        fracao: pr.fracao,
        mgReal: pr.mgReal,
        aproximado: confirmacoes.includes('DOSE_ARREDONDADA'),
      },
    }
  })
  return { itens, peso }
}

function chaveDa(kit: ProtocoloDto, peso: unknown, itens: Avaliacao[]) {
  return `demo-${kit.id}-${kit.versao}-${JSON.stringify(peso)}-${itens
    .map((i) => `${i.itemId}:${i.situacao}:${i.confirmacoes.join('+')}:${i.dose?.mgReal ?? ''}`)
    .join('|')}`
}

function previaDe(r: RegistroDoAtendimento, kit: ProtocoloDto, pesoKg: number | null) {
  const { itens, peso } = avaliar(r, kit, pesoKg)
  return {
    protocoloId: kit.id,
    nome: kit.nome,
    versaoDoProtocolo: kit.versao,
    chaveDaPrevia: chaveDa(kit, peso, itens),
    atendimentoId: r.id,
    versaoDoAtendimento: r.versao,
    especie: paciente(r.pacienteId)?.especie ?? 'CACHORRO',
    peso,
    itens,
    prontoParaAplicar: itens.every((i) => i.situacao === 'PRONTO'),
  }
}

function comKitNoAtendimento(
  manipulador: (
    r: RegistroDoAtendimento,
    kit: ProtocoloDto,
    pedido: Pedido,
  ) => Resposta | Promise<Resposta>,
) {
  return (pedido: Pedido) => {
    semear()
    const r = registroDoAtendimento(pedido.params.id ?? '')
    if (!r) return erro(404, 'ATENDIMENTO_NAO_ENCONTRADO', 'Atendimento não encontrado.')
    const kit = kitUsavel(pedido.params.protocoloId)
    if (!kit) return naoAchado()
    if (kit.arquivadoEm) {
      return erro(
        409,
        'PROTOCOLO_ARQUIVADO',
        'Este kit foi arquivado. Atualize a lista e escolha outro.',
      )
    }
    const especie = paciente(r.pacienteId)?.especie
    if (kit.especies.length && especie && !kit.especies.includes(especie as never)) {
      return erro(
        422,
        'PROTOCOLO_OUTRA_ESPECIE',
        'Este kit é de outra espécie. Escolha um kit para a espécie deste paciente.',
      )
    }
    return manipulador(r, kit, pedido)
  }
}

function pesoDaQuery(valor: string | null | undefined) {
  const n = Number(valor)
  return valor && Number.isFinite(n) && n > 0 ? n : null
}

function registrarNoAtendimento() {
  const BASE = `${CLINICA}/atendimentos/:id/protocolos`

  rota('GET', `${BASE}/disponiveis`, ({ params }) => {
    semear()
    const r = registroDoAtendimento(params.id ?? '')
    if (!r) return erro(404, 'ATENDIMENTO_NAO_ENCONTRADO', 'Atendimento não encontrado.')
    const especie = paciente(r.pacienteId)?.especie ?? 'CACHORRO'
    const doPaciente = usaveis(especie)
    return ok({
      especie,
      clinica: doPaciente('CLINICA').map(resumo),
      pessoais: doPaciente('PESSOAL').map(resumo),
      jaAplicados: (APLICADOS.get(r.id) ?? []).map((a) => a.protocoloId),
    })
  })

  rota('GET', BASE, ({ params }) =>
    ok({ atendimentoId: params.id ?? '', aplicacoes: APLICADOS.get(params.id ?? '') ?? [] }),
  )

  rota(
    'GET',
    `${BASE}/:protocoloId`,
    comKitNoAtendimento((_r, kit) => ok(kit)),
  )

  rota(
    'GET',
    `${BASE}/:protocoloId/previa`,
    comKitNoAtendimento((r, kit, pedido) =>
      ok(previaDe(r, kit, pesoDaQuery(pedido.query.get('pesoKg')))),
    ),
  )

  rota(
    'POST',
    `${BASE}/:protocoloId/aplicar`,
    comKitNoAtendimento((r, kit, pedido) => {
      const corpo = corpoDe<AplicarProtocoloDto>(pedido)
      const ja = (APLICADOS.get(r.id) ?? []).find((a) => a.protocoloId === kit.id)
      if (ja) {
        return erro(409, 'PROTOCOLO_JA_APLICADO', 'Este kit já foi aplicado neste atendimento.', {
          aplicacaoId: ja.id,
        })
      }
      if (r.status !== 'RASCUNHO') {
        return erro(409, 'RECEITA_ATENDIMENTO_FECHADO', 'O atendimento já foi finalizado.')
      }
      if (corpo.versao !== r.versao) {
        return erro(409, 'ATENDIMENTO_ALTERADO', 'O atendimento mudou. Recarregue e tente de novo.')
      }
      if (corpo.versaoDoProtocolo !== kit.versao) {
        return erro(409, 'PROTOCOLO_ALTERADO', MENSAGEM.PROTOCOLO_ALTERADO, {
          versaoAtual: kit.versao,
        })
      }
      const pesoKg = corpo.pesoKg ?? null
      const previa = previaDe(r, kit, pesoKg)
      if (previa.chaveDaPrevia !== corpo.chaveDaPrevia) {
        return erro(
          409,
          'PROTOCOLO_PREVIA_DESATUALIZADA',
          'O peso, os alertas ou a dose de algum item mudaram depois da prévia. Confira a prévia nova antes de aplicar. Nada foi aplicado.',
          { itens: previa.itens, chaveDaPrevia: previa.chaveDaPrevia },
        )
      }
      const deixados = new Set(corpo.itensDeixados ?? [])
      const pedidas = new Map(previa.itens.map((i) => [i.itemId, i.confirmacoes]))
      for (const c of corpo.confirmacoes ?? []) {
        if (deixados.has(c.itemId) || !pedidas.get(c.itemId)?.includes(c.tipo)) {
          return erro(
            400,
            'PROTOCOLO_CONFIRMACAO_NAO_PEDIDA',
            'Uma confirmação enviada não foi pedida para esse item. Confirme só o que a prévia mostrou. Nada foi aplicado.',
            { itemId: c.itemId, tipo: c.tipo },
          )
        }
      }
      const confirmadas = new Set((corpo.confirmacoes ?? []).map((c) => `${c.itemId}:${c.tipo}`))
      const avaliados = avaliar(r, kit, pesoKg, confirmadas).itens.map((i) =>
        deixados.has(i.itemId) ? { ...i, situacao: 'DEIXADO' as const, confirmacoes: [] } : i,
      )
      const falha = (situacao: Avaliacao['situacao']) =>
        avaliados.some((i) => i.situacao === situacao)
      const extras = { itens: avaliados, chaveDaPrevia: previa.chaveDaPrevia }
      if (falha('RECUSADO')) {
        return erro(
          422,
          'PROTOCOLO_ITEM_RECUSADO',
          'Algum item do kit não pode ser prescrito para este paciente. Nada foi aplicado. Deixe o item de fora ou ajuste a dose.',
          extras,
        )
      }
      if (falha('INDISPONIVEL')) {
        return erro(
          409,
          'PROTOCOLO_ITEM_INDISPONIVEL',
          'Um medicamento ou exame do kit não está mais disponível no catálogo. Nada foi aplicado. Deixe o item de fora ou atualize o kit.',
          extras,
        )
      }
      if (falha('EXIGE_CONFIRMACAO')) {
        return erro(
          409,
          'PROTOCOLO_EXIGE_CONFIRMACAO',
          'Alguns itens do kit precisam da sua confirmação antes de aplicar. Nada foi aplicado.',
          extras,
        )
      }
      const prontos = avaliados.filter((i) => i.situacao === 'PRONTO')
      if (!prontos.length) {
        return erro(400, 'PROTOCOLO_INVALIDO', MENSAGEM.PROTOCOLO_INVALIDO, {
          reason: 'NADA_A_APLICAR',
        })
      }
      const exames = prontos.filter((i) => i.tipo === 'EXAME' && i.exame)
      if (corpo.pedidoDeExame && !exames.length) {
        return erro(400, 'PROTOCOLO_INVALIDO', MENSAGEM.PROTOCOLO_INVALIDO, {
          reason: 'PEDIDO_SEM_EXAME',
        })
      }
      const remedios = prontos.filter((i) => i.tipo === 'MEDICAMENTO')
      if (r.prescricoes.length + remedios.length > 10) {
        return erro(409, 'PRESCRICOES_NO_LIMITE', 'O atendimento já tem 10 prescrições.')
      }

      /* Tudo certo: as prescrições, o pedido de exame e as orientações. */
      const prescricaoDe = new Map<string, string>()
      for (const item of remedios) {
        const doKit = kit.itens.find((i) => i.id === item.itemId)!
        const ordem = Math.max(0, ...r.prescricoes.map((p) => p.ordem)) + 1
        const feito = montarPrescricao(r, `${r.id}-presc-${ordem}`, ordem, {
          medicamentoId: doKit.medicamento?.id,
          mgPorKg: item.dose?.mgPorKg ?? undefined,
          pesoKg: previa.peso?.kg,
          via: doKit.via ?? 'ORAL',
          frequenciaHoras: doKit.frequenciaHoras ?? 24,
          duracaoDias: doKit.duracaoDias,
          reavaliarEmDias: doKit.reavaliarEmDias,
          instrucoes: doKit.instrucoes ?? undefined,
          critico: doKit.critico,
          alergiaConfirmada: true,
          arredondamentoConfirmado: true,
          foraDaFaixaConfirmada: true,
        })
        if (feito.ok) {
          r.prescricoes.push(feito.prescricao)
          prescricaoDe.set(item.itemId, feito.prescricao.id)
        }
      }
      const pedidoDoKit = exames.length
        ? criarPedido(
            {
              atendimentoId: r.id,
              pacienteId: r.pacienteId,
              pacienteNome: paciente(r.pacienteId)?.nome ?? '',
              solicitadoPor: null,
              exames: exames.map((i) => ({ exameId: i.exame!.exameId })),
              urgente: corpo.pedidoDeExame?.urgente,
              indicacao: corpo.pedidoDeExame?.indicacao,
              laboratorio: corpo.pedidoDeExame?.laboratorio,
              gerarDocumento: true,
            },
            null,
          )
        : null
      const orientacoes = prontos
        .filter((i) => i.tipo === 'ORIENTACAO' && i.orientacao)
        .map((i) => i.orientacao!)
      if (orientacoes.length) {
        r.conduta.orientacoes = [r.conduta.orientacoes, ...orientacoes]
          .filter((texto) => texto && texto.trim())
          .join('\n\n')
      }
      r.versao += 1
      r.nuncaAberto = false
      marcarEdicao(r, 'PRESCRICAO')

      const aplicacao: ProtocoloAplicadoDto = {
        id: `demo-aplicacao-${(APLICADOS.get(r.id)?.length ?? 0) + 1}-${kit.id}`,
        protocoloId: kit.id,
        nome: kit.nome,
        versaoDoProtocolo: kit.versao,
        escopo: kit.escopo,
        aplicadoEm: agoraIso(),
        aplicadoPor: { profissionalId: r.profissionalId, nome: 'Dra. Marina Lopes' },
        itensAplicados: prontos.length,
        itensDeixados: deixados.size,
        itens: avaliados.map((i) => {
          const doKit = kit.itens.find((x) => x.id === i.itemId)!
          return {
            itemId: i.itemId,
            ordem: i.ordem,
            tipo: i.tipo,
            nome: i.nome,
            resultado: i.situacao === 'DEIXADO' ? ('DEIXADO' as const) : ('APLICADO' as const),
            prescricaoId: prescricaoDe.get(i.itemId) ?? null,
            pedidoDeExameId:
              i.tipo === 'EXAME' && i.situacao !== 'DEIXADO' ? (pedidoDoKit?.id ?? null) : null,
            documentoId: null,
            via: doKit.via,
            frequenciaHoras: doKit.frequenciaHoras,
            duracaoDias: doKit.duracaoDias,
            reavaliarEmDias: doKit.reavaliarEmDias,
            instrucoes: doKit.instrucoes,
            orientacao: doKit.orientacao,
            critico: doKit.critico,
          }
        }),
      }
      APLICADOS.set(r.id, [...(APLICADOS.get(r.id) ?? []), aplicacao])
      return ok(
        {
          id: r.id,
          versao: r.versao,
          lock: null,
          aplicacao,
          orientacoesAnexadas: orientacoes.length > 0,
        },
        201,
      )
    }),
  )
}
