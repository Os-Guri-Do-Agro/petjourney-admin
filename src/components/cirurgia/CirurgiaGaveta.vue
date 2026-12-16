<script setup lang="ts">
/**
 * Abrir a ficha cirúrgica, ou mudar o que nela ainda muda (guia "Rotas"), numa gaveta em dois
 * passos: o procedimento (nome, emergência, sala e ASA) e a equipe (o cirurgião, o anestesista e o
 * apoio, até 8 pessoas).
 *
 * - Fora da emergência, a sala é obrigatória e só do tipo cirurgia (a API recusa com
 *   `CIRURGIA_SALA_INVALIDA`). A emergência só muda no pré.
 * - O cirurgião e o anestesista precisam de CRMV em dia e conferido: a lista deles só traz quem tem
 *   CRMV, e a API diz quem não passou (`CIRURGIA_EQUIPE_SEM_CRMV`, com o papel).
 * - Mudar leva a `versao` que a tela leu; a ficha mudada em outro aparelho volta relida, e a gaveta
 *   guarda o que a pessoa digitou para salvar de novo.
 */
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import ToggleSwitch from 'primevue/toggleswitch'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import { listarSalas, type Sala } from '@/service/parceiro/agenda-config-service'
import {
  abrirCirurgia,
  atualizarCirurgia,
  CLASSES_ASA,
  EQUIPE_MAX,
  PAPEIS_DE_APOIO,
  PROCEDIMENTO_MAX,
  PROCEDIMENTO_MIN,
  type Asa,
  type Cirurgia,
  type MembroDaEquipe,
  type Papel,
} from '@/service/parceiro/cirurgia-service'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import { listarProfissionais, type Profissional } from '@/service/parceiro/profissionais-service'

import { tamanho } from './ficha-cirurgica'

