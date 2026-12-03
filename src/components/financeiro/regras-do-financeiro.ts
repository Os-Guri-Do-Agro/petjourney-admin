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
  /** O motivo fino do código (`TELEFONE_FIXO`, `CREDIARIO_ALEM_DO_LIVRE`...), quando vem. */
  reason: string
  /** O resto do corpo do erro: `reason`, `limiteBp`, `saldoCentavos`, `fechadoAte`... */
  detalhes: Readonly<Record<string, unknown>>
  status: number | null
}

/** A mensagem que a API mandou (no idioma da sessão) ou a frase da tela, se não veio nenhuma. */
export function lerErroDoFinanceiro(err: unknown, generico: string): ErroDoFinanceiro {
  if (err instanceof ApiError) {
    /* O `ApiError` guarda o `reason` num campo próprio: ele volta aqui e também nos detalhes. */
    return {
      codigo: err.codigo ?? '',
      mensagem: err.message || generico,
      reason: err.reason ?? '',
      detalhes: err.reason ? { ...err.detalhes, reason: err.reason } : err.detalhes,
      status: err.statusCode,
    }
  }

  return { codigo: '', mensagem: generico, reason: '', detalhes: {}, status: null }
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

/* ------------------------------------------------------------------------------------ datas */

/** Um dia do calendário em `AAAA-MM-DD` (a API conta o dia no fuso da clínica). */
export function diaDaApi(data: Date) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(
    data.getDate(),
  ).padStart(2, '0')}`
}

/** `AAAA-MM-DD` como data local, sem o deslocamento de um dia que o `new Date('AAAA-MM-DD')` dá. */
export function dataDoDia(dia: string) {
  const [ano, mes, d] = dia.split('-').map(Number)
  return new Date(ano ?? 1970, (mes ?? 1) - 1, d ?? 1)
}

/** A conta do cliente pelo nome: venda de balcão sem cliente, ou o cliente que pediu a exclusão. */
export function nomeDoClienteDaConta(
  conta: { clienteId: string | null; clienteNome?: string | null },
  t: (chave: string) => string,
) {
  if (!conta.clienteId) return t('financeiro.contasDoCliente.semCliente')
  return conta.clienteNome || t('financeiro.contasDoCliente.clienteRemovido')
}

/** "10%": pontos-base como percentual escrito, no idioma da sessão. */
export function percentualEscrito(bp: number, intl: string) {
  return new Intl.NumberFormat(intl, { style: 'percent', maximumFractionDigits: 2 }).format(
    bp / 10000,
  )
}

/**
 * O detalhe do `DESCONTO_ACIMA_DO_LIVRE`: o limite livre e o que foi pedido, para a pessoa ver o
 * quanto passou (a frase da API já diz a quem pedir).
 */
export function detalheDoTeto(
  detalhes: Readonly<Record<string, unknown>>,
  t: (chave: string, valores: Record<string, unknown>) => string,
  intl: string,
) {
  const limite = detalhes.limiteBp
  const pedido = detalhes.pedidoBp
  if (typeof limite !== 'number' || typeof pedido !== 'number') return ''
  return t('financeiro.desconto.teto', {
    limite: percentualEscrito(limite, intl),
    pedido: percentualEscrito(pedido, intl),
  })
}
