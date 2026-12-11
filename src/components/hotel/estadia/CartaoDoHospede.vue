<script setup lang="ts">
/**
 * Um hóspede na casa, em cartão (teste do Luís, 10/12/2026, item 8.7: "melhorar o visual dos cards
 * de cada hóspede"). A anatomia, de cima para baixo:
 *
 * 1. **Quem**: o rosto, o nome com a adaptação em selo (e o remédio da estadia, quando tem), a
 *    espécie e a acomodação.
 * 2. **A estadia**: quando chegou e quando sai ("hoje, 12:00"), em dois fatos curtos.
 * 3. **O que pede atenção**, com ícone e frase curta, do mais grave para o menos: a ocorrência grave
 *    sem contato com o responsável, a rotina parada ou a saída que passou, as tarefas atrasadas
 *    **pelo nome** ("Água 07:00, Refeição 07:00 e mais 3", item 0.0, com o "Ver" que abre a gaveta
 *    delas), o boletim esperando a casa e a internação. Sem nada disso, "Nada atrasado" e a próxima.
 *
 * O cartão inteiro abre a estadia: o nome é o link e o `::after` dele cobre o cartão (um foco por
 * hóspede no teclado, o cartão todo para o dedo); o "Ver" sobe acima do véu para continuar
 * clicável. A gravidade mora no ícone com a frase, na cor do estado (o tema do app não usa a faixa
 * colorida na borda), e a palavra diz o mesmo para quem não distingue a cor.
 */
import Button from 'primevue/button'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { iniciais } from '@/components/cadastro/useRotulosDoCadastro'
import { useRotulosDasReservas } from '@/components/hotel/reservas/useRotulosDasReservas'
import {
  diaDaParede,
  diasEntre,
  primeirasAtrasadas,
} from '@/components/hotel/rotina/rotina-do-hotel'
import { useRotulosDaRotina } from '@/components/hotel/rotina/useRotulosDaRotina'
import PetAvatar from '@/features/hotel/components/base/PetAvatar.vue'
import type { Hospede } from '@/service/parceiro/hotel-estadia-service'
import type { TarefaDaPrancheta } from '@/service/parceiro/hotel-rotina-service'
import { ESPECIE_DO_AVATAR } from '@/utils/parceiro/acesso-na-lista'

const props = defineProps<{
  hospede: Hospede
  /** O dia de hoje na parede da casa (`AAAA-MM-DD`). */
  hoje: string
  /** As atrasadas pela prancheta; `null` quando ela não pôde ser lida (vale a conta da lista). */
  atrasadas: readonly TarefaDaPrancheta[] | null
  /** As ocorrências graves sem contato com o responsável (do turno). */
  ocorrencias: number
  naInternacao?: boolean
  rotinaParada?: boolean
}>()
const emit = defineEmits<{ verAtrasadas: [] }>()

const { t } = useI18n()
const rotulos = useRotulosDasReservas()
const rotulosDaRotina = useRotulosDaRotina()

type Tom = 'risco' | 'atencao' | 'neutro'
type Atencao = {
  id: string
  icone: string
  tom: Tom
  texto: string
  dica?: string
  /** Abre a gaveta das atrasadas. */
  ver?: boolean
  /** Sem a prancheta, leva à Rotina. */
  para?: string
}

const ADAPTACAO = {
  TRANQUILO: { selo: '', icone: 'ph ph-smiley' },
  EM_ADAPTACAO: { selo: 'ui-selo--atencao', icone: 'ph ph-smiley-meh' },
  ESTRESSADO: { selo: 'ui-selo--risco', icone: 'ph ph-smiley-sad' },
} as const

const adaptacao = computed(() => ADAPTACAO[props.hospede.adaptacao] ?? ADAPTACAO.TRANQUILO)

const remedio = computed(() => props.hospede.alertas.includes('MEDICACAO'))

/** "hoje, 09:00", "ontem, 21:28" ou "9 de dez., 21:28": a hora como a casa a escreveu. */
function quando(iso: string) {
  const hora = iso.slice(11, 16)
  const distancia = diasEntre(props.hoje, diaDaParede(iso))
  if (distancia === 0) return t('estadiaDoHotel.hospedes.cartao.hojeAs', { hora })
  if (distancia === -1) return t('estadiaDoHotel.hospedes.cartao.ontemAs', { hora })
  if (distancia === 1) return t('estadiaDoHotel.hospedes.cartao.amanhaAs', { hora })
  return rotulos.quando(iso)
}

const saiHoje = computed(
  () => !props.hospede.atrasado && diaDaParede(props.hospede.saidaPrevista) === props.hoje,
)

function fraseDasAtrasadas(lista: readonly TarefaDaPrancheta[]) {
  const { mostradas, resto } = primeirasAtrasadas(lista)
  const nomes = mostradas.map((tarefa) => rotulosDaRotina.tarefa(tarefa, props.hoje)).join(', ')
  return resto
    ? t('rotinaDoHotel.atrasadas.fraseComResto', { tarefas: nomes, n: resto }, resto)
    : t('rotinaDoHotel.atrasadas.frase', { tarefas: nomes })
}

