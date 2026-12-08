<script setup lang="ts">
/**
 * "Preparar o hotel": o guia que deixa a casa pronta para receber hóspedes em quatro passos curtos,
 * numa gaveta lateral em passos (o desenho do Novo paciente). Pedido do Luís em 08/12/2026: "um
 * tutorial guiado rápido ajudando ele a configurar o hotel assim que ele acessa pela primeira vez
 * ou recebe".
 *
 * Sem ele, montar a casa pedia umas quinze ações por cinco vistas de A casa: o corredor, o tipo e
 * a tarifa antes de poder criar a primeira acomodação, e cada acomodação numa gaveta. Aqui:
 *
 * 1. **Regras** — horários, meia diária, sinal e cancelamento, já com o padrão do sistema.
 * 2. **Diária** — a primeira tabela de preço, por porte.
 * 3. **Acomodações** — tipo, quantas, corredor e quem cabe; o guia cria o corredor, o tipo e todas
 *    as acomodações de uma vez, numeradas ("Suíte 1", "Suíte 2"…). Dá para repetir com outro grupo.
 * 4. **Vacinas** — o que se pede na entrada, com as mais comuns já marcadas.
 *
 * Feito é o que a casa já tem (`configurar-hotel.ts`): o guia abre no primeiro passo por fazer e
 * nunca cria de novo o que existe. Cada passo grava ao continuar; fechar no meio não perde o que
 * já foi salvo. As gravações são as mesmas rotas das telas de A casa (guia e7, seções 3 a 10).
 */
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import InputMask from 'primevue/inputmask'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import ProgressBar from 'primevue/progressbar'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, type RouteLocationRaw } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { ICONE_DA_CASA, useRotulosDaCasa } from '@/components/hotel/casa/useRotulosDaCasa'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { criarChaveadorDeIdempotencia, novaChaveDeIdempotencia } from '@/service/idempotencia'
import {
  CANCELAMENTO_MAX_DIAS,
  CAPACIDADE_MAX,
  criarAcomodacao,
  criarAgrupamento,
  criarExigencia,
  criarTarifa,
  DIARIA_MAX_CENTAVOS,
  ESPECIES,
  HIGIENIZACAO_MAX_MINUTOS,
  NOME_MAX,
  NOME_VALIDO,
  PORTES,
  salvarPolitica,
  type EspecieDaCasa,
  type KindDeExigencia,
  type PorteDaCasa,
} from '@/service/parceiro/hotel-casa-service'

import {
  comOMesmoNome,
  desenhoPelasEspecies,
  EXIGENCIAS_SUGERIDAS,
  exigenciaDoGuia,
  exigenciasParaACasa,
  NOME_BASE_MAX,
  nomeComparavel,
  nomeLimpo,
  nomesDasAcomodacoes,
  PASSOS_DO_GUIA,
  primeiroPorFazer,
  QUANTIDADE_MAX,
  quantosFeitos,
  type IdDoPasso,
} from './configurar-hotel'
import { useGuiaDoHotel } from './useGuiaDoHotel'

const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const rotulos = useRotulosDaCasa()
const { store, parceiroQuery } = useParceiroPortal()
const guia = useGuiaDoHotel()
const casa = guia.casa

const FORMULARIO = 'guia-do-hotel'

/* ----------------------------------------------------------------------------- as etapas */

type Etapa = 'boasVindas' | IdDoPasso | 'pronto'

const etapa = ref<Etapa>('boasVindas')
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')

const ICONE_DO_PASSO: Record<IdDoPasso, string> = {
  regras: 'ph ph-scroll',
  preco: 'ph ph-currency-circle-dollar',
  acomodacoes: 'ph ph-house-line',
  exigencias: 'ph ph-syringe',
}

const passos = computed(() =>
  PASSOS_DO_GUIA.map((id) => ({
    id,
    icone: ICONE_DO_PASSO[id],
    rotulo: t(`casaDoHotel.configurar.passos.${id}`),
    feito: Boolean(guia.feitos.value?.[id]),
  })),
)

const indiceDaEtapa = computed(() => PASSOS_DO_GUIA.indexOf(etapa.value as IdDoPasso))

/** O passo que a pessoa pode abrir pelo número: o feito e o primeiro por fazer. */
function podeIr(id: IdDoPasso) {
  const feitos = guia.feitos.value
  if (!feitos || salvando.value) return false
  return feitos[id] || primeiroPorFazer(feitos) === id
}

/** Abre no primeiro passo por fazer; com nada feito, a apresentação; com tudo, o fecho. */
function etapaInicial(): Etapa {
  const feitos = guia.feitos.value
  if (!feitos || quantosFeitos(feitos) === 0) return 'boasVindas'
  return primeiroPorFazer(feitos) ?? 'pronto'
}

const titulo = ref<HTMLElement | null>(null)

async function irPara(proxima: Etapa) {
  etapa.value = proxima
  tentou.value = false
  erro.value = ''
  await nextTick()
  /* Trocar de passo volta a gaveta para o alto, com o foco no título do passo novo. */
  titulo.value?.closest('.p-drawer-content')?.scrollTo({ top: 0 })
  titulo.value?.focus({ preventScroll: true })
}

function seguinte(de: IdDoPasso): Etapa {
  return PASSOS_DO_GUIA[PASSOS_DO_GUIA.indexOf(de) + 1] ?? 'pronto'
}

watch(aberta, async (agora) => {
  if (!agora) return
  erro.value = ''
  tentou.value = false
  await guia.carregar()
  prepararTudo()
  await irPara(etapaInicial())
})

/** Grava, relê a casa e segue. Recusa da API fica no passo, com o motivo à vista. */
async function gravar(acao: () => Promise<unknown>, depois: Etapa) {
  salvando.value = true
  erro.value = ''
  try {
    await acao()
    await guia.mudou()
    await irPara(depois)
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem
  } finally {
    salvando.value = false
  }
}

/* --------------------------------------------------------------------------- 1. as regras */

const regras = reactive({
  entrada: '',
  saida: '',
  limite: '',
  meia: null as number | null,
  sinal: null as number | null,
  cancelamento: null as number | null,
})

