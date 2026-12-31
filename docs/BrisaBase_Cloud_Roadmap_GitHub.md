# BrisaBase Cloud — Dossiê técnico e roadmap
31/12/2026. Rascunho documental para revisão e registro no GitHub.

> Objetivo: preservar a base homologada, evoluir com tecnologia própria e iniciar o próximo chat sem perder decisões, evidências, pendências ou critérios de aceite.

| Base técnica | Escopo da evolução | Política de implantação |
| --- | --- | --- |
| 1.0.1-beta.1; Fase 09 homologada; PR #68, aberto | 30 módulos; 411 funcionalidades; 11 etapas E01–E11 | Android primeiro; R$ 0 em novas contratações; VPS e migração adiados |

## Identidade da versão de referência

Repositório: desenvolvimentogidital-cyber/brisabase

Branch: hardening/brisabase-cloud-phase-09

SHA: c36ca0c24c79d420c6beb09d5e3266fa366a662a

Base da Fase 08: 7713a3a2d7dc956930106d4e17894a2f54fb1e54

Este relatório consolida a revisão anterior, os dados da planilha de triagem e o aceite registrado no GitHub. Não é uma nova certificação, nem comprovação individual de todos os 411 itens. Nenhuma alteração de runtime, merge, deploy, compra ou ativação de serviço foi feita nesta entrega.