const atencoes = computed<Atencao[]>(() => {
  const h = props.hospede
  const itens: Atencao[] = []
  if (props.ocorrencias > 0)
    itens.push({
      id: 'ocorrencia',
      icone: 'ph ph-phone-call',
      tom: 'risco',
      texto: t(
        'estadiaDoHotel.hospedes.cartao.ocorrencia',
        { n: props.ocorrencias },
        props.ocorrencias,
      ),
    })
  if (props.rotinaParada)
    itens.push({
      id: 'parada',
      icone: 'ph ph-warning-octagon',
      tom: 'risco',
      texto: t('rotinaDoHotel.hospedes.rotinaParada'),
    })
  else if (h.atrasado)
    itens.push({
      id: 'saida',
      icone: 'ph ph-sign-out',
      tom: 'atencao',
      texto: t('estadiaDoHotel.hospedes.cartao.passouDaSaida'),
    })
  const lista = props.atrasadas
  if (lista?.length)
    itens.push({
      id: 'atrasadas',
      icone: 'ph ph-clock-countdown',
      tom: lista.some((tarefa) => tarefa.kind === 'MEDICACAO') ? 'risco' : 'atencao',
      texto: fraseDasAtrasadas(lista),
      ver: true,
    })
  else if (lista === null && (h.tarefas?.atrasadas ?? 0) > 0)
    itens.push({
      id: 'atrasadas',
      icone: 'ph ph-clock-countdown',
      tom: 'atencao',
      texto: t(
        'estadiaDoHotel.hospedes.tarefasAtrasadas',
        { n: h.tarefas?.atrasadas ?? 0 },
        h.tarefas?.atrasadas ?? 0,
      ),
      para: '/hotel/rotina',
    })
  if (h.boletimRetido)
    itens.push({
      id: 'boletim',
      icone: 'ph ph-envelope-simple',
      tom: 'atencao',
      texto: t('estadiaDoHotel.hospedes.cartao.boletim'),
      dica: t('estadiaDoHotel.hospedes.boletimRetidoDica'),
    })
  if (props.naInternacao)
    itens.push({
      id: 'internacao',
      icone: 'ph ph-first-aid-kit',
      tom: 'neutro',
      texto: t('rotinaDoHotel.hospedes.naInternacao'),
    })
  return itens
})

/** Sem nada pedindo atenção, e só quando se sabe (a prancheta ou o resumo da lista chegou). */
const emDia = computed(() => {
  if (atencoes.value.length) return ''
  if (props.atrasadas === null && !props.hospede.tarefas) return ''
  const proxima = props.hospede.tarefas?.proxima
  return proxima
    ? t('estadiaDoHotel.hospedes.cartao.emDiaProxima', { quando: quando(proxima) })
    : t('estadiaDoHotel.hospedes.cartao.emDia')
})
</script>

<template>
  <li class="cdh">
    <div class="cdh__quem">
      <PetAvatar
        :nome="hospede.pacienteNome"
        :iniciais="iniciais(hospede.pacienteNome)"
        :especie="ESPECIE_DO_AVATAR[hospede.especie] ?? null"
        :foto-url="hospede.fotoUrl"
        tamanho="lg"
      />
      <div class="cdh__titulos">
        <p class="cdh__linha-do-nome">
          <RouterLink
            :to="`/hotel/hospedagem/${hospede.hospedagemId}`"
            class="cdh__nome"
            :aria-label="
              t('estadiaDoHotel.hospedes.cartao.abrir', {
                nome: hospede.pacienteNome,
              })
            "
            >{{ hospede.pacienteNome }}</RouterLink
          >
          <span class="ui-selo" :class="adaptacao.selo">
            <i :class="adaptacao.icone" aria-hidden="true" />
            {{ t(`estadiaDoHotel.adaptacao.${hospede.adaptacao}`) }}
          </span>
          <span v-if="remedio" class="ui-selo ui-selo--contorno">
            <i class="ph ph-pill" aria-hidden="true" />
            {{ t('estadiaDoHotel.alerta.MEDICACAO') }}
          </span>
        </p>
        <p class="cdh__meta">
          {{ [rotulos.especie(hospede.especie), hospede.acomodacaoNome].join(' · ') }}
        </p>
      </div>
      <i class="ph ph-caret-right cdh__seta" aria-hidden="true" />
    </div>

    <dl class="cdh__estadia">
      <div class="cdh__fato">
        <dt>{{ t('estadiaDoHotel.hospedes.cartao.chegou') }}</dt>
        <dd class="ui-num">{{ quando(hospede.entradaEm) }}</dd>
      </div>
      <div
        class="cdh__fato"
        :class="{ 'cdh__fato--hoje': saiHoje, 'cdh__fato--passou': hospede.atrasado }"
      >
        <dt>
          {{
            hospede.atrasado
              ? t('estadiaDoHotel.hospedes.cartao.saidaPrevista')
              : t('estadiaDoHotel.hospedes.cartao.sai')
          }}
        </dt>
        <dd class="ui-num">{{ quando(hospede.saidaPrevista) }}</dd>
      </div>
    </dl>

    <ul v-if="atencoes.length" class="cdh__atencao">
      <li
        v-for="item in atencoes"
        :key="item.id"
        class="cdh__item"
        :class="`cdh__item--${item.tom}`"
        :title="item.dica"
      >
        <i :class="item.icone" class="cdh__icone" aria-hidden="true" />
        <span class="cdh__frase">{{ item.texto }}</span>
        <Button
          v-if="item.ver"
          type="button"
          size="small"
          severity="secondary"
          outlined
          class="cdh__acao"
          :label="t('rotinaDoHotel.atrasadas.ver')"
          :aria-label="t('rotinaDoHotel.atrasadas.verDe', { nome: hospede.pacienteNome })"
          @click="emit('verAtrasadas')"
        />
        <RouterLink v-else-if="item.para" v-slot="{ navigate }" :to="item.para" custom>
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            class="cdh__acao"
            :label="t('rotinaDoHotel.atrasadas.ver')"
            :aria-label="t('rotinaDoHotel.atrasadas.verDe', { nome: hospede.pacienteNome })"
            @click="navigate"
          />
        </RouterLink>
      </li>
    </ul>
    <p v-else-if="emDia" class="cdh__em-dia">
      <i class="ph ph-check-circle" aria-hidden="true" />
      <span>{{ emDia }}</span>
    </p>
  </li>
