// Guia de testes dos cards em "Revisados" no Nevo em 18/12/2026: os 42 cards do portal que esperam o
// teste do Luís, num guia só. Os roteiros vieram dos guias de 16 e 17/12 (../guia-dos-em-teste,
// ../guia-da-noite-17-12 e ../guia-do-dia-17-12) e foram conferidos em 18/12 contra a API de dev e o
// portal-dev: o que tinha mudado nos dados foi ajustado no "Antes de começar" e nos passos.
// Formato curto de 16/12: o que foi adicionado, a conta e um a três passos, sem casos de erro. Cada
// card é um JSON em ./fluxos (nome = código do card), com o campo "preparo" (o resultado do meu teste).
// Uso: node gerar.mjs  ->  guia.html
// PDF: msedge --headless=new --no-pdf-header-footer --print-to-pdf=<saida.pdf> guia.html
import fs from 'node:fs'

const AQUI = new URL('./', import.meta.url)
const DIA = process.env.DIA_DO_GUIA ?? '18/12/2026'
const LADOS = { P: ['Portal', 'p'], A: ['App', 'a'], C: ['CMS', 'c'], S: ['Site', 'c'] }

/** Os cards por assunto, na ordem em que fazem sentido testar. */
const ETAPAS = [
  ['Sala de espera e emergência', ['PJ-D9JIC4', 'PJ-3KJADS', 'PJ-0S45CJ']],
  ['Exames', ['PJ-P5V8I0', 'PJ-9SZOMI', 'PJ-SIA2RA']],
  ['Cirurgia', ['PJ-NHSIRS', 'PJ-T5R6YP', 'PJ-8CW620']],
  ['Plano de acompanhamento', ['PJ-VQD00P', 'PJ-7I6JYD', 'PJ-BHCK89', 'PJ-JX6DQV']],
  ['Kits de prescrição', ['PJ-4F5HPF', 'PJ-73729J']],
  ['Orçamento', ['PJ-4DSDCA', 'PJ-6S5B1U']],
  ['Modelos no atendimento', ['PJ-3W5DE8', 'PJ-IK2J56', 'PJ-22G29Q', 'PJ-XE1763', 'PJ-R83N8I']],
  ['Importação do histórico', ['PJ-6O2UMB', 'PJ-ZDR723', 'PJ-HV6LIA', 'PJ-M33OWJ', 'PJ-XJJ4D4', 'PJ-856FB6']],
  ['Preparo e acompanhamento', ['PJ-4ROLYN', 'PJ-WRVOH6']],
  ['LGPD da clínica', ['PJ-74IC3K', 'PJ-553BQ3']],
  ['Ajuda e suporte', ['PJ-QZF82Y', 'PJ-4QWZV3', 'PJ-B9Z9TK', 'PJ-8ZNMEC', 'PJ-N6I3HU']],
  ['Tour, equipe e configuração', ['PJ-1R0O6T', 'PJ-67NL9J', 'PJ-JIZWGB', 'PJ-YI5IA3', 'PJ-7ARC8U']],
]

/** A versão que está no portal-dev (a etiqueta no pé do login). */
const VERSAO = process.env.VERSAO_DO_PORTAL ?? '0.17.1'

/** Texto do JSON: o que vem entre aspas é o texto da tela, em azul. */
const tela = (t = '') =>
  String(t)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"([^"]{1,200})"/g, '<span class="q">"$1"</span>')

/** "PJ-ABC123" citado no texto vira "teste N" quando o card está neste guia. */
let numeroDoCard = {}
const comNumeros = (t) =>
  typeof t !== 'string'
    ? t
    : t.replace(/\bPJ-[A-Z0-9]{6}\b/g, (c) => (numeroDoCard[c] ? `teste ${numeroDoCard[c]} (${c})` : c))

const fluxos = Object.fromEntries(
  fs
    .readdirSync(new URL('./fluxos/', AQUI))
    .filter((a) => a.endsWith('.json'))
    .map((a) => JSON.parse(fs.readFileSync(new URL(`./fluxos/${a}`, AQUI), 'utf8')))
    .filter((f) => Array.isArray(f.passos))
    .map((f) => [f.card, f]),
)
const ordem = []
for (const [etapa, cards] of ETAPAS) for (const c of cards) if (fluxos[c]) ordem.push([fluxos[c], etapa])
for (const c of Object.keys(fluxos).sort())
  if (!ordem.some(([f]) => f.card === c)) ordem.push([fluxos[c], 'Outros'])
