<script setup lang="ts">
/**
 * Os acompanhamentos depois do atendimento (guia `preparo-e-acompanhamento.md`, PJ-WRVOH6): o que
 * os responsáveis contaram no app (melhor, igual ou pior, com apetite, fezes, urina e comentário),
 * do disparo mais recente, por cursor. A resposta é sempre "relato do responsável": nunca medição
 * da clínica.
 *
 * Os filtros moram na URL (`?situacao=PIOR&semContato=true` é o que o selo e o aviso de piora
 * abrem; `?pacienteId=` vem da linha do tempo da ficha). Ler é `agenda.ler` (a recepção vê a
 * lista); "Registrar contato" é `prontuario.escrever` com CRMV: a recepção não vê o botão.
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import ToggleSwitch from 'primevue/toggleswitch'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import '@/components/parceiro/estabelecimento/gaveta.css'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { invalidarPendenciasDoPortal } from '@/composables/usePendenciasDoPortal'
import {
  listarAcompanhamentos,
  SITUACOES,
  type Acompanhamento,
  type Situacao,
} from '@/service/parceiro/acompanhamento-service'

import ContatoDoAcompanhamentoGaveta from './ContatoDoAcompanhamentoGaveta.vue'
import {
  ICONE_DA_SITUACAO,
  ICONE_DO_STATUS,
  TOM_DA_SITUACAO,
  useRotulosDoAcompanhamento,
} from './useRotulosDoAcompanhamento'

const { t } = useI18n()
const toast = useToast()
const route = useRoute()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoAcompanhamento()

/* --------------------------------------------------------------------------- os filtros */

const TODAS = 'TODAS'
type FiltroDeSituacao = Situacao | typeof TODAS

const situacao = computed<FiltroDeSituacao>(() => {
  const pedida = route.query.situacao
  return typeof pedida === 'string' && (SITUACOES as readonly string[]).includes(pedida)
    ? (pedida as Situacao)
    : TODAS
})
const semContato = computed(() => route.query.semContato === 'true')
const pacienteId = computed(() =>
  typeof route.query.pacienteId === 'string' && route.query.pacienteId
    ? route.query.pacienteId
    : null,
)
const filtrando = computed(
  () => situacao.value !== TODAS || semContato.value || Boolean(pacienteId.value),
)

const opcoesDeSituacao = computed(() => [
  { valor: TODAS, rotulo: t('acompanhamento.lista.todas') },
  ...SITUACOES.map((valor) => ({ valor, rotulo: rotulos.situacao(valor) })),
])

function filtrar(mudanca: Record<string, string | null>) {
  const query: Record<string, string> = {}
  for (const [chave, valor] of Object.entries({ ...route.query, ...mudanca })) {
    if (typeof valor === 'string' && valor) query[chave] = valor
  }
  void router.replace({ query })
}

function trocarSituacao(valor: FiltroDeSituacao | null) {
  filtrar({ situacao: valor && valor !== TODAS ? valor : null })
}

function trocarSemContato(valor: boolean) {
  filtrar({ semContato: valor ? 'true' : null })
}

function limparFiltros() {
  void router.replace({ query: {} })
}

/* ------------------------------------------------------------------------------ a lista */

const itens = ref<Acompanhamento[]>([])
const cursor = ref<string | null>(null)
const carregando = ref(false)
const lido = ref(false)
const erro = ref('')
let pedido = 0

