/**
 * A aparência da confirmação (`ConfirmActionDialog`) a partir da severidade que a tela pede.
 *
 * As telas falam a língua do PrimeVue (`danger`, `warn`, `success`…), mas o diálogo segue a casa:
 * cor só com significado, em pastel, e nada do verde padrão do PrimeVue (a ficha cirúrgica pedia
 * `success` e a janela saía num verde berrante, 20/12/2026). As sete severidades viram quatro tons:
 *
 * - **perigo** (`danger`): o que apaga, desliga ou tira alguém. Disco e botão na escala de risco.
 * - **atenção** (`warn`): o que dá para desfazer, mas muda o que o público vê. Disco e botão âmbar.
 * - **positivo** (`success`): um passo adiante (iniciar ou terminar a cirurgia). O "ok" fica no disco;
 *   o botão é o principal da casa, em sálvia.
 * - **neutro** (o resto): pergunta sem risco (restaurar o menu). Disco neutro, botão principal.
 */

export type SeveridadeDaConfirmacao =
  | 'secondary'
  | 'success'
  | 'info'
  | 'warn'
  | 'danger'
  | 'help'
  | 'contrast'

export type TomDaConfirmacao = 'perigo' | 'atencao' | 'positivo' | 'neutro'

export type AparenciaDaConfirmacao = {
  tom: TomDaConfirmacao
  /** Classe Phosphor do disco do cabeçalho. */
  icone: string
  /** A severidade do botão de confirmar; `undefined` é o botão principal da casa. */
  botao: 'danger' | 'warn' | undefined
}

const POR_TOM: Record<TomDaConfirmacao, Omit<AparenciaDaConfirmacao, 'tom'>> = {
  perigo: { icone: 'ph ph-warning', botao: 'danger' },
  atencao: { icone: 'ph ph-warning-circle', botao: 'warn' },
  positivo: { icone: 'ph ph-check-circle', botao: undefined },
  neutro: { icone: 'ph ph-question', botao: undefined },
}

export function tomDaSeveridade(severidade: SeveridadeDaConfirmacao): TomDaConfirmacao {
  switch (severidade) {
    case 'danger':
      return 'perigo'
    case 'warn':
      return 'atencao'
    case 'success':
      return 'positivo'
    default:
      return 'neutro'
  }
}

/** O tom, o ícone do disco (o da tela, se ela passou um) e o botão de confirmar. */
export function aparenciaDaConfirmacao(
  severidade: SeveridadeDaConfirmacao,
  icone?: string,
): AparenciaDaConfirmacao {
  const tom = tomDaSeveridade(severidade)
  const base = POR_TOM[tom]

  return { tom, icone: icone || base.icone, botao: base.botao }
}
