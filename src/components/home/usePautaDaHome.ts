/**
 * A pauta da visão geral: o que está parado em cada módulo, como dado.
 *
 * Morava dentro de `HomePauta`. Saiu porque o cabeçalho da página também precisa dela: a linha
 * abaixo do "Olá" diz quantos assuntos pedem atenção, e dois cálculos da mesma pauta divergiriam
 * na primeira mudança de régua. A régua é a dos selos do menu: um número em um lugar só, e zero não
 * vira linha. Os números vêm do servidor (`usePendenciasDoPortal`, E1-06).
 */

import { PhHouseLine, PhStethoscope, PhStorefront } from '@phosphor-icons/vue'
import { computed, type Component } from 'vue'
import { useI18n } from 'vue-i18n'

import type { SituacaoDaConferencia } from '@/composables/conferencia'
import { useAppNavigation } from '@/composables/useAppNavigation'
import type { TomDePendencia } from '@/features/clinico/composables/useClinicoPendencias'
import { pendenciasComValor, tomDaPendencia } from '@/composables/usePendenciasDoPortal'
import { INTL_LOCALE, type Locale } from '@/i18n/locales'
import { telaDaRota, type ModuloDaPendencia } from '@/service/parceiro/pendencias-service'

export type LinhaDaPauta = {
  id: string
  to: string
  icone: Component
  total: number
  tom: TomDePendencia
  frase: string
  /** De que o total é feito: "1 boletim retido · 1 administração atrasada". Vazio quando não há. */
  detalhe: string
  /** O nome da tela aonde a linha leva, quando não é o do catálogo da pauta (`inicio.pauta.onde`). */
  onde?: string
}

export type ModuloDaPauta = {
  id: 'clinica' | 'hotel' | 'portal'
  titulo: string
  icone: Component
  atalho?: { to: string; rotulo: string }
  linhas: LinhaDaPauta[]
  carregado: boolean
  /** Como foi a última conferência deste módulo. */
  situacao: SituacaoDaConferencia | null
  /** Já houve uma conferência que deu certo — os números na tela são dela. */
  jaConferiu: boolean
  recarregar: () => unknown
}

/**
 * O resumo que o cabeçalho da página põe em palavras.
 *
 * - `semModulos`: conta sem clínica nem hotel — não há pauta.
 * - `conferindo`: algum módulo ainda não terminou a primeira conferência.
 * - `urgentes` / `esperando`: há linhas; `total` é quantas (urgentes: só as de risco).
 * - `falhou`: não há linha e alguma conferência não deu certo — não dá para dizer "em dia".
 * - `emDia`: tudo conferido e nada pedindo ação.
 */
export type ResumoDaPauta =
  | { estado: 'semModulos' | 'conferindo' | 'falhou' | 'emDia' }
  | { estado: 'urgentes' | 'esperando'; total: number }

/** Risco primeiro, depois atenção, depois o neutro — a ordem de quem precisa de alguém antes. */
const PESO_DO_TOM: Record<TomDePendencia, number> = { risco: 0, atencao: 1, neutro: 2 }

function porGravidade(linhas: LinhaDaPauta[]) {
  return [...linhas].sort((uma, outra) => PESO_DO_TOM[uma.tom] - PESO_DO_TOM[outra.tom])
}

/**
 * Os módulos dos contadores do servidor, na ordem da barra, e o grupo de cada um na pauta. O Banho e
 * tosa (API desde 10/12) não tem tela no portal: os contadores dele ficam fora da pauta.
 */
type ModuloNaPauta = Exclude<ModuloDaPendencia, 'BANHO_TOSA'>

const GRUPO_DO_MODULO: Record<
  ModuloNaPauta,
  { id: ModuloDaPauta['id']; chave: string; icone: Component }
> = {
  CLINICA: { id: 'clinica', chave: 'clinico.navegacao.secao', icone: PhStethoscope },
  HOTEL: { id: 'hotel', chave: 'hotel.navegacao.secao', icone: PhHouseLine },
  PORTAL: { id: 'portal', chave: 'nav.sections.portal', icone: PhStorefront },
}

