<script setup lang="ts">
/**
 * Editar a reserva (E7-02a, guia e7 16): datas, horas, acomodação, serviços e observação, com a
 * `versao` que a tela abriu e só o que mudou. Mudar datas, baia ou serviços recalcula (o serviço
 * que já estava fica com o preço da venda): antes de salvar, a simulação com `reservaId` mostra a
 * diferença. Com o hóspede na casa só a saída, os serviços e a observação mudam (a troca de baia
 * do hospedado é outra rota). Se outra pessoa salvou no meio (`RESERVA_ALTERADA`), a tela relê.
 *
 * Teste do Luís, 10/12/2026, no mesmo desenho da Nova reserva: o período com um toque só vale um
 * dia (`PeriodoDaGaveta`), o serviço com a quantidade em passos (`LinhaDoServico`), o erro de salvar
 * num aviso (toast) no pé da gaveta e um aviso só dentro dela, e "Salvar" bloqueado quando a
 * simulação já diz que não dá.
 */
import Button from 'primevue/button'
import InputMask from 'primevue/inputmask'
import Select from 'primevue/select'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import type { CasaDoHotel, KindDeServico } from '@/service/parceiro/hotel-casa-service'
import {
  editarReserva,
  lerMapa,
  OBSERVACAO_MAX,
  SERVICOS_MAX,
  simularReserva,
  type ReservaDetalhe,
  type Simulacao,
  type VagaDoMapa,
} from '@/service/parceiro/hotel-reservas-service'

import LinhaDoServico, { type OpcaoDeServico } from './LinhaDoServico.vue'
import PeriodoDaGaveta from './PeriodoDaGaveta.vue'
import { datasDoPeriodo, horasDoDiaServem } from './periodo-da-reserva'
import { useRotulosDasReservas } from './useRotulosDasReservas'

const props = defineProps<{ reserva: ReservaDetalhe; casa: CasaDoHotel }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ salvo: [recado: string]; alterado: [] }>()

/** Os erros de salvar que são da acomodação: o aviso deles fica no campo dela, não no período. */
const ERROS_DA_ACOMODACAO = new Set([
  'ACOMODACAO_INCOMPATIVEL',
  'ACOMODACAO_INATIVA',
  'ACOMODACAO_OCUPADA_NO_PERIODO',
])

const { t } = useI18n()
const toast = useToast()
const rotulos = useRotulosDasReservas()
const { store, parceiroQuery } = useParceiroPortal()
const veDinheiro = computed(() => store.temPermissao('hotel.valores'))

const hospedado = computed(() => props.reserva.status === 'HOSPEDADO')
/** "Thor" ou "Thor e Mel": os animais da reserva, o principal primeiro. */
const nomes = computed(() =>
  [...props.reserva.animais]
    .sort((a, b) => (a.papel === b.papel ? 0 : a.papel === 'PRINCIPAL' ? -1 : 1))
    .map((a) => a.nome)
    .join(' e '),
)

const deData = (iso: string) => {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(a!, m! - 1, d!)
}

type ServicoNaGaveta = { servico: KindDeServico | null; quantidade: number | null }

const periodo = ref<Date[] | null>(null)
const entradaHora = ref('')
const saidaHora = ref('')
const acomodacaoId = ref<string | null>(null)
const servicos = ref<ServicoNaGaveta[]>([])
const observacao = ref('')
const vagas = ref<VagaDoMapa[]>([])
const carregandoMapa = ref(false)
const simulacao = ref<Simulacao | null>(null)
const simulando = ref(false)
const erroDaSimulacao = ref('')
const salvando = ref(false)
/** A recusa da API ao salvar: o aviso dela mora num lugar só (o período ou a acomodação). */
const erroAoSalvar = ref<{ mensagem: string; daAcomodacao: boolean } | null>(null)

