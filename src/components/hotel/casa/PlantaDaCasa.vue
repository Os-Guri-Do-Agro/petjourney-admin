<script setup lang="ts">
/**
 * A planta da casa pela API (E7-01, guia e7 2, 3 e 5): um corredor por caixa, na ordem da casa,
 * com as acomodações dentro (a lista já vem por corredor e por nome). Inativa fica à vista, com o
 * motivo e desde quando; ocupada diz só "Ocupada" (o cadastro da casa não lê hóspede).
 *
 * O corredor sobe, desce, muda de nome e sai (sem acomodação dentro; o último também pode sair).
 * A acomodação abre a gaveta, sai de operação (quem cuida da rotina também), volta e é apagada só
 * se nunca recebeu hóspede nem teve reserva (`podeApagar`).
 *
 * Cada ação devolve a mudança feita com a resposta da API (a planta muda junto com o fim do
 * carregando do botão; teste do hotel, 1.1) e avisa o que aconteceu; o erro vem no aviso, com a
 * frase da API. Subir e descer deslizam o corredor para o lugar novo.
 */
import Button from 'primevue/button'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import UiAtualizando from '@/components/ui/UiAtualizando.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  apagarAcomodacao,
  apagarAgrupamento,
  moverAgrupamento,
  reativarAcomodacao,
  type AcomodacaoDaCasa,
  type BlocoDaCasa,
  type CasaDoHotel,
} from '@/service/parceiro/hotel-casa-service'

import AcomodacaoGaveta from './AcomodacaoGaveta.vue'
import AgrupamentoGaveta from './AgrupamentoGaveta.vue'
import DesativarAcomodacaoGaveta from './DesativarAcomodacaoGaveta.vue'
import { ordenarNaCasa, salvarNaCasa, tirarDaCasa, type MudancaDaCasa } from './mudancas-da-casa'
import { useAvisosDaCasa } from './useAvisosDaCasa'
import { ICONE_DA_CASA, useRotulosDaCasa } from './useRotulosDaCasa'
import './casa.css'

const props = defineProps<{
  casa: CasaDoHotel
  /** Cadastrar, editar, reativar e apagar: `estabelecimento.editar` (com `hotel.valores`). */
  podeEditar: boolean
  /** Tirar de operação: quem edita ou quem cuida da rotina (`hotel.rotina`). */
  podeDesativar: boolean
}>()
const emit = defineEmits<{ mudou: [mudanca?: MudancaDaCasa] }>()

const { t } = useI18n()
const rotulos = useRotulosDaCasa()
const { avisar, avisarErro } = useAvisosDaCasa()
const { parceiroQuery } = useParceiroPortal()

/** O botão clicado (`id:acao`): só ele carrega; os outros esperam. */
const mexendo = ref<string | null>(null)
const ocupado = (chave: string) => mexendo.value !== null && mexendo.value !== chave

const porBloco = computed(() =>
  props.casa.blocos.map((bloco) => {
    const dentro = props.casa.acomodacoes.filter((a) => a.blocoId === bloco.id)
    const ativas = dentro.filter((a) => a.ativa)
    return {
      bloco,
      acomodacoes: dentro,
      ativas: ativas.length,
      ocupadas: ativas.filter((a) => a.ocupadaAgora).length,
    }
  }),
)

/** A acomodação precisa de corredor, tipo e tarifa: sem um deles, o botão some e a nota explica. */
const podeCriarAcomodacao = computed(
  () =>
    props.casa.blocos.length > 0 &&
    props.casa.tipos.length > 0 &&
    (props.casa.tarifas?.length ?? 0) > 0 &&
    props.casa.acomodacoes.length < props.casa.limites.acomodacoes,
)
const blocosNoLimite = computed(() => props.casa.blocos.length >= props.casa.limites.blocos)

/*
 * O vazio que ensina (o desenho de Acessos, 17/11/2026): a casa sem corredor, como ela se monta,
 * em três etapas, cada uma com o botão dela para quem edita ("tem sempre que ter os botões call to
 * action"): o corredor abre a gaveta aqui; o tipo e a tarifa levam à vista que falta, já com a
 * gaveta aberta (`?novo=1`), e ficam feitos quando os dois existem; a acomodação fica apagada até
 * haver corredor, tipo e tarifa.
 */
