import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'

import { saudePublicaFechada } from '@/features/saude-publica/prototipo'
import { lerCaminhoDeAbertura } from '@/navegacao/abertura'
import { podeAbrirCaminho, rotaDoModulo } from '@/navegacao/rotas-dos-modulos'
import { isAuthenticated } from '@/service/auth/auth-session'
import { useParceiroStore } from '@/stores/parceiro'

import { getDefaultLandingPath } from '@/utils/navigation/default-landing'

import { tirarTokenDoConvite } from './convite-da-equipe'
import { routes } from './file-routes'
import { moduloDaPaginaAberta } from './paginas-abertas'
import { recarregarSeATelaSumiu } from './pagina-velha'

export const partnerLegacyRedirects: RouteRecordRaw[] = [
  { path: '/parceiro', redirect: '/inicio' },
  { path: '/clinica', redirect: '/inicio' },
  { path: '/veterinario', redirect: '/inicio' },
  /*
   * Compartilhamentos do menu Pets era uma segunda porta para o mesmo cômodo.
   *
   * O acesso temporário que o responsável concede ao prestador tem uma tela só, e ela existe:
   * `/parceiro/acessos`. A entrada em `/veterinario` nasceu na fase de mock do módulo clínico,
   * antes de a de portal ser entregue, e nunca passou de um cartão de "indisponível".
   * Redireciona em vez de sumir porque quem tem o link salvo merece cair na tela que funciona.
   */
  { path: '/veterinario/compartilhamentos', redirect: '/parceiro/acessos' },
  /*
   * O módulo da clínica morava em `/veterinario`, mas quem o usa é a recepção, a enfermagem e o
   * veterinário, e o produto não tem perfil veterinário: o endereço passou a ser `/clinica` (M2 da
   * análise do portal, PJ-RWQBMT). Link salvo, favorito e a rota que a API ainda manda nos
   * contadores (`/veterinario/agenda`) continuam chegando à mesma tela, com a query e o hash.
   */
  {
    path: '/veterinario/:caminho(.*)*',
    redirect: (to) => ({
      path: `/clinica/${([] as string[]).concat(to.params.caminho ?? []).join('/')}`,
      query: to.query,
      hash: to.hash,
    }),
  },
  {
    path: '/parceiro/status',
    redirect: { path: '/settings', query: { aba: 'empresa' } },
  },
  {
    path: '/parceiro/indicacao',
    redirect: { path: '/parceiro/divulgacao', hash: '#indicacao' },
  },
  /* Indicados virou a segunda aba da Divulgação (17/11/2026): link salvo cai na lista. */
  {
    path: '/parceiro/indicados',
    redirect: (to) => ({
      path: '/parceiro/divulgacao',
      query: { ...to.query, aba: 'indicados' },
    }),
  },
  {
    path: '/parceiro/cupons',
    redirect: { path: '/parceiro/divulgacao', hash: '#cupons' },
  },
  {
    path: '/parceiro/resgates',
    redirect: { path: '/parceiro/divulgacao', hash: '#resgates' },
  },
  {
    path: '/parceiro/carteira/extrato',
    redirect: { path: '/parceiro/carteira', query: { aba: 'extrato' } },
  },
  {
    path: '/parceiro/carteira/saques',
    redirect: { path: '/parceiro/carteira', query: { aba: 'saques' } },
  },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [...partnerLegacyRedirects, ...routes],
})

/*
 * Arquivo da tela que sumiu depois de uma publicação nova: sem isto o clique (a seta de Acessos,
 * por exemplo) não faz nada. Recarrega na rota pedida. Ver `pagina-velha.ts`.
 */
router.onError((erro, to) => {
  recarregarSeATelaSumiu(erro, router.resolve(to.fullPath).href)
})

const publicRoutes = new Set(['/auth/login', '/auth/register', '/auth/forgot-password'])

