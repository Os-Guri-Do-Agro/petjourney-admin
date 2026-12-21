<script setup lang="ts">
/**
 * A alta e o que o responsável vê no app (guia "Alta, liberação e histórico"; PJ-8CW620).
 *
 * - **A alta:** antes dela, o que ela pede e o botão (na recuperação); depois, o destino, as
 *   instruções, os cuidados, os dias até tirar os pontos e o retorno sugerido. A API não cria o
 *   retorno: a data fica à vista para o veterinário levar ao retorno do atendimento, se quiser.
 * - **A liberação:** só o que a pessoa com `resumo.liberar` soltou: "em recuperação" (da recuperação
 *   em diante) e depois a alta. Só avança. `publicado: false` não grava nada ("não há para quem
 *   liberar"); com intercorrência grave a liberação sai sem aviso no app, e é esperado.
 *
 * **Uma linha por etapa** (pedido de 20/12: os dois botões ficavam à vista, apagados, depois de
 * liberar, e a frase solta no fim repetia o estado). Cada linha diz o que o responsável vê nela e o
 * estado: o botão só enquanto há o que liberar (carregando até a ficha relida); liberada, a hora e
 * quem no lugar dele. O que a API respondeu (avisado, sem vínculo, óbito, erro) fica na linha da etapa.
 */
import { PhCheckCircle, PhMinusCircle } from '@phosphor-icons/vue'
import Button from 'primevue/button'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  liberarCirurgia,
  type Cirurgia,
  type EtapaDaLiberacao,
} from '@/service/parceiro/cirurgia-service'

import { estadoDaEtapa, horaDoIso, teveGrave, type EstadoDaEtapa } from './ficha-cirurgica'

const props = defineProps<{
  atendimentoId: string
  ficha: Cirurgia
  /** `prontuario.escrever`, com o atendimento aberto e a ficha na recuperação. */
  podeDarAlta: boolean
  /** `resumo.liberar`, com o atendimento não anulado. */
  podeLiberar: boolean
  /** Relê a ficha (a liberação nova traz quem liberou). */
  atualizar: () => Promise<void>
}>()
const emit = defineEmits<{ darAlta: [] }>()

const { t } = useI18n()
const rotulos = useRotulosDoCadastro()
const { parceiroQuery } = useParceiroPortal()

/* ---------------------------------------------------------------------------- a alta */

const alta = computed(() => props.ficha.alta)

const dados = computed(() => {
  const a = alta.value
  if (!a) return []
  return [
    { rotulo: t('cirurgia.alta.campo.destino'), valor: t(`cirurgia.alta.destino.${a.destino}`) },
    {
      rotulo: t('cirurgia.alta.campo.pontos'),
      valor: a.retiradaDePontosEmDias
        ? t('cirurgia.alta.pontosEm', { n: a.retiradaDePontosEmDias }, a.retiradaDePontosEmDias)
        : t('cirurgia.alta.semPontos'),
    },
    {
      rotulo: t('cirurgia.alta.campo.retorno'),
      valor: a.retornoSugeridoEm ? rotulos.dia(a.retornoSugeridoEm) : t('cirurgia.alta.semRetorno'),
    },
    {
      rotulo: t('cirurgia.alta.campo.quem'),
      valor: t('cirurgia.alta.quem', {
        nome: a.porNome ?? t('cirurgia.alguem'),
        hora: horaDoIso(props.ficha.altaEm),
      }),
    },
  ]
})

const descricaoDaAlta = computed(() => {
  const f = props.ficha
  if (f.alta) return t('cirurgia.alta.descricao')
  if (f.fase === 'RECUPERACAO') return t('cirurgia.alta.pede')
  return t('cirurgia.alta.depoisDaRecuperacao')
})

/* --------------------------------------------------------------------------- a liberação */

type Etapa = EtapaDaLiberacao
/** A nota de uma etapa, depois do clique: fica na linha dela, não solta no fim do cartão. */
type Nota = {
  tom: 'ok' | 'aviso' | 'erro'
  texto: string
  icone: string
  motivo?: 'SEM_VINCULO' | 'OBITO'
}

const ETAPAS = ['EM_RECUPERACAO', 'ALTA'] as const

