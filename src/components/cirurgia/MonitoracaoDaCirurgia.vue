<script setup lang="ts">
/**
 * A monitoração da cirurgia (guia "Anestesia, fármacos e monitoração"; PJ-T5R6YP): pontos com FC,
 * FR, SpO2, temperatura, pressões e EtCO2, lançados pela enfermagem (`cirurgia.monitorar`, sem CRMV).
 *
 * - **Lançar é rápido:** os campos ficam no alto da lista; Enter grava e abre o próximo ponto com o
 *   horário de agora. Ao menos uma medida, cada uma na faixa que a API aceita.
 * - **A resposta é só o ponto e as versões:** a lista troca o item, sem reler a ficha (que pode
 *   passar de 1 MB).
 * - **Fora da faixa do catálogo** é marca neutra, não alarme (a API não decide por ninguém). O ponto
 *   anotado antes do início da anestesia grava com a marca dele.
 * - Grava e anula só no intraoperatório e na recuperação; nada se apaga (o anulado fica riscado).
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Menu from 'primevue/menu'
import { computed, nextTick, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import {
  anularPonto,
  FORA_DA_FAIXA_DO_CAMPO,
  MEDIDAS_DO_PONTO,
  NOTA_DO_PONTO_MAX,
  registrarPonto,
  type Cirurgia,
  type MedidaDoPonto,
  type NovoPonto,
  type Ponto,
  type PontoRegistrado,
} from '@/service/parceiro/cirurgia-service'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'

import AnularRegistroGaveta from './AnularRegistroGaveta.vue'
import {
  horaDoIso,
  isoDoQuando,
  medidasDoPonto,
  monitoracaoAberta,
  problemaDoPonto,
  quandoInvalido,
  type ModoDoQuando,
  type ValoresDoPonto,
} from './ficha-cirurgica'
import QuandoFoi from './QuandoFoi.vue'

const props = defineProps<{
  atendimentoId: string
  ficha: Cirurgia
  podeMonitorar: boolean
  somenteLeitura: boolean
}>()
const emit = defineEmits<{ ponto: [registro: PontoRegistrado] }>()

const { t } = useI18n()
const rotulos = useRotulosDoCadastro()
const { parceiroQuery } = useParceiroPortal()
const chaveador = criarChaveadorDeIdempotencia()

const aberta = computed(() => monitoracaoAberta(props.ficha))
const podeLancar = computed(() => props.podeMonitorar && !props.somenteLeitura && aberta.value)

/* ------------------------------------------------------------------------- o lançamento */

const valores = reactive<ValoresDoPonto>({})
const nota = ref('')
const modoQuando = ref<ModoDoQuando>('AGORA')
const hora = ref<Date | null>(null)
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const erroDoHorario = ref('')
/** O campo que a API recusou (`MONITORACAO_VALOR_INVALIDO` com `campo`). */
const campoRecusado = ref<string | null>(null)
const anuncio = ref('')
const formulario = ref<HTMLFormElement | null>(null)

const problema = computed(() => problemaDoPonto(valores))
const horarioInvalido = computed(() => quandoInvalido(modoQuando.value, hora.value))

const textoDoProblema = computed(() => {
  const p = problema.value
  if (!p) return ''
  if (p === 'VAZIO') return t('cirurgia.monitoracao.semMedida')
  const faixa = MEDIDAS_DO_PONTO.find((m) => m.campo === p)!
  return t('cirurgia.monitoracao.foraDoLimite', {
    medida: t(`cirurgia.monitoracao.nome.${p}`),
    min: faixa.min,
    max: faixa.max,
  })
})

const medidaInvalida = (campo: MedidaDoPonto) =>
  campoRecusado.value === campo ||
  (problema.value === campo && (tentou.value || valores[campo] != null))

function limpar() {
  for (const { campo } of MEDIDAS_DO_PONTO) valores[campo] = null
  nota.value = ''
  modoQuando.value = 'AGORA'
  hora.value = null
  tentou.value = false
  campoRecusado.value = null
}