function getSafeRedirectPath(redirect: unknown) {
  if (typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//')) {
    if (
      redirect === '/tutor' ||
      redirect === '/inicio' ||
      redirect === '/parceiro' ||
      redirect === '/clinica' ||
      redirect === '/veterinario'
    ) {
      return getDefaultLandingPath()
    }

    return redirect
  }

  return getDefaultLandingPath()
}

/**
 * A abertura desta visita já aconteceu? A primeira tela com sessão (ao carregar a página ou logo
 * depois de entrar) é a abertura; voltar ao login zera.
 */
let aberturaFeita = false

router.beforeEach(async (to) => {
  const hasActiveSession = isAuthenticated()
  const isPublicRoute = publicRoutes.has(to.path)

  if (isPublicRoute) {
    aberturaFeita = false
  }

  /* O token do convite para a equipe sai da URL antes de qualquer outra decisão. */
  const semToken = tirarTokenDoConvite(to)

  if (semToken) {
    return semToken
  }

  /*
   * A página de agendamento da clínica e a de reserva do hotel, de quem não tem conta, eram
   * protótipos sobre dados locais. As de verdade ficam no site (Q2, E3-05 e E7-03): aqui não
   * abrem. Ver `paginas-abertas.ts`.
   */
  if (moduloDaPaginaAberta(to.path)) {
    return hasActiveSession ? getDefaultLandingPath() : { path: '/auth/login' }
  }

  /*
   * A Saúde pública é protótipo só fora da produção (pedido do Luís, 14/12/2026): no build da
   * `main`, o endereço volta ao Início, como o menu, que já não mostra o espaço.
   */
  if (saudePublicaFechada(to.path)) {
    return hasActiveSession ? getDefaultLandingPath() : { path: '/auth/login' }
  }

  /*
   * Tela de Clínica ou Hotel: abre com o módulo ligado no servidor, a permissão da conta e a tela
   * já integrada (`navegacao/rotas-dos-modulos.ts`). Vale também no modo demonstração, que só
   * responde a API no lugar do servidor. Menu escondido não basta: sem esta guarda, quem tem
   * `/clinica/agenda` no histórico continuaria entrando.
   */
  if (hasActiveSession && rotaDoModulo(to.path)) {
    const store = useParceiroStore()

    if (store.loadState !== 'ready') {
      await store.bootstrap().catch(() => undefined)
    }

    const liberada = podeAbrirCaminho(to.path, {
      podeLer: (modulo) => store.modulo(modulo)?.podeLer ?? false,
      temPermissao: (permissao) => store.temPermissao(permissao),
    })

    if (!liberada) {
      return getDefaultLandingPath()
    }
  }

  if (to.path === '/' || to.path === '/tutor') {
    return hasActiveSession
      ? getDefaultLandingPath()
      : {
          path: '/auth/login',
          query: {
            redirect: getDefaultLandingPath(),
          },
        }
  }

  if (!hasActiveSession && !isPublicRoute) {
    return {
      path: '/auth/login',
      query: {
        redirect: to.fullPath,
      },
    }
  }

  if (hasActiveSession && isPublicRoute) {
    return to.path === '/auth/login'
      ? getSafeRedirectPath(to.query.redirect)
      : getDefaultLandingPath()
  }

  /*
   * Onde o portal abre (PJ-1DOHZZ): a abertura que cairia no Início vai para o espaço que a pessoa
   * escolheu em "Personalizar menu". Uma vez por visita: depois disso o Início é o Início. A guarda
   * dos módulos, acima, confere a tela de novo quando o caminho chega (sem módulo ou sem
   * permissão, ela devolve o Início, e a abertura já está feita: sem volta em círculo).
   */
  if (hasActiveSession && !aberturaFeita) {
    aberturaFeita = true

    const caminho = to.path === '/inicio' ? lerCaminhoDeAbertura() : null

    if (caminho && caminho !== '/inicio') {
      return caminho
    }
  }

  return true
})

export default router
