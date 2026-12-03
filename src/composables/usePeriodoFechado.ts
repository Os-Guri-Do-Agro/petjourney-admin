/**
 * O período fechado do financeiro (PJ-8P3WFE, "fechar o mês para o contador"): até que dia nada
 * entra, muda nem sai do livro, lido de `GET /financeiro/periodo-fechado`.
 *
 * - Um estado só para o portal inteiro, por `parceiroId`: o aviso fixo no topo do Financeiro e a
 *   aba "Fechamento" da configuração leem o mesmo número, e fechar ou reabrir atualiza os dois.
 * - Lido uma vez por parceiro, e só por quem tem `financeiro.ler` (o resto da equipe recebe 403).
 *   A aba "Fechamento" lê de novo ao abrir, para ver o que outra pessoa fez.
 * - A falha não fica guardada: a próxima tela tenta de novo, e o aviso só some.
 */
import { computed, ref, watch } from 'vue'

import {
  obterPeriodoFechado,
  type PeriodoFechado,
} from '@/service/parceiro/financeiro-tesouraria-service'
import { useParceiroStore } from '@/stores/parceiro'

const periodos = ref<Record<string, PeriodoFechado>>({})
const lendo = new Map<string, Promise<PeriodoFechado | null>>()

/** Lê o período do parceiro (uma vez, ou de novo com `deNovo`). `null` se a leitura falhar. */
export function lerPeriodoFechado(parceiroId: string, deNovo = false) {
  const emAndamento = lendo.get(parceiroId)
  if (emAndamento && !deNovo) return emAndamento

  const lido = obterPeriodoFechado({ parceiroId })
    .then((periodo) => {
      guardarPeriodoFechado(parceiroId, periodo)
      return periodo
    })
    .catch((erro: unknown) => {
      if (lendo.get(parceiroId) === lido) lendo.delete(parceiroId)
      throw erro
    })
  lendo.set(parceiroId, lido)

  return lido
}

/** Guarda o período que fechar e reabrir devolvem, para o aviso do topo mudar junto. */
export function guardarPeriodoFechado(parceiroId: string, periodo: PeriodoFechado) {
  periodos.value = { ...periodos.value, [parceiroId]: periodo }
  lendo.set(parceiroId, Promise.resolve(periodo))
}

/** Esquece o que foi lido (testes). */
export function esquecerPeriodosFechados() {
  periodos.value = {}
  lendo.clear()
}

/** O período da clínica aberta agora; `null` enquanto lê, sem permissão ou se a leitura falhar. */
export function usePeriodoFechado() {
  const store = useParceiroStore()
  const podeLer = computed(() => store.temPermissao('financeiro.ler'))

  watch(
    () => [store.parceiroId, podeLer.value] as const,
    ([parceiroId, pode]) => {
      if (parceiroId && pode) void lerPeriodoFechado(parceiroId).catch(() => undefined)
    },
    { immediate: true },
  )

  const periodo = computed<PeriodoFechado | null>(() =>
    store.parceiroId && podeLer.value ? (periodos.value[store.parceiroId] ?? null) : null,
  )

  return {
    periodo,
    fechadoAte: computed(() => periodo.value?.fechadoAte ?? null),
  }
}
