<script setup lang="ts">
/**
 * Como os bichos estão, agora, e o remédio de hoje: o pé do painel do hotel, pela API.
 *
 * O painel responde "quem chega, quem está, quem sai, o que trava": tudo movimento. Este bloco
 * responde o que justifica um hotel de animais: **quem está estressado** e **que dose vence hoje**.
 * À esquerda a adaptação (estressado e em adaptação viram nome e acomodação; tranquilo vira só um
 * número); à direita as doses do dia em ordem de relógio, com a situação em palavra, e os cuidados
 * em aberto.
 *
 * A adaptação vem dos hóspedes e as doses vêm da prancheta do dia, a mesma que o canil executa:
 * ler de outro lugar seria arriscar o painel prometer uma dose e a prancheta cobrar outra.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { iniciais } from '@/components/cadastro/useRotulosDoCadastro'
import UiSecao from '@/components/ui/UiSecao.vue'
import PetAvatar from '@/features/hotel/components/base/PetAvatar.vue'
import type { Hospede } from '@/service/parceiro/hotel-estadia-service'
import type { Prancheta, TarefaDaPrancheta } from '@/service/parceiro/hotel-rotina-service'
import { ESPECIE_DO_AVATAR } from '@/utils/parceiro/acesso-na-lista'

import { cuidadosEmAberto, dosesDeHoje } from './painel-do-hotel'

const props = defineProps<{
  hospedes: Hospede[]
  prancheta: Prancheta | null
  /** O dia da casa (`AAAA-MM-DD`). */
  hoje: string
  /** A prancheta não carregou: o cartão das doses diz isso, em vez de "nenhuma dose". */
  pranchetaFalhou: boolean
}>()

const { t } = useI18n()

/** Os estados que ganham nome na tela, na ordem em que importam; tranquilo é contado no rodapé. */
const ESTADOS_DE_ATENCAO = ['ESTRESSADO', 'EM_ADAPTACAO'] as const

type EstadoDeAtencao = (typeof ESTADOS_DE_ATENCAO)[number]

/* A chave inteira dentro do `t()`: chave montada some do varredor de traduções e de plurais. */
function rotuloDoEstado(estado: EstadoDeAtencao, total: number) {
  return estado === 'ESTRESSADO'
    ? t('hotel.painel.bemEstar.estado.estressado', {}, total)
    : t('hotel.painel.bemEstar.estado.em-adaptacao', {}, total)
}

const adaptacao = computed(() =>
  ESTADOS_DE_ATENCAO.map((estado) => ({
    estado,
    hospedes: props.hospedes.filter((hospede) => hospede.adaptacao === estado),
  })).filter((grupo) => grupo.hospedes.length > 0),
)

const tranquilos = computed(
  () => props.hospedes.filter((hospede) => hospede.adaptacao === 'TRANQUILO').length,
)

const doses = computed(() => dosesDeHoje(props.prancheta, props.hoje))
const dosesPendentes = computed(
  () => doses.value.filter((tarefa) => tarefa.status === 'PENDENTE').length,
)
const cuidados = computed(() => cuidadosEmAberto(props.prancheta, props.hoje))

/** A foto de quem toma a dose: a prancheta não a traz, o hóspede traz. */
const porEstadia = computed(
  () => new Map(props.hospedes.map((hospede) => [hospede.hospedagemId, hospede])),
)

/** A situação em palavra e em tom. Feita é verde; atrasada, vermelha; na hora, âmbar. */
const TOM_DA_SITUACAO: Record<TarefaDaPrancheta['situacao'], string> = {
  FEITA: 'ui-selo--ok',
  ATRASADA: 'ui-selo--risco',
  NA_JANELA: 'ui-selo--atencao',
  FUTURA: 'ui-selo--contorno',
  RECUSADA: '',
  PULADA: '',
  SUSPENSA: '',
}

const especie = (valor: string) => ESPECIE_DO_AVATAR[valor] ?? null
const rotaDaEstadia = (hospedagemId: string) => `/hotel/hospedagem/${hospedagemId}`
</script>

