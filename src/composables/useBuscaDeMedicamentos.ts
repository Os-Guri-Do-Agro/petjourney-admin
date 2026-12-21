/**
 * A busca do medicamento do catálogo no `AutoComplete` das gavetas (receita, ato, internação e
 * fármaco da cirurgia). A regra está em `busca-de-medicamentos.ts`; aqui, o vaivém com a API:
 *
 * - Ao abrir a gaveta (`abrir`), o catálogo vem inteiro, sem a espécie. Com menos itens que o
 *   limite, ele é o catálogo todo: a lista abre no foco e se filtra na tela a cada letra, sem ir à
 *   API.
 * - Catálogo grande: cada termo vai à API (sem a espécie). A API acha por semelhança (traz
 *   "Amoxicilina" para "tram"): o filtro local põe na frente o que contém o termo e, sem nenhum que
 *   contenha, fica o que ela achou.
 * - Só vale a resposta da busca mais nova (a API de dev leva mais de um segundo).
 */
import { computed, ref } from 'vue'

import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  CATALOGO_LIMITE,
  filtrarMedicamentos,
  semAcento,
} from '@/service/parceiro/busca-de-medicamentos'
import {
  BUSCA_LIMITE,
  buscarMedicamentos,
  type Medicamento,
} from '@/service/parceiro/catalogos-service'

export function useBuscaDeMedicamentos() {
  const { parceiroQuery } = useParceiroPortal()

  const sugestoes = ref<Medicamento[]>([])
  const catalogo = ref<Medicamento[] | null>(null)
  /** Menos que o limite: é o catálogo todo (o filtro local responde sozinho). */
  const catalogoCompleto = computed(
    () => catalogo.value !== null && catalogo.value.length < CATALOGO_LIMITE,
  )
  const buscando = ref(false)
  /** O atraso do `AutoComplete`: o filtro local responde na hora; a API espera a pessoa parar. */
  const atraso = computed(() => (catalogoCompleto.value ? 0 : 300))
  let carregamento: Promise<void> | null = null
  let rodada = 0

  function carregarCatalogo() {
    carregamento = buscarMedicamentos({ limite: CATALOGO_LIMITE }, parceiroQuery())
      .then((lista) => {
        catalogo.value = lista
      })
      .catch(() => {
        /* Sem a lista inteira, a busca vai à API a cada letra. */
      })
      .finally(() => {
        carregamento = null
      })
    return carregamento
  }

  /** A gaveta abriu: a lista anterior sai e o catálogo vem de novo (pode ter mudado). */
  function abrir() {
    sugestoes.value = []
    return carregarCatalogo()
  }

  async function buscar(evento: { query: string }) {
    const termo = evento.query
    const minha = ++rodada
    if (carregamento) {
      buscando.value = true
      await carregamento
      if (minha !== rodada) return
    }
    if (catalogoCompleto.value || !semAcento(termo)) {
      buscando.value = false
      sugestoes.value = filtrarMedicamentos(catalogo.value ?? [], termo)
      return
    }
    buscando.value = true
    try {
      const daApi = await buscarMedicamentos({ q: termo, limite: BUSCA_LIMITE }, parceiroQuery())
      if (minha !== rodada) return
      const juntos = new Map([...(catalogo.value ?? []), ...daApi].map((m) => [m.id, m]))
      const contem = filtrarMedicamentos([...juntos.values()], termo)
      sugestoes.value = contem.length ? contem : daApi
    } catch {
      if (minha === rodada) sugestoes.value = filtrarMedicamentos(catalogo.value ?? [], termo)
    } finally {
      if (minha === rodada) buscando.value = false
    }
  }

  return { sugestoes, catalogo, catalogoCompleto, buscando, atraso, abrir, buscar }
}
