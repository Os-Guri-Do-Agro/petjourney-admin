<script setup lang="ts">
/**
 * Um fornecedor (PJ-687N09, guia "contas a pagar, DRE e fluxo", "Fornecedores"): o nome, o CPF ou
 * CNPJ (opcional, com ou sem pontuação, e o CNPJ novo com letras), o telefone, o e-mail, a
 * categoria que a conta deste fornecedor já sugere e a observação.
 *
 * O mesmo documento de outro dá `FORNECEDOR_DUPLICADO` e a gaveta oferece abrir o que existe; o
 * dígito errado marca o campo. Na edição: desativar ou reativar, e apagar o que não tem conta ligada
 * (com conta, `FORNECEDOR_EM_USO` e a gaveta oferece desativar).
 */
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { documentoNaTela, telefoneDoFornecedorNaTela } from '@/components/financeiro/fornecedores'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  apagarFornecedor,
  criarFornecedor,
  DOCUMENTO_DO_FORNECEDOR_MAX,
  editarFornecedor,
  EMAIL_DO_FORNECEDOR_MAX,
  GRUPOS_DO_DRE,
  NOME_DO_FORNECEDOR_MAX,
  OBSERVACAO_DO_FORNECEDOR_MAX,
  TELEFONE_DO_FORNECEDOR_MAX,
  type Categoria,
  type EdicaoDoFornecedor,
  type Fornecedor,
} from '@/service/parceiro/financeiro-service'

const props = withDefaults(
  defineProps<{
    fornecedor?: Fornecedor | null
    /** O plano de contas (a categoria sugerida é de saída e ativa). */
    categorias?: Categoria[]
  }>(),
  { fornecedor: null, categorias: () => [] },
)
const emit = defineEmits<{
  salvo: [fornecedor: Fornecedor]
  apagado: [id: string]
  'abrir-existente': [id: string]
}>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()

const SEM_CATEGORIA = 'SEM_CATEGORIA'

const nome = ref('')
const documento = ref('')
const telefone = ref('')
const email = ref('')
const categoria = ref<string>(SEM_CATEGORIA)
const observacao = ref('')
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const campoComErro = ref<'nome' | 'documento' | 'telefone' | 'email' | ''>('')
const duplicadoId = ref<string | null>(null)
const emUso = ref(false)
const blocoEmUso = ref<HTMLElement | null>(null)

/* O "Apagar" recusado fica no fim da gaveta: ela rola até o aviso e o "Desativar". */
watch(emUso, async (agora) => {
  if (!agora) return
  await nextTick()
  blocoEmUso.value?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
})

function preencher() {
  const f = props.fornecedor
  nome.value = f?.nome ?? ''
  documento.value = documentoNaTela(f?.documento)
  telefone.value = telefoneDoFornecedorNaTela(f?.telefone)
  email.value = f?.email ?? ''
  categoria.value = f?.categoriaPadraoId ?? SEM_CATEGORIA
  observacao.value = f?.observacao ?? ''
  tentou.value = false
  limparErro()
}

function limparErro() {
  erro.value = ''
  campoComErro.value = ''
  duplicadoId.value = null
  emUso.value = false
}

watch(
  aberta,
  (agora) => {
    if (agora) preencher()
  },
  { immediate: true },
)
watch(
  () => props.fornecedor,
  () => {
    if (aberta.value) preencher()
  },
)

const edicao = computed(() => Boolean(props.fornecedor))
const faltaNome = computed(() => tentou.value && !nome.value.trim())

/** As categorias de saída ativas, por grupo do DRE (a de agora fica, mesmo desativada). */
const opcoesDeCategoria = computed(() => [
  {
    rotulo: '',
    itens: [{ valor: SEM_CATEGORIA, rotulo: t('financeiro.fornecedores.gaveta.semCategoria') }],
  },
  ...GRUPOS_DO_DRE.filter((grupo) => grupo !== 'RECEITA')
    .map((grupo) => ({
      rotulo: t(`financeiro.planoDeContas.grupos.${grupo}.titulo`),
      itens: props.categorias
        .filter((c) => c.grupo === grupo && (c.ativa || c.id === categoria.value))
        .map((c) => ({ valor: c.id, rotulo: c.nome })),
    }))
    .filter((grupo) => grupo.itens.length),
])

/** O que a API recebe: texto vazio vira `null` (no cadastro, fica de fora). */
function opcional(valor: string) {
  const limpo = valor.trim()
  return limpo ? limpo : null
}

