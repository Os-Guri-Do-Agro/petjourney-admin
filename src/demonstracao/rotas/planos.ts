/**
 * O plano de acompanhamento crônico (guia `plano-cronico.md`): os modelos da clínica e os pessoais
 * (PJ-VQD00P), com as regras e os erros da API.
 *
 * A clínica de exemplo já vem com dois modelos (doença renal crônica e diabetes); os pessoais
 * começam vazios, para a tela mostrar o guia do vazio.
 */
import type {
  AtualizarModeloDePlanoDto,
  CriarModeloDePlanoDto,
  ModeloDePlanoDto,
  PassoDefinicaoDto,
  PassoDoModeloDto,
} from '@/service/contrato/openapi'
import { LIMITES_DO_PLANO, passosNoPlano } from '@/service/parceiro/planos-service'

import { exame } from '../dados/prontuario-catalogos'
import { agoraIso } from '../relogio'
import { corpoDe, erro, normalizar, ok, rota, type Pedido } from '../roteador'

const CLINICA = '/parceiro/portal/clinica'

type Escopo = ModeloDePlanoDto['escopo']

const MAXIMO_DE_ATIVOS: Record<Escopo, number> = { CLINICA: 100, PESSOAL: 30 }

const MENSAGEM = {
  PLANO_MODELO_ALTERADO:
    'Este modelo de plano foi alterado ou arquivado. Atualize a lista e escolha de novo.',
  PLANO_MODELO_NOME_EM_USO: 'Já existe um modelo de plano ativo com esse nome. Escolha outro nome.',
  PLANO_MODELOS_DEMAIS:
    'O limite de modelos de plano foi atingido. Arquive um modelo que não usa mais e tente de novo.',
  PLANO_PASSOS_DEMAIS:
    'O plano passou do limite de passos. Diminua as repetições ou divida em dois planos.',
  PLANO_PASSO_INVALIDO: 'Um passo do plano não pode ser gravado assim. Confira o passo indicado.',
  PLANO_MODELO_INVALIDO: 'O modelo de plano não pode ser gravado assim. Confira o campo indicado.',
} as const

/* ------------------------------------------------------------------------------- os dados */

const MODELOS: ModeloDePlanoDto[] = []

let semeado = false
let sequencia = 0

function idDoExame(nome: string) {
  return exame(nome)?.id ?? null
}

function passosDe(definicoes: PassoDefinicaoDto[]): PassoDoModeloDto[] {
  return definicoes.map((d, i) => ({
    ordem: i + 1,
    kind: d.kind,
    ancora: d.ancora ?? 'INICIO_DO_PLANO',
    diasApos: d.diasApos,
    toleranciaDias: d.toleranciaDias ?? LIMITES_DO_PLANO.toleranciaPadrao,
    repeteACadaDias: d.repeteACadaDias ?? null,
    repeticoes: d.repeticoes ?? null,
    exameIds: d.kind === 'EXAME_DE_CONTROLE' ? (d.exameIds ?? []) : [],
    instrucao: d.instrucao?.trim() || null,
  }))
}

function novoModelo(
  escopo: Escopo,
  corpo: Pick<CriarModeloDePlanoDto, 'nome' | 'passos'> & Partial<CriarModeloDePlanoDto>,
): ModeloDePlanoDto {
  sequencia += 1
  const passos = passosDe(corpo.passos)

  return {
    id: `demo-plano-modelo-${sequencia}`,
    escopo,
    nome: corpo.nome.trim(),
    especies: corpo.especies ?? [],
    diagnosticoCodigo: corpo.diagnosticoCodigo ?? null,
    descricao: corpo.descricao?.trim() || null,
    versao: 1,
    ordem: ativos(escopo).length + 1,
    arquivadoEm: null,
    atualizadoEm: agoraIso(),
    passos,
    passosNoPlano: passosNoPlano(passos),
  }
}

