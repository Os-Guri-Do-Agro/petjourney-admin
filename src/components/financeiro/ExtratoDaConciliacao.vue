<script setup lang="ts">
/**
 * Recebíveis › Conciliação › Pelo extrato (PJ-0Y53MY, guia "repasse, maquininhas, convênios e
 * conciliação", "Extrato (OFX ou CSV)"): a pessoa escolhe o arquivo do banco ou da maquininha, a
 * tela lê o texto (`FileReader.readAsText`) e a API sugere o que casa com cada linha (o lote do dia
 * ou uma parcela, exata ou com diferença). **Nada é gravado sem o clique**: cada linha tem o seu
 * "Liquidar", que manda os `parcelaIds` da sugestão, o previsto e o valor e a data da linha.
 *
 * Débitos (tarifas) e créditos sem casamento aparecem sem sugestão. Lote com mais de 50 parcelas
 * abre a gaveta do lote (que divide em blocos), já com o valor e o dia da linha. Só
 * `financeiro.gerir` (a leitura é do gerir).
 */
import Button from 'primevue/button'
import FileUpload, { type FileUploadUploaderEvent } from 'primevue/fileupload'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import '@/components/parceiro/estabelecimento/gaveta.css'
import { chaveDoLote } from '@/components/financeiro/conciliacao'
import {
  dataDoDia,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  EXTRATO_MAX_CARACTERES,
  EXTRATO_MAX_DIAS,
  EXTRATO_MAX_LANCAMENTOS,
  formatoDoExtrato,
  lerExtrato,
  liquidarRecebiveis,
  PARCELAS_POR_LIQUIDACAO,
  type CasamentoDoExtrato,
  type LinhaDoExtrato,
  type ResultadoDoExtrato,
} from '@/service/parceiro/financeiro-recebiveis-service'
import type { Convenio, Maquininha } from '@/service/parceiro/financeiro-service'

const props = defineProps<{ maquininhas: Maquininha[]; convenios: Convenio[] }>()
const emit = defineEmits<{ mudou: [] }>()

const { t } = useI18n()
const toast = useToast()
const route = useRoute()
const router = useRouter()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

/* ------------------------------------------------------------------------------ a leitura */

/* O `clear()` existe no FileUpload, mas o tipo do PrimeVue só declara o `upload()`. */
const escolha = ref<{ clear: () => void } | null>(null)
const nomeDoArquivo = ref('')
const lendo = ref(false)
const erroDaLeitura = ref('')
const resultado = ref<ResultadoDoExtrato | null>(null)

const MOTIVOS = ['FORMATO', 'VAZIO', 'TAMANHO', 'LINHAS_DEMAIS', 'PERIODO_LONGO']

function motivo(reason: string) {
  return t(`financeiro.recebiveis.conciliacao.extrato.invalido.${reason}`, {
    caracteres: EXTRATO_MAX_CARACTERES.toLocaleString(rotulos.intl()),
    linhas: EXTRATO_MAX_LANCAMENTOS.toLocaleString(rotulos.intl()),
    dias: EXTRATO_MAX_DIAS,
  })
}

function lerTexto(arquivo: File, codificacao: string) {
  return new Promise<string>((resolve, reject) => {
    const leitor = new FileReader()
    leitor.onload = () => resolve(typeof leitor.result === 'string' ? leitor.result : '')
    leitor.onerror = () => reject(leitor.error)
    leitor.readAsText(arquivo, codificacao)
  })
}