[PR #68 e aceite técnico](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68#issuecomment-8260844200)

# 01 | LEITURA EXECUTIVA | Situação e decisões do projeto

| Marco | Situação | Implicação |
| --- | --- | --- |
| Fases anteriores 01–09 | Homologação técnica concluída | Preservar o candidato e suas evidências; não confundir com aprovação de produção. |
| Fase operacional 10 | Adiada | VPS, DNS/TLS/WSS, segredos, carga física, backup externo, restore, operação e requisitos legais. |
| Fase operacional 11 | Adiada | Migração piloto, reconciliação, rollback; Diga Aí por último. |
| E01–E11 | Planejadas | Novo ciclo de evolução, separado das fases operacionais. |
| Documentação GitHub | Pendente de atualização | Primeira tarefa da E01: registrar roadmap, inventário, decisões e histórico sem alterar a base certificada. |

## Matriz de referência

| Status original | Itens | Interpretação |
| --- | --- | --- |
| Existente | 212 | Declarado no PDF; não equivale a prova de cada item. |
| Parcial | 84 | Requer melhoria, verificação ou integração. |
| Não identificado | 72 | Sem comprovação preliminar; investigar antes de duplicar. |
| Proposto | 43 | Possibilidade de evolução, não promessa de exclusividade. |

A triagem atribui 340 itens ao ciclo atual e 71 ao FUTURO. Não são números de entrega ou percentual de maturidade. E01 e E11 abrangem toda a matriz, sem dupla contagem. Os 411 itens incluem repetições transversais.

## Como usar este documento

Leia as seções 02 a 10 para reconstruir o estado técnico e operacional. A seção 11 contém instruções de continuidade. O Anexo A contém as 411 linhas, por módulo, com ID, status do PDF, etapa, ação e dependência. Todos os itens continuam pendentes de comprovação individual na E01, mesmo quando o módulo possui testes anteriores.

# 02 | EVIDÊNCIAS | Homologação técnica da Fase 09

PR #68 aberto, ainda não promovido à main. Em 31/12/2026 foram reconfirmados os seis workflows bem-sucedidos do SHA exato; o comentário de aceite é a referência de registro.

| Workflow | Run | Resultado |
| --- | --- | --- |
| CI | 53005623963 | Sucesso |
| CodeQL PR | 53005623990 | Sucesso |
| CodeQL push | 53005615965 | Sucesso |
| S3 replacement qualification | 53005615958 | Sucesso |
| Isolated executor qualification | 53005616063 | Sucesso |
| Production Gate | 53005615929 | Sucesso |

[CI — 53005623963](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53005623963)

[CodeQL PR — 53005623990](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53005623990)

[CodeQL push — 53005615965](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53005615965)

[S3 replacement qualification — 53005615958](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53005615958)

[Isolated executor qualification — 53005616063](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53005616063)

[Production Gate — 53005615929](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53005615929)

## Resultados documentados no aceite

| Métrica | Resultado e limite |
| --- | --- |
| Manifesto / SBOM | 640 arquivos; 315 componentes; npm audit sem vulnerabilidades reportadas. |
| CodeQL | 2 SARIF, 0 resultados cada; 542 artefatos em cada execução; CRC e hashes conferidos no aceite. |
| REST | 600/600, 15 concorrentes, p95 690,2 ms; orçamento de 2.000 ms. |
| Carga mista | 72/72 operações, 12 rodadas, seis lanes, reconciliação de dados; orçamento p95 de 5.000 ms. |
| Navegador | 91 testes aprovados. |

Limite: cenário sintético de CI, single-host. Não mede número de clientes suportados, SLA, HA, vazão comercial nem ausência absoluta de vulnerabilidades.

# 03 | EVIDÊNCIAS | Recuperação, artefatos e cadeia de confiança

| Prova | O que foi demonstrado |
| --- | --- |
| Carga mista p95 | Hosting 60,3 ms; Auth 66,9; console 79,6; Functions 124,3; REST/Realtime 135; Storage 143,6. |
| Upgrade | 33 migrações da base 07 para 34 do candidato; checksums e dados sintéticos preservados; reaplicação idempotente; restauração lógica pré-upgrade em banco vazio separado. |
| Restore | Banco, Storage e segurança; papéis mínimos e preservação de projeto estrangeiro; recuperação criptografada em ambiente separado. |
| Realtime e perímetro | Replay de 12 conexões após restart e sem Redis; isolamento de portas e serviços no Compose. |
| Hosting | Recuperação offline de catálogo: fonte parada, PostgreSQL/RustFS limpos, 8 objetos, 130.039.357 bytes, verificação em 1.457 ms. |
| Release candidata | CLI/SDK 1.0.1-beta.1, SBOM, evidências de carga e upgrade, imagens e manifesto. Sete hashes internos conferidos; pacote não publicado. |

## Identificadores e hashes registrados

Production Gate job 164122432515; artefato de release 18346577967. ZIP SHA-256:

ac6f61ff7fc61ea30f920323cf27d0a8d94f6ac59859fcbd826e3ff8f19ae4cc

CodeQL PR artefato 18347320902:

a8f4e7029f057ec7f963f67409ac6838c5c9de976759acdc315d245b4f32fe98

CodeQL push artefato 18346243881:

ce5f943e67b3da07df10debcf9a8bc63d70f6398ea4223902c4bbf35e1100c4b

[Pacote de evidências do candidato](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53005615929/artifacts/18346577967)

Não foi comprovado downgrade de binário, PITR físico, failover online coordenado, restauração do host completo ou backup operacional independente. Proteção efetiva da main e inventário de alertas GitHub permanecem pendentes.

# 04 | AUDITORIA | Achados concretos de implementação

## NoSQL

Tela usa mockApi para coleções e documentos. Não contar CRUD simulado como funcional. Criar backend JSONB, API e integração real.

[src/pages/NoSqlDatabase.tsx](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/src/pages/NoSqlDatabase.tsx)

## SDK móvel

Kotlin, Flutter e outros são previews com comentários conceituais. JS/TS é o SDK empacotado; priorizar SDK Android real.

[developer/sdk/generator.ts](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/developer/sdk/generator.ts)

## Messaging

Registro e fila persistem; envio exige FCM_SERVICE_ACCOUNT_JSON/BASE64. Substituir transporte por opção própria e manter FCM desativado.

[server/platform/messagingEngine.ts](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/platform/messagingEngine.ts)

## E-mail

Cliente Nodemailer/SMTP existente; não há servidor SMTP no Compose de produção. Preparar MTA próprio, testar localmente e condicionar entrega pública.

[server/auth/emailService.ts](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/auth/emailService.ts)

## Busca

FTS e cosseno; embeddings em DOUBLE PRECISION[]; busca vetorial varre até 500 documentos recentes. pgvector nativo não demonstrado.

[server/platform/advancedPlatformEngine.ts](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/platform/advancedPlatformEngine.ts)

## Branching

Preview DB clona esquema, dados opcionais e políticas com TTL. Evoluir base; não confundir com branching instantâneo de produção.

[server/platform/previewDatabaseEngine.ts](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/platform/previewDatabaseEngine.ts)

## Cotas

REST e Storage limitados por projeto; tamanho DB é aviso, não limite físico. Adicionar funções, Realtime, mídia, jobs e tráfego.

[server/billing/projectQuotas.ts](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/billing/projectQuotas.ts)

# 05 | AUDITORIA | Lacunas transversais e correções de classificação

## Analytics e qualidade

Rotas e persistência de eventos, funis, retenção, flags e experimentos existem. Contratos estáticos não demonstram captura móvel, estatística ou todos os fluxos.

[server/platform/advancedPlatformEngine.ts](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/platform/advancedPlatformEngine.ts)

## PITR

Integração Neon presente, com certificação exigida antes de restore. Planejar WAL/PITR próprio e deixar provedor externo inativo.

[server/routes/platformPitr.ts](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/routes/platformPitr.ts)

## Infraestrutura

Motor calcula decisões de escala; rotas de produção reportam orquestração externa. Não há comprovação de provisionamento ou HA real em VPS único.

[server/infrastructure/autoscaler.ts](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/infrastructure/autoscaler.ts)

## Ferramentas de desenvolvimento

Playground parcial, catálogo de extensões e geradores presentes; não recriar sem validar escopo, persistência e segurança.

[developer/playground.ts](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/developer/playground.ts)

## Backup/Realtime

Restore lógico/S3, multipart e replay CDC possuem evidências de gates. Ampliar a cobertura; não assumir todas as modalidades ou recuperação online.

[server/tests/realtime-replay.integration.test.ts](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/tests/realtime-replay.integration.test.ts)

> Regra de reclassificação: cada linha deve indicar arquivo/rota, persistência, integração UI/SDK, teste e resultado no SHA avaliado. Se não houver prova, registrar pendente, parcial, simulado ou não identificado, sem inventar aprovação.

Escopo efetivo: leitura integral do PDF original, triagem das 411 linhas, manifesto de 640 arquivos e inspeção seletiva dos motores, rotas, testes e documentação. Não se revisou linha por linha todo o código nem se executaram novos testes nesta avaliação.

# 06 | ARQUITETURA | Perfil independente e política de custos

> Decisão do proprietário: Android primeiro; nenhuma assinatura adicional obrigatória; nenhum concorrente como dependência de execução; nenhuma contratação ou aumento de infraestrutura agora. VPS somente quando autorizado.

| Camada | Estratégia proposta |
| --- | --- |
| Infraestrutura | Linux, Docker Engine, Caddy, PostgreSQL, Redis compatível ou Valkey após qualificação, RustFS já qualificado; imagens fixadas e revisão de licenças. |
| Dados | SQL + JSONB documental + busca textual; pgvector opcional se comportar nos recursos. Não instalar novo banco gerenciado. |
| API e execução | Auth, REST/GraphQL, Realtime, Functions isoladas, Storage e Hosting no mesmo repositório; serviços isolados por processo/container. |
| Observabilidade | Métricas, logs, alertas locais, auditoria, limites, backup/restauração. Sem SaaS obrigatório. |
| Aplicativos | SDK JS/TS e Android/Kotlin; app demonstrador e componente receptor compilados separadamente, no mesmo repositório. |
| Comunicação | Inbox, WebSockets, filas, ACK e SMTP próprio preparado. Sem FCM, APNs ou Twilio no perfil independente. |
| Controle comercial | Cotas e consumo próprios; cobrança desabilitada. Sem Paddle/Stripe Live. |

## Condições e exceções

Bibliotecas de terceiros executadas localmente não são a mesma coisa que serviços externos obrigatórios. Revisar licença, distribuição, dependências, consumo e atualizações. Não prometer custo operacional nulo: CPU, RAM, disco, tráfego, domínio, backup fora do VPS e disponibilidade física são limites reais. Usar recursos já existentes quando possível; se exigir compra ou upgrade, adiar. GitHub/CI é ferramenta de desenvolvimento, não dependência de runtime; respeitar cotas gratuitas e nunca ativar cobrança.

## Perfil de execução independente

Proposta E01: flags explícitas, default seguro, egress controlado por serviço e validação sem credenciais externas. Bloquear caminhos de uso, não apenas ocultar menu. Preservar adaptadores legados compatíveis, mas sem chamadas externas inesperadas. Testar stack local com credenciais externas ausentes e falha fechada; permitir DNS/TLS/SMTP estritamente conforme perfil autorizado, sem enfraquecer SSRF.

# 07 | ROADMAP | Etapas E01 a E04 — base e dados

## E01 — Auditoria e perfil independente | Transversal: 411 linhas

Inventário versionado, mapa de mocks/rotas/persistência, configuração e egress, licenças, recursos e documentação. Primeiro registrar o plano no GitHub em branch separada; manter baseline e proteção de main pendente.

Aceite: Uma evidência ou lacuna explícita por ID; testes sem credenciais externas; sem chamadas indevidas, sem regressão. Não confundir mapeamento com aprovação.

## E02 — Segurança, limites e recuperação | 102 itens

Revisar Auth (sessões, revogação, MFA, passkeys), RLS/RBAC, Storage, Realtime, cotas REST/Storage e limites de Functions, jobs, conexões e tráfego. WAL/PITR próprio, restauração granular, scanner local condicionado.

Aceite: Negativos com dois projetos, corrida de quotas, abuso, restart, restore separado, backup criptografado, medição de CPU/RAM/disco.

## E03 — SQL, NoSQL e pesquisa | 39 itens

NoSQL real em JSONB: coleções, documentos, filtros, índices, lotes, transações, políticas; conectar interface sem mocks. Evoluir Preview DB e busca FTS/pgvector; IA generativa adiada.

Aceite: CRUD real, persistência, lotes atômicos, filtros/índices, RLS, concorrência, migrações, backup/restore e testes de relevância.

## E04 — SDK Android próprio | 12 itens

Implementar Kotlin e aperfeiçoar JS/TS: Auth, SQL/NoSQL, Storage, Realtime, Functions e API. Empacotar localmente, gerar documentação e app demonstrador. Não apresentar gerador como SDK funcional.

Aceite: Build reproduzível, testes de contrato, APK demonstrador, erros, sessões, logout, atualização e exemplos sem chaves privilegiadas.

Dependências: E01 antes de qualquer alteração de runtime; E02 antes de ampliar superfície de acesso; E03 define os contratos de dados que o SDK consumirá.

# 08 | ROADMAP | Etapas E05 a E08 — experiência Android

## E05 — Offline Sync | 11 itens

Cache local por usuário/projeto/ambiente, outbox persistente, cursor de sincronização, versões, tombstones e políticas de conflito.

Aceite: Modo avião, escrita/consulta offline, reconexão, retry sem duplicação, conflitos concorrentes, logout/limpeza e limites.

## E06 — Messaging e Push próprio | 30 itens

Reusar registro, filas, campanhas e segmentação. Inbox, canal Android próprio, ACK/retry, histórico e leitura; SMTP local de teste e MTA próprio condicionado.

Aceite: Entregas e revogação por usuário, persistência/restart, ACK/idempotência, Doze/bateria/force-stop, envio local sem FCM; entrega pública pendente.

## E07 — Analytics e qualidade | 53 itens

Eventos móveis, crashes/ANR, stack traces, privacidade, funis/coortes, Remote Config, flags, experimentos, distribuição de APK e testadores.

Aceite: Eventos e crash reais, métricas reproduzíveis, fallback offline, atribuição estável, APK assinado e hash, acesso isolado.

## E08 — Central de migração | 13 itens

Importadores offline de arquivos exportados PostgreSQL, Firebase, Supabase e Appwrite; schema, usuários, buckets, regras, mapeamento e relatório de compatibilidade.

Aceite: Dry-run, fixtures, validação de hashes e contagens, rollback, sem escrita na origem; credenciais incompatíveis documentadas.

Dependências: contratos de SDK e dados estabilizados antes do offline; mensageria usa autenticação, persistência e limites; migração usa contratos documentados e restauração isolada.

# 09 | ROADMAP | Etapas E09 a E11 — expansão e certificação

## E09 — Hosting, automações e mídia | 67 itens

Functions, APIs, Webhooks, Queues/Cron, dependências de jobs, Hosting, previews, builds isolados e mídia leve; SSR e transcodificação somente com orçamento de recursos.

Aceite: Execução isolada, HMAC/SSRF, lease/retry/DLQ, cache com escopo, deploy e rollback, limites de mídia e carga concorrente.

## E10 — Laboratório Android | 13 itens

Testes automatizados UI/rede/memória, emuladores e aparelhos disponíveis. Sem fazenda física contratada; condicionado a CPU/RAM e aparelho.

Aceite: APK real, testes documentados, logs/capturas; evidência de aparelho físico ou pendência explícita, sem simular resultado.

## E11 — Certificação integrada | Transversal

Regressão cumulativa, upgrade, restore, segurança, carga, testes Android e perfil sem terceiros. Consolidar pacote e evidências; atualizar documentação.

Aceite: Seis gates + novos testes do escopo, artefatos verificados por SHA, lista de limites e pendências; não promover sem autorização.

## FUTURO — 71 itens inicialmente reservados

IA local ou externa (incluindo RAG generativo); iOS/Apple e SDKs adicionais; FCM/APNs; SMS/MMS; pagamentos reais; CDN global, multirregião, HA e aumento de hardware. Não ativar nem contratar. A busca vetorial e o armazenamento de embeddings podem evoluir sem IA generativa externa. Revisar dependências e custo antes de voltar a qualquer item.

## Diferenciais propostos, sem promessa de exclusividade

Simulador de permissões; proteção contra consumo excessivo; diagnóstico de saúde do projeto; portabilidade de dados/arquivos/configuração; histórico e comparação de alterações; templates de backend (mensageiro, marketplace, vagas, loja, gestão). Associar cada proposta ao módulo e ID existente ou criar IDs novos, sem alterar a contagem original de 411 linhas.

Os números por etapa vêm da triagem e totalizam 340 itens atuais + 71 futuros. E01 e E11 não têm contagem exclusiva.

# 10 | COMUNICAÇÃO | BrisaBase Push e Mail: implementação própria

## Arquitetura proposta no mesmo monorepositório

Backend: registro autenticado e revogável de dispositivos, vínculo de usuário/projeto/ambiente, fila persistente por destinatário, lease e retry, validade de mensagens, deduplicação/idempotência, ACK de entrega e leitura separados, auditoria, limites e painel. Transportes próprios por WSS/HTTPS; avaliar padrão aberto UnifiedPush com distribuidor auto-hospedado, sem intermediário FCM. SDK Kotlin e receptor Android separados internamente; compilar e distribuir artefatos de teste, sem criar outra empresa ou servidor obrigatório.

| Condição Android | Comportamento a comprovar |
| --- | --- |
| App aberto | Entrega por conexão própria; recuperação de eventos ausentes. |
| Segundo plano | Serviço autorizado pelo usuário quando permitido, políticas de bateria, reconexão e consumo; distinguir latência de polling. |
| Doze / economia de energia | Testar comportamento real; não prometer entrega imediata. |
| Force-stop / app encerrado pelo SO | Não garantir entrega enquanto execução estiver impedida; recuperar ao reabrir. |
| iOS / Apple | Adiado; nenhum APNs nesta etapa. |

## E-mail próprio

Manter cliente SMTP existente. Preparar relay/MTA local (ex.: Postfix, após revisão), fila de envio e limites, templates, verificação e recuperação de senha com testes de caixa SMTP local. Não operar open relay; segredos e tokens de uso único, bounce e abusos controlados. Entrega externa depende de VPS com saída SMTP (porta 25), DNS e reputação, PTR/rDNS, SPF, DKIM, DMARC e políticas dos destinatários. Não declarar entrega pública homologada antes da Fase 10.

## SMS/MMS e Web Push

SMS/MMS exigem rede de operadora e normalmente custo por mensagem: permanecer desativados. Mensagens multimídia internas podem usar Storage. Web Push depende dos serviços dos navegadores; não obrigatório no perfil independente. Não contratar FCM mesmo gratuito. In-App Messaging e notificações internas são a prioridade.

# 11 | GOVERNANÇA | Regras de aceite e trabalho seguro

## Checklist individual por recurso

| Critério | Evidência exigida |
| --- | --- |
| Backend e dados | Rota/serviço real, migração e persistência; restart; ausência de fallback simulado. |
| Interface e SDK | Fluxo funcional, permissões, responsividade, SDK aplicável, contrato e exemplos. |
| Segurança | Isolamento organização/projeto/ambiente, negativos e revogação; proteção de segredos, SSRF e abuso. |
| Testes | Unitários + integração real; concorrência, carga, falhas/recuperação e compatibilidade quando aplicável. |
| Documentação | Escopo, estado, limitações, referência por SHA, comandos, custo/dependências e critérios de aceite. |
| Homologação | CI e gates pertinentes; artefatos, logs e resultados; comparação técnica somente com evidência. |
| Produção | Separada do aceite de engenharia; ambiente real, hardware, credenciais e operação apenas na Fase 10. |

## Procedimento GitHub e release

Trabalhar em branch nova derivada do SHA certificado, sem alterar a branch Fase 09 ou a main. Nome sugerido: evolution/brisabase-cloud-e01. PR de base Fase 09 enquanto a cadeia anterior não for integrada; confirmar HEAD antes de escrever. Usar commits atômicos e consolidar mudanças de cada etapa para evitar homologações repetidas. Atualizar manifesto SOURCE_SHA256SUMS.txt e scripts/workflows quando necessário; verificar gatilhos reais (alguns filtram nomes de branch). Não enfraquecer gates, não fabricar artefatos, não executar teste destrutivo em dados reais.

Antes de qualquer promoção: conferir proteção efetiva da main, inventário de alertas Dependabot/Secret Scanning, sequência de PRs e autorização do proprietário. Homologar o SHA resultante; release/tag imutável apenas conforme runbook. Não mover tags existentes; não publicar pacote npm ou ativar billing sem autorização.

Comandos de referência: npm ci; npm run typecheck; npm test; npm run build; npm run test:browser; npm run release:manifest:verify; npm run release:validate:docker. Verificar scripts e ambiente antes de executar. Gates Docker existentes usam ambiente descartável; jamais apontar para produção.

# 12 | DOCUMENTAÇÃO | Atualização completa do GitHub: primeira tarefa da E01

> Pendência explícita: este PDF e o Markdown acompanhante são materiais de transição. Nenhum arquivo do GitHub foi alterado nesta entrega. Registrar o plano em branch separada e revisar as evidências antes de implementar funcionalidades novas.

| Arquivo existente / proposto | Atualização requerida |
| --- | --- |
| docs/BRISABASE_CLOUD_CHECKLIST.md | Reconciliar fases 01–09 e aceite da PR #68; preservar histórico, destacar pendências operacionais 10/11. |
| docs/TECHNICAL_READINESS_REPORT.md | Atualizar referência de SHA, métricas, limites e evidências; não reutilizar percentuais antigos como certificação. |
| docs/EVOLUTION_ROADMAP.md (novo) | E01–E11, dependências, entregas, aceite, política de custo e 71 itens futuros. |
| docs/FEATURE_MATRIX.md (novo) | 411 IDs originais, status PDF, status auditado, referências, evidência por item, ação, etapa e dependência. |
| docs/SELF_HOSTED_INDEPENDENCE.md (novo) | Decisões do proprietário, perfil independente, egress, licenças, recursos, integrações inativas e regras Android. |
| docs/DEPLOYMENT_PROFILES.md e docs/EXTERNAL_CREDENTIALS_IMPLEMENTATION.md | Separar self-hosted de managed; credenciais opcionais, SMTP local, PITR próprio planejado, nenhuma contratação obrigatória. |
| docs/PUBLIC_BETA_RUNBOOK.md, docs/GO_LIVE_CHECKLIST.md, docs/RELEASE_PROCESS.md, docs/REPOSITORY_GOVERNANCE.md | Reconciliar evidências e limites, manter etapas reais de produção, governança, autorização, release e rollback. |
| README, guias de usuário/integração, documentação SDK/CLI | Atualizar navegação, status, exemplos reais, compatibilidade e recursos futuros sem prometer APIs inexistentes. |

Confirmar nomes e conteúdo de arquivos antes de editar. Os caminhos marcados como novos são propostas; reaproveitar roadmap existente se identificado. Não apagar registros históricos ou declarar conclusão sem prova. Validar links, consistência da matriz, manifesto e gates apropriados; registrar PR e SHA.

# 13 | CONTINUIDADE | Instruções para o próximo chat

> Anexar este PDF (e, se possível, o Excel ou Markdown acompanhante). Iniciar E01 pela atualização documental e pela auditoria individual, sem iniciar VPS, migração, contratação, merge ou implantação.

## Sequência inicial

1. Recuperar o repositório privado e conferir a PR #68, HEAD c36ca0c2 e seis runs de sucesso. Ler o aceite, os documentos atuais, o manifesto e a matriz. Se houver alteração posterior, comparar antes de usar a base.

2. Criar branch de evolução a partir do candidato certificado, sem modificar sua branch nem a main. Registrar decisões, roadmap, evidências e 411 IDs na documentação. Atualizar manifesto e verificar resultado.

3. Auditar cada módulo: localizar backend real, rota montada, schema, painel, SDK, testes e dependências; identificar mocks, stubs, chamadas externas e recursos ausentes. Anotar comprovação ou lacuna por ID.

4. Definir perfil independente e critérios de teste; conferir configurações existentes, proibir credenciais externas obrigatórias e garantir que integrações adiadas não sejam chamadas. Propor correções consolidadas.

5. Homologar E01 com evidência; só então avançar E02. A cada etapa atualizar documentação e matriz, executar testes pertinentes e apresentar status real. Nunca aprovar algo apenas por aparência ou por um workflow verde genérico.

## Mensagem sugerida para abrir o novo chat

> Continue o BrisaBase Cloud conforme este dossiê e sua matriz de 411 funcionalidades. Primeiro atualize a documentação e roadmap no GitHub em branch separada e execute a E01. Preserve a versão certificada da Fase 09. Android primeiro, sem Firebase/Supabase/Apple/serviços pagos, sem custo adicional ou aumento de infraestrutura. Nada de merge, deploy, VPS ou migração sem minha autorização. Trabalhe em lotes consolidados e mostre evidência antes de declarar cada etapa verde.

## Fontes de referência

Matriz original: BrisaBase_Cloud_Matriz_Mestra_de_Funcionalidades.pdf, 25 páginas. Planilha anterior: BrisaBase_Plano_Mestre_Evolucao.xlsx, 3 abas. Documentação, código e aceite da PR #68 no SHA acima. A triagem do anexo reproduz a planilha, não novos testes. Não há comparação concorrencial atualizada e exaustiva neste dossiê.

[Repositório oficial (privado)](https://github.com/desenvolvimentogidital-cyber/brisabase)

[Aceite oficial da fase 09](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68#issuecomment-8260844200)

# ANEXO A | MATRIZ INDIVIDUAL | 01 DE 30 | 01. Database

Diagnóstico: Base SQL real; Preview DB clona ambientes; branching avançado não comprovado.

Aceite proposto: CRUD, RLS e clone isolado; upgrade; índices e consultas reproduzíveis.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/platform/previewDatabaseEngine.ts)

18 itens | PDF original: página(s) 3 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 01-01 — PostgreSQL | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 01-02 — Editor visual de tabelas | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 01-03 — Editor SQL | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 01-04 — Relacionamentos e chaves estrangeiras | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 01-05 — Índices e constraints | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 01-06 — Views e materialized views | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 01-07 — Triggers e funções | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 01-08 — Transações SQL | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 01-09 — Importação e exportação CSV/JSON | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 01-10 — Migrations e rollback | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 01-11 — Histórico de consultas | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 01-12 — Análise de desempenho SQL | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 01-13 — Row Level Security (RLS) | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 01-14 — Catálogo de extensões PostgreSQL | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 01-15 — Réplicas de leitura gerenciadas | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 01-16 — Branching de banco de dados | Não identificado | E03 | Evoluir base existente; Próprio; medir recursos |
| 01-17 — Otimização automática de consultas | Proposto | E03 | Avaliar / implementar; Próprio; medir recursos |
| 01-18 — Suporte adicional a MySQL | Proposto | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |

Notas de triagem: Fora da prioridade inicial; não ativar nem contratar. Preview DB clona schema, dados e políticas; verificar limites e lifecycle.

# ANEXO A | MATRIZ INDIVIDUAL | 02 DE 30 | 02. NoSQL

Diagnóstico: Interface NoSQL chama mockApi; motor documental real não identificado.

Aceite proposto: CRUD JSONB, consultas, índices, atomicidade, lotes e isolamento com dois projetos.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/src/pages/NoSqlDatabase.tsx)

12 itens | PDF original: página(s) 4 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 02-01 — Armazenamento de dados JSON | Existente | E03 | Verificar JSONB e integrar; Próprio; medir recursos |
| 02-02 — Motor documental dedicado | Parcial | E03 | Implementar backend real; Próprio; medir recursos |
| 02-03 — Coleções e documentos | Parcial | E03 | Implementar backend real; Próprio; medir recursos |
| 02-04 — Consultas e filtros documentais | Parcial | E03 | Implementar backend real; Próprio; medir recursos |
| 02-05 — Índices compostos | Parcial | E03 | Implementar backend real; Próprio; medir recursos |
| 02-06 — Operações atômicas documentais | Parcial | E03 | Implementar backend real; Próprio; medir recursos |
| 02-07 — Escritas em lote | Parcial | E03 | Implementar backend real; Próprio; medir recursos |
| 02-08 — Permissões por documento | Parcial | E03 | Implementar backend real; Próprio; medir recursos |
| 02-09 — Atualizações em tempo real | Parcial | E03 | Implementar backend real; Próprio; medir recursos |
| 02-10 — Subcoleções ou estruturas aninhadas | Não identificado | E03 | Implementar backend real; Próprio; medir recursos |
| 02-11 — Persistência offline | Não identificado | E03 | Implementar backend real; Próprio; medir recursos |
| 02-12 — Integração entre SQL e NoSQL | Proposto | E03 | Implementar backend real; Próprio; medir recursos |

Notas de triagem: Tela NoSQL usa mockApi; não contar operações simuladas como reais.

# ANEXO A | MATRIZ INDIVIDUAL | 03 DE 30 | 03. Authentication

Diagnóstico: Núcleo Auth homologado; provedores externos e envio real são condicionais.

Aceite proposto: Sessões, revogação, MFA, passkeys, RLS e ataques negativos; sem provedores externos.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/tests/auth-phase3-contract.test.cjs)

