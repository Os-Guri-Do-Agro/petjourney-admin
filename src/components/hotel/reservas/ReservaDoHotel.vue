<script setup lang="ts">
/**
 * O detalhe da reserva pela API (E7-02, guia e7 15, 16 e 29 a 31): a estadia (quem, onde, quando,
 * serviços, observação, a política congelada na venda), os valores e o livro de pagamentos (só
 * quem vê dinheiro), a documentação por animal, quem pode buscar (só `hotel.checkout`) e o
 * responsável (só `paciente.ler`, com o telefone em texto: a casa liga pelo telefone dela).
 *
 * Lido de cima para baixo (teste do Luís, 10/12/2026: o detalhe estava "super bagunçado"):
 *
 * 1. no alto, uma ação em destaque, a que o estado pede (registrar o pagamento da pendente, o
 *    check-in da confirmada, o check-out de quem está na casa); as outras em apoio;
 * 2. a primeira caixa é o "agora": o estado em uma frase e o que falta, cada coisa com o caminho;
 * 3. depois a estadia, a documentação e, ao lado nas telas largas, os valores e quem pode buscar.
 *
 * Toda ação responde na hora: o que a API devolve já entra na tela (o estado, o pago, a versão), e
 * o aviso de feito chega junto com os botões do alto já trocados (nenhum rótulo velho fica na tela).
 * A leitura completa vem em seguida, com a barra de "atualizando" sobre o conteúdo; os botões do
 * alto seguem ativos, porque o estado que eles pedem já é o novo.
 *
 * "Conta" (PJ-X74AAK, `caixa.operar`): a conta da reserva no financeiro, com as diárias, os
 * serviços, o pago e as pendências (o sinal da reserva cancelada se decide ali).
 */
import Button from 'primevue/button'
import { useToast } from 'primevue/usetoast'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import ContaDaOrigemGaveta from '@/components/financeiro/ContaDaOrigemGaveta.vue'
import CheckInGaveta from '@/components/hotel/estadia/CheckInGaveta.vue'
import CheckOutGaveta from '@/components/hotel/estadia/CheckOutGaveta.vue'
import MudarDeBaiaGaveta from '@/components/hotel/estadia/MudarDeBaiaGaveta.vue'
import RespostasDoPedido from '@/components/hotel/questionario/RespostasDoPedido.vue'
import UiAtualizando from '@/components/ui/UiAtualizando.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { lerCasa, type CasaDoHotel } from '@/service/parceiro/hotel-casa-service'
import type { RespostaDoPedido } from '@/service/parceiro/hotel-questionario-service'
import type { AceiteDosTermos } from '@/service/parceiro/hotel-termos-service'
import {
  anularEstadiaPublicada,
  lerEstadia,
  MOTIVO_DA_ANULACAO_MAX,
  MOTIVO_DA_ANULACAO_MIN,
  type Hospedagem,
} from '@/service/parceiro/hotel-estadia-service'
import {
  AUTORIZADOS_MAX,
  lerReserva,
  marcarNaoCompareceu,
  type ItemDaAdmissao,
  type Reserva,
  type ReservaDetalhe,
} from '@/service/parceiro/hotel-reservas-service'
import { telefoneNaTela } from '@/service/parceiro/pacientes-service'

import AdmissaoDaReserva from './AdmissaoDaReserva.vue'
import AutorizadosGaveta from './AutorizadosGaveta.vue'
import CancelarReservaGaveta from './CancelarReservaGaveta.vue'
import ConfirmarPagamentoGaveta from './ConfirmarPagamentoGaveta.vue'
import EditarReservaGaveta from './EditarReservaGaveta.vue'
import EstadiaDaReserva from './EstadiaDaReserva.vue'
import MotivoGaveta from './MotivoGaveta.vue'
import { acaoPrincipal, diasEntre, hojeNaCasa } from './situacao-da-reserva'
import SituacaoDaReserva from './SituacaoDaReserva.vue'
import { useRotulosDasReservas } from './useRotulosDasReservas'
import ValoresDaReserva from './ValoresDaReserva.vue'
import '@/components/hotel/casa/casa.css'

