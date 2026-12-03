<script setup lang="ts">
/**
 * O detalhe da nota fiscal pelo link (`?nota=<id>`), da lista de notas e da conta (PJ-E856TT, guia
 * "nota fiscal de serviço", seções 4 e 5): a situação, para quem saiu (o documento vem mascarado; a
 * nota de cliente que pediu a exclusão diz "Dados do cliente apagados a pedido dele"), os valores,
 * o ISS, o texto, o número e o link da consulta pública.
 *
 * O PDF e o XML vêm por um link de 15 minutos, pedido no toque (a aba abre antes, para o bloqueio de
 * pop-up não barrar). Logo depois de autorizar o arquivo ainda não chegou (`AINDA_NAO_BAIXADO`): a
 * tela oferece a consulta pública. Na nota emitindo, "Consultar agora" faz na hora o que estiver
 * pendente.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import {
  ICONE_DA_NOTA,
  LADRILHO_DA_NOTA,
  SELO_DA_NOTA,
  tituloDaNota,
} from '@/components/financeiro/fiscal'
import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  arquivoDaNota,
  atualizarNota,
  obterNota,
  type NotaFiscal,
  type TipoDeArquivoDaNota,
} from '@/service/parceiro/financeiro-fiscal-service'
import { abrirAbaVazia, levarAoArquivo } from '@/utils/arquivo-assinado'

const emit = defineEmits<{ mudou: [] }>()

const { t } = useI18n()
const toast = useToast()
const route = useRoute()
const router = useRouter()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const idNoLink = computed(() =>
  typeof route.query.nota === 'string' && route.query.nota ? route.query.nota : null,
)

const aberta = computed({
  get: () => Boolean(idNoLink.value),
  set: (valor: boolean) => {
    if (valor) return
    const query = { ...route.query }
    delete query.nota
    void router.replace({ query })
  },
})

const nota = ref<NotaFiscal | null>(null)
const carregando = ref(false)
const erro = ref('')
const consultando = ref(false)
const baixando = ref<TipoDeArquivoDaNota | null>(null)
/** A recusa do arquivo, com o link público quando o arquivo ainda não chegou. */
const erroDoArquivo = ref('')
const consultaPublica = ref<string | null>(null)

async function carregar(id: string) {
  carregando.value = true
  erro.value = ''
  erroDoArquivo.value = ''
  consultaPublica.value = null
  try {
    const lida = await obterNota(id, parceiroQuery())
    if (idNoLink.value === id) nota.value = lida
  } catch (err) {
    if (idNoLink.value === id) {
      nota.value = null
      const lido = lerErroDoFinanceiro(err, t('financeiro.notas.detalhe.erro'))
      /* De outra clínica ou que não existe (guia: "Não encontrado"). */
      erro.value =
        lido.codigo === 'OWNERSHIP_FORBIDDEN' || lido.status === 403 || lido.status === 404
          ? t('financeiro.notas.detalhe.naoEncontrada')
          : lido.mensagem
    }
  } finally {
    carregando.value = false
  }
}

watch(
  idNoLink,
  (id) => {
    if (id && id !== nota.value?.id) void carregar(id)
  },
  { immediate: true },
)

/* ------------------------------------------------------------------------ consultar agora */

/** Emitindo, ou com o cancelamento na fila: há o que o servidor fazer na hora. */
const temPendencia = computed(
  () =>
    nota.value?.status === 'EMITINDO' ||
    (nota.value?.status === 'AUTORIZADA' && Boolean(nota.value.cancelamentoPedidoEm)),
)

async function consultarAgora() {
  const n = nota.value
  if (!n || consultando.value) return
  consultando.value = true
  try {
    nota.value = await atualizarNota(n.id, parceiroQuery())
    toast.add({
      severity: nota.value.status === n.status ? 'info' : 'success',
      summary:
        nota.value.status === n.status
          ? t('financeiro.notas.detalhe.semNovidade')
          : t('financeiro.notas.detalhe.atualizada', {
              status: t(`financeiro.nota.status.${nota.value.status}`),
            }),
      life: 3500,
    })
    emit('mudou')
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: lerErroDoFinanceiro(err, t('financeiro.notas.detalhe.erroAoConsultar')).mensagem,
      life: 6000,
    })
  } finally {
    consultando.value = false
  }
}

