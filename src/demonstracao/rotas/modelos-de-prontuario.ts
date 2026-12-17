/**
 * Os modelos de prontuário na demonstração (guia `modelos-de-prontuario.md`): os da clínica
 * (PJ-3W5DE8), os seus (PJ-R83N8I) e, no atendimento, aplicar e remover (PJ-IK2J56), responder as
 * perguntas e a nota de evolução no PATCH de sempre (PJ-22G29Q e PJ-XE1763), com as regras e os
 * erros da API.
 *
 * A clínica de exemplo começa com os 6 modelos iniciais da API (em português); os seus começam
 * vazios, para a tela mostrar o guia do vazio. O PATCH e o finalizar do atendimento moram em
 * `prontuario.ts` e chamam `gravarModelosNaGravacao` e `faltasDosModelos` daqui.
 */
import type { CampoDoModeloDto } from '@/service/contrato/openapi'
import {
  LIMITES_DO_MODELO,
  type CampoDoModeloEntrada,
  type EdicaoDoModelo,
  type EscopoDoModelo,
  type EspecieDoModelo,
  type ModeloDeProntuario,
  type NovoModelo,
  type SecaoDoModelo,
} from '@/service/parceiro/modelos-de-prontuario-service'
import {
  APLICADOS_POR_SECAO,
  type CampoAplicado,
  type ModeloAplicado,
  type ModelosDoAtendimento,
  type ValorDoCampo,
} from '@/service/parceiro/modelos-no-atendimento-service'

import { paciente } from '../base/cadastro'
import { pessoaDaEquipe, USUARIO_ID } from '../base/clinica'
import {
  estadoDaEdicao,
  marcarEdicao,
  registroDoAtendimento,
  tomarLock,
  type RegistroDoAtendimento,
} from '../dados/prontuario'
import { agoraIso } from '../relogio'
import { corpoDe, erro, normalizar, ok, rota, type Pedido, type Resposta } from '../roteador'

const CLINICA = '/parceiro/portal/clinica'
const ATENDIMENTO = `${CLINICA}/atendimentos/:id`

/** A profissional da conta da demonstração (a dona, que aplica os modelos). */
const MARINA = 'demo-prof-marina'

const MAXIMO_DE_ATIVOS: Record<EscopoDoModelo, number> = { CLINICA: 200, PESSOAL: 50 }

/** O teto do campo livre que recebe o texto (história, observação do exame e evolução). */
const TETO_DO_TEXTO_LIVRE = 4000

const MENSAGEM = {
  MODELO_INVALIDO: 'O modelo tem um campo que não fecha. Confira o campo apontado.',
  MODELO_NOME_EM_USO: 'Já existe um modelo em uso com esse nome nesta parte.',
  MODELO_ALTERADO: 'Este modelo foi alterado por outra pessoa. Carregamos a versão atual.',
  MODELO_ARQUIVADO: 'Este modelo está arquivado.',
  MODELO_ORDEM_DESATUALIZADA: 'A lista de modelos mudou. Recarregue e tente de novo.',
  MODELO_LIMITE: 'Os modelos em uso chegaram ao limite. Arquive um para criar outro.',
  APLICADOS_NA_SECAO: `Esta parte já tem ${APLICADOS_POR_SECAO} modelos: remova um para aplicar outro.`,
  MODELO_JA_APLICADO: 'Este modelo já está no atendimento.',
  MODELO_DE_OUTRA_ESPECIE: 'Este modelo não vale para a espécie do paciente.',
  MODELO_TEXTO_NAO_CABE: 'O texto do modelo não cabe no que já está escrito.',
  NAO_ACHADO: 'Você não tem acesso a este modelo.',
  ATENDIMENTO_ALTERADO: 'O atendimento mudou em outra aba. Carregamos a versão atual.',
  RESPOSTA: 'A resposta não vale para esta pergunta.',
} as const

/* ------------------------------------------------------------------------------- os dados */

type Modelo = ModeloDeProntuario

const MODELOS: Modelo[] = []
/** Os blocos aplicados em cada atendimento, na ordem em que entraram. */
const APLICACOES = new Map<string, ModeloAplicado[]>()
/** A nota de evolução de cada atendimento (não vem no `GET` do atendimento). */
const EVOLUCOES = new Map<string, string | null>()

let semeado = false
let sequencia = 0
let sequenciaDeCampo = 0

