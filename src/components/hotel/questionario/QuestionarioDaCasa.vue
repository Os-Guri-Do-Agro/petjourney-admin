<script setup lang="ts">
/**
 * "A casa › Questionário" (spec B2, Nevo PJ-ATB8EB): as perguntas que o responsável responde ao
 * pedir a hospedagem, pelo app ou pelo link, para a casa chegar ao aceite já sabendo o que importa
 * (convivência, alimentação, medos). As respostas ficam no pedido e seguem para a reserva e a
 * estadia.
 *
 * A lista mostra o desenho do tipo, se é obrigatória e se está ligada. Cada ação grava a lista
 * inteira (`PUT`, como a política) e o questionário que a API devolve entra na tela junto com o
 * fim do carregando: acrescentar e editar (na gaveta), subir e descer (a linha desliza para o
 * lugar novo), desligar e ligar, apagar (com confirmação na própria linha). Toda ação avisa o que
 * aconteceu; o erro vem no aviso, com a frase da API. Até 20 ligadas.
 *
 * O vazio ensina e oferece quatro exemplos de um clique. "Ver como o responsável vê" abre a prévia.
 *
 * Quem lê vem da tela da casa (`fase`): `lendo` mostra o esqueleto; `sem-rota` (a API ainda não tem
 * a rota, só fora da produção) diz que a aba acende quando a API chegar; `erro` oferece tentar de
 * novo.
 */
import Button from 'primevue/button'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { useAvisosDaCasa } from '@/components/hotel/casa/useAvisosDaCasa'
import UiAtualizando from '@/components/ui/UiAtualizando.vue'
import UiLinhasCarregando from '@/components/ui/UiLinhasCarregando.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  PERGUNTAS_ATIVAS_MAX,
  salvarQuestionario,
  type PerguntaDaCasa,
  type PerguntaParaSalvar,
  type QuestionarioDaCasa,
} from '@/service/parceiro/hotel-questionario-service'

import PerguntaGaveta from './PerguntaGaveta.vue'
import {
  cabeMaisUmaAtiva,
  EXEMPLOS_DE_PERGUNTA,
  ICONE_DO_TIPO,
  moverPergunta,
  perguntaDoExemplo,
  perguntaParaSalvar,
  type ExemploDePergunta,
} from './perguntas'
import PreviaDoQuestionarioGaveta from './PreviaDoQuestionarioGaveta.vue'
import { useRotulosDoQuestionario } from './useRotulosDoQuestionario'
import '@/components/hotel/casa/casa.css'

type Fase = 'lendo' | 'pronta' | 'sem-rota' | 'erro'

const props = defineProps<{
  questionario: QuestionarioDaCasa | null
  fase: Fase
  erro: string
  podeEditar: boolean
}>()
const emit = defineEmits<{ salvo: [questionario: QuestionarioDaCasa]; 'tentar-de-novo': [] }>()

const { t } = useI18n()
const rotulos = useRotulosDoQuestionario()
const { avisar, avisarErro } = useAvisosDaCasa()
const { parceiroQuery } = useParceiroPortal()

const perguntas = computed(() => props.questionario?.perguntas ?? [])
const cabeMais = computed(() => cabeMaisUmaAtiva(perguntas.value))

/** O botão clicado (`id:acao` ou `exemplo:chave`): só ele carrega; os outros esperam. */
const mexendo = ref<string | null>(null)
/** A pergunta que pediu para apagar: a linha troca os botões por "Voltar" e "Apagar". */
const confirmando = ref<string | null>(null)

const ocupado = (chave: string) => mexendo.value !== null && mexendo.value !== chave

/** Grava a lista inteira; a resposta entra na tela junto com o fim do carregando. */
async function gravar(lista: (PerguntaDaCasa | PerguntaParaSalvar)[], chave: string, aviso = '') {
  mexendo.value = chave
  try {
    const salvo = await salvarQuestionario(lista.map(perguntaParaSalvar), parceiroQuery())
    confirmando.value = null
    emit('salvo', salvo)
    if (aviso) avisar(aviso)
  } catch (err) {
    avisarErro(err)
  } finally {
    mexendo.value = null
  }
}

function mover(indice: number, direcao: -1 | 1) {
  const pergunta = perguntas.value[indice]
  if (!pergunta) return
  void gravar(
    moverPergunta(perguntas.value, indice, direcao),
    `${pergunta.id}:${direcao < 0 ? 'SOBE' : 'DESCE'}`,
  )
}

function alternar(pergunta: PerguntaDaCasa) {
  void gravar(
    perguntas.value.map((p) => (p.id === pergunta.id ? { ...p, ativa: !p.ativa } : p)),
    `${pergunta.id}:LIGAR`,
    pergunta.ativa
      ? t('questionarioDoHotel.avisos.desligada')
      : t('questionarioDoHotel.avisos.ligada'),
  )
}

function apagar(pergunta: PerguntaDaCasa) {
  void gravar(
    perguntas.value.filter((p) => p.id !== pergunta.id),
    `${pergunta.id}:APAGAR`,
    t('questionarioDoHotel.avisos.apagada'),
  )
}

