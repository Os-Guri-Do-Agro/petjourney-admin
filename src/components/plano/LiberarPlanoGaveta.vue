<script setup lang="ts">
/**
 * Liberar o plano ao responsável (PJ-BHCK89; guia `plano-cronico.md`, "Plano", linha liberar).
 *
 * Antes de liberar, a gaveta mostra o que o responsável vai ler no app (`rotuloNoApp`), com o atalho
 * para trocar o nome. O nome do modelo e o diagnóstico nunca aparecem aqui como o que vai ao app.
 * Com o nome trocado, a gaveta grava o rótulo (`PATCH`) e libera com a versão nova.
 *
 * Sem o responsável ligado à clínica pelo app agora, a API recusa (409 `PLANO_SEM_VINCULO`): a frase
 * da API e o atalho para ligar o app na ficha. Outra pessoa mexeu antes (`PLANO_ALTERADO`,
 * `PLANO_ENCERRADO`): a gaveta fecha e a tela relê.
 */
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  editarPlano,
  liberarPlano,
  LIMITES_DO_PLANO,
  type PlanoDeAcompanhamento,
} from '@/service/parceiro/planos-service'

const props = defineProps<{ plano: PlanoDeAcompanhamento }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{
  feito: [plano: PlanoDeAcompanhamento]
  /** O nome foi gravado, mas a liberação não passou: a tela fica com a versão nova. */
  atualizado: [plano: PlanoDeAcompanhamento]
  conflito: [mensagem: string]
}>()

const { t } = useI18n()
const router = useRouter()
const { parceiroQuery } = useParceiroPortal()
const L = LIMITES_DO_PLANO

const editando = ref(false)
const rotulo = ref('')
const salvando = ref(false)
const erro = ref('')
const semVinculo = ref(false)

watch(aberta, (agora) => {
  if (!agora) return
  editando.value = false
  rotulo.value = props.plano.rotulo ?? ''
  erro.value = ''
  semVinculo.value = false
})

const padrao = computed(() => t('planoCronico.plano.titulo'))

/** O que o app mostra: o nome escrito agora, ou o padrão quando fica vazio. */
const vaiLer = computed(() =>
  editando.value ? rotulo.value.trim() || padrao.value : props.plano.rotuloNoApp,
)

const rotuloValido = computed(() => [...rotulo.value.trim()].length <= L.rotulo)

const ligarAoApp = computed(() => ({
  path: `/clinica/ficha/${props.plano.pacienteId}`,
  query: { ligar: 'app' },
}))

async function liberar() {
  erro.value = ''
  semVinculo.value = false
  if (editando.value && !rotuloValido.value) return

  salvando.value = true
  let versao = props.plano.versao
  try {
    const novo = rotulo.value.trim() || null
    if (editando.value && novo !== props.plano.rotulo) {
      const editado = await editarPlano(props.plano.id, { versao, rotulo: novo }, parceiroQuery())
      versao = editado.versao
      emit('atualizado', editado)
      editando.value = false
    }
    const plano = await liberarPlano(props.plano.id, versao, parceiroQuery())
    aberta.value = false
    emit('feito', plano)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    if (lido.codigo === 'PLANO_ALTERADO' || lido.codigo === 'PLANO_ENCERRADO') {
      aberta.value = false
      emit('conflito', lido.mensagem)
      return
    }
    semVinculo.value = lido.codigo === 'PLANO_SEM_VINCULO'
    erro.value = lido.mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('planoCronico.liberar.titulo')"
    icone="ph ph-paper-plane-tilt"
    largura="30rem"
  >
    <form id="liberar-plano" class="eg" novalidate @submit.prevent="liberar">
      <p class="eg__dica">{{ t('planoCronico.liberar.texto') }}</p>

      <section class="eg__secao">
        <span class="eg__rotulo">{{ t('planoCronico.liberar.vaiLer') }}</span>
        <p class="lp__nome" aria-live="polite">{{ vaiLer }}</p>
        <Button
          v-if="!editando"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-pencil-simple"
          :label="t('planoCronico.liberar.editarNome')"
          :disabled="salvando"
          class="lp__editar"
          @click="editando = true"
        />
        <template v-else>
          <label class="eg__rotulo" for="lp-rotulo">{{ t('planoCronico.novo.rotulo') }}</label>
          <InputText
            id="lp-rotulo"
            v-model="rotulo"
            :maxlength="L.rotulo"
            :placeholder="t('planoCronico.novo.rotuloExemplo')"
            :invalid="!rotuloValido"
            :disabled="salvando"
          />
          <small class="eg__dica">
            {{ t('planoCronico.novo.rotuloDica', { padrao }) }}
          </small>
        </template>
      </section>

      <div v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </div>
      <Button
        v-if="semVinculo"
        type="button"
        size="small"
        severity="secondary"
        outlined
        icon="ph ph-device-mobile"
        :label="t('planoCronico.liberar.ligarAoApp')"
        class="lp__ligar"
        @click="void router.push(ligarAoApp)"
      />
    </form>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('planoCronico.liberar.voltar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="liberar-plano"
        icon="ph ph-paper-plane-tilt"
        :label="t('planoCronico.liberar.confirmar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.lp__nome {
  margin: 0;
  padding: 12px 14px;
  border-radius: var(--raio-controle);
  background: var(--p-content-hover-background);
  color: var(--p-text-color);
  font-size: 1.05rem;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.lp__editar,
.lp__ligar {
  justify-self: start;
}
</style>
