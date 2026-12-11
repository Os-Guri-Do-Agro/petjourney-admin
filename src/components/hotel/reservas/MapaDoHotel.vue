<script setup lang="ts">
/**
 * O mapa do hotel pela API (E7-02a, guia e7 15): cada acomodação no período, por corredor, com a
 * situação (livre, ocupada, reservada, em higienização, fora de operação) e quem está nela (até 3
 * conflitos; o hóspede que passou da saída prevista vem marcado). Abre em hoje e amanhã.
 *
 * "Tem vaga para um labrador?" é o filtro de porte e espécie (os dois juntos), sem animal
 * cadastrado: as que não servem dizem por quê.
 *
 * Quem opera o caixa vê a conta de cada reserva (PJ-BJO56S): a situação e o saldo, como na agenda
 * do dia, lidos numa chamada de lote para a tela inteira; a pendente não tem conta ("–").
 *
 * A API só responde o mapa com o animal (guia do hotel, `GET /mapa`: "`pacienteId` OU `porte` +
 * `especie`, os dois ou nenhum: 400"). Sem porte e espécie escolhidos, a tela não pergunta nada e
 * pede o animal.
 *
 * Teste do Luís, 10/12/2026 (0.0, "o mapa está feio"): o filtro mora à vista no alto (o período, o
 * porte e a espécie, lembrados no endereço e neste navegador) com o resumo ao lado ("3 livres de 19
 * para Médio, Cachorro, de 9 a 10 de dez."); a planta vem por corredor, em ladrilhos
 * (`VagaNoMapa`, no desenho do mapa da internação) com o estado em pastel e o ícone, e a legenda
 * embaixo. A livre que serve tem "Reservar aqui", que abre a Nova reserva com ela e o período. O
 * nome do animal só aparece para quem lê o cadastro do paciente (o cuidador vê o estado e a data).
 */
import Button from 'primevue/button'
import Popover from 'primevue/popover'
import Select from 'primevue/select'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useContasDaLista } from '@/components/financeiro/useContasDaLista'
import { ICONE_DA_CASA } from '@/components/hotel/casa/useRotulosDaCasa'
import UiAtualizando from '@/components/ui/UiAtualizando.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  ESPECIES,
  lerCasa,
  PORTES,
  type CasaDoHotel,
  type EspecieDaCasa,
  type PorteDaCasa,
} from '@/service/parceiro/hotel-casa-service'
import {
  lerGrade,
  lerMapa,
  type MapaDoHotel,
  type Reserva,
  type VagaDoMapa,
} from '@/service/parceiro/hotel-reservas-service'

import { diasEntre, isoDoDia, somarDias } from './lista-de-reservas'
import NovaReservaGaveta, { type VagaEscolhidaNoMapa } from './NovaReservaGaveta.vue'
import PeriodoDaGaveta from './PeriodoDaGaveta.vue'
import { datasDoPeriodo } from './periodo-da-reserva'
import { useRotulosDasReservas } from './useRotulosDasReservas'
import VagaNoMapa from './VagaNoMapa.vue'

const { t } = useI18n()
const rotulos = useRotulosDasReservas()
const route = useRoute()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()

/** "Montar a casa" no vazio: quem edita a casa (a mesma conta de `CasaDoHotel`). */
const editaCasa = computed(
  () =>
    Boolean(store.modulo('HOTEL')?.podeEscrever) && store.temPermissao('estabelecimento.editar'),
)
const podeReservar = computed(
  () => Boolean(store.modulo('HOTEL')?.podeEscrever) && store.temPermissao('hotel.reserva'),
)
/** O nome do animal no ladrilho: só para quem lê o cadastro do paciente. */
const veNomes = computed(() => store.temPermissao('paciente.ler'))

/* ------------------------------------------------------------------------------ o filtro */

/** O porte e a espécie da última procura, neste navegador: a volta ao mapa já abre nele. */
const LEMBRAR = 'petjourney-mapa-do-hotel'

