import { computed, inject, provide, watch, type InjectionKey } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

import {
  ehRotaDoFinanceiro,
  useAppNavigation,
  type AppNavigationItem,
  type AppNavigationSection,
} from '@/composables/useAppNavigation'
import { guardarCaminhoDeAbertura, useMenuDoParceiro } from '@/composables/useMenuDoParceiro'
import { saudePublicaNoMenu } from '@/features/saude-publica/prototipo'
import { useParceiroStore } from '@/stores/parceiro'
import type { LugarDoTrilha } from '@/theme/trilha/rotas'

import { caminhoDeAbertura, chavesAcesas, montarMenuNaTela, type MenuNaTela } from './menu-da-api'

/**
 * O mapa do portal: **espaços**, e dentro deles **destinos** de trabalho.
 *
 * O menu antigo tinha uma tela por linha — doze só na clínica — e obrigava quem chegava a ler a
 * lista inteira para achar a que respondia a pergunta do momento. Aqui, telas que respondem à
 * mesma pergunta viram **um destino com abas**: Agenda, Pedidos e Fila de espera são o mesmo
 * trabalho (pôr gente na agenda), e as cinco listas do que ficou para trás são Pendências.
 *
 * As URLs não mudaram: cada aba é a rota que já existia. Link salvo, favorito e atalho continuam
 * caindo no mesmo lugar, agora com a vizinhança visível.
 *
 * Permissão e contagem continuam vindo de `useAppNavigation` — quem vê o quê, e os selos de
 * pendência —, e este arquivo só reorganiza.
 */

export type IdDoEspaco =
  | 'inicio'
  | 'clinica'
  | 'hotel'
  | 'ong'
  | 'financeiro'
  | 'portal'
  | 'saude'
  | 'conta'

export type TomDoSelo = 'neutro' | 'atencao' | 'risco'

/**
 * As seções de um espaço: o título diz o que mora embaixo dele antes de a pessoa ler a lista
 * (pedido do Luís, 16/11/2026: "seções onde o usuário olhe e já saiba o que vai ter dentro").
 * Clínica e Hotel: o **dia a dia** (o que se abre toda hora), o **atendimento** (o paciente e o
 * cuidado) e a **gestão** (números e ajustes). Financeiro: o balcão no **dia a dia** e o resto na
 * **gestão**. Portal: os **clientes** (os pets compartilhados e o
 * convite a quem ainda não usa) e a **empresa** (programas, carteira, equipe, estabelecimento). Até
 * 17/11/2026 havia a seção "Parceria"; com Programas fora do menu quando os dois estão ativos e
 * Indicados virando aba da Divulgação, ela e Clientes ficavam com um item cada.
 * Saúde pública (protótipo): o **acompanhamento** (painel e relatório) e a **ação** (campanhas,
 * ONGs).
 */
export type IdDaSecao =
  | 'dia'
  | 'atendimento'
  | 'gestao'
  | 'clientes'
  | 'empresa'
  | 'acompanhamento'
  | 'acao'
  /** O que tem dado fora das áreas que o dono escolheu (PJ-YI5IA3): só o menu da API monta. */
  | 'maisAreas'

export type SecaoDoEspaco = {
  id: IdDaSecao
  rotulo: string
  destinos: Destino[]
}

export type Aba = {
  rotulo: string
  to: string
  icone: string
  selo?: number
  tom?: TomDoSelo
  tituloDoSelo?: string
  bloqueado?: boolean
  /** Só o caminho exato acende a aba: o que vem depois dele é tela de detalhe do destino. */
  exata?: boolean
  /**
   * As telas que a aba junta, quando são duas versões da mesma lista (os kits da clínica e os seus;
   * os documentos e as cópias do prontuário). A aba acende em qualquer uma delas, abre na primeira
   * (`to`), soma os selos de todas, e a troca entre elas é a pílula dentro da tela
   * (`UiVariantesDaAba`). Só existe com duas ou mais que a conta abre.
   */
  variantes?: Aba[]
}

export type Destino = {
  id: string
  rotulo: string
  icone: string
  /** Onde o destino abre: a primeira aba. */
  to: string
  abas: Aba[]
  /** Rotas de detalhe que moram neste destino sem ser aba (ficha, prontuário, leito…). */
  prefixos: string[]
  selo?: number
  tom?: TomDoSelo
  tituloDoSelo?: string
  bloqueado?: boolean
  /** A seção do espaço em que o destino mora (o título que o agrupa na barra e no menu do alto). */
  secao?: IdDaSecao
}

export type Espaco = {
  id: IdDoEspaco
  rotulo: string
  icone: string
  lugar: LugarDoTrilha
  to: string
  destinos: Destino[]
  /** Os mesmos destinos, na ordem deles, agrupados pelas seções. */
  secoes: SecaoDoEspaco[]
  selo?: number
  tom?: TomDoSelo
}

/**
 * Uma aba da receita: uma rota, ou as `variantes` de uma lista só (na ordem da pílula; a aba abre na
 * primeira que a conta abre). `chave` é o nome da aba; o de cada variante vai na pílula.
 */
type AbaDaReceita = { chave: string; exata?: boolean } & (
  | { rota: string; variantes?: never }
  | { rota?: never; variantes: { rota: string; chave: string }[] }
)

/** Como um destino junta as rotas do menu antigo. */
type ReceitaDeDestino = {
  id: string
  chave: string
  icone: string
  secao: IdDaSecao
  abas: AbaDaReceita[]
  prefixos?: string[]
}

/*
 * Pacientes é da casa: abre com a Clínica ou com o Hotel. Mora no Atendimento da Clínica e, na casa
 * sem Clínica, no Dia a dia do Hotel (14/12/2026), com as mesmas abas e o mesmo nome.
 */
