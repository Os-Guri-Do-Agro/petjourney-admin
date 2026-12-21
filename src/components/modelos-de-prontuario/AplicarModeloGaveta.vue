<script setup lang="ts">
/**
 * Aplicar um modelo numa parte do atendimento (PJ-IK2J56; guia `modelos-de-prontuario.md` 3.5,
 * 3.7 e 3.8).
 *
 * - **Escolher:** os modelos da parte que valem para a espécie do paciente, os da clínica e os seus
 *   separados, na ordem de cada um. O que já está no atendimento aparece "Aplicado" e não abre
 *   (o mesmo modelo entra uma vez só).
 * - **Prévia:** o texto pronto (e onde ele entra) e as perguntas, com a regra de cada uma.
 * - **Aplicar:** manda a versão do modelo que a prévia mostrou. O texto entra depois do que já está
 *   escrito, sem confirmar; o bloco de perguntas aparece na parte. Os erros dizem o que fazer: o
 *   modelo mudou (relê a prévia), foi arquivado ou já está aplicado (relê a lista), o texto não cabe
 *   no campo, a parte chegou ao limite.
 *
 * Na tela, "Inserir modelo pronto" (21/12/2026): "Aplicar modelo" com o lápis no papel, ao lado do
 * título da parte, era lido como "concluir esta parte". O verbo diz o que acontece (o texto entra,
 * nada sai), e o mesmo vocabulário vai no botão da parte, no título e na ação da gaveta, no aviso de
 * sucesso e no bloco ("Inserido por").
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import type {
  EspecieDoModelo,
  ModeloDeProntuario,
  ResumoDoModelo,
} from '@/service/parceiro/modelos-de-prontuario-service'
import {
  APLICADOS_POR_SECAO,
  modelosDisponiveis,
  previaDoModelo,
  type Aplicacao,
  type ModelosDisponiveis,
  type SecaoComModelo,
} from '@/service/parceiro/modelos-no-atendimento-service'

import { PendenteSemGravar } from './useModelosNoAtendimento'
import { ICONE_DA_SECAO, ICONE_DO_TIPO, useRotulosDoModelo } from './useRotulosDoModelo'

const props = defineProps<{
  atendimentoId: string
  secao: SecaoComModelo
  especie: EspecieDoModelo
  /** Quantos blocos a parte já tem: com o limite, aplicar fica indisponível. */
  aplicadosNaSecao: number
  aplicar: (modelo: ModeloDeProntuario) => Promise<Aplicacao>
}>()
const emit = defineEmits<{
  aplicado: [resposta: Aplicacao, nome: string]
  /** O modelo já estava no atendimento (outra aba): a tela relê os blocos. */
  jaAplicado: []
}>()

const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoModelo()

/* ------------------------------------------------------------------------------ a escolha */

const lista = ref<ModelosDisponiveis | null>(null)
const lendoLista = ref(false)
const erroDaLista = ref('')

/** "Meus modelos" já na parte em que faltou modelo. */
const paraOsMeus = computed(() => ({
  path: '/clinica/meus-modelos-de-prontuario',
  query: props.secao === 'ANAMNESE' ? {} : { parte: props.secao },
}))

async function lerLista() {
  lendoLista.value = true
  erroDaLista.value = ''
  try {
    lista.value = await modelosDisponiveis(props.atendimentoId, props.secao, parceiroQuery())
  } catch (err) {
    erroDaLista.value = lerErroDoCadastro(
      err,
      t('modelosNoAtendimento.gaveta.erroDaLista'),
    ).mensagem
  } finally {
    lendoLista.value = false
  }
}

const grupos = computed(() =>
  lista.value
    ? [
        {
          chave: 'clinica',
          titulo: t('modelosNoAtendimento.gaveta.daClinica'),
          modelos: lista.value.clinica,
        },
        {
          chave: 'pessoais',
          titulo: t('modelosNoAtendimento.gaveta.meus'),
          modelos: lista.value.pessoais,
        },
      ].filter((grupo) => grupo.modelos.length)
    : [],
)

