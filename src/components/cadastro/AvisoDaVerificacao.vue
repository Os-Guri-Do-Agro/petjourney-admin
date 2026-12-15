<script setup lang="ts">
/**
 * O aviso que toma o lugar do convite para o app enquanto o estabelecimento não está verificado
 * (auto-cadastro, PJ-CDAZ5T). Toda proposta de vínculo (link, código, e-mail, QR da carteirinha e
 * acesso temporário) responde 409 `PARCEIRO_NAO_VERIFICADO` até a identidade de um dono ser
 * aprovada: em vez de botões que só dariam erro, a gaveta diz o que falta e leva até lá.
 *
 * O caminho depende de quem lê: o DONO verifica a própria identidade (ou espera a análise dela); os
 * outros papéis dependem de um dono. O resto da ficha do paciente funciona normalmente.
 */
import Button from 'primevue/button'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { useAutoCadastro } from '@/composables/useAutoCadastro'
import { ROTA_DA_IDENTIDADE } from '@/composables/useSeloDeAssinatura'

const { t } = useI18n()
const { caminhoDaVerificacao } = useAutoCadastro()
</script>

<template>
  <section class="verificacao" role="status" aria-labelledby="verificacao-titulo">
    <span class="verificacao__icone" aria-hidden="true">
      <i class="ph ph-identification-card" />
    </span>

    <div class="verificacao__texto">
      <strong id="verificacao-titulo">{{ t('cadastro.verificacao.titulo') }}</strong>
      <p>{{ t('cadastro.verificacao.frase') }}</p>
      <p v-if="caminhoDaVerificacao !== 'verificar'" class="verificacao__caminho">
        {{ t(`cadastro.verificacao.${caminhoDaVerificacao}`) }}
      </p>

      <Button
        v-if="caminhoDaVerificacao === 'verificar'"
        :as="RouterLink"
        :to="ROTA_DA_IDENTIDADE"
        icon="ph ph-arrow-right"
        icon-pos="right"
        :label="t('cadastro.verificacao.verificar')"
        size="small"
        class="verificacao__acao"
      />
    </div>
  </section>
</template>

<style scoped>
/* A gaveta já é a caixa: o aviso entra sem borda nem fundo próprios. */
.verificacao {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding-block: 4px;
  color: var(--tinta-2);
  font-size: 14px;
}

.verificacao__icone {
  display: grid;
  flex: none;
  width: 36px;
  height: 36px;
  place-items: center;
  border-radius: 10px;
  background: var(--superficie-2);
  color: var(--tinta);
  font-size: 19px;
}

.verificacao__texto {
  display: grid;
  flex: 1;
  gap: 6px;
  min-width: 0;
}

.verificacao__texto strong {
  color: var(--tinta);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.35;
}

.verificacao__texto p {
  margin: 0;
  line-height: 1.5;
}

.verificacao__caminho {
  color: var(--tinta);
}

.verificacao__acao {
  justify-self: start;
  margin-top: 6px;
}
</style>