const PACIENTES: Omit<ReceitaDeDestino, 'secao'> = {
  id: 'pacientes',
  chave: 'espacos.clinica.pacientes',
  icone: 'ph ph-paw-print',
  abas: [
    { rota: '/clinica/pacientes', chave: 'espacos.abas.cadastros' },
    { rota: '/clinica/correcoes', chave: 'espacos.abas.correcoes' },
    { rota: '/clinica/historico-liberado', chave: 'espacos.abas.historicoLiberado' },
  ],
  /* O plano de acompanhamento (PJ-7I6JYD) é do paciente: abre da ficha e volta para ela. */
  prefixos: ['/clinica/paciente/', '/clinica/ficha/', '/clinica/planos/'],
}

/*
 * A Clínica por trabalho, não por tipo de lista (análise de usabilidade de 16/11/2026,
 * `docs/clinico/usabilidade/ANALISE.md`). Antes, prontuários, bulário e cópias eram abas de
 * "Pacientes" (três de cinco não eram da recepção), vacinas e estoque eram abas de "Pendências", e
 * o plantão, os boletins e as vagas da internação não tinham porta. Agora cada destino responde uma
 * pergunta de quem trabalha, e nenhum passa de quatro abas: a fileira cabe no tablet sem rolar.
 */
const RECEITA_DA_CLINICA: ReceitaDeDestino[] = [
  {
    id: 'hoje',
    chave: 'espacos.clinica.hoje',
    icone: 'ph ph-sun-horizon',
    secao: 'dia',
    abas: [{ rota: '/clinica/meu-dia', chave: 'espacos.clinica.hoje' }],
  },
  {
    id: 'agenda',
    chave: 'espacos.clinica.agenda',
    icone: 'ph ph-calendar-dots',
    secao: 'dia',
    abas: [
      { rota: '/clinica/agenda', chave: 'espacos.abas.calendario' },
      { rota: '/clinica/pedidos', chave: 'espacos.abas.pedidos' },
      { rota: '/clinica/fila', chave: 'espacos.abas.fila' },
      { rota: '/clinica/planos-a-agendar', chave: 'espacos.abas.aAgendar' },
    ],
  },
  {
    /* O que ficou para trás é trabalho do dia: mora ao lado do Hoje e da Agenda. */
    id: 'pendencias',
    chave: 'espacos.clinica.pendencias',
    icone: 'ph ph-list-checks',
    secao: 'dia',
    abas: [
      { rota: '/clinica/atividades', chave: 'espacos.abas.visaoGeral' },
      { rota: '/clinica/faltas', chave: 'espacos.abas.faltas' },
      { rota: '/clinica/retornos-pendentes', chave: 'espacos.abas.retornos' },
      { rota: '/clinica/tratamentos', chave: 'espacos.abas.tratamentos' },
    ],
  },
  { ...PACIENTES, secao: 'atendimento' },
  {
    /*
     * O prontuário é a consulta, não o cadastro: quem não lê prontuário nem vê este destino.
     *
     * Só o trabalho clínico de cada caso (20/12/2026, pedido do Luís: "itens demais nas tabs"). A
     * faixa chegou a dez abas, transbordando até na tela larga: as quatro do caso, as cópias e cinco
     * do que se prepara antes da consulta (bulário, kits e modelos, cada um em dobro, "da clínica" e
     * "meus"). O preparo foi para a Biblioteca clínica, na Gestão; as cópias do prontuário, que são
     * documento entregue ao responsável, viraram a pílula de Documentos.
     */
    id: 'prontuarios',
    chave: 'espacos.clinica.prontuarios',
    icone: 'ph ph-clipboard-text',
    secao: 'atendimento',
    abas: [
      { rota: '/clinica/atendimentos', chave: 'espacos.abas.atendimentos' },
      /* A fila dos pedidos de exame (PJ-P5V8I0): o que espera coleta e resultado. */
      { rota: '/clinica/exames', chave: 'espacos.abas.exames' },
      /*
       * Os orçamentos do tratamento (PJ-4DSDCA): o que o veterinário mandou ao responsável. `exata`:
       * `/clinica/orcamentos/<id>` é um orçamento, com o título dele, não a aba.
       */
      { rota: '/clinica/orcamentos', chave: 'orcamento.menu', exata: true },
      /*
       * Os documentos da clínica toda (N35) e os pedidos de cópia do prontuário (E4-06c): o que sai
       * da clínica em papel para o responsável. Quem só lê o prontuário vê os documentos; quem gere as
       * cópias (`copia.gerir`), as cópias; com as duas, a pílula troca.
       */
      {
        chave: 'espacos.abas.documentos',
        variantes: [
          { rota: '/clinica/documentos', chave: 'espacos.abas.documentos' },
          { rota: '/clinica/copias-do-prontuario', chave: 'copias.titulo' },
        ],
      },
    ],
    /* O resultado de um exame (PJ-9SZOMI) é parte do prontuário; o orçamento (PJ-4DSDCA) também. */
    prefixos: ['/clinica/atendimento/', '/clinica/resultados/', '/clinica/orcamentos/'],
  },
  {
    /*
     * As quatro perguntas da ala: quem está onde, o que dar agora, a quem avisar e se tem vaga.
     * `exata` no mapa: `/clinica/internacao/<id>` é o detalhe de um internado, não uma aba.
     */
    id: 'internacao',
    chave: 'espacos.clinica.internacao',
    icone: 'ph ph-bed',
    secao: 'atendimento',
    abas: [
      { rota: '/clinica/internacao', chave: 'espacos.abas.mapa', exata: true },
      { rota: '/clinica/internacao/plantao', chave: 'espacos.abas.plantao' },
      { rota: '/clinica/internacao/boletins-pendentes', chave: 'espacos.abas.boletins' },
      { rota: '/clinica/internacao/vagas', chave: 'espacos.abas.vagas' },
    ],
    prefixos: ['/clinica/internacao/'],
  },
  {
    /* Quem vacinar e o que há na geladeira: estoque e aplicadas não são pendência. */
    id: 'vacinas',
    chave: 'espacos.clinica.vacinas',
    icone: 'ph ph-syringe',
    secao: 'atendimento',
    abas: [
      { rota: '/clinica/vacinas', chave: 'espacos.abas.reforcos' },
      { rota: '/clinica/estoque', chave: 'espacos.abas.estoque' },
    ],
  },
  {
    id: 'relatorios',
    chave: 'espacos.clinica.relatorios',
    icone: 'ph ph-chart-line-up',
    secao: 'gestao',
    abas: [{ rota: '/clinica/resumo', chave: 'espacos.clinica.relatorios' }],
  },
  {
    /*
     * A Biblioteca clínica (20/12/2026): o que se prepara antes da consulta e se usa dentro dela. Os
     * modelos de anamnese, exame e evolução (PJ-3W5DE8, PJ-R83N8I), os kits de prescrição
     * (PJ-4F5HPF), os modelos de plano (PJ-VQD00P), na ordem em que o atendimento os pede, e o bulário
     * para consultar. Moravam em cinco abas de Prontuários e nas duas de um destino "Modelos de
     * plano" à parte; agora é uma aba por assunto, e "da clínica" ou "meus" é a pílula dentro da
     * tela. Cada variante segue com a permissão dela (os da clínica, `catalogo.gerir`; os meus,
     * `prontuario.escrever`; o bulário, `prontuario.ler`): a enfermagem, que só lê, abre aqui só o
     * bulário.
     */
    id: 'biblioteca',
    chave: 'espacos.clinica.biblioteca',
    icone: 'ph ph-books',
    secao: 'gestao',
    abas: [
      {
        chave: 'modelosProntuario.menu.titulo',
        variantes: [
          { rota: '/clinica/modelos-de-prontuario', chave: 'espacos.variantes.daClinica' },
          { rota: '/clinica/meus-modelos-de-prontuario', chave: 'espacos.variantes.meus' },
        ],
      },
      {
        chave: 'kits.menu.titulo',
        variantes: [
          { rota: '/clinica/kits', chave: 'espacos.variantes.daClinica' },
          { rota: '/clinica/meus-kits', chave: 'espacos.variantes.meus' },
        ],
      },
      {
        chave: 'planoCronico.menu.modelos',
        variantes: [
          { rota: '/clinica/planos-modelo', chave: 'espacos.variantes.daClinica' },
          { rota: '/clinica/meus-planos-modelo', chave: 'espacos.variantes.meus' },
        ],
      },
      { rota: '/clinica/bulario', chave: 'espacos.abas.bulario' },
    ],
  },
  {
    id: 'configuracao',
    chave: 'espacos.clinica.configuracao',
    icone: 'ph ph-sliders-horizontal',
    secao: 'gestao',
    abas: [{ rota: '/clinica/configuracao', chave: 'espacos.clinica.configuracao' }],
  },
]

