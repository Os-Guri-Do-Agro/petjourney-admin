<script setup lang="ts">
/**
 * O resultado de um exame do pedido (PJ-P5V8I0; guia `exames-estruturados.md`): os parâmetros do
 * catálogo com a faixa do paciente (espécie, porte e idade), o valor de cada um e, quando o laudo
 * traz, a faixa do laboratório, que vale no lugar da nossa. Parâmetro fora do catálogo (ou o exame
 * pedido pelo nome) entra como livre, com nome, tipo e unidade.
 *
 * - "Salvar rascunho" manda o resultado inteiro (o corpo substitui o anterior) com a `versao` lida.
 *   Outra pessoa gravou antes: 409 `EXAME_RESULTADO_ALTERADO`, e a gaveta relê e mostra a versão
 *   atual.
 * - O 400 `EXAME_RESULTADO_INVALIDO` aponta o campo (`valores[2].faixaMin`, `dataDaColeta`): a linha
 *   certa fica marcada, com a frase da API.
 * - Sem `prontuario.escrever`, com o pedido cancelado ou com o resultado já finalizado, a gaveta só
 *   mostra.
 *
 * PJ-9SZOMI (guia, "Estados" e "Códigos de erro"):
 * - "Finalizar" grava o rascunho e pede a confirmação; finalizar congela a marca de cada valor e
 *   pede a senha da conta (ou a janela de 15 minutos). "Marcar como crítico" vai no rascunho.
 * - O finalizado mostra o caminho até o responsável (contato do crítico e liberação ao app) e,
 *   com `prontuario.finalizar`, "Retificar": o mesmo formulário, preenchido, com o motivo. A marca
 *   de crítico do antigo só liga: na retificação a chave fica ligada e travada.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import SenhaDaAssinatura from '@/components/atendimento/SenhaDaAssinatura.vue'
import { useSenhaDaAssinatura } from '@/components/atendimento/useSenhaDaAssinatura'
import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { horaNaClinica, useFusoDaClinica } from '@/composables/useFusoDaClinica'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { invalidarPendenciasDoPortal } from '@/composables/usePendenciasDoPortal'
import {
  motivoDaRecusa,
  ROTA_DA_IDENTIDADE,
  useSeloDeAssinatura,
  type MotivoDaRecusa,
} from '@/composables/useSeloDeAssinatura'
import { listarLaudos, type Laudo } from '@/service/parceiro/documentos-service'
import {
  campoDoValor,
  CASAS_MAX,
  dataDoDia,
  diaIso,
  finalizarResultado,
  gravarRascunho,
  INTERPRETACAO_MAX,
  lerErroDoExame,
  lerResultado,
  MOTIVO_DA_RETIFICACAO_MAX,
  MOTIVO_DA_RETIFICACAO_MIN,
  NOME_DO_PARAMETRO_MAX,
  OBSERVACAO_MAX,
  parametrosDoExame,
  retificarResultado,
  TEXTO_DO_VALOR_MAX,
  TIPOS_DE_VALOR,
  UNIDADE_MAX,
  VALORES_DA_ESCALA,
  VALORES_POR_RESULTADO_MAX,
  type ErroDoExame,
  type ExameDoPedido,
  type Parametros,
  type PedidoDeExame,
  type Resultado,
} from '@/service/parceiro/exames-service'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'

import {
  corpoDaRetificacao,
  corpoDoRascunho,
  extrasDe,
  faixaDoLaboratorio,
  faixaQueVale,
  linhaLivre,
  montarLinhas,
  problemaDaLinha,
  temValor,
  type ExtrasDoRascunho,
  type Faixa,
  type LinhaDoValor,
} from './rascunho-do-resultado'
import { intlDe } from '@/utils/format/parede'

import ResultadoAoResponsavel from './ResultadoAoResponsavel.vue'
import ValoresDoResultado from './ValoresDoResultado.vue'

const props = defineProps<{
  pedido: PedidoDeExame | null
  exame: ExameDoPedido | null
  pacienteId: string
  atendimentoId: string
  podeEscrever: boolean
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{
  /** O rascunho gravou: a lista do atendimento relê o resumo. */
  salvo: [resultado: Resultado]
  /** O pedido mudou por fora (cancelado, finalizado em outra aba): a lista relê. */
  recarregar: []
}>()

const { t, locale } = useI18n()
const toast = useToast()
const fusoDaClinica = useFusoDaClinica()
const rotulos = useRotulosDoCadastro()
const { store, parceiroQuery } = useParceiroPortal()
const selo = useSeloDeAssinatura()
const senha = useSenhaDaAssinatura()
const chaveador = criarChaveadorDeIdempotencia()

const clinicaEscreve = computed(() => Boolean(store.modulo('CLINICA')?.podeEscrever))
const podeFinalizar = computed(
  () => clinicaEscreve.value && store.temPermissao('prontuario.finalizar'),
)
const podeLiberar = computed(() => clinicaEscreve.value && store.temPermissao('resumo.liberar'))

/**
 * `editar`: o rascunho (ou só leitura, quando não há o que editar); `finalizar`: a confirmação,
 * com o rascunho já gravado; `retificar`: o formulário de novo, preenchido com o finalizado.
 */
type Modo = 'editar' | 'finalizar' | 'retificar'
const modo = ref<Modo>('editar')
const motivo = ref('')
const recusa = ref<MotivoDaRecusa | null>(null)

const carregando = ref(false)
const erroDaLeitura = ref('')
const parametros = ref<Parametros | null>(null)
const resultado = ref<Resultado | null>(null)
const linhas = ref<LinhaDoValor[]>([])
const extras = ref<ExtrasDoRascunho>(extrasDe(null))
const versao = ref(0)
const comFaixaDoLaboratorio = ref(false)
const laudos = ref<Laudo[]>([])