function camposDe(entradas: CampoDoModeloEntrada[] | undefined): CampoDoModeloDto[] {
  return (entradas ?? []).map((entrada, i) => {
    sequenciaDeCampo += 1
    const numero = entrada.tipo === 'NUMERO'
    const escolha = entrada.tipo === 'ESCOLHA_UNICA' || entrada.tipo === 'ESCOLHA_MULTIPLA'

    return {
      id: `demo-campo-${sequenciaDeCampo}`,
      ordem: i + 1,
      rotulo: entrada.rotulo.trim(),
      tipo: entrada.tipo,
      obrigatorio: Boolean(entrada.obrigatorio),
      ajuda: entrada.ajuda?.trim() || null,
      unidade: numero ? entrada.unidade?.trim() || null : null,
      minimo: numero ? (entrada.minimo ?? null) : null,
      maximo: numero ? (entrada.maximo ?? null) : null,
      referenciaMinima: numero ? (entrada.referenciaMinima ?? null) : null,
      referenciaMaxima: numero ? (entrada.referenciaMaxima ?? null) : null,
      casasDecimais: numero ? (entrada.casasDecimais ?? 0) : null,
      opcoes: escolha ? (entrada.opcoes ?? []).map((opcao) => opcao.trim()) : [],
    }
  })
}

function contar(modelo: Modelo) {
  modelo.temTexto = Boolean(modelo.texto)
  modelo.totalDeCampos = modelo.campos.length
  modelo.camposObrigatorios = modelo.campos.filter((campo) => campo.obrigatorio).length
}

function novoModelo(escopo: EscopoDoModelo, corpo: NovoModelo, inicial = false): Modelo {
  sequencia += 1
  const modelo: Modelo = {
    id: `demo-modelo-${sequencia}`,
    escopo,
    secao: corpo.secao,
    nome: corpo.nome.trim(),
    especies: corpo.especies ?? [],
    ordem: ativos(escopo, corpo.secao).length + 1,
    versao: 1,
    temTexto: false,
    totalDeCampos: 0,
    camposObrigatorios: 0,
    inicial,
    arquivadoEm: null,
    atualizadoEm: agoraIso(),
    texto: corpo.texto?.trim() || null,
    campos: camposDe(corpo.campos),
  }
  contar(modelo)

  return modelo
}

const TEMPERATURA = (referenciaMinima: number): CampoDoModeloEntrada => ({
  rotulo: 'Temperatura',
  tipo: 'NUMERO',
  obrigatorio: true,
  unidade: '°C',
  minimo: 30,
  maximo: 45,
  referenciaMinima,
  referenciaMaxima: 39.2,
  casasDecimais: 1,
})

const HIDRATACAO: CampoDoModeloEntrada = {
  rotulo: 'Hidratação',
  tipo: 'ESCOLHA_UNICA',
  opcoes: ['Normal', 'Desidratação leve', 'Desidratação moderada', 'Desidratação grave'],
}

const MUCOSAS: CampoDoModeloEntrada = {
  rotulo: 'Mucosas',
  tipo: 'ESCOLHA_UNICA',
  opcoes: ['Normocoradas', 'Hipocoradas', 'Congestas', 'Ictéricas', 'Cianóticas'],
}

/** Os 6 modelos iniciais da API (guia, seção 1), como a primeira leitura da lista cria. */
function semear() {
  if (semeado) return
  semeado = true
  const iniciais: NovoModelo[] = [
    {
      secao: 'ANAMNESE',
      nome: 'Anamnese geral',
      texto: 'Alimentação:\nAmbiente (casa, quintal, outros animais):\nVacinas e vermífugo em dia?',
      campos: [
        {
          rotulo: 'Apetite',
          tipo: 'ESCOLHA_UNICA',
          opcoes: ['Normal', 'Diminuído', 'Aumentado', 'Ausente'],
        },
        { rotulo: 'Vômito', tipo: 'SIM_NAO' },
        { rotulo: 'Diarreia', tipo: 'SIM_NAO' },
      ],
    },
    {
      secao: 'ANAMNESE',
      nome: 'Consulta de vacinação',
      texto: 'Vacinas anteriores e reações:\nÚltima vermifugação:',
      campos: [
        { rotulo: 'Reação em vacina anterior', tipo: 'SIM_NAO', obrigatorio: true },
        { rotulo: 'Data da última vermifugação', tipo: 'DATA' },
      ],
    },
    {
      secao: 'EXAME_FISICO',
      nome: 'Exame físico padrão do cão',
      especies: ['CACHORRO'],
      texto: 'Linfonodos:\nAusculta cardíaca e pulmonar:\nPalpação abdominal:',
      campos: [TEMPERATURA(37.5), HIDRATACAO, MUCOSAS],
    },
    {
      secao: 'EXAME_FISICO',
      nome: 'Exame físico padrão do gato',
      especies: ['GATO'],
      texto: 'Linfonodos:\nAusculta cardíaca e pulmonar:\nPalpação abdominal:',
      campos: [TEMPERATURA(37.8), HIDRATACAO, MUCOSAS],
    },
    {
      secao: 'EVOLUCAO',
      nome: 'Retorno',
      texto: 'Como o paciente está desde a última consulta:\nSeguiu o tratamento?\nPróximo passo:',
      campos: [
        {
          rotulo: 'Desde a última consulta',
          tipo: 'ESCOLHA_UNICA',
          obrigatorio: true,
          opcoes: ['Melhorou', 'Igual', 'Piorou'],
        },
      ],
    },
    {
      secao: 'EVOLUCAO',
      nome: 'Evolução clínica (SOAP)',
      texto: 'S (subjetivo):\nO (objetivo):\nA (avaliação):\nP (plano):',
    },
  ]
  for (const inicial of iniciais) MODELOS.push(novoModelo('CLINICA', inicial, true))
}