const passosDaCasa = computed<PassoDoGuia[]>(() => {
  const passo = (id: string, icone: string, extra: Partial<PassoDoGuia> = {}): PassoDoGuia => ({
    id,
    icone,
    titulo: t(`casaDoHotel.planta.guia.${id}.titulo`),
    texto: t(`casaDoHotel.planta.guia.${id}.texto`),
    ...extra,
  })
  const temTipo = props.casa.tipos.length > 0
  const temTarifa = (props.casa.tarifas?.length ?? 0) > 0

  return [
    passo('corredor', 'ph ph-door', {
      feito: props.casa.blocos.length > 0,
      acao: props.podeEditar
        ? {
            rotulo: t('casaDoHotel.planta.novoBloco'),
            icone: 'ph ph-plus',
            aoClicar: () => abrirBloco(null),
            bloqueada: blocosNoLimite.value,
          }
        : undefined,
    }),
    passo('tipoTarifa', 'ph ph-shapes', {
      feito: temTipo && temTarifa,
      acao: props.podeEditar
        ? {
            rotulo: temTipo ? t('casaDoHotel.tarifa.nova') : t('casaDoHotel.tipo.novo'),
            icone: 'ph ph-plus',
            to: {
              path: '/hotel/acomodacoes',
              query: { vista: temTipo ? 'tarifas' : 'tipos', novo: '1' },
            },
          }
        : undefined,
    }),
    passo('acomodacao', 'ph ph-house-line', {
      acao: props.podeEditar
        ? {
            rotulo: t('casaDoHotel.planta.novaAcomodacao'),
            icone: 'ph ph-plus',
            aoClicar: () => abrirAcomodacao(null),
            bloqueada: !podeCriarAcomodacao.value,
          }
        : undefined,
    }),
  ]
})

function meta(a: AcomodacaoDaCasa) {
  return [
    a.tipoNome,
    t('casaDoHotel.planta.cabem', { total: a.capacidade }, a.capacidade),
    t('casaDoHotel.planta.ate', { porte: rotulos.porte(a.porteMaximo).toLocaleLowerCase() }),
    a.especiesAceitas.map(rotulos.especie).join(', '),
    a.recursos.map(rotulos.recurso).join(', '),
    a.tarifaNome ?? '',
    t('casaDoHotel.planta.higienizacao', { n: a.higienizacaoMinutos }),
  ]
    .filter(Boolean)
    .join(' · ')
}

