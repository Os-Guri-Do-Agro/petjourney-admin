/**
 * A central de ajuda tem algum artigo? (21/12/2026, teste do guia dos Revisados, itens 33 e 34.)
 *
 * Na API de dev ainda não há artigo publicado, e a ajuda vazia parecia quebrada: a busca respondia
 * "Nenhum artigo encontrado para agenda" como se tivesse procurado, e o painel mandava "busque
 * acima". Sabendo que a central inteira está vazia, a ajuda diz isso de uma vez, tira a busca e
 * deixa o "Falar com o suporte" como a saída.
 *
 * Por clínica (o papel decide o que cada um lê), na memória da visita. Quem lista a central, os
 * artigos de uma tela ou uma busca com resultado já sabe e marca; o painel só pergunta
 * (`limit=1`) quando ainda não sabe que há artigo. `null`: ainda não se sabe, e a ajuda fica como
 * sempre (com a busca).
 */
import { computed, ref, type Ref } from 'vue'

import { listarArtigosDaAjuda } from '@/service/parceiro/ajuda-service'

const SEM_CLINICA = '-'

const porClinica = ref<Record<string, boolean>>({})
const emVoo = new Map<string, Promise<boolean | null>>()

function chaveDa(parceiroId: string | null | undefined) {
  return parceiroId || SEM_CLINICA
}

/** Guarda o que uma lista já mostrou: com artigo, a central tem; a central inteira vazia, não tem. */
export function marcarCentralDaAjuda(parceiroId: string | null | undefined, temArtigo: boolean) {
  porClinica.value = { ...porClinica.value, [chaveDa(parceiroId)]: temArtigo }
}

/**
 * Pergunta à API se a central tem ao menos um artigo. Já sabendo que tem, não pergunta de novo;
 * sabendo que não tem, pergunta (a equipe pode ter publicado nesse meio-tempo). Falhou: `null`, e
 * a ajuda segue como se tivesse.
 */
export function conferirCentralDaAjuda(parceiroId: string | null | undefined) {
  const chave = chaveDa(parceiroId)
  if (porClinica.value[chave] === true) return Promise.resolve(true)

  const pendente = emVoo.get(chave)
  if (pendente) return pendente

  const pedido = listarArtigosDaAjuda({ limit: 1 }, parceiroId ? { parceiroId } : undefined)
    .then((itens) => {
      const tem = itens.length > 0
      marcarCentralDaAjuda(parceiroId, tem)
      return tem
    })
    .catch(() => null)
    .finally(() => emVoo.delete(chave))
  emVoo.set(chave, pedido)

  return pedido
}

/** A central desta clínica está vazia de certeza (a API respondeu sem nenhum artigo). */
export function useCentralVazia(parceiroId: Ref<string | null | undefined>) {
  return computed(() => porClinica.value[chaveDa(parceiroId.value)] === false)
}

/** Para os testes: esquece o que se sabia. */
export function esquecerCentralDaAjuda() {
  porClinica.value = {}
  emVoo.clear()
}
