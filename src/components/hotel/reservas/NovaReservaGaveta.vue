<script setup lang="ts">
/**
 * Uma reserva nova no balcão (E7-02a, guia e7 14 a 17): o hóspede (e o acompanhante, da mesma
 * casa), o período no calendário (horas opcionais: faltando, valem as da política), a acomodação
 * escolhida no mapa daquele período para aquele animal (as impedidas aparecem com o porquê), os
 * serviços, a origem e a observação.
 *
 * O orçamento é sempre o do servidor: a simulação roda a cada mudança (debounce) e mostra as
 * diárias, o total e o sinal (para quem vê dinheiro) e se o animal já está hospedado no período.
 * Criar manda `Idempotency-Key`; vinda da lista de espera, leva o `esperaId`; vinda do mapa, já
 * nasce com a acomodação e o período tocados lá.
 *
 * Teste do Luís, 10/12/2026:
 * - 8.1: um toque no calendário já é uma reserva de um dia (`periodo-da-reserva.ts`), e a
 *   acomodação diz o que falta em vez de só não abrir;
 * - 8.1: o erro de criar vira aviso (toast) no pé da gaveta, sem tapar o X; na gaveta fica um
 *   aviso só, junto do período, e "Criar reserva" fica bloqueado quando a simulação já diz que o
 *   animal tem reserva no período;
 * - 5.1: a linha do serviço com a quantidade em passos (`LinhaDoServico`).
 */
import AutoComplete from 'primevue/autocomplete'
import Button from 'primevue/button'
import InputMask from 'primevue/inputmask'
import Select from 'primevue/select'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import OpcaoDoPaciente from '@/components/cadastro/OpcaoDoPaciente.vue'
import { useListaAoClicar } from '@/components/cadastro/useListaAoClicar'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import type { CasaDoHotel, KindDeServico } from '@/service/parceiro/hotel-casa-service'
import {
  criarReserva,
  lerMapa,
  OBSERVACAO_MAX,
  ORIGENS_DO_BALCAO,
  SERVICOS_MAX,
  simularReserva,
  type OrigemDoBalcao,
  type Reserva,
  type Simulacao,
  type VagaDoMapa,
} from '@/service/parceiro/hotel-reservas-service'
import { listarPacientes, type PacienteNaLista } from '@/service/parceiro/pacientes-service'

import LinhaDoServico, { type OpcaoDeServico } from './LinhaDoServico.vue'
import PeriodoDaGaveta from './PeriodoDaGaveta.vue'
import { datasDoPeriodo, horasDoDiaServem } from './periodo-da-reserva'
import { useRotulosDasReservas } from './useRotulosDasReservas'

/** O que a lista de espera traz para a reserva nascer preenchida. */
export type InicioDaReserva = {
  esperaId: string
  paciente: { id: string; nome: string }
  entrada: string
  saida: string
}

/** O que o mapa traz: a acomodação livre tocada lá e o período do filtro (`AAAA-MM-DD`). */
export type VagaEscolhidaNoMapa = {
  acomodacaoId: string
  acomodacaoNome: string
  blocoId: string
  entrada: string
  saida: string
}

/** Os erros da criação que são da acomodação: o aviso deles fica no campo dela, não no período. */
const ERROS_DA_ACOMODACAO = new Set([
  'ACOMODACAO_INCOMPATIVEL',
  'ACOMODACAO_INATIVA',
  'ACOMODACAO_OCUPADA_NO_PERIODO',
])

const props = withDefaults(
  defineProps<{
    casa: CasaDoHotel
    inicio: InicioDaReserva | null
    doMapa?: VagaEscolhidaNoMapa | null
  }>(),
  { doMapa: null },
)
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ criada: [reserva: Reserva] }>()

const { t } = useI18n()
const toast = useToast()
const rotulos = useRotulosDasReservas()
const { store, parceiroQuery } = useParceiroPortal()
const chaveador = criarChaveadorDeIdempotencia()
const veDinheiro = computed(() => store.temPermissao('hotel.valores'))