numeroDoCard = Object.fromEntries(ordem.map(([f], i) => [f.card, i + 1]))

for (const [f] of ordem) {
  for (const k of ['titulo', 'sub', 'onde', 'contas', 'antes', 'obs', 'preparo']) f[k] = comNumeros(f[k])
  f.passos = f.passos.map((p) => ({ ...p, faz: comNumeros(p.faz), ve: comNumeros(p.ve) }))
  for (const k of ['eBug', 'naoEBug', 'conhecido', 'soNoCelular']) f[k] = (f[k] ?? []).map(comNumeros)
}

/** Os cards que fechei sem o teste do Luís (simples ou sem o que ver de diferente). */
const fechados = fs.existsSync(new URL('./fechados.json', AQUI))
  ? JSON.parse(fs.readFileSync(new URL('./fechados.json', AQUI), 'utf8'))
  : []

/** O resultado do meu teste: verde quando passou, vermelho quando ficou algo aberto. */
const preparo = (t) =>
  t ? `<div class="preparo ${/falhou|não passou|aberto/i.test(t) ? 'preparo-mal' : ''}"><b>No meu teste:</b> ${tela(t)}</div>` : ''

const passo = (p) => {
  const lado = LADOS[p.lado] ?? LADOS.P
  return `<li><span class="lado lado-${lado[1]}">${lado[0]}</span>${tela(p.faz)}${p.ve ? ` <span class="ve">→ ${tela(p.ve)}</span>` : ''}</li>`
}

function blocoDoFluxo(f, numero, etapa) {
  return `<section class="fluxo">
  <div class="cabeca"><div class="topo"><span class="num">${numero}</span><div class="tit"><h2>${tela(f.titulo)}</h2><div class="sub"><b>O que foi adicionado:</b> ${tela(f.sub)}</div></div><span class="marca">☐ Passou ☐ Falhou</span></div>
  <div class="meta"><span class="card">${f.card}</span> <span class="etapa">${etapa}</span> <b>Onde:</b> ${tela(f.onde)} · <b>Contas:</b> ${tela(f.contas)}</div>${preparo(f.preparo)}${f.antes ? `<div class="antes"><b>Antes de começar:</b> ${tela(f.antes)}</div>` : ''}</div>
  <ol>${f.passos.map(passo).join('')}</ol>
</section>`
}

const contas = [
  ['portal-demo@petjourney.test', 'Dona da "Clínica e Hotel Demo", com Clínica e Hotel ligados. Faz quase todos os testes. Os tours dela já estão como vistos.'],
  ['qa-vacina-enfermagem@petjourney.test', 'Operadora da mesma clínica. Entra no começo sozinho do tour e no convite de dono (testes ' + numeroDoCard['PJ-1R0O6T'] + ' e ' + numeroDoCard['PJ-67NL9J'] + ').'],
  ['qa.onboarding.1612@petjourney.test', 'Dona da "QA Clínica Onboarding 16/12", com a configuração concluída e as áreas Agenda e Financeiro (testes ' + numeroDoCard['PJ-JIZWGB'] + ' e ' + numeroDoCard['PJ-YI5IA3'] + ').'],
  ['qa.petshop.1612@petjourney.test', 'Dona do "QA Pet Shop 16/12", com a configuração inicial pela metade (teste ' + numeroDoCard['PJ-7ARC8U'] + ').'],
]

const fonte = (peso, sub, faixa) => `@font-face { font-family: "Readex Pro"; font-weight: ${peso}; src: url("../../novidades/fontes/readex-pro-${sub}-${peso}-normal.woff2") format("woff2"); unicode-range: ${faixa}; }`
const LATIN = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD'
const EXT = 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1E00-1E9F, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF'

