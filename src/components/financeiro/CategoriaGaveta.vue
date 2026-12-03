<script setup lang="ts">
/**
 * Uma categoria do plano de contas (PJ-H2SV2Y, guia "contas a pagar, DRE e fluxo", "Plano de
 * contas"): criar e editar o nome, o grupo do DRE e a categoria principal (um nível só), e
 * desativar ou reativar.
 *
 * A tela evita o que a API recusa: a categoria do sistema (cadeado) só muda o nome; a que tem
 * subcategoria não troca de grupo nem vira subcategoria, e com uma ativa não se desativa; a lista
 * de "Subcategoria de" só tem as principais ativas do mesmo grupo. O que só a API sabe chega como
 * erro: `CATEGORIA_DUPLICADA` marca o nome; `CATEGORIA_INVALIDA` com `EM_USO` (já usada numa conta)
 * diz por que o grupo não muda e oferece criar outra no grupo novo.
 */
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  criarCategoria,
  editarCategoria,
  GRUPOS_DO_DRE,
  NOME_DA_CATEGORIA_MAX,
  type Categoria,
  type CategoriaSalva,
  type EdicaoDaCategoria,
  type GrupoDoDre,
} from '@/service/parceiro/financeiro-service'

const props = withDefaults(
  defineProps<{
    /** A categoria que se edita; sem ela, uma nova. */
    categoria?: Categoria | null
    /** A nova já com o grupo (o "Adicionar" do grupo) ou a principal ("Subcategoria"). */
    inicio?: { grupo?: GrupoDoDre; paiId?: string | null } | null
    /** O plano inteiro: as principais para escolher e quem tem subcategoria. */
    categorias: Categoria[]
  }>(),
  { categoria: null, inicio: null },
)
const emit = defineEmits<{ salva: [categoria: CategoriaSalva] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()

/** Sem principal: a categoria fica no primeiro nível. */
const PRINCIPAL = 'PRINCIPAL'

/** A que se edita (vira nova no "Criar outra"). */
const editando = ref<Categoria | null>(null)
const nome = ref('')
const grupo = ref<GrupoDoDre | null>(null)
const pai = ref<string>(PRINCIPAL)
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const campoComErro = ref<'nome' | 'grupo' | 'pai' | ''>('')
/** O grupo que a categoria usada não pôde receber: "Criar outra" leva o nome para ele. */
const grupoRecusado = ref<GrupoDoDre | null>(null)
/** O porquê da recusa (a frase da API para `CATEGORIA_INVALIDA` é a mesma para todo motivo). */
const motivo = ref('')
const MOTIVOS = ['NIVEL', 'OUTRO_GRUPO', 'INATIVA', 'SISTEMA', 'TEM_SUBCATEGORIAS']

function preencher() {
  const c = props.categoria
  editando.value = c
  nome.value = c?.nome ?? ''
  grupo.value = c?.grupo ?? props.inicio?.grupo ?? null
  pai.value = (c ? c.paiId : props.inicio?.paiId) ?? PRINCIPAL
  tentou.value = false
  erro.value = ''
  campoComErro.value = ''
  grupoRecusado.value = null
  motivo.value = ''
}

watch(
  aberta,
  (agora) => {
    if (agora) preencher()
  },
  { immediate: true },
)
watch(
  () => [props.categoria, props.inicio],
  () => {
    if (aberta.value) preencher()
  },
)

const edicao = computed(() => Boolean(editando.value))
const doSistema = computed(() => Boolean(editando.value?.chaveSistema))
const subcategorias = computed(() =>
  editando.value ? props.categorias.filter((c) => c.paiId === editando.value!.id) : [],
)
const temSubcategoria = computed(() => subcategorias.value.length > 0)
const temSubcategoriaAtiva = computed(() => subcategorias.value.some((c) => c.ativa))
/** O grupo não muda na do sistema nem na que tem subcategoria. */
const grupoFixo = computed(() => doSistema.value || temSubcategoria.value)

const opcoesDeGrupo = computed(() =>
  GRUPOS_DO_DRE.map((valor) => ({
    valor,
    rotulo: t(`financeiro.planoDeContas.grupos.${valor}.titulo`),
  })),
)

/** As principais ativas do grupo escolhido (a própria fica de fora). */
const opcoesDePai = computed(() => [
  { valor: PRINCIPAL, rotulo: t('financeiro.planoDeContas.gaveta.principal') },
  ...props.categorias
    .filter(
      (c) =>
        !c.paiId &&
        c.grupo === grupo.value &&
        c.id !== editando.value?.id &&
        (c.ativa || c.id === pai.value),
    )
    .map((c) => ({ valor: c.id, rotulo: c.nome })),
])

/* Trocou de grupo: a principal escolhida é de outro grupo, então volta para o primeiro nível. */
watch(grupo, (agora) => {
  if (pai.value === PRINCIPAL) return
  const escolhida = props.categorias.find((c) => c.id === pai.value)
  if (escolhida && escolhida.grupo !== agora) pai.value = PRINCIPAL
})

const titulo = computed(() => {
  if (edicao.value) return t('financeiro.planoDeContas.gaveta.editarTitulo')
  return pai.value !== PRINCIPAL
    ? t('financeiro.planoDeContas.gaveta.novaSubTitulo')
    : t('financeiro.planoDeContas.gaveta.novaTitulo')
})

const faltaNome = computed(() => tentou.value && !nome.value.trim())
const faltaGrupo = computed(() => tentou.value && !grupo.value)
const paiEscolhido = () => (pai.value === PRINCIPAL ? null : pai.value)

function lerErro(err: unknown) {
  const lido = lerErroDoFinanceiro(err, t('financeiro.planoDeContas.gaveta.erroAoSalvar'))
  erro.value = lido.mensagem
  const reason = lido.reason || String(lido.detalhes.reason ?? '')
  if (lido.codigo === 'CATEGORIA_DUPLICADA') campoComErro.value = 'nome'
  if (lido.codigo === 'CATEGORIA_INVALIDA') {
    if (MOTIVOS.includes(reason)) motivo.value = t(`financeiro.planoDeContas.motivo.${reason}`)
    if (['NIVEL', 'OUTRO_GRUPO', 'INATIVA'].includes(reason)) campoComErro.value = 'pai'
    if (reason === 'EM_USO') {
      campoComErro.value = 'grupo'
      grupoRecusado.value = grupo.value
    }
  }
}

async function salvar() {
  tentou.value = true
  erro.value = ''
  campoComErro.value = ''
  grupoRecusado.value = null
  motivo.value = ''
  if (faltaNome.value || faltaGrupo.value || !grupo.value) return

  salvando.value = true
  try {
    let salva: CategoriaSalva
    const atual = editando.value
    if (atual) {
      const corpo: EdicaoDaCategoria = {}
      if (nome.value.trim() !== atual.nome) corpo.nome = nome.value.trim()
      if (!grupoFixo.value && grupo.value !== atual.grupo) corpo.grupo = grupo.value
      if (!temSubcategoria.value && paiEscolhido() !== atual.paiId) corpo.paiId = paiEscolhido()
      if (!Object.keys(corpo).length) {
        aberta.value = false
        return
      }
      salva = await editarCategoria(atual.id, corpo, parceiroQuery())
    } else {
      salva = await criarCategoria(
        {
          nome: nome.value.trim(),
          grupo: grupo.value,
          ...(paiEscolhido() ? { paiId: paiEscolhido() } : {}),
        },
        parceiroQuery(),
      )
    }
    toast.add({
      severity: 'success',
      summary: atual
        ? t('financeiro.planoDeContas.gaveta.salva')
        : t('financeiro.planoDeContas.gaveta.criada'),
      life: 3000,
    })
    emit('salva', salva)
    aberta.value = false
  } catch (err) {
    lerErro(err)
  } finally {
    salvando.value = false
  }
}

/** A categoria usada não troca de grupo: vira uma nova, com o mesmo nome, no grupo pedido. */
function criarOutra() {
  const destino = grupoRecusado.value
  editando.value = null
  pai.value = PRINCIPAL
  grupo.value = destino
  erro.value = ''
  campoComErro.value = ''
  grupoRecusado.value = null
  motivo.value = ''
  tentou.value = false
}

async function trocarSituacao() {
  const atual = editando.value
  if (!atual) return
  salvando.value = true
  erro.value = ''
  campoComErro.value = ''
  motivo.value = ''
  try {
    const salva = await editarCategoria(atual.id, { ativa: !atual.ativa }, parceiroQuery())
    toast.add({
      severity: 'success',
      summary: atual.ativa
        ? t('financeiro.planoDeContas.gaveta.desativadaAviso')
        : t('financeiro.planoDeContas.gaveta.reativadaAviso'),
      life: 3000,
    })
    emit('salva', salva)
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
    :titulo="titulo"
    icone="ph ph-tree-structure"
    largura="32rem"
  >
    <form id="categoria" class="eg" novalidate @submit.prevent="salvar">
      <section class="eg__grupo">
        <div class="eg__secao">
          <label class="eg__rotulo" for="cat-nome">{{
            t('financeiro.planoDeContas.gaveta.nome')
          }}</label>
          <InputText
            id="cat-nome"
            v-model="nome"
            :maxlength="NOME_DA_CATEGORIA_MAX"
            :placeholder="t('financeiro.planoDeContas.gaveta.nomeExemplo')"
            :invalid="faltaNome || campoComErro === 'nome'"
            :disabled="salvando"
          />
          <small v-if="faltaNome" class="eg__invalido">{{
            t('financeiro.planoDeContas.gaveta.nomeObrigatorio')
          }}</small>
          <small v-else-if="campoComErro === 'nome'" class="eg__invalido" role="alert">{{
            erro
          }}</small>
        </div>
      </section>

      <section class="eg__grupo">
        <div class="eg__secao">
          <span id="cat-grupo" class="eg__rotulo">{{
            t('financeiro.planoDeContas.gaveta.grupo')
          }}</span>
          <p v-if="grupoFixo && editando" class="catg__fixo" data-grupo-fixo>
            <i v-if="doSistema" class="ph ph-lock-simple" aria-hidden="true" />
            {{ t(`financeiro.planoDeContas.grupos.${editando.grupo}.titulo`) }}
          </p>
          <Select
            v-else
            v-model="grupo"
            aria-labelledby="cat-grupo"
            :options="opcoesDeGrupo"
            option-label="rotulo"
            option-value="valor"
            :placeholder="t('financeiro.planoDeContas.gaveta.grupoEscolha')"
            :invalid="faltaGrupo || campoComErro === 'grupo'"
            :disabled="salvando"
            data-campo-grupo
          />
          <small v-if="faltaGrupo" class="eg__invalido">{{
            t('financeiro.planoDeContas.gaveta.grupoObrigatorio')
          }}</small>
          <p v-else-if="doSistema" class="eg__dica">
            {{ t('financeiro.planoDeContas.gaveta.grupoFixoSistema') }}
          </p>
          <p v-else-if="temSubcategoria" class="eg__dica">
            {{ t('financeiro.planoDeContas.gaveta.grupoFixoSub') }}
          </p>
          <p v-else-if="grupo" class="eg__dica">
            {{ t(`financeiro.planoDeContas.grupos.${grupo}.descricao`) }}
          </p>
        </div>

        <!-- A categoria usada não troca de grupo: o porquê e a saída. -->
        <div v-if="grupoRecusado" class="catg__erro" role="alert" data-em-uso>
          <p class="eg__erro">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ erro }}</span>
          </p>
          <p class="eg__dica">{{ t('financeiro.planoDeContas.gaveta.emUsoDica') }}</p>
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-plus"
            :label="
              t('financeiro.planoDeContas.gaveta.criarOutra', {
                grupo: t(`financeiro.planoDeContas.grupos.${grupoRecusado}.titulo`),
              })
            "
            data-criar-outra
            @click="criarOutra"
          />
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="cat-pai">{{
            t('financeiro.planoDeContas.gaveta.pai')
          }}</label>
          <p v-if="temSubcategoria" class="catg__fixo">
            {{ t('financeiro.planoDeContas.gaveta.principal') }}
          </p>
          <Select
            v-else
            v-model="pai"
            input-id="cat-pai"
            :options="opcoesDePai"
            option-label="rotulo"
            option-value="valor"
            :invalid="campoComErro === 'pai'"
            :disabled="salvando || !grupo"
            data-campo-pai
          />
          <template v-if="campoComErro === 'pai'">
            <small class="eg__invalido" role="alert">{{ erro }}</small>
            <p v-if="motivo" class="eg__dica" data-motivo>{{ motivo }}</p>
          </template>
          <p v-else-if="temSubcategoria" class="eg__dica">
            {{ t('financeiro.planoDeContas.gaveta.paiFixo') }}
          </p>
          <p v-else class="eg__dica">{{ t('financeiro.planoDeContas.gaveta.paiDica') }}</p>
        </div>
      </section>

      <!-- Desativar e reativar: a do sistema não se desativa. -->
      <section v-if="editando && !doSistema" class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.precos.gaveta.situacao') }}</h3>
        <p class="eg__dica">
          {{
            !editando.ativa
              ? t('financeiro.planoDeContas.gaveta.reativarDica')
              : temSubcategoriaAtiva
                ? t('financeiro.planoDeContas.gaveta.desativarSubPrimeiro')
                : t('financeiro.planoDeContas.gaveta.desativarDica')
          }}
        </p>
        <div>
          <Button
            type="button"
            :severity="editando.ativa ? 'danger' : 'secondary'"
            outlined
            :icon="editando.ativa ? 'ph ph-prohibit' : 'ph ph-arrow-counter-clockwise'"
            :label="
              editando.ativa
                ? t('financeiro.planoDeContas.gaveta.desativar')
                : t('financeiro.planoDeContas.gaveta.reativar')
            "
            :disabled="salvando || (editando.ativa && temSubcategoriaAtiva)"
            data-trocar-situacao
            @click="trocarSituacao"
          />
        </div>
      </section>

      <div v-if="erro && !campoComErro" class="catg__erro" role="alert" data-erro-categoria>
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
        <p v-if="motivo" class="eg__dica" data-motivo>{{ motivo }}</p>
      </div>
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
        form="categoria"
        icon="ph ph-check"
        :label="edicao ? t('financeiro.precos.salvar') : t('financeiro.planoDeContas.gaveta.criar')"
        :loading="salvando"
        data-salvar-categoria
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.catg__fixo {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
  padding: 0.55rem 0.75rem;
  border-radius: 0.6rem;
  background: var(--superficie-2);
  color: var(--tinta);
  font-weight: 600;
}

.catg__erro {
  display: grid;
  gap: 0.5rem;
  justify-items: start;
}
</style>
