<script setup lang="ts">
/**
 * A sessão de caixa por dentro, com a conferência (PJ-9NOGHV, guia "financeiro da clínica
 * (núcleo)", seção Rotas: `GET /financeiro/caixa/:id` e `POST /financeiro/caixa/:id/conferir`).
 *
 * Mostra quem operou, os valores do fechamento (fundo, esperado, contado e diferença), o que entrou
 * por forma e o livro da sessão. Quem gere o financeiro (`financeiro.gerir`) confere a sessão
 * FECHADA, com observação: ela passa a CONFERIDA e mostra quem conferiu e quando. A recepção abre a
 * própria sessão (pelo Meu caixa) sem o botão. Aberta, a API responde `CAIXA_NAO_FECHADO`.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import Textarea from 'primevue/textarea'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import {
  ICONE_DO_LANCAMENTO,
  useRotulosDoFinanceiro,
} from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { listarEquipe } from '@/service/parceiro/equipe-service'
import {
  conferirCaixa,
  obterSessaoDeCaixa,
  OBSERVACAO_DA_CONFERENCIA_MAX,
  type LancamentoDaSessao,
  type SessaoDeCaixa,
} from '@/service/parceiro/financeiro-service'

const props = defineProps<{ sessaoId: string | null }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ conferida: [sessao: SessaoDeCaixa] }>()

const { t } = useI18n()
const { store, parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const sessao = ref<SessaoDeCaixa | null>(null)
const nomes = ref<Map<string, string>>(new Map())
const carregando = ref(false)
const erro = ref('')
const observacao = ref('')
const conferindo = ref(false)
const erroAoConferir = ref('')

const podeConferir = computed(
  () => store.temPermissao('financeiro.gerir') && sessao.value?.status === 'FECHADA',
)

async function carregar() {
  if (!props.sessaoId) return
  carregando.value = true
  erro.value = ''

  try {
    const [lida, equipe] = await Promise.all([
      obterSessaoDeCaixa(props.sessaoId, parceiroQuery()),
      listarEquipe(parceiroQuery()).catch(() => null),
    ])
    sessao.value = lida
    nomes.value = new Map((equipe?.membros ?? []).map((m) => [m.usuarioId, m.nome]))
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.sessao.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

watch(
  [aberta, () => props.sessaoId],
  ([agora, id], antes) => {
    if (!agora || !id) return
    if (antes && antes[0] && antes[1] === id && sessao.value?.id === id) return
    if (sessao.value?.id !== id) sessao.value = null
    observacao.value = ''
    erroAoConferir.value = ''
    void carregar()
  },
  { immediate: true },
)

async function conferir() {
  if (!sessao.value || conferindo.value) return
  conferindo.value = true
  erroAoConferir.value = ''

  try {
    const texto = observacao.value.trim()
    const conferida = await conferirCaixa(
      sessao.value.id,
      texto ? { observacao: texto } : {},
      parceiroQuery(),
    )
    /* A resposta não traz o livro: ele não muda com a conferência. */
    sessao.value = { ...conferida, lancamentos: conferida.lancamentos ?? sessao.value.lancamentos }
    observacao.value = ''
    emit('conferida', sessao.value)
  } catch (err) {
    erroAoConferir.value = lerErroDoFinanceiro(err, t('financeiro.sessao.erroAoConferir')).mensagem
  } finally {
    conferindo.value = false
  }
}

/* --------------------------------------------------------------------------------- leitura */

function nomeDe(usuarioId: string | null | undefined) {
  if (!usuarioId) return t('financeiro.sessao.alguem')
  return nomes.value.get(usuarioId) ?? t('financeiro.sessao.alguem')
}

const operador = computed(() => sessao.value?.operadorNome || t('financeiro.sessoes.semNome'))

const meta = computed(() => {
  const s = sessao.value
  if (!s) return ''

  return [
    t('financeiro.sessoes.abertoEm', { quando: rotulos.diaEHora(s.abertaEm) }),
    s.fechadaEm ? t('financeiro.sessoes.fechadoEm', { quando: rotulos.diaEHora(s.fechadaEm) }) : '',
  ]
    .filter(Boolean)
    .join(' · ')
})

const resultado = computed(() => {
  const d = sessao.value?.diferencaCentavos
  if (!sessao.value || sessao.value.status === 'ABERTA' || d === null || d === undefined)
    return null
  if (d === 0) return { texto: t('financeiro.sessoes.bateu'), classe: 'ui-selo--ok' }
  if (d < 0)
    return { texto: t('financeiro.sessoes.aMenos', { valor: reais(-d) }), classe: 'ui-selo--risco' }
  return { texto: t('financeiro.sessoes.aMais', { valor: reais(d) }), classe: 'ui-selo--atencao' }
})