const props = defineProps<{ reservaId: string }>()

const { t } = useI18n()
const toast = useToast()
const rotulos = useRotulosDasReservas()
const { store, parceiroQuery } = useParceiroPortal()

const reserva = ref<ReservaDetalhe | null>(null)

/**
 * O que o responsável respondeu às perguntas da casa e a versão dos termos que aceitou no pedido
 * (B2 e B3): a API copia do pedido para a reserva quando a casa aceita. Reserva do balcão, ou API
 * que ainda não manda as chaves: nada, e a seção some.
 */
const daVenda = computed(() => {
  const r = reserva.value as
    | (ReservaDetalhe & { respostas?: RespostaDoPedido[] | null; termos?: AceiteDosTermos | null })
    | null
  const respostas = r?.respostas ?? []
  const termos = r?.termos ?? null
  return respostas.length || termos ? { respostas, termos } : null
})
const hospedagens = ref<Hospedagem[]>([])
const casa = ref<CasaDoHotel | null>(null)
/** A primeira leitura, sem nada na tela. */
const carregando = ref(false)
/** A releitura depois de uma ação, com a reserva já na tela. */
const atualizando = ref(false)
const erro = ref('')

/*
 * Cada leitura leva um número: a que chega depois de outra mais nova (duas ações seguidas, a troca
 * de reserva) é descartada, e a reserva e as estadias entram juntas, nunca uma velha e outra nova.
 */
let leitura = 0
async function carregar() {
  const minha = ++leitura
  if (reserva.value) atualizando.value = true
  else carregando.value = true
  erro.value = ''
  try {
    const lida = await lerReserva(props.reservaId, parceiroQuery())
    const estadias = ['HOSPEDADO', 'ENCERRADA'].includes(lida.status)
      ? ((await lerEstadia(props.reservaId, parceiroQuery()).catch(() => null))?.hospedagens ?? [])
      : []
    if (minha !== leitura) return
    reserva.value = lida
    hospedagens.value = estadias
    void lerACasa()
  } catch (err) {
    if (minha !== leitura) return
    const mensagem = lerErroDoCadastro(err, t('reservasDoHotel.detalhe.erro')).mensagem
    if (reserva.value) toast.add({ severity: 'error', summary: mensagem, life: 6000 })
    else erro.value = mensagem
  } finally {
    if (minha === leitura) {
      carregando.value = false
      atualizando.value = false
    }
  }
}

/*
 * A casa (o "Editar" depende dela): se a leitura falhou, a próxima leitura da reserva tenta de novo,
 * em vez de o botão sumir até a página ser recarregada.
 */
let lendoACasa = false
async function lerACasa() {
  if (casa.value || lendoACasa) return
  lendoACasa = true
  casa.value = await lerCasa(parceiroQuery()).catch(() => null)
  lendoACasa = false
}

onMounted(() => {
  void carregar()
  void lerACasa()
})
watch(
  () => props.reservaId,
  () => {
    reserva.value = null
    hospedagens.value = []
    void carregar()
  },
)

/* O "agora" e as frases de tempo ("entra amanhã", "há 2 h") andam sozinhos a cada minuto. */
const agora = ref(Date.now())
const relogio = window.setInterval(() => (agora.value = Date.now()), 60_000)
onBeforeUnmount(() => window.clearInterval(relogio))
const hoje = computed(() =>
  reserva.value ? hojeNaCasa(reserva.value.entradaPrevista, new Date(agora.value)) : '',
)
/** O "não compareceu" vale a partir do fim do dia da entrada na casa (a API recusa antes). */
const faltaLiberada = computed(
  () =>
    Boolean(reserva.value && hoje.value) &&
    diasEntre(hoje.value, reserva.value!.entradaPrevista) < 0,
)

