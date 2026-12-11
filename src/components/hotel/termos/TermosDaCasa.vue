<script setup lang="ts">
/**
 * "A casa › Termos" (spec B3, Nevo PJ-7TH43K): os termos que o responsável aceita ao pedir a
 * hospedagem, por assunto como a Política (à esquerda o que o assunto muda, à direita os campos).
 *
 * - **Pedir o aceite:** a chave grava na hora (só o `ativo` muda; a versão fica) e avisa. Antes da
 *   primeira publicação ela espera: ligada com o texto vazio a API recusa (`TERMOS_SEM_TEXTO`).
 * - **O texto:** o título e o texto (até 20.000, com o contador). Depois da primeira publicação,
 *   "Salvar e publicar" só acende quando o título ou o texto mudou e avisa antes que nasce a versão
 *   seguinte; quem já aceitou continua com a versão que aceitou. Na primeira vez ele fica aceso:
 *   sem texto, o campo fica vermelho e recebe o cursor (nunca "clico e nada acontece").
 * - **Versões anteriores:** a lista das publicações, cada uma abre o texto inteiro.
 *
 * O vazio (nunca publicado) ensina e oferece "Começar de um modelo" (`modelo-dos-termos.ts`) ou
 * "Escrever do zero". "Como o responsável lê" abre a prévia do que está no editor.
 *
 * A fase vem da tela da casa: `lendo` (esqueleto), `sem-rota` (a API ainda não tem a rota, só fora
 * da produção: a aba acende quando ela chegar) e `erro` (tentar de novo).
 */
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Skeleton from 'primevue/skeleton'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useAvisosDaCasa } from '@/components/hotel/casa/useAvisosDaCasa'
import { useRotulosDoQuestionario } from '@/components/hotel/questionario/useRotulosDoQuestionario'
import UiLinhasCarregando from '@/components/ui/UiLinhasCarregando.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  listarVersoesDosTermos,
  salvarTermos,
  TERMOS_TEXTO_MAX,
  TERMOS_TITULO_MAX,
  TERMOS_TITULO_MIN,
  type TermosDaCasa,
  type VersaoDosTermos,
} from '@/service/parceiro/hotel-termos-service'

import { TEXTO_DO_MODELO, TITULO_DO_MODELO } from './modelo-dos-termos'
import PreviaDosTermosGaveta from './PreviaDosTermosGaveta.vue'
import { mudouOTexto, problemasDosTermos, usoDoLimite } from './termos'
import VersaoDosTermosGaveta from './VersaoDosTermosGaveta.vue'

type Fase = 'lendo' | 'pronta' | 'sem-rota' | 'erro'

const props = defineProps<{
  termos: TermosDaCasa | null
  fase: Fase
  erro: string
  podeEditar: boolean
}>()
const emit = defineEmits<{ salvo: [termos: TermosDaCasa]; 'tentar-de-novo': [] }>()

const { t } = useI18n()
const rotulos = useRotulosDoQuestionario()
const { avisar, avisarErro } = useAvisosDaCasa()
const { parceiroQuery } = useParceiroPortal()

/* ------------------------------------------------------------------------------- o rascunho */

const titulo = ref('')
const texto = ref('')
const tentou = ref(false)
const salvando = ref(false)
/** A casa nunca publicou e escolheu como começar (modelo ou do zero): o editor aparece. */
const escrevendo = ref(false)

/*
 * O rascunho volta ao publicado quando a versão muda (abriu a aba, publicou). Ligar ou desligar o
 * aceite não muda a versão e não mexe no que está sendo escrito.
 */
watch(
  () => props.termos?.versao,
  () => {
    const atuais = props.termos
    if (!atuais) return
    titulo.value = atuais.titulo || TITULO_DO_MODELO
    texto.value = atuais.texto
    tentou.value = false
  },
  { immediate: true },
)

const publicado = computed(() => (props.termos?.versao ?? 0) > 0)
const mostraEditor = computed(() => publicado.value || escrevendo.value)

function comecar(doModelo: boolean) {
  titulo.value = doModelo ? TITULO_DO_MODELO : titulo.value || TITULO_DO_MODELO
  texto.value = doModelo ? TEXTO_DO_MODELO : ''
  escrevendo.value = true
  void nextTick(() => {
    const campo = document.getElementById('td-texto')
    if (!(campo instanceof HTMLTextAreaElement)) return
    campo.focus()
    /* O modelo se lê do começo: o cursor e a rolagem no topo, não no fim do texto. */
    campo.setSelectionRange(0, 0)
    campo.scrollTop = 0
  })
}

