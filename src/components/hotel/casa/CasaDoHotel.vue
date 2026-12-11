<script setup lang="ts">
/**
 * A casa do hotel pela API (E7-01, PJ-OG9YPX, guia e7 1 a 11): a planta (corredores e
 * acomodações), os tipos, as tarifas, as temporadas, os serviços, a política, as exigências de
 * admissão, o questionário (B2) e os termos (B3), num controle logo abaixo do título. A vista vive
 * na URL (`?vista=`; a planta é o endereço limpo).
 *
 * Uma leitura só (`GET /catalogos`) ao abrir. Cada ação das abas devolve a mudança feita com a
 * resposta da API (`MudancaDaCasa`): a tela muda na hora, junto com o fim do carregando do botão
 * (teste do hotel, 1.1: "o botão demora 1 a 2 s para trocar o texto"), e a casa é relida sem
 * pressa, sem esqueleto, para trazer o que a API recalcula. Leitura que volta fora de ordem não
 * passa por cima da mais nova.
 *
 * Quem não vê dinheiro (`hotel.valores`) não tem as vistas de tarifas e temporadas (a API nem manda
 * as chaves) e vê os serviços e a política sem preço nem percentual. Quem edita a casa
 * (`estabelecimento.editar`) sempre vê dinheiro; quem cuida da rotina (`hotel.rotina`) só tira
 * acomodação de operação.
 *
 * O questionário e os termos são API nova (B2 e B3, do Nicolas). Enquanto a rota responde 404, a
 * aba não aparece na produção; fora dela (`FORA_DA_PRODUCAO`) aparece com o aviso de que acende
 * quando a API chegar.
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref, shallowReactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useGuiaDoHotel } from '@/components/hotel/configurar/useGuiaDoHotel'
import QuestionarioDaCasa from '@/components/hotel/questionario/QuestionarioDaCasa.vue'
import TermosDaCasa from '@/components/hotel/termos/TermosDaCasa.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { lerCasa, type CasaDoHotel } from '@/service/parceiro/hotel-casa-service'
import {
  lerQuestionario,
  semRotaAinda,
  type QuestionarioDaCasa as Questionario,
} from '@/service/parceiro/hotel-questionario-service'
import { lerTermos, type TermosDaCasa as Termos } from '@/service/parceiro/hotel-termos-service'
import { FORA_DA_PRODUCAO } from '@/utils/versao'

import ExigenciasDaCasa from './ExigenciasDaCasa.vue'
import { arrumarCasa, type MudancaDaCasa } from './mudancas-da-casa'
import PlantaDaCasa from './PlantaDaCasa.vue'
import PoliticaDaCasa from './PoliticaDaCasa.vue'
import ServicosDaCasa from './ServicosDaCasa.vue'
import TarifasDaCasa from './TarifasDaCasa.vue'
import TemporadasDaCasa from './TemporadasDaCasa.vue'
import TiposDaCasa from './TiposDaCasa.vue'

type Vista =
  | 'acomodacoes'
  | 'tipos'
  | 'tarifas'
  | 'temporadas'
  | 'servicos'
  | 'politica'
  | 'exigencias'
  | 'questionario'
  | 'termos'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()

const escreve = computed(() => Boolean(store.modulo('HOTEL')?.podeEscrever))
const editaCasa = computed(() => escreve.value && store.temPermissao('estabelecimento.editar'))
const veDinheiro = computed(() => store.temPermissao('hotel.valores'))
const podeDesativar = computed(
  () =>
    escreve.value &&
    (store.temPermissao('estabelecimento.editar') || store.temPermissao('hotel.rotina')),
)

/* ------------------------------------------------- questionário e termos (API nova, B2 e B3) */

type EstadoDaLeitura = 'lendo' | 'pronta' | 'sem-rota' | 'erro'

/**
 * A leitura de uma parte que a API ainda pode não ter: `sem-rota` quando responde 404. Na
 * produção, a aba só aparece com a leitura pronta (ou com erro, para tentar de novo).
 */
function leituraOpcional<T>(ler: () => Promise<T>) {
  /* Raso: os dados trocam inteiros (a resposta da API), e o tipo deles fica o da API. */
  const estado = shallowReactive<{ dados: T | null; fase: EstadoDaLeitura; erro: string }>({
    dados: null,
    fase: 'lendo',
    erro: '',
  })
  async function carregar() {
    estado.fase = 'lendo'
    estado.erro = ''
    try {
      estado.dados = await ler()
      estado.fase = 'pronta'
    } catch (err) {
      estado.fase = semRotaAinda(err) ? 'sem-rota' : 'erro'
      estado.erro = lerErroDoCadastro(err, t('casaDoHotel.erro')).mensagem
    }
  }
  const aparece = computed(
    () => FORA_DA_PRODUCAO || estado.fase === 'pronta' || estado.fase === 'erro',
  )
  return { estado, carregar, aparece }
}