type Hospede = Pick<PacienteNaLista, 'id' | 'nome'> & { cliente?: { id?: string; nome?: string } }
type ServicoNaGaveta = { servico: KindDeServico | null; quantidade: number | null }

const paciente = ref<Hospede | string | null>(null)
const acompanhante = ref<Hospede | string | null>(null)
const sugestoes = ref<PacienteNaLista[]>([])
const periodo = ref<Date[] | null>(null)
const entradaHora = ref('')
const saidaHora = ref('')
const acomodacaoId = ref<string | null>(null)
const servicos = ref<ServicoNaGaveta[]>([])
const origem = ref<OrigemDoBalcao>('BALCAO')
const observacao = ref('')
const vagas = ref<VagaDoMapa[]>([])
const carregandoMapa = ref(false)
const erroDoMapa = ref('')
const simulacao = ref<Simulacao | null>(null)
const simulando = ref(false)
const erroDaSimulacao = ref('')
/** A API recusou por já haver reserva do animal no período (quando a simulação não pegou antes). */
const recusadoPorOcupado = ref(false)
/** A recusa da API ao criar: o aviso dela mora num lugar só (o período ou a acomodação). */
const erroAoCriar = ref<{ mensagem: string; daAcomodacao: boolean } | null>(null)
/** A acomodação que veio do mapa não serve para o animal escolhido. */
const vagaDoMapaRecusada = ref<{ nome: string; motivos: string } | null>(null)
const tentou = ref(false)
const salvando = ref(false)

const deData = (iso: string) => {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(a!, m! - 1, d!)
}
const hoje = new Date()
hoje.setHours(0, 0, 0, 0)

watch(aberta, (agora) => {
  if (!agora) return
  const inicio = props.inicio
  const doMapa = inicio ? null : props.doMapa
  paciente.value = inicio ? { id: inicio.paciente.id, nome: inicio.paciente.nome } : null
  acompanhante.value = null
  const vinda = inicio ?? doMapa
  /* O mesmo dia na entrada e na saída é o período de um toque (a reserva de um dia). */
  periodo.value = vinda
    ? vinda.entrada.slice(0, 10) === vinda.saida.slice(0, 10)
      ? [deData(vinda.entrada)]
      : [deData(vinda.entrada), deData(vinda.saida)]
    : null
  entradaHora.value = ''
  saidaHora.value = ''
  acomodacaoId.value = doMapa?.acomodacaoId ?? null
  servicos.value = []
  origem.value = 'BALCAO'
  observacao.value = ''
  vagas.value = []
  erroDoMapa.value = ''
  simulacao.value = null
  erroDaSimulacao.value = ''
  recusadoPorOcupado.value = false
  erroAoCriar.value = null
  vagaDoMapaRecusada.value = null
  tentou.value = false
  chaveador.concluir()
})

/** Clicar no campo já mostra a lista; no acompanhante, os animais da mesma casa. */
const { campo: campoDoPaciente, abrirLista } = useListaAoClicar()
const { campo: campoDoAcompanhante, abrirLista: abrirAcompanhantes } = useListaAoClicar()

async function buscar(evento: { query: string }) {
  try {
    const pagina = await listarPacientes({ q: evento.query, limit: 20 }, parceiroQuery())
    sugestoes.value = pagina.itens.filter((item) => item.ativo)
  } catch {
    sugestoes.value = []
  }
}

/** O acompanhante é da mesma casa: só os animais do mesmo responsável. */
async function buscarAcompanhante(evento: { query: string }) {
  /* Sem termo (o clique no campo), procura pelo nome do responsável: vêm os animais da casa. */
  await buscar({ query: evento.query || (hospede.value?.cliente?.nome ?? '') })
  const dono = hospede.value?.cliente?.id
  sugestoes.value = sugestoes.value.filter(
    (item) => item.id !== hospede.value?.id && (!dono || item.cliente.id === dono),
  )
}

const rotuloDoPaciente = (item: Hospede) =>
  item.cliente?.nome ? `${item.nome} · ${item.cliente.nome}` : item.nome

