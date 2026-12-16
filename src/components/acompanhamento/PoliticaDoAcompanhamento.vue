<script setup lang="ts">
/**
 * A política do acompanhamento depois do atendimento (guia `preparo-e-acompanhamento.md`,
 * PJ-4ROLYN): se o app pergunta ao responsável como o pet está, em quais dias depois (de 1 a 3
 * dias, cada um de 1 a 14) e para quais tipos de atendimento. Vem ligada para toda clínica
 * (consulta, cirurgia e emergência, um dia depois) até ela salvar a dela (`personalizada`).
 *
 * Ler e salvar pedem `estabelecimento.editar` (o dono e o gestor): a aba só aparece para eles. As
 * faixas vêm da API (`limites`). Vale para os atendimentos finalizados dali em diante; desligar
 * também segura as perguntas já agendadas. Dias fora da regra: 400 `POLITICA_DIAS_INVALIDOS`.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import SelectButton from 'primevue/selectbutton'
import ToggleSwitch from 'primevue/toggleswitch'
import { useToast } from 'primevue/usetoast'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  obterPoliticaDeAcompanhamento,
  salvarPoliticaDeAcompanhamento,
  type PoliticaDeAcompanhamento,
  type TipoAlvoDoAcompanhamento,
} from '@/service/parceiro/acompanhamento-service'

import '@/components/parceiro/estabelecimento/gaveta.css'

const props = defineProps<{ podeEditar: boolean }>()

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoCadastro()

const politica = ref<PoliticaDeAcompanhamento | null>(null)
const carregando = ref(true)
const erro = ref('')
const salvando = ref(false)
const tentou = ref(false)
const erroDosDias = ref('')

const ativo = ref(true)
const dias = ref<number[]>([])
const tipos = ref<TipoAlvoDoAcompanhamento[]>([])

function aplicar(atual: PoliticaDeAcompanhamento) {
  politica.value = atual
  ativo.value = atual.ativo
  dias.value = [...atual.diasApos].sort((a, b) => a - b)
  tipos.value = atual.tiposAlvo.filter((tipo): tipo is TipoAlvoDoAcompanhamento =>
    (atual.limites.tiposPossiveis as readonly string[]).includes(tipo),
  )
}

async function carregar() {
  carregando.value = true
  erro.value = ''

  try {
    aplicar(await obterPoliticaDeAcompanhamento(parceiroQuery()))
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('agenda.config.erroAoCarregar')).mensagem
  } finally {
    carregando.value = false
  }
}

onMounted(() => void carregar())

const limites = computed(() => politica.value?.limites)

const diasNoTeto = computed(() => dias.value.length >= (limites.value?.quantosMax ?? 3))
const semDia = computed(() => dias.value.length === 0)

/**
 * Os dias que dá para escolher, de `diasMin` a `diasMax`. No teto (3), os que não estão
 * escolhidos travam: para trocar, tira um primeiro.
 */
const opcoesDeDias = computed(() => {
  const faixa = limites.value
  if (!faixa) return []
  return Array.from({ length: faixa.diasMax - faixa.diasMin + 1 }, (_, i) => {
    const dia = faixa.diasMin + i
    return {
      valor: dia,
      rotulo: String(dia),
      travado: diasNoTeto.value && !dias.value.includes(dia),
    }
  })
})

const opcoesDeTipos = computed(() =>
  (limites.value?.tiposPossiveis ?? []).map((valor) => ({
    valor,
    rotulo: t(`agenda.config.tipo.kind.${valor}`),
  })),
)

function aoMudarDias(escolhidos: number[] | null) {
  erroDosDias.value = ''
  dias.value = [...(escolhidos ?? [])].sort((a, b) => a - b)
}

function aoMudarTipos(escolhidos: TipoAlvoDoAcompanhamento[] | null) {
  /* Na ordem da API, para o corpo sair sempre igual. */
  tipos.value = (limites.value?.tiposPossiveis ?? []).filter((tipo) =>
    (escolhidos ?? []).includes(tipo),
  )
}

/*
 * `Intl.ListFormat` é ES2021: o tsconfig dos testes fica no `lib` padrão, sem ele. O tipo vem
 * daqui; o navegador tem a classe (o mesmo do ConviteParaOApp).
 */
