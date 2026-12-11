<script setup lang="ts">
/**
 * A lista de reservas (E7-02b, guia e7 28): abre no que está por vir ("a partir de ontem" na casa)
 * e o histórico fica a um toque. A pendente diz há quanto tempo espera (não expira sozinha). O
 * cursor só vale para o mesmo filtro: cursor inválido recarrega do começo.
 *
 * Teste do Luís, 10/12/2026 (2.3, "melhorar visual e organização da lista de reservas"):
 * - **Próximas** em grupos por dia da entrada ("Hoje", "Amanhã", "sexta, 12 de dez."), a mais
 *   próxima primeiro; a entrada de antes de hoje num grupo no alto, com a pendente e a confirmada
 *   que não entraram à mostra e quem está na casa recolhido ("Mostrar as outras");
 * - **Histórico** em grupos por mês, do mais recente para o mais antigo. A API só ordena por entrada
 *   crescente, então o histórico é lido um mês por vez, para trás (`lista-de-reservas.ts`);
 * - a linha (`LinhaDaReserva`) com a entrada, o animal, a saída, o estado, o que falta (sinal,
 *   documento) e o dinheiro só para quem tem `hotel.valores`;
 * - 0.0: a primeira leitura em esqueleto no desenho da linha; trocar o filtro esmaece a lista
 *   (`UiAtualizando`) até a nova chegar, sem piscar vazio.
 *
 * O documento que falta vem do selo da grade (`comSelo`), lido depois da lista e só para as
 * próximas 45 dias: sem ele, a linha só não mostra o selo.
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, onActivated, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import UiAtualizando from '@/components/ui/UiAtualizando.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import {
  lerGrade,
  listarReservas,
  type ItemDaLista,
  type StatusDaReserva,
} from '@/service/parceiro/hotel-reservas-service'

import LinhaDaReserva from './LinhaDaReserva.vue'
import {
  agruparPorDia,
  agruparPorMes,
  doMes,
  faltaDocumento,
  isoDoDia,
  janelaDoMes,
  janelaDoSelo,
  mesAnterior,
  mesDoInstante,
  separarAntes,
  type FaltaDeDocumento,
} from './lista-de-reservas'
import { useRotulosDasReservas } from './useRotulosDasReservas'

const props = defineProps<{
  /** "Nova reserva" no vazio: a mesma condição do botão do alto (`hotel.reserva`). */
  podeReservar?: boolean
}>()
const emit = defineEmits<{ nova: [] }>()

const { t } = useI18n()
const rotulos = useRotulosDasReservas()
const { store, parceiroQuery } = useParceiroPortal()
const veDinheiro = computed(() => store.temPermissao('hotel.valores'))

type Quando = 'PROXIMAS' | 'HISTORICO'
type FiltroDeStatus = 'TODAS' | StatusDaReserva

/** Uma página das próximas; um mês do histórico pode precisar de mais de uma. */
const POR_PAGINA = 50
/** O teto de meses lidos de uma vez no histórico, pulando os vazios. */
const MESES_POR_VEZ = 24

const quando = ref<Quando>('PROXIMAS')
const filtro = ref<FiltroDeStatus>('TODAS')

/** O que está na tela (muda só quando a leitura nova chega: o filtro novo não pisca vazio). */
const itens = ref<ItemDaLista[]>([])
const itensDe = ref<{ quando: Quando; filtro: FiltroDeStatus }>({
  quando: 'PROXIMAS',
  filtro: 'TODAS',
})
const hoje = ref(isoDoDia(new Date()))
/** Próximas: o cursor da página seguinte. */
const cursor = ref<string | null>(null)
/** Histórico: o mês mais antigo já lido e o mês da reserva mais antiga da casa (com o filtro). */
const mesLido = ref<string | null>(null)
const mesMaisAntigo = ref<string | null>(null)
const documentos = ref(new Map<string, FaltaDeDocumento>())

const lida = ref(false)
const carregando = ref(false)
const carregandoMais = ref(false)
const erro = ref('')

const opcoesDeQuando = computed(() => [
  { valor: 'PROXIMAS', rotulo: t('reservasDoHotel.lista.proximas') },
  { valor: 'HISTORICO', rotulo: t('reservasDoHotel.lista.historico') },
])
const opcoesDeStatus = computed(() => [
  { valor: 'TODAS', rotulo: t('reservasDoHotel.lista.todas') },
  ...(['PENDENTE', 'CONFIRMADA', 'HOSPEDADO'] as const).map((valor) => ({
    valor,
    rotulo: rotulos.status(valor),
  })),
])

