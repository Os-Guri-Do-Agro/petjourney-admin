/**
 * O modo demonstração responde os modelos de prontuário como a API: os 6 iniciais da clínica, os
 * seus começando vazios, "copiar para os meus" com o nome livre, e no atendimento o aplicar (texto
 * depois do escrito, uma vez só), as respostas no PATCH (recusa fora dos limites), a evolução e o
 * obrigatório vazio no finalizar.
 */
import { beforeAll, describe, expect, it } from 'vitest'

import { PACIENTES } from '../base/cadastro'
import { abrirAvulso, registroDoAtendimento } from '../dados/prontuario'
import { despachar } from '../roteador'
import { registrarModelosDeProntuario } from '../rotas/modelos-de-prontuario'
import { registrarProntuario } from '../rotas/prontuario'

const CLINICA = '/parceiro/portal/clinica/modelos-de-prontuario'
const MEUS = '/parceiro/portal/clinica/meus-modelos-de-prontuario'
const atendimento = (id: string) => `/parceiro/portal/clinica/atendimentos/${id}`

async function chamar<T = Record<string, unknown>>(
  metodo: string,
  caminho: string,
  corpo?: unknown,
) {
  const resposta = await despachar(caminho, {
    method: metodo,
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
  })
  const json = (await resposta.json()) as {
    data: T
    codigo?: string
    reason?: string
    campo?: string
  }
  return { status: resposta.status, data: json.data, codigo: json.codigo, json }
}

type Resumo = { id: string; nome: string; versao: number; inicial: boolean; secao: string }
type Lista = { itens: Resumo[]; limites: { ativos: number; maximoDeAtivos: number } }
type Campo = { id: string; rotulo: string; valor: unknown; referencia: string | null }
type Lidos = {
  versao: number
  evolucao: { texto: string | null }
  aplicacoes: { id: string; modeloId: string; campos: Campo[] }[]
  faltamParaFinalizar: { campoId: string }[]
}

beforeAll(() => {
  registrarProntuario()
  registrarModelosDeProntuario()
})

describe('modelos de prontuário na demonstração', () => {
  it('a clínica começa com os iniciais; os seus, vazios; copiar para os meus mantém o nome', async () => {
    const evolucao = await chamar<Lista>('GET', `${CLINICA}?secao=EVOLUCAO`)
    expect(evolucao.data.itens.map((m) => m.nome)).toEqual(['Retorno', 'Evolução clínica (SOAP)'])
    expect(evolucao.data.itens.every((m) => m.inicial)).toBe(true)

    const meus = await chamar<Lista>('GET', `${MEUS}?secao=EVOLUCAO`)
    expect(meus.data).toEqual({ itens: [], limites: { ativos: 0, maximoDeAtivos: 50 } })

    const soap = evolucao.data.itens[1]!
    const copia = await chamar<Resumo>('POST', `${MEUS}/${soap.id}/duplicar`, {})
    expect(copia.status).toBe(201)
    expect(copia.data.nome).toBe('Evolução clínica (SOAP)')
    const outra = await chamar<Resumo>('POST', `${MEUS}/${soap.id}/duplicar`, {})
    expect(outra.data.nome).toBe('Evolução clínica (SOAP) (cópia)')

    const velha = await chamar('PATCH', `${MEUS}/${copia.data.id}`, { versao: 99, nome: 'Outro' })
    expect(velha.codigo).toBe('MODELO_ALTERADO')
  })
})