function lembrado(): { porte: PorteDaCasa | null; especie: EspecieDaCasa | null } {
  try {
    const salvo = JSON.parse(localStorage.getItem(LEMBRAR) ?? '{}') as Record<string, unknown>
    return {
      porte: PORTES.includes(salvo.porte as PorteDaCasa) ? (salvo.porte as PorteDaCasa) : null,
      especie: ESPECIES.includes(salvo.especie as EspecieDaCasa)
        ? (salvo.especie as EspecieDaCasa)
        : null,
    }
  } catch {
    return { porte: null, especie: null }
  }
}

const DIA = /^\d{4}-\d{2}-\d{2}$/
const doEndereco = (chave: string) => {
  const valor = route.query[chave]
  return typeof valor === 'string' ? valor : null
}
const deData = (dia: string) => {
  const [a, m, d] = dia.split('-').map(Number)
  return new Date(a!, m! - 1, d!)
}

const hoje = isoDoDia(new Date())
const inicial = (() => {
  const de = doEndereco('de')
  const ate = doEndereco('ate')
  const guardado = lembrado()
  const porte = doEndereco('porte')
  const especie = doEndereco('especie')
  return {
    de: de && DIA.test(de) ? de : hoje,
    ate:
      de && ate && DIA.test(ate) && ate >= de ? ate : de && DIA.test(de) ? de : somarDias(hoje, 1),
    porte: PORTES.includes(porte as PorteDaCasa) ? (porte as PorteDaCasa) : guardado.porte,
    especie: ESPECIES.includes(especie as EspecieDaCasa)
      ? (especie as EspecieDaCasa)
      : guardado.especie,
  }
})()

const de = ref(inicial.de)
const ate = ref(inicial.ate)
const porte = ref<PorteDaCasa | null>(inicial.porte)
const especie = ref<EspecieDaCasa | null>(inicial.especie)
const filtrando = computed(() => Boolean(porte.value && especie.value))

const opcoesDePorte = computed(() =>
  PORTES.map((valor) => ({ valor, rotulo: rotulos.porte(valor) })),
)
const opcoesDeEspecie = computed(() =>
  ESPECIES.map((valor) => ({ valor, rotulo: rotulos.especie(valor) })),
)

/** "de 9 de dez. a 10 de dez." ou "em 14 de jan.": o período do filtro, por extenso. */
const periodoPorExtenso = computed(() =>
  de.value === ate.value
    ? t('reservasDoHotel.mapa.periodoUmDia', { dia: rotulos.dia(de.value) })
    : t('reservasDoHotel.mapa.periodoDias', {
        de: rotulos.dia(de.value),
        ate: rotulos.dia(ate.value),
      }),
)

/** Grava o filtro no endereço (voltar da reserva reabre o mesmo mapa) e o animal no navegador. */
function guardar() {
  void router.replace({
    query: {
      ...route.query,
      de: de.value,
      ate: ate.value,
      ...(porte.value ? { porte: porte.value } : {}),
      ...(especie.value ? { especie: especie.value } : {}),
    },
  })
  try {
    localStorage.setItem(LEMBRAR, JSON.stringify({ porte: porte.value, especie: especie.value }))
  } catch {
    /* Sem armazenamento (aba anônima cheia): o filtro só não é lembrado. */
  }
}

function aoMudarOAnimal() {
  guardar()
  void carregar()
}

/* O período num balão com o calendário: um toque é um dia, dois são o intervalo. */
const balao = ref<InstanceType<typeof Popover> | null>(null)
const periodoNoBalao = ref<Date[] | null>(null)
const tentouOPeriodo = ref(false)

function abrirPeriodo(evento: Event) {
  periodoNoBalao.value =
    de.value === ate.value ? [deData(de.value)] : [deData(de.value), deData(ate.value)]
  tentouOPeriodo.value = false
  balao.value?.toggle(evento)
}

function aplicarPeriodo() {
  tentouOPeriodo.value = true
  const datas = datasDoPeriodo(periodoNoBalao.value, 'MESMO_DIA')
  if (!datas) return
  de.value = datas.entrada
  ate.value = datas.saida
  balao.value?.hide()
  guardar()
  void carregar()
}

