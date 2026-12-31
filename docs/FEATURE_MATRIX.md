# Matriz mestre de funcionalidades — 411 IDs

Fonte: BrisaBase Cloud — Dossiê técnico e roadmap, 31/12/2026, Anexo A, páginas 15–44. Status PDF preservado; status auditado inicial PENDENTE (não comprova existência). E01 e E11 transversais; 340 itens no ciclo, 71 FUTURO; 212 Existente, 84 Parcial, 72 Não identificado, 43 Proposto. Cada linha requer arquivo/rota, persistência, UI/SDK, teste e resultado no SHA avaliado; sem evidência, manter lacuna explícita. Não executar itens FUTURO.

## 01. Database — dossiê p. 15

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 01-01 | PostgreSQL | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/db/postgres.ts:4,29,58,66–80: cliente pg, pool, consultas e transações; engine real montado server.ts:179. Nova execução e contrato por projeto pendentes. |
| 01-02 | Editor visual de tabelas | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realDatabase.ts:82–90 e server/db/realProjectDatabase.ts:237–248: CRUD de tabela/colunas e DDL real; server/tests/database-phase2-contract.test.cjs:11–12 referencia TableSpreadsheet. Fluxo UI e teste real pendentes. |
| 01-03 | Editor SQL | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realDatabase.ts:121,139–144 e server/db/realProjectDatabase.ts:420: execução, explain, cancelamento e consultas salvas; contrato UI em server/tests/database-phase2-contract.test.cjs:13. Teste real pendente. |
| 01-04 | Relacionamentos e chaves estrangeiras | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realDatabase.ts:145–147 e server/db/realProjectDatabase.ts:358–368: relações e FOREIGN KEY; teste de integridade/isolamento pendente. |
| 01-05 | Índices e constraints | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realDatabase.ts:148–150 e server/db/realProjectDatabase.ts:395: gerenciamento de índices; cobertura de constraints além da FK e teste pendentes. |
| 01-06 | Views e materialized views | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realDatabase.ts:164–170 e server/db/databasePhase2.ts:237–269: views e materialized views, refresh; UI e teste pendentes. |
| 01-07 | Triggers e funções | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realDatabase.ts:155–161 e server/db/realProjectDatabase.ts:569–588: funções e triggers; escopo e testes reais pendentes. |
| 01-08 | Transações SQL | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/db/postgres.ts:66–80: BEGIN/COMMIT/ROLLBACK; atomicidade e transações expostas à aplicação ainda devem ser testadas. |
| 01-09 | Importação e exportação CSV/JSON | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realDatabase.ts:91–92 e server/db/databasePhase2.ts:365–373: import/export CSV/JSON; validar limites, formatos e atomicidade. |
| 01-10 | Migrations e rollback | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realDatabase.ts:151–153 e server/db/realProjectDatabase.ts:177,516–538: histórico e rollback de migration; upgrade histórico F09 não substitui testes individuais de rollback. |
| 01-11 | Histórico de consultas | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realDatabase.ts:136 e server/db/migrations/013_sql_query_history.sql:1: rota e tabela de histórico; persistência/isolamento/UI pendentes. |
| 01-12 | Análise de desempenho SQL | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realDatabase.ts:137,139 e server/tests/database-phase2-contract.test.cjs:7–13: métricas/EXPLAIN e contrato estático p95; teste de desempenho pendente. |
| 01-13 | Row Level Security (RLS) | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 01-14 | Catálogo de extensões PostgreSQL | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realDatabase.ts:177 e server/db/databasePhase2.ts:360–361: catálogo pg_available_extensions; instalação/compatibilidade e interface não verificadas. |
| 01-15 | Réplicas de leitura gerenciadas | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 01-16 | Branching de banco de dados | Não identificado | E03 | Evoluir base existente; Próprio; medir recursos | Parcial — estático | server/platform/previewDatabaseEngine.ts:126–155, 276–277: criação, TTL e persistência de preview; falta provar clonagem completa, isolamento, lifecycle e branching avançado. |
| 01-17 | Otimização automática de consultas | Proposto | E03 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 01-18 | Suporte adicional a MySQL | Proposto | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 02. NoSQL — dossiê p. 16

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 02-01 | Armazenamento de dados JSON | Existente | E03 | Verificar JSONB e integrar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 02-02 | Motor documental dedicado | Parcial | E03 | Implementar backend real; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 02-03 | Coleções e documentos | Parcial | E03 | Implementar backend real; Próprio; medir recursos | Simulado na UI — estático | src/pages/NoSqlDatabase.tsx:27,57,67,90,132–154: UI chama mockApi para coleções e CRUD de documentos; backend real e persistência não comprovados. |
| 02-04 | Consultas e filtros documentais | Parcial | E03 | Implementar backend real; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 02-05 | Índices compostos | Parcial | E03 | Implementar backend real; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 02-06 | Operações atômicas documentais | Parcial | E03 | Implementar backend real; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 02-07 | Escritas em lote | Parcial | E03 | Implementar backend real; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 02-08 | Permissões por documento | Parcial | E03 | Implementar backend real; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 02-09 | Atualizações em tempo real | Parcial | E03 | Implementar backend real; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 02-10 | Subcoleções ou estruturas aninhadas | Não identificado | E03 | Implementar backend real; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 02-11 | Persistência offline | Não identificado | E03 | Implementar backend real; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 02-12 | Integração entre SQL e NoSQL | Proposto | E03 | Implementar backend real; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 03. Authentication — dossiê p. 17

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 03-01 | Cadastro e login por e-mail | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realAuth.ts:97–99 e server.ts:180: signup/login reais montados fora de testMode; persistência e teste por escopo pendentes. |
| 03-02 | Recuperação de senha | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realAuth.ts:112–114 e server/db/migrations/003_auth_runtime_persistence.sql:28: reset/change e tabela de tokens; testar entrega SMTP local, revogação e uso único. |
| 03-03 | Verificação de e-mail | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realAuth.ts:110–111 e server/db/migrations/003_auth_runtime_persistence.sql:23: verificação/reenvio e tabela de tokens; teste de entrega pendente. |
| 03-04 | Login anônimo | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realAuth.ts:124–125 e server/db/migrations/018_auth_phase3.sql:3,14: login/conversão anônima, coluna e flag default false; teste de isolamento pendente. |
| 03-05 | Login com Google | Existente | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Parcial — externo adiado | server/auth/oauth.ts:40,78 e server/routes/realAuth.ts:165,167: adaptador Google e rotas OAuth; dependência externa FUTURO, não ativar; validar bloqueio independente. |
| 03-06 | Login com GitHub | Existente | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Parcial — externo adiado | server/auth/oauth.ts:46,78 e server/routes/realAuth.ts:165,167: adaptador GitHub e rotas OAuth; dependência externa FUTURO, não ativar; validar bloqueio independente. |
| 03-07 | Login com Apple | Existente | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Parcial — externo adiado | server/auth/oauth.ts:73,78 e server/routes/realAuth.ts:165,167: adaptador Apple e rotas OAuth; dependência externa FUTURO, não ativar; validar bloqueio independente. |
| 03-08 | Login com Microsoft | Existente | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Parcial — externo adiado | server/auth/oauth.ts:52,78 e server/routes/realAuth.ts:165,167: adaptador Microsoft e rotas OAuth; dependência externa FUTURO, não ativar; validar bloqueio independente. |
| 03-09 | Login com Discord | Existente | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Parcial — externo adiado | server/auth/oauth.ts:58,78 e server/routes/realAuth.ts:165,167: adaptador Discord e rotas OAuth; dependência externa FUTURO, não ativar; validar bloqueio independente. |
| 03-10 | Magic Link | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realAuth.ts:118–119 e server/db/migrations/018_auth_phase3.sql:11,40–55: magic link e códigos persistentes; entrega/consumo e sessão pendentes. |
| 03-11 | OTP por e-mail | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realAuth.ts:120–121 e server/db/migrations/018_auth_phase3.sql:12,40–55: OTP e tabela; entrega local, expiração e uso único pendentes. |
| 03-12 | MFA/TOTP | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realAuth.ts:128–133 e server/db/migrations/003_auth_runtime_persistence.sql:40–45: MFA e códigos de recuperação; contrato estático auth-phase3 localizado; teste real pendente. |
| 03-13 | Passkeys e WebAuthn | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realAuth.ts:136–141 e server/db/migrations/018_auth_phase3.sql:15,57–71: WebAuthn/passkeys com persistência; teste físico e contrato Android pendentes. |
| 03-14 | Gerenciamento de sessões | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realAuth.ts:102–107,150–151 e server/db/migrations/003_auth_runtime_persistence.sql:9–15: sessões, refresh, logout/revogação; concorrência e persistência pendentes. |
| 03-15 | Vinculação de contas | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realAuth.ts:105,164 e server/db/migrations/018_auth_phase3.sql:25–38: remoção/link OAuth e identidades; teste de vínculo/revogação sem externo pendente. |
| 03-16 | Custom Claims | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realAuth.ts:148 e server/db/migrations/018_auth_phase3.sql:4: rota de autorização e coluna custom_claims; validar emissão e aplicação nas políticas. |
| 03-17 | Autenticação por telefone | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Parcial — externo adiado | server/routes/realAuth.ts:122–123 e server/db/migrations/018_auth_phase3.sql:13: OTP telefone com flag default false; transporte e custo externos adiados. |
| 03-18 | Autenticação empresarial SSO | Parcial | E02 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 03-19 | Ampliação dos provedores OAuth | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Parcial — externo adiado | server/auth/oauth.ts:5,78 e server/routes/realAuth.ts:165,167: cinco adaptadores localizados; ampliação não comprovada; FUTURO, não ativar. |
| 03-20 | Detecção inteligente de login suspeito | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 04. Storage — dossiê p. 18

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 04-01 | Buckets públicos e privados | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realStorage.ts:101–104 e server/storage/realStorageEngine.ts:83: buckets e isPublic; storage_buckets em migration 004:1; validar isolamento e UI. |
| 04-02 | Compatibilidade S3 e MinIO | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 04-03 | Upload e download | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realStorage.ts:106–107,177–178 e server/storage/realStorageEngine.ts:161,216: upload e stream; migration 004:8 registra objetos; teste real pendente. |
| 04-04 | Upload interrompido e retomável | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realStorage.ts:129–155 e server/db/migrations/019_storage_realtime_webhooks_phase4.sql:7–27: multipart persistente; testar retomada/restart. |
| 04-05 | URLs assinadas | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realStorage.ts:111,163,167,171–172: URLs assinadas e validação de token; escopo/expiração e teste pendentes. |
| 04-06 | Versionamento de arquivos | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realStorage.ts:109–110,175–176 e server/db/migrations/004_storage_metadata_persistence.sql:18: versões/restore; teste de integridade pendente. |
| 04-07 | Permissões de acesso | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realStorage.ts:109,111: verificação allowed em restauração e URL de upload; cobertura completa de permissões e negativos pendentes. |
| 04-08 | Limites de tamanho e formato | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/storage/realStorageEngine.ts:83 e server/routes/realStorage.ts:106: parâmetros fileSizeLimit/allowedMimeTypes e limite de corpo; testar enforcement e formatos. |
| 04-09 | Configuração CORS | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 04-10 | Expiração automática de arquivos | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realStorage.ts:161 e server/storage/realStorageEngine.ts:412: execução de lifecycle; agendamento, persistência e expiração real pendentes. |
| 04-11 | Redimensionamento de imagens | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realStorage.ts:162 e server/storage/realStorageEngine.ts:410: endpoint e transformImage; confirmar opções de tamanho, formatos e teste. |
| 04-12 | Conversão WebP, AVIF, JPEG e PNG | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/storage/realStorageEngine.ts:9,410: Sharp e transformação; comprovação individual dos quatro formatos e teste ainda pendentes. |
| 04-13 | Multipart nativo com streaming | Parcial | E02 | Completar / validar; Próprio; medir recursos | Parcial — estático | server/routes/realStorage.ts:129–155 e server/storage/realStorageEngine.ts:293,353: upload de partes e conclusão; streaming nativo end-to-end e memória pendentes. |
| 04-14 | CDN global integrada | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 04-15 | Verificação de arquivos maliciosos | Não identificado | E02 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 04-16 | Deduplicação inteligente | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 05. Realtime — dossiê p. 19

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 05-01 | WebSockets | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/realtime/websocketServer.ts:1,29 e server.ts:230: WebSocket registrado com caminho real se habilitado; teste de conexão pendente. |
| 05-02 | Eventos de alteração do banco | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/realtime/postgresCdc.ts:70–86,107–109,134–145: fonte CDC, emissão e status degradado sem WAL saudável; testar integração e modos. |
| 05-03 | Subscriptions | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/realtime/websocketServer.ts:149–153,237–253 e server/routes/realtime.ts:115: subscriptions; isolamento, filtros e teste pendentes. |
| 05-04 | Broadcast | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/realtime/websocketServer.ts:155–156,324–331 e server/realtime/realtimeEngine.ts:241–242: broadcast e métricas; teste e escopo pendentes. |
| 05-05 | Presence | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/realtime/websocketServer.ts:158–159,343 e server/routes/realtime.ts:180: presence; persistência distribuída e testes pendentes. |
| 05-06 | Canais privados | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 05-07 | Filtros de eventos | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/realtime/websocketServer.ts:245: validação de filtros de linha; semântica, autorização e teste pendentes. |
| 05-08 | Reconexão automática | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 05-09 | Redis Pub/Sub | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/realtime/realtimeTransport.ts:16–35: subscribe/publish Redis Pub/Sub e fallback single-instance; testar reconexão e multi-instância. |
| 05-10 | Controle de conexões | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/realtime/websocketServer.ts:46,63,93–94,253 e server/routes/realtime.ts:81: limite de conexões, tracking e subscriptions; testes de carga/revogação pendentes. |
| 05-11 | Rate limiting distribuído | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/realtime/websocketServer.ts:124–126,329: rate limit distribuído em mensagens/broadcast e recuperação diferenciada; teste de concorrência e falha Redis pendente. |
| 05-12 | Recuperação de eventos perdidos | Parcial | E02 | Completar / validar; Próprio; medir recursos | Parcial — teste localizado | server/tests/realtime-replay.integration.test.ts:29–45: teste de replay/ACK de evento após restart; aceite histórico reporta 12 conexões; nova execução e modalidades adicionais pendentes. |
| 05-13 | Sincronização offline | Não identificado | E02 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 05-14 | Comunicação multirregional | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 06. Offline Sync — dossiê p. 20

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 06-01 | Banco local no dispositivo | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 06-02 | Consulta sem conexão | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 06-03 | Escrita sem conexão | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 06-04 | Fila de operações pendentes | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 06-05 | Sincronização ao reconectar | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 06-06 | Resolução automática de conflitos | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 06-07 | Controle de versões dos registros | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 06-08 | Sincronização incremental | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 06-09 | Criptografia do cache local | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 06-10 | Sincronização offline de SQL e NoSQL | Proposto | E05 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 06-11 | Estratégias de conflitos personalizáveis | Proposto | E05 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 07. Functions — dossiê p. 21

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 07-01 | Funções de backend com executor isolado (perfil self-hosted) | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 07-02 | Executor isolado | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 07-03 | Variáveis de ambiente | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/functions.ts:205–213 e server/functions/persistentFunctionEngine.ts:213–226: variáveis e SQL persistente; escopo/execução pendentes. |
| 07-04 | Gerenciamento de segredos | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/functions.ts:193–201 e server/functions/persistentFunctionEngine.ts:195: gerenciamento de segredos; migration 007:56; criptografia, isolamento e teste pendentes. |
| 07-05 | Deploy e versionamento | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/functions.ts:166–170 e server/functions/persistentFunctionEngine.ts:174–188: versões/deploy; migration 007:27–42; somente testes descartáveis autorizados. |
| 07-06 | Rollback | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/functions.ts:174 e server/functions/persistentFunctionEngine.ts:189: rollback para versão; verificar consistência e recuperação. |
| 07-07 | Logs de execução | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/functions.ts:178 e server/functions/persistentFunctionEngine.ts:234: listagem de logs; migration 007:130; validar persistência, retenção e sigilo. |
| 07-08 | Limites de memória e tempo | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/functions/persistentFunctionEngine.ts:23,127–128: limites declarados e validação de memória/timeout; enforcement real e carga pendentes. |
| 07-09 | Execução por eventos | Parcial | E09 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 07-10 | Múltiplas linguagens de programação | Parcial | E09 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 07-11 | Deploy automático pelo GitHub | Parcial | FUTURO | Opcional, não obrigatório; Conta externa / limites | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 07-12 | Execução distribuída na borda (Edge) | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 07-13 | Escalonamento automático de funções | Não identificado | E09 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 08. API Gateway — dossiê p. 22

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 08-01 | REST API | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realRestApi.ts:14,134–171 e server.ts:117: REST montada fora de testMode; evidência histórica F09 600/600; novo teste por contrato pendente. |
| 08-02 | GraphQL | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/graphql.ts:14,255–260 e server.ts:118: GraphQL montado em modo real; persistência/isolamento e execução pendentes. |
| 08-03 | CRUD automático | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realRestApi.ts:138–171: endpoints GET/POST/PATCH/DELETE por tabela; validar CRUD e RLS. |
| 08-04 | API Keys | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 08-05 | Autorização JWT | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 08-06 | Paginação e filtros | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 08-07 | Consultas relacionais | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realRestApi.ts:42,82–108: relações e expansão com limite; contrato e teste de autorização pendentes. |
| 08-08 | Documentação OpenAPI | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 08-09 | Rate limiting | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realRestApi.ts:14 e server/routes/graphql.ts:14: middleware rateLimit; teste distribuído e concorrência pendentes. |
| 08-10 | GraphQL Persisted Queries | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/graphqlManagement.ts:45–53 e server/db/migrations/020_functions_developer_platform_phase5.sql:2–16: gerenciamento e tabela de persisted queries; execução por hash e testes pendentes. |
| 08-11 | Versionamento avançado de APIs | Parcial | E09 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 08-12 | Testador visual de endpoints | Parcial | E09 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 08-13 | Cache inteligente de APIs | Proposto | E09 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 09. Webhooks — dossiê p. 23

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 09-01 | Criação e gerenciamento de webhooks | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/webhooks.ts:12–15 e server/webhooks/webhookEngine.ts:114–126: CRUD e validação de destino; migration 019:29; testar persistência/escopo. |
| 09-02 | Eventos de banco de dados | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 09-03 | Eventos de autenticação | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 09-04 | Eventos de armazenamento | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/realStorage.ts:102,161: emissão de eventos bucket.created/lifecycle por webhookEngine; cobertura de outros eventos Storage e testes pendentes. |
| 09-05 | Eventos Realtime | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 09-06 | Assinatura HMAC-SHA256 | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/webhooks/webhookEngine.ts:208: createHmac sha256 com timestamp e corpo; teste de assinatura e replay pendentes. |
| 09-07 | Retentativas automáticas | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/webhooks/webhookEngine.ts:185–190 e server/db/migrations/019_storage_realtime_webhooks_phase4.sql:70: seleção por next_attempt_at e recuperação de processamento; verificar retry/backoff em ambiente descartável. |
| 09-08 | Histórico de entregas | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/webhooks.ts:18 e server/db/migrations/019_storage_realtime_webhooks_phase4.sql:50–72: histórico e tabela/index; validar escopo, persistência e UI. |
| 09-09 | Reenvio manual | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/webhooks.ts:19 e server/webhooks/webhookEngine.ts:173: replay manual; validar autorização/idempotência. |
| 09-10 | Rotação de segredos | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/webhooks.ts:16 e server/webhooks/webhookEngine.ts:138: rotação de segredo; validar efeito e isolamento. |
| 09-11 | Proteção SSRF | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/webhooks/webhookEngine.ts:79,116,126,212: validação de URL em criação/alteração/envio; negativos e política de egress pendentes. |
| 09-12 | Editor visual de automações | Proposto | E09 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 10. Queues & Cron — dossiê p. 24

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 10-01 | Agendamento Cron | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/functions.ts:217–226 e server/functions/persistentFunctionEngine.ts:280: CRUD cron; migration 007:82; testar agendamento e falha. |
| 10-02 | Filas de processamento | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/functions.ts:230–236 e server/functions/persistentFunctionEngine.ts:302–305: filas e enqueue; migration 007:97–107; persistência/concorrência pendentes. |
| 10-03 | Gerenciamento de jobs | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/functions.ts:235–240 e server/functions/persistentFunctionEngine.ts:305–310: jobs/listagem/retry; testar status e lease. |
| 10-04 | Retentativas | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/functions.ts:240 e server/functions/persistentFunctionEngine.ts:54,310: retry e maxAttempts/attempts; política automática e testes pendentes. |
| 10-05 | Dead-letter queues | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/functions/persistentFunctionEngine.ts:107: status dead_letter consultado; fluxo de transição e DLQ real pendentes. |
| 10-06 | Controle de falhas | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 10-07 | Prioridade configurável de tarefas | Parcial | E09 | Completar / validar; Próprio; medir recursos | Parcial — estático | server/functions/persistentFunctionEngine.ts:54,305: prioridade persistida no modelo e opção enqueue; ordem real de processamento e testes pendentes. |
| 10-08 | Dependências entre tarefas | Não identificado | E09 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 10-09 | Workflows com múltiplas etapas | Proposto | E09 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 10-10 | Editor visual de fluxos | Proposto | E09 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 11. Hosting — dossiê p. 25

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 11-01 | Hospedagem de sites estáticos | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/hosting.ts:94–113 e server/platform/hostingEngine.ts:536: resolução pública de arquivos; montagem server.ts:132. Validar conteúdo, cache, escopo e regressão. |
| 11-02 | Deploy de aplicações | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/hosting.ts:166–191 e server/platform/hostingEngine.ts:270,360–391: início, upload e finalização de artefato. Build de aplicação não demonstrado; não executar deploy. |
| 11-03 | Domínios personalizados | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/hosting.ts:206–209 e server/platform/hostingEngine.ts:463–500: cadastro/verificação/autorização de domínio; migration 021:6–25. DNS real adiado. |
| 11-04 | Certificados TLS/SSL | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | deploy/Caddyfile:3–4,26–36 e server/routes/hosting.ts:153: TLS sob demanda com autorização; certificado público e operação pendentes Fase 10. |
| 11-05 | Histórico de versões | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/hosting.ts:165 e server/platform/hostingEngine.ts:267–281: consulta e incremento de versões persistidas; UI e retenção a validar. |
| 11-06 | Rollback | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/hosting.ts:192 e server/platform/hostingEngine.ts:422–450: ativação de versão e supersedência; testar reativação anterior e recuperação. |
| 11-07 | URLs de preview | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/hosting.ts:101,193 e server/platform/hostingEngine.ts:541–555: emissão e resolução de preview com ticket; validar validade/isolamento. |
| 11-08 | Redirects e rewrites | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/hostingEngine.ts:85–116,521–522 e server/routes/hosting.ts:164: validação e resolução de redirects/rewrites; testes de comportamento e escopo pendentes. |
| 11-09 | Integração automática com GitHub | Parcial | FUTURO | Opcional, não obrigatório; Conta externa / limites | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 11-10 | CDN global | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente — futuro | deploy/Caddyfile:11,20,36: proxy local localizado; CDN global não comprovada nesta inspeção; FUTURO, sem contratar. |
| 11-11 | Server-Side Rendering (SSR) | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 11-12 | Builds gerenciados por framework | Não identificado | E09 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 11-13 | Templates de sites e aplicativos | Proposto | E09 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 12. Media Services — dossiê p. 26

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 12-01 | Redimensionamento de imagens | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/storage/realStorageEngine.ts:9,410 e server/routes/realStorage.ts:162: Sharp e endpoint de transformação; confirmar parâmetros e limites com teste. |
| 12-02 | Corte e rotação | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 12-03 | Conversão de formatos | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/storage/realStorageEngine.ts:9,410: motor de transformação localizado; validar formatos de saída e integridade. |
| 12-04 | Compressão de imagens | Existente | E09 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 12-05 | Geração automática de thumbnails | Parcial | E09 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 12-06 | Geração de avatares | Não identificado | E09 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 12-07 | Geração de QR Codes | Não identificado | E09 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 12-08 | Transcodificação de vídeos | Não identificado | E09 | Prototipar apenas se couber; Capacidade condicionada | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 12-09 | Processamento de áudio | Não identificado | E09 | Prototipar apenas se couber; Capacidade condicionada | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 12-10 | Streaming adaptativo HLS/DASH | Não identificado | E09 | Prototipar apenas se couber; Capacidade condicionada | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 12-11 | Processamento automático por eventos | Proposto | E09 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 13. Push Notifications — dossiê p. 27

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 13-01 | Segmentação de usuários | Existente | E06 | Adaptar para transporte próprio; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:161–168,244 e server/platform/messagingEngine.ts:209–215: segmentos e seleção de audiência; entrega própria/escopo pendentes. |
| 13-02 | Agendamento | Existente | E06 | Adaptar para transporte próprio; Próprio; medir recursos | Parcial — estático | server/platform/messagingEngine.ts:179–192,262: registro e seleção por scheduled_at; entrega e persistência após restart não reexecutadas. |
| 13-03 | Templates | Existente | E06 | Adaptar para transporte próprio; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:227–230 e server/db/migrations/022_advanced_platform_phase7.sql:203–218: templates por canal e campanhas; integrar transporte próprio. |
| 13-04 | Integração FCM | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Parcial — externo adiado | server/platform/messagingEngine.ts:50–51,206: depende de credencial FCM; não ativar, provar bloqueio no perfil independente. |
| 13-05 | Registro de dispositivos | Parcial | E06 | Adaptar para transporte próprio; Próprio; medir recursos | Parcial — estático | server/platform/messagingEngine.ts:137: INSERT de dispositivo com escopo; contrato/rota/revogação e teste real pendentes. |
| 13-06 | Notificações individuais | Parcial | E06 | Adaptar para transporte próprio; Próprio; medir recursos | Parcial — estático | server/platform/messagingEngine.ts:209–215: seleção por userId/deviceIds; entrega independente, ACK e revogação pendentes. |
| 13-07 | Notificações em massa | Parcial | E06 | Adaptar para transporte próprio; Próprio; medir recursos | Parcial — estático | server/platform/messagingEngine.ts:213–215: seleção por lista de usuários/plataforma/dispositivos; transporte próprio e carga pendentes. |
| 13-08 | Web Push independente | Parcial | FUTURO | Adiar / avaliar dependência; Serviço do navegador | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 13-09 | Histórico e métricas de entrega | Parcial | E06 | Adaptar para transporte próprio; Próprio; medir recursos | Parcial — estático | server/platform/messagingEngine.ts:88–93,241–242: contadores persistidos de tentativa/entrega/falha; comprovar sem FCM e distinguir ACK. |
| 13-10 | Integração direta com Apple APNs | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 13-11 | Provedores alternativos de envio | Proposto | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 13-12 | Seleção automática de canais | Proposto | E06 | Adaptar para transporte próprio; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 14. E-mail — dossiê p. 28

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 14-01 | Templates personalizados | Existente | E06 | Verificar / preservar; SMTP próprio; domínio e rede na implantação | Parcial — estático | server/platform/advancedPlatformEngine.ts:227–228 e server/db/migrations/022_advanced_platform_phase7.sql:203–218: templates email com assunto/corpo; server/routes/advancedPlatform.ts:82–83; renderização e SMTP local pendentes. |
| 14-02 | Campanhas | Existente | E06 | Verificar / preservar; SMTP próprio; domínio e rede na implantação | Parcial — estático | server/platform/advancedPlatformEngine.ts:229–230,244 e server/routes/advancedPlatform.ts:84–87: CRUD/envio de campanhas; SMTP local e idempotência pendentes. |
| 14-03 | Agendamento de envios | Existente | E06 | Verificar / preservar; SMTP próprio; domínio e rede na implantação | Parcial — estático | server/platform/advancedPlatformEngine.ts:230 e server/db/migrations/022_advanced_platform_phase7.sql:241: scheduled_at e índice de fila; execução/restart pendentes. |
| 14-04 | Verificação de contatos | Existente | E06 | Verificar / preservar; SMTP próprio; domínio e rede na implantação | Parcial — estático | server/platform/advancedPlatformEngine.ts:244 e server/routes/advancedPlatform.ts:86: seleção exige email_verified; confirmar fluxo de verificação e entrega em caixa local. |
| 14-05 | Integração SMTP | Parcial | E06 | Completar / validar; SMTP próprio; domínio e rede na implantação | Parcial — estático | server/auth/emailService.ts:1,26–27: Nodemailer e SMTP_HOST requerido; MTA local e testes de entrega pendentes. |
| 14-06 | E-mails de autenticação | Parcial | E06 | Completar / validar; SMTP próprio; domínio e rede na implantação | Parcial — estático | server/auth/emailService.ts:41,51 e server/routes/realAuth.ts:110–111: verificação e boas-vindas; SMTP local e teste pendentes. |
| 14-07 | Recuperação de senha | Parcial | E06 | Completar / validar; SMTP próprio; domínio e rede na implantação | Parcial — estático | server/auth/emailService.ts:46 e server/routes/realAuth.ts:112–113: reset; teste local e consumo único pendentes. |
| 14-08 | E-mails transacionais | Parcial | E06 | Completar / validar; SMTP próprio; domínio e rede na implantação | Parcial — estático | server/auth/emailService.ts:36–37,55: envio genérico e alerta; entrega local, limites e bounce pendentes. |
| 14-09 | Gerenciamento de descadastros | Parcial | E06 | Completar / validar; SMTP próprio; domínio e rede na implantação | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 14-10 | Editor visual de e-mails | Não identificado | E06 | Investigar / implementar; SMTP próprio; domínio e rede na implantação | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 14-11 | Métricas de abertura e cliques | Não identificado | E06 | Investigar / implementar; SMTP próprio; domínio e rede na implantação | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 14-12 | Múltiplos provedores simultâneos | Proposto | E06 | Avaliar / implementar; SMTP próprio; domínio e rede na implantação | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 15. SMS — dossiê p. 29

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 15-01 | Campanhas e segmentação | Existente | FUTURO | Adiar / desativar; Operadora / custo por uso | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:230,244: canal sms e seleção de audiência; sem executar; custo de operadora adiado. |
| 15-02 | Agendamento | Existente | FUTURO | Adiar / desativar; Operadora / custo por uso | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:230 e server/db/migrations/022_advanced_platform_phase7.sql:241: agendamento por campanha inclui sms; transporte desativado no plano. |
| 15-03 | Templates | Existente | FUTURO | Adiar / desativar; Operadora / custo por uso | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:228: templates aceitam sms; não ativar envio. |
| 15-04 | Integração Twilio | Parcial | FUTURO | Adiar / desativar; Operadora / custo por uso | Parcial — externo adiado | server/auth/smsService.ts:11–19: Twilio exige configuração externa; não contratar nem enviar. |
| 15-05 | SMS de autenticação | Parcial | FUTURO | Adiar / desativar; Operadora / custo por uso | Parcial — externo adiado | server/routes/realAuth.ts:122–123 e server/auth/smsService.ts:19: OTP por telefone; não chamar provedor. |
| 15-06 | Códigos OTP | Parcial | FUTURO | Adiar / desativar; Operadora / custo por uso | Parcial — externo adiado | server/auth/smsService.ts:19: método sendOtp; validar bloqueio no perfil independente. |
| 15-07 | Mensagens transacionais | Parcial | FUTURO | Adiar / desativar; Operadora / custo por uso | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:244 e server/auth/smsService.ts:12–16: envio genérico sms; operação externa adiada. |
| 15-08 | Relatórios avançados de entrega | Parcial | FUTURO | Adiar / desativar; Operadora / custo por uso | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:244: contadores agregado de campanha; relatórios avançados por entrega não demonstrados; FUTURO. |
| 15-09 | Provedores alternativos | Não identificado | FUTURO | Adiar / desativar; Operadora / custo por uso | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 15-10 | Roteamento por custo e disponibilidade | Proposto | FUTURO | Adiar / desativar; Operadora / custo por uso | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 16. In-App Messaging — dossiê p. 30

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 16-01 | Segmentação de usuários | Existente | E06 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:161–168,179–183: segmentos e regras; integração ao canal in-app e teste Android pendentes. |
| 16-02 | Campanhas integradas ao Analytics | Parcial | E06 | Completar / validar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:230,244 e server/routes/advancedPlatform.ts:84–86: campanhas e audiência; ligação com eventos Analytics/in-app não comprovada. |
| 16-03 | Mensagens exibidas dentro do aplicativo | Não identificado | E06 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 16-04 | Pop-ups personalizados | Não identificado | E06 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 16-05 | Banners e cards | Não identificado | E06 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 16-06 | Mensagens acionadas por eventos | Não identificado | E06 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 16-07 | Controle de frequência | Não identificado | E06 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 16-08 | Editor visual de mensagens | Não identificado | E06 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 16-09 | Testes A/B de mensagens | Proposto | E06 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 16-10 | Central unificada de comunicação | Proposto | E06 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 17. Product Analytics — dossiê p. 31

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 17-01 | Registro de eventos | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/advancedPlatform.ts:34 e server/platform/advancedPlatformEngine.ts:197, server/db/migrations/022_advanced_platform_phase7.sql:86–101: ingestão em lote e SQL; testar captura Android, privacidade e persistência. |
| 17-02 | Usuários e sessões | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:197–198: subject_id/session_id, contagens distintas; validar semântica e SDK. |
| 17-03 | Funis de conversão | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:199: cálculo de funil a partir de analytics_events; captura móvel, rota/UI e teste de métricas pendentes. |
| 17-04 | Retenção D1, D7 e D30 | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:201: cálculo de coortes D1/D7/D30; captura móvel, contrato e teste pendentes. |
| 17-05 | Análise por coortes | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:201 e server/routes/advancedPlatform.ts:59: coortes D1/D7/D30; reproduzir cálculo e janela temporal. |
| 17-06 | Métricas diárias | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:198 e src/brisabase/services/advancedPlatformService.ts:9: agrupamento diário e cliente console; testar dados reais. |
| 17-07 | Segmentação | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:161–168,197: segmentos e propriedades de usuário; integração de filtro Analytics e teste pendentes. |
| 17-08 | Analytics em tempo real | Parcial | E07 | Completar / validar; Próprio; medir recursos | Parcial — estático | server/routes/advancedPlatform.ts:34,57 e server/platform/advancedPlatformEngine.ts:197–198: ingestão e consultas; streaming instantâneo não demonstrado. |
| 17-09 | Eventos móveis automáticos | Parcial | E07 | Completar / validar; Próprio; medir recursos | Parcial — estático | server/routes/advancedPlatform.ts:34 e server/platform/advancedPlatformEngine.ts:197: endpoint genérico de eventos; captura automática Android não demonstrada. |
| 17-10 | Atribuição de campanhas | Não identificado | E07 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 17-11 | Análise de receita dos aplicativos | Não identificado | E07 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 17-12 | Dashboards personalizáveis | Proposto | E07 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 18. App Quality — dossiê p. 32

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 18-01 | Registro de crashes | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:204 e server/routes/advancedPlatform.ts:35, server/db/migrations/022_advanced_platform_phase7.sql:103–122: ingestão do tipo crash e persistência; captura real Android e testes pendentes. |
| 18-02 | Registro de erros | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:204 e server/routes/advancedPlatform.ts:35, server/db/migrations/022_advanced_platform_phase7.sql:103–122: ingestão do tipo error e persistência; captura real Android e testes pendentes. |
| 18-03 | Registro de ANRs | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:204 e server/routes/advancedPlatform.ts:35, server/db/migrations/022_advanced_platform_phase7.sql:103–122: ingestão do tipo anr e persistência; captura real Android e testes pendentes. |
| 18-04 | Stack traces | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:204 e server/db/migrations/022_advanced_platform_phase7.sql:114: stack persistida; recuperação no console, simbolicação e privacidade pendentes. |
| 18-05 | Usuários afetados | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:205: usuários distintos por tipo e release; validar cardinalidade e privacidade. |
| 18-06 | Monitoramento de latência | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:204–205 e server/db/migrations/022_advanced_platform_phase7.sql:115: duration_ms e agregação de desempenho; captura real e teste pendentes. |
| 18-07 | Indicadores P95 | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:205: percentile_cont(0.95) sobre durações; validar amostra e unidade. |
| 18-08 | Saúde das versões | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:205 e src/brisabase/services/advancedPlatformService.ts:10: saúde agregada por release; integração ao artefato e teste pendentes. |
| 18-09 | Captura automática por SDK móvel | Parcial | E07 | Completar / validar; Próprio; medir recursos | Parcial — estático | server/routes/advancedPlatform.ts:35 e server/platform/advancedPlatformEngine.ts:204: ingestão aceita telemetria, não comprova SDK móvel automático. |
| 18-10 | Agrupamento inteligente de falhas | Parcial | E07 | Completar / validar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:205: agrupamento por tipo, release e nome de desempenho; agrupamento inteligente por causa não demonstrado. |
| 18-11 | Simbolicação de falhas nativas | Não identificado | E07 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 18-12 | Rastreamento automático de inicialização | Não identificado | E07 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 18-13 | Diagnóstico de erros com IA | Proposto | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 19. Remote Config — dossiê p. 33

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 19-01 | Configuração sem atualizar o aplicativo | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/advancedPlatform.ts:32 e server/platform/advancedPlatformEngine.ts:179–186: avaliação remota por API; consumo Android sem atualização pendente. |
| 19-02 | Parâmetros versionados | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:171 e server/db/migrations/022_advanced_platform_phase7.sql:28: versão incrementada em alteração; histórico/rollback e teste pendentes. |
| 19-03 | Condições de configuração | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:171,181–183: condições persistidas e avaliação de regras; validar precedência. |
| 19-04 | Segmentação | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:161–168,181–185: segmentos usados em avaliação; isolamento e testes pendentes. |
| 19-05 | Feature Flags | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:174–185 e server/routes/advancedPlatform.ts:48–50: CRUD/eval de feature flags; teste real pendente. |
| 19-06 | Rollout gradual | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:175,185 e server/db/migrations/022_advanced_platform_phase7.sql:43: rollout por basis points e bucket; estabilidade e amostragem pendentes. |
| 19-07 | Configuração por usuário | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:179–185: avaliação por subjectId/atributos; validar identidade e contrato Android. |
| 19-08 | Ambientes separados | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:180 e server/db/migrations/022_advanced_platform_phase7.sql:34,52: consultas por project_id/environment_id; negativos entre ambientes pendentes. |
| 19-09 | Cache local e fallback no SDK | Parcial | E07 | Completar / validar; Próprio; medir recursos | Parcial — estático | server/routes/advancedPlatform.ts:32: avaliação disponível online; cache e fallback Android não demonstrados. |
| 19-10 | Atualização instantânea por Realtime | Parcial | E07 | Completar / validar; Próprio; medir recursos | Parcial — estático | server/routes/advancedPlatform.ts:32,45–50: endpoints HTTP; atualização instantânea por Realtime não demonstrada. |
| 19-11 | Desativação automática de recursos instáveis | Proposto | E07 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 20. Experiments — dossiê p. 34

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 20-01 | Criação de experimentos | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/routes/advancedPlatform.ts:53–54 e server/platform/advancedPlatformEngine.ts:190–191: cadastro/lista e tabela server/db/migrations/022_advanced_platform_phase7.sql:54; teste pendente. |
| 20-02 | Múltiplas variantes | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:191: duas a vinte variantes; teste de validação e UI pendentes. |
| 20-03 | Distribuição percentual | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:191,193: pesos totalizando 10000 basis points e seleção por bucket; teste de distribuição pendente. |
| 20-04 | Atribuição persistente de participantes | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:193 e server/db/migrations/022_advanced_platform_phase7.sql:75–84: consulta/insert com conflito por sujeito; concorrência e estabilidade a testar. |
| 20-05 | Métricas de conversão | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:194 e server/routes/advancedPlatform.ts:56: métricas de conversão por variante; teste com dados e atribuição pendentes. |
| 20-06 | Seleção da variante vencedora | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:192: aceita winnerVariant dentre variantes; seleção estatística automática não comprovada. |
| 20-07 | Pausa e encerramento | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:192 e server/routes/advancedPlatform.ts:55: status paused/completed/cancelled; validar transições e UI. |
| 20-08 | Significância estatística avançada | Parcial | E07 | Completar / validar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:194: métricas de conversão; significância estatística avançada não demonstrada. |
| 20-09 | Experimentos multivariados | Não identificado | E07 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 20-10 | Otimização automática de variantes | Proposto | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 21. App Distribution — dossiê p. 35

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 21-01 | Cadastro de versões | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:208 e server/routes/advancedPlatform.ts:65, server/db/migrations/022_advanced_platform_phase7.sql:124–137: cadastro persistente de release; teste de escopo pendente. |
| 21-02 | Armazenamento dos artefatos | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:208: valida referência existente no Storage; upload/hash/assinatura do APK ainda não comprovados. |
| 21-03 | Histórico de releases | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:207–208 e server/routes/advancedPlatform.ts:64–65: listagem/criação de releases; retenção e histórico UI pendentes. |
| 21-04 | Saúde das versões | Existente | E07 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:205: métricas por release; correlação com distribuição e teste pendentes. |
| 21-05 | Distribuição completa de APK/AAB | Parcial | E07 | Completar / validar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:208: cadastro de platform e referência de artefato; instalação APK/AAB, assinatura e distribuição real pendentes. |
| 21-06 | Distribuição de versões iOS | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente — futuro | server/platform/advancedPlatformEngine.ts:208: platform genérico; distribuição iOS não demonstrada e adiada. |
| 21-07 | Grupos de testadores | Parcial | E07 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 21-08 | Convites por e-mail | Parcial | E07 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 21-09 | Notificação de nova versão | Parcial | E07 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 21-10 | Feedback dentro do aplicativo | Não identificado | E07 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 21-11 | Integração com lojas de aplicativos | Proposto | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 22. Device Test Lab — dossiê p. 36

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 22-01 | Emuladores Android na nuvem | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 22-02 | Testes em aparelhos Android reais | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 22-03 | Testes em simuladores iOS | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 22-04 | Testes em iPhones reais | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 22-05 | Múltiplas versões de sistemas operacionais | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 22-06 | Diferentes resoluções de tela | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 22-07 | Testes automatizados de interface | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 22-08 | Testes exploratórios automatizados | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 22-09 | Gravação dos testes em vídeo | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 22-10 | Capturas de tela | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 22-11 | Relatórios de falhas | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 22-12 | Testes de consumo de memória | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 22-13 | Testes de desempenho e bateria | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 22-14 | Simulação de condições de rede | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 22-15 | Testes automatizados após cada deploy | Proposto | E10 | Avaliar / implementar; Hardware existente; condicionado | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 22-16 | Diagnóstico assistido por IA | Proposto | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 23. Search, Vector & RAG — dossiê p. 37

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 23-01 | Busca textual Full-text Search | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:215: to_tsvector/plainto_tsquery/ts_rank; índices, rota/UI e testes de relevância pendentes. |
| 23-02 | Índices GIN | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/db/migrations/022_advanced_platform_phase7.sql:169: índice GIN de texto; execução e plano de consulta pendentes. |
| 23-03 | Armazenamento de embeddings | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/db/migrations/022_advanced_platform_phase7.sql:163 e server/platform/advancedPlatformEngine.ts:213: array DOUBLE PRECISION e upsert de embedding; dimensão/isolamento/relevância pendentes. |
| 23-04 | Similaridade por cosseno | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:99,215: cosine e seleção limitada por MAX_VECTOR_SCAN_DOCUMENTS; teste de relevância e escala pendentes. |
| 23-05 | Busca híbrida | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:215: combina FTS/cosseno em modo hybrid; contrato e relevância pendentes. |
| 23-06 | Metadados de documentos | Existente | E03 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/db/migrations/022_advanced_platform_phase7.sql:162 e server/platform/advancedPlatformEngine.ts:213: metadata JSONB em documentos; filtros e teste pendentes. |
| 23-07 | RAG integrado | Existente | FUTURO | Adiar geração por IA; Modelos / capacidade | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:223 e server/routes/advancedPlatform.ts:39,79: RAG usa embedding e chat de provedores; manter geração desativada. |
| 23-08 | Motor vetorial dedicado com pgvector | Parcial | E03 | Implementar extensão nativa; Próprio; medir recursos | Pendente — implementação não comprovada | server/platform/advancedPlatformEngine.ts:215: varredura limitada e cosseno em código; pgvector nativo não demonstrado por este motor; revisar schema, índices e testes. |
| 23-09 | Busca semântica em grande escala | Parcial | E03 | Completar / validar; Próprio; medir recursos | Parcial — estático | server/platform/advancedPlatformEngine.ts:215 e server/tests/advanced-platform-phase7-contract.test.cjs:26: varredura de até 500 documentos; busca em escala não comprovada. |
| 23-10 | Índices vetoriais HNSW e IVFFlat | Não identificado | E03 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 23-11 | Indexação automática de documentos | Proposto | E03 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 23-12 | Pesquisa unificada em SQL, NoSQL e arquivos | Proposto | E03 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 24. AI Gateway — dossiê p. 38

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 24-01 | Gateway compatível com OpenAI | Existente | FUTURO | Adiar / desativar; Externo ou capacidade extra | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:221: chamada chat/completions compatível; escopo FUTURO, sem chamadas; comprovar bloqueio independente. |
| 24-02 | Configuração de provedores | Existente | FUTURO | Adiar / desativar; Externo ou capacidade extra | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:218–220: CRUD de provedores com configuração; escopo FUTURO, sem chamadas; comprovar bloqueio independente. |
| 24-03 | Chaves de API criptografadas | Existente | FUTURO | Adiar / desativar; Externo ou capacidade extra | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:219: encryptSecret para chave de provedor; escopo FUTURO, sem chamadas; comprovar bloqueio independente. |
| 24-04 | Geração de texto | Existente | FUTURO | Adiar / desativar; Externo ou capacidade extra | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:221: geração via HTTP; escopo FUTURO, sem chamadas; comprovar bloqueio independente. |
| 24-05 | Geração de embeddings | Existente | FUTURO | Adiar / desativar; Externo ou capacidade extra | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:222: geração de embeddings via HTTP; escopo FUTURO, sem chamadas; comprovar bloqueio independente. |
| 24-06 | Integração RAG | Existente | FUTURO | Adiar / desativar; Externo ou capacidade extra | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:223: RAG combina busca e geração; escopo FUTURO, sem chamadas; comprovar bloqueio independente. |
| 24-07 | Controle de tokens e custos | Existente | FUTURO | Adiar / desativar; Externo ou capacidade extra | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:221–224: tokens, pricing e cost_usd registrados; escopo FUTURO, sem chamadas; comprovar bloqueio independente. |
| 24-08 | Monitoramento de latência | Existente | FUTURO | Adiar / desativar; Externo ou capacidade extra | Parcial — externo adiado | server/platform/advancedPlatformEngine.ts:221–224: latency_ms persistida e agregada; escopo FUTURO, sem chamadas; comprovar bloqueio independente. |
| 24-09 | Geração de imagens | Parcial | FUTURO | Adiar / desativar; Externo ou capacidade extra | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 24-10 | Modelos multimodais | Parcial | FUTURO | Adiar / desativar; Externo ou capacidade extra | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 24-11 | Modelos locais de IA | Não identificado | FUTURO | Adiar / desativar; Externo ou capacidade extra | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 24-12 | Transcrição e geração de áudio | Não identificado | FUTURO | Adiar / desativar; Externo ou capacidade extra | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 24-13 | Suporte avançado a agentes de IA | Não identificado | FUTURO | Adiar / desativar; Externo ou capacidade extra | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 24-14 | Roteamento inteligente entre modelos | Proposto | FUTURO | Adiar / desativar; Externo ou capacidade extra | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 24-15 | Assistente integrado ao painel | Proposto | FUTURO | Adiar / desativar; Externo ou capacidade extra | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 25. Developer Tools — dossiê p. 39

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 25-01 | SDK JavaScript/TypeScript | Existente | E04 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 25-02 | CLI oficial | Existente | E04 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 25-03 | Geração de tipos TypeScript | Existente | E04 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 25-04 | Documentação OpenAPI | Existente | E04 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 25-05 | Gerenciamento de migrations | Existente | E04 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 25-06 | Gerenciamento por terminal | Existente | E04 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 25-07 | Ambiente local Docker | Existente | E04 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 25-08 | SDK Android/Kotlin | Parcial | E04 | Completar / validar; Próprio; medir recursos | Preview — estático | developer/sdk/generator.ts:7,11,20: Kotlin classificado preview; SDK real, build, contrato e APK pendentes. |
| 25-09 | SDK iOS/Swift | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Preview — futuro | developer/sdk/generator.ts:7,11: Swift preview; não ativar iOS neste ciclo. |
| 25-10 | SDK Flutter/Dart | Parcial | FUTURO | Adiar SDK adicional; Sem licença obrigatória; esforço futuro | Preview — futuro | developer/sdk/generator.ts:7,11: Flutter preview; não tratar como SDK distribuído. |
| 25-11 | SDK Python | Parcial | FUTURO | Adiar SDK adicional; Sem licença obrigatória; esforço futuro | Preview — futuro | developer/sdk/generator.ts:7,11: Python preview; não tratar como SDK distribuído. |
| 25-12 | SDK React Native | Parcial | FUTURO | Adiar SDK adicional; Sem licença obrigatória; esforço futuro | Preview — futuro | developer/sdk/generator.ts:7,11: React Native preview; não tratar como SDK distribuído. |
| 25-13 | SDK PHP | Parcial | FUTURO | Adiar SDK adicional; Sem licença obrigatória; esforço futuro | Preview — futuro | developer/sdk/generator.ts:7,11: PHP preview; não tratar como SDK distribuído. |
| 25-14 | SDK Go e .NET | Parcial | FUTURO | Adiar SDK adicional; Sem licença obrigatória; esforço futuro | Preview — futuro | developer/sdk/generator.ts:7,11: Go/C# preview; não tratar como SDK distribuído. |
| 25-15 | Emuladores integrados de serviços | Parcial | E04 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 25-16 | Gerador de código de integração | Parcial | E04 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 25-17 | Servidor MCP para agentes de IA | Não identificado | FUTURO | Adiar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 25-18 | Marketplace de extensões | Proposto | E04 | Evoluir base inicial; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 25-19 | Playground interativo de APIs | Proposto | E04 | Evoluir base inicial; Próprio; medir recursos | Parcial — estático | developer/playground.ts:8: executa alguns serviços; API/Realtime retornam instrução/metadados; contratos, escopo e testes pendentes. |
## 26. Migration Center — dossiê p. 40

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 26-01 | Importação CSV e JSON | Existente | E08 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 26-02 | Exportação de dados | Existente | E08 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 26-03 | Importação PostgreSQL | Parcial | E08 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 26-04 | Migração assistida do Firebase | Não identificado | E08 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 26-05 | Migração assistida do Supabase | Não identificado | E08 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 26-06 | Migração assistida do Appwrite | Não identificado | E08 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 26-07 | Migração de usuários autenticados | Não identificado | E08 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 26-08 | Migração de arquivos e buckets | Não identificado | E08 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 26-09 | Migração de regras de segurança | Não identificado | E08 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 26-10 | Conversão de estruturas de dados | Não identificado | E08 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 26-11 | Validação de integridade pós-migração | Proposto | E08 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 26-12 | Migração incremental com redução de downtime | Proposto | E08 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 26-13 | Relatório de compatibilidade antes da migração | Proposto | E08 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 27. Security Center — dossiê p. 41

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 27-01 | Isolamento entre organizações e projetos | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-02 | RLS e políticas de acesso | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-03 | RBAC e funções personalizadas | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-04 | Criptografia de segredos | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-05 | Rotação de chaves | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-06 | Proteção contra brute force | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-07 | Proteção CORS e CSRF aplicável | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-08 | Proteção SSRF | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-09 | Auditoria de atividades | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-10 | Análise de dependências | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-11 | CodeQL | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-12 | SBOM | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-13 | IP Allowlist | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-14 | Integração SIEM | Parcial | FUTURO | Proteção local agora; serviço gerenciado adiado; Infraestrutura externa para mitigação ampla | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-15 | Firewall de aplicações integrado | Parcial | E02 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-16 | Proteção DDoS gerenciada | Parcial | FUTURO | Proteção local agora; serviço gerenciado adiado; Infraestrutura externa para mitigação ampla | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-17 | App Attestation semelhante ao App Check | Não identificado | E02 | Investigar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-18 | Detecção de anomalias | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 27-19 | Recomendações automáticas de segurança | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 28. Backup & Recovery — dossiê p. 42

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 28-01 | Backups automáticos | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 28-02 | Agendamento | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 28-03 | Criptografia de backups | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 28-04 | Verificação de integridade | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 28-05 | Retenção configurável | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 28-06 | Histórico de backups | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 28-07 | Simulação de recuperação | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 28-08 | Restauração do banco | Parcial | E02 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 28-09 | Point-in-Time Recovery (PITR) | Parcial | E02 | Substituir por PITR próprio; Próprio; medir recursos | Parcial — externo condicionado | server/routes/platformPitr.ts:5,32,48–52: Neon provider e exigência de certificação antes de restore; WAL/PITR próprio não comprovado; manter inativo. |
| 28-10 | Recuperação granular de tabelas | Parcial | E02 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 28-11 | Recuperação de arquivos | Parcial | E02 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 28-12 | Restauração entre regiões | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 28-13 | Recuperação completa e coordenada do projeto | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 29. Infrastructure & Cloud — dossiê p. 43

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 29-01 | Self-Hosted | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-02 | Ambiente local Docker | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-03 | Perfil Enterprise | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-04 | PostgreSQL externo | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-05 | Redis externo | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-06 | Storage S3 externo | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-07 | Monitoramento de serviços | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-08 | Health Checks | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-09 | Logs operacionais | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-10 | Status Page | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-11 | Gerenciamento de incidentes | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-12 | Infrastructure as Code | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-13 | Integração Terraform | Parcial | E02 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-14 | Alta disponibilidade gerenciada | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-15 | Provisionamento automático de projetos | Parcial | E02 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-16 | Auto Scaling | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Parcial — estático / futuro | server/infrastructure/autoscaler.ts:7–13: políticas, decisões e marcação aplicada; não comprova provisionamento ou HA real; adiar. |
| 29-17 | Multi-AZ | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-18 | Infraestrutura multirregional | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-19 | Gerenciamento inteligente de recursos | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 29-20 | Otimização automática de custos | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
## 30. Billing & Enterprise — dossiê p. 44

| ID | Item original | Status PDF | Etapa | Ação / dependência | Status auditado | Evidência individual / lacuna |
|---|---|---|---|---|---|---|
| 30-01 | Plano Free | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-02 | Estrutura de planos Pro, Team e Enterprise | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-03 | Controle de consumo | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-04 | Quotas de utilização | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Parcial — estático | server/billing/projectQuotas.ts:5–20: limites storage/API e aviso DB; validar enforcement e concorrência; demais recursos pendentes. |
| 30-05 | Ledger de consumo | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-06 | Organizações e equipes | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-07 | Permissões administrativas | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-08 | Domínios empresariais verificados | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-09 | Custom Roles | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-10 | Compliance Center | Existente | E02 | Verificar / preservar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-11 | OIDC | Parcial | E02 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-12 | SAML SSO | Parcial | E02 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-13 | SCIM | Parcial | E02 | Completar / validar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-14 | Integração de pagamentos Paddle | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-15 | Assinaturas e faturas | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-16 | Portal de clientes | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-17 | Alertas preventivos de cobrança | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-18 | Simulador de custos | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-19 | Orçamento máximo por projeto | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
| 30-20 | Relatórios financeiros personalizados | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos | Pendente | Não comprovado individualmente; auditar no SHA base. |
