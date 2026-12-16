/**
 * LGPD da clínica: o relatório de consentimentos dos responsáveis (lista com cursor e o CSV) e os
 * pedidos de dados do titular (a lista, o detalhe e o registro).
 *
 * As linhas saem dos clientes e pets da demonstração, com a mesma semente a cada carga: a ligação
 * com o app e o que a clínica lê dele, os termos clínicos e a gravação da consulta (a clínica de
 * exemplo não tem o Hotel ligado, então nada do check-in). O período segue a regra da API: sem
 * filtro, os últimos 90 dias da clínica; mais de 366 dias ou datas fora de ordem dão 400
 * `LGPD_PERIODO_INVALIDO`.
 */
import {
  DIAS_DO_PRAZO,
  type LinhaDeConsentimento,
  type PedidoDoTitular,
  type TipoDeConsentimento,
} from '@/service/parceiro/lgpd-service'

import { criarSorteio } from '../aleatorio'
import { CLIENTES, pacientesDoCliente } from '../base/cadastro'
import { EQUIPE } from '../base/clinica'
import { agoraIso, hoje, instante, somarDias } from '../relogio'
import { arquivo, corpoDe, erro, ok, paginar, rota } from '../roteador'

const LGPD = '/parceiro/portal/lgpd'

const PERIODO_MAXIMO = 366
const PERIODO_PADRAO = 90

/* ------------------------------------------------------------------------------- os dados */

const ITENS: Partial<Record<TipoDeConsentimento, readonly string[]>> = {
  LEITURA_DO_APP: ['diarioCompleto', 'peso', 'notas', 'documentos'],
  TERMO_CLINICO: ['TERMO_CONSENTIMENTO', 'TERMO_CONSENTIMENTO', 'TERMO_RECUSA', 'TERMO_EUTANASIA'],
}

const CONSENTIMENTOS: LinhaDeConsentimento[] = []

function hashDoTermo(n: number) {
  return `sha256:${(0x9e3779b1 * (n + 7)).toString(16).padStart(8, '0').slice(-8)}`
}