const SELO_DO_STATUS = {
  ABERTA: 'ui-selo--atencao',
  FECHADA: 'ui-selo--contorno',
  CONFERIDA: 'ui-selo--ok',
} as const

const formas = computed(() => (sessao.value?.porForma ?? []).filter((f) => f.quantidade > 0))

const lancamentos = computed(() =>
  [...(sessao.value?.lancamentos ?? [])].sort((a, b) =>
    b.registradoEm.localeCompare(a.registradoEm),
  ),
)

function descricao(l: LancamentoDaSessao) {
  return l.descricao || rotulos.tipoDeLancamento(l.tipo)
}

function metaDoLancamento(l: LancamentoDaSessao) {
  const hora = rotulos.diaEHora(l.registradoEm)
  return l.descricao ? `${rotulos.tipoDeLancamento(l.tipo)} · ${hora}` : hora
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.sessao.titulo')"
    icone="ph ph-cash-register"
    largura="34rem"
  >
    <div class="sg">
      <div v-if="carregando && !sessao" class="sg__carregando" aria-busy="true">
        <Skeleton width="60%" height="1.1rem" />
        <Skeleton width="100%" height="5rem" />
        <Skeleton width="100%" height="8rem" />
      </div>

      <p v-else-if="erro && !sessao" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('cadastro.tentarDeNovo')"
          @click="carregar"
        />
      </p>

      <template v-else-if="sessao">
        <header class="sg__cabeca">
          <strong class="sg__nome">
            {{ operador }}
            <span class="ui-selo" :class="SELO_DO_STATUS[sessao.status]">
              {{ t(`financeiro.sessoes.status.${sessao.status}`) }}
            </span>
          </strong>
          <span class="sg__meta">{{ meta }}</span>
        </header>

        <!-- O fechamento: o que devia ter, o que foi contado e a diferença. -->
        <dl class="sg__valores" data-valores>
          <div>
            <dt>{{ t('financeiro.sessoes.colunas.fundo') }}</dt>
            <dd class="ui-num">{{ reais(sessao.fundoDeTrocoCentavos) }}</dd>
          </div>
          <div>
            <dt>{{ t('financeiro.sessoes.colunas.esperado') }}</dt>
            <dd class="ui-num">
              {{ reais(sessao.esperadoCentavos ?? sessao.dinheiroNaGavetaCentavos) }}
            </dd>
          </div>
          <div>
            <dt>{{ t('financeiro.sessoes.colunas.contado') }}</dt>
            <dd class="ui-num">
              {{ sessao.contadoCentavos !== null ? reais(sessao.contadoCentavos) : '-' }}
            </dd>
          </div>
          <div class="sg__diferenca">
            <dt>{{ t('financeiro.sessoes.colunas.diferenca') }}</dt>
            <dd>
              <span v-if="resultado" class="ui-selo" :class="resultado.classe">{{
                resultado.texto
              }}</span>
              <span v-else class="ui-selo ui-selo--contorno">{{
                t('financeiro.sessoes.emAberto')
              }}</span>
            </dd>
          </div>
        </dl>

        <p v-if="sessao.observacaoFechamento" class="sg__nota">
          <i class="ph ph-chat-text" aria-hidden="true" />
          <span>
            <strong>{{ t('financeiro.sessao.observacaoDoFechamento') }}</strong>
            {{ sessao.observacaoFechamento }}
          </span>
        </p>

        <!-- A conferência: quem e quando (e o aviso quando foi a mesma pessoa que operou). -->
        <section
          v-if="sessao.status === 'CONFERIDA'"
          class="sg__conferida"
          data-conferida
          role="status"
        >
          <i class="ph ph-seal-check" aria-hidden="true" />
          <span class="sg__conferida-texto">
            <strong>{{
              t('financeiro.sessao.conferidaPor', {
                nome: nomeDe(sessao.conferidaPorId),
                quando: rotulos.diaEHora(sessao.conferidaEm),
              })
            }}</strong>
            <span v-if="sessao.observacaoConferencia">{{ sessao.observacaoConferencia }}</span>
            <span v-if="sessao.conferidaPelaMesmaPessoa" class="sg__mesma">
              {{ t('financeiro.sessao.mesmaPessoa') }}
            </span>
          </span>
        </section>

        <!-- O que entrou por forma. -->
        <section v-if="formas.length" class="sg__bloco">
          <h3 class="sg__subtitulo">{{ t('financeiro.sessao.porForma') }}</h3>
          <ul class="ui-lista">
            <li v-for="f in formas" :key="f.forma" class="ui-linha sg__forma">
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo">{{ rotulos.forma(f.forma) }}</strong>
                <span class="ui-linha__meta">
                  {{ t('financeiro.caixa.formas.quantidade', { n: f.quantidade }, f.quantidade) }}
                </span>
              </span>
              <strong class="ui-num">{{ reais(f.valorCentavos) }}</strong>
            </li>
          </ul>
        </section>

        <!-- O livro da sessão. -->
        <section class="sg__bloco" data-livro>
          <h3 class="sg__subtitulo">{{ t('financeiro.caixa.livro.titulo') }}</h3>
          <ul v-if="lancamentos.length" class="ui-lista">
            <li v-for="l in lancamentos" :key="l.id" class="ui-linha sg__lancamento">
              <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
                <i :class="ICONE_DO_LANCAMENTO[l.tipo] ?? 'ph ph-swap'" />
              </span>
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo">{{ descricao(l) }}</strong>
                <span class="ui-linha__meta">{{ metaDoLancamento(l) }}</span>
              </span>
              <strong class="ui-num" :class="{ sg__saida: l.valorCentavos < 0 }">
                {{ reais(l.valorCentavos) }}
              </strong>
            </li>
          </ul>
          <p v-else class="sg__nada">{{ t('financeiro.caixa.livro.vazio') }}</p>
        </section>

        <!-- Conferir: só quem gere o financeiro, só a sessão fechada. -->
        <section v-if="podeConferir" class="sg__bloco sg__conferir" data-conferir>
          <h3 class="sg__subtitulo">{{ t('financeiro.sessao.conferirTitulo') }}</h3>
          <p class="eg__dica">{{ t('financeiro.sessao.conferirDica') }}</p>
          <label class="eg__rotulo" for="sg-observacao">{{
            t('financeiro.sessao.observacao')
          }}</label>
          <Textarea
            id="sg-observacao"
            v-model="observacao"
            rows="2"
            auto-resize
            :maxlength="OBSERVACAO_DA_CONFERENCIA_MAX"
            :placeholder="t('financeiro.sessao.observacaoExemplo')"
            :disabled="conferindo"
          />
        </section>

        <p v-if="erroAoConferir" class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroAoConferir }}</span>
        </p>
      </template>
    </div>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('financeiro.contaDaOrigem.fechar')"
        @click="aberta = false"
      />
      <Button
        v-if="podeConferir"
        type="button"
        icon="ph ph-seal-check"
        :label="t('financeiro.sessao.conferir')"
        :loading="conferindo"
        @click="conferir"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.sg {
  display: grid;
  gap: 1.1rem;
}

