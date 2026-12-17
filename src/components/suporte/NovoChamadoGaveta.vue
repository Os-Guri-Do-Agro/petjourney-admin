<script setup lang="ts">
/**
 * Abrir um chamado de suporte (PJ-B9Z9TK; guia `ajuda-tour-e-suporte.md`, 1.4): categoria,
 * assunto, descrição e até 3 anexos (imagem ou PDF). A tela de onde a pessoa veio vai no campo
 * invisível `tela`.
 *
 * O envio é em dois passos, nesta ordem: o chamado (`POST`, com `Idempotency-Key`: o duplo clique
 * e a rede que cai no meio não abrem dois) e só depois cada anexo na primeira mensagem dele, um
 * arquivo por pedido. Anexo que a API recusa (`UPLOAD_TIPO_NAO_PERMITIDO`, o tamanho, o limite)
 * fica marcado no campo com a frase da API: o chamado já existe, e a gaveta passa a mandar só os
 * anexos que faltam, ou fecha sem eles.
 *
 * Clínica que ainda não foi aprovada (cadastro em análise ou suspenso): 1 anexo por chamado e 1
 * chamado em andamento. O campo diz "1 arquivo"; o segundo chamado volta 409
 * `SUPORTE_LIMITE_DE_ABERTOS` com a frase da API.
 */
import Button from 'primevue/button'
import FileUpload, { type FileUploadUploaderEvent } from 'primevue/fileupload'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Textarea from 'primevue/textarea'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { ApiError } from '@/service/api'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import {
  abrirChamado,
  anexarNoChamado,
  CATEGORIAS_DO_CHAMADO,
  LIMITES_DO_CHAMADO as L,
  TETOS_DO_ANEXO,
  TIPOS_DO_ANEXO,
  type Categoria,
  type Chamado,
} from '@/service/parceiro/suporte-service'
import { excessoDoArquivo } from '@/service/parceiro/upload-de-imagem'
import { useParceiroStore } from '@/stores/parceiro'

const props = withDefaults(
  defineProps<{
    /** A chave da tela de onde a pessoa veio (o campo invisível `tela`). */
    tela?: string | null
    /** O assunto já preenchido (o "Novo chamado" de um chamado fechado). */
    assunto?: string
  }>(),
  { tela: null, assunto: '' },
)

const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ aberto: [chamado: Chamado] }>()

const { t } = useI18n()
const store = useParceiroStore()

type Anexo = { arquivo: File; erro: string; enviado: boolean }

const categoria = ref<Categoria | null>(null)
const assuntoDigitado = ref('')
const descricao = ref('')
const anexos = ref<Anexo[]>([])
const recusados = ref<string[]>([])
const tentou = ref(false)
const enviando = ref(false)
const erro = ref('')
/** O chamado que já foi aberto: daqui em diante a gaveta só manda os anexos que faltam. */
const criado = ref<Chamado | null>(null)
const anexosFechados = ref('')
const escolha = ref<{ clear: () => void } | null>(null)
const chaveador = criarChaveadorDeIdempotencia()

/** Cadastro em análise ou suspenso: os tetos da clínica que ainda não foi aprovada. */
const naoAprovada = computed(
  () => store.statusAuditoria !== null && store.statusAuditoria !== 'APROVADO',
)
const maxAnexos = computed(() => (naoAprovada.value ? L.anexosNaoAprovada : L.anexos))

const opcoesDeCategoria = computed(() =>
  CATEGORIAS_DO_CHAMADO.map((valor) => ({
    valor,
    rotulo: t(`suporteDoPortal.categoria.${valor}`),
  })),
)

watch(
  aberta,
  (agora) => {
    if (!agora) return
    categoria.value = null
    assuntoDigitado.value = props.assunto
    descricao.value = ''
    anexos.value = []
    recusados.value = []
    tentou.value = false
    erro.value = ''
    criado.value = null
    anexosFechados.value = ''
  },
  { immediate: true },
)

const assuntoLimpo = computed(() => assuntoDigitado.value.trim())
const descricaoLimpa = computed(() => descricao.value.trim())
const categoriaValida = computed(() => categoria.value !== null)
const assuntoValido = computed(
  () => assuntoLimpo.value.length >= L.assuntoMin && assuntoLimpo.value.length <= L.assuntoMax,
)
const descricaoValida = computed(
  () =>
    descricaoLimpa.value.length >= L.descricaoMin && descricaoLimpa.value.length <= L.descricaoMax,
)

const pendentes = computed(() => anexos.value.filter((a) => !a.enviado))
const podeEscolher = computed(
  () => !anexosFechados.value && anexos.value.length < maxAnexos.value && !enviando.value,
)

function tipoAceito(arquivo: File) {
  if (arquivo.type) return (TIPOS_DO_ANEXO as readonly string[]).includes(arquivo.type)
  return /\.(jpe?g|png|webp|pdf)$/i.test(arquivo.name)
}

