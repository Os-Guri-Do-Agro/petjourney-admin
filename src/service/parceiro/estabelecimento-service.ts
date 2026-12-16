/**
 * O estabelecimento do parceiro (E1-01): o perfil público, o fuso, os horários da semana, os dias
 * especiais, o endereço da página (slug) e a publicação. Qualquer membro lê; só o DONO escreve
 * (`podeEditar` vem pronto da API).
 *
 * Os tipos são escritos aqui porque o contrato gera os campos que podem ser nulos como objeto vazio
 * (`docs/integracao-portal-parceiro/lacunas-da-api.md`, L2). O formato é o de
 * `EstabelecimentoInternoDto`.
 */
import { ApiError, apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  DiaEspecialRespostaDto,
  FeriadosCopiadosDto,
  FuncionamentoDto,
  HorarioDiaRespostaDto,
  QrDaPaginaPublicaDto,
  RemocaoDeDiasEspeciaisDto,
  RemoverDiasEspeciaisDto,
  TipoPaginaPublica,
} from '../contrato/openapi'
import { FOTO_JPEG_MAX_BYTES, MB, type TetosDoArquivo } from './upload-de-imagem'

type ParceiroQuery = {
  parceiroId?: string | null
}

/** O idioma em que a clínica escreveu os textos livres. A página pública não os traduz. */
export type IdiomaDosTextos = 'pt-BR' | 'en-US' | 'en-GB' | 'es-419' | 'sr-Latn' | 'ar'

export type PerfilDoEstabelecimento = {
  nomePublico: string
  descricao: string | null
  idiomaDosTextos: IdiomaDosTextos
  /** Fuso IANA (`America/Cuiaba`), nunca offset fixo. */
  fusoHorario: string
  telefonePublico: string | null
  whatsappPublico: string | null
  /** Plantão fora do expediente; `null` é sem plantão. */
  telefonePlantao: string | null
  emailPublico: string | null
  site: string | null
  cep: string | null
  logradouro: string | null
  numero: string | null
  complemento: string | null
  bairro: string | null
  cidade: string | null
  uf: string | null
  pais: string
  latitude: number | null
  longitude: number | null
  mostrarMapa: boolean
  /** `false`: a página pública mostra só bairro, cidade e UF, sem mapa. */
  mostrarEndereco: boolean
  mensagemForaDoHorario: string | null
  orientacaoEmergencia: string | null
  publicado: boolean
  publicadoEm: string | null
}

/**
 * O corpo do `PUT`: o perfil inteiro, porque o que não vier vira `null` na API. A exceção é
 * `mostrarEndereco`: omitido, fica o que está gravado.
 */
export type DadosDoEstabelecimento = Omit<
  PerfilDoEstabelecimento,
  'publicado' | 'publicadoEm' | 'mostrarEndereco'
> & { mostrarEndereco?: boolean }

export type HorarioDoDia = HorarioDiaRespostaDto
export type DiaEspecial = DiaEspecialRespostaDto & { id: string }
export type Funcionamento = FuncionamentoDto

/**
 * O que impede publicar. `telefone` vale qualquer um dos três telefones. `VERIFICACAO` (auto-cadastro,
 * 10/12): o estabelecimento opera, mas falta a identidade de um DONO aprovada; `APROVACAO` ficou só
 * para quem não opera (pendente antigo, suspenso).
 */
export type PendenciaParaPublicar =
  | 'APROVACAO'
  | 'VERIFICACAO'
  | 'nomePublico'
  | 'fusoHorario'
  | 'telefone'

/** O que a página precisa para ir ao ar, na ordem em que a tela lista. */
export const REQUISITOS_PARA_PUBLICAR = [
  'APROVACAO',
  'VERIFICACAO',
  'nomePublico',
  'fusoHorario',
  'telefone',
] as const satisfies readonly PendenciaParaPublicar[]

export type Estabelecimento = {
  /** `null` antes do primeiro salvamento. */
  perfil: PerfilDoEstabelecimento | null
  /** `null` até o estabelecimento ser verificado: sem a verificação, salvar não reserva o endereço. */
  slug: string | null
  horarios: HorarioDoDia[]
  /** De 30 dias atrás em diante. */
  diasEspeciais: DiaEspecial[]
  /** Publicado e com o parceiro verificado (aprovado e ativo): o que o público vê agora. */
  visivelPublicamente: boolean
  pendenciasParaPublicar: PendenciaParaPublicar[]
  /** O mesmo `verificado` do `/eu`; ausente na API antiga. */
  verificacao?: { ok: boolean; comoResolver: 'IDENTIDADE' | null }
  funcionamento: Funcionamento
  podeEditar: boolean
  /**
   * O logo da empresa (perfil da empresa, 16/12/2026). Pedido à API junto com a rota de envio
   * (lacuna D49); enquanto não vem, a tela usa o do painel (`dashboard.parceiro.logoUrl`).
   */
  logoUrl?: string | null
}

