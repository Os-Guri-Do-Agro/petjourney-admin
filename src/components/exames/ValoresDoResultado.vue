<script setup lang="ts">
/**
 * O resultado só para ler (PJ-P5V8I0): cada valor com a unidade, a faixa e, no finalizado, a marca
 * congelada na finalização (abaixo, dentro, acima, crítico ou sem referência). A faixa que veio do
 * laboratório diz isso ao lado.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { CASAS_MAX, type Resultado } from '@/service/parceiro/exames-service'

import { classeDoSelo, MARCA } from './marca-do-valor'

const props = defineProps<{ resultado: Resultado; paraQuem?: string }>()

const { t } = useI18n()
const rotulos = useRotulosDoCadastro()

function numero(valor: number, casas: number) {
  return new Intl.NumberFormat(rotulos.intl(), {
    minimumFractionDigits: 0,
    maximumFractionDigits: Math.min(CASAS_MAX, Math.max(casas, 0)),
  }).format(valor)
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

const temDados = computed(() => {
  const r = props.resultado
  return Boolean(r.dataDaColeta || r.dataDoResultado || r.interpretacao || r.observacao)
})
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
          :class="classeDoSelo(valor.marca)"
        >
          <i :class="valor.marca.icone" aria-hidden="true" />
          {{ t(`exames.flag.${valor.flag}`) }}
        </span>
        <span v-else class="vr__marca" />
      </li>
    </ul>

    <dl v-if="temDados" class="vr__dados">
      <div v-if="resultado.dataDaColeta">
        <dt>{{ t('exames.resultado.dataDaColeta') }}</dt>
        <dd>{{ rotulos.dia(resultado.dataDaColeta) }}</dd>
      </div>
      <div v-if="resultado.dataDoResultado">
        <dt>{{ t('exames.resultado.dataDoResultado') }}</dt>
        <dd>{{ rotulos.dia(resultado.dataDoResultado) }}</dd>
      </div>
      <div v-if="resultado.interpretacao" class="vr__longo">
        <dt>{{ t('exames.resultado.interpretacao') }}</dt>
        <dd class="vr__texto">{{ resultado.interpretacao }}</dd>
      </div>
      <div v-if="resultado.observacao" class="vr__longo">
        <dt>{{ t('exames.resultado.observacao') }}</dt>
        <dd class="vr__texto">{{ resultado.observacao }}</dd>
      </div>
    </dl>
  </div>
</template>

<style scoped>
/*
 * O ritmo (20/12/2026, "arrumar espaçamentos entre as seções"): as linhas dos valores com 12 px em
 * cima e embaixo e o fio entre elas; as datas e os textos vêm depois de mais um fio, no mesmo passo,
 * lado a lado quando cabem. Antes a data ficava solta, 18 px abaixo da última linha e sem fio, e a
 * primeira linha a 9 px do fio do título.
 */
.vr {
  display: grid;
}

.vr__para-quem {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 12px;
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
  padding-block: 12px;
}

.vr__linha:first-child {
  padding-top: 0;
}

.vr__linha + .vr__linha {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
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
  grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr));
  gap: 14px 24px;
  margin: 0;
  padding-top: 14px;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.vr__dados div {
  display: grid;
  align-content: start;
  gap: 2px;
}

.vr__dados .vr__longo {
  grid-column: 1 / -1;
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
