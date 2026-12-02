# Financeiro da clínica pela API (dezembro de 2026)

Os cards de dezembro do Nevo (quadro `cmmpbhi66001o19l6mpicyodq`) do financeiro no nome do Luís:
55 do portal (Clínica) e 4 do app. Os 3 do hotel ficam de fora enquanto o hotel está pausado. Cada
card aponta um dos 7 guias de front anexados no Nevo (núcleo, integrações, contas a pagar, Pix e
recibo, repasse e conciliação, NFS-e, app). Feitos um por um, na ordem das dependências que o
Nicolas deixou no comentário de cada card, cada um testado contra a API de dev antes do próximo.

Conta de teste dos cards: `portal-demo@petjourney.test` (DONO da Clínica e Hotel Demo). Para a
visão da recepção, o membro `qa-vacina-enfermagem@petjourney.test` ganha o papel RECEPÇÃO só
durante o teste (e perde no fim). O hotel da conta demo está desligado (só consulta).

## Onde mora cada coisa (menu da Clínica)

| Destino | Seção | Quem vê | Abas |
|---|---|---|---|
| **Caixa** | Dia a dia | `caixa.operar` (recepção, financeiro, gestão, dono) | Contas, Meu caixa, A receber, Preços |
| **Financeiro** | Gestão | `financeiro.ler` (financeiro e dono) | Resumo, A pagar, Caixa e banco, Relatórios |
| **Repasses** | Gestão | `financeiro.ler`; "Meu repasse" com `repasse.proprio` | Fechamentos, Regras, Meu repasse |
| **Notas fiscais** | Gestão | `fiscal.emitir` | Notas, Configuração fiscal |

A configuração do financeiro (contas da clínica, maquininhas, convênios, chaves Pix, plano de contas)
mora numa tela própria, aberta pelo botão "Configurar" do Caixa e do Financeiro.

Rotas: o balcão em `/clinica/caixa/*` (a conta em `/clinica/caixa/conta/:id`), a gestão em
`/clinica/financeiro/*`. O protótipo de 18/11 (`src/features/financeiro`, dados ilustrativos)
continua só fora da produção e sai aos poucos, conforme a parte real de cada tela entra.

Código: serviços em `src/service/parceiro/financeiro-*.ts`, telas em `src/components/financeiro/`,
textos em `financeiro.*` nos 6 idiomas.

## Andamento

| # | Card | O quê | Estado |
|---|---|---|---|
| 1 | PJ-XDDWZM | Tabela de preços (criar, editar, desativar) | Feito, em teste |
| 2 | PJ-4ZN63A | Contas da clínica (gaveta, cofre, bancos) em Financeiro › Caixa e banco | Feito, em teste |
| 3 | PJ-MZFI6G | Maquininhas e taxas na Configuração do financeiro | Feito, em teste |
| 4 | PJ-2ZCBI8 | Caixa › Meu caixa: abrir e fechar com contagem cega | Feito, em teste |
| 5 | PJ-R0S6GP | Caixa › Contas: abrir a conta, lançar, mudar quantidade e tirar itens | Feito, em teste |
| 6 | PJ-EI7W7R | Receber na conta: dinheiro com troco, cartão, Pix, misto, sem cobrar duas vezes | Feito, em teste |
