/**
 * O estado do guia "Preparar o hotel", dividido entre quem o mostra: o aviso das telas do Hotel
 * (no `UiPagina`), o cartão do Início e o botão "Guia de configuração" de A casa.
 *
 * - **A casa é lida uma vez** (`GET /catalogos`, 300 leituras por hora por pessoa) e vale por um
 *   minuto: trocar de aba no Hotel não relê. Quem grava na casa (o guia, as telas de A casa)
 *   entrega a leitura nova por `receber`, e o aviso some na hora em que a primeira acomodação nasce.
 * - **Abre sozinho uma vez por empresa neste navegador**, na primeira tela do Hotel com a casa por
 *   montar. Depois, fica o aviso com o botão: fechar o guia não pode esconder que o hotel não
 *   recebe hóspede.
 * - **Quem configura** é quem edita a casa e vê dinheiro (`estabelecimento.editar` e
 *   `hotel.valores`, com o módulo escrevendo): a tabela de preço e a política pedem as duas.
 */
import { computed, ref } from 'vue'

import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { lerCasa, type CasaDoHotel } from '@/service/parceiro/hotel-casa-service'

import { hotelPronto, passosFeitos, quantosFeitos, type IdDoPasso } from './configurar-hotel'

const FRESCA_MS = 60_000

const casa = ref<CasaDoHotel | null>(null)
const lidaEm = ref(0)
const daEmpresa = ref<string | null>(null)
const aberto = ref(false)
/** Sobe a cada gravação do guia: A casa relê quando ele muda. */
const revisao = ref(0)
/** Aumenta quando a casa escolhe não exigir nada agora (o `localStorage` não avisa o Vue). */
const escolhas = ref(0)
let leitura: Promise<void> | null = null

const chave = (nome: string, empresa: string | null) => `hotel.guia.${nome}.${empresa ?? 'sem'}`

function lerMarca(nome: string, empresa: string | null) {
  try {
    return localStorage.getItem(chave(nome, empresa)) === '1'
  } catch {
    return false
  }
}

function gravarMarca(nome: string, empresa: string | null) {
  try {
    localStorage.setItem(chave(nome, empresa), '1')
  } catch {
    /* Sem armazenamento (aba privada cheia): o guia só volta a abrir sozinho. */
  }
}

export function useGuiaDoHotel() {
  const { store, parceiroQuery } = useParceiroPortal()

  const podeLer = computed(
    () => Boolean(store.modulo('HOTEL')?.podeLer) && store.temPermissao('hotel.ler'),
  )
  const podeConfigurar = computed(
    () =>
      podeLer.value &&
      Boolean(store.modulo('HOTEL')?.podeEscrever) &&
      store.temPermissao('estabelecimento.editar') &&
      store.temPermissao('hotel.valores'),
  )

  /** A leitura é desta empresa? Trocar de empresa no seletor esquece a casa da outra. */
  function daEmpresaAtual() {
    return daEmpresa.value === (store.parceiroId ?? null)
  }

  async function carregar(forcar = false) {
    if (!podeLer.value) return
    if (!daEmpresaAtual()) {
      casa.value = null
      lidaEm.value = 0
    }
    if (!forcar && casa.value && Date.now() - lidaEm.value < FRESCA_MS) return
    if (leitura) {
      if (!forcar) return leitura
      /* A leitura em andamento pode ter saído antes da gravação: espera e lê de novo. */
      await leitura
    }

    const empresa = store.parceiroId ?? null
    leitura = (async () => {
      try {
        const lida = await lerCasa(parceiroQuery())
        casa.value = lida
        lidaEm.value = Date.now()
        daEmpresa.value = empresa
      } catch {
        /* Sem a casa, o guia não aparece; a tela de A casa mostra o erro dela. */
      } finally {
        leitura = null
      }
    })()

    return leitura
  }

  /** A leitura que outra tela acabou de fazer (A casa, depois de cada gravação). */
  function receber(lida: CasaDoHotel) {
    casa.value = lida
    lidaEm.value = Date.now()
    daEmpresa.value = store.parceiroId ?? null
  }

  const casaAtual = computed(() => (daEmpresaAtual() ? casa.value : null))

  const semExigenciasPorEscolha = computed(() => {
    void escolhas.value
    return lerMarca('semExigencias', store.parceiroId ?? null)
  })

  const feitos = computed<Record<IdDoPasso, boolean> | null>(() =>
    casaAtual.value ? passosFeitos(casaAtual.value, semExigenciasPorEscolha.value) : null,
  )

  /** Sem leitura não se sabe: nada de aviso por um palpite. */
  const porMontar = computed(() => Boolean(casaAtual.value && !hotelPronto(casaAtual.value)))

  const feitosNaConta = computed(() => (feitos.value ? quantosFeitos(feitos.value) : 0))

  function abrir() {
    aberto.value = true
  }

  /** Abre sozinho só na primeira vez desta empresa neste navegador. */
  function abrirNaPrimeiraVez() {
    const empresa = store.parceiroId ?? null
    if (!podeConfigurar.value || !porMontar.value || lerMarca('mostrado', empresa)) return
    gravarMarca('mostrado', empresa)
    aberto.value = true
  }

  function escolherNaoExigir() {
    gravarMarca('semExigencias', store.parceiroId ?? null)
    escolhas.value += 1
  }

  /** Depois de gravar: relê a casa e avisa A casa para reler a dela. */
  async function mudou() {
    revisao.value += 1
    await carregar(true)
  }

  return {
    casa: casaAtual,
    aberto,
    revisao,
    feitos,
    feitosNaConta,
    porMontar,
    podeLer,
    podeConfigurar,
    carregar,
    receber,
    abrir,
    abrirNaPrimeiraVez,
    escolherNaoExigir,
    mudou,
  }
}
