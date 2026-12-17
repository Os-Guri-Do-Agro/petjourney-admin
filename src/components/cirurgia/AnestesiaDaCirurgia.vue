<script setup lang="ts">
/**
 * A anestesia da ficha cirúrgica (PJ-T5R6YP): a ficha anestésica (anestesista, técnica, via aérea,
 * peso da conta, início e fim) e os fármacos aplicados, cada um com a conta que a API fez.
 *
 * - Nada se apaga: o fármaco anulado fica riscado, com o motivo.
 * - Grava até a recuperação; depois da alta, só leitura.
 * - O fármaco registrado e o anulado voltam sozinhos: a lista troca o item, sem reler a ficha.
 */
import Button from 'primevue/button'
import Menu from 'primevue/menu'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  anularFarmaco,
  type Cirurgia,
  type Farmaco,
  type FarmacoRegistrado,
} from '@/service/parceiro/cirurgia-service'

import AnestesiaGaveta from './AnestesiaGaveta.vue'
import AnularRegistroGaveta from './AnularRegistroGaveta.vue'
import FarmacoGaveta from './FarmacoGaveta.vue'
import { horaDoIso, registroAberto } from './ficha-cirurgica'

const props = defineProps<{
  atendimentoId: string
  ficha: Cirurgia
  especie: string
  podeEscrever: boolean
  somenteLeitura: boolean
  tratarAlterada: (err: unknown) => Promise<boolean>
}>()
const emit = defineEmits<{ gravou: [ficha: Cirurgia]; farmaco: [registro: FarmacoRegistrado] }>()

const { t } = useI18n()
const rotulos = useRotulosDoCadastro()
const { parceiroQuery } = useParceiroPortal()

const anestesia = computed(() => props.ficha.anestesia)
const podeGravar = computed(
  () => props.podeEscrever && !props.somenteLeitura && registroAberto(props.ficha),
)

/* ---------------------------------------------------------------------- a ficha anestésica */

const gavetaDaFicha = ref(false)

const dados = computed(() => {
  const a = anestesia.value
  if (!a) return []
  return [
    { rotulo: t('cirurgia.anestesia.campo.anestesista'), valor: a.anestesistaNome ?? '-' },
    {
      rotulo: t('cirurgia.anestesia.campo.tecnica'),
      valor: t(`cirurgia.anestesia.tecnica.${a.tecnica}`),
    },
    {
      rotulo: t('cirurgia.anestesia.campo.viaAerea'),
      valor: t(`cirurgia.anestesia.viaAerea.${a.viaAerea}`),
    },
    {
      rotulo: t('cirurgia.anestesia.campo.peso'),
      valor: t('cirurgia.anestesia.pesoValor', {
        peso: rotulos.peso(a.pesoKg),
        origem: t(`cirurgia.anestesia.pesoOrigem.${a.pesoOrigem}`),
      }),
      nota: a.pesoDivergenteConfirmadoEm
        ? t('cirurgia.anestesia.pesoConfirmado', { hora: horaDoIso(a.pesoDivergenteConfirmadoEm) })
        : '',
    },
    {
      rotulo: t('cirurgia.anestesia.campo.inicio'),
      valor: a.inicioEm ? horaDoIso(a.inicioEm) : t('cirurgia.anestesia.aindaNao'),
      numero: Boolean(a.inicioEm),
    },
    {
      rotulo: t('cirurgia.anestesia.campo.fim'),
      valor: a.fimEm ? horaDoIso(a.fimEm) : t('cirurgia.anestesia.aindaNao'),
      numero: Boolean(a.fimEm),
    },
  ]
})

/* ---------------------------------------------------------------------------- os fármacos */

const gavetaDoFarmaco = ref(false)
const anulando = ref<Farmaco | null>(null)
const anularAberto = ref(false)
const menu = ref<InstanceType<typeof Menu> | null>(null)
const itensDoMenu = ref<{ label: string; icon: string; command: () => void }[]>([])

const vivos = computed(() => props.ficha.farmacos.filter((f) => !f.anuladoEm).length)