async function aoEscolher(evento: FileUploadUploaderEvent) {
  const arquivo = Array.isArray(evento.files) ? evento.files[0] : evento.files
  escolha.value?.clear()
  if (!arquivo || lendo.value) return
  nomeDoArquivo.value = arquivo.name
  erroDaLeitura.value = ''
  resultado.value = null
  porLinha.value = {}
  /* Nem lê o que certamente passa do limite (cada caractere tem pelo menos um byte... e até 4). */
  if (arquivo.size > EXTRATO_MAX_CARACTERES * 4) {
    erroDaLeitura.value = motivo('TAMANHO')
    return
  }
  lendo.value = true
  try {
    let conteudo = await lerTexto(arquivo, 'utf-8')
    /* Extrato de banco costuma vir em Latin-1: com letra quebrada, lê de novo nele. */
    if (conteudo.includes('�')) conteudo = await lerTexto(arquivo, 'iso-8859-1')
    if (!conteudo.trim()) {
      erroDaLeitura.value = motivo('VAZIO')
      return
    }
    if (conteudo.length > EXTRATO_MAX_CARACTERES) {
      erroDaLeitura.value = motivo('TAMANHO')
      return
    }
    resultado.value = await lerExtrato(
      { formato: formatoDoExtrato(arquivo.name, conteudo), conteudo },
      parceiroQuery(),
    )
    filtro.value = 'todas'
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.recebiveis.conciliacao.extrato.erro'))
    const reason = lido.reason || String(lido.detalhes.reason ?? '')
    erroDaLeitura.value =
      lido.codigo === 'EXTRATO_INVALIDO' && MOTIVOS.includes(reason)
        ? motivo(reason)
        : lido.mensagem
  } finally {
    lendo.value = false
  }
}

/* ------------------------------------------------------------------------------ as linhas */

type Filtro = 'todas' | 'comSugestao'
const filtro = ref<Filtro>('todas')

const linhas = computed(() => {
  const todas = resultado.value?.linhas ?? []
  return filtro.value === 'comSugestao' ? todas.filter((l) => l.casamento) : todas
})

const opcoesDeFiltro = computed(() => [
  {
    valor: 'todas',
    rotulo: t('financeiro.recebiveis.conciliacao.extrato.filtro.todas', {
      n: resultado.value?.linhas.length ?? 0,
    }),
  },
  {
    valor: 'comSugestao',
    rotulo: t('financeiro.recebiveis.conciliacao.extrato.filtro.comSugestao', {
      n: resultado.value?.casados ?? 0,
    }),
  },
])

