/**
 * A ficha cirúrgica na tela: o atendimento (para o paciente e a situação do registro) e a ficha,
 * lidos juntos; a ficha nova que cada escrita devolve; e o 409 `CIRURGIA_ALTERADA`, que relê e
 * guarda o que mudou para a tela mostrar (guia "Rotas"). O ponto e o fármaco voltam sozinhos: a
 * tela troca o item na lista que já tem (`comPonto`, `comFarmaco`).
 */
import { computed, ref, shallowRef, type Ref } from 'vue'

import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import { obterAtendimento, type Atendimento } from '@/service/parceiro/atendimentos-service'
import {
  comFarmaco,
  comPonto,
  lerCirurgia,
  type Cirurgia,
  type FarmacoRegistrado,
  type PontoRegistrado,
} from '@/service/parceiro/cirurgia-service'

import { oQueMudou, type Mudanca } from './ficha-cirurgica'

export function useFichaCirurgica(atendimentoId: Ref<string>) {
  const { parceiroQuery } = useParceiroPortal()

  const atendimento = shallowRef<Atendimento | null>(null)
  const ficha = shallowRef<Cirurgia | null>(null)
  const carregando = ref(false)
  const erroDeLeitura = ref<unknown>(null)
  /** O que mudou desde a última leitura, quando a API recusou por versão velha. */
  const mudancas = ref<Mudanca[] | null>(null)
  const relendo = ref(false)

  /** O atendimento fechado (finalizado ou anulado) só se lê: a ficha também. */
  const atendimentoAberto = computed(() => atendimento.value?.status === 'RASCUNHO')

  async function carregar() {
    carregando.value = true
    erroDeLeitura.value = null
    try {
      const [a, f] = await Promise.all([
        obterAtendimento(atendimentoId.value, undefined, parceiroQuery()),
        lerCirurgia(atendimentoId.value, parceiroQuery()),
      ])
      atendimento.value = a
      ficha.value = f
    } catch (err) {
      erroDeLeitura.value = err
    } finally {
      carregando.value = false
    }
  }

  function substituir(nova: Cirurgia) {
    ficha.value = nova
    mudancas.value = null
  }

  function aplicarPonto(r: PontoRegistrado) {
    if (ficha.value) ficha.value = comPonto(ficha.value, r)
  }

  function aplicarFarmaco(r: FarmacoRegistrado) {
    if (ficha.value) ficha.value = comFarmaco(ficha.value, r)
  }

  /** Relê a ficha e guarda o que mudou em relação à que estava na tela. */
  async function reler() {
    const antes = ficha.value
    relendo.value = true
    try {
      const depois = await lerCirurgia(atendimentoId.value, parceiroQuery())
      ficha.value = depois
      mudancas.value = antes && depois ? oQueMudou(antes, depois) : []
    } finally {
      relendo.value = false
    }
  }

  /**
   * Relê sem o aviso do que mudou: depois de uma escrita que não devolve a ficha (a liberação ao
   * responsável), para a tela mostrar quem liberou e quando.
   */
  async function atualizar() {
    try {
      ficha.value = await lerCirurgia(atendimentoId.value, parceiroQuery())
    } catch {
      /* A ficha da tela fica; a próxima leitura corrige. */
    }
  }

  /**
   * O erro de uma escrita: `CIRURGIA_ALTERADA` relê e devolve `true` (a tela já mostra o que
   * mudou e pede para fazer de novo); qualquer outro fica com quem chamou.
   */
  async function tratarAlterada(err: unknown): Promise<boolean> {
    if (!(err instanceof ApiError) || err.codigo !== 'CIRURGIA_ALTERADA') return false
    await reler().catch(() => {})
    return true
  }

  return {
    atendimento,
    ficha,
    carregando,
    erroDeLeitura,
    mudancas,
    relendo,
    atendimentoAberto,
    carregar,
    substituir,
    aplicarPonto,
    aplicarFarmaco,
    reler,
    atualizar,
    tratarAlterada,
  }
}
