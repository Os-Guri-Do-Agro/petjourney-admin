/**
 * A busca do medicamento comum às gavetas que prescrevem ou registram um remédio (receita, ato,
 * internação e fármaco da cirurgia). Pedido de 20/12: a "Dipirona" da clínica, sem dose por
 * espécie, não aparecia, e a busca só começava na segunda letra.
 */
import { describe, expect, it } from 'vitest'

import type { Medicamento } from '../catalogos-service'
import {
  CHAVE_DO_MOTIVO_DA_FAIXA,
  doseNaEspecie,
  especieDoCatalogo,
  filtrarMedicamentos,
  motivoDaFaixa,
  semAcento,
} from '../busca-de-medicamentos'

describe('a busca do medicamento', () => {
  /** O catálogo da conta de demonstração em 20/12 (GET real), com um sinônimo de exemplo. */
  const CATALOGO = [
    ['Amoxicilina + Clavulanato 250 mg', 'Amoxicilina'],
    ['Carprofeno 25 mg', 'Carprofeno'],
    ['Cefalexina 300 mg', 'Cefalexina'],
    ['Dipirona 400ml', 'Teste'],
    ['Dipirona sódica 500 mg/mL', 'Dipirona'],
    ['Enrofloxacina 50 mg', 'Enrofloxacina'],
    ['Furosemida 40 mg', 'Furosemida'],
    ['Ivermectina 1%', 'Ivermectina'],
    ['Maropitant 10 mg/mL', 'Maropitant'],
    ['Meloxicam 2 mg/mL', 'Meloxicam'],
    ['Metronidazol 250 mg', 'Metronidazol'],
    ['Metronidazol 250 mg gato e cão QA 17/12', 'metronidazol'],
    ['Metronidazol 250 mg QA 17/12', 'metronidazol'],
    ['Omeprazol 10 mg', 'Omeprazol'],
    ['Prednisolona 20 mg', 'Prednisolona'],
  ].map(([nome, principioAtivo]) => ({
    nome: nome!,
    principioAtivo: principioAtivo!,
    sinonimosDoPrincipio: principioAtivo === 'Dipirona' ? ['Metamizol'] : [],
  }))
  const nomes = (termo: string) => filtrarMedicamentos(CATALOGO, termo).map((m) => m.nome)
  const DIPIRONAS = ['Dipirona 400ml', 'Dipirona sódica 500 mg/mL']

  it('"Dipirona" aparece com qualquer parte do nome, sem acento e sem caixa', () => {
    expect(nomes('Dipirona')).toEqual(DIPIRONAS)
    expect(nomes('dip')).toEqual(DIPIRONAS)
    expect(nomes('DIPIRONA')).toEqual(DIPIRONAS)
    expect(nomes('pirona')).toEqual(DIPIRONAS)
    expect(nomes('sodica')).toEqual(['Dipirona sódica 500 mg/mL'])
    expect(nomes('SÓDICA')).toEqual(['Dipirona sódica 500 mg/mL'])
  })

  it('uma letra já busca: o nome que começa com ela vem na frente', () => {
    const d = nomes('D')
    expect(d.slice(0, 2)).toEqual(DIPIRONAS)
    // Os que só contêm a letra vêm depois.
    expect(d).toContain('Furosemida 40 mg')
    expect(d).toContain('Prednisolona 20 mg')
    expect(d).not.toContain('Omeprazol 10 mg')
  })

  it('todas as palavras contam, em qualquer ordem; o princípio e o sinônimo também acham', () => {
    expect(nomes('dipirona 500')).toEqual(['Dipirona sódica 500 mg/mL'])
    expect(nomes('qa metronidazol')).toEqual([
      'Metronidazol 250 mg gato e cão QA 17/12',
      'Metronidazol 250 mg QA 17/12',
    ])
    expect(nomes('metamizol')).toEqual(['Dipirona sódica 500 mg/mL'])
    expect(nomes('cao')).toEqual(['Metronidazol 250 mg gato e cão QA 17/12'])
  })

  it('o vazio lista o catálogo inteiro pelo nome; o que não contém o termo não entra', () => {
    expect(nomes('')).toHaveLength(CATALOGO.length)
    expect(nomes('  ')[0]).toBe('Amoxicilina + Clavulanato 250 mg')
    expect(nomes('tram')).toEqual([])
  })

  it('não mexe na lista recebida', () => {
    const copia = CATALOGO.map((m) => m.nome)
    filtrarMedicamentos(CATALOGO, 'meto')
    expect(CATALOGO.map((m) => m.nome)).toEqual(copia)
  })

  it('semAcento iguala acento, caixa e espaços', () => {
    expect(semAcento('  Dipirona   Sódica ')).toBe('dipirona sodica')
    expect(semAcento(null)).toBe('')
  })
})