function doEscopo(escopo: EscopoDoModelo) {
  return MODELOS.filter((modelo) => modelo.escopo === escopo)
}

function ativos(escopo: EscopoDoModelo, secao?: SecaoDoModelo) {
  return doEscopo(escopo)
    .filter((modelo) => !modelo.arquivadoEm && (!secao || modelo.secao === secao))
    .sort((a, b) => a.ordem - b.ordem)
}

/** A lista traz o resumo: sem o texto e sem os campos. */
function resumo({ texto: _texto, campos: _campos, ...modelo }: Modelo) {
  return modelo
}

function secaoDe(valor: string | null): SecaoDoModelo | undefined {
  return valor === 'ANAMNESE' || valor === 'EXAME_FISICO' || valor === 'EVOLUCAO'
    ? valor
    : undefined
}

function lista(escopo: EscopoDoModelo, secao: SecaoDoModelo | undefined, arquivados: boolean) {
  const itens = arquivados
    ? doEscopo(escopo)
        .filter((modelo) => modelo.arquivadoEm && (!secao || modelo.secao === secao))
        .sort((a, b) => (b.arquivadoEm ?? '').localeCompare(a.arquivadoEm ?? ''))
    : ativos(escopo, secao)

  return {
    itens: itens.map(resumo),
    limites: { ativos: ativos(escopo).length, maximoDeAtivos: MAXIMO_DE_ATIVOS[escopo] },
  }
}

function achar(escopo: EscopoDoModelo, id: string | undefined) {
  return doEscopo(escopo).find((modelo) => modelo.id === id) ?? null
}

function naoAchado() {
  return erro(403, 'OWNERSHIP_FORBIDDEN', MENSAGEM.NAO_ACHADO)
}

function nomeEmUso(escopo: EscopoDoModelo, secao: SecaoDoModelo, nome: string, menosId?: string) {
  const alvo = normalizar(nome.trim())
  return ativos(escopo, secao).some(
    (modelo) => modelo.id !== menosId && normalizar(modelo.nome) === alvo,
  )
}

function invalido(reason: string, campo: string) {
  return erro(400, 'MODELO_INVALIDO', MENSAGEM.MODELO_INVALIDO, { reason, campo })
}

function cheio(escopo: EscopoDoModelo) {
  return erro(422, 'MODELO_LIMITE', MENSAGEM.MODELO_LIMITE, {
    reason: escopo === 'CLINICA' ? 'MODELOS_DA_CLINICA' : 'MODELOS_PESSOAIS',
    limite: MAXIMO_DE_ATIVOS[escopo],
  })
}

/** As regras do corpo (guia 3.3): devolve o erro, ou `null` quando fecha. */
function erroDoCorpo(corpo: Partial<NovoModelo>) {
  if (corpo.nome !== undefined) {
    const nome = corpo.nome.trim()
    if (!nome || nome.length > LIMITES_DO_MODELO.nome) return invalido('NOME_OBRIGATORIO', 'nome')
  }
  if (corpo.texto && corpo.texto.length > LIMITES_DO_MODELO.texto) {
    return invalido('TEXTO_LONGO_DEMAIS', 'texto')
  }
  const campos = corpo.campos ?? []
  if (campos.length > LIMITES_DO_MODELO.campos) return invalido('CAMPOS_DEMAIS', 'campos')
  const rotulos = new Set<string>()
  for (const [i, campo] of campos.entries()) {
    const rotulo = campo.rotulo?.trim() ?? ''
    if (!rotulo || rotulo.length > LIMITES_DO_MODELO.rotulo) {
      return invalido('ROTULO_OBRIGATORIO', `campos.${i}.rotulo`)
    }
    if (rotulos.has(normalizar(rotulo))) return invalido('ROTULO_REPETIDO', `campos.${i}.rotulo`)
    rotulos.add(normalizar(rotulo))
    if (campo.tipo === 'ESCOLHA_UNICA' || campo.tipo === 'ESCOLHA_MULTIPLA') {
      const opcoes = (campo.opcoes ?? []).map((opcao) => opcao.trim()).filter(Boolean)
      const unicas = new Set(opcoes.map(normalizar))
      if (
        opcoes.length < LIMITES_DO_MODELO.opcoesMin ||
        opcoes.length > LIMITES_DO_MODELO.opcoesMax ||
        unicas.size !== opcoes.length
      ) {
        return invalido('OPCOES_INVALIDAS', `campos.${i}.opcoes`)
      }
    }
    if (campo.tipo === 'NUMERO') {
      const { minimo, maximo, referenciaMinima, referenciaMaxima, casasDecimais } = campo
      if (minimo != null && maximo != null && minimo > maximo) {
        return invalido('FAIXA_INVALIDA', `campos.${i}.maximo`)
      }
      if (
        referenciaMinima != null &&
        referenciaMaxima != null &&
        referenciaMinima > referenciaMaxima
      ) {
        return invalido('REFERENCIA_INVALIDA', `campos.${i}.referenciaMaxima`)
      }
      if (
        casasDecimais != null &&
        (casasDecimais < 0 || casasDecimais > LIMITES_DO_MODELO.casasMax)
      ) {
        return invalido('CASAS_INVALIDAS', `campos.${i}.casasDecimais`)
      }
    }
  }

  return null
}

