<script setup lang="ts">
/**
 * As tarefas atrasadas de um hóspede, com o "Feito" e o "Não feito" ali mesmo (item 0.0 do teste
 * do Luís, 10/12/2026: "aparecem tarefas atrasadas, mas o usuário não sabe quais são"). Abre do
 * cartão do hóspede e da lista de hóspedes da Rotina; a gaveta fica aberta depois de cada marcação,
 * para a pessoa seguir para a próxima, e a tarefa marcada sai da lista quando a releitura chega.
 *
 * Quem liga as ações é a tela (`useMarcacaoDaTarefa`): aqui só a lista, o botão que gira e o
 * "Atualizando" enquanto a prancheta se relê. O remédio atrasado vem primeiro, em vermelho.
 */
import Button from 'primevue/button'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import UiAtualizando from '@/components/ui/UiAtualizando.vue'
import IconeDeTarefa from '@/features/hotel/components/base/IconeDeTarefa.vue'
import type { TarefaKind as KindLocal } from '@/features/hotel/data/types'
import type { TarefaDaPrancheta } from '@/service/parceiro/hotel-rotina-service'

import { useRotulosDaRotina } from './useRotulosDaRotina'

export type HospedeDasAtrasadas = {
  hospedagemId: string
  pacienteNome: string
  acomodacaoNome: string
}

const props = defineProps<{
  hospede: HospedeDasAtrasadas | null
  tarefas: readonly TarefaDaPrancheta[]
  podeMarcar: boolean
  /** O id da tarefa com o botão girando (da chamada até a releitura chegar). */
  ocupada: string | null
  /** A prancheta relendo depois de uma marcação. */
  atualizando: boolean
  /** O dia de hoje na parede da casa: as de ontem dizem "ontem". */
  hoje: string | null
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{
  feito: [tarefa: TarefaDaPrancheta]
  naoFeito: [tarefa: TarefaDaPrancheta]
  fechou: []
}>()

const { t } = useI18n()
const rotulos = useRotulosDaRotina()

const titulo = computed(() =>
  props.hospede ? t('rotinaDoHotel.atrasadas.titulo', { nome: props.hospede.pacienteNome }) : '',
)

const kindLocal = (tarefa: TarefaDaPrancheta) => tarefa.kind.toLowerCase() as KindLocal

/** A descrição só aparece quando diz mais que o tipo (a dose escrita, a refeição com a porção). */
function descricao(tarefa: TarefaDaPrancheta) {
  return tarefa.descricao && tarefa.descricao !== rotulos.kind(tarefa.kind) ? tarefa.descricao : ''
}

const remedio = (tarefa: TarefaDaPrancheta) => tarefa.kind === 'MEDICACAO'
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="titulo"
    icone="ph ph-clock-countdown"
    largura="32rem"
    @fechou="emit('fechou')"
  >
    <template v-if="hospede">
      <p class="eg__dica">
        {{
          tarefas.length
            ? t(
                'rotinaDoHotel.atrasadas.resumo',
                { lugar: hospede.acomodacaoNome, n: tarefas.length },
                tarefas.length,
              )
            : hospede.acomodacaoNome
        }}
      </p>

      <p v-if="!podeMarcar && tarefas.length" class="eg__aviso">
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{ t('rotinaDoHotel.atrasadas.soLeitura') }}</span>
      </p>

      <UiAtualizando :ativo="atualizando">
        <TransitionGroup
          v-if="tarefas.length"
          tag="ul"
          name="ta-linha"
          class="ui-lista ta__lista"
          :aria-label="titulo"
        >
          <li v-for="tarefa in tarefas" :key="tarefa.id" class="ui-linha ta__linha">
            <span class="ta__icone" :class="{ 'ta__icone--risco': remedio(tarefa) }">
              <IconeDeTarefa :kind="kindLocal(tarefa)" />
            </span>
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo ta__titulo">
                {{ rotulos.kind(tarefa.kind) }}
                <span class="ui-hora ta__hora">{{
                  rotulos.quando(tarefa, hoje ?? undefined)
                }}</span>
              </strong>
              <span v-if="descricao(tarefa)" class="ui-linha__meta">{{ descricao(tarefa) }}</span>
            </span>
            <span v-if="podeMarcar" class="ui-linha__fim ta__acoes">
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                :label="t('rotinaDoHotel.tarefa.naoFeito')"
                :disabled="ocupada !== null"
                @click="emit('naoFeito', tarefa)"
              />
              <Button
                type="button"
                size="small"
                icon="ph ph-check"
                :label="t('rotinaDoHotel.tarefa.feito')"
                :loading="ocupada === tarefa.id"
                :disabled="ocupada !== null && ocupada !== tarefa.id"
                @click="emit('feito', tarefa)"
              />
            </span>
          </li>
        </TransitionGroup>

        <div v-else class="ta__vazio" role="status">
          <i class="ph ph-check-circle ta__vazio-icone" aria-hidden="true" />
          <p class="ta__vazio-texto">
            <strong>{{
              t('rotinaDoHotel.atrasadas.vazio', { nome: hospede.pacienteNome })
            }}</strong>
            <span>{{ t('rotinaDoHotel.atrasadas.vazioTexto') }}</span>
          </p>
          <RouterLink v-slot="{ navigate }" to="/hotel/rotina" custom>
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-list-checks"
              :label="t('rotinaDoHotel.atrasadas.verRotina')"
              @click="navigate"
            />
          </RouterLink>
        </div>
      </UiAtualizando>
    </template>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('rotinaDoHotel.atrasadas.fechar')"
        @click="aberta = false"
      />
      <RouterLink
        v-if="hospede"
        v-slot="{ navigate }"
        :to="`/hotel/hospedagem/${hospede.hospedagemId}`"
        custom
      >
        <Button
          type="button"
          icon="ph ph-heart"
          :label="t('rotinaDoHotel.atrasadas.abrirEstadia')"
          @click="navigate"
        />
      </RouterLink>
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.ta__lista {
  position: relative;
  margin: 0;
  padding: 0;
}

