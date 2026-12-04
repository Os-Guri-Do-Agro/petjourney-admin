/**
 * O financeiro da clínica pela API (dezembro de 2026, guia "financeiro da clínica (núcleo)").
 *
 * - Existe para todo parceiro com módulo Clínica **ou** Hotel, sem ativação. Todas as rotas aceitam
 *   `?parceiroId=` quando a pessoa tem mais de um parceiro.
 * - Todo valor vai e volta em **centavos** (inteiro); percentual em pontos-base (`1000` = 10%).
 * - Datas de negócio (`competencia`, `vencimento`, `dia`, `de`, `ate`) são `AAAA-MM-DD` no fuso da
 *   clínica.
 * - A mensagem do erro (`message`) já vem no idioma do pedido; a tela decide pelo `codigo`.
 */
import { apiFetch, apiFetchArquivo } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  AbrirCaixaDto,
  AbrirComandaDto,
  BaixarParcelaDto,
  CaixaAtualDto,
  CategoriaDto,
  CategoriaFinanceiraDto,
  ChavePixDoCaixaDto,
  ChavePixDto,
  ComandaAbertaDto,
  ComandaDetalheDto,
  ComandaFechadaDto,
  ComandaNaListaDto,
  ContaFinanceiraDto,
  ConvenioDto,
  CrediarioDto,
  CriarCategoriaDto,
  CriarChavePixDto,
  CriarFornecedorDto,
  CriarContaFinanceiraDto,
  CriarItemCobravelDto,
  CriarMaquininhaDto,
  CriarTaxaDto,
  DescontoDaComandaDto,
  EditarCategoriaDto,
  EditarFornecedorDto,
  EditarChavePixDto,
  EditarItemCobravelDto,
  EditarItemDaComandaDto,
  EditarMaquininhaDto,
  EditarTaxaDto,
  FecharCaixaDto,
  FornecedorDto,
  HaverDoClienteDto,
  ItemCobravelDto,
  ItemDaComandaDto,
  ItemParaComandaDto,
  LancamentoDaSessaoDto,
  LinkDoReciboRespostaDto,
  ListaDeChavesDoCaixaDto,
  ListaDeChavesDto,
  MaquininhaDto,
  MovimentoDeCaixaDto,
  PagamentoNaContaDto,
  PaginaAReceberDto,
  PaginaDeComandasDto,
  PaginaDeFornecedoresDto,
  PaginaDePrecosDto,
  PaginaDeSessoesDto,
  ParcelaAReceberDto,
  ReceberDto,
  RecebimentoDto,
  RecebimentoRegistradoDto,
  ResumoDaComandaDto,
  ResumoDoDiaDto,
  ServicoDoHotelNaTabelaDto,
  SessaoDeCaixaDto,
  TaxaDto,
  TotalPorFormaDto,
} from '../contrato/openapi'

type ParceiroQuery = { parceiroId?: string | null }

export const FINANCEIRO = '/parceiro/portal/financeiro'

/* ------------------------------------------------------------------------- tabela de preços */

export type ItemDePreco = ItemCobravelDto
export type PaginaDePrecos = PaginaDePrecosDto
export type ServicoDoHotelNaTabela = ServicoDoHotelNaTabelaDto
export type NovoItemDePreco = CriarItemCobravelDto
export type EdicaoDoItemDePreco = EditarItemCobravelDto
export type TipoDeItem = ItemCobravelDto['tipo']

/** Os tipos que a clínica cadastra na tabela. A diária do hotel tem preço na casa do hotel. */
export const TIPOS_DE_ITEM: readonly TipoDeItem[] = [
  'SERVICO',
  'PROCEDIMENTO',
  'VACINA',
  'PRODUTO',
  'OUTRO',
]

/** Preço e custo vão de 0 a R$ 1.000.000,00 (em centavos). */
export const PRECO_MAX_CENTAVOS = 100_000_000
/** Nome até 120 letras, código até 40, unidade até 10. */
export const NOME_DO_ITEM_MAX = 120
export const CODIGO_DO_ITEM_MAX = 40
export const UNIDADE_DO_ITEM_MAX = 10
/** A lista vem em páginas de 100 itens, por nome. */
export const PRECOS_POR_PAGINA = 100

/* ------------------------------------------------------------------------------- utilidades */

export function comQuery(
  caminho: string,
  query: Record<string, string | number | boolean | null | undefined>,
) {
  const busca = new URLSearchParams()

  for (const [chave, valor] of Object.entries(query)) {
    if (valor !== undefined && valor !== null && valor !== '') busca.set(chave, String(valor))
  }

  const texto = busca.toString()

  return texto ? `${caminho}?${texto}` : caminho
}

export function doParceiro(caminho: string, params?: ParceiroQuery) {
  return comQuery(caminho, { parceiroId: params?.parceiroId })
}

export async function dados<T>(promise: Promise<ApiEnvelope<T>>) {
  return (await promise).data
}

export function json(metodo: string, corpo: unknown): RequestInit {
  return { method: metodo, body: JSON.stringify(corpo) }
}

/* ------------------------------------------------------------------------------------ rotas */

/**
 * `GET /financeiro/precos` (caixa.operar): 100 por página, por nome, com `temMais`. O custo só vem
 * para `precos.gerir` ou `financeiro.ler` (ausente para o resto). Os serviços do hotel vêm à parte,
 * em `doHotel`, só leitura.
 */
export function listarPrecos(
  filtro: {
    q?: string
    tipo?: TipoDeItem | null
    incluirInativos?: boolean
    pagina?: number
  },
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDePrecos>>(
      comQuery(`${FINANCEIRO}/precos`, {
        parceiroId: params?.parceiroId,
        q: filtro.q?.trim(),
        tipo: filtro.tipo,
        incluirInativos: filtro.incluirInativos ? true : undefined,
        pagina: filtro.pagina && filtro.pagina > 1 ? filtro.pagina : undefined,
      }),
    ),
  )
}

