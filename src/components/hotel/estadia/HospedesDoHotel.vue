<script setup lang="ts">
/**
 * Quem está na casa pela API (E7-04a, guia e7 27), em cartões (teste do Luís, 10/12/2026): é a
 * primeira aba do Hoje e onde o menu "Hoje" abre (item 8.7).
 *
 * Três leituras ao mesmo tempo, e os cartões só aparecem quando todas voltam (o esqueleto segura
 * a tela até lá, para nada pular de lugar):
 *
 * - **Os hóspedes** (`GET /hospedes`): o animal, a acomodação, a entrada, a saída, a adaptação e o
 *   boletim esperando a casa (N39).
 * - **A prancheta** das próximas horas: as tarefas atrasadas **pelo nome**, por hóspede (item 0.0,
 *   "o usuário não sabe quais são"), a internação e a rotina parada. Sem ela, o cartão mostra só a
 *   conta que a lista traz e leva à Rotina.
 * - **O turno** (com `hotel.rotina`): as ocorrências graves sem contato com o responsável.
 *
 * O "Ver" das atrasadas abre a gaveta delas, com o "Feito" e o "Não feito" ali mesmo; a marcação
 * segue o padrão das telas (o botão gira e a lista fica "Atualizando" até a prancheta se reler, e
 * o aviso vem no pé da gaveta, sem tapar o X). Enquanto a gaveta está aberta, os cartões não trocam
 * de lugar; ao fechar, quem ficou em dia desce, com um movimento curto que mostra a troca.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import MarcarTarefaGaveta from '@/components/hotel/rotina/MarcarTarefaGaveta.vue'
import {
  atrasadasPorHospede,
  atrasoRecenteInteiro,
  comTarefaTrocada,
  diaDaParede,
  lerComUmaEspera,
  paredeAgora,
  separarSemRegistro,
} from '@/components/hotel/rotina/rotina-do-hotel'
import TarefasAtrasadasGaveta, {
  type HospedeDasAtrasadas,
} from '@/components/hotel/rotina/TarefasAtrasadasGaveta.vue'
import { useMarcacaoDaTarefa } from '@/components/hotel/rotina/useMarcacaoDaTarefa'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { invalidarPendenciasDoPortal } from '@/composables/usePendenciasDoPortal'
import { listarHospedes, type Hospede } from '@/service/parceiro/hotel-estadia-service'
import {
  lerPrancheta,
  lerTurnoAtual,
  type Prancheta,
  type TarefaDaPrancheta,
} from '@/service/parceiro/hotel-rotina-service'

import CartaoDoHospede from './CartaoDoHospede.vue'

const { t } = useI18n()
const { store, parceiroQuery } = useParceiroPortal()

/* Reservar e fazer o check-in: o balcão do hotel (`hotel.reserva`), com o Hotel para escrever. */
const escreve = computed(() => Boolean(store.modulo('HOTEL')?.podeEscrever))
const reserva = computed(() => escreve.value && store.temPermissao('hotel.reserva'))
const daRotina = computed(() => store.temPermissao('hotel.rotina'))
/* Marcar a prancheta: quem cuida da rotina, com o Hotel para escrever (a ficha a API confere). */
const podeMarcar = computed(() => escreve.value && daRotina.value)

const hospedes = ref<Hospede[]>([])
const cursor = ref<string | null>(null)
const carregado = ref(false)
const carregando = ref(false)
const carregandoMais = ref(false)
const erro = ref('')

const prancheta = ref<Prancheta | null>(null)
/** As ocorrências graves sem contato, por estadia (do turno). */
const ocorrencias = ref(new Map<string, number>())

/** O dia e a hora da casa: o relógio da prancheta; antes dela, o offset das datas da lista. */
const parede = computed(() =>
  prancheta.value
    ? { dia: diaDaParede(prancheta.value.agora), hora: prancheta.value.agora.slice(11, 16) }
    : paredeAgora(hospedes.value[0]?.saidaPrevista, Date.now()),
)

/**
 * Só as atrasadas: a prancheta traz sempre as pendentes atrasadas de antes do recorte (até 7 dias),
 * então o recorte da última hora do dia (`de: 23:00`) devolve todas elas e quase nada mais, sem
 * depender do relógio do aparelho bater com o da casa. Falhou, o cartão fica com a conta da lista.
 */
const RECORTE_DAS_ATRASADAS = { de: '23:00' } as const

