/**
 * Um pedaço do catálogo da conta de demonstração em 20/12 (GET real de
 * `catalogos/medicamentos`, sem a espécie), para as gavetas que buscam o medicamento.
 */
import type { Medicamento } from '@/service/parceiro/catalogos-service'

type Dose = Medicamento['doses'][number]

const dose = (especie: Dose['especie'], mgKgMin: number, mgKgMax: number, proibido = false) =>
  ({
    id: `dose-${especie}`,
    especie,
    mgKgMin,
    mgKgMax,
    frequenciaHoras: null,
    duracaoUsualDias: null,
    proibido,
    nota: null,
  }) as Dose

function medicamento(
  id: string,
  nome: string,
  extra: Partial<Medicamento> & Pick<Medicamento, 'principioAtivo' | 'apresentacao'>,
): Medicamento {
  return {
    fonte: null,
    revisado: true,
    revisadoPor: null,
    revisadoEm: null,
    id,
    origem: 'GLOBAL',
    nome,
    sinonimosDoPrincipio: [],
    concentracao: 500,
    unidadeApresentacao: 'ML',
    classe: 'ANALGESICO',
    controle: 'NENHUM',
    listaControle: null,
    manipulado: false,
    viasPermitidas: ['ORAL'],
    doseUsualMgKg: { min: 12.5, max: 25 },
    indicacoes: [],
    contraindicacoes: [],
    efeitosAdversos: [],
    interacoes: [],
    cuidados: [],
    observacao: null,
    ativo: true,
    doses: [],
    ...extra,
  }
}

/** Do bulário, com a dose do cachorro e a do gato. */
export const DIPIRONA_SODICA = medicamento('m-dipirona', 'Dipirona sódica 500 mg/mL', {
  principioAtivo: 'Dipirona',
  apresentacao: 'Solução injetável 500 mg/mL',
  viasPermitidas: ['INTRAVENOSA'],
  doses: [dose('CACHORRO', 25, 25), dose('GATO', 12.5, 25)],
})

/** A da clínica, sem dose por espécie (a que sumia na busca com a espécie). */
export const DIPIRONA_DA_CLINICA = medicamento('m-dipirona-400', 'Dipirona 400ml', {
  origem: 'PARCEIRO',
  principioAtivo: 'Teste',
  apresentacao: 'Comprimido 400ml',
  concentracao: 100,
  doseUsualMgKg: { min: 1, max: 2 },
})

/** Contraindicado no gato. */
export const CARPROFENO = medicamento('m-carprofeno', 'Carprofeno 25 mg', {
  principioAtivo: 'Carprofeno',
  apresentacao: 'Comprimido palatável 25 mg',
  unidadeApresentacao: 'COMPRIMIDO',
  concentracao: 25,
  doseUsualMgKg: { min: 2.2, max: 4.4 },
  doses: [dose('CACHORRO', 2.2, 4.4), dose('GATO', 0, 0, true)],
})

export const METRONIDAZOL_QA = medicamento('m-metro-qa', 'Metronidazol 250 mg QA 17/12', {
  origem: 'PARCEIRO',
  principioAtivo: 'metronidazol',
  apresentacao: 'Comprimido 250 mg',
  unidadeApresentacao: 'COMPRIMIDO',
  concentracao: 250,
  doseUsualMgKg: { min: 10, max: 25 },
})

export const CATALOGO_DE_EXEMPLO = [
  CARPROFENO,
  DIPIRONA_DA_CLINICA,
  DIPIRONA_SODICA,
  METRONIDAZOL_QA,
]