<template>
  <UiSecao :titulo="t('hotel.painel.bemEstar.titulo')" icone="ph ph-heart">
    <div class="bem">
      <section class="assunto ui-folha" aria-labelledby="bem-adaptacao">
        <header class="assunto__cabeca">
          <span class="ui-ladrilho" aria-hidden="true">
            <i class="ph ph-smiley" />
          </span>
          <h3 id="bem-adaptacao" class="assunto__titulo">
            {{ t('hotel.painel.bemEstar.adaptacao') }}
          </h3>
        </header>

        <div class="assunto__corpo">
          <p v-if="adaptacao.length === 0" class="assunto__calmo">
            <i class="ph ph-smiley" aria-hidden="true" />
            {{ t('hotel.painel.bemEstar.todosTranquilos', { total: tranquilos }, tranquilos) }}
          </p>

          <template v-else>
            <div v-for="grupo in adaptacao" :key="grupo.estado" class="grupo">
              <p class="grupo__estado" :class="`grupo__estado--${grupo.estado}`">
                <span class="grupo__ponto" aria-hidden="true" />
                <strong class="ui-num">{{ grupo.hospedes.length }}</strong>
                {{ rotuloDoEstado(grupo.estado, grupo.hospedes.length) }}
              </p>

              <ul class="bichos">
                <li v-for="hospede in grupo.hospedes" :key="hospede.hospedagemId">
                  <RouterLink class="bicho" :to="rotaDaEstadia(hospede.hospedagemId)">
                    <PetAvatar
                      :nome="hospede.pacienteNome"
                      :iniciais="iniciais(hospede.pacienteNome)"
                      :especie="especie(hospede.especie)"
                      :foto-url="hospede.fotoUrl"
                      tamanho="sm"
                    />
                    <span class="bicho__nome">{{ hospede.pacienteNome }}</span>
                    <span class="bicho__onde">{{ hospede.acomodacaoNome }}</span>
                  </RouterLink>
                </li>
              </ul>
            </div>

            <p v-if="tranquilos > 0" class="assunto__rodape">
              <i class="ph ph-smiley" aria-hidden="true" />
              {{ t('hotel.painel.bemEstar.demaisTranquilos', { total: tranquilos }, tranquilos) }}
            </p>
          </template>
        </div>
      </section>

      <!--
        Medicação e cuidado dividem o cartão da direita porque nascem da mesma fonte (a prancheta do
        dia) e se leem do mesmo jeito: hora, quem, o quê, e a situação.
      -->
      <section class="assunto ui-folha" aria-labelledby="bem-medicacao">
        <header class="assunto__cabeca">
          <span class="ui-ladrilho" aria-hidden="true">
            <i class="ph ph-pill" />
          </span>
          <h3 id="bem-medicacao" class="assunto__titulo">
            {{ t('hotel.painel.bemEstar.medicacao') }}
          </h3>
          <span v-if="doses.length" class="assunto__contagem">
            {{
              t('hotel.painel.bemEstar.dosesPendentes', { total: dosesPendentes }, dosesPendentes)
            }}
          </span>
        </header>

        <ul v-if="doses.length" class="doses">
          <li v-for="tarefa in doses" :key="tarefa.id">
            <RouterLink
              class="dose"
              :class="{ 'dose--feita': tarefa.situacao === 'FEITA' }"
              :to="rotaDaEstadia(tarefa.hospedagemId)"
            >
              <span class="ui-hora dose__hora">{{ tarefa.hora }}</span>
              <PetAvatar
                :nome="tarefa.pacienteNome"
                :iniciais="iniciais(tarefa.pacienteNome)"
                :especie="especie(tarefa.especie)"
                :foto-url="porEstadia.get(tarefa.hospedagemId)?.fotoUrl ?? null"
                tamanho="sm"
              />
              <span class="dose__texto">
                <strong>{{ tarefa.pacienteNome }}</strong>
                <span>{{ tarefa.descricao }}</span>
              </span>
              <span class="ui-selo" :class="TOM_DA_SITUACAO[tarefa.situacao]">
                {{ t(`rotinaDoHotel.situacao.${tarefa.situacao}`) }}
              </span>
            </RouterLink>
          </li>
        </ul>
        <p v-else class="assunto__calmo assunto__calmo--lista">
          <template v-if="pranchetaFalhou">{{ t('painelDoHotel.naoCarregou') }}</template>
          <template v-else>{{ t('hotel.hoje.bemEstar.semMedicacao') }}</template>
        </p>

        <template v-if="cuidados.length > 0">
          <h4 class="assunto__subtitulo">
            {{ t('hotel.painel.bemEstar.cuidados') }}
          </h4>

          <ul class="doses">
            <li v-for="tarefa in cuidados" :key="tarefa.id">
              <RouterLink class="dose" :to="rotaDaEstadia(tarefa.hospedagemId)">
                <span class="ui-hora dose__hora">{{ tarefa.hora }}</span>
                <PetAvatar
                  :nome="tarefa.pacienteNome"
                  :iniciais="iniciais(tarefa.pacienteNome)"
                  :especie="especie(tarefa.especie)"
                  :foto-url="porEstadia.get(tarefa.hospedagemId)?.fotoUrl ?? null"
                  tamanho="sm"
                />
                <span class="dose__texto">
                  <strong>{{ tarefa.pacienteNome }}</strong>
                  <span>{{ tarefa.descricao }}</span>
                </span>
                <span class="ui-selo" :class="TOM_DA_SITUACAO[tarefa.situacao]">
                  {{ t(`rotinaDoHotel.situacao.${tarefa.situacao}`) }}
                </span>
              </RouterLink>
            </li>
          </ul>
        </template>
      </section>
    </div>
  </UiSecao>
