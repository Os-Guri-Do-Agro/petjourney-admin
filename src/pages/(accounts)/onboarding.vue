<script setup lang="ts">
/**
 * O assistente de configuração (PJ-JIZWGB, guia `onboarding-do-parceiro.md`): tipo, áreas,
 * estabelecimento, horário, serviços, espaços, equipe, financeiro e revisão, nessa ordem, só os
 * passos que aparecem para as áreas escolhidas.
 *
 * ## A forma
 *
 * À esquerda, os passos numa coluna, cada um com o estado (feito, pulado, falta) e o selo dos
 * obrigatórios; à direita, o passo aberto numa caixa só, com uma coisa a fazer. O passo aberto mora
 * no endereço (`?passo=`), então voltar e recarregar caem no mesmo lugar. Sem passo no endereço,
 * abre o primeiro que falta (`passoAtual`).
 *
 * ## Onde cada passo salva
 *
 * Na tela de verdade de cada assunto: o perfil e os horários do estabelecimento abrem as gavetas de
 * lá (com o nome e o fuso sugeridos pela API); serviços e espaços têm o pacote inicial da Clínica e
 * os atalhos para as telas; equipe e financeiro levam às telas deles. O que a pessoa configura fora
 * do assistente também conta como feito: a tela relê o estado ao abrir.
 *
 * Nunca prende ninguém: "Fazer depois" leva ao Início, e o item "Configuração inicial" do menu
 * traz de volta.
 *
 * ## Depois de concluída, e quem não é o dono (PJ-7ARC8U)
 *
 * Concluída, a tela abre na revisão, que diz isso e oferece "Reabrir configuração" (o item do menu
 * tem o mesmo nome): reabrir volta ao passo das áreas, com as escolhas de antes. Quem não é o dono
 * (o gestor) vê só os passos que ele consegue salvar (`podeEditar`), sem pular, confirmar,
 * concluir nem reabrir; se a API recusar por não ser o dono, a tela para de oferecer a ação.
 */
import Button from 'primevue/button'
import { useToast } from 'primevue/usetoast'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter, type RouteLocationRaw } from 'vue-router'

import PassoDasAreas from '@/components/onboarding/PassoDasAreas.vue'
import {
  andamento,
  estadoParaQuemVe,
  ICONE_DO_PASSO,
  nenhumaAreaDisponivel,
  passoAnterior,
  passoDepoisDeSalvar,
  passoParaAbrir,
  passoSeguinte,
} from '@/components/onboarding/passos'
import { useOnboarding, type ResultadoDaAcao } from '@/components/onboarding/useOnboarding'
import EstabelecimentoHorariosGaveta from '@/components/parceiro/estabelecimento/EstabelecimentoHorariosGaveta.vue'
import EstabelecimentoPerfilGaveta from '@/components/parceiro/estabelecimento/EstabelecimentoPerfilGaveta.vue'
import EstabelecimentoSemana from '@/components/parceiro/estabelecimento/EstabelecimentoSemana.vue'
import { hojeNoFuso, nomeDoFuso, temHorario } from '@/components/parceiro/estabelecimento/horario'
import UiPagina from '@/components/ui/UiPagina.vue'
import { useEspacos, type IdDoEspaco } from '@/navegacao/espacos'
import { ApiError } from '@/service/api'
import {
  obterEstabelecimento,
  salvarHorarios,
  salvarPerfil,
  type DadosDoEstabelecimento,
  type Estabelecimento,
  type HorarioDoDia,
  type PerfilDoEstabelecimento,
} from '@/service/parceiro/estabelecimento-service'
import {
  criarPacoteInicial,
  type AreaDoPortal,
  type ChaveDoPasso,
  type PacoteInicial,
  type PassoDoOnboarding,
} from '@/service/parceiro/onboarding-service'
import { getParceiroCadastro } from '@/service/parceiro/parceiro-portal-service'
import type { CategoriaParceiro } from '@/service/parceiro/types'
import { useParceiroStore } from '@/stores/parceiro'
import { formatPhone } from '@/utils/format/phone'
import { SUPPORT_CONTACTS } from '@/utils/parceiro/support-contacts'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const toast = useToast()
const store = useParceiroStore()
const { espacos } = useEspacos()
const onboarding = useOnboarding()
const { podeGerir } = onboarding
/** O assistente como quem olha o vê: o dono, todos os passos; o gestor, os que ele salva. */
const estado = computed(() =>
  onboarding.estado.value ? estadoParaQuemVe(onboarding.estado.value, podeGerir.value) : null,
)

const consulta = () => ({ parceiroId: store.parceiroId })

/* ------------------------------------------------------------------------- o passo aberto */

const chave = computed<ChaveDoPasso | null>(() =>
  estado.value ? passoParaAbrir(estado.value, route.query.passo as string | undefined) : null,
)

const passo = computed<PassoDoOnboarding | null>(
  () => estado.value?.passos.find((item) => item.chave === chave.value) ?? null,
)

