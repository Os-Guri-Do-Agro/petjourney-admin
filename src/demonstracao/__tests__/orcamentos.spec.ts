/**
 * O modo demonstração responde o orçamento do tratamento como a API (PJ-4DSDCA): o preço segue a
 * tabela até o envio e congela nele, revisar abre a versão seguinte com os itens copiados, o
 * rascunho cancela sem motivo e o que já saiu pede o motivo.
 */
import { beforeAll, describe, expect, it } from 'vitest'

import { pacientesAtivos } from '../base/cadastro'
import { despachar } from '../roteador'
import { registrarOrcamentos } from '../rotas/orcamentos'

const BASE = '/parceiro/portal/clinica/orcamentos'

type Item = { descricao: string; precoUnitarioCentavos: number; totalCentavos: number }
type Dados = {
  id: string
  versao: number
  versaoLida: number
  status: string
  totalCentavos: number
  enviadoEm: string | null
  publicadoEm: string | null
  validadeAte: string | null
  itens: Item[]
}

async function chamar(metodo: string, caminho: string, corpo?: unknown) {
  const resposta = await despachar(caminho, {
    method: metodo,
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
  })
  const json = (await resposta.json()) as { data: Dados; codigo?: string }
  return { status: resposta.status, data: json.data, codigo: json.codigo }
}

let pacienteId = ''

beforeAll(() => {
  registrarOrcamentos()
  pacienteId = pacientesAtivos()[0]!.id
})

describe('orçamento do tratamento na demonstração', () => {
  it('cria com os itens da tabela, envia e o preço congela; revisar abre a versão 2', async () => {
    const criado = await chamar('POST', BASE, {
      pacienteId,
      titulo: 'Castração',
      itens: [
        {
          itemCobravelId: 'demo-preco-consulta',
          fase: 'CONSULTA',
          kind: 'ATENDIMENTO',
          quantidade: 1,
        },
        {
          itemCobravelId: 'demo-preco-castracao',
          fase: 'CIRURGIA',
          kind: 'PROCEDIMENTO',
          quantidade: 1,
          obrigatorio: true,
        },
      ],
    })
    expect(criado.status).toBe(201)
    expect(criado.data).toMatchObject({ status: 'RASCUNHO', versao: 1, totalCentavos: 113000 })
    expect(criado.data.itens.map((i) => i.descricao)).toEqual([
      'Consulta clínica',
      'Castração (fêmea, até 15 kg)',
    ])

    const enviado = await chamar('POST', `${BASE}/${criado.data.id}/enviar`)
    expect(enviado.data.status).toBe('ENVIADO')
    expect(enviado.data.validadeAte).not.toBeNull()
    expect(enviado.data.publicadoEm).toBe(enviado.data.enviadoEm)

    const revisado = await chamar('POST', `${BASE}/${criado.data.id}/revisar`)
    expect(revisado.data).toMatchObject({ status: 'RASCUNHO', versao: 2, enviadoEm: null })
    /* O primeiro envio fica: é ele que faz o cancelamento pedir o motivo. */
    expect(revisado.data.publicadoEm).toBe(enviado.data.publicadoEm)
    expect(revisado.data.itens).toHaveLength(2)

    const antiga = await chamar('GET', `${BASE}/${criado.data.id}?versao=1`)
    expect(antiga.data.versaoLida).toBe(1)
  })

  it('o rascunho nunca enviado cancela sem motivo; o que já saiu pede o motivo', async () => {
    const corpo = {
      pacienteId,
      itens: [
        { itemCobravelId: 'demo-preco-hemograma', fase: 'EXAMES', kind: 'EXAME', quantidade: 1 },
      ],
    }
    const rascunho = await chamar('POST', BASE, corpo)
    const semMotivo = await chamar('POST', `${BASE}/${rascunho.data.id}/cancelar`, {})
    expect(semMotivo.data.status).toBe('CANCELADO')

    const outro = await chamar('POST', BASE, corpo)
    await chamar('POST', `${BASE}/${outro.data.id}/enviar`)
    const recusado = await chamar('POST', `${BASE}/${outro.data.id}/cancelar`, {})
    expect(recusado.status).toBe(400)
    expect(recusado.codigo).toBe('ORCAMENTO_DADOS_INVALIDOS')

    const comMotivo = await chamar('POST', `${BASE}/${outro.data.id}/cancelar`, {
      motivo: 'O responsável pediu outra data.',
    })
    expect(comMotivo.data.status).toBe('CANCELADO')
  })

  it('o item fora da tabela sem preço volta 400 com a ordem da linha', async () => {
    const resposta = await despachar(BASE, {
      method: 'POST',
      body: JSON.stringify({
        pacienteId,
        itens: [
          {
            itemCobravelId: 'demo-preco-consulta',
            fase: 'CONSULTA',
            kind: 'ATENDIMENTO',
            quantidade: 1,
          },
          { descricao: 'Curativo', fase: 'POS', kind: 'OUTRO', quantidade: 1 },
        ],
      }),
    })
    const json = (await resposta.json()) as { codigo: string; ordem: number }
    expect(resposta.status).toBe(400)
    expect(json).toMatchObject({ codigo: 'ORCAMENTO_DADOS_INVALIDOS', ordem: 1 })
  })
})