async function lerAsAtrasadas() {
  try {
    prancheta.value = await lerComUmaEspera(() =>
      lerPrancheta(RECORTE_DAS_ATRASADAS, parceiroQuery()),
    )
    return true
  } catch {
    return false
  }
}

async function lerAsOcorrencias() {
  if (!daRotina.value) return
  try {
    const turno = await lerComUmaEspera(() => lerTurnoAtual(parceiroQuery()))
    const porEstadia = new Map<string, number>()
    for (const ocorrencia of turno.ocorrenciasSemContato)
      porEstadia.set(ocorrencia.hospedagemId, (porEstadia.get(ocorrencia.hospedagemId) ?? 0) + 1)
    ocorrencias.value = porEstadia
  } catch {
    /* sem o turno, o cartão fica sem a linha da ocorrência (a estadia mostra) */
  }
}

async function carregar() {
  carregando.value = true
  erro.value = ''
  try {
    const [pagina] = await Promise.all([
      listarHospedes(null, parceiroQuery()),
      lerAsAtrasadas(),
      lerAsOcorrencias(),
    ])
    hospedes.value = pagina.hospedes
    cursor.value = pagina.proximoCursor
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('estadiaDoHotel.hospedes.erro')).mensagem
  } finally {
    carregando.value = false
    carregado.value = true
  }
}

async function verMais() {
  carregandoMais.value = true
  try {
    const pagina = await listarHospedes(cursor.value, parceiroQuery())
    hospedes.value = [...hospedes.value, ...pagina.hospedes]
    cursor.value = pagina.proximoCursor
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('estadiaDoHotel.hospedes.erro')).mensagem
  } finally {
    carregandoMais.value = false
  }
}

onMounted(() => void carregar())

/* ----------------------------------------------------------------------------- os cartões */

const porId = computed(
  () => new Map((prancheta.value?.hospedes ?? []).map((h) => [h.hospedagemId, h])),
)
const agoraMs = computed(() => (prancheta.value ? Date.parse(prancheta.value.agora) : Date.now()))
/*
 * Só as que ainda dá para registrar (14/12/2026): a que passou das 12 horas ficou sem registro e
 * mora em "Sem registro", na Rotina.
 */
const atrasadas = computed(() =>
  prancheta.value
    ? atrasadasPorHospede(separarSemRegistro(prancheta.value.rondas, agoraMs.value).rondas)
    : null,
)
/*
 * Com o atraso cortado (mais de 500), a API manda as medicações e as mais recentes. Se o corte só
 * pegou o que já ficou sem registro, a lista do que vale está inteira; senão, o cartão fica com a
 * conta da lista e leva à Rotina.
 */
const atrasadasConfiaveis = computed(() =>
  prancheta.value && atrasoRecenteInteiro(prancheta.value, agoraMs.value) ? atrasadas.value : null,
)

function atrasadasDe(hospede: Hospede): TarefaDaPrancheta[] | null {
  const mapa = atrasadasConfiaveis.value
  return mapa ? (mapa.get(hospede.hospedagemId) ?? []) : null
}

/** Do mais urgente para o mais calmo; no mesmo peso, a ordem da API (quem entrou primeiro). */
function peso(hospede: Hospede) {
  const lista = atrasadasDe(hospede)
  if (ocorrencias.value.get(hospede.hospedagemId)) return 0
  if (lista?.some((tarefa) => tarefa.kind === 'MEDICACAO')) return 1
  if (porId.value.get(hospede.hospedagemId)?.alertas.includes('ROTINA_PARADA_SAIDA_VENCIDA'))
    return 1
  if (hospede.atrasado) return 2
  if (lista ? lista.length : (hospede.tarefas?.atrasadas ?? 0) > 0) return 3
  if (hospede.boletimRetido) return 4
  if (hospede.adaptacao === 'ESTRESSADO') return 5
  return 6
}

/*
 * A ordem congela enquanto a gaveta das atrasadas está aberta: o cartão não foge de baixo de quem
 * está marcando. Ao fechar, a lista se reordena (com o movimento curto da grade).
 */
const ordemCongelada = ref<string[] | null>(null)

