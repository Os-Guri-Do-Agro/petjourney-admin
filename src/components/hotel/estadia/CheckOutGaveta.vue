<script setup lang="ts">
/**
 * O check-out da reserva (E7-04b, guia e7 41): os dois animais saem juntos. Antes, cada pertence é
 * conferido (devolvido, ou não devolvido com o porquê) e cada animal é pesado (ou fica o motivo de
 * não pesar; uma variação acima de 30% pede confirmação mostrando os dois números). Depois, quem
 * retira: o responsável (mostrando o documento), alguém da lista da reserva, ou outra pessoa (com o
 * documento; fica marcada fora da lista). Só os 4 últimos caracteres do documento.
 *
 * O saldo não trava a saída. A saída informada ("esqueci de dar saída") é da gestão, até 72 h para
 * trás. O servidor confere tudo e responde `SAIDA_BLOQUEADA` com o que falta; nada é gravado. A
 * estadia encerrada não muda mais.
 *
 * Teste do Luís (10/12/2026): "demorando demais para as ações de cima aparecer... eu registro o
 * peso e nada acontece".
 *
 * - Enquanto a estadia é lida, a gaveta mostra o esqueleto do que vem (pertences, peso, quem
 *   retira), e nada pula de lugar quando a leitura chega.
 * - "Devolvido" e "Não devolvido" mudam a linha na hora; se a API recusar, a linha volta e diz por
 *   quê. "Não devolvido" abre o campo do porquê embaixo da linha, só quando precisa. Os botões não
 *   apagam enquanto a API responde: dá para conferir um item atrás do outro, e a resposta de um não
 *   desfaz o toque em outro.
 * - "Fazer check-out" com um peso ou pertence ainda indo: a saída espera chegar e só segue se tudo
 *   gravou.
 * - O peso registrado vira uma linha de confirmação ("Pesou 30,7 kg, 5,2% a menos que na
 *   entrada"), com o aviso no pé da gaveta; peso que falta se diz no campo.
 * - O pagamento é o "pagando agora" (`QuantoPagaAgora`), com o atalho do saldo; a gaveta soma o que
 *   já tinha entrado e manda o acumulado, como a API pede.
 *
 * Com a forma (PJ-OJJOMM): quem opera o caixa escolhe a forma do que entra agora, que vai junto como
 * `pagamento` e vira pagamento na conta da reserva com a saída (ou nada é gravado). A `versao` é a da
 * reserva que a tela leu, a mesma do pago que ela mostra: se o pago mudou por fora (um estorno na
 * conta), a API responde `RESERVA_ALTERADA`, a reserva é relida e a gaveta mostra o pago novo.
 * Dinheiro sem o caixa aberto (`CAIXA_NAO_ABERTO`) abre o caixa ali.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import InputMask from 'primevue/inputmask'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import { useToast } from 'primevue/usetoast'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import FormaDoPagamentoDoHotel from '@/components/hotel/reservas/FormaDoPagamentoDoHotel.vue'
import { levarAoPrimeiroErro } from '@/components/hotel/reservas/levar-ao-campo'
import QuantoPagaAgora from '@/components/hotel/reservas/QuantoPagaAgora.vue'
import { usePagamentoDoHotel } from '@/components/hotel/reservas/usePagamentoDoHotel'
import { useRotulosDasReservas } from '@/components/hotel/reservas/useRotulosDasReservas'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import {
  conferirPertence,
  DOCUMENTOS_DE_RETIRADA,
  fazerCheckOut,
  lerEstadia,
  OBSERVACAO_DO_PERTENCE_MAX,
  OBSERVACAO_DO_PERTENCE_MIN,
  pesarNaSaida,
  PESO_MAX,
  PESO_MIN,
  SEM_PESO_MAX,
  SEM_PESO_MIN,
  type DocumentoDeRetirada,
  type Hospedagem,
  type Pertence,
} from '@/service/parceiro/hotel-estadia-service'
import type { ReservaDetalhe } from '@/service/parceiro/hotel-reservas-service'
import { instanteComOffset } from '@/service/parceiro/internacao-service'

const props = defineProps<{ reserva: ReservaDetalhe }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ feito: [recado: string]; alterada: [] }>()

const { t } = useI18n()
const toast = useToast()
const rotulos = useRotulosDasReservas()
const { store, parceiroQuery } = useParceiroPortal()
const chaveador = criarChaveadorDeIdempotencia()
const pagamentoDoHotel = usePagamentoDoHotel()
const { escolha } = pagamentoDoHotel
const formaDoPagamento = ref<InstanceType<typeof FormaDoPagamentoDoHotel> | null>(null)
const quanto = ref<InstanceType<typeof QuantoPagaAgora> | null>(null)
const formulario = ref<HTMLFormElement | null>(null)

const veDinheiro = computed(() => store.temPermissao('hotel.valores'))
const gestao = computed(() => store.temPermissao('estabelecimento.editar'))

const hospedagens = ref<Hospedagem[]>([])
/** A primeira leitura da estadia: até ela chegar, o esqueleto. */
const carregando = ref(false)
const erroDaLeitura = ref('')
const erro = ref('')
const aviso = ref('')
/* Esperando a reserva relida depois do RESERVA_ALTERADA. */
const relendo = ref(false)
const impedimentos = ref<string[]>([])
const salvando = ref(false)
/*
 * O que ainda está indo para a API, por pertence ou por animal: o botão daquele item gira, os
 * outros seguem livres (no balcão se confere um item atrás do outro, sem esperar), e a saída espera
 * tudo chegar antes de seguir.
 */
