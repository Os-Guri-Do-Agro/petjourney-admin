/**
 * Finalizar, retificar e o crítico sem contato (PJ-9SZOMI; guia `exames-estruturados.md`,
 * "Estados" e "Corpos"): a retificação manda o conteúdo inteiro do finalizado com o motivo e a
 * versão lida; a marca de crítico do antigo só liga; e o crítico sem contato não vai ao app.
 */
import { describe, expect, it } from 'vitest'

import {
  criticoSemContato,
  type Parametro,
  type Resultado,
  type ValorDoResultado,
} from '@/service/parceiro/exames-service'

import { corpoDaRetificacao, extrasDe, montarLinhas } from '../rascunho-do-resultado'

const creatinina: Parametro = {
  id: 'p-cre',
  codigo: 'CREATININA',
  nome: 'Creatinina',
  tipoValor: 'NUMERICO',
  unidade: 'mg/dL',
  casas: 2,
  ordem: 1,
  daClinica: false,
  revisado: true,
  fonte: 'Referência da casa',
  faixa: {
    especie: 'GATO',
    porte: null,
    faixaEtaria: null,
    min: 0.8,
    max: 1.8,
    criticoAbaixo: null,
    criticoAcima: 5,
    fonte: 'Referência da casa',
  },
}

function valor(parcial: Partial<ValorDoResultado>): ValorDoResultado {
  return {
    ordem: 1,
    parametroId: 'p-cre',
    codigo: 'CREATININA',
    nome: 'Creatinina',
    unidade: 'mg/dL',
    tipoValor: 'NUMERICO',
    casas: 2,
    valorNumero: 2.4,
    valorTexto: null,
    faixaMin: 0.8,
    faixaMax: 1.8,
    faixaDoLaudo: false,
    criticoAbaixo: null,
    criticoAcima: 5,
    fonteDaFaixa: 'Referência da casa',
    flag: 'ACIMA',
    ...parcial,
  }
}

function final(parcial: Partial<Resultado> = {}): Resultado {
  return {
    id: 'r-1',
    exameDoPedidoId: 'e-1',
    pedidoId: 'p-1',
    pacienteId: 'pac-1',
    exameNome: 'Bioquímico',
    status: 'FINAL',
    origem: 'DIGITADO',
    versao: 4,
    dataDaColeta: '2026-12-15',
    dataDoResultado: '2026-12-16',
    laudoId: null,
    observacao: null,
    interpretacao: 'Creatinina alta: repetir em 15 dias.',
    criticoManual: false,
    temCritico: false,
    finalizadoEm: '2026-12-16T13:00:00.000Z',
    finalizadoPorNome: 'Dra. Marina',
    finalizadoPorCrmv: '21847-SP',
    contatoRegistradoEm: null,
    contatoCanal: null,
    liberadoEm: null,
    retificaId: null,
    motivoRetificacao: null,
    retificadoPorId: null,
    valores: [valor({})],
    ...parcial,
  }
}

describe('corpoDaRetificacao', () => {
  it('manda o conteúdo inteiro do finalizado, a versão lida e o motivo sem espaços nas pontas', () => {
    const anterior = final()
    const linhas = montarLinhas([creatinina], anterior)
    linhas[0]!.valorNumero = 1.4

    const { corpo, chaves } = corpoDaRetificacao(
      linhas,
      extrasDe(anterior),
      anterior,
      '  Digitado errado  ',
    )

    expect(corpo).toMatchObject({
      versao: 4,
      motivo: 'Digitado errado',
      dataDaColeta: '2026-12-15',
      dataDoResultado: '2026-12-16',
      interpretacao: 'Creatinina alta: repetir em 15 dias.',
      criticoManual: false,
    })
    /* A faixa usada no finalizado era a nossa: não volta como faixa do laboratório. */
    expect(corpo.valores).toEqual([{ parametroId: 'p-cre', valorNumero: 1.4 }])
    expect(chaves).toEqual(['p-cre'])
  })

  it('a faixa do laboratório do finalizado vai de novo na retificação', () => {
    const anterior = final({
      valores: [valor({ faixaMin: 0.5, faixaMax: 2.5, faixaDoLaudo: true })],
    })
    const { corpo } = corpoDaRetificacao(
      montarLinhas([creatinina], anterior),
      extrasDe(anterior),
      anterior,
      'Faixa do laudo',
    )
    expect(corpo.valores[0]).toMatchObject({ faixaMin: 0.5, faixaMax: 2.5 })
  })

  it('a marca de crítico do antigo só liga: vai ligada mesmo com a chave desligada na tela', () => {
    const anterior = final({ criticoManual: true, temCritico: true })
    const extras = { ...extrasDe(anterior), criticoManual: false }
    const { corpo } = corpoDaRetificacao(
      montarLinhas([creatinina], anterior),
      extras,
      anterior,
      'Sem marcar crítico',
    )
    expect(corpo.criticoManual).toBe(true)
  })

  it('o antigo sem a marca deixa a tela decidir', () => {
    const anterior = final()
    const ligada = corpoDaRetificacao(
      montarLinhas([creatinina], anterior),
      { ...extrasDe(anterior), criticoManual: true },
      anterior,
      'Agora é crítico',
    )
    expect(ligada.corpo.criticoManual).toBe(true)
  })
})

describe('criticoSemContato', () => {
  it('o crítico finalizado sem o contato não vai ao app', () => {
    expect(criticoSemContato(final({ temCritico: true }))).toBe(true)
  })

  it('com o contato registrado, libera', () => {
    expect(
      criticoSemContato(
        final({ temCritico: true, contatoRegistradoEm: '2026-12-16T14:00:00.000Z' }),
      ),
    ).toBe(false)
  })

  it('o retificado e o que não é crítico ficam de fora', () => {
    expect(criticoSemContato(final({ temCritico: true, status: 'RETIFICADO' }))).toBe(false)
    expect(criticoSemContato(final())).toBe(false)
  })
})