type ListaDoIntl = new (
  idioma: string,
  opcoes: { type: 'conjunction' },
) => { format(itens: string[]): string }

/** "1 e 7 dias depois": a escolha em palavras, embaixo dos dias. */
const diasEmPalavras = computed(() => {
  if (!dias.value.length) return ''
  const { ListFormat } = Intl as unknown as { ListFormat: ListaDoIntl }
  const lista = new ListFormat(rotulos.intl(), { type: 'conjunction' }).format(
    dias.value.map(String),
  )
  return t(
    'acompanhamento.politica.diasEscolhidos',
    { dias: lista },
    dias.value[dias.value.length - 1] ?? 1,
  )
})

async function salvar() {
  tentou.value = true
  erroDosDias.value = ''
  if (semDia.value) return

  salvando.value = true

  try {
    aplicar(
      await salvarPoliticaDeAcompanhamento(
        { ativo: ativo.value, diasApos: dias.value, tiposAlvo: tipos.value },
        parceiroQuery(),
      ),
    )
    tentou.value = false
    toast.add({ severity: 'success', summary: t('acompanhamento.politica.salva'), life: 3000 })
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))

    if (lido.codigo === 'POLITICA_DIAS_INVALIDOS') erroDosDias.value = lido.mensagem
    else toast.add({ severity: 'error', summary: lido.mensagem, life: 6000 })
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <section class="ui-folha ui-cartao pa" aria-labelledby="politica-acompanhamento-titulo">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-chat-circle-dots" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="politica-acompanhamento-titulo" class="ui-cartao__titulo">
          {{ t('acompanhamento.politica.titulo') }}
          <span v-if="politica && !politica.personalizada" class="ui-selo">
            {{ t('agenda.config.politica.padraoSelo') }}
          </span>
        </h2>
        <p class="ui-cartao__descricao">{{ t('acompanhamento.politica.descricao') }}</p>
      </span>
    </header>

    <p v-if="erro" class="eg__erro" role="alert">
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

    <div v-if="carregando && !politica" class="pa__esqueleto" aria-busy="true">
      <Skeleton v-for="n in 3" :key="n" height="4rem" />
    </div>

    <form v-else-if="politica && limites" class="pa__form" novalidate @submit.prevent="salvar">
      <section class="pa__grupo" aria-labelledby="pa-pergunta">
        <div class="pa__sobre">
          <h3 id="pa-pergunta" class="pa__titulo">
            {{ t('acompanhamento.politica.grupos.pergunta.titulo') }}
          </h3>
          <p class="pa__descricao">
            {{ t('acompanhamento.politica.grupos.pergunta.descricao') }}
          </p>
        </div>
        <div class="pa__campos">
          <label class="pa__chave">
            <ToggleSwitch v-model="ativo" :disabled="!props.podeEditar || salvando" />
            <span>
              <strong>{{ t('acompanhamento.politica.ativo') }}</strong>
              <small>{{
                ativo
                  ? t('acompanhamento.politica.ativoDica')
                  : t('acompanhamento.politica.desligadoDica')
              }}</small>
            </span>
          </label>
        </div>
      </section>

      <section class="pa__grupo" aria-labelledby="pa-dias">
        <div class="pa__sobre">
          <h3 id="pa-dias" class="pa__titulo">
            {{ t('acompanhamento.politica.grupos.dias.titulo') }}
          </h3>
          <p class="pa__descricao">
            {{
              t('acompanhamento.politica.grupos.dias.descricao', {
                max: limites.quantosMax,
                min: limites.diasMin,
                ate: limites.diasMax,
              })
            }}
          </p>
        </div>
        <div class="pa__campos">
          <div class="eg__secao">
            <span id="pa-dias-rotulo" class="eg__rotulo">{{
              t('acompanhamento.politica.diasRotulo')
            }}</span>
            <SelectButton
              class="pa__escolha pa__dias"
              :model-value="dias"
              :options="opcoesDeDias"
              option-label="rotulo"
              option-value="valor"
              option-disabled="travado"
              multiple
              aria-labelledby="pa-dias-rotulo"
              :invalid="(tentou && semDia) || Boolean(erroDosDias)"
              :disabled="!props.podeEditar || salvando"
              @update:model-value="aoMudarDias"
            >
              <template #option="{ option }">
                <span
                  :title="t('acompanhamento.politica.diaDepois', { n: option.valor }, option.valor)"
                >
                  {{ option.rotulo }}
                </span>
              </template>
            </SelectButton>
            <small v-if="erroDosDias" class="eg__invalido" role="alert">{{ erroDosDias }}</small>
            <small v-else-if="tentou && semDia" class="eg__invalido">{{
              t('acompanhamento.politica.faltaDia')
            }}</small>
            <small v-else class="eg__dica">{{ diasEmPalavras }}</small>
          </div>
        </div>
      </section>

      <section class="pa__grupo" aria-labelledby="pa-tipos">
        <div class="pa__sobre">
          <h3 id="pa-tipos" class="pa__titulo">
            {{ t('acompanhamento.politica.grupos.tipos.titulo') }}
          </h3>
          <p class="pa__descricao">
            {{ t('acompanhamento.politica.grupos.tipos.descricao') }}
          </p>
        </div>
        <div class="pa__campos">
          <div class="eg__secao">
            <span id="pa-tipos-rotulo" class="eg__rotulo">{{
              t('acompanhamento.politica.tiposRotulo')
            }}</span>
            <SelectButton
              class="pa__escolha"
              :model-value="tipos"
              :options="opcoesDeTipos"
              option-label="rotulo"
              option-value="valor"
              multiple
              aria-labelledby="pa-tipos-rotulo"
              :disabled="!props.podeEditar || salvando"
              @update:model-value="aoMudarTipos"
            />
            <small class="eg__dica">{{
              tipos.length
                ? t('acompanhamento.politica.tiposDica')
                : t('acompanhamento.politica.semTipo')
            }}</small>
          </div>
        </div>
      </section>

      <footer v-if="props.podeEditar" class="pa__pe">
        <p class="pa__nota">
          <i class="ph ph-info" aria-hidden="true" />
          {{ t('acompanhamento.politica.daquiEmDiante') }}
        </p>
        <Button
          type="submit"
          icon="ph ph-check"
          :label="t('cadastro.salvar')"
          :loading="salvando"
        />
      </footer>
    </form>
  </section>
