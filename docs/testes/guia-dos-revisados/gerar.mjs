// Guia de testes dos cards em "Revisado" no Nevo (16/12/2026): 17 cards de dezembro que passaram para
// Revisado sem o teste do Luís (o Nevo move sozinho o card só do portal quando a caixa Web é marcada).
// Molde do guia do Financeiro (../guia-do-financeiro), sem prints: cada card é um JSON em ./fluxos.
// Uso: node gerar.mjs  ->  guia.html
// PDF: msedge --headless=new --no-pdf-header-footer --print-to-pdf=<saida.pdf> guia.html
import fs from 'node:fs'

const AQUI = new URL('./', import.meta.url)
const DIA = process.env.DIA_DO_GUIA ?? '16/12/2026'
const LADOS = { P: ['Portal', 'p'], A: ['App', 'a'], C: ['CMS', 'c'] }

/** Os cards por assunto, na ordem em que fazem sentido testar. */
const ETAPAS = [
  ['Auto-cadastro do parceiro', ['R01', 'R02', 'R03']],
  ['Fotos de até 30 MB', ['R04', 'R05', 'R06', 'R07']],
  ['PDF que continua abrindo', ['R08', 'R09']],
  ['Hotel no app do parceiro', ['R10', 'R11']],
  ['Menu e telas com um pedido só', ['R12', 'R13', 'R14', 'R15']],
  ['LGPD da clínica', ['R16', 'R17']],
]

/** Texto do JSON: o que vem entre aspas é o texto da tela, em azul. */
const tela = (t = '') =>
  String(t)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"([^"]{1,200})"/g, '<span class="q">"$1"</span>')

/** "R07" no texto vira "teste 7"; "R04 a R07" vira "testes 4 a 7". */
const comNumeros = (t) =>
  typeof t !== 'string'
    ? t
    : t
        .replace(/(testes? )?\bR(\d{2}) a R(\d{2})\b/g, (_, _pre, a, b) => `testes ${+a} a ${+b}`)
        .replace(/(testes? )?\bR(\d{2})\b/g, (_, pre, n) => `${pre ?? 'teste '}${+n}`)

const fluxos = Object.fromEntries(
  fs
    .readdirSync(new URL('./fluxos/', AQUI))
    .filter((a) => a.endsWith('.json'))
    .map((a) => JSON.parse(fs.readFileSync(new URL(`./fluxos/${a}`, AQUI), 'utf8')))
    .filter((f) => Array.isArray(f.passos))
    .map((f) => [f.id, f]),
)
const ordem = []
for (const [etapa, ids] of ETAPAS) for (const id of ids) if (fluxos[id]) ordem.push([fluxos[id], etapa])
for (const id of Object.keys(fluxos).sort())
  if (!ordem.some(([f]) => f.id === id)) ordem.push([fluxos[id], 'Outros'])

for (const [f] of ordem) {
  for (const k of ['titulo', 'sub', 'onde', 'contas', 'antes', 'obs']) f[k] = comNumeros(f[k])
  f.passos = f.passos.map((p) => ({ ...p, faz: comNumeros(p.faz), ve: comNumeros(p.ve) }))
  for (const k of ['eBug', 'naoEBug', 'conhecido', 'soNoCelular']) f[k] = (f[k] ?? []).map(comNumeros)
}

const passo = (p) => {
  const lado = LADOS[p.lado] ?? LADOS.P
  return `<li><span class="lado lado-${lado[1]}">${lado[0]}</span>${tela(p.faz)}${p.ve ? ` <span class="ve">→ ${tela(p.ve)}</span>` : ''}</li>`
}

const quadro = (classe, titulo, itens) =>
  itens?.length
    ? `<div class="${classe}"><b>${titulo}</b>${itens.length === 1 ? ` ${tela(itens[0])}` : `<ul>${itens.map((i) => `<li>${tela(i)}</li>`).join('')}</ul>`}</div>`
    : ''

function blocoDoFluxo(f, numero, etapa) {
  return `<section class="fluxo">
  <div class="cabeca"><div class="topo"><span class="num">${numero}</span><div class="tit"><h2>${tela(f.titulo)}</h2><div class="sub">${tela(f.sub)}</div></div><span class="marca">☐ Passou ☐ Falhou</span></div>
  <div class="meta"><span class="card">${f.card}</span> <span class="etapa">${etapa}</span> <b>Onde:</b> ${tela(f.onde)} · <b>Contas:</b> ${tela(f.contas)}</div>${f.antes ? `<div class="antes"><b>Antes de começar:</b> ${tela(f.antes)}</div>` : ''}</div>
  <ol>${f.passos.map(passo).join('')}</ol>
  ${quadro('ebug', 'É bug se:', f.eBug)}
  ${quadro('conhecido', 'Já se sabe:', f.conhecido)}
  ${quadro('naoebug', 'Não é bug:', f.naoEBug)}
  ${quadro('cel', 'Só no celular:', f.soNoCelular)}
  ${f.obs ? `<div class="obs">${tela(f.obs)}</div>` : ''}
</section>`
}

