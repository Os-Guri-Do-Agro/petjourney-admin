<script setup lang="ts">
/**
 * Notas fiscais › Configuração (PJ-DHUX1V, guia "nota fiscal de serviço", seções 1, 6 e 8): o que a
 * clínica acerta uma vez para emitir a NFS-e.
 *
 * - No alto, o que falta para emitir (`faltam` da API): "Falta: configuração", "Falta: token do
 *   emissor"; com tudo pronto, só a linha "Pronta para emitir" e o ambiente.
 * - Dados fiscais: o resumo em três partes (a clínica, o serviço e o ISS, numeração e ambiente), cada
 *   uma com "Editar", que abre a gaveta em passos naquele passo.
 * - Token do emissor (`TokenDoEmissor`): o campo de senha que sempre volta vazio, o final do token e
 *   a data, e o passo a passo da Focus NFe.
 * - Emissão automática: "emitir ao fechar" e desde quando está ligada.
 *
 * O CNPJ com letras salva, mas o emissor ainda não emite: a faixa amarela avisa.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import ToggleSwitch from 'primevue/toggleswitch'
import { useToast } from 'primevue/usetoast'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import DadosFiscaisGaveta from '@/components/financeiro/DadosFiscaisGaveta.vue'
import { corpoDaConfiguracao, dadosFiscaisProntos, oQueFalta } from '@/components/financeiro/fiscal'
import { documentoNaTela } from '@/components/financeiro/fornecedores'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import TokenDoEmissor from '@/components/financeiro/TokenDoEmissor.vue'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import UiPagina from '@/components/ui/UiPagina.vue'
import UiPassos, { type PassoDoGuia } from '@/components/ui/UiPassos.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { listarMunicipios } from '@/service/brasil/municipios-service'
import {
  obterConfiguracaoFiscal,
  salvarConfiguracaoFiscal,
  type ConfiguracaoFiscal,
} from '@/service/parceiro/financeiro-fiscal-service'

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

const configuracao = ref<ConfiguracaoFiscal | null>(null)
const carregando = ref(true)
const erro = ref('')

async function carregar() {
  carregando.value = true
  erro.value = ''
  try {
    configuracao.value = await obterConfiguracaoFiscal(parceiroQuery())
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.fiscal.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

onMounted(() => void carregar())

/* ------------------------------------------------------------------------- o que falta */

const faltam = computed(() => oQueFalta(configuracao.value?.faltam ?? []))
const pronta = computed(() => Boolean(configuracao.value?.pronta))
const dadosProntos = computed(() =>
  configuracao.value ? dadosFiscaisProntos(configuracao.value) : false,
)
const temToken = computed(() => !faltam.value.includes('credencial'))
const textoDoQueFalta = computed(() =>
  faltam.value.map((x) => t(`financeiro.fiscal.falta.${x}`, x)).join(', '),
)

const passos = computed<PassoDoGuia[]>(() => [
  {
    id: 'dados',
    icone: 'ph ph-identification-card',
    titulo: t('financeiro.fiscal.checklist.dados.titulo'),
    texto: t('financeiro.fiscal.checklist.dados.texto'),
    feito: dadosProntos.value,
    acao: {
      rotulo: t('financeiro.fiscal.checklist.dados.acao'),
      icone: 'ph ph-pencil-simple',
      aoClicar: () => editar(0),
    },
  },
  {
    id: 'token',
    icone: 'ph ph-key',
    titulo: t('financeiro.fiscal.checklist.token.titulo'),
    texto: t('financeiro.fiscal.checklist.token.texto'),
    feito: Boolean(configuracao.value?.salva) && temToken.value,
    acao: {
      rotulo: t('financeiro.fiscal.checklist.token.acao'),
      icone: 'ph ph-key',
      aoClicar: irParaOToken,
      bloqueada: !configuracao.value?.salva,
    },
  },
  {
    id: 'teste',
    icone: 'ph ph-flask',
    titulo: t('financeiro.fiscal.checklist.teste.titulo'),
    texto: t('financeiro.fiscal.checklist.teste.texto'),
  },
])

const token = ref<InstanceType<typeof TokenDoEmissor> | null>(null)
function irParaOToken() {
  token.value?.focar()
}

/* ------------------------------------------------------------------------ dados fiscais */