20 itens | PDF original: página(s) 5 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 03-01 — Cadastro e login por e-mail | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 03-02 — Recuperação de senha | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 03-03 — Verificação de e-mail | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 03-04 — Login anônimo | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 03-05 — Login com Google | Existente | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 03-06 — Login com GitHub | Existente | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 03-07 — Login com Apple | Existente | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 03-08 — Login com Microsoft | Existente | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 03-09 — Login com Discord | Existente | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 03-10 — Magic Link | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 03-11 — OTP por e-mail | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 03-12 — MFA/TOTP | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 03-13 — Passkeys e WebAuthn | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 03-14 — Gerenciamento de sessões | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 03-15 — Vinculação de contas | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 03-16 — Custom Claims | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 03-17 — Autenticação por telefone | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 03-18 — Autenticação empresarial SSO | Parcial | E02 | Completar / validar; Próprio; medir recursos |
| 03-19 — Ampliação dos provedores OAuth | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 03-20 — Detecção inteligente de login suspeito | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos |

Notas de triagem: Fora da prioridade inicial; não ativar nem contratar.

# ANEXO A | MATRIZ INDIVIDUAL | 04 DE 30 | 04. Storage

Diagnóstico: Núcleo RustFS/S3 e recuperação homologados; scanner e mídia exigem revisão.

