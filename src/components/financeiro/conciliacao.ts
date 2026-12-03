/**
 * As contas da tela da conciliação (PJ-B5LI85): o lote é o líquido de uma maquininha ou de um
 * convênio num dia, como a agenda de recebíveis mostra. No link, o lote vai como
 * `?lote=<dia>~maq:<id>` ou `<dia>~conv:<id>`.
 */
import type {
  DiaDeRecebiveis,
  GrupoDeRecebiveis,
  OrigemDoRecebivel,
  ParcelaDoRecebivel,
} from '@/service/parceiro/financeiro-recebiveis-service'

/** Até quando a lista dos lotes a conciliar vai, em dias a partir de hoje (0: até hoje). */
export const HORIZONTES_DA_CONCILIACAO = [0, 30, 60, 90] as const
export const HORIZONTE_PADRAO_DA_CONCILIACAO = 0
/** A janela das conciliadas, pelo vencimento: seis meses para trás e o resto do ano para a frente. */
export const CONCILIADAS_DIAS_PARA_TRAS = 180
export const CONCILIADAS_DIAS_PARA_FRENTE = 185

export type LoteDaConciliacao = {
  chave: string
  dia: string
  grupo: GrupoDeRecebiveis
}

export type LoteConciliado = {
  chave: string
  vencimento: string
  tipo: ParcelaDoRecebivel['tipo']
  nome: string
  parcelas: ParcelaDoRecebivel[]
  recebidoCentavos: number
  /** A baixa mais recente do lote (a hora em que foi dada). */
  ultimaBaixa: string | null
}

export function chaveDaOrigemDoGrupo(grupo: GrupoDeRecebiveis) {
  return grupo.tipo === 'CARTAO'
    ? `maq:${grupo.maquininha?.id ?? ''}`
    : `conv:${grupo.convenio?.id ?? ''}`
}

function chaveDaOrigemDaParcela(p: ParcelaDoRecebivel) {
  return p.tipo === 'CARTAO' ? `maq:${p.maquininha?.id ?? ''}` : `conv:${p.convenio?.id ?? ''}`
}

export function chaveDoLote(dia: string, chaveDaOrigem: string) {
  return `${dia}~${chaveDaOrigem}`
}

/** Lê `<dia>~maq:<id>` ou `<dia>~conv:<id>`; qualquer outra coisa é `null`. */
export function lerChaveDoLote(chave: string): { dia: string; origem: OrigemDoRecebivel } | null {
  const achado = /^(\d{4}-\d{2}-\d{2})~(maq|conv):(.+)$/.exec(chave)
  if (!achado) return null
  const [, dia, tipo, id] = achado
  if (!dia || !id) return null
  return {
    dia,
    origem:
      tipo === 'maq' ? { tipo: 'CARTAO', maquininhaId: id } : { tipo: 'CONVENIO', convenioId: id },
  }
}

/** Os lotes da agenda: um por dia e por maquininha ou convênio, na ordem dos dias. */
export function lotesDaAgenda(dias: DiaDeRecebiveis[]): LoteDaConciliacao[] {
  return dias.flatMap((dia) =>
    dia.grupos.map((grupo) => ({
      chave: chaveDoLote(dia.dia, chaveDaOrigemDoGrupo(grupo)),
      dia: dia.dia,
      grupo,
    })),
  )
}

/**
 * As parcelas conciliadas juntas pelo lote (o vencimento e a origem), da baixa mais recente para a
 * mais antiga: o que acabou de ser conciliado fica em cima, para desfazer se foi engano.
 */
export function lotesConciliados(parcelas: ParcelaDoRecebivel[]): LoteConciliado[] {
  const porChave = new Map<string, LoteConciliado>()
  for (const p of parcelas) {
    const chave = chaveDoLote(p.vencimento, chaveDaOrigemDaParcela(p))
    let lote = porChave.get(chave)
    if (!lote) {
      lote = {
        chave,
        vencimento: p.vencimento,
        tipo: p.tipo,
        nome: (p.tipo === 'CARTAO' ? p.maquininha?.nome : p.convenio?.nome) ?? '',
        parcelas: [],
        recebidoCentavos: 0,
        ultimaBaixa: null,
      }
      porChave.set(chave, lote)
    }
    lote.parcelas.push(p)
    lote.recebidoCentavos += p.recebidoCentavos
    if (p.liquidadaEm && (!lote.ultimaBaixa || p.liquidadaEm > lote.ultimaBaixa)) {
      lote.ultimaBaixa = p.liquidadaEm
    }
  }
  return [...porChave.values()].sort((a, b) => {
    const porBaixa = (b.ultimaBaixa ?? '').localeCompare(a.ultimaBaixa ?? '')
    return porBaixa || a.vencimento.localeCompare(b.vencimento)
  })
}
