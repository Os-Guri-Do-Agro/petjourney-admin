/**
 * A marca de cada valor finalizado (abaixo, dentro, acima, crítico ou sem referência): o ícone e o tom
 * do selo. A mesma no resultado (`ValoresDoResultado`) e no gráfico da ficha (PJ-SIA2RA).
 */
import type { Flag } from '@/service/parceiro/exames-service'

export type Marca = { icone: string; tom: '' | 'ok' | 'atencao' | 'risco' }

export const MARCA: Record<Flag, Marca> = {
  ABAIXO: { icone: 'ph ph-arrow-down', tom: 'atencao' },
  ACIMA: { icone: 'ph ph-arrow-up', tom: 'atencao' },
  DENTRO: { icone: 'ph ph-check', tom: 'ok' },
  CRITICO_ABAIXO: { icone: 'ph ph-arrow-down', tom: 'risco' },
  CRITICO_ACIMA: { icone: 'ph ph-arrow-up', tom: 'risco' },
  SEM_REFERENCIA: { icone: 'ph ph-minus', tom: '' },
}

/** A classe do selo: o tom, ou o contorno quando a marca não tem tom. */
export function classeDoSelo(marca: Marca) {
  return marca.tom ? `ui-selo--${marca.tom}` : 'ui-selo--contorno'
}