</template>

<style scoped>
/*
 * Dois cartões lado a lado, cada um com o cabeçalho do assunto: como os bichos estão, e o que a
 * prancheta pede de remédio e cuidado hoje.
 */
.bem {
  display: grid;
  align-items: start;
  gap: 20px;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));
}

.assunto {
  display: flex;
  min-width: 0;
  flex-direction: column;
}

.assunto__cabeca {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 18px 24px 16px;
  border-bottom: 1px solid var(--linha-suave);
}

.assunto__titulo {
  flex: 1;
  margin: 0;
  color: var(--tinta);
  font-size: 15.5px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.assunto__corpo {
  display: grid;
  gap: 16px;
  padding: 16px 24px 20px;
}

.assunto__contagem {
  color: var(--tinta-2);
  font-size: 13px;
  font-weight: 500;
}

.assunto__subtitulo {
  margin: 0;
  padding: 14px 24px 6px;
  border-top: 1px solid var(--linha-suave);
  color: var(--tinta-2);
  font-size: 13.5px;
  font-weight: 600;
}

.assunto__rodape,
.assunto__calmo {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.assunto__rodape i,
.assunto__calmo i {
  color: var(--ok-tinta);
  font-size: 18px;
}

.assunto__calmo--lista {
  padding: 20px;
}

.grupo {
  display: grid;
  gap: 10px;
}

.grupo__estado {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-size: 13.5px;
  font-weight: 600;
}

/* O ponto carrega o estado; a palavra ao lado diz qual. */
.grupo__ponto {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 0 3px color-mix(in oklab, currentColor 16%, transparent);
}

.grupo__estado--ESTRESSADO {
  color: var(--risco-tinta);
}

.grupo__estado--EM_ADAPTACAO {
  color: var(--atencao-tinta);
}

.bichos {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.bicho {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 5px 14px 5px 6px;
  border: 1px solid var(--linha);
  border-radius: 999px;
  background: var(--superficie);
  box-shadow: var(--sombra-xs);
  color: var(--tinta);
  text-decoration: none;
  transition:
    background-color var(--pj-tempo-curto) ease,
    border-color var(--pj-tempo-curto) ease;
}

.bicho:hover {
  border-color: var(--linha-media);
  background: var(--superficie-2);
}

.bicho:focus-visible {
  outline: 2px solid var(--pj-lugar, var(--hotel));
  outline-offset: 2px;
}

.bicho__nome {
  font-size: 14px;
  font-weight: 600;
}

.bicho__onde {
  color: var(--tinta-2);
  font-size: 13px;
}

.doses {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.doses > li + li {
  border-top: 1px solid var(--linha-suave);
}

.dose {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 60px;
  padding: 8px 20px;
  color: var(--tinta);
  text-decoration: none;
  transition: background-color var(--pj-tempo-curto) ease;
}

.doses:last-child > li:last-child .dose {
  border-radius: 0 0 calc(var(--raio-cartao) - 1px) calc(var(--raio-cartao) - 1px);
}

.dose:hover {
  background: var(--superficie-2);
}

.dose:focus-visible {
  outline: 2px solid var(--pj-lugar, var(--hotel));
  outline-offset: -2px;
}

.dose__hora {
  width: 44px;
  flex: none;
}

.dose__texto {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: 1px;
}

.dose__texto strong {
  font-size: 14px;
  font-weight: 600;
}

.dose__texto span {
  overflow: hidden;
  color: var(--tinta-2);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* A dose que já saiu do caminho perde o peso: às 14h o olho procura a próxima, não relê a das 8h. */
.dose--feita .dose__hora,
.dose--feita .dose__texto strong {
  color: var(--tinta-2);
  font-weight: 500;
}

@media (prefers-reduced-motion: reduce) {
  .bicho,
  .dose {
    transition: none;
  }
}
</style>
