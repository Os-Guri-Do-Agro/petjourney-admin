<script setup lang="ts">
/**
 * Uma regra de repasse (PJ-ENQI1Z, guia "repasse, maquininhas, convênios e conciliação", seção 1):
 * a participação do profissional no padrão, numa categoria de receita ou num item da tabela, em
 * percentual (com "descontar a taxa do cartão") ou em valor fixo por unidade, a partir de um dia.
 *
 * Regra não se edita: "Mudar" abre esta gaveta com o alvo preso e cria outra que substitui a
 * anterior a partir do dia escolhido (`substituir`). Sem "Mudar", a regra que já existe para o mesmo
 * alvo volta `JA_VIGENTE` e a gaveta pergunta "Substituir a partir de [data]?"; o dia dentro de um
 * repasse já conferido volta `VIGENCIA_EM_PERIODO_FECHADO` e a gaveta sugere o dia seguinte.
 */
import AutoComplete from 'primevue/autocomplete'
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import InputNumber from 'primevue/inputnumber'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import ToggleSwitch from 'primevue/toggleswitch'
import { useToast } from 'primevue/usetoast'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { useListaAoClicar } from '@/components/cadastro/useListaAoClicar'
import { somarDias } from '@/components/financeiro/a-pagar'
import {
  centavosDeReais,
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  reaisDeCentavos,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  criarRegraDeRepasse,
  DIAS_DA_VIGENCIA_MAX,
  type AlvoDaRegra,
  type ModoDaRegra,
  type NovaRegraDeRepasse,
  type RegraDeRepasse,
} from '@/service/parceiro/financeiro-repasse-service'
import {
  listarPrecos,
  type Categoria,
  type ItemDePreco,
} from '@/service/parceiro/financeiro-service'