function prepararRegras() {
  const politica = casa.value?.politica
  if (!politica) return
  regras.entrada = politica.horarioDeEntrada
  regras.saida = politica.horarioDeSaida
  regras.limite = politica.limiteMeiaDiaria
  regras.meia = politica.meiaDiariaPercentual ?? 50
  regras.sinal = politica.sinalPercentual ?? 30
  regras.cancelamento = politica.cancelamentoSemCustoDias ?? 7
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/
const horaValida = (valor: string) => HORA.test(valor)
const saidaDepois = computed(
  () => horaValida(regras.saida) && horaValida(regras.limite) && regras.saida > regras.limite,
)
const regrasValidas = computed(
  () =>
    [regras.entrada, regras.saida, regras.limite].every(horaValida) &&
    !saidaDepois.value &&
    regras.meia !== null &&
    regras.sinal !== null &&
    regras.cancelamento !== null,
)

const CAMPOS_DE_HORA = [
  { campo: 'entrada', rotulo: 'casaDoHotel.politica.entrada' },
  { campo: 'saida', rotulo: 'casaDoHotel.politica.saida' },
  { campo: 'limite', rotulo: 'casaDoHotel.politica.limite' },
] as const

function salvarRegras() {
  tentou.value = true
  if (!regrasValidas.value) return
  void gravar(
    () =>
      salvarPolitica(
        {
          horarioDeEntrada: regras.entrada,
          horarioDeSaida: regras.saida,
          limiteMeiaDiaria: regras.limite,
          meiaDiariaPercentual: regras.meia!,
          sinalPercentual: regras.sinal!,
          cancelamentoSemCustoDias: regras.cancelamento!,
        },
        parceiroQuery(),
      ),
    'preco',
  )
}

/* ---------------------------------------------------------------------------- 2. a diária */

const preco = reactive({
  nome: '',
  diarias: { MINI: null, PEQUENO: null, MEDIO: null, GRANDE: null, GIGANTE: null } as Record<
    PorteDaCasa,
    number | null
  >,
  acompanhante: 50 as number | null,
})
const chaveadorDoPreco = criarChaveadorDeIdempotencia()

function prepararPreco() {
  preco.nome = t('casaDoHotel.configurar.preco.nomePadrao')
  for (const porte of PORTES) preco.diarias[porte] = null
  preco.acompanhante = 50
  chaveadorDoPreco.concluir()
}

const nomeValido = (nome: string, maximo: number) => {
  const limpo = nomeLimpo(nome)
  return limpo.length > 0 && limpo.length <= maximo && NOME_VALIDO.test(limpo)
}

const precoValido = computed(
  () =>
    nomeValido(preco.nome, NOME_MAX) &&
    PORTES.every((porte) => typeof preco.diarias[porte] === 'number') &&
    typeof preco.acompanhante === 'number',
)

const tabelas = computed(() => casa.value?.tarifas ?? [])

function salvarPreco() {
  tentou.value = true
  if (!precoValido.value) return
  const corpo = {
    nome: nomeLimpo(preco.nome),
    diariaPorPorte: Object.fromEntries(
      PORTES.map((porte) => [porte, Math.round(preco.diarias[porte]! * 100)]),
    ) as Record<PorteDaCasa, number>,
    acompanhantePercentual: preco.acompanhante!,
  }
  void gravar(async () => {
    const tabela = await criarTarifa(corpo, chaveadorDoPreco.para(corpo), parceiroQuery())
    chaveadorDoPreco.concluir()
    grupo.tarifaId = tabela.id
  }, 'acomodacoes')
}

/* ---------------------------------------------------------------------- 3. as acomodações */

const grupo = reactive({
  tipo: '',
  quantidade: 3 as number | null,
  corredor: '',
  especies: ['CACHORRO'] as EspecieDaCasa[],
  porte: 'MEDIO' as PorteDaCasa,
  capacidade: 1 as number | null,
  limpeza: 60 as number | null,
  tarifaId: null as string | null,
})
/** O formulário de um grupo novo, quando a casa já tem acomodações. */
const novoGrupo = ref(false)
/** O último grupo criado aqui, para dizer o que nasceu. */
const criados = ref<{ nomes: string[]; corredor: string } | null>(null)
const progresso = ref<{ feitas: number; total: number } | null>(null)
const progressoEl = ref<HTMLElement | null>(null)

/**
 * A ação de criar um grupo: os nomes e as chaves de idempotência guardados entre as tentativas.
 * Se a rede cair na terceira de cinco, "Tentar de novo" cria as duas que faltam, com a mesma chave
 * para a que pode ter nascido sem resposta; mudar o formulário começa outra ação.
 */
let lote: { assinatura: string; nomes: string[]; chaves: Map<string, string> } | null = null

function prepararGrupo() {
  grupo.tipo = ''
  grupo.quantidade = 3
  grupo.corredor = ''
  grupo.especies = ['CACHORRO']
  grupo.porte = 'MEDIO'
  grupo.capacidade = 1
  grupo.limpeza = 60
  grupo.tarifaId = tabelas.value[0]?.id ?? null
  novoGrupo.value = false
  criados.value = null
  lote = null
}

const temAcomodacao = computed(() => Boolean(guia.feitos.value?.acomodacoes))
const mostrarFormularioDoGrupo = computed(() => !temAcomodacao.value || novoGrupo.value)

const vagasNoLimite = computed(() =>
  casa.value ? casa.value.limites.acomodacoes - casa.value.acomodacoes.length : 0,
)
const quantidadeMax = computed(() => Math.max(1, Math.min(QUANTIDADE_MAX, vagasNoLimite.value)))

const nomesPrevistos = computed(() =>
  casa.value && nomeValido(grupo.tipo, NOME_BASE_MAX) && grupo.quantidade
    ? nomesDasAcomodacoes(
        grupo.tipo,
        Math.min(grupo.quantidade, quantidadeMax.value),
        casa.value.acomodacoes.map((acomodacao) => acomodacao.nome),
      )
    : [],
)

const grupoValido = computed(
  () =>
    vagasNoLimite.value > 0 &&
    nomeValido(grupo.tipo, NOME_BASE_MAX) &&
    nomeValido(grupo.corredor, NOME_MAX) &&
    typeof grupo.quantidade === 'number' &&
    grupo.quantidade >= 1 &&
    grupo.quantidade <= quantidadeMax.value &&
    grupo.especies.length > 0 &&
    typeof grupo.capacidade === 'number' &&
    typeof grupo.limpeza === 'number' &&
    Boolean(grupo.tarifaId),
)

/*
 * `Intl.ListFormat` é ES2021: o tsconfig dos testes fica no `lib` padrão, e esta gaveta entra lá
 * pelo `UiPagina`. O tipo vem daqui; o navegador tem a classe (como no ConviteParaOApp).
 */
type ListaDoIntl = new (
  idioma: string,
  opcoes: { style: 'long'; type: 'conjunction' },
) => { format(itens: string[]): string }

const lista = (itens: string[]) => {
  const { ListFormat } = Intl as unknown as { ListFormat: ListaDoIntl }
  return new ListFormat(rotulos.intl(), { style: 'long', type: 'conjunction' }).format(itens)
}

/** Até cinco nomes por extenso; mais que isso, os três primeiros e "mais 27". */
const nomesCurtos = (nomes: string[]) =>
  nomes.length <= 5
    ? lista(nomes)
    : lista([
        ...nomes.slice(0, 3),
        t('casaDoHotel.configurar.acomodacoes.maisN', { n: nomes.length - 3 }),
      ])

const previa = computed(() =>
  nomesPrevistos.value.length && nomeValido(grupo.corredor, NOME_MAX)
    ? t('casaDoHotel.configurar.acomodacoes.previa', {
        nomes: nomesCurtos(nomesPrevistos.value),
        corredor: nomeLimpo(grupo.corredor),
      })
    : '',
)

/** Os corredores e tipos que a casa já tem: tocar num deles preenche o campo. */
const corredoresDaCasa = computed(() => casa.value?.blocos.map((bloco) => bloco.nome) ?? [])
const tiposDaCasa = computed(() => casa.value?.tipos.map((tipo) => tipo.nome) ?? [])

/** O que a casa já tem, por corredor: "Canil: Suíte 1, Suíte 2 e Suíte 3". */
const acomodacoesPorCorredor = computed(() => {
  const atual = casa.value
  if (!atual) return []
  return atual.blocos
    .map((bloco) => ({
      id: bloco.id,
      nome: bloco.nome,
      icone: ICONE_DA_CASA[bloco.icone],
      nomes: atual.acomodacoes
        .filter((acomodacao) => acomodacao.blocoId === bloco.id && acomodacao.ativa)
        .map((acomodacao) => acomodacao.nome)
        .sort((um, outro) => um.localeCompare(outro, undefined, { numeric: true })),
    }))
    .filter((corredor) => corredor.nomes.length > 0)
})

const opcoesDeEspecie = computed(() =>
  ESPECIES.map((valor) => ({ valor, rotulo: rotulos.especie(valor) })),
)
const opcoesDePorte = computed(() =>
  PORTES.map((valor) => ({ valor, rotulo: rotulos.porte(valor) })),
)
const opcoesDeTabela = computed(() =>
  tabelas.value.map((tabela) => ({ valor: tabela.id, rotulo: tabela.nome })),
)

function abrirNovoGrupo() {
  const tarifaId = grupo.tarifaId
  prepararGrupo()
  grupo.tarifaId = tarifaId ?? tabelas.value[0]?.id ?? null
  novoGrupo.value = true
}

async function criarGrupo() {
  tentou.value = true
  const atual = casa.value
  if (!grupoValido.value || !atual) return

  salvando.value = true
  erro.value = ''
  const assinatura = JSON.stringify(grupo)
  if (!lote || lote.assinatura !== assinatura) {
    lote = {
      assinatura,
      nomes: nomesDasAcomodacoes(
        grupo.tipo,
        grupo.quantidade!,
        atual.acomodacoes.map((acomodacao) => acomodacao.nome),
      ),
      chaves: new Map(),
    }
  }
  const existentes = new Set(atual.acomodacoes.map((acomodacao) => nomeComparavel(acomodacao.nome)))
  const faltam = lote.nomes.filter((nome) => !existentes.has(nomeComparavel(nome)))
  const desenho = desenhoPelasEspecies(grupo.especies)

  try {
    /* O corredor e o tipo com o mesmo nome de um que já existe são reaproveitados, não repetidos. */
    const bloco =
      comOMesmoNome(atual.blocos, grupo.corredor) ??
      (await criarAgrupamento(
        'blocos',
        { nome: nomeLimpo(grupo.corredor), icone: desenho },
        parceiroQuery(),
      ))
    const tipo =
      comOMesmoNome(atual.tipos, grupo.tipo) ??
      (await criarAgrupamento(
        'tipos',
        { nome: nomeLimpo(grupo.tipo), icone: desenho },
        parceiroQuery(),
      ))

    const total = lote.nomes.length
    let feitas = total - faltam.length
    progresso.value = { feitas, total }
    /* Numa tela baixa, a barra fica abaixo da dobra: ela sobe para perto do botão. */
    void nextTick(() => progressoEl.value?.scrollIntoView({ block: 'nearest' }))
    for (const nome of faltam) {
      const corpo = {
        nome,
        blocoId: bloco.id,
        tipoId: tipo.id,
        tarifaId: grupo.tarifaId!,
        capacidade: grupo.capacidade!,
        porteMaximo: grupo.porte,
        especiesAceitas: [...grupo.especies],
        recursos: [],
        higienizacaoMinutos: grupo.limpeza!,
      }
      const chave = lote.chaves.get(nome) ?? novaChaveDeIdempotencia()
      lote.chaves.set(nome, chave)
      await criarAcomodacao(corpo, chave, parceiroQuery())
      feitas += 1
      progresso.value = { feitas, total }
    }

    criados.value = { nomes: lote.nomes, corredor: bloco.nome }
    lote = null
    novoGrupo.value = false
    tentou.value = false
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem
  } finally {
    /* O que nasceu fica: a casa relida diz o que existe, e a próxima tentativa segue dali. */
    await guia.mudou()
    salvando.value = false
    progresso.value = null
  }
}

/* -------------------------------------------------------------------------- 4. as vacinas */

const exigencias = reactive({
  marcadas: [] as KindDeExigencia[],
  bloqueia: true,
})

const exigidas = computed(() => new Set(casa.value?.exigencias.map((item) => item.kind) ?? []))
const exigenciasVisiveis = computed(() => (casa.value ? exigenciasParaACasa(casa.value) : []))
const novasExigencias = computed(() =>
  exigencias.marcadas.filter((kind) => !exigidas.value.has(kind)),
)

function prepararExigencias() {
  const jaTem = [...exigidas.value]
  exigencias.marcadas = jaTem.length
    ? jaTem
    : EXIGENCIAS_SUGERIDAS.filter((kind) => exigenciasVisiveis.value.includes(kind))
  exigencias.bloqueia = true
}

const opcoesDeBloqueio = computed(() => [
  { valor: true, rotulo: t('casaDoHotel.exigencia.naoEntra') },
  { valor: false, rotulo: t('casaDoHotel.exigencia.entraComAviso') },
])

function salvarExigencias() {
  if (!novasExigencias.value.length) {
    if (!exigidas.value.size) guia.escolherNaoExigir()
    void irPara('pronto')
    return
  }
  void gravar(async () => {
    for (const kind of novasExigencias.value) {
      await criarExigencia(exigenciaDoGuia(kind, exigencias.bloqueia), parceiroQuery())
    }
  }, 'pronto')
}

function naoExigirAgora() {
  guia.escolherNaoExigir()
  void irPara('pronto')
}

/* ------------------------------------------------------------------------------ o fecho */

const resumo = computed(() => {
  const atual = casa.value
  if (!atual) return []
  const politica = atual.politica
  const kinds = atual.exigencias.map((item) => rotulos.exigencia(item.kind))
  return [
    {
      id: 'regras',
      icone: ICONE_DO_PASSO.regras,
      texto: t('casaDoHotel.configurar.pronto.regras', {
        entrada: politica.horarioDeEntrada,
        saida: politica.horarioDeSaida,
        sinal: politica.sinalPercentual ?? 0,
      }),
    },
    {
      id: 'preco',
      icone: ICONE_DO_PASSO.preco,
      texto: t('casaDoHotel.configurar.pronto.preco', {
        nomes: lista(tabelas.value.map((tabela) => tabela.nome)),
      }),
    },
    {
      id: 'acomodacoes',
      icone: ICONE_DO_PASSO.acomodacoes,
      texto: t('casaDoHotel.configurar.pronto.acomodacoes', {
        total: atual.acomodacoes.filter((acomodacao) => acomodacao.ativa).length,
      }),
    },
    {
      id: 'exigencias',
      icone: ICONE_DO_PASSO.exigencias,
      texto: kinds.length
        ? t('casaDoHotel.configurar.pronto.exigencias', { lista: lista(kinds) })
        : t('casaDoHotel.configurar.pronto.semExigencias'),
    },
  ]
})

type Proximo = { id: string; icone: string; to: RouteLocationRaw }

const proximos = computed<Proximo[]>(() =>
  [
    {
      id: 'reserva',
      icone: 'ph ph-calendar-plus',
      to: { path: '/hotel/reservas', query: { novo: '1' } },
      mostrar: store.temPermissao('hotel.reserva'),
    },
    {
      id: 'online',
      icone: 'ph ph-globe-simple',
      to: { path: '/hotel/pedidos', query: { configurar: '1' } },
      mostrar: store.temPermissao('hotel.reserva'),
    },
    {
      id: 'servicos',
      icone: 'ph ph-bathtub',
      to: { path: '/hotel/acomodacoes', query: { vista: 'servicos' } },
      mostrar: true,
    },
    {
      id: 'equipe',
      icone: 'ph ph-users-three',
      to: '/parceiro/equipe',
      mostrar: store.temPermissao('equipe.gerir'),
    },
  ]
    .filter((item) => item.mostrar)
    .map(({ id, icone, to }) => ({ id, icone, to })),
)

/* --------------------------------------------------------------------------- o envio */

function prepararTudo() {
  prepararRegras()
  prepararPreco()
  prepararGrupo()
  prepararExigencias()
}

function enviar() {
  erro.value = ''
  const atual = etapa.value
  if (atual === 'boasVindas') {
    const feitos = guia.feitos.value
    void irPara((feitos && primeiroPorFazer(feitos)) ?? 'regras')
  } else if (atual === 'regras') {
    salvarRegras()
  } else if (atual === 'preco') {
    if (guia.feitos.value?.preco) void irPara('acomodacoes')
    else salvarPreco()
  } else if (atual === 'acomodacoes') {
    if (mostrarFormularioDoGrupo.value) void criarGrupo()
    else void irPara(seguinte('acomodacoes'))
  } else if (atual === 'exigencias') {
    salvarExigencias()
  } else {
    aberta.value = false
  }
}

function voltar() {
  if (etapa.value === 'acomodacoes' && novoGrupo.value && temAcomodacao.value) {
    novoGrupo.value = false
    tentou.value = false
    return
  }
  const indice = indiceDaEtapa.value
  void irPara(indice > 0 ? PASSOS_DO_GUIA[indice - 1]! : 'boasVindas')
}

/** O rótulo do botão principal de cada etapa. */
const acaoPrincipal = computed(() => {
  const atual = etapa.value
  if (atual === 'boasVindas')
    return { rotulo: t('casaDoHotel.configurar.comecar'), icone: 'ph ph-arrow-right' }
  if (atual === 'pronto') return { rotulo: t('cadastro.fechar'), icone: 'ph ph-check' }
  if (atual === 'acomodacoes' && mostrarFormularioDoGrupo.value)
    return { rotulo: t('casaDoHotel.configurar.acomodacoes.criar'), icone: 'ph ph-plus' }
  if (atual === 'exigencias')
    return novasExigencias.value.length
      ? { rotulo: t('casaDoHotel.configurar.exigencias.salvar'), icone: 'ph ph-check' }
      : { rotulo: t('cadastro.novo.continuar'), icone: 'ph ph-arrow-right' }
  const jaFeito =
    (atual === 'preco' && guia.feitos.value?.preco) ||
    (atual === 'acomodacoes' && !mostrarFormularioDoGrupo.value)
  return jaFeito
    ? { rotulo: t('cadastro.novo.continuar'), icone: 'ph ph-arrow-right' }
    : { rotulo: t('casaDoHotel.configurar.salvarEContinuar'), icone: 'ph ph-arrow-right' }
})

const iconeADireita = computed(() => acaoPrincipal.value.icone === 'ph ph-arrow-right')
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('casaDoHotel.configurar.titulo')"
    icone="ph ph-list-checks"
    largura="36rem"
  >
    <div v-if="!casa" class="gh__esqueleto" aria-busy="true">
      <Skeleton v-for="n in 4" :key="n" height="3.5rem" />
    </div>

    <!-- ===================================================== a apresentação -->
    <section v-else-if="etapa === 'boasVindas'" class="gh__abertura" aria-labelledby="gh-titulo">
      <h3 id="gh-titulo" ref="titulo" class="gh__titulo" tabindex="-1">
        {{ t('casaDoHotel.configurar.boasVindas.titulo') }}
      </h3>
      <p class="gh__texto">
        {{ t('casaDoHotel.configurar.boasVindas.texto', { total: PASSOS_DO_GUIA.length }) }}
      </p>

      <ol class="gh__roteiro">
        <li v-for="(passo, indice) in passos" :key="passo.id" class="gh__roteiro-item">
          <span class="ui-ladrilho gh__roteiro-ladrilho" aria-hidden="true">
            <i :class="passo.feito ? 'ph ph-check' : passo.icone" />
          </span>
          <span class="gh__roteiro-texto">
            <strong>
              <span class="gh__roteiro-n ui-num">{{ indice + 1 }}.</span>
              {{ passo.rotulo }}
            </strong>
            <span>{{ t(`casaDoHotel.configurar.boasVindas.${passo.id}`) }}</span>
          </span>
          <span v-if="passo.feito" class="ui-selo ui-selo--ok">
            <i class="ph ph-check" aria-hidden="true" />
            {{ t('common.feito') }}
          </span>
        </li>
      </ol>
    </section>

    <!-- ============================================================ o fecho -->
    <section v-else-if="etapa === 'pronto'" class="gh__fecho" aria-labelledby="gh-titulo">
      <div class="gh__fecho-cabeca">
        <span class="ui-ladrilho ui-ladrilho--ok" aria-hidden="true">
          <i class="ph ph-check" />
        </span>
        <h3 id="gh-titulo" ref="titulo" class="gh__titulo" tabindex="-1">
          {{ t('casaDoHotel.configurar.pronto.titulo') }}
        </h3>
      </div>
      <p class="gh__texto">{{ t('casaDoHotel.configurar.pronto.texto') }}</p>

      <ul class="gh__resumo">
        <li v-for="item in resumo" :key="item.id">
          <i :class="item.icone" aria-hidden="true" />
          <span>{{ item.texto }}</span>
        </li>
      </ul>

      <section class="gh__secao" aria-labelledby="gh-proximos">
        <h4 id="gh-proximos" class="gh__secao-titulo">
          {{ t('casaDoHotel.configurar.pronto.proximos') }}
        </h4>
        <ul class="gh__proximos">
          <li v-for="item in proximos" :key="item.id">
            <RouterLink :to="item.to" class="gh__proximo" @click="aberta = false">
              <span class="ui-ladrilho" aria-hidden="true"><i :class="item.icone" /></span>
              <span class="gh__proximo-texto">
                <strong>{{ t(`casaDoHotel.configurar.pronto.${item.id}.titulo`) }}</strong>
                <span>{{ t(`casaDoHotel.configurar.pronto.${item.id}.texto`) }}</span>
              </span>
              <i class="ph ph-caret-right gh__proximo-seta" aria-hidden="true" />
            </RouterLink>
          </li>
        </ul>
      </section>
    </section>

    <!-- ========================================================== os passos -->
    <template v-else>
      <ol class="gh__passos" :aria-label="t('casaDoHotel.configurar.passos.rotulo')">
        <li
          v-for="(passo, indice) in passos"
          :key="passo.id"
          class="gh__passo"
          :class="{
            'gh__passo--feito': passo.feito && passo.id !== etapa,
            'gh__passo--agora': passo.id === etapa,
          }"
        >
          <button
            type="button"
            class="gh__ir"
            :disabled="passo.id === etapa || !podeIr(passo.id)"
            :aria-current="passo.id === etapa ? 'step' : undefined"
            @click="irPara(passo.id)"
          >
            <span class="gh__bolinha" aria-hidden="true">
              <i v-if="passo.feito && passo.id !== etapa" class="ph ph-check" />
              <template v-else>{{ indice + 1 }}</template>
            </span>
            <span class="gh__nome">{{ passo.rotulo }}</span>
          </button>
        </li>
      </ol>

      <form :id="FORMULARIO" class="gh__form" novalidate @submit.prevent="enviar">
        <header class="gh__cabeca">
          <h3 id="gh-titulo" ref="titulo" class="gh__titulo" tabindex="-1">
            {{ t(`casaDoHotel.configurar.${etapa}.titulo`) }}
          </h3>
          <p class="gh__texto">{{ t(`casaDoHotel.configurar.${etapa}.texto`) }}</p>
        </header>

        <!-- 1. As regras: os horários e o dinheiro, já com o padrão do sistema. -->
        <template v-if="etapa === 'regras'">
          <section class="gh__secao" aria-labelledby="gh-horarios">
            <h4 id="gh-horarios" class="gh__secao-titulo">
              <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
                <i class="ph ph-clock" />
              </span>
              {{ t('casaDoHotel.politica.horarios.titulo') }}
            </h4>
            <p class="gh__ajuda">{{ t('casaDoHotel.politica.horarios.descricao') }}</p>
            <div class="gh__horarios">
              <div v-for="item in CAMPOS_DE_HORA" :key="item.campo" class="eg__secao">
                <label class="eg__rotulo" :for="`gh-${item.campo}`">{{ t(item.rotulo) }}</label>
                <InputMask
                  :id="`gh-${item.campo}`"
                  v-model="regras[item.campo]"
                  mask="99:99"
                  placeholder="08:00"
                  :invalid="
                    (tentou && !horaValida(regras[item.campo])) ||
                    (item.campo !== 'entrada' && saidaDepois)
                  "
                  :disabled="salvando"
                />
              </div>
            </div>
            <small v-if="saidaDepois" class="eg__invalido">
              {{ t('casaDoHotel.politica.saidaDepois') }}
            </small>
            <small v-else-if="tentou && !regrasValidas" class="eg__invalido">
              {{ t('casaDoHotel.politica.horaInvalida') }}
            </small>
          </section>

          <section class="gh__secao" aria-labelledby="gh-dinheiro">
            <h4 id="gh-dinheiro" class="gh__secao-titulo">
              <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
                <i class="ph ph-coins" />
              </span>
              {{ t('casaDoHotel.configurar.regras.dinheiro') }}
            </h4>
            <div class="gh__numeros">
              <label class="gh__numero" for="gh-sinal">
                <span class="gh__rotulo">
                  <strong>{{ t('casaDoHotel.politica.sinal.titulo') }}</strong>
                  <span>{{ t('casaDoHotel.politica.sinal.descricao') }}</span>
                </span>
                <InputNumber
                  v-model="regras.sinal"
                  input-id="gh-sinal"
                  class="gh__passo-numero"
                  :min="0"
                  :max="100"
                  suffix=" %"
                  show-buttons
                  button-layout="horizontal"
                  increment-button-icon="ph ph-plus"
                  decrement-button-icon="ph ph-minus"
                  :invalid="tentou && regras.sinal === null"
                  :disabled="salvando"
                />
              </label>
              <label class="gh__numero" for="gh-cancelamento">
                <span class="gh__rotulo">
                  <strong>{{ t('casaDoHotel.politica.cancelamento.titulo') }}</strong>
                  <span>{{ t('casaDoHotel.politica.cancelamento.descricao') }}</span>
                </span>
                <InputNumber
                  v-model="regras.cancelamento"
                  input-id="gh-cancelamento"
                  class="gh__passo-numero"
                  :min="0"
                  :max="CANCELAMENTO_MAX_DIAS"
                  show-buttons
                  button-layout="horizontal"
                  increment-button-icon="ph ph-plus"
                  decrement-button-icon="ph ph-minus"
                  :invalid="tentou && regras.cancelamento === null"
                  :disabled="salvando"
                />
              </label>
              <label class="gh__numero" for="gh-meia">
                <span class="gh__rotulo">
                  <strong>{{ t('casaDoHotel.politica.meia.titulo') }}</strong>
                  <span>{{ t('casaDoHotel.politica.meia.descricao') }}</span>
                </span>
                <InputNumber
                  v-model="regras.meia"
                  input-id="gh-meia"
                  class="gh__passo-numero"
                  :min="0"
                  :max="100"
                  suffix=" %"
                  show-buttons
                  button-layout="horizontal"
                  increment-button-icon="ph ph-plus"
                  decrement-button-icon="ph ph-minus"
                  :invalid="tentou && regras.meia === null"
                  :disabled="salvando"
                />
              </label>
            </div>
          </section>
        </template>

        <!-- 2. A diária: a primeira tabela de preço, ou as que a casa já tem. -->
        <template v-else-if="etapa === 'preco'">
          <ul v-if="tabelas.length" class="gh__feitos">
            <li v-for="tabela in tabelas" :key="tabela.id">
              <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
                <i class="ph ph-currency-circle-dollar" />
              </span>
              <span class="gh__feito-texto">
                <strong>{{ tabela.nome }}</strong>
                <span class="ui-num">
                  {{
                    PORTES.map(
                      (porte) =>
                        `${rotulos.porte(porte)} ${rotulos.dinheiro(tabela.diariaPorPorte[porte])}`,
                    ).join(' · ')
                  }}
                </span>
              </span>
            </li>
          </ul>

          <template v-else>
            <section class="eg__secao">
              <label class="eg__rotulo" for="gh-tabela">{{ t('casaDoHotel.tarifa.nome') }}</label>
              <InputText
                id="gh-tabela"
                v-model="preco.nome"
                :maxlength="NOME_MAX"
                :placeholder="t('casaDoHotel.tarifa.nomeDica')"
                :invalid="tentou && !nomeValido(preco.nome, NOME_MAX)"
                :disabled="salvando"
              />
            </section>

            <section class="gh__secao" aria-labelledby="gh-diarias">
              <h4 id="gh-diarias" class="gh__secao-titulo">
                <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
                  <i class="ph ph-moon-stars" />
                </span>
                {{ t('casaDoHotel.tarifa.diarias') }}
              </h4>
              <div class="gh__diarias">
                <div v-for="porte in PORTES" :key="porte" class="eg__secao">
                  <label class="eg__rotulo" :for="`gh-${porte}`">{{ rotulos.porte(porte) }}</label>
                  <InputNumber
                    v-model="preco.diarias[porte]"
                    :input-id="`gh-${porte}`"
                    mode="currency"
                    currency="BRL"
                    :locale="rotulos.intl()"
                    :min="0"
                    :max="DIARIA_MAX_CENTAVOS / 100"
                    :invalid="tentou && preco.diarias[porte] === null"
                    :disabled="salvando"
                  />
                </div>
              </div>
              <small v-if="tentou && !precoValido" class="eg__invalido">
                {{ t('casaDoHotel.configurar.preco.falta') }}
              </small>
            </section>

            <label class="gh__numero" for="gh-acompanhante">
              <span class="gh__rotulo">
                <strong>{{ t('casaDoHotel.tarifa.acompanhante') }}</strong>
                <span>{{ t('casaDoHotel.configurar.preco.acompanhante') }}</span>
              </span>
              <InputNumber
                v-model="preco.acompanhante"
                input-id="gh-acompanhante"
                class="gh__passo-numero"
                :min="0"
                :max="100"
                suffix=" %"
                show-buttons
                button-layout="horizontal"
                increment-button-icon="ph ph-plus"
                decrement-button-icon="ph ph-minus"
                :invalid="tentou && preco.acompanhante === null"
                :disabled="salvando"
              />
            </label>
          </template>
        </template>

        <!-- 3. As acomodações: um grupo de uma vez, ou o que a casa já tem. -->
        <template v-else-if="etapa === 'acomodacoes'">
          <template v-if="!mostrarFormularioDoGrupo">
            <p v-if="criados" class="gh__criados" role="status">
              <i class="ph ph-check-circle" aria-hidden="true" />
              <span>
                {{
                  t('casaDoHotel.configurar.acomodacoes.criadas', {
                    nomes: nomesCurtos(criados.nomes),
                    corredor: criados.corredor,
                  })
                }}
              </span>
            </p>

            <ul class="gh__feitos">
              <li v-for="corredor in acomodacoesPorCorredor" :key="corredor.id">
                <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
                  <i :class="corredor.icone" />
                </span>
                <span class="gh__feito-texto">
                  <strong>{{ corredor.nome }}</strong>
                  <span>{{ nomesCurtos(corredor.nomes) }}</span>
                </span>
              </li>
            </ul>

            <div class="gh__outro">
              <Button
                type="button"
                severity="secondary"
                outlined
                icon="ph ph-plus"
                :label="t('casaDoHotel.configurar.acomodacoes.outroGrupo')"
                :disabled="vagasNoLimite <= 0"
                @click="abrirNovoGrupo"
              />
              <small class="eg__dica">{{
                t('casaDoHotel.configurar.acomodacoes.outroGrupoDica')
              }}</small>
            </div>
          </template>

          <template v-else>
            <div class="gh__dupla">
              <section class="eg__secao">
                <label class="eg__rotulo" for="gh-tipo">
                  {{ t('casaDoHotel.configurar.acomodacoes.tipo') }}
                </label>
                <InputText
                  id="gh-tipo"
                  v-model="grupo.tipo"
                  :maxlength="NOME_BASE_MAX"
                  :placeholder="t('casaDoHotel.configurar.acomodacoes.tipoDica')"
                  :invalid="tentou && !nomeValido(grupo.tipo, NOME_BASE_MAX)"
                  :disabled="salvando"
                />
              </section>
              <section class="eg__secao">
                <label class="eg__rotulo" for="gh-quantidade">
                  {{ t('casaDoHotel.configurar.acomodacoes.quantidade') }}
                </label>
                <InputNumber
                  v-model="grupo.quantidade"
                  input-id="gh-quantidade"
                  class="gh__passo-numero"
                  :min="1"
                  :max="quantidadeMax"
                  show-buttons
                  button-layout="horizontal"
                  increment-button-icon="ph ph-plus"
                  decrement-button-icon="ph ph-minus"
                  :invalid="tentou && !grupo.quantidade"
                  :disabled="salvando"
                />
              </section>
            </div>
            <div v-if="tiposDaCasa.length" class="gh__atalhos">
              <span class="eg__dica">{{
                t('casaDoHotel.configurar.acomodacoes.tiposDaCasa')
              }}</span>
              <Button
                v-for="nome in tiposDaCasa"
                :key="nome"
                type="button"
                size="small"
                severity="secondary"
                outlined
                :label="nome"
                :disabled="salvando"
                @click="grupo.tipo = nome"
              />
            </div>

            <section class="eg__secao">
              <label class="eg__rotulo" for="gh-corredor">
                {{ t('casaDoHotel.configurar.acomodacoes.corredor') }}
              </label>
              <InputText
                id="gh-corredor"
                v-model="grupo.corredor"
                :maxlength="NOME_MAX"
                :placeholder="t('casaDoHotel.configurar.acomodacoes.corredorDica')"
                :invalid="tentou && !nomeValido(grupo.corredor, NOME_MAX)"
                :disabled="salvando"
              />
              <small class="eg__dica">{{
                t('casaDoHotel.configurar.acomodacoes.corredorAjuda')
              }}</small>
              <div v-if="corredoresDaCasa.length" class="gh__atalhos">
                <Button
                  v-for="nome in corredoresDaCasa"
                  :key="nome"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  :label="nome"
                  :disabled="salvando"
                  @click="grupo.corredor = nome"
                />
              </div>
            </section>

            <section class="eg__secao">
              <span id="gh-especies" class="eg__rotulo">
                {{ t('casaDoHotel.configurar.acomodacoes.especies') }}
              </span>
              <SelectButton
                v-model="grupo.especies"
                :options="opcoesDeEspecie"
                option-label="rotulo"
                option-value="valor"
                multiple
                aria-labelledby="gh-especies"
                class="gh__opcoes"
                :invalid="tentou && !grupo.especies.length"
                :disabled="salvando"
              />
            </section>

            <section class="eg__secao">
              <span id="gh-porte" class="eg__rotulo">
                {{ t('casaDoHotel.configurar.acomodacoes.porte') }}
              </span>
              <SelectButton
                v-model="grupo.porte"
                :options="opcoesDePorte"
                option-label="rotulo"
                option-value="valor"
                :allow-empty="false"
                aria-labelledby="gh-porte"
                class="gh__opcoes"
                :disabled="salvando"
              />
            </section>

            <div class="gh__numeros">
              <label class="gh__numero" for="gh-capacidade">
                <span class="gh__rotulo">
                  <strong>{{ t('casaDoHotel.configurar.acomodacoes.capacidade') }}</strong>
                  <span>{{ t('casaDoHotel.acomodacao.capacidadeDica') }}</span>
                </span>
                <InputNumber
                  v-model="grupo.capacidade"
                  input-id="gh-capacidade"
                  class="gh__passo-numero"
                  :min="1"
                  :max="CAPACIDADE_MAX"
                  show-buttons
                  button-layout="horizontal"
                  increment-button-icon="ph ph-plus"
                  decrement-button-icon="ph ph-minus"
                  :invalid="tentou && !grupo.capacidade"
                  :disabled="salvando"
                />
              </label>
              <label class="gh__numero" for="gh-limpeza">
                <span class="gh__rotulo">
                  <strong>{{ t('casaDoHotel.acomodacao.higienizacao') }}</strong>
                  <span>{{ t('casaDoHotel.acomodacao.higienizacaoDica') }}</span>
                </span>
                <InputNumber
                  v-model="grupo.limpeza"
                  input-id="gh-limpeza"
                  class="gh__passo-numero"
                  :min="0"
                  :max="HIGIENIZACAO_MAX_MINUTOS"
                  :step="15"
                  :suffix="` ${t('casaDoHotel.acomodacao.minutos')}`"
                  show-buttons
                  button-layout="horizontal"
                  increment-button-icon="ph ph-plus"
                  decrement-button-icon="ph ph-minus"
                  :invalid="tentou && grupo.limpeza === null"
                  :disabled="salvando"
                />
              </label>
            </div>

            <section v-if="opcoesDeTabela.length > 1" class="eg__secao">
              <label class="eg__rotulo" for="gh-tarifa">{{
                t('casaDoHotel.acomodacao.tarifa')
              }}</label>
              <Select
                v-model="grupo.tarifaId"
                input-id="gh-tarifa"
                :options="opcoesDeTabela"
                option-label="rotulo"
                option-value="valor"
                :disabled="salvando"
              />
            </section>

            <p v-if="vagasNoLimite <= 0" class="eg__aviso">
              <i class="ph ph-warning" aria-hidden="true" />
              <span>
                {{ t('casaDoHotel.planta.noLimite', { limite: casa.limites.acomodacoes }) }}
              </span>
            </p>
            <div v-else-if="progresso" ref="progressoEl" class="gh__progresso" role="status">
              <span>
                {{
                  t('casaDoHotel.configurar.acomodacoes.criando', {
                    feitas: progresso.feitas,
                    total: progresso.total,
                  })
                }}
              </span>
              <ProgressBar
                :value="Math.round((progresso.feitas / Math.max(1, progresso.total)) * 100)"
                :show-value="false"
              />
            </div>
            <p v-else-if="previa" class="gh__previa">
              <i class="ph ph-eye" aria-hidden="true" />
              <span>{{ previa }}</span>
            </p>
            <small v-if="tentou && !grupoValido" class="eg__invalido">
              {{ t('casaDoHotel.configurar.acomodacoes.falta') }}
            </small>
          </template>
        </template>

        <!-- 4. As vacinas e os documentos da entrada. -->
        <template v-else-if="etapa === 'exigencias'">
          <ul class="gh__exigencias">
            <li v-for="kind in exigenciasVisiveis" :key="kind">
              <label
                class="gh__exigencia"
                :class="{ 'gh__exigencia--marcada': exigencias.marcadas.includes(kind) }"
              >
                <Checkbox
                  v-model="exigencias.marcadas"
                  :value="kind"
                  :disabled="salvando || exigidas.has(kind)"
                />
                <span>{{ rotulos.exigencia(kind) }}</span>
                <span v-if="exigidas.has(kind)" class="ui-selo ui-selo--ok gh__ja">
                  {{ t('casaDoHotel.configurar.exigencias.jaExigida') }}
                </span>
              </label>
            </li>
          </ul>

          <section v-if="novasExigencias.length" class="eg__secao">
            <span id="gh-bloqueia" class="eg__rotulo">
              {{ t('casaDoHotel.configurar.exigencias.semComprovante') }}
            </span>
            <SelectButton
              v-model="exigencias.bloqueia"
              :options="opcoesDeBloqueio"
              option-label="rotulo"
              option-value="valor"
              :allow-empty="false"
              aria-labelledby="gh-bloqueia"
              class="gh__opcoes"
              :disabled="salvando"
            />
          </section>

          <p class="gh__nota">
            <i class="ph ph-info" aria-hidden="true" />
            <span>{{ t('casaDoHotel.configurar.exigencias.validade') }}</span>
          </p>
        </template>

        <p v-if="erro" class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
      </form>
    </template>

    <template #pe>
      <template v-if="etapa === 'boasVindas'">
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('casaDoHotel.configurar.depois')"
          @click="aberta = false"
        />
        <Button
          type="button"
          :icon="acaoPrincipal.icone"
          icon-pos="right"
          :label="acaoPrincipal.rotulo"
          :disabled="!casa"
          @click="enviar"
        />
      </template>

      <Button
        v-else-if="etapa === 'pronto'"
        type="button"
        :icon="acaoPrincipal.icone"
        :label="acaoPrincipal.rotulo"
        @click="aberta = false"
      />

      <template v-else>
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-arrow-left"
          :label="t('cadastro.novo.voltar')"
          :disabled="salvando"
          @click="voltar"
        />
        <Button
          v-if="etapa === 'exigencias' && !exigidas.size"
          type="button"
          severity="secondary"
          outlined
          :label="t('casaDoHotel.configurar.exigencias.pular')"
          :disabled="salvando"
          @click="naoExigirAgora"
        />
        <Button
          type="submit"
          :form="FORMULARIO"
          :icon="acaoPrincipal.icone"
          :icon-pos="iconeADireita ? 'right' : 'left'"
          :label="acaoPrincipal.rotulo"
          :loading="salvando"
          :disabled="etapa === 'acomodacoes' && mostrarFormularioDoGrupo && vagasNoLimite <= 0"
        />
      </template>
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.gh__esqueleto {
  display: grid;
  gap: 12px;
}