const hospede = computed(() =>
  paciente.value && typeof paciente.value === 'object' ? paciente.value : null,
)
const segundo = computed(() =>
  acompanhante.value && typeof acompanhante.value === 'object' ? acompanhante.value : null,
)
const nomes = computed(() => [hospede.value?.nome, segundo.value?.nome].filter(Boolean).join(' e '))

/* ----------------------------------------------------------------------------- o período */

const datas = computed(() => datasDoPeriodo(periodo.value, 'MESMO_DIA'))
const entradaData = computed(() => datas.value?.entrada ?? null)
const saidaData = computed(() => datas.value?.saida ?? null)
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/
const horaOk = (valor: string) => !valor || HORA.test(valor)
/** No mesmo dia, a saída depois da entrada (com as horas da política quando em branco). */
const horasDoDiaOk = computed(() =>
  horasDoDiaServem(datas.value, entradaHora.value, saidaHora.value, props.casa.politica),
)
const horasOk = computed(
  () => horaOk(entradaHora.value) && horaOk(saidaHora.value) && horasDoDiaOk.value,
)

/* ------------------------------------------------------------------------------- o mapa */

let rodadaDoMapa = 0
async function lerVagas() {
  const minha = ++rodadaDoMapa
  vagas.value = []
  erroDoMapa.value = ''
  if (!hospede.value || !entradaData.value || !saidaData.value) {
    carregandoMapa.value = false
    return
  }
  carregandoMapa.value = true
  try {
    const mapa = await lerMapa(
      {
        entradaData: entradaData.value,
        saidaData: saidaData.value,
        pacienteId: hospede.value.id,
        ocupantes: segundo.value ? 2 : 1,
      },
      parceiroQuery(),
    )
    if (minha !== rodadaDoMapa) return
    vagas.value = mapa.vagas
    const escolhida = mapa.vagas.find((v) => v.acomodacaoId === acomodacaoId.value)
    if (escolhida?.impedimentos.length) {
      /* A que veio do mapa (ou a escolhida antes de mudar o período) não serve: diz por quê. */
      if (props.doMapa?.acomodacaoId === escolhida.acomodacaoId)
        vagaDoMapaRecusada.value = {
          nome: escolhida.nome,
          motivos: escolhida.impedimentos.map(rotulos.impedimento).join(', '),
        }
      acomodacaoId.value = null
    }
  } catch (err) {
    if (minha === rodadaDoMapa)
      erroDoMapa.value = lerErroDoCadastro(err, t('reservasDoHotel.nova.erroMapa')).mensagem
  } finally {
    if (minha === rodadaDoMapa) carregandoMapa.value = false
  }
}

watch(
  () => [aberta.value, hospede.value?.id, segundo.value?.id, entradaData.value, saidaData.value],
  () => {
    if (aberta.value) void lerVagas()
  },
)

const nomeDoBloco = computed(() => new Map(props.casa.blocos.map((b) => [b.id, b.nome])))
/** A acomodação do catálogo: o limite dela explica por que não serve ("Porte até Pequeno"). */
const daCasa = computed(() => new Map(props.casa.acomodacoes.map((a) => [a.id, a])))
const opcoesDeVaga = computed(() => {
  /* Vinda do mapa, a acomodação tocada lá aparece já no campo, antes do hóspede ser escolhido. */
  const doMapa = props.doMapa
  if (!vagas.value.length && doMapa && acomodacaoId.value === doMapa.acomodacaoId)
    return [
      {
        rotulo: nomeDoBloco.value.get(doMapa.blocoId) ?? '',
        itens: [{ valor: doMapa.acomodacaoId, rotulo: doMapa.acomodacaoNome, impedida: false }],
      },
    ]
  const grupos = new Map<
    string,
    { rotulo: string; itens: { valor: string; rotulo: string; impedida: boolean }[] }
  >()
  for (const v of vagas.value) {
    const grupo = grupos.get(v.blocoId) ?? {
      rotulo: nomeDoBloco.value.get(v.blocoId) ?? '',
      itens: [],
    }
    grupo.itens.push({
      valor: v.acomodacaoId,
      rotulo: v.impedimentos.length
        ? `${v.nome} · ${rotulos.porQueNaoServe(v.impedimentos, daCasa.value.get(v.acomodacaoId)).join(' · ')}`
        : v.nome,
      impedida: v.impedimentos.length > 0,
    })
    grupos.set(v.blocoId, grupo)
  }
  return [...grupos.values()]
})
const livres = computed(() => vagas.value.filter((v) => !v.impedimentos.length).length)

