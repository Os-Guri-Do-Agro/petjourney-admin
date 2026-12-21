<script setup lang="ts">
/**
 * O sino do portal (E1-06): "Avisos" no pé da barra, com quantos deste parceiro estão por ler, e a
 * lista numa gaveta ao lado.
 *
 * Só os avisos do parceiro aberto: quem é membro de dois vê em cada um só o que é dele. Abrir um
 * aviso marca como lido; o que leva a uma tela do portal leva até ela, e o resto (a `dados.url`
 * dos avisos é rota do app, N8) só fica lido. "Marcar como lidos" marca todos os deste parceiro
 * na API (`read-all?parceiroId=`), mesmo os que a lista ainda não carregou.
 */
import Button from 'primevue/button'
import Drawer from 'primevue/drawer'
import Skeleton from 'primevue/skeleton'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import {
  ICONE_DOS_AVISOS_DO_ACOMPANHAMENTO,
  rotaDoAvisoDoAcompanhamento,
} from '@/components/acompanhamento/avisos-do-acompanhamento'
import { ICONE_DOS_AVISOS_DA_LGPD, rotaDoAvisoDaLgpd } from '@/components/lgpd/avisos-da-lgpd'
import { ICONE_DOS_AVISOS_DA_ONG, rotaDoAvisoDaOng } from '@/components/ong/regras-da-ong'
import {
  ICONE_DOS_AVISOS_DO_ORCAMENTO,
  rotaDoAvisoDoOrcamento,
} from '@/components/orcamento/avisos-do-orcamento'
import {
  ICONE_DOS_AVISOS_DO_CONVITE,
  rotaDoAvisoDoConvite,
} from '@/components/parceiro/avisos-do-convite'
import { ICONE_DOS_AVISOS_DO_PLANO, rotaDoAvisoDoPlano } from '@/components/plano/avisos-do-plano'
import {
  avisarConversaDoChamado,
  ICONE_DOS_AVISOS_DO_SUPORTE,
  prazoDoAvisoDoSuporte,
  rotaDoAvisoDoSuporte,
} from '@/components/suporte/avisos-do-suporte'
import {
  ICONE_DOS_AVISOS_DA_TRIAGEM,
  rotaDoAvisoDaTriagem,
} from '@/components/triagem/avisos-da-triagem'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { ehRotaDoFinanceiro } from '@/composables/useAppNavigation'
import { useAvisosDoParceiro } from '@/composables/useAvisosDoParceiro'
import { useSidePanelOffset } from '@/composables/useSidePanelOffset'
import { useTelaLarga } from '@/composables/useTelaLarga'
import { INTL_LOCALE, type Locale } from '@/i18n/locales'
import { financeiroAberto } from '@/navegacao/financeiro-em-teste'
import type { Aviso } from '@/service/parceiro/avisos-service'
import { useParceiroStore } from '@/stores/parceiro'

defineProps<{ recolhida: boolean }>()

const aberta = defineModel<boolean>('aberta', { default: false })

const LARGURA = '26.5rem'

/**
 * A tela do portal que resolve o aviso, pelo tipo. Tipo sem entrada aqui só se lê: a `dados.url`
 * que a API manda é a rota do app, e o portal não navega por ela.
 */
const ROTA_DO_AVISO: Record<string, string> = {
  PARCEIRO_MODULO_VENCENDO: '/inicio',
  PARCEIRO_MODULO_SUSPENSO: '/inicio',
  /* A chave Pix da clínica cadastrada ou trocada (financeiro, PJ-EZCHJX): abre as Chaves Pix. */
  CHAVE_PIX_ALTERADA: '/clinica/financeiro/configuracao?aba=pix',
  /*
   * As contas a pagar vencendo hoje e amanhã (financeiro, PJ-YBXLGM; uma vez por dia, a partir das
   * 8h, para quem gere o financeiro; só quantidade e soma): abre o a pagar nas abertas.
   */
  CONTAS_A_PAGAR_VENCENDO: '/clinica/financeiro/a-pagar?situacao=ABERTAS',
}

