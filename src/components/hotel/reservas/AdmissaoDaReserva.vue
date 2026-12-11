<script setup lang="ts">
/**
 * A documentação da reserva (E7-02b, guia e7 29 e 30): um bloco por animal, com cada exigência,
 * a situação (em dia, vence durante, vencido, ausente, dispensado), o comprovante que conta (de
 * onde veio, quem registrou, até quando vale) e, quando o mais recente não conta, a dica com o
 * caminho: anexar o documento ou pedir a dispensa à gestão.
 *
 * "Vence durante" só avisa: quem barra é o check-in. A dispensa é por animal; a exigência que
 * bloqueia só a gestão dispensa (`estabelecimento.editar`), e o botão some para os outros. O
 * documento abre pela URL assinada, na hora (vale 15 minutos).
 *
 * O que o responsável mandou (B1, 10/12/2026): o último envio de cada exigência aparece na linha
 * dela. Em análise, com a prévia (a foto em miniatura, o PDF com o ícone), quem mandou e quando, e
 * os botões "Recusar" e "Aceitar"; recusado, uma linha discreta com o motivo. Aceitar e recusar
 * devolvem a reserva inteira, que entra na tela na hora. Só com `envioDoResponsavel` na resposta.
 */
import Button from 'primevue/button'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  envioDoItem,
  lerUrlDoEnvio,
  type EnvioParaConferir,
} from '@/service/parceiro/hotel-envios-service'
import {
  anularComprovante,
  dispensarExigencia,
  lerReserva,
  MOTIVO_MAX,
  MOTIVO_MIN,
  revogarDispensa,
  type ComprovanteDaAdmissao,
  type ItemDaAdmissao,
  type ReservaDetalhe,
} from '@/service/parceiro/hotel-reservas-service'
import { abrirAbaVazia, levarAoArquivo } from '@/utils/arquivo-assinado'

import AceitarEnvioGaveta from './AceitarEnvioGaveta.vue'
import ComprovanteGaveta from './ComprovanteGaveta.vue'
import MotivoGaveta from './MotivoGaveta.vue'
import RecusarEnvioGaveta from './RecusarEnvioGaveta.vue'
import { haQuanto } from './situacao-da-reserva'
import { TOM_DA_SITUACAO, useRotulosDasReservas } from './useRotulosDasReservas'
import '@/components/hotel/casa/casa.css'

const props = withDefaults(
  defineProps<{
    reserva: ReservaDetalhe
    podeMexer: boolean
    gestao: boolean
    /** O relógio da tela (o "há 2 h" do envio anda com ele). */
    agoraMs?: number
  }>(),
  { agoraMs: () => Date.now() },
)
const emit = defineEmits<{
  mudou: []
  /** A reserva inteira que a API devolveu (aceite e recusa do envio), com o aviso do que mudou. */
  atualizada: [reserva: ReservaDetalhe, texto: string]
}>()

const { t } = useI18n()
const rotulos = useRotulosDasReservas()
const { parceiroQuery } = useParceiroPortal()

const erro = ref('')
const nomeDe = computed(() => new Map(props.reserva.animais.map((a) => [a.pacienteId, a.nome])))
const semExigencias = computed(() => !props.reserva.admissao.some((a) => a.itens.length))

function comprovante(c: ComprovanteDaAdmissao) {
  return [
    t('reservasDoHotel.admissao.apresentado', { data: rotulos.dia(c.apresentadoEm) }),
    c.validoAte
      ? t('reservasDoHotel.admissao.valeAte', { data: rotulos.dia(c.validoAte) })
      : t('reservasDoHotel.admissao.naoVence'),
    t(`reservasDoHotel.admissao.origem.${c.origem}`),
    c.registradoPorNome ? t('reservasDoHotel.admissao.por', { nome: c.registradoPorNome }) : '',
    c.referencia ?? '',
  ]
    .filter(Boolean)
    .join(' · ')
}

function folga(item: ItemDaAdmissao) {
  if (item.situacao !== 'VENCE_DURANTE' || item.diasDeFolga === null) return ''
  const n = Math.abs(item.diasDeFolga)
  return t('reservasDoHotel.admissao.venceAntes', { n }, n)
}

/* ------------------------------------------------------------- o envio do responsável */

const emAnalise = (item: ItemDaAdmissao) => {
  const envio = envioDoItem(item)
  return envio?.status === 'EM_ANALISE' ? envio : null
}
const recusado = (item: ItemDaAdmissao) => {
  const envio = envioDoItem(item)
  return envio?.status === 'RECUSADO' ? envio : null
}

