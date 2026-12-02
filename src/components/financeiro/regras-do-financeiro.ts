/**
 * O que as telas do financeiro repetem: o dinheiro (centavos da API, reais na tela) e a leitura do
 * erro da API (`codigo`, `message` já traduzida e os detalhes, como `reason`).
 */
import { useI18n } from 'vue-i18n'

import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { ApiError } from '@/service/api'

/** Os valores da API são centavos; o campo da tela é em reais (o `InputNumber` de moeda). */
export function reaisDeCentavos(centavos: number | null | undefined) {
  return typeof centavos === 'number' ? centavos / 100 : null
}

/** Reais da tela para centavos da API, sem o erro de ponto flutuante (19,99 * 100 = 1998,99...). */
export function centavosDeReais(reais: number | null | undefined) {
  return typeof reais === 'number' && Number.isFinite(reais) ? Math.round(reais * 100) : null
}

export type ErroDoFinanceiro = {
  codigo: string
  mensagem: string
  /** O resto do corpo do erro: `reason`, `limiteBp`, `saldoCentavos`, `fechadoAte`... */
  detalhes: Readonly<Record<string, unknown>>
  status: number | null
}

/** A mensagem que a API mandou (no idioma da sessão) ou a frase da tela, se não veio nenhuma. */
export function lerErroDoFinanceiro(err: unknown, generico: string): ErroDoFinanceiro {
  if (err instanceof ApiError) {
    return {
      codigo: err.codigo ?? '',
      mensagem: err.message || generico,
      detalhes: err.detalhes,
      status: err.statusCode,
    }
  }

  return { codigo: '', mensagem: generico, detalhes: {}, status: null }
}

/** O formato do dinheiro na tela: sempre real, no jeito de escrever do idioma da sessão. */
export function useDinheiro() {
  const rotulos = useRotulosDoCadastro()
  const { locale } = useI18n()

  function reais(centavos: number | null | undefined) {
    if (typeof centavos !== 'number') return ''

    return new Intl.NumberFormat(rotulos.intl() ?? locale.value, {
      style: 'currency',
      currency: 'BRL',
    }).format(centavos / 100)
  }

  return { reais, intl: rotulos.intl }
}