const ordenados = computed(() => {
  const congelada = ordemCongelada.value
  if (congelada) {
    const posicao = new Map(congelada.map((id, indice) => [id, indice]))
    return [...hospedes.value].sort(
      (a, b) =>
        (posicao.get(a.hospedagemId) ?? Number.MAX_SAFE_INTEGER) -
        (posicao.get(b.hospedagemId) ?? Number.MAX_SAFE_INTEGER),
    )
  }
  return hospedes.value
    .map((hospede, indice) => ({ hospede, indice, peso: peso(hospede) }))
    .sort((a, b) => a.peso - b.peso || a.indice - b.indice)
    .map(({ hospede }) => hospede)
})

const resumo = computed(() =>
  !carregado.value || carregando.value
    ? ''
    : t('estadiaDoHotel.hospedes.resumo', { n: hospedes.value.length }, hospedes.value.length),
)

/* --------------------------------------------------------------------- a gaveta das atrasadas */

const hospedeDasAtrasadas = ref<HospedeDasAtrasadas | null>(null)
const gavetaDasAtrasadas = ref(false)

function verAtrasadas(hospede: Hospede) {
  ordemCongelada.value = ordenados.value.map((h) => h.hospedagemId)
  hospedeDasAtrasadas.value = {
    hospedagemId: hospede.hospedagemId,
    pacienteNome: hospede.pacienteNome,
    acomodacaoNome: hospede.acomodacaoNome,
  }
  gavetaDasAtrasadas.value = true
}

function fechouAsAtrasadas() {
  hospedeDasAtrasadas.value = null
  ordemCongelada.value = null
}

const tarefasDaGaveta = computed(() =>
  hospedeDasAtrasadas.value
    ? (atrasadas.value?.get(hospedeDasAtrasadas.value.hospedagemId) ?? [])
    : [],
)

const marcacao = useMarcacaoDaTarefa(async (tarefa) => {
  const releu = await lerAsAtrasadas()
  /* Não releu: a tarefa muda pelo que a API devolveu (a gaveta não volta a oferecer o "Feito"). */
  if (!releu && tarefa && prancheta.value)
    prancheta.value = comTarefaTrocada(prancheta.value, tarefa)
  invalidarPendenciasDoPortal()
})

/* ------------------------------------------------------------------------------- o vazio */

/*
 * O vazio que ensina (o desenho de Acessos, 17/11/2026): ninguém na casa, como um hóspede chega
 * aqui, em três etapas, com o botão de cada uma para o balcão (17/11/2026): a reserva abre a
 * gaveta de Nova reserva (`?novo=1`), o check-in leva às Reservas, de onde ele sai, e a estadia
 * começa sozinha, sem botão.
 */
const passosDoHospede = computed<PassoDoGuia[]>(() => {
  const passo = (id: string, icone: string, acao?: PassoDoGuia['acao']): PassoDoGuia => ({
    id,
    icone,
    titulo: t(`estadiaDoHotel.hospedes.guia.${id}.titulo`),
    texto: t(`estadiaDoHotel.hospedes.guia.${id}.texto`),
    acao,
  })

  return [
    passo(
      'reserva',
      'ph ph-calendar-check',
      reserva.value
        ? {
            rotulo: t('reservasDoHotel.nova.titulo'),
            icone: 'ph ph-plus',
            to: { path: '/hotel/reservas', query: { novo: '1' } },
          }
        : undefined,
    ),
    passo('checkin', 'ph ph-sign-in', {
      rotulo: t('hotel.mapa.verReservas'),
      icone: 'ph ph-calendar-blank',
      to: '/hotel/reservas',
    }),
    passo('estadia', 'ph ph-heart'),
  ]
})
</script>