/* --------------------------------------------------------------------------- PDF e XML */

const temArquivos = computed(
  () =>
    nota.value?.status === 'AUTORIZADA' ||
    (nota.value?.status === 'CANCELADA' && (nota.value.temPdf || nota.value.temXml)),
)

async function abrirArquivo(tipo: TipoDeArquivoDaNota) {
  const n = nota.value
  if (!n || baixando.value) return
  baixando.value = tipo
  erroDoArquivo.value = ''
  consultaPublica.value = null
  const janela = abrirAbaVazia()
  try {
    const arquivo = await arquivoDaNota(n.id, tipo, parceiroQuery())
    levarAoArquivo(janela, arquivo.url)
  } catch (err) {
    janela?.close()
    const lido = lerErroDoFinanceiro(err, t('financeiro.notas.arquivo.erro'))
    const reason = lido.reason || String(lido.detalhes.reason ?? '')
    if (lido.codigo === 'NOTA_FISCAL_ARQUIVO_INDISPONIVEL' && reason === 'AINDA_NAO_BAIXADO') {
      erroDoArquivo.value = t('financeiro.notas.arquivo.AINDA_NAO_BAIXADO')
      consultaPublica.value =
        typeof lido.detalhes.urlConsulta === 'string' ? lido.detalhes.urlConsulta : n.urlConsulta
    } else if (lido.codigo === 'NOTA_FISCAL_ARQUIVO_INDISPONIVEL' && reason === 'NAO_AUTORIZADA') {
      erroDoArquivo.value = t('financeiro.notas.arquivo.NAO_AUTORIZADA')
    } else if (lido.codigo === 'NOTA_FISCAL_ARQUIVO_INDISPONIVEL' && reason === 'ARMAZEM') {
      erroDoArquivo.value = t('financeiro.notas.arquivo.ARMAZEM')
    } else {
      erroDoArquivo.value = lido.mensagem
    }
  } finally {
    baixando.value = null
  }
}

/* -------------------------------------------------------------------------------- a tela */

const titulo = computed(() => {
  const n = nota.value
  if (!n) return t('financeiro.notas.detalhe.titulo')
  return tituloDaNota(n, t)
})