const ocupado = reactive<Record<string, number>>({})
const emCurso = new Set<Promise<unknown>>()
/* Os toques no mesmo pertence vão à API um depois do outro; só a resposta do último muda a linha. */
const filaDoPertence: Record<string, Promise<unknown>> = {}
const toques: Record<string, number> = {}

function acompanhar<T>(chave: string, pedido: Promise<T>): Promise<T> {
  ocupado[chave] = (ocupado[chave] ?? 0) + 1
  emCurso.add(pedido)
  const fim = () => {
    emCurso.delete(pedido)
    ocupado[chave] = (ocupado[chave] ?? 1) - 1
    if (ocupado[chave] <= 0) delete ocupado[chave]
  }
  pedido.then(fim, fim)
  return pedido
}
/** O que a gaveta acabou de mudar, para o leitor de tela. */
const anuncio = ref('')

/* O que se digita por animal: a observação do pertence não devolvido e o peso. */
const naoDevolvido = reactive<Record<string, string>>({})
const perguntando = ref<string | null>(null)
const peso = reactive<Record<string, number | null>>({})
const semPeso = reactive<Record<string, boolean>>({})
const semPesoMotivo = reactive<Record<string, string>>({})
const pesoFora = reactive<Record<string, string>>({})
const corrigindoPeso = reactive<Record<string, boolean>>({})
const faltaPeso = reactive<Record<string, string>>({})
const erroDoAnimal = reactive<Record<string, string>>({})

const forma = ref<'RESPONSAVEL' | 'AUTORIZADO' | 'OUTRA'>('RESPONSAVEL')
const autorizadoId = ref<string | null>(null)
const nome = ref('')
const documentoTipo = ref<DocumentoDeRetirada>('RG')
const documentoFinal = ref('')
const agora = ref<number | null>(null)
const informar = ref(false)
const saidaDia = ref<Date | null>(null)
const saidaHora = ref('')
const saidaMotivo = ref('')
const tentou = ref(false)