/*
 * O Financeiro (14/12/2026): o dinheiro da casa que tem Clínica, Hotel ou os dois. Morava na Gestão
 * da Clínica e, na casa só de Hotel, fazia aparecer uma Clínica que ela não tem. O balcão (Caixa) é
 * o Dia a dia; financeiro, repasses, recebíveis e notas fiscais, a Gestão. As rotas continuam em
 * `/clinica/...`: link salvo e favorito caem no mesmo lugar.
 */
const RECEITA_DO_FINANCEIRO: ReceitaDeDestino[] = [
  {
    /*
     * O caixa do balcão (financeiro pela API, dezembro de 2026): receber, o caixa de cada um e a
     * tabela de preços. É trabalho de todo dia da recepção, por isso mora no Dia a dia; a gestão do
     * dinheiro (resumo, contas a pagar, banco, relatórios) é o destino Financeiro, na Gestão.
     */
    id: 'caixa',
    chave: 'espacos.financeiro.caixa',
    icone: 'ph ph-cash-register',
    secao: 'dia',
    abas: [
      { rota: '/clinica/caixa', chave: 'espacos.abas.contasDoCaixa', exata: true },
      { rota: '/clinica/caixa/sessao', chave: 'espacos.abas.meuCaixa' },
      { rota: '/clinica/caixa/a-receber', chave: 'espacos.abas.aReceber' },
      { rota: '/clinica/caixa/pix', chave: 'espacos.abas.pix' },
      { rota: '/clinica/caixa/precos', chave: 'espacos.abas.precos' },
      {
        rota: '/clinica/caixa/precos-do-atendimento',
        chave: 'espacos.abas.precosDoAtendimento',
      },
    ],
    prefixos: ['/clinica/caixa/'],
  },
  {
    /*
     * A gestão do dinheiro da casa pela API (financeiro de dezembro de 2026): o caixa e o banco,
     * e depois o resumo, as contas a pagar e os relatórios. O balcão é o destino Caixa, no Dia a dia.
     */
    id: 'financeiro',
    chave: 'espacos.financeiro.financeiro',
    icone: 'ph ph-coins',
    secao: 'gestao',
    abas: [
      { rota: '/clinica/financeiro/resumo', chave: 'espacos.abas.resumoDoDia' },
      { rota: '/clinica/financeiro/a-pagar', chave: 'espacos.abas.aPagar' },
      { rota: '/clinica/financeiro/recorrentes', chave: 'espacos.abas.recorrentes' },
      { rota: '/clinica/financeiro/caixa-e-banco', chave: 'espacos.abas.caixaEBanco' },
      { rota: '/clinica/financeiro/sessoes-de-caixa', chave: 'espacos.abas.sessoesDeCaixa' },
      { rota: '/clinica/financeiro/fornecedores', chave: 'espacos.abas.fornecedores' },
      { rota: '/clinica/financeiro/relatorios', chave: 'espacos.abas.relatoriosDoFinanceiro' },
    ],
    prefixos: ['/clinica/financeiro/'],
  },
  {
    /*
     * O repasse por profissional pela API (financeiro de dezembro de 2026, guia "repasse"): as
     * regras de participação e, depois, os fechamentos e o "Meu repasse".
     */
    id: 'repasses',
    chave: 'espacos.financeiro.repasses',
    icone: 'ph ph-handshake',
    secao: 'gestao',
    abas: [
      { rota: '/clinica/repasses', chave: 'espacos.abas.fechamentosDeRepasse', exata: true },
      { rota: '/clinica/repasses/regras', chave: 'espacos.abas.regrasDeRepasse' },
      /* Quem atende (repasse.proprio) vê só esta aba: a própria participação. */
      { rota: '/clinica/repasses/meu', chave: 'espacos.abas.meuRepasse' },
    ],
    prefixos: ['/clinica/repasses/'],
  },
  {
    /*
     * O dinheiro do cartão e do convênio (financeiro de dezembro de 2026, guia "repasse", seções 4
     * e 5): a agenda de recebíveis (quando cai e quanto, já sem a taxa) e a conciliação com o que
     * caiu no banco. Só `financeiro.ler` (dar baixa e desfazer pedem `financeiro.gerir`).
     */
    id: 'recebiveis',
    chave: 'espacos.financeiro.recebiveis',
    icone: 'ph ph-credit-card',
    secao: 'gestao',
    abas: [
      { rota: '/clinica/recebiveis', chave: 'espacos.abas.agendaDeRecebiveis', exata: true },
      { rota: '/clinica/recebiveis/conciliacao', chave: 'espacos.abas.conciliacao' },
    ],
    prefixos: ['/clinica/recebiveis/'],
  },
  {
    /*
     * A nota fiscal de serviço (financeiro de dezembro de 2026, guia "nota fiscal de serviço"): a
     * as notas emitidas (lista, detalhe, PDF e XML) e a configuração fiscal com o token do emissor.
     * Só `fiscal.emitir`.
     */
    id: 'notas-fiscais',
    chave: 'espacos.financeiro.notasFiscais',
    icone: 'ph ph-invoice',
    secao: 'gestao',
    abas: [
      { rota: '/clinica/notas-fiscais', chave: 'espacos.abas.notasEmitidas', exata: true },
      { rota: '/clinica/notas-fiscais/configuracao', chave: 'espacos.abas.configuracaoFiscal' },
    ],
    prefixos: ['/clinica/notas-fiscais/'],
  },
]

