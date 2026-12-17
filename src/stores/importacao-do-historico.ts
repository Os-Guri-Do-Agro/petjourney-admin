/**
 * A importação do histórico clínico pela API (guia `importacao-historico-clinico.md`).
 *
 * Os passos, como no migrador do cadastro:
 *
 * 1. **Planilhas.** Uma por tipo (vacinas, consultas, pesos, alergias e o manifesto dos anexos),
 *    lidas no navegador, mais quem responde pela transcrição, a ordem das datas e a unidade do peso.
 * 2. **Colunas.** Cada coluna ligada ao campo certo (o palpite vem pelo título); depois as linhas
 *    vão em lotes de até 500 linhas e 1 MB, e cada uma volta com o destino e os motivos.
 * 3. **Vacinas.** Os nomes que o catálogo não reconheceu: a vacina certa ou "deixar de fora".
 * 4. **Prévia.** O resumo do servidor (por tipo e por motivo), o zip dos anexos (em pacotes de até
 *    50 MB, um por vez) e o confirmar, que pede a permissão clínica de cada tipo que entra.
 * 5. **Importar.** A gravação em segundo plano (pausar, continuar), o fim e o desfazer, que pede a
 *    mesma permissão do confirmar. A importação confirmada fica neste passo até começar outra.
 *
 * As planilhas ficam na memória enquanto se navega pelo portal. A importação mora no servidor: ao
 * abrir a tela, a aberta mais recente volta pelo histórico, de qualquer aparelho.
 */
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'

import {
  TIPOS_DE_PLANILHA,
  emLotesDoHistorico,
  faltasDaPlanilha,
  hashDeBytes,
  hashDoConjunto,
  ligarColunaDoHistorico,
  ligarColunasDoHistorico,
  linhasDoHistorico,
  nomeDoConjunto,
  ordemDasDatasDoHistorico,
  origemDoHistorico,
  resumoDaLinha,
  type ColunaDoHistorico,
  type FaltaNaPlanilha,
  type PlanilhasDoHistorico,
} from '@/components/importacao-historico/planilhas-do-historico'
import {
  pacotesDoZip,
  type PacoteDoZip,
} from '@/components/importacao-historico/pacotes-do-historico'
import {
  FalhaNaLeitura,
  lerArquivo,
  type ErroDeLeitura,
} from '@/features/clinico/data/leitura-de-planilha'
import { ApiError } from '@/service/api'
import { novaChaveDeIdempotencia } from '@/service/idempotencia'
import {
  LINHAS_POR_IMPORTACAO,
  STATUS_ABERTOS,
  STATUS_FINAIS,
  criarImportacaoDeHistorico,
  confirmarImportacaoDeHistorico,
  continuarImportacaoDeHistorico,
  descartarImportacaoDeHistorico,
  desfazerImportacaoDeHistorico,
  enviarLinhasDoHistorico,
  enviarPacoteDoHistorico,
  lerResumoDoHistorico,
  listarImportacoesDeHistorico,
  responderVacinasDoHistorico,
  obterImportacaoDeHistorico,
  pausarImportacaoDeHistorico,
  type ArquivoDoPacote,
  type CampoDoHistorico,
  type ImportacaoDeHistorico,
  type LinhaDeHistoricoRecebida,
  type OrdemDasDatas,
  type PacoteRecebido,
  type RespostaDeVacina,
  type ResumoDoHistorico,
  type StatusDoHistorico,
  type TipoDeHistorico,
  type UnidadeDoPeso,
} from '@/service/parceiro/importacao-historico-service'
import { useParceiroStore } from '@/stores/parceiro'
import { criarUltimaLeitura } from '@/utils/ultima-leitura'

/**
 * Onde a pessoa está: escolhendo as planilhas ou ligando as colunas (antes do servidor) e, com as
 * linhas lá, vendo como chegaram (`colunas`), escolhendo as vacinas ou a prévia.
 */
