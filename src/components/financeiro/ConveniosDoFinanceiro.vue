<script setup lang="ts">
/**
 * Configuração do financeiro › Convênios (PJ-1C88SD, guia "repasse, maquininhas, convênios e
 * conciliação", seção 3): os planos de saúde pet que pagam a clínica depois. Uma caixa com a
 * lista: o nome, em quantos dias paga, a glosa prevista, o CNPJ e o contato; os ativos primeiro.
 *
 * A recepção não abre esta tela: ela vê só o nome dos ativos, ao receber pelo convênio (a API não
 * manda prazo, glosa, CNPJ nem contato para quem não tem `financeiro.ler`).
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import ConvenioGaveta from '@/components/financeiro/ConvenioGaveta.vue'
import { documentoNaTela } from '@/components/financeiro/fornecedores'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { listarConvenios, type Convenio } from '@/service/parceiro/financeiro-service'

const props = defineProps<{ podeGerir: boolean }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

const convenios = ref<Convenio[]>([])
const carregando = ref(true)
const erro = ref('')

async function carregar() {
  carregando.value = true
  erro.value = ''
  try {
    convenios.value = await listarConvenios({ incluirInativos: true }, parceiroQuery())
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.convenios.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

onMounted(() => void carregar())

/** Os ativos primeiro, por nome. */
const ordenados = computed(() =>
  [...convenios.value].sort(
    (a, b) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome),
  ),
)

function prazo(c: Convenio) {
  if (c.prazoDias === undefined) return ''
  return c.prazoDias === 0
    ? t('financeiro.convenios.pagaNoDia')
    : t('financeiro.convenios.pagaEm', { dias: c.prazoDias }, c.prazoDias)
}

function glosa(c: Convenio) {
  if (c.taxaBp === undefined) return ''
  return c.taxaBp
    ? t('financeiro.convenios.glosa', { pct: rotulos.percentual(c.taxaBp) })
    : t('financeiro.convenios.semGlosa')
}

function meta(c: Convenio) {
  return [
    prazo(c),
    glosa(c),
    c.documento ? t('financeiro.convenios.cnpj', { cnpj: documentoNaTela(c.documento) }) : '',
    c.contato ?? '',
  ]
    .filter(Boolean)
    .join(' · ')
}

/* ---------------------------------------------------------------------------------- gaveta */

const gavetaAberta = ref(false)
const emEdicao = ref<Convenio | null>(null)

function novoConvenio() {
  emEdicao.value = null
  gavetaAberta.value = true
}

function editar(c: Convenio) {
  emEdicao.value = c
  gavetaAberta.value = true
}

function aoSalvar(salvo: Convenio) {
  const indice = convenios.value.findIndex((c) => c.id === salvo.id)
  if (indice >= 0) convenios.value.splice(indice, 1, salvo)
  else convenios.value.push(salvo)
}

/* O vazio que ensina: cadastrar, receber pelo convênio no balcão e conferir o que ele pagou. */
const passosDoGuia = computed<PassoDoGuia[]>(() => {
  const passo = (id: string, icone: string, acao?: PassoDoGuia['acao']): PassoDoGuia => ({
    id,
    icone,
    titulo: t(`financeiro.convenios.guia.${id}.titulo`),
    texto: t(`financeiro.convenios.guia.${id}.texto`),
    acao,
  })

  return [
    passo(
      'cadastrar',
      'ph ph-shield-plus',
      props.podeGerir
        ? { rotulo: t('financeiro.convenios.novo'), icone: 'ph ph-plus', aoClicar: novoConvenio }
        : undefined,
    ),
    passo('balcao', 'ph ph-cash-register'),
    passo('conferir', 'ph ph-calendar-check'),
  ]
})

defineExpose({ novoConvenio })
</script>

<template>
  <div class="cvs">
    <section v-if="carregando && !convenios.length" class="ui-folha ui-cartao" aria-busy="true">
      <Skeleton width="12rem" height="1.1rem" />
      <Skeleton width="100%" height="4rem" />
    </section>

    <section v-else-if="erro && !convenios.length" class="ui-folha ui-cartao">
      <p class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('cadastro.tentarDeNovo')"
          @click="carregar"
        />
      </p>
    </section>

    <section v-else-if="!convenios.length" class="ui-folha">
      <UiVazioIlustrado
        aninhado
        icone="ph ph-shield-plus"
        :titulo="t('financeiro.convenios.vazio.titulo')"
        :texto="t('financeiro.convenios.vazio.texto')"
        :guia-titulo="t('financeiro.convenios.guia.titulo')"
        :passos="passosDoGuia"
      />
    </section>

    <section v-else class="ui-folha ui-cartao" aria-labelledby="cvs-titulo" data-convenios>
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-shield-plus" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="cvs-titulo" class="ui-cartao__titulo">{{ t('financeiro.convenios.titulo') }}</h2>
          <p class="ui-cartao__descricao">{{ t('financeiro.convenios.descricao') }}</p>
        </span>
      </header>
      <ul class="ui-lista">
        <li
          v-for="c in ordenados"
          :key="c.id"
          class="ui-linha cvs__linha"
          :class="{ 'cvs__linha--inativo': !c.ativo }"
          :data-convenio="c.id"
        >
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo cvs__nome">
              {{ c.nome }}
              <span v-if="!c.ativo" class="ui-selo ui-selo--contorno" data-desativado>
                {{ t('financeiro.convenios.desativado') }}
              </span>
            </strong>
            <span v-if="meta(c)" class="ui-linha__meta">{{ meta(c) }}</span>
          </span>
          <Button
            v-if="podeGerir"
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-pencil-simple"
            :label="t('financeiro.convenios.editar')"
            :aria-label="t('financeiro.convenios.editarNome', { nome: c.nome })"
            data-editar
            @click="editar(c)"
          />
        </li>
      </ul>
    </section>

    <p v-if="convenios.length" class="cvs__dica">
      <i class="ph ph-info" aria-hidden="true" />
      <span>{{ t('financeiro.convenios.dica') }}</span>
    </p>

    <ConvenioGaveta v-model:visible="gavetaAberta" :convenio="emEdicao" @salvo="aoSalvar" />
  </div>
</template>

<style scoped>
.cvs {
  display: grid;
  gap: 1.25rem;
}

.cvs__linha {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.25rem 1rem;
}

.cvs__nome {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.cvs__linha--inativo .cvs__nome {
  color: var(--tinta-3, var(--tinta-2));
}

.cvs__dica {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.875rem;
}
</style>
