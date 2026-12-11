<script setup lang="ts">
/**
 * A estadia de um animal pela API (E7-04, guia e7 27 e 41): a ficha da entrada (peso, inspeção,
 * alimentação, autorizações, contato de emergência só para quem faz a saída, veterinário), a
 * adaptação, os remédios e cuidados (acrescentar, suspender, encerrar), os pertences, os serviços
 * acrescentados, as fotos (URL assinada pedida ao abrir) e, depois do check-out, a saída (peso,
 * variação, quem retirou). Encerrada pelo óbito ou pela exclusão do cadastro, a saída não se mostra
 * (não houve retirada). Não há dinheiro na estadia.
 *
 * A rotina da estadia (E7-05, guia e7 43 e 44): as ocorrências com a ligação ao responsável (R3), o
 * boletim ao responsável (só para quem cuida da rotina), o diário e a rotina deste hóspede.
 *
 * O padrão de resposta (teste do Luís, 10/12/2026): o botão tocado gira e a seção que vai mudar fica
 * "Atualizando" até a estadia se reler; o estado novo aparece junto com o fim do carregando, e o
 * aviso (toast) diz o que foi feito ou o erro da API. A adaptação muda na hora na tela e grava depois
 * de uma pausa curta (quem toca duas opções seguidas manda uma só).
 *
 * Os vazios (item 8.5 do mesmo teste): toda seção sem nada mostra uma linha só, a do `VazioDaSecao`,
 * com o ícone da seção, o que falta com o nome do hóspede e, para quem pode agir, para que serve
 * acrescentar. O botão é o do título. Os pertences aparecem mesmo vazios: "nada a devolver" é dado.
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import { useToast } from 'primevue/usetoast'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDasReservas } from '@/components/hotel/reservas/useRotulosDasReservas'
import BoletinsDaEstadia from '@/components/hotel/rotina/BoletinsDaEstadia.vue'
import DiarioDaEstadia from '@/components/hotel/rotina/DiarioDaEstadia.vue'
import OcorrenciasDaEstadia from '@/components/hotel/rotina/OcorrenciasDaEstadia.vue'
import RespostasDoPedido from '@/components/hotel/questionario/RespostasDoPedido.vue'
import RotinaDoHospede from '@/components/hotel/rotina/RotinaDoHospede.vue'
import UiAtualizando from '@/components/ui/UiAtualizando.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import type { RespostaDoPedido } from '@/service/parceiro/hotel-questionario-service'
import {
  ADAPTACOES,
  apagarFoto,
  encerrarCuidado,
  lerHospedagem,
  mudarAdaptacao,
  suspenderMedicacao,
  urlDaFoto,
  type Adaptacao,
  type Hospedagem,
} from '@/service/parceiro/hotel-estadia-service'
import { abrirAbaVazia, levarAoArquivo } from '@/utils/arquivo-assinado'

import { autorizacoesDaFicha } from './ficha-da-entrada'
import FotoDaEstadiaGaveta from './FotoDaEstadiaGaveta.vue'
import ItemDaEstadiaGaveta from './ItemDaEstadiaGaveta.vue'
import ServicoDaEstadiaGaveta from './ServicoDaEstadiaGaveta.vue'
import VazioDaSecao from './VazioDaSecao.vue'
import '@/components/hotel/casa/casa.css'

const props = defineProps<{ hospedagemId: string }>()

const { t, locale } = useI18n()
const rotulos = useRotulosDasReservas()
const { store, parceiroQuery } = useParceiroPortal()
const route = useRoute()
const toast = useToast()

const h = ref<Hospedagem | null>(null)

/** As respostas às perguntas da casa (B2), as mesmas da reserva: só quando a API mandar. */
const respostasDoPedido = computed(
  () =>
    (h.value as (Hospedagem & { respostas?: RespostaDoPedido[] | null }) | null)?.respostas ?? [],
)
const carregando = ref(false)
const erro = ref('')
/**
 * O que está mudando, com a seção na frente (`med:<id>`, `cui:<id>`, `foto:<id>`, `med`, `cui`,
 * `foto`): o botão daquele item gira e a seção fica "Atualizando" até a estadia se reler.
 */
const mexendo = ref<string | null>(null)
const secaoMexendo = computed(() => mexendo.value?.split(':')[0] ?? null)