function textosDoExemplo(exemplo: ExemploDePergunta) {
  const base = `questionarioDoHotel.exemplos.${exemplo.chave}`
  return {
    texto: t(`${base}.texto`),
    ajuda: t(`${base}.ajuda`),
    unidade: exemplo.tipo === 'NUMERO' ? t(`${base}.unidade`) : '',
  }
}

function usarExemplo(exemplo: ExemploDePergunta) {
  void gravar(
    [...perguntas.value, perguntaDoExemplo(exemplo, textosDoExemplo(exemplo))],
    `exemplo:${exemplo.chave}`,
    t('questionarioDoHotel.avisos.acrescentada'),
  )
}

const aberta = ref(false)
const emEdicao = ref<PerguntaDaCasa | null>(null)

function abrir(pergunta: PerguntaDaCasa | null) {
  confirmando.value = null
  emEdicao.value = pergunta
  aberta.value = true
}

function aoSalvar(salvo: QuestionarioDaCasa, criou: boolean) {
  emit('salvo', salvo)
  avisar(
    criou ? t('questionarioDoHotel.avisos.acrescentada') : t('questionarioDoHotel.avisos.salva'),
  )
}

const previa = ref(false)

const atualizado = computed(() => {
  const q = props.questionario
  if (!q?.atualizadoEm) return ''
  const quando = rotulos.quando(q.atualizadoEm)
  return q.atualizadoPorNome
    ? t('questionarioDoHotel.atualizadoPor', { quando, nome: q.atualizadoPorNome })
    : t('questionarioDoHotel.atualizado', { quando })
})
</script>