Aceite proposto: Permissões, multipart, cotas, restart, integridade e recuperação; scanner limitado.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/tests/rustfs-s3-qualification.test.ts)

16 itens | PDF original: página(s) 6 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 04-01 — Buckets públicos e privados | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 04-02 — Compatibilidade S3 e MinIO | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 04-03 — Upload e download | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 04-04 — Upload interrompido e retomável | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 04-05 — URLs assinadas | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 04-06 — Versionamento de arquivos | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 04-07 — Permissões de acesso | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 04-08 — Limites de tamanho e formato | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 04-09 — Configuração CORS | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 04-10 — Expiração automática de arquivos | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 04-11 — Redimensionamento de imagens | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 04-12 — Conversão WebP, AVIF, JPEG e PNG | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 04-13 — Multipart nativo com streaming | Parcial | E02 | Completar / validar; Próprio; medir recursos |
| 04-14 — CDN global integrada | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 04-15 — Verificação de arquivos maliciosos | Não identificado | E02 | Investigar / implementar; Próprio; medir recursos |
| 04-16 — Deduplicação inteligente | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos |

Notas de triagem: Fora da prioridade inicial; não ativar nem contratar.

# ANEXO A | MATRIZ INDIVIDUAL | 05 DE 30 | 05. Realtime

Diagnóstico: CDC/replay persistente testado; não implica replay de todo tipo de evento.

Aceite proposto: Reconexão, sequência, duplicatas, autorização, perda de Redis e limites.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/tests/realtime-replay.integration.test.ts)

14 itens | PDF original: página(s) 7 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 05-01 — WebSockets | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 05-02 — Eventos de alteração do banco | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 05-03 — Subscriptions | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 05-04 — Broadcast | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 05-05 — Presence | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 05-06 — Canais privados | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 05-07 — Filtros de eventos | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 05-08 — Reconexão automática | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 05-09 — Redis Pub/Sub | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 05-10 — Controle de conexões | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 05-11 — Rate limiting distribuído | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 05-12 — Recuperação de eventos perdidos | Parcial | E02 | Completar / validar; Próprio; medir recursos |
| 05-13 — Sincronização offline | Não identificado | E02 | Investigar / implementar; Próprio; medir recursos |
| 05-14 — Comunicação multirregional | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |

Notas de triagem: Fora da prioridade inicial; não ativar nem contratar.

# ANEXO A | MATRIZ INDIVIDUAL | 06 DE 30 | 06. Offline Sync

Diagnóstico: Não foi identificado SDK de sincronização offline no inventário.

Aceite proposto: Cache isolado, outbox, reconexão, idempotência, tombstones e conflitos.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/developer/sdk/client.ts)

11 itens | PDF original: página(s) 7 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 06-01 — Banco local no dispositivo | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos |
| 06-02 — Consulta sem conexão | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos |
| 06-03 — Escrita sem conexão | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos |
| 06-04 — Fila de operações pendentes | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos |
| 06-05 — Sincronização ao reconectar | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos |
| 06-06 — Resolução automática de conflitos | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos |
| 06-07 — Controle de versões dos registros | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos |
| 06-08 — Sincronização incremental | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos |
| 06-09 — Criptografia do cache local | Não identificado | E05 | Investigar / implementar; Próprio; medir recursos |
| 06-10 — Sincronização offline de SQL e NoSQL | Proposto | E05 | Avaliar / implementar; Próprio; medir recursos |
| 06-11 — Estratégias de conflitos personalizáveis | Proposto | E05 | Avaliar / implementar; Próprio; medir recursos |

# ANEXO A | MATRIZ INDIVIDUAL | 07 DE 30 | 07. Functions

Diagnóstico: Executor isolado homologado; outras linguagens e triggers precisam de avaliação.

Aceite proposto: Execução real, sandbox, limites, eventos, logs, rollback e falhas.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/tests/cloud09-mixed.integration.test.ts)

13 itens | PDF original: página(s) 8 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 07-01 — Funções de backend com executor isolado (perfil self-hosted) | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 07-02 — Executor isolado | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 07-03 — Variáveis de ambiente | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 07-04 — Gerenciamento de segredos | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 07-05 — Deploy e versionamento | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 07-06 — Rollback | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 07-07 — Logs de execução | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 07-08 — Limites de memória e tempo | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 07-09 — Execução por eventos | Parcial | E09 | Completar / validar; Próprio; medir recursos |
| 07-10 — Múltiplas linguagens de programação | Parcial | E09 | Completar / validar; Próprio; medir recursos |
| 07-11 — Deploy automático pelo GitHub | Parcial | FUTURO | Opcional, não obrigatório; Conta externa / limites |
| 07-12 — Execução distribuída na borda (Edge) | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 07-13 — Escalonamento automático de funções | Não identificado | E09 | Investigar / implementar; Próprio; medir recursos |

