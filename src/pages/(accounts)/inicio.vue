<script setup lang="ts">
/**
 * Início — a primeira tela de quem entra no portal: a empresa inteira, de uma vez.
 *
 * Uma empresa parceira pode ter a Clínica, o Hotel e o Portal de indicações. Cada espaço tem o
 * próprio Hoje; o Início responde à pergunta de antes deles: **como está tudo agora, e por onde eu
 * começo?**
 *
 * ## A forma (redesenho total, 19/10/2026)
 *
 * 1. **A saudação e uma frase de estado.** "Boa tarde, Carla" e, embaixo, a data e o que pede
 *    atenção em todos os espaços — "2 assuntos urgentes pedem sua atenção hoje: 1 na Clínica e 1
 *    no Hotel." Embaixo dela, numa fileira, os números de cada espaço (`useAberturaDoInicio`).
 * 2. **Ações rápidas** (16/11/2026): novo paciente, marcar consulta, atender agora, aplicar vacina,
 *    lista de espera e vincular código — o que a pessoa pode fazer, cada uma abrindo o formulário
 *    que já existe na tela dona dele (`HomeAcoesRapidas`).
 * 3. **Um bloco por espaço de trabalho que a empresa tem**, na cor dele (Clínica maré, Hotel
 *    lavanda), com os números do agora — cada um leva à tela onde se resolve — e o próximo passo.
 *    Quem não tem o Hotel não vê bloco de Hotel: os blocos são os espaços da barra (`useEspacos`).
 * 4. **O que pede ação**, a lista do sistema (`UiPauta`), agrupada por espaço.
 * 5. **O resto, calmo, embaixo**: a agenda da semana, o Portal numa linha e a marca.
 *
 * ## O Portal fica no pé (03/11/2026)
 *
 * O código de indicação com o QR na faixa do alto e o bloco do Portal (saldo, leituras do QR,
 * "Compartilhar código") ao lado da Clínica e do Hotel davam à indicação o mesmo peso do trabalho
 * do dia, e o Início lia como programa de recrutamento. Com a Clínica ou o Hotel na empresa, o
 * Portal é uma linha no pé (`HomeEspacoPortal`): o saldo e, só quando há o que
 * resolver, um botão. Código, QR e divulgação moram no próprio Portal, pela barra.
 *
 * ## Só o Portal (03/11/2026)
 *
 * Sem a Clínica e o Hotel, o Portal é a empresa inteira, e um bloco só deixava a tela vazia. No
 * lugar dos blocos entram as áreas do Portal (`HomePortalAreas`): Acessos, Carteira, Indicados,
 * Divulgação, Equipe e Programas, cada uma com o seu número. A que depende de um programa ainda
 * não ativo fica turva, com o aviso e o botão que leva aos Programas.
 *
 * A grade de módulos que existia saiu: a barra lateral já é o mapa. As ações rápidas do alto
 * ("Agenda de hoje", "Mapa de vagas", "Compartilhar código") foram para o título de cada bloco,
 * no espaço a que pertencem.
 *
 * ## O dia
 *
 * Os blocos da Clínica e do Hotel e a agenda da semana leem o mesmo dia da casa — a agenda da
 * clínica e o hotel de hoje. Ele é carregado uma vez aqui e entregue por `provide`, para que três
 * partes não peçam três vezes a mesma coisa nem mostrem números de momentos diferentes.
 */
