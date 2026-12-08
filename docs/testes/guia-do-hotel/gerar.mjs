// Guia de testes do hotel (08/12/2026): o módulo de hotel no portal web da casa, no app do responsável e no
// link público do hotel. Cada fluxo foi rodado de verdade na API de dev e virou um JSON em ./fluxos (passos,
// prints e recortes). Os prints ficam em ./prints, fora do git.
// Uso: node gerar.mjs  ->  guia.html
// PDF: msedge --headless=new --no-pdf-header-footer --print-to-pdf=<saida.pdf> guia.html
import fs from 'node:fs'

const AQUI = new URL('./', import.meta.url)
const VERSAO = JSON.parse(fs.readFileSync(new URL('../../../package.json', AQUI), 'utf8')).version
const APP = process.env.APP_VERSAO ?? 'develop 9c9636c3 (1.3.8)'
const DIA = process.env.DIA_DO_PREPARO ?? '08/12'
const LADOS = { P: ['Portal', 'p'], A: ['App', 'a'], S: ['Link', 's'] }

/** A ordem de um dia do hotel: a casa, os pedidos, o balcão, a estadia do Thor e a gestão. */
const ETAPAS = [
  ['A casa', ['H01']],
  ['Pedidos', ['H02', 'H03', 'H04']],
  ['Reservas no balcão', ['H05', 'H06', 'H07', 'H08']],
  ['A estadia', ['H09', 'H10', 'H11', 'H12', 'H13', 'H16', 'H15', 'H14']],
  ['Gestão', ['H17', 'H18']],
]

/** Texto do JSON com "..." viram o texto da tela em azul. */
const tela = (t = '') =>
  String(t)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"([^"]{1,160})"/g, '<span class="q">"$1"</span>')

/** Largura e altura de um JPEG, lidas do cabeçalho. */
function medida(arquivo) {
  const buf = fs.readFileSync(new URL(`prints/${arquivo}.jpg`, AQUI))
  let i = 2
  while (i < buf.length) {
    if (buf[i] !== 0xff) {
      i++
      continue
    }
    const marca = buf[i + 1]
    if (marca >= 0xc0 && marca <= 0xc3) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)]
    i += 2 + buf.readUInt16BE(i + 2)
  }
  throw new Error(`sem medida: ${arquivo}`)
}

/** Recorte de um print: x, y, w, h em pixels do original; mm é a largura no papel. */
function corte(arq, { x = 0, y = 0, w, h } = {}, mm) {
  const [largura, altura] = medida(arq)
  const cw = Math.min(w ?? largura - x, largura - x)
  const ch = Math.min(h ?? altura - y, altura - y)
  const pc = (n) => ((n / cw) * 100).toFixed(3)
  return `<div class="corte" style="width:${mm}mm;height:${((mm * ch) / cw).toFixed(2)}mm"><img src="prints/${arq}.jpg" style="width:${pc(largura)}%;margin-left:-${pc(x)}%;margin-top:-${pc(y)}%"></div>`
}

/** A figura de um passo: o portal recortado no que importa, o app (e o link no celular) na tela do celular. */
function figura(p, n) {
  if (!p.print || !fs.existsSync(new URL(`prints/${p.print}.jpg`, AQUI))) return ''
  const r = p.recorte ?? null
  const [largura, altura] = medida(p.print)
  const w = r?.w ?? largura
  const h = r?.h ?? altura
  const celular = largura <= 500
  let mm
  if (celular) mm = 37
  else mm = w / h > 2.6 ? 116 : w / h > 1.5 ? 86 : w / h > 0.9 ? 66 : 52
  const lado = LADOS[p.lado] ?? LADOS.P
  return `<figure class="fig fig-${lado[1]}${celular ? ' fig-cel' : ''}"><figcaption><b>${n}</b> ${lado[0]}</figcaption>${corte(p.print, r ?? {}, mm)}</figure>`
}

const passo = (p) => {
  const lado = LADOS[p.lado] ?? LADOS.P
  return `<li><span class="lado lado-${lado[1]}">${lado[0]}</span>${tela(p.faz)}${p.ve ? ` <span class="ve">→ ${tela(p.ve)}</span>` : ''}</li>`
}

