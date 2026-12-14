# Sem flags de liga e desliga: o que muda nos fronts

API: commits `b28e0808` (sem flags), `72302b62` (correção da auditoria do 158d50af), `9e5b205e` (teste) e os da reauditoria (`9356fffd`, `24e7e430`, `bd5c0e97`, `9d746a25`) `c6b23e4c` e `c5df7307` (a regra única de conta viva no convite de DONO, no aceite e no trigger dos módulos), sobre o develop `93e9c164` (01/12/2026, worktree `sem-flags`; entram no develop quando o orquestrador fizer o push). Regra do Nicolas de 30/11/2026: **feature nasce ligada no código**. Env só para segredo e endereço de serviço externo; o que muda por ambiente usa `NODE_ENV`. Nada de `*_ENABLED` nem chave booleana em tabela para ligar coisa.

Contrato: `contrato/openapi.json` atualizado no mesmo commit. Gere os tipos de novo em cada front.

## Site (petjourney-web)

**Captcha próprio** no lugar do Turnstile. Guia completo: [captcha-proprio.md](captcha-proprio.md).

- Sai o widget da Cloudflare (`src/components/pedido-online/Captcha.tsx`, `src/lib/captcha.ts`).
- Entra `GET /public/captcha/desafio` + a prova de trabalho no navegador (Web Crypto) + o mesmo cabeçalho `X-Captcha-Token`.
- Rotas que pedem: `POST /public/estabelecimentos/:slug/agendamento/reservas`, `POST /public/estabelecimentos/:slug/agendamento/pedidos`, `POST /public/estabelecimentos/:slug/hotel/pedidos`; e, só sob enxurrada de 404, `GET /public/receitas/:codigo` e `GET /public/documentos/:codigo` (a verificação, `src/service/verificacao/verificacao-service.ts`).
- Um token por pedido; `VENCIDO`, `JA_USADO` e `SOLUCAO` pedem um desafio novo sem incomodar a pessoa.
- O `503 CAPTCHA_NAO_CONFIGURADO` saiu do contrato (antes, produção sem a chave respondia isso).
- Correção da auditoria (ALTO 1): o desafio sai com `?slug=` (o slug da rota) e fica preso à rede de quem pediu; o reason novo `ESCOPO` pede outro desafio. A dificuldade sobe para a rede que já pediu muitos desafios (até 100 mil; reauditoria de 01/12): resolva com SHA-256 síncrono em Web Workers, não com um `await crypto.subtle.digest` por número (o guia tem o código e os tempos medidos). O pedido de desafio não tem mais teto total.

## Portal do parceiro (petjourney-admin)

**Módulos sem passo manual** (card PJ-RT0Q8G):

- A Clínica e o Hotel **nascem ATIVOS, sem prazo e sem cobrança** pela categoria do cadastro, na aprovação do parceiro (CLINICA_VETERINARIA e VETERINARIO ligam a Clínica; HOTEL_CRECHE liga o Hotel), como a ONG desde 26/11. Categoria acrescentada depois da aprovação liga o módulo na hora.
- **O teste grátis de 30 dias saiu.** No `GET /parceiro/portal/modulos`:
  - `diasDeTesteGratis` saiu do corpo.
  - `ligarVira` só tem `RELIGAR` (o enum perdeu `TESTE_GRATIS`); `POST .../ligar` responde `acao: 'RELIGADO'` (sem `TESTE_GRATIS`).
  - Módulo das categorias: `podeSolicitar: false`, `podeLigar: false` (`bloqueioAoLigar: 'MODULO_JA_ATIVO'`, ou `MODULO_SEM_TESTE` sem a linha), `podeDesligar: false` (409 `MODULO_SEMPRE_LIGADO` se chamar). Some o "Ligar teste grátis" e o "Desligar" desses módulos.
  - Módulo **fora** das categorias (ex.: o Hotel para um pet shop): continua o "Pedir ao suporte" (`POST .../solicitar`, o admin decide). O `ligar` sem linha responde 409 `MODULO_FORA_DA_CATEGORIA` (antes era o teste grátis do elegível). Se o admin deu o módulo, o DONO ainda desliga e religa.
  - `elegiveis` agora quer dizer "os módulos que as categorias ligam".
  - Texto sugerido para o módulo das categorias: "Vem com a categoria do seu negócio. Para pausar, fale com o suporte."