/** `POST /financeiro/precos` (precos.gerir): até 5.000 itens por clínica. */
export function criarItemDePreco(corpo: NovoItemDePreco, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ItemDePreco>>(
      doParceiro(`${FINANCEIRO}/precos`, params),
      json('POST', corpo),
    ),
  )
}

/**
 * `PATCH /financeiro/precos/:id` (precos.gerir): só o que mudou. Preço e custo vão ao histórico (as
 * contas já lançadas ficam com o preço da hora). `ativo: false` desativa, não apaga.
 */
export function editarItemDePreco(id: string, corpo: EdicaoDoItemDePreco, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ItemDePreco>>(
      doParceiro(`${FINANCEIRO}/precos/${encodeURIComponent(id)}`, params),
      json('PATCH', corpo),
    ),
  )
}

/* -------------------------------------------------------------- contas da clínica (cofre e bancos) */

export type ContaFinanceira = ContaFinanceiraDto
export type NovaContaFinanceira = CriarContaFinanceiraDto
export type TipoDeContaFinanceira = ContaFinanceiraDto['tipo']

/** A ordem em que a tela mostra e oferece os tipos: banco é o que a clínica mais cadastra. */
export const TIPOS_DE_CONTA: readonly TipoDeContaFinanceira[] = ['BANCO', 'COFRE', 'CAIXA', 'OUTRA']

/** Nome até 60 letras, agência até 10, número até 20; até 50 contas por clínica. */
export const NOME_DA_CONTA_MAX = 60
export const AGENCIA_MAX = 10
export const NUMERO_DA_CONTA_MAX = 20

/**
 * `GET /financeiro/contas` (caixa.operar): a gaveta, o cofre e os bancos (as iniciais nascem
 * sozinhas). É a lista para **escolher** a conta (recebimento, pagamento, transferência); o
 * `saldoCentavos` só vem para `financeiro.ler`.
 */
export function listarContasFinanceiras(params?: ParceiroQuery) {
  return dados(apiFetch<ApiEnvelope<ContaFinanceira[]>>(doParceiro(`${FINANCEIRO}/contas`, params)))
}

/** `POST /financeiro/contas` (financeiro.gerir): `padrao` tira a padrão anterior do mesmo tipo. */
export function criarContaFinanceira(corpo: NovaContaFinanceira, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ContaFinanceira>>(
      doParceiro(`${FINANCEIRO}/contas`, params),
      json('POST', corpo),
    ),
  )
}

/* --------------------------------------------------------------------------- plano de contas */

/** O grupo do DRE onde a categoria cai. */
export type GrupoDoDre = CategoriaFinanceiraDto['grupo']
/** A categoria na leitura do plano (`GET /categorias`, do núcleo). */
export type Categoria = CategoriaFinanceiraDto & { ordem?: number }
export type CategoriaSalva = CategoriaDto
export type NovaCategoria = CriarCategoriaDto
export type EdicaoDaCategoria = EditarCategoriaDto

/** A ordem dos grupos no DRE: do que entra ao que fica fora do resultado. */
export const GRUPOS_DO_DRE: readonly GrupoDoDre[] = [
  'RECEITA',
  'CUSTO',
  'DESPESA_FIXA',
  'DESPESA_VARIAVEL',
  'IMPOSTO',
  'FORA_DO_RESULTADO',
]

/** Nome até 60 letras, único no grupo; até 300 categorias por clínica. */
export const NOME_DA_CATEGORIA_MAX = 60

/**
 * `GET /financeiro/categorias` (caixa.operar): o plano de contas inteiro (com as desativadas). O
 * plano inicial, com as categorias do sistema (`chaveSistema`), nasce na primeira leitura.
 */
export function listarCategorias(params?: ParceiroQuery) {
  return dados(apiFetch<ApiEnvelope<Categoria[]>>(doParceiro(`${FINANCEIRO}/categorias`, params)))
}

/**
 * `POST /financeiro/categorias` (financeiro.gerir): um nível só de subcategoria (a pai é do mesmo
 * grupo, ativa e de primeiro nível). Recusas: `CATEGORIA_DUPLICADA` (nome no grupo),
 * `CATEGORIA_INVALIDA` (`NIVEL`, `OUTRO_GRUPO`, `INATIVA`), `FINANCEIRO_LIMITE` (300).
 */
export function criarCategoria(corpo: NovaCategoria, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<CategoriaSalva>>(
      doParceiro(`${FINANCEIRO}/categorias`, params),
      json('POST', corpo),
    ),
  )
}

/**
 * `PATCH /financeiro/categorias/:id` (financeiro.gerir): a do sistema só renomeia (`SISTEMA`); a
 * usada não troca de grupo (`EM_USO`); com subcategoria não troca de grupo, não vira
 * subcategoria e, com uma ativa, não se desativa (`TEM_SUBCATEGORIAS`). Não se apaga.
 */
export function editarCategoria(id: string, corpo: EdicaoDaCategoria, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<CategoriaSalva>>(
      doParceiro(`${FINANCEIRO}/categorias/${encodeURIComponent(id)}`, params),
      json('PATCH', corpo),
    ),
  )
}

/* ------------------------------------------------------------------------------ fornecedores */

export type Fornecedor = FornecedorDto
export type PaginaDeFornecedores = PaginaDeFornecedoresDto
export type NovoFornecedor = CriarFornecedorDto
/** Só o que mudou; `null` limpa os opcionais; `ativo: false` desativa. */
export type EdicaoDoFornecedor = EditarFornecedorDto
export type SituacaoDoFornecedor = 'ATIVOS' | 'INATIVOS' | 'TODOS'