function semear() {
  if (semeado) return
  semeado = true
  const bioquimico = idDoExame('Bioquímico')
  const sdma = idDoExame('SDMA')
  const urinalise = idDoExame('Urinálise')
  const glicemia = idDoExame('Glicemia')

  MODELOS.push(
    novoModelo('CLINICA', {
      nome: 'Doença renal crônica',
      especies: ['CACHORRO', 'GATO'],
      diagnosticoCodigo: 'UR-02',
      descricao: 'Estágios 2 e 3: função renal, peso e a dose da medicação.',
      passos: [
        { kind: 'RETORNO', diasApos: 15 },
        {
          kind: 'EXAME_DE_CONTROLE',
          diasApos: 30,
          exameIds: [bioquimico, sdma, urinalise].filter((id): id is string => !!id),
          instrucao: 'Venha em jejum de 8 horas.',
        },
        { kind: 'PESAGEM', diasApos: 30, repeteACadaDias: 30, repeticoes: 6 },
        { kind: 'REAVALIACAO_DE_MEDICACAO', diasApos: 90, toleranciaDias: 14 },
      ],
    }),
    novoModelo('CLINICA', {
      nome: 'Diabetes',
      especies: [],
      diagnosticoCodigo: null,
      descricao: null,
      passos: [
        { kind: 'RETORNO', diasApos: 7, toleranciaDias: 3 },
        {
          kind: 'EXAME_DE_CONTROLE',
          diasApos: 14,
          exameIds: glicemia ? [glicemia] : [],
          instrucao: 'Traga o caderno com as medições de glicose de casa.',
        },
        { kind: 'REAVALIACAO_DE_MEDICACAO', ancora: 'PASSO_ANTERIOR', diasApos: 1 },
      ],
    }),
  )
}

function doEscopo(escopo: Escopo) {
  return MODELOS.filter((m) => m.escopo === escopo)
}

function ativos(escopo: Escopo) {
  return doEscopo(escopo)
    .filter((m) => !m.arquivadoEm)
    .sort((a, b) => a.ordem - b.ordem)
}

function limites(escopo: Escopo) {
  return { ativos: ativos(escopo).length, maximoDeAtivos: MAXIMO_DE_ATIVOS[escopo] }
}

function lista(escopo: Escopo, arquivados: boolean) {
  const itens = arquivados
    ? doEscopo(escopo)
        .filter((m) => m.arquivadoEm)
        .sort((a, b) => (b.arquivadoEm ?? '').localeCompare(a.arquivadoEm ?? ''))
    : ativos(escopo)

  return { itens, limites: limites(escopo) }
}

function achar(escopo: Escopo, id: string | undefined) {
  return doEscopo(escopo).find((m) => m.id === id) ?? null
}

function naoAchado() {
  return erro(403, 'OWNERSHIP_FORBIDDEN', 'Você não tem acesso a este modelo de plano.')
}

function nomeEmUso(escopo: Escopo, nome: string, menosId?: string) {
  const alvo = normalizar(nome.trim())
  return ativos(escopo).some((m) => m.id !== menosId && normalizar(m.nome) === alvo)
}

/** As regras dos passos da API: devolve o erro, ou `null` quando fecha. */
function erroDosPassos(passos: PassoDefinicaoDto[] | undefined) {
  if (!passos?.length) {
    return erro(400, 'PLANO_MODELO_INVALIDO', MENSAGEM.PLANO_MODELO_INVALIDO, { campo: 'passos' })
  }
  if (passos.length > LIMITES_DO_PLANO.passosDoModelo) {
    return erro(400, 'PLANO_PASSOS_DEMAIS', MENSAGEM.PLANO_PASSOS_DEMAIS, {
      limite: LIMITES_DO_PLANO.passosDoModelo,
      total: passos.length,
    })
  }
  const invalido = passos.findIndex((p, indice) => {
    const exames = p.exameIds ?? []
    const repete = p.repeteACadaDias != null || p.repeticoes != null
    return (
      (indice === 0 && p.ancora === 'PASSO_ANTERIOR') ||
      p.diasApos < 0 ||
      p.diasApos > LIMITES_DO_PLANO.diasAposMax ||
      (p.kind === 'EXAME_DE_CONTROLE' &&
        (exames.length < LIMITES_DO_PLANO.examesMin ||
          exames.length > LIMITES_DO_PLANO.examesMax)) ||
      (p.kind !== 'EXAME_DE_CONTROLE' && exames.length > 0) ||
      (repete && (p.repeteACadaDias == null || p.repeticoes == null))
    )
  })
  if (invalido >= 0) {
    return erro(400, 'PLANO_PASSO_INVALIDO', MENSAGEM.PLANO_PASSO_INVALIDO, { indice: invalido })
  }
  const total = passosNoPlano(passos)
  if (total > LIMITES_DO_PLANO.passosDoPlano) {
    return erro(400, 'PLANO_PASSOS_DEMAIS', MENSAGEM.PLANO_PASSOS_DEMAIS, {
      limite: LIMITES_DO_PLANO.passosDoPlano,
      total,
    })
  }
  return null
}