function diaComSemana(dia: string) {
  return dataDoDia(dia).toLocaleDateString(rotulos.intl(), {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

function valorComSinal(centavos: number) {
  return centavos < 0 ? `−${reais(Math.abs(centavos))}` : `+${reais(centavos)}`
}

function nomeDaOrigem(c: CasamentoDoExtrato) {
  if (c.origem.tipo === 'CARTAO') {
    return (
      props.maquininhas.find((m) => m.id === c.origem.id)?.nome ?? t('financeiro.recebiveis.cartao')
    )
  }
  const nome = props.convenios.find((cv) => cv.id === c.origem.id)?.nome
  return nome
    ? t('financeiro.recebiveis.origem.convenio', { nome })
    : t('financeiro.recebiveis.convenio')
}

/** "Lote · Stone balcão · vence sex., 01/01/2027 · 1 parcela" */
function textoDaSugestao(c: CasamentoDoExtrato) {
  return [
    t(`financeiro.recebiveis.conciliacao.extrato.tipo.${c.tipo}`),
    nomeDaOrigem(c),
    t('financeiro.recebiveis.conciliacao.extrato.vence', { dia: diaComSemana(c.vencimento) }),
    t('financeiro.recebiveis.parcelas', { n: c.quantidade }, c.quantidade),
  ].join(' · ')
}

/* ----------------------------------------------------------------------- liquidar a linha */

type EstadoDaLinha =
  | { estado: 'salvando' }
  | { estado: 'feito'; recebido: number; diferenca: number }
  | { estado: 'confirmar'; diferenca: number }
  | { estado: 'erro'; mensagem: string }

const porLinha = ref<Record<number, EstadoDaLinha>>({})

function marcar(linha: LinhaDoExtrato, estado: EstadoDaLinha) {
  porLinha.value = { ...porLinha.value, [linha.linha]: estado }
}

function estadoDe(linha: LinhaDoExtrato) {
  return porLinha.value[linha.linha] ?? null
}

/** Lote grande (mais de 50, ou mais ids do que a sugestão traz): a gaveta do lote divide. */
function abrirOLote(linha: LinhaDoExtrato, c: CasamentoDoExtrato) {
  const origem = `${c.origem.tipo === 'CARTAO' ? 'maq' : 'conv'}:${c.origem.id ?? ''}`
  void router.replace({
    query: {
      ...route.query,
      lote: chaveDoLote(c.vencimento, origem),
      valor: String(linha.valorCentavos),
      credito: linha.data,
    },
  })
}

async function liquidar(linha: LinhaDoExtrato, confirmar = false) {
  const c = linha.casamento
  if (!c || estadoDe(linha)?.estado === 'salvando') return
  if (c.parcelaIds.length > PARCELAS_POR_LIQUIDACAO || c.parcelaIds.length < c.quantidade) {
    abrirOLote(linha, c)
    return
  }
  marcar(linha, { estado: 'salvando' })
  try {
    const feito = await liquidarRecebiveis(
      {
        parcelaIds: c.parcelaIds,
        previstoCentavos: c.previstoCentavos,
        valorRecebidoCentavos: linha.valorCentavos,
        dataDoCredito: linha.data,
        confirmarDiferenca: confirmar,
      },
      parceiroQuery(),
    )
    marcar(linha, {
      estado: 'feito',
      recebido: feito.recebidoCentavos,
      diferenca: feito.diferencaCentavos,
    })
    toast.add({
      severity: 'success',
      summary: t('financeiro.recebiveis.conciliacao.feito.titulo'),
      detail: t(
        'financeiro.recebiveis.conciliacao.feito.texto',
        {
          n: feito.parcelas,
          valor: reais(feito.recebidoCentavos),
          dia: rotulos.dia(feito.dataDoCredito),
        },
        feito.parcelas,
      ),
      life: 4000,
    })
    emit('mudou')
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.recebiveis.conciliacao.erro'))
    const reason = lido.reason || String(lido.detalhes.reason ?? '')
    const diferenca = Number(lido.detalhes.diferencaCentavos)
    if (lido.codigo === 'CONCILIACAO_DIVERGENTE') {
      marcar(linha, {
        estado: 'confirmar',
        diferenca: Number.isFinite(diferenca)
          ? diferenca
          : linha.valorCentavos - c.previstoCentavos,
      })
    } else if (lido.codigo === 'FINANCEIRO_ALTERADO') {
      marcar(linha, {
        estado: 'erro',
        mensagem: t('financeiro.recebiveis.conciliacao.extrato.alterado'),
      })
    } else if (
      lido.codigo === 'PARCELA_NAO_ABERTA' ||
      (lido.codigo === 'CONCILIACAO_PARCELA_INVALIDA' && reason === 'NENHUMA_ABERTA')
    ) {
      marcar(linha, {
        estado: 'erro',
        mensagem: t('financeiro.recebiveis.conciliacao.extrato.jaTeveBaixa'),
      })
    } else if (lido.codigo === 'OPERACAO_DEMOROU_DEMAIS') {
      marcar(linha, { estado: 'erro', mensagem: t('financeiro.recebiveis.conciliacao.demorou') })
    } else if (lido.codigo === 'FINANCEIRO_PERIODO_FECHADO') {
      marcar(linha, {
        estado: 'erro',
        mensagem: t('financeiro.recebiveis.conciliacao.extrato.periodoFechado'),
      })
    } else {
      marcar(linha, { estado: 'erro', mensagem: lido.mensagem })
    }
  }
}

function agoraNao(linha: LinhaDoExtrato) {
  const copia = { ...porLinha.value }
  delete copia[linha.linha]
  porLinha.value = copia
}

function textoDaConfirmacao(diferenca: number) {
  return t(
    diferenca < 0
      ? 'financeiro.recebiveis.conciliacao.confirmar.menos'
      : 'financeiro.recebiveis.conciliacao.confirmar.mais',
    { valor: reais(Math.abs(diferenca)) },
  )
}
</script>

<template>
  <div class="ex" data-extrato-da-conciliacao>
    <!-- Escolher o arquivo -->
    <section class="ui-folha ui-cartao" aria-labelledby="ex-ler" data-ler-extrato>
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-file-arrow-up" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="ex-ler" class="ui-cartao__titulo">
            {{ t('financeiro.recebiveis.conciliacao.extrato.titulo') }}
          </h2>
          <p class="ui-cartao__descricao">
            {{ t('financeiro.recebiveis.conciliacao.extrato.descricao') }}
          </p>
        </span>
      </header>

      <div class="ex__escolha">
        <FileUpload
          ref="escolha"
          mode="basic"
          auto
          custom-upload
          choose-icon="ph ph-file-arrow-up"
          :choose-label="
            resultado
              ? t('financeiro.recebiveis.conciliacao.extrato.outro')
              : t('financeiro.recebiveis.conciliacao.extrato.escolher')
          "
          :disabled="lendo"
          data-escolher-extrato
          @uploader="aoEscolher"
        />
        <small class="eg__dica">{{
          t('financeiro.recebiveis.conciliacao.extrato.limites', {
            caracteres: EXTRATO_MAX_CARACTERES.toLocaleString(rotulos.intl()),
            linhas: EXTRATO_MAX_LANCAMENTOS.toLocaleString(rotulos.intl()),
            dias: EXTRATO_MAX_DIAS,
          })
        }}</small>
      </div>

      <div v-if="lendo" class="ex__lendo" aria-busy="true" data-lendo>
        <i class="ph ph-spinner-gap ex__girando" aria-hidden="true" />
        <span>{{
          t('financeiro.recebiveis.conciliacao.extrato.lendo', { nome: nomeDoArquivo })
        }}</span>
      </div>

      <div v-else-if="erroDaLeitura" class="ex__invalido" role="alert" data-extrato-invalido>
        <i class="ph ph-file-x" aria-hidden="true" />
        <span>
          <strong>{{ t('financeiro.recebiveis.conciliacao.extrato.naoDeu') }}</strong>
          <span>{{ erroDaLeitura }}</span>
        </span>
      </div>

      <dl v-else-if="resultado" class="ex__resumo" data-resumo-do-extrato>
        <div class="ex__resumo-arquivo">
          <dt>{{ t('financeiro.recebiveis.conciliacao.extrato.arquivo') }}</dt>
          <dd>{{ nomeDoArquivo }}</dd>
        </div>
        <div>
          <dt>{{ t('financeiro.recebiveis.conciliacao.extrato.lancamentos') }}</dt>
          <dd class="ui-num">{{ resultado.lancamentos }}</dd>
        </div>
        <div>
          <dt>{{ t('financeiro.recebiveis.conciliacao.extrato.creditos') }}</dt>
          <dd class="ui-num">{{ resultado.creditos }}</dd>
        </div>
        <div>
          <dt>{{ t('financeiro.recebiveis.conciliacao.extrato.casados') }}</dt>
          <dd class="ui-num">{{ resultado.casados }}</dd>
        </div>
        <div>
          <dt>{{ t('financeiro.recebiveis.conciliacao.extrato.exatos') }}</dt>
          <dd class="ui-num">{{ resultado.exatos }}</dd>
        </div>
      </dl>
    </section>

    <div v-if="lendo && !resultado" class="ui-folha ui-cartao" aria-busy="true">
      <Skeleton width="14rem" height="1.1rem" />
      <Skeleton width="100%" height="5rem" />
    </div>

    <!-- As linhas, com a sugestão ao lado -->
    <section
      v-if="resultado"
      class="ui-folha ui-cartao"
      aria-labelledby="ex-linhas"
      data-linhas-do-extrato
    >
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-list-checks" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="ex-linhas" class="ui-cartao__titulo">
            {{ t('financeiro.recebiveis.conciliacao.extrato.linhas') }}
          </h2>
          <p class="ui-cartao__descricao">
            {{ t('financeiro.recebiveis.conciliacao.extrato.nadaSemClique') }}
          </p>
        </span>
      </header>

      <SelectButton
        v-model="filtro"
        :options="opcoesDeFiltro"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('financeiro.recebiveis.conciliacao.extrato.filtro.rotulo')"
        class="ex__filtro"
        data-filtro-linhas
      />

      <p v-if="!linhas.length" class="eg__dica" data-sem-linhas>
        {{ t('financeiro.recebiveis.conciliacao.extrato.semCasamento') }}
      </p>

      <ul v-else class="ui-lista">
        <li
          v-for="linha in linhas"
          :key="linha.linha"
          class="ui-linha ex__linha"
          :class="{
            'ex__linha--feita': estadoDe(linha)?.estado === 'feito',
            'ex__linha--debito': linha.valorCentavos < 0,
          }"
          :data-linha="linha.linha"
        >
          <span class="ui-linha__texto ex__origem-da-linha">
            <strong class="ui-linha__titulo">{{
              linha.descricao || t('financeiro.recebiveis.conciliacao.extrato.semDescricao')
            }}</strong>
            <span class="ui-linha__meta">{{ diaComSemana(linha.data) }}</span>
          </span>

          <strong
            class="ui-num ex__valor"
            :class="linha.valorCentavos < 0 ? 'ex__valor--saiu' : 'ex__valor--entrou'"
            data-valor
            >{{ valorComSinal(linha.valorCentavos) }}</strong
          >

          <span class="ex__sugestao" data-sugestao>
            <template v-if="linha.casamento">
              <span class="ex__sugestao-texto">
                <i class="ph ph-link-simple" aria-hidden="true" />
                <span>{{ textoDaSugestao(linha.casamento) }}</span>
              </span>
              <span class="ex__sugestao-meta">
                <span v-if="linha.casamento.exato" class="ui-selo ui-selo--ok" data-exata>{{
                  t('financeiro.recebiveis.conciliacao.extrato.exata')
                }}</span>
                <span v-else class="ui-selo ui-selo--atencao" data-com-diferenca>{{
                  t('financeiro.recebiveis.conciliacao.extrato.comDiferenca', {
                    valor: reais(Math.abs(linha.casamento.diferencaCentavos)),
                  })
                }}</span>
                <span class="ui-num">{{
                  t('financeiro.recebiveis.conciliacao.extrato.previsto', {
                    valor: reais(linha.casamento.previstoCentavos),
                  })
                }}</span>
              </span>
            </template>
            <span v-else-if="linha.valorCentavos < 0" class="ex__sem" data-debito>{{
              t('financeiro.recebiveis.conciliacao.extrato.debito')
            }}</span>
            <span v-else class="ex__sem" data-sem-sugestao>{{
              t('financeiro.recebiveis.conciliacao.extrato.semSugestao')
            }}</span>
          </span>

          <span class="ex__acao">
            <template v-if="estadoDe(linha)?.estado === 'feito'">
              <span class="ui-selo ui-selo--ok" data-liquidada>
                <i class="ph ph-check" aria-hidden="true" />
                {{ t('financeiro.recebiveis.conciliacao.extrato.liquidada') }}
              </span>
            </template>
            <Button
              v-else-if="linha.casamento && estadoDe(linha)?.estado !== 'confirmar'"
              type="button"
              size="small"
              icon="ph ph-check"
              :label="t('financeiro.recebiveis.conciliacao.extrato.liquidar')"
              :loading="estadoDe(linha)?.estado === 'salvando'"
              data-liquidar
              @click="liquidar(linha)"
            />
          </span>

          <!-- A diferença acima de R$ 1,00: pergunta na própria linha -->
          <div
            v-if="estadoDe(linha)?.estado === 'confirmar'"
            class="ex__confirmar"
            data-confirmar-linha
          >
            <span class="ex__confirmar-texto">
              <i class="ph ph-scales" aria-hidden="true" />
              <span>{{
                textoDaConfirmacao(
                  (estadoDe(linha) as { diferenca: number } | null)?.diferenca ?? 0,
                )
              }}</span>
            </span>
            <span class="ex__confirmar-botoes">
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                :label="t('financeiro.recebiveis.conciliacao.extrato.agoraNao')"
                data-agora-nao
                @click="agoraNao(linha)"
              />
              <Button
                type="button"
                size="small"
                icon="ph ph-check"
                :label="t('financeiro.recebiveis.conciliacao.confirmar.sim')"
                data-confirmar
                @click="liquidar(linha, true)"
              />
            </span>
          </div>

          <p
            v-else-if="estadoDe(linha)?.estado === 'erro'"
            class="eg__erro ex__erro"
            role="alert"
            data-erro-linha
          >
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ (estadoDe(linha) as { mensagem: string }).mensagem }}</span>
          </p>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.ex {
  display: grid;
  gap: 1rem;
}