const numero = computed(() =>
  estado.value && passo.value ? estado.value.passos.indexOf(passo.value) + 1 : 0,
)

const resolvido = computed(() => passo.value?.estado !== 'PENDENTE')

const progresso = computed(() => (estado.value ? andamento(estado.value) : null))

function irPara(destino: ChaveDoPasso | null) {
  if (!destino) return

  void router.replace({ query: { ...route.query, passo: destino } })
}

/* ----------------------------------------------------------------------------- carregar */

async function carregar() {
  await onboarding.ler()
}

onMounted(carregar)

/* Cada passo lê o que mostra só quando abre. */
const cadastro = ref<{ categorias: CategoriaParceiro[] } | null>(null)
const estabelecimento = ref<Estabelecimento | null>(null)
const erroDoDominio = ref<string | null>(null)
/** O que o pacote inicial criou (ou achou), na última vez que foi pedido neste passo. */
const pacote = ref<PacoteInicial | null>(null)
/** O rascunho das áreas marcadas, antes de salvar. */
const areas = ref<AreaDoPortal[]>([])
/** A área recusada por falta de módulo (409), com o caminho para ela. */
const semModulo = ref<Extract<ResultadoDaAcao, { ok: false }>['semModulo']>(null)

watch(
  chave,
  async (atual) => {
    erroDoDominio.value = null
    pacote.value = null
    semModulo.value = null

    if (atual === 'TIPO' && !cadastro.value) {
      cadastro.value = await getParceiroCadastro(consulta()).catch(() => null)
    }

    if ((atual === 'ESTABELECIMENTO' || atual === 'EXPEDIENTE') && !estabelecimento.value) {
      estabelecimento.value = await obterEstabelecimento(consulta()).catch(() => null)
    }

    if (atual === 'AREAS') areas.value = [...(estado.value?.areas ?? [])]
  },
  { immediate: true },
)

/* Relida a configuração, as áreas do rascunho voltam às gravadas (passo das áreas aberto). */
watch(
  () => estado.value?.areas,
  (gravadas) => {
    if (chave.value === 'AREAS' && gravadas) areas.value = [...gravadas]
  },
)

/* -------------------------------------------------------------------------- os destinos */

function destino(espaco: IdDoEspaco, id: string) {
  return espacos.value.find((item) => item.id === espaco)?.destinos.find((item) => item.id === id)
}

type Atalho = { id: string; rotulo: string; icone: string; to: RouteLocationRaw }

/** A área foi escolhida (sem nenhuma escolhida, todas contam, como no menu). */
function escolheu(area: AreaDoPortal) {
  const escolhidas = estado.value?.areas ?? []

  return !escolhidas.length || escolhidas.includes(area)
}

function atalho(espaco: IdDoEspaco, id: string, rotulo: string, area?: AreaDoPortal): Atalho[] {
  if (area && !escolheu(area)) return []

  const achado = destino(espaco, id)

  return achado ? [{ id: `${espaco}-${id}`, rotulo, icone: achado.icone, to: achado.to }] : []
}

/* -------------------------------------------------------------------------------- TIPO */

const ROTA_DO_CADASTRO = { path: '/settings', query: { aba: 'empresa' } }

/* ------------------------------------------------------------------------------- ÁREAS */

/** Nenhuma área possível para o tipo do estabelecimento: a ação é só o portal comercial. */
const soComercial = computed(() => nenhumaAreaDisponivel(estado.value?.opcoesDeArea ?? []))

async function salvarAreas() {
  semModulo.value = null
  if (soComercial.value) areas.value = []

  const resultado = await onboarding.salvarAreas(areas.value)

  if (resultado.ok && estado.value) irPara(passoDepoisDeSalvar(estado.value, 'AREAS'))
  if (!resultado.ok) semModulo.value = resultado.semModulo
}

/* ------------------------------------------------------------- ESTABELECIMENTO e EXPEDIENTE */

const perfilAberto = ref(false)
const horariosAbertos = ref(false)
const salvandoNoDominio = ref(false)
const erroDaGaveta = ref<Error | null>(null)

/**
 * O perfil que a gaveta abre: o gravado, ou o sugerido pela API enquanto o perfil não existe (nome
 * e fuso; nunca endereço nem telefone).
 */
const perfilDaGaveta = computed<PerfilDoEstabelecimento | null>(() => {
  const gravado = estabelecimento.value?.perfil

  if (gravado) return gravado

  const sugerido = estado.value?.prefill.estabelecimento

  return sugerido ? perfilVazio(sugerido.nomePublico, sugerido.fusoHorario) : null
})