function num(valor: number | null, casas = 2) {
  if (valor === null) return ''
  return new Intl.NumberFormat(rotulos.intl(), { maximumFractionDigits: casas }).format(valor)
}

/** "2 mg/kg · 0,32 mL · Intravenosa": a dose, a quantidade e a via, como a API gravou. */
function doseDe(f: Farmaco) {
  const unidade = f.unidade ?? f.unidadeApresentacao
  return [
    f.mgPorKg !== null ? `${num(f.mgPorKg, 3)} mg/kg` : '',
    f.quantidade !== null && unidade
      ? `${num(f.quantidade, 3)} ${t(`clinico.bulario.api.unidade.${unidade}`, f.quantidade)}`
      : '',
    t(`clinico.bulario.api.via.${f.via}`),
  ]
    .filter(Boolean)
    .join(' · ')
}

function quemDe(f: Farmaco) {
  return [horaDoIso(f.aplicadoEm), f.aplicadoPorNome ?? t('cirurgia.alguem')].join(' · ')
}

function abrirMenu(evento: Event, f: Farmaco) {
  itensDoMenu.value = [
    {
      label: t('cirurgia.farmaco.anular'),
      icon: 'ph ph-prohibit',
      command: () => {
        anulando.value = f
        anularAberto.value = true
      },
    },
  ]
  menu.value?.toggle(evento)
}

const descricaoDoAnulado = computed(() =>
  anulando.value
    ? `${anulando.value.medicamentoNome}, ${horaDoIso(anulando.value.aplicadoEm)}`
    : '',
)

function anular(motivo: string, chave: string) {
  return anularFarmaco(props.atendimentoId, anulando.value!.id, motivo, chave, parceiroQuery())
}
</script>