const rascunho = computed(() => ({ titulo: titulo.value, texto: texto.value }))
const problemas = computed(() => problemasDosTermos(rascunho.value))
const mudou = computed(() => (props.termos ? mudouOTexto(rascunho.value, props.termos) : false))
const proximaVersao = computed(() => (props.termos?.versao ?? 0) + 1)

function mensagem(campo: 'titulo' | 'texto') {
  if (!tentou.value) return ''
  switch (problemas.value[campo]) {
    case 'tituloCurto':
      return t('termosDoHotel.campos.tituloCurto', { min: TERMOS_TITULO_MIN })
    case 'tituloLongo':
      return t('termosDoHotel.campos.tituloLongo', { max: TERMOS_TITULO_MAX })
    case 'textoVazio':
      return t('termosDoHotel.campos.textoVazio')
    case 'textoLongo':
      return t('termosDoHotel.campos.textoLongo', { max: rotulos.numero(TERMOS_TEXTO_MAX) })
    default:
      return ''
  }
}

const contador = computed(() =>
  t('termosDoHotel.campos.contador', {
    n: rotulos.numero(texto.value.length),
    max: rotulos.numero(TERMOS_TEXTO_MAX),
  }),
)
const tomDoContador = computed(() => {
  const uso = usoDoLimite(texto.value)
  return uso >= 1 ? 'td__contador--cheio' : uso >= 0.9 ? 'td__contador--perto' : ''
})

async function publicar() {
  tentou.value = true
  const atuais = props.termos
  if (!atuais) return
  if (problemas.value.titulo || problemas.value.texto) {
    await nextTick()
    const campo = document.getElementById(problemas.value.titulo ? 'td-titulo' : 'td-texto')
    campo?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    campo?.focus()
    return
  }
  salvando.value = true
  try {
    const novos = await salvarTermos(
      { ativo: atuais.ativo, titulo: titulo.value.trim(), texto: texto.value.trim() },
      parceiroQuery(),
    )
    escrevendo.value = false
    emit('salvo', novos)
    avisar(t('termosDoHotel.avisos.publicados', { versao: novos.versao }))
    void carregarVersoes(novos.versao)
  } catch (err) {
    avisarErro(err)
  } finally {
    salvando.value = false
  }
}

function desfazer() {
  const atuais = props.termos
  if (!atuais) return
  titulo.value = atuais.titulo || TITULO_DO_MODELO
  texto.value = atuais.texto
  tentou.value = false
}

/* -------------------------------------------------------------------------- pedir o aceite */

/** A chave muda na hora; volta se a API recusar. */
const aceiteNaTela = ref<boolean | null>(null)
const ligando = ref(false)
const aceite = computed(() => aceiteNaTela.value ?? props.termos?.ativo ?? false)

async function mudarAceite(ligar: boolean) {
  const atuais = props.termos
  if (!atuais || ligando.value || ligar === atuais.ativo) return
  aceiteNaTela.value = ligar
  ligando.value = true
  try {
    const novos = await salvarTermos(
      { ativo: ligar, titulo: atuais.titulo, texto: atuais.texto },
      parceiroQuery(),
    )
    emit('salvo', novos)
    avisar(
      ligar ? t('termosDoHotel.avisos.aceiteLigado') : t('termosDoHotel.avisos.aceiteDesligado'),
    )
  } catch (err) {
    avisarErro(err)
  } finally {
    aceiteNaTela.value = null
    ligando.value = false
  }
}

const vigor = computed(() => {
  const atuais = props.termos
  if (!atuais || !atuais.versao) return ''
  const quando = rotulos.quando(atuais.publicadoEm)
  return atuais.publicadoPorNome
    ? t('termosDoHotel.vigor.publicadaPor', { quando, nome: atuais.publicadoPorNome })
    : t('termosDoHotel.vigor.publicada', { quando })
})

/* -------------------------------------------------------------------- versões anteriores */

const versoes = ref<VersaoDosTermos[] | null>(null)
const lendoVersoes = ref(false)
const erroDasVersoes = ref('')
let leituraDasVersoes = 0
/* O erro das versões fica escrito no lugar delas, sem aviso: ninguém clicou em nada. */

async function carregarVersoes(atual = props.termos?.versao ?? 0) {
  const minha = ++leituraDasVersoes
  erroDasVersoes.value = ''
  if (atual < 2) {
    versoes.value = []
    return
  }
  lendoVersoes.value = true
  try {
    const lidas = await listarVersoesDosTermos(parceiroQuery())
    if (minha === leituraDasVersoes) versoes.value = lidas
  } catch (err) {
    if (minha === leituraDasVersoes) {
      versoes.value = null
      erroDasVersoes.value = lerErroDoCadastro(err, t('termosDoHotel.versoes.erro')).mensagem
    }
  } finally {
    if (minha === leituraDasVersoes) lendoVersoes.value = false
  }
}