const css = `
${fonte(400, 'latin', LATIN)}
${fonte(400, 'latin-ext', EXT)}
${fonte(600, 'latin', LATIN)}
${fonte(600, 'latin-ext', EXT)}
@page { size: A4; margin: 10mm 11mm; }
* { box-sizing: border-box; }
body { font-family: "Readex Pro", "Segoe UI", sans-serif; font-weight: 400; color: #1F2A2E; font-size: 8.9pt; line-height: 1.38; margin: 0; }
b, strong, th, h1, h2, h3 { font-weight: 600; }
h1 { color: #2E5A4C; font-size: 19pt; margin: 0 0 .5mm; }
h2 { font-size: 11pt; margin: 0; }
h3 { color: #2E5A4C; font-size: 10.5pt; margin: 0 0 1.5mm; }
.sub1 { color: #5B6B70; margin-bottom: 3mm; }
.q { color: #2B5E9C; }
.caixa { border: 1px solid #DCE3E1; border-radius: 8px; padding: 3mm 4mm; margin-bottom: 3mm; break-inside: avoid; }
.caixa ul { margin: 0; padding-left: 4.5mm; } .caixa li { margin: .6mm 0; }
table { width: 100%; border-collapse: collapse; font-size: 8.4pt; }
th { background: #EEF2F1; text-align: left; padding: 1.1mm 1.8mm; }
td { border-top: 1px solid #E3E8E6; padding: .7mm 1.8mm; vertical-align: top; }
.res td:nth-child(4) { white-space: nowrap; width: 1%; } .res td:nth-child(2) { white-space: nowrap; width: 1%; color: #5B6B70; }
.res { font-size: 8pt; } .res td { padding: .3mm 1.8mm; } .res th { padding: .8mm 1.8mm; }
.res .et td { background: #F5F8F7; color: #2E5A4C; font-weight: 600; font-size: 7.4pt; text-transform: uppercase; letter-spacing: .3px; }
.fluxo { border: 1px solid #DCE3E1; border-radius: 8px; padding: 2.6mm 3.5mm 3mm; margin-bottom: 3.5mm; break-inside: avoid; }
.topo, .meta { break-after: avoid; }
ol li { break-inside: avoid; }
.topo { display: flex; align-items: center; gap: 2.5mm; border-bottom: 1.5px solid #2E5A4C; padding-bottom: 1.5mm; margin-bottom: 1.5mm; }
.tit { flex: 1; } .sub { color: #5B6B70; font-size: 8.4pt; }
.num { width: 8mm; height: 8mm; border-radius: 50%; background: #2E5A4C; color: #fff; font-weight: 600; font-size: 10pt; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.marca { font-size: 8.2pt; color: #2E5A4C; white-space: nowrap; border: 1px solid #C9D6D2; border-radius: 5px; padding: .3mm 2mm; }
.meta { font-size: 8.3pt; color: #3D4B50; margin-bottom: 1.2mm; }
.preparo { background: #E4F2EA; color: #1E4D35; border-radius: 5px; padding: 1.2mm 2.5mm; font-size: 8.3pt; margin-bottom: 1.4mm; }
.preparo-mal { background: #F8E4E1; color: #5E1F18; }
.fechados td:first-child { white-space: nowrap; width: 1%; color: #5B6B70; }
.antes { background: #FBF1DC; color: #4A3A12; border-radius: 5px; padding: 1.2mm 2.5mm; font-size: 8.3pt; margin-bottom: 1.8mm; }
.etapa { font-size: 7.2pt; font-weight: 600; color: #6A4A8C; background: #EEE6F6; border-radius: 3px; padding: .2mm 1.6mm; margin-right: 1mm; }
.card { font-size: 7.2pt; font-weight: 600; color: #2E5A4C; background: #DCEBE6; border-radius: 3px; padding: .2mm 1.6mm; margin-right: .6mm; letter-spacing: .2px; }
ol { margin: 0 0 1.5mm; padding-left: 4.8mm; } ol li { margin: 0 0 1mm; padding-left: .5mm; }
ol li::marker { font-weight: 600; color: #2E5A4C; }
.ve { color: #2E6B47; }
.lado { display: inline-block; font-size: 6.8pt; font-weight: 600; text-transform: uppercase; letter-spacing: .3px; border-radius: 3px; padding: 0 1.4mm; margin-right: 1.5mm; vertical-align: 1px; }
.lado-p { background: #DCEBE6; color: #2E5A4C; } .lado-a { background: #DDE8F4; color: #2B5E9C; } .lado-c { background: #F6E7D8; color: #7A4A1E; }
.ebug, .conhecido, .naoebug, .cel, .obs { border-radius: 5px; padding: 1.2mm 2.5mm; font-size: 8.2pt; margin-top: 1.2mm; break-inside: avoid; }
.ebug ul, .conhecido ul, .naoebug ul, .cel ul { margin: .4mm 0 0; padding-left: 4.5mm; } .ebug li, .conhecido li, .naoebug li, .cel li { margin: .3mm 0; }
.ebug { background: #F8E4E1; color: #5E1F18; }
.conhecido { background: #F6EEDC; color: #4F3D14; }
.naoebug { background: #EAF1EE; color: #22463B; }
.cel { background: #DDE8F4; color: #1F3F66; }
.obs { background: #F3F6F8; color: #3D4B50; }
.quebra { break-before: page; }
.cabeca { break-inside: avoid; break-after: avoid; }
`

