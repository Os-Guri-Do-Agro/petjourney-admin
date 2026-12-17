<script setup lang="ts">
/**
 * A conversa do chamado (`/suporte/chamados/:id`; guia `ajuda-tour-e-suporte.md`, 1.4; PJ-8ZNMEC):
 * as 50 mensagens mais novas, "Ver mensagens anteriores" pelo cursor, os anexos pela URL de 15
 * minutos, responder, "Meu problema foi resolvido" e o fechado sem caixa de resposta.
 *
 * O texto das mensagens é texto puro: vai por interpolação, com as quebras de linha (pre-wrap), e
 * nunca como HTML. Datas no fuso da clínica (`fuso` do chamado).
 *
 * Responder um resolvido reabre até `reabrirAte`; no teto de chamados em andamento a API recusa
 * (409 `SUPORTE_LIMITE_DE_ABERTOS`) e o texto fica na caixa com a frase dela.
 */
import Button from 'primevue/button'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRouter } from 'vue-router'

import UiLinhasCarregando from '@/components/ui/UiLinhasCarregando.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import { INTL_LOCALE, type Locale } from '@/i18n/locales'
import { ApiError } from '@/service/api'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import {
  LIMITES_DO_CHAMADO as L,
  lerChamado,
  mensagensAnteriores,
  resolverChamado,
  responderChamado,
  urlDoAnexoDoChamado,
  type AnexoDoChamado,
  type Chamado,
  type MensagemDoChamado,
} from '@/service/parceiro/suporte-service'
import { useParceiroStore } from '@/stores/parceiro'
import { abrirAbaVazia, levarAoArquivo, paraAbrirNaAba } from '@/utils/arquivo-assinado'

import '@/components/parceiro/estabelecimento/gaveta.css'

import { chamadoAvisado } from './avisos-do-suporte'
import NovoChamadoGaveta from './NovoChamadoGaveta.vue'
import { useRotulosDoSuporte } from './useRotulosDoSuporte'

const props = defineProps<{ id: string }>()

const { t, locale } = useI18n()
const router = useRouter()
const toast = useToast()
const store = useParceiroStore()
const rotulos = useRotulosDoSuporte()

const chamado = ref<Chamado | null>(null)
const mensagens = ref<MensagemDoChamado[]>([])
const maisAntigas = ref<string | null>(null)
const erroDeLeitura = ref('')
const carregandoAnteriores = ref(false)
const resolvendo = ref(false)
const abrindo = ref<string | null>(null)

const resposta = ref('')
const enviando = ref(false)
const tentou = ref(false)
const erroDaResposta = ref('')
const chaveador = criarChaveadorDeIdempotencia()

const novoAberto = ref(false)

function params() {
  return store.parceiroId ? { parceiroId: store.parceiroId } : undefined
}

function frase(e: unknown) {
  return e instanceof ApiError ? e.message : String(e)
}

function codigoDe(e: unknown) {
  return e instanceof ApiError ? e.codigo : undefined
}

function aplicar(novo: Chamado) {
  chamado.value = novo
  mensagens.value = novo.mensagens
  maisAntigas.value = novo.maisAntigas
}

async function carregar() {
  erroDeLeitura.value = ''
  try {
    aplicar(await lerChamado(props.id, params()))
  } catch (e) {
    /* Chamado de outra clínica, de outro membro ou que não existe: de volta para a lista. */
    if (codigoDe(e) === 'OWNERSHIP_FORBIDDEN') {
      toast.add({ severity: 'warn', summary: frase(e), life: 6000 })
      void router.replace('/suporte/chamados')
      return
    }
    erroDeLeitura.value = frase(e)
  }
}

watch(
  () => props.id,
  () => {
    chamado.value = null
    resposta.value = ''
    erroDaResposta.value = ''
    tentou.value = false
    void carregar()
  },
  { immediate: true },
)

/*
 * O toque no aviso deste chamado no sino (PJ-N6I3HU) com a conversa já aberta: a rota não muda,
 * então relê aqui, e a resposta nova do suporte aparece. O texto da caixa fica.
 */
watch(chamadoAvisado, (avisado) => {
  if (avisado?.id === props.id) void carregar()
})

