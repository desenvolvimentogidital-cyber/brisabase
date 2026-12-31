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