const statusDo = (f: FiltroDeStatus) => (f === 'TODAS' ? null : [f])

/* ------------------------------------------------------------------------------ o histórico */

/** Um mês inteiro do histórico (todas as páginas), só com quem entrou nele. */
async function lerMes(mes: string, f: FiltroDeStatus) {
  const { de, ate } = janelaDoMes(mes, hoje.value)
  const todos: ItemDaLista[] = []
  let seguinte: string | null = null
  do {
    const pagina = await listarReservas(
      {
        status: statusDo(f),
        historico: true,
        de,
        ate,
        cursor: seguinte,
        limit: POR_PAGINA,
      },
      parceiroQuery(),
    )
    todos.push(...pagina.itens)
    seguinte = pagina.proximoCursor
  } while (seguinte)
  return doMes(todos, mes)
}

/** O mês da reserva mais antiga (a API ordena pela entrada crescente: a primeira é ela). */
async function lerMesMaisAntigo(f: FiltroDeStatus) {
  const pagina = await listarReservas(
    { status: statusDo(f), historico: true, limit: 1 },
    parceiroQuery(),
  )
  return pagina.itens[0] ? mesDoInstante(pagina.itens[0].entradaPrevista) : null
}

/**
 * Lê para trás a partir de `mes` até achar reservas (pulando os meses vazios), sem passar do mês
 * da mais antiga. Devolve o que achou e o último mês lido.
 */
async function lerParaTras(mes: string, f: FiltroDeStatus, limite: string | null) {
  const achados: ItemDaLista[] = []
  let atual = mes
  let ultimo: string | null = null
  for (let lidos = 0; lidos < MESES_POR_VEZ; lidos++) {
    if (!limite || atual < limite) break
    achados.push(...(await lerMes(atual, f)))
    ultimo = atual
    atual = mesAnterior(atual)
    if (achados.length) break
  }
  return { achados, ultimo }
}

/* ------------------------------------------------------------------------------- a leitura */

let rodada = 0

async function carregar() {
  const minha = ++rodada
  const pedido = { quando: quando.value, filtro: filtro.value }
  carregando.value = true
  erro.value = ''
  hoje.value = isoDoDia(new Date())
  try {
    if (pedido.quando === 'PROXIMAS') {
      const pagina = await listarReservas(
        { status: statusDo(pedido.filtro), limit: POR_PAGINA },
        parceiroQuery(),
      )
      if (minha !== rodada) return
      itens.value = pagina.itens
      cursor.value = pagina.proximoCursor
      mesLido.value = null
    } else {
      const limite = await lerMesMaisAntigo(pedido.filtro)
      const { achados, ultimo } = await lerParaTras(hoje.value.slice(0, 7), pedido.filtro, limite)
      if (minha !== rodada) return
      itens.value = achados
      cursor.value = null
      mesLido.value = ultimo
      mesMaisAntigo.value = limite
    }
    itensDe.value = pedido
    lida.value = true
  } catch (err) {
    if (minha === rodada)
      erro.value = lerErroDoCadastro(err, t('reservasDoHotel.lista.erro')).mensagem
  } finally {
    if (minha === rodada) carregando.value = false
  }
  if (minha === rodada && pedido.quando === 'PROXIMAS') void lerDocumentos(minha)
}

/** Próximas: a página seguinte. Histórico: os meses de antes. */
async function verMais() {
  const minha = rodada
  const pedido = itensDe.value
  carregandoMais.value = true
  erro.value = ''
  try {
    if (pedido.quando === 'PROXIMAS') {
      const pagina = await listarReservas(
        { status: statusDo(pedido.filtro), limit: POR_PAGINA, cursor: cursor.value },
        parceiroQuery(),
      )
      if (minha !== rodada) return
      itens.value = [...itens.value, ...pagina.itens]
      cursor.value = pagina.proximoCursor
      void lerDocumentos(minha)
    } else if (mesLido.value) {
      const { achados, ultimo } = await lerParaTras(
        mesAnterior(mesLido.value),
        pedido.filtro,
        mesMaisAntigo.value,
      )
      if (minha !== rodada) return
      itens.value = [...itens.value, ...achados]
      mesLido.value = ultimo ?? mesAnterior(mesLido.value)
    }
  } catch (err) {
    if (minha !== rodada) return
    if (err instanceof ApiError && err.detalhes.errorKey === 'CURSOR_INVALIDO') {
      cursor.value = null
      return carregar()
    }
    erro.value = lerErroDoCadastro(err, t('reservasDoHotel.lista.erro')).mensagem
  } finally {
    carregandoMais.value = false
  }
}