export const SITUACOES_DO_FORNECEDOR: readonly SituacaoDoFornecedor[] = [
  'ATIVOS',
  'INATIVOS',
  'TODOS',
]

/** Nome até 120; documento até 20 (com pontuação); e-mail até 254; telefone de 10 a 15 dígitos. */
export const NOME_DO_FORNECEDOR_MAX = 120
export const DOCUMENTO_DO_FORNECEDOR_MAX = 20
export const EMAIL_DO_FORNECEDOR_MAX = 254
export const TELEFONE_DO_FORNECEDOR_MAX = 25
export const OBSERVACAO_DO_FORNECEDOR_MAX = 500
/** A busca vai por parte do nome (sem acento e sem caixa) ou do documento, até 60 letras. */
export const BUSCA_DO_FORNECEDOR_MAX = 60

function doFornecedor(id: string) {
  return `${FINANCEIRO}/fornecedores/${encodeURIComponent(id)}`
}

/**
 * `GET /fornecedores` (financeiro.ler): por nome, 20 por página pelo cursor (`proximoCursor`, com a
 * mesma busca e situação). Padrão: os ativos.
 */
export function listarFornecedores(
  filtro: {
    busca?: string | null
    situacao?: SituacaoDoFornecedor | null
    cursor?: string | null
  } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDeFornecedores>>(
      comQuery(`${FINANCEIRO}/fornecedores`, {
        parceiroId: params?.parceiroId,
        busca: filtro.busca?.trim() || undefined,
        situacao: filtro.situacao,
        cursor: filtro.cursor,
      }),
    ),
  )
}

/** `GET /fornecedores/:id` (financeiro.ler): um fornecedor (o "abrir o existente" do duplicado). */
export function obterFornecedor(id: string, params?: ParceiroQuery) {
  return dados(apiFetch<ApiEnvelope<Fornecedor>>(doParceiro(doFornecedor(id), params)))
}

/**
 * `POST /fornecedores` (financeiro.gerir): o documento volta só com dígitos (e letras maiúsculas
 * no CNPJ novo). Recusas: `FORNECEDOR_DOCUMENTO_INVALIDO` (dígito verificador),
 * `FORNECEDOR_DUPLICADO` (com `fornecedorId` do que já existe), `FINANCEIRO_LIMITE`.
 */
export function criarFornecedor(corpo: NovoFornecedor, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Fornecedor>>(
      doParceiro(`${FINANCEIRO}/fornecedores`, params),
      json('POST', corpo),
    ),
  )
}

/** `PATCH /fornecedores/:id` (financeiro.gerir): as mesmas recusas do cadastro. */
export function editarFornecedor(id: string, corpo: EdicaoDoFornecedor, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Fornecedor>>(doParceiro(doFornecedor(id), params), json('PATCH', corpo)),
  )
}

/** `DELETE /fornecedores/:id` (financeiro.gerir): só sem conta nem recorrência ligada (`FORNECEDOR_EM_USO`). */
export async function apagarFornecedor(id: string, params?: ParceiroQuery) {
  await apiFetch<unknown>(doParceiro(doFornecedor(id), params), { method: 'DELETE' })
}

/* ---------------------------------------------------------------------- maquininhas e taxas */

export type Maquininha = MaquininhaDto
export type TaxaDaMaquininha = TaxaDto
export type NovaMaquininha = CriarMaquininhaDto
export type EdicaoDaMaquininha = EditarMaquininhaDto
export type NovaTaxa = CriarTaxaDto
export type EdicaoDaTaxa = EditarTaxaDto
export type Adquirente = MaquininhaDto['adquirente']
export type ModalidadeDeCartao = TaxaDto['modalidade']
export type Bandeira = NonNullable<CriarTaxaDto['bandeira']>

export const ADQUIRENTES: readonly Adquirente[] = [
  'STONE',
  'CIELO',
  'REDE',
  'GETNET',
  'PAGSEGURO',
  'MERCADO_PAGO',
  'SUMUP',
  'SAFRAPAY',
  'INFINITEPAY',
  'TON',
  'VERO',
  'OUTRA',
]

export const MODALIDADES: readonly ModalidadeDeCartao[] = [
  'DEBITO',
  'CREDITO_A_VISTA',
  'CREDITO_PARCELADO',
]

export const BANDEIRAS: readonly Bandeira[] = [
  'VISA',
  'MASTERCARD',
  'ELO',
  'AMEX',
  'HIPERCARD',
  'HIPER',
  'CABAL',
  'DINERS',
  'DISCOVER',
  'JCB',
  'OUTRA',
]

/** Taxa de 0 a 20% (2000 pontos-base); prazo D+0 a D+400; parcelado de 2 a 24 vezes. */
export const TAXA_MAX_BP = 2000
export const PRAZO_MAX_DIAS = 400
export const PARCELAS_MIN = 2
export const PARCELAS_MAX = 24
export const NOME_DA_MAQUININHA_MAX = 60

function daMaquininha(id: string, resto = '') {
  return `${FINANCEIRO}/maquininhas/${encodeURIComponent(id)}${resto}`
}

/**
 * `GET /financeiro/maquininhas` (caixa.operar): até 50. As taxas, a conta e a antecipação só vêm
 * para `financeiro.ler`; a recepção vê nome, adquirente e se está ativa, para escolher no balcão.
 */
export function listarMaquininhas(
  filtro: { incluirInativos?: boolean } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Maquininha[]>>(
      comQuery(`${FINANCEIRO}/maquininhas`, {
        parceiroId: params?.parceiroId,
        incluirInativos: filtro.incluirInativos ? true : undefined,
      }),
    ),
  )
}

/** `POST /financeiro/maquininhas` (financeiro.gerir); nome único na clínica. */
export function criarMaquininha(corpo: NovaMaquininha, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Maquininha>>(
      doParceiro(`${FINANCEIRO}/maquininhas`, params),
      json('POST', corpo),
    ),
  )
}

