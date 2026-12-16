/**
 * A escala da triagem (`GET triagem/escala`, PJ-3KJADS): os nomes das cores e dos níveis nos 6
 * idiomas e a meta de espera de cada cor. Vem uma vez por sessão e parceiro (a guia deixa guardar);
 * a leitura que falha sai do guardado, e a próxima tela tenta de novo.
 *
 * A tela não repete a tabela: sem a escala, a cor aparece só com o ponto colorido e o nome some,
 * até ela chegar.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  CORES_DA_TRIAGEM,
  lerEscala,
  nivelDaCor,
  nomeNaEscala,
  type CorDaTriagem,
  type EscalaDaTriagem,
} from '@/service/parceiro/triagem-service'

const guardadas = new Map<string, Promise<EscalaDaTriagem>>()

function escalaDe(parceiroId: string | undefined) {
  const chave = parceiroId ?? ''
  let lida = guardadas.get(chave)
  if (!lida) {
    lida = lerEscala(parceiroId ? { parceiroId } : undefined)
    lida.catch(() => guardadas.delete(chave))
    guardadas.set(chave, lida)
  }
  return lida
}

/** Para os testes: esquece as escalas guardadas. */
export function esquecerEscalas() {
  guardadas.clear()
}

export function useEscalaDaTriagem() {
  const { locale } = useI18n()
  const { parceiroQuery } = useParceiroPortal()
  const escala = ref<EscalaDaTriagem | null>(null)

  watch(
    () => parceiroQuery()?.parceiroId,
    (parceiroId) => {
      escalaDe(parceiroId ?? undefined)
        .then((lida) => {
          if ((parceiroQuery()?.parceiroId ?? undefined) === (parceiroId ?? undefined)) {
            escala.value = lida
          }
        })
        .catch(() => {
          /* Sem a escala, a cor fica só com o ponto; a próxima tela tenta de novo. */
        })
    },
    { immediate: true },
  )

  function nivel(cor: CorDaTriagem) {
    return escala.value?.niveis.find((n) => n.cor === cor) ?? null
  }

  /** "Laranja" no idioma da tela (vazio enquanto a escala não chegou). */
  function nomeDaCor(cor: CorDaTriagem) {
    return nomeNaEscala(nivel(cor)?.nomesDaCor, locale.value)
  }

  /** "Muito urgente" no idioma da tela. */
  function nomeDoNivel(cor: CorDaTriagem) {
    return nomeNaEscala(nivel(cor)?.nomes, locale.value)
  }

  /** A meta de espera da cor em minutos (`null` sem a escala). */
  function metaDe(cor: CorDaTriagem) {
    return nivel(cor)?.metaMinutos ?? null
  }

  /** As cinco cores na ordem da escala (a mais urgente primeiro). */
  const cores = computed<CorDaTriagem[]>(() =>
    escala.value
      ? [...escala.value.niveis].sort((a, b) => a.nivel - b.nivel).map((n) => n.cor)
      : [...CORES_DA_TRIAGEM],
  )

  return {
    escala,
    cores,
    nomeDaCor,
    nomeDoNivel,
    metaDe,
    nivelDe: (cor: CorDaTriagem) => nivelDaCor(cor, escala.value),
  }
}