const props = defineProps<{
  atendimentoId: string
  /** A ficha a mudar; `null` abre uma nova. */
  ficha: Cirurgia | null
  /** O atendimento de emergência já nasce com a emergência ligada. */
  emergenciaDoAtendimento: boolean
  tratarAlterada: (err: unknown) => Promise<boolean>
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ gravou: [ficha: Cirurgia]; jaAberta: [] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const chaveador = criarChaveadorDeIdempotencia()

const editando = computed(() => Boolean(props.ficha))

/* ------------------------------------------------------------------------------ passos */

const PASSOS = ['procedimento', 'equipe'] as const
const passo = ref(0)
const ultimo = computed(() => passo.value === PASSOS.length - 1)
const formulario = ref<HTMLFormElement | null>(null)

watch(passo, async () => {
  await nextTick()
  formulario.value?.closest('.p-drawer-content')?.scrollTo({ top: 0 })
})

/* ---------------------------------------------------------------------------- os campos */

type Apoio = { profissionalId: string | null; papel: Papel }

const procedimento = ref('')
const emergencia = ref(false)
const salaId = ref<string | null>(null)
const asa = ref<Asa | null>(null)
const cirurgiao = ref<string | null>(null)
const anestesista = ref<string | null>(null)
const apoio = ref<Apoio[]>([])

const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
/** O erro da API num campo: a sala, a emergência ou um papel da equipe. */
const erroNoCampo = ref<{ campo: string; mensagem: string } | null>(null)
const alterada = ref(false)

const salas = ref<Sala[]>([])
const profissionais = ref<Profissional[]>([])
const carregandoListas = ref(false)

watch(aberta, async (agora) => {
  if (!agora) return
  const f = props.ficha
  passo.value = 0
  procedimento.value = f?.procedimento ?? ''
  emergencia.value = f ? f.emergencia : props.emergenciaDoAtendimento
  salaId.value = f?.sala?.id ?? null
  asa.value = f?.asa ?? null
  cirurgiao.value = f?.equipe.find((m) => m.papel === 'CIRURGIAO')?.profissionalId ?? null
  anestesista.value = f?.equipe.find((m) => m.papel === 'ANESTESISTA')?.profissionalId ?? null
  apoio.value = (f?.equipe ?? [])
    .filter((m) => PAPEIS_DE_APOIO.includes(m.papel))
    .map((m) => ({ profissionalId: m.profissionalId, papel: m.papel }))
  tentou.value = false
  erro.value = ''
  erroNoCampo.value = null
  alterada.value = false
  chaveador.concluir()
  carregandoListas.value = true
  try {
    const [s, p] = await Promise.all([
      listarSalas({ ...parceiroQuery(), ativas: true }).catch(() => [] as Sala[]),
      listarProfissionais({ ...parceiroQuery(), ativo: true }).catch(() => [] as Profissional[]),
    ])
    salas.value = s.filter((sala) => sala.tipo === 'CIRURGIA')
    profissionais.value = p
  } finally {
    carregandoListas.value = false
  }
})

/** A emergência só muda no pré (no intra, a ficha já começou). */
const emergenciaFixa = computed(() => editando.value && props.ficha?.fase !== 'PRE_OPERATORIO')

/* ------------------------------------------------------------------------------ opções */

function rotuloDoProfissional(p: Profissional) {
  const crmv =
    p.conselho === 'CRMV' && p.registro ? `CRMV${p.uf ? `-${p.uf}` : ''} ${p.registro}` : ''
  return crmv ? `${p.nome} · ${crmv}` : p.nome
}

/*
 * Quem já está na ficha continua na lista mesmo se saiu da equipe da clínica depois: a ficha
 * mostra o nome congelado.
 */
const opcoesDeProfissional = computed(() => {
  const lista = profissionais.value.map((p) => ({
    valor: p.id,
    rotulo: rotuloDoProfissional(p),
    crmv: p.conselho === 'CRMV',
  }))
  for (const m of props.ficha?.equipe ?? []) {
    if (!lista.some((o) => o.valor === m.profissionalId)) {
      lista.push({
        valor: m.profissionalId,
        rotulo: m.crmv ? `${m.nome} · ${m.crmv}` : m.nome,
        crmv: m.conselho === 'CRMV',
      })
    }
  }
  return lista
})
const opcoesComCrmv = computed(() => opcoesDeProfissional.value.filter((o) => o.crmv))

const opcoesDeSala = computed(() => salas.value.map((s) => ({ valor: s.id, rotulo: s.nome })))
const opcoesDeAsa = computed(() =>
  CLASSES_ASA.map((valor) => ({ valor, rotulo: valor, titulo: t(`cirurgia.asa.${valor}`) })),
)
const opcoesDePapel = computed(() =>
  PAPEIS_DE_APOIO.map((valor) => ({ valor, rotulo: t(`cirurgia.papel.${valor}`) })),
)

/* -------------------------------------------------------------------------- a equipe */

const equipe = computed<MembroDaEquipe[]>(() => {
  const membros: MembroDaEquipe[] = []
  if (cirurgiao.value) membros.push({ profissionalId: cirurgiao.value, papel: 'CIRURGIAO' })
  if (anestesista.value) membros.push({ profissionalId: anestesista.value, papel: 'ANESTESISTA' })
  for (const a of apoio.value) {
    if (a.profissionalId) membros.push({ profissionalId: a.profissionalId, papel: a.papel })
  }
  return membros
})

const cabeMais = computed(
  () => equipe.value.length + apoio.value.filter((a) => !a.profissionalId).length < EQUIPE_MAX,
)

function adicionarApoio() {
  if (!cabeMais.value) return
  apoio.value.push({ profissionalId: null, papel: 'AUXILIAR' })
}

function tirarApoio(indice: number) {
  apoio.value.splice(indice, 1)
}

/* --------------------------------------------------------------------------- validar */

const faltaProcedimento = computed(() => tamanho(procedimento.value) < PROCEDIMENTO_MIN)
const faltaSala = computed(() => !emergencia.value && !salaId.value)
const faltaCirurgiao = computed(() => !cirurgiao.value)
const apoioIncompleto = computed(() => apoio.value.some((a) => !a.profissionalId))

const passoValido = computed(() =>
  passo.value === 0
    ? !faltaProcedimento.value && !faltaSala.value
    : !faltaCirurgiao.value && !apoioIncompleto.value && equipe.value.length <= EQUIPE_MAX,
)

function erroDe(campo: string) {
  return erroNoCampo.value?.campo === campo ? erroNoCampo.value.mensagem : ''
}

async function avancar() {
  tentou.value = true
  if (!passoValido.value) return
  if (!ultimo.value) {
    tentou.value = false
    passo.value += 1
    return
  }
  await salvar()
}

function voltar() {
  erro.value = ''
  passo.value = Math.max(0, passo.value - 1)
}

/* ----------------------------------------------------------------------------- salvar */

async function salvar() {
  salvando.value = true
  erro.value = ''
  erroNoCampo.value = null
  alterada.value = false
  const comum = {
    procedimento: procedimento.value.trim(),
    salaId: salaId.value,
    asa: asa.value,
    equipe: equipe.value,
  }
  try {
    let nova: Cirurgia
    if (props.ficha) {
      const corpo = {
        versao: props.ficha.versao,
        ...comum,
        ...(emergenciaFixa.value ? {} : { emergencia: emergencia.value }),
      }
      nova = await atualizarCirurgia(
        props.atendimentoId,
        corpo,
        chaveador.para(corpo),
        parceiroQuery(),
      )
    } else {
      const corpo = { ...comum, emergencia: emergencia.value }
      nova = await abrirCirurgia(props.atendimentoId, corpo, chaveador.para(corpo), parceiroQuery())
    }
    chaveador.concluir()
    aberta.value = false
    emit('gravou', nova)
  } catch (err) {
    if (await props.tratarAlterada(err)) {
      alterada.value = true
      return
    }
    const lido = lerErroDoCadastro(err, t('cirurgia.gaveta.erro'))
    const detalhes = err instanceof ApiError ? err.detalhes : {}
    switch (lido.codigo) {
      case 'CIRURGIA_JA_ABERTA':
        aberta.value = false
        emit('jaAberta')
        return
      case 'CIRURGIA_SALA_INVALIDA':
        passo.value = 0
        erroNoCampo.value = { campo: 'sala', mensagem: lido.mensagem }
        return
      case 'CIRURGIA_TERMO_AUSENTE':
        passo.value = 0
        erroNoCampo.value = { campo: 'emergencia', mensagem: lido.mensagem }
        return
      case 'CIRURGIA_EQUIPE_SEM_CRMV': {
        passo.value = 1
        const papel = typeof detalhes.papel === 'string' ? detalhes.papel : ''
        erroNoCampo.value = {
          campo: papel === 'ANESTESISTA' ? 'anestesista' : 'cirurgiao',
          mensagem: lido.mensagem,
        }
        return
      }
      case 'CIRURGIA_EQUIPE_INVALIDA':
        passo.value = 1
        erro.value = lido.mensagem
        return
      default:
        erro.value = lido.mensagem
    }
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="editando ? t('cirurgia.gaveta.editar') : t('cirurgia.gaveta.abrir')"
    icone="ph ph-first-aid-kit"
    largura="34rem"
  >
    <ol class="cg__passos" :aria-label="t('cirurgia.gaveta.passos')">
      <li
        v-for="(id, indice) in PASSOS"
        :key="id"
        class="cg__passo"
        :class="{ 'cg__passo--feito': indice < passo, 'cg__passo--agora': indice === passo }"
        :aria-current="indice === passo ? 'step' : undefined"
      >
        <span class="cg__numero" aria-hidden="true">
          <i v-if="indice < passo" class="ph ph-check" />
          <template v-else>{{ indice + 1 }}</template>
        </span>
        <span class="cg__nome">{{ t(`cirurgia.gaveta.passo.${id}`) }}</span>
      </li>
    </ol>

    <form id="cirurgia-gaveta" ref="formulario" class="eg" novalidate @submit.prevent="avancar">
      <p class="cg__dica">{{ t(`cirurgia.gaveta.dica.${PASSOS[passo]}`) }}</p>

      <!-- 1. O procedimento. -->
      <template v-if="passo === 0">
        <section class="eg__secao">
          <label class="eg__rotulo" for="cg-procedimento">{{
            t('cirurgia.campo.procedimento')
          }}</label>
          <InputText
            id="cg-procedimento"
            v-model="procedimento"
            :maxlength="PROCEDIMENTO_MAX"
            :placeholder="t('cirurgia.campo.procedimentoExemplo')"
            :invalid="tentou && faltaProcedimento"
            :disabled="salvando"
          />
          <small v-if="tentou && faltaProcedimento" class="eg__invalido">
            {{ t('cirurgia.campo.faltaProcedimento', { min: PROCEDIMENTO_MIN }) }}
          </small>
        </section>

        <section class="eg__secao">
          <label class="cg__chave" for="cg-emergencia">
            <span>
              <strong>{{ t('cirurgia.campo.emergencia') }}</strong>
              <small>{{
                emergenciaFixa
                  ? t('cirurgia.campo.emergenciaFixa')
                  : t('cirurgia.campo.emergenciaDica')
              }}</small>
            </span>
            <ToggleSwitch
              v-model="emergencia"
              input-id="cg-emergencia"
              :disabled="salvando || emergenciaFixa"
            />
          </label>
          <small v-if="erroDe('emergencia')" class="eg__invalido" role="alert">
            {{ erroDe('emergencia') }}
          </small>
        </section>

        <section class="eg__secao">
          <label class="eg__rotulo" for="cg-sala">
            {{ t('cirurgia.campo.sala') }}
            <span v-if="emergencia" class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </label>
          <Select
            v-model="salaId"
            input-id="cg-sala"
            :options="opcoesDeSala"
            option-label="rotulo"
            option-value="valor"
            :placeholder="
              carregandoListas
                ? t('cirurgia.campo.carregandoSalas')
                : opcoesDeSala.length
                  ? t('cirurgia.campo.escolherSala')
                  : t('cirurgia.campo.semSala')
            "
            :show-clear="emergencia"
            :invalid="(tentou && faltaSala) || Boolean(erroDe('sala'))"
            :disabled="salvando"
          />
          <small v-if="erroDe('sala')" class="eg__invalido" role="alert">{{
            erroDe('sala')
          }}</small>
          <small v-else-if="tentou && faltaSala" class="eg__invalido">
            {{ t('cirurgia.campo.faltaSala') }}
          </small>
          <small v-else class="eg__dica">{{ t('cirurgia.campo.salaDica') }}</small>
        </section>

        <section class="eg__secao">
          <span id="cg-asa" class="eg__rotulo">
            {{ t('cirurgia.campo.asa') }}
            <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </span>
          <SelectButton
            v-model="asa"
            :options="opcoesDeAsa"
            option-label="rotulo"
            option-value="valor"
            aria-labelledby="cg-asa"
            :disabled="salvando"
          >
            <template #option="{ option }">
              <span :title="option.titulo">{{ option.rotulo }}</span>
            </template>
          </SelectButton>
          <small class="eg__dica">{{
            asa ? t(`cirurgia.asa.${asa}`) : t('cirurgia.campo.asaDica')
          }}</small>
        </section>
      </template>

      <!-- 2. A equipe. -->
      <template v-else>
        <section class="eg__secao">
          <label class="eg__rotulo" for="cg-cirurgiao">{{ t('cirurgia.papel.CIRURGIAO') }}</label>
          <Select
            v-model="cirurgiao"
            input-id="cg-cirurgiao"
            :options="opcoesComCrmv"
            option-label="rotulo"
            option-value="valor"
            :placeholder="t('cirurgia.campo.escolherPessoa')"
            filter
            :invalid="(tentou && faltaCirurgiao) || Boolean(erroDe('cirurgiao'))"
            :disabled="salvando"
          />
          <small v-if="erroDe('cirurgiao')" class="eg__invalido" role="alert">
            {{ erroDe('cirurgiao') }}
          </small>
          <small v-else-if="tentou && faltaCirurgiao" class="eg__invalido">
            {{ t('cirurgia.campo.faltaCirurgiao') }}
          </small>
          <small v-else class="eg__dica">{{ t('cirurgia.campo.crmvDica') }}</small>
        </section>

        <section class="eg__secao">
          <label class="eg__rotulo" for="cg-anestesista">
            {{ t('cirurgia.papel.ANESTESISTA') }}
          </label>
          <Select
            v-model="anestesista"
            input-id="cg-anestesista"
            :options="opcoesComCrmv"
            option-label="rotulo"
            option-value="valor"
            :placeholder="t('cirurgia.campo.escolherPessoa')"
            filter
            show-clear
            :invalid="Boolean(erroDe('anestesista'))"
            :disabled="salvando"
          />
          <small v-if="erroDe('anestesista')" class="eg__invalido" role="alert">
            {{ erroDe('anestesista') }}
          </small>
          <small v-else class="eg__dica">{{ t('cirurgia.campo.anestesistaDica') }}</small>
        </section>

        <section class="eg__secao">
          <span class="eg__rotulo">
            {{ t('cirurgia.campo.apoio') }}
            <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </span>
          <ul v-if="apoio.length" class="cg__apoio">
            <li v-for="(pessoa, indice) in apoio" :key="indice" class="cg__apoio-linha">
              <Select
                v-model="pessoa.profissionalId"
                :input-id="`cg-apoio-${indice}`"
                :options="opcoesDeProfissional"
                option-label="rotulo"
                option-value="valor"
                :placeholder="t('cirurgia.campo.escolherPessoa')"
                :aria-label="t('cirurgia.campo.pessoaDoApoio', { n: indice + 1 })"
                filter
                :invalid="tentou && !pessoa.profissionalId"
                :disabled="salvando"
              />
              <Select
                v-model="pessoa.papel"
                :options="opcoesDePapel"
                option-label="rotulo"
                option-value="valor"
                :aria-label="t('cirurgia.campo.papelDoApoio', { n: indice + 1 })"
                :disabled="salvando"
              />
              <Button
                type="button"
                icon="ph ph-x"
                severity="secondary"
                outlined
                :aria-label="t('cirurgia.campo.tirarDoApoio', { n: indice + 1 })"
                :disabled="salvando"
                @click="tirarApoio(indice)"
              />
            </li>
          </ul>
          <small v-if="tentou && apoioIncompleto" class="eg__invalido">
            {{ t('cirurgia.campo.faltaPessoa') }}
          </small>
          <span class="cg__adicionar">
            <Button
              type="button"
              icon="ph ph-plus"
              severity="secondary"
              outlined
              size="small"
              :label="t('cirurgia.campo.adicionarApoio')"
              :disabled="salvando || !cabeMais"
              @click="adicionarApoio"
            />
            <small class="eg__dica">{{ t('cirurgia.campo.equipeMax', { n: EQUIPE_MAX }) }}</small>
          </span>
        </section>
      </template>

      <p v-if="alterada" class="eg__aviso" role="alert">
        <i class="ph ph-arrows-clockwise" aria-hidden="true" />
        <span>{{ t('cirurgia.gaveta.alterada') }}</span>
      </p>
      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </form>

    <template #pe>
      <Button
        v-if="passo === 0"
        type="button"
        severity="secondary"
        outlined
        :label="t('cirurgia.cancelar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        v-else
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-arrow-left"
        :label="t('cirurgia.gaveta.voltar')"
        :disabled="salvando"
        @click="voltar"
      />
      <Button
        type="submit"
        form="cirurgia-gaveta"
        :icon="ultimo ? 'ph ph-check' : 'ph ph-arrow-right'"
        icon-pos="right"
        :label="
          ultimo
            ? editando
              ? t('cirurgia.gaveta.salvar')
              : t('cirurgia.gaveta.confirmarAbrir')
            : t('cirurgia.gaveta.continuar')
        "
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
/* Os passos no alto, no desenho do cadastro de paciente: número na bolinha e o nome, ligados. */
.cg__passos {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin: 0 0 18px;
  padding: 0;
  list-style: none;
}

.cg__passo {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
  color: var(--tinta-3);
  font-size: 13.5px;
  font-weight: 600;
}

.cg__passo:not(:last-child)::after {
  flex: 1 0 10px;
  height: 2px;
  border-radius: 2px;
  background: var(--linha);
  content: '';
}

.cg__passo--feito {
  color: var(--tinta-2);
}

.cg__passo--feito:not(:last-child)::after {
  background: color-mix(in oklab, var(--p-primary-color) 55%, var(--linha));
}

.cg__passo--agora {
  color: var(--tinta);
  font-weight: 700;
}

.cg__numero {
  display: grid;
  flex: none;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 1.5px solid var(--linha);
  border-radius: 50%;
  font-family: var(--font-dados);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
}

.cg__passo--agora .cg__numero {
  border-color: var(--p-primary-color);
  background: var(--p-primary-color);
  color: var(--p-primary-contrast-color);
}

.cg__passo--feito .cg__numero {
  border-color: color-mix(in oklab, var(--p-primary-color) 55%, var(--linha));
  background: color-mix(in oklab, var(--p-primary-color) 18%, transparent);
  color: var(--tinta);
  font-size: 15px;
}

.cg__nome {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cg__dica {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.cg__chave {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  cursor: pointer;
}

.cg__chave span {
  display: grid;
  gap: 2px;
}

.cg__chave strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.cg__chave small {
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.cg__apoio {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cg__apoio-linha {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr) auto;
  gap: 8px;
}

.cg__adicionar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}
</style>
