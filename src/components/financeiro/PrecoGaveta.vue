<script setup lang="ts">
/**
 * Um item da tabela de preços (PJ-XDDWZM): criar, editar o preço e desativar.
 *
 * - O tipo só se escolhe ao criar (o PATCH não muda tipo).
 * - Preço e custo em reais na tela, centavos no corpo; o custo é opcional.
 * - "Preço livre" deixa a recepção mudar o valor na conta (sem ele, o preço segue a tabela).
 * - Código repetido na clínica: `PRECO_CODIGO_DUPLICADO` marca o campo do código.
 * - Desativar não apaga: o item sai da lista de lançar na conta, e as contas antigas seguem com ele.
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import ToggleSwitch from 'primevue/toggleswitch'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import {
  centavosDeReais,
  lerErroDoFinanceiro,
  reaisDeCentavos,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  CODIGO_DO_ITEM_MAX,
  criarItemDePreco,
  editarItemDePreco,
  NOME_DO_ITEM_MAX,
  PRECO_MAX_CENTAVOS,
  TIPOS_DE_ITEM,
  UNIDADE_DO_ITEM_MAX,
  type EdicaoDoItemDePreco,
  type ItemDePreco,
  type TipoDeItem,
} from '@/service/parceiro/financeiro-service'

const props = withDefaults(defineProps<{ item?: ItemDePreco | null }>(), { item: null })
const emit = defineEmits<{ salvo: [item: ItemDePreco] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const { intl } = useDinheiro()

const edicao = computed(() => Boolean(props.item))

const tipo = ref<TipoDeItem>('SERVICO')
const nome = ref('')
const codigo = ref('')
const unidade = ref('')
const preco = ref<number | null>(null)
const custo = ref<number | null>(null)
const precoLivre = ref(false)

const tentou = ref(false)
const salvando = ref(false)
const mudandoSituacao = ref(false)
const erro = ref('')
const erroDoCodigo = ref('')

watch(aberta, (agora) => {
  if (!agora) return

  const item = props.item
  tipo.value = item?.tipo ?? 'SERVICO'
  nome.value = item?.nome ?? ''
  codigo.value = item?.codigo ?? ''
  unidade.value = item?.unidade ?? ''
  preco.value = reaisDeCentavos(item?.precoCentavos)
  custo.value = reaisDeCentavos(item?.custoCentavos ?? null)
  precoLivre.value = item?.precoLivre ?? false
  tentou.value = false
  erro.value = ''
  erroDoCodigo.value = ''
})

watch(codigo, () => {
  erroDoCodigo.value = ''
})

const opcoesDeTipo = computed(() =>
  TIPOS_DE_ITEM.map((valor) => ({ valor, rotulo: t(`financeiro.precos.tipos.${valor}`) })),
)

/** Só quem recebe o custo da API (quem gere preços) o vê e o edita. */
const temCusto = computed(() => !props.item || 'custoCentavos' in props.item)

const nomeInvalido = computed(() => tentou.value && !nome.value.trim())
const precoInvalido = computed(() => tentou.value && preco.value === null)

function erroDaApi(err: unknown) {
  const lido = lerErroDoFinanceiro(err, t('financeiro.precos.erroAoSalvar'))

  if (lido.codigo === 'PRECO_CODIGO_DUPLICADO') {
    erroDoCodigo.value = lido.mensagem
  } else {
    erro.value = lido.mensagem
  }
}

/** Só vai no PATCH o que mudou; texto vazio em código vira "sem código". */
function mudancas(item: ItemDePreco): EdicaoDoItemDePreco {
  const corpo: EdicaoDoItemDePreco = {}
  const novoNome = nome.value.trim()
  const novoCodigo = codigo.value.trim()
  const novaUnidade = unidade.value.trim()
  const novoPreco = centavosDeReais(preco.value)
  const novoCusto = centavosDeReais(custo.value)

  if (novoNome !== item.nome) corpo.nome = novoNome
  if (novoCodigo !== (item.codigo ?? '')) corpo.codigo = novoCodigo
  if (novaUnidade && novaUnidade !== item.unidade) corpo.unidade = novaUnidade
  if (novoPreco !== null && novoPreco !== item.precoCentavos) corpo.precoCentavos = novoPreco
  if (temCusto.value && novoCusto !== (item.custoCentavos ?? null) && novoCusto !== null) {
    corpo.custoCentavos = novoCusto
  }
  if (precoLivre.value !== item.precoLivre) corpo.precoLivre = precoLivre.value

  return corpo
}