</template>

<style scoped>
.cdh {
  position: relative;
  display: grid;
  align-content: start;
  gap: 14px;
  min-width: 0;
  padding: 16px 18px 16px 20px;
  border-radius: 20px;
  background: var(--app-veu, var(--superficie-2));
  /*
   * A borda fecha o cartão (teste do Luís, 11/12/2026: "não consigo diferenciar quando começa e
   * termina cada card"). O véu sozinho mal aparece no branco, e o fio de dentro, mais forte que a
   * beira, emendava com o do vizinho numa linha só.
   */
  box-shadow: inset 0 0 0 1px var(--app-regua, var(--linha-suave));
  color: var(--tinta);
  transition: background-color var(--pj-tempo-curto, 140ms) ease-out;
}

.cdh:hover {
  background: var(--app-veu-forte, var(--superficie-3));
}

/* O foco do teclado no nome acende o cartão inteiro, que é o alvo. */
.cdh:has(.cdh__nome:focus-visible) {
  outline: 2px solid var(--p-focus-ring-color, var(--p-primary-color));
  outline-offset: 2px;
}

.cdh__quem {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.cdh__titulos {
  display: grid;
  flex: 1;
  gap: 4px;
  min-width: 0;
}

.cdh__linha-do-nome {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  margin: 0;
}

.cdh__nome {
  overflow-wrap: anywhere;
  color: var(--tinta);
  font-size: 16.5px;
  font-weight: 700;
  line-height: 1.25;
  text-decoration: none;
}

.cdh__nome:focus-visible {
  outline: none;
}

/* O link esticado: o cartão inteiro abre a estadia. */
.cdh__nome::after {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  content: '';
}

.cdh__meta {
  margin: 0;
  overflow: hidden;
  color: var(--tinta-2);
  font-size: 13.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cdh__seta {
  flex: none;
  align-self: flex-start;
  margin-top: 4px;
  color: var(--tinta-3);
  font-size: 16px;
  transition: transform var(--pj-tempo-curto, 140ms) ease-out;
}

.cdh:hover .cdh__seta {
  color: var(--tinta);
  transform: translateX(2px);
}

:dir(rtl) .cdh__seta {
  transform: scaleX(-1);
}

:dir(rtl) .cdh:hover .cdh__seta {
  transform: scaleX(-1) translateX(2px);
}

.cdh__estadia {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin: 0;
}

.cdh__fato {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.cdh__fato dt {
  color: var(--tinta-2);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.cdh__fato dd {
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.cdh__fato--hoje dd {
  color: var(--atencao-tinta);
}

.cdh__fato--passou dt,
.cdh__fato--passou dd {
  color: var(--risco-tinta);
}

.cdh__atencao {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 12px 0 0;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
  list-style: none;
}

.cdh__item {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.35;
}

.cdh__icone {
  flex: none;
  font-size: 17px;
}

.cdh__frase {
  flex: 1;
  min-width: 0;
  /* Sem o "4" sozinho na segunda linha quando a frase das atrasadas quebra. */
  text-wrap: pretty;
}

.cdh__item--risco {
  color: var(--risco-tinta);
}

.cdh__item--atencao {
  color: var(--atencao-tinta);
}

.cdh__item--neutro {
  color: var(--tinta-2);
}

/* O "Ver" fica acima do link esticado do cartão. */
.cdh__acao {
  position: relative;
  z-index: 1;
  flex: none;
}

.cdh__em-dia {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding-top: 12px;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
  color: var(--tinta-2);
  font-size: 13.5px;
}

.cdh__em-dia i {
  color: var(--ok-tinta);
  font-size: 17px;
}

@media (prefers-reduced-motion: reduce) {
  .cdh,
  .cdh__seta {
    transition: none;
  }
}
</style>
