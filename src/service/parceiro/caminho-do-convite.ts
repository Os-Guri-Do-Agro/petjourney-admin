/**
 * O caminho do app que a mensagem do convite ensina (pedido de 20/12/2026).
 *
 * A mensagem do WhatsApp vem pronta da API (`vinculo-clinico/regras/mensagem-do-convite.ts`) e
 * ainda ensina o caminho antigo do app: "Minhas clínicas > Tenho um código da clínica". No app de
 * hoje o código fica em "Serviços pet > Tenho um código" (`servicosPet.titulo` e
 * `servicosPet.codigo.titulo` do app). Até a API mudar (lacuna D90), o portal troca o trecho antes
 * de abrir o WhatsApp ou copiar. Quando a API mandar o texto novo, a troca não acha nada e o texto
 * segue como veio.
 */
const TROCAS: ReadonlyArray<readonly [antes: string, depois: string]> = [
  ['Minhas clínicas > Tenho um código da clínica', 'Serviços pet > Tenho um código'],
  ['My clinics > I have a code from the clinic', 'Pet services > I have a code'],
  ['Mis clínicas > Tengo un código de la clínica', 'Servicios pet > Tengo un código'],
  ['Moje klinike > Imam kod od klinike', 'Usluge za ljubimce > Imam kod'],
  ['عياداتي > لدي رمز من العيادة', 'خدمات الحيوانات الأليفة > لدي رمز'],
]

export function comCaminhoAtualDoApp(texto: string): string {
  return TROCAS.reduce((atual, [antes, depois]) => atual.split(antes).join(depois), texto)
}

/**
 * O mesmo, dentro do link do WhatsApp (`https://wa.me/<telefone>?text=<texto>`): só o `text` muda,
 * e o resto do endereço fica como a API mandou.
 */
export function whatsappComCaminhoAtual(url: string): string {
  const inicio = url.indexOf('?')
  if (inicio < 0) return url

  const busca = new URLSearchParams(url.slice(inicio + 1))
  const texto = busca.get('text')
  if (texto === null) return url

  const novo = comCaminhoAtualDoApp(texto)
  if (novo === texto) return url

  const partes = [...busca.entries()].map(
    ([chave, valor]) =>
      `${encodeURIComponent(chave)}=${encodeURIComponent(chave === 'text' ? novo : valor)}`,
  )

  return `${url.slice(0, inicio)}?${partes.join('&')}`
}
