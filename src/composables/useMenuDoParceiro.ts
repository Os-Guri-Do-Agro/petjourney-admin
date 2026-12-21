/**
 * O menu da pessoa vindo da API (PJ-1DOHZZ): a arrumação (escondidos, ordem, fixados, espaço
 * inicial) e o formato do menu, que deixou de morar só no navegador.
 *
 * ## Quando lê
 *
 * Uma vez ao abrir o portal (com o contexto do parceiro pronto), ao trocar de parceiro, e de novo
 * quando o `/eu` traz outra `versaoDoCatalogo`. Salvar e restaurar já devolvem o menu inteiro.
 *
 * ## O primeiro desenho
 *
 * O último menu lido fica guardado neste navegador (por pessoa e por parceiro): a barra já nasce
 * arrumada, sem piscar nem pular quando a resposta chega. Sem nada guardado, o menu é o de sempre
 * até a API responder. Se a API falha (erro, rede), fica o guardado ou o de sempre, sem aviso: o
 * resto do portal segue.
 *
 * ## As áreas do dono (PJ-YI5IA3, 21/12/2026)
 *
 * Com áreas escolhidas, o menu de sempre mostraria justamente o que o dono pediu para não ver. Sem
 * nada guardado, a barra espera a primeira resposta (no máximo `ESPERA_MAXIMA_DO_RECORTE_MS`) em
 * vez de mostrar tudo e depois recortar. E a primeira resposta depois do login pode vir sem o
 * recorte das áreas (a API estoura o prazo das pendências e lista tudo; ver `recorteDasAreasFaltou`):
 * aí o portal faz o recorte, não guarda essa resposta e relê logo depois, quando ela já vem certa.
 *
 * ## O formato do menu
 *
 * Lateral ou no alto, densidade, largura, selos, estilo e espaços abertos (`useLayoutPreferences`)
 * passam a vir da API e a ser salvos nela a cada troca (só o `layout`, que não personaliza o menu).
 * O `localStorage` continua como cache do primeiro desenho. Com o `layout` nulo na API, o formato
 * deste navegador fica como está e nada é gravado: a primeira troca da pessoa grava.
 *
 * Singleton de módulo, como as pendências: a moldura e a tela de personalizar leem o mesmo menu.
 */
import { computed, effectScope, ref, watch } from 'vue'

import {
  navigatorBadges,
  navigatorDensity,
  navigatorLayout,
  navigatorMode,
  navigatorStyle,
  navigatorWidth,
  layoutFormat,
  NAVIGATOR_BADGES,
  NAVIGATOR_DENSITIES,
  NAVIGATOR_MODES,
  NAVIGATOR_STYLES,
  NAVIGATOR_WIDTHS,
  LAYOUT_FORMATS,
} from '@/composables/useLayoutPreferences'
import { donoDaAbertura, gravarCaminhoDeAbertura } from '@/navegacao/abertura'
import {
  aplicarRascunho,
  areasEscolhidas,
  chavesComDadoForaDasAreas,
  recortarAsAreas,
  recorteDasAreasFaltou,
  type Rascunho,
} from '@/navegacao/menu-da-api'
import { ApiError } from '@/service/api'
import { authSessionVersion } from '@/service/auth/auth-session'
import {
  lerMenu,
  restaurarMenu,
  salvarPreferenciasDoMenu,
  type LayoutDoMenu,
  type MenuDoParceiro,
  type PreferenciasDoMenu,
} from '@/service/parceiro/menu-service'
import { useParceiroStore } from '@/stores/parceiro'

/**
 * `v2` desde 21/12/2026: só guarda o menu com o recorte das áreas conferido. O guardado de antes
 * (`petjourney-menu:<dono>`) podia ser a resposta sem o recorte, e o primeiro desenho mostrava de novo
 * Prontuários e Internação em "Mais áreas": ele é ignorado e apagado.
 */
const PREFIXO_DO_CACHE = 'petjourney-menu-v2'
const PREFIXO_ANTIGO_DO_CACHE = 'petjourney-menu'
const ESPERA_DO_FORMATO_MS = 800
/**
 * A releitura da resposta que veio sem o recorte das áreas. A API segue lendo as pendências depois
 * de responder e o cache dela dura 30 s; no dev, as pendências frias levaram 1,9 a 2,2 s e a resposta
 * do menu 1,4 s, então 1,5 s depois dela a segunda leitura já vem recortada (medido em 21/12/2026).
 */