/** Lê a estadia; devolve se leu (a releitura depois de uma ação avisa quando falha). */
async function carregar() {
  carregando.value = true
  erro.value = ''
  const primeira = !h.value
  try {
    h.value = await lerHospedagem(props.hospedagemId, parceiroQuery())
    /* O atalho do turno e da passagem (#ocorrencias) leva direto à caixa das ocorrências. */
    if (primeira && route.hash === '#ocorrencias') void nextTick(irParaOcorrencias)
    return true
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('estadiaDoHotel.erro')).mensagem
    return false
  } finally {
    carregando.value = false
  }
}

function avisar(resumo: string, detalhe?: string) {
  toast.add({ severity: 'success', summary: resumo, detail: detalhe, life: 3000 })
}

function avisarErro(err: unknown, generico: string) {
  toast.add({ severity: 'error', summary: lerErroDoCadastro(err, generico).mensagem, life: 6000 })
}

/** Relê depois de uma ação; sem a releitura, o aviso diz que a tela pode estar velha. */
async function reler() {
  const releu = await carregar()
  if (!releu)
    toast.add({ severity: 'warn', summary: t('estadiaDoHotel.avisos.naoReleu'), life: 6000 })
  return releu
}

onMounted(() => void carregar())
watch(
  () => props.hospedagemId,
  () => void carregar(),
)

const escreve = computed(() => Boolean(store.modulo('HOTEL')?.podeEscrever))
const rotina = computed(
  () => escreve.value && store.temPermissao('hotel.rotina') && h.value?.status === 'HOSPEDADO',
)
const checkin = computed(
  () => escreve.value && store.temPermissao('hotel.checkin') && h.value?.status === 'HOSPEDADO',
)
const vende = computed(
  () => escreve.value && store.temPermissao('hotel.reserva') && h.value?.status === 'HOSPEDADO',
)

