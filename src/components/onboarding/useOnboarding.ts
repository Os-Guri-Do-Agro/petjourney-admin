/**
 * O estado do assistente de configuração (PJ-JIZWGB) e as ações dele, uma de cada vez.
 *
 * Toda rota do assistente devolve o estado inteiro: a tela troca pelo que veio. Depois de salvar um
 * passo numa tela de domínio (estabelecimento, horários, pacote inicial), a tela relê (`ler`).
 *
 * Erros pelo `codigo`, com a `message` da API:
 * - `ONBOARDING_VERSAO_MUDOU`: outra escrita veio antes; relê e mostra a frase.
 * - `ONBOARDING_PASSOS_OBRIGATORIOS`: o concluir devolve `faltando`; a tela vai ao primeiro.
 * - `ONBOARDING_AREA_SEM_MODULO` (PJ-7ARC8U): relê e devolve `area` e `comoResolver`, para a
 *   tela mostrar o caminho.
 * - `ONBOARDING_APENAS_DONO` (PJ-7ARC8U): quem pede não é o dono; a tela para de oferecer as ações
 *   do assistente (`podeGerir` fica falso) e o menu relê.
 * - `ONBOARDING_NAO_CONCLUIDO`: o reabrir veio depois de outro; relê.
 * - o resto (`ONBOARDING_TAXA_EXCEDIDA`...): só a frase.
 *
 * O que muda o menu (áreas, concluir) relê o `/eu` e as pendências: o item "Configuração inicial" e
 * o selo dele seguem o estado novo sem recarregar a página.
 */
import { computed, ref } from 'vue'

import { invalidarPendenciasDoPortal } from '@/composables/usePendenciasDoPortal'
import { ApiError } from '@/service/api'
import { obterEuNoParceiro } from '@/service/parceiro/acesso-service'
import {
  concluirOnboarding,
  confirmarPasso,
  definirAreas,
  lerOnboarding,
  pularPasso,
  reabrirOnboarding,
  type AreaDoPortal,
  type ChaveDoPasso,
  type EstadoDoOnboarding,
} from '@/service/parceiro/onboarding-service'
import { useParceiroStore } from '@/stores/parceiro'

export type ResultadoDaAcao =
  | { ok: true }
  | {
      ok: false
      codigo: string | undefined
      faltando: ChaveDoPasso[]
      /** No `ONBOARDING_AREA_SEM_MODULO`: a área recusada e o caminho para ela. */
      semModulo: { area: AreaDoPortal; comoResolver: ComoResolver | null } | null
    }

export type ComoResolver = 'CATEGORIA' | 'SUPORTE'

/** Os códigos depois dos quais a tela relê o estado (o que ela mostra deixou de valer). */
const RELER_DEPOIS_DE = new Set([
  'ONBOARDING_VERSAO_MUDOU',
  'ONBOARDING_PASSOS_OBRIGATORIOS',
  'ONBOARDING_AREA_SEM_MODULO',
  'ONBOARDING_APENAS_DONO',
  'ONBOARDING_NAO_CONCLUIDO',
])

