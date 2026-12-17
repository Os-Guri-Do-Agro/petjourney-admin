<script setup lang="ts">
/**
 * Depois do envio: como cada linha chegou (guia, passo 2). Por planilha, quantas entram, quantas já
 * existem, quantas não entram e quantas ficaram em dúvida; embaixo, as linhas com o destino e o
 * motivo traduzido, filtradas pelo destino. Nada foi gravado ainda.
 *
 * O que vem aqui é o que cada lote respondeu (o destino é o proposto; o definitivo sai na prévia,
 * com o plano rodado sobre todas as linhas).
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import '@/components/parceiro/estabelecimento/gaveta.css'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { TIPOS_DE_PLANILHA } from '@/components/importacao-historico/planilhas-do-historico'
import {
  ICONE_DO_TIPO,
  TOM_DO_DESTINO,
  useRotulosDoHistorico,
} from '@/components/importacao-historico/useRotulosDoHistorico'
import type {
  DestinoDoHistorico,
  LinhaDeHistoricoRecebida,
} from '@/service/parceiro/importacao-historico-service'
import { useImportacaoDoHistoricoStore } from '@/stores/importacao-do-historico'

defineEmits<{ continuar: [] }>()

const { t } = useI18n()
const toast = useToast()
const store = useImportacaoDoHistoricoStore()
const rotulos = useRotulosDoCadastro()
const rotulosDoHistorico = useRotulosDoHistorico()

const DESTINOS: DestinoDoHistorico[] = ['ENTRA', 'DUPLICADO', 'FORA', 'DUVIDA']

/** A última resposta de cada linha (a mesma linha reenviada volta `repetida`). */
const linhas = computed(() => {
  const porChave = new Map<string, LinhaDeHistoricoRecebida>()
  for (const linha of store.recebidas) porChave.set(`${linha.tipo}:${linha.numeroLinha}`, linha)
  return [...porChave.values()]
})

const porTipo = computed(() =>
  TIPOS_DE_PLANILHA.flatMap((tipo) => {
    const doTipo = linhas.value.filter((linha) => linha.tipo === tipo)
    if (!doTipo.length) return []
    const conta = (destino: DestinoDoHistorico) =>
      doTipo.filter((linha) => linha.destino === destino).length
    return [
      {
        tipo,
        total: doTipo.length,
        ENTRA: conta('ENTRA'),
        DUPLICADO: conta('DUPLICADO'),
        FORA: conta('FORA'),
        DUVIDA: conta('DUVIDA'),
      },
    ]
  }),
)

/* ------------------------------------------------------------------------------ filtro */

const TODAS = 'TODAS'
const filtro = ref<DestinoDoHistorico | typeof TODAS>(TODAS)

const opcoesDeFiltro = computed(() => [
  { valor: TODAS, rotulo: `${t('importacaoHistorico.resultado.todas')} ${linhas.value.length}` },
  ...DESTINOS.flatMap((destino) => {
    const n = linhas.value.filter((linha) => linha.destino === destino).length
    return n ? [{ valor: destino, rotulo: `${rotulosDoHistorico.destino(destino)} ${n}` }] : []
  }),
])

const POR_VEZ = 40
const mostrando = ref(POR_VEZ)

watch(filtro, () => {
  mostrando.value = POR_VEZ
})

const filtradas = computed(() =>
  filtro.value === TODAS
    ? linhas.value
    : linhas.value.filter((linha) => linha.destino === filtro.value),
)

const visiveis = computed(() => filtradas.value.slice(0, mostrando.value))

function resumo(linha: LinhaDeHistoricoRecebida) {
  return store.resumos.get(`${linha.tipo}:${linha.numeroLinha}`) ?? ''
}

function motivos(linha: LinhaDeHistoricoRecebida) {
  return linha.motivos.map((motivo) => rotulosDoHistorico.motivo(motivo)).join(' ')
}

/* -------------------------------------------------------------------------- descartar */

const ocupado = ref(false)

async function descartar() {
  ocupado.value = true
  try {
    await store.descartar()
    toast.add({ severity: 'success', summary: t('importacao.descartada'), life: 3000 })
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem,
      life: 6000,
    })
  } finally {
    ocupado.value = false
  }
}
</script>