const salvando = ref(false)
const tentou = ref(false)
const erro = ref('')
const aviso = ref('')
const salvoAs = ref('')
/** A linha que a API apontou (pela chave) e a frase que vai nela. */
const erroDaLinha = ref<{ chave: string; parte: string | null; mensagem: string } | null>(null)
const erroDaData = ref<{ campo: 'dataDaColeta' | 'dataDoResultado'; mensagem: string } | null>(null)
/** O que foi mandado por último: `valores[i]` do 400 é a chave `chaves[i]`. */
let chavesDoEnvio: string[] = []

const editavel = computed(
  () =>
    props.podeEscrever &&
    props.pedido?.status !== 'CANCELADO' &&
    (!resultado.value || resultado.value.status === 'RASCUNHO'),
)

/** O formulário aparece no rascunho que se edita e na retificação. */
const comFormulario = computed(
  () => modo.value === 'retificar' || (modo.value === 'editar' && editavel.value),
)

/** O finalizado que ainda pode ser retificado (o retificado já tem a versão nova). */
const podeRetificar = computed(
  () =>
    podeFinalizar.value &&
    props.pedido?.status !== 'CANCELADO' &&
    resultado.value?.status === 'FINAL',
)

/** Na retificação, a marca de crítico do antigo só liga: a chave fica ligada e travada. */
const criticoTravado = computed(
  () => modo.value === 'retificar' && Boolean(resultado.value?.criticoManual),
)

function limparAvisos() {
  erro.value = ''
  aviso.value = ''
  erroDaLinha.value = null
  erroDaData.value = null
  tentou.value = false
  recusa.value = null
}

function aplicar(lido: Resultado | null) {
  resultado.value = lido
  linhas.value = montarLinhas(parametros.value?.parametros ?? [], lido)
  if (!linhas.value.length && editavel.value) linhas.value = [linhaLivre()]
  extras.value = extrasDe(lido)
  if (!lido && props.pedido?.coletadoEm) extras.value.dataDaColeta = props.pedido.coletadoEm
  versao.value = lido?.versao ?? 0
  comFaixaDoLaboratorio.value = linhas.value.some(
    (linha) => typeof linha.faixaMin === 'number' || typeof linha.faixaMax === 'number',
  )
}

async function carregarParametros() {
  const exameId = props.exame?.exameId
  parametros.value = exameId
    ? await parametrosDoExame(exameId, props.pacienteId, parceiroQuery())
    : null
}

async function carregarLaudos() {
  laudos.value =
    (await listarLaudos(props.atendimentoId, parceiroQuery()).catch(() => null))?.itens.filter(
      (laudo) => !laudo.removido,
    ) ?? []
}

async function carregar() {
  const exame = props.exame
  if (!exame) return
  carregando.value = true
  erroDaLeitura.value = ''
  modo.value = 'editar'
  motivo.value = ''
  limparAvisos()
  salvoAs.value = ''
  try {
    const [, lido] = await Promise.all([
      carregarParametros(),
      exame.resultado ? lerResultado(exame.resultado.id, parceiroQuery()) : Promise.resolve(null),
    ])
    aplicar(lido)
    if (editavel.value) await carregarLaudos()
  } catch (err) {
    erroDaLeitura.value = lerErroDoExame(err, t('exames.resultado.erroAoLer')).mensagem
  } finally {
    carregando.value = false
  }
}

watch(aberta, (agora) => {
  if (agora) void carregar()
  else senha.limpar()
})

/* ---------------------------------------------------------------------------- a tela */

const paraQuem = computed(() => {
  const paciente = parametros.value?.paciente
  if (!paciente) return ''
  const partes = [t(`cadastro.especie.${paciente.especie}`)]
  if (paciente.porte) {
    partes.push(
      paciente.porteEstimado
        ? t('exames.resultado.porteEstimado', { porte: t(`cadastro.porte.${paciente.porte}`) })
        : t('exames.resultado.porte', { porte: t(`cadastro.porte.${paciente.porte}`) }),
    )
  }
  if (paciente.faixaEtaria) partes.push(t(`exames.faixaEtaria.${paciente.faixaEtaria}`))
  return t('exames.resultado.faixaPara', { quem: partes.join(' · ') })
})

const semReferencia = computed(
  () => linhas.value.filter((linha) => !linha.livre && !linha.faixaNossa).length,
)

function numero(valor: number, casas = 2) {
  return new Intl.NumberFormat(rotulos.intl(), {
    minimumFractionDigits: 0,
    maximumFractionDigits: Math.min(CASAS_MAX, Math.max(casas, 0)),
  }).format(valor)
}

function faixaEmTexto(faixa: Faixa, casas: number) {
  return t('exames.resultado.faixaDe', {
    min: numero(faixa.min, casas),
    max: numero(faixa.max, casas),
  })
}

const opcoesDaEscala = computed(() =>
  VALORES_DA_ESCALA.map((valor) => ({
    valor,
    rotulo: valor === 'negativo' ? t('exames.escala.negativo') : valor,
  })),
)

const opcoesDeTipo = computed(() =>
  TIPOS_DE_VALOR.map((valor) => ({ valor, rotulo: t(`exames.tipoValor.${valor}`) })),
)

const opcoesDeLaudo = computed(() =>
  laudos.value.map((laudo) => ({
    valor: laudo.id,
    rotulo: `${laudo.tipoExameNome} · ${rotulos.dia(laudo.dataDoResultado)}`,
  })),
)

const hoje = new Date()

function dataDe(campo: 'dataDaColeta' | 'dataDoResultado') {
  return dataDoDia(extras.value[campo])
}

function mudarData(campo: 'dataDaColeta' | 'dataDoResultado', valor: unknown) {
  extras.value[campo] = valor instanceof Date ? diaIso(valor) : null
  if (erroDaData.value?.campo === campo) erroDaData.value = null
}

function adicionarLivre() {
  if (linhas.value.length >= VALORES_POR_RESULTADO_MAX) return
  linhas.value = [...linhas.value, linhaLivre()]
}

