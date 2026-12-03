<script setup lang="ts">
/**
 * Repasses › Regras (PJ-ENQI1Z, guia "repasse, maquininhas, convênios e conciliação", seção 1): a
 * participação de cada profissional, escolhido no alto (`?profissional=`).
 *
 * Uma caixa por assunto: a participação padrão; as por categoria de receita; as por item da tabela
 * (as três vigentes hoje); as que começam depois; e, se pedir, as encerradas. Precedência: o item
 * vale no lugar da categoria, que vale no lugar da padrão. "Mudar" cria outra regra que substitui a
 * anterior a partir de um dia (regra não se edita); "Encerrar" termina a vigente; a futura se apaga.
 * Ler é `financeiro.ler`; criar e encerrar, `financeiro.gerir`.
 */
import Button from 'primevue/button'
import Select from 'primevue/select'
import Skeleton from 'primevue/skeleton'
import ToggleSwitch from 'primevue/toggleswitch'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import EncerrarRegraGaveta from '@/components/financeiro/EncerrarRegraGaveta.vue'
import RegraDeRepasseGaveta from '@/components/financeiro/RegraDeRepasseGaveta.vue'
import {
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import UiPagina from '@/components/ui/UiPagina.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  listarRegrasDeRepasse,
  type RegraDeRepasse,
  type RegrasDoProfissional,
} from '@/service/parceiro/financeiro-repasse-service'
import { listarCategorias, type Categoria } from '@/service/parceiro/financeiro-service'
import { listarProfissionais, type Profissional } from '@/service/parceiro/profissionais-service'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const podeGerir = computed(() => store.temPermissao('financeiro.gerir'))

const profissionais = ref<Profissional[]>([])
const categorias = ref<Categoria[]>([])
const regras = ref<RegrasDoProfissional | null>(null)
const hoje = ref(diaDaApi(new Date()))
const incluirEncerradas = ref(false)
const carregando = ref(true)
const lendoRegras = ref(false)
const erro = ref('')

const profissionalId = computed({
  get: () =>
    typeof route.query.profissional === 'string' && route.query.profissional
      ? route.query.profissional
      : (profissionais.value[0]?.id ?? null),
  set: (id: string | null) => {
    void router.replace({ query: { ...route.query, profissional: id ?? undefined } })
  },
})
const profissional = computed(
  () => profissionais.value.find((p) => p.id === profissionalId.value) ?? null,
)
const opcoesDeProfissional = computed(() =>
  profissionais.value.map((p) => ({ valor: p.id, rotulo: p.nome })),
)

let pedido = 0
async function lerRegras() {
  if (!profissionalId.value) {
    regras.value = null
    return
  }
  const atual = ++pedido
  lendoRegras.value = true
  erro.value = ''
  try {
    const lista = await listarRegrasDeRepasse(
      { profissionalId: profissionalId.value, incluirEncerradas: incluirEncerradas.value },
      parceiroQuery(),
    )
    if (atual !== pedido) return
    hoje.value = lista.hoje
    regras.value = lista.profissionais.find((p) => p.profissional.id === profissionalId.value) ?? {
      profissional: { id: profissionalId.value, nome: profissional.value?.nome ?? '', crmv: null },
      padrao: null,
      porCategoria: [],
      porItem: [],
      futuras: [],
      encerradas: [],
    }
  } catch (err) {
    if (atual !== pedido) return
    erro.value = lerErroDoFinanceiro(err, t('financeiro.repasse.regras.erro')).mensagem
  } finally {
    if (atual === pedido) lendoRegras.value = false
  }
}