/** "Retorno (cópia)", "(cópia 2)"... até o nome ficar livre na parte. */
function nomeDaCopia(escopo: EscopoDoModelo, secao: SecaoDoModelo, nome: string) {
  let candidato = `${nome} (cópia)`
  for (let n = 2; nomeEmUso(escopo, secao, candidato); n++) candidato = `${nome} (cópia ${n})`
  return candidato
}

/** O campo lido de volta para a entrada (a cópia). */
function entradaDe(campo: CampoDoModeloDto): CampoDoModeloEntrada {
  return {
    rotulo: campo.rotulo,
    tipo: campo.tipo,
    obrigatorio: campo.obrigatorio,
    ajuda: campo.ajuda,
    unidade: campo.unidade,
    minimo: campo.minimo,
    maximo: campo.maximo,
    referenciaMinima: campo.referenciaMinima,
    referenciaMaxima: campo.referenciaMaxima,
    casasDecimais: campo.casasDecimais,
    opcoes: [...campo.opcoes],
  }
}

/* ---------------------------------------------------------------------- a gestão (3.1, 3.2) */

function registrarDoEscopo(escopo: EscopoDoModelo, base: string) {
  rota('GET', base, ({ query }) => {
    semear()
    return ok(lista(escopo, secaoDe(query.get('secao')), query.get('arquivados') === 'true'))
  })

  rota('PUT', `${base}/ordem`, (pedido) => {
    semear()
    const corpo = corpoDe<{ secao: SecaoDoModelo; ids: string[] }>(pedido)
    const secao = secaoDe(corpo.secao ?? null)
    if (!secao) return invalido('SECAO_OBRIGATORIA', 'secao')
    const ids = corpo.ids ?? []
    const atuais = ativos(escopo, secao)
    const mesmos = ids.length === atuais.length && atuais.every((modelo) => ids.includes(modelo.id))
    if (!mesmos) {
      return erro(409, 'MODELO_ORDEM_DESATUALIZADA', MENSAGEM.MODELO_ORDEM_DESATUALIZADA)
    }
    ids.forEach((id, i) => {
      const modelo = achar(escopo, id)
      if (modelo) modelo.ordem = i + 1
    })
    return ok(lista(escopo, secao, false))
  })

  rota('GET', `${base}/:id`, ({ params }) => {
    semear()
    const modelo = achar(escopo, params.id)
    return modelo ? ok(modelo) : naoAchado()
  })

  rota('POST', base, (pedido) => {
    semear()
    const corpo = corpoDe<NovoModelo>(pedido)
    const secao = secaoDe(corpo.secao ?? null)
    if (!secao) return invalido('SECAO_OBRIGATORIA', 'secao')
    const nome = corpo.nome?.trim() ?? ''
    if (!nome) return invalido('NOME_OBRIGATORIO', 'nome')
    const problema = erroDoCorpo(corpo)
    if (problema) return problema
    if (ativos(escopo).length >= MAXIMO_DE_ATIVOS[escopo]) return cheio(escopo)
    if (nomeEmUso(escopo, secao, nome)) {
      return erro(409, 'MODELO_NOME_EM_USO', MENSAGEM.MODELO_NOME_EM_USO)
    }
    const modelo = novoModelo(escopo, { ...corpo, secao, nome })
    MODELOS.push(modelo)
    return ok(modelo, 201)
  })

  rota('PATCH', `${base}/:id`, (pedido) => {
    semear()
    const modelo = achar(escopo, pedido.params.id)
    if (!modelo) return naoAchado()
    const corpo = corpoDe<EdicaoDoModelo>(pedido)
    if (modelo.arquivadoEm) return erro(409, 'MODELO_ARQUIVADO', MENSAGEM.MODELO_ARQUIVADO)
    if (corpo.versao !== modelo.versao) {
      return erro(409, 'MODELO_ALTERADO', MENSAGEM.MODELO_ALTERADO, { versaoAtual: modelo.versao })
    }
    const problema = erroDoCorpo(corpo as Partial<NovoModelo>)
    if (problema) return problema
    if (corpo.nome !== undefined) {
      const nome = corpo.nome.trim()
      if (nomeEmUso(escopo, modelo.secao, nome, modelo.id)) {
        return erro(409, 'MODELO_NOME_EM_USO', MENSAGEM.MODELO_NOME_EM_USO)
      }
      modelo.nome = nome
    }
    if (corpo.texto !== undefined) modelo.texto = corpo.texto?.trim() || null
    if (corpo.especies !== undefined) modelo.especies = corpo.especies
    if (corpo.campos !== undefined) modelo.campos = camposDe(corpo.campos)
    contar(modelo)
    modelo.versao += 1
    modelo.atualizadoEm = agoraIso()
    return ok(modelo)
  })

  /** Copia para este escopo um modelo de qualquer um dos dois (a origem vem pelo id). */
  rota('POST', `${base}/:id/duplicar`, (pedido: Pedido) => {
    semear()
    const origem = MODELOS.find((modelo) => modelo.id === pedido.params.id)
    if (!origem) return naoAchado()
    if (ativos(escopo).length >= MAXIMO_DE_ATIVOS[escopo]) return cheio(escopo)
    const pedidoDeNome = corpoDe<{ nome?: string }>(pedido).nome?.trim()
    if (pedidoDeNome && nomeEmUso(escopo, origem.secao, pedidoDeNome)) {
      return erro(409, 'MODELO_NOME_EM_USO', MENSAGEM.MODELO_NOME_EM_USO)
    }
    const nome =
      pedidoDeNome ||
      (nomeEmUso(escopo, origem.secao, origem.nome)
        ? nomeDaCopia(escopo, origem.secao, origem.nome)
        : origem.nome)
    const copia = novoModelo(escopo, {
      secao: origem.secao,
      nome,
      texto: origem.texto,
      especies: [...origem.especies],
      campos: origem.campos.map(entradaDe),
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
      ativos(escopo, modelo.secao).forEach((outro, i) => (outro.ordem = i + 1))
    }
    return ok(modelo)
  })

  rota('POST', `${base}/:id/desarquivar`, ({ params }) => {
    semear()
    const modelo = achar(escopo, params.id)
    if (!modelo) return naoAchado()
    if (modelo.arquivadoEm) {
      if (ativos(escopo).length >= MAXIMO_DE_ATIVOS[escopo]) return cheio(escopo)
      if (nomeEmUso(escopo, modelo.secao, modelo.nome)) {
        return erro(409, 'MODELO_NOME_EM_USO', MENSAGEM.MODELO_NOME_EM_USO)
      }
      modelo.ordem = ativos(escopo, modelo.secao).length + 1
      modelo.arquivadoEm = null
      modelo.versao += 1
    }
    return ok(modelo)
  })
}

/* ------------------------------------------------------------------- no atendimento (3.5) */

function aplicacoesDe(atendimentoId: string) {
  return APLICACOES.get(atendimentoId) ?? []
}

/** O status da resposta numérica diante da faixa de referência (a mesma regra da tela). */
function referenciaDe(campo: CampoAplicado, valor: ValorDoCampo): CampoAplicado['referencia'] {
  if (campo.tipo !== 'NUMERO' || typeof valor !== 'number') return null
  if (campo.referenciaMinima == null && campo.referenciaMaxima == null) return null
  if (campo.referenciaMinima != null && valor < campo.referenciaMinima) return 'ABAIXO'
  if (campo.referenciaMaxima != null && valor > campo.referenciaMaxima) return 'ACIMA'
  return 'DENTRO'
}

function vazio(valor: ValorDoCampo) {
  return valor === null || valor === '' || (Array.isArray(valor) && valor.length === 0)
}

function obrigatoriosVazios(atendimentoId: string) {
  return aplicacoesDe(atendimentoId).flatMap((aplicacao) =>
    aplicacao.campos
      .filter((campo) => campo.obrigatorio && vazio(campo.valor))
      .map((campo) => ({ aplicacaoId: aplicacao.id, campoId: campo.id, rotulo: campo.rotulo })),
  )
}

/** O finalizar do atendimento pergunta aqui: obrigatório vazio impede finalizar (3.7). */
export function faltasDosModelos(atendimentoId: string): string[] {
  return obrigatoriosVazios(atendimentoId).length ? ['MODELO_CAMPO_OBRIGATORIO'] : []
}

function lidos(r: RegistroDoAtendimento): ModelosDoAtendimento {
  return {
    atendimentoId: r.id,
    status: r.status === 'FINALIZADO' || r.status === 'ANULADO' ? r.status : 'RASCUNHO',
    versao: r.versao,
    evolucao: { texto: EVOLUCOES.get(r.id) ?? null },
    aplicacoes: aplicacoesDe(r.id),
    faltamParaFinalizar: obrigatoriosVazios(r.id),
  }
}

function especieDe(r: RegistroDoAtendimento) {
  return (paciente(r.pacienteId)?.especie ?? 'OUTRO') as EspecieDoModelo
}

function valeParaAEspecie(modelo: Modelo, especie: EspecieDoModelo) {
  return !modelo.especies.length || modelo.especies.includes(especie)
}

/** O campo livre de cada parte, onde o texto do modelo entra depois do que já está escrito. */
const CAMPO_LIVRE = { ANAMNESE: 'historia', EXAME_FISICO: 'observacao', EVOLUCAO: 'texto' } as const

function textoLivre(r: RegistroDoAtendimento, secao: SecaoDoModelo) {
  if (secao === 'ANAMNESE') return r.anamnese.historia ?? ''
  if (secao === 'EXAME_FISICO') return r.exame.observacao ?? ''
  return EVOLUCOES.get(r.id) ?? ''
}

function escreverTextoLivre(r: RegistroDoAtendimento, secao: SecaoDoModelo, texto: string) {
  if (secao === 'ANAMNESE') r.anamnese.historia = texto
  else if (secao === 'EXAME_FISICO') r.exame.observacao = texto
  else EVOLUCOES.set(r.id, texto)
}

/** A trava de sempre: só rascunho, o lock desta aba e a versão que a tela tem. */
function travaDaGravacao(
  r: RegistroDoAtendimento,
  corpo: { versao?: number; dispositivoId?: string; dispositivoRotulo?: string },
): Resposta | null {
  if (r.status === 'FINALIZADO') {
    return erro(409, 'ATENDIMENTO_FINALIZADO', 'O atendimento já foi finalizado.')
  }
  if (r.status === 'ANULADO') return erro(409, 'ATENDIMENTO_ANULADO', 'O atendimento foi anulado.')
  const dispositivoId = corpo.dispositivoId ?? ''
  if (!tomarLock(r, dispositivoId, corpo.dispositivoRotulo ?? null)) {
    return erro(409, 'EDICAO_EM_OUTRO_DISPOSITIVO', 'O atendimento está aberto em outra aba.', {
      lock: estadoDaEdicao(r, dispositivoId).lock,
    })
  }
  if (corpo.versao !== r.versao) {
    return erro(409, 'ATENDIMENTO_ALTERADO', MENSAGEM.ATENDIMENTO_ALTERADO, {
      atual: { versao: r.versao },
    })
  }
  return null
}

function comAtendimento(manipulador: (r: RegistroDoAtendimento, pedido: Pedido) => Resposta) {
  return (pedido: Pedido) => {
    const r = registroDoAtendimento(pedido.params.id ?? '')
    return r
      ? manipulador(r, pedido)
      : erro(404, 'ATENDIMENTO_NAO_ENCONTRADO', 'Atendimento não encontrado.')
  }
}

function registrarNoAtendimento() {
  rota(
    'GET',
    `${ATENDIMENTO}/modelos`,
    comAtendimento((r) => ok(lidos(r))),
  )

  rota(
    'GET',
    `${ATENDIMENTO}/modelos/disponiveis`,
    comAtendimento((r, { query }) => {
      semear()
      const secao = secaoDe(query.get('secao')) ?? 'ANAMNESE'
      const especie = especieDe(r)
      const daParte = (escopo: EscopoDoModelo) =>
        ativos(escopo, secao)
          .filter((modelo) => valeParaAEspecie(modelo, especie))
          .map(resumo)
      return ok({
        secao,
        especie,
        clinica: daParte('CLINICA'),
        pessoais: daParte('PESSOAL'),
        jaAplicados: aplicacoesDe(r.id).map((aplicacao) => aplicacao.modeloId),
      })
    }),
  )

  rota(
    'GET',
    `${ATENDIMENTO}/modelos/disponiveis/:modeloId`,
    comAtendimento((_r, { params }) => {
      semear()
      const modelo = MODELOS.find((item) => item.id === params.modeloId)
      return modelo ? ok(modelo) : naoAchado()
    }),
  )

  rota(
    'POST',
    `${ATENDIMENTO}/modelos`,
    comAtendimento((r, pedido) => {
      semear()
      const corpo = corpoDe<{
        versao: number
        dispositivoId: string
        dispositivoRotulo: string
        modeloId: string
        versaoDoModelo: number
      }>(pedido)
      const trava = travaDaGravacao(r, corpo)
      if (trava) return trava
      const modelo = MODELOS.find((item) => item.id === corpo.modeloId)
      if (!modelo) return naoAchado()
      if (modelo.arquivadoEm) return erro(409, 'MODELO_ARQUIVADO', MENSAGEM.MODELO_ARQUIVADO)
      if (corpo.versaoDoModelo !== modelo.versao) {
        return erro(409, 'MODELO_ALTERADO', MENSAGEM.MODELO_ALTERADO, {
          versaoAtual: modelo.versao,
        })
      }
      if (!valeParaAEspecie(modelo, especieDe(r))) {
        return erro(422, 'MODELO_DE_OUTRA_ESPECIE', MENSAGEM.MODELO_DE_OUTRA_ESPECIE, {
          especies: modelo.especies,
        })
      }
      const atuais = aplicacoesDe(r.id)
      const repetido = atuais.find((aplicacao) => aplicacao.modeloId === modelo.id)
      if (repetido) {
        return erro(409, 'MODELO_JA_APLICADO', MENSAGEM.MODELO_JA_APLICADO, {
          aplicacaoId: repetido.id,
        })
      }
      if (
        atuais.filter((aplicacao) => aplicacao.secao === modelo.secao).length >= APLICADOS_POR_SECAO
      ) {
        return erro(422, 'MODELO_LIMITE', MENSAGEM.APLICADOS_NA_SECAO, {
          reason: 'APLICADOS_NA_SECAO',
          limite: APLICADOS_POR_SECAO,
        })
      }

      /* O texto entra depois do que já está escrito, com uma linha em branco no meio. */
      const escrito = textoLivre(r, modelo.secao)
      const junto = modelo.texto
        ? [escrito.trimEnd(), modelo.texto].filter(Boolean).join('\n\n')
        : ''
      if (modelo.texto && [...junto].length > TETO_DO_TEXTO_LIVRE) {
        return erro(422, 'MODELO_TEXTO_NAO_CABE', MENSAGEM.MODELO_TEXTO_NAO_CABE, {
          campo: CAMPO_LIVRE[modelo.secao],
          limite: TETO_DO_TEXTO_LIVRE,
          disponivel: Math.max(0, TETO_DO_TEXTO_LIVRE - [...escrito].length - 2),
        })
      }
      if (modelo.texto) escreverTextoLivre(r, modelo.secao, junto)

      const aplicacao: ModeloAplicado = {
        id: `demo-aplicacao-modelo-${r.id}-${atuais.length + 1}-${modelo.id}`,
        secao: modelo.secao,
        modeloId: modelo.id,
        modeloNome: modelo.nome,
        modeloVersao: modelo.versao,
        modeloEscopo: modelo.escopo,
        textoAnexado: modelo.texto,
        ordem: atuais.filter((item) => item.secao === modelo.secao).length + 1,
        aplicadoEm: agoraIso(),
        aplicadoPor: { profissionalId: MARINA, nome: pessoaDaEquipe(USUARIO_ID)?.nome ?? '' },
        campos: modelo.campos.map((campo) => ({
          ...campo,
          id: `${campo.id}-${r.id}`,
          valor: null,
          referencia: null,
        })),
      }
      APLICACOES.set(r.id, [...atuais, aplicacao])
      r.versao += 1
      r.nuncaAberto = false
      marcarEdicao(r, modelo.secao)
      return ok(
        {
          id: r.id,
          versao: r.versao,
          semMudanca: false,
          lock: estadoDaEdicao(r, corpo.dispositivoId ?? null).lock,
          aplicacao,
          textoAnexadoEm: modelo.texto ? CAMPO_LIVRE[modelo.secao] : null,
        },
        201,
      )
    }),
  )

  rota(
    'POST',
    `${ATENDIMENTO}/modelos/:aplicacaoId/remover`,
    comAtendimento((r, pedido) => {
      const corpo = corpoDe<{ versao: number; dispositivoId: string; dispositivoRotulo: string }>(
        pedido,
      )
      const trava = travaDaGravacao(r, corpo)
      if (trava) return trava
      const atuais = aplicacoesDe(r.id)
      const alvo = atuais.find((aplicacao) => aplicacao.id === pedido.params.aplicacaoId)
      if (!alvo) return naoAchado()
      /* O texto que o modelo trouxe fica: ele já é do atendimento. */
      APLICACOES.set(
        r.id,
        atuais.filter((aplicacao) => aplicacao.id !== alvo.id),
      )
      r.versao += 1
      marcarEdicao(r, alvo.secao)
      return ok({
        id: r.id,
        versao: r.versao,
        semMudanca: false,
        lock: estadoDaEdicao(r, corpo.dispositivoId ?? null).lock,
      })
    }),
  )
}

/* --------------------------------------------- as respostas e a evolução no PATCH (3.6) */

function recusa(reason: string, indice: number): Resposta {
  return erro(400, 'ATENDIMENTO_INVALIDO', MENSAGEM.RESPOSTA, {
    reason,
    campo: `modelos.respostas.${indice}.valor`,
  })
}

/** A resposta normalizada para o tipo do campo, ou o motivo da recusa. */
function respostaDe(campo: CampoAplicado, valor: unknown): { valor: ValorDoCampo } | string {
  if (valor === null) return { valor: null }
  switch (campo.tipo) {
    case 'TEXTO_CURTO':
    case 'TEXTO_LONGO': {
      if (typeof valor !== 'string') return 'TIPO_ERRADO'
      const limite = campo.tipo === 'TEXTO_CURTO' ? 120 : 1000
      if ([...valor].length > limite) return 'TEXTO_LONGO_DEMAIS'
      return { valor: valor.trim() || null }
    }
    case 'NUMERO': {
      if (typeof valor !== 'number' || !Number.isFinite(valor)) return 'TIPO_ERRADO'
      if (
        (campo.minimo != null && valor < campo.minimo) ||
        (campo.maximo != null && valor > campo.maximo)
      ) {
        return 'FORA_DOS_LIMITES'
      }
      const casas = (String(valor).split('.')[1] ?? '').length
      if (casas > (campo.casasDecimais ?? 0)) return 'CASAS_DEMAIS'
      return { valor }
    }
    case 'SIM_NAO':
      return typeof valor === 'boolean' ? { valor } : 'TIPO_ERRADO'
    case 'DATA':
      if (typeof valor !== 'string') return 'TIPO_ERRADO'
      return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? { valor } : 'DATA_INVALIDA'
    case 'ESCOLHA_UNICA':
    case 'ESCOLHA_MULTIPLA': {
      if (!Array.isArray(valor) || valor.some((item) => typeof item !== 'string')) {
        return 'TIPO_ERRADO'
      }
      if (campo.tipo === 'ESCOLHA_UNICA' && valor.length > 1) return 'TIPO_ERRADO'
      if (new Set(valor).size !== valor.length) return 'OPCAO_REPETIDA'
      if (valor.some((item) => !campo.opcoes.includes(item))) return 'OPCAO_INEXISTENTE'
      return { valor: valor.length ? (valor as string[]) : null }
    }
  }
  return 'TIPO_ERRADO'
}

/**
 * O PATCH do atendimento com `dados.modelos.respostas` (qualquer parte com modelo) e a seção
 * `EVOLUCAO` (`dados.texto`): tudo ou nada, como a API. Devolve se algo mudou, ou o erro; o resto
 * dos `dados` segue para a seção de sempre.
 */
export function gravarModelosNaGravacao(
  r: RegistroDoAtendimento,
  secao: string,
  dados: Record<string, unknown>,
): { mudou: boolean } | Resposta {
  const { respostas } = (dados.modelos ?? {}) as { respostas?: unknown }
  const novas: { campo: CampoAplicado; valor: ValorDoCampo }[] = []
  if (respostas !== undefined) {
    if (!Array.isArray(respostas) || respostas.length < 1 || respostas.length > 150) {
      return erro(400, 'ATENDIMENTO_INVALIDO', MENSAGEM.RESPOSTA, {
        reason: 'RESPOSTAS_INVALIDAS',
        campo: 'modelos.respostas',
      })
    }
    const daSecao = aplicacoesDe(r.id).filter((aplicacao) => aplicacao.secao === secao)
    const vistos = new Set<string>()
    for (const [i, resposta] of (respostas as { campoId?: string; valor?: unknown }[]).entries()) {
      const campo = daSecao
        .flatMap((aplicacao) => aplicacao.campos)
        .find((item) => item.id === resposta.campoId)
      if (!campo) return naoAchado()
      if (vistos.has(campo.id)) return recusa('CAMPO_REPETIDO', i)
      vistos.add(campo.id)
      const lida = respostaDe(campo, resposta.valor ?? null)
      if (typeof lida === 'string') return recusa(lida, i)
      novas.push({ campo, valor: lida.valor })
    }
  }

  let texto: string | null | undefined
  if (secao === 'EVOLUCAO' && dados.texto !== undefined) {
    if (dados.texto !== null && typeof dados.texto !== 'string') {
      return erro(400, 'ATENDIMENTO_INVALIDO', MENSAGEM.RESPOSTA, {
        reason: 'TIPO_ERRADO',
        campo: 'texto',
      })
    }
    texto = typeof dados.texto === 'string' ? dados.texto.trim() || null : null
    if (texto && [...texto].length > TETO_DO_TEXTO_LIVRE) {
      return erro(400, 'ATENDIMENTO_INVALIDO', MENSAGEM.RESPOSTA, {
        reason: 'TEXTO_LONGO_DEMAIS',
        campo: 'texto',
      })
    }
  }

  let mudou = false
  for (const { campo, valor } of novas) {
    if (JSON.stringify(campo.valor) === JSON.stringify(valor)) continue
    campo.valor = valor
    campo.referencia = referenciaDe(campo, valor)
    mudou = true
  }
  if (texto !== undefined && (EVOLUCOES.get(r.id) ?? null) !== texto) {
    EVOLUCOES.set(r.id, texto)
    mudou = true
  }

  return { mudou }
}

export function registrarModelosDeProntuario() {
  registrarDoEscopo('CLINICA', `${CLINICA}/modelos-de-prontuario`)
  registrarDoEscopo('PESSOAL', `${CLINICA}/meus-modelos-de-prontuario`)
  registrarNoAtendimento()
}