const liberando = ref<Etapa | null>(null)
const notas = ref<Partial<Record<Etapa, Nota>>>({})
/**
 * O que a API respondeu ao liberar, até a ficha relida confirmar: a linha já mostra "liberada"
 * mesmo se a releitura falhar (a hora vem da resposta; quem, da ficha relida).
 */
const respondida = ref<{ etapa: Etapa; liberadaEm: string | null } | null>(null)

/* As notas valem para esta cirurgia nesta fase; outra fase (ou outra cirurgia) começa limpa. */
watch(
  () => `${props.ficha.id}:${props.ficha.fase}`,
  () => {
    notas.value = {}
    respondida.value = null
  },
)

const ORDEM: Record<Etapa, number> = { EM_RECUPERACAO: 1, ALTA: 2 }

type LiberacaoQueVale = { etapa: Etapa; liberadaEm: string | null; porNome: string | null }

/** A liberação que vale: a da ficha ou a que a API acabou de responder (a mais adiantada). */
const liberacao = computed<LiberacaoQueVale | null>(() => {
  const daFicha = props.ficha.liberacao
  const r = respondida.value
  if (r && (!daFicha || ORDEM[r.etapa] > ORDEM[daFicha.etapa])) {
    return { etapa: r.etapa, liberadaEm: r.liberadaEm, porNome: null }
  }
  return daFicha
})

type LinhaDaEtapa = {
  etapa: Etapa
  estado: EstadoDaEtapa
  /** O texto no lugar do botão (ou ao lado dele): o estado da etapa. */
  situacao: string
  /** Há o que liberar e quem pode: o botão. */
  botao: string | null
  nota: Nota | null
}

const cancelada = computed(() => props.ficha.fase === 'CANCELADA')

const linhasDaLiberacao = computed<LinhaDaEtapa[]>(() =>
  ETAPAS.map((etapa) => {
    const estado = estadoDaEtapa({ fase: props.ficha.fase, liberacao: liberacao.value }, etapa)
    const nota = notas.value[etapa] ?? null
    const l = liberacao.value
    let situacao: string
    switch (estado) {
      case 'LIBERADA':
        situacao = l?.porNome
          ? t('cirurgia.liberacao.linha.liberada', {
              hora: horaDoIso(l.liberadaEm),
              nome: l.porNome,
            })
          : t('cirurgia.liberacao.linha.liberadaHora', { hora: horaDoIso(l?.liberadaEm ?? null) })
        break
      case 'DISPENSAVEL':
        situacao =
          l?.etapa === 'ALTA'
            ? t('cirurgia.liberacao.linha.cobertaPelaAlta')
            : t('cirurgia.liberacao.linha.pulaParaAlta')
        break
      case 'LIBERAVEL':
        situacao = t('cirurgia.liberacao.linha.naoLiberada')
        break
      default:
        situacao = t(`cirurgia.liberacao.linha.depois.${etapa}`)
    }
    /* O óbito não tem para quem liberar, nunca: o botão sai e fica a nota. */
    const botao =
      estado === 'LIBERAVEL' && props.podeLiberar && nota?.motivo !== 'OBITO'
        ? nota?.tom === 'erro'
          ? t('cirurgia.liberacao.tentarDeNovo')
          : t('cirurgia.liberacao.liberarEtapa')
        : null
    return { etapa, estado, situacao, botao, nota }
  }),
)

