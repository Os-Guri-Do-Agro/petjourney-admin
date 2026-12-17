import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import type {
  ContagemDePendencia,
  TomDePendencia,
} from '@/features/clinico/composables/useClinicoPendencias'
import { CAMINHO_DO_ASSISTENTE, itemDoMenuDoAssistente } from '@/components/onboarding/passos'
import { useAcessoAosModulos } from '@/composables/useAcessoAosModulos'
import { usePendenciasDoPortal } from '@/composables/usePendenciasDoPortal'
import { useParceiroStore } from '@/stores/parceiro'

export type AppNavigationItem = {
  label: string
  to: string
  icon: string
  /** Item visível, mas bloqueado com teaser (ex.: cupom em desenvolvimento). */
  comingSoon?: boolean
  /** Cadastro suspenso: item visível com cadeado; a tela destino mostra o gate. */
  locked?: boolean
  /**
   * Quanto trabalho está parado atrás deste link.
   *
   * Só conta o que **alguém precisa fazer** — nunca volume de rotina. Zero não vira selo: um
   * "0" ao lado de cada tela é ruído que ensina a não olhar para a coluna.
   */
  badge?: number
  /** Gravidade do selo, na mesma escada de tom do módulo clínico. */
  badgeTom?: 'neutro' | 'atencao' | 'risco'
  /** O que o número quer dizer, para quem passa o mouse e para o leitor de tela. */
  badgeTitulo?: string
}

/**
 * Um bloco de telas dentro de uma seção, com rótulo próprio.
 *
 * Existe por causa da seção **Clínica**, que tem dez destinos. Dez links seguidos, sem hierarquia
 * nenhuma, obrigam quem chega a ler os dez para descobrir qual responde à pergunta do momento —
 * e foi essa lista plana que produziu a reclamação de "fluxo confuso". Os blocos não tiram nem
 * escondem nada: dão à lista a mesma ordem que a cabeça de quem opera já usa — o que é **agora**,
 * o que está **em curso**, o que **ficou para trás** e o que se olha **depois**.
 */
export type AppNavigationBloco = {
  id: string
  label: string
  items: AppNavigationItem[]
}

export type AppNavigationGroup = {
  id: string
  label: string
  items: AppNavigationItem[]
  /** Subdivisão rotulada de `items`. Quando ausente, a lista é plana como sempre foi. */
  blocos?: AppNavigationBloco[]
}

export type AppNavigationSection = {
  id: string
  label: string
  icon: string
  items: AppNavigationItem[]
  blocos?: AppNavigationBloco[]
}

/**
 * Rotas do hotel, agrupadas pela pergunta que respondem.
 *
 * Os três blocos nasceram com o módulo, e não depois de alguém reclamar — é a lição que o menu
 * clínico aprendeu caro (ver `docs/clinico/08-orientacao-do-fluxo.md`): uma lista plana de nove
 * destinos obriga quem chega a ler os nove para descobrir qual responde à pergunta do momento.
 *
 * 1. **Hoje** — o que acontece agora e onde cabe mais alguém.
 * 2. **Hospedagem** — o que está vendido e quem está na casa.
 * 3. **A casa** — como o hotel é configurado, e como ele foi.
 */
const HOTEL_BLOCKS: readonly BlocoDeModulo[] = [
  /*
   * O ensino não é um destino do menu: é o botão "Como usar" dentro de cada tela.
   *
   * Existiu aqui uma tela "Como funciona", primeira da lista, que explicava o fluxo inteiro num
   * lugar só. Saiu porque ensinava longe do que ensinava — quem lia "a coluna de documentação é
   * ordenável" ainda não tinha visto coluna nenhuma. Agora cada tela tem o próprio tutorial, e a
   * frase aparece apontando para o objeto de que fala.
   */
  {
    id: 'hotel-vender',
    key: 'hotel.navegacao.vender',
    rotas: [
      /* As reservas antes do mapa (10/12/2026): a lista é o que o balcão abre o dia todo. */
      { key: 'hotel.reservas.titulo', to: '/hotel/reservas', icon: 'ph ph-calendar-blank' },
      { key: 'hotel.mapa.titulo', to: '/hotel/mapa', icon: 'ph ph-squares-four' },
      /* O pedido do app e do link é venda esperando o balcão dizer sim: mora junto da reserva. */
      { key: 'hotel.pedidos.titulo', to: '/hotel/pedidos', icon: 'ph ph-calendar-plus' },
    ],
  },
  {
    /* Receber, cuidar e entregar acontecem no mesmo dia e pelas mesmas mãos: um bloco só. */
    id: 'hotel-dia',
    key: 'hotel.navegacao.dia',
    rotas: [
      /* Os hóspedes antes da rotina (10/12/2026): o dia começa por quem está na casa. */
      { key: 'hotel.hospedes.titulo', to: '/hotel/hospedes', icon: 'ph ph-heart' },
      { key: 'hotel.rotina.titulo', to: '/hotel/rotina', icon: 'ph ph-list-checks' },
      { key: 'hotel.painel.titulo', to: '/hotel/painel', icon: 'ph ph-sun' },
    ],
  },
  {
    id: 'hotel-casa',
    key: 'hotel.navegacao.casa',
    rotas: [
      { key: 'hotel.acomodacoes.titulo', to: '/hotel/acomodacoes', icon: 'ph ph-building' },
      /*
       * Fica ao lado de Acomodações porque é a mesma classe de trabalho: configuração que se abre
       * no dia da mudança, e não um painel que se consulta todo dia. A rota é `rotina-padrao` e
       * não `rotinas` — `/hotel/rotina` já é a prancheta do turno, e "Rotina" ao lado de "Rotinas"
       * no menu é a armadilha que `rotas-do-hotel.spec.ts` existe para evitar do lado do código.
       */
      { key: 'hotel.rotinaPadrao.titulo', to: '/hotel/rotina-padrao', icon: 'ph ph-timer' },
      { key: 'hotel.resumo.titulo', to: '/hotel/resumo', icon: 'ph ph-chart-bar' },
    ],
  },
]

