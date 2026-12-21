<script setup lang="ts">
/**
 * O checklist da cirurgia (guia "O checklist"): os 10 itens de antes de começar ou os 6 do fim,
 * cada um com o que o sistema já sabe ao lado (o peso do dia, o jejum que o preparo pede, o termo,
 * os exames recentes, as alergias). A pessoa decide; a API confere.
 *
 * - Identificação, peso e alergias só se conferem: a linha não tem outra opção.
 * - O jejum leva as horas relatadas pelo responsável; abaixo do que o preparo pede, a API recusa
 *   (`CIRURGIA_JEJUM_INSUFICIENTE`) e o caminho é dispensar com justificativa.
 * - Dispensar abre a justificativa na própria linha (20 a 300). Quem só monitora (a enfermagem)
 *   confere e marca "não se aplica", sem a opção de dispensar.
 * - Depois do "iniciar" recusado, os itens que faltam (ou que mudaram desde a marcação) ficam
 *   apontados na linha.
 *
 * **Pendente, conferido, não se aplica e dispensado** se distinguem pelo ícone, pela cor e pela
 * palavra (pedido de 20/12: os pendentes pareciam apagados). O pendente é o que tem o botão cheio;
 * o marcado fica quieto, com quem marcou e quando. A contagem vem com a barra de progresso.
 *
 * **O termo** vem do documento, não da marca: sem termo, a linha oferece emitir (a gaveta do
 * documento, já com o termo de consentimento) e, emitido, registrar o aceite no balcão, sem sair da
 * ficha. Aceito, a ficha relida devolve o "conferir".
 *
 * **O pé de antes de começar** diz o que o "iniciar" também confere e que não é item do checklist:
 * a equipe com cirurgião e anestesista e o peso da ficha anestésica contra o conferido.
 */
import { PhCheckCircle, PhMinusCircle, PhProhibit } from '@phosphor-icons/vue'
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import Menu from 'primevue/menu'
import ProgressBar from 'primevue/progressbar'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import AceiteGaveta from '@/components/documentos/AceiteGaveta.vue'
import DocumentoGaveta from '@/components/documentos/DocumentoGaveta.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import type { Atendimento } from '@/service/parceiro/atendimentos-service'
import {
  JEJUM_MAX_HORAS,
  JUSTIFICATIVA_MAX,
  JUSTIFICATIVA_MIN,
  marcarItem,
  type Cirurgia,
  type ItemDoChecklist,
  type MarcacaoDoItem,
  type Momento,
  type Situacao,
} from '@/service/parceiro/cirurgia-service'
import type { Documento } from '@/service/parceiro/documentos-service'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'

import {
  acaoDoTermo,
  ehJejum,
  momentoAberto,
  pesoDaAnestesia,
  situacoesDoItem,
  tamanho,
  type Secao,
} from './ficha-cirurgica'

const props = withDefaults(
  defineProps<{
    atendimentoId: string
    ficha: Cirurgia
    momento: Momento
    paciente: Atendimento['paciente']
    podeMonitorar: boolean
    podeEscrever: boolean
    /** O atendimento fechado: só leitura. */
    somenteLeitura: boolean
    /** O que o "iniciar" (ou a alta) apontou: a linha ganha a marca. */
    faltam: readonly ItemDoChecklist[]
    /** Os apontados mudaram desde a marcação (o peso ou as alergias): pede marcar de novo. */
    mudouDesdeAMarcacao: boolean
    tratarAlterada: (err: unknown) => Promise<boolean>
    /** A equipe se edita daqui (o pé de antes de começar oferece o botão). */
    podeEditarEquipe?: boolean
  }>(),
  { podeEditarEquipe: false },
)
const emit = defineEmits<{
  gravou: [ficha: Cirurgia]
  /** O termo foi emitido ou aceito aqui: a ficha precisa ser relida. */
  termo: []
  editarEquipe: []
  irPara: [secao: Secao]
}>()

const { t } = useI18n()
const toast = useToast()
const rotulos = useRotulosDoCadastro()
const { store, parceiroQuery } = useParceiroPortal()

const itens = computed(() =>
  props.momento === 'PRE' ? props.ficha.checklist.pre : props.ficha.checklist.pos,
)
const marcados = computed(() => itens.value.filter((m) => m.situacao).length)
const completo = computed(() => itens.value.length > 0 && marcados.value === itens.value.length)
const progresso = computed(() =>
  itens.value.length ? Math.round((marcados.value / itens.value.length) * 100) : 0,
)
const aberto = computed(() => !props.somenteLeitura && momentoAberto(props.ficha, props.momento))

