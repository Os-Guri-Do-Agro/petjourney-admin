/**
 * Todas as rotas da demonstração, por área. Cada arquivo registra as suas com `rota()`.
 */
import { registrarAcompanhamento } from './acompanhamento'
import { registrarAgenda } from './agenda'
import { registrarAjuda } from './ajuda'
import { registrarCadastro } from './cadastro'
import { registrarCirurgia } from './cirurgia'
import { registrarInternacao } from './internacao'
import { registrarLgpd } from './lgpd'
import { registrarModelosDeProntuario } from './modelos-de-prontuario'
import { registrarNucleo } from './nucleo'
import { registrarOrcamentos } from './orcamentos'
import { registrarPaineis } from './paineis'
import { registrarPlanos } from './planos'
import { registrarPortal } from './portal'
import { registrarProntuario } from './prontuario'
import { registrarProtocolos } from './protocolos'
import { registrarSuporte } from './suporte'
import { registrarTelas } from './telas'
import { registrarTriagemDaDemo } from './triagem'
import { registrarVacinasEstoque } from './vacinas-estoque'

export function registrarRotas() {
  registrarNucleo()
  registrarPortal()
  registrarCadastro()
  registrarAgenda()
  registrarProntuario()
  registrarInternacao()
  registrarVacinasEstoque()
  registrarPaineis()
  registrarLgpd()
  registrarAcompanhamento()
  registrarPlanos()
  registrarOrcamentos()
  registrarProtocolos()
  registrarModelosDeProntuario()
  registrarTelas()
  registrarTriagemDaDemo()
  registrarAjuda()
  registrarSuporte()
  registrarCirurgia()
}