const ESPERA_DA_RELEITURA_MS = 1500
/** Releituras por resposta sem recorte. Depois delas a resposta vale: a conta tem dado em tudo. */
const MAXIMO_DE_RELEITURAS = 2
/** O teto da barra vazia à espera do primeiro menu: passou, o menu de sempre, como sem a API. */
const ESPERA_MAXIMA_DO_RECORTE_MS = 5000

/** De quem é o menu em memória: `<usuario>:<parceiro>`. */
const dono = ref<string | null>(null)
const menu = ref<MenuDoParceiro | null>(null)
/** O último menu que a API devolveu: a prévia da tela de personalizar volta a ele se salvar falhar. */
let confirmado: MenuDoParceiro | null = null
/** O último menu com o recorte das áreas conferido: o que ele lista de fora das áreas tem dado. */
let recortado: MenuDoParceiro | null = null
/** O menu em memória veio da API nesta visita (só assim há `versao` para salvar). */
const lidoAgora = ref(false)
const carregando = ref(false)
/** A barra espera a primeira resposta: há áreas escolhidas e nada guardado (o menu de sempre as ignora). */
const esperandoORecorte = ref(false)
/** Uma frase para a moldura mostrar (o formato que não salvou por taxa ou por build velha). */
const aviso = ref<string | null>(null)

/** O formato que a API já tem (ou que acabou de receber daqui): igual a ele, nada a gravar. */
let formatoConhecido: string | null = null
let esperaDoFormato: ReturnType<typeof setTimeout> | null = null
let tetoDaEspera: ReturnType<typeof setTimeout> | null = null
let releitura: ReturnType<typeof setTimeout> | null = null
let releiturasFeitas = 0
/** As gravações vão uma de cada vez: a `versao` de uma é a que a anterior devolveu. */
let fila: Promise<unknown> = Promise.resolve()
/** A leitura em voo e de quem ela é: a de outro dono (troca no meio) não serve ao de agora. */
let leituraEmVoo: { chave: string; promessa: Promise<void> } | null = null

const chaveDaSessao = donoDaAbertura

function lerGuardado(chave: string): MenuDoParceiro | null {
  try {
    localStorage.removeItem(`${PREFIXO_ANTIGO_DO_CACHE}:${chave}`)

    const guardado = JSON.parse(localStorage.getItem(`${PREFIXO_DO_CACHE}:${chave}`) ?? 'null')

    return guardado && Array.isArray(guardado.espacos) && Array.isArray(guardado.fixados)
      ? (guardado as MenuDoParceiro)
      : null
  } catch {
    return null
  }
}

function guardar(chave: string, valor: MenuDoParceiro) {
  try {
    localStorage.setItem(`${PREFIXO_DO_CACHE}:${chave}`, JSON.stringify(valor))
  } catch {
    /* Sem armazenamento, o menu só espera a API a cada visita. */
  }
}

/* ------------------------------------------------------------------------------ o formato */

/** O formato deste navegador, nos campos e valores que a API aceita. */
export function formatoAtual(): Required<LayoutDoMenu> {
  return {
    formato: layoutFormat.value,
    densidade: navigatorDensity.value,
    largura: navigatorWidth.value,
    selos: navigatorBadges.value,
    estilo: navigatorStyle.value,
    modo: navigatorMode.value,
  }
}

const vale = <T extends string>(lista: readonly T[], valor: unknown): valor is T =>
  typeof valor === 'string' && (lista as readonly string[]).includes(valor)

/**
 * Os formatos que uma conta pode ter guardado na API. A escolha hoje é só `secoes` ou `topo`
 * (`LAYOUT_FORMATS`); `ladrilhos` e `icones` saíram em 16/12/2026, mas quem os escolheu antes ainda
 * os tem guardados, e os dois continuam sendo a barra lateral.
 */
const FORMATOS_GUARDADOS = [...LAYOUT_FORMATS, 'ladrilhos', 'icones'] as const