const original = computed(() => ({
  entradaData: props.reserva.entradaPrevista.slice(0, 10),
  entradaHora: props.reserva.entradaPrevista.slice(11, 16),
  saidaData: props.reserva.saidaPrevista.slice(0, 10),
  saidaHora: props.reserva.saidaPrevista.slice(11, 16),
  acomodacaoId: props.reserva.acomodacaoId,
  servicos: JSON.stringify(
    props.reserva.servicos.map((s) => ({ servico: s.servico, quantidade: s.quantidade })),
  ),
  observacao: props.reserva.observacao ?? '',
}))

watch(aberta, (agora) => {
  if (!agora) return
  periodo.value = [deData(props.reserva.entradaPrevista), deData(props.reserva.saidaPrevista)]
  entradaHora.value = original.value.entradaHora
  saidaHora.value = original.value.saidaHora
  acomodacaoId.value = props.reserva.acomodacaoId
  servicos.value = props.reserva.servicos.map((s) => ({
    servico: s.servico,
    quantidade: s.quantidade,
  }))
  observacao.value = props.reserva.observacao ?? ''
  simulacao.value = null
  erroDaSimulacao.value = ''
  erroAoSalvar.value = null
})

/** Um toque só no calendário: a reserva fica de um dia (teste do Luís, 10/12/2026). */
const datas = computed(() => datasDoPeriodo(periodo.value, 'MESMO_DIA'))
const entradaData = computed(() => datas.value?.entrada ?? null)
const saidaData = computed(() => datas.value?.saida ?? null)
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/
const horaOk = (valor: string) => HORA.test(valor)
const horasDoDiaOk = computed(() =>
  horasDoDiaServem(datas.value, entradaHora.value, saidaHora.value, props.casa.politica),
)

/* O mapa do período novo; a baia desta reserva continua escolhível. */
let rodadaDoMapa = 0
watch(
  () => (aberta.value && !hospedado.value ? [entradaData.value, saidaData.value] : null),
  async (par) => {
    const minha = ++rodadaDoMapa
    if (!par || !par[0] || !par[1]) {
      carregandoMapa.value = false
      return
    }
    carregandoMapa.value = true
    try {
      const mapa = await lerMapa(
        {
          entradaData: par[0],
          saidaData: par[1],
          pacienteId: props.reserva.pacienteId,
          ocupantes: props.reserva.acompanhantePacienteId ? 2 : 1,
        },
        parceiroQuery(),
      )
      if (minha === rodadaDoMapa) vagas.value = mapa.vagas
    } catch {
      if (minha === rodadaDoMapa) vagas.value = []
    } finally {
      if (minha === rodadaDoMapa) carregandoMapa.value = false
    }
  },
)

const nomeDoBloco = computed(() => new Map(props.casa.blocos.map((b) => [b.id, b.nome])))
/** A acomodação do catálogo: o limite dela explica por que não serve ("Porte até Pequeno"). */
const daCasa = computed(() => new Map(props.casa.acomodacoes.map((a) => [a.id, a])))
const opcoesDeVaga = computed(() => {
  const grupos = new Map<
    string,
    { rotulo: string; itens: { valor: string; rotulo: string; impedida: boolean }[] }
  >()
  const lista = vagas.value.length
    ? vagas.value
    : [
        {
          acomodacaoId: props.reserva.acomodacaoId,
          nome: props.reserva.acomodacao.nome,
          blocoId: '',
          impedimentos: [],
        } as unknown as VagaDoMapa,
      ]
  for (const v of lista) {
    const minha = v.acomodacaoId === props.reserva.acomodacaoId
    const impedida = !minha && v.impedimentos.length > 0
    const grupo = grupos.get(v.blocoId) ?? {
      rotulo: nomeDoBloco.value.get(v.blocoId) ?? props.reserva.acomodacao.blocoNome,
      itens: [],
    }
    grupo.itens.push({
      valor: v.acomodacaoId,
      rotulo: impedida
        ? `${v.nome} · ${rotulos.porQueNaoServe(v.impedimentos, daCasa.value.get(v.acomodacaoId)).join(' · ')}`
        : v.nome,
      impedida,
    })
    grupos.set(v.blocoId, grupo)
  }
  return [...grupos.values()]
})

