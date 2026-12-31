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
