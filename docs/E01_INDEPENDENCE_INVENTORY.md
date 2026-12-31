# E01 — Inventário de dependências e plano de independência

SHA base auditado: `c36ca0c24c79d420c6beb09d5e3266fa366a662a`. Registro estático 31/12/2026. Não é implementação nem homologação. Nenhum pacote instalado e nenhum serviço acionado.

## Dependências npm

Lockfile íntegro segundo hash do manifesto original. 428 entradas de pacote (inclui opcionais de plataforma e desenvolvimento; não equivale ao SBOM histórico de 315 componentes). 37 dependências diretas. Licenças declaradas por entrada do lockfile, sem validação dos textos LICENSE/NOTICE ou das obrigações de distribuição; imagens Docker, dependências nativas e bibliotecas futuras precisam revisão própria.

| Licença declarada | Entradas |
|---|---:|
| 0BSD | 2 |
| Apache-2.0 AND LGPL-3.0-or-later AND MIT | 1 |
| Apache-2.0 AND LGPL-3.0-or-later | 3 |
| Apache-2.0 | 27 |
| BSD-2-Clause | 1 |
| BSD-3-Clause | 14 |
| BlueOak-1.0.0 | 1 |
| CC-BY-4.0 | 1 |
| ISC | 24 |
| LGPL-3.0-or-later | 10 |
| MIT AND ISC | 1 |
| MIT | 330 |
| MIT-0 | 1 |
| MPL-2.0 | 12 |

| Dependência direta | Versão travada | Licença declarada |
|---|---|---|
| @google/genai | 2.19.0 | Apache-2.0 |
| @playwright/test | 1.62.1 | Apache-2.0 |
| @tailwindcss/vite | 4.3.5 | MIT |
| @types/canvas-confetti | 1.9.0 | MIT |
| @types/express | 4.17.25 | MIT |
| @types/node | 22.20.1 | MIT |
| @types/nodemailer | 8.0.1 | MIT |
| @types/pg | 8.20.4 | MIT |
| @types/react | 19.2.18 | MIT |
| @types/react-dom | 19.2.4 | MIT |
| @types/ws | 8.18.1 | MIT |
| @vitejs/plugin-react | 5.0.4 | MIT |
| autoprefixer | 10.5.4 | MIT |
| canvas-confetti | 1.9.4 | ISC |
| clsx | 2.1.1 | MIT |
| dotenv | 17.4.2 | BSD-2-Clause |
| esbuild | 0.25.0 | MIT |
| express | 4.22.3 | MIT |
| express-async-errors | 3.1.1 | ISC |
| express-rate-limit | 8.7.6 | MIT |
| lucide-react | 0.546.0 | ISC |
| motion | 12.43.0 | MIT |
| nodemailer | 10.6.11 | MIT-0 |
| pg | 8.22.0 | MIT |
| pg-logical-replication | 2.5.0 | MIT |
| react | 19.2.8 | MIT |
| react-dom | 19.2.8 | MIT |
| react-router-dom | 7.18.8 | MIT |
| recharts | 3.10.1 | MIT |
| redis | 6.2.0 | MIT |
| sharp | 0.35.6 | Apache-2.0 |
| tailwind-merge | 3.6.0 | MIT |
| tailwindcss | 4.3.5 | MIT |
| tsx | 4.23.5 | MIT |
| typescript | 5.8.3 | Apache-2.0 |
| vite | 6.4.6 | MIT |
| ws | 8.23.4 | MIT |

O pacote @google/genai consta do lockfile; isso não prova uso em runtime nem autoriza Gemini. Localizar imports e chamadas no código completo, manter inativo no perfil independente e não remover sem regressão. Bibliotecas locais não são SaaS obrigatório. Avaliar licenças das imagens (Postgres, Redis, RustFS, Caddy, Mailpit e executor) separadamente; não substituir Redis/Valkey ou alterar imagens homologadas sem qualificação e autorização de custos.

## Inventário de limites de rede e perfil

