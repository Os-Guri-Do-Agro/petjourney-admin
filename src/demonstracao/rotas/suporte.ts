/**
 * Os chamados de suporte na demonstração (guia `ajuda-tour-e-suporte.md`, 1.4; PJ-B9Z9TK): dois
 * chamados da clínica (um esperando a resposta dela, outro resolvido), o "Novo chamado" com
 * protocolo SUP e o anexo na primeira mensagem, um arquivo por pedido.
 */
import type {
  AbrirChamadoDto,
  AnexoDoChamadoDto,
  ChamadoDoPortalDto,
  MensagemDoChamadoRespostaDto,
  ResumoDoChamadoDto,
  StatusChamado,
} from '@/service/contrato/openapi'

import { agoraIso, somarMinutos } from '../relogio'
import { corpoDe, erro, ok, rota } from '../roteador'

const BASE = '/parceiro/portal/suporte/chamados'
const EM_ANDAMENTO: StatusChamado[] = ['ABERTO', 'EM_ATENDIMENTO', 'AGUARDANDO_CLINICA']
const TIPOS = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
const MB = 1024 * 1024

type ChamadoDaDemo = Omit<ChamadoDoPortalDto, 'mensagens' | 'maisAntigas'> & {
  mensagens: MensagemDoChamadoRespostaDto[]
}

let sequencia = 0
const id = (prefixo: string) => `${prefixo}-demo-${++sequencia}`

function mensagem(
  lado: MensagemDoChamadoRespostaDto['lado'],
  texto: string,
  criadaEm: string,
  nome: string | null,
): MensagemDoChamadoRespostaDto {
  return {
    id: id('msg'),
    lado,
    texto,
    criadaEm,
    autor: { nome, souEu: lado === 'CLINICA' },
    anexos: [],
    podeAnexar: false,
  }
}

function chamadosIniciais(): ChamadoDaDemo[] {
  const agora = agoraIso()
  const ontem = somarMinutos(agora, -26 * 60)
  const semana = somarMinutos(agora, -6 * 24 * 60)

  return [
    {
      id: 'chamado-demo-agenda',
      protocolo: 'SUP-2026-000418',
      categoria: 'DUVIDA',
      assunto: 'Como bloquear a agenda de um veterinário nas férias?',
      status: 'AGUARDANDO_CLINICA',
      tela: 'clinica.agenda',
      criadoEm: ontem,
      ultimaMensagemEm: somarMinutos(ontem, 95),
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
        mensagem(
          'CLINICA',
          'O Dr. Paulo sai de férias de 05 a 20/01. Como deixo a agenda dele fechada nesses dias sem apagar os horários fixos?',
          ontem,
          'Marina',
        ),
        mensagem(
          'SUPORTE',
          'Oi, Marina! Na Agenda, abra "Bloqueios" e escolha o Dr. Paulo e o período. Os horários fixos continuam salvos e voltam no dia 21.\n\nDeu certo por aí?',
          somarMinutos(ontem, 95),
          'Carla',
        ),
      ],
    },
    {
      id: 'chamado-demo-foto',
      protocolo: 'SUP-2026-000377',
      categoria: 'PROBLEMA',
      assunto: 'Foto do paciente não aparece no app do tutor',
      status: 'RESOLVIDO',
      tela: 'portal.pacientes',
      criadoEm: semana,
      ultimaMensagemEm: somarMinutos(semana, 300),
      ultimaMensagemLado: 'SUPORTE',
      autorNome: 'Marina',
      souAutor: true,
      reabrirAte: somarMinutos(agora, 24 * 60),
      fechadoEm: null,
      fuso: 'America/Sao_Paulo',
      atendenteNome: 'Rafael',
      podeResponder: true,
      podeResolver: false,
      mensagens: [
        mensagem(
          'CLINICA',
          'Troquei a foto da Mel no portal, mas a tutora diz que no app ainda aparece a antiga.',
          semana,
          'Marina',
        ),
        mensagem(
          'SUPORTE',
          'A foto nova já está no app: o aparelho da tutora guardava a antiga. Ao abrir o app de novo, ela aparece.',
          somarMinutos(semana, 300),
          'Rafael',
        ),
      ],
    },
  ]
}

let chamados: ChamadoDaDemo[] | null = null
let protocolo = 418

function todos() {
  chamados ??= chamadosIniciais()
  return chamados
}

