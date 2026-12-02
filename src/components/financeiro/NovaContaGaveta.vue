<script setup lang="ts">
/**
 * Nova conta no balcão (PJ-R0S6GP, `POST /financeiro/comandas` com `origem: 'PDV'`).
 *
 * A recepção busca pelo nome do animal ou do responsável (a lista aparece ao clicar): escolher um
 * animal traz o cliente dele e marca o animal; os outros animais do mesmo cliente aparecem para
 * marcar também. Sem cliente é venda de balcão (a conta sem cliente não parcela no crediário nem
 * gera nota no nome de ninguém).
 */
import AutoComplete from 'primevue/autocomplete'
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import OpcaoDoPaciente from '@/components/cadastro/OpcaoDoPaciente.vue'
import { useListaAoClicar } from '@/components/cadastro/useListaAoClicar'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  abrirConta,
  OBSERVACAO_DA_CONTA_MAX,
  type ContaAberta,
} from '@/service/parceiro/financeiro-service'
import {
  listarPacientes,
  pacientesDoCliente,
  type PacienteDoCliente,
  type PacienteNaLista,
} from '@/service/parceiro/pacientes-service'

const emit = defineEmits<{ aberta: [conta: ContaAberta] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const rotulos = useRotulosDoCadastro()
const { parceiroQuery } = useParceiroPortal()

const busca = ref<PacienteNaLista | string | null>(null)
const sugestoes = ref<PacienteNaLista[]>([])
const semCliente = ref(false)
const animais = ref<PacienteDoCliente[]>([])
const marcados = ref<string[]>([])
const observacao = ref('')
const carregandoAnimais = ref(false)
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')

watch(aberta, (agora) => {
  if (!agora) return
  busca.value = null
  sugestoes.value = []
  semCliente.value = false
  animais.value = []
  marcados.value = []
  observacao.value = ''
  tentou.value = false
  erro.value = ''
})

const { campo: campoDaBusca, abrirLista } = useListaAoClicar()

async function buscar(evento: { query: string }) {
  try {
    sugestoes.value = (await listarPacientes({ q: evento.query, limit: 20 }, parceiroQuery())).itens
  } catch {
    sugestoes.value = []
  }
}

const escolhido = computed(() =>
  busca.value && typeof busca.value === 'object' ? busca.value : null,
)

/** Escolher um animal traz o cliente dele e os outros animais do mesmo cliente. */
watch(escolhido, async (paciente) => {
  animais.value = []
  marcados.value = paciente ? [paciente.id] : []
  if (!paciente) return

  carregandoAnimais.value = true
  try {
    const lista = await pacientesDoCliente(paciente.cliente.id, parceiroQuery())
    animais.value = lista.filter((a) => a.ativo !== false)
  } catch {
    animais.value = []
  } finally {
    carregandoAnimais.value = false
  }
})

watch(semCliente, (agora) => {
  if (agora) busca.value = null
})

function rotuloDoPaciente(item: PacienteNaLista) {
  return `${item.nome} · ${item.cliente.nome}`
}

const faltaCliente = computed(() => tentou.value && !semCliente.value && !escolhido.value)

async function abrir() {
  tentou.value = true
  erro.value = ''
  if (!semCliente.value && !escolhido.value) return

  salvando.value = true

  try {
    const resposta = await abrirConta(
      {
        origem: 'PDV',
        ...(escolhido.value && !semCliente.value
          ? { clienteId: escolhido.value.cliente.id, pacienteIds: marcados.value }
          : {}),
        ...(observacao.value.trim() ? { observacao: observacao.value.trim() } : {}),
      },
      parceiroQuery(),
    )

    toast.add({
      severity: 'success',
      summary: t('financeiro.contasDoCliente.aberta', { numero: resposta.comanda.numero }),
      life: 3000,
    })
    emit('aberta', resposta)
    aberta.value = false
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.contasDoCliente.erroAoAbrir')).mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.contasDoCliente.nova')"
    icone="ph ph-receipt"
    largura="32rem"
  >
    <form id="nova-conta" class="eg" novalidate @submit.prevent="abrir">
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.contasDoCliente.gaveta.paraQuem') }}</h3>

        <div v-if="!semCliente" class="eg__secao">
          <label class="eg__rotulo" for="nc-busca">{{
            t('financeiro.contasDoCliente.gaveta.cliente')
          }}</label>
          <AutoComplete
            ref="campoDaBusca"
            v-model="busca"
            input-id="nc-busca"
            :suggestions="sugestoes"
            :option-label="rotuloDoPaciente"
            :placeholder="t('financeiro.contasDoCliente.gaveta.buscar')"
            :invalid="faltaCliente"
            :disabled="salvando"
            force-selection
            autofocus
            @complete="buscar"
            @click="abrirLista"
            @keydown.down="abrirLista"
          >
            <template #option="{ option }">
              <OpcaoDoPaciente :paciente="option">
                <span class="nc__opcao">
                  <strong>{{ option.nome }}</strong>
                  <small>{{ rotulos.especie(option) }} · {{ option.cliente.nome }}</small>
                </span>
              </OpcaoDoPaciente>
            </template>
          </AutoComplete>
          <small v-if="faltaCliente" class="eg__invalido">
            {{ t('financeiro.contasDoCliente.gaveta.escolhaCliente') }}
          </small>
        </div>

        <div v-if="escolhido && !semCliente" class="eg__secao">
          <span id="nc-animais" class="eg__rotulo">
            {{
              t('financeiro.contasDoCliente.gaveta.animais', { cliente: escolhido.cliente.nome })
            }}
          </span>
          <p v-if="carregandoAnimais" class="eg__dica">{{ t('financeiro.carregando') }}</p>
          <ul v-else class="nc__animais" aria-labelledby="nc-animais">
            <li v-for="animal in animais" :key="animal.id">
              <label class="nc__animal">
                <Checkbox v-model="marcados" :value="animal.id" :disabled="salvando" />
                <span>
                  <strong>{{ animal.nome }}</strong>
                  <small>{{ rotulos.especie(animal) }}</small>
                </span>
              </label>
            </li>
          </ul>
        </div>

        <div class="eg__chave">
          <span class="nc__chave-texto">
            <label class="eg__rotulo" for="nc-sem-cliente">
              {{ t('financeiro.contasDoCliente.gaveta.semCliente') }}
            </label>
            <span class="eg__dica">{{
              t('financeiro.contasDoCliente.gaveta.semClienteDica')
            }}</span>
          </span>
          <ToggleSwitch v-model="semCliente" input-id="nc-sem-cliente" :disabled="salvando" />
        </div>
      </section>

      <section class="eg__grupo">
        <div class="eg__secao">
          <label class="eg__rotulo" for="nc-observacao">
            {{ t('financeiro.contasDoCliente.gaveta.observacao') }}
            <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
          </label>
          <Textarea
            id="nc-observacao"
            v-model="observacao"
            rows="2"
            auto-resize
            :maxlength="OBSERVACAO_DA_CONTA_MAX"
            :disabled="salvando"
          />
        </div>
      </section>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </form>

    <template #pe>
      <Button
        type="button"
        :label="t('cadastro.cancelar')"
        severity="secondary"
        outlined
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="nova-conta"
        icon="ph ph-receipt"
        :label="t('financeiro.contasDoCliente.gaveta.abrir')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.nc__opcao {
  display: grid;
}

.nc__opcao small {
  color: var(--tinta-3);
}

.nc__animais {
  display: grid;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.nc__animal {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.55rem 0.75rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
  cursor: pointer;
}

.nc__animal span {
  display: grid;
}

.nc__animal small {
  color: var(--tinta-3);
}

.nc__chave-texto {
  display: grid;
  gap: 0.2rem;
}
</style>