describe('modelos no atendimento da demonstração', () => {
  it('aplicar põe o texto depois; responder recusa fora dos limites; obrigatório trava o fim', async () => {
    const cao = PACIENTES.find((p) => p.especie === 'CACHORRO')!
    const r = abrirAvulso(cao.id, null, 'CONSULTA')!
    const dispositivoId = 'aba-teste'
    await chamar('PATCH', atendimento(r.id), {
      secao: 'EXAME_FISICO',
      dados: { observacao: 'Escrito antes.' },
      versao: r.versao,
      dispositivoId,
    })

    type Disponiveis = { clinica: Resumo[]; jaAplicados: string[] }
    const lista = await chamar<Disponiveis>(
      'GET',
      `${atendimento(r.id)}/modelos/disponiveis?secao=EXAME_FISICO`,
    )
    const nomes = lista.data.clinica.map((m) => m.nome)
    expect(nomes).toContain('Exame físico padrão do cão')
    expect(nomes).not.toContain('Exame físico padrão do gato')
    const doCao = lista.data.clinica.find((m) => m.nome === 'Exame físico padrão do cão')!

    const aplicado = await chamar<{ versao: number; textoAnexadoEm: string }>(
      'POST',
      `${atendimento(r.id)}/modelos`,
      { modeloId: doCao.id, versaoDoModelo: doCao.versao, versao: r.versao, dispositivoId },
    )
    expect(aplicado.status).toBe(201)
    expect(aplicado.data.textoAnexadoEm).toBe('observacao')
    expect(registroDoAtendimento(r.id)!.exame.observacao).toMatch(/^Escrito antes\.\n\nLinfonodos:/)

    const deNovo = await chamar('POST', `${atendimento(r.id)}/modelos`, {
      modeloId: doCao.id,
      versaoDoModelo: doCao.versao,
      versao: aplicado.data.versao,
      dispositivoId,
    })
    expect(deNovo.codigo).toBe('MODELO_JA_APLICADO')

    const lidos = await chamar<Lidos>('GET', `${atendimento(r.id)}/modelos`)
    const temperatura = lidos.data.aplicacoes[0]!.campos.find((c) => c.rotulo === 'Temperatura')!
    expect(lidos.data.faltamParaFinalizar.map((f) => f.campoId)).toContain(temperatura.id)

    const fora = await chamar('PATCH', atendimento(r.id), {
      secao: 'EXAME_FISICO',
      dados: { modelos: { respostas: [{ campoId: temperatura.id, valor: 50 }] } },
      versao: lidos.data.versao,
      dispositivoId,
    })
    expect(fora.status).toBe(400)
    expect(fora.json).toMatchObject({
      codigo: 'ATENDIMENTO_INVALIDO',
      reason: 'FORA_DOS_LIMITES',
      campo: 'modelos.respostas.0.valor',
    })

    const finalizarVazio = await chamar('POST', `${atendimento(r.id)}/finalizar`, {
      versao: lidos.data.versao,
      dispositivoId,
      senha: 'x',
    })
    expect(finalizarVazio.json).toMatchObject({ codigo: 'ATENDIMENTO_INCOMPLETO' })
    expect((finalizarVazio.json as { faltam?: string[] }).faltam).toContain(
      'MODELO_CAMPO_OBRIGATORIO',
    )

    const certo = await chamar<{ versao: number; semMudanca: boolean }>(
      'PATCH',
      atendimento(r.id),
      {
        secao: 'EXAME_FISICO',
        dados: { modelos: { respostas: [{ campoId: temperatura.id, valor: 40.5 }] } },
        versao: lidos.data.versao,
        dispositivoId,
      },
    )
    expect(certo.data.semMudanca).toBe(false)
    expect(certo.data.versao).toBe(lidos.data.versao + 1)
    const depois = await chamar<Lidos>('GET', `${atendimento(r.id)}/modelos`)
    const respondida = depois.data.aplicacoes[0]!.campos.find((c) => c.id === temperatura.id)!
    expect(respondida).toMatchObject({ valor: 40.5, referencia: 'ACIMA' })
    expect(depois.data.faltamParaFinalizar).toEqual([])
  })

  it('a evolução grava pelo PATCH da seção EVOLUCAO e se lê com os modelos', async () => {
    const cao = PACIENTES.find((p) => p.especie === 'CACHORRO')!
    const r = abrirAvulso(cao.id, null, 'RETORNO')!
    const gravada = await chamar<{ versao: number }>('PATCH', atendimento(r.id), {
      secao: 'EVOLUCAO',
      dados: { texto: '  Comendo bem.  ' },
      versao: r.versao,
      dispositivoId: 'aba-teste',
    })
    expect(gravada.status).toBe(200)
    const lidos = await chamar<Lidos>('GET', `${atendimento(r.id)}/modelos`)
    expect(lidos.data.evolucao.texto).toBe('Comendo bem.')

    await chamar('PATCH', atendimento(r.id), {
      secao: 'EVOLUCAO',
      dados: { texto: null },
      versao: gravada.data.versao,
      dispositivoId: 'aba-teste',
    })
    const limpa = await chamar<Lidos>('GET', `${atendimento(r.id)}/modelos`)
    expect(limpa.data.evolucao.texto).toBeNull()
  })
})