async function liberar(etapa: Etapa) {
  liberando.value = etapa
  notas.value = { ...notas.value, [etapa]: undefined }
  try {
    const r = await liberarCirurgia(props.atendimentoId, etapa, parceiroQuery())
    if (!r.publicado) {
      const motivo = r.motivo ?? 'SEM_VINCULO'
      notas.value = {
        ...notas.value,
        [etapa]: {
          tom: 'aviso',
          texto: t(`cirurgia.liberacao.naoPublicado.${motivo}`),
          icone: 'ph ph-link-break',
          motivo,
        },
      }
      return
    }
    /* O botão segue carregando até a ficha relida trazer quem liberou; se a releitura falhar, a
       resposta segura o "liberada" (com a hora dela). */
    await props.atualizar()
    respondida.value = { etapa: r.etapa ?? etapa, liberadaEm: r.liberadaEm }
    notas.value = {
      ...notas.value,
      [etapa]: {
        tom: 'ok',
        texto: r.avisado
          ? t('cirurgia.liberacao.nota.avisado')
          : teveGrave(props.ficha)
            ? t('cirurgia.liberacao.nota.semAvisoGrave')
            : t('cirurgia.liberacao.nota.semAviso'),
        icone: r.avisado ? 'ph ph-bell-simple' : 'ph ph-bell-simple-slash',
      },
    }
  } catch (err) {
    notas.value = {
      ...notas.value,
      [etapa]: {
        tom: 'erro',
        texto: lerErroDoCadastro(err, t('cirurgia.liberacao.erro')).mensagem,
        icone: 'ph ph-warning-circle',
      },
    }
  } finally {
    liberando.value = null
  }
}
</script>

<template>
  <div class="ad">
    <!-- A alta: o que ela pede antes; depois, o que vai ao responsável. -->
    <section class="ui-folha ui-cartao" aria-labelledby="ad-alta">
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-house-line" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="ad-alta" class="ui-cartao__titulo">{{ t('cirurgia.alta.titulo') }}</h2>
          <p class="ui-cartao__descricao">{{ descricaoDaAlta }}</p>
        </span>
        <span v-if="podeDarAlta" class="ui-cartao__acoes">
          <Button
            type="button"
            size="small"
            icon="ph ph-house-line"
            :label="t('cirurgia.alta.acao')"
            @click="emit('darAlta')"
          />
        </span>
      </header>
      <template v-if="alta">
        <dl class="ad__dados">
          <div v-for="d in dados" :key="d.rotulo" class="ad__dado">
            <dt>{{ d.rotulo }}</dt>
            <dd>{{ d.valor }}</dd>
          </div>
        </dl>
        <div class="ad__texto">
          <strong>{{ t('cirurgia.alta.campo.instrucoes') }}</strong>
          <p>{{ alta.instrucoes }}</p>
        </div>
        <div class="ad__texto">
          <strong>{{ t('cirurgia.alta.campo.cuidados') }}</strong>
          <ul v-if="alta.cuidados.length" class="ad__cuidados">
            <li v-for="c in alta.cuidados" :key="c">
              <i class="ph ph-check" aria-hidden="true" />
              {{ t(`cirurgia.alta.cuidado.${c}`) }}
            </li>
          </ul>
          <p v-else class="ad__vazio">{{ t('cirurgia.alta.semCuidados') }}</p>
        </div>
      </template>
    </section>

    <!-- O que o responsável vê no app: uma linha por etapa, com o estado e o botão da vez. -->
    <section class="ui-folha ui-cartao" aria-labelledby="ad-liberacao">
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-device-mobile" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="ad-liberacao" class="ui-cartao__titulo">
            {{ t('cirurgia.liberacao.titulo') }}
          </h2>
          <p class="ui-cartao__descricao">{{ t('cirurgia.liberacao.descricao') }}</p>
        </span>
      </header>
      <p v-if="cancelada" class="ad__cancelada">{{ t('cirurgia.liberacao.cancelada') }}</p>
      <ul v-else class="ui-lista ad__etapas">
        <li
          v-for="l in linhasDaLiberacao"
          :key="l.etapa"
          class="ad__etapa"
          :class="`ad__etapa--${l.estado.toLowerCase()}`"
          :data-etapa="l.etapa"
          :data-estado="l.estado"
        >
          <span
            class="ad__marca"
            role="img"
            :aria-label="t(`cirurgia.liberacao.estado.${l.estado}`)"
          >
            <PhCheckCircle v-if="l.estado === 'LIBERADA'" weight="fill" />
            <PhMinusCircle v-else-if="l.estado === 'DISPENSAVEL'" weight="fill" />
            <span v-else class="ad__pendente" />
          </span>
          <span class="ad__etapa-texto">
            <strong :id="`ad-etapa-${l.etapa}`" class="ad__etapa-nome">{{
              t(`cirurgia.liberacao.etapa.${l.etapa}`)
            }}</strong>
            <span class="ad__etapa-oque">{{ t(`cirurgia.liberacao.oQue.${l.etapa}`) }}</span>
          </span>
          <span class="ad__etapa-fim">
            <Button
              v-if="l.botao"
              type="button"
              size="small"
              icon="ph ph-paper-plane-tilt"
              :label="l.botao"
              :aria-describedby="`ad-etapa-${l.etapa}`"
              :disabled="liberando !== null && liberando !== l.etapa"
              :loading="liberando === l.etapa"
              @click="liberar(l.etapa)"
            />
            <span v-else class="ad__situacao">{{ l.situacao }}</span>
          </span>
          <p
            v-if="l.nota"
            class="ad__nota"
            :class="`ad__nota--${l.nota.tom}`"
            :role="l.nota.tom === 'ok' ? 'status' : 'alert'"
          >
            <i :class="l.nota.icone" aria-hidden="true" />
            <span>{{ l.nota.texto }}</span>
          </p>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.ad {
  display: grid;
  gap: 16px;
}