const resumo = computed(() =>
  h.value
    ? [
        h.value.acomodacaoNome,
        rotulos.periodo(h.value.entradaEm, h.value.saidaEm ?? h.value.saidaPrevista),
        h.value.status === 'ENCERRADA' ? t('estadiaDoHotel.encerrada') : '',
        h.value.atrasado ? t('estadiaDoHotel.alerta.ATRASADO') : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : '',
)

/** Quem cuida da rotina vê o boletim; o veterinário (só `hotel.ler`) não. */
const veBoletim = computed(() => store.temPermissao('hotel.rotina'))
const boletinsRef = ref<InstanceType<typeof BoletinsDaEstadia> | null>(null)
const diarioRef = ref<InstanceType<typeof DiarioDaEstadia> | null>(null)

function irParaOcorrencias() {
  const caixa = document.getElementById('ocorrencias')
  if (!caixa) return
  const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  caixa.scrollIntoView({ behavior: calmo ? 'auto' : 'smooth', block: 'start' })
}

/* Uma ligação registrada libera o boletim retido; uma ocorrência nova entra no diário. */
function ocorrenciaMudou() {
  void boletinsRef.value?.carregar()
  void diarioRef.value?.carregar()
}

const opcoesDeAdaptacao = computed(() =>
  ADAPTACOES.map((valor) => ({ valor, rotulo: t(`estadiaDoHotel.adaptacao.${valor}`) })),
)

/**
 * Uma ação da estadia (suspender o remédio, encerrar o cuidado, apagar a foto): o botão gira e a
 * seção fica "Atualizando" da chamada até a releitura; o aviso vem junto com a estadia nova.
 */
async function fazer(id: string, acao: () => Promise<unknown>, sucesso: string, detalhe?: string) {
  if (mexendo.value) return
  mexendo.value = id
  try {
    await acao()
    await reler()
    avisar(sucesso, detalhe)
  } catch (err) {
    avisarErro(err, t('cadastro.erros.salvar'))
  } finally {
    mexendo.value = null
  }
}

/* ---------------------------------------------------------------------------- a adaptação */

/** A escolhida na tela, à frente da API: muda na hora e grava depois de uma pausa curta. */
const adaptacaoNaTela = ref<Adaptacao | null>(null)
const salvandoAdaptacao = ref(false)
let esperaDaAdaptacao: ReturnType<typeof setTimeout> | null = null
const PAUSA_DA_ADAPTACAO_MS = 600

function trocarAdaptacao(nova: Adaptacao) {
  if (!h.value) return
  adaptacaoNaTela.value = nova
  if (esperaDaAdaptacao) clearTimeout(esperaDaAdaptacao)
  esperaDaAdaptacao = setTimeout(() => void gravarAdaptacao(), PAUSA_DA_ADAPTACAO_MS)
}

async function gravarAdaptacao() {
  esperaDaAdaptacao = null
  const nova = adaptacaoNaTela.value
  const estadia = h.value
  if (!estadia || !nova) return
  if (nova === estadia.adaptacao) {
    adaptacaoNaTela.value = null
    return
  }
  salvandoAdaptacao.value = true
  try {
    h.value = await mudarAdaptacao(estadia.id, nova, parceiroQuery())
    avisar(
      t('estadiaDoHotel.avisos.adaptacao', { adaptacao: t(`estadiaDoHotel.adaptacao.${nova}`) }),
    )
  } catch (err) {
    avisarErro(err, t('cadastro.erros.salvar'))
  } finally {
    salvandoAdaptacao.value = false
    /* Outra opção tocada enquanto gravava: a nova espera a pausa dela; senão, vale a da API. */
    if (!esperaDaAdaptacao) adaptacaoNaTela.value = null
  }
}

/* Saiu da tela com uma troca esperando a pausa: grava agora, para ela não se perder. */
onBeforeUnmount(() => {
  if (!esperaDaAdaptacao) return
  clearTimeout(esperaDaAdaptacao)
  void gravarAdaptacao()
})

async function verFoto(fotoId: string) {
  const janela = abrirAbaVazia()
  try {
    const { url } = await urlDaFoto(props.hospedagemId, fotoId, parceiroQuery())
    levarAoArquivo(janela, url)
  } catch (err) {
    janela?.close()
    avisarErro(err, t('estadiaDoHotel.avisos.fotoErro'))
  }
}

/* --------------------------------------------------------------------- a ficha da entrada */

/** As autorizações em duas listas, o que pode e o que não pode (item 13.1 do teste de 10/12/2026). */
const autorizacoes = computed(() => autorizacoesDaFicha(h.value?.autorizacoes ?? []))

/** "07:00 e 18:00", no idioma da tela. */
function emLista(itens: readonly string[]) {
  try {
    return new Intl.ListFormat(locale.value, { style: 'long', type: 'conjunction' }).format(itens)
  } catch {
    return itens.join(', ')
  }
}

const itemAberto = ref(false)
const tipoDoItem = ref<'MEDICACAO' | 'CUIDADO'>('MEDICACAO')
const fotoAberta = ref(false)
const servicoAberto = ref(false)

function servicoSalvo(texto: string) {
  avisar(texto)
}

/** Um remédio ou cuidado novo: a seção fica "Atualizando" até a estadia se reler, e o aviso vem. */
async function itemSalvo() {
  const secao = tipoDoItem.value === 'MEDICACAO' ? 'med' : 'cui'
  mexendo.value = secao
  try {
    await reler()
    avisar(
      tipoDoItem.value === 'MEDICACAO'
        ? t('estadiaDoHotel.avisos.remedioAcrescentado')
        : t('estadiaDoHotel.avisos.cuidadoAcrescentado'),
    )
  } finally {
    mexendo.value = null
  }
}

async function fotoEnviada() {
  mexendo.value = 'foto'
  try {
    await reler()
    avisar(t('estadiaDoHotel.avisos.fotoEnviada'))
  } finally {
    mexendo.value = null
  }
}

function novoItem(tipo: 'MEDICACAO' | 'CUIDADO') {
  tipoDoItem.value = tipo
  itemAberto.value = true
}
</script>

<template>
  <UiPagina
    :titulo="h?.pacienteNome ?? t('estadiaDoHotel.titulo')"
    :resumo="resumo"
    icone="ph ph-heart"
    :carregando="carregando && !h"
    :erro="h ? '' : erro"
    @tentar-de-novo="carregar"
  >
    <template #voltar>
      <RouterLink to="/hotel/hospedes" class="hd__voltar">
        <i class="ph ph-arrow-left" aria-hidden="true" />
        {{ t('estadiaDoHotel.hospedes.titulo') }}
      </RouterLink>
    </template>
    <template v-if="h" #acoes>
      <Button
        v-if="vende"
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-sparkle"
        :label="t('estadiaDoHotel.servico.titulo')"
        @click="servicoAberto = true"
      />
      <RouterLink :to="`/hotel/reserva/${h.reservaId}`" class="hd__reserva">{{
        t('estadiaDoHotel.verReserva')
      }}</RouterLink>
    </template>

    <div v-if="h" class="hd">
      <p
        v-if="h.encerradaPeloObito || h.encerradaPelaExclusao"
        class="ui-folha hd__recado hd__recado--atencao"
      >
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{
          h.encerradaPeloObito ? t('estadiaDoHotel.peloObito') : t('estadiaDoHotel.pelaExclusao')
        }}</span>
      </p>

      <section class="ui-folha ui-cartao" aria-labelledby="hd-ficha">
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-clipboard-text" /></span>
          <span class="ui-cartao__titulos">
            <h2 id="hd-ficha" class="ui-cartao__titulo">{{ t('estadiaDoHotel.ficha') }}</h2>
            <p class="ui-cartao__descricao">
              {{
                t('estadiaDoHotel.recebidoPor', {
                  nome: h.recebidoPorNome,
                  quando: rotulos.quando(h.entradaEm),
                })
              }}
            </p>
          </span>
        </header>
        <UiAtualizando
          :ativo="salvandoAdaptacao"
          :rotulo="t('estadiaDoHotel.fichaDaEntrada.salvandoAdaptacao')"
        >
          <dl class="hd__fatos">
            <div>
              <dt>{{ t('estadiaDoHotel.checkin.adaptacao') }}</dt>
              <dd>
                <SelectButton
                  v-if="rotina"
                  :model-value="adaptacaoNaTela ?? h.adaptacao"
                  :options="opcoesDeAdaptacao"
                  option-label="rotulo"
                  option-value="valor"
                  :allow-empty="false"
                  :aria-label="t('estadiaDoHotel.checkin.adaptacao')"
                  @update:model-value="trocarAdaptacao"
                />
                <span v-else>{{ t(`estadiaDoHotel.adaptacao.${h.adaptacao}`) }}</span>
              </dd>
            </div>
            <div>
              <dt>{{ t('estadiaDoHotel.checkin.peso') }}</dt>
              <dd class="hd__pilha">
                <strong class="ui-num">{{ rotulos.numero(h.pesoEntradaKg, 2) }} kg</strong>
                <span v-if="h.inspecaoDeEntrada" class="hd__apoio">{{ h.inspecaoDeEntrada }}</span>
              </dd>
            </div>
            <div v-if="h.planoAlimentar">
              <dt>{{ t('estadiaDoHotel.checkin.alimentacao') }}</dt>
              <dd class="hd__pilha">
                <span>
                  <strong>{{
                    h.planoAlimentar.racaoPropria
                      ? t('estadiaDoHotel.fichaDaEntrada.racaoPropria')
                      : t('estadiaDoHotel.fichaDaEntrada.racaoDaCasa')
                  }}</strong
                  ><template v-if="h.planoAlimentar.marca">
                    · {{ h.planoAlimentar.marca }}</template
                  >
                </span>
                <span class="hd__apoio">
                  {{
                    [
                      t('estadiaDoHotel.fichaDaEntrada.porcao', {
                        gramas: rotulos.numero(h.planoAlimentar.porcaoGramas),
                      }),
                      h.planoAlimentar.horarios.length
                        ? t('estadiaDoHotel.fichaDaEntrada.horarios', {
                            horarios: emLista(h.planoAlimentar.horarios),
                          })
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  }}
                </span>
                <span v-if="h.planoAlimentar.restricoes" class="hd__apoio">
                  <b>{{ t('estadiaDoHotel.fichaDaEntrada.restricoes') }}</b>
                  {{ h.planoAlimentar.restricoes }}
                </span>
                <span v-if="h.planoAlimentar.petiscos" class="hd__apoio">
                  <b>{{ t('estadiaDoHotel.fichaDaEntrada.petiscos') }}</b>
                  {{ h.planoAlimentar.petiscos }}
                </span>
              </dd>
            </div>
            <div>
              <dt>{{ t('estadiaDoHotel.checkin.autorizacoes') }}</dt>
              <dd>
                <p
                  v-if="!autorizacoes.sim.length && !autorizacoes.nao.length"
                  class="hd__apoio hd__sem"
                >
                  {{ t('estadiaDoHotel.fichaDaEntrada.semAutorizacoes') }}
                </p>
                <div v-else class="hd__autorizacoes">
                  <section
                    v-if="autorizacoes.sim.length"
                    class="hd__grupo"
                    aria-labelledby="hd-autorizado"
                  >
                    <h3 id="hd-autorizado" class="hd__grupo-titulo">
                      {{ t('estadiaDoHotel.fichaDaEntrada.autorizado') }}
                    </h3>
                    <ul class="hd__itens">
                      <li v-for="a in autorizacoes.sim" :key="a.kind" class="hd__item">
                        <span class="hd__sinal hd__sinal--sim" aria-hidden="true">
                          <i class="ph ph-check" />
                        </span>
                        <span class="hd__item-texto">
                          {{ t(`estadiaDoHotel.autorizacao.${a.kind}`) }}
                          <span v-if="a.limiteCentavos !== null" class="hd__apoio ui-num">
                            {{
                              t('estadiaDoHotel.fichaDaEntrada.limite', {
                                valor: rotulos.dinheiro(a.limiteCentavos),
                              })
                            }}
                          </span>
                        </span>
                      </li>
                    </ul>
                  </section>
                  <section
                    v-if="autorizacoes.nao.length"
                    class="hd__grupo"
                    aria-labelledby="hd-nao-autorizado"
                  >
                    <h3 id="hd-nao-autorizado" class="hd__grupo-titulo">
                      {{ t('estadiaDoHotel.fichaDaEntrada.naoAutorizado') }}
                    </h3>
                    <ul class="hd__itens">
                      <li
                        v-for="a in autorizacoes.nao"
                        :key="a.kind"
                        class="hd__item hd__item--nao"
                      >
                        <span class="hd__sinal hd__sinal--nao" aria-hidden="true">
                          <i class="ph ph-minus" />
                        </span>
                        <span class="hd__item-texto">{{
                          t(`estadiaDoHotel.autorizacao.${a.kind}`)
                        }}</span>
                      </li>
                    </ul>
                  </section>
                </div>
              </dd>
            </div>
            <div v-if="h.contatoEmergencia">
              <dt>{{ t('estadiaDoHotel.checkin.emergencia') }}</dt>
              <dd class="hd__pilha">
                <span>
                  <strong>{{ h.contatoEmergencia.nome }}</strong>
                  <template v-if="h.contatoEmergencia.relacao">
                    · {{ h.contatoEmergencia.relacao }}</template
                  >
                </span>
                <bdi dir="ltr" class="hd__apoio ui-num">{{ h.contatoEmergencia.telefone }}</bdi>
              </dd>
            </div>
            <div v-if="h.veterinario">
              <dt>{{ t('estadiaDoHotel.checkin.veterinario') }}</dt>
              <dd class="hd__pilha">
                <span>
                  <strong>{{ h.veterinario.nome }}</strong>
                  <template v-if="h.veterinario.clinica"> · {{ h.veterinario.clinica }}</template>
                </span>
                <bdi v-if="h.veterinario.telefone" dir="ltr" class="hd__apoio ui-num">{{
                  h.veterinario.telefone
                }}</bdi>
                <span v-if="h.veterinario.telefonePlantao" class="hd__apoio">
                  {{ t('estadiaDoHotel.fichaDaEntrada.plantao') }}
                  <bdi dir="ltr" class="ui-num">{{ h.veterinario.telefonePlantao }}</bdi>
                </span>
              </dd>
            </div>
            <div v-if="h.observacao">
              <dt>{{ t('estadiaDoHotel.checkin.observacao') }}</dt>
              <dd>{{ h.observacao }}</dd>
            </div>
          </dl>
        </UiAtualizando>
      </section>

      <!-- O que o responsável respondeu às perguntas da casa ao pedir a hospedagem. -->
      <section
        v-if="respostasDoPedido.length"
        class="ui-folha ui-cartao"
        aria-labelledby="hd-respostas"
      >
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-chat-text" /></span>
          <span class="ui-cartao__titulos">
            <h2 id="hd-respostas" class="ui-cartao__titulo">
              {{ t('estadiaDoHotel.respostasDoPedido') }}
            </h2>
          </span>
        </header>
        <RespostasDoPedido :respostas="respostasDoPedido" />
      </section>

      <OcorrenciasDaEstadia
        :hospedagem-id="h.id"
        :paciente="h.pacienteNome"
        :pode-escrever="rotina"
        @mudou="ocorrenciaMudou"
      />
      <BoletinsDaEstadia
        v-if="veBoletim"
        ref="boletinsRef"
        :hospedagem-id="h.id"
        :paciente="h.pacienteNome"
        :pode-escrever="rotina"
        @ir-para-ocorrencias="irParaOcorrencias"
      />
      <DiarioDaEstadia
        ref="diarioRef"
        :hospedagem-id="h.id"
        :paciente="h.pacienteNome"
        :pode-escrever="rotina"
      />
      <RotinaDoHospede :hospedagem-id="h.id" :paciente="h.pacienteNome" :pode-escrever="rotina" />

      <section class="ui-folha ui-cartao" aria-labelledby="hd-remedios">
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-pill" /></span>
          <span class="ui-cartao__titulos"
            ><h2 id="hd-remedios" class="ui-cartao__titulo">
              {{ t('estadiaDoHotel.checkin.remedios') }}
            </h2></span
          >
          <Button
            v-if="rotina"
            type="button"
            size="small"
            icon="ph ph-plus"
            :label="t('estadiaDoHotel.checkin.acrescentarRemedio')"
            @click="novoItem('MEDICACAO')"
          />
        </header>
        <UiAtualizando :ativo="secaoMexendo === 'med'">
          <VazioDaSecao
            v-if="!h.medicacoes.length"
            icone="ph ph-pill"
            :frase="t('estadiaDoHotel.vazio.remedios', { nome: h.pacienteNome })"
            :chamada="rotina ? t('estadiaDoHotel.vazio.remediosChamada') : ''"
          />
          <ul v-else class="ui-lista">
            <li v-for="m in h.medicacoes" :key="m.id" class="ui-linha">
              <span class="ui-linha__texto">
                <span class="ca__nome">
                  <strong class="ui-linha__titulo">{{ m.descricao }}</strong>
                  <span v-if="m.suspensaEm" class="ui-selo ui-selo--contorno">{{
                    t('estadiaDoHotel.suspensa')
                  }}</span>
                </span>
                <span class="ui-linha__meta">{{
                  [
                    t(`estadiaDoHotel.via.${m.via}`),
                    m.doseTexto,
                    m.horarios.join(', '),
                    m.semReceita
                      ? t('estadiaDoHotel.semReceitaMeta', { motivo: m.motivoSemReceita })
                      : (m.receita ?? ''),
                  ]
                    .filter(Boolean)
                    .join(' · ')
                }}</span>
              </span>
              <span v-if="rotina && !m.suspensaEm" class="ui-linha__fim">
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  :label="t('estadiaDoHotel.suspender')"
                  :loading="mexendo === `med:${m.id}`"
                  :disabled="mexendo !== null && mexendo !== `med:${m.id}`"
                  @click="
                    fazer(
                      `med:${m.id}`,
                      () => suspenderMedicacao(h!.id, m.id, parceiroQuery()),
                      t('estadiaDoHotel.avisos.remedioSuspenso'),
                      m.descricao,
                    )
                  "
                />
              </span>
            </li>
          </ul>
        </UiAtualizando>
      </section>

      <section class="ui-folha ui-cartao" aria-labelledby="hd-cuidados">
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-first-aid-kit" /></span>
          <span class="ui-cartao__titulos"
            ><h2 id="hd-cuidados" class="ui-cartao__titulo">
              {{ t('estadiaDoHotel.checkin.cuidados') }}
            </h2></span
          >
          <Button
            v-if="rotina"
            type="button"
            size="small"
            icon="ph ph-plus"
            :label="t('estadiaDoHotel.checkin.acrescentarCuidado')"
            @click="novoItem('CUIDADO')"
          />
        </header>
        <UiAtualizando :ativo="secaoMexendo === 'cui'">
          <VazioDaSecao
            v-if="!h.cuidados.length"
            icone="ph ph-first-aid-kit"
            :frase="t('estadiaDoHotel.vazio.cuidados', { nome: h.pacienteNome })"
            :chamada="rotina ? t('estadiaDoHotel.vazio.cuidadosChamada') : ''"
          />
          <ul v-else class="ui-lista">
            <li v-for="c in h.cuidados" :key="c.id" class="ui-linha">
              <span class="ui-linha__texto">
                <span class="ca__nome">
                  <strong class="ui-linha__titulo">{{ c.descricao }}</strong>
                  <span v-if="c.encerradoEm" class="ui-selo ui-selo--contorno">{{
                    t('estadiaDoHotel.encerrado')
                  }}</span>
                </span>
                <span class="ui-linha__meta">{{
                  [c.horarios.join(', '), c.observacao ?? ''].filter(Boolean).join(' · ')
                }}</span>
              </span>
              <span v-if="rotina && !c.encerradoEm" class="ui-linha__fim">
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  :label="t('estadiaDoHotel.encerrar')"
                  :loading="mexendo === `cui:${c.id}`"
                  :disabled="mexendo !== null && mexendo !== `cui:${c.id}`"
                  @click="
                    fazer(
                      `cui:${c.id}`,
                      () => encerrarCuidado(h!.id, c.id, parceiroQuery()),
                      t('estadiaDoHotel.avisos.cuidadoEncerrado'),
                      c.descricao,
                    )
                  "
                />
              </span>
            </li>
          </ul>
        </UiAtualizando>
      </section>

      <!-- Sem pertences, a seção fica e diz isso: na saída, a equipe sabe que não há nada a devolver. -->
      <section class="ui-folha ui-cartao" aria-labelledby="hd-pertences">
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-backpack" /></span>
          <span class="ui-cartao__titulos"
            ><h2 id="hd-pertences" class="ui-cartao__titulo">
              {{ t('estadiaDoHotel.checkin.pertences') }}
            </h2></span
          >
        </header>
        <VazioDaSecao
          v-if="!h.pertences.length"
          icone="ph ph-backpack"
          :frase="t('estadiaDoHotel.vazio.pertences', { nome: h.pacienteNome })"
          :chamada="h.status === 'HOSPEDADO' ? t('estadiaDoHotel.vazio.pertencesChamada') : ''"
        />
        <ul v-else class="ui-lista">
          <li v-for="p in h.pertences" :key="p.id" class="ui-linha">
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo">{{ p.quantidade }}× {{ p.descricao }}</strong>
              <span v-if="p.conferidoEm" class="ui-linha__meta">{{
                p.devolvido
                  ? t('estadiaDoHotel.checkout.devolvido')
                  : t('estadiaDoHotel.checkout.naoDevolvido', { obs: p.observacao ?? '' })
              }}</span>
            </span>
          </li>
        </ul>
      </section>

      <section class="ui-folha ui-cartao" aria-labelledby="hd-fotos">
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-camera" /></span>
          <span class="ui-cartao__titulos"
            ><h2 id="hd-fotos" class="ui-cartao__titulo">
              {{ t('estadiaDoHotel.fotos.titulo') }}
            </h2></span
          >
          <Button
            v-if="checkin"
            type="button"
            size="small"
            icon="ph ph-upload-simple"
            :label="t('estadiaDoHotel.fotos.enviar')"
            @click="fotoAberta = true"
          />
        </header>
        <UiAtualizando :ativo="secaoMexendo === 'foto'">
          <VazioDaSecao
            v-if="!h.fotos.length"
            icone="ph ph-camera"
            :frase="t('estadiaDoHotel.vazio.fotos', { nome: h.pacienteNome })"
            :chamada="
              checkin ? t('estadiaDoHotel.vazio.fotosChamada', { nome: h.pacienteNome }) : ''
            "
          />
          <ul v-else class="ui-lista">
            <li v-for="f in h.fotos" :key="f.id" class="ui-linha">
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo">{{
                  t(`estadiaDoHotel.momento.${f.momento}`)
                }}</strong>
                <span class="ui-linha__meta">{{
                  [rotulos.quando(f.registradaEm), f.legenda ?? ''].filter(Boolean).join(' · ')
                }}</span>
              </span>
              <span class="ui-linha__fim ca__acoes">
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-image"
                  :aria-label="t('estadiaDoHotel.fotos.ver')"
                  @click="verFoto(f.id)"
                />
                <Button
                  v-if="checkin"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-trash"
                  :aria-label="t('estadiaDoHotel.fotos.apagar')"
                  :loading="mexendo === `foto:${f.id}`"
                  :disabled="mexendo !== null && mexendo !== `foto:${f.id}`"
                  @click="
                    fazer(
                      `foto:${f.id}`,
                      () => apagarFoto(h!.id, f.id, parceiroQuery()),
                      t('estadiaDoHotel.avisos.fotoApagada'),
                    )
                  "
                />
              </span>
            </li>
          </ul>
        </UiAtualizando>
      </section>

      <section
        v-if="h.status === 'ENCERRADA' && !h.encerradaPeloObito && !h.encerradaPelaExclusao"
        class="ui-folha ui-cartao"
        aria-labelledby="hd-saida"
      >
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-sign-out" /></span>
          <span class="ui-cartao__titulos"
            ><h2 id="hd-saida" class="ui-cartao__titulo">{{ t('estadiaDoHotel.saida') }}</h2></span
          >
          <span v-if="h.perdaRelevante" class="ui-selo ui-selo--atencao">{{
            t('estadiaDoHotel.perdaRelevante')
          }}</span>
        </header>
        <dl class="hd__fatos">
          <div>
            <dt>{{ t('estadiaDoHotel.saidaEm') }}</dt>
            <dd>
              {{ rotulos.quando(h.saidaEm)
              }}<template v-if="h.saidaInformada">
                ·
                {{
                  t('estadiaDoHotel.saidaInformada', { motivo: h.saidaInformada.motivo })
                }}</template
              >
            </dd>
          </div>
          <div>
            <dt>{{ t('estadiaDoHotel.checkout.pesoSaidaRotulo') }}</dt>
            <dd>
              {{
                h.pesoSaidaKg !== null
                  ? `${rotulos.numero(h.pesoSaidaKg, 2)} kg`
                  : t('estadiaDoHotel.checkout.semPesoRegistrado', {
                      motivo: h.semPesoMotivo ?? '',
                    })
              }}
              <template v-if="h.variacaoDePesoDecimos !== null">
                · {{ rotulos.numero(h.variacaoDePesoDecimos / 10, 1) }}%</template
              >
            </dd>
          </div>
          <div v-if="h.retirada">
            <dt>{{ t('estadiaDoHotel.checkout.quemRetira') }}</dt>
            <dd>
              {{
                [
                  h.retirada.nome ?? t(`estadiaDoHotel.forma.${h.retirada.forma}`),
                  h.retirada.foraDaLista ? t('estadiaDoHotel.foraDaLista') : '',
                  h.retirada.documentoTipo && h.retirada.documentoFinal
                    ? `${t(`estadiaDoHotel.documento.${h.retirada.documentoTipo}`)} ${t('reservasDoHotel.autorizados.final', { final: h.retirada.documentoFinal })}`
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')
              }}
            </dd>
          </div>
          <div v-if="h.entreguePorNome">
            <dt>{{ t('estadiaDoHotel.entreguePor') }}</dt>
            <dd>{{ h.entreguePorNome }}</dd>
          </div>
        </dl>
      </section>
    </div>

    <template v-if="h">
      <ItemDaEstadiaGaveta
        v-model:visible="itemAberto"
        :hospedagem-id="h.id"
        :tipo="tipoDoItem"
        @salvo="itemSalvo"
      />
      <FotoDaEstadiaGaveta
        v-model:visible="fotoAberta"
        :hospedagem-id="h.id"
        @enviada="fotoEnviada"
      />
      <ServicoDaEstadiaGaveta
        v-model:visible="servicoAberto"
        :hospedagem-id="h.id"
        :reserva-id="h.reservaId"
        @salvo="servicoSalvo"
      />
    </template>
  </UiPagina>
</template>

<style scoped>
.hd {
  display: grid;
  gap: 20px;
}

.hd__voltar {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tinta-2);
  font-size: 13.5px;
  text-decoration: none;
}