<template>
  <section class="ui-folha ui-cartao hr" aria-labelledby="hr-titulo">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-list-checks" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="hr-titulo" class="ui-cartao__titulo">
          {{ t('importacaoHistorico.resultado.titulo') }}
        </h2>
        <p class="ui-cartao__descricao">{{ t('importacaoHistorico.resultado.texto') }}</p>
      </span>
    </header>

    <template v-if="linhas.length">
      <table class="hr__tabela">
        <thead>
          <tr>
            <th scope="col">{{ t('importacaoHistorico.resultado.planilha') }}</th>
            <th v-for="destino in DESTINOS" :key="destino" scope="col" class="hr__num">
              {{ rotulosDoHistorico.destino(destino) }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in porTipo" :key="item.tipo">
            <th scope="row">
              <span class="hr__tipo">
                <i :class="ICONE_DO_TIPO[item.tipo]" aria-hidden="true" />
                {{ rotulosDoHistorico.tipo(item.tipo) }}
              </span>
            </th>
            <td v-for="destino in DESTINOS" :key="destino" class="hr__num ui-num">
              <span :class="{ hr__zero: !item[destino] }">{{ rotulos.numero(item[destino]) }}</span>
            </td>
          </tr>
        </tbody>
      </table>

      <SelectButton
        v-if="opcoesDeFiltro.length > 2"
        v-model="filtro"
        class="hr__filtro"
        :options="opcoesDeFiltro"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('importacaoHistorico.resultado.filtro')"
      />

      <ul class="hr__linhas">
        <li
          v-for="linha in visiveis"
          :key="`${linha.tipo}:${linha.numeroLinha}`"
          class="hr__linha"
          :data-destino="linha.destino"
        >
          <span class="hr__onde">
            <span class="hr__onde-titulo ui-num">
              {{ rotulosDoHistorico.tipo(linha.tipo) }} ·
              {{ t('clinico.migracao.comum.linha', { n: rotulos.numero(linha.numeroLinha) }) }}
            </span>
            <span v-if="resumo(linha)" class="hr__resumo">{{ resumo(linha) }}</span>
          </span>
          <span class="ui-selo" :class="TOM_DO_DESTINO[linha.destino]">{{
            rotulosDoHistorico.destino(linha.destino)
          }}</span>
          <span class="hr__motivo">{{ motivos(linha) }}</span>
        </li>
      </ul>

      <Button
        v-if="filtradas.length > mostrando"
        type="button"
        size="small"
        severity="secondary"
        outlined
        class="hr__mais"
        :label="
          t('importacaoHistorico.resultado.mais', {
            n: rotulos.numero(Math.min(POR_VEZ, filtradas.length - mostrando)),
          })
        "
        @click="mostrando += POR_VEZ"
      />
    </template>

    <p v-else class="eg__dica">{{ t('importacaoHistorico.resultado.semLinhas') }}</p>

    <footer class="ui-cartao__pe hr__pe">
      <Button
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-trash"
        :label="t('importacao.descartar')"
        :loading="ocupado"
        @click="descartar"
      />
      <slot name="continuar" />
    </footer>
  </section>
</template>

<style scoped>
.hr__tabela {
  width: 100%;
  border-collapse: collapse;
  font-size: 13.5px;
}

.hr__tabela th,
.hr__tabela td {
  padding: 10px 12px;
  border-bottom: 1px solid var(--app-regua, var(--linha-suave));
  text-align: start;
}

.hr__tabela thead th {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
}

.hr__tabela tbody th {
  color: var(--tinta);
  font-weight: 600;
}

.hr__tabela tbody tr:last-child > * {
  border-bottom: 0;
}

.hr__num {
  width: 8.5rem;
  text-align: end !important;
}

.hr__zero {
  color: var(--tinta-3);
}

.hr__tipo {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.hr__tipo i {
  color: var(--tinta-2);
  font-size: 17px;
}

.hr__filtro {
  justify-self: start;
  margin-top: 6px;
}

.hr__linhas {
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content minmax(0, 1.25fr);
  column-gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Uma linha por linha da planilha: onde, o destino, o porquê. */
.hr__linha {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  align-items: center;
  padding: 9px 0;
  font-size: 13.5px;
}

.hr__linha + .hr__linha {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.hr__onde {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.hr__onde-titulo {
  color: var(--tinta);
  font-weight: 550;
}

.hr__resumo {
  color: var(--tinta-2);
  font-size: 12.5px;
  overflow-wrap: anywhere;
}

.hr__linha > .ui-selo {
  justify-self: start;
}

.hr__motivo {
  color: var(--tinta-2);
}

.hr__mais {
  justify-self: start;
}

.hr__pe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
</style>