- **Categoria nova pelo portal (auditoria, ALTO 2)**: com o parceiro APROVADO, o `PATCH /parceiro/portal/cadastro` que acrescenta CLINICA_VETERINARIA, VETERINARIO ou HOTEL_CRECHE responde 409 `PARCEIRO_CATEGORIA_PELO_SUPORTE` (com `categoria` e `modulo`) e nada é gravado, como a ONG (`ONG_CATEGORIA_PELO_SUPORTE`). Exceção: quem já tem aquele módulo num estado que a categoria não muda (ATIVO sem prazo, SUSPENSO pelo suporte ou DESLIGADO pelo suporte) recoloca a categoria. TESTE, ATIVO com prazo, SUSPENSO pelo vencimento e DESLIGADO pelo próprio DONO também dão 409 (reauditoria de 01/12, ALTO 2: a categoria transformaria esses estados em ATIVO sem prazo). Texto sugerido: "Para incluir esta categoria, fale com o suporte. A nossa equipe confere o negócio e libera o módulo." (a mensagem do erro já vem traduzida nos 6 idiomas).
- **Promover a DONO pede o aceite da pessoa (reauditoria de 01/12, MÉDIO 4; mudança de tela)**:
  - `PATCH /parceiro/portal/equipe/:usuarioId` com `{ "papel": "DONO" }` **não muda mais o papel**. Responde 200 com o papel de agora (OPERADOR) e `promocaoPendente: { conviteId, expiraEm }`: sai um convite de DONO preso à conta da pessoa, com o e-mail e o aviso de convite de sempre (`PARCEIRO_CONVITE_EQUIPE`, tipo que o app já conhece). Rebaixar (`{ "papel": "OPERADOR" }`) continua valendo na hora, com `promocaoPendente: null`.
  - Erros novos nessa rota (códigos que já existem no contrato): 409 `CONVITE_JA_PENDENTE` (já há uma promoção ou convite pendente para a pessoa), 429 `CONVITE_LIMITE_DIARIO` e `CONVITE_LIMITE_DESTINATARIO` (os tetos de convite valem), 404 `EQUIPE_MEMBRO_NAO_ENCONTRADO` (a conta está com exclusão agendada ou inativa).
  - **Tela da equipe (DONO)**: no lugar de "Promovido a DONO", mostrar "Aguardando a pessoa aceitar" no membro. O `GET /parceiro/portal/equipe` traz o convite em `convites`, com `papel: DONO` e `promocaoDe: <usuarioId do membro>` (null nos convites de entrada); o DONO cancela (`DELETE .../convites/:id`) ou reenvia (`POST .../convites/:id/reenviar`) como qualquer convite.
  - **Tela de convites da pessoa promovida**: `GET /parceiro/portal/equipe/meus-convites` traz o item com `promocao: true` e `aceitaPor: 'CAIXA'`. Os botões "Aceitar" e "Recusar" chamam `POST .../meus-convites/:conviteId/aceitar` (200 `{ parceiroId, papel: 'DONO', jaEraMembro: true }`) e `.../recusar` (204). Texto sugerido: "Você foi convidado(a) para ser DONO de {empresa}. Como DONO, você responde pela conta e pode gerir a equipe e o cadastro." O link do e-mail também aceita, só com a conta promovida (outra conta recebe 404 `CONVITE_NAO_ENCONTRADO`; a prévia traz `promocao: true`).
  - Ao aceitar, se a pessoa tem a identidade aprovada e a empresa já está aprovada com a categoria, a Clínica ou o Hotel ligam na hora (a mesma regra da aprovação da identidade de um DONO). O mesmo vale para quem entra na equipe por um convite de DONO.