async function salvar() {
  tentou.value = true
  erro.value = ''

  const precoCentavos = centavosDeReais(preco.value)
  if (!nome.value.trim() || precoCentavos === null || erroDoCodigo.value) return

  salvando.value = true

  try {
    let salvo: ItemDePreco

    if (props.item) {
      const corpo = mudancas(props.item)

      if (!Object.keys(corpo).length) {
        aberta.value = false
        return
      }

      salvo = await editarItemDePreco(props.item.id, corpo, parceiroQuery())
    } else {
      const custoCentavos = centavosDeReais(custo.value)

      salvo = await criarItemDePreco(
        {
          tipo: tipo.value,
          nome: nome.value.trim(),
          precoCentavos,
          precoLivre: precoLivre.value,
          ...(codigo.value.trim() ? { codigo: codigo.value.trim() } : {}),
          ...(unidade.value.trim() ? { unidade: unidade.value.trim() } : {}),
          ...(custoCentavos !== null ? { custoCentavos } : {}),
        },
        parceiroQuery(),
      )
    }

    toast.add({
      severity: 'success',
      summary: props.item ? t('financeiro.precos.salvo') : t('financeiro.precos.criado'),
      life: 3000,
    })
    emit('salvo', salvo)
    aberta.value = false
  } catch (err) {
    erroDaApi(err)
  } finally {
    salvando.value = false
  }
}

