/**
 * O estado do assistente de configuração (PJ-JIZWGB) e as ações dele, uma de cada vez.
 *
 * Toda rota do assistente devolve o estado inteiro: a tela troca pelo que veio. Depois de salvar um
 * passo numa tela de domínio (estabelecimento, horários, pacote inicial), a tela relê (`ler`).
 *
 * Erros pelo `codigo`, com a `message` da API:
 * - `ONBOARDING_VERSAO_MUDOU`: outra escrita veio antes; relê e mostra a frase.
 * - `ONBOARDING_PASSOS_OBRIGATORIOS`: o concluir devolve `faltando`; a tela vai ao primeiro.
 * - o resto (`ONBOARDING_APENAS_DONO`, `ONBOARDING_TAXA_EXCEDIDA`...): só a frase.
 *
 * O que muda o menu (áreas, concluir) relê o `/eu` e as pendências: o item "Configuração inicial" e
 * o selo dele seguem o estado novo sem recarregar a página.
 */
import { ref } from 'vue'

import { invalidarPendenciasDoPortal } from '@/composables/usePendenciasDoPortal'
import { ApiError } from '@/service/api'
import { obterEuNoParceiro } from '@/service/parceiro/acesso-service'
import {
  concluirOnboarding,
  confirmarPasso,
  definirAreas,
  lerOnboarding,
  pularPasso,
  type AreaDoPortal,
  type ChaveDoPasso,
  type EstadoDoOnboarding,
} from '@/service/parceiro/onboarding-service'
import { useParceiroStore } from '@/stores/parceiro'

export type ResultadoDaAcao =
  | { ok: true }
  | { ok: false; codigo: string | undefined; faltando: ChaveDoPasso[] }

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
    if (ocupado.value) return { ok: false, codigo: undefined, faltando: [] }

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
      const faltando = falha instanceof ApiError ? falha.detalhes.faltando : undefined

      erro.value = falha instanceof ApiError ? falha.message : null

      /* Outra escrita veio antes, ou faltam passos: a tela mostra o estado de agora. */
      if (codigo === 'ONBOARDING_VERSAO_MUDOU' || codigo === 'ONBOARDING_PASSOS_OBRIGATORIOS') {
        await ler()
      }

      return {
        ok: false,
        codigo,
        faltando: Array.isArray(faltando) ? (faltando as ChaveDoPasso[]) : [],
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

  return {
    estado,
    carregando,
    falhouAoLer,
    erro,
    ocupado,
    ler,
    salvarAreas,
    pular,
    confirmar,
    concluir,
    relerOEu,
  }
}