const RECEITA_DO_HOTEL: ReceitaDeDestino[] = [
  {
    id: 'hoje',
    chave: 'espacos.hotel.hoje',
    icone: 'ph ph-sun-horizon',
    secao: 'dia',
    /*
     * O painel do dia primeiro (pedido do Luís, 16/12/2026): quem chega, quem está e quem sai hoje
     * é o que o balcão abre de manhã, e o menu "Hoje" cai nele. Depois a rotina e os hóspedes. Até
     * 10/12 os hóspedes vinham primeiro, porque o painel ainda era protótipo; ligou na API depois.
     */
    abas: [
      { rota: '/hotel/painel', chave: 'espacos.abas.painel' },
      { rota: '/hotel/rotina', chave: 'espacos.abas.rotina' },
      { rota: '/hotel/hospedes', chave: 'espacos.abas.hospedes' },
    ],
    prefixos: ['/hotel/hospedagem/'],
  },
  {
    id: 'reservas',
    chave: 'espacos.hotel.reservas',
    icone: 'ph ph-calendar-dots',
    secao: 'dia',
    /*
     * As reservas primeiro (teste do Luís, 10/12/2026): é a lista que o balcão abre o dia todo, e o
     * menu "Reservas" cai nela. O mapa é a pergunta "tem vaga?", a um toque.
     */
    abas: [
      { rota: '/hotel/reservas', chave: 'espacos.abas.reservas' },
      { rota: '/hotel/mapa', chave: 'espacos.abas.mapa' },
      { rota: '/hotel/pedidos', chave: 'espacos.abas.pedidosDeReserva' },
    ],
    prefixos: ['/hotel/reserva/'],
  },
  /* Só na casa sem Clínica: com ela, Pacientes mora no Atendimento de lá (`montarEspacos`). */
  { ...PACIENTES, secao: 'dia' },
  {
    id: 'casa',
    chave: 'espacos.hotel.casa',
    icone: 'ph ph-house-line',
    secao: 'gestao',
    abas: [
      { rota: '/hotel/acomodacoes', chave: 'espacos.abas.acomodacoes' },
      { rota: '/hotel/rotina-padrao', chave: 'espacos.abas.rotinaPadrao' },
    ],
  },
  {
    id: 'relatorios',
    chave: 'espacos.hotel.relatorios',
    icone: 'ph ph-chart-line-up',
    secao: 'gestao',
    abas: [{ rota: '/hotel/resumo', chave: 'espacos.hotel.relatorios' }],
  },
]

/*
 * A ONG (PJ-TJ07TW): os animais sob cuidado e a ficha de cada um, as entregas e o perfil da ONG. O
 * dia a dia é cuidar e entregar; o perfil (limite e CNPJ) é gestão.
 */
