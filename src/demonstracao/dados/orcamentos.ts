/**
 * O orçamento do tratamento na demonstração (guia `orcamento-aprovado.md`; PJ-4DSDCA e PJ-6S5B1U): a
 * tabela de preços da clínica, os orçamentos guardados e a história da clínica de exemplo. As rotas
 * moram em `rotas/orcamentos.ts`.
 *
 * Quatro orçamentos, presos às histórias que as outras áreas já contam, todos respondidos (ou à
 * espera) pelo responsável no app:
 * - **Nº 1, a alaplastia da Frida** (a cirurgia das 13:00 de hoje): a Vanessa aprovou tudo há nove
 *   dias; a conta está aberta no caixa, com os exames pré-anestésicos já pagos.
 * - **Nº 2, o stent traqueal do Tobias** (o colapso de traqueia da internação, alta há seis dias): o
 *   André recusou no dia seguinte. A clínica pode revisar.
 * - **Nº 3, a castração do Duque** (hoje às 08:30, em recuperação): o Ricardo aprovou em parte ontem à
 *   noite, sem a diária (o Duque vai para casa depois da alta) e sem a roupa cirúrgica (ele usa o
 *   colar). A conta abriu só com o que ele aprovou, pelo preço do envio.
 * - **Nº 4, a cirurgia das vias aéreas do Chico** (na UTI desde ontem; "o tutor quer saber antes de
 *   qualquer cirurgia"): enviado ontem à noite ao Paulo Henrique, esperando a resposta.
 *
 * A clínica usa o financeiro (`usaFinanceiro`), e a Marina, dona, lê o caixa (`financeiro.ler`): o
 * detalhe traz a conta com número, total e recebido, como a API manda para quem lê o caixa.
 */
import type {
  ContaDoOrcamentoDto,
  DecisaoDoOrcamento,
  FaseDoOrcamento,
  ItemDaTabelaDoOrcamentoDto,
  ItemDoOrcamentoDto,
  KindDoItemDoOrcamento,
  OrcamentoDetalheDto,
} from '@/service/contrato/openapi'

import { paciente } from '../base/cadastro'
import { diasEntre, hoje, instante, somarDias } from '../relogio'

/* ------------------------------------------------------------------------------- a tabela */

/** A tabela de preços da Vila Madalena Pet. A Marina é dona: troca o preço de qualquer item. */
export const TABELA: ItemDaTabelaDoOrcamentoDto[] = [
  item('demo-preco-consulta', 'SERVICO', 'Consulta clínica', 18000, false, 'demo-tipo-consulta'),
  item('demo-preco-hemograma', 'SERVICO', 'Hemograma completo', 8500),
  item('demo-preco-bioquimico', 'SERVICO', 'Perfil bioquímico (renal e hepático)', 14000),
  item('demo-preco-radiografia', 'SERVICO', 'Radiografia de tórax e pescoço', 22000),
  item('demo-preco-castracao', 'PROCEDIMENTO', 'Castração (fêmea, até 15 kg)', 95000),
  item('demo-preco-castracao-macho', 'PROCEDIMENTO', 'Castração (macho, acima de 25 kg)', 125000),
  item('demo-preco-alaplastia', 'PROCEDIMENTO', 'Alaplastia (correção das narinas)', 148000),
  item(
    'demo-preco-palatoplastia',
    'PROCEDIMENTO',
    'Palatoplastia (encurtamento do palato mole)',
    220000,
  ),
  item('demo-preco-stent', 'PROCEDIMENTO', 'Implante de stent traqueal (com fluoroscopia)', 420000),
  item('demo-preco-protese', 'PRODUTO', 'Stent traqueal (prótese)', 680000),
  item('demo-preco-diaria', 'DIARIA_HOTEL', 'Diária de internação', 32000),
  item('demo-preco-analgesico', 'PRODUTO', 'Analgésico (5 dias)', 4500),
  item('demo-preco-colar', 'PRODUTO', 'Colar elizabetano', 5500),
  item('demo-preco-roupa', 'PRODUTO', 'Roupa cirúrgica', 8900),
  item('demo-preco-a-definir', 'PROCEDIMENTO', 'Procedimento (valor a definir)', 0, true),
]