/**
 * O vínculo com o app respondido ou encerrado pelo responsável (E2-02): o aviso traz
 * `dados.pacienteIds`, e abre a ficha do primeiro; sem ele, a lista de pacientes.
 */
const AVISOS_DO_VINCULO = new Set(['VINCULO_RESPONDIDO', 'VINCULO_ENCERRADO_PELO_RESPONSAVEL'])

/** Tratamento que pede atenção (E4-05b, guia e4 7b.4): o aviso traz `dados.pacienteId` e abre a ficha. */
const AVISOS_DO_TRATAMENTO = new Set(['ADESAO_EM_QUEDA'])

function rotaDoAviso(aviso: Aviso): string | null {
  if (AVISOS_DO_TRATAMENTO.has(aviso.tipo)) {
    const id = aviso.dados.pacienteId

    return typeof id === 'string' && id ? `/clinica/ficha/${id}` : '/clinica/tratamentos'
  }

  if (AVISOS_DO_VINCULO.has(aviso.tipo)) {
    const ids = aviso.dados.pacienteIds
    const primeiro = Array.isArray(ids) && typeof ids[0] === 'string' ? ids[0] : null

    return primeiro ? `/clinica/ficha/${primeiro}` : '/clinica/pacientes'
  }

  /*
   * A ONG (PJ-TJ07TW): o aceite e a recusa abrem a ficha do animal; o CNPJ irregular, o perfil.
   * A LGPD (PJ-553BQ3): o prazo do pedido do titular perto de vencer abre o pedido.
   * O acompanhamento (PJ-WRVOH6): a piora abre a lista com o filtro de piora sem contato.
   * A triagem (PJ-0S45CJ): o chamado da sala de espera abre o Meu dia com o horário em foco.
   * O plano de acompanhamento (PJ-BHCK89): o passo vencido abre o plano.
   * O orçamento (PJ-6S5B1U): a resposta do responsável abre o orçamento.
   * O suporte (PJ-N6I3HU): a resposta e o "resolvido" abrem a conversa do chamado.
   * O convite para a equipe (PJ-67NL9J): abre os convites desta conta, com aceitar e recusar.
   */
  const rota =
    rotaDoAvisoDoSuporte(aviso) ??
    rotaDoAvisoDoConvite(aviso) ??
    rotaDoAvisoDaTriagem(aviso) ??
    rotaDoAvisoDoPlano(aviso) ??
    rotaDoAvisoDoOrcamento(aviso) ??
    rotaDoAvisoDaLgpd(aviso) ??
    rotaDoAvisoDoAcompanhamento(aviso) ??
    rotaDoAvisoDaOng(aviso) ??
    ROTA_DO_AVISO[aviso.tipo] ??
    null

  /* Na produção o Financeiro está fechado (`financeiro-em-teste.ts`): o aviso dele só se lê. */
  return rota && !financeiroAberto() && ehRotaDoFinanceiro(rota.split('?')[0]!) ? null : rota
}

const ICONE_DO_AVISO: Record<string, string> = {
  PARCEIRO_MODULO_VENCENDO: 'ph ph-hourglass-medium',
  PARCEIRO_MODULO_SUSPENSO: 'ph ph-pause-circle',
  VINCULO_RESPONDIDO: 'ph ph-device-mobile',
  VINCULO_ENCERRADO_PELO_RESPONSAVEL: 'ph ph-link-break',
  ADESAO_EM_QUEDA: 'ph ph-pill',
  CHAVE_PIX_ALTERADA: 'ph ph-pix-logo',
  CONTAS_A_PAGAR_VENCENDO: 'ph ph-receipt',
  ...ICONE_DOS_AVISOS_DA_ONG,
  ...ICONE_DOS_AVISOS_DA_LGPD,
  ...ICONE_DOS_AVISOS_DO_ACOMPANHAMENTO,
  ...ICONE_DOS_AVISOS_DA_TRIAGEM,
  ...ICONE_DOS_AVISOS_DO_PLANO,
  ...ICONE_DOS_AVISOS_DO_ORCAMENTO,
  ...ICONE_DOS_AVISOS_DO_SUPORTE,
  ...ICONE_DOS_AVISOS_DO_CONVITE,
}

