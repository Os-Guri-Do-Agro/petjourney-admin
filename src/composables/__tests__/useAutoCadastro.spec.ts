/**
 * O auto-cadastro no portal (PJ-CDAZ5T): os termos e a verificação saem do `/eu`. Só o DONO aceita
 * os termos; a versão que mudou na API (409) relê o `/eu`; sem os dois campos (API antiga) não há o
 * que pedir.
 */
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/service/api'
import type { EuNoParceiro } from '@/service/parceiro/acesso-service'
import type { PortalDashboard } from '@/service/parceiro/types'
import { useParceiroStore } from '@/stores/parceiro'

import { useAutoCadastro } from '../useAutoCadastro'

type Servico = typeof import('@/service/parceiro/acesso-service')

const servico = vi.hoisted(() => ({
  aceitarTermosDoParceiro: vi.fn<Servico['aceitarTermosDoParceiro']>(),
  obterEuNoParceiro: vi.fn<Servico['obterEuNoParceiro']>(),
}))

vi.mock('@/service/parceiro/acesso-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))

const URL_DOS_TERMOS = 'https://petjourney.health/termos-do-parceiro'

const PENDENTES = { versaoAtual: '2026-12-10', url: URL_DOS_TERMOS, aceita: false, aceitoEm: null }

function casa(
  papel: 'DONO' | 'OPERADOR',
  eu: Partial<Pick<EuNoParceiro, 'termos' | 'verificado' | 'identidade'>> = {},
) {
  const store = useParceiroStore()

  store.setParceiroId('p1')
  store.dashboard = { papel } as unknown as PortalDashboard
  store.eu = {
    termos: PENDENTES,
    verificado: { ok: false, comoResolver: 'IDENTIDADE' },
    identidade: null,
    ...eu,
  } as unknown as EuNoParceiro
  store.loadState = 'ready'

  return store
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  servico.aceitarTermosDoParceiro.mockReset()
  servico.obterEuNoParceiro.mockReset()
})

describe('termos do parceiro', () => {
  it('o DONO aceita a versão que a tela mostrou, e o pedido some', async () => {
    const store = casa('DONO')
    servico.aceitarTermosDoParceiro.mockResolvedValue({
      versaoAtual: '2026-12-10',
      url: URL_DOS_TERMOS,
      aceita: true,
      aceitoEm: '2026-12-15T10:00:00-04:00',
    })

    const auto = useAutoCadastro()
    expect(auto.termosPendentes.value).toBe(true)
    expect(auto.podeAceitarTermos.value).toBe(true)

    await auto.aceitarTermos()

    expect(servico.aceitarTermosDoParceiro).toHaveBeenCalledExactlyOnceWith('2026-12-10', {
      parceiroId: 'p1',
    })
    expect(store.eu?.termos).toEqual({
      versaoAtual: '2026-12-10',
      url: URL_DOS_TERMOS,
      aceita: true,
      aceitoEm: '2026-12-15T10:00:00-04:00',
    })
    expect(auto.termosPendentes.value).toBe(false)
    expect(auto.erroDoAceite.value).toBe('')
  })

  it('a versão mudou na API (409): mostra a frase e relê o /eu com a versão vigente', async () => {
    const store = casa('DONO')
    servico.aceitarTermosDoParceiro.mockRejectedValue(
      new ApiError('Os termos do parceiro mudaram.', 409, 'Conflict', undefined, {
        codigo: 'PARCEIRO_TERMOS_VERSAO_DESATUALIZADA',
      }),
    )
    servico.obterEuNoParceiro.mockResolvedValue({
      termos: { ...PENDENTES, versaoAtual: '2027-01-05' },
    } as unknown as EuNoParceiro)

    const auto = useAutoCadastro()
    await auto.aceitarTermos()

    expect(auto.erroDoAceite.value).toBe('Os termos do parceiro mudaram.')
    expect(servico.obterEuNoParceiro).toHaveBeenCalledOnce()
    expect(store.eu?.termos?.versaoAtual).toBe('2027-01-05')
    expect(auto.termosPendentes.value).toBe(true)
  })

  it('outro papel vê o pedido sem poder aceitar', async () => {
    casa('OPERADOR')

    const auto = useAutoCadastro()
    await auto.aceitarTermos()

    expect(auto.termosPendentes.value).toBe(true)
    expect(auto.podeAceitarTermos.value).toBe(false)
    expect(servico.aceitarTermosDoParceiro).not.toHaveBeenCalled()
  })

  it('termos aceitos, ou a API antiga sem o campo: nada a pedir', () => {
    casa('DONO', { termos: { ...PENDENTES, aceita: true, aceitoEm: '2026-12-11T09:00:00Z' } })
    expect(useAutoCadastro().termosPendentes.value).toBe(false)

    setActivePinia(createPinia())
    casa('DONO', { termos: undefined })
    expect(useAutoCadastro().termosPendentes.value).toBe(false)
  })
})

describe('verificação', () => {
  it('sem a identidade do dono aprovada, o DONO verifica; com ela em análise, espera', () => {
    casa('DONO')
    expect(useAutoCadastro().verificado.value).toBe(false)
    expect(useAutoCadastro().caminhoDaVerificacao.value).toBe('verificar')

    setActivePinia(createPinia())
    casa('DONO', { identidade: { status: 'EM_ANALISE' } as EuNoParceiro['identidade'] })
    expect(useAutoCadastro().caminhoDaVerificacao.value).toBe('emAnalise')
  })

  it('outro papel depende de um dono', () => {
    casa('OPERADOR')
    expect(useAutoCadastro().caminhoDaVerificacao.value).toBe('comODono')
  })

  it('verificado, a API antiga sem o campo ou o /eu ainda não lido: não pede nada', () => {
    casa('DONO', { verificado: { ok: true, comoResolver: null } })
    expect(useAutoCadastro().verificado.value).toBe(true)

    setActivePinia(createPinia())
    casa('DONO', { verificado: undefined })
    expect(useAutoCadastro().verificado.value).toBe(true)

    setActivePinia(createPinia())
    const store = casa('DONO')
    store.loadState = 'loading'
    expect(useAutoCadastro().verificado.value).toBe(true)
    expect(useAutoCadastro().termosPendentes.value).toBe(false)
  })
})
