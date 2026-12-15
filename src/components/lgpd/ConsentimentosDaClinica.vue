<script setup lang="ts">
/**
 * LGPD › Consentimentos (PJ-KLSP99; guia `lgpd-da-clinica.md`, seção 1): tudo o que os responsáveis
 * aceitaram ou recusaram na clínica, nos seis tipos. É a prova que a clínica apresenta ao titular ou
 * à ANPD. Abre para quem tem `lgpd.gerir` (o dono e o gestor).
 *
 * - Filtros: tipo, situação, período e cliente. Sem período, a API usa os últimos 90 dias; até 366
 *   (400 `LGPD_PERIODO_INVALIDO`, com a frase da API junto do período).
 * - A lista vem do mais novo, com cursor; `CURSOR_INVALIDO` relê do começo.
 * - "Exportar CSV" baixa o mesmo filtro (separador `;`, BOM UTF-8), até 10.000 linhas (422
 *   `LGPD_RELATORIO_GRANDE_DEMAIS`, com a frase da API: diminuir o período).
 * - Casos especiais: "Anonimizado" no nome (o cliente pediu a exclusão: sem animal e sem quem
 *   assinou), "Responsável anterior" sem nome (o animal mudou de dono) e "não registrada" na versão
 *   do texto dos dois tipos do app.
 */
import AutoComplete from 'primevue/autocomplete'
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import Select from 'primevue/select'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useListaAoClicar } from '@/components/cadastro/useListaAoClicar'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import type { Aba } from '@/navegacao/espacos'
import { ApiError } from '@/service/api'
import {
  baixarCsvDosConsentimentos,
  ESTADOS_DE_CONSENTIMENTO,
  listarConsentimentos,
  nomeDoCsv,
  salvarArquivo,
  TIPOS_DE_CONSENTIMENTO,
  type EstadoDoConsentimento,
  type LinhaDeConsentimento,
  type TipoDeConsentimento,
} from '@/service/parceiro/lgpd-service'
import { listarClientes, type ClienteDaLista } from '@/service/parceiro/pacientes-service'

import {
  diaEHoraDaClinica,
  linhaAnonimizada,
  useRotulosDaLgpd,
  versaoNaoRegistrada,
} from './useRotulosDaLgpd'

const props = withDefaults(defineProps<{ abas?: Aba[]; abaAtual?: string | null }>(), {
  abas: () => [],
  abaAtual: null,
})

const POR_PAGINA = 50

const { t } = useI18n()
const rotulos = useRotulosDaLgpd()
const { store, ensureContext, parceiroQuery } = useParceiroPortal()

const podeVer = computed(() => store.temPermissao('lgpd.gerir'))
/* Antes do contexto, a permissão ainda não chegou: o cadeado só depois de saber. */
const contextoPronto = computed(() => store.loadState !== 'idle' && store.loadState !== 'loading')

/* ------------------------------------------------------------------------------ filtros */

const tipo = ref<TipoDeConsentimento | null>(null)
const estado = ref<EstadoDoConsentimento | null>(null)
const periodo = ref<Array<Date | null> | null>(null)
const cliente = ref<ClienteDaLista | string | null>(null)
const sugestoes = ref<ClienteDaLista[]>([])

const opcoesDeTipo = computed(() =>
  TIPOS_DE_CONSENTIMENTO.map((valor) => ({ valor, rotulo: rotulos.tipo(valor) })),
)
const opcoesDeEstado = computed(() =>
  ESTADOS_DE_CONSENTIMENTO.map((valor) => ({ valor, rotulo: rotulos.estado(valor) })),
)

const { campo: campoDoCliente, abrirLista } = useListaAoClicar()

async function buscarClientes(evento: { query: string }) {
  try {
    const pagina = await listarClientes({ q: evento.query, limit: 20 }, parceiroQuery())
    sugestoes.value = pagina.itens
  } catch {
    sugestoes.value = []
  }
}