const { t, locale } = useI18n()
const store = useParceiroStore()
const telaLarga = useTelaLarga()

const ativo = computed(
  () => store.loadState === 'ready' && !store.semAcessoParceiro && !store.cadastroSuspenso,
)

const {
  naoLidas,
  avisos,
  proximoCursor,
  carregandoLista,
  carregandoMais,
  erroDaLista,
  listaCarregada,
  marcandoTodas,
  naoLidasNaLista,
  carregarLista,
  carregarMais,
  abrir,
  marcarTodasComoLidas,
} = useAvisosDoParceiro(() => ativo.value)

useSidePanelOffset(
  computed(() => aberta.value && telaLarga.value),
  LARGURA,
)

/* "right" é o fim da linha nos dois sentidos de leitura: o árabe espelha no `main.css`. */
const posicao = 'right'

const rotulo = computed(() =>
  naoLidas.value
    ? t('shell.avisos.rotuloComNaoLidas', { total: naoLidas.value }, naoLidas.value)
    : t('shell.avisos.titulo'),
)

/* A lista é pedida a cada abertura: o número do sino pode ter mudado desde a última. */
watch(aberta, (agora) => {
  if (agora) void carregarLista()
})

function quando(iso: string) {
  const data = new Date(iso)
  const hoje = new Date()
  const intl = INTL_LOCALE[locale.value as Locale]

  if (data.toDateString() === hoje.toDateString()) {
    return data.toLocaleTimeString(intl, { hour: '2-digit', minute: '2-digit' })
  }

  return data.toLocaleDateString(intl, {
    day: 'numeric',
    month: 'short',
    year: data.getFullYear() === hoje.getFullYear() ? undefined : 'numeric',
  })
}

function irPara(aviso: Aviso) {
  abrir(aviso)
  /* O aviso do chamado que já está aberto: a rota não muda, e a conversa relê pelo sinal. */
  avisarConversaDoChamado(aviso)
  aberta.value = false
}
</script>