function sobreOEnvio(envio: EnvioParaConferir) {
  return [
    haQuanto(envio.enviadoEm, props.agoraMs, rotulos.intl()),
    t(`reservasDoHotel.envio.canal.${envio.canal}`),
    envio.enviadoPorNome,
    t('reservasDoHotel.envio.dataInformada', { data: rotulos.dia(envio.apresentadoEm) }),
  ]
    .filter(Boolean)
    .join(' · ')
}

function sobreARecusa(envio: EnvioParaConferir) {
  return t('reservasDoHotel.envio.recusadoEm', {
    data: rotulos.dia(envio.respondidoEm ?? envio.enviadoEm),
    motivo: envio.recusa ? t(`reservasDoHotel.envio.motivo.${envio.recusa.motivo}`) : '',
  })
}

/*
 * A miniatura da foto em análise: a URL assinada vem uma vez por envio, quando ele aparece. O PDF
 * fica com o ícone (a prévia dele seria um visualizador dentro da tela).
 */
const previas = reactive<Record<string, string>>({})
const fotosEmAnalise = computed(() =>
  props.reserva.admissao.flatMap((a) =>
    a.itens.flatMap((i) => {
      const envio = emAnalise(i)
      return envio && envio.documento.tipo === 'FOTO' ? [envio.id] : []
    }),
  ),
)
watch(
  () => fotosEmAnalise.value.join(','),
  () => {
    for (const id of fotosEmAnalise.value) {
      if (previas[id] !== undefined) continue
      previas[id] = ''
      lerUrlDoEnvio(id, parceiroQuery())
        .then(({ url }) => (previas[id] = url))
        .catch(() => undefined)
    }
  },
  { immediate: true },
)

/** O documento do envio abre em uma aba, com a URL pedida na hora do toque. */
async function abrirEnvio(envio: EnvioParaConferir) {
  const janela = abrirAbaVazia()
  try {
    const { url } = await lerUrlDoEnvio(envio.id, parceiroQuery())
    levarAoArquivo(janela, url)
  } catch (err) {
    janela?.close()
    erro.value = lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem
  }
}

const aceitarAberto = ref(false)
const recusarAberto = ref(false)
const conferindo = ref<{
  pacienteId: string
  item: ItemDaAdmissao
  envio: EnvioParaConferir
} | null>(null)

function aceitar(pacienteId: string, item: ItemDaAdmissao, envio: EnvioParaConferir) {
  conferindo.value = { pacienteId, item, envio }
  aceitarAberto.value = true
}

function recusar(pacienteId: string, item: ItemDaAdmissao, envio: EnvioParaConferir) {
  conferindo.value = { pacienteId, item, envio }
  recusarAberto.value = true
}

/* ------------------------------------------------------------------------------ ações */

const comprovanteAberto = ref(false)
const alvo = ref<{ pacienteId: string; item: ItemDaAdmissao } | null>(null)

function registrar(pacienteId: string, item: ItemDaAdmissao) {
  alvo.value = { pacienteId, item }
  comprovanteAberto.value = true
}

const anularAberto = ref(false)
const paraAnular = ref<string | null>(null)

function anular(c: ComprovanteDaAdmissao) {
  paraAnular.value = c.id
  anularAberto.value = true
}

const dispensaAberta = ref(false)

function dispensar(pacienteId: string, item: ItemDaAdmissao) {
  alvo.value = { pacienteId, item }
  dispensaAberta.value = true
}

const podeDispensar = (item: ItemDaAdmissao) => props.podeMexer && (!item.bloqueia || props.gestao)

const mexendo = ref<string | null>(null)
async function revogar(id: string) {
  erro.value = ''
  mexendo.value = id
  try {
    await revogarDispensa(id, parceiroQuery())
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem
  } finally {
    mexendo.value = null
    emit('mudou')
  }
}

/** A URL assinada dura 15 minutos: relê a reserva na hora do toque, com a aba já aberta. */
async function abrirDocumento(pacienteId: string, item: ItemDaAdmissao) {
  const janela = abrirAbaVazia()
  try {
    const nova = await lerReserva(props.reserva.id, parceiroQuery())
    const url = nova.admissao
      .find((a) => a.pacienteId === pacienteId)
      ?.itens.find((i) => i.kind === item.kind)?.comprovante?.documento?.url
    if (url) levarAoArquivo(janela, url)
    else janela?.close()
  } catch (err) {
    janela?.close()
    erro.value = lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem
  }
}