/**
 * Seção de destino quando a rota atual não pertence a nenhuma — hoje só a visão geral.
 *
 * O menu tinha uma seção "Início" cujo painel repetia **todas** as outras: doze links existiam
 * em dois lugares, e o trilho prometia seções que a primeira seção desfazia. A visão geral virou
 * um link direto no topo do trilho.
 *
 * A página `/inicio` também deixou de ser inventário de telas: a grade de atalhos repetia o painel
 * que está aberto ao lado dela. Ela agora responde o que o menu não sabe — quanto a parceria
 * rendeu e o que está parado em cada módulo.
 */
export const OVERVIEW_SECTION_ID = 'overview'

/**
 * Rotas do módulo clínico, agrupadas pela pergunta que respondem.
 *
 * Os rótulos vêm dos catálogos; nada fixo em português aqui.
 *
 * A lista era plana e tinha dez itens em ordem de construção — Meu dia, Resumo, Agenda,
 * Prontuários, Fila, Internação, Faltas, Vacinas, Atividades. Ordem de construção não é ordem de
 * uso: o Resumo, que se olha na segunda de manhã uma vez por semana, ficava em segundo lugar,
 * acima da Agenda; e a Fila aparecia depois dos Prontuários, embora as duas coisas aconteçam em
 * momentos opostos do dia.
 *
 * Os quatro blocos abaixo são as quatro perguntas, na ordem em que a clínica as faz:
 *
 * 1. **Agora** — o que está acontecendo neste minuto e onde cabe mais alguém.
 * 2. **Em curso** — o trabalho aberto que atravessa o dia: prontuário sem fecho, animal internado.
 * 3. **Pendências** — o que ficou para trás e envelhece calado.
 * 4. **Análise** — o que só faz sentido olhar depois que o dia acabou.
 *
 * Nada saiu da lista. O que mudou é que ela deixou de exigir que se leia inteira.
 */
/** Um destino de menu de um módulo. Compartilhado entre a clínica e o hotel. */
type RotaDeModulo = {
  key: string
  to: string
  icon: string
  /** Só para quem não abre esta outra tela (a recepção vê as vagas; quem lê o mapa, o mapa). */
  seNaoAbrir?: string
}

type BlocoDeModulo = { id: string; key: string; rotas: readonly RotaDeModulo[] }