<template>
  <section
    class="ui-folha ui-cartao qd"
    aria-labelledby="questionario-titulo"
    :aria-busy="fase === 'lendo'"
    data-questionario
  >
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-clipboard-text" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="questionario-titulo" class="ui-cartao__titulo">
          {{ t('questionarioDoHotel.titulo') }}
        </h2>
        <p class="ui-cartao__descricao">{{ t('questionarioDoHotel.descricao') }}</p>
      </span>
      <Button
        v-if="fase === 'pronta' && podeEditar && perguntas.length"
        type="button"
        size="small"
        icon="ph ph-plus"
        :label="t('questionarioDoHotel.nova')"
        :disabled="!cabeMais || mexendo !== null"
        data-nova-pergunta
        @click="abrir(null)"
      />
    </header>

    <UiLinhasCarregando
      v-if="fase === 'lendo'"
      :linhas="3"
      com-acao
      :rotulo="t('questionarioDoHotel.carregando')"
    />

    <UiVazioIlustrado
      v-else-if="fase === 'sem-rota'"
      aninhado
      icone="ph ph-plug"
      :titulo="t('questionarioDoHotel.semRota.titulo')"
      :texto="t('questionarioDoHotel.semRota.texto')"
      data-questionario-sem-rota
    />

    <div v-else-if="fase === 'erro'" class="qd__falhou" role="alert">
      <p class="qd__erro">{{ erro || t('questionarioDoHotel.erro') }}</p>
      <Button
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-arrow-clockwise"
        :label="t('casaDoHotel.tentarDeNovo')"
        @click="emit('tentar-de-novo')"
      />
    </div>

    <template v-else>
      <p v-if="!cabeMais" class="ca__nota">
        {{ t('questionarioDoHotel.noLimite', { limite: PERGUNTAS_ATIVAS_MAX }) }}
      </p>

      <UiVazioIlustrado
        v-if="!perguntas.length"
        aninhado
        icone="ph ph-clipboard-text"
        :titulo="t('questionarioDoHotel.vazio.titulo')"
        :texto="
          podeEditar ? t('questionarioDoHotel.vazio.texto') : t('questionarioDoHotel.vazio.leitura')
        "
        data-questionario-vazio
      >
        <template v-if="podeEditar" #acao>
          <div class="qd__exemplos">
            <p class="qd__exemplos-titulo">{{ t('questionarioDoHotel.vazio.exemplos') }}</p>
            <ul class="qd__exemplos-lista">
              <li v-for="exemplo in EXEMPLOS_DE_PERGUNTA" :key="exemplo.chave">
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  :icon="ICONE_DO_TIPO[exemplo.tipo]"
                  :label="t(`questionarioDoHotel.exemplos.${exemplo.chave}.texto`)"
                  :loading="mexendo === `exemplo:${exemplo.chave}`"
                  :disabled="ocupado(`exemplo:${exemplo.chave}`)"
                  :data-exemplo="exemplo.chave"
                  @click="usarExemplo(exemplo)"
                />
              </li>
            </ul>
            <Button
              type="button"
              icon="ph ph-plus"
              :label="t('questionarioDoHotel.escrever')"
              :disabled="mexendo !== null"
              data-escrever-pergunta
              @click="abrir(null)"
            />
          </div>
        </template>
      </UiVazioIlustrado>

      <UiAtualizando v-else :ativo="mexendo !== null">
        <TransitionGroup tag="ul" name="ca-mover" class="ui-lista">
          <li
            v-for="(p, indice) in perguntas"
            :key="p.id"
            class="ui-linha ca__linha"
            :class="{ 'ca__linha--parada': !p.ativa }"
            data-pergunta
          >
            <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
              <i :class="ICONE_DO_TIPO[p.tipo]" />
            </span>
            <span class="ui-linha__texto">
              <span class="ca__nome">
                <strong class="ui-linha__titulo">{{ p.texto }}</strong>
                <span v-if="!p.ativa" class="ui-selo ui-selo--contorno" data-desligada>{{
                  t('questionarioDoHotel.desligada')
                }}</span>
              </span>
              <span class="ui-linha__meta">{{ rotulos.meta(p) }}</span>
            </span>

            <span v-if="podeEditar && confirmando === p.id" class="ui-linha__fim ca__acoes">
              <span class="qd__pergunta-apagar">{{ t('questionarioDoHotel.apagarPergunta') }}</span>
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                :label="t('cadastro.voltar')"
                :disabled="mexendo !== null"
                @click="confirmando = null"
              />
              <Button
                type="button"
                size="small"
                severity="danger"
                icon="ph ph-trash"
                :label="t('questionarioDoHotel.apagar')"
                :loading="mexendo === `${p.id}:APAGAR`"
                :disabled="ocupado(`${p.id}:APAGAR`)"
                data-confirmar-apagar
                @click="apagar(p)"
              />
            </span>
            <span v-else-if="podeEditar" class="ui-linha__fim ca__acoes">
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-arrow-up"
                :aria-label="t('questionarioDoHotel.subir', { texto: p.texto })"
                :loading="mexendo === `${p.id}:SOBE`"
                :disabled="indice === 0 || ocupado(`${p.id}:SOBE`)"
                @click="mover(indice, -1)"
              />
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-arrow-down"
                :aria-label="t('questionarioDoHotel.descer', { texto: p.texto })"
                :loading="mexendo === `${p.id}:DESCE`"
                :disabled="indice === perguntas.length - 1 || ocupado(`${p.id}:DESCE`)"
                @click="mover(indice, 1)"
              />
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-pencil-simple"
                :aria-label="t('questionarioDoHotel.editar', { texto: p.texto })"
                :disabled="mexendo !== null"
                data-editar-pergunta
                @click="abrir(p)"
              />
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                :icon="p.ativa ? 'ph ph-pause-circle' : 'ph ph-play-circle'"
                :label="
                  p.ativa ? t('questionarioDoHotel.desligar') : t('questionarioDoHotel.ligar')
                "
                :title="
                  !p.ativa && !cabeMais
                    ? t('questionarioDoHotel.noLimite', { limite: PERGUNTAS_ATIVAS_MAX })
                    : undefined
                "
                :loading="mexendo === `${p.id}:LIGAR`"
                :disabled="(!p.ativa && !cabeMais) || ocupado(`${p.id}:LIGAR`)"
                data-ligar-pergunta
                @click="alternar(p)"
              />
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-trash"
                :aria-label="t('questionarioDoHotel.apagarDe', { texto: p.texto })"
                :disabled="mexendo !== null"
                data-apagar-pergunta
                @click="confirmando = p.id"
              />
            </span>
          </li>
        </TransitionGroup>
      </UiAtualizando>

      <footer v-if="perguntas.length" class="qd__pe">
        <p class="qd__nota">
          <i class="ph ph-info" aria-hidden="true" />
          <span>{{ atualizado || t('questionarioDoHotel.notaDasRespostas') }}</span>
        </p>
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-eye"
          :label="t('questionarioDoHotel.verPrevia')"
          data-ver-previa
          @click="previa = true"
        />
      </footer>
    </template>

    <PerguntaGaveta
      v-model:visible="aberta"
      :pergunta="emEdicao"
      :perguntas="perguntas"
      @salvo="aoSalvar"
    />
    <PreviaDoQuestionarioGaveta v-model:visible="previa" :perguntas="perguntas" />
  </section>
</template>

<style scoped>
.qd__falhou {
  display: grid;
  justify-items: start;
  gap: 12px;
  padding: 4px 10px 12px;
}

.qd__erro {
  margin: 0;
  color: var(--risco-tinta);
  font-size: 13.5px;
}

/* Os exemplos do vazio: um clique cada, embaixo do recado, antes de "Escrever uma pergunta". */
.qd__exemplos {
  display: grid;
  justify-items: center;
  gap: 14px;
}

.qd__exemplos-titulo {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
  font-weight: 600;
}

.qd__exemplos-lista {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  max-width: 44rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.qd__pergunta-apagar {
  align-self: center;
  color: var(--tinta);
  font-size: 13.5px;
  font-weight: 600;
}

.qd__pe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 4px;
  padding-top: 16px;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.qd__nota {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
}
</style>