function item(
  id: string,
  tipo: ItemDaTabelaDoOrcamentoDto['tipo'],
  nome: string,
  precoCentavos: number,
  precoLivre = false,
  tipoDeAtendimentoId: string | null = null,
): ItemDaTabelaDoOrcamentoDto {
  /* A Marina é dona: com `precos.gerir`, troca o preço de qualquer item. */
  return {
    id,
    tipo,
    nome,
    codigo: null,
    unidade: 'un',
    precoCentavos,
    precoLivre,
    podeTrocarPreco: true,
    tipoDeAtendimentoId,
  }
}

/* ------------------------------------------------------------------------------- os orçamentos */

export type Orcamento = Omit<
  OrcamentoDetalheDto,
  'itens' | 'versaoLida' | 'conta' | 'contaAberta' | 'usaFinanceiro'
> & {
  /** Os itens de cada versão (a enviada não muda mais; a respondida traz a decisão de cada item). */
  versoes: Map<number, ItemDoOrcamentoDto[]>
  /** A conta que a aprovação abriu no caixa (origem ORCAMENTO), com os itens aprovados. */
  conta: ContaDoOrcamentoDto | null
}

export const ORCAMENTOS: Orcamento[] = []

/** O próximo número de orçamento da clínica e o próximo id de item. */
export const SEQUENCIA = { numero: 1, item: 1 }

export function somar(itens: readonly { totalCentavos: number }[]) {
  return itens.reduce((soma, i) => soma + i.totalCentavos, 0)
}

/** O resumo (SHA-256 na API) da versão enviada; na demonstração, um texto do mesmo tamanho. */
export function hashDaVersao(id: string, versao: number) {
  return `demo${id}v${versao}`.padEnd(64, '0')
}

/** O primeiro instante já vencido: o orçamento vale até o fim do último dia de validade. */
export function validadeAPartirDe(diaDoEnvio: string, validadeDias: number) {
  return instante(somarDias(diaDoEnvio, validadeDias + 1), '00:00')
}

/* ---------------------------------------------------------------------- a história da clínica */

type ItemDaHistoria = {
  /** O item da tabela de preços: a descrição e o preço do envio saem dele. */
  tabela: string
  fase: FaseDoOrcamento
  kind: KindDoItemDoOrcamento
  quantidade?: number
  obrigatorio?: boolean
  /** A data sugerida, em dias a partir de hoje. */
  em?: number
  /** O responsável desmarcou este item na aprovação. */
  recusado?: boolean
}

type Historia = {
  id: string
  pacienteId: string
  titulo: string
  observacao: string
  validadeDias: number
  /** O dia (a partir de hoje) e as horas em que o rascunho nasceu e foi enviado. */
  dia: number
  criadoAs: string
  enviadoAs: string
  itens: ItemDaHistoria[]
  /** A resposta no app: o dia (a partir de hoje), a hora e se recusou o orçamento inteiro. */
  resposta?: { dia: number; as: string; recusou?: boolean }
  /** A conta aberta pela aprovação: o número no caixa e o que a recepção já recebeu. */
  conta?: { numero: number; recebidoCentavos: number }
}