/**
 * Põe o formato da API nas preferências da tela. Campo ausente ou fora da lista fica como está: o
 * formato de antes da API, deste navegador, é o padrão de quem ainda não escolheu.
 */
function aplicarFormato(layout: LayoutDoMenu) {
  if (vale(NAVIGATOR_DENSITIES, layout.densidade)) navigatorDensity.value = layout.densidade
  if (vale(NAVIGATOR_BADGES, layout.selos)) navigatorBadges.value = layout.selos
  if (vale(NAVIGATOR_MODES, layout.modo)) navigatorMode.value = layout.modo
  if (vale(NAVIGATOR_STYLES, layout.estilo)) navigatorStyle.value = layout.estilo
  if (vale(NAVIGATOR_WIDTHS, layout.largura)) navigatorWidth.value = layout.largura

  if (vale(FORMATOS_GUARDADOS, layout.formato)) {
    navigatorLayout.value = layout.formato === 'topo' ? 'topo' : 'lateral'

    /* Quem tinha escolhido "Só ícones" continua com a barra estreita: o botão no alto dela a abre. */
    if (layout.formato === 'icones') navigatorWidth.value = 'icones'
  }
}

/** As áreas que o dono escolheu, do `/eu` do contexto de agora. */
function escolhidasDaVez() {
  return areasEscolhidas(useParceiroStore().eu?.onboarding)
}

function receber(chave: string, valor: MenuDoParceiro, { comFormato = true } = {}) {
  if (dono.value !== chave) return

  const escolhidas = escolhidasDaVez()
  /*
   * Sem o recorte das áreas: o portal recorta, não guarda e relê (até o máximo; depois, vale). Se o
   * recorte não tira nada (tudo o que veio de fora o último menu recortado já mostrava), vale já.
   */
  const naTela =
    releiturasFeitas < MAXIMO_DE_RELEITURAS && recorteDasAreasFaltou(valor, escolhidas)
      ? recortarAsAreas(valor, escolhidas, chavesComDadoForaDasAreas(recortado, escolhidas))
      : valor
  const semRecorte = naTela !== valor

  menu.value = naTela
  confirmado = naTela
  lidoAgora.value = true

  if (semRecorte) {
    releiturasFeitas += 1
    reler()
  } else {
    releiturasFeitas = 0
    recortado = valor
    guardar(chave, valor)
  }

  if (comFormato && valor.layout) aplicarFormato(valor.layout)
  if (comFormato || formatoConhecido === null) formatoConhecido = JSON.stringify(formatoAtual())
}

function reler() {
  if (releitura) clearTimeout(releitura)
  releitura = setTimeout(() => {
    releitura = null
    void carregar({ comFormato: false })
  }, ESPERA_DA_RELEITURA_MS)
}

/* ------------------------------------------------------------------------------ leitura */

function parceiroDaVez() {
  return useParceiroStore().parceiroId
}

/**
 * Sem nada na barra ainda e com áreas escolhidas, a barra espera a resposta em vez de mostrar o menu
 * de sempre (o que o dono pediu para não ver). O teto devolve o menu de sempre à API lenta.
 */
function esperarORecorte() {
  if (menu.value || escolhidasDaVez().length === 0) return

  esperandoORecorte.value = true
  if (tetoDaEspera) clearTimeout(tetoDaEspera)
  tetoDaEspera = setTimeout(pararDeEsperar, ESPERA_MAXIMA_DO_RECORTE_MS)
}

function pararDeEsperar() {
  esperandoORecorte.value = false
  if (tetoDaEspera) clearTimeout(tetoDaEspera)
  tetoDaEspera = null
}

