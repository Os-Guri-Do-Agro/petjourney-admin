<script setup lang="ts">
/**
 * As respostas do responsável às perguntas da casa (spec B2) e o aceite dos termos (spec B3), como
 * chegam no pedido, na reserva e na estadia.
 *
 * - **Perguntas da casa:** cada pergunta com o texto do momento da resposta (a cópia que a API
 *   guarda) e a resposta: sim ou não com ícone, o número com a unidade ("3 vezes ao dia"), o texto
 *   livre, ou "Sem resposta" na opcional deixada em branco.
 * - **Termos da casa:** "Aceitou a versão 3 em 10 de dez., 14:02, pelo app", com "Ler esta versão",
 *   que abre o texto daquela versão numa gaveta (`VersaoDosTermosGaveta`, 40rem, por cima da
 *   gaveta do pedido sem mudar o recuo da página).
 *
 * Some inteiro quando não há resposta nem aceite (pedido antigo, reserva do balcão, API que ainda
 * não manda as chaves).
 *
 * Props:
 * - `respostas` (`RespostaDoPedido[] | null`, opcional): a chave `respostas` do pedido, da reserva
 *   ou da estadia.
 * - `termos` (`AceiteDosTermos | null`, opcional): a chave `termos` do pedido ou da reserva.
 * - `podeLerTermos` (`boolean`, padrão `true`): mostra "Ler esta versão" (a leitura usa a rota da
 *   casa, `hotel.ler`).
 *
 * Desenho: dois grupos com o título pequeno em caixa alta (o `eg__grupo` das gavetas). Numa
 * gaveta, entra direto no corpo dela; numa página, dentro da caixa do assunto (`ui-folha
 * ui-cartao`), sem caixa própria.
 */
import Button from 'primevue/button'
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'

import VersaoDosTermosGaveta from '@/components/hotel/termos/VersaoDosTermosGaveta.vue'
import type { RespostaDoPedido } from '@/service/parceiro/hotel-questionario-service'
import type { AceiteDosTermos } from '@/service/parceiro/hotel-termos-service'

import { useRotulosDoQuestionario } from './useRotulosDoQuestionario'

const props = withDefaults(
  defineProps<{
    respostas?: RespostaDoPedido[] | null
    termos?: AceiteDosTermos | null
    podeLerTermos?: boolean
  }>(),
  { respostas: null, termos: null, podeLerTermos: true },
)

const { t } = useI18n()
const rotulos = useRotulosDoQuestionario()

const lista = computed(() => props.respostas ?? [])
const temAlgo = computed(() => lista.value.length > 0 || Boolean(props.termos))

const semResposta = (r: RespostaDoPedido) => r.valor === null || r.valor === ''

const aceite = computed(() => {
  const termos = props.termos
  if (!termos) return ''
  return t('questionarioDoHotel.respostas.aceitou', {
    versao: termos.versao,
    quando: rotulos.quando(termos.aceitoEm),
    canal: t(`questionarioDoHotel.respostas.canal.${termos.canal}`),
  })
})

const lendo = ref(false)

/* Pode estar no pedido, na reserva e na estadia ao mesmo tempo: os títulos com id próprio. */
const id = useId()
</script>

<template>
  <div v-if="temAlgo" class="rp" data-respostas-do-pedido>
    <section v-if="lista.length" class="rp__grupo" :aria-labelledby="`${id}-perguntas`">
      <h3 :id="`${id}-perguntas`" class="rp__titulo">
        {{ t('questionarioDoHotel.respostas.titulo') }}
      </h3>
      <dl class="rp__lista">
        <div v-for="r in lista" :key="r.perguntaId" class="rp__item" data-resposta>
          <dt class="rp__pergunta">{{ r.texto }}</dt>
          <dd class="rp__resposta">
            <span v-if="semResposta(r)" class="rp__sem">{{
              t('questionarioDoHotel.respostas.semResposta')
            }}</span>
            <span v-else-if="typeof r.valor === 'boolean'" class="rp__sim-nao">
              <i
                :class="r.valor ? 'ph ph-check-circle rp__sim' : 'ph ph-x-circle rp__nao'"
                aria-hidden="true"
              />
              {{ rotulos.resposta(r) }}
            </span>
            <span v-else class="rp__valor">{{ rotulos.resposta(r) }}</span>
          </dd>
        </div>
      </dl>
    </section>

    <section v-if="termos" class="rp__grupo" :aria-labelledby="`${id}-termos`">
      <h3 :id="`${id}-termos`" class="rp__titulo">
        {{ t('questionarioDoHotel.respostas.termos') }}
      </h3>
      <p class="rp__aceite" data-aceite-dos-termos>
        <i class="ph ph-signature" aria-hidden="true" />
        <span>{{ aceite }}</span>
      </p>
      <Button
        v-if="podeLerTermos"
        type="button"
        size="small"
        severity="secondary"
        outlined
        icon="ph ph-book-open"
        :label="t('questionarioDoHotel.respostas.lerVersao')"
        class="rp__ler"
        data-ler-versao-aceita
        @click="lendo = true"
      />
      <VersaoDosTermosGaveta v-model:visible="lendo" :versao="termos.versao" />
    </section>
  </div>
</template>

<style scoped>
.rp {
  display: grid;
  gap: 22px;
}

.rp__grupo {
  display: grid;
  gap: 12px;
}

.rp__titulo {
  margin: 0;
  color: var(--tinta-2);
  font-family: var(--font-dados);
  font-size: 11.5px;
  font-weight: 650;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.rp__lista {
  display: grid;
  gap: 12px;
  margin: 0;
}

.rp__item {
  display: grid;
  gap: 2px;
  font-size: 14px;
  line-height: 1.45;
}

.rp__pergunta {
  color: var(--tinta-2);
}

.rp__resposta {
  margin: 0;
  color: var(--tinta);
  font-weight: 600;
}

.rp__valor {
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.rp__sim-nao {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.rp__sim-nao i {
  font-size: 16px;
}

.rp__sim {
  color: var(--ok-tinta);
}

.rp__nao {
  color: var(--tinta-2);
}

.rp__sem {
  color: var(--tinta-3, var(--tinta-2));
  font-weight: 500;
  font-style: italic;
}

.rp__aceite {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.45;
}

.rp__aceite i {
  margin-top: 2px;
  color: var(--tinta-2);
  font-size: 16px;
}

.rp__ler {
  justify-self: start;
}
</style>