const questionario = leituraOpcional<Questionario>(() => lerQuestionario(parceiroQuery()))
const termos = leituraOpcional<Termos>(() => lerTermos(parceiroQuery()))

/* ---------------------------------------------------------------------------------- vistas */

const vistas = computed<Vista[]>(() => [
  'acomodacoes',
  'tipos',
  ...(veDinheiro.value ? (['tarifas', 'temporadas'] as const) : []),
  'servicos',
  'politica',
  'exigencias',
  ...(questionario.aparece.value ? (['questionario'] as const) : []),
  ...(termos.aparece.value ? (['termos'] as const) : []),
])

const vista = computed<Vista>({
  get: () => {
    const pedida = route.query.vista
    return typeof pedida === 'string' && (vistas.value as string[]).includes(pedida)
      ? (pedida as Vista)
      : 'acomodacoes'
  },
  set: (nova) => {
    const query = { ...route.query }
    if (nova === 'acomodacoes') delete query.vista
    else query.vista = nova
    void router.replace({ query })
  },
})

/*
 * Cada vista com o ícone do título da seção dela (a acomodação, o da gaveta de acomodação): quem
 * escolhe "Tarifas" no filtro reconhece o mesmo desenho embaixo (pedido do Luís, 11/12/2026).
 */
const ICONE_DA_VISTA: Record<Vista, string> = {
  acomodacoes: 'ph ph-door',
  tipos: 'ph ph-shapes',
  tarifas: 'ph ph-currency-circle-dollar',
  temporadas: 'ph ph-sun-horizon',
  servicos: 'ph ph-sparkle',
  politica: 'ph ph-scroll',
  exigencias: 'ph ph-identification-card',
  questionario: 'ph ph-clipboard-text',
  termos: 'ph ph-signature',
}

const opcoes = computed(() =>
  vistas.value.map((valor) => ({
    valor,
    rotulo: t(`casaDoHotel.vistas.${valor}`),
    icone: ICONE_DA_VISTA[valor],
  })),
)

const casa = ref<CasaDoHotel | null>(null)
const carregando = ref(false)
const erro = ref('')

/*
 * O guia "Preparar o hotel" e esta tela leem a mesma casa: cada leitura daqui vai para o guia (a
 * caixa do alto some quando a primeira acomodação nasce), e cada gravação do guia faz esta tela
 * reler. Com a casa pronta, o guia continua à mão no botão do alto, para criar outro grupo de
 * acomodações de uma vez.
 */
const guia = useGuiaDoHotel()
const { porMontar, podeConfigurar } = guia
watch(guia.revisao, () => void carregar())

/** Cada leitura tem o seu número: só a mais nova entra na tela. */
let leitura = 0

async function carregar() {
  const minha = ++leitura
  carregando.value = true
  erro.value = ''
  try {
    const lida = await lerCasa(parceiroQuery())
    if (minha !== leitura) return
    casa.value = lida
    guia.receber(lida)
  } catch (err) {
    if (minha === leitura) erro.value = lerErroDoCadastro(err, t('casaDoHotel.erro')).mensagem
  } finally {
    if (minha === leitura) carregando.value = false
  }
}

/**
 * Uma aba mudou a casa: a resposta da API entra na hora (com as contagens e os nomes que dependem
 * das acomodações refeitos) e a casa é relida por trás, sem esqueleto.
 */
function aoMudar(mudanca?: MudancaDaCasa) {
  if (mudanca && casa.value) {
    casa.value = arrumarCasa(mudanca(casa.value))
    guia.receber(casa.value)
  }
  void carregar()
}

onMounted(() => {
  void carregar()
  void questionario.carregar()
  void termos.carregar()
})

const resumo = computed(() => {
  if (!casa.value || vista.value !== 'acomodacoes') return ''
  const todas = casa.value.acomodacoes
  const paradas = todas.filter((a) => !a.ativa).length
  const ocupadas = todas.filter((a) => a.ativa && a.ocupadaAgora).length
  return [
    t('casaDoHotel.resumo.acomodacoes', { total: todas.length }, todas.length),
    ocupadas ? t('casaDoHotel.resumo.ocupadas', { total: ocupadas }, ocupadas) : '',
    paradas ? t('casaDoHotel.resumo.paradas', { total: paradas }) : '',
  ]
    .filter(Boolean)
    .join(' · ')
})
</script>