function tirarLivre(chave: string) {
  linhas.value = linhas.value.filter((linha) => linha.chave !== chave)
}

function mudarTipo(linha: LinhaDoValor, tipo: LinhaDoValor['tipoValor']) {
  linha.tipoValor = tipo
  /* A unidade é só do número, e o campo dela some fora dele: não pode seguir escondida no corpo. */
  if (tipo !== 'NUMERICO') linha.unidade = ''
  linha.valorNumero = null
  linha.valorTexto = ''
  linha.faixaMin = null
  linha.faixaMax = null
}

/** Desligar a faixa do laboratório apaga a digitada: a nossa volta a valer. */
watch(comFaixaDoLaboratorio, (agora) => {
  if (agora) return
  for (const linha of linhas.value) {
    linha.faixaMin = null
    linha.faixaMax = null
  }
})

function problemaNaTela(linha: LinhaDoValor) {
  if (!tentou.value) return null
  const problema = problemaDaLinha(linha)
  return problema ? t(`exames.resultado.problema.${problema}`) : null
}

function erroNaLinha(linha: LinhaDoValor) {
  return erroDaLinha.value?.chave === linha.chave ? erroDaLinha.value.mensagem : null
}

function invalido(linha: LinhaDoValor, parte: 'valor' | 'faixa' | 'nome') {
  const problema = tentou.value ? problemaDaLinha(linha) : null
  const daApi = erroDaLinha.value?.chave === linha.chave ? erroDaLinha.value.parte : undefined
  if (parte === 'faixa') {
    return (
      problema === 'FAIXA_INCOMPLETA' ||
      problema === 'FAIXA_INVERTIDA' ||
      daApi === 'faixaMin' ||
      daApi === 'faixaMax'
    )
  }
  if (parte === 'nome') return problema === 'LIVRE_SEM_NOME'
  return (
    problema === 'LIVRE_SEM_VALOR' ||
    daApi === 'valorNumero' ||
    daApi === 'valorTexto' ||
    daApi === null
  )
}

const preenchidos = computed(() => linhas.value.filter(temValor).length)

/** Finalizar sem valor, sem interpretação e sem laudo: 400 `SEM_CONTEUDO`. */
const temConteudo = computed(
  () =>
    preenchidos.value > 0 ||
    Boolean(extras.value.interpretacao.trim()) ||
    Boolean(extras.value.laudoId),
)

/* --------------------------------------------------------------------------- gravar */

async function reler() {
  const exame = props.exame
  if (!exame) return
  const id = resultado.value?.id ?? exame.resultado?.id
  if (id) {
    aplicar(await lerResultado(id, parceiroQuery()))
    return
  }
  /* Era o primeiro resultado e alguém gravou antes: o pedido diz qual é. */
  emit('recarregar')
}

/** O que o rascunho e a retificação conferem antes de mandar; `false` quando há o que corrigir. */
function conferirLinhas() {
  tentou.value = true
  erro.value = ''
  aviso.value = ''
  recusa.value = null
  erroDaLinha.value = null
  erroDaData.value = null
  if (linhas.value.some((linha) => problemaDaLinha(linha))) {
    erro.value = t('exames.resultado.corrija')
    return false
  }
  return true
}

/**
 * Os erros do conteúdo (rascunho e retificação): `true` quando foi um deles. Outra pessoa mexeu
 * antes (409 alterado ou imutável): a tela volta a mostrar o que vale agora.
 */
async function tratarErroDoConteudo(lido: ErroDoExame) {
  switch (lido.codigo) {
    case 'EXAME_RESULTADO_ALTERADO':
    case 'EXAME_RESULTADO_IMUTAVEL':
    case 'EXAME_RESULTADO_NAO_FINAL':
      await reler().catch(() => undefined)
      modo.value = 'editar'
      aviso.value = lido.mensagem
      tentou.value = false
      emit('recarregar')
      return true
    case 'EXAME_PARAMETRO_DE_OUTRO_EXAME':
      await carregarParametros().catch(() => undefined)
      aplicar(resultado.value)
      aviso.value = lido.mensagem
      return true
    case 'EXAME_PEDIDO_CANCELADO':
      aviso.value = lido.mensagem
      modo.value = 'editar'
      emit('recarregar')
      return true
    case 'EXAME_VALORES_DEMAIS':
      erro.value = t('exames.resultado.demais', { n: lido.limite ?? VALORES_POR_RESULTADO_MAX })
      return true
    case 'EXAME_RESULTADO_INVALIDO': {
      const doValor = campoDoValor(lido.campo)
      const chave = doValor ? chavesDoEnvio[doValor.indice] : undefined
      if (doValor && chave) {
        erroDaLinha.value = { chave, parte: doValor.parte, mensagem: lido.mensagem }
      } else if (lido.campo === 'dataDaColeta' || lido.campo === 'dataDoResultado') {
        erroDaData.value = { campo: lido.campo, mensagem: lido.mensagem }
      } else {
        erro.value = lido.mensagem
      }
      return true
    }
    default:
      return false
  }
}

/** Grava o rascunho; `true` quando gravou. */
async function salvar() {
  const exame = props.exame
  if (!exame || !editavel.value) return false
  if (!conferirLinhas()) return false
  const { corpo, chaves } = corpoDoRascunho(linhas.value, extras.value, versao.value)
  if (corpo.valores.length > VALORES_POR_RESULTADO_MAX) {
    erro.value = t('exames.resultado.demais', { n: VALORES_POR_RESULTADO_MAX })
    return false
  }
  chavesDoEnvio = chaves
  salvando.value = true
  try {
    const gravado = await gravarRascunho(exame.id, corpo, parceiroQuery())
    resultado.value = gravado
    versao.value = gravado.versao
    tentou.value = false
    salvoAs.value = horaNaClinica(new Date(), fusoDaClinica.value, intlDe(locale.value))
    emit('salvo', gravado)
    return true
  } catch (err) {
    const lido = lerErroDoExame(err, t('exames.resultado.erroAoSalvar'))
    if (!(await tratarErroDoConteudo(lido))) erro.value = lido.mensagem
    return false
  } finally {
    salvando.value = false
  }
}

