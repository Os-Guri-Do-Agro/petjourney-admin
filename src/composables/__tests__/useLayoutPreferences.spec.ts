/**
 * O formato do menu (na barra lateral ou no alto, desde 16/12/2026) é lido de três preferências
 * guardadas: onde o menu mora, o desenho da barra e a largura dela. Estes casos cobrem a ida e a
 * volta entre os formatos, o botão de recolher a barra (que continua sendo a barra lateral) e o
 * desenho dos Ladrilhos, que saiu e não volta pelo que ficou guardado no navegador.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import {
  LAYOUT_FORMATS,
  layoutFormat,
  navigatorLayout,
  navigatorStyle,
  navigatorWidth,
  setLayoutFormat,
  setNavigatorWidth,
} from '@/composables/useLayoutPreferences'

describe('formato do menu', () => {
  beforeEach(() => {
    navigatorLayout.value = 'lateral'
    navigatorStyle.value = 'secoes'
    navigatorWidth.value = 'auto'
  })

  it('a escolha é só entre a barra lateral e o menu no alto', () => {
    expect(LAYOUT_FORMATS).toEqual(['secoes', 'topo'])
  })

  it('nasce na barra lateral, recolhendo sozinha nas telas menores', () => {
    expect(layoutFormat.value).toBe('secoes')
    expect(navigatorWidth.value).toBe('auto')
  })

  it('o menu no alto vale sobre a largura da barra', () => {
    setNavigatorWidth('icones')
    setLayoutFormat('topo')

    expect(layoutFormat.value).toBe('topo')
  })

  it('recolher a barra pelo botão continua sendo a barra lateral', () => {
    setNavigatorWidth('icones')

    expect(layoutFormat.value).toBe('secoes')
  })

  it('escolher a barra lateral com ela recolhida volta à largura automática', () => {
    setLayoutFormat('topo')
    setNavigatorWidth('icones')
    setLayoutFormat('secoes')

    expect(navigatorLayout.value).toBe('lateral')
    expect(navigatorWidth.value).toBe('auto')
    expect(layoutFormat.value).toBe('secoes')
  })

  it('quem escolheu a barra sempre larga continua com ela ao voltar do alto', () => {
    setNavigatorWidth('larga')
    setLayoutFormat('topo')
    setLayoutFormat('secoes')

    expect(navigatorWidth.value).toBe('larga')
  })

  it('a escolha fica guardada no navegador', async () => {
    setLayoutFormat('topo')
    await nextTick()

    expect(window.localStorage.getItem('petjourney-navigator-layout')).toBe('topo')

    setLayoutFormat('secoes')
    await nextTick()

    expect(window.localStorage.getItem('petjourney-navigator-layout')).toBe('lateral')
  })

  it('os Ladrilhos guardados num navegador de antes abrem no desenho das seções', async () => {
    window.localStorage.setItem('petjourney-navigator-style', 'ladrilhos')
    vi.resetModules()

    const preferencias = await import('@/composables/useLayoutPreferences')

    expect(preferencias.navigatorStyle.value).toBe('secoes')
    expect(preferencias.layoutFormat.value).toBe('secoes')
  })
})