export function useOnboarding() {
  const store = useParceiroStore()

  const estado = ref<EstadoDoOnboarding | null>(null)
  const carregando = ref(false)
  /** A leitura falhou (503 quando o servidor demorou, ou rede): a tela oferece tentar de novo. */
  const falhouAoLer = ref(false)
  /** A frase do último erro de escrita (a da API). */
  const erro = ref<string | null>(null)
  /** A ação em curso, para o botão dela girar. */
  const ocupado = ref<string | null>(null)
  /** A API recusou uma escrita por não ser o dono: a tela não oferece as ações de novo. */
  const recusouPorNaoSerDono = ref(false)

  /** Pular, confirmar, concluir, reabrir e as áreas: só o dono. */
  const podeGerir = computed(() => Boolean(estado.value?.podeGerir) && !recusouPorNaoSerDono.value)

  const consulta = () => ({ parceiroId: store.parceiroId })

  async function ler() {
    carregando.value = true

    try {
      estado.value = await lerOnboarding(consulta())
      falhouAoLer.value = false
    } catch {
      if (!estado.value) falhouAoLer.value = true
    } finally {
      carregando.value = false
    }

    return estado.value
  }

  /** O `/eu` de agora: o item do menu e as áreas dependem dele. */
  async function relerOEu() {
    try {
      store.eu = await obterEuNoParceiro(consulta())
    } catch {
      /* O menu fica como estava até a próxima leitura do contexto. */
    }
  }

  async function executar(
    acao: string,
    fazer: () => Promise<EstadoDoOnboarding>,
    { mudaOMenu = false } = {},
  ): Promise<ResultadoDaAcao> {
    if (ocupado.value) return { ok: false, codigo: undefined, faltando: [], semModulo: null }

    ocupado.value = acao
    erro.value = null

    try {
      estado.value = await fazer()
      invalidarPendenciasDoPortal()
      /* O menu acompanha por trás: a tela não espera o `/eu` para seguir ao próximo passo. */
      if (mudaOMenu) void relerOEu()

      return { ok: true }
    } catch (falha) {
      const codigo = falha instanceof ApiError ? falha.codigo : undefined
      const detalhes: Readonly<Record<string, unknown>> =
        falha instanceof ApiError ? falha.detalhes : {}
      const faltando = detalhes.faltando

      erro.value = falha instanceof ApiError ? falha.message : null

      if (codigo === 'ONBOARDING_APENAS_DONO') {
        recusouPorNaoSerDono.value = true
        void relerOEu()
      }

      /* O que a tela mostra deixou de valer (outra escrita, outra aba, outro papel): relê. */
      if (codigo && RELER_DEPOIS_DE.has(codigo)) await ler()

      return {
        ok: false,
        codigo,
        faltando: Array.isArray(faltando) ? (faltando as ChaveDoPasso[]) : [],
        semModulo:
          codigo === 'ONBOARDING_AREA_SEM_MODULO' && typeof detalhes.area === 'string'
            ? {
                area: detalhes.area as AreaDoPortal,
                comoResolver:
                  detalhes.comoResolver === 'CATEGORIA' || detalhes.comoResolver === 'SUPORTE'
                    ? detalhes.comoResolver
                    : null,
              }
            : null,
      }
    } finally {
      ocupado.value = null
    }
  }

  /**
   * As áreas com a `versao` lida. Lista vazia vale ("só o portal comercial"): o PUT grava e marca o
   * passo como feito; o confirmar só confirmaria a escolha gravada antes.
   */
  function salvarAreas(areas: AreaDoPortal[]) {
    return executar(
      'areas',
      () => definirAreas({ areas, versao: estado.value?.versao ?? 0 }, consulta()),
      { mudaOMenu: true },
    )
  }

  function pular(passo: ChaveDoPasso) {
    return executar(`pular:${passo}`, () => pularPasso(passo, consulta()))
  }

  function confirmar(passo: ChaveDoPasso) {
    return executar(`confirmar:${passo}`, () => confirmarPasso(passo, consulta()))
  }

  function concluir() {
    return executar('concluir', () => concluirOnboarding(consulta()), { mudaOMenu: true })
  }

  /**
   * Volta a configuração concluída a "em andamento" (PJ-7ARC8U): áreas e marcas ficam, e o passo
   * das áreas pede confirmação de novo. O menu volta a "Configuração inicial", com o selo.
   */
  function reabrir() {
    return executar('reabrir', () => reabrirOnboarding(consulta()), { mudaOMenu: true })
  }

  return {
    estado,
    carregando,
    falhouAoLer,
    erro,
    ocupado,
    podeGerir,
    ler,
    salvarAreas,
    pular,
    confirmar,
    concluir,
    reabrir,
    relerOEu,
  }
}
