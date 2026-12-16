/**
 * A emergência avulsa na demonstração (PJ-0S45CJ, guia `triagem.md`, "Emergência avulsa"): o
 * cadastro rápido (o animal novo, com o responsável novo ou o "Responsável não identificado"), o
 * agendamento de emergência já na sala de espera e a triagem com o sinal, como a API responde.
 *
 * As regras que a tela vê seguem a API: o paciente da casa OU o animal novo; o responsável só com o
 * animal novo; `OUTRO` pede a espécie; o telefone de um cliente da casa entra mesmo assim e vira o par
 * a mesclar (`clienteRepetidoId`). A mesma chave devolve a mesma emergência (o clique duplo).
 */
import type {
  EmergenciaAvulsa,
  EmergenciaCriada,
  Triagem,
} from '@/service/parceiro/triagem-service'

import type { AgendamentoDaDemo } from '../base/agenda'
import { CLIENTES, PACIENTES, paciente } from '../base/cadastro'
import { profissional, TIPOS } from '../base/clinica'
import { agoraIso } from '../relogio'
import { criarNaAgenda, ErroDaDemo, mutacaoDe } from './agenda-grade'
import { triagemDaEmergencia } from './triagem'

/** Quem entra na demonstração atende quando ninguém foi escolhido: a Marina, veterinária. */
const QUEM_ATENDE = 'demo-prof-marina'
const TIPO_DE_EMERGENCIA = 'demo-tipo-emergencia'

let sequencia = 0
/** A resposta de cada chave: a repetição devolve a mesma emergência. */
const POR_CHAVE = new Map<string, EmergenciaCriada>()

function invalido(reason: string, mensagem: string): never {
  throw new ErroDaDemo(400, 'TRIAGEM_DADOS_INVALIDOS', mensagem, { reason })
}

/** O telefone como o cadastro guarda: só dígitos, com o 55 do Brasil quando vem com DDD. */
function digitosDoTelefone(texto: string | undefined) {
  let digitos = (texto ?? '').replace(/\D/g, '')
  if (digitos.length === 10 || digitos.length === 11) digitos = `55${digitos}`
  return digitos || null
}

function clienteDaCasaCom(telefone: string | null) {
  if (!telefone) return null
  return (
    CLIENTES.find(
      (c) =>
        c.ativo &&
        !c.anonimizadoEm &&
        !c.mescladoEmId &&
        (c.telefone === telefone || c.telefoneSecundario === telefone),
    ) ?? null
  )
}

function novoCliente(nome: string, telefone: string | null) {
  const id = `demo-cli-emerg-${String(++sequencia).padStart(3, '0')}`
  CLIENTES.push({
    id,
    nome,
    cpf: null,
    telefone,
    telefoneSecundario: null,
    email: null,
    contatoPreferido: 'WHATSAPP',
    cep: null,
    logradouro: null,
    numero: null,
    complemento: null,
    bairro: null,
    cidade: null,
    uf: null,
    observacao: null,
    emergenciaNome: null,
    emergenciaTelefone: null,
    codigoNaOrigem: null,
    ativo: true,
    inativoMotivo: null,
    mescladoEmId: null,
    anonimizadoEm: null,
    bloqueadoAte: null,
    autorizados: [],
    criadoEm: agoraIso(),
  })
  return id
}

function novoPaciente(corpo: NonNullable<EmergenciaAvulsa['paciente']>, clienteId: string) {
  const id = `demo-pac-emerg-${String(++sequencia).padStart(3, '0')}`
  PACIENTES.push({
    id,
    nome: corpo.nome?.trim() || 'Sem nome',
    especie: corpo.especie,
    especieOutra: corpo.especie === 'OUTRO' ? (corpo.especieOutra?.trim() ?? null) : null,
    raca: null,
    sexo: null,
    nascimento: null,
    nascimentoEstimado: false,
    porte: null,
    ativo: true,
    inativoMotivo: null,
    obitoEm: null,
    temFoto: false,
    fotoUrl: null,
    codigoNaOrigem: null,
    castrado: null,
    pesoKg: null,
    microchip: null,
    pelagem: null,
    mescladoEmId: null,
    camposDoApp: [],
    pesoDoAppEm: null,
    alertas: [],
    clienteId,
    noApp: false,
    criadoEm: agoraIso(),
  })
  return id
}