async function carregar({ comFormato = true } = {}) {
  const chave = dono.value
  const parceiroId = parceiroDaVez()

  /*
   * Sem parceiro, o dono em memória é o de antes de sair: na saída, o `/eu` zerado avisava "as áreas
   * mudaram" antes de o dono trocar, e o portal pedia o menu sem `parceiroId` e já sem token (401,
   * visto em 21/12/2026 ao sair da portal-demo).
   */
  if (!chave || !parceiroId) return

  if (leituraEmVoo?.chave === chave) return leituraEmVoo.promessa

  carregando.value = true
  esperarORecorte()

  const promessa: Promise<void> = lerMenu({ parceiroId })
    .then((valor) => receber(chave, valor, { comFormato }))
    .catch(() => {
      /* Sem a API do menu, o guardado ou o de sempre: nada a mostrar à pessoa. */
    })
    .finally(() => {
      /* A leitura de um dono que já saiu não mexe na de agora. */
      if (leituraEmVoo?.promessa !== promessa) return

      carregando.value = false
      leituraEmVoo = null
      pararDeEsperar()
    })

  leituraEmVoo = { chave, promessa }

  return promessa
}

/** Troca de dono (outra pessoa, outro parceiro): o guardado dele na hora, a API logo depois. */
function assumir(chave: string | null) {
  if (chave === dono.value) return

  dono.value = chave
  lidoAgora.value = false
  formatoConhecido = null
  menu.value = chave ? lerGuardado(chave) : null
  confirmado = menu.value
  recortado = menu.value
  releiturasFeitas = 0
  if (releitura) clearTimeout(releitura)
  releitura = null
  pararDeEsperar()

  /* O formato guardado com o menu é o da última leitura: vale já no primeiro desenho. */
  if (menu.value?.layout) aplicarFormato(menu.value.layout)
}

/* ------------------------------------------------------------------------------ gravação */

function enfileirar<T>(tarefa: () => Promise<T>): Promise<T> {
  const vez = fila.then(tarefa, tarefa)

  fila = vez.catch(() => undefined)

  return vez
}

function ehCodigo(erro: unknown, codigo: string) {
  return erro instanceof ApiError && erro.codigo === codigo
}

/**
 * Salva a arrumação do menu (sem o `versao`, que sai daqui). Devolve o menu salvo. Com
 * `MENU_VERSAO_MUDOU`, relê o menu e repassa o erro: a tela mostra a frase e a versão de agora.
 */
export function salvarPreferencias(
  preferencias: Omit<PreferenciasDoMenu, 'versao' | 'layout'>,
): Promise<MenuDoParceiro> {
  const chave = dono.value

  return enfileirar(async () => {
    if (!chave || !menu.value || !lidoAgora.value) {
      await carregar()
    }

    try {
      const salvo = await salvarPreferenciasDoMenu(
        { ...preferencias, versao: menu.value?.versao ?? 0 },
        { parceiroId: parceiroDaVez() },
      )

      if (chave) receber(chave, salvo, { comFormato: false })

      return salvo
    } catch (erro) {
      if (ehCodigo(erro, 'MENU_VERSAO_MUDOU')) {
        await carregar({ comFormato: false })
      }

      throw erro
    }
  })
}

/** "Restaurar o padrão": o menu volta ao do estabelecimento; o formato fica. */
export function restaurarPadrao(): Promise<MenuDoParceiro> {
  const chave = dono.value

  return enfileirar(async () => {
    const restaurado = await restaurarMenu({ parceiroId: parceiroDaVez() })

    if (chave) receber(chave, restaurado, { comFormato: false })

    return restaurado
  })
}

/**
 * A barra já com a arrumação da tela de personalizar, antes de o PUT voltar: o menu muda na hora. A
 * resposta substitui a prévia; se salvar falhar, `desfazerPrevia` volta ao último menu da API.
 */
export function mostrarPrevia(rascunho: Rascunho) {
  if (menu.value) menu.value = aplicarRascunho(menu.value, rascunho)
}

export function desfazerPrevia() {
  menu.value = confirmado
}

/** Grava o formato da tela (só ele: não personaliza o menu). Um 409 relê e tenta mais uma vez. */
function gravarFormato() {
  const chave = dono.value

  if (!chave || !lidoAgora.value) return

  const formato = formatoAtual()
  const texto = JSON.stringify(formato)

  if (texto === formatoConhecido) return

  void enfileirar(async () => {
    const tentar = () =>
      salvarPreferenciasDoMenu(
        { versao: menu.value?.versao ?? 0, layout: formato },
        { parceiroId: parceiroDaVez() },
      )

    try {
      let salvo: MenuDoParceiro

      try {
        salvo = await tentar()
      } catch (erro) {
        if (!ehCodigo(erro, 'MENU_VERSAO_MUDOU')) throw erro
        await carregar({ comFormato: false })
        salvo = await tentar()
      }

      formatoConhecido = texto
      receber(chave, salvo, { comFormato: false })
    } catch (erro) {
      /* Sem rede, o formato fica neste navegador e vai na próxima troca. Taxa e build velha avisam. */
      if (
        erro instanceof ApiError &&
        (erro.codigo === 'MENU_LAYOUT_INVALIDO' || erro.codigo === 'MENU_TAXA_EXCEDIDA')
      ) {
        aviso.value = erro.message
      }
    }
  })
}