const CLINICAL_BLOCKS: readonly BlocoDeModulo[] = [
  {
    id: 'agora',
    key: 'clinico.navegacao.agora',
    rotas: [
      { key: 'clinico.meuDia.titulo', to: '/clinica/meu-dia', icon: 'ph ph-sun' },
      { key: 'clinico.agenda.titulo', to: '/clinica/agenda', icon: 'ph ph-calendar-blank' },
      /*
       * Logo depois da agenda: o pedido do app e do link é horário esperando alguém da recepção
       * dizer sim — trabalho de agora, com prazo prometido a quem pediu.
       */
      {
        key: 'clinico.pedidos.titulo',
        to: '/clinica/pedidos',
        icon: 'ph ph-calendar-plus',
      },
      { key: 'clinico.fila.titulo', to: '/clinica/fila', icon: 'ph ph-hourglass' },
      /* Os retornos dos planos de acompanhamento sem horário (PJ-JX6DQV): a recepção marca daqui. */
      { key: 'planoCronico.aAgendar.titulo', to: '/clinica/planos-a-agendar', icon: 'ph ph-path' },
    ],
  },
  {
    /*
     * Internação vem logo depois do prontuário porque é a mesma pergunta com outro relógio: o
     * prontuário é o trabalho de vinte minutos, a internação é o de três dias. As duas são
     * trabalho **aberto**, e nenhuma delas cabe na agenda.
     */
    id: 'em-curso',
    key: 'clinico.navegacao.emCurso',
    rotas: [
      {
        key: 'clinico.atendimentos.titulo',
        to: '/clinica/atendimentos',
        icon: 'ph ph-note-pencil',
      },
      { key: 'clinico.internacao.titulo', to: '/clinica/internacao', icon: 'ph ph-building' },
      /*
       * O checklist do plantão (E5-02): o que dar agora, de todos os internados. Só se chegava a ele
       * por um link pequeno dentro do mapa; agora é aba do destino Internação (`espacos.ts`).
       */
      {
        key: 'espacos.abas.plantao',
        to: '/clinica/internacao/plantao',
        icon: 'ph ph-list-checks',
      },
      /* O boletim a ligar ou a enviar (E5-03): a recepção liga e envia; o selo é o contador. */
      {
        key: 'internacao.boletim.fila',
        to: '/clinica/internacao/boletins-pendentes',
        icon: 'ph ph-phone',
      },
      /* A recepção não lê o mapa: "tem vaga?" pelas contagens (E5-01). */
      {
        key: 'internacao.vagas.titulo',
        to: '/clinica/internacao/vagas',
        icon: 'ph ph-bed',
        seNaoAbrir: '/clinica/internacao',
      },
    ],
  },
  {
    id: 'pendencias',
    key: 'clinico.navegacao.pendencias',
    rotas: [
      { key: 'clinico.atividades.titulo', to: '/clinica/atividades', icon: 'ph ph-list-bullets' },
      { key: 'clinico.faltas.titulo', to: '/clinica/faltas', icon: 'ph ph-user-minus' },
      /* O retorno que o veterinário indicou e ninguém marcou (E4-01): a recepção liga e marca. */
      {
        key: 'atendimento.retornos.titulo',
        to: '/clinica/retornos-pendentes',
        icon: 'ph ph-clock-counter-clockwise',
      },
      /* Vacinas fica no menu clínico, não em Pets: é fila de trabalho da recepção, não cadastro. */
      { key: 'clinico.vacinas.titulo', to: '/clinica/vacinas', icon: 'ph ph-shield' },
      /*
       * Logo abaixo de Vacinas: é a geladeira das mesmas vacinas, e o selo é o que falta comprar —
       * pendência de verdade, que cancela a consulta que a lista de chamada trouxe de volta.
       */
      { key: 'clinico.estoque.titulo', to: '/clinica/estoque', icon: 'ph ph-package' },
      /* Pelo mesmo motivo: é onde mora o alerta de adesão — para quem a clínica precisa ligar. */
      {
        key: 'clinico.adesao.titulo',
        to: '/clinica/tratamentos',
        icon: 'ph ph-calendar-check',
      },
    ],
  },
  {
    id: 'analise',
    key: 'clinico.navegacao.analise',
    rotas: [{ key: 'clinico.resumo.titulo', to: '/clinica/resumo', icon: 'ph ph-chart-bar' }],
  },
  /* Salas, tipos de atendimento, bloqueios e política da agenda (E3-01). */
  {
    id: 'configuracao',
    key: 'agenda.config.titulo',
    rotas: [
      {
        key: 'agenda.config.titulo',
        to: '/clinica/configuracao',
        icon: 'ph ph-sliders-horizontal',
      },
      /* Os modelos de plano de acompanhamento (PJ-VQD00P): os da clínica e os seus. */
      { key: 'planoCronico.menu.modelos', to: '/clinica/planos-modelo', icon: 'ph ph-path' },
      { key: 'planoCronico.menu.meus', to: '/clinica/meus-planos-modelo', icon: 'ph ph-path' },
      /* Os kits de prescrição (PJ-4F5HPF): os da clínica e os seus. */
      { key: 'kits.menu.daClinica', to: '/clinica/kits', icon: 'ph ph-first-aid-kit' },
      { key: 'kits.menu.meus', to: '/clinica/meus-kits', icon: 'ph ph-first-aid-kit' },
      /* Os modelos de prontuário: os da clínica (PJ-3W5DE8) e os seus (PJ-R83N8I). */
      {
        key: 'modelosProntuario.menu.daClinica',
        to: '/clinica/modelos-de-prontuario',
        icon: 'ph ph-note-pencil',
      },
      {
        key: 'modelosProntuario.menu.meus',
        to: '/clinica/meus-modelos-de-prontuario',
        icon: 'ph ph-note-pencil',
      },
    ],
  },
]

/*
 * O dinheiro da casa: caixa, financeiro, repasses, recebíveis e notas fiscais. As rotas moram em
 * `/clinica/...` porque nasceram com a Clínica (financeiro de dezembro de 2026), mas abrem com a
 * Clínica ou o Hotel (`QUALQUER` em `rotas-dos-modulos.ts`): são da casa, não do módulo clínico.
 * Desde 14/12/2026 (pedido do Luís: "se o financeiro não for vinculado à clínica, não tem por que
 * pôr nele") elas formam o espaço Financeiro, e a casa só de Hotel deixou de ver uma Clínica feita
 * só delas.
 */
