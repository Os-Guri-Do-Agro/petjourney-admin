<script setup lang="ts">
/**
 * Configuração do financeiro › Plano de contas (PJ-H2SV2Y, guia "contas a pagar, DRE e fluxo",
 * "Plano de contas"): as categorias de cada grupo do DRE, uma caixa por grupo, com as
 * subcategorias embaixo da principal (um nível só). A subcategoria nasce pelo "Adicionar" do grupo,
 * escolhendo a principal em "Subcategoria de".
 *
 * As do sistema (receitas, taxa de cartão, repasse, aluguel...) têm o cadeado: mudam o nome, mas não
 * o grupo, e não se desativam. As desativadas ficam no fim do grupo, apagadas. Não existe apagar.
 * Ler é `financeiro.ler` (a tela); criar e mudar, `financeiro.gerir` (sem ela, nada de botão).
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import CategoriaGaveta from '@/components/financeiro/CategoriaGaveta.vue'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  GRUPOS_DO_DRE,
  listarCategorias,
  type Categoria,
  type CategoriaSalva,
  type GrupoDoDre,
} from '@/service/parceiro/financeiro-service'

const props = defineProps<{ podeGerir: boolean }>()

const { t, locale } = useI18n()
const { parceiroQuery } = useParceiroPortal()

const ICONE: Record<GrupoDoDre, string> = {
  RECEITA: 'ph ph-trend-up',
  CUSTO: 'ph ph-package',
  DESPESA_FIXA: 'ph ph-calendar-check',
  DESPESA_VARIAVEL: 'ph ph-chart-line',
  IMPOSTO: 'ph ph-bank',
  FORA_DO_RESULTADO: 'ph ph-arrows-left-right',
}

const categorias = ref<Categoria[]>([])
const carregando = ref(true)
const erro = ref('')

async function carregar() {
  carregando.value = true
  erro.value = ''
  try {
    categorias.value = await listarCategorias(parceiroQuery())
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.planoDeContas.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

onMounted(() => void carregar())

/** Ativas primeiro, depois pela ordem e pelo nome. */
function ordenar(lista: Categoria[]) {
  return [...lista].sort(
    (a, b) =>
      Number(b.ativa) - Number(a.ativa) ||
      (a.ordem ?? 0) - (b.ordem ?? 0) ||
      a.nome.localeCompare(b.nome, locale.value),
  )
}

type Linha = { categoria: Categoria; sub: boolean }

/** Cada grupo com as principais e, embaixo de cada uma, as subcategorias. */
const grupos = computed(() =>
  GRUPOS_DO_DRE.map((grupo) => {
    const doGrupo = categorias.value.filter((c) => c.grupo === grupo)
    const ids = new Set(doGrupo.map((c) => c.id))
    const principais = ordenar(doGrupo.filter((c) => !c.paiId || !ids.has(c.paiId)))
    const linhas: Linha[] = principais.flatMap((principal) => [
      { categoria: principal, sub: false },
      ...ordenar(doGrupo.filter((c) => c.paiId === principal.id)).map((categoria) => ({
        categoria,
        sub: true,
      })),
    ])
    return { grupo, linhas }
  }),
)

/* ---------------------------------------------------------------------------------- gaveta */

const gavetaAberta = ref(false)
const emEdicao = ref<Categoria | null>(null)
const inicio = ref<{ grupo?: GrupoDoDre; paiId?: string | null } | null>(null)

function novaCategoria(grupo?: GrupoDoDre) {
  emEdicao.value = null
  inicio.value = grupo ? { grupo } : null
  gavetaAberta.value = true
}

function editar(categoria: Categoria) {
  emEdicao.value = categoria
  inicio.value = null
  gavetaAberta.value = true
}

/** A salva entra na lista na hora; depois relê (a ordem e as outras podem ter mudado). */
function aoSalvar(salva: CategoriaSalva) {
  const outras = categorias.value.filter((c) => c.id !== salva.id)
  categorias.value = [
    ...outras,
    {
      ...salva,
      paiId: salva.paiId ?? null,
      chaveSistema: salva.chaveSistema ?? null,
    },
  ]
  void carregar()
}

defineExpose({ novaCategoria })
</script>

