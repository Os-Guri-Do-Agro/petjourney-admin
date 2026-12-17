<script setup lang="ts">
/**
 * Revisar e finalizar o atendimento (E4-01, guia e4 5.5 e 6.8). Antes de finalizar, a tela mostra
 * o que vai ao responsável quando o resumo for liberado: depois, orientação errada só se corrige
 * por adendo. Finalizar não publica (o resumo se libera depois) e a copy nunca diz "assinado
 * digitalmente".
 *
 * - Quem finaliza o atendimento de outro veterinário confirma que assina o que não escreveu
 *   (`confirmarOutroResponsavel`; sem isso, 409 `ATENDIMENTO_DE_OUTRO_PROFISSIONAL`).
 * - A senha da conta, a cada 15 minutos por sessão (401 `ASSINATURA_SENHA_EXIGIDA`).
 * - O selo do CRMV (E1-08): sem ele, 403 `CRMV_NAO_CONFERIDO`; o aviso fica no botão, nunca o
 *   esconde.
 * - 422 `ATENDIMENTO_INCOMPLETO`: o que falta, com o atalho para a seção.
 * - Pergunta obrigatória de modelo vazia (PJ-22G29Q, `MODELO_CAMPO_OBRIGATORIO`): a frase diz
 *   quais perguntas e de que modelo, e o atalho leva à parte da primeira.
 * - **Com ficha cirúrgica** (PJ-8CW620): a gaveta lê a ficha, mostra o resumo e manda a `versao` e
 *   a `versaoDoRegistro` que mostrou. Se alguém mexeu nela depois (409 `CIRURGIA_ALTERADA`), relê,
 *   avisa e pede a confirmação de novo. O que a ficha cobra (sem alta, grave sem contato...) leva à
 *   seção da ficha.
 */
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  motivoDaRecusa,
  ROTA_DA_IDENTIDADE,
  useSeloDeAssinatura,
  type MotivoDaRecusa,
} from '@/composables/useSeloDeAssinatura'
import { ApiError } from '@/service/api'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import { lerCirurgia, TIPOS_COM_CIRURGIA, type Cirurgia } from '@/service/parceiro/cirurgia-service'
import {
  horaDoIso,
  rotaDaFicha,
  SECAO_DA_FALTA_DA_CIRURGIA,
  type Secao,
} from '@/components/cirurgia/ficha-cirurgica'
import {
  finalizarAtendimento,
  obterAtendimento,
  type Atendimento,
} from '@/service/parceiro/atendimentos-service'

import {
  FALTAS_CONHECIDAS,
  SECAO_DA_FALTA,
  type AbaDoAtendimento,
  type RascunhoNaTela,
} from './rascunho-do-atendimento'
import SenhaDaAssinatura from './SenhaDaAssinatura.vue'
import { useSenhaDaAssinatura } from './useSenhaDaAssinatura'