/** O cliente escolhido (o texto solto, antes de escolher, não filtra). */
const clienteEscolhido = computed(() =>
  cliente.value && typeof cliente.value === 'object' ? cliente.value : null,
)

const comFiltro = computed(() =>
  Boolean(tipo.value || estado.value || periodo.value?.[0] || clienteEscolhido.value),
)

/** O dia do calendário (`AAAA-MM-DD`): o DatePicker devolve meia-noite no relógio de quem olha. */
function diaDoCalendario(data: Date) {
  const mes = String(data.getMonth() + 1).padStart(2, '0')
  const d = String(data.getDate()).padStart(2, '0')
  return `${data.getFullYear()}-${mes}-${d}`
}

function filtros() {
  const [inicio, fim] = periodo.value ?? []
  return {
    tipo: tipo.value,
    estado: estado.value,
    de: inicio ? diaDoCalendario(inicio) : null,
    ate: inicio ? diaDoCalendario(fim ?? inicio) : null,
    clienteId: clienteEscolhido.value?.id ?? null,
  }
}

function limparFiltros() {
  tipo.value = null
  estado.value = null
  periodo.value = null
  cliente.value = null
}

function limparPeriodo() {
  periodo.value = null
}

/* ------------------------------------------------------------------------------ leitura */

const linhas = ref<LinhaDeConsentimento[]>([])
const proximoCursor = ref<string | null>(null)
/** O período que a API usou na última leitura (sem filtro, os últimos 90 dias). */
const periodoLido = ref<{ de: string; ate: string } | null>(null)
const carregando = ref(false)
const carregandoMais = ref(false)
const carregado = ref(false)
const erro = ref('')
const codigoDoErro = ref('')
const semPermissao = ref(false)

let pedido = 0