/** O selo da documentação das próximas (pendentes e confirmadas), pela grade. */
async function lerDocumentos(minha: number) {
  const janela = janelaDoSelo(itens.value, hoje.value)
  if (!janela) {
    documentos.value = new Map()
    return
  }
  try {
    const grade = await lerGrade(janela.de, janela.ate, true, parceiroQuery())
    if (minha !== rodada) return
    const mapa = new Map<string, FaltaDeDocumento>()
    for (const barra of grade.barras) {
      const falta = faltaDocumento(barra.selo)
      if (falta) mapa.set(barra.reservaId, falta)
    }
    documentos.value = mapa
  } catch {
    /* O selo é um a mais: sem ele, a lista fica como está. */
  }
}

onMounted(() => void carregar())
watch([quando, filtro], () => void carregar())

/* Viva no `KeepAlive` das vistas: ao voltar para a Lista, relê por cima do que já estava. */
let ativada = false
onActivated(() => {
  if (ativada) void carregar()
  ativada = true
})

/* ------------------------------------------------------------------------------- os grupos */

type Grupo = {
  chave: string
  titulo: string
  modo: 'hora' | 'dia'
  itens: ItemDaLista[]
  contagem: string
  /** Antes de hoje, recolhido: quantas linhas estão escondidas atrás do "Mostrar as outras". */
  recolhidas: number
  /** Antes de hoje, aberto: o "Mostrar menos" no pé do grupo. */
  aberto: boolean
}

/** Recolher só quando esconde pelo menos isto (uma ou duas linhas ficam à mostra). */
const RECOLHER_A_PARTIR = 3
const mostrarAntes = ref(false)
watch([quando, filtro], () => (mostrarAntes.value = false))

const temMais = computed(() =>
  itensDe.value.quando === 'PROXIMAS'
    ? Boolean(cursor.value)
    : Boolean(mesLido.value && mesMaisAntigo.value && mesLido.value > mesMaisAntigo.value),
)

const grupos = computed<Grupo[]>(() => {
  if (itensDe.value.quando === 'HISTORICO')
    return agruparPorMes(itens.value).map((g) => ({
      chave: g.chave,
      titulo: rotulos.tituloDoMes(g.chave),
      modo: 'dia',
      itens: g.itens,
      contagem: String(g.itens.length),
      recolhidas: 0,
      aberto: false,
    }))
  const porDia = agruparPorDia(itens.value, hoje.value)
  return porDia.map((g, i) => {
    /* O último dia pode continuar na página seguinte: a contagem diz "12+". */
    const contagem =
      i === porDia.length - 1 && cursor.value ? `${g.itens.length}+` : String(g.itens.length)
    if (g.dia)
      return {
        chave: g.chave,
        titulo: rotulos.tituloDoDia(g.dia, hoje.value),
        modo: 'hora',
        itens: g.itens,
        contagem,
        recolhidas: 0,
        aberto: false,
      }
    /*
     * Antes de hoje, sem filtro: a pendente e a confirmada que não entraram pedem o balcão e ficam
     * à mostra; quem está na casa e a que terminou ficam recolhidas, para o "Hoje" não descer
     * para longe (com "Na casa" escolhido, a lista é justamente delas e vem aberta).
     */
    const { esperadas, resto } = separarAntes(g.itens)
    const recolhe = itensDe.value.filtro === 'TODAS' && resto.length >= RECOLHER_A_PARTIR
    const fechado = recolhe && !mostrarAntes.value
    return {
      chave: g.chave,
      titulo: t('reservasDoHotel.lista.grupo.antes'),
      modo: 'dia',
      itens: fechado ? esperadas : [...esperadas, ...resto],
      contagem,
      recolhidas: fechado ? resto.length : 0,
      aberto: recolhe && mostrarAntes.value,
    }
  })
})

/*
 * O vazio que ensina (o desenho de Acessos, 17/11/2026): sem reserva pela frente, como uma reserva
 * anda, em três etapas, e "Nova reserva" embaixo. O Histórico vazio diz o que aparece nele; com
 * uma situação escolhida, o vazio é do filtro e chama "Ver todas".
 */