const props = defineProps<{
  atendimento: Atendimento
  rascunho: RascunhoNaTela
  versao: number
  dispositivoId: string
  /** Grava o que está pendente antes de finalizar; `false` quando não deu. */
  esperarGravar: () => Promise<boolean>
  /** As perguntas obrigatórias dos modelos ainda vazias, com a parte e o modelo. */
  faltasDosModelos?: { rotulo: string; secao: AbaDoAtendimento | 'EVOLUCAO'; modeloNome: string }[]
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{
  finalizado: [atendimento: Atendimento]
  faltam: [faltam: string[]]
  irPara: [secao: AbaDoAtendimento]
  alterado: []
}>()

const { t, te } = useI18n()
const { store, parceiroQuery } = useParceiroPortal()
const selo = useSeloDeAssinatura()
const senha = useSenhaDaAssinatura()
const chaveador = criarChaveadorDeIdempotencia()

const confirmarOutro = ref(false)
const pedirConfirmacao = ref(false)
const faltam = ref<string[]>([])
const recusa = ref<MotivoDaRecusa | null>(null)
const erro = ref('')
const salvando = ref(false)

/* ----------------------------------------------------------------- a ficha cirúrgica */

const comCirurgia = computed(() =>
  (TIPOS_COM_CIRURGIA as readonly string[]).includes(props.atendimento.tipo),
)
/** A ficha que a gaveta mostra: as versões dela vão no finalizar. */
const ficha = ref<Cirurgia | null>(null)
const lendoFicha = ref(false)
/** Alguém mexeu na ficha depois que a gaveta abriu (409 `CIRURGIA_ALTERADA`). */
const fichaMudou = ref(false)
/** A conduta ou a observação da ficha que o finalizar recusou: o atalho para a seção. */
const secaoDoErro = ref<Secao | null>(null)

async function lerFicha() {
  if (!comCirurgia.value) {
    ficha.value = null
    return
  }
  lendoFicha.value = true
  try {
    ficha.value = await lerCirurgia(props.atendimento.id, parceiroQuery())
  } catch {
    /* Sem a ficha, o finalizar recusa com `CIRURGIA_ALTERADA` e a gaveta tenta de novo. */
    ficha.value = null
  } finally {
    lendoFicha.value = false
  }
}

const resumoDaFicha = computed(() => {
  const f = ficha.value
  if (!f) return ''
  const fase =
    f.fase === 'ALTA' && f.altaEm
      ? t('atendimento.finalizar.cirurgia.altaAs', { hora: horaDoIso(f.altaEm) })
      : t(`cirurgia.fase.${f.fase}`)
  return [f.procedimento, fase].join(' · ')
})

/** O responsável é outro: a confirmação aparece de saída, sem esperar o 409. */
const deOutro = computed(
  () =>
    Boolean(store.eu?.profissional?.id) &&
    store.eu?.profissional?.id !== props.atendimento.profissional.id,
)

watch(aberta, (agora) => {
  if (agora) {
    confirmarOutro.value = false
    pedirConfirmacao.value = deOutro.value
    faltam.value = []
    recusa.value = null
    erro.value = ''
    fichaMudou.value = false
    secaoDoErro.value = null
    void conferirFaltas()
    void lerFicha()
  } else {
    senha.limpar()
  }
})

/**
 * As faltas da última leitura do atendimento ficam velhas depois de um salvamento automático (a
 * resposta da gravação só traz a versão): aberta logo depois de salvar, a gaveta listava como
 * pendente a seção que acabou de ser salva (teste de 16/12/2026). Grava o pendente e relê; se a
 * leitura falhar, ficam as da tela, e o 422 do finalizar corrige.
 */
async function conferirFaltas() {
  const id = props.atendimento.id
  const daTela = [...props.atendimento.faltamParaFinalizar]
  let lidas = daTela
  try {
    if (await props.esperarGravar()) {
      lidas = (await obterAtendimento(id, props.dispositivoId, parceiroQuery())).faltamParaFinalizar
    }
  } catch {
    lidas = daTela
  }
  /* O `GET` do atendimento não conta as perguntas obrigatórias dos modelos (só o finalizar e a
     leitura dos modelos): a gaveta soma pelo que a tela tem. */
  if (props.faltasDosModelos?.length && !lidas.includes('MODELO_CAMPO_OBRIGATORIO')) {
    lidas = [...lidas, 'MODELO_CAMPO_OBRIGATORIO']
  }
  if (aberta.value && props.atendimento.id === id && !recusa.value && !salvando.value) {
    faltam.value = [...lidas]
  }
}

/* ----------------------------------------------------------------- o que vai ao app */

const paraOApp = computed(() => {
  const r = props.rascunho
  const diagnosticos = r.diagnostico.semDiagnostico
    ? []
    : r.diagnostico.itens.filter((item) => item.kind !== 'DIFERENCIAL' && item.descricao.trim())
  return {
    diagnosticos,
    orientacoes: (r.conduta.orientacoes ?? '').trim(),
    sinais: (r.conduta.sinaisDeAlerta ?? '').trim(),
    retorno: r.conduta.retornoEmDias,
  }
})

const soNaClinica = computed(() => {
  const r = props.rascunho
  const diferenciais = r.diagnostico.semDiagnostico
    ? 0
    : r.diagnostico.itens.filter((item) => item.kind === 'DIFERENCIAL' && item.descricao.trim())
        .length
  return { diferenciais, interna: Boolean((r.conduta.observacaoInterna ?? '').trim()) }
})

/** "Temperatura (Exame QA)" e as outras, numa frase; sem a lista, a frase geral dos modelos. */
const fraseDosModelos = computed(() => {
  const lista = props.faltasDosModelos ?? []
  if (!lista.length) return t('modelosNoAtendimento.falta.geral')
  const perguntas = lista.map((falta) => `${falta.rotulo} (${falta.modeloNome})`).join('; ')
  return t('modelosNoAtendimento.falta.quais', { perguntas }, lista.length)
})

/** A parte da primeira pergunta que falta (a evolução ainda não é aba: fica sem atalho). */
const secaoDosModelos = computed(() => {
  const secao = props.faltasDosModelos?.[0]?.secao
  return secao && secao !== 'EVOLUCAO' ? secao : null
})

function fraseDaFalta(codigo: string) {
  if (codigo === 'MODELO_CAMPO_OBRIGATORIO') return fraseDosModelos.value
  if (SECAO_DA_FALTA_DA_CIRURGIA[codigo]) return t(`atendimento.finalizar.cirurgia.falta.${codigo}`)
  return (FALTAS_CONHECIDAS as readonly string[]).includes(codigo) &&
    te(`atendimento.finalizar.falta.${codigo}`)
    ? t(`atendimento.finalizar.falta.${codigo}`)
    : t('atendimento.finalizar.falta.outra')
}

function irPara(codigo: string) {
  const secao =
    codigo === 'MODELO_CAMPO_OBRIGATORIO' ? secaoDosModelos.value : SECAO_DA_FALTA[codigo]
  if (!secao) return
  aberta.value = false
  /* As perguntas que faltam ficam marcadas na parte, como depois da recusa. */
  if (codigo === 'MODELO_CAMPO_OBRIGATORIO') emit('faltam', faltam.value)
  emit('irPara', secao)
}

/* -------------------------------------------------------------------------- finalizar */

async function finalizar() {
  erro.value = ''
  recusa.value = null
  secaoDoErro.value = null
  fichaMudou.value = false
  if (pedirConfirmacao.value && !confirmarOutro.value) {
    erro.value = t('atendimento.finalizar.confirmeOutro')
    return
  }
  salvando.value = true
  try {
    const gravou = await props.esperarGravar()
    if (!gravou) {
      erro.value = t('atendimento.finalizar.naoGravou')
      return
    }
    const corpo = {
      versao: props.versao,
      dispositivoId: props.dispositivoId,
      ...(confirmarOutro.value ? { confirmarOutroResponsavel: true } : {}),
      ...(ficha.value
        ? {
            versaoDaCirurgia: ficha.value.versao,
            versaoDoRegistroDaCirurgia: ficha.value.versaoDoRegistro,
          }
        : {}),
    }
    const novo = await finalizarAtendimento(
      props.atendimento.id,
      { ...corpo, ...senha.campo() },
      chaveador.para({ id: props.atendimento.id, ...corpo }),
      parceiroQuery(),
    )
    chaveador.concluir()
    senha.concluir()
    aberta.value = false
    emit('finalizado', novo)
  } catch (err) {
    if (senha.tratar(err)) return
    const motivo = motivoDaRecusa(err)
    if (motivo) {
      recusa.value = motivo
      return
    }
    const lido = lerErroDoCadastro(err, t('atendimento.finalizar.erro'))
    const detalhes = err instanceof ApiError ? (err.detalhes ?? {}) : {}
    if (lido.codigo === 'ATENDIMENTO_INCOMPLETO') {
      faltam.value = Array.isArray(detalhes.faltam) ? (detalhes.faltam as string[]) : []
      emit('faltam', faltam.value)
      return
    }
    if (lido.codigo === 'ATENDIMENTO_DE_OUTRO_PROFISSIONAL') {
      pedirConfirmacao.value = true
      erro.value = t('atendimento.finalizar.confirmeOutro')
      return
    }
    if (lido.codigo === 'CIRURGIA_ALTERADA') {
      await lerFicha()
      fichaMudou.value = true
      return
    }
    if (
      lido.codigo === 'CIRURGIA_CONTROLADO_SEM_REGISTRO' ||
      lido.codigo === 'CIRURGIA_TEXTO_LONGO_DEMAIS'
    ) {
      secaoDoErro.value = detalhes.origem === 'CONDUTA' ? 'INTERCORRENCIAS' : 'ANESTESIA'
    }
    if (lido.codigo === 'ATENDIMENTO_ALTERADO') {
      erro.value = t('atendimento.finalizar.alterado')
      emit('alterado')
      return
    }
    erro.value = lido.mensagem
  } finally {
    salvando.value = false
  }
}

const aguardaSelo = computed(() => selo.permissaoAguarda('prontuario.finalizar'))
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('atendimento.finalizar.titulo')"
    icone="ph ph-check-circle"
    largura="36rem"
  >
    <form id="finalizar-atendimento" class="eg" novalidate @submit.prevent="finalizar">
      <p class="eg__dica">{{ t('atendimento.finalizar.dica') }}</p>

      <!-- O que falta: o finalizar não passa sem. -->
      <section v-if="faltam.length" class="eg__secao fa__faltam" role="alert">
        <span class="eg__rotulo">{{ t('atendimento.finalizar.faltamTitulo') }}</span>
        <ul class="fa__lista">
          <li v-for="codigo in faltam" :key="codigo">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ fraseDaFalta(codigo) }}</span>
            <Button
              v-if="SECAO_DA_FALTA_DA_CIRURGIA[codigo]"
              :as="RouterLink"
              :to="rotaDaFicha(atendimento.id, SECAO_DA_FALTA_DA_CIRURGIA[codigo])"
              size="small"
              severity="secondary"
              outlined
              :label="t('atendimento.finalizar.cirurgia.abrir')"
            />
            <Button
              v-else-if="
                codigo === 'MODELO_CAMPO_OBRIGATORIO' ? secaoDosModelos : SECAO_DA_FALTA[codigo]
              "
              type="button"
              size="small"
              severity="secondary"
              outlined
              :label="t('atendimento.finalizar.irPara')"
              @click="irPara(codigo)"
            />
          </li>
        </ul>
      </section>

      <!-- A ficha cirúrgica que a gaveta mostrou: as versões dela vão no finalizar. -->
      <section v-if="comCirurgia && (ficha || lendoFicha)" class="eg__secao" data-ficha-cirurgica>
        <span class="eg__rotulo">{{ t('atendimento.finalizar.cirurgia.titulo') }}</span>
        <p v-if="lendoFicha && !ficha" class="eg__dica">
          {{ t('atendimento.finalizar.cirurgia.lendo') }}
        </p>
        <p v-else class="fa__cirurgia">
          <i class="ph ph-first-aid-kit" aria-hidden="true" />
          <span>{{ resumoDaFicha }}</span>
          <RouterLink :to="rotaDaFicha(atendimento.id)">{{
            t('atendimento.finalizar.cirurgia.abrir')
          }}</RouterLink>
        </p>
        <p v-if="fichaMudou" class="eg__aviso" role="alert">
          <i class="ph ph-arrows-clockwise" aria-hidden="true" />
          <span>{{ t('atendimento.finalizar.cirurgia.mudou') }}</span>
        </p>
      </section>

      <!-- O que vai ao responsável quando o resumo for liberado. -->
      <section class="eg__secao">
        <span class="eg__rotulo">{{ t('atendimento.finalizar.vaiAoApp') }}</span>
        <dl class="fa__revisao">
          <div>
            <dt>{{ t('atendimento.finalizar.diagnosticos') }}</dt>
            <dd v-if="rascunho.diagnostico.semDiagnostico">
              {{ t('atendimento.diagnostico.sem') }}
            </dd>
            <dd v-else-if="paraOApp.diagnosticos.length">
              {{ paraOApp.diagnosticos.map((item) => item.descricao.trim()).join('; ') }}
            </dd>
            <dd v-else class="fa__vazio">{{ t('atendimento.finalizar.nada') }}</dd>
          </div>
          <div>
            <dt>{{ t('atendimento.conduta.orientacoes') }}</dt>
            <dd v-if="paraOApp.orientacoes" class="fa__texto">{{ paraOApp.orientacoes }}</dd>
            <dd v-else class="fa__vazio">{{ t('atendimento.finalizar.nada') }}</dd>
          </div>
          <div v-if="paraOApp.sinais">
            <dt>{{ t('atendimento.conduta.sinaisDeAlerta') }}</dt>
            <dd class="fa__texto">{{ paraOApp.sinais }}</dd>
          </div>
          <div v-if="paraOApp.retorno">
            <dt>{{ t('atendimento.conduta.retorno') }}</dt>
            <dd>
              {{ t('atendimento.finalizar.retornoEm', { n: paraOApp.retorno }, paraOApp.retorno) }}
            </dd>
          </div>
        </dl>
        <small class="eg__dica">
          {{
            soNaClinica.diferenciais || soNaClinica.interna
              ? t('atendimento.finalizar.ficaNaClinica')
              : t('atendimento.finalizar.depois')
          }}
        </small>
      </section>

      <!-- Assinar o que outro veterinário escreveu. -->
      <label v-if="pedirConfirmacao" class="fa__confirmar" for="fa-outro">
        <Checkbox v-model="confirmarOutro" input-id="fa-outro" binary :disabled="salvando" />
        <span>{{
          t('atendimento.finalizar.outroResponsavel', { nome: atendimento.profissional.nome })
        }}</span>
      </label>

      <SenhaDaAssinatura
        v-if="senha.pedindo.value || senha.semSenhaPropria.value"
        id="fa-senha"
        v-model="senha.senha.value"
        :erro="senha.erroDaSenha.value"
        :sem-senha-propria="senha.semSenhaPropria.value"
        :desabilitado="salvando"
      />

      <p v-if="recusa || aguardaSelo" class="eg__erro" role="alert">
        <i class="ph ph-seal-warning" aria-hidden="true" />
        <span>{{ t(`atendimento.selo.${recusa ?? selo.motivo.value ?? 'SEM_SELO'}`) }}</span>
        <RouterLink
          v-if="(recusa ?? selo.motivo.value) === 'SEM_IDENTIDADE'"
          :to="ROTA_DA_IDENTIDADE"
          >{{ t('atendimento.selo.verificar') }}</RouterLink
        >
      </p>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
        <RouterLink v-if="secaoDoErro" :to="rotaDaFicha(atendimento.id, secaoDoErro)">{{
          t('atendimento.finalizar.cirurgia.abrir')
        }}</RouterLink>
      </p>
    </form>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('atendimento.finalizar.voltar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="finalizar-atendimento"
        icon="ph ph-check-circle"
        :label="t('atendimento.finalizar.confirmar')"
        :loading="salvando"
        :disabled="
          lendoFicha || senha.semSenhaPropria.value || (senha.pedindo.value && !senha.senha.value)
        "
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.fa__lista {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.fa__lista li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--atencao-tinta);
  font-size: 14px;
}

.fa__cirurgia {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
}

.fa__cirurgia i {
  color: var(--tinta-2);
}

.fa__revisao {
  display: grid;
  gap: 12px;
  margin: 0;
}

.fa__revisao dt {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.fa__revisao dd {
  margin: 2px 0 0;
  color: var(--tinta);
  font-size: 14px;
}

.fa__texto {
  white-space: pre-line;
}

.fa__vazio {
  color: var(--tinta-3) !important;
}

.fa__confirmar {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.45;
  cursor: pointer;
}
</style>