const RECEITA_DA_ONG: ReceitaDeDestino[] = [
  {
    id: 'animais',
    chave: 'espacos.ong.animais',
    icone: 'ph ph-paw-print',
    secao: 'dia',
    abas: [{ rota: '/ong/animais', chave: 'espacos.ong.animais' }],
    prefixos: ['/ong/animal/'],
  },
  {
    id: 'entregas',
    chave: 'espacos.ong.entregas',
    icone: 'ph ph-hand-heart',
    secao: 'dia',
    abas: [{ rota: '/ong/entregas', chave: 'espacos.ong.entregas' }],
  },
  {
    id: 'perfil',
    chave: 'espacos.ong.perfil',
    icone: 'ph ph-identification-card',
    secao: 'gestao',
    abas: [{ rota: '/ong/perfil', chave: 'espacos.ong.perfil' }],
  },
]

const ICONE_DO_PORTAL: Record<string, string> = {
  '/onboarding': 'ph ph-list-checks',
  '/parceiro/programas': 'ph ph-squares-four',
  '/parceiro/divulgacao': 'ph ph-megaphone-simple',
  '/parceiro/acessos': 'ph ph-key',
  '/parceiro/carteira': 'ph ph-wallet',
  '/parceiro/equipe': 'ph ph-users-three',
  '/parceiro/profissionais': 'ph ph-stethoscope',
  '/parceiro/estabelecimento': 'ph ph-buildings',
  '/parceiro/auditoria': 'ph ph-list-magnifying-glass',
}

/** A seção de cada destino do portal; o que não estiver aqui cai em "Empresa". */
const SECAO_DO_PORTAL: Record<string, IdDaSecao> = {
  '/parceiro/acessos': 'clientes',
  '/parceiro/divulgacao': 'clientes',
}

/**
 * Telas do portal que moram como aba de outra: Profissionais e Auditoria são abas de Equipe. Pessoas
 * são os logins da empresa; Profissionais, as fichas que a agenda e o prontuário citam (E1-03);
 * Auditoria, o que cada um fez com dado clínico (E1-05).
 */
const ABA_DE: Record<string, { pai: string; rotuloDoPai: string }> = {
  '/parceiro/profissionais': { pai: '/parceiro/equipe', rotuloDoPai: 'parceiro.equipe.pessoas' },
  '/parceiro/auditoria': { pai: '/parceiro/equipe', rotuloDoPai: 'parceiro.equipe.pessoas' },
}

function destinosDoPortal(itens: AppNavigationItem[], t: (chave: string) => string): Destino[] {
  return itens
    .filter((item) => !ABA_DE[item.to])
    .map((item) => {
      const filhas = itens.filter((outro) => ABA_DE[outro.to]?.pai === item.to)
      const rotuloDaPrimeira = filhas.length ? t(ABA_DE[filhas[0]!.to]!.rotuloDoPai) : item.label
      const abas = [
        abaDoItem(item, rotuloDaPrimeira),
        ...filhas.map((filha) => abaDoItem(filha, filha.label)),
      ]

      return destinoDe(
        item.to,
        item.label,
        ICONE_DO_PORTAL[item.to] ?? item.icon,
        abas,
        abas.map((aba) => `${aba.to}/`),
        SECAO_DO_PORTAL[item.to] ?? 'empresa',
      )
    })
}

const PESO_DO_TOM: Record<TomDoSelo, number> = { neutro: 0, atencao: 1, risco: 2 }

/** O tom mais grave entre os selos — o destino avisa pelo pior caso, não pela média. */
export function tomMaisGrave(tons: (TomDoSelo | undefined)[]): TomDoSelo | undefined {
  return tons.reduce<TomDoSelo | undefined>((pior, tom) => {
    if (!tom) {
      return pior
    }

    return !pior || PESO_DO_TOM[tom] > PESO_DO_TOM[pior] ? tom : pior
  }, undefined)
}

function somaDosSelos(itens: { selo?: number }[]) {
  const total = itens.reduce((soma, item) => soma + (item.selo ?? 0), 0)

  return total > 0 ? total : undefined
}

function abaDoItem(item: AppNavigationItem, rotulo: string): Aba {
  return {
    rotulo,
    to: item.to,
    icone: item.icon,
    selo: item.badge,
    tom: item.badgeTom,
    tituloDoSelo: item.badgeTitulo,
    bloqueado: item.locked,
  }
}

/**
 * A aba de uma lista com versões (a da clínica e as minhas): abre na primeira que a conta abre, com o
 * ícone dela, e o selo é a soma, no tom mais grave, como o destino faz com as abas. Com uma versão só
 * não há o que trocar: a aba é ela, com o nome da aba.
 */
function abaDasVariantes(rotulo: string, variantes: Aba[]): Aba {
  const [primeira] = variantes as [Aba, ...Aba[]]

  if (variantes.length === 1) {
    return { ...primeira, rotulo }
  }

  const selo = somaDosSelos(variantes)
  const frases = variantes.flatMap((variante) =>
    variante.selo && variante.tituloDoSelo ? [variante.tituloDoSelo] : [],
  )

  return {
    rotulo,
    to: primeira.to,
    icone: primeira.icone,
    selo,
    tom: selo
      ? tomMaisGrave(variantes.map((variante) => (variante.selo ? variante.tom : undefined)))
      : undefined,
    /* O separador não é traduzido porque não é texto (o mesmo dos selos do menu). */
    tituloDoSelo: frases.length ? frases.join(' · ') : undefined,
    bloqueado: variantes.every((variante) => variante.bloqueado) || undefined,
    variantes,
  }
}