async function verAnteriores() {
  if (!maisAntigas.value || carregandoAnteriores.value) return
  carregandoAnteriores.value = true
  try {
    const pagina = await mensagensAnteriores(props.id, maisAntigas.value, params())
    mensagens.value = [...pagina.mensagens, ...mensagens.value]
    maisAntigas.value = pagina.maisAntigas
  } catch (e) {
    /* O cursor não é deste chamado (a conversa mudou): lê o detalhe de novo. */
    if (codigoDe(e) === 'CURSOR_INVALIDO') await carregar()
    else toast.add({ severity: 'error', summary: frase(e), life: 6000 })
  } finally {
    carregandoAnteriores.value = false
  }
}

const respostaLimpa = computed(() => resposta.value.trim())
const respostaValida = computed(
  () => respostaLimpa.value.length >= 1 && respostaLimpa.value.length <= L.respostaMax,
)

async function responder() {
  if (enviando.value) return
  tentou.value = true
  erroDaResposta.value = ''
  if (!respostaValida.value) return

  const corpo = { texto: respostaLimpa.value }
  enviando.value = true
  try {
    aplicar(await responderChamado(props.id, corpo.texto, chaveador.para(corpo), params()))
    chaveador.concluir()
    resposta.value = ''
    tentou.value = false
  } catch (e) {
    /* O texto fica na caixa em qualquer recusa; o fechado relê o chamado (some a caixa). */
    erroDaResposta.value = frase(e)
    if (codigoDe(e) === 'SUPORTE_CHAMADO_FECHADO') await carregar()
  } finally {
    enviando.value = false
  }
}

async function resolver() {
  if (resolvendo.value) return
  resolvendo.value = true
  try {
    aplicar(await resolverChamado(props.id, params()))
    toast.add({ severity: 'success', summary: t('suporteDoPortal.conversa.resolvido'), life: 5000 })
  } catch (e) {
    toast.add({ severity: 'error', summary: frase(e), life: 6000 })
    if (codigoDe(e) === 'SUPORTE_TRANSICAO_INVALIDA') await carregar()
  } finally {
    resolvendo.value = false
  }
}

async function abrirAnexo(anexo: AnexoDoChamado) {
  abrindo.value = anexo.id
  const janela = abrirAbaVazia()
  try {
    const { url } = await urlDoAnexoDoChamado(props.id, anexo.id, params())
    levarAoArquivo(janela, paraAbrirNaAba(url))
  } catch (e) {
    janela?.close()
    toast.add({ severity: 'error', summary: frase(e), life: 6000 })
  } finally {
    abrindo.value = null
  }
}

function aoAbrirNovo(novo: Chamado) {
  toast.add({
    severity: 'success',
    summary: t('suporteDoPortal.novo.abertoTitulo'),
    detail: t('suporteDoPortal.novo.abertoTexto', { protocolo: novo.protocolo }),
    life: 9000,
  })
  void router.push(`/suporte/chamados/${novo.id}`)
}

/* ------------------------------------------------------------------ o que se mostra */

const intl = computed(() => INTL_LOCALE[locale.value as Locale])

function quando(iso: string) {
  return new Date(iso).toLocaleString(intl.value, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: chamado.value?.fuso,
  })
}

function dia(iso: string) {
  return new Date(iso).toLocaleDateString(intl.value, {
    day: 'numeric',
    month: 'long',
    timeZone: chamado.value?.fuso,
  })
}

function autor(m: MensagemDoChamado) {
  if (m.lado === 'SUPORTE') {
    return m.autor.nome
      ? t('suporteDoPortal.conversa.doSuporte', { nome: m.autor.nome })
      : t('suporteDoPortal.conversa.suporte')
  }
  if (m.autor.souEu) return t('suporteDoPortal.conversa.voce')
  return m.autor.nome ?? t('suporteDoPortal.conversa.daClinica')
}

function iconeDoAnexo(anexo: AnexoDoChamado) {
  return anexo.mimetype === 'application/pdf' ? 'ph ph-file-pdf' : 'ph ph-image'
}

