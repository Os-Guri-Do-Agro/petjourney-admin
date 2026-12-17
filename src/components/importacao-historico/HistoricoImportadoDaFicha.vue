<script setup lang="ts">
/**
 * O histórico importado na ficha do paciente (guia `importacao-historico-clinico.md`, "Leitura no
 * prontuário"): as consultas, os pesos e os anexos que a clínica trouxe de outro sistema, do mais
 * recente, cinco por vez e "Ver mais" pelo cursor.
 *
 * - Recolhida: o paciente sem nada importado não ganha a caixa.
 * - Somente leitura: o selo "Importado de <origem>" e nenhum botão de editar.
 * - O registro abre numa gaveta pelo endereço (`?importado=<id>`): a linha do tempo leva até ele
 *   pelo mesmo caminho, e o voltar do navegador fecha. O texto antigo é texto puro (o sistema
 *   anterior exporta HTML): aparece como veio, com as quebras de linha, sem interpretar.
 * - O anexo baixa pela URL assinada (15 minutos); sem ela (503 `HISTORICO_ARQUIVO_INDISPONIVEL`), o
 *   resto do registro fica na tela.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import {
  listarHistoricoImportado,
  obterRegistroImportado,
  type RegistroImportado,
  type RegistroImportadoDetalhe,
  type TipoDoRegistroImportado,
} from '@/service/parceiro/historico-importado-service'

const props = defineProps<{ pacienteId: string }>()

const POR_PAGINA = 5
/** A URL assinada vale 15 minutos: com folga, depois disto o "Baixar" pede outra. */
const VALIDADE_DA_URL_MS = 14 * 60 * 1000

const ICONE: Record<TipoDoRegistroImportado, string> = {
  CONSULTA: 'ph ph-notepad',
  PESO: 'ph ph-scales',
  ANEXO: 'ph ph-paperclip',
}

const { t, te } = useI18n()
const route = useRoute()
const router = useRouter()
const rotulos = useRotulosDoCadastro()
const { parceiroQuery } = useParceiroPortal()

/* ------------------------------------------------------------------------------- a lista */

const itens = ref<RegistroImportado[]>([])
const cursor = ref<string | null>(null)
const carregando = ref(false)
const erro = ref('')

/** Troca de paciente sem remontar: a leitura velha que chegar depois não vale. */
let leitura = 0

async function carregar(mais = false) {
  const minha = mais ? leitura : ++leitura
  carregando.value = true
  erro.value = ''
  try {
    const pagina = await listarHistoricoImportado(
      props.pacienteId,
      { cursor: mais ? cursor.value : null, limite: POR_PAGINA },
      parceiroQuery(),
    )
    if (minha !== leitura) return
    itens.value = mais ? [...itens.value, ...pagina.itens] : pagina.itens
    cursor.value = pagina.proximoCursor ?? null
  } catch (err) {
    if (minha === leitura) {
      erro.value = lerErroDoCadastro(err, t('importacaoHistorico.registro.erro')).mensagem
    }
  } finally {
    if (minha === leitura) carregando.value = false
  }
}

watch(
  () => props.pacienteId,
  () => {
    itens.value = []
    cursor.value = null
    void carregar()
  },
  { immediate: true },
)

function origem(registro: Pick<RegistroImportado, 'origem'>) {
  const chave = `importacaoHistorico.registro.origem.${registro.origem ?? ''}`
  return registro.origem && te(chave) ? t(chave) : t('importacaoHistorico.registro.importado')
}

function titulo(registro: RegistroImportado) {
  if (registro.tipo === 'PESO' && registro.pesoKg != null) return rotulos.peso(registro.pesoKg)
  return (
    registro.titulo?.trim() ||
    registro.anexo?.nome ||
    t(`importacaoHistorico.registro.tipo.${registro.tipo}`)
  )
}

function categoria(registro: RegistroImportado) {
  return registro.categoria ? t(`importacaoHistorico.registro.categoria.${registro.categoria}`) : ''
}