const FINANCE_BLOCKS: readonly BlocoDeModulo[] = [
  /*
   * O caixa do balcão pela API (financeiro de dezembro de 2026): o que a recepção abre todo dia.
   * Aparece com `caixa.operar` (recepção, financeiro, gestão e dono), na Clínica ou no Hotel.
   */
  {
    id: 'caixa',
    key: 'espacos.financeiro.caixa',
    rotas: [
      { key: 'espacos.abas.contasDoCaixa', to: '/clinica/caixa', icon: 'ph ph-receipt' },
      { key: 'espacos.abas.meuCaixa', to: '/clinica/caixa/sessao', icon: 'ph ph-cash-register' },
      { key: 'espacos.abas.aReceber', to: '/clinica/caixa/a-receber', icon: 'ph ph-calendar-dots' },
      { key: 'espacos.abas.pix', to: '/clinica/caixa/pix', icon: 'ph ph-pix-logo' },
      { key: 'espacos.abas.precos', to: '/clinica/caixa/precos', icon: 'ph ph-tag' },
      {
        key: 'espacos.abas.precosDoAtendimento',
        to: '/clinica/caixa/precos-do-atendimento',
        icon: 'ph ph-link-simple',
      },
    ],
  },
  /*
   * A gestão do dinheiro pela API (financeiro de dezembro de 2026): o caixa e o banco, e depois o
   * resumo, as contas a pagar e os relatórios. Com `financeiro.ler` (financeiro e dono). O protótipo
   * de 18/11/2026 (`features/financeiro`) saiu do menu: abre só por endereço, fora da produção.
   */
  {
    id: 'financeiro',
    key: 'espacos.financeiro.financeiro',
    rotas: [
      {
        key: 'espacos.abas.resumoDoDia',
        to: '/clinica/financeiro/resumo',
        icon: 'ph ph-chart-line-up',
      },
      {
        key: 'espacos.abas.aPagar',
        to: '/clinica/financeiro/a-pagar',
        icon: 'ph ph-receipt',
      },
      {
        key: 'espacos.abas.recorrentes',
        to: '/clinica/financeiro/recorrentes',
        icon: 'ph ph-repeat',
      },
      {
        key: 'espacos.abas.caixaEBanco',
        to: '/clinica/financeiro/caixa-e-banco',
        icon: 'ph ph-bank',
      },
      {
        key: 'espacos.abas.sessoesDeCaixa',
        to: '/clinica/financeiro/sessoes-de-caixa',
        icon: 'ph ph-cash-register',
      },
      {
        key: 'espacos.abas.fornecedores',
        to: '/clinica/financeiro/fornecedores',
        icon: 'ph ph-truck',
      },
      {
        key: 'espacos.abas.relatoriosDoFinanceiro',
        to: '/clinica/financeiro/relatorios',
        icon: 'ph ph-chart-bar',
      },
    ],
  },
  /* O repasse por profissional pela API: as regras de participação (financeiro.ler). */
  {
    id: 'repasses',
    key: 'espacos.financeiro.repasses',
    rotas: [
      {
        key: 'espacos.abas.fechamentosDeRepasse',
        to: '/clinica/repasses',
        icon: 'ph ph-handshake',
      },
      {
        key: 'espacos.abas.regrasDeRepasse',
        to: '/clinica/repasses/regras',
        icon: 'ph ph-handshake',
      },
      /* A própria participação (repasse.proprio): quem atende, a gestão e o dono. */
      {
        key: 'espacos.abas.meuRepasse',
        to: '/clinica/repasses/meu',
        icon: 'ph ph-wallet',
      },
    ],
  },
  /* O dinheiro do cartão e do convênio: a agenda e a conciliação (financeiro.ler). */
  {
    id: 'recebiveis',
    key: 'espacos.financeiro.recebiveis',
    rotas: [
      {
        key: 'espacos.abas.agendaDeRecebiveis',
        to: '/clinica/recebiveis',
        icon: 'ph ph-credit-card',
      },
      {
        key: 'espacos.abas.conciliacao',
        to: '/clinica/recebiveis/conciliacao',
        icon: 'ph ph-bank',
      },
    ],
  },
  /* A nota fiscal de serviço: as notas emitidas e a configuração fiscal (fiscal.emitir). */
  {
    id: 'notas-fiscais',
    key: 'espacos.financeiro.notasFiscais',
    rotas: [
      {
        key: 'espacos.abas.notasEmitidas',
        to: '/clinica/notas-fiscais',
        icon: 'ph ph-invoice',
      },
      {
        key: 'espacos.abas.configuracaoFiscal',
        to: '/clinica/notas-fiscais/configuracao',
        icon: 'ph ph-invoice',
      },
    ],
  },
]

/**
 * O começo do caminho de cada tela do dinheiro (`/clinica/caixa`, `/clinica/financeiro`...), tirado
 * dos próprios blocos: tela nova num bloco do Financeiro já marca o trilho e a cor certos.
 */