const contas = [
  ['portal-demo@petjourney.test', 'Portal', 'Dona da "Clínica e Hotel Demo", com Clínica e Hotel ligados. Faz quase todos os testes do portal e do app do parceiro.'],
  ['qa-vacina-enfermagem@petjourney.test', 'Portal', 'Da equipe da mesma casa, sem ser dona: o lado de quem só segue o menu padrão.'],
  ['qa-bruna@petjourney.test', 'App', 'Bruna Castro, responsável da Fubá.'],
  ['(a sua conta de admin)', 'CMS', 'Os dois testes do CMS (aprovar e revisar parceiros).'],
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
.res td:nth-child(n+4) { white-space: nowrap; width: 1%; } .res td:nth-child(2) { white-space: nowrap; width: 1%; color: #5B6B70; }
.res { font-size: 8pt; } .res td { padding: .3mm 1.8mm; } .res th { padding: .8mm 1.8mm; }
.res .et td { background: #F5F8F7; color: #2E5A4C; font-weight: 600; font-size: 7.4pt; text-transform: uppercase; letter-spacing: .3px; }
.fluxo { border: 1px solid #DCE3E1; border-radius: 8px; padding: 2.6mm 3.5mm 3mm; margin-bottom: 3.5mm; }
.topo, .meta { break-after: avoid; }
ol li { break-inside: avoid; }
.topo { display: flex; align-items: center; gap: 2.5mm; border-bottom: 1.5px solid #2E5A4C; padding-bottom: 1.5mm; margin-bottom: 1.5mm; }
.tit { flex: 1; } .sub { color: #5B6B70; font-size: 8.4pt; }
.num { width: 8mm; height: 8mm; border-radius: 50%; background: #2E5A4C; color: #fff; font-weight: 600; font-size: 10pt; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.marca { font-size: 8.2pt; color: #2E5A4C; white-space: nowrap; border: 1px solid #C9D6D2; border-radius: 5px; padding: .3mm 2mm; }
.meta { font-size: 8.3pt; color: #3D4B50; margin-bottom: 1.2mm; }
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
    const l = new Set(f.passos.map((p) => p.lado))
    const cab = etapa !== etapaAnterior ? `<tr class="et"><td colspan="5">${etapa}</td></tr>` : ''
    etapaAnterior = etapa
    const onde = [l.has('P') ? 'Portal' : null, l.has('A') ? 'App' : null, l.has('C') ? 'CMS' : null].filter(Boolean).join(' + ')
    return `${cab}<tr><td><b>${i + 1}</b></td><td>${f.card}</td><td>${tela(f.titulo)}</td><td>${onde}</td><td>☐ Passou ☐ Falhou</td></tr>`
  })
  .join('')

const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Guia de testes dos cards em Revisado (${DIA})</title><style>${css}</style></head><body>
<h1>Guia de testes dos cards em Revisado</h1>
<div class="sub1">Os 17 cards de dezembro que estão em "Revisado" no Nevo: auto-cadastro, fotos de até 30 MB, PDF anulado, hotel no app do parceiro, menu, telas com um pedido só e LGPD · ${DIA}</div>

<div class="caixa"><h3>Como usar</h3><ul>
<li><b>Por que estes cards:</b> o Nevo passa sozinho para "Revisado" o card só de web (portal ou CMS) quando a caixa Web é marcada, e foi assim que os 15 cards de portal e CMS daqui chegaram lá. Os dois do app (testes 10 e 11) estão com as três caixas marcadas. A partir de 16/12 a caixa Web dos cards do portal não é mais marcada por mim: eles ficam em "Em teste" até você testar.</li>
<li><b>Onde:</b> cada teste diz onde. Os testes 1 e 4 a 9 já estão no portal-dev (portal-dev.petjourney.health, versão 0.14.0). Os testes 2 e 3 (CMS) e 12 a 17 (portal) só entram no ar depois da subida do develop do portal e do CMS; antes disso, rodam no portal e no CMS locais. Os testes 10 e 11 são do app do parceiro, num aparelho com o app de testes do develop. Tudo ligado à API de desenvolvimento; a senha das contas de teste é <b>Teste@123</b>.</li>
<li><b>Como ler:</b> <span class="lado lado-p">Portal</span> é o portal web da casa; <span class="lado lado-a">App</span> é o app no celular; <span class="lado lado-c">CMS</span> é o painel interno. O texto entre aspas azuis é o que está escrito na tela; depois da seta, o que deve aparecer. Nos testes de "um pedido só", deixe aberta a aba Rede do navegador (F12 › Rede): o teste diz quais pedidos devem aparecer.</li>
<li><b>Os quadros:</b> vermelho, "É bug se", é o que o card diz que não pode acontecer; "Já se sabe" é um limite conhecido; "Não é bug" é um comportamento de propósito; "Só no celular" é o que só dá para ver no aparelho.</li>
<li><b>Além do passo a passo:</b> em cada tela nova, olhe também no tema escuro (menu da conta) e com a janela estreita, do tamanho de um tablet. Na API de desenvolvimento, cada gravação leva de 2 a 5 segundos.</li>
<li><b>Este guia foi escrito a partir dos cards, dos guias da API e do código, sem uma passada nova do começo ao fim.</b> Cada card já foi conferido no navegador quando ficou pronto, com as gravações simuladas (o comentário de cada um no Nevo diz o que foi visto). Se a tela disser outra coisa, é um achado. Para me devolver, diga o número do teste e do passo (por exemplo, "12.3"), o que fez e o que viu.</li>
</ul></div>

<div class="caixa"><h3>Contas</h3>
<table><tr><th style="width:36%">Conta</th><th style="width:10%">Onde</th><th>Quem é</th></tr>${contas.map(([c, o, p]) => `<tr><td><b>${c}</b></td><td>${o}</td><td>${tela(p)}</td></tr>`).join('')}</table></div>

<div class="caixa"><h3>Resultado</h3>
<table class="res"><tr><th></th><th>Card</th><th>Teste</th><th>Onde</th><th>Resultado</th></tr>${linhas}</table></div>

<div class="quebra"></div>
${ordem.map(([f, etapa], i) => blocoDoFluxo(f, i + 1, etapa)).join('\n')}
</body></html>`

fs.writeFileSync(new URL('./guia.html', AQUI), html)
console.log('guia.html gerado:', ordem.length, 'testes,', ordem.reduce((s, [f]) => s + f.passos.length, 0), 'passos')