const aplicados = computed(() => new Set(lista.value?.jaAplicados ?? []))
const noLimite = computed(() => props.aplicadosNaSecao >= APLICADOS_POR_SECAO)

/* ------------------------------------------------------------------------------- a prévia */

const escolhido = ref<ResumoDoModelo | null>(null)
const previa = ref<ModeloDeProntuario | null>(null)
const lendoPrevia = ref(false)
const erroDaPrevia = ref('')
const aviso = ref<{ tom: 'atencao' | 'risco'; texto: string } | null>(null)

async function lerPrevia() {
  if (!escolhido.value) return
  lendoPrevia.value = true
  erroDaPrevia.value = ''
  try {
    previa.value = await previaDoModelo(props.atendimentoId, escolhido.value.id, parceiroQuery())
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('modelosNoAtendimento.gaveta.erroDaPrevia'))
    erroDaPrevia.value = lido.mensagem
    if (lido.codigo === 'MODELO_DE_OUTRA_ESPECIE' || lido.codigo === 'OWNERSHIP_FORBIDDEN') {
      void lerLista()
    }
  } finally {
    lendoPrevia.value = false
  }
}

async function escolher(modelo: ResumoDoModelo) {
  if (aplicados.value.has(modelo.id)) return
  escolhido.value = modelo
  previa.value = null
  aviso.value = null
  await lerPrevia()
}

function voltar() {
  escolhido.value = null
  previa.value = null
  aviso.value = null
  erroDaPrevia.value = ''
}

watch(aberta, (agora) => {
  if (!agora) return
  voltar()
  lista.value = null
  void lerLista()
})

/* --------------------------------------------------------------------------- aplicar */

const aplicando = ref(false)

async function aplicarEscolhido() {
  const modelo = previa.value
  if (!modelo || aplicando.value) return
  aplicando.value = true
  aviso.value = null
  try {
    const resposta = await props.aplicar(modelo)
    aberta.value = false
    emit('aplicado', resposta, modelo.nome)
  } catch (err) {
    if (err instanceof PendenteSemGravar) {
      aviso.value = { tom: 'atencao', texto: t('modelosNoAtendimento.gaveta.pendente') }
      return
    }
    const lido = lerErroDoCadastro(err, t('modelosNoAtendimento.gaveta.erroAoAplicar'))
    switch (lido.codigo) {
      case 'MODELO_ALTERADO':
        /* Outra pessoa salvou o modelo depois da prévia: a prévia nova pede outra olhada. */
        await lerPrevia()
        aviso.value = { tom: 'atencao', texto: t('modelosNoAtendimento.gaveta.mudou') }
        return
      case 'MODELO_JA_APLICADO':
        emit('jaAplicado')
        await lerLista()
        voltar()
        aviso.value = { tom: 'atencao', texto: lido.mensagem }
        return
      case 'MODELO_ARQUIVADO':
      case 'MODELO_DE_OUTRA_ESPECIE':
      case 'OWNERSHIP_FORBIDDEN':
        await lerLista()
        voltar()
        aviso.value = { tom: 'risco', texto: lido.mensagem }
        return
      case 'MODELO_TEXTO_NAO_CABE':
        aviso.value = {
          tom: 'risco',
          texto: `${lido.mensagem} ${t(`modelosNoAtendimento.gaveta.encurte.${props.secao}`)}`,
        }
        return
      default:
        aviso.value = { tom: 'risco', texto: lido.mensagem }
    }
  } finally {
    aplicando.value = false
  }
}

const jaAplicado = computed(() =>
  Boolean(escolhido.value && aplicados.value.has(escolhido.value.id)),
)