export type VistaLocal = 'arquivos' | 'colunas' | 'vacinas' | 'previa'

/** As linhas estão todas no servidor e nada foi gravado: o resultado, as vacinas e a prévia. */
const ANTES_DE_CONFIRMAR: readonly StatusDoHistorico[] = ['COM_DUVIDAS', 'PRONTA']

export type EtapaDoHistorico = 'arquivos' | 'colunas' | 'vacinas' | 'previa' | 'importar'

export type EnvioDoHistorico = {
  /** Linhas que a API já recebeu. */
  feitas: number
  total: number
  /** O próximo lote a sair: ao tentar de novo, segue dele, com a mesma chave. */
  lote: number
  parado: boolean
}

/** O envio do zip dos anexos, pacote a pacote: nunca dois ao mesmo tempo. */
export type EnvioDosAnexos = {
  /** O pacote que está saindo (de 1 a `partes`) e o nome dele. */
  parte: number
  partes: number
  arquivo: string
  /** O servidor está abrindo pacotes de outra pessoa: a tela espera até esta hora e manda de novo. */
  esperandoAte: number | null
  parado: boolean
}

/** O que voltou dos pacotes deste envio, somado; cada arquivo com a situação final. */
export type AnexosEnviados = {
  recebidos: number
  jaRecebidos: number
  semLinha: number
  recusados: number
  /** Ficaram de fora mesmo reenviando o pacote: a importação chegou ao limite dos anexos. */
  restantes: number
  arquivos: ArquivoDoPacote[]
  /** Arquivos que sozinhos passam de um pacote: não saíram do navegador. */
  grandesDemais: string[]
  /** A contagem do servidor, da importação inteira. */
  anexosRecebidos: number
  anexosEsperados: number
}

/** O pacote que volta com `restantes` sai de novo enquanto algum arquivo chegar, até este teto. */
const REENVIOS_DO_PACOTE = 20

/** Sem `tenteDeNovoEmSegundos`, o tempo que o guia sugere para o servidor ocupado. */
const ESPERA_DO_SERVIDOR_OCUPADO_S = 30

/** O servidor está abrindo pacotes de outra pessoa: nada mudou, e o mesmo pacote sai depois da espera. */
function esperaDoServidorOcupado(erro: unknown) {
  if (!(erro instanceof ApiError) || erro.codigo !== 'HISTORICO_PACOTES_OCUPADO') return null
  const segundos = Number(erro.detalhes.tenteDeNovoEmSegundos)
  const valendo =
    Number.isFinite(segundos) && segundos > 0 ? segundos : ESPERA_DO_SERVIDOR_OCUPADO_S
  return Math.min(valendo, 120) * 1000
}

function esperar(ms: number) {
  return new Promise<void>((pronto) => setTimeout(pronto, ms))
}

/** O que chegou numa tentativa volta "já recebido" na seguinte: para a tela, continua recebido. */
function juntarArquivos(lista: readonly ArquivoDoPacote[], novos: readonly ArquivoDoPacote[]) {
  const porNome = new Map(lista.map((item) => [item.arquivo, item]))
  for (const novo of novos) {
    if (porNome.get(novo.arquivo)?.situacao === 'RECEBIDO' && novo.situacao === 'JA_RECEBIDO') {
      continue
    }
    porNome.set(novo.arquivo, novo)
  }
  return [...porNome.values()]
}