const escreve = computed(() => Boolean(store.modulo('HOTEL')?.podeEscrever))
const podeReservar = computed(() => escreve.value && store.temPermissao('hotel.reserva'))
const podePagamento = computed(() => escreve.value && store.temPermissao('hotel.valores'))
const gestao = computed(() => store.temPermissao('estabelecimento.editar'))
const podeCheckIn = computed(
  () =>
    escreve.value && store.temPermissao('hotel.checkin') && reserva.value?.status === 'CONFIRMADA',
)
const podeCheckOut = computed(
  () =>
    escreve.value && store.temPermissao('hotel.checkout') && reserva.value?.status === 'HOSPEDADO',
)
const podeMudarBaia = computed(
  () =>
    escreve.value && store.temPermissao('hotel.rotina') && reserva.value?.status === 'HOSPEDADO',
)
const podeAnular = computed(
  () => escreve.value && gestao.value && reserva.value?.status === 'ENCERRADA',
)

/*
 * A conta da reserva (PJ-X74AAK): quem opera o caixa. A pendente não tem conta (ela nasce na
 * confirmação), então o botão só aparece depois de confirmada, inclusive na cancelada com sinal.
 */
const podeVerConta = computed(
  () =>
    store.temPermissao('caixa.operar') &&
    Boolean(reserva.value) &&
    reserva.value!.status !== 'PENDENTE',
)
const contaAberta = ref(false)
const SETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000
/** Encerrada há mais de 7 dias e sem conta: "Abrir conta" refaz (guia, `?refazer=true`). */
const encerradaHaMaisDe7Dias = computed(() => {
  const encerradaEm = reserva.value?.encerradaEm
  return (
    reserva.value?.status === 'ENCERRADA' &&
    Boolean(encerradaEm) &&
    Date.now() - Date.parse(encerradaEm!) > SETE_DIAS_MS
  )
})

const viva = computed(() => ['PENDENTE', 'CONFIRMADA'].includes(reserva.value?.status ?? ''))
const editavel = computed(() =>
  ['PENDENTE', 'CONFIRMADA', 'HOSPEDADO'].includes(reserva.value?.status ?? ''),
)
const podeRegistrarPagamento = computed(
  () => podePagamento.value && editavel.value && Boolean(reserva.value?.orcamento),
)

/** A ação em destaque no alto: uma só, a que o estado pede. */
const principal = computed(() =>
  reserva.value
    ? acaoPrincipal(reserva.value, {
        pagamento: podeRegistrarPagamento.value,
        checkIn: podeCheckIn.value,
        checkOut: podeCheckOut.value,
      })
    : null,
)

/** "Thor e Mel", com o "e" do idioma da casa. */
const titulo = computed(() =>
  reserva.value
    ? new Intl.ListFormat(rotulos.intl(), { type: 'conjunction' }).format(
        reserva.value.animais.map((a) => a.nome),
      )
    : t('reservasDoHotel.titulo'),
)
const resumo = computed(() =>
  reserva.value
    ? [
        rotulos.periodo(reserva.value.entradaPrevista, reserva.value.saidaPrevista),
        reserva.value.acomodacao.nome,
      ].join(' · ')
    : '',
)

/* ----------------------------------------------------------------------------- ações */

const pagamentoAberto = ref(false)
const editarAberto = ref(false)
const cancelarAberto = ref(false)
const autorizadosAberto = ref(false)
const checkInAberto = ref(false)
const checkOutAberto = ref(false)
const baiaAberta = ref(false)
const anularAberto = ref(false)
const marcando = ref(false)
const confirmandoFalta = ref(false)

/**
 * A ação deu certo: o que a API devolveu entra na tela agora (o estado, o pago, o saldo), o aviso
 * sai e a reserva é relida inteira por trás.
 */
function feito(texto: string, novo?: Partial<Reserva>) {
  if (novo && reserva.value) reserva.value = { ...reserva.value, ...novo }
  if (texto) toast.add({ severity: 'success', summary: texto, life: 4000 })
  void carregar()
}

/** A reserva inteira que a API devolveu (o aceite e a recusa do envio do responsável). */
function trocar(nova: ReservaDetalhe, texto: string) {
  leitura += 1
  atualizando.value = false
  reserva.value = nova
  if (texto) toast.add({ severity: 'success', summary: texto, life: 4000 })
}

