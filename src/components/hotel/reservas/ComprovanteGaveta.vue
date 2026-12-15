<script setup lang="ts">
/**
 * Registrar um comprovante de exigência (E7-02b, guia e7 30): a data da aplicação ou da emissão
 * (a validade a API calcula), a referência (lote, número) e, se houver, a foto (até 30 MB) ou o
 * PDF (até 8 MB), conferidos na escolha, antes de mandar. Numa exigência que bloqueia, o "visto no
 * balcão" sem arquivo não conta: a API recusa com
 * `COMPROVANTE_EXIGE_DOCUMENTO`, e a gaveta diz para anexar ou pedir a dispensa à gestão. O
 * comprovante é do animal: vale também para as próximas estadias.
 *
 * O que falta se diz no campo (teste do Luís, 10/12/2026: sem o dia escolhido, "Registrar" não
 * fazia nada e não avisava): a frase embaixo do campo, a borda do calendário em risco e a gaveta
 * rolando até o primeiro que falta, com o foco nele.
 *
 * A imagem que a API não consegue abrir (422 `IMAGEM_GRANDE_DEMAIS`, guia de upload de 01/12)
 * volta com a frase pronta: ela vai para o campo do arquivo, e a data, a referência e a observação
 * ficam.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import FileUpload from 'primevue/fileupload'
import InputText from 'primevue/inputtext'
import Textarea from 'primevue/textarea'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  DOCUMENTO_ACEITO,
  registrarComprovante,
  registrarComprovanteComDocumento,
  tetoQueODocumentoPassa,
  type ItemDaAdmissao,
} from '@/service/parceiro/hotel-reservas-service'
import { ehImagemGrandeDemais } from '@/service/parceiro/upload-de-imagem'

import { levarAoPrimeiroErro } from './levar-ao-campo'
import { useRotulosDasReservas } from './useRotulosDasReservas'

const props = defineProps<{
  reservaId: string
  pacienteId: string
  animal: string
  item: ItemDaAdmissao | null
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ registrado: [] }>()

const { t } = useI18n()
const rotulos = useRotulosDasReservas()
const { parceiroQuery } = useParceiroPortal()

const apresentadoEm = ref<Date | null>(null)
const referencia = ref('')
const observacao = ref('')
const arquivo = ref<File | null>(null)
const envio = ref<{ clear: () => void } | null>(null)
const tetoPassado = ref<'FOTO' | 'PDF' | null>(null)
/** A frase da API para a imagem que ela não consegue abrir, no campo do arquivo. */
const erroDoArquivo = ref('')
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const formulario = ref<HTMLFormElement | null>(null)

watch(aberta, (agora) => {
  if (!agora) return
  apresentadoEm.value = null
  referencia.value = ''
  observacao.value = ''
  arquivo.value = null
  envio.value?.clear()
  tetoPassado.value = null
  erroDoArquivo.value = ''
  tentou.value = false
  erro.value = ''
})

const hoje = new Date()
const cincoAnos = new Date(hoje.getFullYear() - 5, hoje.getMonth(), hoje.getDate() + 1)
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const exigeDocumento = computed(() => Boolean(props.item?.bloqueia))
const faltaData = computed(() => tentou.value && !apresentadoEm.value)
const faltaArquivo = computed(() => tentou.value && exigeDocumento.value && !arquivo.value)

/** O teto vai pelo tipo (foto 30 MB, PDF 8 MB): o que passa não fica escolhido. */
function escolher(evento: { files: File[] }) {
  const escolhido = evento.files[0] ?? null
  erroDoArquivo.value = ''
  tetoPassado.value = escolhido ? tetoQueODocumentoPassa(escolhido) : null
  if (tetoPassado.value) {
    arquivo.value = null
    envio.value?.clear()
    return
  }
  arquivo.value = escolhido
}

const dicaDoArquivo = computed(() => {
  if (erroDoArquivo.value) return erroDoArquivo.value
  if (tetoPassado.value === 'PDF') return t('reservasDoHotel.comprovante.pdfGrande')
  if (tetoPassado.value === 'FOTO') return t('reservasDoHotel.comprovante.fotoGrande')
  if (faltaArquivo.value) return t('reservasDoHotel.comprovante.faltaArquivo')
  return exigeDocumento.value
    ? t('reservasDoHotel.comprovante.exige')
    : t('reservasDoHotel.comprovante.arquivoDica')
})