/* Escolher o porte pelo vazio "Para que animal é a vaga?": abre a lista do campo do alto. */
const campoDoPorte = ref<InstanceType<typeof Select> | null>(null)
function escolherOPorte() {
  const campo = campoDoPorte.value as unknown as { show?: () => void } | null
  if (campo?.show) campo.show()
  else document.getElementById('mh-porte')?.focus()
}

/* ------------------------------------------------------------------------------- a leitura */

const mapa = ref<MapaDoHotel | null>(null)
const casa = ref<CasaDoHotel | null>(null)
const nomes = ref<Map<string, string> | null>(null)
const carregando = ref(false)
const erro = ref('')
let rodada = 0

async function carregar() {
  const minha = ++rodada
  erro.value = ''
  if (!porte.value || !especie.value) {
    mapa.value = null
    carregando.value = false
    return
  }
  carregando.value = true
  const pedido = { de: de.value, ate: ate.value, porte: porte.value, especie: especie.value }
  void lerNomes(minha, pedido.de, pedido.ate)
  try {
    const lido = await lerMapa(
      {
        entradaData: pedido.de,
        saidaData: pedido.ate,
        porte: pedido.porte,
        especie: pedido.especie,
      },
      parceiroQuery(),
    )
    if (minha === rodada) mapa.value = lido
  } catch (err) {
    if (minha === rodada)
      erro.value = lerErroDoCadastro(err, t('reservasDoHotel.mapa.erro')).mensagem
  } finally {
    if (minha === rodada) carregando.value = false
  }
}

/**
 * Os nomes de quem está em cada reserva do período, pela grade (o mapa não traz nomes). Só para
 * quem lê o cadastro do paciente; a grade vai até 45 dias, então um período maior fica sem os
 * nomes do fim (o ladrilho mostra o estado no lugar).
 */
async function lerNomes(minha: number, inicio: string, fim: string) {
  if (!veNomes.value) {
    nomes.value = null
    return
  }
  const ultimo = diasEntre(inicio, fim) > 44 ? somarDias(inicio, 44) : fim
  try {
    const grade = await lerGrade(inicio, ultimo, false, parceiroQuery())
    if (minha !== rodada) return
    const doAnimal = new Map(grade.animais.map((a) => [a.pacienteId, a.nome]))
    const porReserva = new Map<string, string>()
    for (const barra of grade.barras)
      porReserva.set(
        barra.reservaId,
        barra.animais
          .map((a) => doAnimal.get(a.pacienteId) ?? '')
          .filter(Boolean)
          .join(' e '),
      )
    nomes.value = porReserva
  } catch {
    /* Sem os nomes, o ladrilho diz o estado da reserva no lugar. */
    if (minha === rodada) nomes.value = null
  }
}

/*
 * A casa dá o nome dos corredores, o tipo e o limite de cada acomodação e a gaveta do "Reservar
 * aqui": a planta só aparece com ela lida (sem pular de "Acomodações" para os nomes). Falhando, a
 * planta vem assim mesmo, com o aviso e o "Tentar de novo".
 */
const casaLida = ref(false)
const erroDaCasa = ref('')

async function lerACasa() {
  erroDaCasa.value = ''
  try {
    casa.value = await lerCasa(parceiroQuery())
  } catch (err) {
    const contexto = t('reservasDoHotel.nova.erroCasa')
    const mensagem = lerErroDoCadastro(err, contexto).mensagem
    erroDaCasa.value = mensagem === contexto ? contexto : `${contexto}: ${mensagem}`
  } finally {
    casaLida.value = true
  }
}

onMounted(() => {
  void carregar()
  void lerACasa()
})

/* ------------------------------------------------------------------------------- a planta */

const acomodacoes = computed(() => new Map((casa.value?.acomodacoes ?? []).map((a) => [a.id, a])))