const situacao = computed(() => {
  const n = nota.value
  if (!n) return ''
  if (n.status === 'EMITINDO') {
    return n.emContingencia
      ? t('financeiro.nota.situacao.contingencia.texto')
      : t('financeiro.notas.detalhe.emitindo')
  }
  if (n.status === 'AUTORIZADA') {
    return n.cancelamentoPedidoEm
      ? t('financeiro.notas.detalhe.cancelamentoNaFila')
      : n.emitidaEm
        ? t('financeiro.nota.emitidaEm', { quando: rotulos.diaEHora(n.emitidaEm) })
        : ''
  }
  if (n.status === 'REJEITADA')
    return n.mensagemDoProvedor ?? t('financeiro.notas.detalhe.rejeitada')
  if (n.status === 'CANCELADA') {
    return [
      n.canceladaEm
        ? t('financeiro.nota.canceladaEm', { quando: rotulos.diaEHora(n.canceladaEm) })
        : '',
      n.motivoCancelamento ?? '',
    ]
      .filter(Boolean)
      .join(' · ')
  }
  return ''
})
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-invoice" largura="34rem">
    <div v-if="carregando && !nota" class="dn" aria-busy="true">
      <Skeleton width="60%" height="1.2rem" />
      <Skeleton width="100%" height="5rem" />
      <Skeleton width="100%" height="7rem" />
    </div>

    <p v-else-if="erro" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>

    <div v-else-if="nota" class="dn" :data-nota="nota.id" :data-status="nota.status">
      <!-- A situação -->
      <section class="dn__situacao">
        <span class="ui-ladrilho" :class="LADRILHO_DA_NOTA[nota.status]" aria-hidden="true">
          <i :class="ICONE_DA_NOTA[nota.status]" />
        </span>
        <span class="dn__situacao-texto">
          <span class="dn__situacao-linha">
            <span class="ui-selo" :class="SELO_DA_NOTA[nota.status]" data-selo>{{
              t(`financeiro.nota.status.${nota.status}`)
            }}</span>
            <span v-if="nota.ambiente === 'HOMOLOGACAO'" class="ui-selo ui-selo--atencao">{{
              t('financeiro.fiscal.ambiente.HOMOLOGACAO')
            }}</span>
          </span>
          <span v-if="situacao" class="dn__situacao-meta" data-situacao>{{ situacao }}</span>
        </span>
        <Button
          v-if="temPendencia"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-arrows-clockwise"
          :label="t('financeiro.notas.detalhe.consultarAgora')"
          :loading="consultando"
          data-consultar-agora
          @click="consultarAgora"
        />
      </section>

      <!-- PDF, XML e a consulta pública -->
      <section v-if="temArquivos || nota.urlConsulta" class="eg__grupo">
        <div class="dn__arquivos">
          <Button
            v-if="temArquivos"
            type="button"
            icon="ph ph-file-pdf"
            :label="t('financeiro.notas.arquivo.pdf')"
            :loading="baixando === 'pdf'"
            :disabled="baixando !== null"
            data-pdf
            @click="abrirArquivo('pdf')"
          />
          <Button
            v-if="temArquivos"
            type="button"
            severity="secondary"
            outlined
            icon="ph ph-file-code"
            :label="t('financeiro.notas.arquivo.xml')"
            :loading="baixando === 'xml'"
            :disabled="baixando !== null"
            data-xml
            @click="abrirArquivo('xml')"
          />
          <a
            v-if="nota.urlConsulta"
            :href="nota.urlConsulta"
            target="_blank"
            rel="noopener noreferrer"
            class="dn__link"
            data-consulta-publica
          >
            <i class="ph ph-arrow-square-out" aria-hidden="true" />
            {{ t('financeiro.nota.verNoPortal') }}
          </a>
        </div>
        <div v-if="erroDoArquivo" class="dn__erro" role="alert" data-erro-arquivo>
          <p class="eg__erro">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ erroDoArquivo }}</span>
          </p>
          <a
            v-if="consultaPublica"
            :href="consultaPublica"
            target="_blank"
            rel="noopener noreferrer"
            class="dn__link"
            data-consulta-do-erro
          >
            <i class="ph ph-arrow-square-out" aria-hidden="true" />
            {{ t('financeiro.nota.verNoPortal') }}
          </a>
        </div>
        <p v-else-if="temArquivos" class="eg__dica">{{ t('financeiro.notas.arquivo.dica') }}</p>
      </section>

      <!-- Para quem -->
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.nota.paraQuem') }}</h3>
        <p v-if="nota.anonimizada || !nota.tomador" class="dn__apagado" data-anonimizada>
          <i class="ph ph-user-minus" aria-hidden="true" />
          <span>{{ t('financeiro.notas.detalhe.anonimizada') }}</span>
        </p>
        <dl v-else class="dn__campos" data-tomador>
          <div>
            <dt>{{ t('financeiro.nota.nome') }}</dt>
            <dd>{{ nota.tomador.nome ?? '—' }}</dd>
          </div>
          <div>
            <dt>{{ nota.tomador.tipoDocumento ?? t('financeiro.nota.documento') }}</dt>
            <dd data-documento>{{ nota.tomador.documento ?? '—' }}</dd>
          </div>
          <div>
            <dt>{{ t('financeiro.nota.email') }}</dt>
            <dd>{{ nota.tomador.email ?? t('financeiro.nota.semEmail') }}</dd>
          </div>
        </dl>
      </section>

      <!-- Valores -->
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.nota.valores') }}</h3>
        <dl class="dn__campos dn__valores" data-valores>
          <div>
            <dt>{{ t('financeiro.nota.servicos') }}</dt>
            <dd class="ui-num">{{ reais(nota.valorServicosCentavos) }}</dd>
          </div>
          <div v-if="nota.valorDescontoCentavos > 0">
            <dt>{{ t('financeiro.nota.desconto') }}</dt>
            <dd class="ui-num">- {{ reais(nota.valorDescontoCentavos) }}</dd>
          </div>
          <div>
            <dt>
              {{ t('financeiro.nota.iss', { pct: rotulos.percentual(nota.aliquotaIssBp) }) }}
              <span v-if="nota.issRetido" class="ui-selo ui-selo--contorno">{{
                t('financeiro.nota.retido')
              }}</span>
            </dt>
            <dd class="ui-num">{{ reais(nota.valorIssCentavos) }}</dd>
          </div>
        </dl>
      </section>

      <!-- O texto da nota -->
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.notas.detalhe.texto') }}</h3>
        <p class="dn__discriminacao" data-discriminacao>{{ nota.discriminacao }}</p>
      </section>

      <!-- Os dados da nota -->
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.notas.detalhe.dados') }}</h3>
        <dl class="dn__campos">
          <div v-if="nota.numero">
            <dt>{{ t('financeiro.notas.detalhe.numero') }}</dt>
            <dd>{{ nota.numero }}</dd>
          </div>
          <div v-if="nota.codigoVerificacao">
            <dt>{{ t('financeiro.notas.detalhe.codigoVerificacao') }}</dt>
            <dd>{{ nota.codigoVerificacao }}</dd>
          </div>
          <div v-if="nota.numeroRps">
            <dt>{{ t('financeiro.notas.detalhe.dps') }}</dt>
            <dd>
              {{
                t('financeiro.notas.detalhe.serieENumero', {
                  serie: nota.serie ?? '1',
                  numero: nota.numeroRps,
                })
              }}
            </dd>
          </div>
          <div>
            <dt>{{ t('financeiro.notas.detalhe.pedida') }}</dt>
            <dd>{{ rotulos.diaEHora(nota.criadoEm) }}</dd>
          </div>
          <div v-if="nota.comandaNumero">
            <dt>{{ t('financeiro.notas.detalhe.conta') }}</dt>
            <dd>
              <RouterLink
                :to="`/clinica/caixa/conta/${encodeURIComponent(nota.comandaId)}`"
                class="dn__conta"
                data-conta
              >
                {{ t('financeiro.notas.contaNumero', { numero: nota.comandaNumero }) }}
              </RouterLink>
            </dd>
          </div>
        </dl>
      </section>
    </div>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('financeiro.notas.detalhe.fechar')"
        @click="aberta = false"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.dn {
  display: grid;
  gap: 1.1rem;
}