Notas de triagem: Deploy local por artefato primeiro, GitHub não será runtime obrigatório. Fora da prioridade inicial; não ativar nem contratar.

# ANEXO A | MATRIZ INDIVIDUAL | 08 DE 30 | 08. API Gateway

Diagnóstico: REST e GraphQL reais; controles e playground devem ser aprofundados.

Aceite proposto: API/RLS, limites, erros e OpenAPI; cache separado por autorização.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/tests/platform-completion.integration.test.ts)

13 itens | PDF original: página(s) 8 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 08-01 — REST API | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 08-02 — GraphQL | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 08-03 — CRUD automático | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 08-04 — API Keys | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 08-05 — Autorização JWT | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 08-06 — Paginação e filtros | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 08-07 — Consultas relacionais | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 08-08 — Documentação OpenAPI | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 08-09 — Rate limiting | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 08-10 — GraphQL Persisted Queries | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 08-11 — Versionamento avançado de APIs | Parcial | E09 | Completar / validar; Próprio; medir recursos |
| 08-12 — Testador visual de endpoints | Parcial | E09 | Completar / validar; Próprio; medir recursos |
| 08-13 — Cache inteligente de APIs | Proposto | E09 | Avaliar / implementar; Próprio; medir recursos |

# ANEXO A | MATRIZ INDIVIDUAL | 09 DE 30 | 09. Webhooks

Diagnóstico: Motor de webhooks identificado; entrega real e retentativas devem ser rastreadas.

Aceite proposto: HMAC, SSRF, retry, idempotência, DLQ e isolamento.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/webhooks/webhookEngine.ts)

12 itens | PDF original: página(s) 9 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 09-01 — Criação e gerenciamento de webhooks | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 09-02 — Eventos de banco de dados | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 09-03 — Eventos de autenticação | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 09-04 — Eventos de armazenamento | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 09-05 — Eventos Realtime | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 09-06 — Assinatura HMAC-SHA256 | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 09-07 — Retentativas automáticas | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 09-08 — Histórico de entregas | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 09-09 — Reenvio manual | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 09-10 — Rotação de segredos | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 09-11 — Proteção SSRF | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 09-12 — Editor visual de automações | Proposto | E09 | Avaliar / implementar; Próprio; medir recursos |

# ANEXO A | MATRIZ INDIVIDUAL | 10 DE 30 | 10. Queues & Cron

Diagnóstico: Rotas de workers identificadas; verificar persistência e execução efetiva por item.

Aceite proposto: Agendar, claim/lease, retry, DLQ, restart, concorrência e quotas.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/routes/cloudWorkers.ts)

10 itens | PDF original: página(s) 9 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 10-01 — Agendamento Cron | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 10-02 — Filas de processamento | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 10-03 — Gerenciamento de jobs | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 10-04 — Retentativas | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 10-05 — Dead-letter queues | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 10-06 — Controle de falhas | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 10-07 — Prioridade configurável de tarefas | Parcial | E09 | Completar / validar; Próprio; medir recursos |
| 10-08 — Dependências entre tarefas | Não identificado | E09 | Investigar / implementar; Próprio; medir recursos |
| 10-09 — Workflows com múltiplas etapas | Proposto | E09 | Avaliar / implementar; Próprio; medir recursos |
| 10-10 — Editor visual de fluxos | Proposto | E09 | Avaliar / implementar; Próprio; medir recursos |

# ANEXO A | MATRIZ INDIVIDUAL | 11 DE 30 | 11. Hosting

Diagnóstico: Hosting real e recuperação de catálogo homologados; SSR/build não comprovados.

Aceite proposto: Deploy estático, preview, rollback, recuperação; builds isolados opcionais.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/platform/hostingEngine.ts)

13 itens | PDF original: página(s) 10 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 11-01 — Hospedagem de sites estáticos | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 11-02 — Deploy de aplicações | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 11-03 — Domínios personalizados | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 11-04 — Certificados TLS/SSL | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 11-05 — Histórico de versões | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 11-06 — Rollback | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 11-07 — URLs de preview | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 11-08 — Redirects e rewrites | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 11-09 — Integração automática com GitHub | Parcial | FUTURO | Opcional, não obrigatório; Conta externa / limites |
| 11-10 — CDN global | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 11-11 — Server-Side Rendering (SSR) | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 11-12 — Builds gerenciados por framework | Não identificado | E09 | Investigar / implementar; Próprio; medir recursos |
| 11-13 — Templates de sites e aplicativos | Proposto | E09 | Avaliar / implementar; Próprio; medir recursos |

Notas de triagem: Deploy local por artefato primeiro, GitHub não será runtime obrigatório. Fora da prioridade inicial; não ativar nem contratar.

# ANEXO A | MATRIZ INDIVIDUAL | 12 DE 30 | 12. Media Services

Diagnóstico: Storage e operações de imagem são base; transcodificação não comprovada.

Aceite proposto: Imagem e thumbnails com limites; vídeo/áudio somente se couberem no orçamento.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/storage/realStorageEngine.ts)

11 itens | PDF original: página(s) 10 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 12-01 — Redimensionamento de imagens | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 12-02 — Corte e rotação | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 12-03 — Conversão de formatos | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 12-04 — Compressão de imagens | Existente | E09 | Verificar / preservar; Próprio; medir recursos |
| 12-05 — Geração automática de thumbnails | Parcial | E09 | Completar / validar; Próprio; medir recursos |
| 12-06 — Geração de avatares | Não identificado | E09 | Investigar / implementar; Próprio; medir recursos |
| 12-07 — Geração de QR Codes | Não identificado | E09 | Investigar / implementar; Próprio; medir recursos |
| 12-08 — Transcodificação de vídeos | Não identificado | E09 | Prototipar apenas se couber; Capacidade condicionada |
| 12-09 — Processamento de áudio | Não identificado | E09 | Prototipar apenas se couber; Capacidade condicionada |
| 12-10 — Streaming adaptativo HLS/DASH | Não identificado | E09 | Prototipar apenas se couber; Capacidade condicionada |
| 12-11 — Processamento automático por eventos | Proposto | E09 | Avaliar / implementar; Próprio; medir recursos |

Notas de triagem: Limites de CPU/RAM/disco; adiar se exigir upgrade.

# ANEXO A | MATRIZ INDIVIDUAL | 13 DE 30 | 13. Push Notifications

Diagnóstico: Registro e fila existentes; transporte de entrega exige FCM no código atual.

Aceite proposto: Registro/revogação próprios, fila persistente, ACK, retry e teste Android.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/platform/messagingEngine.ts)

12 itens | PDF original: página(s) 11 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 13-01 — Segmentação de usuários | Existente | E06 | Adaptar para transporte próprio; Próprio; medir recursos |
| 13-02 — Agendamento | Existente | E06 | Adaptar para transporte próprio; Próprio; medir recursos |
| 13-03 — Templates | Existente | E06 | Adaptar para transporte próprio; Próprio; medir recursos |
| 13-04 — Integração FCM | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 13-05 — Registro de dispositivos | Parcial | E06 | Adaptar para transporte próprio; Próprio; medir recursos |
| 13-06 — Notificações individuais | Parcial | E06 | Adaptar para transporte próprio; Próprio; medir recursos |
| 13-07 — Notificações em massa | Parcial | E06 | Adaptar para transporte próprio; Próprio; medir recursos |
| 13-08 — Web Push independente | Parcial | FUTURO | Adiar / avaliar dependência; Serviço do navegador |
| 13-09 — Histórico e métricas de entrega | Parcial | E06 | Adaptar para transporte próprio; Próprio; medir recursos |
| 13-10 — Integração direta com Apple APNs | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 13-11 — Provedores alternativos de envio | Proposto | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 13-12 — Seleção automática de canais | Proposto | E06 | Adaptar para transporte próprio; Próprio; medir recursos |

Notas de triagem: Entrega atual exige FCM; validar alternativa Android sem terceiros. Fora da prioridade inicial; não ativar nem contratar. Web Push padrão não é integralmente independente.

# ANEXO A | MATRIZ INDIVIDUAL | 14 DE 30 | 14. E-mail

Diagnóstico: Cliente SMTP existente; servidor próprio não está no Compose de produção.

Aceite proposto: SMTP local de teste, fila, verificação, reset, bounce; envio real só na implantação.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/auth/emailService.ts)

