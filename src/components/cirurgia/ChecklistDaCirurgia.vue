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
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import Menu from 'primevue/menu'
import Textarea from 'primevue/textarea'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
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
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'

import { ehJejum, momentoAberto, situacoesDoItem, tamanho } from './ficha-cirurgica'

const props = defineProps<{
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
}>()
const emit = defineEmits<{ gravou: [ficha: Cirurgia] }>()

const { t } = useI18n()
const rotulos = useRotulosDoCadastro()
const { parceiroQuery } = useParceiroPortal()

const itens = computed(() =>
  props.momento === 'PRE' ? props.ficha.checklist.pre : props.ficha.checklist.pos,
)
const marcados = computed(() => itens.value.filter((m) => m.situacao).length)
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
  })
}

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

function iconeDaSituacao(m: MarcacaoDoItem) {
  if (!m.situacao) return 'ph ph-circle'
  return {
    CONFERIDO: 'ph ph-check-circle',
    NAO_SE_APLICA: 'ph ph-minus-circle',
    DISPENSADO: 'ph ph-prohibit',
  }[m.situacao]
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
      <span
        class="cc__contagem ui-num"
        :aria-label="t('cirurgia.checklist.contagemRotulo', { n: marcados, total: itens.length })"
      >
        {{ t('cirurgia.checklist.contagem', { n: marcados, total: itens.length }) }}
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
          :class="{
            'cc__linha--feito': m.situacao === 'CONFERIDO' && !apontado(m),
            'cc__linha--apontado': apontado(m),
          }"
          :data-item="m.item"
        >
          <i
            :class="[
              iconeDaSituacao(m),
              `cc__estado cc__estado--${(m.situacao ?? 'vazio').toLowerCase()}`,
            ]"
            :aria-label="
              m.situacao
                ? t(`cirurgia.checklist.situacao.${m.situacao}`)
                : t('cirurgia.checklist.naoMarcado')
            "
            role="img"
          />
          <span class="cc__texto">
            <span class="cc__nome">
              {{ t(`cirurgia.checklist.item.${m.item}`) }}
              <span v-if="m.indispensavel" class="cc__trava">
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

          <span v-if="opcoes(m).length" class="cc__acoes">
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
            <Button
              v-if="mostraConferir(m)"
              type="button"
              size="small"
              severity="secondary"
              outlined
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
    <Menu ref="menu" :model="itensDoMenu" popup />
  </section>
</template>

<style scoped>
.cc {
  container: checklist / inline-size;
}

.cc__contagem {
  flex: none;
  color: var(--tinta-2);
  font-size: 13px;
  font-weight: 600;
}

.cc__linha {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 24px;
}

.cc__estado {
  flex: none;
  margin-top: 1px;
  font-size: 20px;
}

.cc__estado--vazio {
  color: var(--tinta-3);
}

.cc__estado--conferido {
  color: var(--ok-tinta);
}

.cc__estado--nao_se_aplica {
  color: var(--tinta-2);
}

.cc__estado--dispensado {
  color: var(--atencao-tinta);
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

.cc__texto {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: 3px;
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

.cc__linha--feito .cc__nome {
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