/* ------------------------------------------------------------- finalizar e retificar */

/** "Finalizar": grava o que está na tela e, gravado, pede a confirmação. */
async function pedirFinalizacao() {
  if (salvando.value) return
  if (!(await salvar())) return
  senha.limpar()
  modo.value = 'finalizar'
}

/** O erro comum do finalizar e do retificar: senha, selo do CRMV e o resto na frase da API. */
async function tratarErroDoAto(err: unknown, generico: string) {
  if (senha.tratar(err)) return
  const motivoDoSelo = motivoDaRecusa(err)
  if (motivoDoSelo) {
    recusa.value = motivoDoSelo
    return
  }
  const lido = lerErroDoExame(err, generico)
  if (await tratarErroDoConteudo(lido)) return
  erro.value = lido.mensagem
}

/** Terminou o ato: o resultado novo vira o da gaveta, em leitura, e a lista do atendimento relê. */
function aposOAto(novo: Resultado, mensagem: string) {
  chaveador.concluir()
  senha.concluir()
  aplicar(novo)
  modo.value = 'editar'
  motivo.value = ''
  salvoAs.value = ''
  toast.add({ severity: 'success', summary: mensagem, life: 4000 })
  invalidarPendenciasDoPortal()
  emit('salvo', novo)
}

async function finalizar() {
  const atual = resultado.value
  if (!atual || salvando.value) return
  erro.value = ''
  recusa.value = null
  salvando.value = true
  try {
    const corpo = { versao: atual.versao }
    const novo = await finalizarResultado(
      atual.id,
      { ...corpo, ...senha.campo() },
      chaveador.para({ id: atual.id, ...corpo }),
      parceiroQuery(),
    )
    aposOAto(novo, t('exames.finalizar.feito'))
  } catch (err) {
    await tratarErroDoAto(err, t('exames.finalizar.erro'))
  } finally {
    salvando.value = false
  }
}

async function entrarNaRetificacao() {
  const atual = resultado.value
  if (!atual || !podeRetificar.value) return
  limparAvisos()
  senha.limpar()
  motivo.value = ''
  aplicar(atual)
  modo.value = 'retificar'
  if (!laudos.value.length) await carregarLaudos()
}

function sairDaRetificacao() {
  limparAvisos()
  senha.limpar()
  aplicar(resultado.value)
  modo.value = 'editar'
}

const motivoValido = computed(() => {
  const tamanho = motivo.value.trim().length
  return tamanho >= MOTIVO_DA_RETIFICACAO_MIN && tamanho <= MOTIVO_DA_RETIFICACAO_MAX
})

async function retificar() {
  const atual = resultado.value
  if (!atual || salvando.value) return
  if (!conferirLinhas()) return
  if (!motivoValido.value) {
    erro.value = t('exames.retificar.motivoCurto', { min: MOTIVO_DA_RETIFICACAO_MIN })
    return
  }
  const { corpo, chaves } = corpoDaRetificacao(linhas.value, extras.value, atual, motivo.value)
  if (corpo.valores.length > VALORES_POR_RESULTADO_MAX) {
    erro.value = t('exames.resultado.demais', { n: VALORES_POR_RESULTADO_MAX })
    return
  }
  chavesDoEnvio = chaves
  salvando.value = true
  try {
    const novo = await retificarResultado(
      atual.id,
      { ...corpo, ...senha.campo() },
      chaveador.para({ id: atual.id, ...corpo }),
      parceiroQuery(),
    )
    tentou.value = false
    aposOAto(novo, t('exames.retificar.feito'))
  } catch (err) {
    await tratarErroDoAto(err, t('exames.retificar.erro'))
  } finally {
    salvando.value = false
  }
}

function enviar() {
  if (modo.value === 'retificar') void retificar()
  else void salvar()
}

/* O bloco do responsável gravou (contato ou liberação): a versão sobe. */
function mudouNoApp(novo: Resultado) {
  resultado.value = novo
  versao.value = novo.versao
  emit('salvo', novo)
}

const aguardaSelo = computed(() => selo.permissaoAguarda('prontuario.finalizar'))
const motivoDoSelo = computed<MotivoDaRecusa | null>(
  () => recusa.value ?? (aguardaSelo.value ? (selo.motivo.value ?? 'SEM_SELO') : null),
)

const preenchidosNoFinal = computed(() => resultado.value?.valores.length ?? 0)

