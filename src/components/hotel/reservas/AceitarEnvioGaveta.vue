<script setup lang="ts">
/**
 * Aceitar o comprovante que o responsável mandou (B1, 10/12/2026). A casa confere a data no
 * documento (o responsável informou uma; a validade conta a partir dela) e, se quiser, anota a
 * referência (lote, número). Aceito, o envio vira comprovante de verdade, com o documento, e a
 * reserva volta inteira da API.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import InputText from 'primevue/inputtext'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  aceitarEnvio,
  lerUrlDoEnvio,
  type EnvioParaConferir,
} from '@/service/parceiro/hotel-envios-service'
import type { ItemDaAdmissao, ReservaDetalhe } from '@/service/parceiro/hotel-reservas-service'
import { abrirAbaVazia, levarAoArquivo } from '@/utils/arquivo-assinado'

import { levarAoPrimeiroErro } from './levar-ao-campo'
import { useRotulosDasReservas } from './useRotulosDasReservas'

const props = defineProps<{
  envio: EnvioParaConferir | null
  item: ItemDaAdmissao | null
  animal: string
  /** A miniatura já carregada na linha (a URL assinada da foto). */
  previa: string
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ aceito: [reserva: ReservaDetalhe, texto: string]; jaRespondido: [] }>()

const { t } = useI18n()
const rotulos = useRotulosDasReservas()
const { parceiroQuery } = useParceiroPortal()

const apresentadoEm = ref<Date | null>(null)
const referencia = ref('')
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const formulario = ref<HTMLFormElement | null>(null)

const doTexto = (dia: string) => {
  const [ano, mes, d] = dia.slice(0, 10).split('-').map(Number)
  return new Date(ano!, mes! - 1, d!)
}
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

watch(aberta, (agora) => {
  if (!agora) return
  apresentadoEm.value = props.envio ? doTexto(props.envio.apresentadoEm) : null
  referencia.value = ''
  tentou.value = false
  erro.value = ''
})

const hoje = new Date()
const cincoAnos = new Date(hoje.getFullYear() - 5, hoje.getMonth(), hoje.getDate() + 1)

const titulo = computed(() =>
  props.item
    ? t('reservasDoHotel.envio.aceitarTitulo', {
        exigencia: rotulos.exigencia(props.item.kind),
        animal: props.animal,
      })
    : '',
)

async function abrir() {
  if (!props.envio) return
  const janela = abrirAbaVazia()
  try {
    levarAoArquivo(janela, (await lerUrlDoEnvio(props.envio.id, parceiroQuery())).url)
  } catch (err) {
    janela?.close()
    erro.value = lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem
  }
}

/** O erro da API fica no fim do formulário, logo acima do botão: rola até ele. */
async function mostrarErro() {
  await nextTick()
  formulario.value?.querySelector('.eg__erro')?.scrollIntoView?.({ block: 'nearest' })
}

