/**
 * A ajuda do portal na demonstração (guia `ajuda-tour-e-suporte.md`, 1.1 e 1.2; PJ-QZF82Y e
 * PJ-4QWZV3): uma central pequena, com artigos ligados às telas mais usadas (Início, Agenda,
 * Pacientes, Hotel), a busca, o artigo em blocos e o "Isso ajudou?".
 *
 * Os tours (1.3) respondem vazios: a demonstração é para mostrar o portal, e um tour que abre
 * sozinho tomaria a tela de quem está apresentando.
 */
import type {
  ArtigoDaAjudaDto,
  BlocoDaAjudaDto,
  ResumoDoArtigoAjudaDto,
  TrechoDaAjudaDto,
} from '@/service/contrato/openapi'

import { PARCEIRO_ID } from '../base/clinica'
import { agoraIso } from '../relogio'
import { corpoDe, erro, normalizar, ok, rota } from '../roteador'

const BASE = '/parceiro/portal/ajuda'

const t = (texto: string, marcas: Omit<TrechoDaAjudaDto, 'texto'> = {}): TrechoDaAjudaDto => ({
  texto,
  ...marcas,
})
const paragrafo = (...trechos: TrechoDaAjudaDto[]): BlocoDaAjudaDto => ({
  tipo: 'paragrafo',
  trechos,
})
const titulo = (texto: string): BlocoDaAjudaDto => ({
  tipo: 'titulo',
  nivel: 2,
  trechos: [t(texto)],
})
const destaque = (...trechos: TrechoDaAjudaDto[]): BlocoDaAjudaDto => ({
  tipo: 'destaque',
  trechos,
})
const lista = (ordenada: boolean, ...itens: TrechoDaAjudaDto[][]): BlocoDaAjudaDto => ({
  tipo: 'lista',
  ordenada,
  itens,
})

type ArtigoDaDemo = Omit<ArtigoDaAjudaDto, 'atualizadoEm' | 'meuVoto'>

const ARTIGOS: ArtigoDaDemo[] = [
  {
    id: 'demo-ajuda-primeiros-passos',
    slug: 'primeiros-passos-no-portal',
    titulo: 'Primeiros passos no portal',
    resumo: 'Onde fica cada coisa: o menu, o seletor de clínica, os avisos e a ajuda.',
    telas: ['inicio', 'ajuda'],
    blocos: [
      paragrafo(
        t('O portal reúne o trabalho da clínica em '),
        t('espaços', { negrito: true }),
        t(': Clínica, Hotel e Portal. Você vê só o que o seu papel permite.'),
      ),
      titulo('Por onde começar'),
      lista(
        true,
        [t('Abra a '), t('Agenda', { link: { tipo: 'portal', caminho: '/clinica/agenda' } })],
        [t('Confira os avisos no sino, no pé do menu.')],
        [
          t('Leia também '),
          t('Como marcar um horário', {
            link: { tipo: 'ajuda', slug: 'como-marcar-um-horario' },
          }),
        ],
      ),
      destaque(t('Dúvida que a ajuda não resolve? Use "Falar com o suporte", no painel de ajuda.')),
    ],
  },
  {
    id: 'demo-ajuda-marcar-horario',
    slug: 'como-marcar-um-horario',
    titulo: 'Como marcar um horário',
    resumo: 'Novo horário pela agenda, com o paciente, o tipo de atendimento e o profissional.',
    telas: ['clinica.agenda', 'clinica.hoje'],
    blocos: [
      paragrafo(t('Na agenda, clique em '), t('Novo horário', { negrito: true }), t('.')),
      lista(
        false,
        [t('Escolha o paciente (ou cadastre na hora).')],
        [t('Escolha o tipo de atendimento e o profissional.')],
        [t('Confirme o dia e a hora.')],
      ),
      destaque(t('O responsável recebe a confirmação no app PetJourney.')),
      paragrafo(
        t('Mais sobre a agenda na '),
        t('central da PetJourney', {
          link: { tipo: 'externo', url: 'https://petjourney.health' },
        }),
        t('.'),
      ),
    ],
  },
  {
    id: 'demo-ajuda-buscar-paciente',
    slug: 'buscar-um-paciente',
    titulo: 'Buscar um paciente',
    resumo: 'Pelo nome do pet, do responsável, pelo telefone ou pelo microchip.',
    telas: ['clinica.pacientes', 'clinica.paciente'],
    blocos: [
      paragrafo(
        t('A busca aceita o nome do pet, o do responsável, o telefone e o '),
        t('microchip', { italico: true }),
        t('.'),
      ),
    ],
  },
  {
    id: 'demo-ajuda-painel-do-hotel',
    slug: 'o-painel-do-hotel',
    titulo: 'O painel do dia no hotel',
    resumo: 'Quem chega, quem está na casa e quem sai hoje.',
    telas: ['hotel.painel', 'hotel.rotina'],
    blocos: [paragrafo(t('O painel mostra as chegadas, os hóspedes na casa e as saídas do dia.'))],
  },
]

const votos = new Map<string, boolean>()

function resumo(artigo: ArtigoDaDemo): ResumoDoArtigoAjudaDto {
  const { id, slug, titulo, resumo, telas } = artigo
  return { id, slug, titulo, resumo, telas }
}

function indisponivel() {
  return erro(404, 'AJUDA_ARTIGO_INDISPONIVEL', 'Este artigo não está mais disponível.')
}

export function registrarAjuda() {
  rota('GET', `${BASE}/artigos`, ({ query }) => {
    const tela = query.get('tela')
    const busca = normalizar(query.get('busca'))
    const limite = Math.min(Number(query.get('limit')) || 20, 50)

    const itens = ARTIGOS.filter((artigo) => {
      if (tela) return artigo.telas.includes(tela)
      if (busca) {
        return [artigo.titulo, artigo.resumo].some((texto) => normalizar(texto).includes(busca))
      }
      return true
    })

    return ok({ itens: itens.slice(0, limite).map(resumo) })
  })

  rota('GET', `${BASE}/artigos/:slug`, ({ params }) => {
    const artigo = ARTIGOS.find((a) => a.slug === params.slug)
    if (!artigo) return indisponivel()
    return ok<ArtigoDaAjudaDto>({
      ...artigo,
      atualizadoEm: agoraIso(),
      meuVoto: votos.get(artigo.slug) ?? null,
    })
  })

  rota('PUT', `${BASE}/artigos/:slug/voto`, (pedido) => {
    const artigo = ARTIGOS.find((a) => a.slug === pedido.params.slug)
    if (!artigo) return indisponivel()
    const util = corpoDe<{ util: boolean }>(pedido).util === true
    votos.set(artigo.slug, util)
    return ok({ util })
  })

  rota('GET', `${BASE}/tours`, () => ok({ parceiroId: PARCEIRO_ID, tours: [] }))

  rota('PUT', `${BASE}/tours/:chave`, () =>
    erro(404, 'AJUDA_TOUR_NAO_ENCONTRADO', 'Este tour não é do seu papel nesta clínica.'),
  )
}