<template>
  <Button
    v-if="ativo"
    unstyled
    type="button"
    class="sino"
    data-tour="sino"
    :aria-label="rotulo"
    :title="recolhida ? rotulo : undefined"
    aria-haspopup="dialog"
    :aria-expanded="aberta"
    @click="aberta = true"
  >
    <span class="sino__icone" aria-hidden="true"><i class="ph ph-bell" /></span>
    <span class="sino__texto shell-rotulo">{{ t('shell.avisos.titulo') }}</span>
    <span v-if="naoLidas" class="sino__selo" :class="{ 'sino__selo--recolhida': recolhida }">
      {{ naoLidas }}
    </span>
  </Button>

  <Drawer
    v-model:visible="aberta"
    :position="posicao"
    :modal="false"
    :dismissable="false"
    :block-scroll="false"
    class="avisos-gaveta"
    :style="{ width: `min(${LARGURA}, 100vw)` }"
  >
    <template #header>
      <div class="avisos__cabeca">
        <h2 class="avisos__titulo">
          <span class="ui-ladrilho ui-ladrilho--lugar" aria-hidden="true">
            <i class="ph ph-bell" />
          </span>
          {{ t('shell.avisos.titulo') }}
        </h2>
        <p class="avisos__de">{{ t('shell.avisos.de', { parceiro: store.parceiroNome }) }}</p>
      </div>
    </template>

    <div class="avisos">
      <div v-if="naoLidasNaLista > 0 || (naoLidas ?? 0) > 0" class="avisos__barra">
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-checks"
          :label="t('shell.avisos.marcarLidos')"
          :loading="marcandoTodas"
          @click="marcarTodasComoLidas"
        />
      </div>

      <div
        v-if="carregandoLista && !listaCarregada"
        class="avisos__esqueleto"
        role="status"
        aria-busy="true"
        :aria-label="t('shell.avisos.carregando')"
      >
        <div v-for="n in 4" :key="n" class="avisos__esqueleto-linha">
          <Skeleton shape="circle" size="34px" />
          <div class="avisos__esqueleto-texto">
            <Skeleton width="70%" height="13px" border-radius="6px" />
            <Skeleton width="90%" height="12px" border-radius="6px" />
          </div>
        </div>
      </div>

      <div v-else-if="erroDaLista && avisos.length === 0" class="avisos__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <p>{{ t('shell.avisos.erro') }}</p>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('shell.avisos.tentar')"
          :loading="carregandoLista"
          @click="carregarLista"
        />
      </div>

      <UiVazioIlustrado
        v-else-if="listaCarregada && avisos.length === 0"
        aninhado
        icone="ph ph-bell-simple"
        :titulo="t('shell.avisos.vazioTitulo')"
        :texto="t('shell.avisos.vazio')"
      />

      <ul v-else class="avisos__lista">
        <li v-for="aviso in avisos" :key="aviso.id">
          <component
            :is="rotaDoAviso(aviso) ? RouterLink : Button"
            v-bind="
              rotaDoAviso(aviso) ? { to: rotaDoAviso(aviso) } : { unstyled: true, type: 'button' }
            "
            class="aviso"
            :class="{ 'aviso--nova': !aviso.lidaEm }"
            @click="rotaDoAviso(aviso) ? irPara(aviso) : abrir(aviso)"
          >
            <span class="aviso__icone" aria-hidden="true">
              <i :class="ICONE_DO_AVISO[aviso.tipo] ?? 'ph ph-bell'" />
            </span>
            <span class="aviso__texto">
              <strong class="aviso__titulo">{{ aviso.titulo }}</strong>
              <span class="aviso__corpo">{{ aviso.corpo }}</span>
              <span v-if="prazoDoAvisoDoSuporte(aviso)" class="aviso__prazo">
                <i class="ph ph-clock-counter-clockwise" aria-hidden="true" />
                {{ t('suporteDoPortal.avisos.prazo', { data: prazoDoAvisoDoSuporte(aviso) }) }}
              </span>
              <time class="aviso__quando" :datetime="aviso.criadoEm">{{
                quando(aviso.criadoEm)
              }}</time>
            </span>
            <span v-if="!aviso.lidaEm" class="aviso__ponto">
              <span class="sr-only">{{ t('shell.avisos.naoLido') }}</span>
            </span>
          </component>
        </li>
      </ul>

      <Button
        v-if="proximoCursor && avisos.length > 0"
        type="button"
        class="avisos__mais"
        size="small"
        severity="secondary"
        outlined
        :label="t('shell.avisos.mais')"
        :loading="carregandoMais"
        @click="carregarMais"
      />
    </div>
  </Drawer>
</template>

<style scoped>
/* ------------------------------------------------------------------------------ o gatilho
 * Uma linha do pé da barra, irmã de "Validar cupom": o mesmo ícone em ladrilho e a mesma altura.
 */
.sino {
  position: relative;
  display: flex;
  height: 42px;
  align-items: center;
  gap: 12px;
  overflow: hidden;
  padding: 0 10px 0 8px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: var(--sobre-rail-2);
  cursor: pointer;
  font: inherit;
  font-size: 13.5px;
  text-align: start;
  white-space: nowrap;
}

.sino:hover {
  background: rgb(255 255 255 / 6%);
  color: var(--sobre-rail);
}

.sino:focus-visible {
  outline: 2px solid var(--sobre-rail);
  outline-offset: 2px;
}

.sino__icone {
  display: grid;
  flex: none;
  width: 32px;
  height: 32px;
  place-items: center;
  border-radius: 10px;
  background: rgb(255 255 255 / 7%);
  font-size: 18px;
}