function perfilVazio(nomePublico: string, fusoHorario: string): PerfilDoEstabelecimento {
  return {
    nomePublico,
    fusoHorario,
    descricao: null,
    idiomaDosTextos: 'pt-BR',
    telefonePublico: null,
    whatsappPublico: null,
    telefonePlantao: null,
    emailPublico: null,
    site: null,
    cep: null,
    logradouro: null,
    numero: null,
    complemento: null,
    bairro: null,
    cidade: null,
    uf: null,
    pais: 'BR',
    latitude: null,
    longitude: null,
    mostrarMapa: true,
    mostrarEndereco: true,
    mensagemForaDoHorario: null,
    orientacaoEmergencia: null,
    publicado: false,
    publicadoEm: null,
  }
}

/** O erro da tela de domínio, no texto do passo quando o passo conhece o código. */
function erroDoPasso(falha: unknown) {
  if (falha instanceof ApiError && falha.codigo === 'FUSO_COM_RESERVAS_VIVAS') {
    return new Error(t('onboarding.estabelecimento.fusoComReservas'))
  }

  return falha instanceof Error ? falha : new Error(t('onboarding.erroAoSalvar'))
}

async function depoisDoDominio(passoSalvo: ChaveDoPasso) {
  await onboarding.ler()

  if (estado.value && passo.value?.chave === passoSalvo && resolvido.value) {
    irPara(passoDepoisDeSalvar(estado.value, passoSalvo))
  }
}

async function salvarOPerfil(dados: DadosDoEstabelecimento) {
  salvandoNoDominio.value = true
  erroDaGaveta.value = null

  try {
    estabelecimento.value = await salvarPerfil(dados, consulta())
    perfilAberto.value = false
    await depoisDoDominio('ESTABELECIMENTO')
  } catch (falha) {
    erroDaGaveta.value = erroDoPasso(falha)
  } finally {
    salvandoNoDominio.value = false
  }
}

async function salvarASemana(dias: HorarioDoDia[]) {
  salvandoNoDominio.value = true
  erroDaGaveta.value = null

  try {
    estabelecimento.value = await salvarHorarios(dias, consulta())
    horariosAbertos.value = false
    await depoisDoDominio('EXPEDIENTE')
  } catch (falha) {
    erroDaGaveta.value = erroDoPasso(falha)
  } finally {
    salvandoNoDominio.value = false
  }
}

const linhasDoPerfil = computed(() => {
  const perfil = estabelecimento.value?.perfil

  return [
    { id: 'nome', rotulo: t('onboarding.estabelecimento.nomePublico'), valor: perfil?.nomePublico },
    {
      id: 'fuso',
      rotulo: t('onboarding.estabelecimento.fuso'),
      valor: perfil?.fusoHorario ? nomeDoFuso(perfil.fusoHorario) : null,
    },
    {
      id: 'telefone',
      rotulo: t('onboarding.estabelecimento.telefone'),
      valor: perfil?.telefonePublico
        ? perfil.telefonePublico.startsWith('+')
          ? perfil.telefonePublico
          : formatPhone(perfil.telefonePublico)
        : null,
    },
  ]
})

const fuso = computed(() => estabelecimento.value?.perfil?.fusoHorario ?? null)
const hoje = computed(() => hojeNoFuso(fuso.value ?? 'America/Sao_Paulo'))
const comHorario = computed(() => temHorario(estabelecimento.value?.horarios ?? []))

/* --------------------------------------------------------------- SERVIÇOS e ESPAÇOS */

const criandoPacote = ref(false)

/**
 * O pacote é da agenda da Clínica: aparece com a área Agenda e a tela da agenda aberta para a
 * pessoa. O hotel não tem pacote (o passo aponta para a casa).
 */
const temPacote = computed(() => escolheu('AGENDA') && Boolean(destino('clinica', 'configuracao')))

async function criarOPacote() {
  criandoPacote.value = true
  erroDoDominio.value = null

  try {
    pacote.value = await criarPacoteInicial(consulta())
    /*
     * O passo fica aberto mostrando o que nasceu (e o que já existia), com "Continuar": o estado
     * relido já leva o passoAtual adiante, então o passo vai para o endereço antes de reler.
     */
    irPara(chave.value)
    await onboarding.ler()
    toast.add({ severity: 'success', summary: t('onboarding.pacote.pronto'), life: 3500 })
  } catch (falha) {
    erroDoDominio.value = falha instanceof ApiError ? falha.message : t('onboarding.erroAoSalvar')
  } finally {
    criandoPacote.value = false
  }
}

const itensDoPacote = computed(() =>
  pacote.value ? [...pacote.value.tipos, ...pacote.value.salas] : [],
)

const atalhosDoPasso = computed<Atalho[]>(() => {
  switch (chave.value) {
    case 'SERVICOS':
      return [
        ...atalho('clinica', 'configuracao', t('onboarding.atalho.agenda'), 'AGENDA'),
        ...atalho('hotel', 'casa', t('onboarding.atalho.casa'), 'HOTEL'),
      ]
    case 'ESPACOS':
      return [
        ...atalho('clinica', 'configuracao', t('onboarding.atalho.agenda'), 'AGENDA'),
        ...atalho('clinica', 'internacao', t('onboarding.atalho.internacao'), 'INTERNACAO'),
        ...atalho('hotel', 'casa', t('onboarding.atalho.casa'), 'HOTEL'),
      ]
    case 'EQUIPE':
      return [
        ...atalho('portal', '/parceiro/equipe', t('onboarding.atalho.equipe')),
        ...atalho('portal', '/parceiro/profissionais', t('onboarding.atalho.profissionais')),
      ]
    case 'FINANCEIRO':
      return atalho('financeiro', 'financeiro', t('onboarding.atalho.financeiro'))
    default:
      return []
  }
})

