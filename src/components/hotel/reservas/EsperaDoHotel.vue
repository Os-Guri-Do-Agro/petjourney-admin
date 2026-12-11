<script setup lang="ts">
/**
 * A lista de espera do hotel (E7-02b, guia e7 32): as vivas por entrada desejada. Ofertar avisa
 * que abriu vaga, mas não segura a baia (a oferta vencida aparece como "Expirada"); reservar cria a
 * reserva com `esperaId` e a espera vira "Convertida" junto; desistir tira da lista.
 *
 * A resposta de cada ação (teste do Luís, 10/12/2026, "a reação ao evento está muito pobre"): a
 * primeira leitura em esqueleto; ofertar e tirar com o botão girando e a lista esmaecida até a
 * resposta, que já muda a linha na hora; um aviso (toast) dizendo o que aconteceu ou o erro da API.
 */
import Button from 'primevue/button'
import { useToast } from 'primevue/usetoast'
import { computed, onActivated, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import UiAtualizando from '@/components/ui/UiAtualizando.vue'
import UiLinhasCarregando from '@/components/ui/UiLinhasCarregando.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import type { TipoDaCasa } from '@/service/parceiro/hotel-casa-service'
import {
  desistirDaEspera,
  listarEspera,
  OFERTA_HORAS_PADRAO,
  ofertarEspera,
  type Espera,
} from '@/service/parceiro/hotel-reservas-service'

import EsperaGaveta from './EsperaGaveta.vue'
import { useRotulosDasReservas } from './useRotulosDasReservas'
import '@/components/hotel/casa/casa.css'

const props = defineProps<{ tipos: TipoDaCasa[]; podeReservar: boolean }>()
const emit = defineEmits<{ reservar: [espera: Espera] }>()

const { t } = useI18n()
const toast = useToast()
const rotulos = useRotulosDasReservas()
const { parceiroQuery } = useParceiroPortal()

const itens = ref<Espera[]>([])
const truncado = ref(false)
/** Já houve uma leitura boa: daí em diante, reler esmaece a lista em vez de mostrar o esqueleto. */
const lida = ref(false)
const carregando = ref(false)
const erro = ref('')
/** A linha e a ação em andamento (o botão dela gira; a lista esmaece). */
const mexendo = ref<{ id: string; acao: 'ofertar' | 'desistir' } | null>(null)

async function carregar() {
  carregando.value = true
  erro.value = ''
  try {
    const lista = await listarEspera(null, parceiroQuery())
    itens.value = lista.itens
    truncado.value = lista.truncado
    lida.value = true
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('reservasDoHotel.espera.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

onMounted(() => void carregar())
/* Viva no `KeepAlive` das vistas: ao voltar para a Espera, relê por cima do que já estava. */
let ativada = false
onActivated(() => {
  if (ativada) void carregar()
  ativada = true
})

const nomeDoTipo = computed(() => new Map(props.tipos.map((tp) => [tp.id, tp.nome])))

function meta(e: Espera) {
  return [
    rotulos.especie(e.especie),
    e.tiposAceitos.length
      ? e.tiposAceitos
          .map((id) => nomeDoTipo.value.get(id) ?? '')
          .filter(Boolean)
          .join(', ')
      : t('reservasDoHotel.espera.qualquerTipo'),
  ]
    .filter(Boolean)
    .join(' · ')
}

const periodo = (e: Espera) =>
  t('reservasDoHotel.periodo', {
    de: rotulos.dia(e.entradaDesejada),
    ate: rotulos.dia(e.saidaDesejada),
  })

/** A ordem da API: a entrada desejada mais perto primeiro. */
function porEntrada(a: Espera, b: Espera) {
  return a.entradaDesejada.localeCompare(b.entradaDesejada) || a.criadoEm.localeCompare(b.criadoEm)
}

async function ofertar(e: Espera) {
  mexendo.value = { id: e.id, acao: 'ofertar' }
  try {
    const feita = await ofertarEspera(e.id, OFERTA_HORAS_PADRAO, parceiroQuery())
    itens.value = itens.value.map((x) => (x.id === e.id ? { ...x, ...feita } : x))
    toast.add({
      severity: 'success',
      summary: t('reservasDoHotel.espera.ofertada', { nome: e.pacienteNome }),
      detail: feita.ofertaExpiraEm
        ? t('reservasDoHotel.espera.expiraEm', { quando: rotulos.quando(feita.ofertaExpiraEm) })
        : undefined,
      life: 4000,
    })
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: t('reservasDoHotel.espera.erroOfertar', { nome: e.pacienteNome }),
      detail: lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem,
      life: 6000,
    })
    /* A espera pode ter mudado do outro lado (já resolvida): a lista relê. */
    await carregar()
  } finally {
    mexendo.value = null
  }
}

async function desistir(e: Espera) {
  mexendo.value = { id: e.id, acao: 'desistir' }
  try {
    await desistirDaEspera(e.id, parceiroQuery())
    itens.value = itens.value.filter((x) => x.id !== e.id)
    toast.add({
      severity: 'success',
      summary: t('reservasDoHotel.espera.desistiu', { nome: e.pacienteNome }),
      life: 4000,
    })
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: t('reservasDoHotel.espera.erroDesistir', { nome: e.pacienteNome }),
      detail: lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem,
      life: 6000,
    })
    await carregar()
  } finally {
    mexendo.value = null
  }
}

