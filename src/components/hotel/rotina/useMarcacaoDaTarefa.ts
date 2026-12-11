/**
 * Marcar a prancheta do hotel (E7-05a, guia e7 42): o "Feito" de um toque, que só abre a gaveta
 * quando a API pede confirmação (antes da hora, dose perto da anterior); o "Não feito", sempre pela
 * gaveta (motivo); o desfazer de quem registrou; e a ronda, que manda só os ids que a tela mostrou.
 *
 * O padrão de resposta das telas (teste do Luís, 10/12/2026): o botão tocado gira e a lista fica
 * "Atualizando" **da chamada até a releitura chegar** (`ocupada` e `atualizando`); a tarefa só muda
 * de lugar quando a lista nova está na tela, e aí vem o aviso ("Tarefa feita · Água 18:00 · Thor").
 * Antes, o botão parava de girar logo depois da chamada e a tarefa continuava pendente na tela por
 * mais 1 ou 2 segundos, até a releitura (item 1.1). O erro também vira aviso, com a frase da API.
 */
import { useToast } from 'primevue/usetoast'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import { novaChaveDeIdempotencia } from '@/service/idempotencia'
import {
  desfazerTarefa,
  marcarRonda,
  marcarTarefa,
  RONDA_MAX,
  type TarefaDaPrancheta,
} from '@/service/parceiro/hotel-rotina-service'

import type { PedidoDeMarcacao } from './MarcarTarefaGaveta.vue'
import { emLotes } from './rotina-do-hotel'
import { useRotulosDaRotina } from './useRotulosDaRotina'

/** Os códigos em que a prancheta na tela ficou velha: o aviso vai e ela se relê. */
const RELER = new Set([
  'TAREFA_JA_REGISTRADA',
  'TAREFA_SUSPENSA',
  'TAREFA_RETIRADA',
  'TAREFA_ANIMAL_INTERNADO',
  'HOSPEDAGEM_ENCERRADA',
  'RONDA_INCONSISTENTE',
  'MEDICACAO_NAO_ACEITA_LOTE',
  'OWNERSHIP_FORBIDDEN',
])

/**
 * Relê a tela depois de uma marcação. Recebe a tarefa como a API a devolveu, para a tela usá-la se a
 * releitura falhar (ou nada, quando só a releitura importa). Pode devolver uma promessa: o botão e
 * o "Atualizando" esperam por ela.
 */
export type AoMudarAPrancheta = (tarefa?: TarefaDaPrancheta) => unknown

