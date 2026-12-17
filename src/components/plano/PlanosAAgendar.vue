<script setup lang="ts">
/**
 * A lista "a agendar" da recepção (PJ-JX6DQV, guia `plano-cronico.md`, "A lista a agendar"): os
 * retornos dos planos de acompanhamento sem horário, até 7 dias à frente ou já vencidos, do mais
 * antigo. Sem diagnóstico nem nome do plano: a recepção não lê o plano. O "Ligue" é o responsável
 * que não recebe o lembrete no app (`semCanalNoApp`).
 *
 * Ler é `agenda.ler`; agendar e ligar um horário, `agenda.escrever`. Agendar abre os horários
 * livres a partir da data-alvo e deixa o "Desfazer" da agenda; ligar um horário liga o que a
 * recepção já marcou, e a API confere o período do passo.
 */
import Button from 'primevue/button'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import DesfazerNaAgenda from '@/components/agendamentos/DesfazerNaAgenda.vue'
import { lerErroDaAgenda } from '@/components/agendamentos/useFrasesDaAgenda'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { invalidarPendenciasDoPortal } from '@/composables/usePendenciasDoPortal'
import type { MutacaoDaAgendaDto } from '@/service/contrato/openapi'
import { listarTipos, type TipoDeAtendimento } from '@/service/parceiro/agenda-config-service'
import { DESFAZER_NA_TELA_MS, desfazerNaAgenda } from '@/service/parceiro/agenda-service'
import {
  listarPassosAAgendar,
  somarDiasAoDia,
  type PassoAAgendar,
  type PassoNaAgenda,
} from '@/service/parceiro/planos-service'
import { listarProfissionais, type Profissional } from '@/service/parceiro/profissionais-service'

import AgendarPassoGaveta from './AgendarPassoGaveta.vue'
import LigarHorarioGaveta from './LigarHorarioGaveta.vue'
import type { PassoParaAgendar } from './passo-na-agenda'
import { ICONE_DO_KIND, TOM_DA_SITUACAO, useRotulosDoPlano } from './useRotulosDoPlano'

const { t } = useI18n()
const rotulos = useRotulosDoPlano()
const { store, parceiroQuery } = useParceiroPortal()

const podeMarcar = computed(
  () => store.temPermissao('agenda.escrever') && Boolean(store.modulo('CLINICA')?.podeEscrever),
)

const itens = ref<PassoAAgendar[]>([])
const cursor = ref<string | null>(null)
const hoje = ref('')
const carregando = ref(false)
const lido = ref(false)
const erro = ref('')