export type RequisitoParaPublicar = (typeof REQUISITOS_PARA_PUBLICAR)[number]

/**
 * O que a página precisa para ir ao ar, inteiro: cada requisito com `feito` (fora da lista da API).
 *
 * Desde o auto-cadastro (PJ-CDAZ5T, 10/12) o estabelecimento opera desde o primeiro dia, e o que o
 * põe no ar é a **verificação** (a identidade de um dono aprovada). A aprovação pela equipe
 * PetJourney só entra quando falta (pendente antigo, suspenso). Com a API antiga, sem o campo
 * `verificacao`, a lista é a de antes: a aprovação no lugar da verificação.
 */
export function requisitosParaPublicar(
  estabelecimento: Pick<Estabelecimento, 'pendenciasParaPublicar' | 'verificacao'>,
) {
  const pendencias = estabelecimento.pendenciasParaPublicar
  const apiComVerificacao = Boolean(estabelecimento.verificacao)

  const naLista = (id: RequisitoParaPublicar) => {
    if (id === 'APROVACAO') return !apiComVerificacao || pendencias.includes('APROVACAO')
    if (id === 'VERIFICACAO') return apiComVerificacao || pendencias.includes('VERIFICACAO')

    return true
  }

  return REQUISITOS_PARA_PUBLICAR.filter(naLista).map((id) => ({
    id,
    feito: !pendencias.includes(id),
  }))
}

export type NovoDiaEspecial = {
  /** `AAAA-MM-DD`. */
  data: string
  nome: string
  fechado: boolean
  abre?: string | null
  fecha?: string | null
}

const BASE = '/parceiro/portal/estabelecimento'

function comParceiro(caminho: string, params?: ParceiroQuery) {
  return params?.parceiroId
    ? `${BASE}${caminho}?parceiroId=${encodeURIComponent(params.parceiroId)}`
    : `${BASE}${caminho}`
}

async function dados<T>(promise: Promise<ApiEnvelope<T>>) {
  const response = await promise

  return response.data
}

export function obterEstabelecimento(params?: ParceiroQuery) {
  return dados(apiFetch<ApiEnvelope<Estabelecimento>>(comParceiro('', params)))
}

export function salvarPerfil(perfil: DadosDoEstabelecimento, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Estabelecimento>>(comParceiro('', params), {
      method: 'PUT',
      body: JSON.stringify(perfil),
    }),
  )
}

/** Os 7 dias, de domingo (0) a sábado (6). */
export function salvarHorarios(dias: HorarioDoDia[], params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Estabelecimento>>(comParceiro('/horarios', params), {
      method: 'PUT',
      body: JSON.stringify({ dias }),
    }),
  )
}

/** A mesma data de novo dá 409 (`ESTABELECIMENTO_DIA_ESPECIAL_JA_EXISTE`): o duplo clique não duplica. */
export function criarDiaEspecial(dia: NovoDiaEspecial, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<DiaEspecial>>(comParceiro('/dias-especiais', params), {
      method: 'POST',
      body: JSON.stringify(dia),
    }),
  )
}

export async function removerDiaEspecial(id: string, params?: ParceiroQuery) {
  await apiFetch<unknown>(comParceiro(`/dias-especiais/${encodeURIComponent(id)}`, params), {
    method: 'DELETE',
  })
}

export type RemocaoEmLote = {
  /** Os que saíram, contando os que já não existiam (`naoEncontrados`): o resultado é o mesmo. */
  removidos: string[]
  falharam: string[]
  /** O erro do pedido que falhou, para a tela decidir (papel trocado, cadastro suspenso). */
  erro: unknown
}

/** O teto da rota: lista maior vai em pedidos de 500 (PJ-HZC7C6). */
export const DIAS_POR_PEDIDO = 500

/**
 * Remove vários dias especiais num pedido só (`POST .../dias-especiais/remover`, PJ-HZC7C6): antes era
 * um DELETE por dia. Os repetidos vão uma vez, e os `naoEncontrados` (já apagado em outra aba,
 * inexistente ou de outro parceiro) contam como removidos, como o 404 contava.
 *
 * Mais de 500: pedidos de 500, um depois do outro. Se um falhar (OPERADOR, cadastro suspenso), os
 * seguintes nem saem, porque falhariam do mesmo jeito, e tudo o que não foi vira `falharam`.
 */