/** O que não cabe (tipo, tamanho, quantidade) não entra na lista; o campo diz por quê. */
function aoEscolher(evento: FileUploadUploaderEvent) {
  const lista = Array.isArray(evento.files) ? evento.files : [evento.files]
  escolha.value?.clear()
  const recusas: string[] = []
  for (const arquivo of lista) {
    if (anexos.value.length >= maxAnexos.value) {
      recusas.push(t('suporteDoPortal.novo.anexoDemais', { n: maxAnexos.value }, maxAnexos.value))
      break
    }
    if (!tipoAceito(arquivo)) {
      recusas.push(t('suporteDoPortal.novo.anexoTipo', { nome: arquivo.name }))
      continue
    }
    const excesso = excessoDoArquivo(arquivo, TETOS_DO_ANEXO)
    if (excesso) {
      recusas.push(t('suporteDoPortal.novo.anexoGrande', { nome: arquivo.name, n: excesso.teto }))
      continue
    }
    anexos.value.push({ arquivo, erro: '', enviado: false })
  }
  recusados.value = recusas
}

function tirar(indice: number) {
  anexos.value = anexos.value.filter((_, i) => i !== indice)
  recusados.value = []
}

function params() {
  return store.parceiroId ? { parceiroId: store.parceiroId } : undefined
}

function frase(e: unknown) {
  return e instanceof ApiError ? e.message : String(e)
}

/** Manda os anexos que faltam, um por pedido. Devolve se todos foram. */
async function mandarAnexos(chamado: Chamado) {
  const mensagemId = chamado.mensagens[0]?.id
  if (!mensagemId) return pendentes.value.length === 0

  for (const anexo of pendentes.value) {
    anexo.erro = ''
    try {
      await anexarNoChamado(chamado.id, mensagemId, anexo.arquivo, params())
      anexo.enviado = true
    } catch (e) {
      anexo.erro = frase(e)
      const codigo = e instanceof ApiError ? e.codigo : undefined
      /* O limite e o prazo valem para os próximos também: o campo fecha com a frase da API. */
      if (codigo === 'SUPORTE_LIMITE_DE_ANEXOS' || codigo === 'SUPORTE_ANEXO_FORA_DO_PRAZO') {
        anexosFechados.value = anexo.erro
        break
      }
    }
  }

  return pendentes.value.length === 0
}

async function enviar() {
  if (enviando.value) return
  tentou.value = true
  erro.value = ''

  if (!criado.value) {
    if (!categoriaValida.value || !assuntoValido.value || !descricaoValida.value) return

    const corpo = {
      categoria: categoria.value!,
      assunto: assuntoLimpo.value,
      descricao: descricaoLimpa.value,
      ...(props.tela ? { tela: props.tela } : {}),
    }
    enviando.value = true
    try {
      criado.value = await abrirChamado(corpo, chaveador.para(corpo), params())
      chaveador.concluir()
    } catch (e) {
      erro.value = frase(e)
      enviando.value = false
      return
    }
  }

  enviando.value = true
  try {
    const foiTudo = await mandarAnexos(criado.value!)
    if (foiTudo) concluir()
  } finally {
    enviando.value = false
  }
}

/** Fecha com o chamado aberto (com os anexos que foram, se algum ficou de fora). */
function concluir() {
  if (!criado.value) return
  emit('aberto', criado.value)
  aberta.value = false
}