import { computed, defineAsyncComponent, onMounted, onUnmounted, provide, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import HomeAcoesRapidas from '@/components/home/HomeAcoesRapidas.vue'
import HomeAgenda from '@/components/home/HomeAgenda.vue'
import HomeEspacoClinica from '@/components/home/HomeEspacoClinica.vue'
import HomeEspacoPortal from '@/components/home/HomeEspacoPortal.vue'
import HomeModulos from '@/components/home/HomeModulos.vue'
import HomeMarca from '@/components/home/HomeMarca.vue'
import HomePauta from '@/components/home/HomePauta.vue'
import HomePortalAreas from '@/components/home/HomePortalAreas.vue'
import { useAberturaDoInicio } from '@/components/home/useAberturaDoInicio'
import { CHAVE_DO_DIA, useLinhaDoDia } from '@/components/home/useLinhaDoDia'
import { usePautaDaHome } from '@/components/home/usePautaDaHome'
import PartnerOperabilityBanner from '@/components/parceiro/PartnerOperabilityBanner.vue'
import UiAbertura from '@/components/ui/UiAbertura.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { INTL_LOCALE, type Locale } from '@/i18n/locales'
import { useEspacos } from '@/navegacao/espacos'
import { getAuthUser } from '@/service/auth/auth-session'
import { useUsuarioPerfilStore } from '@/stores/usuario-perfil'

const { t, locale } = useI18n()
const { store, ensureContext } = useParceiroPortal()

/*
 * "Preparar o hotel": a caixa que leva ao guia, enquanto a casa não tem acomodação. Carregada à
 * parte e só com o Hotel no plano: quem não tem o módulo não baixa o guia.
 */
const GuiaDoHotel = defineAsyncComponent(
  () => import('@/components/hotel/configurar/GuiaDoHotel.vue'),
)
const comHotel = computed(() => Boolean(store.modulo('HOTEL')?.podeLer))
const { espacos, clinicaNoInicio, clinicaPelaApi } = useEspacos()
const perfil = useUsuarioPerfilStore()
const { resumo, modulos } = usePautaDaHome()

/* O Hotel ainda não tem a rota do dia na API: fica fora do Início até ela chegar. */
const dia = useLinhaDoDia({
  clinica: () => clinicaNoInicio.value,
  clinicaPelaApi: () => clinicaPelaApi.value,
  hotel: () => false,
})

provide(CHAVE_DO_DIA, dia)

/** Os números à direita da abertura, como no Hoje de cada espaço. */
const indicadores = useAberturaDoInicio(dia)

const now = ref(new Date())
let clockId: ReturnType<typeof setInterval> | undefined

const intl = computed(() => INTL_LOCALE[locale.value as Locale])

/** Com clínica ou hotel ligados, a página ganha a pauta e a agenda da semana. */
const temModulos = computed(() => clinicaNoInicio.value)

const portal = computed(() => espacos.value.find((espaco) => espaco.id === 'portal') ?? null)

/**
 * Os blocos são os espaços de trabalho da barra, na mesma ordem: Clínica e Hotel. O Portal desce
 * para uma linha no pé, ou, sozinho, abre as áreas dele no lugar dos blocos.
 */
const blocos = computed(() =>
  espacos.value.filter(
    (espaco) =>
      /* A Clínica pela API (meu-dia); o Hotel entra quando a rota do dia dele chegar. */
      espaco.id === 'clinica' && clinicaNoInicio.value,
  ),
)

/*
 * Com a Clínica como único espaço, a abertura já mostra os quatro números dela e as Ações rápidas
 * têm o "Marcar consulta": o bloco repetiria o que está logo acima (17/11/2026, os zeros duas vezes;
 * as áreas no lugar deles só repetiam o menu, "ficou bem esquisito"). Ele aparece ao lado de outro
 * espaço, quando a abertura mostra só dois números de cada.
 */
const blocosNaTela = computed(() =>
  blocos.value.length === 1 && blocos.value[0]?.id === 'clinica' ? [] : blocos.value,
)

// ------------------------------------------------------------------------------ a saudação

/**
 * A pessoa, pelo primeiro nome: a empresa já está no alto da barra. O nome vem do perfil (ou do
 * token, antes de o perfil carregar) — nunca do "Parceiro" provisório da store, que trocava diante
 * de quem olhava.
 */
const primeiroNome = computed(() => {
  const nome = (perfil.nome || getAuthUser()?.nome || '').trim()

  return nome.split(/\s+/)[0] ?? ''
})

const periodo = computed(() => {
  const hora = now.value.getHours()

  if (hora >= 5 && hora < 12) return 'manha'
  if (hora >= 12 && hora < 18) return 'tarde'

  return 'noite'
})

const saudacao = computed(() =>
  primeiroNome.value
    ? t(`inicio.saudacao.${periodo.value}Com`, { nome: primeiroNome.value })
    : t(`inicio.saudacao.${periodo.value}`),
)

const dataDeHoje = computed(() => {
  const rotulo = now.value.toLocaleDateString(intl.value, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

  return rotulo.charAt(0).toLocaleUpperCase(intl.value) + rotulo.slice(1)
})

/**
 * Só com o Portal: "acompanhe seus ganhos e compartilhe seu código" prometia o que a empresa em
 * análise ainda não tem. A frase diz em que pé está até o programa de Afiliados ficar ativo.
 */
const fraseDoPortal = computed(() => {
  /* Sem frase até saber o estado: a provisória trocava diante de quem olhava. */
  if (store.loadState === 'idle' || store.loadState === 'loading' || store.semAcessoParceiro) {
    return ''
  }

  if (store.loadState !== 'ready' || store.statusAfiliadoAtivo) {
    return t('inicio.resumo.portal')
  }

  return store.statusAuditoria === 'PENDENTE'
    ? t('inicio.resumo.portalEmAnalise')
    : t('inicio.resumo.portalSemPrograma')
})

/**
 * A frase de estado: o que a pauta diz, em uma frase, e — com Clínica e Hotel ligados — em qual
 * espaço está. "2 assuntos urgentes pedem sua atenção hoje: 1 na Clínica e 1 no Hotel."
 */
const fraseDoResumo = computed(() => {
  const atual = resumo.value

  switch (atual.estado) {
    case 'semModulos':
      return fraseDoPortal.value
    case 'conferindo':
      return t('inicio.resumo.conferindo')
    case 'falhou':
      return t('inicio.resumo.falhou')
    case 'emDia':
      return t('inicio.resumo.emDia')
    default:
      break
  }

  const frase = t(`inicio.resumo.${atual.estado}`, { total: atual.total }, atual.total)

  if (modulos.value.length < 2) {
    return frase
  }

  const partes = modulos.value.flatMap((modulo) => {
    const total = modulo.linhas.filter(
      (linha) => atual.estado === 'esperando' || linha.tom === 'risco',
    ).length

    return total > 0 ? [t(`inicio.resumo.em.${modulo.id}`, { total }, total)] : []
  })

  const onde = new Intl.ListFormat(intl.value, { type: 'conjunction' }).format(partes)

  return t('inicio.resumo.comOnde', { frase, onde })
})

const loadError = computed(() =>
  store.loadState === 'error' && !store.semAcessoParceiro ? store.errorMessage : '',
)

onMounted(() => {
  void ensureContext()
  clockId = setInterval(() => {
    now.value = new Date()
  }, 60_000)
})

onUnmounted(() => {
  if (clockId) {
    clearInterval(clockId)
  }
})
</script>

<template>
  <UiPagina
    :titulo="saudacao"
    :erro="loadError"
    :sem-acesso-de-parceiro="store.semAcessoParceiro"
    bloquear-se-suspenso
    @tentar-de-novo="ensureContext(true)"
  >
    <template #cabecalho>
      <UiAbertura
        class="inicio__abertura pj-lugar--inicio"
        :sobre="dataDeHoje"
        :titulo="saudacao"
        :indicadores="indicadores"
        :rotulo-dos-indicadores="t('clinico.meuDia.abertura.indicadores')"
        em-linha
      >
        <template #resumo>
          <span aria-live="polite">{{ fraseDoResumo }}</span>
        </template>
      </UiAbertura>
    </template>

    <div class="inicio">
      <PartnerOperabilityBanner />

      <!-- Hotel recebido e ainda sem acomodação: o caminho para o guia "Preparar o hotel". -->
      <GuiaDoHotel v-if="comHotel" variante="inicio" />

      <HomeAcoesRapidas />

      <section v-if="blocosNaTela.length" class="espacos" :aria-label="t('inicio.espacos.rotulo')">
        <div class="espacos__grade" :class="`espacos__grade--${blocosNaTela.length}`">
          <HomeEspacoClinica v-for="espaco in blocosNaTela" :key="espaco.id" :espaco="espaco" />
        </div>
      </section>
      <HomePortalAreas v-else-if="portal && !blocos.length" />

      <HomeModulos />

      <!-- A pauta decide sozinha se aparece: na demonstração, com Clínica ou Hotel; fora, com o
           que o servidor devolver de pendência. -->
      <HomePauta />

      <div class="calma">
        <HomeAgenda
          v-if="temModulos"
          class="calma__agenda"
          :clinica="clinicaNoInicio"
          :clinica-pela-api="clinicaPelaApi"
          :hotel="false"
        />
        <HomeEspacoPortal v-if="temModulos && portal" :espaco="portal" />
        <!-- A ação do cartão da marca ainda não foi decidida: sem ouvinte, ele é uma figura. -->
        <HomeMarca class="calma__marca" />
      </div>
    </div>
  </UiPagina>
</template>

<style scoped>
.inicio {
  display: grid;
  gap: 40px;
  grid-template-columns: minmax(0, 1fr);
}

.inicio__abertura {
  flex: 1;
  min-width: 0;
}

/* ------------------------------------------------------------------ os espaços */

.espacos {
  display: grid;
  gap: 14px;
  container-type: inline-size;
  container-name: espacos;
}

/*
 * Um bloco por espaço, lado a lado enquanto cabem (cada um com pelo menos 320 px). Um espaço só
 * ocupa a linha inteira, e o bloco se arruma em fileira por dentro.
 */
.espacos__grade {
  display: grid;
  align-items: stretch;
  gap: 20px;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
}

/*
 * Três espaços onde só cabem dois lado a lado (o tablet): o terceiro não fica sozinho em meia
 * linha — ocupa a linha inteira e se arruma em fileira por dentro.
 */
@container espacos (min-width: 660px) and (max-width: 999px) {
  .espacos__grade--3 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .espacos__grade--3 > :last-child {
    grid-column: 1 / -1;
  }
}

/* ------------------------------------------------------------------ o resto, calmo */

/*
 * A agenda na largura toda, como a pauta acima dela; o Portal numa linha e a marca fecha a página
 * numa faixa baixa. A marca sozinha numa coluna ao lado da agenda deixava um vão alto embaixo dela.
 */
.calma {
  display: grid;
  gap: 28px;
  grid-template-columns: minmax(0, 1fr);
}

.calma__marca {
  min-height: 112px;
  padding-block: 20px;
}

@media (max-width: 900px) {
  .inicio {
    gap: 28px;
  }

  .espacos__grade {
    gap: 14px;
  }
}
</style>
