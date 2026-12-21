<script setup lang="ts">
/**
 * A folha de uma tela: título, uma frase de estado, as ações e, quando o destino tem mais de uma
 * tela, as abas. Embaixo, o conteúdo — ou o estado que toma o lugar dele (carregando, erro, vazio,
 * cadastro suspenso, sem acesso).
 *
 * O título é o nome do **destino** (Agenda, Pendências…) e a aba diz qual tela dele está aberta:
 * o mesmo nome que está aceso na barra, então quem olha para a esquerda e para cima lê a mesma
 * coisa. Tela de detalhe (ficha, prontuário, leito) troca o bloco do título pelo dela, no slot
 * `cabecalho`, e volta pelo slot `voltar` — ou, sem ele, pelo voltar que a folha põe sozinha.
 *
 * O slot `sempre` é montado em qualquer estado. Diálogos moram nele: com a lista vazia, o botão
 * "Adicionar" ainda precisa abrir o formulário que vai deixar de deixá-la vazia.
 *
 * Na moldura do app (o portal inteiro desde 26/10/2026) o cabeçalho é o do Hoje da Clínica: a faixa
 * sálvia de ponta a ponta, colada no topo, com os desenhos de traço, e o título num cartão branco
 * por cima dela. Quem desenha a própria faixa (o Hoje, com dois cartões) usa o slot `destaque`.
 */