.gh__titulo {
  margin: 0;
  color: var(--tinta);
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.3;
}

.gh__titulo:focus {
  outline: none;
}

.gh__texto {
  margin: 0;
  color: var(--tinta-2);
  font-size: 14px;
  line-height: 1.5;
}

/* ------------------------------------------------------------------ a apresentação */

.gh__abertura {
  display: grid;
  gap: 12px;
}

.gh__roteiro {
  display: grid;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.gh__roteiro-item {
  display: grid;
  align-items: center;
  gap: 14px;
  grid-template-columns: auto minmax(0, 1fr) auto;
  padding: 14px 0;
}

.gh__roteiro-item + .gh__roteiro-item {
  border-top: 1px solid var(--linha);
}

.gh__roteiro-texto {
  display: grid;
  gap: 2px;
}

.gh__roteiro-texto strong {
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 650;
}

.gh__roteiro-texto > span {
  color: var(--tinta-2);
  font-size: 13.5px;
  line-height: 1.45;
}

.gh__roteiro-n {
  color: var(--tinta-3);
}

/* ------------------------------------------------------------------ os passos
 * No alto da gaveta, como no Novo paciente: número na bolinha e o nome ao lado, ligados por um
 * fio. O passo de agora fica na cor principal; os feitos, com o visto, abrem pelo clique.
 */
.gh__passos {
  display: flex;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gh__passo {
  min-width: 0;
  flex: 1 1 auto;
}

.gh__passo:last-child {
  flex-grow: 0;
}

.gh__passo:not(:last-child) .gh__ir::after {
  flex: 1 0 8px;
  height: 2px;
  border-radius: 2px;
  background: var(--linha);
  content: '';
}

.gh__passo--feito:not(:last-child) .gh__ir::after {
  background: color-mix(in oklab, var(--p-primary-color) 55%, var(--linha));
}

.gh__ir {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 7px;
  padding: 2px 4px 2px 2px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--tinta-3);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  text-align: start;
  cursor: default;
}

.gh__ir:not(:disabled) {
  color: var(--tinta-2);
  cursor: pointer;
}

.gh__ir:not(:disabled):hover {
  background: color-mix(in oklab, var(--linha) 60%, transparent);
}

.gh__ir:focus-visible {
  outline: 2px solid var(--p-primary-color);
  outline-offset: 2px;
}

.gh__passo--agora .gh__ir {
  color: var(--tinta);
  font-weight: 700;
}

.gh__bolinha {
  display: grid;
  flex: none;
  width: 26px;
  height: 26px;
  place-items: center;
  border: 1.5px solid var(--linha);
  border-radius: 50%;
  font-family: var(--font-dados);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
}

.gh__passo--agora .gh__bolinha {
  border-color: var(--p-primary-color);
  background: var(--p-primary-color);
  color: var(--p-primary-contrast-color);
}

.gh__passo--feito .gh__bolinha {
  border-color: color-mix(in oklab, var(--p-primary-color) 55%, var(--linha));
  background: color-mix(in oklab, var(--p-primary-color) 18%, transparent);
  color: var(--tinta);
  font-size: 14px;
}

.gh__nome {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gh__form {
  display: grid;
  gap: 22px;
}

.gh__cabeca {
  display: grid;
  gap: 6px;
}

/* ------------------------------------------------------------------ as seções
 * Um fio entre os assuntos, e não uma caixa para cada (a gaveta do agendamento online).
 */
.gh__secao {
  display: grid;
  gap: 12px;
  padding-top: 20px;
  border-top: 1px solid var(--linha);
}

.gh__secao-titulo {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  color: var(--tinta);
  font-size: 15px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.gh__ajuda {
  margin: -4px 0 0;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.gh__horarios {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.gh__diarias {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr));
}

.gh__diarias :deep(.p-inputnumber),
.gh__diarias :deep(.p-inputnumber-input) {
  width: 100%;
}

/* O que é à esquerda, o número com − e + à direita, todos na mesma coluna. */
.gh__numeros {
  display: grid;
  gap: 14px;
}

.gh__numero {
  display: grid;
  align-items: center;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr) 10rem;
  cursor: pointer;
}

.gh__rotulo {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.gh__rotulo strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
}

.gh__rotulo > span {
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

/* O passo é um controle só: uma caixa arredondada, o − e o + num fundo claro, o número no meio. */
.gh__passo-numero {
  display: flex;
  overflow: hidden;
  border: 1px solid var(--linha);
  border-radius: 0.75rem;
  background: var(--superficie);
  transition:
    border-color 150ms ease-out,
    box-shadow 150ms ease-out;
}

.gh__passo-numero:focus-within {
  border-color: var(--musgo);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--musgo) 20%, transparent);
}

.gh__passo-numero.p-invalid {
  border-color: var(--risco);
}

.gh__passo-numero :deep(.p-inputnumber-input) {
  width: 100%;
  min-width: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  padding-inline: 4px;
  text-align: center;
}

.gh__passo-numero :deep(.p-inputnumber-button) {
  width: 2.4rem;
  flex: 0 0 auto;
  border: 0;
  border-radius: 0;
  background: var(--superficie-2);
  color: var(--tinta);
}

.gh__passo-numero :deep(.p-inputnumber-button:not(:disabled):hover) {
  background: var(--musgo-fundo);
  color: var(--musgo);
}

/* O tipo e quantas, lado a lado: o nome cresce, o número fica do tamanho do passo. */
.gh__dupla {
  display: grid;
  align-items: start;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr) 10rem;
}