.sino__texto {
  flex: 1;
}

/* O mesmo selo neutro dos destinos da barra: aviso é informação, não urgência. */
.sino__selo {
  display: inline-grid;
  flex: none;
  min-width: 22px;
  height: 20px;
  padding: 0 6px;
  place-items: center;
  border-radius: 999px;
  background: rgb(255 255 255 / 14%);
  color: var(--sobre-rail);
  font-family: var(--font-dados);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  font-weight: 650;
  line-height: 1;
}

/* Recolhida: as palavras somem e o selo vai para o canto do ícone, como nos destinos. */
.sino__selo--recolhida {
  position: absolute;
  top: 3px;
  inset-inline-start: 30px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  font-size: 10px;
}

/* ------------------------------------------------------------------------------- a gaveta */

.avisos__cabeca {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.avisos__titulo {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  margin: 0;
  color: var(--tinta);
  font-size: 18px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.avisos__de {
  margin: 0;
  overflow: hidden;
  color: var(--tinta-2);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.avisos {
  display: grid;
  gap: 14px;
  padding-bottom: 8px;
}

.avisos__barra {
  display: flex;
  justify-content: flex-end;
}

.avisos__lista {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.aviso {
  display: flex;
  width: 100%;
  align-items: flex-start;
  gap: 12px;
  padding: 12px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: var(--tinta-2);
  cursor: pointer;
  font: inherit;
  text-align: start;
  text-decoration: none;
  transition: background-color 150ms ease-out;
}

.aviso:hover {
  background: var(--superficie-2);
}

.aviso:focus-visible {
  outline: 2px solid var(--pj-lugar, var(--musgo));
  outline-offset: -2px;
}

.aviso__icone {
  display: grid;
  flex: none;
  width: 34px;
  height: 34px;
  place-items: center;
  border-radius: 10px;
  background: var(--superficie-2);
  color: var(--tinta-2);
  font-size: 17px;
}

.aviso--nova .aviso__icone {
  background: color-mix(
    in oklab,
    var(--pj-lugar-fundo, var(--superficie-2)) 80%,
    var(--superficie)
  );
  color: var(--pj-lugar-tinta, var(--tinta));
}

.aviso__texto {
  display: grid;
  flex: 1;
  gap: 3px;
  min-width: 0;
}

.aviso__titulo {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 550;
  line-height: 1.35;
}

.aviso--nova .aviso__titulo {
  font-weight: 650;
}

.aviso__corpo {
  font-size: 13px;
  line-height: 1.45;
}

/* O prazo para reabrir o chamado resolvido (PJ-N6I3HU): uma linha a mais, sem caixa. */
.aviso__prazo {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  color: var(--tinta-2);
  font-size: 12.5px;
  line-height: 1.4;
}

.aviso__prazo > i {
  flex: none;
  font-size: 13px;
  transform: translateY(1px);
}

.aviso__quando {
  color: var(--tinta-3);
  font-family: var(--font-dados);
  font-size: 11.5px;
}

.aviso__ponto {
  flex: none;
  width: 8px;
  height: 8px;
  margin-top: 6px;
  border-radius: 999px;
  background: var(--pj-lugar, var(--musgo));
}

.avisos__erro {
  display: grid;
  justify-items: start;
  gap: 10px;
  padding: 16px 4px;
  color: var(--tinta-2);
  font-size: 14px;
}

.avisos__erro > i {
  color: var(--risco-tinta);
  font-size: 20px;
}

.avisos__erro p {
  margin: 0;
}

.avisos__esqueleto {
  display: grid;
  gap: 18px;
  padding: 12px;
}

.avisos__esqueleto-linha {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.avisos__esqueleto-texto {
  display: grid;
  flex: 1;
  gap: 8px;
}

.avisos__mais {
  justify-self: center;
}

@media (prefers-reduced-motion: reduce) {
  .aviso {
    transition: none;
  }
}
</style>