function blocoDoFluxo(f, numero, etapa) {
  const falhou = /^(FALHOU|PARCIAL)/.test(f.resultado ?? '')
  return `<section class="fluxo">
  <div class="cabeca"><div class="topo"><span class="num">${numero}</span><div class="tit"><h2>${tela(f.titulo)}</h2><div class="sub">${tela(f.sub)}</div></div><span class="marca">☐ Passou ☐ Falhou</span></div>
  <div class="meta"><span class="etapa">${etapa}</span> <b>Contas:</b> ${tela(f.contas)}</div>${f.antes ? `<div class="antes"><b>Antes de começar:</b> ${tela(f.antes)}</div>` : ''}</div>
  <ol>${f.passos.map(passo).join('')}</ol>
  <div class="figs">${f.passos.map((p, i) => figura(p, i + 1)).join('')}</div>
  ${f.naoConferido?.length ? `<div class="cel"><b>Só no celular:</b> ${f.naoConferido.map(tela).join('; ')}.</div>` : ''}
  ${f.obs ? `<div class="obs">${tela(f.obs)}</div>` : ''}
  ${falhou ? `<div class="bug"><b>No preparo de ${DIA}:</b> ${tela(f.resultado)}</div>` : ''}
</section>`
}

const fluxos = Object.fromEntries(
  fs
    .readdirSync(new URL('./fluxos/', AQUI))
    .filter((a) => a.endsWith('.json'))
    // Fluxo ainda sendo preparado (sem passos) fica de fora.
    .filter((a) => Array.isArray(JSON.parse(fs.readFileSync(new URL(`./fluxos/${a}`, AQUI), 'utf8')).passos))
    .map((a) => {
      const f = JSON.parse(fs.readFileSync(new URL(`./fluxos/${a}`, AQUI), 'utf8'))
      return [f.id, f]
    }),
)
const ordem = []
for (const [etapa, ids] of ETAPAS) for (const id of ids) if (fluxos[id]) ordem.push([fluxos[id], etapa])
for (const id of Object.keys(fluxos).sort()) if (!ordem.some(([f]) => f.id === id)) ordem.push([fluxos[id], 'Outros'])

/** Número do fluxo no guia, pelo id (o texto do JSON cita "o fluxo H09"; no PDF vira "o fluxo 11"). */
const numeroDe = Object.fromEntries(ordem.map(([f], i) => [f.id, i + 1]))
const comNumeros = (t) => (typeof t === 'string' ? t.replace(/\bH(\d{2})\b/g, (m) => (numeroDe[m] ? String(numeroDe[m]) : m)) : t)
for (const [f] of ordem) {
  for (const k of ['titulo', 'sub', 'contas', 'antes', 'obs', 'resultado']) f[k] = comNumeros(f[k])
  f.passos = f.passos.map((p) => ({ ...p, faz: comNumeros(p.faz), ve: comNumeros(p.ve) }))
  f.naoConferido = (f.naoConferido ?? []).map(comNumeros)
}

const contas = [
  ['portal-demo@petjourney.test', 'Portal', 'Dona da Clínica e Hotel Demo: faz tudo no hotel (balcão, rotina, valores, caixa).'],
  ['qa-vacina-enfermagem@petjourney.test', 'Portal', 'Da equipe da mesma casa (Enfermagem); no fluxo do cuidador, vira Cuidador e volta.'],
  ['qa-rafael@petjourney.test', 'App', 'Rafael Lima, responsável do Nino.'],
  ['qa-bruna@petjourney.test', 'App', 'Bruna Castro, responsável da Fubá. O teste grátis dela acaba em 09/12 às 17:25: depois, o app pede para escolher os pets; fique com a Fubá.'],
  ['luis.qa.tutor@petjourney.test', 'App', 'A sua conta: o Thor, que atravessa a estadia do check-in à saída.'],
  ['(sem conta)', 'Link', 'Quem ainda não tem o app: pede pelo link do hotel, no navegador do celular.'],
]