async function gravar() {
  tentou.value = true
  erro.value = ''
  erroDoHorario.value = ''
  campoRecusado.value = null
  if (problema.value || horarioInvalido.value) return
  salvando.value = true
  const texto = nota.value.trim()
  const corpo: NovoPonto = {
    em: isoDoQuando(modoQuando.value, hora.value)!,
    ...medidasDoPonto(valores),
    ...(texto ? { nota: texto } : {}),
  }
  try {
    const registro = await registrarPonto(
      props.atendimentoId,
      corpo,
      chaveador.para({ ...corpo, em: undefined }),
      parceiroQuery(),
    )
    chaveador.concluir()
    emit('ponto', registro)
    anuncio.value = t('cirurgia.monitoracao.gravado', { hora: horaDoIso(registro.ponto.em) })
    limpar()
    // O campo desligado não recebe foco: religa antes de voltar para a FC.
    salvando.value = false
    await nextTick()
    formulario.value?.querySelector<HTMLInputElement>('#mc-frequenciaCardiaca')?.focus()
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cirurgia.monitoracao.erro'))
    const detalhes = err instanceof ApiError ? err.detalhes : {}
    if (lido.codigo === 'MONITORACAO_VALOR_INVALIDO' && typeof detalhes.campo === 'string') {
      campoRecusado.value = detalhes.campo
    }
    if (lido.codigo === 'CIRURGIA_HORARIO_INVALIDO') erroDoHorario.value = lido.mensagem
    else erro.value = lido.mensagem
  } finally {
    salvando.value = false
  }
}

/* ------------------------------------------------------------------------------ a lista */

/** O mais novo em cima: é onde a enfermagem olha ao lançar o seguinte. */
const pontos = computed(() => [...props.ficha.pontos].reverse())
const vivos = computed(() => props.ficha.pontos.filter((p) => !p.anuladoEm).length)

function valor(p: Ponto, campo: MedidaDoPonto, casas: number) {
  const v = p[campo]
  if (v === null) return ''
  return new Intl.NumberFormat(rotulos.intl(), {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  }).format(v)
}

const foraDaFaixa = (p: Ponto, campo: MedidaDoPonto) => {
  const codigo = FORA_DA_FAIXA_DO_CAMPO[campo]
  return Boolean(codigo && p.foraDaFaixa.includes(codigo))
}

/* ------------------------------------------------------------------------------ anular */

const anulando = ref<Ponto | null>(null)
const anularAberto = ref(false)
const menu = ref<InstanceType<typeof Menu> | null>(null)
const itensDoMenu = ref<{ label: string; icon: string; command: () => void }[]>([])

function abrirMenu(evento: Event, p: Ponto) {
  itensDoMenu.value = [
    {
      label: t('cirurgia.monitoracao.anular'),
      icon: 'ph ph-prohibit',
      command: () => {
        anulando.value = p
        anularAberto.value = true
      },
    },
  ]
  menu.value?.toggle(evento)
}

const descricaoDoAnulado = computed(() =>
  anulando.value
    ? t('cirurgia.monitoracao.descricaoDoPonto', { hora: horaDoIso(anulando.value.em) })
    : '',
)

function anular(motivo: string, chave: string) {
  return anularPonto(props.atendimentoId, anulando.value!.id, motivo, chave, parceiroQuery())
}
</script>