/* Fora da fase dele, o checklist vira um resumo (a contagem); os itens abrem por botão. */
const recolhivel = computed(() => !aberto.value && props.faltam.length === 0)
const expandido = ref(false)
const mostraItens = computed(() => !recolhivel.value || expandido.value)

/* ------------------------------------------------------------------ o que o sistema sabe */

function oQueOSistemaSabe(m: MarcacaoDoItem): string {
  const s = props.ficha.sistema
  switch (m.item) {
    case 'IDENTIFICACAO_DO_PACIENTE': {
      const p = props.paciente
      return [
        p.nome,
        rotulos.especie(p),
        p.raca ?? '',
        p.nascimento ? rotulos.idade(p.nascimento) : '',
      ]
        .filter(Boolean)
        .join(' · ')
    }
    case 'PESO_CONFERIDO':
      return s.pesoKg
        ? t('cirurgia.checklist.sistema.peso', {
            peso: rotulos.peso(s.pesoKg),
            origem: t(`cirurgia.checklist.sistema.pesoOrigem.${s.pesoOrigem ?? 'CADASTRO'}`),
          })
        : t('cirurgia.checklist.sistema.semPeso')
    case 'JEJUM_DE_ALIMENTO':
    case 'JEJUM_DE_AGUA': {
      const horas =
        m.item === 'JEJUM_DE_AGUA' ? s.jejumExigido?.aguaHoras : s.jejumExigido?.alimentoHoras
      return horas
        ? t('cirurgia.checklist.sistema.jejum', { n: horas })
        : t('cirurgia.checklist.sistema.semJejum')
    }
    case 'TERMO_ACEITO':
      return t(`cirurgia.checklist.sistema.termo.${s.termo.situacao}`)
    case 'EXAMES_PRE_OPERATORIOS':
      return s.examesRecentes === null
        ? ''
        : t('cirurgia.checklist.sistema.exames', { n: s.examesRecentes }, s.examesRecentes)
    case 'ALERGIAS_CONFERIDAS':
      return s.alergias.length
        ? t('cirurgia.checklist.sistema.alergias', {
            lista: s.alergias.map((a) => a.detalhe).join('; '),
          })
        : t('cirurgia.checklist.sistema.semAlergias')
    default:
      return ''
  }
}

/** O termo recusado e a alergia registrada pedem o olho: o ícone do aviso ao lado. */
function sistemaPedeAtencao(m: MarcacaoDoItem) {
  const s = props.ficha.sistema
  if (m.item === 'TERMO_ACEITO') return s.termo.situacao !== 'ACEITO'
  if (m.item === 'ALERGIAS_CONFERIDAS') return s.alergias.length > 0
  if (m.item === 'PESO_CONFERIDO') return !s.pesoKg
  return false
}