let etapaAnterior = null
const linhas = ordem
  .map(([f, etapa], i) => {
    const cab = etapa !== etapaAnterior ? `<tr class="et"><td colspan="4">${etapa}</td></tr>` : ''
    etapaAnterior = etapa
    return `${cab}<tr><td><b>${i + 1}</b></td><td>${f.card}</td><td>${tela(f.titulo)}</td><td>☐ Passou ☐ Falhou</td></tr>`
  })
  .join('')

const tabelaDosFechados = fechados.length
  ? `<div class="caixa"><h3>Fechados sem o seu teste (${fechados.length})</h3>
<div class="sub1" style="margin-bottom:1.5mm">Simples, ou sem nada que você veria diferente testando: testei, comentei no Nevo e levei a "Revisado" e "Concluído", como você pediu. Se quiser ver algum, o comentário do card diz o que foi testado.</div>
<table class="fechados"><tr><th>Card</th><th>O que é</th><th>O que testei</th></tr>${fechados.map((c) => `<tr><td>${c.codigo}</td><td>${tela(c.titulo)}</td><td>${tela(c.resumo)}</td></tr>`).join('')}</table></div>`
  : ''

const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Guia de testes dos Revisados</title><style>${css}</style></head><body>
<h1>Guia de testes dos Revisados</h1>
<div class="sub1">Os ${ordem.length} cards do portal que estão em "Revisados" no Nevo, esperando o seu teste · ${DIA}</div>

<div class="caixa"><h3>Como usar</h3><ul>
<li><b>O que é:</b> um teste rápido de cada card: ver que funciona e como a tela ficou. Eu testei cada um em 16 ou 17/12; a faixa verde diz o que vi e em que dia.</li>
<li><b>Onde:</b> o portal no portal-dev com a ${VERSAO} (a etiqueta no pé do login diz a versão). Senha das contas de teste: <b>Teste@123</b>, que também é a senha de assinatura.</li>
<li><b>Dados de teste:</b> em 18/12 conferi na API de dev que o que cada "Antes de começar" promete continua lá, e ajustei os roteiros em que algo tinha mudado. Os pacientes têm nomes parecidos ("Nina QA 17/12" e "QA 17/12 Nina"): use o nome exato do teste.</li>
<li><b>Ordem:</b> siga a ordem dentro de cada assunto. Quando um teste usa o que o anterior deixou, o "Antes de começar" avisa.</li>
<li><b>Datas:</b> o teste ${numeroDoCard['PJ-JX6DQV']} usa horários de 19/12 e 5/1, e o pedido do teste ${numeroDoCard['PJ-553BQ3']} vence em 31/12.</li>
<li><b>Para me devolver:</b> o número do teste e do passo (por exemplo, "3.2") e o que viu. Passou: leve o card a "Concluído" no Nevo.</li>
</ul></div>

<div class="caixa"><h3>Contas</h3>
<table><tr><th style="width:36%">Conta</th><th>Quem é</th></tr>${contas.map(([c, p]) => `<tr><td><b>${c}</b></td><td>${tela(p)}</td></tr>`).join('')}</table></div>

<div class="caixa"><h3>Resultado</h3>
<table class="res"><tr><th></th><th>Card</th><th>Teste</th><th>Resultado</th></tr>${linhas}</table></div>

<div class="quebra"></div>
${ordem.map(([f, etapa], i) => blocoDoFluxo(f, i + 1, etapa)).join('\n')}
${tabelaDosFechados}
</body></html>`

fs.writeFileSync(new URL('./guia.html', AQUI), html)
console.log('guia.html gerado:', ordem.length, 'testes,', ordem.reduce((s, [f]) => s + f.passos.length, 0), 'passos')