/* ---------------------------------------------------------------------------- REVISÃO */

async function concluir() {
  const resultado = await onboarding.concluir()

  if (resultado.ok) {
    toast.add({ severity: 'success', summary: t('onboarding.revisao.concluido'), life: 4000 })
    void router.push('/inicio')
    return
  }

  /* Faltam obrigatórios: a tela vai ao primeiro deles. */
  if (resultado.codigo === 'ONBOARDING_PASSOS_OBRIGATORIOS') irPara(resultado.faltando[0] ?? null)
}

async function reabrir() {
  const resultado = await onboarding.reabrir()

  /* Já reaberta (em outra aba): o estado relido vale, sem frase de erro. */
  if (!resultado.ok && resultado.codigo === 'ONBOARDING_NAO_CONCLUIDO') onboarding.erro.value = null
  if (resultado.ok || resultado.codigo === 'ONBOARDING_NAO_CONCLUIDO') {
    irPara(estado.value?.passoAtual ?? 'AREAS')
  }
}

/** Quando a configuração foi concluída, no fuso de quem olha (só a data). */
const concluidaEm = computed(() => {
  const quando = estado.value?.concluidoEm

  return quando ? new Date(quando).toLocaleDateString(locale.value) : null
})

/* -------------------------------------------------------------------------- o pé do passo */

type Principal = {
  rotulo: string
  icone: string
  to?: RouteLocationRaw
  aoClicar?: () => void
  carregando?: boolean
}

/** A ação principal do passo: a que resolve o passo, ou "Continuar" quando ele já está resolvido. */
const principal = computed<Principal | null>(() => {
  const atual = passo.value

  if (!atual || !estado.value) return null

  const seguinte = passoSeguinte(estado.value, atual.chave)
  const continuar: Principal | null = seguinte
    ? {
        rotulo: t('onboarding.acao.continuar'),
        icone: 'ph ph-arrow-right',
        aoClicar: () => irPara(seguinte),
      }
    : null

  /* As áreas e a revisão são do dono; para quem não é, só seguir adiante. */
  if ((atual.chave === 'AREAS' || atual.chave === 'REVISAO') && !podeGerir.value) return continuar

  if (atual.chave === 'AREAS') {
    return {
      rotulo: t(
        soComercial.value ? 'onboarding.areas.soComercial' : 'onboarding.acao.salvarEContinuar',
      ),
      icone: soComercial.value ? 'ph ph-storefront' : 'ph ph-check',
      aoClicar: () => void salvarAreas(),
      carregando: onboarding.ocupado.value === 'areas',
    }
  }

  if (atual.chave === 'REVISAO' && estado.value.concluido) {
    return {
      rotulo: t('onboarding.reabrir'),
      icone: 'ph ph-arrow-counter-clockwise',
      aoClicar: () => void reabrir(),
      carregando: onboarding.ocupado.value === 'reabrir',
    }
  }

  if (atual.chave === 'REVISAO') {
    return {
      rotulo: t('onboarding.revisao.concluir'),
      icone: 'ph ph-flag-checkered',
      aoClicar: () => void concluir(),
      carregando: onboarding.ocupado.value === 'concluir',
    }
  }

  if (resolvido.value || !atual.disponivel) return continuar

  switch (atual.chave) {
    case 'TIPO':
      return {
        rotulo: t('onboarding.tipo.escolher'),
        icone: 'ph ph-storefront',
        to: ROTA_DO_CADASTRO,
      }
    case 'ESTABELECIMENTO':
      return {
        rotulo: t('onboarding.estabelecimento.preencher'),
        icone: 'ph ph-pencil-simple',
        aoClicar: () => (perfilAberto.value = true),
      }
    case 'EXPEDIENTE':
      return {
        rotulo: t('onboarding.expediente.definir'),
        icone: 'ph ph-clock',
        aoClicar: () => (horariosAbertos.value = true),
      }
    case 'SERVICOS':
    case 'ESPACOS':
      if (temPacote.value) {
        return {
          rotulo: t('onboarding.pacote.criar'),
          icone: 'ph ph-magic-wand',
          aoClicar: () => void criarOPacote(),
          carregando: criandoPacote.value,
        }
      }
      break
    default:
      break
  }

  const primeiro = atalhosDoPasso.value[0]

  return primeiro ? { rotulo: primeiro.rotulo, icone: primeiro.icone, to: primeiro.to } : continuar
})