/* Os serviços: os ativos e os que a reserva já tinha (mesmo desligados depois). */
const vendidos = computed(() =>
  props.casa.servicos.filter(
    (s) => s.ativo || props.reserva.servicos.some((r) => r.servico === s.kind),
  ),
)
function opcoesDaLinha(indice: number): OpcaoDeServico[] {
  const usados = new Set(servicos.value.filter((_, i) => i !== indice).map((s) => s.servico))
  return vendidos.value.map((s) => ({
    valor: s.kind,
    rotulo: rotulos.servico(s.kind),
    usado: usados.has(s.kind),
  }))
}
const cabeMaisUm = computed(
  () => servicos.value.length < SERVICOS_MAX && servicos.value.length < vendidos.value.length,
)
const servicosDoCorpo = computed(() =>
  servicos.value
    .filter((s) => s.servico && s.quantidade)
    .map((s) => ({ servico: s.servico!, quantidade: s.quantidade! })),
)

/** Só o que mudou, com a versão aberta. */
const mudancas = computed(() => {
  if (
    !entradaData.value ||
    !saidaData.value ||
    !horaOk(entradaHora.value) ||
    !horaOk(saidaHora.value) ||
    !horasDoDiaOk.value
  )
    return null
  const o = original.value
  return {
    ...(!hospedado.value && entradaData.value !== o.entradaData
      ? { entradaData: entradaData.value }
      : {}),
    ...(!hospedado.value && entradaHora.value !== o.entradaHora
      ? { entradaHora: entradaHora.value }
      : {}),
    ...(saidaData.value !== o.saidaData ? { saidaData: saidaData.value } : {}),
    ...(saidaHora.value !== o.saidaHora ? { saidaHora: saidaHora.value } : {}),
    ...(!hospedado.value && acomodacaoId.value && acomodacaoId.value !== o.acomodacaoId
      ? { acomodacaoId: acomodacaoId.value }
      : {}),
    ...(JSON.stringify(servicosDoCorpo.value) !== o.servicos
      ? { servicos: servicosDoCorpo.value }
      : {}),
    ...(observacao.value.trim() !== o.observacao
      ? { observacao: observacao.value.trim() || null }
      : {}),
  }
})
const mudouPreco = computed(() =>
  Boolean(mudancas.value && Object.keys(mudancas.value).some((k) => k !== 'observacao')),
)

