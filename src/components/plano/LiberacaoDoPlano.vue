<script setup lang="ts">
/**
 * "No app do responsável", na tela do plano (PJ-BHCK89; guia `plano-cronico.md`, "Plano", linhas
 * liberar e retirar). O responsável só vê o plano depois que o veterinário libera.
 *
 * - Liberado para o responsável de agora: quando e por quem, o nome que ele lê e "Retirar do app".
 * - Liberado para o responsável anterior (`valeParaOVinculoAtual: false`: o pet mudou de dono ou o
 *   cadastro foi mesclado): o app não vê mais, e a caixa pede para liberar de novo.
 * - Sem liberação: "Liberar ao responsável" (com o plano ativo ou pausado; o rascunho espera a
 *   ativação). Liberar e retirar pedem `resumo.liberar`; sem ela, a caixa só conta como está.
 */
import Button from 'primevue/button'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  liberadoAgora,
  planoVivo,
  retirarPlano,
  type PlanoDeAcompanhamento,
} from '@/service/parceiro/planos-service'

import LiberarPlanoGaveta from './LiberarPlanoGaveta.vue'
import { useRotulosDoPlano } from './useRotulosDoPlano'

const props = defineProps<{ plano: PlanoDeAcompanhamento; podeLiberar: boolean }>()
const emit = defineEmits<{
  feito: [plano: PlanoDeAcompanhamento, aviso: string]
  atualizado: [plano: PlanoDeAcompanhamento]
  conflito: [mensagem: string]
  erro: [mensagem: string]
}>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoPlano()

const liberando = ref(false)
const retirando = ref(false)

const valeAgora = computed(() => liberadoAgora(props.plano))
const deOutroResponsavel = computed(() => Boolean(props.plano.liberado) && !valeAgora.value)

/** Liberar vale com o plano ativo ou pausado: o rascunho espera a ativação, o encerrado não muda. */
const podeLiberarAgora = computed(
  () => props.podeLiberar && (props.plano.status === 'ATIVO' || props.plano.status === 'PAUSADO'),
)

const quando = computed(() => {
  const liberado = props.plano.liberado
  if (!liberado) return ''
  const dia = rotulos.diaDoInstante(liberado.em, props.plano.hoje)
  return liberado.porProfissionalNome
    ? t('planoCronico.liberacao.liberadoPor', { data: dia, nome: liberado.porProfissionalNome })
    : t('planoCronico.liberacao.liberadoEm', { data: dia })
})

const textoSemLiberacao = computed(() => {
  if (props.plano.status === 'RASCUNHO') return t('planoCronico.liberacao.rascunho')
  if (!planoVivo(props.plano.status)) return t('planoCronico.liberacao.encerradoSem')
  return t('planoCronico.liberacao.naoLiberado')
})

async function retirar() {
  retirando.value = true
  try {
    const novo = await retirarPlano(props.plano.id, props.plano.versao, parceiroQuery())
    emit('feito', novo, t('planoCronico.liberacao.retirado'))
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    if (lido.codigo === 'PLANO_ALTERADO' || lido.codigo === 'PLANO_NAO_LIBERADO') {
      emit('conflito', lido.mensagem)
      return
    }
    emit('erro', lido.mensagem)
  } finally {
    retirando.value = false
  }
}
</script>

<template>
  <section class="ui-folha ui-cartao" aria-labelledby="pl-app">
    <header class="ui-cartao__cabeca">
      <span class="ui-cartao__titulos">
        <h2 id="pl-app" class="ui-cartao__titulo">{{ t('planoCronico.liberacao.titulo') }}</h2>
      </span>
    </header>

    <div class="ui-cartao__corpo la">
      <!-- Liberado para quem é o responsável agora: o app lê o nome abaixo. -->
      <template v-if="valeAgora">
        <p class="la__linha">
          <i class="ph ph-device-mobile-camera la__icone" aria-hidden="true" />
          <span>{{ quando }}</span>
        </p>
        <p class="la__le">
          {{ t('planoCronico.liberacao.le') }}
          <strong>{{ plano.rotuloNoApp }}</strong>
        </p>
        <Button
          v-if="podeLiberar"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-eye-slash"
          :label="t('planoCronico.liberacao.retirar')"
          :loading="retirando"
          class="la__acao"
          @click="retirar"
        />
      </template>

      <!-- Liberado para o responsável anterior: o app de agora não vê. -->
      <template v-else-if="deOutroResponsavel">
        <p class="la__linha la__linha--aviso" role="status">
          <i class="ph ph-warning la__icone" aria-hidden="true" />
          <span>{{ t('planoCronico.liberacao.deOutro') }}</span>
        </p>
        <Button
          v-if="podeLiberarAgora"
          type="button"
          size="small"
          icon="ph ph-paper-plane-tilt"
          :label="t('planoCronico.liberacao.liberarDeNovo')"
          class="la__acao"
          @click="liberando = true"
        />
      </template>

      <template v-else>
        <p class="la__linha">
          <i class="ph ph-eye-closed la__icone" aria-hidden="true" />
          <span>{{ textoSemLiberacao }}</span>
        </p>
        <Button
          v-if="podeLiberarAgora"
          type="button"
          size="small"
          icon="ph ph-paper-plane-tilt"
          :label="t('planoCronico.liberacao.liberar')"
          class="la__acao"
          @click="liberando = true"
        />
      </template>
    </div>

    <LiberarPlanoGaveta
      v-if="podeLiberarAgora"
      v-model:visible="liberando"
      :plano="plano"
      @feito="(novo) => emit('feito', novo, t('planoCronico.liberacao.liberado'))"
      @atualizado="(novo) => emit('atualizado', novo)"
      @conflito="(mensagem) => emit('conflito', mensagem)"
    />
  </section>
</template>

<style scoped>
.la {
  display: grid;
  gap: 10px;
}

.la__linha {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin: 0;
  color: var(--p-text-color);
  line-height: 1.45;
}

.la__icone {
  flex: none;
  margin-top: 2px;
  font-size: 1.1rem;
  color: var(--p-text-muted-color);
}

.la__linha--aviso .la__icone {
  color: var(--atencao-tinta);
}

.la__le {
  margin: 0;
  color: var(--p-text-muted-color);
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.la__le strong {
  color: var(--p-text-color);
  font-weight: 600;
}

.la__acao {
  justify-self: start;
}
</style>
