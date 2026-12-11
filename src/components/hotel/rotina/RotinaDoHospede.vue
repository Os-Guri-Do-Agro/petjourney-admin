<script setup lang="ts">
/**
 * A rotina deste hóspede (E7-05b, guia e7 43): a rotina da casa com os ajustes por cima (água,
 * higiene, passeio, pesagem), quem ajustou e por quê. "Ajustar" substitui a lista do tipo ou a
 * suspende; "Voltar à da casa" revoga o ajuste. A proposta (regras, não IA) mostra o porquê de cada
 * sugestão e só grava o que for aprovado.
 *
 * Ler é de quem lê a casa; ajustar, revogar e a proposta, de quem cuida da rotina.
 *
 * O padrão de resposta (teste do Luís, 10/12/2026): ajustar e aprovar devolvem a rotina nova, que
 * entra na hora; "Voltar à da casa" gira e deixa a lista "Atualizando" até ela se reler. O aviso
 * (toast) diz o que foi feito ou o erro. Antes da primeira leitura, esqueleto.
 *
 * Sem nada ligado e sem ajuste (item 8.5 do mesmo teste), no lugar de quatro "Desligado", uma linha
 * só diz que não há tarefa de rotina para o hóspede; os botões do título ajustam ou abrem a proposta.
 */
import Button from 'primevue/button'
import { useToast } from 'primevue/usetoast'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import VazioDaSecao from '@/components/hotel/estadia/VazioDaSecao.vue'
import { useRotulosDasReservas } from '@/components/hotel/reservas/useRotulosDasReservas'
import UiAtualizando from '@/components/ui/UiAtualizando.vue'
import UiLinhasCarregando from '@/components/ui/UiLinhasCarregando.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  KINDS_DA_CASA,
  lerAjustes,
  revogarAjuste,
  type Ajuste,
  type AjustesDoHospede,
  type KindDaCasa,
} from '@/service/parceiro/hotel-rotina-service'

import AjusteGaveta from './AjusteGaveta.vue'
import PropostaGaveta from './PropostaGaveta.vue'

const props = defineProps<{ hospedagemId: string; paciente: string; podeEscrever: boolean }>()

const { t } = useI18n()
const rotulos = useRotulosDasReservas()
const { parceiroQuery } = useParceiroPortal()
const toast = useToast()

const rotina = ref<AjustesDoHospede | null>(null)
const erro = ref('')
const carregando = ref(false)
const revogando = ref<string | null>(null)

/** Lê a rotina do hóspede; devolve se leu. */
async function carregar() {
  carregando.value = true
  try {
    rotina.value = await lerAjustes(props.hospedagemId, parceiroQuery())
    erro.value = ''
    return true
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('rotinaDoHotel.ajuste.erroAoCarregar')).mensagem
    return false
  } finally {
    carregando.value = false
  }
}

onMounted(() => void carregar())
watch(
  () => props.hospedagemId,
  () => {
    rotina.value = null
    void carregar()
  },
)

type LinhaDaRotina = {
  kind: KindDaCasa
  horarios: string[]
  ativo: boolean
  passeio: boolean
  ajuste: Ajuste | null
}

const linhas = computed<LinhaDaRotina[]>(() =>
  KINDS_DA_CASA.map((kind) => {
    const item = rotina.value?.rotinaEfetiva.find((atual) => atual.kind === kind)
    return {
      kind,
      horarios: item?.horarios ?? [],
      ativo: item?.ativo ?? false,
      passeio: item?.exigeAutorizacao === 'PASSEIO_EXTERNO',
      ajuste: rotina.value?.ajustes.find((ajuste) => ajuste.kind === kind) ?? null,
    }
  }),
)

/** Nada ligado e nenhum ajuste: a rotina deste hóspede não gera tarefa nenhuma. */
const semRotina = computed(
  () =>
    Boolean(rotina.value) &&
    !rotina.value?.ajustes.length &&
    linhas.value.every((linha) => !linha.ativo || !linha.horarios.length),
)

function valor(linha: LinhaDaRotina) {
  if (linha.ajuste?.acao === 'SUSPENDE') return t('rotinaDoHotel.ajuste.suspenso')
  if (!linha.ativo || !linha.horarios.length) return t('rotinaDoHotel.casa.desligado')
  return linha.horarios.join(', ')
}

function deQuem(ajuste: Ajuste) {
  return [
    ajuste.origem === 'PROPOSTA' ? t('rotinaDoHotel.ajuste.daProposta') : '',
    ajuste.motivo ?? '',
    [ajuste.registradoPorNome ?? '', rotulos.quando(ajuste.registradoEm)]
      .filter(Boolean)
      .join(', '),
  ]
    .filter(Boolean)
    .join(' · ')
}