async function naoCompareceu() {
  if (!reserva.value) return
  marcando.value = true
  try {
    const marcada = await marcarNaoCompareceu(reserva.value.id, parceiroQuery())
    confirmandoFalta.value = false
    feito(t('reservasDoHotel.detalhe.naoCompareceuFeito'), marcada)
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem,
      life: 6000,
    })
  } finally {
    marcando.value = false
  }
}

const reduzido = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** A linha "o animal não chegou?" do agora leva à pergunta no pé da estadia. */
async function perguntarFalta() {
  confirmandoFalta.value = true
  await nextTick()
  document
    .getElementById('rd-falta')
    ?.scrollIntoView?.({ block: 'center', behavior: reduzido() ? 'auto' : 'smooth' })
}

const admissao = ref<InstanceType<typeof AdmissaoDaReserva> | null>(null)
function registrarComprovante(pacienteId: string, item: ItemDaAdmissao) {
  admissao.value?.registrar(pacienteId, item)
}
function conferirEnvio(pacienteId: string, item: ItemDaAdmissao) {
  admissao.value?.irPara(pacienteId, item.kind)
}
</script>

<template>
  <UiPagina
    :titulo="titulo"
    :resumo="resumo"
    icone="ph ph-calendar-check"
    :carregando="carregando && !reserva"
    :erro="reserva ? '' : erro"
    @tentar-de-novo="carregar"
  >
    <template #voltar>
      <RouterLink to="/hotel/reservas">
        <i class="ph ph-arrow-left" aria-hidden="true" />
        {{ t('reservasDoHotel.titulo') }}
      </RouterLink>
    </template>

    <!--
      As ações do alto: o apoio primeiro e a principal na ponta. Cancelar fica longe da principal.
      Elas seguem ativas enquanto a reserva é relida: o estado que a ação devolveu já está na tela.
    -->
    <template v-if="reserva" #acoes>
      <Button
        v-if="podeAnular"
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-prohibit"
        :label="t('estadiaDoHotel.anular.acao')"
        @click="anularAberto = true"
      />
      <Button
        v-if="podeReservar && viva"
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-calendar-x"
        :label="t('reservasDoHotel.cancelar.acao')"
        @click="cancelarAberto = true"
      />
      <Button
        v-if="podeReservar && editavel && casa"
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-pencil-simple"
        :label="t('reservasDoHotel.editar.acao')"
        @click="editarAberto = true"
      />
      <Button
        v-if="podeMudarBaia"
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-arrows-left-right"
        :label="t('estadiaDoHotel.baia.titulo')"
        @click="baiaAberta = true"
      />
      <Button
        v-if="podeVerConta && !reserva.orcamento"
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-receipt"
        :label="t('financeiro.contaDaOrigem.botao')"
        data-botao-conta
        @click="contaAberta = true"
      />
      <Button
        v-if="podeRegistrarPagamento"
        type="button"
        icon="ph ph-money"
        :severity="principal === 'PAGAMENTO' ? undefined : 'secondary'"
        :outlined="principal !== 'PAGAMENTO'"
        :label="t('reservasDoHotel.pagamento.titulo')"
        data-registrar-pagamento
        @click="pagamentoAberto = true"
      />
      <Button
        v-if="principal === 'CHECKIN'"
        type="button"
        icon="ph ph-sign-in"
        :label="t('estadiaDoHotel.checkin.titulo')"
        @click="checkInAberto = true"
      />
      <Button
        v-if="principal === 'CHECKOUT'"
        type="button"
        icon="ph ph-sign-out"
        :label="t('estadiaDoHotel.checkout.titulo')"
        @click="checkOutAberto = true"
      />
    </template>

    <UiAtualizando v-if="reserva" :ativo="atualizando">
      <div class="rd-area">
        <div class="rd">
          <div class="rd__principal">
            <SituacaoDaReserva
              :reserva="reserva"
              :hoje="hoje"
              :agora-ms="agora"
              :principal="principal"
              :pode-pagamento="podeRegistrarPagamento"
              :pode-mexer="podeReservar && editavel"
              :pode-marcar-falta="podeReservar && viva"
              @registrar-comprovante="registrarComprovante"
              @conferir="conferirEnvio"
              @nao-compareceu="perguntarFalta"
              @registrar-pagamento="pagamentoAberto = true"
            />

            <EstadiaDaReserva
              v-model:confirmando="confirmandoFalta"
              :reserva="reserva"
              :hospedagens="hospedagens"
              :pode-editar="podeReservar && editavel && Boolean(casa)"
              :pode-marcar-falta="podeReservar && viva"
              :falta-liberada="faltaLiberada"
              :marcando="marcando"
              @editar="editarAberto = true"
              @nao-compareceu="naoCompareceu"
            />

            <!--
              O que o responsável respondeu e aceitou no pedido, logo depois de "A estadia" e antes
              da documentação: é lido no balcão antes do check-in.
            -->
            <section v-if="daVenda" class="ui-folha ui-cartao" aria-labelledby="rd-venda-titulo">
              <header class="ui-cartao__cabeca">
                <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-chat-text" /></span>
                <span class="ui-cartao__titulos">
                  <h2 id="rd-venda-titulo" class="ui-cartao__titulo">
                    {{ t('reservasDoHotel.detalhe.respostasDaVenda') }}
                  </h2>
                </span>
              </header>
              <RespostasDoPedido :respostas="daVenda.respostas" :termos="daVenda.termos" />
            </section>

            <!-- A documentação é para entrar: a reserva que não terá entrada não a mostra. -->
            <AdmissaoDaReserva
              v-if="!['CANCELADA', 'NAO_COMPARECEU'].includes(reserva.status)"
              ref="admissao"
              :reserva="reserva"
              :pode-mexer="podeReservar && editavel"
              :gestao="gestao"
              :agora-ms="agora"
              @mudou="carregar"
              @atualizada="trocar"
            />
          </div>

          <div class="rd__lado">
            <ValoresDaReserva
              v-if="reserva.orcamento"
              :reserva="reserva"
              :principal="principal"
              :pode-pagamento="podeRegistrarPagamento"
              :pode-ver-conta="podeVerConta"
              @registrar-pagamento="pagamentoAberto = true"
              @abrir-conta="contaAberta = true"
            />

            <!--
              Quem pode buscar: só quem faz a saída vê. Na reserva que já terminou, só se havia
              alguém na lista (o convite para acrescentar não vale mais).
            -->
            <section
              v-if="reserva.autorizados && (editavel || reserva.autorizados.length)"
              class="ui-folha ui-cartao"
              aria-labelledby="rd-autorizados"
              data-quem-pode-buscar
            >
              <header class="ui-cartao__cabeca">
                <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-users" /></span>
                <span class="ui-cartao__titulos">
                  <h2 id="rd-autorizados" class="ui-cartao__titulo">
                    {{ t('reservasDoHotel.autorizados.titulo') }}
                  </h2>
                </span>
                <Button
                  v-if="podeReservar && editavel && reserva.autorizados.length"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-pencil-simple"
                  :label="t('reservasDoHotel.autorizados.editar')"
                  @click="autorizadosAberto = true"
                />
              </header>
              <div v-if="!reserva.autorizados.length" class="rd__vazio">
                <span class="ui-ladrilho ui-ladrilho--p ui-ladrilho--neutro" aria-hidden="true">
                  <i class="ph ph-user-plus" />
                </span>
                <span class="rd__vazio-texto">
                  <strong>{{
                    t('reservasDoHotel.autorizados.vazioTitulo', { nomes: titulo })
                  }}</strong>
                  <span>{{
                    t('reservasDoHotel.autorizados.vazioDica', { max: AUTORIZADOS_MAX })
                  }}</span>
                </span>
                <Button
                  v-if="podeReservar && editavel"
                  type="button"
                  size="small"
                  icon="ph ph-plus"
                  :label="t('reservasDoHotel.autorizados.acrescentar')"
                  data-acrescentar-autorizado
                  @click="autorizadosAberto = true"
                />
              </div>
              <ul v-else class="ui-lista">
                <li v-for="a in reserva.autorizados" :key="a.id" class="ui-linha">
                  <span class="ui-linha__texto">
                    <strong class="ui-linha__titulo">{{ a.nome }}</strong>
                    <span class="ui-linha__meta">{{
                      [
                        a.relacao ?? '',
                        a.telefone ? telefoneNaTela(a.telefone) : '',
                        a.documento
                          ? t('reservasDoHotel.autorizados.final', { final: a.documento })
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    }}</span>
                  </span>
                </li>
              </ul>
            </section>
          </div>
        </div>
      </div>
    </UiAtualizando>

    <template v-if="reserva">
      <ConfirmarPagamentoGaveta
        v-model:visible="pagamentoAberto"
        :reserva="reserva"
        :pode-abrir-conta="podeVerConta"
        @registrado="feito"
        @alterada="carregar"
        @abrir-conta="contaAberta = true"
      />
      <CancelarReservaGaveta
        v-model:visible="cancelarAberto"
        :reserva="reserva"
        @cancelada="feito"
      />
      <EditarReservaGaveta
        v-if="casa"
        v-model:visible="editarAberto"
        :reserva="reserva"
        :casa="casa"
        @salvo="feito"
        @alterado="carregar"
      />
      <AutorizadosGaveta
        v-model:visible="autorizadosAberto"
        :reserva="reserva"
        @salvo="feito(t('reservasDoHotel.autorizados.salvos'))"
      />
      <CheckInGaveta
        v-model:visible="checkInAberto"
        :reserva="reserva"
        @feito="(texto: string) => feito(texto, { status: 'HOSPEDADO' })"
      />
      <CheckOutGaveta
        v-model:visible="checkOutAberto"
        :reserva="reserva"
        @feito="(texto: string) => feito(texto, { status: 'ENCERRADA' })"
        @alterada="carregar"
      />
      <MudarDeBaiaGaveta v-model:visible="baiaAberta" :reserva="reserva" @feito="feito" />
      <MotivoGaveta
        v-model:visible="anularAberto"
        :titulo="t('estadiaDoHotel.anular.titulo')"
        icone="ph ph-prohibit"
        :dica="t('estadiaDoHotel.anular.dica')"
        :rotulo="t('reservasDoHotel.admissao.motivo')"
        :confirmar="t('estadiaDoHotel.anular.acao')"
        :min="MOTIVO_DA_ANULACAO_MIN"
        :max="MOTIVO_DA_ANULACAO_MAX"
        :acao="(motivo) => anularEstadiaPublicada(reserva!.id, motivo, parceiroQuery())"
        @feito="feito(t('estadiaDoHotel.anular.feito'))"
      />
      <ContaDaOrigemGaveta
        v-if="podeVerConta"
        v-model:visible="contaAberta"
        :reserva-id="reserva.id"
        :refazer-sem-conta="encerradaHaMaisDe7Dias"
        :sem-nova-conta="['CANCELADA', 'NAO_COMPARECEU'].includes(reserva.status)"
        @mudou="carregar"
      />
    </template>
  </UiPagina>
</template>

<style scoped>
/*
 * Uma coluna até ~1.000 px de área; nas telas largas, a estadia e a documentação à esquerda e os
 * valores e quem pode buscar à direita, como o resumo de um pedido. A medida é a da área (não a da
 * janela): com a gaveta aberta empurrando a tela, volta a uma coluna.
 */
.rd-area {
  container: detalhe-da-reserva / inline-size;
}

.rd {
  display: grid;
  gap: 20px;
}

.rd__principal,
.rd__lado {
  display: grid;
  min-width: 0;
  align-content: start;
  gap: 20px;
}

@container detalhe-da-reserva (min-width: 1000px) {
  .rd {
    align-items: start;
    grid-template-columns: minmax(0, 1fr) minmax(330px, 400px);
  }
}

.rd__vazio {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
  padding: 14px 10px 2px;
}

.rd__vazio-texto {
  display: grid;
  min-width: 12rem;
  flex: 1 1 0;
  gap: 2px;
  color: var(--tinta-2);
  font-size: 13.5px;
  line-height: 1.45;
}

.rd__vazio-texto strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 650;
}
</style>