const porBloco = computed(() => {
  const blocos = casa.value?.blocos ?? []
  const ordem = new Map(blocos.map((b) => [b.id, b.ordem]))
  const grupos = new Map<string, VagaDoMapa[]>()
  for (const v of mapa.value?.vagas ?? [])
    grupos.set(v.blocoId, [...(grupos.get(v.blocoId) ?? []), v])
  return [...grupos.entries()]
    .sort(([a], [b]) => (ordem.get(a) ?? 999) - (ordem.get(b) ?? 999))
    .map(([id, vagas]) => {
      const bloco = blocos.find((b) => b.id === id)
      return {
        id,
        nome: bloco?.nome || t('reservasDoHotel.mapa.semBloco'),
        icone: bloco ? ICONE_DA_CASA[bloco.icone] : 'ph ph-door',
        vagas,
        servem: vagas.filter((v) => !v.impedimentos.length).length,
      }
    })
})

/** A casa sem acomodação mostra o guia de como o mapa se forma, com ou sem o animal escolhido. */
const semAcomodacao = computed(() =>
  mapa.value ? !mapa.value.vagas.length : casa.value?.acomodacoes.length === 0,
)
const servem = computed(
  () => (mapa.value?.vagas ?? []).filter((v) => !v.impedimentos.length).length,
)

const resumo = computed(() => {
  if (!filtrando.value) return t('reservasDoHotel.mapa.resumoSemAnimal')
  if (!mapa.value) return ''
  return t(
    'reservasDoHotel.mapa.resumo',
    {
      n: servem.value,
      total: mapa.value.vagas.length,
      porte: rotulos.porte(porte.value!),
      especie: rotulos.especie(especie.value!),
      periodo: periodoPorExtenso.value,
    },
    servem.value,
  )
})

/*
 * O vazio que ensina (o desenho de Acessos, 17/11/2026): a casa sem acomodação não tem mapa.
 * Como o mapa se forma, em três etapas, com o botão de cada uma (17/11/2026): "Montar a casa" para
 * quem edita; a situação de cada acomodação o mapa mostra sozinho, sem botão; procurar vaga fica
 * apagado até haver acomodação.
 */
const passosDoMapa = computed<PassoDoGuia[]>(() => {
  const passo = (id: string, icone: string, acao?: PassoDoGuia['acao']): PassoDoGuia => ({
    id,
    icone,
    titulo: t(`reservasDoHotel.mapa.guia.${id}.titulo`),
    texto: t(`reservasDoHotel.mapa.guia.${id}.texto`),
    acao,
  })

  return [
    passo(
      'casa',
      'ph ph-building',
      editaCasa.value
        ? {
            rotulo: t('reservasDoHotel.mapa.montarCasa'),
            icone: 'ph ph-building',
            to: '/hotel/acomodacoes',
          }
        : undefined,
    ),
    passo('situacao', 'ph ph-squares-four'),
    passo('vaga', 'ph ph-funnel', {
      rotulo: t('reservasDoHotel.mapa.procurar'),
      icone: 'ph ph-funnel',
      aoClicar: escolherOPorte,
      bloqueada: true,
    }),
  ]
})

/* ---------------------------------------------------------------------------- a conta */

const veOCaixa = computed(() => store.temPermissao('caixa.operar'))

/* Uma chamada de lote para as reservas da tela (até 50 por vez), relida no máximo a cada 60 s. */
const { contas, algumaTemConta } = useContasDaLista(
  () => (mapa.value?.vagas ?? []).flatMap((v) => v.conflitos.map((c) => c.reservaId)),
  () => veOCaixa.value,
  'reservas',
)

/** Sem conta nenhuma no mapa, a conta não aparece (o hotel não usa o financeiro). */
const contasNoMapa = computed(() => (veOCaixa.value && algumaTemConta.value ? contas.value : null))

/* --------------------------------------------------------------------- reservar daqui */

const novaAberta = ref(false)
const vagaEscolhida = ref<VagaEscolhidaNoMapa | null>(null)