/** `PATCH /financeiro/maquininhas/:id` (financeiro.gerir): `ativa: false` some do balcão. */
export function editarMaquininha(id: string, corpo: EdicaoDaMaquininha, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Maquininha>>(doParceiro(daMaquininha(id), params), json('PATCH', corpo)),
  )
}

/**
 * `POST /financeiro/maquininhas/:id/taxas` (financeiro.gerir). Débito e crédito à vista sem
 * parcelas; parcelado de 2 a 24. Faixas da mesma modalidade e bandeira não se cruzam
 * (`MAQUININHA_TAXA_SOBREPOSTA` com o `taxaId` da que já existe). Vale para as vendas novas.
 */
export function criarTaxa(maquininhaId: string, corpo: NovaTaxa, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<TaxaDaMaquininha>>(
      doParceiro(daMaquininha(maquininhaId, '/taxas'), params),
      json('POST', corpo),
    ),
  )
}

/** `PATCH /financeiro/maquininhas/:id/taxas/:taxaId`: faixa, taxa e prazo (modalidade e bandeira não mudam). */
export function editarTaxa(
  maquininhaId: string,
  taxaId: string,
  corpo: EdicaoDaTaxa,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<TaxaDaMaquininha>>(
      doParceiro(daMaquininha(maquininhaId, `/taxas/${encodeURIComponent(taxaId)}`), params),
      json('PATCH', corpo),
    ),
  )
}

/** `DELETE /financeiro/maquininhas/:id/taxas/:taxaId` (204). */
export function removerTaxa(maquininhaId: string, taxaId: string, params?: ParceiroQuery) {
  return apiFetch<void>(
    doParceiro(daMaquininha(maquininhaId, `/taxas/${encodeURIComponent(taxaId)}`), params),
    { method: 'DELETE' },
  )
}

/* ---------------------------------------------------------------------------- caixa (sessões) */

export type SessaoDeCaixa = SessaoDeCaixaDto
export type CaixaAtual = CaixaAtualDto
export type LancamentoDaSessao = LancamentoDaSessaoDto
export type TotalPorForma = TotalPorFormaDto
export type FormaDePagamento = TotalPorFormaDto['forma']
export type TipoDeLancamento = LancamentoDaSessaoDto['tipo']
export type StatusDaSessao = SessaoDeCaixaDto['status']
export type PaginaDeSessoes = PaginaDeSessoesDto

export const STATUS_DA_SESSAO: readonly StatusDaSessao[] = ['ABERTA', 'FECHADA', 'CONFERIDA']

/** Fundo de troco até R$ 100.000,00; observação do fechamento até 500 letras. */
export const FUNDO_DE_TROCO_MAX_CENTAVOS = 10_000_000
export const OBSERVACAO_DO_CAIXA_MAX = 500

function daSessao(id: string, resto = '') {
  return `${FINANCEIRO}/caixa/${encodeURIComponent(id)}${resto}`
}

/** `GET /financeiro/caixa/atual` (caixa.operar): o caixa aberto de quem pede, ou `sessao: null`. */
export function obterCaixaAtual(params?: ParceiroQuery) {
  return dados(apiFetch<ApiEnvelope<CaixaAtual>>(doParceiro(`${FINANCEIRO}/caixa/atual`, params)))
}

/** `GET /financeiro/caixa/:id` (caixa.operar): a sessão com o livro dela (`lancamentos`, até 500). */
export function obterSessaoDeCaixa(id: string, params?: ParceiroQuery) {
  return dados(apiFetch<ApiEnvelope<SessaoDeCaixa>>(doParceiro(daSessao(id), params)))
}

/** Observação da conferência até 500 letras. */
export const OBSERVACAO_DA_CONFERENCIA_MAX = 500

/**
 * `POST /financeiro/caixa/:id/conferir` (financeiro.gerir): confere a sessão FECHADA, com
 * observação opcional; ela passa a CONFERIDA com quem e quando. Aberta: `CAIXA_NAO_FECHADO`.
 */
export function conferirCaixa(id: string, corpo: { observacao?: string }, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<SessaoDeCaixa>>(
      doParceiro(daSessao(id, '/conferir'), params),
      json('POST', corpo),
    ),
  )
}

/**
 * `GET /financeiro/caixa/sessoes` (financeiro.ler): as sessões de todas as pessoas, da mais recente,
 * pelo dia da abertura (`de`..`ate`, padrão 30 dias, até 366), com `proximoCursor`. O cursor vale
 * só com os mesmos filtros.
 */
export function listarSessoesDeCaixa(
  filtro: {
    status?: StatusDaSessao | null
    de?: string | null
    ate?: string | null
    cursor?: string | null
  },
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDeSessoes>>(
      comQuery(`${FINANCEIRO}/caixa/sessoes`, {
        parceiroId: params?.parceiroId,
        status: filtro.status,
        de: filtro.de,
        ate: filtro.ate,
        cursor: filtro.cursor,
      }),
    ),
  )
}

/**
 * `POST /financeiro/caixa/abrir` (caixa.operar): o fundo de troco contado na abertura; a gaveta é a
 * padrão quando não vem `contaFinanceiraId`. Um caixa aberto por pessoa (`CAIXA_JA_ABERTO`).
 */
export function abrirCaixa(corpo: AbrirCaixaDto, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<SessaoDeCaixa>>(
      doParceiro(`${FINANCEIRO}/caixa/abrir`, params),
      json('POST', corpo),
    ),
  )
}

/**
 * `POST /financeiro/caixa/:id/fechar` (caixa.operar): o dinheiro contado na gaveta, com o fundo. A
 * resposta grava o esperado (fundo + livro da sessão) e a diferença, que vira quebra de caixa.
 */