async function carregar() {
  carregando.value = true
  erroDaLeitura.value = ''
  try {
    const estadia = await lerEstadia(props.reserva.id, parceiroQuery())
    hospedagens.value = estadia.hospedagens
  } catch (err) {
    erroDaLeitura.value = lerErroDoCadastro(err, t('estadiaDoHotel.checkout.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

watch(aberta, (abriu) => {
  if (!abriu) return
  hospedagens.value = []
  erro.value = ''
  impedimentos.value = []
  tentou.value = false
  forma.value = 'RESPONSAVEL'
  autorizadoId.value = null
  nome.value = ''
  documentoTipo.value = 'RG'
  documentoFinal.value = ''
  informar.value = false
  saidaDia.value = null
  saidaHora.value = ''
  saidaMotivo.value = ''
  aviso.value = ''
  anuncio.value = ''
  perguntando.value = null
  relendo.value = false
  for (const mapa of [corrigindoPeso, faltaPeso, pesoFora, erroDoAnimal])
    for (const chave of Object.keys(mapa)) delete mapa[chave]
  chaveador.concluir()
  pagamentoDoHotel.preparar()
  void carregar()
})

/*
 * A reserva relida: o pago volta ao novo, para a pessoa conferir antes de cobrar. Depois da
 * renderização, para o "quanto paga agora" já ter recebido a reserva nova.
 */
watch(
  () => props.reserva.versao,
  () => {
    if (!aberta.value || !relendo.value) return
    relendo.value = false
    quanto.value?.preparar()
    const pagoAgora = props.reserva.pagoCentavos ?? 0
    erro.value = ''
    aviso.value = t('reservasDoHotel.pagamento.alterada', { pago: rotulos.dinheiro(pagoAgora) })
  },
  { flush: 'post' },
)

const abertas = computed(() => hospedagens.value.filter((h) => h.status === 'HOSPEDADO'))

function trocar(h: Hospedagem) {
  hospedagens.value = hospedagens.value.map((x) => (x.id === h.id ? h : x))
}

/**
 * Muda um pertence só, sobre o que a gaveta tem agora: a resposta de um item não desfaz o toque
 * em outro que ainda está indo.
 */
function marcarPertence(hospedagemId: string, pertenceId: string, mudanca: Partial<Pertence>) {
  hospedagens.value = hospedagens.value.map((x) =>
    x.id === hospedagemId
      ? {
          ...x,
          pertences: x.pertences.map((y) => (y.id === pertenceId ? { ...y, ...mudanca } : y)),
        }
      : x,
  )
}

/** Um aviso por vez (ao lado da gaveta, pelo aviso do portal): o de agora tira o anterior. */
function avisar(texto: string) {
  anuncio.value = texto
  toast.removeAllGroups()
  toast.add({ severity: 'success', summary: texto, life: 3000 })
}

const estadoDoPertence = (p: Pertence) =>
  !p.conferidoEm ? 'A_CONFERIR' : p.devolvido ? 'DEVOLVIDO' : 'NAO_DEVOLVIDO'

async function conferir(h: Hospedagem, p: Pertence, devolvido: boolean) {
  erroDoAnimal[h.id] = ''
  const observacao = (naoDevolvido[p.id] ?? '').trim()
  if (
    !devolvido &&
    (observacao.length < OBSERVACAO_DO_PERTENCE_MIN ||
      observacao.length > OBSERVACAO_DO_PERTENCE_MAX)
  ) {
    erroDoAnimal[h.id] = t('estadiaDoHotel.checkout.observacaoDoPertence', {
      min: OBSERVACAO_DO_PERTENCE_MIN,
    })
    await nextTick()
    document.getElementById(`co-porque-${p.id}`)?.focus()
    return
  }
  const atual = hospedagens.value.find((x) => x.id === h.id) ?? h
  const antes = atual.pertences.find((x) => x.id === p.id) ?? p
  if (devolvido && estadoDoPertence(antes) === 'DEVOLVIDO') return
  const vez = (toques[p.id] = (toques[p.id] ?? 0) + 1)
  marcarPertence(h.id, p.id, {
    devolvido,
    conferidoEm: new Date().toISOString(),
    observacao: devolvido ? null : observacao,
    pendente: false,
  })
  perguntando.value = null
  const corpo = devolvido ? { devolvido } : { devolvido, observacao }
  const pedido = (filaDoPertence[p.id] ?? Promise.resolve()).then(() =>
    conferirPertence(h.id, p.id, corpo, parceiroQuery()),
  )
  filaDoPertence[p.id] = pedido.catch(() => undefined)
  try {
    const nova = await acompanhar(p.id, pedido)
    if (vez !== toques[p.id]) return
    const salvo = nova.pertences.find((x) => x.id === p.id)
    if (salvo) marcarPertence(h.id, p.id, salvo)
    avisar(
      t(
        devolvido
          ? 'estadiaDoHotel.checkout.pertenceDevolvido'
          : 'estadiaDoHotel.checkout.pertenceNaoDevolvido',
        { item: p.descricao },
      ),
    )
  } catch (err) {
    if (vez !== toques[p.id]) return
    marcarPertence(h.id, p.id, antes)
    erroDoAnimal[h.id] = lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem
  }
}

async function perguntarPorque(p: Pertence) {
  perguntando.value = perguntando.value === p.id ? null : p.id
  /* O porquê de antes volta ao campo; a observação da entrada ("divide com a Luna") não é porquê. */
  if (naoDevolvido[p.id] === undefined)
    naoDevolvido[p.id] = estadoDoPertence(p) === 'NAO_DEVOLVIDO' ? (p.observacao ?? '') : ''
  await nextTick()
  if (perguntando.value) document.getElementById(`co-porque-${p.id}`)?.focus()
}

/** "Pesou 30,7 kg, 5,2% a menos que na entrada" (a variação vem em décimos de ponto). */
function pesado(h: Hospedagem) {
  if (h.pesoSaidaKg === null) return ''
  const kg = rotulos.numero(h.pesoSaidaKg, 2)
  const v = h.variacaoDePesoDecimos
  if (v === null || v === undefined) return t('estadiaDoHotel.checkout.pesado', { kg })
  if (v === 0) return t('estadiaDoHotel.checkout.pesadoIgual', { kg })
  return t(v < 0 ? 'estadiaDoHotel.checkout.pesadoMenos' : 'estadiaDoHotel.checkout.pesadoMais', {
    kg,
    p: rotulos.numero(Math.abs(v) / 10, 1),
  })
}

const pesoRegistrado = (h: Hospedagem) => h.pesoSaidaKg !== null || Boolean(h.semPesoMotivo)

async function pesar(h: Hospedagem, confirmarPesoFora = false) {
  /* O Enter no campo não manda o mesmo peso duas vezes. */
  if (ocupado[h.id]) return
  erroDoAnimal[h.id] = ''
  pesoFora[h.id] = ''
  faltaPeso[h.id] = ''
  const motivo = (semPesoMotivo[h.id] ?? '').trim()
  const kg = peso[h.id]
  if (semPeso[h.id] && motivo.length < SEM_PESO_MIN) {
    faltaPeso[h.id] = t('estadiaDoHotel.checkout.semPesoMinimo', { min: SEM_PESO_MIN })
    await nextTick()
    document.getElementById(`co-sem-peso-${h.id}`)?.focus()
    return
  }
  if (!semPeso[h.id] && typeof kg !== 'number') {
    faltaPeso[h.id] = t('estadiaDoHotel.checkout.faltaPeso')
    await nextTick()
    document.getElementById(`co-peso-${h.id}`)?.focus()
    return
  }
  const corpo = semPeso[h.id]
    ? { semPesoMotivo: motivo }
    : { pesoKg: kg as number, ...(confirmarPesoFora ? { confirmarPesoFora: true } : {}) }
  try {
    const nova = await acompanhar(h.id, pesarNaSaida(h.id, corpo, parceiroQuery()))
    /* Os pertences ficam como a gaveta tem agora: um toque que ainda está indo não volta atrás. */
    const atual = hospedagens.value.find((x) => x.id === h.id)
    trocar(atual ? { ...nova, pertences: atual.pertences } : nova)
    corrigindoPeso[h.id] = false
    avisar(
      nova.pesoSaidaKg !== null
        ? t('estadiaDoHotel.checkout.pesoRegistrado', {
            nome: h.pacienteNome,
            kg: rotulos.numero(nova.pesoSaidaKg, 2),
          })
        : t('estadiaDoHotel.checkout.semPesoFeito', { nome: h.pacienteNome }),
    )
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    if (lido.codigo === 'PESO_FORA_DO_ESPERADO' && err instanceof ApiError)
      pesoFora[h.id] = t('estadiaDoHotel.checkout.pesoFora', {
        entrada: rotulos.numero(Number(err.detalhes.pesoEntradaKg), 2),
        saida: rotulos.numero(Number(err.detalhes.pesoSaidaKg), 2),
      })
    else erroDoAnimal[h.id] = lido.mensagem
  }
}

async function corrigirPeso(h: Hospedagem) {
  corrigindoPeso[h.id] = true
  semPeso[h.id] = h.pesoSaidaKg === null && Boolean(h.semPesoMotivo)
  peso[h.id] = h.pesoSaidaKg
  semPesoMotivo[h.id] = h.semPesoMotivo ?? ''
  await nextTick()
  document.getElementById(semPeso[h.id] ? `co-sem-peso-${h.id}` : `co-peso-${h.id}`)?.focus()
}

const opcoesDeForma = computed(() => [
  { valor: 'RESPONSAVEL', rotulo: t('estadiaDoHotel.checkout.responsavel') },
  ...(props.reserva.autorizados?.length
    ? [{ valor: 'AUTORIZADO', rotulo: t('estadiaDoHotel.checkout.daLista') }]
    : []),
  { valor: 'OUTRA', rotulo: t('estadiaDoHotel.checkout.outraPessoa') },
])
const opcoesDeAutorizado = computed(() =>
  (props.reserva.autorizados ?? []).map((a) => ({
    valor: a.id,
    rotulo: [a.nome, a.relacao].filter(Boolean).join(' · '),
  })),
)
const opcoesDeDocumento = computed(() =>
  DOCUMENTOS_DE_RETIRADA.map((valor) => ({
    valor,
    rotulo: t(`estadiaDoHotel.documento.${valor}`),
  })),
)

const FINAL = /^[A-Za-z0-9]{4}$/
const faltaAutorizado = computed(
  () => tentou.value && forma.value === 'AUTORIZADO' && !autorizadoId.value,
)
const faltaNome = computed(() => tentou.value && forma.value === 'OUTRA' && !nome.value.trim())
const faltaFinal = computed(
  () => tentou.value && forma.value !== 'AUTORIZADO' && !FINAL.test(documentoFinal.value.trim()),
)
const retiradaValida = computed(() => {
  if (forma.value === 'AUTORIZADO') return Boolean(autorizadoId.value)
  if (forma.value === 'OUTRA' && !nome.value.trim()) return false
  return FINAL.test(documentoFinal.value.trim())
})
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/
/** O que entra agora (só quem vê os valores registra pagamento na saída). */
const entra = computed(() => (veDinheiro.value ? Math.max(0, agora.value ?? 0) : 0))

const faltaDia = computed(() => tentou.value && informar.value && !saidaDia.value)
const faltaHora = computed(() => tentou.value && informar.value && !HORA.test(saidaHora.value))
const faltaMotivo = computed(() => tentou.value && informar.value && !saidaMotivo.value.trim())
const saidaValida = computed(
  () =>
    !informar.value ||
    (Boolean(saidaDia.value) && HORA.test(saidaHora.value) && saidaMotivo.value.trim().length > 0),
)

async function sair() {
  if (salvando.value) return
  tentou.value = true
  erro.value = ''
  impedimentos.value = []
  if (!retiradaValida.value || !saidaValida.value || pagamentoDoHotel.falta(entra.value)) {
    await levarAoPrimeiroErro(formulario.value)
    return
  }
  /*
   * Um peso ou pertence que ainda está indo para a API: a saída espera chegar (o botão gira) e só
   * segue se tudo foi gravado; o que falhou fica dito no animal.
   */
  if (emCurso.size) {
    salvando.value = true
    const chegou = await Promise.allSettled(emCurso)
    if (chegou.some((r) => r.status === 'rejected')) {
      salvando.value = false
      await nextTick()
      formulario.value
        ?.querySelector('.co__animal [role="alert"]')
        ?.scrollIntoView?.({ block: 'nearest' })
      return
    }
  }
  const retirada =
    forma.value === 'AUTORIZADO'
      ? { autorizadoId: autorizadoId.value! }
      : forma.value === 'OUTRA'
        ? {
            nome: nome.value.trim(),
            documentoTipo: documentoTipo.value,
            documentoFinal: documentoFinal.value.trim(),
          }
        : {
            peloResponsavel: true as const,
            documentoTipo: documentoTipo.value,
            documentoFinal: documentoFinal.value.trim(),
          }
  let em: string | null = null
  if (informar.value && saidaDia.value) {
    const [h, m] = saidaHora.value.split(':').map(Number)
    const d = new Date(saidaDia.value)
    d.setHours(h ?? 0, m ?? 0, 0, 0)
    em = instanteComOffset(d)
  }
  /* A API recebe o acumulado: o que já tinha entrado mais o de agora. */
  const novoPago = entra.value > 0 ? (props.reserva.pagoCentavos ?? 0) + entra.value : null
  const pagamento = pagamentoDoHotel.pagamento(entra.value)
  const corpo = {
    versao: props.reserva.versao,
    retirada,
    ...(novoPago !== null ? { pagoCentavos: novoPago } : {}),
    ...(pagamento ? { pagamento } : {}),
    ...(em ? { saidaInformada: { em, motivo: saidaMotivo.value.trim() } } : {}),
  }
  salvando.value = true
  try {
    const feita = await fazerCheckOut(
      props.reserva.id,
      corpo,
      chaveador.para(corpo),
      parceiroQuery(),
    )
    chaveador.concluir()
    pagamentoDoHotel.encerrarAcao()
    aberta.value = false
    const partes = [t('estadiaDoHotel.checkout.feito')]
    if (feita.encerramento?.noitesNaoUsadas)
      partes.push(
        t(
          'estadiaDoHotel.checkout.noitesNaoUsadas',
          { n: feita.encerramento.noitesNaoUsadas },
          feita.encerramento.noitesNaoUsadas,
        ),
      )
    if (feita.financeiro)
      partes.push(
        t('estadiaDoHotel.checkout.saldo', {
          total: rotulos.dinheiro(feita.financeiro.totalFinalCentavos),
          saldo: rotulos.dinheiro(feita.financeiro.saldoCentavos),
        }),
      )
    emit('feito', partes.join(' '))
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    const doPagamento = pagamentoDoHotel.lerErro(err, t('cadastro.erros.salvar'))
    erro.value = doPagamento.mensagem
    aviso.value = ''
    if (doPagamento.caixaFechado) formaDoPagamento.value?.caixaFechou()
    if (
      lido.codigo === 'SAIDA_BLOQUEADA' &&
      err instanceof ApiError &&
      Array.isArray(err.detalhes.impedimentos)
    ) {
      impedimentos.value = (
        err.detalhes.impedimentos as { kind: string; hospedagemId: string }[]
      ).map(
        (i) =>
          `${hospedagens.value.find((h) => h.id === i.hospedagemId)?.pacienteNome ?? ''} · ${t(`estadiaDoHotel.checkout.impedimento.${i.kind}`)}`,
      )
    }
    if (doPagamento.recarregar) {
      relendo.value = true
      emit('alterada')
      void carregar()
    }
    await nextTick()
    formulario.value
      ?.querySelector('[data-erro-do-check-out]')
      ?.scrollIntoView?.({ block: 'nearest' })
  } finally {
    salvando.value = false
  }
}

const hoje = new Date()
const tresDiasAtras = new Date(Date.now() - 72 * 3600 * 1000)
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('estadiaDoHotel.checkout.titulo')"
    icone="ph ph-sign-out"
    largura="42rem"
  >
    <form id="check-out" ref="formulario" class="eg" novalidate @submit.prevent="sair">
      <span class="co__anuncio" aria-live="polite">{{ anuncio }}</span>

      <!-- Lendo a estadia: o esqueleto do que vem, no mesmo lugar. -->
      <div
        v-if="carregando && !abertas.length"
        class="co__esqueleto"
        role="status"
        :aria-label="t('estadiaDoHotel.checkout.lendo')"
        data-check-out-carregando
      >
        <div v-for="n in 2" :key="n" class="co__esqueleto-animal">
          <Skeleton width="10rem" height="0.9rem" />
          <div v-for="m in 2" :key="m" class="co__esqueleto-linha">
            <Skeleton width="55%" height="1rem" />
            <Skeleton width="9rem" height="2.25rem" border-radius="10px" />
          </div>
          <div class="co__esqueleto-linha">
            <Skeleton height="2.75rem" border-radius="10px" />
            <Skeleton width="7rem" height="2.75rem" border-radius="10px" />
          </div>
        </div>
        <Skeleton width="8rem" height="0.9rem" />
        <Skeleton height="2.5rem" border-radius="12px" />
        <Skeleton height="2.75rem" border-radius="10px" />
      </div>

      <div v-else-if="erroDaLeitura" class="co__falhou" role="alert">
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroDaLeitura }}</span>
        </p>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-arrow-clockwise"
          :label="t('frame.error.retry')"
          @click="carregar"
        />
      </div>

      <template v-else>
        <section v-for="h in abertas" :key="h.id" class="eg__grupo co__animal">
          <h3 class="eg__grupo-titulo">{{ h.pacienteNome }} · {{ h.acomodacaoNome }}</h3>

          <div v-if="h.pertences.length" class="co__pertences">
            <span class="eg__rotulo">{{ t('estadiaDoHotel.checkin.pertences') }}</span>
            <ul class="co__lista">
              <li
                v-for="p in h.pertences"
                :key="p.id"
                class="co__pertence"
                :data-pertence="estadoDoPertence(p)"
              >
                <span class="co__item">
                  <strong>{{ p.quantidade }}× {{ p.descricao }}</strong>
                  <small
                    v-if="p.observacao && estadoDoPertence(p) !== 'NAO_DEVOLVIDO'"
                    class="co__obs"
                    >{{ p.observacao }}</small
                  >
                  <span
                    v-if="estadoDoPertence(p) === 'DEVOLVIDO'"
                    class="co__estado co__estado--ok"
                  >
                    <i class="ph ph-check-circle" aria-hidden="true" />
                    {{ t('estadiaDoHotel.checkout.devolvido') }}
                  </span>
                  <span
                    v-else-if="estadoDoPertence(p) === 'NAO_DEVOLVIDO'"
                    class="co__estado co__estado--nao"
                  >
                    <i class="ph ph-x-circle" aria-hidden="true" />
                    {{ t('estadiaDoHotel.checkout.naoDevolvido', { obs: p.observacao ?? '' }) }}
                  </span>
                  <span v-else class="co__estado co__estado--pendente">
                    <i class="ph ph-circle-dashed" aria-hidden="true" />
                    {{ t('estadiaDoHotel.checkout.aConferir') }}
                  </span>
                </span>
                <span class="co__acoes">
                  <Button
                    type="button"
                    size="small"
                    icon="ph ph-check"
                    :severity="estadoDoPertence(p) === 'DEVOLVIDO' ? undefined : 'secondary'"
                    :outlined="estadoDoPertence(p) !== 'DEVOLVIDO'"
                    :label="t('estadiaDoHotel.checkout.devolvidoAcao')"
                    :aria-pressed="estadoDoPertence(p) === 'DEVOLVIDO'"
                    :disabled="salvando"
                    @click="conferir(h, p, true)"
                  />
                  <Button
                    type="button"
                    size="small"
                    icon="ph ph-x"
                    :severity="estadoDoPertence(p) === 'NAO_DEVOLVIDO' ? undefined : 'secondary'"
                    :outlined="estadoDoPertence(p) !== 'NAO_DEVOLVIDO'"
                    :label="t('estadiaDoHotel.checkout.naoDevolvidoAcao')"
                    :aria-pressed="estadoDoPertence(p) === 'NAO_DEVOLVIDO'"
                    :aria-expanded="perguntando === p.id"
                    :disabled="salvando"
                    @click="perguntarPorque(p)"
                  />
                </span>
                <div v-if="perguntando === p.id" class="co__porque">
                  <label class="eg__rotulo" :for="`co-porque-${p.id}`">{{
                    t('estadiaDoHotel.checkout.porQueNao')
                  }}</label>
                  <div class="co__porque-linha">
                    <InputText
                      :id="`co-porque-${p.id}`"
                      v-model="naoDevolvido[p.id]"
                      :maxlength="OBSERVACAO_DO_PERTENCE_MAX"
                      :disabled="salvando"
                      @keydown.enter.prevent="conferir(h, p, false)"
                    />
                    <Button
                      type="button"
                      icon="ph ph-check"
                      :label="t('estadiaDoHotel.checkout.salvarNaoDevolvido')"
                      :loading="Boolean(ocupado[p.id])"
                      @click="conferir(h, p, false)"
                    />
                  </div>
                  <small class="eg__dica">{{
                    t('estadiaDoHotel.checkout.observacaoDoPertence', {
                      min: OBSERVACAO_DO_PERTENCE_MIN,
                    })
                  }}</small>
                </div>
              </li>
            </ul>
          </div>

          <div class="eg__secao co__peso-bloco">
            <span class="eg__rotulo">
              {{ t('estadiaDoHotel.checkout.pesoSaidaRotulo') }}
              <span class="eg__opcional">{{
                t('estadiaDoHotel.checkout.entrouCom', {
                  kg: rotulos.numero(h.pesoEntradaKg, 2),
                })
              }}</span>
            </span>

            <div
              v-if="pesoRegistrado(h) && !corrigindoPeso[h.id]"
              class="co__pesado"
              :class="{ 'co__pesado--atencao': h.perdaRelevante }"
              data-peso-registrado
            >
              <i
                :class="h.perdaRelevante ? 'ph ph-warning-circle' : 'ph ph-check-circle'"
                aria-hidden="true"
              />
              <span>{{
                h.pesoSaidaKg !== null
                  ? pesado(h)
                  : t('estadiaDoHotel.checkout.semPesoRegistrado', { motivo: h.semPesoMotivo })
              }}</span>
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-pencil-simple"
                :label="t('estadiaDoHotel.checkout.corrigirPeso')"
                :disabled="salvando"
                @click="corrigirPeso(h)"
              />
            </div>

            <template v-else>
              <div class="co__peso" :data-campo-com-erro="faltaPeso[h.id] ? '' : undefined">
                <Textarea
                  v-if="semPeso[h.id]"
                  :id="`co-sem-peso-${h.id}`"
                  v-model="semPesoMotivo[h.id]"
                  rows="2"
                  auto-resize
                  :maxlength="SEM_PESO_MAX"
                  :placeholder="t('estadiaDoHotel.checkout.motivoSemPeso')"
                  :aria-label="t('estadiaDoHotel.checkout.motivoSemPeso')"
                  :invalid="Boolean(faltaPeso[h.id])"
                  :disabled="salvando"
                />
                <InputNumber
                  v-else
                  v-model="peso[h.id]"
                  :input-id="`co-peso-${h.id}`"
                  :min="PESO_MIN"
                  :max="PESO_MAX"
                  :max-fraction-digits="2"
                  :locale="rotulos.intl()"
                  suffix=" kg"
                  :aria-label="t('estadiaDoHotel.checkout.pesoSaidaRotulo')"
                  :invalid="Boolean(faltaPeso[h.id])"
                  :disabled="salvando"
                  @keydown.enter.prevent="pesar(h)"
                />
                <Button
                  type="button"
                  severity="secondary"
                  outlined
                  icon="ph ph-scales"
                  :label="t('estadiaDoHotel.checkout.registrarPeso')"
                  :loading="Boolean(ocupado[h.id])"
                  :disabled="salvando"
                  data-registrar-peso
                  @click="pesar(h)"
                />
              </div>
              <small v-if="faltaPeso[h.id]" class="eg__invalido" role="alert">
                <i class="ph ph-warning-circle co__icone" aria-hidden="true" />
                {{ faltaPeso[h.id] }}
              </small>
              <label class="co__chave">
                <ToggleSwitch v-model="semPeso[h.id]" :disabled="salvando" />
                <span>{{ t('estadiaDoHotel.checkout.naoDaParaPesar') }}</span>
              </label>
            </template>

            <div v-if="pesoFora[h.id]" class="co__fora" role="alert">
              <p class="eg__aviso">
                <i class="ph ph-warning" aria-hidden="true" />
                <span>{{ pesoFora[h.id] }}</span>
              </p>
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                :label="t('estadiaDoHotel.checkout.confirmarPeso')"
                :loading="Boolean(ocupado[h.id])"
                @click="pesar(h, true)"
              />
            </div>
          </div>
          <p v-if="erroDoAnimal[h.id]" class="eg__erro" role="alert">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ erroDoAnimal[h.id] }}</span>
          </p>
        </section>

        <section class="eg__grupo">
          <h3 class="eg__grupo-titulo">{{ t('estadiaDoHotel.checkout.quemRetira') }}</h3>
          <SelectButton
            v-model="forma"
            :options="opcoesDeForma"
            option-label="rotulo"
            option-value="valor"
            :allow-empty="false"
            :aria-label="t('estadiaDoHotel.checkout.quemRetira')"
            :disabled="salvando"
          />
          <div
            v-if="forma === 'AUTORIZADO'"
            class="eg__secao"
            :data-campo-com-erro="faltaAutorizado ? '' : undefined"
          >
            <Select
              v-model="autorizadoId"
              :options="opcoesDeAutorizado"
              option-label="rotulo"
              option-value="valor"
              :placeholder="t('estadiaDoHotel.checkout.escolhaDaLista')"
              :aria-label="t('estadiaDoHotel.checkout.daLista')"
              :invalid="faltaAutorizado"
              :disabled="salvando"
            />
            <small v-if="faltaAutorizado" class="eg__invalido" role="alert">
              <i class="ph ph-warning-circle co__icone" aria-hidden="true" />
              {{ t('estadiaDoHotel.checkout.faltaAutorizado') }}
            </small>
          </div>
          <template v-else>
            <div
              v-if="forma === 'OUTRA'"
              class="eg__secao"
              :data-campo-com-erro="faltaNome ? '' : undefined"
            >
              <label class="eg__rotulo" for="co-nome">{{
                t('estadiaDoHotel.checkout.nome')
              }}</label>
              <InputText id="co-nome" v-model="nome" :invalid="faltaNome" :disabled="salvando" />
              <small v-if="faltaNome" class="eg__invalido" role="alert">
                <i class="ph ph-warning-circle co__icone" aria-hidden="true" />
                {{ t('estadiaDoHotel.checkout.faltaNome') }}
              </small>
            </div>
            <div class="eg__linha">
              <div class="eg__secao">
                <label class="eg__rotulo" for="co-doc">{{
                  t('estadiaDoHotel.checkout.documento')
                }}</label>
                <Select
                  v-model="documentoTipo"
                  input-id="co-doc"
                  :options="opcoesDeDocumento"
                  option-label="rotulo"
                  option-value="valor"
                  :disabled="salvando"
                />
              </div>
              <div class="eg__secao" :data-campo-com-erro="faltaFinal ? '' : undefined">
                <label class="eg__rotulo" for="co-final">{{
                  t('estadiaDoHotel.checkout.final')
                }}</label>
                <InputText
                  id="co-final"
                  v-model="documentoFinal"
                  maxlength="4"
                  :invalid="faltaFinal"
                  :disabled="salvando"
                />
                <!-- O que falta mora embaixo do próprio campo; a dica do balcão fica na linha. -->
                <small v-if="faltaFinal" class="eg__invalido" role="alert">
                  <i class="ph ph-warning-circle co__icone" aria-hidden="true" />
                  {{ t('estadiaDoHotel.checkout.faltaFinal') }}
                </small>
              </div>
            </div>
            <small class="eg__dica">{{ t('estadiaDoHotel.checkout.finalDica') }}</small>
          </template>
        </section>

        <section v-if="veDinheiro && reserva.orcamento" class="eg__grupo">
          <h3 class="eg__grupo-titulo">{{ t('estadiaDoHotel.checkout.pagamento') }}</h3>
          <QuantoPagaAgora
            ref="quanto"
            v-model="agora"
            :total-centavos="reserva.orcamento.totalCentavos"
            :pago-centavos="reserva.pagoCentavos ?? 0"
            :status="reserva.status"
            opcional
            :tentou="tentou"
            :desligado="salvando"
            prefixo="co-pg"
          />
          <FormaDoPagamentoDoHotel
            v-if="pagamentoDoHotel.levaForma(entra)"
            ref="formaDoPagamento"
            v-model="escolha"
            :valor-centavos="entra"
            :tentou="tentou"
            :desligado="salvando"
            prefixo="co-pg"
          />
        </section>

        <section v-if="gestao" class="eg__grupo">
          <label class="co__chave">
            <ToggleSwitch v-model="informar" :disabled="salvando" />
            <span>{{ t('estadiaDoHotel.checkout.informar') }}</span>
          </label>
          <template v-if="informar">
            <div class="eg__secao" :data-campo-com-erro="faltaDia ? '' : undefined">
              <DatePicker
                v-model="saidaDia"
                inline
                :min-date="tresDiasAtras"
                :max-date="hoje"
                :aria-label="t('estadiaDoHotel.checkout.informar')"
                :disabled="salvando"
                :class="{ co__invalido: faltaDia }"
              />
              <small v-if="faltaDia" class="eg__invalido" role="alert">
                <i class="ph ph-warning-circle co__icone" aria-hidden="true" />
                {{ t('estadiaDoHotel.checkout.faltaDia') }}
              </small>
            </div>
            <div class="eg__linha">
              <div class="eg__secao" :data-campo-com-erro="faltaHora ? '' : undefined">
                <label class="eg__rotulo" for="co-hora">{{
                  t('estadiaDoHotel.checkout.hora')
                }}</label>
                <InputMask
                  id="co-hora"
                  v-model="saidaHora"
                  mask="99:99"
                  :invalid="faltaHora"
                  :disabled="salvando"
                />
                <small v-if="faltaHora" class="eg__invalido" role="alert">
                  <i class="ph ph-warning-circle co__icone" aria-hidden="true" />
                  {{ t('estadiaDoHotel.checkout.faltaHora') }}
                </small>
              </div>
            </div>
            <div class="eg__secao" :data-campo-com-erro="faltaMotivo ? '' : undefined">
              <label class="eg__rotulo" for="co-motivo">{{
                t('estadiaDoHotel.checkout.motivo')
              }}</label>
              <InputText
                id="co-motivo"
                v-model="saidaMotivo"
                :invalid="faltaMotivo"
                :disabled="salvando"
              />
              <small v-if="faltaMotivo" class="eg__invalido" role="alert">
                <i class="ph ph-warning-circle co__icone" aria-hidden="true" />
                {{ t('estadiaDoHotel.checkout.faltaMotivo') }}
              </small>
            </div>
          </template>
        </section>

        <p v-if="aviso" class="eg__aviso" role="status" data-pago-mudou>
          <i class="ph ph-arrows-clockwise" aria-hidden="true" />
          <span>{{ aviso }}</span>
        </p>
        <div v-if="erro || impedimentos.length" class="co__erro" data-erro-do-check-out>
          <p v-if="erro" class="eg__erro" role="alert">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ erro }}</span>
          </p>
          <ul v-if="impedimentos.length" class="co__impedimentos">
            <li v-for="i in impedimentos" :key="i">{{ i }}</li>
          </ul>
        </div>
      </template>
    </form>
    <template #pe>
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
        form="check-out"
        icon="ph ph-sign-out"
        :label="t('estadiaDoHotel.checkout.confirmar')"
        :loading="salvando"
        :disabled="carregando || !abertas.length"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.co__anuncio {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.co__esqueleto,
.co__esqueleto-animal {
  display: grid;
  gap: 14px;
}

.co__esqueleto-animal {
  padding-bottom: 16px;
  border-bottom: 1px solid var(--linha);
}

.co__esqueleto-linha {
  display: grid;
  align-items: center;
  gap: 10px;
  grid-template-columns: minmax(0, 1fr) auto;
}

.co__falhou {
  display: grid;
  justify-items: start;
  gap: 10px;
}

.co__animal {
  padding-bottom: 16px;
  border-bottom: 1px solid var(--linha);
}

.co__pertences {
  display: grid;
  gap: 6px;
}

.co__lista {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.co__pertence {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 10px 0;
}

.co__pertence + .co__pertence {
  border-top: 1px solid var(--linha-suave);
}

.co__obs {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.co__item {
  display: grid;
  min-width: 12rem;
  flex: 1 1 0;
  gap: 3px;
  font-size: 14px;
}

.co__estado {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  font-weight: 600;
}

.co__estado--ok {
  color: var(--ok-tinta);
}

.co__estado--nao {
  color: var(--tinta);
}

.co__estado--pendente {
  color: var(--atencao-tinta);
}

.co__acoes {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}

.co__porque {
  display: grid;
  flex: 1 0 100%;
  gap: 6px;
  padding: 12px;
  border-radius: 12px;
  background: var(--superficie-2);
}

.co__porque-linha {
  display: grid;
  align-items: center;
  gap: 8px;
  grid-template-columns: minmax(0, 1fr) auto;
}

.co__chave {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--tinta);
  font-size: 14px;
  cursor: pointer;
}

.co__peso-bloco {
  gap: 10px;
}

/* O campo do peso e o "Registrar" na mesma linha e na mesma altura. */
.co__peso {
  display: grid;
  align-items: stretch;
  gap: 10px;
  grid-template-columns: minmax(0, 1fr) auto;
}

.co__peso :deep(.p-inputnumber),
.co__peso :deep(.p-inputnumber-input) {
  width: 100%;
}

.co__peso > :deep(.p-button) {
  min-height: 44px;
}

.co__pesado {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  margin: 0;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--ok-fundo);
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.co__pesado > span {
  flex: 1 1 0;
  min-width: 10rem;
}

.co__pesado > i {
  color: var(--ok-tinta);
  font-size: 18px;
}

.co__pesado--atencao {
  background: var(--atencao-fundo);
}

.co__pesado--atencao > i {
  color: var(--atencao-tinta);
}

.co__fora {
  display: grid;
  justify-items: start;
  gap: 8px;
}

.co__invalido :deep(.p-datepicker-panel),
.co__invalido:deep(.p-datepicker-panel) {
  border-color: var(--risco-tinta);
  box-shadow: 0 0 0 1px var(--risco-tinta);
}

.co__icone {
  margin-inline-end: 4px;
  vertical-align: -2px;
}

.co__erro {
  display: grid;
  gap: 6px;
}

.co__impedimentos {
  margin: 0;
  padding-inline-start: 22px;
  color: var(--tinta);
  font-size: 13.5px;
}
</style>