async function carregar(mais = false) {
  carregando.value = true
  erro.value = ''
  try {
    const pagina = await listarPassosAAgendar(
      { cursor: mais ? cursor.value : null },
      parceiroQuery(),
    )
    itens.value = mais ? [...itens.value, ...pagina.itens] : pagina.itens
    cursor.value = pagina.proximoCursor
    hoje.value = pagina.hoje
    lido.value = true
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('planoCronico.aAgendar.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

/* Tipos e profissionais: só para agendar e para dar nome aos horários. */
const tipos = ref<TipoDeAtendimento[]>([])
const profissionais = ref<Profissional[]>([])

onMounted(async () => {
  void carregar()
  if (!podeMarcar.value) return
  const [listaDeTipos, listaDeProfissionais] = await Promise.all([
    listarTipos({ ...parceiroQuery(), ativos: true }).catch(() => []),
    listarProfissionais({ ...parceiroQuery(), ativo: true }).catch(() => []),
  ])
  tipos.value = listaDeTipos
  profissionais.value = listaDeProfissionais
})

/** "Venceu há 3 dias" (depois do prazo), "Vence hoje" ou a situação do passo. */
function quando(item: PassoAAgendar) {
  if (item.diasDeAtraso > 0) {
    return {
      texto: t('planoCronico.aAgendar.atrasado', { n: item.diasDeAtraso }, item.diasDeAtraso),
      tom: TOM_DA_SITUACAO.ATRASADO,
    }
  }
  return { texto: rotulos.situacao(item.situacao), tom: TOM_DA_SITUACAO[item.situacao] }
}

function meta(item: PassoAAgendar) {
  const fim = item.toleranciaDias
    ? rotulos.dia(somarDiasAoDia(item.dataAlvo, item.toleranciaDias), hoje.value)
    : rotulos.dia(item.dataAlvo, hoje.value)
  return [
    rotulos.kind(item.kind),
    t('planoCronico.passo.dataEPrazo', {
      data: rotulos.dia(item.dataAlvo, hoje.value),
      prazo: fim,
    }),
    item.profissionalNome,
  ]
    .filter(Boolean)
    .join(' · ')
}

/* ------------------------------------------------------------------- agendar e ligar */

const emAcao = ref<PassoParaAgendar | null>(null)
const agendando = ref(false)
const ligando = ref(false)

function paraAgendar(item: PassoAAgendar): PassoParaAgendar {
  return {
    passoId: item.passoId,
    pacienteId: item.pacienteId,
    pacienteNome: item.pacienteNome,
    dataAlvo: item.dataAlvo,
    toleranciaDias: item.toleranciaDias,
    profissionalNome: item.profissionalNome,
  }
}

function abrirAgendar(item: PassoAAgendar) {
  emAcao.value = paraAgendar(item)
  agendando.value = true
}

function abrirLigar(item: PassoAAgendar) {
  emAcao.value = paraAgendar(item)
  ligando.value = true
}

const feito = ref<{ texto: string; token: string; ate: number } | null>(null)
const desfazendo = ref(false)
const aviso = ref('')

function tirarDaLista(passoId: string) {
  itens.value = itens.value.filter((item) => item.passoId !== passoId)
  invalidarPendenciasDoPortal()
}

function marcado(mutacao: MutacaoDaAgendaDto, texto: string) {
  if (emAcao.value) tirarDaLista(emAcao.value.passoId)
  aviso.value = ''
  feito.value = mutacao.desfazerToken
    ? { texto, token: mutacao.desfazerToken, ate: Date.now() + DESFAZER_NA_TELA_MS }
    : null
  if (!feito.value) aviso.value = texto
}

function ligado(passo: PassoNaAgenda, texto: string) {
  tirarDaLista(passo.id)
  feito.value = null
  aviso.value = texto
}

function aoConflito(mensagem: string) {
  aviso.value = mensagem
  void carregar()
}

async function desfazer() {
  const atual = feito.value
  if (!atual) return
  desfazendo.value = true
  try {
    await desfazerNaAgenda(atual.token, parceiroQuery())
    feito.value = null
    invalidarPendenciasDoPortal()
    void carregar()
  } catch (err) {
    feito.value = null
    const lido = lerErroDaAgenda(err, t('agendamentos.erros.salvar'))
    erro.value =
      lido.codigo === 'DESFAZER_EXPIRADO' ? t('agendamentos.desfazer.expirado') : lido.mensagem
  } finally {
    desfazendo.value = false
  }
}

/* O vazio que ensina: como o retorno do plano chega aqui, em três etapas. */
const passosDoGuia = computed<PassoDoGuia[]>(() =>
  [
    { id: 'plano', icone: 'ph ph-path' },
    { id: 'chega', icone: 'ph ph-calendar-dots' },
    { id: 'marca', icone: 'ph ph-calendar-check' },
  ].map(({ id, icone }) => ({
    id,
    icone,
    titulo: t(`planoCronico.aAgendar.guia.${id}.titulo`),
    texto: t(`planoCronico.aAgendar.guia.${id}.texto`),
  })),
)

const resumo = computed(() => {
  if (!lido.value) return ''
  const vencidos = itens.value.filter((item) => item.situacao === 'ATRASADO').length
  return vencidos
    ? t('planoCronico.aAgendar.resumo', { n: vencidos }, vencidos)
    : t('planoCronico.aAgendar.resumoEmDia')
})
</script>

<template>
  <UiPagina
    :resumo="resumo"
    :carregando="carregando && !lido"
    :erro="lido ? '' : erro"
    @tentar-de-novo="carregar"
  >
    <div class="paa">
      <p v-if="erro && lido" class="paa__erro" role="alert">{{ erro }}</p>
      <p v-if="aviso" class="paa__aviso" role="status">
        <i class="ph ph-check-circle" aria-hidden="true" />
        <span>{{ aviso }}</span>
      </p>

      <UiVazioIlustrado
        v-if="lido && !carregando && !itens.length"
        icone="ph ph-calendar-check"
        :titulo="t('planoCronico.aAgendar.vazio')"
        :texto="t('planoCronico.aAgendar.guia.texto')"
        :guia-titulo="t('planoCronico.aAgendar.guia.titulo')"
        :passos="passosDoGuia"
      />

      <section v-else class="ui-folha ui-lista paa__lista" :aria-busy="carregando">
        <ul v-if="itens.length" class="ui-lista">
          <li v-for="item in itens" :key="item.passoId" class="ui-linha paa__linha">
            <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
              <i :class="ICONE_DO_KIND[item.kind]" />
            </span>
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo paa__nome">
                <RouterLink :to="`/clinica/ficha/${item.pacienteId}`">{{
                  item.pacienteNome
                }}</RouterLink>
                <span class="ui-selo" :class="quando(item).tom">{{ quando(item).texto }}</span>
                <span
                  v-if="item.semCanalNoApp"
                  class="ui-selo ui-selo--atencao"
                  :title="t('planoCronico.aAgendar.ligueDica')"
                >
                  <i class="ph ph-phone" aria-hidden="true" />
                  {{ t('planoCronico.aAgendar.ligue') }}
                </span>
              </strong>
              <span class="ui-linha__meta">{{ meta(item) }}</span>
            </span>
            <span v-if="podeMarcar" class="ui-linha__fim paa__acoes">
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-link"
                :label="t('planoCronico.agenda.ligar')"
                @click="abrirLigar(item)"
              />
              <Button
                type="button"
                size="small"
                icon="ph ph-calendar-plus"
                :label="t('planoCronico.agenda.agendar')"
                @click="abrirAgendar(item)"
              />
            </span>
          </li>
        </ul>
      </section>

      <Button
        v-if="cursor"
        type="button"
        severity="secondary"
        outlined
        class="paa__mais"
        :label="t('planoCronico.aAgendar.verMais')"
        :loading="carregando"
        @click="carregar(true)"
      />
    </div>

    <template #sempre>
      <template v-if="podeMarcar">
        <AgendarPassoGaveta
          v-model:visible="agendando"
          :passo="emAcao"
          :hoje="hoje"
          :tipos="tipos"
          :profissionais="profissionais"
          @marcado="marcado"
          @conflito="aoConflito"
        />
        <LigarHorarioGaveta
          v-model:visible="ligando"
          :passo="emAcao"
          :hoje="hoje"
          :tipos="tipos"
          :profissionais="profissionais"
          @ligado="ligado"
          @conflito="aoConflito"
        />
      </template>
      <DesfazerNaAgenda
        :feito="feito"
        :desfazendo="desfazendo"
        @desfazer="desfazer"
        @sumiu="feito = null"
      />
    </template>
  </UiPagina>
</template>

<style scoped>
.paa {
  display: grid;
  gap: 16px;
}

.paa__erro {
  margin: 0;
  color: var(--risco-tinta);
  font-size: 13.5px;
}

.paa__aviso {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.paa__nome {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.paa__nome a {
  color: var(--tinta);
  text-decoration: none;
}

.paa__nome a:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.paa__acoes {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.paa__mais {
  justify-self: start;
}

/* Estreito (o tablet, ou com a gaveta aberta ao lado): os botões descem para baixo do nome. */
.paa__lista {
  container-type: inline-size;
}

@container (max-width: 640px) {
  .paa__linha {
    flex-wrap: wrap;
  }

  .paa__acoes {
    flex-basis: 100%;
    justify-content: flex-start;
    padding-inline-start: 46px;
  }
}
</style>