function lerErro(err: unknown) {
  const lido = lerErroDoFinanceiro(err, t('financeiro.fornecedores.gaveta.erroAoSalvar'))
  erro.value = lido.mensagem
  if (lido.codigo === 'FORNECEDOR_DOCUMENTO_INVALIDO') campoComErro.value = 'documento'
  if (lido.codigo === 'FORNECEDOR_DUPLICADO') {
    campoComErro.value = 'documento'
    if (typeof lido.detalhes.fornecedorId === 'string')
      duplicadoId.value = lido.detalhes.fornecedorId
  }
  if (lido.codigo === 'FORNECEDOR_EM_USO') emUso.value = true
  /* A validação do telefone e do e-mail volta em inglês, pelo campo: a tela diz no idioma dela. */
  if (lido.status === 400 && !lido.codigo) {
    if (/telefone/i.test(lido.mensagem)) {
      campoComErro.value = 'telefone'
      erro.value = t('financeiro.fornecedores.gaveta.telefoneInvalido')
    } else if (/email/i.test(lido.mensagem)) {
      campoComErro.value = 'email'
      erro.value = t('financeiro.fornecedores.gaveta.emailInvalido')
    }
  }
}

async function salvar() {
  tentou.value = true
  limparErro()
  if (faltaNome.value) return

  salvando.value = true
  try {
    const dados = {
      nome: nome.value.trim(),
      documento: opcional(documento.value),
      telefone: opcional(telefone.value),
      email: opcional(email.value),
      categoriaPadraoId: categoria.value === SEM_CATEGORIA ? null : categoria.value,
      observacao: opcional(observacao.value),
    }
    let salvo: Fornecedor
    const atual = props.fornecedor
    if (atual) {
      const corpo: EdicaoDoFornecedor = {}
      if (dados.nome !== atual.nome) corpo.nome = dados.nome
      if (dados.documento !== (documentoNaTela(atual.documento) || null)) {
        corpo.documento = dados.documento
      }
      if (dados.telefone !== (telefoneDoFornecedorNaTela(atual.telefone) || null)) {
        corpo.telefone = dados.telefone
      }
      if (dados.email !== (atual.email ?? null)) corpo.email = dados.email
      if (dados.categoriaPadraoId !== (atual.categoriaPadraoId ?? null)) {
        corpo.categoriaPadraoId = dados.categoriaPadraoId
      }
      if (dados.observacao !== (atual.observacao ?? null)) corpo.observacao = dados.observacao
      if (!Object.keys(corpo).length) {
        aberta.value = false
        return
      }
      salvo = await editarFornecedor(atual.id, corpo, parceiroQuery())
    } else {
      salvo = await criarFornecedor(
        Object.fromEntries(Object.entries(dados).filter(([, v]) => v !== null)) as typeof dados,
        parceiroQuery(),
      )
    }
    toast.add({
      severity: 'success',
      summary: atual
        ? t('financeiro.fornecedores.gaveta.salvo')
        : t('financeiro.fornecedores.gaveta.criado'),
      life: 3000,
    })
    emit('salvo', salvo)
    aberta.value = false
  } catch (err) {
    lerErro(err)
  } finally {
    salvando.value = false
  }
}

async function trocarSituacao() {
  const atual = props.fornecedor
  if (!atual) return
  salvando.value = true
  limparErro()
  try {
    const salvo = await editarFornecedor(atual.id, { ativo: !atual.ativo }, parceiroQuery())
    toast.add({
      severity: 'success',
      summary: atual.ativo
        ? t('financeiro.fornecedores.gaveta.desativadoAviso')
        : t('financeiro.fornecedores.gaveta.reativadoAviso'),
      life: 3000,
    })
    emit('salvo', salvo)
    aberta.value = false
  } catch (err) {
    lerErro(err)
  } finally {
    salvando.value = false
  }
}

