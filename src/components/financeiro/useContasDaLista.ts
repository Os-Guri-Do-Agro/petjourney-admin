/**
 * A conta de cada linha de uma lista (PJ-X9AUVP e PJ-BJO56S, guia "financeiro integrado ao
 * atendimento", "A conta de uma lista"): a agenda do dia pede a conta dos atendimentos da tela, e o
 * mapa do hotel a das reservas, numa chamada só (`GET /integracoes/contas`, até 50 por vez), nunca
 * uma por linha.
 *
 * Relê tudo no máximo a cada 60 s, só com a tela à vista. Quando aparece uma linha nova (o
 * "Iniciar" de um horário, outro dia ou outro período na tela), pede só as novas na hora, sem
 * esperar o minuto.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  listarContasEmLote,
  ORIGENS_POR_LOTE,
  RELER_CONTAS_DA_LISTA_MS,
  type ContaResumo,
} from '@/service/parceiro/financeiro-integracoes-service'

/** De onde vêm as linhas: os atendimentos (agenda do dia) ou as reservas (mapa do hotel). */
export type OrigemDaLista = 'atendimentos' | 'reservas'

export function useContasDaLista(
  /** Os atendimentos (ou as reservas) da tela. */
  origemIds: () => readonly string[],
  /** Com `false` (sem `caixa.operar`, outra visão), não pede nada. */
  ativo: () => boolean,
  origem: OrigemDaLista = 'atendimentos',
) {
  const { parceiroQuery } = useParceiroPortal()

  /** Por atendimento (ou reserva): a conta, `null` sem conta; quem ainda não chegou não está aqui. */
  const contas = ref<Record<string, ContaResumo | null>>({})
  let ultimaLeitura = 0
  let lendo = false

  async function pedir(ids: readonly string[]) {
    const lidas: Record<string, ContaResumo | null> = {}
    for (let i = 0; i < ids.length; i += ORIGENS_POR_LOTE) {
      const parte = ids.slice(i, i + ORIGENS_POR_LOTE)
      const lote = await listarContasEmLote(
        origem === 'reservas' ? { reservaIds: parte } : { atendimentoIds: parte },
        parceiroQuery(),
      )
      for (const linha of lote[origem]) lidas[linha.origemId] = linha.conta ?? null
    }
    return lidas
  }

  /** Relê todas as da tela (o minuto passou, ou a tela voltou a ficar à vista). */
  async function reler() {
    const ids = [...new Set(origemIds())]
    if (!ativo() || !ids.length || lendo) return
    lendo = true
    try {
      const lidas = await pedir(ids)
      ultimaLeitura = Date.now()
      contas.value = { ...contas.value, ...lidas }
    } catch {
      /* A coluna é um atalho: sem a resposta, fica como estava e tenta no próximo minuto. */
    } finally {
      lendo = false
    }
  }

  /** As linhas que ainda não têm a conta lida vão na hora, só elas. */
  async function lerNovos() {
    const novos = [...new Set(origemIds())].filter((id) => !(id in contas.value))
    if (!ativo() || !novos.length) return
    if (!ultimaLeitura) return reler()
    try {
      contas.value = { ...contas.value, ...(await pedir(novos)) }
    } catch {
      /* Tenta de novo na próxima leitura. */
    }
  }

  watch(
    () => [...new Set(origemIds())].sort().join(',') + (ativo() ? '' : '#'),
    () => void lerNovos(),
  )

  const passouOMinuto = () => Date.now() - ultimaLeitura >= RELER_CONTAS_DA_LISTA_MS

  function aoVoltarParaATela() {
    if (document.visibilityState === 'visible' && passouOMinuto()) void reler()
  }

  /* Confere a cada 10 s se o minuto passou: relê entre 60 e 70 s depois da última, nunca antes. */
  const CONFERIR_A_CADA_MS = 10_000
  let relogio: ReturnType<typeof setInterval> | undefined

  onMounted(() => {
    void lerNovos()
    relogio = setInterval(() => {
      if (document.visibilityState === 'visible' && passouOMinuto()) void reler()
    }, CONFERIR_A_CADA_MS)
    document.addEventListener('visibilitychange', aoVoltarParaATela)
  })

  onUnmounted(() => {
    if (relogio) clearInterval(relogio)
    document.removeEventListener('visibilitychange', aoVoltarParaATela)
  })

  /**
   * Clínica que não usa o financeiro não tem conta em nenhuma linha: aí a lista não mostra a conta
   * (um "–" em cada linha só faria barulho).
   */
  const algumaTemConta = computed(() => Object.values(contas.value).some(Boolean))

  return { contas, algumaTemConta, reler }
}