/**
 * O que o campo da acomodação diz embaixo (e dentro da lista, se aberta): o que falta para ela
 * abrir, que está procurando, quantas servem ou que nenhuma serve.
 */
const situacaoDaVaga = computed<{ texto: string; tom: 'dica' | 'falta' | 'aviso' }>(() => {
  if (!hospede.value && props.doMapa && acomodacaoId.value === props.doMapa.acomodacaoId)
    return {
      texto: t('reservasDoHotel.nova.vaga.conferirComHospede', {
        acomodacao: props.doMapa.acomodacaoNome,
      }),
      tom: 'falta',
    }
  if (!hospede.value) return { texto: t('reservasDoHotel.nova.vaga.semHospede'), tom: 'falta' }
  if (!entradaData.value) return { texto: t('reservasDoHotel.nova.vaga.semPeriodo'), tom: 'falta' }
  if (carregandoMapa.value) return { texto: t('reservasDoHotel.nova.vaga.procurando'), tom: 'dica' }
  if (erroDoMapa.value) return { texto: erroDoMapa.value, tom: 'aviso' }
  if (!livres.value)
    return { texto: t('reservasDoHotel.nova.vaga.nenhuma', { nome: nomes.value }), tom: 'aviso' }
  return { texto: t('reservasDoHotel.nova.livres', { n: livres.value }, livres.value), tom: 'dica' }
})

/* ------------------------------------------------------------------------- os serviços */

const ativos = computed(() => props.casa.servicos.filter((s) => s.ativo))
function opcoesDaLinha(indice: number): OpcaoDeServico[] {
  const usados = new Set(servicos.value.filter((_, i) => i !== indice).map((s) => s.servico))
  return ativos.value.map((s) => ({
    valor: s.kind,
    rotulo: rotulos.servico(s.kind),
    usado: usados.has(s.kind),
  }))
}
const cabeMaisUm = computed(
  () => servicos.value.length < SERVICOS_MAX && servicos.value.length < ativos.value.length,
)
function acrescentarServico() {
  if (cabeMaisUm.value) servicos.value.push({ servico: null, quantidade: 1 })
}

/** Os serviços por diária escolhidos: a quantidade deles vale para cada dia. */
const porDiaria = computed(() =>
  servicos.value
    .map((s) => ativos.value.find((a) => a.kind === s.servico))
    .filter((s) => s?.porDiaria)
    .map((s) => rotulos.servico(s!.kind)),
)

const servicosDoCorpo = computed(() =>
  servicos.value
    .filter((s) => s.servico && s.quantidade)
    .map((s) => ({ servico: s.servico!, quantidade: s.quantidade! })),
)

/* ------------------------------------------------------------------------- a simulação */

const base = computed(() => {
  if (!hospede.value || !entradaData.value || !saidaData.value || !acomodacaoId.value) return null
  if (!horasOk.value) return null
  return {
    pacienteId: hospede.value.id,
    ...(segundo.value ? { acompanhantePacienteId: segundo.value.id } : {}),
    acomodacaoId: acomodacaoId.value,
    entradaData: entradaData.value,
    saidaData: saidaData.value,
    ...(entradaHora.value ? { entradaHora: entradaHora.value } : {}),
    ...(saidaHora.value ? { saidaHora: saidaHora.value } : {}),
    ...(servicosDoCorpo.value.length ? { servicos: servicosDoCorpo.value } : {}),
  }
})