const semFiltro = computed(() => itensDe.value.filtro === 'TODAS')

const vazioDoFiltro = computed(() => {
  const f = itensDe.value.filtro
  if (f === 'TODAS') return ''
  return itensDe.value.quando === 'PROXIMAS'
    ? t('reservasDoHotel.lista.vazioFiltro.proximas', { status: rotulos.status(f) })
    : t('reservasDoHotel.lista.vazioFiltro.historico', { status: rotulos.status(f) })
})

/*
 * Cada etapa com o botão dela para o balcão (17/11/2026): a Nova reserva abre a gaveta; registrar
 * o sinal e fazer o check-in moram na reserva, e ficam apagados até haver uma.
 */
const passosDaReserva = computed<PassoDoGuia[]>(() => {
  const passo = (id: string, icone: string, acao?: PassoDoGuia['acao']): PassoDoGuia => ({
    id,
    icone,
    titulo: t(`reservasDoHotel.lista.guia.${id}.titulo`),
    texto: t(`reservasDoHotel.lista.guia.${id}.texto`),
    acao: props.podeReservar ? acao : undefined,
  })

  return [
    passo('entra', 'ph ph-calendar-plus', {
      rotulo: t('reservasDoHotel.nova.titulo'),
      icone: 'ph ph-plus',
      aoClicar: () => emit('nova'),
    }),
    passo('sinal', 'ph ph-coins', {
      rotulo: t('reservasDoHotel.pagamento.titulo'),
      icone: 'ph ph-coins',
      bloqueada: true,
    }),
    passo('estadia', 'ph ph-door-open', {
      rotulo: t('estadiaDoHotel.checkin.titulo'),
      icone: 'ph ph-sign-in',
      bloqueada: true,
    }),
  ]
})

defineExpose({ carregar })
</script>