- **PATCH do cadastro com as mesmas categorias** (MÉDIO 4, item b): as categorias que chegam iguais às gravadas não vão ao banco. Para o portal nada muda (o form pode continuar mandando o cadastro inteiro); um PATCH só com as categorias iguais responde o cadastro, como o PATCH vazio.
- **Parceiro aprovado antes da identidade (legado)**: a Clínica e o Hotel das categorias só ligam quando a identidade de um DONO for aprovada (auditoria, MÉDIO 4). Até lá, o `GET /parceiro/portal/modulos` mostra o módulo sem linha (ou o teste antigo, que segue até vencer). O portal pode levar o DONO à tela de identidade.
- **Tempo real** (`POST /eventos/ticket` e `GET /eventos`): o canal abre sempre, inclusive em produção (antes, 404 sem a flag). Quem já tem o cliente do SSE pronto pode ligar; o polling continua valendo.
- **Receita do parceiro** (leitura com IA pelo acesso temporário): vale sempre, inclusive em produção.
- **Anamnese por voz**: as rotas existem sempre; em produção o provedor de fala segue não configurado (503 `ESCUTA_INDISPONIVEL` com `reason` MOTOR_NAO_CONFIGURADO). O 404 `ESCUTA_DESLIGADA` saiu do contrato. Sem mudança de tela (a 07c não foi feita).
- **Receita de controlado (C1)**: segue fora do PDF como notificação oficial (sem a folha de controle especial), agora fixo no código. Nada muda na tela.
- **Salvar nos documentos** do app: os sensíveis (óbito, termos) seguem recusados (409 `DOCUMENTO_SENSIVEL_NAO_SALVAR`), fixo no código enquanto os Documentos do app forem públicos.

## CMS (petjourney-cms)

- **Configuração em tabela saiu**: `GET /admin/configuracao` e `PUT /admin/configuracao/:chave` não existem mais (404). Tirar a tela e o `src/services/configuracao-admin.service.ts` (e o teste de `fetch-client` que cita a rota). Os códigos `CONFIGURACAO_CHAVE_INVALIDA` e `CONFIGURACAO_VALOR_INVALIDO` saíram do contrato.
- **Aprovar parceiro exige sempre** (antes, só com as chaves ligadas): a identidade de um DONO aprovada (`PARCEIRO_IDENTIDADE_DO_DONO_PENDENTE`), o CNPJ da clínica e da farmácia (`PARCEIRO_CNPJ_OBRIGATORIO`), o CRMV declarado do veterinário autônomo (`PARCEIRO_CRMV_OBRIGATORIO`) e o CNPJ ativo na Receita (`PARCEIRO_CNPJ_INATIVO`; sem a situação, 409 `PARCEIRO_CNPJ_NAO_CONSULTADO`, de que o admin sai com o "CNPJ conferido à mão" e o motivo, `cnpjConferidoAMao`). O CMS precisa mostrar a lista `faltando` e a tela de identidade antes do próximo master da API.
- **Criar parceiro pelo CMS** (`POST /parceiro`): nasce **PENDENTE** (antes nascia APROVADO e pulava as exigências; auditoria, MÉDIO 6). Depois de criar, o admin aprova pelo `POST /parceiro/:id/auditoria/aprovar`, com a identidade do DONO e o CNPJ, como o autocadastro. A tela de criar precisa levar o admin à fila de aprovação.
- **Categoria nova num parceiro aprovado**: só o suporte acrescenta CLINICA_VETERINARIA, VETERINARIO e HOTEL_CRECHE (o portal recebe 409). O admin acrescenta pelo CMS e o trigger liga o módulo, se um DONO tiver a identidade aprovada.
- **Módulos**: a aprovação liga a Clínica e o Hotel das categorias sozinha. Na tela de módulos do parceiro, o "Ligar" do admin fica para módulo fora das categorias; Suspender continua (é a ação de segurança). Ligar a Clínica de um veterinário autônomo cria a ficha do DONO na aprovação (antes, só quando o admin ligava o módulo).
- **Outreach** (`GET /admin/outreach/config`): o formato não mudou, mas `warmupAuto` é sempre `false`, `envioHabilitado` sempre `true` e `breakerAtivo` é o da config operacional (padrão: **ligado**). O aviso "envio desligado por variável" e o texto da rampa podem sair. A pausa automática por bounce e complaint volta a valer por padrão; o switch da tela de ritmo continua desligando-a (`breakerAtivo` no banco).
- **Simulação** (`/dev/simulacao/*`): só fora de produção (por `NODE_ENV`), sem variável.

## App (petjourney-app)