function meta(registro: RegistroImportado) {
  return [
    rotulos.dia(registro.dataOriginal),
    registro.tipo === 'ANEXO'
      ? categoria(registro) || t('importacaoHistorico.registro.tipo.ANEXO')
      : t(`importacaoHistorico.registro.tipo.${registro.tipo}`),
    registro.profissionalNome,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** O endereço do registro: a ficha com `?importado=<id>`. */
function rotaDo(id: string) {
  return { query: { ...route.query, importado: id } }
}

/* ------------------------------------------------------------------------------ o registro */

const aberto = computed(() =>
  typeof route.query.importado === 'string' ? route.query.importado : null,
)
const visivel = ref(false)
const registro = ref<RegistroImportado | null>(null)
const detalhe = ref<RegistroImportadoDetalhe | null>(null)
const lendoDetalhe = ref(false)
const erroDoDetalhe = ref('')
/** O detalhe sem a URL do anexo: o resto do registro vale, só o arquivo não abre agora. */
const arquivoIndisponivel = ref(false)
let detalheLidoEm = 0
let vezDoDetalhe = 0

async function lerDetalhe(id: string) {
  const minha = ++vezDoDetalhe
  lendoDetalhe.value = true
  erroDoDetalhe.value = ''
  arquivoIndisponivel.value = false
  try {
    const lido = await obterRegistroImportado(id, parceiroQuery())
    if (minha !== vezDoDetalhe) return null
    detalhe.value = lido
    registro.value = lido
    detalheLidoEm = Date.now()
    return lido
  } catch (err) {
    if (minha !== vezDoDetalhe) return null
    if (err instanceof ApiError && err.codigo === 'HISTORICO_ARQUIVO_INDISPONIVEL') {
      arquivoIndisponivel.value = true
    } else {
      erroDoDetalhe.value = lerErroDoCadastro(
        err,
        t('importacaoHistorico.registro.erroDoRegistro'),
      ).mensagem
    }
    return null
  } finally {
    if (minha === vezDoDetalhe) lendoDetalhe.value = false
  }
}

watch(
  aberto,
  (id) => {
    if (!id) {
      visivel.value = false
      return
    }
    /* O que a lista já tem aparece na hora; o texto e a URL chegam com o detalhe. */
    registro.value = itens.value.find((item) => item.id === id) ?? null
    detalhe.value = null
    visivel.value = true
    void lerDetalhe(id)
  },
  { immediate: true },
)

/* Aberto pelo endereço antes de a lista chegar: o que ela trouxer aparece já. */
watch(itens, (lista) => {
  if (aberto.value && !registro.value) {
    registro.value = lista.find((item) => item.id === aberto.value) ?? null
  }
})

/* Fechar a gaveta tira o registro do endereço (o voltar do navegador também fecha). */
watch(visivel, (agora) => {
  if (agora || !aberto.value) return
  const resto = { ...route.query }
  delete resto.importado
  void router.replace({ query: resto })
})

const texto = computed(() => detalhe.value?.texto ?? '')

function tamanho(bytes: number) {
  const mb = bytes / (1024 * 1024)
  return mb >= 1
    ? t('importacaoHistorico.registro.mb', { n: rotulos.numero(Math.round(mb * 10) / 10) })
    : t('importacaoHistorico.registro.kb', {
        n: rotulos.numero(Math.max(1, Math.round(bytes / 1024))),
      })
}

/** A URL vale 15 minutos: passada a validade, pede outra antes de abrir. */
async function baixar() {
  const id = registro.value?.id
  if (!id) return
  let url = detalhe.value?.url ?? null
  if (!url || Date.now() - detalheLidoEm > VALIDADE_DA_URL_MS) {
    url = (await lerDetalhe(id))?.url ?? null
  }
  if (url) window.open(url, '_blank', 'noopener')
}
</script>

<template>
  <section
    v-if="itens.length || erro"
    class="ui-folha ui-cartao hif"
    aria-labelledby="hif-titulo"
    :aria-busy="carregando"
    data-historico-importado
  >
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"
        ><i class="ph ph-clock-counter-clockwise"
      /></span>
      <span class="ui-cartao__titulos">
        <h2 id="hif-titulo" class="ui-cartao__titulo">
          {{ t('importacaoHistorico.registro.titulo') }}
        </h2>
        <p class="ui-cartao__descricao">{{ t('importacaoHistorico.registro.descricao') }}</p>
      </span>
    </header>

    <p v-if="erro" class="hif__erro" role="alert">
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

    <ul v-if="itens.length" class="ui-lista">
      <li v-for="item in itens" :key="item.id" :data-registro="item.id" :data-tipo="item.tipo">
        <RouterLink :to="rotaDo(item.id)" class="ui-linha hif__linha">
          <i :class="ICONE[item.tipo]" class="hif__icone" aria-hidden="true" />
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo hif__titulo">
              <span class="hif__nome">{{ titulo(item) }}</span>
              <span class="ui-selo">{{ origem(item) }}</span>
            </strong>
            <span class="ui-linha__meta">{{ meta(item) }}</span>
          </span>
          <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
        </RouterLink>
      </li>
    </ul>

    <Button
      v-if="cursor"
      type="button"
      severity="secondary"
      outlined
      size="small"
      class="hif__mais"
      :label="t('importacaoHistorico.registro.verMais')"
      :loading="carregando"
      @click="carregar(true)"
    />
  </section>

  <CadastroGaveta
    v-model:visible="visivel"
    :titulo="registro ? titulo(registro) : t('importacaoHistorico.registro.titulo')"
    :icone="registro ? ICONE[registro.tipo] : 'ph ph-clock-counter-clockwise'"
    largura="34rem"
  >
    <div class="hif-g" data-registro-importado>
      <div v-if="!registro && lendoDetalhe" class="hif-g__lendo" role="status">
        <span class="sr-only">{{ t('importacaoHistorico.registro.lendo') }}</span>
        <Skeleton v-for="n in 3" :key="n" height="1.6rem" />
      </div>

      <template v-if="registro">
        <p class="hif-g__selos">
          <span class="ui-selo">{{ origem(registro) }}</span>
          <span class="ui-selo ui-selo--contorno">
            <i class="ph ph-lock-simple" aria-hidden="true" />
            {{ t('importacaoHistorico.registro.somenteLeitura') }}
          </span>
        </p>

        <dl class="hif-g__dados">
          <div>
            <dt>{{ t('importacaoHistorico.registro.dataOriginal') }}</dt>
            <dd>{{ rotulos.dia(registro.dataOriginal) }}</dd>
          </div>
          <div v-if="registro.tipo === 'ANEXO' && registro.categoria">
            <dt>{{ t('importacaoHistorico.registro.categoriaRotulo') }}</dt>
            <dd>{{ categoria(registro) }}</dd>
          </div>
          <div v-if="registro.profissionalNome">
            <dt>{{ t('importacaoHistorico.registro.profissional') }}</dt>
            <dd>{{ registro.profissionalNome }}</dd>
          </div>
          <div>
            <dt>{{ t('importacaoHistorico.registro.importadoEm') }}</dt>
            <dd>{{ rotulos.data(registro.importadoEm) }}</dd>
          </div>
        </dl>

        <!-- O peso antigo: histórico, não o peso atual do animal. -->
        <section v-if="registro.tipo === 'PESO'" class="eg__secao">
          <h3 class="eg__rotulo">{{ t('importacaoHistorico.registro.tipo.PESO') }}</h3>
          <p class="hif-g__peso ui-num">{{ rotulos.peso(registro.pesoKg ?? null) }}</p>
          <p class="eg__dica">{{ t('importacaoHistorico.registro.pesoDica') }}</p>
        </section>

        <!-- O texto como veio: interpolação de texto, nunca HTML. -->
        <section v-if="registro.tipo === 'CONSULTA'" class="eg__secao">
          <h3 class="eg__rotulo">{{ t('importacaoHistorico.registro.anotacao') }}</h3>
          <Skeleton v-if="lendoDetalhe && !detalhe" height="4rem" />
          <p v-else-if="texto" class="hif-g__texto" data-texto-importado>{{ texto }}</p>
          <p v-else-if="detalhe" class="eg__dica">
            {{ t('importacaoHistorico.registro.semTexto') }}
          </p>
        </section>

        <section v-if="registro.tipo === 'ANEXO' && registro.anexo" class="eg__secao">
          <h3 class="eg__rotulo">{{ t('importacaoHistorico.registro.arquivo') }}</h3>
          <p class="hif-g__arquivo">
            <i class="ph ph-file" aria-hidden="true" />
            <span class="hif-g__arquivo-nome">{{ registro.anexo.nome }}</span>
            <span class="hif-g__arquivo-tamanho ui-num">{{ tamanho(registro.anexo.tamanho) }}</span>
          </p>
          <p v-if="arquivoIndisponivel" class="eg__erro" role="alert">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ t('importacaoHistorico.registro.arquivoIndisponivel') }}</span>
          </p>
          <Button
            type="button"
            class="hif-g__baixar"
            :icon="arquivoIndisponivel ? 'ph ph-arrow-clockwise' : 'ph ph-download-simple'"
            :label="
              arquivoIndisponivel
                ? t('cadastro.tentarDeNovo')
                : t('importacaoHistorico.registro.baixar')
            "
            :loading="lendoDetalhe"
            :disabled="lendoDetalhe"
            @click="baixar"
          />
        </section>
      </template>

      <p v-if="erroDoDetalhe && registro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erroDoDetalhe }}</span>
      </p>

      <!-- Aberto pelo endereço, sem a lista ter o registro: sem o detalhe, não há o que mostrar. -->
      <div
        v-if="!registro && !lendoDetalhe && (erroDoDetalhe || arquivoIndisponivel)"
        class="hif-g__falha"
      >
        <p class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroDoDetalhe || t('importacaoHistorico.registro.arquivoIndisponivel') }}</span>
        </p>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-arrow-clockwise"
          :label="t('cadastro.tentarDeNovo')"
          @click="aberto && lerDetalhe(aberto)"
        />
      </div>
    </div>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('cadastro.fechar')"
        @click="visivel = false"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.hif__erro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin: 0;
  color: var(--risco-tinta);
  font-size: 13.5px;
}