function marcadoPor(m: MarcacaoDoItem) {
  if (!m.situacao) return ''
  return [
    t('cirurgia.checklist.marcadoPor', {
      situacao: t(`cirurgia.checklist.situacao.${m.situacao}`),
      nome: m.porNome ?? t('cirurgia.alguem'),
      hora: m.em ? m.em.slice(11, 16) : '',
    }),
    m.valorRelatado !== null ? t('cirurgia.checklist.relatadas', { n: m.valorRelatado }) : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

/* ------------------------------------------------------------------------- marcar */

type EstadoDaLinha = {
  horas: number | null
  salvando: boolean
  erro: string
  /** A conta do jejum recusado (exigido x relatado), quando a API manda. */
  jejum: { exigido: number; relatado: number | null } | null
  dispensando: boolean
  justificativa: string
  tentouDispensar: boolean
  /** O jejum já marcado, aberto de novo pelo menu para trocar as horas. */
  reconferindo: boolean
}

const linhas = reactive<Record<string, EstadoDaLinha>>({})
const chaveadores = new Map<string, ReturnType<typeof criarChaveadorDeIdempotencia>>()

/* Cada item ganha o estado da linha uma vez; as horas acompanham o que a ficha gravou. */
watch(
  itens,
  (lista) => {
    for (const m of lista) {
      const atual = linhas[m.item]
      if (!atual) {
        linhas[m.item] = {
          horas: m.valorRelatado,
          salvando: false,
          erro: '',
          jejum: null,
          dispensando: false,
          justificativa: '',
          tentouDispensar: false,
          reconferindo: false,
        }
      } else if (!atual.salvando && m.valorRelatado !== null) {
        atual.horas = m.valorRelatado
      }
    }
  },
  { immediate: true },
)

function linha(m: MarcacaoDoItem): EstadoDaLinha {
  return linhas[m.item]!
}

function chaveador(item: ItemDoChecklist) {
  let c = chaveadores.get(item)
  if (!c) {
    c = criarChaveadorDeIdempotencia()
    chaveadores.set(item, c)
  }
  return c
}

function opcoes(m: MarcacaoDoItem) {
  if (!aberto.value) return []
  return situacoesDoItem(m, {
    emergencia: props.ficha.emergencia,
    podeMonitorar: props.podeMonitorar,
    podeEscrever: props.podeEscrever,
    termo: props.ficha.sistema.termo.situacao,
  })
}

/* --------------------------------------------------------------------------- o termo */

const termo = computed(() => props.ficha.sistema.termo)
const documentoAberto = ref(false)
const aceiteAberto = ref(false)
/** O rascunho salvo aqui: o próximo "emitir" continua nele (não cria outro documento). */
const rascunhoDoTermo = ref<Documento | null>(null)

const podeEmitirDocumento = computed(
  () =>
    Boolean(store.modulo('CLINICA')?.podeEscrever) && store.temPermissao('prontuario.finalizar'),
)

/** O caminho até o aceite, na linha do termo: só no checklist aberto, para quem escreve. */
function acaoDaLinhaDoTermo(m: MarcacaoDoItem) {
  if (m.item !== 'TERMO_ACEITO' || !aberto.value || !props.podeEscrever) return null
  if (m.situacao && !apontado(m)) return null
  return acaoDoTermo(termo.value.situacao)
}

const conteudoDoTermo = computed(() => ({
  objeto: t('cirurgia.termo.objeto', { procedimento: props.ficha.procedimento }),
}))

function termoGravado(documento: Documento) {
  rascunhoDoTermo.value = documento
  toast.add({ severity: 'success', summary: t('cirurgia.termo.rascunho'), life: 4000 })
}

function termoEmitido() {
  rascunhoDoTermo.value = null
  toast.add({ severity: 'success', summary: t('cirurgia.termo.emitido'), life: 4000 })
  emit('termo')
}

function aceiteRegistrado() {
  toast.add({ severity: 'success', summary: t('documentos.aceite.feito'), life: 3000 })
  emit('termo')
}

/* ------------------------------------------------- o que o iniciar também confere (o pé) */

type LinhaDoPe = {
  id: string
  tom: 'ok' | 'atencao' | 'info'
  texto: string
  acao?: { rotulo: string; icone: string; fazer: () => void }
}

const linhasDoPe = computed<LinhaDoPe[]>(() => {
  if (props.momento !== 'PRE' || !aberto.value) return []
  const f = props.ficha
  const linhas: LinhaDoPe[] = []
  const editar = props.podeEditarEquipe
    ? {
        rotulo: t('cirurgia.equipe.editarEquipe'),
        icone: 'ph ph-users-three',
        fazer: () => emit('editarEquipe'),
      }
    : undefined
  const semCirurgiao = !f.equipe.some((m) => m.papel === 'CIRURGIAO')
  const semAnestesista = !f.equipe.some((m) => m.papel === 'ANESTESISTA')
  linhas.push(
    semCirurgiao || semAnestesista
      ? {
          id: 'equipe',
          tom: 'atencao',
          texto: semCirurgiao
            ? t('cirurgia.inicio.falta.semCirurgiao')
            : t('cirurgia.inicio.falta.semAnestesista'),
          acao: editar,
        }
      : { id: 'equipe', tom: 'ok', texto: t('cirurgia.inicio.equipeOk') },
  )
  const peso = pesoDaAnestesia(f)
  const abrirAnestesia = {
    rotulo: t('cirurgia.recusa.abrirAnestesia'),
    icone: 'ph ph-syringe',
    fazer: () => emit('irPara', 'ANESTESIA'),
  }
  switch (peso.situacao) {
    case 'SEM_FICHA':
      linhas.push({ id: 'peso', tom: 'info', texto: t('cirurgia.inicio.semFicha') })
      break
    case 'SEM_CONFERENCIA':
      linhas.push({
        id: 'peso',
        tom: 'info',
        texto: t('cirurgia.inicio.pesoSemConferencia', { peso: rotulos.peso(peso.fichaKg) }),
      })
      break
    case 'CONFERE':
      linhas.push({
        id: 'peso',
        tom: 'ok',
        texto: t('cirurgia.inicio.pesoOk', { peso: rotulos.peso(peso.fichaKg) }),
      })
      break
    case 'CONFIRMADO':
      linhas.push({
        id: 'peso',
        tom: 'ok',
        texto: t('cirurgia.inicio.pesoConfirmado', { peso: rotulos.peso(peso.fichaKg) }),
      })
      break
    case 'DIVERGE':
      linhas.push({
        id: 'peso',
        tom: 'atencao',
        texto: t('cirurgia.inicio.falta.peso', {
          ficha: rotulos.peso(peso.fichaKg),
          conferido: rotulos.peso(peso.conferidoKg),
        }),
        acao: abrirAnestesia,
      })
      break
  }
  return linhas
})

const ICONE_DO_PE = {
  ok: 'ph ph-check-circle',
  atencao: 'ph ph-warning-circle',
  info: 'ph ph-info',
} as const

const apontado = (m: MarcacaoDoItem) => props.faltam.includes(m.item)

async function marcar(m: MarcacaoDoItem, situacao: Situacao) {
  const estado = linha(m)
  estado.erro = ''
  estado.jejum = null
  if (situacao === 'DISPENSADO') {
    estado.tentouDispensar = true
    const n = tamanho(estado.justificativa)
    if (n < JUSTIFICATIVA_MIN || n > JUSTIFICATIVA_MAX) return
  }
  const corpo = {
    situacao,
    ...(ehJejum(m.item) ? { valorRelatado: estado.horas } : {}),
    ...(situacao === 'DISPENSADO' ? { justificativa: estado.justificativa.trim() } : {}),
  }
  estado.salvando = true
  const c = chaveador(m.item)
  try {
    const nova = await marcarItem(
      props.atendimentoId,
      props.momento,
      m.item,
      corpo,
      c.para({ item: m.item, ...corpo }),
      parceiroQuery(),
    )
    c.concluir()
    estado.reconferindo = false
    estado.dispensando = false
    estado.justificativa = ''
    estado.tentouDispensar = false
    emit('gravou', nova)
  } catch (err) {
    if (await props.tratarAlterada(err)) return
    const lido = lerErroDoCadastro(err, t('cirurgia.checklist.erro'))
    estado.erro = lido.mensagem
    const detalhes = err instanceof ApiError ? err.detalhes : {}
    if (lido.codigo === 'CIRURGIA_JEJUM_INSUFICIENTE') {
      const exigido = Number(detalhes.exigidoHoras)
      const relatado = detalhes.relatadoHoras == null ? null : Number(detalhes.relatadoHoras)
      estado.jejum = Number.isFinite(exigido) ? { exigido, relatado } : null
    }
  } finally {
    estado.salvando = false
  }
}

/* ------------------------------------------------------------- o menu das outras opções */

const menu = ref<InstanceType<typeof Menu> | null>(null)
const itensDoMenu = ref<{ label: string; icon: string; command: () => void }[]>([])

const ICONES: Record<Situacao, string> = {
  CONFERIDO: 'ph ph-check',
  NAO_SE_APLICA: 'ph ph-minus',
  DISPENSADO: 'ph ph-prohibit',
}

/** O botão cheio da linha: conferir (o que se faz quase sempre); o resto vai no menu. */
const mostraConferir = (m: MarcacaoDoItem) =>
  opcoes(m).includes('CONFERIDO') && (!m.situacao || apontado(m) || linha(m).reconferindo)

/** "Conferir de novo" no jejum abre as horas outra vez (a conta muda com elas). */
function conferirDeNovo(m: MarcacaoDoItem) {
  if (!ehJejum(m.item)) return void marcar(m, 'CONFERIDO')
  const estado = linha(m)
  estado.reconferindo = true
  estado.dispensando = false
  void nextTick(() => document.getElementById(`cc-horas-${m.item}`)?.focus())
}

function outrasOpcoes(m: MarcacaoDoItem) {
  return opcoes(m).filter((s) => !(s === 'CONFERIDO' && mostraConferir(m)))
}

async function abrirDispensa(m: MarcacaoDoItem) {
  const estado = linha(m)
  estado.dispensando = true
  estado.erro = ''
  await nextTick()
  document.getElementById(`cc-justificativa-${m.item}`)?.focus()
}

function abrirMenu(evento: Event, m: MarcacaoDoItem) {
  itensDoMenu.value = outrasOpcoes(m).map((s) => ({
    label:
      s === 'CONFERIDO' && m.situacao === 'CONFERIDO'
        ? t('cirurgia.checklist.acao.conferirDeNovo')
        : t(`cirurgia.checklist.acao.${s}`),
    icon: ICONES[s],
    command: () => {
      if (s === 'DISPENSADO') void abrirDispensa(m)
      else if (s === 'CONFERIDO') conferirDeNovo(m)
      else void marcar(m, s)
    },
  }))
  menu.value?.toggle(evento)
}
</script>

<template>
  <section class="ui-folha ui-cartao cc" :aria-labelledby="`cc-titulo-${momento}`">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true">
        <i :class="momento === 'PRE' ? 'ph ph-clipboard-text' : 'ph ph-list-checks'" />
      </span>
      <span class="ui-cartao__titulos">
        <h2 :id="`cc-titulo-${momento}`" class="ui-cartao__titulo">
          {{ t(`cirurgia.checklist.${momento}.titulo`) }}
        </h2>
        <p class="ui-cartao__descricao">
          {{
            aberto || somenteLeitura
              ? t(`cirurgia.checklist.${momento}.descricao`)
              : t(`cirurgia.checklist.${momento}.foraDaFase`)
          }}
        </p>
      </span>
      <!-- O progresso: "3 de 6" e a barra; completo, o visto ao lado. -->
      <span class="cc__progresso" :class="{ 'cc__progresso--completo': completo }">
        <span class="cc__contagem ui-num">
          <PhCheckCircle v-if="completo" weight="fill" class="cc__completo" aria-hidden="true" />
          {{ t('cirurgia.checklist.contagem', { n: marcados, total: itens.length }) }}
        </span>
        <ProgressBar
          :value="progresso"
          :show-value="false"
          class="cc__barra"
          :aria-label="t('cirurgia.checklist.contagemRotulo', { n: marcados, total: itens.length })"
        />
      </span>
      <span v-if="recolhivel" class="ui-cartao__acoes">
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :icon="expandido ? 'ph ph-caret-up' : 'ph ph-caret-down'"
          :label="
            expandido ? t('cirurgia.checklist.esconderItens') : t('cirurgia.checklist.verItens')
          "
          :aria-expanded="expandido"
          :aria-controls="`cc-itens-${momento}`"
          @click="expandido = !expandido"
        />
      </span>
    </header>

    <ul v-if="mostraItens" :id="`cc-itens-${momento}`" class="ui-lista">
      <li v-for="m in itens" :key="m.item">
        <div
          class="cc__linha"
          :class="[
            `cc__linha--${(m.situacao ?? 'pendente').toLowerCase()}`,
            { 'cc__linha--apontado': apontado(m) },
          ]"
          :data-item="m.item"
        >
          <!-- O estado no ícone (e no nome, para o leitor de tela). -->
          <span
            class="cc__estado"
            role="img"
            :aria-label="
              m.situacao
                ? t(`cirurgia.checklist.situacao.${m.situacao}`)
                : t('cirurgia.checklist.naoMarcado')
            "
          >
            <PhCheckCircle v-if="m.situacao === 'CONFERIDO'" weight="fill" />
            <PhMinusCircle v-else-if="m.situacao === 'NAO_SE_APLICA'" weight="fill" />
            <PhProhibit v-else-if="m.situacao === 'DISPENSADO'" weight="bold" />
            <span v-else class="cc__pendente" />
          </span>
          <span class="cc__texto">
            <span class="cc__nome">
              {{ t(`cirurgia.checklist.item.${m.item}`) }}
              <span v-if="m.situacao === 'NAO_SE_APLICA'" class="ui-selo">
                {{ t('cirurgia.checklist.situacao.NAO_SE_APLICA') }}
              </span>
              <span v-else-if="m.situacao === 'DISPENSADO'" class="ui-selo ui-selo--atencao">
                {{ t('cirurgia.checklist.situacao.DISPENSADO') }}
              </span>
              <span v-if="m.indispensavel && !m.situacao" class="cc__trava">
                <i class="ph ph-lock-simple" aria-hidden="true" />
                {{ t('cirurgia.checklist.naoSeDispensa') }}
              </span>
            </span>
            <span v-if="oQueOSistemaSabe(m)" class="cc__sistema">
              <i
                :class="sistemaPedeAtencao(m) ? 'ph ph-warning cc__sistema-atencao' : 'ph ph-info'"
                aria-hidden="true"
              />
              {{ oQueOSistemaSabe(m) }}
            </span>
            <span v-if="m.situacao" class="cc__marca">{{ marcadoPor(m) }}</span>
            <span v-if="m.situacao === 'DISPENSADO' && m.justificativa" class="cc__justificativa">
              {{ m.justificativa }}
            </span>
            <span v-if="apontado(m)" class="cc__aponta" role="alert">
              <i class="ph ph-warning-circle" aria-hidden="true" />
              {{
                mudouDesdeAMarcacao && m.situacao
                  ? t('cirurgia.checklist.mudou')
                  : t('cirurgia.checklist.falta')
              }}
            </span>
          </span>

          <span v-if="opcoes(m).length || acaoDaLinhaDoTermo(m)" class="cc__acoes">
            <!-- O termo: emitir (sem termo) ou registrar o aceite (emitido, esperando). -->
            <template v-if="acaoDaLinhaDoTermo(m) === 'EMITIR'">
              <Button
                type="button"
                size="small"
                icon="ph ph-file-plus"
                :label="t('cirurgia.termo.emitir')"
                @click="documentoAberto = true"
              />
            </template>
            <template v-else-if="acaoDaLinhaDoTermo(m) === 'ACEITE'">
              <!-- O aceite pelo app chega sozinho: "atualizar" relê a ficha sem sair dela. -->
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-arrows-clockwise"
                :label="t('cirurgia.termo.verDeNovo')"
                @click="emit('termo')"
              />
              <Button
                type="button"
                size="small"
                icon="ph ph-signature"
                :label="t('cirurgia.termo.registrarAceite')"
                @click="aceiteAberto = true"
              />
            </template>
            <InputNumber
              v-if="ehJejum(m.item) && mostraConferir(m)"
              v-model="linha(m).horas"
              :input-id="`cc-horas-${m.item}`"
              class="cc__horas"
              :min="0"
              :max="JEJUM_MAX_HORAS"
              :max-fraction-digits="1"
              suffix=" h"
              :placeholder="t('cirurgia.checklist.horas')"
              :aria-label="
                t('cirurgia.checklist.horasRotulo', {
                  item: t(`cirurgia.checklist.item.${m.item}`),
                })
              "
              :disabled="linha(m).salvando"
            />
            <!-- Pendente, o conferir é o botão cheio da linha; conferido, "de novo" fica contornado. -->
            <Button
              v-if="mostraConferir(m)"
              type="button"
              size="small"
              :severity="m.situacao ? 'secondary' : undefined"
              :outlined="Boolean(m.situacao)"
              icon="ph ph-check"
              :label="
                m.situacao
                  ? t('cirurgia.checklist.acao.conferirDeNovo')
                  : t('cirurgia.checklist.acao.CONFERIDO')
              "
              :loading="linha(m).salvando"
              @click="marcar(m, 'CONFERIDO')"
            />
            <Button
              v-if="outrasOpcoes(m).length"
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-dots-three"
              aria-haspopup="menu"
              :aria-label="
                t('cirurgia.checklist.maisOpcoes', { item: t(`cirurgia.checklist.item.${m.item}`) })
              "
              :disabled="linha(m).salvando"
              @click="abrirMenu($event, m)"
            />
            <span v-else class="cc__menu-vago" aria-hidden="true" />
          </span>
        </div>

        <!-- A dispensa, na própria linha: a justificativa vai ao prontuário. -->
        <div v-if="linhas[m.item]?.dispensando" class="cc__dispensa">
          <label class="cc__rotulo" :for="`cc-justificativa-${m.item}`">
            {{ t('cirurgia.checklist.dispensa.rotulo') }}
          </label>
          <Textarea
            :id="`cc-justificativa-${m.item}`"
            v-model="linha(m).justificativa"
            rows="2"
            auto-resize
            :maxlength="JUSTIFICATIVA_MAX"
            :invalid="
              linha(m).tentouDispensar && tamanho(linha(m).justificativa) < JUSTIFICATIVA_MIN
            "
            :disabled="linha(m).salvando"
          />
          <span class="cc__dispensa-pe">
            <small
              :class="
                linha(m).tentouDispensar && tamanho(linha(m).justificativa) < JUSTIFICATIVA_MIN
                  ? 'cc__invalido'
                  : 'cc__dica'
              "
            >
              {{
                t('cirurgia.checklist.dispensa.dica', {
                  min: JUSTIFICATIVA_MIN,
                  n: tamanho(linha(m).justificativa),
                  max: JUSTIFICATIVA_MAX,
                })
              }}
            </small>
            <span class="cc__dispensa-botoes">
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                :label="t('cirurgia.cancelar')"
                :disabled="linha(m).salvando"
                @click="linha(m).dispensando = false"
              />
              <Button
                type="button"
                size="small"
                icon="ph ph-prohibit"
                :label="t('cirurgia.checklist.dispensa.confirmar')"
                :loading="linha(m).salvando"
                @click="marcar(m, 'DISPENSADO')"
              />
            </span>
          </span>
        </div>

        <p v-if="linhas[m.item]?.erro" class="cc__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>
            {{ linhas[m.item]!.erro }}
            <template v-if="linhas[m.item]!.jejum">
              {{
                t('cirurgia.checklist.jejumConta', {
                  exigido: linhas[m.item]!.jejum!.exigido,
                  relatado: linhas[m.item]!.jejum!.relatado ?? '-',
                })
              }}
            </template>
          </span>
          <Button
            v-if="
              linhas[m.item]!.jejum &&
              opcoes(m).includes('DISPENSADO') &&
              !linhas[m.item]!.dispensando
            "
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-prohibit"
            :label="t('cirurgia.checklist.acao.DISPENSADO')"
            @click="abrirDispensa(m)"
          />
        </p>
      </li>
    </ul>

    <!-- O que o "iniciar" confere além dos itens: antes do clique, não depois da recusa. -->
    <footer v-if="mostraItens && linhasDoPe.length" class="ui-cartao__pe cc__inicio">
      <h3 class="cc__inicio-titulo">{{ t('cirurgia.inicio.tambem') }}</h3>
      <ul class="cc__inicio-lista">
        <li
          v-for="l in linhasDoPe"
          :key="l.id"
          class="cc__inicio-linha"
          :class="`cc__inicio-linha--${l.tom}`"
          :data-pe="l.id"
        >
          <i :class="ICONE_DO_PE[l.tom]" aria-hidden="true" />
          <span class="cc__inicio-texto">{{ l.texto }}</span>
          <Button
            v-if="l.acao"
            type="button"
            size="small"
            severity="secondary"
            outlined
            :icon="l.acao.icone"
            :label="l.acao.rotulo"
            @click="l.acao.fazer()"
          />
        </li>
      </ul>
    </footer>

    <Menu ref="menu" :model="itensDoMenu" popup />

    <DocumentoGaveta
      v-if="momento === 'PRE'"
      v-model:visible="documentoAberto"
      :paciente-id="paciente.id"
      :atendimento-id="atendimentoId"
      :documento="rascunhoDoTermo"
      :pode-emitir="podeEmitirDocumento"
      tipo-inicial="TERMO_CONSENTIMENTO"
      :conteudo-inicial="conteudoDoTermo"
      @gravado="termoGravado"
      @emitido="termoEmitido"
    />
    <AceiteGaveta
      v-if="momento === 'PRE'"
      v-model:visible="aceiteAberto"
      :documento="termo.termoId ? { id: termo.termoId } : null"
      @registrado="aceiteRegistrado"
    />
  </section>
</template>

<style scoped>
.cc {
  container: checklist / inline-size;
}

/* O progresso no cabeçalho: a contagem legível e a barra curta embaixo dela. */
.cc__progresso {
  display: grid;
  flex: none;
  justify-items: end;
  gap: 6px;
  min-width: 8rem;
}

.cc__contagem {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.cc__completo {
  color: var(--ok-tinta);
  font-size: 18px;
}

.cc .cc__barra {
  width: 8rem;
  height: 6px;
  /* O trilho à vista também com zero marcado (o do tema some no véu do cartão): o mesmo fio das fases a seguir. */
  background: var(--linha-media);
}

.cc__progresso--completo .cc__barra :deep(.p-progressbar-value) {
  background: var(--ok-tinta);
}

.cc__linha {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 24px;
}

/* O estado no ícone: anel vazio (pendente), visto cheio, traço cheio e o proibido do dispensado. */
.cc__estado {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  /* Centrado com os botões da linha (34 px), não com o topo dela. */
  margin-top: 6px;
  font-size: 22px;
}

.cc__pendente {
  width: 18px;
  height: 18px;
  border: 2px solid var(--tinta-2);
  border-radius: 50%;
}

.cc__linha--conferido .cc__estado {
  color: var(--ok-tinta);
}

.cc__linha--nao_se_aplica .cc__estado {
  color: var(--tinta-3);
}

.cc__linha--dispensado .cc__estado {
  color: var(--atencao-tinta);
}

.cc__linha--apontado .cc__pendente {
  border-color: var(--atencao-tinta);
}

/* O apontado pela API (falta ou mudou): o traço na borda, como a marca de gravidade da lista. */
.cc__linha--apontado::before {
  position: absolute;
  top: 10px;
  bottom: 10px;
  inset-inline-start: 0;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--atencao);
  content: '';
}

/* A primeira linha do texto fica na altura do meio dos botões; o resto desce embaixo dela. */
.cc__texto {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: 3px;
  padding-top: 7px;
}

.cc__nome {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.35;
}

/* O marcado fica quieto (o pendente é que pede o olho): o nome sem o peso. */
.cc__linha--conferido .cc__nome,
.cc__linha--nao_se_aplica .cc__nome,
.cc__linha--dispensado .cc__nome {
  color: var(--tinta-2);
  font-weight: 500;
}

.cc__trava {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--tinta-2);
  font-size: 12px;
  font-weight: 500;
}

