# D53 — Catálogo de exames da API de dev com exames dos testes da API

Achado no teste do PJ-P5V8I0 (16/12/2026), no portal contra a API de dev.

## O que acontece

Em "Pedir exames", o catálogo da API de dev mostra exames com nomes como `test-e406-…`. Eles vêm do
teste de integração `src/documentos-clinicos/documentos-clinicos.integration.spec.ts` (linha 119,
`const PREFIX = \`test-e406-${Date.now()}\``), que grava no catálogo do banco de dev e não apaga
depois. Cada execução acrescenta mais exames.

O catálogo é o mesmo para todas as clínicas. As contas de teste e a demonstração para venda
(portal-demo) passam a ver esses nomes.

## Pedido

1. Apagar do banco de dev os exames do catálogo com o prefixo `test-` (e o que depender deles e
   também tiver sido criado pelos testes).
2. Fazer o teste de integração limpar o que cria (`afterAll`) ou rodar contra um banco próprio dos
   testes, para não voltar.

Não há nada a mudar nos fronts.