function reservar(v: VagaDoMapa) {
  if (!casa.value || !mapa.value) return
  vagaEscolhida.value = {
    acomodacaoId: v.acomodacaoId,
    acomodacaoNome: v.nome,
    blocoId: v.blocoId,
    entrada: mapa.value.entrada.slice(0, 10),
    saida: mapa.value.saida.slice(0, 10),
  }
  novaAberta.value = true
}

function criada(r: Reserva) {
  void router.push(`/hotel/reserva/${r.id}`)
}

const LEGENDA = [
  { chave: 'serve', tom: 'ok', icone: 'ph ph-check-circle' },
  { chave: 'reservada', tom: 'lugar', icone: 'ph ph-calendar-check' },
  { chave: 'ocupada', tom: '', icone: 'ph ph-paw-print' },
  { chave: 'higienizacao', tom: 'atencao', icone: 'ph ph-broom' },
  { chave: 'fora', tom: 'contorno', icone: 'ph ph-wrench' },
  { chave: 'naoServe', tom: 'contorno', icone: 'ph ph-prohibit' },
] as const
</script>

<template>
  <UiPagina
    :titulo="t('reservasDoHotel.mapa.titulo')"
    :resumo="t('reservasDoHotel.mapa.descricao')"
    icone="ph ph-squares-four"
  >
    <div class="mh">
      <!-- O filtro à vista, fora da caixa: o período, o porte e a espécie, e o que eles dão. -->
      <div class="mh__filtro" role="group" :aria-label="t('reservasDoHotel.mapa.procurar')">
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-calendar-blank"
          :label="periodoPorExtenso"
          :aria-label="t('reservasDoHotel.mapa.mudarPeriodo', { periodo: periodoPorExtenso })"
          aria-haspopup="dialog"
          class="mh__periodo"
          @click="abrirPeriodo"
        />
        <Select
          ref="campoDoPorte"
          v-model="porte"
          input-id="mh-porte"
          :options="opcoesDePorte"
          option-label="rotulo"
          option-value="valor"
          :placeholder="t('reservasDoHotel.mapa.porte')"
          :aria-label="t('reservasDoHotel.mapa.porte')"
          class="mh__campo"
          @change="aoMudarOAnimal"
        />
        <Select
          v-model="especie"
          input-id="mh-especie"
          :options="opcoesDeEspecie"
          option-label="rotulo"
          option-value="valor"
          :placeholder="t('reservasDoHotel.mapa.especie')"
          :aria-label="t('reservasDoHotel.mapa.especie')"
          class="mh__campo"
          @change="aoMudarOAnimal"
        />
        <p v-if="resumo" class="mh__resumo" aria-live="polite">{{ resumo }}</p>
      </div>

      <Popover ref="balao" class="mh__balao">
        <div class="mh__balao-corpo" role="dialog" aria-labelledby="mh-periodo">
          <p id="mh-periodo" class="eg__rotulo">{{ t('reservasDoHotel.nova.quando') }}</p>
          <PeriodoDaGaveta
            v-model="periodoNoBalao"
            um-toque="MESMO_DIA"
            rotulo-id="mh-periodo"
            :invalido="tentouOPeriodo && !periodoNoBalao?.[0]"
          />
          <div class="mh__balao-pe">
            <Button
              type="button"
              severity="secondary"
              outlined
              :label="t('cadastro.cancelar')"
              @click="balao?.hide()"
            />
            <Button
              type="button"
              icon="ph ph-check"
              :label="t('reservasDoHotel.mapa.ver')"
              @click="aplicarPeriodo"
            />
          </div>
        </div>
      </Popover>

      <UiVazioIlustrado
        v-if="semAcomodacao"
        icone="ph ph-squares-four"
        :titulo="t('reservasDoHotel.mapa.vazio')"
        :texto="t('reservasDoHotel.mapa.vazioTexto')"
        :guia-titulo="t('reservasDoHotel.mapa.guia.titulo')"
        :passos="passosDoMapa"
      />

      <UiVazioIlustrado
        v-else-if="!filtrando"
        icone="ph ph-paw-print"
        :titulo="t('reservasDoHotel.mapa.semAnimal')"
        :texto="t('reservasDoHotel.mapa.semAnimalTexto')"
        data-mapa-sem-animal
      >
        <template #acao>
          <Button
            type="button"
            icon="ph ph-funnel"
            :label="t('reservasDoHotel.mapa.escolherAnimal')"
            @click="escolherOPorte"
          />
        </template>
      </UiVazioIlustrado>

      <!-- A primeira leitura (o mapa e a casa): o esqueleto da planta, dois corredores de ladrilhos. -->
      <section
        v-else-if="(!mapa && carregando) || (mapa && !casaLida)"
        class="ui-folha ui-cartao"
        aria-busy="true"
        :aria-label="t('reservasDoHotel.mapa.carregando')"
      >
        <div class="mh__planta" aria-hidden="true">
          <section v-for="b in 2" :key="b" class="mh__bloco" :style="{ '--bloco-vagas': 4 }">
            <header class="mh__bloco-cabeca">
              <Skeleton shape="circle" size="2rem" />
              <Skeleton width="7rem" height="0.9rem" />
            </header>
            <div class="mh__vagas">
              <div v-for="n in 4" :key="n" class="mh__vaga-esqueleto">
                <Skeleton width="5rem" height="0.95rem" />
                <Skeleton width="6rem" height="1.4rem" border-radius="999px" />
                <Skeleton width="80%" height="0.75rem" />
              </div>
            </div>
          </section>
        </div>
      </section>

      <section v-else-if="!mapa && erro" class="ui-folha ui-vazio mh__falha" role="alert">
        <strong>{{ t('reservasDoHotel.mapa.erro') }}</strong>
        <span>{{ erro }}</span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-arrow-clockwise"
          :label="t('common.tryAgain')"
          @click="carregar"
        />
      </section>

      <UiAtualizando v-else-if="mapa" :ativo="carregando">
        <p v-if="erro" class="mh__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-arrow-clockwise"
            :label="t('common.tryAgain')"
            @click="carregar"
          />
        </p>
        <p v-if="erroDaCasa" class="mh__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroDaCasa }}</span>
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-arrow-clockwise"
            :label="t('common.tryAgain')"
            @click="lerACasa"
          />
        </p>
        <section class="ui-folha ui-cartao" aria-labelledby="mh-planta">
          <header class="ui-cartao__cabeca">
            <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-squares-four" /></span>
            <span class="ui-cartao__titulos">
              <h2 id="mh-planta" class="ui-cartao__titulo">
                {{ t('reservasDoHotel.mapa.planta') }}
              </h2>
              <p class="ui-cartao__descricao">
                {{ rotulos.periodo(mapa.entrada, mapa.saida) }} ·
                {{ rotulos.diarias(mapa.diarias) }}
              </p>
            </span>
          </header>

          <p v-if="mapa.truncado" class="mh__nota">{{ t('reservasDoHotel.mapa.truncado') }}</p>

          <div class="mh__planta">
            <section
              v-for="grupo in porBloco"
              :key="grupo.id"
              class="mh__bloco"
              :style="{ '--bloco-vagas': grupo.vagas.length }"
              :aria-labelledby="`mh-${grupo.id}`"
            >
              <header class="mh__bloco-cabeca">
                <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
                  <i :class="grupo.icone" />
                </span>
                <span class="mh__bloco-titulos">
                  <h3 :id="`mh-${grupo.id}`" class="mh__bloco-nome">{{ grupo.nome }}</h3>
                  <span class="mh__bloco-conta ui-num">{{
                    t(
                      'reservasDoHotel.mapa.servemNoBloco',
                      { n: grupo.servem, total: grupo.vagas.length },
                      grupo.servem,
                    )
                  }}</span>
                </span>
              </header>
              <div class="mh__vagas">
                <VagaNoMapa
                  v-for="v in grupo.vagas"
                  :key="v.acomodacaoId"
                  :vaga="v"
                  :acomodacao="acomodacoes.get(v.acomodacaoId) ?? null"
                  :hoje="hoje"
                  :nomes="nomes"
                  :contas="contasNoMapa"
                  :pode-reservar="podeReservar && Boolean(casa)"
                  @reservar="reservar"
                />
              </div>
            </section>
          </div>

          <!-- A legenda: o pastel e o ícone de cada estado, e o que é "não serve". -->
          <ul class="mh__legenda" :aria-label="t('reservasDoHotel.mapa.legenda.titulo')">
            <li v-for="item in LEGENDA" :key="item.chave">
              <span class="ui-selo" :class="item.tom ? `ui-selo--${item.tom}` : ''">
                <i :class="item.icone" aria-hidden="true" />
                {{ t(`reservasDoHotel.mapa.legenda.${item.chave}`) }}
              </span>
              <small>{{ t(`reservasDoHotel.mapa.legenda.${item.chave}Dica`) }}</small>
            </li>
          </ul>
        </section>
      </UiAtualizando>
    </div>

    <NovaReservaGaveta
      v-if="casa && podeReservar"
      v-model:visible="novaAberta"
      :casa="casa"
      :inicio="null"
      :do-mapa="vagaEscolhida"
      @criada="criada"
    />
  </UiPagina>