/** `POST triagem/emergencias`. */
export function abrirEmergenciaDaDemo(
  corpo: EmergenciaAvulsa,
  chave: string | null,
): { criada: EmergenciaCriada; repetida: boolean } {
  if (!chave) {
    throw new ErroDaDemo(400, 'IDEMPOTENCIA_CHAVE_INVALIDA', 'Mande o Idempotency-Key.', {
      reason: 'AUSENTE',
    })
  }
  const repetida = POR_CHAVE.get(chave)
  if (repetida) return { criada: repetida, repetida: true }

  if (Boolean(corpo.pacienteId) === Boolean(corpo.paciente)) {
    invalido('PACIENTE_OU_ANIMAL_NOVO', 'Escolha o paciente da casa ou descreva o animal novo.')
  }
  if (corpo.pacienteId && (corpo.clienteId || corpo.cliente)) {
    invalido('RESPONSAVEL_SO_COM_ANIMAL_NOVO', 'O responsável vai só com o animal novo.')
  }
  if (corpo.paciente?.especie === 'OUTRO' && !corpo.paciente.especieOutra?.trim()) {
    invalido('ESPECIE_OUTRA', 'Diga qual é a espécie.')
  }
  const atende = corpo.profissionalId ?? QUEM_ATENDE
  if (!profissional(atende)) {
    throw new ErroDaDemo(422, 'TRIAGEM_SEM_PROFISSIONAL', 'Diga quem atende a emergência.', {
      candidatos: [{ id: QUEM_ATENDE, nome: profissional(QUEM_ATENDE)?.nome ?? '' }],
    })
  }

  let pacienteId = corpo.pacienteId ?? null
  let clienteId: string
  let cadastroRapido = false
  let clienteRepetidoId: string | null = null
  if (pacienteId) {
    const p = paciente(pacienteId)
    if (!p) throw new ErroDaDemo(403, 'OWNERSHIP_FORBIDDEN', 'Paciente não encontrado.')
    if (!p.ativo || p.obitoEm || p.mescladoEmId) {
      throw new ErroDaDemo(409, 'TRIAGEM_PACIENTE_INDISPONIVEL', 'Este paciente não está ativo.', {
        reason: p.mescladoEmId ? 'MESCLADO' : p.obitoEm ? 'OBITO' : 'INATIVO',
      })
    }
    clienteId = p.clienteId
  } else {
    const telefone = digitosDoTelefone(corpo.cliente?.telefone)
    clienteRepetidoId = clienteDaCasaCom(telefone)?.id ?? null
    clienteId =
      corpo.clienteId ??
      novoCliente(
        corpo.cliente?.nome?.trim() || 'Responsável não identificado (emergência)',
        telefone,
      )
    pacienteId = novoPaciente(corpo.paciente!, clienteId)
    cadastroRapido = true
  }

  const tipo = TIPOS.find((t) => t.id === TIPO_DE_EMERGENCIA)!
  const agora = agoraIso()
  const { principal } = criarNaAgenda(
    {
      pacienteId,
      profissionalId: atende,
      tipoId: tipo.id,
      inicio: agora,
      origem: 'ENCAIXE',
      encaixe: true,
      confirmarConflitos: ['holiday-closed'],
    },
    { status: 'AGUARDANDO', chegadaEm: agora } as Partial<AgendamentoDaDemo>,
  )
  const triagem: Triagem = triagemDaEmergencia(principal, {
    queixa: corpo.queixa,
    cadastroRapido,
    clienteRepetidoId,
  })
  const criada: EmergenciaCriada = {
    id: principal.id,
    agendamento: mutacaoDe(principal, [principal], null),
    triagem,
    pacienteId,
    clienteId,
    cadastroRapido,
    tipoId: tipo.id,
    tipoCriado: false,
  }
  POR_CHAVE.set(chave, criada)
  return { criada, repetida: false }
}