.ad__dados {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
  gap: 14px 24px;
  margin: 0;
  padding: 16px 24px 4px;
}

.ad__dado {
  display: grid;
  gap: 2px;
}

.ad__dado dt {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.ad__dado dd {
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.ad__texto {
  display: grid;
  gap: 4px;
  padding: 12px 24px 0;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.5;
}

.ad__texto:last-child {
  padding-bottom: 18px;
}

.ad__texto strong {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 400;
}

.ad__texto p {
  margin: 0;
  white-space: pre-line;
}

.ad__cuidados {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ad__cuidados li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.ad__cuidados i {
  color: var(--tinta-2);
}

.ad__vazio {
  color: var(--tinta-2);
}

/* ------------------------------------------------------------------ a liberação, por etapa */

.ad__cancelada {
  margin: 0;
  padding: 16px 24px 18px;
  color: var(--tinta-2);
  font-size: 14px;
}

/*
 * A linha da etapa: a marca, o nome com o que o responsável vê, e no fim o botão ou o estado.
 * A nota da resposta (avisado, sem vínculo, erro) vem embaixo, alinhada com o nome.
 */
.ad__etapa {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 4px 12px;
  padding: 14px 24px;
}

.ad__marca {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  font-size: 22px;
}

.ad__etapa--liberada .ad__marca {
  color: var(--ok-tinta);
}

.ad__etapa--dispensavel .ad__marca {
  color: var(--tinta-3);
}

/* Pendente (a liberar ou ainda não): o anel vazio; "depois" fica tracejado, ainda não é a vez. */
.ad__pendente {
  width: 18px;
  height: 18px;
  border: 2px solid var(--tinta-2);
  border-radius: 50%;
}

.ad__etapa--depois .ad__pendente {
  border-style: dashed;
  border-color: var(--tinta-3);
}

.ad__etapa-texto {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.ad__etapa-nome {
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.35;
}

.ad__etapa-oque {
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.ad__etapa--depois .ad__etapa-nome,
.ad__etapa--dispensavel .ad__etapa-nome {
  color: var(--tinta-2);
  font-weight: 500;
}

.ad__etapa-fim {
  display: flex;
  justify-content: flex-end;
  text-align: end;
}

.ad__situacao {
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.ad__etapa--liberada .ad__situacao {
  color: var(--ok-tinta);
  font-weight: 600;
}

.ad__nota {
  display: flex;
  grid-column: 2 / -1;
  align-items: flex-start;
  gap: 8px;
  margin: 4px 0 0;
  color: var(--tinta);
  font-size: 13.5px;
  line-height: 1.45;
}

.ad__nota i {
  margin-top: 2px;
  font-size: 15px;
}

.ad__nota--ok i {
  color: var(--ok-tinta);
}

.ad__nota--aviso i {
  color: var(--atencao-tinta);
}

.ad__nota--erro i {
  color: var(--risco-tinta);
}

@media (prefers-reduced-motion: no-preference) {
  .ad__nota {
    animation: ad-nota-chega 180ms ease-out;
  }
}

@keyframes ad-nota-chega {
  from {
    opacity: 0;
    transform: translateY(-3px);
  }
}
</style>