const HISTORIAS: Historia[] = [
  {
    id: 'demo-orcamento-frida',
    pacienteId: 'demo-pac-019',
    titulo: 'Alaplastia (correção das narinas)',
    observacao:
      'Jejum de 8 horas antes da cirurgia. Os exames pré-anestésicos são coletados até 3 dias antes. Depois da cirurgia, colar elizabetano por 10 dias.',
    validadeDias: 15,
    dia: -10,
    criadoAs: '15:35',
    enviadoAs: '15:52',
    itens: [
      { tabela: 'demo-preco-hemograma', fase: 'EXAMES', kind: 'EXAME', em: -3 },
      { tabela: 'demo-preco-bioquimico', fase: 'EXAMES', kind: 'EXAME', em: -3 },
      {
        tabela: 'demo-preco-alaplastia',
        fase: 'CIRURGIA',
        kind: 'PROCEDIMENTO',
        obrigatorio: true,
        em: 0,
      },
      { tabela: 'demo-preco-analgesico', fase: 'POS', kind: 'MEDICAMENTO', em: 0 },
      { tabela: 'demo-preco-colar', fase: 'POS', kind: 'OUTRO', em: 0 },
    ],
    resposta: { dia: -9, as: '21:05' },
    /* Os exames da coleta, há três dias, já foram pagos no caixa. */
    conta: { numero: 287, recebidoCentavos: 22500 },
  },
  {
    id: 'demo-orcamento-tobias',
    pacienteId: 'demo-pac-018',
    titulo: 'Stent para o colapso de traqueia',
    observacao:
      'O stent é a opção para as crises que voltarem mesmo com o remédio. O procedimento é feito com anestesia geral e pede 2 dias de internação depois.',
    validadeDias: 30,
    dia: -6,
    criadoAs: '11:20',
    enviadoAs: '11:34',
    itens: [
      { tabela: 'demo-preco-hemograma', fase: 'EXAMES', kind: 'EXAME' },
      { tabela: 'demo-preco-bioquimico', fase: 'EXAMES', kind: 'EXAME' },
      { tabela: 'demo-preco-radiografia', fase: 'EXAMES', kind: 'EXAME' },
      { tabela: 'demo-preco-stent', fase: 'CIRURGIA', kind: 'PROCEDIMENTO', obrigatorio: true },
      { tabela: 'demo-preco-protese', fase: 'CIRURGIA', kind: 'OUTRO', obrigatorio: true },
      { tabela: 'demo-preco-diaria', fase: 'INTERNACAO', kind: 'DIARIA', quantidade: 2 },
      { tabela: 'demo-preco-analgesico', fase: 'POS', kind: 'MEDICAMENTO' },
    ],
    resposta: { dia: -5, as: '20:42', recusou: true },
  },
  {
    id: 'demo-orcamento-duque',
    pacienteId: 'demo-pac-002-2',
    titulo: 'Castração e exames pré-operatórios',
    observacao:
      'Jejum de 8 horas antes da cirurgia. Os exames são coletados na manhã da cirurgia. A diária só é usada se ele precisar passar a noite em observação.',
    validadeDias: 15,
    dia: -2,
    criadoAs: '17:05',
    enviadoAs: '17:18',
    itens: [
      { tabela: 'demo-preco-hemograma', fase: 'EXAMES', kind: 'EXAME', em: 0 },
      { tabela: 'demo-preco-bioquimico', fase: 'EXAMES', kind: 'EXAME', em: 0 },
      {
        tabela: 'demo-preco-castracao-macho',
        fase: 'CIRURGIA',
        kind: 'PROCEDIMENTO',
        obrigatorio: true,
        em: 0,
      },
      { tabela: 'demo-preco-diaria', fase: 'INTERNACAO', kind: 'DIARIA', em: 0, recusado: true },
      { tabela: 'demo-preco-analgesico', fase: 'POS', kind: 'MEDICAMENTO', em: 0 },
      { tabela: 'demo-preco-colar', fase: 'POS', kind: 'OUTRO', em: 0 },
      { tabela: 'demo-preco-roupa', fase: 'POS', kind: 'OUTRO', em: 0, recusado: true },
    ],
    resposta: { dia: -1, as: '19:48' },
    /* O Duque vai para casa depois da alta: a recepção cobra na saída. */
    conta: { numero: 301, recebidoCentavos: 0 },
  },
  {
    id: 'demo-orcamento-chico',
    pacienteId: 'demo-pac-008',
    titulo: 'Cirurgia das vias aéreas (narinas e palato)',
    observacao:
      'A cirurgia é marcada quando o Chico estiver estável, sem febre e fora do oxigênio. Depois dela, ele fica 2 dias internado em observação.',
    validadeDias: 15,
    dia: -1,
    criadoAs: '21:10',
    enviadoAs: '21:26',
    itens: [
      { tabela: 'demo-preco-radiografia', fase: 'EXAMES', kind: 'EXAME' },
      {
        tabela: 'demo-preco-alaplastia',
        fase: 'CIRURGIA',
        kind: 'PROCEDIMENTO',
        obrigatorio: true,
      },
      {
        tabela: 'demo-preco-palatoplastia',
        fase: 'CIRURGIA',
        kind: 'PROCEDIMENTO',
        obrigatorio: true,
      },
      { tabela: 'demo-preco-diaria', fase: 'INTERNACAO', kind: 'DIARIA', quantidade: 2 },
      { tabela: 'demo-preco-analgesico', fase: 'POS', kind: 'MEDICAMENTO' },
      { tabela: 'demo-preco-colar', fase: 'POS', kind: 'OUTRO' },
    ],
  },
]