export function usePautaDaHome() {
  const { t, locale } = useI18n()
  const {
    hasClinicalProfile: temClinica,
    hasHotelProfile: temHotel,
    navigationSections,
    pendenciasDoPortal,
    fraseDaPendencia,
  } = useAppNavigation()

  /**
   * As telas que a barra oferece a esta conta, com o nome de cada uma. Uma linha do servidor só
   * entra na pauta se leva a uma delas: o módulo pode estar ligado antes de a tela dele chegar ao
   * portal, e uma linha que abre uma tela fechada é um clique que volta para o Início.
   */
  const destinos = computed(
    () =>
      new Map(
        navigationSections.value.flatMap((secao) =>
          secao.items.map((item) => [item.to, item.label]),
        ),
      ),
  )

  /** A pauta: os contadores do servidor, agrupados por módulo. */
  const modulos = computed<ModuloDaPauta[]>(() => {
    const lista = pendenciasDoPortal.lista.value
    const comValor = pendenciasComValor(lista)

    return (Object.keys(GRUPO_DO_MODULO) as ModuloNaPauta[]).flatMap((modulo) => {
      const grupo = GRUPO_DO_MODULO[modulo]
      const linhas = comValor
        .filter((item) => item.modulo === modulo && destinos.value.has(telaDaRota(item.rota)))
        .map<LinhaDaPauta>((item) => ({
          id: item.chave,
          to: item.rota,
          icone: grupo.icone,
          total: item.valor,
          tom: tomDaPendencia(item.tom),
          frase: fraseDaPendencia(item.chave, item.valor),
          detalhe: '',
          onde: destinos.value.get(telaDaRota(item.rota)),
        }))

      if (linhas.length === 0) return []

      /* Um contador deste módulo que falhou no servidor deixa o grupo "parcial". */
      const falhouAqui = lista.some((item) => item.modulo === modulo && item.valor === null)
      const situacao = pendenciasDoPortal.situacao.value

      return [
        {
          id: grupo.id,
          titulo: t(grupo.chave),
          icone: grupo.icone,
          linhas: porGravidade(linhas),
          carregado: true,
          situacao: situacao === 'falhou' ? 'falhou' : falhouAqui ? 'parcial' : 'ok',
          jaConferiu: pendenciasDoPortal.conferidoEm.value !== null,
          recarregar: pendenciasDoPortal.recarregar,
        },
      ]
    })
  })

  /** A pauta existe quando o servidor devolve alguma coisa a fazer numa tela que a conta abre. */
  const visivel = computed(() => modulos.value.length > 0)

  /** Algum módulo ainda não terminou a primeira conferência. */
  const algumModuloCarregando = computed(() => modulos.value.some((modulo) => !modulo.carregado))

  /** Alguma conferência está em andamento — a primeira ou uma reconferência. */
  const conferindo = computed(() => pendenciasDoPortal.carregando.value)

  /**
   * A hora da conferência, só quando **todos** os módulos terminaram, e a mais antiga entre eles:
   * é ela que diz quão velho pode estar um número da pauta.
   */
  const conferidoEm = computed(() => {
    if (algumModuloCarregando.value) return ''

    const datas = [pendenciasDoPortal.conferidoEm.value].filter(
      (data): data is Date => data !== null,
    )

    if (datas.length === 0) return ''

    const maisAntiga = new Date(Math.min(...datas.map((data) => data.getTime())))

    return maisAntiga.toLocaleTimeString(INTL_LOCALE[locale.value as Locale], {
      hour: '2-digit',
      minute: '2-digit',
    })
  })

  /**
   * Todos os módulos falharam juntos — quase sempre a rede, não um módulo. Aí vai um aviso só, no
   * topo da pauta, em vez do mesmo aviso repetido em cada módulo com um "Tentar de novo" em cada.
   */
  const falhaGeral = computed(
    () =>
      modulos.value.length > 0 &&
      modulos.value.every((modulo) => modulo.carregado && modulo.situacao === 'falhou'),
  )

  const avisoGeral = computed(() => {
    if (!falhaGeral.value) return ''

    return modulos.value.every((modulo) => modulo.jaConferiu)
      ? t('inicio.pauta.falhouDeNovo')
      : t('inicio.pauta.falhou')
  })

  /** O que dizer quando a conferência de um módulo não deu certo. Vazio quando deu. */
  function avisoDe(modulo: ModuloDaPauta) {
    if (falhaGeral.value) return ''
    if (modulo.situacao === 'parcial') return t('inicio.pauta.parcial')
    if (modulo.situacao !== 'falhou') return ''

    return modulo.jaConferiu ? t('inicio.pauta.falhouDeNovo') : t('inicio.pauta.falhou')
  }

  function reconferir() {
    for (const modulo of modulos.value) {
      void modulo.recarregar()
    }
  }

  /**
   * Sem nada a fazer: quem tem Clínica ou Hotel na barra ouve que está em dia (ou que não deu para
   * conferir); a conta só do Portal segue com a frase do Portal.
   */
  function resumoSemLinhas(): ResumoDaPauta {
    if (!temClinica.value && !temHotel.value) return { estado: 'semModulos' }
    if (!pendenciasDoPortal.carregado.value) return { estado: 'conferindo' }
    if (pendenciasDoPortal.situacao.value === 'falhou') return { estado: 'falhou' }

    return { estado: 'emDia' }
  }

  const resumo = computed<ResumoDaPauta>(() => {
    if (!visivel.value) return resumoSemLinhas()

    if (algumModuloCarregando.value) return { estado: 'conferindo' }

    const linhas = modulos.value.flatMap((modulo) => modulo.linhas)
    const urgentes = linhas.filter((item) => item.tom === 'risco').length

    if (urgentes > 0) return { estado: 'urgentes', total: urgentes }
    if (linhas.length > 0) return { estado: 'esperando', total: linhas.length }
    if (modulos.value.some((modulo) => modulo.situacao !== 'ok')) return { estado: 'falhou' }

    return { estado: 'emDia' }
  })

  return {
    modulos,
    visivel,
    algumModuloCarregando,
    conferindo,
    conferidoEm,
    avisoGeral,
    avisoDe,
    reconferir,
    resumo,
  }
}