/* A diferença antes de salvar: a simulação da edição. */
let espera: ReturnType<typeof setTimeout> | null = null
let rodada = 0
watch(
  () => (aberta.value && mudouPreco.value ? JSON.stringify(mudancas.value) : null),
  (chave) => {
    if (espera) clearTimeout(espera)
    simulacao.value = null
    erroDaSimulacao.value = ''
    erroAoSalvar.value = null
    rodada++
    const pronta = Boolean(chave && entradaData.value && saidaData.value && acomodacaoId.value)
    simulando.value = pronta
    if (!pronta) return
    espera = setTimeout(async () => {
      const minha = ++rodada
      try {
        const resposta = await simularReserva(
          {
            reservaId: props.reserva.id,
            pacienteId: props.reserva.pacienteId,
            ...(props.reserva.acompanhantePacienteId
              ? { acompanhantePacienteId: props.reserva.acompanhantePacienteId }
              : {}),
            acomodacaoId: acomodacaoId.value!,
            entradaData: entradaData.value!,
            saidaData: saidaData.value!,
            entradaHora: entradaHora.value,
            saidaHora: saidaHora.value,
            servicos: servicosDoCorpo.value,
          },
          parceiroQuery(),
        )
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

/** A simulação já diz que não dá: o animal tem outra reserva no período ou a baia não serve. */
const ocupado = computed(() => Boolean(simulacao.value?.petJaHospedado))
const indisponivel = computed(() =>
  Boolean(simulacao.value && !simulacao.value.petJaHospedado && !simulacao.value.disponivel),
)
const bloqueada = computed(() => ocupado.value || indisponivel.value)

const secaoDoPeriodo = ref<HTMLElement | null>(null)
const secaoDaVaga = ref<HTMLElement | null>(null)

async function levarAte(secao: HTMLElement | null) {
  await nextTick()
  const calmo = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  secao?.scrollIntoView({ block: 'center', behavior: calmo ? 'auto' : 'smooth' })
}

async function salvar() {
  if (!mudancas.value) return levarAte(secaoDoPeriodo.value)
  if (!Object.keys(mudancas.value).length) {
    aberta.value = false
    return
  }
  if (bloqueada.value) return levarAte(ocupado.value ? secaoDoPeriodo.value : secaoDaVaga.value)
  salvando.value = true
  try {
    const feita = await editarReserva(
      props.reserva.id,
      { versao: props.reserva.versao, ...mudancas.value },
      parceiroQuery(),
    )
    aberta.value = false
    emit(
      'salvo',
      feita.reprecificada && feita.diferenca && veDinheiro.value
        ? t('reservasDoHotel.editar.reprecificada', {
            antes: rotulos.dinheiro(feita.diferenca.antesCentavos),
            depois: rotulos.dinheiro(feita.diferenca.depoisCentavos),
          })
        : t('reservasDoHotel.editar.salva'),
    )
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    /* O toast fica no pé da gaveta (não tapa o X); dentro dela, um aviso só, no assunto do erro. */
    toast.add({
      severity: 'error',
      summary: t('reservasDoHotel.editar.erroSalvar'),
      detail: lido.mensagem,
      life: 8000,
    })
    erroAoSalvar.value = {
      mensagem: lido.mensagem,
      daAcomodacao: ERROS_DA_ACOMODACAO.has(lido.codigo),
    }
    void levarAte(erroAoSalvar.value.daAcomodacao ? secaoDaVaga.value : secaoDoPeriodo.value)
    if (lido.codigo === 'RESERVA_ALTERADA') emit('alterado')
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('reservasDoHotel.editar.titulo')"
    icone="ph ph-pencil-simple"
    largura="40rem"
  >
    <form id="editar-reserva" class="eg er" novalidate @submit.prevent="salvar">
      <p v-if="hospedado" class="eg__aviso">
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{ t('reservasDoHotel.editar.soSaida') }}</span>
      </p>
      <section ref="secaoDoPeriodo" class="eg__grupo">
        <h3 id="er-periodo" class="eg__grupo-titulo">{{ t('reservasDoHotel.nova.quando') }}</h3>
        <PeriodoDaGaveta
          v-model="periodo"
          um-toque="MESMO_DIA"
          rotulo-id="er-periodo"
          :invalido="!entradaData"
          :desabilitado="salvando"
        />
        <div class="eg__linha">
          <div class="eg__secao">
            <label class="eg__rotulo" for="er-entrada">{{
              t('reservasDoHotel.nova.entradaHora')
            }}</label>
            <InputMask
              id="er-entrada"
              v-model="entradaHora"
              mask="99:99"
              :invalid="!horaOk(entradaHora)"
              :disabled="salvando || hospedado"
            />
          </div>
          <div class="eg__secao">
            <label class="eg__rotulo" for="er-saida">{{
              t('reservasDoHotel.nova.saidaHora')
            }}</label>
            <InputMask
              id="er-saida"
              v-model="saidaHora"
              mask="99:99"
              :invalid="!horaOk(saidaHora) || !horasDoDiaOk"
              :disabled="salvando"
            />
          </div>
        </div>
        <small v-if="!horasDoDiaOk" class="eg__invalido" role="alert">{{
          t('reservasDoHotel.nova.periodo.horasDoDia')
        }}</small>

        <!-- O aviso do período, um só: o animal já tem reserva nele, ou a API recusou a mudança. -->
        <p v-if="ocupado" id="er-aviso-do-periodo" class="eg__erro" role="alert">
          <i class="ph ph-calendar-x" aria-hidden="true" />
          <span>{{ t('reservasDoHotel.nova.jaHospedadoNome', { nome: nomes }) }}</span>
        </p>
        <p
          v-else-if="erroAoSalvar && !erroAoSalvar.daAcomodacao"
          id="er-aviso-do-periodo"
          class="eg__erro"
          role="alert"
        >
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroAoSalvar.mensagem }}</span>
        </p>
        <p v-else-if="erroDaSimulacao" class="eg__aviso" role="alert">
          <i class="ph ph-warning" aria-hidden="true" />
          <span>{{ erroDaSimulacao }}</span>
        </p>
      </section>

      <section v-if="!hospedado" ref="secaoDaVaga" class="eg__grupo">
        <h3 id="er-onde" class="eg__grupo-titulo">{{ t('reservasDoHotel.nova.onde') }}</h3>
        <Select
          v-model="acomodacaoId"
          :options="opcoesDeVaga"
          option-label="rotulo"
          option-value="valor"
          option-group-label="rotulo"
          option-group-children="itens"
          option-disabled="impedida"
          :loading="carregandoMapa"
          aria-labelledby="er-onde"
          :disabled="salvando"
        />
        <p v-if="erroAoSalvar?.daAcomodacao" class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroAoSalvar.mensagem }}</span>
        </p>
        <p v-else-if="indisponivel && simulacao" class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{
            t('reservasDoHotel.nova.indisponivel', {
              motivos: simulacao.impedimentos.map(rotulos.impedimento).join(', '),
            })
          }}</span>
        </p>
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
        <Button
          v-if="vendidos.length"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-plus"
          :label="t('reservasDoHotel.nova.acrescentarServico')"
          :disabled="salvando || !cabeMaisUm"
          class="er__mais"
          @click="servicos.push({ servico: null, quantidade: 1 })"
        />
        <small v-else class="eg__dica">{{ t('reservasDoHotel.nova.semServicos') }}</small>
      </section>

      <div class="eg__secao">
        <label class="eg__rotulo" for="er-obs">
          {{ t('reservasDoHotel.nova.observacao') }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </label>
        <Textarea
          id="er-obs"
          v-model="observacao"
          rows="2"
          auto-resize
          :maxlength="OBSERVACAO_MAX"
          :disabled="salvando"
        />
      </div>

      <section v-if="simulacao && !bloqueada" class="eg__grupo er__previa" aria-live="polite">
        <p class="er__resumo">
          <i class="ph ph-receipt" aria-hidden="true" />
          <span>{{
            [
              rotulos.diarias(simulacao.diarias),
              veDinheiro && simulacao.diferenca
                ? t('reservasDoHotel.editar.diferenca', {
                    antes: rotulos.dinheiro(simulacao.diferenca.antesCentavos),
                    depois: rotulos.dinheiro(simulacao.diferenca.depoisCentavos),
                  })
                : '',
            ]
              .filter(Boolean)
              .join(' · ')
          }}</span>
        </p>
      </section>
      <p v-else-if="simulando" class="eg__dica er__calculando" aria-live="polite">
        <i class="ph ph-spinner-gap" aria-hidden="true" />
        {{ t('reservasDoHotel.nova.calculando') }}
      </p>
    </form>
    <template #pe>
      <p v-if="bloqueada" id="er-bloqueio" class="er__porque">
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
        form="editar-reserva"
        icon="ph ph-check"
        :label="t('cadastro.salvar')"
        :loading="salvando"
        :disabled="bloqueada"
        :aria-describedby="bloqueada ? 'er-bloqueio' : undefined"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
/* Nada dentro da gaveta passa da largura dela (o passo do serviço vazava 65 px, 08/12/2026). */
.er,
.er > * {
  min-width: 0;
}

.er__mais {
  justify-self: start;
}

.er__previa {
  padding-top: 16px;
  border-top: 1px solid var(--linha);
}

.er__resumo {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.er__resumo i {
  margin-top: 3px;
  color: var(--tinta-2);
}

.er__calculando {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.er__calculando i {
  animation: er-gira 900ms linear infinite;
}

.er__porque {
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

.er__porque i {
  flex: none;
  color: var(--risco-tinta);
  font-size: 15px;
}

@keyframes er-gira {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .er__calculando i {
    animation: none;
  }
}
</style>
