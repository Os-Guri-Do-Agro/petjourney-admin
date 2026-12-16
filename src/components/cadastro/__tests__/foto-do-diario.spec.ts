import { describe, expect, it } from 'vitest'

import { ApiError } from '@/service/api'

import {
  chaveDoMotivoDaFoto,
  ESPERA_PADRAO_DA_FOTO_S,
  esperaDaFilaDeImagens,
} from '../foto-do-diario'

function ocupado(detalhes: Record<string, unknown>, porReason = false) {
  return new ApiError(
    'Estamos recebendo muitos arquivos agora.',
    503,
    'Service Unavailable',
    'UPLOAD_PROCESSAMENTO_OCUPADO',
    { codigo: porReason ? undefined : 'UPLOAD_PROCESSAMENTO_OCUPADO', detalhes },
  )
}

describe('a foto do diário que não abre (PJ-AQ3HHT)', () => {
  it('cada motivo tem o seu texto; a grande demais é "não dá para abrir"', () => {
    expect(chaveDoMotivoDaFoto('IMAGEM_GRANDE_DEMAIS')).toBe('leituraApp.foto.grandeDemais')
    expect(chaveDoMotivoDaFoto('FORMATO_NAO_SUPORTADO')).toBe('leituraApp.foto.formato')
    expect(chaveDoMotivoDaFoto('ARQUIVO_INDISPONIVEL')).toBe('leituraApp.foto.indisponivel')
    expect(chaveDoMotivoDaFoto(null)).toBe('leituraApp.foto.indisponivel')
  })

  it('a fila cheia espera o tempo que a API manda', () => {
    expect(
      esperaDaFilaDeImagens(ocupado({ motivo: 'FILA_CHEIA', tenteDeNovoEmSegundos: 10 })),
    ).toBe(10)
    expect(esperaDaFilaDeImagens(ocupado({ tenteDeNovoEmSegundos: 2.4 }))).toBe(3)
  })

  it('sem o tempo na resposta, espera o da fila da API', () => {
    expect(esperaDaFilaDeImagens(ocupado({}))).toBe(ESPERA_PADRAO_DA_FOTO_S)
    expect(esperaDaFilaDeImagens(ocupado({ tenteDeNovoEmSegundos: 0 }))).toBe(
      ESPERA_PADRAO_DA_FOTO_S,
    )
  })

  it('reconhece a fila cheia também só pelo reason', () => {
    expect(esperaDaFilaDeImagens(ocupado({ tenteDeNovoEmSegundos: 5 }, true))).toBe(5)
  })

  it('outro erro não é fila cheia', () => {
    expect(
      esperaDaFilaDeImagens(
        new ApiError('Muitas leituras.', 429, undefined, undefined, {
          codigo: 'LEITURA_APP_TAXA_EXCEDIDA',
          detalhes: { tenteDeNovoEmSegundos: 30 },
        }),
      ),
    ).toBeNull()
    expect(esperaDaFilaDeImagens(new Error('rede'))).toBeNull()
  })
})