const gavetaAberta = ref(false)
const passoDaGaveta = ref(0)

function editar(passo: number) {
  passoDaGaveta.value = passo
  gavetaAberta.value = true
}

function aoSalvar(salva: ConfiguracaoFiscal) {
  configuracao.value = salva
}

/* O nome do município pelo código (IBGE); sem o serviço, fica o código. */
const nomeDoMunicipio = ref('')
watch(
  () => [configuracao.value?.uf, configuracao.value?.codigoMunicipioIbge] as const,
  async ([uf, codigo]) => {
    nomeDoMunicipio.value = ''
    if (!uf || !codigo) return
    try {
      const lista = await listarMunicipios(uf)
      nomeDoMunicipio.value = lista.find((m) => m.codigo === codigo)?.nome ?? ''
    } catch {
      nomeDoMunicipio.value = ''
    }
  },
)

const resumo = computed(() => {
  const c = configuracao.value
  if (!c?.salva) return null
  const municipio = c.codigoMunicipioIbge
    ? nomeDoMunicipio.value
      ? t('financeiro.fiscal.resumo.municipio', { nome: nomeDoMunicipio.value, uf: c.uf ?? '' })
      : t('financeiro.fiscal.resumo.codigoIbge', { codigo: c.codigoMunicipioIbge, uf: c.uf ?? '' })
    : ''
  return {
    clinica: [
      { rotulo: t('financeiro.fiscal.dados.cnpj'), valor: documentoNaTela(c.cnpj) },
      { rotulo: t('financeiro.fiscal.dados.razaoSocial'), valor: c.razaoSocial ?? '' },
      {
        rotulo: t('financeiro.fiscal.dados.inscricaoMunicipal'),
        valor: c.inscricaoMunicipal ?? '',
      },
      {
        rotulo: t('financeiro.fiscal.dados.regime'),
        valor: c.regime ? t(`financeiro.fiscal.regime.${c.regime}`) : '',
      },
      { rotulo: t('financeiro.fiscal.dados.municipio'), valor: municipio },
    ],
    servico: [
      {
        rotulo: t('financeiro.fiscal.dados.item'),
        valor: c.itemListaServico
          ? `${c.itemListaServico} · ${t(`financeiro.fiscal.item.${c.itemListaServico.replace('.', '_')}`, c.itemListaServico)}`
          : '',
      },
      {
        rotulo: t('financeiro.fiscal.dados.aliquota'),
        valor:
          c.aliquotaIssBp !== null
            ? c.issRetido
              ? t('financeiro.fiscal.resumo.aliquotaRetido', {
                  pct: rotulos.percentual(c.aliquotaIssBp),
                })
              : rotulos.percentual(c.aliquotaIssBp)
            : '',
      },
      {
        rotulo: t('financeiro.fiscal.dados.textoPadrao'),
        valor: c.textoPadraoDiscriminacao ?? t('financeiro.fiscal.resumo.semTexto'),
      },
    ],
    numeracao: [
      { rotulo: t('financeiro.fiscal.dados.serie'), valor: c.serieRps ?? '' },
      {
        rotulo: t('financeiro.fiscal.dados.proximoNumero'),
        valor: c.proximoNumeroRps !== null ? String(c.proximoNumeroRps) : '',
      },
      {
        rotulo: t('financeiro.fiscal.dados.ambiente'),
        valor: t(`financeiro.fiscal.ambiente.${c.ambiente}`),
      },
    ],
  }
})

const PARTES = ['clinica', 'servico', 'numeracao'] as const

/* ---------------------------------------------------------------------- emitir ao fechar */

const mudandoEmissao = ref(false)

async function mudarEmissao(ligada: boolean) {
  const atual = configuracao.value
  const corpo = atual ? corpoDaConfiguracao(atual, { emitirAoFechar: ligada }) : null
  if (!atual || !corpo || mudandoEmissao.value) return
  mudandoEmissao.value = true
  try {
    configuracao.value = await salvarConfiguracaoFiscal(corpo, parceiroQuery())
    toast.add({
      severity: 'success',
      summary: ligada
        ? t('financeiro.fiscal.emissao.ligadaAviso')
        : t('financeiro.fiscal.emissao.desligadaAviso'),
      life: 3000,
    })
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: lerErroDoFinanceiro(err, t('financeiro.fiscal.emissao.erro')).mensagem,
      life: 6000,
    })
  } finally {
    mudandoEmissao.value = false
  }
}
</script>