function destinoDe(
  id: string,
  rotulo: string,
  icone: string,
  abas: Aba[],
  prefixos: string[] = [],
  secao?: IdDaSecao,
) {
  const selo = somaDosSelos(abas)
  const comSelo = abas.filter((aba) => aba.selo)

  return {
    id,
    rotulo,
    icone,
    to: abas[0]?.to ?? '/inicio',
    abas,
    prefixos,
    selo,
    tom: selo ? tomMaisGrave(abas.map((aba) => (aba.selo ? aba.tom : undefined))) : undefined,
    /* Com uma aba só de selo, a frase dela explica o total inteiro; com mais de uma, não. */
    tituloDoSelo: comSelo.length === 1 ? comSelo[0]?.tituloDoSelo : undefined,
    bloqueado: abas.every((aba) => aba.bloqueado) || undefined,
    secao,
  } satisfies Destino
}

const ORDEM_DAS_SECOES: IdDaSecao[] = [
  'dia',
  'atendimento',
  'acompanhamento',
  'acao',
  'clientes',
  'gestao',
  'empresa',
]

/**
 * Os destinos agrupados pelas seções, na ordem fixa delas; dentro de cada uma, a ordem da receita.
 * Seção sem destino (permissão, módulo desligado) some.
 */
export function agruparEmSecoes(
  destinos: Destino[],
  t: (chave: string) => string,
): SecaoDoEspaco[] {
  return ORDEM_DAS_SECOES.flatMap((id) => {
    const daSecao = destinos.filter((destino) => (destino.secao ?? 'gestao') === id)

    return daSecao.length ? [{ id, rotulo: t(`espacos.secoes.${id}`), destinos: daSecao }] : []
  })
}

/**
 * Monta um espaço a partir de uma receita, com as abas que a seção do menu antigo de fato tem.
 *
 * Rota que a receita pede e o menu não oferece — módulo desligado, permissão — simplesmente não
 * entra; destino que fica sem aba nenhuma some.
 */
function montarPelaReceita(
  receita: ReceitaDeDestino[],
  itens: AppNavigationItem[],
  t: (chave: string) => string,
) {
  const porRota = new Map(itens.map((item) => [item.to, item]))

  return receita.flatMap((passo) => {
    const abas = passo.abas.flatMap((receitaDaAba): Aba[] => {
      const { chave, exata } = receitaDaAba

      if (receitaDaAba.variantes) {
        const abertas = receitaDaAba.variantes.flatMap(({ rota, chave: daVariante }) => {
          const item = porRota.get(rota)

          return item ? [abaDoItem(item, t(daVariante))] : []
        })

        return abertas.length ? [abaDasVariantes(t(chave), abertas)] : []
      }

      const item = porRota.get(receitaDaAba.rota)

      return item ? [{ ...abaDoItem(item, t(chave)), ...(exata ? { exata } : {}) }] : []
    })

    return abas.length > 0
      ? [destinoDe(passo.id, t(passo.chave), passo.icone, abas, passo.prefixos, passo.secao)]
      : []
  })
}

function espacoDe(
  id: IdDoEspaco,
  rotulo: string,
  icone: string,
  lugar: LugarDoTrilha,
  destinosDaReceita: Destino[],
  t: (chave: string) => string,
): Espaco {
  /* A lista plana segue a ordem das seções: a barra, o menu do alto e a busca leem igual. */
  const secoes = agruparEmSecoes(destinosDaReceita, t)
  const destinos = secoes.flatMap((secao) => secao.destinos)
  const selo = somaDosSelos(destinos)

  return {
    id,
    rotulo,
    icone,
    lugar,
    to: destinos[0]?.to ?? '/inicio',
    destinos,
    secoes,
    selo,
    tom: selo
      ? tomMaisGrave(destinos.map((destino) => (destino.selo ? destino.tom : undefined)))
      : undefined,
  }
}

/**
 * Saúde pública: o protótipo para a apresentação à Câmara de Campo Grande e à Subea
 * (`features/saude-publica`, Ofícios 001 e 002/2026). Destinos fixos, sem permissão nem módulo:
 * o protótipo não toca dado de ninguém. O painel mora em `/saude-publica/painel`, e não no prefixo
 * puro, para a aba dele não acender nas outras telas do espaço.
 */
function destinosDaSaudePublica(t: (chave: string) => string): Destino[] {
  const destino = (id: string, icone: string, secao: IdDaSecao): Destino => {
    const rotulo = t(`espacos.saude.${id}`)
    const to = `/saude-publica/${id}`

    return destinoDe(id, rotulo, icone, [{ rotulo, to, icone }], [], secao)
  }

  return [
    destino('painel', 'ph ph-map-trifold', 'acompanhamento'),
    destino('piloto', 'ph ph-van', 'acao'),
    destino('campanhas', 'ph ph-megaphone', 'acao'),
    destino('ongs', 'ph ph-hand-heart', 'acao'),
    destino('relatorio', 'ph ph-file-text', 'acompanhamento'),
  ]
}

