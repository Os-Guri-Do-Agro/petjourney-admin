/**
 * A configuração fiscal na tela (PJ-DHUX1V): o corpo do `PUT /fiscal/configuracao` a partir do que
 * está salvo (o PUT grava tudo de uma vez) e o que falta para emitir, na ordem do checklist.
 */
import {
  O_QUE_FALTA,
  type ConfiguracaoFiscal,
  type NotaFiscal,
  type NovaConfiguracaoFiscal,
  type StatusDaNota,
} from '@/service/parceiro/financeiro-fiscal-service'

/**
 * O que está salvo, pronto para regravar com uma mudança (a emissão automática, por exemplo). O
 * próximo número da DPS fica de fora: ausente, a API mantém o contador (e não volta para trás se uma
 * nota saiu nesse meio-tempo). `null` quando a configuração ainda não foi salva.
 */
export function corpoDaConfiguracao(
  c: ConfiguracaoFiscal,
  mudancas: Partial<NovaConfiguracaoFiscal> = {},
): NovaConfiguracaoFiscal | null {
  if (
    !c.salva ||
    !c.cnpj ||
    !c.razaoSocial ||
    !c.inscricaoMunicipal ||
    !c.regime ||
    !c.codigoMunicipioIbge ||
    !c.uf ||
    !c.itemListaServico ||
    c.aliquotaIssBp === null
  ) {
    return null
  }

  return {
    cnpj: c.cnpj,
    razaoSocial: c.razaoSocial,
    nomeFantasia: c.nomeFantasia,
    inscricaoMunicipal: c.inscricaoMunicipal,
    inscricaoEstadual: c.inscricaoEstadual,
    regime: c.regime,
    codigoMunicipioIbge: c.codigoMunicipioIbge,
    uf: c.uf,
    itemListaServico: c.itemListaServico,
    codigoServicoMunicipal: c.codigoServicoMunicipal,
    cnae: c.cnae,
    aliquotaIssBp: c.aliquotaIssBp,
    issRetido: c.issRetido,
    serieRps: c.serieRps,
    ambiente: c.ambiente,
    provedor: 'FOCUS_NFE',
    emitirAoFechar: c.emitirAoFechar,
    textoPadraoDiscriminacao: c.textoPadraoDiscriminacao,
    ...mudancas,
  }
}

/** Os itens de `faltam` conhecidos, na ordem do checklist; o desconhecido vai no fim, como veio. */
export function oQueFalta(faltam: readonly string[]) {
  const conhecidos = O_QUE_FALTA.filter((x) => faltam.includes(x))
  const outros = faltam.filter((x) => !(O_QUE_FALTA as readonly string[]).includes(x))
  return [...conhecidos, ...outros]
}

/** Os dados fiscais estão completos (o que falta, se faltar, é só o token). */
export function dadosFiscaisProntos(c: ConfiguracaoFiscal) {
  return c.salva && c.faltam.every((x) => x === 'credencial')
}

/* ------------------------------------------------------------- a situação da nota na tela */

/**
 * Cor e ícone de cada situação (guia, seção 4): emitindo cinza, autorizada verde, rejeitada
 * vermelha, cancelada riscada. Valem na lista, no detalhe e na caixa da conta.
 */
export const SELO_DA_NOTA: Record<StatusDaNota, string> = {
  RASCUNHO: 'ui-selo--contorno',
  EMITINDO: 'ui-selo--contorno',
  AUTORIZADA: 'ui-selo--ok',
  REJEITADA: 'ui-selo--risco',
  CANCELADA: 'ui-selo--contorno',
}
export const LADRILHO_DA_NOTA: Record<StatusDaNota, string> = {
  RASCUNHO: 'ui-ladrilho--neutro',
  EMITINDO: 'ui-ladrilho--neutro',
  AUTORIZADA: 'ui-ladrilho--ok',
  REJEITADA: 'ui-ladrilho--risco',
  CANCELADA: 'ui-ladrilho--neutro',
}
export const ICONE_DA_NOTA: Record<StatusDaNota, string> = {
  RASCUNHO: 'ph ph-file-dashed',
  EMITINDO: 'ph ph-hourglass-medium',
  AUTORIZADA: 'ph ph-check-circle',
  REJEITADA: 'ph ph-x-circle',
  CANCELADA: 'ph ph-file-x',
}

/**
 * O nome da nota na tela: com número, "Nota nº 1007"; sem número, só a que está emitindo é "Nota em
 * emissão" (a rejeitada nunca teve número: vira "Nota da conta nº 88").
 */
export function tituloDaNota(
  nota: Pick<NotaFiscal, 'numero' | 'status' | 'comandaNumero'>,
  t: (chave: string, valores?: Record<string, unknown>) => string,
) {
  if (nota.numero) return t('financeiro.nota.numero', { numero: nota.numero })
  if (nota.status === 'EMITINDO') return t('financeiro.nota.semNumero')
  return nota.comandaNumero
    ? t('financeiro.notas.daConta', { numero: nota.comandaNumero })
    : t('financeiro.notas.semNumero')
}
