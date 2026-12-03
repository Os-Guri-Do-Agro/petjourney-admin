<script setup lang="ts">
/**
 * Mandar o recibo ao cliente (PJ-BOQJ7I, guia "Pix sem provedor e recibo", seção 6:
 * `POST /financeiro/comandas/:id/recibo/link` e `POST /financeiro/recebimentos/:id/recibo/link`).
 *
 * O link seguro abre o PDF sem login até o prazo (24 horas, 72, o padrão, ou 7 dias). Ele não se
 * desfaz depois de mandado: por isso o prazo curto e o aviso "Quem tiver o link vê o recibo até
 * {data}". Depois de gerar: "Copiar link" e "Mandar por WhatsApp" (para o celular do cadastro do
 * cliente, quando há; sem ele, o WhatsApp abre para escolher o contato).
 */
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import SelectButton from 'primevue/selectbutton'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  criarLinkDoReciboDaConta,
  criarLinkDoReciboDoPagamento,
  VALIDADE_PADRAO_DO_LINK,
  VALIDADES_DO_LINK,
  type ContaDoCliente,
  type LinkDoRecibo,
  type RecebimentoDaConta,
} from '@/service/parceiro/financeiro-service'
import { obterCliente, telefoneNaTela } from '@/service/parceiro/pacientes-service'