function tamanho(bytes: number) {
  const kb = bytes / 1024
  return kb < 1024 ? `${Math.max(1, Math.round(kb))} KB` : `${(kb / 1024).toFixed(1)} MB`
}

const fechado = computed(() => chamado.value !== null && !chamado.value.podeResponder)

const resumo = computed(() => {
  const c = chamado.value
  if (!c) return ''
  return `${c.protocolo} · ${rotulos.categoria(c.categoria)}`
})

const contagem = computed(() => `${resposta.value.length}/${L.respostaMax}`)
</script>

<template>
  <UiPagina
    class="conversa-do-chamado"
    :titulo="chamado?.assunto ?? t('suporteDoPortal.lista.titulo')"
    :resumo="resumo"
    icone="ph ph-lifebuoy"
    sem-abas
  >
    <template #voltar>
      <RouterLink to="/suporte/chamados" class="cdc__voltar">
        <i class="ph ph-arrow-left" aria-hidden="true" />
        {{ t('suporteDoPortal.conversa.voltar') }}
      </RouterLink>
    </template>

    <template #acoes>
      <Button
        v-if="chamado?.podeResolver"
        type="button"
        icon="ph ph-check-circle"
        :label="t('suporteDoPortal.conversa.resolver')"
        :loading="resolvendo"
        @click="resolver"
      />
    </template>

    <div v-if="erroDeLeitura" class="cdc__aviso ui-folha" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erroDeLeitura }}</span>
      <Button
        type="button"
        size="small"
        severity="secondary"
        outlined
        :label="t('ajudaDoPortal.tentarDeNovo')"
        @click="carregar"
      />
    </div>

    <UiLinhasCarregando v-else-if="!chamado" class="ui-folha" :linhas="3" />

    <section v-else class="ui-folha ui-cartao cdc" :aria-label="chamado.assunto">
      <header class="cdc__situacao">
        <span
          class="ui-selo"
          :class="rotulos.tom(chamado.status) ? `ui-selo--${rotulos.tom(chamado.status)}` : ''"
          >{{ rotulos.status(chamado.status) }}</span
        >
        <span v-if="chamado.atendenteNome" class="cdc__atendente">
          {{ t('suporteDoPortal.conversa.atendente', { nome: chamado.atendenteNome }) }}
        </span>
      </header>

      <div class="cdc__conversa">
        <Button
          v-if="maisAntigas"
          type="button"
          text
          size="small"
          icon="ph ph-arrow-up"
          class="cdc__anteriores"
          :label="t('suporteDoPortal.conversa.anteriores')"
          :loading="carregandoAnteriores"
          @click="verAnteriores"
        />

        <ol class="cdc__mensagens">
          <li
            v-for="m in mensagens"
            :key="m.id"
            class="cdc__mensagem"
            :class="{ 'cdc__mensagem--suporte': m.lado === 'SUPORTE' }"
          >
            <span
              class="ui-ladrilho cdc__quem"
              :class="m.lado === 'SUPORTE' ? 'ui-ladrilho--lugar' : 'ui-ladrilho--neutro'"
              aria-hidden="true"
            >
              <i class="ph" :class="m.lado === 'SUPORTE' ? 'ph-lifebuoy' : 'ph-user'" />
            </span>
            <div class="cdc__corpo">
              <p class="cdc__autor">
                <strong>{{ autor(m) }}</strong>
                <time :datetime="m.criadaEm">{{ quando(m.criadaEm) }}</time>
              </p>
              <p class="cdc__texto" dir="auto">{{ m.texto }}</p>
              <ul v-if="m.anexos.length" class="cdc__anexos">
                <li v-for="anexo in m.anexos" :key="anexo.id">
                  <Button
                    type="button"
                    size="small"
                    severity="secondary"
                    outlined
                    :icon="iconeDoAnexo(anexo)"
                    :label="anexo.nome"
                    :loading="abrindo === anexo.id"
                    :aria-label="
                      t('suporteDoPortal.conversa.abrirAnexo', {
                        nome: anexo.nome,
                        tamanho: tamanho(anexo.tamanho),
                      })
                    "
                    @click="abrirAnexo(anexo)"
                  />
                </li>
              </ul>
            </div>
          </li>
        </ol>
      </div>

      <div v-if="fechado" class="cdc__fechado">
        <p>
          <i class="ph ph-lock-simple" aria-hidden="true" />
          {{ t('suporteDoPortal.conversa.fechado', { protocolo: chamado.protocolo }) }}
        </p>
        <Button
          type="button"
          icon="ph ph-plus"
          :label="t('suporteDoPortal.lista.novo')"
          @click="novoAberto = true"
        />
      </div>

      <form v-else class="cdc__responder" novalidate @submit.prevent="responder">
        <p v-if="chamado.status === 'RESOLVIDO' && chamado.reabrirAte" class="cdc__prazo">
          <i class="ph ph-clock-counter-clockwise" aria-hidden="true" />
          {{ t('suporteDoPortal.conversa.prazo', { data: dia(chamado.reabrirAte) }) }}
        </p>
        <label class="eg__rotulo" for="cdc-resposta">{{
          t('suporteDoPortal.conversa.suaResposta')
        }}</label>
        <Textarea
          id="cdc-resposta"
          v-model="resposta"
          rows="4"
          auto-resize
          :maxlength="L.respostaMax"
          :invalid="tentou && !respostaValida"
          :disabled="enviando"
        />
        <div class="cdc__pe">
          <small :class="tentou && !respostaValida ? 'eg__invalido' : 'eg__dica'">{{
            tentou && !respostaValida ? t('suporteDoPortal.conversa.respostaVazia') : contagem
          }}</small>
          <Button
            type="submit"
            icon="ph ph-paper-plane-tilt"
            :label="t('suporteDoPortal.conversa.responder')"
            :loading="enviando"
          />
        </div>
        <div v-if="erroDaResposta" class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroDaResposta }}</span>
        </div>
      </form>
    </section>

    <template #sempre>
      <NovoChamadoGaveta
        v-if="chamado"
        v-model:visible="novoAberto"
        tela="suporte.chamado"
        :assunto="chamado.assunto"
        @aberto="aoAbrirNovo"
      />
    </template>
  </UiPagina>
