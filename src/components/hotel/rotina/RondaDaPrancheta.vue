<script setup lang="ts">
/**
 * Uma ronda da prancheta (E7-05a, guia e7 42): o mesmo tipo no mesmo horário para vários animais,
 * na ordem de andar a casa (bloco pela ordem cadastrada, baia pelo nome natural, como a API manda).
 *
 * Cada linha mostra a situação que o servidor calculou (na hora, atrasada, feita por quem e quando)
 * e, enquanto pede registro, "Não feito" e "Feito". "Marcar as N" manda só os ids que a tela
 * mostrou, já na janela, e nunca aparece na medicação. Desfazer só na linha de quem registrou.
 *
 * Em "Sem registro" (`semRegistro`, 14/12/2026), a ronda é só para ler: a pendente que passou das
 * 12 horas diz "Sem registro", sem botão, e só o remédio leva a marca vermelha.
 */
import Button from 'primevue/button'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import IconeDeTarefa from '@/features/hotel/components/base/IconeDeTarefa.vue'
import type { TarefaKind as KindLocal } from '@/features/hotel/data/types'
import type { RondaDaPrancheta, TarefaDaPrancheta } from '@/service/parceiro/hotel-rotina-service'

import { idsParaARonda, pedeRegistro, podeDesfazerTarefa } from './rotina-do-hotel'

const props = defineProps<{
  ronda: RondaDaPrancheta
  /** "ontem", "amanhã" ou a data, quando a ronda não é do dia da prancheta. */
  outroDia: string
  podeMarcar: boolean
  /** A ficha da sessão: o Desfazer compara pelo id de quem registrou (N38). */
  meuId: string | null
  agoraMs: number
  ocupada: string | null
  /** A releitura depois de uma marcação: a linha que mudou de parte sai escorregando (Regra 4). */
  animar?: boolean
  /** As pendentes passaram das 12 horas: a ronda é só para ler, e cada uma diz "Sem registro". */
  semRegistro?: boolean
}>()
const emit = defineEmits<{
  feito: [tarefa: TarefaDaPrancheta]
  naoFeito: [tarefa: TarefaDaPrancheta]
  desfazer: [tarefa: TarefaDaPrancheta]
  ronda: [ids: string[]]
}>()

const { t } = useI18n()

const kindLocal = computed(() => props.ronda.kind.toLowerCase() as KindLocal)
/*
 * As contas da ronda inteira: desde 10/12/2026 a linha resolvida sai de "Para agora" e vai para
 * "Já resolvidas" (rondasPorTempo), e o "2 de 5" continua dizendo quanto da ronda já foi.
 */
const resolvidas = computed(() => props.ronda.total - props.ronda.pendentes)
const marca = computed(() => props.podeMarcar && !props.semRegistro)
const idsDaRonda = computed(() => (marca.value ? idsParaARonda(props.ronda) : []))
const rotuloDoKind = computed(() => t(`rotinaDoHotel.kind.${props.ronda.kind}`))
/** "ontem 22:00": o dia só aparece quando a ronda não é do dia da prancheta. */
const quando = computed(() =>
  props.outroDia ? `${props.outroDia} ${props.ronda.hora}` : props.ronda.hora,
)

const TOM: Record<TarefaDaPrancheta['situacao'], string> = {
  ATRASADA: 'atencao',
  NA_JANELA: 'lugar',
  FUTURA: '',
  FEITA: 'ok',
  RECUSADA: 'contorno',
  PULADA: 'contorno',
  SUSPENSA: 'contorno',
}

/** Em "Sem registro", a pendente não é mais trabalho: diz que ficou sem registro. */
const semRegistroNa = (linha: TarefaDaPrancheta) => props.semRegistro && pedeRegistro(linha)

/** A medicação atrasada é o único atraso em vermelho; o resto atrasado é âmbar. */
function tom(linha: TarefaDaPrancheta) {
  if (semRegistroNa(linha)) return linha.kind === 'MEDICACAO' ? 'risco' : 'contorno'
  if (linha.situacao === 'ATRASADA' && linha.kind === 'MEDICACAO') return 'risco'
  return TOM[linha.situacao]
}

const hora = (iso: string | null) => (iso ? iso.slice(11, 16) : '')

function situacao(linha: TarefaDaPrancheta) {
  if (semRegistroNa(linha)) return t('rotinaDoHotel.situacao.NAO_REGISTRADA')
  switch (linha.situacao) {
    case 'FUTURA':
      return ''
    case 'FEITA':
      return linha.executadaPorNome
        ? t('rotinaDoHotel.situacao.feitaPor', {
            nome: linha.executadaPorNome,
            hora: hora(linha.executadaEm),
          })
        : t('rotinaDoHotel.situacao.FEITA')
    default:
      return t(`rotinaDoHotel.situacao.${linha.situacao}`)
  }
}

/** A descrição só aparece quando diz mais que o tipo (a dose escrita, a refeição com a porção). */
function meta(linha: TarefaDaPrancheta) {
  const partes = [linha.acomodacaoNome]
  if (linha.descricao && linha.descricao !== rotuloDoKind.value) partes.push(linha.descricao)
  if (linha.status === 'RECUSADA' || linha.status === 'PULADA')
    partes.push(
      [linha.motivo ? t(`rotinaDoHotel.motivo.${linha.motivo}`) : '', linha.executadaPorNome ?? '']
        .filter(Boolean)
        .join(', '),
    )
  return partes.filter(Boolean).join(' · ')
}
</script>