const css = `
@page { size: A4; margin: 10mm 11mm; }
* { box-sizing: border-box; }
body { font-family: "Segoe UI", system-ui, sans-serif; color: #1F2A2E; font-size: 9.2pt; line-height: 1.36; margin: 0; }
h1 { color: #2E5A4C; font-size: 19pt; margin: 0 0 .5mm; }
h2 { font-size: 11.5pt; margin: 0; }
h3 { color: #2E5A4C; font-size: 11pt; margin: 0 0 1.5mm; }
.sub1 { color: #5B6B70; margin-bottom: 3mm; }
.q { color: #2B5E9C; font-weight: 600; }
.caixa { border: 1px solid #DCE3E1; border-radius: 8px; padding: 3mm 4mm; margin-bottom: 3mm; break-inside: avoid; }
.caixa ul { margin: 0; padding-left: 4.5mm; } .caixa li { margin: .6mm 0; }
table { width: 100%; border-collapse: collapse; font-size: 8.7pt; }
th { background: #EEF2F1; text-align: left; padding: 1.2mm 1.8mm; }
td { border-top: 1px solid #E3E8E6; padding: .8mm 1.8mm; vertical-align: top; }
.res td:nth-child(n+3) { white-space: nowrap; width: 1%; }
.res { font-size: 8.2pt; } .res td { padding: .35mm 1.8mm; } .res th { padding: .8mm 1.8mm; }
.res .et td { background: #F5F8F7; color: #2E5A4C; font-weight: 700; font-size: 7.6pt; text-transform: uppercase; letter-spacing: .3px; }
.contas td { padding: .5mm 1.8mm; }
.fluxo { border: 1px solid #DCE3E1; border-radius: 8px; padding: 2.6mm 3.5mm 3mm; margin-bottom: 3.5mm; }
.topo, .meta { break-after: avoid; }
ol li { break-inside: avoid; }
.topo { display: flex; align-items: center; gap: 2.5mm; border-bottom: 1.5px solid #2E5A4C; padding-bottom: 1.5mm; margin-bottom: 1.5mm; }
.tit { flex: 1; } .sub { color: #5B6B70; font-size: 8.6pt; }
.num { width: 8mm; height: 8mm; border-radius: 50%; background: #2E5A4C; color: #fff; font-weight: 700; font-size: 10.5pt; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.marca { font-size: 8.4pt; color: #2E5A4C; white-space: nowrap; border: 1px solid #C9D6D2; border-radius: 5px; padding: .3mm 2mm; }
.meta { font-size: 8.5pt; color: #3D4B50; margin-bottom: 1.2mm; }
.antes { background: #FBF1DC; color: #4A3A12; border-radius: 5px; padding: 1.2mm 2.5mm; font-size: 8.4pt; margin-bottom: 1.8mm; }
.etapa { font-size: 7.4pt; font-weight: 700; color: #6A4A8C; background: #EEE6F6; border-radius: 3px; padding: .2mm 1.6mm; margin-right: 1mm; }
ol { margin: 0 0 2mm; padding-left: 4.6mm; } ol li { margin: 0 0 1mm; padding-left: .5mm; }
.ve { color: #2E6B47; }
.lado { display: inline-block; font-size: 7pt; font-weight: 700; text-transform: uppercase; letter-spacing: .3px; border-radius: 3px; padding: 0 1.4mm; margin-right: 1.5mm; vertical-align: 1px; }
.lado-p { background: #DCEBE6; color: #2E5A4C; } .lado-a { background: #DDE8F4; color: #2B5E9C; } .lado-s { background: #F6E7D8; color: #7A4A1E; }
.figs { display: flex; flex-wrap: wrap; gap: 2.5mm; align-items: flex-start; }
.fig { margin: 0; break-inside: avoid; }
.fig figcaption { font-size: 7.6pt; color: #3D4B50; margin-bottom: .6mm; }
.fig figcaption b { display: inline-flex; width: 4mm; height: 4mm; border-radius: 50%; background: #E5484D; color: #fff; font-size: 7pt; align-items: center; justify-content: center; margin-right: .8mm; }
.fig-cel .corte { border-radius: 9px; border-color: #B8C4C9; }
.corte { overflow: hidden; border-radius: 5px; border: 1px solid #CBD5D2; }
.corte img { display: block; }
.cel { background: #DDE8F4; color: #1F3F66; border-radius: 5px; padding: 1.2mm 2.5mm; font-size: 8.4pt; margin-top: 2mm; }
.obs { background: #F3F6F8; border-radius: 5px; padding: 1.2mm 2.5mm; font-size: 8.4pt; margin-top: 1.2mm; color: #3D4B50; }
.bug { background: #FBEAEA; border-radius: 5px; padding: 1.2mm 2.5mm; font-size: 8.4pt; margin-top: 1.2mm; }
.quebra { break-before: page; }
.cabeca { break-inside: avoid; break-after: avoid; }
`