let espera: ReturnType<typeof setTimeout> | null = null
let rodada = 0
watch(
  () => (aberta.value && base.value ? JSON.stringify(base.value) : null),
  (chave) => {
    if (espera) clearTimeout(espera)
    simulacao.value = null
    erroDaSimulacao.value = ''
    recusadoPorOcupado.value = false
    erroAoCriar.value = null
    rodada++
    simulando.value = Boolean(chave)
    if (!chave) return
    espera = setTimeout(async () => {
      const minha = ++rodada
      try {
        const resposta = await simularReserva(base.value!, parceiroQuery())
        if (minha === rodada) simulacao.value = resposta
      } catch (err) {
        if (minha === rodada)
          erroDaSimulacao.value = lerErroDoCadastro(
            err,
            t('reservasDoHotel.nova.erroSimular'),
          ).mensagem
      } finally {
        if (minha === rodada) simulando.value = false
      }
    }, 400)
  },
)
onBeforeUnmount(() => {
  if (espera) clearTimeout(espera)
})

/** O animal já tem reserva no período: pela simulação ou pela recusa da API ao criar. */
const ocupado = computed(() => Boolean(simulacao.value?.petJaHospedado) || recusadoPorOcupado.value)
/** A acomodação escolhida não serve (corrida: outra reserva entrou entre o mapa e a simulação). */
const indisponivel = computed(() =>
  Boolean(simulacao.value && !simulacao.value.petJaHospedado && !simulacao.value.disponivel),
)
const bloqueada = computed(() => ocupado.value || indisponivel.value)

/* ------------------------------------------------------------------------------- criar */

const opcoesDeOrigem = computed(() =>
  ORIGENS_DO_BALCAO.map((valor) => ({ valor, rotulo: rotulos.origem(valor) })),
)

const secaoDoHospede = ref<HTMLElement | null>(null)
const secaoDoPeriodo = ref<HTMLElement | null>(null)
const secaoDaVaga = ref<HTMLElement | null>(null)

/** Leva até o primeiro campo que falta, sem animação para quem pediu menos movimento. */
async function levarAte(secao: HTMLElement | null, campoId?: string) {
  await nextTick()
  const calmo = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  secao?.scrollIntoView({ block: 'center', behavior: calmo ? 'auto' : 'smooth' })
  if (campoId) document.getElementById(campoId)?.focus({ preventScroll: true })
}

