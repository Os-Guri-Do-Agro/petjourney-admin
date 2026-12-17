<script setup lang="ts">
/**
 * O histórico do plano (PJ-7I6JYD; guia `plano-cronico.md`, "Plano"): quem fez, quando, a data de
 * antes e a de depois, e "pelo sistema" quando foi a agenda, o atendimento ou o óbito. Recolhido:
 * abre quando a pessoa pede e relê quando o plano muda (`versao`). Por cursor, 20 por vez.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  listarEventosDoPlano,
  type EventoDoPlano,
  type PlanoDeAcompanhamento,
} from '@/service/parceiro/planos-service'

import { useRotulosDoPlano } from './useRotulosDoPlano'

const props = defineProps<{ plano: PlanoDeAcompanhamento }>()

const { t, te } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoPlano()

const aberto = ref(false)
const eventos = ref<EventoDoPlano[]>([])
const cursor = ref<string | null>(null)
const carregando = ref(false)
const lido = ref(false)
const erro = ref('')
let pedido = 0

async function carregar(mais = false) {
  const meu = ++pedido
  carregando.value = true
  erro.value = ''
  try {
    const pagina = await listarEventosDoPlano(
      props.plano.id,
      mais ? cursor.value : null,
      parceiroQuery(),
    )
    if (meu !== pedido) return
    eventos.value = mais ? [...eventos.value, ...pagina.itens] : pagina.itens
    cursor.value = pagina.proximoCursor
    lido.value = true
  } catch (err) {
    if (meu !== pedido) return
    erro.value = lerErroDoCadastro(err, t('planoCronico.historico.erro')).mensagem
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

function alternar() {
  aberto.value = !aberto.value
  if (aberto.value && !lido.value) void carregar()
}

/* O plano mudou (uma ação desta tela ou a releitura): o histórico aberto relê. */
watch(
  () => props.plano.versao,
  () => {
    lido.value = false
    if (aberto.value) void carregar()
  },
)

const kindDoPasso = computed(
  () => new Map(props.plano.passos.map((passo) => [passo.id, passo.kind] as const)),
)

function titulo(evento: EventoDoPlano) {
  const chave = `planoCronico.evento.${evento.tipo}`
  const nome = te(chave) ? t(chave) : t('planoCronico.evento.outro')
  const kind = evento.passoId ? kindDoPasso.value.get(evento.passoId) : undefined
  return kind ? `${nome} · ${rotulos.kind(kind)}` : nome
}

function meta(evento: EventoDoPlano) {
  const quem = evento.peloSistema
    ? t('planoCronico.historico.peloSistema')
    : evento.porNome
      ? t('planoCronico.historico.por', { nome: evento.porNome })
      : ''
  const datas =
    evento.dataAlvoAntes || evento.dataAlvoDepois
      ? t('planoCronico.historico.datas', {
          antes: evento.dataAlvoAntes
            ? rotulos.dia(evento.dataAlvoAntes, props.plano.hoje)
            : t('planoCronico.historico.semData'),
          depois: evento.dataAlvoDepois
            ? rotulos.dia(evento.dataAlvoDepois, props.plano.hoje)
            : t('planoCronico.historico.semData'),
        })
      : ''

  return [rotulos.instante(evento.em), quem, datas].filter(Boolean).join(' · ')
}
</script>

<template>
  <section class="ui-folha ui-cartao hp" aria-labelledby="hp-titulo">
    <header class="ui-cartao__cabeca hp__cabeca">
      <span class="ui-cartao__titulos">
        <h2 id="hp-titulo" class="ui-cartao__titulo">{{ t('planoCronico.historico.titulo') }}</h2>
      </span>
      <Button
        type="button"
        size="small"
        severity="secondary"
        outlined
        :icon="aberto ? 'ph ph-caret-up' : 'ph ph-caret-down'"
        :label="aberto ? t('planoCronico.historico.esconder') : t('planoCronico.historico.ver')"
        :aria-expanded="aberto"
        aria-controls="hp-lista"
        @click="alternar"
      />
    </header>

    <div v-if="aberto" id="hp-lista" class="hp__corpo">
      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
      <div v-else-if="carregando && !eventos.length" class="hp__esqueleto" aria-busy="true">
        <Skeleton v-for="n in 3" :key="n" width="70%" height="1rem" />
      </div>
      <p v-else-if="lido && !eventos.length" class="eg__dica">
        {{ t('planoCronico.historico.vazio') }}
      </p>
      <ol v-else class="hp__lista">
        <li v-for="evento in eventos" :key="evento.id" class="hp__item">
          <i
            :class="evento.peloSistema ? 'ph ph-gear-six' : 'ph ph-user'"
            class="hp__icone"
            aria-hidden="true"
          />
          <span class="hp__texto">
            <span class="hp__titulo">{{ titulo(evento) }}</span>
            <span class="hp__meta">{{ meta(evento) }}</span>
          </span>
        </li>
      </ol>
      <Button
        v-if="cursor"
        type="button"
        size="small"
        severity="secondary"
        outlined
        :label="t('planoCronico.historico.mais')"
        :loading="carregando"
        class="hp__mais"
        @click="carregar(true)"
      />
    </div>
  </section>
</template>

<style scoped>
.hp__cabeca {
  align-items: center;
}

.hp__corpo {
  display: grid;
  gap: 12px;
}

.hp__esqueleto {
  display: grid;
  gap: 10px;
}

.hp__lista {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.hp__item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 0;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.hp__item:first-child {
  padding-top: 0;
  border-top: 0;
}

.hp__icone {
  flex: 0 0 auto;
  margin-top: 2px;
  color: var(--tinta-2);
  font-size: 16px;
}

.hp__texto {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.hp__titulo {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.hp__meta {
  color: var(--tinta-2);
  font-size: 13px;
}

.hp__mais {
  justify-self: start;
}
</style>