- **Cupom**: `POST /tutor/cupons/:id/resgatar` responde sempre 410 `CUPOM_RESGATE_SELF_SERVICE_DESABILITADO` (o app já usa o `resgate-token`; a rota antiga fica só para build velha). O corpo (`canal`) não é mais lido. O aviso `CUPOM_RESGATADO` ao parceiro não é mais emitido (tipo aposentado; as notificações antigas continuam abrindo).
- **Espécie OUTRO**: sempre aceita; o código `PET_ESPECIE_INDISPONIVEL` (reason `ESPECIE_INDISPONIVEL`) saiu do contrato. O app pode tirar esse caso de `src/features/pet/outras-especies.ts`.
- **Leitura de receita**: `GET /leitura-receita/pendentes` traz `disponivel` só pelo plano e pelo limite do mês (não há mais flag). Os pendentes da receita do parceiro vêm sempre.
- **Carteira de vacina por foto**: o motivo `FLAG_DESLIGADA` saiu do `GET .../acesso` e do 503.
- **Resumo dos documentos**: o 503 `RESUMO_DOCUMENTOS_DESLIGADO` só tem `motivo` MOTOR_NAO_CONFIGURADO.
- **Ficha do app (LGPD, auditoria, MÉDIO 5)**: no lugar da flag, um dado. O vínculo grava a versão do texto de aceite que a pessoa aceitou, e a ficha só sincroniza no vínculo que aceitou o texto com a frase da D3 ("A clínica recebe também o cadastro do pet: nascimento, sexo, raça, castração, porte, pelagem e microchip.").
  - **Como a API sabe**: pelo `X-App-Version` que o app já manda em todo pedido (`services/api.ts`). O `POST /tutor/clinica/vinculos-propostos/:id/responder` vindo da versão **1.3.7 ou mais nova** grava o texto com o cadastro; versão anterior, sem cabeçalho ou fora da forma, o texto de antes (não sincroniza). Por que 1.3.7 e não 1.3.6: a frase entrou no develop do app em 30/11 (e582accf), depois da troca para 1.3.6 (28/11, ac125916), e um 1.3.6 compilado antes não tem a frase. **A próxima versão da loja precisa ser 1.3.7 ou mais** (se o 1.3.6 da loja já tiver o e582accf, a API baixa o mínimo para 1.3.6, uma constante).
  - **Vínculo antigo** (todos os de antes desta regra, o do pedido de horário aceito e o do app sem a frase): não sincroniza até a pessoa aceitar de novo. O `GET /tutor/clinica/clinicas` traz `aceiteDoCadastroPendente: true` no grupo (clínica, dono) que tem vínculo assim. O app mostra, em Minhas clínicas, um cartão com a frase da D3 e o botão "Permitir", e só o dono (`podeAlterarConsentimento`) chama `POST /tutor/clinica/clinicas/:parceiroId/aceite-do-cadastro` (sem corpo; 200 `{ vinculos }`, idempotente; família 403 `SOMENTE_LEITURA`; sem vínculo 404). Depois disso, a ficha chega.
  - O backfill da ficha respeita a mesma regra (só os vínculos que aceitaram o texto com o cadastro).
- **Notificações**: o motor roda sempre; a família com acesso ao pet sempre recebe.
- Nenhum tipo de notificação novo.

## Variáveis que podem sair do Railway (a API ignora)

`NOTIFICACAO_ENABLED`, `RECEITA_LEITURA_ENABLED`, `RECEITA_LEITURA_PARCEIRO_ENABLED`, `LEITURA_VACINA_ENABLED`, `RESUMO_DOCUMENTOS_ENABLED`, `FICHA_DO_APP_ENABLED`, `TEMPO_REAL_ENABLED`, `PET_ESPECIE_OUTRO_ENABLED`, `CUPOM_RESGATE_VALIDADO_ENABLED`, `COMISSAO_INDICACAO_ENABLED`, `COMISSAO_ANUAL_ENABLED`, `COMISSAO_CLAWBACK_ENABLED`, `COMISSAO_INFLUENCER_ENABLED`, `BONUS_CADASTRO_INFLUENCER_ENABLED`, `FAMILIA_JANELA_DELEGACAO_ENABLED`, `OUTREACH_SEND_ENABLED`, `OUTREACH_BREAKER_ENABLED`, `OUTREACH_RAMPA_PROGRESSIVA`, `OUTREACH_WARMUP_AUTO`, `OUTREACH_WARMUP_CAP_DIA`, `DEV_SIMULACAO_ENABLED`, `ENABLE_API_DOCS`, `PUBLIC_CAPTCHA_ENABLED`, `TURNSTILE_SECRET`, `PLAY_INTEGRITY_DEVICE_RECALL`, `LEITURA_RECEITA_EXTRATOR`, `LEITURA_VACINA_EXTRATOR`, `RESUMO_DOCUMENTOS_EXTRATOR`.

