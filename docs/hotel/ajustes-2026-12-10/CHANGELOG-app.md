# Entradas do CHANGELOG do app (ajustes do hotel de 10/12)

O app pede uma entrada no `docs/CHANGELOG.md` a cada mudança de área, mas a pasta `docs/` do app
fica fora do git e não existe nesta máquina. As entradas dos commits destes ajustes ficam aqui, no
formato do app, para entrar no `docs/CHANGELOG.md` de quem tiver o arquivo.

---

### 2026-12-11 — hotel (responsável) — Reservas pelo estado, "O que falta" com comprovante pelo app e notícias com fotos, vídeo e ocorrências

Commit `c0f21763` (develop do app, sem push). Ajustes de 10/12, itens 11.2, 12.5 e 16.5/16.6; o lado
do responsável das specs B1 a B6.

- **O quê:**
  - **Reservas** (`reservas.tsx`): lê as duas listas da API (20 por página, até 5 páginas cada) e
    reparte pelo estado (`repartirReservas`).
    - Próximas: a confirmar, confirmada e no hotel.
    - Passadas: encerrada, cancelada, não compareceu e as que já passaram da saída, da que terminou
      por último (`terminouEm`). Antes, a cancelada de janeiro aparecia em Próximas.
    - Grupos por mês. Cada linha com foto e nome do pet, período curto ("26 a 28 de dez. · 2
      diárias"), hotel e acomodação, selo do estado e selos do que falta.
    - Cancelada e não compareceu esmaecidas. Puxar para atualizar, esqueleto, 429 e vazio que ensina.
  - **Detalhe da reserva** (`reserva.tsx`):
    - "O que falta" em destaque: o sinal explicado e cada documento com a situação e o botão do B1.
    - Depois, "A estadia", "Valores" (só para o dono), "Regras da casa" (só com a reserva de pé ou o
      pet no hotel) e "Falar com o hotel".
    - Abre sem cache (pela notificação ou com o app reaberto), achando a reserva na lista.
  - **Enviar comprovante, B1** (`reserva-comprovante.tsx`, tela nova):
    - Data, foto ou PDF e observação. Multipart com `Idempotency-Key` por tentativa e 60 s de espera.
    - Erros da spec no campo ou no rodapé.
    - "Ver o que enviei", "Cancelar o envio" e "Enviar de novo" com o motivo da casa.
    - Sem `exigencias` na resposta, a lista vem do `exigenciasPendentes`, sem botão.
  - **Notícias** (`hospedagem.tsx`, `NoticiasDaEstadia`, `FotosDaNoticia`):
    - Linha do tempo com miniaturas pela URL de 5 minutos, pedida quando a notícia aparece, só em
      memória e pedida de novo se a imagem falha. Foto grande com as outras para passar de lado.
    - Vídeo do B4 em `react-native-webview` (`PlayerDeVideo.web.tsx` no navegador).
    - Ocorrências do B5 com o selo "Grave" em pastel; com 404, nada aparece.
    - "Resumo da estadia" no alto quando encerrada, preferências recolhidas e título "Estadia no
      hotel".
  - **B6:** "Ver as notícias da estadia" e "Ver a reserva", pelos ids quando a API mandar ou pelo
    pet, hotel e datas até lá.
  - **Estadias** (`hospedagens.tsx`): abre sem `petId`, com todos os pets em paralelo, cartões e
    grupos "No hotel agora" e "Anteriores".
  - **Pedidos** (`pedidos.tsx`, `pedido.tsx`, `pedido-termos.tsx`): "Suas respostas" (B2) e "Termos
    aceitos" com "Ler" (B3), só quando as chaves vierem.
- **Por quê:** nos testes do guia, as fotos das notícias não tinham prévia (11.2), a ocorrência não
  aparecia nas notícias do responsável (12.5), a reserva e a estadia não se ligavam e a encerrada não
  ia para Passadas (16.5/16.6). O envio do comprovante pelo app vem da spec B1.
- **Padrão novo:** esqueleto próprio (`src/features/hotel/componentes/Esqueleto.tsx`), botão em
  carregando, avisos, estado novo no cache antes de soltar o botão e erro de campo no próprio campo.
- **Decisões:**
  - Passadas agrupadas pelo mês do fim.
  - "No hotel desde", igual ao selo.
  - O parâmetro `encerrada=1` da notificação não manda mais na tela: quem decide é o estado da estadia.
  - O "até quando" do sinal fica de fora: a API não manda o prazo.
- **Teste:** só no navegador (390×844, 360×740, en, ar), com a API de dev fora do ar. Leituras reais
  do qa-rafael guardadas antes da queda; o resto simulado com `page.route()`. Nada gravado na API.
  tsc, eslint dos arquivos e check:i18n ok.
- **Risco / pendente:**
  - As chaves e rotas novas da API (B1, B4, B5, B6, B2 e B3 no pedido) não foram vistas na API de
    verdade.
  - No aparelho: câmera, galeria e PDF, calendário nativo, gesto da foto, player no WebView.
- **Textos:** 171 chaves novas ou mudadas nos 6 idiomas (`hotelReserva`, `hotelComprovante`,
  `hotelEstadia`, `hotelNoticias`, `hotelPedido.{lista,detalhe,termos}`); `hotelEstadia.titulo` virou
  "Estadia no hotel". Ficaram sem uso nos catálogos (não apagadas):
  `hotelReserva.{entradaSaida,acompanhante,esperandoSinal,impedeEntrada,politica,aPagar,semDetalhe,semDetalheDica}`,
  `hotelReserva.status.*`, `hotelReserva.situacao.*`, `hotelReserva.lista.{titulo,vazioDica,verMais}`,
  `hotelEstadia.{lista.vazioDica,verFotoN}`, `hotelPedido.lista.vazioDica`.
- **Spec:** B1, B2, B3, B4, B5 e B6 em `docs/hotel/ajustes-2026-12-10/` (portal).
- **Arquivos-chave:**
  `app/screens/hotel/{reservas,reserva,reserva-comprovante,hospedagens,hospedagem,pedidos,pedido,pedido-termos}.tsx`,
  `src/features/hotel/{reserva,hooks,rota}.ts`, `src/features/hotel/componentes/`,
  `services/hotel/{comprovantes-do-responsavel,ocorrencias-do-hotel,respostas-e-termos-do-pedido}-service.ts`,
  `src/locales/*.json`, `app/_layout.tsx` (as duas telas novas).

---

### 2026-12-11 — serviços pet e hotel (responsável) — Serviços pet no lugar de Minhas clínicas, pedido de hospedagem com perguntas e termos da casa, Pedir horário redesenhado

Commit `f8fbd11c` (develop do app, sem push). Ajustes de 10/12, frente A1; specs B2 e B3.

- **O quê:**
  - **Serviços pet** (`minhas-clinicas.tsx`, a mesma rota): o atalho da home e o item do Menu viraram
    "Serviços pet", com `StorefrontIcon`.
    - Explicação no cabeçalho; números do topo só com o que existe.
    - Seções "Saúde" e "Hospedagem" ("Estadias" abre `/screens/hotel/hospedagens` sem petId); seção
      vazia some (`HOTEL_NO_APP` continua escondendo a Hospedagem).
    - "Tenho um código" é a entrada de uma casa nova; a lista se chama "Casas", com os selos "Clínica"
      e "Hotel".
    - Esqueleto na primeira leitura e `PuxarParaAtualizar` no lugar do `RefreshControl`.
  - **Casa** (`clinica.tsx`): Saúde, Hospedagem, Privacidade e Vínculo. Casa só de hotel sem Saúde e
    com os textos em "a casa"; casa só de clínica sem Hospedagem; esqueleto das ações até a casa dizer
    o que oferece.
  - **Quem vai** (`QuemVai.tsx`): cartão com foto, nome, espécie e porte; o porte que falta se escolhe
    no cartão e fica no cadastro do pet (com aviso); um pet só, com porte, vem marcado. A tela inteira
    do pedido de hospedagem foi reorganizada: datas em um cartão, acomodações e serviços em cartões,
    rodapé com o resumo e o "Sujeito à confirmação do hotel".
  - **Perguntas da casa (B2) e termos da casa (B3):** `questionario` e `termos` na leitura
    `reserva-online`; `respostas` e `termosAceitos` no pedido. `QUESTIONARIO_INCOMPLETO`,
    `RESPOSTA_INVALIDA`, `QUESTIONARIO_MUDOU`, `TERMOS_NAO_ACEITOS` e `TERMOS_MUDARAM` aparecem no
    campo, com aviso e rolagem. Sem as chaves na leitura, a tela fica como antes.
  - **Pedir horário** (`clinica/pedir.tsx`): faixa de dias com "Hoje" e "Amanhã", o mês quando muda e
    "Ver mais dias"; horários por período em grade de colunas iguais, com o profissional; escolha
    otimista com a reserva por trás (o último toque vale); horário ocupado avisa e relê; rodapé
    "Horário escolhido: ..." com o dia por extenso fora de hoje e amanhã.
- **Por quê:** o documento de 10/12 pediu clínica e hotel em um fluxo só, "Serviços pet", com a casa
  separando os serviços médicos da hospedagem (0.0); o cartão de "quem vai" melhor, com o pet único já
  escolhido (1.1); e o "Pedir horário" tinha datas e horários desorganizados, com carregando ao
  escolher o horário (0.0). B2 e B3 são as funcionalidades novas do mesmo documento.
- **Decisões:**
  - **Tipo da casa sem chamada a mais** (`src/features/servicos-pet/casas.ts`): a lista das casas não
    diz o módulo. O app junta os sinais que já tem (pedido de hospedagem pelo slug, reserva pelo nome,
    agendamento pelo id, remédio e pedido de horário pelo nome, leituras de "pedir" no cache). Sem
    sinal, a casa fica sem selo e é tratada como clínica, como antes.
  - **Contagem de reservas igual à lista de Reservas:** `useHotelDaPessoa` usa `useTodasAsReservas` e
    `repartirReservas` (os mesmos da lista): a mesma consulta e o mesmo cache, e a confirmada com a
    saída já passada não conta.
  - **Termos sem botão desligado:** sem o aceite, o enviar continua tocável; marca o campo, rola até
    ele e avisa, e o rodapé diz o motivo antes do toque. O botão só fica desligado enquanto faltam os
    pets, as datas ou a leitura da vaga, e o rodapé diz o que falta.
- **Teste:** tsc, eslint dos arquivos, `check:i18n` e `pj-audit`. No navegador (app-web) em 390×844 e
  360×740, o pedido de hospedagem também em en e ar, com a API de dev fora do ar: respostas reais da
  qa-rafael guardadas em 10/12 e as partes novas montadas a partir das specs, pelo `page.route()`.
  Não visto em aparelho.
- **Risco / pendente:**
  - B2 e B3 dependem da API.
  - Pedir ao Nicolas o módulo da casa em `ClinicaDoResponsavelDto` e o `slug` em `HotelDaReservaDto`
    (hoje "reservas nesta casa" compara pelo nome público).
  - Conferir no aparelho a folha dos termos, a rolagem até o campo e a data encolhendo em 360.
  - O resumo dos documentos em `ChavesDoConsentimento` ainda dizia "clínica" na casa só de hotel:
    resolvido no commit `73854d03` (prop `daCasa`).
- **Textos:** `servicosPet.*`, `hotelQuestionario.*`, `hotelTermos.*`,
  `hotelPedido.{porteDoPet,semPorte,porteDica,gravandoPorte,porteGravado,diarias,ondeAntes,ondeFalta,servicosDica,bomSaber,exigenciasDaCasa,vinculo,falta.*}`,
  `pedido.{dias.*,periodo.*,horarios.ocupado,horarios.diasAntes,falta.*,compartilhar.dica}` e
  `clinica.detalhe.hospedagemDica`, nos 6 idiomas. Passaram a dizer "Serviços pet":
  `resumoDocumentos.veterinarioDica`, `clinica.link.irParaClinicas`, `parceiroClinica.convite.folha`.
  Saíram: `clinica.minhas.{title,descricao,clinicas,horarios,remedios}`,
  `clinica.detalhe.comEstaClinica`, `nav.sidebar.myClinics`. Ficou sem uso (não apagada):
  `hotelPedido.exigencias`.
- **Arquivos-chave:** `app/screens/clinica/{minhas-clinicas,clinica,pedir}.tsx`,
  `app/screens/hotel/pedir.tsx`, `src/features/servicos-pet/`, `src/features/hotel/pedir/`,
  `services/hotel/questionario-e-termos-service.ts`, `services/hotel/pedidos-de-hospedagem-service.ts`,
  `app/(tabs)/tutor/home.tsx` e `app/screens/menu.tsx` (atalho e item), `src/locales/*.json`.

---

### 2026-12-11 — hotel (parceiro) — Diário com prévia das fotos e vídeo, pedido no esqueleto, perguntas e termos da casa, comprovante do responsável e detalhe da reserva organizado

Commit `4ec69dfb` (develop do app, sem push). Ajustes de 10/12, frente A3 (itens 11.2, 2.3, 2.6, 16.1,
8.1, 8.4, 8.5 e o padrão de resposta a uma ação); o lado da casa das specs B1 a B4.

- **O quê:**
  - **Diário** (`diario.tsx`, `diario-foto.tsx` nova): miniatura da foto pela URL de 5 minutos, pedida
    quando a linha aparece, guardada uns 4 minutos e pedida de novo se a imagem falha; tocar abre a
    foto grande. Com a chave `video` (B4): pôster com play e duração, selo "Sem som", "Preparando o
    vídeo" (relê a cada 5 s, até 24 vezes) e "Não deu para preparar o vídeo" com "Enviar de novo".
  - **Vídeo** (`diario-video.tsx` nova; `diario/PlayerDeVideo.tsx` em `react-native-webview`,
    `.web.tsx` no navegador): player, "Tirar o som" e "Apagar o vídeo", os dois com confirmação.
  - **Escrever no diário** (`diario-novo.tsx`): "Foto ou vídeo"; vídeo por "Gravar" ou "Da galeria"
    (MP4, MOV ou WebM, até 100 MB e 60 s, conferidos antes; sem a duração, o servidor confere),
    prévia, "Tirar o som" e envio com progresso depois do registro. Se o anexo falha, o texto fica
    gravado, com "Enviar de novo" e "Fechar sem".
  - **Boletim** (`boletim.tsx`): fotos do diário em grade de miniaturas escolhíveis, o limite de 3
    avisado e as outras esmaecidas; até 1 vídeo com `videoDisponivel`. **Boletins enviados**
    (`boletins.tsx`): miniaturas das fotos que foram.
  - **Pedidos** (`pedidos.tsx`, `pedido.tsx`, `reserva-online.tsx`): esqueleto na primeira leitura e
    ao trocar de aba; o pedido fica no esqueleto até o pedido, as sugestões e a estimativa voltarem, e
    Aceitar e Recusar só aparecem com tudo pronto.
  - **Perguntas e termos da casa, B2/B3** (`RespostasDoPedido.tsx`, `termos-versao.tsx` nova): no
    pedido e na reserva; "Ler esta versão" abre o texto aceito. Some sem as chaves. O bloco na estadia
    (`hospedagem.tsx`) entrou com o commit do dia a dia, que mexe no mesmo arquivo.
  - **Comprovante do responsável, B1** (`reserva.tsx`, `reserva-envio.tsx` nova): na documentação,
    "Enviado pelo responsável · Em análise", a prévia, "Recusar" e "Aceitar" lado a lado. Aceitar com
    a data informada e a referência opcional; recusar com motivo e mensagem (obrigatória em "Outro
    motivo"). A recusa fica como histórico na linha; 409 `ENVIO_JA_RESPONDIDO` relê a reserva e avisa.
  - **Detalhe da reserva** (`reserva.tsx`, `reservas/situacao.ts`), na ordem do balcão: o agora
    (estado em uma frase, quando entra ou sai, "O que falta" com o botão de cada coisa), a estadia com
    "Não compareceu?", perguntas e termos, documentação, orçamento com o sinal explicado e os
    pagamentos, quem pode buscar; rodapé fixo com a ação do momento.
  - **Pagamento** (`reserva-pagamento.tsx`, `QuantoPagaAgora.tsx`, `pagamento-agora.ts`): "Quanto está
    pagando agora" com o sinal explicado, atalhos ("O sinal", "Tudo o que falta", "Outro valor"),
    barra do total com o marco do sinal e o efeito antes de registrar; a API continua recebendo o
    acumulado. Formas em grade igual nas duas `FormaDoPagamento` (`GradeDeFormas.tsx`).
  - **Check-out** (`checkout.tsx`): esqueleto até tudo voltar; o peso registrado vira "Pesou 12,4 kg."
    com "Corrigir"; pertence devolvido muda na hora; pagamento da saída com "Pagar o saldo" e "Nada
    agora".
  - **Formulários** (comprovante, cancelar, quem pode buscar, envio): erro no campo que falta e
    rolagem até ele (`rolar-ate-o-campo.ts`). **Quem pode buscar** (`reserva-autorizados.tsx`): vazio
    que ensina e chama; telefone legível.
- **Por quê:** no teste de 10/12, as fotos do diário e do boletim não tinham prévia (11.2); o pedido
  mostrava "Onde vai ficar" vazio antes de carregar (2.3); o sinal não se entendia e as formas estavam
  desorganizadas (2.6); o check-out demorava sem esqueleto e o peso "não acontecia" (16.1); "Não
  compareceu" era difícil de achar (8.1); o comprovante sem data não dizia nada (8.4); os vazios
  estavam "simples demais" (8.5); e o detalhe estava "super bagunçado". Vídeo (B4), envio do
  responsável (B1) e perguntas e termos (B2/B3) são do mesmo documento.
- **Padrão novo:** `Esqueleto.tsx` (esqueleto e `Atualizando` do hotel do parceiro; o brilho para com
  "reduzir movimento"); `reservas/devolvida.ts` (a reserva devolvida pela API entra no cache antes de
  soltar o botão; sem ela, a tela relê antes); avisos de sucesso e de erro; erro de campo no próprio
  campo.
- **Decisões:**
  - Sinal e saldo sem botão na linha do "O que falta": o rodapé fixo já tem "Registrar pagamento".
  - "Recusar" e "Aceitar" lado a lado, com o mesmo peso.
  - "Não compareceu" sempre à vista, desligado até o fim do dia da entrada (a API recusa antes), como
    no portal.
  - "Ninguém na lista" em tom de atenção (rosa da paleta), não em vermelho de erro.
  - Valor à direita só até 16 caracteres; mais longo, desce para baixo do rótulo.
  - Vídeo e B1 a B3 só aparecem com as chaves novas na resposta: com a API de hoje, as telas ficam como
    antes.
- **Teste:** só no navegador (390×844, 360×740, en, ar), com a API de dev fora do ar (502). Leituras
  reais da portal-demo guardadas antes da queda, mais os campos das specs, servidos com `page.route()`.
  Nada gravado na API. tsc, eslint dos arquivos e check:i18n ok.
- **Risco / pendente:**
  - As chaves e rotas novas das specs B1 a B4 não foram vistas na API de verdade.
  - No aparelho: player no WebView, câmera e galeria do vídeo (duração do seletor), envio do vídeo com
    progresso, "Abrir o PDF" pelo navegador do sistema, datas e dinheiro no Hermes, e a fonte das abas
    de Pedidos (na web os rótulos cortam).
  - O modo "Dados simulados no hotel" (`services/parceiro/hotel/simulado.ts`) não editava quem pode
    buscar: resolvido no commit `7538a765`.
- **Textos:** 206 chaves novas ou mudadas nos 6 idiomas
  (`parceiroHotel.{diario,boletins,pedidos,reservaOnline,video,respostas,envio}`,
  `parceiroHotel.estadia.checkout`, `parceiroHotel.reserva.{detalhe,pagamento,orcamento,autorizados,comprovante}`);
  `parceiroHotel.reserva.comprovante.referencia` virou "Lote ou número do documento".
- **Spec:** B1, B2, B3 e B4 em `docs/hotel/ajustes-2026-12-10/` (portal).
- **Arquivos-chave:**
  `app/screens/parceiro/hotel/{diario,diario-novo,diario-foto,diario-video,boletim,boletins,pedidos,pedido,reserva-online,reserva,reserva-envio,reserva-pagamento,reserva-comprovante,reserva-autorizados,reserva-nao-compareceu,reserva-cancelar,reserva-motivo,checkout,termos-versao}.tsx`,
  `services/parceiro/hotel/{envios,video,questionario-e-termos}-service.ts`,
  `src/features/parceiro/hotel/{Esqueleto,GradeDeFormas,QuantoPagaAgora,RespostasDoPedido}.tsx`,
  `src/features/parceiro/hotel/{pagamento-agora,rolar-ate-o-campo,rota}.ts`,
  `src/features/parceiro/hotel/diario/`, `src/features/parceiro/hotel/reservas/{situacao,devolvida}.ts`,
  `reservas/MiniaturaDoEnvio.tsx`, as duas `FormaDoPagamento.tsx`, `src/locales/*.json`,
  `app/_layout.tsx` (as quatro telas novas).

### 2026-12-11 — hotel (parceiro) — Hóspedes em cartões, tarefas atrasadas pelo nome, "Feito" com reação clara e autorizações claras na ficha e no check-in

Commit `cdb57a8a` (develop do app, sem push). Ajustes de 10/12, frente A5 (itens 8.7, 0.0, 10.2, 10.5,
13.1, 8.5 e o padrão de resposta a uma ação, 1.1); o dia a dia da casa, com o portal (frente P3)
como referência.

- **O quê:**
  - **Hóspedes** (`hospedes.tsx`, `dia-a-dia/CartaoDoHospede.tsx`): cartão no desenho do
    `CartaoDoHospede.vue` do portal. Foto ou inicial, nome, adaptação em selo, "Remédio", espécie e
    acomodação; Chegou e Sai em duas colunas ("hoje, 12:00"), com "Saída prevista" em atenção quando
    passou. O que pede atenção com ícone e texto curto (ocorrência grave sem ligação, atrasadas pelo
    nome, boletim esperando, saída vencida), na ordem do portal. O cartão abre a estadia.
  - **Atrasadas** (`rotina-atrasadas.tsx`, nova): o cartão diz quais ("Atrasadas: Medicação 18:00,
    Passeio 16:00 e mais 1"), o remédio primeiro; "Ver" abre a tela das atrasadas, com "Feito" e "Não
    feito" ali mesmo, "Ver a rotina" e "Abrir a estadia". Quem só lê vê o recado de leitura.
  - **"Feito" com reação** (`rotina.tsx`, `rotina-tarefa.tsx`, `rotina/{comum,marcacao,hooks}.ts`):
    botão em carregamento, lista em "Atualizando", a tarefa muda de grupo com movimento curto (respeita
    "reduzir movimento") e o aviso diz qual foi ("Tarefa feita · Higiene 14:00 · Zeus"). O mesmo em
    desfazer, ronda, passagem do turno, ocorrência, ligação, gravidade, sem resposta, ajuste, proposta,
    baia, serviço, item, foto, preferência, rotina padrão e check-in.
  - **Proposta** (`rotina-proposta.tsx`): esqueleto até a leitura voltar e, sem sugestão, um vazio que
    explica o que a proposta olha. Esqueleto também no ajuste, na ligação, no check-in, na baia, no
    serviço, na passagem, nas ocorrências e na rotina padrão.
  - **Ficha da entrada** (`dia-a-dia/FichaDaEntrada.tsx`, em `hospedagem.tsx`): blocos com rótulo
    (peso e inspeção, alimentação, autorizações, contato de emergência, veterinário, observação). As
    autorizações em duas listas: Autorizado (sinal de certo em pastel positivo, com o limite do
    atendimento veterinário) e Não autorizado (traço neutro). Telefones legíveis.
  - **Check-in** (`checkin.tsx`, `dia-a-dia/SimOuNao.tsx`): cada autorização com Sim e Não; o limite
    do atendimento veterinário logo abaixo dele quando Sim; o que falta aparece no campo, com a tela
    rolando até ele.
  - **Vazios da estadia** (`dia-a-dia/VazioDaSecao.tsx`): remédios, cuidados, fotos, pertences,
    ocorrências, rotina do hóspede e proposta dizem o que é e chamam a ação.
  - **Perguntas e termos na estadia (B2/B3):** o bloco da frente A3 em `hospedagem.tsx` entrou aqui.
- **Por quê:** no teste de 10/12, o cartão do hóspede não dizia o que pedia atenção (8.7); "tarefas
  atrasadas" não dizia quais (0.0); "Feito" não tinha reação clara (10.2); a proposta abria sem
  carregando (10.5); as autorizações estavam "visualmente muito confusas" (13.1); os vazios estavam
  "simples demais" (8.5).
- **Padrão:** esqueleto na primeira leitura; botão em carregamento; aviso de sucesso com o que mudou e
  de erro com a frase da API; estado novo pela resposta da API ou relido antes do aviso
  (`relerOQueEstaAVista`, em `rotina/comum.ts`); erro de campo no campo.
- **Decisões:**
  - Na prancheta, o estado novo vem da releitura, porque as contagens e os grupos são calculados pela
    API; a tarefa devolvida só entra se a releitura falhar. Nas outras telas, a resposta entra na hora
    (`setQueryData`).
  - "Não autorizado" em traço neutro, sem alarme.
- **Teste:** só no navegador (390×844, 360×740, en, ar), com a API de dev fora do ar (502); respostas
  simuladas por `page.route()` a partir do contrato; nada gravado na API. Exercitados no simulado:
  "Feito" e "Não feito", a adaptação, a ocorrência leve e o check-in completo. tsc, eslint dos
  arquivos, check:i18n e pj-audit ok; o commit sozinho passa no tsc.
- **Risco / pendente:**
  - Sem exercício no navegador (só código, tsc e eslint): desfazer, ronda, passar o turno, ligação,
    gravidade, sem resposta, ajuste, aprovar a proposta, baia, serviço, item, foto, preferências e
    publicar ou desfazer a rotina padrão.
  - `inicio.tsx` e `area.tsx` ainda falavam em "tarefas atrasadas" sem dizer quais: resolvido no
    commit `e0de4548` (o `area.tsx` só mostra o número no selo e não precisou mudar).
  - No navegador, em árabe, o carrossel das ações do início (`AcoesDoDia`, o mesmo da clínica) não
    passa do segundo cartão: as setas e a rolagem não andam. Conferir no aparelho.
  - Em árabe, "R$" saía como "$R" no hotel do parceiro (`reais()` em `estadia/comum.ts`,
    bidirecionalidade do `Intl`): resolvido no commit `b8afd4ca`, também nas reservas.
  - `en`: `estadia.pagamento.autorizacao` e `reserva.forma.autorizacao` diziam "Authorisation" (a
    grafia britânica): resolvido no commit `e69e5966`.
- **Textos:** 75 chaves novas ou mudadas por idioma (76 no `en`), em
  `parceiroHotel.{hospedes,rotina,rotinaPadrao,ocorrencias,estadia}`; `estadia.checkin.autorizacoesDica`
  reescrita; 8 removidas por falta de uso (`estadia.{sim,nao,racaoPropria,racaoDaCasa,fotos.vazio}`,
  `hospedes.saida`, `ocorrencias.{vazioTexto,vazioTitulo}`).
- **Arquivos-chave:**
  `app/screens/parceiro/hotel/{hospedes,rotina,rotina-tarefa,rotina-hospede,rotina-proposta,rotina-ajuste,rotina-passagem,rotina-padrao,rotina-atrasadas,checkin,hospedagem,hospedagem-baia,hospedagem-foto,hospedagem-item,hospedagem-servico,ocorrencias,ocorrencia,ocorrencia-contato,ocorrencia-gravidade,ocorrencia-sem-resposta,preferencias}.tsx`,
  `src/features/parceiro/hotel/dia-a-dia/`, `src/features/parceiro/hotel/rotina/{comum,marcacao,hooks}.ts`,
  `rotina/pecas.tsx`, `src/locales/*.json`, `app/_layout.tsx` (a tela nova).

### 2026-12-11 — hotel (parceiro) — Reservas por dia, mapa com o filtro no alto e "Reservar aqui", um toque é um dia e serviços em linhas

Commit `2715a829` (develop do app, sem push). Ajustes de 10/12, frente A4 (itens 2.3, 0.0, 5.1, 7.5,
8.1 e o padrão de resposta a uma ação, 1.1), com o portal (frente P1) como referência.

- **O quê:**
  - **Reservas** (`reservas.tsx`, `reservas/{LinhaDaReserva.tsx,lista.ts,lista-hooks.ts}`): Próximas
    por dia da entrada ("Entrada antes de hoje", "Hoje", "Amanhã", os dias seguintes) com a contagem;
    Histórico por mês. Cada linha com hora, foto ou inicial, espécie e porte, acomodação, saída e
    diárias, valor e pago, selo do estado, "Sem sinal", documento e "pendente há X". "Mostrar as
    outras N"; filtro Todas, Pendente, Confirmada, Na casa, como no portal. Esqueleto na primeira
    leitura e ao trocar para o Histórico; ao trocar o filtro, a lista velha esmaece com a barra fina.
  - **Mapa** (`mapa.tsx`, `vender/{VagaNoMapa.tsx,mapa.ts,selos.tsx,carregando.tsx}`): período, porte e
    espécie no alto, com a frase do resultado. Corredores com "N servem de M", dois cartões por
    fileira, cada um com tipo, selo (Livre, Reservada, Ocupada, Higienização, Parada, Não serve com o
    motivo), quem está nela (abre a reserva) e "Reservar aqui" (abre a reserva nova com a vaga e o
    período). Vazio que ensina; ao trocar, "Atualizando o mapa…".
  - **Menu** (`menu.ts`): em Vender, Reservas antes do Mapa; no dia, Hóspedes antes da Rotina.
  - **Período** (`reservas/{CalendarioDoPeriodo.tsx,periodo.ts}`): calendário do mês na tela; na
    reserva, um toque já é um dia e o segundo marca a saída; na espera, um toque é uma noite, com o
    aviso; com o hóspede na casa, o toque só move a saída.
  - **Reserva nova e edição:** a escolha da vaga sempre diz por que está vazia ou por que a vaga do
    mapa não serve; serviços em linhas (`reservas/ServicosEmLinhas.tsx`) com o preço, o valor da linha,
    passos de 44 e a lixeira; recusa da API em um aviso com o motivo e um aviso só no rodapé; o bloqueio
    da simulação desliga Criar e Salvar.
  - **Espera:** os tipos que servem em botões de marcar; esqueleto na primeira leitura; ofertar e
    tirar com aviso e a lista atualizada pela resposta da API (`vender/hooks.ts`).
- **Por quê:** no teste de 10/12, a lista de reservas estava "feia e desorganizada" (2.3); trocar a
  vista ou o filtro não mostrava carregando, o mapa estava feio e as Reservas deviam vir antes (0.0);
  os serviços da reserva nova estavam com o layout quebrado (5.1); "Tipos que servem" pareciam campo
  de lista (7.5); a reserva de um dia pedia dois toques sem aviso e o erro da criação era pouco claro
  (8.1).
- **Padrão:** esqueleto na primeira leitura, botão em carregamento, aviso de sucesso e de erro; estado
  novo junto com o fim do carregamento; erro de campo no campo.
- **Decisões:** uma folha só para o filtro do mapa; "Pôr na lista de espera" no rodapé só quando
  nenhuma vaga serve; o bloqueio da simulação vem antes do erro da API no aviso do rodapé; a largura
  dos cartões medida na planta; em 360, o texto quebra em vez de reticências.
- **Teste:** só no navegador (390×844, 360×740, en, ar), com a API de dev fora do ar (502); respostas
  simuladas por `page.route()` a partir do contrato; nada gravado na API. tsc, eslint dos arquivos,
  check:i18n e pj-audit ok; o commit sozinho passa no tsc.
- **Risco / pendente:**
  - A reserva de um dia (08:00 a 12:00, 1 diária, `entradaData = saidaData`) e as recusas não foram
    vistas na API de verdade.
  - No aparelho: puxar para atualizar, teclado das horas, alvos de 44.
  - Sem uso nos catálogos (não apagadas): `reservas.verResultado`,
    `mapa.{faltaAnimal,filtroDica,ouAnimal,naoServe,trocarFiltro,para,livres,novaReserva,passo.*,dica.*}`
    e `reserva.nova.{antesDaVaga,jaHospedado,criada}`; peças sem uso fora do próprio arquivo:
    `PeriodoDaReserva` e `ServicosDaReserva` (`reservas/pecas.tsx`), `useMapaDaReserva` e
    `FiltroDoMapaNaTela` (`reservas/hooks.ts`).
  - O esqueleto de `vender/carregando.tsx` pode ser unificado com o `Esqueleto.tsx` da A3.
- **Textos:** 95 chaves novas ou mudadas por idioma (`parceiroHotel.reservas`, `.mapa`, `.espera`,
  `.reserva.nova.{periodo,vaga,bloqueio,servico}`, `.reserva.editar.erroSalvar`);
  `reservas.historicoVazio.texto` virou o do portal.
- **Arquivos-chave:**
  `app/screens/parceiro/hotel/{reservas,mapa,reserva-nova,reserva-editar,espera,espera-nova,espera-item}.tsx`,
  `src/features/parceiro/hotel/{menu.ts,vender/*,reservas/{lista,lista-hooks,periodo}.ts,reservas/{LinhaDaReserva,CalendarioDoPeriodo,ServicosEmLinhas}.tsx}`,
  `src/locales/*.json`.

### 2026-12-11 — hotel (parceiro) — A casa: estado novo junto com o fim do carregando, aviso em toda ação, serviço com nome próprio, questionário e termos da casa

Commit `9ebdf9c2` (develop do app, sem push). Ajustes de 10/12, frente A6 (item 1.1 e as funcionalidades
B2, B3 e B7): a configuração da casa no app do parceiro, com o portal (frente P4) como referência.

- **O quê:**
  - **Estado novo junto com o fim do carregando** (`casa/mudancas.ts`, `useMudarCasa` e `aplicarNaTela`
    em `casa/hooks.ts`): a resposta da API entra no cache da casa, a tela desenha, e só então o botão
    sai do carregando e o aviso aparece; a casa se relê depois. Vale em acomodações, corredores e
    tipos, tarifas, temporadas, serviços, exigências e política.
  - **Menu de ações** (`casa/acoes.tsx`): a ação corre no menu, com o carregando na linha; apagar
    confirma no próprio menu e "Cancelar" fecha; a linha bloqueada diz o porquê; o aviso sai depois
    que o menu fecha.
  - **Avisos** em toda ação, com o nome do que mudou ("Banho saiu de venda."), e o erro com a frase da
    API.
  - **Tipo do serviço** (`casa/escolha-do-servico.tsx`): cartões com o ícone de cada tipo; o que a casa
    já tem fica apagado com "A casa já tem". B7: com `nome` na lista da API, "Outro serviço (com nome)"
    com o campo "Nome do serviço" (2 a 60) e o nome nas listas; sem a chave, nada muda.
  - **Questionário do pedido** (telas novas `questionario`, `pergunta`, `questionario-previa`): lista
    com tipo, obrigatória e "Desligada" (até 20 ligadas); editar, subir, descer, desligar e apagar com
    confirmação; tipo em cartões, unidade, mínimo e máximo; erro no campo com rolagem; `PUT` da lista
    inteira com aviso; vazio com os exemplos do portal em um toque; prévia com o componente do pedido
    (A1).
  - **Termos da casa** (telas novas `termos`, `termos-previa`): versão em vigor (quando e por quem);
    chave do aceite que grava na hora; texto em campo de altura fixa com contador até 20.000; "Salvar e
    publicar" avisando que nasce a versão N+1; "Desfazer as mudanças"; versões anteriores (tela
    `termos-versao` da A3); "Como o responsável lê" com o rascunho; vazio com "Começar de um modelo".
  - **Rota que a API ainda não tem:** com 404, a entrada some nas builds da API de produção; nas da API
    de dev, aparece com "Acende quando a API chegar".
  - **Esqueleto** na primeira leitura de todas as telas da casa.
  - **Exigências:** a frase da linha vai até cinco linhas (em 360 cortava "aceita a lançada pelo ...").
  - **Árabe:** o "R$" da casa e do resumo do hotel não vira mais "$R"; tipo e tabela sem acomodação
    dizem "em nenhuma vaga ainda".
- **Por quê:** no teste de 10/12, o botão de Serviços levava 1 a 2 s para trocar de texto depois do
  carregando, nenhuma ação da casa tinha aviso, e não estava claro de onde vinham os tipos de serviço
  (1.1). O questionário (B2) e os termos (B3) passam para as mãos da casa, como no portal.
- **Padrão:** esqueleto na primeira leitura; botão em carregamento; aviso de sucesso e de erro; estado
  novo antes de soltar o botão; erro de campo no campo, com rolagem e vibração de aviso.
- **Decisões:** avisos que servem a qualquer nome de serviço ("{nome} saiu de venda."); "Cancelar" da
  confirmação fecha o menu; texto dos termos em altura fixa, e o rodapé some enquanto se escreve (com o
  campo crescendo, o cursor ia para baixo do teclado); a chave do aceite só funciona com uma versão
  publicada; Transporte com o alfinete de mapa e Passeio extra com o caminho (o registro de ícones não
  tem carro); B7 reconhecido pela chave `nome` nos itens.
- **Teste:** só no navegador (390×844 e 360×740 em pt; en e ar nas telas principais), com a API de dev
  fora do ar; respostas simuladas por `page.route()` a partir do contrato e das specs; nada gravado na
  API. tsc, eslint dos arquivos, check:i18n (15.314 chaves) e pj-audit ok; o commit sozinho passa no
  tsc.
- **Risco / pendente:**
  - As rotas do B2 (PJ-ATB8EB) e do B3 (PJ-7TH43K) e a chave `nome` do B7 (PJ-E5DF6B) não foram vistas
    na API real.
  - Sem exercício no navegador: editar e tirar de operação acomodação; ordem e apagar de corredores e
    tipos; criar, editar e apagar tarifa, temporada e exigência; editar serviço e voltar a vender;
    subir, descer, ligar e apagar pergunta; "Desfazer as mudanças".
  - No aparelho: o teclado com o campo de altura fixa dos termos, a vibração e a posição do aviso.
  - Em árabe, no navegador, a bolinha da chave (Switch) sai do trilho: é do react-native-web e vale
    para toda chave do app; no aparelho a chave é a do sistema (conferir).
- **Textos:** 175 chaves novas, 2 mudadas e 6 removidas por idioma, em `parceiroHotel.casa`.
- **Arquivos-chave:** `app/screens/parceiro/hotel/casa/*.tsx` (5 telas novas),
  `src/features/parceiro/hotel/casa/`,
  `services/parceiro/hotel/{questionario-da-casa-service,termos-da-casa-service,casa-service}.ts`,
  `src/locales/*.json`, `app/_layout.tsx` (as telas novas).

### 2026-12-11 — hotel e serviços pet — Acabamentos

Commits pequenos, no develop do app, sem push, achados ao conferir as frentes:

- `a2e5a0fb` — diário do parceiro: alto-falante riscado em "Tirar o som" e câmera de vídeo em
  "Gravar" (os ícones provisórios saíram); `SpeakerSlashIcon` e `VideoCameraIcon` em
  `components/home/icons.ts`.
- `73854d03` — Serviços pet: na casa só de hotel, o resumo dos documentos também diz "a casa"
  (`ChavesDoConsentimento` com `daCasa`; 2 chaves em `servicosPet.casa`).
- `b7a9bc2f` — detalhe da reserva do parceiro: a pendência de documento sem o nome do animal mostra só
  a exigência, nunca "Vermífugo de" com a frase cortada (`reserva.tsx`).
- `e0de4548` — início do hotel do parceiro (frente A5, item 0.0): o hóspede com tarefas atrasadas diz
  quais, com a mesma frase do cartão do hóspede (`fraseDasAtrasadas`, em `rotina/comum.ts`), e o
  toque abre a tela das atrasadas dele; sem a lista (atraso cortado ou erro), abre a Rotina; sem
  atrasadas, a estadia. Sem chave nova.
- `7538a765` — "Dados simulados no hotel": a reserva com hóspede novo guarda no aparelho quem pode
  buscar (a lista inteira, até 5, o documento com os 4 últimos caracteres) e a observação, sem mandar
  a edição à API; período, vaga e serviços recusam com o motivo (`simulado.ts`,
  `editarReservaSimulada`; `reservas-service.ts`). Conferido no navegador: salvar, o aviso, a volta
  ao detalhe com a pessoa e nenhum PATCH à API.
- `b8afd4ca` — árabe no hotel do parceiro: o `dinheiro` das reservas e o `reais` da estadia ganham a
  marca invisível do fim (LRM) que a casa já usa, e o "R$" não vira mais "$R" na lista e no detalhe
  das reservas, no pagamento, no check-out e na ficha da entrada; na casa, a marca passa a estar
  escrita como `‎`. Conferido no navegador na lista de reservas ("R$ 405.00"). O lado do
  responsável usa o `formatBRL`, que já sai certo.
- `e69e5966` — inglês americano (`en`): a autorização do cartão no pagamento da estadia e na forma de
  pagamento da reserva diz "Authorization" (era "Authorisation", a grafia do `en-GB`).
