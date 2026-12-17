/**
 * A chave de tela da ajuda: cada rota do portal manda a chave da tabela 1.6 do guia, exatamente, e
 * a tela fora do catálogo da API fica sem chave (sem pedir a central inteira no lugar dela).
 */
import { describe, expect, it } from 'vitest'

import { caminhoDaTela, chaveDaTela } from '../telas-da-ajuda'

describe('chaveDaTela', () => {
  it.each([
    ['/inicio', 'inicio'],
    ['/clinica/meu-dia', 'clinica.hoje'],
    ['/clinica/agenda', 'clinica.agenda'],
    ['/clinica/pedidos', 'clinica.pedidos'],
    ['/clinica/pacientes', 'clinica.pacientes'],
    ['/clinica/paciente/novo', 'clinica.paciente-novo'],
    ['/clinica/paciente/importar', 'clinica.importar'],
    ['/clinica/paciente/pet-1/historico', 'clinica.paciente'],
    ['/clinica/ficha/pet-1', 'clinica.paciente'],
    ['/clinica/atendimento/at-1', 'clinica.atendimento'],
    ['/clinica/atendimento/at-1/cirurgia', 'clinica.atendimento'],
    ['/clinica/copias-do-prontuario', 'clinica.copias'],
    ['/clinica/internacao/plantao', 'clinica.internacao'],
    ['/clinica/retornos-pendentes', 'clinica.retornos'],
    ['/hotel/painel', 'hotel.painel'],
    ['/hotel/reserva/r-1', 'hotel.reserva'],
    ['/hotel/hospedagem/h-1', 'hotel.hospedagem'],
    ['/hotel/rotina-padrao', 'hotel.rotina-padrao'],
    ['/ong/animal/a-1', 'ong.animal'],
    ['/parceiro/carteira/saques/s-1', 'portal.carteira'],
    ['/parceiro/equipe', 'portal.equipe'],
    ['/perfil', 'conta.perfil'],
    ['/settings', 'conta.configuracoes'],
    ['/suporte/chamados', 'suporte.chamados'],
    ['/suporte/chamados/c-1', 'suporte.chamado'],
    ['/ajuda', 'ajuda'],
    ['/ajuda/primeiros-passos', 'ajuda'],
  ])('%s → %s', (caminho, chave) => {
    expect(chaveDaTela(caminho)).toBe(chave)
  })

  it('a barra no fim e a query não mudam a chave', () => {
    expect(chaveDaTela('/clinica/agenda/')).toBe('clinica.agenda')
    expect(chaveDaTela('/clinica/agenda?dia=2026-12-17')).toBe('clinica.agenda')
  })

  it('os indicados moram numa aba da Divulgação e têm chave própria', () => {
    expect(chaveDaTela('/parceiro/divulgacao')).toBe('portal.divulgacao')
    expect(chaveDaTela('/parceiro/divulgacao', { aba: 'indicados' })).toBe('portal.indicados')
  })

  it('tela fora do catálogo da API fica sem chave', () => {
    expect(chaveDaTela('/clinica/orcamentos')).toBeNull()
    expect(chaveDaTela('/clinica/kits')).toBeNull()
    expect(chaveDaTela('/lgpd/consentimentos')).toBeNull()
  })
})

describe('caminhoDaTela (o tour vai até a tela do passo)', () => {
  it.each([
    'inicio',
    'clinica.hoje',
    'clinica.agenda',
    'clinica.pedidos',
    'clinica.pacientes',
    'clinica.internacao',
    'clinica.vacinas',
    'hotel.painel',
    'hotel.rotina',
    'ong.animais',
    'ong.entregas',
    'portal.equipe',
    'portal.estabelecimento',
    'portal.auditoria',
    'portal.indicados',
    'suporte.chamados',
    'ajuda',
  ])('%s: o caminho volta para a mesma chave', (chave) => {
    const caminho = caminhoDaTela(chave)!
    const [rota, query = ''] = caminho.split('?')

    expect(chaveDaTela(rota!, Object.fromEntries(new URLSearchParams(query)))).toBe(chave)
  })

  it('os módulos moram no Início; tela com id e chave desconhecida ficam sem caminho', () => {
    expect(caminhoDaTela('portal.modulos')).toBe('/inicio')
    expect(caminhoDaTela('clinica.atendimento')).toBeNull()
    expect(caminhoDaTela('hotel.reserva')).toBeNull()
    expect(caminhoDaTela('nao-existe')).toBeNull()
  })
})
