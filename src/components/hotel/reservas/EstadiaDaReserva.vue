<script setup lang="ts">
/**
 * "A estadia" no detalhe da reserva (teste do Luís, 10/12/2026: o detalhe estava "super
 * bagunçado"). Era uma tabela de oito linhas iguais, rótulo à esquerda e valor à direita, com os
 * serviços em uma frase e o telefone em dígitos crus. Agora os fatos ficam em uma grade, o rótulo em
 * cima do valor (entrada, saída, acomodação, animais, responsável, como chegou), os serviços em uma
 * lista que ensina quando está vazia, e o combinado na venda em uma linha de letra miúda no fim.
 *
 * "Não compareceu" (8.1, "botão difícil de identificar") é uma ação de verdade no pé: um botão com
 * ícone e borda ao lado da frase que diz quando vale, e a confirmação ali mesmo antes de soltar a
 * acomodação.
 */
import Button from 'primevue/button'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import type { Hospedagem } from '@/service/parceiro/hotel-estadia-service'
import type { ReservaDetalhe } from '@/service/parceiro/hotel-reservas-service'
import { telefoneNaTela } from '@/service/parceiro/pacientes-service'

import { useRotulosDasReservas } from './useRotulosDasReservas'

const props = defineProps<{
  reserva: ReservaDetalhe
  hospedagens: Hospedagem[]
  /** Acrescentar serviço pelo Editar (`hotel.reserva`, reserva que ainda muda, casa lida). */
  podeEditar: boolean
  /** Marcar que não compareceu (`hotel.reserva`, pendente ou confirmada). */
  podeMarcarFalta: boolean
  /** Já passou o fim do dia da entrada: antes disso o botão fica visível, mas desligado. */
  faltaLiberada: boolean
  marcando: boolean
}>()

const emit = defineEmits<{ editar: []; naoCompareceu: [] }>()

/** A pergunta do "Não compareceu" aberta (o "agora" também abre, pela linha da entrada que passou). */
const confirmando = defineModel<boolean>('confirmando', { default: false })

const { t } = useI18n()
const rotulos = useRotulosDasReservas()

const r = computed(() => props.reserva)
const nomes = computed(() =>
  new Intl.ListFormat(rotulos.intl(), { type: 'conjunction' }).format(
    r.value.animais.map((a) => a.nome),
  ),
)