/** Os atalhos que sobram no corpo do passo (o primeiro já pode ser a ação principal). */
const atalhosNoCorpo = computed(() =>
  atalhosDoPasso.value.filter((item) => !principal.value?.to || item.to !== principal.value.to),
)

const podePular = computed(
  () => Boolean(passo.value?.pulavel) && passo.value?.estado === 'PENDENTE' && podeGerir.value,
)

const podeDeixarParaDepois = computed(
  () =>
    passo.value?.chave === 'FINANCEIRO' &&
    passo.value.confirmavel &&
    passo.value.estado === 'PENDENTE' &&
    podeGerir.value,
)

async function pular() {
  if (!passo.value) return

  const atual = passo.value.chave
  const resultado = await onboarding.pular(atual)

  if (resultado.ok && estado.value) irPara(passoDepoisDeSalvar(estado.value, atual))
}

async function deixarParaDepois() {
  const resultado = await onboarding.confirmar('FINANCEIRO')

  if (resultado.ok && estado.value) irPara(passoDepoisDeSalvar(estado.value, 'FINANCEIRO'))
}

const anterior = computed(() =>
  estado.value && chave.value ? passoAnterior(estado.value, chave.value) : null,
)

/* ------------------------------------------------------------------------- textos */

const resumo = computed(() =>
  progresso.value
    ? t('onboarding.resumo', { feitos: progresso.value.feitos, total: progresso.value.total })
    : '',
)

function estadoDoPasso(item: PassoDoOnboarding) {
  if (item.estado === 'FEITO') return t('onboarding.estado.FEITO')
  if (item.estado === 'PULADO') return t('onboarding.estado.PULADO')
  if (!item.disponivel) return t('onboarding.estado.indisponivel')
  if (item.obrigatorio) return t('onboarding.estado.obrigatorio')

  return ''
}

const faltando = computed(() =>
  (estado.value?.faltando ?? []).map((item) => t(`onboarding.passo.${item}.titulo`)).join(', '),
)
</script>

