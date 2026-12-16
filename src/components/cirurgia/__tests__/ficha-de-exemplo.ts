/** Uma ficha cirúrgica no formato do contrato, para os testes da cirurgia. */
import {
  ITENS_POS,
  ITENS_PRE,
  type Cirurgia,
  type ItemDoChecklist,
  type MarcacaoDoItem,
  type Momento,
} from '@/service/parceiro/cirurgia-service'

const INDISPENSAVEIS: readonly ItemDoChecklist[] = [
  'IDENTIFICACAO_DO_PACIENTE',
  'PESO_CONFERIDO',
  'ALERGIAS_CONFERIDAS',
]

export function marcacao(
  momento: Momento,
  item: ItemDoChecklist,
  resto: Partial<MarcacaoDoItem> = {},
): MarcacaoDoItem {
  return {
    momento,
    item,
    indispensavel: INDISPENSAVEIS.includes(item),
    situacao: null,
    valorRelatado: null,
    justificativa: null,
    vistoPeloSistema: null,
    porProfissionalId: null,
    porNome: null,
    em: null,
    ...resto,
  }
}

export function fichaDeExemplo(resto: Partial<Cirurgia> = {}): Cirurgia {
  return {
    id: 'cir-1',
    atendimentoId: 'at-1',
    pacienteId: 'pet-1',
    atendimentoStatus: 'RASCUNHO',
    dataDoAtendimento: '2026-12-16',
    fuso: 'America/Sao_Paulo',
    procedimento: 'Orquiectomia eletiva',
    sala: { id: 'sala-1', nome: 'Centro cirúrgico 1' },
    emergencia: false,
    asa: 'II',
    fase: 'PRE_OPERATORIO',
    iniciadaEm: null,
    terminadaEm: null,
    altaEm: null,
    canceladaEm: null,
    motivoDoCancelamento: null,
    encerradaPorObitoEm: null,
    equipe: [
      {
        profissionalId: 'vet-1',
        nome: 'Helena Prado',
        papel: 'CIRURGIAO',
        conselho: 'CRMV',
        registro: '45678',
        uf: 'SP',
        crmv: 'CRMV-SP 45678',
      },
      {
        profissionalId: 'vet-1',
        nome: 'Helena Prado',
        papel: 'ANESTESISTA',
        conselho: 'CRMV',
        registro: '45678',
        uf: 'SP',
        crmv: 'CRMV-SP 45678',
      },
    ],
    checklist: {
      pre: ITENS_PRE.map((item) => marcacao('PRE', item)),
      pos: ITENS_POS.map((item) => marcacao('POS', item)),
      faltamPre: [...ITENS_PRE],
      faltamPos: [...ITENS_POS],
    },
    sistema: {
      pesoKg: 12.4,
      pesoOrigem: 'EXAME',
      jejumExigido: { alimentoHoras: 8, aguaHoras: 2 },
      termo: { situacao: 'ACEITO', termoId: 'termo-1' },
      examesRecentes: 2,
      alergias: [],
    },
    atoClinicoId: null,
    anestesia: null,
    farmacos: [],
    pontos: [],
    intercorrencias: [],
    contatos: [],
    graveSemContato: false,
    alta: null,
    liberacao: null,
    versao: 3,
    versaoDoRegistro: 0,
    ...resto,
  }
}