<template>
  <UiPagina :titulo="t('estadiaDoHotel.hospedes.titulo')" :resumo="resumo" icone="ph ph-heart">
    <div class="hh">
      <p v-if="erro" class="ui-folha hh__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('rotinaDoHotel.prancheta.tentarDeNovo')"
          :loading="carregando"
          @click="carregar"
        />
      </p>

      <!-- A primeira leitura: cartões em cinza, no mesmo desenho, até as três leituras voltarem. -->
      <ul
        v-if="!carregado || (carregando && !hospedes.length)"
        class="hh__grade"
        aria-busy="true"
        :aria-label="t('estadiaDoHotel.hospedes.carregando')"
      >
        <li v-for="n in 6" :key="n" class="hh__esqueleto">
          <span class="hh__esqueleto-quem">
            <Skeleton shape="circle" size="3.25rem" />
            <span class="hh__esqueleto-titulos">
              <Skeleton :width="n % 2 ? '7rem' : '5.5rem'" height="1.05rem" />
              <Skeleton width="9rem" height="0.8rem" />
            </span>
          </span>
          <span class="hh__esqueleto-fatos">
            <Skeleton width="6rem" height="2.1rem" />
            <Skeleton width="6rem" height="2.1rem" />
          </span>
          <Skeleton :width="n % 3 ? '80%' : '60%'" height="0.9rem" />
        </li>
      </ul>

      <TransitionGroup
        v-else-if="ordenados.length"
        tag="ul"
        name="hh-cartao"
        class="hh__grade"
        :aria-label="t('estadiaDoHotel.hospedes.titulo')"
      >
        <CartaoDoHospede
          v-for="hospede in ordenados"
          :key="hospede.hospedagemId"
          :hospede="hospede"
          :hoje="parede.dia"
          :atrasadas="atrasadasDe(hospede)"
          :ocorrencias="ocorrencias.get(hospede.hospedagemId) ?? 0"
          :na-internacao="porId.get(hospede.hospedagemId)?.naInternacao ?? false"
          :rotina-parada="
            porId.get(hospede.hospedagemId)?.alertas.includes('ROTINA_PARADA_SAIDA_VENCIDA') ??
            false
          "
          @ver-atrasadas="verAtrasadas(hospede)"
        />
      </TransitionGroup>

      <UiVazioIlustrado
        v-else-if="!erro"
        icone="ph ph-heart"
        :titulo="t('estadiaDoHotel.hospedes.vazio')"
        :texto="t('estadiaDoHotel.hospedes.vazioTexto')"
        :guia-titulo="t('estadiaDoHotel.hospedes.guia.titulo')"
        :passos="passosDoHospede"
      />

      <Button
        v-if="cursor && carregado"
        type="button"
        severity="secondary"
        outlined
        class="hh__mais"
        :label="t('reservasDoHotel.lista.verMais')"
        :loading="carregandoMais"
        @click="verMais"
      />
    </div>

    <TarefasAtrasadasGaveta
      v-model:visible="gavetaDasAtrasadas"
      :hospede="hospedeDasAtrasadas"
      :tarefas="tarefasDaGaveta"
      :pode-marcar="podeMarcar"
      :ocupada="marcacao.ocupada.value"
      :atualizando="marcacao.atualizando.value"
      :hoje="parede.dia"
      @feito="marcacao.feito"
      @nao-feito="marcacao.naoFeito"
      @fechou="fechouAsAtrasadas"
    />
    <MarcarTarefaGaveta
      v-model:visible="marcacao.gavetaAberta.value"
      :pedido="marcacao.pedido.value"
      @marcada="marcacao.registradaNaGaveta"
      @recado="marcacao.recadoDaGaveta"
    />
  </UiPagina>
</template>

<style scoped>
.hh {
  display: grid;
  gap: 16px;
}

.hh__erro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin: 0;
  padding: 14px 20px;
  color: var(--risco-tinta);
  font-size: 14px;
}

.hh__erro > span {
  flex: 1;
  min-width: 12rem;
}

/*
 * A grade dos cartões: três colunas a 1440, duas a 1024, uma no estreito. A altura vem do conteúdo
 * de cada fila; o cartão mais baixo fica com a sobra embaixo, nunca no meio.
 */
.hh__grade {
  position: relative;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 19.5rem), 1fr));
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* O esqueleto tem a mesma beira do cartão (`CartaoDoHospede`): carregado, nada muda de lugar. */
.hh__esqueleto {
  display: grid;
  gap: 16px;
  padding: 16px 18px 18px 20px;
  border-radius: 20px;
  background: var(--app-veu, var(--superficie-2));
  box-shadow: inset 0 0 0 1px var(--app-regua, var(--linha-suave));
  pointer-events: none;
}

.hh__esqueleto-quem {
  display: flex;
  align-items: center;
  gap: 14px;
}

.hh__esqueleto-titulos {
  display: grid;
  gap: 8px;
}

.hh__esqueleto-fatos {
  display: flex;
  gap: 24px;
}

.hh__mais {
  justify-self: start;
}

/* Ao fechar a gaveta, quem ficou em dia troca de lugar: um deslize curto mostra para onde foi. */
.hh-cartao-move {
  transition: transform var(--pj-tempo-medio, 200ms) ease-out;
}

@media (prefers-reduced-motion: reduce) {
  .hh-cartao-move {
    transition: none;
  }
}
</style>