<template>
  <UiPagina
    class="tela-configuracao-fiscal"
    :resumo="t('financeiro.fiscal.resumoDaTela')"
    :carregando="carregando && !configuracao"
    :erro="erro && !configuracao ? erro : ''"
    @tentar-de-novo="carregar"
  >
    <div v-if="configuracao" class="cf">
      <!-- O que falta para emitir -->
      <section
        class="ui-folha ui-cartao"
        aria-labelledby="cf-situacao"
        :data-pronta="pronta || undefined"
        data-checklist
      >
        <header
          class="ui-cartao__cabeca"
          :class="pronta ? 'ui-cartao__cabeca--ok' : 'ui-cartao__cabeca--atencao'"
        >
          <span
            class="ui-ladrilho"
            :class="pronta ? 'ui-ladrilho--ok' : 'ui-ladrilho--atencao'"
            aria-hidden="true"
          >
            <i :class="pronta ? 'ph ph-check-circle' : 'ph ph-list-checks'" />
          </span>
          <span class="ui-cartao__titulos">
            <h2 id="cf-situacao" class="ui-cartao__titulo">
              {{ pronta ? t('financeiro.fiscal.pronta') : t('financeiro.fiscal.naoPronta') }}
            </h2>
            <p class="ui-cartao__descricao" data-falta>
              {{
                pronta
                  ? t(`financeiro.fiscal.ambienteDica.${configuracao.ambiente}`)
                  : t('financeiro.fiscal.falta.rotulo', { itens: textoDoQueFalta })
              }}
            </p>
          </span>
          <span
            class="ui-selo"
            :class="configuracao.ambiente === 'PRODUCAO' ? 'ui-selo--ok' : 'ui-selo--atencao'"
            data-ambiente
          >
            {{ t(`financeiro.fiscal.ambiente.${configuracao.ambiente}`) }}
          </span>
        </header>
        <UiPassos v-if="!pronta" :passos="passos" />
      </section>

      <!-- CNPJ com letras: salva, mas o emissor ainda não emite -->
      <p
        v-if="configuracao.avisos.includes('CNPJ_ALFANUMERICO_NAO_SUPORTADO')"
        class="cf__faixa"
        role="status"
        data-aviso-cnpj
      >
        <i class="ph ph-warning" aria-hidden="true" />
        <span>{{ t('financeiro.fiscal.avisos.CNPJ_ALFANUMERICO_NAO_SUPORTADO') }}</span>
      </p>

      <!-- Dados fiscais -->
      <section class="ui-folha ui-cartao cf__dados" aria-labelledby="cf-dados" data-dados>
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-invoice" /></span>
          <span class="ui-cartao__titulos">
            <h2 id="cf-dados" class="ui-cartao__titulo">
              {{ t('financeiro.fiscal.dados.titulo') }}
            </h2>
            <p class="ui-cartao__descricao">{{ t('financeiro.fiscal.dados.descricao') }}</p>
          </span>
        </header>

        <div v-if="!resumo" class="cf__vazio">
          <p class="eg__dica">{{ t('financeiro.fiscal.dados.vazio') }}</p>
          <Button
            type="button"
            size="small"
            icon="ph ph-pencil-simple"
            :label="t('financeiro.fiscal.checklist.dados.acao')"
            data-preencher
            @click="editar(0)"
          />
        </div>

        <div v-else class="cf__partes">
          <div v-for="(parte, indice) in PARTES" :key="parte" class="cf__parte" :data-parte="parte">
            <div class="cf__parte-cabeca">
              <h3 class="cf__parte-titulo">{{ t(`financeiro.fiscal.dados.passos.${parte}`) }}</h3>
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-pencil-simple"
                :label="t('financeiro.fiscal.editar')"
                :aria-label="
                  t('financeiro.fiscal.editarParte', {
                    parte: t(`financeiro.fiscal.dados.passos.${parte}`),
                  })
                "
                data-editar
                @click="editar(indice)"
              />
            </div>
            <dl class="cf__campos">
              <div v-for="campo in resumo[parte]" :key="campo.rotulo" class="cf__campo">
                <dt>{{ campo.rotulo }}</dt>
                <dd>{{ campo.valor || '—' }}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <!-- Token do emissor -->
      <TokenDoEmissor ref="token" :configuracao="configuracao" @mudou="carregar" />

      <!-- Emissão automática -->
      <section class="ui-folha ui-cartao" aria-labelledby="cf-emissao" data-emissao>
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-lightning" /></span>
          <span class="ui-cartao__titulos">
            <h2 id="cf-emissao" class="ui-cartao__titulo">
              {{ t('financeiro.fiscal.emissao.titulo') }}
            </h2>
            <p class="ui-cartao__descricao">{{ t('financeiro.fiscal.emissao.descricao') }}</p>
          </span>
        </header>
        <div class="eg__chave cf__emissao">
          <span class="cf__emissao-texto">
            <label class="eg__rotulo" for="cf-emitir">{{
              t('financeiro.fiscal.emissao.emitirAoFechar')
            }}</label>
            <span v-if="configuracao.emitirAoFechar" class="eg__dica" data-ligada-desde>
              {{
                configuracao.emitirAoFecharDesde
                  ? t('financeiro.fiscal.emissao.ligadaDesde', {
                      quando: rotulos.diaEHora(configuracao.emitirAoFecharDesde),
                    })
                  : t('financeiro.fiscal.emissao.ligada')
              }}
            </span>
            <span v-else-if="!configuracao.salva" class="eg__dica">
              {{ t('financeiro.fiscal.emissao.salveAntes') }}
            </span>
            <span v-else class="eg__dica">{{ t('financeiro.fiscal.emissao.desligada') }}</span>
          </span>
          <ToggleSwitch
            :model-value="configuracao.emitirAoFechar"
            input-id="cf-emitir"
            :disabled="!configuracao.salva || mudandoEmissao"
            data-emitir-ao-fechar
            @update:model-value="mudarEmissao"
          />
        </div>
      </section>
    </div>

    <div v-else-if="carregando" class="cf">
      <section class="ui-folha ui-cartao" aria-busy="true">
        <Skeleton width="14rem" height="1.1rem" />
        <Skeleton width="100%" height="5rem" />
      </section>
    </div>

    <DadosFiscaisGaveta
      v-model:visible="gavetaAberta"
      :configuracao="configuracao"
      :passo-inicial="passoDaGaveta"
      @salva="aoSalvar"
    />
  </UiPagina>