const props = withDefaults(
  defineProps<{
    profissional: { id: string; nome: string } | null
    /** "Mudar": a regra que esta substitui (o alvo fica preso). */
    regraBase?: RegraDeRepasse | null
    /** As regras de agora do profissional: a que já existe para o alvo diz desde quando valia. */
    regrasAtuais?: RegraDeRepasse[]
    /** O plano de contas (só as categorias de receita servem). */
    categorias?: Categoria[]
    hoje: string
  }>(),
  { regraBase: null, regrasAtuais: () => [], categorias: () => [] },
)
const emit = defineEmits<{ criada: [regra: RegraDeRepasse] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const { intl } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const alvo = ref<AlvoDaRegra>('PADRAO')
const categoria = ref<string | null>(null)
const item = ref<ItemDePreco | { id: string; nome: string } | string | null>(null)
const modo = ref<ModoDaRegra>('PERCENTUAL')
const percentual = ref<number | null>(null)
const valorFixo = ref<number | null>(null)
const descontarTaxa = ref(false)
const desde = ref<Date>(dataDoDia(props.hoje))
const substituir = ref(false)
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const motivo = ref('')
const jaVigente = ref(false)
/** A regra que já existe para o mesmo alvo (do `regraId` do JA_VIGENTE, ou a do "Mudar"). */
const existente = ref<RegraDeRepasse | null>(null)
const fechadoAte = ref<string | null>(null)

function preencher() {
  const base = props.regraBase
  /* Com a padrão já combinada, a regra nova quase sempre é de uma categoria. */
  const temPadrao = props.regrasAtuais.some(
    (r) => r.alvo === 'PADRAO' && r.vigenteDesde <= props.hoje,
  )
  alvo.value = base?.alvo ?? (temPadrao ? 'CATEGORIA' : 'PADRAO')
  categoria.value = base?.categoria?.id ?? null
  item.value = base?.item ? { id: base.item.id, nome: base.item.nome } : null
  modo.value = base?.modo ?? 'PERCENTUAL'
  percentual.value = base?.percentualBp ? base.percentualBp / 100 : null
  valorFixo.value = base?.valorFixoCentavos ? reaisDeCentavos(base.valorFixoCentavos) : null
  descontarTaxa.value = base?.descontarTaxaDeCartao ?? false
  existente.value = base
  desde.value = dataDoDia(primeiroDiaPossivel(base, props.hoje))
  substituir.value = Boolean(base)
  tentou.value = false
  limparErro()
}

function limparErro() {
  erro.value = ''
  motivo.value = ''
  jaVigente.value = false
  fechadoAte.value = null
}

watch(
  aberta,
  (agora) => {
    if (agora) preencher()
  },
  { immediate: true },
)

const mudando = computed(() => Boolean(props.regraBase))

const opcoesDeAlvo = computed(() => [
  { valor: 'PADRAO', rotulo: t('financeiro.repasse.regras.alvo.PADRAO') },
  { valor: 'CATEGORIA', rotulo: t('financeiro.repasse.regras.alvo.CATEGORIA') },
  { valor: 'ITEM', rotulo: t('financeiro.repasse.regras.alvo.ITEM') },
])
const opcoesDeModo = computed(() => [
  { valor: 'PERCENTUAL', rotulo: t('financeiro.repasse.regras.modo.PERCENTUAL') },
  { valor: 'VALOR_FIXO', rotulo: t('financeiro.repasse.regras.modo.VALOR_FIXO') },
])
const opcoesDeCategoria = computed(() =>
  props.categorias
    .filter((c) => c.grupo === 'RECEITA' && (c.ativa || c.id === categoria.value))
    .map((c) => ({ valor: c.id, rotulo: c.nome })),
)

/* O item da tabela: a lista abre ao clicar. */
const sugestoes = ref<ItemDePreco[]>([])
const { campo: campoDoItem, abrirLista } = useListaAoClicar()
async function buscarItens(evento: { query: string }) {
  try {
    sugestoes.value = (await listarPrecos({ q: evento.query }, parceiroQuery())).itens
  } catch {
    sugestoes.value = []
  }
}
const itemEscolhido = computed(() =>
  item.value && typeof item.value === 'object' ? item.value : null,
)

/* Taxa só no percentual. */
watch(modo, (agora) => {
  if (agora === 'VALOR_FIXO') descontarTaxa.value = false
})

const nomeDoAlvo = computed(() => {
  if (alvo.value === 'CATEGORIA') {
    return props.categorias.find((c) => c.id === categoria.value)?.nome ?? ''
  }
  if (alvo.value === 'ITEM') return itemEscolhido.value?.nome ?? ''
  return t('financeiro.repasse.regras.alvo.PADRAO')
})

const faltaAlvo = computed(
  () =>
    tentou.value &&
    ((alvo.value === 'CATEGORIA' && !categoria.value) ||
      (alvo.value === 'ITEM' && !itemEscolhido.value)),
)
const faltaValor = computed(
  () =>
    tentou.value &&
    (modo.value === 'PERCENTUAL'
      ? !percentual.value || percentual.value <= 0 || percentual.value > 100
      : !(centavosDeReais(valorFixo.value) ?? 0)),
)

const minimo = computed(() => dataDoDia(somarDias(props.hoje, -DIAS_DA_VIGENCIA_MAX)))
const maximo = computed(() => dataDoDia(somarDias(props.hoje, DIAS_DA_VIGENCIA_MAX)))

function corpo(): NovaRegraDeRepasse {
  return {
    profissionalId: props.profissional!.id,
    ...(alvo.value === 'CATEGORIA' && categoria.value ? { categoriaId: categoria.value } : {}),
    ...(alvo.value === 'ITEM' && itemEscolhido.value
      ? { itemCobravelId: itemEscolhido.value.id }
      : {}),
    modo: modo.value,
    ...(modo.value === 'PERCENTUAL'
      ? {
          percentualBp: Math.round((percentual.value ?? 0) * 100),
          descontarTaxaDeCartao: descontarTaxa.value,
        }
      : { valorFixoCentavos: centavosDeReais(valorFixo.value) ?? 0 }),
    vigenteDesde: diaDaApi(desde.value),
    substituir: substituir.value,
  }
}

const MOTIVOS = [
  'MODO',
  'ITEM_E_CATEGORIA',
  'TAXA_SO_NO_PERCENTUAL',
  'CATEGORIA_NAO_E_RECEITA',
  'VIGENCIA',
  'VIGENCIA_SOBREPOSTA',
  'JA_ENCERRADA',
]

function lerErro(err: unknown) {
  const lido = lerErroDoFinanceiro(err, t('financeiro.repasse.regras.gaveta.erro'))
  erro.value = lido.mensagem
  const reason = lido.reason || String(lido.detalhes.reason ?? '')
  if (lido.codigo !== 'REPASSE_REGRA_INVALIDA') return
  if (reason === 'JA_VIGENTE') {
    jaVigente.value = true
    const id = typeof lido.detalhes.regraId === 'string' ? lido.detalhes.regraId : null
    existente.value = props.regrasAtuais.find((r) => r.id === id) ?? existente.value
  } else if (
    reason === 'VIGENCIA_EM_PERIODO_FECHADO' &&
    typeof lido.detalhes.fechadoAte === 'string'
  ) {
    fechadoAte.value = lido.detalhes.fechadoAte
  } else if (MOTIVOS.includes(reason)) {
    motivo.value = t(`financeiro.repasse.regras.gaveta.motivo.${reason}`)
  }
}

async function salvar() {
  tentou.value = true
  limparErro()
  if (!props.profissional || faltaAlvo.value || faltaValor.value || salvando.value) return
  salvando.value = true
  try {
    const regra = await criarRegraDeRepasse(corpo(), parceiroQuery())
    toast.add({
      severity: 'success',
      summary: substituir.value
        ? t('financeiro.repasse.regras.gaveta.substituida')
        : t('financeiro.repasse.regras.gaveta.criada'),
      life: 3000,
    })
    emit('criada', regra)
    aberta.value = false
  } catch (err) {
    lerErro(err)
  } finally {
    salvando.value = false
  }
}

/**
 * A anterior termina na véspera da nova: se ela começou no dia escolhido (ou depois), a nova só pode
 * começar no dia seguinte ao começo dela (senão a anterior acabaria antes de começar).
 */
function primeiroDiaPossivel(anterior: RegraDeRepasse | null, dia: string) {
  return anterior && anterior.vigenteDesde >= dia ? somarDias(anterior.vigenteDesde, 1) : dia
}
const diaDaSubstituicao = computed(() =>
  primeiroDiaPossivel(existente.value, diaDaApi(desde.value)),
)

/** "Substituir a partir de [data]": a mesma regra, agora encerrando a anterior na véspera. */
function confirmarSubstituicao() {
  desde.value = dataDoDia(diaDaSubstituicao.value)
  substituir.value = true
  void salvar()
}

/* O aviso aparece no fim do formulário: a gaveta rola até ele para ninguém perder a pergunta. */
const blocoDoAviso = ref<HTMLElement | null>(null)
watch(erro, async (agora) => {
  if (!agora) return
  await nextTick()
  blocoDoAviso.value?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
})

/** O repasse já conferido vai até `fechadoAte`: a regra começa no dia seguinte. */
const diaSugerido = computed(() => (fechadoAte.value ? somarDias(fechadoAte.value, 1) : null))
function usarDiaSugerido() {
  if (diaSugerido.value) desde.value = dataDoDia(diaSugerido.value)
  limparErro()
}

const titulo = computed(() =>
  mudando.value
    ? t('financeiro.repasse.regras.gaveta.mudarTitulo', { alvo: nomeDoAlvo.value })
    : t('financeiro.repasse.regras.gaveta.novaTitulo'),
)
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-handshake" largura="32rem">
    <form id="regra-de-repasse" class="eg" novalidate @submit.prevent="salvar">
      <p v-if="profissional" class="eg__dica">
        {{ t('financeiro.repasse.regras.gaveta.de', { nome: profissional.nome }) }}
      </p>

      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.repasse.regras.gaveta.sobreOQue') }}</h3>
        <p v-if="mudando" class="rrg__fixo" data-alvo-fixo>{{ nomeDoAlvo }}</p>
        <template v-else>
          <SelectButton
            v-model="alvo"
            :options="opcoesDeAlvo"
            option-label="rotulo"
            option-value="valor"
            :allow-empty="false"
            :aria-label="t('financeiro.repasse.regras.gaveta.sobreOQue')"
            :disabled="salvando"
            data-alvo
          />
          <p class="eg__dica">{{ t(`financeiro.repasse.regras.alvoDica.${alvo}`) }}</p>
          <div v-if="alvo === 'CATEGORIA'" class="eg__secao">
            <label class="eg__rotulo" for="rrg-categoria">{{
              t('financeiro.repasse.regras.gaveta.categoria')
            }}</label>
            <Select
              v-model="categoria"
              input-id="rrg-categoria"
              :options="opcoesDeCategoria"
              option-label="rotulo"
              option-value="valor"
              :placeholder="t('financeiro.repasse.regras.gaveta.categoriaEscolha')"
              :invalid="faltaAlvo"
              :disabled="salvando"
              data-campo-categoria
            />
          </div>
          <div v-else-if="alvo === 'ITEM'" class="eg__secao">
            <label class="eg__rotulo" for="rrg-item">{{
              t('financeiro.repasse.regras.gaveta.item')
            }}</label>
            <AutoComplete
              ref="campoDoItem"
              v-model="item"
              input-id="rrg-item"
              :suggestions="sugestoes"
              option-label="nome"
              force-selection
              :placeholder="t('financeiro.repasse.regras.gaveta.itemEscolha')"
              :invalid="faltaAlvo"
              :disabled="salvando"
              data-campo-item
              @complete="buscarItens"
              @click="abrirLista"
              @keydown.down="abrirLista"
            />
          </div>
          <small v-if="faltaAlvo" class="eg__invalido">{{
            t('financeiro.repasse.regras.gaveta.alvoObrigatorio')
          }}</small>
        </template>
      </section>

      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.repasse.regras.gaveta.participacao') }}</h3>
        <SelectButton
          v-model="modo"
          :options="opcoesDeModo"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          :aria-label="t('financeiro.repasse.regras.gaveta.participacao')"
          :disabled="salvando"
          data-modo
        />
        <div v-if="modo === 'PERCENTUAL'" class="eg__secao">
          <label class="eg__rotulo" for="rrg-percentual">{{
            t('financeiro.repasse.regras.gaveta.percentual')
          }}</label>
          <InputNumber
            v-model="percentual"
            input-id="rrg-percentual"
            suffix=" %"
            :min="0"
            :max="100"
            :min-fraction-digits="0"
            :max-fraction-digits="2"
            :locale="intl()"
            :invalid="faltaValor"
            :disabled="salvando"
            class="rrg__numero"
          />
          <p class="eg__dica">{{ t('financeiro.repasse.regras.gaveta.percentualDica') }}</p>
        </div>
        <div v-else class="eg__secao">
          <label class="eg__rotulo" for="rrg-valor">{{
            t('financeiro.repasse.regras.gaveta.valorFixo')
          }}</label>
          <InputNumber
            v-model="valorFixo"
            input-id="rrg-valor"
            mode="currency"
            currency="BRL"
            :locale="intl()"
            :min="0"
            :invalid="faltaValor"
            :disabled="salvando"
            class="rrg__numero"
          />
          <p class="eg__dica">{{ t('financeiro.repasse.regras.gaveta.valorFixoDica') }}</p>
        </div>
        <small v-if="faltaValor" class="eg__invalido">{{
          t('financeiro.repasse.regras.gaveta.valorObrigatorio')
        }}</small>
        <div v-if="modo === 'PERCENTUAL'" class="eg__chave">
          <span class="rrg__chave-texto">
            <label class="eg__rotulo" for="rrg-taxa">{{
              t('financeiro.repasse.regras.gaveta.descontarTaxa')
            }}</label>
            <span class="eg__dica">{{
              t('financeiro.repasse.regras.gaveta.descontarTaxaDica')
            }}</span>
          </span>
          <ToggleSwitch v-model="descontarTaxa" input-id="rrg-taxa" :disabled="salvando" />
        </div>
      </section>

      <section class="eg__grupo">
        <div class="eg__secao">
          <span id="rrg-desde" class="eg__rotulo">{{
            mudando
              ? t('financeiro.repasse.regras.gaveta.desdeMudar')
              : t('financeiro.repasse.regras.gaveta.desde')
          }}</span>
          <DatePicker
            v-model="desde"
            inline
            :min-date="minimo"
            :max-date="maximo"
            aria-labelledby="rrg-desde"
            :disabled="salvando"
            class="rrg__calendario"
            data-desde
          />
          <p v-if="mudando" class="eg__dica">
            {{
              t('financeiro.repasse.regras.gaveta.mudarDica', {
                dia: rotulos.dia(somarDias(diaDaApi(desde), -1)),
              })
            }}
          </p>
        </div>
      </section>

      <!-- Já existe regra para o mesmo alvo: substituir a partir do dia escolhido? -->
      <div v-if="jaVigente" ref="blocoDoAviso" class="rrg__pergunta" role="alert" data-ja-vigente>
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{
            t('financeiro.repasse.regras.gaveta.jaVigente', {
              alvo: nomeDoAlvo,
              dia: rotulos.dia(diaDaSubstituicao),
            })
          }}</span>
        </p>
        <Button
          type="button"
          size="small"
          icon="ph ph-arrows-clockwise"
          :label="
            t('financeiro.repasse.regras.gaveta.substituirAPartir', {
              dia: rotulos.dia(diaDaSubstituicao),
            })
          "
          :loading="salvando"
          data-substituir
          @click="confirmarSubstituicao"
        />
      </div>

      <!-- O dia cai num repasse já conferido: começa no dia seguinte. -->
      <div
        v-else-if="fechadoAte"
        ref="blocoDoAviso"
        class="rrg__pergunta"
        role="alert"
        data-periodo-fechado
      >
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{
            t('financeiro.repasse.regras.gaveta.conferidoAte', {
              dia: rotulos.dia(fechadoAte),
              sugerido: rotulos.dia(diaSugerido),
            })
          }}</span>
        </p>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-calendar-check"
          :label="t('financeiro.repasse.regras.gaveta.usarDia', { dia: rotulos.dia(diaSugerido) })"
          data-usar-dia
          @click="usarDiaSugerido"
        />
      </div>

      <div v-else-if="erro" ref="blocoDoAviso" class="rrg__pergunta" role="alert" data-erro-regra>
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
        severity="secondary"
        outlined
        :label="t('cadastro.cancelar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="regra-de-repasse"
        icon="ph ph-check"
        :label="
          mudando
            ? t('financeiro.repasse.regras.gaveta.substituir')
            : t('financeiro.repasse.regras.gaveta.criar')
        "
        :loading="salvando"
        data-salvar-regra
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.rrg__fixo {
  margin: 0;
  padding: 0.55rem 0.75rem;
  border-radius: 0.6rem;
  background: var(--superficie-2);
  font-weight: 600;
}

.rrg__numero {
  max-width: 14rem;
}

.rrg__chave-texto {
  display: grid;
  gap: 0.2rem;
}

.rrg__calendario {
  width: 100%;
}

.rrg__pergunta {
  display: grid;
  gap: 0.45rem;
  justify-items: start;
}
</style>
