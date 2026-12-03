<script setup lang="ts">
/**
 * Exportar as notas do mês para o contador (PJ-FNZJPP, guia "nota fiscal de serviço", seção 7:
 * `GET /fiscal/relatorio.csv?mes=AAAA-MM`). Só para quem lê o financeiro (quem monta decide).
 *
 * O mês se escolhe num calendário de meses (até o atual). O CSV vem com o token (link direto não
 * leva) e baixa como arquivo: as notas autorizadas e canceladas emitidas no mês, com o CPF ou CNPJ
 * completo do tomador, que é para o contador. Mês sem nota: o CSV vem só com o cabeçalho. Mais de
 * 5000 notas: a mensagem da API (`FINANCEIRO_LIMITE`).
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import { useToast } from 'primevue/usetoast'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { diaDaApi, lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { baixarRelatorioFiscal } from '@/service/parceiro/financeiro-fiscal-service'

const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

function inicioDoMes(data = new Date()) {
  return new Date(data.getFullYear(), data.getMonth(), 1)
}

const mes = ref<Date>(inicioDoMes())
const hoje = ref<Date>(inicioDoMes())
const baixando = ref(false)
const erro = ref('')

watch(aberta, (agora) => {
  if (!agora) return
  hoje.value = inicioDoMes()
  mes.value = inicioDoMes()
  erro.value = ''
})

watch(mes, () => {
  erro.value = ''
})

/** O mês da API: `AAAA-MM`. */
function mesDaApi(data: Date) {
  return diaDaApi(data).slice(0, 7)
}

/** O CSV baixa como arquivo, com o nome do mês. */
function salvar(arquivo: Blob, nome: string) {
  const url = URL.createObjectURL(arquivo)
  const link = document.createElement('a')
  link.href = url
  link.download = nome
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

async function exportar() {
  if (baixando.value) return
  baixando.value = true
  erro.value = ''
  const alvo = mesDaApi(mes.value)
  try {
    const arquivo = await baixarRelatorioFiscal(alvo, parceiroQuery())
    salvar(arquivo, `notas-fiscais-${alvo}.csv`)
    toast.add({
      severity: 'success',
      summary: t('financeiro.notas.exportar.feito', { mes: rotulos.mes(alvo) }),
      life: 3500,
    })
    aberta.value = false
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.notas.exportar.erro')).mensagem
  } finally {
    baixando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.notas.exportar.titulo')"
    icone="ph ph-file-csv"
    largura="28rem"
  >
    <form id="exportar-notas" class="eg" novalidate @submit.prevent="exportar">
      <p class="eg__dica">{{ t('financeiro.notas.exportar.dica') }}</p>

      <div class="eg__secao">
        <span id="en-mes" class="eg__rotulo">{{ t('financeiro.notas.exportar.mes') }}</span>
        <DatePicker
          v-model="mes"
          inline
          view="month"
          :max-date="hoje"
          aria-labelledby="en-mes"
          :disabled="baixando"
          class="exn__mes"
          data-mes
        />
        <p class="eg__dica" data-mes-escolhido>
          {{ t('financeiro.notas.exportar.escolhido', { mes: rotulos.mes(mesDaApi(mes)) }) }}
        </p>
      </div>

      <p class="exn__aviso">
        <i class="ph ph-identification-card" aria-hidden="true" />
        <span>{{ t('financeiro.notas.exportar.documentoCompleto') }}</span>
      </p>

      <p v-if="erro" class="eg__erro" role="alert" data-erro-exportar>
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
        :disabled="baixando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="exportar-notas"
        icon="ph ph-download-simple"
        :label="t('financeiro.notas.exportar.baixar')"
        :loading="baixando"
        data-baixar-csv
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.exn__mes {
  width: 100%;
}

.exn__aviso {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.65rem 0.85rem;
  border-radius: 0.8rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.9rem;
}

.exn__aviso i {
  margin-top: 2px;
}
</style>