<template>
  <section class="ui-folha ui-cartao mc" aria-labelledby="mc-titulo">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-heartbeat" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="mc-titulo" class="ui-cartao__titulo">{{ t('cirurgia.monitoracao.titulo') }}</h2>
        <p class="ui-cartao__descricao">
          {{
            aberta || somenteLeitura
              ? t('cirurgia.monitoracao.descricao')
              : t('cirurgia.monitoracao.foraDaFase')
          }}
        </p>
      </span>
      <span v-if="ficha.pontos.length" class="mc__contagem ui-num">
        {{ t('cirurgia.monitoracao.contagem', { n: vivos }, vivos) }}
      </span>
    </header>

    <!-- O ponto novo: Enter grava e volta para a FC com o horário de agora. -->
    <form
      v-if="podeLancar"
      ref="formulario"
      class="mc__novo"
      novalidate
      :aria-label="t('cirurgia.monitoracao.novo')"
      @submit.prevent="gravar"
    >
      <div class="mc__medidas">
        <label
          v-for="m in MEDIDAS_DO_PONTO"
          :key="m.campo"
          class="mc__campo"
          :for="`mc-${m.campo}`"
        >
          <span class="mc__rotulo">
            {{ t(`cirurgia.monitoracao.sigla.${m.campo}`) }}
            <small>{{ t(`cirurgia.monitoracao.unidade.${m.campo}`) }}</small>
          </span>
          <InputNumber
            v-model="valores[m.campo]"
            :input-id="`mc-${m.campo}`"
            :min-fraction-digits="0"
            :max-fraction-digits="m.casas"
            :use-grouping="false"
            :aria-label="t(`cirurgia.monitoracao.nome.${m.campo}`)"
            :invalid="medidaInvalida(m.campo)"
            :disabled="salvando"
            fluid
          />
        </label>
      </div>
      <div class="mc__rodape">
        <QuandoFoi
          id="mc-quando"
          v-model:modo="modoQuando"
          v-model:hora="hora"
          class="mc__quando"
          :rotulo="t('cirurgia.monitoracao.hora')"
          :tentou="tentou"
          :erro="erroDoHorario"
          :disabled="salvando"
        />
        <label class="mc__campo mc__nota" for="mc-nota">
          <span class="mc__rotulo">
            {{ t('cirurgia.monitoracao.nota') }}
            <small>{{ t('cadastro.opcional') }}</small>
          </span>
          <InputText
            id="mc-nota"
            v-model="nota"
            :maxlength="NOTA_DO_PONTO_MAX"
            :disabled="salvando"
            fluid
          />
        </label>
        <Button
          type="submit"
          class="mc__gravar"
          icon="ph ph-plus"
          :label="t('cirurgia.monitoracao.gravar')"
          :loading="salvando"
        />
      </div>
      <p v-if="tentou && textoDoProblema" class="eg__erro mc__aviso" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ textoDoProblema }}</span>
      </p>
      <p v-else-if="erro" class="eg__erro mc__aviso" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
      <p class="mc__anuncio" aria-live="polite">{{ anuncio }}</p>
    </form>

    <div v-if="pontos.length" class="mc__rolagem">
      <table class="mc__tabela ui-num">
        <thead>
          <tr>
            <th scope="col">{{ t('cirurgia.monitoracao.hora') }}</th>
            <th v-for="m in MEDIDAS_DO_PONTO" :key="m.campo" scope="col" class="mc__coluna-valor">
              <abbr :title="t(`cirurgia.monitoracao.nome.${m.campo}`)">
                {{ t(`cirurgia.monitoracao.sigla.${m.campo}`) }}
              </abbr>
            </th>
            <th scope="col">{{ t('cirurgia.monitoracao.registro') }}</th>
            <th v-if="podeLancar" scope="col">
              <span class="sr-only">{{ t('cirurgia.mais') }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in pontos" :key="p.id" :class="{ 'mc__linha--anulada': p.anuladoEm }">
            <th scope="row" class="mc__hora">{{ horaDoIso(p.em) }}</th>
            <td
              v-for="m in MEDIDAS_DO_PONTO"
              :key="m.campo"
              class="mc__coluna-valor"
              :class="{ mc__fora: foraDaFaixa(p, m.campo) }"
              :title="foraDaFaixa(p, m.campo) ? t('cirurgia.monitoracao.foraDaFaixa') : undefined"
            >
              {{ valor(p, m.campo, m.casas) || '–' }}
              <span v-if="foraDaFaixa(p, m.campo)" class="sr-only">
                {{ t('cirurgia.monitoracao.foraDaFaixa') }}
              </span>
            </td>
            <td>
              <div class="mc__registro">
                <span>{{ p.registradoPorNome ?? t('cirurgia.alguem') }}</span>
                <small v-if="p.nota">{{ p.nota }}</small>
                <small v-if="p.foraDeOrdem">{{ t('cirurgia.monitoracao.foraDeOrdem') }}</small>
                <small v-if="p.anuladoEm">
                  {{ t('cirurgia.monitoracao.anulado', { motivo: p.motivoDaAnulacao ?? '' }) }}
                </small>
              </div>
            </td>
            <td v-if="podeLancar" class="mc__acao">
              <Button
                v-if="!p.anuladoEm"
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-dots-three"
                aria-haspopup="menu"
                :aria-label="t('cirurgia.monitoracao.acoes', { hora: horaDoIso(p.em) })"
                @click="abrirMenu($event, p)"
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="mc__vazio">{{ t('cirurgia.monitoracao.vazio') }}</p>

    <Menu ref="menu" :model="itensDoMenu" popup />
    <AnularRegistroGaveta
      v-model:visible="anularAberto"
      :titulo="t('cirurgia.monitoracao.anularTitulo')"
      :descricao="descricaoDoAnulado"
      :anular="anular"
      @anulou="emit('ponto', $event)"
    />
  </section>
</template>

<style scoped>
.mc__contagem {
  color: var(--tinta-2);
  font-size: 13px;
  white-space: nowrap;
}

/* ------------------------------------------------------------------------- o lançamento */

.mc__novo {
  display: grid;
  gap: 14px;
  padding: 16px 24px 18px;
  border-bottom: 1px solid var(--linha);
}

.mc__medidas {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(6.75rem, 1fr));
  gap: 10px 12px;
}

