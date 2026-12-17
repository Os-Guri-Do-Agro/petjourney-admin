/**
 * O modo demonstração responde os chamados de suporte como a API (PJ-B9Z9TK): a lista começa com os
 * dois chamados da clínica, abrir devolve o chamado com protocolo SUP e a primeira mensagem, e o anexo
 * vai nessa mensagem; tipo fora da lista dá 400 `UPLOAD_TIPO_NAO_PERMITIDO`.
 */
import { beforeAll, describe, expect, it } from 'vitest'

import { despachar } from '../roteador'
import { registrarSuporte } from '../rotas/suporte'

const BASE = '/parceiro/portal/suporte/chamados'

type Resposta = { status: number; data: Record<string, unknown>; codigo?: string }

async function chamar(metodo: string, caminho: string, body?: BodyInit): Promise<Resposta> {
  const resposta = await despachar(caminho, { method: metodo, ...(body ? { body } : {}) })
  const json = (await resposta.json()) as { data: Record<string, unknown>; codigo?: string }
  return { status: resposta.status, data: json.data, codigo: json.codigo }
}

beforeAll(() => {
  registrarSuporte()
})

describe('chamados de suporte na demonstração', () => {
  it('a lista traz os chamados da clínica, o mais recente primeiro', async () => {
    const { status, data } = await chamar('GET', `${BASE}?limit=50`)
    const itens = data.data as { protocolo: string; status: string }[]

    expect(status).toBe(200)
    expect(itens.map((c) => c.status)).toEqual(['AGUARDANDO_CLINICA', 'RESOLVIDO'])
  })

  it('abre com protocolo SUP e aceita o anexo na primeira mensagem', async () => {
    const aberto = await chamar(
      'POST',
      BASE,
      JSON.stringify({ categoria: 'DUVIDA', assunto: 'Teste', descricao: 'Uma dúvida de teste.' }),
    )
    expect(aberto.status).toBe(201)
    expect(aberto.data.protocolo).toMatch(/^SUP-2026-\d{6}$/)
    const mensagens = aberto.data.mensagens as { id: string; podeAnexar: boolean }[]
    expect(mensagens[0]!.podeAnexar).toBe(true)

    const forma = new FormData()
    forma.append('file', new File(['png'], 'tela.png', { type: 'image/png' }))
    const anexo = await chamar(
      'POST',
      `${BASE}/${aberto.data.id}/mensagens/${mensagens[0]!.id}/anexos`,
      forma,
    )
    expect(anexo.status).toBe(201)
    expect(anexo.data.nome).toBe('tela.png')

    const exe = new FormData()
    exe.append('file', new File(['MZ'], 'programa.exe', { type: 'application/x-msdownload' }))
    const recusado = await chamar(
      'POST',
      `${BASE}/${aberto.data.id}/mensagens/${mensagens[0]!.id}/anexos`,
      exe,
    )
    expect(recusado.status).toBe(400)
    expect(recusado.codigo).toBe('UPLOAD_TIPO_NAO_PERMITIDO')
  })

  it('a conversa: lê, resolve e, respondendo o resolvido, reabre; o fechado recusa', async () => {
    const lido = await chamar('GET', `${BASE}/chamado-demo-agenda`)
    expect(lido.status).toBe(200)
    expect((lido.data.mensagens as unknown[]).length).toBe(2)
    expect(lido.data.maisAntigas).toBeNull()

    const resolvido = await chamar('POST', `${BASE}/chamado-demo-agenda/resolver`)
    expect(resolvido.data.status).toBe('RESOLVIDO')
    expect(resolvido.data.reabrirAte).toBeTruthy()

    const reaberto = await chamar(
      'POST',
      `${BASE}/chamado-demo-agenda/mensagens`,
      JSON.stringify({ texto: 'Voltou a falhar.' }),
    )
    expect(reaberto.data.status).toBe('ABERTO')
    expect((reaberto.data.mensagens as unknown[]).length).toBe(3)

    const fechado = await chamar(
      'POST',
      `${BASE}/chamado-demo-nota/mensagens`,
      JSON.stringify({ texto: 'Oi?' }),
    )
    expect(fechado.status).toBe(409)
    expect(fechado.codigo).toBe('SUPORTE_CHAMADO_FECHADO')

    const cursor = await chamar('GET', `${BASE}/chamado-demo-agenda/mensagens?antesDe=outro`)
    expect(cursor.codigo).toBe('CURSOR_INVALIDO')
  })

  it('"Toda a clínica" traz também o chamado de outro membro', async () => {
    const meus = await chamar('GET', BASE)
    const clinica = await chamar('GET', `${BASE}?escopo=clinica`)
    expect((clinica.data.data as unknown[]).length).toBe((meus.data.data as unknown[]).length + 1)
  })
})