<template>
  <div class="ac">
    <!-- A ficha anestésica: o que se grava uma vez e o peso que entra na conta. -->
    <section class="ui-folha ui-cartao" aria-labelledby="ac-ficha">
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-syringe" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="ac-ficha" class="ui-cartao__titulo">{{ t('cirurgia.anestesia.titulo') }}</h2>
          <p class="ui-cartao__descricao">
            {{ anestesia ? t('cirurgia.anestesia.descricao') : t('cirurgia.anestesia.vazia') }}
          </p>
        </span>
        <span v-if="podeGravar" class="ui-cartao__acoes">
          <Button
            type="button"
            size="small"
            :severity="anestesia ? 'secondary' : undefined"
            :outlined="Boolean(anestesia)"
            :icon="anestesia ? 'ph ph-pencil-simple' : 'ph ph-plus'"
            :label="anestesia ? t('cirurgia.anestesia.editar') : t('cirurgia.anestesia.preencher')"
            @click="gavetaDaFicha = true"
          />
        </span>
      </header>
      <template v-if="anestesia">
        <dl class="ac__dados">
          <div v-for="d in dados" :key="d.rotulo" class="ac__dado">
            <dt>{{ d.rotulo }}</dt>
            <dd :class="{ 'ui-num': d.numero }">
              {{ d.valor }}
              <small v-if="d.nota" class="ac__nota">{{ d.nota }}</small>
            </dd>
          </div>
        </dl>
        <p v-if="anestesia.observacao" class="ac__observacao">
          <strong>{{ t('cirurgia.anestesia.campo.observacao') }}</strong>
          <span>{{ anestesia.observacao }}</span>
        </p>
      </template>
    </section>

    <!-- Os fármacos, na ordem em que foram aplicados. -->
    <section class="ui-folha ui-cartao" aria-labelledby="ac-farmacos">
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-pill" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="ac-farmacos" class="ui-cartao__titulo">{{ t('cirurgia.farmaco.titulo') }}</h2>
          <p class="ui-cartao__descricao">
            {{ anestesia ? t('cirurgia.farmaco.descricao') : t('cirurgia.farmaco.semFicha') }}
          </p>
        </span>
        <span v-if="ficha.farmacos.length" class="ac__contagem ui-num">
          {{ t('cirurgia.farmaco.contagem', { n: vivos }, vivos) }}
        </span>
        <span v-if="podeGravar && anestesia" class="ui-cartao__acoes">
          <Button
            type="button"
            size="small"
            icon="ph ph-plus"
            :label="t('cirurgia.farmaco.registrar')"
            @click="gavetaDoFarmaco = true"
          />
        </span>
      </header>
      <ul v-if="ficha.farmacos.length" class="ui-lista">
        <li v-for="f in ficha.farmacos" :key="f.id">
          <div class="ui-linha ac__linha" :class="{ 'ac__linha--anulada': f.anuladoEm }">
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo">
                {{ f.medicamentoNome }}
                <span class="ac__momento">{{ t(`cirurgia.farmaco.momento.${f.momento}`) }}</span>
              </strong>
              <span class="ui-linha__meta ui-num">{{ doseDe(f) }}</span>
              <span v-if="f.mgReal !== null" class="ac__recebe ui-num">
                {{ t('cirurgia.farmaco.recebe', { mg: num(f.mgReal) }) }}
              </span>
              <span class="ui-linha__meta">{{ quemDe(f) }}</span>
              <span v-if="f.controladoForaDoSistema && !f.anuladoEm" class="ac__nota">
                <i class="ph ph-lock-key" aria-hidden="true" />
                {{ t('cirurgia.farmaco.controlado') }}
              </span>
              <span v-if="f.anuladoEm" class="ac__nota">
                <i class="ph ph-prohibit" aria-hidden="true" />
                {{ t('cirurgia.farmaco.anulado', { motivo: f.motivoDaAnulacao ?? '' }) }}
              </span>
            </span>
            <Button
              v-if="podeGravar && !f.anuladoEm"
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-dots-three"
              aria-haspopup="menu"
              :aria-label="t('cirurgia.farmaco.acoes', { nome: f.medicamentoNome })"
              @click="abrirMenu($event, f)"
            />
          </div>
        </li>
      </ul>
      <p v-else-if="anestesia" class="ac__vazio">{{ t('cirurgia.farmaco.vazio') }}</p>
    </section>

    <Menu ref="menu" :model="itensDoMenu" popup />
    <AnestesiaGaveta
      v-model:visible="gavetaDaFicha"
      :atendimento-id="atendimentoId"
      :ficha="ficha"
      :tratar-alterada="tratarAlterada"
      @gravou="emit('gravou', $event)"
    />
    <FarmacoGaveta
      v-model:visible="gavetaDoFarmaco"
      :atendimento-id="atendimentoId"
      :ficha="ficha"
      :especie="especie"
      @registrou="emit('farmaco', $event)"
    />
    <AnularRegistroGaveta
      v-model:visible="anularAberto"
      :titulo="t('cirurgia.farmaco.anularTitulo')"
      :descricao="descricaoDoAnulado"
      :anular="anular"
      @anulou="emit('farmaco', $event)"
    />
  </div>
</template>

<style scoped>
.ac {
  display: grid;
  gap: 16px;
}

.ac__dados {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
  gap: 14px 24px;
  margin: 0;
  padding: 16px 24px 18px;
}

.ac__dado {
  display: grid;
  gap: 2px;
}

.ac__dado dt {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.ac__dado dd {
  display: grid;
  gap: 2px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.ac__observacao {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0 24px 18px;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.5;
}

.ac__observacao strong {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 400;
}

.ac__contagem {
  color: var(--tinta-2);
  font-size: 13px;
  white-space: nowrap;
}

.ac__linha {
  min-height: 0;
  padding-block: 12px;
}

.ac__linha--anulada .ui-linha__titulo,
.ac__linha--anulada .ui-linha__meta,
.ac__linha--anulada .ac__recebe {
  color: var(--tinta-3);
  text-decoration: line-through;
}

.ac__momento {
  margin-inline-start: 8px;
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 500;
}

.ac__recebe {
  color: var(--tinta);
  font-size: 13.5px;
  font-weight: 600;
}

.ac__nota {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 400;
}

.ac__vazio {
  margin: 0;
  padding: 14px 24px 18px;
  color: var(--tinta-2);
  font-size: 13.5px;
}
</style>