const titulo = computed(() => props.exame?.nome ?? t('exames.resultado.titulo'))
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-flask" largura="48rem">
    <div v-if="carregando" class="rg__nota" role="status">{{ t('exames.carregando') }}</div>
    <div v-else-if="erroDaLeitura" class="rg__nota" role="alert">
      <p class="eg__erro">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erroDaLeitura }}</span>
      </p>
      <Button
        type="button"
        size="small"
        severity="secondary"
        outlined
        :label="t('exames.tentarDeNovo')"
        @click="carregar"
      />
    </div>

    <template v-else-if="exame">
      <!-- A confirmação do finalizar, com o rascunho já gravado. -->
      <div v-if="modo === 'finalizar'" class="eg rg" data-confirmar-final>
        <p class="eg__dica">{{ t('exames.finalizar.dica') }}</p>
        <ul class="rg__confirmar">
          <li>
            <i class="ph ph-list-numbers" aria-hidden="true" />
            <span>{{
              t('exames.resultado.preenchidos', { n: preenchidosNoFinal }, preenchidosNoFinal)
            }}</span>
          </li>
          <li v-if="extras.criticoManual" class="rg__confirmar--critico">
            <i class="ph ph-warning-octagon" aria-hidden="true" />
            <span>{{ t('exames.finalizar.marcadoCritico') }}</span>
          </li>
          <li>
            <i class="ph ph-device-mobile-slash" aria-hidden="true" />
            <span>{{ t('exames.finalizar.naoPublica') }}</span>
          </li>
        </ul>

        <SenhaDaAssinatura
          v-if="senha.pedindo.value || senha.semSenhaPropria.value"
          id="rg-senha"
          v-model="senha.senha.value"
          :erro="senha.erroDaSenha.value"
          :sem-senha-propria="senha.semSenhaPropria.value"
          :desabilitado="salvando"
        />

        <p v-if="motivoDoSelo" class="eg__erro" role="alert">
          <i class="ph ph-seal-warning" aria-hidden="true" />
          <span>{{ t(`atendimento.selo.${motivoDoSelo}`) }}</span>
          <RouterLink v-if="motivoDoSelo === 'SEM_IDENTIDADE'" :to="ROTA_DA_IDENTIDADE">{{
            t('atendimento.selo.verificar')
          }}</RouterLink>
        </p>
        <p v-if="erro" class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
      </div>

      <!-- Só leitura: o finalizado (com a faixa usada e a seta), ou quem não escreve. -->
      <div v-else-if="!comFormulario && resultado" class="eg rg">
        <p v-if="aviso" class="eg__aviso" role="status">
          <i class="ph ph-arrows-clockwise" aria-hidden="true" />
          <span>{{ aviso }}</span>
        </p>
        <ValoresDoResultado :resultado="resultado" :para-quem="paraQuem" />
        <section
          v-if="resultado.status !== 'RASCUNHO'"
          class="eg__secao rg__responsavel"
          aria-labelledby="rg-responsavel"
        >
          <span id="rg-responsavel" class="eg__rotulo">{{ t('exames.final.rotulo') }}</span>
          <ResultadoAoResponsavel
            :resultado="resultado"
            :pode-contato="podeEscrever"
            :pode-liberar="podeLiberar"
            @mudou="mudouNoApp"
            @alterado="reler"
          />
        </section>
      </div>
      <p v-else-if="!comFormulario" class="eg__dica">{{ t('exames.resultado.semResultado') }}</p>

      <form v-else id="resultado-exame" class="eg rg" novalidate @submit.prevent="enviar">
        <p v-if="aviso" class="eg__aviso" role="status">
          <i class="ph ph-arrows-clockwise" aria-hidden="true" />
          <span>{{ aviso }}</span>
        </p>

        <!-- A retificação: o motivo vai junto e o antigo fica guardado. -->
        <section v-if="modo === 'retificar'" class="eg__secao">
          <p class="eg__dica">{{ t('exames.retificar.dica') }}</p>
          <label class="eg__rotulo" for="rg-motivo">{{ t('exames.retificar.motivo') }}</label>
          <Textarea
            id="rg-motivo"
            v-model="motivo"
            rows="2"
            auto-resize
            :maxlength="MOTIVO_DA_RETIFICACAO_MAX"
            :invalid="tentou && !motivoValido"
            :disabled="salvando"
          />
          <small class="eg__dica">{{
            t('exames.retificar.motivoDica', { min: MOTIVO_DA_RETIFICACAO_MIN })
          }}</small>
        </section>

        <section class="rg__quem">
          <p v-if="paraQuem" class="rg__para-quem">
            <i class="ph ph-paw-print" aria-hidden="true" />
            <span>{{ paraQuem }}</span>
          </p>
          <p v-if="semReferencia" class="eg__dica">
            {{ t('exames.resultado.semReferenciaDica', { n: semReferencia }, semReferencia) }}
          </p>
        </section>

        <div class="eg__linha rg__datas">
          <section class="eg__secao">
            <label class="eg__rotulo" for="rg-coleta">
              {{ t('exames.resultado.dataDaColeta') }}
              <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
            </label>
            <DatePicker
              :model-value="dataDe('dataDaColeta')"
              input-id="rg-coleta"
              show-icon
              icon-display="input"
              :max-date="hoje"
              :invalid="erroDaData?.campo === 'dataDaColeta'"
              :disabled="salvando"
              @update:model-value="mudarData('dataDaColeta', $event)"
            />
            <small v-if="erroDaData?.campo === 'dataDaColeta'" class="eg__invalido">{{
              erroDaData.mensagem
            }}</small>
          </section>
          <section class="eg__secao">
            <label class="eg__rotulo" for="rg-resultado">
              {{ t('exames.resultado.dataDoResultado') }}
              <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
            </label>
            <DatePicker
              :model-value="dataDe('dataDoResultado')"
              input-id="rg-resultado"
              show-icon
              icon-display="input"
              :max-date="hoje"
              :placeholder="t('exames.resultado.dataDoResultadoDica')"
              :invalid="erroDaData?.campo === 'dataDoResultado'"
              :disabled="salvando"
              @update:model-value="mudarData('dataDoResultado', $event)"
            />
            <small v-if="erroDaData?.campo === 'dataDoResultado'" class="eg__invalido">{{
              erroDaData.mensagem
            }}</small>
          </section>
        </div>

        <section class="eg__secao rg__valores" aria-labelledby="rg-valores">
          <div class="rg__cabeca">
            <span id="rg-valores" class="eg__rotulo">{{ t('exames.resultado.valores') }}</span>
            <label class="rg__chave" for="rg-laboratorio">
              <span>{{ t('exames.resultado.comFaixaDoLaboratorio') }}</span>
              <ToggleSwitch
                v-model="comFaixaDoLaboratorio"
                input-id="rg-laboratorio"
                :disabled="salvando"
              />
            </label>
          </div>
          <p v-if="comFaixaDoLaboratorio" class="eg__dica">
            {{ t('exames.resultado.faixaDoLaboratorioDica') }}
          </p>

          <div class="rg__tabela" role="table" :aria-label="t('exames.resultado.valores')">
            <div class="rg__linha rg__linha--titulos" role="row">
              <span role="columnheader">{{ t('exames.resultado.parametro') }}</span>
              <span role="columnheader">{{ t('exames.resultado.valor') }}</span>
              <span role="columnheader">{{
                comFaixaDoLaboratorio
                  ? t('exames.resultado.faixaDoLaboratorio')
                  : t('exames.resultado.faixa')
              }}</span>
            </div>

            <div
              v-for="linha in linhas"
              :key="linha.chave"
              class="rg__linha"
              :class="{
                'rg__linha--erro': erroNaLinha(linha) || problemaNaTela(linha),
                'rg__linha--livre': linha.livre,
              }"
              role="row"
              :data-parametro="linha.codigo ?? linha.chave"
            >
              <!-- O parâmetro: do catálogo (nome e unidade) ou livre (nome, tipo e unidade). -->
              <span v-if="!linha.livre" class="rg__nome" role="cell">
                <strong>{{ linha.nome }}</strong>
                <small v-if="linha.unidade">{{ linha.unidade }}</small>
              </span>
              <!--
                O livre não tem o catálogo para dizer o que é cada caixa, e o cabeçalho da tabela já
                rolou para fora quando se chega aqui: cada campo leva o próprio nome em cima.
              -->
              <span v-else class="rg__livre" role="cell">
                <span class="rg__campo">
                  <label class="rg__campo-nome" :for="`rg-nome-${linha.chave}`">{{
                    t('exames.resultado.nomeDoParametro')
                  }}</label>
                  <InputText
                    :id="`rg-nome-${linha.chave}`"
                    v-model="linha.nome"
                    :maxlength="NOME_DO_PARAMETRO_MAX"
                    :placeholder="t('exames.resultado.nomeExemplo')"
                    :invalid="invalido(linha, 'nome')"
                    :disabled="salvando"
                  />
                </span>
                <span class="rg__livre-linha">
                  <span class="rg__campo">
                    <label class="rg__campo-nome" :for="`rg-tipo-${linha.chave}`">{{
                      t('exames.resultado.tipoDoValor')
                    }}</label>
                    <Select
                      :model-value="linha.tipoValor"
                      :input-id="`rg-tipo-${linha.chave}`"
                      :options="opcoesDeTipo"
                      option-label="rotulo"
                      option-value="valor"
                      :disabled="salvando"
                      @update:model-value="mudarTipo(linha, $event)"
                    />
                  </span>
                  <!-- A unidade só existe no número: fora dele o campo sai, em vez de ficar travado. -->
                  <span v-if="linha.tipoValor === 'NUMERICO'" class="rg__campo">
                    <label class="rg__campo-nome" :for="`rg-unidade-${linha.chave}`">{{
                      t('exames.resultado.unidade')
                    }}</label>
                    <InputText
                      :id="`rg-unidade-${linha.chave}`"
                      v-model="linha.unidade"
                      :maxlength="UNIDADE_MAX"
                      :placeholder="t('exames.resultado.unidadeExemplo')"
                      :disabled="salvando"
                    />
                  </span>
                </span>
              </span>

              <!-- O valor, no tipo do parâmetro. -->
              <span class="rg__valor" :class="{ rg__campo: linha.livre }" role="cell">
                <label v-if="linha.livre" class="rg__campo-nome" :for="`rg-valor-${linha.chave}`">{{
                  t('exames.resultado.valor')
                }}</label>
                <InputNumber
                  v-if="linha.tipoValor === 'NUMERICO'"
                  v-model="linha.valorNumero"
                  :input-id="`rg-valor-${linha.chave}`"
                  :min-fraction-digits="0"
                  :max-fraction-digits="CASAS_MAX"
                  :locale="rotulos.intl()"
                  :use-grouping="false"
                  :aria-label="t('exames.resultado.valorDe', { nome: linha.nome || '' })"
                  :invalid="invalido(linha, 'valor')"
                  :disabled="salvando"
                />
                <Select
                  v-else-if="linha.tipoValor === 'ESCALA'"
                  v-model="linha.valorTexto"
                  :input-id="`rg-valor-${linha.chave}`"
                  :options="opcoesDaEscala"
                  option-label="rotulo"
                  option-value="valor"
                  show-clear
                  :placeholder="t('exames.resultado.escolher')"
                  :aria-label="t('exames.resultado.valorDe', { nome: linha.nome || '' })"
                  :invalid="invalido(linha, 'valor')"
                  :disabled="salvando"
                />
                <InputText
                  v-else
                  :id="`rg-valor-${linha.chave}`"
                  v-model="linha.valorTexto"
                  :maxlength="TEXTO_DO_VALOR_MAX"
                  :aria-label="t('exames.resultado.valorDe', { nome: linha.nome || '' })"
                  :invalid="invalido(linha, 'valor')"
                  :disabled="salvando"
                />
              </span>

              <!-- A faixa: a nossa (ou "sem referência") e, com a chave ligada, a do laboratório. -->
              <span class="rg__faixa" :class="{ 'rg__faixa--livre': linha.livre }" role="cell">
                <template v-if="comFaixaDoLaboratorio && linha.tipoValor === 'NUMERICO'">
                  <span v-if="linha.livre" class="rg__campo-nome">{{
                    t('exames.resultado.faixaDoLaboratorio')
                  }}</span>
                  <span class="rg__faixa-campos">
                    <InputNumber
                      v-model="linha.faixaMin"
                      :min-fraction-digits="0"
                      :max-fraction-digits="CASAS_MAX"
                      :locale="rotulos.intl()"
                      :use-grouping="false"
                      :placeholder="t('exames.resultado.min')"
                      :aria-label="t('exames.resultado.minDe', { nome: linha.nome || '' })"
                      :invalid="invalido(linha, 'faixa')"
                      :disabled="salvando"
                    />
                    <span aria-hidden="true">–</span>
                    <InputNumber
                      v-model="linha.faixaMax"
                      :min-fraction-digits="0"
                      :max-fraction-digits="CASAS_MAX"
                      :locale="rotulos.intl()"
                      :use-grouping="false"
                      :placeholder="t('exames.resultado.max')"
                      :aria-label="t('exames.resultado.maxDe', { nome: linha.nome || '' })"
                      :invalid="invalido(linha, 'faixa')"
                      :disabled="salvando"
                    />
                  </span>
                  <small
                    v-if="!linha.livre"
                    class="rg__nossa"
                    :class="{ 'rg__nossa--trocada': faixaDoLaboratorio(linha) }"
                  >
                    {{
                      linha.faixaNossa
                        ? t('exames.resultado.nossa', {
                            faixa: faixaEmTexto(linha.faixaNossa, linha.casas),
                          })
                        : t('exames.resultado.semReferencia')
                    }}
                  </small>
                </template>
                <template v-else-if="linha.tipoValor === 'NUMERICO' && faixaQueVale(linha)">
                  <span class="rg__vale">{{
                    faixaEmTexto(faixaQueVale(linha)!.faixa, linha.casas)
                  }}</span>
                </template>
                <span v-else-if="!linha.livre" class="rg__sem">{{
                  t('exames.resultado.semReferencia')
                }}</span>
                <Button
                  v-if="linha.livre"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-trash"
                  class="rg__tirar"
                  :aria-label="t('exames.resultado.tirar', { nome: linha.nome || '' })"
                  :disabled="salvando"
                  @click="tirarLivre(linha.chave)"
                />
              </span>

              <small
                v-if="erroNaLinha(linha) || problemaNaTela(linha)"
                class="eg__invalido rg__erro-da-linha"
                role="alert"
                >{{ erroNaLinha(linha) ?? problemaNaTela(linha) }}</small
              >
            </div>
          </div>

          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-plus"
            class="rg__mais"
            :label="t('exames.resultado.adicionarParametro')"
            :disabled="salvando || linhas.length >= VALORES_POR_RESULTADO_MAX"
            @click="adicionarLivre"
          />
        </section>

        <!-- Crítico: só vai ao app depois do contato com o responsável. -->
        <section class="eg__secao">
          <label class="rg__chave rg__chave--critico" for="rg-critico">
            <span>
              <i class="ph ph-warning-octagon" aria-hidden="true" />
              {{ t('exames.critico.marcar') }}
            </span>
            <ToggleSwitch
              :model-value="extras.criticoManual || criticoTravado"
              input-id="rg-critico"
              :disabled="salvando || criticoTravado"
              data-marcar-critico
              @update:model-value="extras.criticoManual = Boolean($event)"
            />
          </label>
          <small class="eg__dica">{{
            criticoTravado ? t('exames.critico.travado') : t('exames.critico.marcarDica')
          }}</small>
        </section>

        <section v-if="opcoesDeLaudo.length" class="eg__secao">
          <label class="eg__rotulo" for="rg-laudo">
            {{ t('exames.resultado.laudo') }}
            <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </label>
          <Select
            v-model="extras.laudoId"
            input-id="rg-laudo"
            :options="opcoesDeLaudo"
            option-label="rotulo"
            option-value="valor"
            show-clear
            :placeholder="t('exames.resultado.laudoDica')"
            :disabled="salvando"
          />
        </section>

        <section class="eg__secao">
          <label class="eg__rotulo" for="rg-interpretacao">
            {{ t('exames.resultado.interpretacao') }}
            <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </label>
          <Textarea
            id="rg-interpretacao"
            v-model="extras.interpretacao"
            rows="2"
            auto-resize
            :maxlength="INTERPRETACAO_MAX"
            :disabled="salvando"
          />
          <small class="eg__dica">{{ t('exames.resultado.interpretacaoDica') }}</small>
        </section>

        <section class="eg__secao">
          <label class="eg__rotulo" for="rg-observacao">
            {{ t('exames.resultado.observacao') }}
            <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </label>
          <Textarea
            id="rg-observacao"
            v-model="extras.observacao"
            rows="2"
            auto-resize
            :maxlength="OBSERVACAO_MAX"
            :disabled="salvando"
          />
          <small class="eg__dica">{{ t('exames.resultado.observacaoDica') }}</small>
        </section>

        <template v-if="modo === 'retificar'">
          <SenhaDaAssinatura
            v-if="senha.pedindo.value || senha.semSenhaPropria.value"
            id="rg-senha-retificar"
            v-model="senha.senha.value"
            :erro="senha.erroDaSenha.value"
            :sem-senha-propria="senha.semSenhaPropria.value"
            :desabilitado="salvando"
          />
          <p v-if="motivoDoSelo" class="eg__erro" role="alert">
            <i class="ph ph-seal-warning" aria-hidden="true" />
            <span>{{ t(`atendimento.selo.${motivoDoSelo}`) }}</span>
            <RouterLink v-if="motivoDoSelo === 'SEM_IDENTIDADE'" :to="ROTA_DA_IDENTIDADE">{{
              t('atendimento.selo.verificar')
            }}</RouterLink>
          </p>
        </template>

        <p v-if="erro" class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
      </form>
    </template>

    <template #pe>
      <!-- A confirmação do finalizar. -->
      <template v-if="modo === 'finalizar'">
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('exames.voltar')"
          :disabled="salvando"
          @click="modo = 'editar'"
        />
        <Button
          type="button"
          icon="ph ph-seal-check"
          :label="t('exames.finalizar.confirmar')"
          :loading="salvando"
          :disabled="senha.semSenhaPropria.value || (senha.pedindo.value && !senha.senha.value)"
          data-confirmar-finalizar
          @click="finalizar"
        />
      </template>

      <!-- A retificação. -->
      <template v-else-if="modo === 'retificar'">
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('exames.retificar.desistir')"
          :disabled="salvando"
          @click="sairDaRetificacao"
        />
        <Button
          type="submit"
          form="resultado-exame"
          icon="ph ph-pencil-line"
          :label="t('exames.retificar.confirmar')"
          :loading="salvando"
          :disabled="senha.semSenhaPropria.value || (senha.pedindo.value && !senha.senha.value)"
          data-confirmar-retificar
        />
      </template>

      <template v-else>
        <span v-if="editavel && !carregando" class="rg__estado" aria-live="polite">
          <template v-if="salvoAs">
            <i class="ph ph-cloud-check" aria-hidden="true" />
            {{ t('exames.resultado.salvoAs', { hora: salvoAs }) }}
          </template>
          <template v-else>
            {{ t('exames.resultado.preenchidos', { n: preenchidos }, preenchidos) }}
          </template>
        </span>
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('exames.fechar')"
          :disabled="salvando"
          @click="aberta = false"
        />
        <Button
          v-if="podeRetificar && !carregando && !erroDaLeitura"
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-pencil-line"
          :label="t('exames.retificar.acao')"
          data-retificar
          @click="entrarNaRetificacao"
        />
        <Button
          v-if="editavel && !carregando && !erroDaLeitura"
          type="submit"
          form="resultado-exame"
          :severity="podeFinalizar ? 'secondary' : undefined"
          :outlined="podeFinalizar"
          icon="ph ph-floppy-disk"
          :label="t('exames.resultado.salvar')"
          :loading="salvando && modo === 'editar'"
          :disabled="salvando"
        />
        <Button
          v-if="editavel && podeFinalizar && !carregando && !erroDaLeitura"
          type="button"
          icon="ph ph-seal-check"
          :label="t('exames.finalizar.acao')"
          :disabled="salvando || !temConteudo"
          data-finalizar
          @click="pedirFinalizacao"
        />
      </template>
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.rg__nota {
  display: grid;
  justify-items: start;
  gap: 12px;
  color: var(--tinta-2);
  font-size: 14px;
}