export async function removerDiasEspeciais(
  ids: readonly string[],
  params?: ParceiroQuery,
): Promise<RemocaoEmLote> {
  const resultado: RemocaoEmLote = { removidos: [], falharam: [], erro: null }
  const unicos = [...new Set(ids)]

  for (let inicio = 0; inicio < unicos.length; inicio += DIAS_POR_PEDIDO) {
    const lote = unicos.slice(inicio, inicio + DIAS_POR_PEDIDO)

    try {
      const resposta = await dados(
        apiFetch<ApiEnvelope<RemocaoDeDiasEspeciaisDto>>(
          comParceiro('/dias-especiais/remover', params),
          { method: 'POST', body: JSON.stringify({ ids: lote } satisfies RemoverDiasEspeciaisDto) },
        ),
      )

      resultado.removidos.push(...resposta.removidos, ...resposta.naoEncontrados)
    } catch (err) {
      resultado.falharam.push(...unicos.slice(inicio))
      resultado.erro = err
      break
    }
  }

  return resultado
}

export function copiarFeriadosNacionais(ano: number, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<FeriadosCopiadosDto>>(
      comParceiro('/dias-especiais/feriados-nacionais', params),
      { method: 'POST', body: JSON.stringify({ ano }) },
    ),
  )
}

export function trocarSlug(slug: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Estabelecimento>>(comParceiro('/slug', params), {
      method: 'PUT',
      body: JSON.stringify({ slug }),
    }),
  )
}

export function publicarEstabelecimento(params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Estabelecimento>>(comParceiro('/publicar', params), { method: 'POST' }),
  )
}

export function despublicarEstabelecimento(params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Estabelecimento>>(comParceiro('/despublicar', params), {
      method: 'POST',
    }),
  )
}

export type QrDaPagina = QrDaPaginaPublicaDto
export type TipoDaPaginaPublica = TipoPaginaPublica

/**
 * O QR da página pública no padrão da marca (WFQR: sage, arredondado, pata no centro). Nasce na
 * primeira leitura e segue o endereço quando o slug muda. Limite de 300 leituras por hora: chame
 * uma vez por página ao abrir a aba e de novo só quando o endereço muda, nunca em laço.
 * `qrImageUrl: null` é o WFQR fora do ar: quem chama desenha o QR local de reserva.
 */
export function obterQrDaPagina(tipo: TipoDaPaginaPublica, params?: ParceiroQuery) {
  const caminho = comParceiro('/qr', params)
  const separador = caminho.includes('?') ? '&' : '?'

  return dados(
    apiFetch<ApiEnvelope<QrDaPagina>>(`${caminho}${separador}tipo=${encodeURIComponent(tipo)}`),
  )
}

/* ------------------------------------------------------------------------------- o logo */

/** PNG, JPG e WebP. O SVG fica fora: pode levar script, e o logo aparece no app e no site. */
export const LOGO_ACEITO = 'image/png,image/jpeg,image/webp'

/** A API reduz o logo a 512 px antes de gravar: o JPEG vai até 30 MB, como as fotos; PNG e WebP até 10 MB. */
export const TETOS_DO_LOGO: TetosDoArquivo = { jpeg: FOTO_JPEG_MAX_BYTES, imagem: 10 * MB }

/** PNG, JPG ou WebP pelo tipo; sem tipo (o navegador nem sempre diz), pela extensão. */
export function ehLogoAceito(arquivo: Pick<File, 'name' | 'type'>) {
  if (arquivo.type) return LOGO_ACEITO.split(',').includes(arquivo.type)
  return /\.(png|jpe?g|jfif|webp)$/i.test(arquivo.name)
}

/**
 * Envia o logo da empresa (só o DONO): o arquivo no campo `file`, reduzido e gravado pela API, que
 * devolve o endereço novo. Rota pedida ao Nicolas em 16/12/2026 (lacuna D49); antes dela, 404.
 */
export function enviarLogo(arquivo: File, params?: ParceiroQuery) {
  const form = new FormData()
  form.append('file', arquivo)
  return dados(
    apiFetch<ApiEnvelope<{ logoUrl: string }>>(comParceiro('/logo', params), {
      method: 'PUT',
      body: form,
    }),
  )
}

/** Tira o logo: a casa volta a aparecer com as iniciais. */
export async function removerLogo(params?: ParceiroQuery) {
  await apiFetch<unknown>(comParceiro('/logo', params), { method: 'DELETE' })
}

/** 404 sem código: a rota do logo ainda não chegou à API (não é "logo não encontrado"). */
export function semRotaDoLogo(err: unknown) {
  return err instanceof ApiError && err.statusCode === 404 && !err.codigo
}