/** A gaveta devolve a espera criada: ela entra na lista na hora, no lugar da data dela. */
function aoCriar(espera: Espera) {
  itens.value = [...itens.value.filter((x) => x.id !== espera.id), espera].sort(porEntrada)
  toast.add({
    severity: 'success',
    summary: t('reservasDoHotel.espera.criada', { nome: espera.pacienteNome }),
    detail: periodo(espera),
    life: 4000,
  })
}

const vivas = (e: Espera) => ['AGUARDANDO', 'OFERTADA', 'EXPIRADA'].includes(e.status)
const novaAberta = ref(false)

defineExpose({ carregar })
</script>

<template>
  <section
    class="ui-folha ui-cartao"
    aria-labelledby="espera-titulo"
    :aria-busy="carregando || mexendo !== null"
  >
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-hourglass" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="espera-titulo" class="ui-cartao__titulo">
          {{ t('reservasDoHotel.espera.titulo') }}
        </h2>
        <p class="ui-cartao__descricao">{{ t('reservasDoHotel.espera.descricao') }}</p>
      </span>
      <Button
        v-if="podeReservar"
        type="button"
        size="small"
        icon="ph ph-plus"
        :label="t('reservasDoHotel.espera.nova')"
        @click="novaAberta = true"
      />
    </header>

    <!-- A primeira leitura: o esqueleto das linhas, nunca a lista vazia que depois enche. -->
    <UiLinhasCarregando
      v-if="!lida && carregando"
      :linhas="3"
      com-acao
      :rotulo="t('reservasDoHotel.espera.carregando')"
    />

    <div v-else-if="!lida && erro" class="es-lista__erro" role="alert">
      <p class="eg__erro">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
      <Button
        type="button"
        size="small"
        severity="secondary"
        outlined
        icon="ph ph-arrow-clockwise"
        :label="t('common.tryAgain')"
        @click="carregar"
      />
    </div>

    <UiAtualizando v-else :ativo="carregando || mexendo !== null">
      <p v-if="erro" class="ca__erro" role="alert">{{ erro }}</p>
      <p v-if="truncado" class="ca__nota">{{ t('reservasDoHotel.espera.truncado') }}</p>
      <UiVazioIlustrado
        v-if="!itens.length"
        aninhado
        icone="ph ph-hourglass"
        :titulo="t('reservasDoHotel.espera.vazio')"
        :texto="t('reservasDoHotel.espera.vazioTexto')"
      >
        <template v-if="podeReservar" #acao>
          <Button
            type="button"
            icon="ph ph-plus"
            :label="t('reservasDoHotel.espera.nova')"
            @click="novaAberta = true"
          />
        </template>
      </UiVazioIlustrado>

      <TransitionGroup v-else tag="ul" name="es-linha" class="ui-lista">
        <li v-for="e in itens" :key="e.id" class="ui-linha">
          <span class="ui-linha__texto">
            <span class="ca__nome">
              <strong class="ui-linha__titulo">{{ e.pacienteNome }}</strong>
              <span
                class="ui-selo"
                :class="{
                  'ui-selo--atencao': e.status === 'OFERTADA',
                  'ui-selo--contorno': e.status === 'EXPIRADA',
                }"
                >{{ rotulos.espera(e.status) }}</span
              >
            </span>
            <span class="ui-linha__meta es-lista__periodo">
              <i class="ph ph-calendar-blank" aria-hidden="true" />
              {{ periodo(e) }}
            </span>
            <span class="ui-linha__meta">{{ meta(e) }}</span>
            <span v-if="e.status === 'OFERTADA' && e.ofertaExpiraEm" class="ui-linha__meta">
              {{
                t('reservasDoHotel.espera.expiraEm', { quando: rotulos.quando(e.ofertaExpiraEm) })
              }}
            </span>
            <span v-if="e.observacao" class="ui-linha__meta">{{ e.observacao }}</span>
          </span>
          <span v-if="podeReservar && vivas(e)" class="ui-linha__fim ca__acoes">
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-calendar-plus"
              :label="t('reservasDoHotel.espera.reservar')"
              :disabled="mexendo !== null"
              @click="emit('reservar', e)"
            />
            <Button
              v-if="e.status !== 'OFERTADA'"
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-bell-ringing"
              :label="t('reservasDoHotel.espera.ofertar')"
              :loading="mexendo?.id === e.id && mexendo.acao === 'ofertar'"
              :disabled="mexendo !== null"
              @click="ofertar(e)"
            />
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-x"
              :aria-label="t('reservasDoHotel.espera.desistir', { nome: e.pacienteNome })"
              :title="t('reservasDoHotel.espera.desistir', { nome: e.pacienteNome })"
              :loading="mexendo?.id === e.id && mexendo.acao === 'desistir'"
              :disabled="mexendo !== null"
              @click="desistir(e)"
            />
          </span>
        </li>
      </TransitionGroup>
    </UiAtualizando>

    <EsperaGaveta v-model:visible="novaAberta" :tipos="tipos" @criada="aoCriar" />
  </section>
</template>

<style scoped>
.es-lista__erro {
  display: grid;
  justify-items: start;
  gap: 12px;
  padding: 4px 10px 14px;
}

.es-lista__periodo {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tinta);
  font-weight: 500;
}

.es-lista__periodo i {
  color: var(--tinta-2);
}

/* A linha que entra ou sai da lista: o movimento diz o que mudou (Regra 4). */
.es-linha-enter-active,
.es-linha-leave-active {
  transition:
    opacity 180ms ease-out,
    transform 180ms ease-out;
}

.es-linha-enter-from,
.es-linha-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@media (prefers-reduced-motion: reduce) {
  .es-linha-enter-active,
  .es-linha-leave-active {
    transition: none;
  }
}
</style>
