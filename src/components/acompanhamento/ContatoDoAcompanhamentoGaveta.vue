<script setup lang="ts">
/**
 * "Registrar contato" de um acompanhamento (guia `preparo-e-acompanhamento.md`, PJ-WRVOH6): a
 * clínica falou com o responsável. Grava quem e quando; a nota é opcional, até 500, e interna: nunca
 * vai ao app. Sem nota, o corpo sai `{}`. Tira a piora do selo.
 *
 * Só para quem escreve no prontuário com CRMV (a lista decide se mostra o botão). O primeiro contato
 * fica: o segundo é 409 `ACOMPANHAMENTO_CONTATO_JA_REGISTRADO`, e a lista relê para mostrar o que
 * já está registrado.
 */
import Button from 'primevue/button'
import Textarea from 'primevue/textarea'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import {
  NOTA_DO_CONTATO_MAX,
  registrarContatoDoAcompanhamento,
  type Acompanhamento,
} from '@/service/parceiro/acompanhamento-service'

import { TOM_DA_SITUACAO, useRotulosDoAcompanhamento } from './useRotulosDoAcompanhamento'

const props = defineProps<{ item: Acompanhamento | null }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ registrou: [item: Acompanhamento]; jaRegistrado: [] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoAcompanhamento()
const chaveador = criarChaveadorDeIdempotencia()

const nota = ref('')
const salvando = ref(false)
const erro = ref('')

watch(aberta, (agora) => {
  if (!agora) return
  nota.value = ''
  erro.value = ''
})

async function registrar() {
  const item = props.item
  if (!item) return
  erro.value = ''
  salvando.value = true
  /* A chave é do pedido: repetir o mesmo (a rede caiu) não registra duas vezes. */
  const pedido = { id: item.id, nota: nota.value.trim() }

  try {
    const salvo = await registrarContatoDoAcompanhamento(
      item.id,
      pedido.nota,
      chaveador.para(pedido),
      parceiroQuery(),
    )
    chaveador.concluir()
    aberta.value = false
    emit('registrou', salvo)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    erro.value = lido.mensagem
    if (lido.codigo === 'ACOMPANHAMENTO_CONTATO_JA_REGISTRADO') emit('jaRegistrado')
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('acompanhamento.contato.titulo')"
    icone="ph ph-phone-call"
  >
    <form id="contato-acompanhamento" class="eg" novalidate @submit.prevent="registrar">
      <section v-if="props.item" class="cg__quem" aria-labelledby="cg-paciente">
        <p class="cg__linha">
          <strong id="cg-paciente" class="cg__nome">{{ props.item.paciente.nome }}</strong>
          <span
            v-if="props.item.resposta"
            class="ui-selo"
            :class="TOM_DA_SITUACAO[props.item.resposta.situacao]"
            >{{ rotulos.situacao(props.item.resposta.situacao) }}</span
          >
        </p>
        <p class="cg__meta">{{ rotulos.deOnde(props.item) }}</p>
        <template v-if="props.item.resposta">
          <p class="cg__procedencia">{{ t('acompanhamento.relato.titulo') }}</p>
          <p v-if="rotulos.detalhesDoRelato(props.item.resposta)" class="cg__meta">
            {{ rotulos.detalhesDoRelato(props.item.resposta) }}
          </p>
          <p v-if="props.item.resposta.comentario" class="cg__comentario">
            “{{ props.item.resposta.comentario }}”
          </p>
        </template>
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="cg-nota">
          {{ t('acompanhamento.contato.nota') }}
          <span class="eg__opcional">{{ t('acompanhamento.preparo.opcional') }}</span>
        </label>
        <Textarea
          id="cg-nota"
          v-model="nota"
          rows="3"
          auto-resize
          :maxlength="NOTA_DO_CONTATO_MAX"
          :placeholder="t('acompanhamento.contato.notaExemplo')"
          :disabled="salvando"
          aria-describedby="cg-nota-dica"
        />
        <small id="cg-nota-dica" class="eg__dica cg__dica">
          <span>
            <i class="ph ph-lock-simple" aria-hidden="true" />
            {{ t('acompanhamento.contato.soNaClinica') }}
          </span>
          <span class="ui-num">{{ nota.length }}/{{ NOTA_DO_CONTATO_MAX }}</span>
        </small>
      </section>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </form>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('cadastro.cancelar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="contato-acompanhamento"
        icon="ph ph-check"
        :label="t('acompanhamento.contato.confirmar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.cg__quem {
  display: grid;
  gap: 4px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--app-regua, var(--linha-suave));
}

.cg__linha {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0;
}

.cg__nome {
  color: var(--tinta);
  font-size: 15px;
  font-weight: 650;
}

.cg__meta,
.cg__comentario {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
  line-height: 1.45;
}

.cg__comentario {
  color: var(--tinta);
}

.cg__procedencia {
  margin: 6px 0 0;
  color: var(--tinta-2);
  font-size: 11.5px;
  font-weight: 650;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.cg__dica {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.cg__dica i {
  vertical-align: -1px;
}
</style>
