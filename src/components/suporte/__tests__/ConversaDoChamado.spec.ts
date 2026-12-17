/**
 * A conversa do chamado (PJ-8ZNMEC): o texto é texto (um `<b>oi</b>` aparece com as tags), o autor
 * do suporte é "<nome> · Suporte PetJourney"; "Ver mensagens anteriores" põe as antigas acima e some
 * no fim, e o cursor inválido relê o chamado; responder manda a chave e, no limite de chamados em
 * andamento, o texto fica na caixa com a frase da API; o resolvido mostra o prazo de reabertura; o
 * fechado não tem caixa de resposta e oferece o "Novo chamado" com o assunto; "Meu problema foi
 * resolvido" só com `podeResolver`; o chamado que não é seu volta para a lista; o anexo abre pela URL.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { Chamado, MensagemDoChamado } from '@/service/parceiro/suporte-service'

import { avisarConversaDoChamado } from '../avisos-do-suporte'
import ConversaDoChamado from '../ConversaDoChamado.vue'

type Servico = typeof import('@/service/parceiro/suporte-service')

const servico = vi.hoisted(() => ({
  lerChamado: vi.fn<Servico['lerChamado']>(),
  mensagensAnteriores: vi.fn<Servico['mensagensAnteriores']>(),
  responderChamado: vi.fn<Servico['responderChamado']>(),
  resolverChamado: vi.fn<Servico['resolverChamado']>(),
  urlDoAnexoDoChamado: vi.fn<Servico['urlDoAnexoDoChamado']>(),
}))

vi.mock('@/service/parceiro/suporte-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/stores/parceiro', () => ({
  useParceiroStore: () => ({ parceiroId: 'p1', statusAuditoria: 'APROVADO' }),
}))

i18n.global.locale.value = 'pt'

function mensagem(id: string, extra: Partial<MensagemDoChamado> = {}): MensagemDoChamado {
  return {
    id,
    lado: 'CLINICA',
    texto: `Mensagem ${id}`,
    criadaEm: '2026-12-16T13:00:00.000Z',
    autor: { nome: 'Marina', souEu: true },
    anexos: [],
    podeAnexar: false,
    ...extra,
  }
}

function chamado(extra: Partial<Chamado> = {}): Chamado {
  return {
    id: 'ch1',
    protocolo: 'SUP-2026-000123',
    categoria: 'PROBLEMA',
    assunto: 'A agenda não abre',
    status: 'AGUARDANDO_CLINICA',
    tela: 'clinica.agenda',
    criadoEm: '2026-12-16T13:00:00.000Z',
    ultimaMensagemEm: '2026-12-16T14:00:00.000Z',
    ultimaMensagemLado: 'SUPORTE',
    autorNome: 'Marina',
    souAutor: true,
    reabrirAte: null,
    fechadoEm: null,
    fuso: 'America/Sao_Paulo',
    atendenteNome: 'Carla',
    podeResponder: true,
    podeResolver: true,
    mensagens: [
      mensagem('m1', { texto: '<b>oi</b>\nsegunda linha' }),
      mensagem('m2', {
        lado: 'SUPORTE',
        texto: 'Pode tentar de novo?',
        autor: { nome: 'Carla', souEu: false },
        anexos: [{ id: 'a1', nome: 'passo.png', mimetype: 'image/png', tamanho: 2048 }],
      }),
      mensagem('m3', { lado: 'SUPORTE', texto: 'Sem nome', autor: { nome: null, souEu: false } }),
    ],
    maisAntigas: null,
    ...extra,
  }
}

const UiPaginaStub = {
  props: ['titulo', 'resumo'],
  template:
    '<div><h1>{{ titulo }}</h1><p class="resumo">{{ resumo }}</p><slot name="voltar" /><slot name="acoes" /><slot /><slot name="sempre" /></div>',
}
const GavetaStub = {
  props: ['visible', 'assunto', 'tela'],
  template: '<div class="gaveta-stub" :data-visivel="String(visible)" :data-assunto="assunto" />',
}

const montados: VueWrapper[] = []

async function montar() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:qualquer(.*)*', component: { template: '<div />' } }],
  })
  await router.push('/suporte/chamados/ch1')
  await router.isReady()
  const wrapper = mount(ConversaDoChamado, {
    props: { id: 'ch1' },
    global: {
      plugins: [i18n, PrimeVue, ToastService, router],
      stubs: { UiPagina: UiPaginaStub, NovoChamadoGaveta: GavetaStub },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return { wrapper, router }
}

function botao(wrapper: VueWrapper, texto: string) {
  return wrapper.findAll('button').find((b) => b.text().includes(texto))
}

beforeEach(() => {
  for (const f of Object.values(servico)) f.mockReset()
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
  vi.restoreAllMocks()
})

describe('ConversaDoChamado', () => {
  it('desenha o texto como texto, com as quebras, e os autores do suporte', async () => {
    servico.lerChamado.mockResolvedValue(chamado())
    const { wrapper } = await montar()

    const textos = wrapper.findAll('.cdc__texto')
    expect(textos[0]!.text()).toContain('<b>oi</b>')
    expect(textos[0]!.element.textContent).toContain('\nsegunda linha')
    expect(wrapper.find('.cdc__texto b').exists()).toBe(false)
    expect(wrapper.text()).toContain('Você')
    expect(wrapper.text()).toContain('Carla · Suporte PetJourney')
    expect(wrapper.findAll('.cdc__autor strong')[2]!.text()).toBe('Suporte PetJourney')
    expect(wrapper.text()).toContain('O suporte espera a sua resposta')
    expect(wrapper.find('.resumo').text()).toBe('SUP-2026-000123 · Problema')
  })

  it('"Ver mensagens anteriores" põe as antigas acima e some no fim', async () => {
    servico.lerChamado.mockResolvedValue(chamado({ maisAntigas: 'm1' }))
    servico.mensagensAnteriores.mockResolvedValue({
      mensagens: [mensagem('m0', { texto: 'A primeira de todas' })],
      maisAntigas: null,
    })
    const { wrapper } = await montar()

    await botao(wrapper, 'Ver mensagens anteriores')!.trigger('click')
    await flushPromises()

    expect(servico.mensagensAnteriores).toHaveBeenCalledWith('ch1', 'm1', { parceiroId: 'p1' })
    expect(wrapper.findAll('.cdc__texto')[0]!.text()).toBe('A primeira de todas')
    expect(botao(wrapper, 'Ver mensagens anteriores')).toBeUndefined()
  })

  it('cursor inválido relê o chamado', async () => {
    servico.lerChamado.mockResolvedValue(chamado({ maisAntigas: 'm1' }))
    servico.mensagensAnteriores.mockRejectedValue(
      new ApiError('Cursor inválido.', 400, undefined, undefined, { codigo: 'CURSOR_INVALIDO' }),
    )
    const { wrapper } = await montar()

    await botao(wrapper, 'Ver mensagens anteriores')!.trigger('click')
    await flushPromises()

    expect(servico.lerChamado).toHaveBeenCalledTimes(2)
  })

  it('o toque no aviso deste chamado no sino relê a conversa; o de outro chamado, não', async () => {
    servico.lerChamado.mockResolvedValue(chamado())
    const { wrapper } = await montar()
    await wrapper.find('#cdc-resposta').setValue('Rascunho da resposta')

    avisarConversaDoChamado({ tipo: 'SUPORTE_CHAMADO_RESPONDIDO', dados: { chamadoId: 'outro' } })
    await flushPromises()
    expect(servico.lerChamado).toHaveBeenCalledTimes(1)

    servico.lerChamado.mockResolvedValue(
      chamado({
        mensagens: [
          ...chamado().mensagens,
          mensagem('m4', {
            lado: 'SUPORTE',
            texto: 'Resposta nova',
            autor: { nome: 'Carla', souEu: false },
          }),
        ],
      }),
    )
    avisarConversaDoChamado({ tipo: 'SUPORTE_CHAMADO_RESPONDIDO', dados: { chamadoId: 'ch1' } })
    await flushPromises()

    expect(servico.lerChamado).toHaveBeenCalledTimes(2)
    const textos = wrapper.findAll('.cdc__texto')
    expect(textos[textos.length - 1]!.text()).toBe('Resposta nova')
    expect((wrapper.find('#cdc-resposta').element as HTMLTextAreaElement).value).toBe(
      'Rascunho da resposta',
    )
  })

  it('responde com a chave e usa o chamado que volta', async () => {
    servico.lerChamado.mockResolvedValue(chamado())
    servico.responderChamado.mockResolvedValue(
      chamado({ status: 'ABERTO', mensagens: [mensagem('m9', { texto: 'Agora foi' })] }),
    )
    const { wrapper } = await montar()

    await wrapper.find('#cdc-resposta').setValue('  Agora foi  ')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    const [id, texto, chave, params] = servico.responderChamado.mock.calls[0]!
    expect([id, texto, params]).toEqual(['ch1', 'Agora foi', { parceiroId: 'p1' }])
    expect(chave).toMatch(/[0-9a-f-]{36}/)
    expect((wrapper.find('#cdc-resposta').element as HTMLTextAreaElement).value).toBe('')
    expect(wrapper.findAll('.cdc__texto').map((t) => t.text())).toEqual(['Agora foi'])
  })

  it('no limite de chamados em andamento o texto fica na caixa, com a frase da API', async () => {
    servico.lerChamado.mockResolvedValue(
      chamado({ status: 'RESOLVIDO', reabrirAte: '2026-12-24T02:59:59.000Z', podeResolver: false }),
    )
    servico.responderChamado.mockRejectedValue(
      new ApiError('A clínica já tem 20 chamados em andamento.', 409, undefined, undefined, {
        codigo: 'SUPORTE_LIMITE_DE_ABERTOS',
      }),
    )
    const { wrapper } = await montar()

    expect(wrapper.text()).toContain('responda até 23 de dezembro')
    expect(botao(wrapper, 'Meu problema foi resolvido')).toBeUndefined()

    await wrapper.find('#cdc-resposta').setValue('Voltou a falhar')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('A clínica já tem 20 chamados em andamento.')
    expect((wrapper.find('#cdc-resposta').element as HTMLTextAreaElement).value).toBe(
      'Voltou a falhar',
    )
  })

  it('o reenvio do mesmo texto repete a chave', async () => {
    servico.lerChamado.mockResolvedValue(chamado())
    servico.responderChamado
      .mockRejectedValueOnce(new ApiError('Sem conexão.', 503))
      .mockResolvedValueOnce(chamado())
    const { wrapper } = await montar()

    await wrapper.find('#cdc-resposta').setValue('Oi')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    const [primeira, segunda] = servico.responderChamado.mock.calls
    expect(primeira![2]).toBe(segunda![2])
  })

  it('fechado: sem caixa de resposta, com o "Novo chamado" já com o assunto', async () => {
    servico.lerChamado.mockResolvedValue(
      chamado({ status: 'FECHADO', podeResponder: false, podeResolver: false }),
    )
    const { wrapper } = await montar()

    expect(wrapper.find('#cdc-resposta').exists()).toBe(false)
    expect(wrapper.text()).toContain(
      'Chamado fechado. Abra um novo e cite o protocolo SUP-2026-000123.',
    )
    await botao(wrapper, 'Novo chamado')!.trigger('click')
    await flushPromises()

    const gaveta = wrapper.find('.gaveta-stub')
    expect(gaveta.attributes('data-visivel')).toBe('true')
    expect(gaveta.attributes('data-assunto')).toBe('A agenda não abre')
  })

  it('"Meu problema foi resolvido" manda o resolver e usa o chamado que volta', async () => {
    servico.lerChamado.mockResolvedValue(chamado())
    servico.resolverChamado.mockResolvedValue(
      chamado({ status: 'RESOLVIDO', podeResolver: false, reabrirAte: '2026-12-24T02:59:59.000Z' }),
    )
    const { wrapper } = await montar()

    await botao(wrapper, 'Meu problema foi resolvido')!.trigger('click')
    await flushPromises()

    expect(servico.resolverChamado).toHaveBeenCalledWith('ch1', { parceiroId: 'p1' })
    expect(wrapper.text()).toContain('Resolvido')
    expect(botao(wrapper, 'Meu problema foi resolvido')).toBeUndefined()
  })

  it('chamado que não é seu volta para a lista', async () => {
    servico.lerChamado.mockRejectedValue(
      new ApiError('Sem acesso a este chamado.', 403, undefined, undefined, {
        codigo: 'OWNERSHIP_FORBIDDEN',
      }),
    )
    const { router } = await montar()

    expect(router.currentRoute.value.path).toBe('/suporte/chamados')
  })

  it('o anexo pede a URL na hora e abre na aba', async () => {
    servico.lerChamado.mockResolvedValue(chamado())
    servico.urlDoAnexoDoChamado.mockResolvedValue({
      url: 'https://arquivos.exemplo.test/passo.png?assinatura=1',
      expiraEm: '2026-12-17T08:15:00.000Z',
    })
    const aba = { location: { href: '' }, close: vi.fn<() => void>() }
    vi.spyOn(window, 'open').mockReturnValue(aba as unknown as Window)
    const { wrapper } = await montar()

    await botao(wrapper, 'passo.png')!.trigger('click')
    await flushPromises()

    expect(servico.urlDoAnexoDoChamado).toHaveBeenCalledWith('ch1', 'a1', { parceiroId: 'p1' })
    expect(aba.location.href).toBe('https://arquivos.exemplo.test/passo.png?assinatura=1')
  })
})
