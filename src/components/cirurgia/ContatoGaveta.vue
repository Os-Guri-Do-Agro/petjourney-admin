<script setup lang="ts">
/**
 * Registrar um contato com o responsável (guia "Contato com o responsável"; PJ-T5R6YP): uma linha
 * por conversa, com o motivo, o canal e uma nota interna. A hora é a do servidor.
 *
 * - **O motivo decide o que destrava:** só "intercorrência grave" destrava a grave; "outro assunto"
 *   nunca destrava. Aberta pelo aviso da grave, a gaveta já vem com o motivo certo.
 * - **A versão que a tela viu:** vai a `versaoDoRegistro` da ficha na tela. Se alguém gravou depois
 *   (uma grave no tablet da anestesia), a API recusa (409 `CIRURGIA_ALTERADA`): a ficha é relida, a
 *   tela mostra o que mudou e a pessoa registra de novo.
 */
import Button from 'primevue/button'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  CANAIS_DO_CONTATO,
  MOTIVOS_DO_CONTATO,
  NOTA_DO_CONTATO_MAX,
  registrarContato,
  type CanalDoContato,
  type Cirurgia,
  type MotivoDoContato,
  type NovoContato,
} from '@/service/parceiro/cirurgia-service'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'

import { tamanho } from './ficha-cirurgica'

const props = defineProps<{
  atendimentoId: string
  ficha: Cirurgia
  /** O motivo já escolhido (o aviso da grave abre com `INTERCORRENCIA_GRAVE`). */
  motivoInicial: MotivoDoContato | null
  tratarAlterada: (err: unknown) => Promise<boolean>
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ gravou: [ficha: Cirurgia] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const chaveador = criarChaveadorDeIdempotencia()

const motivo = ref<MotivoDoContato | null>(null)
const canal = ref<CanalDoContato>('TELEFONE')
const nota = ref('')
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const alterada = ref(false)

watch(aberta, (agora) => {
  if (!agora) return
  motivo.value = props.motivoInicial
  canal.value = 'TELEFONE'
  nota.value = ''
  tentou.value = false
  erro.value = ''
  alterada.value = false
  chaveador.concluir()
})

const opcoesDeMotivo = computed(() =>
  MOTIVOS_DO_CONTATO.map((valor) => ({ valor, rotulo: t(`cirurgia.contato.motivo.${valor}`) })),
)
const opcoesDeCanal = computed(() =>
  CANAIS_DO_CONTATO.map((valor) => ({ valor, rotulo: t(`cirurgia.contato.canal.${valor}`) })),
)

async function registrar() {
  tentou.value = true
  erro.value = ''
  if (!motivo.value) return
  salvando.value = true
  const texto = nota.value.trim()
  const corpo: NovoContato = {
    versaoDoRegistro: props.ficha.versaoDoRegistro,
    motivo: motivo.value,
    canal: canal.value,
    ...(texto ? { nota: texto } : {}),
  }
  try {
    const nova = await registrarContato(
      props.atendimentoId,
      corpo,
      chaveador.para(corpo),
      parceiroQuery(),
    )
    chaveador.concluir()
    aberta.value = false
    emit('gravou', nova)
  } catch (err) {
    if (await props.tratarAlterada(err)) {
      alterada.value = true
      return
    }
    erro.value = lerErroDoCadastro(err, t('cirurgia.contato.gaveta.erro')).mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('cirurgia.contato.gaveta.titulo')"
    icone="ph ph-chat-circle-text"
    largura="32rem"
  >
    <form id="cirurgia-contato" class="eg" novalidate @submit.prevent="registrar">
      <p v-if="alterada" class="eg__aviso" role="alert">
        <i class="ph ph-arrows-clockwise" aria-hidden="true" />
        <span>{{ t('cirurgia.contato.gaveta.alterada') }}</span>
      </p>

      <section class="eg__secao">
        <label class="eg__rotulo" for="ct-motivo">{{ t('cirurgia.contato.gaveta.motivo') }}</label>
        <Select
          v-model="motivo"
          input-id="ct-motivo"
          :options="opcoesDeMotivo"
          option-label="rotulo"
          option-value="valor"
          :placeholder="t('cirurgia.anestesia.gaveta.escolher')"
          :invalid="tentou && !motivo"
          :disabled="salvando"
        />
        <small v-if="motivo === 'OUTRO'" class="eg__dica">
          {{ t('cirurgia.contato.gaveta.outroNaoDestrava') }}
        </small>
      </section>

      <section class="eg__secao">
        <span id="ct-canal-rotulo" class="eg__rotulo">{{
          t('cirurgia.contato.gaveta.canal')
        }}</span>
        <SelectButton
          v-model="canal"
          :options="opcoesDeCanal"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          aria-labelledby="ct-canal-rotulo"
          :disabled="salvando"
        />
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="ct-nota">
          {{ t('cirurgia.contato.gaveta.nota') }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </label>
        <Textarea
          id="ct-nota"
          v-model="nota"
          rows="3"
          auto-resize
          :maxlength="NOTA_DO_CONTATO_MAX"
          :disabled="salvando"
        />
        <small class="eg__dica">
          {{
            t('cirurgia.contato.gaveta.notaDica', { n: tamanho(nota), max: NOTA_DO_CONTATO_MAX })
          }}
        </small>
      </section>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </form>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('cirurgia.cancelar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="cirurgia-contato"
        icon="ph ph-check"
        :label="t('cirurgia.contato.gaveta.registrar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>
