/**
 * O modo demonstração responde os kits de prescrição como a API (PJ-4F5HPF): a lista vem sem os
 * itens, o item com dose dá 400, editar com a versão velha dá 409 PROTOCOLO_ALTERADO, "copiar para
 * os meus" mantém o nome e o desarquivado volta para o fim.
 */
import { beforeAll, describe, expect, it } from 'vitest'

import { despachar } from '../roteador'
import { registrarProtocolos } from '../rotas/protocolos'

const CLINICA = '/parceiro/portal/clinica/protocolos'
const MEUS = '/parceiro/portal/clinica/meus-protocolos'

type Item = {
  id: string
  nome: string
  tipo?: string
  pontoDaFaixa?: string
  medicamentos?: number
  medicamento?: { disponivel: boolean }
}
type Dados = { id: string; nome: string; versao: number; escopo: string; itens: Item[] }

async function chamar(metodo: string, caminho: string, corpo?: unknown) {
  const resposta = await despachar(caminho, {
    method: metodo,
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
  })
  const json = (await resposta.json()) as { data: Dados; codigo?: string }
  return { status: resposta.status, data: json.data, codigo: json.codigo }
}

const REMEDIO = {
  tipo: 'MEDICAMENTO',
  medicamentoId: 'demo-med-metronidazol-250',
  via: 'ORAL',
  frequenciaHoras: 12,
  duracaoDias: 5,
  pontoDaFaixa: 'MEIO',
}

beforeAll(() => {
  registrarProtocolos()
})

describe('kits de prescrição na demonstração', () => {
  it('a clínica de exemplo tem um kit; a lista traz o resumo, e o kit lido traz os itens', async () => {
    const lista = await chamar('GET', CLINICA)
    expect(lista.status).toBe(200)
    const primeiro = lista.data.itens[0]!
    expect(primeiro.nome).toBe('Gastroenterite aguda no cão')
    expect(primeiro).not.toHaveProperty('itens')
    expect(primeiro.medicamentos).toBe(2)

    const kit = await chamar('GET', `${CLINICA}/${primeiro.id}`)
    expect(kit.data.itens[0]!).toMatchObject({ tipo: 'MEDICAMENTO', pontoDaFaixa: 'MEIO' })
    expect(kit.data.itens[0]!.medicamento?.disponivel).toBe(true)
  })

  it('o item com dose dá 400 e nada é criado', async () => {
    const resposta = await chamar('POST', CLINICA, {
      nome: 'Com dose',
      itens: [{ ...REMEDIO, mgPorKg: 10 }],
    })
    expect(resposta.status).toBe(400)
    const lista = await chamar('GET', CLINICA)
    expect(lista.data.itens.map((k) => k.nome)).not.toContain('Com dose')
  })

  it('editar com a versão velha dá 409 PROTOCOLO_ALTERADO', async () => {
    const criado = await chamar('POST', CLINICA, { nome: 'Otite externa', itens: [REMEDIO] })
    expect(criado.status).toBe(201)
    const id = criado.data.id

    const primeira = await chamar('PATCH', `${CLINICA}/${id}`, { versao: 1, nome: 'Otite' })
    expect(primeira.status).toBe(200)
    expect(primeira.data.versao).toBe(2)

    const segunda = await chamar('PATCH', `${CLINICA}/${id}`, { versao: 1, nome: 'Otite aguda' })
    expect(segunda.status).toBe(409)
    expect(segunda.codigo).toBe('PROTOCOLO_ALTERADO')
  })

  it('"copiar para os meus" mantém o nome; de novo, ganha "(cópia)"', async () => {
    const kit = (await chamar('GET', CLINICA)).data.itens[0]!
    const copia = await chamar('POST', `${MEUS}/${kit.id}/duplicar`, {})
    expect(copia.status).toBe(201)
    expect(copia.data).toMatchObject({ escopo: 'PESSOAL', nome: kit.nome })

    const outra = await chamar('POST', `${MEUS}/${kit.id}/duplicar`, {})
    expect(outra.data.nome).toBe(`${kit.nome} (cópia)`)
  })

  it('arquivar tira da lista; desarquivar volta para o fim; a ordem é a lista inteira', async () => {
    const antes = (await chamar('GET', CLINICA)).data.itens
    const primeiro = antes[0]!.id

    await chamar('POST', `${CLINICA}/${primeiro}/arquivar`)
    const arquivados = await chamar('GET', `${CLINICA}?arquivados=true`)
    expect(arquivados.data.itens.map((k) => k.id)).toContain(primeiro)

    await chamar('POST', `${CLINICA}/${primeiro}/desarquivar`)
    const depois = (await chamar('GET', CLINICA)).data.itens
    expect(depois[depois.length - 1]!.id).toBe(primeiro)

    const invertida = [...depois].reverse().map((k) => k.id)
    const ordem = await chamar('PUT', `${CLINICA}/ordem`, { ids: invertida })
    expect(ordem.data.itens.map((k) => k.id)).toEqual(invertida)
    expect((await chamar('PUT', `${CLINICA}/ordem`, { ids: [primeiro] })).status).toBe(409)
  })
})
