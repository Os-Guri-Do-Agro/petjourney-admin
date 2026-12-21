/**
 * A busca do medicamento do catálogo nas gavetas que prescrevem ou registram um remédio: a receita,
 * o ato do atendimento, a prescrição da internação e o fármaco da cirurgia (pedido de 20/12: a
 * "Dipirona" da clínica não aparecia).
 *
 * A busca vai **sem** a espécie. Com `especie`, a API (`GET catalogos/medicamentos`) só devolve o
 * medicamento que tem dose cadastrada para ela, e é só isso que o filtro faz: a resposta traz as
 * doses de todas as espécies e a faixa geral de qualquer jeito. A faixa da espécie, então, sai do
 * próprio item (`doseNaEspecie`), e o que não tem dose para a espécie aparece marcado em vez de sumir.
 * A conta da dose continua no servidor, que usa a faixa da espécie ou, sem ela, a geral.
 */
import { ESPECIES_DO_CATALOGO, type EspecieDoCatalogo, type Medicamento } from './catalogos-service'

/** Até aqui o catálogo vem inteiro e se filtra na tela; o limite da API é 50. */
export const CATALOGO_LIMITE = 50

/** O texto sem acento, sem caixa e com um espaço só: "Dipirona Sódica" e "dipirona sodica" batem. */
export const semAcento = (texto: string | null | undefined) =>
  (texto ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

type MedicamentoDaBusca = {
  nome: string
  principioAtivo?: string | null
  sinonimosDoPrincipio?: readonly string[] | null
}

/**
 * O filtro das gavetas: qualquer parte do nome, do princípio ativo ou de um sinônimo acha, sem
 * diferença de acento e de caixa; com mais de uma palavra, todas precisam estar lá. Vem primeiro o
 * nome que começa com o termo, depois a palavra do nome que começa com ele, depois o nome que o
 * contém e, por último, o que só o princípio ou um sinônimo tem. Sem termo, o catálogo inteiro em
 * ordem de nome.
 */
export function filtrarMedicamentos<M extends MedicamentoDaBusca>(
  lista: readonly M[],
  termo: string,
): M[] {
  const busca = semAcento(termo)
  const porNome = (a: M, b: M) => semAcento(a.nome).localeCompare(semAcento(b.nome))
  if (!busca) return [...lista].sort(porNome)
  const palavras = busca.split(' ')
  const classe = (m: M) => {
    const nome = semAcento(m.nome)
    const resto = [m.principioAtivo, ...(m.sinonimosDoPrincipio ?? [])].map(semAcento).join(' | ')
    if (!palavras.every((p) => nome.includes(p) || resto.includes(p))) return -1
    if (nome.startsWith(busca)) return 0
    if (nome.split(/[\s\-+/(),]+/).some((parte) => parte.startsWith(palavras[0]!))) return 1
    if (nome.includes(palavras[0]!)) return 2
    return 3
  }
  return lista
    .map((m) => ({ m, c: classe(m) }))
    .filter((x) => x.c >= 0)
    .sort((a, b) => a.c - b.c || porNome(a.m, b.m))
    .map((x) => x.m)
}

/* --------------------------------------------------------------- a dose para a espécie */

/** A espécie do paciente como o bulário a conhece; outra coisa (ou nada), `null`. */
export const especieDoCatalogo = (especie: string | null | undefined): EspecieDoCatalogo | null =>
  ESPECIES_DO_CATALOGO.find((item) => item === especie) ?? null

/**
 * O que o bulário diz do medicamento para a espécie, na regra da conta da API (`faixaDaDose` e
 * `avisosDaDose`):
 * - `COM_DOSE`: a faixa da espécie vale;
 * - `PROIBIDO`: a espécie está marcada como contraindicada (a API pede o "estou ciente",
 *   `ESPECIE_PROIBIDA`);
 * - `SEM_DOSE`: o bulário não traz a espécie; a referência é a faixa geral (`null` quando nem ela
 *   existe, teto 0), e a receita e a internação pedem o "estou ciente" da faixa (`FORA_DA_FAIXA`,
 *   pelo aviso `SEM_DOSE_DA_ESPECIE`).
 *
 * Sem a espécie do paciente, `null`: a tela não afirma nada.
 */
export type DoseNaEspecie =
  | { situacao: 'COM_DOSE'; mgKgMin: number; mgKgMax: number }
  | { situacao: 'PROIBIDO'; nota: string | null }
  | { situacao: 'SEM_DOSE'; geral: { min: number; max: number } | null }

export function doseNaEspecie(
  medicamento: Pick<Medicamento, 'doses' | 'doseUsualMgKg'>,
  especie: EspecieDoCatalogo | null,
): DoseNaEspecie | null {
  if (!especie) return null
  const dose = medicamento.doses.find((d) => d.especie === especie)
  if (dose?.proibido) return { situacao: 'PROIBIDO', nota: dose.nota?.trim() || null }
  if (dose) return { situacao: 'COM_DOSE', mgKgMin: dose.mgKgMin, mgKgMax: dose.mgKgMax }
  const geral = medicamento.doseUsualMgKg
  return { situacao: 'SEM_DOSE', geral: geral && geral.max > 0 ? { ...geral } : null }
}

/**
 * Por que a API pediu o "estou ciente" da faixa (`FORA_DA_FAIXA` no 422 `CONFIRMACAO_PENDENTE`). A
 * mesma confirmação cobre a dose acima da faixa e o medicamento sem a dose da espécie: os avisos da
 * conta (`detalhes`, com `codigo`) dizem qual. Sem a dose da espécie, a frase não pode dizer que a
 * dose "passa da faixa" quando ela não passa.
 * - `ESPECIE` e `GERAL`: a dose passa da faixa (da espécie ou a geral);
 * - `SEM_DOSE`: sem a dose da espécie, dentro da faixa geral;
 * - `SEM_DOSE_ACIMA`: sem a dose da espécie e acima da faixa geral;
 * - `SEM_DOSE_SEM_FAIXA`: sem a dose da espécie e sem faixa geral para comparar.
 */
export type MotivoDaFaixa =
  | 'ESPECIE'
  | 'GERAL'
  | 'SEM_DOSE'
  | 'SEM_DOSE_ACIMA'
  | 'SEM_DOSE_SEM_FAIXA'

export function motivoDaFaixa(detalhes: Readonly<Record<string, unknown>>): {
  motivo: MotivoDaFaixa
  min: number | null
  max: number | null
} {
  const faixa = (detalhes.faixa ?? {}) as Record<string, unknown>
  const numero = (valor: unknown) => {
    const n = Number(valor)
    return valor === null || valor === undefined || !Number.isFinite(n) ? null : n
  }
  const min = numero(faixa.mgKgMin)
  const max = numero(faixa.mgKgMax)
  const codigos = (Array.isArray(detalhes.detalhes) ? detalhes.detalhes : []).map((aviso) =>
    aviso && typeof aviso === 'object' ? (aviso as Record<string, unknown>).codigo : aviso,
  )
  if (codigos.includes('SEM_DOSE_DA_ESPECIE')) {
    if (!max) return { motivo: 'SEM_DOSE_SEM_FAIXA', min, max }
    return { motivo: codigos.includes('ACIMA_DA_USUAL') ? 'SEM_DOSE_ACIMA' : 'SEM_DOSE', min, max }
  }
  return { motivo: faixa.origem === 'ESPECIE' ? 'ESPECIE' : 'GERAL', min, max }
}

/** A frase de cada motivo (receita e internação), com `{min}` e `{max}` em mg/kg. */
export const CHAVE_DO_MOTIVO_DA_FAIXA: Record<MotivoDaFaixa, string> = {
  ESPECIE: 'atendimento.receita.aviso.FORA_DA_FAIXA_ESPECIE',
  GERAL: 'atendimento.receita.aviso.FORA_DA_FAIXA',
  SEM_DOSE: 'atendimento.receita.aviso.SEM_DOSE',
  SEM_DOSE_ACIMA: 'atendimento.receita.aviso.SEM_DOSE_ACIMA',
  SEM_DOSE_SEM_FAIXA: 'atendimento.receita.aviso.SEM_DOSE_SEM_FAIXA',
}