async function aceitar() {
  tentou.value = true
  erro.value = ''
  if (!props.envio || !props.item) return
  if (!apresentadoEm.value) {
    await levarAoPrimeiroErro(formulario.value)
    return
  }
  salvando.value = true
  try {
    const nova = await aceitarEnvio(
      props.envio.id,
      {
        apresentadoEm: iso(apresentadoEm.value),
        ...(referencia.value.trim() ? { referencia: referencia.value.trim() } : {}),
      },
      parceiroQuery(),
    )
    const kind = props.item.kind
    const valeAte = nova.admissao
      .flatMap((a) => a.itens)
      .find((i) => i.kind === kind && i.comprovante)?.comprovante?.validoAte
    aberta.value = false
    emit(
      'aceito',
      nova,
      valeAte
        ? t('reservasDoHotel.envio.aceitoAte', {
            exigencia: rotulos.exigencia(kind),
            animal: props.animal,
            data: rotulos.dia(valeAte),
          })
        : t('reservasDoHotel.envio.aceito', {
            exigencia: rotulos.exigencia(kind),
            animal: props.animal,
          }),
    )
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    if (lido.codigo === 'ENVIO_JA_RESPONDIDO') {
      erro.value = t('reservasDoHotel.envio.jaRespondido')
      emit('jaRespondido')
    } else erro.value = lido.mensagem
    await mostrarErro()
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-seal-check">
    <form id="aceitar-envio" ref="formulario" class="eg" novalidate @submit.prevent="aceitar">
      <section v-if="envio" class="ae__envio">
        <Button
          type="button"
          text
          class="ae__previa"
          :aria-label="t('reservasDoHotel.envio.abrir')"
          @click="abrir"
        >
          <img v-if="envio.documento.tipo === 'FOTO' && previa" :src="previa" alt="" />
          <i
            v-else
            :class="envio.documento.tipo === 'PDF' ? 'ph ph-file-pdf' : 'ph ph-image-square'"
            aria-hidden="true"
          />
        </Button>
        <span class="ae__texto">
          <strong>{{ t('reservasDoHotel.envio.titulo') }}</strong>
          <span>{{
            [
              rotulos.quando(envio.enviadoEm),
              t(`reservasDoHotel.envio.canal.${envio.canal}`),
              envio.enviadoPorNome,
            ]
              .filter(Boolean)
              .join(' · ')
          }}</span>
          <span v-if="envio.observacao" class="ae__obs">“{{ envio.observacao }}”</span>
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-arrow-square-out"
            class="ae__abrir"
            :label="
              envio.documento.tipo === 'PDF'
                ? t('reservasDoHotel.envio.abrirPdf')
                : t('reservasDoHotel.envio.abrirFoto')
            "
            @click="abrir"
          />
        </span>
      </section>

      <section
        class="eg__secao"
        :class="{ 'ae__secao--erro': tentou && !apresentadoEm }"
        :data-campo-com-erro="tentou && !apresentadoEm ? '' : undefined"
      >
        <span id="ae-data" class="eg__rotulo">{{ t('reservasDoHotel.comprovante.data') }}</span>
        <DatePicker
          v-model="apresentadoEm"
          inline
          :min-date="cincoAnos"
          :max-date="hoje"
          aria-labelledby="ae-data"
          :disabled="salvando"
        />
        <small v-if="tentou && !apresentadoEm" class="eg__invalido" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          {{ t('reservasDoHotel.comprovante.faltaData') }}
        </small>
        <small v-else-if="envio" class="eg__dica">{{
          t('reservasDoHotel.envio.dataDica', { data: rotulos.dia(envio.apresentadoEm) })
        }}</small>
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="ae-ref">
          {{ t('reservasDoHotel.comprovante.referencia') }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </label>
        <InputText id="ae-ref" v-model="referencia" :disabled="salvando" />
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
        :label="t('cadastro.cancelar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="aceitar-envio"
        icon="ph ph-check"
        :label="t('reservasDoHotel.envio.aceitarConfirmar')"
        :loading="salvando"
        data-confirmar-aceite
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.ae__envio {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 14px;
  border-radius: 16px;
  background: var(--superficie-2);
}

.ae__previa.p-button {
  width: 88px;
  height: 88px;
  min-height: 88px;
  flex: none;
  justify-content: center;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--linha);
  border-radius: 12px;
  background: var(--superficie);
  color: var(--tinta-2);
  font-size: 34px;
}

.ae__previa img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.ae__texto {
  display: grid;
  min-width: 0;
  justify-items: start;
  gap: 3px;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.ae__texto strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 650;
}

.ae__obs {
  color: var(--tinta);
}

.ae__abrir {
  margin-top: 6px;
}

.ae__secao--erro :deep(.p-datepicker-panel) {
  border-color: var(--risco-tinta);
  box-shadow: 0 0 0 1px var(--risco-tinta);
}

.eg__invalido i {
  margin-inline-end: 4px;
  vertical-align: -2px;
}
</style>