export function useMarcacaoDaTarefa(aoMudar: AoMudarAPrancheta) {
  const { t, te } = useI18n()
  const toast = useToast()
  const { parceiroQuery } = useParceiroPortal()
  const rotulos = useRotulosDaRotina()

  const pedido = ref<PedidoDeMarcacao | null>(null)
  const gavetaAberta = ref(false)
  /** O id da tarefa (ou a chave da ronda) com o botão girando: da chamada até a releitura chegar. */
  const ocupada = ref<string | null>(null)
  /** A lista relendo depois de uma marcação: a tela põe o "Atualizando" por cima dela. */
  const atualizando = ref(false)
  /* Uma chave por tarefa: o duplo toque no "Feito" repete a resposta, não registra duas vezes. */
  const chaves = new Map<string, string>()

  const hora = (iso: string) => iso.slice(11, 16)

  function avisar(severidade: 'success' | 'warn' | 'error', resumo: string, detalhe?: string) {
    toast.add({
      severity: severidade,
      summary: resumo,
      detail: detalhe,
      life: severidade === 'success' ? 3000 : 6000,
    })
  }

  /** "Água 18:00 · Thor": a tarefa e o animal, no detalhe do aviso. */
  const qual = (tarefa: TarefaDaPrancheta) => `${rotulos.tarefa(tarefa)} · ${tarefa.pacienteNome}`

  /** A frase de um erro da prancheta, com os textos que o guia pede ao front. */
  function frase(err: unknown, generico: string) {
    const lido = lerErroDoCadastro(err, generico)
    const detalhes = err instanceof ApiError ? err.detalhes : {}
    switch (lido.codigo) {
      case 'PROFISSIONAL_OBRIGATORIO':
        return { codigo: lido.codigo, texto: t('rotinaDoHotel.semFicha') }
      case 'TAREFA_JA_REGISTRADA':
        return {
          codigo: lido.codigo,
          texto: t('rotinaDoHotel.tarefa.jaRegistrada', {
            nome: String(detalhes.porNome ?? ''),
            hora: hora(String(detalhes.em ?? '')),
          }),
        }
      case 'TAREFA_ANIMAL_INTERNADO':
        return { codigo: lido.codigo, texto: t('rotinaDoHotel.tarefa.internado') }
      default:
        return { codigo: lido.codigo, texto: lido.mensagem }
    }
  }

  /** A releitura nunca derruba a marcação: o erro dela a própria tela mostra. */
  async function reler(tarefa?: TarefaDaPrancheta) {
    atualizando.value = true
    try {
      await aoMudar(tarefa)
    } catch {
      /* a tela já disse que não releu */
    } finally {
      atualizando.value = false
    }
  }

  /** O aviso da tarefa registrada, pelo status que a API devolveu. */
  function avisarRegistro(tarefa: TarefaDaPrancheta) {
    if (tarefa.status === 'FEITA') {
      avisar('success', t('rotinaDoHotel.aviso.feita'), qual(tarefa))
      return
    }
    const motivo = tarefa.motivo ? t(`rotinaDoHotel.motivo.${tarefa.motivo}`) : ''
    avisar(
      'success',
      t('rotinaDoHotel.aviso.naoFeita'),
      [qual(tarefa), motivo].filter(Boolean).join(' · '),
    )
  }

  function abrir(
    tarefa: TarefaDaPrancheta,
    status: PedidoDeMarcacao['status'],
    confirmar?: PedidoDeMarcacao['confirmar'],
  ) {
    pedido.value = { tarefa, status, confirmar }
    gavetaAberta.value = true
  }

  async function feito(tarefa: TarefaDaPrancheta) {
    if (ocupada.value) return
    ocupada.value = tarefa.id
    const chave = chaves.get(tarefa.id) ?? novaChaveDeIdempotencia()
    chaves.set(tarefa.id, chave)
    try {
      const feita = await marcarTarefa(tarefa.id, { status: 'FEITA' }, chave, parceiroQuery())
      chaves.delete(tarefa.id)
      await reler(feita)
      avisarRegistro(feita)
    } catch (err) {
      chaves.delete(tarefa.id)
      const lido = lerErroDoCadastro(err, t('rotinaDoHotel.tarefa.erro'))
      const detalhes = err instanceof ApiError ? err.detalhes : {}
      if (lido.codigo === 'TAREFA_FORA_DA_JANELA' || lido.codigo === 'TAREFA_INTERVALO_CURTO') {
        abrir(tarefa, 'FEITA', { codigo: lido.codigo, detalhes: { ...detalhes } })
        return
      }
      const { codigo, texto } = frase(err, t('rotinaDoHotel.tarefa.erro'))
      avisar(RELER.has(codigo) ? 'warn' : 'error', texto, qual(tarefa))
      if (RELER.has(codigo)) await reler()
    } finally {
      ocupada.value = null
    }
  }

  function naoFeito(tarefa: TarefaDaPrancheta) {
    abrir(tarefa, 'RECUSADA')
  }

  /** A gaveta registrou (não feito, antes da hora, dose perto da anterior): relê e avisa. */
  async function registradaNaGaveta(tarefa: TarefaDaPrancheta) {
    ocupada.value = tarefa.id
    try {
      await reler(tarefa)
      avisarRegistro(tarefa)
    } finally {
      ocupada.value = null
    }
  }

  /** A gaveta fechou com um recado (já registrada por outra pessoa, animal internado). */
  async function recadoDaGaveta(texto: string, recarregar: boolean) {
    avisar('warn', texto)
    if (recarregar) await reler()
  }

  async function desfazer(tarefa: TarefaDaPrancheta) {
    if (ocupada.value) return
    ocupada.value = tarefa.id
    try {
      const desfeita = await desfazerTarefa(tarefa.id, parceiroQuery())
      await reler(desfeita)
      avisar('success', t('rotinaDoHotel.aviso.desfeita'), qual(desfeita))
    } catch (err) {
      const { codigo, texto } = frase(err, t('rotinaDoHotel.tarefa.erroDesfazer'))
      avisar(RELER.has(codigo) ? 'warn' : 'error', texto, qual(tarefa))
      if (RELER.has(codigo)) await reler()
    } finally {
      ocupada.value = null
    }
  }

  /**
   * A ronda: só os ids que a tela mostrou, em lotes de 60, um depois do outro. A API marca uma por
   * vez e para na primeira que não pega; as anteriores ficam marcadas.
   */
  async function ronda(chaveDaRonda: string, ids: string[], nomes: Map<string, string>) {
    if (ocupada.value) return
    ocupada.value = chaveDaRonda
    let marcadas = 0
    let aviso: { severidade: 'success' | 'warn' | 'error'; texto: string } | null = null
    try {
      for (const lote of emLotes(ids, RONDA_MAX)) {
        const feita = await marcarRonda(lote, novaChaveDeIdempotencia(), parceiroQuery())
        marcadas += feita.marcadas.length
        if (feita.falhou) {
          const quem = nomes.get(feita.falhou.id) ?? ''
          const porque =
            feita.falhou.codigo === 'TAREFA_JA_REGISTRADA' && feita.falhou.porNome
              ? t('rotinaDoHotel.ronda.jaRegistradaPor', { nome: feita.falhou.porNome })
              : te(`rotinaDoHotel.ronda.falha.${feita.falhou.codigo}`)
                ? t(`rotinaDoHotel.ronda.falha.${feita.falhou.codigo}`)
                : t('rotinaDoHotel.ronda.falha.OUTRA')
          aviso = {
            severidade: 'warn',
            texto: t('rotinaDoHotel.ronda.parou', { n: marcadas, nome: quem, porque }, marcadas),
          }
          return
        }
      }
      aviso = {
        severidade: 'success',
        texto: t('rotinaDoHotel.ronda.feita', { n: marcadas }, marcadas),
      }
    } catch (err) {
      const { texto } = frase(err, t('rotinaDoHotel.tarefa.erro'))
      aviso = {
        severidade: 'error',
        texto: marcadas
          ? `${t('rotinaDoHotel.ronda.feita', { n: marcadas }, marcadas)} ${texto}`
          : texto,
      }
    } finally {
      await reler()
      ocupada.value = null
      if (aviso) avisar(aviso.severidade, aviso.texto)
    }
  }

  return {
    pedido,
    gavetaAberta,
    ocupada,
    atualizando,
    feito,
    naoFeito,
    registradaNaGaveta,
    recadoDaGaveta,
    desfazer,
    ronda,
  }
}