.ta__linha {
  position: relative;
  gap: 12px;
  padding-inline: 12px 4px;
}

.ta__icone {
  display: inline-grid;
  width: 32px;
  height: 32px;
  flex: none;
  place-items: center;
  border-radius: 10px;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 16px;
}

.ta__icone--risco {
  background: var(--risco-fundo);
  color: var(--risco-tinta);
}

.ta__titulo {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
}

.ta__hora {
  color: var(--tinta-2);
  font-size: 13.5px;
  font-weight: 600;
}

.ta__acoes {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

.ta__vazio {
  display: grid;
  justify-items: start;
  gap: 12px;
  padding: 16px;
  border-radius: 16px;
  background: var(--app-veu, var(--superficie-2));
}

.ta__vazio-icone {
  color: var(--ok-tinta);
  font-size: 22px;
}

.ta__vazio-texto {
  display: grid;
  gap: 4px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 14px;
}

.ta__vazio-texto strong {
  color: var(--tinta);
  font-size: 15px;
}

/*
 * A tarefa marcada sai da lista quando a releitura chega: esmaece e escorrega para o lado, e as de
 * baixo sobem no lugar dela. Explica a mudança (Regra 4); sem movimento com o "reduzir movimento".
 */
.ta-linha-move,
.ta-linha-leave-active {
  transition:
    opacity var(--pj-tempo-medio, 200ms) ease-out,
    transform var(--pj-tempo-medio, 200ms) ease-out;
}

.ta-linha-leave-active {
  position: absolute;
  inset-inline: 0;
}

.ta-linha-leave-to {
  opacity: 0;
  transform: translateX(16px);
}

:dir(rtl) .ta-linha-leave-to {
  transform: translateX(-16px);
}

@media (prefers-reduced-motion: reduce) {
  .ta-linha-move,
  .ta-linha-leave-active {
    transition: none;
  }
}
</style>