| Componente | Evidência no candidato | Política proposta no perfil independente | Prova pendente |
|---|---|---|---|
| Postgres, Redis, RustFS | docker-compose.production.yml:4–75,154–175 | somente endpoints internos autorizados; não exigir SaaS | subir stack descartável, negar destinos externos e testar Auth/REST/Storage/Realtime |
| Executor | docker-compose.production.yml:96–97,211,282–287; server/functions/functionRuntime.ts:63–101 | executor local isolado, sem segredos externos | preservar gate executor; negar saída indevida, demonstrar execução legítima |
| SMTP | docker-compose.local.yml:87–88,153; production:182–183; server/config.ts:250,265 | Mailpit para testes; SMTP público adiado; não quebrar Auth | verificar cadastro, verificação/reset, falha fechada sem SMTP |
| FCM | server/platform/messagingEngine.ts:50–51,206 | bloquear envio por provider, inclusive campanha, manter adaptador legado | chamadas zero mesmo se configuração externa presente; E06 transporte próprio |
| SMS/Twilio | server/auth/smsService.ts:11–19; realAuth.ts:122–123; advancedPlatformEngine.ts:230,244 | bloquear envio/campanha e OTP externo | negativas sem rede e sem credenciais |
| IA | server/platform/advancedPlatformEngine.ts:219–224; docker-compose.production.yml:195 | bloquear configuração/execução externa no perfil; preservar FTS/embedding fornecido pelo cliente | IA indisponível sem egress; busca local positiva |
| Billing | server/config.ts:234,302; Compose production:199 | BILLING_PROVIDER=disabled, negar checkout/portal/webhook externo | planos/quotas locais funcionam, nenhum request Paddle |
| OAuth/SSO/SCIM/SIEM | server/auth/oauth.ts:78; routes/enterprise.ts:19–37,41–56; config.ts:239 | separar funções locais de adaptadores externos, não desabilitar RBAC local indiscriminadamente | negar integrações externas, preservar permissões locais; compatibilidade legada |
| PITR | server/routes/platformPitr.ts:5,32,48–52; Compose production:232 | Neon inativo; WAL/PITR próprio E02 | operação externa negada e backups locais positivos |
| Webhooks/alertas | server/webhooks/webhookEngine.ts:79,212; server/observability/alertWebhook.ts:38 | destinos locais explicitamente autorizados; manter SSRF, autenticação e escopo | testes de destino permitido/negado, sem chamar rede real |
| Telemetria | config.ts:204,350; server/observability/exporters.ts:5–16 | métricas/logs locais; OTLP externo inativo | Prometheus local e ausência de exportação externa |
| DNS/TLS/Hosting | deploy/Caddyfile:3–4,26–36 | TLS autoridade local em CI; DNS/ACME público apenas Fase 10 | testes locais, sem registrar domínio ou emitir certificado público |

## Contrato técnico proposto (não aplicado)

Introduzir um perfil explícito independente e preservar o perfil legado existente. Resolver política de saída por serviço com destinos internos autorizados; negar por padrão no perfil novo, nunca apenas esconder menu. Validar configuração na inicialização, bloquear no ponto comum antes de rede/efeito colateral, registrar recusa sem segredos; impedir que campanha imediata, worker de fila, retry ou credencial configurada contornem política. Não bloquear consultas de dados locais, storage, auth local ou executor. Não mudar contratos públicos legados sem teste de compatibilidade. Determinar flags concretas após inventário completo dos chamadores; nenhuma flag nova criada neste commit.

## Critérios de homologação E01

- Ambiente descartável com credenciais externas ausentes, e teste negativo com credenciais sintéticas e interceptor de rede; nenhum destino externo real. TestMode não substitui runtime real. Testar boot/health e fluxos de Auth, Database, REST, Storage, Realtime, Functions, Hosting e console em execução real. 
- Testar bloqueio de integrações adiadas pelo caminho direto e por worker/campanha/retry; testar destinos permitidos e negados, fail-closed e proteção SSRF. Não usar dados reais nem executar deploy.
- Registrar CPU/RAM/disco e tráfego em carga representativa de CI; limites de máquina física continuam pendentes Fase 10. Baseline p95 e orçamentos F09 preservados. 
- Reconciliar filtros de branch de CodeQL push, S3 (incluindo recuperação criptografada), executor e Production Gate. Nenhum gate reduzido; usar franquia gratuita confirmada antes de PR/execução. 
- Executar npm run release:manifest:verify, typecheck, test, build, browser e gates cumulativos no SHA resultante. Preservar logs/artefatos e limitações; não declarar E01 verde até evidência.

## Implementação inicial E01-G (não homologada)