const lados = (f) => new Set(f.passos.map((p) => p.lado))
let etapaAnterior = null
const linhas = ordem
  .map(([f, etapa], i) => {
    const l = lados(f)
    const cab = etapa !== etapaAnterior ? `<tr class="et"><td colspan="5">${etapa}</td></tr>` : ''
    etapaAnterior = etapa
    const app = l.has('A') || l.has('S') ? '☐ iOS ☐ Android' : '—'
    return `${cab}<tr><td><b>${i + 1}</b></td><td>${tela(f.titulo)}</td><td>${l.has('P') ? '☐ Web' : '—'}</td><td>${app}</td><td>☐ Passou ☐ Falhou</td></tr>`
  })
  .join('')

const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Guia de testes do hotel (${DIA})</title><style>${css}</style></head><body>
<h1>Guia de testes do hotel</h1>
<div class="sub1">O módulo de hotel inteiro: o portal da casa, o app do responsável e o link do hotel, rodado de verdade na API de dev em ${DIA} · portal ${VERSAO} (admin-dev) · app ${APP}</div>

<div class="caixa"><h3>Como usar</h3><ul>
<li>Os fluxos seguem um dia do hotel: a casa, os pedidos que chegam, as reservas do balcão, a estadia do Thor (do check-in à saída) e a gestão. Antes de cada fluxo, leia o quadro amarelo "Antes de começar": ele diz como os dados precisam estar. O preparo deixou tudo pronto para o fluxo 1.</li>
<li>As etiquetas dizem onde cada passo acontece: <span class="lado lado-p">Portal</span> é o portal web da casa (admin-dev, no computador), <span class="lado lado-a">App</span> é o app do responsável no celular e <span class="lado lado-s">Link</span> é a página pública do hotel aberta no navegador do celular. O texto entre aspas azuis é o que está escrito na tela; depois da seta, o que deve aparecer.</li>
<li>Os prints são do preparo: o número vermelho é o do passo, e a caixa vermelha mostra onde olhar. Os do app foram tirados com o app aberto no navegador, do tamanho de um celular. As datas dos prints são as do preparo; no teste, use as datas relativas do texto ("entrada hoje", "daqui a 11 dias").</li>
<li><b>App:</b> o hotel só aparece na versão de desenvolvimento (APK de dev ou TestFlight), que usa a API de dev. Na versão da loja ele continua escondido até você liberar (06/12).</li>
<li>Os fluxos da estadia usam o mesmo Thor, na ordem do guia, no mesmo dia. O push e o e-mail só existem no celular: no preparo, o aviso foi conferido no sino do app; o que ficou só para o celular está no quadro azul de cada fluxo.</li>
<li>A senha das contas é <b>Teste@123</b>. Na API de dev, cada gravação leva de 2 a 5 segundos: espere a tela responder antes do próximo clique.</li>
</ul></div>

<div class="caixa"><h3>Contas</h3>
<table class="contas"><tr><th style="width:36%">Conta</th><th style="width:9%">Onde</th><th>Quem é</th></tr>${contas.map(([c, o, p]) => `<tr><td><b>${c}</b></td><td>${o}</td><td>${p}</td></tr>`).join('')}</table></div>

<div class="caixa"><h3>Resultado</h3>
<table class="res"><tr><th></th><th>Fluxo</th><th>Portal</th><th>App</th><th>Resultado</th></tr>${linhas}</table></div>

<div class="quebra"></div>
${ordem.map(([f, etapa], i) => blocoDoFluxo(f, i + 1, etapa)).join('\n')}
</body></html>`

fs.writeFileSync(new URL('./guia.html', AQUI), html)
const nPrints = ordem.reduce((s, [f]) => s + f.passos.filter((p) => p.print).length, 0)
console.log('guia.html gerado:', ordem.length, 'fluxos,', ordem.reduce((s, [f]) => s + f.passos.length, 0), 'passos,', nPrints, 'prints')