</template>

<style scoped>
.cf {
  display: grid;
  gap: 1rem;
}

.cf__faixa {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.75rem 1rem;
  border-radius: 0.9rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.925rem;
  font-weight: 600;
}

.cf__faixa i {
  margin-top: 2px;
  font-size: 1.1rem;
}

.cf__vazio {
  display: grid;
  gap: 0.6rem;
  justify-items: start;
}

.cf__partes {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem 1.5rem;
}

.cf__parte {
  display: grid;
  align-content: start;
  gap: 0.6rem;
  min-width: 0;
}

.cf__parte + .cf__parte {
  padding-inline-start: 1.5rem;
  border-inline-start: 1px solid var(--linha);
}

.cf__parte-cabeca {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.cf__parte-titulo {
  margin: 0;
  color: var(--tinta);
  font-size: 0.95rem;
  font-weight: 700;
}

.cf__campos {
  display: grid;
  gap: 0.55rem;
  margin: 0;
}

.cf__campo {
  display: grid;
  gap: 0.1rem;
  min-width: 0;
}

.cf__campo dt {
  color: var(--tinta-3, var(--tinta-2));
  font-size: 0.8rem;
  font-weight: 600;
}

.cf__campo dd {
  margin: 0;
  overflow-wrap: anywhere;
  color: var(--tinta);
  font-size: 0.925rem;
}

.cf__emissao-texto {
  display: grid;
  gap: 0.2rem;
}

.cf__dados {
  container-type: inline-size;
}

@container (max-width: 640px) {
  .cf__partes {
    grid-template-columns: minmax(0, 1fr);
  }

  .cf__parte + .cf__parte {
    padding-block-start: 1rem;
    padding-inline-start: 0;
    border-block-start: 1px solid var(--linha);
    border-inline-start: 0;
  }
}
</style>