async function carregar(mais = false) {
  const meu = ++pedido
  carregando.value = true
  erro.value = ''

  try {
    const pagina = await listarAcompanhamentos(
      {
        situacao: situacao.value === TODAS ? null : situacao.value,
        semContato: semContato.value,
        pacienteId: pacienteId.value,
        cursor: mais ? cursor.value : null,
      },
      parceiroQuery(),
    )
    if (meu !== pedido) return
    itens.value = mais ? [...itens.value, ...pagina.itens] : pagina.itens
    cursor.value = pagina.proximoCursor
    lido.value = true
  } catch (err) {
    if (meu !== pedido) return
    erro.value = lerErroDoCadastro(err, t('acompanhamento.lista.erro')).mensagem
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

/* A rota é de módulo: o guarda do roteador já leu o contexto do parceiro antes de abrir. */
watch(
  () => [situacao.value, semContato.value, pacienteId.value] as const,
  () => void carregar(),
  { immediate: true },
)

/** O nome do paciente do filtro: o da primeira linha (a lista só traz ele). */
const nomeDoPaciente = computed(() => (pacienteId.value ? itens.value[0]?.paciente.nome : null))

/* --------------------------------------------------------------------------- o contato */

/** Registrar contato: quem escreve no prontuário, com a Clínica para escrever. */
const podeRegistrar = computed(
  () => Boolean(store.modulo('CLINICA')?.podeEscrever) && store.temPermissao('prontuario.escrever'),
)

const gavetaAberta = ref(false)
const escolhido = ref<Acompanhamento | null>(null)

function abrirContato(item: Acompanhamento) {
  escolhido.value = item
  gavetaAberta.value = true
}

function aoRegistrar(salvo: Acompanhamento) {
  /* Com "só sem contato", a linha sai; sem o filtro, fica com o contato. */
  itens.value = semContato.value
    ? itens.value.filter((item) => item.id !== salvo.id)
    : itens.value.map((item) => (item.id === salvo.id ? salvo : item))
  invalidarPendenciasDoPortal()
  toast.add({
    severity: 'success',
    summary: t('acompanhamento.contato.registrado', { nome: salvo.paciente.nome }),
    life: 4000,
  })
}

/* O contato já estava registrado (outra pessoa, outra aba): a lista relê para mostrar quem. */
function aoJaRegistrado() {
  invalidarPendenciasDoPortal()
  void carregar()
}

/* ------------------------------------------------------------------------------- o vazio */

const passos = computed<PassoDoGuia[]>(() => {
  const passo = (id: string, icone: string, acao?: PassoDoGuia['acao']): PassoDoGuia => ({
    id,
    icone,
    titulo: t(`acompanhamento.lista.guia.${id}.titulo`),
    texto: t(`acompanhamento.lista.guia.${id}.texto`),
    acao,
  })

  return [
    passo(
      'politica',
      'ph ph-sliders-horizontal',
      store.temPermissao('estabelecimento.editar')
        ? {
            rotulo: t('acompanhamento.lista.guia.politica.acao'),
            icone: 'ph ph-sliders-horizontal',
            to: { path: '/clinica/configuracao', query: { aba: 'acompanhamento' } },
          }
        : undefined,
    ),
    passo('finaliza', 'ph ph-stethoscope'),
    passo('responde', 'ph ph-chat-circle-dots'),
  ]
})

const tituloDoVazioFiltrado = computed(() =>
  situacao.value === 'PIOR' && semContato.value
    ? t('acompanhamento.lista.vazioPiora')
    : t('acompanhamento.lista.vazioFiltro'),
)

function icone(item: Acompanhamento) {
  return item.resposta ? ICONE_DA_SITUACAO[item.resposta.situacao] : ICONE_DO_STATUS[item.status]
}
</script>

<template>
  <UiPagina
    class="tela-acompanhamentos"
    :titulo="t('acompanhamento.lista.titulo')"
    :resumo="t('acompanhamento.lista.resumo')"
    icone="ph ph-chat-circle-dots"
  >
    <div class="ac">
      <div class="ac__filtros">
        <SelectButton
          :model-value="situacao"
          :options="opcoesDeSituacao"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          :aria-label="t('acompanhamento.lista.filtroSituacao')"
          @update:model-value="trocarSituacao"
        />
        <label class="ac__chave">
          <ToggleSwitch :model-value="semContato" @update:model-value="trocarSemContato" />
          <span>{{ t('acompanhamento.lista.soSemContato') }}</span>
        </label>
        <span v-if="pacienteId" class="ui-selo ac__paciente">
          <i class="ph ph-paw-print" aria-hidden="true" />
          {{
            nomeDoPaciente
              ? t('acompanhamento.lista.soDoPaciente', { nome: nomeDoPaciente })
              : t('acompanhamento.lista.soDeUmPaciente')
          }}
          <Button
            type="button"
            size="small"
            text
            rounded
            severity="secondary"
            icon="ph ph-x"
            :aria-label="t('acompanhamento.lista.todosOsPacientes')"
            @click="filtrar({ pacienteId: null })"
          />
        </span>
      </div>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('cadastro.tentarDeNovo')"
          @click="carregar()"
        />
      </p>

      <ul v-if="carregando && !lido" class="ui-lista ui-folha" aria-busy="true">
        <li v-for="n in 4" :key="n" class="ui-linha"><Skeleton width="18rem" height="1rem" /></li>
      </ul>

      <UiVazioIlustrado
        v-else-if="lido && !itens.length && !filtrando && !erro"
        icone="ph ph-chat-circle-dots"
        :titulo="t('acompanhamento.lista.vazio')"
        :texto="t('acompanhamento.lista.vazioTexto')"
        :guia-titulo="t('acompanhamento.lista.guia.titulo')"
        :passos="passos"
      />

      <section v-else-if="lido && !itens.length && !erro" class="ui-folha ui-vazio ac__vazio">
        <i class="ph ph-check-circle" aria-hidden="true" />
        <p>{{ tituloDoVazioFiltrado }}</p>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('acompanhamento.lista.verTodos')"
          @click="limparFiltros"
        />
      </section>

      <ul v-else-if="itens.length" class="ui-lista ui-folha" :aria-busy="carregando">
        <li v-for="item in itens" :key="item.id" class="ui-linha ac__item">
          <span
            class="ui-ladrilho ac__icone"
            :class="{ 'ac__icone--piora': item.resposta?.situacao === 'PIOR' && !item.contato }"
            aria-hidden="true"
            ><i :class="icone(item)"
          /></span>
          <span class="ui-linha__texto ac__texto">
            <strong class="ui-linha__titulo ac__titulo">
              <RouterLink :to="`/clinica/ficha/${item.paciente.id}`" class="ac__nome">{{
                item.paciente.nome
              }}</RouterLink>
              <span
                v-if="item.resposta"
                class="ui-selo"
                :class="TOM_DA_SITUACAO[item.resposta.situacao]"
                >{{ rotulos.situacao(item.resposta.situacao) }}</span
              >
              <span v-if="item.semCanalNoApp" class="ui-selo">{{
                t('acompanhamento.lista.semApp')
              }}</span>
            </strong>
            <span class="ui-linha__meta"
              >{{ rotulos.deOnde(item) }} · {{ rotulos.andamento(item) }}</span
            >

            <span v-if="item.resposta" class="ac__relato">
              <small class="ac__procedencia">{{ t('acompanhamento.relato.titulo') }}</small>
              <span v-if="rotulos.detalhesDoRelato(item.resposta)" class="ac__detalhes">{{
                rotulos.detalhesDoRelato(item.resposta)
              }}</span>
              <span v-if="item.resposta.comentario" class="ac__comentario"
                >“{{ item.resposta.comentario }}”</span
              >
            </span>

            <span v-if="item.contato" class="ac__contato">
              <i class="ph ph-check-circle" aria-hidden="true" />
              <span>
                {{ rotulos.contato(item.contato) }}
                <span v-if="item.contato.nota" class="ac__nota">
                  <i class="ph ph-lock-simple" :title="t('acompanhamento.contato.soNaClinica')" />
                  {{ item.contato.nota }}
                </span>
              </span>
            </span>
          </span>
          <span v-if="podeRegistrar && !item.contato" class="ui-linha__fim">
            <Button
              type="button"
              size="small"
              :severity="item.resposta?.situacao === 'PIOR' ? undefined : 'secondary'"
              :outlined="item.resposta?.situacao !== 'PIOR'"
              icon="ph ph-phone-call"
              :label="t('acompanhamento.contato.registrar')"
              :aria-label="t('acompanhamento.contato.registrarDe', { nome: item.paciente.nome })"
              @click="abrirContato(item)"
            />
          </span>
        </li>
      </ul>

      <Button
        v-if="cursor && itens.length"
        type="button"
        severity="secondary"
        outlined
        class="ac__mais"
        :label="t('acompanhamento.lista.verMais')"
        :loading="carregando"
        @click="carregar(true)"
      />
    </div>

    <ContatoDoAcompanhamentoGaveta
      v-if="podeRegistrar"
      v-model:visible="gavetaAberta"
      :item="escolhido"
      @registrou="aoRegistrar"
      @ja-registrado="aoJaRegistrado"
    />
  </UiPagina>
</template>

<style scoped>
.ac {
  display: grid;
  gap: 16px;
}

.ac__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 20px;
}

.ac__chave {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--tinta);
  font-size: 14px;
  cursor: pointer;
}

