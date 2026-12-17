/**
 * O fuso IANA da clínica (`perfil.fusoHorario` de `GET /parceiro/portal/estabelecimento`), para a
 * data que a API manda em UTC sair no dia da clínica (PJ-6FF6S8: o peso de casa de 25/11 às 23h06
 * em Brasília já é 26/11 em UTC, e o computador em Tóquio mostrava 26/11).
 *
 * - Lido uma vez por parceiro: a promessa fica guardada aqui, por `parceiroId`. Trocar de empresa
 *   lê o fuso da outra; a demonstração tem o próprio parceiro e responde a mesma rota (ligar e
 *   desligar recarregam a página, e o guardado vai junto).
 * - A rota abre para qualquer membro da equipe. Sem perfil salvo, com erro ou enquanto lê, o fuso é
 *   `undefined` e a tela formata como antes (no fuso do computador). A falha não fica guardada: a
 *   próxima tela tenta de novo.
 */
import { readonly, ref, watch, type Ref } from 'vue'

import { obterEstabelecimento } from '@/service/parceiro/estabelecimento-service'
import { useParceiroStore } from '@/stores/parceiro'

const lidos = new Map<string, Promise<string | undefined>>()

/** O fuso da clínica `parceiroId`, lido uma vez. */
export function lerFusoDaClinica(parceiroId: string): Promise<string | undefined> {
  const guardado = lidos.get(parceiroId)
  if (guardado) return guardado

  const lido = obterEstabelecimento({ parceiroId })
    .then((estabelecimento) => estabelecimento.perfil?.fusoHorario || undefined)
    .catch(() => {
      lidos.delete(parceiroId)
      return undefined
    })
  lidos.set(parceiroId, lido)

  return lido
}

/**
 * `HH:mm` de um instante no fuso da clínica; sem o fuso, no do computador. Para o "salvo às" dos
 * rascunhos, que antes saía sempre no relógio do computador (teste de 16/12/2026).
 */
export function horaNaClinica(instante: Date, fuso: string | undefined, intl: string): string {
  return new Intl.DateTimeFormat(intl, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: fuso,
  }).format(instante)
}

/** Esquece os fusos lidos (testes). */
export function esquecerFusosDasClinicas() {
  lidos.clear()
}

/** O fuso da clínica aberta agora; `undefined` enquanto lê, sem perfil ou se a leitura falhar. */
export function useFusoDaClinica(): Readonly<Ref<string | undefined>> {
  const store = useParceiroStore()
  const fuso = ref<string | undefined>()

  watch(
    () => store.parceiroId,
    (parceiroId) => {
      fuso.value = undefined
      if (!parceiroId) return

      void lerFusoDaClinica(parceiroId).then((lido) => {
        if (store.parceiroId === parceiroId) fuso.value = lido
      })
    },
    { immediate: true },
  )

  return readonly(fuso)
}
