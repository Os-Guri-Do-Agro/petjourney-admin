<script setup lang="ts">
/**
 * Propor o vínculo pelo acesso temporário (E2-02, PJ-HD8PAB, seção 2.1), num acesso que este
 * parceiro reivindicou, enquanto ele vale: o responsável já mostrou que tem o pet quando criou o
 * acesso.
 *
 * Duas saídas: ligar a um paciente já cadastrado (achado pela busca) ou deixar a API criar cliente
 * e paciente pelo cabeçalho do acesso ("Responsável de {pet}"). Chamar de novo com a proposta
 * pendente devolve a mesma, sem criar outro cadastro.
 *
 * Sem a verificação do estabelecimento (auto-cadastro, PJ-CDAZ5T), a proposta responde 409
 * `PARCEIRO_NAO_VERIFICADO`: a gaveta mostra o `AvisoDaVerificacao` no lugar da busca.
 */
import Button from 'primevue/button'
import IconField from 'primevue/iconfield'
import InputIcon from 'primevue/inputicon'
import InputText from 'primevue/inputtext'
import SelectButton from 'primevue/selectbutton'
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import AvisoDaVerificacao from '@/components/cadastro/AvisoDaVerificacao.vue'
import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { iniciais, useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { useAutoCadastro } from '@/composables/useAutoCadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import PetAvatar from '@/features/hotel/components/base/PetAvatar.vue'
import {
  listarPacientes,
  termoDaBusca,
  type PacienteNaLista,
} from '@/service/parceiro/pacientes-service'
import { proporPorAcesso } from '@/service/parceiro/vinculo-service'
import { ESPECIE_DO_AVATAR } from '@/utils/parceiro/acesso-na-lista'

const props = defineProps<{ acessoId: string; petNome: string }>()
const visible = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const { parceiroQuery, ensureContext } = useParceiroPortal()
const { verificado } = useAutoCadastro()

/* A API recusou por falta de verificação, mesmo com o `/eu` dizendo o contrário. */
const recusadoSemVerificacao = ref(false)
const semVerificacao = computed(() => !verificado.value || recusadoSemVerificacao.value)
const rotulos = useRotulosDoCadastro()

const modo = ref<'existente' | 'novo'>('existente')
const termo = ref('')
const resultados = ref<PacienteNaLista[]>([])
const buscando = ref(false)
const escolhido = ref<PacienteNaLista | null>(null)
const enviando = ref(false)
const erro = ref('')
const feito = ref(false)

const opcoes = computed(() => [
  { valor: 'existente', rotulo: t('cadastro.porAcesso.existente') },
  { valor: 'novo', rotulo: t('cadastro.porAcesso.novo') },
])

watch(visible, (aberta) => {
  if (!aberta) return

  modo.value = 'existente'
  termo.value = props.petNome
  escolhido.value = null
  erro.value = ''
  feito.value = false
  listaAberta.value = false
  recusadoSemVerificacao.value = false
})

let espera: ReturnType<typeof setTimeout> | undefined
let pedido = 0

/**
 * Clicou no campo: a lista dos pacientes aparece já, sem esperar a digitação (pedido do Luís,
 * 17/11/2026). Sem termo, vêm os primeiros da clínica; apagar o termo volta a eles.
 */
const listaAberta = ref(false)

function abrirLista() {
  if (listaAberta.value) return
  listaAberta.value = true
  if (!termoDaBusca(termo.value)) void procurar('')
}

watch(termo, (valor) => {
  clearTimeout(espera)

  if (!termoDaBusca(valor) && !listaAberta.value) {
    resultados.value = []
    return
  }

  espera = setTimeout(() => void procurar(valor), 300)
})

async function procurar(valor: string) {
  const atual = ++pedido
  buscando.value = true

  try {
    const pagina = await listarPacientes({ q: valor, limit: 20 }, parceiroQuery())
    if (atual === pedido) resultados.value = pagina.itens
  } catch {
    if (atual === pedido) resultados.value = []
  } finally {
    if (atual === pedido) buscando.value = false
  }
}

onUnmounted(() => clearTimeout(espera))

async function propor() {
  if (modo.value === 'existente' && !escolhido.value) {
    erro.value = t('cadastro.porAcesso.escolha')
    return
  }

  enviando.value = true
  erro.value = ''

  try {
    await proporPorAcesso(
      props.acessoId,
      modo.value === 'existente' ? escolhido.value!.id : null,
      parceiroQuery(),
    )
    feito.value = true
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))

    if (lido.codigo === 'PARCEIRO_NAO_VERIFICADO') {
      recusadoSemVerificacao.value = true
      void ensureContext(true)
      return
    }

    erro.value =
      lido.codigo === 'VINCULO_JA_ATIVO'
        ? t('cadastro.vinculo.erros.jaLigado')
        : lido.codigo === 'PROPOSTA_TETO_DIARIO'
          ? t('cadastro.vinculo.erros.teto')
          : lido.mensagem
  } finally {
    enviando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="visible"
    :titulo="t('cadastro.porAcesso.titulo')"
    icone="ph ph-device-mobile"
  >
    <AvisoDaVerificacao v-if="semVerificacao" />

    <template v-else>
      <p class="eg__dica">{{ t('cadastro.porAcesso.lede', { pet: petNome }) }}</p>

      <template v-if="!feito">
        <SelectButton
          v-model="modo"
          :options="opcoes"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          :aria-label="t('cadastro.porAcesso.titulo')"
          :disabled="enviando"
        />

        <template v-if="modo === 'existente'">
          <section class="eg__secao">
            <label class="eg__rotulo" for="por-acesso-busca">{{
              t('cadastro.porAcesso.procurar')
            }}</label>
            <IconField>
              <InputIcon :class="buscando ? 'ph ph-spinner-gap' : 'ph ph-magnifying-glass'" />
              <InputText
                id="por-acesso-busca"
                v-model="termo"
                type="search"
                autocomplete="off"
                :placeholder="t('cadastro.lista.buscar')"
                @focus="abrirLista"
              />
            </IconField>
          </section>

          <ul v-if="resultados.length" class="ui-lista pa__lista">
            <li v-for="item in resultados" :key="item.id">
              <Button
                unstyled
                type="button"
                class="ui-linha ui-linha--clicavel pa__linha"
                :class="{ 'pa__linha--escolhida': escolhido?.id === item.id }"
                :aria-pressed="escolhido?.id === item.id"
                @click="escolhido = item"
              >
                <PetAvatar
                  :nome="item.nome"
                  :iniciais="iniciais(item.nome)"
                  :especie="ESPECIE_DO_AVATAR[item.especie] ?? null"
                  :foto-url="item.fotoUrl"
                  tamanho="sm"
                />
                <span class="ui-linha__texto">
                  <strong class="ui-linha__titulo">{{ item.nome }}</strong>
                  <span class="ui-linha__meta"
                    >{{ rotulos.especie(item) }} · {{ item.cliente.nome }}</span
                  >
                </span>
                <i
                  :class="escolhido?.id === item.id ? 'ph ph-check-circle' : 'ph ph-circle'"
                  class="pa__marca"
                  aria-hidden="true"
                />
              </Button>
            </li>
          </ul>
          <p v-else-if="termoDaBusca(termo) && !buscando" class="eg__dica">
            {{ t('cadastro.porAcesso.nenhum') }}
          </p>
        </template>

        <p v-else class="eg__dica">{{ t('cadastro.porAcesso.novoDica', { pet: petNome }) }}</p>
      </template>

      <p v-else class="pa__feito" role="status">
        <i class="ph ph-check-circle" aria-hidden="true" />
        <span>{{ t('cadastro.porAcesso.feito') }}</span>
      </p>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </template>

    <template #pe>
      <Button
        v-if="feito || semVerificacao"
        type="button"
        :label="t('cadastro.fechar')"
        @click="visible = false"
      />
      <template v-else>
        <Button
          type="button"
          :label="t('cadastro.cancelar')"
          severity="secondary"
          outlined
          :disabled="enviando"
          @click="visible = false"
        />
        <Button
          type="button"
          icon="ph ph-paper-plane-tilt"
          :label="t('cadastro.vinculo.enviarPedido')"
          :loading="enviando"
          @click="propor"
        />
      </template>
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.pa__lista {
  max-height: 20rem;
  overflow-y: auto;
}

.pa__linha {
  width: 100%;
  border: 0;
  background: transparent;
  font: inherit;
  text-align: start;
  cursor: pointer;
}

.pa__linha--escolhida {
  background: var(--superficie-2);
}

.pa__marca {
  color: var(--tinta-2);
  font-size: 18px;
}

.pa__linha--escolhida .pa__marca {
  color: var(--ok-tinta);
}

.pa__feito {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin: 0;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--superficie-2);
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.5;
}

.pa__feito i {
  margin-top: 2px;
  color: var(--ok-tinta);
  font-size: 18px;
}
</style>
