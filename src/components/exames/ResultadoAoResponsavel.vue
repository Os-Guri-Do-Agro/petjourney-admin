<script setup lang="ts">
/**
 * O resultado finalizado a caminho do responsável (PJ-9SZOMI; guia `exames-estruturados.md`,
 * "Estados" e "Códigos de erro"): quem finalizou, o contato com o responsável quando o resultado é
 * crítico e a liberação ao app.
 *
 * - Resultado crítico só vai ao app depois do contato registrado (canal, sem texto livre). O
 *   "Liberar" fica à vista mesmo antes: a API responde 409 `EXAME_CRITICO_SEM_CONTATO` e a tela
 *   pede o contato ali mesmo.
 * - A versão nova de uma retificação não herda a liberação: libera-se de novo (e, se crítica, com
 *   o contato de novo).
 * - Sem `prontuario.escrever` não registra contato; sem `resumo.liberar` não libera. Quem só lê vê o
 *   estado (a recepção, por exemplo).
 * - 409 `EXAME_RESULTADO_ALTERADO`: outra pessoa mexeu antes; quem usa este bloco relê.
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import { useToast } from 'primevue/usetoast'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { useFusoDaClinica } from '@/composables/useFusoDaClinica'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { invalidarPendenciasDoPortal } from '@/composables/usePendenciasDoPortal'
import { motivoDaRecusa, ROTA_DA_IDENTIDADE } from '@/composables/useSeloDeAssinatura'
import {
  CANAIS_DE_CONTATO,
  criticoSemContato,
  lerErroDoExame,
  liberarResultado,
  registrarContato,
  type CanalDoContato,
  type Resultado,
} from '@/service/parceiro/exames-service'
import { intlDe } from '@/utils/format/parede'

const props = defineProps<{
  resultado: Resultado
  podeContato: boolean
  podeLiberar: boolean
  /** Na tela do resultado, o retificado leva à versão nova; na gaveta, ela já está aberta. */
  linkDaVersaoNova?: boolean
}>()
const emit = defineEmits<{
  /** O contato ou a liberação gravou: a versão sobe e quem usa este bloco troca o resultado. */
  mudou: [resultado: Resultado]
  /** Outra pessoa mexeu antes (409): quem usa este bloco relê o resultado. */
  alterado: []
}>()

const { t, locale } = useI18n()
const toast = useToast()
const fuso = useFusoDaClinica()
const { parceiroQuery } = useParceiroPortal()

const canal = ref<CanalDoContato | null>(null)
const acao = ref<'contato' | 'liberar' | null>(null)
const erro = ref('')
const recusa = ref<ReturnType<typeof motivoDaRecusa>>(null)
/** O 409 do liberar: o bloco do crítico ganha a frase da API e o foco vai para o canal. */
const pediuContato = ref('')
const canalEl = ref<HTMLElement | null>(null)

watch(
  () => props.resultado.id,
  () => {
    canal.value = null
    erro.value = ''
    recusa.value = null
    pediuContato.value = ''
  },
)

function quando(instante: string | null) {
  if (!instante) return ''
  return new Intl.DateTimeFormat(intlDe(locale.value), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: fuso.value,
  }).format(new Date(instante))
}

const final = computed(() => props.resultado.status === 'FINAL')
const semContato = computed(() => criticoSemContato(props.resultado))

const assinatura = computed(() => {
  const r = props.resultado
  if (!r.finalizadoEm) return ''
  /* O registro chega como "21847-SP" ou já com a sigla ("CRMV-SP 12345"): a sigla entra uma vez. */
  const c = r.finalizadoPorCrmv?.trim()
  const crmv = c ? (/^CRMV/i.test(c) ? c : `CRMV ${c}`) : ''
  const quem = r.finalizadoPorNome
    ? crmv
      ? t('exames.final.porComCrmv', { nome: r.finalizadoPorNome, crmv })
      : r.finalizadoPorNome
    : ''
  return quem
    ? t('exames.final.finalizadoPor', { quem, quando: quando(r.finalizadoEm) })
    : t('exames.final.finalizadoEm', { quando: quando(r.finalizadoEm) })
})

const opcoesDeCanal = computed(() =>
  CANAIS_DE_CONTATO.map((valor) => ({ valor, rotulo: t(`exames.contato.canal.${valor}`) })),
)

