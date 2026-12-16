/**
 * A foto do paciente vem numa URL assinada que vence (PJ-WCNJ09, guia `ttl-nao-e-teto.md`, "Foto
 * do paciente (lista e ficha)"): vale 15 minutos e a API reaproveita a mesma enquanto faltarem mais
 * de 5. Quem a recebe tem, então, pelo menos 5 minutos garantidos.
 *
 * A tela que mostra fotos lê de novo, por cima do que está à vista (sem esmaecer nem piscar), em
 * dois casos:
 *
 * - **ao voltar** para a aba depois desses 5 minutos: as fotos que ainda não carregaram (as de
 *   baixo, que só carregam ao rolar) já viriam vencidas;
 * - **quando uma foto falha** a pelo menos 1 minuto da última leitura: a URL venceu com a tela
 *   aberta. Antes disso a falha é de outra coisa, e ler de novo traria a mesma URL.
 *
 * Uma leitura por vez: a renovação conta como leitura desde que começa, então dez fotos falhando
 * juntas pedem uma só, e uma foto que falha de verdade pede no máximo uma por minuto.
 */
import { onBeforeUnmount, onMounted } from 'vue'

/** O mínimo que a URL ainda vale quando chega (a API renova a que tem 5 minutos ou menos). */
export const FOTO_VALE_AO_MENOS_MS = 5 * 60_000

/** Entre duas renovações pedidas por foto que falhou. */
export const ENTRE_RENOVACOES_MS = 60_000

export interface RenovacaoDasFotos {
  /** A tela acabou de ler (as URLs na tela são novas). */
  lida(): void
  /** A pessoa voltou para a aba. */
  aoVoltar(): void
  /** Uma foto não carregou. */
  aoFalhar(): void
}

export function criarRenovacaoDasFotos(
  renovar: () => void,
  agora: () => number = () => Date.now(),
): RenovacaoDasFotos {
  let lidaEm = agora()

  function pedir() {
    lidaEm = agora()
    renovar()
  }

  return {
    lida() {
      lidaEm = agora()
    },
    aoVoltar() {
      if (agora() - lidaEm >= FOTO_VALE_AO_MENOS_MS) pedir()
    },
    aoFalhar() {
      if (agora() - lidaEm >= ENTRE_RENOVACOES_MS) pedir()
    },
  }
}

/** A renovação presa à tela: ouve a volta para a aba enquanto o componente está montado. */
export function useRenovacaoDasFotos(renovar: () => void): RenovacaoDasFotos {
  const renovacao = criarRenovacaoDasFotos(renovar)

  function aoMudarAVisibilidade() {
    if (document.visibilityState === 'visible') renovacao.aoVoltar()
  }

  onMounted(() => document.addEventListener('visibilitychange', aoMudarAVisibilidade))
  onBeforeUnmount(() => document.removeEventListener('visibilitychange', aoMudarAVisibilidade))

  return renovacao
}