.hd__reserva {
  align-self: center;
  color: inherit;
  font-size: 14px;
  font-weight: 600;
}

.hd__recado {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin: 0;
  padding: 14px 20px;
  color: var(--tinta);
  font-size: 14px;
}

.hd__recado > i {
  margin-top: 2px;
  color: var(--ok-tinta);
  font-size: 17px;
}

.hd__recado--atencao > i {
  color: var(--atencao-tinta);
}

.hd__fatos {
  display: grid;
  margin: 0;
  padding: 0 10px 8px;
}

.hd__fatos > div {
  display: grid;
  grid-template-columns: minmax(8rem, 12rem) 1fr;
  gap: 16px;
  padding: 12px 0;
  border-bottom: 1px solid var(--linha-suave, var(--linha));
  font-size: 14px;
  line-height: 1.45;
}

.hd__fatos > div:last-child {
  border-bottom: 0;
}

.hd__fatos dt {
  color: var(--tinta-2);
}

.hd__fatos dd {
  margin: 0;
  color: var(--tinta);
}

/* Um dado com apoio embaixo (o peso e a inspeção, a ração e a porção): uma linha por fato. */
.hd__pilha {
  display: grid;
  justify-items: start;
  gap: 3px;
}

.hd__apoio {
  color: var(--tinta-2);
  font-size: 13.5px;
}

.hd__apoio b {
  color: var(--tinta);
  font-weight: 600;
}

.hd__sem {
  margin: 0;
}

/*
 * As autorizações (item 13.1): duas listas lado a lado, o que pode e o que não pode. O sim em
 * verde pastel com o visto; o não em cinza com o traço, sem alarme (é uma escolha do responsável).
 */
.hd__autorizacoes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
  gap: 14px 28px;
}

.hd__grupo {
  display: grid;
  align-content: start;
  gap: 8px;
}

.hd__grupo-titulo {
  margin: 0;
  color: var(--tinta-2);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.hd__itens {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.hd__item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  color: var(--tinta);
}

.hd__item--nao {
  color: var(--tinta-2);
}

.hd__sinal {
  display: inline-grid;
  width: 22px;
  height: 22px;
  flex: none;
  place-items: center;
  border-radius: 999px;
  font-size: 13px;
}

.hd__sinal--sim {
  background: var(--ok-fundo);
  color: var(--ok-tinta);
}

.hd__sinal--nao {
  background: var(--neutro-fundo);
  color: var(--neutro-tinta);
}

.hd__item-texto {
  display: grid;
  gap: 1px;
  padding-top: 1px;
}
</style>