export const useImportacaoDoHistoricoStore = defineStore('importacao-do-historico', () => {
  const parceiro = useParceiroStore()

  function query() {
    return parceiro.parceiroId ? { parceiroId: parceiro.parceiroId } : undefined
  }

  /* --------------------------------------------------------------------------- planilhas */

  const planilhas = shallowRef<PlanilhasDoHistorico>({})
  const hashes = ref<Partial<Record<TipoDeHistorico, string>>>({})
  const colunas = ref<Partial<Record<TipoDeHistorico, ColunaDoHistorico[]>>>({})
  const lendo = ref<TipoDeHistorico | null>(null)
  const erroDeLeitura = ref<{ tipo: TipoDeHistorico; erro: ErroDeLeitura } | null>(null)

  const profissionalId = ref<string | null>(null)
  const ordemDasDatas = ref<OrdemDasDatas>('DMY')
  /** A pessoa escolheu a ordem: as planilhas novas não trocam a escolha dela. */
  const ordemEscolhida = ref(false)
  const unidadeDoPeso = ref<UnidadeDoPeso>('KG')
  const vista = ref<VistaLocal>('arquivos')

  /* ---------------------------------------------------------------------------- servidor */

  const importacao = ref<ImportacaoDeHistorico | null>(null)
  const historico = ref<ImportacaoDeHistorico[]>([])
  const retomando = ref(false)
  const envio = ref<EnvioDoHistorico | null>(null)
  /** O que cada linha virou, lote a lote (o destino é proposto até a última linha chegar). */
  const recebidas = shallowRef<LinhaDeHistoricoRecebida[]>([])
  /** O mesmo conjunto já entrou: o envio espera a clínica dizer se importa de novo. */
  const jaImportadoEm = ref<string | null>(null)
  /** A prévia do servidor, relida ao abrir o passo e depois de cada escolha de vacina. */
  const resumo = ref<ResumoDoHistorico | null>(null)

  /** O zip dos anexos saindo, e o que voltou dele. */
  const anexos = ref<EnvioDosAnexos | null>(null)
  const anexosEnviados = ref<AnexosEnviados | null>(null)

  let chaveDaCriacao: string | null = null
  let chavesDosLotes = new Map<number, string>()
  let filaDeAnexos: PacoteDoZip[] = []
  /* Outra importação (ou descartar) no meio do envio: o laço antigo para no próximo passo. */
  let vezDosAnexos = 0
  /*
   * Uma leitura que volta depois de uma ação (descartar, pausar) não pode desfazer o que ela mostrou.
   * A prévia e o status têm cada um a sua vez: o acompanhamento relê o status a cada 2 s, e isso não
   * pode derrubar a prévia que ainda está chegando.
   */
  const leitura = criarUltimaLeitura()
  const leituraDoStatus = criarUltimaLeitura()

  function invalidarLeituras() {
    leitura.nova()
    leituraDoStatus.nova()
  }

  const tiposEscolhidos = computed(() =>
    TIPOS_DE_PLANILHA.filter((tipo) => Boolean(planilhas.value[tipo])),
  )

  const totalDeLinhas = computed(() =>
    tiposEscolhidos.value.reduce(
      (soma, tipo) => soma + (planilhas.value[tipo]?.linhas.length ?? 0),
      0,
    ),
  )

  const grandeDemais = computed(() => totalDeLinhas.value > LINHAS_POR_IMPORTACAO)

  const faltas = computed(() => {
    const porTipo: Partial<Record<TipoDeHistorico, FaltaNaPlanilha[]>> = {}
    for (const tipo of tiposEscolhidos.value) {
      const lista = faltasDaPlanilha(tipo, colunas.value[tipo] ?? [])
      if (lista.length) porTipo[tipo] = lista
    }
    return porTipo
  })

  const semFaltas = computed(() => Object.keys(faltas.value).length === 0)

  /** As planilhas e o responsável: o passo 1 está completo. */
  const arquivosProntos = computed(
    () => tiposEscolhidos.value.length > 0 && Boolean(profissionalId.value) && !grandeDemais.value,
  )

  /** Trocar as planilhas só sem importação aberta (a aberta precisa ser descartada antes). */
  const podeTrocar = computed(
    () => !envio.value && (!importacao.value || STATUS_FINAIS.includes(importacao.value.status)),
  )

  const etapa = computed<EtapaDoHistorico>(() => {
    const status = importacao.value?.status
    if (!status) return vista.value
    /* A confirmada fica no fim (o relatório e o desfazer) até começar outra; a descartada sai. */
    if (STATUS_FINAIS.includes(status)) {
      return importacao.value?.confirmadaEm ? 'importar' : vista.value
    }
    if (ANTES_DE_CONFIRMAR.includes(status)) {
      return vista.value === 'previa' || vista.value === 'vacinas' ? vista.value : 'colunas'
    }
    if (status === 'RECEBENDO_LINHAS') return 'colunas'
    return 'importar'
  })

  /* ----------------------------------------------------------------------- as planilhas */

  function limparImportacao() {
    invalidarLeituras()
    importacao.value = null
    envio.value = null
    recebidas.value = []
    jaImportadoEm.value = null
    resumo.value = null
    chaveDaCriacao = null
    chavesDosLotes = new Map()
    vezDosAnexos += 1
    anexos.value = null
    anexosEnviados.value = null
    filaDeAnexos = []
  }

  function reverOrdemDasDatas() {
    if (ordemEscolhida.value) return
    ordemDasDatas.value = ordemDasDatasDoHistorico(planilhas.value, colunas.value)
  }

  async function abrirPlanilha(tipo: TipoDeHistorico, arquivo: File) {
    if (!podeTrocar.value) return
    lendo.value = tipo
    erroDeLeitura.value = null

    try {
      const [lida, bytes] = await Promise.all([lerArquivo(arquivo), arquivo.arrayBuffer()])
      const hash = await hashDeBytes(bytes)
      if (importacao.value) limparImportacao()
      planilhas.value = { ...planilhas.value, [tipo]: lida }
      hashes.value = { ...hashes.value, [tipo]: hash }
      colunas.value = { ...colunas.value, [tipo]: ligarColunasDoHistorico(lida, tipo) }
      reverOrdemDasDatas()
    } catch (erro) {
      erroDeLeitura.value = {
        tipo,
        erro: erro instanceof FalhaNaLeitura ? erro.kind : 'corrompido',
      }
    } finally {
      lendo.value = null
    }
  }

  function tirarPlanilha(tipo: TipoDeHistorico) {
    if (!podeTrocar.value) return
    if (importacao.value) limparImportacao()
    const { [tipo]: _planilha, ...outras } = planilhas.value
    const { [tipo]: _hash, ...outrosHashes } = hashes.value
    const { [tipo]: _colunas, ...outrasColunas } = colunas.value
    planilhas.value = outras
    hashes.value = outrosHashes
    colunas.value = outrasColunas
    if (erroDeLeitura.value?.tipo === tipo) erroDeLeitura.value = null
    reverOrdemDasDatas()
  }

  function escolherOrdemDasDatas(ordem: OrdemDasDatas) {
    ordemDasDatas.value = ordem
    ordemEscolhida.value = true
  }

  function ligarColuna(tipo: TipoDeHistorico, coluna: number, campo: CampoDoHistorico | null) {
    if (importacao.value && !STATUS_FINAIS.includes(importacao.value.status)) return
    colunas.value = {
      ...colunas.value,
      [tipo]: ligarColunaDoHistorico(colunas.value[tipo] ?? [], coluna, campo),
    }
    reverOrdemDasDatas()
  }

  /** Com as linhas no servidor, o resultado e a prévia; antes, as colunas só com as planilhas prontas. */
  function irPara(nova: VistaLocal) {
    const linhasNoServidor = Boolean(
      importacao.value && ANTES_DE_CONFIRMAR.includes(importacao.value.status),
    )
    if ((nova === 'previa' || nova === 'vacinas') && !linhasNoServidor) return
    if (nova === 'colunas' && !arquivosProntos.value && !linhasNoServidor) return
    vista.value = nova
  }

  /** Começar de novo: sem planilhas, sem a importação acabada na tela. */
  function recomecar() {
    if (!podeTrocar.value) return
    limparImportacao()
    planilhas.value = {}
    hashes.value = {}
    colunas.value = {}
    erroDeLeitura.value = null
    ordemEscolhida.value = false
    ordemDasDatas.value = 'DMY'
    vista.value = 'arquivos'
  }

  /* -------------------------------------------------------------------------- o envio */

  /**
   * Cria a importação e manda as linhas. Com o mesmo conjunto já importado, para e espera a resposta
   * (`jaImportadoEm`); com erro no meio, para no lote que falhou, que sai de novo com a mesma chave.
   */
  async function enviar() {
    if (envio.value || importacao.value) return
    if (!arquivosProntos.value || !semFaltas.value) return

    envio.value = { feitas: 0, total: totalDeLinhas.value, lote: 0, parado: false }

    try {
      chaveDaCriacao ??= novaChaveDeIdempotencia()
      const criada = await criarImportacaoDeHistorico(
        {
          arquivoNome: nomeDoConjunto(planilhas.value),
          hashArquivo: await hashDoConjunto(hashes.value),
          origemDetectada: origemDoHistorico(planilhas.value),
          totalLinhas: totalDeLinhas.value,
          profissionalId: profissionalId.value!,
          ordemDasDatas: ordemDasDatas.value,
          unidadeDoPeso: unidadeDoPeso.value,
        },
        chaveDaCriacao,
        query(),
      )

      importacao.value = await obterImportacaoDeHistorico(criada.id, query())

      if (criada.jaImportadoEm) {
        jaImportadoEm.value = criada.jaImportadoEm
        envio.value = { ...envio.value, parado: true }
        return
      }

      await mandarLinhas()
    } catch (erro) {
      if (!importacao.value) {
        envio.value = null
        chaveDaCriacao = null
      } else if (envio.value) envio.value = { ...envio.value, parado: true }
      throw erro
    }
  }

  function todasAsLinhas() {
    return TIPOS_DE_PLANILHA.flatMap((tipo) => {
      const planilha = planilhas.value[tipo]
      return planilha ? linhasDoHistorico(tipo, planilha, colunas.value[tipo] ?? []) : []
    })
  }

  /** A linha em poucas palavras, por `TIPO:número` (só com as planilhas na memória). */
  const resumos = computed(() => {
    const mapa = new Map<string, string>()
    for (const linha of todasAsLinhas()) {
      mapa.set(`${linha.tipo}:${linha.numeroLinha}`, resumoDaLinha(linha))
    }
    return mapa
  })

  async function mandarLinhas() {
    const atual = importacao.value
    if (!atual || !envio.value) return

    const lotes = emLotesDoHistorico(todasAsLinhas())
    envio.value = { ...envio.value, parado: false }

    try {
      for (let indice = envio.value.lote; indice < lotes.length; indice += 1) {
        const chave = chavesDosLotes.get(indice) ?? novaChaveDeIdempotencia()
        chavesDosLotes.set(indice, chave)

        const resposta = await enviarLinhasDoHistorico(atual.id, lotes[indice]!, chave, query())
        recebidas.value = [...recebidas.value, ...resposta.linhas]
        envio.value = {
          feitas: resposta.recebidas,
          total: resposta.totalLinhas,
          lote: indice + 1,
          parado: false,
        }
      }
    } catch (erro) {
      if (envio.value) envio.value = { ...envio.value, parado: true }
      throw erro
    }

    envio.value = null
    await atualizar()
  }

  /** "Estas planilhas já foram importadas em {data}": sim manda as linhas; não descarta. */
  async function responderReimportacao(importar: boolean) {
    jaImportadoEm.value = null
    if (importar) await mandarLinhas()
    else await descartar()
  }

  /* -------------------------------------------------------------------------- servidor */

  /** Relê o status da importação na tela. */
  async function atualizar() {
    const atual = importacao.value
    if (!atual) return

    const vez = leituraDoStatus.nova()
    const nova = await obterImportacaoDeHistorico(atual.id, query())
    if (leituraDoStatus.valendo(vez) && importacao.value?.id === nova.id) {
      importacao.value = nova
      historico.value = historico.value.map((item) => (item.id === nova.id ? nova : item))
    }
  }

  /**
   * Ao abrir a tela: a importação desta sessão é relida; sem ela, a aberta mais recente (a tela pode
   * ter sido recarregada, ou a importação começou em outro aparelho).
   */
  async function retomar() {
    retomando.value = true

    try {
      const pagina = await listarImportacoesDeHistorico({ limite: 10 }, query())
      historico.value = pagina.itens

      if (importacao.value) {
        await atualizar()
        return
      }

      const aberta = pagina.itens.find((item) => STATUS_ABERTOS.includes(item.status))
      if (aberta) {
        importacao.value = aberta
        /*
         * Recarregou com as linhas lá: as planilhas se perderam. Com vacina sem escolha, o passo das
         * vacinas; sem, a prévia.
         */
        if (aberta.status === 'COM_DUVIDAS') vista.value = 'vacinas'
        else if (aberta.status === 'PRONTA') vista.value = 'previa'
      }
    } finally {
      retomando.value = false
    }
  }

  /** A prévia do servidor. Uma leitura antiga não cobre a de depois de uma escolha. */
  async function lerResumo() {
    const atual = importacao.value
    if (!atual) return

    const vez = leitura.nova()
    const lido = await lerResumoDoHistorico(atual.id, query())
    if (leitura.valendo(vez) && importacao.value?.id === atual.id) resumo.value = lido
  }

  /**
   * Depois de ver como as linhas chegaram: as vacinas, se a importação tem planilha de vacinas ou
   * nome sem escolha; senão, a prévia.
   */
  function continuarDoResultado() {
    const comVacinas =
      tiposEscolhidos.value.includes('VACINA') || importacao.value?.status === 'COM_DUVIDAS'
    irPara(comVacinas ? 'vacinas' : 'previa')
  }

  /** O de-para das vacinas: o plano roda de novo, e o status diz se ainda há dúvida. */
  async function responderVacinas(respostas: RespostaDeVacina[]) {
    const atual = importacao.value
    if (!atual || !respostas.length) return null

    const resposta = await responderVacinasDoHistorico(atual.id, respostas, query())
    if (importacao.value?.id === atual.id) {
      invalidarLeituras()
      importacao.value = { ...importacao.value, status: resposta.status }
      resumo.value = null
    }
    return resposta
  }

  /**
   * Grava em segundo plano (PROCESSANDO). Com vacina ainda sem escolha (409 `HISTORICO_COM_DUVIDAS`),
   * o servidor refaz o plano: o erro segue para a tela, e o status e a prévia são relidos.
   */
  async function confirmar() {
    const atual = importacao.value
    if (!atual) return

    try {
      const confirmada = await confirmarImportacaoDeHistorico(atual.id, query())
      invalidarLeituras()
      importacao.value = confirmada
      historico.value = historico.value.map((item) =>
        item.id === confirmada.id ? confirmada : item,
      )
      resumo.value = null
    } catch (erro) {
      /* A recusa vai já para a tela; o status e a prévia relidos chegam logo depois. */
      void atualizar()
        .then(() => lerResumo())
        .catch(() => undefined)
      throw erro
    }
  }

  /** Antes de confirmar: nada foi gravado. As planilhas ficam, para trocar uma coluna e mandar de novo. */
  async function descartar() {
    const atual = importacao.value
    if (!atual) return

    const descartada = await descartarImportacaoDeHistorico(atual.id, query())
    historico.value = historico.value.map((item) => (item.id === atual.id ? descartada : item))
    limparImportacao()
    vista.value = tiposEscolhidos.value.length ? 'colunas' : 'arquivos'
  }

  /* ------------------------------------------------------------------------ a gravação */

  /**
   * Pausar, continuar e desfazer: a resposta é o status novo, e uma leitura antiga que ainda volte
   * não cobre ele. Recusada (409 com o job no ar, ou o status mudou), o status é relido.
   */
  async function agir(acao: (id: string) => Promise<ImportacaoDeHistorico>) {
    const atual = importacao.value
    if (!atual) return

    try {
      const nova = await acao(atual.id)
      if (importacao.value?.id !== atual.id) return
      invalidarLeituras()
      importacao.value = nova
      historico.value = historico.value.map((item) => (item.id === nova.id ? nova : item))
    } catch (erro) {
      void atualizar().catch(() => undefined)
      throw erro
    }
  }

  function pausar() {
    return agir((id) => pausarImportacaoDeHistorico(id, query()))
  }

  function continuar() {
    return agir((id) => continuarImportacaoDeHistorico(id, query()))
  }

  function desfazer() {
    return agir((id) => desfazerImportacaoDeHistorico(id, query()))
  }

  /** Uma das anteriores, confirmada: o fim dela, com o relatório e o desfazer. */
  function abrirAnterior(item: ImportacaoDeHistorico) {
    if (!podeTrocar.value || !item.confirmadaEm) return
    limparImportacao()
    importacao.value = item
    void atualizar().catch(() => undefined)
  }

  /* ---------------------------------------------------------------------------- os anexos */

  /** O zip pode sair: as linhas estão todas lá, nada foi gravado e nenhum outro envio está correndo. */
  const podeMandarAnexos = computed(
    () =>
      Boolean(importacao.value && ANTES_DE_CONFIRMAR.includes(importacao.value.status)) &&
      (!anexos.value || anexos.value.parado),
  )

  /**
   * Os zips escolhidos, em pacotes que a API aceita (o maior que 50 MB é dividido no navegador).
   * Arquivo que não abre como zip e passa do pacote volta `ZipQueNaoAbre` antes de sair qualquer coisa.
   */
  async function enviarAnexos(arquivos: readonly File[]) {
    const atual = importacao.value
    if (!atual || !podeMandarAnexos.value || !arquivos.length) return

    const vez = ++vezDosAnexos
    const pacotes: PacoteDoZip[] = []
    const grandesDemais: string[] = []
    for (const arquivo of arquivos) {
      const divisao = await pacotesDoZip(arquivo)
      pacotes.push(...divisao.pacotes)
      grandesDemais.push(...divisao.grandesDemais)
    }
    if (vez !== vezDosAnexos || importacao.value?.id !== atual.id) return

    filaDeAnexos = pacotes
    anexosEnviados.value = {
      recebidos: 0,
      jaRecebidos: 0,
      semLinha: 0,
      recusados: 0,
      restantes: 0,
      arquivos: [],
      grandesDemais,
      anexosRecebidos: resumo.value?.anexosRecebidos ?? atual.anexosRecebidos,
      anexosEsperados: resumo.value?.anexosEsperados ?? 0,
    }
    if (!pacotes.length) return

    anexos.value = {
      parte: 1,
      partes: pacotes.length,
      arquivo: pacotes[0]!.nome,
      esperandoAte: null,
      parado: false,
    }
    await mandarPacotes()
  }

  /** Soma o pacote que acabou (a última tentativa vê tudo; o que chegou antes volta "já recebido"). */
  function somarPacote(resposta: PacoteRecebido, recebidosAntes: number) {
    const somados = anexosEnviados.value
    if (!somados) return
    anexosEnviados.value = {
      ...somados,
      recebidos: somados.recebidos + recebidosAntes + resposta.recebidos,
      jaRecebidos: somados.jaRecebidos + Math.max(0, resposta.jaRecebidos - recebidosAntes),
      semLinha: somados.semLinha + resposta.semLinha,
      recusados: somados.recusados + resposta.recusados,
      restantes: somados.restantes + resposta.restantes,
    }
  }

  /**
   * Um pacote por vez. `restantes` acima de zero manda o mesmo pacote de novo (o que já chegou não
   * abre outra vez) enquanto algum arquivo chegar; 503 `HISTORICO_PACOTES_OCUPADO` espera o tempo
   * pedido e manda o mesmo. Outro erro para no pacote, que sai de novo no "Tentar de novo".
   */
  async function mandarPacotes() {
    const atual = importacao.value
    if (!atual || !anexos.value) return

    const vez = vezDosAnexos
    const valendo = () => vez === vezDosAnexos && importacao.value?.id === atual.id
    let indice = anexos.value.parte - 1
    let recebidosAntes = 0
    let reenvios = 0

    while (indice < filaDeAnexos.length) {
      const pacote = filaDeAnexos[indice]!
      anexos.value = {
        ...anexos.value!,
        parte: indice + 1,
        arquivo: pacote.nome,
        esperandoAte: null,
        parado: false,
      }

      let resposta: PacoteRecebido
      try {
        resposta = await enviarPacoteDoHistorico(atual.id, pacote.arquivo, pacote.nome, query())
      } catch (erro) {
        if (!valendo()) return
        const espera = esperaDoServidorOcupado(erro)
        if (espera !== null) {
          anexos.value = { ...anexos.value!, esperandoAte: Date.now() + espera }
          await esperar(espera)
          if (!valendo()) return
          continue
        }
        anexos.value = { ...anexos.value!, esperandoAte: null, parado: true }
        throw erro
      }
      if (!valendo()) return

      const somados = anexosEnviados.value!
      anexosEnviados.value = {
        ...somados,
        arquivos: juntarArquivos(somados.arquivos, resposta.arquivos),
        anexosRecebidos: resposta.anexosRecebidos,
        anexosEsperados: resposta.anexosEsperados,
      }
      if (resumo.value)
        resumo.value = { ...resumo.value, anexosRecebidos: resposta.anexosRecebidos }

      if (resposta.restantes > 0 && resposta.recebidos > 0 && reenvios < REENVIOS_DO_PACOTE) {
        recebidosAntes += resposta.recebidos
        reenvios += 1
        continue
      }

      somarPacote(resposta, recebidosAntes)
      recebidosAntes = 0
      reenvios = 0
      indice += 1
    }

    anexos.value = null
    filaDeAnexos = []
    /* As linhas do manifesto foram replanejadas: a prévia muda (anexo que chegou passa a entrar). */
    await lerResumo()
  }

  /** O pacote que parou sai de novo, e a fila segue dele. */
  async function tentarAnexosDeNovo() {
    if (!anexos.value?.parado) return
    await mandarPacotes()
  }

  /* Outra empresa, outra clínica: nada desta segue. */
  watch(
    () => parceiro.parceiroId,
    (novo, antigo) => {
      if (novo !== antigo) {
        limparImportacao()
        planilhas.value = {}
        hashes.value = {}
        colunas.value = {}
        historico.value = []
        profissionalId.value = null
        ordemEscolhida.value = false
        vista.value = 'arquivos'
      }
    },
  )

  return {
    planilhas,
    hashes,
    colunas,
    lendo,
    erroDeLeitura,
    profissionalId,
    ordemDasDatas,
    ordemEscolhida,
    unidadeDoPeso,
    vista,
    importacao,
    historico,
    retomando,
    envio,
    recebidas,
    resumos,
    resumo,
    anexos,
    anexosEnviados,
    podeMandarAnexos,
    jaImportadoEm,
    tiposEscolhidos,
    totalDeLinhas,
    grandeDemais,
    faltas,
    semFaltas,
    arquivosProntos,
    podeTrocar,
    etapa,
    abrirPlanilha,
    tirarPlanilha,
    escolherOrdemDasDatas,
    ligarColuna,
    irPara,
    recomecar,
    enviar,
    mandarLinhas,
    responderReimportacao,
    atualizar,
    lerResumo,
    continuarDoResultado,
    responderVacinas,
    enviarAnexos,
    tentarAnexosDeNovo,
    confirmar,
    retomar,
    descartar,
    pausar,
    continuar,
    desfazer,
    abrirAnterior,
  }
})