export function montarEspacos(
  secoes: AppNavigationSection[],
  t: (chave: string) => string,
  opcoes: { saudePublica?: boolean } = {},
): Espaco[] {
  const secao = (id: string) => secoes.find((item) => item.id === id)
  const espacos: Espaco[] = []

  const clinica = secao('clinical')
  const pacientes = secao('patients')?.items ?? []

  if (clinica) {
    espacos.push(
      espacoDe(
        'clinica',
        t('espacos.clinica.rotulo'),
        'ph ph-stethoscope',
        'clinica',
        montarPelaReceita(RECEITA_DA_CLINICA, [...clinica.items, ...pacientes], t),
        t,
      ),
    )
  }

  /* Sem a Clínica, Pacientes vai para o Hotel: é o módulo que abre a tela nesta casa. */
  const hotel = secao('hotel')
  const itensDoHotel = [...(hotel?.items ?? []), ...(clinica ? [] : pacientes)]

  if (itensDoHotel.length) {
    espacos.push(
      espacoDe(
        'hotel',
        t('espacos.hotel.rotulo'),
        'ph ph-bed',
        'hotel',
        montarPelaReceita(RECEITA_DO_HOTEL, itensDoHotel, t),
        t,
      ),
    )
  }

  const ong = secao('ong')

  if (ong) {
    espacos.push(
      espacoDe(
        'ong',
        t('espacos.ong.rotulo'),
        'ph ph-hand-heart',
        'pets',
        montarPelaReceita(RECEITA_DA_ONG, ong.items, t),
        t,
      ),
    )
  }

  /*
   * O dinheiro da casa depois dos módulos de trabalho e antes do Portal, com o verde da casa: não é
   * um módulo, e cor nova sem significado próprio não entra.
   */
  const financeiro = secao('financeiro')

  if (financeiro) {
    espacos.push(
      espacoDe(
        'financeiro',
        t('espacos.financeiro.rotulo'),
        'ph ph-money',
        'pets',
        montarPelaReceita(RECEITA_DO_FINANCEIRO, financeiro.items, t),
        t,
      ),
    )
  }

  const portal = secao('portal')

  if (portal) {
    espacos.push(
      espacoDe(
        'portal',
        t('espacos.portal.rotulo'),
        'ph ph-storefront',
        'portal',
        destinosDoPortal(portal.items, t),
        t,
      ),
    )
  }

  if (opcoes.saudePublica) {
    espacos.push(
      espacoDe(
        'saude',
        t('espacos.saude.rotulo'),
        'ph ph-city',
        'pets',
        destinosDaSaudePublica(t),
        t,
      ),
    )
  }

  return espacos
}

function casaComRota(caminho: string, alvo: string) {
  return caminho === alvo || caminho.startsWith(`${alvo}/`)
}

/** As telas de uma aba: as variantes dela, ou ela mesma. */
function telasDaAba(aba: Aba): Aba[] {
  return aba.variantes?.length ? aba.variantes : [aba]
}

export function destinoContemRota(destino: Destino, caminho: string) {
  return (
    destino.abas.some((aba) => telasDaAba(aba).some((tela) => casaComRota(caminho, tela.to))) ||
    destino.prefixos.some((prefixo) => caminho.startsWith(prefixo))
  )
}

export type Localizacao = {
  espaco: Espaco | null
  destino: Destino | null
  aba: Aba | null
}

/**
 * A aba acesa: entre as que casam com a rota, a de caminho mais longo. Sem isso,
 * `/clinica/internacao/plantao` acenderia o mapa (`/clinica/internacao`), que vem antes na fileira.
 */
function abaDaRota(destino: Destino, caminho: string): Aba | null {
  /* O tamanho do caminho da tela que casou (de uma das variantes, se a aba tiver); -1 sem nenhuma. */
  const casou = (aba: Aba) =>
    Math.max(
      -1,
      ...telasDaAba(aba)
        .filter((tela) => (tela.exata ? caminho === tela.to : casaComRota(caminho, tela.to)))
        .map((tela) => tela.to.length),
    )

  return (
    destino.abas
      .map((aba) => ({ aba, tamanho: casou(aba) }))
      .filter(({ tamanho }) => tamanho >= 0)
      .sort((uma, outra) => outra.tamanho - uma.tamanho)[0]?.aba ?? null
  )
}

/**
 * De onde sai cada tela de detalhe que não mora embaixo da própria lista. O resultado de um exame sai
 * da fila de Exames, não de Atendimentos (a primeira aba de Prontuários); a estadia sai dos Hóspedes,
 * não do Painel do dia. O que mora embaixo da lista (`/clinica/orcamentos/<id>`, a conta do caixa)
 * acha a lista sozinho, pelo caminho.
 */
const LISTA_DO_DETALHE: readonly (readonly [prefixo: string, lista: string])[] = [
  ['/clinica/resultados/', '/clinica/exames'],
  ['/clinica/atendimento/', '/clinica/atendimentos'],
  ['/clinica/ficha/', '/clinica/pacientes'],
  ['/clinica/paciente/', '/clinica/pacientes'],
  ['/clinica/planos/', '/clinica/pacientes'],
  ['/hotel/hospedagem/', '/hotel/hospedes'],
  ['/hotel/reserva/', '/hotel/reservas'],
  ['/ong/animal/', '/ong/animais'],
]

/** Onde o voltar de uma tela leva, e o nome que ele mostra ("← Pacientes"). */
export type TelaMae = { to: string; rotulo: string }

/**
 * O nome de uma aba no voltar: a primeira aba de um destino é a porta dele e leva o nome do destino
 * ("Pacientes", e não "Cadastros"); as outras, o próprio ("Exames", "Hóspedes").
 */
function nomeDaAba(destino: Destino, aba: Aba) {
  return aba === destino.abas[0] ? destino.rotulo : aba.rotulo
}

/**
 * A tela-mãe de um detalhe: a aba do destino que lista aquele item. Primeiro a aba embaixo da qual o
 * detalhe mora; depois a lista da tabela; senão, a porta do destino.
 */
export function telaMaeDe(destino: Destino, caminho: string): TelaMae {
  const embaixo = destino.abas
    .flatMap((aba) =>
      telasDaAba(aba)
        .filter((tela) => caminho.startsWith(`${tela.to}/`))
        .map((tela) => ({ aba, tamanho: tela.to.length })),
    )
    .sort((uma, outra) => outra.tamanho - uma.tamanho)[0]?.aba
  const lista = LISTA_DO_DETALHE.find(([prefixo]) => caminho.startsWith(prefixo))?.[1]
  const daTabela = lista
    ? destino.abas.find((aba) => telasDaAba(aba).some((tela) => tela.to === lista))
    : undefined
  const aba = embaixo ?? daTabela ?? destino.abas[0]

  return aba
    ? { to: aba.to, rotulo: nomeDaAba(destino, aba) }
    : { to: destino.to, rotulo: destino.rotulo }
}