.rg__quem {
  display: grid;
  gap: 6px;
}

.rg__para-quem {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.rg__para-quem i {
  color: var(--tinta-2);
  font-size: 17px;
}

.rg__datas :deep(.p-datepicker) {
  width: 100%;
}

.rg__cabeca {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}

.rg__chave {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--tinta);
  font-size: 13.5px;
  cursor: pointer;
}

.rg__tabela {
  display: grid;
}

.rg__linha {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(7rem, 0.75fr) minmax(11rem, 1fr);
  align-items: center;
  gap: 6px 12px;
  padding: 10px 0;
}

.rg__linha + .rg__linha {
  border-top: 1px solid var(--linha-suave);
}

.rg__linha--titulos {
  padding-top: 0;
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
}

.rg__nome {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.rg__nome strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.rg__nome small,
.rg__nossa,
.rg__sem {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.rg__livre {
  display: grid;
  gap: 6px;
  min-width: 0;
}

.rg__livre-linha {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 0.8fr);
  gap: 6px;
}

.rg__livre .p-inputtext,
.rg__livre .p-select {
  width: 100%;
  min-width: 0;
}

/* Sem a unidade (escala e texto), o tipo ocupa a linha inteira. */
.rg__livre-linha > .rg__campo:only-child {
  grid-column: 1 / -1;
}

/*
 * O livre: cada campo com o nome em cima, na letra do cabeçalho da tabela. A linha alinha pelo
 * topo, e assim o nome do parâmetro e o valor ficam lado a lado, como nas linhas do catálogo.
 */
.rg__linha--livre {
  align-items: start;
}

.rg__campo {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.rg__campo-nome {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 18px;
}

/*
 * A faixa do livre guarda a linha do nome do campo mesmo vazia: a lixeira desce para a altura dos
 * campos (42px, a do campo de texto) e fica ao lado da faixa do laboratório, não embaixo dela.
 */
.rg__faixa.rg__faixa--livre {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-rows: 18px minmax(42px, auto);
  align-items: center;
  gap: 4px 8px;
}

.rg__faixa--livre .rg__campo-nome {
  grid-area: 1 / 1 / 2 / -1;
}

.rg__faixa--livre .rg__faixa-campos {
  grid-area: 2 / 1;
}

.rg__faixa--livre .rg__tirar {
  grid-area: 2 / 2;
}

/* No estreito o livre empilha: o nome, o tipo e a unidade em cima; o valor e a faixa embaixo. */
@media (max-width: 640px) {
  .rg__linha--livre {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }

  .rg__linha--livre .rg__livre {
    grid-column: 1 / -1;
  }
}

.rg__valor :deep(.p-inputnumber),
.rg__valor :deep(.p-inputnumber-input),
.rg__valor .p-select,
.rg__valor .p-inputtext {
  width: 100%;
  min-width: 0;
}

.rg__faixa {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  min-width: 0;
}

.rg__faixa-campos {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 6px;
  width: 100%;
  color: var(--tinta-2);
}

.rg__faixa-campos :deep(.p-inputnumber),
.rg__faixa-campos :deep(.p-inputnumber-input) {
  width: 100%;
  min-width: 0;
}

.rg__nossa--trocada {
  text-decoration: line-through;
}

.rg__vale {
  color: var(--tinta);
  font-size: 13.5px;
  font-variant-numeric: tabular-nums;
}

.rg__tirar {
  margin-inline-start: auto;
}

.rg__erro-da-linha {
  grid-column: 1 / -1;
}

.rg__mais {
  justify-self: start;
}

.rg__chave--critico {
  justify-content: space-between;
  width: 100%;
  font-weight: 600;
}

.rg__chave--critico i {
  color: var(--risco-tinta);
}

.rg__confirmar {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rg__confirmar li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.45;
}

.rg__confirmar i {
  flex: none;
  margin-top: 2px;
  color: var(--tinta-2);
  font-size: 16px;
}

.rg__confirmar--critico i {
  color: var(--risco-tinta);
}

.rg__responsavel {
  padding-top: 16px;
  border-top: 1px solid var(--linha);
}

.rg__estado {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-inline-end: auto;
  color: var(--tinta-2);
  font-size: 13px;
}
</style>
