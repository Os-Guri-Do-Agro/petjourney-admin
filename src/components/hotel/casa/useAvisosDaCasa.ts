/**
 * O aviso (toast) de toda ação da casa (teste do hotel, 1.1, 10/12/2026: "criar, editar e mudar
 * o estado do serviço sem aviso"): o que aconteceu, com o nome do que mudou ("Tosa saiu de
 * venda."), e no erro a frase da API.
 *
 * O aviso sai no aviso do portal (`UiAvisos`), que anda para o lado da gaveta aberta em vez de
 * ficar por cima do X dela. A gaveta só avisa depois de fechar (no
 * sucesso ela fecha), e o erro de dentro dela fica escrito nela mesma, ao lado do botão de salvar.
 */
import { useToast } from 'primevue/usetoast'
import { nextTick } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro, type ErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'

export function useAvisosDaCasa() {
  const toast = useToast()
  const { t } = useI18n()

  function avisar(resumo: string, detalhe?: string) {
    toast.add({
      severity: 'success',
      summary: resumo,
      detail: detalhe,
      life: 3500,
    })
  }

  /** O erro de uma ação feita na lista (fora de gaveta): a frase da API no aviso. */
  function avisarErro(err: unknown, generico = t('cadastro.erros.salvar')): ErroDoCadastro {
    const lido = lerErroDoCadastro(err, generico)
    toast.add({
      severity: 'error',
      summary: lido.mensagem,
      life: 7000,
    })
    return lido
  }

  return { avisar, avisarErro }
}

/**
 * Faltou um campo ao salvar: a gaveta rola até ele e o cursor entra nele (nunca "clico e nada
 * acontece"). Espera a tela desenhar o vermelho e o texto do campo antes.
 */
export async function irAoCampo(id: string | null | undefined) {
  if (!id) return
  await nextTick()
  const campo = document.getElementById(id)
  campo?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  campo?.focus()
}