/**
 * O nome do lugar de um caminho, para o voltar que volta no histórico: a aba e o destino dele.
 * `null` quando o caminho é outro detalhe ou não está no mapa (o voltar diz só "Voltar").
 */
export function nomeDoLugar(espacos: Espaco[], caminho: string): string | null {
  const { destino, aba } = localizar(espacos, caminho)

  return destino && aba ? nomeDaAba(destino, aba) : null
}

/** Onde a rota aberta mora no mapa — espaço, destino e aba. */
export function localizar(espacos: Espaco[], caminho: string): Localizacao {
  for (const espaco of espacos) {
    for (const destino of espaco.destinos) {
      if (destinoContemRota(destino, caminho)) {
        return { espaco, destino, aba: abaDaRota(destino, caminho) }
      }
    }
  }

  return { espaco: null, destino: null, aba: null }
}

/** O lugar (cor) de uma rota que não está no mapa: Início e Conta são neutros. */
export function lugarDaRota(caminho: string): LugarDoTrilha {
  /* Antes da Clínica: o dinheiro mora em `/clinica/...`, mas veste o verde do espaço Financeiro. */
  if (ehRotaDoFinanceiro(caminho)) {
    return 'pets'
  }

  if (caminho.startsWith('/clinica')) {
    return 'clinica'
  }

  if (caminho.startsWith('/hotel')) {
    return 'hotel'
  }

  if (caminho.startsWith('/parceiro')) {
    return 'portal'
  }

  if (caminho === '/ong' || caminho.startsWith('/ong/')) {
    return 'pets'
  }

  if (caminho.startsWith('/saude-publica')) {
    return 'pets'
  }

  if (caminho.startsWith('/settings') || caminho.startsWith('/perfil')) {
    return 'conta'
  }

  return 'inicio'
}

function criarEspacos() {
  const { t, locale } = useI18n()
  const route = useRoute()
  const navegacao = useAppNavigation()
  const menuDaApi = useMenuDoParceiro()
  const parceiroStore = useParceiroStore()

  /* Tudo o que a pessoa abre: as telas, a busca e o Início leem daqui. */
  const espacos = computed(() => {
    void locale.value

    return montarEspacos(navegacao.navigationSections.value, t, {
      /* Só fora da produção: na `main` o protótipo nem aparece nem abre (14/12/2026). */
      saudePublica: saudePublicaNoMenu(),
    })
  })

  /*
   * O menu da barra e do alto: o mapa arrumado pela API (PJ-1DOHZZ). Esconder é só exibição: a
   * tela escondida continua abrindo, com as abas dela, e o "onde estou" (`aqui`) segue o mapa todo.
   */
  const acesas = computed(() =>
    navegacao.pendenciasDoPortal.carregado.value
      ? chavesAcesas(navegacao.pendenciasDoPortal.lista.value)
      : null,
  )
  /*
   * As áreas do assistente (PJ-YI5IA3) só arrumam: o que tem dado fora delas vai para "Mais áreas".
   * Sem o onboarding lido (`indisponivel`), o menu inteiro, como antes.
   */
  const areas = computed(() => {
    const onboarding = parceiroStore.eu?.onboarding

    return onboarding && !onboarding.indisponivel && onboarding.areas.length
      ? { escolhidas: onboarding.areas, rotuloDeMaisAreas: t('menuPersonalizado.barra.maisAreas') }
      : null
  })
  /*
   * Com áreas escolhidas e nenhum menu guardado, a barra fica só com o Início até a primeira resposta
   * (21/12/2026): o menu de sempre mostraria Prontuários e Internação a quem não os escolheu, e a
   * resposta tiraria logo depois. O teto da espera está no `useMenuDoParceiro`.
   */
  const menu = computed<MenuNaTela>(() =>
    menuDaApi.esperandoORecorte.value
      ? { atencao: [], fixados: [], espacos: [], daApi: false }
      : montarMenuNaTela(espacos.value, menuDaApi.menu.value, acesas.value, areas.value),
  )

  const aqui = computed(() => localizar(espacos.value, route.path))

  const lugar = computed<LugarDoTrilha>(() => aqui.value.espaco?.lugar ?? lugarDaRota(route.path))

  return { ...navegacao, espacos, menu, aqui, lugar }
}

export type MapaDosEspacos = ReturnType<typeof criarEspacos>

const CHAVE_DOS_ESPACOS: InjectionKey<MapaDosEspacos> = Symbol('espacos')

/**
 * O mapa é um só por moldura: a moldura cria e oferece, a página e a busca usam o mesmo. Fora da
 * moldura (teste, tela pública), cada um cria o seu.
 */
export function useEspacos(): MapaDosEspacos {
  return inject(CHAVE_DOS_ESPACOS, null) ?? criarEspacos()
}

export function oferecerEspacos(): MapaDosEspacos {
  const mapa = criarEspacos()
  const menuDaApi = useMenuDoParceiro()

  provide(CHAVE_DOS_ESPACOS, mapa)

  /*
   * Onde o portal abre na próxima entrada: o roteador lê antes de a moldura montar. Só com o menu lido
   * da API nesta visita e o mapa já com os módulos: antes disso o mapa está vazio, o caminho daria o
   * Início, e a escolha guardada seria apagada antes de o roteador usar.
   */
  watch(
    () =>
      menuDaApi.lidoAgora.value && menuDaApi.menu.value && mapa.espacos.value.length > 0
        ? caminhoDeAbertura(mapa.menu.value, menuDaApi.menu.value.espacoInicial)
        : null,
    (caminho) => {
      if (caminho) guardarCaminhoDeAbertura(caminho)
    },
    { immediate: true },
  )

  return mapa
}