async function apagar() {
  const atual = props.fornecedor
  if (!atual) return
  salvando.value = true
  limparErro()
  try {
    await apagarFornecedor(atual.id, parceiroQuery())
    toast.add({
      severity: 'success',
      summary: t('financeiro.fornecedores.gaveta.apagado'),
      life: 3000,
    })
    emit('apagado', atual.id)
    aberta.value = false
  } catch (err) {
    lerErro(err)
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="
      edicao
        ? t('financeiro.fornecedores.gaveta.editarTitulo')
        : t('financeiro.fornecedores.gaveta.novoTitulo')
    "
    icone="ph ph-truck"
    largura="32rem"
  >
    <form id="fornecedor" class="eg" novalidate @submit.prevent="salvar">
      <section class="eg__grupo">
        <div class="eg__secao">
          <label class="eg__rotulo" for="forn-nome">{{
            t('financeiro.fornecedores.gaveta.nome')
          }}</label>
          <InputText
            id="forn-nome"
            v-model="nome"
            :maxlength="NOME_DO_FORNECEDOR_MAX"
            :placeholder="t('financeiro.fornecedores.gaveta.nomeExemplo')"
            :invalid="faltaNome"
            :disabled="salvando"
          />
          <small v-if="faltaNome" class="eg__invalido">{{
            t('financeiro.fornecedores.gaveta.nomeObrigatorio')
          }}</small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="forn-documento">{{
            t('financeiro.fornecedores.gaveta.documento')
          }}</label>
          <InputText
            id="forn-documento"
            v-model="documento"
            :maxlength="DOCUMENTO_DO_FORNECEDOR_MAX"
            :invalid="campoComErro === 'documento'"
            :disabled="salvando"
            autocomplete="off"
          />
          <template v-if="campoComErro === 'documento'">
            <small class="eg__invalido" role="alert">{{ erro }}</small>
            <div v-if="duplicadoId">
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-arrow-square-out"
                :label="t('financeiro.fornecedores.gaveta.abrirExistente')"
                data-abrir-existente
                @click="emit('abrir-existente', duplicadoId)"
              />
            </div>
          </template>
          <p v-else class="eg__dica">{{ t('financeiro.fornecedores.gaveta.documentoDica') }}</p>
        </div>
      </section>

      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.fornecedores.gaveta.contato') }}</h3>
        <div class="eg__secao">
          <label class="eg__rotulo" for="forn-telefone">{{
            t('financeiro.fornecedores.gaveta.telefone')
          }}</label>
          <InputText
            id="forn-telefone"
            v-model="telefone"
            type="tel"
            :maxlength="TELEFONE_DO_FORNECEDOR_MAX"
            :invalid="campoComErro === 'telefone'"
            :disabled="salvando"
          />
          <small v-if="campoComErro === 'telefone'" class="eg__invalido" role="alert">{{
            erro
          }}</small>
          <p v-else class="eg__dica">{{ t('financeiro.fornecedores.gaveta.telefoneDica') }}</p>
        </div>
        <div class="eg__secao">
          <label class="eg__rotulo" for="forn-email">{{
            t('financeiro.fornecedores.gaveta.email')
          }}</label>
          <InputText
            id="forn-email"
            v-model="email"
            type="email"
            :maxlength="EMAIL_DO_FORNECEDOR_MAX"
            :invalid="campoComErro === 'email'"
            :disabled="salvando"
          />
          <small v-if="campoComErro === 'email'" class="eg__invalido" role="alert">{{
            erro
          }}</small>
        </div>
      </section>

      <section class="eg__grupo">
        <div class="eg__secao">
          <label class="eg__rotulo" for="forn-categoria">{{
            t('financeiro.fornecedores.gaveta.categoria')
          }}</label>
          <Select
            v-model="categoria"
            input-id="forn-categoria"
            :options="opcoesDeCategoria"
            option-label="rotulo"
            option-value="valor"
            option-group-label="rotulo"
            option-group-children="itens"
            :disabled="salvando"
            data-campo-categoria
          />
          <p class="eg__dica">{{ t('financeiro.fornecedores.gaveta.categoriaDica') }}</p>
        </div>
        <div class="eg__secao">
          <label class="eg__rotulo" for="forn-observacao">{{
            t('financeiro.fornecedores.gaveta.observacao')
          }}</label>
          <Textarea
            id="forn-observacao"
            v-model="observacao"
            rows="2"
            auto-resize
            :maxlength="OBSERVACAO_DO_FORNECEDOR_MAX"
            :disabled="salvando"
          />
        </div>
      </section>

      <!-- Desativar e apagar: o que tem conta ligada não se apaga, só desativa. -->
      <section v-if="fornecedor" class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.precos.gaveta.situacao') }}</h3>
        <p class="eg__dica">
          {{
            fornecedor.ativo
              ? t('financeiro.fornecedores.gaveta.desativarDica')
              : t('financeiro.fornecedores.gaveta.reativarDica')
          }}
        </p>
        <div v-if="emUso" ref="blocoEmUso" class="fg__em-uso" role="alert" data-em-uso>
          <p class="eg__erro">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ erro }}</span>
          </p>
          <p class="eg__dica">{{ t('financeiro.fornecedores.gaveta.emUsoDica') }}</p>
        </div>
        <div class="fg__situacao">
          <Button
            type="button"
            :severity="fornecedor.ativo ? (emUso ? 'danger' : 'secondary') : 'secondary'"
            outlined
            :icon="fornecedor.ativo ? 'ph ph-prohibit' : 'ph ph-arrow-counter-clockwise'"
            :label="
              fornecedor.ativo
                ? t('financeiro.fornecedores.gaveta.desativar')
                : t('financeiro.fornecedores.gaveta.reativar')
            "
            :disabled="salvando"
            data-trocar-situacao
            @click="trocarSituacao"
          />
          <Button
            v-if="!emUso"
            type="button"
            severity="danger"
            outlined
            icon="ph ph-trash"
            :label="t('financeiro.fornecedores.gaveta.apagar')"
            :disabled="salvando"
            data-apagar
            @click="apagar"
          />
        </div>
      </section>

      <p v-if="erro && !campoComErro && !emUso" class="eg__erro" role="alert" data-erro-fornecedor>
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
        form="fornecedor"
        icon="ph ph-check"
        :label="
          edicao ? t('financeiro.precos.salvar') : t('financeiro.fornecedores.gaveta.cadastrar')
        "
        :loading="salvando"
        data-salvar-fornecedor
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.fg__em-uso {
  display: grid;
  gap: 0.35rem;
}

.fg__situacao {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
</style>