/** "sábado, 14 de dez., 08:00": o dia com a semana e a hora da parede da casa. */
function diaEHora(iso: string) {
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number)
  const data = new Intl.DateTimeFormat(rotulos.intl(), {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
    .format(new Date(Date.UTC(ano!, mes! - 1, dia!, 12)))
    .replace(/-feira/g, '')
  return `${data}, ${iso.slice(11, 16)}`
}

function servicoMeta(s: ReservaDetalhe['servicos'][number]) {
  return [
    s.porDiaria ? t('reservasDoHotel.detalhe.porDiaria') : '',
    s.dia ? rotulos.dia(s.dia) : '',
    s.hora ?? '',
    typeof s.precoUnitarioCentavos === 'number'
      ? t('reservasDoHotel.detalhe.cada', { valor: rotulos.dinheiro(s.precoUnitarioCentavos) })
      : '',
    s.observacao ?? '',
  ]
    .filter(Boolean)
    .join(' · ')
}

const politica = computed(() => {
  const p = r.value.politica
  return [
    t('reservasDoHotel.detalhe.saidaAte', { hora: p.horarioDeSaida, limite: p.limiteMeiaDiaria }),
    typeof p.meiaDiariaPercentual === 'number'
      ? t('reservasDoHotel.detalhe.meia', { p: p.meiaDiariaPercentual })
      : '',
    typeof p.sinalPercentual === 'number'
      ? t('reservasDoHotel.detalhe.sinal', { p: p.sinalPercentual })
      : '',
    typeof p.cancelamentoSemCustoDias === 'number'
      ? t(
          'reservasDoHotel.cancelar.prazo',
          { n: p.cancelamentoSemCustoDias },
          p.cancelamentoSemCustoDias,
        )
      : '',
  ]
    .filter(Boolean)
    .join(' · ')
})

const confirmar = ref<{ $el?: HTMLElement } | null>(null)
watch(confirmando, async (aberto) => {
  if (!aberto) return
  await nextTick()
  confirmar.value?.$el?.focus()
})
</script>

<template>
  <section class="ui-folha ui-cartao er" aria-labelledby="er-titulo">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-door" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="er-titulo" class="ui-cartao__titulo">
          {{ t('reservasDoHotel.detalhe.estadia') }}
        </h2>
      </span>
    </header>

    <div class="er__corpo">
      <dl class="er__fatos">
        <div class="er__fato">
          <dt>{{ t('reservasDoHotel.detalhe.entrada') }}</dt>
          <dd>{{ diaEHora(reserva.entradaPrevista) }}</dd>
        </div>
        <div class="er__fato">
          <dt>{{ t('reservasDoHotel.detalhe.saida') }}</dt>
          <dd>
            {{ diaEHora(reserva.saidaPrevista) }}
            <small>{{ rotulos.diarias(reserva.diarias) }}</small>
          </dd>
        </div>
        <div class="er__fato">
          <dt>{{ t('reservasDoHotel.nova.onde') }}</dt>
          <dd>
            {{ reserva.acomodacao.nome }}
            <small>{{
              [reserva.acomodacao.tipoNome, reserva.acomodacao.blocoNome]
                .filter(Boolean)
                .join(' · ')
            }}</small>
          </dd>
        </div>
        <div class="er__fato">
          <dt>{{ t('reservasDoHotel.detalhe.animais') }}</dt>
          <dd>
            <span v-for="a in reserva.animais" :key="a.pacienteId" class="er__animal">
              {{ a.nome }}
              <small>{{
                [
                  rotulos.especie(a.especie),
                  a.porte ? rotulos.porte(a.porte) : '',
                  a.papel === 'ACOMPANHANTE' ? t('reservasDoHotel.detalhe.acompanhante') : '',
                ]
                  .filter(Boolean)
                  .join(' · ')
              }}</small>
            </span>
          </dd>
        </div>
        <div v-if="reserva.responsavel" class="er__fato">
          <dt>{{ t('reservasDoHotel.detalhe.responsavel') }}</dt>
          <dd>
            {{ reserva.responsavel.nome }}
            <small v-if="reserva.responsavel.telefone" class="ui-num">{{
              telefoneNaTela(reserva.responsavel.telefone)
            }}</small>
          </dd>
        </div>
        <div class="er__fato">
          <dt>{{ t('reservasDoHotel.nova.origem') }}</dt>
          <dd>{{ rotulos.origem(reserva.origem) }}</dd>
        </div>
        <div v-if="hospedagens.length" class="er__fato">
          <dt>{{ t('estadiaDoHotel.estadias') }}</dt>
          <dd class="er__estadias">
            <RouterLink v-for="h in hospedagens" :key="h.id" :to="`/hotel/hospedagem/${h.id}`">
              {{ h.pacienteNome }}
              <small>{{
                h.status === 'HOSPEDADO'
                  ? t('estadiaDoHotel.naCasa')
                  : t('estadiaDoHotel.encerrada')
              }}</small>
              <i class="ph ph-arrow-right" aria-hidden="true" />
            </RouterLink>
          </dd>
        </div>
      </dl>

      <div class="er__parte">
        <h3 class="er__subtitulo">{{ t('reservasDoHotel.nova.servicos') }}</h3>
        <ul v-if="reserva.servicos.length" class="ui-lista">
          <li v-for="(s, i) in reserva.servicos" :key="i" class="ui-linha">
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo"
                >{{ s.quantidade }}× {{ rotulos.servico(s.servico) }}</strong
              >
              <span v-if="servicoMeta(s)" class="ui-linha__meta">{{ servicoMeta(s) }}</span>
            </span>
          </li>
        </ul>
        <div v-else class="er__vazio">
          <span class="ui-ladrilho ui-ladrilho--p ui-ladrilho--neutro" aria-hidden="true">
            <i class="ph ph-bathtub" />
          </span>
          <span class="er__vazio-texto">
            <strong>{{ t('reservasDoHotel.detalhe.semServicos') }}</strong>
            <!-- A dica ensina a acrescentar: só aparece com o botão que acrescenta. -->
            <span v-if="podeEditar">{{ t('reservasDoHotel.detalhe.semServicosDica') }}</span>
          </span>
          <Button
            v-if="podeEditar"
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-plus"
            :label="t('reservasDoHotel.detalhe.acrescentarServico')"
            @click="emit('editar')"
          />
        </div>
      </div>

      <div v-if="reserva.observacao" class="er__parte">
        <h3 class="er__subtitulo">{{ t('reservasDoHotel.nova.observacao') }}</h3>
        <p class="er__observacao">{{ reserva.observacao }}</p>
      </div>

      <p class="er__politica">
        <i class="ph ph-handshake" aria-hidden="true" />
        <span
          ><strong>{{ t('reservasDoHotel.detalhe.politica') }}:</strong> {{ politica }}</span
        >
      </p>
    </div>

    <footer
      v-if="podeMarcarFalta"
      id="rd-falta"
      class="ui-cartao__pe er__falta"
      :class="{ 'er__falta--confirmando': confirmando }"
    >
      <span class="ui-ladrilho ui-ladrilho--p ui-ladrilho--neutro" aria-hidden="true">
        <i class="ph ph-user-minus" />
      </span>
      <span class="er__falta-texto" aria-live="polite">
        <strong>{{
          confirmando
            ? t('reservasDoHotel.detalhe.falta.pergunta', { nomes })
            : t('reservasDoHotel.detalhe.falta.titulo')
        }}</strong>
        <span>{{ t('reservasDoHotel.detalhe.naoCompareceuDica') }}</span>
      </span>
      <span class="er__falta-acoes">
        <Button
          v-if="!confirmando"
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-user-minus"
          :label="t('reservasDoHotel.detalhe.naoCompareceu')"
          :disabled="!faltaLiberada"
          data-nao-compareceu
          @click="confirmando = true"
        />
        <template v-else>
          <Button
            type="button"
            severity="secondary"
            outlined
            :label="t('reservasDoHotel.cancelar.voltar')"
            :disabled="marcando"
            @click="confirmando = false"
          />
          <Button
            ref="confirmar"
            type="button"
            severity="danger"
            icon="ph ph-user-minus"
            :label="t('reservasDoHotel.detalhe.falta.confirmar')"
            :loading="marcando"
            data-confirmar-nao-compareceu
            @click="emit('naoCompareceu')"
          />
        </template>
      </span>
    </footer>
  </section>
</template>

<style scoped>
.er__corpo {
  display: grid;
  gap: 18px;
  padding-top: 16px;
}

.er__fatos {
  display: grid;
  gap: 16px 24px;
  margin: 0;
  padding-inline: 10px;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr));
}