/** O botão gira e a lista fica "Atualizando" da chamada até a rotina se reler. */
async function revogar(ajuste: Ajuste) {
  if (revogando.value) return
  revogando.value = ajuste.id
  try {
    await revogarAjuste(props.hospedagemId, ajuste.id, parceiroQuery())
    const releu = await carregar()
    toast.add(
      releu
        ? { severity: 'success', summary: t('rotinaDoHotel.ajuste.revogado'), life: 3000 }
        : { severity: 'warn', summary: t('rotinaDoHotel.ajuste.naoReleu'), life: 6000 },
    )
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: lerErroDoCadastro(err, t('rotinaDoHotel.ajuste.erro')).mensagem,
      life: 6000,
    })
  } finally {
    revogando.value = null
  }
}

const ajusteAberto = ref(false)
const propostaAberta = ref(false)
const kindEscolhido = ref<KindDaCasa | null>(null)
const horariosEscolhidos = ref<string[]>([])

function ajustar(linha: LinhaDaRotina | null) {
  kindEscolhido.value = linha?.kind ?? null
  horariosEscolhidos.value = linha?.horarios ?? []
  ajusteAberto.value = true
}

/** A rotina nova vem na resposta: entra na hora, com o aviso. */
function salvo(nova: AjustesDoHospede, texto = '') {
  rotina.value = nova
  erro.value = ''
  toast.add({
    severity: 'success',
    summary: texto || t('rotinaDoHotel.ajuste.salvo'),
    life: 3000,
  })
}
</script>

<template>
  <section class="ui-folha ui-cartao" aria-labelledby="rh-titulo">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-timer" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="rh-titulo" class="ui-cartao__titulo">{{ t('rotinaDoHotel.ajuste.secao') }}</h2>
        <p class="ui-cartao__descricao">{{ t('rotinaDoHotel.ajuste.descricao') }}</p>
      </span>
      <span v-if="podeEscrever" class="rh__acoes">
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-lightbulb"
          :label="t('rotinaDoHotel.proposta.ver')"
          @click="propostaAberta = true"
        />
        <Button
          type="button"
          size="small"
          icon="ph ph-sliders-horizontal"
          :label="t('rotinaDoHotel.ajuste.titulo')"
          @click="ajustar(null)"
        />
      </span>
    </header>

    <p v-if="erro" class="eg__erro rh__nota" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
      <Button
        type="button"
        size="small"
        severity="secondary"
        outlined
        :label="t('common.tryAgain')"
        :loading="carregando"
        @click="carregar"
      />
    </p>

    <UiLinhasCarregando
      v-if="!rotina && !erro"
      :linhas="4"
      :com-acao="podeEscrever"
      :rotulo="t('rotinaDoHotel.ajuste.carregando')"
    />
    <UiAtualizando
      v-else-if="rotina"
      :ativo="Boolean(revogando)"
      :rotulo="t('rotinaDoHotel.ajuste.atualizando')"
    >
      <VazioDaSecao
        v-if="semRotina"
        icone="ph ph-timer"
        :frase="t('rotinaDoHotel.ajuste.vazioFrase', { nome: paciente })"
        :chamada="podeEscrever ? t('rotinaDoHotel.ajuste.vazioChamada', { nome: paciente }) : ''"
      />
      <ul v-else class="ui-lista">
        <li v-for="linha in linhas" :key="linha.kind" class="ui-linha">
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo rh__nome">
              {{ t(`rotinaDoHotel.kind.${linha.kind}`) }}
              <span v-if="linha.ajuste" class="ui-selo ui-selo--lugar">{{
                t('rotinaDoHotel.ajuste.proprio')
              }}</span>
            </strong>
            <span class="ui-linha__meta rh__valor">{{ valor(linha) }}</span>
            <span v-if="linha.ajuste" class="ui-linha__meta">{{ deQuem(linha.ajuste) }}</span>
            <span v-else-if="linha.passeio && linha.ativo" class="ui-linha__meta">{{
              t('rotinaDoHotel.casa.sobre.PASSEIO')
            }}</span>
          </span>
          <span v-if="podeEscrever" class="ui-linha__fim rh__acoes">
            <Button
              v-if="linha.ajuste"
              type="button"
              size="small"
              severity="secondary"
              outlined
              :label="t('rotinaDoHotel.ajuste.voltar')"
              :loading="revogando === linha.ajuste.id"
              @click="revogar(linha.ajuste)"
            />
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-pencil-simple"
              :aria-label="t('rotinaDoHotel.ajuste.titulo')"
              :title="t('rotinaDoHotel.ajuste.titulo')"
              @click="ajustar(linha)"
            />
          </span>
        </li>
      </ul>
    </UiAtualizando>

    <AjusteGaveta
      v-model:visible="ajusteAberto"
      :hospedagem-id="hospedagemId"
      :kind="kindEscolhido"
      :horarios="horariosEscolhidos"
      @salvo="(nova) => salvo(nova)"
    />
    <PropostaGaveta
      v-model:visible="propostaAberta"
      :hospedagem-id="hospedagemId"
      :pode-aprovar="podeEscrever"
      @aprovada="(nova, texto) => salvo(nova, texto)"
    />
  </section>
</template>

<style scoped>
.rh__acoes {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

.rh__nota {
  margin: 0;
  padding: 0 10px 12px;
}

.rh__nome {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

.rh__valor {
  color: var(--tinta);
  font-variant-numeric: tabular-nums;
}
</style>