function montar() {
  const sorte = criarSorteio('lgpd')
  const equipe = EQUIPE.map((p) => p.nome)
  let n = 0

  function linha(
    tipo: TipoDeConsentimento,
    clienteId: string,
    clienteNome: string,
    pacienteId: string | null,
    pacienteNome: string | null,
    diasAtras: number,
  ) {
    n += 1
    const dia = somarDias(hoje(), -diasAtras)
    const hora = `${String(sorte.inteiro(8, diasAtras ? 18 : 9)).padStart(2, '0')}:${String(sorte.inteiro(0, 59)).padStart(2, '0')}`
    const itens = ITENS[tipo]
    const item = itens ? sorte.escolher(itens) : null
    const canal =
      tipo === 'VINCULO_COM_O_APP'
        ? sorte.escolher(['CODIGO', 'LINK', 'QR'] as const)
        : tipo === 'LEITURA_DO_APP'
          ? 'APP'
          : 'BALCAO'
    const revogado = tipo === 'LEITURA_DO_APP' && sorte.chance(0.25)
    const encerrado = !revogado && tipo === 'VINCULO_COM_O_APP' && sorte.chance(0.1)
    const fim = Math.max(0, diasAtras - sorte.inteiro(1, 20))
    const concedido = !(tipo === 'TERMO_CLINICO' && item === 'TERMO_RECUSA')

    CONSENTIMENTOS.push({
      id: `demo-lgpd-${String(n).padStart(4, '0')}`,
      tipo,
      item,
      clienteId,
      clienteNome,
      responsavelAnterior: false,
      pacienteId,
      pacienteNome,
      data: instante(dia, hora),
      canal,
      versao: tipo === 'TERMO_CLINICO' ? hashDoTermo(n) : null,
      concedido,
      estado: revogado ? 'REVOGADO' : encerrado ? 'ENCERRADO' : 'VIGENTE',
      encerradoEm: revogado || encerrado ? instante(somarDias(hoje(), -fim), '09:15') : null,
      encerradoPor: revogado ? 'RESPONSAVEL' : encerrado ? 'CLINICA' : null,
      quem:
        tipo === 'TERMO_CLINICO' || tipo === 'GRAVACAO_DA_CONSULTA'
          ? sorte.chance(0.7)
            ? clienteNome
            : sorte.escolher(equipe)
          : null,
    })
  }

  CLIENTES.slice(0, 60).forEach((cliente) => {
    const pets = pacientesDoCliente(cliente.id)
    const pet = pets[0] ?? null
    const base = sorte.inteiro(0, 300)

    linha('VINCULO_COM_O_APP', cliente.id, cliente.nome, pet?.id ?? null, pet?.nome ?? null, base)
    if (sorte.chance(0.7)) {
      linha('LEITURA_DO_APP', cliente.id, cliente.nome, pet?.id ?? null, pet?.nome ?? null, base)
    }
    if (pet && sorte.chance(0.45)) {
      linha('TERMO_CLINICO', cliente.id, cliente.nome, pet.id, pet.nome, sorte.inteiro(0, 200))
    }
    if (pet && sorte.chance(0.2)) {
      linha(
        'GRAVACAO_DA_CONSULTA',
        cliente.id,
        cliente.nome,
        pet.id,
        pet.nome,
        sorte.inteiro(0, 120),
      )
    }
  })

  /* Um animal que mudou de dono: o registro antigo fica, sem o nome de ninguém. */
  const outro = CLIENTES[7]
  if (outro) {
    const pet = pacientesDoCliente(outro.id)[0]
    n += 1
    CONSENTIMENTOS.push({
      id: `demo-lgpd-${String(n).padStart(4, '0')}`,
      tipo: 'VINCULO_COM_O_APP',
      item: null,
      clienteId: null,
      clienteNome: null,
      responsavelAnterior: true,
      pacienteId: pet?.id ?? null,
      pacienteNome: pet?.nome ?? null,
      data: instante(somarDias(hoje(), -64), '14:20'),
      canal: 'QR',
      versao: null,
      concedido: true,
      estado: 'ENCERRADO',
      encerradoEm: instante(somarDias(hoje(), -30), '10:02'),
      encerradoPor: 'SISTEMA',
      quem: null,
    })
  }

  CONSENTIMENTOS.sort((a, b) => b.data.localeCompare(a.data) || b.id.localeCompare(a.id))
}

montar()

/* ------------------------------------------------------------------------------ as regras */

type Filtro = {
  tipo: string | null
  estado: string | null
  clienteId: string | null
  de: string
  ate: string
}

function filtroDe(query: URLSearchParams): Filtro | { invalido: 'de' | 'ate' } {
  const ate = query.get('ate') || hoje()
  const de = query.get('de') || somarDias(ate, -(PERIODO_PADRAO - 1))
  if (de > ate) return { invalido: 'de' }
  if (somarDias(de, PERIODO_MAXIMO - 1) < ate) return { invalido: 'ate' }
  return {
    tipo: query.get('tipo'),
    estado: query.get('estado'),
    clienteId: query.get('clienteId'),
    de,
    ate,
  }
}

function periodoInvalido(campo: 'de' | 'ate') {
  return erro(
    400,
    'LGPD_PERIODO_INVALIDO',
    'O período do relatório é inválido. Use datas em ordem e no máximo 366 dias.',
    { campo, maximoDias: PERIODO_MAXIMO },
  )
}

function filtrar(filtro: Filtro) {
  return CONSENTIMENTOS.filter((c) => {
    const dia = c.data.slice(0, 10)
    if (dia < filtro.de || dia > filtro.ate) return false
    if (filtro.tipo && c.tipo !== filtro.tipo) return false
    if (filtro.estado && c.estado !== filtro.estado) return false
    if (filtro.clienteId && c.clienteId !== filtro.clienteId) return false
    return true
  })
}