BRISABASE_EXTERNAL_PROVIDER_PROFILE aceita somente legacy (default quando ausente) ou independent. O novo perfil bloqueia os seis grupos de provedores listados no módulo server/security/externalProviderPolicy.ts; configuração incompatível de billing é rejeitada. Os endpoints, leitura de históricos, cadastro de dispositivos e adaptadores legados continuam no código. Não é sandbox de rede: não autoriza ativar perfil em produção, e não cobre ainda todo egress, SSO/SIEM, webhooks, SMTP ou serviços locais/externos por URL. O teste focal usa dados sintéticos, intercepta fetch e não substitui execução real ou regressão. O workflow específico não altera nenhum gate F09 existente. O repositório foi confirmado público; uso de runner standard é gratuito segundo https://docs.github.com/en/actions/concepts/billing-and-usage; não foram verificadas configurações administrativas de cobrança/armazenamento. Nenhuma contratação, cache ou artefato adicional no novo workflow.

## E01-H — expansão da política opt-in

E01-G focal aprovado no run 53023780272 para o SHA anterior. E01-H acrescenta SSO enterprise, SCIM, SIEM, DNS enterprise, webhook de alertas e OTLP à política de adiamento. Bloqueios preservam administração local e não removem configuração histórica. Não iniciar o perfil independente sobre instalação com enforce_sso ativo: nenhuma política de acesso anterior foi afrouxada e o preflight de transição deve comprovar acesso administrativo local antes de ativação. Webhooks de aplicação, SMTP, egress para endpoints de serviços, cliente web, validação de recursos/licenças e testes reais continuam pendentes. Ainda não há homologação integral nem aprovação para implantação.

## E01-I — limite de SMTP e pausa temporária de webhooks

E01-H focal aprovado. O SMTP independente habilitado fica restrito à configuração mailpit:1025 sem autenticação/TLS para testes; não autoriza envio público. Webhooks de aplicação suspensos por padrão no perfil independente, preservando fila já existente, mas não gerando novas entregas durante a suspensão. O perfil legacy mantém entregas anteriores. A futura política de destinos locais deve preservar validação SSRF, autenticação e escopo; não confundir a restrição de configuração com firewall ou prova de egress. Testes reais Mailpit e boot sem credenciais externas continuam pendentes.

## E01-J — topologia e ativação

Restrição inicial aos nomes/portas do Compose conhecido; nenhum endpoint de infraestrutura remoto autorizado por esse perfil. Transição somente leitura falha fechada na presença de SSO obrigatório. Não é garantia de firewall ou DNS, nem suporta ainda topologias arbitrárias, réplica S3 independente ou MTA de produção; legado preservado. Novo job de inicialização local real sem credenciais de provedores verificadas, métricas pontuais de recursos e health. Testes de isolamento e regressão cumulativa permanecem pendentes.

## E01-K — qualificação de rede (pendente)

E01-J passou os dois jobs reais/focais. Nova sobreposição CI internal=true sem portas publicadas; os testes internos conservam local Postgres, Redis, RustFS, Mailpit e executor. Prova controlada de separação IPv4 para sentinela em outra bridge e teste SMTP/recovery real. Não afirmar isolamento global, DNS ou produção com base nesta prova. Nenhuma mudança em topologia legado, nem ativação em produção.

## E01-L — backup local e transição (pendente)

E01-K aprovado. Novo gate testa persistência criptografada após restart e restore real banco/storage/security no Compose interno. Usa somente a precondição de integração descartável existente para autorizar exercício destrutivo; fixture não é certificação de produção. Teste de política SSO obrigatória persistida exige recusa antes de ouvir HTTP. Não qualifica réplica externa, WAL/PITR local, recuperação de host, DNS/IPv6 ou produção. Nenhuma alteração de código legado nem promoção.

## E01-M — auditoria de lacunas dirigida

E01-L aprovado. 46 IDs tiveram fontes inspecionadas e lacunas delimitadas por evidência estática (328/411 com referências, 83 sem referência individual). Kotlin permanece preview, cache SDK é Map em memória, journal Realtime não equivale a sync offline completo; NoSQL usa mockApi; importadores específicos não demonstrados na árvore. Não contabilizar lacunas como funcionalidades implementadas. Novo job legacy-regression usa npm run test:ci em runner padrão, sem deploy/artefatos ou serviços contratados.

## E01-N — consolidação das referências, licenças e carga (pendente)