async function carregar() {
  const meu = ++pedido

  carregando.value = true
  erro.value = ''
  codigoDoErro.value = ''
  avisoDoCsv.value = ''

  try {
    await ensureContext()
    const pagina = await listarConsentimentos({ ...filtros(), limit: POR_PAGINA }, parceiroQuery())

    /* Um filtro trocado no meio do caminho já pediu outra página: esta chegou tarde. */
    if (meu !== pedido) return

    linhas.value = pagina.itens
    proximoCursor.value = pagina.proximoCursor
    periodoLido.value = { de: pagina.de, ate: pagina.ate }
    carregado.value = true
  } catch (err) {
    if (meu !== pedido) return

    semPermissao.value = err instanceof ApiError && err.statusCode === 403
    const lido = lerErroDoCadastro(err, t('lgpd.consentimentos.erro'))
    codigoDoErro.value = lido.codigo
    erro.value = lido.mensagem
    linhas.value = []
    proximoCursor.value = null
    /* O período lido era o da leitura anterior: o resumo não fala dele com a lista em erro. */
    periodoLido.value = null
    carregado.value = true
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

async function carregarMais() {
  if (!proximoCursor.value || carregandoMais.value) return

  const meu = pedido
  carregandoMais.value = true

  try {
    const pagina = await listarConsentimentos(
      { ...filtros(), cursor: proximoCursor.value, limit: POR_PAGINA },
      parceiroQuery(),
    )

    if (meu !== pedido) return

    linhas.value = [...linhas.value, ...pagina.itens]
    proximoCursor.value = pagina.proximoCursor
  } catch (err) {
    if (meu !== pedido) return

    /* Cursor de outro filtro ou adulterado: a lista volta do começo. */
    if (err instanceof ApiError && err.codigo === 'CURSOR_INVALIDO') {
      void carregar()
      return
    }

    erro.value = lerErroDoCadastro(err, t('lgpd.consentimentos.erro')).mensagem
  } finally {
    carregandoMais.value = false
  }
}

watch([tipo, estado, clienteEscolhido], () => {
  if (podeVer.value) void carregar()
})

/* O período pede a lista com as duas pontas escolhidas; com uma só, quando o calendário fecha. */
watch(periodo, (atual) => {
  if (!podeVer.value) return
  if (!atual?.[0] || atual[1]) void carregar()
})

function aoFecharPeriodo() {
  if (periodo.value?.[0] && !periodo.value[1]) void carregar()
}

onMounted(async () => {
  await ensureContext()
  if (podeVer.value) void carregar()
})

/* ------------------------------------------------------------------------------ CSV */

const exportando = ref(false)
const avisoDoCsv = ref('')

async function exportarCsv() {
  if (exportando.value) return

  exportando.value = true
  avisoDoCsv.value = ''

  try {
    const filtro = filtros()
    const arquivo = await baixarCsvDosConsentimentos(filtro, parceiroQuery())
    /* Sem período escolhido, o da última leitura (os 90 dias que a API usou). */
    const periodoDoArquivo =
      filtro.de && filtro.ate ? { de: filtro.de, ate: filtro.ate } : periodoLido.value
    salvarArquivo(arquivo, periodoDoArquivo ? nomeDoCsv(periodoDoArquivo) : 'consentimentos.csv')
  } catch (err) {
    /* Acima de 10.000 linhas (LGPD_RELATORIO_GRANDE_DEMAIS), a frase da API já diz o que fazer. */
    avisoDoCsv.value = lerErroDoCadastro(err, t('lgpd.consentimentos.csv.erro')).mensagem
  } finally {
    exportando.value = false
  }
}

/* ------------------------------------------------------------------------------ as linhas */

const resumo = computed(() => {
  const lido = periodoLido.value
  if (!podeVer.value) return ''
  if (!lido) return t('lgpd.consentimentos.resumoSemPeriodo')
  return t('lgpd.consentimentos.resumo', {
    de: rotulos.dia(lido.de),
    ate: rotulos.dia(lido.ate),
  })
})

function quando(linha: LinhaDeConsentimento) {
  return diaEHoraDaClinica(linha.data)
}

function rotuloDoCliente(item: ClienteDaLista) {
  return item.nome
}

const periodoInvalido = computed(() => codigoDoErro.value === 'LGPD_PERIODO_INVALIDO')

/*
 * O vazio que ensina (17/11/2026): sem nenhum consentimento no período, de onde eles vêm. A clínica
 * não registra consentimento nesta tela: eles nascem no app, no atendimento e no check-in do hotel.
 * Por isso as etapas não têm botão; a terceira é o que esta tela faz.
 */
const passos = computed<PassoDoGuia[]>(() =>
  [
    { id: 'app', icone: 'ph ph-device-mobile' },
    { id: 'termos', icone: 'ph ph-signature' },
    { id: 'prova', icone: 'ph ph-file-csv' },
  ].map(({ id, icone }) => ({
    id,
    icone,
    titulo: t(`lgpd.consentimentos.guia.${id}.titulo`),
    texto: t(`lgpd.consentimentos.guia.${id}.texto`),
  })),
)
</script>

<template>
  <UiPagina
    class="tela-lgpd"
    :titulo="t('lgpd.titulo')"
    :resumo="resumo"
    icone="ph ph-shield-check"
    :abas-da-tela="props.abas"
    :aba-atual="props.abaAtual"
  >
    <template v-if="contextoPronto && podeVer" #acoes>
      <Button
        type="button"
        icon="ph ph-file-csv"
        :label="t('lgpd.consentimentos.csv.acao')"
        :loading="exportando"
        :disabled="!carregado || Boolean(erro)"
        @click="exportarCsv"
      />
    </template>

    <div
      v-if="!contextoPronto"
      class="lc__esqueleto ui-folha"
      role="status"
      aria-busy="true"
      :aria-label="t('lgpd.consentimentos.carregando')"
    >
      <Skeleton v-for="n in 6" :key="n" height="2.75rem" border-radius="10px" />
    </div>

    <UiVazioIlustrado
      v-else-if="!podeVer || semPermissao"
      icone="ph ph-lock"
      :titulo="t('lgpd.semPermissao.titulo')"
      :texto="t('lgpd.semPermissao.texto')"
    />

    <div v-else class="lc">
      <div class="lc__filtros" role="search" :aria-label="t('lgpd.consentimentos.filtros.rotulo')">
        <div class="lc__filtro">
          <span id="lc-tipo" class="lc__rotulo">{{ t('lgpd.consentimentos.filtros.tipo') }}</span>
          <Select
            v-model="tipo"
            :options="opcoesDeTipo"
            option-label="rotulo"
            option-value="valor"
            show-clear
            :placeholder="t('lgpd.consentimentos.filtros.todosOsTipos')"
            aria-labelledby="lc-tipo"
          />
        </div>

        <div class="lc__filtro">
          <span id="lc-estado" class="lc__rotulo">{{
            t('lgpd.consentimentos.filtros.situacao')
          }}</span>
          <Select
            v-model="estado"
            :options="opcoesDeEstado"
            option-label="rotulo"
            option-value="valor"
            show-clear
            :placeholder="t('lgpd.consentimentos.filtros.todas')"
            aria-labelledby="lc-estado"
          />
        </div>

        <div class="lc__filtro">
          <label class="lc__rotulo" for="lc-periodo">{{
            t('lgpd.consentimentos.filtros.periodo')
          }}</label>
          <DatePicker
            v-model="periodo"
            input-id="lc-periodo"
            selection-mode="range"
            :manual-input="false"
            :max-date="new Date()"
            show-icon
            icon-display="input"
            show-button-bar
            :invalid="periodoInvalido"
            :placeholder="t('lgpd.consentimentos.filtros.ultimos90')"
            @hide="aoFecharPeriodo"
          />
        </div>

        <div class="lc__filtro">
          <label class="lc__rotulo" for="lc-cliente">{{
            t('lgpd.consentimentos.filtros.cliente')
          }}</label>
          <AutoComplete
            ref="campoDoCliente"
            v-model="cliente"
            input-id="lc-cliente"
            :suggestions="sugestoes"
            :option-label="rotuloDoCliente"
            :placeholder="t('lgpd.consentimentos.filtros.todosOsClientes')"
            force-selection
            show-clear
            @complete="buscarClientes"
            @click="abrirLista"
            @keydown.down="abrirLista"
          />
        </div>

        <Button
          v-if="comFiltro"
          class="lc__limpar"
          type="button"
          icon="ph ph-x"
          :label="t('lgpd.consentimentos.filtros.limpar')"
          severity="secondary"
          outlined
          size="small"
          @click="limparFiltros"
        />
      </div>

      <p v-if="avisoDoCsv" class="lc__aviso ui-folha" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ avisoDoCsv }}</span>
      </p>

      <div v-if="erro" class="lc__aviso lc__aviso--erro ui-folha" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
        <Button
          v-if="periodoInvalido"
          type="button"
          severity="secondary"
          outlined
          size="small"
          :label="t('lgpd.consentimentos.voltarAos90')"
          @click="limparPeriodo"
        />
        <Button
          v-else
          type="button"
          severity="secondary"
          outlined
          size="small"
          :label="t('lgpd.tentarDeNovo')"
          @click="carregar"
        />
      </div>

      <div
        v-else-if="!carregado"
        class="lc__esqueleto ui-folha"
        role="status"
        aria-busy="true"
        :aria-label="t('lgpd.consentimentos.carregando')"
      >
        <Skeleton v-for="n in 6" :key="n" height="2.75rem" border-radius="10px" />
      </div>

      <UiVazioIlustrado
        v-else-if="!linhas.length && !comFiltro"
        icone="ph ph-shield-check"
        :titulo="t('lgpd.consentimentos.vazio.titulo')"
        :texto="t('lgpd.consentimentos.vazio.texto')"
        :guia-titulo="t('lgpd.consentimentos.guia.titulo')"
        :passos="passos"
      />

      <section v-else-if="!linhas.length" class="ui-folha ui-vazio">
        <strong>{{ t('lgpd.consentimentos.vazio.filtrado') }}</strong>
        <Button
          type="button"
          :label="t('lgpd.consentimentos.filtros.limpar')"
          severity="secondary"
          outlined
          size="small"
          @click="limparFiltros"
        />
      </section>

      <section v-else class="ui-folha lc__folha" :aria-busy="carregando">
        <div class="lc__rolagem">
          <table class="ui-tabela lc__tabela">
            <caption class="lc__legenda">
              {{
                t('lgpd.consentimentos.legenda')
              }}
            </caption>
            <thead>
              <tr>
                <th scope="col">{{ t('lgpd.consentimentos.coluna.data') }}</th>
                <th scope="col">{{ t('lgpd.consentimentos.coluna.tipo') }}</th>
                <th scope="col">{{ t('lgpd.consentimentos.coluna.cliente') }}</th>
                <th scope="col">{{ t('lgpd.consentimentos.coluna.canal') }}</th>
                <th scope="col">{{ t('lgpd.consentimentos.coluna.versao') }}</th>
                <th scope="col">{{ t('lgpd.consentimentos.coluna.concedido') }}</th>
                <th scope="col">{{ t('lgpd.consentimentos.coluna.situacao') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="linha in linhas" :key="linha.id" :data-tipo="linha.tipo">
                <td class="lc__data">
                  <span class="ui-num">{{ rotulos.dia(quando(linha).dia) }}</span>
                  <small class="lc__sub ui-num">{{ quando(linha).hora }}</small>
                </td>
                <td>
                  <span class="lc__forte">{{ rotulos.tipo(linha.tipo) }}</span>
                  <small v-if="linha.item" class="lc__sub">{{ rotulos.item(linha.item) }}</small>
                  <small v-if="linha.quem" class="lc__sub">{{
                    t('lgpd.consentimentos.assinadoPor', { nome: linha.quem })
                  }}</small>
                </td>
                <td>
                  <span
                    v-if="linha.responsavelAnterior"
                    class="lc__sem-nome"
                    :title="t('lgpd.consentimentos.responsavelAnteriorDica')"
                  >
                    <i class="ph ph-clock-counter-clockwise" aria-hidden="true" />
                    {{ t('lgpd.consentimentos.responsavelAnterior') }}
                  </span>
                  <span
                    v-else-if="linhaAnonimizada(linha)"
                    class="lc__sem-nome"
                    :title="t('lgpd.consentimentos.anonimizadoDica')"
                  >
                    <i class="ph ph-user-minus" aria-hidden="true" />
                    {{ t('lgpd.consentimentos.anonimizado') }}
                  </span>
                  <span v-else class="lc__forte">{{ linha.clienteNome || '' }}</span>
                  <small v-if="linha.pacienteNome" class="lc__sub">{{ linha.pacienteNome }}</small>
                </td>
                <td>{{ rotulos.canal(linha.canal) }}</td>
                <td>
                  <span v-if="linha.versao" class="ui-num lc__versao">{{ linha.versao }}</span>
                  <span v-else-if="versaoNaoRegistrada(linha)" class="lc__apagado">{{
                    t('lgpd.consentimentos.naoRegistrada')
                  }}</span>
                  <span v-else class="lc__apagado" :aria-label="t('lgpd.consentimentos.semVersao')"
                    >-</span
                  >
                </td>
                <td>
                  <span class="lc__concedido" :class="{ 'lc__concedido--nao': !linha.concedido }">
                    <i
                      :class="linha.concedido ? 'ph ph-check-circle' : 'ph ph-x-circle'"
                      aria-hidden="true"
                    />
                    {{ linha.concedido ? t('lgpd.sim') : t('lgpd.nao') }}
                  </span>
                </td>
                <td>
                  <span
                    class="ui-selo"
                    :class="{
                      'ui-selo--ok': linha.estado === 'VIGENTE',
                      'ui-selo--atencao': linha.estado === 'REVOGADO',
                    }"
                    >{{ rotulos.estado(linha.estado) }}</span
                  >
                  <small v-if="linha.encerradoEm" class="lc__sub">{{
                    rotulos.encerramento(linha)
                  }}</small>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <Button
        v-if="proximoCursor && linhas.length"
        class="lc__mais"
        type="button"
        :label="t('lgpd.consentimentos.mais')"
        severity="secondary"
        outlined
        :loading="carregandoMais"
        @click="carregarMais"
      />
    </div>
  </UiPagina>
</template>

<style scoped>
.lc {
  display: grid;
  gap: 18px;
}

/* ------------------------------------------------------------------------------ filtros */

/* Os quatro numa linha, também no tablet (1024); "Limpar filtros" na ponta. */
.lc__filtros {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 0.8fr) minmax(0, 1.2fr) minmax(0, 1.1fr) auto;
  align-items: end;
  gap: 12px 16px;
}