.er__fato {
  display: grid;
  min-width: 0;
  align-content: start;
  gap: 3px;
}

.er__fato dt {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
}

.er__fato dd {
  display: grid;
  gap: 1px;
  margin: 0;
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.4;
}

.er__fato small,
.er__animal small,
.er__estadias small {
  color: var(--tinta-2);
  font-size: 13px;
  font-weight: 500;
}

.er__animal {
  display: grid;
}

.er__estadias {
  gap: 6px;
}

.er__estadias a {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 6px;
  color: var(--tinta);
  font-weight: 600;
  text-decoration: underline;
  text-decoration-color: var(--linha-media);
  text-underline-offset: 3px;
}

.er__estadias a:hover {
  text-decoration-color: currentcolor;
}

.er__estadias a i {
  align-self: center;
  font-size: 14px;
}

.er__parte {
  display: grid;
  gap: 2px;
}

.er__subtitulo {
  margin: 0 0 2px;
  padding-inline: 10px;
  color: var(--tinta-2);
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.er__observacao {
  margin: 0;
  padding-inline: 10px;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.5;
  white-space: pre-line;
}

.er__vazio {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
  padding: 8px 10px 0;
}

.er__vazio-texto,
.er__falta-texto {
  display: grid;
  min-width: 14rem;
  flex: 1 1 0;
  gap: 2px;
  color: var(--tinta-2);
  font-size: 13.5px;
  line-height: 1.45;
}

.er__vazio-texto strong,
.er__falta-texto strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 650;
}

.er__politica {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding-inline: 10px;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.5;
}

.er__politica i {
  margin-top: 1px;
  font-size: 16px;
}

.er__politica strong {
  color: var(--tinta);
  font-weight: 600;
}

.er__falta {
  gap: 10px 12px;
  margin-top: 18px;
}

.er__falta-acoes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
</style>
