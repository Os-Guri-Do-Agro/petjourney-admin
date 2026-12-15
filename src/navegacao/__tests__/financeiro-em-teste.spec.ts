import { describe, expect, it } from 'vitest'

import type { Permissao } from '@/service/parceiro/acesso-service'

import { financeiroAberto, permissoesNoPortal } from '../financeiro-em-teste'
import { podeAbrirCaminho } from '../rotas-dos-modulos'

/* O dono de uma casa com Clínica e Hotel: o dinheiro todo, a agenda e o hotel. */
const DO_DONO: Permissao[] = [
  'agenda.ler',
  'paciente.ler',
  'hotel.ler',
  'hotel.valores',
  'hotel.faturamento',
  'caixa.operar',
  'financeiro.ler',
  'financeiro.gerir',
  'precos.gerir',
  'fiscal.emitir',
  'repasse.proprio',
]

function acessoCom(permissoes: readonly Permissao[]) {
  const lista = new Set(permissoes)

  return {
    podeLer: () => true,
    temPermissao: (permissao: Permissao) => lista.has(permissao),
  }
}

const TELAS_DO_DINHEIRO = [
  '/clinica/caixa',
  '/clinica/caixa/sessao',
  '/clinica/financeiro/resumo',
  '/clinica/financeiro/a-pagar',
  '/clinica/repasses',
  '/clinica/repasses/meu',
  '/clinica/recebiveis',
  '/clinica/notas-fiscais',
]

describe('Financeiro em teste, só fora da produção (15/12/2026)', () => {
  it('fora da produção, a conta fica com as permissões que tem e as telas abrem', () => {
    expect(financeiroAberto(true)).toBe(true)
    expect(permissoesNoPortal(DO_DONO, true)).toEqual(DO_DONO)

    const acesso = acessoCom(permissoesNoPortal(DO_DONO, true))

    expect(TELAS_DO_DINHEIRO.filter((caminho) => !podeAbrirCaminho(caminho, acesso))).toEqual([])
  })

  it('em produção, sai só o dinheiro: as telas dele não abrem', () => {
    expect(financeiroAberto(false)).toBe(false)
    expect(permissoesNoPortal(DO_DONO, false)).toEqual([
      'agenda.ler',
      'paciente.ler',
      'hotel.ler',
      'hotel.valores',
      'hotel.faturamento',
    ])

    const acesso = acessoCom(permissoesNoPortal(DO_DONO, false))

    expect(TELAS_DO_DINHEIRO.filter((caminho) => podeAbrirCaminho(caminho, acesso))).toEqual([])
  })

  it('em produção, a agenda, os pacientes e o hotel seguem abrindo', () => {
    const acesso = acessoCom(permissoesNoPortal(DO_DONO, false))

    expect(podeAbrirCaminho('/clinica/agenda', acesso)).toBe(true)
    expect(podeAbrirCaminho('/clinica/pacientes', acesso)).toBe(true)
    expect(podeAbrirCaminho('/hotel/reservas', acesso)).toBe(true)
    expect(podeAbrirCaminho('/hotel/resumo', acesso)).toBe(true)
  })
})
