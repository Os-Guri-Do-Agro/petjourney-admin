/**
 * A conta de cada linha de uma lista (PJ-X9AUVP, guia "financeiro integrado ao atendimento", "A
 * conta de uma lista"): a agenda do dia pede a conta dos atendimentos da tela numa chamada só
 * (`GET /integracoes/contas`, até 50 por vez), nunca uma por linha.
 *
 * Relê tudo no máximo a cada 60 s, só com a tela à vista. Quando aparece um atendimento novo (o
 * "Iniciar" de um horário, outro dia na tela), pede só os novos na hora, sem esperar o minuto.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  listarContasEmLote,
  ORIGENS_POR_LOTE,
  RELER_CONTAS_DA_LISTA_MS,
  type ContaResumo,
} from '@/service/parceiro/financeiro-integracoes-service'

export function useContasDaLista(
  /** Os atendimentos da tela (sem repetir). */
  atendimentoIds: () => readonly string[],
  /** Com `false` (sem `caixa.operar`, outra visão), não pede nada. */
  ativo: () => boolean,
) {
  const { parceiroQuery } = useParceiroPortal()

  /** Por atendimento: a conta, `null` sem conta; quem ainda não chegou não está aqui. */
  const contas = ref<Record<string, ContaResumo | null>>({})
  let ultimaLeitura = 0
  let lendo = false

  async function pedir(ids: readonly string[]) {
    const lidas: Record<string, ContaResumo | null> = {}
    for (let i = 0; i < ids.length; i += ORIGENS_POR_LOTE) {
      const lote = await listarContasEmLote(
        { atendimentoIds: ids.slice(i, i + ORIGENS_POR_LOTE) },
        parceiroQuery(),
      )
      for (const linha of lote.atendimentos) lidas[linha.origemId] = linha.conta ?? null
    }
    return lidas
  }

  /** Relê todas as da tela (o minuto passou, ou a tela voltou a ficar à vista). */
  async function reler() {
    const ids = [...new Set(atendimentoIds())]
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

  /** Os atendimentos que ainda não têm a conta lida vão na hora, só eles. */
  async function lerNovos() {
    const novos = [...new Set(atendimentoIds())].filter((id) => !(id in contas.value))
    if (!ativo() || !novos.length) return
    if (!ultimaLeitura) return reler()
    try {
      contas.value = { ...contas.value, ...(await pedir(novos)) }
    } catch {
      /* Tenta de novo na próxima leitura. */
    }
  }

  watch(
    () => [...new Set(atendimentoIds())].sort().join(',') + (ativo() ? '' : '#'),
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
   * Clínica que não usa o financeiro não tem conta em nenhum atendimento: aí a agenda não mostra a
   * conta (um "–" em cada cartão só faria barulho).
   */
  const algumaTemConta = computed(() => Object.values(contas.value).some(Boolean))

  return { contas, algumaTemConta, reler }
}