watch(
  () => [props.fase, props.termos?.versao] as const,
  ([fase]) => {
    if (fase === 'pronta' && versoes.value === null && !lendoVersoes.value) void carregarVersoes()
  },
  { immediate: true },
)

const anteriores = computed(() =>
  (versoes.value ?? []).filter((v) => v.versao !== props.termos?.versao),
)

const lendoUma = ref(false)
const versaoAberta = ref<number | null>(null)

function abrirVersao(versao: number) {
  versaoAberta.value = versao
  lendoUma.value = true
}

function metaDaVersao(v: VersaoDosTermos) {
  const quando = rotulos.quando(v.publicadoEm)
  return v.publicadoPorNome
    ? t('termosDoHotel.vigor.publicadaPor', { quando, nome: v.publicadoPorNome })
    : t('termosDoHotel.vigor.publicada', { quando })
}

/* ---------------------------------------------------------------------------------- prévia */

const previa = ref(false)
const desligado = computed(() => !props.podeEditar || salvando.value)
</script>

<template>
  <section
    class="ui-folha ui-cartao td"
    aria-labelledby="termos-titulo"
    :aria-busy="fase === 'lendo'"
    data-termos
  >
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-signature" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="termos-titulo" class="ui-cartao__titulo">{{ t('termosDoHotel.titulo') }}</h2>
        <p class="ui-cartao__descricao">{{ t('termosDoHotel.descricao') }}</p>
      </span>
    </header>

    <div v-if="fase === 'lendo'" class="td__esqueleto" :aria-label="t('termosDoHotel.carregando')">
      <div v-for="n in 2" :key="n" class="td__grupo">
        <div class="td__sobre">
          <Skeleton width="9rem" height="1rem" />
          <Skeleton width="15rem" height="0.8rem" />
        </div>
        <div class="td__campos">
          <Skeleton width="100%" height="2.5rem" />
          <Skeleton v-if="n === 2" width="100%" height="12rem" />
        </div>
      </div>
    </div>

    <UiVazioIlustrado
      v-else-if="fase === 'sem-rota'"
      aninhado
      icone="ph ph-plug"
      :titulo="t('termosDoHotel.semRota.titulo')"
      :texto="t('termosDoHotel.semRota.texto')"
      data-termos-sem-rota
    />

    <div v-else-if="fase === 'erro'" class="td__falhou" role="alert">
      <p class="td__erro">{{ erro || t('termosDoHotel.erro') }}</p>
      <Button
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-arrow-clockwise"
        :label="t('casaDoHotel.tentarDeNovo')"
        @click="emit('tentar-de-novo')"
      />
    </div>

    <UiVazioIlustrado
      v-else-if="termos && !mostraEditor"
      aninhado
      icone="ph ph-signature"
      :titulo="t('termosDoHotel.vazio.titulo')"
      :texto="podeEditar ? t('termosDoHotel.vazio.texto') : t('termosDoHotel.vazio.leitura')"
      data-termos-vazio
    >
      <template v-if="podeEditar" #acao>
        <div class="td__comecar">
          <Button
            type="button"
            icon="ph ph-file-text"
            :label="t('termosDoHotel.vazio.modelo')"
            data-comecar-do-modelo
            @click="comecar(true)"
          />
          <Button
            type="button"
            severity="secondary"
            outlined
            icon="ph ph-pencil-simple"
            :label="t('termosDoHotel.vazio.zero')"
            data-escrever-do-zero
            @click="comecar(false)"
          />
        </div>
      </template>
    </UiVazioIlustrado>

    <form v-else-if="termos" class="td__form" novalidate @submit.prevent="publicar">
      <section class="td__grupo" aria-labelledby="td-aceite-titulo">
        <div class="td__sobre">
          <h3 id="td-aceite-titulo" class="td__titulo">{{ t('termosDoHotel.aceite.titulo') }}</h3>
          <p class="td__descricao">{{ t('termosDoHotel.aceite.descricao') }}</p>
        </div>
        <div class="td__campos">
          <p v-if="publicado" class="td__vigor" data-versao-em-vigor>
            <span class="ui-selo ui-selo--ok">{{
              t('termosDoHotel.vigor.selo', { versao: termos.versao })
            }}</span>
            <span>{{ vigor }}</span>
          </p>
          <p v-else class="td__vigor">
            <span class="ui-selo ui-selo--contorno">{{ t('termosDoHotel.vigor.nunca') }}</span>
          </p>
          <label class="td__chave" for="td-aceite">
            <ToggleSwitch
              :model-value="aceite"
              input-id="td-aceite"
              :disabled="!podeEditar || !publicado || ligando"
              data-pedir-aceite
              @update:model-value="mudarAceite"
            />
            <span>
              <strong>
                {{ t('termosDoHotel.aceite.chave') }}
                <i
                  v-if="ligando"
                  class="ph ph-circle-notch td__girando"
                  role="status"
                  :aria-label="t('termosDoHotel.aceite.gravando')"
                />
              </strong>
              <small>{{
                !publicado
                  ? t('termosDoHotel.aceite.antesDePublicar')
                  : aceite
                    ? t('termosDoHotel.aceite.ligado')
                    : t('termosDoHotel.aceite.desligado')
              }}</small>
            </span>
          </label>
        </div>
      </section>

      <section class="td__grupo" aria-labelledby="td-texto-titulo">
        <div class="td__sobre">
          <h3 id="td-texto-titulo" class="td__titulo">{{ t('termosDoHotel.texto.titulo') }}</h3>
          <p class="td__descricao">{{ t('termosDoHotel.texto.descricao') }}</p>
        </div>
        <div class="td__campos">
          <div class="eg__secao">
            <label class="eg__rotulo" for="td-titulo">{{ t('termosDoHotel.campos.titulo') }}</label>
            <InputText
              id="td-titulo"
              v-model="titulo"
              :maxlength="TERMOS_TITULO_MAX"
              :invalid="Boolean(mensagem('titulo'))"
              :disabled="desligado"
              aria-describedby="td-titulo-ajuda"
              data-titulo-dos-termos
            />
            <small v-if="mensagem('titulo')" id="td-titulo-ajuda" class="eg__invalido">{{
              mensagem('titulo')
            }}</small>
          </div>
          <div class="eg__secao">
            <label class="eg__rotulo" for="td-texto">{{ t('termosDoHotel.campos.texto') }}</label>
            <Textarea
              id="td-texto"
              v-model="texto"
              rows="16"
              :maxlength="TERMOS_TEXTO_MAX"
              :placeholder="t('termosDoHotel.campos.textoExemplo')"
              :invalid="Boolean(mensagem('texto'))"
              :disabled="desligado"
              aria-describedby="td-texto-ajuda td-contador"
              class="td__texto"
              data-texto-dos-termos
            />
            <span class="td__rodape-do-texto">
              <small v-if="mensagem('texto')" id="td-texto-ajuda" class="eg__invalido">{{
                mensagem('texto')
              }}</small>
              <small v-else id="td-texto-ajuda" class="eg__dica">{{
                t('termosDoHotel.campos.textoDica')
              }}</small>
              <small id="td-contador" class="td__contador" :class="tomDoContador" data-contador>{{
                contador
              }}</small>
            </span>
          </div>
        </div>
      </section>

      <section v-if="termos.versao >= 2" class="td__grupo" aria-labelledby="td-versoes-titulo">
        <div class="td__sobre">
          <h3 id="td-versoes-titulo" class="td__titulo">{{ t('termosDoHotel.versoes.titulo') }}</h3>
          <p class="td__descricao">{{ t('termosDoHotel.versoes.descricao') }}</p>
        </div>
        <div class="td__campos td__campos--lista">
          <UiLinhasCarregando
            v-if="lendoVersoes && !versoes"
            :linhas="2"
            com-acao
            :rotulo="t('termosDoHotel.versoes.lendo')"
          />
          <div v-else-if="erroDasVersoes" class="td__falhou td__falhou--curto" role="alert">
            <p class="td__erro">{{ erroDasVersoes }}</p>
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-arrow-clockwise"
              :label="t('casaDoHotel.tentarDeNovo')"
              @click="carregarVersoes()"
            />
          </div>
          <ul v-else class="ui-lista" data-versoes-anteriores>
            <li v-for="v in anteriores" :key="v.versao" class="ui-linha">
              <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
                <i class="ph ph-clock-counter-clockwise" />
              </span>
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo">{{
                  t('termosDoHotel.versoes.versao', { versao: v.versao })
                }}</strong>
                <span class="ui-linha__meta">{{ metaDaVersao(v) }}</span>
              </span>
              <span class="ui-linha__fim">
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-book-open"
                  :label="t('termosDoHotel.versoes.ler')"
                  :aria-label="t('termosDoHotel.versoes.lerDe', { versao: v.versao })"
                  :data-ler-versao="v.versao"
                  @click="abrirVersao(v.versao)"
                />
              </span>
            </li>
          </ul>
        </div>
      </section>

      <footer class="td__pe">
        <p class="td__nota" :class="{ 'td__nota--mudou': mudou || !publicado }" data-nota-da-versao>
          <i
            :class="mudou || !publicado ? 'ph ph-info' : 'ph ph-check-circle'"
            aria-hidden="true"
          />
          <span>{{
            !publicado
              ? t('termosDoHotel.publicar.primeira')
              : mudou
                ? t('termosDoHotel.publicar.nasce', { versao: proximaVersao })
                : t('termosDoHotel.publicar.semMudanca', { versao: termos.versao })
          }}</span>
        </p>
        <span class="td__botoes">
          <Button
            type="button"
            severity="secondary"
            outlined
            icon="ph ph-eye"
            :label="t('termosDoHotel.previa.abrir')"
            :disabled="!texto.trim()"
            data-ver-previa-dos-termos
            @click="previa = true"
          />
          <Button
            v-if="podeEditar && mudou && publicado"
            type="button"
            severity="secondary"
            outlined
            icon="ph ph-arrow-counter-clockwise"
            :label="t('termosDoHotel.publicar.desfazer')"
            :disabled="salvando"
            @click="desfazer"
          />
          <Button
            v-if="podeEditar"
            type="submit"
            icon="ph ph-check"
            :label="t('termosDoHotel.publicar.botao')"
            :loading="salvando"
            :disabled="publicado && !mudou"
            data-publicar-termos
          />
        </span>
      </footer>
    </form>

    <PreviaDosTermosGaveta v-model:visible="previa" :titulo="titulo" :texto="texto" />
    <VersaoDosTermosGaveta v-model:visible="lendoUma" :versao="versaoAberta" />
  </section>