/* O CSV como a API escreve: BOM, `;`, CRLF, aspas quando precisa e `'` antes de fórmula. */
const CABECALHO = [
  'data',
  'tipo',
  'item',
  'cliente_id',
  'cliente',
  'responsavel_anterior',
  'paciente',
  'canal',
  'versao',
  'concedido',
  'estado',
  'encerrado_em',
  'encerrado_por',
  'quem',
]

function celula(valor: string | boolean | null) {
  if (valor === null) return ''
  let s = String(valor)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  if (/[;"\r\n]|^\s|\s$/.test(s)) s = `"${s.replace(/"/g, '""')}"`
  return s
}

function csvDe(linhas: LinhaDeConsentimento[]) {
  const corpo = [
    CABECALHO,
    ...linhas.map((c) => [
      c.data,
      c.tipo,
      c.item,
      c.clienteId,
      c.clienteNome,
      c.responsavelAnterior,
      c.pacienteNome,
      c.canal,
      c.versao,
      c.concedido,
      c.estado,
      c.encerradoEm,
      c.encerradoPor,
      c.quem,
    ]),
  ]
    .map((linha) => linha.map(celula).join(';'))
    .join('\r\n')
  return `\uFEFF${corpo}\r\n`
}

/* ------------------------------------------------------------------- pedidos do titular */

/*
 * Cinco pedidos de exemplo: um perto de vencer, um vencido, um pronto para entregar, um entregue e
 * um recusado. Registrar mexe na memória (até recarregar a página).
 */
const PEDIDOS: PedidoDoTitular[] = []

function pedidoDeExemplo(
  n: number,
  clienteIndice: number,
  diasAtras: number,
  extra: Partial<PedidoDoTitular>,
): PedidoDoTitular | null {
  const cliente = CLIENTES[clienteIndice]
  if (!cliente) return null
  const dataDoPedido = somarDias(hoje(), -diasAtras)
  return {
    id: `demo-titular-${String(n).padStart(3, '0')}`,
    clienteId: cliente.id,
    clienteNome: cliente.nome,
    status: 'ABERTO',
    canalDoPedido: 'PRESENCIAL',
    motivo: 'Pediu uma cópia de todos os dados do cadastro e das consultas.',
    identidadeConferida: true,
    recebidoEm: instante(dataDoPedido, '10:15'),
    dataDoPedido,
    venceEm: somarDias(dataDoPedido, DIAS_DO_PRAZO),
    vencido: somarDias(dataDoPedido, DIAS_DO_PRAZO) < hoje(),
    geracaoErro: null,
    prontoEm: null,
    expiraEm: null,
    pacoteDisponivel: false,
    pacoteTamanho: null,
    anexosIncluidos: 0,
    anexosFora: 0,
    baixadas: 0,
    baixadasMaximo: 5,
    entregueEm: null,
    canalDaEntrega: null,
    recusadoEm: null,
    motivoRecusa: null,
    encerradoNaExclusaoEm: null,
    ...extra,
  }
}

function montarPedidos() {
  const exemplos = [
    pedidoDeExemplo(1, 3, 13, { canalDoPedido: 'EMAIL' }),
    pedidoDeExemplo(2, 11, 17, {
      canalDoPedido: 'WHATSAPP',
      motivo: 'Quer saber quais dados a clínica guarda sobre a família e o gato.',
    }),
    pedidoDeExemplo(3, 5, 4, {
      status: 'PRONTO',
      prontoEm: instante(somarDias(hoje(), -1), '16:20'),
      expiraEm: instante(somarDias(hoje(), 6), '16:20'),
      pacoteDisponivel: true,
      pacoteTamanho: 184_320,
      anexosIncluidos: 4,
      baixadas: 1,
    }),
    pedidoDeExemplo(4, 9, 40, {
      status: 'ENTREGUE',
      canalDoPedido: 'TELEFONE',
      vencido: false,
      prontoEm: instante(somarDias(hoje(), -38), '11:00'),
      entregueEm: instante(somarDias(hoje(), -37), '09:30'),
      canalDaEntrega: 'EM_MAOS',
      baixadas: 1,
      anexosIncluidos: 2,
    }),
    pedidoDeExemplo(5, 14, 60, {
      status: 'RECUSADO',
      canalDoPedido: 'OUTRO',
      vencido: false,
      recusadoEm: instante(somarDias(hoje(), -58), '15:00'),
      motivoRecusa: 'Identidade não confirmada: quem pediu não era a titular do cadastro.',
    }),
  ]
  for (const exemplo of exemplos) if (exemplo) PEDIDOS.push(exemplo)
}

montarPedidos()

const STATUS_ABERTOS = new Set(['ABERTO', 'GERANDO', 'PRONTO'])

function pedidoPorId(id: string) {
  return PEDIDOS.find((p) => p.id === id) ?? null
}

/* ------------------------------------------------------------------------------ as rotas */

export function registrarLgpd() {
  rota('GET', `${LGPD}/pedidos-do-titular`, ({ query }) => {
    const abertos = (query.get('situacao') ?? 'ABERTOS') !== 'ENCERRADOS'
    const clienteId = query.get('clienteId')
    const lista = PEDIDOS.filter(
      (p) => STATUS_ABERTOS.has(p.status) === abertos && (!clienteId || p.clienteId === clienteId),
    ).sort((a, b) => b.recebidoEm.localeCompare(a.recebidoEm))
    return ok(paginar(lista, query, 30))
  })

  rota('GET', `${LGPD}/pedidos-do-titular/:id`, ({ params }) => {
    const pedido = pedidoPorId(params.id ?? '')
    if (!pedido) {
      return erro(403, 'OWNERSHIP_FORBIDDEN', 'Você não tem acesso a este pedido.')
    }
    return ok(pedido)
  })

  rota('POST', `${LGPD}/pedidos-do-titular`, (pedido) => {
    const corpo = corpoDe<{
      clienteId: string
      canal: PedidoDoTitular['canalDoPedido']
      motivo: string
      identidadeConferida: boolean
    }>(pedido)
    if (corpo.identidadeConferida !== true) {
      return erro(
        422,
        'EXPORTACAO_IDENTIDADE_NAO_CONFERIDA',
        'Confirme que conferiu a identidade de quem pede antes de registrar o pedido.',
      )
    }
    const aberto = PEDIDOS.find(
      (p) => p.clienteId === corpo.clienteId && STATUS_ABERTOS.has(p.status),
    )
    if (aberto) return ok({ pedido: aberto, jaExistia: true }, 201)
    const cliente = CLIENTES.find((c) => c.id === corpo.clienteId)
    if (!cliente) return erro(403, 'OWNERSHIP_FORBIDDEN', 'Você não tem acesso a este cliente.')
    const novo = pedidoDeExemplo(PEDIDOS.length + 1, CLIENTES.indexOf(cliente), 0, {
      canalDoPedido: corpo.canal ?? 'PRESENCIAL',
      motivo: String(corpo.motivo ?? '').trim(),
      recebidoEm: agoraIso(),
    })
    if (!novo) return erro(500, 'DEMONSTRACAO_FALHOU', 'A demonstração não conseguiu responder.')
    PEDIDOS.push(novo)
    return ok({ pedido: novo, jaExistia: false }, 201)
  })

  rota('GET', `${LGPD}/consentimentos`, ({ query }) => {
    const filtro = filtroDe(query)
    if ('invalido' in filtro) return periodoInvalido(filtro.invalido)
    const pagina = paginar(filtrar(filtro), query, 50)
    return ok({ ...pagina, de: filtro.de, ate: filtro.ate })
  })

  rota('GET', `${LGPD}/consentimentos.csv`, ({ query }) => {
    const filtro = filtroDe(query)
    if ('invalido' in filtro) return periodoInvalido(filtro.invalido)
    return arquivo(new Blob([csvDe(filtrar(filtro))], { type: 'text/csv; charset=utf-8' }))
  })
}