function tratar(err: unknown, generico: string) {
  const motivo = motivoDaRecusa(err)
  if (motivo) {
    recusa.value = motivo
    return
  }
  const lido = lerErroDoExame(err, generico)
  switch (lido.codigo) {
    case 'EXAME_CRITICO_SEM_CONTATO':
      pediuContato.value = lido.mensagem
      void nextTick(() => canalEl.value?.querySelector<HTMLElement>('[role="radio"]')?.focus())
      break
    case 'EXAME_RESULTADO_ALTERADO':
    case 'EXAME_RESULTADO_IMUTAVEL':
    case 'EXAME_RESULTADO_NAO_FINAL':
      erro.value = lido.mensagem
      emit('alterado')
      break
    default:
      erro.value = lido.mensagem
  }
}

async function contato() {
  if (!canal.value || acao.value) return
  acao.value = 'contato'
  erro.value = ''
  recusa.value = null
  try {
    const novo = await registrarContato(
      props.resultado.id,
      { canal: canal.value, versao: props.resultado.versao },
      parceiroQuery(),
    )
    pediuContato.value = ''
    toast.add({ severity: 'success', summary: t('exames.contato.feito'), life: 3000 })
    invalidarPendenciasDoPortal()
    emit('mudou', novo)
  } catch (err) {
    tratar(err, t('exames.contato.erro'))
  } finally {
    acao.value = null
  }
}

async function liberar() {
  if (acao.value) return
  acao.value = 'liberar'
  erro.value = ''
  recusa.value = null
  pediuContato.value = ''
  try {
    const novo = await liberarResultado(
      props.resultado.id,
      { versao: props.resultado.versao },
      parceiroQuery(),
    )
    toast.add({ severity: 'success', summary: t('exames.liberar.feito'), life: 3000 })
    invalidarPendenciasDoPortal()
    emit('mudou', novo)
  } catch (err) {
    tratar(err, t('exames.liberar.erro'))
  } finally {
    acao.value = null
  }
}
</script>

<template>
  <div class="ar">
    <!-- O antigo de uma retificação: só para consulta. -->
    <p v-if="resultado.status === 'RETIFICADO'" class="eg__aviso" role="status">
      <i class="ph ph-clock-counter-clockwise" aria-hidden="true" />
      <span
        >{{ t('exames.final.retificado') }}
        <RouterLink
          v-if="linkDaVersaoNova && resultado.retificadoPorId"
          :to="`/clinica/resultados/${resultado.retificadoPorId}`"
          >{{ t('exames.final.abrirVersaoNova') }}</RouterLink
        ></span
      >
    </p>

    <!-- Quem finalizou e, na versão nova de uma retificação, o motivo: um bloco só. -->
    <div
      v-if="assinatura || (resultado.retificaId && resultado.motivoRetificacao)"
      class="ar__registro"
    >
      <p v-if="assinatura" class="ar__linha">
        <i class="ph ph-seal-check" aria-hidden="true" />
        <span>{{ assinatura }}</span>
      </p>
      <p v-if="resultado.retificaId && resultado.motivoRetificacao" class="ar__linha">
        <i class="ph ph-pencil-line" aria-hidden="true" />
        <span>{{ t('exames.final.retifica', { motivo: resultado.motivoRetificacao }) }}</span>
      </p>
    </div>

    <!-- Crítico: o contato com o responsável vem antes do app. -->
    <section
      v-if="resultado.temCritico"
      class="ar__critico"
      :class="{ 'ar__critico--aberto': semContato }"
      aria-labelledby="ar-critico"
      data-critico
    >
      <p id="ar-critico" class="ar__titulo">
        <i class="ph ph-warning-octagon" aria-hidden="true" />
        {{ t('exames.critico.titulo') }}
      </p>
      <template v-if="resultado.contatoRegistradoEm">
        <p class="ar__texto">
          {{
            t('exames.critico.comContato', {
              canal: resultado.contatoCanal
                ? t(`exames.contato.canal.${resultado.contatoCanal}`)
                : '',
              quando: quando(resultado.contatoRegistradoEm),
            })
          }}
        </p>
      </template>
      <template v-else-if="final">
        <!-- Depois do 409 do liberar, a frase da API ocupa o lugar da explicação. -->
        <p v-if="!pediuContato" class="ar__texto">{{ t('exames.critico.semContato') }}</p>
        <p v-else class="eg__erro" role="alert">
          <i class="ph ph-phone-call" aria-hidden="true" />
          <span>{{ pediuContato }}</span>
        </p>
        <div v-if="podeContato" ref="canalEl" class="ar__contato">
          <span id="ar-canal" class="eg__rotulo">{{ t('exames.contato.comoFalou') }}</span>
          <SelectButton
            v-model="canal"
            :options="opcoesDeCanal"
            option-label="rotulo"
            option-value="valor"
            aria-labelledby="ar-canal"
            :disabled="Boolean(acao)"
          />
          <Button
            type="button"
            size="small"
            icon="ph ph-check"
            :label="t('exames.contato.registrar')"
            :loading="acao === 'contato'"
            :disabled="!canal || acao === 'liberar'"
            data-registrar-contato
            @click="contato"
          />
        </div>
      </template>
    </section>

    <!-- A liberação ao app. -->
    <section v-if="final" class="ar__app" aria-labelledby="ar-app">
      <span id="ar-app" class="eg__rotulo">{{ t('exames.liberar.rotulo') }}</span>
      <p v-if="resultado.liberadoEm" class="ar__linha">
        <i class="ph ph-device-mobile" aria-hidden="true" />
        <span>{{ t('exames.liberar.noApp', { quando: quando(resultado.liberadoEm) }) }}</span>
      </p>
      <template v-else>
        <p class="ar__linha ar__linha--fraca">
          <i class="ph ph-device-mobile-slash" aria-hidden="true" />
          <span>{{
            resultado.retificaId ? t('exames.liberar.deNovo') : t('exames.liberar.aindaNao')
          }}</span>
        </p>
        <div v-if="podeLiberar" class="ar__liberar">
          <Button
            type="button"
            size="small"
            icon="ph ph-paper-plane-tilt"
            :label="t('exames.liberar.acao')"
            :loading="acao === 'liberar'"
            :disabled="acao === 'contato'"
            data-liberar
            @click="liberar"
          />
          <small class="eg__dica">{{ t('exames.liberar.dica') }}</small>
        </div>
      </template>
    </section>

    <p v-if="recusa" class="eg__erro" role="alert">
      <i class="ph ph-seal-warning" aria-hidden="true" />
      <span>{{ t(`atendimento.selo.${recusa}`) }}</span>
      <RouterLink v-if="recusa === 'SEM_IDENTIDADE'" :to="ROTA_DA_IDENTIDADE">{{
        t('atendimento.selo.verificar')
      }}</RouterLink>
    </p>
    <p v-if="erro" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>
  </div>