</template>

<style scoped>
.cdc__voltar {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tinta-2);
  font-size: 13.5px;
  text-decoration: none;
}

.cdc__voltar:hover {
  color: var(--tinta);
}

.cdc__aviso {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  margin: 0;
  padding: 14px 18px;
  color: var(--tinta);
  font-size: 14px;
}

.cdc__aviso span {
  flex: 1;
  min-width: 14rem;
}

.cdc__aviso > i {
  color: var(--risco-tinta);
  font-size: 18px;
}

.cdc {
  display: grid;
  gap: 18px;
}

.cdc__situacao {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
}

.cdc__atendente {
  color: var(--tinta-2);
  font-size: 13.5px;
}

.cdc__conversa {
  display: grid;
  gap: 8px;
}

.cdc__anteriores {
  justify-self: start;
}

.cdc__mensagens {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cdc__mensagem {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 12px;
  padding: 14px 0;
  border-top: 1px solid var(--linha-suave, var(--linha));
}

.cdc__mensagem:first-child {
  border-top: 0;
  padding-top: 4px;
}

.cdc__quem {
  width: 32px;
  height: 32px;
  font-size: 16px;
}

.cdc__corpo {
  display: grid;
  gap: 6px;
  min-width: 0;
}

.cdc__autor {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
}

.cdc__autor time {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}

/* Texto puro: as quebras de linha da pessoa, sem virar HTML. */
.cdc__texto {
  margin: 0;
  color: var(--tinta);
  font-size: 14.5px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.cdc__anexos {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 2px 0 0;
  padding: 0;
  list-style: none;
}

.cdc__fechado {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 18px;
  padding-top: 16px;
  border-top: 1px solid var(--linha-suave, var(--linha));
}

.cdc__fechado p,
.cdc__prazo {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
}

.cdc__responder {
  display: grid;
  gap: 8px;
  padding-top: 16px;
  border-top: 1px solid var(--linha-suave, var(--linha));
}

.cdc__prazo {
  margin-bottom: 6px;
  color: var(--tinta-2);
}

.cdc__pe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.cdc__pe small {
  font-variant-numeric: tabular-nums;
}
</style>