Todas as 411 linhas receberam referência estática; 83 novas avaliações não são funcionalidades prontas. E01-M policy e Compose verdes, regressão não chegou a executar por falha de download de action no runner. O novo gate reutiliza instalação do job policy e mantém SHA pins. Inventário de license/notice real (hash, arquivo e declaração) após npm ci, sem concluir conformidade; atenção especial a libvips LGPL, lightningcss MPL, caniuse-lite CC-BY e imagens/OS. Bloqueio de cadastro e verificação DNS de domínio Hosting em independent, preservando legado. Carga REST isolada e medições, sem produção, deploy ou contratação. Acesso administrativo, dados e F09 não promovidos.

## E01-O — revisão de evidências de licença

E01-N aprovado: 315 instalados/428 no lockfile; 113 não instalados, 22 sem arquivo top-level. Não são automaticamente pacotes sem licença. Busca delimitada de arquivos aninhados, hashes e indicação de truncamento; sem equivalência automática de licença de pacote pai. Inventário de seis imagens executadas, IDs/digests/label OCI e metadados de pacotes OS disponíveis; indisponibilidades explícitas. Ver [critério de aceite](E01_ACCEPTANCE.md). Revisar textos e obrigações antes de redistribuir, em especial libvips, lightningcss, caniuse-lite, Redis e componentes de imagem. Nenhum serviço novo ou troca de tecnologia autorizados neste lote.

## E01-P — evidência e ajuste de coleta

E01-O: 315 instalados, 22 sem arquivo top-level e 21 sem arquivo localizado pela busca delimitada. Falha de coleta Docker na primeira imagem por campo opcional Labels ausente, não conclusão sobre sua licença. Correção representa ausência explicitamente e valida identidade, sem suprimir falha de inspect. Revisão manual de notices e distribuição continua necessária. Nenhuma nova dependência.

## E01-S — decisão de licenciamento de cache (candidato)

Licença servidor Redis 7.4: RSALv2 ou SSPLv1 (https://redis.io/legal/licenses/; https://redis.io/blog/redis-adopts-dual-source-available-licensing/). Restrições sobre serviços de terceiros/obrigações de disponibilização de código exigem revisão; não declarar conformidade ou custo zero para oferta comercial. Cliente npm redis MIT é distinto. Valkey BSD (https://valkey.io/topics/introduction/), candidato 8.1.13-alpine em CI (https://hub.docker.com/r/valkey/valkey; https://github.com/valkey-io/valkey/releases). Testes reais antes de selecionar; Redis 7.4.5 preservado no legado e arquivos de dados 7.4+ não compatíveis diretamente (https://valkey.io/topics/migration/). Nenhuma migração nem substituição real. 21 pacotes ainda sem arquivo localizado, cinco imagens sem licença OCI no label; ausência de label não significa sem licença. Revisão de textos/atribuição/obrigações e sistema operacional permanece pré-requisito de distribuição.

## E01-S — revisão de fontes e decisão técnica

Valkey aprovado em ambiente descartável. Textos fonte consultados no GitHub nos refs exatos: [Valkey BSD](https://github.com/valkey-io/valkey/blob/8.1.13/COPYING), [Redis 7.4.5](https://github.com/redis/redis/blob/7.4.5/LICENSE.txt), [PostgreSQL](https://github.com/postgres/postgres/blob/REL_16_10/COPYRIGHT), [RustFS](https://github.com/rustfs/rustfs/blob/1.0.7/LICENSE), [Mailpit](https://github.com/axllent/mailpit/blob/v1.26.0/LICENSE), [esbuild 0.25.0](https://github.com/evanw/esbuild/blob/v0.25.0/LICENSE.md), [esbuild 0.28.1](https://github.com/evanw/esbuild/blob/v0.28.1/LICENSE.md), [node-redis](https://github.com/redis/node-redis/blob/redis%406.2.0/LICENSE), [Rollup](https://github.com/rollup/rollup/blob/v4.62.4/LICENSE.md), [Tailwind](https://github.com/tailwindlabs/tailwindcss/blob/v4.3.5/LICENSE), [Node](https://github.com/nodejs/node/blob/v22.24.0/LICENSE), [sharp-libvips packaging](https://github.com/lovell/sharp-libvips/blob/v1.3.5/LICENSE). Licenças de fonte não equivalem à prova integral de binários/imagens. Escolher Valkey para desenvolvimento independente, sem substituir Redis legado. Tratar 21 pacotes sem licença localizada no artefato instalado e notices/OS como pendência de distribuição, não isenção. Native libvips LGPL, MPL lightningcss e CC-BY caniuse-lite exigem revisão de obrigações; não liberar redistribuição. Dados e imagens existentes não migrados. E01 aceite técnico limitado a desenvolvimento, E02 branch separada.