async function criar() {
  tentou.value = true
  if (!hospede.value) return levarAte(secaoDoHospede.value, 'nr-hospede')
  if (!entradaData.value || !horasOk.value) return levarAte(secaoDoPeriodo.value)
  if (!acomodacaoId.value) return levarAte(secaoDaVaga.value)
  if (!base.value || bloqueada.value) return levarAte(secaoDoPeriodo.value)
  const corpo = {
    ...base.value,
    origem: origem.value,
    ...(observacao.value.trim() ? { observacao: observacao.value.trim() } : {}),
    ...(props.inicio ? { esperaId: props.inicio.esperaId } : {}),
  }
  salvando.value = true
  try {
    const reserva = await criarReserva(corpo, chaveador.para(corpo), parceiroQuery())
    chaveador.concluir()
    toast.add({
      severity: 'success',
      summary: t('reservasDoHotel.nova.criada', { nome: nomes.value }),
      detail: rotulos.periodo(reserva.entradaPrevista, reserva.saidaPrevista),
      life: 5000,
    })
    aberta.value = false
    emit('criada', reserva)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    /* O toast fica no pé da gaveta (não tapa o X); dentro dela, um aviso só, no assunto do erro. */
    toast.add({
      severity: 'error',
      summary: t('reservasDoHotel.nova.erroCriar'),
      detail: lido.mensagem,
      life: 8000,
    })
    if (lido.codigo === 'PET_JA_HOSPEDADO_NO_PERIODO') recusadoPorOcupado.value = true
    else
      erroAoCriar.value = {
        mensagem: lido.mensagem,
        daAcomodacao: ERROS_DA_ACOMODACAO.has(lido.codigo),
      }
    void levarAte(erroAoCriar.value?.daAcomodacao ? secaoDaVaga.value : secaoDoPeriodo.value)
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('reservasDoHotel.nova.titulo')"
    icone="ph ph-calendar-plus"
    largura="40rem"
  >
    <form id="nova-reserva" class="eg nr" novalidate @submit.prevent="criar">
      <section ref="secaoDoHospede" class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('reservasDoHotel.nova.quem') }}</h3>
        <div class="eg__secao">
          <label class="eg__rotulo" for="nr-hospede">{{ t('reservasDoHotel.nova.hospede') }}</label>
          <AutoComplete
            ref="campoDoPaciente"
            v-model="paciente"
            input-id="nr-hospede"
            :suggestions="sugestoes"
            :option-label="rotuloDoPaciente"
            :placeholder="t('fila.buscarPaciente')"
            :invalid="tentou && !hospede"
            :disabled="salvando || Boolean(inicio)"
            force-selection
            @complete="buscar"
            @click="abrirLista"
            @keydown.down="abrirLista"
          >
            <template #option="{ option }">
              <OpcaoDoPaciente :paciente="option">{{ rotuloDoPaciente(option) }}</OpcaoDoPaciente>
            </template>
          </AutoComplete>
          <small v-if="tentou && !hospede" class="eg__invalido" role="alert">{{
            t('reservasDoHotel.nova.faltaHospede')
          }}</small>
        </div>
        <div class="eg__secao">
          <label class="eg__rotulo" for="nr-acompanhante">
            {{ t('reservasDoHotel.nova.acompanhante') }}
            <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </label>
          <AutoComplete
            ref="campoDoAcompanhante"
            v-model="acompanhante"
            input-id="nr-acompanhante"
            :suggestions="sugestoes"
            :option-label="rotuloDoPaciente"
            :placeholder="
              hospede ? t('fila.buscarPaciente') : t('reservasDoHotel.nova.acompanhanteAntes')
            "
            :disabled="salvando || !hospede"
            force-selection
            @complete="buscarAcompanhante"
            @click="abrirAcompanhantes"
            @keydown.down="abrirAcompanhantes"
          >
            <template #option="{ option }">
              <OpcaoDoPaciente :paciente="option">{{ rotuloDoPaciente(option) }}</OpcaoDoPaciente>
            </template>
          </AutoComplete>
          <small class="eg__dica">{{ t('reservasDoHotel.nova.acompanhanteDica') }}</small>
        </div>
      </section>

      <section ref="secaoDoPeriodo" class="eg__grupo">
        <h3 id="nr-periodo" class="eg__grupo-titulo">{{ t('reservasDoHotel.nova.quando') }}</h3>
        <PeriodoDaGaveta
          v-model="periodo"
          um-toque="MESMO_DIA"
          rotulo-id="nr-periodo"
          :minimo="hoje"
          :invalido="tentou && !entradaData"
          :desabilitado="salvando"
        />
        <div class="eg__linha">
          <div class="eg__secao">
            <label class="eg__rotulo" for="nr-entrada">{{
              t('reservasDoHotel.nova.entradaHora')
            }}</label>
            <InputMask
              id="nr-entrada"
              v-model="entradaHora"
              mask="99:99"
              :placeholder="casa.politica.horarioDeEntrada"
              :invalid="!horaOk(entradaHora)"
              :disabled="salvando"
            />
          </div>
          <div class="eg__secao">
            <label class="eg__rotulo" for="nr-saida">{{
              t('reservasDoHotel.nova.saidaHora')
            }}</label>
            <InputMask
              id="nr-saida"
              v-model="saidaHora"
              mask="99:99"
              :placeholder="casa.politica.horarioDeSaida"
              :invalid="!horaOk(saidaHora) || !horasDoDiaOk"
              :disabled="salvando"
            />
          </div>
        </div>
        <small v-if="!horasDoDiaOk" class="eg__invalido" role="alert">{{
          t('reservasDoHotel.nova.periodo.horasDoDia')
        }}</small>
        <small v-else class="eg__dica">{{ t('reservasDoHotel.nova.horasDica') }}</small>

        <!--
          O aviso do período, um só: o animal já tem reserva nele (pela simulação ou pela recusa ao
          criar), a API recusou a reserva, ou a simulação não respondeu.
        -->
        <p v-if="ocupado" id="nr-aviso-do-periodo" class="eg__erro" role="alert">
          <i class="ph ph-calendar-x" aria-hidden="true" />
          <span>{{ t('reservasDoHotel.nova.jaHospedadoNome', { nome: nomes }) }}</span>
        </p>
        <p
          v-else-if="erroAoCriar && !erroAoCriar.daAcomodacao"
          id="nr-aviso-do-periodo"
          class="eg__erro"
          role="alert"
        >
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroAoCriar.mensagem }}</span>
        </p>
        <p v-else-if="erroDaSimulacao" class="eg__aviso" role="alert">
          <i class="ph ph-warning" aria-hidden="true" />
          <span>{{ erroDaSimulacao }}</span>
        </p>
      </section>

      <section ref="secaoDaVaga" class="eg__grupo">
        <h3 id="nr-onde" class="eg__grupo-titulo">{{ t('reservasDoHotel.nova.onde') }}</h3>
        <Select
          v-model="acomodacaoId"
          :options="opcoesDeVaga"
          option-label="rotulo"
          option-value="valor"
          option-group-label="rotulo"
          option-group-children="itens"
          option-disabled="impedida"
          :placeholder="t('reservasDoHotel.nova.escolhaVaga')"
          :empty-message="situacaoDaVaga.texto"
          :loading="carregandoMapa"
          aria-labelledby="nr-onde"
          :invalid="tentou && !acomodacaoId"
          :disabled="salvando"
        />
        <p v-if="erroAoCriar?.daAcomodacao" id="nr-aviso-da-vaga" class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroAoCriar.mensagem }}</span>
        </p>
        <p
          v-else-if="indisponivel && simulacao"
          id="nr-aviso-da-vaga"
          class="eg__erro"
          role="alert"
        >
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{
            t('reservasDoHotel.nova.indisponivel', {
              motivos: simulacao.impedimentos.map(rotulos.impedimento).join(', '),
            })
          }}</span>
        </p>
        <p v-else-if="vagaDoMapaRecusada && !acomodacaoId" class="eg__aviso" role="status">
          <i class="ph ph-warning" aria-hidden="true" />
          <span>{{
            t('reservasDoHotel.nova.vaga.doMapaNaoServe', {
              acomodacao: vagaDoMapaRecusada.nome,
              nome: nomes,
              motivos: vagaDoMapaRecusada.motivos,
            })
          }}</span>
        </p>
        <small
          v-else
          :class="
            tentou && !acomodacaoId
              ? 'eg__invalido'
              : situacaoDaVaga.tom === 'dica'
                ? 'eg__dica'
                : 'eg__dica nr__falta'
          "
          aria-live="polite"
        >
          <i
            v-if="situacaoDaVaga.tom !== 'dica'"
            :class="situacaoDaVaga.tom === 'aviso' ? 'ph ph-warning' : 'ph ph-arrow-up'"
            aria-hidden="true"
          />
          {{
            tentou && !acomodacaoId && hospede && entradaData && !carregandoMapa
              ? t('reservasDoHotel.nova.faltaVaga')
              : situacaoDaVaga.texto
          }}
        </small>
        <Button
          v-if="erroDoMapa"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-arrow-clockwise"
          :label="t('common.tryAgain')"
          class="nr__mais"
          @click="lerVagas"
        />
      </section>

      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('reservasDoHotel.nova.servicos') }}</h3>
        <LinhaDoServico
          v-for="(s, i) in servicos"
          :key="i"
          v-model:servico="s.servico"
          v-model:quantidade="s.quantidade"
          :opcoes="opcoesDaLinha(i)"
          :desabilitado="salvando"
          @tirar="servicos.splice(i, 1)"
        />
        <small v-if="porDiaria.length" class="eg__dica">{{
          t('reservasDoHotel.nova.porDiaria', { servicos: porDiaria.join(', ') })
        }}</small>
        <Button
          v-if="ativos.length"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-plus"
          :label="t('reservasDoHotel.nova.acrescentarServico')"
          :disabled="salvando || !cabeMaisUm"
          class="nr__mais"
          @click="acrescentarServico"
        />
        <small v-else class="eg__dica">{{ t('reservasDoHotel.nova.semServicos') }}</small>
      </section>

      <div class="eg__linha">
        <div class="eg__secao">
          <label class="eg__rotulo" for="nr-origem">{{ t('reservasDoHotel.nova.origem') }}</label>
          <Select
            v-model="origem"
            input-id="nr-origem"
            :options="opcoesDeOrigem"
            option-label="rotulo"
            option-value="valor"
            :disabled="salvando"
          />
        </div>
      </div>
      <div class="eg__secao">
        <label class="eg__rotulo" for="nr-obs">
          {{ t('reservasDoHotel.nova.observacao') }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </label>
        <Textarea
          id="nr-obs"
          v-model="observacao"
          rows="2"
          auto-resize
          :maxlength="OBSERVACAO_MAX"
          :disabled="salvando"
        />
      </div>

      <section v-if="simulacao && !bloqueada" class="eg__grupo nr__previa" aria-live="polite">
        <p class="nr__resumo">
          <i class="ph ph-receipt" aria-hidden="true" />
          <span>{{
            [
              rotulos.periodo(simulacao.entrada, simulacao.saida),
              rotulos.diarias(simulacao.diarias),
              veDinheiro && simulacao.orcamento
                ? t('reservasDoHotel.nova.total', {
                    total: rotulos.dinheiro(simulacao.orcamento.totalCentavos),
                    sinal: rotulos.dinheiro(simulacao.orcamento.sinalCentavos),
                  })
                : '',
            ]
              .filter(Boolean)
              .join(' · ')
          }}</span>
        </p>
      </section>
      <p v-else-if="simulando" class="eg__dica nr__calculando" aria-live="polite">
        <i class="ph ph-spinner-gap" aria-hidden="true" />
        {{ t('reservasDoHotel.nova.calculando') }}
      </p>
    </form>
    <template #pe>
      <!--
        Bloqueado, o "Criar reserva" diz por quê ao lado (o molde do Editar aplicação da vacina): o
        aviso com o que fazer está no período ou na acomodação.
      -->
      <p v-if="bloqueada" id="nr-bloqueio" class="nr__porque">
        <i class="ph ph-lock-simple" aria-hidden="true" />
        <span>{{
          ocupado
            ? t('reservasDoHotel.nova.bloqueio.ocupado', { nome: nomes })
            : t('reservasDoHotel.nova.bloqueio.vaga')
        }}</span>
      </p>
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
        form="nova-reserva"
        icon="ph ph-check"
        :label="t('reservasDoHotel.nova.criar')"
        :loading="salvando"
        :disabled="bloqueada"
        :aria-describedby="bloqueada ? 'nr-bloqueio' : undefined"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
/* Nada dentro da gaveta passa da largura dela (o passo do serviço vazava 65 px, 08/12/2026). */
.nr,
.nr > * {
  min-width: 0;
}

.nr__mais {
  justify-self: start;
}

.nr__porque {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 6px;
  margin: 0;
  margin-inline-end: auto;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.35;
}

.nr__porque i {
  flex: none;
  color: var(--risco-tinta);
  font-size: 15px;
}

.nr__falta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.nr__previa {
  padding-top: 16px;
  border-top: 1px solid var(--linha);
}

.nr__resumo {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
}

.nr__resumo i {
  margin-top: 3px;
  color: var(--tinta-2);
}

.nr__calculando {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.nr__calculando i {
  animation: nr-gira 900ms linear infinite;
}

@keyframes nr-gira {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .nr__calculando i {
    animation: none;
  }
}
</style>
