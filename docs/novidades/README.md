# Novidades

Resumos do que entrou no produto, para a equipe e para quem acompanha: uma página A4 para um
módulo em um dia, ou algumas páginas para um período inteiro (a daily). Cada linha sai dos commits do dia, em português escrito por extenso e sem termos de
código.

| Arquivo | Para quê |
|---|---|
| `Novidades-2026-12-01-a-15.pdf` | Portal, app, site e CMS de 01 a 15/12/2026, para a reunião quinzenal de 15/12 (6 páginas: resumo com a quinzena em datas, Financeiro, Hotel e regras do portal, app, site e CMS, o que vem) |
| `Novidades-2026-12-01-a-15.html` | **A fonte** do resumo de 01 a 15/12 |
| `Novidades-2026-11-14-a-30.pdf` | Portal, app e CMS de 14 a 30/11/2026, para a daily de 30/11 (5 páginas: resumo, portal, app, CMS e próximos passos) |
| `Novidades-2026-11-14-a-30.html` | **A fonte** do resumo de 14 a 30/11 |
| `Saude-publica-2026-11-17.pdf` | O que entrou na Saúde pública em 17/11/2026 (o dia em que o protótipo nasceu), pronto para enviar |
| `Saude-publica-2026-11-17.html` | **A fonte.** O PDF é gerado dela, nunca editado |
| `imagens/mapa-saude-publica.png` | Captura do mapa do painel da Saúde pública (protótipo), recortada pelo CSS |
| `phosphor/` | Só os ícones Phosphor que as folhas usam (de `@phosphor-icons/web`); ao usar um ícone novo, acrescente a regra dele no `phosphor.css` |
| `fontes/` | Readex Pro em pesos **fixos** (400 e 600), de `@fontsource/readex-pro` (OFL) |

Logo e faixa vêm de `../apresentacao/`. O molde é o da folha de venda (`../venda`): fonte em peso
fixo, nada de sombra desfocada nem fundo semitransparente, para o PDF abrir certo no iPhone.

## Regenerar o PDF

```powershell
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$dir  = "<caminho>\docs\novidades"

& $edge --headless=new --disable-gpu --no-pdf-header-footer --virtual-time-budget=5000 `
  --print-to-pdf="$dir\Saude-publica-2026-11-17.pdf" `
  "file:///$($dir -replace '\\','/')/Saude-publica-2026-11-17.html"
```

Cada folha tem 297 mm e corta o que passar: olhe se o rodapé de todas as páginas aparece inteiro
(a de Saúde pública sai em uma página só; a de 14 a 30/11, em cinco). Confira também que o PDF não tem `/Type3`:

```bash
node -e "const b=require('fs').readFileSync('Saude-publica-2026-11-17.pdf','latin1');console.log((b.match(/\/Subtype\s*\/Type3/g)||[]).length)"
```

Precisa dar 0.