.lc__filtro {
  display: grid;
  gap: 6px;
  min-width: 0;
}

.lc__filtro :deep(.p-select),
.lc__filtro :deep(.p-datepicker),
.lc__filtro :deep(.p-autocomplete),
.lc__filtro :deep(.p-autocomplete-input),
.lc__filtro :deep(.p-datepicker-input) {
  width: 100%;
  min-width: 0;
}

.lc__rotulo {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
}

.lc__limpar {
  margin-bottom: 2px;
  white-space: nowrap;
}

/* ------------------------------------------------------------------------------ avisos */

.lc__aviso {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  margin: 0;
  padding: 14px 18px;
  color: var(--tinta);
  font-size: 14px;
}

.lc__aviso span {
  flex: 1;
  min-width: 14rem;
}

.lc__aviso > i {
  color: var(--atencao-tinta);
  font-size: 18px;
}

.lc__aviso--erro > i {
  color: var(--risco-tinta);
}

.lc__esqueleto {
  display: grid;
  gap: 10px;
  padding: 18px;
}

/* ------------------------------------------------------------------------------ tabela */

.lc__folha {
  padding: 0;
  overflow: hidden;
  transition: opacity 160ms ease-out;
}

/* Filtro trocado: a lista de antes fica apagada até a nova chegar. */
.lc__folha[aria-busy='true'] {
  opacity: 0.55;
}

@media (prefers-reduced-motion: reduce) {
  .lc__folha {
    transition: none;
  }
}

.lc__rolagem {
  overflow-x: auto;
}

.lc__tabela {
  min-width: 52rem;
}

.lc__tabela td {
  height: auto;
  padding-block: 12px;
  color: var(--tinta);
  line-height: 1.4;
  vertical-align: top;
}

.lc__legenda {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.lc__data {
  white-space: nowrap;
}

.lc__forte {
  display: block;
  font-weight: 600;
}

.lc__sub {
  display: block;
  margin-top: 2px;
  color: var(--tinta-2);
  font-size: 12.5px;
}

.lc__sem-nome {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tinta-2);
  font-style: italic;
}

.lc__apagado {
  color: var(--tinta-2);
  font-size: 13px;
}

.lc__versao {
  font-size: 13px;
  letter-spacing: 0.02em;
}

.lc__concedido {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}

.lc__concedido i {
  color: var(--ok-tinta);
  font-size: 16px;
}

.lc__concedido--nao i {
  color: var(--tinta-2);
}

.lc__mais {
  justify-self: center;
}
</style>
