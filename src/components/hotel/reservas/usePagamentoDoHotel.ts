/**
 * O pagamento do hotel com a forma (PJ-OJJOMM, guia do financeiro integrado, "Hotel: o pagamento
 * com a forma"): o confirmar e o check-out mandam `pagamento` com a forma do que entrou agora (a
 * diferença para o pago de antes), junto com a `versao` que a tela leu. A diferença vira pagamento
 * na conta da reserva junto com o registro do hotel, ou nada entra.
 *
 * - Só quem tem `caixa.operar` vê a forma; sem ela (o cuidador), o hotel registra como antes e a
 *   conta recebe o valor como "Outro".
 * - A chave do pagamento é de uma ação: a mesma no reenvio depois da queda de rede, outra depois de
 *   uma recusa da API ou de mudar o pedido. É um UUID, nunca com os prefixos `hotel-` e `pix-`.
 * - Os erros do financeiro dizem o que fazer: abrir o caixa, ir à conta da reserva, recarregar.
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import {
  escolhaVazia,
  faltaNaEscolha,
  novaChaveDoPagamento,
  pagamentoDaEscolha,
  type EscolhaDaForma,
} from '@/components/financeiro/forma-do-pagamento'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import type { PagamentoNaConta } from '@/service/parceiro/financeiro-service'

/** O que a tela faz com o erro, além de mostrar a mensagem. */
export type ErroDoPagamento = {
  codigo: string
  mensagem: string
  /** A reserva mudou por fora (ou o pagamento já existia com outros dados): reler a reserva. */
  recarregar: boolean
  /** O dinheiro precisa do caixa aberto: a forma mostra o "Abrir caixa". */
  caixaFechado: boolean
  /** Baixar o pago de reserva com conta é estorno na conta: o botão leva até ela. */
  irParaAConta: boolean
}

export function usePagamentoDoHotel() {
  const { t } = useI18n()
  const { store } = useParceiroPortal()

  const veOCaixa = computed(() => store.temPermissao('caixa.operar'))
  const escolha = ref<EscolhaDaForma>(escolhaVazia())

  let chave: string | null = null
  let pedidoDaChave = ''

  function preparar() {
    escolha.value = escolhaVazia()
    chave = null
    pedidoDaChave = ''
  }

  /** A forma vai junto só com dinheiro novo e para quem opera o caixa. */
  function levaForma(entraCentavos: number) {
    return veOCaixa.value && entraCentavos > 0
  }

  function falta(entraCentavos: number) {
    return levaForma(entraCentavos) ? faltaNaEscolha(escolha.value, entraCentavos) : ''
  }

  /** O `pagamento` do corpo, ou nada. O mesmo pedido repete a chave; outro pedido ganha outra. */
  function pagamento(entraCentavos: number): PagamentoNaConta | undefined {
    if (!levaForma(entraCentavos)) return undefined
    const pedido = JSON.stringify({ ...pagamentoDaEscolha(escolha.value, ''), entraCentavos })
    if (!chave || pedido !== pedidoDaChave) {
      chave = novaChaveDoPagamento()
      pedidoDaChave = pedido
    }
    return pagamentoDaEscolha(escolha.value, chave)
  }

  /** Deu certo, ou a API recusou: a próxima tentativa é outra ação, com outra chave. */
  function encerrarAcao() {
    chave = null
    pedidoDaChave = ''
  }

  function lerErro(err: unknown, generico: string): ErroDoPagamento {
    const lido = lerErroDoFinanceiro(err, generico)
    /* Sem rede, o pedido pode ter chegado: o reenvio leva a mesma chave. Com resposta, outra. */
    if (lido.status !== 0) encerrarAcao()
    const proprio = [
      'CAIXA_NAO_ABERTO',
      'RESERVA_PAGAMENTO_NA_CONTA',
      'RECEBIMENTO_REPETIDO_DIVERGENTE',
    ].includes(lido.codigo)
    return {
      codigo: lido.codigo,
      mensagem: proprio ? t(`reservasDoHotel.pagamento.erros.${lido.codigo}`) : lido.mensagem,
      recarregar:
        lido.codigo === 'RESERVA_ALTERADA' || lido.codigo === 'RECEBIMENTO_REPETIDO_DIVERGENTE',
      caixaFechado: lido.codigo === 'CAIXA_NAO_ABERTO',
      irParaAConta: lido.codigo === 'RESERVA_PAGAMENTO_NA_CONTA',
    }
  }

  return { veOCaixa, escolha, preparar, levaForma, falta, pagamento, encerrarAcao, lerErro }
}