const props = defineProps<{
  /** O que a gaveta usa da conta (a parcela do crediário monta o mesmo a partir dela). */
  conta: Pick<ContaDoCliente, 'id' | 'numero' | 'clienteId' | 'clienteNome'>
  /** O pagamento cujo recibo vai; sem ele, o da conta inteira. */
  pagamento?: RecebimentoDaConta | null
}>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { store, parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const validade = ref<number>(VALIDADE_PADRAO_DO_LINK)
const link = ref<LinkDoRecibo | null>(null)
const gerando = ref(false)
const erro = ref('')
const telefone = ref<string | null>(null)

const opcoesDeValidade = computed(() =>
  VALIDADES_DO_LINK.map((horas) => ({
    valor: horas,
    rotulo: t(`financeiro.mandarRecibo.validades.h${horas}`),
  })),
)

watch(
  aberta,
  (agora) => {
    if (!agora) return
    validade.value = VALIDADE_PADRAO_DO_LINK
    link.value = null
    erro.value = ''
    void lerTelefone()
  },
  { immediate: true },
)

/** O celular do cadastro do cliente, para o WhatsApp ir direto (sem ele, abre para escolher). */
async function lerTelefone() {
  telefone.value = null
  if (!props.conta.clienteId) return
  try {
    const cliente = await obterCliente(props.conta.clienteId, parceiroQuery())
    telefone.value = cliente.telefone ?? null
  } catch {
    telefone.value = null
  }
}

async function gerar() {
  if (gerando.value) return
  gerando.value = true
  erro.value = ''

  try {
    link.value = props.pagamento
      ? await criarLinkDoReciboDoPagamento(props.pagamento.id, validade.value, parceiroQuery())
      : await criarLinkDoReciboDaConta(props.conta.id, validade.value, parceiroQuery())
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.mandarRecibo.erro')).mensagem
  } finally {
    gerando.value = false
  }
}

const ate = computed(() => (link.value ? rotulos.diaEHora(link.value.expiraEm) : ''))

/** O número no formato do wa.me: só dígitos, com o 55 do Brasil na frente. */
const numeroDoWhatsApp = computed(() => {
  const digitos = (telefone.value ?? '').replace(/\D/g, '')
  if (digitos.length < 10) return ''
  return digitos.startsWith('55') && digitos.length >= 12 ? digitos : `55${digitos}`
})

const frase = computed(() => {
  if (!link.value) return ''
  const nome = props.conta.clienteNome ? `${props.conta.clienteNome.split(' ')[0]}` : ''
  return t('financeiro.mandarRecibo.frase', {
    saudacao: nome
      ? t('financeiro.mandarRecibo.saudacaoComNome', { nome })
      : t('financeiro.mandarRecibo.saudacao'),
    clinica: store.parceiroNome,
    numero: props.conta.numero,
    url: link.value.url,
  })
})

function mandarPorWhatsApp() {
  const base = numeroDoWhatsApp.value ? `https://wa.me/${numeroDoWhatsApp.value}` : 'https://wa.me/'
  window.open(`${base}?text=${encodeURIComponent(frase.value)}`, '_blank', 'noopener')
}

async function copiar() {
  if (!link.value) return
  try {
    await navigator.clipboard.writeText(link.value.url)
    toast.add({ severity: 'success', summary: t('financeiro.mandarRecibo.copiado'), life: 2500 })
  } catch {
    toast.add({ severity: 'warn', summary: t('financeiro.mandarRecibo.naoCopiou'), life: 4000 })
  }
}

const doQue = computed(() =>
  props.pagamento
    ? t('financeiro.mandarRecibo.doPagamento', {
        forma: rotulos.forma(props.pagamento.forma),
        valor: reais(props.pagamento.valorCentavos),
      })
    : t('financeiro.mandarRecibo.daConta', { numero: props.conta.numero }),
)
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.mandarRecibo.titulo')"
    icone="ph ph-share-network"
  >
    <div class="eg">
      <p class="mr__do-que" data-do-que>
        <i class="ph ph-receipt" aria-hidden="true" />
        <span>{{ doQue }}</span>
      </p>

      <!-- Antes de gerar: o prazo. -->
      <template v-if="!link">
        <div class="eg__secao">
          <span id="mr-validade" class="eg__rotulo">{{
            t('financeiro.mandarRecibo.validade')
          }}</span>
          <SelectButton
            v-model="validade"
            :options="opcoesDeValidade"
            option-label="rotulo"
            option-value="valor"
            :allow-empty="false"
            aria-labelledby="mr-validade"
            :disabled="gerando"
          />
          <p class="eg__dica">{{ t('financeiro.mandarRecibo.validadeDica') }}</p>
        </div>
      </template>

      <!-- Depois: o link, copiar, WhatsApp e o aviso do prazo. -->
      <template v-else>
        <div class="eg__secao">
          <label class="eg__rotulo" for="mr-link">{{ t('financeiro.mandarRecibo.link') }}</label>
          <InputText
            id="mr-link"
            :model-value="link.url"
            readonly
            data-link
            @focus="($event.target as HTMLInputElement).select()"
          />
        </div>
        <p class="mr__aviso" role="status" data-aviso>
          <i class="ph ph-clock-countdown" aria-hidden="true" />
          <span>{{ t('financeiro.mandarRecibo.aviso', { data: ate }) }}</span>
        </p>
        <div class="mr__acoes">
          <Button
            type="button"
            severity="secondary"
            outlined
            icon="ph ph-copy"
            :label="t('financeiro.mandarRecibo.copiar')"
            data-copiar
            @click="copiar"
          />
          <Button
            type="button"
            icon="ph ph-whatsapp-logo"
            :label="t('financeiro.mandarRecibo.whatsapp')"
            data-whatsapp
            @click="mandarPorWhatsApp"
          />
        </div>
        <p class="eg__dica">
          {{
            numeroDoWhatsApp
              ? t('financeiro.mandarRecibo.paraOCelular', { telefone: telefoneNaTela(telefone) })
              : t('financeiro.mandarRecibo.semCelular')
          }}
        </p>
      </template>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </div>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="link ? t('financeiro.contaDaOrigem.fechar') : t('cadastro.cancelar')"
        @click="aberta = false"
      />
      <Button
        v-if="!link"
        type="button"
        icon="ph ph-link"
        :label="t('financeiro.mandarRecibo.gerar')"
        :loading="gerando"
        data-gerar
        @click="gerar"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.mr__do-que {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  padding: 0.75rem 1rem;
  border-radius: 0.85rem;
  background: var(--superficie-2);
  font-weight: 600;
}

.mr__aviso {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.65rem 0.85rem;
  border-radius: 0.85rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.9rem;
}

.mr__acoes {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
</style>