const PREFIXOS_DO_FINANCEIRO = [
  ...new Set(
    FINANCE_BLOCKS.flatMap((bloco) =>
      bloco.rotas.map((rota) => rota.to.split('/').slice(0, 3).join('/')),
    ),
  ),
]

/** Se o caminho é de uma tela do dinheiro da casa (o espaço Financeiro). */
export function ehRotaDoFinanceiro(caminho: string) {
  return PREFIXOS_DO_FINANCEIRO.some(
    (prefixo) => caminho === prefixo || caminho.startsWith(`${prefixo}/`),
  )
}

const PATIENT_ROUTES = [
  { key: 'clinico.pacientes.titulo', to: '/clinica/pacientes', icon: 'ph ph-users' },
  /* Os pedidos de correção do cadastro que os responsáveis mandam pelo app (E2-02). */
  { key: 'cadastro.correcoes.titulo', to: '/clinica/correcoes', icon: 'ph ph-pencil-line' },
  { key: 'clinico.bulario.titulo', to: '/clinica/bulario', icon: 'ph ph-book-open' },
  /* O histórico liberado pelo responsável (doc 19): protótipo sem API, não abre (`integrada: false`). */
  {
    key: 'clinico.historicoLiberado.titulo',
    to: '/clinica/historico-liberado',
    icon: 'ph ph-share-network',
  },
  /* A fila dos pedidos de exame (PJ-P5V8I0): o selo dos coletados sem resultado mora aqui. */
  { key: 'exames.titulo', to: '/clinica/exames', icon: 'ph ph-flask' },
  /* Os orçamentos do tratamento (PJ-4DSDCA): nascem na ficha; aqui, os da clínica toda. */
  { key: 'orcamento.menu', to: '/clinica/orcamentos', icon: 'ph ph-receipt' },
  /* Os documentos da clínica toda (N35): o selo dos termos esperando aceite mora aqui. */
  { key: 'documentos.titulo', to: '/clinica/documentos', icon: 'ph ph-files' },
  /* Os pedidos de cópia do prontuário (E4-06c): só existem pela API (`copia.gerir`). */
  {
    key: 'copias.titulo',
    to: '/clinica/copias-do-prontuario',
    icon: 'ph ph-copy',
  },
] as const satisfies readonly RotaDeModulo[]

/**
 * O módulo ONG (PJ-TJ07TW): os animais sob cuidado, as entregas e o perfil da ONG. Aparece com o
 * módulo ONG lendo (`GET /parceiro/portal/modulos`), que vem ligado com a categoria ONG.
 */
const ONG_ROUTES = [
  { key: 'espacos.ong.animais', to: '/ong/animais', icon: 'ph ph-paw-print' },
  { key: 'espacos.ong.entregas', to: '/ong/entregas', icon: 'ph ph-hand-heart' },
  { key: 'espacos.ong.perfil', to: '/ong/perfil', icon: 'ph ph-identification-card' },
] as const satisfies readonly RotaDeModulo[]