/*
 * O "agora" leva até a linha da exigência (o envio por conferir): a linha vem para o meio da tela,
 * acende por um instante e recebe o foco, para o teclado seguir dali.
 */
const destacada = ref<string | null>(null)
const idDaLinha = (pacienteId: string, kind: string) => `ad-${pacienteId}-${kind}`

async function irPara(pacienteId: string, kind: string) {
  const id = idDaLinha(pacienteId, kind)
  destacada.value = id
  await nextTick()
  const linha = document.getElementById(id)
  if (!linha) return
  const reduzido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  linha.scrollIntoView?.({ block: 'center', behavior: reduzido ? 'auto' : 'smooth' })
  linha.focus({ preventScroll: true })
  window.setTimeout(() => {
    if (destacada.value === id) destacada.value = null
  }, 1600)
}

defineExpose({ registrar, irPara })
</script>

<template>
  <section class="ui-folha ui-cartao" aria-labelledby="admissao-titulo">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-identification-card" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="admissao-titulo" class="ui-cartao__titulo">
          {{ t('reservasDoHotel.admissao.titulo') }}
        </h2>
        <p class="ui-cartao__descricao">{{ t('reservasDoHotel.admissao.descricao') }}</p>
      </span>
    </header>

    <div class="ad">
      <p v-if="erro" class="ca__erro" role="alert">{{ erro }}</p>

      <div v-if="semExigencias" class="ad__vazio">
        <span class="ui-ladrilho ui-ladrilho--p ui-ladrilho--ok" aria-hidden="true">
          <i class="ph ph-check-circle" />
        </span>
        <span class="ad__vazio-texto">
          <strong>{{ t('reservasDoHotel.admissao.semExigencias') }}</strong>
          <span>{{ t('reservasDoHotel.admissao.semExigenciasDica') }}</span>
        </span>
      </div>

      <template v-for="animal in reserva.admissao" :key="animal.pacienteId">
        <h3 v-if="animal.itens.length" class="ad__animal">
          {{ nomeDe.get(animal.pacienteId) }}
          <span class="ui-selo" :class="animal.liberada ? 'ui-selo--ok' : 'ui-selo--risco'">{{
            animal.liberada
              ? t('reservasDoHotel.admissao.liberada')
              : t('reservasDoHotel.admissao.travada')
          }}</span>
        </h3>
        <ul v-if="animal.itens.length" class="ui-lista">
          <li
            v-for="item in animal.itens"
            :id="idDaLinha(animal.pacienteId, item.kind)"
            :key="item.kind"
            class="ui-linha ad__item"
            :class="{
              'ad__item--destacada': destacada === idDaLinha(animal.pacienteId, item.kind),
            }"
            tabindex="-1"
          >
            <span class="ui-linha__texto">
              <span class="ca__nome">
                <strong class="ui-linha__titulo">{{ rotulos.exigencia(item.kind) }}</strong>
                <span
                  class="ui-selo"
                  :class="
                    TOM_DA_SITUACAO[item.situacao]
                      ? `ui-selo--${TOM_DA_SITUACAO[item.situacao]}`
                      : ''
                  "
                  >{{ rotulos.situacao(item.situacao) }}</span
                >
                <span v-if="!item.bloqueia" class="ui-linha__meta">{{
                  t('reservasDoHotel.admissao.soAvisa')
                }}</span>
              </span>
              <span v-if="item.comprovante" class="ui-linha__meta">{{
                comprovante(item.comprovante)
              }}</span>
              <span v-if="folga(item)" class="ui-linha__meta">{{ folga(item) }}</span>
              <span v-if="item.dica" class="ui-linha__meta ad__dica">
                <i class="ph ph-info" aria-hidden="true" />
                {{ t(`reservasDoHotel.admissao.dica.${item.dica}`) }}
              </span>
              <span v-if="item.naoConta" class="ui-linha__meta">{{
                t('reservasDoHotel.admissao.naoConta', { detalhe: comprovante(item.naoConta) })
              }}</span>
              <span v-if="item.dispensa" class="ui-linha__meta">{{
                t('reservasDoHotel.admissao.dispensada', {
                  nome: item.dispensa.autorizadaPorNome,
                  data: rotulos.dia(item.dispensa.autorizadaEm),
                  motivo: item.dispensa.motivo,
                })
              }}</span>
              <span v-if="!emAnalise(item) && recusado(item)" class="ui-linha__meta ad__recusa">
                <i class="ph ph-arrow-u-up-left" aria-hidden="true" />
                {{ sobreARecusa(recusado(item)!) }}
              </span>
            </span>
            <span class="ui-linha__fim ca__acoes">
              <Button
                v-if="item.comprovante?.temDocumento && item.comprovante.documento"
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-file"
                :aria-label="t('reservasDoHotel.admissao.verDocumento')"
                :title="t('reservasDoHotel.admissao.verDocumento')"
                @click="abrirDocumento(animal.pacienteId, item)"
              />
              <template v-if="podeMexer">
                <Button
                  v-if="
                    item.situacao !== 'OK' && item.situacao !== 'DISPENSADO' && !emAnalise(item)
                  "
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-file-arrow-up"
                  :label="t('reservasDoHotel.admissao.registrar')"
                  @click="registrar(animal.pacienteId, item)"
                />
                <Button
                  v-if="item.comprovante && item.comprovante.fonte === 'BALCAO'"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-prohibit"
                  :aria-label="t('reservasDoHotel.admissao.anular')"
                  :title="t('reservasDoHotel.admissao.anular')"
                  @click="anular(item.comprovante)"
                />
                <Button
                  v-if="item.dispensa && podeDispensar(item)"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  :label="t('reservasDoHotel.admissao.revogar')"
                  :loading="mexendo === item.dispensa.id"
                  @click="revogar(item.dispensa.id)"
                />
                <Button
                  v-else-if="
                    !item.dispensa &&
                    item.situacao !== 'OK' &&
                    !emAnalise(item) &&
                    podeDispensar(item)
                  "
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  :label="t('reservasDoHotel.admissao.dispensar')"
                  @click="dispensar(animal.pacienteId, item)"
                />
              </template>
            </span>

            <!-- O envio do responsável em análise: a prévia, quem mandou e as duas respostas. -->
            <div v-if="emAnalise(item)" class="ad__envio" data-envio-em-analise>
              <Button
                type="button"
                text
                class="ad__previa"
                :aria-label="t('reservasDoHotel.envio.abrir')"
                @click="abrirEnvio(emAnalise(item)!)"
              >
                <img
                  v-if="emAnalise(item)!.documento.tipo === 'FOTO' && previas[emAnalise(item)!.id]"
                  :src="previas[emAnalise(item)!.id]"
                  alt=""
                />
                <i
                  v-else
                  :class="
                    emAnalise(item)!.documento.tipo === 'PDF'
                      ? 'ph ph-file-pdf'
                      : 'ph ph-image-square'
                  "
                  aria-hidden="true"
                />
              </Button>
              <span class="ad__envio-texto">
                <span class="ad__envio-titulo">
                  <strong>{{ t('reservasDoHotel.envio.titulo') }}</strong>
                  <span class="ui-selo ui-selo--atencao">{{
                    t('reservasDoHotel.envio.emAnalise')
                  }}</span>
                </span>
                <span>{{ sobreOEnvio(emAnalise(item)!) }}</span>
                <span v-if="emAnalise(item)!.observacao" class="ad__envio-obs"
                  >“{{ emAnalise(item)!.observacao }}”</span
                >
              </span>
              <span class="ad__envio-acoes">
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-arrow-square-out"
                  :label="
                    emAnalise(item)!.documento.tipo === 'PDF'
                      ? t('reservasDoHotel.envio.abrirPdf')
                      : t('reservasDoHotel.envio.abrirFoto')
                  "
                  @click="abrirEnvio(emAnalise(item)!)"
                />
                <template v-if="podeMexer">
                  <Button
                    type="button"
                    size="small"
                    severity="secondary"
                    outlined
                    icon="ph ph-x"
                    :label="t('reservasDoHotel.envio.recusar')"
                    data-recusar-envio
                    @click="recusar(animal.pacienteId, item, emAnalise(item)!)"
                  />
                  <Button
                    type="button"
                    size="small"
                    icon="ph ph-check"
                    :label="t('reservasDoHotel.envio.aceitar')"
                    data-aceitar-envio
                    @click="aceitar(animal.pacienteId, item, emAnalise(item)!)"
                  />
                </template>
              </span>
            </div>
          </li>
        </ul>
      </template>
    </div>

    <ComprovanteGaveta
      v-model:visible="comprovanteAberto"
      :reserva-id="reserva.id"
      :paciente-id="alvo?.pacienteId ?? ''"
      :animal="alvo ? (nomeDe.get(alvo.pacienteId) ?? '') : ''"
      :item="alvo?.item ?? null"
      @registrado="emit('mudou')"
    />
    <AceitarEnvioGaveta
      v-model:visible="aceitarAberto"
      :envio="conferindo?.envio ?? null"
      :item="conferindo?.item ?? null"
      :animal="conferindo ? (nomeDe.get(conferindo.pacienteId) ?? '') : ''"
      :previa="conferindo ? (previas[conferindo.envio.id] ?? '') : ''"
      @aceito="(nova, texto) => emit('atualizada', nova, texto)"
      @ja-respondido="emit('mudou')"
    />
    <RecusarEnvioGaveta
      v-model:visible="recusarAberto"
      :envio="conferindo?.envio ?? null"
      :item="conferindo?.item ?? null"
      :animal="conferindo ? (nomeDe.get(conferindo.pacienteId) ?? '') : ''"
      @recusado="(nova, texto) => emit('atualizada', nova, texto)"
      @ja-respondido="emit('mudou')"
    />
    <MotivoGaveta
      v-model:visible="anularAberto"
      :titulo="t('reservasDoHotel.admissao.anularTitulo')"
      icone="ph ph-prohibit"
      :dica="t('reservasDoHotel.admissao.anularDica')"
      :rotulo="t('reservasDoHotel.admissao.motivo')"
      :confirmar="t('reservasDoHotel.admissao.anular')"
      :min="MOTIVO_MIN"
      :max="MOTIVO_MAX"
      :acao="(motivo) => anularComprovante(paraAnular!, motivo, parceiroQuery())"
      @feito="emit('mudou')"
    />
    <MotivoGaveta
      v-model:visible="dispensaAberta"
      :titulo="
        alvo
          ? t('reservasDoHotel.admissao.dispensarTitulo', {
              exigencia: rotulos.exigencia(alvo.item.kind),
              animal: nomeDe.get(alvo.pacienteId) ?? '',
            })
          : ''
      "
      icone="ph ph-seal-check"
      :dica="t('reservasDoHotel.admissao.dispensarDica')"
      :rotulo="t('reservasDoHotel.admissao.motivo')"
      :confirmar="t('reservasDoHotel.admissao.dispensar')"
      :acao="
        (motivo) =>
          dispensarExigencia(
            reserva.id,
            { kind: alvo!.item.kind, pacienteId: alvo!.pacienteId, motivo },
            parceiroQuery(),
          )
      "
      @feito="emit('mudou')"
    />
  </section>
