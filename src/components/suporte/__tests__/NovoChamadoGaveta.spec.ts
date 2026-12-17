/**
 * "Novo chamado" (PJ-B9Z9TK): o chamado sai primeiro, com a chave e a tela de origem, e só depois
 * cada anexo na primeira mensagem dele; o duplo clique repete a mesma chave; o anexo que a API recusa
 * fica no campo com a frase dela e o chamado não abre de novo; o limite de chamados mostra a frase da
 * API; a clínica ainda não aprovada fica com 1 arquivo; tipo e tamanho errados nem entram na lista.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import FileUpload from 'primevue/fileupload'
import Select from 'primevue/select'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { Chamado } from '@/service/parceiro/suporte-service'

import NovoChamadoGaveta from '../NovoChamadoGaveta.vue'

type Servico = typeof import('@/service/parceiro/suporte-service')

const servico = vi.hoisted(() => ({
  abrirChamado: vi.fn<Servico['abrirChamado']>(),
  anexarNoChamado: vi.fn<Servico['anexarNoChamado']>(),
}))

const loja = vi.hoisted(() => ({
  estado: { parceiroId: 'p1', statusAuditoria: 'APROVADO' as string | null },
}))

vi.mock('@/service/parceiro/suporte-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/stores/parceiro', () => ({ useParceiroStore: () => loja.estado }))

i18n.global.locale.value = 'pt'

function chamado(extra: Partial<Chamado> = {}): Chamado {
  return {
    id: 'ch1',
    protocolo: 'SUP-2026-000123',
    categoria: 'PROBLEMA',
    assunto: 'QA 17/12 teste',
    status: 'ABERTO',
    tela: 'clinica.agenda',
    criadoEm: '2026-12-17T07:00:00.000Z',
    ultimaMensagemEm: '2026-12-17T07:00:00.000Z',
    ultimaMensagemLado: 'CLINICA',
    autorNome: 'Marina',
    souAutor: true,
    reabrirAte: null,
    fechadoEm: null,
    fuso: 'America/Sao_Paulo',
    atendenteNome: null,
    podeResponder: true,
    podeResolver: true,
    mensagens: [
      {
        id: 'm1',
        lado: 'CLINICA',
        texto: 'Chamado de teste.',
        criadaEm: '2026-12-17T07:00:00.000Z',
        autor: { nome: 'Marina', souEu: true },
        anexos: [],
        podeAnexar: true,
      },
    ],
    maisAntigas: null,
    ...extra,
  }
}

const montados: VueWrapper[] = []

async function montar(props: Record<string, unknown> = { tela: 'clinica.agenda' }) {
  const wrapper = mount(NovoChamadoGaveta, {
    props: { visible: true, ...props },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

async function preencher(wrapper: VueWrapper) {
  wrapper.findComponent(Select).vm.$emit('update:modelValue', 'PROBLEMA')
  await wrapper.find('#nc-assunto').setValue('QA 17/12 teste')
  await wrapper.find('#nc-descricao').setValue('Chamado de teste, pode fechar.')
}

async function escolher(wrapper: VueWrapper, ...arquivos: File[]) {
  wrapper.findComponent(FileUpload).vm.$emit('uploader', { files: arquivos })
  await flushPromises()
}

async function enviar(wrapper: VueWrapper) {
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

const png = (nome = 'tela.png', tamanho = 4) =>
  new File([new Uint8Array(tamanho)], nome, { type: 'image/png' })

beforeEach(() => {
  servico.abrirChamado.mockReset()
  servico.anexarNoChamado.mockReset()
  loja.estado = reactive({ parceiroId: 'p1', statusAuditoria: 'APROVADO' })
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('NovoChamadoGaveta', () => {
  it('abre o chamado com a tela de origem e só depois manda o anexo na primeira mensagem', async () => {
    const ordem: string[] = []
    servico.abrirChamado.mockImplementation(async () => {
      ordem.push('chamado')
      return chamado()
    })
    servico.anexarNoChamado.mockImplementation(async (_c, _m, arquivo) => {
      ordem.push(`anexo:${arquivo.name}`)
      return { id: 'a1', nome: arquivo.name, mimetype: arquivo.type, tamanho: arquivo.size }
    })
    const wrapper = await montar()
    await preencher(wrapper)
    await escolher(wrapper, png())

    await enviar(wrapper)

    expect(ordem).toEqual(['chamado', 'anexo:tela.png'])
    const [corpo, chave, params] = servico.abrirChamado.mock.calls[0]!
    expect(corpo).toEqual({
      categoria: 'PROBLEMA',
      assunto: 'QA 17/12 teste',
      descricao: 'Chamado de teste, pode fechar.',
      tela: 'clinica.agenda',
    })
    expect(chave).toMatch(/[0-9a-f-]{36}/)
    expect(params).toEqual({ parceiroId: 'p1' })
    expect(servico.anexarNoChamado.mock.calls[0]!.slice(0, 2)).toEqual(['ch1', 'm1'])
    expect(wrapper.emitted('aberto')?.[0]?.[0]).toMatchObject({ protocolo: 'SUP-2026-000123' })
    expect(wrapper.emitted('update:visible')?.slice(-1)[0]).toEqual([false])
  })

  it('sem tela de origem, o campo invisível não vai', async () => {
    servico.abrirChamado.mockResolvedValue(chamado())
    const wrapper = await montar({ tela: null })
    await preencher(wrapper)
    await enviar(wrapper)

    expect(servico.abrirChamado.mock.calls[0]![0]).not.toHaveProperty('tela')
  })

  it('o envio que falhou repete a mesma chave (a rede que cai não abre dois)', async () => {
    servico.abrirChamado
      .mockRejectedValueOnce(new ApiError('Sem conexão.', 503))
      .mockResolvedValueOnce(chamado())
    const wrapper = await montar()
    await preencher(wrapper)

    await enviar(wrapper)
    expect(wrapper.text()).toContain('Sem conexão.')
    await enviar(wrapper)

    const [primeira, segunda] = servico.abrirChamado.mock.calls
    expect(primeira![1]).toBe(segunda![1])
  })

  it('anexo recusado fica no campo com a frase da API, e o próximo envio só manda o anexo', async () => {
    servico.abrirChamado.mockResolvedValue(chamado())
    servico.anexarNoChamado.mockRejectedValueOnce(
      new ApiError('O anexo precisa ser imagem ou PDF.', 400, undefined, undefined, {
        codigo: 'UPLOAD_TIPO_NAO_PERMITIDO',
      }),
    )
    const wrapper = await montar()
    await preencher(wrapper)
    await escolher(wrapper, png('programa.png'))

    await enviar(wrapper)

    expect(wrapper.text()).toContain('O anexo precisa ser imagem ou PDF.')
    expect(wrapper.text()).toContain('SUP-2026-000123')
    expect(wrapper.emitted('aberto')).toBeUndefined()

    wrapper
      .findAll('button')
      .find((b) => b.text() === 'Concluir sem os anexos')!
      .trigger('click')
    await flushPromises()

    expect(servico.abrirChamado).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('aberto')).toHaveLength(1)
  })

  it('o limite de chamados em andamento mostra a frase da API', async () => {
    servico.abrirChamado.mockRejectedValue(
      new ApiError('A clínica já tem 1 chamado em andamento.', 409, undefined, undefined, {
        codigo: 'SUPORTE_LIMITE_DE_ABERTOS',
      }),
    )
    const wrapper = await montar()
    await preencher(wrapper)
    await enviar(wrapper)

    expect(wrapper.text()).toContain('A clínica já tem 1 chamado em andamento.')
    expect(servico.anexarNoChamado).not.toHaveBeenCalled()
  })

  it('sem categoria, assunto e descrição válidos, nada sai', async () => {
    const wrapper = await montar()
    await enviar(wrapper)

    expect(servico.abrirChamado).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escolha a categoria do chamado.')
  })

  it('clínica ainda não aprovada: 1 arquivo; o segundo não entra', async () => {
    loja.estado.statusAuditoria = 'PENDENTE'
    const wrapper = await montar()

    expect(wrapper.text()).toContain('1 arquivo:')
    await escolher(wrapper, png('um.png'), png('dois.png'))

    expect(wrapper.text()).toContain('um.png')
    expect(wrapper.text()).not.toContain('dois.png')
    expect(wrapper.findComponent(FileUpload).exists()).toBe(false)
  })

  it('tipo fora da lista e tamanho acima do teto nem entram na lista', async () => {
    const wrapper = await montar()
    const exe = new File(['MZ'], 'programa.exe', { type: 'application/x-msdownload' })
    const grande = png('grande.png', 10 * 1024 * 1024 + 1)

    await escolher(wrapper, exe, grande)

    expect(wrapper.text()).toContain('programa.exe: o anexo precisa ser imagem')
    expect(wrapper.text()).toContain('grande.png passa de 10 MB.')
    expect(wrapper.findAll('.nc__anexos li')).toHaveLength(0)
  })
})
