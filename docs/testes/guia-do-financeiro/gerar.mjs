// Guia de testes do Financeiro (15/12/2026): o espaço Financeiro inteiro no portal da casa (caixa, gestão,
// repasses, recebíveis, notas fiscais), o dinheiro do hotel, a recepção, o app do responsável e a produção sem
// ele. Molde do guia do hotel (../guia-do-hotel), sem prints: cada fluxo é um JSON em ./fluxos.
// Uso: node gerar.mjs  ->  guia.html
// PDF: msedge --headless=new --no-pdf-header-footer --print-to-pdf=<saida.pdf> guia.html
import fs from 'node:fs'

const AQUI = new URL('./', import.meta.url)
const VERSAO = JSON.parse(fs.readFileSync(new URL('../../../package.json', AQUI), 'utf8')).version
const DIA = process.env.DIA_DO_GUIA ?? '15/12/2026'
const LADOS = { P: ['Portal', 'p'], A: ['App', 'a'] }

/** A ordem de um dia: a casa preparada, o balcão com a Fubá, o hotel, a gestão, os relatórios e quem vê o quê. */
const ETAPAS = [
  ['Preparar a casa', ['F01', 'F02', 'F03', 'F04', 'F05']],
  ['O balcão', ['F06', 'F07', 'F08', 'F09', 'F10', 'F11', 'F12', 'F13']],
  ['O hotel', ['F14']],
  ['A gestão', ['F15', 'F16', 'F17', 'F18', 'F19']],
  ['Relatórios, repasses, recebíveis e notas', ['F20', 'F21', 'F22', 'F23', 'F24']],
  ['Pessoas, app e produção', ['F25', 'F26', 'F27']],
]

/** Texto do JSON: o que vem entre aspas é o texto da tela, em azul. */
const tela = (t = '') =>
  String(t)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"([^"]{1,200})"/g, '<span class="q">"$1"</span>')

/** "F07" no texto vira "fluxo 7"; "F06 a F09" vira "fluxos 6 a 9". */
const comNumeros = (t) =>
  typeof t !== 'string'
    ? t
    : t
        .replace(/(fluxos? )?\bF(\d{2}) a F(\d{2})\b/g, (_, _pre, a, b) => `fluxos ${+a} a ${+b}`)
        .replace(/(fluxos? )?\bF(\d{2})\b/g, (_, pre, n) => `${pre ?? 'fluxo '}${+n}`)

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
  for (const k of ['titulo', 'sub', 'contas', 'antes', 'obs']) f[k] = comNumeros(f[k])
  f.passos = f.passos.map((p) => ({ ...p, faz: comNumeros(p.faz), ve: comNumeros(p.ve) }))
  for (const k of ['naoEBug', 'conhecido', 'naoConferido']) f[k] = (f[k] ?? []).map(comNumeros)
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
  <div class="meta"><span class="etapa">${etapa}</span> <b>Contas:</b> ${tela(f.contas)}</div>${f.antes ? `<div class="antes"><b>Antes de começar:</b> ${tela(f.antes)}</div>` : ''}</div>
  <ol>${f.passos.map(passo).join('')}</ol>
  ${quadro('conhecido', 'Já se sabe:', f.conhecido)}
  ${quadro('naoebug', 'Não é bug:', f.naoEBug)}
  ${quadro('cel', 'Só no celular:', f.naoConferido)}
  ${f.obs ? `<div class="obs">${tela(f.obs)}</div>` : ''}