export function fecharCaixa(id: string, corpo: FecharCaixaDto, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<SessaoDeCaixa>>(
      doParceiro(daSessao(id, '/fechar'), params),
      json('POST', corpo),
    ),
  )
}

/* ------------------------------------------------------------------- contas do cliente (comandas) */

export type ContaNaLista = ComandaNaListaDto
export type PaginaDeContas = PaginaDeComandasDto
export type ContaDoCliente = ComandaDetalheDto
export type ResumoDaConta = ResumoDaComandaDto
export type ContaAberta = ComandaAbertaDto
export type ItemDaConta = ItemDaComandaDto
export type RecebimentoDaConta = RecebimentoDto
export type ParcelaAReceber = ParcelaAReceberDto
export type NovaConta = AbrirComandaDto
export type ItemParaConta = ItemParaComandaDto
export type EdicaoDoItemDaConta = EditarItemDaComandaDto
export type StatusDaConta = ComandaNaListaDto['status']
export type OrigemDaConta = ComandaNaListaDto['origem']

export const STATUS_DA_CONTA: readonly StatusDaConta[] = ['ABERTA', 'FECHADA', 'CANCELADA']
/** De 1 a 50 itens por lançamento; quantidade com até 3 casas decimais. */
export const ITENS_POR_LANCAMENTO_MAX = 50
export const OBSERVACAO_DA_CONTA_MAX = 500

function daConta(id: string, resto = '') {
  return `${FINANCEIRO}/comandas/${encodeURIComponent(id)}${resto}`
}

/**
 * `GET /financeiro/comandas` (caixa.operar): 50 por página, pelo cursor (`proximoCursor`). O período
 * é da abertura: padrão os 30 dias até hoje, no máximo 366.
 */
export function listarContas(
  filtro: {
    status?: StatusDaConta | null
    clienteId?: string | null
    de?: string | null
    ate?: string | null
    cursor?: string | null
  } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDeContas>>(
      comQuery(`${FINANCEIRO}/comandas`, {
        parceiroId: params?.parceiroId,
        status: filtro.status,
        clienteId: filtro.clienteId,
        de: filtro.de,
        ate: filtro.ate,
        cursor: filtro.cursor,
      }),
    ),
  )
}

/** `GET /financeiro/comandas/:id` (caixa.operar): itens, animais, pagamentos (com estornos) e parcelas. */
export function obterConta(id: string, params?: ParceiroQuery) {
  return dados(apiFetch<ApiEnvelope<ContaDoCliente>>(doParceiro(daConta(id), params)))
}

/**
 * `POST /financeiro/comandas` (caixa.operar): balcão (PDV) ou manual sem `origemId`; atendimento,
 * hotel e vacina com ele. Idempotente pela origem: a que já existia volta com `jaExistia`.
 */
export function abrirConta(corpo: NovaConta, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ContaAberta>>(
      doParceiro(`${FINANCEIRO}/comandas`, params),
      json('POST', corpo),
    ),
  )
}

/** `POST /financeiro/comandas/:id/itens` (caixa.operar): de 1 a 50 itens; avulso exige `precos.gerir`. */
export function lancarItens(id: string, itens: ItemParaConta[], params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ResumoDaConta>>(
      doParceiro(daConta(id, '/itens'), params),
      json('POST', { itens }),
    ),
  )
}

/** `PATCH /financeiro/comandas/:id/itens/:itemId` (caixa.operar), só com a conta ABERTA. */
export function editarItemDaConta(
  id: string,
  itemId: string,
  corpo: EdicaoDoItemDaConta,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ResumoDaConta>>(
      doParceiro(daConta(id, `/itens/${encodeURIComponent(itemId)}`), params),
      json('PATCH', corpo),
    ),
  )
}

/** `DELETE /financeiro/comandas/:id/itens/:itemId` (caixa.operar), só com a conta ABERTA. */
export function tirarItemDaConta(id: string, itemId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ResumoDaConta>>(
      doParceiro(daConta(id, `/itens/${encodeURIComponent(itemId)}`), params),
      { method: 'DELETE' },
    ),
  )
}

/* ------------------------------------------------------------------- receber na conta (pagamento) */

export type NovoRecebimento = ReceberDto
export type RecebimentoRegistrado = RecebimentoRegistradoDto
export type HaverDoCliente = HaverDoClienteDto
export type Convenio = ConvenioDto

/**
 * A forma de um pagamento que entra junto com outra ação (o confirmar e o check-out do hotel,
 * PJ-OJJOMM): os campos do pagamento da conta, sem o valor, que é a diferença do total pago.
 */
export type PagamentoNaConta = PagamentoNaContaDto

/** A ordem das formas no balcão: as do dia a dia primeiro. */
export const FORMAS_DE_RECEBER: readonly FormaDePagamento[] = [
  'DINHEIRO',
  'CARTAO_CREDITO',
  'CARTAO_DEBITO',
  'PIX',
  'TRANSFERENCIA',
  'CONVENIO',
  'CREDITO_DO_CLIENTE',
  'BOLETO',
  'OUTRO',
]

/** O motivo do cancelamento da conta vai de 10 a 300 letras. */
export const MOTIVO_DO_CANCELAMENTO_MIN = 10
export const MOTIVO_DO_CANCELAMENTO_MAX = 300

/**
 * `POST /financeiro/comandas/:id/cancelar` (caixa.operar; a fechada, só `financeiro.gerir`): só
 * com o pago em zero (`COMANDA_COM_RECEBIMENTO`: estornar antes) e sem nota fiscal viva
 * (`COMANDA_COM_NOTA_FISCAL`, com `notaFiscalId` e `statusDaNota`). Cancela também o Pix pendente
 * das parcelas dela.
 */