<template>
  <div class="rd">
    <header class="rd__cabeca">
      <IconeDeTarefa :kind="kindLocal" class="rd__icone" />
      <span class="rd__titulos">
        <strong class="rd__titulo">{{ rotuloDoKind }}</strong>
        <span class="ui-hora rd__hora">{{ quando }}</span>
        <span class="rd__conta ui-num">{{
          t('rotinaDoHotel.ronda.resolvidas', { feitas: resolvidas, total: ronda.total })
        }}</span>
      </span>
      <Button
        v-if="idsDaRonda.length"
        type="button"
        size="small"
        icon="ph ph-checks"
        :label="t('rotinaDoHotel.ronda.marcarTodas', { n: idsDaRonda.length })"
        :loading="ocupada === ronda.chave"
        :disabled="ocupada !== null && ocupada !== ronda.chave"
        @click="emit('ronda', idsDaRonda)"
      />
    </header>

    <template v-for="grupo in ronda.grupos" :key="grupo.blocoId">
      <p v-if="ronda.grupos.length > 1" class="rd__bloco">{{ grupo.nome }}</p>
      <TransitionGroup
        tag="ul"
        :name="animar ? 'rd-linha' : 'rd-quieta'"
        class="ui-lista rd__lista"
      >
        <li
          v-for="linha in grupo.linhas"
          :key="linha.id"
          class="ui-linha rd__linha"
          :class="{
            'ui-marca ui-marca--risco': tom(linha) === 'risco',
            'ui-marca ui-marca--atencao': tom(linha) === 'atencao',
            'rd__linha--resolvida': !pedeRegistro(linha) || semRegistro,
          }"
        >
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo rd__nome">
              {{ linha.pacienteNome }}
              <span
                v-if="situacao(linha)"
                class="ui-selo"
                :class="tom(linha) ? `ui-selo--${tom(linha)}` : ''"
                >{{ situacao(linha) }}</span
              >
            </strong>
            <span class="ui-linha__meta">{{ meta(linha) }}</span>
            <span v-if="linha.observacao" class="ui-linha__meta">{{ linha.observacao }}</span>
          </span>
          <span v-if="marca && pedeRegistro(linha)" class="ui-linha__fim rd__acoes">
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              :label="t('rotinaDoHotel.tarefa.naoFeito')"
              :disabled="ocupada !== null"
              @click="emit('naoFeito', linha)"
            />
            <Button
              type="button"
              size="small"
              icon="ph ph-check"
              :label="t('rotinaDoHotel.tarefa.feito')"
              :loading="ocupada === linha.id"
              :disabled="ocupada !== null && ocupada !== linha.id"
              @click="emit('feito', linha)"
            />
          </span>
          <span
            v-else-if="marca && podeDesfazerTarefa(linha, meuId, agoraMs)"
            class="ui-linha__fim"
          >
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-arrow-counter-clockwise"
              :label="t('rotinaDoHotel.tarefa.desfazer')"
              :loading="ocupada === linha.id"
              :disabled="ocupada !== null && ocupada !== linha.id"
              @click="emit('desfazer', linha)"
            />
          </span>
        </li>
      </TransitionGroup>
    </template>
  </div>
</template>

<style scoped>
.rd {
  display: grid;
}

.rd + .rd {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.rd__cabeca {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
  padding: 14px 10px 6px;
}

.rd__icone {
  color: var(--tinta-2);
  font-size: 15px;
}

.rd__titulos {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  min-width: 0;
}

.rd__titulo {
  color: var(--tinta);
  font-size: 15px;
  font-weight: 650;
}

.rd__hora {
  color: var(--tinta);
  font-size: 14px;
}

.rd__conta {
  color: var(--tinta-2);
  font-size: 13px;
}

.rd__bloco {
  margin: 6px 0 0;
  padding: 0 10px;
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.rd__nome {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

.rd__linha--resolvida .rd__nome {
  color: var(--tinta-2);
}

.rd__lista {
  position: relative;
}

.rd__acoes {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

/*
 * A linha marcada sai de "Para agora" quando a releitura chega: esmaece e escorrega para o lado, e
 * as de baixo sobem no lugar. Só na releitura de uma marcação (`animar`): trocar o dia ou o recorte
 * troca a lista inteira, sem movimento. Nada com o "reduzir movimento".
 */
.rd-linha-move,
.rd-linha-leave-active,
.rd-linha-enter-active {
  transition:
    opacity var(--pj-tempo-medio, 200ms) ease-out,
    transform var(--pj-tempo-medio, 200ms) ease-out;
}

.rd-linha-leave-active {
  position: absolute;
  inset-inline: 0;
}

.rd-linha-leave-to {
  opacity: 0;
  transform: translateX(16px);
}

.rd-linha-enter-from {
  opacity: 0;
}

:dir(rtl) .rd-linha-leave-to {
  transform: translateX(-16px);
}

@media (prefers-reduced-motion: reduce) {
  .rd-linha-move,
  .rd-linha-leave-active,
  .rd-linha-enter-active {
    transition: none;
  }
}
</style>
