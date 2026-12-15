/**
 * Os rótulos da LGPD da clínica (guia `lgpd-da-clinica.md`) nos 6 idiomas (`lgpd.*`): os seis tipos
 * de consentimento e o detalhe de cada um, o canal, a situação e quem encerrou.
 *
 * As datas da API vêm no fuso da clínica (`2026-12-09T21:28:55-03:00`): o dia e a hora saem do
 * próprio texto, sem passar pelo fuso de quem olha. Às 23h de Brasília, um computador em outro fuso
 * mostraria o dia seguinte.
 */
import { useI18n } from 'vue-i18n'

import { diaPorExtenso } from '@/components/cadastro/useRotulosDoCadastro'
import { INTL_LOCALE, type Locale } from '@/i18n/locales'
import type { LinhaDeConsentimento } from '@/service/parceiro/lgpd-service'

/** Os detalhes que têm nome na tela; outro valor (novo na API) aparece como veio. */
const ITENS_CONHECIDOS = new Set([
  'diarioCompleto',
  'peso',
  'notas',
  'documentos',
  'TERMO_CONSENTIMENTO',
  'TERMO_RECUSA',
  'TERMO_EUTANASIA',
  'BANHO',
  'PASSEIO_EXTERNO',
  'RECREACAO_EM_GRUPO',
  'FOTO_EM_REDE_SOCIAL',
  'ATENDIMENTO_VETERINARIO',
  'TRANSPORTE',
])

const CANAIS_CONHECIDOS = new Set(['APP', 'EMAIL', 'CODIGO', 'LINK', 'QR', 'BALCAO'])
const QUEM_ENCERRA = new Set(['RESPONSAVEL', 'CLINICA', 'SISTEMA'])

/** Os dois tipos que vêm do app, que ainda não manda a versão do texto aceito. */
const TIPOS_DO_APP = new Set(['VINCULO_COM_O_APP', 'LEITURA_DO_APP'])

/** O dia (`AAAA-MM-DD`) e a hora (`HH:MM`) do instante, como a clínica os vê. */
export function diaEHoraDaClinica(instante: string) {
  return { dia: instante.slice(0, 10), hora: instante.slice(11, 16) }
}

/** A versão do texto: "não registrada" só nos dois tipos do app; nos outros, sem versão é vazio. */
export function versaoNaoRegistrada(linha: Pick<LinhaDeConsentimento, 'tipo' | 'versao'>) {
  return !linha.versao && TIPOS_DO_APP.has(linha.tipo)
}

/** O cliente pediu a exclusão: o nome vem "Anonimizado", sem animal e sem quem assinou. */
export function linhaAnonimizada(linha: Pick<LinhaDeConsentimento, 'clienteNome'>) {
  return linha.clienteNome === 'Anonimizado'
}

export function useRotulosDaLgpd() {
  const { t, locale } = useI18n()

  function intl() {
    return INTL_LOCALE[locale.value as Locale]
  }

  function dia(valor: string | null) {
    return diaPorExtenso(valor, intl())
  }

  function tipo(valor: LinhaDeConsentimento['tipo']) {
    return t(`lgpd.consentimentos.tipo.${valor}`)
  }

  function item(valor: string | null) {
    if (!valor) return ''
    return ITENS_CONHECIDOS.has(valor) ? t(`lgpd.consentimentos.item.${valor}`) : valor
  }

  function canal(valor: string) {
    return CANAIS_CONHECIDOS.has(valor) ? t(`lgpd.consentimentos.canal.${valor}`) : valor
  }

  function estado(valor: LinhaDeConsentimento['estado']) {
    return t(`lgpd.consentimentos.estado.${valor}`)
  }

  /** "em 26 de nov. de 2026, pelo responsável". */
  function encerramento(linha: Pick<LinhaDeConsentimento, 'encerradoEm' | 'encerradoPor'>) {
    if (!linha.encerradoEm) return ''
    const quando = dia(diaEHoraDaClinica(linha.encerradoEm).dia)
    const por =
      linha.encerradoPor && QUEM_ENCERRA.has(linha.encerradoPor)
        ? t(`lgpd.consentimentos.encerradoPor.${linha.encerradoPor}`)
        : ''
    return por
      ? t('lgpd.consentimentos.encerradoEmPor', { dia: quando, por })
      : t('lgpd.consentimentos.encerradoEm', { dia: quando })
  }

  return { dia, tipo, item, canal, estado, encerramento, intl }
}