import Button from 'primevue/button'
import { computed, defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { molduraPedida } from '@/components/layout/moldura'
import UiAbas from '@/components/ui/UiAbas.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiRabiscos from '@/components/ui/UiRabiscos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { isGuidanceVisible, toggleGuidance } from '@/composables/useLayoutPreferences'
import { useLogout } from '@/composables/useLogout'
import { type Aba, nomeDoLugar, telaMaeDe, useEspacos } from '@/navegacao/espacos'
import { rotaDoModulo } from '@/navegacao/rotas-dos-modulos'
import type { NomeDoModulo } from '@/service/parceiro/acesso-service'
import { useParceiroStore } from '@/stores/parceiro'
import { SUPPORT_CONTACTS } from '@/utils/parceiro/support-contacts'

const props = withDefaults(
  defineProps<{
    titulo?: string
    resumo?: string
    carregando?: boolean
    erro?: string
    vazio?: boolean
    vazioTitulo?: string
    vazioDescricao?: string
    vazioAcao?: string
    vazioAcaoIcone?: string
    vazioIcone?: string
    /**
     * O vazio que ensina (o de Acessos, 17/11/2026): "como funciona" em etapas, entre o recado e a
     * ação. Sem etapas, o vazio fica só com o ícone, o título, a frase e a ação.
     */
    vazioGuiaTitulo?: string
    vazioPassos?: PassoDoGuia[]
    bloquearSeSuspenso?: boolean
    semAcessoDeParceiro?: boolean
    /** Botão de explicações (modo guiado) das telas do portal. */
    guia?: boolean
    /** Botão de tour das telas do portal. */
    tour?: boolean
    semAbas?: boolean
    /**
     * Abas da própria tela, para quem não mora num destino da barra (as Configurações): ganham as
     * mesmas orelhas de pasta da faixa que as abas de destino.
     */
    abasDaTela?: Aba[]
    abaAtual?: string | null
    /** `leitura` limita a largura para texto corrido e formulários, numa coluna centralizada. */
    largura?: 'cheia' | 'leitura'
    /** Ícone do ladrilho ao lado do título; por padrão, o do destino aberto. */
    icone?: string
  }>(),
  {
    titulo: '',
    resumo: '',
    carregando: false,
    erro: '',
    vazio: false,
    vazioTitulo: '',
    vazioDescricao: '',
    vazioAcao: '',
    vazioAcaoIcone: 'ph ph-plus',
    vazioIcone: 'ph ph-tray',
    vazioGuiaTitulo: '',
    vazioPassos: () => [],
    bloquearSeSuspenso: false,
    semAcessoDeParceiro: false,
    guia: false,
    tour: false,
    semAbas: false,
    abasDaTela: () => [],
    abaAtual: null,
    largura: 'cheia',
    icone: '',
  },
)

const emit = defineEmits<{ tentarDeNovo: []; acaoDoVazio: []; tour: [] }>()

const { t, te } = useI18n()
const { aqui, espacos } = useEspacos()
const parceiroStore = useParceiroStore()
const { logout } = useLogout()

/**
 * Numa aba de um destino com várias telas, o título é sempre o do destino: o mesmo nome aceso na
 * barra, com a aba dizendo qual tela dele está aberta. Antes cada tela decidia (Agenda › Pedidos
 * virava "Pedidos de horário", Pacientes › Correções continuava "Pacientes"), e quem trocava de aba
 * via o título mudar de regra (análise de usabilidade de 16/11/2026).
 */
const emAbaDeDestino = computed(
  () =>
    !props.semAbas &&
    props.abasDaTela.length <= 1 &&
    Boolean(aqui.value.aba) &&
    (aqui.value.destino?.abas.length ?? 0) > 1,
)

const tituloDaTela = computed(() =>
  emAbaDeDestino.value
    ? (aqui.value.destino?.rotulo ?? '')
    : props.titulo || aqui.value.destino?.rotulo || '',
)

/** O ladrilho do título, na cor do espaço: o mesmo ícone do destino aceso na barra. */
const iconeDaTela = computed(() => props.icone || aqui.value.destino?.icone || '')

/*
 * As abas aparecem quando se está numa delas. Tela de detalhe (a ficha, o prontuário, o leito)
 * mora no destino mas não é aba: ela tem a navegação dela, e uma fileira de abas sem nenhuma
 * acesa só confundiria.
 */
const abas = computed(() => {
  if (props.abasDaTela.length > 1) {
    return props.abasDaTela
  }

  return !props.semAbas &&
    aqui.value.aba &&
    aqui.value.destino &&
    aqui.value.destino.abas.length > 1
    ? aqui.value.destino.abas
    : []
})

const abaAtual = computed(() =>
  props.abasDaTela.length > 1 ? props.abaAtual : (aqui.value.aba?.to ?? null),
)

const acessoEncerrado = computed(() => props.semAcessoDeParceiro && parceiroStore.acessoEncerrado)

const suspenso = computed(
  () =>
    props.bloquearSeSuspenso &&
    !props.semAcessoDeParceiro &&
    !props.carregando &&
    !props.erro &&
    parceiroStore.loadState === 'ready' &&
    parceiroStore.cadastroSuspenso,
)

const motivoDaSuspensao = computed(() => parceiroStore.status?.motivoAuditoria?.trim() || '')

const canais = [
  {
    id: 'whatsapp',
    href: SUPPORT_CONTACTS.whatsappHref,
    icone: 'ph ph-whatsapp-logo',
    chave: 'frame.suspended.channels.whatsapp',
    valor: SUPPORT_CONTACTS.whatsappDisplay,
    externo: true,
  },
  {
    id: 'instagram',
    href: SUPPORT_CONTACTS.instagramHref,
    icone: 'ph ph-instagram-logo',
    chave: 'frame.suspended.channels.instagram',
    valor: SUPPORT_CONTACTS.instagramHandle,
    externo: true,
  },
  {
    id: 'facebook',
    href: SUPPORT_CONTACTS.facebookHref,
    icone: 'ph ph-facebook-logo',
    chave: 'frame.suspended.channels.facebook',
    valor: SUPPORT_CONTACTS.facebookHandle,
    externo: true,
  },
  {
    id: 'email',
    href: `mailto:${SUPPORT_CONTACTS.email}`,
    icone: 'ph ph-envelope-simple',
    chave: 'frame.suspended.channels.email',
    valor: SUPPORT_CONTACTS.email,
    externo: false,
  },
] as const

const mostrarAcoes = computed(() => !props.semAcessoDeParceiro && !suspenso.value)

/** O cabeçalho do app: a faixa sálvia com o cartão do título. Na moldura do portal, o de antes. */
const comFaixa = computed(() => molduraPedida.value === 'app')

/*
 * Abas de pasta (17/11/2026): as abas ficam na borda de baixo da faixa, e a aberta tem a cor da
 * página, como a orelha de uma pasta que abre no conteúdo. Antes eram uma pílula de vidro ao lado
 * do título, com o mesmo desenho do "Dia / Semana" e dos filtros logo abaixo, e as telas do lugar
 * liam como mais um filtro. Título e frase de estado dividem a linha de cima com as ações.
 */
const abasDePasta = computed(() => comFaixa.value && abas.value.length > 0)

const rotaAtual = useRoute()
const roteador = useRouter()

/*
 * O voltar de toda tela de detalhe (20/12/2026, pedido do Luís: "estou sentindo falta do botão de
 * voltar ao acessar uma tela interna"). Detalhe é a tela que mora num destino sem ser aba dele: a
 * ficha, o resultado de um exame, a conta do caixa, a configuração do financeiro. A tela que já passa
 * o `#voltar` ("← Atendimentos", "Voltar ao atendimento") fica com o dela.
 *
 * Volta no histórico quando a entrada anterior é deste portal: quem abriu a ficha pela Agenda volta à
 * Agenda, com o filtro e a rolagem de lá. Sem ela (link colado, guia nova, recarga vinda de fora), vai
 * para a tela-mãe, a aba que lista aquele item. O rótulo é o nome de onde volta ("← Pacientes"); para
 * outro detalhe, "Voltar".
 */
const ehDetalhe = computed(() => Boolean(aqui.value.destino) && !aqui.value.aba)

/** A entrada anterior do histórico, se for deste portal (o roteador a guarda em `history.state`). */
const anterior = computed<string | null>(() => {
  void rotaAtual.fullPath
  const volta: unknown = typeof window === 'undefined' ? null : window.history.state?.back

  if (typeof volta !== 'string' || !volta.startsWith('/') || volta.startsWith('/auth/')) {
    return null
  }

  return volta.split(/[?#]/)[0] === rotaAtual.path ? null : volta
})

const voltarSozinho = computed<{ to: string; rotulo: string; historico: boolean } | null>(() => {
  const destino = aqui.value.destino

  if (!ehDetalhe.value || !destino) {
    return null
  }

  if (anterior.value) {
    const caminho = anterior.value.split(/[?#]/)[0]!
    const nome =
      caminho === '/inicio' ? t('shell.barra.inicio') : nomeDoLugar(espacos.value, caminho)

    return { to: anterior.value, rotulo: nome ?? '', historico: true }
  }

  return { ...telaMaeDe(destino, rotaAtual.path), historico: false }
})

/** Clique comum volta; com Ctrl, Shift ou o botão do meio, o link abre a tela em outra guia. */
function voltar(evento: MouseEvent) {
  const alvo = voltarSozinho.value

  if (
    !alvo ||
    evento.defaultPrevented ||
    evento.button !== 0 ||
    evento.metaKey ||
    evento.ctrlKey ||
    evento.shiftKey ||
    evento.altKey
  ) {
    return
  }

  evento.preventDefault()

  if (alvo.historico) {
    roteador.back()
  } else {
    void roteador.push(alvo.to)
  }
}

/*
 * O aviso "Fechado até…" do financeiro (PJ-8P3WFE): no alto das abas do destino Financeiro e da
 * configuração dele, só com algo fechado. As telas do protótipo de 18/11 (contas, notas, repasses,
 * resultado) moram no mesmo prefixo, mas não são abas: ficam sem o aviso. Carregado à parte, para
 * as outras telas não levarem o financeiro junto.
 */
const AvisoDoPeriodoFechado = defineAsyncComponent(
  () => import('@/components/financeiro/AvisoDoPeriodoFechado.vue'),
)
const noFinanceiro = computed(
  () =>
    aqui.value.destino?.id === 'financeiro' &&
    (Boolean(aqui.value.aba) || rotaAtual.path.startsWith('/clinica/financeiro/configuracao')),
)

/*
 * "Preparar o hotel" (08/12/2026): enquanto a casa não tem acomodação, uma caixa no alto das abas
 * do Hotel leva ao guia de configuração, que abre sozinho na primeira visita. As telas de detalhe
 * (uma hospedagem, uma reserva) não são abas e ficam sem ela. Carregado à parte, como o aviso do
 * financeiro.
 */
const GuiaDoHotel = defineAsyncComponent(
  () => import('@/components/hotel/configurar/GuiaDoHotel.vue'),
)
const noHotel = computed(() => aqui.value.espaco?.id === 'hotel' && Boolean(aqui.value.aba))

/**
 * Tela de módulo com o módulo só para consulta (suspenso, desligado, prazo vencido, parceiro não
 * operável): uma linha dizendo por quê, embaixo do título. A API já recusa a escrita com
 * `MODULO_SOMENTE_LEITURA`; a linha evita que a pessoa descubra isso tentando.
 */
const avisoDeConsulta = computed(() => {
  const rota = rotaDoModulo(rotaAtual.path)

  if (!rota) {
    return ''
  }

  const nomes: NomeDoModulo[] = rota.modulo === 'QUALQUER' ? ['CLINICA', 'HOTEL'] : [rota.modulo]
  const legiveis = nomes.flatMap((nome) => {
    const modulo = parceiroStore.modulo(nome)

    return modulo?.podeLer ? [modulo] : []
  })

  if (!legiveis.length || legiveis.some((modulo) => modulo.podeEscrever)) {
    return ''
  }

  const motivo = legiveis[0]?.motivoSomenteLeitura

  if (!motivo) {
    return ''
  }

  // A ONG tem frase própria para o cadastro em análise (guia do PJ-TJ07TW, seção 0.1): o menu já
  // aparece e o cadastro de animais libera com a aprovação.
  const daOng = `inicio.modulos.somenteLeituraDaOng.${motivo}`

  return legiveis[0]?.modulo === 'ONG' && te(daOng)
    ? t(daOng)
    : t(`inicio.modulos.somenteLeitura.${motivo}`)
})
</script>

<template>
  <div class="pagina" :class="[`pagina--${largura}`, { 'pagina--faixa': comFaixa }]">
    <section v-if="comFaixa" class="faixa" :class="{ 'faixa--pasta': abasDePasta }">
      <UiRabiscos />
      <div class="faixa__miolo">
        <slot name="destaque">
          <!-- O cabeçalho do app: texto branco direto na cor, ações em vidro, abas de pasta. -->
          <header
            class="faixa__cabeca ui-na-faixa"
            :class="{ 'faixa__cabeca--pasta': abasDePasta }"
          >
            <div v-if="$slots.voltar || voltarSozinho" class="pagina__voltar faixa__voltar">
              <slot name="voltar">
                <RouterLink v-if="voltarSozinho" v-slot="{ href }" :to="voltarSozinho.to" custom>
                  <a
                    :href="href"
                    data-voltar
                    :aria-label="
                      voltarSozinho.rotulo
                        ? t('espacos.voltarPara', { lugar: voltarSozinho.rotulo })
                        : undefined
                    "
                    @click="voltar"
                  >
                    <i class="ph ph-arrow-left" aria-hidden="true" />
                    {{ voltarSozinho.rotulo || t('common.back') }}
                  </a>
                </RouterLink>
              </slot>
            </div>

            <div class="pagina__linha">
              <slot name="cabecalho">
                <div class="pagina__titulos">
                  <h1 class="faixa__titulo">{{ tituloDaTela }}</h1>
                  <p v-if="resumo || $slots.resumo" class="faixa__resumo">
                    <slot name="resumo">{{ resumo }}</slot>
                  </p>
                </div>
              </slot>

              <div v-if="mostrarAcoes && ($slots.acoes || guia || tour)" class="pagina__acoes">
                <Button
                  v-if="tour"
                  type="button"
                  icon="ph ph-question"
                  :label="t('shell.guidance.tour')"
                  severity="secondary"
                  text
                  :title="t('shell.guidance.tourTitulo')"
                  @click="emit('tour')"
                />
                <Button
                  v-else-if="guia"
                  type="button"
                  :icon="isGuidanceVisible ? 'ph ph-eye-slash' : 'ph ph-info'"
                  :label="isGuidanceVisible ? t('shell.guidance.hide') : t('shell.guidance.show')"
                  severity="secondary"
                  text
                  :aria-pressed="isGuidanceVisible"
                  @click="toggleGuidance"
                />
                <slot name="acoes" />
              </div>
            </div>

            <UiAbas
              v-if="abas.length"
              pasta
              class="faixa__abas"
              :abas="abas"
              :atual="abaAtual"
              :rotulo="tituloDaTela"
            />
          </header>
        </slot>
      </div>
    </section>

    <header v-else class="pagina__cabeca">
      <div v-if="$slots.voltar || voltarSozinho" class="pagina__voltar">
        <slot name="voltar">
          <RouterLink v-if="voltarSozinho" v-slot="{ href }" :to="voltarSozinho.to" custom>
            <a
              :href="href"
              data-voltar
              :aria-label="
                voltarSozinho.rotulo
                  ? t('espacos.voltarPara', { lugar: voltarSozinho.rotulo })
                  : undefined
              "
              @click="voltar"
            >
              <i class="ph ph-arrow-left" aria-hidden="true" />
              {{ voltarSozinho.rotulo || t('common.back') }}
            </a>
          </RouterLink>
        </slot>
      </div>

      <div class="pagina__linha">
        <slot name="cabecalho">
          <div class="pagina__identidade">
            <span
              v-if="iconeDaTela"
              class="ui-ladrilho ui-ladrilho--g ui-ladrilho--lugar pagina__ladrilho"
              aria-hidden="true"
            >
              <i :class="iconeDaTela" />
            </span>
            <div class="pagina__titulos">
              <h1 class="pagina__titulo">{{ tituloDaTela }}</h1>
              <p v-if="resumo || $slots.resumo" class="pagina__resumo">
                <slot name="resumo">{{ resumo }}</slot>
              </p>
            </div>
          </div>
        </slot>

        <div v-if="mostrarAcoes && ($slots.acoes || guia || tour)" class="pagina__acoes">
          <Button
            v-if="tour"
            type="button"
            icon="ph ph-question"
            :label="t('shell.guidance.tour')"
            severity="secondary"
            text
            :title="t('shell.guidance.tourTitulo')"
            @click="emit('tour')"
          />
          <Button
            v-else-if="guia"
            type="button"
            :icon="isGuidanceVisible ? 'ph ph-eye-slash' : 'ph ph-info'"
            :label="isGuidanceVisible ? t('shell.guidance.hide') : t('shell.guidance.show')"
            severity="secondary"
            text
            :aria-pressed="isGuidanceVisible"
            @click="toggleGuidance"
          />
          <slot name="acoes" />
        </div>
      </div>

      <UiAbas
        v-if="abas.length"
        class="pagina__abas"
        :abas="abas"
        :atual="abaAtual"
        :rotulo="tituloDaTela"
      />
    </header>

    <!-- Fora dos dois cabeçalhos (faixa do app e o de antes): vale nos dois. -->
    <p v-if="avisoDeConsulta" class="pagina__consulta" role="status">
      <i class="ph ph-eye" aria-hidden="true" />
      {{ avisoDeConsulta }}
    </p>
    <AvisoDoPeriodoFechado v-if="noFinanceiro" />
    <GuiaDoHotel v-if="noHotel" variante="hotel" />

    <div v-if="carregando" class="pagina__estado" role="status" aria-live="polite">
      <span class="pagina__girando" aria-hidden="true" />
      <p>{{ t('frame.loading') }}</p>
    </div>

    <div v-else-if="acessoEncerrado" class="pagina__estado" role="status">
      <span class="pagina__estado-icone" aria-hidden="true"><i class="ph ph-lock" /></span>
      <h2>{{ t('frame.accessRevoked.title') }}</h2>
      <p>{{ t('frame.accessRevoked.body') }}</p>
      <p class="pagina__dica">{{ t('frame.accessRevoked.hint') }}</p>
      <div class="pagina__estado-acoes">
        <a
          class="p-button p-component"
          :href="SUPPORT_CONTACTS.whatsappHref"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ t('frame.accessRevoked.ctaSupport') }}
        </a>
        <RouterLink class="p-button p-component p-button-secondary" to="/settings?aba=empresa">
          {{ t('frame.accessRevoked.ctaNewCompany') }}
        </RouterLink>
        <Button :label="t('shell.logout')" severity="secondary" text @click="logout" />
      </div>
    </div>

    <div v-else-if="semAcessoDeParceiro" class="pagina__estado" role="status">
      <span class="pagina__estado-icone" aria-hidden="true"><i class="ph ph-buildings" /></span>
      <h2>{{ t('frame.noAccess.title') }}</h2>
      <p>{{ t('frame.noAccess.body') }}</p>
      <p class="pagina__dica">{{ t('frame.noAccess.hint') }}</p>
      <div class="pagina__estado-acoes">
        <RouterLink class="p-button p-component" to="/settings?aba=empresa">
          {{ t('frame.noAccess.ctaPrograms') }}
        </RouterLink>
        <RouterLink
          class="p-button p-component p-button-secondary p-button-outlined"
          to="/parceiro/convite"
        >
          {{ t('frame.noAccess.ctaConvites') }}
        </RouterLink>
        <Button
          :label="t('frame.noAccess.retry')"
          severity="secondary"
          text
          @click="emit('tentarDeNovo')"
        />
      </div>
    </div>

    <div v-else-if="erro" class="pagina__estado pagina__estado--erro" role="alert">
      <span class="pagina__estado-icone" aria-hidden="true"
        ><i class="ph ph-warning-circle"
      /></span>
      <h2>{{ t('frame.error.title') }}</h2>
      <p>{{ erro }}</p>
      <div class="pagina__estado-acoes">
        <Button
          icon="ph ph-arrow-clockwise"
          :label="t('frame.error.retry')"
          severity="secondary"
          @click="emit('tentarDeNovo')"
        />
      </div>
    </div>

    <div v-else-if="suspenso" class="pagina__estado pagina__estado--erro" role="alert">
      <span class="pagina__estado-icone" aria-hidden="true"><i class="ph ph-prohibit" /></span>
      <h2>{{ t('frame.suspended.title') }}</h2>
      <p>{{ t('frame.suspended.body') }}</p>
      <p v-if="motivoDaSuspensao" class="pagina__dica">
        {{ t('frame.operability.reasonPrefix') }} {{ motivoDaSuspensao }}
      </p>
      <p class="pagina__dica">{{ t('frame.suspended.channelsLede') }}</p>
      <ul class="pagina__canais">
        <li v-for="canal in canais" :key="canal.id">
          <a
            class="pagina__canal"
            :href="canal.href"
            :target="canal.externo ? '_blank' : undefined"
            :rel="canal.externo ? 'noopener noreferrer' : undefined"
          >
            <i :class="canal.icone" aria-hidden="true" />
            <span>
              <strong>{{ t(canal.chave) }}</strong>
              <small>{{ canal.valor }}</small>
            </span>
          </a>
        </li>
      </ul>
    </div>

    <UiVazioIlustrado
      v-else-if="vazio"
      :icone="vazioIcone"
      :titulo="vazioTitulo || t('frame.emptyDefault')"
      :texto="vazioDescricao"
      :guia-titulo="vazioGuiaTitulo"
      :passos="vazioPassos"
    >
      <template v-if="vazioAcao" #acao>
        <Button :icon="vazioAcaoIcone" :label="vazioAcao" @click="emit('acaoDoVazio')" />
      </template>
    </UiVazioIlustrado>

    <div v-else class="pagina__corpo">
      <slot />
    </div>

    <slot name="sempre" />
  </div>
</template>

<style scoped>
.pagina {
  --pagina-margem: 36px;

  width: 100%;
  max-width: 1560px;
  min-width: 0;
  margin: 0 auto;
  padding: 30px var(--pagina-margem) 64px;
  color: var(--tinta);
}

.pagina--leitura {
  max-width: 1120px;
}

/* ------------------------------------------------------------------- a faixa do app */

/*
 * Na moldura do app a folha vai de ponta a ponta (sem coluna centralizada) e a faixa cola no topo,
 * só com os cantos de baixo arredondados, como o topo da home do app. Tela de leitura limita o
 * conteúdo, não a faixa.
 */
.pagina.pagina--faixa {
  max-width: none;
  padding-top: 0;
}

/*
 * Tela de leitura (formulário, como as Configurações): a faixa continua de ponta a ponta, e o que
 * vai nela e embaixo dela — título, abas e conteúdo — fica numa coluna só, no meio. Preso à
 * esquerda, o formulário deixava a metade direita da tela vazia; esticado, virava caixa de texto de
 * 1.300 px. Até ~1.300 px de área a coluna já ocupa tudo, e só nas telas largas sobra margem igual
 * dos dois lados.
 */
.pagina--faixa.pagina--leitura .pagina__corpo {
  max-width: 1200px;
  margin-inline: auto;
}

.pagina--faixa.pagina--leitura .faixa__miolo {
  max-width: calc(1200px + var(--pagina-margem) * 2);
  margin-inline: auto;
}

.faixa {
  --rabiscos-forca: 0.2;

  position: relative;
  margin: 0 calc(var(--pagina-margem) * -1) 28px;
  overflow: hidden;
  border-radius: 0 0 28px 28px;
  background: var(--app-destaque);
  color: #fff;
  isolation: isolate;
  container: faixa / inline-size;
}

.faixa__miolo {
  position: relative;
  padding: 28px var(--pagina-margem) 26px;
}

/*
 * O cabeçalho do app (`ScreenHeader`): texto branco cheio direto na cor, nunca translúcido. O que a
 * tela põe aqui (a capa da ficha, do leito, da estadia) lê os tokens do Trilha, então eles passam a
 * valer o branco e o vidro dentro da faixa: tinta branca, régua e poço em vidro, botão principal em
 * papel branco, o resto em vidro.
 */
.faixa__cabeca {
  --tinta: #fff;
  --tinta-2: #fff;
  --tinta-3: #fff;
  --linha: rgb(255 255 255 / 26%);
  --linha-suave: rgb(255 255 255 / 18%);
  --linha-media: rgb(255 255 255 / 40%);
  --superficie: transparent;
  --superficie-2: var(--app-vidro);
  --superficie-3: var(--app-vidro-forte);
  --musgo: #fff;
  --pj-lugar: #fff;
  /*
   * Os botões da faixa (10/12/2026) seguem os degraus de `ui-na-faixa` (trilha-ui.css): o
   * principal em papel com a tinta escura, o apoio com o fio branco nítido sobre a sálvia
   * escurecida. Os tokens do PrimeVue apontam para os mesmos valores, para o que lê só o token
   * (um botão dentro da capa, o carregando) sair igual.
   */
  --p-button-primary-background: var(--na-faixa-papel);
  --p-button-primary-hover-background: var(--na-faixa-papel-forte);
  --p-button-primary-active-background: var(--na-faixa-papel-forte);
  --p-button-primary-border-color: var(--na-faixa-papel);
  --p-button-primary-hover-border-color: var(--na-faixa-papel-forte);
  --p-button-primary-active-border-color: var(--na-faixa-papel-forte);
  --p-button-primary-color: var(--na-faixa-tinta);
  --p-button-primary-hover-color: var(--na-faixa-tinta);
  --p-button-primary-active-color: var(--na-faixa-tinta);
  --p-button-secondary-background: var(--na-faixa-fundo);
  --p-button-secondary-hover-background: var(--na-faixa-fundo-forte);
  --p-button-secondary-active-background: var(--na-faixa-fundo-forte);
  --p-button-secondary-border-color: var(--na-faixa-fio);
  --p-button-secondary-hover-border-color: #fff;
  --p-button-secondary-active-border-color: #fff;
  --p-button-secondary-color: #fff;
  --p-button-secondary-hover-color: #fff;
  --p-button-secondary-active-color: #fff;
  --p-button-text-secondary-color: #fff;
  --p-button-text-primary-color: #fff;
  --p-button-text-primary-hover-background: var(--na-faixa-fundo-forte);
  --p-button-text-secondary-hover-background: var(--na-faixa-fundo-forte);
  --p-button-outlined-secondary-border-color: var(--na-faixa-fio);
  --p-button-outlined-primary-border-color: var(--na-faixa-fio);
  --p-button-outlined-secondary-color: #fff;
  --p-button-outlined-primary-color: #fff;
  --p-button-outlined-secondary-hover-background: var(--na-faixa-fundo-forte);
  --p-button-outlined-primary-hover-background: var(--na-faixa-fundo-forte);
  --p-button-outlined-secondary-active-background: var(--na-faixa-fundo-forte);
  --p-button-outlined-primary-active-background: var(--na-faixa-fundo-forte);

  display: grid;
  gap: 18px;
  color: #fff;
}

/*
 * Abas de pasta: título e frase de estado numa linha, as ações à direita, e as abas presas na borda
 * de baixo da faixa (sem o respiro de baixo, para a aba aberta encostar na página).
 */
.faixa--pasta .faixa__miolo {
  padding-block: 18px 0;
}

.faixa__cabeca--pasta {
  gap: 14px;
}

.faixa__cabeca--pasta .pagina__titulos {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 14px;
}

/*
 * O voltar na faixa (10/12/2026, "botão de back muito apagado"): era texto branco de 13,5 px direto
 * na sálvia (3,3:1). Agora é um controle de verdade, a pílula do apoio (`ui-na-faixa`, em
 * trilha-ui.css): seta e rótulo em branco sobre a sálvia escurecida (5,1:1 no claro, 7,4:1 no
 * escuro), fio branco e 36 px de altura para o dedo no tablet. Vale para toda tela que passa o
 * `#voltar` (um `RouterLink` com ícone e rótulo, ou um `Button`).
 */
.faixa__voltar {
  display: flex;
}

.faixa__voltar :deep(a:not(.p-button)) {
  display: inline-flex;
  min-height: 36px;
  align-items: center;
  gap: 8px;
  padding: 0 16px 0 11px;
  border: 1.5px solid var(--na-faixa-fio);
  border-radius: 999px;
  background: var(--na-faixa-fundo);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.2;
  text-decoration: none;
  transition:
    background-color 160ms ease-out,
    border-color 160ms ease-out;
}

.faixa__voltar :deep(a:not(.p-button):hover) {
  border-color: #fff;
  background: var(--na-faixa-fundo-forte);
  color: #fff;
}

.faixa__voltar :deep(a:not(.p-button):focus-visible) {
  outline: 2px solid #fff;
  outline-offset: 2px;
}

.faixa__voltar :deep(a .ph) {
  font-size: 16px;
}

/* A seta aponta para trás também no árabe, que lê da direita para a esquerda. */
[dir='rtl'] .faixa__voltar :deep(a .ph-arrow-left) {
  scale: -1 1;
}

/*
 * O link que a tela põe entre as ações ("Ver a reserva", na estadia) é uma ação como as outras:
 * ganha o desenho do botão de apoio, com a mesma altura. Solto, era texto branco que sumia.
 */
.faixa__cabeca .pagina__acoes > :deep(a:not(.p-button)) {
  display: inline-flex;
  min-height: 44px;
  align-items: center;
  gap: 8px;
  padding-inline: 16px;
  border: 1.5px solid var(--na-faixa-fio);
  border-radius: var(--p-button-border-radius, 12px);
  background: var(--na-faixa-fundo);
  color: #fff;
  font-size: 1rem;
  font-weight: 600;
  text-decoration: none;
  transition:
    background-color 160ms ease-out,
    border-color 160ms ease-out;
}

.faixa__cabeca .pagina__acoes > :deep(a:not(.p-button):hover) {
  border-color: #fff;
  background: var(--na-faixa-fundo-forte);
}

.faixa__cabeca .pagina__acoes > :deep(a:not(.p-button):focus-visible) {
  outline: 2px solid #fff;
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .faixa__voltar :deep(a:not(.p-button)),
  .faixa__cabeca .pagina__acoes > :deep(a:not(.p-button)) {
    transition: none;
  }
}

.faixa__titulo {
  margin: 0;
  color: #fff;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.5px;
  line-height: 1.2;
}

.faixa__resumo {
  max-width: 80ch;
  margin: 0;
  color: #fff;
  font-size: 14.5px;
  font-weight: 500;
  line-height: 1.45;
}

/*
 * O ícone da aba aberta da capa (ficha, leito) usa a tinta da área, escura: direto na sálvia ele
 * some. Na faixa ele é branco como o rótulo. Os ícones em quadradinho pastel continuam na tinta.
 */
.faixa__cabeca :deep(.capa__aba--atual i) {
  color: #fff;
}

/* Link na faixa (o telefone do responsável, "ver mais") é branco e sublinhado, nunca azul. */
.faixa__cabeca :deep(a:not(.p-button)) {
  color: #fff;
  text-decoration-color: rgb(255 255 255 / 60%);
}

/*
 * Segmentado na faixa (a adaptação na estadia): trilho em vidro, opções em branco, a marcada em
 * papel com a tinta escura, como a aba aberta. A tinta da família (atenção, risco) que a tela põe
 * no rótulo marcado continua lida, porque agora está sobre o papel.
 */
.faixa__cabeca :deep(.p-selectbutton) {
  background: var(--app-vidro);
}

.faixa__cabeca :deep(.p-togglebutton) {
  color: #fff;
}

/* `!important`: a regra do kit para segmentado (`html.trilha .p-selectbutton…`) pesa mais. */
.faixa__cabeca :deep(.p-togglebutton.p-togglebutton-checked .p-togglebutton-content) {
  background: #fff !important;
  box-shadow: none !important;
  color: #2c4741;
}

.app-dark .faixa__cabeca :deep(.p-togglebutton.p-togglebutton-checked .p-togglebutton-content) {
  background: var(--app-cartao) !important;
  color: var(--app-tinta);
}

/* A capa que a tela traz numa folha se dissolve na faixa: a cor é o fundo dela. */
.faixa__cabeca :deep(.ui-folha) {
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.pagina__cabeca {
  display: grid;
  gap: 18px;
  margin-bottom: 28px;
}

.pagina__voltar :deep(a) {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tinta-2);
  font-size: 13.5px;
  font-weight: 500;
  text-decoration: none;
}

.pagina__voltar :deep(a:hover) {
  color: var(--tinta);
}

[dir='rtl'] .pagina__voltar :deep(a .ph-arrow-left) {
  scale: -1 1;
}

.pagina__linha {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px 24px;
}

.pagina__identidade {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 16px;
}

.pagina__ladrilho {
  width: 52px;
  height: 52px;
  border-radius: 16px;
  font-size: 26px;
}

.pagina__titulos {
  display: grid;
  min-width: 0;
  gap: 4px;
}

.pagina__titulo {
  margin: 0;
  color: var(--tinta);
  font-size: 28px;
  font-weight: 650;
  letter-spacing: -0.025em;
  line-height: 1.15;
}

.pagina__resumo {
  max-width: 76ch;
  margin: 0;
  color: var(--tinta-2);
  font-size: 14.5px;
  line-height: 1.5;
}

.pagina__acoes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.pagina__abas {
  margin-top: 4px;
}

/* Só consulta: linha com o ícone na tinta do estado, sem faixa pintada. */
.pagina__consulta {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.5;
}

.pagina__consulta i {
  margin-top: 2px;
  color: var(--atencao-tinta);
  font-size: 17px;
}

/* Estados: uma folha só, centrada, com o ícone num disco e no máximo duas ações. */
.pagina__estado {
  display: grid;
  max-width: 560px;
  justify-items: center;
  gap: 8px;
  margin: 24px auto;
  padding: 44px 36px;
  border: 1px solid var(--linha);
  border-radius: var(--raio-painel);
  background: var(--superficie);
  box-shadow: var(--sombra-cartao);
  text-align: center;
}

.pagina__estado h2 {
  margin: 8px 0 0;
  font-size: 18px;
  font-weight: 600;
}

.pagina__estado p {
  max-width: 48ch;
  margin: 0;
  color: var(--tinta-2);
  line-height: 1.5;
}

.pagina__dica {
  font-size: 13.5px;
}

.pagina__estado-icone {
  display: grid;
  width: 60px;
  height: 60px;
  place-items: center;
  border-radius: 18px;
  background: var(--pj-lugar-fundo);
  color: var(--pj-lugar-tinta);
  font-size: 28px;
}

.pagina__estado--erro .pagina__estado-icone {
  background: var(--risco-fundo);
  color: var(--risco-tinta);
}

.pagina__estado-acoes {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 12px;
}

.pagina__estado-acoes a {
  text-decoration: none;
}

.pagina__girando {
  width: 28px;
  height: 28px;
  border: 3px solid var(--superficie-3);
  border-top-color: var(--pj-lugar, var(--musgo));
  border-radius: 50%;
  animation: girar 0.9s linear infinite;
}

@keyframes girar {
  to {
    transform: rotate(360deg);
  }
}

.pagina__canais {
  display: grid;
  width: 100%;
  gap: 6px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  text-align: left;
}

.pagina__canal {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--linha);
  border-radius: 12px;
  color: var(--tinta);
  text-decoration: none;
}

.pagina__canal:hover {
  background: var(--superficie-2);
}

.pagina__canal i {
  font-size: 20px;
}

.pagina__canal span {
  display: grid;
}

.pagina__canal small {
  color: var(--tinta-2);
}

@media (max-width: 900px) {
  .pagina {
    --pagina-margem: 16px;

    padding-top: 20px;
  }

  .pagina__titulo,
  .faixa__titulo {
    font-size: 24px;
  }

  .faixa__miolo {
    padding-block: 20px 22px;
  }

  .pagina__ladrilho {
    width: 44px;
    height: 44px;
    border-radius: 13px;
    font-size: 22px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pagina__girando {
    animation-duration: 2.4s;
  }
}
</style>