## Correção da auditoria do 158d50af (01/12/2026)

O que muda para os fronts está nas seções acima. Mais três notas:

- **Pausa automática do outreach (BAIXO 10)**: `breakerAtivo` só vem ligado por padrão quando a linha única de `OutreachConfiguracao` ainda não existe. Onde a linha já existe (produção, se alguém mexeu no ritmo pelo CMS), vale o que está gravado: nenhum dado de produção foi mudado. Não há teto de envio por conta: o teto é por campanha (`limiteDia`, `limiteHora`). Confira no CMS (tela de ritmo) antes do master.
- **Anamnese por voz (BAIXO 12)**: sem chave de liga e desliga, configurar o provedor de fala (a chave do serviço de transcrição no Railway) **liga a escuta para todas as clínicas**. Antes disso vêm o LIA (relatório de impacto, a base legal da gravação) e o contrato de operador com o provedor. Até lá, não configurar o provedor em produção (as rotas respondem 503 `ESCUTA_INDISPONIVEL`, `MOTOR_NAO_CONFIGURADO`).
- **Módulos pela categoria em produção (MÉDIO 4)**: o backfill (que saiu da migration `20261130230000_modulos_pela_categoria` e foi para a `20261130233000_modulos_pela_categoria_regra_final`, depois da troca da função pela regra final) liga a Clínica e o Hotel só de quem tem um DONO com a identidade aprovada, e nunca tira nada (o teste em andamento segue até vencer). Quem não cumpre ganha o módulo quando a identidade de um DONO for aprovada no CMS (o gatilho está no `IdentidadeAdminService`) ou quando passar de novo pelo aprovar. Para o Nicolas rodar **em produção antes do master**, só leitura (SQL editor do Supabase ou `railway run ... psql`, de preferência dentro de `BEGIN READ ONLY; ... ROLLBACK;`):

```sql
-- So leitura: quantos parceiros caem em cada caso do backfill da 20261130233000_modulos_pela_categoria_regra_final.
WITH cat AS (
  SELECT p.id, p."statusAuditoria"::text AS status, m.modulo,
         EXISTS (
           SELECT 1 FROM "ParceiroEquipe" e
           JOIN "Usuario" u ON u.id = e."usuarioId"
           JOIN "VerificacaoIdentidade" vi ON vi."usuarioId" = e."usuarioId" AND vi.status::text = 'APROVADA'
           WHERE e."parceiroId" = p.id AND e.papel::text = 'DONO' AND e.status::text = 'ACEITO' AND e.ativo
             AND u.ativo AND right(u.email, 19) <> '@petjourney.deleted'
         ) AS dono_com_identidade
  FROM "Parceiro" p
  CROSS JOIN LATERAL (VALUES
    ('CLINICA', ARRAY['CLINICA_VETERINARIA', 'VETERINARIO']),
    ('HOTEL', ARRAY['HOTEL_CRECHE'])
  ) AS m(modulo, cats)
  WHERE p."deletedAt" IS NULL
    AND (p.categoria::text = ANY (m.cats) OR p.categorias::text[] && m.cats)
)
SELECT c.modulo,
  CASE
    WHEN c.status <> 'APROVADO' THEN '0. nao aprovado: nada agora (liga no aprovar)'
    WHEN NOT c.dono_com_identidade THEN '1. aprovado sem DONO com identidade: nada muda agora (o TESTE segue ate vencer); liga quando a identidade de um DONO for aprovada'
    WHEN l.status IS NULL THEN '2. sem linha: ganha o modulo ATIVO sem prazo'
    WHEN l.status::text = 'ATIVO' AND l."ativoAte" IS NULL THEN '3. ja ATIVO sem prazo: nada muda'
    WHEN (l.status::text = 'SOLICITADO' AND l."recusadoPeloAdminEm" IS NULL)
      OR (l.status::text = 'REJEITADO' AND l."decididoPorId" IS NULL)
      OR l.status::text = 'TESTE'
      OR (l.status::text = 'ATIVO' AND l."ativoAte" IS NOT NULL)
      OR (l.status::text = 'DESLIGADO' AND l."desligadoPeloDonoEm" IS NOT NULL)
      OR (l.status::text = 'SUSPENSO' AND l."decididoPorId" IS NULL
          AND l.motivo = 'Prazo do módulo vencido: suspenso automaticamente.')
      THEN '4. vira ATIVO sem prazo (era ' || l.status::text || ')'
    ELSE '5. decisao do admin: fica como esta (' || l.status::text || ')'
  END AS caso,
  count(*) AS parceiros
FROM cat c
LEFT JOIN "ModuloDoParceiro" l ON l."parceiroId" = c.id AND l.modulo::text = c.modulo
GROUP BY 1, 2
ORDER BY 1, 2;
```