<template>
  <UiPagina
    :titulo="t('onboarding.titulo')"
    :resumo="resumo"
    icone="ph ph-list-checks"
    :carregando="!estado && !onboarding.falhouAoLer.value"
    :erro="onboarding.falhouAoLer.value ? t('onboarding.erroAoLer') : ''"
    :vazio="Boolean(estado && !estado.passos.length)"
    :vazio-titulo="t('onboarding.semPassos.titulo')"
    :vazio-descricao="t('onboarding.semPassos.descricao')"
    vazio-icone="ph ph-list-checks"
    :sem-acesso-de-parceiro="store.semAcessoParceiro"
    sem-abas
    @tentar-de-novo="carregar"
  >
    <template #acoes>
      <Button
        v-if="!estado?.concluido"
        :as="RouterLink"
        to="/inicio"
        severity="secondary"
        outlined
        icon="ph ph-clock-countdown"
        :label="t('onboarding.fazerDepois')"
      />
    </template>

    <div v-if="estado && passo" class="assistente">
      <!-- Os passos, com o estado de cada um; o aberto em destaque. -->
      <nav class="ui-folha ui-cartao assistente__passos" :aria-label="t('onboarding.passos')">
        <ol class="onb-trilha">
          <li v-for="(item, indice) in estado.passos" :key="item.chave">
            <RouterLink
              :to="{ query: { ...route.query, passo: item.chave } }"
              replace
              class="onb-trilha__item"
              :class="{
                'onb-trilha__item--aberto': item.chave === passo.chave,
                'onb-trilha__item--feito': item.estado === 'FEITO',
                'onb-trilha__item--pulado': item.estado === 'PULADO',
              }"
              :aria-current="item.chave === passo.chave ? 'step' : undefined"
            >
              <span class="onb-trilha__marco" aria-hidden="true">
                <i v-if="item.estado === 'FEITO'" class="ph ph-check" />
                <i v-else-if="item.estado === 'PULADO'" class="ph ph-arrow-bend-down-right" />
                <span v-else class="ui-num">{{ indice + 1 }}</span>
              </span>
              <span class="onb-trilha__texto">
                <strong>{{ t(`onboarding.passo.${item.chave}.titulo`) }}</strong>
                <small v-if="estadoDoPasso(item)">{{ estadoDoPasso(item) }}</small>
              </span>
            </RouterLink>
          </li>
        </ol>
      </nav>

      <!-- O passo aberto: uma caixa, uma coisa a fazer. -->
      <section class="ui-folha ui-cartao assistente__passo" aria-labelledby="onb-passo-titulo">
        <header class="ui-cartao__cabeca">
          <span
            class="ui-ladrilho"
            :class="{ 'ui-ladrilho--ok': passo.estado === 'FEITO' }"
            aria-hidden="true"
          >
            <i :class="passo.estado === 'FEITO' ? 'ph ph-check' : ICONE_DO_PASSO[passo.chave]" />
          </span>
          <span class="ui-cartao__titulos">
            <small class="onb-passo__numero">
              {{ t('onboarding.passoDeTotal', { n: numero, total: estado.passos.length }) }}
            </small>
            <h2 id="onb-passo-titulo" class="ui-cartao__titulo">
              {{ t(`onboarding.passo.${passo.chave}.titulo`) }}
            </h2>
            <p class="ui-cartao__descricao">{{ t(`onboarding.passo.${passo.chave}.descricao`) }}</p>
          </span>
        </header>

        <div class="ui-cartao__corpo onb-corpo">
          <div v-if="onboarding.erro.value || erroDoDominio" class="onb-erro" role="alert">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ onboarding.erro.value ?? erroDoDominio }}</span>
            <!-- A área recusada por falta de módulo: o caminho de comoResolver. -->
            <Button
              v-if="semModulo?.comoResolver === 'CATEGORIA'"
              class="onb-erro__caminho"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-storefront"
              :label="t('onboarding.areas.caminho.CATEGORIA')"
              @click="irPara('TIPO')"
            />
            <Button
              v-else-if="semModulo?.comoResolver === 'SUPORTE'"
              as="a"
              class="onb-erro__caminho"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-whatsapp-logo"
              :href="SUPPORT_CONTACTS.whatsappHref"
              target="_blank"
              rel="noopener"
              :label="t('onboarding.areas.caminho.SUPORTE')"
            />
          </div>

          <p v-if="!passo.disponivel && passo.motivoIndisponivel" class="onb-aviso">
            <i class="ph ph-lock-simple" aria-hidden="true" />
            {{ t(`onboarding.indisponivel.${passo.motivoIndisponivel}`) }}
          </p>

          <!-- TIPO -->
          <template v-if="passo.chave === 'TIPO'">
            <div v-if="cadastro?.categorias.length" class="onb-tipo">
              <span class="onb-rotulo">{{ t('onboarding.tipo.cadastradoComo') }}</span>
              <ul class="onb-selos">
                <li
                  v-for="categoria in cadastro.categorias"
                  :key="categoria"
                  class="ui-selo ui-selo--lugar"
                >
                  {{ t(`parceiroCadastro.categorias.${categoria}`) }}
                </li>
              </ul>
            </div>
            <p v-else-if="cadastro" class="onb-texto">{{ t('onboarding.tipo.semTipo') }}</p>
            <div v-if="resolvido" class="onb-atalhos">
              <Button
                :as="RouterLink"
                :to="ROTA_DO_CADASTRO"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-plus"
                :label="t('onboarding.tipo.acrescentar')"
              />
            </div>
          </template>

          <!-- ÁREAS -->
          <PassoDasAreas
            v-else-if="passo.chave === 'AREAS'"
            v-model="areas"
            :opcoes="estado.opcoesDeArea"
            :somente-leitura="!podeGerir"
            @ir-ao-tipo="irPara('TIPO')"
          />

          <!-- ESTABELECIMENTO -->
          <template v-else-if="passo.chave === 'ESTABELECIMENTO'">
            <dl class="onb-dados">
              <div v-for="linha in linhasDoPerfil" :key="linha.id" class="onb-dados__linha">
                <dt>{{ linha.rotulo }}</dt>
                <dd :class="{ 'onb-dados__vazio': !linha.valor }">
                  {{ linha.valor || t('onboarding.estabelecimento.semValor') }}
                </dd>
              </div>
            </dl>
            <div v-if="resolvido" class="onb-atalhos">
              <Button
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-pencil-simple"
                :label="t('onboarding.editar')"
                @click="perfilAberto = true"
              />
            </div>
          </template>

          <!-- EXPEDIENTE -->
          <template v-else-if="passo.chave === 'EXPEDIENTE'">
            <EstabelecimentoSemana
              v-if="comHorario"
              :horarios="estabelecimento?.horarios ?? []"
              :hoje="hoje"
            />
            <p v-else class="onb-texto">{{ t('onboarding.expediente.semHorario') }}</p>
            <div v-if="resolvido" class="onb-atalhos">
              <Button
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-pencil-simple"
                :label="t('onboarding.editar')"
                @click="horariosAbertos = true"
              />
            </div>
          </template>

          <!-- SERVIÇOS e ESPAÇOS -->
          <template v-else-if="passo.chave === 'SERVICOS' || passo.chave === 'ESPACOS'">
            <div v-if="temPacote" class="onb-pacote">
              <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
                <i class="ph ph-magic-wand" />
              </span>
              <span class="onb-pacote__texto">
                <strong>{{ t('onboarding.pacote.titulo') }}</strong>
                <small>{{ t('onboarding.pacote.descricao') }}</small>
              </span>
              <Button
                v-if="resolvido && !itensDoPacote.length"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-magic-wand"
                :label="t('onboarding.pacote.criar')"
                :loading="criandoPacote"
                @click="criarOPacote"
              />
            </div>
            <ul v-if="itensDoPacote.length" class="onb-pacote__itens">
              <li v-for="item in itensDoPacote" :key="item.chave">
                <span>{{ item.nome }}</span>
                <span
                  class="ui-selo"
                  :class="item.situacao === 'CRIADO' ? 'ui-selo--ok' : 'ui-selo--contorno'"
                >
                  {{ t(`onboarding.pacote.${item.situacao}`) }}
                </span>
              </li>
            </ul>
          </template>

          <!-- EQUIPE e FINANCEIRO: o texto do passo e os atalhos abaixo. -->

          <!-- REVISÃO -->
          <template v-else-if="passo.chave === 'REVISAO'">
            <ul class="onb-revisao">
              <li
                v-for="item in estado.passos.filter((p) => p.chave !== 'REVISAO')"
                :key="item.chave"
              >
                <i :class="ICONE_DO_PASSO[item.chave]" aria-hidden="true" />
                <span>{{ t(`onboarding.passo.${item.chave}.titulo`) }}</span>
                <span
                  class="ui-selo"
                  :class="{
                    'ui-selo--ok': item.estado === 'FEITO',
                    'ui-selo--contorno': item.estado === 'PULADO',
                    'ui-selo--atencao': item.estado === 'PENDENTE' && item.obrigatorio,
                  }"
                >
                  {{
                    item.estado === 'PENDENTE'
                      ? t('onboarding.estado.PENDENTE')
                      : t(`onboarding.estado.${item.estado}`)
                  }}
                </span>
              </li>
            </ul>
            <p v-if="estado.concluido" class="onb-aviso">
              <i class="ph ph-check-circle" aria-hidden="true" />
              {{
                concluidaEm
                  ? t('onboarding.revisao.concluidaEm', { data: concluidaEm })
                  : t('onboarding.revisao.concluida')
              }}
            </p>
            <p v-else-if="faltando" class="onb-aviso">
              <i class="ph ph-info" aria-hidden="true" />
              {{ t('onboarding.revisao.faltando', { passos: faltando }) }}
            </p>
          </template>

          <div v-if="atalhosNoCorpo.length" class="onb-atalhos">
            <Button
              v-for="item in atalhosNoCorpo"
              :key="item.id"
              :as="RouterLink"
              :to="item.to"
              size="small"
              severity="secondary"
              outlined
              :icon="item.icone"
              :label="item.rotulo"
            />
          </div>
        </div>

        <footer class="ui-cartao__pe onb-pe">
          <Button
            v-if="anterior"
            severity="secondary"
            text
            icon="ph ph-arrow-left"
            :label="t('onboarding.acao.voltar')"
            @click="irPara(anterior)"
          />
          <span class="onb-pe__fim">
            <Button
              v-if="podePular"
              severity="secondary"
              outlined
              icon="ph ph-arrow-bend-down-right"
              :label="t('onboarding.acao.pular')"
              :loading="onboarding.ocupado.value === `pular:${passo.chave}`"
              @click="pular"
            />
            <Button
              v-if="podeDeixarParaDepois"
              severity="secondary"
              outlined
              icon="ph ph-clock-countdown"
              :label="t('onboarding.financeiro.depois')"
              :loading="onboarding.ocupado.value === 'confirmar:FINANCEIRO'"
              @click="deixarParaDepois"
            />
            <template v-if="principal">
              <Button
                v-if="principal.to"
                :as="RouterLink"
                :to="principal.to"
                :icon="principal.icone"
                :label="principal.rotulo"
              />
              <Button
                v-else
                :icon="principal.icone"
                icon-pos="right"
                :label="principal.rotulo"
                :loading="principal.carregando"
                @click="principal.aoClicar?.()"
              />
            </template>
          </span>
        </footer>
      </section>
    </div>

    <template #sempre>
      <EstabelecimentoPerfilGaveta
        v-model:visible="perfilAberto"
        parte="perfil"
        :perfil="perfilDaGaveta"
        :nome-sugerido="estado?.prefill.estabelecimento?.nomePublico ?? store.parceiroNome"
        :salvando="salvandoNoDominio"
        :erro="erroDaGaveta"
        @salvar="salvarOPerfil"
      />
      <EstabelecimentoHorariosGaveta
        v-model:visible="horariosAbertos"
        :horarios="estabelecimento?.horarios ?? []"
        :fuso="fuso"
        :salvando="salvandoNoDominio"
        :erro="erroDaGaveta"
        @salvar="salvarASemana"
      />
    </template>
  </UiPagina>