const titulo = computed(() =>
  escolhido.value ? escolhido.value.nome : t(`modelosNoAtendimento.gaveta.titulo.${props.secao}`),
)
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="titulo"
    icone="ph ph-stack-plus"
    largura="36rem"
  >
    <p
      v-if="aviso"
      class="am__aviso"
      :class="`am__aviso--${aviso.tom}`"
      role="alert"
      data-aviso-do-modelo
    >
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ aviso.texto }}</span>
    </p>

    <!-- A escolha do modelo. -->
    <section v-if="!escolhido" class="am" aria-labelledby="am-escolher">
      <div id="am-escolher" class="am__sobre">
        <!-- O que inserir faz, antes da escolha: o texto vai depois do escrito e nada sai. -->
        <p class="am__como" data-como-entra>
          {{ t(`modelosNoAtendimento.gaveta.comoEntra.${secao}`) }}
        </p>
        <p class="eg__dica">
          {{ t('modelosNoAtendimento.gaveta.dica', { especie: rotulos.especie(especie) }) }}
        </p>
      </div>
      <p v-if="noLimite" class="eg__aviso" data-no-limite>
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{ t('modelosNoAtendimento.gaveta.noLimite', { n: APLICADOS_POR_SECAO }) }}</span>
      </p>
      <div v-if="lendoLista && !lista" class="am__lendo" aria-busy="true">
        <Skeleton v-for="n in 3" :key="n" height="3.25rem" />
      </div>
      <p v-else-if="erroDaLista" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erroDaLista }}</span>
      </p>
      <div v-else-if="lista && !grupos.length" class="am__vazio" data-sem-modelos>
        <i :class="ICONE_DA_SECAO[secao]" aria-hidden="true" />
        <p>{{ t('modelosNoAtendimento.gaveta.vazio') }}</p>
        <!-- Os seus modelos (PJ-R83N8I): quem aplica escreve prontuário com CRMV, e cria os dele. -->
        <Button
          :as="RouterLink"
          :to="paraOsMeus"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-plus"
          :label="t('modelosNoAtendimento.gaveta.criarMeus')"
          data-criar-meus-modelos
        />
      </div>
      <template v-else>
        <section v-for="grupo in grupos" :key="grupo.chave" class="am__grupo">
          <h3 class="am__grupo-titulo">{{ grupo.titulo }}</h3>
          <ul class="am__modelos">
            <li v-for="modelo in grupo.modelos" :key="modelo.id">
              <Button
                type="button"
                severity="secondary"
                text
                class="am__modelo"
                :data-modelo="modelo.id"
                :disabled="aplicados.has(modelo.id)"
                @click="escolher(modelo)"
              >
                <span class="am__modelo-texto">
                  <strong>{{ modelo.nome }}</strong>
                  <small>{{ rotulos.meta(modelo) }}</small>
                </span>
                <span v-if="aplicados.has(modelo.id)" class="ui-selo ui-selo--ok" data-aplicado>
                  <i class="ph ph-check" aria-hidden="true" />
                  {{ t('modelosNoAtendimento.gaveta.aplicado') }}
                </span>
                <i v-else class="ph ph-caret-right am__seta" aria-hidden="true" />
              </Button>
            </li>
          </ul>
        </section>
      </template>
    </section>

    <!-- A prévia. -->
    <section v-else class="am" aria-live="polite">
      <div class="am__topo">
        <Button
          type="button"
          size="small"
          severity="secondary"
          text
          icon="ph ph-arrow-left"
          :label="t('modelosNoAtendimento.gaveta.trocar')"
          :disabled="aplicando"
          @click="voltar"
        />
      </div>

      <div v-if="lendoPrevia && !previa" class="am__lendo" aria-busy="true">
        <Skeleton height="4rem" />
        <Skeleton v-for="n in 3" :key="n" height="2.5rem" />
      </div>
      <p v-else-if="erroDaPrevia" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erroDaPrevia }}</span>
      </p>

      <template v-if="previa">
        <p class="eg__dica">{{ rotulos.meta(previa) }}</p>

        <section class="eg__secao" aria-labelledby="am-texto">
          <span id="am-texto" class="eg__rotulo">{{ t('modelosProntuario.gaveta.texto') }}</span>
          <template v-if="previa.texto">
            <p class="am__texto" data-texto-da-previa>{{ previa.texto }}</p>
            <small class="eg__dica" data-texto-entra>{{
              t(`modelosNoAtendimento.gaveta.textoEntra.${secao}`)
            }}</small>
          </template>
          <p v-else class="eg__dica">{{ t('modelosNoAtendimento.gaveta.semTexto') }}</p>
        </section>

        <section class="eg__secao" aria-labelledby="am-perguntas">
          <span id="am-perguntas" class="eg__rotulo">
            {{ t('modelosProntuario.gaveta.perguntas') }}
            <span v-if="previa.campos.length" class="eg__opcional">{{ previa.campos.length }}</span>
          </span>
          <ol v-if="previa.campos.length" class="am__perguntas">
            <li v-for="campo in previa.campos" :key="campo.id">
              <i :class="ICONE_DO_TIPO[campo.tipo]" aria-hidden="true" />
              <span class="am__pergunta">
                <span>{{ campo.rotulo }}</span>
                <small>{{ rotulos.regra(campo) }}</small>
              </span>
            </li>
          </ol>
          <p v-else class="eg__dica">{{ t('modelosProntuario.gaveta.semPerguntas') }}</p>
        </section>

        <p v-if="jaAplicado" class="eg__aviso">
          <i class="ph ph-check-circle" aria-hidden="true" />
          <span>{{ t('modelosNoAtendimento.gaveta.jaAplicado') }}</span>
        </p>
      </template>
    </section>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('modelosNoAtendimento.gaveta.fechar')"
        :disabled="aplicando"
        @click="aberta = false"
      />
      <Button
        v-if="escolhido"
        type="button"
        icon="ph ph-stack-plus"
        :label="t('modelosNoAtendimento.gaveta.aplicar')"
        :loading="aplicando"
        :disabled="!previa || jaAplicado || noLimite || lendoPrevia"
        data-aplicar-modelo
        @click="aplicarEscolhido"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.am {
  display: grid;
  gap: 16px;
}