function inativa(a: AcomodacaoDaCasa) {
  if (a.ativa || !a.motivoInativa) return ''
  return [
    t('casaDoHotel.planta.desde', {
      motivo: rotulos.motivo(a.motivoInativa),
      data: rotulos.data(a.inativaDesde),
    }),
    a.detalheInativa ?? '',
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Faz a ação do botão `chave`; o que ela devolve (a mudança e o aviso) entra na hora. */
async function fazer(
  chave: string,
  acao: () => Promise<{ mudanca: MudancaDaCasa; aviso?: string }>,
) {
  mexendo.value = chave
  try {
    const { mudanca, aviso } = await acao()
    emit('mudou', mudanca)
    if (aviso) avisar(aviso)
  } catch (err) {
    avisarErro(err)
  } finally {
    mexendo.value = null
  }
}

function moverBloco(bloco: BlocoDaCasa, direcao: 'SOBE' | 'DESCE') {
  void fazer(`${bloco.id}:${direcao}`, async () => {
    const { itens } = await moverAgrupamento('blocos', bloco.id, direcao, parceiroQuery())
    return { mudanca: ordenarNaCasa('blocos', itens) }
  })
}

function apagarBloco(bloco: BlocoDaCasa) {
  void fazer(`${bloco.id}:APAGAR`, async () => {
    await apagarAgrupamento('blocos', bloco.id, parceiroQuery())
    return {
      mudanca: tirarDaCasa('blocos', bloco.id),
      aviso: t('casaDoHotel.avisos.corredorApagado', { nome: bloco.nome }),
    }
  })
}

function apagarUma(a: AcomodacaoDaCasa) {
  void fazer(`${a.id}:APAGAR`, async () => {
    await apagarAcomodacao(a.id, parceiroQuery())
    return {
      mudanca: tirarDaCasa('acomodacoes', a.id),
      aviso: t('casaDoHotel.avisos.acomodacaoApagada', { nome: a.nome }),
    }
  })
}

function reativar(a: AcomodacaoDaCasa) {
  void fazer(`${a.id}:REATIVAR`, async () => {
    const voltou = await reativarAcomodacao(a.id, parceiroQuery())
    return {
      mudanca: salvarNaCasa('acomodacoes', voltou),
      aviso: t('casaDoHotel.avisos.acomodacaoVoltou', { nome: voltou.nome }),
    }
  })
}

/* --------------------------------------------------------------------------- gavetas */

const blocoAberto = ref(false)
const blocoEmEdicao = ref<BlocoDaCasa | null>(null)

function abrirBloco(bloco: BlocoDaCasa | null) {
  blocoEmEdicao.value = bloco
  blocoAberto.value = true
}

function aoSalvarBloco(bloco: BlocoDaCasa) {
  emit('mudou', salvarNaCasa('blocos', bloco))
  avisar(
    blocoEmEdicao.value
      ? t('casaDoHotel.avisos.corredorSalvo', { nome: bloco.nome })
      : t('casaDoHotel.avisos.corredorCriado', { nome: bloco.nome }),
  )
}

const acomodacaoAberta = ref(false)
const acomodacaoEmEdicao = ref<AcomodacaoDaCasa | null>(null)
const blocoInicial = ref<string | null>(null)

function abrirAcomodacao(a: AcomodacaoDaCasa | null, bloco: string | null = null) {
  acomodacaoEmEdicao.value = a
  blocoInicial.value = bloco
  acomodacaoAberta.value = true
}

function aoSalvarAcomodacao(a: AcomodacaoDaCasa) {
  emit('mudou', salvarNaCasa('acomodacoes', a))
  avisar(
    acomodacaoEmEdicao.value
      ? t('casaDoHotel.avisos.acomodacaoSalva', { nome: a.nome })
      : t('casaDoHotel.avisos.acomodacaoCriada', { nome: a.nome }),
  )
}

const desativarAberta = ref(false)
const paraDesativar = ref<AcomodacaoDaCasa | null>(null)

function abrirDesativar(a: AcomodacaoDaCasa) {
  paraDesativar.value = a
  desativarAberta.value = true
}

function aoDesativar(a: AcomodacaoDaCasa) {
  emit('mudou', salvarNaCasa('acomodacoes', a))
  avisar(t('casaDoHotel.avisos.acomodacaoParou', { nome: a.nome }))
}
</script>

<template>
  <div class="pl">
    <div v-if="podeEditar" class="pl__acoes">
      <Button
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-plus"
        :label="t('casaDoHotel.planta.novoBloco')"
        :disabled="blocosNoLimite"
        @click="abrirBloco(null)"
      />
      <Button
        type="button"
        icon="ph ph-plus"
        :label="t('casaDoHotel.planta.novaAcomodacao')"
        :disabled="!podeCriarAcomodacao"
        @click="abrirAcomodacao(null)"
      />
    </div>

    <p
      v-if="
        podeEditar && casa.blocos.length && (!casa.tipos.length || !(casa.tarifas?.length ?? 0))
      "
      class="pl__nota"
    >
      <i class="ph ph-info" aria-hidden="true" />
      {{ t('casaDoHotel.planta.antes') }}
    </p>
    <p v-if="casa.acomodacoes.length >= casa.limites.acomodacoes" class="pl__nota">
      {{ t('casaDoHotel.planta.noLimite', { limite: casa.limites.acomodacoes }) }}
    </p>
    <p v-if="podeEditar && blocosNoLimite" class="pl__nota">
      {{ t('casaDoHotel.planta.blocosNoLimite', { limite: casa.limites.blocos }) }}
    </p>

    <UiVazioIlustrado
      v-if="!casa.blocos.length"
      icone="ph ph-building"
      :titulo="t('casaDoHotel.planta.vazioTitulo')"
      :texto="t('casaDoHotel.planta.vazioTexto')"
      :guia-titulo="t('casaDoHotel.planta.guia.titulo')"
      :passos="passosDaCasa"
    />

    <UiAtualizando v-if="porBloco.length" :ativo="mexendo !== null">
      <TransitionGroup tag="div" name="ca-mover" class="pl__blocos">
        <section
          v-for="(grupo, indice) in porBloco"
          :key="grupo.bloco.id"
          class="ui-folha ui-cartao"
          :aria-labelledby="`bloco-${grupo.bloco.id}`"
          data-corredor
        >
          <header class="ui-cartao__cabeca">
            <span class="ui-ladrilho" aria-hidden="true"
              ><i :class="ICONE_DA_CASA[grupo.bloco.icone]"
            /></span>
            <span class="ui-cartao__titulos">
              <h2 :id="`bloco-${grupo.bloco.id}`" class="ui-cartao__titulo">
                {{ grupo.bloco.nome }}
              </h2>
              <p class="ui-cartao__descricao">
                {{
                  grupo.ativas
                    ? t('casaDoHotel.planta.ocupadas', {
                        ocupadas: grupo.ocupadas,
                        ativas: grupo.ativas,
                      })
                    : grupo.acomodacoes.length
                      ? t('casaDoHotel.resumo.paradas', { total: grupo.acomodacoes.length })
                      : t('casaDoHotel.planta.semAcomodacao')
                }}
              </p>
            </span>
            <span v-if="podeEditar" class="ui-cartao__acoes pl__acoes-do-bloco">
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-arrow-up"
                :aria-label="t('casaDoHotel.planta.subir', { nome: grupo.bloco.nome })"
                :loading="mexendo === `${grupo.bloco.id}:SOBE`"
                :disabled="indice === 0 || ocupado(`${grupo.bloco.id}:SOBE`)"
                @click="moverBloco(grupo.bloco, 'SOBE')"
              />
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-arrow-down"
                :aria-label="t('casaDoHotel.planta.descer', { nome: grupo.bloco.nome })"
                :loading="mexendo === `${grupo.bloco.id}:DESCE`"
                :disabled="indice === porBloco.length - 1 || ocupado(`${grupo.bloco.id}:DESCE`)"
                @click="moverBloco(grupo.bloco, 'DESCE')"
              />
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-pencil-simple"
                :aria-label="t('casaDoHotel.planta.editarDe', { nome: grupo.bloco.nome })"
                @click="abrirBloco(grupo.bloco)"
              />
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-trash"
                :aria-label="t('casaDoHotel.planta.apagarDe', { nome: grupo.bloco.nome })"
                :title="
                  grupo.bloco.quantidadeDeAcomodacoes
                    ? t(
                        'casaDoHotel.planta.blocoEmUso',
                        { total: grupo.bloco.quantidadeDeAcomodacoes },
                        grupo.bloco.quantidadeDeAcomodacoes,
                      )
                    : undefined
                "
                :disabled="
                  grupo.bloco.quantidadeDeAcomodacoes > 0 || ocupado(`${grupo.bloco.id}:APAGAR`)
                "
                :loading="mexendo === `${grupo.bloco.id}:APAGAR`"
                @click="apagarBloco(grupo.bloco)"
              />
            </span>
          </header>

          <ul v-if="grupo.acomodacoes.length" class="ui-lista">
            <li
              v-for="a in grupo.acomodacoes"
              :key="a.id"
              class="ui-linha"
              :class="{ pl__inativa: !a.ativa }"
            >
              <span class="ui-linha__texto">
                <span class="pl__nome">
                  <strong class="ui-linha__titulo">{{ a.nome }}</strong>
                  <span v-if="!a.ativa" class="ui-selo ui-selo--atencao">{{
                    t('casaDoHotel.planta.foraDeOperacao')
                  }}</span>
                  <span v-else-if="a.ocupadaAgora" class="ui-selo">{{
                    t('casaDoHotel.planta.ocupada')
                  }}</span>
                </span>
                <span class="ui-linha__meta">{{ meta(a) }}</span>
                <span v-if="!a.ativa" class="ui-linha__meta">{{ inativa(a) }}</span>
              </span>
              <span v-if="podeEditar || podeDesativar" class="ui-linha__fim pl__acoes-da-linha">
                <Button
                  v-if="podeEditar"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-pencil-simple"
                  :aria-label="t('casaDoHotel.planta.editarDe', { nome: a.nome })"
                  @click="abrirAcomodacao(a)"
                />
                <Button
                  v-if="podeEditar && a.podeApagar"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-trash"
                  :aria-label="t('casaDoHotel.planta.apagarDe', { nome: a.nome })"
                  :loading="mexendo === `${a.id}:APAGAR`"
                  :disabled="ocupado(`${a.id}:APAGAR`)"
                  @click="apagarUma(a)"
                />
                <Button
                  v-if="a.ativa && podeDesativar"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  :label="t('casaDoHotel.planta.desativar')"
                  @click="abrirDesativar(a)"
                />
                <Button
                  v-else-if="!a.ativa && podeEditar"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-arrow-counter-clockwise"
                  :label="t('casaDoHotel.planta.reativar')"
                  :loading="mexendo === `${a.id}:REATIVAR`"
                  :disabled="ocupado(`${a.id}:REATIVAR`)"
                  data-reativar
                  @click="reativar(a)"
                />
              </span>
            </li>
          </ul>
        </section>
      </TransitionGroup>
    </UiAtualizando>

    <AgrupamentoGaveta
      v-model:visible="blocoAberto"
      qual="blocos"
      :item="blocoEmEdicao"
      @salvo="(item) => aoSalvarBloco(item as BlocoDaCasa)"
    />
    <AcomodacaoGaveta
      v-model:visible="acomodacaoAberta"
      :casa="casa"
      :acomodacao="acomodacaoEmEdicao"
      :bloco-inicial="blocoInicial"
      @salvo="aoSalvarAcomodacao"
    />
    <DesativarAcomodacaoGaveta
      v-model:visible="desativarAberta"
      :acomodacao="paraDesativar"
      @desativada="aoDesativar"
    />
  </div>
</template>

<style scoped>
.pl {
  display: grid;
  gap: 20px;
}

.pl__acoes {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
}

.pl__blocos {
  display: grid;
  gap: 20px;
}

.pl__nota {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.pl__acoes-do-bloco,
.pl__acoes-da-linha {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

.pl__nome {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.pl__inativa .ui-linha__titulo {
  color: var(--tinta-2);
}
</style>
