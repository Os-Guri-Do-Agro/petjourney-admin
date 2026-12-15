/**
 * "Ver PDF anulado" (ttl-nao-e-teto, PJ-V7KGUO): o documento anulado não abre mais por link, só pela
 * rota de arquivo da API. A lista da ficha e a da clínica abrem o mesmo visualizador
 * (`PdfPelaApiGaveta`), com o selo "Anulado em ..." e o motivo da anulação.
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  arquivoDoPdfDoDocumento,
  type Documento,
  type DocumentoDaClinica,
} from '@/service/parceiro/documentos-service'

type Anulavel = Pick<Documento | DocumentoDaClinica, 'id' | 'tipo' | 'anulacao'>

export function usePdfDoAnulado() {
  const { t } = useI18n()
  const rotulos = useRotulosDoCadastro()
  const { parceiroQuery } = useParceiroPortal()

  const aberto = ref(false)
  const alvo = ref<Anulavel | null>(null)

  /* Uma função por documento: trocar de linha com a gaveta aberta pede o arquivo do outro. */
  const baixar = computed(() => {
    const doc = alvo.value
    return doc ? () => arquivoDoPdfDoDocumento(doc.id, parceiroQuery()) : null
  })

  const titulo = computed(() => (alvo.value ? t(`documentos.tipo.${alvo.value.tipo}`) : ''))

  const quando = computed(() => {
    const anulacao = alvo.value?.anulacao
    if (!anulacao) return ''
    const dia = rotulos.data(anulacao.em)
    return anulacao.origem === 'ATENDIMENTO_ANULADO'
      ? t('documentos.pdfPelaApi.anuladoComOAtendimento', { dia })
      : t('documentos.pdfPelaApi.anuladoEm', { dia })
  })

  const motivo = computed(() => alvo.value?.anulacao?.motivo ?? null)

  function ver(item: Anulavel) {
    alvo.value = item
    aberto.value = true
  }

  return { aberto, alvo, baixar, titulo, quando, motivo, ver }
}