</template>

<style scoped>
.mh {
  display: grid;
  gap: 16px;
}

/* O filtro: o período, o porte e a espécie numa linha, e o resumo do que eles dão. */
.mh__filtro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
}

.mh__campo {
  min-width: 9.5rem;
}

.mh__resumo {
  margin: 0;
  margin-inline-start: 6px;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
}

.mh__balao-corpo {
  display: grid;
  width: min(21rem, calc(100vw - 48px));
  gap: 12px;
}

.mh__balao-corpo .eg__rotulo {
  margin: 0;
}

.mh__balao-pe {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.mh__erro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  margin: 0 0 12px;
  color: var(--tinta);
  font-size: 13.5px;
}

.mh__erro i {
  color: var(--risco-tinta);
  font-size: 16px;
}

.mh__falha {
  justify-items: start;
}

.mh__nota {
  margin: 0;
  padding: 0 24px 12px;
  color: var(--tinta-2);
  font-size: 14px;
}

/* A planta: os corredores lado a lado quando cabem, cada um um cômodo de chão tingido. */
.mh__planta {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 16px;
  padding: 4px 20px 8px;
}

.mh__bloco {
  --ladrilho: 200px;
  --vao: 10px;

  display: grid;
  min-width: min(100%, 260px);
  flex: var(--bloco-vagas) 1 calc(var(--bloco-vagas) * (var(--ladrilho) + var(--vao)) + 24px);
  align-content: start;
  gap: 14px;
  padding: 14px 14px 16px;
  border: 1px solid var(--linha-suave);
  border-radius: var(--raio-painel, 22px);
  background: color-mix(in oklab, var(--superficie-3) 50%, transparent);
}

.app-dark .mh__bloco {
  background: color-mix(in oklab, var(--superficie-2) 40%, transparent);
}

.mh__bloco-cabeca {
  display: flex;
  align-items: center;
  gap: 10px;
}

.mh__bloco-titulos {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.mh__bloco-nome {
  margin: 0;
  color: var(--tinta);
  font-size: 15px;
  font-weight: 650;
}

.mh__bloco-conta {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.mh__vagas {
  display: grid;
  gap: var(--vao);
  grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--ladrilho)), 1fr));
}

.mh__vaga-esqueleto {
  display: grid;
  min-height: 118px;
  align-content: start;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--linha);
  border-radius: var(--raio-cartao-pequeno, 14px);
  background: var(--superficie);
}

.mh__legenda {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 22px;
  margin: 0;
  padding: 14px 24px 20px;
  border-top: 1px solid var(--linha-suave);
  list-style: none;
}

.mh__legenda li {
  display: grid;
  justify-items: start;
  gap: 4px;
  max-width: 15rem;
}

.mh__legenda small {
  color: var(--tinta-2);
  font-size: 12px;
  line-height: 1.35;
}

@media (max-width: 900px) {
  .mh__bloco {
    flex-basis: 100%;
  }
}
</style>