export function useAppNavigation() {
  const { t, te, locale } = useI18n()
  const parceiroStore = useParceiroStore()

  /**
   * Quem vê cada tela da Clínica e do Hotel: o módulo ligado no servidor, a permissão da conta e a
   * tela já integrada à API (`navegacao/rotas-dos-modulos.ts`). Uma casa pode ter os dois módulos,
   * um só, ou nenhum: os portões são independentes.
   */
  const { acesso, podeAbrir } = useAcessoAosModulos()

  /** Os blocos de um módulo só com os destinos que esta conta abre; bloco vazio sai. */
  function blocosVisiveis(blocos: readonly BlocoDeModulo[]): AppNavigationBloco[] {
    return blocos
      .map((bloco) => ({
        id: bloco.id,
        label: t(bloco.key),
        items: bloco.rotas
          .filter((rota) => podeAbrir(rota.to) && !(rota.seNaoAbrir && podeAbrir(rota.seNaoAbrir)))
          .map(decorarRota),
      }))
      .filter((bloco) => bloco.items.length > 0)
  }

  const hotelBlocos = computed<AppNavigationBloco[]>(() => {
    void locale.value

    return blocosVisiveis(HOTEL_BLOCKS)
  })

  /*
   * Se o módulo aparece decide-se pelas rotas, e não pelos itens já decorados: os itens levam os
   * selos, os selos vêm das pendências, e as pendências perguntam se o módulo aparece.
   *
   * A Clínica só existe com o módulo clínico lendo. Pacientes e Correções abrem também pelo Hotel
   * (`QUALQUER`): sem a condição do módulo, a casa só de Hotel ganhava um espaço Clínica com eles
   * (14/12/2026). Nessa casa, Pacientes mora no Hotel (`navegacao/espacos.ts`).
   */
  const hasClinicalProfile = computed(
    () =>
      acesso.value.podeLer('CLINICA') &&
      (CLINICAL_BLOCKS.some((bloco) => bloco.rotas.some((rota) => podeAbrir(rota.to))) ||
        PATIENT_ROUTES.some((rota) => podeAbrir(rota.to))),
  )

  const hasHotelProfile = computed(() =>
    HOTEL_BLOCKS.some((bloco) => bloco.rotas.some((rota) => podeAbrir(rota.to))),
  )

  const ongItems = computed<AppNavigationItem[]>(() => {
    void locale.value

    return ONG_ROUTES.filter((rota) => podeAbrir(rota.to)).map(decorarRota)
  })

  const hotelItems = computed<AppNavigationItem[]>(() =>
    hotelBlocos.value.flatMap((bloco) => bloco.items),
  )

  const accountItems = computed<AppNavigationItem[]>(() => {
    void locale.value
    return [{ label: t('nav.items.settings'), to: '/settings', icon: 'ph ph-gear' }]
  })

  /**
   * A Clínica no Início (o bloco e os números da abertura): pela rota `meu-dia` (E3-08), quando a
   * conta pode abrir o Meu dia.
   */
  const clinicaPelaApi = computed(() => podeAbrir('/clinica/meu-dia'))
  const clinicaNoInicio = clinicaPelaApi

  /**
   * Os contadores do servidor (`GET /parceiro/portal/pendencias`, E1-06): os selos da barra. A API
   * já filtra pelo que a conta pode ver; o portal só omite o zero.
   */
  const pendenciasDoPortal = usePendenciasDoPortal(
    () =>
      parceiroStore.loadState === 'ready' &&
      !parceiroStore.semAcessoParceiro &&
      !parceiroStore.cadastroSuspenso,
  )

  /**
   * Os pedidos de horário esperando a recepção, para o Início: o contador `pedidos` do servidor (o
   * mesmo selo da barra), com o tom de atenção.
   */
  const pedidosDaClinica = computed<ContagemDePendencia>(() => {
    const total =
      pendenciasDoPortal.lista.value.find((item) => item.chave === 'pedidos')?.valor ?? 0
    return { total, tom: 'atencao' }
  })
  const pedidosDaClinicaCarregados = computed(() => pendenciasDoPortal.carregado.value)

  /**
   * A frase de um contador do servidor: "2 convites esperando resposta". A `chave` é a do contador;
   * um contador que a API registrar antes de o portal ganhar a frase dele cai na genérica, em vez
   * de mostrar o nome cru.
   */
  function fraseDaPendencia(chave: string, total: number) {
    const caminho = te(`pendencias.contador.${chave}`)
      ? `pendencias.contador.${chave}`
      : 'pendencias.contador.outra'

    return t(caminho, { total }, total)
  }

  /**
   * Contadores por rota, com a frase que explica o número.
   *
   * A frase é por rota e não uma só para todas: "3" ao lado de Fila e "3" ao lado de Vacinas
   * são três coisas diferentes, e um `title` genérico de "3 pendências" desperdiça o único
   * lugar em que a tela pode dizer *o quê*. É também o texto que o leitor de tela lê — para
   * quem não vê a cor do selo, ele é a informação inteira.
   *
   * Rota sem entrada aqui simplesmente não ganha selo.
   */
  const seloPorRota = computed<Map<string, { total: number; tom: TomDePendencia; titulo: string }>>(
    () => {
      const selos = new Map<string, { total: number; tom: TomDePendencia; titulo: string }>()

      for (const [rota, selo] of pendenciasDoPortal.selos.value) {
        selos.set(rota, {
          total: selo.total,
          tom: selo.tom,
          /* O separador não é traduzido porque não é texto. */
          titulo: selo.partes
            .map((parte) => fraseDaPendencia(parte.chave, parte.total))
            .join(' · '),
        })
      }

      return selos
    },
  )

  /* Zero não vira selo: um "0" em cada linha é ruído que ensina a não olhar para a coluna. */
  function comSelo(item: AppNavigationItem): AppNavigationItem {
    const selo = seloPorRota.value.get(item.to)

    return selo
      ? { ...item, badge: selo.total, badgeTom: selo.tom, badgeTitulo: selo.titulo }
      : item
  }

  function decorarRota(rota: { key: string; to: string; icon: string }): AppNavigationItem {
    return comSelo({ label: t(rota.key), to: rota.to, icon: rota.icon })
  }

  const clinicalBlocos = computed<AppNavigationBloco[]>(() => {
    void locale.value

    return blocosVisiveis(CLINICAL_BLOCKS)
  })

  const clinicalItems = computed<AppNavigationItem[]>(() =>
    clinicalBlocos.value.flatMap((bloco) => bloco.items),
  )

  const patientItems = computed<AppNavigationItem[]>(() => {
    void locale.value

    return PATIENT_ROUTES.filter((rota) => podeAbrir(rota.to)).map(decorarRota)
  })

  const financeBlocos = computed<AppNavigationBloco[]>(() => {
    void locale.value

    return blocosVisiveis(FINANCE_BLOCKS)
  })

  const financeItems = computed<AppNavigationItem[]>(() =>
    financeBlocos.value.flatMap((bloco) => bloco.items),
  )

  const portalItems = computed<AppNavigationItem[]>(() => {
    void locale.value
    const items: AppNavigationItem[] = []

    /*
     * A configuração (PJ-JIZWGB, PJ-7ARC8U), só para o dono: "Configuração inicial" enquanto não
     * foi concluída, com o selo `onboardingPendente` das pendências (os passos que faltam), e
     * "Reabrir configuração" depois.
     */
    const itemDoAssistente = itemDoMenuDoAssistente(parceiroStore.eu?.onboarding)

    if (itemDoAssistente) {
      items.push({
        label: t(itemDoAssistente === 'reabrir' ? 'onboarding.menuReabrir' : 'onboarding.menu'),
        to: CAMINHO_DO_ASSISTENTE,
        icon: 'ph ph-list-checks',
      })
    }

    /* Com os dois programas ativos, Programas não tem mais o que pedir e sai do menu. */
    if (parceiroStore.menuComProgramas) {
      items.push({
        label: t('nav.items.programas'),
        to: '/parceiro/programas',
        icon: 'ph ph-squares-four',
      })
    }

    /*
     * Clientes primeiro, e nela Acessos, que se abre todo dia, antes da Divulgação. Indicados é uma
     * aba da Divulgação desde 17/11/2026, não um item do menu.
     */
    items.push(
      { label: t('nav.items.acessos'), to: '/parceiro/acessos', icon: 'ph ph-clipboard-text' },
      {
        label: t('nav.items.divulgacao'),
        to: '/parceiro/divulgacao',
        icon: 'ph ph-share-network',
      },
    )

    if (parceiroStore.menuComCarteira) {
      items.push({
        label: t('nav.items.financeiro'),
        to: '/parceiro/carteira',
        icon: 'ph ph-wallet',
      })
    }

    items.push({ label: t('parceiro.equipe.titulo'), to: '/parceiro/equipe', icon: 'ph ph-users' })

    /*
     * As fichas de profissional (E1-03) e o estabelecimento (E1-01: horários, fuso, página pública)
     * só fazem sentido para quem tem ou pode ter Clínica ou Hotel: módulo ligado ou pedido, categoria
     * elegível, ou a ficha do próprio login. Pet shop sem nada disso não ganha nenhum dos dois.
     */
    const eu = parceiroStore.eu

    if (
      eu &&
      (eu.elegiveis.length > 0 ||
        eu.modulos.some((modulo) => modulo.podeLer || modulo.status !== null) ||
        eu.profissional)
    ) {
      items.push({
        label: t('parceiro.profissionais.titulo'),
        to: '/parceiro/profissionais',
        icon: 'ph ph-stethoscope',
      })

      /* A trilha de auditoria (E1-05) é de quem responde pela casa: dono e gestão. */
      if (parceiroStore.temPermissao('auditoria.ler')) {
        items.push({
          label: t('parceiro.auditoria.titulo'),
          to: '/parceiro/auditoria',
          icon: 'ph ph-list-magnifying-glass',
        })
      }

      items.push({
        label: t('parceiro.estabelecimento.titulo'),
        to: '/parceiro/estabelecimento',
        icon: 'ph ph-buildings',
      })
    }

    if (parceiroStore.cadastroSuspenso) {
      return items.map((item) => ({ ...item, locked: true }))
    }

    return items.map(comSelo)
  })

  /** A visão geral não é seção: é um destino só, e aparece como link no topo do trilho. */
  const overviewItem = computed<AppNavigationItem>(() => {
    void locale.value
    return { label: t('nav.items.overview'), to: '/inicio', icon: 'ph ph-house' }
  })

  const navigationSections = computed<AppNavigationSection[]>(() => {
    void locale.value
    const sections: AppNavigationSection[] = [
      {
        id: 'portal',
        label: t('nav.sections.portal'),
        icon: 'ph ph-briefcase',
        items: portalItems.value,
      },
    ]

    if (hasClinicalProfile.value) {
      sections.push({
        id: 'clinical',
        /*
         * `clinico.modulo` é um objeto — `{ visivel, oculto }`, as duas frases do interruptor
         * do módulo. Usado como rótulo, `t()` não achava texto e devolvia o próprio caminho:
         * a seção clínica se chamava **"clinico.modulo"** no trilho e no cabeçalho da página.
         */
        label: t('clinico.navegacao.secao'),
        icon: 'ph ph-calendar-blank',
        items: clinicalItems.value,
        blocos: clinicalBlocos.value,
      })
    }

    /*
     * Pacientes abre com a Clínica ou com o Hotel: a seção vem sempre que a conta abre alguma tela
     * dela, e o mapa (`navegacao/espacos.ts`) escolhe o espaço, a Clínica quando ela existe e o
     * Hotel quando não.
     */
    if (patientItems.value.length) {
      sections.push({
        id: 'patients',
        label: t('nav.groups.pets'),
        icon: 'ph ph-heart',
        items: patientItems.value,
      })
    }

    if (hasHotelProfile.value) {
      sections.push({
        id: 'hotel',
        label: t('hotel.navegacao.secao'),
        icon: 'ph ph-building',
        items: hotelItems.value,
        blocos: hotelBlocos.value,
      })
    }

    /* O dinheiro da casa, com a Clínica ou o Hotel: espaço próprio desde 14/12/2026. */
    if (financeItems.value.length) {
      sections.push({
        id: 'financeiro',
        label: t('espacos.financeiro.rotulo'),
        icon: 'ph ph-money',
        items: financeItems.value,
        blocos: financeBlocos.value,
      })
    }

    if (ongItems.value.length) {
      sections.push({
        id: 'ong',
        label: t('espacos.ong.rotulo'),
        icon: 'ph ph-hand-heart',
        items: ongItems.value,
      })
    }

    sections.push({
      id: 'account',
      label: t('nav.sections.account'),
      icon: 'ph ph-user',
      items: accountItems.value,
    })

    return sections
  })

  /**
   * As mesmas seções em forma de lista. Uma origem só: seção nova aparece no mapa da barra
   * (`navegacao/espacos.ts`) e na busca sem ninguém lembrar disso.
   */
  const navigationGroups = computed<AppNavigationGroup[]>(() =>
    navigationSections.value.map((section) => ({
      id: section.id,
      label: section.label,
      items: section.items,
      blocos: section.blocos,
    })),
  )

  return {
    navigationSections,
    navigationGroups,
    overviewItem,
    hasClinicalProfile,
    hasHotelProfile,
    clinicaPelaApi,
    clinicaNoInicio,
    pedidosDaClinica,
    pedidosDaClinicaCarregados,
    pendenciasDoPortal,
    fraseDaPendencia,
  }
}