<template>
  <div class="lr">
    <div class="lr__filtros">
      <SelectButton
        v-model="quando"
        :options="opcoesDeQuando"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('reservasDoHotel.lista.quando')"
      />
      <SelectButton
        v-model="filtro"
        :options="opcoesDeStatus"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('reservasDoHotel.lista.filtro')"
      />
    </div>

    <!-- A primeira leitura: o esqueleto no desenho da linha (a hora, o retrato, o nome, o selo). -->
    <section
      v-if="!lida && !erro"
      class="ui-folha ui-lista lr__folha"
      aria-busy="true"
      :aria-label="t('reservasDoHotel.lista.carregando')"
    >
      <div class="lr__grupo">
        <p class="lr__grupo-titulo" aria-hidden="true">
          <Skeleton width="4.5rem" height="0.8rem" />
        </p>
        <ul class="ui-lista" aria-hidden="true">
          <li v-for="n in 5" :key="n" class="ui-linha lr__esqueleto">
            <span class="lr__esqueleto-quando">
              <Skeleton width="2.75rem" height="0.95rem" />
              <Skeleton width="2.25rem" height="0.65rem" />
            </span>
            <Skeleton shape="circle" size="2.5rem" />
            <span class="ui-linha__texto">
              <Skeleton :width="n % 2 ? '9rem' : '7rem'" height="0.95rem" />
              <Skeleton :width="n % 2 ? '14rem' : '11rem'" height="0.75rem" />
            </span>
            <Skeleton width="6.5rem" height="1.5rem" border-radius="999px" />
          </li>
        </ul>
      </div>
    </section>

    <!-- A primeira leitura falhou: o erro e o "Tentar de novo", nunca a lista vazia. -->
    <section v-else-if="!lida" class="ui-folha ui-vazio lr__falha" role="alert">
      <strong>{{ t('reservasDoHotel.lista.erro') }}</strong>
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

    <template v-else>
      <p v-if="erro" class="lr__erro" role="alert">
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

      <UiAtualizando :ativo="carregando">
        <section
          v-if="grupos.length"
          class="ui-folha ui-lista lr__folha"
          :aria-label="
            itensDe.quando === 'PROXIMAS'
              ? t('reservasDoHotel.lista.proximas')
              : t('reservasDoHotel.lista.historico')
          "
        >
          <section
            v-for="grupo in grupos"
            :key="grupo.chave"
            class="lr__grupo"
            :aria-labelledby="`lr-grupo-${grupo.chave}`"
          >
            <h3 :id="`lr-grupo-${grupo.chave}`" class="lr__grupo-titulo">
              {{ grupo.titulo }}
              <span class="ui-contagem">{{ grupo.contagem }}</span>
            </h3>
            <ul v-if="grupo.itens.length" :id="`lr-linhas-${grupo.chave}`" class="ui-lista">
              <li v-for="item in grupo.itens" :key="item.id">
                <LinhaDaReserva
                  :item="item"
                  :hoje="hoje"
                  :modo="grupo.modo"
                  :ve-dinheiro="veDinheiro"
                  :documento="documentos.get(item.id) ?? null"
                />
              </li>
            </ul>
            <div v-if="grupo.recolhidas || grupo.aberto" class="lr__recolhidas">
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                :icon="grupo.aberto ? 'ph ph-caret-up' : 'ph ph-caret-down'"
                :label="
                  grupo.aberto
                    ? t('reservasDoHotel.lista.mostrarMenos')
                    : t(
                        'reservasDoHotel.lista.mostrarOutras',
                        { n: grupo.recolhidas },
                        grupo.recolhidas,
                      )
                "
                :aria-expanded="grupo.aberto"
                :aria-controls="`lr-linhas-${grupo.chave}`"
                @click="mostrarAntes = !mostrarAntes"
              />
            </div>
          </section>
        </section>

        <section v-else-if="!semFiltro" class="ui-folha ui-vazio">
          <strong>{{ vazioDoFiltro }}</strong>
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-funnel-simple"
            :label="t('reservasDoHotel.lista.verTodas')"
            @click="filtro = 'TODAS'"
          />
        </section>

        <UiVazioIlustrado
          v-else-if="itensDe.quando === 'PROXIMAS'"
          icone="ph ph-calendar-blank"
          :titulo="t('reservasDoHotel.lista.proximasVazio.titulo')"
          :texto="t('reservasDoHotel.lista.proximasVazio.texto')"
          :guia-titulo="t('reservasDoHotel.lista.guia.titulo')"
          :passos="passosDaReserva"
        />

        <UiVazioIlustrado
          v-else
          icone="ph ph-clock-counter-clockwise"
          :titulo="t('reservasDoHotel.lista.historicoVazio.titulo')"
          :texto="t('reservasDoHotel.lista.historicoVazio.texto')"
        />
      </UiAtualizando>

      <Button
        v-if="temMais"
        type="button"
        severity="secondary"
        outlined
        class="lr__mais"
        :icon="itensDe.quando === 'PROXIMAS' ? 'ph ph-caret-down' : 'ph ph-clock-counter-clockwise'"
        :label="
          itensDe.quando === 'PROXIMAS'
            ? t('reservasDoHotel.lista.verMais')
            : t('reservasDoHotel.lista.verAntigas')
        "
        :loading="carregandoMais"
        :disabled="carregando"
        @click="verMais"
      />
    </template>
  </div>
</template>

<style scoped>
.lr {
  display: grid;
  gap: 16px;
}

.lr__filtros {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

/* A largura da lista manda no desenho da linha (`LinhaDaReserva`). */
.lr__folha {
  container: lista-de-reservas / inline-size;
}

.lr__grupo + .lr__grupo {
  border-top: 1px solid var(--linha-suave);
}

.lr__grupo-titulo {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 14px 24px 2px;
  color: var(--tinta-2);
  font-size: 13px;
  font-weight: 600;
}

/* O primeiro grupo encosta no alto da caixa: o título ganha o respiro do canto. */
.lr__grupo:first-child .lr__grupo-titulo {
  padding-top: 18px;
}

/* O "Mostrar as outras" do grupo de antes de hoje, no alinhamento das linhas. */
.lr__recolhidas {
  padding: 4px 24px 16px;
}

.lr__grupo > .lr__grupo-titulo + .lr__recolhidas {
  padding-top: 10px;
}

.lr__esqueleto {
  pointer-events: none;
}

.lr__esqueleto-quando {
  display: grid;
  width: 4.75rem;
  flex: none;
  gap: 5px;
}

.lr__falha {
  justify-items: start;
}

.lr__erro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  margin: 0;
  color: var(--tinta);
  font-size: 13.5px;
}

.lr__erro i {
  color: var(--risco-tinta);
  font-size: 16px;
}

.lr__mais {
  justify-self: start;
}
</style>
