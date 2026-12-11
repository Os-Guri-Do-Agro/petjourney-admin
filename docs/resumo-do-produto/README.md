# Resumo do produto

O que o portal do parceiro e o app têm em 11/12/2026, em duas páginas A4, para a equipe e os
sócios. Tudo o que já foi construído entra. O selo de cada parte diz se ela está na versão de
produção (No ar), só no ambiente de teste (Em teste) ou se é protótipo com dados ilustrativos.

| Arquivo | Para quê |
|---|---|
| `Portal-e-app-hoje-2026-12-11.pdf` | A folha pronta para a apresentação (2 páginas A4) |
| `Portal-e-app-hoje-2026-12-11.html` | **A fonte.** O PDF é gerado dela, nunca editado |
| `phosphor/` | Só os ícones Phosphor que a folha usa (de `@phosphor-icons/web`, peso regular) |

As fontes vêm de `../venda/fontes/` (Readex Pro em pesos fixos). A faixa e a logo vêm de
`../apresentacao/`. O molde é o da folha de Novidades (`../novidades`).

## De onde saiu cada linha

Tudo foi conferido no código em 11/12/2026:

- **Portal.** Produção é a `origin/main` (0.10.0, de 01/12). Em teste é a `origin/develop`, que
  publica o portal-dev. O menu está em `src/navegacao/espacos.ts` e `rotas-dos-modulos.ts`, e o
  nome das telas em `src/service/uso/titulos-das-telas.ts`.
- **App.** A versão da loja é a `master` na 1.3.8 (06/12). O
  `src/features/em-teste/visibilidade.ts` do app esconde o Hotel e as Contas na clínica nas builds
  que usam a API de produção. Os ajustes do hotel de 10 e 11/12 são commits do `develop` do app que
  ainda não foram enviados.
- **O que falta.** Vem de `../hotel/ajustes-2026-12-10/PLANO.md` (os pedidos B1 a B8 para a API) e
  de `../financeiro/PLANO.md`.
- **Números.** No portal, as rotas de `src/pages` que abrem: 53 na `main` e 75 na `develop`. No app,
  os arquivos de rota em `app/` sem os `_layout`: 128 do responsável e 211 do parceiro, no
  `develop`. No app, cada passo de formulário é uma tela. No portal, gavetas e abas ficam dentro da
  mesma tela, por isso os números não se comparam.

Ficou sem conferir: se a 1.3.8 já foi aprovada nas lojas.

## Regenerar o PDF

```powershell
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$dir  = "<caminho>\docs\resumo-do-produto"

& $edge --headless=new --disable-gpu --no-pdf-header-footer --allow-file-access-from-files `
  --print-to-pdf="$dir\Portal-e-app-hoje-2026-12-11.pdf" `
  "file:///$($dir -replace '\\','/')/Portal-e-app-hoje-2026-12-11.html"
```

Cada folha tem 297 mm e corta o que passar. Confira se o rodapé das duas aparece ("1 de 2" e
"2 de 2"). Ao usar um ícone novo, acrescente a regra dele em `phosphor/phosphor.css`, copiada de
`node_modules/@phosphor-icons/web/src/regular/style.css`.

Confira também que o PDF não tem fonte Type 3:

```bash
node -e "const b=require('fs').readFileSync('Portal-e-app-hoje-2026-12-11.pdf','latin1');console.log((b.match(/\/Subtype\s*\/Type3/g)||[]).length)"
```

Precisa dar 0.
