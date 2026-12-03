/**
 * Abrir o recibo em PDF (PJ-SZUKG4): a aba abre vazia no toque (o bloqueio de pop-up barra a que
 * abre depois da rede), o PDF vem com o token (fetch, blob e `URL.createObjectURL`) e a aba recebe o
 * endereço do blob, de onde se imprime. A recusa da API vira um aviso, e a aba vazia fecha.
 */
import { useToast } from 'primevue/usetoast'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { abrirAbaVazia } from '@/utils/arquivo-assinado'

/** O endereço do blob vale enquanto a aba precisa dele: depois de um minuto, sai da memória. */
const VIDA_DO_ENDERECO_MS = 60_000

export function useAbrirRecibo() {
  const { t } = useI18n()
  const toast = useToast()
  const abrindo = ref<string | null>(null)

  async function abrirRecibo(chave: string, baixar: () => Promise<Blob>) {
    if (abrindo.value) return
    abrindo.value = chave
    const janela = abrirAbaVazia()

    try {
      const pdf = await baixar()
      const endereco = URL.createObjectURL(pdf)
      if (janela) janela.location.href = endereco
      else window.open(endereco, '_blank', 'noopener')
      setTimeout(() => URL.revokeObjectURL(endereco), VIDA_DO_ENDERECO_MS)
    } catch (err) {
      janela?.close()
      toast.add({
        severity: 'error',
        summary: lerErroDoFinanceiro(err, t('financeiro.recibo.erro')).mensagem,
        life: 6000,
      })
    } finally {
      abrindo.value = null
    }
  }

  return { abrindo, abrirRecibo }
}
