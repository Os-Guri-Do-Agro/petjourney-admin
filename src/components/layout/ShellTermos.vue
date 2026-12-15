<script setup lang="ts">
/**
 * Os termos do parceiro (auto-cadastro, card PJ-CDAZ5T): enquanto nenhum DONO aceitou a versão
 * vigente, uma faixa fixa no alto do conteúdo, em todas as telas, com o link dos termos. O DONO tem
 * o "Aceitar"; os outros papéis veem a faixa sem o botão (o gestor não aceita). Nada do portal é
 * bloqueado pelos termos, e a faixa não fecha: some quando o aceite chega.
 *
 * A faixa é sóbria, sem cor de alerta: o ícone diz do que se trata e a frase pede.
 */
import Button from 'primevue/button'
import { useI18n } from 'vue-i18n'

import { useAutoCadastro } from '@/composables/useAutoCadastro'

const { t } = useI18n()
const { termos, termosPendentes, podeAceitarTermos, aceitando, erroDoAceite, aceitarTermos } =
  useAutoCadastro()
</script>

<template>
  <Transition name="termos">
    <section
      v-if="termosPendentes && termos"
      class="termos"
      :aria-label="t('shell.termos.rotulo')"
      aria-live="polite"
    >
      <span class="termos__icone" aria-hidden="true"><i class="ph ph-scroll" /></span>

      <p class="termos__texto">
        <span>{{
          podeAceitarTermos ? t('shell.termos.pedido') : t('shell.termos.pedidoAoDono')
        }}</span>
        <a class="termos__link" :href="termos.url" target="_blank" rel="noopener noreferrer">
          {{ t('shell.termos.ler') }}
          <i class="ph ph-arrow-up-right" aria-hidden="true" />
          <span class="sr-only">{{ t('shell.termos.novaAba') }}</span>
        </a>
      </p>

      <p v-if="erroDoAceite" class="termos__erro" role="alert">{{ erroDoAceite }}</p>

      <Button
        v-if="podeAceitarTermos"
        type="button"
        size="small"
        icon="ph ph-check"
        :label="t('shell.termos.aceitar')"
        :loading="aceitando"
        class="termos__aceitar"
        @click="aceitarTermos"
      />
    </section>
  </Transition>
</template>

<style scoped>
.termos {
  display: flex;
  flex: none;
  align-items: center;
  gap: 12px;
  overflow: hidden;
  max-height: 120px;
  padding: 10px 24px;
  border-bottom: 1px solid var(--linha);
  background: var(--superficie);
  color: var(--tinta-2);
  font-size: 13.5px;
}

.termos__icone {
  display: grid;
  flex: none;
  width: 32px;
  height: 32px;
  place-items: center;
  border-radius: 10px;
  background: var(--superficie-2);
  color: var(--tinta);
  font-size: 17px;
}

.termos__texto {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  min-width: 0;
  margin: 0;
  line-height: 1.4;
}

.termos__texto > span {
  color: var(--tinta);
  font-weight: 550;
}

.termos__link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--tinta);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.termos__link:focus-visible {
  border-radius: 4px;
  outline: 2px solid var(--pj-lugar, var(--musgo));
  outline-offset: 2px;
}

.termos__erro {
  margin: 0;
  color: var(--risco-tinta);
  font-size: 13px;
}

.termos__aceitar {
  flex: none;
}

.termos-enter-active,
.termos-leave-active {
  transition:
    opacity 180ms ease-out,
    max-height 180ms ease-out,
    padding 180ms ease-out;
}

.termos-enter-from,
.termos-leave-to {
  max-height: 0;
  padding-block: 0;
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .termos-enter-active,
  .termos-leave-active {
    transition: none;
  }
}
</style>