12 itens | PDF original: página(s) 11 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 14-01 — Templates personalizados | Existente | E06 | Verificar / preservar; SMTP próprio; domínio e rede na implantação |
| 14-02 — Campanhas | Existente | E06 | Verificar / preservar; SMTP próprio; domínio e rede na implantação |
| 14-03 — Agendamento de envios | Existente | E06 | Verificar / preservar; SMTP próprio; domínio e rede na implantação |
| 14-04 — Verificação de contatos | Existente | E06 | Verificar / preservar; SMTP próprio; domínio e rede na implantação |
| 14-05 — Integração SMTP | Parcial | E06 | Completar / validar; SMTP próprio; domínio e rede na implantação |
| 14-06 — E-mails de autenticação | Parcial | E06 | Completar / validar; SMTP próprio; domínio e rede na implantação |
| 14-07 — Recuperação de senha | Parcial | E06 | Completar / validar; SMTP próprio; domínio e rede na implantação |
| 14-08 — E-mails transacionais | Parcial | E06 | Completar / validar; SMTP próprio; domínio e rede na implantação |
| 14-09 — Gerenciamento de descadastros | Parcial | E06 | Completar / validar; SMTP próprio; domínio e rede na implantação |
| 14-10 — Editor visual de e-mails | Não identificado | E06 | Investigar / implementar; SMTP próprio; domínio e rede na implantação |
| 14-11 — Métricas de abertura e cliques | Não identificado | E06 | Investigar / implementar; SMTP próprio; domínio e rede na implantação |
| 14-12 — Múltiplos provedores simultâneos | Proposto | E06 | Avaliar / implementar; SMTP próprio; domínio e rede na implantação |

Notas de triagem: Entrega externa real condicionada a DNS, porta 25, reputação e políticas; teste local primeiro.

# ANEXO A | MATRIZ INDIVIDUAL | 15 DE 30 | 15. SMS

Diagnóstico: Telefonia depende de operadoras; integração existente não será ativada.

Aceite proposto: Manter desativado; não prometer SMS/MMS independente.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/auth/smsService.ts)

10 itens | PDF original: página(s) 12 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 15-01 — Campanhas e segmentação | Existente | FUTURO | Adiar / desativar; Operadora / custo por uso |
| 15-02 — Agendamento | Existente | FUTURO | Adiar / desativar; Operadora / custo por uso |
| 15-03 — Templates | Existente | FUTURO | Adiar / desativar; Operadora / custo por uso |
| 15-04 — Integração Twilio | Parcial | FUTURO | Adiar / desativar; Operadora / custo por uso |
| 15-05 — SMS de autenticação | Parcial | FUTURO | Adiar / desativar; Operadora / custo por uso |
| 15-06 — Códigos OTP | Parcial | FUTURO | Adiar / desativar; Operadora / custo por uso |
| 15-07 — Mensagens transacionais | Parcial | FUTURO | Adiar / desativar; Operadora / custo por uso |
| 15-08 — Relatórios avançados de entrega | Parcial | FUTURO | Adiar / desativar; Operadora / custo por uso |
| 15-09 — Provedores alternativos | Não identificado | FUTURO | Adiar / desativar; Operadora / custo por uso |
| 15-10 — Roteamento por custo e disponibilidade | Proposto | FUTURO | Adiar / desativar; Operadora / custo por uso |

Notas de triagem: Excluído do ciclo por decisão do usuário.

# ANEXO A | MATRIZ INDIVIDUAL | 16 DE 30 | 16. In-App Messaging

Diagnóstico: Campanhas e segmentação são base; entrega in-app a desenvolver/verificar.

Aceite proposto: Inbox por usuário, campanhas, consentimento, frequência, leitura e isolamento.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/platform/advancedPlatformEngine.ts)

10 itens | PDF original: página(s) 12 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 16-01 — Segmentação de usuários | Existente | E06 | Verificar / preservar; Próprio; medir recursos |
| 16-02 — Campanhas integradas ao Analytics | Parcial | E06 | Completar / validar; Próprio; medir recursos |
| 16-03 — Mensagens exibidas dentro do aplicativo | Não identificado | E06 | Investigar / implementar; Próprio; medir recursos |
| 16-04 — Pop-ups personalizados | Não identificado | E06 | Investigar / implementar; Próprio; medir recursos |
| 16-05 — Banners e cards | Não identificado | E06 | Investigar / implementar; Próprio; medir recursos |
| 16-06 — Mensagens acionadas por eventos | Não identificado | E06 | Investigar / implementar; Próprio; medir recursos |
| 16-07 — Controle de frequência | Não identificado | E06 | Investigar / implementar; Próprio; medir recursos |
| 16-08 — Editor visual de mensagens | Não identificado | E06 | Investigar / implementar; Próprio; medir recursos |
| 16-09 — Testes A/B de mensagens | Proposto | E06 | Avaliar / implementar; Próprio; medir recursos |
| 16-10 — Central unificada de comunicação | Proposto | E06 | Avaliar / implementar; Próprio; medir recursos |

# ANEXO A | MATRIZ INDIVIDUAL | 17 DE 30 | 17. Product Analytics

Diagnóstico: Ingestão, funis e retenção persistentes identificados; cobertura individual pendente.

Aceite proposto: Eventos reais, funil, coortes, retenção, exclusão e limites.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/platform/advancedPlatformEngine.ts)

12 itens | PDF original: página(s) 13 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 17-01 — Registro de eventos | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 17-02 — Usuários e sessões | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 17-03 — Funis de conversão | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 17-04 — Retenção D1, D7 e D30 | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 17-05 — Análise por coortes | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 17-06 — Métricas diárias | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 17-07 — Segmentação | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 17-08 — Analytics em tempo real | Parcial | E07 | Completar / validar; Próprio; medir recursos |
| 17-09 — Eventos móveis automáticos | Parcial | E07 | Completar / validar; Próprio; medir recursos |
| 17-10 — Atribuição de campanhas | Não identificado | E07 | Investigar / implementar; Próprio; medir recursos |
| 17-11 — Análise de receita dos aplicativos | Não identificado | E07 | Investigar / implementar; Próprio; medir recursos |
| 17-12 — Dashboards personalizáveis | Proposto | E07 | Avaliar / implementar; Próprio; medir recursos |

# ANEXO A | MATRIZ INDIVIDUAL | 18 DE 30 | 18. App Quality

Diagnóstico: Ingestão de eventos e métricas persistentes; captura Android automática pendente.

Aceite proposto: Crash de app de teste, deduplicação, privacidade, stacktrace, ANR e limites.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/platform/advancedPlatformEngine.ts)

13 itens | PDF original: página(s) 13 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 18-01 — Registro de crashes | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 18-02 — Registro de erros | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 18-03 — Registro de ANRs | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 18-04 — Stack traces | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 18-05 — Usuários afetados | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 18-06 — Monitoramento de latência | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 18-07 — Indicadores P95 | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 18-08 — Saúde das versões | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 18-09 — Captura automática por SDK móvel | Parcial | E07 | Completar / validar; Próprio; medir recursos |
| 18-10 — Agrupamento inteligente de falhas | Parcial | E07 | Completar / validar; Próprio; medir recursos |
| 18-11 — Simbolicação de falhas nativas | Não identificado | E07 | Investigar / implementar; Próprio; medir recursos |
| 18-12 — Rastreamento automático de inicialização | Não identificado | E07 | Investigar / implementar; Próprio; medir recursos |
| 18-13 — Diagnóstico de erros com IA | Proposto | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |

Notas de triagem: Fora da prioridade inicial; não ativar nem contratar.

# ANEXO A | MATRIZ INDIVIDUAL | 19 DE 30 | 19. Remote Config

Diagnóstico: Config/flags com APIs e banco; SDK/cache e fallback requerem validação.

Aceite proposto: Rollout determinístico, versão, fallback offline, revogação e isolamento.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/routes/advancedPlatform.ts)

11 itens | PDF original: página(s) 14 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 19-01 — Configuração sem atualizar o aplicativo | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 19-02 — Parâmetros versionados | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 19-03 — Condições de configuração | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 19-04 — Segmentação | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 19-05 — Feature Flags | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 19-06 — Rollout gradual | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 19-07 — Configuração por usuário | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 19-08 — Ambientes separados | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 19-09 — Cache local e fallback no SDK | Parcial | E07 | Completar / validar; Próprio; medir recursos |
| 19-10 — Atualização instantânea por Realtime | Parcial | E07 | Completar / validar; Próprio; medir recursos |
| 19-11 — Desativação automática de recursos instáveis | Proposto | E07 | Avaliar / implementar; Próprio; medir recursos |

# ANEXO A | MATRIZ INDIVIDUAL | 20 DE 30 | 20. Experiments

Diagnóstico: Experimentos e atribuição persistente; validar estatística e coleta.

Aceite proposto: Atribuição estável, métricas, vieses e significância documentada.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/platform/advancedPlatformEngine.ts)

10 itens | PDF original: página(s) 14 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 20-01 — Criação de experimentos | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 20-02 — Múltiplas variantes | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 20-03 — Distribuição percentual | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 20-04 — Atribuição persistente de participantes | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 20-05 — Métricas de conversão | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 20-06 — Seleção da variante vencedora | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 20-07 — Pausa e encerramento | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 20-08 — Significância estatística avançada | Parcial | E07 | Completar / validar; Próprio; medir recursos |
| 20-09 — Experimentos multivariados | Não identificado | E07 | Investigar / implementar; Próprio; medir recursos |
| 20-10 — Otimização automática de variantes | Proposto | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |

Notas de triagem: Fora da prioridade inicial; não ativar nem contratar.

# ANEXO A | MATRIZ INDIVIDUAL | 21 DE 30 | 21. App Distribution

