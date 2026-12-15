/**
 * LGPD da clínica: o relatório de consentimentos dos responsáveis (lista com cursor e o CSV).
 *
 * As linhas saem dos clientes e pets da demonstração, com a mesma semente a cada carga: a ligação
 * com o app e o que a clínica lê dele, os termos clínicos e a gravação da consulta (a clínica de
 * exemplo não tem o Hotel ligado, então nada do check-in). O período segue a regra da API: sem filtro, os últimos 90 dias da clínica; mais de
 * 366 dias ou datas fora de ordem dão 400 `LGPD_PERIODO_INVALIDO`.
 */
import type { LinhaDeConsentimento, TipoDeConsentimento } from '@/service/parceiro/lgpd-service'

import { criarSorteio } from '../aleatorio'
import { CLIENTES, pacientesDoCliente } from '../base/cadastro'
import { EQUIPE } from '../base/clinica'
import { hoje, instante, somarDias } from '../relogio'
import { arquivo, erro, ok, paginar, rota } from '../roteador'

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
  return `﻿${corpo}\r\n`
}

/* ------------------------------------------------------------------------------ as rotas */

export function registrarLgpd() {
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