export function cancelarConta(id: string, motivo: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ResumoDaConta>>(
      doParceiro(daConta(id, '/cancelar'), params),
      json('POST', { motivo }),
    ),
  )
}

/** O motivo do estorno vai de 10 a 300 letras. */
export const MOTIVO_DO_ESTORNO_MIN = 10
export const MOTIVO_DO_ESTORNO_MAX = 300

/**
 * `POST /financeiro/recebimentos/:id/estornar` (financeiro.gerir): o pagamento não some, ganha uma
 * linha negativa (`estornoDeId`) e fica `estornado`; a conta volta a dever. Dinheiro sai do caixa
 * aberto de quem estorna. Repetido: `RECEBIMENTO_JA_ESTORNADO`; cartão ou convênio já liquidado na
 * conciliação: `FINANCEIRO_CONGELADO` (`reason` PARCELA_LIQUIDADA).
 */
export function estornarRecebimento(id: string, motivo: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<RecebimentoRegistrado>>(
      doParceiro(`${FINANCEIRO}/recebimentos/${encodeURIComponent(id)}/estornar`, params),
      json('POST', { motivo }),
    ),
  )
}

/**
 * `POST /financeiro/comandas/:id/recebimentos` (caixa.operar): um pagamento (o misto são várias
 * chamadas). A `chaveIdempotencia` nasce a cada pagamento e só se repete no reenvio do MESMO
 * pedido (queda de rede): aí volta `repetido: true` com o mesmo pagamento. Dinheiro pede caixa
 * aberto (`CAIXA_NAO_ABERTO`); cartão pede maquininha com taxa (`MAQUININHA_SEM_TAXA`).
 */
export function receberNaConta(id: string, corpo: NovoRecebimento, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<RecebimentoRegistrado>>(
      doParceiro(daConta(id, '/recebimentos'), params),
      json('POST', corpo),
    ),
  )
}

/* ------------------------------------------------------------------------------- a receber */

export type PaginaAReceber = PaginaAReceberDto
export type BaixaDeParcela = BaixarParcelaDto
export type SituacaoDaParcela = 'ABERTA' | 'ATRASADA' | 'LIQUIDADA' | 'CANCELADA'
export type TipoDeParcela = ParcelaAReceberDto['tipo']

export const SITUACOES_DA_PARCELA: readonly SituacaoDaParcela[] = [
  'ABERTA',
  'ATRASADA',
  'LIQUIDADA',
  'CANCELADA',
]
export const TIPOS_DE_PARCELA: readonly TipoDeParcela[] = ['CREDIARIO', 'CARTAO', 'CONVENIO']

/**
 * `GET /financeiro/a-receber` (caixa.operar): as parcelas por vencimento, com dias de atraso e multa
 * e juros sugeridos (`hoje` é o dia da clínica). Sem `financeiro.ler` (a recepção), exige
 * `clienteId` (`SEM_PERMISSAO` / A_RECEBER_SEM_CLIENTE) e as parcelas vêm sem taxa nem líquido.
 * `situacao=ATRASADA`: crediário aberto vencido. Período padrão até 90 dias à frente; cursor de 50.
 */
export function listarAReceber(
  filtro: {
    situacao?: SituacaoDaParcela | null
    tipo?: TipoDeParcela | null
    clienteId?: string | null
    de?: string | null
    ate?: string | null
    cursor?: string | null
  },
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaAReceber>>(
      comQuery(`${FINANCEIRO}/a-receber`, {
        parceiroId: params?.parceiroId,
        situacao: filtro.situacao,
        tipo: filtro.tipo,
        clienteId: filtro.clienteId,
        de: filtro.de,
        ate: filtro.ate,
        cursor: filtro.cursor,
      }),
    ),
  )
}

/**
 * `POST /financeiro/a-receber/:id/baixar` (caixa.operar): baixa total ou parcial da parcela do
 * CREDIÁRIO, com as formas do pagamento da conta; `jurosCentavos` e `multaCentavos` são a parte
 * do valor que é encargo. Sem `financeiro.gerir`, só até o sugerido (`SEM_PERMISSAO` /
 * ENCARGOS_ACIMA_DO_CALCULADO, com `jurosMaxCentavos` e `multaMaxCentavos`). Quitou: LIQUIDADA.
 */
export function baixarParcela(id: string, corpo: BaixaDeParcela, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<RecebimentoRegistrado>>(
      doParceiro(`${FINANCEIRO}/a-receber/${encodeURIComponent(id)}/baixar`, params),
      json('POST', corpo),
    ),
  )
}

/** `POST /financeiro/a-receber/:id/prorrogar` (financeiro.gerir): novo vencimento, hoje ou depois. */
export function prorrogarParcela(id: string, vencimento: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ParcelaAReceber>>(
      doParceiro(`${FINANCEIRO}/a-receber/${encodeURIComponent(id)}/prorrogar`, params),
      json('POST', { vencimento }),
    ),
  )
}

/** O que mexe no haver do cliente (o saldo é a soma; nunca fica negativo). */
export type TipoDeMovimentoDoHaver =
  | 'ADIANTAMENTO'
  | 'TROCO_COMO_CREDITO'
  | 'USO_EM_COMANDA'
  | 'ESTORNO_COMO_CREDITO'
  | 'DEVOLUCAO'
  | 'AJUSTE'

/** Um movimento do haver, como a API manda (os últimos 50, do mais recente). */
export type MovimentoDoHaver = {
  id: string
  tipo: TipoDeMovimentoDoHaver
  valorCentavos: number
  registradoEm: string
  comandaId?: string | null
  motivo?: string | null
}

/**
 * `POST /financeiro/clientes/:clienteId/adiantamentos` (caixa.operar): o adiantamento (sinal, crédito
 * antecipado) vira haver do cliente. O corpo é o do pagamento, sem CREDITO_DO_CLIENTE nem CONVENIO.
 */