Diagnóstico: Cadastro de releases e vínculo Storage; não equivale a distribuição completa.

Aceite proposto: APK assinado, hash, acesso de testadores, rollback e feedback.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/platform/advancedPlatformEngine.ts)

11 itens | PDF original: página(s) 15 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 21-01 — Cadastro de versões | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 21-02 — Armazenamento dos artefatos | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 21-03 — Histórico de releases | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 21-04 — Saúde das versões | Existente | E07 | Verificar / preservar; Próprio; medir recursos |
| 21-05 — Distribuição completa de APK/AAB | Parcial | E07 | Completar / validar; Próprio; medir recursos |
| 21-06 — Distribuição de versões iOS | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 21-07 — Grupos de testadores | Parcial | E07 | Completar / validar; Próprio; medir recursos |
| 21-08 — Convites por e-mail | Parcial | E07 | Completar / validar; Próprio; medir recursos |
| 21-09 — Notificação de nova versão | Parcial | E07 | Completar / validar; Próprio; medir recursos |
| 21-10 — Feedback dentro do aplicativo | Não identificado | E07 | Investigar / implementar; Próprio; medir recursos |
| 21-11 — Integração com lojas de aplicativos | Proposto | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |

Notas de triagem: Fora da prioridade inicial; não ativar nem contratar.

# ANEXO A | MATRIZ INDIVIDUAL | 22 DE 30 | 22. Device Test Lab

Diagnóstico: Testes de navegador existentes; laboratório de dispositivos Android não identificado.

Aceite proposto: Emulador ou aparelho disponível, teste UI e relatório; sem fazenda de dispositivos.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/e2e/admin-ui-smoke.spec.ts)

16 itens | PDF original: página(s) 15 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 22-01 — Emuladores Android na nuvem | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado |
| 22-02 — Testes em aparelhos Android reais | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado |
| 22-03 — Testes em simuladores iOS | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 22-04 — Testes em iPhones reais | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 22-05 — Múltiplas versões de sistemas operacionais | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado |
| 22-06 — Diferentes resoluções de tela | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado |
| 22-07 — Testes automatizados de interface | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado |
| 22-08 — Testes exploratórios automatizados | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado |
| 22-09 — Gravação dos testes em vídeo | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado |
| 22-10 — Capturas de tela | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado |
| 22-11 — Relatórios de falhas | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado |
| 22-12 — Testes de consumo de memória | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado |
| 22-13 — Testes de desempenho e bateria | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado |
| 22-14 — Simulação de condições de rede | Não identificado | E10 | Investigar / implementar; Hardware existente; condicionado |
| 22-15 — Testes automatizados após cada deploy | Proposto | E10 | Avaliar / implementar; Hardware existente; condicionado |
| 22-16 — Diagnóstico assistido por IA | Proposto | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |

Notas de triagem: Teste apenas com dispositivo disponível; não contratar laboratório. Fora da prioridade inicial; não ativar nem contratar.

# ANEXO A | MATRIZ INDIVIDUAL | 23 DE 30 | 23. Search, Vector & RAG

Diagnóstico: FTS/GIN e busca vetorial por arrays; varredura limitada a 500 documentos.

Aceite proposto: pgvector opcional validado, dimensões, relevância, filtros e isolamento.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/platform/advancedPlatformEngine.ts)

12 itens | PDF original: página(s) 16 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 23-01 — Busca textual Full-text Search | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 23-02 — Índices GIN | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 23-03 — Armazenamento de embeddings | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 23-04 — Similaridade por cosseno | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 23-05 — Busca híbrida | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 23-06 — Metadados de documentos | Existente | E03 | Verificar / preservar; Próprio; medir recursos |
| 23-07 — RAG integrado | Existente | FUTURO | Adiar geração por IA; Modelos / capacidade |
| 23-08 — Motor vetorial dedicado com pgvector | Parcial | E03 | Implementar extensão nativa; Próprio; medir recursos |
| 23-09 — Busca semântica em grande escala | Parcial | E03 | Completar / validar; Próprio; medir recursos |
| 23-10 — Índices vetoriais HNSW e IVFFlat | Não identificado | E03 | Investigar / implementar; Próprio; medir recursos |
| 23-11 — Indexação automática de documentos | Proposto | E03 | Avaliar / implementar; Próprio; medir recursos |
| 23-12 — Pesquisa unificada em SQL, NoSQL e arquivos | Proposto | E03 | Avaliar / implementar; Próprio; medir recursos |

Notas de triagem: Busca textual e vetorial seguem no ciclo; geração RAG adiada. Arrays double precision e busca por cosseno limitada; extensão nativa não comprovada.

# ANEXO A | MATRIZ INDIVIDUAL | 24 DE 30 | 24. AI Gateway

Diagnóstico: Gateway externo existente; IA adiada, sem chamadas de modelos ou credenciais.

Aceite proposto: Manter bloqueado no perfil independente; revisar recursos em outro ciclo.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/platform/advancedPlatformEngine.ts)

15 itens | PDF original: página(s) 17 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 24-01 — Gateway compatível com OpenAI | Existente | FUTURO | Adiar / desativar; Externo ou capacidade extra |
| 24-02 — Configuração de provedores | Existente | FUTURO | Adiar / desativar; Externo ou capacidade extra |
| 24-03 — Chaves de API criptografadas | Existente | FUTURO | Adiar / desativar; Externo ou capacidade extra |
| 24-04 — Geração de texto | Existente | FUTURO | Adiar / desativar; Externo ou capacidade extra |
| 24-05 — Geração de embeddings | Existente | FUTURO | Adiar / desativar; Externo ou capacidade extra |
| 24-06 — Integração RAG | Existente | FUTURO | Adiar / desativar; Externo ou capacidade extra |
| 24-07 — Controle de tokens e custos | Existente | FUTURO | Adiar / desativar; Externo ou capacidade extra |
| 24-08 — Monitoramento de latência | Existente | FUTURO | Adiar / desativar; Externo ou capacidade extra |
| 24-09 — Geração de imagens | Parcial | FUTURO | Adiar / desativar; Externo ou capacidade extra |
| 24-10 — Modelos multimodais | Parcial | FUTURO | Adiar / desativar; Externo ou capacidade extra |
| 24-11 — Modelos locais de IA | Não identificado | FUTURO | Adiar / desativar; Externo ou capacidade extra |
| 24-12 — Transcrição e geração de áudio | Não identificado | FUTURO | Adiar / desativar; Externo ou capacidade extra |
| 24-13 — Suporte avançado a agentes de IA | Não identificado | FUTURO | Adiar / desativar; Externo ou capacidade extra |
| 24-14 — Roteamento inteligente entre modelos | Proposto | FUTURO | Adiar / desativar; Externo ou capacidade extra |
| 24-15 — Assistente integrado ao painel | Proposto | FUTURO | Adiar / desativar; Externo ou capacidade extra |

Notas de triagem: Excluído do ciclo por decisão do usuário.

# ANEXO A | MATRIZ INDIVIDUAL | 25 DE 30 | 25. Developer Tools

Diagnóstico: JS/TS e CLI empacotados; demais SDKs são previews conceituais.

Aceite proposto: SDK Kotlin real, amostra Android, compatibilidade, erros, sessões e testes.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/developer/sdk/generator.ts)

19 itens | PDF original: página(s) 18 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 25-01 — SDK JavaScript/TypeScript | Existente | E04 | Verificar / preservar; Próprio; medir recursos |
| 25-02 — CLI oficial | Existente | E04 | Verificar / preservar; Próprio; medir recursos |
| 25-03 — Geração de tipos TypeScript | Existente | E04 | Verificar / preservar; Próprio; medir recursos |
| 25-04 — Documentação OpenAPI | Existente | E04 | Verificar / preservar; Próprio; medir recursos |
| 25-05 — Gerenciamento de migrations | Existente | E04 | Verificar / preservar; Próprio; medir recursos |
| 25-06 — Gerenciamento por terminal | Existente | E04 | Verificar / preservar; Próprio; medir recursos |
| 25-07 — Ambiente local Docker | Existente | E04 | Verificar / preservar; Próprio; medir recursos |
| 25-08 — SDK Android/Kotlin | Parcial | E04 | Completar / validar; Próprio; medir recursos |
| 25-09 — SDK iOS/Swift | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 25-10 — SDK Flutter/Dart | Parcial | FUTURO | Adiar SDK adicional; Sem licença obrigatória; esforço futuro |
| 25-11 — SDK Python | Parcial | FUTURO | Adiar SDK adicional; Sem licença obrigatória; esforço futuro |
| 25-12 — SDK React Native | Parcial | FUTURO | Adiar SDK adicional; Sem licença obrigatória; esforço futuro |
| 25-13 — SDK PHP | Parcial | FUTURO | Adiar SDK adicional; Sem licença obrigatória; esforço futuro |
| 25-14 — SDK Go e .NET | Parcial | FUTURO | Adiar SDK adicional; Sem licença obrigatória; esforço futuro |
| 25-15 — Emuladores integrados de serviços | Parcial | E04 | Completar / validar; Próprio; medir recursos |
| 25-16 — Gerador de código de integração | Parcial | E04 | Completar / validar; Próprio; medir recursos |
| 25-17 — Servidor MCP para agentes de IA | Não identificado | FUTURO | Adiar; Próprio; medir recursos |
| 25-18 — Marketplace de extensões | Proposto | E04 | Evoluir base inicial; Próprio; medir recursos |
| 25-19 — Playground interativo de APIs | Proposto | E04 | Evoluir base inicial; Próprio; medir recursos |

