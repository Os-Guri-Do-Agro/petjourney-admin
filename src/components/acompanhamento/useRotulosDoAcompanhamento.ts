/**
 * O acompanhamento em palavras: a situação que o responsável contou (com o tom e o ícone), em que pé
 * está a pergunta (marcada, enviada, respondida, sem resposta, não saiu e por quê) e o relato
 * (apetite, fezes e urina com os rótulos da pré-consulta, que são os do Diário). As datas vêm no
 * fuso da clínica (a API manda o instante com o offset dela): a tela só corta o dia e a hora.
 */
import { useI18n } from 'vue-i18n'

import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import type { Acompanhamento, Situacao } from '@/service/parceiro/acompanhamento-service'

export const TOM_DA_SITUACAO: Record<Situacao, string> = {
  PIOR: 'ui-selo--atencao',
  IGUAL: '',
  MELHOR: 'ui-selo--ok',
}

export const ICONE_DA_SITUACAO: Record<Situacao, string> = {
  PIOR: 'ph ph-trend-down',
  IGUAL: 'ph ph-equals',
  MELHOR: 'ph ph-trend-up',
}

export const ICONE_DO_STATUS: Record<Acompanhamento['status'], string> = {
  AGENDADO: 'ph ph-clock',
  ENVIADO: 'ph ph-paper-plane-tilt',
  RESPONDIDO: 'ph ph-chat-circle-dots',
  SEM_RESPOSTA: 'ph ph-chat-slash',
  CANCELADO: 'ph ph-prohibit',
}

/** O dia e a hora da parede da clínica, sem passar pelo fuso de quem olha. */
export function diaEHoraDoInstante(instante: string) {
  return { dia: instante.slice(0, 10), hora: instante.slice(11, 16) }
}

export function useRotulosDoAcompanhamento() {
  const { t } = useI18n()
  const rotulos = useRotulosDoCadastro()

  function quando(instante: string | null) {
    if (!instante) return ''
    const { dia, hora } = diaEHoraDoInstante(instante)
    return t('acompanhamento.lista.diaEHora', { dia: rotulos.dia(dia), hora })
  }

  function situacao(valor: Situacao) {
    return t(`acompanhamento.situacao.${valor}`)
  }

  /** "Cirurgia · 1 dia depois": o atendimento e o dia da pergunta. */
  function deOnde(item: Acompanhamento) {
    return [
      t(`agenda.config.tipo.kind.${item.tipo}`),
      t('acompanhamento.politica.diaDepois', { n: item.diasApos }, item.diasApos),
    ].join(' · ')
  }

  /** Em que pé está a pergunta, numa frase. */
  function andamento(item: Acompanhamento) {
    switch (item.status) {
      case 'AGENDADO':
        return t('acompanhamento.status.AGENDADO', { quando: quando(item.disparoEm) })
      case 'ENVIADO':
        return item.respondivelAte
          ? t('acompanhamento.status.ENVIADO', {
              quando: quando(item.enviadoEm ?? item.disparoEm),
              ate: rotulos.dia(item.respondivelAte.slice(0, 10)),
            })
          : t('acompanhamento.status.ENVIADO_SEM_PRAZO', {
              quando: quando(item.enviadoEm ?? item.disparoEm),
            })
      case 'RESPONDIDO':
        return t('acompanhamento.status.RESPONDIDO', {
          quando: quando(item.resposta?.respondidoEm ?? null),
        })
      case 'SEM_RESPOSTA':
        return t('acompanhamento.status.SEM_RESPOSTA', {
          quando: quando(item.enviadoEm ?? item.disparoEm),
        })
      case 'CANCELADO':
        return item.motivoCancelamento
          ? t('acompanhamento.status.CANCELADO', {
              motivo: t(`acompanhamento.motivo.${item.motivoCancelamento}`),
            })
          : t('acompanhamento.status.CANCELADO_SEM_MOTIVO')
    }
    return ''
  }

  /** "Apetite: pouco · Fezes: mole": só o que o responsável marcou. */
  function detalhesDoRelato(resposta: NonNullable<Acompanhamento['resposta']>) {
    return [
      resposta.apetite &&
        t('acompanhamento.relato.apetite', {
          valor: t(`clinico.diario.alimentacao.${resposta.apetite}`),
        }),
      resposta.evacuacao &&
        t('acompanhamento.relato.fezes', {
          valor: t(`clinico.diario.fezes.${resposta.evacuacao}`),
        }),
      resposta.miccao &&
        t('acompanhamento.relato.urina', { valor: t(`clinico.diario.urina.${resposta.miccao}`) }),
    ]
      .filter(Boolean)
      .join(' · ')
  }

  /** "Contato em 16 de dez. às 10:30, por Dra. Ana". */
  function contato(registro: NonNullable<Acompanhamento['contato']>) {
    return registro.porNome
      ? t('acompanhamento.contato.feitoPor', {
          quando: quando(registro.registradoEm),
          nome: registro.porNome,
        })
      : t('acompanhamento.contato.feito', { quando: quando(registro.registradoEm) })
  }

  return { quando, situacao, deOnde, andamento, detalhesDoRelato, contato }
}