export function resolveActiveSectionId(path: string, hasClinical: boolean) {
  /*
   * O hotel vem antes das outras comparações porque `/hotel` não colide com nenhuma delas — e
   * porque deixá-lo no fim o faria cair no `return 'portal'` quando o módulo estivesse desligado,
   * marcando a seção errada no trilho durante a navegação que o guard ainda vai interromper.
   */
  if (path.startsWith('/hotel')) {
    return 'hotel'
  }

  if (path === '/ong' || path.startsWith('/ong/')) {
    return 'ong'
  }

  if (path === '/inicio') {
    return OVERVIEW_SECTION_ID
  }

  if (path.startsWith('/parceiro')) {
    return 'portal'
  }

  /* O dinheiro da casa mora em `/clinica/...`, mas é do espaço Financeiro, não da Clínica. */
  if (ehRotaDoFinanceiro(path)) {
    return 'financeiro'
  }

  /*
   * As rotas de "Pets" precisam estar listadas aqui uma a uma.
   *
   * Tudo em `/clinica` que não caia neste teste vira "Clínica" no último `if`, e o bulário
   * — que mora na seção Pets — marcava "Clínica" no trilho enquanto o painel mostrava Pets.
   */
  if (
    path.startsWith('/clinica/pacientes') ||
    path.startsWith('/clinica/paciente/') ||
    path.startsWith('/clinica/bulario')
  ) {
    return 'patients'
  }

  if (path.startsWith('/settings') || path.startsWith('/perfil')) {
    return 'account'
  }

  if (hasClinical && path.startsWith('/clinica')) {
    return 'clinical'
  }

  return 'portal'
}