Notas de triagem: Fora da prioridade inicial; não ativar nem contratar. Kotlin Android e JS/TS primeiro; não confundir geradores com SDKs. Fora do MVP Android; avaliar depois. Catálogo/playground existentes, cobertura e segurança pendentes.

# ANEXO A | MATRIZ INDIVIDUAL | 26 DE 30 | 26. Migration Center

Diagnóstico: Importação/exportação são base; migração concorrente assistida não comprovada.

Aceite proposto: Importar fixture, dry-run, mapear políticas/IDs, reconciliar e restaurar sem escrita na origem.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/routes/realDatabase.ts)

13 itens | PDF original: página(s) 19 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 26-01 — Importação CSV e JSON | Existente | E08 | Verificar / preservar; Próprio; medir recursos |
| 26-02 — Exportação de dados | Existente | E08 | Verificar / preservar; Próprio; medir recursos |
| 26-03 — Importação PostgreSQL | Parcial | E08 | Completar / validar; Próprio; medir recursos |
| 26-04 — Migração assistida do Firebase | Não identificado | E08 | Investigar / implementar; Próprio; medir recursos |
| 26-05 — Migração assistida do Supabase | Não identificado | E08 | Investigar / implementar; Próprio; medir recursos |
| 26-06 — Migração assistida do Appwrite | Não identificado | E08 | Investigar / implementar; Próprio; medir recursos |
| 26-07 — Migração de usuários autenticados | Não identificado | E08 | Investigar / implementar; Próprio; medir recursos |
| 26-08 — Migração de arquivos e buckets | Não identificado | E08 | Investigar / implementar; Próprio; medir recursos |
| 26-09 — Migração de regras de segurança | Não identificado | E08 | Investigar / implementar; Próprio; medir recursos |
| 26-10 — Conversão de estruturas de dados | Não identificado | E08 | Investigar / implementar; Próprio; medir recursos |
| 26-11 — Validação de integridade pós-migração | Proposto | E08 | Avaliar / implementar; Próprio; medir recursos |
| 26-12 — Migração incremental com redução de downtime | Proposto | E08 | Avaliar / implementar; Próprio; medir recursos |
| 26-13 — Relatório de compatibilidade antes da migração | Proposto | E08 | Avaliar / implementar; Próprio; medir recursos |

# ANEXO A | MATRIZ INDIVIDUAL | 27 DE 30 | 27. Security Center

Diagnóstico: Isolamento e proteções homologados; ampliar testes e controles do novo escopo.

Aceite proposto: Testes negativos, abuso, revogação, dependências, segredos e limites.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/tests/security-boundaries.test.ts)

19 itens | PDF original: página(s) 20 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 27-01 — Isolamento entre organizações e projetos | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 27-02 — RLS e políticas de acesso | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 27-03 — RBAC e funções personalizadas | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 27-04 — Criptografia de segredos | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 27-05 — Rotação de chaves | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 27-06 — Proteção contra brute force | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 27-07 — Proteção CORS e CSRF aplicável | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 27-08 — Proteção SSRF | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 27-09 — Auditoria de atividades | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 27-10 — Análise de dependências | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 27-11 — CodeQL | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 27-12 — SBOM | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 27-13 — IP Allowlist | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 27-14 — Integração SIEM | Parcial | FUTURO | Proteção local agora; serviço gerenciado adiado; Infraestrutura externa para mitigação ampla |
| 27-15 — Firewall de aplicações integrado | Parcial | E02 | Completar / validar; Próprio; medir recursos |
| 27-16 — Proteção DDoS gerenciada | Parcial | FUTURO | Proteção local agora; serviço gerenciado adiado; Infraestrutura externa para mitigação ampla |
| 27-17 — App Attestation semelhante ao App Check | Não identificado | E02 | Investigar / implementar; Próprio; medir recursos |
| 27-18 — Detecção de anomalias | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos |
| 27-19 — Recomendações automáticas de segurança | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos |

Notas de triagem: Não prometer mitigação volumétrica em VPS único.

# ANEXO A | MATRIZ INDIVIDUAL | 28 DE 30 | 28. Backup & Recovery

Diagnóstico: Restore lógico/S3 comprovado em CI; PITR próprio ainda não comprovado.

Aceite proposto: Backup criptografado, restauração separada, WAL/PITR de teste e cópia independente.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/routes/platformPitr.ts)

13 itens | PDF original: página(s) 21 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 28-01 — Backups automáticos | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 28-02 — Agendamento | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 28-03 — Criptografia de backups | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 28-04 — Verificação de integridade | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 28-05 — Retenção configurável | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 28-06 — Histórico de backups | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 28-07 — Simulação de recuperação | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 28-08 — Restauração do banco | Parcial | E02 | Completar / validar; Próprio; medir recursos |
| 28-09 — Point-in-Time Recovery (PITR) | Parcial | E02 | Substituir por PITR próprio; Próprio; medir recursos |
| 28-10 — Recuperação granular de tabelas | Parcial | E02 | Completar / validar; Próprio; medir recursos |
| 28-11 — Recuperação de arquivos | Parcial | E02 | Completar / validar; Próprio; medir recursos |
| 28-12 — Restauração entre regiões | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 28-13 — Recuperação completa e coordenada do projeto | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos |

Notas de triagem: Integração atual usa Neon; planejar WAL e restore isolado PostgreSQL. Fora da prioridade inicial; não ativar nem contratar.

# ANEXO A | MATRIZ INDIVIDUAL | 29 DE 30 | 29. Infrastructure & Cloud

Diagnóstico: Compose self-hosted e observabilidade; HA física não comprovada.

Aceite proposto: Subir local sem credenciais de terceiros, medir CPU/RAM/disco e demonstrar falhas.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/docker-compose.production.yml)

20 itens | PDF original: página(s) 22 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 29-01 — Self-Hosted | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 29-02 — Ambiente local Docker | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 29-03 — Perfil Enterprise | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 29-04 — PostgreSQL externo | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 29-05 — Redis externo | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 29-06 — Storage S3 externo | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 29-07 — Monitoramento de serviços | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 29-08 — Health Checks | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 29-09 — Logs operacionais | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 29-10 — Status Page | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 29-11 — Gerenciamento de incidentes | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 29-12 — Infrastructure as Code | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 29-13 — Integração Terraform | Parcial | E02 | Completar / validar; Próprio; medir recursos |
| 29-14 — Alta disponibilidade gerenciada | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 29-15 — Provisionamento automático de projetos | Parcial | E02 | Completar / validar; Próprio; medir recursos |
| 29-16 — Auto Scaling | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 29-17 — Multi-AZ | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 29-18 — Infraestrutura multirregional | Não identificado | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 29-19 — Gerenciamento inteligente de recursos | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos |
| 29-20 — Otimização automática de custos | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos |

Notas de triagem: Fora da prioridade inicial; não ativar nem contratar.

# ANEXO A | MATRIZ INDIVIDUAL | 30 DE 30 | 30. Billing & Enterprise

Diagnóstico: Cotas REST/Storage e aviso DB; pagamentos desativados.

Aceite proposto: Limites por recurso, concorrência, sem checkout, isolamento e alertas.

[Referência de inspeção do módulo (não prova individual)](https://github.com/desenvolvimentogidital-cyber/brisabase/blob/c36ca0c24c79d420c6beb09d5e3266fa366a662a/server/billing/projectQuotas.ts)

20 itens | PDF original: página(s) 23 | Todas as linhas: validação individual pendente.

| ID / item original | Status PDF | Etapa | Ação / dependência |
| --- | --- | --- | --- |
| 30-01 — Plano Free | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 30-02 — Estrutura de planos Pro, Team e Enterprise | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 30-03 — Controle de consumo | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 30-04 — Quotas de utilização | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 30-05 — Ledger de consumo | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 30-06 — Organizações e equipes | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 30-07 — Permissões administrativas | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 30-08 — Domínios empresariais verificados | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 30-09 — Custom Roles | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 30-10 — Compliance Center | Existente | E02 | Verificar / preservar; Próprio; medir recursos |
| 30-11 — OIDC | Parcial | E02 | Completar / validar; Próprio; medir recursos |
| 30-12 — SAML SSO | Parcial | E02 | Completar / validar; Próprio; medir recursos |
| 30-13 — SCIM | Parcial | E02 | Completar / validar; Próprio; medir recursos |
| 30-14 — Integração de pagamentos Paddle | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 30-15 — Assinaturas e faturas | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 30-16 — Portal de clientes | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 30-17 — Alertas preventivos de cobrança | Parcial | FUTURO | Adiar / manter opcional; Dependência / capacidade a avaliar |
| 30-18 — Simulador de custos | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos |
| 30-19 — Orçamento máximo por projeto | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos |
| 30-20 — Relatórios financeiros personalizados | Proposto | E02 | Avaliar / implementar; Próprio; medir recursos |

Notas de triagem: Fora da prioridade inicial; não ativar nem contratar.