.cc__sistema,
.cc__marca,
.cc__aponta {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.cc__sistema i,
.cc__aponta i {
  margin-top: 2px;
  font-size: 14px;
}

.cc__sistema-atencao {
  color: var(--atencao-tinta);
}

.cc__marca {
  color: var(--tinta-3);
  font-size: 12.5px;
}

.cc__justificativa {
  color: var(--tinta-2);
  font-size: 13px;
  font-style: italic;
  white-space: pre-line;
}

.cc__aponta {
  color: var(--atencao-tinta);
  font-weight: 600;
}

.cc__acoes {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
}

/* O lugar do menu, vago: o "conferir" de todas as linhas fica na mesma coluna. */
.cc__menu-vago {
  flex: none;
  width: 34px;
}

.cc__horas {
  width: 6.5rem;
}

.cc__horas :deep(input) {
  width: 100%;
  text-align: end;
}

.cc__dispensa {
  display: grid;
  gap: 8px;
  padding: 0 24px 14px 56px;
}

.cc__rotulo {
  color: var(--tinta);
  font-size: 13.5px;
  font-weight: 600;
}

.cc__dispensa-pe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.cc__dispensa-botoes {
  display: flex;
  gap: 8px;
}

.cc__dica,
.cc__invalido {
  font-size: 12.5px;
}

.cc__dica {
  color: var(--tinta-2);
}

.cc__invalido {
  color: var(--risco-tinta);
}

.cc__erro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  margin: 0;
  padding: 0 24px 14px 56px;
  color: var(--tinta);
  font-size: 13.5px;
  line-height: 1.5;
}

.cc__erro > i {
  color: var(--risco-tinta);
  font-size: 16px;
}

.cc__erro > span {
  flex: 1 1 16rem;
}

/* O pé: o que o "iniciar" também confere, fora dos itens. */
.cc .cc__inicio {
  display: grid;
  gap: 8px;
}

.cc__inicio-titulo {
  margin: 0;
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
}

.cc__inicio-lista {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cc__inicio-linha {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  color: var(--tinta);
  font-size: 13.5px;
  line-height: 1.45;
}

.cc__inicio-linha > i {
  flex: none;
  font-size: 16px;
}

.cc__inicio-linha--ok > i {
  color: var(--ok-tinta);
}

.cc__inicio-linha--atencao > i {
  color: var(--atencao-tinta);
}

.cc__inicio-linha--info > i {
  color: var(--tinta-2);
}

.cc__inicio-texto {
  flex: 1 1 14rem;
}

/* A caixa é que decide (no tablet ela ocupa a largura toda): só a estreita põe as ações embaixo. */
@container checklist (max-width: 34rem) {
  .cc__linha {
    flex-wrap: wrap;
  }

  .cc__acoes {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>
