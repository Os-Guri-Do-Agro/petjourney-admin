/**
 * O gráfico de um parâmetro na ficha (PJ-SIA2RA; refeito em 20/12/2026): dois resultados do mesmo
 * dia com a data uma vez só e o detalhe que diz qual é qual e quanto mudou, as setas do teclado
 * passando de um ponto ao outro, e a legenda da faixa (ou a falta dela).
 */
import { mount, RouterLinkStub } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import i18n from '@/i18n'
import type { SerieDoParametro } from '@/service/parceiro/exames-service'

import GraficoDoParametro from '../GraficoDoParametro.vue'

i18n.global.locale.value = 'pt'

function serie(extra: Partial<SerieDoParametro> = {}): SerieDoParametro {
  return {
    codigo: 'CREATININA',
    nome: 'Creatinina',
    unidade: 'mg/dL',
    casas: 2,
    truncado: false,
    pontos: [
      {
        data: '2026-12-17',
        valor: 2.2,
        faixaMin: 0.8,
        faixaMax: 1.8,
        flag: 'ACIMA',
        resultadoId: 'r1',
      },
      {
        data: '2026-12-17',
        valor: 1.6,
        faixaMin: 0.8,
        faixaMax: 1.8,
        flag: 'DENTRO',
        resultadoId: 'r2',
      },
    ],
    ...extra,
  } as SerieDoParametro
}

function montar(s = serie()) {
  return mount(GraficoDoParametro, {
    props: { serie: s },
    attachTo: document.body,
    global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
  })
}

describe('GraficoDoParametro', () => {
  it('dois do mesmo dia: a data uma vez, e o detalhe diz qual é qual e quanto mudou', () => {
    const wrapper = montar()

    expect(wrapper.findAll('.gp__datas li').map((li) => li.text())).toEqual(['17/12'])
    const detalhe = wrapper.find('[data-detalhe]').text()
    expect(detalhe).toContain('1,6')
    expect(detalhe).toContain('Dentro')
    expect(detalhe).toContain('resultado 2 de 2 do dia')
    /* O sinal de menos de verdade, isolado da esquerda para a direita (o `ar` não o joga para o fim). */
    expect(detalhe).toContain('\u2066\u22120,6 mg/dL\u2069 desde o anterior')
    expect(wrapper.findComponent(RouterLinkStub).props('to')).toBe('/clinica/resultados/r2')
    expect(wrapper.find('[data-legenda]').text()).toBe('Faixa de referência: 0,8 a 1,8')
    /* O valor escrito ao lado dos dois pontos; o de fora da faixa com a seta. */
    const rotulos = wrapper.findAll('[data-rotulo]')
    expect(rotulos.map((r) => r.text())).toEqual(expect.arrayContaining(['1,6', '2,2']))
    expect(
      rotulos
        .find((r) => r.text() === '2,2')!
        .find('i.ph-arrow-up')
        .exists(),
    ).toBe(true)
    wrapper.unmount()
  })

  it('as setas passam de um ponto ao outro, e só o escolhido entra no Tab', async () => {
    const wrapper = montar()
    const pontos = () => wrapper.findAll('[data-ponto]')

    expect(pontos().map((p) => p.attributes('tabindex'))).toEqual(['-1', '0'])
    await pontos()[1]!.trigger('keydown', { key: 'ArrowLeft' })

    expect(pontos().map((p) => p.attributes('tabindex'))).toEqual(['0', '-1'])
    expect(document.activeElement).toBe(pontos()[0]!.element)
    const detalhe = wrapper.find('[data-detalhe]').text()
    expect(detalhe).toContain('2,2')
    expect(detalhe).toContain('Acima')
    expect(detalhe).toContain('resultado 1 de 2 do dia')
    expect(detalhe).not.toContain('desde o anterior')

    await pontos()[0]!.trigger('keydown', { key: 'End' })
    expect(wrapper.find('[data-detalhe]').text()).toContain('1,6')
    wrapper.unmount()
  })

  it('sem faixa, a legenda diz isso e o plano não desenha a faixa', () => {
    const s = serie()
    const wrapper = montar({
      ...s,
      pontos: s.pontos.map((p) => ({
        ...p,
        faixaMin: null,
        faixaMax: null,
        flag: 'SEM_REFERENCIA' as const,
      })),
    })

    expect(wrapper.find('[data-legenda]').text()).toBe('Sem faixa de referência')
    expect(wrapper.find('[data-faixa]').exists()).toBe(false)
    wrapper.unmount()
  })
})