export function registrarAdiantamento(
  clienteId: string,
  corpo: NovoRecebimento,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<RecebimentoRegistrado>>(
      doParceiro(`${FINANCEIRO}/clientes/${encodeURIComponent(clienteId)}/adiantamentos`, params),
      json('POST', corpo),
    ),
  )
}

/** `GET /financeiro/clientes/:clienteId/haver` (caixa.operar): o crédito do cliente e os movimentos. */
export function obterHaverDoCliente(clienteId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<HaverDoCliente>>(
      doParceiro(`${FINANCEIRO}/clientes/${encodeURIComponent(clienteId)}/haver`, params),
    ),
  )
}

/** `GET /financeiro/convenios` (caixa.operar): até 100; taxa, documento e contato só com `financeiro.ler`. */
export function listarConvenios(
  filtro: { incluirInativos?: boolean } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Convenio[]>>(
      comQuery(`${FINANCEIRO}/convenios`, {
        parceiroId: params?.parceiroId,
        incluirInativos: filtro.incluirInativos ? true : undefined,
      }),
    ),
  )
}

/** O convênio (guia "repasse, maquininhas, convênios e conciliação", seção 3; PJ-1C88SD). */
export const NOME_DO_CONVENIO_MAX = 80
export const CONTATO_DO_CONVENIO_MAX = 120
export const PRAZO_DO_CONVENIO_MAX = 180
export const PRAZO_DO_CONVENIO_PADRAO = 30

/** O cadastro: CNPJ só com os 14 dígitos; glosa prevista em pontos-base (500 = 5%). */
export type NovoConvenio = {
  nome: string
  documento?: string
  prazoDias?: number
  taxaBp?: number
  contato?: string
}

/** A edição manda só o que mudou; `null` apaga o CNPJ ou o contato; `ativo: false` sai do balcão. */
export type EdicaoDoConvenio = {
  nome?: string
  documento?: string | null
  prazoDias?: number
  taxaBp?: number
  contato?: string | null
  ativo?: boolean
}

/** `POST /financeiro/convenios` (financeiro.gerir): nome único na clínica (`FINANCEIRO_NOME_DUPLICADO`). */
export function criarConvenio(corpo: NovoConvenio, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Convenio>>(
      doParceiro(`${FINANCEIRO}/convenios`, params),
      json('POST', corpo),
    ),
  )
}

/** `PATCH /financeiro/convenios/:id` (financeiro.gerir): prazo e glosa valem para os recebimentos novos. */
export function editarConvenio(id: string, corpo: EdicaoDoConvenio, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Convenio>>(
      doParceiro(`${FINANCEIRO}/convenios/${encodeURIComponent(id)}`, params),
      json('PATCH', corpo),
    ),
  )
}

/* ------------------------------------------------------------------- fechar a conta (crediário) */

export type Crediario = CrediarioDto
export type ContaFechada = ComandaFechadaDto

/** Crediário: de 1 a 60 parcelas, intervalo de 1 a 90 dias (padrão 30). */
export const PARCELAS_DO_CREDIARIO_MAX = 60
export const INTERVALO_DO_CREDIARIO_MAX = 90
/** Sem `financeiro.gerir`: o primeiro vencimento até hoje + 90 dias e o último até hoje + 24 meses. */
export const PRIMEIRO_VENCIMENTO_LIVRE_DIAS = 90
export const ULTIMO_VENCIMENTO_LIVRE_MESES = 24

/**
 * `POST /financeiro/comandas/:id/fechar` (caixa.operar): congela a conta (não reabre) e grava a
 * competência (hoje na clínica). Com saldo, o `crediario` é obrigatório e o saldo vira parcelas;
 * sem cliente não há crediário. Além dos tetos da recepção: 403 `SEM_PERMISSAO` com `reason`
 * `CREDIARIO_ALEM_DO_LIVRE` (`primeiroVencimentoAte`, `ultimoVencimentoAte`).
 */
export function fecharConta(id: string, crediario?: Crediario | null, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ContaFechada>>(
      doParceiro(daConta(id, '/fechar'), params),
      json('POST', crediario ? { crediario } : {}),
    ),
  )
}

/* ---------------------------------------------------------------------------------- desconto */

export type DescontoDaConta = DescontoDaComandaDto

/** O teto livre da recepção: 10% do total (desconto dos itens + geral, sobre o bruto). */
export const DESCONTO_LIVRE_BP = 1000
export const MOTIVO_DO_DESCONTO_MAX = 300

/**
 * `PUT /financeiro/comandas/:id/desconto` (caixa.operar): o desconto geral, com motivo. Acima do
 * teto, só `financeiro.gerir` (403 `DESCONTO_ACIMA_DO_LIVRE` com `limiteBp` e `pedidoBp`); a mesma
 * regra vale ao tirar item ou baixar quantidade e preço.
 */
export function darDesconto(id: string, corpo: DescontoDaConta, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ResumoDaConta>>(
      doParceiro(daConta(id, '/desconto'), params),
      json('PUT', corpo),
    ),
  )
}

/* ------------------------------------------------------------------ sangria e suprimento do caixa */

export type MovimentoDoCaixa = MovimentoDeCaixaDto
export type TipoDeMovimentoDoCaixa = 'sangria' | 'suprimento'
export const MOTIVO_DO_MOVIMENTO_MIN = 3
export const MOTIVO_DO_MOVIMENTO_MAX = 300

/**
 * `POST /financeiro/caixa/:id/sangria` e `/suprimento` (caixa.operar), sempre com motivo. A
 * sangria tira da gaveta para o cofre (ou a conta escolhida) e só o que entrou na sessão: o fundo
 * de troco fica (`SANGRIA_ACIMA_DO_SALDO` com `saldoCentavos`). O suprimento põe na gaveta.
 */