</template>

<style scoped>
.pa {
  display: grid;
  gap: 16px;
  container: politica-acompanhamento / inline-size;
}

.pa__esqueleto {
  display: grid;
  gap: 16px;
}

.pa__form {
  display: grid;
}

/* O desenho da Política da clínica: o que o assunto muda à esquerda, os campos à direita. */
.pa__grupo {
  display: grid;
  gap: 14px 40px;
  padding: 20px 0;
}

.pa__grupo + .pa__grupo {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.pa__grupo:first-child {
  padding-top: 4px;
}

@container politica-acompanhamento (min-width: 760px) {
  .pa__grupo {
    grid-template-columns: minmax(14rem, 20rem) minmax(0, 1fr);
  }
}

.pa__sobre {
  display: grid;
  align-content: start;
  gap: 4px;
}

.pa__titulo {
  margin: 0;
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 650;
  line-height: 1.35;
}

.pa__descricao {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.pa__campos {
  display: grid;
  gap: 18px;
  align-items: start;
}

.pa__chave {
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
}

.pa__chave :deep(.p-toggleswitch) {
  flex: 0 0 auto;
}

.pa__chave span {
  display: grid;
  gap: 2px;
}

.pa__chave strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.pa__chave small {
  color: var(--tinta-2);
  font-size: 13px;
}

/* O trilho do segmento cabe na largura: quebra a linha em vez de vazar. */
.pa__escolha {
  flex-wrap: wrap;
  justify-self: start;
  max-width: 100%;
}

/*
 * No teto de 3 dias, os outros travam: ficam no trilho, só apagados (o papel do tema para o
 * desabilitado parecia uma escolha).
 */
.pa__escolha :deep(.p-togglebutton:disabled:not(.p-togglebutton-checked)),
.pa__escolha :deep(.p-togglebutton:disabled:not(.p-togglebutton-checked) .p-togglebutton-content) {
  border-color: transparent;
  background: transparent;
  color: var(--tinta-3);
}

/* Os dias são números: segmentos do mesmo tamanho. */
.pa__dias :deep(.p-togglebutton) {
  min-width: 2.5rem;
}

.pa__pe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 18px;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.pa__nota {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
}
</style>