No dev (01/12), a mesma consulta deu CLINICA: 2 não aprovados, 11 aprovados sem DONO com identidade e 3 já ATIVOS; HOTEL: 5 não aprovados e 9 sem identidade. O dev recebeu, em 30/11, o backfill de antes desta correção (sem a regra da identidade), então lá há módulos ATIVOS de parceiros sem identidade. Ficaram como estão: a regra é não tirar acesso.

## Reauditoria de 01/12/2026 (commits do 3dacf79d em diante)

- **Recolocar a categoria (ALTO 2)**: a trava do portal conta como "já tem o módulo" só o estado que o trigger não muda (ATIVO sem prazo, SUSPENSO e DESLIGADO pelo suporte). A mesma regra vale para a ONG. Para o Nicolas rodar **em produção antes do master**, só leitura: os parceiros aprovados que têm a linha da Clínica ou do Hotel num estado que a categoria transformaria em ATIVO sem prazo, sem a categoria correspondente (são os que agora recebem 409 ao recolocar a categoria pelo portal).

```sql
-- So leitura (BEGIN READ ONLY; ... ROLLBACK;): linhas CLINICA ou HOTEL em TESTE, ATIVO com prazo, SUSPENSO pelo
-- vencimento ou DESLIGADO pelo DONO, de parceiro APROVADO e vivo SEM a categoria que liga o modulo.
SELECT l.modulo::text AS modulo,
  CASE
    WHEN l.status::text = 'TESTE' THEN 'TESTE'
    WHEN l.status::text = 'ATIVO' AND l."ativoAte" IS NOT NULL THEN 'ATIVO com prazo'
    WHEN l.status::text = 'SUSPENSO' AND l."decididoPorId" IS NULL
         AND l.motivo = 'Prazo do módulo vencido: suspenso automaticamente.' THEN 'SUSPENSO pelo vencimento'
    WHEN l.status::text = 'DESLIGADO' AND l."desligadoPeloDonoEm" IS NOT NULL THEN 'DESLIGADO pelo DONO'
  END AS estado,
  count(*) AS parceiros
FROM "ModuloDoParceiro" l
JOIN "Parceiro" p ON p.id = l."parceiroId"
CROSS JOIN LATERAL (SELECT CASE l.modulo::text
  WHEN 'CLINICA' THEN ARRAY['CLINICA_VETERINARIA', 'VETERINARIO']
  ELSE ARRAY['HOTEL_CRECHE'] END AS cats) c
WHERE l.modulo::text IN ('CLINICA', 'HOTEL')
  AND p."deletedAt" IS NULL AND p."statusAuditoria"::text = 'APROVADO'
  AND NOT (COALESCE(p.categoria::text = ANY (c.cats), false) OR COALESCE(p.categorias::text[] && c.cats, false))
  AND (l.status::text = 'TESTE'
    OR (l.status::text = 'ATIVO' AND l."ativoAte" IS NOT NULL)
    OR (l.status::text = 'SUSPENSO' AND l."decididoPorId" IS NULL
        AND l.motivo = 'Prazo do módulo vencido: suspenso automaticamente.')
    OR (l.status::text = 'DESLIGADO' AND l."desligadoPeloDonoEm" IS NOT NULL))
GROUP BY 1, 2
ORDER BY 1, 2;
```

No dev (01/12), a consulta deu 1 parceiro: a Clínica DESLIGADA pelo DONO, sem a categoria.