export function movimentarCaixa(
  id: string,
  tipo: TipoDeMovimentoDoCaixa,
  corpo: MovimentoDoCaixa,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<SessaoDeCaixa>>(
      doParceiro(daSessao(id, `/${tipo}`), params),
      json('POST', corpo),
    ),
  )
}

/* --------------------------------------------------------------------------------- chaves Pix */

export type ChavePix = ChavePixDto
export type ChavePixDoCaixa = ChavePixDoCaixaDto
export type NovaChavePix = CriarChavePixDto
export type EdicaoDaChavePix = EditarChavePixDto
export type TipoDeChavePix = ChavePixDto['tipo']

export const TIPOS_DE_CHAVE_PIX: readonly TipoDeChavePix[] = [
  'TELEFONE',
  'CNPJ',
  'EMAIL',
  'CPF',
  'ALEATORIA',
]
/** O nome vai no QR com até 25 letras e a cidade com até 15, em maiúsculas e sem acento. */
export const NOME_DO_RECEBEDOR_MAX = 25
export const CIDADE_DO_RECEBEDOR_MAX = 15

function daChave(id: string) {
  return `${FINANCEIRO}/pix/chaves/${encodeURIComponent(id)}`
}

/** `GET /financeiro/pix/chaves` (financeiro.gerir): todas, as ativas primeiro, com a chave inteira. */
export function listarChavesPix(params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ListaDeChavesDto>>(doParceiro(`${FINANCEIRO}/pix/chaves`, params)),
  )
}

/** `GET /financeiro/pix/chaves/ativas` (caixa.operar): para escolher na cobrança, mascaradas. */
export function listarChavesPixAtivas(params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ListaDeChavesDoCaixaDto>>(
      doParceiro(`${FINANCEIRO}/pix/chaves/ativas`, params),
    ),
  )
}

/**
 * `POST /financeiro/pix/chaves`: só o DONO (403 `SEM_PERMISSAO`, `reason` `CHAVE_PIX_SO_DO_DONO`).
 * A chave vai como a pessoa digitou (a API tira a máscara); a primeira ativa nasce padrão.
 */
export function criarChavePix(corpo: NovaChavePix, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ChavePix>>(
      doParceiro(`${FINANCEIRO}/pix/chaves`, params),
      json('POST', corpo),
    ),
  )
}

/**
 * `PATCH /financeiro/pix/chaves/:id`: nome, cidade e conta (quem gere o financeiro, em chave que
 * não é a padrão); virar padrão, desativar a padrão e reativar quando ela assumiria, só o DONO.
 * A chave e o tipo não mudam.
 */
export function editarChavePix(id: string, corpo: EdicaoDaChavePix, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ChavePix>>(doParceiro(daChave(id), params), json('PATCH', corpo)),
  )
}

/** O nome e a cidade como vão no QR: maiúsculas, sem acento nem símbolo. */
export function textoDoQr(texto: string) {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
}

/* ---------------------------------------------------------------------------- resumo do dia */

export type ResumoDoDia = ResumoDoDiaDto

/**
 * `GET /financeiro/resumo-do-dia?dia=` (financeiro.ler): a receita (contas fechadas), o ticket médio,
 * o recebido por forma (menos estornos), as entradas e saídas do livro, e o "agora": contas
 * abertas, a receber no dia, atraso do crediário e caixas abertos e para conferir. Sem `dia`, hoje.
 */
export function obterResumoDoDia(dia: string | null, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ResumoDoDia>>(
      comQuery(`${FINANCEIRO}/resumo-do-dia`, { parceiroId: params?.parceiroId, dia }),
    ),
  )
}

/* ------------------------------------------------------------------------------------ recibo */

/**
 * `GET /financeiro/comandas/:id/recibo` (caixa.operar): o PDF do recibo da conta (itens, pagamentos
 * com o estornado marcado, parcelas; nunca custo). O idioma segue o `Accept-Language`.
 */
export function baixarReciboDaConta(id: string, params?: ParceiroQuery) {
  return apiFetchArquivo(doParceiro(daConta(id, '/recibo'), params))
}

/**
 * `GET /financeiro/recebimentos/:id/recibo` (caixa.operar): o PDF de UM pagamento ("Recebemos de
 * Fulano o valor de…"). O id de um estorno dá o recibo do pagamento original, marcado como estornado.
 */
export function baixarReciboDoPagamento(id: string, params?: ParceiroQuery) {
  return apiFetchArquivo(
    doParceiro(`${FINANCEIRO}/recebimentos/${encodeURIComponent(id)}/recibo`, params),
  )
}

export type LinkDoRecibo = LinkDoReciboRespostaDto

/** O link do recibo vale de 1 a 168 horas (padrão 72): não se desfaz, por isso o prazo curto. */
export const VALIDADES_DO_LINK = [24, 72, 168] as const
export const VALIDADE_PADRAO_DO_LINK = 72

/**
 * `POST /financeiro/comandas/:id/recibo/link` (caixa.operar): o link seguro do recibo da conta,
 * que abre o PDF sem login até `expiraEm`.
 */
export function criarLinkDoReciboDaConta(
  id: string,
  validadeHoras: number,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<LinkDoRecibo>>(
      doParceiro(daConta(id, '/recibo/link'), params),
      json('POST', { validadeHoras }),
    ),
  )
}

/** `POST /financeiro/recebimentos/:id/recibo/link` (caixa.operar): o link do recibo de um pagamento. */
export function criarLinkDoReciboDoPagamento(
  id: string,
  validadeHoras: number,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<LinkDoRecibo>>(
      doParceiro(`${FINANCEIRO}/recebimentos/${encodeURIComponent(id)}/recibo/link`, params),
      json('POST', { validadeHoras }),
    ),
  )
}