<template>
  <div class="pdc">
    <section v-if="carregando && !categorias.length" class="ui-folha ui-cartao" aria-busy="true">
      <Skeleton width="12rem" height="1.1rem" />
      <Skeleton width="100%" height="8rem" />
    </section>

    <section v-else-if="erro && !categorias.length" class="ui-folha ui-cartao">
      <p class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
      <div>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('cadastro.tentarDeNovo')"
          @click="carregar"
        />
      </div>
    </section>

    <template v-else>
      <p class="pdc__dica">
        <i class="ph ph-lock-simple" aria-hidden="true" />
        <span>{{ t('financeiro.planoDeContas.dica') }}</span>
      </p>

      <div class="pdc__grupos">
        <section
          v-for="item in grupos"
          :key="item.grupo"
          class="ui-folha ui-cartao pdc__grupo"
          :aria-labelledby="`pdc-${item.grupo}`"
          :data-grupo="item.grupo"
        >
          <header class="ui-cartao__cabeca">
            <span class="ui-ladrilho" aria-hidden="true"><i :class="ICONE[item.grupo]" /></span>
            <span class="ui-cartao__titulos">
              <h2 :id="`pdc-${item.grupo}`" class="ui-cartao__titulo">
                {{ t(`financeiro.planoDeContas.grupos.${item.grupo}.titulo`) }}
              </h2>
              <p class="ui-cartao__descricao">
                {{ t(`financeiro.planoDeContas.grupos.${item.grupo}.descricao`) }}
              </p>
            </span>
            <Button
              v-if="props.podeGerir"
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-plus"
              :label="t('financeiro.planoDeContas.adicionar')"
              :aria-label="
                t('financeiro.planoDeContas.adicionarEm', {
                  grupo: t(`financeiro.planoDeContas.grupos.${item.grupo}.titulo`),
                })
              "
              data-adicionar
              @click="novaCategoria(item.grupo)"
            />
          </header>

          <ul class="ui-lista">
            <li
              v-for="{ categoria, sub } in item.linhas"
              :key="categoria.id"
              class="ui-linha pdc__linha"
              :class="{ 'pdc__linha--sub': sub, 'pdc__linha--inativa': !categoria.ativa }"
              :data-categoria="categoria.nome"
            >
              <i v-if="sub" class="ph ph-arrow-elbow-down-right pdc__galho" aria-hidden="true" />
              <span class="pdc__nome">
                <span>{{ categoria.nome }}</span>
                <i
                  v-if="categoria.chaveSistema"
                  class="ph ph-lock-simple pdc__cadeado"
                  :title="t('financeiro.planoDeContas.sistema')"
                  :aria-label="t('financeiro.planoDeContas.sistema')"
                  role="img"
                  data-cadeado
                />
                <span v-if="!categoria.ativa" class="ui-selo ui-selo--contorno">{{
                  t('financeiro.contas.desativada')
                }}</span>
              </span>
              <span v-if="props.podeGerir" class="pdc__acoes">
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-pencil-simple"
                  :label="t('financeiro.maquininhas.editar')"
                  :aria-label="t('financeiro.planoDeContas.editarNome', { nome: categoria.nome })"
                  data-editar
                  @click="editar(categoria)"
                />
              </span>
            </li>
          </ul>
        </section>
      </div>
    </template>

    <CategoriaGaveta
      v-model:visible="gavetaAberta"
      :categoria="emEdicao"
      :inicio="inicio"
      :categorias="categorias"
      @salva="aoSalvar"
    />
  </div>
</template>

<style scoped>
.pdc {
  container-type: inline-size;
}

.pdc__dica {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0 0 1rem;
  color: var(--tinta-2);
  font-size: 0.9rem;
}

.pdc__grupos {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 1rem;
}

@container (max-width: 56rem) {
  .pdc__grupos {
    grid-template-columns: minmax(0, 1fr);
  }
}

.pdc__linha {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-height: 3rem;
}

.pdc__linha--sub {
  padding-inline-start: 1.25rem;
}

.pdc__galho {
  color: var(--tinta-3, var(--tinta-2));
}

.pdc__nome {
  display: inline-flex;
  flex: 1;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
  font-weight: 600;
}

.pdc__linha--sub .pdc__nome {
  font-weight: 500;
}

.pdc__linha--inativa .pdc__nome {
  color: var(--tinta-3, var(--tinta-2));
}

.pdc__cadeado {
  color: var(--tinta-2);
}

.pdc__acoes {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.4rem;
}
</style>
