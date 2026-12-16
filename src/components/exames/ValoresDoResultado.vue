<script setup lang="ts">
/**
 * O resultado só para ler (PJ-P5V8I0): cada valor com a unidade, a faixa e, no finalizado, a marca
 * congelada na finalização (abaixo, dentro, acima, crítico ou sem referência). A faixa que veio do
 * laboratório diz isso ao lado.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { CASAS_MAX, type Flag, type Resultado } from '@/service/parceiro/exames-service'

const props = defineProps<{ resultado: Resultado; paraQuem?: string }>()

const { t } = useI18n()
const rotulos = useRotulosDoCadastro()

function numero(valor: number, casas: number) {
  return new Intl.NumberFormat(rotulos.intl(), {
    minimumFractionDigits: 0,
    maximumFractionDigits: Math.min(CASAS_MAX, Math.max(casas, 0)),
  }).format(valor)
}

type Marca = { icone: string; tom: string }

const MARCA: Record<Flag, Marca> = {
  ABAIXO: { icone: 'ph ph-arrow-down', tom: 'atencao' },
  ACIMA: { icone: 'ph ph-arrow-up', tom: 'atencao' },
  DENTRO: { icone: 'ph ph-check', tom: 'ok' },
  CRITICO_ABAIXO: { icone: 'ph ph-arrow-down', tom: 'risco' },
  CRITICO_ACIMA: { icone: 'ph ph-arrow-up', tom: 'risco' },
  SEM_REFERENCIA: { icone: 'ph ph-minus', tom: '' },
}

const valores = computed(() =>
  [...props.resultado.valores]
    .sort((a, b) => a.ordem - b.ordem)
    .map((valor) => ({
      chave: `${valor.ordem}-${valor.parametroId ?? valor.nome}`,
      codigo: valor.codigo,
      nome: valor.nome,
      unidade: valor.unidade ?? '',
      texto:
        valor.tipoValor === 'NUMERICO' && valor.valorNumero !== null
          ? numero(valor.valorNumero, valor.casas)
          : valor.valorTexto === 'negativo'
            ? t('exames.escala.negativo')
            : (valor.valorTexto ?? ''),
      faixa:
        valor.faixaMin !== null && valor.faixaMax !== null
          ? t('exames.resultado.faixaDe', {
              min: numero(valor.faixaMin, valor.casas),
              max: numero(valor.faixaMax, valor.casas),
            })
          : '',
      doLaboratorio: valor.faixaDoLaudo,
      flag: valor.flag,
      marca: valor.flag ? MARCA[valor.flag] : null,
    })),
)
</script>

<template>
  <div class="vr">
    <p v-if="paraQuem" class="vr__para-quem">
      <i class="ph ph-paw-print" aria-hidden="true" />
      <span>{{ paraQuem }}</span>
    </p>

    <ul class="vr__lista" :aria-label="t('exames.resultado.valores')">
      <li
        v-for="valor in valores"
        :key="valor.chave"
        class="vr__linha"
        :data-parametro="valor.codigo"
      >
        <span class="vr__nome">
          <strong>{{ valor.nome }}</strong>
          <small v-if="valor.faixa">
            {{ valor.faixa }}
            <template v-if="valor.doLaboratorio">
              · {{ t('exames.resultado.doLaboratorio') }}</template
            >
          </small>
          <small v-else-if="resultado.status !== 'RASCUNHO'">{{
            t('exames.resultado.semReferencia')
          }}</small>
        </span>
        <span class="vr__valor ui-num">
          {{ valor.texto }}
          <small v-if="valor.unidade">{{ valor.unidade }}</small>
        </span>
        <span
          v-if="valor.marca && valor.flag"
          class="ui-selo vr__marca"
          :class="valor.marca.tom ? `ui-selo--${valor.marca.tom}` : 'ui-selo--contorno'"
        >
          <i :class="valor.marca.icone" aria-hidden="true" />
          {{ t(`exames.flag.${valor.flag}`) }}
        </span>
        <span v-else class="vr__marca" />
      </li>
    </ul>

    <dl class="vr__dados">
      <div v-if="resultado.dataDaColeta">
        <dt>{{ t('exames.resultado.dataDaColeta') }}</dt>
        <dd>{{ rotulos.dia(resultado.dataDaColeta) }}</dd>
      </div>
      <div v-if="resultado.dataDoResultado">
        <dt>{{ t('exames.resultado.dataDoResultado') }}</dt>
        <dd>{{ rotulos.dia(resultado.dataDoResultado) }}</dd>
      </div>
      <div v-if="resultado.interpretacao">
        <dt>{{ t('exames.resultado.interpretacao') }}</dt>
        <dd class="vr__texto">{{ resultado.interpretacao }}</dd>
      </div>
      <div v-if="resultado.observacao">
        <dt>{{ t('exames.resultado.observacao') }}</dt>
        <dd class="vr__texto">{{ resultado.observacao }}</dd>
      </div>
    </dl>
  </div>
</template>

<style scoped>
.vr {
  display: grid;
  gap: 18px;
}

.vr__para-quem {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.vr__para-quem i {
  color: var(--tinta-2);
  font-size: 17px;
}

.vr__lista {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.vr__linha {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(8.5rem, auto);
  align-items: center;
  gap: 4px 14px;
  min-height: 52px;
  padding: 8px 0;
}

.vr__linha + .vr__linha {
  border-top: 1px solid var(--linha-suave);
}

.vr__nome {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.vr__nome strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.vr__nome small {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.vr__valor {
  color: var(--tinta);
  font-size: 15px;
  font-weight: 650;
  text-align: end;
  white-space: nowrap;
}

.vr__valor small {
  margin-inline-start: 4px;
  color: var(--tinta-2);
  font-size: 12px;
  font-weight: 500;
}

.vr__marca {
  justify-self: end;
}

.vr__dados {
  display: grid;
  gap: 12px;
  margin: 0;
}

.vr__dados div {
  display: grid;
  gap: 2px;
}

.vr__dados dt {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
}

.vr__dados dd {
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
}

.vr__texto {
  white-space: pre-line;
}
</style>