.mc__campo {
  display: grid;
  min-width: 0;
  gap: 4px;
}

.mc__rotulo {
  display: flex;
  align-items: baseline;
  gap: 6px;
  color: var(--tinta);
  font-size: 13px;
  font-weight: 600;
}

.mc__rotulo small {
  color: var(--tinta-2);
  font-size: 12px;
  font-weight: 400;
}

.mc__rodape {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px 16px;
}

.mc__quando {
  flex: none;
}

.mc__nota {
  flex: 1 1 14rem;
}

.mc__gravar {
  flex: none;
}

.mc__aviso {
  margin: 0;
}

.mc__anuncio {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

/* ------------------------------------------------------------------------------ a tabela */

.mc__rolagem {
  overflow-x: auto;
  scrollbar-width: thin;
}

.mc__tabela {
  width: 100%;
  border-collapse: collapse;
  font-size: 13.5px;
}

/* Respiro curto entre as colunas: as 11 cabem em 1024 sem esconder o menu do ponto. */
.mc__tabela th,
.mc__tabela td {
  padding: 10px 8px;
  border-bottom: 1px solid var(--linha);
  text-align: start;
  vertical-align: top;
}

.mc__tabela thead th {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
}

.mc__tabela thead abbr {
  text-decoration: none;
}

.mc__tabela tbody tr:last-child th,
.mc__tabela tbody tr:last-child td {
  border-bottom: 0;
}

.mc__tabela th:first-child,
.mc__tabela td:first-child {
  padding-inline-start: 24px;
}

.mc__tabela th:last-child,
.mc__tabela td:last-child {
  padding-inline-end: 24px;
}

.mc__hora {
  color: var(--tinta);
  font-weight: 700;
}

.mc__coluna-valor {
  color: var(--tinta);
  text-align: end;
  white-space: nowrap;
}

/* Fora da faixa do catálogo: marca neutra (sublinhado pontilhado), não alarme. */
.mc__fora {
  text-decoration: underline dotted var(--tinta-2);
  text-underline-offset: 4px;
}

.mc__registro {
  display: grid;
  gap: 2px;
  min-width: 8rem;
  color: var(--tinta-2);
}

.mc__registro small {
  font-size: 12.5px;
}

/* O botão (32 px) centrado na primeira linha de texto da linha. */
.mc__tabela .mc__acao {
  width: 1%;
  padding-block: 4px;
  text-align: end;
}

.mc__linha--anulada .mc__hora,
.mc__linha--anulada .mc__coluna-valor {
  color: var(--tinta-3);
  text-decoration: line-through;
}

.mc__vazio {
  margin: 0;
  padding: 14px 24px 18px;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