/** Monta o orçamento de uma história como a API o guarda: enviado, e respondido quando houve. */
function semear(h: Historia, dia: string) {
  const pet = paciente(h.pacienteId)
  if (!pet) return
  const diaDoEnvio = somarDias(dia, h.dia)
  const enviadoEm = instante(diaDoEnvio, h.enviadoAs)
  const resposta = h.resposta

  const itens: ItemDoOrcamentoDto[] = []
  for (const [ordem, i] of h.itens.entries()) {
    const linha = TABELA.find((t) => t.id === i.tabela)
    if (!linha) continue
    const quantidade = i.quantidade ?? 1
    itens.push({
      id: `demo-item-orcamento-${SEQUENCIA.item++}`,
      ordem,
      fase: i.fase,
      dataSugerida: i.em === undefined ? null : somarDias(dia, i.em),
      kind: i.kind,
      itemCobravelId: linha.id,
      exameId: null,
      tipoDeAtendimentoId: null,
      descricao: linha.nome,
      quantidade,
      precoUnitarioCentavos: linha.precoCentavos,
      precoDaTabela: true,
      totalCentavos: quantidade * linha.precoCentavos,
      obrigatorio: i.obrigatorio ?? false,
      decisao: resposta ? (resposta.recusou || i.recusado ? 'RECUSADO' : 'APROVADO') : null,
    })
  }

  /* A decisão como a API calcula: nada marcado recusa; tudo marcado aprova; o resto, em parte. */
  const aprovados = itens.filter((i) => i.decisao === 'APROVADO')
  const decisao: DecisaoDoOrcamento | null = !resposta
    ? null
    : !aprovados.length
      ? 'RECUSADO'
      : aprovados.length === itens.length
        ? 'APROVADO'
        : 'APROVADO_PARCIAL'
  const totalAprovado = decisao ? somar(aprovados) : null
  const decididoEm = resposta ? instante(somarDias(dia, resposta.dia), resposta.as) : null
  const numero = SEQUENCIA.numero++

  ORCAMENTOS.push({
    id: h.id,
    numero,
    versao: 1,
    status: decisao ?? 'ENVIADO',
    titulo: h.titulo,
    pacienteId: pet.id,
    pacienteNome: pet.nome,
    totalCentavos: somar(itens),
    validadeAte: validadeAPartirDe(diaDoEnvio, h.validadeDias),
    enviadoEm,
    decididoEm,
    totalAprovadoCentavos: totalAprovado,
    criadoEm: instante(diaDoEnvio, h.criadoAs),
    atualizadoEm: decididoEm ?? enviadoEm,
    atendimentoId: null,
    observacao: h.observacao,
    validadeDias: h.validadeDias,
    hash: hashDaVersao(h.id, 1),
    publicadoEm: enviadoEm,
    canceladoEm: null,
    motivoCancelamento: null,
    decisoes:
      decisao && decididoEm && totalAprovado !== null
        ? [
            {
              versao: 1,
              decisao,
              totalAprovadoCentavos: totalAprovado,
              decididoEm,
              canal: 'APP',
              hash: hashDaVersao(`${h.id}-resposta`, 1),
            },
          ]
        : [],
    conta:
      h.conta && totalAprovado && decisao !== 'RECUSADO'
        ? {
            comandaId: `demo-conta-${h.conta.numero}`,
            numero: h.conta.numero,
            status: 'ABERTA',
            totalCentavos: totalAprovado,
            recebidoCentavos: h.conta.recebidoCentavos,
          }
        : null,
    versoes: new Map([[1, itens]]),
  })
}

function semearOrcamentos() {
  const dia = hoje()
  for (const h of HISTORIAS) semear(h, dia)
}

semearOrcamentos()

/* ------------------------------------------------------------------------- o aviso do sino */

export type RespostaDoOrcamento = {
  orcamentoId: string
  numero: number
  versao: number
  decisao: DecisaoDoOrcamento
  decididoEm: string
  /** A resposta de mais de um dia atrás já foi lida no sino. */
  lida: boolean
}

/**
 * As respostas do responsável, para o aviso `ORCAMENTO_RESPONDIDO` do sino da equipe (`dados`:
 * `orcamentoId`, `numero`, `versao` e `decisao`, como a API manda).
 */
export function respostasDosOrcamentos(): RespostaDoOrcamento[] {
  const dia = hoje()
  return ORCAMENTOS.flatMap((o) =>
    o.decisoes.map((d) => ({
      orcamentoId: o.id,
      numero: o.numero,
      versao: d.versao,
      decisao: d.decisao,
      decididoEm: d.decididoEm,
      lida: diasEntre(d.decididoEm.slice(0, 10), dia) > 1,
    })),
  )
}