.dn__situacao {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  padding: 0.85rem 1rem;
  border: 1px solid var(--linha);
  border-radius: 0.9rem;
}

.dn__situacao-texto {
  display: grid;
  flex: 1 1 14rem;
  gap: 0.3rem;
  min-width: 0;
}

.dn__situacao-linha {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.dn__situacao-meta {
  color: var(--tinta-2);
  font-size: 0.9rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

[data-status='CANCELADA'] [data-selo] {
  text-decoration: line-through;
}

.dn__arquivos {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem 0.9rem;
}

.dn__link,
.dn__conta {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--tinta);
  font-weight: 600;
}

.dn__erro {
  display: grid;
  gap: 0.4rem;
}

.dn__apagado {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  color: var(--tinta-2);
}

.dn__campos {
  display: grid;
  gap: 0.45rem;
  margin: 0;
}

.dn__campos > div {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
}

.dn__campos dt {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--tinta-2);
}

.dn__campos dd {
  margin: 0;
  color: var(--tinta);
  text-align: end;
  overflow-wrap: anywhere;
}

.dn__discriminacao {
  margin: 0;
  padding: 0.7rem 0.85rem;
  border: 1px solid var(--linha);
  border-radius: 0.7rem;
  color: var(--tinta);
  font-size: 0.9rem;
  line-height: 1.5;
  white-space: pre-wrap;
}
</style>