</template>

<style scoped>
/* Os passos numa coluna estreita; o passo aberto com o resto da largura. */
.assistente {
  display: grid;
  align-items: start;
  gap: 20px;
  grid-template-columns: minmax(15rem, 18rem) minmax(0, 1fr);
}

.assistente__passos {
  position: sticky;
  top: 16px;
  padding: 10px;
}

.onb-trilha {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.onb-trilha__item {
  display: grid;
  min-height: 48px;
  align-items: center;
  gap: 12px;
  padding: 6px 10px;
  border-radius: 12px;
  color: var(--tinta);
  grid-template-columns: 30px minmax(0, 1fr);
  text-decoration: none;
  transition: background-color 150ms ease-out;
}

.onb-trilha__item:hover {
  background: var(--superficie-2);
}

.onb-trilha__item:focus-visible {
  outline: 2px solid var(--musgo);
  outline-offset: -2px;
}

.onb-trilha__item--aberto,
.onb-trilha__item--aberto:hover {
  background: color-mix(in oklab, var(--salvia) 28%, var(--superficie));
}

.onb-trilha__marco {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  border: 1.5px solid var(--linha-media, var(--linha-suave));
  border-radius: 999px;
  color: var(--tinta-2);
  font-size: 13px;
  font-weight: 650;
}

.onb-trilha__item--aberto .onb-trilha__marco {
  border-color: var(--musgo);
  color: var(--tinta);
}

.onb-trilha__item--feito .onb-trilha__marco {
  border-color: transparent;
  background: var(--ok-fundo);
  color: var(--ok-tinta);
  font-size: 16px;
}

.onb-trilha__item--pulado .onb-trilha__marco {
  border-style: dashed;
  color: var(--tinta-3);
  font-size: 15px;
}

.onb-trilha__texto {
  display: grid;
  min-width: 0;
  gap: 1px;
}

/* O nome do passo quebra em duas linhas em vez de cortar: "Dados do estabelecimento" inteiro. */
.onb-trilha__texto strong {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.3;
  overflow-wrap: break-word;
}

.onb-trilha__texto small {
  color: var(--tinta-3);
  font-size: 12px;
}

.onb-passo__numero {
  color: var(--tinta-3);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.onb-corpo {
  display: grid;
  gap: 18px;
}

.onb-erro {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 13.5px;
  line-height: 1.5;
}

/* A frase ocupa a linha; o caminho (área sem módulo) vai ao lado, ou embaixo no estreito. */
.onb-erro > span {
  flex: 1 1 16rem;
  min-width: 0;
}

.onb-erro__caminho {
  flex: none;
}

.onb-erro > i {
  margin-top: 2px;
  color: var(--risco-tinta);
  font-size: 16px;
}

.onb-aviso,
.onb-texto {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 14px;
}

.onb-aviso i {
  color: var(--tinta-3);
  font-size: 17px;
}

.onb-rotulo {
  color: var(--tinta-3);
  font-size: 12.5px;
  font-weight: 600;
}

.onb-tipo {
  display: grid;
  gap: 8px;
}

.onb-selos {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.onb-atalhos {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

/* O perfil em linhas de dado, sem caixa por linha. */
.onb-dados {
  display: grid;
  margin: 0;
}

.onb-dados__linha {
  display: grid;
  gap: 16px;
  padding: 10px 0;
  border-bottom: 1px solid var(--linha-suave);
  grid-template-columns: minmax(8rem, 12rem) minmax(0, 1fr);
}

.onb-dados__linha:last-child {
  border-bottom: 0;
}

.onb-dados dt {
  color: var(--tinta-3);
  font-size: 13px;
}

.onb-dados dd {
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.onb-dados dd.onb-dados__vazio {
  color: var(--tinta-3);
  font-weight: 400;
}

.onb-pacote {
  display: grid;
  align-items: center;
  gap: 12px;
  grid-template-columns: auto minmax(0, 1fr) auto;
}

.onb-pacote__texto {
  display: grid;
  gap: 2px;
}

.onb-pacote__texto strong {
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 650;
}

.onb-pacote__texto small {
  color: var(--tinta-3);
  font-size: 13px;
}

.onb-pacote__itens,
.onb-revisao {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.onb-pacote__itens li,
.onb-revisao li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 0;
  border-bottom: 1px solid var(--linha-suave);
  color: var(--tinta);
  font-size: 14px;
}

.onb-pacote__itens li:last-child,
.onb-revisao li:last-child {
  border-bottom: 0;
}

.onb-pacote__itens li > span:first-child,
.onb-revisao li > span:first-of-type {
  flex: 1;
}

.onb-revisao i {
  color: var(--tinta-3);
  font-size: 17px;
}

.onb-pe {
  justify-content: space-between;
}

.onb-pe__fim {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-inline-start: auto;
}

/* Tablet: os passos sobem para uma faixa acima do passo aberto. */
@media (max-width: 1100px) {
  .assistente {
    grid-template-columns: minmax(0, 1fr);
  }

  .assistente__passos {
    position: static;
  }

  /* Compacta: o marco já diz feito ou pulado, e o passo aberto diz o resto. */
  .onb-trilha {
    grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
  }

  .onb-trilha__item {
    min-height: 40px;
    padding: 4px 8px;
  }

  .onb-trilha__texto small {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .onb-trilha__item {
    transition: none;
  }
}
</style>