</section>`
}

const contas = [
  ['portal-demo@petjourney.test', 'Portal', 'Dona da "Clínica e Hotel Demo", com todas as permissões do dinheiro. Faz quase todo o guia.'],
  ['qa-vacina-enfermagem@petjourney.test', 'Portal', 'Da equipe da mesma casa (Enfermagem). Vira Recepção no fluxo 25 e volta.'],
  ['luis.qa.clinica@petjourney.test', 'Portal', 'Entra sem ficha de profissional: o aviso do "Meu repasse" (fluxo 22).'],
  ['qa-bruna@petjourney.test', 'App', 'Bruna Castro, responsável da Fubá, a paciente que atravessa o balcão. No app, fique com a Fubá.'],
  ['(a sua conta)', 'Produção', 'Só no fluxo 27, para ver que o Financeiro não aparece para os clientes.'],
]

const mapa = [
  ['Caixa', 'Recepção, financeiro, gestão e dono', 'Contas, Meu caixa, A receber, Pix, Preços, Preços do atendimento'],
  ['Financeiro', 'Financeiro e dono', 'Resumo do dia, A pagar, Recorrentes, Caixa e banco, Sessões de caixa, Fornecedores, Relatórios'],
  ['Repasses', 'Financeiro e dono; "Meu repasse" também para quem atende e para a recepção', 'Fechamentos, Regras, Meu repasse'],
  ['Recebíveis', 'Financeiro e dono', 'Agenda, Conciliação'],
  ['Notas fiscais', 'Quem emite nota', 'Notas emitidas, Configuração'],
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
.res td:nth-child(n+3) { white-space: nowrap; width: 1%; }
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
ol { margin: 0 0 1.5mm; padding-left: 4.8mm; } ol li { margin: 0 0 1mm; padding-left: .5mm; }
ol li::marker { font-weight: 600; color: #2E5A4C; }
.ve { color: #2E6B47; }
.lado { display: inline-block; font-size: 6.8pt; font-weight: 600; text-transform: uppercase; letter-spacing: .3px; border-radius: 3px; padding: 0 1.4mm; margin-right: 1.5mm; vertical-align: 1px; }
.lado-p { background: #DCEBE6; color: #2E5A4C; } .lado-a { background: #DDE8F4; color: #2B5E9C; } .lado-r { background: #F6E7D8; color: #7A4A1E; }
.conhecido, .naoebug, .cel, .obs { border-radius: 5px; padding: 1.2mm 2.5mm; font-size: 8.2pt; margin-top: 1.2mm; break-inside: avoid; }
.conhecido ul, .naoebug ul, .cel ul { margin: .4mm 0 0; padding-left: 4.5mm; } .conhecido li, .naoebug li, .cel li { margin: .3mm 0; }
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
    const cab = etapa !== etapaAnterior ? `<tr class="et"><td colspan="4">${etapa}</td></tr>` : ''
    etapaAnterior = etapa
    const onde = [l.has('P') ? 'Portal' : null, l.has('A') ? 'App' : null].filter(Boolean).join(' + ')
    return `${cab}<tr><td><b>${i + 1}</b></td><td>${tela(f.titulo)}</td><td>${onde}</td><td>☐ Passou ☐ Falhou</td></tr>`
  })
  .join('')

const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Guia de testes do Financeiro (${DIA})</title><style>${css}</style></head><body>
<h1>Guia de testes do Financeiro</h1>
<div class="sub1">O Financeiro inteiro: o caixa do balcão, a gestão, os repasses, os recebíveis, as notas fiscais, o dinheiro do hotel, a recepção e o app do responsável · portal de testes ${VERSAO} · ${DIA}</div>

<div class="caixa"><h3>Como usar</h3><ul>
<li><b>Onde:</b> portal-dev.petjourney.health, ligado à API de desenvolvimento. O Financeiro ainda está em teste e só aparece ali; na produção ele está escondido (o fluxo 27 confere). A senha das contas de teste é <b>Teste@123</b>.</li>
<li><b>Ordem:</b> os fluxos seguem um dia da casa: preparar o Financeiro, o balcão com a Fubá (abrir o caixa, a conta, receber, Pix, crediário, fechar o caixa), o hotel, a gestão, os relatórios e, no fim, quem vê o quê. Faça na ordem, no mesmo dia: um fluxo usa o que o anterior deixou. Antes de cada um, leia o quadro amarelo "Antes de começar".</li>
<li><b>Como ler:</b> <span class="lado lado-p">Portal</span> é o portal web da casa, no computador; <span class="lado lado-a">App</span> é o app do responsável, no celular. O texto entre aspas azuis é o que está escrito na tela; depois da seta, o que deve aparecer. Valores e números de conta mudam: o que vale é a conta fechar. As datas dos exemplos são de 15/12/2026, o dia em que o guia foi escrito: no teste, valem as do dia.</li>
<li><b>Os quadros:</b> "Já se sabe" é um limite conhecido da API de desenvolvimento, que não precisa voltar como achado; "Não é bug" é um comportamento de propósito; "Só no celular" é o que o app só mostra no aparelho.</li>
<li><b>Além do passo a passo:</b> em cada tela nova, olhe também no tema escuro (menu da conta) e com a janela estreita, do tamanho de um tablet. Na API de desenvolvimento, cada gravação leva de 2 a 5 segundos: espere a tela responder antes do próximo clique.</li>
<li><b>Este guia foi escrito a partir das telas e dos testes de cada tarefa (02 e 03/12), sem uma passada nova do começo ao fim.</b> Se a tela disser outra coisa, é um achado. Para me devolver, diga o número do fluxo e do passo (por exemplo, "8.5"), o que fez e o que viu; um print ajuda.</li>
</ul></div>

<div class="caixa"><h3>Onde mora cada coisa</h3>
<table><tr><th style="width:14%">Destino</th><th style="width:30%">Quem vê</th><th>Abas</th></tr>${mapa.map(([d, q, a]) => `<tr><td><b>${d}</b></td><td>${q}</td><td>${a}</td></tr>`).join('')}</table>
<div class="sub" style="margin-top:1.2mm">A configuração do financeiro (maquininhas, chaves Pix, convênios, plano de contas e fechamento) abre pelo botão "Configurar o financeiro", em Financeiro › Caixa e banco.</div></div>

<div class="caixa"><h3>Contas</h3>
<table><tr><th style="width:36%">Conta</th><th style="width:10%">Onde</th><th>Quem é</th></tr>${contas.map(([c, o, p]) => `<tr><td><b>${c}</b></td><td>${o}</td><td>${tela(p)}</td></tr>`).join('')}</table></div>

<div class="caixa"><h3>Resultado</h3>
<table class="res"><tr><th></th><th>Fluxo</th><th>Onde</th><th>Resultado</th></tr>${linhas}</table></div>

<div class="quebra"></div>
${ordem.map(([f, etapa], i) => blocoDoFluxo(f, i + 1, etapa)).join('\n')}
</body></html>`

fs.writeFileSync(new URL('./guia.html', AQUI), html)
console.log('guia.html gerado:', ordem.length, 'fluxos,', ordem.reduce((s, [f]) => s + f.passos.length, 0), 'passos')