function resumo(chamado: ChamadoDaDemo): ResumoDoChamadoDto {
  return {
    id: chamado.id,
    protocolo: chamado.protocolo,
    categoria: chamado.categoria,
    assunto: chamado.assunto,
    status: chamado.status,
    tela: chamado.tela,
    criadoEm: chamado.criadoEm,
    ultimaMensagemEm: chamado.ultimaMensagemEm,
    ultimaMensagemLado: chamado.ultimaMensagemLado,
    autorNome: chamado.autorNome,
    souAutor: chamado.souAutor,
  }
}

function detalheDoChamado(chamado: ChamadoDaDemo): ChamadoDoPortalDto {
  return { ...chamado, mensagens: chamado.mensagens.slice(-50), maisAntigas: null }
}

function chamadoDaDemo(chamadoId: string) {
  return todos().find((c) => c.id === chamadoId) ?? null
}

export function registrarSuporte() {
  rota('GET', BASE, ({ query }) => {
    const status = query.get('status')
    const lista = todos()
      .filter((c) =>
        !status
          ? true
          : status === 'EM_ANDAMENTO'
            ? EM_ANDAMENTO.includes(c.status)
            : c.status === status,
      )
      .sort((a, b) => b.ultimaMensagemEm.localeCompare(a.ultimaMensagemEm))
      .map(resumo)
    const limite = Math.min(Number(query.get('limit')) || 20, 50)

    return ok({
      data: lista.slice(0, limite),
      meta: { total: lista.length, page: 1, limit: limite, totalPages: 1 },
    })
  })

  rota('POST', BASE, (pedido) => {
    const corpo = corpoDe<AbrirChamadoDto>(pedido)
    const agora = agoraIso()
    const primeira = mensagem('CLINICA', String(corpo.descricao ?? ''), agora, 'Marina')
    primeira.podeAnexar = true
    const chamado: ChamadoDaDemo = {
      id: id('chamado'),
      protocolo: `SUP-2026-${String(++protocolo).padStart(6, '0')}`,
      categoria: corpo.categoria ?? 'OUTRO',
      assunto: String(corpo.assunto ?? ''),
      status: 'ABERTO',
      tela: corpo.tela ?? null,
      criadoEm: agora,
      ultimaMensagemEm: agora,
      ultimaMensagemLado: 'CLINICA',
      autorNome: 'Marina',
      souAutor: true,
      reabrirAte: null,
      fechadoEm: null,
      fuso: 'America/Sao_Paulo',
      atendenteNome: null,
      podeResponder: true,
      podeResolver: true,
      mensagens: [primeira],
    }
    todos().unshift(chamado)

    return ok(detalheDoChamado(chamado), 201)
  })

  rota('POST', `${BASE}/:id/mensagens/:mensagemId/anexos`, (pedido) => {
    const chamado = chamadoDaDemo(pedido.params.id ?? '')
    const msg = chamado?.mensagens.find((m) => m.id === pedido.params.mensagemId)
    if (!chamado || !msg) {
      return erro(403, 'OWNERSHIP_FORBIDDEN', 'Este chamado não é seu.')
    }

    const arquivo = pedido.corpo instanceof FormData ? pedido.corpo.get('file') : null
    if (!(arquivo instanceof File)) {
      return erro(400, 'SUPORTE_ANEXO_INVALIDO', 'Escolha um arquivo para anexar.', {
        reason: 'FALTANDO',
      })
    }
    if (!TIPOS.includes(arquivo.type)) {
      return erro(
        400,
        'UPLOAD_TIPO_NAO_PERMITIDO',
        'O anexo precisa ser imagem (JPEG, PNG ou WebP) ou PDF.',
      )
    }
    if (arquivo.size > (arquivo.type === 'image/jpeg' ? 30 : 10) * MB) {
      return erro(400, 'SUPORTE_ANEXO_INVALIDO', 'O anexo passa do tamanho permitido.', {
        reason: 'TAMANHO',
      })
    }
    if (msg.anexos.length >= 3) {
      return erro(409, 'SUPORTE_LIMITE_DE_ANEXOS', 'Esta mensagem já tem 3 anexos.', {
        limite: 3,
        reason: 'MENSAGEM',
      })
    }

    const anexo: AnexoDoChamadoDto = {
      id: id('anexo'),
      nome: arquivo.name,
      mimetype: arquivo.type,
      tamanho: arquivo.size,
    }
    msg.anexos.push(anexo)

    return ok(anexo, 201)
  })
}
