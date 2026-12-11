<script setup lang="ts">
/**
 * O vazio de uma seção da estadia (item 8.5 do teste do Luís, 10/12/2026): uma linha só, no lugar
 * do "Nenhum remédio." solto e do bloco alto centralizado. O ícone pequeno na cor da seção, a frase
 * do que falta, com o nome do hóspede, e, para quem pode agir, a chamada: para que serve e o que
 * acontece ao acrescentar. A ação é o botão do título da seção, que já está ali: o vazio não repete
 * o botão.
 *
 * O mesmo formato em todas as seções da estadia (ocorrências, boletim, diário, rotina, remédios,
 * cuidados, pertences e fotos), alinhado com o texto das linhas da lista que ele substitui.
 */
defineProps<{
  /** O ícone Phosphor do título da seção (`ph ph-pill`). */
  icone: string
  /** O que falta, com o nome do hóspede: "Thor não trouxe remédio de casa." */
  frase: string
  /** Para que serve e o que acontece ao acrescentar; só para quem pode agir. */
  chamada?: string
}>()
</script>

<template>
  <p class="vds">
    <i :class="icone" class="vds__icone" aria-hidden="true" />
    <span class="vds__texto">
      <strong class="vds__frase">{{ frase }}</strong>
      <template v-if="chamada">{{ ' ' }}{{ chamada }}</template>
    </span>
  </p>
</template>

<style scoped>
/* O recuo de 10px é o da linha da lista no cartão em véu: o texto começa onde o das linhas começa. */
.vds {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin: 0;
  padding: 16px 10px 2px;
  color: var(--tinta-2);
  font-size: 14px;
  line-height: 1.5;
}

/* 17px numa linha de 21px: 2px de cima põem o ícone no meio da primeira linha do texto. */
.vds__icone {
  flex: none;
  margin-top: 2px;
  color: var(--pj-lugar-tinta, var(--tinta-2));
  font-size: 17px;
}

.vds__texto {
  min-width: 0;
  text-wrap: pretty;
}

.vds__frase {
  color: var(--tinta);
  font-weight: 600;
}
</style>
