# E01 — Registro de auditoria e evidências

Status: EM ANDAMENTO. Lote documental inicial; não homologado. Referência: dossiê 44 páginas, 31/12/2026, 411 IDs únicos, 30 módulos. Conferência de PR e seis workflows anteriores realizada. Nenhum teste novo de runtime. Matriz inicial preserva status de origem e lacuna individual explícita. Não tratar mapeamento como comprovação.

## Evidência histórica reconfirmada no GitHub em 31/12/2026

Fase 09 homologada tecnicamente em ambiente descartável (31/12/2026), candidato `1.0.1-beta.1`, SHA `c36ca0c24c79d420c6beb09d5e3266fa366a662a`, [PR #68 aberta e sem merge](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68), [aceite registrado](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68#issuecomment-8260844200). Main não promovida. Fases operacionais 10/11 adiadas; E01–E11 são o ciclo de evolução, não certificação de produção. Sem contratação, deploy, migração, tag, publicação ou merge sem autorização. Android primeiro.

| Gate | Run | Resultado |
|---|---|---|
| CI | [53005623963](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53005623963) | success |
| CodeQL PR | [53005623990](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53005623990) | success |
| CodeQL push | [53005615965](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53005615965) | success |
| S3 | [53005615958](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53005615958) | success |
| Executor | [53005616063](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53005616063) | success |
| Production Gate | [53005615929](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53005615929) | success |

Métricas do aceite anterior: 640 arquivos, SBOM 315 componentes, npm audit sem vulnerabilidades reportadas, dois SARIF sem resultados (542 artefatos cada); REST 600/600, concorrência 15, p95 690,2 ms (limite 2000 ms); carga mista 72/72, 12 rodadas, seis lanes, p95 abaixo de 5000 ms; 91 testes browser; upgrade 33→34 migrações com checksums e dados preservados, restore lógico separado; replay 12 conexões após restart e sem Redis; restore offline Hosting 8 objetos, 130039357 bytes, 1457 ms. Release candidata artefato 18346577967, SHA256 ac6f61ff7fc61ea30f920323cf27d0a8d94f6ac59859fcbd826e3ff8f19ae4cc, sete hashes internos conferidos no aceite. Esses artefatos não foram baixados novamente nesta atualização. Não implica SLA, HA, capacidade física, segurança absoluta, PITR, recuperação de host completo ou produção aprovada. Proteção efetiva da main e inventário de alertas ainda pendentes.

## Achados do dossiê (a reconfirmar no código; não são nova inspeção)

| Área | Referência inicial | Lacuna |
|---|---|---|
| NoSQL | src/pages/NoSqlDatabase.tsx | mockApi, backend JSONB real E03 |
| SDK | developer/sdk/generator.ts | previews, Kotlin E04 |
| Messaging | server/platform/messagingEngine.ts | transporte FCM, próprio E06 |
| Mail | server/auth/emailService.ts | cliente SMTP, MTA local não comprovado |
| Search/Analytics | server/platform/advancedPlatformEngine.ts | FTS/cosseno; vetores até 500 recentes; captura móvel não comprovada |
| Preview DB | server/platform/previewDatabaseEngine.ts | clone/TTL, branching produção não demonstrado |
| Quotas | server/billing/projectQuotas.ts | REST/Storage; DB aviso, demais limites E02 |
| PITR | server/routes/platformPitr.ts | Neon condicionado, WAL/PITR próprio planejado |
| Infra | server/infrastructure/autoscaler.ts | decisão de escala não prova HA real |
| Playground | developer/playground.ts | escopo e persistência a comprovar |
| Realtime | server/tests/realtime-replay.integration.test.ts | replay CDC não prova todas modalidades |

## Plano de auditoria consolidada

1. Por ID: arquivo/rota montada, schema/migração e persistência, UI/SDK, permissões, testes e resultado no SHA; registrar parcial/simulado/não identificado/pendente se não provado. Não criar funcionalidade duplicada.
2. Identificar mocks, stubs, chamadas externas, licenças e consumo; definir flags, egress, falha fechada, compatibilidade legada. Verificar perfil sem credenciais externas em ambiente descartável.
3. Consolidar correções E01, validar manifesto, typecheck, unit/integration/build/browser e gates pertinentes. Não alterar runtime até finalizar revisão documental e planejar alterações.
4. CI e CodeQL PR são disparados por PR com base Fase 09; CodeQL push, Production Gate, S3 e executor filtram branches hardening e não incluem evolution. S3 também condiciona recuperação criptografada a nomes de Fases 07–09. Reconciliar gatilhos/condição sem enfraquecer cobertura antes da homologação. Confirmar franquia gratuita antes de disparar novas rodadas; nenhuma ativação de cobrança.
5. Encerrar apenas com evidência por ID ou lacuna explícita, testes de independência e ausência de regressão no SHA, artefatos e limitações; E02 bloqueada até aceite. Proteção efetiva da main e inventário de alertas administrativos seguem pendentes.

## Lote E01-A — inspeção estática inicial (31/12/2026)

Código consultado diretamente no SHA base `c36ca0c24c79d420c6beb09d5e3266fa366a662a`, sem alteração nem execução de runtime. Onze arquivos conferidos; 24 IDs receberam evidência estática ou referência de teste localizado na matriz. Nenhum item recebeu homologação individual. As outras 387 linhas mantêm lacuna explícita. A evidência não substitui rota montada, persistência, UI/SDK e teste executado.

| ID | Classificação inicial | Evidência e lacuna |
|---|---|---|
| 01-16 | Parcial — estático | server/platform/previewDatabaseEngine.ts:126–155, 276–277: criação, TTL e persistência de preview; falta provar clonagem completa, isolamento, lifecycle e branching avançado. |
| 02-03 | Simulado na UI — estático | src/pages/NoSqlDatabase.tsx:27,57,67,90,132–154: UI chama mockApi para coleções e CRUD de documentos; backend real e persistência não comprovados. |
| 05-12 | Parcial — teste localizado | server/tests/realtime-replay.integration.test.ts:29–45: teste de replay/ACK de evento após restart; aceite histórico reporta 12 conexões; nova execução e modalidades adicionais pendentes. |
| 13-02 | Parcial — estático | server/platform/messagingEngine.ts:179–192,262: registro e seleção por scheduled_at; entrega e persistência após restart não reexecutadas. |
| 13-04 | Parcial — externo adiado | server/platform/messagingEngine.ts:50–51,206: depende de credencial FCM; não ativar, provar bloqueio no perfil independente. |
| 13-05 | Parcial — estático | server/platform/messagingEngine.ts:137: INSERT de dispositivo com escopo; contrato/rota/revogação e teste real pendentes. |
| 14-05 | Parcial — estático | server/auth/emailService.ts:1,26–27: Nodemailer e SMTP_HOST requerido; MTA local e testes de entrega pendentes. |
| 17-03 | Parcial — estático | server/platform/advancedPlatformEngine.ts:199: cálculo de funil a partir de analytics_events; captura móvel, rota/UI e teste de métricas pendentes. |
| 17-04 | Parcial — estático | server/platform/advancedPlatformEngine.ts:201: cálculo de coortes D1/D7/D30; captura móvel, contrato e teste pendentes. |
| 23-01 | Parcial — estático | server/platform/advancedPlatformEngine.ts:215: to_tsvector/plainto_tsquery/ts_rank; índices, rota/UI e testes de relevância pendentes. |
| 23-04 | Parcial — estático | server/platform/advancedPlatformEngine.ts:99,215: cosine e seleção limitada por MAX_VECTOR_SCAN_DOCUMENTS; teste de relevância e escala pendentes. |
| 23-05 | Parcial — estático | server/platform/advancedPlatformEngine.ts:215: combina FTS/cosseno em modo hybrid; contrato e relevância pendentes. |
| 23-08 | Pendente — implementação não comprovada | server/platform/advancedPlatformEngine.ts:215: varredura limitada e cosseno em código; pgvector nativo não demonstrado por este motor; revisar schema, índices e testes. |
| 25-08 | Preview — estático | developer/sdk/generator.ts:7,11,20: Kotlin classificado preview; SDK real, build, contrato e APK pendentes. |
| 25-09 | Preview — futuro | developer/sdk/generator.ts:7,11: Swift preview; não ativar iOS neste ciclo. |
| 25-10 | Preview — futuro | developer/sdk/generator.ts:7,11: Flutter preview; não tratar como SDK distribuído. |
| 25-11 | Preview — futuro | developer/sdk/generator.ts:7,11: Python preview; não tratar como SDK distribuído. |
| 25-12 | Preview — futuro | developer/sdk/generator.ts:7,11: React Native preview; não tratar como SDK distribuído. |
| 25-13 | Preview — futuro | developer/sdk/generator.ts:7,11: PHP preview; não tratar como SDK distribuído. |
| 25-14 | Preview — futuro | developer/sdk/generator.ts:7,11: Go/C# preview; não tratar como SDK distribuído. |
| 25-19 | Parcial — estático | developer/playground.ts:8: executa alguns serviços; API/Realtime retornam instrução/metadados; contratos, escopo e testes pendentes. |
| 28-09 | Parcial — externo condicionado | server/routes/platformPitr.ts:5,32,48–52: Neon provider e exigência de certificação antes de restore; WAL/PITR próprio não comprovado; manter inativo. |
| 29-16 | Parcial — estático / futuro | server/infrastructure/autoscaler.ts:7–13: políticas, decisões e marcação aplicada; não comprova provisionamento ou HA real; adiar. |
| 30-04 | Parcial — estático | server/billing/projectQuotas.ts:5–20: limites storage/API e aviso DB; validar enforcement e concorrência; demais recursos pendentes. |

Próximo lote: cruzar rotas montadas, migrações, contratos UI/SDK, mocks e integrações por módulo, avaliar licenças e orçamento de recursos; perfil independente e regressão continuam pendentes. Não iniciar E02.

## Lote E01-B — rotas, motores e persistência (31/12/2026)

Inspeção estática no SHA base `c36ca0c24c79d420c6beb09d5e3266fa366a662a`. 76 IDs adicionais com referências específicas e lacuna explícita; acumulado 100/411, restantes 311. Nenhum item homologado individualmente. Sem execução de runtime, chamadas a provedores, deploy ou alteração de workflows.

Montagem confirmada em server.ts:117–121 (REST, GraphQL, Storage e Functions), 169 (Realtime), 175 (Webhooks), 179–180 (Database/Auth), 230 (WebSocket). Modos reais e testMode não devem ser confundidos; Storage/Realtime dependem de habilitação. Foram consultados contratos estáticos database-phase2, auth-phase3, storage-realtime-webhooks-phase4 e functions-api-graphql-developer-phase5; isso não equivale à execução. As migrações 003, 004, 007, 013, 018, 019 e 020 fornecem referências de persistência; não foram aplicadas nesta sessão. Preservar todas as rotas legadas e serviços já homologados. A matriz conserva status PDF e evidencia o que ainda falta (UI/SDK, autorização, integração, resultados reais). OAuth/telefone FUTURO permanecem inativos no plano; nenhum provedor foi acionado.

| ID | Estado preliminar | Evidência e lacuna |
|---|---|---|
| 01-01 | Parcial — estático | server/db/postgres.ts:4,29,58,66–80: cliente pg, pool, consultas e transações; engine real montado server.ts:179. Nova execução e contrato por projeto pendentes. |
| 01-02 | Parcial — estático | server/routes/realDatabase.ts:82–90 e server/db/realProjectDatabase.ts:237–248: CRUD de tabela/colunas e DDL real; server/tests/database-phase2-contract.test.cjs:11–12 referencia TableSpreadsheet. Fluxo UI e teste real pendentes. |
| 01-03 | Parcial — estático | server/routes/realDatabase.ts:121,139–144 e server/db/realProjectDatabase.ts:420: execução, explain, cancelamento e consultas salvas; contrato UI em server/tests/database-phase2-contract.test.cjs:13. Teste real pendente. |
| 01-04 | Parcial — estático | server/routes/realDatabase.ts:145–147 e server/db/realProjectDatabase.ts:358–368: relações e FOREIGN KEY; teste de integridade/isolamento pendente. |
| 01-05 | Parcial — estático | server/routes/realDatabase.ts:148–150 e server/db/realProjectDatabase.ts:395: gerenciamento de índices; cobertura de constraints além da FK e teste pendentes. |
| 01-06 | Parcial — estático | server/routes/realDatabase.ts:164–170 e server/db/databasePhase2.ts:237–269: views e materialized views, refresh; UI e teste pendentes. |
| 01-07 | Parcial — estático | server/routes/realDatabase.ts:155–161 e server/db/realProjectDatabase.ts:569–588: funções e triggers; escopo e testes reais pendentes. |
| 01-08 | Parcial — estático | server/db/postgres.ts:66–80: BEGIN/COMMIT/ROLLBACK; atomicidade e transações expostas à aplicação ainda devem ser testadas. |
| 01-09 | Parcial — estático | server/routes/realDatabase.ts:91–92 e server/db/databasePhase2.ts:365–373: import/export CSV/JSON; validar limites, formatos e atomicidade. |
| 01-10 | Parcial — estático | server/routes/realDatabase.ts:151–153 e server/db/realProjectDatabase.ts:177,516–538: histórico e rollback de migration; upgrade histórico F09 não substitui testes individuais de rollback. |
| 01-11 | Parcial — estático | server/routes/realDatabase.ts:136 e server/db/migrations/013_sql_query_history.sql:1: rota e tabela de histórico; persistência/isolamento/UI pendentes. |
| 01-12 | Parcial — estático | server/routes/realDatabase.ts:137,139 e server/tests/database-phase2-contract.test.cjs:7–13: métricas/EXPLAIN e contrato estático p95; teste de desempenho pendente. |
| 01-14 | Parcial — estático | server/routes/realDatabase.ts:177 e server/db/databasePhase2.ts:360–361: catálogo pg_available_extensions; instalação/compatibilidade e interface não verificadas. |
| 03-01 | Parcial — estático | server/routes/realAuth.ts:97–99 e server.ts:180: signup/login reais montados fora de testMode; persistência e teste por escopo pendentes. |
| 03-02 | Parcial — estático | server/routes/realAuth.ts:112–114 e server/db/migrations/003_auth_runtime_persistence.sql:28: reset/change e tabela de tokens; testar entrega SMTP local, revogação e uso único. |
| 03-03 | Parcial — estático | server/routes/realAuth.ts:110–111 e server/db/migrations/003_auth_runtime_persistence.sql:23: verificação/reenvio e tabela de tokens; teste de entrega pendente. |
| 03-04 | Parcial — estático | server/routes/realAuth.ts:124–125 e server/db/migrations/018_auth_phase3.sql:3,14: login/conversão anônima, coluna e flag default false; teste de isolamento pendente. |
| 03-05 | Parcial — externo adiado | server/auth/oauth.ts:40,78 e server/routes/realAuth.ts:165,167: adaptador Google e rotas OAuth; dependência externa FUTURO, não ativar; validar bloqueio independente. |
| 03-06 | Parcial — externo adiado | server/auth/oauth.ts:46,78 e server/routes/realAuth.ts:165,167: adaptador GitHub e rotas OAuth; dependência externa FUTURO, não ativar; validar bloqueio independente. |
| 03-07 | Parcial — externo adiado | server/auth/oauth.ts:73,78 e server/routes/realAuth.ts:165,167: adaptador Apple e rotas OAuth; dependência externa FUTURO, não ativar; validar bloqueio independente. |
| 03-08 | Parcial — externo adiado | server/auth/oauth.ts:52,78 e server/routes/realAuth.ts:165,167: adaptador Microsoft e rotas OAuth; dependência externa FUTURO, não ativar; validar bloqueio independente. |
| 03-09 | Parcial — externo adiado | server/auth/oauth.ts:58,78 e server/routes/realAuth.ts:165,167: adaptador Discord e rotas OAuth; dependência externa FUTURO, não ativar; validar bloqueio independente. |
| 03-10 | Parcial — estático | server/routes/realAuth.ts:118–119 e server/db/migrations/018_auth_phase3.sql:11,40–55: magic link e códigos persistentes; entrega/consumo e sessão pendentes. |
| 03-11 | Parcial — estático | server/routes/realAuth.ts:120–121 e server/db/migrations/018_auth_phase3.sql:12,40–55: OTP e tabela; entrega local, expiração e uso único pendentes. |
| 03-12 | Parcial — estático | server/routes/realAuth.ts:128–133 e server/db/migrations/003_auth_runtime_persistence.sql:40–45: MFA e códigos de recuperação; contrato estático auth-phase3 localizado; teste real pendente. |
| 03-13 | Parcial — estático | server/routes/realAuth.ts:136–141 e server/db/migrations/018_auth_phase3.sql:15,57–71: WebAuthn/passkeys com persistência; teste físico e contrato Android pendentes. |
| 03-14 | Parcial — estático | server/routes/realAuth.ts:102–107,150–151 e server/db/migrations/003_auth_runtime_persistence.sql:9–15: sessões, refresh, logout/revogação; concorrência e persistência pendentes. |
| 03-15 | Parcial — estático | server/routes/realAuth.ts:105,164 e server/db/migrations/018_auth_phase3.sql:25–38: remoção/link OAuth e identidades; teste de vínculo/revogação sem externo pendente. |
| 03-16 | Parcial — estático | server/routes/realAuth.ts:148 e server/db/migrations/018_auth_phase3.sql:4: rota de autorização e coluna custom_claims; validar emissão e aplicação nas políticas. |
| 03-17 | Parcial — externo adiado | server/routes/realAuth.ts:122–123 e server/db/migrations/018_auth_phase3.sql:13: OTP telefone com flag default false; transporte e custo externos adiados. |
| 03-19 | Parcial — externo adiado | server/auth/oauth.ts:5,78 e server/routes/realAuth.ts:165,167: cinco adaptadores localizados; ampliação não comprovada; FUTURO, não ativar. |
| 04-01 | Parcial — estático | server/routes/realStorage.ts:101–104 e server/storage/realStorageEngine.ts:83: buckets e isPublic; storage_buckets em migration 004:1; validar isolamento e UI. |
| 04-03 | Parcial — estático | server/routes/realStorage.ts:106–107,177–178 e server/storage/realStorageEngine.ts:161,216: upload e stream; migration 004:8 registra objetos; teste real pendente. |
| 04-04 | Parcial — estático | server/routes/realStorage.ts:129–155 e server/db/migrations/019_storage_realtime_webhooks_phase4.sql:7–27: multipart persistente; testar retomada/restart. |
| 04-05 | Parcial — estático | server/routes/realStorage.ts:111,163,167,171–172: URLs assinadas e validação de token; escopo/expiração e teste pendentes. |
| 04-06 | Parcial — estático | server/routes/realStorage.ts:109–110,175–176 e server/db/migrations/004_storage_metadata_persistence.sql:18: versões/restore; teste de integridade pendente. |
| 04-07 | Parcial — estático | server/routes/realStorage.ts:109,111: verificação allowed em restauração e URL de upload; cobertura completa de permissões e negativos pendentes. |
| 04-08 | Parcial — estático | server/storage/realStorageEngine.ts:83 e server/routes/realStorage.ts:106: parâmetros fileSizeLimit/allowedMimeTypes e limite de corpo; testar enforcement e formatos. |
| 04-10 | Parcial — estático | server/routes/realStorage.ts:161 e server/storage/realStorageEngine.ts:412: execução de lifecycle; agendamento, persistência e expiração real pendentes. |
| 04-11 | Parcial — estático | server/routes/realStorage.ts:162 e server/storage/realStorageEngine.ts:410: endpoint e transformImage; confirmar opções de tamanho, formatos e teste. |
| 04-13 | Parcial — estático | server/routes/realStorage.ts:129–155 e server/storage/realStorageEngine.ts:293,353: upload de partes e conclusão; streaming nativo end-to-end e memória pendentes. |
| 05-01 | Parcial — estático | server/realtime/websocketServer.ts:1,29 e server.ts:230: WebSocket registrado com caminho real se habilitado; teste de conexão pendente. |
| 05-02 | Parcial — estático | server/realtime/postgresCdc.ts:70–86,107–109,134–145: fonte CDC, emissão e status degradado sem WAL saudável; testar integração e modos. |
| 05-03 | Parcial — estático | server/realtime/websocketServer.ts:149–153,237–253 e server/routes/realtime.ts:115: subscriptions; isolamento, filtros e teste pendentes. |
| 05-04 | Parcial — estático | server/realtime/websocketServer.ts:155–156,324–331 e server/realtime/realtimeEngine.ts:241–242: broadcast e métricas; teste e escopo pendentes. |
| 05-05 | Parcial — estático | server/realtime/websocketServer.ts:158–159,343 e server/routes/realtime.ts:180: presence; persistência distribuída e testes pendentes. |
| 05-07 | Parcial — estático | server/realtime/websocketServer.ts:245: validação de filtros de linha; semântica, autorização e teste pendentes. |
| 05-09 | Parcial — estático | server/realtime/realtimeTransport.ts:16–35: subscribe/publish Redis Pub/Sub e fallback single-instance; testar reconexão e multi-instância. |
| 05-10 | Parcial — estático | server/realtime/websocketServer.ts:46,63,93–94,253 e server/routes/realtime.ts:81: limite de conexões, tracking e subscriptions; testes de carga/revogação pendentes. |
| 05-11 | Parcial — estático | server/realtime/websocketServer.ts:124–126,329: rate limit distribuído em mensagens/broadcast e recuperação diferenciada; teste de concorrência e falha Redis pendente. |
| 07-03 | Parcial — estático | server/routes/functions.ts:205–213 e server/functions/persistentFunctionEngine.ts:213–226: variáveis e SQL persistente; escopo/execução pendentes. |
| 07-04 | Parcial — estático | server/routes/functions.ts:193–201 e server/functions/persistentFunctionEngine.ts:195: gerenciamento de segredos; migration 007:56; criptografia, isolamento e teste pendentes. |
| 07-05 | Parcial — estático | server/routes/functions.ts:166–170 e server/functions/persistentFunctionEngine.ts:174–188: versões/deploy; migration 007:27–42; somente testes descartáveis autorizados. |
| 07-06 | Parcial — estático | server/routes/functions.ts:174 e server/functions/persistentFunctionEngine.ts:189: rollback para versão; verificar consistência e recuperação. |
| 07-07 | Parcial — estático | server/routes/functions.ts:178 e server/functions/persistentFunctionEngine.ts:234: listagem de logs; migration 007:130; validar persistência, retenção e sigilo. |
| 07-08 | Parcial — estático | server/functions/persistentFunctionEngine.ts:23,127–128: limites declarados e validação de memória/timeout; enforcement real e carga pendentes. |
| 08-01 | Parcial — estático | server/routes/realRestApi.ts:14,134–171 e server.ts:117: REST montada fora de testMode; evidência histórica F09 600/600; novo teste por contrato pendente. |
| 08-02 | Parcial — estático | server/routes/graphql.ts:14,255–260 e server.ts:118: GraphQL montado em modo real; persistência/isolamento e execução pendentes. |
| 08-03 | Parcial — estático | server/routes/realRestApi.ts:138–171: endpoints GET/POST/PATCH/DELETE por tabela; validar CRUD e RLS. |
| 08-07 | Parcial — estático | server/routes/realRestApi.ts:42,82–108: relações e expansão com limite; contrato e teste de autorização pendentes. |
| 08-09 | Parcial — estático | server/routes/realRestApi.ts:14 e server/routes/graphql.ts:14: middleware rateLimit; teste distribuído e concorrência pendentes. |
| 08-10 | Parcial — estático | server/routes/graphqlManagement.ts:45–53 e server/db/migrations/020_functions_developer_platform_phase5.sql:2–16: gerenciamento e tabela de persisted queries; execução por hash e testes pendentes. |
| 09-01 | Parcial — estático | server/routes/webhooks.ts:12–15 e server/webhooks/webhookEngine.ts:114–126: CRUD e validação de destino; migration 019:29; testar persistência/escopo. |
| 09-04 | Parcial — estático | server/routes/realStorage.ts:102,161: emissão de eventos bucket.created/lifecycle por webhookEngine; cobertura de outros eventos Storage e testes pendentes. |
| 09-06 | Parcial — estático | server/webhooks/webhookEngine.ts:208: createHmac sha256 com timestamp e corpo; teste de assinatura e replay pendentes. |
| 09-07 | Parcial — estático | server/webhooks/webhookEngine.ts:185–190 e server/db/migrations/019_storage_realtime_webhooks_phase4.sql:70: seleção por next_attempt_at e recuperação de processamento; verificar retry/backoff em ambiente descartável. |
| 09-08 | Parcial — estático | server/routes/webhooks.ts:18 e server/db/migrations/019_storage_realtime_webhooks_phase4.sql:50–72: histórico e tabela/index; validar escopo, persistência e UI. |
| 09-09 | Parcial — estático | server/routes/webhooks.ts:19 e server/webhooks/webhookEngine.ts:173: replay manual; validar autorização/idempotência. |
| 09-10 | Parcial — estático | server/routes/webhooks.ts:16 e server/webhooks/webhookEngine.ts:138: rotação de segredo; validar efeito e isolamento. |
| 09-11 | Parcial — estático | server/webhooks/webhookEngine.ts:79,116,126,212: validação de URL em criação/alteração/envio; negativos e política de egress pendentes. |
| 10-01 | Parcial — estático | server/routes/functions.ts:217–226 e server/functions/persistentFunctionEngine.ts:280: CRUD cron; migration 007:82; testar agendamento e falha. |
| 10-02 | Parcial — estático | server/routes/functions.ts:230–236 e server/functions/persistentFunctionEngine.ts:302–305: filas e enqueue; migration 007:97–107; persistência/concorrência pendentes. |
| 10-03 | Parcial — estático | server/routes/functions.ts:235–240 e server/functions/persistentFunctionEngine.ts:305–310: jobs/listagem/retry; testar status e lease. |
| 10-04 | Parcial — estático | server/routes/functions.ts:240 e server/functions/persistentFunctionEngine.ts:54,310: retry e maxAttempts/attempts; política automática e testes pendentes. |
| 10-05 | Parcial — estático | server/functions/persistentFunctionEngine.ts:107: status dead_letter consultado; fluxo de transição e DLQ real pendentes. |
| 10-07 | Parcial — estático | server/functions/persistentFunctionEngine.ts:54,305: prioridade persistida no modelo e opção enqueue; ordem real de processamento e testes pendentes. |

Próximo lote: prosseguir pelos IDs restantes, cruzando interfaces e contratos, inventariar dependências/licenças/egress e perfil independente. Não iniciar E02 antes da homologação E01.

## Lote E01-C — Hosting, comunicação, Analytics, qualidade e configuração (31/12/2026)

Inspeção estática no SHA `c36ca0c24c79d420c6beb09d5e3266fa366a662a`. 88 IDs adicionais; acumulado 188/411, restantes 223. Nenhuma homologação individual. Rotas avançadas, Hosting e Messaging montadas em server.ts:104,115,130–132,188–190; migration 022 e contratos estáticos consultados. Não foram executados. Todos os itens FUTURO continuam adiados; classificação externa não significa que o bloqueio esteja implementado. Não executar deploy de Hosting, enviar mensagens, ativar IA, obter credenciais ou contratar.

### Dependências de execução a controlar na E01

- SMTP: server/config.ts:250,265: SMTP_ENABLED default true e SMTP_HOST/SMTP_FROM exigidos quando ativo; avaliar SMTP local ou desabilitado conforme fluxo, não quebrar Auth. server/auth/emailService.ts:36–37 realiza envio.
- SMS: server/auth/smsService.ts:11–19 depende de Twilio; server/platform/advancedPlatformEngine.ts:230,244 aceita canal sms e pode enviar imediatamente. Bloquear execução/campanha no perfil independente, sem remover adaptador.
- FCM: server/platform/messagingEngine.ts:50–51,206 e advancedPlatformEngine.ts:244; manter transporte externo inativo. E06 desenvolver próprio.
- IA: advancedPlatformEngine.ts:219–224 e advancedPlatform.ts:37–39,73–79 configuram e chamam provedores; não confundir allowlist de host com política de independência. Desabilitar execução no perfil e testar sem credenciais. Busca textual e vetorial local deve permanecer funcional.
- Billing: server/config.ts:235–237,305–314 possui configuração Paddle condicionada; manter cobrança desativada e comprovar que nenhum caminho inicia integração externa. 
- Hosting: deploy/Caddyfile:3–4,26–36 autoriza TLS; DNS/ACME público pertence à Fase 10. Testes com autoridade local apenas em ambiente descartável.

| ID | Estado preliminar | Evidência e lacuna |
|---|---|---|
| 11-01 | Parcial — estático | server/routes/hosting.ts:94–113 e server/platform/hostingEngine.ts:536: resolução pública de arquivos; montagem server.ts:132. Validar conteúdo, cache, escopo e regressão. |
| 11-02 | Parcial — estático | server/routes/hosting.ts:166–191 e server/platform/hostingEngine.ts:270,360–391: início, upload e finalização de artefato. Build de aplicação não demonstrado; não executar deploy. |
| 11-03 | Parcial — estático | server/routes/hosting.ts:206–209 e server/platform/hostingEngine.ts:463–500: cadastro/verificação/autorização de domínio; migration 021:6–25. DNS real adiado. |
| 11-04 | Parcial — estático | deploy/Caddyfile:3–4,26–36 e server/routes/hosting.ts:153: TLS sob demanda com autorização; certificado público e operação pendentes Fase 10. |
| 11-05 | Parcial — estático | server/routes/hosting.ts:165 e server/platform/hostingEngine.ts:267–281: consulta e incremento de versões persistidas; UI e retenção a validar. |
| 11-06 | Parcial — estático | server/routes/hosting.ts:192 e server/platform/hostingEngine.ts:422–450: ativação de versão e supersedência; testar reativação anterior e recuperação. |
| 11-07 | Parcial — estático | server/routes/hosting.ts:101,193 e server/platform/hostingEngine.ts:541–555: emissão e resolução de preview com ticket; validar validade/isolamento. |
| 11-08 | Parcial — estático | server/platform/hostingEngine.ts:85–116,521–522 e server/routes/hosting.ts:164: validação e resolução de redirects/rewrites; testes de comportamento e escopo pendentes. |
| 11-10 | Pendente — futuro | deploy/Caddyfile:11,20,36: proxy local localizado; CDN global não comprovada nesta inspeção; FUTURO, sem contratar. |
| 12-01 | Parcial — estático | server/storage/realStorageEngine.ts:9,410 e server/routes/realStorage.ts:162: Sharp e endpoint de transformação; confirmar parâmetros e limites com teste. |
| 04-12 | Parcial — estático | server/storage/realStorageEngine.ts:9,410: Sharp e transformação; comprovação individual dos quatro formatos e teste ainda pendentes. |
| 12-03 | Parcial — estático | server/storage/realStorageEngine.ts:9,410: motor de transformação localizado; validar formatos de saída e integridade. |
| 13-01 | Parcial — estático | server/platform/advancedPlatformEngine.ts:161–168,244 e server/platform/messagingEngine.ts:209–215: segmentos e seleção de audiência; entrega própria/escopo pendentes. |
| 13-03 | Parcial — estático | server/platform/advancedPlatformEngine.ts:227–230 e server/db/migrations/022_advanced_platform_phase7.sql:203–218: templates por canal e campanhas; integrar transporte próprio. |
| 13-06 | Parcial — estático | server/platform/messagingEngine.ts:209–215: seleção por userId/deviceIds; entrega independente, ACK e revogação pendentes. |
| 13-07 | Parcial — estático | server/platform/messagingEngine.ts:213–215: seleção por lista de usuários/plataforma/dispositivos; transporte próprio e carga pendentes. |
| 13-09 | Parcial — estático | server/platform/messagingEngine.ts:88–93,241–242: contadores persistidos de tentativa/entrega/falha; comprovar sem FCM e distinguir ACK. |
| 14-01 | Parcial — estático | server/platform/advancedPlatformEngine.ts:227–228 e server/db/migrations/022_advanced_platform_phase7.sql:203–218: templates email com assunto/corpo; server/routes/advancedPlatform.ts:82–83; renderização e SMTP local pendentes. |
| 14-02 | Parcial — estático | server/platform/advancedPlatformEngine.ts:229–230,244 e server/routes/advancedPlatform.ts:84–87: CRUD/envio de campanhas; SMTP local e idempotência pendentes. |
| 14-03 | Parcial — estático | server/platform/advancedPlatformEngine.ts:230 e server/db/migrations/022_advanced_platform_phase7.sql:241: scheduled_at e índice de fila; execução/restart pendentes. |
| 14-04 | Parcial — estático | server/platform/advancedPlatformEngine.ts:244 e server/routes/advancedPlatform.ts:86: seleção exige email_verified; confirmar fluxo de verificação e entrega em caixa local. |
| 14-06 | Parcial — estático | server/auth/emailService.ts:41,51 e server/routes/realAuth.ts:110–111: verificação e boas-vindas; SMTP local e teste pendentes. |
| 14-07 | Parcial — estático | server/auth/emailService.ts:46 e server/routes/realAuth.ts:112–113: reset; teste local e consumo único pendentes. |
| 14-08 | Parcial — estático | server/auth/emailService.ts:36–37,55: envio genérico e alerta; entrega local, limites e bounce pendentes. |
| 15-01 | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:230,244: canal sms e seleção de audiência; sem executar; custo de operadora adiado. |
| 15-02 | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:230 e server/db/migrations/022_advanced_platform_phase7.sql:241: agendamento por campanha inclui sms; transporte desativado no plano. |
| 15-03 | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:228: templates aceitam sms; não ativar envio. |
| 15-04 | Parcial — externo adiado | server/auth/smsService.ts:11–19: Twilio exige configuração externa; não contratar nem enviar. |
| 15-05 | Parcial — externo adiado | server/routes/realAuth.ts:122–123 e server/auth/smsService.ts:19: OTP por telefone; não chamar provedor. |
| 15-06 | Parcial — externo adiado | server/auth/smsService.ts:19: método sendOtp; validar bloqueio no perfil independente. |
| 15-07 | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:244 e server/auth/smsService.ts:12–16: envio genérico sms; operação externa adiada. |
| 15-08 | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:244: contadores agregado de campanha; relatórios avançados por entrega não demonstrados; FUTURO. |
| 16-01 | Parcial — estático | server/platform/advancedPlatformEngine.ts:161–168,179–183: segmentos e regras; integração ao canal in-app e teste Android pendentes. |
| 16-02 | Parcial — estático | server/platform/advancedPlatformEngine.ts:230,244 e server/routes/advancedPlatform.ts:84–86: campanhas e audiência; ligação com eventos Analytics/in-app não comprovada. |
| 17-01 | Parcial — estático | server/routes/advancedPlatform.ts:34 e server/platform/advancedPlatformEngine.ts:197, server/db/migrations/022_advanced_platform_phase7.sql:86–101: ingestão em lote e SQL; testar captura Android, privacidade e persistência. |
| 17-02 | Parcial — estático | server/platform/advancedPlatformEngine.ts:197–198: subject_id/session_id, contagens distintas; validar semântica e SDK. |
| 17-05 | Parcial — estático | server/platform/advancedPlatformEngine.ts:201 e server/routes/advancedPlatform.ts:59: coortes D1/D7/D30; reproduzir cálculo e janela temporal. |
| 17-06 | Parcial — estático | server/platform/advancedPlatformEngine.ts:198 e src/brisabase/services/advancedPlatformService.ts:9: agrupamento diário e cliente console; testar dados reais. |
| 17-07 | Parcial — estático | server/platform/advancedPlatformEngine.ts:161–168,197: segmentos e propriedades de usuário; integração de filtro Analytics e teste pendentes. |
| 17-08 | Parcial — estático | server/routes/advancedPlatform.ts:34,57 e server/platform/advancedPlatformEngine.ts:197–198: ingestão e consultas; streaming instantâneo não demonstrado. |
| 17-09 | Parcial — estático | server/routes/advancedPlatform.ts:34 e server/platform/advancedPlatformEngine.ts:197: endpoint genérico de eventos; captura automática Android não demonstrada. |
| 18-01 | Parcial — estático | server/platform/advancedPlatformEngine.ts:204 e server/routes/advancedPlatform.ts:35, server/db/migrations/022_advanced_platform_phase7.sql:103–122: ingestão do tipo crash e persistência; captura real Android e testes pendentes. |
| 18-02 | Parcial — estático | server/platform/advancedPlatformEngine.ts:204 e server/routes/advancedPlatform.ts:35, server/db/migrations/022_advanced_platform_phase7.sql:103–122: ingestão do tipo error e persistência; captura real Android e testes pendentes. |
| 18-03 | Parcial — estático | server/platform/advancedPlatformEngine.ts:204 e server/routes/advancedPlatform.ts:35, server/db/migrations/022_advanced_platform_phase7.sql:103–122: ingestão do tipo anr e persistência; captura real Android e testes pendentes. |
| 18-04 | Parcial — estático | server/platform/advancedPlatformEngine.ts:204 e server/db/migrations/022_advanced_platform_phase7.sql:114: stack persistida; recuperação no console, simbolicação e privacidade pendentes. |
| 18-05 | Parcial — estático | server/platform/advancedPlatformEngine.ts:205: usuários distintos por tipo e release; validar cardinalidade e privacidade. |
| 18-06 | Parcial — estático | server/platform/advancedPlatformEngine.ts:204–205 e server/db/migrations/022_advanced_platform_phase7.sql:115: duration_ms e agregação de desempenho; captura real e teste pendentes. |
| 18-07 | Parcial — estático | server/platform/advancedPlatformEngine.ts:205: percentile_cont(0.95) sobre durações; validar amostra e unidade. |
| 18-08 | Parcial — estático | server/platform/advancedPlatformEngine.ts:205 e src/brisabase/services/advancedPlatformService.ts:10: saúde agregada por release; integração ao artefato e teste pendentes. |
| 18-09 | Parcial — estático | server/routes/advancedPlatform.ts:35 e server/platform/advancedPlatformEngine.ts:204: ingestão aceita telemetria, não comprova SDK móvel automático. |
| 18-10 | Parcial — estático | server/platform/advancedPlatformEngine.ts:205: agrupamento por tipo, release e nome de desempenho; agrupamento inteligente por causa não demonstrado. |
| 19-01 | Parcial — estático | server/routes/advancedPlatform.ts:32 e server/platform/advancedPlatformEngine.ts:179–186: avaliação remota por API; consumo Android sem atualização pendente. |
| 19-02 | Parcial — estático | server/platform/advancedPlatformEngine.ts:171 e server/db/migrations/022_advanced_platform_phase7.sql:28: versão incrementada em alteração; histórico/rollback e teste pendentes. |
| 19-03 | Parcial — estático | server/platform/advancedPlatformEngine.ts:171,181–183: condições persistidas e avaliação de regras; validar precedência. |
| 19-04 | Parcial — estático | server/platform/advancedPlatformEngine.ts:161–168,181–185: segmentos usados em avaliação; isolamento e testes pendentes. |
| 19-05 | Parcial — estático | server/platform/advancedPlatformEngine.ts:174–185 e server/routes/advancedPlatform.ts:48–50: CRUD/eval de feature flags; teste real pendente. |
| 19-06 | Parcial — estático | server/platform/advancedPlatformEngine.ts:175,185 e server/db/migrations/022_advanced_platform_phase7.sql:43: rollout por basis points e bucket; estabilidade e amostragem pendentes. |
| 19-07 | Parcial — estático | server/platform/advancedPlatformEngine.ts:179–185: avaliação por subjectId/atributos; validar identidade e contrato Android. |
| 19-08 | Parcial — estático | server/platform/advancedPlatformEngine.ts:180 e server/db/migrations/022_advanced_platform_phase7.sql:34,52: consultas por project_id/environment_id; negativos entre ambientes pendentes. |
| 19-09 | Parcial — estático | server/routes/advancedPlatform.ts:32: avaliação disponível online; cache e fallback Android não demonstrados. |
| 19-10 | Parcial — estático | server/routes/advancedPlatform.ts:32,45–50: endpoints HTTP; atualização instantânea por Realtime não demonstrada. |
| 20-01 | Parcial — estático | server/routes/advancedPlatform.ts:53–54 e server/platform/advancedPlatformEngine.ts:190–191: cadastro/lista e tabela server/db/migrations/022_advanced_platform_phase7.sql:54; teste pendente. |
| 20-02 | Parcial — estático | server/platform/advancedPlatformEngine.ts:191: duas a vinte variantes; teste de validação e UI pendentes. |
| 20-03 | Parcial — estático | server/platform/advancedPlatformEngine.ts:191,193: pesos totalizando 10000 basis points e seleção por bucket; teste de distribuição pendente. |
| 20-04 | Parcial — estático | server/platform/advancedPlatformEngine.ts:193 e server/db/migrations/022_advanced_platform_phase7.sql:75–84: consulta/insert com conflito por sujeito; concorrência e estabilidade a testar. |
| 20-05 | Parcial — estático | server/platform/advancedPlatformEngine.ts:194 e server/routes/advancedPlatform.ts:56: métricas de conversão por variante; teste com dados e atribuição pendentes. |
| 20-06 | Parcial — estático | server/platform/advancedPlatformEngine.ts:192: aceita winnerVariant dentre variantes; seleção estatística automática não comprovada. |
| 20-07 | Parcial — estático | server/platform/advancedPlatformEngine.ts:192 e server/routes/advancedPlatform.ts:55: status paused/completed/cancelled; validar transições e UI. |
| 20-08 | Parcial — estático | server/platform/advancedPlatformEngine.ts:194: métricas de conversão; significância estatística avançada não demonstrada. |
| 21-01 | Parcial — estático | server/platform/advancedPlatformEngine.ts:208 e server/routes/advancedPlatform.ts:65, server/db/migrations/022_advanced_platform_phase7.sql:124–137: cadastro persistente de release; teste de escopo pendente. |
| 21-02 | Parcial — estático | server/platform/advancedPlatformEngine.ts:208: valida referência existente no Storage; upload/hash/assinatura do APK ainda não comprovados. |
| 21-03 | Parcial — estático | server/platform/advancedPlatformEngine.ts:207–208 e server/routes/advancedPlatform.ts:64–65: listagem/criação de releases; retenção e histórico UI pendentes. |
| 21-04 | Parcial — estático | server/platform/advancedPlatformEngine.ts:205: métricas por release; correlação com distribuição e teste pendentes. |
| 21-05 | Parcial — estático | server/platform/advancedPlatformEngine.ts:208: cadastro de platform e referência de artefato; instalação APK/AAB, assinatura e distribuição real pendentes. |
| 21-06 | Pendente — futuro | server/platform/advancedPlatformEngine.ts:208: platform genérico; distribuição iOS não demonstrada e adiada. |
| 23-02 | Parcial — estático | server/db/migrations/022_advanced_platform_phase7.sql:169: índice GIN de texto; execução e plano de consulta pendentes. |
| 23-03 | Parcial — estático | server/db/migrations/022_advanced_platform_phase7.sql:163 e server/platform/advancedPlatformEngine.ts:213: array DOUBLE PRECISION e upsert de embedding; dimensão/isolamento/relevância pendentes. |
| 23-06 | Parcial — estático | server/db/migrations/022_advanced_platform_phase7.sql:162 e server/platform/advancedPlatformEngine.ts:213: metadata JSONB em documentos; filtros e teste pendentes. |
| 23-07 | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:223 e server/routes/advancedPlatform.ts:39,79: RAG usa embedding e chat de provedores; manter geração desativada. |
| 23-09 | Parcial — estático | server/platform/advancedPlatformEngine.ts:215 e server/tests/advanced-platform-phase7-contract.test.cjs:26: varredura de até 500 documentos; busca em escala não comprovada. |
| 24-01 | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:221: chamada chat/completions compatível; escopo FUTURO, sem chamadas; comprovar bloqueio independente. |
| 24-02 | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:218–220: CRUD de provedores com configuração; escopo FUTURO, sem chamadas; comprovar bloqueio independente. |
| 24-03 | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:219: encryptSecret para chave de provedor; escopo FUTURO, sem chamadas; comprovar bloqueio independente. |
| 24-04 | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:221: geração via HTTP; escopo FUTURO, sem chamadas; comprovar bloqueio independente. |
| 24-05 | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:222: geração de embeddings via HTTP; escopo FUTURO, sem chamadas; comprovar bloqueio independente. |
| 24-06 | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:223: RAG combina busca e geração; escopo FUTURO, sem chamadas; comprovar bloqueio independente. |
| 24-07 | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:221–224: tokens, pricing e cost_usd registrados; escopo FUTURO, sem chamadas; comprovar bloqueio independente. |
| 24-08 | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:221–224: latency_ms persistida e agregada; escopo FUTURO, sem chamadas; comprovar bloqueio independente. |

Próximo lote: completar itens restantes, especialmente SDK/Android, migração, segurança, recuperação, infraestrutura, billing e lacunas de módulos anteriores. Regressão e perfil independente continuam pendentes. E02 permanece bloqueada.

## Lote E01-D — recuperação, segurança, ferramentas, infraestrutura e billing (31/12/2026)

Inspeção estática no SHA `c36ca0c24c79d420c6beb09d5e3266fa366a662a`: 71 IDs adicionais, acumulado 259/411, restantes 152. Nenhum item homologado individualmente. Evidências históricas de F09 não foram reexecutadas. Rotas montadas conforme server.ts:107,112–113,134–135,174,177,181,183,191–200. Docker Compose de produção contém componentes locais, mas não MTA local; Compose local contém Mailpit (porta/entrega local a testar). Perfil Enterprise externo é opcional. Não executar provisionamento, SSO externo, SIEM, Paddle, restore real ou alterações de infraestrutura. O manifesto foi recalculado para os arquivos documentais modificados; validação completa por CI continua pendente.

| ID | Estado preliminar | Evidência e lacuna |
|---|---|---|
| 01-13 | Parcial — estático | server/db/realProjectDatabase.ts:111–112 e server/db/migrations/030_cloud_auth_provider_rls.sql:3–5: ENABLE/FORCE RLS e política nativa; comprovar negativos por projeto e ambiente. |
| 03-18 | Parcial — estático | server/routes/enterprise.ts:19–22,41 e server/enterprise/enterpriseEngine.ts:29–31,53–54: conexões SSO e fluxo start/finish; IdP real e integração independente pendentes. |
| 04-02 | Parcial — estático | server/storage/s3StorageAdapter.ts:14–18,83–97: adaptador compatível e streaming; gate S3 F09 histórico, não retestado. |
| 04-09 | Parcial — estático | server/apiEngine/apiGateway.ts:81–82: CORS no gateway; cobertura específica de Storage e configurações por bucket pendentes. |
| 05-06 | Parcial — estático | server/realtime/authorization.ts:191–197,241–248: autenticação exigida em canais/broadcast/presence; política fina de canais privados e negativos pendentes. |
| 05-08 | Parcial — estático | developer/sdk/client.ts:416–437,466: reconexão com backoff e subscription; testar perda de rede e replay. |
| 08-04 | Parcial — estático | server/routes/apiKeys.ts:9–55 e server/apiEngine/apiGateway.ts:132: emissão/revogação e resolução de principal; testes pendentes. |
| 08-05 | Parcial — estático | server/apiEngine/apiGateway.ts:176–208: JWT e validações de escopo; executar negativos e revogação. |
| 08-06 | Parcial — estático | server/routes/realRestApi.ts:141–149: SafeQueryBuilder, limit/offset/filtros; limites/isolamento e testes pendentes. |
| 08-08 | Parcial — estático | server/routes/developer.ts:112: endpoint OpenAPI; testar schema e contrato de geração. |
| 12-02 | Parcial — estático | server/storage/realStorageEngine.ts:410: Sharp rotate/resize crop/position; testar orientação e limites. |
| 12-04 | Parcial — estático | server/storage/realStorageEngine.ts:410: qualidade 1–100 em conversão; medir compressão e memória. |
| 25-01 | Parcial — estático | developer/sdk/package.json:2–3,12–17 e developer/sdk/client.ts:171,399–466: pacote @brisabase/js 1.0.1-beta.1 e cliente; build e contrato ainda pendentes. |
| 25-02 | Parcial — estático | developer/cli/brisabase.mjs:130,150–198: init e migrations; CLI candidato, não publicado; validar build/contrato. |
| 25-03 | Parcial — estático | server/routes/developer.ts:124: geração TypeScript exposta; validar arquivo gerado e compilação. |
| 25-04 | Parcial — estático | server/routes/developer.ts:112: OpenAPI; validar consistência com rotas reais. |
| 25-05 | Parcial — estático | developer/cli/brisabase.mjs:150–198: leitura/aplicação de migrações; testar em banco descartável. |
| 25-06 | Parcial — estático | developer/cli/brisabase.mjs:130,198: comandos init/migration; teste de CLI pendente. |
| 25-07 | Parcial — estático | docker-compose.local.yml:4–100,114–146,217–221: Postgres, Redis, RustFS, Mailpit, executor e app; testar stack local sem externos. |
| 26-01 | Parcial — estático | server/routes/realDatabase.ts:91–92 e server/db/databasePhase2.ts:373: import CSV/JSON; central de migração e validação pendentes. |
| 26-02 | Parcial — estático | server/routes/realDatabase.ts:91 e server/db/databasePhase2.ts:365: export CSV/JSON; validar fidelidade/escopo. |
| 26-03 | Parcial — estático | server/backup/backupEngine.ts:173–207,528–530: pg_dump/restore de schema próprio; importador PostgreSQL genérico e dry-run E08 não comprovados. |
| 27-01 | Parcial — estático | server/apiEngine/apiGateway.ts:186–199: validações JWT projeto/ambiente/organização; escopo fim a fim e negativos pendentes. |
| 27-02 | Parcial — estático | server/routes/realSecurity.ts:9–14 e server/db/realProjectDatabase.ts:111–112: CRUD/simulação de políticas e RLS nativa; verificar integração e negativos. |
| 27-03 | Parcial — estático | server/routes/enterprise.ts:31–33 e server/enterprise/enterpriseEngine.ts:43–46: roles personalizados e autorização por permissão; testes em todos recursos pendentes. |
| 27-04 | Parcial — estático | server/platform/advancedPlatformEngine.ts:219 usa encryptSecret em configuração de IA; cobertura de todos segredos/rotação pendente. |
| 27-05 | Parcial — estático | server/routes/apiKeys.ts:14,39–55 e server/routes/webhooks.ts:16: emissão/revogação e rotação de segredo webhook; rotação de todas chaves pendente. |
| 27-07 | Parcial — estático | server/apiEngine/apiGateway.ts:81–82 e server.ts:105: CORS e middleware de segurança; proteção CSRF por rota e testes pendentes. |
| 27-08 | Parcial — estático | server/webhooks/webhookEngine.ts:79,212 e server/tests/advanced-platform-phase7-contract.test.cjs:16–19: validação destino e contratos de SSRF IA; testes negativos pendentes. |
| 27-09 | Parcial — estático | server/routes/auditLogs.ts:7–12 e server/security/securityEngine.ts:73,85,94: consulta e emissão de auditoria; persistência e escopo pendentes. |
| 27-10 | Parcial — evidência histórica | F09 aceite PR #68: npm audit sem vulnerabilidades reportadas no SHA base; workflow .github/workflows/brisabase-ci.yml contém auditoria. Nova execução pendente. |
| 27-11 | Parcial — evidência histórica | F09 runs CodeQL PR 53005623990 e push 53005615965 reconfirmados; zero resultados reportados no aceite histórico. Novo SHA não certificado. |
| 27-12 | Parcial — evidência histórica | F09 aceite PR #68: SBOM 315 componentes; .github/workflows/brisabase-ci.yml gera SBOM. Novo SHA pendente. |
| 27-13 | Parcial — estático | server/routes/enterprise.ts:26–28 e server/enterprise/enterpriseEngine.ts:37–42: IP allowlist e política de acesso; enforcement/testes pendentes. |
| 27-14 | Parcial — externo adiado | server/routes/enterprise.ts:34–37 e server/enterprise/enterpriseEngine.ts:47–49: SIEM endpoint externo e entrega; manter integração gerenciada adiada e comprovar bloqueio. |
| 28-01 | Parcial — estático | server/backup/backupEngine.ts:105–109,354,642: scheduler e criação de backup; teste real/restart e armazenamento externo independente pendentes. |
| 28-02 | Parcial — estático | server/routes/backup.ts:82–87 e server/backup/backupEngine.ts:615–642: CRUD e execução de schedules; verificar persistência/concorrência. |
| 28-03 | Parcial — estático | server/backup/encryption.ts:14–16,31–46: AES-256-GCM e scrypt; evidência histórica F09, teste novo e custódia pendentes. |
| 28-04 | Parcial — estático | server/routes/backup.ts:94 e server/backup/backupEngine.ts:457: verificação e checksum; testar corrupção e integridade de componentes. |
| 28-05 | Parcial — estático | server/routes/backup.ts:78–79 e server/backup/backupEngine.ts:589–598: retenção e enforcement; teste de expiração e proteção contra exclusão pendentes. |
| 28-06 | Parcial — estático | server/routes/backup.ts:72 e server/backup/backupEngine.ts:130–136,444: listagem e persistência backup_records; testar escopo e histórico. |
| 28-07 | Parcial — estático | server/routes/backup.ts:97 e server/backup/backupEngine.ts:488,515: preview e dryRun; testar que não escreve dados. |
| 28-08 | Parcial — estático | server/backup/backupEngine.ts:528–530 e server/routes/backup.ts:107: restore pg_dump; histórico F09 em banco separado, reexecutar e verificar granularidade. |
| 28-10 | Parcial — estático | server/backup/backupEngine.ts:528–530: restore de schema; seleção granular de tabelas não comprovada nesta inspeção. |
| 28-11 | Parcial — estático | server/backup/backupEngine.ts:270–314,532–534: captura e restauração de objetos; testar versões, integridade e granularidade. |
| 28-13 | Parcial — estático | server/backup/backupEngine.ts:513–554: operação com lock e componentes sequenciais; atomicidade global/recuperação coordenada não demonstradas. |
| 29-01 | Parcial — estático | docker-compose.production.yml:4–122,154–175,260–287: Postgres/Redis/RustFS/executor/app/Caddy local; operação física Fase 10 não autorizada. |
| 29-02 | Parcial — estático | docker-compose.local.yml:4–100,114–146,217–221: stack Docker local; nova execução pendente. |
| 29-03 | Parcial — estático | docker-compose.enterprise.yml:11–29,52–74: perfil externo parametrizado; manter opcional, não contratar. |
| 29-04 | Parcial — estático | docker-compose.enterprise.yml:52 e server/config.ts:142,258: DATABASE_URL externo suportado; perfil próprio usa Postgres local. |
| 29-05 | Parcial — estático | docker-compose.enterprise.yml:58 e server/config.ts:159,259: REDIS_URL configurável; não provisionar serviço externo. |
| 29-06 | Parcial — estático | docker-compose.enterprise.yml:74 e server/config.ts:247–248: S3_ENDPOINT configurável; usar RustFS local, sem contratação. |
| 29-07 | Parcial — estático | server/routes/productionInfrastructure.ts:17–20,25: overview, instâncias, serviços e saúde; verificar métricas reais e limites. |
| 29-08 | Parcial — estático | server/routes/health.ts:82–102: liveness, required e saúde por serviço; falhas/restart e dependências a testar. |
| 29-10 | Parcial — estático | server/routes/productionInfrastructure.ts:50 e server.ts:113: endpoint público /status; validar conteúdo sem vazamento e falhas. |
| 29-11 | Parcial — estático | server/routes/productionInfrastructure.ts:26–28 e server/db/migrations/021_backup_hosting_infrastructure_phase6.sql:52–69: incidentes e persistência; testar operação. |
| 29-12 | Parcial — estático | server/routes/iac.ts:6–8 e server/iac/iacEngine.ts:13,25–27: manifest/checksum/export/diff; aplicar não comprovado e não autorizado. |
| 29-13 | Parcial — estático | server/iac/iacEngine.ts:24–25: export Terraform; provisionamento real não comprovado, não executar. |
| 30-01 | Parcial — estático | server/billing/localBillingEngine.ts:63–67 e server/config.ts:234: catálogo e plano Free com provider disabled; teste sem cobrança pendente. |
| 30-02 | Parcial — estático | server/billing/localBillingEngine.ts:24–26,63–67: planos Pro/Team/Enterprise no catálogo; sem cobrança Live. |
| 30-03 | Parcial — estático | server/routes/billing.ts:15 e server/billing/localBillingEngine.ts:145–146: refresh e consulta consumo; verificar medição, concorrência e limites. |
| 30-05 | Parcial — estático | server/billing/localBillingEngine.ts:144 e server/db/migrations/023_billing_enterprise_iac_phase8.sql:64–75: ledger com idempotencyKey; testar contabilização e duplicatas. |
| 30-08 | Parcial — estático | server/routes/enterprise.ts:15–18 e server/enterprise/enterpriseEngine.ts:25–28: criação/verificação domínio; DNS externo só autorizado na implantação. |
| 30-09 | Parcial — estático | server/routes/enterprise.ts:31–33 e server/enterprise/enterpriseEngine.ts:43–46, server/db/migrations/023_billing_enterprise_iac_phase8.sql:185: roles persistidos e permissão; validar enforcement. |
| 30-10 | Parcial — estático | server/routes/enterprise.ts:39 e server/enterprise/enterpriseEngine.ts:51, server/db/migrations/023_billing_enterprise_iac_phase8.sql:158: compliance e registros; não representa certificação legal. |
| 30-11 | Parcial — estático | server/enterprise/enterpriseEngine.ts:30,53–54 e server/db/migrations/023_billing_enterprise_iac_phase8.sql:89: OIDC configurável; teste IdP local e fluxo real pendentes. |
| 30-12 | Parcial — estático | server/enterprise/enterpriseEngine.ts:30: aceita saml_gateway, não comprova implementação SAML nativa; dependência/compatibilidade pendentes. |
| 30-13 | Parcial — estático | server/routes/enterprise.ts:23–25,50–56 e server/db/migrations/023_billing_enterprise_iac_phase8.sql:113: tokens e endpoints SCIM Users/Groups; interoperabilidade e negativos pendentes. |
| 30-14 | Parcial — externo adiado | server/routes/billing.ts:12,18 e server/billing/localBillingEngine.ts:80,189–201: Paddle webhook/checkout; provider disabled default, não ativar nem contratar. |
| 30-15 | Parcial — externo adiado | server/routes/billing.ts:16–17,20–21 e server/billing/localBillingEngine.ts:68,107,117: assinatura/faturas; sem cobrança real, FUTURO. |
| 30-16 | Parcial — externo adiado | server/routes/billing.ts:19 e server/billing/localBillingEngine.ts:100: portal de clientes; sem chamadas externas, FUTURO. |

Próximo lote: completar lacunas específicas, inventário de licenças, recursos e egress; definir/validar perfil independente sem credenciais. E02 bloqueada.

## Lote E01-E — lacunas específicas e inventário de dependências (31/12/2026)

23 IDs adicionais com referências; acumulado 282/411, restantes 129. Nenhum novo teste ou homologação. Consultado lockfile com 428 entradas e 37 dependências diretas; inventário de licenças declaradas, serviços, egress e critérios de teste em [E01_INDEPENDENCE_INVENTORY.md](E01_INDEPENDENCE_INVENTORY.md). Licenças das imagens, textos LICENSE/NOTICE, chamadores completos e recursos medidos pendentes. Não houve mudança de runtime.

| ID | Estado preliminar | Evidência e lacuna |
|---|---|---|
| 02-01 | Simulado na UI — estático | src/pages/NoSqlDatabase.tsx:129–136,161 e src/services/mockApi.ts:217–220: JSON parse/export e dados no mock; JSONB documental real não comprovado. |
| 02-04 | Simulado na UI — estático | src/pages/NoSqlDatabase.tsx:171–175: filtro local por JSON.stringify; consulta documental no backend/índice não comprovada. |
| 02-02 | Simulado na UI — estático | src/services/mockApi.ts:185–187,211–235 e src/pages/NoSqlDatabase.tsx:27,57–67: coleções e documentos usam mock/localStorage; motor documental dedicado não demonstrado. |
| 02-11 | Parcial — estático | src/services/mockApi.ts:57,66,211–235: localStorage do mock não equivale à persistência offline isolada de SDK; E03/E05 precisam contrato e teste. |
| 03-20 | Parcial — estático | server/routes/realAuth.ts:99: chave de contagem de falhas por escopo/IP/email; detecção inteligente de comportamento suspeito não comprovada. |
| 07-01 | Parcial — estático | server/functions/functionRuntime.ts:77–101 e docker-compose.production.yml:96–97,211: execução remota por executor separado; gate F09 histórico, não retestado. |
| 07-02 | Parcial — estático | server/functions/functionRuntime.ts:63–101: health/executeRemote e ausência de fallback embedded em produção; qualificação histórica do executor, nova regressão pendente. |
| 07-11 | Parcial — externo adiado | developer/integrations/git.ts:1–2: catálogo GitHub lista deploy-on-push/webhooks; execução automática real não comprovada, FUTURO. |
| 08-12 | Parcial — estático | src/brisabase/pages/ApisPage.tsx:172–205,324: API explorer constrói URL e chama serviço; teste real e escopo pendentes. |
| 09-02 | Parcial — estático | server/realtime/realtimeEngine.ts:144–151: evento CDC database.<operation> enfileirado no webhook com escopo e eventId; teste ponta a ponta pendente. |
| 09-05 | Parcial — estático | server/realtime/realtimeEngine.ts:144–151: dispatch de CDC via webhook; eventos de presence/broadcast não comprovados. |
| 10-06 | Parcial — estático | server/functions/persistentFunctionEngine.ts:79,318–323 e migration 007:114–122: recuperação de jobs processing, claim e timestamps/attempts; testar falhas e transições. |
| 11-09 | Parcial — externo adiado | developer/integrations/git.ts:1–2: capacidades declaradas no catálogo; integração automática Hosting não comprovada, adiada. |
| 11-13 | Parcial — estático | developer/templates/templateRegistry.ts:4–13: catálogo e arquivos iniciais de templates; builds completos e persistência do catálogo não comprovados. |
| 12-05 | Parcial — estático | server/storage/realStorageEngine.ts:410: resize sob demanda; geração automática de thumbnail e armazenamento/cache não comprovados. |
| 25-16 | Parcial — estático | developer/generators/codeGenerator.ts:3–4: gerador de código localizado; executar compilação e validar contratos gerados. |
| 25-18 | Parcial — estático | developer/marketplace/marketplaceRegistry.ts:4,12–14: registro/lista/publicação em memória; persistência, segurança e distribuição não comprovadas. |
| 27-06 | Parcial — estático | server/auth/rateLimiter.ts:9–18,66–67 e server/routes/realAuth.ts:99: limitadores e contagem por login; negativos e concorrência pendentes. |
| 29-09 | Parcial — estático | server/routes/realObservability.ts:25–29,37–38: logs/métricas/traces e exportação; testar retenção, redaction e persistência. |
| 29-15 | Parcial — estático | server/routes/projects.ts:27,41–47: autorização e criação via controlRepository; provisionamento físico automático não comprovado. |
| 30-06 | Parcial — estático | server/routes/organizations.ts:8–46 e server/routes/members.ts:10–42: CRUD organização/membros; convite, escopo e testes pendentes. |
| 30-07 | Parcial — estático | server/routes/members.ts:27–34,44–45 e server/routes/projects.ts:41–47: validação de papel admin/owner/developer; negativos de todas rotas pendentes. |
| 30-19 | Parcial — estático | server/routes/realObservability.ts:59 e server/billing/projectQuotas.ts:5–20: cotas API/Storage e aviso DB; orçamento global monetário não comprovado. |

E01 permanece aberta. Ainda faltam inspeção individual dos IDs sem referência, definição/implementação do perfil e homologação com execução real. Nenhum avanço E02.

## Lote E01-F — delimitação das lacunas restantes (31/12/2026)

Todos os 411 IDs têm agora uma referência preliminar ou lacuna explicitamente delimitada. Dos 411, 282 têm referências específicas já registradas nos lotes A–E; 129 continuam sem referência individual confirmada (98 do ciclo, 31 FUTURO). Estes 129 não foram promovidos a auditados nem classificados como inexistentes por falta de prova: cada linha recebe critério específico de pesquisa/aceite, conservando status original e etapa. Não confundir cobertura documental de 411/411 com auditoria individual executada ou homologação. Os 71 FUTURO permanecem adiados. A E01 ainda requer confirmar os chamadores, completar investigação dos 129, implementar o perfil independente, revisar licenças e medir recursos, executar testes reais sem credenciais externas e regressão cumulativa. Não iniciar E02 e não disparar gates cobrados. Nenhuma alteração executável.

## Lote E01-G — primeira implementação de política de provedores (31/12/2026)

Opt-in BRISABASE_EXTERNAL_PROVIDER_PROFILE=independent, padrão legacy preservado. Bloqueios no código de FCM, SMS, AI gateway, OAuth social, Neon PITR e configuração Paddle; campanha nova push/SMS é recusada e campanhas queued destes canais ficam fora do processamento no perfil independente. Nenhuma migração, remoção de adaptador, deploy ou alteração de main/F09. Compose local e produção passam a variável sem mudar default. A execução independente completa ainda não existe: SSO/SCIM/SIEM, egress geral, webhooks/SMTP/telemetria e demais chamadas precisam inspeção e testes, assim como boot real, licenças, recursos e regressão. Workflow separado de validação curta usa ubuntu-latest padrão em repo público, sem cache ou upload de artefatos, sem deploy. Ver [Actions E01](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/workflows/brisabase-e01-provider-policy.yml); evidência de sucesso somente após execução confirmada por SHA. E01 segue aberta.

## E01-G — resultado confirmado (31/12/2026)

SHA `8c9703bb2e32ebe1a57f9233e5f0d5f89825fec3`: [run 53023780272](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53023780272), job 164183152108, completed/success. npm ci, manifesto, TypeScript, teste focal e contratos Auth/Advanced Platform todos success. Aprovação focal, não homologação da E01 integral.

## Lote E01-H — integrações enterprise e telemetria (31/12/2026)

No perfil opt-in independente, bloquear configuração e execução de SSO externo, emissão/uso de token SCIM, configuração/entrega SIEM e verificação DNS enterprise. Bloquear imposição de nova política enforce_sso sem relaxar políticas existentes. Listagem/revogação e funções administrativas locais permanecem disponíveis; RBAC, MFA, IP allowlist e auditoria não foram alterados. Rejeitar configuração de webhook de alerta/OTLP externo e impedir enqueue/envio no dispatcher. A condição legacy permanece padrão. Novo teste focal com credenciais sintéticas, sem chamadas externas; incluir contrato estático enterprise no mesmo workflow. Ainda não ativar o perfil em ambientes existentes com SSO obrigatório: preflight de migração de configuração e recuperação de acesso continua pendente. Não é bloqueio geral de rede. Nenhum deploy, migração ou serviço externo contratado. A homologação H depende do novo run.

## E01-H — resultado confirmado (31/12/2026)

SHA `264ad9e93edb10b37cc7bb38944f4b33b9abdac3`, [run 53025667554](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53025667554), job 164189452737 completed/success. Todas as etapas verdes, inclusive manifesto, TypeScript, teste focal e contratos legados. Aprovação focal, não E01 integral.

## E01-I — SMTP de teste e pausa de webhooks de aplicação

Perfil independent: SMTP habilitado somente com configuração literal mailpit:1025 sem TLS/autenticação (ambiente descartável Compose); SMTP desligado continua permitido. Verificação na inicialização e antes de obter transporte. Isso não é prova de isolamento DNS/rede, nem MTA de produção. Webhooks de aplicação ficam temporariamente suspensos nesse perfil, sem alteração de filas/histórico: bloquear criar, atualizar, testar, replay e entregar; não iniciar worker; emit retorna zero sem criar novos registros; worker não reclama pendências. Não há recuperação dos eventos gerados durante a pausa. Leitura/remoção e rotação de segredo mantidas. Perfil legacy não muda. Não relaxar SSRF para permitir endereços internos; futura entrega local exige design e teste próprio. Teste focal estendido e contrato estático Phase 4. Restam rede geral, endpoints locais, validação de transição, runtime real e gates cumulativos, licenças e lacunas documentais. Não ativar perfil em produção. Sem deploy ou contratação.

## E01-I — resultado confirmado (31/12/2026)

SHA `fcc10dd75cb559ac01c9c9eb312cb9e26ea0fb55`, [run 53026207883](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53026207883), job 164191221075 completed/success. Todas as etapas, inclusive contratos estáticos Phase 4, verdes. Aprovação focal, não E01 integral.

## E01-J — topologia Compose e primeira execução real independente

Novo preflight opt-in antes da conexão real: URLs exatas de postgres:5432/brisabase, redis:6379, minio:9000, functions-executor:3100 e callback brisabase:3000; sem parâmetros de URL que possam alterar o destino, bloqueio de managed, PITR externo e réplica S3 não qualificada nesse perfil. Não muda legacy nem gates existentes. Depois do initialize do PostgreSQL e antes de iniciar serviços/listener, consulta somente leitura recusa transição se política enforce_sso ou conexão SSO ativa/obrigatória persistir; nunca desativa política nem altera credenciais. Teste focal cobre topologia e função de transição com leitura simulada; novo job descartável Docker mede health real e snapshot CPU/RAM, sem deploy e sem credenciais externas dos provedores verificados. Ainda não é prova de isolamento DNS/egress, nem prova de preflight negativo em banco real, nem carga/restore/Android ou homologação integral. Réplica independente segue pendente de qualificação no novo perfil; backup primário não foi removido. Workflow do repositório público usa runner padrão e sem upload/cache. Não ativar em produção.

## E01-J — resultado confirmado (31/12/2026)

SHA `7438ac0f78c1792c9df215eb5496589205ac86a2`, [run 53027474587](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53027474587), jobs 164195455898 e 164195668016 completed/success. Manifesto, TypeScript, testes de política, contratos legados, boot real do Compose, health de banco/Redis/Storage/mail/Realtime/executor, credenciais verificadas ausentes, limpeza do ambiente aprovados. Diagnóstico de falha corretamente skipped. Snapshot docker stats: API 89,57 MiB, RustFS 28,37, Postgres 70,58, Redis 3,641, executor 16,2, Mailpit 5,094; total 213,455 MiB, sem carga e sem medir host/disco. Não é sizing, SLA nem homologação integral.

## E01-K — isolamento de rede descartável e prova real de SMTP

Overlay exclusivo de CI docker-compose.e01-isolated.yml: rede interna e remoção das portas publicadas sem alterar Compose legado. Job real reutiliza health checks de dentro do container, verifica rede única/interna e ausência de portas publicadas nos seis serviços. Teste de alcance TCP para sentinela sintético em bridge separada: controle positivo na bridge da sentinela e negativo no API/executor, ausência de rota IPv4 default; nenhum destino Internet. Reusa teste real existente de recuperação de senha via Mailpit (mensagem e token, privacidade, sessão e troca de senha), executado dentro do ambiente descartável. Não certifica DNS forwarding, IPv6, firewall do host, isolamento de produção ou recuperação de backups. Downloads/build ocorrem antes de isolar o runtime. Ainda precisa aceite por SHA, investigação dos 129 IDs, licenças, recursos sob carga, teste negativo real de transição e gates cumulativos. Sem deploy, custo contratado ou promoção.

## E01-K — resultado confirmado (31/12/2026)

SHA `e31aedfda3ab7706447e696476420a63b37612d7`, [run 53028878946](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53028878946), jobs 164200085224 e 164200400358 completed/success. Ambos os processos API/executor receberam ENETUNREACH para a sentinela controlada. Recovery E2E via SMTP local confirmou entrega, privacidade, política de senha, token de uso único, revogação de sessões e novo login. Snapshot sem carga: API 90,04 MiB; PostgreSQL 69,66; RustFS 27,72; executor 14,86; Mailpit 5,062; Redis 3,879; total 211,221 MiB. Não prova isolamento DNS/IPv6 nem sizing de produção.

## E01-L — persistência e recuperação isolada

Novo teste de backup criptografado: criar/verificar/exportar, negar restore sem evidência, reiniciar API, conferir catálogo e SHA-256/bytes do artefato. Exercício destrutivo reaproveita o teste real de recuperação de banco/storage/security já existente, exclusivamente no projeto descartável com rede interna. Usa precondição sintética de autorização de restore permitida pelo guard legado apenas em integração (fixture explicitamente marcada, removida depois); não é evidência prévia de restore nem autorização de produção. Não altera o guard. Teste adicional de transição consulta banco real com enforce_sso sintético, exige recusa de inicialização e política preservada, remove apenas a fixture e confirma retorno saudável. Sem alteração runtime ou deploy. Resultado depende do novo run; auditoria individual, licenças, carga e regressão integral permanecem pendentes.

## E01-L — resultado confirmado (31/12/2026)

SHA `ddf236966bec7fcd604a760c8a84de28dc2a0660`, [run 53030157558](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53030157558), jobs 164204323009 e 164204534989 completed/success. Backup criptografado de 6614 bytes preservou SHA-256 f437b7ba361073903bbb425e02c5df513a7424d73164701ae4bc923ecd08ccac após restart. Restore descartável comprovou database, storage e security; SSO obrigatório recusou startup antes do listener, fixture removida e serviço retornou saudável. Precondição sintética restrita ao teste, não certificado de produção. Snapshot sem carga: API 87,97 MiB; PostgreSQL 70,62; RustFS 27,93; executor 15,09; Mailpit 5,559; Redis 3,863; total 211,032 MiB. Não prova PITR, réplica, restauração de host ou sizing.

## E01-M — auditoria dirigida e regressão legada

Inspecionada árvore Git completa, não truncada, 654 blobs, SHA `ddf236966bec7fcd604a760c8a84de28dc2a0660` (tree `48b8f0403df2233b70b6eca4d4b2548a3cfd076c`), mais SDKs, UI mock NoSQL, rotas SQL/Auth/Storage/security/IaC, migration 032, engine avançado, CLI, testes web e workflow. 46 IDs antes pendentes agora têm referência individual e lacuna explicitada: NoSQL 7, Realtime 1, Offline 11, laboratório Android 16, emuladores 1 e migração 10. 3 destes são FUTURO e continuam adiados. A árvore não possui projeto Gradle/Kotlin/APK ou importador nomeado Firebase/Supabase/Appwrite; buscas por nome não demonstram ausência de toda implementação possível, e referências aos componentes próximos não provam funcionalidade completa. Requisitos avaliados estaticamente: 328/411; restantes 83 (55 atuais, 28 FUTURO). Nenhum dos 46 foi marcado como funcionalmente homologado. Status e etapa originais do dossiê preservados. Risco a investigar E02/E05: DeveloperSdkCore Map em memória usa chave método/path e setAccessToken não limpa cache; não tratar como cache seguro offline. Novo job separado executa regressão legada completa npm run test:ci, sem alterar runtime, main/F09 ou gates originais. O job independente continua incluindo provas anteriores. A aprovação depende da execução por SHA. Restam 83 lacunas, licenças, carga/recursos, regressão Docker/browser cumulativa e outras modalidades de rede/restore antes do aceite integral E01.

## E01-M — resultado confirmado (31/12/2026)

SHA `428be9ffc3a6aa46be61f238c20e4e2ba4b726ae`, [run 53032311682](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53032311682). Jobs policy 164211501821 e independent-compose 164211753078 success; legacy-regression 164211753152 falhou em Set up job, antes do checkout: Unable to resolve action actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1. Os commits fixados de checkout e setup-node foram consultados via API pública e existem; os dois outros jobs usaram os mesmos pins com sucesso. Não houve execução da regressão ampliada; E01-M não homologado integralmente. Reutilizar o checkout/Node do job policy, mantendo pins e todos os testes, sem baixar action novamente em um terceiro job.

## E01-N — lote consolidado (31/12/2026)

83 referências individuais novas no SHA auditado `428be9ffc3a6aa46be61f238c20e4e2ba4b726ae`, 55 atuais e 28 FUTURO, com lacunas e critérios por item: 411/411 linhas com referência estática, zero sem referência individual. Isso conclui a passagem estática inicial, não comprova existência/implementação, testes ou aceite de cada requisito. Nenhum status PDF/etapa foi alterado. O inventário lockfile mantém 428 entradas declaradas, incluindo 27 entradas LGPL/MPL/CC-BY ou expressões compostas correspondentes, verificadas pela lista de packages; script novo imprime arquivos LICENSE/NOTICE/COPYING encontrados e hashes nos pacotes efetivamente instalados. Não é conclusão de conformidade, nem inventário completo de dependências OS/Docker. Identificado DNS de domínio Hosting: independent bloqueia add/verify antes de consulta/efeito externo; legado preservado. Teste focal ampliado. Regressão legada npm run test:ci realocada para job policy, SDK e phase8:verify adicionados; job Compose conserva todas as provas anteriores e acrescenta carga REST real 600 requests/15 simultâneos/p95 <=2000ms, snapshot de recursos e disco. Sem redução de gates ou alteração de main/F09, sem deploy. Resultado somente após run confirmado. Restam análise de licença/distribuição/imagens, revisão de cobertura, outros cenários de rede/backup, regressão Docker/browser cumulativa e decisão de aceite antes da E02.

## E01-N — resultado confirmado (31/12/2026)

SHA `e30ba03b01c7c87cd992668696a0a1f41b0bd379`, [run 53033236060](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53033236060), jobs 164214567383 e 164215048006 completed/success. Regressão npm run test:ci, SDK build/phase8:verify, política de provedores, manifesto 654 entradas, inventário instalado, isolamento, SMTP, restore/SSO e carga aprovados. Carga REST: 600/600, 15 simultâneos, zero falhas, p50 566,8 ms, p95 1004,1 ms (limite 2000), 24,3 req/s, duração 24693,1 ms. Memória antes 209,607 MiB; após carga 373,963 MiB (snapshots, não pico). Inventário 428 lock, 315 instalados, 113 ausentes, 22 sem arquivo top-level; 27 entradas instaladas em revisão (não conclusão legal). E01-M falha de setup superada pela execução cumulativa em N.

## E01-O — qualificação cumulativa final ampliada (pendente)

Sem alteração de runtime: [critérios de aceite](E01_ACCEPTANCE.md) consolidados. Workflow E01 adiciona gate completo Docker/browser/produção descartável por npm run release:validate:docker, pacote local sem publicação, RustFS/restore independente e todos os scripts do executor/edge históricos. CodeQL security-extended no mesmo pin histórico, saída local, exige SARIF e zero achados; sem publicação de SARIF ou banco CodeQL. Não modifica workflows históricos nem ativa runner Windows. Inventário de licenças procura notices aninhados de forma delimitada, sem seguir symlinks/dependências, e registra identidade de imagens e metadados OS disponíveis (ausência explícita). Nenhum upload de artefato ou contratação/deploy; execução em runners padrão. Continua pendente revisão de obrigações de distribuição, egress além da prova IPv4, e aceite por SHA. E02 permanece bloqueada até conclusão da análise.

## E01-O — resultado confirmado

SHA `2a300ac53ac0d75fb9cf7db8c50aa721edb76dde`, [run 53034674808](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53034674808), conclusão failure. Policy 164219290911 success, incluindo regressão, SDK, contratos e inventário npm: 315 instalados, 22 sem licença top-level, 21 sem arquivo localizado pela busca delimitada (não implica ausência de licença). Independent-compose 164219870367: boot, isolamento, SMTP, recuperação, SSO e carga passaram; inventário falhou no PostgreSQL por .Config.Labels ausente no template Docker. Carga 600/600, concorrência 15, falhas 0, p50 414,8 ms, p95 706,6 ms, 34,5 req/s, duração 17406,8 ms; memória inicial 213,468 MiB, pós-carga 403,259 MiB, snapshots sem garantia de pico. CodeQL 164219870380, Docker/browser 164219870404 e RustFS/executor 164219870626 falharam no Set up job por resolução de checkout, antes de executar seus testes. E01-O não homologado integralmente.

## E01-P — correção de gates sem reduzir escopo

Inventário Docker lê JSON com python3, valida identidade e representa labels ausentes explicitamente sem imprimir ambiente. Três jobs adicionais usam Git público sem credenciais, checkout detached exato de GITHUB_SHA, HEAD verificado, árvore limpa e Node 22 do tool cache do runner padrão, com falha explícita se indisponível. CodeQL mantém pin, queries e exigência de SARIF sem achados. Todos os scripts anteriores permanecem; checagem de pacotes valida o manifesto real RELEASE_SHA256SUMS.txt com sha256sum --check. Nenhuma modificação runtime, contratação, publicação ou deploy. Nova execução deve demonstrar resolução. Revisão de licenças e limites de egress pendentes.

## E01-P — resultado confirmado

SHA `a5aa44de61858395f9abfb571dbd1e739f2ab8dd`, [run 53035987825](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53035987825): 4/5 jobs aprovados. Policy 164223641927, independent-compose 164224139115, rustfs-and-executor 164224139116 e cumulative-docker-browser 164224139147 success. Regressão completa inclui 91 testes browser, carga legacy 600/600 p95 1030,3 ms, mixed 72 operações/6 lanes reconciliadas sem falhas, auditoria npm zero vulnerabilidades reportadas, pacote CLI/SDK e checksum. Independent load 600/600, p95 688,9 ms, p50 413,4 ms, 34 req/s, zero falhas; memória inicial 212,192 MiB e pós-carga 385,637 MiB, snapshots. Inventário Docker 6/6, apenas Mailpit declara licença em label; demais não declaradas no label, não equivale a falta de licença. CodeQL 164224139102 analisou 436 TS, 75 JS e 7 workflows, SARIF 1 run, 550 artifacts, 4 resultados; assert zero falhou corretamente. Sem IDs/locais no log original, sem SARIF publicado. Não diagnosticar nem declarar corrigidos sem evidência.

## E01-Q — diagnóstico de segurança

Mesmo gate zero achados, mesmas queries e pin CodeQL, sem exclusão ou suppressão. Relatório acrescenta regra, nível e arquivo/linha/coluna relativos ao repositório, sem mensagens brutas/snippets/URLs. Reexecuta todos os gates no SHA novo. As quatro ocorrências ainda não foram classificadas nem corrigidas; aguardar dados concretos para correção cirúrgica. E02 não liberada. Main/F09 sem mudança, sem deploy ou publicação.

## E01-Q — resultado confirmado

SHA `735cce0d654792cc443cd55480ed5f04dba8e768`, [run 53038293150](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53038293150): policy 164231202250, RustFS/executor 164231708584, independent-compose 164231708628 e Docker/browser 164231708740 success; CodeQL 164231708560 failure com quatro resultados. Regressão: 91 browser, 72 operações mixed reconciliadas. Carga independente 600/600, p95 910,4 ms, p50 489 ms, 27,7 req/s, zero falhas; memória inicial 211,303 MiB, pós-carga 372,01 MiB (snapshots). Achados: js/http-to-file-access em server/tests/e01-backup-persistence.test.cjs:35; js/file-access-to-http no mesmo teste:13,18; js/file-system-race em scripts/e01-installed-license-inventory.cjs:19. São utilitários de qualificação, não evidência de quatro vulnerabilidades exploráveis em produção; correção necessária sem suppressão.

## E01-R — correções dos quatro resultados

Teste de backup elimina arquivo JSON temporário que ligava dados HTTP e sistema de arquivos. Prova não secreta (ID bak_ hexadecimal, SHA-256 e tamanho inteiro positivo) passa por stdout e argumento devidamente citado no shell pai; antes/depois do restart conserva todas as asserções, inclui validação estrita de ID e forma da prova. Sem eval e sem ler/gravar prova em disco. Inventário lê licença top-level/aninhada pelo mesmo descritor (O_NOFOLLOW/O_NONBLOCK, fstat, leitura limitada, close em finally), removendo stat por caminho seguido de nova abertura, indicando arquivos grandes/truncamento. Não é garantia contra troca de ancestrais em ambiente hostil; escopo npm ci descartável. Nenhum runtime alterado. CodeQL zero permanece obrigatório e todos os jobs reexecutam; resultado ainda não confirmado. Licenças de distribuição e DNS/IPv6 ainda demandam revisão.

## E01-R — resultado confirmado

SHA `52802683bbe185d5a3beb6e2e1580193815f35a9`, [run 53040767318](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53040767318), cinco jobs completed/success: policy 164239368441, independent-compose 164239876831, RustFS/executor 164239876866, CodeQL 164239876915, Docker/browser 164239876998. SARIF 1 arquivo, 1 run, 550 artifacts, zero resultados. Quatro ocorrências corrigidas sem suppressão. npm audit zero vulnerabilidades reportadas, 91/91 browser, 72/72 operações mixed, carga legacy 600/600 p95 985,4 ms, independente 600/600 p95 1025,8 ms, p50 605,3 ms, 23 req/s, zero falhas. Memória independente antes 213,517 MiB, após 373,358 MiB, snapshots. Inventário 315/428 pacotes instalados, 21 sem arquivo localizado; seis imagens identificadas, apenas Mailpit com label MIT. Todos os gates do lote verdes, não equivale à liberação de distribuição.

## E01-S — alternativa de cache e isolamento DNS/IPv6 (pendente)

Redis 7.4.5 é linha 7.4 RSALv2/SSPLv1, relevante para oferta de plataforma; Redis cliente npm MIT não resolve licença do servidor. Fontes: https://redis.io/legal/licenses/ e https://redis.io/blog/redis-adopts-dual-source-available-licensing/. Valkey BSD, versão 8.1.13 publicada em 09/12/2026 (https://github.com/valkey-io/valkey/releases), imagem tag confirmada em https://hub.docker.com/r/valkey/valkey. Candidato somente CI, matriz Redis existente e Valkey com volumes novos em runners separados, fail-fast false. Mantém alias redis e contrato de cliente, qualifica identidade/versão, NX/TTL, Lua, persistência AOF após restart e recuperação API; todos os testes independentes anteriores executados para ambos. Não migra dados nem troca imagem legacy/produção. Arquivos Redis CE 7.4+ não são compatíveis diretamente com Valkey segundo https://valkey.io/topics/migration/; qualquer migração real precisa plano separado. DNS fallback loopback nos serviços de teste, rede explicitamente IPv4, assert de configuração e resolução de seis serviços/negação nome .invalid; não prova ausência absoluta de forwarding DNS, firewall host ou TLS público. Licença BSD do Valkey (https://valkey.io/topics/introduction/) não dispensa notices/OS. Revisão de 21 pacotes e redistribuição continua aberta. Sem contratação, deploy ou promoção. E01-S precisa homologação; não declarar E01 integral encerrada.

## E01-S — resultado confirmado e encerramento técnico de desenvolvimento

SHA `e47cf99a2286e1e56d5193c7c9bb94cadbfc4f59`, [run 53043722472](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53043722472), seis jobs success: policy 164249145075, CodeQL 164249645048, RustFS/executor 164249645056, Redis 164249645120, Valkey 164249645126 e Docker/browser 164249645188. CodeQL 0/550 artifacts; 91 browser, 72 mixed, legacy REST 600/600 p95 624,7 ms. Redis REST 600/600 p95 946,7 ms, 24,5 req/s, snapshots 213,819/407,525 MiB. Valkey REST 600/600 p95 506 ms, 46,8 req/s, snapshots 210,97/378,046 MiB. Zero falhas ambos. Runners distintos, não benchmark controlado. NX/TTL/Lua/AOF restart/API recovery e DNS local/IPv6 configuração verdes. Valkey candidato independente selecionado por licença BSD e compatibilidade observada; Redis legado preservado; digest testado do Valkey sha256:082126f460d612af52b7266ca1b20e870a2f03487c680fabd1d6c053f6d2d6b1.

Aceite técnico do escopo de desenvolvimento descartável: 411 referências, execução local sem credenciais testadas, bloqueios, rede controlada, recursos e regressões cumulativas satisfeitos nesse escopo. E01-S permanece imutável na branch E01; início E02 em branch separada a partir desse SHA. Não é aceite integral de distribuição/produção. Licenciamento: consultados textos de fonte Valkey 8.1.13 BSD-3-Clause, Redis 7.4.5 RSALv2/SSPLv1, PostgreSQL 16.10, RustFS 1.0.7 Apache-2.0, Mailpit v1.26.0 MIT, esbuild versões 0.25.0/0.28.1 MIT, node-redis 6.2.0 MIT, Rollup 4.62.4 MIT, Tailwind 4.3.5 MIT e Node 22.24.0; sharp-libvips 1.3.5 código de embalagem Apache-2.0 não substitui obrigações LGPL do binário. 21 pacotes sem arquivo localizado, imagens/OS e obrigações de distribuição permanecem em revisão; sem permissão para distribuir. Prova DNS .invalid e rede interna não garante egress global. Não reclassificar essas lacunas como verdes. Ver E02_AUDIT.md.