/* ------------------------------------------------------------------------------ a abertura */

/**
 * O caminho onde o portal abre (o espaço inicial da pessoa), guardado para o roteador decidir antes
 * de a moldura montar (`navegacao/abertura.ts`). Quem calcula é o mapa (`espacos.ts`), que sabe o
 * primeiro destino do espaço.
 */
export function guardarCaminhoDeAbertura(caminho: string) {
  if (dono.value) gravarCaminhoDeAbertura(dono.value, caminho)
}

/* ------------------------------------------------------------------------------ a ligação */

let ligado = false

function ligar() {
  if (ligado) return
  ligado = true

  effectScope(true).run(() => {
    const store = useParceiroStore()
    const ativo = computed(
      () =>
        store.loadState === 'ready' &&
        !store.semAcessoParceiro &&
        !store.cadastroSuspenso &&
        Boolean(store.parceiroId),
    )

    /* O guardado já no primeiro desenho, antes de o contexto chegar. */
    watch(
      [() => store.parceiroId, authSessionVersion],
      ([parceiroId]) => assumir(chaveDaSessao(parceiroId)),
      { immediate: true },
    )

    watch(
      [ativo, dono],
      ([pronto, chave]) => {
        if (pronto && chave && !lidoAgora.value) void carregar()
      },
      { immediate: true },
    )

    /*
     * O dono mudou as áreas no assistente (PJ-YI5IA3): a API lista outros destinos (o que saiu das
     * áreas e não tem dado deixa de vir). O `/eu` relido traz as áreas novas; o menu relê atrás.
     */
    watch(
      () => store.eu?.onboarding?.areas?.join(','),
      (agora, antes) => {
        if (antes !== undefined && agora !== antes && lidoAgora.value) {
          void carregar({ comFormato: false })
        }
      },
    )

    /* O catálogo mudou (versão nova da API): relê. */
    watch(
      () => store.eu?.menu?.versaoDoCatalogo,
      (versao) => {
        if (versao && lidoAgora.value && menu.value && versao !== menu.value.versaoDoCatalogo) {
          void carregar()
        }
      },
    )

    watch(
      formatoAtual,
      () => {
        if (esperaDoFormato) clearTimeout(esperaDoFormato)
        esperaDoFormato = setTimeout(gravarFormato, ESPERA_DO_FORMATO_MS)
      },
      { deep: true },
    )
  })
}

export function useMenuDoParceiro() {
  ligar()

  return {
    menu: computed(() => menu.value),
    /** Já há resposta da API nesta visita: dá para salvar. */
    lidoAgora: computed(() => lidoAgora.value),
    carregando: computed(() => carregando.value),
    /** Com áreas escolhidas e nada guardado, a barra espera o primeiro menu (PJ-YI5IA3). */
    esperandoORecorte: computed(() => esperandoORecorte.value),
    aviso,
    recarregar: () => carregar({ comFormato: false }),
    salvarPreferencias,
    restaurarPadrao,
    mostrarPrevia,
    desfazerPrevia,
  }
}

/** Zera o singleton (para o teste). */
export function limparMenuDoParceiro() {
  dono.value = null
  menu.value = null
  confirmado = null
  recortado = null
  lidoAgora.value = false
  carregando.value = false
  aviso.value = null
  formatoConhecido = null
  leituraEmVoo = null
  fila = Promise.resolve()
  releiturasFeitas = 0
  pararDeEsperar()

  if (esperaDoFormato) clearTimeout(esperaDoFormato)
  esperaDoFormato = null
  if (releitura) clearTimeout(releitura)
  releitura = null
}
