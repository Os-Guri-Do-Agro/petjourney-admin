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
 */
import Button from 'primevue/button'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import '@/components/parceiro/estabelecimento/gaveta.css'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  liberarCirurgia,
  type Cirurgia,
  type EtapaDaLiberacao,
  type Liberacao,
} from '@/service/parceiro/cirurgia-service'

import { etapaLiberavel, horaDoIso, teveGrave } from './ficha-cirurgica'

const props = defineProps<{
  atendimentoId: string
  ficha: Cirurgia
  /** `prontuario.escrever`, com o atendimento aberto e a ficha na recuperação. */
  podeDarAlta: boolean
  /** `resumo.liberar`, com o atendimento não anulado. */
  podeLiberar: boolean
}>()
const emit = defineEmits<{ darAlta: []; liberou: [r: Liberacao] }>()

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

const liberando = ref<EtapaDaLiberacao | null>(null)
/** A resposta da última liberação, para dizer o que aconteceu (não fica na ficha). */
const resultado = ref<{ tom: 'ok' | 'aviso' | 'erro'; texto: string } | null>(null)

/* O que a última liberação disse vale até a ficha mudar de fase (ou de cirurgia). */
watch(
  () => `${props.ficha.id}:${props.ficha.fase}`,
  () => (resultado.value = null),
)

const liberacao = computed(() => props.ficha.liberacao)

const textoDaLiberacao = computed(() => {
  const l = liberacao.value
  if (!l) return t('cirurgia.liberacao.nada')
  return t('cirurgia.liberacao.liberada', {
    etapa: t(`cirurgia.liberacao.etapa.${l.etapa}`),
    hora: horaDoIso(l.liberadaEm),
    nome: l.porNome ?? t('cirurgia.alguem'),
  })
})

const etapas = computed(() =>
  (['EM_RECUPERACAO', 'ALTA'] as const).map((etapa) => ({
    etapa,
    rotulo: t(`cirurgia.liberacao.liberar.${etapa}`),
    pode: etapaLiberavel(props.ficha, etapa),
  })),
)

async function liberar(etapa: EtapaDaLiberacao) {
  liberando.value = etapa
  resultado.value = null
  try {
    const r = await liberarCirurgia(props.atendimentoId, etapa, parceiroQuery())
    if (!r.publicado) {
      resultado.value = {
        tom: 'aviso',
        texto: t(`cirurgia.liberacao.naoPublicado.${r.motivo ?? 'SEM_VINCULO'}`),
      }
    } else {
      resultado.value = {
        tom: 'ok',
        texto: r.avisado
          ? t('cirurgia.liberacao.avisado')
          : teveGrave(props.ficha)
            ? t('cirurgia.liberacao.semAvisoGrave')
            : t('cirurgia.liberacao.semAviso'),
      }
    }
    emit('liberou', r)
  } catch (err) {
    resultado.value = {
      tom: 'erro',
      texto: lerErroDoCadastro(err, t('cirurgia.liberacao.erro')).mensagem,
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

    <!-- O que o responsável vê agora no app, e o que ainda dá para liberar. -->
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
      <div class="ad__liberacao">
        <p class="ad__agora" data-liberacao>
          <i :class="liberacao ? 'ph ph-check-circle' : 'ph ph-circle-dashed'" aria-hidden="true" />
          <span>{{ textoDaLiberacao }}</span>
        </p>
        <span v-if="podeLiberar" class="ad__botoes">
          <Button
            v-for="e in etapas"
            :key="e.etapa"
            type="button"
            size="small"
            :severity="e.etapa === 'ALTA' ? undefined : 'secondary'"
            :outlined="e.etapa !== 'ALTA'"
            icon="ph ph-paper-plane-tilt"
            :label="e.rotulo"
            :disabled="!e.pode || liberando !== null"
            :loading="liberando === e.etapa"
            @click="liberar(e.etapa)"
          />
        </span>
        <p
          v-if="resultado"
          :class="resultado.tom === 'erro' ? 'eg__erro' : 'ad__resultado'"
          :role="resultado.tom === 'ok' ? 'status' : 'alert'"
        >
          <i
            :class="
              resultado.tom === 'ok'
                ? 'ph ph-check'
                : resultado.tom === 'aviso'
                  ? 'ph ph-info'
                  : 'ph ph-warning-circle'
            "
            aria-hidden="true"
          />
          <span>{{ resultado.texto }}</span>
        </p>
        <small v-else-if="podeLiberar && !etapas.some((e) => e.pode)" class="ad__dica">
          {{
            ficha.liberacao?.etapa === 'ALTA'
              ? t('cirurgia.liberacao.tudoLiberado')
              : t('cirurgia.liberacao.quando')
          }}
        </small>
      </div>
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

.ad__vazio,
.ad__dica {
  color: var(--tinta-2);
}

.ad__liberacao {
  display: grid;
  gap: 12px;
  padding: 16px 24px 18px;
}

.ad__agora,
.ad__resultado {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.45;
}

.ad__agora i,
.ad__resultado i {
  margin-top: 2px;
  color: var(--tinta-2);
  font-size: 16px;
}

.ad__botoes {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.ad__dica {
  font-size: 13px;
}
</style>
