/**
 * O modo demonstração responde o orçamento do tratamento como a API (PJ-4DSDCA): o preço segue a
 * tabela até o envio e congela nele, revisar abre a versão seguinte com os itens copiados, o
 * rascunho cancela sem motivo e o que já saiu pede o motivo. Depois da resposta do responsável
 * (PJ-6S5B1U): a decisão de cada item, o total aprovado e a conta que a aprovação abriu.
 */
import { beforeAll, describe, expect, it } from 'vitest'

import { pacientesAtivos } from '../base/cadastro'
import { respostasDosOrcamentos } from '../dados/orcamentos'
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

type Respondido = Omit<Dados, 'itens'> & {
  totalAprovadoCentavos: number | null
  itens: Array<Item & { decisao: string | null }>
  decisoes: Array<{ versao: number; decisao: string; canal: string }>
  conta: { numero: number; status: string; totalCentavos: number } | null
  contaAberta: boolean
  usaFinanceiro: boolean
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

  it('a clínica de exemplo traz um orçamento de cada resposta do responsável', async () => {
    const lista = (await despachar(BASE, { method: 'GET' }).then((r) => r.json())) as {
      data: { itens: Array<{ id: string; numero: number; status: string }> }
    }
    const daHistoria = Object.fromEntries(
      lista.data.itens.map((o) => [o.id, `${o.numero} ${o.status}`]),
    )
    expect(daHistoria).toMatchObject({
      'demo-orcamento-frida': '1 APROVADO',
      'demo-orcamento-tobias': '2 RECUSADO',
      'demo-orcamento-duque': '3 APROVADO_PARCIAL',
      'demo-orcamento-chico': '4 ENVIADO',
    })
  })

  it('o aprovado em parte do Duque: a decisão de cada item, o total aprovado e a conta aberta', async () => {
    const resposta = await despachar(`${BASE}/demo-orcamento-duque`, { method: 'GET' })
    const { data } = (await resposta.json()) as { data: Respondido }
    expect(data.itens.map((i) => i.decisao)).toEqual([
      'APROVADO',
      'APROVADO',
      'APROVADO',
      'RECUSADO',
      'APROVADO',
      'APROVADO',
      'RECUSADO',
    ])
    expect(data).toMatchObject({
      totalCentavos: 198400,
      totalAprovadoCentavos: 157500,
      contaAberta: true,
      usaFinanceiro: true,
      conta: { numero: 301, status: 'ABERTA', totalCentavos: 157500, recebidoCentavos: 0 },
    })
    expect(data.decisoes).toEqual([
      expect.objectContaining({ versao: 1, decisao: 'APROVADO_PARCIAL', canal: 'APP' }),
    ])
  })

  it('o recusado revisa para a versão 2; o aprovado não revisa e, cancelado, cancela a conta', async () => {
    const revisado = await despachar(`${BASE}/demo-orcamento-tobias/revisar`, { method: 'POST' })
    const { data: v2 } = (await revisado.json()) as { data: Respondido }
    expect(v2).toMatchObject({ status: 'RASCUNHO', versao: 2, contaAberta: false })
    expect(v2.itens.every((i) => i.decisao === null)).toBe(true)
    expect(v2.decisoes).toHaveLength(1)
    const v1 = await despachar(`${BASE}/demo-orcamento-tobias?versao=1`, { method: 'GET' })
    const { data: lida } = (await v1.json()) as { data: Respondido }
    expect(lida.itens.every((i) => i.decisao === 'RECUSADO')).toBe(true)

    const duque = await chamar('POST', `${BASE}/demo-orcamento-duque/revisar`)
    expect(duque).toMatchObject({ status: 409, codigo: 'ORCAMENTO_JA_RESPONDIDO' })

    const cancelado = await despachar(`${BASE}/demo-orcamento-duque/cancelar`, {
      method: 'POST',
      body: JSON.stringify({ motivo: 'O Ricardo decidiu adiar a cirurgia.' }),
    })
    const { data } = (await cancelado.json()) as { data: Respondido }
    expect(data).toMatchObject({
      status: 'CANCELADO',
      contaAberta: false,
      conta: { status: 'CANCELADA', totalCentavos: 0 },
    })
  })

  it('cada resposta vira um aviso no sino; só a de ontem à noite chega sem ler', () => {
    expect(
      respostasDosOrcamentos().map((r) => `${r.numero} ${r.decisao} ${r.lida ? 'lida' : 'nova'}`),
    ).toEqual(['1 APROVADO lida', '2 RECUSADO lida', '3 APROVADO_PARCIAL nova'])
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