describe('a dose para a espécie do paciente', () => {
  const dose = (
    especie: string,
    mgKgMin: number,
    mgKgMax: number,
    proibido = false,
    nota = '',
  ) => ({
    id: `d-${especie}`,
    especie,
    mgKgMin,
    mgKgMax,
    frequenciaHoras: null,
    duracaoUsualDias: null,
    proibido,
    nota: nota || null,
  })
  const med = (doses: ReturnType<typeof dose>[], geral = { min: 12.5, max: 25 }) =>
    ({ doses, doseUsualMgKg: geral }) as unknown as Medicamento

  it('com a dose da espécie, a faixa dela', () => {
    expect(
      doseNaEspecie(med([dose('CACHORRO', 25, 25), dose('GATO', 12.5, 25)]), 'CACHORRO'),
    ).toEqual({ situacao: 'COM_DOSE', mgKgMin: 25, mgKgMax: 25 })
  })

  it('a espécie marcada como proibida, com a nota do bulário', () => {
    const carprofeno = med([
      dose('CACHORRO', 2.2, 4.4),
      dose('GATO', 0, 0, true, ' Tóxico em gatos '),
    ])
    expect(doseNaEspecie(carprofeno, 'GATO')).toEqual({
      situacao: 'PROIBIDO',
      nota: 'Tóxico em gatos',
    })
    expect(doseNaEspecie(med([dose('GATO', 0, 0, true)]), 'GATO')).toEqual({
      situacao: 'PROIBIDO',
      nota: null,
    })
  })

  it('sem a dose da espécie (a "Dipirona 400ml" da clínica), a referência é a faixa geral', () => {
    expect(doseNaEspecie(med([], { min: 1, max: 2 }), 'CACHORRO')).toEqual({
      situacao: 'SEM_DOSE',
      geral: { min: 1, max: 2 },
    })
    // A pomada, o colírio: sem faixa por kg (teto 0), nem a geral.
    expect(doseNaEspecie(med([], { min: 0, max: 0 }), 'CACHORRO')).toEqual({
      situacao: 'SEM_DOSE',
      geral: null,
    })
  })

  it('sem a espécie do paciente, a tela não afirma nada', () => {
    expect(doseNaEspecie(med([]), null)).toBeNull()
    expect(especieDoCatalogo('GATO')).toBe('GATO')
    expect(especieDoCatalogo('CAVALO')).toBeNull()
    expect(especieDoCatalogo(undefined)).toBeNull()
  })
})

describe('o porquê do "estou ciente" da faixa', () => {
  const faixa = (origem: 'ESPECIE' | 'GERAL', mgKgMin: number, mgKgMax: number) => ({
    origem,
    mgKgMin,
    mgKgMax,
    referencia: null,
  })
  const aviso = (codigo: string) => ({ codigo, bloqueante: false, cuidado: null, detalhe: null })

  it('a dose acima da faixa da espécie ou da geral, como antes', () => {
    expect(
      motivoDaFaixa({ faixa: faixa('ESPECIE', 10, 25), detalhes: [aviso('ACIMA_DA_USUAL')] }),
    ).toEqual({ motivo: 'ESPECIE', min: 10, max: 25 })
    expect(motivoDaFaixa({ faixa: faixa('GERAL', 1, 2) }).motivo).toBe('GERAL')
  })

  it('sem a dose da espécie, a frase não diz que a dose passa da faixa quando não passa', () => {
    expect(
      motivoDaFaixa({ faixa: faixa('GERAL', 1, 2), detalhes: [aviso('SEM_DOSE_DA_ESPECIE')] }),
    ).toEqual({ motivo: 'SEM_DOSE', min: 1, max: 2 })
    expect(
      motivoDaFaixa({
        faixa: faixa('GERAL', 1, 2),
        detalhes: [aviso('ACIMA_DA_USUAL'), aviso('SEM_DOSE_DA_ESPECIE')],
      }).motivo,
    ).toBe('SEM_DOSE_ACIMA')
    expect(
      motivoDaFaixa({ faixa: faixa('GERAL', 0, 0), detalhes: [aviso('SEM_DOSE_DA_ESPECIE')] })
        .motivo,
    ).toBe('SEM_DOSE_SEM_FAIXA')
  })

  it('cada motivo tem a sua frase', () => {
    expect(CHAVE_DO_MOTIVO_DA_FAIXA.SEM_DOSE).toBe('atendimento.receita.aviso.SEM_DOSE')
    expect(CHAVE_DO_MOTIVO_DA_FAIXA.GERAL).toBe('atendimento.receita.aviso.FORA_DA_FAIXA')
  })
})