.hif__linha {
  color: inherit;
  text-decoration: none;
}

.hif__icone {
  flex: none;
  color: var(--tinta-2);
  font-size: 18px;
}

.hif__titulo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.hif__nome {
  overflow-wrap: anywhere;
}

.hif__mais {
  justify-self: start;
}

.hif-g {
  display: grid;
  gap: 18px;
}

.hif-g__lendo {
  display: grid;
  gap: 10px;
}

.hif-g__falha {
  display: grid;
  justify-items: start;
  gap: 10px;
}

.hif-g__selos {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
}

.hif-g__dados {
  display: grid;
  gap: 10px;
  margin: 0;
}

.hif-g__dados div {
  display: grid;
  gap: 2px;
}

.hif-g__dados dt {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.hif-g__dados dd {
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  overflow-wrap: anywhere;
}

.hif-g__peso {
  margin: 0;
  color: var(--tinta);
  font-size: 18px;
  font-weight: 600;
}

/* O texto antigo como veio: as quebras de linha ficam, nada é interpretado. */
.hif-g__texto {
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.hif-g__arquivo {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
}

.hif-g__arquivo i {
  flex: none;
  color: var(--tinta-2);
  font-size: 18px;
}

.hif-g__arquivo-nome {
  min-width: 0;
  overflow-wrap: anywhere;
}

.hif-g__arquivo-tamanho {
  flex: none;
  color: var(--tinta-2);
  font-size: 13px;
}

.hif-g__baixar {
  justify-self: start;
}
</style>
