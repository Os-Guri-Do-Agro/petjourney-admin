<script setup lang="ts">
/**
 * As reservas do hotel pela API (E7-02, PJ-28JU4U): a lista (o que está vendido), a grade (a
 * ocupação de 14 dias) e a lista de espera, num controle logo abaixo do título (`?vista=`; a lista
 * é o endereço limpo). "Nova reserva" abre a gaveta; a reserva criada abre o detalhe.
 *
 * A casa (`GET /catalogos`) é lida uma vez: dela vêm os corredores do mapa, os serviços ativos, a
 * política (as horas padrão) e os tipos da lista de espera.
 *
 * Teste do Luís, 10/12/2026: "Nova reserva" não fica só apagado enquanto a casa não chega: gira
 * (`loading`) e, se a leitura falhou, o toque lê de novo e abre a gaveta. As três vistas ficam vivas
 * ao trocar (`KeepAlive`): a volta mostra o que já estava, esmaecido enquanto relê.
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import { useToast } from 'primevue/usetoast'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import UiPagina from '@/components/ui/UiPagina.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { lerCasa, type CasaDoHotel } from '@/service/parceiro/hotel-casa-service'
import type { Espera, Reserva } from '@/service/parceiro/hotel-reservas-service'

import EsperaDoHotel from './EsperaDoHotel.vue'
import GradeDeReservas from './GradeDeReservas.vue'
import ListaDeReservas from './ListaDeReservas.vue'
import NovaReservaGaveta, { type InicioDaReserva } from './NovaReservaGaveta.vue'

const VISTAS = ['lista', 'grade', 'espera'] as const
type Vista = (typeof VISTAS)[number]

const { t } = useI18n()
const toast = useToast()
const route = useRoute()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()

const reserva = computed(
  () => Boolean(store.modulo('HOTEL')?.podeEscrever) && store.temPermissao('hotel.reserva'),
)

const vista = computed<Vista>({
  get: () => {
    const pedida = route.query.vista
    return typeof pedida === 'string' && (VISTAS as readonly string[]).includes(pedida)
      ? (pedida as Vista)
      : 'lista'
  },
  set: (nova) => {
    const query = { ...route.query }
    if (nova === 'lista') delete query.vista
    else query.vista = nova
    void router.replace({ query })
  },
})
const opcoes = computed(() =>
  VISTAS.map((valor) => ({ valor, rotulo: t(`reservasDoHotel.vistas.${valor}`) })),
)

const casa = ref<CasaDoHotel | null>(null)
/** Uma leitura da casa por vez: a de antemão e a do toque usam a mesma. */
let leitura: Promise<CasaDoHotel> | null = null
function lerACasa() {
  leitura ??= lerCasa(parceiroQuery())
    .then((c) => (casa.value = c))
    .finally(() => (leitura = null))
  return leitura
}

/** O toque no "Nova reserva" esperando a casa: só aí o botão gira. */
const abrindoNova = ref(false)

/** A casa para a gaveta; falhando, avisa com o erro da API e devolve `null` (o toque lê de novo). */
async function garantirCasa() {
  if (casa.value) return casa.value
  abrindoNova.value = true
  try {
    return await lerACasa()
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: t('reservasDoHotel.nova.erroCasa'),
      detail: lerErroDoCadastro(err, t('reservasDoHotel.nova.erroCasa')).mensagem,
      life: 6000,
    })
    return null
  } finally {
    abrindoNova.value = false
  }
}

/*
 * A casa é lida de antemão, sem girar nada (a gaveta abre na hora do toque); se falhar, o toque
 * lê de novo e avisa. Veio de um "Nova reserva" de outra tela (o guia dos Hóspedes, 17/11/2026)
 * com `?novo=1`: a gaveta abre já aqui para o balcão, e o pedido sai da URL (recarregar não reabre).
 */
onMounted(async () => {
  await lerACasa().catch(() => null)
  if (route.query.novo !== '1') return
  if (reserva.value) void nova()
  const query = { ...route.query }
  delete query.novo
  void router.replace({ query })
})

const novaAberta = ref(false)
const inicio = ref<InicioDaReserva | null>(null)

async function nova(espera: Espera | null = null) {
  if (!(await garantirCasa())) return
  inicio.value = espera
    ? {
        esperaId: espera.id,
        paciente: { id: espera.pacienteId, nome: espera.pacienteNome },
        entrada: espera.entradaDesejada,
        saida: espera.saidaDesejada,
      }
    : null
  novaAberta.value = true
}

function criada(r: Reserva) {
  void router.push(`/hotel/reserva/${r.id}`)
}
</script>

<template>
  <UiPagina :titulo="t('reservasDoHotel.titulo')" icone="ph ph-calendar-blank">
    <div class="rh">
      <div class="rh__topo">
        <SelectButton
          v-model="vista"
          :options="opcoes"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          :aria-label="t('reservasDoHotel.vistas.rotulo')"
        />
        <Button
          v-if="reserva"
          type="button"
          icon="ph ph-plus"
          :label="t('reservasDoHotel.nova.titulo')"
          :loading="abrindoNova"
          @click="nova()"
        />
      </div>

      <KeepAlive>
        <ListaDeReservas v-if="vista === 'lista'" :pode-reservar="reserva" @nova="nova()" />
        <GradeDeReservas v-else-if="vista === 'grade'" />
        <EsperaDoHotel
          v-else
          :tipos="casa?.tipos ?? []"
          :pode-reservar="reserva"
          @reservar="nova"
        />
      </KeepAlive>
    </div>

    <NovaReservaGaveta
      v-if="casa && reserva"
      v-model:visible="novaAberta"
      :casa="casa"
      :inicio="inicio"
      @criada="criada"
    />
  </UiPagina>
</template>

<style scoped>
.rh {
  display: grid;
  gap: 20px;
}

.rh__topo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
</style>