.gh__atalhos {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.gh__atalhos .eg__dica {
  margin-inline-end: 2px;
}

.gh__opcoes {
  max-width: 100%;
  flex-wrap: wrap;
  justify-self: start;
}

.gh__previa,
.gh__nota,
.gh__criados {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
  line-height: 1.5;
}

.gh__previa i,
.gh__nota i {
  margin-top: 2px;
  color: var(--tinta-3);
  font-size: 16px;
}

.gh__criados {
  color: var(--tinta);
}

.gh__criados i {
  margin-top: 2px;
  color: var(--ok-tinta);
  font-size: 17px;
}

.gh__progresso {
  display: grid;
  gap: 8px;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.gh__progresso :deep(.p-progressbar) {
  height: 6px;
}

/* A barra anda a cada acomodação criada: 200ms, e não o segundo inteiro do PrimeVue. */
.gh__progresso :deep(.p-progressbar-value) {
  transition: width 200ms ease-out;
}

/* ------------------------------------------------------------------ o que a casa já tem */

.gh__feitos {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gh__feitos li {
  display: grid;
  align-items: center;
  gap: 12px;
  grid-template-columns: auto minmax(0, 1fr);
  padding: 12px 0;
}

.gh__feitos li + li {
  border-top: 1px solid var(--linha);
}

.gh__feito-texto {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.gh__feito-texto strong {
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 650;
}

.gh__feito-texto > span {
  display: -webkit-box;
  overflow: hidden;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.gh__outro {
  display: grid;
  justify-items: start;
  gap: 6px;
}

/* ------------------------------------------------------------------ as vacinas */

.gh__exigencias {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gh__exigencias li + li {
  border-top: 1px solid var(--linha);
}

.gh__exigencia {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 2px;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.gh__exigencia--marcada {
  font-weight: 600;
}

.gh__ja {
  margin-inline-start: auto;
}

/* ------------------------------------------------------------------ o fecho */

.gh__fecho {
  display: grid;
  gap: 12px;
}

.gh__fecho-cabeca {
  display: flex;
  align-items: center;
  gap: 12px;
}

.gh__resumo {
  display: grid;
  gap: 10px;
  margin: 6px 0 4px;
  padding: 0;
  list-style: none;
}

.gh__resumo li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.45;
}

.gh__resumo i {
  margin-top: 2px;
  color: var(--tinta-2);
  font-size: 16px;
}

.gh__proximos {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gh__proximos li + li {
  border-top: 1px solid var(--linha);
}

.gh__proximo {
  display: grid;
  align-items: center;
  gap: 12px;
  grid-template-columns: auto minmax(0, 1fr) auto;
  margin-inline: -8px;
  padding: 12px 8px;
  border-radius: 12px;
  color: var(--tinta);
  text-decoration: none;
  transition: background-color 150ms ease-out;
}

.gh__proximo:hover {
  background: var(--superficie-2);
}

.gh__proximo:focus-visible {
  outline: 2px solid var(--p-primary-color);
  outline-offset: 0;
}

.gh__proximo-texto {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.gh__proximo-texto strong {
  font-size: 14.5px;
  font-weight: 650;
}

.gh__proximo-texto > span {
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.gh__proximo-seta {
  color: var(--tinta-3);
  font-size: 15px;
}

[dir='rtl'] .gh__proximo-seta {
  scale: -1 1;
}

@media (prefers-reduced-motion: reduce) {
  .gh__passo-numero,
  .gh__proximo,
  .gh__progresso :deep(.p-progressbar-value) {
    transition: none;
  }
}
</style>
