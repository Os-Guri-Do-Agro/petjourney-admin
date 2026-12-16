/**
 * Como o pedido de exame e cada exame dele aparecem na tela (o atendimento e a fila da clínica): o
 * estado em palavra e em selo, e a linha de apoio com as datas.
 */
import { useI18n } from 'vue-i18n'

import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import type { ExameDoPedido, PedidoDeExame } from '@/service/parceiro/exames-service'

/** A partir de quantos dias o coletado sem resultado pede atenção (o contador do servidor). */
export const DIAS_ESPERANDO_ATENCAO = 7

export type SeloDoExame = { texto: string; tom: string; icone?: string }

export function usePedidosNaTela() {
  const { t } = useI18n()
  const rotulos = useRotulosDoCadastro()

  function estadoDoPedido(pedido: PedidoDeExame) {
    return t(`exames.status.${pedido.status}`)
  }

  function tomDoPedido(pedido: PedidoDeExame) {
    if (pedido.status === 'CONCLUIDO') return 'ui-selo--ok'
    if (pedido.status === 'CANCELADO') return 'ui-selo--contorno'
    if (pedido.status === 'COLETADO' && (pedido.aguardandoHaDias ?? 0) > DIAS_ESPERANDO_ATENCAO) {
      return 'ui-selo--atencao'
    }
    return ''
  }

  function metaDoPedido(pedido: PedidoDeExame) {
    const partes: string[] = []
    if (pedido.solicitadoPor) partes.push(t('exames.porQuem', { nome: pedido.solicitadoPor }))
    if (pedido.laboratorio) partes.push(pedido.laboratorio)
    if (pedido.coletadoEm)
      partes.push(t('exames.coletadoEm', { dia: rotulos.dia(pedido.coletadoEm) }))
    if (pedido.status === 'CANCELADO' && pedido.canceladoEm) {
      partes.push(t('exames.canceladoEm', { dia: rotulos.data(pedido.canceladoEm) }))
    }
    if (pedido.status === 'CONCLUIDO' && pedido.concluidoEm) {
      partes.push(t('exames.concluidoEm', { dia: rotulos.data(pedido.concluidoEm) }))
    }
    if (pedido.aguardandoHaDias !== null && pedido.aguardandoHaDias > 0) {
      partes.push(t('exames.esperandoHa', { n: pedido.aguardandoHaDias }, pedido.aguardandoHaDias))
    }
    return partes.join(' · ')
  }

  function metaDoExame(exame: ExameDoPedido) {
    const partes: string[] = []
    if (exame.grupo) partes.push(t(`exames.grupo.${exame.grupo}`))
    else partes.push(t('exames.foraDoCatalogo'))
    const r = exame.resultado
    if (r && r.status !== 'RASCUNHO' && r.foraDaFaixa > 0) {
      partes.push(t('exames.foraDaFaixa', { n: r.foraDaFaixa }, r.foraDaFaixa))
    }
    return partes.join(' · ')
  }

  /**
   * O estado do resultado: sem resultado, rascunho ou finalizado (e, no finalizado, o que pede). No
   * pedido cancelado, o exame sem resultado não ganha selo: o do pedido já diz tudo.
   */
  function selosDoExame(exame: ExameDoPedido, status?: PedidoDeExame['status']): SeloDoExame[] {
    const r = exame.resultado
    if (!r)
      return status === 'CANCELADO' ? [] : [{ texto: t('exames.estadoDoResultado.SEM'), tom: '' }]
    if (r.status === 'RASCUNHO') {
      return [
        { texto: t('exames.estadoDoResultado.RASCUNHO'), tom: '', icone: 'ph ph-pencil-simple' },
      ]
    }
    const selos: SeloDoExame[] = [
      {
        texto: r.retificacao
          ? t('exames.estadoDoResultado.RETIFICADO')
          : t('exames.estadoDoResultado.FINAL'),
        tom: 'ok',
        icone: 'ph ph-seal-check',
      },
    ]
    if (r.temCritico) {
      selos.unshift({
        texto: r.contatoRegistrado
          ? t('exames.estadoDoResultado.criticoComContato')
          : t('exames.estadoDoResultado.criticoSemContato'),
        tom: r.contatoRegistrado ? 'atencao' : 'risco',
        icone: 'ph ph-warning-octagon',
      })
    }
    if (r.liberado) {
      selos.push({
        texto: t('exames.estadoDoResultado.noApp'),
        tom: '',
        icone: 'ph ph-device-mobile',
      })
    }
    return selos
  }

  return { estadoDoPedido, tomDoPedido, metaDoPedido, metaDoExame, selosDoExame }
}