function cheio(escopo: Escopo) {
  return erro(409, 'PLANO_MODELOS_DEMAIS', MENSAGEM.PLANO_MODELOS_DEMAIS, {
    reason: escopo === 'CLINICA' ? 'MODELOS_DA_CLINICA' : 'MODELOS_PESSOAIS',
    limite: MAXIMO_DE_ATIVOS[escopo],
  })
}

/** "Doença renal crônica (cópia)", "(cópia 2)"... até o nome ficar livre. */
function nomeDaCopia(escopo: Escopo, nome: string) {
  let candidato = `${nome} (cópia)`
  for (let n = 2; nomeEmUso(escopo, candidato); n++) candidato = `${nome} (cópia ${n})`
  return candidato
}

/* ------------------------------------------------------------------------------ as rotas */

function registrarDoEscopo(escopo: Escopo, base: string) {
  rota('GET', base, ({ query }) => {
    semear()
    return ok(lista(escopo, query.get('arquivados') === 'true'))
  })

  rota('GET', `${base}/:id`, ({ params }) => {
    semear()
    const modelo = achar(escopo, params.id)
    return modelo ? ok(modelo) : naoAchado()
  })

  rota('POST', base, (pedido) => {
    semear()
    const corpo = corpoDe<CriarModeloDePlanoDto>(pedido)
    const nome = corpo.nome?.trim() ?? ''
    if (!nome || nome.length > LIMITES_DO_PLANO.nome) {
      return erro(400, 'PLANO_MODELO_INVALIDO', MENSAGEM.PLANO_MODELO_INVALIDO, { campo: 'nome' })
    }
    if (ativos(escopo).length >= MAXIMO_DE_ATIVOS[escopo]) return cheio(escopo)
    if (nomeEmUso(escopo, nome)) {
      return erro(409, 'PLANO_MODELO_NOME_EM_USO', MENSAGEM.PLANO_MODELO_NOME_EM_USO)
    }
    const problema = erroDosPassos(corpo.passos)
    if (problema) return problema

    const modelo = novoModelo(escopo, { ...corpo, nome, passos: corpo.passos ?? [] })
    MODELOS.push(modelo)
    return ok(modelo, 201)
  })

  rota('PATCH', `${base}/:id`, (pedido) => {
    semear()
    const modelo = achar(escopo, pedido.params.id)
    if (!modelo) return naoAchado()
    const corpo = corpoDe<AtualizarModeloDePlanoDto>(pedido)
    if (corpo.versao !== modelo.versao || modelo.arquivadoEm) {
      return erro(409, 'PLANO_MODELO_ALTERADO', MENSAGEM.PLANO_MODELO_ALTERADO, {
        versaoAtual: modelo.versao,
      })
    }
    if (corpo.nome !== undefined) {
      const nome = corpo.nome.trim()
      if (!nome || nome.length > LIMITES_DO_PLANO.nome) {
        return erro(400, 'PLANO_MODELO_INVALIDO', MENSAGEM.PLANO_MODELO_INVALIDO, {
          campo: 'nome',
        })
      }
      if (nomeEmUso(escopo, nome, modelo.id)) {
        return erro(409, 'PLANO_MODELO_NOME_EM_USO', MENSAGEM.PLANO_MODELO_NOME_EM_USO)
      }
      modelo.nome = nome
    }
    if (corpo.passos !== undefined) {
      const problema = erroDosPassos(corpo.passos)
      if (problema) return problema
      modelo.passos = passosDe(corpo.passos)
      modelo.passosNoPlano = passosNoPlano(modelo.passos)
    }
    if (corpo.especies !== undefined) modelo.especies = corpo.especies
    if (corpo.diagnosticoCodigo !== undefined) modelo.diagnosticoCodigo = corpo.diagnosticoCodigo
    if (corpo.descricao !== undefined) modelo.descricao = corpo.descricao?.trim() || null
    modelo.versao += 1
    modelo.atualizadoEm = agoraIso()
    return ok(modelo)
  })

  /** Copia para este escopo um modelo de qualquer um dos dois (a origem vem pelo id). */
  rota('POST', `${base}/:id/duplicar`, (pedido: Pedido) => {
    semear()
    const origem = MODELOS.find((m) => m.id === pedido.params.id)
    if (!origem) return naoAchado()
    if (ativos(escopo).length >= MAXIMO_DE_ATIVOS[escopo]) return cheio(escopo)
    const pedidoDeNome = corpoDe<{ nome?: string }>(pedido).nome?.trim()
    const nome =
      pedidoDeNome ||
      (origem.escopo === escopo || nomeEmUso(escopo, origem.nome)
        ? nomeDaCopia(escopo, origem.nome)
        : origem.nome)
    const copia = novoModelo(escopo, {
      nome,
      especies: [...origem.especies],
      diagnosticoCodigo: origem.diagnosticoCodigo,
      descricao: origem.descricao,
      passos: origem.passos.map(({ ordem: _ordem, ...passo }) => ({ ...passo })),
    })
    MODELOS.push(copia)
    return ok(copia, 201)
  })

  rota('POST', `${base}/:id/arquivar`, ({ params }) => {
    semear()
    const modelo = achar(escopo, params.id)
    if (!modelo) return naoAchado()
    if (!modelo.arquivadoEm) {
      modelo.arquivadoEm = agoraIso()
      modelo.versao += 1
      ativos(escopo).forEach((m, i) => (m.ordem = i + 1))
    }
    return ok(modelo)
  })

  rota('POST', `${base}/:id/desarquivar`, ({ params }) => {
    semear()
    const modelo = achar(escopo, params.id)
    if (!modelo) return naoAchado()
    if (modelo.arquivadoEm) {
      if (ativos(escopo).length >= MAXIMO_DE_ATIVOS[escopo]) return cheio(escopo)
      if (nomeEmUso(escopo, modelo.nome)) {
        return erro(409, 'PLANO_MODELO_NOME_EM_USO', MENSAGEM.PLANO_MODELO_NOME_EM_USO)
      }
      modelo.ordem = ativos(escopo).length + 1
      modelo.arquivadoEm = null
      modelo.versao += 1
    }
    return ok(modelo)
  })

  rota('PUT', `${base}/ordem`, (pedido) => {
    semear()
    const ids = corpoDe<{ ids: string[] }>(pedido).ids ?? []
    const atuais = ativos(escopo)
    const mesmos = ids.length === atuais.length && atuais.every((m) => ids.includes(m.id))
    if (!mesmos) {
      return erro(409, 'PLANO_MODELO_ALTERADO', MENSAGEM.PLANO_MODELO_ALTERADO)
    }
    ids.forEach((id, i) => {
      const modelo = achar(escopo, id)
      if (modelo) modelo.ordem = i + 1
    })
    return ok(lista(escopo, false))
  })
}

export function registrarPlanos() {
  registrarDoEscopo('CLINICA', `${CLINICA}/planos-modelo`)
  registrarDoEscopo('PESSOAL', `${CLINICA}/meus-planos-modelo`)
}