<template>
  <UiPagina :titulo="t('casaDoHotel.titulo')" :resumo="resumo" icone="ph ph-building">
    <template v-if="podeConfigurar && casa && !porMontar" #acoes>
      <Button
        severity="secondary"
        outlined
        icon="ph ph-list-checks"
        :label="t('casaDoHotel.configurar.reabrir')"
        data-reabrir-guia
        @click="guia.abrir()"
      />
    </template>

    <div class="cd">
      <div class="cd__trilho">
        <SelectButton
          v-model="vista"
          :options="opcoes"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          :aria-label="t('casaDoHotel.vistas.rotulo')"
          class="cd__vistas"
        >
          <template #option="{ option }">
            <span class="cd__vista">
              <i :class="option.icone" aria-hidden="true" />
              <span>{{ option.rotulo }}</span>
            </span>
          </template>
        </SelectButton>
      </div>

      <!-- O questionário e os termos não dependem da leitura da casa. -->
      <QuestionarioDaCasa
        v-if="vista === 'questionario'"
        :questionario="questionario.estado.dados"
        :fase="questionario.estado.fase"
        :erro="questionario.estado.erro"
        :pode-editar="editaCasa"
        @salvo="(novo) => (questionario.estado.dados = novo)"
        @tentar-de-novo="questionario.carregar()"
      />
      <TermosDaCasa
        v-else-if="vista === 'termos'"
        :termos="termos.estado.dados"
        :fase="termos.estado.fase"
        :erro="termos.estado.erro"
        :pode-editar="editaCasa"
        @salvo="(novos) => (termos.estado.dados = novos)"
        @tentar-de-novo="termos.carregar()"
      />

      <div v-else-if="carregando && !casa" class="cd__esqueleto" aria-busy="true">
        <Skeleton v-for="n in 3" :key="n" height="6rem" />
      </div>

      <div v-else-if="erro && !casa" class="ui-folha ui-vazio cd__falhou" role="alert">
        <p class="cd__erro">{{ erro }}</p>
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-arrow-clockwise"
          :label="t('casaDoHotel.tentarDeNovo')"
          @click="carregar"
        />
      </div>

      <template v-else-if="casa">
        <PlantaDaCasa
          v-if="vista === 'acomodacoes'"
          :casa="casa"
          :pode-editar="editaCasa"
          :pode-desativar="podeDesativar"
          @mudou="aoMudar"
        />
        <TiposDaCasa
          v-else-if="vista === 'tipos'"
          :casa="casa"
          :pode-editar="editaCasa"
          @mudou="aoMudar"
        />
        <TarifasDaCasa
          v-else-if="vista === 'tarifas'"
          :casa="casa"
          :pode-editar="editaCasa"
          @mudou="aoMudar"
        />
        <TemporadasDaCasa
          v-else-if="vista === 'temporadas'"
          :casa="casa"
          :pode-editar="editaCasa"
          @mudou="aoMudar"
        />
        <ServicosDaCasa
          v-else-if="vista === 'servicos'"
          :casa="casa"
          :pode-editar="editaCasa"
          @mudou="aoMudar"
        />
        <PoliticaDaCasa
          v-else-if="vista === 'politica'"
          :politica="casa.politica"
          :pode-editar="editaCasa"
          @salva="(nova) => aoMudar((c) => ({ ...c, politica: nova }))"
        />
        <ExigenciasDaCasa v-else :casa="casa" :pode-editar="editaCasa" @mudou="aoMudar" />
      </template>
    </div>

    <!-- Os avisos de todas as abas: ao lado da gaveta aberta, nunca por cima do X dela. -->
  </UiPagina>
</template>

<style scoped>
.cd {
  display: grid;
  gap: 20px;
}

/*
 * Nove abas numa linha: a barra mede a largura que a casa tem (não a janela, porque o menu abre e
 * fecha). Onde aperta (1280 com o menu aberto, 1024), o respiro de cada aba encolhe antes de a barra
 * quebrar; a quebra em duas linhas fica para o tablet em pé e para idioma de palavra comprida.
 */
.cd__trilho {
  display: flex;
  container-type: inline-size;
}

.cd__vistas {
  flex-wrap: wrap;
}

/* O ícone antes do nome, na cor do texto da opção (a escolhida fica branca com ele). */
.cd__vista {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  white-space: nowrap;
}

.cd__vista i {
  font-size: 17px;
}

/*
 * Com os ícones, as nove opções pedem ~1.170 px. Apertando, o respiro diminui primeiro; quando nem
 * assim cabem numa linha, os ícones saem e ficam os nomes (o trilho de antes dos ícones).
 */
@container (max-width: 1180px) {
  .cd__trilho .cd__vistas.p-selectbutton :deep(.p-togglebutton .p-togglebutton-content) {
    padding-inline: 8px;
  }

  .cd__vista {
    gap: 6px;
  }
}

@container (max-width: 1060px) {
  .cd__vista i {
    display: none;
  }
}

@container (max-width: 1000px) {
  .cd__trilho .cd__vistas.p-selectbutton :deep(.p-togglebutton .p-togglebutton-content) {
    padding-inline: 10px;
  }
}

@container (max-width: 900px) {
  .cd__trilho .cd__vistas.p-selectbutton {
    gap: 2px;
  }

  .cd__trilho .cd__vistas.p-selectbutton :deep(.p-togglebutton .p-togglebutton-content) {
    padding-inline: 8px;
  }
}

.cd__erro {
  margin: 0;
  color: var(--risco-tinta);
  font-size: 13.5px;
}

.cd__esqueleto {
  display: grid;
  gap: 16px;
}

.cd__falhou {
  display: grid;
  justify-items: start;
  gap: 12px;
}
</style>
