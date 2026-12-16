<script setup lang="ts">
/**
 * Como a casa aparece para o responsável no app (perfil da empresa, 16/12/2026): o topo do perfil
 * da casa em miniatura, no desenho do app (o azul do responsável, o logo ou as iniciais, o nome, a
 * cidade e o "aberto agora") e, embaixo, os atalhos de contato que a casa preencheu, na mesma ordem
 * do app (Ligar, WhatsApp, Como chegar, Site e E-mail; até quatro).
 *
 * É uma figura: nada aqui é tocável. O azul é a cor do app do responsável, não decoração do portal.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import type { PerfilDoEstabelecimento } from '@/service/parceiro/estabelecimento-service'

const props = defineProps<{
  perfil: PerfilDoEstabelecimento
  logoUrl: string | null
  /** "Aberto agora, fecha às 22:00", como a tela já calculou; `null` sem horário. */
  agora: { aberto: boolean; texto: string } | null
}>()

const { t } = useI18n()

const falhou = ref(false)
watch(
  () => props.logoUrl,
  () => {
    falhou.value = false
  },
)

const nome = computed(() => props.perfil.nomePublico || '')
const local = computed(() => [props.perfil.cidade, props.perfil.uf].filter(Boolean).join(', '))

const iniciais = computed(() => {
  const ligacoes = new Set(['e', 'de', 'da', 'do', 'das', 'dos', '&', '-'])
  const palavras = nome.value
    .trim()
    .split(/\s+/)
    .filter((p) => p && !ligacoes.has(p.toLocaleLowerCase()))
  const letra = (p?: string) => (p ? (Array.from(p)[0] ?? '') : '')

  return (
    palavras.length > 1 ? letra(palavras[0]) + letra(palavras[1]) : letra(palavras[0])
  ).toLocaleUpperCase()
})

type Atalho = { chave: 'ligar' | 'whatsapp' | 'mapa' | 'site' | 'email'; icone: string }

/** Os mesmos atalhos do app, na mesma ordem, só os que a casa preencheu. */
const atalhos = computed<Atalho[]>(() => {
  const p = props.perfil
  const temMapa =
    (p.mostrarMapa && p.latitude !== null && p.longitude !== null) ||
    (p.mostrarEndereco && Boolean(p.logradouro))
  const todos: (Atalho | null)[] = [
    p.telefonePublico ? { chave: 'ligar', icone: 'ph ph-phone' } : null,
    p.whatsappPublico ? { chave: 'whatsapp', icone: 'ph ph-whatsapp-logo' } : null,
    temMapa ? { chave: 'mapa', icone: 'ph ph-map-trifold' } : null,
    p.site ? { chave: 'site', icone: 'ph ph-globe-simple' } : null,
    p.emailPublico ? { chave: 'email', icone: 'ph ph-envelope-simple' } : null,
  ]

  return todos.filter((a): a is Atalho => a !== null).slice(0, 4)
})
</script>

<template>
  <figure class="no-app">
    <div class="no-app__tela" aria-hidden="true">
      <div class="no-app__topo">
        <span class="no-app__logo" :class="{ 'no-app__logo--vazio': !logoUrl || falhou }">
          <img v-if="logoUrl && !falhou" :src="logoUrl" alt="" @error="falhou = true" />
          <template v-else>{{ iniciais }}</template>
        </span>
        <span class="no-app__quem">
          <strong dir="auto">{{ nome }}</strong>
          <small v-if="local">{{ local }}</small>
          <span v-if="agora" class="no-app__agora">
            <span class="no-app__ponto" :class="{ 'no-app__ponto--aberto': agora.aberto }" />
            {{ agora.texto }}
          </span>
        </span>
      </div>

      <div v-if="atalhos.length" class="no-app__atalhos">
        <span v-for="a in atalhos" :key="a.chave" class="no-app__atalho">
          <i :class="a.icone" />
          {{ t(`parceiro.estabelecimento.noApp.atalho.${a.chave}`) }}
        </span>
      </div>
    </div>
    <figcaption class="no-app__legenda">
      {{ t('parceiro.estabelecimento.noApp.legenda') }}
    </figcaption>
  </figure>
</template>

<style scoped>
/* O azul e o vidro são os do app do responsável (#457B9D, véu preto a 13%), não cores do portal. */
.no-app {
  display: grid;
  gap: 12px;
  margin: 0;
}

.no-app__tela {
  overflow: hidden;
  border: 1px solid var(--linha-suave);
  border-radius: 22px;
  background: #fff;
}

.no-app__topo {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 20px 18px 22px;
  border-radius: 0 0 22px 22px;
  background: #457b9d;
  color: #fff;
}

.no-app__logo {
  display: grid;
  flex: none;
  width: 60px;
  height: 60px;
  overflow: hidden;
  place-items: center;
  border-radius: 18px;
  background: #fff;
}

.no-app__logo img {
  width: 50px;
  height: 50px;
  object-fit: contain;
}

.no-app__logo--vazio {
  background: rgb(0 0 0 / 13%);
  color: #fff;
  font-size: 21px;
  font-weight: 700;
}

.no-app__quem {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.no-app__quem strong {
  overflow: hidden;
  font-size: 17px;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.no-app__quem small {
  font-size: 12.5px;
}

.no-app__agora {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  gap: 6px;
  max-width: 100%;
  margin-top: 4px;
  padding: 3px 9px;
  overflow: hidden;
  border-radius: 999px;
  background: rgb(0 0 0 / 13%);
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
}

.no-app__ponto {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: rgb(255 255 255 / 55%);
}

/* Aberto: o verde da paleta do app (estado), como na pílula de lá. */
.no-app__ponto--aberto {
  background: #7adc9e;
}

.no-app__atalhos {
  display: grid;
  grid-auto-columns: minmax(0, 1fr);
  grid-auto-flow: column;
  gap: 8px;
  padding: 14px;
}

.no-app__atalho {
  display: grid;
  justify-items: center;
  gap: 4px;
  min-width: 0;
  padding: 10px 4px;
  overflow: hidden;
  border-radius: 14px;
  background: rgb(69 123 157 / 8%);
  color: #12263a;
  font-size: 11.5px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.no-app__atalho i {
  color: #345d77;
  font-size: 18px;
}

.no-app__legenda {
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}
</style>