async function registrar() {
  tentou.value = true
  erro.value = ''
  if (!props.item) return
  if (!apresentadoEm.value || (exigeDocumento.value && !arquivo.value)) {
    await levarAoPrimeiroErro(formulario.value)
    return
  }
  const corpo = {
    kind: props.item.kind,
    apresentadoEm: iso(apresentadoEm.value),
    pacienteId: props.pacienteId,
    ...(referencia.value.trim() ? { referencia: referencia.value.trim() } : {}),
    ...(observacao.value.trim() ? { observacao: observacao.value.trim() } : {}),
  }
  salvando.value = true
  try {
    if (arquivo.value)
      await registrarComprovanteComDocumento(props.reservaId, corpo, arquivo.value, parceiroQuery())
    else await registrarComprovante(props.reservaId, corpo, parceiroQuery())
    aberta.value = false
    emit('registrado')
  } catch (err) {
    if (ehImagemGrandeDemais(err)) {
      erroDoArquivo.value = err.message
      arquivo.value = null
      envio.value?.clear()
      await levarAoPrimeiroErro(formulario.value)
      return
    }
    erro.value = lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem
    await nextTick()
    formulario.value?.querySelector('.eg__erro')?.scrollIntoView?.({ block: 'nearest' })
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="
      item
        ? t('reservasDoHotel.comprovante.titulo', {
            exigencia: rotulos.exigencia(item.kind),
            animal,
          })
        : ''
    "
    icone="ph ph-file-arrow-up"
  >
    <form
      id="comprovante-da-reserva"
      ref="formulario"
      class="eg"
      novalidate
      @submit.prevent="registrar"
    >
      <section
        class="eg__secao"
        :class="{ 'cp__secao--erro': faltaData }"
        :data-campo-com-erro="faltaData ? '' : undefined"
      >
        <span id="cp-data" class="eg__rotulo">{{ t('reservasDoHotel.comprovante.data') }}</span>
        <DatePicker
          v-model="apresentadoEm"
          inline
          :min-date="cincoAnos"
          :max-date="hoje"
          aria-labelledby="cp-data"
          :aria-invalid="faltaData || undefined"
          :aria-describedby="faltaData ? 'cp-data-erro' : undefined"
          :disabled="salvando"
        />
        <small v-if="faltaData" id="cp-data-erro" class="eg__invalido" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          {{ t('reservasDoHotel.comprovante.faltaData') }}
        </small>
        <small v-else class="eg__dica">{{ t('reservasDoHotel.comprovante.dataDica') }}</small>
      </section>
      <section
        class="eg__secao"
        :class="{ 'cp__secao--erro': faltaArquivo || erroDoArquivo }"
        :data-campo-com-erro="faltaArquivo || erroDoArquivo ? '' : undefined"
      >
        <span class="eg__rotulo">
          {{ t('reservasDoHotel.comprovante.arquivo') }}
          <span v-if="!exigeDocumento" class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </span>
        <FileUpload
          ref="envio"
          mode="basic"
          :accept="DOCUMENTO_ACEITO"
          :choose-label="arquivo ? arquivo.name : t('reservasDoHotel.comprovante.escolher')"
          choose-icon="ph ph-paperclip"
          custom-upload
          :disabled="salvando"
          @select="escolher"
        />
        <small
          :class="erroDoArquivo || tetoPassado || faltaArquivo ? 'eg__invalido' : 'eg__dica'"
          :role="erroDoArquivo || tetoPassado || faltaArquivo ? 'alert' : undefined"
        >
          <i v-if="erroDoArquivo || faltaArquivo" class="ph ph-warning-circle" aria-hidden="true" />
          {{ dicaDoArquivo }}
        </small>
      </section>
      <section class="eg__secao">
        <label class="eg__rotulo" for="cp-ref">
          {{ t('reservasDoHotel.comprovante.referencia') }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </label>
        <InputText id="cp-ref" v-model="referencia" :disabled="salvando" />
      </section>
      <section class="eg__secao">
        <label class="eg__rotulo" for="cp-obs">
          {{ t('reservasDoHotel.nova.observacao') }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </label>
        <Textarea id="cp-obs" v-model="observacao" rows="2" auto-resize :disabled="salvando" />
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
        form="comprovante-da-reserva"
        icon="ph ph-check"
        :label="t('reservasDoHotel.comprovante.registrar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
/* O calendário e o botão de arquivo que faltam ganham a borda de risco, além da frase embaixo. */
.cp__secao--erro :deep(.p-datepicker-panel),
.cp__secao--erro :deep(.p-fileupload-choose-button) {
  border-color: var(--risco-tinta);
  box-shadow: 0 0 0 1px var(--risco-tinta);
}

.eg__invalido i {
  margin-inline-end: 4px;
  vertical-align: -2px;
}
</style>