/** Desativar e reativar valem na hora, separados do "Salvar" dos campos. */
async function trocarSituacao() {
  const item = props.item
  if (!item) return

  erro.value = ''
  mudandoSituacao.value = true

  try {
    const salvo = await editarItemDePreco(item.id, { ativo: !item.ativo }, parceiroQuery())

    toast.add({
      severity: 'success',
      summary: salvo.ativo ? t('financeiro.precos.reativado') : t('financeiro.precos.desativado'),
      life: 3000,
    })
    emit('salvo', salvo)
    aberta.value = false
  } catch (err) {
    erroDaApi(err)
  } finally {
    mudandoSituacao.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="edicao ? t('financeiro.precos.editarTitulo') : t('financeiro.precos.novoTitulo')"
    icone="ph ph-tag"
  >
    <form id="item-de-preco" class="eg" novalidate @submit.prevent="salvar">
      <!-- O que é -->
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.precos.gaveta.oQueE') }}</h3>

        <div class="eg__secao">
          <label class="eg__rotulo" for="pg-tipo">{{ t('financeiro.precos.gaveta.tipo') }}</label>
          <p v-if="item" id="pg-tipo" class="pg__fixo">
            {{ t(`financeiro.precos.tipos.${item.tipo}`) }}
          </p>
          <Select
            v-else
            v-model="tipo"
            input-id="pg-tipo"
            :options="opcoesDeTipo"
            option-label="rotulo"
            option-value="valor"
            :disabled="salvando"
          />
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="pg-nome">{{ t('financeiro.precos.gaveta.nome') }}</label>
          <InputText
            id="pg-nome"
            v-model="nome"
            :maxlength="NOME_DO_ITEM_MAX"
            :invalid="nomeInvalido"
            :disabled="salvando"
            :placeholder="t('financeiro.precos.gaveta.nomeExemplo')"
          />
          <small v-if="nomeInvalido" class="eg__invalido">
            {{ t('financeiro.precos.gaveta.nomeObrigatorio') }}
          </small>
        </div>

        <div class="eg__linha">
          <div class="eg__secao">
            <label class="eg__rotulo" for="pg-codigo">
              {{ t('financeiro.precos.gaveta.codigo') }}
              <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
            </label>
            <InputText
              id="pg-codigo"
              v-model="codigo"
              :maxlength="CODIGO_DO_ITEM_MAX"
              :invalid="Boolean(erroDoCodigo)"
              :disabled="salvando"
              aria-describedby="pg-codigo-erro"
            />
          </div>
          <div class="eg__secao">
            <label class="eg__rotulo" for="pg-unidade">
              {{ t('financeiro.precos.gaveta.unidade') }}
              <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
            </label>
            <InputText
              id="pg-unidade"
              v-model="unidade"
              :maxlength="UNIDADE_DO_ITEM_MAX"
              :disabled="salvando"
              :placeholder="t('financeiro.precos.gaveta.unidadeExemplo')"
            />
          </div>
        </div>
        <small v-if="erroDoCodigo" id="pg-codigo-erro" class="eg__invalido" role="alert">
          {{ erroDoCodigo }}
        </small>
      </section>

      <!-- Quanto custa -->
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.precos.gaveta.valores') }}</h3>

        <div class="eg__linha">
          <div class="eg__secao">
            <label class="eg__rotulo" for="pg-preco">{{
              t('financeiro.precos.gaveta.preco')
            }}</label>
            <InputNumber
              v-model="preco"
              input-id="pg-preco"
              mode="currency"
              currency="BRL"
              :locale="intl()"
              :min="0"
              :max="PRECO_MAX_CENTAVOS / 100"
              :invalid="precoInvalido"
              :disabled="salvando"
            />
          </div>
          <div v-if="temCusto" class="eg__secao">
            <label class="eg__rotulo" for="pg-custo">
              {{ t('financeiro.precos.gaveta.custo') }}
              <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
            </label>
            <InputNumber
              v-model="custo"
              input-id="pg-custo"
              mode="currency"
              currency="BRL"
              :locale="intl()"
              :min="0"
              :max="PRECO_MAX_CENTAVOS / 100"
              :disabled="salvando"
            />
          </div>
        </div>
        <small v-if="precoInvalido" class="eg__invalido">
          {{ t('financeiro.precos.gaveta.precoObrigatorio') }}
        </small>
        <p v-if="temCusto" class="eg__dica">{{ t('financeiro.precos.gaveta.custoDica') }}</p>

        <div class="eg__chave">
          <span class="pg__chave-texto">
            <label class="eg__rotulo" for="pg-livre">
              {{ t('financeiro.precos.gaveta.precoLivre') }}
            </label>
            <span class="eg__dica">{{ t('financeiro.precos.gaveta.precoLivreDica') }}</span>
          </span>
          <ToggleSwitch v-model="precoLivre" input-id="pg-livre" :disabled="salvando" />
        </div>
      </section>

      <!-- Situação: desativar não apaga -->
      <section v-if="item" class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.precos.gaveta.situacao') }}</h3>
        <p class="eg__dica">
          {{
            item.ativo
              ? t('financeiro.precos.gaveta.desativarDica')
              : t('financeiro.precos.gaveta.reativarDica')
          }}
        </p>
        <div>
          <Button
            type="button"
            :severity="item.ativo ? 'danger' : 'secondary'"
            outlined
            :icon="item.ativo ? 'ph ph-prohibit' : 'ph ph-arrow-counter-clockwise'"
            :label="item.ativo ? t('financeiro.precos.desativar') : t('financeiro.precos.reativar')"
            :loading="mudandoSituacao"
            :disabled="salvando"
            @click="trocarSituacao"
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
        :disabled="salvando || mudandoSituacao"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="item-de-preco"
        icon="ph ph-check"
        :label="edicao ? t('financeiro.precos.salvar') : t('financeiro.precos.criar')"
        :loading="salvando"
        :disabled="mudandoSituacao"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.pg__fixo {
  margin: 0;
  padding: 0.55rem 0.75rem;
  border-radius: 0.6rem;
  background: var(--superficie-2);
  color: var(--tinta);
  font-weight: 600;
}

.pg__chave-texto {
  display: grid;
  gap: 0.2rem;
}
</style>
