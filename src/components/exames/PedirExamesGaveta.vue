<script setup lang="ts">
/**
 * Pedir exames no atendimento (PJ-P5V8I0; guia `exames-estruturados.md`, "Corpos"): os do catálogo
 * da clínica (globais e os dela) e, fora dele, pelo nome. De 1 a 20 por pedido, com a suspeita
 * clínica, o laboratório, a marca de urgente e, se a pessoa quiser, o PDF do pedido para assinar.
 *
 * Antes de mandar, a gaveta espera o salvamento automático do atendimento: o pedido sobe a versão do
 * rascunho, e quem chama relê o atendimento depois (`pedido`).
 */
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import InputText from 'primevue/inputtext'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import { lerPacote, type Exame } from '@/service/parceiro/catalogos-service'
import {
  EXAMES_POR_PEDIDO_MAX,
  INDICACAO_MAX,
  LABORATORIO_MAX,
  lerErroDoExame,
  NOME_LIVRE_MAX,
  pedirExames,
  type NovoPedido,
  type PedidoDeExame,
} from '@/service/parceiro/exames-service'

const props = defineProps<{
  atendimentoId: string
  esperarGravar: () => Promise<unknown>
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ pedido: [pedido: PedidoDeExame] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const chaveador = criarChaveadorDeIdempotencia()

const catalogo = ref<Exame[]>([])
const carregandoCatalogo = ref(false)
const erroDoCatalogo = ref('')
const busca = ref('')
const escolhidos = ref<string[]>([])
const livres = ref<string[]>([])
const novoLivre = ref('')
const urgente = ref(false)
const indicacao = ref('')
const laboratorio = ref('')
const gerarDocumento = ref(false)
const tentou = ref(false)
const enviando = ref(false)
const erro = ref('')

async function carregarCatalogo() {
  carregandoCatalogo.value = true
  erroDoCatalogo.value = ''
  try {
    const pacote = await lerPacote(parceiroQuery())
    catalogo.value = pacote.exames.filter((exame) => exame.ativo)
  } catch (err) {
    erroDoCatalogo.value = lerErroDoExame(err, t('exames.pedir.erroDoCatalogo')).mensagem
  } finally {
    carregandoCatalogo.value = false
  }
}

watch(aberta, (agora) => {
  if (!agora) return
  busca.value = ''
  escolhidos.value = []
  livres.value = []
  novoLivre.value = ''
  urgente.value = false
  indicacao.value = ''
  laboratorio.value = ''
  gerarDocumento.value = false
  tentou.value = false
  erro.value = ''
  if (!catalogo.value.length) void carregarCatalogo()
})

const GRUPOS = ['LABORATORIO', 'IMAGEM', 'OUTROS'] as const

/** Sem acento e sem caixa: "hemo" acha "Hemograma", "urinalise" acha "Urinálise". */
function simples(texto: string) {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

const grupos = computed(() => {
  const termo = simples(busca.value.trim())
  const visiveis = catalogo.value.filter((exame) => !termo || simples(exame.nome).includes(termo))
  return GRUPOS.map((grupo) => ({
    grupo,
    exames: visiveis
      .filter((exame) => exame.grupo === grupo)
      .sort((a, b) => a.nome.localeCompare(b.nome)),
  })).filter((item) => item.exames.length)
})

const total = computed(() => escolhidos.value.length + livres.value.length)
const cheio = computed(() => total.value >= EXAMES_POR_PEDIDO_MAX)

function alternar(exameId: string, marcado: boolean) {
  if (marcado) {
    if (!escolhidos.value.includes(exameId) && !cheio.value) {
      escolhidos.value = [...escolhidos.value, exameId]
    }
    return
  }
  escolhidos.value = escolhidos.value.filter((item) => item !== exameId)
}

function adicionarLivre() {
  const nome = novoLivre.value.trim()
  if (!nome || cheio.value) return
  if (!livres.value.some((item) => simples(item) === simples(nome))) {
    livres.value = [...livres.value, nome]
  }
  novoLivre.value = ''
}

function tirarLivre(indice: number) {
  livres.value = livres.value.filter((_, i) => i !== indice)
}

const nomesEscolhidos = computed(() =>
  escolhidos.value
    .map((exameId) => catalogo.value.find((exame) => exame.id === exameId)?.nome)
    .filter((nome): nome is string => Boolean(nome)),
)

const valido = computed(() => total.value > 0 && total.value <= EXAMES_POR_PEDIDO_MAX)

async function pedir() {
  tentou.value = true
  erro.value = ''
  if (!valido.value) return
  enviando.value = true
  const corpo: NovoPedido = {
    exames: [
      ...escolhidos.value.map((exameId) => ({ exameId })),
      ...livres.value.map((nome) => ({ nome })),
    ],
    urgente: urgente.value,
    gerarDocumento: gerarDocumento.value,
    ...(indicacao.value.trim() ? { indicacao: indicacao.value.trim() } : {}),
    ...(laboratorio.value.trim() ? { laboratorio: laboratorio.value.trim() } : {}),
  }
  try {
    /* O pedido sobe a versão do rascunho: o que falta gravar vai antes. */
    await props.esperarGravar()
    const pedido = await pedirExames(
      props.atendimentoId,
      corpo,
      chaveador.para(corpo),
      parceiroQuery(),
    )
    chaveador.concluir()
    aberta.value = false
    emit('pedido', pedido)
  } catch (err) {
    const lido = lerErroDoExame(err, t('exames.pedir.erro'))
    erro.value =
      lido.codigo === 'EXAME_ITENS_DEMAIS'
        ? t('exames.pedir.demais', { n: lido.limite ?? EXAMES_POR_PEDIDO_MAX })
        : lido.mensagem
  } finally {
    enviando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('exames.pedir.titulo')"
    icone="ph ph-flask"
    largura="36rem"
  >
    <form id="pedir-exames" class="eg pe" novalidate @submit.prevent="pedir">
      <section class="eg__secao" aria-labelledby="pe-catalogo">
        <span id="pe-catalogo" class="eg__rotulo">{{ t('exames.pedir.doCatalogo') }}</span>
        <InputText
          v-if="catalogo.length > 6"
          v-model="busca"
          :placeholder="t('exames.pedir.procurar')"
          :aria-label="t('exames.pedir.procurar')"
          :disabled="enviando"
        />
        <p v-if="carregandoCatalogo" class="eg__dica">{{ t('exames.pedir.carregando') }}</p>
        <p v-else-if="erroDoCatalogo" class="eg__invalido" role="alert">
          {{ erroDoCatalogo }}
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            :label="t('exames.tentarDeNovo')"
            @click="carregarCatalogo"
          />
        </p>
        <template v-else>
          <div v-for="item in grupos" :key="item.grupo" class="pe__grupo">
            <span class="eg__grupo-titulo">{{ t(`exames.grupo.${item.grupo}`) }}</span>
            <ul class="pe__lista">
              <li v-for="exame in item.exames" :key="exame.id">
                <label class="pe__opcao" :for="`pe-${exame.id}`">
                  <Checkbox
                    :model-value="escolhidos.includes(exame.id)"
                    :input-id="`pe-${exame.id}`"
                    binary
                    :disabled="enviando || (cheio && !escolhidos.includes(exame.id))"
                    @update:model-value="alternar(exame.id, Boolean($event))"
                  />
                  <span>{{ exame.nome }}</span>
                  <span v-if="exame.origem === 'PARCEIRO'" class="ui-selo ui-selo--contorno">{{
                    t('exames.pedir.daClinica')
                  }}</span>
                </label>
              </li>
            </ul>
          </div>
          <p v-if="!grupos.length" class="eg__dica">
            {{ busca.trim() ? t('exames.pedir.nadaNaBusca') : t('exames.pedir.catalogoVazio') }}
          </p>
        </template>
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="pe-livre">
          {{ t('exames.pedir.foraDoCatalogo') }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </label>
        <ul v-if="livres.length" class="pe__livres">
          <li v-for="(nome, indice) in livres" :key="`${nome}-${indice}`">
            <span>{{ nome }}</span>
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-x"
              :aria-label="t('exames.pedir.tirar', { nome })"
              :disabled="enviando"
              @click="tirarLivre(indice)"
            />
          </li>
        </ul>
        <div class="pe__novo">
          <InputText
            id="pe-livre"
            v-model="novoLivre"
            :maxlength="NOME_LIVRE_MAX"
            :placeholder="t('exames.pedir.livreDica')"
            :disabled="enviando || cheio"
            @keydown.enter.prevent="adicionarLivre"
          />
          <Button
            type="button"
            severity="secondary"
            outlined
            icon="ph ph-plus"
            :label="t('exames.pedir.adicionar')"
            :disabled="!novoLivre.trim() || cheio || enviando"
            @click="adicionarLivre"
          />
        </div>
      </section>

      <p class="pe__conta" :class="{ 'pe__conta--falta': tentou && !total }" aria-live="polite">
        <i class="ph ph-list-checks" aria-hidden="true" />
        <span v-if="total">
          {{ t('exames.pedir.escolhidos', { n: total, max: EXAMES_POR_PEDIDO_MAX }, total)
          }}<template v-if="nomesEscolhidos.length || livres.length"
            >: {{ [...nomesEscolhidos, ...livres].join(', ') }}</template
          >
        </span>
        <span v-else>{{ t('exames.pedir.nenhum') }}</span>
      </p>

      <section class="eg__secao">
        <label class="eg__rotulo" for="pe-indicacao">
          {{ t('exames.pedir.indicacao') }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </label>
        <Textarea
          id="pe-indicacao"
          v-model="indicacao"
          rows="2"
          auto-resize
          :maxlength="INDICACAO_MAX"
          :placeholder="t('exames.pedir.indicacaoDica')"
          :disabled="enviando"
        />
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="pe-laboratorio">
          {{ t('exames.pedir.laboratorio') }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </label>
        <InputText
          id="pe-laboratorio"
          v-model="laboratorio"
          :maxlength="LABORATORIO_MAX"
          :placeholder="t('exames.pedir.laboratorioDica')"
          :disabled="enviando"
        />
      </section>

      <div class="eg__grupo">
        <label class="eg__chave" for="pe-urgente">
          <span class="pe__chave-texto">
            <span class="eg__rotulo">{{ t('exames.pedir.urgente') }}</span>
            <small class="eg__dica">{{ t('exames.pedir.urgenteDica') }}</small>
          </span>
          <ToggleSwitch v-model="urgente" input-id="pe-urgente" :disabled="enviando" />
        </label>
        <label class="eg__chave" for="pe-documento">
          <span class="pe__chave-texto">
            <span class="eg__rotulo">{{ t('exames.pedir.documento') }}</span>
            <small class="eg__dica">{{ t('exames.pedir.documentoDica') }}</small>
          </span>
          <ToggleSwitch v-model="gerarDocumento" input-id="pe-documento" :disabled="enviando" />
        </label>
      </div>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </form>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('cadastro.cancelar')"
        :disabled="enviando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="pedir-exames"
        icon="ph ph-paper-plane-tilt"
        :label="total ? t('exames.pedir.confirmar', { n: total }, total) : t('exames.pedir.acao')"
        :loading="enviando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.pe__grupo {
  display: grid;
  gap: 6px;
  margin-top: 4px;
}

.pe__lista,
.pe__livres {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.pe__opcao {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  color: var(--tinta);
  font-size: 14px;
  cursor: pointer;
}

.pe__lista li + li {
  border-top: 1px solid var(--linha-suave);
}

.pe__livres li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 40px;
  color: var(--tinta);
  font-size: 14px;
  overflow-wrap: anywhere;
}

.pe__livres li + li {
  border-top: 1px solid var(--linha-suave);
}

.pe__novo {
  display: flex;
  gap: 8px;
}

.pe__novo .p-inputtext {
  flex: 1 1 auto;
}

.pe__conta {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--superficie-2);
  color: var(--tinta);
  font-size: 13.5px;
  line-height: 1.45;
}

.pe__conta i {
  margin-top: 2px;
  color: var(--tinta-2);
  font-size: 16px;
}

.pe__conta--falta {
  color: var(--risco-tinta);
}

.pe__conta--falta i {
  color: var(--risco-tinta);
}

.pe__chave-texto {
  display: grid;
  gap: 2px;
}

.eg__chave {
  cursor: pointer;
}
</style>