async function carregar() {
  carregando.value = true
  erro.value = ''
  try {
    const [lista, plano] = await Promise.all([
      listarProfissionais({ ...parceiroQuery(), ativo: true }),
      listarCategorias(parceiroQuery()).catch(() => [] as Categoria[]),
    ])
    profissionais.value = [...lista].sort((a, b) => a.nome.localeCompare(b.nome, locale.value))
    categorias.value = plano
    await lerRegras()
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.repasse.regras.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

onMounted(() => void carregar())
watch([profissionalId, incluirEncerradas], () => {
  if (!carregando.value) void lerRegras()
})

/* ------------------------------------------------------------------------------- a regra */

function nomeDoAlvo(regra: RegraDeRepasse) {
  if (regra.alvo === 'ITEM') return regra.item?.nome ?? ''
  if (regra.alvo === 'CATEGORIA') return regra.categoria?.nome ?? ''
  return t('financeiro.repasse.regras.alvo.PADRAO')
}

function valor(regra: RegraDeRepasse) {
  if (regra.modo === 'PERCENTUAL') {
    const pct = new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }).format(
      (regra.percentualBp ?? 0) / 100,
    )
    return t('financeiro.repasse.regras.percentualDoRecebido', { pct })
  }
  return t('financeiro.repasse.regras.valorPorUnidade', {
    valor: reais(regra.valorFixoCentavos ?? 0),
  })
}

function vigencia(regra: RegraDeRepasse) {
  if (regra.vigenteAte) {
    return t('financeiro.repasse.regras.deAte', {
      de: rotulos.dia(regra.vigenteDesde),
      ate: rotulos.dia(regra.vigenteAte),
    })
  }
  return regra.vigenteDesde > hoje.value
    ? t('financeiro.repasse.regras.comecaEm', { dia: rotulos.dia(regra.vigenteDesde) })
    : t('financeiro.repasse.regras.desde', { dia: rotulos.dia(regra.vigenteDesde) })
}

type Grupo = {
  id: string
  titulo: string
  descricao: string
  icone: string
  regras: RegraDeRepasse[]
  vazio: string
}

const grupos = computed<Grupo[]>(() => {
  const r = regras.value
  if (!r) return []
  const lista: Grupo[] = [
    {
      id: 'categoria',
      titulo: t('financeiro.repasse.regras.grupos.categoria.titulo'),
      descricao: t('financeiro.repasse.regras.grupos.categoria.descricao'),
      icone: 'ph ph-tree-structure',
      regras: r.porCategoria,
      vazio: t('financeiro.repasse.regras.grupos.categoria.vazio'),
    },
    {
      id: 'item',
      titulo: t('financeiro.repasse.regras.grupos.item.titulo'),
      descricao: t('financeiro.repasse.regras.grupos.item.descricao'),
      icone: 'ph ph-tag',
      regras: r.porItem,
      vazio: t('financeiro.repasse.regras.grupos.item.vazio'),
    },
  ]
  if (r.futuras.length) {
    lista.push({
      id: 'futuras',
      titulo: t('financeiro.repasse.regras.grupos.futuras.titulo'),
      descricao: t('financeiro.repasse.regras.grupos.futuras.descricao'),
      icone: 'ph ph-calendar-plus',
      regras: r.futuras,
      vazio: '',
    })
  }
  if (incluirEncerradas.value) {
    lista.push({
      id: 'encerradas',
      titulo: t('financeiro.repasse.regras.grupos.encerradas.titulo'),
      descricao: t('financeiro.repasse.regras.grupos.encerradas.descricao'),
      icone: 'ph ph-archive',
      regras: r.encerradas,
      vazio: t('financeiro.repasse.regras.grupos.encerradas.vazio'),
    })
  }
  return lista
})

/** As regras de agora (vigentes e futuras), para a gaveta saber desde quando cada uma vale. */
const regrasAtuais = computed(() => {
  const atual = regras.value
  if (!atual) return []
  return [
    ...(atual.padrao ? [atual.padrao] : []),
    ...atual.porCategoria,
    ...atual.porItem,
    ...atual.futuras,
  ]
})

/* ------------------------------------------------------------------------------- gavetas */

const regraAberta = ref(false)
const regraBase = ref<RegraDeRepasse | null>(null)

function novaRegra() {
  regraBase.value = null
  regraAberta.value = true
}

function mudar(regra: RegraDeRepasse) {
  regraBase.value = regra
  regraAberta.value = true
}

const encerrarAberta = ref(false)
const emEncerramento = ref<RegraDeRepasse | null>(null)

