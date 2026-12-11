# Ideias da reunião de 03/12/2026

As quatro ideias da reunião, explicadas para a equipe decidir: portal montado pelo jeito de atender,
app do responsável mais enxuto, pré-atendimento por link sem cadastro, e receita pelo financeiro no
lugar da indicação.

| Arquivo | Para quê |
|---|---|
| `Ideias-da-reuniao-03-12.pdf` | O documento para repassar (10 páginas A4) |
| `Ideias-da-reuniao-03-12.html` | **A fonte.** O PDF é gerado dela, nunca editado |

Fontes e ícones vêm de `../venda/` (Readex Pro em pesos fixos e os ícones Phosphor), e a faixa e a
logo da capa vêm de `../apresentacao/`.

Gerar o PDF (Edge sem janela):

```bash
msedge --headless=new --no-pdf-header-footer --allow-file-access-from-files \
  --print-to-pdf=Ideias-da-reuniao-03-12.pdf Ideias-da-reuniao-03-12.html
```

Depois, conferir que não há fonte Type 3 (precisa dar 0):

```bash
node -e "const b=require('fs').readFileSync('Ideias-da-reuniao-03-12.pdf','latin1');console.log((b.match(/\/Subtype\s*\/Type3/g)||[]).length)"
```

O que está nos quadros "Hoje" foi conferido em 03/12/2026 no portal (cadastro do parceiro, menu da
Clínica, programa de afiliados, pré-consulta, financeiro com Pix sem provedor) e no app (develop
em 1.3.7: telas do responsável, barra, Início, indicação).