.am__lendo {
  display: grid;
  gap: 8px;
}

.am__sobre {
  display: grid;
  gap: 4px;
}

.am__sobre p {
  margin: 0;
}

.am__como {
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.45;
}

.am__vazio {
  display: grid;
  justify-items: start;
  gap: 8px;
  color: var(--tinta-2);
}

.am__vazio > i {
  color: var(--tinta-2);
  font-size: 28px;
}

.am__vazio p {
  margin: 0;
}

.am__grupo {
  display: grid;
  gap: 6px;
}

.am__grupo-titulo {
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 650;
}

.am__modelos {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.am__modelos li + li {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.am__modelo.p-button {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: flex-start;
  gap: 12px;
  padding: 12px 6px;
  text-align: start;
}

/* O aplicado fica legível: só não abre. */
.am__modelo.p-button:disabled {
  opacity: 1;
}

.am__modelo.p-button:disabled .am__modelo-texto {
  color: var(--tinta-2);
}

.am__modelo-texto {
  display: grid;
  flex: 1 1 auto;
  gap: 2px;
  min-width: 0;
  color: var(--tinta);
}

.am__modelo-texto small {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 400;
}

.am__seta {
  color: var(--tinta-2);
}

.am__topo {
  display: flex;
  margin: -6px 0 -4px;
}

.am__texto {
  margin: 0;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--superficie-2, var(--app-veu));
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.5;
  white-space: pre-line;
}

.am__perguntas {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.am__perguntas li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 0;
}

.am__perguntas li + li {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.am__perguntas li > i {
  margin-top: 2px;
  color: var(--tinta-2);
  font-size: 17px;
}

.am__pergunta {
  display: grid;
  gap: 2px;
  min-width: 0;
  color: var(--tinta);
  font-size: 14px;
}

.am__pergunta small {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.am__aviso {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0 0 16px;
  padding: 12px 14px;
  border-radius: 14px;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.45;
}

.am__aviso > i {
  margin-top: 2px;
}

.am__aviso--risco {
  background: var(--risco-fundo);
}

.am__aviso--risco > i {
  color: var(--risco-tinta);
}

.am__aviso--atencao {
  background: var(--atencao-fundo, var(--risco-fundo));
}

.am__aviso--atencao > i {
  color: var(--atencao-tinta);
}
</style>