.sg__carregando {
  display: grid;
  gap: 0.75rem;
}

.sg__cabeca {
  display: grid;
  gap: 0.25rem;
}

.sg__nome {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  font-size: 1.05rem;
}

.sg__meta {
  color: var(--tinta-2);
  font-size: 0.875rem;
}

.sg__valores {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem 1rem;
  margin: 0;
  padding: 0.85rem 1rem;
  border-radius: 0.85rem;
  background: var(--superficie-2);
}

.sg__valores > div {
  display: grid;
  gap: 0.15rem;
}

.sg__valores dt {
  color: var(--tinta-2);
  font-size: 0.8rem;
}

.sg__valores dd {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
}

.sg__nota {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.9rem;
}

.sg__nota strong {
  color: var(--tinta-1);
  margin-inline-end: 0.25rem;
}

.sg__conferida {
  display: flex;
  gap: 0.65rem;
  padding: 0.75rem 0.85rem;
  border-radius: 0.85rem;
  background: var(--ok-fundo);
  color: var(--ok-tinta);
  font-size: 0.9rem;
}

.sg__conferida > i {
  margin-top: 0.15rem;
  font-size: 1.1rem;
}

.sg__conferida-texto {
  display: grid;
  gap: 0.2rem;
}

.sg__mesma {
  font-weight: 600;
}

.sg__bloco {
  display: grid;
  gap: 0.5rem;
}

.sg__subtitulo {
  margin: 0;
  font-size: 0.9rem;
  color: var(--tinta-2);
}

.sg__forma {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
}

.sg__lancamento {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.25rem 0.75rem;
}

.sg__saida {
  color: var(--risco-tinta);
}

.sg__nada {
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.9rem;
}

.sg__conferir {
  padding-top: 0.25rem;
  border-top: 1px solid var(--linha);
}
</style>