</template>

<style scoped>
/*
 * O ritmo (20/12/2026, "arrumar espaçamentos entre as seções"): 14 px entre os blocos (o registro de
 * quem finalizou, o crítico, o app), 6 px entre as linhas de um mesmo bloco. O app do responsável é
 * outro assunto e ganha o fio em cima, como os assuntos de um formulário; antes o subtítulo dele
 * ficava à mesma distância da linha de cima que as linhas entre si, e o botão e a nota, colados.
 */
.ar {
  display: grid;
  gap: 14px;
}

.ar__registro {
  display: grid;
  gap: 6px;
}

.ar a {
  color: var(--tinta);
  font-weight: 650;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.ar__linha {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 13.5px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.ar__linha i {
  flex: none;
  margin-top: 1px;
  color: var(--tinta-2);
  font-size: 16px;
}

.ar__linha--fraca {
  color: var(--tinta-2);
}

/* O crítico: o fio à esquerda diz a gravidade; o fundo só enquanto falta o contato. */
.ar__critico {
  display: grid;
  gap: 8px;
  padding: 12px 14px;
  border-inline-start: 3px solid var(--risco-tinta);
  border-radius: 10px;
}

.ar__critico--aberto {
  background: color-mix(in oklab, var(--risco-fundo) 45%, transparent);
}

.ar__titulo {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--risco-tinta);
  font-size: 14px;
  font-weight: 650;
}

.ar__titulo i {
  font-size: 17px;
}

.ar__texto {
  margin: 0;
  color: var(--tinta);
  font-size: 13.5px;
  line-height: 1.45;
}

.ar__contato {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.ar__contato .eg__rotulo {
  flex-basis: 100%;
}

.ar__app {
  display: grid;
  gap: 6px;
}

/* Depois de outro bloco, o fio separa o app do que veio antes. */
.ar__app:not(:first-child) {
  padding-top: 14px;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.ar__liberar {
  display: grid;
  justify-items: start;
  gap: 8px;
  margin-top: 6px;
}
</style>