function encerrar(regra: RegraDeRepasse) {
  emEncerramento.value = regra
  encerrarAberta.value = true
}

const encerrada = (regra: RegraDeRepasse) =>
  Boolean(regra.vigenteAte && regra.vigenteAte < hoje.value)
</script>

<template>
  <UiPagina
    class="tela-regras-de-repasse"
    :resumo="t('financeiro.repasse.regras.resumo')"
    :carregando="carregando"
    :erro="erro && !regras ? erro : ''"
    @tentar-de-novo="carregar"
  >
    <template v-if="podeGerir && profissional" #acoes>
      <Button
        type="button"
        icon="ph ph-plus"
        :label="t('financeiro.repasse.regras.nova')"
        data-nova-regra
        @click="novaRegra"
      />
    </template>

    <UiVazioIlustrado
      v-if="!profissionais.length"
      icone="ph ph-users-three"
      :titulo="t('financeiro.repasse.regras.semProfissional.titulo')"
      :texto="t('financeiro.repasse.regras.semProfissional.texto')"
    />

    <template v-else>
      <div class="rr__filtros">
        <Select
          v-model="profissionalId"
          :options="opcoesDeProfissional"
          option-label="rotulo"
          option-value="valor"
          :aria-label="t('financeiro.repasse.regras.profissional')"
          class="rr__profissional"
          data-profissional
        />
        <label class="rr__encerradas">
          <ToggleSwitch v-model="incluirEncerradas" input-id="rr-encerradas" data-encerradas />
          <span>{{ t('financeiro.repasse.regras.mostrarEncerradas') }}</span>
        </label>
      </div>

      <p class="rr__como">
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{ t('financeiro.repasse.regras.como') }}</span>
      </p>

      <div v-if="lendoRegras && !regras" class="ui-folha ui-cartao" aria-busy="true">
        <Skeleton width="12rem" height="1.1rem" />
        <Skeleton width="100%" height="4rem" />
      </div>

      <div v-else-if="regras" class="rr__caixas" :class="{ 'rr__caixas--velhas': lendoRegras }">
        <!-- A participação padrão -->
        <section class="ui-folha ui-cartao" aria-labelledby="rr-padrao" data-grupo="padrao">
          <header class="ui-cartao__cabeca">
            <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-handshake" /></span>
            <span class="ui-cartao__titulos">
              <h2 id="rr-padrao" class="ui-cartao__titulo">
                {{ t('financeiro.repasse.regras.grupos.padrao.titulo') }}
              </h2>
              <p class="ui-cartao__descricao">
                {{ t('financeiro.repasse.regras.grupos.padrao.descricao') }}
              </p>
            </span>
          </header>
          <ul v-if="regras.padrao" class="ui-lista">
            <li class="ui-linha rr__linha" :data-regra="regras.padrao.id">
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo rr__valor">{{ valor(regras.padrao) }}</strong>
                <span class="ui-linha__meta">
                  {{ vigencia(regras.padrao) }}
                  <template v-if="regras.padrao.descontarTaxaDeCartao">
                    · {{ t('financeiro.repasse.regras.descontaTaxa') }}</template
                  >
                </span>
              </span>
              <span v-if="podeGerir" class="rr__acoes">
                <!-- Já com fim marcado (substituída ou encerrada), a mudança está na que vem depois. -->
                <Button
                  v-if="!regras.padrao.vigenteAte"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-arrows-clockwise"
                  :label="t('financeiro.repasse.regras.mudar')"
                  data-mudar
                  @click="mudar(regras.padrao)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="danger"
                  outlined
                  icon="ph ph-calendar-x"
                  :label="t('financeiro.repasse.regras.encerrar.botao')"
                  data-encerrar
                  @click="encerrar(regras.padrao)"
                />
              </span>
            </li>
          </ul>
          <div v-else class="rr__vazio">
            <p class="eg__dica">{{ t('financeiro.repasse.regras.grupos.padrao.vazio') }}</p>
            <Button
              v-if="podeGerir"
              type="button"
              size="small"
              icon="ph ph-plus"
              :label="t('financeiro.repasse.regras.definirPadrao')"
              data-definir-padrao
              @click="novaRegra"
            />
          </div>
        </section>

        <!-- Por categoria, por item, as futuras e as encerradas -->
        <section
          v-for="grupo in grupos"
          :key="grupo.id"
          class="ui-folha ui-cartao"
          :aria-labelledby="`rr-${grupo.id}`"
          :data-grupo="grupo.id"
        >
          <header class="ui-cartao__cabeca">
            <span class="ui-ladrilho" aria-hidden="true"><i :class="grupo.icone" /></span>
            <span class="ui-cartao__titulos">
              <h2 :id="`rr-${grupo.id}`" class="ui-cartao__titulo">{{ grupo.titulo }}</h2>
              <p class="ui-cartao__descricao">{{ grupo.descricao }}</p>
            </span>
          </header>
          <ul v-if="grupo.regras.length" class="ui-lista">
            <li
              v-for="regra in grupo.regras"
              :key="regra.id"
              class="ui-linha rr__linha"
              :class="{ 'rr__linha--encerrada': encerrada(regra) }"
              :data-regra="regra.id"
              :data-alvo="nomeDoAlvo(regra)"
            >
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo">{{ nomeDoAlvo(regra) }}</strong>
                <span class="ui-linha__meta">
                  <strong class="rr__valor">{{ valor(regra) }}</strong> · {{ vigencia(regra) }}
                  <template v-if="regra.descontarTaxaDeCartao">
                    · {{ t('financeiro.repasse.regras.descontaTaxa') }}</template
                  >
                </span>
              </span>
              <span v-if="podeGerir && grupo.id !== 'encerradas'" class="rr__acoes">
                <Button
                  v-if="grupo.id !== 'futuras' && !regra.vigenteAte"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-arrows-clockwise"
                  :label="t('financeiro.repasse.regras.mudar')"
                  data-mudar
                  @click="mudar(regra)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="danger"
                  outlined
                  :icon="grupo.id === 'futuras' ? 'ph ph-trash' : 'ph ph-calendar-x'"
                  :label="
                    grupo.id === 'futuras'
                      ? t('financeiro.repasse.regras.encerrar.apagar')
                      : t('financeiro.repasse.regras.encerrar.botao')
                  "
                  data-encerrar
                  @click="encerrar(regra)"
                />
              </span>
            </li>
          </ul>
          <p v-else class="eg__dica rr__vazio">{{ grupo.vazio }}</p>
        </section>
      </div>
    </template>

    <RegraDeRepasseGaveta
      v-if="podeGerir"
      v-model:visible="regraAberta"
      :profissional="profissional"
      :regra-base="regraBase"
      :regras-atuais="regrasAtuais"
      :categorias="categorias"
      :hoje="hoje"
      @criada="lerRegras"
    />
    <EncerrarRegraGaveta
      v-if="podeGerir"
      v-model:visible="encerrarAberta"
      :regra="emEncerramento"
      :nome-do-alvo="emEncerramento ? nomeDoAlvo(emEncerramento) : ''"
      :hoje="hoje"
      @encerrada="lerRegras"
    />
  </UiPagina>
</template>

<style scoped>
.rr__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1.25rem;
  margin-bottom: 0.75rem;
}

.rr__profissional {
  min-width: 16rem;
}

.rr__encerradas {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--tinta-2);
  font-size: 0.9rem;
  cursor: pointer;
}

.rr__como {
  display: flex;
  gap: 0.5rem;
  margin: 0 0 1rem;
  color: var(--tinta-2);
  font-size: 0.9rem;
}

.rr__caixas {
  display: grid;
  gap: 1rem;
}

.rr__caixas--velhas {
  opacity: 0.6;
}

.rr__linha {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.25rem 1rem;
}

.rr__valor {
  color: var(--tinta);
}

.rr__linha--encerrada .ui-linha__titulo {
  color: var(--tinta-3, var(--tinta-2));
}

.rr__acoes {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.4rem;
}

.rr__vazio {
  display: grid;
  gap: 0.5rem;
  justify-items: start;
  margin: 0;
  padding: 0.25rem 0;
}
</style>