</template>

<style scoped>
.ad {
  display: grid;
  gap: 2px;
}

.ad__vazio {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 10px 2px;
}

.ad__vazio-texto {
  display: grid;
  gap: 2px;
  color: var(--tinta-2);
  font-size: 13.5px;
  line-height: 1.45;
}

.ad__vazio-texto strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 650;
}

.ad__animal {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 12px 0 4px;
  padding-inline: 10px;
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 650;
}

.ad__dica i,
.ad__recusa i {
  margin-inline-end: 4px;
  vertical-align: -2px;
}

.ad__dica i {
  color: var(--atencao-tinta);
}

/* A linha leva o envio embaixo, de ponta a ponta. */
.ad__item {
  flex-wrap: wrap;
  transition: background-color 200ms ease-out;
}

.ad__item:focus-visible {
  outline: 2px solid var(--app-destaque, var(--musgo));
  outline-offset: -2px;
}

.ad__item--destacada {
  background: var(--app-toque, var(--superficie-2));
}

.ad__envio {
  display: flex;
  flex: 1 0 100%;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  padding: 12px;
  border-radius: 16px;
  background: var(--superficie-2);
}

.ad__previa.p-button {
  width: 64px;
  height: 64px;
  min-height: 64px;
  flex: none;
  justify-content: center;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--linha);
  border-radius: 12px;
  background: var(--superficie);
  color: var(--tinta-2);
  font-size: 28px;
}

.ad__previa img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.ad__envio-texto {
  display: grid;
  min-width: 14rem;
  flex: 1 1 0;
  gap: 3px;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.ad__envio-titulo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.ad__envio-titulo strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 650;
}

.ad__envio-obs {
  color: var(--tinta);
}

.ad__envio-acoes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

@media (prefers-reduced-motion: reduce) {
  .ad__item {
    transition: none;
  }
}
</style>