.ex__escolha {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem 1rem;
}

.ex__lendo,
.ex__invalido {
  display: flex;
  gap: 0.6rem;
  padding: 0.7rem 0.9rem;
  border-radius: 0.8rem;
  background: var(--superficie-2);
  color: var(--tinta);
  font-size: 0.92rem;
}

.ex__invalido {
  background: var(--risco-fundo);
  color: var(--risco-tinta);
}

.ex__invalido > span {
  display: grid;
  gap: 0.15rem;
}

.ex__lendo i,
.ex__invalido i {
  margin-top: 2px;
}

.ex__girando {
  animation: ex-girar 1s linear infinite;
}

@keyframes ex-girar {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ex__girando {
    animation: none;
  }
}

.ex__resumo {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.6rem 2rem;
  margin: 0;
}

.ex__resumo div {
  display: grid;
  gap: 0.1rem;
}

.ex__resumo dt {
  color: var(--tinta-2);
  font-size: 0.8rem;
}

.ex__resumo dd {
  margin: 0;
  color: var(--tinta);
  font-weight: 700;
}

.ex__resumo-arquivo dd {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.ex__filtro {
  justify-self: start;
}

/* A linha: o que diz o extrato, o valor, a sugestão e o botão; embaixo, a confirmação ou o erro. */
.ex__linha {
  display: grid;
  grid-template-columns: minmax(10rem, 1fr) auto minmax(14rem, 1.4fr) auto;
  align-items: center;
  gap: 0.5rem 1rem;
}

@media (max-width: 1180px) {
  .ex__linha {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .ex__sugestao {
    grid-column: 1 / -1;
  }

  .ex__acao {
    grid-column: 1 / -1;
    justify-self: start;
  }
}

.ex__linha--feita .ex__origem-da-linha,
.ex__linha--feita .ex__valor,
.ex__linha--feita .ex__sugestao {
  opacity: 0.6;
}

.ex__valor {
  font-weight: 700;
}

.ex__valor--entrou {
  color: var(--ok-tinta);
}

.ex__valor--saiu {
  color: var(--risco-tinta);
}

.ex__sugestao {
  display: grid;
  gap: 0.25rem;
  min-width: 0;
  font-size: 0.88rem;
}

.ex__sugestao-texto {
  display: flex;
  gap: 0.4rem;
  color: var(--tinta);
}

.ex__sugestao-texto i {
  margin-top: 2px;
  color: var(--tinta-2);
}

.ex__sugestao-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.6rem;
  color: var(--tinta-2);
  font-size: 0.82rem;
}

.ex__sem {
  color: var(--tinta-2);
}

.ex__acao {
  justify-self: end;
}

.ex__confirmar {
  display: flex;
  flex-wrap: wrap;
  grid-column: 1 / -1;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  padding: 0.6rem 0.85rem;
  border-radius: 0.8rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.9rem;
}

.ex__confirmar-texto {
  display: flex;
  gap: 0.45rem;
  font-weight: 600;
}

.ex__confirmar-texto i {
  margin-top: 2px;
}

.ex__confirmar-botoes {
  display: flex;
  gap: 0.5rem;
}

.ex__erro {
  grid-column: 1 / -1;
  margin: 0;
}
</style>