.ac__paciente {
  gap: 6px;
  padding-inline-end: 2px;
}

.ac__item {
  align-items: flex-start;
}

.ac__icone {
  flex: 0 0 auto;
}

/* A piora sem contato é o que pede alguém: a urgência mora no ícone. */
.ac__icone--piora {
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
}

.ac__texto {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.ac__titulo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

.ac__nome {
  color: inherit;
  text-decoration: none;
}

.ac__nome:hover,
.ac__nome:focus-visible {
  text-decoration: underline;
}

.ac__relato {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 10px;
  margin-top: 2px;
  color: var(--tinta);
  font-size: 13.5px;
  line-height: 1.45;
}

.ac__procedencia {
  color: var(--tinta-2);
  font-size: 11.5px;
  font-weight: 650;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.ac__comentario {
  flex-basis: 100%;
  overflow-wrap: anywhere;
}

.ac__contato {
  display: flex;
  align-items: baseline;
  gap: 6px;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.ac__contato > i {
  color: var(--ok-tinta, var(--tinta-2));
}

.ac__nota {
  display: block;
  color: var(--tinta);
  overflow-wrap: anywhere;
}

.ac__vazio {
  display: grid;
  justify-items: center;
  gap: 10px;
  text-align: center;
}

.ac__vazio > i {
  color: var(--tinta-2);
  font-size: 28px;
}

.ac__vazio p {
  margin: 0;
  color: var(--tinta);
  font-size: 14.5px;
}

.ac__mais {
  justify-self: start;
}
</style>