export function filterNavigationGroups(
  groups: AppNavigationGroup[],
  query: string,
): AppNavigationGroup[] {
  const normalized = query.trim().toLowerCase()

  if (!normalized) {
    return groups
  }

  return groups
    .map((group) => {
      const cabe = (item: AppNavigationItem, rotuloDoBloco: string) =>
        item.label.toLowerCase().includes(normalized) ||
        group.label.toLowerCase().includes(normalized) ||
        rotuloDoBloco.toLowerCase().includes(normalized)

      /*
       * O bloco filtra junto e some quando esvazia. Deixá-lo com o rótulo e nenhuma linha faria
       * a busca devolver cabeçalhos de nada — que é como alguém conclui que a busca quebrou.
       *
       * O rótulo do bloco também é termo de busca: quem digita "pendências" espera as três
       * telas do bloco, mesmo que nenhuma delas se chame assim.
       */
      const blocos = group.blocos
        ?.map((bloco) => ({
          ...bloco,
          items: bloco.items.filter((item) => cabe(item, bloco.label)),
        }))
        .filter((bloco) => bloco.items.length > 0)

      const items = blocos
        ? blocos.flatMap((bloco) => bloco.items)
        : group.items.filter((item) => cabe(item, ''))

      return { ...group, items, ...(blocos ? { blocos } : {}) }
    })
    .filter((group) => group.items.length > 0)
}
