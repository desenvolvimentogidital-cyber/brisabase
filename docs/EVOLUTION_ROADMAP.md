# BrisaBase Cloud — Plano mestre E01–E11

Fase 09 homologada tecnicamente em ambiente descartável (31/12/2026), candidato `1.0.1-beta.1`, SHA `c36ca0c24c79d420c6beb09d5e3266fa366a662a`, [PR #68 aberta e sem merge](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68), [aceite registrado](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68#issuecomment-8260844200). Main não promovida. Fases operacionais 10/11 adiadas; E01–E11 são o ciclo de evolução, não certificação de produção. Sem contratação, deploy, migração, tag, publicação ou merge sem autorização. Android primeiro.

[Inventário 411 IDs](FEATURE_MATRIX.md) · [Perfil independente](SELF_HOSTED_INDEPENDENCE.md) · [Auditoria E01](E01_AUDIT.md)

| Etapa | Itens exclusivos | Entrega | Aceite |
|---|---:|---|---|
| E01 | Transversal 411 | Documentação, inventário, mocks/rotas/persistência, licenças, recursos, perfil e egress | Evidência ou lacuna explícita por ID; execução sem credenciais externas, nenhuma chamada indevida ou regressão |
| E02 | 102 | Auth sessões/revogação/MFA/passkeys, RLS/RBAC, Storage, Realtime, cotas Functions/jobs/conexões/tráfego; WAL/PITR e restore | Negativos dois projetos, corrida de quotas, abuso, restart, restore separado e criptografado, CPU/RAM/disco |
| E03 | 39 | NoSQL JSONB real, UI sem mocks, SQL/Preview DB e FTS/pgvector opcional | CRUD persistente, lotes atômicos, filtros/índices, RLS, concorrência, migrações, restore e relevância |
| E04 | 12 | Kotlin real e JS/TS, Auth/dados/Storage/Realtime/Functions/API, SDK e app demonstrador | Build reproduzível, contrato, APK, erros, sessões/logout/atualização, sem chave privilegiada |
| E05 | 11 | Cache isolado, outbox, cursor, versões, tombstones, conflitos | Modo avião, retry idempotente, reconexão, conflito, logout e limites |
| E06 | 30 | Inbox, push próprio WSS/HTTPS, ACK/retry, SMTP local | Entrega local sem FCM, revogação, persistência/restart, Doze/bateria/force-stop com limites explícitos; público pendente |
| E07 | 53 | Analytics móvel, crashes/ANR, privacidade, funis/coortes, config/flags/experimentos, APK/testadores | Eventos e crash reais, métricas, fallback offline, atribuição estável, APK assinado/hash, isolamento |
| E08 | 13 | Importadores offline PostgreSQL/Firebase/Supabase/Appwrite | Dry-run, fixtures, hashes/contagens, rollback, sem escrita na origem, credenciais incompatíveis documentadas |
| E09 | 67 | Hosting, Functions/APIs/Webhooks, Queues/Cron, builds/previews e mídia leve | Executor isolado, HMAC/SSRF, lease/retry/DLQ, cache isolado, deploy/rollback apenas em teste descartável, carga e limites |
| E10 | 13 | Laboratório Android local/emulador e aparelhos disponíveis | APK real, testes/logs/capturas, aparelho físico ou pendência explícita |
| E11 | Transversal | Certificação cumulativa, upgrade/restore/carga/Android/independência | Seis gates + novos testes, artefatos verificados por SHA, limites/pendências, sem promoção |
| FUTURO | 71 | IA generativa/RAG, iOS, SDKs extras, FCM/APNs/SMS, pagamentos, CDN, HA/multirregião, hardware | Não ativar, contratar nem prometer; nova autorização |

Dependências: E01 antes de runtime; E02 antes de ampliação; E03 contratos para E04; E04 antes de E05/E06; E08 usa contratos e restore; E11 integra todos. Trabalhar lotes consolidados, atualização de matriz, manifesto, testes e evidências por SHA. Fases operacionais 10/11 separadas e adiadas. Diferenciais propostos: simulador de permissões, limites de consumo, diagnóstico, portabilidade, histórico/comparação, templates; vincular IDs sem alterar 411 originais. Não alegar exclusividade.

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


## Painel de evolução — 31/12/2026

Fase 09 técnica preservada, 6 gates históricos aprovados. E01 inventário: 411/411 IDs documentados; 411/411 com referência estática individual (100%); zero lacunas sem referência individual; permanecem lacunas de implementação e validação. Não confundir cobertura estática com implementação ou homologação. E01-G, H e I aprovados nos runs [53023780272](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53023780272), [53025667554](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53025667554), [53026207883](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53026207883). E01-J aprovado no run [53027474587](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53027474587), E01-K aprovado no run [53028878946](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53028878946), E01-L aprovado no run [53030157558](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53030157558), 6/6 homologações focais/infraestrutura aprovadas. E01-M: [run 53032311682](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53032311682), policy e Compose aprovados, regressão falhou na preparação de checkout, não executada. E01-N aprovado no [run 53033236060](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53033236060): regressão e SDK verdes, carga 600/600, p95 1004,1 ms, zero falhas. E01-M superado pelo novo gate. E01-O: [run 53034674808](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53034674808) policy e provas funcionais independentes verdes (600/600, p95 706,6 ms); inventário falhou por label ausente e três jobs não iniciaram por checkout. E01-P: correção dos bloqueios, validação de SHA e checksum de pacotes, aguardando resultado sem redução dos gates. [Critérios de aceite](E01_ACCEPTANCE.md). [Acompanhar E01](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/workflows/brisabase-e01-provider-policy.yml). 0/11 etapas integrais do ciclo E concluídas; E02–E11 aguardam aceite E01, aproveitamento do legado não contabilizado como nova homologação. Ver tabela de entregas e quantidades acima. Atualizar evidência e status a cada lote.
