/**
 * O modo demonstração responde os kits de prescrição como a API (PJ-4F5HPF): a lista vem sem os
 * itens, o item com dose dá 400, editar com a versão velha dá 409 PROTOCOLO_ALTERADO, "copiar para
 * os meus" mantém o nome e o desarquivado volta para o fim.
 */
import { beforeAll, describe, expect, it } from 'vitest'

import { PACIENTES } from '../base/cadastro'
import { abrirAvulso, registroDoAtendimento } from '../dados/prontuario'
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

/* ------------------------------------------------------------- no atendimento (PJ-73729J) */

type Avaliado = {
  itemId: string
  situacao: string
  confirmacoes: string[]
  dose: { mgReal: number } | null
}
type Previa = {
  chaveDaPrevia: string
  versaoDoProtocolo: number
  peso: { kg: number; origem: string } | null
  itens: Avaliado[]
}

async function chamarNoAtendimento<T>(metodo: string, caminho: string, corpo?: unknown) {
  const resposta = await despachar(caminho, {
    method: metodo,
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
  })
  const json = (await resposta.json()) as { data: T; codigo?: string }
  return { status: resposta.status, data: json.data, codigo: json.codigo }
}

describe('kits no atendimento da demonstração', () => {
  it('só os kits da espécie; a prévia faz a conta; o aplicar é tudo ou nada e uma vez só', async () => {
    const cao = PACIENTES.find((p) => p.especie === 'CACHORRO' && !p.alertas?.length)!
    const gato = PACIENTES.find((p) => p.especie === 'GATO')!
    const doCao = abrirAvulso(cao.id, null, 'CONSULTA')!
    const doGato = abrirAvulso(gato.id, null, 'CONSULTA')!

    const criado = await chamar('POST', CLINICA, {
      nome: 'Kit do cão no atendimento',
      especies: ['CACHORRO'],
      itens: [REMEDIO, { tipo: 'ORIENTACAO', orientacao: 'Comida leve.' }],
    })
    const kitId = criado.data.id
    const base = (id: string) => `/parceiro/portal/clinica/atendimentos/${id}/protocolos`

    type Disponiveis = { clinica: { id: string }[]; jaAplicados: string[] }
    const paraOGato = await chamarNoAtendimento<Disponiveis>(
      'GET',
      `${base(doGato.id)}/disponiveis`,
    )
    expect(paraOGato.data.clinica.map((k) => k.id)).not.toContain(kitId)
    const paraOCao = await chamarNoAtendimento<Disponiveis>('GET', `${base(doCao.id)}/disponiveis`)
    expect(paraOCao.data.clinica.map((k) => k.id)).toContain(kitId)

    /* 1,6 kg: 30 mg viram 1/4 de 250 mg (62,5 mg), e o arredondamento pede confirmação. */
    const previa = await chamarNoAtendimento<Previa>(
      'GET',
      `${base(doCao.id)}/${kitId}/previa?pesoKg=1.6`,
    )
    const remedio = previa.data.itens[0]!
    expect(previa.data.peso).toEqual({ kg: 1.6, origem: 'INFORMADO' })
    expect(remedio.situacao).toBe('EXIGE_CONFIRMACAO')
    expect(remedio.confirmacoes).toEqual(['DOSE_ARREDONDADA'])
    expect(remedio.dose?.mgReal).toBe(62.5)

    const r = registroDoAtendimento(doCao.id)!
    const corpo = {
      versao: r.versao,
      dispositivoId: 'aba-teste',
      versaoDoProtocolo: previa.data.versaoDoProtocolo,
      chaveDaPrevia: previa.data.chaveDaPrevia,
      pesoKg: 1.6,
    }
    const sem = await chamarNoAtendimento('POST', `${base(doCao.id)}/${kitId}/aplicar`, corpo)
    expect(sem.status).toBe(409)
    expect(sem.codigo).toBe('PROTOCOLO_EXIGE_CONFIRMACAO')
    expect(registroDoAtendimento(doCao.id)!.prescricoes).toHaveLength(0)

    const aMais = await chamarNoAtendimento('POST', `${base(doCao.id)}/${kitId}/aplicar`, {
      ...corpo,
      confirmacoes: [{ itemId: remedio.itemId, tipo: 'FORA_DA_FAIXA' }],
    })
    expect(aMais.codigo).toBe('PROTOCOLO_CONFIRMACAO_NAO_PEDIDA')

    const certo = await chamarNoAtendimento<{ versao: number; orientacoesAnexadas: boolean }>(
      'POST',
      `${base(doCao.id)}/${kitId}/aplicar`,
      { ...corpo, confirmacoes: [{ itemId: remedio.itemId, tipo: 'DOSE_ARREDONDADA' }] },
    )
    expect(certo.status).toBe(201)
    expect(certo.data.versao).toBe(corpo.versao + 1)
    expect(certo.data.orientacoesAnexadas).toBe(true)
    expect(registroDoAtendimento(doCao.id)!.prescricoes).toHaveLength(1)
    expect(registroDoAtendimento(doCao.id)!.conduta.orientacoes).toContain('Comida leve.')

    const deNovo = await chamarNoAtendimento('POST', `${base(doCao.id)}/${kitId}/aplicar`, {
      ...corpo,
      versao: certo.data.versao,
    })
    expect(deNovo.codigo).toBe('PROTOCOLO_JA_APLICADO')
    const depois = await chamarNoAtendimento<Disponiveis>('GET', `${base(doCao.id)}/disponiveis`)
    expect(depois.data.jaAplicados).toContain(kitId)
  })
})