</template>

<style scoped>
.td {
  container: termos-da-casa / inline-size;
}

.td__form {
  display: grid;
}

/* Um assunto por faixa: à esquerda o que ele muda, à direita os campos (a Política). */
.td__grupo {
  display: grid;
  gap: 14px 40px;
  padding: 20px 0;
}

.td__grupo + .td__grupo {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.td__grupo:first-child {
  padding-top: 4px;
}

@container termos-da-casa (min-width: 760px) {
  .td__grupo {
    grid-template-columns: minmax(14rem, 20rem) minmax(0, 1fr);
  }
}

.td__sobre {
  display: grid;
  align-content: start;
  gap: 4px;
}

.td__titulo {
  margin: 0;
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 650;
  line-height: 1.35;
}

.td__descricao {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.td__campos {
  display: grid;
  align-content: start;
  gap: 18px;
  min-width: 0;
}

.td__campos--lista {
  gap: 0;
}

.td__campos :deep(.p-inputtext),
.td__campos :deep(.p-textarea) {
  width: 100%;
}

.td__texto {
  min-height: 16rem;
  resize: vertical;
  font-size: 14.5px;
  line-height: 1.55;
}

.td__rodape-do-texto {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 16px;
}

.td__contador {
  margin-inline-start: auto;
  color: var(--tinta-2);
  font-family: var(--font-dados);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.td__contador--perto {
  color: var(--atencao-tinta);
}

.td__contador--cheio {
  color: var(--risco-tinta);
}

.td__vigor {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.td__chave {
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
}

.td__chave :deep(.p-toggleswitch) {
  flex: 0 0 auto;
}

.td__chave > span {
  display: grid;
  gap: 2px;
}

.td__chave strong {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.td__chave small {
  color: var(--tinta-2);
  font-size: 13px;
}

.td__girando {
  color: var(--tinta-2);
  font-size: 0.95rem;
  animation: td-girar 900ms linear infinite;
}

@keyframes td-girar {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .td__girando {
    animation: none;
  }
}

.td__pe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 18px;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.td__nota {
  display: inline-flex;
  align-items: flex-start;
  gap: 8px;
  max-width: 40rem;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.td__nota i {
  margin-top: 2px;
}

.td__nota--mudou {
  color: var(--tinta);
}

.td__nota--mudou i {
  color: var(--atencao-tinta);
}

.td__botoes {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
}

.td__comecar {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
}

.td__esqueleto {
  display: grid;
}

.td__falhou {
  display: grid;
  justify-items: start;
  gap: 12px;
  padding: 4px 10px 12px;
}

.td__falhou--curto {
  padding: 0;
}

.td__erro {
  margin: 0;
  color: var(--risco-tinta);
  font-size: 13.5px;
}
</style>
