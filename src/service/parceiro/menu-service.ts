/**
 * O menu personalizável do parceiro (PJ-1DOHZZ e PJ-00PEYS, guia `menu-personalizavel.md`): o que a
 * pessoa vê no menu do portal, arrumado por ela (esconder, ordem, fixar, espaço inicial) ou pelo
 * padrão do estabelecimento, mais o formato do menu (o que morava só no `localStorage`).
 *
 * Nada aqui libera tela: a lista já vem só com o que a pessoa abre (módulo legível e permissão), e o
 * portal continua escondendo o que as regras dele escondem por cima. Erro decide pelo `codigo`
 * (`MENU_VERSAO_MUDOU`, `MENU_FIXADOS_DEMAIS`, `MENU_APENAS_DONO`, `MENU_LAYOUT_INVALIDO`,
 * `MENU_TAXA_EXCEDIDA`); a frase é a `message` da API.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  ChaveDoMenu,
  EspacoInicialDoMenu,
  LayoutDoMenuDto,
  MenuDoParceiroDto,
  PadraoDoMenuDto,
  PadraoDoMenuRespostaDto,
  PreferenciasDoMenuDto,
  SuperficieDoMenu,
} from '../contrato/openapi'

export type MenuDoParceiro = MenuDoParceiroDto
export type PadraoDoMenu = PadraoDoMenuRespostaDto
export type PreferenciasDoMenu = PreferenciasDoMenuDto
export type PreferenciasDoPadrao = PadraoDoMenuDto
export type LayoutDoMenu = LayoutDoMenuDto
export type { ChaveDoMenu, EspacoInicialDoMenu }

type ConsultaDoMenu = {
  parceiroId?: string | null
  /** O portal pede sempre `PORTAL`; o app do parceiro manda `APP`. */
  superficie?: SuperficieDoMenu
}

function consulta(params?: ConsultaDoMenu) {
  const busca = new URLSearchParams({ superficie: params?.superficie ?? 'PORTAL' })

  if (params?.parceiroId) busca.set('parceiroId', params.parceiroId)

  return `?${busca.toString()}`
}

/** O menu da pessoa, lido ao abrir o portal e relido quando o catálogo muda (`/eu`). */
export async function lerMenu(params?: ConsultaDoMenu) {
  const resposta = await apiFetch<ApiEnvelope<MenuDoParceiro>>(
    `/parceiro/portal/menu${consulta(params)}`,
  )

  return resposta.data
}

/**
 * Salva o menu da pessoa com a `versao` lida. Campo ausente fica como está; só o `layout` não
 * personaliza o menu. Devolve o menu inteiro, como o GET.
 */
export async function salvarPreferenciasDoMenu(
  preferencias: PreferenciasDoMenu,
  params?: ConsultaDoMenu,
) {
  const resposta = await apiFetch<ApiEnvelope<MenuDoParceiro>>(
    `/parceiro/portal/menu/preferencias${consulta(params)}`,
    { method: 'PUT', body: JSON.stringify(preferencias) },
  )

  return resposta.data
}

/** "Restaurar o padrão": o menu volta ao do estabelecimento (o formato fica). 200 com o menu. */
export async function restaurarMenu(params?: ConsultaDoMenu) {
  const resposta = await apiFetch<ApiEnvelope<MenuDoParceiro>>(
    `/parceiro/portal/menu/preferencias${consulta(params)}`,
    { method: 'DELETE' },
  )

  return resposta.data
}

/** O padrão do estabelecimento, no recorte de quem pede; `podeEditar` diz se é o dono. */
export async function lerPadraoDoMenu(params?: ConsultaDoMenu) {
  const resposta = await apiFetch<ApiEnvelope<PadraoDoMenu>>(
    `/parceiro/portal/menu/padrao${consulta(params)}`,
  )

  return resposta.data
}

/** Salva o padrão do estabelecimento (só o dono; sem formato). */
export async function salvarPadraoDoMenu(
  preferencias: PreferenciasDoPadrao,
  params?: ConsultaDoMenu,
) {
  const resposta = await apiFetch<ApiEnvelope<PadraoDoMenu>>(
    `/parceiro/portal/menu/padrao${consulta(params)}`,
    { method: 'PUT', body: JSON.stringify(preferencias) },
  )

  return resposta.data
}