const contagemDaDescricao = computed(() => `${descricao.value.length}/${L.descricaoMax}`)
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('suporteDoPortal.novo.titulo')"
    icone="ph ph-lifebuoy"
    largura="34rem"
  >
    <form id="novo-chamado" class="eg" novalidate @submit.prevent="enviar">
      <p class="eg__dica">{{ t('suporteDoPortal.novo.dica') }}</p>

      <p v-if="criado" class="eg__aviso nc__criado" role="status">
        <i class="ph ph-check-circle" aria-hidden="true" />
        <span>{{ t('suporteDoPortal.novo.jaAberto', { protocolo: criado.protocolo }) }}</span>
      </p>

      <section class="eg__secao">
        <label class="eg__rotulo" for="nc-categoria">{{
          t('suporteDoPortal.novo.categoria')
        }}</label>
        <Select
          v-model="categoria"
          input-id="nc-categoria"
          :options="opcoesDeCategoria"
          option-label="rotulo"
          option-value="valor"
          :placeholder="t('suporteDoPortal.novo.categoriaEscolha')"
          :invalid="tentou && !categoriaValida"
          :disabled="enviando || !!criado"
        />
        <small v-if="tentou && !categoriaValida" class="eg__invalido">{{
          t('suporteDoPortal.novo.categoriaObrigatoria')
        }}</small>
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="nc-assunto">{{ t('suporteDoPortal.novo.assunto') }}</label>
        <InputText
          id="nc-assunto"
          v-model="assuntoDigitado"
          :maxlength="L.assuntoMax"
          :invalid="tentou && !assuntoValido"
          :disabled="enviando || !!criado"
          aria-describedby="nc-assunto-dica"
        />
        <small
          id="nc-assunto-dica"
          :class="tentou && !assuntoValido ? 'eg__invalido' : 'eg__dica'"
          >{{
            t('suporteDoPortal.novo.assuntoDica', { min: L.assuntoMin, max: L.assuntoMax })
          }}</small
        >
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="nc-descricao">{{
          t('suporteDoPortal.novo.descricao')
        }}</label>
        <Textarea
          id="nc-descricao"
          v-model="descricao"
          rows="6"
          auto-resize
          :maxlength="L.descricaoMax"
          :invalid="tentou && !descricaoValida"
          :disabled="enviando || !!criado"
          aria-describedby="nc-descricao-dica"
        />
        <small
          id="nc-descricao-dica"
          class="nc__dica-com-conta"
          :class="tentou && !descricaoValida ? 'eg__invalido' : 'eg__dica'"
        >
          <span>{{
            t('suporteDoPortal.novo.descricaoDica', { min: L.descricaoMin, max: L.descricaoMax })
          }}</span>
          <span class="nc__conta">{{ contagemDaDescricao }}</span>
        </small>
      </section>

      <section class="eg__secao">
        <span class="eg__rotulo">
          {{ t('suporteDoPortal.novo.anexos') }}
          <span class="eg__opcional">{{ t('suporteDoPortal.novo.opcional') }}</span>
        </span>
        <ul v-if="anexos.length" class="nc__anexos">
          <li v-for="(anexo, indice) in anexos" :key="`${anexo.arquivo.name}-${indice}`">
            <span class="nc__anexo">
              <i
                class="ph"
                :class="
                  anexo.enviado
                    ? 'ph-check-circle nc__anexo-ok'
                    : anexo.erro
                      ? 'ph-warning-circle nc__anexo-erro'
                      : 'ph-paperclip'
                "
                aria-hidden="true"
              />
              <span class="nc__anexo-nome">{{ anexo.arquivo.name }}</span>
              <Button
                v-if="!anexo.enviado"
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-x"
                :aria-label="t('suporteDoPortal.novo.tirar', { nome: anexo.arquivo.name })"
                :disabled="enviando"
                @click="tirar(indice)"
              />
            </span>
            <small v-if="anexo.erro" class="eg__invalido" role="alert">{{ anexo.erro }}</small>
          </li>
        </ul>
        <FileUpload
          v-if="podeEscolher"
          ref="escolha"
          mode="basic"
          :accept="TIPOS_DO_ANEXO.join(',')"
          :multiple="maxAnexos > 1"
          auto
          custom-upload
          choose-icon="ph ph-paperclip"
          :choose-label="t('suporteDoPortal.novo.escolher')"
          :choose-button-props="{ severity: 'secondary', outlined: true }"
          @uploader="aoEscolher"
        />
        <small v-for="recusa in recusados" :key="recusa" class="eg__invalido" role="alert">{{
          recusa
        }}</small>
        <small v-if="anexosFechados" class="eg__invalido" role="alert">{{ anexosFechados }}</small>
        <small class="eg__dica">{{
          t('suporteDoPortal.novo.anexosDica', { n: maxAnexos }, maxAnexos)
        }}</small>
      </section>

      <div v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </div>
    </form>

    <template #pe>
      <Button
        v-if="criado"
        type="button"
        severity="secondary"
        outlined
        :label="t('suporteDoPortal.novo.concluirSemAnexo')"
        :disabled="enviando"
        @click="concluir"
      />
      <Button
        v-else
        type="button"
        severity="secondary"
        outlined
        :label="t('suporteDoPortal.novo.cancelar')"
        :disabled="enviando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="novo-chamado"
        icon="ph ph-paper-plane-tilt"
        :label="criado ? t('suporteDoPortal.novo.enviarAnexos') : t('suporteDoPortal.novo.enviar')"
        :loading="enviando"
        :disabled="!!criado && (!pendentes.length || !!anexosFechados)"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.nc__criado i {
  color: var(--ok-tinta, var(--musgo));
}

.nc__dica-com-conta {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.nc__conta {
  flex: none;
  font-variant-numeric: tabular-nums;
}

.nc__anexos {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.nc__anexos li {
  display: grid;
  gap: 4px;
}

.nc__anexo {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--tinta);
  font-size: 14px;
}

.nc__anexo-nome {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.nc__anexo-ok {
  color: var(--ok-tinta, var(--musgo));
}

.nc__anexo-erro {
  color: var(--risco-tinta);
}
</style>
